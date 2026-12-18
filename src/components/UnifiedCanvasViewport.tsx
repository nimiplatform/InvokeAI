import {
  Brush,
  Eraser,
  FlipHorizontal2,
  Move,
  Pipette,
  Scan,
  Trash2,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type MutableRefObject,
  type PointerEvent,
} from 'react';
import {
  compositeCanvasToContext,
  moveBoundingBox,
  resolveStrokeTargetLayerId,
  sampleCanvasHexColor,
} from '@/core/canvas';
import {
  CANVAS_STAGE_HEIGHT,
  CANVAS_STAGE_WIDTH,
  type BoundingBox,
  type BrushSettings,
  type CanvasSnapshot,
  type CanvasStroke,
  type CanvasTool,
  type StrokePoint,
} from '@/core/types';

const QUICK_SWATCHES = [
  '#f5a623',
  '#ffd166',
  '#eef0f6',
  '#2cf2c2',
  '#38bdf8',
  '#f87171',
  '#8b5cf6',
  '#15161b',
] as const;

export interface UnifiedCanvasViewportProps {
  readonly canvasRef: MutableRefObject<HTMLCanvasElement | null>;
  readonly snapshot: CanvasSnapshot;
  readonly tool: CanvasTool;
  readonly brush: BrushSettings;
  readonly onToolChange: (tool: CanvasTool) => void;
  readonly onBrushChange: (patch: Partial<BrushSettings>) => void;
  readonly onCommitStroke: (layerId: string, stroke: CanvasStroke) => void;
  readonly onCommitBoundingBox: (bbox: BoundingBox) => void;
  readonly onClearMask: () => void;
  readonly onToggleMaskInvert: () => void;
  readonly onDropImageFile: (file: File) => void;
  readonly onColorPicked: (hex: string) => void;
}

export function UnifiedCanvasViewport(props: UnifiedCanvasViewportProps) {
  const { canvasRef, snapshot, tool, brush } = props;
  const [zoom, setZoom] = useState(1);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [liveStroke, setLiveStroke] = useState<{
    readonly layerId: string;
    readonly stroke: CanvasStroke;
  } | null>(null);
  const [liveBbox, setLiveBbox] = useState<BoundingBox | null>(null);

  const dragBboxOriginRef = useRef<{
    readonly startX: number;
    readonly startY: number;
    readonly initialBbox: BoundingBox;
  } | null>(null);

  const imageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const [imageTick, setImageTick] = useState(0);

  // Preload any layer dataURL images cleanly into the image cache
  useEffect(() => {
    const urls = snapshot.layers
      .map((l) => l.imageDataUrl)
      .filter((u): u is string => Boolean(u));

    for (const url of urls) {
      if (imageCacheRef.current.has(url)) continue;
      if (typeof Image === 'undefined') continue;
      const img = new Image();
      img.onload = () => {
        setImageTick((t) => t + 1);
      };
      img.src = url;
      imageCacheRef.current.set(url, img);
    }
  }, [snapshot.layers]);

  const effectiveSnapshot = liveBbox ? { ...snapshot, bbox: liveBbox } : snapshot;

  // Render composite onto HTML5 <canvas>
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    compositeCanvasToContext(ctx, effectiveSnapshot, {
      loadedImages: imageCacheRef.current,
      activeStroke: liveStroke,
      showBoundingBox: true,
      highlightBbox: tool === 'bbox' || liveBbox !== null,
    });
  }, [canvasRef, effectiveSnapshot, liveStroke, tool, liveBbox, imageTick]);

  const toStageCoords = useCallback(
    (event: PointerEvent<HTMLCanvasElement>): StrokePoint => {
      const canvas = canvasRef.current;
      if (!canvas) return { x: 0, y: 0 };
      const rect = canvas.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return { x: 0, y: 0 };
      const x = ((event.clientX - rect.left) / rect.width) * CANVAS_STAGE_WIDTH;
      const y = ((event.clientY - rect.top) / rect.height) * CANVAS_STAGE_HEIGHT;
      return {
        x: Math.max(0, Math.min(CANVAS_STAGE_WIDTH, x)),
        y: Math.max(0, Math.min(CANVAS_STAGE_HEIGHT, y)),
      };
    },
    [canvasRef],
  );

  const handlePointerDown = (event: PointerEvent<HTMLCanvasElement>) => {
    const point = toStageCoords(event);

    if (tool === 'eyedropper') {
      const ctx = canvasRef.current?.getContext('2d');
      if (ctx) {
        const hex = sampleCanvasHexColor(ctx, point.x, point.y);
        if (hex) props.onColorPicked(hex);
      }
      return;
    }

    if (tool === 'bbox') {
      event.currentTarget.setPointerCapture?.(event.pointerId);
      dragBboxOriginRef.current = {
        startX: point.x,
        startY: point.y,
        initialBbox: snapshot.bbox,
      };
      setLiveBbox(snapshot.bbox);
      return;
    }

    const targetLayerId = resolveStrokeTargetLayerId(snapshot, tool);
    if (!targetLayerId) return;

    event.currentTarget.setPointerCapture?.(event.pointerId);
    const stroke: CanvasStroke = {
      id: `stroke-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      mode: tool,
      color: tool === 'mask' ? '#f5a623' : brush.color,
      size: brush.size,
      opacity: tool === 'mask' ? brush.maskOpacity : brush.opacity,
      points: [point],
    };
    setLiveStroke({ layerId: targetLayerId, stroke });
  };

  const handlePointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
    const point = toStageCoords(event);

    if (dragBboxOriginRef.current) {
      const dx = point.x - dragBboxOriginRef.current.startX;
      const dy = point.y - dragBboxOriginRef.current.startY;
      setLiveBbox(moveBoundingBox(dragBboxOriginRef.current.initialBbox, dx, dy));
      return;
    }

    if (liveStroke) {
      setLiveStroke((prev) =>
        prev
          ? {
              ...prev,
              stroke: {
                ...prev.stroke,
                points: [...prev.stroke.points, point],
              },
            }
          : null,
      );
    }
  };

  const finishInteraction = () => {
    if (dragBboxOriginRef.current && liveBbox) {
      const moved = liveBbox;
      dragBboxOriginRef.current = null;
      setLiveBbox(null);
      props.onCommitBoundingBox(moved);
      return;
    }

    if (liveStroke) {
      const finished = liveStroke;
      setLiveStroke(null);
      props.onCommitStroke(finished.layerId, finished.stroke);
    }
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDraggingFile(true);
  };

  const handleDragLeave = () => {
    setIsDraggingFile(false);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDraggingFile(false);
    const file = event.dataTransfer?.files?.[0];
    if (file && file.type.startsWith('image/')) {
      props.onDropImageFile(file);
    }
  };

  const tools: readonly {
    readonly id: CanvasTool;
    readonly label: string;
    readonly icon: typeof Brush;
  }[] = [
    { id: 'bbox', label: 'Move Generation Box', icon: Move },
    { id: 'brush', label: 'Paint Brush', icon: Brush },
    { id: 'mask', label: 'Inpaint Mask Brush', icon: Scan },
    { id: 'eraser', label: 'Eraser', icon: Eraser },
    { id: 'eyedropper', label: 'Eyedropper', icon: Pipette },
  ];

  const cursorClass =
    tool === 'bbox'
      ? 'cursor-move'
      : tool === 'eyedropper'
        ? 'cursor-crosshair'
        : 'cursor-crosshair';

  return (
    <section
      aria-label="Unified multi-layer canvas studio"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="relative flex min-w-0 flex-1 flex-col bg-[var(--inv-bg)] overflow-hidden"
    >
      {/* Contextual Brush / Mask / Bounding Box Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--inv-border)] bg-[var(--inv-surface)]/90 px-3 py-1.5 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          {/* Brush Size */}
          <div className="flex items-center gap-1.5">
            <label htmlFor="inv-brush-size" className="text-[11px] text-[var(--inv-text-muted)]">
              Size
            </label>
            <input
              id="inv-brush-size"
              type="range"
              min={2}
              max={96}
              value={brush.size}
              onChange={(e) => props.onBrushChange({ size: Number(e.target.value) })}
              className="inv-slider w-20"
            />
            <span className="w-8 font-mono text-[11px] text-[var(--inv-text)]">
              {brush.size}px
            </span>
          </div>

          {/* Brush Opacity */}
          <div className="flex items-center gap-1.5">
            <label
              htmlFor="inv-brush-opacity"
              className="text-[11px] text-[var(--inv-text-muted)]"
            >
              Opacity
            </label>
            <input
              id="inv-brush-opacity"
              type="range"
              min={5}
              max={100}
              value={Math.round(brush.opacity * 100)}
              onChange={(e) =>
                props.onBrushChange({ opacity: Number(e.target.value) / 100 })
              }
              className="inv-slider w-20"
            />
            <span className="w-8 font-mono text-[11px] text-[var(--inv-text)]">
              {Math.round(brush.opacity * 100)}%
            </span>
          </div>

          {/* Color picker + studio swatches */}
          <div className="flex items-center gap-1.5">
            <input
              type="color"
              aria-label="Brush color"
              value={brush.color}
              onChange={(e) => props.onBrushChange({ color: e.target.value })}
              className="h-6 w-6 cursor-pointer rounded border border-[var(--inv-border-strong)] bg-transparent p-0"
            />
            <div className="hidden items-center gap-1 md:flex">
              {QUICK_SWATCHES.map((swatch) => (
                <button
                  key={swatch}
                  type="button"
                  title={swatch}
                  aria-label={`Select color ${swatch}`}
                  onClick={() => props.onBrushChange({ color: swatch })}
                  className={`h-4 w-4 rounded-sm border transition ${
                    brush.color.toLowerCase() === swatch.toLowerCase()
                      ? 'scale-110 border-white'
                      : 'border-white/25 hover:scale-105'
                  }`}
                  style={{ backgroundColor: swatch }}
                />
              ))}
            </div>
          </div>
        </div>

        {/* Zoom + BBox Coordinates */}
        <div className="flex items-center gap-2">
          <span
            data-testid="inv-bbox-readout"
            className="hidden rounded border border-[var(--inv-border)] bg-[var(--inv-bg)] px-2 py-0.5 font-mono text-[11px] text-[var(--inv-accent-bright)] lg:inline"
          >
            Box {effectiveSnapshot.bbox.width}×{effectiveSnapshot.bbox.height} @{' '}
            {effectiveSnapshot.bbox.x},{effectiveSnapshot.bbox.y}
          </span>
          <div className="inline-flex items-center rounded-md border border-[var(--inv-border)] bg-[var(--inv-bg)]">
            <button
              type="button"
              aria-label="Zoom out"
              onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.15).toFixed(2))))}
              className="p-1 text-[var(--inv-text-muted)] hover:text-[var(--inv-text)]"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoom(1)}
              className="px-1.5 font-mono text-[11px] text-[var(--inv-text)]"
              title="Reset zoom"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              aria-label="Zoom in"
              onClick={() => setZoom((z) => Math.min(1.6, Number((z + 0.15).toFixed(2))))}
              className="p-1 text-[var(--inv-text-muted)] hover:text-[var(--inv-text)]"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Main Stage Area with Vertical Tool Rail */}
      <div className="relative flex min-h-0 flex-1 overflow-auto inv-canvas-grid">
        {/* Left Vertical Tool Rail */}
        <div
          className="sticky left-2 top-3 z-10 ml-2.5 mt-3 flex h-fit flex-col gap-1 rounded-xl border border-[var(--inv-border)] bg-[var(--inv-surface)]/95 p-1.5 shadow-lg"
          role="toolbar"
          aria-label="Canvas tools"
        >
          {tools.map((item) => {
            const Icon = item.icon;
            const active = tool === item.id;
            return (
              <button
                key={item.id}
                type="button"
                title={item.label}
                aria-label={item.label}
                aria-pressed={active}
                data-testid={`inv-tool-${item.id}`}
                onClick={() => props.onToolChange(item.id)}
                className={`flex h-9 w-9 items-center justify-center rounded-lg transition ${
                  active
                    ? 'bg-[var(--inv-accent)] text-[#15161b] shadow-sm'
                    : 'text-[var(--inv-text-muted)] hover:bg-[var(--inv-surface-2)] hover:text-[var(--inv-text)]'
                }`}
              >
                <Icon className="h-4 w-4" />
              </button>
            );
          })}

          <div className="my-1 h-px bg-[var(--inv-border)]" aria-hidden="true" />

          <button
            type="button"
            title={snapshot.maskInverted ? 'Restore normal mask' : 'Invert inpaint mask'}
            aria-label="Invert inpaint mask"
            aria-pressed={snapshot.maskInverted}
            onClick={props.onToggleMaskInvert}
            className={`flex h-9 w-9 items-center justify-center rounded-lg transition ${
              snapshot.maskInverted
                ? 'bg-[var(--inv-accent-soft)] text-[var(--inv-accent-bright)] ring-1 ring-[var(--inv-accent)]'
                : 'text-[var(--inv-text-muted)] hover:bg-[var(--inv-surface-2)] hover:text-[var(--inv-text)]'
            }`}
          >
            <FlipHorizontal2 className="h-4 w-4" />
          </button>

          <button
            type="button"
            title="Clear inpaint mask strokes"
            aria-label="Clear inpaint mask"
            onClick={props.onClearMask}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--inv-text-muted)] transition hover:bg-red-500/15 hover:text-red-300"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>

        {/* Centered Interactive HTML5 Canvas */}
        <div className="flex flex-1 items-center justify-center p-5">
          <div
            className="relative rounded-xl border border-[var(--inv-border-strong)] bg-[#101116] p-1 shadow-2xl transition-transform"
            style={{
              width: `${Math.round(560 * zoom)}px`,
              maxWidth: '100%',
            }}
          >
            <canvas
              ref={canvasRef}
              data-testid="inv-canvas"
              width={CANVAS_STAGE_WIDTH}
              height={CANVAS_STAGE_HEIGHT}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={finishInteraction}
              onPointerCancel={finishInteraction}
              className={`block aspect-square w-full rounded-lg touch-none ${cursorClass}`}
            />
          </div>
        </div>

        {/* Drag-and-drop local image overlay */}
        {isDraggingFile && (
          <div className="pointer-events-none absolute inset-3 z-20 flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-[var(--inv-accent)] bg-[#15161b]/88 backdrop-blur-xs">
            <Upload className="h-9 w-9 text-[var(--inv-accent-bright)]" />
            <p className="m-0 text-sm font-semibold text-[var(--inv-text)]">
              Drop image to import onto Unified Canvas
            </p>
            <p className="m-0 text-xs text-[var(--inv-text-muted)]">
              PNG, JPEG, WebP, or SVG imported locally into the active Base or Control layer
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
