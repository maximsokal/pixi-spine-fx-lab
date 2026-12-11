# Independent review 1: architecture/design (verbatim)

- **Reviewer:** Claude Code subagent `egm:egm-design` (read-only tools: Read, Grep, Glob).
- **Input:** the pre-implementation draft plan, with access to the repository at `9868fc5`.
- **Status of the process:** this is a real subagent run, executed once. It is **not** the
  `grill-with-docs` skill and **not** the `egm-review-loop` skill. Neither skill was available
  in the session, so neither is claimed. The text below is the reviewer's report, unedited.
- **Editorial correction (not part of the report):** the report states that the 60 fps ticker
  calls `redraw()` every frame. In `ripples-editor.js` the ticker returns early unless
  `playing` is true, so it redraws only during playback. The detachment is reproducible without
  playback because `redraw()` also runs once after the panels are built (renderer creation) and
  after every panel rebuild. The conclusion (event-time resolution) is unaffected.

---

Verdict: the plan is sound and I recommend proceeding, with the adjustments below.

**(1) Root cause: confirmed, but "always detached" is overstated.**
- `ripples-core.js` `normalize()` (l.95-159) builds a fresh `c` and fresh emitter and layer objects. `redraw()` (l.400) does `cfg=core.normalize(cfg)`.
- `buildEmitters` (`const e=selected()`, l.94; writes at l.105), `buildLayers` (`e` l.116, writes at l.122/134/150/183/195/199) and `anchorControl` (captured `a`, l.154, write at l.183) all write to the captured object.
- `redraw()` returns early when `!app||!fx` (l.398). It also skips the cfg swap if `normalize` throws.
- So handlers work before the first successful redraw and go stale after it. The 60 fps ticker (l.374-384) calls `redraw()` every frame, so after startup the object is detached almost immediately.
- `buildAnchor` (`selected()` at event time), the `p-*` sliders, the gradient and the curves all resolve `cfg` at event time, which fits the diagnosis. The splash editor has the identical pattern (`selected()` at l.51/95/117, `cfg=core.normalize(cfg)` at l.363).
- The runtime is correct: l.196 skips disabled emitters and l.232-235 hides their containers.

**(2) Event-time resolution is the right minimal fix.**
- Not replacing cfg in `redraw()` is riskier. `normalize` canonicalizes cfg, and `getSettings`, save-preset and the exports rely on that. Keeping a separate derived normalized view would be a design change across 13 editors.
- A single `mutate(fn)` helper is a good shape for the later shared fix. For this slice, `emitterNow()` and `layerNow(name)` are enough.
- Every handler that captured `a` must also be converted. Add `anchorNow(name)`.

**(3) Systemic: yes.**
- Document it as a new bug card. Keep the fix to one editor.
- Add one parametrized contract test, "real DOM click on `#emitter-enabled` changes `getSettings()`", run across all 13 editors. Keep the 9 unfixed ones on an explicit known-fail list that points at the card. This documents the problem and gives the follow-up slice a ready red/green gate.
- Add a short invariant comment in the fixed editor: "handlers must never capture model objects across `redraw()`".

**(4) Paths checked:** Add, Duplicate, Delete, chooser change, Reset, preset load and `setSettings` all mutate or replace the live `cfg` at event time and then rebuild. These paths are fine and need no change. `fitCanvas` is also fine.
- Risk: after a rebuild, UI-to-model sync depends on `refreshControls`. With the fix, a value that `normalize` coerces (for example int rounding) will not be reflected in the input until the next rebuild. This is minor.
- Risk: an invalid combination makes `normalize` throw, which leaves the bad value in live cfg. The status line shows the error. The sliders already behave this way, so it is acceptable.

**Test plan trims:**
- Cut the exported-ZIP parity test to one case, or defer it. Without the runtime change it only reasserts the existing runtime contract.
- The pure-runtime test is cheap, so keep it.
- Add a test that disables an emitter, lets the ticker run, then toggles again. It guards the stale-after-redraw case.
- Add a test with Playing active during the click.
- Q1: keep the current Enabled/Visible semantics.
- Q2: do the other editors as a separate slice with a shared helper.
