# BUG-001 evidence index

Each run has `<name>.cmd` (exact command), `.stdout`, `.stderr`, `.exit`, `.meta` (cwd, start/end, FX_GPU_MODE); browser runs also `.json`.
`versions.txt`: Node v24.22.3, Python 3.13.7, Playwright 1.65.3, Pillow 12.2.0, Chromium 159.0.8154.6, Windows 11 (MINGW64).

- Fresh builds: `python scripts/build_freeze_spread_editor.py --output <dir>/freeze.html`
  - RED (base, `assets/` unchanged): sha256 `906dae3f2ea50c9a4a286092d43b79e8407125fcda88266b2af702ce16b2db68` (`red-html.sha256`)
  - GREEN (fix): sha256 `aedfad7e567a635ffaf6a5a764cf1134965b0b5d9c9920b07e322acad3d17f22`, two builds byte-identical (`green-html.sha256`)
- `red-*` / `green-*`: unit and browser matrices. Software: `--use-gl=angle --use-angle=swiftshader`. Hardware: `FX_GPU_MODE=hardware`
  (`--use-angle=d3d11 --ignore-gpu-blocklist --disable-gpu-sandbox --enable-features=WebGPUService --enable-unsafe-webgpu`);
  `*-hardware-chrome-webgpu` and all `green-*-hardware-*` use `BROWSER_EXECUTABLE` = full Chrome of Playwright build 1255.
- `regress-*`: existing Freeze tests, `verify_project.py assets/template`, existing candidate browser acceptance (`-run2` is the valid run; the unsuffixed one had wrong arguments and is kept).
- `arch-*`: dependency-cruiser, knip, Statik (NOT RUN, binary missing).
