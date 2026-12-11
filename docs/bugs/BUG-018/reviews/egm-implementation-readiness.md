# Independent review 2: implementation readiness (verbatim)

- **Reviewer:** Claude Code subagent `egm:egm-implementation-readiness` (read-only tools: Read, Grep, Glob).
- **Input:** the pre-implementation draft plan, with access to the repository at `9868fc5`.
- **Status of the process:** a real subagent run, executed once. It is **not** the
  `grill-with-docs` skill and **not** the `egm-review-loop` skill, neither of which was
  available in the session. The text below is the reviewer's report, unedited.
- **Editorial notes (not part of the report):**
  - The report says `playing` starts false. The editor's initial state is not asserted by the
    new test; it reads `RipplesEditor.getPlaying()` and acts only if needed.
  - "No Python or Node test checks that the prebuilt HTML matches the build" was confirmed:
    the committed `assets/Water_Ripples_Lab.html` at `9868fc5` differed from a fresh build
    (shared modules `fxSpacingCore`, `fxTimelineCore`, `fxCurveEditor`, `fxRipplesZip`).
    See `../BUG-018.md`, section "Build drift".

---

Verdict: the diagnosis is correct and the fix is minimal. The plan has several wrong DOM assumptions and some missing steps.

**Verified**
- `buildEmitters` captures `const e=selected()` (ripples-editor.js l.94). Its `control()` handler writes `e[key]` (l.105), and `buildLayers` captures `e` (l.116) and `a` (l.154). `redraw()` replaces `cfg` via `core.normalize` (l.400), so those writes land on a detached object.
- `buildAnchor` already uses `selected()` at event time.
- The runtime hide logic is at ripples-runtime.js l.195-196 and l.233-234.

**Wrong assumptions**
1. `#reset` only does `setTime(0)` and stops playback. It does not reset settings. Settings reset is `#defaults` ("Reset all settings", which also rebuilds the controls). The test needs both: `#reset` must keep `enabled=false`, and `#defaults` must restore `enabled=true`.
2. There is no separate Pause button. `#play` toggles, and ui.html l.51 ships it labelled "Pause" while `playing` starts false. Assert `RipplesEditor.getPlaying()` and `getTime()`, never the button text. Click `#play` once to start.
3. Emitter number inputs use `onchange`. Playwright `fill()` only fires `input`, so follow it with `press('Enter')`, `blur()` or `dispatchEvent('change')`.
4. Layer ids are `#layer-<name>` (enabled), `#visible-<name>`, `#layer-<name>-x` and `-y`. Layer names come from `core.LAYERS`; confirm them before writing selectors. The emitter ids are `#emitter-enabled`, `#emitter-visible`, `#emitter-x`, `#emitter-seed`, `#emitterSelect`, `#addEmitter`, `#duplicateEmitter` and `#removeEmitter`. The save, import and file-input ids are `#savePreset`, `#loadPreset` and `#presetFile`.

**Hidden dependencies**
- Every ripples browser test loads the prebuilt `assets/Water_Ripples_Lab.html`: editor, packages, roi, spine and lifecycle. The new test fails on any stale build, and the red-before-fix run is only valid against a rebuilt HTML.
- The developer ZIP is not built from source files. `ripples-export.js buildPackage()` copies the `<script id=fxRipplesCore/fxRipplesRuntime>` text embedded in the prebuilt HTML. It also embeds the settings from `RipplesEditor.getSettings()`.
- No Python or Node test checks that the prebuilt HTML matches the build. `verify_project.py` only checks the template. `test_blueprints.py` only checks that the path is listed.
- `ripples-export.js` and `ripples-runtime.js` do not change, so the ZIP sources stay identical to the originals. `test_ripples_export.cjs` verifies this against an extracted ZIP directory passed as an argument.

**Missing steps**
- Register the new test in `references/fx/water/water-ripples.md` (the tests.evidence list, l.371-383).
- Run `npm run arch:graph`, because `docs/architecture-dependency-graph.dot` is tracked and lists every script. Also run `arch:deps`, `arch:unused` and `arch:check`, and check `knip.json`.
- The exported-parity test can be fully in-page. Use `RipplesExports.buildPackage` and `settings.emitters[0].enabled=false`. Count pixels with `extractBytes()` plus `fx_visual_png.cjs` `countAlpha`, as `test_ripples_editor.cjs` does.
- Confirm the shape of the `fx.emitters.get(id).container` and meshes properties before asserting on them.

**Ordered steps**
1. Write `scripts/test_ripples_emitter_toggle.cjs` in the `test_ripples_editor.cjs` style: backend arg, `fx_visual_png`, no external requests, empty errors.
2. Run it red against the current HTML.
3. Patch `buildEmitters` and `buildLayers` to resolve the target at event time with `selected()`.
4. Run `python scripts/build_ripples_editor.py --output assets/Water_Ripples_Lab.html`.
5. Run the new test on webgl2 and webgpu, then the existing ripples browser tests and `python scripts/test_blueprints.py`.
6. Update the evidence doc and the dependency graph. Run the `arch:*` scripts and `python scripts/verify_project.py assets/template`.
