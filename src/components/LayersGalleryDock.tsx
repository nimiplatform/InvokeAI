import {
  ArrowDown,
  ArrowUp,
  BookmarkPlus,
  Eye,
  EyeOff,
  Images,
  Layers,
  Lock,
  Plus,
  Search,
  Star,
  Trash2,
  Unlock,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { filterGalleryAssets } from '@/core/gallery';
import {
  BLEND_MODES,
  type CanvasLayer,
  type CanvasSnapshot,
  type ControlGuideStyle,
  type GalleryAsset,
  type LayerBlendMode,
  type LayerKind,
} from '@/core/types';

export interface LayersGalleryDockProps {
  readonly canvas: CanvasSnapshot;
  readonly gallery: readonly GalleryAsset[];
  readonly activeGalleryId: string | null;
  readonly onSelectLayer: (layerId: string) => void;
  readonly onAddLayer: (kind: LayerKind) => void;
  readonly onRemoveLayer: (layerId: string) => void;
  readonly onReorderLayer: (layerId: string, direction: 'up' | 'down') => void;
  readonly onUpdateLayer: (
    layerId: string,
    patch: Partial<
      Pick<CanvasLayer, 'visible' | 'opacity' | 'blendMode' | 'locked' | 'controlGuide'>
    >,
  ) => void;
  readonly onSelectGalleryAsset: (asset: GalleryAsset) => void;
  readonly onSaveSnapshotToGallery: () => void;
  readonly onToggleStar: (assetId: string) => void;
  readonly onDeleteGalleryAsset: (assetId: string) => void;
}

export function LayersGalleryDock(props: LayersGalleryDockProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [starredOnly, setStarredOnly] = useState(false);

  const activeLayer =
    props.canvas.layers.find((l) => l.id === props.canvas.activeLayerId) ??
    props.canvas.layers[0];

  const filteredGallery = useMemo(
    () =>
      filterGalleryAssets(props.gallery, {
        query: searchQuery,
        starredOnly,
      }),
    [props.gallery, searchQuery, starredOnly],
  );

  const activeAsset =
    props.gallery.find((item) => item.id === props.activeGalleryId) ??
    props.gallery[0] ??
    null;

  // Display top-most layer first in the UI stack
  const layersTopDown = [...props.canvas.layers].reverse();

  return (
    <aside
      aria-label="Layers stack and Gallery metadata vault"
      className="flex w-82 shrink-0 flex-col border-l border-[var(--inv-border)] bg-[var(--inv-surface)] overflow-hidden"
    >
      {/* Top half: Multi-Layer Stack */}
      <div className="flex max-h-[46%] flex-col border-b border-[var(--inv-border)]">
        <div className="flex items-center justify-between border-b border-[var(--inv-border)] px-3 py-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--inv-text)]">
            <Layers className="h-3.5 w-3.5 text-[var(--inv-accent)]" />
            <span>Canvas Layers</span>
            <span className="rounded bg-[var(--inv-bg)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--inv-text-muted)]">
              {props.canvas.layers.length}
            </span>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => props.onAddLayer('paint')}
              title="Add Paint Layer"
              className="inline-flex items-center gap-1 rounded border border-[var(--inv-border)] bg-[var(--inv-surface-2)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--inv-text-muted)] hover:border-[var(--inv-border-strong)] hover:text-[var(--inv-text)]"
            >
              <Plus className="h-3 w-3" />
              Paint
            </button>
            <button
              type="button"
              onClick={() => props.onAddLayer('control')}
              title="Add Control Reference Layer"
              className="inline-flex items-center gap-1 rounded border border-[var(--inv-border)] bg-[var(--inv-surface-2)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--inv-text-muted)] hover:border-[var(--inv-border-strong)] hover:text-[var(--inv-text)]"
            >
              <Plus className="h-3 w-3" />
              Control
            </button>
          </div>
        </div>

        {/* Layer list */}
        <div className="flex flex-1 flex-col gap-1 overflow-y-auto p-2">
          {layersTopDown.map((layer) => {
            const selected = layer.id === props.canvas.activeLayerId;
            const kindBadge =
              layer.kind === 'mask'
                ? 'MASK'
                : layer.kind === 'control'
                  ? 'CTRL'
                  : layer.kind === 'base'
                    ? 'BASE'
                    : 'PAINT';
            return (
              <div
                key={layer.id}
                onClick={() => props.onSelectLayer(layer.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    props.onSelectLayer(layer.id);
                  }
                }}
                className={`flex items-center justify-between gap-1.5 rounded-lg border px-2 py-1.5 text-xs transition ${
                  selected
                    ? 'border-[var(--inv-accent)] bg-[var(--inv-accent-soft)]'
                    : 'border-[var(--inv-border)] bg-[var(--inv-bg)]/60 hover:border-[var(--inv-border-strong)]'
                }`}
              >
                <div className="flex min-w-0 items-center gap-1.5">
                  <button
                    type="button"
                    aria-label={layer.visible ? `Hide ${layer.name}` : `Show ${layer.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      props.onUpdateLayer(layer.id, { visible: !layer.visible });
                    }}
                    className="p-0.5 text-[var(--inv-text-muted)] hover:text-[var(--inv-text)]"
                  >
                    {layer.visible ? (
                      <Eye className="h-3.5 w-3.5" />
                    ) : (
                      <EyeOff className="h-3.5 w-3.5 opacity-45" />
                    )}
                  </button>
                  <span
                    className={`rounded px-1 py-0.5 font-mono text-[9px] font-bold ${
                      layer.kind === 'mask'
                        ? 'bg-[var(--inv-accent)]/25 text-[var(--inv-accent-bright)]'
                        : layer.kind === 'control'
                          ? 'bg-sky-500/20 text-sky-300'
                          : layer.kind === 'base'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-zinc-600/35 text-zinc-200'
                    }`}
                  >
                    {kindBadge}
                  </span>
                  <span className="truncate font-medium text-[var(--inv-text)]">
                    {layer.name}
                  </span>
                </div>

                <div className="flex shrink-0 items-center gap-0.5">
                  <button
                    type="button"
                    aria-label={`Move ${layer.name} up`}
                    onClick={(e) => {
                      e.stopPropagation();
                      props.onReorderLayer(layer.id, 'up');
                    }}
                    className="p-0.5 text-[var(--inv-text-dim)] hover:text-[var(--inv-text)]"
                  >
                    <ArrowUp className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Move ${layer.name} down`}
                    onClick={(e) => {
                      e.stopPropagation();
                      props.onReorderLayer(layer.id, 'down');
                    }}
                    className="p-0.5 text-[var(--inv-text-dim)] hover:text-[var(--inv-text)]"
                  >
                    <ArrowDown className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    aria-label={layer.locked ? `Unlock ${layer.name}` : `Lock ${layer.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      props.onUpdateLayer(layer.id, { locked: !layer.locked });
                    }}
                    className="p-0.5 text-[var(--inv-text-dim)] hover:text-[var(--inv-text)]"
                  >
                    {layer.locked ? (
                      <Lock className="h-3 w-3 text-[var(--inv-accent)]" />
                    ) : (
                      <Unlock className="h-3 w-3" />
                    )}
                  </button>
                  {layer.kind !== 'base' && (
                    <button
                      type="button"
                      aria-label={`Delete ${layer.name}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        props.onRemoveLayer(layer.id);
                      }}
                      className="p-0.5 text-[var(--inv-text-dim)] hover:text-red-400"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Selected Layer Opacity & Blend Mode Controls */}
        {activeLayer && (
          <div className="flex flex-col gap-2 border-t border-[var(--inv-border)] bg-[var(--inv-bg)]/55 px-3 py-2 text-[11px]">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="inv-layer-blend" className="text-[var(--inv-text-muted)]">
                Blend
              </label>
              <select
                id="inv-layer-blend"
                value={activeLayer.blendMode}
                onChange={(e) =>
                  props.onUpdateLayer(activeLayer.id, {
                    blendMode: e.target.value as LayerBlendMode,
                  })
                }
                className="rounded border border-[var(--inv-border)] bg-[var(--inv-surface)] px-2 py-0.5 text-[11px] text-[var(--inv-text)]"
              >
                {BLEND_MODES.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>

              {activeLayer.kind === 'control' && (
                <select
                  aria-label="Control reference guide"
                  value={activeLayer.controlGuide ?? 'thirds'}
                  onChange={(e) =>
                    props.onUpdateLayer(activeLayer.id, {
                      controlGuide: e.target.value as ControlGuideStyle,
                    })
                  }
                  className="rounded border border-[var(--inv-border)] bg-[var(--inv-surface)] px-1.5 py-0.5 text-[11px] text-sky-300"
                >
                  <option value="thirds">Thirds</option>
                  <option value="perspective">Perspective</option>
                  <option value="radial">Radial</option>
                  <option value="none">None</option>
                </select>
              )}
            </div>

            <div className="flex items-center gap-2">
              <label htmlFor="inv-layer-opacity" className="text-[var(--inv-text-muted)]">
                Opacity
              </label>
              <input
                id="inv-layer-opacity"
                type="range"
                min={0}
                max={100}
                value={Math.round(activeLayer.opacity * 100)}
                onChange={(e) =>
                  props.onUpdateLayer(activeLayer.id, {
                    opacity: Number(e.target.value) / 100,
                  })
                }
                className="inv-slider flex-1"
              />
              <span className="w-8 text-right font-mono text-[var(--inv-text)]">
                {Math.round(activeLayer.opacity * 100)}%
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Bottom half: Gallery & Metadata Vault */}
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex items-center justify-between border-b border-[var(--inv-border)] px-3 py-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--inv-text)]">
            <Images className="h-3.5 w-3.5 text-[var(--inv-accent)]" />
            <span>Gallery Vault</span>
            <span
              data-testid="inv-gallery-count"
              className="rounded-full bg-[var(--inv-accent-soft)] px-2 py-0.5 font-mono text-[11px] font-bold text-[var(--inv-accent-bright)]"
            >
              {props.gallery.length}
            </span>
          </div>

          <button
            type="button"
            data-testid="inv-save-gallery-btn"
            onClick={props.onSaveSnapshotToGallery}
            title="Save current canvas snapshot and recipe to Gallery"
            className="inline-flex items-center gap-1 rounded border border-[var(--inv-accent)]/45 bg-[var(--inv-accent-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--inv-accent-bright)] transition hover:bg-[var(--inv-accent)] hover:text-[#15161b]"
          >
            <BookmarkPlus className="h-3 w-3" />
            Snapshot
          </button>
        </div>

        {/* Search & Star filter */}
        <div className="flex items-center gap-1.5 border-b border-[var(--inv-border)] px-2.5 py-1.5">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--inv-text-dim)]" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter prompts or tags..."
              className="w-full rounded-md border border-[var(--inv-border)] bg-[var(--inv-bg)] py-1 pl-7 pr-2 text-xs text-[var(--inv-text)] outline-none focus:border-[var(--inv-accent)]"
            />
          </div>
          <button
            type="button"
            aria-label="Filter starred artworks"
            aria-pressed={starredOnly}
            onClick={() => setStarredOnly((v) => !v)}
            className={`inline-flex h-7 w-7 items-center justify-center rounded-md border transition ${
              starredOnly
                ? 'border-[var(--inv-accent)] bg-[var(--inv-accent-soft)] text-[var(--inv-accent-bright)]'
                : 'border-[var(--inv-border)] bg-[var(--inv-bg)] text-[var(--inv-text-dim)] hover:text-[var(--inv-text)]'
            }`}
          >
            <Star className={`h-3.5 w-3.5 ${starredOnly ? 'fill-current' : ''}`} />
          </button>
        </div>

        {/* Gallery Asset Grid */}
        <div className="grid flex-1 grid-cols-2 content-start gap-2 overflow-y-auto p-2.5">
          {filteredGallery.map((asset) => {
            const selected = asset.id === props.activeGalleryId;
            return (
              <div
                key={asset.id}
                onClick={() => props.onSelectGalleryAsset(asset)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    props.onSelectGalleryAsset(asset);
                  }
                }}
                className={`group flex flex-col overflow-hidden rounded-lg border text-left transition ${
                  selected
                    ? 'border-[var(--inv-accent)] ring-1 ring-[var(--inv-accent)]/60'
                    : 'border-[var(--inv-border)] hover:border-[var(--inv-border-strong)]'
                } bg-[var(--inv-bg)]`}
              >
                <div className="relative aspect-square w-full overflow-hidden bg-[#0e1015]">
                  <img
                    src={asset.thumbnailDataUrl}
                    alt={asset.title}
                    className="h-full w-full object-cover transition group-hover:scale-[1.03]"
                  />
                  <div className="absolute right-1 top-1 flex gap-1">
                    <button
                      type="button"
                      aria-label={asset.starred ? `Unstar ${asset.title}` : `Star ${asset.title}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        props.onToggleStar(asset.id);
                      }}
                      className="rounded bg-[#15161b]/80 p-1 text-[var(--inv-accent-bright)] hover:bg-[#15161b]"
                    >
                      <Star
                        className={`h-3 w-3 ${asset.starred ? 'fill-current' : 'opacity-65'}`}
                      />
                    </button>
                    {props.gallery.length > 1 && (
                      <button
                        type="button"
                        aria-label={`Delete ${asset.title}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          props.onDeleteGalleryAsset(asset.id);
                        }}
                        className="rounded bg-[#15161b]/80 p-1 text-[var(--inv-text-muted)] hover:bg-red-900/80 hover:text-red-200"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>
                <div className="flex flex-col gap-0.5 p-1.5">
                  <span className="truncate text-[11px] font-semibold text-[var(--inv-text)]">
                    {asset.title}
                  </span>
                  <div className="flex items-center justify-between font-mono text-[9px] text-[var(--inv-text-dim)]">
                    <span>
                      {asset.recipe.width}×{asset.recipe.height}
                    </span>
                    <span>CFG {asset.recipe.cfgScale}</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Active Asset Embedded Recipe Metadata Footer */}
        {activeAsset && (
          <div className="border-t border-[var(--inv-border)] bg-[var(--inv-bg)]/80 px-3 py-2 text-[11px]">
            <div className="flex items-center justify-between">
              <span className="truncate font-semibold text-[var(--inv-accent-bright)]">
                {activeAsset.title}
              </span>
              <span className="font-mono text-[10px] text-[var(--inv-text-dim)]">
                #{activeAsset.recipe.seed}
              </span>
            </div>
            <p className="mt-1 mb-0 line-clamp-2 text-[10px] leading-relaxed text-[var(--inv-text-muted)]">
              {activeAsset.recipe.positivePrompt}
            </p>
          </div>
        )}
      </div>
    </aside>
  );
}
