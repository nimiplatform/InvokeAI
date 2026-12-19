import {
  getNimiShell,
  isNimiConnectionRequiredResult,
  isNimiSlotReady,
  NIMI_CONNECTION_REQUIRED_REASON_CODE,
  requireNimiRuntime,
  waitForNimiShell,
  type NimiRequireRuntimeOptions,
  type NimiRequireRuntimeResult,
  type NimiShellElement,
  type NimiShellSlotState,
} from '@nimiplatform/app-shell';
import type {
  NimiAIConfigSnapshot,
  NimiCapabilityProfile,
  NimiImageCapabilityProfile,
} from '@nimiplatform/sdk';
import type {
  NimiLocalAppImageGenerateSpec,
  NimiLocalAppScenarioArtifact,
  NimiLocalAppScenarioJob,
  NimiLocalAppScenarioJobEvent,
  NimiLocalAppTextMessage,
  NimiLocalAppTextTurnEvent,
} from '@nimiplatform/sdk/app';
import { sanitizeSeed } from '@/core/gallery';

export const SLOT_PROMPT_ARCHITECT = 'prompt_architect';
export const SLOT_IMAGE_CANVAS = 'image_canvas';
export const INVOKEAI_PROMPT_MAX_TOKENS = 2048;

export {
  isNimiConnectionRequiredResult,
  isNimiSlotReady,
  NIMI_CONNECTION_REQUIRED_REASON_CODE,
};

export type RequireRuntimeFn = (
  options?: NimiRequireRuntimeOptions,
) => Promise<NimiRequireRuntimeResult>;

let requireRuntimeOverride: RequireRuntimeFn | null = null;
const activeCancelHandlers = new Set<() => void>();

export function setRequireRuntimeOverride(fn: RequireRuntimeFn | null): void {
  requireRuntimeOverride = fn;
}

export function isSlotConfigured(slot: NimiShellSlotState | null | undefined): boolean {
  if (!slot) return false;
  if (isNimiSlotReady(slot)) return true;
  return (
    slot.posture === 'local-configured' ||
    slot.posture === 'cloud-configured' ||
    slot.posture === 'external-configured'
  );
}

export function registerActiveNimiOperation(cancel: () => void): () => void {
  activeCancelHandlers.add(cancel);
  return () => {
    activeCancelHandlers.delete(cancel);
  };
}

export function abortAllActiveNimiOperations(): number {
  const handlers = [...activeCancelHandlers];
  activeCancelHandlers.clear();
  for (const cancel of handlers) {
    try {
      cancel();
    } catch {
      // Best-effort abort on disconnect or unmount
    }
  }
  return handlers.length;
}

export interface StreamPromptArchitectOptions {
  readonly messages: readonly NimiLocalAppTextMessage[];
  readonly maxTokens?: number;
  readonly temperature?: number;
  readonly signal?: AbortSignal;
  readonly onDelta?: (chunk: string, fullText: string) => void;
  readonly requireRuntimeFn?: RequireRuntimeFn;
}

export type StreamPromptArchitectResult =
  | { readonly status: 'completed'; readonly text: string }
  | { readonly status: 'canceled'; readonly text: string }
  | { readonly status: 'connection-required' }
  | { readonly status: 'failed'; readonly message: string; readonly text: string };

/**
 * Streams an on-demand AI Prompt & Composition Director turn via the
 * declared `prompt_architect` (`text.generate`) slot with `maxTokens: 2048`.
 */
export async function streamPromptArchitectTurn(
  options: StreamPromptArchitectOptions,
): Promise<StreamPromptArchitectResult> {
  const requireFn = options.requireRuntimeFn ?? requireRuntimeOverride ?? requireNimiRuntime;
  const runtime = await requireFn({
    feature: 'AI Prompt Director',
    slotId: SLOT_PROMPT_ARCHITECT,
    ...(options.signal ? { signal: options.signal } : {}),
  });

  if (isNimiConnectionRequiredResult(runtime) || !runtime.ok) {
    return { status: 'connection-required' };
  }

  const { scope } = runtime;
  if (options.signal?.aborted || scope.signal.aborted) {
    return { status: 'canceled', text: '' };
  }

  let fullText = '';
  let aborted = false;

  const stream = await scope.client.ai.text.streamTurn({
    selection: { slotId: SLOT_PROMPT_ARCHITECT },
    messages: options.messages,
    maxTokens: options.maxTokens ?? INVOKEAI_PROMPT_MAX_TOKENS,
    temperature: options.temperature ?? 0.7,
  });

  const cancelStream = () => {
    aborted = true;
    void Promise.resolve(stream.cancel()).catch(() => undefined);
  };

  const unregister = registerActiveNimiOperation(cancelStream);
  options.signal?.addEventListener('abort', cancelStream, { once: true });
  scope.signal.addEventListener('abort', cancelStream, { once: true });

  try {
    for await (const event of stream as AsyncIterable<NimiLocalAppTextTurnEvent>) {
      if (aborted || options.signal?.aborted || scope.signal.aborted) {
        return { status: 'canceled', text: fullText };
      }
      if (event.type === 'delta' && event.text) {
        fullText += event.text;
        options.onDelta?.(event.text, fullText);
      } else if (event.type === 'failed') {
        const hint = event.actionHint ? ` (${event.actionHint})` : '';
        return {
          status: 'failed',
          message: `${event.reasonCode || 'AI Prompt Director generation failed'}${hint}`,
          text: fullText,
        };
      } else if (event.type === 'completed') {
        return { status: 'completed', text: fullText };
      }
    }
    return aborted
      ? { status: 'canceled', text: fullText }
      : { status: 'completed', text: fullText };
  } catch (error) {
    if (aborted || options.signal?.aborted || scope.signal.aborted) {
      return { status: 'canceled', text: fullText };
    }
    return {
      status: 'failed',
      message: error instanceof Error ? error.message : String(error),
      text: fullText,
    };
  } finally {
    unregister();
    options.signal?.removeEventListener('abort', cancelStream);
    scope.signal.removeEventListener('abort', cancelStream);
  }
}

export interface RuntimeInpaintInput {
  readonly sourcePngBytes: Uint8Array;
  readonly maskPngBytes: Uint8Array;
  readonly strength?: number;
}

export interface GenerateRuntimeImageOptions {
  readonly prompt: string;
  readonly negativePrompt?: string;
  readonly width: number;
  readonly height: number;
  readonly seed?: number;
  readonly inpaint?: RuntimeInpaintInput;
  readonly signal?: AbortSignal;
  readonly onProgress?: (status: string, percent: number) => void;
  readonly requireRuntimeFn?: RequireRuntimeFn;
}

export type GenerateRuntimeImageResult =
  | {
      readonly status: 'completed';
      readonly imageDataUrl: string;
      readonly mimeType: string;
      readonly width: number;
      readonly height: number;
      readonly seed?: number;
      readonly jobId: string;
      readonly mode: 'text-to-image' | 'inpaint';
    }
  | { readonly status: 'canceled' }
  | { readonly status: 'connection-required' }
  | { readonly status: 'failed'; readonly message: string };

function alignDiffusionSize(value: number): number {
  const clamped = Math.max(64, Math.min(4096, Math.round(value)));
  return Math.max(64, Math.min(4096, Math.round(clamped / 8) * 8));
}

export interface ResolvedImageSlotCapabilities {
  readonly routeKind: 'local' | 'cloud' | 'external' | null;
  readonly profile: NimiCapabilityProfile | null;
  readonly image: NimiImageCapabilityProfile | null;
  readonly supportsInpaintInputs: boolean;
  readonly supportsNegativePrompt: boolean;
  readonly supportsSeed: boolean;
  readonly supportsStrength: boolean;
}

export function resolveImageCapabilitiesFromSnapshot(
  snapshot: NimiAIConfigSnapshot | null | undefined,
): ResolvedImageSlotCapabilities {
  const selection =
    snapshot?.effectiveSelections?.find((s) => s.capabilityContract === 'image.generate') ??
    snapshot?.effectiveSelections?.[0] ??
    null;
  const routeKind = selection?.resource?.oneofKind ?? null;
  const profile =
    selection?.capabilityProfile ??
    (selection?.resource?.oneofKind === 'local'
      ? selection.resource.local.capabilityProfile
      : undefined) ??
    null;
  const image =
    profile?.detail?.oneofKind === 'image' ? profile.detail.image : null;
  const roleSet = profile ? new Set(profile.inputRoles.map((r) => r.role)) : null;

  return {
    routeKind,
    profile,
    image,
    supportsInpaintInputs: roleSet ? roleSet.has('source') && roleSet.has('mask') : true,
    supportsNegativePrompt: image ? image.supportsNegativePrompt : true,
    supportsSeed: image ? image.supportsSeed : true,
    supportsStrength: image ? image.supportsStrength : true,
  };
}

function parseDimensionPair(token: string): { readonly w: number; readonly h: number } | null {
  const match = /^(\d+)x(\d+)$/i.exec(token.trim());
  if (!match) return null;
  const w = Number(match[1]);
  const h = Number(match[2]);
  return w > 0 && h > 0 ? { w, h } : null;
}

function parseScaleTierPixels(token: string): number | null {
  const match = /^(\d+(?:\.\d+)?)K$/i.exec(token.trim());
  if (!match) return null;
  const k = Number(match[1]);
  return k > 0 ? Math.round(k * 1024) : null;
}

function parseRatioToken(token: string): number | null {
  const match = /^(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)$/.exec(token.trim());
  if (!match) return null;
  const a = Number(match[1]);
  const b = Number(match[2]);
  return a > 0 && b > 0 ? a / b : null;
}

export function pickClosestSupportedSize(
  targetWidth: number,
  targetHeight: number,
  supportedSizes: readonly string[],
): string {
  const exact = `${targetWidth}x${targetHeight}`;
  if (supportedSizes.includes(exact)) return exact;

  const targetRatio = targetWidth / Math.max(1, targetHeight);
  const targetArea = targetWidth * targetHeight;
  const targetLongEdge = Math.max(targetWidth, targetHeight);
  let best = supportedSizes[0] ?? exact;
  let bestScore = Number.POSITIVE_INFINITY;

  for (const candidate of supportedSizes) {
    const parsed = parseDimensionPair(candidate);
    if (parsed) {
      const ratioDiff = Math.abs(Math.log((parsed.w / parsed.h) / targetRatio));
      const areaDiff = Math.abs(Math.log((parsed.w * parsed.h) / Math.max(1, targetArea)));
      const score = ratioDiff * 4 + areaDiff;
      if (score < bestScore) {
        bestScore = score;
        best = candidate;
      }
      continue;
    }
    const tierEdge = parseScaleTierPixels(candidate);
    if (tierEdge) {
      const edgeDiff = Math.abs(Math.log(tierEdge / Math.max(1, targetLongEdge)));
      if (edgeDiff < bestScore) {
        bestScore = edgeDiff;
        best = candidate;
      }
    }
  }
  return best;
}

export function pickClosestSupportedAspectRatio(
  targetWidth: number,
  targetHeight: number,
  supportedAspectRatios: readonly string[],
): string {
  const targetRatio = targetWidth / Math.max(1, targetHeight);
  let best = supportedAspectRatios[0] ?? '';
  let bestDiff = Number.POSITIVE_INFINITY;

  for (const candidate of supportedAspectRatios) {
    const ratio = parseRatioToken(candidate);
    if (!ratio) continue;
    const diff = Math.abs(Math.log(ratio / targetRatio));
    if (diff < bestDiff) {
      bestDiff = diff;
      best = candidate;
    }
  }
  return best;
}

export function buildImageGenerateSpecFromCapabilities(params: {
  readonly prompt: string;
  readonly negativePrompt?: string;
  readonly alignedWidth: number;
  readonly alignedHeight: number;
  readonly seed?: number;
  readonly inputs?: NimiLocalAppImageGenerateSpec['inputs'];
  readonly rawStrength?: number;
  readonly capabilities: ResolvedImageSlotCapabilities;
}): NimiLocalAppImageGenerateSpec {
  const {
    prompt,
    negativePrompt,
    alignedWidth,
    alignedHeight,
    seed,
    inputs,
    rawStrength,
    capabilities,
  } = params;
  const { image, routeKind, profile } = capabilities;

  let size = `${alignedWidth}x${alignedHeight}`;
  let aspectRatio = '';
  if (image) {
    if (image.supportedSizes.length > 0) {
      size = pickClosestSupportedSize(alignedWidth, alignedHeight, image.supportedSizes);
      const sizeEncodesAspect = parseDimensionPair(size) !== null;
      aspectRatio =
        !sizeEncodesAspect && image.supportedAspectRatios.length > 0
          ? pickClosestSupportedAspectRatio(
              alignedWidth,
              alignedHeight,
              image.supportedAspectRatios,
            )
          : '';
    } else if (image.supportedAspectRatios.length > 0) {
      size = '';
      aspectRatio = pickClosestSupportedAspectRatio(
        alignedWidth,
        alignedHeight,
        image.supportedAspectRatios,
      );
    } else if (routeKind === 'cloud' && !profile?.wireDialect?.startsWith('sdcpp.')) {
      size = '';
      aspectRatio = '';
    }
  }

  const ALLOWED_FORMATS = ['png', 'jpeg', 'webp', 'gif', 'svg'] as const;
  type AllowedFormat = (typeof ALLOWED_FORMATS)[number];
  const isAllowedFormat = (fmt: string): fmt is AllowedFormat =>
    (ALLOWED_FORMATS as readonly string[]).includes(fmt);

  let outputFormat: NonNullable<NimiLocalAppImageGenerateSpec['outputFormat']> = 'png';
  if (image) {
    const supported = image.supportedOutputFormats.filter(isAllowedFormat);
    if (image.supportedOutputFormats.length === 0 || supported.length === 0) {
      outputFormat = '';
    } else if (supported.includes('png')) {
      outputFormat = 'png';
    } else {
      outputFormat = supported[0]!;
    }
  }

  const effectiveNegativePrompt = capabilities.supportsNegativePrompt
    ? (negativePrompt?.trim() ?? '')
    : '';

  const includeSeed = capabilities.supportsSeed && seed !== undefined;
  const includeStrength =
    Boolean(inputs && inputs.length > 0) &&
    capabilities.supportsStrength &&
    rawStrength !== undefined;
  const clampedStrength = includeStrength
    ? Math.max(0, Math.min(1, Number.isFinite(rawStrength) ? rawStrength! : 0.75))
    : undefined;

  return {
    type: 'image-generate',
    prompt,
    negativePrompt: effectiveNegativePrompt,
    n: 1,
    size,
    aspectRatio,
    quality: '',
    style: '',
    ...(includeSeed ? { seed: sanitizeSeed(seed) } : {}),
    ...(inputs ? { inputs } : {}),
    ...(clampedStrength !== undefined ? { strength: clampedStrength } : {}),
    outputFormat,
  };
}

/**
 * Passively reads the active `image_canvas` model capabilities when a Nimi scope
 * is already connected (never opens Nimi Center or prompts authentication).
 */
export async function readPassiveImageSlotCapabilities(): Promise<ResolvedImageSlotCapabilities | null> {
  const scope = getNimiShell()?.scope ?? null;
  const getConfig = scope?.client?.aiConfig?.get;
  if (typeof getConfig !== 'function') return null;
  try {
    const snapshot = await getConfig({ slotId: SLOT_IMAGE_CANVAS });
    return resolveImageCapabilitiesFromSnapshot(snapshot);
  } catch {
    return null;
  }
}

export function bytesToBase64DataUrl(bytes: Uint8Array, mimeType: string): string {
  const safeMime = mimeType && mimeType.startsWith('image/') ? mimeType : 'image/png';
  let binary = '';
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const chunk = bytes.subarray(offset, offset + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return `data:${safeMime};base64,${btoa(binary)}`;
}

function selectPrimaryImageArtifact(
  artifacts: readonly NimiLocalAppScenarioArtifact[],
): NimiLocalAppScenarioArtifact | null {
  if (artifacts.length === 0) return null;
  return (
    artifacts.find((a) => a.artifactRole === 'primary') ??
    artifacts.find((a) => a.mimeType.startsWith('image/')) ??
    artifacts[0] ??
    null
  );
}

/**
 * Generates an image on demand through the optional `image_canvas` (`image.generate`)
 * slot using the verified `@nimiplatform/sdk` async Scenario Job API
 * (`scope.client.ai.scenarioJobs.submit` / `subscribe` / `get` + `artifacts.read`).
 */
export async function generateRuntimeCanvasImage(
  options: GenerateRuntimeImageOptions,
): Promise<GenerateRuntimeImageResult> {
  const prompt = options.prompt.trim();
  if (!prompt) {
    return { status: 'failed', message: 'Enter a positive prompt before generating.' };
  }

  const requireFn = options.requireRuntimeFn ?? requireRuntimeOverride ?? requireNimiRuntime;
  const runtime = await requireFn({
    feature: 'AI Image Canvas',
    slotId: SLOT_IMAGE_CANVAS,
    ...(options.signal ? { signal: options.signal } : {}),
  });

  if (isNimiConnectionRequiredResult(runtime) || !runtime.ok) {
    return { status: 'connection-required' };
  }

  const { scope } = runtime;
  if (options.signal?.aborted || scope.signal.aborted) {
    return { status: 'canceled' };
  }

  const alignedWidth = alignDiffusionSize(options.width);
  const alignedHeight = alignDiffusionSize(options.height);
  const isInpaint = Boolean(options.inpaint);

  let aborted = false;
  let activeJobId: string | null = null;
  let activeSubscription: { readonly cancel: () => Promise<void> } | null = null;

  const cancelJob = () => {
    aborted = true;
    if (activeSubscription) {
      void Promise.resolve(activeSubscription.cancel()).catch(() => undefined);
    }
    if (activeJobId) {
      void scope.client.ai.scenarioJobs
        .cancel(activeJobId, 'Canceled by InvokeAI studio')
        .catch(() => undefined);
    }
  };

  const unregister = registerActiveNimiOperation(cancelJob);
  options.signal?.addEventListener('abort', cancelJob, { once: true });
  scope.signal.addEventListener('abort', cancelJob, { once: true });

  try {
    let inputs: NimiLocalAppImageGenerateSpec['inputs'];
    let rawStrength: number | undefined;

    let capabilities = resolveImageCapabilitiesFromSnapshot(null);
    const getAIConfig = scope.client.aiConfig?.get;
    if (typeof getAIConfig === 'function') {
      try {
        const aiConfigSnapshot = await getAIConfig({ slotId: SLOT_IMAGE_CANVAS });
        capabilities = resolveImageCapabilitiesFromSnapshot(aiConfigSnapshot);
      } catch {
        // Proceed with conservative defaults if AIConfig snapshot read is unavailable
      }
    }

    if (options.inpaint) {
      if (
        options.inpaint.sourcePngBytes.byteLength === 0 ||
        options.inpaint.maskPngBytes.byteLength === 0
      ) {
        return {
          status: 'failed',
          message: 'Inpainting requires both a non-empty source PNG and mask PNG.',
        };
      }
      if (!capabilities.supportsInpaintInputs) {
        return {
          status: 'failed',
          message:
            'The selected image_canvas model does not support masked inpainting (source + mask inputs). Switch to an inpaint-capable model in Nimi Center.',
        };
      }
      const maxTotalBytes = capabilities.image?.maxTotalInputBytes;
      if (
        typeof maxTotalBytes === 'number' &&
        maxTotalBytes > 0 &&
        options.inpaint.sourcePngBytes.byteLength + options.inpaint.maskPngBytes.byteLength >
          maxTotalBytes
      ) {
        return {
          status: 'failed',
          message: `Source and mask PNG payload exceeds the selected model's input limit (${maxTotalBytes} bytes).`,
        };
      }
      options.onProgress?.('uploading-mask', 3);
      const [uploadedSource, uploadedMask] = await Promise.all([
        scope.client.ai.artifacts.uploadStream({
          body: options.inpaint.sourcePngBytes,
          mimeType: 'image/png',
          ...(options.signal ? { signal: options.signal } : {}),
        }),
        scope.client.ai.artifacts.uploadStream({
          body: options.inpaint.maskPngBytes,
          mimeType: 'image/png',
          ...(options.signal ? { signal: options.signal } : {}),
        }),
      ]);
      if (aborted || options.signal?.aborted || scope.signal.aborted) {
        return { status: 'canceled' };
      }
      inputs = [
        {
          role: 'source',
          mediaKind: 'image',
          ref: { artifactId: uploadedSource.artifactId, displayName: 'canvas-source.png' },
        },
        {
          role: 'mask',
          mediaKind: 'image',
          ref: { artifactId: uploadedMask.artifactId, displayName: 'canvas-mask.png' },
        },
      ];
      rawStrength = options.inpaint.strength ?? 0.75;
    }

    const spec = buildImageGenerateSpecFromCapabilities({
      prompt,
      negativePrompt: options.negativePrompt,
      alignedWidth,
      alignedHeight,
      seed: options.seed,
      inputs,
      rawStrength,
      capabilities,
    });

    options.onProgress?.('submitted', 5);
    const submitted = await scope.client.ai.scenarioJobs.submit(spec, {
      selection: { slotId: SLOT_IMAGE_CANVAS },
    });

    let job: NimiLocalAppScenarioJob = submitted.job;
    activeJobId = job.jobId;
    options.onProgress?.(job.status, job.progressPercent || 10);

    if (
      job.status !== 'completed' &&
      job.status !== 'failed' &&
      job.status !== 'canceled' &&
      job.status !== 'timeout'
    ) {
      const subscription = await scope.client.ai.scenarioJobs.subscribe(job.jobId);
      activeSubscription = subscription;

      for await (const event of subscription as AsyncIterable<NimiLocalAppScenarioJobEvent>) {
        if (aborted || options.signal?.aborted || scope.signal.aborted) {
          return { status: 'canceled' };
        }
        job = event.job;
        options.onProgress?.(job.status, job.progressPercent);
        if (
          job.status === 'completed' ||
          job.status === 'failed' ||
          job.status === 'canceled' ||
          job.status === 'timeout'
        ) {
          break;
        }
      }

      if (job.status !== 'completed' && job.status !== 'failed' && job.status !== 'canceled') {
        const fetched = await scope.client.ai.scenarioJobs.get(job.jobId);
        job = fetched.job;
      }
    }

    if (aborted || job.status === 'canceled') {
      return { status: 'canceled' };
    }
    if (job.status === 'failed' || job.status === 'timeout') {
      return {
        status: 'failed',
        message:
          job.reasonDetail ||
          job.reasonCode ||
          `Image generation ended with status: ${job.status}`,
      };
    }

    let artifact = selectPrimaryImageArtifact(job.artifacts);
    if (!artifact) {
      const refreshed = await scope.client.ai.scenarioJobs.get(job.jobId);
      artifact = selectPrimaryImageArtifact(refreshed.job.artifacts);
    }
    if (!artifact) {
      return {
        status: 'failed',
        message: 'Image job completed without returning an image artifact.',
      };
    }

    let bytes = artifact.bytes;
    let mimeType = artifact.mimeType || 'image/png';
    if (!bytes || bytes.byteLength === 0) {
      const readResult = await scope.client.ai.artifacts.read(artifact.artifactId);
      bytes = readResult.bytes;
      mimeType = readResult.mimeType || mimeType;
    }

    if (!bytes || bytes.byteLength === 0) {
      return {
        status: 'failed',
        message: 'Image artifact payload was empty.',
      };
    }

    return {
      status: 'completed',
      imageDataUrl: bytesToBase64DataUrl(bytes, mimeType),
      mimeType,
      width: artifact.width || alignedWidth,
      height: artifact.height || alignedHeight,
      seed: artifact.seed ?? options.seed,
      jobId: job.jobId,
      mode: isInpaint ? 'inpaint' : 'text-to-image',
    };
  } catch (error) {
    if (aborted || options.signal?.aborted || scope.signal.aborted) {
      return { status: 'canceled' };
    }
    return {
      status: 'failed',
      message: error instanceof Error ? error.message : String(error),
    };
  } finally {
    unregister();
    options.signal?.removeEventListener('abort', cancelJob);
    scope.signal.removeEventListener('abort', cancelJob);
  }
}

export interface PassiveLifecycleCallbacks {
  /** Called on scope loss ONLY to abort active in-flight AI work. */
  readonly onAbortInFlightWork?: () => void;
  /** Called on transient disconnect (`retained: true`); local InvokeAI canvas/gallery MUST remain intact. */
  readonly onTransientDisconnect?: () => void;
  /** Called ONLY on explicit sign-out or revocation (`retained: false`). */
  readonly onAccountSessionCleared?: () => void;
}

/**
 * Passively attaches lifecycle listeners to the sibling `<nimi-shell>`.
 * Never prompts on page load and retains all local canvas layers, masks,
 * prompts, and gallery items on `nimi:scope-change({ scope: null, retained: true })`.
 */
export function attachPassiveNimiLifecycle(
  callbacks: PassiveLifecycleCallbacks = {},
  options: { readonly shell?: NimiShellElement | null } = {},
): () => void {
  let disposed = false;
  let boundShell: NimiShellElement | null = null;

  const onScopeChange = (event: Event) => {
    const detail = (
      event as CustomEvent<{
        scope?: unknown | null;
        retained?: boolean;
        reason?: string;
      }>
    ).detail;
    const nextScope = detail ? (detail.scope ?? null) : (boundShell?.scope ?? null);
    if (!nextScope) {
      abortAllActiveNimiOperations();
      callbacks.onAbortInFlightWork?.();
      if (
        detail?.retained === false &&
        (detail.reason === 'signed-out' || detail.reason === 'revoked')
      ) {
        callbacks.onAccountSessionCleared?.();
      } else {
        callbacks.onTransientDisconnect?.();
      }
    }
  };

  const onDisconnected = (event: Event) => {
    const detail = (
      event as CustomEvent<{ manual?: boolean; retained?: boolean }>
    ).detail;
    abortAllActiveNimiOperations();
    callbacks.onAbortInFlightWork?.();
    if (detail?.retained === false && detail?.manual === true) {
      callbacks.onAccountSessionCleared?.();
    } else {
      callbacks.onTransientDisconnect?.();
    }
  };

  const onRevoked = () => {
    abortAllActiveNimiOperations();
    callbacks.onAbortInFlightWork?.();
    callbacks.onAccountSessionCleared?.();
  };

  const bind = (shell: NimiShellElement) => {
    if (disposed || boundShell === shell) return;
    boundShell = shell;
    shell.addEventListener('nimi:scope-change', onScopeChange);
    shell.addEventListener('nimi:disconnected', onDisconnected);
    shell.addEventListener('nimi:revoked', onRevoked);
  };

  const immediate = options.shell ?? getNimiShell();
  if (immediate) {
    bind(immediate);
  } else if (typeof document !== 'undefined') {
    void waitForNimiShell({ timeoutMs: 8000 })
      .then((shell) => bind(shell))
      .catch(() => undefined);
  }

  return () => {
    disposed = true;
    if (boundShell) {
      boundShell.removeEventListener('nimi:scope-change', onScopeChange);
      boundShell.removeEventListener('nimi:disconnected', onDisconnected);
      boundShell.removeEventListener('nimi:revoked', onRevoked);
      boundShell = null;
    }
  };
}
