import {
  AlertCircle,
  CheckCircle2,
  Image as ImageIcon,
  Layers,
  Loader2,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  compositeInpaintResultWithMask,
  countMaskStrokes,
  exportCanvasBboxSourceAndMaskPngs,
} from '@/core/canvas';
import type {
  BoundingBox,
  CanvasSnapshot,
  GalleryAsset,
  GenerationRecipe,
} from '@/core/types';
import {
  buildPromptDirectorMessages,
  buildRecipeAndAssetFromDirected,
  parseDirectedRecipe,
  SAMPLE_CREATIVE_IDEA,
  type DirectedRecipeOutput,
} from '@/nimi/director';
import {
  generateRuntimeCanvasImage,
  readPassiveImageSlotCapabilities,
  type ResolvedImageSlotCapabilities,
  SLOT_IMAGE_CANVAS,
  SLOT_PROMPT_ARCHITECT,
  streamPromptArchitectTurn,
} from '@/nimi/runtime';
import { getNimiShell } from '@nimiplatform/app-shell';

export interface RuntimeImageApplicationPayload {
  readonly imageDataUrl: string;
  readonly galleryThumbnailDataUrl?: string;
  readonly width: number;
  readonly height: number;
  readonly seed?: number;
  readonly isInpaint?: boolean;
  readonly inpaintBounds?: BoundingBox;
  readonly submittedRevision: number;
  readonly forceApplyOnChangedCanvas?: boolean;
}

export interface AiStudioDrawerProps {
  readonly isOpen: boolean;
  readonly currentRecipe: GenerationRecipe;
  readonly canvasSnapshot: CanvasSnapshot;
  readonly canvasRevision: number;
  readonly onClose: () => void;
  readonly onApplyDirectedRecipe: (payload: {
    readonly recipe: GenerationRecipe;
    readonly asset: GalleryAsset;
  }) => void;
  readonly onApplyRuntimeImage: (payload: RuntimeImageApplicationPayload) => boolean;
}

export function AiStudioDrawer(props: AiStudioDrawerProps) {
  const [idea, setIdea] = useState('');
  const [isDirecting, setIsDirecting] = useState(false);
  const [streamPreview, setStreamPreview] = useState('');
  const [directed, setDirected] = useState<DirectedRecipeOutput | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);

  const [isGeneratingImage, setIsGeneratingImage] = useState(false);
  const [imageProgress, setImageProgress] = useState<string | null>(null);
  const [inpaintStrength, setInpaintStrength] = useState(0.75);
  const [useMaskInpaint, setUseMaskInpaint] = useState(true);
  const [slotCapabilities, setSlotCapabilities] =
    useState<ResolvedImageSlotCapabilities | null>(null);
  const [stagedResult, setStagedResult] =
    useState<RuntimeImageApplicationPayload | null>(null);

  const activeAbortRef = useRef<AbortController | null>(null);
  const imageRequestSeqRef = useRef(0);

  const hasCanvasMask =
    countMaskStrokes(props.canvasSnapshot) > 0 || props.canvasSnapshot.maskInverted;

  useEffect(() => {
    return () => {
      activeAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!props.isOpen) return;
    let cancelled = false;
    const syncCapabilities = async () => {
      const caps = await readPassiveImageSlotCapabilities();
      if (!cancelled) {
        setSlotCapabilities(caps);
      }
    };
    void syncCapabilities();
    const shell = getNimiShell();
    const onSlotOrScope = () => {
      void syncCapabilities();
    };
    shell?.addEventListener('nimi:slot-change', onSlotOrScope);
    shell?.addEventListener('nimi:scope-change', onSlotOrScope);
    return () => {
      cancelled = true;
      shell?.removeEventListener('nimi:slot-change', onSlotOrScope);
      shell?.removeEventListener('nimi:scope-change', onSlotOrScope);
    };
  }, [props.isOpen]);

  if (!props.isOpen) return null;

  const handleUseSample = () => {
    setIdea(SAMPLE_CREATIVE_IDEA);
    setErrorText(null);
  };

  const handleDirectPrompt = async () => {
    const trimmed = idea.trim();
    if (!trimmed) {
      setErrorText('Enter a short creative idea or click Sample Idea first.');
      return;
    }

    activeAbortRef.current?.abort();
    const controller = new AbortController();
    activeAbortRef.current = controller;

    setIsDirecting(true);
    setErrorText(null);
    setDirected(null);
    setStreamPreview('');

    try {
      const result = await streamPromptArchitectTurn({
        messages: buildPromptDirectorMessages(trimmed, props.currentRecipe),
        signal: controller.signal,
        onDelta: (_chunk, fullText) => {
          setStreamPreview(fullText);
        },
      });

      if (controller.signal.aborted || activeAbortRef.current !== controller) {
        return;
      }

      if (result.status === 'connection-required' || result.status === 'canceled') {
        return;
      }

      if (result.status === 'failed') {
        setErrorText(result.message);
        return;
      }

      const parsed = parseDirectedRecipe(result.text);
      if (!parsed.valid || !parsed.directed) {
        setErrorText(parsed.errorSummary ?? 'Failed to parse directed recipe JSON.');
        return;
      }

      setDirected(parsed.directed);
    } finally {
      if (activeAbortRef.current === controller) {
        setIsDirecting(false);
      }
    }
  };

  const handleApplyRecipe = () => {
    if (!directed) return;
    const built = buildRecipeAndAssetFromDirected(directed, {
      sampler: props.currentRecipe.sampler,
      seedLocked: props.currentRecipe.seedLocked,
    });
    props.onApplyDirectedRecipe(built);
  };

  const handleGenerateRuntimeImage = async () => {
    const promptToUse = directed?.positivePrompt ?? props.currentRecipe.positivePrompt;
    const negativeToUse = directed?.negativePrompt ?? props.currentRecipe.negativePrompt;
    const runInpaint = hasCanvasMask && useMaskInpaint;
    const submittedRevision = props.canvasRevision;
    const capturedSnapshot = props.canvasSnapshot;
    const requestId = (imageRequestSeqRef.current += 1);

    activeAbortRef.current?.abort();
    const controller = new AbortController();
    activeAbortRef.current = controller;

    setIsGeneratingImage(true);
    setErrorText(null);
    setStagedResult(null);
    setImageProgress(
      runInpaint
        ? 'Exporting pixel-aligned source & mask PNGs...'
        : 'Submitting job to Nimi Runtime...',
    );

    let widthToUse = directed?.width ?? props.currentRecipe.width;
    let heightToUse = directed?.height ?? props.currentRecipe.height;
    let capturedInpaint:
      | {
          readonly sourcePngBytes: Uint8Array;
          readonly sourceImageDataUrl: string;
          readonly maskPngBytes: Uint8Array;
          readonly maskAlphaMap: Uint8Array;
          readonly bbox: BoundingBox;
          readonly width: number;
          readonly height: number;
          readonly strength: number;
        }
      | undefined;

    try {
      if (runInpaint) {
        try {
          const exported = await exportCanvasBboxSourceAndMaskPngs(capturedSnapshot);
          if (requestId !== imageRequestSeqRef.current || controller.signal.aborted) {
            return;
          }
          if (!exported.maskAlphaMap.some((alpha) => alpha > 0)) {
            setErrorText(
              'No masked pixels fall inside the Generation Box. Paint mask strokes inside the box before inpainting.',
            );
            return;
          }
          widthToUse = exported.width;
          heightToUse = exported.height;
          capturedInpaint = {
            sourcePngBytes: exported.sourcePngBytes,
            sourceImageDataUrl: exported.sourceImageDataUrl,
            maskPngBytes: exported.maskPngBytes,
            maskAlphaMap: exported.maskAlphaMap,
            bbox: exported.bbox,
            width: exported.width,
            height: exported.height,
            strength: inpaintStrength,
          };
        } catch (err) {
          if (requestId === imageRequestSeqRef.current) {
            setErrorText(
              err instanceof Error ? err.message : 'Failed to export canvas source and mask PNGs.',
            );
          }
          return;
        }
      }

      const result = await generateRuntimeCanvasImage({
        prompt: promptToUse,
        negativePrompt: negativeToUse,
        width: widthToUse,
        height: heightToUse,
        seed: props.currentRecipe.seedLocked ? props.currentRecipe.seed : undefined,
        ...(capturedInpaint
          ? {
              inpaint: {
                sourcePngBytes: capturedInpaint.sourcePngBytes,
                maskPngBytes: capturedInpaint.maskPngBytes,
                strength: capturedInpaint.strength,
              },
            }
          : {}),
        signal: controller.signal,
        onProgress: (status, percent) => {
          if (requestId === imageRequestSeqRef.current) {
            setImageProgress(`${status} (${Math.round(percent)}%)`);
          }
        },
      });

      if (requestId !== imageRequestSeqRef.current || controller.signal.aborted) {
        return;
      }

      if (result.status === 'connection-required' || result.status === 'canceled') {
        return;
      }

      if (result.status === 'failed') {
        setErrorText(result.message);
        return;
      }

      let payload: RuntimeImageApplicationPayload;
      if (result.mode === 'inpaint' && capturedInpaint) {
        try {
          setImageProgress('Compositing masked inpaint layer...');
          const composited = await compositeInpaintResultWithMask({
            generatedImageDataUrl: result.imageDataUrl,
            sourceImageDataUrl: capturedInpaint.sourceImageDataUrl,
            maskAlphaMap: capturedInpaint.maskAlphaMap,
            width: capturedInpaint.width,
            height: capturedInpaint.height,
          });
          if (requestId !== imageRequestSeqRef.current || controller.signal.aborted) {
            return;
          }
          payload = {
            imageDataUrl: composited.maskedLayerDataUrl,
            galleryThumbnailDataUrl: composited.previewDataUrl,
            width: capturedInpaint.width,
            height: capturedInpaint.height,
            seed: result.seed,
            isInpaint: true,
            inpaintBounds: capturedInpaint.bbox,
            submittedRevision,
          };
        } catch (err) {
          setErrorText(
            err instanceof Error
              ? err.message
              : 'Failed to composite generated result with canvas mask.',
          );
          return;
        }
      } else {
        payload = {
          imageDataUrl: result.imageDataUrl,
          galleryThumbnailDataUrl: result.imageDataUrl,
          width: result.width,
          height: result.height,
          seed: result.seed,
          isInpaint: false,
          submittedRevision,
        };
      }

      const appliedImmediately = props.onApplyRuntimeImage(payload);
      if (!appliedImmediately) {
        setStagedResult(payload);
      }
    } finally {
      if (requestId === imageRequestSeqRef.current) {
        setIsGeneratingImage(false);
        setImageProgress(null);
      }
    }
  };

  const handleInsertStagedResult = () => {
    if (!stagedResult) return;
    props.onApplyRuntimeImage({
      ...stagedResult,
      forceApplyOnChangedCanvas: true,
    });
    setStagedResult(null);
  };

  return (
    <div
      data-testid="inv-ai-drawer"
      role="dialog"
      aria-label="AI Prompt and Image Studio"
      className="fixed inset-y-0 right-0 z-40 flex w-full max-w-md flex-col border-l border-[var(--inv-border-strong)] bg-[var(--inv-surface)] shadow-2xl"
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-[var(--inv-border)] px-4 py-3">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--inv-accent-soft)] text-[var(--inv-accent-bright)]">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <h2 className="m-0 text-sm font-bold text-[var(--inv-text)]">
              AI Prompt &amp; Image Studio
            </h2>
            <p className="m-0 text-[11px] text-[var(--inv-text-dim)]">
              On-demand Nimi Runtime prompt direction &amp; optional image synthesis
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={props.onClose}
          aria-label="Close AI Studio drawer"
          className="rounded-md p-1 text-[var(--inv-text-muted)] hover:bg-[var(--inv-surface-2)] hover:text-[var(--inv-text)]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Body */}
      <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-4">
        {/* Nimi Model Pills — mounted ONLY inside this on-demand drawer */}
        <div className="flex flex-col gap-2 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-bg)]/70 p-3">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--inv-text-muted)]">
            Nimi Runtime Model Slots
          </div>
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-[var(--inv-text-muted)]">Prompt Director</span>
              <nimi-model-pill slot-id={SLOT_PROMPT_ARCHITECT}></nimi-model-pill>
            </div>
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-[var(--inv-text-muted)]">Image Canvas (optional)</span>
              <nimi-model-pill slot-id={SLOT_IMAGE_CANVAS}></nimi-model-pill>
            </div>
          </div>
        </div>

        {/* Creative Brief Input */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <label
              htmlFor="inv-ai-idea-textarea"
              className="text-xs font-semibold text-[var(--inv-text)]"
            >
              Creative Idea
            </label>
            <button
              type="button"
              data-testid="inv-ai-sample-btn"
              onClick={handleUseSample}
              className="text-[11px] font-medium text-[var(--inv-accent-bright)] hover:underline"
            >
              Sample Idea
            </button>
          </div>

          <textarea
            id="inv-ai-idea-textarea"
            data-testid="inv-ai-input"
            rows={3}
            value={idea}
            onChange={(e) => setIdea(e.target.value)}
            placeholder="Describe a scene, lighting mood, camera stock, or material direction..."
            className="resize-y rounded-lg border border-[var(--inv-border)] bg-[var(--inv-bg)] p-2.5 text-xs leading-relaxed text-[var(--inv-text)] outline-none focus:border-[var(--inv-accent)]"
          />

          <button
            type="button"
            data-testid="inv-ai-generate-btn"
            disabled={isDirecting}
            onClick={() => void handleDirectPrompt()}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--inv-accent)] px-3.5 py-2 text-xs font-bold text-[#15161b] transition hover:bg-[var(--inv-accent-hover)] disabled:cursor-wait disabled:opacity-65"
          >
            {isDirecting ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Directing Structured Recipe...
              </>
            ) : (
              <>
                <Wand2 className="h-3.5 w-3.5" />
                Direct Prompt &amp; Style Recipe
              </>
            )}
          </button>
        </div>

        {/* Error Box */}
        {errorText && (
          <div
            data-testid="inv-ai-error"
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-red-500/40 bg-red-950/40 p-3 text-xs text-red-200"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
            <span>{errorText}</span>
          </div>
        )}

        {/* Live streaming text while directing */}
        {isDirecting && streamPreview && (
          <div className="rounded-lg border border-[var(--inv-border)] bg-[var(--inv-bg)] p-2.5">
            <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--inv-text-dim)]">
              Streaming Response
            </div>
            <pre className="m-0 max-h-36 overflow-y-auto whitespace-pre-wrap font-mono text-[10px] text-[var(--inv-text-muted)]">
              {streamPreview}
            </pre>
          </div>
        )}

        {/* Structured Directed Recipe Result Card */}
        {directed && (
          <div className="flex flex-col gap-3 rounded-xl border border-[var(--inv-accent)]/50 bg-[var(--inv-bg)] p-3.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--inv-accent-bright)]">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>{directed.title}</span>
                </div>
                <div className="mt-0.5 font-mono text-[10px] text-[var(--inv-text-dim)]">
                  {directed.width}×{directed.height} · CFG {directed.cfgScale.toFixed(1)} ·{' '}
                  {directed.steps} steps
                </div>
              </div>
              <div className="flex items-center gap-1">
                {directed.palette.map((hex) => (
                  <span
                    key={hex}
                    title={hex}
                    className="h-4 w-4 rounded-sm border border-white/25"
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--inv-text-dim)]">
                Positive Prompt
              </span>
              <p className="m-0 rounded bg-[var(--inv-surface)] p-2 text-xs leading-relaxed text-[var(--inv-text)]">
                {directed.positivePrompt}
              </p>
            </div>

            <div className="flex flex-col gap-1">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--inv-text-dim)]">
                Negative Prompt
              </span>
              <p className="m-0 rounded bg-[var(--inv-surface)] p-2 text-[11px] leading-relaxed text-[var(--inv-text-muted)]">
                {directed.negativePrompt}
              </p>
            </div>

            <div className="flex flex-wrap gap-1">
              {directed.styleTags.map((tag) => (
                <span
                  key={tag}
                  className="rounded bg-[var(--inv-surface-2)] px-1.5 py-0.5 text-[10px] text-[var(--inv-accent-bright)]"
                >
                  #{tag}
                </span>
              ))}
            </div>

            <p className="m-0 text-[11px] leading-snug text-[var(--inv-text-muted)]">
              {directed.compositionNotes}
            </p>

            <button
              type="button"
              data-testid="inv-ai-apply-btn"
              onClick={handleApplyRecipe}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--inv-emerald)] px-3.5 py-2 text-xs font-bold text-[#0c1416] transition hover:brightness-105"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Apply Recipe &amp; Add to Gallery
            </button>
          </div>
        )}

        {/* Optional Runtime Image Canvas Generator */}
        <div className="flex flex-col gap-2 rounded-xl border border-[var(--inv-border)] bg-[var(--inv-bg)]/65 p-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[var(--inv-text)]">
              Optional Runtime Image Synthesis
            </span>
            <span className="rounded bg-[var(--inv-surface-2)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--inv-text-muted)]">
              image_canvas
            </span>
          </div>
          <p className="m-0 text-[11px] leading-relaxed text-[var(--inv-text-dim)]">
            {hasCanvasMask && useMaskInpaint
              ? 'Painted mask detected on canvas: exports pixel-aligned source & binary mask PNGs (white = edit, black = preserve) to Nimi Runtime.'
              : `When you bind an image model to the optional image_canvas slot in Nimi Center, synthesize directly onto your Unified Canvas Base Layer using the ${directed ? 'directed recipe' : 'active workbench prompt'}.`}
          </p>
          {hasCanvasMask && (
            <div className="flex flex-col gap-2 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-surface)]/80 p-2.5 text-[11px]">
              <label className="flex items-center justify-between gap-2 text-[var(--inv-text)]">
                <span>Inpaint painted mask (source + mask)</span>
                <input
                  type="checkbox"
                  data-testid="inv-ai-inpaint-toggle"
                  checked={useMaskInpaint}
                  onChange={(e) => setUseMaskInpaint(e.target.checked)}
                />
              </label>
              {useMaskInpaint && (
                <label className="flex flex-col gap-1 text-[var(--inv-text-muted)]">
                  <span className="flex items-center justify-between">
                    <span>Denoising Strength</span>
                    <span className="font-mono text-[var(--inv-text)]">
                      {slotCapabilities && !slotCapabilities.supportsStrength
                        ? 'Model-managed'
                        : inpaintStrength.toFixed(2)}
                    </span>
                  </span>
                  <input
                    type="range"
                    data-testid="inv-ai-inpaint-strength"
                    min={0.1}
                    max={1}
                    step={0.05}
                    disabled={Boolean(slotCapabilities && !slotCapabilities.supportsStrength)}
                    value={inpaintStrength}
                    onChange={(e) => setInpaintStrength(Number(e.target.value))}
                  />
                </label>
              )}
            </div>
          )}
          {stagedResult && (
            <div
              data-testid="inv-ai-staged-result"
              className="flex flex-col gap-2 rounded-lg border border-amber-500/40 bg-amber-950/30 p-2.5 text-[11px] text-amber-100"
            >
              <div className="font-semibold">
                Canvas changed during generation — edits preserved
              </div>
              <p className="m-0 leading-snug text-amber-200/90">
                Saved the completed result to Gallery without overwriting your subsequent
                canvas edits.
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  data-testid="inv-ai-staged-apply-btn"
                  onClick={handleInsertStagedResult}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md bg-[var(--inv-accent)] px-2.5 py-1.5 text-[11px] font-bold text-[#15161b] hover:bg-[var(--inv-accent-hover)]"
                >
                  <Layers className="h-3.5 w-3.5" />
                  {stagedResult.isInpaint ? 'Insert Masked Layer' : 'Apply to Base Layer'}
                </button>
                <button
                  type="button"
                  data-testid="inv-ai-staged-dismiss-btn"
                  onClick={() => setStagedResult(null)}
                  className="rounded-md border border-[var(--inv-border)] px-2.5 py-1.5 text-[11px] text-[var(--inv-text-muted)] hover:text-[var(--inv-text)]"
                >
                  Keep Gallery Only
                </button>
              </div>
            </div>
          )}
          <button
            type="button"
            data-testid="inv-ai-image-btn"
            disabled={isGeneratingImage}
            onClick={() => void handleGenerateRuntimeImage()}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[var(--inv-accent)]/60 bg-[var(--inv-surface-2)] px-3 py-2 text-xs font-semibold text-[var(--inv-accent-bright)] transition hover:bg-[var(--inv-accent)] hover:text-[#15161b] disabled:cursor-wait disabled:opacity-65"
          >
            {isGeneratingImage ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                {imageProgress ?? 'Generating via Runtime Image Slot...'}
              </>
            ) : (
              <>
                <ImageIcon className="h-3.5 w-3.5" />
                {hasCanvasMask && useMaskInpaint
                  ? 'Inpaint Masked Region via Runtime'
                  : 'Generate via Runtime Image Slot'}
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
