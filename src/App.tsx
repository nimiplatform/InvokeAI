import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AiStudioDrawer,
  type RuntimeImageApplicationPayload,
} from '@/components/AiStudioDrawer';
import { LayersGalleryDock } from '@/components/LayersGalleryDock';
import { NodeWorkflowView } from '@/components/NodeWorkflowView';
import { PromptWorkbench } from '@/components/PromptWorkbench';
import { StudioHeader } from '@/components/StudioHeader';
import { UnifiedCanvasViewport } from '@/components/UnifiedCanvasViewport';
import { buildRecipeArtworkDataUrl } from '@/core/artwork';
import {
  addCanvasLayer,
  appendStrokeToLayer,
  applyAspectPresetToBbox,
  applyInpaintLayerToCanvas,
  clearMaskLayers,
  commitCanvasChange,
  compositeCanvasToContext,
  countMaskStrokes,
  importImageToCanvas,
  loadCanvasLayerImages,
  redoCanvasChange,
  removeCanvasLayer,
  reorderCanvasLayer,
  setBaseLayerArtwork,
  undoCanvasChange,
  updateCanvasLayer,
} from '@/core/canvas';
import {
  addGalleryAsset,
  createGalleryAssetFromRecipe,
  exportVaultJson,
  generateRandomSeed,
  importRecipeOrVaultJson,
  loadWorkspaceState,
  removeGalleryAsset,
  saveWorkspaceState,
  toggleGalleryAssetStar,
} from '@/core/gallery';
import {
  CANVAS_STAGE_HEIGHT,
  CANVAS_STAGE_WIDTH,
  type AspectPresetId,
  type BoundingBox,
  type BrushSettings,
  type CanvasLayer,
  type CanvasSnapshot,
  type CanvasStroke,
  type CanvasTool,
  type GalleryAsset,
  type GenerationRecipe,
  type InvokeWorkspaceState,
  type LayerKind,
  type WorkspaceViewMode,
} from '@/core/types';
import {
  attachInvokeGalleryIntegrationProvider,
  buildAssetFromCreateInput,
} from '@/nimi/gallery-provider';
import { attachPassiveNimiLifecycle } from '@/nimi/runtime';

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function App() {
  const [workspace, setWorkspace] = useState<InvokeWorkspaceState>(() =>
    loadWorkspaceState(),
  );
  const [aiDrawerOpen, setAiDrawerOpen] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const workspaceRef = useRef(workspace);
  workspaceRef.current = workspace;

  const flashStatus = useCallback((message: string) => {
    setStatusMessage(message);
  }, []);

  useEffect(() => {
    if (!statusMessage) return;
    const timer = window.setTimeout(() => setStatusMessage(null), 4000);
    return () => window.clearTimeout(timer);
  }, [statusMessage]);

  // Persist local-first workspace to localStorage whenever core state updates
  useEffect(() => {
    saveWorkspaceState(workspace);
  }, [workspace]);

  // Passive Nimi v2 lifecycle — NEVER clears local canvas/masks/prompts/gallery on transient disconnect
  useEffect(() => {
    return attachPassiveNimiLifecycle({
      onTransientDisconnect: () => {
        // Retain all local layers, masks, prompts, and gallery assets intact
      },
    });
  }, []);

  // Passive Nimi v2 cross-app Gallery integration provider (`io.github.nimiplatform.invokeai.gallery.v1`)
  useEffect(() => {
    return attachInvokeGalleryIntegrationProvider({
      store: {
        readGallery: () => workspaceRef.current.gallery,
        createRecipeAsset: (input) => {
          const asset = buildAssetFromCreateInput(input);
          const nextGallery = addGalleryAsset(workspaceRef.current.gallery, asset);
          setWorkspace((prev) => ({
            ...prev,
            gallery: addGalleryAsset(prev.gallery, asset),
          }));
          return { asset, totalAssets: nextGallery.length };
        },
      },
    });
  }, []);

  const applyCanvasMutation = useCallback(
    (mutator: (current: CanvasSnapshot) => CanvasSnapshot) => {
      setWorkspace((prev) => {
        const nextCanvas = mutator(prev.canvas);
        if (nextCanvas === prev.canvas) return prev;
        const { canvas, history } = commitCanvasChange(
          prev.canvas,
          prev.history,
          nextCanvas,
        );
        return {
          ...prev,
          canvas,
          canvasRevision: prev.canvasRevision + 1,
          history,
        };
      });
    },
    [],
  );

  const handleUndo = useCallback(() => {
    setWorkspace((prev) => {
      const { canvas, history } = undoCanvasChange(prev.canvas, prev.history);
      if (canvas === prev.canvas) return prev;
      return {
        ...prev,
        canvas,
        canvasRevision: prev.canvasRevision + 1,
        history,
      };
    });
  }, []);

  const handleRedo = useCallback(() => {
    setWorkspace((prev) => {
      const { canvas, history } = redoCanvasChange(prev.canvas, prev.history);
      if (canvas === prev.canvas) return prev;
      return {
        ...prev,
        canvas,
        canvasRevision: prev.canvasRevision + 1,
        history,
      };
    });
  }, []);

  // Global Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y shortcuts outside text fields
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') {
        event.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo]);

  const handleUpdateRecipe = useCallback((patch: Partial<GenerationRecipe>) => {
    setWorkspace((prev) => ({
      ...prev,
      recipe: { ...prev.recipe, ...patch },
    }));
  }, []);

  const handleApplyAspectPreset = useCallback((presetId: AspectPresetId) => {
    setWorkspace((prev) => {
      const nextBbox = applyAspectPresetToBbox(prev.canvas.bbox, presetId);
      const { canvas, history } = commitCanvasChange(prev.canvas, prev.history, {
        ...prev.canvas,
        bbox: nextBbox,
      });
      return {
        ...prev,
        canvas,
        canvasRevision: prev.canvasRevision + 1,
        history,
        recipe: {
          ...prev.recipe,
          width: nextBbox.width,
          height: nextBbox.height,
        },
      };
    });
  }, []);

  const handleRandomizeSeed = useCallback(() => {
    handleUpdateRecipe({ seed: generateRandomSeed() });
  }, [handleUpdateRecipe]);

  const handleCommitStroke = useCallback(
    (layerId: string, stroke: CanvasStroke) => {
      applyCanvasMutation((current) => appendStrokeToLayer(current, layerId, stroke));
    },
    [applyCanvasMutation],
  );

  const handleCommitBoundingBox = useCallback(
    (bbox: BoundingBox) => {
      setWorkspace((prev) => {
        const { canvas, history } = commitCanvasChange(prev.canvas, prev.history, {
          ...prev.canvas,
          bbox,
        });
        return {
          ...prev,
          canvas,
          canvasRevision: prev.canvasRevision + 1,
          history,
          recipe: { ...prev.recipe, width: bbox.width, height: bbox.height },
        };
      });
    },
    [],
  );

  const handleClearMask = useCallback(() => {
    applyCanvasMutation((current) => clearMaskLayers(current));
    flashStatus('Cleared inpaint mask strokes');
  }, [applyCanvasMutation, flashStatus]);

  const handleToggleMaskInvert = useCallback(() => {
    applyCanvasMutation((current) => ({
      ...current,
      maskInverted: !current.maskInverted,
    }));
  }, [applyCanvasMutation]);

  const handleSelectLayer = useCallback((layerId: string) => {
    setWorkspace((prev) => ({
      ...prev,
      canvas: { ...prev.canvas, activeLayerId: layerId },
    }));
  }, []);

  const handleAddLayer = useCallback(
    (kind: LayerKind) => {
      applyCanvasMutation((current) => addCanvasLayer(current, kind));
    },
    [applyCanvasMutation],
  );

  const handleRemoveLayer = useCallback(
    (layerId: string) => {
      applyCanvasMutation((current) => removeCanvasLayer(current, layerId));
    },
    [applyCanvasMutation],
  );

  const handleReorderLayer = useCallback(
    (layerId: string, direction: 'up' | 'down') => {
      applyCanvasMutation((current) => reorderCanvasLayer(current, layerId, direction));
    },
    [applyCanvasMutation],
  );

  const handleUpdateLayer = useCallback(
    (
      layerId: string,
      patch: Partial<
        Pick<CanvasLayer, 'visible' | 'opacity' | 'blendMode' | 'locked' | 'controlGuide'>
      >,
    ) => {
      applyCanvasMutation((current) => updateCanvasLayer(current, layerId, patch));
    },
    [applyCanvasMutation],
  );

  const handleRenderLocalPreview = useCallback(() => {
    setWorkspace((prev) => {
      const nextSeed = prev.recipe.seedLocked ? prev.recipe.seed : generateRandomSeed();
      const nextRecipe: GenerationRecipe = {
        ...prev.recipe,
        seed: nextSeed,
        source: 'local',
      };
      const artworkUrl = buildRecipeArtworkDataUrl(nextRecipe);
      const nextCanvas = setBaseLayerArtwork(prev.canvas, {
        imageDataUrl: artworkUrl,
        title: nextRecipe.title,
        palette: nextRecipe.palette,
        seed: nextRecipe.seed,
        width: nextRecipe.width,
        height: nextRecipe.height,
      });
      const { canvas, history } = commitCanvasChange(prev.canvas, prev.history, nextCanvas);
      const asset = createGalleryAssetFromRecipe(nextRecipe, {
        thumbnailDataUrl: artworkUrl,
      });
      return {
        ...prev,
        canvas,
        canvasRevision: prev.canvasRevision + 1,
        history,
        recipe: nextRecipe,
        gallery: addGalleryAsset(prev.gallery, asset),
        activeGalleryId: asset.id,
      };
    });
    flashStatus('Rendered local canvas preview & saved recipe to Gallery');
  }, [flashStatus]);

  const handleSaveSnapshotToGallery = useCallback(() => {
    let snapshotDataUrl = buildRecipeArtworkDataUrl(workspace.recipe);
    const canvas = canvasRef.current;
    if (canvas) {
      try {
        const exported = canvas.toDataURL('image/png');
        if (exported && exported.startsWith('data:image/png')) {
          snapshotDataUrl = exported;
        }
      } catch {
        // Keep procedural fallback thumbnail
      }
    }

    const asset = createGalleryAssetFromRecipe(workspace.recipe, {
      thumbnailDataUrl: snapshotDataUrl,
    });
    setWorkspace((prev) => ({
      ...prev,
      gallery: addGalleryAsset(prev.gallery, asset),
      activeGalleryId: asset.id,
    }));
    flashStatus(`Saved "${asset.title}" snapshot to Gallery`);
  }, [workspace.recipe, flashStatus]);

  const handleSelectGalleryAsset = useCallback(
    (asset: GalleryAsset) => {
      setWorkspace((prev) => {
        const nextCanvas = setBaseLayerArtwork(prev.canvas, {
          imageDataUrl: asset.thumbnailDataUrl,
          title: asset.title,
          proceduralKey: asset.proceduralKey,
          palette: asset.recipe.palette,
          seed: asset.recipe.seed,
          width: asset.recipe.width,
          height: asset.recipe.height,
        });
        const { canvas, history } = commitCanvasChange(
          prev.canvas,
          prev.history,
          nextCanvas,
        );
        return {
          ...prev,
          canvas,
          canvasRevision: prev.canvasRevision + 1,
          history,
          recipe: { ...asset.recipe },
          activeGalleryId: asset.id,
        };
      });
      flashStatus(`Loaded "${asset.title}" recipe onto Unified Canvas`);
    },
    [flashStatus],
  );

  const handleToggleStar = useCallback((assetId: string) => {
    setWorkspace((prev) => ({
      ...prev,
      gallery: toggleGalleryAssetStar(prev.gallery, assetId),
    }));
  }, []);

  const handleDeleteGalleryAsset = useCallback((assetId: string) => {
    setWorkspace((prev) => {
      const nextGallery = removeGalleryAsset(prev.gallery, assetId);
      if (nextGallery.length === 0) return prev;
      return {
        ...prev,
        gallery: nextGallery,
        activeGalleryId:
          prev.activeGalleryId === assetId ? nextGallery[0]!.id : prev.activeGalleryId,
      };
    });
  }, []);

  const handleImportImageFile = useCallback(
    (file: File) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result !== 'string') return;
        const dataUrl = reader.result;
        const activeLayer = workspaceRef.current.canvas.layers.find(
          (l) => l.id === workspaceRef.current.canvas.activeLayerId,
        );
        const targetKind: 'base' | 'control' =
          activeLayer?.kind === 'control' ? 'control' : 'base';

        applyCanvasMutation((current) =>
          importImageToCanvas(current, dataUrl, targetKind, file.name),
        );
        flashStatus(
          `Imported "${file.name}" onto ${targetKind === 'control' ? 'Control Reference' : 'Base Image'} layer`,
        );
      };
      reader.readAsDataURL(file);
    },
    [applyCanvasMutation, flashStatus],
  );

  const handleExportPng = useCallback(async () => {
    const offscreen = document.createElement('canvas');
    offscreen.width = CANVAS_STAGE_WIDTH;
    offscreen.height = CANVAS_STAGE_HEIGHT;
    const ctx = offscreen.getContext('2d');
    if (ctx) {
      const loadedImages = await loadCanvasLayerImages(workspace.canvas);
      compositeCanvasToContext(ctx, workspace.canvas, {
        loadedImages,
        showBoundingBox: false,
      });
      offscreen.toBlob((blob) => {
        if (blob) {
          const slug = workspace.recipe.title
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '');
          triggerDownload(blob, `${slug || 'invokeai-canvas'}.png`);
          flashStatus('Exported composited PNG image');
        }
      }, 'image/png');
    }
  }, [workspace.canvas, workspace.recipe.title, flashStatus]);

  const handleExportRecipeJson = useCallback(() => {
    const json = exportVaultJson(workspace.gallery, workspace.recipe);
    const blob = new Blob([json], { type: 'application/json' });
    triggerDownload(blob, 'invokeai-recipes-vault.json');
    flashStatus(`Exported ${workspace.gallery.length} gallery recipes as JSON`);
  }, [workspace.gallery, workspace.recipe, flashStatus]);

  const handleImportRecipeJson = useCallback(
    (rawJson: string) => {
      const result = importRecipeOrVaultJson(rawJson);
      if (!result.ok) {
        flashStatus(result.error);
        return;
      }

      setWorkspace((prev) => {
        let nextGallery = prev.gallery;
        for (const asset of [...result.importedAssets].reverse()) {
          nextGallery = addGalleryAsset(nextGallery, asset);
        }
        const primary = result.importedAssets[0];
        const nextCanvas = primary
          ? setBaseLayerArtwork(prev.canvas, {
              imageDataUrl: primary.thumbnailDataUrl,
              title: primary.title,
              proceduralKey: primary.proceduralKey,
              palette: primary.recipe.palette,
              seed: primary.recipe.seed,
              width: primary.recipe.width,
              height: primary.recipe.height,
            })
          : prev.canvas;
        const { canvas, history } = commitCanvasChange(
          prev.canvas,
          prev.history,
          nextCanvas,
        );
        return {
          ...prev,
          canvas,
          canvasRevision: prev.canvasRevision + 1,
          history,
          recipe: result.activeRecipe,
          gallery: nextGallery,
          activeGalleryId: primary?.id ?? prev.activeGalleryId,
        };
      });
      flashStatus(
        `Imported ${result.importedAssets.length} recipe${result.importedAssets.length === 1 ? '' : 's'} into Gallery`,
      );
    },
    [flashStatus],
  );

  const handleApplyDirectedRecipe = useCallback(
    (payload: { readonly recipe: GenerationRecipe; readonly asset: GalleryAsset }) => {
      setWorkspace((prev) => {
        const nextCanvas = setBaseLayerArtwork(prev.canvas, {
          imageDataUrl: payload.asset.thumbnailDataUrl,
          title: payload.asset.title,
          palette: payload.recipe.palette,
          seed: payload.recipe.seed,
          width: payload.recipe.width,
          height: payload.recipe.height,
        });
        const { canvas, history } = commitCanvasChange(
          prev.canvas,
          prev.history,
          nextCanvas,
        );
        return {
          ...prev,
          canvas,
          canvasRevision: prev.canvasRevision + 1,
          history,
          recipe: payload.recipe,
          gallery: addGalleryAsset(prev.gallery, payload.asset),
          activeGalleryId: payload.asset.id,
        };
      });
      flashStatus(`Applied "${payload.recipe.title}" & added to Gallery`);
    },
    [flashStatus],
  );

  const handleApplyRuntimeImage = useCallback(
    (payload: RuntimeImageApplicationPayload): boolean => {
      const canApplyImmediately =
        Boolean(payload.forceApplyOnChangedCanvas) ||
        workspaceRef.current.canvasRevision === payload.submittedRevision;

      let appliedToCanvas = canApplyImmediately;
      setWorkspace((prev) => {
        const revisionStillMatches =
          Boolean(payload.forceApplyOnChangedCanvas) ||
          prev.canvasRevision === payload.submittedRevision;
        appliedToCanvas = revisionStillMatches;

        const nextRecipe: GenerationRecipe = {
          ...prev.recipe,
          width: payload.width,
          height: payload.height,
          seed: payload.seed ?? prev.recipe.seed,
          source: 'runtime-image',
        };
        const shouldAddGalleryAsset = !payload.forceApplyOnChangedCanvas;
        const asset = shouldAddGalleryAsset
          ? createGalleryAssetFromRecipe(nextRecipe, {
              thumbnailDataUrl: payload.galleryThumbnailDataUrl ?? payload.imageDataUrl,
            })
          : null;

        if (!revisionStillMatches) {
          return {
            ...prev,
            gallery: asset ? addGalleryAsset(prev.gallery, asset) : prev.gallery,
          };
        }

        const nextCanvas =
          payload.isInpaint && payload.inpaintBounds
            ? applyInpaintLayerToCanvas(prev.canvas, {
                maskedImageDataUrl: payload.imageDataUrl,
                bounds: payload.inpaintBounds,
                title: `Inpaint · ${nextRecipe.title}`,
                seed: nextRecipe.seed,
                clearConsumedMask: !payload.forceApplyOnChangedCanvas,
              })
            : setBaseLayerArtwork(prev.canvas, {
                imageDataUrl: payload.imageDataUrl,
                title: nextRecipe.title,
                palette: nextRecipe.palette,
                seed: nextRecipe.seed,
                width: payload.width,
                height: payload.height,
              });
        const { canvas, history } = commitCanvasChange(
          prev.canvas,
          prev.history,
          nextCanvas,
        );
        return {
          ...prev,
          canvas,
          canvasRevision: prev.canvasRevision + 1,
          history,
          recipe: nextRecipe,
          gallery: asset ? addGalleryAsset(prev.gallery, asset) : prev.gallery,
          activeGalleryId: asset ? asset.id : prev.activeGalleryId,
        };
      });
      flashStatus(
        !appliedToCanvas
          ? 'Canvas changed during generation — saved result to Gallery without overwriting edits'
          : payload.isInpaint
            ? 'Inserted masked inpaint layer onto Unified Canvas (Undo available)'
            : 'Applied generated image onto Base Layer (other layers preserved)',
      );
      return appliedToCanvas;
    },
    [flashStatus],
  );

  const handleBrushChange = useCallback((patch: Partial<BrushSettings>) => {
    setWorkspace((prev) => ({
      ...prev,
      brush: { ...prev.brush, ...patch },
    }));
  }, []);

  const handleToolChange = useCallback((tool: CanvasTool) => {
    setWorkspace((prev) => ({ ...prev, tool }));
  }, []);

  const handleViewModeChange = useCallback((viewMode: WorkspaceViewMode) => {
    setWorkspace((prev) => ({ ...prev, viewMode }));
  }, []);

  const handleColorPicked = useCallback(
    (hex: string) => {
      setWorkspace((prev) => ({
        ...prev,
        brush: { ...prev.brush, color: hex },
        tool: 'brush',
      }));
      flashStatus(`Sampled color ${hex}`);
    },
    [flashStatus],
  );

  const maskStrokeCount = countMaskStrokes(workspace.canvas);

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[var(--inv-bg)] text-[var(--inv-text)]">
      <StudioHeader
        viewMode={workspace.viewMode}
        onViewModeChange={handleViewModeChange}
        canUndo={workspace.history.past.length > 0}
        canRedo={workspace.history.future.length > 0}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onExportPng={handleExportPng}
        onExportRecipeJson={handleExportRecipeJson}
        onImportRecipeJson={handleImportRecipeJson}
        onImportImageFile={handleImportImageFile}
        onToggleAiDrawer={() => setAiDrawerOpen((open) => !open)}
        aiDrawerOpen={aiDrawerOpen}
        statusMessage={statusMessage}
      />

      <main className="flex min-h-0 flex-1 overflow-hidden">
        <PromptWorkbench
          recipe={workspace.recipe}
          onUpdateRecipe={handleUpdateRecipe}
          onApplyAspectPreset={handleApplyAspectPreset}
          onRandomizeSeed={handleRandomizeSeed}
          onRenderLocalPreview={handleRenderLocalPreview}
          maskStrokeCount={maskStrokeCount}
        />

        {workspace.viewMode === 'linear' ? (
          <UnifiedCanvasViewport
            canvasRef={canvasRef}
            snapshot={workspace.canvas}
            tool={workspace.tool}
            brush={workspace.brush}
            onToolChange={handleToolChange}
            onBrushChange={handleBrushChange}
            onCommitStroke={handleCommitStroke}
            onCommitBoundingBox={handleCommitBoundingBox}
            onClearMask={handleClearMask}
            onToggleMaskInvert={handleToggleMaskInvert}
            onDropImageFile={handleImportImageFile}
            onColorPicked={handleColorPicked}
          />
        ) : (
          <NodeWorkflowView
            recipe={workspace.recipe}
            bbox={workspace.canvas.bbox}
            layerCount={workspace.canvas.layers.length}
            maskStrokeCount={maskStrokeCount}
            maskInverted={workspace.canvas.maskInverted}
            onUpdateRecipe={handleUpdateRecipe}
            onExecuteLocalWorkflow={handleRenderLocalPreview}
          />
        )}

        <LayersGalleryDock
          canvas={workspace.canvas}
          gallery={workspace.gallery}
          activeGalleryId={workspace.activeGalleryId}
          onSelectLayer={handleSelectLayer}
          onAddLayer={handleAddLayer}
          onRemoveLayer={handleRemoveLayer}
          onReorderLayer={handleReorderLayer}
          onUpdateLayer={handleUpdateLayer}
          onSelectGalleryAsset={handleSelectGalleryAsset}
          onSaveSnapshotToGallery={handleSaveSnapshotToGallery}
          onToggleStar={handleToggleStar}
          onDeleteGalleryAsset={handleDeleteGalleryAsset}
        />
      </main>

      <AiStudioDrawer
        isOpen={aiDrawerOpen}
        currentRecipe={workspace.recipe}
        canvasSnapshot={workspace.canvas}
        canvasRevision={workspace.canvasRevision}
        onClose={() => setAiDrawerOpen(false)}
        onApplyDirectedRecipe={handleApplyDirectedRecipe}
        onApplyRuntimeImage={handleApplyRuntimeImage}
      />
    </div>
  );
}
