# Spine 4.1 runtime profile (isolated) — #58

This directory is an **isolated npm profile** that provides the real Spine 4.1
runtime for `scripts/adapters/spine-4.1-adapter.cjs`. It is never imported by the
shipped editor, the baseline tests or the 4.2 vendor bundles. The shipped
baseline stays PixiJS **8.22.0** + spine-pixi-v8 **4.2.120** in the repository
root; nothing here changes it.

## Exact pins

| Package | Version | Why |
|---|---|---|
| `@pixi-spine/runtime-4.1` | `4.0.6` | Community pixi-spine runtime for Spine 4.1 models. It embeds the 4.1 core (`SkeletonJson`, `SkeletonBinary`, `SkeletonData`, `Skin`, ...). |
| `@pixi-spine/base` | `4.0.6` | Peer dependency of the runtime (`^4.0.0`); shared atlas/attachment base classes. |
| `pixi.js` | `7.4.3` | Peer dependency `@pixi/core ^7.0.0` of the runtime/base packages. This profile therefore maps to the catalog pair `pixi7-spine4.1` (experimental). |

`@esotericsoftware/spine-core` has 4.1.x releases on npm, but the manifest lists
the 4.1 family under the community pixi-spine runtime, and `@pixi-spine/runtime-4.1`
is the package that matches the 3.7/3.8/4.0 pilot layout (plain CommonJS core
files, no Pixi renderer needed to parse). The package exports no `VERSION`
constant; runtime family detection is package identity plus the behavioral
adapter tests (a 4.1 fixture must load; the adapter must reject a 4.2 export even though the raw 4.1 parser only logs a version error and continues).

## Install / update

```sh
cd compatibility/profiles/spine-4.1
npm install            # creates node_modules/ and package-lock.json
```

- `node_modules/` is **gitignored** (this profile's `.gitignore` and the root
  `node_modules/` rule). Only `package.json`, `package-lock.json`, this README
  and the adapter/test code are committed.
- To update, change the exact pin in `package.json`, run `npm install`, run
  `node --test scripts/test_compat_spine41.cjs`, and review the adapter's
  `ADAPTER_REVISION`. The proof-key `dependencyPin` is derived from the
  installed versions, so any runtime change invalidates older 4.1 proofs.
- Never copy these packages into the repository root, the vendor bundle
  directory or another profile.

## Capabilities and honest limits

- JSON `SkeletonJson` **and** binary `SkeletonBinary` parsing (the 4.1 package
  ships both). Binary input is family-gated from the length-prefixed `.skel`
  version header before the parser runs; a truncated or corrupt payload fails
  closed in the real parser. No successful binary parse is claimed without a
  real `.skel` export.
- The fixture `scripts/fixtures/compatibility/spine-4.1-baseline.json` declares
  `4.1.56` (the highest 4.1 patch published on npm for the official spine-core
  line). The `@pixi-spine/runtime-4.1@4.0.6` package exposes **no exact version
  constant**: its loader accepts any `4.1.x` header (and `4.0.x`) and logs an
  error for other families. The declared patch is therefore a realistic family
  marker, not a value enforced by the runtime.
- The 4.1 loader does not enforce the export family by itself (it logs an
  error for a 4.2 header and still parses the document), so the adapter's
  family gate is the version protection.
- Region attachments parse without a texture through a stub loader. Mesh,
  bounding-box, path, point and clipping attachments are feature-gated
  (`ERR_SPINE41_ATTACHMENT_UNSUPPORTED`) until a reviewed atlas loader exists.
- No Pixi renderer, atlas page, texture upload, shader, baked frame or pixel
  result is claimed. The qa-matrix VC-04/08/09/10/13/14 items remain NOT RUN for
  this profile.

## Licensing

The Spine runtimes are licensed by Esoteric Software (`SEE SPINE-LICENSE` in the
runtime package; see `references/compatibility/manifest.json` licensing notes).
Do not redistribute the runtime code or remove its notices.

## Related

- Adapter: `scripts/adapters/spine-4.1-adapter.cjs`
- Tests: `scripts/test_compat_spine41.cjs` (NOT RUN when this profile is absent)
- Fixture: `scripts/fixtures/compatibility/spine-4.1-baseline.json`
- Catalog: `references/compatibility/manifest.json`, `references/compatibility/qa-matrix.md`
