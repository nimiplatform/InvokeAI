import {
  Download,
  FileDown,
  FileUp,
  ImagePlus,
  Layers,
  Redo2,
  Sparkles,
  Undo2,
  Workflow,
} from 'lucide-react';
import { useRef } from 'react';
import type { WorkspaceViewMode } from '@/core/types';
import { InvokeLogo } from './InvokeLogo';

export interface StudioHeaderProps {
  readonly viewMode: WorkspaceViewMode;
  readonly onViewModeChange: (mode: WorkspaceViewMode) => void;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly onUndo: () => void;
  readonly onRedo: () => void;
  readonly onExportPng: () => void;
  readonly onExportRecipeJson: () => void;
  readonly onImportRecipeJson: (rawJson: string) => void;
  readonly onImportImageFile: (file: File) => void;
  readonly onToggleAiDrawer: () => void;
  readonly aiDrawerOpen: boolean;
  readonly statusMessage: string | null;
}

export function StudioHeader(props: StudioHeaderProps) {
  const jsonInputRef = useRef<HTMLInputElement | null>(null);
  const imgInputRef = useRef<HTMLInputElement | null>(null);

  return (
    <header className="flex h-13 shrink-0 items-center justify-between gap-3 border-b border-[var(--inv-border)] bg-[var(--inv-surface)] px-3.5">
      {/* Brand + View Mode Switcher */}
      <div className="flex items-center gap-3 min-w-0">
        <div className="flex items-center gap-2.5">
          <InvokeLogo size={28} />
          <div className="leading-tight">
            <div className="flex items-center gap-1.5">
              <span className="text-sm font-bold tracking-tight text-[var(--inv-text)]">
                InvokeAI
              </span>
              <span className="rounded bg-[var(--inv-accent-soft)] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--inv-accent-bright)]">
                Unified Canvas
              </span>
            </div>
          </div>
        </div>

        <div className="h-5 w-px bg-[var(--inv-border)]" aria-hidden="true" />

        {/* Linear vs Node-Workflow View Toggle */}
        <div
          className="inline-flex rounded-lg border border-[var(--inv-border)] bg-[var(--inv-bg)] p-0.5"
          role="tablist"
          aria-label="Workspace view mode"
        >
          <button
            type="button"
            role="tab"
            aria-selected={props.viewMode === 'linear'}
            data-testid="inv-mode-linear"
            onClick={() => props.onViewModeChange('linear')}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition ${
              props.viewMode === 'linear'
                ? 'bg-[var(--inv-accent)] text-[#15161b] shadow-sm'
                : 'text-[var(--inv-text-muted)] hover:text-[var(--inv-text)]'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            Linear Canvas
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={props.viewMode === 'workflow'}
            data-testid="inv-mode-workflow"
            onClick={() => props.onViewModeChange('workflow')}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition ${
              props.viewMode === 'workflow'
                ? 'bg-[var(--inv-accent)] text-[#15161b] shadow-sm'
                : 'text-[var(--inv-text-muted)] hover:text-[var(--inv-text)]'
            }`}
          >
            <Workflow className="h-3.5 w-3.5" />
            Node Workflow
          </button>
        </div>

        {/* Undo / Redo */}
        <div className="hidden items-center gap-1 sm:flex">
          <button
            type="button"
            onClick={props.onUndo}
            disabled={!props.canUndo}
            title="Undo (Ctrl+Z)"
            aria-label="Undo"
            data-testid="inv-undo-btn"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[var(--inv-border)] bg-[var(--inv-surface-2)] text-[var(--inv-text-muted)] transition hover:border-[var(--inv-border-strong)] hover:text-[var(--inv-text)] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={props.onRedo}
            disabled={!props.canRedo}
            title="Redo (Ctrl+Shift+Z)"
            aria-label="Redo"
            data-testid="inv-redo-btn"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[var(--inv-border)] bg-[var(--inv-surface-2)] text-[var(--inv-text-muted)] transition hover:border-[var(--inv-border-strong)] hover:text-[var(--inv-text)] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Transient non-intrusive studio toast */}
      {props.statusMessage && (
        <div
          role="status"
          className="hidden max-w-xs truncate rounded-md border border-[var(--inv-border)] bg-[var(--inv-bg)] px-2.5 py-1 text-xs text-[var(--inv-accent-bright)] xl:block"
        >
          {props.statusMessage}
        </div>
      )}

      {/* Right actions: Import Image, Export PNG, Recipe JSON Export/Import, On-Demand AI Studio */}
      <div className="flex items-center gap-1.5">
        <input
          ref={imgInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) props.onImportImageFile(file);
            event.target.value = '';
          }}
        />
        <input
          ref={jsonInputRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (!file) return;
            void file.text().then((text) => props.onImportRecipeJson(text));
            event.target.value = '';
          }}
        />

        <button
          type="button"
          onClick={() => imgInputRef.current?.click()}
          title="Import local image onto Base or Control layer"
          className="inline-flex items-center gap-1.5 rounded-md border border-[var(--inv-border)] bg-[var(--inv-surface-2)] px-2.5 py-1.5 text-xs font-medium text-[var(--inv-text-muted)] transition hover:border-[var(--inv-border-strong)] hover:text-[var(--inv-text)]"
        >
          <ImagePlus className="h-3.5 w-3.5" />
          <span className="hidden md:inline">Import Image</span>
        </button>

        <button
          type="button"
          onClick={props.onExportPng}
          title="Export composited Unified Canvas as PNG"
          data-testid="inv-export-png-btn"
          className="inline-flex items-center gap-1.5 rounded-md border border-[var(--inv-border)] bg-[var(--inv-surface-2)] px-2.5 py-1.5 text-xs font-medium text-[var(--inv-text-muted)] transition hover:border-[var(--inv-border-strong)] hover:text-[var(--inv-text)]"
        >
          <Download className="h-3.5 w-3.5" />
          <span className="hidden lg:inline">Export PNG</span>
        </button>

        <button
          type="button"
          onClick={props.onExportRecipeJson}
          title="Export current generation recipe and gallery vault as JSON"
          data-testid="inv-export-json-btn"
          className="inline-flex items-center gap-1 rounded-md border border-[var(--inv-border)] bg-[var(--inv-surface-2)] px-2 py-1.5 text-xs font-medium text-[var(--inv-text-muted)] transition hover:border-[var(--inv-border-strong)] hover:text-[var(--inv-text)]"
        >
          <FileDown className="h-3.5 w-3.5" />
          <span className="hidden xl:inline">Recipe JSON</span>
        </button>

        <button
          type="button"
          onClick={() => jsonInputRef.current?.click()}
          title="Import Recipe or Vault JSON"
          data-testid="inv-import-json-btn"
          className="inline-flex items-center gap-1 rounded-md border border-[var(--inv-border)] bg-[var(--inv-surface-2)] px-2 py-1.5 text-xs font-medium text-[var(--inv-text-muted)] transition hover:border-[var(--inv-border-strong)] hover:text-[var(--inv-text)]"
        >
          <FileUp className="h-3.5 w-3.5" />
          <span className="hidden xl:inline">Import JSON</span>
        </button>

        <div className="mx-0.5 h-5 w-px bg-[var(--inv-border)]" aria-hidden="true" />

        <button
          type="button"
          data-testid="inv-open-ai-btn"
          aria-expanded={props.aiDrawerOpen}
          onClick={props.onToggleAiDrawer}
          className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-semibold transition ${
            props.aiDrawerOpen
              ? 'border-[var(--inv-accent-bright)] bg-[var(--inv-accent)] text-[#15161b] shadow-sm'
              : 'border-[var(--inv-accent)]/50 bg-[var(--inv-accent-soft)] text-[var(--inv-accent-bright)] hover:bg-[var(--inv-accent)] hover:text-[#15161b]'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span>AI Studio</span>
        </button>
      </div>
    </header>
  );
}
