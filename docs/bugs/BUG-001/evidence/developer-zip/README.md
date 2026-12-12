# BUG-001 / BUG-027: Freeze Spread Developer ZIP and export verification

Question: do the BUG-001 (pointer mapping) and BUG-027 (zoom kept on apply) fixes change any exported artefact
(Developer ZIP for WebGL and WebGPU, 40-frame PNG sequence ZIP, single exported frame)?

Compared builds (SHA-256 of the tested standalone HTML, see `html-sha256.txt`):

| Build | Commit | SHA-256 |
|---|---|---|
| base | 4009914 (before BUG-001) | `906dae3f2ea50c9a4a286092d43b79e8407125fcda88266b2af702ce16b2db68` |
| fixed | e08dec9 (BUG-001 + BUG-027) | `51073313e5a6ec2448fd9ca57771f23f3667ec141d89d04046d01ad3d44cc005` |

Each step has `<name>.cmd / .stdout / .stderr / .exit / .meta` next to this file. Nothing here is reused from older runs.

## Results

1. Candidate browser acceptance (`scripts/test_freeze_spread_browser.py`, 24 checks + 6 audit checks + 16 witnesses)
   - base, software WebGL 2: PASS (`base-candidate-software-webgl2.*`)
   - base, hardware WebGL 2 / hardware WebGPU: PASS / PASS (`base-candidate-hardware-*`)
   - fixed, hardware WebGL 2 / hardware WebGPU: PASS / PASS (`fixed-candidate-hardware-*`)
   - Hardware = RTX 5060 through the full `chrome.exe` (`FX_GPU_MODE=hardware`); the WebGPU report shows adapter
     `nvidia blackwell` and `actualRenderer: webgpu` (not a WebGL fallback).
2. ZIP content, entry by entry SHA-256 (`compare_zips.py`), base vs fixed, `compare-*`:
   - software run (WebGL 2): developer-webgl.zip 18/18, developer-webgpu.zip 18/18, freeze-40-512.zip 42/42 identical
   - hardware run, WebGL 2 and WebGPU backends (`compare-hw-*`): the same three archives, 18/18, 18/18, 42/42 identical
   - `export-frame-16.png`: sha256 `993f8eeb2b161fd3...` identical in all four hardware/software runs
3. Release gate with real Vite 7.1.12 install and build (no `--skip-vite`), `release-vite-fixed.*`,
   `release-report-fixed.json`, `release-evidence-fixed.json`: exit 0, `export.vite` PASS for both targets
   (canvas 512x512, 95516 non-background pixels, animated, 0 page errors, 0 external requests),
   `architecture.gate` PASS.

## Limits

- `architecture.gate`: dependency-cruiser 0 violations; Knip exit 1 with 160 findings (repository UMD baseline);
  Statik is UNVERIFIED (exit 2, binary not installed here). This is not a Statik PASS.
- The Vite step renders the extracted developer project on the CPU-static path (as the release script does);
  it does not exercise pointer drag, which is covered by `scripts/test_freeze_spread_pointer_browser.py`.
- The fixed HTML is the e08dec9 build. The later BUG-002 commits only touch Rolling Fog and Sandstorm CSS.
