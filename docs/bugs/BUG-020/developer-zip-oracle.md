# Developer ZIP check (`scripts/test_emitter_developer_zip.cjs`): methodology v2 and separate findings

No production code was changed. Only test scripts and documentation.

## What was wrong in v1

| v1 weakness | v2 |
|---|---|
| Canvas "not empty" = PNG size `> 1200` bytes | Pixel oracle: exported canvas == editor canvas for the same edited state at the **same app time**, plus two negative controls |
| Backend of the exported app never read; Pixi silently falls back from WebGPU to WebGL | Reads `app.renderer.type` printed by the example (1 WebGL, 2 WebGPU), records every `getContext` call, probes which context the canvas really owns (`getContext('webgpu'/'webgl2')` on a canvas that owns the other type returns `null`), records the WebGPU adapter (hardware: NVIDIA, `isFallbackAdapter` false), fails on fallback/unsupported warnings and on Chromium's software-WebGL notice on hardware |
| Only `preset.emitters` compared | Whole `public/preset.json` deep-equals the editor's own `buildPackage(target).preset` (effectId, renderer preference, settings, timing, asset, compatibility, source, warning …); root `preset.json` == `public/preset.json`; `settings` == the edited `getSettings()` |
| Source-editor `errs` array collected but never asserted | Asserted empty after the ZIP click **and** after the oracle re-renders; external requests asserted empty; editor's own actual backend asserted (no silent fallback there either) |

## Pixel oracle

1. **Deterministic time.** The built app is driven by the Playwright fake clock (16 ms per `requestAnimationFrame`). A wrapper records every rAF timestamp, so the app's own time is recovered exactly (`last timestamp − ticker start`, no tick may be clamped by Pixi's 100 ms cap). The editor is then seeked to that exact time.
2. **Convention-free images.** Both sides are *screenshots through the browser compositor over the same opaque backdrop*: the exported canvas, and the editor's own preview canvas with overlays hidden and aligned to a whole pixel. `extractBytes()` was deliberately not used: its alpha convention differs per editor and backend (premultiplied for rawExtract editors on WebGL, straight on WebGPU), which first produced thousands of false differences.
3. **Reference renderer.** The editor's WebGL 2 canvas is created with `antialias:true`, the generated Developer example is not (Pixi default). Comparing them directly differs on edge pixels (finding F-1). The reference therefore is the editor's own WebGL 1 mode (antialias off) for the WebGL export, and WebGPU for the WebGPU export.
4. **Tolerance, from measurements, not guesses.** A pixel differs only if a channel is off by more than 16/255 (measured max channel delta between the two renderers on software WebGL: 0–13 over all nine editors). Allowed number of differing pixels: **software 0 (bit exact), hardware WebGL 16, hardware WebGPU adaptive**: at most 35 % of the distance to the nearest wrong state (capped at 1024 px), minimum 16; WebGPU on hardware is launched up to 3 times and must match at least once. Measured WebGPU hardware noise: 0–161 px in passing runs, up to ~680 px (rain) / ~1040 px (bubbles) in noisy launches; the exported app differs from itself between two launches by up to 90 px.
5. **Negative controls** at the same time: editor render of the **unedited** preset and of the edited preset with **no emitters**. The exported canvas must differ from each by more than `max(50, 2 × residual)` pixels, so the oracle cannot pass vacuously.
6. **Sensitivity self-check** (`--mutate=preset|pixels`, run must fail): tampering `public/preset.json` is caught by the preset comparison; tampering it after that comparison (emitter x + 60) is caught only by the pixel oracle:
   rain/software 3935 px; embers/hardware WebGPU 364 px vs allowed 63; wind/hardware WebGPU 519 px vs allowed 91.

## Results (HEAD 4ba4052 + test changes, no production change)

| Run | Result | Evidence |
|---|---|---|
| Software WebGL, 9 editors | **9/9 PASS**, 0 differing pixels each, renderer type 1 | `evidence/dev-zip-v2/software-webgl-9.log` |
| NVIDIA Blackwell hardware, 9 editors × WebGL + WebGPU = **18** | **18/18 PASS in three consecutive runs**; WebGL 0 px, WebGPU renderer type 2 | `evidence/dev-zip-v2/hardware-all18-run{1,2,3}.log`, `…run3.results.json` |
| Sensitivity self-check | 4/4 mutations detected | `evidence/dev-zip-v2/F-mutation-*.log` |

**Scope of the claim.** The adaptive budget and "one successful launch out of up to three" confirm acceptable visual parity within this oracle; they do not guarantee that every individual hardware WebGPU launch matches. All attempts, including the unsuccessful ones, are kept in `evidence/dev-zip-v2/attempt-history/` (see its README).

Honest history: before the adaptive WebGPU budget and the "launch up to 3 times" rule, the same hardware run passed 17/18 or 16/18 with a different WebGPU editor failing each time (rain 582 px, embers control margin, bubbles 1039 px) —
`evidence/dev-zip-v2/hardware-all18-flaky-before-adaptive-budget.log`. That is hardware WebGPU rasterisation noise, not a state difference (a wrong state differs by thousands of pixels). The final budget is a statement about this machine's GPU noise; a different GPU may need a larger cap.
WebGPU is only run by default on real hardware (see F-2).

## Findings recorded separately (not fixed)

Registered as: F-1 = [BUG-022](../BUG-022.md), F-2 = [BUG-023](../BUG-023.md), F-3 = [BUG-021](../BUG-021.md), F-4 = [RESEARCH-001](../RESEARCH-001.md) (research only, not a confirmed defect), F-5 is documented here and in `evidence/dev-zip-v2/attempt-history/README.md`.

* **F-1 — Developer example vs editor antialiasing (WebGL).** All editors create the WebGL 2 canvas with `antialias:true` (`*-editor.js`, `antialias:which==='webgl2'`); the generated `example.js` calls `app.init` without `antialias`. Same preset, same time: edge pixels differ (2000–8000 px on rain/steam/smoke at tolerance 2, max delta ≤ 13 on smooth areas but large on streak edges). Probably acceptable for a demo, but the Developer ZIP does not reproduce the editor look pixel for pixel on WebGL. Needs a maintainer decision.
* **F-2 — Software WebGPU editor page error.** With `--enable-unsafe-webgpu` + swiftshader Vulkan, every editor raises `[BindGroup] the resource bound as 'textureSource17' was destroyed while a shader still uses it` right after load/backend switch, without any user action. Also reproduced on the a5c11be HTML (Embers, Rainfall, Smoke) — pre-existing, not caused by BUG-020, absent on NVIDIA hardware. The new `errs` assertion is what exposed it.
* **F-3 — Heat Haze playhead marker covers `c1`** — see [haze-c1-drag-analysis.md](haze-c1-drag-analysis.md) (usability observation, BUG-021 not registered).
* **F-4 — extractBytes alpha convention is inconsistent** across editors/backends (premultiplied vs straight, depends on `rawExtract`/`alwaysUnpremultiply` and backend). Embers' PNG export on WebGL stores premultiplied bytes as if straight. Not verified against the PNG-sequence tests; needs a separate look.
* **F-5 — Hardware WebGPU rendering is not run-to-run deterministic** at particle edges (see above); relevant for any future pixel-exact WebGPU test.

## How to run

```
VITE_ENV=<dir with node_modules: pixi.js 8.22.0, spine-pixi-v8 4.2.120, vite 7.1.12>
PLAYWRIGHT_MODULE=… BROWSER_EXECUTABLE=…
node scripts/test_emitter_developer_zip.cjs all                              # software, WebGL (9)
FX_GPU_MODE=hardware node scripts/test_emitter_developer_zip.cjs all       # hardware, WebGL + WebGPU (18)
node scripts/test_emitter_developer_zip.cjs rain --backends=webgl --mutate=pixels   # must FAIL
```
