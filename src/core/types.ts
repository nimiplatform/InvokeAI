export type CanvasTool = 'bbox' | 'brush' | 'eraser' | 'mask' | 'eyedropper';

export type LayerKind = 'base' | 'paint' | 'mask' | 'control';

export type LayerBlendMode =
  | 'source-over'
  | 'multiply'
  | 'screen'
  | 'overlay'
  | 'soft-light'
  | 'difference';

export type SamplerName = 'Euler a' | 'DPM++ 2M Karras' | 'UniPC';

export type AspectPresetId = '512x512' | '768x512' | '512x768' | '1024x1024';

export type WorkspaceViewMode = 'linear' | 'workflow';

export type ControlGuideStyle = 'thirds' | 'perspective' | 'radial' | 'none';

export interface StrokePoint {
  readonly x: number;
  readonly y: number;
}

export interface CanvasStroke {
  readonly id: string;
  readonly mode: 'brush' | 'eraser' | 'mask';
  readonly color: string;
  readonly size: number;
  readonly opacity: number;
  readonly points: readonly StrokePoint[];
}

export interface CanvasLayer {
  readonly id: string;
  readonly name: string;
  readonly kind: LayerKind;
  readonly visible: boolean;
  readonly opacity: number; // 0..1
  readonly blendMode: LayerBlendMode;
  readonly locked: boolean;
  readonly imageDataUrl?: string;
  readonly imageBounds?: BoundingBox;
  readonly proceduralKey?: string;
  readonly palette?: readonly string[];
  readonly seed?: number;
  readonly artworkTitle?: string;
  readonly controlGuide?: ControlGuideStyle;
  readonly strokes: readonly CanvasStroke[];
}

export interface BoundingBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface BrushSettings {
  readonly size: number;
  readonly opacity: number; // 0.05..1
  readonly color: string;
  readonly maskOpacity: number; // 0.2..0.9
}

export type RecipeSource =
  | 'starter'
  | 'local'
  | 'ai-director'
  | 'runtime-image'
  | 'imported';

export interface GenerationRecipe {
  readonly title: string;
  readonly positivePrompt: string;
  readonly negativePrompt: string;
  readonly seed: number;
  readonly seedLocked: boolean;
  readonly cfgScale: number; // 1..20
  readonly steps: number; // 10..50
  readonly sampler: SamplerName;
  readonly width: number;
  readonly height: number;
  readonly palette: readonly string[];
  readonly styleTags: readonly string[];
  readonly compositionNotes: string;
  readonly source: RecipeSource;
}

export interface GalleryAsset {
  readonly id: string;
  readonly title: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly starred: boolean;
  readonly thumbnailDataUrl: string;
  readonly proceduralKey?: string;
  readonly recipe: GenerationRecipe;
}

export interface CanvasSnapshot {
  readonly layers: readonly CanvasLayer[];
  readonly activeLayerId: string;
  readonly bbox: BoundingBox;
  readonly maskInverted: boolean;
}

export interface CanvasHistoryState {
  readonly past: readonly CanvasSnapshot[];
  readonly future: readonly CanvasSnapshot[];
}

export interface InvokeWorkspaceState {
  readonly canvas: CanvasSnapshot;
  readonly canvasRevision: number;
  readonly history: CanvasHistoryState;
  readonly recipe: GenerationRecipe;
  readonly gallery: readonly GalleryAsset[];
  readonly activeGalleryId: string | null;
  readonly tool: CanvasTool;
  readonly brush: BrushSettings;
  readonly viewMode: WorkspaceViewMode;
}

export interface AspectPreset {
  readonly id: AspectPresetId;
  readonly label: string;
  readonly ratio: string;
  readonly width: number;
  readonly height: number;
}

export const ASPECT_PRESETS: readonly AspectPreset[] = Object.freeze([
  { id: '512x512', label: '512 × 512', ratio: '1:1', width: 512, height: 512 },
  { id: '768x512', label: '768 × 512', ratio: '3:2', width: 768, height: 512 },
  { id: '512x768', label: '512 × 768', ratio: '2:3', width: 512, height: 768 },
  { id: '1024x1024', label: '1024 × 1024', ratio: '1:1', width: 1024, height: 1024 },
]);

export const SAMPLERS: readonly SamplerName[] = Object.freeze([
  'Euler a',
  'DPM++ 2M Karras',
  'UniPC',
]);

export const BLEND_MODES: readonly { readonly value: LayerBlendMode; readonly label: string }[] =
  Object.freeze([
    { value: 'source-over', label: 'Normal' },
    { value: 'multiply', label: 'Multiply' },
    { value: 'screen', label: 'Screen' },
    { value: 'overlay', label: 'Overlay' },
    { value: 'soft-light', label: 'Soft Light' },
    { value: 'difference', label: 'Difference' },
  ]);

export const CANVAS_STAGE_WIDTH = 1024;
export const CANVAS_STAGE_HEIGHT = 1024;
export const MAX_SEED = 2_147_483_647;
