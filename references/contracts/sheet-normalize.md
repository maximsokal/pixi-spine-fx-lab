# FX-SHEET-ASSET-01 slice B — normalization and alpha-safe handling (v1 candidate)

Scope: normalization planning and application for [#72](https://github.com/maximsokal/pixi-spine-fx-lab/issues/72), implemented as a standalone shared CPU module. It does not modify existing effects, editors, exporters or the slice A/C modules, and has no GUI integration in this slice.

## API

`assets/template/src/sheet-normalize.js` exposes CommonJS and browser global `FxSheetNormalize`:

```js
const plan = FxSheetNormalize.planNormalization({ cells, mode, frameWidth, frameHeight, anchor, frameAnchor, padding, maxScale });
const out  = FxSheetNormalize.applyNormalization(plan, cellPixelData, { premultiplied });
```

`cells` are cell-local RGBA8 frames: `{ width, height, pixels?, colorProfile? }`. `cellPixelData` is the same shape and must match the plan's cell dimensions. `LIMITS` bounds dimensions (4096), pixels (16,777,216), frames (3600) and scale (64), matching the spritesheet family.

## Rules

- `mode` defaults to `fixed-cell`. The canonical frame is the explicit `frameWidth/frameHeight` or the largest source cell. Every cell is copied byte-for-byte at the canonical origin (plus padding) with scale 1: content is never re-centered, even when a cell is smaller than the frame. A frame smaller than a source cell is rejected.
- `content-anchor` is an explicit opt-in. Per-cell content bounds come from non-transparent (`alpha > 0`) pixels; their union drives one sheet-wide scale `min(maxScale, frameWidth/unionWidth, frameHeight/unionHeight)`. `maxScale` defaults to 1, so content is never upscaled unless asked. The stable anchor defaults to the union center mapped to the frame center; `anchor` (source space) and `frameAnchor` (frame space) may be supplied, and an anchor that would place union content outside the canonical frame is rejected. Every cell shares the same scale: there is no per-frame fit.
- `applyNormalization` returns fresh normalized `frames` and the caller's `sources` entries unchanged (same objects, same pixel buffers). At scale 1 content is an exact integer translation; at any other scale resampling is bilinear and alpha-weighted. Straight-alpha RGB is weighted by coverage alpha and unpremultiplied back, so colors are never darkened by transparent neighbors and hidden RGB of fully transparent pixels never bleeds in. `premultiplied: true` only declares that input bytes are already premultiplied so they are sampled directly; no conversion happens in either direction and output keeps the input representation (`alphaMode` reports it).
- Alpha safety: non-transparent pixels on a cell border produce one frozen `irreversible-loss` warning per cell with `edges` and `edgePixels` counts. `padding` (number or `{top,right,bottom,left}`) adds a transparent border around the canonical frame without rescaling or rewriting content; it cannot undo clipping that already happened upstream, so the warning remains.
- `colorProfile` metadata is passed through by reference, untouched: no color management, no profile rewrite.
- `chromaKey` is rejected by both functions with an explicit error. Color removal is out of scope for FX sheets, where a green flame or green object is legitimate content.
- Memory tradeoff: frames are new RGBA buffers while `sources` aliases the input, so the result keeps both representations alive (roughly a full sheet is doubled). Drop `sources` when only normalized frames are needed. Source bytes are never rewritten.

## Verification

`node --test scripts/test_sheet_normalize.cjs` covers 10 cases on inline synthetic RGBA fixtures: fixed-cell byte identity and no re-centering, one uniform content-anchor scale across cells (never per-frame), exact translation at scale 1, clipped-edge warnings, transparent padding without rescaling, premultiplied bytes untouched with and without the flag, chroma rejection with green content preserved, color-profile passthrough, determinism/immutability and invalid-input rejection. `npm run arch:deps` reports no dependency violations.

Remaining #72 acceptance: real artist sheets, GUI review, texture/GPU integration, export parity and browser verification. No claim of completion for those items.
