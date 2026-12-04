# EARTH-05: Vine Growth

**Status:** specification only; no editor implementation. Issue [#33](https://github.com/maximsokal/pixi-spine-fx-lab/issues/33).

Organic vine extending along an artist-editable Bezier route with independent taper, branch and leaf variation. 40-frame growth starter at 60 FPS; reference 512x512 logical px.

## Layers

- `vine` - main continuous vine ribbon with editable start/end anchors and taper.
- `branches` - secondary vine branches with arc-length gaps.
- `leaves` - leaf/bud emitters distributed along the path.

## Blueprint JSON

```json
{
  "blueprintSchemaVersion": 1,
  "effectId": "fx.earth.vine-growth",
  "effectVersion": "0.1.0",
  "presetSchemaVersion": 1,
  "category": "earth",
  "styles": [
    "natural",
    "stylized",
    "magical"
  ],
  "visualGoal": "An organic vine extends along an artist-editable Bezier route, tapering independently at both ends, widening along its length and sprouting secondary branches and leaves with configurable variation.",
  "phases": [
    {
      "id": "extend",
      "at": 0,
      "look": "Vine tip extends along the route with start/end taper"
    },
    {
      "id": "branch",
      "at": 0.5,
      "look": "Secondary branches emerge with staggered delays; leaves appear along the path"
    },
    {
      "id": "hold",
      "at": 1,
      "look": "Hold or retract; optional reverse playback defined by the timeline contract"
    }
  ],
  "layers": [
    {
      "id": "vine",
      "kind": "particles",
      "position": "front",
      "purpose": "Main continuous vine ribbon with editable start/end anchors and taper"
    },
    {
      "id": "branches",
      "kind": "particles",
      "position": "front",
      "purpose": "Secondary vine branches with arc-length gaps"
    },
    {
      "id": "leaves",
      "kind": "particles",
      "position": "front",
      "purpose": "Leaf/bud emitters distributed along the path"
    }
  ],
  "emitterAnchors": [
    {
      "id": "root",
      "space": "world/local/Spine skeleton/bone/slot/attachment",
      "onMissing": "hide-only-this-emitter"
    }
  ],
  "parameters": [
    {
      "key": "vineLength",
      "type": "number",
      "default": 180,
      "unit": "px",
      "controlGroup": "Vine",
      "exportPath": "settings.vineLength",
      "min": 20,
      "max": 600,
      "step": 5
    },
    {
      "key": "baseWidth",
      "type": "number",
      "default": 9,
      "unit": "px",
      "controlGroup": "Vine",
      "exportPath": "settings.baseWidth",
      "min": 1,
      "max": 35,
      "step": 0.5
    },
    {
      "key": "startTaper",
      "type": "number",
      "default": 0.3,
      "unit": "normalized",
      "controlGroup": "Vine",
      "exportPath": "settings.startTaper",
      "min": 0,
      "max": 1,
      "step": 0.01
    },
    {
      "key": "endTaper",
      "type": "number",
      "default": 0.95,
      "unit": "normalized",
      "controlGroup": "Vine",
      "exportPath": "settings.endTaper",
      "min": 0,
      "max": 1,
      "step": 0.01
    },
    {
      "key": "branchGap",
      "type": "number",
      "default": 30,
      "unit": "px",
      "controlGroup": "Branches",
      "exportPath": "settings.branchGap",
      "min": 5,
      "max": 140,
      "step": 1
    },
    {
      "key": "branchCountLimit",
      "type": "integer",
      "default": 8,
      "unit": "branches",
      "controlGroup": "Branches",
      "exportPath": "settings.branchCountLimit",
      "min": 0,
      "max": 40,
      "step": 1
    },
    {
      "key": "leafSpacing",
      "type": "number",
      "default": 18,
      "unit": "px",
      "controlGroup": "Leaves",
      "exportPath": "settings.leafSpacing",
      "min": 3,
      "max": 100,
      "step": 1
    },
    {
      "key": "curvatureRandomness",
      "type": "number",
      "default": 0.3,
      "unit": "normalized",
      "controlGroup": "Vine",
      "exportPath": "settings.curvatureRandomness",
      "min": 0,
      "max": 1,
      "step": 0.01
    },
    {
      "key": "spatialJitter",
      "type": "number",
      "default": 0.1,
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
      "default": 8812,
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
    "Vine",
    "Branches",
    "Leaves",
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
      "id": "growth",
      "key": "growth",
      "domain": "effectTime",
      "contract": "curves",
      "keys": [
        [
          0,
          0
        ],
        [
          0.65,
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
          0.65
        ],
        [
          0.25,
          1
        ],
        [
          0.75,
          0.8
        ],
        [
          1,
          0.05
        ]
      ]
    },
    {
      "id": "leafDensity",
      "key": "leafDensity",
      "domain": "pathPosition",
      "contract": "curves",
      "keys": [
        [
          0,
          0
        ],
        [
          0.3,
          0.9
        ],
        [
          0.9,
          1
        ],
        [
          1,
          0.4
        ]
      ]
    }
  ],
  "spacing": {
    "contract": "spacing",
    "temporal": "Vine extends over 40 authored frames; branches emerge with 2-12 frame delays driven by an independent timing curve, rate, delay and seeded jitter; never proxied by playback speed.",
    "spatial": "Branch gap and leaf spacing measured independently in arc length with seeded jitter and editable distribution curve."
  },
  "palettes": [
    {
      "id": "vine-rgba",
      "key": "vineColor",
      "contract": "colors",
      "domain": "pathPosition",
      "defaultStops": [
        "#B5D887",
        "#4E8D42",
        "#2E6736"
      ]
    },
    {
      "id": "branches-rgba",
      "key": "branchesColor",
      "contract": "colors",
      "domain": "pathPosition",
      "defaultStops": [
        "#B5D887",
        "#4E8D42",
        "#2E6736"
      ]
    },
    {
      "id": "leaves-rgba",
      "key": "leavesColor",
      "contract": "colors",
      "domain": "particleAge",
      "defaultStops": [
        "#B5D887",
        "#4E8D42",
        "#2E6736"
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
    "strategy": "Continuous smooth mesh ribbons generated along editable paths with true endpoint taper and branch joins; no hand-placed straight segments; actual raster acceptance pending."
  },
  "qualityBudgets": {
    "low": {
      "primitives": 100,
      "maxEmitters": 3
    },
    "balanced": {
      "primitives": 260,
      "maxEmitters": 3
    },
    "high": {
      "primitives": 520,
      "maxEmitters": 3
    }
  },
  "tests": {
    "verified": false,
    "evidence": [],
    "required": [
      "Numerical parameter/curve/spacing tests with actual event timestamps and arc-length placement distances; start/peak/end appearance",
      "Independent layer toggle/XY/timing; all-off removes the whole effect; smooth ribbon joins with true endpoint taper",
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
      "vineLength": "settings.vineLength",
      "baseWidth": "settings.baseWidth",
      "startTaper": "settings.startTaper",
      "endTaper": "settings.endTaper",
      "branchGap": "settings.branchGap",
      "branchCountLimit": "settings.branchCountLimit",
      "leafSpacing": "settings.leafSpacing",
      "curvatureRandomness": "settings.curvatureRandomness",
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
