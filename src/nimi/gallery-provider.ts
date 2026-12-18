import {
  getNimiShell,
  requireNimiRuntime,
  waitForNimiShell,
  type NimiAppScope,
  type NimiRequireRuntimeOptions,
  type NimiRequireRuntimeResult,
  type NimiShellElement,
} from '@nimiplatform/app-shell';
import type {
  NimiAppIntegrationProvider,
  NimiIntegrationProviderOperation,
} from '@nimiplatform/sdk/app';
import { normalizeHexPalette } from '@/core/artwork';
import {
  addGalleryAsset,
  clampCfgScale,
  clampSteps,
  createGalleryAssetFromRecipe,
  filterGalleryAssets,
  generateRandomSeed,
  loadWorkspaceState,
  normalizeDimension,
  normalizeSampler,
  sanitizeSeed,
  saveWorkspaceState,
} from '@/core/gallery';
import type { GalleryAsset, GenerationRecipe } from '@/core/types';

export const INVOKEAI_GALLERY_INTEGRATION_ID = 'io.github.nimiplatform.invokeai.gallery.v1';
export const INVOKEAI_GALLERY_DISPLAY_NAME = 'InvokeAI · Unified Canvas Gallery & Recipes';
export const INVOKEAI_GALLERY_LIST_OP = 'gallery.list_assets';
export const INVOKEAI_GALLERY_CREATE_OP = 'gallery.create_recipe';

export interface GalleryListAssetsInput {
  readonly query?: string;
  readonly tag?: string;
  readonly starredOnly?: boolean;
  readonly limit?: number;
}

export interface GalleryAssetSummary {
  readonly id: string;
  readonly title: string;
  readonly positivePrompt: string;
  readonly negativePrompt: string;
  readonly seed: number;
  readonly cfgScale: number;
  readonly steps: number;
  readonly sampler: string;
  readonly width: number;
  readonly height: number;
  readonly styleTags: readonly string[];
  readonly palette: readonly string[];
  readonly starred: boolean;
  readonly source: string;
  readonly updatedAt: string;
}

export interface GalleryListAssetsOutput {
  readonly totalAssets: number;
  readonly starredCount: number;
  readonly assets: readonly GalleryAssetSummary[];
}

export interface GalleryCreateRecipeInput {
  readonly title: string;
  readonly positivePrompt: string;
  readonly negativePrompt?: string;
  readonly seed?: number;
  readonly cfgScale?: number;
  readonly steps?: number;
  readonly sampler?: string;
  readonly width?: number;
  readonly height?: number;
  readonly styleTags?: readonly string[];
  readonly palette?: readonly string[];
  readonly compositionNotes?: string;
  readonly starred?: boolean;
}

export interface GalleryCreateRecipeOutput {
  readonly created: boolean;
  readonly asset: GalleryAssetSummary;
  readonly totalAssets: number;
}

export interface InvokeGalleryStoreBridge {
  readonly readGallery: () => readonly GalleryAsset[];
  readonly createRecipeAsset: (input: GalleryCreateRecipeInput) => {
    readonly asset: GalleryAsset;
    readonly totalAssets: number;
  };
}

const ASSET_SUMMARY_SCHEMA = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    title: { type: 'string' },
    positivePrompt: { type: 'string' },
    negativePrompt: { type: 'string' },
    seed: { type: 'integer' },
    cfgScale: { type: 'number' },
    steps: { type: 'integer' },
    sampler: { type: 'string' },
    width: { type: 'integer' },
    height: { type: 'integer' },
    styleTags: { type: 'array', items: { type: 'string' } },
    palette: { type: 'array', items: { type: 'string' } },
    starred: { type: 'boolean' },
    source: { type: 'string' },
    updatedAt: { type: 'string' },
  },
  required: [
    'id',
    'title',
    'positivePrompt',
    'negativePrompt',
    'seed',
    'cfgScale',
    'steps',
    'sampler',
    'width',
    'height',
    'styleTags',
    'palette',
    'starred',
    'source',
    'updatedAt',
  ],
};

const GALLERY_LIST_INPUT_SCHEMA = JSON.stringify({
  type: 'object',
  additionalProperties: false,
  properties: {
    query: { type: 'string', maxLength: 160 },
    tag: { type: 'string', maxLength: 48 },
    starredOnly: { type: 'boolean' },
    limit: { type: 'integer', minimum: 1, maximum: 100 },
  },
});

const GALLERY_LIST_OUTPUT_SCHEMA = JSON.stringify({
  type: 'object',
  additionalProperties: false,
  properties: {
    totalAssets: { type: 'integer' },
    starredCount: { type: 'integer' },
    assets: { type: 'array', items: ASSET_SUMMARY_SCHEMA },
  },
  required: ['totalAssets', 'starredCount', 'assets'],
});

const GALLERY_CREATE_INPUT_SCHEMA = JSON.stringify({
  type: 'object',
  additionalProperties: false,
  properties: {
    title: { type: 'string', minLength: 1, maxLength: 120 },
    positivePrompt: { type: 'string', minLength: 1, maxLength: 4000 },
    negativePrompt: { type: 'string', maxLength: 2000 },
    seed: { type: 'integer', minimum: 0, maximum: 2147483647 },
    cfgScale: { type: 'number', minimum: 1, maximum: 20 },
    steps: { type: 'integer', minimum: 10, maximum: 50 },
    sampler: { type: 'string', enum: ['Euler a', 'DPM++ 2M Karras', 'UniPC'] },
    width: { type: 'integer', minimum: 256, maximum: 1024 },
    height: { type: 'integer', minimum: 256, maximum: 1024 },
    styleTags: { type: 'array', items: { type: 'string', maxLength: 36 }, maxItems: 10 },
    palette: { type: 'array', items: { type: 'string', maxLength: 16 }, maxItems: 6 },
    compositionNotes: { type: 'string', maxLength: 600 },
    starred: { type: 'boolean' },
  },
  required: ['title', 'positivePrompt'],
});

const GALLERY_CREATE_OUTPUT_SCHEMA = JSON.stringify({
  type: 'object',
  additionalProperties: false,
  properties: {
    created: { type: 'boolean' },
    asset: ASSET_SUMMARY_SCHEMA,
    totalAssets: { type: 'integer' },
  },
  required: ['created', 'asset', 'totalAssets'],
});

export const INVOKEAI_GALLERY_OPERATIONS: readonly NimiIntegrationProviderOperation[] =
  Object.freeze([
    {
      name: INVOKEAI_GALLERY_LIST_OP,
      displayName: 'List InvokeAI gallery assets and recipes',
      description:
        'List saved artworks and generation recipes from the local InvokeAI gallery vault with optional filters by query, style tag, or starred flag.',
      inputSchemaJson: GALLERY_LIST_INPUT_SCHEMA,
      outputSchemaJson: GALLERY_LIST_OUTPUT_SCHEMA,
      effect: 'read',
      supportsCancel: false,
      retryPolicy: 'none',
    },
    {
      name: INVOKEAI_GALLERY_CREATE_OP,
      displayName: 'Create a new InvokeAI generation recipe in the Gallery',
      description:
        'Create and persist a structured generation recipe with palette-matched procedural preview artwork inside the local InvokeAI Gallery vault.',
      inputSchemaJson: GALLERY_CREATE_INPUT_SCHEMA,
      outputSchemaJson: GALLERY_CREATE_OUTPUT_SCHEMA,
      effect: 'write',
      supportsCancel: false,
      retryPolicy: 'none',
    },
  ]);

export function toGalleryAssetSummary(asset: GalleryAsset): GalleryAssetSummary {
  return {
    id: asset.id,
    title: asset.title,
    positivePrompt: asset.recipe.positivePrompt,
    negativePrompt: asset.recipe.negativePrompt,
    seed: asset.recipe.seed,
    cfgScale: asset.recipe.cfgScale,
    steps: asset.recipe.steps,
    sampler: asset.recipe.sampler,
    width: asset.recipe.width,
    height: asset.recipe.height,
    styleTags: [...asset.recipe.styleTags],
    palette: [...asset.recipe.palette],
    starred: asset.starred,
    source: asset.recipe.source,
    updatedAt: asset.updatedAt,
  };
}

export function selectGalleryAssetsSnapshot(
  gallery: readonly GalleryAsset[],
  input: GalleryListAssetsInput = {},
): GalleryListAssetsOutput {
  const limit =
    typeof input.limit === 'number' && Number.isFinite(input.limit)
      ? Math.max(1, Math.min(100, Math.floor(input.limit)))
      : 50;

  const filtered = filterGalleryAssets(gallery, {
    query: input.query,
    tag: input.tag,
    starredOnly: input.starredOnly,
  });

  return {
    totalAssets: gallery.length,
    starredCount: gallery.filter((a) => a.starred).length,
    assets: filtered.slice(0, limit).map(toGalleryAssetSummary),
  };
}

export function buildAssetFromCreateInput(input: GalleryCreateRecipeInput): GalleryAsset {
  const recipe: GenerationRecipe = {
    title: input.title.trim(),
    positivePrompt: input.positivePrompt.trim(),
    negativePrompt: input.negativePrompt?.trim() ?? '',
    seed: sanitizeSeed(input.seed, generateRandomSeed()),
    seedLocked: input.seed !== undefined,
    cfgScale: clampCfgScale(input.cfgScale, 7.5),
    steps: clampSteps(input.steps, 28),
    sampler: normalizeSampler(input.sampler, 'DPM++ 2M Karras'),
    width: normalizeDimension(input.width, 768),
    height: normalizeDimension(input.height, 512),
    palette: normalizeHexPalette(input.palette),
    styleTags: Array.from(
      new Set(
        (input.styleTags ?? [])
          .map((t) => t.trim())
          .filter((t) => t.length > 0 && t.length <= 36),
      ),
    ).slice(0, 10),
    compositionNotes: input.compositionNotes?.trim() ?? '',
    source: 'local',
  };

  return createGalleryAssetFromRecipe(recipe, { starred: Boolean(input.starred) });
}

export function createDefaultInvokeGalleryStore(): InvokeGalleryStoreBridge {
  return {
    readGallery: () => loadWorkspaceState().gallery,
    createRecipeAsset: (input) => {
      const current = loadWorkspaceState();
      const asset = buildAssetFromCreateInput(input);
      const nextGallery = addGalleryAsset(current.gallery, asset);
      saveWorkspaceState({
        ...current,
        gallery: nextGallery,
      });
      return { asset, totalAssets: nextGallery.length };
    },
  };
}

export function dispatchInvokeGalleryOperation(
  store: InvokeGalleryStoreBridge,
  operation: string,
  inputJson: string,
): unknown {
  let parsed: unknown = {};
  if (inputJson && inputJson.trim()) {
    try {
      parsed = JSON.parse(inputJson);
    } catch {
      throw new Error('INVOKEAI_INVALID_INPUT');
    }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('INVOKEAI_INVALID_INPUT');
  }
  const obj = parsed as Record<string, unknown>;

  if (operation === INVOKEAI_GALLERY_LIST_OP) {
    return selectGalleryAssetsSnapshot(store.readGallery(), {
      query: typeof obj.query === 'string' ? obj.query : undefined,
      tag: typeof obj.tag === 'string' ? obj.tag : undefined,
      starredOnly: typeof obj.starredOnly === 'boolean' ? obj.starredOnly : undefined,
      limit: typeof obj.limit === 'number' ? obj.limit : undefined,
    });
  }

  if (operation === INVOKEAI_GALLERY_CREATE_OP) {
    const title = typeof obj.title === 'string' ? obj.title.trim() : '';
    const positivePrompt =
      typeof obj.positivePrompt === 'string' ? obj.positivePrompt.trim() : '';
    if (!title || !positivePrompt) {
      throw new Error('INVOKEAI_RECIPE_FIELDS_REQUIRED');
    }

    const created = store.createRecipeAsset({
      title,
      positivePrompt,
      negativePrompt: typeof obj.negativePrompt === 'string' ? obj.negativePrompt : undefined,
      seed: typeof obj.seed === 'number' ? obj.seed : undefined,
      cfgScale: typeof obj.cfgScale === 'number' ? obj.cfgScale : undefined,
      steps: typeof obj.steps === 'number' ? obj.steps : undefined,
      sampler: typeof obj.sampler === 'string' ? obj.sampler : undefined,
      width: typeof obj.width === 'number' ? obj.width : undefined,
      height: typeof obj.height === 'number' ? obj.height : undefined,
      styleTags: Array.isArray(obj.styleTags)
        ? obj.styleTags.filter((t): t is string => typeof t === 'string')
        : undefined,
      palette: Array.isArray(obj.palette)
        ? obj.palette.filter((c): c is string => typeof c === 'string')
        : undefined,
      compositionNotes:
        typeof obj.compositionNotes === 'string' ? obj.compositionNotes : undefined,
      starred: typeof obj.starred === 'boolean' ? obj.starred : undefined,
    });

    const output: GalleryCreateRecipeOutput = {
      created: true,
      asset: toGalleryAssetSummary(created.asset),
      totalAssets: created.totalAssets,
    };
    return output;
  }

  throw new Error('INVOKEAI_UNSUPPORTED_OPERATION');
}

export async function serveInvokeGalleryIntegrationScope(
  provider: NimiAppIntegrationProvider,
  store: InvokeGalleryStoreBridge,
  signal: AbortSignal,
): Promise<void> {
  const target = await provider.registerProvider({
    integrationId: INVOKEAI_GALLERY_INTEGRATION_ID,
    displayName: INVOKEAI_GALLERY_DISPLAY_NAME,
    skill:
      'List local InvokeAI gallery artworks and embedded generation recipes, or create new structured visual recipes in the local InvokeAI Gallery vault.',
    operations: [...INVOKEAI_GALLERY_OPERATIONS],
  });

  try {
    while (!signal.aborted) {
      let batch;
      try {
        batch = await provider.pollProvider({ waitMs: 25000 });
      } catch {
        if (signal.aborted) break;
        await new Promise((resolve) => setTimeout(resolve, 1500));
        continue;
      }

      for (const call of batch.calls) {
        if (signal.aborted) return;
        let resultJson = '';
        let errorCode = '';
        try {
          if (call.targetRef !== target.targetRef) {
            throw new Error('INVOKEAI_TARGET_MISMATCH');
          }
          const payload = dispatchInvokeGalleryOperation(
            store,
            call.operation,
            call.inputJson,
          );
          resultJson = JSON.stringify(payload);
        } catch (cause) {
          resultJson = '';
          errorCode =
            cause instanceof Error && /^INVOKEAI_[A-Z_]+$/.test(cause.message)
              ? cause.message
              : 'INVOKEAI_OPERATION_FAILED';
        }
        if (!signal.aborted) {
          await provider
            .completeProvider({
              callId: call.callId,
              resultJson,
              errorCode,
            })
            .catch(() => undefined);
        }
      }
    }
  } finally {
    await provider
      .unregisterProvider({ targetRef: target.targetRef })
      .catch(() => undefined);
  }
}

/**
 * Resolves the integration provider directly from `scope.client.integration`
 * without importing runtime code from `@nimiplatform/sdk/app`.
 */
export function resolveIntegrationProviderFromScope(
  scope: NimiAppScope,
): NimiAppIntegrationProvider | null {
  const candidate = (
    scope.client as { integration?: Partial<NimiAppIntegrationProvider> }
  ).integration;
  if (
    candidate &&
    typeof candidate.registerProvider === 'function' &&
    typeof candidate.unregisterProvider === 'function' &&
    typeof candidate.pollProvider === 'function' &&
    typeof candidate.completeProvider === 'function'
  ) {
    return candidate as NimiAppIntegrationProvider;
  }
  return null;
}

/**
 * On-demand runtime helper for InvokeAI Gallery integration.
 * Intentionally omits `action` when calling `requireNimiRuntime` per Nimi integration contract.
 */
export async function requestInvokeIntegrationRuntime(
  options: {
    readonly feature?: string;
    readonly silent?: boolean;
    readonly signal?: AbortSignal;
    readonly requireRuntimeFn?: (
      opts?: NimiRequireRuntimeOptions,
    ) => Promise<NimiRequireRuntimeResult>;
  } = {},
): Promise<NimiRequireRuntimeResult> {
  const requireFn = options.requireRuntimeFn ?? requireNimiRuntime;
  return requireFn({
    feature: options.feature ?? 'InvokeAI Gallery Integration',
    ...(options.silent !== undefined ? { silent: options.silent } : {}),
    ...(options.signal ? { signal: options.signal } : {}),
  });
}

/**
 * Passively attaches to `<nimi-shell>` and serves `io.github.nimiplatform.invokeai.gallery.v1`
 * whenever a connected Runtime scope exposes `scope.client.integration`.
 */
export function attachInvokeGalleryIntegrationProvider(
  options: {
    readonly shell?: NimiShellElement | null;
    readonly store?: InvokeGalleryStoreBridge;
  } = {},
): () => void {
  const store = options.store ?? createDefaultInvokeGalleryStore();

  let disposed = false;
  let activeController: AbortController | null = null;
  let activeScopeRef: NimiAppScope | null = null;
  let boundShell: NimiShellElement | null = null;

  const stopCurrent = (): void => {
    activeController?.abort();
    activeController = null;
    activeScopeRef = null;
  };

  const startForScope = (scope: NimiAppScope | null | undefined): void => {
    if (disposed) return;
    if (!scope || scope.signal.aborted) {
      stopCurrent();
      return;
    }
    if (activeScopeRef === scope) return;
    stopCurrent();

    const provider = resolveIntegrationProviderFromScope(scope);
    if (!provider) return;

    const controller = new AbortController();
    activeController = controller;
    activeScopeRef = scope;

    const onScopeAbort = () => controller.abort();
    scope.signal.addEventListener('abort', onScopeAbort, { once: true });

    void serveInvokeGalleryIntegrationScope(provider, store, controller.signal)
      .catch(() => undefined)
      .finally(() => {
        scope.signal.removeEventListener('abort', onScopeAbort);
        if (activeController === controller) {
          activeController = null;
          activeScopeRef = null;
        }
      });
  };

  const onScopeChange = (event: Event): void => {
    const detail = (event as CustomEvent<{ scope?: NimiAppScope | null }>).detail;
    startForScope(detail?.scope ?? null);
  };

  const onDisconnected = (): void => {
    stopCurrent();
  };

  const onRevoked = (): void => {
    stopCurrent();
  };

  const bind = (shell: NimiShellElement): void => {
    if (disposed || boundShell === shell) return;
    boundShell = shell;
    shell.addEventListener('nimi:scope-change', onScopeChange);
    shell.addEventListener('nimi:disconnected', onDisconnected);
    shell.addEventListener('nimi:revoked', onRevoked);
    startForScope(shell.scope);
  };

  const immediate = options.shell ?? getNimiShell();
  if (immediate) {
    bind(immediate);
  } else if (typeof document !== 'undefined') {
    void waitForNimiShell({ timeoutMs: 15_000 })
      .then((shell) => bind(shell))
      .catch(() => undefined);
  }

  return () => {
    disposed = true;
    stopCurrent();
    if (boundShell) {
      boundShell.removeEventListener('nimi:scope-change', onScopeChange);
      boundShell.removeEventListener('nimi:disconnected', onDisconnected);
      boundShell.removeEventListener('nimi:revoked', onRevoked);
      boundShell = null;
    }
  };
}
