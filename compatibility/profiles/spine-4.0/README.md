# Spine 4.0 runtime profile (isolated) — #57

This directory is an **isolated npm profile** that provides the real Spine 4.0
runtime for `scripts/adapters/spine-4.0-adapter.cjs`. It is never imported by the
shipped editor, the baseline tests or the 4.2 vendor bundles. The shipped
baseline stays PixiJS **8.22.0** + spine-pixi-v8 **4.2.120** in the repository
root; nothing here changes it.

## Exact pins

| Package | Version | Why |
|---|---|---|
| `@pixi-spine/runtime-4.0` | `4.0.6` | Community pixi-spine runtime for Spine 4.0 models. It embeds the 4.0 core (`SkeletonJson`, `SkeletonBinary`, `SkeletonData`, `Skin`, ...). |
| `@pixi-spine/base` | `4.0.6` | Peer dependency of the runtime (`^4.0.0`); shared atlas/attachment base classes. |
| `pixi.js` | `7.4.3` | Peer dependency `@pixi/core ^7.0.0` of the runtime/base packages. This profile therefore maps to the catalog pair `pixi7-spine4.0` (experimental). |

The community `@pixi-spine/runtime-4.0` package is the documented provider of
the 4.0 runtime in this profile. The package exports no `VERSION` constant;
runtime family detection is package identity plus the behavioral adapter tests
(a 4.0 fixture must load, a 4.2 fixture must be rejected).

## Install / update

```sh
cd compatibility/profiles/spine-4.0
npm install            # creates node_modules/ and package-lock.json
```

- `node_modules/` is **gitignored** (this profile's `.gitignore` and the root
  `node_modules/` rule). Only `package.json`, `package-lock.json`, this README
  and the adapter/test code are committed.
- To update, change the exact pin in `package.json`, run `npm install`, run
  `node --test scripts/test_compat_spine40.cjs`, and review the adapter's
  `ADAPTER_REVISION`. The proof-key `dependencyPin` is derived from the
  installed versions, so any runtime change invalidates older 4.0 proofs.
- Never copy these packages into the repository root, the vendor bundle
  directory or another profile.

## Capabilities and honest limits

- JSON `SkeletonJson` **and** binary `SkeletonBinary` parsing (the 4.0 package
  ships both). Binary input is family-gated from the length-prefixed `.skel`
  version header before the parser runs; a truncated or corrupt payload fails
  closed in the real parser. No successful binary parse is claimed without a
  real `.skel` export.
- The fixture `scripts/fixtures/compatibility/spine-4.0-baseline.json` declares
  `4.0.31`, a valid 4.0-family export version (the community package exposes no
  exact core version constant). It is a synthetic parser fixture, not an editor
  export.
- Region attachments parse without a texture through a stub loader. Mesh,
  bounding-box, path, point and clipping attachments are feature-gated
  (`ERR_SPINE40_ATTACHMENT_UNSUPPORTED`) until a reviewed atlas loader exists.
- No Pixi renderer, atlas page, texture upload, shader, baked frame or pixel
  result is claimed. The qa-matrix VC-04/08/09/10/13/14 items remain NOT RUN for
  this profile.

## Licensing

The Spine runtimes are licensed by Esoteric Software (`SEE SPINE-LICENSE` in the
runtime package; see `references/compatibility/manifest.json` licensing notes).
Do not redistribute the runtime code or remove its notices.

## Related

- Adapter: `scripts/adapters/spine-4.0-adapter.cjs`
- Tests: `scripts/test_compat_spine40.cjs` (NOT RUN when this profile is absent)
- Fixture: `scripts/fixtures/compatibility/spine-4.0-baseline.json`
- Catalog: `references/compatibility/manifest.json`, `references/compatibility/qa-matrix.md`
