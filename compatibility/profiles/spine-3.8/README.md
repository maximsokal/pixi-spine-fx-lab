# Spine 3.8 runtime profile (isolated) — #56

This directory is an **isolated npm profile** that provides the real Spine 3.8
runtime for `scripts/adapters/spine-3.8-adapter.cjs`. It is never imported by the
shipped editor, the baseline tests or the 4.2 vendor bundles. The shipped
baseline stays PixiJS **8.22.0** + spine-pixi-v8 **4.2.120** in the repository
root; nothing here changes it.

## Exact pins

| Package | Version | Why |
|---|---|---|
| `@pixi-spine/runtime-3.8` | `4.0.6` | Community pixi-spine runtime for Spine 3.8 models. It embeds the 3.8 core (`SkeletonJson`, `SkeletonBinary`, `SkeletonData`, `Skin`, ...). |
| `@pixi-spine/base` | `4.0.6` | Peer dependency of the runtime (`^4.0.0`); shared atlas/attachment base classes. |
| `pixi.js` | `7.4.3` | Peer dependency `@pixi/core ^7.0.0` of the runtime/base packages. This profile therefore maps to the catalog pair `pixi7-spine3.8` (experimental). |

`@esotericsoftware/spine-core` has no published 3.8 version on npm, so the
community `@pixi-spine/runtime-3.8` package is the documented provider of the
3.8 runtime. The package exports no `VERSION` constant; runtime family detection
is package identity plus the behavioral adapter tests (a 3.8 fixture must load,
a 4.2 fixture must be rejected).

## Install / update

```sh
cd compatibility/profiles/spine-3.8
npm install            # creates node_modules/ and package-lock.json
```

- `node_modules/` is **gitignored** (this profile's `.gitignore` and the root
  `node_modules/` rule). Only `package.json`, `package-lock.json`, this README
  and the adapter/test code are committed.
- To update, change the exact pin in `package.json`, run `npm install`, run
  `node --test scripts/test_compat_spine38.cjs`, and review the adapter's
  `ADAPTER_REVISION`. The proof-key `dependencyPin` is derived from the
  installed versions, so any runtime change invalidates older 3.8 proofs.
- Never copy these packages into the repository root, the vendor bundle
  directory or another profile.

## Capabilities and honest limits

- JSON `SkeletonJson` **and** binary `SkeletonBinary` parsing (the 3.8 package
  ships both, unlike 3.7). Binary input is family-gated from the length-prefixed
  `.skel` version header before the parser runs; a truncated or corrupt payload
  fails closed in the real parser. No successful binary parse is claimed
  without a real `.skel` export.
- The fixture `scripts/fixtures/compatibility/spine-3.8-baseline.json` declares
  `3.8.75` (the 3.8 runtime version the package knows). The 3.8 runtime logs a
  deprecation warning for exactly `3.8.75`; it still parses the JSON. That
  warning is runtime output, not an adapter result.
- Region attachments parse without a texture through a stub loader. Mesh,
  bounding-box, path, point and clipping attachments are feature-gated
  (`ERR_SPINE38_ATTACHMENT_UNSUPPORTED`) until a reviewed atlas loader exists.
- No Pixi renderer, atlas page, texture upload, shader, baked frame or pixel
  result is claimed. The qa-matrix VC-04/08/09/10/13/14 items remain NOT RUN for
  this profile.

## Licensing

The Spine runtimes are licensed by Esoteric Software (`SEE SPINE-LICENSE` in the
runtime package; see `references/compatibility/manifest.json` licensing notes).
Do not redistribute the runtime code or remove its notices.

## Related

- Adapter: `scripts/adapters/spine-3.8-adapter.cjs`
- Tests: `scripts/test_compat_spine38.cjs` (NOT RUN when this profile is absent)
- Fixture: `scripts/fixtures/compatibility/spine-3.8-baseline.json`
- Catalog: `references/compatibility/manifest.json`, `references/compatibility/qa-matrix.md`
