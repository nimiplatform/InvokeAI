import { Play, SlidersHorizontal } from 'lucide-react';
import { useState } from 'react';
import type { BoundingBox, GenerationRecipe } from '@/core/types';

export interface NodeWorkflowViewProps {
  readonly recipe: GenerationRecipe;
  readonly bbox: BoundingBox;
  readonly layerCount: number;
  readonly maskStrokeCount: number;
  readonly maskInverted: boolean;
  readonly onUpdateRecipe: (patch: Partial<GenerationRecipe>) => void;
  readonly onExecuteLocalWorkflow: () => void;
}

type WorkflowNodeId = 'prompt' | 'conditioning' | 'denoise' | 'control' | 'output';

interface NodeSpec {
  readonly id: WorkflowNodeId;
  readonly title: string;
  readonly subtitle: string;
  readonly x: number;
  readonly y: number;
  readonly accent: string;
  readonly badge: string;
}

const WORKFLOW_NODES: readonly NodeSpec[] = [
  {
    id: 'prompt',
    title: 'Prompt Compel',
    subtitle: 'Positive & Negative Text',
    x: 42,
    y: 68,
    accent: '#f5a623',
    badge: 'TEXT',
  },
  {
    id: 'conditioning',
    title: 'CLIP Conditioning',
    subtitle: 'Token Embed & Style Weight',
    x: 310,
    y: 68,
    accent: '#ffd166',
    badge: 'COND',
  },
  {
    id: 'control',
    title: 'Inpaint & ControlNet',
    subtitle: 'Mask + Multi-Layer Reference',
    x: 310,
    y: 256,
    accent: '#38bdf8',
    badge: 'MASK',
  },
  {
    id: 'denoise',
    title: 'Denoise / Inpaint',
    subtitle: 'Latent Sampler & CFG Guidance',
    x: 590,
    y: 152,
    accent: '#f5a623',
    badge: 'LATENT',
  },
  {
    id: 'output',
    title: 'VAE Decode & Save',
    subtitle: 'Upscale, Composite & Vault',
    x: 868,
    y: 152,
    accent: '#2cf2c2',
    badge: 'IMAGE',
  },
];

export function NodeWorkflowView(props: NodeWorkflowViewProps) {
  const [selectedNode, setSelectedNode] = useState<WorkflowNodeId>('denoise');
  const { recipe, bbox } = props;

  return (
    <section
      aria-label="InvokeAI Node-Workflow Pipeline"
      data-testid="inv-workflow-view"
      className="flex min-w-0 flex-1 flex-col bg-[var(--inv-bg)] overflow-hidden"
    >
      {/* Top Workflow Bar */}
      <div className="flex items-center justify-between border-b border-[var(--inv-border)] bg-[var(--inv-surface)]/90 px-4 py-2 text-xs">
        <div className="flex items-center gap-2.5">
          <span className="font-semibold text-[var(--inv-text)]">
            Unified Canvas Generation Graph
          </span>
          <span className="rounded bg-[var(--inv-surface-2)] px-2 py-0.5 font-mono text-[11px] text-[var(--inv-text-muted)]">
            5 nodes · 4 wires · {recipe.sampler}
          </span>
        </div>
        <button
          type="button"
          onClick={props.onExecuteLocalWorkflow}
          className="inline-flex items-center gap-1.5 rounded-md bg-[var(--inv-accent)] px-3 py-1 text-xs font-bold text-[#15161b] transition hover:bg-[var(--inv-accent-hover)]"
        >
          <Play className="h-3.5 w-3.5 fill-current" />
          Execute Pipeline Preview
        </button>
      </div>

      {/* Graph Stage */}
      <div className="relative flex-1 overflow-auto inv-canvas-grid p-6">
        <div className="relative h-[430px] w-[1120px] mx-auto">
          {/* Curved Bezier Signal Wires */}
          <svg
            className="pointer-events-none absolute inset-0 h-full w-full"
            viewBox="0 0 1120 430"
            fill="none"
          >
            {/* Prompt -> Conditioning */}
            <path
              d="M 262 128 C 286 128, 286 128, 310 128"
              stroke="#f5a623"
              strokeWidth="2.5"
            />
            {/* Conditioning -> Denoise */}
            <path
              d="M 530 128 C 562 128, 558 198, 590 198"
              stroke="#ffd166"
              strokeWidth="2.5"
            />
            {/* Control/Mask -> Denoise */}
            <path
              d="M 530 314 C 565 314, 558 226, 590 226"
              stroke="#38bdf8"
              strokeWidth="2.5"
              strokeDasharray={props.maskStrokeCount > 0 ? undefined : '6 5'}
            />
            {/* Denoise -> Upscale/Save */}
            <path
              d="M 810 212 C 840 212, 838 212, 868 212"
              stroke="#2cf2c2"
              strokeWidth="2.5"
            />
          </svg>

          {/* Interactive Nodes */}
          {WORKFLOW_NODES.map((node) => {
            const isSelected = selectedNode === node.id;
            return (
              <button
                key={node.id}
                type="button"
                onClick={() => setSelectedNode(node.id)}
                style={{ left: node.x, top: node.y }}
                className={`absolute w-[220px] rounded-xl border text-left shadow-xl transition ${
                  isSelected
                    ? 'border-[var(--inv-accent)] bg-[var(--inv-surface-2)] ring-2 ring-[var(--inv-accent)]/30'
                    : 'border-[var(--inv-border-strong)] bg-[var(--inv-surface)] hover:border-[var(--inv-accent)]/60'
                }`}
              >
                <div className="flex items-center justify-between border-b border-[var(--inv-border)] px-3 py-2">
                  <span className="text-xs font-bold text-[var(--inv-text)]">
                    {node.title}
                  </span>
                  <span
                    className="rounded px-1.5 py-0.5 font-mono text-[9px] font-bold text-[#15161b]"
                    style={{ backgroundColor: node.accent }}
                  >
                    {node.badge}
                  </span>
                </div>
                <div className="flex flex-col gap-1.5 px-3 py-2.5 text-[11px] text-[var(--inv-text-muted)]">
                  <div>{node.subtitle}</div>
                  {node.id === 'prompt' && (
                    <div className="line-clamp-2 rounded bg-[var(--inv-bg)] p-1.5 text-[10px] text-[var(--inv-text)]">
                      {recipe.positivePrompt}
                    </div>
                  )}
                  {node.id === 'conditioning' && (
                    <div className="flex flex-wrap gap-1">
                      {recipe.styleTags.slice(0, 3).map((tag) => (
                        <span
                          key={tag}
                          className="rounded bg-[var(--inv-bg)] px-1.5 py-0.5 text-[10px] text-[var(--inv-accent-bright)]"
                        >
                          #{tag}
                        </span>
                      ))}
                    </div>
                  )}
                  {node.id === 'control' && (
                    <div className="font-mono text-[10px] text-[var(--inv-cyan)]">
                      Layers: {props.layerCount} · Mask strokes: {props.maskStrokeCount}
                      {props.maskInverted ? ' (inverted)' : ''}
                    </div>
                  )}
                  {node.id === 'denoise' && (
                    <div className="grid grid-cols-2 gap-1 font-mono text-[10px] text-[var(--inv-text)]">
                      <span>CFG: {recipe.cfgScale.toFixed(1)}</span>
                      <span>Steps: {recipe.steps}</span>
                      <span className="col-span-2 truncate text-[var(--inv-accent-bright)]">
                        {recipe.sampler} · Seed {recipe.seed}
                      </span>
                    </div>
                  )}
                  {node.id === 'output' && (
                    <div className="font-mono text-[10px] text-[var(--inv-emerald)]">
                      Box {bbox.width}×{bbox.height} → PNG + Vault
                    </div>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected Node Quick Inspector Footer */}
      <div className="border-t border-[var(--inv-border)] bg-[var(--inv-surface)] px-4 py-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--inv-accent)]" />
            <span className="font-semibold text-[var(--inv-text)]">
              Inspector:{' '}
              {WORKFLOW_NODES.find((n) => n.id === selectedNode)?.title ?? 'Node'}
            </span>
          </div>

          {selectedNode === 'denoise' && (
            <div className="flex flex-wrap items-center gap-4">
              <label className="flex items-center gap-2 text-[var(--inv-text-muted)]">
                CFG
                <input
                  type="range"
                  min={1}
                  max={20}
                  step={0.5}
                  value={recipe.cfgScale}
                  onChange={(e) =>
                    props.onUpdateRecipe({ cfgScale: Number(e.target.value) })
                  }
                  className="inv-slider w-24"
                />
                <span className="font-mono text-[var(--inv-text)]">
                  {recipe.cfgScale.toFixed(1)}
                </span>
              </label>
              <label className="flex items-center gap-2 text-[var(--inv-text-muted)]">
                Steps
                <input
                  type="range"
                  min={10}
                  max={50}
                  step={1}
                  value={recipe.steps}
                  onChange={(e) =>
                    props.onUpdateRecipe({ steps: Number(e.target.value) })
                  }
                  className="inv-slider w-24"
                />
                <span className="font-mono text-[var(--inv-text)]">{recipe.steps}</span>
              </label>
            </div>
          )}

          {selectedNode === 'prompt' && (
            <span className="max-w-xl truncate text-[var(--inv-text-muted)]">
              Active prompt synced live with Left Workbench ({recipe.positivePrompt.length}{' '}
              chars).
            </span>
          )}

          {selectedNode === 'conditioning' && (
            <span className="text-[var(--inv-text-muted)]">
              Style tags ({recipe.styleTags.length}) &amp; {recipe.palette.length}-swatch
              color palette conditioning active.
            </span>
          )}

          {selectedNode === 'control' && (
            <span className="text-[var(--inv-text-muted)]">
              {props.maskStrokeCount > 0
                ? `Inpaint mask active (${props.maskStrokeCount} stroke${props.maskStrokeCount === 1 ? '' : 's'}) inside ${bbox.width}×${bbox.height} generation box.`
                : `No inpaint mask painted — full ${bbox.width}×${bbox.height} generation box active.`}
            </span>
          )}

          {selectedNode === 'output' && (
            <span className="text-[var(--inv-text-muted)]">
              Outputs composited raster image to Base Layer and appends recipe metadata to
              the local Gallery Vault.
            </span>
          )}
        </div>
      </div>
    </section>
  );
}
