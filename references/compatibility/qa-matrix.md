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

## COMPAT pair matrix (24 pairs)

Every pair in `references/compatibility/manifest.json` with its adapter, renderer evidence and, where no runtime exists, the exact reason. `PASS` means a real Chrome/WebGL acceptance run for that pair (or, for the baseline, the shipped suite); `NOT RUN` is never a pass and no mismatched package was installed to force a pass.

| Pair | Adapter (profile → package) | Renderer | Status / NOT RUN reason |
|---|---|---|---|
| pixi5-spine3.7 | `pixi5-spine3.7` → `pixi-spine@2.0.5` + `pixi.js@5.3.12` | PASS (WebGL2) | - |
| pixi5-spine3.8 | `pixi-5` → `pixi-spine@2.1.2` + `pixi.js@5.3.12` | PASS (WebGL2) | - |
| pixi5-spine4.0 | none | NOT RUN | No Pixi 5 runtime bundles Spine 4.0: `pixi-spine@2.x` (the Pixi 5 line) ships only the 3.7/3.8 cores; `@pixi-spine/runtime-4.0@3.1.2` peers `@pixi/math`/`@pixi/constants ^6.1.0` (Pixi 6); `spine-pixi-v7`/`v8` target Pixi 7/8. |
| pixi5-spine4.1 | none | NOT RUN | No Pixi 5 runtime bundles Spine 4.1: `@pixi-spine/runtime-4.1@4.0.6` peers `@pixi/core ^7.0.0` (Pixi 7); the Pixi 5 `pixi-spine@2.x` line stops at Spine 3.8. |
| pixi5-spine4.2 | none | NOT RUN | No package: `@pixi-spine` publishes no `runtime-4.2`; `@esotericsoftware/spine-pixi-v7` peers `@pixi/core ^7.2.4` (Pixi 7) and `spine-pixi-v8` peers `pixi.js ^8.16.0` (Pixi 8) — neither supports Pixi 5. |
| pixi5-spine4.3 | none | NOT RUN | Same absence as pixi5-spine4.2: no `@pixi-spine/runtime-4.3`, and the official runtimes require Pixi 7 or 8. |
| pixi6-spine3.7 | `pixi-6` → `@pixi-spine/runtime-3.7@3.1.2` + `@pixi-spine/base@3.1.2` + `pixi.js@6.5.10` | PASS (WebGL2) | - |
| pixi6-spine3.8 | `pixi-6` → `@pixi-spine/runtime-3.8@3.1.2` (+ base) + `pixi.js@6.5.10` | PASS (WebGL2) | - |
| pixi6-spine4.0 | `pixi-6` → `@pixi-spine/runtime-4.0@3.1.2` (+ base) + `pixi.js@6.5.10` | PASS (WebGL2) | - |
| pixi6-spine4.1 | `pixi-6` → `@pixi-spine/runtime-4.1@3.1.2` (+ base) + `pixi.js@6.5.10` | PASS (WebGL2) | - |
| pixi6-spine4.2 | none | NOT RUN | No package: `@pixi-spine` publishes no `runtime-4.2` (npm 404) and its 4.x runtimes end at 4.1; `spine-pixi-v7` requires Pixi 7, `spine-pixi-v8` requires Pixi 8. |
| pixi6-spine4.3 | none | NOT RUN | No package: `@pixi-spine` publishes no `runtime-4.3` (npm 404); the official Spine 4.3 runtimes require Pixi 7 (`spine-pixi-v7`) or Pixi 8 (`spine-pixi-v8`). |
| pixi7-spine3.7 | `spine-3.7` → `@pixi-spine/runtime-3.7@4.0.6` + `pixi.js@7.4.3` | PASS (WebGL2) | - |
| pixi7-spine3.8 | `spine-3.8` → `@pixi-spine/runtime-3.8@4.0.6` + `pixi.js@7.4.3` | PASS (WebGL2) | - |
| pixi7-spine4.0 | `spine-4.0` → `@pixi-spine/runtime-4.0@4.0.6` + `pixi.js@7.4.3` | PASS (WebGL2) | - |
| pixi7-spine4.1 | `spine-4.1` → `@pixi-spine/runtime-4.1@4.0.6` + `pixi.js@7.4.3` | PASS (WebGL2) | - |
| pixi7-spine4.2 | `pixi-7` → `@esotericsoftware/spine-pixi-v7@4.2.120` + `pixi.js@7.4.3` | PASS (WebGL2) | - |
| pixi7-spine4.3 | `pixi7-spine4.3` → `@esotericsoftware/spine-pixi-v7@4.3.13` + `pixi.js@7.4.3` | PASS (WebGL2) | - |
| pixi8-spine3.7 | none | NOT RUN | No Pixi 8 runtime for Spine 3.7: `@pixi-spine/runtime-3.7` peers `@pixi/*` 6.x/7.x only; `@esotericsoftware/spine-pixi-v8` versions start at 4.2.63 (Spine 4.2). |
| pixi8-spine3.8 | none | NOT RUN | No Pixi 8 runtime for Spine 3.8: same `@pixi-spine` peer limit; the official v8 runtime has no 3.8 release. |
| pixi8-spine4.0 | none | NOT RUN | No Pixi 8 runtime for Spine 4.0: same `@pixi-spine` peer limit; the official v8 runtime starts at Spine 4.2. |
| pixi8-spine4.1 | none | NOT RUN | No Pixi 8 runtime for Spine 4.1: same `@pixi-spine` peer limit; the official v8 runtime starts at Spine 4.2. |
| pixi8-spine4.2 | shipped baseline (`vendor/` → `spine-pixi-v8@4.2.120` + `pixi.js@8.22.0`) | PASS (shipped baseline Node suite; no GPU context in that test) | - |
| pixi8-spine4.3 | `spine-4.3` → `@esotericsoftware/spine-pixi-v8@4.3.13` + `pixi.js@8.22.0` | PASS (WebGL2) | - |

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

Limitations: JSON and binary parsing are wired to the real parsers, but no real `.skel` export is available, so binary success is NOT RUN (only the family gate and fail-closed behavior are proven). Region attachments only in the adapter's stub loader (other attachment types are feature-gated). The 3.8 runtime logs a deprecation warning for exports declaring exactly 3.8.75. The adapter makes no renderer claim; the renderer-acceptance pilot below is separate evidence and still does not certify VC-01..VC-16 for the pair.

Run `node --test scripts/test_compat_spine38.cjs` (from the repository root, after `npm install` in the profile).

## Renderer acceptance pilot: pixi7-spine3.8 (#56)

A renderer-level pilot for the `pixi7-spine3.8` pair, shaped so the other nine pairs can reuse it. It does not change the pair status (`experimental`, `usable: false`) and certifies nothing beyond the rows below.

Files (new; nothing is vendored into the repository):

- `scripts/fixtures/compatibility/spine-3.8-render/generate.py` → `page-a.png`, `page-b.png` (64×64 RGBA, premultiplied, Pillow from the project venv)
- `scripts/fixtures/compatibility/spine-3.8-render/skeleton.json`, `atlas.atlas`, `harness.html`
- `scripts/validate_spine38_render_fixture.cjs` (structural check of the fixture)
- `scripts/test_compat_pixi7_spine38_render.py` (Chrome/Playwright runner)

Fixture: synthetic 3.8 JSON declaring `3.8.75`, with 4 bones, 5 slots, skins `default` and `alt`, a weighted mesh attachment (2 bones per vertex, 4 vertices, 6 triangles), a clipping attachment ending at `meshSlot`, region attachments, an event and an `idle` animation; plus a two-page `pma: true` atlas (`format: RGBA8888`) where `body` is on page A and `wing`/`badge`/`badgeAlt` on page B. It is loaded by the real 3.8 `SkeletonJson` and `TextureAtlas`; it is **not** a Spine Editor export. The Node validator confirms both pages, both skins, mesh type 2 with 12 bone entries, clipping type 6 ending at `meshSlot`, and the `idle` animation.

Harness: one Pixi `Application` (`autoStart: false`, transparent, `premultipliedAlpha: true`); `pixi.min.js`, `base.js` and `runtime-3.8.js` copied from the isolated profile into a temp run dir; atlas pages embedded as data URLs (file:// images taint WebGL); `Date`, `performance.now` and `requestAnimationFrame` frozen; seeded micro-jitter; exactly one `spine.update(1/60)` per step; raw WebGL readback plus a straight-alpha PNG encode per frame.

Environment: Chrome 158.0.8127.108, requested `webgl`, actual `webgl2` (WebGL 2.0, `WebKit WebGL`) on ANGLE / NVIDIA GeForce RTX 5060 (D3D11).

Pins and vendored hashes (from the isolated profile; `node_modules/` stays gitignored):

| Package | Version | Vendored file | SHA-256 | Bytes |
|---|---|---|---|---|
| `pixi.js` | 7.4.3 | `dist/pixi.min.js` | `712a3e1943b062a907d86c5bb56b67c7b32a3f03b3654768b00b7016d30a24c6` | 456150 |
| `@pixi-spine/base` | 4.0.6 | `dist/base.js` | `0acf73998aabb8b287084dfd1072df7122702f6202a287d615d556844e0e8624` | 34184 |
| `@pixi-spine/runtime-3.8` | 4.0.6 | `dist/runtime-3.8.js` | `f60b02954b1dc68b1009a41a8dee76fe0bfc0999155b2af22fa3f2b6f669583a` | 114592 |

Source export: the synthetic fixture declares `3.8.75` (no real export). License: PixiJS is MIT; the Spine runtimes are licensed by Esoteric Software (`SEE SPINE-LICENSE` in the runtime package) and are not redistributed.

Issue #56 acceptance items:

| #56 checklist item | Status | Evidence |
|---|---|---|
| Matching fixture: authentic 3.8 JSON+SKEL, deform, curves, multiatlas, negative 4.0/4.2 | NOT RUN (partial) | JSON + multipage atlas + weighted mesh + clipping + two skins load in the real runtime (PASS); SKEL, deform keys, curves and renderer-level negative 4.0/4.2 exports are not available offline |
| Correct parser | PASS | real 3.8 `SkeletonJson`: 5 `default` / 5 `alt` skin entries, mesh type 2, clipping type 6, animation `idle` |
| Atlas PMA | PASS | both pages `pma: true` → Pixi `alphaMode: 2`; multipage regions resolve to their pages |
| Binary rejection | PASS (header gate only) | adapter test: 3.8 header reaches the real `SkeletonBinary` and fails closed; 4.2 header rejected. Binary success is NOT RUN (no real `.skel`) |
| Independent animation state/time | PASS | frozen clock; 820 `spine.update` calls for 40 frames (1 per step); 0 updates during a 300 ms idle window |
| Geometry | PASS | weighted mesh 12 bone entries / 24 vertices / 6 triangles; 2207 mesh pixels on page A; clip on/off changes 306 pixels (5495 vs 5801) |
| No fake support by metadata strings | PASS | no version header edits; the fixture declares 3.8.75 and is parsed by the real runtime (which logs its deprecation warning) |
| Authentic WebGL 1/2, WebGPU only where supported | WebGL2 PASS; WebGL1 NOT RUN; WebGPU NOT RUN | real WebGL2 GPU backend; WebGL1 not exercised; Pixi 7 has no WebGPU renderer |
| Same-effect live renderer | PASS | real WebGL frame: 320×320, 5495 visible pixels, max alpha 255 |
| Transparent PNG | PASS | corner alpha 0; 3683 partially transparent pixels; frame-30 SHA-256 `fdad02859e2b17370e845509158d4dd0b44f062fd0771a3504ec73d85c885ebf` |
| ZIP | NOT RUN | the pilot exports individual PNG frames, no ZIP |
| Seeded fixed-step 60-FPS bake | PASS | 40 frames at 1/60 with seed 20260304; two independent page loads produced byte-identical PNGs for all 40 frames |
| Camera invariant | PASS | base hash `d65d8f70…` equals reset hash; moved hash `08165352…` differs; camera restored to `{0,0,1,1}` |
| No double ticker | PASS | only `Ticker.system` runs (Pixi pointer handling, requestId 6→10); `app.ticker` and `Ticker.shared` are not started; 820/820 updates; idle delta 0 |
| No dark PMA fringes | PASS | 0 pixels with any channel > alpha; edge samples e.g. `[50,182,149,211]`, `[35,131,107,152]` |
| Pins/hashes/source export/license/backend/limits recorded | PASS | this section + the test report; root baseline untouched |
| Read-only grill-me/grill-with-docs review and separate implementation approval | NOT RUN | not part of this delegated pilot; no SKILL.md change |

VC mapping for this pilot: PASS VC-01 (exact pins), VC-02, VC-04, VC-05, VC-06, VC-07, VC-08 (WebGL2 only), VC-10, VC-12, VC-13. NOT RUN: VC-03 (binary success), VC-08 (WebGL1/WebGPU), VC-09 (no filter), VC-11 (no export package), VC-14, VC-15. VC-16: the existing compat suite stays green except the pre-existing Windows `EPERM` symlink case in `test_compatibility_integrity.cjs` (environment privilege, unrelated to this pilot).

Repro: `BROWSER_EXECUTABLE="C:/Program Files/Google/Chrome/Application/chrome.exe" /e/tmp/snow-venv/Scripts/python.exe scripts/test_compat_pixi7_spine38_render.py` (after `npm install` in the profile).

## Renderer acceptance: pixi7-spine3.7

Renderer-level acceptance for the `pixi7-spine3.7` pair, reusing the 3.8 pilot harness shape. It does not change the pair status (`experimental`, `usable: false`) and certifies nothing beyond the rows below.

Files (new; nothing is vendored into the repository):

- `scripts/fixtures/compatibility/spine-3.7-render/generate.py` → `page-a.png`, `page-b.png` (64×64 RGBA, premultiplied, Pillow from the project venv)
- `scripts/fixtures/compatibility/spine-3.7-render/skeleton.json`, `atlas.atlas`, `harness.html`
- `scripts/validate_spine37_render_fixture.cjs` (structural check of the fixture)
- `scripts/test_compat_pixi7_spine37_render.py` (Chrome/Playwright runner)

Fixture: synthetic 3.7 JSON declaring `3.7.18`, written in the 3.7 dialect (object-map `skins`, `angle` rotate keyframes), with 4 bones, 5 slots, skins `default` and `alt`, a weighted mesh attachment (2 bones per vertex, 4 vertices, 6 triangles), a clipping attachment ending at `meshSlot`, region attachments, an event and an `idle` animation; plus the two-page `pma: true` atlas (`format: RGBA8888`) where `body` is on page A and `wing`/`badge`/`badgeAlt` on page B. It is loaded by the real 3.7 `SkeletonJson` and `TextureAtlas`; it is **not** a Spine Editor export. The Node validator confirms both pages, both skins, mesh type 2 with 12 bone entries, clipping type 6 ending at `meshSlot`, and the `idle` animation.

Harness: one Pixi `Application` (`autoStart: false`, transparent, `premultipliedAlpha: true`); `pixi.min.js`, `base.js` and `runtime-3.7.js` copied from the isolated profile into a temp run dir; atlas pages embedded as data URLs (file:// images taint WebGL); `Date`, `performance.now` and `requestAnimationFrame` frozen; seeded micro-jitter; exactly one `spine.update(1/60)` per step; raw WebGL readback plus a straight-alpha PNG encode per frame.

Environment: Chrome 158.0.8127.108, requested `webgl`, actual `webgl2` (WebGL 2.0, `WebKit WebGL`) on ANGLE / NVIDIA GeForce RTX 5060 (D3D11).

Pins and vendored hashes (from the isolated profile; `node_modules/` stays gitignored):

| Package | Version | Vendored file | SHA-256 | Bytes |
|---|---|---|---|---|
| `pixi.js` | 7.4.3 | `dist/pixi.min.js` | `712a3e1943b062a907d86c5bb56b67c7b32a3f03b3654768b00b7016d30a24c6` | 456150 |
| `@pixi-spine/base` | 4.0.6 | `dist/base.js` | `0acf73998aabb8b287084dfd1072df7122702f6202a287d615d556844e0e8624` | 34184 |
| `@pixi-spine/runtime-3.7` | 4.0.6 | `dist/runtime-3.7.js` | `1999c77363d6d819be7e3eeb83fc3078655ca01624bc8963e66e468663c34f81` | 91528 |

Source export: the synthetic fixture declares `3.7.18` (no real export). License: PixiJS is MIT; the Spine runtimes are licensed by Esoteric Software (`SEE SPINE-LICENSE` in the runtime package) and are not redistributed.

Renderer acceptance checklist:

| Checklist item | Status | Evidence |
|---|---|---|
| Matching fixture: authentic JSON+SKEL, deform, curves, multiatlas, negative exports | NOT RUN (partial) | JSON + multipage atlas + weighted mesh + clipping + two skins load in the real 3.7 runtime (PASS); SKEL, deform keys, curves and renderer-level negative exports are not available offline. The 3.7 package ships no `SkeletonBinary`, so binary is feature-gated NOT RUN |
| Correct parser | PASS | real 3.7 `SkeletonJson`: 5 `default` / 5 `alt` skin entries, mesh type 2, clipping type 6, animation `idle` |
| Atlas PMA | PASS | both pages `pma: true` → Pixi `alphaMode: 2`; multipage regions resolve to their pages |
| Binary rejection | NOT RUN (feature-gated) | 3.7 has no `SkeletonBinary` (the adapter reports `ERR_SPINE37_BINARY_UNAVAILABLE`); nothing is claimed |
| Independent animation state/time | PASS | frozen clock; 820 `spine.update` calls for 40 frames (1 per step); 0 updates during a 300 ms idle window |
| Geometry | PASS | weighted mesh 12 bone entries / 24 vertices / 6 triangles; 2207 mesh pixels on page A; 559 wing pixels on page B; clip on/off changes 306 pixels (5495 vs 5801) |
| No fake support by metadata strings | PASS | no version header edits; the fixture declares 3.7.18 and is parsed by the real runtime |
| Authentic WebGL 1/2, WebGPU only where supported | WebGL2 PASS; WebGL1 NOT RUN; WebGPU NOT RUN | real WebGL2 GPU backend; WebGL1 not exercised; Pixi 7 has no WebGPU renderer |
| Same-effect live renderer | PASS | real WebGL frame: 320×320, 5495 visible pixels, max alpha 255 |
| Transparent PNG | PASS | corner alpha 0; 3683 partially transparent pixels at frame 30; frame-30 SHA-256 `fdad02859e2b17370e845509158d4dd0b44f062fd0771a3504ec73d85c885ebf` |
| ZIP | NOT RUN | individual PNG frames only, no ZIP |
| Seeded fixed-step 60-FPS bake | PASS | 40 frames at 1/60 with seed 20260304; two independent page loads produced byte-identical PNGs for all 40 frames |
| Camera invariant | PASS | base hash `d65d8f70…` equals reset hash; moved hash `08165352…` differs; camera restored to `{0,0,1,1}` |
| No double ticker | PASS | only `Ticker.system` runs (Pixi pointer handling); `app.ticker` and `Ticker.shared` are not started; 820/820 updates; idle delta 0 |
| No dark PMA fringes | PASS | 0 pixels with any channel > alpha; edge samples e.g. `[50,182,149,211]`, `[35,131,107,152]` |
| Pins/hashes/source export/license/backend/limits recorded | PASS | this section + the test report; root baseline untouched |
| Read-only grill-me/grill-with-docs review and separate implementation approval | NOT RUN | not part of this delegated task; no SKILL.md change |

VC mapping for this pair: PASS VC-01 (exact pins), VC-02, VC-04, VC-05, VC-06, VC-07, VC-08 (WebGL2 only), VC-10, VC-12, VC-13. NOT RUN: VC-03 (no 3.7 binary parser), VC-08 (WebGL1/WebGPU), VC-09 (no filter), VC-11 (no export package), VC-14, VC-15. VC-16: the existing compat suite stays green except the pre-existing Windows `EPERM` symlink case in `test_compatibility_integrity.cjs` (environment privilege, unrelated).

Repro: `BROWSER_EXECUTABLE="C:/Program Files/Google/Chrome/Application/chrome.exe" /e/tmp/snow-venv/Scripts/python.exe scripts/test_compat_pixi7_spine37_render.py` (after `npm install` in the profile).

## Renderer acceptance: pixi7-spine4.0

Renderer-level acceptance for the `pixi7-spine4.0` pair, reusing the 3.8 pilot harness shape. It does not change the pair status (`experimental`, `usable: false`) and certifies nothing beyond the rows below.

Files (new; nothing is vendored into the repository):

- `scripts/fixtures/compatibility/spine-4.0-render/generate.py` → `page-a.png`, `page-b.png` (64×64 RGBA, premultiplied, Pillow from the project venv)
- `scripts/fixtures/compatibility/spine-4.0-render/skeleton.json`, `atlas.atlas`, `harness.html`
- `scripts/validate_spine40_render_fixture.cjs` (structural check of the fixture)
- `scripts/test_compat_pixi7_spine40_render.py` (Chrome/Playwright runner)

Fixture: synthetic 4.0 JSON declaring `4.0.31`, written in the 4.0 dialect (array-form `skins`, `value` rotate keyframes), with the same 4 bones, 5 slots, two skins, weighted mesh, clipping attachment ending at `meshSlot`, region attachments, event and `idle` animation; plus the two-page `pma: true` atlas. It is loaded by the real 4.0 `SkeletonJson` and `TextureAtlas`; it is **not** a Spine Editor export. The Node validator confirms both pages, both skins, mesh type 2 with 12 bone entries, clipping type 6 ending at `meshSlot`, and the `idle` animation.

Harness: one Pixi `Application` (`autoStart: false`, transparent, `premultipliedAlpha: true`); `pixi.min.js`, `base.js` and `runtime-4.0.js` copied from the isolated profile into a temp run dir; atlas pages embedded as data URLs; `Date`, `performance.now` and `requestAnimationFrame` frozen; seeded micro-jitter; exactly one `spine.update(1/60)` per step; raw WebGL readback plus a straight-alpha PNG encode per frame.

Environment: Chrome 158.0.8127.108, requested `webgl`, actual `webgl2` (WebGL 2.0, `WebKit WebGL`) on ANGLE / NVIDIA GeForce RTX 5060 (D3D11).

Pins and vendored hashes (from the isolated profile; `node_modules/` stays gitignored):

| Package | Version | Vendored file | SHA-256 | Bytes |
|---|---|---|---|---|
| `pixi.js` | 7.4.3 | `dist/pixi.min.js` | `712a3e1943b062a907d86c5bb56b67c7b32a3f03b3654768b00b7016d30a24c6` | 456150 |
| `@pixi-spine/base` | 4.0.6 | `dist/base.js` | `0acf73998aabb8b287084dfd1072df7122702f6202a287d615d556844e0e8624` | 34184 |
| `@pixi-spine/runtime-4.0` | 4.0.6 | `dist/runtime-4.0.js` | `8a0ae4b93a0778120b9b7d6c677560ff6b16f158d07f8d820728b51d4ab7b82e` | 121600 |

Source export: the synthetic fixture declares `4.0.31` (no real export). License: PixiJS is MIT; the Spine runtimes are licensed by Esoteric Software (`SEE SPINE-LICENSE` in the runtime package) and are not redistributed.

Renderer acceptance checklist:

| Checklist item | Status | Evidence |
|---|---|---|
| Matching fixture: authentic JSON+SKEL, deform, curves, multiatlas, negative exports | NOT RUN (partial) | JSON + multipage atlas + weighted mesh + clipping + two skins load in the real 4.0 runtime (PASS); SKEL, deform keys, curves and renderer-level negative exports are not available offline |
| Correct parser | PASS | real 4.0 `SkeletonJson`: 5 `default` / 5 `alt` skin entries, mesh type 2, clipping type 6, animation `idle` |
| Atlas PMA | PASS | both pages `pma: true` → Pixi `alphaMode: 2`; multipage regions resolve to their pages |
| Binary rejection | PASS (header gate only) | adapter test: 4.0 header reaches the real `SkeletonBinary` and fails closed; 4.2 header rejected. Binary success is NOT RUN (no real `.skel`) |
| Independent animation state/time | PASS | frozen clock; 820 `spine.update` calls for 40 frames (1 per step); 0 updates during a 300 ms idle window |
| Geometry | PASS | weighted mesh 12 bone entries / 24 vertices / 6 triangles; 2207 mesh pixels on page A; 559 wing pixels on page B; clip on/off changes 306 pixels (5495 vs 5801) |
| No fake support by metadata strings | PASS | no version header edits; the fixture declares 4.0.31 and is parsed by the real runtime |
| Authentic WebGL 1/2, WebGPU only where supported | WebGL2 PASS; WebGL1 NOT RUN; WebGPU NOT RUN | real WebGL2 GPU backend; WebGL1 not exercised; Pixi 7 has no WebGPU renderer |
| Same-effect live renderer | PASS | real WebGL frame: 320×320, 5495 visible pixels, max alpha 255 |
| Transparent PNG | PASS | corner alpha 0; 3683 partially transparent pixels at frame 30; frame-30 SHA-256 `fdad02859e2b17370e845509158d4dd0b44f062fd0771a3504ec73d85c885ebf` |
| ZIP | NOT RUN | individual PNG frames only, no ZIP |
| Seeded fixed-step 60-FPS bake | PASS | 40 frames at 1/60 with seed 20260304; two independent page loads produced byte-identical PNGs for all 40 frames |
| Camera invariant | PASS | base hash `d65d8f70…` equals reset hash; moved hash `08165352…` differs; camera restored to `{0,0,1,1}` |
| No double ticker | PASS | only `Ticker.system` runs (Pixi pointer handling); `app.ticker` and `Ticker.shared` are not started; 820/820 updates; idle delta 0 |
| No dark PMA fringes | PASS | 0 pixels with any channel > alpha; edge samples e.g. `[50,182,149,211]`, `[35,131,107,152]` |
| Pins/hashes/source export/license/backend/limits recorded | PASS | this section + the test report; root baseline untouched |
| Read-only grill-me/grill-with-docs review and separate implementation approval | NOT RUN | not part of this delegated task; no SKILL.md change |

VC mapping for this pair: PASS VC-01 (exact pins), VC-02, VC-04, VC-05, VC-06, VC-07, VC-08 (WebGL2 only), VC-10, VC-12, VC-13. NOT RUN: VC-03 (binary success), VC-08 (WebGL1/WebGPU), VC-09 (no filter), VC-11 (no export package), VC-14, VC-15. VC-16: the existing compat suite stays green except the pre-existing Windows `EPERM` symlink case in `test_compatibility_integrity.cjs` (environment privilege, unrelated).

Repro: `BROWSER_EXECUTABLE="C:/Program Files/Google/Chrome/Application/chrome.exe" /e/tmp/snow-venv/Scripts/python.exe scripts/test_compat_pixi7_spine40_render.py` (after `npm install` in the profile).

## Renderer acceptance: pixi7-spine4.1

Renderer-level acceptance for the `pixi7-spine4.1` pair, reusing the 3.8 pilot harness shape. It does not change the pair status (`experimental`, `usable: false`) and certifies nothing beyond the rows below.

Files (new; nothing is vendored into the repository):

- `scripts/fixtures/compatibility/spine-4.1-render/generate.py` → `page-a.png`, `page-b.png` (64×64 RGBA, premultiplied, Pillow from the project venv)
- `scripts/fixtures/compatibility/spine-4.1-render/skeleton.json`, `atlas.atlas`, `harness.html`
- `scripts/validate_spine41_render_fixture.cjs` (structural check of the fixture)
- `scripts/test_compat_pixi7_spine41_render.py` (Chrome/Playwright runner)

Fixture: synthetic 4.1 JSON declaring `4.1.56`, written in the 4.1 dialect (array-form `skins`, `value` rotate keyframes), with the same 4 bones, 5 slots, two skins, weighted mesh, clipping attachment ending at `meshSlot`, region attachments, event and `idle` animation; plus the two-page `pma: true` atlas. It is loaded by the real 4.1 `SkeletonJson` and `TextureAtlas`; it is **not** a Spine Editor export. The Node validator confirms both pages, both skins, mesh type 2 with 12 bone entries, clipping type 6 ending at `meshSlot`, and the `idle` animation. The 4.1 runtime accepts both `4.0` and `4.1` headers, so the adapter family gate (not the runtime) remains the version protection; the fixture declares the exact 4.1 family.

Harness: one Pixi `Application` (`autoStart: false`, transparent, `premultipliedAlpha: true`); `pixi.min.js`, `base.js` and `runtime-4.1.js` copied from the isolated profile into a temp run dir; atlas pages embedded as data URLs; `Date`, `performance.now` and `requestAnimationFrame` frozen; seeded micro-jitter; exactly one `spine.update(1/60)` per step; raw WebGL readback plus a straight-alpha PNG encode per frame.

Environment: Chrome 158.0.8127.108, requested `webgl`, actual `webgl2` (WebGL 2.0, `WebKit WebGL`) on ANGLE / NVIDIA GeForce RTX 5060 (D3D11).

Pins and vendored hashes (from the isolated profile; `node_modules/` stays gitignored):

| Package | Version | Vendored file | SHA-256 | Bytes |
|---|---|---|---|---|
| `pixi.js` | 7.4.3 | `dist/pixi.min.js` | `712a3e1943b062a907d86c5bb56b67c7b32a3f03b3654768b00b7016d30a24c6` | 456150 |
| `@pixi-spine/base` | 4.0.6 | `dist/base.js` | `0acf73998aabb8b287084dfd1072df7122702f6202a287d615d556844e0e8624` | 34184 |
| `@pixi-spine/runtime-4.1` | 4.0.6 | `dist/runtime-4.1.js` | `c61e0435dd3441b62a9e7b2ff8ca3ae7ae2a3c2ba2dc91a914fcedd44a29bfe2` | 127929 |

Source export: the synthetic fixture declares `4.1.56` (no real export). License: PixiJS is MIT; the Spine runtimes are licensed by Esoteric Software (`SEE SPINE-LICENSE` in the runtime package) and are not redistributed.

Renderer acceptance checklist:

| Checklist item | Status | Evidence |
|---|---|---|
| Matching fixture: authentic JSON+SKEL, deform, curves, multiatlas, negative exports | NOT RUN (partial) | JSON + multipage atlas + weighted mesh + clipping + two skins load in the real 4.1 runtime (PASS); SKEL, deform keys, curves and renderer-level negative exports are not available offline |
| Correct parser | PASS | real 4.1 `SkeletonJson`: 5 `default` / 5 `alt` skin entries, mesh type 2, clipping type 6, animation `idle` |
| Atlas PMA | PASS | both pages `pma: true` → Pixi `alphaMode: 2`; multipage regions resolve to their pages |
| Binary rejection | PASS (header gate only) | adapter test: 4.1 header reaches the real `SkeletonBinary` and fails closed; 4.2 header rejected. Binary success is NOT RUN (no real `.skel`) |
| Independent animation state/time | PASS | frozen clock; 820 `spine.update` calls for 40 frames (1 per step); 0 updates during a 300 ms idle window |
| Geometry | PASS | weighted mesh 12 bone entries / 24 vertices / 6 triangles; 2207 mesh pixels on page A; 559 wing pixels on page B; clip on/off changes 306 pixels (5495 vs 5801) |
| No fake support by metadata strings | PASS | no version header edits; the fixture declares 4.1.56 and is parsed by the real runtime |
| Authentic WebGL 1/2, WebGPU only where supported | WebGL2 PASS; WebGL1 NOT RUN; WebGPU NOT RUN | real WebGL2 GPU backend; WebGL1 not exercised; Pixi 7 has no WebGPU renderer |
| Same-effect live renderer | PASS | real WebGL frame: 320×320, 5495 visible pixels, max alpha 255 |
| Transparent PNG | PASS | corner alpha 0; 3683 partially transparent pixels at frame 30; frame-30 SHA-256 `fdad02859e2b17370e845509158d4dd0b44f062fd0771a3504ec73d85c885ebf` |
| ZIP | NOT RUN | individual PNG frames only, no ZIP |
| Seeded fixed-step 60-FPS bake | PASS | 40 frames at 1/60 with seed 20260304; two independent page loads produced byte-identical PNGs for all 40 frames |
| Camera invariant | PASS | base hash `d65d8f70…` equals reset hash; moved hash `08165352…` differs; camera restored to `{0,0,1,1}` |
| No double ticker | PASS | only `Ticker.system` runs (Pixi pointer handling); `app.ticker` and `Ticker.shared` are not started; 820/820 updates; idle delta 0 |
| No dark PMA fringes | PASS | 0 pixels with any channel > alpha; edge samples e.g. `[50,182,149,211]`, `[35,131,107,152]` |
| Sequence attachments (4.1 feature) | NOT RUN (feature-gated) | not exercised by this fixture; no sequence region is declared |
| Pins/hashes/source export/license/backend/limits recorded | PASS | this section + the test report; root baseline untouched |
| Read-only grill-me/grill-with-docs review and separate implementation approval | NOT RUN | not part of this delegated task; no SKILL.md change |

VC mapping for this pair: PASS VC-01 (exact pins), VC-02, VC-04, VC-05, VC-06, VC-07, VC-08 (WebGL2 only), VC-10, VC-12, VC-13. NOT RUN: VC-03 (binary success), VC-08 (WebGL1/WebGPU), VC-09 (no filter), VC-11 (no export package), VC-14, VC-15. VC-16: the existing compat suite stays green except the pre-existing Windows `EPERM` symlink case in `test_compatibility_integrity.cjs` (environment privilege, unrelated).

Repro: `BROWSER_EXECUTABLE="C:/Program Files/Google/Chrome/Application/chrome.exe" /e/tmp/snow-venv/Scripts/python.exe scripts/test_compat_pixi7_spine41_render.py` (after `npm install` in the profile).

## Renderer acceptance: pixi8-spine4.3

Renderer-level acceptance for the `pixi8-spine4.3` pair (manifest status `unverified`, support `experimental`; unchanged by this section). It reuses the pilot shape of `pixi7-spine3.8` and certifies nothing beyond the rows below.

Files (new; nothing is vendored into the repository):

- `scripts/fixtures/compatibility/pixi8-spine4.3-render/generate.py` → `page-a.png`, `page-b.png` (64×64 RGBA, premultiplied, Pillow from the project venv)
- `scripts/fixtures/compatibility/pixi8-spine4.3-render/skeleton.json`, `atlas.atlas`, `harness.html`
- `scripts/validate_pixi8_spine43_render_fixture.cjs` (structural check through the real 4.3 runtime)
- `scripts/test_compat_pixi8_spine43_render.py` (Chrome/Playwright runner)

Fixture: synthetic 4.3 JSON declaring `4.3.13`, with 4 bones, 5 slots, skins `default` and `alt`, a weighted mesh attachment (12 bone entries, 24 vertices, 6 triangles), a clipping attachment ending at `meshSlot`, region attachments and an `idle` animation; plus the two-page `pma: true` atlas shared with the other render fixtures (`body` on page A, `wing`/`badge`/`badgeAlt` on page B). It is loaded by the real 4.3 `SkeletonJson` and `AtlasAttachmentLoader`; it is **not** a Spine Editor export. The Node validator confirms both pages, both skins, the weighted mesh, the clipping end slot and the animation.

Harness: one Pixi 8 `Application` (`init()` awaited, `autoStart: false`, transparent, `premultipliedAlpha: true`, `preference: 'webgl'`); `pixi.js` and `@esotericsoftware/spine-pixi-v8` are served from the isolated profile into a temp run dir; atlas pages embedded as data URLs (file:// images taint WebGL); `Date`, `performance.now` and `requestAnimationFrame` frozen; seeded micro-jitter; exactly one `spine.update(1/60)` per step; raw WebGL readback plus a straight-alpha PNG encode per frame.

Environment: Chrome 158.0.8127.108, requested `webgl`, actual `webgl2` (WebGL 2.0, `WebKit WebGL`) on ANGLE / NVIDIA GeForce RTX 5060 (D3D11).

Pins and vendored hashes (from the isolated profile; `node_modules/` stays gitignored):

| Package | Version | Vendored file | SHA-256 | Bytes |
|---|---|---|---|---|
| `pixi.js` | 8.22.0 | `dist/pixi.min.js` | `06d9ef9823e743518793083c296d801e752db128cb1f519fbabe37e1259567ea` | 840663 |
| `@esotericsoftware/spine-pixi-v8` | 4.3.13 | `dist/iife/spine-pixi-v8.min.js` | `1cebcaead81b5d990b4d1634019f753d240d22fb94961ca3bffed824618dc7b1` | 232581 |

Source export: the synthetic fixture declares `4.3.13` (no real export). License: PixiJS is MIT; the Spine runtime is licensed by Esoteric Software and is not redistributed.

Renderer acceptance checklist:

| Item | Status | Evidence |
|---|---|---|
| Matching fixture: authentic 4.3 JSON+SKEL, deform, curves, multiatlas, negative exports | NOT RUN (partial) | JSON + multipage atlas + weighted mesh + clipping + two skins load in the real 4.3 runtime (PASS); SKEL, deform keys, curves and renderer-level negative exports are not available offline |
| Correct parser | PASS | real 4.3 `SkeletonJson`: 5 `default` / 5 `alt` skin entries, weighted mesh 12 bone entries / 24 vertices / 6 triangles, clipping ending at `meshSlot` (8 world vertices), animation `idle` |
| Atlas PMA | PASS | both pages `pma: true` → texture source `alphaMode: 'premultiplied-alpha'`; multipage regions resolve to their pages |
| Independent animation state/time | PASS | frozen clock; 820 `spine.update` calls for 40 frames (1 per step); 0 updates during a 300 ms idle window |
| Geometry | PASS | 2199 mesh pixels on page A; 559 wing pixels on page B; clip on/off changes 339 pixels (5487 vs 5783), 296 removed by the clip and 0 added |
| No fake support by metadata strings | PASS | no version header edits; the fixture declares 4.3.13 and is parsed by the real runtime |
| Authentic WebGL 1/2, WebGPU only where supported | WebGL2 PASS; WebGL1 NOT RUN; WebGPU NOT RUN | real WebGL2 GPU backend; WebGL1 not exercised; this run requested `webgl`, so the bundle's WebGPU renderer is NOT RUN |
| Same-effect live renderer | PASS | real WebGL frame: 320×320, 5487 visible pixels at frame 30, max alpha 255 |
| Transparent PNG | PASS | corner alpha 0; 3720 partially transparent pixels at frame 30; frame-30 SHA-256 `03b797427948b8c4c33f5ccc94da9ffd60778004564ec78dfa77c1a5733c303f` |
| ZIP | NOT RUN | individual PNG frames only, no ZIP |
| Seeded fixed-step 60-FPS bake | PASS | 40 frames at 1/60 with seed 20260304; two independent page loads produced byte-identical PNGs for all 40 frames |
| Camera invariant | PASS | base hash `dcfc864a…` equals reset hash; moved hash `7615b651…` differs; camera restored to `{0,0,1,1}` |
| No double ticker | PASS | only `Ticker.system` runs (Pixi pointer handling); `app.ticker` and `Ticker.shared` are not started; 820/820 updates; idle delta 0 |
| No dark PMA fringes | PASS | 0 pixels with any channel > alpha; min composite over white 173.68 at frame 30 |
| Pins/hashes/source export/license/backend/limits recorded | PASS | this section + the test report; root baseline untouched |
| Read-only grill-me/grill-with-docs review and separate implementation approval | NOT RUN | not part of this delegated task; no SKILL.md change |

VC mapping for this pair: PASS VC-01 (exact pins), VC-02, VC-04, VC-05, VC-06, VC-07, VC-08 (WebGL2 only), VC-10, VC-12, VC-13. NOT RUN: VC-03 (binary success), VC-08 (WebGL1/WebGPU), VC-09 (no filter), VC-11 (no export package), VC-14, VC-15. VC-16: the existing compat suite stays green (101 pass / 9 skipped / 0 failed across 14 files); the separate `test_compatibility_integrity.cjs` still hits the pre-existing Windows `EPERM` symlink case (environment privilege, unrelated).

Repro: `BROWSER_EXECUTABLE="C:/Program Files/Google/Chrome/Application/chrome.exe" /e/tmp/snow-venv/Scripts/python.exe scripts/test_compat_pixi8_spine43_render.py` (after `npm install` in the profile).

## Renderer acceptance: pixi5-spine3.8

Renderer-level acceptance for the `pixi5-spine3.8` pair (manifest status `research`, support `experimental`; unchanged by this section). It reuses the pilot shape of `pixi7-spine3.8` and certifies nothing beyond the rows below.

Files (new; nothing is vendored into the repository):

- `scripts/fixtures/compatibility/pixi5-spine3.8-render/generate.py` → `page-a.png`, `page-b.png` (64×64 RGBA, premultiplied, Pillow from the project venv)
- `scripts/fixtures/compatibility/pixi5-spine3.8-render/skeleton.json`, `atlas.atlas`, `harness.html`
- `scripts/validate_pixi5_spine38_render_fixture.cjs` (structural check through the real 3.8 core in pixi-spine 2.1.2)
- `scripts/test_compat_pixi5_spine38_render.py` (Chrome/Playwright runner)

Fixture: the same synthetic 3.8 JSON as the `pixi7-spine3.8` pilot (declares `3.8.75`; 4 bones, 5 slots, two skins, weighted mesh, clipping, `idle`), loaded by the real 3.8 `SkeletonJson` inside pixi-spine 2.1.2. The atlas is written in the **legacy 3.8 grammar** (`rotate`/`xy`/`size`/`orig`/`offset`/`index`, `repeat: none`): the `TextureAtlasReader` shipped in pixi-spine 2.1.2 predates the modern `bounds` grammar. It also has no `pma:` header field: the harness declares PMA on the page `BaseTexture` (`alphaMode = 2`) because this runtime never sets it. Both quirks belong to the legacy runtime, not to the fixture. The runtime does not populate `Attachment.type`; attachments are identified structurally.

Harness: one Pixi 5 `Application` (`autoStart: false`, transparent, `premultipliedAlpha: true`, `sharedTicker: false`); `pixi.min.js` and the legacy `pixi-spine.js` UMD bundle (global `PIXI`, Spine 3.8 core under `PIXI.spine.core`) copied from the isolated profile into a temp run dir; atlas pages embedded as data URLs; frozen clock; seeded micro-jitter; exactly one `spine.update(1/60)` per step; raw WebGL readback plus a straight-alpha PNG encode per frame. The legacy synchronous atlas loader re-enters its own parser and can append a page twice (or a null after a trailing blank line); the harness dedupes by page name and this is documented as a 2.1.2 quirk.

Environment: Chrome 158.0.8127.108, requested `webgl`, actual `webgl2` (WebGL 2.0, `WebKit WebGL`) on ANGLE / NVIDIA GeForce RTX 5060 (D3D11). PixiJS 5.3.12 asks for `webgl2` first on non-Apple devices, so WebGL 2 is the actual backend and WebGL 1 is NOT RUN.

Pins and vendored hashes (from the isolated profile; `node_modules/` stays gitignored):

| Package | Version | Vendored file | SHA-256 | Bytes |
|---|---|---|---|---|
| `pixi.js` | 5.3.12 | `dist/pixi.min.js` | `f5fdc8a7f4c4b44721332444d25999899482373854f631dd83664ab11965fe52` | 403079 |
| `pixi-spine` | 2.1.2 | `bin/pixi-spine.js` | `165b96be25e6ebdcab421955415cf78413c8839964ce7938c51cff534ddcb70f` | 457078 |

Source export: the synthetic fixture declares `3.8.75` (no real export; the runtime logs its deprecation warning). License: PixiJS is MIT; pixi-spine is MIT.

Renderer acceptance checklist:

| Item | Status | Evidence |
|---|---|---|
| Matching fixture: authentic 3.8 JSON+SKEL, deform, curves, multiatlas, negative exports | NOT RUN (partial) | JSON + multipage atlas + weighted mesh + clipping + two skins load in the real runtime (PASS); SKEL, deform keys, curves and renderer-level negative exports are not available offline |
| Correct parser | PASS | real 3.8 core: 5 `default` / 5 `alt` skin entries, weighted mesh 12 bone entries / 24 vertices / 6 triangles, clipping ending at `meshSlot` (8 world vertices), animation `idle` |
| Atlas PMA | PASS | both pages PMA (`alphaMode: 2`, set by the harness on the legacy `BaseTexture`); multipage regions resolve to their pages |
| Independent animation state/time | PASS | frozen clock; 820 `spine.update` calls for 40 frames (1 per step); 0 updates during a 300 ms idle window |
| Geometry | PASS | 2207 mesh pixels on page A; 559 wing pixels on page B; clip on/off changes 306 pixels (5495 vs 5801), 306 removed by the clip and 0 added |
| No fake support by metadata strings | PASS | no version header edits; the fixture declares 3.8.75 and is parsed by the real runtime |
| Authentic WebGL 1/2, WebGPU only where supported | WebGL2 PASS; WebGL1 NOT RUN; WebGPU NOT RUN | real WebGL2 GPU backend; WebGL1 not exercised (PixiJS 5.3.12 asks for WebGL2 first); no WebGPU renderer in PixiJS 5 |
| Same-effect live renderer | PASS | real WebGL frame: 320×320, 5495 visible pixels at frame 30, max alpha 255 |
| Transparent PNG | PASS | corner alpha 0; 3750 partially transparent pixels at frame 30; frame-30 SHA-256 `fdad02859e2b17370e845509158d4dd0b44f062fd0771a3504ec73d85c885ebf` |
| ZIP | NOT RUN | individual PNG frames only, no ZIP |
| Seeded fixed-step 60-FPS bake | PASS | 40 frames at 1/60 with seed 20260304; two independent page loads produced byte-identical PNGs for all 40 frames |
| Camera invariant | PASS | base hash `d65d8f70…` equals reset hash; moved hash `08165352…` differs; camera restored to `{0,0,1,1}` |
| No double ticker | PASS | only `Ticker.system` runs (Pixi pointer handling); `app.ticker` and `Ticker.shared` are not started; 820/820 updates; idle delta 0 |
| No dark PMA fringes | PASS | 0 pixels with any channel > alpha; min composite over white 176.42 at frame 30 |
| Pins/hashes/source export/license/backend/limits recorded | PASS | this section + the test report; root baseline untouched |
| Read-only grill-me/grill-with-docs review and separate implementation approval | NOT RUN | not part of this delegated task; no SKILL.md change |

VC mapping for this pair: PASS VC-01 (exact pins), VC-02, VC-04, VC-05, VC-06, VC-07, VC-08 (WebGL2 only), VC-10, VC-12, VC-13. NOT RUN: VC-03 (binary success), VC-08 (WebGL1/WebGPU), VC-09 (no filter), VC-11 (no export package), VC-14, VC-15. VC-16: see the pixi8-spine4.3 section (same suite state).

Repro: `BROWSER_EXECUTABLE="C:/Program Files/Google/Chrome/Application/chrome.exe" /e/tmp/snow-venv/Scripts/python.exe scripts/test_compat_pixi5_spine38_render.py` (after `npm install` in the profile).

## Renderer acceptance: pixi6-spine3.8

Renderer-level acceptance for the `pixi6-spine3.8` pair (manifest status `research`, support `experimental`; unchanged by this section). It reuses the pilot shape of `pixi7-spine3.8` and certifies nothing beyond the rows below.

Files (new; nothing is vendored into the repository):

- `scripts/fixtures/compatibility/pixi6-spine3.8-render/generate.py` → `page-a.png`, `page-b.png` (64×64 RGBA, premultiplied, Pillow from the project venv)
- `scripts/fixtures/compatibility/pixi6-spine3.8-render/skeleton.json`, `atlas.atlas`, `harness.html`
- `scripts/validate_pixi6_spine38_render_fixture.cjs` (structural check through the real 3.8 core in `@pixi-spine/runtime-3.8`)
- `scripts/test_compat_pixi6_spine38_render.py` (Chrome/Playwright runner)

Fixture: the same synthetic 3.8 JSON as the `pixi7-spine3.8` pilot (declares `3.8.75`; 4 bones, 5 slots, two skins, weighted mesh, clipping, `idle`), loaded by the real `@pixi-spine/runtime-3.8` 3.1.2 `SkeletonJson`. The modern atlas grammar with `pma: true` is read by `@pixi-spine/base` 3.1.2, which sets `alphaMode = PMA` on the page `BaseTexture` itself.

Harness: one Pixi 6 `Application` (`autoStart: false`, transparent, `premultipliedAlpha: true`, `sharedTicker: false`); `pixi.min.js`, `base.js` and `runtime-3.8.js` copied from the isolated profile into a temp run dir; atlas pages embedded as data URLs; frozen clock; seeded micro-jitter; exactly one `spine.update(1/60)` per step; raw WebGL readback plus a straight-alpha PNG encode per frame. Packaging quirk documented in the harness: the `@pixi-spine/base` UMD attaches its exports to `PIXI.spine`, while the `@pixi-spine/runtime-3.8` UMD reads them from `PIXI.spine.base`, so the page bridges the two namespaces before loading the runtime; `AtlasAttachmentLoader` is exported by the runtime bundle and `TextureAtlas` by base.

Environment: Chrome 158.0.8127.108, requested `webgl`, actual `webgl2` (WebGL 2.0, `WebKit WebGL`) on ANGLE / NVIDIA GeForce RTX 5060 (D3D11). PixiJS 6.5.10 asks for `webgl2` first where the browser offers it, so WebGL 2 is the actual backend and WebGL 1 is NOT RUN.

Pins and vendored hashes (from the isolated profile; `node_modules/` stays gitignored):

| Package | Version | Vendored file | SHA-256 | Bytes |
|---|---|---|---|---|
| `pixi.js` | 6.5.10 | `dist/browser/pixi.min.js` | `403f2f2ee8145fa17f60c5c89403056efe2680e5096ec2762036486914ed19c5` | 460333 |
| `@pixi-spine/base` | 3.1.2 | `dist/base.js` | `6ea7229e451b3ca8f90ab6986ce1226b4f6ec7ca5b014cc7391dd97651f3e653` | 126053 |
| `@pixi-spine/runtime-3.8` | 3.1.2 | `dist/runtime-3.8.js` | `e6e38e283aaae8442b3f9052d8155c5d5f4259a9afaa575252f1d01ee84ba1a7` | 363554 |

Source export: the synthetic fixture declares `3.8.75` (no real export; the runtime logs its deprecation warning). License: PixiJS is MIT; the Spine runtimes are licensed by Esoteric Software and are not redistributed.

Renderer acceptance checklist:

| Item | Status | Evidence |
|---|---|---|
| Matching fixture: authentic 3.8 JSON+SKEL, deform, curves, multiatlas, negative exports | NOT RUN (partial) | JSON + multipage atlas + weighted mesh + clipping + two skins load in the real runtime (PASS); SKEL, deform keys, curves and renderer-level negative exports are not available offline |
| Correct parser | PASS | real 3.8 core: 5 `default` / 5 `alt` skin entries, mesh type 2 weighted with 12 bone entries / 24 vertices / 6 triangles, clipping type 6 ending at `meshSlot` (8 world vertices), animation `idle` |
| Atlas PMA | PASS | both pages `pma: true` → `alphaMode: 2` (set by `@pixi-spine/base`); multipage regions resolve to their pages |
| Independent animation state/time | PASS | frozen clock; 820 `spine.update` calls for 40 frames (1 per step); 0 updates during a 300 ms idle window |
| Geometry | PASS | 2207 mesh pixels on page A; 559 wing pixels on page B; clip on/off changes 306 pixels (5495 vs 5801), 306 removed by the clip and 0 added |
| No fake support by metadata strings | PASS | no version header edits; the fixture declares 3.8.75 and is parsed by the real runtime |
| Authentic WebGL 1/2, WebGPU only where supported | WebGL2 PASS; WebGL1 NOT RUN; WebGPU NOT RUN | real WebGL2 GPU backend; WebGL1 not exercised (PixiJS 6.5.10 asks for WebGL2 first); no WebGPU renderer in PixiJS 6 |
| Same-effect live renderer | PASS | real WebGL frame: 320×320, 5495 visible pixels at frame 30, max alpha 255 |
| Transparent PNG | PASS | corner alpha 0; 3750 partially transparent pixels at frame 30; frame-30 SHA-256 `fdad02859e2b17370e845509158d4dd0b44f062fd0771a3504ec73d85c885ebf` |
| ZIP | NOT RUN | individual PNG frames only, no ZIP |
| Seeded fixed-step 60-FPS bake | PASS | 40 frames at 1/60 with seed 20260304; two independent page loads produced byte-identical PNGs for all 40 frames |
| Camera invariant | PASS | base hash `d65d8f70…` equals reset hash; moved hash `08165352…` differs; camera restored to `{0,0,1,1}` |
| No double ticker | PASS | only `Ticker.system` runs (Pixi pointer handling); `app.ticker` and `Ticker.shared` are not started; 820/820 updates; idle delta 0 |
| No dark PMA fringes | PASS | 0 pixels with any channel > alpha; min composite over white 176.42 at frame 30 |
| Pins/hashes/source export/license/backend/limits recorded | PASS | this section + the test report; root baseline untouched |
| Read-only grill-me/grill-with-docs review and separate implementation approval | NOT RUN | not part of this delegated task; no SKILL.md change |

VC mapping for this pair: PASS VC-01 (exact pins), VC-02, VC-04, VC-05, VC-06, VC-07, VC-08 (WebGL2 only), VC-10, VC-12, VC-13. NOT RUN: VC-03 (binary success), VC-08 (WebGL1/WebGPU), VC-09 (no filter), VC-11 (no export package), VC-14, VC-15. VC-16: see the pixi8-spine4.3 section (same suite state).

Cross-pair note: `pixi5-spine3.8` and `pixi6-spine3.8` render the same 3.8 fixture to the identical frame-30 SHA-256 `fdad0285…` (the `pixi7-spine3.8` pilot recorded the same hash), while `pixi8-spine4.3` produces `03b79742…`. Each hash comes from its own real run; the tests never compare across pairs and no cross-runtime equality is assumed.

Repro: `BROWSER_EXECUTABLE="C:/Program Files/Google/Chrome/Application/chrome.exe" /e/tmp/snow-venv/Scripts/python.exe scripts/test_compat_pixi6_spine38_render.py` (after `npm install` in the profile).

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
## Renderer acceptance: pixi6-spine3.7

Renderer-level acceptance for the `pixi6-spine3.7` pair (manifest support `experimental`; unchanged by this section). It extends the `pixi6-spine3.8` acceptance family to Spine 3.7 with the same fixture shape and checks; it certifies nothing beyond the rows below.

Files (new; nothing is vendored into the repository): `scripts/fixtures/compatibility/pixi6-spine3.7-render/` (`skeleton.json`, `atlas.atlas`, `page-a.png`, `page-b.png`, `generate.py`, `harness.html`; baseline/mismatch JSON from the 3.8 family), `scripts/validate_pixi6_spine37_render_fixture.cjs`, `scripts/test_compat_pixi6_spine37_render.py`.

Fixture: the synthetic `spine-3.7-render` skeleton (declares `3.7.18`; 4 bones, 5 slots, two skins, weighted mesh, clipping, `idle`), loaded by the real `@pixi-spine/runtime-3.7` 3.1.2 `SkeletonJson` with `@pixi-spine/base` 3.1.2; multipage atlas with `pma: true`.

Harness: one Pixi `Application` (`autoStart: false`, `sharedTicker: false`, `premultipliedAlpha: true`, transparent background), runtime files copied from the isolated profile into a temp run dir, atlas pages embedded as data URLs, frozen clock, seeded micro-jitter, exactly one `spine.update(1/60)` per step, raw WebGL readback plus a straight-alpha PNG encode per frame.

Environment: Chrome 158.0.8127.108, requested `webgl`, actual `webgl2` (WebGL 2.0, `WebKit WebGL`) on ANGLE / NVIDIA GeForce RTX 5060 (D3D11). WebGL 1 is NOT RUN (the Pixi version asks for WebGL 2 first where available); WebGPU is NOT RUN (no WebGPU renderer in PixiJS 6).

Pins and vendored hashes (from the isolated profile; `node_modules/` stays gitignored):

| Package | Version | Vendored file | SHA-256 | Bytes |
|---|---|---|---|---|
| `pixi.js` | 6.5.10 | `dist/browser/pixi.min.js` | `403f2f2ee8145fa17f60c5c89403056efe2680e5096ec2762036486914ed19c5` | 460333 |
| `@pixi-spine/base` | 3.1.2 | `dist/base.js` | `6ea7229e451b3ca8f90ab6986ce1226b4f6ec7ca5b014cc7391dd97651f3e653` | 126053 |
| `@pixi-spine/runtime-3.7` | 3.1.2 | `dist/runtime-3.7.js` | `22d012328420b572a59fb8e5502ad945d2c6dc7d4a6bd1bdbd02f90c2cd94037` | 284769 |

Source export: the synthetic fixture declares `3.7.18` (no real export). License: PixiJS is MIT; the Spine runtimes are licensed by Esoteric Software and are not redistributed.

Renderer acceptance checklist:

| Item | Status | Evidence |
|---|---|---|
| Matching fixture: authentic JSON+SKEL, deform, curves, multiatlas, negative exports | NOT RUN (partial) | JSON + multipage atlas + weighted mesh + clipping + two skins load in the real runtime (PASS); SKEL, deform keys, curves and renderer-level negative exports are not available offline |
| Correct parser | PASS | real runtime: mesh type 2 weighted with 12 bone entries / 24 vertices / 6 triangles, clipping type 6 ending at `meshSlot` (8 world vertices), two skins and animation `idle` |
| Atlas PMA | PASS | both pages `pma: true` → `alphaMode: 2`; multipage regions resolve to their pages |
| Independent animation state/time | PASS | frozen clock; 40 frames, exactly one update per step; 0 `date`/`perf`/`rAF` reads |
| Geometry | PASS | 2207 mesh pixels on page A; 559 wing pixels on page B; clip on/off changes 306 pixels (5495 vs 5801), 306 removed by the clip and 0 added (Pixi mask path: `mask: true`, container parent `spine`) |
| No fake support by metadata strings | PASS | no version header edits; the fixture declares 3.7.18 and is parsed by the real runtime |
| Authentic WebGL 1/2, WebGPU only where supported | WebGL2 PASS; WebGL1 NOT RUN; WebGPU NOT RUN | real WebGL2 GPU backend; no WebGPU renderer in PixiJS 6 |
| Same-effect live renderer | PASS | real WebGL frame: 320×320, 5495 visible pixels at frame 30, max alpha 255 |
| Transparent PNG | PASS | corner alpha 0; 3750 partially transparent pixels at frame 30; frame-30 SHA-256 `fdad02859e2b17370e845509158d4dd0b44f062fd0771a3504ec73d85c885ebf` |
| ZIP | NOT RUN | individual PNG frames only, no ZIP |
| Seeded fixed-step 60-FPS bake | PASS | 40 frames at 1/60 with seed 20260304; two independent page loads produced byte-identical PNGs for all 40 frames |
| Camera invariant | PASS | base hash `d65d8f70…` equals reset hash; moved hash `08165352…` differs; camera restored to `{0,0,1,1}` |
| No double ticker | PASS | only `Ticker.system` runs; `app.ticker` and `Ticker.shared` are not started |
| No dark PMA fringes | PASS | 0 pixels with any channel > alpha; min composite over white 170.22 at frame 30 |
| Pins/hashes/source export/license/backend/limits recorded | PASS | this section + the test report; root baseline untouched |
| Read-only grill-me/grill-with-docs review and separate implementation approval | NOT RUN | not part of this delegated task; no SKILL.md change |

VC mapping for this pair: PASS VC-01 (exact pins), VC-02, VC-04, VC-05, VC-06, VC-07, VC-08 (WebGL2 only), VC-10, VC-12, VC-13. NOT RUN: VC-03 (binary success), VC-08 (WebGL1/WebGPU), VC-09 (no filter), VC-11 (no export package), VC-14, VC-15. VC-16: see the pixi8-spine4.3 section (same suite state).

Repro: `BROWSER_EXECUTABLE="C:/Program Files/Google/Chrome/Application/chrome.exe" /e/tmp/snow-venv/Scripts/python.exe scripts/test_compat_pixi6_spine37_render.py` (after `npm install` in `compatibility/profiles/pixi-6`).


## Renderer acceptance: pixi6-spine4.0

Renderer-level acceptance for the `pixi6-spine4.0` pair (manifest support `experimental`; unchanged by this section). It extends the `pixi6-spine3.8` acceptance family to Spine 4.0 with the same fixture shape and checks; it certifies nothing beyond the rows below.

Files (new; nothing is vendored into the repository): `scripts/fixtures/compatibility/pixi6-spine4.0-render/` (`skeleton.json`, `atlas.atlas`, `page-a.png`, `page-b.png`, `generate.py`, `harness.html`; baseline/mismatch JSON from the 3.8 family), `scripts/validate_pixi6_spine40_render_fixture.cjs`, `scripts/test_compat_pixi6_spine40_render.py`.

Fixture: the synthetic `spine-4.0-render` skeleton (declares `4.0.31`; 4 bones, 5 slots, two skins, weighted mesh, clipping, `idle`), loaded by the real `@pixi-spine/runtime-4.0` 3.1.2 `SkeletonJson` with `@pixi-spine/base` 3.1.2; multipage atlas with `pma: true`.

Harness: one Pixi `Application` (`autoStart: false`, `sharedTicker: false`, `premultipliedAlpha: true`, transparent background), runtime files copied from the isolated profile into a temp run dir, atlas pages embedded as data URLs, frozen clock, seeded micro-jitter, exactly one `spine.update(1/60)` per step, raw WebGL readback plus a straight-alpha PNG encode per frame.

Environment: Chrome 158.0.8127.108, requested `webgl`, actual `webgl2` (WebGL 2.0, `WebKit WebGL`) on ANGLE / NVIDIA GeForce RTX 5060 (D3D11). WebGL 1 is NOT RUN (the Pixi version asks for WebGL 2 first where available); WebGPU is NOT RUN (no WebGPU renderer in PixiJS 6).

Pins and vendored hashes (from the isolated profile; `node_modules/` stays gitignored):

| Package | Version | Vendored file | SHA-256 | Bytes |
|---|---|---|---|---|
| `pixi.js` | 6.5.10 | `dist/browser/pixi.min.js` | `403f2f2ee8145fa17f60c5c89403056efe2680e5096ec2762036486914ed19c5` | 460333 |
| `@pixi-spine/base` | 3.1.2 | `dist/base.js` | `6ea7229e451b3ca8f90ab6986ce1226b4f6ec7ca5b014cc7391dd97651f3e653` | 126053 |
| `@pixi-spine/runtime-4.0` | 3.1.2 | `dist/runtime-4.0.js` | `23851081ca6d2fd89ea9a20daffdbc0032ce7356a273d7eebdfb9861127a4ee8` | 442702 |

Source export: the synthetic fixture declares `4.0.31` (no real export). License: PixiJS is MIT; the Spine runtimes are licensed by Esoteric Software and are not redistributed.

Renderer acceptance checklist:

| Item | Status | Evidence |
|---|---|---|
| Matching fixture: authentic JSON+SKEL, deform, curves, multiatlas, negative exports | NOT RUN (partial) | JSON + multipage atlas + weighted mesh + clipping + two skins load in the real runtime (PASS); SKEL, deform keys, curves and renderer-level negative exports are not available offline |
| Correct parser | PASS | real runtime: mesh type 2 weighted with 12 bone entries / 24 vertices / 6 triangles, clipping type 6 ending at `meshSlot` (8 world vertices), two skins and animation `idle` |
| Atlas PMA | PASS | both pages `pma: true` → `alphaMode: 2`; multipage regions resolve to their pages |
| Independent animation state/time | PASS | frozen clock; 40 frames, exactly one update per step; 0 `date`/`perf`/`rAF` reads |
| Geometry | PASS | 2207 mesh pixels on page A; 559 wing pixels on page B; clip on/off changes 306 pixels (5495 vs 5801), 306 removed by the clip and 0 added (Pixi mask path: `mask: true`, container parent `spine`) |
| No fake support by metadata strings | PASS | no version header edits; the fixture declares 4.0.31 and is parsed by the real runtime |
| Authentic WebGL 1/2, WebGPU only where supported | WebGL2 PASS; WebGL1 NOT RUN; WebGPU NOT RUN | real WebGL2 GPU backend; no WebGPU renderer in PixiJS 6 |
| Same-effect live renderer | PASS | real WebGL frame: 320×320, 5495 visible pixels at frame 30, max alpha 255 |
| Transparent PNG | PASS | corner alpha 0; 3750 partially transparent pixels at frame 30; frame-30 SHA-256 `fdad02859e2b17370e845509158d4dd0b44f062fd0771a3504ec73d85c885ebf` |
| ZIP | NOT RUN | individual PNG frames only, no ZIP |
| Seeded fixed-step 60-FPS bake | PASS | 40 frames at 1/60 with seed 20260304; two independent page loads produced byte-identical PNGs for all 40 frames |
| Camera invariant | PASS | base hash `d65d8f70…` equals reset hash; moved hash `08165352…` differs; camera restored to `{0,0,1,1}` |
| No double ticker | PASS | only `Ticker.system` runs; `app.ticker` and `Ticker.shared` are not started |
| No dark PMA fringes | PASS | 0 pixels with any channel > alpha; min composite over white 170.22 at frame 30 |
| Pins/hashes/source export/license/backend/limits recorded | PASS | this section + the test report; root baseline untouched |
| Read-only grill-me/grill-with-docs review and separate implementation approval | NOT RUN | not part of this delegated task; no SKILL.md change |

VC mapping for this pair: PASS VC-01 (exact pins), VC-02, VC-04, VC-05, VC-06, VC-07, VC-08 (WebGL2 only), VC-10, VC-12, VC-13. NOT RUN: VC-03 (binary success), VC-08 (WebGL1/WebGPU), VC-09 (no filter), VC-11 (no export package), VC-14, VC-15. VC-16: see the pixi8-spine4.3 section (same suite state).

Repro: `BROWSER_EXECUTABLE="C:/Program Files/Google/Chrome/Application/chrome.exe" /e/tmp/snow-venv/Scripts/python.exe scripts/test_compat_pixi6_spine40_render.py` (after `npm install` in `compatibility/profiles/pixi-6`).


## Renderer acceptance: pixi6-spine4.1

Renderer-level acceptance for the `pixi6-spine4.1` pair (manifest support `experimental`; unchanged by this section). It extends the `pixi6-spine3.8` acceptance family to Spine 4.1 with the same fixture shape and checks; it certifies nothing beyond the rows below.

Files (new; nothing is vendored into the repository): `scripts/fixtures/compatibility/pixi6-spine4.1-render/` (`skeleton.json`, `atlas.atlas`, `page-a.png`, `page-b.png`, `generate.py`, `harness.html`; baseline/mismatch JSON from the 3.8 family), `scripts/validate_pixi6_spine41_render_fixture.cjs`, `scripts/test_compat_pixi6_spine41_render.py`.

Fixture: the synthetic `spine-4.1-render` skeleton (declares `4.1.56`; 4 bones, 5 slots, two skins, weighted mesh, clipping, `idle`), loaded by the real `@pixi-spine/runtime-4.1` 3.1.2 `SkeletonJson` with `@pixi-spine/base` 3.1.2; multipage atlas with `pma: true`.

Harness: one Pixi `Application` (`autoStart: false`, `sharedTicker: false`, `premultipliedAlpha: true`, transparent background), runtime files copied from the isolated profile into a temp run dir, atlas pages embedded as data URLs, frozen clock, seeded micro-jitter, exactly one `spine.update(1/60)` per step, raw WebGL readback plus a straight-alpha PNG encode per frame.

Environment: Chrome 158.0.8127.108, requested `webgl`, actual `webgl2` (WebGL 2.0, `WebKit WebGL`) on ANGLE / NVIDIA GeForce RTX 5060 (D3D11). WebGL 1 is NOT RUN (the Pixi version asks for WebGL 2 first where available); WebGPU is NOT RUN (no WebGPU renderer in PixiJS 6).

Pins and vendored hashes (from the isolated profile; `node_modules/` stays gitignored):

| Package | Version | Vendored file | SHA-256 | Bytes |
|---|---|---|---|---|
| `pixi.js` | 6.5.10 | `dist/browser/pixi.min.js` | `403f2f2ee8145fa17f60c5c89403056efe2680e5096ec2762036486914ed19c5` | 460333 |
| `@pixi-spine/base` | 3.1.2 | `dist/base.js` | `6ea7229e451b3ca8f90ab6986ce1226b4f6ec7ca5b014cc7391dd97651f3e653` | 126053 |
| `@pixi-spine/runtime-4.1` | 3.1.2 | `dist/runtime-4.1.js` | `625608ac93b04bd6e5c9f3d0131b1c3a50f297c062585fe3f503e8cc371e6848` | 463906 |

Source export: the synthetic fixture declares `4.1.56` (no real export). License: PixiJS is MIT; the Spine runtimes are licensed by Esoteric Software and are not redistributed.

Renderer acceptance checklist:

| Item | Status | Evidence |
|---|---|---|
| Matching fixture: authentic JSON+SKEL, deform, curves, multiatlas, negative exports | NOT RUN (partial) | JSON + multipage atlas + weighted mesh + clipping + two skins load in the real runtime (PASS); SKEL, deform keys, curves and renderer-level negative exports are not available offline |
| Correct parser | PASS | real runtime: mesh type 2 weighted with 12 bone entries / 24 vertices / 6 triangles, clipping type 6 ending at `meshSlot` (8 world vertices), two skins and animation `idle` |
| Atlas PMA | PASS | both pages `pma: true` → `alphaMode: 2`; multipage regions resolve to their pages |
| Independent animation state/time | PASS | frozen clock; 40 frames, exactly one update per step; 0 `date`/`perf`/`rAF` reads |
| Geometry | PASS | 2207 mesh pixels on page A; 559 wing pixels on page B; clip on/off changes 306 pixels (5495 vs 5801), 306 removed by the clip and 0 added (Pixi mask path: `mask: true`, container parent `spine`) |
| No fake support by metadata strings | PASS | no version header edits; the fixture declares 4.1.56 and is parsed by the real runtime |
| Authentic WebGL 1/2, WebGPU only where supported | WebGL2 PASS; WebGL1 NOT RUN; WebGPU NOT RUN | real WebGL2 GPU backend; no WebGPU renderer in PixiJS 6 |
| Same-effect live renderer | PASS | real WebGL frame: 320×320, 5495 visible pixels at frame 30, max alpha 255 |
| Transparent PNG | PASS | corner alpha 0; 3750 partially transparent pixels at frame 30; frame-30 SHA-256 `fdad02859e2b17370e845509158d4dd0b44f062fd0771a3504ec73d85c885ebf` |
| ZIP | NOT RUN | individual PNG frames only, no ZIP |
| Seeded fixed-step 60-FPS bake | PASS | 40 frames at 1/60 with seed 20260304; two independent page loads produced byte-identical PNGs for all 40 frames |
| Camera invariant | PASS | base hash `d65d8f70…` equals reset hash; moved hash `08165352…` differs; camera restored to `{0,0,1,1}` |
| No double ticker | PASS | only `Ticker.system` runs; `app.ticker` and `Ticker.shared` are not started |
| No dark PMA fringes | PASS | 0 pixels with any channel > alpha; min composite over white 170.22 at frame 30 |
| Pins/hashes/source export/license/backend/limits recorded | PASS | this section + the test report; root baseline untouched |
| Read-only grill-me/grill-with-docs review and separate implementation approval | NOT RUN | not part of this delegated task; no SKILL.md change |

VC mapping for this pair: PASS VC-01 (exact pins), VC-02, VC-04, VC-05, VC-06, VC-07, VC-08 (WebGL2 only), VC-10, VC-12, VC-13. NOT RUN: VC-03 (binary success), VC-08 (WebGL1/WebGPU), VC-09 (no filter), VC-11 (no export package), VC-14, VC-15. VC-16: see the pixi8-spine4.3 section (same suite state).

Repro: `BROWSER_EXECUTABLE="C:/Program Files/Google/Chrome/Application/chrome.exe" /e/tmp/snow-venv/Scripts/python.exe scripts/test_compat_pixi6_spine41_render.py` (after `npm install` in `compatibility/profiles/pixi-6`).

## Renderer acceptance: pixi5-spine3.7

Renderer-level acceptance for the `pixi5-spine3.7` pair (manifest support `experimental`; unchanged by this section). This closes the last Pixi 5 pair that has a real Spine 3.7 runtime.

Files (new; nothing is vendored into the repository): `scripts/fixtures/compatibility/pixi5-spine3.7-render/` (`skeleton.json` from `spine-3.7-render`, `atlas.atlas`, `page-a.png`, `page-b.png`, `generate.py`, `harness.html`; baseline/mismatch JSON from the 3.8 family), `scripts/validate_pixi5_spine37_render_fixture.cjs`, `scripts/test_compat_pixi5_spine37_render.py`, and the isolated profile `compatibility/profiles/pixi5-spine3.7/` (`pixi.js@5.3.12`, `pixi-spine@2.0.5`).

Runtime identity: `pixi-spine@2.0.5` is the npm release of the upstream `pixi5-spine3.7` branch — the branch's own `package.json` declares version `2.0.5` (checked on GitHub during this run), the pixi-spine 2.1.2 README maps PixiJS v5 / Spine 3.7 to npm `2.0.5`, and the bundle exposes only `PIXI.spine` (no version constant, no `SkeletonBinary`, no sequence/physics classes).

Fixture: the synthetic `spine-3.7-render` skeleton (declares `3.7.18`; 4 bones, 5 slots, two skins, weighted mesh, clipping, `idle`), loaded by the real `PIXI.spine.core.SkeletonJson`; multipage atlas (the legacy text has no `pma:` header, so the harness sets the PMA alpha mode explicitly).

Harness: one Pixi 5 `Application` (`autoStart: false`, `sharedTicker: false`, `premultipliedAlpha: true`), `pixi.min.js` and `pixi-spine.js` copied from the isolated profile into a temp run dir, atlas pages embedded as data URLs, frozen clock, seeded micro-jitter, exactly one `spine.update(1/60)` per step, raw WebGL readback plus a straight-alpha PNG encode per frame. The legacy bundle does not read `pma:` from the atlas text; the harness sets `alphaMode = PMA` on both page BaseTextures, and the PNG checks prove there is no double-PMA or dark fringe.

Environment: Chrome 158.0.8127.108, requested `webgl`, actual `webgl2` (WebGL 2.0, `WebKit WebGL`) on ANGLE / NVIDIA GeForce RTX 5060 (D3D11). WebGL 1 is NOT RUN (PixiJS 5.3.12 asks for WebGL 2 first where available); WebGPU is NOT RUN (PixiJS 5 has no WebGPU renderer).

Pins and vendored hashes (from the isolated profile; `node_modules/` stays gitignored):

| Package | Version | Vendored file | SHA-256 | Bytes |
|---|---|---|---|---|
| `pixi.js` | 5.3.12 | `dist/pixi.min.js` | `f5fdc8a7f4c4b44721332444d25999899482373854f631dd83664ab11965fe52` | 403079 |
| `pixi-spine` | 2.0.5 | `bin/pixi-spine.js` | `af41c4fb92b766c0dc3f706cc6849d832f01efc21419ebf1984fc0a36a5af89d` | 386429 |

Source export: the synthetic fixture declares `3.7.18` (no real export). License: PixiJS is MIT; the Spine runtime is licensed by Esoteric Software and is not redistributed.

Renderer acceptance checklist:

| Item | Status | Evidence |
|---|---|---|
| Matching fixture: authentic JSON+SKEL, deform, curves, multiatlas, negative exports | NOT RUN (partial) | JSON + multipage atlas + weighted mesh + clipping + two skins load in the real runtime (PASS); SKEL, deform keys, curves and renderer-level negative exports are not available offline |
| Correct parser | PASS | the legacy `PIXI.spine.core` parses the 3.7.18 JSON: weighted mesh with 12 bone entries / 24 vertices / 6 triangles, clipping ending at `meshSlot` (8 world vertices), two skins and animation `idle` (the legacy bundle does not set `Attachment.type`, so the harness records `null` and the runner checks weightedness/region/clipping structurally) |
| Atlas PMA | PASS | both page BaseTextures are set to `alphaMode: 2` (PMA) by the harness because the legacy bundle ignores `pma:`; multipage regions resolve to their pages |
| Independent animation state/time | PASS | frozen clock; 40 frames, exactly one update per step; 0 `date`/`perf`/`rAF` reads |
| Geometry | PASS | 2207 mesh pixels on page A; 559 wing pixels on page B; clip on/off changes 306 pixels (5495 vs 5801), 306 removed by the clip and 0 added (Pixi mask path: `mask: true`, container parent `spine`) |
| No fake support by metadata strings | PASS | no version header edits; the fixture declares 3.7.18 and is parsed by the real runtime |
| Authentic WebGL 1/2, WebGPU only where supported | WebGL2 PASS; WebGL1 NOT RUN; WebGPU NOT RUN | real WebGL2 GPU backend; no WebGPU renderer in PixiJS 5 |
| Same-effect live renderer | PASS | real WebGL frame: 320×320, 5495 visible pixels at frame 30, max alpha 255 |
| Transparent PNG | PASS | corner alpha 0; 3750 partially transparent pixels at frame 30; frame-30 SHA-256 `fdad02859e2b17370e845509158d4dd0b44f062fd0771a3504ec73d85c885ebf` |
| ZIP | NOT RUN | individual PNG frames only, no ZIP |
| Seeded fixed-step 60-FPS bake | PASS | 40 frames at 1/60 with seed 20260304; two independent page loads produced byte-identical PNGs for all 40 frames |
| Camera invariant | PASS | base hash `d65d8f70…` equals reset hash; moved hash `08165352…` differs; camera restored to `{0,0,1,1}` |
| No double ticker | PASS | only `Ticker.system` runs; `app.ticker` and `Ticker.shared` are not started |
| No dark PMA fringes | PASS | 0 pixels with any channel > alpha; min composite over white 170.22 at frame 30 |
| Pins/hashes/source export/license/backend/limits recorded | PASS | this section + the test report; root baseline untouched |
| Read-only grill-me/grill-with-docs review and separate implementation approval | NOT RUN | not part of this delegated task; no SKILL.md change |

VC mapping for this pair: PASS VC-01 (exact pins), VC-02, VC-04, VC-05, VC-06, VC-07, VC-08 (WebGL2 only), VC-10, VC-12, VC-13. NOT RUN: VC-03 (binary success), VC-08 (WebGL1/WebGPU), VC-09 (no filter), VC-11 (no export package), VC-14, VC-15. VC-16: see the pixi8-spine4.3 section (same suite state).

Repro: `BROWSER_EXECUTABLE="C:/Program Files/Google/Chrome/Application/chrome.exe" /e/tmp/snow-venv/Scripts/python.exe scripts/test_compat_pixi5_spine37_render.py` (after `npm install` in `compatibility/profiles/pixi5-spine3.7`).
## Renderer acceptance: pixi7-spine4.2

Renderer-level acceptance for the `pixi7-spine4.2` pair (manifest support `experimental`; unchanged by this section), using the official Spine runtime for PixiJS 7.

Files (new; nothing is vendored into the repository): `scripts/fixtures/compatibility/pixi7-spine4.2-render/` (`skeleton.json` declaring 4.2.120, `atlas.atlas`, `page-a.png`, `page-b.png`, `generate.py`, `harness.html`), `scripts/validate_pixi7_spine42_render_fixture.cjs`, `scripts/test_compat_pixi7_spine42_render.py`, and the installed runtime in `compatibility/profiles/pixi-7/` (`@esotericsoftware/spine-pixi-v7@4.2.120` on `pixi.js@7.4.3`).

Fixture: the synthetic 4.2 rig (4 bones, 5 slots, two skins, weighted mesh, clipping, `idle`), loaded through the real `@esotericsoftware/spine-core` 4.2.120 (`TextureAtlas` text grammar, `AtlasAttachmentLoader`, `SkeletonJson`); multipage atlas with `pma: true`.

Harness: one Pixi 7 `Application` (`autoStart: false`, `sharedTicker: false`, `premultipliedAlpha: true`, `backgroundAlpha: 0`; Pixi 7.4.3 does not accept `transparent: true`), `pixi.min.js` and the spine-pixi IIFE copied from the isolated profile into a temp run dir, atlas pages embedded as data URLs, frozen clock, seeded micro-jitter, exactly one `spine.update(1/60)` per step, raw WebGL readback plus a straight-alpha PNG encode per frame.

Environment: Chrome 158.0.8127.108, requested `webgl`, actual `webgl2` (WebGL 2.0, `WebKit WebGL`) on ANGLE / NVIDIA GeForce RTX 5060 (D3D11). WebGL 1 is NOT RUN (PixiJS 7.4.3 asks for WebGL 2 first where available); WebGPU is NOT RUN (PixiJS 7 has no WebGPU renderer).

Pins and vendored hashes (from the isolated profile; `node_modules/` stays gitignored):

| Package | Version | Vendored file | SHA-256 | Bytes |
|---|---|---|---|---|
| `pixi.js` | 7.4.3 | `dist/pixi.min.js` | `712a3e1943b062a907d86c5bb56b67c7b32a3f03b3654768b00b7016d30a24c6` | 456150 |
| `@esotericsoftware/spine-pixi-v7` | 4.2.120 | `dist/iife/spine-pixi-v7.min.js` | `261003c4e35f6bb131ef52d3f1d23b83ac1a7c0a5bccb6a20d795b19236aee8d` | 194961 |

Source export: the synthetic fixture declares `4.2.120` (no real export). License: PixiJS is MIT; the Spine runtime is licensed by Esoteric Software and is not redistributed.

Clipping note: `spine-pixi-v7` 4.2.120 clips mesh triangles in geometry space with `SkeletonClipper` inside `renderMeshes`; the Pixi-mask path only applies to manually added slot objects and is not exercised here. The VC-05-clip assertion therefore requires `attachment == 'clip'`, `removed > 0`, `added == 0` and geometry-clipping evidence instead of a mask.

Renderer acceptance checklist:

| Item | Status | Evidence |
|---|---|---|
| Matching fixture: authentic JSON+SKEL, deform, curves, multiatlas, negative exports | NOT RUN (partial) | JSON + multipage atlas + weighted mesh + clipping + two skins load in the real runtime (PASS); SKEL, deform keys, curves and renderer-level negative exports are not available offline |
| Correct parser | PASS | the real spine-core 4.2.120 parses the 4.2.120 JSON: weighted mesh with 12 bone entries / 24 vertices / 6 triangles on page A, clipping ending at `meshSlot` (8 world vertices), two skins (`default` 5 entries, `alt` 1) and animation `idle` (the official runtime does not set `Attachment.type`; the harness records `null` and the runner checks weightedness/region/clipping structurally) |
| Atlas PMA | PASS | both pages `pma: true` → `alphaMode: 2`; multipage regions resolve to their pages |
| Independent animation state/time | PASS | frozen clock; 40 frames, exactly one update per step; 0 `date`/`perf`/`rAF` reads |
| Geometry | PASS | 2205 mesh pixels on page A; 559 wing pixels on page B; clip on/off changes 347 pixels (5493 vs 5795), 302 removed by the clip and 0 added (SkeletonClipper geometry clipping: `mask: false`, no Pixi masks) |
| No fake support by metadata strings | PASS | no version header edits; the fixture declares 4.2.120 and is parsed by the real runtime |
| Authentic WebGL 1/2, WebGPU only where supported | WebGL2 PASS; WebGL1 NOT RUN; WebGPU NOT RUN | real WebGL2 GPU backend; no WebGPU renderer in PixiJS 7 |
| Same-effect live renderer | PASS | real WebGL frame: 320×320, 5493 visible pixels at frame 30, max alpha 255 |
| Transparent PNG | PASS | corner alpha 0; 3745 partially transparent pixels at frame 30; frame-30 SHA-256 `5093a295c61b994552069c1e407e9b49cf4107493a4aae41ea8acf5357235a65` |
| ZIP | NOT RUN | individual PNG frames only, no ZIP |
| Seeded fixed-step 60-FPS bake | PASS | 40 frames at 1/60 with seed 20260304; two independent page loads produced byte-identical PNGs for all 40 frames |
| Camera invariant | PASS | base hash `c15f2c5c…` equals reset hash; moved hash `35b82aae…` differs; camera restored to `{0,0,1,1}` |
| No double ticker | PASS | only `Ticker.system` runs; `app.ticker` and `Ticker.shared` are not started |
| No dark PMA fringes | PASS | 0 pixels with any channel > alpha; min composite over white 170.22 at frame 30 |
| Pins/hashes/source export/license/backend/limits recorded | PASS | this section + the test report; root baseline untouched |
| Read-only grill-me/grill-with-docs review and separate implementation approval | NOT RUN | not part of this delegated task; no SKILL.md change |

VC mapping for this pair: PASS VC-01 (exact pins), VC-02, VC-04, VC-05, VC-06, VC-07, VC-08 (WebGL2 only), VC-10, VC-12, VC-13. NOT RUN: VC-03 (binary success), VC-08 (WebGL1/WebGPU), VC-09 (no filter), VC-11 (no export package), VC-14, VC-15. VC-16: see the pixi8-spine4.3 section (same suite state).

Repro: `BROWSER_EXECUTABLE="C:/Program Files/Google/Chrome/Application/chrome.exe" /e/tmp/snow-venv/Scripts/python.exe scripts/test_compat_pixi7_spine42_render.py` (after `npm install` in `compatibility/profiles/pixi-7`).

## Renderer acceptance: pixi7-spine4.3

Renderer-level acceptance for the `pixi7-spine4.3` pair (manifest support `experimental`; unchanged by this section), using the official Spine 4.3 runtime for PixiJS 7.

Files (new; nothing is vendored into the repository): `scripts/fixtures/compatibility/pixi7-spine4.3-render/` (`skeleton.json` declaring 4.3.13, `atlas.atlas`, `page-a.png`, `page-b.png`, `generate.py`, `harness.html`), `scripts/validate_pixi7_spine43_render_fixture.cjs`, `scripts/test_compat_pixi7_spine43_render.py`, and the isolated profile `compatibility/profiles/pixi7-spine4.3/` (`@esotericsoftware/spine-pixi-v7@4.3.13` on `pixi.js@7.4.3`).

Fixture: the synthetic 4.3 rig (4 bones, 5 slots, two skins, weighted mesh, clipping, `idle`), loaded through the real `@esotericsoftware/spine-core` 4.3.13 (`TextureAtlas` text grammar, `AtlasAttachmentLoader`, `SkeletonJson`); multipage atlas with `pma: true`. The harness uses the 4.3 API (`setupPose()`, `setSkin(name)`, `slot.appliedPose.getAttachment()`, `skeleton.setAttachment(slot, name|null)` for the clip toggle).

Harness: one Pixi 7 `Application` (`autoStart: false`, `sharedTicker: false`, `premultipliedAlpha: true`, `backgroundAlpha: 0`; Pixi 7.4.3 does not accept `transparent: true`), `pixi.min.js` and the spine-pixi IIFE copied from the isolated profile into a temp run dir, atlas pages embedded as data URLs, frozen clock, seeded micro-jitter, exactly one `spine.update(1/60)` per step, raw WebGL readback plus a straight-alpha PNG encode per frame.

Environment: Chrome 158.0.8127.108, requested `webgl`, actual `webgl2` (WebGL 2.0, `WebKit WebGL`) on ANGLE / NVIDIA GeForce RTX 5060 (D3D11). WebGL 1 is NOT RUN (PixiJS 7.4.3 asks for WebGL 2 first where available); WebGPU is NOT RUN (PixiJS 7 has no WebGPU renderer).

Pins and vendored hashes (from the isolated profile; `node_modules/` stays gitignored):

| Package | Version | Vendored file | SHA-256 | Bytes |
|---|---|---|---|---|
| `pixi.js` | 7.4.3 | `dist/pixi.min.js` | `712a3e1943b062a907d86c5bb56b67c7b32a3f03b3654768b00b7016d30a24c6` | 456150 |
| `@esotericsoftware/spine-pixi-v7` | 4.3.13 | `dist/iife/spine-pixi-v7.min.js` | `fcba9e9041a00b2be8f249d2538f3b3b30da24aa5cf018b4774365d6b898d669` | 224318 |

Source export: the synthetic fixture declares `4.3.13` (no real export). License: PixiJS is MIT; the Spine runtime is licensed by Esoteric Software and is not redistributed.

Clipping note: as for 4.2, `spine-pixi-v7` 4.3.13 uses `SkeletonClipper` geometry clipping in `renderMeshes`; the VC-05-clip assertion requires `attachment == 'clip'`, `removed > 0`, `added == 0` and geometry-clipping evidence.

Renderer acceptance checklist:

| Item | Status | Evidence |
|---|---|---|
| Matching fixture: authentic JSON+SKEL, deform, curves, multiatlas, negative exports | NOT RUN (partial) | JSON + multipage atlas + weighted mesh + clipping + two skins load in the real runtime (PASS); SKEL, deform keys, curves and renderer-level negative exports are not available offline |
| Correct parser | PASS | the real spine-core 4.3.13 parses the 4.3.13 JSON: weighted mesh with 12 bone entries / 24 vertices / 6 triangles on page A, clipping ending at `meshSlot` (8 world vertices), two skins and animation `idle` (the official runtime does not set `Attachment.type`; the harness records `null` and the runner checks weightedness/region/clipping structurally) |
| Atlas PMA | PASS | both pages `pma: true` → `alphaMode: 2`; multipage regions resolve to their pages |
| Independent animation state/time | PASS | frozen clock; 40 frames, exactly one update per step; 0 `date`/`perf`/`rAF` reads |
| Geometry | PASS | 2199 mesh pixels on page A; 559 wing pixels on page B; clip on/off changes 339 pixels (5487 vs 5783), 296 removed by the clip and 0 added (SkeletonClipper geometry clipping: `mask: false`, no Pixi masks) |
| No fake support by metadata strings | PASS | no version header edits; the fixture declares 4.3.13 and is parsed by the real runtime |
| Authentic WebGL 1/2, WebGPU only where supported | WebGL2 PASS; WebGL1 NOT RUN; WebGPU NOT RUN | real WebGL2 GPU backend; no WebGPU renderer in PixiJS 7 |
| Same-effect live renderer | PASS | real WebGL frame: 320×320, 5487 visible pixels at frame 30, max alpha 255 |
| Transparent PNG | PASS | corner alpha 0; 3720 partially transparent pixels at frame 30; frame-30 SHA-256 `03b797427948b8c4c33f5ccc94da9ffd60778004564ec78dfa77c1a5733c303f` |
| ZIP | NOT RUN | individual PNG frames only, no ZIP |
| Seeded fixed-step 60-FPS bake | PASS | 40 frames at 1/60 with seed 20260304; two independent page loads produced byte-identical PNGs for all 40 frames |
| Camera invariant | PASS | base hash `dcfc864a…` equals reset hash; moved hash `7615b651…` differs; camera restored to `{0,0,1,1}` |
| No double ticker | PASS | only `Ticker.system` runs; `app.ticker` and `Ticker.shared` are not started |
| No dark PMA fringes | PASS | 0 pixels with any channel > alpha; min composite over white 170.22 at frame 30 |
| Pins/hashes/source export/license/backend/limits recorded | PASS | this section + the test report; root baseline untouched |
| Read-only grill-me/grill-with-docs review and separate implementation approval | NOT RUN | not part of this delegated task; no SKILL.md change |

VC mapping for this pair: PASS VC-01 (exact pins), VC-02, VC-04, VC-05, VC-06, VC-07, VC-08 (WebGL2 only), VC-10, VC-12, VC-13. NOT RUN: VC-03 (binary success), VC-08 (WebGL1/WebGPU), VC-09 (no filter), VC-11 (no export package), VC-14, VC-15. VC-16: see the pixi8-spine4.3 section (same suite state).

Repro: `BROWSER_EXECUTABLE="C:/Program Files/Google/Chrome/Application/chrome.exe" /e/tmp/snow-venv/Scripts/python.exe scripts/test_compat_pixi7_spine43_render.py` (after `npm install` in `compatibility/profiles/pixi7-spine4.3`).

## NOT RUN pairs: no runtime exists

Ten pairs of the 24 have no installable runtime for that Pixi major + Spine version. They are recorded as **NOT RUN** with the exact absence; no mismatched package was installed and no version substitution was used. Evidence checked during this run with `npm view`:

- `@pixi-spine` publishes `runtime-3.7`, `runtime-3.8`, `runtime-4.0` and `runtime-4.1` only; `npm view @pixi-spine/runtime-4.2 version` and `.../runtime-4.3` both return **404**.
- `@pixi-spine/runtime-4.0@3.1.2` peers `@pixi/math`/`@pixi/constants ^6.1.0` (Pixi 6); `@pixi-spine/runtime-4.1@4.0.6` peers `@pixi/core ^7.0.0` (Pixi 7).
- `@esotericsoftware/spine-pixi-v7` peers `@pixi/core ^7.2.4` (Pixi 7); `@esotericsoftware/spine-pixi-v8` peers `pixi.js ^8.16.0` (Pixi 8).
- `@esotericsoftware/spine-pixi-v7` and `-v8` npm versions start at `4.2.63` (Spine 4.2); there is no official runtime for Spine 3.7/3.8/4.0/4.1.
- `pixi-spine@2.x` (the Pixi 5 line) bundles only the Spine 3.7 (`2.0.5`) and 3.8 (`2.1.2`) cores.

| Pair | Reason |
|---|---|
| pixi5-spine4.0 | No Pixi 5 runtime for Spine 4.0: `pixi-spine@2.x` ships 3.7/3.8 only; `@pixi-spine/runtime-4.0` requires Pixi 6; the official runtimes require Pixi 7/8. |
| pixi5-spine4.1 | No Pixi 5 runtime for Spine 4.1: `@pixi-spine/runtime-4.1` requires Pixi 7; `pixi-spine@2.x` stops at Spine 3.8. |
| pixi5-spine4.2 | No package: no `@pixi-spine/runtime-4.2`; `spine-pixi-v7` requires Pixi 7 and `spine-pixi-v8` requires Pixi 8. |
| pixi5-spine4.3 | No package: no `@pixi-spine/runtime-4.3`; the official Spine 4.3 runtime requires Pixi 7 or 8. |
| pixi6-spine4.2 | No package: no `@pixi-spine/runtime-4.2` (404); `spine-pixi-v7` requires Pixi 7, `spine-pixi-v8` requires Pixi 8. |
| pixi6-spine4.3 | No package: no `@pixi-spine/runtime-4.3` (404); the official Spine 4.3 runtime requires Pixi 7 or 8. |
| pixi8-spine3.7 | No Pixi 8 runtime for Spine 3.7: `@pixi-spine/runtime-3.7` peers Pixi 6/7 only; `spine-pixi-v8` starts at Spine 4.2. |
| pixi8-spine3.8 | No Pixi 8 runtime for Spine 3.8: same peer limit; no official v8 3.8 release. |
| pixi8-spine4.0 | No Pixi 8 runtime for Spine 4.0: same peer limit; the official v8 runtime starts at Spine 4.2. |
| pixi8-spine4.1 | No Pixi 8 runtime for Spine 4.1: same peer limit; the official v8 runtime starts at Spine 4.2. |

Cross-pair note: the four Pixi 5/6 pairs rendered in this run (pixi5-spine3.7, pixi6-spine3.7, pixi6-spine4.0, pixi6-spine4.1) all produce the same frame-30 SHA-256 `fdad0285…` as the earlier 3.8 sections; `pixi7-spine4.2` produces `5093a295…` and `pixi7-spine4.3` produces `03b79742…` (the same value the pixi8-spine4.3 section records). Each hash comes from its own real run; the tests never compare across pairs and no cross-runtime equality is assumed.
