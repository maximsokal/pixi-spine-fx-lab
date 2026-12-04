'use strict';
// ICE-03 Frost Aura: three independently toggleable layers with their own origin, timing and seed.
const fs = require('node:fs'), path = require('node:path');
const root = path.resolve(__dirname, '..');
function harness() {
  const H = require(path.join(root, 'assets/frost-aura/src/frost-core.js'));
  const A = require('node:assert/strict'), T = require('node:test');
  const collect = [];
  function test(name, fn) { collect.push([name, fn]); }
  suite(H, A, test);
  for (const [name, fn] of collect) T.test('frost layers: ' + name, fn);
}
function suite(H, A, test) {
  const clone = v => JSON.parse(JSON.stringify(v));
  const sample = (mutate = () => {}, t = 0.3, poses) => { const d = H.defaults(); mutate(d, d.emitters[0], d.emitters[0].layers); return H.compile(d).sample(t, poses); };
  const count = q => Object.fromEntries(H.LAYERS.map(k => [k, q[k].length]));
  test('default layers keep Blueprint order and palette bindings', () => {
    const d = H.defaults(), e = d.emitters[0];
    A.deepEqual([...H.LAYERS], ['halo', 'flecks', 'vapor']);
    for (const k of H.LAYERS) {
      A.equal(e.layers[k].enabled, true); A.equal(e.layers[k].visible, true); A.equal(e.layers[k].opacity, 1);
      A.equal(e.layers[k].anchor.type, 'inherit');
      A.equal(d.palettes[k].domain, k === 'halo' ? 'effectTime' : 'particleAge');
      A.equal(d.palettes[k].stops[0].rgba.join(), '230,252,255,1');
      A.equal(d.palettes[k].stops[1].rgba.join(), '127,202,238,1');
    }
    A.equal(e.layers.halo.order, 'behind'); A.equal(e.layers.flecks.order, 'front'); A.equal(e.layers.vapor.order, 'behind');
    const q = sample();
    A.ok(q.halo.length && q.flecks.length && q.vapor.length);
  });
  test('each layer toggles independently', () => {
    const base = count(sample());
    for (const k of H.LAYERS) {
      const e = sample((d, em, l) => { l[k].enabled = false; });
      const c = count(e);
      A.equal(c[k], 0, k);
      for (const other of H.LAYERS) if (other !== k) A.equal(c[other], base[other], k + ' -> ' + other);
      const v = sample((d, em, l) => { l[k].visible = false; }); A.equal(count(v)[k], 0);
      const o = sample((d, em, l) => { l[k].opacity = 0; }); A.equal(count(o)[k], 0);
    }
    A.deepEqual(count(sample((d, em, l) => { for (const k of H.LAYERS) l[k].enabled = false; })), { halo: 0, flecks: 0, vapor: 0 });
  });
  test('layer XY origin translates only that layer', () => {
    const a = sample(), b = sample((d, em, l) => { l.flecks.x = 12; l.flecks.y = -7; });
    A.deepEqual(b.halo, a.halo); A.deepEqual(b.vapor, a.vapor);
    A.equal(b.flecks.length, a.flecks.length);
    for (let i = 0; i < a.flecks.length; i++) { A.ok(Math.abs(b.flecks[i].x - (a.flecks[i].x + 12)) < 1e-9); A.ok(Math.abs(b.flecks[i].y - (a.flecks[i].y - 7)) < 1e-9); A.equal(b.flecks[i].radius, a.flecks[i].radius); }
    const r = sample((d, em, l) => { l.halo.rotation = 90; }), h = r.halo.find(v => v.id === 'halo');
    A.deepEqual(r.flecks, a.flecks); A.ok(h);
  });
  test('layer delay shifts only that layer', () => {
    const a = sample((d, em, l) => { l.flecks.delayFrames = 10; }, 0.5), b = sample((d, em, l) => { l.flecks.delayFrames = 10; }, 0.5);
    A.deepEqual(a, b);
    const base = sample(() => {}, 0.5);
    A.deepEqual(a.halo, base.halo); A.deepEqual(a.vapor, base.vapor);
    A.notDeepEqual(a.flecks, base.flecks);
    A.deepEqual(a.flecks, sample((d, em, l) => { l.flecks.delayFrames = 10; }, 0.5).flecks);
  });
  test('layer seed changes only that layer', () => {
    const a = sample((d, em, l) => { l.flecks.seed = 123; }), b = sample((d, em, l) => { l.flecks.seed = 124; });
    A.deepEqual(a.halo, b.halo); A.deepEqual(a.vapor, b.vapor); A.notDeepEqual(a.flecks, b.flecks);
    const base = sample(), c = sample((d, em, l) => { l.vapor.seed = 9; });
    A.deepEqual(c.flecks, base.flecks); A.deepEqual(c.halo, base.halo); A.notDeepEqual(c.vapor, base.vapor);
  });
  test('blend and order pass through to primitives', () => {
    const q = sample((d, em, l) => { l.flecks.blend = 'normal'; l.vapor.order = 'front'; l.halo.blend = 'normal'; });
    A.ok(q.flecks.every(v => v.blend === 'normal')); A.ok(q.vapor.every(v => v.order === 'front')); A.ok(q.halo.every(v => v.blend === 'normal'));
    const p = sample((d, em, l) => { l.flecks.order = 'behind'; });
    A.ok(p.flecks.every(v => v.order === 'behind'));
  });
  test('layer anchors override the emitter anchor per layer', () => {
    const poses = { 'emitter-1': { x: 40, y: 20, rotation: 0, scale: 1 }, 'emitter-1:flecks': { x: 200, y: 100, rotation: 0, scale: 1 } };
    const d = H.defaults();
    d.emitters[0].anchor = { type: 'bone', space: 'local', name: 'root', slot: '', x: 0, y: 0, rotation: 0 };
    d.emitters[0].layers.flecks.anchor = { type: 'bone', space: 'local', name: 'tip', slot: '', x: 0, y: 0, rotation: 0 };
    const q = H.compile(d).sample(0.2, poses);
    A.deepEqual(q.emitters[0].layers.halo.origin, { x: 40, y: 20 });
    A.deepEqual(q.emitters[0].layers.flecks.origin, { x: 200, y: 100 });
  });
  test('multiple emitters keep layer identity', () => {
    const d = H.defaults(); d.emitters.push(H.newEmitter('e2', 55));
    d.emitters[1].layers.vapor.enabled = false;
    const q = H.compile(d).sample(0.4);
    A.deepEqual(q.emitters.map(e => e.id), ['emitter-1', 'e2']);
    A.equal(q.emitters[1].layers.vapor.origin !== null, true);
    A.ok(q.flecks.some(v => v.emitterId === 'e2'));
    A.ok(!q.vapor.some(v => v.emitterId === 'e2'));
  });
  test('independent palette per layer', () => {
    const d = H.defaults(); d.palettes.flecks.stops[1].rgba = [255, 0, 0, 1];
    const q = H.compile(d).sample(0.3);
    A.ok(q.flecks.some(v => v.rgba[0] > v.rgba[1]));
    A.ok(q.vapor.every(v => v.rgba[0] === v.rgba[1] || v.rgba[2] > 200));
  });
}
module.exports = { suite };
if (require.main === module) harness();
