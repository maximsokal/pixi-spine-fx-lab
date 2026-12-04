'use strict';
// ICE-03/ELEC-01 Lightning Strike: one-shot pose clock, authoring helpers and session lifecycle.
const path = require('node:path');
const root = path.resolve(__dirname, '..');
function harness() {
  const H = require(path.join(root, 'assets/lightning-strike/src/strike-core.js'));
  const S = require(path.join(root, 'assets/lightning-strike/src/strike-session.js'));
  const U = require(path.join(root, 'assets/lightning-strike/src/strike-authoring.js'));
  const A = require('node:assert/strict'), T = require('node:test');
  const collect = [];
  function test(name, fn) { collect.push([name, fn]); }
  suite(H, S, U, A, test);
  for (const [name, fn] of collect) T.test('strike pose: ' + name, fn);
}
function suite(H, S, U, A, test) {
  const clone = v => JSON.parse(JSON.stringify(v));
  function fake(physics = 0) {
    const calls = { setup: 0, update: 0, resets: 0 };
    const model = {
      skeleton: {
        physicsConstraints: Array.from({ length: physics }, () => ({ reset: () => { calls.resets++; } })),
        setSkin() {}, setSkinByName() {}, setToSetupPose() { calls.setup++; }, time: 0
      },
      state: { clearTracks() {}, setAnimation() {}, getCurrent() { return { trackTime: 0 }; } },
      update(dt) { calls.update++; this.skeleton.time += dt; }, updateLocalTransform() {}, visible: true
    };
    return { asset: { model, animations: ['idle'], skins: [] }, calls, model };
  }
  test('options validate animation, skin, speed and visibility', () => {
    A.deepEqual(S.options({ animation: '', skin: '', speed: 1, visible: true }, null), { animation: '', skin: '', speed: 1, visible: true });
    for (const bad of [{}, { animation: '', skin: '', speed: -1, visible: true }, { animation: '', skin: '', speed: 5, visible: true }, { animation: 1, skin: '', speed: 1, visible: true }, { animation: '', skin: '', speed: 1, visible: 1 }]) A.throws(() => S.options(bad, null), /pose options/);
    A.throws(() => S.options({ animation: 'nope', skin: '', speed: 1, visible: true }, { animations: ['idle'], skins: [] }), /unknown/);
  });
  test('pose is deterministic, caches unchanged options and honours visibility', () => {
    const f = fake(), o = { animation: 'idle', skin: '', speed: 1, visible: true };
    S.pose(f.asset, 0.5, o); const setup = f.calls.setup;
    S.pose(f.asset, 0.5, o); A.equal(f.calls.setup, setup + 1);
    S.pose(f.asset, 0.5, { ...o, visible: false }); A.equal(f.model.visible, false);
    A.throws(() => S.pose(f.asset, -1, o), /pose time/); A.throws(() => S.pose(f.asset, 61, o), /pose time/);
    S.pose(null, 0.5, { animation: '', skin: '', speed: 1, visible: true });
  });
  test('physics advances on authored frames and resets when seeking backwards', () => {
    const f = fake(1), o = { animation: '', skin: '', speed: 1, visible: true };
    S.pose(f.asset, 0.25, o); A.equal(f.calls.update, 16);
    S.pose(f.asset, 0.5, o); A.equal(f.calls.update, 31);
    const resets = f.calls.resets;
    S.pose(f.asset, 0.1, o); A.equal(f.calls.resets, resets + 1);
    const before = f.calls.update;
    S.pose(f.asset, 0.5, { ...o, speed: 2 }); A.ok(f.calls.update - before >= 24);
  });
  test('authoring transport clamps to the one-shot terminal frame', () => {
    const m = H.compile(H.defaults()).meta;
    A.equal(U.seek(-4, m), 0); A.equal(U.seek(99, m), (m.frames - 1) / 60);
    A.equal(U.frame(0.9, m), m.frames - 1);
    A.ok(Math.abs(U.advance(0.2, 0.1, m) - 0.3) < 1e-12);
    A.throws(() => U.seek(NaN, m), /one-shot time\/frames/);
    A.throws(() => U.seek(0, { ...m, loop: true }), /one-shot time\/frames/);
  });
  test('pointer, transform and inverse use the 512 logical plane', () => {
    A.deepEqual(U.pointer(100, 50, { left: 0, top: 0, width: 1024, height: 512 }), { x: 50, y: 50 });
    A.throws(() => U.pointer(1, 1, { left: 0, top: 0, width: 0, height: 10 }), /viewport/);
    const b = { x: 10, y: -5, rotation: 33, scale: 1.7 }, p = U.transform(b, 12, 8), q = U.inverse(b, p.x, p.y);
    A.ok(Math.abs(q.x - 12) < 1e-9 && Math.abs(q.y - 8) < 1e-9);
    A.throws(() => U.inverse({ scale: 0 }, 1, 1), /unresolved anchor/);
  });
  test('bases resolve endpoints and target offsets', () => {
    const d = H.defaults(), ctx = { world: { toLocal: p => p }, model: null };
    A.deepEqual(U.bases(d, 'start', ctx).base, { x: 156, y: 256, rotation: 0, scale: 1 });
    const e = U.bases(d, 'end', ctx);
    A.deepEqual(e.base, { x: 356, y: 256, rotation: 0, scale: 1 });
    A.deepEqual(e.target, { x: 356, y: 256, rotation: 0, scale: 1 });
    A.throws(() => U.bases(d, 'middle', ctx), /unknown endpoint/);
  });
  test('moveAnchor and moveLayer edit immutable presets', () => {
    const d = H.defaults(), ctx = { world: { toLocal: p => p }, model: null };
    const a = U.moveAnchor(d, 'start', 200, 300, ctx);
    A.deepEqual([a.source.x, a.source.y], [200, 300]);
    A.deepEqual([d.source.x, d.source.y], [156, 256]);
    const b = U.moveAnchor(d, 'end', 400, 300, ctx);
    A.deepEqual([b.target.x, b.target.y], [44, 44]);
    const c = U.moveLayer(d, 'impact', 380, 280, ctx);
    A.deepEqual([c.target.layers.impact.x, c.target.layers.impact.y], [24, 24]);
    A.throws(() => U.moveLayer(d, 'nope', 0, 0, ctx), /unknown layer/);
  });
  test('session configures, seeks, validates options and owns lifecycle', async () => {
    class C { constructor() { this.children = []; this.destroyed = false; } addChild(...c) { this.children.push(...c); } destroy() { this.destroyed = true; } }
    const PIXI = { Container: C }, world = new C(), host = new C(), models = new C();
    const rig = fake();
    const loader = { create: async () => ({ model: rig.model, defaultAnimation: 'idle', defaultSkin: '', animations: ['idle'], skins: [], destroy() { this.destroyed = true; } }) };
    const runtime = { createRenderer: ({ settings }) => ({ settings, meta: { frames: settings.durationFrames, loop: false, duration: settings.durationFrames / 60 }, seek: t => ({ t }), destroy() { this.dead = true; }, sample: {}, missing: [], capacityExceeded: [] }) };
    const s = S.createSession({ PIXI, Spine: {}, world, host, behindHost: host, models, loader, runtime });
    A.equal(s.settings.durationFrames, 40);
    A.deepEqual(s.seek(2), { t: 39 / 60 });
    const d = clone(s.settings); d.branchCount = 3; s.configure(d); A.equal(s.settings.branchCount, 3);
    A.deepEqual(s.setOptions({ animation: '', skin: '', speed: 2, visible: false }), { animation: '', skin: '', speed: 2, visible: false });
    A.throws(() => s.setOptions({ animation: 'nope', skin: '', speed: 1, visible: true }), /unknown/);
    const pending = s.replaceSource({ name: 'a' });
    A.throws(() => s.configure(d), /busy/);
    await pending;
    A.equal(models.children.length, 1); A.equal(s.asset.defaultAnimation, 'idle'); A.equal(s.source.name, 'a');
    const prior = s.asset; await s.replaceSource(null);
    A.equal(s.asset, null); A.equal(prior.destroyed, true);
    s.destroy(); A.throws(() => s.seek(0), /destroyed/);
  });
}
module.exports = { suite };
if (require.main === module) harness();
