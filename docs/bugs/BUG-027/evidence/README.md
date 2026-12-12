# BUG-027 evidence index

Same layout as BUG-001/evidence (`<name>.cmd/.stdout/.stderr/.exit/.meta`, browser runs `.json`, `versions.txt`).
RED HTML (BUG-001 base build) `red-html.sha256`; GREEN HTML `green-html.sha256` (two builds byte-identical); `html-diff-base-vs-fix.txt`.
Matrix as in BUG-001 except software WebGPU (BUG-023). Hardware runs: `FX_GPU_MODE=hardware`, `BROWSER_EXECUTABLE` = Playwright chromium-1255 `chrome.exe`.
`regress-*`, `arch-*`: see BUG-001 for the meaning; Statik NOT RUN (binary missing).
