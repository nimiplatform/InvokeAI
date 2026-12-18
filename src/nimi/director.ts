import type { NimiLocalAppTextMessage } from '@nimiplatform/sdk/app';
import { buildRecipeArtworkDataUrl, normalizeHexPalette } from '@/core/artwork';
import {
  clampCfgScale,
  clampSteps,
  createGalleryAssetFromRecipe,
  generateRandomSeed,
  normalizeDimension,
  sanitizeSeed,
} from '@/core/gallery';
import type { GalleryAsset, GenerationRecipe, SamplerName } from '@/core/types';
import { INVOKEAI_PROMPT_MAX_TOKENS } from './runtime';

export { INVOKEAI_PROMPT_MAX_TOKENS };

export const SAMPLE_CREATIVE_IDEA =
  'Sunlit Kyoto woodworking studio with cedar shavings, brass hand planes, warm morning window beams, 35mm film grain';

export interface DirectedRecipeOutput {
  readonly title: string;
  readonly positivePrompt: string;
  readonly negativePrompt: string;
  readonly styleTags: readonly string[];
  readonly cfgScale: number;
  readonly steps: number;
  readonly width: number;
  readonly height: number;
  readonly palette: readonly string[];
  readonly compositionNotes: string;
}

export interface ParsedDirectedRecipeResult {
  readonly valid: boolean;
  readonly directed: DirectedRecipeOutput | null;
  readonly errorSummary: string | null;
}

/**
 * Extracts a JSON object payload from fenced ```json blocks or mixed prose responses.
 */
export function extractFencedJson(rawText: string): string | null {
  const trimmed = rawText.trim();
  if (!trimmed) return null;

  const fencedMatches = [...trimmed.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)];
  for (const match of fencedMatches) {
    const inner = match[1]?.trim();
    if (inner && inner.startsWith('{') && inner.endsWith('}')) {
      return inner;
    }
  }
  for (const match of fencedMatches) {
    const inner = match[1]?.trim();
    if (inner) {
      const first = inner.indexOf('{');
      const last = inner.lastIndexOf('}');
      if (first !== -1 && last > first) {
        return inner.slice(first, last + 1);
      }
    }
  }

  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return null;
}

function repairControlCharsInJsonStrings(jsonText: string): string {
  let out = '';
  let inString = false;
  let escaped = false;
  for (let i = 0; i < jsonText.length; i += 1) {
    const ch = jsonText[i]!;
    if (inString) {
      if (escaped) {
        out += ch;
        escaped = false;
      } else if (ch === '\\') {
        out += ch;
        escaped = true;
      } else if (ch === '"') {
        out += ch;
        inString = false;
      } else if (ch === '\n') {
        out += '\\n';
      } else if (ch === '\r') {
        out += '\\r';
      } else if (ch === '\t') {
        out += '\\t';
      } else {
        out += ch;
      }
    } else {
      if (ch === '"') {
        inString = true;
      }
      out += ch;
    }
  }
  return out;
}

function parseJsonObjectLenient(rawText: string): Record<string, unknown> | null {
  const candidates: string[] = [];
  const extracted = extractFencedJson(rawText);
  if (extracted) {
    candidates.push(extracted);
    candidates.push(repairControlCharsInJsonStrings(extracted));
  }
  const trimmed = rawText.trim();
  if (trimmed && trimmed !== extracted) {
    candidates.push(trimmed);
    candidates.push(repairControlCharsInJsonStrings(trimmed));
  }

  for (const candidate of candidates) {
    try {
      const parsed: unknown = JSON.parse(candidate);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // Try next candidate
    }
  }
  return null;
}

export function buildPromptDirectorMessages(
  creativeIdea: string,
  currentRecipe?: Pick<GenerationRecipe, 'sampler' | 'width' | 'height' | 'cfgScale' | 'steps'>,
): readonly NimiLocalAppTextMessage[] {
  const systemPrompt = [
    'You are the InvokeAI AI Prompt & Composition Director.',
    'Transform the user creative idea into a production-grade image generation recipe with rich visual direction, negative prompt hygiene, color palette hex swatches, and composition guidance.',
    'Return ONLY a strict ```json``` fenced block matching this exact JSON schema:',
    '{',
    '  "title": "Short evocative artwork title (2-6 words)",',
    '  "positivePrompt": "Detailed visual prompt covering subject, materials, lighting, camera/lens, atmosphere, and rendering cues",',
    '  "negativePrompt": "Targeted artifacts and unwanted styles to suppress",',
    '  "styleTags": ["tag-one", "tag-two", "tag-three", "tag-four"],',
    '  "cfgScale": 7.5,',
    '  "steps": 30,',
    '  "width": 768,',
    '  "height": 512,',
    '  "palette": ["#1c1714", "#6b4423", "#d49a54", "#f5c77e", "#3b4c54"],',
    '  "compositionNotes": "Concise 1-2 sentence framing, focal hierarchy, and inpaint-region suggestion."',
    '}',
    '',
    'Rules:',
    '- `cfgScale` must be between 1 and 20; `steps` between 10 and 50.',
    '- `width` and `height` should prefer standard canvas sizes: 512, 768, or 1024.',
    '- `palette` must contain 4 to 5 valid 6-digit hex color strings (#rrggbb) from dark anchor to warm highlight.',
    '- Keep JSON strictly parseable with escaped newlines inside strings.',
  ].join('\n');

  const contextHint = currentRecipe
    ? `\nCurrent Workbench Defaults: ${currentRecipe.width}x${currentRecipe.height}, CFG ${currentRecipe.cfgScale}, Steps ${currentRecipe.steps}, Sampler ${currentRecipe.sampler}`
    : '';

  const userPrompt = `Creative Idea:\n${creativeIdea.trim()}${contextHint}`;

  return [
    { role: 'system', text: systemPrompt },
    { role: 'user', text: userPrompt },
  ];
}

function snapCanvasDimension(value: unknown, fallback: number): number {
  const normalized = normalizeDimension(value, fallback);
  const supported = [512, 768, 1024];
  let best = supported[0]!;
  let bestDiff = Math.abs(normalized - best);
  for (const candidate of supported) {
    const diff = Math.abs(normalized - candidate);
    if (diff < bestDiff) {
      best = candidate;
      bestDiff = diff;
    }
  }
  return best;
}

/**
 * Parses and validates structured JSON output returned by `prompt_architect`.
 */
export function parseDirectedRecipe(rawText: string): ParsedDirectedRecipeResult {
  const obj = parseJsonObjectLenient(rawText);
  if (!obj) {
    return {
      valid: false,
      directed: null,
      errorSummary:
        'Could not locate a valid structured JSON prompt recipe in the AI response. Please retry.',
    };
  }

  const title =
    typeof obj.title === 'string' && obj.title.trim() ? obj.title.trim().slice(0, 120) : '';
  const positivePrompt =
    typeof obj.positivePrompt === 'string'
      ? obj.positivePrompt.trim()
      : typeof obj.positive_prompt === 'string'
        ? obj.positive_prompt.trim()
        : typeof obj.prompt === 'string'
          ? obj.prompt.trim()
          : '';

  if (!title || !positivePrompt) {
    return {
      valid: false,
      directed: null,
      errorSummary:
        'The AI recipe JSON must include both a non-empty `title` and `positivePrompt`.',
    };
  }

  const negativePrompt =
    typeof obj.negativePrompt === 'string'
      ? obj.negativePrompt.trim()
      : typeof obj.negative_prompt === 'string'
        ? obj.negative_prompt.trim()
        : 'blurry, low contrast, distorted anatomy, watermark, text, oversaturated artifacts';

  const rawTags = Array.isArray(obj.styleTags ?? obj.style_tags)
    ? ((obj.styleTags ?? obj.style_tags) as unknown[])
    : [];
  const styleTags = Array.from(
    new Set(
      rawTags
        .filter((t): t is string => typeof t === 'string')
        .map((t) => t.trim().replace(/^#+/, ''))
        .filter((t) => t.length > 0 && t.length <= 36),
    ),
  ).slice(0, 8);

  const rawPalette = Array.isArray(obj.palette)
    ? obj.palette.filter((c): c is string => typeof c === 'string')
    : [];
  const palette = normalizeHexPalette(rawPalette);

  const cfgScale = clampCfgScale(obj.cfgScale ?? obj.cfg_scale, 7.5);
  const steps = clampSteps(obj.steps, 30);
  const width = snapCanvasDimension(obj.width, 768);
  const height = snapCanvasDimension(obj.height, 512);

  const compositionNotes =
    typeof obj.compositionNotes === 'string' && obj.compositionNotes.trim()
      ? obj.compositionNotes.trim()
      : typeof obj.composition_notes === 'string' && obj.composition_notes.trim()
        ? obj.composition_notes.trim()
        : 'Balanced studio framing with primary focal point positioned inside the active generation box.';

  return {
    valid: true,
    directed: {
      title,
      positivePrompt,
      negativePrompt,
      styleTags: styleTags.length > 0 ? styleTags : ['studio-directed', 'invoke-recipe'],
      cfgScale,
      steps,
      width,
      height,
      palette,
      compositionNotes,
    },
    errorSummary: null,
  };
}

/**
 * Converts a parsed AI Director output into a full workbench `GenerationRecipe`
 * and crisp palette-matched `GalleryAsset` for 1-click Apply & Add to Gallery.
 */
export function buildRecipeAndAssetFromDirected(
  directed: DirectedRecipeOutput,
  options: {
    readonly sampler?: SamplerName;
    readonly seed?: number;
    readonly seedLocked?: boolean;
  } = {},
): { readonly recipe: GenerationRecipe; readonly asset: GalleryAsset } {
  const seed = options.seed !== undefined ? sanitizeSeed(options.seed) : generateRandomSeed();
  const recipe: GenerationRecipe = {
    title: directed.title,
    positivePrompt: directed.positivePrompt,
    negativePrompt: directed.negativePrompt,
    seed,
    seedLocked: Boolean(options.seedLocked),
    cfgScale: directed.cfgScale,
    steps: directed.steps,
    sampler: options.sampler ?? 'DPM++ 2M Karras',
    width: directed.width,
    height: directed.height,
    palette: [...directed.palette],
    styleTags: [...directed.styleTags],
    compositionNotes: directed.compositionNotes,
    source: 'ai-director',
  };

  const thumbnailDataUrl = buildRecipeArtworkDataUrl(recipe);
  const asset = createGalleryAssetFromRecipe(recipe, { thumbnailDataUrl });
  return { recipe, asset };
}
