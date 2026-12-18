import { describe, expect, it } from 'vitest';
import {
  addCanvasLayer,
  appendStrokeToLayer,
  applyAspectPresetToBbox,
  clearMaskLayers,
  commitCanvasChange,
  countMaskStrokes,
  createDefaultCanvasSnapshot,
  createEmptyHistory,
  importImageToCanvas,
  moveBoundingBox,
  redoCanvasChange,
  removeCanvasLayer,
  reorderCanvasLayer,
  resolveStrokeTargetLayerId,
  undoCanvasChange,
  updateCanvasLayer,
} from '@/core/canvas';
import {
  addGalleryAsset,
  createGalleryAssetFromRecipe,
  createInitialWorkspaceState,
  createStarterGalleryAssets,
  exportRecipeJson,
  exportVaultJson,
  filterGalleryAssets,
  importRecipeOrVaultJson,
  loadWorkspaceState,
  removeGalleryAsset,
  saveWorkspaceState,
  toggleGalleryAssetStar,
} from '@/core/gallery';
import { CANVAS_STAGE_HEIGHT, CANVAS_STAGE_WIDTH } from '@/core/types';

describe('InvokeAI Unified Canvas — layers, bbox, mask & undo/redo', () => {
  it('initializes 4 canonical layers and supports layer CRUD, reordering, opacity & blend modes', () => {
    const starter = createStarterGalleryAssets()[0]!;
    let snap = createDefaultCanvasSnapshot(starter);

    expect(snap.layers.map((l) => l.kind)).toEqual(['base', 'paint', 'mask', 'control']);
    expect(snap.layers.map((l) => l.name)).toEqual([
      'Base Image',
      'Paint Layer',
      'Inpaint Mask Overlay',
      'Control Reference',
    ]);

    // Add a new paint layer
    snap = addCanvasLayer(snap, 'paint', 'Highlight Paint');
    expect(snap.layers).toHaveLength(5);
    const addedId = snap.activeLayerId;
    expect(snap.layers.find((l) => l.id === addedId)?.name).toBe('Highlight Paint');

    // Update opacity, visibility, and blend mode
    snap = updateCanvasLayer(snap, addedId, {
      opacity: 0.65,
      blendMode: 'overlay',
      visible: false,
    });
    const updated = snap.layers.find((l) => l.id === addedId)!;
    expect(updated.opacity).toBe(0.65);
    expect(updated.blendMode).toBe('overlay');
    expect(updated.visible).toBe(false);

    // Reorder down by one step
    const beforeIdx = snap.layers.findIndex((l) => l.id === addedId);
    snap = reorderCanvasLayer(snap, addedId, 'down');
    expect(snap.layers.findIndex((l) => l.id === addedId)).toBe(beforeIdx - 1);

    // Base layer cannot be removed, non-base layer can
    const baseId = snap.layers.find((l) => l.kind === 'base')!.id;
    expect(removeCanvasLayer(snap, baseId).layers).toHaveLength(5);
    snap = removeCanvasLayer(snap, addedId);
    expect(snap.layers).toHaveLength(4);
  });

  it('tracks undo/redo history and clears redo stack on new mutation', () => {
    const starter = createStarterGalleryAssets()[0]!;
    let canvas = createDefaultCanvasSnapshot(starter);
    let history = createEmptyHistory();

    const step1 = commitCanvasChange(
      canvas,
      history,
      addCanvasLayer(canvas, 'paint', 'Sketch'),
    );
    canvas = step1.canvas;
    history = step1.history;
    expect(canvas.layers).toHaveLength(5);
    expect(history.past).toHaveLength(1);

    const step2 = commitCanvasChange(
      canvas,
      history,
      moveBoundingBoxTo(canvas, 40, -30),
    );
    canvas = step2.canvas;
    history = step2.history;
    expect(history.past).toHaveLength(2);

    // Undo once -> back to 5 layers with original bbox
    const undone1 = undoCanvasChange(canvas, history);
    canvas = undone1.canvas;
    history = undone1.history;
    expect(canvas.layers).toHaveLength(5);
    expect(history.future).toHaveLength(1);

    // Undo twice -> back to 4 layers
    const undone2 = undoCanvasChange(canvas, history);
    canvas = undone2.canvas;
    history = undone2.history;
    expect(canvas.layers).toHaveLength(4);
    expect(history.future).toHaveLength(2);

    // Redo once -> 5 layers restored
    const redone = redoCanvasChange(canvas, history);
    canvas = redone.canvas;
    history = redone.history;
    expect(canvas.layers).toHaveLength(5);
    expect(history.future).toHaveLength(1);

    // New mutation wipes redo future
    const branched = commitCanvasChange(
      canvas,
      history,
      updateCanvasLayer(canvas, canvas.activeLayerId, { opacity: 0.4 }),
    );
    expect(branched.history.future).toHaveLength(0);
  });

  it('clamps bounding box moves, applies resolution presets, and manages inpaint mask strokes', () => {
    const starter = createStarterGalleryAssets()[0]!;
    let snap = createDefaultCanvasSnapshot(starter);

    // Apply 768x512 preset
    const nextBbox = applyAspectPresetToBbox(snap.bbox, '768x512');
    expect(nextBbox.width).toBe(768);
    expect(nextBbox.height).toBe(512);

    // Clamp outside stage bounds
    const clampedTopLeft = moveBoundingBox(nextBbox, -5000, -5000);
    expect(clampedTopLeft.x).toBe(0);
    expect(clampedTopLeft.y).toBe(0);

    const clampedBottomRight = moveBoundingBox(nextBbox, 5000, 5000);
    expect(clampedBottomRight.x).toBe(CANVAS_STAGE_WIDTH - 768);
    expect(clampedBottomRight.y).toBe(CANVAS_STAGE_HEIGHT - 512);

    // Mask brush resolves to the mask layer even when Paint Layer is active
    const maskLayerId = resolveStrokeTargetLayerId(snap, 'mask');
    expect(maskLayerId).toBe('layer-mask');

    snap = appendStrokeToLayer(snap, maskLayerId!, {
      id: 'm1',
      mode: 'mask',
      color: '#f5a623',
      size: 28,
      opacity: 0.6,
      points: [
        { x: 200, y: 200 },
        { x: 260, y: 240 },
      ],
    });
    expect(countMaskStrokes(snap)).toBe(1);

    snap = clearMaskLayers({ ...snap, maskInverted: true });
    expect(countMaskStrokes(snap)).toBe(0);
    expect(snap.maskInverted).toBe(false);

    // Local image import onto Control Reference layer
    snap = importImageToCanvas(
      snap,
      'data:image/png;base64,iVBORw0KGgo=',
      'control',
      'depth-guide.png',
    );
    const controlLayer = snap.layers.find((l) => l.kind === 'control')!;
    expect(controlLayer.visible).toBe(true);
    expect(controlLayer.imageDataUrl).toBe('data:image/png;base64,iVBORw0KGgo=');
    expect(controlLayer.artworkTitle).toBe('depth-guide.png');
  });
});

function moveBoundingBoxTo(
  snap: ReturnType<typeof createDefaultCanvasSnapshot>,
  dx: number,
  dy: number,
) {
  return {
    ...snap,
    bbox: moveBoundingBox(snap.bbox, dx, dy),
  };
}

describe('InvokeAI Gallery Vault — starters, CRUD, JSON export/import & persistence', () => {
  it('preloads the 4 required procedural starter artworks with embedded recipes', () => {
    const starters = createStarterGalleryAssets();
    expect(starters).toHaveLength(4);
    expect(starters.map((s) => s.title)).toEqual([
      'Bioluminescent Terrarium',
      'Brutalist Rain Station',
      'Ceramic Tea Still Life',
      'Paper-Cut Alpine Map',
    ]);
    for (const item of starters) {
      expect(item.thumbnailDataUrl.startsWith('data:image/svg+xml')).toBe(true);
      expect(item.recipe.positivePrompt.length).toBeGreaterThan(20);
      expect(item.recipe.palette.length).toBeGreaterThanOrEqual(4);
    }
  });

  it('supports gallery CRUD, starring, filtering, and recipe/vault JSON round-trip', () => {
    const initial = createInitialWorkspaceState();
    const customAsset = createGalleryAssetFromRecipe({
      title: 'Kyoto Cedar Workshop',
      positivePrompt: 'Sunlit Kyoto woodworking studio with cedar shavings and brass hand planes',
      negativePrompt: 'blurry, neon',
      seed: 123456,
      seedLocked: true,
      cfgScale: 8.5,
      steps: 34,
      sampler: 'UniPC',
      width: 768,
      height: 512,
      palette: ['#1e1814', '#6b4423', '#d49a54', '#f5c77e'],
      styleTags: ['kyoto', 'woodworking', '35mm'],
      compositionNotes: 'Warm morning window beams across workbench.',
      source: 'local',
    });

    let gallery = addGalleryAsset(initial.gallery, customAsset);
    expect(gallery).toHaveLength(5);

    gallery = toggleGalleryAssetStar(gallery, customAsset.id);
    expect(filterGalleryAssets(gallery, { query: 'cedar', starredOnly: true })).toHaveLength(1);
    expect(filterGalleryAssets(gallery, { tag: 'woodworking' })).toHaveLength(1);

    // Export and re-import single recipe JSON
    const singleJson = exportRecipeJson(customAsset.recipe);
    const importedSingle = importRecipeOrVaultJson(singleJson);
    expect(importedSingle.ok).toBe(true);
    if (importedSingle.ok) {
      expect(importedSingle.activeRecipe.title).toBe('Kyoto Cedar Workshop');
      expect(importedSingle.activeRecipe.cfgScale).toBe(8.5);
      expect(importedSingle.importedAssets).toHaveLength(1);
    }

    // Export and re-import full vault JSON
    const vaultJson = exportVaultJson(gallery, customAsset.recipe);
    const importedVault = importRecipeOrVaultJson(vaultJson);
    expect(importedVault.ok).toBe(true);
    if (importedVault.ok) {
      expect(importedVault.importedAssets).toHaveLength(5);
    }

    // Reject invalid JSON fail-closed
    expect(importRecipeOrVaultJson('{not-json').ok).toBe(false);
    expect(importRecipeOrVaultJson(JSON.stringify({ title: 'Missing Prompt' })).ok).toBe(false);

    // Remove gallery asset
    gallery = removeGalleryAsset(gallery, customAsset.id);
    expect(gallery).toHaveLength(4);
  });

  it('persists and reloads workspace state cleanly through localStorage', () => {
    const store = new Map<string, string>();
    const fakeStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
    };

    const initial = createInitialWorkspaceState();
    const extra = createGalleryAssetFromRecipe({
      ...initial.recipe,
      title: 'Persisted Night Harbor',
    });
    const modified = {
      ...initial,
      gallery: addGalleryAsset(initial.gallery, extra),
      activeGalleryId: extra.id,
      viewMode: 'workflow' as const,
    };

    saveWorkspaceState(modified, fakeStorage);
    const reloaded = loadWorkspaceState(fakeStorage);
    expect(reloaded.gallery).toHaveLength(5);
    expect(reloaded.gallery[0]?.title).toBe('Persisted Night Harbor');
    expect(reloaded.viewMode).toBe('workflow');
  });
});
