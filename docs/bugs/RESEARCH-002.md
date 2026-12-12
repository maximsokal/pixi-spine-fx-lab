# RESEARCH-002 Do other developer-demo animation checks share the weak BUG-028 oracle? 

Status: **RESEARCH, not confirmed defects.** Do not treat any entry as a BUG until its own failure or false PASS is reproduced.

## Observation (grep of the delay and comparison next to each "is frozen" message)
The message appears in 29 scripts. BUG-028 covers the two Sandstorm ones; 27 siblings remain. They are NOT uniform:
* 40-200 ms real-time gap + `changed > 0 and metrics != later`: chain_lightning (200), dissolve (120), electric_aura (200), energy (120), frost_aura (80), ground_cracks (80), ground_impact (80), healing (120), hit_sparks (120), ice_shatter (200), leaves (40/80), lightning_strike (120), muzzle (80), poison (120), rock_fracture (80), shield (120), sword_slash (120), vine_growth (120).
* Longer gaps (still real time, still byte/statistics comparison): fog (1500 ms), dust (600 ms), blizzard and snow (1500 ms, `metrics != later` only).
* freeze_spread: no delay found next to the check (`changed > 0` only), needs reading before any conclusion.
* `.cjs`: steam_developer and wind_developer (150/180 ms, `changed>10`); compat_proof_matrix and motion_a11y contain the message but a different mechanism, not analysed.
Also `test_air_layout_browser.py` and `test_energy_browser.py` use `wait_for_timeout(150)`.
## Not established
Whether each sibling is flaky, can false-PASS, or is correct for its effect (looping vs one-shot differ). Next step if the owner wants it: run each with a negative control (rendering stopped / image unchanged) before changing anything; reuse the BUG-028 helper only where a control demonstrates a weakness.
