# Development-only math research

Use this workflow only for mathematical engineering questions. It supports agent research, debugging, audits, optimization, and test design. It is not an application feature or runtime library.

## When to use it

Read this guide for curve interpolation, numerical precision, floating-point behavior, computational geometry, transforms, matrix or graph algorithms, signal processing, estimation, optimization, or repeated mathematical edge cases. Skip it for unrelated UI, formatting, routine documentation, and administration.

## Research steps

1. Read the affected code, project contract, builder, and failing tests. State the exact property or numerical error.
2. Search [`registry.json`](registry.json) for the project family, source, applicability status, and prior counterexamples. Use deterministic full-text search, for example:

   ```powershell
   rg -n -i -C 2 "bezier|interpolation|arc length|floating point" references/math-research
   ```

3. Review the pinned [OpenAI Math catalogue](https://github.com/openai/math/blob/3344da59991ed94f9ba711217b29c1d760badfa6/CONTENTS.md) and its [formalization catalogue](https://github.com/openai/math/blob/3344da59991ed94f9ba711217b29c1d760badfa6/lean/formalization.yaml). Retrieve only a candidate paper, Lean file, or proof configuration that matches the project problem. Do not clone or download the full collection during routine work.
4. Compare the paper's definitions, assumptions, input domain, units, and arithmetic model with the actual code. Record a result as `NOT_APPLICABLE` when these do not match. Do not replace a stable algorithm because a paper has a better asymptotic bound.
5. If a Lean proof exists, compare the formal statement with the manuscript. Check its imports, assumptions, axioms, `sorry` status, Lean and Mathlib pins, and Comparator configuration. A catalogue entry or formal proof does not establish floating-point stability, Pixi behavior, or project correctness.
6. Define invariants, adversarial cases, and a reference calculation before proposing an implementation. Use exact or high-precision arithmetic, differential or property-based tests, exhaustive small domains, and performance measurements only when they answer the stated question. Keep all such tools development-only.
7. Follow the active project review and approval workflow before changing code. Add verified findings, rejected approaches, counterexamples, source revision, and project links to [`registry.json`](registry.json). Never record a hypothesis as validated.

## Pinned source and retrieval

The reviewed OpenAI Math revision is `3344da59991ed94f9ba711217b29c1d760badfa6`. The registry contains commit-pinned links to the README, catalogue, preprint, Lean material, formalization YAML, Comparator challenge, and reasoning-trace directory. The README describes the manuscripts as raw research with mixed verification status. Use each paper's own README and manuscript for a selected result.

The Lean overview and Comparator instructions are in the [Lean directory](https://github.com/openai/math/tree/3344da59991ed94f9ba711217b29c1d760badfa6/lean) and [ComparatorChallenges](https://github.com/openai/math/tree/3344da59991ed94f9ba711217b29c1d760badfa6/lean/ComparatorChallenges). At the pinned OpenAI Math revision, [`lake-manifest.json`](https://github.com/openai/math/blob/3344da59991ed94f9ba711217b29c1d760badfa6/lean/lake-manifest.json) pins [Mathlib4](https://github.com/leanprover-community/mathlib4/tree/d13f23b723b8a846827a245b89c10fc7d3f11612) to `d13f23b723b8a846827a245b89c10fc7d3f11612`. Follow that lockfile for research checks. Do not add Lean or Mathlib to this repository's runtime or package dependencies.

If a selected source must be cached, put only that source and any small generated search index under `.dev-cache/math-research/`. This path is ignored by Git. Do not automate a full-corpus download. Do not add the cache to HTML builds, PNG exports, developer ZIPs, or releases. No local downloader or search service is required; use `rg` on the registry and any selected cached text.

## Applicability states

Use these states in the registry:

- `DISCOVERED`: a candidate source or question was found.
- `REVIEWED`: its statement and assumptions were checked against the project problem.
- `APPLICABLE`: the assumptions match, but no project prototype has validated the method.
- `NOT_APPLICABLE`: the result does not solve the project problem; record why.
- `PROTOTYPED`: a development-only prototype exists and its limits are recorded.
- `BENCHMARKED`: a repeatable comparison ran on declared inputs and hardware.
- `VALIDATED`: the approved project tests and independent mathematical checks pass.
- `REJECTED`: evidence or counterexamples rule out the candidate.

Do not infer later states from earlier ones. Formal verification status and engineering applicability are separate fields.

## Project map

The registry routes current mathematical work to FX-CORE-01 curves, FX-CORE-02 spacing, FX-CORE-05 deterministic time, and FX-CORE-08 path geometry. These project algorithms remain the source of truth unless a reviewed, applicable result passes independent validation.
