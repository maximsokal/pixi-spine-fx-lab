# PixiJS 5 engine profile (isolated) — #61

This directory is an **isolated npm profile** that provides the real PixiJS 5
runtime for `scripts/adapters/pixi-5-adapter.cjs`. It is never imported by the
shipped editor, the baseline tests or the 8.22 vendor bundles. The shipped
baseline stays PixiJS **8.22.0** + spine-pixi-v8 **4.2.120** in the repository
root; nothing here changes it.

## Exact pins

| Package | Version | Why |
|---|---|---|
| `pixi.js` | `5.3.12` | Last published PixiJS 5 patch. |
| `pixi-spine` | `2.1.2` | Community Spine integration published for PixiJS 5 (`"Spine implementation for pixi v^5"`); it bundles the Spine 3.8 core (`PIXI.spine.core`). |

The catalog manifest lists `pixi-spine@3.x` as the candidate family for Pixi 5.
That hint does not survive peer-dependency verification: the `@pixi-spine/*`
3.1.x packages peer on `@pixi/core ^6.1.0`, so they cannot be installed against
PixiJS 5. The Pixi-5-compatible community release is `pixi-spine@2.1.2`, and the
adapter/README document that correction instead of forcing an incompatible pin.
This profile maps to the catalog pair `pixi5-spine3.8` (experimental).

## Install / update

```sh
cd compatibility/profiles/pixi-5
npm install            # creates node_modules/ and package-lock.json
```

- `node_modules/` is **gitignored** (this profile's `.gitignore` and the root
  `node_modules/` rule). Only `package.json`, `package-lock.json`, this README
  and the adapter/test code are committed.
- To update, change the exact pin in `package.json`, run `npm install`, run
  `node --test scripts/test_compat_pixi5.cjs`, and review the adapter's
  `ADAPTER_REVISION` and `EXPECTED_CAPABILITIES`. The proof-key `dependencyPin`
  is derived from the installed versions, so any runtime change invalidates
  older Pixi 5 proofs.
- Never copy these packages into the repository root, the vendor bundle
  directory or another profile.

## Capabilities and honest limits

- PixiJS 5 touches `window`/`document` at import time. The adapter installs a
  minimal headless DOM shim (canvas context proxy) before requiring it; this is
  a test-only bootstrap, not a browser. `pixi-spine@2` also reads the legacy
  global `PIXI` namespace and attaches its API under `PIXI.spine`.
- Capability profile of the pinned release (asserted at detection time):
  no `Assets`, no `TextureSource`, `BaseTexture` present, no `extensions`, no
  `WebGPURenderer`, `app.view` getter and no `app.canvas` getter. A different
  patch that no longer matches fails as `ERR_PIXI5_CAPABILITY_DRIFT`.
- Spine 3.8 JSON and binary parsing are wired to the real bundled parsers.
  Binary input is family-gated from the length-prefixed `.skel` version header
  before the parser runs; a truncated payload fails closed in the real parser.
  No successful binary parse is claimed without a real `.skel` export.
- Region attachments parse without a texture through a stub loader. Mesh,
  bounding-box, path, point and clipping attachments are feature-gated
  (`ERR_PIXI5_ATTACHMENT_UNSUPPORTED`) until a reviewed atlas loader exists.
- No Pixi renderer, atlas page, texture upload, shader, baked frame or pixel
  result is claimed. The qa-matrix VC-04/08/09/10/13/14 items remain NOT RUN.

## Licensing

PixiJS is MIT licensed. The Spine runtime bundled in `pixi-spine` is licensed by
Esoteric Software (`SPINE-LICENSE` in the package; see
`references/compatibility/manifest.json` licensing notes). Do not redistribute
the runtime code or remove its notices.

## Related

- Adapter: `scripts/adapters/pixi-5-adapter.cjs`
- Tests: `scripts/test_compat_pixi5.cjs` (NOT RUN when this profile is absent)
- Fixture: `scripts/fixtures/compatibility/spine-3.8-baseline.json`
- Catalog: `references/compatibility/manifest.json`, `references/compatibility/qa-matrix.md`
