# ICE-02 Ice Shatter — reference implementation

Issue [#35](https://github.com/maximsokal/pixi-spine-fx-lab/issues/35). Reference implementation accepted on real Chrome WebGL1/WebGL2/WebGPU with release evidence (38-check candidate report, 20 numerical witnesses, Vite developer builds, architecture gate). Build with `python scripts/build_ice_shatter_editor.py --output Ice_Shatter_Lab.html`; accept with `python scripts/test_ice_shatter_browser.py --html Ice_Shatter_Lab.html --backend <webgl1|webgl2|webgpu> --output <empty evidence dir>` then `python scripts/test_ice_shatter_release.py --report <dir>/candidate-report.json --output <dir>/release-report.json`. Visual review is an automated pixel audit, not a human visual pass. The sections below preserve the historical incremental evidence; the newest section supersedes earlier limitations.

`FxIceShatter.defaults()` returns the editable starter configuration. `compile(settings)` accepts exactly seed (signed int32), count (3–140), sizePx (3–45), speedPxPerSec (0–850), angularVelocityDegPerSec (0–720), gravityPxPerSec2 (0–1000), originX/Y (0–512), and staggerFrames (0–6). Count and stagger are integers. Each shard has a stable ID, a birth frame in [3,3+staggerFrames], velocity, initial rotation, signed angular velocity and three counterclockwise vertices centered on their centroid. The maximum vertex radius is sizePx/2. Indexed seed streams follow the existing Ground Impact pattern; motion and geometry controls do not consume a shared mutable random stream.

`sample(seconds)` accepts absolute authored time in [0,39/60] with frame-boundary canonicalization within 1 ns. Positions use analytic ballistic motion, positive gravity points down, and rotations are radians. No shard exists before its own birth or at frame 39. Visible shards use age-normalized linear starter size (1 → .85 at .75 → .3) and alpha (1 → .8 at .65 → 0) profiles; these are not yet editable FxCurves bindings. The reference emits fresh sample arrays and does not depend on frame rate or previous seeks. The input snapshot and compiled descriptors are immutable.

All fragments currently originate at the same point. This slice is not a fracture tessellation, a stress-crack renderer, an arc-length placement implementation, or a physically accurate shatter model. Separate fracture gap/jitter must use the shared spacing contract; independent large/fine shard, flash and mist layers, anchors, palette, adjustable curves, preview and both developer ZIPs/PNG bake still need integration. No Pixi/Spine API or runtime pin changed. No GPU, browser, visual or performance certification is claimed.

Focused numerical check: `node --test scripts/test_ice_shatter_core.cjs`.

## Authored fracture path and curves

`FxIceShatterAuthoring.compile(settings, authoring)` composes the unchanged numerical shard core with the existing `FxSpacing` and `FxCurves` implementations. The authoring object has exactly eight keys: `path`, `fractureGapPx`, `minGapPx`, `jitter`, `spacingCurve`, `expansion`, `size`, `alpha`. Use `defaults()` for a 300 px straight local fracture path centered on the origin, 10 px gap, 1 px minimum gap and zero jitter; `defaultCurve(key)` returns editable canonical curve data.

- The path uses the shared cubic path schema in origin-relative logical pixels. Placement is by true arc length with a maximum 0.25 px error budget; the first shard is at the first positive gap. Gap is 1–70 px, minimum gap 1–gap, jitter 0–0.45. Optional spacing curve (spacingPx, pathPosition, normalized-path, px, range 1–70) overrides scalar gap before jitter and clamping. Count is an exact requested count; a short or degenerate path throws rather than duplicating or silently dropping shards. Closed paths do not duplicate the seam. Increase path length or reduce count/gap if capacity is insufficient. Arc distance does not guarantee Euclidean separation on self-intersecting paths.
- Expansion (shardExpansion, effectTime, normalized-duration, multiplier, 0–1) is nondecreasing with endpoints 0 and 1. It scales velocity displacement at absolute authored time, not initial placement, gravity displacement, angular velocity, or birth times. It is an artistic position envelope rather than a physically integrated acceleration.
- Size (shardSize) and alpha (shardAlpha) use particleAge, normalized-lifetime, multiplier, 0–1. Linear, stepped and Bezier keys follow the shared curve contract. Alpha must end at zero; frame 39 always returns no visible shards. Curves use hold clamping.
- Compiled authoring and shard descriptors are frozen snapshots; `sample(seconds)` is stateless. Returned descriptors include local offsets and path distances; compiled metadata includes path length and arc error bound. Serialize settings and authoring separately for deterministic replay.

This is a numerical authoring slice, not a fracture renderer or a released effect. Default path and expansion interpretation are starter design decisions; no physical fracture or minimum Euclidean distance claim. Remaining work: stress-crack geometry, fine shards and mist/flash, anchors, palette, actual editor and preset integration, renderer, both developer exports, PNG baking and browser/visual acceptance. No baseline runtime or shared module was changed.

Focused suite: `node --test scripts/test_ice_shatter_core.cjs scripts/test_ice_shatter_authoring.cjs`. The seven authoring test bodies passed in isolated JavaScript execution against exact pinned repository source with an assertion/test shim; the six original tests passed in native Node. Native execution of the new suite was blocked by unavailable full checkout/shared dependency files. Do not treat this as GPU or full-repository acceptance.

## Independent layer composition

`FxIceShatterLayers.compile(settings, authoring, layerSettings)` combines the same authored large shards with cracks, fine shards, flash and optional mist. `defaults()` provides a version 1 layer preset. Stable ordered IDs: cracks, large, fine, flash, mist. Every layer owns enabled, visible, x/y logical offsets, signed int32 seed, delayFrames (0–39), opacity (0–1) and a shared FxColors palette. Disabled, hidden and zero-opacity layers emit no primitives and do not alter other layers. Default large seed offset is zero to preserve the previous numerical authoring result. The global clock remains 40 samples at i/60; delay shifts local time and does not extend the global duration. Frame 39 is transparent. Local frame boundaries are canonicalized within 1 ns after subtracting delay.

- **Cracks:** reveal the authored cubic fracture path by shared arc distance from frame 0 to 3, fade from 3 to 9. Up to 16 seeded secondary straight branches, lengths 2–80 logical px, trunk width .5–12 px. Branches attach to actual sampled trunk points and have independent reveal. Trunk uses up to 65 uniform samples plus branch attachment samples; this is a bounded polyline approximation, not an exact cubic stroke tessellation or physical fracture solver.
- **Large:** use the prior authored triangle geometry, ballistic motion, spacing and scalar curves. No second particle solver.
- **Fine:** shared FxSpacing custom temporal schedule from frame 3 through frame 21. Default 30/s, rate decays to zero; alternate interval mode defaults to 1/30 second with an increasing interval multiplier. Rate (0–100/s), interval (.01–1 s), jitter (0–.45) and both correctly bound editable curves are independent of travel speed. Only the selected frequency source affects the schedule. An event cap of 128 is enforced; excessive schedules throw. Fine shards reuse the main triangle generator and use independent seeded locations along the fracture path, size (1–8 px), speed (0–400 px/s), gravity (0–1000 px/s²). The read-only fineSchedule contains local authored birth times, excluding layer delay.
- **Flash:** one expanding radial descriptor during frames 3–8, radius 1–160 px. **Mist:** optional, up to 48 independently seeded expanding puffs, radius 1–60 px, with analytic drifting motion. Flash/mist are descriptors for future rendering, not shader or texture implementations.
- **Color:** shared straight RGBA palettes default to #E4FAFF → #72C8EA. Large/fine/mist sample normalized particle age; cracks/flash sample normalized effect time. Final opacity is palette alpha × authored alpha × layer opacity, clamped once. Every returned primitive has final straight `rgba`; no separate alpha field for the renderer to multiply again. The renderer must use rgba[3] as final opacity and allow Pixi to perform PMA.

Outputs are fresh arrays keyed by stable layer ID, with frozen configuration and immutable event metadata. The numerical budget is at most 334 descriptors (17 cracks, 140 large, 128 fine, one flash, 48 mist). All positions currently use the common world origin plus independent layer offsets; model-space/bone/slot transforms and editor/renderer integration are still pending. The defaults (frame windows, branch shape, radial flash and mist appearance) are editable starter artistic choices, not measured physical properties.

Focused verification: `node --test scripts/test_ice_shatter_core.cjs scripts/test_ice_shatter_authoring.cjs scripts/test_ice_shatter_layers.cjs`. Exact source executed in isolated V8 with test/assertion shim: 21/21 test bodies, 43,979 assertions. Two added regression scenarios failed on the initial candidate and passed after final fixes. Native Node 22.16.0 independently reproduced the local-clock formula missing 21/36 exact delayed birth boundaries; corrected formula passed all 36. Native full suite, full checkout, architecture, actual WebGL/WebGPU/PNG and ZIP integration NOT RUN. No release or issue completion claim.

## Pixi/Spine rendering adapter

`FxIceShatterRuntime.createRenderer({PIXI, world, host, behindHost, model, settings, authoring, layerSettings, bindings, quality})` consumes the existing numerical layer plan. Require the pinned PixiJS 8.22.0. The caller owns the application, Spine model, world and host containers. For actual behind/front ordering, the caller supplies separate identity-plane hosts on the corresponding sides of the Spine model. With the default shared host, both groups are appended to that host; no automatic Spine slot interleaving is claimed.

- `defaultBindings()` returns five stable layer bindings. Each has exactly `type` (world, skeleton, bone, slot), `name` (empty for world/skeleton; nonempty for bone/slot), `space` (world/local; world binding requires world), `rotation` in degrees (-360 to 360), and `placement` (front/behind). `normalizeBindings` validates and freezes this separate document. Binding settings do not change the previous numerical preset format.
- A world binding preserves the sampled world origin plus layer offset. A named anchor replaces the numerical common origin with its current logical-world position. Local offsets use the complete projected bone/model affine basis; world offsets remain logical-world pixels. Authored rotation pivots about the resulting layer origin, not the common origin. Local particle geometry uses positive uniform scale and X-axis orientation, not shear or reflected geometry. A missing/inactive named anchor hides that layer and reports its stable ID. No attachment anchor or slot-object insertion in this slice.
- The caller updates the Spine pose before `seek(seconds)`. Relative transforms use Pixi `world.toLocal(point, model)` so a camera applied above world cancels. The world and rendering hosts must share their logical coordinate plane. No camera transform or renderer ticker enters numerical timing.
- Cracks use native Pixi Graphics strokes, shards use closed filled triangles with straight tint and final opacity; flash and mist use offline 64x64 white premultiplied RGBA radial masks and native sprites. Outside the mask all channels are zero. Normal compositing only. Directional facet shading and visual tuning remain future work.
- Fixed per-layer pools use deterministic limits: low [17,35,32,1,12] (97 total), balanced [17,80,64,1,24] (186), high [17,140,128,1,48] (334), in cracks/large/fine/flash/mist order. Allocate only active layer capacity, no new views during seek. First visible descriptors are selected in stable sampled order when a cap is exceeded; report per-layer counts and dropped values. High preserves the full numerical budget. These are proposed quality settings, not measured performance targets.
- `configure({settings,authoring,layerSettings,bindings,quality})` stages a new pool, paints and attaches it before replacing the previous one. `seek` hides output after a failed draw, allowing a subsequent valid seek; `setModel` attempts rollback on failure. `destroy` releases owned views, graphics contexts, textures and containers without destroying caller model or hosts. `frame.sampled` is the original numerical sample (not the quality-filtered world geometry); `frame.counts`, `frame.dropped`, `frame.missing` report the renderer selection.

Verification: native Node 22.16.0 `node --test scripts/test_ice_shatter_runtime.cjs` passed 7/7 with renderer and numerical-boundary doubles. The separate `node scripts/test_ice_shatter_real_runtime.cjs` test bodies passed 2/2 with 6,592 assertions in isolated JavaScript against the exact pinned Pixi and Spine distributions, actual numerical modules, and a minimal DOM/test/assertion shim. Real CPU objects verified all 40 samples, graphics bounds, alpha, pools, cleanup, bone/slot transforms, camera invariance and missing-anchor recovery. Native execution of the latter suite and full checkout/architecture remain blocked by GitHub DNS access. No real GPU readback or browser performance claim. The adapter is not yet wired into a standalone HTML builder, session, UI, PNG bake or developer ZIP; these remain required for #35 acceptance.

## Standalone editor and export integration candidate

Build the Ice Shatter Lab outside the checkout:

```sh
python scripts/build_ice_shatter_editor.py --output /tmp/Ice_Shatter_Lab.html
```

The Python builder embeds the existing pinned PixiJS 8.22.0 and Spine 4.2.120 distributions, notices, declared Doctor head sample, shared curve/color editors and exact developer source texts. No CDN. The preview defaults to FX-only and frame 0; press Play or scrub. Load the embedded sample or select one JSON/SKEL, one atlas and every unique texture page. Existing Ground Impact loader, pose sampler and backend detection are reused unmodified. The editor exposes global shard controls, layer controls and anchor names, independent palette and editable SVG curves, the complete preset and cubic path JSON, quality, play/reset/scrub, backgrounds, actual backend, crop and export actions. Curve and palette editors use the shared engines. The geometry path is edited through JSON, not through a dedicated path viewport. Sample or user Spine asset and pose options are stored separately from the FX preset.

`FxIceShatterScene` normalizes the exact versioned configuration {schemaVersion,settings,authoring,layerSettings,bindings,quality}. The preview session uses the existing layer evaluator and Pixi renderer. The source is staged before replacing the old source, and rejected loads leave the old model and FX intact. Pose is evaluated before the FX clock, with shared fixed-step physics, and cleanup only affects owned objects. Backend switching stages a new session with the same configuration, source, pose and time. The actual renderer is disclosed; WebGPU can fall back via the reused backend selector. Manual WebGL1 selection is available.

`FxIceShatterExport.bake` uses the already existing Ground Impact isolated tiled readback by adapting its renderer factory to the Ice Shatter renderer. It writes exactly 40 untrimmed transparent RGBA8 PNGs at frameIndex/60, logical crop and full config to sequence.json, using the existing Shield PNG and ZIP codec. Cancellation and failures release the independent scene; no preview camera or renderer is reused. A visible Spine asset remains in the terminal frame; FX primitives themselves end at frame 39. The default crop is 512x512. WebGL readback is expected premultiplied and WebGPU tiled readback straight, as in the existing bake contract; no new GPU parity claim.

Both WebGL and WebGPU developer ZIPs include pinned browser distributions, licenses, editable JS modules, a preset snapshot, an offline example HTML and example.js with seek/play/pause/destroy. Original skeleton, atlas and page bytes are embedded in the example preset rather than fetched; preset.json is the separate editable snapshot, and the inline JSON drives the demo. The embedded asset budget is limited before base64 duplication; archive limits are enforced by the codec. No Vite/npm build or HTTP fetch is required for the packaged example, and no ESM conversion is claimed.

### Evidence and remaining acceptance

- Native isolated Python 3.13.5: `python scripts/test_ice_shatter_builder.py -v`, 3/3 fixture tests. Builder Git blob exactly matches the terminal-tested file. Source order, exact developer text, script escaping, embedded sample pages, pin drift, duplicate markers and missing modules tested. The fixture uses small stand-ins and the relevant existing build_editor helpers, not a full actual HTML build.
- `node scripts/test_ice_shatter_scene.cjs` test bodies executed in isolated V8 against actual vendored Pixi/Spine CPU objects, real layer modules, actual Ground Impact pose/loader contracts and actual Shield PNG/ZIP codec, with DOM/platform/assertion shims and injected source loader/readback. Four test bodies, 193 assertions, including 40 frames per backend label, source rollback, byte-preserving developer packages, PMA conversion, cancellation and cleanup. Synthetic readback/asset/package-source fixtures do not prove actual GPU pixels, actual Spine file decoding, or real extracted demo startup. The native full Node suite, full checkout, actual built HTML and extracted ZIP browser smoke, WebGL1/2/WebGPU pixel checks and architecture suite are NOT RUN.
- Machine-readable Blueprint registry still lacks Ice Shatter. Register only with a valid versioned Blueprint and matching router regression (current registry validator hard-codes the 34 existing entries). Do not mislabel this candidate a released reference. Attachment anchors, actual slot interleaving, graphical fracture-path editing, directional facet shading, real browser acceptance and GPU/export parity remain open. #35 stays open.

## Active attachment bindings and agent registration

The anchor binding now accepts type attachment with a nonempty slot and attachment name; the other four binding shapes remain backward compatible. Point attachment origin and local rotation come from the pinned Spine runtime. Region and deformed weighted mesh origins use the AABB center of current world vertices, as in the shared emitter contract; cap 65,536 scalar vertices. Offsets use the full projected local basis including point/region rotation, while particle geometry retains positive uniform scale. Wrong name, missing/inactive bone, unsupported type or nonfinite geometry hides only its layer. The editor exposes attachment slot and name, and preview/bake/developer use the same runtime. No slot-object insertion is claimed. The bake adapter now uses an explicit environment dependency list instead of enumerating the browser global object (avoids accessing unrelated window getters).

Real pinned Pixi/Spine CPU integration test bodies in isolated V8: old runtime 2/3 (new attachment case rejected), new runtime 3/3, 6,607 assertions. Real point, region, deformed weighted mesh, invalid name, oversized vertex buffer, inactive bone, camera invariance and independent unaffected layer verified. No terminal full checkout, real GPU, browser or archive startup claim.

The registry and ICE-02 backlog link now route to this document. Schema v1 only admits specification-only or verified reference-implementation; retain specification-only as a certification gate, following the established Falling Leaves candidate convention. Candidate build and export code are described in prose above. The machine metadata does not certify the candidate. Exact phrase Ice Shatter outranks the generic category word ice without suppressing explicit requests for both shatter and frost dissolve. Also demote the generic word projectile when an exact multiword effect matches: Energy Projectile no longer collides with Fireball Projectile; explicit two-effect requests still return ambiguous. Independent JavaScript checks against the complete 35-entry catalog: 52/52 existing route cases and new multilingual metadata checks. Native isolated Python: 5/5 targeted routing-body tests with a small keyword fixture (not the full router suite). Scene/export regression bodies: 5/5, 199 assertions in isolated V8; includes a throwing unrelated browser getter to verify the bake dependency list and Spine namespace forwarding. Full Python catalog/backlog suites, architecture, and actual GPU remain NOT RUN. Remaining: real browser/GPU/export acceptance, graphical fracture editing, slot insertion and artistic facet shading.

## Machine-readable Blueprint

```json
{
  "blueprintSchemaVersion": 1,
  "effectId": "fx.ice.ice-shatter",
  "effectVersion": "0.1.0",
  "presetSchemaVersion": 1,
  "category": "ice",
  "styles": [
    "crystalline",
    "stylized",
    "icy"
  ],
  "visualGoal": "A fracture line reveals before seeded angular ice shards scatter and fade; optional flash and fine splinters and mist remain independently authored.",
  "phases": [
    {
      "id": "start",
      "at": 0,
      "look": "FX transparent"
    },
    {
      "id": "stress",
      "at": 0.05128205128205128,
      "look": "Growing fracture lines"
    },
    {
      "id": "burst",
      "at": 0.23076923076923078,
      "look": "Large and fine angular shards; expanding flash around birth"
    },
    {
      "id": "scatter",
      "at": 0.6153846153846154,
      "look": "Ballistic shards fade; optional soft mist"
    },
    {
      "id": "end",
      "at": 1,
      "look": "FX transparent; original Spine pose remains if visible"
    }
  ],
  "layers": [
    {
      "id": "cracks",
      "kind": "geometry",
      "position": "front or behind, independently selected",
      "purpose": "Growing fracture path and branches"
    },
    {
      "id": "large",
      "kind": "particles",
      "position": "front or behind, independently selected",
      "purpose": "Seeded large triangles"
    },
    {
      "id": "fine",
      "kind": "particles",
      "position": "front or behind, independently selected",
      "purpose": "Independently timed small fragments"
    },
    {
      "id": "flash",
      "kind": "geometry",
      "position": "front or behind, independently selected",
      "purpose": "Radial flash"
    },
    {
      "id": "mist",
      "kind": "particles",
      "position": "front or behind, independently selected",
      "purpose": "Optional radial frost puffs"
    }
  ],
  "emitterAnchors": [
    {
      "id": "cracks",
      "space": "world/local/Spine skeleton/bone/slot/active attachment",
      "onMissing": "hide-only-this-layer"
    },
    {
      "id": "large",
      "space": "world/local/Spine skeleton/bone/slot/active attachment",
      "onMissing": "hide-only-this-layer"
    },
    {
      "id": "fine",
      "space": "world/local/Spine skeleton/bone/slot/active attachment",
      "onMissing": "hide-only-this-layer"
    },
    {
      "id": "flash",
      "space": "world/local/Spine skeleton/bone/slot/active attachment",
      "onMissing": "hide-only-this-layer"
    },
    {
      "id": "mist",
      "space": "world/local/Spine skeleton/bone/slot/active attachment",
      "onMissing": "hide-only-this-layer"
    }
  ],
  "parameters": [
    {
      "key": "seed",
      "type": "integer",
      "default": 7311,
      "unit": "int32",
      "controlGroup": "Advanced",
      "exportPath": "settings.seed",
      "min": -2147483648,
      "max": 2147483647,
      "step": 1
    },
    {
      "key": "count",
      "type": "integer",
      "default": 25,
      "unit": "shards",
      "controlGroup": "Geometry",
      "exportPath": "settings.count",
      "min": 3,
      "max": 140,
      "step": 1
    },
    {
      "key": "sizePx",
      "type": "number",
      "default": 14,
      "unit": "px",
      "controlGroup": "Geometry",
      "exportPath": "settings.sizePx",
      "min": 3,
      "max": 45,
      "step": 0.1
    },
    {
      "key": "speedPxPerSec",
      "type": "number",
      "default": 220,
      "unit": "px/s",
      "controlGroup": "Motion",
      "exportPath": "settings.speedPxPerSec",
      "min": 0,
      "max": 850,
      "step": 1
    },
    {
      "key": "angularVelocityDegPerSec",
      "type": "number",
      "default": 170,
      "unit": "deg/s",
      "controlGroup": "Motion",
      "exportPath": "settings.angularVelocityDegPerSec",
      "min": 0,
      "max": 720,
      "step": 1
    },
    {
      "key": "gravityPxPerSec2",
      "type": "number",
      "default": 300,
      "unit": "px/s²",
      "controlGroup": "Motion",
      "exportPath": "settings.gravityPxPerSec2",
      "min": 0,
      "max": 1000,
      "step": 1
    },
    {
      "key": "originX",
      "type": "number",
      "default": 256,
      "unit": "px",
      "controlGroup": "Geometry",
      "exportPath": "settings.originX",
      "min": 0,
      "max": 512,
      "step": 1
    },
    {
      "key": "originY",
      "type": "number",
      "default": 256,
      "unit": "px",
      "controlGroup": "Geometry",
      "exportPath": "settings.originY",
      "min": 0,
      "max": 512,
      "step": 1
    },
    {
      "key": "staggerFrames",
      "type": "integer",
      "default": 6,
      "unit": "frames",
      "controlGroup": "Timing",
      "exportPath": "settings.staggerFrames",
      "min": 0,
      "max": 6,
      "step": 1
    }
  ],
  "controlGroups": [
    "Geometry",
    "Motion",
    "Timing",
    "Advanced"
  ],
  "requiredContracts": [
    "parameters",
    "curves",
    "spacing",
    "emitters",
    "colors",
    "timeline"
  ],
  "curves": [
    {
      "id": "expansion",
      "key": "expansion",
      "domain": "effectTime",
      "contract": "curves"
    },
    {
      "id": "size",
      "key": "size",
      "domain": "particleAge",
      "contract": "curves"
    },
    {
      "id": "alpha",
      "key": "alpha",
      "domain": "particleAge",
      "contract": "curves"
    },
    {
      "id": "spacingCurve",
      "key": "spacingCurve",
      "domain": "pathPosition",
      "contract": "curves"
    },
    {
      "id": "rateCurve",
      "key": "rateCurve",
      "domain": "emitterTime",
      "contract": "curves"
    },
    {
      "id": "intervalCurve",
      "key": "intervalCurve",
      "domain": "emitterTime",
      "contract": "curves"
    }
  ],
  "spacing": {
    "enabledByDefault": true,
    "contract": "spacing",
    "modes": [
      "even",
      "rate",
      "interval"
    ],
    "note": "Fracture gap 10px; path length and count must fit; minimum gap and seeded jitter, independently authored fine rate/interval. Additional authoring fields are in the separate versioned authoring and layerSettings sections, not settings."
  },
  "palettes": [
    {
      "id": "cracksPalette",
      "key": "cracksPalette",
      "domain": "effectTime",
      "contract": "colors"
    },
    {
      "id": "largePalette",
      "key": "largePalette",
      "domain": "particleAge",
      "contract": "colors"
    },
    {
      "id": "finePalette",
      "key": "finePalette",
      "domain": "particleAge",
      "contract": "colors"
    },
    {
      "id": "flashPalette",
      "key": "flashPalette",
      "domain": "effectTime",
      "contract": "colors"
    },
    {
      "id": "mistPalette",
      "key": "mistPalette",
      "domain": "particleAge",
      "contract": "colors"
    }
  ],
  "rng": {
    "policy": "seeded-per-instance",
    "seedParameter": "seed",
    "streamPolicy": "Independent stable layer and primitive seeds"
  },
  "rendering": {
    "approach": "composition",
    "strategy": "Candidate native Pixi Graphics triangles and crack strokes, procedural PMA radial sprites",
    "backends": [
      "webgl1",
      "webgl2",
      "webgpu"
    ],
    "runtimePins": {
      "pixi": "8.22.0",
      "spine": "4.2.120"
    },
    "fallback": "WebGPU to WebGL2/WebGL1; actual backend reported; real GPU acceptance pending",
    "shaderStatus": "No custom shader; CPU object verification only"
  },
  "qualityBudgets": {
    "low": {
      "primitives": 97
    },
    "balanced": {
      "primitives": 186
    },
    "high": {
      "primitives": 334
    }
  },
  "tests": {
    "verified": true,
    "evidence": [
      "scripts/ice_shatter_witnesses.cjs",
      "scripts/test_ice_shatter_authoring.cjs",
      "scripts/test_ice_shatter_core.cjs",
      "scripts/test_ice_shatter_editor.cjs",
      "scripts/test_ice_shatter_layers.cjs",
      "scripts/test_ice_shatter_path_edit.cjs",
      "scripts/test_ice_shatter_real_runtime.cjs",
      "scripts/test_ice_shatter_runtime.cjs",
      "scripts/test_ice_shatter_scene.cjs",
      "scripts/test_ice_shatter_builder.py",
      "scripts/test_ice_shatter_browser.py",
      "scripts/test_ice_shatter_release.py"
    ],
    "required": [
      "Numeric schedule and arc spacing; independent layers and anchor semantics",
      "Real backend GPU visual/readback, transparent/light/dark backgrounds and camera-invariant PNG",
      "Both developer demos launch offline and reproduce authored settings"
    ]
  },
  "outOfScope": [
    "Physical fracture solver",
    "Spine slot-object interleaving in current candidate",
    "MP4 export"
  ],
  "exportMapping": {
    "presetSchemaVersion": 1,
    "settingsRoot": "settings",
    "parameterMap": {
      "seed": "settings.seed",
      "count": "settings.count",
      "sizePx": "settings.sizePx",
      "speedPxPerSec": "settings.speedPxPerSec",
      "angularVelocityDegPerSec": "settings.angularVelocityDegPerSec",
      "gravityPxPerSec2": "settings.gravityPxPerSec2",
      "originX": "settings.originX",
      "originY": "settings.originY",
      "staggerFrames": "settings.staggerFrames"
    },
    "preview": "Ice_Shatter_Lab.html standalone offline artist editor built by scripts/build_ice_shatter_editor.py",
    "pngBake": "FxIceShatterExport bake: isolated 512x512 straight-rgba8 40-frame sequence",
    "developerZip": "FxIceShatterExport.developer(webgl/webgpu) Vite projects, pinned Pixi8.22.0, Spine4.2.120 and Vite7.1.12",
    "invariant": "Machine lifecycle gate remains specification-only until GPU acceptance; candidate source and actual config shape documented above."
  },
  "migration": {
    "from": [],
    "unknownVersion": "reject",
    "policy": "No implicit version migration"
  },
  "implementation": {
    "status": "reference-implementation",
    "sourceFiles": [
      "assets/ice-shatter/src/shatter-core.js",
      "assets/ice-shatter/src/shatter-scene.js",
      "assets/ice-shatter/src/shatter-runtime.js",
      "assets/ice-shatter/src/shatter-layers.js",
      "assets/ice-shatter/src/shatter-authoring.js",
      "assets/ice-shatter/src/shatter-path-edit.js",
      "assets/ice-shatter/src/shatter-editor.js",
      "assets/ice-shatter/src/shatter-export.js",
      "assets/ice-shatter/src/ui.html",
      "scripts/build_ice_shatter_editor.py",
      "scripts/ice_shatter_witnesses.cjs"
    ],
    "notes": "Real editor/PNG/GPU/demo runs in Chrome WebGL1/WebGL2/WebGPU on a physical NVIDIA RTX 5060: all five blueprint phases measured, exact loop seam, fringe-free straight-alpha 40-frame export, 20 numerical witnesses (9 parameters, 5 layers, XY offset, fine-frequency mode, seam, extremes) and both offline Vite developer builds. Visual review is an automated pixel audit; a human visual pass and physical-device performance are not claimed."
  }
}
```

## Fracture authoring panel

The offline editor now has an SVG cubic path panel instead of requiring full-preset JSON for every fracture adjustment. It uses the same v1 authoring path and no alternate geometry format. The selected cubic exposes four draggable control points and keyboard-accessible X/Y fields, closed/open state, shape-preserving midpoint subdivision, and fit-to-path. Moving an endpoint translates its adjacent handles, and preserves the joined neighbor (including an explicit closed seam). The geometry helper is editor-only; developer packages retain the committed authoring data and existing evaluator, without adding editor dependencies.

The default 300 px path and 10 px gap fit 30 large shards. The artist can draft count, gap, minimum gap, jitter and path together; they are not silently adjusted. Apply is disabled if an active large layer exceeds capacity or validation fails. The diagnostic uses the exact shared placement routine, the same combined global/layer seed and spacing curve, and the existing 140-shard limit. Preview points represent the requested prefix of that deterministic placement. For example count 140 and gap 2 px can be applied together on the default path. Changes remain local to the draft until a valid Apply; Discard restores the committed configuration. Other editor control refreshes may discard the draft, as indicated in the panel. SVG is origin-relative logical pixels, not a camera-dependent scene coordinate. Closed paths use the shared closure policy; no new interpolation or automatic path stretching.

Evidence: native Node 22.16.0 in isolated container, `node --test scripts/test_ice_shatter_path_edit.cjs` 5/5, exact source/test Git blob hashes verified; midpoint shape checked at 101 cubic samples. Actual numerical dependency test bodies in isolated V8: original authoring RED 7/8 (missing capacity API), candidate 8/8 with 160 assertions, including seed/jitter consistency, exact prefix and full count 140. Actual editor + numerical modules, DOM/session doubles: 2/2 test bodies, 24 assertions, atomic apply, initial lock transition, rejected count, split/discard, pointer drag and cancellation. New native test entry `node scripts/test_ice_shatter_editor.cjs`. Builder script order and fixture expectations updated so editor-only helper is loaded before editor and omitted from developer source map. Full native checkout/architecture/builder/browser/GPU remain NOT RUN; git ls-remote from isolated container still fails DNS. No slot-object interleaving or directional facet shading added in this slice. Issue #35 stays open.
