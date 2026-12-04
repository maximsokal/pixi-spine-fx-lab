# ICE-03: Frost Aura

**Status:** reference implementation accepted on real Chrome WebGL1/WebGL2/WebGPU with release evidence (23-check candidate report, 16 numerical witnesses, Vite developer builds, architecture gate). [Issue #36](https://github.com/maximsokal/pixi-spine-fx-lab/issues/36).

Accept with `python scripts/test_frost_aura_browser.py --html <html> --backend <webgl1|webgl2|webgpu> --output <empty evidence dir>` then `python scripts/test_frost_aura_release.py --report <dir>/candidate-report.json --output <dir>/release-report.json`. Visual review is an automated pixel audit.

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
    "strategy": "Static plan sampled identically for preview, PNG bake and developer ZIPs; accepted on real Chrome WebGL1/WebGL2/WebGPU."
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
    "verified": true,
    "evidence": [
      "scripts/frost_aura_witnesses.cjs",
      "scripts/test_frost_aura_core.cjs",
      "scripts/test_frost_aura_layers.cjs",
      "scripts/test_frost_aura_pose.cjs",
      "scripts/test_frost_aura_runtime.cjs",
      "scripts/test_frost_aura_editor.cjs",
      "scripts/test_frost_aura_export.cjs",
      "scripts/test_frost_aura_developer.cjs",
      "scripts/test_frost_aura_browser.py",
      "scripts/test_frost_aura_release.py",
      "scripts/test_frost_aura_builder.py"
    ],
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
    "preview": "Frost_Aura_Lab.html standalone offline artist editor built by scripts/build_frost_aura_editor.py",
    "pngBake": "frost-aura bake: isolated straight-rgba8 frame sequence at the actual preview backend",
    "developerZip": "frost-aura developer(webgl/webgpu) Vite projects, pinned Pixi8.22.0, Spine4.2.120 and Vite7.1.12",
    "invariant": "Candidate source exists; schema v1 reserves export claims for verified reference implementations."
  },
  "migration": {
    "from": [],
    "unknownVersion": "reject"
  },
  "implementation": {
    "status": "reference-implementation",
    "sourceFiles": [
      "assets/frost-aura/src/frost-anchors.js",
      "assets/frost-aura/src/frost-authoring.js",
      "assets/frost-aura/src/frost-bake.js",
      "assets/frost-aura/src/frost-core.js",
      "assets/frost-aura/src/frost-developer.js",
      "assets/frost-aura/src/frost-editor.js",
      "assets/frost-aura/src/frost-export.js",
      "assets/frost-aura/src/frost-motion.js",
      "assets/frost-aura/src/frost-pose.js",
      "assets/frost-aura/src/frost-runtime.js",
      "assets/frost-aura/src/ui.html",
      "scripts/build_frost_aura_editor.py",
      "scripts/frost_aura_witnesses.cjs"
    ],
    "notes": "Real editor/PNG/GPU/demo runs in Chrome WebGL1/WebGL2/WebGPU on a physical NVIDIA RTX 5060: 23 measured checks and 16 numerical witnesses per backend (12 parameters + 3 layer-isolation + terminal), fringe-free straight-alpha export, both offline Vite developer builds, zero dependency-cruiser violations. Browser acceptance caught and fixed a placement/seed wiring bug (minSpacing clamping away jitter/distribution and settings.seed not consumed). Visual review is an automated pixel audit; a human visual pass, cross-backend GPU parity and physical-device performance are not claimed."
  }
}
```
