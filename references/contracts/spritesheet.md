# FX-SHEET-ASSET-01 — decoded RGBA sheet intake (v1 candidate)

Scope: first independent CPU slice of [#72](https://github.com/maximsokal/pixi-spine-fx-lab/issues/72). This is not an enabled editor feature, image decoder, Spine rig reconstruction, GIF/video encoder, or replacement for existing procedural FX. The baseline Pixi 8.22.0 / Spine 4.2.120, protected files, UI, PNG bake and developer ZIP are unchanged. The module is opt-in and not embedded into the Burn template.

## Review and provenance

Reviewed current AGENTS.md, workflow, product contract, timeline/color modules, baseline manifest and exporter. Existing modules own 60 FPS time, colors and straight-alpha FX export. None owns decoded sprite-cell extraction. A pure CPU data module avoids duplicating GPU or transport logic and can be verified independently. Upstream Gorest revision [a6144b4](https://github.com/NO6KIKO/gorest-2d-animation-spritesheet-generator/tree/a6144b4538406c4d74cc9cb0ee57f09ae24abb9a), its MIT LICENSE, public/ASSET_LICENSE.md, scripts/normalize_spritesheet.py and src/domain/sprites/spriteUtils.ts were reviewed. Adopt explicit source cells and common frame dimensions as concepts only. Reject unconditional chroma removal, per-frame recentering, heuristic cropping and SVG data-URL assembly for this slice. No upstream source or artwork copied; no third-party assets or training.

## API

`assets/template/src/spritesheet-core.js` exposes CommonJS and browser global `FxSpritesheet`, with `LIMITS` and `create(input)`. Example:

```js
const sheet = FxSpritesheet.create({
  schemaVersion: 1, assetId: 'flame-art', clipId: 'loop',
  sourceFileDigest: verifiedOriginalEncodedFileSha256,
  rights: 'user-owned',
  width: 1024, height: 1024, pixels: decodedStraightRGBA,
  alphaMode: 'straight',
  layout: { mode: 'grid', columns: 4, rows: 4, frameCount: 16 },
  fps: 30, loop: true
});
const index = sheet.sampleFxFrame(10);
const rgba = sheet.frame(index);
```

The caller supplies a decoded Uint8Array or Uint8ClampedArray of exact width*height*4 bytes and retains the original encoded bytes. Digest is currently caller-declared, validated syntactically and explicitly tagged declared-not-rehashed. Rights is metadata only (user-owned, licensed, unknown), not a license grant. The next file-decoder stage must establish file provenance, image format and digest using actual bytes; unknown rights cannot be treated as permission to publish. No URLs, filesystem or network are accepted by this CPU module.

- Grid: exact integer division, row-major, explicit frameCount <= columns*rows. Unused trailing cells must contain no visible pixels.
- Explicit unequal rectangles: layout mode cells, cells [{x,y,width,height}], frameWidth, frameHeight. Preserve every cell pixel at its original cell-relative coordinate; transparent black padding on right/bottom only. No resizing, trimming, palette conversion or per-frame centering. Rectangles must be wholly within source and fit output dimensions.
- Reject overlap and any nonzero alpha outside declared cells. Transparent pixels inside cells retain all four bytes including hidden RGB. Zero-alpha RGB outside cells is not included in normalized frames; original encoded file is retained by caller. The module does not detect connected components spanning a boundary or reconstruct lost source pixels. Nonzero alpha on a source-cell edge yields SOURCE_EDGE_ALPHA warning (possible clipping, not proof of clipping); empty frame yields EMPTY_FRAME warning. The consumer must display these before accepting a potentially clipped source.
- Manifest snapshots IDs, source-cell positions, canonical dimensions, count, FPS, loop, warnings and source metadata. Frozen manifest and private copied RGBA; each frame() returns a fresh independent buffer. No decoded frames kept in a second full animation cache.
- Bounds: 4096 px per dimension, 16,777,216 source pixels (64 MiB RGBA), 3600 frames, 33,554,432 aggregate normalized pixels (128 MiB theoretical RGBA). Source copy and one-byte-per-source-pixel coverage map are bounded; output is materialized one frame at a time. Integer source FPS 1..120 only; fractional FPS and arbitrary noninteger transport sampling are deferred.
- sampleFxFrame uses integer authored 60 FPS frame index 0..1e9 and direction +/-1. step=floor(fxFrame*sourceFps/60); loops modulo frame count, nonloop holds the terminal frame; reverse mirrors the selected index. At 30 FPS frames 0,1 select source 0, frames 2,3 select source 1. At the exclusive loop seam it wraps. One-frame clips always select 0. No ticker, randomness or wall clock.

## Verification

Native isolated Node 22.16.0: `node --test scripts/test_spritesheet_core.cjs` 6/6 and node --check PASS. Exact local Git object hashes for module and test matched uploaded objects. Synthetic RGBA fixtures cover 4x4 grid, explicitly unequal cells, alpha 1/128, hidden RGB, padding, overlap, visible gutters, invalid grid, deterministic reverse/loop/hold and 10->30->10 seek, immutable ownership, one-frame still, sparse/invalid metadata and output budget. This is a new module, not a claimed RED reproduction of an existing editor. 

Native one-shot CPU stress run on synthetic 4096x4096 RGBA, grid 16x16, 256 frames of 256x256, one alpha-128 pixel per frame: import 346 ms, reading all frames 26 ms, checksum 32768, zero warnings, process RSS 107 MiB. Observations from one isolated VM run, not a performance guarantee or GPU benchmark. Input allocation excluded from measured import time; process RSS is final sample, not peak memory. 

Remaining issue acceptance: actual PNG/WebP decode and encoded-byte SHA256, irregular-grid discovery, source-edge review in an actual editor, stable asset selection and undo, palette variants, Spine anchoring, GPU parity, actual preview/bake/developer ZIP integration and visual tests. Full checkout/architecture/verify_project/browser NOT RUN because isolated git access fails DNS. No claim of completion of FX-SHEET-01..26 as end-to-end checks.


## Encoded PNG adapter (second CPU slice)

`assets/template/src/spritesheet-png.js` provides CommonJS and browser global `FxSpritesheetPng` (load the core first). It implements `await create({bytes,assetId,clipId,rights,layout,fps,loop})`. The caller supplies a Uint8Array of local encoded PNG bytes; no network, URL or filesystem input is accepted. The result has the same manifest/frame/sampleFxFrame API as the core plus originalBytes(), returning an independent copy of the retained original. Its manifest reports digestStatus=verified-encoded-bytes, format=png-rgba8 and colorInterpretation=raw-channel-values. SHA-256 is calculated by Web Crypto over a private snapshot of the actual encoded input.

This deliberately supports only static noninterlaced RGBA8 PNG (color type 6, no optional PLTE). It rejects other color types, 16-bit samples, interlacing, APNG, tRNS, unknown critical chunks and unsupported critical options rather than silently converting them. It verifies signature, first IHDR, bounds, chunk type, CRC, contiguous IDAT, terminal IEND and exact inflated length; maximum encoded size 80 MiB and 8192 chunks. Native DecompressionStream('deflate') reconstructs the zlib stream with an exact output-size limit, then all five PNG filters are reversed using the preceding reconstructed bytes. No Canvas/PMA round-trip, chroma key or alpha modification. Ancillary metadata is retained only through the original encoded file; its color profiles, physical units, EXIF and text are not interpreted or applied. This is a bounded subset decoder, not general PNG conformance validation. Browser availability of Web Crypto and DecompressionStream is required; neither browser path nor peak decompression memory was measured. Raw channels are not a claim of color-managed preview parity.

Reviewed [PNG Third Edition](https://www.w3.org/TR/png/) for chunk CRC, filter equations and RGBA representation and [DecompressionStream](https://developer.mozilla.org/en-US/docs/Web/API/DecompressionStream/DecompressionStream) for zlib input. No dependency added. Existing Shield export encoder remains separate; its canonical transparent output intentionally zeroes hidden RGB, whereas source sheet intake preserves it within cells.

Native Node 22.16.0: `node --test scripts/test_spritesheet_core.cjs scripts/test_spritesheet_png.cjs` 11/11 PASS, including an independently encoded zlib/CRC fixture with all filters, actual encoded 4x4 grid, source mutation isolation, raw source hash, CRC/size/chunk corruption, unsupported format and excessive inflated output. Independent Pillow-generated 64x64 RGBA image: raw SHA-256 from Pillow and imported frame both bb887a7af47036934cb20939613d666049fdb6842872f42a75bc74aa8c6a67f0. Node syntax check PASS. Exact local Git object hashes for both additional source/test files matched uploaded objects. No licensed demo art used. Real PNG RGBA8 import is now implemented at CPU level; WebP, indexed/RGB/16-bit/interlaced PNG, file picker, GUI review, GPU texture integration and export parity remain open. Full architecture and browser acceptance NOT RUN.


## Non-destructive palette variants (CPU slice D1)

Optional `assets/template/src/spritesheet-palette.js` (CommonJS or browser global FxSpritesheetPalette after FxSpritesheet). Independently implemented from RGB extrema/hue arithmetic. Reviewed pinned Gorest [spriteRecolor.ts](https://github.com/NO6KIKO/gorest-2d-animation-spritesheet-generator/blob/a6144b4538406c4d74cc9cb0ee57f09ae24abb9a/src/domain/sprites/spriteRecolor.ts), existing decoded sheet/PNG adapter, shared colors contract, product contract, package/build boundaries, AGENTS/workflow. Borrow concept only; no upstream code or art. Alternatives: global RGB tint (loses group selectivity), flattening to a target swatch (loses shading), hue-sector rotation (chosen, preserves original channel extrema).

```js
const palette = FxSpritesheetPalette.analyze(sheet);
const recipe = FxSpritesheetPalette.recipe(sheet, 'blue-flame', [{from:0,to:8}]);
const variant = FxSpritesheetPalette.createVariant(sheet, recipe);
const result = variant.preview(variant.sampleFxFrame(10));
// result.rgba, result.changedPixels, result.changedByGroup
```

Input is a trusted existing straight-RGBA sheet object from the core or PNG adapter, not an arbitrary untrusted executable object. The module validates manifest bounds, frame byte size, recipe shape, stable ID, unique source groups and full source identity (source digest and its status, rights, asset/clip IDs, dimensions, ordered cells, fps, loop). Rehydration checks this identity against the supplied sheet. Caller-declared digests are not upgraded to verified; this is not an independent integrity proof for arbitrary caller implementations. The variant has a separate immutable recipe, no original-source manifest or encoded-byte accessor impersonation. No mutation of source data; undo is selecting the original or another recipe. A GUI undo stack is not provided.

Twelve stable 30-degree hue groups centered at 0..330 degrees; neutral threshold max(R,G,B)-min(R,G,B) <=12 bytes. Analyze counts only fully opaque pixels and reports rounded representative RGB, neutral count and null empty swatches. Recolor rotates selected non-neutral hue groups for every nonzero alpha pixel, preserving exact original minimum, maximum and alpha bytes. Zero-alpha hidden RGB and unselected/neutral pixels are byte-identical. Each pixel classified once from original hue, so simultaneous mappings do not cascade. No-op mappings are exact identity. This preserves HSL lightness and chroma (and therefore HSL saturation) in raw encoded channel space, not perceived luminance, color-managed appearance or continuous hue-boundary smoothness. Source group boundaries are discrete; artist UI and perceptual blending are future decisions. Sampling uses the existing source clip's absolute FX-frame mapping; no extra clock. Analyze is linear in bounded normalized pixel count, preview linear in one frame, no persistent full animation cache, no Pixi texture creation, no new dependency. The shared gradient/color engine and existing effect pipelines are unchanged.

Native terminal evidence: Node 22.16.0, isolated chat VM. New API baseline RED 0/6 (module absent); final GREEN 6/6, combined with unchanged core suite 12/12, syntax checks PASS. Exact source core blob dd54771763954c48b4d61ac584f97aef5b3a5cef and existing test blob 953d814cfa3f20dda4d62c8566cadde60e18141b verified. Test exercises 512 RGB lattice points x 12 rotations (6144 samples) with alpha bytes cycling 0..255, exact extrema and alpha, representative colors, independent mapping, seek, mutation isolation, source/layout/timing mismatch and invalid recipe rejection. One expected RGB tuple corrected during test preparation (red near wrap rotates to blue with a green intermediate). Native candidate blobs e89d9267d9af28eac27bd5d97939a355c2bb4700 and 24991b938291522cae10c6bcf1ac3351bba67e8b. Actual PNG adapter integration, editor controls, texture lifetime, GPU dark/light alpha QA, PNG/developer variant export, undo UI and full #72 acceptance NOT RUN or not implemented. No full checkout (GitHub DNS exit 128), architecture or full suite run. Manual read-only grill-with-docs equivalent; executable unavailable. No user PC, CI test execution, branch or deployment.
