# EARTH-02: Rock Fracture / Shatter

**Status:** specification only; no editor implementation. Issue [#30](https://github.com/maximsokal/pixi-spine-fx-lab/issues/30).

Break a stone-like object into faceted chunks with artist-controlled positions, size, angular velocity and trajectories. 40-90 frame one-shot at 60 FPS; reference 512x512 logical px; visual overlay, not skeleton rewriting.

## Layers

- `chunks` - primary rock chunks with spin, throw and gravity.
- `chips` - small stone chips with independent timing offset and seed.
- `dust` - optional impact dust.

## Blueprint JSON

```json
{
  "blueprintSchemaVersion": 1,
  "effectId": "fx.earth.rock-fracture",
  "effectVersion": "0.1.0",
  "presetSchemaVersion": 1,
  "category": "earth",
  "styles": [
    "natural",
    "stylized",
    "magical"
  ],
  "visualGoal": "A stone-like object breaks into faceted chunks whose position, size, angular velocity and trajectory are artist-controlled, with chips and optional impact dust, seeded and layered around one anchor.",
  "phases": [
    {
      "id": "fracture",
      "at": 0,
      "look": "Initial fracture event: piece outlines split from the source shape"
    },
    {
      "id": "separate",
      "at": 0.3,
      "look": "Chunks separate along the expansion curve with spin and throw"
    },
    {
      "id": "fall",
      "at": 1,
      "look": "Pieces fall under gravity and fade to a fully transparent terminal frame"
    }
  ],
  "layers": [
    {
      "id": "chunks",
      "kind": "particles",
      "position": "front",
      "purpose": "Primary rock chunks with spin, throw and gravity"
    },
    {
      "id": "chips",
      "kind": "particles",
      "position": "front",
      "purpose": "Small stone chips with independent timing offset and seed"
    },
    {
      "id": "dust",
      "kind": "particles",
      "position": "behind",
      "purpose": "Optional impact dust"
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
      "key": "pieces",
      "type": "integer",
      "default": 15,
      "unit": "pieces",
      "controlGroup": "Fracture",
      "exportPath": "settings.pieces",
      "min": 3,
      "max": 100,
      "step": 1
    },
    {
      "key": "fragmentSize",
      "type": "number",
      "default": 18,
      "unit": "px",
      "controlGroup": "Fracture",
      "exportPath": "settings.fragmentSize",
      "min": 4,
      "max": 60,
      "step": 0.5
    },
    {
      "key": "separationGap",
      "type": "number",
      "default": 12,
      "unit": "px",
      "controlGroup": "Fracture",
      "exportPath": "settings.separationGap",
      "min": 1,
      "max": 60,
      "step": 0.5
    },
    {
      "key": "throwSpeed",
      "type": "number",
      "default": 160,
      "unit": "px/s",
      "controlGroup": "Motion",
      "exportPath": "settings.throwSpeed",
      "min": 0,
      "max": 850,
      "step": 5
    },
    {
      "key": "spinRate",
      "type": "number",
      "default": 110,
      "unit": "deg/s",
      "controlGroup": "Motion",
      "exportPath": "settings.spinRate",
      "min": -720,
      "max": 720,
      "step": 5
    },
    {
      "key": "gravity",
      "type": "number",
      "default": 450,
      "unit": "px/s2",
      "controlGroup": "Motion",
      "exportPath": "settings.gravity",
      "min": 0,
      "max": 1400,
      "step": 10
    },
    {
      "key": "staggerDelayFrames",
      "type": "number",
      "default": 0,
      "unit": "frames",
      "controlGroup": "Timing",
      "exportPath": "settings.staggerDelayFrames",
      "min": 0,
      "max": 8,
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
      "key": "minGap",
      "type": "number",
      "default": 1,
      "unit": "px",
      "controlGroup": "Spacing",
      "exportPath": "settings.minGap",
      "min": 0.25,
      "max": 60,
      "step": 0.25
    },
    {
      "key": "seed",
      "type": "integer",
      "default": 3203,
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
    "Fracture",
    "Motion",
    "Timing",
    "Spacing",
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
      "id": "expansion",
      "key": "expansion",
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
      "id": "spin",
      "key": "spin",
      "domain": "particleAge",
      "contract": "curves",
      "keys": [
        [
          0,
          1
        ],
        [
          0.8,
          0.8
        ],
        [
          1,
          0.4
        ]
      ]
    },
    {
      "id": "alpha",
      "key": "alpha",
      "domain": "particleAge",
      "contract": "curves",
      "keys": [
        [
          0,
          1
        ],
        [
          0.75,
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
    "temporal": "Staggered fracture event timestamps with an independent timing curve, rate, delay and seeded jitter; never proxied by playback speed.",
    "spatial": "Chunk separation around the source shape with seeded jitter, collision-overlap policy, editable min gap and arc-length distribution curve."
  },
  "palettes": [
    {
      "id": "chunks-rgba",
      "key": "chunksColor",
      "contract": "colors",
      "domain": "particleAge",
      "defaultStops": [
        "#B3A79B",
        "#655A56"
      ]
    },
    {
      "id": "chips-rgba",
      "key": "chipsColor",
      "contract": "colors",
      "domain": "particleAge",
      "defaultStops": [
        "#B3A79B",
        "#655A56"
      ]
    },
    {
      "id": "dust-rgba",
      "key": "dustColor",
      "contract": "colors",
      "domain": "particleAge",
      "defaultStops": [
        "#B3A79B",
        "#655A56"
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
    "strategy": "Procedural polygon/chunk placement or supplied chunk textures; visual overlay, not skeleton rewriting; actual raster acceptance pending."
  },
  "qualityBudgets": {
    "low": {
      "primitives": 120,
      "maxEmitters": 3
    },
    "balanced": {
      "primitives": 320,
      "maxEmitters": 3
    },
    "high": {
      "primitives": 640,
      "maxEmitters": 3
    }
  },
  "tests": {
    "verified": false,
    "evidence": [],
    "required": [
      "Numerical parameter/curve/spacing tests with actual event timestamps and placement distances; start/peak/end appearance",
      "Independent layer toggle/XY/timing; all-off removes the whole effect; coherent piece outlines with no leaking triangles",
      "JSON serialize/restore, seeded seeking, 40-frame bake PNG with independent decode/CRC, camera-invariant PNG, real backend proof, offline developer ZIPs and architecture gates"
    ]
  },
  "outOfScope": [
    "No implementation yet; this is the Blueprint specification",
    "Visual overlay only; no Spine mesh destruction or skeleton rewriting",
    "No measured physical GPU performance"
  ],
  "exportMapping": {
    "presetSchemaVersion": 1,
    "settingsRoot": "settings",
    "parameterMap": {
      "pieces": "settings.pieces",
      "fragmentSize": "settings.fragmentSize",
      "separationGap": "settings.separationGap",
      "throwSpeed": "settings.throwSpeed",
      "spinRate": "settings.spinRate",
      "gravity": "settings.gravity",
      "staggerDelayFrames": "settings.staggerDelayFrames",
      "timeJitter": "settings.timeJitter",
      "spatialJitter": "settings.spatialJitter",
      "minGap": "settings.minGap",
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
