# Runtime compatibility modules — opt-in catalog

> Documentation-first proposal. These Markdown files are opt-in knowledge modules, **not** runtime adapters or a claim that alternate runtimes work in the shipped v0.1.0 editor. The only executable pieces are the planning selector, the version guard and their tests; none loads a runtime. The shipped runtime and protected baseline files are unchanged. The main SKILL router provides only a conditional link to these optional documents; reading them must never modify or replace the baseline.

## Why separate files?
The baseline remains PixiJS **8.22.0** + official **spine-pixi-v8 4.2.120** + Spine Editor exports **4.2.x**. Its vendor scripts, tests, sample assets, PNG bake, shader API, project manifest and developer ZIPs are pinned. Compatibility needs two independent selection axes and a **single reviewed pairing** per generated editor, not a universal automatic plugin.

## Read only what is needed
1. Resolve the requested pair first with `node scripts/compatibility-guard.cjs resolve <pixiMajor> <spineVersion>`; an `unsupported` result stops the task. Read `references/compatibility/contract.md` and the matrix below **only when** a user requests a different PixiJS generation or Spine export version.
2. Read `pixi/<major>.md` for the selected Pixi generation, then `spine/<major.minor>.md` for the asset export version. Never load all modules into model context.
3. Read `qa-matrix.md` for the exact proof obligations. Legacy adapters also require `legacy-policy.md`.
4. Perform grill-me when the exact engine/version, original `.spine` source, supported renderer or required advanced feature is unresolved. Before implementation, perform grill-with-docs / equivalent manual review against current code, installed deps and official docs, **without changing source**.
5. Present a reviewed migration plan with tested package versions and explicit loss/regression risks. Start changes **only after separate approval**. If a version pair is unsupported, stop; do not try to coerce parser output with renaming.

## Compatibility routing — documentation status
| Spine Editor export | PixiJS 5 | PixiJS 6 | PixiJS 7 | PixiJS 8 |
|---|---|---|---|---|
| 3.7 | Community `pixi-spine` v3 research | Community v3 research | Community v4 research | **No official pair** |
| 3.8 | Community v3 research | Community v3 research | Community v4 research | **No official pair** |
| 4.0 | Community v3 research | Community v3 research | Community v4 research | **No official pair** |
| 4.1 | Community v3 research | Community v3 research | Community v4 / deprecated official `spine-pixi` research | **No official pair** |
| 4.2 | **Not certified** | **Not certified** | Official `spine-pixi-v7` 4.2.x, **unverified here** | Official `spine-pixi-v8` 4.2.120, **baseline** |
| 4.3 | **Not certified** | **Not certified** | Official `spine-pixi-v7` 4.3.x, **unverified here** | Official `spine-pixi-v8` 4.3.x, **unverified here** |

Matrix `research` means upstream source indicates a possible package family, NOT project support. Every major/minor Spine export requires the matching runtime family. Pixi 9 is outside this matrix until official support and tested pair are established. Do not treat Pixi 8 WebGPU as available on Pixi 5/6/7.

## Slice 1 status — implemented vs planned

| Piece | State | Entry point |
|---|---|---|
| Machine-readable pair catalog | **Implemented** | `manifest.json` |
| Version guard (no fallback) | **Implemented** | `scripts/compatibility-guard.cjs` |
| Guard tests | **Implemented** | `scripts/test_compat_core.cjs` |
| Planning selector and runtime byte preflight | **Implemented** (metadata only) | `scripts/compatibility-profile.cjs` |
| Runtime adapters, generated editors, pair certification | **Planned, not implemented** | `contract.md` + `qa-matrix.md` |

`manifest.json` records the four PixiJS majors (5–8), the six Spine families (3.7–4.3), all 24 pairs, the baseline pins (Pixi **8.22.0** + Spine **4.2.120**), normalized support (`supported` = 1 baseline, `experimental` = 15 official-unverified or community-research, `unsupported` = 8), and licensing notes (Pixi MIT; Spine runtimes licensed per Esoteric Software).

The guard is dependency-free, offline and read-only. It resolves exactly one Pixi guide and one Spine guide, rejects unsupported pairs with the closest supported pair in the error, and never substitutes the baseline:

```sh
node scripts/compatibility-guard.cjs resolve 8 4.2
node scripts/compatibility-guard.cjs assert 8 4.2
node --test scripts/test_compat_core.cjs
```

## Which two documents to read

| User request | Read exactly these two |
|---|---|
| Use or export from the shipped default editor | `README.md` + `contract.md` |
| Change only the PixiJS generation | `pixi/<major>.md` + `contract.md` |
| Change only the Spine export/runtime family | `spine/<major.minor>.md` + `contract.md` |
| Change both engines | `pixi/<major>.md` + `spine/<major.minor>.md` |
| Research a community legacy pair (Pixi 5–7, Spine 3.7–4.1) | `legacy-policy.md` + `qa-matrix.md` |
| Prove or certify a pair / prepare release evidence | `qa-matrix.md` + `contract.md` |

Do not load the whole catalog. An `unsupported` pair stops here: do not rename version markers or coerce parser output.


## Executable catalog selector

The optional planning-only selector is now available; it does not install libraries, change assets, or activate an editor adapter.

```sh
node scripts/compatibility-profile.cjs route 7 4.3 webgl
node scripts/compatibility-profile.cjs resolve 8 4.2 webgpu 8.22.0 4.2.120
node --test scripts/test_compatibility_profile.cjs
```

`route` returns exactly one Pixi guide and one Spine guide, the shared contract and QA matrix, and the legacy policy only for research pairs. All 24 catalog cells are classified: 1 baseline, 3 official unverified, 12 research, 8 unsupported. `resolve` accepts only the exact shipped baseline and explicit renderer, reads declared vendor/license SHA256 metadata from the baseline manifest, and rejects other pairs rather than substituting versions. Declared hashes are not a fresh binary integrity check. `inspectExport` and `assertExport` validate JSON `skeleton.spine` metadata; binary files require a matching parser and are deliberately rejected by this selector. No current-run backend certification is inferred (`NOT_RUN`, actual backend null). Use the existing profile-specific QA matrix before any activation. Child issues #53–#64 retain runtime integration and evidence scope.


### Runtime byte preflight (#53)

Run the new read-only command on a copied project before creating a runtime adapter or loading the editor:

```sh
node scripts/compatibility-profile.cjs verify 8 4.2 webgl2 8.22.0 4.2.120 /absolute/path/to/my-fx-lab
node --test scripts/test_compatibility_integrity.cjs
```

`verify` resolves only the exact baseline before accessing project files, compares the copied project's manifest with the installed skill's trusted baseline manifest, requires the exact ordered pair of browser distributions, and hashes the actual two vendor bundles and two legal notices with Node crypto. A forged matching digest in the copied project cannot authorize modified bytes. Files outside the project, empty/oversized/nonregular files, invalid UTF-8 manifests, mismatching schema/pins and unexpected script order/inventory are rejected. The CLI emits a profile only on success; exit 1 and stderr on failure. The existing `resolve` remains a metadata-only planning command with `declared-not-rehashed` status. `verify` returns `integrity.status: verified-runtime-bytes`; it still reports `validation.currentRun: NOT_RUN`, no actual backend or fresh runtime certificate. This is a preflight snapshot of a stable project, not a sandbox against concurrent malicious filesystem writes, a signature of the installed skill, a full offline HTML verification, or an automatic runtime activation. For all eight protected baseline files, preserved controls and offline assembly markers, continue to use `scripts/verify_project.py`.

Evidence: native isolated Node 22.16.0, 8/8 tests on synthetic filesystem fixtures, including actual CLI subprocesses, mismatching bytes and forged project manifest, incompatible pair rejected before file access, and no inferred GPU evidence. All three tested source/test Git blobs matched the native files. Independent SHA-256 recomputation over the eight exact protected files fetched from main at 272ab04c2373844a95d14681a3fcb2b0b0f55823: 8/8 matched the existing manifest, including both pinned distributions, both notices, Doctor head JSON/atlas/two PNG pages. This second check used isolated V8 over decoded repository bytes (SHA-256 empty/abc known-vector checks), not the native CLI on a full checkout. No baseline/editor/vendor changes. Full checkout, architecture and fresh browser/adapter suite NOT RUN. Existing version-specific integration and certification tasks remain separate.

## File inventory
- `manifest.json`: machine-readable 24-pair catalog, baseline pins, normalized support status and licensing notes consumed by the version guard.
- `contract.md`: selector, manifest schema, integration seams, version guards, no-fallback policy.
- `qa-matrix.md`: RED→GREEN, pairs, features, bundles, release gates.
- `legacy-policy.md`: community packages, renderer/lifecycle/Spine feature audit.
- `pixi/5.md`, `pixi/6.md`, `pixi/7.md`, `pixi/8.md`: engine-specific installation and API changes.
- `spine/3.7.md`, `spine/3.8.md`, `spine/4.0.md`, `spine/4.1.md`, `spine/4.2.md`, `spine/4.3.md`: export/runtime-specific hookup and changed behavior.

## Baseline source seams to audit (no automatic patch)
- `assets/template/template.json` runtime pin, protected vendor hashes and browserScripts.
- `assets/template/src/ui.html` editor loading, asset parsing, instance construction, renderer init and baking.
- `assets/template/src/effect-core.js` Spine geometry/clipping, GLSL/WGSL filters and alpha sampling.
- `assets/template/src/export-ui.js` developer ZIP pins, preset schema, sample integration example and shaders.
- `scripts/build_editor.py`, `scripts/verify_project.py`, `scripts/smoke_editor.cjs`, `references/{product-contract,effect-contract,adaptation-map,validation}.md`.

## Authoritative sources
- https://esotericsoftware.com/spine-versioning
- https://esotericsoftware.com/spine-pixi
- https://github.com/EsotericSoftware/spine-runtimes/tree/4.3/spine-ts
- https://github.com/pixijs-userland/spine
- https://pixijs.com/8.x/guides/migrations/v8
- https://pixijs.com/8.x/guides/migrations/v7

**Do not copy 10 version documents into `SKILL.md`.** Its short conditional pointer loads this directory only for explicitly requested nonbaseline runtimes; this does not enable any adapter.