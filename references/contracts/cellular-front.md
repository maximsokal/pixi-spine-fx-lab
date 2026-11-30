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
