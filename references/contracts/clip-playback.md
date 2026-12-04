# FX-SHEET-ASSET-01 slice C — reusable clip metadata and shared-clock playback (v1 candidate)

Scope: asset-local clip metadata for [#72](https://github.com/maximsokal/pixi-spine-fx-lab/issues/72), implemented as a standalone shared CPU module. It does not modify existing effects, editors, exporters or the slice A sheet intake, and has no GUI integration in this slice. Clips describe sheet frames to swap; they are not Spine skeletal animation and not procedural FX.

## API

`assets/template/src/clip-core.js` exposes CommonJS and browser global `FxClip`:

```js
const clip = FxClip.defineClip({id, frames, fps, loop, sourceFrameCount?, action?, direction?, tags?, events?});
const s    = FxClip.sampleClip(clip, tSeconds);                       // {mode:'discrete', frame, index, step, phase, iteration, ...}
const x    = FxClip.sampleClip(clip, tSeconds, {interpolate:true});    // {mode:'interpolate', frameA, frameB, alpha, ...}
const evs  = FxClip.eventsBetween(clip, fromSeconds, toSeconds);      // ordered {step, time, index, frame, name}
const p    = FxClip.createClipPlayer(clip, {time, direction, playing}); // seek/play/pause/advance/sample/state
const kind = FxClip.describeSourceKind('sheet-clip');                  // {kind, label, animatedBy, clock}
```

`LIMITS` bounds clip frames (3600), FPS (120), tags (16), events (256), event-range steps (100000) and sample seconds (1e6), matching the slice A sheet family.

## Rules

- `defineClip` accepts exactly `id, frames, fps, loop, sourceFrameCount?, action?, direction?, tags?, events?`. `frames` entries are either frame indexes or inclusive `{start,end}` ranges; ranges are expanded, then duplicate and out-of-range indexes are rejected. `sourceFrameCount` is the optional source sheet frame count used for the upper bound (default `LIMITS.frames`). `fps` is an integer 1–120, `loop` is boolean, `direction` is `forward|reverse|pingpong` (default `forward`), `action` is an optional action name, `tags` are unique IDs and events are `{frame,name}` bindings on clip-sequence positions.
- Events are validated against `0..frameCount-1`, duplicate `(frame,name)` pairs are rejected, and the stored list is sorted by frame then name. The returned clip is frozen and versioned: `{schemaVersion:1, sourceKind:'sheet-clip', id, frames, frameCount, fps, frameDuration, duration, loop, action, direction, tags, events}`.
- Clock mapping is `framePosition = canonical(t * fps)` where values within `1e-9` frame of an integer are snapped to it (removes `N/fps*fps` floating error without swallowing real fractions), then `index = indexAt(floor(framePosition))`. Nothing reads wall time or encoder time; the caller supplies authored seconds.
- Exact end: for `loop:true`, `t = duration` maps to the loop start (`floor(N) % N = 0`; reverse starts at the last frame). For `loop:false`, `t` is clamped to the last forward step, so `t = duration` and later times show the final frame. A bake endpoint at `N/fps` is therefore exclusive in effect for loops and inclusive for one-shots.
- Phase math: forward `i = k % N`; reverse `i = N-1-(k % N)` (t=0 shows the last frame, mirroring forward); pingpong uses period `2N-2` with `i = k<N ? k : 2N-2-k` (no duplicated endpoints). Without loop, pingpong is a single forward pass because its return leg lies beyond the authored duration. `N=1` always yields frame 0 of the sequence.
- Optional controlled interpolation (`{interpolate:true}`) returns `{frameA, frameB, alpha}` with `frameA = indexAt(step)`, `frameB = indexAt(step+1)` and `alpha = fract(phase)`; the default is a discrete frame swap with no crossfade. Interpolation follows the selected direction, wrapping at the loop seam.
- `eventsBetween(clip, from, to)` fires events whose sequence index is entered in the half-open interval `(from, to]`, in step order (so reverse fires them backwards and a loop seam does not re-fire frame 0 within the first pass). It is bounded by `LIMITS.eventSteps`.
- `createClipPlayer` models preview scrub as caller state: `pause()` freezes the stored seconds, `play()` resumes from them, `advance(delta)` consumes a caller-supplied delta and does nothing while paused. There is no wall clock, GIF-encoder timing or hidden accumulation.
- Provenance: every clip carries `sourceKind:'sheet-clip'`; `describeSourceKind` distinguishes `sheet-clip` (frame-swap on the shared FX clock) from `spine-skeletal` (skeleton clock) and `procedural-fx` (procedural). Clips carry no bone, slot, anchor or attachment transform: an imported sheet placed on a named Spine bone/slot must reuse the existing attachment anchor transforms from the caller, never invent anchors or silently modify the skeleton.

## Verification

`node --test scripts/test_clip_core.cjs` covers 13 cases: index/range resolution, duplicate and out-of-range rejection, strict typed metadata and anchor/skeleton override rejection, event ordering, exact boundaries (`t=0`, `1/fps`, `duration-ε`, `duration`), loop wrap and iteration, reverse, pingpong (including `N=1` and non-loop), interpolation alpha, event firing across wraps, step-size determinism and provenance/player pause-resume semantics. `npm run arch:deps` reports no dependency violations.

Remaining #72 acceptance: GUI preview scrub integration, real artist sheets, texture/GPU integration, export parity and browser verification. No claim of completion for those items.
