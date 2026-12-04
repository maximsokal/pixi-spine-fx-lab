# EARTH-03: Ground Cracks

**Status:** specification only; no editor implementation. Issue [#31](https://github.com/maximsokal/pixi-spine-fx-lab/issues/31).

Surface cracks propagate from an impact center, widening irregularly and tapering at endpoints. 40-frame growth one-shot at 60 FPS; reference 512x512 logical px.

## Layers

- `primary` - primary radial crack paths with width taper.
- `branches` - thin secondary branches with minimum arc-length spacing.
- `dust` - optional subtle dust along the spreading tip.

## Blueprint JSON

```json
{
  "blueprintSchemaVersion": 1,
  "effectId": "fx.earth.ground-cracks",
  "effectVersion": "0.1.0",
  "presetSchemaVersion": 1,
  "category": "earth",
  "styles": [
    "natural",
    "stylized",
    "magical"
  ],
  "visualGoal": "Branches of surface cracks propagate from an impact center, widening irregularly and tapering naturally at endpoints, with thin secondary branches and optional dust along the spreading tip.",
  "phases": [
    {
      "id": "growth",
      "at": 0,
      "look": "Primary crack tips advance from the impact center along seeded paths"
    },
    {
      "id": "branch",
      "at": 0.4,
      "look": "Secondary branches split with arc-length minimum gaps"
    },
    {
      "id": "hold",
      "at": 1,
      "look": "Static hold or dust fade; endpoints end in tapered tips"
    }
  ],
  "layers": [
    {
      "id": "primary",
      "kind": "particles",
      "position": "front",
      "purpose": "Primary radial crack paths with width taper"
    },
    {
      "id": "branches",
      "kind": "particles",
      "position": "front",
      "purpose": "Thin secondary branches with minimum arc-length spacing"
    },
    {
      "id": "dust",
      "kind": "particles",
      "position": "behind",
      "purpose": "Optional subtle dust along the spreading tip"
    }
  ],
  "emitterAnchors": [
    {
      "id": "impact",
      "space": "world/local/Spine skeleton/bone/slot/attachment",
      "onMissing": "hide-only-this-emitter"
    }
  ],
  "parameters": [
    {
      "key": "mainBranches",
      "type": "integer",
      "default": 5,
      "unit": "branches",
      "controlGroup": "Cracks",
      "exportPath": "settings.mainBranches",
      "min": 1,
      "max": 20,
      "step": 1
    },
    {
      "key": "crackWidth",
      "type": "number",
      "default": 4,
      "unit": "px",
      "controlGroup": "Cracks",
      "exportPath": "settings.crackWidth",
      "min": 0.5,
      "max": 25,
      "step": 0.5
    },
    {
      "key": "totalReach",
      "type": "number",
      "default": 170,
      "unit": "px",
      "controlGroup": "Cracks",
      "exportPath": "settings.totalReach",
      "min": 10,
      "max": 450,
      "step": 5
    },
    {
      "key": "branchProbability",
      "type": "number",
      "default": 0.35,
      "unit": "probability",
      "controlGroup": "Branches",
      "exportPath": "settings.branchProbability",
      "min": 0,
      "max": 1,
      "step": 0.01
    },
    {
      "key": "angularSpread",
      "type": "number",
      "default": 140,
      "unit": "deg",
      "controlGroup": "Cracks",
      "exportPath": "settings.angularSpread",
      "min": 0,
      "max": 360,
      "step": 1
    },
    {
      "key": "edgeIrregularity",
      "type": "number",
      "default": 0.45,
      "unit": "normalized",
      "controlGroup": "Cracks",
      "exportPath": "settings.edgeIrregularity",
      "min": 0,
      "max": 1,
      "step": 0.01
    },
    {
      "key": "segmentGap",
      "type": "number",
      "default": 12,
      "unit": "px",
      "controlGroup": "Spacing",
      "exportPath": "settings.segmentGap",
      "min": 1,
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
      "key": "spatialJitter",
      "type": "number",
      "default": 0.15,
      "unit": "normalized",
      "controlGroup": "Spacing",
      "exportPath": "settings.spatialJitter",
      "min": 0,
      "max": 0.45,
      "step": 0.01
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
      "default": 1187,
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
    "Cracks",
    "Branches",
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
      "id": "crackGrowth",
      "key": "crackGrowth",
      "domain": "effectTime",
      "contract": "curves",
      "keys": [
        [
          0,
          0
        ],
        [
          0.4,
          0.8
        ],
        [
          1,
          1
        ]
      ]
    },
    {
      "id": "widthTaper",
      "key": "widthTaper",
      "domain": "pathPosition",
      "contract": "curves",
      "keys": [
        [
          0,
          1
        ],
        [
          0.55,
          0.7
        ],
        [
          1,
          0.05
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
          0
        ],
        [
          0.45,
          0.7
        ],
        [
          1,
          0.2
        ]
      ]
    }
  ],
  "spacing": {
    "contract": "spacing",
    "temporal": "Crack tips advance over an authored window with independent timing curve, rate, delay and seeded jitter; dust bursts at active tips; never proxied by playback speed.",
    "spatial": "Segment gap sampled in arc length with a configurable branch minimum gap, seeded jitter and editable distribution curve."
  },
  "palettes": [
    {
      "id": "primary-rgba",
      "key": "primaryColor",
      "contract": "colors",
      "domain": "pathPosition",
      "defaultStops": [
        "#584B42",
        "#CF9A63"
      ]
    },
    {
      "id": "branches-rgba",
      "key": "branchesColor",
      "contract": "colors",
      "domain": "pathPosition",
      "defaultStops": [
        "#584B42",
        "#CF9A63"
      ]
    },
    {
      "id": "dust-rgba",
      "key": "dustColor",
      "contract": "colors",
      "domain": "particleAge",
      "defaultStops": [
        "#584B42",
        "#CF9A63"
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
    "strategy": "Smooth polyline/ribbon crack tessellation with seeded branching and independent endpoint taper; actual raster acceptance pending."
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
      "Numerical parameter/curve/spacing tests with actual event timestamps and arc-length placement distances; start/peak/end appearance",
      "Independent layer toggle/XY/timing; all-off removes the whole effect; no accidental straight line from emitter to every branch; cracks end in tapered tips",
      "JSON serialize/restore, seeded seeking, 40-frame bake PNG with independent decode/CRC, camera-invariant PNG, real backend proof, offline developer ZIPs and architecture gates"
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
      "mainBranches": "settings.mainBranches",
      "crackWidth": "settings.crackWidth",
      "totalReach": "settings.totalReach",
      "branchProbability": "settings.branchProbability",
      "angularSpread": "settings.angularSpread",
      "edgeIrregularity": "settings.edgeIrregularity",
      "segmentGap": "settings.segmentGap",
      "branchMinGap": "settings.branchMinGap",
      "spatialJitter": "settings.spatialJitter",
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
