# Cellular automata and raster propagation evaluation (slice 1)

Scope: [#92](https://github.com/maximsokal/pixi-spine-fx-lab/issues/92) `[Research][FX-MATH-CELLULAR-01]`. This is a research slice with a CPU reference and a development-only WebGL2 comparison harness, not an effect integration, product shader path, or adoption of an unverified theorem. Existing effects and blueprints were not modified.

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

NOT RUN: integration into Freeze Spread / Dissolve or any editor, visual/PNG acceptance, Lean re-verification, and independent OEIS term recomputation. The browser UMD global path is exercised by the GPU harness page (section 6.5), and performance plus GPU parity are measured in 6.2 and 6.5. No product performance claim is made.

## 5. What remains

1. GPU/CPU comparison of threshold propagation against an actual Pixi shader path. CA stepping is measured against a development-only WebGL2 harness (6.5); the Pixi filter path and `propagate` on GPU remain open.
2. Effect integration proposal (artist controls, timeline mapping, alpha handling, preview/bake/export wiring) with #34 and #50 owners; do not replace their product behavior.
3. Consolidation review: `propagate` overlaps `cellular-front` unit growth; a later slice could delegate one to the other.
4. Optional totalistic 5-cell rule codes to make A273708-style rules directly expressible.
5. Registry update: `references/math-research/registry.json` was not modified in this slice; the verified findings above are ready for a later registry entry.

## 6. Performance and memory baseline (slice 2)

Scope: CPU measurement of `FxCA` versus the existing `cellular-front` BFS (6.1-6.3), then a GPU comparison through a development-only WebGL2 harness (6.5). This supersedes the "performance benchmarking" NOT RUN item recorded in section 4. Existing effects, editors and blueprints were not modified.

### 6.1 Method

`node --expose-gc scripts/bench_ca_core.cjs` (add `--json` for the machine-readable report; the script is Node stdlib only and requires nothing from the repo but the two modules):

- Deterministic seed `0x12345678`, seeded density 0.3, `life` B3/S23, Moore neighbourhood, `wrap` boundary.
- Sizes 64x64, 128x128, 256x256; 50 steps per `run()`; 1 warmup run; each sample is a batch calibrated to last at least 20 ms; median of 5 samples with min/max reported; timing via `process.hrtime.bigint()`.
- `ca-life-run`: one `run()` of 50 steps, divided by 50 -> ms per step. `front-bfs-full`: one `compile()` with a single centre nucleus and `maxSteps = ceil(size/2)`, which visits every cell exactly once. One full-grid BFS visit probes exactly cells x 8 neighbours, the same neighbour-probe count as one FxCA step over the whole grid, so the two are compared per sweep. They remain different algorithms: the BFS is one irreversible monotone sweep, FxCA is N synchronous generations. The comparison is per equivalent sweep and is never summed across different amounts of work.
- `ca-mask` / `front-mask`: full-grid raster export (`toMask` / `maskAt`), ms per frame.
- Heap: `heapUsed` before/after one isolated run, with `global.gc()` before it and the measured result kept reachable. This is a post-run delta, not a sampled peak: it includes garbage produced by the run that has not been collected, so it is an upper-bound-ish reading, not an exact peak. Without `--expose-gc` the harness labels the row `approx-no-gc` instead of pretending to be exact.
- Environment: Windows 11, git-bash, Node v24.22.3, AMD Ryzen 5 8400F 6-Core Processor (12 threads), 32377 MiB total memory per `os.totalmem()`.

### 6.2 Measured results

One run on the machine above. `units/s` is derived from the median; spread is `(max-min)/median`.

| Size | Case | Unit | Median | Min | Max | Spread | Units/s | Heap delta |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 64x64 | ca-life-run | step | 1.118 ms | 1.006 ms | 1.199 ms | 17.3% | 894.4 | 992.4 KiB |
| 64x64 | front-bfs-full | sweep | 0.420 ms | 0.404 ms | 0.428 ms | 5.8% | 2380.9 | 490.4 KiB |
| 64x64 | ca-mask | frame | 0.010 ms | 0.009 ms | 0.011 ms | 19.9% | 98582.9 | 4.2 KiB |
| 64x64 | front-mask | frame | 0.009 ms | 0.008 ms | 0.010 ms | 18.1% | 113134.2 | 3.8 KiB |
| 128x128 | ca-life-run | step | 4.026 ms | 3.575 ms | 4.261 ms | 17.1% | 248.4 | 1.11 MiB |
| 128x128 | front-bfs-full | sweep | 1.640 ms | 1.609 ms | 1.852 ms | 14.8% | 609.8 | 1.12 MiB |
| 128x128 | ca-mask | frame | 0.039 ms | 0.038 ms | 0.042 ms | 9.8% | 25440.2 | 1.3 KiB |
| 128x128 | front-mask | frame | 0.047 ms | 0.042 ms | 0.061 ms | 40.0% | 21139.6 | 456 B |
| 256x256 | ca-life-run | step | 13.951 ms | 13.889 ms | 14.663 ms | 5.5% | 71.7 | 3.97 MiB |
| 256x256 | front-bfs-full | sweep | 6.181 ms | 6.065 ms | 6.604 ms | 8.7% | 161.8 | 1007.2 KiB |
| 256x256 | ca-mask | frame | 0.165 ms | 0.158 ms | 0.166 ms | 5.4% | 6047.4 | 912 B |
| 256x256 | front-mask | frame | 0.118 ms | 0.113 ms | 0.135 ms | 18.5% | 8490.8 | 456 B |

### 6.3 Reading the numbers

- **FxCA is slower per equivalent sweep, and that is reported as measured.** Median ratios ca-life-run / front-bfs-full: 2.66x at 64x64, 2.45x at 128x128, 2.26x at 256x256. Both scale roughly linearly with cell count (4x cells -> 3.5-3.9x time).
- Code-visible reason (not a separate profile): every `run()` step re-validates and copies the grid (`state()`), re-normalises the rule and allocates a fresh `Uint8Array`, while the BFS validates once at compile and writes into preallocated arrival/queue arrays. The BFS also does one monotone pass; the CA does a full neighbour sweep per generation.
- Mask export is comparable within noise; there is no consistent winner (the 128x128 front-mask row has 40% spread).
- Heap deltas are larger for the CA run (992 KiB / 1.11 MiB / 3.97 MiB) than for one BFS compile, consistent with one new grid allocation per step; the BFS uses fixed typed arrays (about 9 bytes/cell plus JS overhead).
- These are observations from one machine and one process, not a performance guarantee, and say nothing about GPU, browser or mobile behavior.

### 6.4 CPU vs GPU comparison: harness plan

This plan was written before the harness existed and is executed in 6.5. At the time the repository had no CA shader, CA editor or GPU harness, so nothing was run and no backend result was reported. What a real comparison needs:

1. **Shader path**: a GPU implementation of the CA step (ping-pong textures, rule encoded in a lookup or branch, boundary mode via sampler wrap or manual clamp), as a Pixi filter (WebGL) or a WebGPU compute pass. No Pixi filter or WebGPU compute pass exists; 6.5 implements the plain WebGL2 fragment-shader version.
2. **Editor / driver**: something that runs the shader with the same seeded grid, rule, steps and boundary as the CPU reference. The repo's editors are per-effect; there is no CA editor.
3. **Browser harness**: a Playwright-style driver with backend selection, like `scripts/test_freeze_spread_browser.py` already does for the Freeze Spread editor (WebGL1/WebGL2/WebGPU, with GPU canvas readback). That harness cannot be reused as-is because there is no CA editor page to drive.
4. **Parity gate first**: exact bit equality between CPU and GPU output after N steps across several seeds, sizes, rules and boundaries. Timing is only meaningful after parity passes; otherwise the comparison measures different work.
5. **GPU timing**: `EXT_disjoint_timer_query_webgl2` for WebGL2 or timestamp queries for WebGPU, warmup dispatches, median of many dispatches, and upload/readback cost reported separately from kernel time. Small grids will be dispatch-bound; any speedup claim needs the measured crossover, not an assumption.

Until 1-5 exist, no CPU/GPU speedup claim is made. 6.5 now covers 1, 3, 4 and 5 for WebGL2 stepping; the editor-driven Pixi path remains open.

### 6.5 GPU comparison (slice 3): measured

Scope: a real WebGL2 fragment-shader CA in real Chrome on the machine's GPU, with a strict CPU parity gate before any timing. The harness is development-only (`scripts/fixtures/ca-gpu/harness.html` driven by `scripts/bench_ca_gpu.py`); it is not a product shader, Pixi filter, editor integration or release artifact.

**Harness.** One full-screen draw per generation into ping-pong R8 framebuffers (two textures, two FBOs), GLSL ES 3.00 fragment shader implementing the same `life` B3/S23 Moore `wrap` rule as `ca-core.js`: `texelFetch` with integer modulo wrapping, binary state as u8 (255 alive / 0 dead, threshold 0.5), neighbour count as an exact small-integer sum. The initial grid is `FxCA.seed` from the same `ca-core.js` loaded in the page; the CPU reference is `FxCA.run` in the same page. Final state is read back with `gl.readPixels` (RGBA/UNSIGNED_BYTE from the R8 attachment) and thresholded back to 0/1.

**Parity gate.** Sizes 64/128/256 x seeds `0x12345678`, `0x0BADF00D`, `0x5EED5EED`, density 0.3, 50 steps. Every final grid must equal the CPU grid byte-for-byte, and a 0-step upload/readback round trip must equal the seeded start grid (this catches coordinate/flip/encoding mistakes). Timing runs only when every case passes; a failure reports FAIL and exits non-zero without timing. The Python runner decodes both grids and compares them itself; it also recomputes the FNV-1a checksums and requires them to match the JS-reported ones, so a damaged transfer cannot pass silently.

| Size | Seed | Steps | Grid mismatches | Round-trip mismatches | FNV-1a (CPU = GPU) |
| --- | --- | --- | --- | --- | --- |
| 64x64 | 0x12345678 | 50 | 0 | 0 | 45a0b5d4 |
| 64x64 | 0x0BADF00D | 50 | 0 | 0 | 7be41774 |
| 64x64 | 0x5EED5EED | 50 | 0 | 0 | 3aa6dd01 |
| 128x128 | 0x12345678 | 50 | 0 | 0 | 70ecf96f |
| 128x128 | 0x0BADF00D | 50 | 0 | 0 | db980b49 |
| 128x128 | 0x5EED5EED | 50 | 0 | 0 | cf0dfa8b |
| 256x256 | 0x12345678 | 50 | 0 | 0 | 98c0e642 |
| 256x256 | 0x0BADF00D | 50 | 0 | 0 | 7a783f2a |
| 256x256 | 0x5EED5EED | 50 | 0 | 0 | d1094802 |

**u8 semantics.** The CA state is binary, so u8 is an exact representation: eight 0/1 neighbours summed as small integers, then integer rule comparisons. Float colour buffers were not needed; `EXT_color_buffer_float` was available and is recorded as true but unused, so no float-precision caveat applies. If WebGL2 is unavailable the runner reports NOT RUN with the reason - parity is never faked.

**Environment.** Windows 11, git-bash; Chrome 158.0.8127.108 via Playwright (headless, `executable_path` from `BROWSER_EXECUTABLE` or the default Chrome install); ANGLE Direct3D11 on NVIDIA GeForce RTX 5060; WebGL 2.0 (OpenGL ES 3.0 Chromium), GLSL ES 3.00; `EXT_disjoint_timer_query_webgl2` available (used for timing); Node v24.22.3 for the CPU tests; CPU reference machine AMD Ryzen 5 8400F (6.1).

**Timing method.** Per size, seed `0x12345678`, 50 dispatches per batch, 2 warmup batches, 5 timed samples with `EXT_disjoint_timer_query_webgl2`; median/min/max and spread `(max-min)/median`. Readback and upload are timed separately and excluded from the per-step GPU number. After the timing loop the harness re-uploads the start state, runs exactly 50 steps and re-checks parity, so the timed work is verified to be the same work.

| Size | GPU median | Min | Max | Spread | CPU in-page | CPU recorded (Node, 6.2) | Readback |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 64x64 | 2.756 us/step | 2.113 us | 2.972 us | 31.2% | 0.810 ms/step | 1.118 ms/step | 0.600 ms |
| 128x128 | 2.943 us/step | 2.285 us | 3.053 us | 26.1% | 3.236 ms/step | 4.026 ms/step | 0.900 ms |
| 256x256 | 4.533 us/step | 4.516 us | 4.730 us | 4.7% | 12.606 ms/step | 13.951 ms/step | 2.300 ms |

A second independent run gave medians 2.834 / 2.798 / 5.025 us per step (spread 35.2% / 32.2% / 14.2%), i.e. the same order and roughly the same values; the 256 row moved by about 11%.

**Reading the numbers.**

- Kernel only, the GPU median is 294x-2781x faster than `FxCA.run` in the same page (406x-3078x against the recorded Node medians). The speedup grows with size because the CPU cost grows with cells while the GPU stays dispatch-bound: 16x the cells only costs 1.64x the GPU time.
- That headline is not the whole frame. A single 256x256 readback (2.3 ms) costs more than 500 GPU generations. Amortising one readback per 50-step batch: 0.0148 / 0.0209 / 0.0505 ms per step, i.e. 55x / 155x / 250x versus the in-page CPU (76x / 192x / 276x versus recorded Node). Reading back every step would erase the speedup at 64x64 entirely.
- Spread is 26-35% at 64/128 because a ~2-3 us sample is close to timer resolution and driver noise; 256x256 is steadier. These are single-process samples on one machine, not a performance guarantee.
- Not measured, and not claimed: end-to-end effect cost (upload, blending, Pixi overhead), WebGPU compute, mobile or other GPUs, and the `propagate` threshold primitive on GPU. The harness covers the `life`/Moore/`wrap` stepping comparison only.
- Regression: `python scripts/test_bench_ca_gpu.py` - 3 tests OK (grid comparator and checksum unit tests plus a 64/128 parity browser test). It asserts parity only, never absolute timing, and skips (with a reason) when Playwright or Chrome is unavailable.

#92 remains open.
