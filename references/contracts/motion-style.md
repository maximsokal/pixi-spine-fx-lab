# MOTION-M13 — Motion style profiles and game FX presets (v1)

Reusable motion vocabulary built on the shared primitives. `assets/template/src/motion-style.js`
defines `FxMotionStyle`, a UMD module (browser global or CommonJS) that requires
`motion-core.js` (`FxMotion` v1) and nothing else. It is pure data and closed-form sampling: no
renderer, DOM, clock, ticker or mutable RNG.

```js
const S = require('../../assets/template/src/motion-style.js');
const style = S.profile('snappy', {spring: {frequencyHz: 2}}); // frozen descriptor
const preset = S.preset('impact', {elements: 8});              // frozen descriptor
const plan = S.compilePreset('impact');
plan.sample(0.2); // {seconds, phase, primary, secondary[], breathing}
```

## Style profiles

`STYLE_NAMES` is exactly `snappy`, `smooth`, `floaty`, `weighty`. `STYLES` is a deeply frozen
object of complete descriptors; `profile(name, overrides?)` returns a new deeply frozen
descriptor with partial per-block overrides applied. The source tables are never mutated.

| Block | Fields |
|---|---|
| `spring` | `frequencyHz`, `dampingRatio`, `initialDisplacement`, `initialVelocity` |
| `elastic` | `durationSeconds`, `cycles`, `restitution`, `overshoot` |
| `followThrough` | `durationSeconds`, `frequencyHz`, `dampingRatio`, `amplitude`, `initialVelocity`, `fadeFraction` |
| `anticipation` | `durationSeconds`, `anticipationSeconds`, `amplitude` |
| `breathing` | `periodSeconds`, `center`, `amplitude`, `phaseCycles` |
| `cascade` | `lagSeconds`, `jitterSeconds` |

Intent, not an emotion model: **snappy** is short, high-frequency and quick to decay;
**smooth** is a moderate frequency with a soft settle; **floaty** is long, low-frequency and
lightly damped; **weighty** is a slow, heavily damped mass with a pronounced anticipation.
Values are editable suggestions. Ranges mirror the `FxMotion` primitive contract
(`references/contracts/curves.md`): frequency 0.1–20 Hz, damping ratio 0–4, elastic cycles
0.25–100, restitution 0.001–1, overshoot 0–2, amplitudes 0–10, phase cycles `[0,1)`.
`anticipation.anticipationSeconds` must be less than `anticipation.durationSeconds`.

## Game FX presets

`PRESET_NAMES` is exactly `impact`, `explosion`, `magic`, `aura`, `smoke`, `water`, `fire`,
`sparkle`, `quake`, `debris`. Each preset names a style, a scene duration in seconds, an element
budget, a seed, a primary primitive, secondary amplitude/attenuation and partial primitive
overrides applied on top of the style. All four styles are represented. `PRESETS` holds the
resolved deeply frozen descriptors; `preset(name, overrides?)` re-resolves with overrides.

| Preset | Style | Primary | Duration (s) | Elements |
|---|---|---|---|---|
| `impact` | snappy | elastic | 0.45 | 6 |
| `explosion` | snappy | elastic | 0.9 | 10 |
| `magic` | smooth | followThrough | 1.6 | 8 |
| `aura` | smooth | breathing | 2.4 | 4 |
| `smoke` | floaty | breathing | 3.0 | 6 |
| `water` | floaty | breathing | 2.4 | 8 |
| `fire` | snappy | breathing | 0.8 | 12 |
| `sparkle` | snappy | elastic | 0.7 | 10 |
| `quake` | weighty | anticipation | 1.2 | 6 |
| `debris` | weighty | followThrough | 1.8 | 8 |

Ranges: `durationSeconds` 0.001–3600, `elements` 1–64 (the cascade budget), `seed` signed
int32, `primary` one of `spring`, `elastic`, `followThrough`, `anticipation`, `breathing`,
`secondary.amplitude` 0–10, `secondary.attenuation` 0–1.

## Compiled plan

`compilePreset(name, overrides?)` returns a frozen `{preset, sample(seconds)}`. Primary
sampling maps each type onto the shared primitive at the preset duration: `elastic`,
`followThrough` and `anticipation` are re-based to `durationSeconds`; `breathing` keeps its
period; `spring` is the same damped response as `followThrough` with `fadeFraction: 0`
(`amplitude = initialDisplacement`). Secondary elements use `FxMotion.cascade` for seeded
delays, `initialVelocity = secondary.amplitude * attenuation^index`, and a terminal-fading
`followThrough` per element. `breathing` is always sampled from the preset's breathing block.

`sample(seconds)` accepts finite nonnegative seconds and returns
`{seconds, phase, primary, secondary[], breathing}`:

- `phase` is `min(1, seconds / durationSeconds)`.
- `primary` and `breathing` are primitive `{value, velocity, phase}` results.
- `secondary` always contains every element, in index order, as
  `{index, delay, value, velocity, phase}`. Elements are zero before their delay and at or after
  the plan duration; there is no partial array and no hidden state.
- Sampling is a closed-form function of absolute time, so step size and call order never change
  a result. After the duration the terminal frame repeats (`seconds` still echoes the input).

## Validation and errors

Every settings object is explicit: unknown, missing or non-plain keys are rejected, as are
non-finite or out-of-range values. Failures throw `TypeError` with an
`Invalid FX motion style: ...` message before any descriptor is returned; libraries stay
untouched. Descriptors and their nested blocks are deeply frozen.

## Provenance and acceptance

Original numerical implementation and preset vocabulary motivated by the upstream
MIT-licensed [animation-principles](https://github.com/dylantarre/animation-principles) pinned at
`83597134ba8ff59838270f94d7ac7282ffa3b54d`. No upstream prose, code, assets or fixed timing
prescriptions were copied; the values here are repository-authored suggestions.

Run from the repository root: `node --test scripts/test_motion_style.cjs`. Numerical acceptance
is not renderer certification. No existing effect, blueprint or exporter consumes this module
yet.
