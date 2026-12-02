# Deterministic cellular growth front — experimental CPU primitive

Scope: [#92](https://github.com/maximsokal/pixi-spine-fx-lab/issues/92), candidate for [#34 Freeze Spread](https://github.com/maximsokal/pixi-spine-fx-lab/issues/34). Not a completed effect, runtime adapter, shader, or adoption of an unverified OEIS result.

## API and semantics

`assets/template/src/cellular-front.js` exports `FxCellularFront.compile({width,height,cells,neighborhood,boundary,maxSteps})` in the browser or CommonJS. No external dependency. Dimensions are integer 1–1024, steps integer 0–3600, row-major Uint8Array has exactly width × height entries. Cell 0 is open, 1 is an initial nucleus, 2 is permanently blocked. The caller supplies nuclei; this module does not create random nuclei or own the animation clock. Neighborhood 4 is orthogonal; 8 includes diagonals (diagonal corner passage is allowed, even between two blocked orthogonal neighbors). Boundary closed rejects out-of-grid neighbors; wrap uses periodic coordinates. These are spatial, not temporal loop conditions.

The returned immutable plan supports arrivalAt(x,y), maskAt(step) and frontierAt(step). Arrival is the earliest integer step, or -1 for blocked, unreachable, or beyond maxSteps. Mask is a fresh 0/255 coverage raster; frontier is 255 only where arrival equals the requested step, including nuclei at step zero. Returned raster mutations and changes to input after compilation cannot change later results. No implicit resampling, alpha conversion, color assignment, noise, or particle generation. Steps are not automatically frames; a future effect maps its authored 60 FPS timeline and coverage curve to steps explicitly.

## Exactness argument

Define a graph of nonblocked cells with unit-weight edges determined by neighborhood and boundary. Initialize every nucleus at distance zero. Synchronous irreversible growth marks a cell at step k+1 iff it is already marked or is adjacent to a cell marked at step k. Induction on k gives marked cells exactly those with shortest path distance <= k from any nucleus. Multi-source FIFO breadth-first search visits cells in nondecreasing distance and assigns the first arrival once, so the compiled mask equals synchronous growth at every permitted step. This argument does not imply equivalence of arbitrary cellular automata, reversible rules, weighted edges, stochastic time-dependent rules, Euclidean distance, or continuous crystal growth.

Compilation O(width × height) time and space for fixed maximum neighborhood; three typed array allocations use 9 bytes/cell (input snapshot, arrival field, queue), at most 9 MiB in these arrays, excluding caller data and JS overhead. Each returned mask uses one additional byte/cell and O(width × height) scan time. No unbounded per-step history. No CPU/GPU speedup claim versus the actual effect renderer.

## Integration decision

Adopt for experimental exact reference only. Freeze Spread can evaluate a static silhouette or explicit obstacle mask. Eight-neighbor growth can cut corners; a future silhouette contract must select topology and corner policy deliberately. Existing Dissolve uses a continuous seeded noise frontier, shared spacing, alpha-aware debris placement and shader paths; do not replace it with this grid algorithm. Dynamic Spine silhouettes, artist controls, seeded nucleus generation, soft antialiasing, premultiplied-alpha handling, actual preview and PNG/ZIP wiring, GPU comparisons, performance baselines, and the formal OEIS leads remain outside this slice.

## Evidence

`node --test scripts/test_cellular_front.cjs`. All 729 ternary 3×2 grids × 4 topology combinations × 7 sample steps (20,412 masks) compared byte-for-byte with an independently implemented synchronous oracle. Independent Manhattan/Chebyshev distance checks, blocked and wrap boundary cases, zero-step and cutoff, snapshot isolation, validation and a 1024² worst-size grid are also tested. This is CPU-only numerical acceptance; browser/backend/visual acceptance NOT RUN.


## Weighted destination-cost propagation

`FxCellularFront.compileWeighted({width,height,cells,costs,neighborhood,boundary,maxSteps})` adds an explicit Uint8Array of integer entry costs 1..16, including valid costs on blocked cells. Nuclei all start at zero. Each edge entering a nonblocked cell v costs costs[v], independent of predecessor. Output interface, cutoff, mask and frontier semantics are identical to compile, but a step is now a discrete cost tick, not a unit geometric distance. The original FIFO implementation is unchanged.

Proof: when the earliest already reached neighbor u of v is processed in nondecreasing arrival order, every subsequent neighbor has arrival >= arrival[u]. All incoming edges have the identical positive cost costs[v]. Thus the first arrival assignment minimizes arrival[u]+costs[v]; a decrease-key is unnecessary. Inductively, any shorter undiscovered path would need a strictly earlier predecessor and contradict bucket processing order. All nuclei are initialized before processing, and blocked cells are never enqueued. This special-case argument does not apply to general edge-dependent or changing costs, delayed nuclei or reversible automata. Bucket heads and indexed links store each discovered cell at most once. Time O(N+maxSteps) for bounded-degree neighborhoods; compilation typed arrays 10N + 4(maxSteps+1) bytes, excluding caller arrays, output raster and JS overhead. No per-step history.

## Research lead triage (2026-11-30)

- [A273708](https://lefttosolve.com/p/oeis-a273708), [merged proof PR 27317](https://github.com/lefttosolve2/open-math-agents/pull/27317): catalog reports Lean-checked equality of sampled population counts for rules 873 and 889 at stages 2^n-1, with a parity/light-cone argument for the stated initialization and background. Decision: defer as possible discrete pattern research, not a general rule-equivalence theorem or proof for the monotone silhouette propagation above. The catalog describes the theorem and merged PR; Lean kernel was not rerun here.
- [A224142](https://lefttosolve.com/p/oeis-a224142), [merged proof PR 38550](https://github.com/lefttosolve2/open-math-agents/pull/38550): catalog reports a generating function and recurrence for binary n-by-4 arrays with unimodal rows/antidiagonals and nondecreasing columns. Decision: reject for this effect; counting that constrained family does not compute a silhouette arrival field or show a runtime speedup.
- Direct OEIS pages returned HTTP 403 and upstream license lookup returned 429. No upstream theorem code, data or assets copied; the weighted solver and proof above are independent. No independent formal-proof/license certification inferred from the catalog.

## Native verification

Node 22.16.0, isolated chat VM, native terminal test `node --test scripts/test_cellular_front.cjs scripts/test_freeze_mask.cjs scripts/test_weighted_freeze.cjs`: 17/17 pass. New suite RED 0/5 against exact baseline, GREEN 5/5. Exhaustive 729 ternary grids x 2 cost maps x 4 topology combinations = 5,832 configurations checked against independent repeated shortest-path relaxation; six arrival comparisons and five mask/frontier pairs each. Old 20,412 unit-growth mask comparisons remain passing. 1024² maximum unit-weight grid, alternate cheap detour, cutoff, snapshot isolation and invalid cost cases. Source/test Git blobs verified against native files. Syntax checks pass.

Illustrative CPU benchmark (512², 8 neighbors, center nucleus, 300-tick cap, 3 warm-ups and median of 5 measured runs): FIFO 23.51 ms, weighted all-unit cost 56.20 ms, weighted repeating costs 1..4 48.01 ms including construction of its cost array. Different reachable regions, not an equivalent-speed comparison for varying costs. Preserve FIFO for zero roughness. GPU parity, physical performance, actual effect editor and full architecture suite NOT RUN. #92 remains open.
