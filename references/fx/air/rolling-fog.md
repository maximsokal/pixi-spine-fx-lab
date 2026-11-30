# AIR-04 — Rolling Fog

Issue [#26](https://github.com/maximsokal/pixi-spine-fx-lab/issues/26). Implementation candidate; acceptance pending.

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
    "verified": false,
    "evidence": [],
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
    "preview": "not-implemented",
    "pngBake": "not-implemented",
    "developerZip": "not-implemented"
  },
  "migration": {
    "from": [],
    "unknownVersion": "reject"
  },
  "implementation": {
    "status": "specification-only",
    "sourceFiles": [],
    "notes": "CPU fog-field.js, fog-scene.js and fog-wisps.js exist, including shared curves, palettes and independent temporal/spatial wisp schedules. fog-runtime.js adds a CPU-generated Pixi texture fallback; adapter test doubles are not GPU or Spine acceptance. No editor, GPU, PNG or ZIP certification."
  }
}
```
