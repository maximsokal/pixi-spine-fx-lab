# Heat Haze: `test_haze_editor.cjs:170` (drag of path handle `c1`) — cause analysis

Status: **cause established; not a functional defect of the handle drag; BUG-021 not registered** (see "Decision").
No production code was changed. Only the test fixture `scripts/test_haze_editor.cjs` was made deterministic.

## Symptom

`scripts/test_haze_editor.cjs` line 170 (`assert.notDeepEqual((await get()).emitters[0].path, defaults.emitters[0].path)`)
passes on the committed HTML at a5c11be (A) and fails on a fresh build of the unmodified sources (B0) and on the
BUG-020 build (B1 = HEAD 4ba4052) — identically. Earlier this was classified as "accumulated drift", cause unknown.

## Cause

At the moment the test grabs `c1` the animated **playhead marker `head`** sits on top of it.

* `updateTrajectoryHandles()` (`assets/heat-haze/src/haze-editor.js:469`) draws `start/c1/c2/end` and then `head`; in SVG the
  later element is painted and hit-tested on top.
* The test calls `seek(.5)` before the drag and then presses on the centre of `c1`.
  `document.elementFromPoint` at that point returns `head`, not `c1`
  (`evidence/haze-c1-drag-isolated.log`, `evidence/haze-c1-old-test.log`).
* `pointerdown` therefore starts the **`head`** drag, whose documented behaviour is to move the emitter
  (`e.x += dx; e.y += dy`, `haze-editor.js:517`). The path is untouched, which is exactly what line 170 reports:
  `path` unchanged, `emitters[0].x` changed `0 → 16.25` (`DIAG … ex after 16.25`).
* The head position depends on arc-length parametrisation. Spacing-core fd50e8c (Bezier chord distance, #33/#38/#42)
  moved the head at t = 0.5 s from 7.4 px away from the centre of `c1` (A: head box y = 629.92, c1 centre y = 627.5, not hit)
  to 5.0 px away (B0/B1: head box y = 627.48, hit). So the fixture sat on the edge of the overlap before fd50e8c and
  fell inside it after.

Dragging `c1` itself works on A, B0 and B1 whenever it is not covered: at the initial time all four builds produce
`c1 [-4,-58] → [12.25,-79.75]` with the pointer events targeted at `c1` (`evidence/haze-c1-drag-isolated.log`).

## Reach of the overlap

Sweep of 21 times over 0 … 1.5 s in the default state, topmost element at the centre of `c1`
(`evidence/haze-c1-cover-sweep.log`): `head` covers `c1` at t = 0.52, 0.60, 0.68 s on A and at t = 0.52, 0.60 s on HEAD;
`c1` is on top at every other sampled time. The overlap exists on the old build too; fd50e8c only shifted the window.

## Not related to BUG-020

* Handlers: the trajectory handle code (`bindTrajectoryHandles`) resolves `selected()` per event and was not touched by
  BUG-020. `git diff a5c11be..HEAD` for `haze-editor.js` does not change it.
* `core.normalize(cfg)` replaces `cfg` in `redraw()`, but the handler mutates the freshly selected emitter, so the
  stale-reference class does not apply.

## Decision

* **Not a functional defect** of the `c1` handle: it responds when it is the topmost element. The failing assertion was a
  fixture that grabbed `c1` while the playhead marker covered it.
* **Minor usability observation (P4), not registered as BUG-021:** while the playhead marker passes over a control
  handle (about 0.1 s of a 1.5 s sweep for `c1` in the default preset) that handle cannot be grabbed; the grab moves the
  emitter instead. A fix would be a production change (hit-priority or z-order of `head`) and needs maintainer approval.
  If Neon or the maintainer wants it tracked, it can be registered as BUG-021 with this document as its evidence.
* **Test fixture corrected** (test only): `scripts/test_haze_editor.cjs` now seeks to t = 0 before grabbing `c1`, asserts
  that `elementFromPoint` at the grab point really is `c1` (so the next time the overlap moves, the failure message names
  the cause), and seeks back to 0.5 s before the pixel comparison.
  Result: `test_haze_editor.cjs` PASS on A and on HEAD (`evidence/haze-c1-fixed-test.log`).

## Evidence

| File | Content |
|---|---|
| `evidence/haze-c1-drag-isolated.log` | `c1` drag in isolation on A and HEAD: works, events target `c1` |
| `evidence/haze-c1-cover-sweep.log` | topmost element at `c1` centre vs time, A and HEAD |
| `evidence/haze-c1-old-test.log` | the old test: PASS on A, AssertionError at line 170 on HEAD |
| `evidence/haze-c1-fixed-test.log` | the corrected test: PASS on A and HEAD |
| `evidence/tools/haze_c1_diag.cjs`, `evidence/tools/haze_c1_cover_sweep.cjs` | diagnostics |
