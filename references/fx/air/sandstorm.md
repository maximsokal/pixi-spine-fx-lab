# AIR-06: Sandstorm

**Status:** specification only; no editor implementation. Issue [#28](https://github.com/maximsokal/pixi-spine-fx-lab/issues/28).

Dense horizontal or diagonal sandstorm: fast grains, broad dust haze and sparse foreground debris streaks with layered parallax, sweeping gusts and independent seeded layers. 120-frame loop or 40-frame burst at 60 FPS; reference 512x512 logical px.

## Layers

- `grains` - fast sand grains with parallax and grain speed curve.
- `haze` - broad translucent dust haze with fog alpha over particle age.
- `streaks` - sparse foreground debris streaks.

## Blueprint JSON

```json
{
  "blueprintSchemaVersion": 1,
  "effectId": "fx.air.sandstorm",
  "effectVersion": "0.1.0",
  "presetSchemaVersion": 1,
  "category": "air",
  "styles": [
    "natural",
    "stylized",
    "magical"
  ],
  "visualGoal": "A dense horizontal or diagonal sandstorm with layered parallax: fast grains, broad dust haze and sparse foreground debris streaks, all seeded around one editable origin anchor.",
  "phases": [
    {
      "id": "front",
      "at": 0,
      "look": "Gust front advances with sparse fast grains"
    },
    {
      "id": "dense",
      "at": 0.4,
      "look": "Dense middle: haze thickens, grains at peak density"
    },
    {
      "id": "haze",
      "at": 1,
      "look": "Trailing haze thins to fully transparent terminal frame"
    }
  ],
  "layers": [
    {
      "id": "grains",
      "kind": "particles",
      "position": "front",
      "purpose": "Fast sand grains with parallax and grain speed curve"
    },
    {
      "id": "haze",
      "kind": "particles",
      "position": "behind",
      "purpose": "Broad translucent dust haze with fog alpha over particle age"
    },
    {
      "id": "streaks",
      "kind": "particles",
      "position": "front",
      "purpose": "Sparse foreground debris streaks"
    }
  ],
  "emitterAnchors": [
    {
      "id": "origin",
      "space": "world/local/Spine skeleton/bone/slot/attachment",
      "onMissing": "hide-only-this-emitter"
    }
  ],
  "parameters": [
    {
      "key": "particleRate",
      "type": "number",
      "default": 90,
      "unit": "events/s",
      "controlGroup": "Emission",
      "exportPath": "settings.particleRate",
      "min": 0,
      "max": 500,
      "step": 1
    },
    {
      "key": "windSpeed",
      "type": "number",
      "default": 210,
      "unit": "px/s",
      "controlGroup": "Wind",
      "exportPath": "settings.windSpeed",
      "min": 0,
      "max": 900,
      "step": 5
    },
    {
      "key": "grainRadius",
      "type": "number",
      "default": 2,
      "unit": "px",
      "controlGroup": "Grains",
      "exportPath": "settings.grainRadius",
      "min": 0.5,
      "max": 8,
      "step": 0.25
    },
    {
      "key": "stormDensity",
      "type": "number",
      "default": 0.75,
      "unit": "normalized",
      "controlGroup": "Grains",
      "exportPath": "settings.stormDensity",
      "min": 0,
      "max": 1,
      "step": 0.01
    },
    {
      "key": "layerParallax",
      "type": "number",
      "default": 0.45,
      "unit": "ratio",
      "controlGroup": "Layers",
      "exportPath": "settings.layerParallax",
      "min": 0,
      "max": 1,
      "step": 0.01
    },
    {
      "key": "gustAngle",
      "type": "number",
      "default": 5,
      "unit": "deg",
      "controlGroup": "Wind",
      "exportPath": "settings.gustAngle",
      "min": -80,
      "max": 80,
      "step": 1
    },
    {
      "key": "grainGap",
      "type": "number",
      "default": 6,
      "unit": "px",
      "controlGroup": "Spacing",
      "exportPath": "settings.grainGap",
      "min": 1,
      "max": 45,
      "step": 0.5
    },
    {
      "key": "spatialJitter",
      "type": "number",
      "default": 0.45,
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
      "default": 6041,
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
    },
    {
      "key": "spacingCurveEnabled",
      "type": "boolean",
      "default": false,
      "unit": "toggle",
      "controlGroup": "Spacing",
      "exportPath": "settings.spacingCurveEnabled"
    }
  ],
  "controlGroups": [
    "Emission",
    "Wind",
    "Grains",
    "Layers",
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
      "id": "windIntensity",
      "key": "windIntensity",
      "domain": "effectTime",
      "contract": "curves",
      "keys": [
        [
          0,
          0.3
        ],
        [
          0.3,
          1
        ],
        [
          0.75,
          0.7
        ],
        [
          1,
          0.3
        ]
      ]
    },
    {
      "id": "fogAlpha",
      "key": "fogAlpha",
      "domain": "particleAge",
      "contract": "curves",
      "keys": [
        [
          0,
          0
        ],
        [
          0.2,
          0.5
        ],
        [
          1,
          0
        ]
      ]
    },
    {
      "id": "grainSpeed",
      "key": "grainSpeed",
      "domain": "particleAge",
      "contract": "curves",
      "keys": [
        [
          0,
          1.1
        ],
        [
          1,
          0.75
        ]
      ]
    }
  ],
  "spacing": {
    "contract": "spacing",
    "temporal": "Event rate with grouped density surges driven by a temporal curve that changes actual spawn timestamps, not particle travel speed; seeded time jitter.",
    "spatial": "Arc-length distributed grain gap with randomized cluster spacing, seeded jitter and editable spacing curve; independent of event count."
  },
  "palettes": [
    {
      "id": "grains-rgba",
      "key": "grainsColor",
      "contract": "colors",
      "domain": "particleAge",
      "defaultStops": [
        "#ECD2A4",
        "#BD976A",
        "#876341"
      ]
    },
    {
      "id": "haze-rgba",
      "key": "hazeColor",
      "contract": "colors",
      "domain": "particleAge",
      "defaultStops": [
        "#ECD2A4",
        "#BD976A",
        "#876341"
      ]
    },
    {
      "id": "streaks-rgba",
      "key": "streaksColor",
      "contract": "colors",
      "domain": "particleAge",
      "defaultStops": [
        "#ECD2A4",
        "#BD976A",
        "#876341"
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
    "strategy": "Layered deterministic particles and translucent haze; no live GPU readback; actual raster acceptance pending."
  },
  "qualityBudgets": {
    "low": {
      "primitives": 160,
      "maxEmitters": 3
    },
    "balanced": {
      "primitives": 400,
      "maxEmitters": 3
    },
    "high": {
      "primitives": 800,
      "maxEmitters": 3
    }
  },
  "tests": {
    "verified": false,
    "evidence": [],
    "required": [
      "Actual WebGL1/2 and WebGPU visual phases, terminal transparency and all-off transparent PNG",
      "Every artist control and curve, independent layers, spatial distribution vs glow, real Spine JSON/SKEL and missing anchors",
      "120-frame PNG independent decode/CRC, repeat/camera invariance, both offline developer examples and architecture gates"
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
      "particleRate": "settings.particleRate",
      "windSpeed": "settings.windSpeed",
      "grainRadius": "settings.grainRadius",
      "stormDensity": "settings.stormDensity",
      "layerParallax": "settings.layerParallax",
      "gustAngle": "settings.gustAngle",
      "grainGap": "settings.grainGap",
      "spatialJitter": "settings.spatialJitter",
      "timeJitter": "settings.timeJitter",
      "seed": "settings.seed",
      "distribution": "settings.distribution",
      "quality": "settings.quality",
      "spacingCurveEnabled": "settings.spacingCurveEnabled"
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
