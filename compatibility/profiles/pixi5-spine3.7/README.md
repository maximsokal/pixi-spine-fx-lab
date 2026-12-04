# PixiJS 5 + Spine 3.7 isolated profile

This directory is an **isolated npm profile** that provides the real PixiJS 5 /
Spine 3.7 runtime for the `pixi5-spine3.7` renderer acceptance
(`scripts/test_compat_pixi5_spine37_render.py`,
`scripts/validate_pixi5_spine37_render_fixture.cjs`). It is never imported by
the shipped editor, the baseline tests or the 8.22 vendor bundles. The shipped
baseline stays PixiJS **8.22.0** + spine-pixi-v8 **4.2.120** in the repository
root; nothing here changes it.

## Exact pins

| Package | Version | Why |
|---|---|---|
| `pixi.js` | `5.3.12` | Last published PixiJS 5 patch. |
| `pixi-spine` | `2.0.5` | npm release of the upstream `pixi5-spine3.7` branch (the branch's `package.json` declares `2.0.5`); it bundles the Spine 3.7 core under `PIXI.spine.core`. |

The Pixi 5 line has no other Spine 3.7 runtime: `pixi-spine@2.1.2` bundles the
Spine 3.8 core, and the `@pixi-spine/*` packages require Pixi 6 or 7.

## Install

```sh
cd compatibility/profiles/pixi5-spine3.7
npm install            # creates node_modules/ and package-lock.json
```

`node_modules/` is gitignored. Only `package.json`, `package-lock.json` and this
README are committed. Never copy these packages into the repository root, the
vendor bundle directory or another profile.

## Honest limits

- Renderer acceptance covers the synthetic 3.7.18 fixture only (JSON, multipage
  atlas, weighted mesh, clipping, two skins). No real Spine export, binary
  `.skel`, deform, curves or filter is claimed.
- The legacy bundle does not set `Attachment.type` and does not read `pma:` from
  the atlas text; the harness sets the PMA alpha mode and the PNG checks prove
  there is no double-PMA or dark fringe.
- PixiJS 5 has no WebGPU renderer; WebGL 1 is NOT RUN (WebGL 2 is the actual
  backend).

## Licensing

PixiJS is MIT licensed. The Spine runtime bundled in `pixi-spine` is licensed by
Esoteric Software. Do not redistribute the runtime code or remove its notices.
