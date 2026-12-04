# ICE-01: Freeze Spread

**Status:** reference implementation accepted on real Chrome WebGL1/WebGL2/WebGPU with release evidence (24-check candidate report, 16 numerical witnesses, Vite developer builds, architecture gate). [Issue #34](https://github.com/maximsokal/pixi-spine-fx-lab/issues/34).

Accept with `python scripts/test_freeze_spread_browser.py --html <html> --backend <webgl1|webgl2|webgpu> --output <empty evidence dir>` then `python scripts/test_freeze_spread_release.py --report <dir>/candidate-report.json --output <dir>/release-report.json`. Visual review is an automated pixel audit.

## Layers

- `frost` - frost mask / growing crystals with edge band.
- `branches` - small secondary ice branches.
- `mist` - optional freeze mist.

## CPU reference

The static silhouette CPU slice is documented in [freeze-spread-reference.md](freeze-spread-reference.md) (`FxFreezeMask`, `FxFreezeStatic`, `scripts/bake_freeze_png.cjs`). It does not provide a browser editor, dynamic Spine capture, branch/mist layers or developer ZIPs.

## Blueprint JSON

```json
{
  "blueprintSchemaVersion": 1,
  "effectId": "fx.ice.freeze-spread",
  "effectVersion": "0.1.0",
  "presetSchemaVersion": 1,
  "category": "ice",
  "styles": [
    "natural",
    "stylized",
    "magical"
  ],
  "visualGoal": "Frost crystallizes and crawls outward from a draggable origin across a bounded region or Spine silhouette: blue-white crystalline edge, controlled coverage, secondary ice branches and optional freeze mist.",
  "phases": [
    {
      "id": "nuclei",
      "at": 0,
      "look": "Frost nuclei appear at the origin and seeded extra nuclei"
    },
    {
      "id": "spread",
      "at": 0.4,
      "look": "Radial/branched spread with a glowing edge band"
    },
    {
      "id": "covered",
      "at": 1,
      "look": "Fully covered held state or melt; terminal frame fully transparent when melted"
    }
  ],
  "layers": [
    {
      "id": "frost",
      "kind": "particles",
      "position": "front",
      "purpose": "Frost mask / growing crystals with edge band"
    },
    {
      "id": "branches",
      "kind": "particles",
      "position": "front",
      "purpose": "Small secondary ice branches"
    },
    {
      "id": "mist",
      "kind": "particles",
      "position": "behind",
      "purpose": "Optional freeze mist"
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
      "key": "growthRadius",
      "type": "integer",
      "default": 60,
      "unit": "px",
      "controlGroup": "Frost",
      "exportPath": "settings.growthRadius",
      "min": 10,
      "max": 300,
      "step": 1
    },
    {
      "key": "edgeWidth",
      "type": "number",
      "default": 8,
      "unit": "px",
      "controlGroup": "Frost",
      "exportPath": "settings.edgeWidth",
      "min": 0.5,
      "max": 45,
      "step": 0.5
    },
    {
      "key": "frostOpacity",
      "type": "number",
      "default": 1,
      "unit": "normalized",
      "controlGroup": "Frost",
      "exportPath": "settings.frostOpacity",
      "min": 0,
      "max": 1,
      "step": 0.01
    },
    {
      "key": "edgeGlow",
      "type": "number",
      "default": 0.6,
      "unit": "normalized",
      "controlGroup": "Frost",
      "exportPath": "settings.edgeGlow",
      "min": 0,
      "max": 1,
      "step": 0.01
    },
    {
      "key": "nucleiCount",
      "type": "integer",
      "default": 1,
      "unit": "nuclei",
      "controlGroup": "Nuclei",
      "exportPath": "settings.nucleiCount",
      "min": 0,
      "max": 64,
      "step": 1
    },
    {
      "key": "branchDensity",
      "type": "number",
      "default": 0.3,
      "unit": "normalized",
      "controlGroup": "Branches",
      "exportPath": "settings.branchDensity",
      "min": 0,
      "max": 1,
      "step": 0.01
    },
    {
      "key": "mistDensity",
      "type": "number",
      "default": 0.2,
      "unit": "normalized",
      "controlGroup": "Mist",
      "exportPath": "settings.mistDensity",
      "min": 0,
      "max": 1,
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
      "default": 4411,
      "unit": "seed",
      "controlGroup": "Random",
      "exportPath": "settings.seed",
      "min": -2147483648,
      "max": 2147483647,
      "step": 1
    },
    {
      "key": "neighborhood",
      "type": "enum",
      "default": "8",
      "unit": "mode",
      "controlGroup": "Frost",
      "exportPath": "settings.neighborhood",
      "choices": [
        "4",
        "8"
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
    "Frost",
    "Nuclei",
    "Branches",
    "Mist",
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
      "id": "coverage",
      "key": "coverage",
      "domain": "effectTime",
      "contract": "curves",
      "keys": [
        [
          0,
          0
        ],
        [
          1,
          1
        ]
      ]
    },
    {
      "id": "edgeGlowCurve",
      "key": "edgeGlowCurve",
      "domain": "effectTime",
      "contract": "curves",
      "keys": [
        [
          0,
          0.2
        ],
        [
          0.5,
          1
        ],
        [
          1,
          0.4
        ]
      ]
    },
    {
      "id": "branchAlpha",
      "key": "branchAlpha",
      "domain": "particleAge",
      "contract": "curves",
      "keys": [
        [
          0,
          0
        ],
        [
          0.3,
          1
        ],
        [
          1,
          0
        ]
      ]
    },
    {
      "id": "mistAlpha",
      "key": "mistAlpha",
      "domain": "particleAge",
      "contract": "curves",
      "keys": [
        [
          0,
          0
        ],
        [
          0.4,
          0.5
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
    "temporal": "Coverage advances along the authored 40-frame clock with seeded nuclei offsets and jitter; the caller owns the clock, the module does not create a second time curve.",
    "spatial": "Graph-distance growth from each nucleus with arc-length branch spacing, seeded roughness field and editable min gap."
  },
  "palettes": [
    {
      "id": "frost-rgba",
      "key": "frostColor",
      "contract": "colors",
      "domain": "pathPosition",
      "defaultStops": [
        "#EAF6FF",
        "#8FD3FF"
      ]
    },
    {
      "id": "edge-rgba",
      "key": "edgeColor",
      "contract": "colors",
      "domain": "pathPosition",
      "defaultStops": [
        "#FFFFFF",
        "#4FA8E8"
      ]
    },
    {
      "id": "mist-rgba",
      "key": "mistColor",
      "contract": "colors",
      "domain": "particleAge",
      "defaultStops": [
        "#EAF6FF",
        "#8FD3FF"
      ]
    }
  ],
  "rng": {
    "policy": "seeded-per-instance",
    "seedParameter": "seed",
    "streamPolicy": "Document, nucleus and layer seed plus stable cell index; no global RNG."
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
    "strategy": "Static silhouette plan sampled identically for preview, PNG bake and developer ZIPs; accepted on real Chrome WebGL1/WebGL2/WebGPU."
  },
  "qualityBudgets": {
    "low": {
      "primitives": 128,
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
    "verified": true,
    "evidence": [
      "scripts/freeze_spread_witnesses.cjs",
      "scripts/test_freeze_spread_core.cjs",
      "scripts/test_freeze_spread_export.cjs",
      "scripts/test_freeze_spread_developer.cjs",
      "scripts/test_freeze_spread_editor.cjs",
      "scripts/test_freeze_spread_browser.py",
      "scripts/test_freeze_spread_release.py",
      "scripts/test_freeze_spread_builder.py",
      "scripts/test_freeze_mask.cjs",
      "scripts/test_freeze_static.cjs",
      "scripts/test_weighted_freeze.cjs",
      "scripts/test_freeze_grid.cjs",
      "scripts/bake_freeze_png.cjs"
    ],
    "required": [
      "Actual WebGL1/2 and WebGPU visual phases, terminal transparency and all-off transparent PNG",
      "Every artist control and curve, independent layers, real Spine JSON/SKEL alpha silhouette and missing anchors",
      "40-frame PNG independent decode/CRC, repeat/camera invariance, both offline developer examples and architecture gates"
    ]
  },
  "outOfScope": [
    "No melt branch: the terminal frame is a held covered state (documented, not faked)",
    "No random fractal nuclei claim; roughness is a deterministic discrete delay field",
    "No measured physical GPU performance"
  ],
  "exportMapping": {
    "presetSchemaVersion": 1,
    "settingsRoot": "settings",
    "parameterMap": {
      "growthRadius": "settings.growthRadius",
      "edgeWidth": "settings.edgeWidth",
      "frostOpacity": "settings.frostOpacity",
      "edgeGlow": "settings.edgeGlow",
      "nucleiCount": "settings.nucleiCount",
      "branchDensity": "settings.branchDensity",
      "mistDensity": "settings.mistDensity",
      "spatialJitter": "settings.spatialJitter",
      "timeJitter": "settings.timeJitter",
      "seed": "settings.seed",
      "neighborhood": "settings.neighborhood",
      "quality": "settings.quality"
    },
    "preview": "Freeze_Spread_Lab.html standalone offline artist editor built by scripts/build_freeze_spread_editor.py",
    "pngBake": "freeze-spread bake: isolated 512x512 straight-rgba8 40-frame sequence at the actual preview backend",
    "developerZip": "freeze-spread developer(webgl/webgpu) Vite projects, pinned Pixi8.22.0, Spine4.2.120 and Vite7.1.12",
    "invariant": "Candidate source exists; schema v1 reserves export claims for verified reference implementations."
  },
  "migration": {
    "from": [],
    "unknownVersion": "reject"
  },
  "implementation": {
    "status": "reference-implementation",
    "sourceFiles": [
      "assets/freeze-spread/src/freeze-mask.js",
      "assets/freeze-spread/src/freeze-spread-authoring.js",
      "assets/freeze-spread/src/freeze-spread-core.js",
      "assets/freeze-spread/src/freeze-spread-developer.js",
      "assets/freeze-spread/src/freeze-spread-editor.js",
      "assets/freeze-spread/src/freeze-spread-export-ui.js",
      "assets/freeze-spread/src/freeze-spread-export.js",
      "assets/freeze-spread/src/freeze-spread-runtime.js",
      "assets/freeze-spread/src/freeze-static.js",
      "assets/freeze-spread/src/ui.html",
      "scripts/build_freeze_spread_editor.py",
      "scripts/freeze_spread_witnesses.cjs"
    ],
    "notes": "Real editor/PNG/GPU/demo runs in Chrome WebGL1/WebGL2/WebGPU on a physical NVIDIA RTX 5060: 24 measured checks and 16 numerical witnesses per backend, GPU readback vs CPU reference 0 mismatched pixels, fringe-free straight-alpha 40-frame export, both offline Vite developer builds. The terminal frame is a held covered state (the melt branch is unreachable as specified). Visual review is an automated pixel audit; a human visual pass, cross-backend GPU parity and physical-device performance are not claimed."
  }
}
```
