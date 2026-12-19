import { paintProceduralFallbackToContext } from './artwork';
import {
  ASPECT_PRESETS,
  CANVAS_STAGE_HEIGHT,
  CANVAS_STAGE_WIDTH,
  type AspectPresetId,
  type BoundingBox,
  type CanvasHistoryState,
  type CanvasLayer,
  type CanvasSnapshot,
  type CanvasStroke,
  type GalleryAsset,
  type LayerBlendMode,
  type LayerKind,
} from './types';

export const MAX_HISTORY_DEPTH = 40;

export function createCenteredBoundingBox(width: number, height: number): BoundingBox {
  const w = Math.max(128, Math.min(CANVAS_STAGE_WIDTH, Math.round(width)));
  const h = Math.max(128, Math.min(CANVAS_STAGE_HEIGHT, Math.round(height)));
  return {
    x: Math.round((CANVAS_STAGE_WIDTH - w) / 2),
    y: Math.round((CANVAS_STAGE_HEIGHT - h) / 2),
    width: w,
    height: h,
  };
}

export function clampBoundingBox(bbox: BoundingBox): BoundingBox {
  const width = Math.max(128, Math.min(CANVAS_STAGE_WIDTH, Math.round(bbox.width)));
  const height = Math.max(128, Math.min(CANVAS_STAGE_HEIGHT, Math.round(bbox.height)));
  const x = Math.max(0, Math.min(CANVAS_STAGE_WIDTH - width, Math.round(bbox.x)));
  const y = Math.max(0, Math.min(CANVAS_STAGE_HEIGHT - height, Math.round(bbox.y)));
  return { x, y, width, height };
}

export function moveBoundingBox(bbox: BoundingBox, dx: number, dy: number): BoundingBox {
  return clampBoundingBox({
    ...bbox,
    x: bbox.x + dx,
    y: bbox.y + dy,
  });
}

export function applyAspectPresetToBbox(
  bbox: BoundingBox,
  presetId: AspectPresetId,
): BoundingBox {
  const preset = ASPECT_PRESETS.find((p) => p.id === presetId) ?? ASPECT_PRESETS[0]!;
  const centerX = bbox.x + bbox.width / 2;
  const centerY = bbox.y + bbox.height / 2;
  return clampBoundingBox({
    x: centerX - preset.width / 2,
    y: centerY - preset.height / 2,
    width: preset.width,
    height: preset.height,
  });
}

export function createDefaultCanvasSnapshot(starter: GalleryAsset): CanvasSnapshot {
  const bbox = createCenteredBoundingBox(starter.recipe.width, starter.recipe.height);
  const layers: CanvasLayer[] = [
    {
      id: 'layer-base',
      name: 'Base Image',
      kind: 'base',
      visible: true,
      opacity: 1,
      blendMode: 'source-over',
      locked: false,
      imageDataUrl: starter.thumbnailDataUrl,
      proceduralKey: starter.proceduralKey,
      palette: [...starter.recipe.palette],
      seed: starter.recipe.seed,
      artworkTitle: starter.title,
      strokes: [],
    },
    {
      id: 'layer-paint',
      name: 'Paint Layer',
      kind: 'paint',
      visible: true,
      opacity: 1,
      blendMode: 'source-over',
      locked: false,
      strokes: [],
    },
    {
      id: 'layer-mask',
      name: 'Inpaint Mask Overlay',
      kind: 'mask',
      visible: true,
      opacity: 0.55,
      blendMode: 'source-over',
      locked: false,
      strokes: [],
    },
    {
      id: 'layer-control',
      name: 'Control Reference',
      kind: 'control',
      visible: false,
      opacity: 0.45,
      blendMode: 'screen',
      locked: false,
      controlGuide: 'thirds',
      strokes: [],
    },
  ];
  return {
    layers,
    activeLayerId: 'layer-paint',
    bbox,
    maskInverted: false,
  };
}

export function createEmptyHistory(): CanvasHistoryState {
  return { past: [], future: [] };
}

export function commitCanvasChange(
  current: CanvasSnapshot,
  history: CanvasHistoryState,
  next: CanvasSnapshot,
): { readonly canvas: CanvasSnapshot; readonly history: CanvasHistoryState } {
  const past = [...history.past, current].slice(-MAX_HISTORY_DEPTH);
  return {
    canvas: next,
    history: { past, future: [] },
  };
}

export function undoCanvasChange(
  current: CanvasSnapshot,
  history: CanvasHistoryState,
): { readonly canvas: CanvasSnapshot; readonly history: CanvasHistoryState } {
  if (history.past.length === 0) {
    return { canvas: current, history };
  }
  const previous = history.past[history.past.length - 1]!;
  return {
    canvas: previous,
    history: {
      past: history.past.slice(0, -1),
      future: [current, ...history.future].slice(0, MAX_HISTORY_DEPTH),
    },
  };
}

export function redoCanvasChange(
  current: CanvasSnapshot,
  history: CanvasHistoryState,
): { readonly canvas: CanvasSnapshot; readonly history: CanvasHistoryState } {
  if (history.future.length === 0) {
    return { canvas: current, history };
  }
  const next = history.future[0]!;
  return {
    canvas: next,
    history: {
      past: [...history.past, current].slice(-MAX_HISTORY_DEPTH),
      future: history.future.slice(1),
    },
  };
}

export function addCanvasLayer(
  snapshot: CanvasSnapshot,
  kind: LayerKind,
  name?: string,
): CanvasSnapshot {
  const index = snapshot.layers.filter((l) => l.kind === kind).length + 1;
  const defaultName =
    kind === 'paint'
      ? `Paint Layer ${index}`
      : kind === 'mask'
        ? `Inpaint Mask ${index}`
        : kind === 'control'
          ? `Control Reference ${index}`
          : `Base Image ${index}`;

  const layer: CanvasLayer = {
    id: `layer-${kind}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name: name?.trim() || defaultName,
    kind,
    visible: true,
    opacity: kind === 'mask' ? 0.55 : kind === 'control' ? 0.5 : 1,
    blendMode: kind === 'control' ? 'screen' : 'source-over',
    locked: false,
    ...(kind === 'control' ? { controlGuide: 'thirds' as const } : {}),
    strokes: [],
  };

  return {
    ...snapshot,
    layers: [...snapshot.layers, layer],
    activeLayerId: layer.id,
  };
}

export function removeCanvasLayer(
  snapshot: CanvasSnapshot,
  layerId: string,
): CanvasSnapshot {
  const target = snapshot.layers.find((l) => l.id === layerId);
  if (!target || target.kind === 'base' || snapshot.layers.length <= 1) {
    return snapshot;
  }
  const remaining = snapshot.layers.filter((l) => l.id !== layerId);
  const activeLayerId =
    snapshot.activeLayerId === layerId
      ? (remaining[remaining.length - 1]?.id ?? remaining[0]!.id)
      : snapshot.activeLayerId;
  return {
    ...snapshot,
    layers: remaining,
    activeLayerId,
  };
}

export function reorderCanvasLayer(
  snapshot: CanvasSnapshot,
  layerId: string,
  direction: 'up' | 'down',
): CanvasSnapshot {
  const idx = snapshot.layers.findIndex((l) => l.id === layerId);
  if (idx === -1) return snapshot;
  const targetIdx = direction === 'up' ? idx + 1 : idx - 1;
  if (targetIdx < 0 || targetIdx >= snapshot.layers.length) return snapshot;
  const layers = [...snapshot.layers];
  const [moved] = layers.splice(idx, 1);
  layers.splice(targetIdx, 0, moved!);
  return { ...snapshot, layers };
}

export function updateCanvasLayer(
  snapshot: CanvasSnapshot,
  layerId: string,
  patch: Partial<
    Pick<
      CanvasLayer,
      'name' | 'visible' | 'opacity' | 'blendMode' | 'locked' | 'controlGuide' | 'imageDataUrl'
    >
  >,
): CanvasSnapshot {
  return {
    ...snapshot,
    layers: snapshot.layers.map((layer) => {
      if (layer.id !== layerId) return layer;
      const nextOpacity =
        patch.opacity !== undefined
          ? Math.max(0, Math.min(1, patch.opacity))
          : layer.opacity;
      return {
        ...layer,
        ...patch,
        opacity: nextOpacity,
      };
    }),
  };
}

export function resolveStrokeTargetLayerId(
  snapshot: CanvasSnapshot,
  tool: 'brush' | 'eraser' | 'mask',
): string | null {
  if (tool === 'mask') {
    const maskLayer =
      snapshot.layers.find((l) => l.id === snapshot.activeLayerId && l.kind === 'mask') ??
      snapshot.layers.find((l) => l.kind === 'mask');
    return maskLayer && !maskLayer.locked ? maskLayer.id : null;
  }

  const active = snapshot.layers.find((l) => l.id === snapshot.activeLayerId);
  if (active && !active.locked) {
    return active.id;
  }
  const paintFallback = snapshot.layers.find((l) => l.kind === 'paint' && !l.locked);
  return paintFallback?.id ?? null;
}

export function appendStrokeToLayer(
  snapshot: CanvasSnapshot,
  layerId: string,
  stroke: CanvasStroke,
): CanvasSnapshot {
  if (stroke.points.length === 0) return snapshot;
  return {
    ...snapshot,
    layers: snapshot.layers.map((layer) => {
      if (layer.id !== layerId || layer.locked) return layer;
      return {
        ...layer,
        visible: true,
        strokes: [...layer.strokes, stroke],
      };
    }),
  };
}

export function clearMaskLayers(snapshot: CanvasSnapshot): CanvasSnapshot {
  return {
    ...snapshot,
    maskInverted: false,
    layers: snapshot.layers.map((layer) =>
      layer.kind === 'mask' ? { ...layer, strokes: [] } : layer,
    ),
  };
}

export function countMaskStrokes(snapshot: CanvasSnapshot): number {
  return snapshot.layers
    .filter((l) => l.kind === 'mask')
    .reduce((acc, l) => acc + l.strokes.length, 0);
}

export function setBaseLayerArtwork(
  snapshot: CanvasSnapshot,
  payload: {
    readonly imageDataUrl: string;
    readonly title: string;
    readonly proceduralKey?: string;
    readonly palette?: readonly string[];
    readonly seed?: number;
    readonly width?: number;
    readonly height?: number;
    readonly preserveBbox?: boolean;
    readonly clearMasks?: boolean;
  },
): CanvasSnapshot {
  const nextBbox =
    !payload.preserveBbox && payload.width && payload.height
      ? createCenteredBoundingBox(payload.width, payload.height)
      : snapshot.bbox;

  const baseUpdated: CanvasSnapshot = {
    ...snapshot,
    bbox: nextBbox,
    layers: snapshot.layers.map((layer) =>
      layer.kind === 'base'
        ? {
            ...layer,
            visible: true,
            imageDataUrl: payload.imageDataUrl,
            imageBounds: undefined,
            artworkTitle: payload.title,
            proceduralKey: payload.proceduralKey,
            palette: payload.palette ? [...payload.palette] : layer.palette,
            seed: payload.seed ?? layer.seed,
          }
        : layer,
    ),
  };

  return payload.clearMasks ? clearMaskLayers(baseUpdated) : baseUpdated;
}

/**
 * Inserts a masked inpaint patch as a non-destructive raster layer pinned to its
 * captured generation `bounds`, preserving `Base Image`, all existing `Paint Layer`s
 * and their strokes, and `Control Reference` layers intact.
 */
export function applyInpaintLayerToCanvas(
  snapshot: CanvasSnapshot,
  payload: {
    readonly maskedImageDataUrl: string;
    readonly bounds: BoundingBox;
    readonly title?: string;
    readonly seed?: number;
    readonly clearConsumedMask?: boolean;
  },
): CanvasSnapshot {
  const existingInpaintCount = snapshot.layers.filter(
    (layer) => layer.kind === 'paint' && Boolean(layer.imageBounds),
  ).length;
  const layerName =
    payload.title?.trim() || `Inpaint Layer ${existingInpaintCount + 1}`;
  const inpaintLayer: CanvasLayer = {
    id: `layer-paint-inpaint-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name: layerName,
    kind: 'paint',
    visible: true,
    opacity: 1,
    blendMode: 'source-over',
    locked: false,
    imageDataUrl: payload.maskedImageDataUrl,
    imageBounds: { ...payload.bounds },
    ...(payload.seed !== undefined ? { seed: payload.seed } : {}),
    artworkTitle: layerName,
    strokes: [],
  };

  const insertIndex = snapshot.layers.findIndex(
    (layer) => layer.kind === 'mask' || layer.kind === 'control',
  );
  const nextLayers = [...snapshot.layers];
  if (insertIndex === -1) {
    nextLayers.push(inpaintLayer);
  } else {
    nextLayers.splice(insertIndex, 0, inpaintLayer);
  }

  const updated: CanvasSnapshot = {
    ...snapshot,
    layers: nextLayers,
    activeLayerId: inpaintLayer.id,
  };

  return payload.clearConsumedMask !== false ? clearMaskLayers(updated) : updated;
}

export function importImageToCanvas(
  snapshot: CanvasSnapshot,
  imageDataUrl: string,
  targetKind: 'base' | 'control',
  fileName: string,
): CanvasSnapshot {
  const existing = snapshot.layers.find((l) => l.kind === targetKind);
  if (existing) {
    return {
      ...snapshot,
      activeLayerId: existing.id,
      layers: snapshot.layers.map((layer) =>
        layer.id === existing.id
          ? {
              ...layer,
              visible: true,
              imageDataUrl,
              proceduralKey: undefined,
              artworkTitle: fileName,
            }
          : layer,
      ),
    };
  }
  const added = addCanvasLayer(snapshot, targetKind, fileName);
  return {
    ...added,
    layers: added.layers.map((layer) =>
      layer.id === added.activeLayerId
        ? { ...layer, imageDataUrl, artworkTitle: fileName }
        : layer,
    ),
  };
}

function drawStrokePath(
  ctx: CanvasRenderingContext2D,
  stroke: CanvasStroke,
  isMaskLayer: boolean,
): void {
  if (stroke.points.length === 0) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(1, stroke.size);

  if (stroke.mode === 'eraser') {
    ctx.globalCompositeOperation = 'destination-out';
    ctx.globalAlpha = 1;
    ctx.strokeStyle = '#000000';
    ctx.fillStyle = '#000000';
  } else if (isMaskLayer || stroke.mode === 'mask') {
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 0.85;
    ctx.strokeStyle = '#f5a623';
    ctx.fillStyle = '#f5a623';
  } else {
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = Math.max(0.05, Math.min(1, stroke.opacity));
    ctx.strokeStyle = stroke.color;
    ctx.fillStyle = stroke.color;
  }

  if (stroke.points.length === 1) {
    const p = stroke.points[0]!;
    ctx.beginPath();
    ctx.arc(p.x, p.y, Math.max(1, stroke.size / 2), 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.moveTo(stroke.points[0]!.x, stroke.points[0]!.y);
    for (let i = 1; i < stroke.points.length; i += 1) {
      const prev = stroke.points[i - 1]!;
      const curr = stroke.points[i]!;
      const midX = (prev.x + curr.x) / 2;
      const midY = (prev.y + curr.y) / 2;
      ctx.quadraticCurveTo(prev.x, prev.y, midX, midY);
    }
    const last = stroke.points[stroke.points.length - 1]!;
    ctx.lineTo(last.x, last.y);
    ctx.stroke();
  }

  ctx.restore();
}

function drawControlGuide(
  ctx: CanvasRenderingContext2D,
  bbox: BoundingBox,
  style: CanvasLayer['controlGuide'],
): void {
  if (!style || style === 'none') return;
  ctx.save();
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([8, 6]);

  if (style === 'thirds') {
    for (let i = 1; i <= 2; i += 1) {
      const vx = bbox.x + (bbox.width * i) / 3;
      const hy = bbox.y + (bbox.height * i) / 3;
      ctx.beginPath();
      ctx.moveTo(vx, bbox.y);
      ctx.lineTo(vx, bbox.y + bbox.height);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(bbox.x, hy);
      ctx.lineTo(bbox.x + bbox.width, hy);
      ctx.stroke();
    }
  } else if (style === 'perspective') {
    const vpX = bbox.x + bbox.width / 2;
    const vpY = bbox.y + bbox.height * 0.44;
    const corners: readonly [number, number][] = [
      [bbox.x, bbox.y],
      [bbox.x + bbox.width, bbox.y],
      [bbox.x, bbox.y + bbox.height],
      [bbox.x + bbox.width, bbox.y + bbox.height],
      [bbox.x, vpY],
      [bbox.x + bbox.width, vpY],
    ];
    for (const [cx, cy] of corners) {
      ctx.beginPath();
      ctx.moveTo(vpX, vpY);
      ctx.lineTo(cx, cy);
      ctx.stroke();
    }
  } else if (style === 'radial') {
    const cx = bbox.x + bbox.width / 2;
    const cy = bbox.y + bbox.height / 2;
    const maxR = Math.min(bbox.width, bbox.height) * 0.45;
    for (const frac of [0.33, 0.66, 1]) {
      ctx.beginPath();
      ctx.arc(cx, cy, maxR * frac, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  ctx.restore();
}

export interface CompositeRenderOptions {
  readonly loadedImages?: ReadonlyMap<string, HTMLImageElement>;
  readonly activeStroke?: {
    readonly layerId: string;
    readonly stroke: CanvasStroke;
  } | null;
  readonly showBoundingBox?: boolean;
  readonly highlightBbox?: boolean;
}

/**
 * Composites all visible layers onto a target CanvasRenderingContext2D using real
 * per-layer alpha, blend modes, offscreen stroke isolation, inpaint mask overlay,
 * control guide rendering, and the draggable Bounding Generation Box overlay.
 */
export function compositeCanvasToContext(
  ctx: CanvasRenderingContext2D,
  snapshot: CanvasSnapshot,
  options: CompositeRenderOptions = {},
): void {
  const stageW = CANVAS_STAGE_WIDTH;
  const stageH = CANVAS_STAGE_HEIGHT;
  const { bbox } = snapshot;

  ctx.save();
  ctx.clearRect(0, 0, stageW, stageH);

  // Dark studio checkerboard stage background
  ctx.fillStyle = '#121318';
  ctx.fillRect(0, 0, stageW, stageH);
  const cell = 32;
  ctx.fillStyle = '#181a22';
  for (let gy = 0; gy < stageH; gy += cell) {
    for (let gx = (gy / cell) % 2 === 0 ? 0 : cell; gx < stageW; gx += cell * 2) {
      ctx.fillRect(gx, gy, cell, cell);
    }
  }

  for (const layer of snapshot.layers) {
    if (!layer.visible || layer.opacity <= 0) continue;

    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, layer.opacity));
    ctx.globalCompositeOperation = layer.blendMode as GlobalCompositeOperation;

    // 1. Raster / Procedural layer content inside layer bounds (or active bounding box)
    const layerBounds = layer.imageBounds ?? bbox;
    if (layer.imageDataUrl) {
      const img = options.loadedImages?.get(layer.imageDataUrl);
      if (img && img.complete && img.naturalWidth > 0) {
        ctx.drawImage(
          img,
          layerBounds.x,
          layerBounds.y,
          layerBounds.width,
          layerBounds.height,
        );
      } else if (layer.kind === 'base') {
        paintProceduralFallbackToContext(
          ctx,
          layerBounds.x,
          layerBounds.y,
          layerBounds.width,
          layerBounds.height,
          {
            palette: layer.palette,
            seed: layer.seed,
            title: layer.artworkTitle,
          },
        );
      }
    } else if (layer.kind === 'base') {
      paintProceduralFallbackToContext(
        ctx,
        layerBounds.x,
        layerBounds.y,
        layerBounds.width,
        layerBounds.height,
        {
          palette: layer.palette,
          seed: layer.seed,
          title: layer.artworkTitle,
        },
      );
    }

    // 2. Control reference structural guide
    if (layer.kind === 'control') {
      drawControlGuide(ctx, bbox, layer.controlGuide);
    }

    // 3. Vector/raster strokes (with isolated offscreen canvas when available so eraser stays layer-scoped)
    const strokesToDraw =
      options.activeStroke && options.activeStroke.layerId === layer.id
        ? [...layer.strokes, options.activeStroke.stroke]
        : layer.strokes;

    if (strokesToDraw.length > 0 || (layer.kind === 'mask' && snapshot.maskInverted)) {
      const offscreen =
        typeof document !== 'undefined' ? document.createElement('canvas') : null;
      const offCtx = offscreen ? offscreen.getContext('2d') : null;

      if (offscreen && offCtx) {
        offscreen.width = stageW;
        offscreen.height = stageH;

        if (layer.kind === 'mask' && snapshot.maskInverted) {
          offCtx.fillStyle = 'rgba(245, 166, 35, 0.72)';
          offCtx.fillRect(bbox.x, bbox.y, bbox.width, bbox.height);
        }

        for (const stroke of strokesToDraw) {
          if (layer.kind === 'mask' && snapshot.maskInverted && stroke.mode === 'mask') {
            drawStrokePath(offCtx, { ...stroke, mode: 'eraser' }, true);
          } else {
            drawStrokePath(offCtx, stroke, layer.kind === 'mask');
          }
        }
        ctx.drawImage(offscreen, 0, 0);
      } else {
        for (const stroke of strokesToDraw) {
          drawStrokePath(ctx, stroke, layer.kind === 'mask');
        }
      }
    }

    ctx.restore();
  }

  // 4. Draggable Bounding Generation Box frame (omitted during clean PNG export)
  if (options.showBoundingBox !== false) {
    ctx.save();
    ctx.strokeStyle = options.highlightBbox ? '#ffd166' : '#f5a623';
    ctx.lineWidth = options.highlightBbox ? 3 : 2;
    ctx.setLineDash([10, 6]);
    ctx.strokeRect(bbox.x + 1, bbox.y + 1, bbox.width - 2, bbox.height - 2);
    ctx.setLineDash([]);

    // Corner bracket handles
    const handle = 12;
    ctx.fillStyle = '#f5a623';
    const corners: readonly [number, number][] = [
      [bbox.x, bbox.y],
      [bbox.x + bbox.width - handle, bbox.y],
      [bbox.x, bbox.y + bbox.height - handle],
      [bbox.x + bbox.width - handle, bbox.y + bbox.height - handle],
    ];
    for (const [hx, hy] of corners) {
      ctx.fillRect(hx, hy, handle, handle);
    }

    // Dimensions pill above top-left of bbox
    const label = `GEN BOX ${bbox.width}×${bbox.height} (${bbox.x}, ${bbox.y})`;
    ctx.font = '600 13px ui-monospace, SFMono-Regular, Menlo, monospace';
    const textW = ctx.measureText(label).width;
    const tagY = Math.max(8, bbox.y - 28);
    ctx.fillStyle = 'rgba(21, 22, 27, 0.9)';
    ctx.fillRect(bbox.x, tagY, textW + 16, 22);
    ctx.strokeStyle = 'rgba(245, 166, 35, 0.7)';
    ctx.lineWidth = 1;
    ctx.strokeRect(bbox.x, tagY, textW + 16, 22);
    ctx.fillStyle = '#ffd166';
    ctx.fillText(label, bbox.x + 8, tagY + 15);
    ctx.restore();
  }

  ctx.restore();
}

export function sampleCanvasHexColor(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
): string | null {
  try {
    const px = Math.max(0, Math.min(CANVAS_STAGE_WIDTH - 1, Math.floor(x)));
    const py = Math.max(0, Math.min(CANVAS_STAGE_HEIGHT - 1, Math.floor(y)));
    const data = ctx.getImageData(px, py, 1, 1).data;
    const toHex = (n: number) => n.toString(16).padStart(2, '0');
    return `#${toHex(data[0] ?? 0)}${toHex(data[1] ?? 0)}${toHex(data[2] ?? 0)}`;
  } catch {
    return null;
  }
}

export function getBlendModeLabel(mode: LayerBlendMode): string {
  switch (mode) {
    case 'multiply':
      return 'Multiply';
    case 'screen':
      return 'Screen';
    case 'overlay':
      return 'Overlay';
    case 'soft-light':
      return 'Soft Light';
    case 'difference':
      return 'Difference';
    default:
      return 'Normal';
  }
}

export function alignDiffusionDimension(value: number): number {
  const clamped = Math.max(64, Math.min(4096, Math.round(value)));
  return Math.max(64, Math.min(4096, Math.round(clamped / 8) * 8));
}

function loadImageElement(src: string): Promise<HTMLImageElement | null> {
  if (typeof Image === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export async function loadCanvasLayerImages(
  snapshot: CanvasSnapshot,
  existing?: ReadonlyMap<string, HTMLImageElement>,
): Promise<Map<string, HTMLImageElement>> {
  const images = new Map<string, HTMLImageElement>(existing ?? []);
  for (const layer of snapshot.layers) {
    if (layer.visible && layer.imageDataUrl && !images.has(layer.imageDataUrl)) {
      const loaded = await loadImageElement(layer.imageDataUrl);
      if (loaded) {
        images.set(layer.imageDataUrl, loaded);
      }
    }
  }
  return images;
}

/**
 * Applies a binary/alpha mask map (`0..255`, where `255` = edited region and `0` =
 * preserved region) to an RGBA pixel buffer in place so unmasked pixels become
 * strictly transparent (`[0, 0, 0, 0]`) and can never overwrite underlying layers.
 */
export function applyMaskAlphaToRgbaPixels(
  rgba: Uint8ClampedArray,
  maskAlphaMap: Uint8Array,
): void {
  const pixelCount = Math.min(Math.floor(rgba.length / 4), maskAlphaMap.length);
  for (let p = 0; p < pixelCount; p += 1) {
    const maskAlpha = maskAlphaMap[p] ?? 0;
    const offset = p * 4;
    if (maskAlpha <= 0) {
      rgba[offset] = 0;
      rgba[offset + 1] = 0;
      rgba[offset + 2] = 0;
      rgba[offset + 3] = 0;
    } else if (maskAlpha < 255) {
      rgba[offset + 3] = Math.round(((rgba[offset + 3] ?? 255) * maskAlpha) / 255);
    }
  }
}

/**
 * Composites a Runtime-generated image strictly through the captured binary mask
 * (`maskAlphaMap`), returning both a transparent masked patch PNG (for non-destructive
 * canvas layer insertion) and a full-bbox preview PNG (source + masked patch for Gallery).
 */
export async function compositeInpaintResultWithMask(options: {
  readonly generatedImageDataUrl: string;
  readonly sourceImageDataUrl?: string;
  readonly maskAlphaMap: Uint8Array;
  readonly width: number;
  readonly height: number;
}): Promise<{
  readonly maskedLayerDataUrl: string;
  readonly previewDataUrl: string;
}> {
  const { generatedImageDataUrl, sourceImageDataUrl, maskAlphaMap, width, height } = options;
  if (width <= 0 || height <= 0 || maskAlphaMap.length !== width * height) {
    throw new Error('Mask alpha map dimensions do not match target inpaint dimensions.');
  }
  const generatedImg = await loadImageElement(generatedImageDataUrl);
  if (!generatedImg) {
    throw new Error('Failed to decode generated image for masked compositing.');
  }

  const patchCanvas = document.createElement('canvas');
  patchCanvas.width = width;
  patchCanvas.height = height;
  const patchCtx = patchCanvas.getContext('2d');
  if (!patchCtx) {
    throw new Error('2D canvas context unavailable for masked inpaint compositing.');
  }
  patchCtx.clearRect(0, 0, width, height);
  patchCtx.drawImage(generatedImg, 0, 0, width, height);

  const patchImageData = patchCtx.getImageData(0, 0, width, height);
  applyMaskAlphaToRgbaPixels(patchImageData.data, maskAlphaMap);
  patchCtx.putImageData(patchImageData, 0, 0);
  const maskedLayerDataUrl = patchCanvas.toDataURL('image/png');

  if (!sourceImageDataUrl) {
    return { maskedLayerDataUrl, previewDataUrl: maskedLayerDataUrl };
  }

  const sourceImg = await loadImageElement(sourceImageDataUrl);
  if (!sourceImg) {
    return { maskedLayerDataUrl, previewDataUrl: maskedLayerDataUrl };
  }
  const previewCanvas = document.createElement('canvas');
  previewCanvas.width = width;
  previewCanvas.height = height;
  const previewCtx = previewCanvas.getContext('2d');
  if (!previewCtx) {
    return { maskedLayerDataUrl, previewDataUrl: maskedLayerDataUrl };
  }
  previewCtx.clearRect(0, 0, width, height);
  previewCtx.drawImage(sourceImg, 0, 0, width, height);
  previewCtx.drawImage(patchCanvas, 0, 0, width, height);
  return {
    maskedLayerDataUrl,
    previewDataUrl: previewCanvas.toDataURL('image/png'),
  };
}

async function canvasToPngBytes(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  const blob = await new Promise<Blob | null>((resolve) => {
    if (typeof canvas.toBlob === 'function') {
      canvas.toBlob((b) => resolve(b), 'image/png');
    } else {
      resolve(null);
    }
  });
  if (blob) {
    return new Uint8Array(await blob.arrayBuffer());
  }
  const dataUrl = canvas.toDataURL('image/png');
  const comma = dataUrl.indexOf(',');
  if (comma === -1) {
    throw new Error('Failed to encode canvas PNG bytes');
  }
  const binary = atob(dataUrl.slice(comma + 1));
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export interface ExportedInpaintPair {
  readonly sourcePngBytes: Uint8Array;
  readonly sourceImageDataUrl: string;
  readonly maskPngBytes: Uint8Array;
  readonly maskAlphaMap: Uint8Array;
  readonly bbox: BoundingBox;
  readonly width: number;
  readonly height: number;
  readonly hasMask: boolean;
}

/**
 * Exports pixel-aligned source PNG and binary inpaint mask PNG (white = edit,
 * black = preserve per Nimi R063 local diffusion contract) cropped to the
 * active bounding box at exact multiple-of-8 dimensions.
 */
export async function exportCanvasBboxSourceAndMaskPngs(
  snapshot: CanvasSnapshot,
  options: { readonly loadedImages?: ReadonlyMap<string, HTMLImageElement> } = {},
): Promise<ExportedInpaintPair> {
  const { bbox } = snapshot;
  const width = alignDiffusionDimension(bbox.width);
  const height = alignDiffusionDimension(bbox.height);
  const hasMask = countMaskStrokes(snapshot) > 0 || snapshot.maskInverted;

  const images = new Map<string, HTMLImageElement>(options.loadedImages ?? []);
  for (const layer of snapshot.layers) {
    if (
      layer.visible &&
      layer.kind !== 'mask' &&
      layer.kind !== 'control' &&
      layer.imageDataUrl &&
      !images.has(layer.imageDataUrl)
    ) {
      const loaded = await loadImageElement(layer.imageDataUrl);
      if (loaded) {
        images.set(layer.imageDataUrl, loaded);
      }
    }
  }

  // 1. Clean source raster cropped to bbox (base + paint layers only; mask/control/bbox hidden)
  const stageCanvas = document.createElement('canvas');
  stageCanvas.width = CANVAS_STAGE_WIDTH;
  stageCanvas.height = CANVAS_STAGE_HEIGHT;
  const stageCtx = stageCanvas.getContext('2d');
  if (!stageCtx) {
    throw new Error('2D canvas context unavailable for source PNG export');
  }
  const sourceSnapshot: CanvasSnapshot = {
    ...snapshot,
    layers: snapshot.layers.map((layer) =>
      layer.kind === 'mask' || layer.kind === 'control'
        ? { ...layer, visible: false }
        : layer,
    ),
  };
  compositeCanvasToContext(stageCtx, sourceSnapshot, {
    loadedImages: images,
    showBoundingBox: false,
  });

  const sourceCanvas = document.createElement('canvas');
  sourceCanvas.width = width;
  sourceCanvas.height = height;
  const sourceCtx = sourceCanvas.getContext('2d');
  if (!sourceCtx) {
    throw new Error('2D canvas context unavailable for cropped source PNG export');
  }
  sourceCtx.drawImage(
    stageCanvas,
    bbox.x,
    bbox.y,
    bbox.width,
    bbox.height,
    0,
    0,
    width,
    height,
  );

  // 2. Binary white-edit / black-preserve mask at exact matching width x height
  const maskStageCanvas = document.createElement('canvas');
  maskStageCanvas.width = CANVAS_STAGE_WIDTH;
  maskStageCanvas.height = CANVAS_STAGE_HEIGHT;
  const maskStageCtx = maskStageCanvas.getContext('2d');
  if (!maskStageCtx) {
    throw new Error('2D canvas context unavailable for mask stage export');
  }
  for (const layer of snapshot.layers) {
    if (layer.kind !== 'mask' || !layer.visible || layer.opacity <= 0) continue;
    const layerOff = document.createElement('canvas');
    layerOff.width = CANVAS_STAGE_WIDTH;
    layerOff.height = CANVAS_STAGE_HEIGHT;
    const layerCtx = layerOff.getContext('2d');
    if (!layerCtx) continue;

    if (snapshot.maskInverted) {
      layerCtx.fillStyle = '#ffffff';
      layerCtx.fillRect(bbox.x, bbox.y, bbox.width, bbox.height);
    }
    for (const stroke of layer.strokes) {
      if (snapshot.maskInverted && stroke.mode === 'mask') {
        drawStrokePath(layerCtx, { ...stroke, mode: 'eraser' }, true);
      } else {
        drawStrokePath(layerCtx, stroke, true);
      }
    }
    maskStageCtx.drawImage(layerOff, 0, 0);
  }

  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = width;
  maskCanvas.height = height;
  const maskCtx = maskCanvas.getContext('2d');
  if (!maskCtx) {
    throw new Error('2D canvas context unavailable for mask PNG export');
  }
  maskCtx.clearRect(0, 0, width, height);
  maskCtx.drawImage(
    maskStageCanvas,
    bbox.x,
    bbox.y,
    bbox.width,
    bbox.height,
    0,
    0,
    width,
    height,
  );

  // Normalize to strict opaque binary PNG (white #ffffff = edit, black #000000 = preserve)
  const maskImageData = maskCtx.getImageData(0, 0, width, height);
  const px = maskImageData.data;
  const maskAlphaMap = new Uint8Array(width * height);
  for (let i = 0, p = 0; i < px.length; i += 4, p += 1) {
    const isEdited = (px[i + 3] ?? 0) >= 64;
    const v = isEdited ? 255 : 0;
    maskAlphaMap[p] = v;
    px[i] = v;
    px[i + 1] = v;
    px[i + 2] = v;
    px[i + 3] = 255;
  }
  maskCtx.putImageData(maskImageData, 0, 0);

  const sourceImageDataUrl = sourceCanvas.toDataURL('image/png');
  const [sourcePngBytes, maskPngBytes] = await Promise.all([
    canvasToPngBytes(sourceCanvas),
    canvasToPngBytes(maskCanvas),
  ]);

  return {
    sourcePngBytes,
    sourceImageDataUrl,
    maskPngBytes,
    maskAlphaMap,
    bbox: { ...bbox },
    width,
    height,
    hasMask,
  };
}
