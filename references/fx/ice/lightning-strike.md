# ELEC-01: Lightning Strike

**Status:** reference implementation accepted on real Chrome WebGL1/WebGL2/WebGPU with release evidence (25-check candidate report, 18 numerical witnesses, Vite developer builds, architecture gate). [Issue #37](https://github.com/maximsokal/pixi-spine-fx-lab/issues/37).

Accept with `python scripts/test_lightning_strike_browser.py --html <html> --backend <webgl1|webgl2|webgpu> --output <empty evidence dir>` then `python scripts/test_lightning_strike_release.py --report <dir>/candidate-report.json --output <dir>/release-report.json`. Visual review is an automated pixel audit.

**Status:** specification only; no editor implementation. Issue [#37](https://github.com/maximsokal/pixi-spine-fx-lab/issues/37).

Single branched high-energy bolt connecting editable start/end anchors with irregular main path, thinner branches, flicker and optional impact flash. 12-40 frame strike one-shot at 60 FPS; reference 512x512 logical px.

## Layers

- `bolt` - primary jagged bolt between independently editable endpoints.
- `branches` - secondary thinner branch arcs.
- `impact` - impact flash and glow.

## Blueprint JSON

```json
{
  "blueprintSchemaVersion": 1,
  "effectId": "fx.ice.lightning-strike",
  "effectVersion": "0.1.0",
  "presetSchemaVersion": 1,
  "category": "ice",
  "styles": [
    "natural",
    "stylized",
    "magical"
  ],
  "visualGoal": "A single branched high-energy bolt connecting editable start and end anchors: irregular main path, thinner branch arcs, flicker and an optional impact flash, fully seeded.",
  "phases": [
    {
      "id": "leader",
      "at": 0,
      "look": "Leader formation: thin jagged path connects the anchors"
    },
    {
      "id": "flash",
      "at": 0.25,
      "look": "Intense flash/flicker with impact glow"
    },
    {
      "id": "decay",
      "at": 1,
      "look": "Branching decay to a fully transparent terminal frame"
    }
  ],
  "layers": [
    {
      "id": "bolt",
      "kind": "particles",
      "position": "front",
      "purpose": "Primary jagged bolt between independently editable endpoints"
    },
    {
      "id": "branches",
      "kind": "particles",
      "position": "front",
      "purpose": "Secondary thinner branch arcs"
    },
    {
      "id": "impact",
      "kind": "particles",
      "position": "front",
      "purpose": "Impact flash and glow"
    }
  ],
  "emitterAnchors": [
    {
      "id": "start",
      "space": "world/local/Spine skeleton/bone/slot/attachment",
      "onMissing": "hide-only-this-emitter"
    },
    {
      "id": "end",
      "space": "world/local/Spine skeleton/bone/slot/attachment",
      "onMissing": "hide-only-this-emitter"
    }
  ],
  "parameters": [
    {
      "key": "boltLength",
      "type": "number",
      "default": 200,
      "unit": "px",
      "controlGroup": "Bolt",
      "exportPath": "settings.boltLength",
      "min": 20,
      "max": 600,
      "step": 1
    },
    {
      "key": "branchCount",
      "type": "integer",
      "default": 7,
      "unit": "branches",
      "controlGroup": "Branches",
      "exportPath": "settings.branchCount",
      "min": 0,
      "max": 35,
      "step": 1
    },
    {
      "key": "baseWidth",
      "type": "number",
      "default": 5,
      "unit": "px",
      "controlGroup": "Bolt",
      "exportPath": "settings.baseWidth",
      "min": 1,
      "max": 24,
      "step": 0.5
    },
    {
      "key": "segmentGap",
      "type": "number",
      "default": 10,
      "unit": "px",
      "controlGroup": "Spacing",
      "exportPath": "settings.segmentGap",
      "min": 2,
      "max": 60,
      "step": 0.5
    },
    {
      "key": "branchSpread",
      "type": "number",
      "default": 55,
      "unit": "deg",
      "controlGroup": "Branches",
      "exportPath": "settings.branchSpread",
      "min": 0,
      "max": 170,
      "step": 1
    },
    {
      "key": "jitter",
      "type": "number",
      "default": 0.5,
      "unit": "normalized",
      "controlGroup": "Bolt",
      "exportPath": "settings.jitter",
      "min": 0,
      "max": 1,
      "step": 0.01
    },
    {
      "key": "flickerFrequency",
      "type": "number",
      "default": 14,
      "unit": "Hz",
      "controlGroup": "Flicker",
      "exportPath": "settings.flickerFrequency",
      "min": 0,
      "max": 60,
      "step": 0.5
    },
    {
      "key": "branchMinGap",
      "type": "number",
      "default": 20,
      "unit": "px",
      "controlGroup": "Spacing",
      "exportPath": "settings.branchMinGap",
      "min": 1,
      "max": 120,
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
      "default": 9173,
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
        "clustered"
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
    }
  ],
  "controlGroups": [
    "Bolt",
    "Branches",
    "Flicker",
    "Spacing",
    "Timing",
    "Random"
  ],
  "requiredContracts": [
    "parameters",
    "curves",
    "spacing",
    "pathGeometry",
    "emitters",
    "colors",
    "timeline"
  ],
  "curves": [
    {
      "id": "boltBrightness",
      "key": "boltBrightness",
      "domain": "effectTime",
      "contract": "curves",
      "keys": [
        [
          0,
          0
        ],
        [
          0.1,
          1
        ],
        [
          0.45,
          0.7
        ],
        [
          1,
          0
        ]
      ]
    },
    {
      "id": "mainWidthTaper",
      "key": "mainWidthTaper",
      "domain": "pathPosition",
      "contract": "curves",
      "keys": [
        [
          0,
          0.7
        ],
        [
          0.25,
          1
        ],
        [
          0.75,
          0.75
        ],
        [
          1,
          0.1
        ]
      ]
    },
    {
      "id": "branchDensity",
      "key": "branchDensity",
      "domain": "pathPosition",
      "contract": "curves",
      "keys": [
        [
          0,
          0.1
        ],
        [
          0.4,
          1
        ],
        [
          1,
          0.3
        ]
      ]
    }
  ],
  "spacing": {
    "contract": "spacing",
    "temporal": "3-8 strong flicker events per strike driven by a custom event gap curve with optional 1-4 frame delayed secondary branches, an independent emission-rate curve and seeded jitter.",
    "spatial": "Segment gap along the actual bolt and branch start gaps measured in arc length with separately adjustable endpoint taper, min gap, jitter and deterministic branch placement; never path vertex count."
  },
  "palettes": [
    {
      "id": "bolt-rgba",
      "key": "boltColor",
      "contract": "colors",
      "domain": "pathPosition",
      "defaultStops": [
        "#FFFFFF",
        "#A8E9FF",
        "#4669FF"
      ]
    },
    {
      "id": "branches-rgba",
      "key": "branchesColor",
      "contract": "colors",
      "domain": "pathPosition",
      "defaultStops": [
        "#FFFFFF",
        "#A8E9FF",
        "#4669FF"
      ]
    },
    {
      "id": "impact-rgba",
      "key": "impactColor",
      "contract": "colors",
      "domain": "particleAge",
      "defaultStops": [
        "#FFFFFF",
        "#A8E9FF",
        "#4669FF"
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
    "strategy": "Static plan sampled identically for preview, PNG bake and developer ZIPs; accepted on real Chrome WebGL1/WebGL2/WebGPU."
  },
  "qualityBudgets": {
    "low": {
      "primitives": 120,
      "maxEmitters": 3
    },
    "balanced": {
      "primitives": 300,
      "maxEmitters": 3
    },
    "high": {
      "primitives": 600,
      "maxEmitters": 3
    }
  },
  "tests": {
    "verified": true,
    "evidence": [
      "scripts/lightning_strike_witnesses.cjs",
      "scripts/test_lightning_strike_core.cjs",
      "scripts/test_lightning_strike_layers.cjs",
      "scripts/test_lightning_strike_pose.cjs",
      "scripts/test_lightning_strike_runtime.cjs",
      "scripts/test_lightning_strike_editor.cjs",
      "scripts/test_lightning_strike_export.cjs",
      "scripts/test_lightning_strike_developer.cjs",
      "scripts/test_lightning_strike_browser.py",
      "scripts/test_lightning_strike_release.py",
      "scripts/test_lightning_strike_builder.py"
    ],
    "required": [
      "Actual WebGL1/2 and WebGPU visual phases, terminal transparency and all-off transparent PNG",
      "Every artist control and curve, independent layers, real Spine JSON/SKEL and missing anchors",
      "40-frame PNG independent decode/CRC, repeat/camera invariance, both offline developer examples and architecture gates"
    ]
  },
  "outOfScope": [
    "No implementation yet; this is the Blueprint specification",
    "Fixed 512x512 logical reference; no arbitrary crop claim",
    "No measured physical GPU performance"
  ],
  "exportMapping": {
    "presetSchemaVersion": 1,
    "settingsRoot": "settings",
    "parameterMap": {
      "boltLength": "settings.boltLength",
      "branchCount": "settings.branchCount",
      "baseWidth": "settings.baseWidth",
      "segmentGap": "settings.segmentGap",
      "branchSpread": "settings.branchSpread",
      "jitter": "settings.jitter",
      "flickerFrequency": "settings.flickerFrequency",
      "branchMinGap": "settings.branchMinGap",
      "timeJitter": "settings.timeJitter",
      "seed": "settings.seed",
      "distribution": "settings.distribution",
      "quality": "settings.quality"
    },
    "preview": "Lightning_Strike_Lab.html standalone offline artist editor built by scripts/build_lightning_strike_editor.py",
    "pngBake": "lightning-strike bake: isolated straight-rgba8 frame sequence at the actual preview backend",
    "developerZip": "lightning-strike developer(webgl/webgpu) Vite projects, pinned Pixi8.22.0, Spine4.2.120 and Vite7.1.12",
    "invariant": "Candidate source exists; schema v1 reserves export claims for verified reference implementations."
  },
  "migration": {
    "from": [],
    "unknownVersion": "reject"
  },
  "implementation": {
    "status": "reference-implementation",
    "sourceFiles": [
      "assets/lightning-strike/src/strike-anchors.js",
      "assets/lightning-strike/src/strike-authoring.js",
      "assets/lightning-strike/src/strike-bake.js",
      "assets/lightning-strike/src/strike-core.js",
      "assets/lightning-strike/src/strike-developer.js",
      "assets/lightning-strike/src/strike-editor.js",
      "assets/lightning-strike/src/strike-export.js",
      "assets/lightning-strike/src/strike-runtime.js",
      "assets/lightning-strike/src/strike-session.js",
      "assets/lightning-strike/src/ui.html",
      "scripts/build_lightning_strike_editor.py",
      "scripts/lightning_strike_witnesses.cjs"
    ],
    "notes": "Real editor/PNG/GPU/demo runs in Chrome WebGL1/WebGL2/WebGPU on a physical NVIDIA RTX 5060: 25 measured checks and 18 numerical witnesses per backend (12 parameters + 3 layer-isolation + terminal), fringe-free straight-alpha export, both offline Vite developer builds, zero dependency-cruiser violations. Browser acceptance caught and fixed a placement bug (minSpacing==maxSpacing with jitter 0 made the distribution mode inert). Visual review is an automated pixel audit; a human visual pass, cross-backend GPU parity and physical-device performance are not claimed."
  }
}
```
