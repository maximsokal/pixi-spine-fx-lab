# PixiJS 7 engine profile (isolated) — #63

This directory is an **isolated npm profile** that provides the real PixiJS 7
runtime for `scripts/adapters/pixi-7-adapter.cjs`. It is never imported by the
shipped editor, the baseline tests or the 8.22 vendor bundles. The shipped
baseline stays PixiJS **8.22.0** + spine-pixi-v8 **4.2.120** in the repository
root; nothing here changes it.

## Exact pins

| Package | Version | Why |
|---|---|---|
| `pixi.js` | `7.4.3` | Last published PixiJS 7 patch. |
| `@pixi-spine/runtime-3.8` | `4.0.6` | Community Spine 3.8 runtime from the pixi-spine v4 family; peers on `@pixi/core ^7.0.0`. |
| `@pixi-spine/base` | `4.0.6` | Peer dependency of the runtime (`^4.0.0`); shared atlas/attachment base classes. |

This profile maps to the catalog pair `pixi7-spine3.8` (experimental). Issue #63
also allows the official `@esotericsoftware/spine-pixi-v7` for Spine 4.2/4.3;
this profile deliberately pins the community family for Spine 3.8 so the same
3.8 fixture runs across the Pixi 5/6/7 axis and the Pixi major stays an
independent axis from the Spine export family.

## Install / update

```sh
cd compatibility/profiles/pixi-7
npm install            # creates node_modules/ and package-lock.json
```

- `node_modules/` is **gitignored** (this profile's `.gitignore` and the root
  `node_modules/` rule). Only `package.json`, `package-lock.json`, this README
  and the adapter/test code are committed.
- To update, change the exact pin in `package.json`, run `npm install`, run
  `node --test scripts/test_compat_pixi7.cjs`, and review the adapter's
  `ADAPTER_REVISION` and `EXPECTED_CAPABILITIES`. The proof-key `dependencyPin`
  is derived from the installed versions, so any runtime change invalidates
  older Pixi 7 proofs.
- Never copy these packages into the repository root, the vendor bundle
  directory or another profile.

## Capabilities and honest limits

- PixiJS 7 imports in plain Node without a DOM shim. Capability profile of the
  pinned release (asserted at detection time): bundled `Assets`, no
  `TextureSource`, `BaseTexture` present, `extensions` present, no
  `WebGPURenderer`, `app.view` getter and no `app.canvas` getter. A different
  patch fails as `ERR_PIXI7_CAPABILITY_DRIFT`.
- Spine 3.8 JSON and binary parsing are wired to the real parsers. Binary input
  is family-gated from the length-prefixed `.skel` version header before the
  parser runs; a truncated payload fails closed in the real parser.
- Region attachments parse without a texture through a stub loader. Mesh,
  bounding-box, path, point and clipping attachments are feature-gated
  (`ERR_PIXI7_ATTACHMENT_UNSUPPORTED`) until a reviewed atlas loader exists.
- The 3.8 runtime logs a deprecation warning for exports declaring exactly
  3.8.75. That warning is runtime output, not an adapter result.
- No Pixi renderer, atlas page, texture upload, shader, baked frame or pixel
  result is claimed. Pixi 7 is WebGL-only here; a WebGPU request is rejected by
  the capability gate.

## Licensing

PixiJS is MIT licensed. The Spine runtime is licensed by Esoteric Software
(`SEE SPINE-LICENSE` in the runtime package; see
`references/compatibility/manifest.json` licensing notes). Do not redistribute
the runtime code or remove its notices.

## Related

- Adapter: `scripts/adapters/pixi-7-adapter.cjs`
- Tests: `scripts/test_compat_pixi7.cjs` (NOT RUN when this profile is absent)
- Fixture: `scripts/fixtures/compatibility/spine-3.8-baseline.json`
- Catalog: `references/compatibility/manifest.json`, `references/compatibility/qa-matrix.md`
