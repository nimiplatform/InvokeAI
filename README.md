> **Independent Nimi adaptation** of [invoke-ai/InvokeAI](https://github.com/invoke-ai/InvokeAI)
>
> Nimi maintains this unofficial fork. No upstream endorsement is implied. [Report issues with this version to Nimi](https://github.com/nimiplatform/nimi/issues).
>
> Upstream maintainers are welcome to take over the integration. We honor requests to remove it even when the license allows continued use. [Adaptation policy](https://github.com/nimiplatform/nimi/blob/main/OPEN_SOURCE_ADAPTATIONS.md) · [ecosystem@nimi.ai](mailto:ecosystem@nimi.ai)

# InvokeAI (Nimi Adaptation)

Local-first **InvokeAI** Unified Canvas, Inpaint Mask, and Node-Workflow creative studio adapted for **Nimi** (`managed-web` + `web`, dev port `4494`), preserving the upstream Apache-2.0 license (`LICENSE`, `NOTICE`) and InvokeAI visual identity.

- Upstream repository: https://github.com/invoke-ai/InvokeAI
- Upstream baseline commit: `f0db71b` (`fix(minimax-h3): run full int8 transformers, whose AdaLN is stored int8 (#10594)`)
- License: Apache-2.0 (see `LICENSE` and `NOTICE`)

## Development Commands

```bash
pnpm install
pnpm exec nimi-app sync
pnpm exec tsc --noEmit
pnpm test
pnpm run build
pnpm run build:web
pnpm exec nimi-app check --json
pnpm exec nimi-app pack --target desktop-universal --json
```
