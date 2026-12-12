# BUG-002 evidence index

`<name>.cmd/.stdout/.stderr/.exit/.meta` per run, browser runs `.json`, `versions.txt`.
RED HTML (base `e08dec9`): `red-html.sha256`; fixed HTML: `green-html.sha256`. Final runs: `red-layout-<editor>-final`, `green-layout-<editor>-final`.
All other `attempt*` files are earlier, superseded runs kept on purpose (see BUG-002.md, Limits).
`regress-*`: existing Fog/Sandstorm node tests, builders, verify_project, candidate browser acceptance on the base and fixed builds. `arch-*`: dependency-cruiser, knip, Statik (NOT RUN).
