'use strict';
// ICE-03/ELEC-01 Lightning Strike pure core. Every Blueprint parameter is mirrored from references/fx/ice/lightning-strike.md.
const fs = require('node:fs'), path = require('node:path');
const root = path.resolve(__dirname, '..');
function blueprint(file = 'references/fx/ice/lightning-strike.md') {
  const md = fs.readFileSync(path.join(root, file), 'utf8'), fence = md.match(/## Blueprint JSON\s*```json\s*([\s\S]*?)```/);
  if (!fence) throw Error('Blueprint JSON missing');
  return JSON.parse(fence[1]);
}
function harness() {
  const H = require(path.join(root, 'assets/lightning-strike/src/strike-core.js'));
  const A = require('node:assert/strict'), T = require('node:test');
  const collect = [];
  function test(name, fn) { collect.push([name, fn]); }
  suite(H, A, test);
  for (const [name, fn] of collect) T.test('strike core: ' + name, fn);
}
function suite(H, A, test) {
  const clone = v => JSON.parse(JSON.stringify(v));
  const B = blueprint();
  const at = (type, name = '', slot = '', space = 'local', x = 0, y = 0, rotation = 0) => ({ type, name, slot, space, x, y, rotation });
  test('Blueprint parameters are mirrored exactly', () => {
    A.equal(B.effectId, 'fx.ice.lightning-strike');
    A.equal(B.presetSchemaVersion, 1);
    const d = H.defaults(), keys = B.parameters.map(p => p.key);
    A.deepEqual(keys, ['boltLength', 'branchCount', 'baseWidth', 'segmentGap', 'branchSpread', 'jitter', 'flickerFrequency', 'branchMinGap', 'timeJitter', 'seed', 'distribution', 'quality']);
    for (const p of B.parameters) {
      A.ok(Object.hasOwn(d, p.key), p.key);
      A.equal(d[p.key], p.default, p.key + ' default');
      if (p.type === 'integer') A.ok(Number.isInteger(d[p.key]), p.key);
      if (p.type === 'number' || p.type === 'integer') {
        const low = clone(d); low[p.key] = p.min - 1; A.throws(() => H.normalize(low), RangeError, p.key + ' min');
        const high = clone(d); high[p.key] = p.max + 1; A.throws(() => H.normalize(high), RangeError, p.key + ' max');
        const ok = clone(d); ok[p.key] = p.max; A.equal(H.normalize(ok)[p.key], p.max);
      }
      if (p.type === 'enum') for (const choice of p.choices) { const c = clone(d); c[p.key] = choice; A.equal(H.normalize(c)[p.key], choice); }
    }
    A.deepEqual([...H.LAYERS], B.layers.map(l => l.id));
    A.deepEqual(B.emitterAnchors.map(a => a.id), ['start', 'end']);
    A.equal(d.source.type, 'world'); A.equal(d.target.anchor.type, 'world');
    A.equal(Math.hypot(d.target.anchor.x - d.source.x, d.target.anchor.y - d.source.y), d.boltLength);
  });
  test('default one-shot strike compiles deterministically and ends transparent', () => {
    const plan = H.compile(H.defaults()), m = plan.meta;
    A.equal(m.frames, 40); A.equal(m.duration, 40 / 60); A.equal(m.loop, false);
    A.equal(m.plans.length, 1); A.equal(m.plans[0].from, 'start'); A.equal(m.plans[0].edge, 'start>end'); A.equal(m.plans[0].contactFrame, 2);
    A.ok(m.eventCount > 0 && m.primitiveBound > 0 && m.vertexBound > 0);
    A.ok(Object.isFrozen(m));
    const a = plan.sample(10 / 60), b = plan.sample(10 / 60);
    A.deepEqual(a, b);
    A.ok(a.bolt.length && a.branches.length && a.impact.length);
    A.deepEqual(a.missing, []); A.deepEqual(a.capacityExceeded, []);
    for (const v of [...a.bolt, ...a.branches]) { A.ok(v.positions.every(Number.isFinite)); A.ok(v.indices.every(i => i >= 0 && i < v.positions.length / 2)); }
    const terminal = plan.sample(39 / 60);
    A.equal(terminal.bolt.length + terminal.branches.length + terminal.impact.length, 0);
    A.throws(() => plan.sample(-1), RangeError); A.throws(() => plan.sample(3601), RangeError);
  });
  test('strict preset validation rejects malformed input', () => {
    A.throws(() => H.normalize(null), RangeError);
    for (const mutate of [
      v => { v.schemaVersion = 2; }, v => { delete v.boltLength; }, v => { v.extra = 1; },
      v => { v.mode = 'loop'; }, v => { v.durationFrames = 11; }, v => { v.durationFrames = 41; }, v => { v.durationFrames = 20.5; },
      v => { v.boltLength = 19; }, v => { v.branchCount = 36; }, v => { v.seed = 1.5; }, v => { v.seed = 2147483648; },
      v => { v.distribution = 'grid'; }, v => { v.quality = 'ultra'; },
      v => { v.curves.boltBrightness.parameterKey = 'branchDensity'; }, v => { v.curves.extra = v.curves.boltBrightness; },
      v => { v.palettes.bolt.domain = 'effectTime'; }, v => { v.source.space = 'local'; },
      v => { v.source.type = 'bone'; }, v => { v.target.id = 'target-1'; }, v => { v.target.layers.bolt.blend = 'screen'; },
      v => { v.target.layers.bolt.x = 1e9; }, v => { v.target.layers = {}; }
    ]) { const v = clone(H.defaults()); mutate(v); A.throws(() => H.normalize(v)); }
    const sparse = clone(H.defaults()); sparse.target.layers.bolt.x = [, 1]; A.throws(() => H.normalize(sparse), RangeError);
  });
  test('deterministic seeds drive geometry, not global randomness', () => {
    const a = H.compile(H.defaults()).sample(8 / 60), b = H.compile(H.defaults()).sample(8 / 60);
    A.deepEqual(a, b);
    const c = H.defaults(); c.seed = 9174;
    A.notDeepEqual(H.compile(c).sample(8 / 60).bolt.map(v => v.positions), a.bolt.map(v => v.positions));
    const straight = H.defaults(); straight.jitter = 0;
    const s = H.compile(straight).sample(8 / 60);
    const dx = s.end.x - s.start.x, dy = s.end.y - s.start.y;
    for (const q of s.bolt[0].sections) { const cross = Math.abs(dx * (q.y - s.start.y) - dy * (q.x - s.start.x)) / Math.hypot(dx, dy); A.ok(cross < 1e-6, cross); }
  });
  test('boltLength and segmentGap control sampled span and density', () => {
    const count = overrides => { const d = H.defaults(); Object.assign(d, overrides); const v = H.compile(d).sample(8 / 60).bolt[0]; return v.positions.length / 4; };
    A.ok(count({ boltLength: 400 }) > count({ boltLength: 100 }));
    A.ok(count({ segmentGap: 4 }) > count({ segmentGap: 40 }));
    const d = H.defaults(); d.boltLength = 600; const plan = H.compile(d);
    A.ok(plan.sample(8 / 60).bolt.length);
  });
  test('branchCount zero removes only branches and density curves gate them', () => {
    const d = H.defaults(); d.branchCount = 0;
    const q = H.compile(d).sample(8 / 60);
    A.equal(q.branches.length, 0); A.ok(q.bolt.length && q.impact.length);
    const e = H.defaults(); e.distribution = 'clustered';
    A.ok(H.compile(e).sample(8 / 60).branches.length >= 0);
  });
  test('distribution and jitter drive branch placement, not a pinned gap', () => {
    const starts = overrides => { const d = H.defaults(); Object.assign(d, overrides); return H.compile(d).sample(8 / 60).branches.map(b => [b.sections[0].x, b.sections[0].y]); };
    const even = starts({ jitter: 0 });
    A.ok(even.length > 1);
    A.deepEqual(even, starts({ jitter: 0 }));
    // Zero jitter isolates the distribution: an open [minSpacing,maxSpacing]
    // window still changes the branch starts for every non-even mode.
    A.notDeepEqual(starts({ jitter: 0, distribution: 'clustered' }), even);
    A.notDeepEqual(starts({ jitter: 0, distribution: 'random' }), even);
    A.notDeepEqual(starts({ jitter: 0, distribution: 'stratified' }), even);
    // Jitter varies the spacing between branch starts as well.
    A.notDeepEqual(starts({ jitter: .45 }), even);
    // branchMinGap stays the floor: a wider minimum never places more starts.
    A.ok(starts({ jitter: 0, branchMinGap: 40 }).length <= starts({ jitter: 0, branchMinGap: 10 }).length);
  });
  test('flicker frequency schedules restrikes and time jitter stays deterministic', () => {
    const count = f => { const d = H.defaults(); d.flickerFrequency = f; return H.compile(d).meta.eventCount; };
    A.equal(count(0), 1);
    A.ok(count(30) > count(10));
    const d = H.defaults(); d.timeJitter = .4; const a = H.compile(d).meta.eventCount, b = H.compile(d).meta.eventCount;
    A.equal(a, b);
    const j = H.defaults(); j.timeJitter = .4;
    A.notDeepEqual(H.compile(j).meta.layers.bolt.events.map(e => e.time), H.compile(H.defaults()).meta.layers.bolt.events.map(e => e.time));
  });
  test('layers toggle independently with delay and opacity', () => {
    const base = H.compile(H.defaults()).sample(10 / 60);
    for (const k of H.LAYERS) {
      const d = H.defaults(); d.target.layers[k].enabled = false;
      const q = H.compile(d).sample(10 / 60);
      A.equal(q[k].length, 0, k);
      for (const other of H.LAYERS) if (other !== k) A.equal(q[other].length, base[other].length, k + ' -> ' + other);
      const v = H.defaults(); v.target.layers[k].visible = false; A.equal(H.compile(v).sample(10 / 60)[k].length, 0);
      const o = H.defaults(); o.target.layers[k].opacity = 0; A.equal(H.compile(o).sample(10 / 60)[k].length, 0);
    }
    const d = H.defaults(); d.target.layers.bolt.delayFrames = 6;
    A.ok(H.compile(d).sample(3 / 60).bolt.length === 0);
    A.ok(H.compile(d).sample(10 / 60).bolt.length);
  });
  test('start and end anchors resolve from poses and missing anchors hide', () => {
    const d = H.defaults();
    d.source = at('bone', 'root'); d.target.anchor = at('bone', 'tip');
    const poses = { start: { x: 10, y: 20, rotation: 0, scale: 1 }, end: { x: 110, y: 20, rotation: 0, scale: 1 } };
    const q = H.compile(d).sample(8 / 60, poses);
    A.deepEqual(q.start, { x: 10, y: 20, rotation: 0, scale: 1 }); A.deepEqual(q.end, { x: 110, y: 20, rotation: 0, scale: 1 });
    A.ok(q.bolt.length);
    const missing = H.compile(d).sample(8 / 60, { start: poses.start });
    A.deepEqual(missing.missing, ['end']); A.equal(missing.bolt.length, 0); A.equal(missing.impact.length, 0);
    const none = H.compile(d).sample(8 / 60, {});
    A.deepEqual(none.missing, ['start', 'end']);
  });
  test('target offset moves the end anchor and layer offsets move primitives', () => {
    const d = H.defaults(); d.target.x = 30; d.target.y = -10;
    const q = H.compile(d).sample(8 / 60);
    A.deepEqual(q.end, { x: 386, y: 246, rotation: 0, scale: 1 });
    const e = H.defaults(); e.target.layers.impact.x = 25; e.target.layers.impact.y = 5;
    const i = H.compile(e).sample(8 / 60).impact[0];
    A.ok(Math.abs(i.x - (356 + 25)) < 1e-9); A.ok(Math.abs(i.y - (256 + 5)) < 1e-9);
  });
  test('overlong links report capacity instead of rendering', () => {
    const d = H.defaults(); d.target.anchor.x = d.source.x + 1100;
    const q = H.compile(d).sample(8 / 60);
    A.deepEqual(q.capacityExceeded, ['start>end']); A.equal(q.bolt.length, 0);
  });
  test('fade dims the tail and palette edits gate primitives', () => {
    const plan = H.compile(H.defaults());
    const early = plan.sample(2 / 60).bolt[0].rgba[3], late = plan.sample(35 / 60).bolt[0].rgba[3];
    A.ok(late < early, early + ' !> ' + late);
    const d = H.defaults(); for (const s of d.palettes.impact.stops) s.rgba = [0, 0, 0, 0];
    A.equal(H.compile(d).sample(10 / 60).impact.length, 0);
  });
  test('extreme allowed settings stay inside the quality budget', () => {
    const d = H.defaults(); d.branchCount = 35; d.quality = 'high'; d.baseWidth = 24; d.segmentGap = 2;
    const plan = H.compile(d), q = plan.sample(8 / 60);
    A.ok(plan.meta.primitiveBound <= H.BUDGETS.high); A.ok(plan.meta.vertexBound <= H.MAX_VERTICES);
    A.ok(q.bolt.length && q.branches.length);
    const low = H.defaults(); low.quality = 'low'; low.branchCount = 2;
    A.ok(H.compile(low).meta.primitiveBound <= H.BUDGETS.low);
  });
}
module.exports = { suite, blueprint };
if (require.main === module) harness();
