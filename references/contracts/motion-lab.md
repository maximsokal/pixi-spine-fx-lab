# MOTION-M09 — Motion Lab preset, compiled plan and export parity (v1)

Pure motion authoring module. It does not modify any existing effect, blueprint or contract.
`motion-core.js` (`FxMotion` v1) is the only shared dependency; `shield-export.js` supplies the
PNG/ZIP codec to the standalone editor. Load `motion-core.js` before `motion-lab-core.js`, then
cook/session/export/developer.

## Preset

All settings are explicit and strict: unknown, missing or out-of-range keys are rejected and a
normalized preset is deeply frozen. Defaults, ranges and control metadata come from one table.

```js
const H = require('../../assets/motion-lab/src/motion-lab-core.js');
const plan = H.compile(H.DEFAULTS);          // schemaVersion 1
plan.sample(0.5);                           // {seconds, phase, elements:[{id,delay,local,phase,value,velocity}]}
H.edit(H.DEFAULTS, 'spring.frequencyHz', 2); // one validated control edit
```

Top-level keys: `schemaVersion, mode, durationFrames, elements, seed, type, cascade, loop,
spring, elastic, followThrough, anticipation, breathing`. `mode` is `oneShot` or `loop`;
`type` is `spring`, `elastic`, `followThrough`, `anticipation` or `breathing`; 1–8 elements;
1–3600 authored frames at 60 FPS.

## Composition

- Per-element delay is `lagSeconds * i + jitterSeconds * hashUnit(seed, 'cascade:' + i)` from
  `FxMotion.cascade`. There are no fixed arbitrary delays; jitter is stateless and seeded.
- One-shot: an element rests at zero before its delay, then samples the selected primitive at
  `min(duration, t - delay)`.
- Loop: local time is `loopPhase(t - delay, periodSeconds, phaseCycles) * periodSeconds`; the plan
  is periodic and the loop phase is an explicit artist control.
- Primitive adapters reuse the shared cores: `spring` from `FxMotion.compile` (frequency source
  or `springFromPhysics`), `elastic` with `cycles = attenuation / -ln(restitution)` so attenuation
  is an artist control (restitution 1 requires attenuation 0), `followThrough` with per-element
  amplitude `amplitude * drag^i`, `anticipation`, and `breathing`.
- Sampling is a closed-form function of absolute time: no dt accumulation, clock, ticker or
  mutable RNG. `sample` rejects negative, non-finite or non-numeric time.

## Parity

`motion-lab-cook.js` cooks frames (`i / 60`) and rasterizes straight-alpha RGBA from the same
compiled plan; the editor canvas and the PNG bake both call it. `cookDigest` is the quantized
value/velocity witness embedded in the PNG bake manifest and in both developer presets. The
developer ZIPs are Vite projects pinned to pixi.js 8.22.0, @esotericsoftware/spine-pixi-v8
4.2.120 and vite 7.1.12; their `preset.json` compiles with the same core.

PNG frames are isolated and untrimmed logical frames at `frameIndex/60`, straight RGBA8, with no
editor overlays. The standalone editor is an offline `file://` page and renders with a 2D canvas;
it needs no GPU. The developer projects install their pinned runtime once.

## Acceptance

Run from the repository root:

```
node --test scripts/test_motion_lab_core.cjs scripts/test_motion_lab_session.cjs \
  scripts/test_motion_lab_editor.cjs scripts/test_motion_lab_export.cjs \
  scripts/test_motion_lab_developer.cjs
python scripts/build_motion_lab.py --output <outside-repo>/Motion_Lab.html
```

Numerical and CPU raster acceptance is not renderer certification. The browser smoke test checks
the offline editor page only; GPU claims for the Vite developer projects require separate
verification.
