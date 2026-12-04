# Spine 4.3 runtime profile (isolated) — #59

This directory is an **isolated npm profile** that provides the real Spine 4.3
runtime for `scripts/adapters/spine-4.3-adapter.cjs`. It is never imported by the
shipped editor, the baseline tests or the 4.2 vendor bundles. The shipped
baseline stays PixiJS **8.22.0** + spine-pixi-v8 **4.2.120** in the repository
root; nothing here changes it.

## Exact pins

| Package | Version | Why |
|---|---|---|
| `@esotericsoftware/spine-pixi-v8` | `4.3.13` | Official Spine 4.3 runtime for PixiJS 8. It exports the 4.3 core (`SkeletonJson`, `SkeletonBinary`, `SkeletonData`, `Skin`, `RegionAttachment`, ...) plus the Pixi renderer classes. |
| `pixi.js` | `8.22.0` | Peer dependency `^8.16.0` of the runtime. The same exact Pixi pin as the shipped baseline, so the profile maps to catalog pair `pixi8-spine4.3` (experimental). |

There is **no** `@pixi-spine/runtime-4.3` package on npm (the community
pixi-spine line stops at 4.1). The manifest lists the 4.3 family under the
official `@esotericsoftware/spine-pixi-v7 or spine-pixi-v8` runtime family; this
profile uses `spine-pixi-v8` because the baseline Pixi major is 8.

The package is ESM. The adapter loads it from this profile through Node's
`require(esm)` support (Node >= 22.12, matching the profile `engines`). It
exports no `VERSION` constant; runtime family detection is package identity plus
the behavioral adapter tests (a 4.3 fixture must load; a 4.2 export must be
rejected by the adapter family gate).

## Install / update

```sh
cd compatibility/profiles/spine-4.3
npm install            # creates node_modules/ and package-lock.json
```

- `node_modules/` is **gitignored** (this profile's `.gitignore` and the root
  `node_modules/` rule). Only `package.json`, `package-lock.json`, this README
  and the adapter/test code are committed.
- To update, change the exact pin in `package.json`, run `npm install`, run
  `node --test scripts/test_compat_spine43.cjs`, and review the adapter's
  `ADAPTER_REVISION`. The proof-key `dependencyPin` is derived from the
  installed versions, so any runtime change invalidates older 4.3 proofs.
- Never copy these packages into the repository root, the vendor bundle
  directory or another profile.

## Capabilities and honest limits

- JSON `SkeletonJson` **and** binary `SkeletonBinary` parsing (both are
  exported). Binary input is family-gated from the length-prefixed `.skel`
  version header before the parser runs; a truncated or corrupt payload fails
  closed in the real parser. No successful binary parse is claimed without a
  real `.skel` export.
- The fixture `scripts/fixtures/compatibility/spine-4.3-baseline.json` declares
  `4.3.13`, the exact installed package version. Unlike the `@pixi-spine`
  packages, the official 4.3 `SkeletonJson` does **not** validate the export
  header itself (it stores whatever `skeleton.spine` string is present), so the
  adapter's family gate is the only version protection. This is tested by the
  negative test (a 4.2 export is rejected before parsing).
- Region attachments parse without a texture through a stub loader. 4.3
  computes sequence UVs/offsets against a real atlas region while parsing, so
  the stub attachment keeps the parsed sequence but skips that
  texture-dependent step. **Sequence UVs/offsets are NOT RUN**, never claimed as
  passing. Mesh, bounding-box, path, point and clipping attachments are
  feature-gated (`ERR_SPINE43_ATTACHMENT_UNSUPPORTED`) until a reviewed atlas
  loader exists.
- No Pixi renderer, atlas page, texture upload, shader, baked frame or pixel
  result is claimed. The qa-matrix VC-04/08/09/10/13/14 items remain NOT RUN for
  this profile.

## Licensing

The Spine runtimes are licensed by Esoteric Software (`SEE SPINE-LICENSE` in the
runtime package; see `references/compatibility/manifest.json` licensing notes).
Do not redistribute the runtime code or remove its notices.

## Related

- Adapter: `scripts/adapters/spine-4.3-adapter.cjs`
- Tests: `scripts/test_compat_spine43.cjs` (NOT RUN when this profile is absent)
- Fixture: `scripts/fixtures/compatibility/spine-4.3-baseline.json`
- Catalog: `references/compatibility/manifest.json`, `references/compatibility/qa-matrix.md`
