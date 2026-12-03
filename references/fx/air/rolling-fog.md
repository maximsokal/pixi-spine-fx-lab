# AIR-04 — Rolling Fog

**Status:** reference implementation accepted on real Chrome WebGL1/WebGL2/WebGPU with release evidence (parameter witnesses, phase pixel audit, Vite developer builds, architecture gate). [Issue #26](https://github.com/maximsokal/pixi-spine-fx-lab/issues/26).

Build the independent editor from the full repository with `python scripts/build_rolling_fog_editor.py --output Rolling_Fog_Lab.html`. Numerical field, wisp, scene, runtime, editor, PNG bake and developer ZIP sources live under `assets/rolling-fog/src/`. Accepted with `python scripts/test_fog_browser.py --html Rolling_Fog_Lab.html --backend <webgl1|webgl2|webgpu> --output <empty evidence dir>` followed by `python scripts/test_fog_release.py --report <evidence dir>/candidate-report.json --output <evidence dir>/release-report.json`. The phase PNGs are reviewed by the release script's pixel audit, not by a human visual pass.

The existing CPU modules `assets/rolling-fog/src/fog-field.js` and `fog-scene.js` provide deterministic periodic noise, independent banks and straight RGBA sampling. The default preset has four layer slots (three enabled). The layer count is the length of `settings.layers` (1–8), not a second scalar setting. The maximum alpha applies per layer before source-over composition; combined alpha can be higher. The non-world anchor resolver must return the final world pose; missing anchors hide only their layer. The loop defaults to 120 frames at 60 FPS; one-shot requires 40 frames and is transparent at 39/60 s.

The following Blueprint declares the intended remaining editor contract. Bank density and vertical falloff now use the shared FxCurves evaluator through `settings.appearance.fogDensityCurve` and `settings.appearance.verticalFalloffCurve`. New presets enable both curves; older v1 presets without `appearance` normalize to `appearance: null` and preserve their original look. Density scales bank opacity, not flow speed. Loop density must have equal endpoints and no stepped jump at the seam. Optional `settings.appearance.bankPalette` uses FxColors and overrides bank RGB and alpha; `null` preserves each layer’s RGB. Natural, Stylized and Magical bank palettes use the effectTime domain, sampled forward then backward in a loop and forward in a one-shot. Optional `settings.wisps` enables particle wisps only in enabled tendril layers; missing or null preserves earlier presets. The default is null. `FxFogWisps.defaults()` provides 12 events/s, 25 logical px mean spacing, 48-frame lifetime, Even/Random/Clustered placement, seeded spacing jitter, optional physical `spacingCurve`, editable particle-age alpha and RGBA palette. The existing density curve drives actual spawn timestamps through FxSpacing, independently of flow speed and arc-length placement. Each layer uses a bounded local cubic path (not yet editable), and seeds include its stable ID. Lifetimes are capped at one loop period; one-shot is causal in local time and globally transparent at the terminal frame. Up to 512 scheduled events per layer and 1024 sites; over-budget presets are rejected, not truncated. `wispSchedule(id)` exposes actual event timestamps and distances, and `frameAt(t).wispParticles(id)` returns local-space ellipse primitives. The same CPU RGBA oracle composites them above their owning bank. `fog-runtime.js` now provides a Pixi texture adapter with two owned 512×512 logical surfaces, far banks behind the identity stage-owned Spine host and near/tendril banks in front. Array order is preserved within each group; far/near group order takes priority across the host. Low/Balanced/High select 128/256/512 samples per axis per surface (two surfaces maximum). Both use the same CPU raster oracle, straight RGBA upload through CanvasSource, and the actual renderer name is exposed separately from `generation: cpu-rgba`. The adapter resolves skeleton, bone, slot and supported point/vertex attachment anchors in stage-local coordinates; local offsets and rotation follow the model/bone basis, world offsets and rotation use stage axes. Unresolved anchors are hidden with diagnostics. It is a CPU-generated texture fallback, not a procedural GPU shader; actual browser/GPU/Spine acceptance and dynamic crop outside the fixed 512×512 region remain pending. The offline editor candidate is assembled by `python scripts/build_rolling_fog_editor.py --output /path/rolling-fog.html`. It offers authored frame seek/play, quality/backend selection, background and CSS zoom, scalar field controls, layer copy/reorder/remove/toggles, optional palettes/wisps, strict complete JSON preset import/export, and offline Spine 4.2 setup-pose asset loading. Preset envelope is `{schemaVersion:1,effectId:"fx.air.rolling-fog",quality,settings}`. Detailed curves, anchors and spacing are editable as JSON. `fog-layer-ui.js` also exposes an atomic layer details form for kind, independent seed, width, height multiplier, RGB, world/skeleton/bone/slot/attachment anchor, space and anchor XY/rotation. Bone and slot suggestions use the current skeleton; attachment suggestions use the currently active attachment in the selected slot; inactive or absent targets can be typed without being silently replaced. Changing anchor type retains numeric offsets (it does not preserve the visual world position), and a world anchor canonicalizes space to world. Invalid values are rejected before changing settings. Graphical curve and RGBA palette controls are now wired through `fog-controls.js` and the existing shared SVG curve editor and color UI. Density and vertical falloff, optional wisp alpha and physical spacing curve, bank and particle-age gradients are editable; rejected curve mutations restore the prior accepted curve. Loop density endpoints are linked, wisp alpha endpoints must remain zero. Independent wisp rate, mean spacing, placement mode, jitter and lifetime have scalar controls. Authoring callbacks update the canonical preset via the existing session, not a separate UI-owned effect. Native callback tests use UI/session doubles; browser pointer, actual rendering and full builder acceptance remain pending. `fog-pose.js` adds skin/animation selection and a deterministic fixed 60 FPS Spine update clock for editor, developer demos and isolated PNG bake. On rewind, loop wrap, skin/animation or mode changes, reset tracks, setup pose and physics, then replay authored frames. This is an intentional effect-period reset; Spine animation continuity at a nonmatching loop duration is not guaranteed. Asset pose selection is stored in developer manifest, not the effect-only preset. PNG export loads a separate Spine model and records per-frame anchor poses when assets are present; the static snapshot path remains for fog-only use. Developer ZIP candidates for WebGL and WebGPU are generated by `fog-developer.js` using the current preset, selected Spine files, the same embedded runtime/curve/spacing sources and pinned PixiJS 8.22.0, Spine 4.2.120 and Vite 7.1.12. The archives contain importable ESM wrappers, offline HTTP demo with bundled vendor scripts, Vite example, license notices and manifest. Original atlas texture keys are retained in metadata; physical archive paths use numbered safe names. The demo reuses the editor asset loader and pose clock, rejects a renderer mismatch and reports CPU-generated RGBA. The ESM graph and ZIP writer were tested with fixture source modules, not a real browser or Vite build. PNG export candidate uses `fog-export.js`, the same frame evaluator and far/near raster groups as preview, then straight-alpha source-over into one effect-only PNG per authored frame. The exact existing Blizzard PNG and ZIP codecs are embedded unchanged. Resolution follows selected quality (128/256/512 px); logical crop is always 512×512. Non-world anchor poses are resolved per authored frame using an isolated model when assets are present; fog-only export keeps a static snapshot. Unresolved anchors remain hidden. Metadata includes settings, quality, frame times, anchor snapshots and CPU generation. The encoder limits total PNG data to 192 MiB; the ZIP writer limits the package to 256 MiB. Cancellation rejects the result before download. Preview playback is temporarily paused and resumed if previously active. CPU export is not a GPU framebuffer capture, and exact browser preview-to-PNG parity has not been certified. Builder fixture checks are not actual browser acceptance. The CPU raster is bounded to 512×512; proposed quality resolutions are samples per axis, not a certified performance profile. Preserve the existing Pixi and Spine pins and independent specialized editors. Do not advertise a working standalone editor until real acceptance passes.

## Machine-checkable Blueprint

```json
{
  "blueprintSchemaVersion": 1,
  "effectId": "fx.air.rolling-fog",
  "effectVersion": "0.1.0",
  "presetSchemaVersion": 1,
  "category": "air",
  "styles": [
    "natural",
    "stylized",
    "magical"
  ],
  "visualGoal": "Soft drifting low-contrast fog banks with transparent edges and an optional thin tendril.",
  "phases": [
    {
      "id": "start",
      "at": 0,
      "look": "Loop starts with existing fog; one-shot starts transparent"
    },
    {
      "id": "thicken",
      "at": 0.4,
      "look": "Visible soft fog with independently moving banks"
    },
    {
      "id": "end",
      "at": 1,
      "look": "Periodic seam or transparent one-shot terminal"
    }
  ],
  "layers": [
    {
      "id": "far-bank",
      "kind": "geometry",
      "position": "behind",
      "purpose": "Far fog bank"
    },
    {
      "id": "far-bank-2",
      "kind": "geometry",
      "position": "behind",
      "purpose": "Second far fog bank"
    },
    {
      "id": "near-bank",
      "kind": "geometry",
      "position": "front",
      "purpose": "Near fog bank"
    },
    {
      "id": "tendril",
      "kind": "geometry",
      "position": "front",
      "purpose": "Optional thin tendril, disabled by default"
    }
  ],
  "emitterAnchors": [
    {
      "id": "far-bank",
      "space": "world/local/Spine",
      "onMissing": "hide-only-this-layer"
    },
    {
      "id": "far-bank-2",
      "space": "world/local/Spine",
      "onMissing": "hide-only-this-layer"
    },
    {
      "id": "near-bank",
      "space": "world/local/Spine",
      "onMissing": "hide-only-this-layer"
    },
    {
      "id": "tendril",
      "space": "world/local/Spine",
      "onMissing": "hide-only-this-layer"
    }
  ],
  "parameters": [
    {
      "key": "flowSpeed",
      "type": "number",
      "default": 18,
      "unit": "logical-pixels-per-second",
      "controlGroup": "Motion",
      "exportPath": "settings.flowSpeed",
      "min": 0,
      "max": 100,
      "step": 1
    },
    {
      "key": "noiseScale",
      "type": "number",
      "default": 0.012,
      "unit": "inverse-logical-pixels",
      "controlGroup": "Fog",
      "exportPath": "settings.noiseScale",
      "min": 0.002,
      "max": 0.08,
      "step": 0.001
    },
    {
      "key": "maximumAlpha",
      "type": "number",
      "default": 0.45,
      "unit": "normalized",
      "controlGroup": "Fog",
      "exportPath": "settings.maximumAlpha",
      "min": 0,
      "max": 0.9,
      "step": 0.01
    },
    {
      "key": "softness",
      "type": "number",
      "default": 0.85,
      "unit": "normalized",
      "controlGroup": "Fog",
      "exportPath": "settings.softness",
      "min": 0,
      "max": 1,
      "step": 0.01
    },
    {
      "key": "height",
      "type": "number",
      "default": 100,
      "unit": "logical-pixels",
      "controlGroup": "Fog",
      "exportPath": "settings.height",
      "min": 15,
      "max": 400,
      "step": 1
    },
    {
      "key": "seed",
      "type": "integer",
      "default": 217,
      "unit": "int32",
      "controlGroup": "Advanced",
      "exportPath": "settings.seed",
      "min": -2147483648,
      "max": 2147483647,
      "step": 1
    },
    {
      "key": "durationFrames",
      "type": "integer",
      "default": 120,
      "unit": "frames-at-60fps",
      "controlGroup": "Timing",
      "exportPath": "settings.durationFrames",
      "min": 1,
      "max": 3600,
      "step": 1
    },
    {
      "key": "mode",
      "type": "enum",
      "default": "loop",
      "unit": "mode",
      "controlGroup": "Timing",
      "exportPath": "settings.mode",
      "choices": [
        "loop",
        "oneShot"
      ]
    }
  ],
  "controlGroups": [
    "Fog",
    "Motion",
    "Advanced",
    "Timing"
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
      "id": "fog-density",
      "key": "fogDensityCurve",
      "domain": "effectTime",
      "contract": "curves",
      "keys": [
        [
          0,
          0.35
        ],
        [
          0.4,
          0.8
        ],
        [
          1,
          0.35
        ]
      ]
    },
    {
      "id": "vertical-falloff",
      "key": "verticalFalloffCurve",
      "domain": "pathPosition",
      "contract": "curves",
      "keys": [
        [
          0,
          0
        ],
        [
          0.35,
          1
        ],
        [
          0.8,
          0.6
        ],
        [
          1,
          0
        ]
      ]
    },
    {
      "id": "wisp-alpha",
      "key": "wispAlphaCurve",
      "domain": "particleAge",
      "contract": "curves",
      "keys": [
        [
          0,
          0
        ],
        [
          0.25,
          1
        ],
        [
          1,
          0
        ]
      ]
    }
  ],
  "spacing": {
    "contract": "spacing",
    "modes": [
      "even",
      "random",
      "clustered"
    ],
    "meanSpacingPx": 25,
    "note": "Optional tendril wisp CPU schedule uses independent temporal rate and arc-length placement; renderer and UI pending."
  },
  "palettes": [
    {
      "id": "natural-fog",
      "key": "palette",
      "domain": "particleAge",
      "contract": "colors",
      "stops": [
        [
          0,
          "#CED3DB",
          1
        ],
        [
          1,
          "#818D9D",
          1
        ]
      ]
    }
  ],
  "rng": {
    "policy": "seeded-per-instance",
    "seedParameter": "seed",
    "streamPolicy": "Stable layer ID and seed; no global random state"
  },
  "rendering": {
    "approach": "composition",
    "strategy": "Bounded independently transformed noise fields; CPU reference exists, Pixi adapter pending.",
    "backends": [
      "webgl1",
      "webgl2",
      "webgpu"
    ],
    "runtimePins": {
      "pixi": "8.22.0",
      "spine": "4.2.120"
    },
    "fallback": "Report actual backend; no silent fallback claims",
    "shaderStatus": "not implemented or tested"
  },
  "qualityBudgets": {
    "low": {
      "layers": 8,
      "fieldSamplesPerAxis": 128
    },
    "balanced": {
      "layers": 8,
      "fieldSamplesPerAxis": 256
    },
    "high": {
      "layers": 8,
      "fieldSamplesPerAxis": 512
    }
  },
  "tests": {
    "verified": true,
    "evidence": [
      "scripts/fog_witnesses.cjs",
      "scripts/test_fog_appearance.cjs",
      "scripts/test_fog_blueprint.cjs",
      "scripts/test_fog_controls.cjs",
      "scripts/test_fog_developer.cjs",
      "scripts/test_fog_editor.cjs",
      "scripts/test_fog_export.cjs",
      "scripts/test_fog_field.cjs",
      "scripts/test_fog_layers.cjs",
      "scripts/test_fog_pose.cjs",
      "scripts/test_fog_runtime.cjs",
      "scripts/test_fog_scene.cjs",
      "scripts/test_fog_wisps.cjs",
      "scripts/test_fog_builder.py",
      "scripts/test_fog_browser.py",
      "scripts/test_fog_release.py"
    ],
    "required": [
      "Independent layer transforms, seeds, toggles, and missing anchor behavior",
      "Actual rate and arc-length spacing witnesses",
      "Loop continuity and transparent 40-frame one-shot terminal",
      "Editable curves and palettes with preset round-trip",
      "Real backend and camera-invariant straight-alpha PNG",
      "Both offline developer ZIPs and independent visible-pixel acceptance"
    ]
  },
  "outOfScope": [
    "3D volumetric fog",
    "Global screen overlay",
    "Automatic runtime upgrades"
  ],
  "exportMapping": {
    "presetSchemaVersion": 1,
    "settingsRoot": "settings",
    "parameterMap": {
      "flowSpeed": "settings.flowSpeed",
      "noiseScale": "settings.noiseScale",
      "maximumAlpha": "settings.maximumAlpha",
      "softness": "settings.softness",
      "height": "settings.height",
      "seed": "settings.seed",
      "durationFrames": "settings.durationFrames",
      "mode": "settings.mode"
    },
    "preview": "Rolling_Fog_Lab.html standalone offline artist editor built by scripts/build_rolling_fog_editor.py",
    "pngBake": "FxFogExport.bake() isolated 512x512 straight-rgba8 120f loop or 40f one-shot",
    "developerZip": "FxFogDeveloper.packageEntries(webgl/webgpu), pinned Pixi8.22.0, Spine4.2.120 and Vite7.1.12"
  },
  "migration": {
    "from": [],
    "unknownVersion": "reject"
  },
  "implementation": {
    "status": "reference-implementation",
    "sourceFiles": [
      "assets/rolling-fog/src/fog-field.js",
      "assets/rolling-fog/src/fog-wisps.js",
      "assets/rolling-fog/src/fog-scene.js",
      "assets/rolling-fog/src/fog-runtime.js",
      "assets/rolling-fog/src/fog-export.js",
      "assets/rolling-fog/src/fog-developer.js",
      "assets/rolling-fog/src/fog-pose.js",
      "assets/rolling-fog/src/fog-controls.js",
      "assets/rolling-fog/src/fog-layer-ui.js",
      "assets/rolling-fog/src/ui.html",
      "scripts/build_rolling_fog_editor.py",
      "scripts/fog_witnesses.cjs"
    ],
    "notes": "Real editor/PNG/GPU/demo runs in Chrome WebGL1/WebGL2/WebGPU on a physical NVIDIA RTX 5060: exact loop seam, fringe-free straight-alpha frames, short PNG sequence, 17 numerical witnesses (8 parameters, 4 independent layers, XY offset, wisp rate/spacing, spatial modes, seam, flow extremes) and both offline Vite developer builds. Visual review is an automated pixel audit; a human visual pass and physical-device performance are not claimed."
  }
}
```
