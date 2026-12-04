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

Remaining #72 acceptance: WebP/JPEG pixel decode, real artist sheets, GUI review, texture/GPU integration, export parity and browser verification. No claim of completion for those items.
