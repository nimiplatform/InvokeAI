# InvokeAI — Unified Canvas & Node-Workflow Studio

InvokeAI is a local-first Unified Canvas, Inpaint Mask, and Node-Workflow creative studio. Paint across multi-layer raster and vector stacks, position the draggable generation bounding box, author prompt and sampler recipes, inspect the linear canvas or visual node pipeline, organize artworks with embedded generation recipes in the local Gallery Vault, and export PNG images or portable Recipe JSON files—with optional on-demand **AI Prompt & Image Studio** assistance through Nimi Runtime.

## First Steps

1. **Open and create immediately** — InvokeAI launches with four preloaded procedural starter artworks (*Bioluminescent Terrarium*, *Brutalist Rain Station*, *Ceramic Tea Still Life*, and *Paper-Cut Alpine Map*) and their full generation recipes. No account sign-in or server setup is required to paint, edit layers, switch to Node Workflow view, or export files.
2. **Compose on the Unified Multi-Layer Canvas** — Use the left canvas tool rail to drag the **Bounding Generation Box** (`512×512`, `768×512`, `512×768`, `1024×1024`), paint with the **Paint Brush**, mark regions with the **Inpaint Mask Brush** (with Clear and Invert controls), erase strokes with the **Eraser**, or sample live canvas pixels with the **Eyedropper**. Drag and drop local images directly onto the canvas to load them onto the **Base Image** or **Control Reference** layer.
3. **Manage Layers & Undo/Redo** — Add Paint or Control Reference layers, reorder layers, toggle visibility and lock states, adjust per-layer opacity and blend modes (`Normal`, `Multiply`, `Screen`, `Overlay`, `Soft Light`, `Difference`), and step freely through undo/redo history (`Ctrl+Z` / `Ctrl+Shift+Z`).
4. **Author Prompts & Inspect the Node Workflow** — Configure positive and negative prompts, seed lock/randomization, CFG scale (`1–20`), steps (`10–50`), and sampler (`Euler a`, `DPM++ 2M Karras`, `UniPC`) in the left workbench. Toggle **Node Workflow** in the top bar to inspect and edit the live `Prompt Compel → CLIP Conditioning → Inpaint & ControlNet → Denoise / Inpaint → VAE Decode & Save` pipeline.
5. **Save & Export** — Click **Invoke Canvas Preview** or **Snapshot** to save entries into the Gallery Vault, **Export PNG** for a clean composited raster image, or **Recipe JSON / Import JSON** to back up and transfer recipes across devices.

## Optional AI Prompt & Image Studio (Nimi Runtime)

Click **AI Studio** in the top toolbar to open the on-demand **AI Prompt & Image Studio** drawer backed by your connected Nimi PC:

- **AI Prompt & Composition Director (`prompt_architect` — `text.generate`, required slot)**: Enter a short creative idea (or click **Sample Idea** for a sunlit Kyoto woodworking studio brief) and click **Direct Prompt & Style Recipe**. Review the generated title, positive/negative prompts, style tags, sampler parameters, color palette, and composition notes, then click **Apply Recipe & Add to Gallery** to load it onto the Unified Canvas and save it to your Gallery Vault.
- **Optional Runtime Image Canvas & Mask Inpainting (`image_canvas` — `image.generate`, optional slot)**: When you bind an image model in Nimi Center, click **Generate via Runtime Image Slot** for text-to-image synthesis, or paint an inpaint mask on the Unified Canvas and click **Inpaint Masked Region via Runtime** to upload pixel-aligned `source` and binary `mask` PNGs (white = edit, black = preserve) via Nimi Runtime artifact custody, composite the returned image back onto your canvas with full Undo/Redo support, and save it to your Gallery.

If Nimi is disconnected or a model slot is not yet configured, invoking either AI action opens Nimi Center for setup while keeping all local layers, masks, prompts, and gallery assets intact.

## Cross-App Gallery Integration

When connected to Nimi Runtime, InvokeAI passively registers `io.github.nimiplatform.invokeai.gallery.v1` exposing `gallery.list_assets` (list local artworks and recipes with query/tag/star filtering) and `gallery.create_recipe` (create and persist a new structured recipe entry in the local Gallery Vault) for approved Nimi Apps.

## Data & Privacy

- Canvas layers, strokes, inpaint masks, active recipes, and Gallery Vault entries are stored locally in your browser's `localStorage` on this device.
- No telemetry, remote image tracking, or publisher-operated external network requests are performed.
- Only creative briefs or prompts you explicitly submit inside **AI Prompt & Image Studio** are sent to your configured Nimi Runtime model slots.
- Export portable **PNG** images and **Recipe JSON** vaults at any time.

## Limitations

- This standalone local-first Nimi edition implements a browser HTML5 Canvas multi-layer studio and procedural local preview renderer rather than bundling upstream Python/PyTorch/Diffusers weights; neural image synthesis runs only when you connect and bind a model to the optional `image_canvas` slot in Nimi Runtime.
- Local browser `localStorage` has finite per-origin quota; export large vaults with **Recipe JSON** or **Export PNG** for long-term archival.

## Help & Upstream Project

- [Nimi fork](https://github.com/nimiplatform/InvokeAI) · [Report an issue](https://github.com/nimiplatform/nimi/issues)
- Upstream InvokeAI project (Apache-2.0 license): https://github.com/invoke-ai/InvokeAI
- Upstream InvokeAI documentation: https://invoke-ai.github.io/InvokeAI/
