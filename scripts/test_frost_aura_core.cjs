'use strict';
// ICE-03 Frost Aura pure core. Every Blueprint parameter is mirrored from references/fx/ice/frost-aura.md.
const fs = require('node:fs'), path = require('node:path');
const root = path.resolve(__dirname, '..');
function blueprint(file = 'references/fx/ice/frost-aura.md') {
  const md = fs.readFileSync(path.join(root, file), 'utf8'), fence = md.match(/## Blueprint JSON\s*```json\s*([\s\S]*?)```/);
  if (!fence) throw Error('Blueprint JSON missing');
  return JSON.parse(fence[1]);
}
function harness() {
  const H = require(path.join(root, 'assets/frost-aura/src/frost-core.js'));
  const A = require('node:assert/strict'), T = require('node:test');
  const collect = [];
  function test(name, fn) { collect.push([name, fn]); }
  suite(H, A, test);
  for (const [name, fn] of collect) T.test('frost core: ' + name, fn);
}
function suite(H, A, test) {
  const clone = v => JSON.parse(JSON.stringify(v));
  const B = blueprint();
  test('Blueprint parameters are mirrored exactly', () => {
    A.equal(B.effectId, 'fx.ice.frost-aura');
    A.equal(B.presetSchemaVersion, 1);
    const d = H.defaults(), keys = B.parameters.map(p => p.key);
    A.deepEqual(keys, ['auraRadius', 'glowStrength', 'flecks', 'pulseRate', 'haloSoftness', 'particleSize', 'fleckGap', 'spatialJitter', 'timeJitter', 'seed', 'distribution', 'quality']);
    for (const p of B.parameters) {
      A.ok(Object.hasOwn(d, p.key), p.key);
      A.equal(d[p.key], p.default, p.key + ' default');
      if (p.type === 'integer') A.ok(Number.isInteger(d[p.key]), p.key);
      if (p.type === 'number') {
        const low = clone(d); low[p.key] = p.min - 1; A.throws(() => H.normalize(low), RangeError, p.key + ' min');
        const high = clone(d); high[p.key] = p.max + 1; A.throws(() => H.normalize(high), RangeError, p.key + ' max');
        const ok = clone(d); ok[p.key] = p.max; A.equal(H.normalize(ok)[p.key], p.max);
      }
      if (p.type === 'enum') for (const choice of p.choices) { const c = clone(d); c[p.key] = choice; A.equal(H.normalize(c)[p.key], choice); }
    }
    A.deepEqual([...H.LAYERS], B.layers.map(l => l.id));
  });
  test('60-frame seamless loop compiles deterministically', () => {
    const d = H.defaults(), plan = H.compile(d), m = plan.meta;
    A.equal(m.frames, 60); A.equal(m.duration, 1); A.equal(m.loop, true);
    A.ok(Math.abs(m.perimeterLength - 2 * Math.PI * 85) < 0.5, m.perimeterLength);
    A.ok(m.errorBound <= 0.0625); A.ok(m.eventCount > 0); A.ok(m.primitiveBound > 0 && m.vertexBound > 0);
    A.ok(Object.isFrozen(m) && Object.isFrozen(m.plans));
    const a = plan.sample(0.2), b = plan.sample(0.2);
    A.deepEqual(a, b); A.ok(a.halo.length && a.flecks.length && a.vapor.length);
    A.deepEqual(plan.sample(0), plan.sample(1));
    A.deepEqual(plan.sample(1 / 60), plan.sample(1 + 1 / 60));
    for (const k of H.LAYERS) for (const v of a[k]) if (v.kind === 'ribbon') A.ok(v.positions.every(Number.isFinite)); else A.ok(Number.isFinite(v.x) && Number.isFinite(v.y) && v.radius > 0);
    A.throws(() => plan.sample(-1), RangeError); A.throws(() => plan.sample(3601), RangeError);
  });
  test('strict preset validation rejects malformed input', () => {
    A.throws(() => H.normalize(null), RangeError);
    for (const mutate of [
      v => { v.schemaVersion = 2; }, v => { delete v.auraRadius; }, v => { v.extra = 1; },
      v => { v.mode = 'bounce'; }, v => { v.durationFrames = 5; }, v => { v.durationFrames = 5.5; },
      v => { v.auraRadius = 9; }, v => { v.auraRadius = 281; }, v => { v.seed = 1.5; },
      v => { v.seed = 2147483648; }, v => { v.distribution = 'grid'; }, v => { v.quality = 'ultra'; },
      v => { v.curves.auraGlow.parameterKey = 'ringThickness'; }, v => { v.curves.extra = v.curves.auraGlow; },
      v => { v.palettes.halo.domain = 'particleAge'; }, v => { v.emitters = []; },
      v => { v.emitters[0].id = 'bad id!'; }, v => { v.emitters[0].layers.halo.x = 1e9; },
      v => { v.emitters[0].layers.halo.blend = 'screen'; }, v => { v.emitters[0].anchor.space = 'local'; },
      v => { const a = []; a[0] = 1; v.emitters[0].layers.halo.x = a; },
      v => { v.mode = 'oneShot'; v.durationFrames = 8; }
    ]) { const v = clone(H.defaults()); mutate(v); A.throws(() => H.normalize(v)); }
    const sparse = clone(H.defaults()); sparse.emitters[0].layers.halo.x = [, 1]; A.throws(() => H.normalize(sparse), RangeError);
  });
  test('loop seam is exact on every frame boundary', () => {
    const plan = H.compile(H.defaults());
    for (const f of [0, 1, 7, 15, 30, 45, 59]) A.deepEqual(plan.sample(f / 60), plan.sample(f / 60 + 1));
  });
  test('pulse rate and fleck rate drive the timetable, not speed', () => {
    const count = overrides => { const d = H.defaults(); Object.assign(d, overrides); return H.compile(d).meta.eventCount; };
    A.equal(count({ flecks: 0 }), 0);
    A.ok(count({ flecks: 30 }) > count({ flecks: 15 }));
    A.ok(count({ pulseRate: 4 }) === count({ pulseRate: 1.2 }));
    const d = H.defaults(); d.fleckGap = 2; const tight = H.compile(d);
    d.fleckGap = 90; const loose = H.compile(d);
    A.ok(tight.meta.errorBound <= 0.0625 && loose.meta.errorBound <= 0.0625);
    A.ok(tight.meta.perimeterLength === loose.meta.perimeterLength);
  });
  test('seeded streams are independent per layer and emitter', () => {
    const d = H.defaults(); d.emitters[0].layers.flecks.seed = 12; d.emitters[0].layers.vapor.seed = 99;
    const a = H.compile(d).sample(0.4), b = H.compile(d).sample(0.4);
    A.deepEqual(a, b);
    const c = clone(d); c.emitters[0].layers.flecks.seed = 13;
    const q = H.compile(c).sample(0.4);
    A.notDeepEqual(q.flecks, a.flecks); A.deepEqual(q.vapor, a.vapor);
    const two = clone(H.defaults()); two.emitters.push(H.newEmitter('e2', 7));
    const s = H.compile(two).sample(0.3);
    A.equal(s.emitters.length, 2); A.notDeepEqual(s.flecks.filter(v => v.emitterId === 'e2'), s.flecks.filter(v => v.emitterId === 'emitter-1'));
  });
  test('document seed, spatial jitter and distribution drive fleck placement', () => {
    const d = H.defaults();
    const points = cfg => H.compile(cfg).meta.plans[0].layers.flecks.points;
    const variant = (k, v) => { const c = clone(d); c[k] = v; return c; };
    const gaps = pts => pts.slice(1).map((p, i) => p.distance - pts[i].distance);
    const even = points(d);
    A.ok(even.length > 8);
    A.deepEqual(even, points(clone(d)));
    // Ring anchors are exposed around the emitter's world anchor, not the origin.
    for (const p of even) A.ok(Math.abs(Math.hypot(p.x - 256, p.y - 256) - d.auraRadius) < 0.1);
    // The spacing window stays open, so jitter is not clamped away.
    A.ok(gaps(points(variant('spatialJitter', 0))).every(g => Math.abs(g - d.fleckGap) < 1e-9));
    A.ok(new Set(gaps(points(variant('spatialJitter', .45))).map(g => g.toFixed(6))).size > 1);
    A.notDeepEqual(points(variant('spatialJitter', .45)), even);
    A.notDeepEqual(points(variant('distribution', 'clustered')), even);
    // Both the document seed and the layer seed reseed the same streams.
    A.notDeepEqual(points(variant('seed', 9999)), even);
    const layer = clone(d); layer.emitters[0].layers.flecks.seed = 9999;
    A.notDeepEqual(points(layer), even);
    A.notDeepEqual(H.compile(variant('seed', 9999)).sample(0.3).flecks, H.compile(d).sample(0.3).flecks);
    const other = clone(d); other.emitters[0].layers.vapor.seed = 9999;
    A.deepEqual(H.compile(other).sample(0.3).flecks, H.compile(d).sample(0.3).flecks);
  });
  test('layer offsets rotate with the anchor, inherited anchors resolve, world anchors ignore poses', () => {
    const d = H.defaults(); d.emitters[0].layers.flecks.x = 10;
    d.emitters[0].anchor = { type: 'bone', space: 'local', name: 'weapon', slot: '', x: 0, y: 0, rotation: 0 };
    const poses = { 'emitter-1': { x: 100, y: 50, rotation: 90, scale: 2 } };
    const q = H.compile(d).sample(0.2, poses);
    A.deepEqual(q.emitters[0].layers.flecks.origin, { x: 100, y: 70 });
    const missing = H.compile(d).sample(0.2, {});
    A.deepEqual(missing.emitters[0].layers.flecks.origin, null);
    A.equal(missing.flecks.filter(v => v.emitterId === 'emitter-1').length, 0);
    A.equal(missing.halo.length, 0); A.equal(missing.vapor.length, 0);
    d.emitters[0].layers.flecks.anchor = { type: 'world', space: 'world', name: '', slot: '', x: 7, y: 9, rotation: 0 };
    const w = H.compile(d).sample(0.2, poses);
    A.deepEqual(w.emitters[0].layers.flecks.origin, { x: 17, y: 9 });
  });
  test('one-shot fades in and out and stops after the terminal frame', () => {
    const d = H.defaults(); d.mode = 'oneShot'; d.durationFrames = 60;
    const plan = H.compile(d), end = 59 / 60;
    A.equal(plan.sample(end).halo.length, 0);
    A.ok(plan.sample(0.5).halo.length > 0);
    A.ok(plan.sample(0.01).halo.length === 0 || plan.sample(0.01).halo[0].rgba[3] < plan.sample(0.5).halo[0].rgba[3]);
    d.durationFrames = 9; A.throws(() => H.compile(d), RangeError);
  });
  test('delay shifts a layer without moving its siblings', () => {
    const d = H.defaults(); d.emitters[0].layers.flecks.delayFrames = 12;
    const plan = H.compile(d), shifted = plan.sample(0.3), base = H.compile(H.defaults()).sample(0.3);
    A.deepEqual(shifted.halo, base.halo);
    const d2 = H.defaults(); d2.emitters[0].layers.flecks.delayFrames = 12;
    A.deepEqual(shifted.flecks, H.compile(d2).sample(0.3).flecks);
  });
  test('opacity, visibility, enabled and palette edits gate primitives', () => {
    const d = H.defaults(); d.emitters[0].layers.vapor.opacity = 0;
    A.equal(H.compile(d).sample(0.3).vapor.length, 0);
    d.emitters[0].layers.vapor.opacity = 1; d.emitters[0].layers.vapor.visible = false;
    A.equal(H.compile(d).sample(0.3).vapor.length, 0);
    d.emitters[0].layers.vapor.visible = true; d.emitters[0].enabled = false;
    A.equal(H.compile(d).sample(0.3).halo.length, 0);
    const p = H.defaults(); for (const stop of p.palettes.flecks.stops) stop.rgba = [0, 0, 0, 0];
    A.equal(H.compile(p).sample(0.3).flecks.length, 0);
  });
  test('extreme allowed settings stay finite and within budget', () => {
    const d = H.defaults(); d.auraRadius = 280; d.glowStrength = 2; d.flecks = 100; d.particleSize = 16; d.quality = 'high';
    const plan = H.compile(d), q = plan.sample(0.5);
    A.equal(plan.meta.frames, 60); A.ok(plan.meta.primitiveBound <= H.BUDGETS.high);
    for (const k of H.LAYERS) for (const v of q[k]) if (v.kind === 'ribbon') A.ok(v.positions.every(Number.isFinite)); else A.ok(Number.isFinite(v.radius));
    d.auraRadius = 10; d.flecks = 0; d.quality = 'low'; const tiny = H.compile(d);
    A.ok(tiny.meta.primitiveBound <= H.BUDGETS.low); A.ok(tiny.sample(0.1).halo.length);
  });
}
module.exports = { suite, blueprint };
if (require.main === module) harness();
