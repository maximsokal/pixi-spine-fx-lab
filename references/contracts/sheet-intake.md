# FX-SHEET-ASSET-01 slice A — source-art sheet intake and provenance (v1 candidate)

Scope: source-art sheet intake and provenance for [#72](https://github.com/maximsokal/pixi-spine-fx-lab/issues/72), implemented as a standalone shared CPU module. It does not modify existing effects, editors, exporters or the existing spritesheet core/PNG adapter/palette modules, and has no GUI integration in this slice.

## API

`assets/template/src/sheet-core.js` exposes CommonJS and browser global `FxSheet`:

```js
const file = FxSheet.parseSheetFile(encodedBytes);      // {format,width,height,hasAlpha,colorSpace,fileSize,...}
const png  = await FxSheet.decodePng(encodedBytes);      // {width,height,pixels} bounded RGBA8 PNG decode
const grid = FxSheet.detectGrid({width,height,alpha});   // {columns,rows,confidence}
const cell = FxSheet.detectCellBounds({width,height,alpha}); // + columnBounds/rowBounds/uneven
const mode = FxSheet.detectAlphaMode({width,height,pixels}); // {mode,confidence}
const meta = FxSheet.parseSheetMetadata({width,height,columns,rows,...,grid});
const cells = FxSheet.validateSourceCells(sourceCells,{width,height,frameWidth,frameHeight});
const manifest = FxSheet.buildManifest({assetId,clipId,rights,width,height,sourceCells,gridColumns,alphaMode,fps,loop,sourceBytes});
const digest = FxSheet.sha256Hex(encodedBytes);
```

`LIMITS` bounds dimensions (4096), source pixels (16,777,216), frames (3600), FPS (120) and encoded bytes (80 MiB), matching the existing spritesheet family.

## Rules

- File intake accepts PNG, WebP and JPEG. JPEG is only valid for a single opaque frame (it has no alpha channel). PNG parses the IHDR colour type/bit depth, `tRNS` alpha, `sRGB`/`iCCP`/`gAMA` colour-space markers and rejects APNG, bad CRCs, unknown critical chunks and truncation. WebP parses RIFF/VP8X/VP8/VP8L/ALPH and rejects animated WebP and container-size mismatch. JPEG requires SOI/frame header/EOI. No network, URL or filesystem input.
- `decodePng` is a bounded, non-interlaced 8-bit decoder for colour types 0/2/3/4/6 with palette and `tRNS`. It is not general PNG conformance validation and never applies colour management. WebP/JPEG pixel decoding is not implemented; grid detection for those formats needs a caller-supplied alpha plane.
- `detectGrid` uses foreground projections of the alpha plane. Empty gutters define candidate bands. Confidence is low (0.2) for a single band with no gutter evidence, capped at 0.9, and penalised when band widths are uneven or do not divide the image. It never claims certainty. `detectCellBounds` additionally exposes the uneven band rectangles.
- `detectAlphaMode` is a heuristic over translucent pixels: any RGB channel greater than alpha proves straight alpha; otherwise premultiplied is suggested with confidence based on how many channels saturate at alpha. Fully opaque input is `opaque`; fully transparent input has zero confidence.
- `parseSheetMetadata` validates explicit `columns/rows/frameCount/frameWidth/frameHeight/fps/loop` as typed positive integers / booleans. Manual values always win; missing fields are filled from `detectGrid`/`detectCellBounds` evidence and then from documented defaults (`1x1`, 30 FPS, loop only for animation), each recorded as a warning (`GRID_DEFAULTED`, `FPS_DEFAULTED`, `LOOP_DEFAULTED`, `TRAILING_MARGIN`, `UNUSED_TRAILING_CELLS`, `STILL_LOOP_IGNORED`, `GRID_HEURISTIC_LOW_CONFIDENCE`). A one-frame result is `kind: 'still'`; multiple frames are `animation`.
- `validateSourceCells` rejects overlaps, cell origins outside the image, and cells larger than the normalized frame. A cell that crosses the image edge is preserved exactly as declared and reported as `NEEDS_SOURCE`; it is never clipped or silently padded. A fully transparent remainder is not inferred.
- `buildManifest` emits a frozen, versioned manifest with exactly the issue fields: `assetId, sourceFileDigest, rights, width, height, sourceCells, normalizedFrameWidth, normalizedFrameHeight, frameCount, gridColumns, alphaMode, fps, frameDuration, clipId, loop, warnings[]`, plus `schemaVersion: 1` and optional `direction/tags/anchorMode`. `sourceFileDigest` is SHA-256 of the raw encoded bytes (pure-JS implementation); when only a declared digest is supplied the manifest records `DIGEST_DECLARED_NOT_REHASHED`. `frameDuration` is seconds per frame (`1/fps`). Rights is metadata only, not a license grant.

## Verification

Fixtures are synthesized locally by `scripts/sheet_fixtures.py` (Pillow 13, no network) into `scripts/fixtures/sheet-intake/`: RGBA 2x2 and 3-frame strip sheets, opaque RGB, indexed+tRNS, gray+alpha, straight and premultiplied alpha, lossless WebP and opaque JPEG. `node --test scripts/test_sheet_core.cjs` covers 19 cases: header intake, colour-space markers, corruption/truncation, PNG RGBA decode, clean/uneven/packed grid detection, alpha-mode classification, explicit and manual-over-heuristic metadata, still validation, source-cell rejection and `NEEDS_SOURCE`, digest stability against `node:crypto`, manifest field exactness/immutability and warning propagation. `npm run arch:deps` reports no dependency violations.

## Slice D — non-destructive palette variants (`sheet-recolor.js`)

Scope: optional texture-variant preview for [#72](https://github.com/maximsokal/pixi-spine-fx-lab/issues/72), implemented as a standalone shared CPU module. It does not modify existing effects, editors, exporters or the slice A/B/C modules, and has no GUI integration in this slice. It never mutates source pixels and never rewrites an alpha byte.

### API

`assets/template/src/sheet-recolor.js` exposes CommonJS and browser global `FxSheetRecolor`:

```js
const recipe  = FxSheetRecolor.defineRecolor({ variantId, source, rules });
const palette = FxSheetRecolor.analyzePalette(frames, { includeTranslucent });
const out     = FxSheetRecolor.applyRecolor(frames, recipe, { recolorTransparent });
const text    = FxSheetRecolor.serializeRecipe(recipe);
const again   = FxSheetRecolor.parseRecipe(text);
```

`frames` are `{width,height,pixels,colorProfile?}` RGBA8 entries. `source` is `{assetId,clipId,sourceFileDigest,rights}` (the manifest provenance subset). `rules` are exact `{from:[r,g,b],to:[r,g,b]}` pairs. `LIMITS` bounds dimensions (4096), pixels (16,777,216), frames (3600), rules (4096), distinct sampled palette keys (262,144) and recipe text (1 MiB).

### Rules

- A rule key is exactly three 8-bit RGB channels. Alpha is deliberately not part of the key: every output pixel keeps its source alpha byte, so opaque and translucent pixels of one RGB always receive the same target. A rule that maps a color to itself is rejected, as is a duplicate source color. Rules are canonicalized by packed source color, so authoring order never changes the recipe or the `changedByRule` indexes.
- `applyRecolor` copies all four bytes first and only replaces RGB on an exact table hit. Rules are matched against the source color only and never cascade (`A→B` does not then apply `B→C`). Unknown colors, including near matches one channel away and neutrals that were not listed, are untouched. There is no hue rotation, HSL approximation, chroma keying or automatic palette clustering: exact match only. The module is representation-agnostic: it matches stored RGB bytes and never converts between straight and premultiplied alpha, so palette swatches from PMA input are PMA colors.
- Fully transparent pixels (`alpha === 0`) keep all four bytes by default, so hidden RGB cannot leak into later filtering as a halo. `recolorTransparent: true` explicitly remaps their RGB while still preserving `alpha === 0`.
- Output frames are fresh buffers; `sources` aliases the caller's frame entries and `source` is the recipe's provenance object itself. The input pixels are never rewritten. `stats` counts opaque/translucent/transparent/matched/changed pixels across the sheet; each frame reports `matchedPixels`, `changedPixels` and `changedByRule`. A recipe that matches nothing emits `NO_MATCHING_COLORS`.
- `analyzePalette` samples fully opaque pixels by default; translucent pixels are counted but not bucketed unless `includeTranslucent` is set. Entries are `{rgb,count,opaqueCount,translucentCount}` ordered by count then packed RGB. More than `LIMITS.colors` distinct keys keeps the first 4096 and emits `PALETTE_TRUNCATED`; more than `LIMITS.paletteKeys` distinct sampled colors is a typed error instead of unbounded memory.
- `serializeRecipe`/`parseRecipe` are a canonical JSON round-trip of `schemaVersion,variantId,source,rules`; IDs, rights and the declared source digest survive unchanged. The digest is provenance metadata and is not rehashed here (no raw encoded bytes are present). Recipes are immutable, so undo is keeping the previous recipe and redo is re-applying a stored one; no state is hidden in the module.
- Memory tradeoff matches normalization: frames are new buffers while `sources` aliases the input, so a full sheet is roughly doubled in the result. Drop `sources` when only variant frames are needed.
- All failures are typed `Error('FX-SHEET-RECOLOR: ...')`: malformed frames, colors, rules, provenance, recipes, JSON and options are rejected before any output is returned.

### Verification (slice D)

`node --test scripts/test_sheet_recolor.cjs` covers 13 cases: rule canonicalization/freezing, exact remap with alpha copied at 0/128/255, unknown and near-match colors untouched, the full 0..255 alpha sweep, near-transparent and neutral halo safety, determinism/no source mutation/provenance aliasing, per-rule change counters, opaque-only palette sampling and tie ordering, palette truncation at 4096 entries, canonical JSON provenance round-trip, typed rule/provenance errors, typed frame/recipe/option errors, `NO_MATCHING_COLORS`, and color-profile passthrough.

## Slice E — deterministic 2.5D turntable view (`sheet-turntable.js`)

Scope: optional multi-view inspection for [#72](https://github.com/maximsokal/pixi-spine-fx-lab/issues/72), implemented as a standalone shared CPU module. It synthesizes a view of a flat sheet at a yaw/pitch angle; it is not temporal animation, not a Spine orbit camera, not a reconstructed 3D asset and has no GUI integration in this slice. No view is ever added to the 60 FPS FX timeline.

### API

`assets/template/src/sheet-turntable.js` exposes CommonJS and browser global `FxSheetTurntable`:

```js
const plan = FxSheetTurntable.planTurntable({ width, height, yaw, pitch, distance, padding });
const view = FxSheetTurntable.renderTurntable(plan, frame, { premultiplied });
// plan: {bounds, frameWidth, frameHeight, quad, homography[9], inverse[9], fov, ...}
// view: {width, height, pixels, sampledPixels, emptyPixels, coverage, alphaMode}
```

`frame` is `{width,height,pixels,colorProfile?}` and must match the plan's source dimensions. `LIMITS` bounds dimensions (4096), pixels (16,777,216), angles (±75°), camera distance (100,000) and padding (1024).

### Rules

- `yaw` and `pitch` are degrees, default 0, bounded to ±75; `distance` defaults to `4 * max(width,height)`; `padding` expands the output. The sheet is the plane `z = 0` centred at the origin, rotated by yaw about Y then pitch about X, and projected by a pinhole camera on +Z with focal length equal to the camera distance. Zero rotation is therefore exactly the identity, including odd dimensions, and `fov` is reported for information as `2*atan(max(w,h)/2/distance)`.
- Positive yaw turns the right edge away from the viewer; positive pitch turns the top edge away. Corners are continuous sheet coordinates `(0,0),(w,0),(w,h),(0,h)`; the projected quad determines an output canvas whose continuous origin may be fractional (keeps half-pixel alignment exact) while `frameWidth/frameHeight` are integers. The plan stores the homography, its inverse, the quad in output coordinates and the bounds.
- `renderTurntable` inverse-maps every output pixel centre through the homography and samples the source with the same alpha-weighted bilinear kernel as slice B. Straight sampling weights RGB by coverage alpha and unpremultiplies; `premultiplied: true` samples the declared representation directly without converting bytes. Out-of-quad and fully transparent samples stay transparent. `coverage` is the sampled fraction of the canvas.
- Fully transparent source pixels produce no sample, so hidden RGB under `alpha === 0` is not preserved by the warp (documented limitation; the sheet's encoded source remains the authority).
- Pure math only: `Math.sin`/`Math.cos` of the authored angles, integer loops, no wall clock, randomness, GPU or accumulated state. The same runtime returns the same plan and the same bytes for the same inputs and call order.
- Typed `Error('FX-SHEET-TURNTABLE: ...')` for invalid dimensions/angles/distance/padding, a plane that crosses the camera, output bounds beyond the limits, frame dimension or byte mismatches, and unexpected fields or options.

### Verification (slice E)

`node --test scripts/test_sheet_turntable.cjs` covers 9 cases: exact identity at zero rotation for even/odd/1x1 sizes (homography, quad, bytes, coverage), yaw edge foreshortening and determinism, pitch perspective, yaw-sign symmetry, plan/render determinism with frozen values and no source mutation, transparent-input coverage and alpha bookkeeping, premultiplied declaration without conversion, padding placement, and typed geometry/frame/option errors including plane-through-camera and bounds overflow.

Remaining #72 acceptance: WebP/JPEG pixel decode, real artist sheets, GUI review, texture/GPU integration, export parity, browser verification, palette-variant UI/undo review, authored multi-view turntable metadata and brush-preview integration. No claim of completion for those items.
