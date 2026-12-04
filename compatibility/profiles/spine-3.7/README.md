# Spine 3.7 runtime profile (isolated) — #55 pilot

This directory is an **isolated npm profile** that provides the real Spine 3.7
runtime for `scripts/adapters/spine-3.7-adapter.cjs`. It is never imported by the
shipped editor, the baseline tests or the 4.2 vendor bundles. The shipped
baseline stays PixiJS **8.22.0** + spine-pixi-v8 **4.2.120** in the repository
root; nothing here changes it.

## Exact pins

| Package | Version | Why |
|---|---|---|
| `@pixi-spine/runtime-3.7` | `4.0.6` | Community pixi-spine runtime for Spine 3.7 models. It embeds the 3.7 core (`SkeletonJson`, `SkeletonData`, `Skin`, ...). |
| `@pixi-spine/base` | `4.0.6` | Peer dependency of the runtime (`^4.0.0`); shared atlas/attachment base classes. |
| `pixi.js` | `7.4.3` | Peer dependency `@pixi/core ^7.0.0` of the runtime/base packages. This profile therefore maps to the catalog pair `pixi7-spine3.7` (experimental). |

`@esotericsoftware/spine-core` has no published 3.7 version (its npm line starts
at 4.0.1), so the community `@pixi-spine/runtime-3.7` package is the documented
provider of the 3.7 runtime. The package exports no `VERSION` constant; runtime
family detection is package identity plus the behavioral adapter tests (a 3.7
fixture must load, a 4.2 fixture must be rejected).

## Install / update

```sh
cd compatibility/profiles/spine-3.7
npm install            # creates node_modules/ and package-lock.json
```

- `node_modules/` is **gitignored** (this profile's `.gitignore` and the root
  `node_modules/` rule). Only `package.json`, `package-lock.json`, this README
  and the adapter/test code are committed.
- To update, change the exact pin in `package.json`, run `npm install`, run
  `node --test scripts/test_compat_spine37.cjs`, and review the adapter's
  `ADAPTER_REVISION`. The proof-key `dependencyPin` is derived from the
  installed versions, so any runtime change invalidates older 3.7 proofs.
- Never copy these packages into the repository root, the vendor bundle
  directory or another profile.

## Capabilities and honest limits

- JSON `SkeletonJson` parsing only. The 3.7 package ships **no**
  `SkeletonBinary`; binary `.skel` loading fails closed with
  `ERR_SPINE37_BINARY_UNAVAILABLE` (never a JSON fallback).
- Region attachments parse without a texture through a stub loader. Mesh,
  bounding-box, path, point and clipping attachments are feature-gated
  (`ERR_SPINE37_ATTACHMENT_UNSUPPORTED`) until a reviewed atlas loader exists.
- No Pixi renderer, atlas page, texture upload, shader, baked frame or pixel
  result is claimed. The qa-matrix VC-04/08/09/10/13/14 items remain NOT RUN for
  this profile.

## Licensing

The Spine runtimes are licensed by Esoteric Software (`SEE SPINE-LICENSE` in the
runtime package; see `references/compatibility/manifest.json` licensing notes).
Do not redistribute the runtime code or remove its notices.

## Related

- Adapter: `scripts/adapters/spine-3.7-adapter.cjs`
- Tests: `scripts/test_compat_spine37.cjs` (NOT RUN when this profile is absent)
- Fixture: `scripts/fixtures/compatibility/spine-3.7-baseline.json`
- Catalog: `references/compatibility/manifest.json`, `references/compatibility/qa-matrix.md`
