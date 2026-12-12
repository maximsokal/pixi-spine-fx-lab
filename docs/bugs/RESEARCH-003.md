# RESEARCH-003 Committed Lab HTML drift from current sources

Status: **RESOLVED by the rebuild commit for the three stale files (Spine Burn intentionally untouched).** Hygiene record, separate from BUG-003. Fresh builds compared with `assets/*_Lab.html` at base d3626558 (sha256 of whole files).

| committed file | result | last HTML commit |
|---|---|---|
| Embers_Sparks, Heat_Haze, Rainfall, Rising_Bubbles, Smoke_Plume, Steam_Jet, Water_Ripples, Water_Splash, Waterfall, Wind_Gust | identical to fresh build | - |
| Fire_Explosion_Lab | **differs** (219 diff lines) | 567b8c2 2026-11-21 |
| Fireball_Projectile_Lab | **differs** (94) | a2d3685 2026-11-25 |
| Torch_Flame_Lab | **differs** (219) | a877383 2026-11-21 |
| Spine_Burn_Lab | **differs** from `build_editor.py assets/template` output (482 diff lines; 3009414 vs 3022287 B). NOT modified and not part of BUG-003. | a553fe5 2026-11-19 |

Content of the drift (curve-core in the three effect editors): arc-length inversion in the arc table, `pathFollow` mirror `reflected` tangent handling, event budget append, curve editor `reject/commit(data,nextSelected,nextPreset)`. Unrelated to Play/Pause.
Consequence: rebuilding these three HTML files for BUG-003 would silently ship that drift. Plan: a separate rebuild step for the three files with its own review, then the BUG-003 slice. The Spine Burn difference is recorded only; whether the template or the committed file is authoritative is an owner question.

## Qualification of the accumulated drift (before the rebuild)
Changed embedded blocks (script/style ids, committed vs fresh build) and the source commits since each HTML was last built:
* Fire_Explosion: fxCurveEditor (c90f4b3), fxSpacingCore (e0d399f 46b3789 bddab91 fd50e8c), fxTimelineCore (5823f9f 5e8bdd1 446f5db 09ba1a3), fxExplosionZip (f1e6fba), editor script (3486cc4).
* Fireball_Projectile: fxCurveEditor (c90f4b3), fxSpacingCore (e0d399f), fxProjectileZip (f1e6fba); timeline core and editor script unchanged.
* Torch_Flame: fxCurveEditor (c90f4b3), fxSpacingCore (e0d399f 46b3789 bddab91 fd50e8c), fxTimelineCore (5823f9f 5e8bdd1 446f5db 09ba1a3), fxTorchZip (f1e6fba), editor script (80cf8a8).
Every changed block is explained by those commits; no other block changed. None of them touches Play/Pause.
Existing tests, run against BOTH the committed and the freshly built HTML (software GL, headless shell, webgl2): `test_{explosion,projectile,torch}_editor.cjs --backend webgl2` and `test_{explosion,projectile,torch}_lifecycle.cjs`: all 12 runs exit 0 (`qualification-test-exits.txt`).
Measured visible effect of the drift on the editor evidence PNGs (`png-compare.json`, differing pixels out of 262144): Fireball_Projectile 0 of 34 PNGs differ; Torch_Flame 0 of 13; Fire_Explosion 31 of 39 differ by 3-7 pixels (e.g. `background-checker.png` 7, `baseline.png` 3), phase pixel classes move by at most 1 pixel.
Result: the rebuilt files are byte-identical to the fresh builds; ten other Labs were already identical. Rebuild commands: `python scripts/build_explosion_editor.py --output assets/Fire_Explosion_Lab.html` (and the projectile/torch equivalents).
