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
