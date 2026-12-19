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
    let strength: number | undefined;

    const activeSlot = getNimiShell()?.getSlotState?.(SLOT_IMAGE_CANVAS) ?? null;
    const isCloudSlot = activeSlot?.source === 'cloud';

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
      if (!isCloudSlot) {
        const rawStrength = options.inpaint.strength ?? 0.75;
        strength = Math.max(0, Math.min(1, Number.isFinite(rawStrength) ? rawStrength : 0.75));
      }
    }

    // Leave aspectRatio, quality, and style empty so local stable-diffusion.cpp
    // drivers (which enforce WIDTHxHEIGHT size and reject aspectRatio/quality/style)
    // and cloud image dialects accept the canonical contract cleanly.
    const spec: NimiLocalAppImageGenerateSpec = {
      type: 'image-generate',
      prompt,
      negativePrompt: isCloudSlot ? '' : (options.negativePrompt?.trim() ?? ''),
      n: 1,
      size: `${alignedWidth}x${alignedHeight}`,
      aspectRatio: '',
      quality: '',
      style: '',
      ...(!isCloudSlot && options.seed !== undefined ? { seed: sanitizeSeed(options.seed) } : {}),
      ...(inputs ? { inputs } : {}),
      ...(strength !== undefined ? { strength } : {}),
      outputFormat: 'png',
    };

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
