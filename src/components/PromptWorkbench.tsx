import { Dices, Lock, Play, Unlock } from 'lucide-react';
import {
  ASPECT_PRESETS,
  SAMPLERS,
  type AspectPresetId,
  type GenerationRecipe,
  type SamplerName,
} from '@/core/types';

export interface PromptWorkbenchProps {
  readonly recipe: GenerationRecipe;
  readonly onUpdateRecipe: (patch: Partial<GenerationRecipe>) => void;
  readonly onApplyAspectPreset: (presetId: AspectPresetId) => void;
  readonly onRandomizeSeed: () => void;
  readonly onRenderLocalPreview: () => void;
  readonly maskStrokeCount: number;
}

export function PromptWorkbench(props: PromptWorkbenchProps) {
  const { recipe } = props;

  return (
    <aside
      aria-label="Prompt and generation parameter workbench"
      className="flex w-76 shrink-0 flex-col border-r border-[var(--inv-border)] bg-[var(--inv-surface)] overflow-y-auto"
    >
      <div className="flex flex-col gap-4 p-3.5">
        {/* Invoke Render Button */}
        <div className="flex flex-col gap-1.5">
          <button
            type="button"
            data-testid="inv-invoke-render-btn"
            onClick={props.onRenderLocalPreview}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--inv-accent)] px-4 py-2.5 text-sm font-bold text-[#15161b] shadow-sm transition hover:bg-[var(--inv-accent-hover)] active:scale-[0.99]"
          >
            <Play className="h-4 w-4 fill-current" />
            <span>Invoke Canvas Preview</span>
          </button>
          <div className="flex items-center justify-between text-[11px] text-[var(--inv-text-dim)]">
            <span>Local procedural render</span>
            <span>
              {props.maskStrokeCount > 0
                ? `${props.maskStrokeCount} mask stroke${props.maskStrokeCount === 1 ? '' : 's'} active`
                : 'Full bounding box'}
            </span>
          </div>
        </div>

        {/* Title */}
        <div className="flex flex-col gap-1">
          <label
            htmlFor="inv-recipe-title"
            className="text-[11px] font-semibold uppercase tracking-wider text-[var(--inv-text-muted)]"
          >
            Composition Title
          </label>
          <input
            id="inv-recipe-title"
            type="text"
            value={recipe.title}
            onChange={(e) => props.onUpdateRecipe({ title: e.target.value })}
            className="rounded-md border border-[var(--inv-border)] bg-[var(--inv-bg)] px-2.5 py-1.5 text-xs text-[var(--inv-text)] outline-none focus:border-[var(--inv-accent)]"
          />
        </div>

        {/* Positive Prompt */}
        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between">
            <label
              htmlFor="inv-positive-prompt"
              className="text-[11px] font-semibold uppercase tracking-wider text-[var(--inv-accent-bright)]"
            >
              Positive Prompt
            </label>
            <span className="text-[10px] text-[var(--inv-text-dim)]">
              {recipe.positivePrompt.length} chars
            </span>
          </div>
          <textarea
            id="inv-positive-prompt"
            data-testid="inv-positive-prompt"
            rows={4}
            value={recipe.positivePrompt}
            onChange={(e) => props.onUpdateRecipe({ positivePrompt: e.target.value })}
            placeholder="Describe subject, lighting, lens, materials, atmosphere..."
            className="resize-y rounded-md border border-[var(--inv-border)] bg-[var(--inv-bg)] p-2.5 text-xs leading-relaxed text-[var(--inv-text)] outline-none focus:border-[var(--inv-accent)]"
          />
        </div>

        {/* Negative Prompt */}
        <div className="flex flex-col gap-1">
          <label
            htmlFor="inv-negative-prompt"
            className="text-[11px] font-semibold uppercase tracking-wider text-[var(--inv-text-muted)]"
          >
            Negative Prompt
          </label>
          <textarea
            id="inv-negative-prompt"
            data-testid="inv-negative-prompt"
            rows={2}
            value={recipe.negativePrompt}
            onChange={(e) => props.onUpdateRecipe({ negativePrompt: e.target.value })}
            placeholder="Artifacts or traits to suppress..."
            className="resize-y rounded-md border border-[var(--inv-border)] bg-[var(--inv-bg)] p-2 text-xs leading-relaxed text-[var(--inv-text-muted)] outline-none focus:border-[var(--inv-accent)]"
          />
        </div>

        {/* Aspect / Bounding Box Resolution Presets */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--inv-text-muted)]">
              Bounding Box Size
            </span>
            <span className="font-mono text-[11px] text-[var(--inv-accent-bright)]">
              {recipe.width} × {recipe.height}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {ASPECT_PRESETS.map((preset) => {
              const active = recipe.width === preset.width && recipe.height === preset.height;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => props.onApplyAspectPreset(preset.id)}
                  className={`flex items-center justify-between rounded-md border px-2 py-1.5 text-xs transition ${
                    active
                      ? 'border-[var(--inv-accent)] bg-[var(--inv-accent-soft)] text-[var(--inv-accent-bright)] font-semibold'
                      : 'border-[var(--inv-border)] bg-[var(--inv-surface-2)] text-[var(--inv-text-muted)] hover:border-[var(--inv-border-strong)] hover:text-[var(--inv-text)]'
                  }`}
                >
                  <span className="font-mono text-[11px]">{preset.label}</span>
                  <span className="text-[10px] opacity-75">{preset.ratio}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Sampler Selector */}
        <div className="flex flex-col gap-1">
          <label
            htmlFor="inv-sampler-select"
            className="text-[11px] font-semibold uppercase tracking-wider text-[var(--inv-text-muted)]"
          >
            Scheduler / Sampler
          </label>
          <select
            id="inv-sampler-select"
            value={recipe.sampler}
            onChange={(e) =>
              props.onUpdateRecipe({ sampler: e.target.value as SamplerName })
            }
            className="rounded-md border border-[var(--inv-border)] bg-[var(--inv-bg)] px-2.5 py-1.5 text-xs text-[var(--inv-text)] outline-none focus:border-[var(--inv-accent)]"
          >
            {SAMPLERS.map((sampler) => (
              <option key={sampler} value={sampler}>
                {sampler}
              </option>
            ))}
          </select>
        </div>

        {/* Steps & CFG Sliders */}
        <div className="grid grid-cols-1 gap-3 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-bg)]/60 p-2.5">
          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="inv-steps-slider" className="text-[var(--inv-text-muted)]">
                Steps
              </label>
              <span className="font-mono font-semibold text-[var(--inv-text)]">
                {recipe.steps}
              </span>
            </div>
            <input
              id="inv-steps-slider"
              type="range"
              min={10}
              max={50}
              step={1}
              value={recipe.steps}
              onChange={(e) => props.onUpdateRecipe({ steps: Number(e.target.value) })}
              className="inv-slider w-full"
            />
          </div>

          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="inv-cfg-slider" className="text-[var(--inv-text-muted)]">
                CFG Scale
              </label>
              <span className="font-mono font-semibold text-[var(--inv-text)]">
                {recipe.cfgScale.toFixed(1)}
              </span>
            </div>
            <input
              id="inv-cfg-slider"
              type="range"
              min={1}
              max={20}
              step={0.5}
              value={recipe.cfgScale}
              onChange={(e) => props.onUpdateRecipe({ cfgScale: Number(e.target.value) })}
              className="inv-slider w-full"
            />
          </div>
        </div>

        {/* Seed + Lock + Randomize */}
        <div className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--inv-text-muted)]">
            Seed
          </span>
          <div className="flex items-center gap-1.5">
            <input
              aria-label="Seed"
              type="number"
              min={0}
              max={2147483647}
              value={recipe.seed}
              onChange={(e) =>
                props.onUpdateRecipe({
                  seed: Math.max(0, Math.min(2147483647, Number(e.target.value) || 0)),
                })
              }
              className="w-full rounded-md border border-[var(--inv-border)] bg-[var(--inv-bg)] px-2.5 py-1.5 font-mono text-xs text-[var(--inv-text)] outline-none focus:border-[var(--inv-accent)]"
            />
            <button
              type="button"
              onClick={() => props.onUpdateRecipe({ seedLocked: !recipe.seedLocked })}
              title={recipe.seedLocked ? 'Unlock seed' : 'Lock seed'}
              aria-label={recipe.seedLocked ? 'Unlock seed' : 'Lock seed'}
              className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border transition ${
                recipe.seedLocked
                  ? 'border-[var(--inv-accent)] bg-[var(--inv-accent-soft)] text-[var(--inv-accent-bright)]'
                  : 'border-[var(--inv-border)] bg-[var(--inv-surface-2)] text-[var(--inv-text-muted)] hover:text-[var(--inv-text)]'
              }`}
            >
              {recipe.seedLocked ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
            </button>
            <button
              type="button"
              onClick={props.onRandomizeSeed}
              title="Randomize seed"
              aria-label="Randomize seed"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-[var(--inv-border)] bg-[var(--inv-surface-2)] text-[var(--inv-text-muted)] transition hover:border-[var(--inv-border-strong)] hover:text-[var(--inv-text)]"
            >
              <Dices className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Palette & Style Tags */}
        <div className="flex flex-col gap-2 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-bg)]/50 p-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--inv-text-muted)]">
              Color Palette
            </span>
            <div className="flex items-center gap-1">
              {recipe.palette.map((hex) => (
                <span
                  key={hex}
                  title={hex}
                  className="h-4 w-4 rounded-sm border border-white/20"
                  style={{ backgroundColor: hex }}
                />
              ))}
            </div>
          </div>
          {recipe.styleTags.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {recipe.styleTags.map((tag) => (
                <span
                  key={tag}
                  className="rounded bg-[var(--inv-surface-2)] px-1.5 py-0.5 text-[10px] text-[var(--inv-text-muted)]"
                >
                  #{tag}
                </span>
              ))}
            </div>
          )}
          {recipe.compositionNotes && (
            <p className="m-0 text-[11px] leading-snug text-[var(--inv-text-dim)]">
              {recipe.compositionNotes}
            </p>
          )}
        </div>
      </div>
    </aside>
  );
}
