# ICE-02 Ice Shatter — deterministic shard CPU reference

Issue [#35](https://github.com/maximsokal/pixi-spine-fx-lab/issues/35). This is a numerical candidate, not an implemented editor or renderer.

`FxIceShatter.defaults()` returns the editable starter configuration. `compile(settings)` accepts exactly seed (signed int32), count (3–140), sizePx (3–45), speedPxPerSec (0–850), angularVelocityDegPerSec (0–720), gravityPxPerSec2 (0–1000), originX/Y (0–512), and staggerFrames (0–6). Count and stagger are integers. Each shard has a stable ID, a birth frame in [3,3+staggerFrames], velocity, initial rotation, signed angular velocity and three counterclockwise vertices centered on their centroid. The maximum vertex radius is sizePx/2. Indexed seed streams follow the existing Ground Impact pattern; motion and geometry controls do not consume a shared mutable random stream.

`sample(seconds)` accepts absolute authored time in [0,39/60] with frame-boundary canonicalization within 1 ns. Positions use analytic ballistic motion, positive gravity points down, and rotations are radians. No shard exists before its own birth or at frame 39. Visible shards use age-normalized linear starter size (1 → .85 at .75 → .3) and alpha (1 → .8 at .65 → 0) profiles; these are not yet editable FxCurves bindings. The reference emits fresh sample arrays and does not depend on frame rate or previous seeks. The input snapshot and compiled descriptors are immutable.

All fragments currently originate at the same point. This slice is not a fracture tessellation, a stress-crack renderer, an arc-length placement implementation, or a physically accurate shatter model. Separate fracture gap/jitter must use the shared spacing contract; independent large/fine shard, flash and mist layers, anchors, palette, adjustable curves, preview and both developer ZIPs/PNG bake still need integration. No Pixi/Spine API or runtime pin changed. No GPU, browser, visual or performance certification is claimed.

Focused numerical check: `node --test scripts/test_ice_shatter_core.cjs`.
