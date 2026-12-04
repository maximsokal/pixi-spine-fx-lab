# FX-CORE-01 — Universal curve contract (v1)

Reusable numerical curve evaluation and optional authoring UI for **specialized** FX Labs. This does not create a monolithic all-effects editor. The public format is independent of Pixi, Spine and browser DOM.

## Source and integration

- `assets/template/src/curve-core.js` defines `FxCurves`: `normalize`, `evaluate`, `createPreset`, `serialize`, `deserialize`, and `sample`. It can be loaded as a browser global, a CommonJS module, or via the generated `FxCurves.mjs` developer module.
- `assets/template/src/curve-editor.js` defines optional SVG `FxCurveEditor.mount()` (browser only). Each specialized editor may mount it on a declared parameter; do **not** expose unrelated controls globally.
- `assets/template/src/effect-core.js` uses the same evaluator for the Burn Lab's `easing=4` ("Custom curve") in live playback and developer integration. Legacy easing values 0–3 preserve their original polynomial formulas.
- The PNG bake samples `SpineBurnFx.ease(t, 4, settings.timeCurve)` with `t=(frameIndex/60)/settings.duration` (clamped to 1), so the output contains exactly the preview's timing curve. PNG `sequence.json` and both developer `preset.json` exports embed the canonical curve.
- The generated developer ZIP includes `FxCurves.mjs`; `BurnTransition.mjs` imports it before evaluating the shared effect. No CDN or extra runtime dependencies.

## Public JSON schema, version 1

```json
{
  "schemaVersion": 1,
  "parameterKey": "transitionProgress",
  "domain": "effectTime",
  "inputUnit": "normalized-duration",
  "valueUnit": "normalized",
  "inputRange": [0, 1],
  "valueRange": [0, 1],
  "defaultValue": 0,
  "clamp": "hold",
  "monotonic": true,
  "keys": [
    {"id": "start", "x": 0, "y": 0, "mode": "bezier", "out": [0.42, 0]},
    {"id": "end", "x": 1, "y": 1, "mode": "linear", "in": [0.58, 1]}
  ]
}
```

- `parameterKey`: stable ID, not a UI position or label. `domain`: `effectTime`, `emitterTime`, `particleAge`, or `pathPosition`. No implicit rebinding is allowed.
- `inputUnit`: `seconds` or `normalized-duration` for effect/emitter time; `seconds` or `normalized-lifetime` for particle age; `pixels` or `normalized-path` for distance. Normalized inputs always have range [0, 1]. Simulation time uses seconds, not render ticks.
- `valueUnit`: parameter-specific unit. `valueRange` and `defaultValue` are explicit. `clamp="hold"` retains the first/last value outside the input domain; `clamp="default"` uses `defaultValue` outside it. All included key/handle values must lie in range.
- Keys are sorted by strictly increasing x, have unique stable `id`, and number 2–64. First/last x must cover the declared inputRange exactly. Duplicate positions and nonfinite values are errors.
- `mode` is the **outgoing segment** type: `linear`, `stepped` (holds previous y until next key), or `bezier`. Bezier segments require an `out: [x,y]` on the left key and `in: [x,y]` on the right key. Both handles must be inside the segment with ordered x values; vertical tangents at endpoints are allowed.
- Cubic Bézier inversion uses 36 fixed binary-search iterations on x(t), not naïve interpolation of t. Evaluations are independent of preview/backend/frame rate. A value curve can be nonmonotonic; `monotonic: true` rejects descending key/Bezier handles. `transitionProgress` must start at y=0 and end at y=1.
- An unknown version, unknown property, unsupported unit/domain combination, invalid handle, nonfinite number, or malformed JSON is rejected, never quietly repaired during preset import. Any future v2 must use an explicit reviewed migration; v1 serialization round-trips without UI state.

## Motion primitive conversion (MOTION-M07)

`assets/template/src/motion-curve.js` (`FxMotionCurve`, API version 1) keeps `convert(settings, options)` for the compiled `FxMotion` types and adds `convertPrimitive(input, options)`. Both return the same v1 curve JSON described above; no schema field is added.

`input` is a plain object with `type` plus exactly the settings of the matching `FxMotion` function:

| `type` | Settings (exact keys) | Conversion window |
|---|---|---|
| `elastic` | `durationSeconds`, `cycles`, `restitution`, `overshoot` | `[0, durationSeconds]` |
| `followThrough` | `durationSeconds`, `frequencyHz`, `dampingRatio`, `amplitude`, `initialVelocity`, `fadeFraction` | `[0, durationSeconds]` |
| `anticipation` | `durationSeconds`, `anticipationSeconds`, `amplitude` | `[0, durationSeconds]` |
| `breathing` | `durationSeconds`, `periodSeconds`, `center`, `amplitude`, `phaseCycles` | `[0, durationSeconds]` |

`breathing` is periodic and has no intrinsic duration, so its input additionally requires an explicit conversion window `durationSeconds` (`0 < durationSeconds <= 3600`); the remaining keys are exactly `FxMotion.breathing` settings. `options` is exactly the nine explicit fields of `convert` (`parameterKey`, `domain`, `inputUnit`, `valueUnit`, `valueRange`, `defaultValue`, `monotonic`, `tolerance`, `protectedSeconds`). `valueUnit` must be `normalized` because all four primitives are normalized value curves; a caller may re-label the unit after conversion (for example to `multiplier`) with `FxCurves.normalize`. Durations must be positive: a zero-length primitive cannot be represented as a curve and is rejected with a clear error.

Safety rules:

- **Protected extrema.** Every local extremum inside the window becomes an exact key with a horizontal tangent. Breathing extrema are computed analytically (`center ± amplitude` at each half period), the anticipation dip is `anticipationSeconds`, and elastic/follow-through extrema are bracketed by velocity sign changes on a grid of at least 64 samples per oscillation and refined by bisection. Extrema are never dropped to fit the budget: if extrema plus protected seconds plus the two endpoints exceed 64 keys, the conversion throws. The follow-through fade start is also a protected knot because it is C¹ but not C⁴.
- **Value range audit.** Every knot value and every Bézier handle must lie in the declared `valueRange`. An out-of-range primitive is rejected, and a range that cannot be represented inside the key budget fails with `value range cannot be represented within 64 keys`. Values are never silently clamped; `clamp="hold"` only governs evaluation outside `[0, duration]`, as in the schema above.
- **Monotonic rejection.** With `monotonic: true`, any segment whose Hermite control polygon descends is rejected (`motion is not representable as monotonic curve`). Elastic with `overshoot > 0`, anticipation with a dip, breathing with `amplitude > 0`, and oscillating or decaying follow-through are value curves, not time warps; only genuinely nondecreasing primitives (for example `elastic` with `overshoot = 0`) pass. `parameterKey: "transitionProgress"` is rejected for primitives for the same no-implicit-rebinding reason as `convert`.
- **Approximation error.** Each primitive becomes the same cubic-Hermite-derived Bézier keys used by `convert`. Every segment is bounded by `h⁴ / 384 · max|f⁗|` with a per-primitive analytic fourth-derivative bound (exact for breathing's cosine and anticipation's cubic smoothstep pieces, factored for elastic's decaying polynomial cosine, and an energy bound from the spring initial conditions plus fade-envelope terms for follow-through), plus a floating-point allowance. The bound is conservative, not the exact error. `anticipation` is reproduced exactly to rounding because each smoothstep piece is cubic and the dip is a knot.
- **Dense audit.** The finished curve is evaluated at 4097 samples against the primitive. The conversion is rejected if the measured error exceeds the analytic bound or the bound exceeds `tolerance`. `diagnostics` reports `errorBound`, `measuredMaxError`, `measuredSamples`, the protected `knots`, and `loopDurationSeconds` (`periodSeconds` for breathing only when the window is a whole number of periods, otherwise `null`).

Limitations:

- Extrema search for elastic and follow-through is numerical. The grid resolves at least 64 samples per oscillation, but extremely fast fade envelopes or near-tangent velocity zeros can be missed or over-protected. A missed extremum is still covered by the error audit; an excess is rejected by the key budget.
- The 64-key budget limits high `elastic` cycle counts, long multi-period breathing windows, and small `followThrough.fadeFraction`. These inputs are rejected rather than silently flattened.
- A breathing window that is not a whole number of periods is a valid partial curve, not a closed loop; its `loopDurationSeconds` is `null`.

## Pose-to-pose timing anchors (MOTION-M14)

`assets/template/src/motion-anchors.js` (`FxMotionAnchors`, API version 1) is a hybrid pose-to-pose keyframe system for the game FX categories `smoke`, `fire`, `water`, `tentacles` and `ribbons`. It depends on `motion-core.js` for the primitive-backed eases and on `curve-core.js` for conversion to and from the v1 curve above. It is pure data plus closed-form sampling: no renderer, DOM, clock or mutable RNG.

A descriptor is `{schemaVersion: 1, category, durationSeconds, anchors[]}` with `category` one of the five FX categories or `custom`, `durationSeconds` in `[0.001, 3600]`, and 1–64 anchors. An anchor is `{name, time, value, easing}`:

- `name` is a distinct stable identifier (`[A-Za-z][A-Za-z0-9_-]{0,63}`, the same grammar as curve key IDs).
- `time` is finite seconds in `[0, durationSeconds]` and strictly increasing across anchors.
- `value` is a finite signed scalar in `[-10, 10]` (normalized amplitude units; map to opacity, scale or angle in the effect).
- `easing` is the outgoing segment style. The final anchor's style is required and validated but inert.

`ANCHOR_SETS` holds the deeply frozen default descriptors. Each is a documented pose track with anchors covering `[0, durationSeconds]`:

| Category | Duration (s) | Poses |
|---|---|---|
| `smoke` | 3.0 | `rest` → `billow` → `drift` → `fade` |
| `fire` | 0.8 | `ignite` → `flare` → `flicker` → `ember` → `out` |
| `water` | 2.4 | `still` → `swell` → `crest` → `trough` → `calm` |
| `tentacles` | 1.2 | `coil` → `lash` → `recoil` → `rest` |
| `ribbons` | 1.6 | `lead` → `trail` → `wave` → `settle` |

`EASINGS` is exactly `hold`, `linear`, `easeIn`, `easeOut`, `easeInOut`, `anticipate`, `overshoot`, `settle`. Cubic eases use the standard CSS control points (the same shapes as the `easeIn`/`easeOut`/`easeInOut` FxCurves presets). The primitive-backed eases sample the shared primitives over one normalized second:

| Easing | Inbetween | Primitive settings |
|---|---|---|
| `hold` | holds the left pose | none (stepped) |
| `linear` | linear | none |
| `easeIn` / `easeOut` / `easeInOut` | cubic Bézier | CSS `(.42,0,1,1)` / `(0,0,.58,1)` / `(.42,0,.58,1)` |
| `anticipate` | dips below the left pose, then reaches the right pose | `anticipation({durationSeconds:1, anticipationSeconds:.35, amplitude:.3})` |
| `overshoot` | elastic overshoot past the right pose, settling exactly on it | `elastic({durationSeconds:1, cycles:2, restitution:.45, overshoot:.9})` |
| `settle` | damped settle with terminal fade | complement of `followThrough({durationSeconds:1, frequencyHz:2.2, dampingRatio:.55, amplitude:1, initialVelocity:0, fadeFraction:1})` |

API:

| Call | Result |
|---|---|
| `anchorSet(category)` | The frozen default descriptor for a category (`TypeError` for `custom` or unknown names) |
| `normalize(descriptor)` | Validated, deeply frozen descriptor; strict about unknown/missing keys and every range above |
| `compile(categoryOrDescriptor)` | Frozen `{descriptor, durationSeconds, sample(seconds)}` |
| `ease(name, u)` | `{value, velocity}` normalized inbetween at `u` in `[0,1]`; starts at 0 and every style except `hold` completes at exactly 1 at rest |
| `toCurve(categoryOrDescriptor, options?)` | A normalized FxCurves v1 curve for exactly representable tracks |
| `fromCurve(curve)` | A frozen `custom` descriptor from a seconds, hold-clamped curve |

`sample(seconds)` accepts finite nonnegative seconds and returns `{seconds, value, velocity, pose, easing}`. `pose` is the anchor at or before the sample time (clamped to the first/last pose outside the anchor span) and `easing` is the active segment style, or `null` when clamped. Values at anchor times are exact; velocity is value units per second. Sampling is a closed-form function of absolute time, so step size and call order never change a result. Before the first pose the first value is held; at and after the last pose the last value is held at rest. The default sets are one-shot envelopes, not loops.

Curve conversion (`toCurve`) is exact, never an approximation:

- At least two anchors must cover the full `[0, durationSeconds]` range exactly.
- Only `hold` (stepped), `linear` (linear) and the three cubic eases (Bézier) are representable. Primitive-backed eases are rejected with `easing ... is not exactly representable as a curve`; use `FxMotionCurve.convertPrimitive` for those.
- `options` is a subset of the FxCurves fields: `parameterKey`, `domain`, `inputUnit`, `valueUnit`, `valueRange`, `defaultValue`, `monotonic`, `clamp`. Defaults are `motion`, `effectTime`, `seconds`, `normalized`, the anchor min/max, the first anchor value, `false` and `hold`. `inputUnit` may be `seconds` or `normalized-duration`.
- With `monotonic: true`, descending anchors are rejected before the curve is built. `parameterKey: "transitionProgress"` is rejected: a pose track is a value curve, not a time warp.

`fromCurve` maps curve keys back to anchors: `stepped` → `hold`, `linear` → `linear`, and Bézier handles that match one of the three cubic control points within `1e-9` → that ease. Constant segments with flat handles map to `linear`. A Bézier segment with any other handles is rejected. The curve must use `inputUnit: "seconds"` and `clamp: "hold"`; normalized curves are not imported (convert to seconds first). The last anchor's easing is always `hold` because it has no outgoing segment. Values outside `[-10, 10]` are rejected.

Validation failures throw `TypeError` with an `Invalid motion anchors: ...` message before any descriptor is returned; the shared library is never mutated. Descriptors, anchor arrays and anchors are frozen.

Acceptance: `node --test scripts/test_motion_anchors.cjs` (15 tests: frozen library, golden pose data and samples per category, exact anchors, determinism and call order, boundary clamping, typed errors, no partial state, easing/primitive parity, exact curve conversion and round trips, extreme budgets, UMD global).

## Spine 4.2 key reduction (MOTION-M10)

`assets/template/src/motion-spine-reduce.js` (`FxMotionSpineReduce`, API version 1) reduces a sampled FxMotion primitive signal to Spine 4.2 timeline keys. It depends on `motion-core.js` and `motion-curve.js` and reuses `FxMotionCurve.convertPrimitive` for the primitive-to-Bézier math instead of reimplementing it.

Runtime-support review (pinned Spine 4.2.120): Spine 4.2 property timelines (`RotateTimeline`, `TranslateTimeline`, `ScaleTimeline`, `ShearTimeline`, `AlphaTimeline`, RGB/RGBA, attachment and deform timelines) store exactly three interpolation forms in `CurveTimeline`: linear, stepped and cubic Bézier. There is no native spring, elastic or physics curve interpolation for these properties. Bézier is stored as 18 floats per segment (nine interior points, ten linear intervals), so the runtime itself linearly approximates the cubic. Spine JSON curve control points are absolute times and absolute values, not fractions of the segment (verified against the vendored parser and application). A single-channel timeline (`rotate`, `alpha`) takes a four-number curve; a two-channel timeline (`translate`, `scale`, `shear`) takes eight numbers, four per channel, so a scalar reducer cannot fill both channels safely. `DrawOrder`, `Event`, `IK`, `Transform`, `PathConstraint` and `PhysicsConstraint` timelines have their own mix semantics and are not simple scalar property curves.

A spring/elastic signal is therefore reduced to a finite key sequence:

- **Bézier key approximation** (preferred): Hermite-derived cubic handles per segment, exact protected extrema, adaptive subdivision under the shared 64-key budget, and an analytic error bound. `spring` inputs reduce through the equivalent shared `followThrough` response (`fadeFraction: 0`) because both use the same `springResponse`.
- **Stepped sampling fallback**: when the signal oscillates faster than the key budget can resolve at the requested tolerance, each key holds its value until the next key. Protected times are seeded, remaining keys are placed at the worst hold-error locations, and the maximum hold error is reported rather than silently relaxing the tolerance.

API: `FxMotionSpineReduce.reduce(input, options)` with `options` exactly `{property, tolerance, keyBudget, protectedSeconds}`. `property` is `rotate` or `alpha` (the single-channel property timelines this scalar reducer can fill) and `keyBudget` is 2–64. `input` is the same primitive descriptor as `FxMotionCurve.convertPrimitive` (`elastic`, `followThrough`, `anticipation`, `breathing`) or a compiled `spring` descriptor (`schemaVersion`, `type`, `durationFrames`, `frequencyHz`, `dampingRatio`, `initialDisplacement`, `initialVelocity`).

The result is `{keys, diagnostics}`. Each key is `{time, value, curve?}` where `curve` is `"stepped"`, `[c1x, c1y, c2x, c2y]` (absolute times and values) or omitted for linear; the last key has no curve. `diagnostics` reports `mode` (`bezier`/`stepped`), `keyCount`, `keyBudget`, `requestedTolerance`, `errorBound`, `measuredMaxError`, `measuredSamples`, `withinTolerance`, `fallbackReason`, `extrema` and protected times. The Bézier error bound covers the exact cubic key curve; the runtime's ten-interval Bézier storage adds a small approximation that is measured against the vendored runtime in acceptance. This is numerical acceptance, not a visual/rendering certificate.

Acceptance: `node --test scripts/test_motion_spine_reduce.cjs` (spring/elastic reduction, extrema, budget, stepped fallback, runtime rotate resampling) plus the unchanged `node --test scripts/test_motion_spine42.cjs` pulse suite.

## Editor behavior

Use `FxCurveEditor.mount(root, {curve, onChange, onScrub, getFrameCount})`. Returned methods: `setCurve`, `getCurve`, `refresh`. UI state (selected key, pointer capture, frame-snap toggle, view transform, status text) **is not serialized**. Callbacks receive detached normalized snapshots. The editor invokes the synchronous `onChange(candidate)` acceptance boundary before publishing its local curve, selected key or preset name. A thrown error or explicit `false` rejects the edit; the graph and controls are restored from the prior accepted snapshot. An undefined return remains compatible. The host must validate/stage its own settings and report rejection rather than swallow it; the widget cannot roll back host mutations or asynchronous effects. The numerical schema and export format are unchanged.

Authoring tools: preset selection, Add/Copy/Delete key, Reset, numeric key frame/value, outgoing interpolation selection, numeric handle editing, SVG key/handle dragging and graph-click scrubbing. Frame snapping is `frame / durationFrames`, with 60 authoring frames per second. Screen and camera zoom never enter the public curve or bake math. The reusable editor maps arbitrary declared input/value ranges to SVG coordinates; distance curves use pixel positions, second-based curves snap to 1/60 second, and normalized curves snap to whole authoring frames. A nonmonotonic value-curve editor exposes Slow Decay, Pulse and Burst, while the timing-curve editor intentionally omits them.

Available pure presets: Linear, Ease In, Ease Out, Ease In/Out, Fast Attack, Slow Decay, Pulse, Burst. **Only increasing presets** are selectable for the Burn Lab's time-warp; decreasing/pulsing presets are valid as nonmonotonic **value curves** for later effect-specific editors, but cannot be silently applied to time-warp. This restriction is intentional.

## Acceptance / RED→GREEN

```sh
node scripts/test_curves.cjs
node scripts/test_motion_curve.cjs
node scripts/test_motion_curve_primitives.cjs
node scripts/test_curve_editor.cjs --html assets/Spine_Burn_Lab.html --backend webgl --output curve-webgl
node scripts/test_curve_editor.cjs --html assets/Spine_Burn_Lab.html --backend webgpu --output curve-webgpu
node scripts/smoke_editor.cjs --html assets/Spine_Burn_Lab.html --backend both --output curve-smoke
```

Numerical assertions cover all eight presets, deterministic endpoints/midpoints, steep/vertical Bézier handles, monotonic enforcement, invalid keys, duplicate frame positions, 30/60/120 FPS, and JSON round-trips. Browser integration asserts actual editable UI operations, real preview-vs-bake numerical parity across 40 frames, correct `sequence.json`, successful Node ESM imports from **both** developer ZIPs, and no network access.

Always preserve original PixiJS/spine-pixi-v8 pins, 60 FPS bake rules, exporter ZIP schema, offline sample/loading, alpha readback and smoke verifiers. Do not expand this first integration into spacing, emitters, gradients, or independent effect editors without their own approvals.
