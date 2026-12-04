'use strict';
// ICE-03/ELEC-01 Lightning Strike: three independently toggleable layers with their own origin, timing and seed.
const path = require('node:path');
const root = path.resolve(__dirname, '..');
function harness() {
  const H = require(path.join(root, 'assets/lightning-strike/src/strike-core.js'));
  const A = require('node:assert/strict'), T = require('node:test');
  const collect = [];
  function test(name, fn) { collect.push([name, fn]); }
  suite(H, A, test);
  for (const [name, fn] of collect) T.test('strike layers: ' + name, fn);
}
function suite(H, A, test) {
  const sample = (mutate = () => {}, t = 10 / 60, poses) => { const d = H.defaults(); mutate(d, d.target, d.target.layers); return H.compile(d).sample(t, poses); };
  const count = q => Object.fromEntries(H.LAYERS.map(k => [k, q[k].length]));
  test('default layers keep Blueprint order and palette bindings', () => {
    const d = H.defaults();
    A.deepEqual([...H.LAYERS], ['bolt', 'branches', 'impact']);
    for (const k of H.LAYERS) {
      A.equal(d.target.layers[k].enabled, true); A.equal(d.target.layers[k].visible, true); A.equal(d.target.layers[k].opacity, 1);
      A.equal(d.target.layers[k].order, 'front'); A.equal(d.palettes[k].domain, 'particleAge');
    }
    A.deepEqual(d.palettes.bolt.stops.map(s => s.rgba), [[255, 255, 255, 1], [168, 233, 255, .9], [70, 105, 255, .8]]);
    const q = sample();
    A.ok(q.bolt.length && q.branches.length && q.impact.length);
  });
  test('each layer toggles independently', () => {
    const base = count(sample());
    for (const k of H.LAYERS) {
      const c = count(sample((d, t, l) => { l[k].enabled = false; }));
      A.equal(c[k], 0, k);
      for (const other of H.LAYERS) if (other !== k) A.equal(c[other], base[other], k + ' -> ' + other);
      A.equal(count(sample((d, t, l) => { l[k].visible = false; }))[k], 0);
      A.equal(count(sample((d, t, l) => { l[k].opacity = 0; }))[k], 0);
    }
    A.deepEqual(count(sample((d, t, l) => { for (const k of H.LAYERS) l[k].enabled = false; })), { bolt: 0, branches: 0, impact: 0 });
  });
  test('layer XY origin translates only that layer', () => {
    const a = sample(), b = sample((d, t, l) => { l.impact.x = 12; l.impact.y = -7; });
    A.deepEqual(b.bolt, a.bolt); A.deepEqual(b.branches, a.branches);
    A.equal(b.impact.length, a.impact.length);
    A.ok(Math.abs(b.impact[0].x - (a.impact[0].x + 12)) < 1e-9); A.ok(Math.abs(b.impact[0].y - (a.impact[0].y - 7)) < 1e-9);
    const c = sample((d, t, l) => { l.bolt.x = 4; });
    A.deepEqual(c.impact.map(v => [v.x, v.y]), a.impact.map(v => [v.x, v.y]));
  });
  test('layer delay shifts only that layer', () => {
    const base = sample(), shifted = sample((d, t, l) => { l.branches.delayFrames = 8; });
    A.deepEqual(shifted.bolt, base.bolt); A.deepEqual(shifted.impact, base.impact); A.notDeepEqual(shifted.branches, base.branches);
    A.deepEqual(shifted, sample((d, t, l) => { l.branches.delayFrames = 8; }));
  });
  test('layer seed changes only that layer', () => {
    // Branch arcs sit on the bolt path, so the bolt seed intentionally moves both.
    const a = sample((d, t, l) => { l.bolt.seed = 123; }), b = sample((d, t, l) => { l.bolt.seed = 124; });
    A.deepEqual(a.impact, b.impact); A.notDeepEqual(a.bolt, b.bolt);
    const base = sample(), c = sample((d, t, l) => { l.branches.seed = 9; });
    A.deepEqual(c.bolt, base.bolt); A.deepEqual(c.impact, base.impact); A.notDeepEqual(c.branches, base.branches);
  });
  test('blend and order pass through to primitives', () => {
    const q = sample((d, t, l) => { l.bolt.blend = 'normal'; l.impact.order = 'behind'; });
    A.ok(q.bolt.every(v => v.blend === 'normal')); A.ok(q.impact.every(v => v.order === 'behind'));
  });
  test('target offset and disabled target gate every layer', () => {
    const q = sample((d, t) => { t.x = 40; t.y = 10; });
    A.deepEqual(q.end, { x: 396, y: 266, rotation: 0, scale: 1 });
    const off = sample((d, t) => { t.enabled = false; });
    A.deepEqual(count(off), { bolt: 0, branches: 0, impact: 0 }); A.equal(off.end, null);
  });
  test('independent palette per layer', () => {
    const d = H.defaults(); d.palettes.branches.stops.forEach(s => { s.rgba = [255, 0, 0, 1]; });
    const q = H.compile(d).sample(10 / 60);
    A.ok(q.branches.every(v => v.rgba[0] === 255 && v.rgba[1] === 0));
    A.ok(q.bolt.every(v => v.rgba[2] >= 0));
  });
}
module.exports = { suite };
if (require.main === module) harness();
