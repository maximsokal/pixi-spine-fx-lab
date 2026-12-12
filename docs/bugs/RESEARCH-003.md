# RESEARCH-003 Committed Lab HTML drift from current sources

Status: **RESEARCH / hygiene record, separate from BUG-003.** Fresh builds compared with `assets/*_Lab.html` at base d3626558 (sha256 of whole files).

| committed file | result | last HTML commit |
|---|---|---|
| Embers_Sparks, Heat_Haze, Rainfall, Rising_Bubbles, Smoke_Plume, Steam_Jet, Water_Ripples, Water_Splash, Waterfall, Wind_Gust | identical to fresh build | - |
| Fire_Explosion_Lab | **differs** (219 diff lines) | 567b8c2 2026-11-21 |
| Fireball_Projectile_Lab | **differs** (94) | a2d3685 2026-11-25 |
| Torch_Flame_Lab | **differs** (219) | a877383 2026-11-21 |
| Spine_Burn_Lab | **differs** from `build_editor.py assets/template` output (482 diff lines; 3009414 vs 3022287 B). NOT modified and not part of BUG-003. | a553fe5 2026-11-19 |

Content of the drift (curve-core in the three effect editors): arc-length inversion in the arc table, `pathFollow` mirror `reflected` tangent handling, event budget append, curve editor `reject/commit(data,nextSelected,nextPreset)`. Unrelated to Play/Pause.
Consequence: rebuilding these three HTML files for BUG-003 would silently ship that drift. Plan: a separate rebuild step for the three files with its own review, then the BUG-003 slice. The Spine Burn difference is recorded only; whether the template or the committed file is authoritative is an owner question.
