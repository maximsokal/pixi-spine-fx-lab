# Procedural motion principles: upstream audit, existing-code map and slice plan

**Status:** reviewed plan for issue #91. The M06–M12 slices (core primitives, curve
conversion, choreography, motion lab, Spine reduction, accessibility and breathing migrations)
are implemented on main; MOTION-M13 adds the research follow-up for style profiles and game FX
motion presets (see §8). Editor integration beyond the Motion Lab remains future work.

**Scope boundary:** this document and the accompanying code do not modify any existing effect,
blueprint, `references/fx` contract, renderer, PNG bake or developer export. The only runtime
file touched is the shared template core `assets/template/src/motion-core.js`, extended
additively (API version stays `1`).

## 1. Upstream audit

### 1.1 Source and pin

| Field | Value |
|---|---|
| Repository | `https://github.com/dylantarre/animation-principles` |
| Docs index | `https://github.com/dylantarre/animation-principles/blob/main/docs/index.md` |
| Skill files | `skills/**/SKILL.md` (12 category directories) |
| Pinned commit | `83597134ba8ff59838270f94d7ac7282ffa3b54d` |
| Commit date | 2025-12-30 15:25:04 -0800 |
| Commit subject | Enhance README clarity on animation skills |
| License | MIT, Copyright (c) 2024 Dylan Tarre |
| Skills inventoried | 144 (`find skills -name SKILL.md \| wc -l`) |
| Categories | 12 |

Fetched with `git clone --depth 1` into a scratch directory (network available in this
sub-session), then pinned with `git rev-parse HEAD`. The docs index mirrors the same twelve
category directories; no separate skill count exists in `docs/`.

### 1.2 License and provenance rules

The upstream project is MIT-licensed. This repository already references the same pin in
`references/contracts/motion-choreography.md`. For anything adapted from it:

- Keep the upstream MIT copyright notice and pin in this document and in the contract that
  describes the adapted module.
- Adapt **principles and vocabulary only**. No upstream prose, code, assets, examples or fixed
  timing prescriptions are copied into runtime files. The numerical implementation here is
  original and independently derived (closed-form damped oscillator, normalized elastic ease,
  smoothstep cues, FNV-1a keyed hash).
- A `reject` decision is not a license statement; it means the skill has no bearing on the
  particle/procedural FX math in this slice.

### 1.3 Relevance decisions

Decision vocabulary:

- **adopt** — the principle is directly implemented (or already existed) as a numerical primitive.
- **adapt** — the idea informs parameter naming, bounds or behavior, with a modified numerical interpretation.
- **defer** — relevant to a later editor/UI/accessibility slice, not to this math core.
- **reject** — no application to particle/procedural FX runtime in this repository.

Summary: **7 adopt, 21 adapt, 15 defer, 101 reject** out of 144. The high reject count is
expected: most upstream skills are UI/UX, persona, industry or teaching material, while this
slice is a pure numerical motion core for Pixi/Spine particle effects.

| Decision | Count |
|---|---|
| adopt | 7 |
| adapt | 21 |
| defer | 15 |
| reject | 101 |

### 01-by-domain

| Skill | Decision | Rationale |
|---|---|---|
| `3d-spatial` | reject | Domain guidance for web/product animation, not a numerical motion primitive. |
| `accessible-motion` | defer | Reduced-motion policy belongs to the editor UI slice, not the math core. |
| `brand-marketing` | reject | Domain guidance for web/product animation, not a numerical motion primitive. |
| `data-visualization` | reject | Domain guidance for web/product animation, not a numerical motion primitive. |
| `game-development` | adapt | Particle/game-feel language matches the FX Lab domain. |
| `micro-interactions` | reject | Domain guidance for web/product animation, not a numerical motion primitive. |
| `mobile-touch` | reject | Domain guidance for web/product animation, not a numerical motion primitive. |
| `page-transitions` | reject | Domain guidance for web/product animation, not a numerical motion primitive. |
| `presentations` | reject | Domain guidance for web/product animation, not a numerical motion primitive. |
| `universal-fallback` | defer | General reference if a domain question appears. |
| `video-motion-graphics` | reject | Domain guidance for web/product animation, not a numerical motion primitive. |
| `web-motion-design` | defer | Editor UI motion only, not particle math. |

### 02-by-thinking-style

| Skill | Decision | Rationale |
|---|---|---|
| `anticipation-payoff` | adopt | Implemented as M.anticipation smoothstep dip and release. |
| `attention-direction` | reject | Concept-level framing; only some styles map to numeric motion. |
| `character-appeal` | reject | Concept-level framing; only some styles map to numeric motion. |
| `emotional-narrative` | reject | Concept-level framing; only some styles map to numeric motion. |
| `exaggerated-clarity` | adapt | Elastic overshoot bounds artistic exaggeration. |
| `naturalistic-motion` | adapt | Breathing/pulsation primitive. |
| `physics-intuition` | adapt | Spring stiffness/damping and ballistic bounce already encode weight. |
| `problem-diagnosis` | adapt | Deterministic samplers make "feels wrong" reproducible and inspectable. |
| `rhythm-pacing` | adapt | Cascade lag and breathing period. |
| `spatial-thinking` | reject | Concept-level framing; only some styles map to numeric motion. |
| `timing-mastery` | adapt | Settling duration and explicit durations. |
| `universal-mindset` | reject | Concept-level framing; only some styles map to numeric motion. |

### 03-by-role-persona

| Skill | Decision | Rationale |
|---|---|---|
| `accessibility-advocate` | reject | Workflow/persona guidance, not a runtime primitive. |
| `animator-traditional` | reject | Workflow/persona guidance, not a runtime primitive. |
| `brand-strategist` | reject | Workflow/persona guidance, not a runtime primitive. |
| `creative-director` | reject | Workflow/persona guidance, not a runtime primitive. |
| `educator-teacher` | reject | Workflow/persona guidance, not a runtime primitive. |
| `filmmaker` | reject | Workflow/persona guidance, not a runtime primitive. |
| `frontend-developer` | reject | Workflow/persona guidance, not a runtime primitive. |
| `game-designer` | reject | Workflow/persona guidance, not a runtime primitive. |
| `motion-designer` | defer | Style-profile vocabulary for a later editor slice. |
| `product-manager` | reject | Workflow/persona guidance, not a runtime primitive. |
| `universal-practitioner` | reject | Workflow/persona guidance, not a runtime primitive. |
| `ux-researcher` | reject | Workflow/persona guidance, not a runtime primitive. |

### 04-by-skill-level

| Skill | Decision | Rationale |
|---|---|---|
| `absolute-beginner` | reject | Teaching depth, not a runtime primitive. |
| `advanced` | reject | Teaching depth, not a runtime primitive. |
| `deep-dive` | reject | Teaching depth, not a runtime primitive. |
| `expert` | reject | Teaching depth, not a runtime primitive. |
| `intermediate` | reject | Teaching depth, not a runtime primitive. |
| `master` | reject | Teaching depth, not a runtime primitive. |
| `novice` | reject | Teaching depth, not a runtime primitive. |
| `quick-start` | reject | Teaching depth, not a runtime primitive. |
| `refresher` | reject | Teaching depth, not a runtime primitive. |
| `teaching-others` | reject | Teaching depth, not a runtime primitive. |
| `troubleshooting` | reject | Teaching depth, not a runtime primitive. |
| `universal-reference` | reject | Teaching depth, not a runtime primitive. |

### 05-by-animation-type

| Skill | Decision | Rationale |
|---|---|---|
| `attention-grabbers` | defer | Effect-editor attention cues, not motion math. |
| `continuous-loops` | adopt | loopPhase canonical seam normalization. |
| `entrance-animations` | defer | Entrance/exit presets are an editor concern. |
| `exit-animations` | defer | Entrance/exit presets are an editor concern. |
| `feedback-indicators` | reject | UI pattern catalogue; particle FX timing is separately defined. |
| `gesture-responses` | reject | UI pattern catalogue; particle FX timing is separately defined. |
| `hover-interactions` | reject | UI pattern catalogue; particle FX timing is separately defined. |
| `loading-states` | reject | UI pattern catalogue; particle FX timing is separately defined. |
| `scroll-animations` | reject | UI pattern catalogue; particle FX timing is separately defined. |
| `state-changes` | reject | UI pattern catalogue; particle FX timing is separately defined. |
| `transition-sequences` | adapt | Cascade phase delay orchestrates multi-element sequences. |
| `universal-patterns` | adapt | Easing/timing vocabulary maps onto existing FxCurves. |

### 06-by-emotional-outcome

| Skill | Decision | Rationale |
|---|---|---|
| `calm-relaxation` | defer | Breathing style profile for a later slice. |
| `comfort-safety` | reject | Art-direction vocabulary; effect profiles already live in motion-choreography. |
| `elegance-sophistication` | reject | Art-direction vocabulary; effect profiles already live in motion-choreography. |
| `excitement-energy` | defer | Elastic overshoot profile for a later slice. |
| `friendliness-approachability` | reject | Art-direction vocabulary; effect profiles already live in motion-choreography. |
| `joy-delight` | reject | Art-direction vocabulary; effect profiles already live in motion-choreography. |
| `playfulness-fun` | reject | Art-direction vocabulary; effect profiles already live in motion-choreography. |
| `power-confidence` | reject | Art-direction vocabulary; effect profiles already live in motion-choreography. |
| `professionalism-credibility` | reject | Art-direction vocabulary; effect profiles already live in motion-choreography. |
| `trust-reliability` | reject | Art-direction vocabulary; effect profiles already live in motion-choreography. |
| `universal-emotion` | reject | Art-direction vocabulary; effect profiles already live in motion-choreography. |
| `urgency-action` | reject | Art-direction vocabulary; effect profiles already live in motion-choreography. |

### 07-by-ui-element

| Skill | Decision | Rationale |
|---|---|---|
| `accordions-dropdowns` | reject | DOM/UI element choreography; the FX Lab has no DOM interaction layer. |
| `buttons-ctas` | reject | DOM/UI element choreography; the FX Lab has no DOM interaction layer. |
| `cards-containers` | reject | DOM/UI element choreography; the FX Lab has no DOM interaction layer. |
| `carousels-sliders` | reject | DOM/UI element choreography; the FX Lab has no DOM interaction layer. |
| `forms-inputs` | reject | DOM/UI element choreography; the FX Lab has no DOM interaction layer. |
| `icons-badges` | reject | DOM/UI element choreography; the FX Lab has no DOM interaction layer. |
| `lists-grids` | reject | DOM/UI element choreography; the FX Lab has no DOM interaction layer. |
| `loaders-spinners` | reject | DOM/UI element choreography; the FX Lab has no DOM interaction layer. |
| `modals-dialogs` | reject | DOM/UI element choreography; the FX Lab has no DOM interaction layer. |
| `navigation-menus` | reject | DOM/UI element choreography; the FX Lab has no DOM interaction layer. |
| `notifications-toasts` | reject | DOM/UI element choreography; the FX Lab has no DOM interaction layer. |
| `universal-elements` | reject | DOM/UI element choreography; the FX Lab has no DOM interaction layer. |

### 08-by-industry

| Skill | Decision | Rationale |
|---|---|---|
| `e-commerce-retail` | reject | Industry styling guidance, not a numerical primitive. |
| `education-learning` | reject | Industry styling guidance, not a numerical primitive. |
| `enterprise-b2b` | reject | Industry styling guidance, not a numerical primitive. |
| `fintech-banking` | reject | Industry styling guidance, not a numerical primitive. |
| `fitness-wellness` | reject | Industry styling guidance, not a numerical primitive. |
| `gaming-entertainment` | reject | Industry styling guidance, not a numerical primitive. |
| `healthcare-medical` | reject | Industry styling guidance, not a numerical primitive. |
| `media-publishing` | reject | Industry styling guidance, not a numerical primitive. |
| `saas-productivity` | reject | Industry styling guidance, not a numerical primitive. |
| `social-media` | reject | Industry styling guidance, not a numerical primitive. |
| `travel-hospitality` | reject | Industry styling guidance, not a numerical primitive. |
| `universal-industry` | reject | Industry styling guidance, not a numerical primitive. |

### 09-by-tool-framework

| Skill | Decision | Rationale |
|---|---|---|
| `after-effects` | reject | Third-party framework guidance; this repo has its own Pixi/Spine stack. |
| `anime-js` | reject | Third-party framework guidance; this repo has its own Pixi/Spine stack. |
| `css-native` | reject | Third-party framework guidance; this repo has its own Pixi/Spine stack. |
| `figma-prototyping` | reject | Third-party framework guidance; this repo has its own Pixi/Spine stack. |
| `framer-motion` | defer | Naming reference for easing presets only. |
| `gsap-greensock` | defer | Ease naming reference only; no dependency. |
| `lottie-bodymovin` | reject | Third-party framework guidance; this repo has its own Pixi/Spine stack. |
| `motion-one` | reject | Third-party framework guidance; this repo has its own Pixi/Spine stack. |
| `popmotion` | adapt | Spring/decay vocabulary informed parameter naming. |
| `react-spring` | adapt | Spring physics parameterization reference. |
| `rive-animations` | reject | Third-party framework guidance; this repo has its own Pixi/Spine stack. |
| `universal-tool` | adapt | Framework-neutral principle mapping. |

### 10-by-time-scale

| Skill | Decision | Rationale |
|---|---|---|
| `continuous-infinite` | adopt | Loop normalization. |
| `deliberate-1200-2000ms` | reject | UI duration heuristics; effect timing is authored in frames/seconds. |
| `dramatic-2000ms-plus` | reject | UI duration heuristics; effect timing is authored in frames/seconds. |
| `instant-0-100ms` | reject | UI duration heuristics; effect timing is authored in frames/seconds. |
| `large-500-800ms` | reject | UI duration heuristics; effect timing is authored in frames/seconds. |
| `medium-300-500ms` | reject | UI duration heuristics; effect timing is authored in frames/seconds. |
| `micro-100-200ms` | reject | UI duration heuristics; effect timing is authored in frames/seconds. |
| `orchestrated-sequences` | adapt | Cascade phase delay. |
| `responsive-adaptive` | defer | Runtime quality/time-scale adaptation belongs to editor settings. |
| `slow-800-1200ms` | reject | UI duration heuristics; effect timing is authored in frames/seconds. |
| `small-200-300ms` | reject | UI duration heuristics; effect timing is authored in frames/seconds. |
| `universal-timing` | adapt | Duration and settling vocabulary. |

### 11-by-principle-focus

| Skill | Decision | Rationale |
|---|---|---|
| `anticipation-mastery` | adopt | M.anticipation. |
| `appeal-mastery` | reject | Principle guidance; only motion-relevant principles map to code. |
| `arc-mastery` | defer | Path geometry already exists in path-core; arcs are not part of this slice. |
| `exaggeration-mastery` | adapt | Elastic overshoot. |
| `follow-through-overlapping` | adopt | M.followThrough. |
| `secondary-action-mastery` | adapt | Cascade and follow-through. |
| `slow-in-out-mastery` | adopt | Existing FxCurves easing presets plus smoothstep cues. |
| `solid-drawing-mastery` | reject | Principle guidance; only motion-relevant principles map to code. |
| `squash-stretch-mastery` | adopt | Existing M.squashStretch. |
| `staging-mastery` | reject | Principle guidance; only motion-relevant principles map to code. |
| `straight-ahead-pose-mastery` | reject | Principle guidance; only motion-relevant principles map to code. |
| `timing-principle-mastery` | adapt | Settling duration. |

### 12-by-problem-type

| Skill | Decision | Rationale |
|---|---|---|
| `accessibility-issues` | defer | Reduced-motion policy for editor/runtime, not math. |
| `attention-management` | reject | Diagnostic vocabulary, not a numerical primitive. |
| `brand-consistency` | reject | Diagnostic vocabulary, not a numerical primitive. |
| `emotional-disconnect` | reject | Diagnostic vocabulary, not a numerical primitive. |
| `implementation-debugging` | adapt | Deterministic tests and finite bounds. |
| `motion-sickness` | defer | Amplitude caps are a UI policy. |
| `performance-optimization` | adapt | Closed-form evaluation with no per-frame accumulation. |
| `technical-constraints` | adapt | UMD, no dependencies, finite at huge t. |
| `timing-calibration` | adapt | Settling, period and duration parameters. |
| `universal-solutions` | reject | Diagnostic vocabulary, not a numerical primitive. |
| `user-feedback-clarity` | reject | Diagnostic vocabulary, not a numerical primitive. |
| `ux-friction` | reject | Diagnostic vocabulary, not a numerical primitive. |

## 2. Existing-code mapping

### 2.1 Search terms and locations

Searched `references/contracts/`, `assets/*/src/`, `scripts/` and `docs/` for `spring`,
`easing`, `ease`, `curve`, `motion`, `pulse`, `smoothstep`, `phase`, `settling`, `seed`,
`Math.cos`, `Math.exp`.

### 2.2 Shared cores (reuse, do not duplicate)

| File | Role | Reusable pieces |
|---|---|---|
| `assets/template/src/motion-core.js` (`FxMotion` v1, MOTION-M01) | Shared pure absolute-time motion | Analytic spring (frequency, damping ratio, initial displacement/velocity; internally factored eigenmodes), ballistic bounce with restitution, periodic pulse, `phaseOffset`, `squashStretch`, strict `normalize`/`compile` |
| `assets/template/src/motion-choreography.js` (MOTION-M03) | Cue-based primary motion + per-element secondary spring | Anticipation/release/peak smoothstep cues, depth lag, attenuation, terminal fade, keyed FNV-1a jitter, style profiles |
| `assets/template/src/motion-curve.js` (M02) | Adapter from `FxMotion` settings to `FxCurves` v1 | Value range audit, protected extrema times, monotonic checks, 64-key budget |
| `assets/template/src/motion-spine42.js` (M05a) | Pulse → Spine 4.2 slot alpha timeline | Adaptive Hermite keys, 256-key budget, runtime-applied verification |
| `assets/template/src/curve-core.js` (`FxCurves`) | Universal curve contract | Bézier evaluation, presets (linear, ease in/out/in-out, fast attack, slow decay, pulse, burst), serialization |
| `assets/template/src/spacing-core.js` (`FxSpacing`) | Temporal schedule and spatial placement | Rate/interval curves, seeded jitter, burst timing, arc-length inversion |
| `assets/template/src/emitter-core.js` / `emitter-runtime.js` (`FxEmitters`) | Emitter/layer model and absolute-time particles | Seeded `rand`, per-layer timing, optional `timeCurve` through `FxCurves` |
| `assets/template/src/timeline-core.js` (`FxTimeline`) | Fixed-step transport and PRNG | Canonical seconds, checkpoints, seeded PRNG (mutable by design) |

Contracts: `references/contracts/curves.md`, `motion-choreography.md`, `motion-spine42.md`,
`parameters.md`, `emitters.md`, `spacing.md`.

### 2.3 Duplicated ad-hoc motion in effects (M11 migration queue)

Cosine pulses that hand-roll `FxMotion.breathing` (periodic pulses only; rotations, polar
placement, spiral paths and noise fields are one-off math and are not listed):

| Location | Duplicated pulse | M11 state |
|---|---|---|
| `assets/frost-aura/src/frost-core.js` (`timetable`) | `rate=base*(1+.5*Math.cos(TAU*c.pulseRate*t))` fleck/vapor emission rate | **migrated** to `FxMotion.breathing` (first M11 effect) |
| `assets/electric-aura/src/aura-core.js:30` | `1-amplitude*(.5+.5*Math.cos(TAU*u+phase))` glow pulse over normalized time | **migrated** to `FxMotion.breathing` (third M11 effect) |
| `assets/electric-aura/src/aura-core.js:67` | `(1+.65*Math.cos(TAU*c.pulseRate*t))` emission-rate pulse | **migrated** to `FxMotion.breathing` (third M11 effect) |
| `assets/energy-projectile/src/energy-core.js:18` | `coreSeedAlpha` cosine modulation | **migrated** to `FxMotion.breathing` (fourth M11 effect) |
| `assets/energy-projectile/src/energy-core.js:111` | `.65+.35*Math.cos(TAU*c.orbitPulseHz*age)` orbit pulse | **migrated** to `FxMotion.breathing` (fourth M11 effect) |
| `assets/falling-leaves/src/leaves-runtime.js:26` | `.88+.12*Math.cos(t*12*Math.PI)` leaf sway | **migrated** to `FxMotion.breathing` (fifth M11 effect) |
| `assets/loot-sparkle/src/loot-core.js:117` | `.75+.25*Math.cos(TAU*(...))` twinkle | **migrated** to `FxMotion.breathing` (sixth M11 effect) |
| `assets/waterfall/src/waterfall-runtime.js:42` | `.88+.12*Math.cos(2*Math.PI*u*5)` shimmer | **migrated** to `FxMotion.breathing` (seventh M11 effect) |
| `assets/magic-shield/src/shield-clock.js:37` | `(1-Math.cos(2*Math.PI*phase))/2` phase envelope | intentionally not migrated: a single-phase `(1-cos)/2` envelope, not a periodic breathing pulse |
| `assets/healing-aura/src/healing-core.js:61` | `(1-Math.cos(TAU*turns))/2` pulse layer | **migrated** to `FxMotion.breathing` (second M11 effect) |
| `assets/poison-cloud/src/poison-core.js:114` | `(1-Math.cos(TAU*u))/2` diffusion ramp | intentionally not migrated: a one-off lifetime ramp, not a breathing pulse |

Classification used here: a **pulse** repeats with a period and scales an emission rate, glow
or alpha; **one-off math** covers rotation/transform cosines, polar placement, spiral/arc
paths, noise fields and `(1-cos)/2` ramps that shape a single lifetime.

Frost Aura, Healing Aura, Electric Aura, Energy Projectile, Falling Leaves, Loot Sparkle and
Waterfall are migrated by M11. Magic Shield and Poison Cloud are intentionally not migrated:
both use a one-off `(1-cos)/2` envelope that shapes a single phase or lifetime rather than a
repeating pulse, so expressing them as `breathing` would change their meaning rather than share
a primitive. Every other cosine entry is one-off math as classified above.

### 2.4 Gap analysis against the requested primitive set

| Requested primitive | Existing capability | Decision |
|---|---|---|
| Spring from stiffness/damping + settling duration | `spring` exists, but only frequency/damping ratio; no physical parameterization or settling metadata | **extend** `motion-core.js` with `springFromPhysics` and `settlingSeconds` |
| Bounce/elastic with restitution, overshoot, attenuation, explicit duration | Ballistic `bounce` exists (natural schedule, no overshoot); no normalized elastic ease | **add** `elastic` |
| Damped oscillation follow-through | `motion-choreography` has an internal secondary spring with terminal fade, not reusable | **add** `followThrough` (reuses the extracted `springResponse`) |
| Cascading phase delay per element | Choreography has depth lag + keyed jitter internally | **add** `cascade` |
| Anticipation | Choreography has internal primary cues | **add** `anticipation` |
| Breathing/pulsation | `pulse` is tied to the compiled schema; effects duplicate cosine pulses | **add** `breathing` |
| Seamless loop normalization | `pulse` has an internal 1 ns seam convention; no shared function | **add** `loopPhase` |
| Seeded randomness where used | Choreography has a private keyed hash; timeline has a mutable PRNG | **add** stateless `hashUnit` |
| Normalized time exposure | Existing samplers return only `{value, velocity}` | New samplers return `{value, velocity, phase}` |

## 3. Implemented slice (MOTION-M06)

All additions are in `assets/template/src/motion-core.js`, exported by the same UMD wrapper
(`FxMotion` global / CommonJS). `VERSION` remains `1`; existing types and functions are
unchanged, so `motion-curve.js`, `motion-spine42.js` and `motion-choreography.js` continue to
require `VERSION === 1`.

| API | Parameters | Output |
|---|---|---|
| `springFromPhysics({stiffness, damping, mass})` | `stiffness` 1e-6–1e12, `damping` 0–1e12, `mass` 1e-6–1e6 | Frozen `{frequencyHz, dampingRatio}` |
| `settlingSeconds({frequencyHz, dampingRatio, epsilon, horizonSeconds})` | `frequencyHz` 0.1–20, `dampingRatio` 0–4, `epsilon` 0–1 (exclusive), `horizonSeconds` 1e-9–3600 | Finite seconds, capped by the horizon; undamped returns the horizon |
| `elastic({durationSeconds, cycles, restitution, overshoot})` | duration 0–3600, cycles 0.25–100, restitution 0.001–1, overshoot 0–2 | `{value, velocity, phase}`; `value(0)=0`, `value(duration)=1`, terminal velocity 0 |
| `followThrough({durationSeconds, frequencyHz, dampingRatio, amplitude, initialVelocity, fadeFraction})` | duration 0–3600, frequency 0.1–20, damping 0–4, amplitude −10–10, velocity −100–100, fade 0–1 | `{value, velocity, phase}`; exact zero value and velocity at the duration when `fadeFraction > 0` |
| `cascade({count, lagSeconds, jitterSeconds, seed})` | count 1–64, lag 0–10 s, jitter 0–10 s, seed int32 | Frozen `{count, delays, delay(i), phase(i, periodSeconds)}` |
| `anticipation({durationSeconds, anticipationSeconds, amplitude})` | duration 0–3600, hold 0–duration (strictly less for positive duration), amplitude 0–10 | `{value, velocity, phase}`; dips to `−amplitude` then reaches 1 |
| `breathing({periodSeconds, center, amplitude, phaseCycles})` | period 1e-6–3600, center −10–10, amplitude 0–10, phase 0–1 (exclusive 1) | `{value, velocity, phase}`; periodic cosine with canonical phase |
| `loopPhase(seconds, periodSeconds, phaseCycles = 0)` | any finite seconds, period 1e-6–3600, offset finite | Canonical phase in `[0, 1)` with the 1e-9 seam snapped to 0 |
| `hashUnit(seed, key)` | seed int32, nonempty string key | Deterministic `[0, 1)` (FNV-1a + avalanche, same convention as choreography) |

Design rules enforced:

- **Analytic, not accumulative.** Every sampler is a closed-form function of absolute time.
  There is no `dt`, ticker, catch-up loop or mutable state; the same `t` gives the same result
  regardless of step size or call order.
- **Stable at huge `t`.** Periodic phases reduce with `t % period` before division, because
  `t / period` overflows for `t = Number.MAX_VALUE` and a tiny period. Decaying terms use
  `Math.exp(-rate * t)` which underflows to 0, never `cosh(large) * exp(-large)`.
- **Finite at the edges.** Zero durations return the endpoint state; extreme valid parameters
  and `t = Number.MAX_VALUE` return finite value, velocity and phase. Invalid settings throw
  `TypeError` rather than returning `NaN`.
- **Explicit settings.** Every settings object must contain exactly the documented keys;
  unknown or missing keys are rejected. Descriptors and delay arrays are frozen.
- **Seeded randomness is stateless.** `hashUnit` is a pure function of `(seed, key)`; no PRNG
  state is shared between elements or frames.

## 4. Parameter contract proposal

Proposed keys for specialized effect editors, in the format of
[`references/contracts/parameters.md`](../../references/contracts/parameters.md). These are
**proposals**: no effect consumes them yet, and each effect must declare only the subset it
actually uses. All numbers are finite with inclusive ranges and a positive step.

| Key | Type | Unit | Default | Min | Max | Step |
|---|---|---|---|---|---|---|
| `motion.spring.stiffness` | number | stiffness | 100 | 0.000001 | 1e12 | 1 |
| `motion.spring.damping` | number | damping | 10 | 0 | 1e12 | 0.1 |
| `motion.spring.mass` | number | mass | 1 | 0.000001 | 1e6 | 0.1 |
| `motion.spring.frequencyHz` | number | hertz | 1 | 0.1 | 20 | 0.1 |
| `motion.spring.dampingRatio` | number | ratio | 0.3 | 0 | 4 | 0.01 |
| `motion.spring.initialDisplacement` | number | normalized | 1 | −10 | 10 | 0.01 |
| `motion.spring.initialVelocity` | number | normalized-per-second | 0 | −100 | 100 | 0.1 |
| `motion.elastic.durationSeconds` | number | seconds | 0.6 | 0 | 60 | 0.01 |
| `motion.elastic.cycles` | number | cycles | 3 | 0.25 | 100 | 0.25 |
| `motion.elastic.restitution` | number | ratio-per-cycle | 0.5 | 0.001 | 1 | 0.001 |
| `motion.elastic.overshoot` | number | ratio | 1 | 0 | 2 | 0.01 |
| `motion.followThrough.fadeFraction` | number | normalized-0-1 | 0.5 | 0 | 1 | 0.01 |
| `motion.followThrough.amplitude` | number | normalized | 1 | −10 | 10 | 0.01 |
| `motion.cascade.lagSeconds` | number | seconds-per-element | 0.05 | 0 | 10 | 0.01 |
| `motion.cascade.jitterSeconds` | number | seconds | 0 | 0 | 10 | 0.01 |
| `motion.cascade.seed` | integer | int32 | 0 | −2147483648 | 2147483647 | 1 |
| `motion.anticipation.seconds` | number | seconds | 0.15 | 0 | 10 | 0.01 |
| `motion.anticipation.amplitude` | number | normalized | 0.3 | 0 | 10 | 0.01 |
| `motion.breathing.periodSeconds` | number | seconds | 2 | 0.1 | 60 | 0.01 |
| `motion.breathing.center` | number | normalized | 1 | −10 | 10 | 0.01 |
| `motion.breathing.amplitude` | number | normalized | 0.25 | 0 | 10 | 0.01 |
| `motion.breathing.phaseCycles` | number | cycles | 0 | 0 | 1 (exclusive) | 0.01 |

Mapping rules: `value` is signed and must not be bound directly to `transitionProgress` or
opacity without an explicit range mapping (see `motion-choreography.md`). `velocity` is in
value units per second. A time-warp use requires a monotonically increasing curve; elastic and
anticipation are value curves, not time warps.

## 5. Planned slices

| Slice | Scope | Depends on |
|---|---|---|
| **M06 (this)** | Core primitives + Node test suite + this audit | — |
| M07 | Extend `motion-curve.js` conversion for `elastic`, `followThrough`, `anticipation`, `breathing` (protected extrema, value range audit, monotonic rejection for time warps); update `curves.md` | M06 |
| M08 | Refactor `motion-choreography.js` to consume `anticipation`, `followThrough`, `cascade` without changing its documented output (golden-value tests first) | M06 |
| M09 | One specialized editor with artist controls for the approved subset; preview/bake/ZIP parity | M07, M08 |
| M10 | Spine 4.2 adapter support beyond pulse (spring/elastic key reduction) after a runtime-support review | M07 |
| M11 | Migrate duplicated effect-local cosine pulses to `FxMotion.breathing`, one effect at a time with its own acceptance (Frost Aura, Healing Aura, Electric Aura, Energy Projectile, Falling Leaves, Loot Sparkle and Waterfall migrated; Magic Shield and Poison Cloud intentionally not migrated, see §2.3 and §6) | M09 |
| M12 | Accessibility/reduced-motion policy for editor and runtime | M09 |
| M13 | Research follow-up: named style profiles and game FX motion presets built on the primitives | M06 |

M06–M12 are implemented on main (see the M11 acceptance sections above and
`references/contracts/motion-lab.md`, `motion-spine42.md`, `curves.md`). M13 is described in §8.

No slice may change existing effects or blueprints without its own approval and acceptance.

## 6. Verification

- `node --test scripts/test_motion_primitives.cjs` — 14 tests: analytic values, determinism,
  frame-rate/step independence, zero/negative/extreme inputs, huge time, loop seam continuity,
  seeded hash, strict validation, frozen descriptors, UMD global.
- Existing suites remain green: `scripts/test_motion_core.cjs`,
  `scripts/test_motion_choreography.cjs`, `scripts/test_motion_curve.cjs`.
- `npm run arch:deps` — no dependency violations.
- Numerical acceptance is not renderer certification. No GPU, browser or visual claim is made.

### M11 acceptance: Frost Aura (first effect)

- `assets/frost-aura/src/frost-core.js` samples
  `FxMotion.breathing({periodSeconds, center:1, amplitude:.5, phaseCycles:0})` in its
  timetable; `pulseRate:0` keeps the constant average (`1.5x` base). `motion-core.js` is part
  of the Frost Aura developer handoff (`FILES`) and the CPU harness load order.
- Golden capture before/after (9 presets: pulseRate 0/1.2/4/8, flecks 30/100, 20 frames,
  oneShot, high quality): event counts, primitive bounds and vertex bounds are identical; the
  maximum event-time drift is 3.3e-16 s (period folding inside `breathing`, not a visible
  change).
- Documented tolerance: `periodSeconds` is capped at the primitive's 3600 s contract maximum,
  reachable only below 1/3600 Hz; over the ≤60 s effect that bounds the phase drift at
  < 0.0167 cycles and the rate error below 0.3 %.
- Suites green: `test_frost_aura_core/developer/editor/export/layers/pose/runtime.cjs` and
  `test_frost_aura_builder.py`.

### M11 acceptance: Healing Aura (second effect)

- `assets/healing-aura/src/healing-core.js` samples
  `FxMotion.breathing({periodSeconds:1, center:.5, amplitude:.5, phaseCycles:.5})` for the
  glow envelope; the pulse ring keeps its local unshifted `phase`. `motion-core.js` is part
  of the Healing Aura developer handoff (`FILES`) and the builder/editor load order.
- Formula mapping: `breathing` returns `center + amplitude*cos(TAU*phase)`; with `center=.5`,
  `amplitude=.5` and a half-cycle offset, `w = .5 - .5*cos(TAU*turns) = (1-cos(TAU*turns))/2`.
  Sampling is in pulse turns (`periodSeconds:1` = one turn), so the same `turns` value
  (including the per-layer seeded phase) drives both `w` and the pulse ring's `phase`. The
  half-cycle offset is used because the contract keeps `amplitude` non-negative.
- Golden capture before/after (8 pulse-rate/mode presets plus a 120-frame high-quality
  preset, 9 times each; glow and pulse radius, alpha, position and thickness): the pulse
  layer is bit-identical; 17 glow alpha fields drift by at most 3.9e-16 (canonical-phase
  folding inside `breathing`, not a visible change).
- Suites green: `test_healing_authoring/bake/core/developer/editor/export/export_ui/real_runtime/runtime.cjs`
  (47 tests) and `test_healing_builder.py`.

### M11 acceptance: Electric Aura (third effect)

- `assets/electric-aura/src/aura-core.js` loads `motion-core.js` as `FxMotion` alongside its
  other shared cores. `haloVariation` samples
  `FxMotion.breathing({periodSeconds:1, center:1-a/2, amplitude:a/2, phaseCycles:(phase/TAU+.5)%1})`
  per seeded halo; the half-cycle offset turns the added cosine into the shipped
  `1-a(.5+.5*cos)` attenuation (the contract keeps `amplitude` non-negative). The default seed
  `4109` still returns exactly `1`. The timetable samples
  `FxMotion.breathing({periodSeconds:min(3600,1/pulseRate), center:1, amplitude:.65, phaseCycles:0})`;
  `pulseRate:0` still returns no arc events (early return), and sparks never carried the pulse.
- `motion-core.js` is part of the Electric Aura developer handoff (`FILES`) and the CPU
  harness load order; the export suite asserts it ships in the developer archive.
- Golden capture before/after (19 presets: pulseRate 0/0.5/2/5/15, eight halo seeds including
  the int32 bounds, no-arcs, oneShot 90, 360-frame long, interval source, high-quality jitter;
  60 times each = 1140 samples and 1749 events): all event counts, primitive bounds, vertex
  bounds and perimeter lengths are identical; the maximum event-time drift is 1.2e-14 s, the
  maximum sampled alpha drift 6.8e-12, halo alpha 1.7e-16 and vertex position drift exactly 0
  (canonical phase folding inside `breathing`, not a visible change).
- Documented tolerance: `periodSeconds` is capped at the primitive's 3600 s contract maximum,
  unreachable here because `pulseRate <= 15` gives periods of at least 1/15 s; the halo pulse
  uses a 1 s period over normalized time, so no cap applies.
- Suites green: `test_electric_aura_core/loop/export/real_runtime/editor/blueprint.cjs`
  (38 tests) and `test_electric_aura_builder.py` (4 tests).

### M11 acceptance: Energy Projectile (fourth effect)

- `assets/energy-projectile/src/energy-core.js` loads `motion-core.js` as `FxMotion` alongside
  its other shared cores. `coreSeedAlpha` samples
  `FxMotion.breathing({periodSeconds:1, center:.95, amplitude:.05, phaseCycles:(rng(seed,0,73)+.5)%1})`;
  the half-cycle offset turns the added cosine into the shipped `1-.05(1+cos)` attenuation (the
  contract keeps `amplitude` non-negative). The reference seed `4109` still returns exactly `1`.
  The orbit pulse samples
  `FxMotion.breathing({periodSeconds:min(3600,1/orbitPulseHz), center:.65, amplitude:.35, phaseCycles:0})`;
  `orbitPulseHz:0` keeps the shipped constant `1` without building a pulse object.
- `motion-core.js` is part of the Energy Projectile developer handoff (`FILES`), the editor build
  (`build_energy_editor.py`) and the CPU harness load order; the export suite asserts it ships in
  the developer archive byte-for-byte.
- Golden capture before/after (20 presets: defaults, orbitPulseHz 0/0.5/2/6/20, nine core/orbit
  seeds including the int32 bounds and the reference seed, flightLoop with and without travel
  speed, two emitters, 120-frame high quality, six-frame fast; every authored frame sampled plus
  the duration endpoints): all event counts, primitive bounds, vertex bounds and plan arrays are
  identical; the maximum numeric drift is 9.4e-16 (canonical phase folding inside `breathing`, not
  a visible change); `orbitPulseHz:0` and the reference seed are bit-identical.
- Documented tolerance: `periodSeconds` is capped at the primitive's 3600 s contract maximum,
  reachable only below 1/3600 Hz; over the ≤2 s orbit lifetime that bounds the phase drift at
  < 0.0006 cycles and the pulse error below 3e-6.
- Suites green: `test_energy_core/export/editor/blueprint/real_runtime/pose_recovery.cjs`
  (36 tests), `test_energy_builder.py` (4 tests) and `test_energy_acceptance_checks.py` (7 tests).

### M11 acceptance: Falling Leaves (fifth effect)

- `assets/falling-leaves/src/leaves-runtime.js` loads `motion-core.js` as `FxMotion` alongside
  `leaves-core.js`. The leaf mask's wavy edge samples
  `FxMotion.breathing({periodSeconds:1, center:.88, amplitude:.12, phaseCycles:0}).sample(6*t)`,
  where `t` is the normalized position along the leaf. `breathing` returns
  `center + amplitude*cos(TAU*phase)`, so sampling at `6*t` yields `.88 + .12*cos(12*PI*t)` for
  every `t` modulo the period. The sampler is built once per module load, not per texel.
- This entry shapes the procedural texture mask (a periodic spatial cosine), not a temporal
  emission/glow pulse; `breathing` is a pure periodic sampler, so the same formula applies to
  the texture coordinate.
- `motion-core.js` is part of the Falling Leaves editor assembly (`build_leaves_editor.py`),
  the developer handoff (`MODULES` in `leaves-export.js`) and the CPU harness load order; the
  pixel oracle requires it in the developer archive.
- Golden capture before/after: the four 64x64 premultiplied mask byte arrays are bit-identical
  (SHA-256 `bd3177cf…` shape 0, `198e9146…` shape 1, `b477ba1c…` shape 2, `7ecc28e5…` shape 3).
  The maximum per-sample width-factor drift is 6.7e-16 (period folding inside `breathing`),
  which rounds away in the 8-bit mask.
- Suites green: `test_leaves_asset_preflight/core/editor/export/real_runtime/spine_guard.cjs`
  (76 tests), `test_leaves_builder.py` (4 tests) and `test_leaves_pixel_oracle.py` (4 tests).

### M11 acceptance: Loot Sparkle (sixth effect)

- `assets/loot-sparkle/src/loot-core.js` loads `motion-core.js` as `FxMotion` alongside its
  curves/spacing/colors cores. `twinkleAt(age, twinkleHz, phase)` samples
  `FxMotion.breathing({periodSeconds: twinkleHz ? min(3600, 1/twinkleHz) : 1, center:.75,
  amplitude:.25, phaseCycles: phase})` at `age/60` (or at `0` when `twinkleHz` is `0`, where the
  shipped pulse is a constant). `breathing` returns `center + amplitude*cos(TAU*phase)`, so this
  is exactly the shipped `.75 + .25*cos(TAU*(twinkleHz*age/60 + phase))`.
- `motion-core.js` is part of the Loot developer handoff (`files` in `loot-export-browser.js`
  and the editor export names), the editor build (`build_loot_editor.py`) and the CPU/browser
  harness load orders.
- Golden capture before/after (8 presets: defaults, idle 60, twinkleHz 0/1.2/7/15, a 120-frame
  dense high-quality preset and a two-emitter preset; 8 times each, 3582 numeric fields): all
  event counts, primitives, vertices, ids and colors are identical; the maximum numeric drift
  is 5.7e-14 (period folding inside `breathing`, not a visible change).
- Documented tolerance: `periodSeconds` is capped at the primitive's 3600 s contract maximum,
  reachable only below 1/3600 Hz; over the ≤60 s effect that bounds the phase drift at
  < 0.0167 cycles and the twinkle error below 0.018.
- Suites green: `test_loot_core/bake_contract/bake_editor_contract/developer_contract/export_contract/parameter_matrix/runtime_contract/spine_contract.cjs`
  (107 tests). Loot has no dedicated builder test; the builder was run to an external output
  and the archive contains `motion-core.js` in its core load order.

### M11 acceptance: Waterfall (seventh effect)

- `assets/waterfall/src/waterfall-runtime.js` reads `FxMotion` from the shared globals and
  fails fast when it is missing. The ribbon texture samples
  `SHIMMER = FxMotion.breathing({periodSeconds:1, center:.88, amplitude:.12, phaseCycles:0})` at
  `5*u`, where `u` is the normalized ribbon width; `breathing` returns
  `.88 + .12*cos(TAU*wrap(5u))`, identical to the shipped `.88 + .12*cos(2*PI*u*5)` for every
  `u`. The sampler is built once per module load, not per texel.
- `motion-core.js` is part of the Waterfall editor build (`build_waterfall_editor.py`), the
  developer export (`FxMotion.mjs`, imported by `Waterfall.mjs`) and the mesh harness load
  order.
- Golden capture before/after: the 256x32 ribbon texture RGBA bytes are bit-identical
  (SHA-256 `b7e88fca…`); 0 of 32768 bytes changed.
- Suites green: `test_waterfall_core.cjs` and `test_waterfall_alpha.cjs`.
  `test_waterfall_export.cjs`/`test_waterfall_png_zip.cjs` require an extracted developer ZIP
  produced by a browser run and were not run in this CPU-only slice. The checked-in
  `assets/Waterfall_Lab.html` is a browser artifact and was not regenerated; it is already
  stale relative to its sources independently of this change.

### Intentionally not migrated

- `assets/magic-shield/src/shield-clock.js:37` computes `(1-cos(2*PI*phase))/2`: a single
  phase envelope, not a periodic pulse. `breathing` would need a half-cycle phase and a
  center/amplitude split that obscures the envelope's meaning, and the envelope's endpoints
  are the point (0 at phase 0, 1 at phase 0.5), not a repeating breath.
- `assets/poison-cloud/src/poison-core.js:114` computes `(1-cos(TAU*u))/2` over a one-off
  normalized lifetime. It is a diffusion ramp with no period, so there is no breathing
  frequency to factor out.

## 7. Limits

- The upstream inventory is a relevance review of skill descriptions and directory structure,
  not a line-by-line copy audit of all 144 skill bodies.
- Settling duration is an envelope bound on the slowest eigenmode, not a measured
  pixel-level rest time.
- `elastic` is a normalized ease (0→1), not a physical collision model; the existing ballistic
  `bounce` remains the physical option.
- `followThrough` with `fadeFraction = 0` deliberately returns the raw damped response and does
  not force a terminal rest.

## 8. Research follow-up: motion style profiles and game FX motion presets (MOTION-M13)

`assets/template/src/motion-style.js` (`FxMotionStyle`, API version 1) turns the shared
primitives into a documented motion vocabulary. It depends only on `motion-core.js` and is
pure data plus closed-form sampling (no renderer, clock or mutable RNG).

**Style profiles.** `STYLES` is a deeply frozen table of `snappy`, `smooth`, `floaty` and
`weighty` descriptors. Each descriptor carries complete `spring`, `elastic`, `followThrough`,
`anticipation`, `breathing` and `cascade` blocks using the documented primitive ranges.
`profile(name, overrides?)` applies partial per-block overrides and returns a new frozen
descriptor without mutating the table. The styles are intent statements, not measured emotion
models: snappy is short and high-frequency, smooth settles softly, floaty is long and lightly
damped, weighty is a slow heavily damped mass with a strong anticipation.

**Game FX presets.** `PRESETS` covers ten categories - `impact`, `explosion`, `magic`, `aura`,
`smoke`, `water`, `fire`, `sparkle`, `quake` and `debris` - each naming a style, duration in
seconds, element budget (1–64), seed, primary primitive, secondary amplitude/attenuation and
partial primitive overrides. All four styles are represented. `preset(name, overrides?)`
re-resolves the descriptor and `compilePreset(name, overrides?)` returns a frozen
`{preset, sample(seconds)}` plan.

`sample(seconds)` returns `{seconds, phase, primary, secondary[], breathing}`. Secondary
elements use `FxMotion.cascade` seeded delays and terminal-fading `followThrough`; the array
always contains every element (zero before its delay and at or after the duration), so there is
no partial state. Sampling is analytic and step-size independent, and every descriptor is
validated strictly (`TypeError` on unknown, missing, non-finite or out-of-range values) and
deeply frozen.

Acceptance: `node --test scripts/test_motion_style.cjs` - 14 tests covering style and preset
golden values, partial overrides without shared mutation, strict typed errors, determinism and
call-order independence, primary parity with each shared primitive, complete attenuated
secondary elements, terminal-frame stability, extreme settings, deep freezing and the UMD
global. Contract: `references/contracts/motion-style.md`.

Remaining research follow-ups from issue #91: rendered-preview evaluation of staging/attention
hierarchy (hero vs secondary emitters) and the follow-up coverage audits for choreography and
game FX. These need renderer/browser acceptance, not another numerical slice; no existing effect
consumes `FxMotionStyle` or `FxMotionAnchors` yet.

## 9. Pose-to-pose timing anchors (MOTION-M14)

`assets/template/src/motion-anchors.js` (`FxMotionAnchors`, API version 1) implements the hybrid
pose-to-pose timing anchors for `smoke`, `fire`, `water`, `tentacles` and `ribbons`. A pose track
is `{schemaVersion, category, durationSeconds, anchors[]}` where each anchor freezes
`{name, time, value, easing}`. Eight outgoing easing styles mix holds, linear, three CSS cubic
eases and three primitive-backed eases (`anticipate` = `FxMotion.anticipation`, `overshoot` =
`FxMotion.elastic`, `settle` = the complement of a terminal-fading `FxMotion.followThrough`).
`ANCHOR_SETS` documents one default track per category; `compile(category)` samples it
deterministically at any absolute time with exact pose values, clamped boundaries and
`{seconds, value, velocity, pose, easing}` output.

`toCurve` converts exactly representable tracks (hold/linear/cubic) to the universal FxCurves v1
contract and `fromCurve` recovers a `custom` descriptor from a seconds, hold-clamped curve;
primitive-backed eases are rejected rather than approximated. Descriptors are strictly validated
(monotonic times, known styles, `TypeError` on any malformed input) and deeply frozen, with no
partial state on failure.

Acceptance: `node --test scripts/test_motion_anchors.cjs` - 15 tests covering golden pose data
and samples per category, determinism and call-order independence, boundary clamping, typed
errors, no partial state, primitive parity of the eases, exact curve conversion and round trips,
extreme budgets and the UMD global. Contract: `references/contracts/curves.md`.
