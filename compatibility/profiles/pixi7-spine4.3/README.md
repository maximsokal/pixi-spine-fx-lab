# PixiJS 7 + Spine 4.3 isolated profile

This directory is an **isolated npm profile** that provides the official Spine
4.3 runtime for PixiJS 7 to the `pixi7-spine4.3` renderer acceptance
(`scripts/test_compat_pixi7_spine43_render.py`,
`scripts/validate_pixi7_spine43_render_fixture.cjs`). It is never imported by
the shipped editor, the baseline tests or the 8.22 vendor bundles. The shipped
baseline stays PixiJS **8.22.0** + spine-pixi-v8 **4.2.120** in the repository
root; nothing here changes it.

## Exact pins

| Package | Version | Why |
|---|---|---|
| `pixi.js` | `7.4.3` | Last published PixiJS 7 patch; the `@pixi/core ^7.2.4` peer of the official runtime is satisfied. |
| `@esotericsoftware/spine-pixi-v7` | `4.3.13` | Official Spine 4.3 runtime for PixiJS 7 (depends on `@esotericsoftware/spine-core` 4.3.13). |

A separate profile is used instead of `compatibility/profiles/pixi-7` so the
4.2 and 4.3 runtimes stay isolated per pair; only one spine-pixi version is
installed in each profile.

## Install

```sh
cd compatibility/profiles/pixi7-spine4.3
npm install            # creates node_modules/ and package-lock.json
```

`node_modules/` is gitignored. Only `package.json`, `package-lock.json` and this
README are committed. Never copy these packages into the repository root, the
vendor bundle directory or another profile.

## Honest limits

- Renderer acceptance covers the synthetic 4.3.13 fixture only (JSON, multipage
  atlas, weighted mesh, clipping, two skins). No real Spine export, binary
  `.skel`, deform, curves or filter is claimed.
- Clipping is `SkeletonClipper` geometry clipping inside `renderMeshes`, not a
  Pixi mask; the assertion checks removed > 0 and added == 0.
- PixiJS 7 has no WebGPU renderer; WebGL 1 is NOT RUN (WebGL 2 is the actual
  backend).

## Licensing

PixiJS is MIT licensed. The Spine runtime is licensed by Esoteric Software. Do
not redistribute the runtime code or remove its notices.
