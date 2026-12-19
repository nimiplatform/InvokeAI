import { buildRecipeArtworkDataUrl, normalizeHexPalette } from './artwork';
import { createDefaultCanvasSnapshot, createEmptyHistory } from './canvas';
import {
  MAX_SEED,
  SAMPLERS,
  type GalleryAsset,
  type GenerationRecipe,
  type InvokeWorkspaceState,
  type SamplerName,
} from './types';

export const WORKSPACE_STORAGE_KEY = 'invokeai.nimi.workspace.v1';
export const RECIPE_EXPORT_SCHEMA = 'invokeai.nimi.recipe.v1';
export const VAULT_EXPORT_SCHEMA = 'invokeai.nimi.vault.v1';

export function sanitizeSeed(seed: unknown, fallback = 42819204): number {
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    const rounded = Math.abs(Math.floor(seed));
    return Math.min(MAX_SEED, rounded);
  }
  return fallback;
}

export function generateRandomSeed(): number {
  return Math.floor(Math.random() * MAX_SEED);
}

export function clampCfgScale(value: unknown, fallback = 7.5): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.round(Math.max(1, Math.min(20, value)) * 2) / 2;
  }
  return fallback;
}

export function clampSteps(value: unknown, fallback = 28): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.round(Math.max(10, Math.min(50, value)));
  }
  return fallback;
}

export function normalizeSampler(value: unknown, fallback: SamplerName = 'DPM++ 2M Karras'): SamplerName {
  if (typeof value === 'string') {
    const found = SAMPLERS.find((s) => s.toLowerCase() === value.trim().toLowerCase());
    if (found) return found;
  }
  return fallback;
}

export function normalizeDimension(value: unknown, fallback = 768): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    const clamped = Math.max(256, Math.min(1024, Math.round(value / 64) * 64));
    return clamped;
  }
  return fallback;
}

function makeStarterAsset(input: {
  readonly id: string;
  readonly proceduralKey: string;
  readonly createdAt: string;
  readonly starred?: boolean;
  readonly recipe: GenerationRecipe;
}): GalleryAsset {
  return {
    id: input.id,
    title: input.recipe.title,
    createdAt: input.createdAt,
    updatedAt: input.createdAt,
    starred: Boolean(input.starred),
    proceduralKey: input.proceduralKey,
    thumbnailDataUrl: buildRecipeArtworkDataUrl(input.recipe, input.proceduralKey),
    recipe: input.recipe,
  };
}

export function createStarterGalleryAssets(): readonly GalleryAsset[] {
  return [
    makeStarterAsset({
      id: 'starter-bioluminescent-terrarium',
      proceduralKey: 'bioluminescent-terrarium',
      createdAt: '2026-04-01T09:00:00.000Z',
      starred: true,
      recipe: {
        title: 'Bioluminescent Terrarium',
        positivePrompt:
          'Hand-blown glass sphere terrarium glowing with cyan bioluminescent ferns, velvet moss stones, floating golden spore motes, dark botanical apothecary studio, macro 85mm lens, crisp glass rim reflections',
        negativePrompt:
          'washed out, plastic texture, harsh flash, cluttered background, low contrast, watermark, text',
        seed: 74920314,
        seedLocked: true,
        cfgScale: 7.5,
        steps: 30,
        sampler: 'DPM++ 2M Karras',
        width: 768,
        height: 768,
        palette: ['#071820', '#113b3e', '#2cf2c2', '#ffd97d', '#0b8c7c'],
        styleTags: ['botanical-macro', 'bioluminescence', 'glasswork', 'studio-dark'],
        compositionNotes:
          'Centered circular glass vessel with glowing flora rising slightly off-axis and specular arc highlight at upper left.',
        source: 'starter',
      },
    }),
    makeStarterAsset({
      id: 'starter-brutalist-rain-station',
      proceduralKey: 'brutalist-rain-station',
      createdAt: '2026-04-02T14:20:00.000Z',
      starred: true,
      recipe: {
        title: 'Brutalist Rain Station',
        positivePrompt:
          'Monolithic raw concrete transit hall at dusk during heavy rain, cavernous arched vaults, warm sodium-amber beacon glowing through mist, mirror-wet slate platform reflections, cinematic architectural photography',
        negativePrompt:
          'sunny sky, cartoon, neon pink overload, crooked perspective, blurry architecture, logo',
        seed: 318940212,
        seedLocked: true,
        cfgScale: 8,
        steps: 32,
        sampler: 'Euler a',
        width: 768,
        height: 512,
        palette: ['#151821', '#272c38', '#f5a623', '#ffd27d', '#8da4c8'],
        styleTags: ['brutalism', 'rain-noir', 'architectural', 'amber-keylight'],
        compositionNotes:
          'One-point perspective concrete vaults converging on an amber overhead lamp whose glow stretches across the wet floor.',
        source: 'starter',
      },
    }),
    makeStarterAsset({
      id: 'starter-ceramic-tea-still-life',
      proceduralKey: 'ceramic-tea-still-life',
      createdAt: '2026-04-03T07:45:00.000Z',
      starred: false,
      recipe: {
        title: 'Ceramic Tea Still Life',
        positivePrompt:
          'Wabi-sabi ash-glazed stoneware kyusu teapot beside a handmade celadon matcha chawan bowl on aged cedar planks, diagonal warm morning window light beam, delicate rising steam, medium format film grain',
        negativePrompt:
          'glossy 3d render, fluorescent light, synthetic marble, oversaturated green, distorted spout',
        seed: 512084931,
        seedLocked: false,
        cfgScale: 6.5,
        steps: 26,
        sampler: 'UniPC',
        width: 768,
        height: 512,
        palette: ['#231e1b', '#6b4b32', '#d8c3a5', '#8bb174', '#ffe0a3'],
        styleTags: ['still-life', 'wabi-sabi', 'natural-light', '35mm-film'],
        compositionNotes:
          'Asymmetric rule-of-thirds tabletop balance: teapot left of center anchoring a diagonal sunbeam toward the steaming cup.',
        source: 'starter',
      },
    }),
    makeStarterAsset({
      id: 'starter-paper-cut-alpine-map',
      proceduralKey: 'paper-cut-alpine-map',
      createdAt: '2026-04-04T18:10:00.000Z',
      starred: false,
      recipe: {
        title: 'Paper-Cut Alpine Map',
        positivePrompt:
          'Multi-layered handcrafted paper-cut topographic alpine range, crisp elevation contour strata in warm ivory, slate blue, and deep indigo cardstock, glowing amber sun disc, tactile studio shadows, cartographic diorama',
        negativePrompt:
          'photorealistic snow noise, flat vector without depth, messy glue, unreadable text, muddy colors',
        seed: 90411277,
        seedLocked: true,
        cfgScale: 7,
        steps: 28,
        sampler: 'DPM++ 2M Karras',
        width: 512,
        height: 512,
        palette: ['#1e2742', '#445878', '#8fa3bf', '#e8e2d5', '#f5a623'],
        styleTags: ['papercraft', 'topographic', 'layered-depth', 'editorial-illustration'],
        compositionNotes:
          'Stacked paper ridge planes stepping forward from bright snow peaks to dark slate foreground with dashed contour paths.',
        source: 'starter',
      },
    }),
  ];
}

export function createInitialWorkspaceState(): InvokeWorkspaceState {
  const starters = createStarterGalleryAssets();
  const initialAsset = starters[0]!;
  return {
    canvas: createDefaultCanvasSnapshot(initialAsset),
    canvasRevision: 0,
    history: createEmptyHistory(),
    recipe: { ...initialAsset.recipe },
    gallery: starters,
    activeGalleryId: initialAsset.id,
    tool: 'brush',
    brush: {
      size: 18,
      opacity: 0.9,
      color: '#f5a623',
      maskOpacity: 0.55,
    },
    viewMode: 'linear',
  };
}

export function createGalleryAssetFromRecipe(
  recipe: GenerationRecipe,
  options: {
    readonly id?: string;
    readonly thumbnailDataUrl?: string;
    readonly proceduralKey?: string;
    readonly starred?: boolean;
  } = {},
): GalleryAsset {
  const now = new Date().toISOString();
  const normalizedRecipe: GenerationRecipe = {
    ...recipe,
    title: recipe.title.trim() || 'Untitled Invoke Recipe',
    seed: sanitizeSeed(recipe.seed),
    cfgScale: clampCfgScale(recipe.cfgScale),
    steps: clampSteps(recipe.steps),
    sampler: normalizeSampler(recipe.sampler),
    width: normalizeDimension(recipe.width, 768),
    height: normalizeDimension(recipe.height, 512),
    palette: normalizeHexPalette(recipe.palette),
    styleTags: Array.from(
      new Set(
        recipe.styleTags
          .map((t) => t.trim())
          .filter((t) => t.length > 0 && t.length <= 36),
      ),
    ).slice(0, 10),
  };

  return {
    id:
      options.id ??
      `inv-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    title: normalizedRecipe.title,
    createdAt: now,
    updatedAt: now,
    starred: Boolean(options.starred),
    proceduralKey: options.proceduralKey,
    thumbnailDataUrl:
      options.thumbnailDataUrl ||
      buildRecipeArtworkDataUrl(normalizedRecipe, options.proceduralKey),
    recipe: normalizedRecipe,
  };
}

export function addGalleryAsset(
  gallery: readonly GalleryAsset[],
  asset: GalleryAsset,
): readonly GalleryAsset[] {
  return [asset, ...gallery.filter((item) => item.id !== asset.id)];
}

export function removeGalleryAsset(
  gallery: readonly GalleryAsset[],
  assetId: string,
): readonly GalleryAsset[] {
  return gallery.filter((item) => item.id !== assetId);
}

export function toggleGalleryAssetStar(
  gallery: readonly GalleryAsset[],
  assetId: string,
): readonly GalleryAsset[] {
  return gallery.map((item) =>
    item.id === assetId
      ? { ...item, starred: !item.starred, updatedAt: new Date().toISOString() }
      : item,
  );
}

export function filterGalleryAssets(
  gallery: readonly GalleryAsset[],
  options: {
    readonly query?: string;
    readonly starredOnly?: boolean;
    readonly tag?: string;
  } = {},
): readonly GalleryAsset[] {
  const q = options.query?.trim().toLowerCase() ?? '';
  const tag = options.tag?.trim().toLowerCase() ?? '';

  return gallery.filter((item) => {
    if (options.starredOnly && !item.starred) return false;
    if (tag && !item.recipe.styleTags.some((t) => t.toLowerCase() === tag)) {
      return false;
    }
    if (q) {
      const hay = [
        item.title,
        item.recipe.positivePrompt,
        item.recipe.negativePrompt,
        item.recipe.sampler,
        item.recipe.styleTags.join(' '),
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function exportRecipeJson(recipe: GenerationRecipe): string {
  return JSON.stringify(
    {
      schema: RECIPE_EXPORT_SCHEMA,
      exportedAt: new Date().toISOString(),
      recipe,
    },
    null,
    2,
  );
}

export function exportVaultJson(
  gallery: readonly GalleryAsset[],
  activeRecipe: GenerationRecipe,
): string {
  return JSON.stringify(
    {
      schema: VAULT_EXPORT_SCHEMA,
      exportedAt: new Date().toISOString(),
      activeRecipe,
      gallery,
    },
    null,
    2,
  );
}

export interface ImportedRecipeBundle {
  readonly ok: true;
  readonly activeRecipe: GenerationRecipe;
  readonly importedAssets: readonly GalleryAsset[];
}

export interface ImportedRecipeError {
  readonly ok: false;
  readonly error: string;
}

function parseRecipeRecord(raw: unknown): GenerationRecipe | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const positivePrompt =
    typeof obj.positivePrompt === 'string'
      ? obj.positivePrompt.trim()
      : typeof obj.prompt === 'string'
        ? obj.prompt.trim()
        : '';
  if (!positivePrompt) return null;

  const title =
    typeof obj.title === 'string' && obj.title.trim()
      ? obj.title.trim().slice(0, 120)
      : positivePrompt.slice(0, 48);

  const negativePrompt =
    typeof obj.negativePrompt === 'string' ? obj.negativePrompt.trim() : '';

  const styleTags = Array.isArray(obj.styleTags)
    ? obj.styleTags
        .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
        .map((t) => t.trim())
        .slice(0, 10)
    : [];

  const palette = normalizeHexPalette(
    Array.isArray(obj.palette)
      ? obj.palette.filter((c): c is string => typeof c === 'string')
      : undefined,
  );

  return {
    title,
    positivePrompt,
    negativePrompt,
    seed: sanitizeSeed(obj.seed, generateRandomSeed()),
    seedLocked: Boolean(obj.seedLocked),
    cfgScale: clampCfgScale(obj.cfgScale, 7.5),
    steps: clampSteps(obj.steps, 28),
    sampler: normalizeSampler(obj.sampler),
    width: normalizeDimension(obj.width, 768),
    height: normalizeDimension(obj.height, 512),
    palette,
    styleTags,
    compositionNotes:
      typeof obj.compositionNotes === 'string' ? obj.compositionNotes.trim() : '',
    source: 'imported',
  };
}

export function importRecipeOrVaultJson(
  rawJson: string,
): ImportedRecipeBundle | ImportedRecipeError {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: 'Invalid JSON file. Could not parse recipe payload.' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Recipe JSON must be an object.' };
  }

  const obj = parsed as Record<string, unknown>;

  // Case 1: Full gallery vault export
  if (Array.isArray(obj.gallery)) {
    const importedAssets: GalleryAsset[] = [];
    for (const entry of obj.gallery) {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
      const rec = entry as Record<string, unknown>;
      const recipe = parseRecipeRecord(rec.recipe ?? rec);
      if (!recipe) continue;
      const thumb =
        typeof rec.thumbnailDataUrl === 'string' &&
        rec.thumbnailDataUrl.startsWith('data:image/')
          ? rec.thumbnailDataUrl
          : undefined;
      importedAssets.push(
        createGalleryAssetFromRecipe(recipe, {
          thumbnailDataUrl: thumb,
          proceduralKey:
            typeof rec.proceduralKey === 'string' ? rec.proceduralKey : undefined,
          starred: Boolean(rec.starred),
        }),
      );
    }

    const activeRecipe =
      parseRecipeRecord(obj.activeRecipe) ?? importedAssets[0]?.recipe ?? null;

    if (!activeRecipe) {
      return {
        ok: false,
        error: 'Vault JSON did not contain any valid InvokeAI recipes.',
      };
    }

    return { ok: true, activeRecipe, importedAssets };
  }

  // Case 2: Single recipe envelope or bare recipe object
  const recipe = parseRecipeRecord(obj.recipe ?? obj);
  if (!recipe) {
    return {
      ok: false,
      error: 'Recipe JSON must include a non-empty `positivePrompt` field.',
    };
  }

  const asset = createGalleryAssetFromRecipe(recipe);
  return {
    ok: true,
    activeRecipe: recipe,
    importedAssets: [asset],
  };
}

interface PersistedWorkspacePayload {
  readonly version: 1;
  readonly recipe: GenerationRecipe;
  readonly gallery: readonly GalleryAsset[];
  readonly activeGalleryId: string | null;
  readonly canvas: InvokeWorkspaceState['canvas'];
  readonly viewMode: InvokeWorkspaceState['viewMode'];
}

export function loadWorkspaceState(
  storage: Pick<Storage, 'getItem'> | null = typeof window !== 'undefined'
    ? window.localStorage
    : null,
): InvokeWorkspaceState {
  const initial = createInitialWorkspaceState();
  if (!storage) return initial;

  try {
    const raw = storage.getItem(WORKSPACE_STORAGE_KEY);
    if (!raw) return initial;
    const parsed = JSON.parse(raw) as Partial<PersistedWorkspacePayload>;
    if (parsed.version !== 1) return initial;

    const gallery =
      Array.isArray(parsed.gallery) && parsed.gallery.length > 0
        ? parsed.gallery.filter(
            (item): item is GalleryAsset =>
              Boolean(item && typeof item.id === 'string' && item.recipe?.positivePrompt),
          )
        : initial.gallery;

    const safeGallery = gallery.length > 0 ? gallery : initial.gallery;
    const recipe =
      parsed.recipe && typeof parsed.recipe.positivePrompt === 'string'
        ? {
            ...initial.recipe,
            ...parsed.recipe,
            seed: sanitizeSeed(parsed.recipe.seed, initial.recipe.seed),
            cfgScale: clampCfgScale(parsed.recipe.cfgScale, initial.recipe.cfgScale),
            steps: clampSteps(parsed.recipe.steps, initial.recipe.steps),
            sampler: normalizeSampler(parsed.recipe.sampler, initial.recipe.sampler),
            palette: normalizeHexPalette(parsed.recipe.palette, initial.recipe.palette),
          }
        : safeGallery[0]!.recipe;

    const canvas =
      parsed.canvas &&
      Array.isArray(parsed.canvas.layers) &&
      parsed.canvas.layers.length > 0 &&
      parsed.canvas.bbox
        ? parsed.canvas
        : createDefaultCanvasSnapshot(safeGallery[0]!);

    return {
      ...initial,
      canvas,
      recipe,
      gallery: safeGallery,
      activeGalleryId:
        typeof parsed.activeGalleryId === 'string'
          ? parsed.activeGalleryId
          : (safeGallery[0]?.id ?? null),
      viewMode: parsed.viewMode === 'workflow' ? 'workflow' : 'linear',
    };
  } catch {
    return initial;
  }
}

export function saveWorkspaceState(
  state: InvokeWorkspaceState,
  storage: Pick<Storage, 'setItem'> | null = typeof window !== 'undefined'
    ? window.localStorage
    : null,
): void {
  if (!storage) return;
  const payload: PersistedWorkspacePayload = {
    version: 1,
    recipe: state.recipe,
    gallery: state.gallery.slice(0, 60),
    activeGalleryId: state.activeGalleryId,
    canvas: state.canvas,
    viewMode: state.viewMode,
  };
  try {
    storage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors cleanly so editing remains smooth
  }
}
