# PixiJS 6 engine profile (isolated) — #62

This directory is an **isolated npm profile** that provides the real PixiJS 6
runtime for `scripts/adapters/pixi-6-adapter.cjs`. It is never imported by the
shipped editor, the baseline tests or the 8.22 vendor bundles. The shipped
baseline stays PixiJS **8.22.0** + spine-pixi-v8 **4.2.120** in the repository
root; nothing here changes it.

## Exact pins

| Package | Version | Why |
|---|---|---|
| `pixi.js` | `6.5.10` | Last published PixiJS 6 patch. |
| `@pixi-spine/runtime-3.8` | `3.1.2` | Community Spine 3.8 runtime from the pixi-spine v3 family; peers on `@pixi/math`/`@pixi/constants ^6.1.0`. |
| `@pixi-spine/base` | `3.1.2` | Peer dependency of the runtime (`~3.1.2`); shared atlas/attachment base classes. |

This profile maps to the catalog pair `pixi6-spine3.8` (experimental).

## Install / update

```sh
cd compatibility/profiles/pixi-6
npm install            # creates node_modules/ and package-lock.json
```

- `node_modules/` is **gitignored** (this profile's `.gitignore` and the root
  `node_modules/` rule). Only `package.json`, `package-lock.json`, this README
  and the adapter/test code are committed.
- To update, change the exact pin in `package.json`, run `npm install`, run
  `node --test scripts/test_compat_pixi6.cjs`, and review the adapter's
  `ADAPTER_REVISION` and `EXPECTED_CAPABILITIES`. The proof-key `dependencyPin`
  is derived from the installed versions, so any runtime change invalidates
  older Pixi 6 proofs.
- Never copy these packages into the repository root, the vendor bundle
  directory or another profile.

## Capabilities and honest limits

- PixiJS 6 imports in plain Node without a DOM shim. Capability profile of the
  pinned release (asserted at detection time): no `Assets` (Pixi Assets is a
  separate package in v6), no `TextureSource`, `BaseTexture` present,
  `extensions` present, no `WebGPURenderer`, `app.view` getter and no
  `app.canvas` getter. A different patch fails as
  `ERR_PIXI6_CAPABILITY_DRIFT`.
- Spine 3.8 JSON and binary parsing are wired to the real parsers. Binary input
  is family-gated from the length-prefixed `.skel` version header before the
  parser runs; a truncated payload fails closed in the real parser.
- Region attachments parse without a texture through a stub loader. Mesh,
  bounding-box, path, point and clipping attachments are feature-gated
  (`ERR_PIXI6_ATTACHMENT_UNSUPPORTED`) until a reviewed atlas loader exists.
- The 3.8 runtime logs a deprecation warning for exports declaring exactly
  3.8.75. That warning is runtime output, not an adapter result.
- No Pixi renderer, atlas page, texture upload, shader, baked frame or pixel
  result is claimed.

## Licensing

PixiJS is MIT licensed. The Spine runtime is licensed by Esoteric Software
(`SEE SPINE-LICENSE` in the runtime package; see
`references/compatibility/manifest.json` licensing notes). Do not redistribute
the runtime code or remove its notices.

## Related

- Adapter: `scripts/adapters/pixi-6-adapter.cjs`
- Tests: `scripts/test_compat_pixi6.cjs` (NOT RUN when this profile is absent)
- Fixture: `scripts/fixtures/compatibility/spine-3.8-baseline.json`
- Catalog: `references/compatibility/manifest.json`, `references/compatibility/qa-matrix.md`
