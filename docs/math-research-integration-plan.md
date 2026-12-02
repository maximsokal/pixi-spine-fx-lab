# OpenAI Math research workflow integration

**Status:** reviewed and implemented for the current working copy.

## Scope

Add a development-only research workflow for coding agents. Keep the root `SKILL.md` as the single main skill and route to one progressive reference. Store a small, source-pinned project registry in Git. Keep any selected papers, proof files, and generated search indexes under an ignored development cache. Do not add application code, runtime dependencies, package requirements, build steps, or export files.

The request resolves the key design choices: one root skill, deterministic text search, selective retrieval, no automatic corpus download, and explicit separation of formal proof from engineering validation. There were no unresolved product requirements for `grill-me`. The `grill-me` and `grill-with-docs` skills were not available in this session, so this plan was reviewed manually against the actual repository contracts, source, tests, and pinned upstream documentation. No missing tool invocation is claimed.

## Repository review

- The repository has one root Agent Skill, a short `SKILL.md` router, `AGENTS.md`, and progressive `references/`. `CLAUDE.md` delegates to `@AGENTS.md`; no `GEMINI.md` exists.
- The current checkout baseline is `89f703c391c91559f61e5d649efc56e2f4522766`. Local `main` is 29 commits behind the cached `origin/main`; the checkout was not synchronized.
- Relevant authored math is in FX-CORE-01 curve evaluation, FX-CORE-02 spacing and arc-length inversion, FX-CORE-05 deterministic time and replay, and FX-CORE-08 path geometry. Their builder/export paths are separate from the development workflow.
- Relevant contracts and tests already cover Bezier handles, global arc-length error, degenerate geometry, deterministic seeds, exact frame boundaries, fractional seeks, and export parity.
- Existing GitHub issues #71 (agent workflow) and #91 (procedural motion, spacing, and curves) provide the right workflow and math contexts. No duplicate issue is needed.

## Upstream review

Pin OpenAI Math at `3344da59991ed94f9ba711217b29c1d760badfa6`. Its README describes a catalogue of 730 manuscripts across 375 families and says verification status varies; it treats the manuscripts as raw research data. The `CONTENTS.md`, preprints, `lean/formalization.yaml`, Lean README, Comparator instructions, a selected LP preprint README and Comparator config, `lean/lake-manifest.json`, and Mathlib4 README were reviewed. The pinned OpenAI Math project uses Mathlib4 revision `d13f23b723b8a846827a245b89c10fc7d3f11612`. The reasoning-trace summary list contains no trace for the project curve, arc-length, or replay algorithms. No full source repository or full paper corpus was downloaded.

Screened OpenAI Math families 379 (asymptotic matrix-multiplication complexity) and 380 (strongly polynomial linear programming). Neither applies to the editor's curve evaluator, arc-length inversion, small renderer transforms, or deterministic timeline. Family 380 has a documented Lean formalization for rational RAM programs; its proof was not compiled or independently audited here. The project registry records these limits and the exact source revision.

## Implementation

1. Add agent routing in `AGENTS.md` and the root `SKILL.md`.
2. Add `references/math-research/README.md` with trigger conditions, source-pinned retrieval, formal/numerical verification steps, state meanings, and `rg` search examples.
3. Add `references/math-research/registry.json` with source provenance, local algorithm maps, explicit counterexamples/tests, issue links, and rejected upstream candidates.
4. Ignore `.dev-cache/math-research/` for optional selected source material. Do not add a downloader or a research package.
5. Add this reviewed plan and record the results in `memory/2026-12-02.md`.
6. Add focused research-status comments to existing issues #71 and #91 after the repository artifacts are complete. Do not create a new issue.

## Acceptance checks

- Agents can find the workflow from both `AGENTS.md` and `SKILL.md`; unrelated tasks are excluded.
- A Bezier/arc-length query finds the project map and its actual source, contracts, and tests; each upstream candidate has a pinned source link and applicability reason.
- Formalization status is distinguished from numerical and renderer validation.
- No complete corpus, research cache, Lean toolchain, scientific package, or new dependency is required for normal development.
- The ignored cache is outside production build inputs; the offline editor and release layout remain unchanged.
- Existing skill-router and effect-document tests plus the project verifier pass.

## Verification

- `python -m json.tool references/math-research/registry.json` and focused registry assertions passed. A deterministic `rg` query for Bezier and arc-length terms returned the mapped project family and upstream applicability records.
- `python scripts/test_effect_validation.py`: PASS, 11/11. `python scripts/verify_project.py assets/template`: PASS, 8 protected files and 30 controls.
- Built standalone HTML to a unique path under the system temp directory. `verify_project.py --html` passed; the output contained no math-research, OpenAI Math, or Mathlib references. No release artifact or project runtime file changed.
- `python scripts/test_blueprints.py`: 10/11 passed. The existing `Create energy projectile` route case fails because the unchanged router and FX index return `ambiguous` while the fixture expects `matched`. The router and index are byte-for-byte unchanged from `HEAD`; this task did not alter the route or attempt an unrelated fix.
- Mapped Node unit suites: `test_curves.cjs`, `test_spacing.cjs`, `test_path_geometry.cjs`, `test_path_export.cjs`, and `test_timeline.cjs` passed. Browser/editor suites were not run because Playwright and Playwright Core are unavailable; initial no-argument invocations returned their documented usage errors.
- `git diff --check`: PASS. The root skill remains 76 lines. No source, builder, test, package, lockfile, runtime pin, or export code changed. Architecture analysis was not run because no code or dependency edges changed.
- GitHub issue comments were added and read back on [#71](https://github.com/maximsokal/pixi-spine-fx-lab/issues/71#issuecomment-7339603386) and [#91](https://github.com/maximsokal/pixi-spine-fx-lab/issues/91#issuecomment-7339603992) with the pinned source, project mapping, status, verification plan, and limits. No new issue was created.
