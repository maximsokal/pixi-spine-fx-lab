# RESEARCH-001 Is the PNG export alpha convention inconsistent across editors/backends? (was F-4)

Status: **RESEARCH, not a confirmed defect.** Do not treat as BUG until a PNG-export difference is confirmed.

## Observation
`extractBytes()` returns premultiplied bytes for `rawExtract` editors (Embers) on WebGL and straight alpha on WebGPU;
other editors unpremultiply on WebGL (and on every backend when `alwaysUnpremultiply`). During the BUG-020 Developer ZIP
work an `extractBytes()` PNG compared as "straight alpha" differed from the compositor image of the same canvas for
Embers on WebGL, while it matched when interpreted as premultiplied. The oracle was therefore moved to compositor
screenshots.

## To establish
1. Does the user-visible PNG export / PNG sequence of Embers on WebGL store premultiplied RGB as if straight (dark halos
   when composited)? Compare an exported PNG composited over a background with the preview.
2. Is the difference WebGL vs WebGPU for the same editor visible in exported PNGs?
3. Existing PNG tests (`test_*_png_zip`, `*_alpha`) already cover which cases; check what they assert.

No code or behaviour change until (1) or (2) is confirmed; then register a BUG with evidence.
