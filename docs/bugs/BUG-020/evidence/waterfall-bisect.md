# Waterfall: why the rebuilt HTML differs from the committed one (A -> B)

A = committed assets/Waterfall_Lab.html at a5c11be (built 0d87ee3, 2026-11-22).
B = fresh build of the same tree (scripts/build_waterfall_editor.py). Two builds are byte-identical.
Method: hybrids that swap ONE embedded script block between A and B, compared over frames
0,7,15,23,31,39,47,59 on WebGL2 (software), full 512x512 RGBA hashes (tools/wf_equiv.cjs, tools/hybrid2.py).

| B with one block reverted to A | pixels equal to A? |
|---|---|
| fxWaterfallRuntime (old local cos instead of FxMotion.breathing) | no |
| fxTimelineCore | no |
| fxCurveEditor | no |
| fxSpacingCore | YES |

=> the delta is caused by fxSpacingCore; the FxMotion.breathing refactor (e964f52) is pixel-equal at the sampled frames.

Bisect of spacing-core.js commits after 0d87ee3, each substituted into A's fxSpacingCore block:
control (0d87ee3 version) equal; fd50e8c (2026-11-24) already differs; bddab91, 46b3789, e0d399f differ as well.
fd50e8c = "invert Bezier chord distance for true physical anchors (#33,#38,#42)", an intentional fix with its own
contract text (references/contracts/spacing.md) and independent-oracle tests (scripts/test_spacing.cjs,
test_path_geometry.cjs). Both pass on HEAD (waterfall-spacing-core-tests.log).

Magnitude (A vs B, waterfall-A-vs-B-pixels.log): tens to ~190 changed pixels per frame out of ~9,000 drawn.
Decision (owner, 2026-12-11): accept; do not revert spacing-core to match the stale HTML.
