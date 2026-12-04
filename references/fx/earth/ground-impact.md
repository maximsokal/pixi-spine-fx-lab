# EARTH-01: Ground Impact

**Status:** reference implementation accepted on real Chrome WebGL1/WebGL2/WebGPU with release evidence (36-check candidate report, 29 numerical witnesses, Vite developer builds, architecture gate). [Issue #29](https://github.com/maximsokal/pixi-spine-fx-lab/issues/29).

Accept with `python scripts/test_ground_impact_browser.py --html <html> --backend <webgl1|webgl2|webgpu> --output <empty evidence dir>` then `python scripts/test_ground_impact_release.py --report <dir>/candidate-report.json --output <dir>/release-report.json`. Visual review is an automated pixel audit.

Build the standalone candidate outside the checkout: `python scripts/build_ground_impact_editor.py --output /absolute/path/outside/repo/Ground_Impact_Lab.html`.

Source: `assets/ground-impact/src/` (anchors, asset panel, authoring, bake, core, developer, editor, export, export panel, loader, runtime, selection, session, surface). Tests: `scripts/test_ground_impact_*.cjs`, `scripts/test_ground_impact_builder.py`, `scripts/test_ground_impact_browser.py`.

## Visual goal

A radial ground impact at one editable contact anchor: an expanding dust ring, launched debris chunks under gravity and a trailing dust cloud. All randomness is seeded; the effect is a 40-frame one-shot at 60 FPS.

## Layers

- `ring` - expanding ground ring with editable width and radius curve.
- `debris` - launched chunks with gravity, plane squash and speed curve.
- `dust` - trailing dust cloud with independent rate/interval and opacity curve.

## Blueprint JSON

```json
{
  "blueprintSchemaVersion": 1,
  "effectId": "fx.earth.ground-impact",
  "effectVersion": "0.1.0",
  "presetSchemaVersion": 1,
  "category": "earth",
  "styles": [
    "dusty",
    "stylized",
    "magical"
  ],
  "visualGoal": "A radial ground impact: an expanding dust ring, launched debris chunks with gravity and a trailing dust cloud, all seeded and layered around one editable contact anchor.",
  "phases": [
    {
      "id": "impact",
      "at": 0,
      "look": "Ring flash and first debris burst at the contact point"
    },
    {
      "id": "spread",
      "at": 0.3,
      "look": "Ring expands, debris arcs under gravity, dust trails the launches"
    },
    {
      "id": "settle",
      "at": 1,
      "look": "Ring and dust fade out; terminal frame is fully transparent"
    }
  ],
  "layers": [
    {
      "id": "ring",
      "kind": "particles",
      "position": "behind",
      "purpose": "Expanding ground ring with editable width and radius curve"
    },
    {
      "id": "debris",
      "kind": "particles",
      "position": "front",
      "purpose": "Launched chunks with gravity, plane squash and speed curve"
    },
    {
      "id": "dust",
      "kind": "particles",
      "position": "front",
      "purpose": "Trailing dust cloud with independent rate/interval and opacity curve"
    }
  ],
  "emitterAnchors": [
    {
      "id": "contact",
      "space": "world/local/Spine skeleton/bone/slot/attachment",
      "onMissing": "hide-only-this-emitter"
    }
  ],
  "parameters": [
    {
      "key": "debrisCount",
      "type": "integer",
      "default": 35,
      "unit": "particles",
      "controlGroup": "Debris",
      "exportPath": "settings.debrisCount",
      "min": 0,
      "max": 160,
      "step": 1
    },
    {
      "key": "impactRadius",
      "type": "number",
      "default": 90,
      "unit": "px",
      "controlGroup": "Impact",
      "exportPath": "settings.impactRadius",
      "min": 8,
      "max": 280,
      "step": 1
    },
    {
      "key": "gravity",
      "type": "number",
      "default": 500,
      "unit": "px/s2",
      "controlGroup": "Debris",
      "exportPath": "settings.gravity",
      "min": 0,
      "max": 1300,
      "step": 10
    },
    {
      "key": "debrisSize",
      "type": "number",
      "default": 13,
      "unit": "px",
      "controlGroup": "Debris",
      "exportPath": "settings.debrisSize",
      "min": 2,
      "max": 45,
      "step": 0.5
    },
    {
      "key": "dustDensity",
      "type": "number",
      "default": 0.65,
      "unit": "normalized",
      "controlGroup": "Dust",
      "exportPath": "settings.dustDensity",
      "min": 0,
      "max": 1,
      "step": 0.01
    },
    {
      "key": "launchSpeed",
      "type": "number",
      "default": 210,
      "unit": "px/s",
      "controlGroup": "Debris",
      "exportPath": "settings.launchSpeed",
      "min": 0,
      "max": 750,
      "step": 5
    },
    {
      "key": "planeRatio",
      "type": "number",
      "default": 0.3,
      "unit": "ratio",
      "controlGroup": "Impact",
      "exportPath": "settings.planeRatio",
      "min": 0.05,
      "max": 1,
      "step": 0.01
    },
    {
      "key": "planeAngle",
      "type": "number",
      "default": 0,
      "unit": "deg",
      "controlGroup": "Impact",
      "exportPath": "settings.planeAngle",
      "min": -360,
      "max": 360,
      "step": 1
    },
    {
      "key": "ringWidth",
      "type": "number",
      "default": 8,
      "unit": "px",
      "controlGroup": "Impact",
      "exportPath": "settings.ringWidth",
      "min": 0.5,
      "max": 60,
      "step": 0.5
    },
    {
      "key": "originGapPx",
      "type": "number",
      "default": 12,
      "unit": "px",
      "controlGroup": "Spacing",
      "exportPath": "settings.originGapPx",
      "min": 4,
      "max": 60,
      "step": 1
    },
    {
      "key": "spacingPx",
      "type": "number",
      "default": 12,
      "unit": "px",
      "controlGroup": "Spacing",
      "exportPath": "settings.spacingPx",
      "min": 4,
      "max": 60,
      "step": 1
    },
    {
      "key": "minGapPx",
      "type": "number",
      "default": 4,
      "unit": "px",
      "controlGroup": "Spacing",
      "exportPath": "settings.minGapPx",
      "min": 0.25,
      "max": 60,
      "step": 0.25
    },
    {
      "key": "spatialJitter",
      "type": "number",
      "default": 0,
      "unit": "normalized",
      "controlGroup": "Spacing",
      "exportPath": "settings.spatialJitter",
      "min": 0,
      "max": 0.45,
      "step": 0.01
    },
    {
      "key": "dustRate",
      "type": "number",
      "default": 10,
      "unit": "events/s",
      "controlGroup": "Dust",
      "exportPath": "settings.dustRate",
      "min": 0,
      "max": 300,
      "step": 1
    },
    {
      "key": "dustInterval",
      "type": "number",
      "default": 0.1,
      "unit": "s",
      "controlGroup": "Dust",
      "exportPath": "settings.dustInterval",
      "min": 0.0033333333333333335,
      "max": 60,
      "step": 0.01
    },
    {
      "key": "dustEndFrame",
      "type": "integer",
      "default": 18,
      "unit": "frames",
      "controlGroup": "Dust",
      "exportPath": "settings.dustEndFrame",
      "min": 0,
      "max": 38,
      "step": 1
    },
    {
      "key": "minIntervalFrames",
      "type": "number",
      "default": 0,
      "unit": "frames",
      "controlGroup": "Timing",
      "exportPath": "settings.minIntervalFrames",
      "min": 0,
      "max": 38,
      "step": 1
    },
    {
      "key": "timeJitter",
      "type": "number",
      "default": 0,
      "unit": "normalized",
      "controlGroup": "Timing",
      "exportPath": "settings.timeJitter",
      "min": 0,
      "max": 0.45,
      "step": 0.01
    },
    {
      "key": "seed",
      "type": "integer",
      "default": 7311,
      "unit": "seed",
      "controlGroup": "Random",
      "exportPath": "settings.seed",
      "min": -2147483648,
      "max": 2147483647,
      "step": 1
    },
    {
      "key": "distribution",
      "type": "enum",
      "default": "even",
      "unit": "mode",
      "controlGroup": "Spacing",
      "exportPath": "settings.distribution",
      "choices": [
        "even",
        "random",
        "stratified",
        "clustered"
      ]
    },
    {
      "key": "frequencySource",
      "type": "enum",
      "default": "rate",
      "unit": "mode",
      "controlGroup": "Timing",
      "exportPath": "settings.frequencySource",
      "choices": [
        "rate",
        "interval"
      ]
    },
    {
      "key": "quality",
      "type": "enum",
      "default": "balanced",
      "unit": "mode",
      "controlGroup": "Random",
      "exportPath": "settings.quality",
      "choices": [
        "low",
        "balanced",
        "high"
      ]
    },
    {
      "key": "spacingCurveEnabled",
      "type": "boolean",
      "default": false,
      "unit": "toggle",
      "controlGroup": "Spacing",
      "exportPath": "settings.spacingCurveEnabled"
    },
    {
      "key": "trailingDustEnabled",
      "type": "boolean",
      "default": true,
      "unit": "toggle",
      "controlGroup": "Dust",
      "exportPath": "settings.trailingDustEnabled"
    }
  ],
  "controlGroups": [
    "Impact",
    "Debris",
    "Dust",
    "Spacing",
    "Timing",
    "Random"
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
      "id": "radius",
      "key": "radius",
      "domain": "effectTime",
      "contract": "curves",
      "keys": [
        [
          0,
          0
        ],
        [
          0.2,
          1
        ],
        [
          1,
          1
        ]
      ]
    },
    {
      "id": "dustOpacity",
      "key": "dustOpacity",
      "domain": "particleAge",
      "contract": "curves",
      "keys": [
        [
          0,
          0.8
        ],
        [
          0.6,
          0.5
        ],
        [
          1,
          0
        ]
      ]
    },
    {
      "id": "debrisSpeed",
      "key": "debrisSpeed",
      "domain": "particleAge",
      "contract": "curves",
      "keys": [
        [
          0,
          1
        ],
        [
          1,
          0.2
        ]
      ]
    },
    {
      "id": "rate",
      "key": "rate",
      "domain": "emitterTime",
      "contract": "curves",
      "keys": [
        [
          0,
          1
        ],
        [
          1,
          1
        ]
      ]
    },
    {
      "id": "interval",
      "key": "interval",
      "domain": "emitterTime",
      "contract": "curves",
      "keys": [
        [
          0,
          1
        ],
        [
          1,
          1
        ]
      ]
    },
    {
      "id": "spacing",
      "key": "spacing",
      "domain": "pathPosition",
      "contract": "curves",
      "keys": [
        [
          0,
          12
        ],
        [
          1,
          12
        ]
      ]
    }
  ],
  "spacing": {
    "contract": "spacing",
    "temporal": "Independent event rate or interval source, seeded jitter, custom rate curve and delayed trailing dust.",
    "spatial": "Seeded radial arc-length placement with editable gap/minGap/jitter and spacing curve; independent of event count."
  },
  "palettes": [
    {
      "id": "ring-rgba",
      "key": "ringColor",
      "contract": "colors",
      "domain": "effectTime",
      "defaultStops": [
        "#B7A18A",
        "#746152"
      ]
    },
    {
      "id": "debris-rgba",
      "key": "debrisColor",
      "contract": "colors",
      "domain": "particleAge",
      "defaultStops": [
        "#B7A18A",
        "#746152"
      ]
    },
    {
      "id": "dust-rgba",
      "key": "dustColor",
      "contract": "colors",
      "domain": "particleAge",
      "defaultStops": [
        "#B7A18A",
        "#746152"
      ]
    }
  ],
  "rng": {
    "policy": "seeded-per-instance",
    "seedParameter": "seed",
    "streamPolicy": "Document, emitter and layer seed plus stable event index; no global RNG."
  },
  "rendering": {
    "approach": "particles",
    "backends": [
      "webgl1",
      "webgl2",
      "webgpu"
    ],
    "runtimePins": {
      "pixi": "8.22.0",
      "spine": "4.2.120"
    },
    "strategy": "Native pooled sprites with seeded radial placement, isolated frame sampling; accepted on real Chrome WebGL1/WebGL2/WebGPU."
  },
  "qualityBudgets": {
    "low": {
      "primitives": 96,
      "maxEmitters": 4
    },
    "balanced": {
      "primitives": 256,
      "maxEmitters": 4
    },
    "high": {
      "primitives": 512,
      "maxEmitters": 4
    }
  },
  "tests": {
    "verified": true,
    "evidence": [
      "scripts/ground_impact_witnesses.cjs",
      "scripts/test_ground_impact_core.cjs",
      "scripts/test_ground_impact_authoring.cjs",
      "scripts/test_ground_impact_bake.cjs",
      "scripts/test_ground_impact_developer.cjs",
      "scripts/test_ground_impact_export.cjs",
      "scripts/test_ground_impact_loader.cjs",
      "scripts/test_ground_impact_selection.cjs",
      "scripts/test_ground_impact_session.cjs",
      "scripts/test_ground_impact_asset_policy.cjs",
      "scripts/test_ground_impact_real_runtime.cjs",
      "scripts/test_ground_impact_editor.py",
      "scripts/test_ground_impact_asset_panel.py",
      "scripts/test_ground_impact_export_builder.py",
      "scripts/test_ground_impact_export_panel.py",
      "scripts/test_ground_impact_motion_oracle.py",
      "scripts/test_ground_impact_acceptance_checks.py",
      "scripts/test_ground_impact_browser.py",
      "scripts/test_ground_impact_release.py"
    ],
    "required": [
      "Actual WebGL1/2 and WebGPU visual phases, terminal transparency and all-off transparent PNG",
      "Every artist control and curve, layer movement/spacing, real Spine JSON/SKEL and missing anchors",
      "40-frame PNG independent decode/CRC, repeat/camera invariance, both offline developer examples and architecture gates"
    ]
  },
  "outOfScope": [
    "Fixed 512x512 crop, fixed 40-frame one-shot; no arbitrary crop or loop claim",
    "Layer offsets share the contact anchor; use distinct emitters for independent anchor targets",
    "No measured physical GPU performance; actual browser/asset/ZIP acceptance is recorded above"
  ],
  "exportMapping": {
    "presetSchemaVersion": 1,
    "settingsRoot": "settings",
    "parameterMap": {
      "debrisCount": "settings.debrisCount",
      "impactRadius": "settings.impactRadius",
      "gravity": "settings.gravity",
      "debrisSize": "settings.debrisSize",
      "dustDensity": "settings.dustDensity",
      "launchSpeed": "settings.launchSpeed",
      "planeRatio": "settings.planeRatio",
      "planeAngle": "settings.planeAngle",
      "ringWidth": "settings.ringWidth",
      "originGapPx": "settings.originGapPx",
      "spacingPx": "settings.spacingPx",
      "minGapPx": "settings.minGapPx",
      "spatialJitter": "settings.spatialJitter",
      "dustRate": "settings.dustRate",
      "dustInterval": "settings.dustInterval",
      "dustEndFrame": "settings.dustEndFrame",
      "minIntervalFrames": "settings.minIntervalFrames",
      "timeJitter": "settings.timeJitter",
      "seed": "settings.seed",
      "distribution": "settings.distribution",
      "frequencySource": "settings.frequencySource",
      "quality": "settings.quality",
      "spacingCurveEnabled": "settings.spacingCurveEnabled",
      "trailingDustEnabled": "settings.trailingDustEnabled"
    },
    "preview": "Ground_Impact_Lab.html standalone offline artist editor built by scripts/build_ground_impact_editor.py",
    "pngBake": "ground-impact bake: isolated 512x512 straight-rgba8 40-frame one-shot sequence at the actual preview backend",
    "developerZip": "ground-impact developer(webgl/webgpu) Vite projects, pinned Pixi8.22.0, Spine4.2.120 and Vite7.1.12",
    "invariant": "Candidate source exists; schema v1 reserves export claims for verified reference implementations."
  },
  "migration": {
    "from": [],
    "unknownVersion": "reject"
  },
  "implementation": {
    "status": "reference-implementation",
    "sourceFiles": [
      "assets/ground-impact/src/ground-impact-anchors.js",
      "assets/ground-impact/src/ground-impact-asset-panel.js",
      "assets/ground-impact/src/ground-impact-authoring.js",
      "assets/ground-impact/src/ground-impact-bake.js",
      "assets/ground-impact/src/ground-impact-core.js",
      "assets/ground-impact/src/ground-impact-developer.js",
      "assets/ground-impact/src/ground-impact-editor.js",
      "assets/ground-impact/src/ground-impact-export-panel.js",
      "assets/ground-impact/src/ground-impact-export.js",
      "assets/ground-impact/src/ground-impact-loader.js",
      "assets/ground-impact/src/ground-impact-pose.js",
      "assets/ground-impact/src/ground-impact-runtime.js",
      "assets/ground-impact/src/ground-impact-selection.js",
      "assets/ground-impact/src/ground-impact-session.js",
      "assets/ground-impact/src/ui.html",
      "scripts/build_ground_impact_editor.py",
      "scripts/ground_impact_witnesses.cjs"
    ],
    "notes": "Real editor/PNG/GPU/demo runs in Chrome WebGL1/WebGL2/WebGPU on a physical NVIDIA RTX 5060: 36 measured checks and 29 numerical witnesses per backend (24 blueprint parameters, layer isolation, spacing bands, terminal transparency), fringe-free straight-alpha 40-frame export, and both offline Vite developer builds. Visual review is an automated pixel audit; a human visual pass, cross-backend GPU parity and physical-device performance are not claimed."
  }
}
```
