import type {
  NimiAppScope,
  NimiRequireRuntimeOptions,
  NimiRequireRuntimeResult,
  NimiShellElement,
} from '@nimiplatform/app-shell';
import type { NimiAppIntegrationProvider } from '@nimiplatform/sdk/app';
import { describe, expect, it, vi } from 'vitest';
import { createStarterGalleryAssets } from '@/core/gallery';
import type { GalleryAsset } from '@/core/types';
import {
  buildPromptDirectorMessages,
  buildRecipeAndAssetFromDirected,
  parseDirectedRecipe,
  SAMPLE_CREATIVE_IDEA,
} from '@/nimi/director';
import {
  buildAssetFromCreateInput,
  dispatchInvokeGalleryOperation,
  INVOKEAI_GALLERY_CREATE_OP,
  INVOKEAI_GALLERY_INTEGRATION_ID,
  INVOKEAI_GALLERY_LIST_OP,
  INVOKEAI_GALLERY_OPERATIONS,
  requestInvokeIntegrationRuntime,
  serveInvokeGalleryIntegrationScope,
  type InvokeGalleryStoreBridge,
} from '@/nimi/gallery-provider';
import {
  attachPassiveNimiLifecycle,
  buildImageGenerateSpecFromCapabilities,
  generateRuntimeCanvasImage,
  INVOKEAI_PROMPT_MAX_TOKENS,
  NIMI_CONNECTION_REQUIRED_REASON_CODE,
  registerActiveNimiOperation,
  resolveImageCapabilitiesFromSnapshot,
  SLOT_IMAGE_CANVAS,
  SLOT_PROMPT_ARCHITECT,
  streamPromptArchitectTurn,
} from '@/nimi/runtime';

describe('InvokeAI AI Prompt Director parser & runtime calls', () => {
  it('parses fenced JSON recipes, clamps parameters, and builds palette-matched gallery assets', () => {
    const raw = [
      'Here is your structured InvokeAI composition recipe:',
      '```json',
      JSON.stringify({
        title: 'Sunlit Kyoto Woodworking Studio',
        positivePrompt:
          'Sunlit Kyoto woodworking studio, curled hinoki cedar shavings on joinery bench, antique brass hand planes, diagonal warm morning window beams, 35mm Kodak Portra film grain',
        negativePrompt: 'plastic tools, fluorescent light, blurry grain, watermark',
        styleTags: ['#kyoto-craft', 'woodworking', '35mm-film', 'morning-light'],
        cfgScale: 24,
        steps: 64,
        width: 800,
        height: 500,
        palette: ['#1b1511', '#6e4929', '#d69c52', '#f8d288', 'invalid-color'],
        compositionNotes: 'Place brass plane on lower-left third catching the raking sunbeam.',
      }),
      '```',
    ].join('\n');

    const parsed = parseDirectedRecipe(raw);
    expect(parsed.valid).toBe(true);
    expect(parsed.directed).not.toBeNull();
    expect(parsed.directed!.title).toBe('Sunlit Kyoto Woodworking Studio');
    expect(parsed.directed!.cfgScale).toBe(20); // clamped to 1..20
    expect(parsed.directed!.steps).toBe(50); // clamped to 10..50
    expect(parsed.directed!.width).toBe(768); // snapped to 512/768/1024
    expect(parsed.directed!.height).toBe(512);
    expect(parsed.directed!.styleTags).toContain('kyoto-craft');
    expect(parsed.directed!.palette.every((c) => /^#[0-9a-fA-F]{6}$/.test(c))).toBe(true);

    const built = buildRecipeAndAssetFromDirected(parsed.directed!, { seed: 4242 });
    expect(built.recipe.source).toBe('ai-director');
    expect(built.recipe.seed).toBe(4242);
    expect(built.asset.thumbnailDataUrl.startsWith('data:image/svg+xml')).toBe(true);
  });

  it('rejects malformed or incomplete AI responses cleanly', () => {
    expect(parseDirectedRecipe('plain prose with no json').valid).toBe(false);
    expect(parseDirectedRecipe('{"title": "Only Title"}').valid).toBe(false);
  });

  it('streams prompt_architect with maxTokens 2048 and handles connection-required cleanly', async () => {
    const requireDisconnected = vi.fn(async (): Promise<NimiRequireRuntimeResult> => ({
      ok: false,
      reason: 'disconnected',
      reasonCode: NIMI_CONNECTION_REQUIRED_REASON_CODE,
      prompted: true,
      slotId: SLOT_PROMPT_ARCHITECT,
    }));

    const blocked = await streamPromptArchitectTurn({
      messages: buildPromptDirectorMessages(SAMPLE_CREATIVE_IDEA),
      requireRuntimeFn: requireDisconnected,
    });
    expect(blocked.status).toBe('connection-required');
    expect(requireDisconnected).toHaveBeenCalledWith(
      expect.objectContaining({
        feature: 'AI Prompt Director',
        slotId: SLOT_PROMPT_ARCHITECT,
      }),
    );

    const streamTurn = vi.fn(async () => ({
      cancel: vi.fn(async () => undefined),
      async *[Symbol.asyncIterator]() {
        yield { type: 'delta', sequence: '1', traceId: 't1', itemIndex: 0, text: '{"title":"Test",' };
        yield { type: 'delta', sequence: '2', traceId: 't1', itemIndex: 0, text: '"positivePrompt":"Sunlit bench"}' };
        yield { type: 'completed', sequence: '3', traceId: 't1', finishReason: 'stop' };
      },
    }));

    const fakeScope = {
      signal: new AbortController().signal,
      client: { ai: { text: { streamTurn } } },
    } as unknown as NimiAppScope;

    const deltas: string[] = [];
    const okResult = await streamPromptArchitectTurn({
      messages: buildPromptDirectorMessages(SAMPLE_CREATIVE_IDEA),
      onDelta: (chunk) => deltas.push(chunk),
      requireRuntimeFn: async () => ({ ok: true, scope: fakeScope }),
    });

    expect(okResult.status).toBe('completed');
    expect(deltas).toHaveLength(2);
    expect(streamTurn).toHaveBeenCalledWith(
      expect.objectContaining({
        selection: { slotId: SLOT_PROMPT_ARCHITECT },
        maxTokens: INVOKEAI_PROMPT_MAX_TOKENS,
      }),
    );
  });

  it('invokes verified SDK scenarioJobs.submit + artifacts.read for optional image_canvas slot', async () => {
    const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
    const submit = vi.fn(async () => ({
      job: {
        jobId: 'job-img-1',
        scenarioType: 'image-generate',
        status: 'running',
        progressPercent: 25,
        progressCurrentStep: 1,
        progressTotalSteps: 4,
        reasonCode: '',
        reasonDetail: '',
        artifacts: [],
        traceId: 'trace-1',
        createdAt: null,
        updatedAt: null,
      },
    }));

    const subscribe = vi.fn(async () => ({
      cancel: vi.fn(async () => undefined),
      async *[Symbol.asyncIterator]() {
        yield {
          eventType: 'completed',
          sequence: '2',
          traceId: 'trace-1',
          timestamp: null,
          job: {
            jobId: 'job-img-1',
            scenarioType: 'image-generate',
            status: 'completed',
            progressPercent: 100,
            progressCurrentStep: 4,
            progressTotalSteps: 4,
            reasonCode: '',
            reasonDetail: '',
            artifacts: [
              {
                artifactRole: 'primary',
                artifactId: 'art-1',
                mimeType: 'image/png',
                bytes: new Uint8Array(),
                sizeBytes: pngBytes.byteLength,
                sha256: 'abc',
                durationMs: 0,
                width: 768,
                height: 512,
                sampleRateHz: 0,
                channels: 0,
                seed: 9981,
              },
            ],
            traceId: 'trace-1',
            createdAt: null,
            updatedAt: null,
          },
        };
      },
    }));

    const readArtifact = vi.fn(async () => ({
      bytes: pngBytes,
      mimeType: 'image/png',
      sizeBytes: pngBytes.byteLength,
    }));

    const fakeScope = {
      signal: new AbortController().signal,
      client: {
        ai: {
          scenarioJobs: { submit, subscribe, get: vi.fn(), cancel: vi.fn() },
          artifacts: { read: readArtifact },
        },
      },
    } as unknown as NimiAppScope;

    const requireFn = vi.fn(async (): Promise<NimiRequireRuntimeResult> => ({
      ok: true,
      scope: fakeScope,
    }));

    const result = await generateRuntimeCanvasImage({
      prompt: 'Sunlit Kyoto cedar studio',
      negativePrompt: 'blurry',
      width: 768,
      height: 512,
      seed: 9981,
      requireRuntimeFn: requireFn,
    });

    expect(requireFn).toHaveBeenCalledWith(
      expect.objectContaining({
        feature: 'AI Image Canvas',
        slotId: SLOT_IMAGE_CANVAS,
      }),
    );
    expect(submit).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'image-generate',
        size: '768x512',
        aspectRatio: '',
        quality: '',
        style: '',
        outputFormat: 'png',
      }),
      { selection: { slotId: SLOT_IMAGE_CANVAS } },
    );
    expect(readArtifact).toHaveBeenCalledWith('art-1');
    expect(result.status).toBe('completed');
    if (result.status === 'completed') {
      expect(result.imageDataUrl.startsWith('data:image/png;base64,')).toBe(true);
      expect(result.width).toBe(768);
      expect(result.height).toBe(512);
      expect(result.mode).toBe('text-to-image');
    }
  });

  it('uploads pixel-aligned source + mask PNGs via artifacts.uploadStream and submits canonical inpaint inputs', async () => {
    const sourcePng = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2]);
    const maskPng = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 3, 4]);
    const resultPng = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 9, 9]);

    let uploadIndex = 0;
    const uploadStream = vi.fn(async (input: { body: Uint8Array; mimeType: string }) => {
      uploadIndex += 1;
      return {
        artifactId: uploadIndex === 1 ? 'art-src-1' : 'art-mask-1',
        sizeBytes: input.body.byteLength,
        mimeType: input.mimeType,
      };
    });

    const submit = vi.fn(async () => ({
      job: {
        jobId: 'job-inpaint-1',
        scenarioType: 'image-generate',
        status: 'completed',
        progressPercent: 100,
        progressCurrentStep: 4,
        progressTotalSteps: 4,
        reasonCode: '',
        reasonDetail: '',
        artifacts: [
          {
            artifactRole: 'primary',
            artifactId: 'art-out-1',
            mimeType: 'image/png',
            bytes: resultPng,
            sizeBytes: resultPng.byteLength,
            sha256: 'def',
            durationMs: 0,
            width: 512,
            height: 512,
            sampleRateHz: 0,
            channels: 0,
            seed: 777,
          },
        ],
        traceId: 'trace-inpaint',
        createdAt: null,
        updatedAt: null,
      },
    }));

    const fakeScope = {
      signal: new AbortController().signal,
      client: {
        ai: {
          scenarioJobs: { submit, subscribe: vi.fn(), get: vi.fn(), cancel: vi.fn() },
          artifacts: { read: vi.fn(), uploadStream },
        },
      },
    } as unknown as NimiAppScope;

    const result = await generateRuntimeCanvasImage({
      prompt: 'Replace masked region with warm golden lantern',
      negativePrompt: 'blurry',
      width: 510,
      height: 514,
      seed: 777,
      inpaint: {
        sourcePngBytes: sourcePng,
        maskPngBytes: maskPng,
        strength: 0.72,
      },
      requireRuntimeFn: async () => ({ ok: true, scope: fakeScope }),
    });

    expect(uploadStream).toHaveBeenCalledTimes(2);
    expect(uploadStream).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ body: sourcePng, mimeType: 'image/png' }),
    );
    expect(uploadStream).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ body: maskPng, mimeType: 'image/png' }),
    );
    expect(submit).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'image-generate',
        size: '512x512',
        aspectRatio: '',
        quality: '',
        style: '',
        strength: 0.72,
        outputFormat: 'png',
        inputs: [
          {
            role: 'source',
            mediaKind: 'image',
            ref: { artifactId: 'art-src-1', displayName: 'canvas-source.png' },
          },
          {
            role: 'mask',
            mediaKind: 'image',
            ref: { artifactId: 'art-mask-1', displayName: 'canvas-mask.png' },
          },
        ],
      }),
      { selection: { slotId: SLOT_IMAGE_CANVAS } },
    );
    expect(result.status).toBe('completed');
    if (result.status === 'completed') {
      expect(result.mode).toBe('inpaint');
      expect(result.width).toBe(512);
      expect(result.height).toBe(512);
    }
  });

  it('adapts negativePrompt, seed, strength, size/aspectRatio, outputFormat & input roles strictly from model capabilityProfile', async () => {
    // 1. Local instruction-edit model (e.g. flux3-klein): local route, but supportsNegativePrompt=false & supportsStrength=false
    const localInstructionCaps = resolveImageCapabilitiesFromSnapshot({
      config: null,
      revision: '1',
      effectiveSelections: [
        {
          capabilityContract: 'image.generate',
          state: 'ready',
          resource: null,
          reasons: [],
          capabilityProfile: {
            wireDialect: 'sdcpp.flux3_klein',
            inputRoles: [
              {
                role: 'source',
                mediaKind: 'image',
                minItems: 0,
                acceptedMimeTypes: ['image/png'],
                carrierMode: 'artifact_only',
              },
              {
                role: 'mask',
                mediaKind: 'image',
                minItems: 0,
                acceptedMimeTypes: ['image/png'],
                carrierMode: 'artifact_only',
              },
            ],
            silentIgnoreFields: [],
            detail: {
              oneofKind: 'image',
              image: {
                supportedBackgrounds: [],
                supportedControlTypes: [],
                supportedOutputFormats: ['png'],
                supportedSizes: [],
                supportedAspectRatios: [],
                supportsNegativePrompt: false,
                supportsSeed: true,
                supportsStrength: false,
                supportedScales: [],
              },
            },
          },
        },
      ],
    });
    const fluxSpec = buildImageGenerateSpecFromCapabilities({
      prompt: 'Edit lantern to warm brass',
      negativePrompt: 'blurry, lowres',
      alignedWidth: 768,
      alignedHeight: 512,
      seed: 4242,
      inputs: [
        { role: 'source', mediaKind: 'image', ref: { artifactId: 'src-1' } },
        { role: 'mask', mediaKind: 'image', ref: { artifactId: 'mask-1' } },
      ],
      rawStrength: 0.75,
      capabilities: localInstructionCaps,
    });
    expect(fluxSpec.negativePrompt).toBe('');
    expect(fluxSpec.seed).toBe(4242);
    expect('strength' in fluxSpec).toBe(false);
    expect(fluxSpec.size).toBe('768x512');
    expect(fluxSpec.aspectRatio).toBe('');
    expect(fluxSpec.outputFormat).toBe('png');

    // 2. Cloud scale-tier + aspect-ratio model (e.g. gemini.images): supportedSizes=['1K','2K','4K'], supportedAspectRatios=['1:1','3:2','2:3'], supportsSeed=true, supportsNegativePrompt=false, supportsStrength=false
    const cloudAspectCaps = resolveImageCapabilitiesFromSnapshot({
      config: null,
      revision: '2',
      effectiveSelections: [
        {
          capabilityContract: 'image.generate',
          state: 'ready',
          resource: null,
          reasons: [],
          capabilityProfile: {
            wireDialect: 'gemini.images',
            inputRoles: [],
            silentIgnoreFields: [],
            detail: {
              oneofKind: 'image',
              image: {
                supportedBackgrounds: [],
                supportedControlTypes: [],
                supportedOutputFormats: ['png', 'jpeg'],
                supportedSizes: ['1K', '2K', '4K'],
                supportedAspectRatios: ['1:1', '3:2', '2:3'],
                supportsNegativePrompt: false,
                supportsSeed: true,
                supportsStrength: false,
                supportedScales: [],
              },
            },
          },
        },
      ],
    });
    const geminiSpec = buildImageGenerateSpecFromCapabilities({
      prompt: 'Sunlit cedar workshop',
      negativePrompt: 'watermark',
      alignedWidth: 768,
      alignedHeight: 512,
      seed: 999,
      capabilities: cloudAspectCaps,
    });
    expect(geminiSpec.size).toBe('1K');
    expect(geminiSpec.aspectRatio).toBe('3:2');
    expect(geminiSpec.negativePrompt).toBe('');
    expect(geminiSpec.seed).toBe(999);
    expect(geminiSpec.outputFormat).toBe('png');

    // 3. Rejects masked inpainting before upload when selected model lacks source/mask inputRoles
    const uploadStream = vi.fn();
    const nonInpaintScope = {
      signal: new AbortController().signal,
      client: {
        aiConfig: {
          get: vi.fn(async () => ({
            config: null,
            revision: '2',
            effectiveSelections: [
              {
                capabilityContract: 'image.generate',
                state: 'ready',
                resource: null,
                reasons: [],
                capabilityProfile: cloudAspectCaps.profile!,
              },
            ],
          })),
        },
        ai: {
          scenarioJobs: { submit: vi.fn(), subscribe: vi.fn(), get: vi.fn(), cancel: vi.fn() },
          artifacts: { read: vi.fn(), uploadStream },
        },
      },
    } as unknown as NimiAppScope;

    const rejected = await generateRuntimeCanvasImage({
      prompt: 'Inpaint lantern',
      width: 512,
      height: 512,
      inpaint: {
        sourcePngBytes: new Uint8Array([1, 2, 3]),
        maskPngBytes: new Uint8Array([4, 5, 6]),
      },
      requireRuntimeFn: async () => ({ ok: true, scope: nonInpaintScope }),
    });
    expect(rejected.status).toBe('failed');
    expect(uploadStream).not.toHaveBeenCalled();
  });
});

describe('InvokeAI Gallery Integration Provider (io.github.nimiplatform.invokeai.gallery.v1)', () => {
  it('declares strict retryPolicy none, supportsCancel false, and omits action in requireNimiRuntime', async () => {
    expect(INVOKEAI_GALLERY_INTEGRATION_ID).toBe('io.github.nimiplatform.invokeai.gallery.v1');
    expect(INVOKEAI_GALLERY_OPERATIONS.map((o) => o.name)).toEqual([
      INVOKEAI_GALLERY_LIST_OP,
      INVOKEAI_GALLERY_CREATE_OP,
    ]);
    for (const op of INVOKEAI_GALLERY_OPERATIONS) {
      expect(op.retryPolicy).toBe('none');
      expect(op.supportsCancel).toBe(false);
    }

    const capturedOpts: NimiRequireRuntimeOptions[] = [];
    await requestInvokeIntegrationRuntime({
      requireRuntimeFn: async (opts) => {
        capturedOpts.push(opts ?? {});
        return {
          ok: false,
          reason: 'disconnected',
          reasonCode: NIMI_CONNECTION_REQUIRED_REASON_CODE,
          prompted: true,
        };
      },
    });
    expect(capturedOpts[0]).not.toHaveProperty('action');
  });

  it('serves gallery.list_assets and gallery.create_recipe end-to-end through provider loop', async () => {
    let gallery: GalleryAsset[] = [...createStarterGalleryAssets()];
    const store: InvokeGalleryStoreBridge = {
      readGallery: () => gallery,
      createRecipeAsset: (input) => {
        const asset = buildAssetFromCreateInput(input);
        gallery = [asset, ...gallery];
        return { asset, totalAssets: gallery.length };
      },
    };

    // Direct dispatch checks
    const listOut = dispatchInvokeGalleryOperation(
      store,
      INVOKEAI_GALLERY_LIST_OP,
      JSON.stringify({ query: 'Brutalist' }),
    ) as { totalAssets: number; assets: Array<{ title: string }> };
    expect(listOut.totalAssets).toBe(4);
    expect(listOut.assets).toHaveLength(1);
    expect(listOut.assets[0]?.title).toBe('Brutalist Rain Station');

    // Full serve loop test
    const controller = new AbortController();
    const completedCalls: Array<{ callId: string; resultJson: string; errorCode: string }> = [];
    let pollCount = 0;

    const registerProvider = vi.fn(async () => ({ targetRef: 'target-inv-1' }));
    const unregisterProvider = vi.fn(async () => ({ removed: true }));
    const pollProvider = vi.fn(async () => {
      pollCount += 1;
      if (pollCount === 1) {
        return {
          calls: [
            {
              callId: 'call-1',
              targetRef: 'target-inv-1',
              operation: INVOKEAI_GALLERY_CREATE_OP,
              inputJson: JSON.stringify({
                title: 'Botanical Glasshouse',
                positivePrompt:
                  'Victorian iron conservatory glowing with warm lanterns in dusk mist',
                cfgScale: 8,
                steps: 30,
                width: 768,
                height: 512,
              }),
            },
          ],
          canceledCallIds: [],
        };
      }
      controller.abort();
      return { calls: [], canceledCallIds: [] };
    });
    const completeProvider = vi.fn(
      async (input: { callId: string; resultJson: string; errorCode: string }) => {
        completedCalls.push(input);
        return { accepted: true };
      },
    );

    const provider = {
      registerProvider,
      unregisterProvider,
      pollProvider,
      completeProvider,
    } as unknown as NimiAppIntegrationProvider;

    await serveInvokeGalleryIntegrationScope(provider, store, controller.signal);

    expect(provider.registerProvider).toHaveBeenCalledWith(
      expect.objectContaining({
        integrationId: INVOKEAI_GALLERY_INTEGRATION_ID,
      }),
    );
    expect(completedCalls).toHaveLength(1);
    expect(completedCalls[0]?.errorCode).toBe('');
    const createdPayload = JSON.parse(completedCalls[0]!.resultJson) as {
      created: boolean;
      totalAssets: number;
      asset: { title: string };
    };
    expect(createdPayload.created).toBe(true);
    expect(createdPayload.totalAssets).toBe(5);
    expect(createdPayload.asset.title).toBe('Botanical Glasshouse');
    expect(provider.unregisterProvider).toHaveBeenCalledWith({
      targetRef: 'target-inv-1',
    });
  });

  it('retains local workspace on transient disconnect while aborting active Nimi operations', () => {
    const fakeShell = document.createElement('div') as unknown as NimiShellElement;
    const cancelOp = vi.fn();
    registerActiveNimiOperation(cancelOp);

    const onTransient = vi.fn();
    const onCleared = vi.fn();
    const detach = attachPassiveNimiLifecycle(
      {
        onTransientDisconnect: onTransient,
        onAccountSessionCleared: onCleared,
      },
      { shell: fakeShell },
    );

    fakeShell.dispatchEvent(
      new CustomEvent('nimi:scope-change', {
        detail: { scope: null, retained: true, reason: 'transient-disconnect' },
      }),
    );

    expect(cancelOp).toHaveBeenCalledTimes(1);
    expect(onTransient).toHaveBeenCalledTimes(1);
    expect(onCleared).not.toHaveBeenCalled();

    detach();
  });
});
