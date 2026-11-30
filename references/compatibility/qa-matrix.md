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

A receipt is `{proofKey, checkId, status}` with a specific VC-01–16 ID and PASS/FAIL/NOT_RUN. Association returns `{matches, priorStatus, currentStatus: 'NOT_RUN'}`. A matching receipt is only a pointer to previous evidence, never evidence that the current check ran. This helper is not a signature, certificate, runtime probe, asset loader or verifier of actual bytes. The trusted test runner must hash the actual artifacts and canonical settings/transforms, verify complete atlas bindings and independently establish all backend/environment facts; a claimed digest or caller-supplied status is not proof. Integration with actual versioned runners remains pending. Only the current baseline profile is accepted, not alternative runtime adapters.

Run `node --test scripts/test_compatibility_proof.cjs` for focused identity and stale-receipt guards. The fixtures are synthetic metadata with real SHA256 calculations, not actual Spine imports or GPU acceptance.
