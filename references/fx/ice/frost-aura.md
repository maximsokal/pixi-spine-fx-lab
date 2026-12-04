# ICE-03: Frost Aura

**Status:** specification only; no editor implementation. Issue [#36](https://github.com/maximsokal/pixi-spine-fx-lab/issues/36).

Soft pulsing blue-white frost aura around a character with drifting crystalline flecks and optional cold vapor. 60-frame seamless loop at 60 FPS; reference 512x512 logical px.

## Layers

- `halo` - soft frost halo behind the Spine model.
- `flecks` - snow/frost fleck particles on a ring.
- `vapor` - optional vapor wisps.

## Blueprint JSON

```json
{
  "blueprintSchemaVersion": 1,
  "effectId": "fx.ice.frost-aura",
  "effectVersion": "0.1.0",
  "presetSchemaVersion": 1,
  "category": "ice",
  "styles": [
    "natural",
    "stylized",
    "magical"
  ],
  "visualGoal": "A soft pulsing blue-white frost aura around a character with slow drifting crystalline flecks and optional cold vapor, looping seamlessly.",
  "phases": [
    {
      "id": "pulse",
      "at": 0,
      "look": "Halo expands from its base glow"
    },
    {
      "id": "shrink",
      "at": 0.5,
      "look": "Halo contracts; flecks drift"
    },
    {
      "id": "repeat",
      "at": 1,
      "look": "Loop seam: frame 60 matches frame 0"
    }
  ],
  "layers": [
    {
      "id": "halo",
      "kind": "particles",
      "position": "behind",
      "purpose": "Soft frost halo behind the Spine model"
    },
    {
      "id": "flecks",
      "kind": "particles",
      "position": "front",
      "purpose": "Snow/frost fleck particles on a ring"
    },
    {
      "id": "vapor",
      "kind": "particles",
      "position": "behind",
      "purpose": "Optional vapor wisps"
    }
  ],
  "emitterAnchors": [
    {
      "id": "aura",
      "space": "world/local/Spine skeleton/bone/slot/attachment",
      "onMissing": "hide-only-this-emitter"
    }
  ],
  "parameters": [
    {
      "key": "auraRadius",
      "type": "number",
      "default": 85,
      "unit": "px",
      "controlGroup": "Aura",
      "exportPath": "settings.auraRadius",
      "min": 10,
      "max": 280,
      "step": 1
    },
    {
      "key": "glowStrength",
      "type": "number",
      "default": 0.6,
      "unit": "normalized",
      "controlGroup": "Aura",
      "exportPath": "settings.glowStrength",
      "min": 0,
      "max": 2,
      "step": 0.01
    },
    {
      "key": "flecks",
      "type": "number",
      "default": 15,
      "unit": "events/s",
      "controlGroup": "Flecks",
      "exportPath": "settings.flecks",
      "min": 0,
      "max": 100,
      "step": 1
    },
    {
      "key": "pulseRate",
      "type": "number",
      "default": 1.2,
      "unit": "Hz",
      "controlGroup": "Aura",
      "exportPath": "settings.pulseRate",
      "min": 0,
      "max": 8,
      "step": 0.1
    },
    {
      "key": "haloSoftness",
      "type": "number",
      "default": 0.8,
      "unit": "normalized",
      "controlGroup": "Aura",
      "exportPath": "settings.haloSoftness",
      "min": 0,
      "max": 1,
      "step": 0.01
    },
    {
      "key": "particleSize",
      "type": "number",
      "default": 4,
      "unit": "px",
      "controlGroup": "Flecks",
      "exportPath": "settings.particleSize",
      "min": 1,
      "max": 16,
      "step": 0.5
    },
    {
      "key": "fleckGap",
      "type": "number",
      "default": 16,
      "unit": "px",
      "controlGroup": "Spacing",
      "exportPath": "settings.fleckGap",
      "min": 2,
      "max": 90,
      "step": 0.5
    },
    {
      "key": "spatialJitter",
      "type": "number",
      "default": 0.2,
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
      "default": 5527,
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
    "Aura",
    "Flecks",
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
      "id": "auraGlow",
      "key": "auraGlow",
      "domain": "effectTime",
      "contract": "curves",
      "keys": [
        [
          0,
          0.65
        ],
        [
          0.5,
          1
        ],
        [
          1,
          0.65
        ]
      ]
    },
    {
      "id": "ringThickness",
      "key": "ringThickness",
      "domain": "effectTime",
      "contract": "curves",
      "keys": [
        [
          0,
          0.75
        ],
        [
          0.5,
          1.1
        ],
        [
          1,
          0.75
        ]
      ]
    },
    {
      "id": "fleckAlpha",
      "key": "fleckAlpha",
      "domain": "particleAge",
      "contract": "curves",
      "keys": [
        [
          0,
          0
        ],
        [
          0.15,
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
    "temporal": "Fleck emission rate with pulsed density synchronized or independent from glow frequency, an independent rate/interval curve and seeded jitter; never speed as emission spacing.",
    "spatial": "Fleck ring gap adjustable by azimuth/spatial curve with min gap, seeded jitter and deterministic placement; arc-length, not path vertex count."
  },
  "palettes": [
    {
      "id": "halo-rgba",
      "key": "haloColor",
      "contract": "colors",
      "domain": "effectTime",
      "defaultStops": [
        "#E6FCFF",
        "#7FCAEE"
      ]
    },
    {
      "id": "flecks-rgba",
      "key": "flecksColor",
      "contract": "colors",
      "domain": "particleAge",
      "defaultStops": [
        "#E6FCFF",
        "#7FCAEE"
      ]
    },
    {
      "id": "vapor-rgba",
      "key": "vaporColor",
      "contract": "colors",
      "domain": "particleAge",
      "defaultStops": [
        "#E6FCFF",
        "#7FCAEE"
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
    "strategy": "Alpha-aware halo filter and bounded fleck emitter; no unrequested full-screen blue wash; actual raster acceptance pending."
  },
  "qualityBudgets": {
    "low": {
      "primitives": 96,
      "maxEmitters": 3
    },
    "balanced": {
      "primitives": 240,
      "maxEmitters": 3
    },
    "high": {
      "primitives": 480,
      "maxEmitters": 3
    }
  },
  "tests": {
    "verified": false,
    "evidence": [],
    "required": [
      "Actual WebGL1/2 and WebGPU visual phases, loop seam and all-off transparent PNG",
      "Every artist control and curve, independent layers, real Spine JSON/SKEL and missing anchors",
      "60-frame PNG independent decode/CRC, repeat/camera invariance, both offline developer examples and architecture gates"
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
      "auraRadius": "settings.auraRadius",
      "glowStrength": "settings.glowStrength",
      "flecks": "settings.flecks",
      "pulseRate": "settings.pulseRate",
      "haloSoftness": "settings.haloSoftness",
      "particleSize": "settings.particleSize",
      "fleckGap": "settings.fleckGap",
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
