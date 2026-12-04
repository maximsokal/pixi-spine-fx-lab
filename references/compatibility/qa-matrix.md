# Runtime Compatibility — RED→GREEN / Verification Matrix

> This is an acceptance specification, not a report that all versions already pass.

## Per-pair evidence table
| ID | Check | Required proof |
|---|---|---|
| VC-01 | Correct target selection | profile `Pixi major + Spine export major.minor + exact package patch` logged; mismatches rejected with actionable error |
| VC-02 | JSON skeleton | reads valid matching-version JSON and rejects wrong major.minor |
| VC-03 | Binary `.skel` | correct binary loader works; corrupt/unknown version fails closed |
| VC-04 | Multi-page `.atlas` | every atlas image resolves with correct alpha/PMAs and textures; missing-page error retains previous preview |
| VC-05 | Attachments | region, weighted/unweighted mesh, deform, linked mesh and clipping work or have explicit feature gate |
| VC-06 | Advanced features | skins, events, draw order, animation mixing, two-color tint, physics constraints, sequence attachments per version; do not mark unsupported as passed |
| VC-07 | Time/pose | deterministic manual skeletal updates, reset, skin and animation selection, exact 60-FPS bake timestamps |
| VC-08 | Renderer | WebGL 1, WebGL 2, true WebGPU (where supported) with detected backend, NOT RUN where impossible |
| VC-09 | Filters | compiles shader against actual Pixi API, nonzero visible effect, correct blending/alpha, resource cleanup |
| VC-10 | Pixels | RGBA straight-alpha PNG at alpha 0,64,128,255; no double PMA or black fringes; correct orientation and crop |
| VC-11 | Export package | correct package dependencies and installation instructions; no incompatible alias; exported example runs |
| VC-12 | Offline | single-file packaged resources load with networking disabled; no untrusted live CDN |
| VC-13 | Camera/bake | identical output same backend/seed/camera variants, independent of zoom and guide visibility |
| VC-14 | Failure and cancel | no partial ZIP, error includes selected profile, original scene restored, no resource leaks |
| VC-15 | Resource guards | hard cap on texture size, GPU buffers, per-effect particles and renderer cache; limits in Low/Balanced/High |
| VC-16 | Regression | baseline pinned Pixi 8.22 + Spine 4.2.120 remains byte-identical in dependency manifest and unchanged behavior |

## RED→GREEN gates
1. Before an adapter is implemented, run at least one genuine failing feature/compatibility test against a selected incompatibility; merely failing because of missing runtime installation is insufficient evidence of a product bug.
2. Make focused loader tests pass first, then render, custom filters, PNG export, developer ZIP, reuse/cleanup. Record expected and actual data bytes and selected backend.
3. Positive fixtures: one valid JSON and one valid binary export for each supported Spine major.minor; multi-page atlas; mesh+clipping; features that exist for that release. Negative fixtures: wrong version, missing texture, corrupt binary, forbidden WebGPU.
4. Test WebGL 1 explicitly if claimed; Pixi 7 and earlier must NOT be labeled WebGPU. Pixi 8 and 4.3 require independent compatibility proof. Do not infer cross-runtime equality of render bytes.
5. Run existing smoke_editor.cjs in baseline environment and an adapted version of tests per profile. A path that cannot run must be `NOT RUN` with reason, not `PASS`.

## Release evidence record (proposed)
```json
{
  "profileId": "spine4.3-pixi8-example",
  "status": "NOT_RUN",
  "runtime": {"pixi": "PIN_REQUIRED", "spine": "PIN_REQUIRED"},
  "assetExport": "4.3",
  "backendActual": null,
  "environment": {"browser": null, "GPU": null},
  "checks": {"VC-01": "NOT_RUN", "VC-02": "NOT_RUN", "VC-10": "NOT_RUN"},
  "sourceCommit": null,
  "limitations": ["Documentation only; no adapter implemented"]
}
```

## Interop/security/license
Record upstream repository, exact artifact patch, SHA256 and Spine Runtime licensing/redistribution terms. Avoid shipping copies of third-party runtimes without proper licenses/notices; do not remove or weaken the current editor's spine licensing requirements.

Sources: https://esotericsoftware.com/spine-pixi · https://esotericsoftware.com/spine-versioning · https://pixijs.com/8.x/guides/migrations/v8 · https://github.com/pixijs-userland/spine

## Version-scoped receipt association (COMPAT-EDG-01–06, #54)

`require('./scripts/compatibility-proof.cjs')` exposes `proofKey(identity)` and `associate(identity, receipt, checkId)`. The v1 identity shape is illustrated by `scripts/test_compatibility_proof.cjs`. It binds the exact baseline runtime pins, adapter and runtime byte digests, Spine export version/format, skeleton and atlas byte digests, unique original atlas-page names and image digests, requested and actual renderer, browser/GPU, fixture ID/digest, settings/transform digests, source commit and proof revision. Page mapping order does not change identity; exact name-to-image assignment does. Unknown profiles, unsupported versions, absent/malformed fields and mismatched actual renderers are rejected. Generic `webgl` may match actual WebGL 1 or 2, but a WebGPU request never matches a WebGL fallback.

A receipt is `{proofKey, checkId, status}` with a specific VC-01–16 ID and PASS/FAIL/NOT_RUN. Association returns `{matches, priorStatus, currentStatus: 'NOT_RUN'}`. A matching receipt is only a pointer to previous evidence, never evidence that the current check ran. This helper is not a signature, certificate, runtime probe, asset loader or verifier of actual bytes. The trusted test runner must hash the actual artifacts and canonical settings/transforms, verify complete atlas bindings and independently establish all backend/environment facts; a claimed digest or caller-supplied status is not proof. The first opt-in integration with the existing real Spineboy binary runner is described below; other versioned runners remain pending. Only the current baseline profile is accepted, not alternative runtime adapters.

Run `node --test scripts/test_compatibility_proof.cjs` for focused identity and stale-receipt guards. The fixtures are synthetic metadata with real SHA256 calculations, not actual Spine imports or GPU acceptance.

### Real Spineboy loader runner integration

The existing `scripts/test_real_spine_binary.cjs` now also rejects a JSON export with a deliberately incompatible 4.3 metadata version and asserts that the previous model and asset ownership are retained. Its optional `FX_BINARY_QA_RECEIPTS=/absolute/path/outside-checkout/loader-receipts.json` environment variable writes a local receipt bundle after both requested backend runs complete and their existing asset, ZIP and offline assertions pass. The output must not already exist; the checkout must be clean with the same HEAD before and after the run. The existing official fixture hashes remain mandatory.

`compatibility-run-receipt.cjs` hashes the actual built HTML, runner and source asset bytes, checks both vendor binaries and notices against the template manifest, and binds the known single-page official fixture. It does not implement a generic atlas parser. The runner observes the actual renderer context and GPU/adapter identity from the running Pixi renderer, records browser version and observed viewport/model/subject transforms. Missing GPU identity or an incompatible actual renderer prevents receipt creation. Only VC-02 and VC-03 loader receipts are emitted; no VC-04/08/11 or full-profile certification is inferred from this fixture. The report contains identities and associated PASS records; it is not a signed certificate. All records are collected before the file is written; failed assertions never emit a success bundle. A receipt can be associated with historical evidence but does not promote a new run from NOT_RUN.

Focused tests: `node --test scripts/test_compatibility_proof.cjs scripts/test_compatibility_run_receipt.cjs`. These use real filesystem bytes and SHA256 over synthetic fixture files, not a real Spine runtime or GPU. The full browser runner still requires the licensed, pinned official assets, a clean actual checkout and a working Chromium/Playwright renderer. No new third-party assets or runtime dependencies are shipped.

## Version-scoped proof-key registry and export-header fixtures (slice 1, #54)

Implemented in this checkout:

- `scripts/compatibility-proof-registry.cjs`: an in-memory, dependency-free registry. A proof key is exactly `{spineExportMajorMinor, pixiRuntimeId, dependencyPin, assetId, backend, fixtureId, proofRevision}`; `dependencyPin` is one canonical no-whitespace string that must change whenever the runtime pair **or** adapter revision changes. `register(key, evidence)` stores frozen, structured-cloned evidence; `query(key)` returns `missing`, `valid` or `invalidated` with reasons when the current scope's Spine export family, Pixi runtime id, dependency pin or observed backend no longer matches. Invalidated entries never return their stale evidence, and evidence becomes `valid` again only when the current scope matches its key exactly (re-registering under a new scope is the normal path).
- `scripts/compatibility-export-header.cjs`: a header-only version guard. JSON text is scanned string/brace-aware for `skeleton.spine` without building the document object graph; `.skel` bytes are read as the 8-byte hash plus length-prefixed version string. Both are rejected before any skeleton parse or atlas allocation.
- `scripts/fixtures/compatibility/`: small synthetic Spine-JSON-shaped fixtures declaring 3.8.75, 4.1.99, 4.3.1 (RED) and 4.2.43 (GREEN). They are header fixtures, not loadable skeletons.
- `scripts/test_compat_proof_matrix.cjs`: 9 focused Node tests covering the registry lifecycle, backend honesty and malformed-key rejection.

RED→GREEN matrix for the 4.2 baseline runtime:

| Fixture | Declared | Header guard | Existing metadata guard |
|---|---|---|---|
| `spine-3.8-mismatch.json` | 3.8.75 | RED: rejected, `ERR_SPINE_EXPORT_VERSION` | rejected |
| `spine-4.1-mismatch.json` | 4.1.99 | RED: rejected | rejected |
| `spine-4.3-mismatch.json` | 4.3.1 | RED: rejected | rejected |
| `spine-4.2-baseline.json` | 4.2.43 | GREEN: accepted | accepted |
| `assets/template/sample/Doctor_head.json` | 4.2.43 | GREEN: accepted | accepted |
| synthetic `.skel` header (8 hash bytes + version) | 3.8/4.1/4.3 vs 4.2 | RED: rejected | n/a (binary needs a parser) |
| synthetic `.skel` header | 4.2.43 | GREEN: accepted | n/a |

The header test also proves rejection happens before parsing: a document with a valid 4.2 header and a deliberately invalid tail is accepted by the header guard while `JSON.parse` fails, and the same document with a 4.3 header fails with the version error rather than a JSON syntax error.

Backend honesty: a key claiming `webgpu` is never satisfied by an observed `webgl1`/`webgl2`; a generic `webgl` key is satisfied by either WebGL version but never by WebGPU. A `null` observed backend neither certifies nor invalidates a claim.

Limitations and NOT RUN status:

- The registry is a metadata cache, not a signature, runtime probe or certificate. Evidence is caller-supplied; the trusted runner must still hash artifacts and establish backend facts.
- The header guard validates the declared version string only. It does not prove that a matching export loads, renders or preserves pixels.
- No real `.skel` fixture is produced here: a genuine binary export requires the Spine Editor or the licensed official Spineboy export. The header-only synthetic fixture covers the version gate; `scripts/test_real_spine_binary.cjs` covers the real binary parser when that fixture is supplied.
- Real alternate-runtime pairs (for example Pixi 7 + Spine 4.3, or Pixi 8 + Spine 4.3) remain **NOT RUN**: no alternate runtime is installed in this environment and installing one requires separate approval. The baseline stays Pixi 8.22.0 + spine-pixi-v8 4.2.120.

Run `node --test scripts/test_compat_proof_matrix.cjs` for this slice.

## Spine 3.7 isolated profile and adapter (#55 pilot)

Implemented in this checkout:

- `compatibility/profiles/spine-3.7/` is an isolated npm profile with `@pixi-spine/runtime-3.7@4.0.6`, `@pixi-spine/base@4.0.6` and `pixi.js@7.4.3` (the `@pixi/core ^7` peer). It maps to catalog pair `pixi7-spine3.7` (experimental). Its `node_modules/` is gitignored; only `package.json`, `package-lock.json`, the profile README and the adapter/test code are committed. The shipped root baseline (Pixi 8.22.0 + spine-pixi-v8 4.2.120) is unchanged and is never imported by the profile.
- `scripts/adapters/spine-3.7-adapter.cjs` loads the 3.7 runtime only from the profile, detects the runtime family, gates exports to the 3.7 family before parsing, parses JSON with the real `SkeletonJson`, summarizes skeleton data (bones, slots, skins, animations, events), and derives proof-registry scope/keys from the installed exact versions (`pixi7`, dependency pin `@pixi-spine/runtime-3.7@4.0.6+@pixi-spine/base@4.0.6+pixi.js@7.4.3+adapter@rev1`).
- `scripts/fixtures/compatibility/spine-3.7-baseline.json`: synthetic 3.7-shaped JSON (declares 3.7.18; bones, slot, region attachment, event, rotate animation). It is a parser fixture, not an editor export.
- `scripts/test_compat_spine37.cjs`: 8 focused Node tests.

RED→GREEN evidence:

| Check | Result |
|---|---|
| RED: 3.7 fixture through the 4.2 baseline header guard (`assertHeader(text, '4.2', 'json')`) | rejected, `ERR_SPINE_EXPORT_VERSION` |
| GREEN: same fixture through the real 3.7 profile (`SkeletonJson.readSkeletonData`) | parsed: version 3.7.18, 2 bones, 1 slot, skin `default`, animation `wave`, event `ping`, region attachment 32×16 |
| Negative: synthetic 4.2 fixture and real `Doctor_head.json` through the 3.7 adapter | rejected before parse, `ERR_SPINE37_EXPORT_VERSION`; the raw 3.7 parser also fails structurally on the 4.2 sample |
| Proof registry: 3.7 key under the 3.7 scope | `valid`; switching the scope to the 4.2 baseline pin (`pixi8`, 4.2) returns `invalidated` with version/pin/runtime reasons and no stale evidence |
| Proof registry: 4.2 key under the 3.7 scope | `invalidated` |
| Guard: `pixi7-spine3.7` | `experimental`, `usable: false`; `assertSupportedPair` rejects |

Honest NOT RUN behavior: when the profile is not installed, the runtime tests are reported as **NOT RUN** (node:test skip with the reason) and every adapter entry point throws `ERR_SPINE37_NOT_INSTALLED`; it never falls back to the 4.2 baseline. The RED header-guard, profile-status and guard tests still run without the profile.

Limitations: JSON only (the 3.7 package ships no `SkeletonBinary`, so binary loading is `ERR_SPINE37_BINARY_UNAVAILABLE`); region attachments only (other attachment types are feature-gated); no renderer, atlas, shader, bake or pixel claim. VC-01..VC-16 are not certified for this pair; only the loader-level RED→GREEN above is evidence.

Run `node --test scripts/test_compat_spine37.cjs` (from the repository root, after `npm install` in the profile).

## Spine 3.8 isolated profile and adapter (#56)

Implemented in this checkout:

- `compatibility/profiles/spine-3.8/` is an isolated npm profile with `@pixi-spine/runtime-3.8@4.0.6`, `@pixi-spine/base@4.0.6` and `pixi.js@7.4.3` (the `@pixi/core ^7` peer). It maps to catalog pair `pixi7-spine3.8` (experimental). Its `node_modules/` is gitignored; only `package.json`, `package-lock.json`, the profile README and the adapter/test code are committed. The shipped root baseline (Pixi 8.22.0 + spine-pixi-v8 4.2.120) is unchanged and is never imported by the profile.
- `scripts/adapters/spine-3.8-adapter.cjs` loads the 3.8 runtime only from the profile, detects the runtime family, gates JSON exports to the 3.8 family before parsing, parses JSON with the real `SkeletonJson`, parses binary `.skel` bytes with the real `SkeletonBinary` (family-gated from the length-prefixed header, since 3.8 ships both parsers), summarizes skeleton data (bones, slots, skins, animations, events), and derives proof-registry scope/keys from the installed exact versions (`pixi7`, dependency pin `@pixi-spine/runtime-3.8@4.0.6+@pixi-spine/base@4.0.6+pixi.js@7.4.3+adapter@rev1`).
- `scripts/fixtures/compatibility/spine-3.8-baseline.json`: synthetic 3.8-shaped JSON (declares 3.8.75; bones, slot, array-form skin with region attachment, event, rotate animation). It is a parser fixture, not an editor export.
- `scripts/test_compat_spine38.cjs`: 8 focused Node tests (7 pass + 1 skip when the profile is installed).

RED→GREEN evidence:

| Check | Result |
|---|---|
| RED: 3.8 fixture through the 4.2 baseline header guard (`assertHeader(text, '4.2', 'json')`) | rejected, `ERR_SPINE_EXPORT_VERSION` |
| GREEN: same fixture through the real 3.8 profile (`SkeletonJson.readSkeletonData`) | parsed: version 3.8.75, 2 bones, 1 slot, skin `default`, animation `wave`, event `ping`, region attachment 32×16 |
| Negative: synthetic 4.2 fixture and real `Doctor_head.json` through the 3.8 adapter | rejected before parse, `ERR_SPINE38_EXPORT_VERSION`; the raw 3.8 parser also fails structurally on the 4.2 sample |
| Binary: 3.8 `.skel` header + truncated payload | reaches the real `SkeletonBinary` and fails closed (`RangeError`, DataView bounds); never a JSON fallback |
| Binary: 4.2 `.skel` header through the 3.8 adapter | rejected from the header, `ERR_SPINE38_EXPORT_VERSION` |
| Binary: truncated `.skel` header | rejected by the shared header guard, `ERR_SPINE_EXPORT_HEADER` |
| Proof registry: 3.8 key under the 3.8 scope | `valid`; switching the scope to the 4.2 baseline pin (`pixi8`, 4.2) returns `invalidated` with version/pin/runtime reasons and no stale evidence |
| Proof registry: 4.2 key under the 3.8 scope | `invalidated` |
| Guard: `pixi7-spine3.8` | `experimental`, `usable: false`; `assertSupportedPair` rejects |

Honest NOT RUN behavior: when the profile is not installed, the runtime tests are reported as **NOT RUN** (node:test skip with the reason) and every adapter entry point throws `ERR_SPINE38_NOT_INSTALLED`; it never falls back to the 4.2 baseline. Proven by temporarily renaming the profile's `node_modules`: 4 runtime tests NOT RUN, the header-guard/guard tests pass and the absent-profile test asserts the fail-closed errors; `node_modules` was restored afterwards. The RED header-guard, profile-status and guard tests still run without the profile.

Limitations: JSON and binary parsing are wired to the real parsers, but no real `.skel` export is available, so binary success is NOT RUN (only the family gate and fail-closed behavior are proven). Region attachments only (other attachment types are feature-gated). The 3.8 runtime logs a deprecation warning for exports declaring exactly 3.8.75. No renderer, atlas, shader, bake or pixel claim. VC-01..VC-16 are not certified for this pair; only the loader-level RED→GREEN above is evidence.

Run `node --test scripts/test_compat_spine38.cjs` (from the repository root, after `npm install` in the profile).

## Spine 4.0 isolated profile and adapter (#57)

Implemented in this checkout:

- `compatibility/profiles/spine-4.0/` is an isolated npm profile with `@pixi-spine/runtime-4.0@4.0.6`, `@pixi-spine/base@4.0.6` and `pixi.js@7.4.3` (the `@pixi/core ^7` peer). It maps to catalog pair `pixi7-spine4.0` (experimental). Its `node_modules/` is gitignored; only `package.json`, `package-lock.json`, the profile README and the adapter/test code are committed. The shipped root baseline (Pixi 8.22.0 + spine-pixi-v8 4.2.120) is unchanged and is never imported by the profile.
- `scripts/adapters/spine-4.0-adapter.cjs` loads the 4.0 runtime only from the profile, detects the runtime family, gates JSON exports to the 4.0 family before parsing, parses JSON with the real `SkeletonJson`, parses binary `.skel` bytes with the real `SkeletonBinary` (family-gated from the length-prefixed header), summarizes skeleton data (bones, slots, skins, animations, events), and derives proof-registry scope/keys from the installed exact versions (`pixi7`, dependency pin `@pixi-spine/runtime-4.0@4.0.6+@pixi-spine/base@4.0.6+pixi.js@7.4.3+adapter@rev1`).
- `scripts/fixtures/compatibility/spine-4.0-baseline.json`: synthetic 4.0-shaped JSON (declares 4.0.31; bones, slot, array-form skin with region attachment, event, rotate animation). It is a parser fixture, not an editor export.
- `scripts/test_compat_spine40.cjs`: 8 focused Node tests (7 pass + 1 skip when the profile is installed).

RED→GREEN evidence:

| Check | Result |
|---|---|
| RED: 4.0 fixture through the 4.2 baseline header guard (`assertHeader(text, '4.2', 'json')`) | rejected, `ERR_SPINE_EXPORT_VERSION` |
| GREEN: same fixture through the real 4.0 profile (`SkeletonJson.readSkeletonData`) | parsed: version 4.0.31, 2 bones, 1 slot, skin `default`, animation `wave`, event `ping`, region attachment 32×16 |
| Negative: synthetic 4.2 fixture and real `Doctor_head.json` through the 4.0 adapter | rejected before parse, `ERR_SPINE40_EXPORT_VERSION`; the raw 4.0 parser also fails structurally on the 4.2 sample |
| Binary: 4.0 `.skel` header + truncated payload | reaches the real `SkeletonBinary` and fails closed (`RangeError`, DataView bounds); never a JSON fallback |
| Binary: 4.2 `.skel` header through the 4.0 adapter | rejected from the header, `ERR_SPINE40_EXPORT_VERSION` |
| Binary: truncated `.skel` header | rejected by the shared header guard, `ERR_SPINE_EXPORT_HEADER` |
| Proof registry: 4.0 key under the 4.0 scope | `valid`; switching the scope to the 4.2 baseline pin (`pixi8`, 4.2) returns `invalidated` with version/pin/runtime reasons and no stale evidence |
| Proof registry: 4.2 key under the 4.0 scope | `invalidated` |
| Guard: `pixi7-spine4.0` | `experimental`, `usable: false`; `assertSupportedPair` rejects |

Honest NOT RUN behavior: when the profile is not installed, the runtime tests are reported as **NOT RUN** (node:test skip with the reason) and every adapter entry point throws `ERR_SPINE40_NOT_INSTALLED`; it never falls back to the 4.2 baseline. Proven by temporarily renaming the profile's `node_modules`: 4 runtime tests NOT RUN, the header-guard/guard tests pass and the absent-profile test asserts the fail-closed errors; `node_modules` was restored afterwards. The RED header-guard, profile-status and guard tests still run without the profile.

Limitations: JSON and binary parsing are wired to the real parsers, but no real `.skel` export is available, so binary success is NOT RUN (only the family gate and fail-closed behavior are proven). Region attachments only (other attachment types are feature-gated). No renderer, atlas, shader, bake or pixel claim. VC-01..VC-16 are not certified for this pair; only the loader-level RED→GREEN above is evidence.

Run `node --test scripts/test_compat_spine40.cjs` (from the repository root, after `npm install` in the profile).

## Spine 4.1 isolated profile and adapter (#58)

Implemented in this checkout:

- `compatibility/profiles/spine-4.1/` is an isolated npm profile with `@pixi-spine/runtime-4.1@4.0.6`, `@pixi-spine/base@4.0.6` and `pixi.js@7.4.3` (the `@pixi/core ^7` peer). It maps to catalog pair `pixi7-spine4.1` (experimental). Its `node_modules/` is gitignored; only `package.json`, `package-lock.json`, the profile README and the adapter/test code are committed. The shipped root baseline (Pixi 8.22.0 + spine-pixi-v8 4.2.120) is unchanged and is never imported by the profile.
- `scripts/adapters/spine-4.1-adapter.cjs` loads the 4.1 runtime only from the profile, detects the runtime family, gates JSON exports to the 4.1 family before parsing, parses JSON with the real `SkeletonJson`, parses binary `.skel` bytes with the real `SkeletonBinary` (family-gated from the length-prefixed header), summarizes skeleton data (bones, slots, skins, animations, events), and derives proof-registry scope/keys from the installed exact versions (`pixi7`, dependency pin `@pixi-spine/runtime-4.1@4.0.6+@pixi-spine/base@4.0.6+pixi.js@7.4.3+adapter@rev1`).
- `scripts/fixtures/compatibility/spine-4.1-baseline.json`: synthetic 4.1-shaped JSON (declares 4.1.56; bones, slot, array-form skin with region attachment, event, rotate animation). It is a parser fixture, not an editor export. The runtime package exposes no exact version constant and accepts any 4.1.x header, so the patch is a family marker.
- `scripts/test_compat_spine41.cjs`: 8 focused Node tests (7 pass + 1 skip when the profile is installed).

RED→GREEN evidence:

| Check | Result |
|---|---|
| RED: 4.1 fixture through the 4.2 baseline header guard (`assertHeader(text, '4.2', 'json')`) | rejected, `ERR_SPINE_EXPORT_VERSION` |
| GREEN: same fixture through the real 4.1 profile (`SkeletonJson.readSkeletonData`) | parsed: version 4.1.56, 2 bones, 1 slot, skin `default`, animation `wave`, event `ping`, region attachment 32×16 |
| Negative: synthetic 4.2 fixture and real `Doctor_head.json` through the 4.1 adapter | rejected before parse, `ERR_SPINE41_EXPORT_VERSION`; the raw 4.1 parser only logs a version error and still parses the 4.2 sample with real attachment classes, so the adapter family gate - not the runtime - is the version protection |
| Binary: 4.1 `.skel` header + truncated payload | reaches the real `SkeletonBinary` and fails closed (`RangeError`, DataView bounds); never a JSON fallback |
| Binary: 4.2 `.skel` header through the 4.1 adapter | rejected from the header, `ERR_SPINE41_EXPORT_VERSION` |
| Binary: truncated `.skel` header | rejected by the shared header guard, `ERR_SPINE_EXPORT_HEADER` |
| Proof registry: 4.1 key under the 4.1 scope | `valid`; switching the scope to the 4.2 baseline pin (`pixi8`, 4.2) returns `invalidated` with version/pin/runtime reasons and no stale evidence |
| Proof registry: 4.2 key under the 4.1 scope | `invalidated` |
| Guard: `pixi7-spine4.1` | `experimental`, `usable: false`; `assertSupportedPair` rejects |

Honest NOT RUN behavior: when the profile is not installed, the runtime tests are reported as **NOT RUN** (node:test skip with the reason) and every adapter entry point throws `ERR_SPINE41_NOT_INSTALLED`; it never falls back to the 4.2 baseline. Proven by temporarily renaming the profile's `node_modules`: 4 runtime tests NOT RUN, the header-guard/guard tests pass and the absent-profile test asserts the fail-closed errors; `node_modules` was restored afterwards. The RED header-guard, profile-status and guard tests still run without the profile.

Limitations: JSON and binary parsing are wired to the real parsers, but no real `.skel` export is available, so binary success is NOT RUN (only the family gate and fail-closed behavior are proven). Region attachments only (other attachment types are feature-gated). No renderer, atlas, shader, bake or pixel claim. VC-01..VC-16 are not certified for this pair; only the loader-level RED→GREEN above is evidence.

Run `node --test scripts/test_compat_spine41.cjs` (from the repository root, after `npm install` in the profile).

## Spine 4.3 isolated profile and adapter (#59)

Implemented in this checkout:

- `compatibility/profiles/spine-4.3/` is an isolated npm profile with `@esotericsoftware/spine-pixi-v8@4.3.13` (the official 4.3 runtime) and `pixi.js@8.22.0` (its `^8.16.0` peer, the same exact Pixi pin as the baseline). It maps to catalog pair `pixi8-spine4.3` (experimental). There is **no** `@pixi-spine/runtime-4.3` package on npm; the manifest lists 4.3 under the official `spine-pixi-v7/v8` family, and v8 matches the baseline Pixi major. Its `node_modules/` is gitignored; only `package.json`, `package-lock.json`, the profile README and the adapter/test code are committed. The shipped root baseline (Pixi 8.22.0 + spine-pixi-v8 4.2.120) is unchanged and is never imported by the profile.
- `scripts/adapters/spine-4.3-adapter.cjs` loads the 4.3 runtime only from the profile (ESM loaded through Node `require(esm)`, available since 22.12), detects the runtime family, gates JSON exports to the 4.3 family before parsing, parses JSON with the real `SkeletonJson`, parses binary `.skel` bytes with the real `SkeletonBinary` (family-gated from the length-prefixed header), summarizes skeleton data (bones, slots, skins, animations, events), and derives proof-registry scope/keys from the installed exact versions (`pixi8`, dependency pin `@esotericsoftware/spine-pixi-v8@4.3.13+pixi.js@8.22.0+adapter@rev1`).
- `scripts/fixtures/compatibility/spine-4.3-baseline.json`: synthetic 4.3-shaped JSON (declares 4.3.13, the exact installed package version; bones, slot, array-form skin with region attachment, event, rotate animation). It is a parser fixture, not an editor export.
- `scripts/test_compat_spine43.cjs`: 8 focused Node tests (7 pass + 1 skip when the profile is installed).

RED→GREEN evidence:

| Check | Result |
|---|---|
| RED: 4.3 fixture through the 4.2 baseline header guard (`assertHeader(text, '4.2', 'json')`) | rejected, `ERR_SPINE_EXPORT_VERSION` |
| GREEN: same fixture through the real 4.3 profile (`SkeletonJson.readSkeletonData`) | parsed: version 4.3.13, 2 bones, 1 slot, skin `default`, animation `wave`, event `ping`, region attachment 32×16 |
| Negative: synthetic 4.2 fixture and real `Doctor_head.json` through the 4.3 adapter | rejected before parse, `ERR_SPINE43_EXPORT_VERSION` |
| Negative (raw parser): 4.2 sample through the 4.3 `SkeletonJson` with real attachment classes | fails on 4.2-only path-constraint data (`Path constraint not found`); never silently parses. The official 4.3 loader does **not** validate the header itself, so the adapter family gate is the only version protection |
| Binary: 4.3 `.skel` header + truncated payload | reaches the real `SkeletonBinary` and fails closed (`RangeError`, DataView bounds); never a JSON fallback |
| Binary: 4.2 `.skel` header through the 4.3 adapter | rejected from the header, `ERR_SPINE43_EXPORT_VERSION` |
| Binary: truncated `.skel` header | rejected by the shared header guard, `ERR_SPINE_EXPORT_HEADER` |
| Proof registry: 4.3 key under the 4.3 scope | `valid`; switching the scope to the 4.2 baseline pin (`pixi8`, 4.2) returns `invalidated` with version/pin reasons and no stale evidence (both scopes are Pixi 8, so no Pixi-runtime reason is expected) |
| Proof registry: 4.2 key under the 4.3 scope | `invalidated` |
| Guard: `pixi8-spine4.3` | `experimental`, `usable: false`; `assertSupportedPair` rejects |

Honest NOT RUN behavior: when the profile is not installed, the runtime tests are reported as **NOT RUN** (node:test skip with the reason) and every adapter entry point throws `ERR_SPINE43_NOT_INSTALLED`; it never falls back to the 4.2 baseline. Proven by temporarily renaming the profile's `node_modules`: 4 runtime tests NOT RUN, the header-guard/guard tests pass and the absent-profile test asserts the fail-closed errors; `node_modules` was restored afterwards.

Limitations: JSON and binary parsing are wired to the real parsers, but no real `.skel` export is available, so binary success is NOT RUN (only the family gate and fail-closed behavior are proven). Region attachments only; 4.3 computes sequence UVs against a real atlas region during parsing, so the no-atlas stub loader skips that texture-dependent step and **sequence attachments are NOT RUN** (never claimed as passing). The official 4.3 `SkeletonJson` does not validate the export header itself; only the adapter family gate does. No renderer, atlas, shader, bake or pixel claim. VC-01..VC-16 are not certified for this pair; only the loader-level RED→GREEN above is evidence.

Run `node --test scripts/test_compat_spine43.cjs` (from the repository root, after `npm install` in the profile).

## PixiJS 5 isolated profile and adapter (#61)

Implemented in this checkout:

- `compatibility/profiles/pixi-5/` is an isolated npm profile with `pixi.js@5.3.12` and `pixi-spine@2.1.2` (the community package published for PixiJS 5, bundling the Spine 3.8 core). It maps to catalog pair `pixi5-spine3.8` (experimental). The manifest's `pixi-spine@3.x` candidate hint is **not installable on Pixi 5**: the `@pixi-spine/*` 3.1.x packages peer on `@pixi/core ^6.1.0`. The profile README records that correction instead of forcing an incompatible pin. Its `node_modules/` is gitignored; only `package.json`, `package-lock.json`, the profile README and the adapter/test code are committed. The shipped root baseline (Pixi 8.22.0 + spine-pixi-v8 4.2.120) is unchanged and is never imported by the profile.
- `scripts/adapters/pixi-5-adapter.cjs` loads PixiJS 5 and the bundled Spine 3.8 core only from the profile, installs the minimal headless DOM shim Pixi 5 needs at import time, sets the legacy global `PIXI` namespace that `pixi-spine@2` reads, detects the Pixi major from the real `PIXI.VERSION` constant, asserts the reviewed capability profile (`assets:false`, `textureSource:false`, `baseTexture:true`, `extensions:false`, `webgpu:false`, `app.view`, no `app.canvas`), gates those APIs with `ERR_PIXI5_CAPABILITY`, gates Spine exports to the 3.8 family before parsing, parses JSON and binary with the real `SkeletonJson`/`SkeletonBinary`, and derives proof-registry scope/keys from the installed exact versions (`pixi5`, dependency pin `pixi.js@5.3.12+pixi-spine@2.1.2+adapter@rev1`).
- `scripts/test_compat_pixi5.cjs`: 9 focused Node tests (8 pass + 1 skip when the profile is installed).

RED→GREEN evidence:

| Check | Result |
|---|---|
| RED: 3.8 fixture through the 4.2 baseline header guard (`assertHeader(text, '4.2', 'json')`) | rejected, `ERR_SPINE_EXPORT_VERSION` |
| GREEN: same fixture through the real PixiJS 5 + pixi-spine profile | parsed: Pixi `5.3.12` from `PIXI.VERSION`, Spine 3.8 runtime `pixi-spine@2.1.2`, version 3.8.75, 2 bones, 1 slot, skin `default`, animation `wave`, event `ping`, region attachment 32×16 |
| Negative: synthetic 4.2 fixture and real `Doctor_head.json` through the Pixi 5 adapter | rejected before parse, `ERR_PIXI5_EXPORT_VERSION` |
| Capability gates | `applicationView` present; `assets`, `textureSource`, `extensions`, `webgpu` rejected with `ERR_PIXI5_CAPABILITY`; unknown capability rejected |
| Binary: 4.2 `.skel` header through the Pixi 5 adapter | rejected from the header, `ERR_PIXI5_EXPORT_VERSION` |
| Binary: 3.8 `.skel` header + truncated payload | reaches the real `SkeletonBinary` and fails closed (DataView bounds); never a JSON fallback |
| Proof registry: Pixi 5 key under the Pixi 5 scope | `valid`; switching the scope to the 4.2 baseline pin (`pixi8`, 4.2) returns `invalidated` with version/pin/runtime reasons and no stale evidence |
| Guard: `pixi5-spine3.8` | `experimental`, `usable: false`; `assertSupportedPair` rejects |

Honest NOT RUN behavior: when the profile is not installed, the runtime tests are reported as **NOT RUN** (node:test skip with the reason) and every adapter entry point throws `ERR_PIXI5_NOT_INSTALLED`; it never falls back to the 4.2 baseline. Proven by temporarily renaming the profile's `node_modules`: 5 tests NOT RUN, the header-guard/guard tests pass and the absent-profile test asserts the fail-closed errors; `node_modules` was restored afterwards.

Limitations: PixiJS 5 needs a headless DOM shim and the legacy global `PIXI` namespace (documented, not hidden). JSON and binary parsing are wired to the real parsers, but no real `.skel` export is available, so binary success is NOT RUN. Region attachments only. No renderer, atlas, shader, bake or pixel claim; VC-01..VC-16 are not certified for this pair.

Run `node --test scripts/test_compat_pixi5.cjs` (from the repository root, after `npm install` in the profile).

## PixiJS 6 isolated profile and adapter (#62)

Implemented in this checkout:

- `compatibility/profiles/pixi-6/` is an isolated npm profile with `pixi.js@6.5.10`, `@pixi-spine/runtime-3.8@3.1.2` and `@pixi-spine/base@3.1.2` (peers on `@pixi/* ^6.1.0`). It maps to catalog pair `pixi6-spine3.8` (experimental). Its `node_modules/` is gitignored; only `package.json`, `package-lock.json`, the profile README and the adapter/test code are committed. The shipped root baseline is unchanged and never imported.
- `scripts/adapters/pixi-6-adapter.cjs` loads PixiJS 6 and the Spine 3.8 runtime only from the profile, detects the Pixi major from the real `PIXI.VERSION` constant, asserts the reviewed capability profile (`assets:false`, `textureSource:false`, `baseTexture:true`, `extensions:true`, `webgpu:false`, `app.view`, no `app.canvas`), gates those APIs with `ERR_PIXI6_CAPABILITY`, gates Spine exports to the 3.8 family, parses JSON/binary with the real parsers, and derives proof scope/keys from the installed exact versions (`pixi6`, dependency pin `pixi.js@6.5.10+@pixi-spine/runtime-3.8@3.1.2+@pixi-spine/base@3.1.2+adapter@rev1`).
- `scripts/test_compat_pixi6.cjs`: 9 focused Node tests (8 pass + 1 skip when the profile is installed).

RED→GREEN evidence:

| Check | Result |
|---|---|
| RED: 3.8 fixture through the 4.2 baseline header guard | rejected, `ERR_SPINE_EXPORT_VERSION` |
| GREEN: same fixture through the real PixiJS 6 + @pixi-spine profile | parsed: Pixi `6.5.10` from `PIXI.VERSION`, runtime/base `3.1.2`, version 3.8.75, 2 bones, 1 slot, animation `wave`, region attachment 32×16 |
| Negative: synthetic 4.2 fixture and real `Doctor_head.json` through the Pixi 6 adapter | rejected before parse, `ERR_PIXI6_EXPORT_VERSION` |
| Capability gates | `applicationView` and `extensions` present; `assets`, `textureSource`, `webgpu` rejected with `ERR_PIXI6_CAPABILITY` |
| Binary: 4.2 `.skel` header / truncated 3.8 payload | `ERR_PIXI6_EXPORT_VERSION` / real parser fails closed; no JSON fallback |
| Proof registry: Pixi 6 key under the Pixi 6 scope | `valid`; the 4.2 baseline scope returns `invalidated` with version/pin/runtime reasons and no stale evidence |
| Guard: `pixi6-spine3.8` | `experimental`, `usable: false`; `assertSupportedPair` rejects |

Honest NOT RUN behavior: proven by temporarily renaming the profile's `node_modules`: 5 tests NOT RUN with the reason, 4 pass (header guard, guard, status, fail-closed); `node_modules` was restored afterwards. Every adapter entry point throws `ERR_PIXI6_NOT_INSTALLED` instead of falling back.

Limitations: JSON/binary parsing is wired to the real parsers but no real `.skel` export exists, so binary success is NOT RUN. Region attachments only. The 3.8 runtime logs a deprecation warning for 3.8.75 exports. No renderer, atlas, shader, bake or pixel claim.

Run `node --test scripts/test_compat_pixi6.cjs` (from the repository root, after `npm install` in the profile).

## PixiJS 7 isolated profile and adapter (#63)

Implemented in this checkout:

- `compatibility/profiles/pixi-7/` is an isolated npm profile with `pixi.js@7.4.3`, `@pixi-spine/runtime-3.8@4.0.6` and `@pixi-spine/base@4.0.6` (peers on `@pixi/core ^7.0.0`). It maps to catalog pair `pixi7-spine3.8` (experimental). Issue #63 also allows the official `@esotericsoftware/spine-pixi-v7` for 4.2/4.3; this profile pins the community family for Spine 3.8 so the same fixture runs across the Pixi 5/6/7 axis. Its `node_modules/` is gitignored; only `package.json`, `package-lock.json`, the profile README and the adapter/test code are committed. The shipped root baseline is unchanged and never imported.
- `scripts/adapters/pixi-7-adapter.cjs` loads PixiJS 7 and the Spine 3.8 runtime only from the profile, detects the Pixi major from the real `PIXI.VERSION` constant, asserts the reviewed capability profile (`assets:true`, `textureSource:false`, `baseTexture:true`, `extensions:true`, `webgpu:false`, `app.view`, no `app.canvas`), gates those APIs with `ERR_PIXI7_CAPABILITY`, gates Spine exports to the 3.8 family, parses JSON/binary with the real parsers, and derives proof scope/keys from the installed exact versions (`pixi7`, dependency pin `pixi.js@7.4.3+@pixi-spine/runtime-3.8@4.0.6+@pixi-spine/base@4.0.6+adapter@rev1`).
- `scripts/test_compat_pixi7.cjs`: 9 focused Node tests (8 pass + 1 skip when the profile is installed).

RED→GREEN evidence:

| Check | Result |
|---|---|
| RED: 3.8 fixture through the 4.2 baseline header guard | rejected, `ERR_SPINE_EXPORT_VERSION` |
| GREEN: same fixture through the real PixiJS 7 + @pixi-spine profile | parsed: Pixi `7.4.3` from `PIXI.VERSION`, runtime/base `4.0.6`, version 3.8.75, 2 bones, 1 slot, animation `wave`, region attachment 32×16 |
| Negative: synthetic 4.2 fixture and real `Doctor_head.json` through the Pixi 7 adapter | rejected before parse, `ERR_PIXI7_EXPORT_VERSION` |
| Capability gates | `applicationView`, `extensions` and bundled `assets` present; `textureSource`, `webgpu` rejected with `ERR_PIXI7_CAPABILITY` |
| Binary: 4.2 `.skel` header / truncated 3.8 payload | `ERR_PIXI7_EXPORT_VERSION` / real parser fails closed; no JSON fallback |
| Proof registry: Pixi 7 key under the Pixi 7 scope | `valid`; the 4.2 baseline scope returns `invalidated` with version/pin/runtime reasons and no stale evidence |
| Guard: `pixi7-spine3.8` | `experimental`, `usable: false`; `assertSupportedPair` rejects |

Honest NOT RUN behavior: proven by temporarily renaming the profile's `node_modules`: 5 tests NOT RUN with the reason, 4 pass; `node_modules` was restored afterwards. Every adapter entry point throws `ERR_PIXI7_NOT_INSTALLED` instead of falling back.

Limitations: JSON/binary parsing is wired to the real parsers but no real `.skel` export exists, so binary success is NOT RUN. Region attachments only. Pixi 7 is WebGL-only; a WebGPU request is rejected. No renderer, atlas, shader, bake or pixel claim.

Run `node --test scripts/test_compat_pixi7.cjs` (from the repository root, after `npm install` in the profile).

## PixiJS 8 shipped baseline assertion (#64 baseline)

Implemented in this checkout:

- `scripts/test_compat_pixi8.cjs`: 8 focused Node tests (7 pass + 1 skip). No profile or new install: the shipped baseline is the pinned vendor bundle pair in `assets/template/vendor` (`pixi-8.22.0.min.js`, `spine-pixi-v8-4.2.120.min.js`).
- The root npm project (`package.json`) declares **no** PixiJS/Spine dependency in this checkout, so a root `node_modules` install assertion has nothing to check: that single test is **NOT RUN** with the reason, never a fake PASS. When the root project does install the pair, the test asserts exactly `pixi.js@8.22.0` and `@esotericsoftware/spine-pixi-v8@4.2.120`.

RED→GREEN evidence:

| Check | Result |
|---|---|
| Baseline pins: manifest, `assets/template/template.json` and vendor filenames | all agree on PixiJS `8.22.0`, spine-pixi-v8 `4.2.120`, export series `4.2.x` |
| Baseline integrity: SHA256 of the two vendor bundles and both license files | match the declared `template.json` protected-file hashes (real bytes re-hashed) |
| GREEN: shipped vendor pair loads | `PIXI.VERSION === '8.22.0'`; the official 4.2 bundle exports no VERSION constant, so its identity is the pinned vendor filename + template pin, and it parses the 4.2 fixture (version 4.2.43, bone `root`) |
| Capability profile | `assets:true`, `textureSource:true`, `baseTexture:false`, `extensions:true`, `webgpu:true`, `app.view` and `app.canvas` getters |
| Negative: 4.2 baseline header guard | rejects the 3.8 fixture (`ERR_SPINE_EXPORT_VERSION`) and accepts the 4.2 fixture |
| Root npm install | **NOT RUN**: the root npm project does not install pixi.js / spine-pixi-v8; the shipped baseline is the vendor pair |
| Proof registry: baseline scope | 4.2 key `valid`; a Pixi 5 key is `invalidated` with Pixi-runtime and Spine-family reasons, no stale evidence |
| Guard | `pixi8-spine4.2` is the only `supported` pair, `usable: true`; Pixi 7 + 4.2 is rejected |

Limitations: the vendor bundle is executed in Node with a minimal DOM object, not a browser; no WebGL/WebGPU context, filter, bake or pixel result is exercised here. The WebGPU capability is the presence of `PIXI.WebGPURenderer` in the bundle, not a working GPU adapter. VC-08/09/10/13/14 remain NOT RUN for the baseline in this test.

Run `node --test scripts/test_compat_pixi8.cjs`.
