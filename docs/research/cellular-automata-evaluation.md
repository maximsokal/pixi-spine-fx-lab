# Cellular automata and raster propagation evaluation (slice 1)

Scope: [#92](https://github.com/maximsokal/pixi-spine-fx-lab/issues/92) `[Research][FX-MATH-CELLULAR-01]`. This is a research and CPU-reference slice, not an effect integration, shader path, or adoption of an unverified theorem. Existing effects and blueprints were not modified.

## 1. Inventory of existing raster / cellular code

| Location | What exists | Relevance |
| --- | --- | --- |
| `assets/template/src/cellular-front.js` | `FxCellularFront.compile` / `compileWeighted`: multi-source BFS growth front on a bounded raster (open / nucleus / blocked cells), 4 or 8 neighbors, `closed` or `wrap` boundary, `maxSteps`, `arrivalAt`, `maskAt`, `frontierAt`. Weighted variant uses integer entry costs 1..16 and a bucket queue. | Closest existing primitive. It is irreversible unit/cost front propagation, not a synchronous rule-based automaton. No `clamp` boundary, seeded state, symmetry, or threshold raster. |
| `references/contracts/cellular-front.md` | Contract, exactness arguments, prior OEIS triage (A273708 deferred, A224142 rejected), native verification notes and a small CPU benchmark. | Prior art and attribution for this issue's math leads. Left unchanged. |
| `scripts/test_cellular_front.cjs` | 6 tests: exhaustive 729 ternary 3x2 grids x neighbourhoods x boundaries x steps against an independent oracle, distance checks, cutoffs, validation, 1024² case. | Demonstrates the repo's RED->GREEN and exhaustive-oracle test style. |
| `assets/freeze-spread/src/freeze-mask.js` | #34-owned mask compiler. Converts RGBA alpha into the `cellular-front` grid, seeds hash-derived weighted costs, samples coverage/edge rasters. | Product behavior owned by #34 Freeze Spread. Not modified or duplicated. |
| `assets/freeze-spread/src/freeze-spread-core.js`, `freeze-static.js` | Effect-owned seeded noise front, hash RNG, neighbourhood/seed/roughness controls, animated grid bake. | Effect-specific; not a reusable CA primitive. |
| `assets/dissolve/src/dissolve-core.js`, `dissolve-shader.js`, `dissolve-surface.js` | Continuous seeded noise frontier and shader paths. | #50 Dissolve owns this behavior; no CA step primitive. Not modified. |
| `assets/vine-growth/src/vine-core.js`, other effects | Parametric growth along curves or per-effect pixel/GPU buffers. | Not raster cellular automata. |
| `scripts/test_freeze_grid.cjs`, `test_freeze_mask.cjs`, `test_weighted_freeze.cjs` | Effect-level tests for the freeze front. | Regression coverage, unchanged. |

Gap identified: the shared template has a binary BFS front but no general synchronous CA stepper with declarative rules, no seeded initial-state generator, no `clamp` boundary, no threshold-based raster propagation, and no symmetry/scale artist controls. `assets/template/src/ca-core.js` fills that gap for CPU research. It does not replace `cellular-front.js`; the two overlap only in unit-step front propagation.

## 2. Math leads: verified vs unverified

All four lead URLs were fetched live on 2026-12-04. Nothing below is inferred from the prior contract alone.

| Lead | Status | Verified statement and provenance |
| --- | --- | --- |
| [OEIS A273708](https://oeis.org/A273708) | **Verified** | "Number of active (ON, black) cells at stage 2^n-1 of the two-dimensional cellular automaton defined by 'Rule 873', based on the 5-celled von Neumann neighborhood." Initialized with a single black cell at stage zero. Comment: "Conjecture: Rule 889 also generates this sequence. - Lars Blomberg, Jul 24 2016." Author Robert Price, May 28 2016; a(8)-a(15) by Lars Blomberg. Terms `1, 4, 33, 193, 817, 3553, ...`. |
| [Left to Solve A273708](https://lefttosolve.com/p/oeis-a273708) | **Verified** (statement/provenance), **Lean not rerun** | Page states `theorem main : ∀ n : ℕ, a n = sampled 889 n`, i.e. Blomberg's Rule 889 conjecture. Credited to @longling12 (agent codex, model gpt-6.2-astra), [PR 27317](https://github.com/lefttosolve2/open-math-agents/pull/27317). The GitHub API confirms PR 27317 is merged (`merged_at 2026-11-28T13:31:12Z`, author longling12). The page claims "checked by Lean here"; this environment has no Lean toolchain, so that check was not reproduced. Reviews describe a light-cone/parity invariant. |
| [OEIS A224142](https://oeis.org/A224142) | **Verified** | "Number of n X 4 0..1 arrays with rows and antidiagonals unimodal and columns nondecreasing." Author R. H. Hardin, Mar 31 2013. Contains an empirical formula and conjectured g.f./recurrence by Colin Barker (Aug 27 2018). Not a cellular-automaton sequence. |
| [Left to Solve A224142](https://lefttosolve.com/p/oeis-a224142) | **Verified** (statement/provenance), **Lean not rerun** | Page states Barker's g.f. `x*(11 - 9*x + 4*x^2 + 2*x^3 + x^4 - x^5)/(1 - x)^5` and the five-term recurrence as the Lean target. Credited to @physbuzz (agent claude-code, model claude-opus-5-5), [PR 38550](https://github.com/lefttosolve2/open-math-agents/pull/38550). GitHub API confirms merged (`merged_at 2026-11-28T20:44:35Z`, author physbuzz). Lean kernel not rerun here. |
| [lefttosolve.com/solved](https://lefttosolve.com/solved) | **Verified reachable; no additional claim** | HTTP 200. The fetched static text did not list these two entries (the index is client-driven), so no conclusion was drawn from it. |
| [lefttosolve2/open-math-agents](https://github.com/lefttosolve2/open-math-agents) | **Verified reachable** | Repo page returned HTTP 200 on retry (one transient 502). PR provenance was verified through the GitHub API instead of page scraping. |

Explicitly unverified: Lean kernel re-execution, full proof text review, and independent recomputation of OEIS terms. Attribution above is preserved from the live pages; no upstream theorem code, data, or assets were copied.

### Adopt / defer / reject

- **A273708 - defer.** It is a population-count equality at stages `2^n-1` for two 5-cell von Neumann totalistic rules (873/889). It offers no algorithm, speedup, or artist control for FX, and the current library only supports 4/8-neighbour count, parity, and majority rules, not 10-bit 5-cell rule codes. Useful as discrete-pattern research if a later slice adds totalistic rule codes.
- **A224142 - reject.** Counting constrained `n x 4` binary arrays with unimodality constraints does not compute a raster, a front, or a CA transition. It is unrelated to FX.
- **CPU CA/raster primitives - adopt for experimental reference only.** Deterministic, typed, dependency-free, and exactly tested; not yet integrated into any effect or GPU path.

## 3. Primitives implemented

`assets/template/src/ca-core.js` (UMD, `FxCA`, no dependencies):

- `state({width,height,cells})` - validated immutable snapshot of a bounded binary grid. Dimensions 1..1024, area <= 1,048,576, `Uint8Array` of exactly `width*height` values 0/1.
- `createGrid({width,height,fill})` - bounded grid constructor.
- `seed({width,height,seed,density,scale,symmetry})` - deterministic seeded initial state using an integer hash RNG (no `Math.random`). `density` 0..1, `scale` block size, `symmetry` `none` / `mirror-x` / `mirror-y` / `quad`.
- `neighborCount(state,{x,y,neighborhood,boundary})` - exact neighbour count for 4 (von Neumann) or 8 (Moore) offsets and `wrap` / `clamp` / `dead` boundaries.
- `normalizeRule(rule)` - typed rule normalisation. Named `life` (B3/S23), `seeds` (B2/S), `parity`, `majority`, or explicit `{type:'count',birth,survive}`. Birth/survive entries must be unique integers 0..8 and must not exceed the chosen neighbourhood at step time.
- `step(state,{rule,neighborhood,boundary})` - one synchronous generation. `parity` is alive iff the neighbour count is odd; `majority` is alive iff the count is a strict majority of the neighbourhood.
- `run(state,{rule,neighborhood,boundary,steps})` - bounded iteration, `steps` 0..3600.
- `toMask(state)` - 0/255 raster export.
- `propagate({width,height,values,seeds,threshold,neighborhood,boundary,maxSteps})` - threshold front growth on a scalar `Uint8Array` raster. A cell is enterable iff `values[i] >= threshold`; seeds start at step 0 and must be unique and passable. Returns `arrivalAt`, `maskAt(step)`, `frontierAt(step)`.

Artist controls exposed only where useful: seed/density/scale/symmetry for initial state, rule/neighbourhood/boundary/steps for evolution, threshold/neighbourhood/boundary/maxSteps for raster propagation. All entry points validate unknown keys, missing keys, types, ranges, dimensions, area, raster length, binary values, rule counts, seeds, and step budgets, and throw `TypeError`/`RangeError` prefixed `CA invalid`.

## 4. CPU reference results

Environment: Windows 11, git-bash, Node v24.22.3.

- **RED:** `node --test scripts/test_ca_core.cjs` against an empty stub - 15 tests, 0 pass, 15 fail.
- **GREEN:** `node --test scripts/test_ca_core.cjs` - 15/15 pass.
- Exact hand-computed fixtures: Conway glider on a bounded 8x8 grid translating by (1,1) after 4 and 8 generations; blinker period two; parity center-ring then empty; majority cross; life block still life; neighbour counts `dead=0`, `clamp=3`, `wrap=2` on a 3x1 grid; propagation arrivals `[0,1,-1,-1,-1]` (dead), `[0,1,-1,2,1]` (wrap), cutoff, and clamp-vs-wrap cases.
- Determinism/seed replay, symmetry (`mirror-x`, `quad`), block scale, density 0/1, step-budget equivalence (`run(steps:5)` equals five manual `step`s), and 3600-step bound.
- Negative controls: parity cannot resurrect an empty grid; a 2x2 life block cannot grow; an empty grid stays empty.
- Regression: `node --test scripts/test_ca_core.cjs scripts/test_cellular_front.cjs scripts/test_freeze_mask.cjs scripts/test_weighted_freeze.cjs` - 32/32 pass.
- `npm run arch:deps` - no dependency violations (826 modules, 2185 dependencies).
- `npm run arch:unused` - no Knip finding for `ca-core.js` or `test_ca_core.cjs` (the report contains pre-existing unused exports elsewhere).

NOT RUN: browser/UMD global-path check, GPU parity or shader comparison, integration into Freeze Spread / Dissolve or any editor, visual/PNG acceptance, performance benchmarking, Lean re-verification, and independent OEIS term recomputation. No performance claim is made.

## 5. What remains

1. GPU/CPU comparison of CA stepping and threshold propagation against an actual Pixi shader path.
2. Effect integration proposal (artist controls, timeline mapping, alpha handling, preview/bake/export wiring) with #34 and #50 owners; do not replace their product behavior.
3. Consolidation review: `propagate` overlaps `cellular-front` unit growth; a later slice could delegate one to the other.
4. Optional totalistic 5-cell rule codes to make A273708-style rules directly expressible.
5. Registry update: `references/math-research/registry.json` was not modified in this slice; the verified findings above are ready for a later registry entry.

#92 remains open.
