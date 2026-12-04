# ELEC-01: Lightning Strike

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
    "strategy": "Seeded polyline/ribbon tessellation with branch graph and controlled glow; flashes must not appear in an unrelated screen corner; actual raster acceptance pending."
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
    "verified": false,
    "evidence": [],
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
    "notes": "Blueprint only; implementation requires its own reviewed slice. No editor exists."
  }
}
```
