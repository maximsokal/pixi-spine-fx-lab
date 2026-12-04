'use strict';
// ICE-03 Frost Aura: deterministic pose path plus DOM-free authoring helpers.
const fs = require('node:fs'), path = require('node:path');
const root = path.resolve(__dirname, '..');
function harness() {
  const P = require(path.join(root, 'assets/frost-aura/src/frost-pose.js'));
  const H = require(path.join(root, 'assets/frost-aura/src/frost-core.js'));
  const U = require(path.join(root, 'assets/frost-aura/src/frost-authoring.js'));
  const A = require('node:assert/strict'), T = require('node:test');
  const collect = [];
  function test(name, fn) { collect.push([name, fn]); }
  suite(P, H, U, A, test);
  for (const [name, fn] of collect) T.test('frost pose: ' + name, fn);
}
function suite(P, H, U, A, test) {
  const clone = v => JSON.parse(JSON.stringify(v));
  function fake(physics = 0) {
    const calls = { setup: 0, update: 0, track: [], resets: 0 };
    const model = {
      skeleton: {
        physicsConstraints: Array.from({ length: physics }, () => ({ reset: () => { calls.resets++; } })),
        setSkin() {}, setSkinByName() {}, setToSetupPose() { calls.setup++; }, time: 0
      },
      state: {
        clearTracks() {}, setAnimation(i, name) { calls.track.push(name); },
        getCurrent() { return { trackTime: 0 }; }
      },
      update(dt) { calls.update++; this.skeleton.time += dt; }, updateLocalTransform() {}, visible: true
    };
    const asset = { model }, loader = { anchorPoses: m => ({ 'emitter-1': { x: m.skeleton.time, y: m.visible ? 1 : 0, rotation: 0, scale: 1 } }) };
    return { asset, loader, calls, model };
  }
  test('pose is deterministic and caches unchanged options', () => {
    const f = fake(), o = { animation: 'idle', skin: '', speed: 1, visible: true };
    const a = P.pose(f.asset, 0.5, o, f.loader); const setup = f.calls.setup;
    const b = P.pose(f.asset, 0.5, o, f.loader);
    A.deepEqual(a, b); A.equal(f.calls.setup, setup + 1);
    P.pose(f.asset, 0.5, { ...o, animation: 'run' }, f.loader); A.ok(f.calls.setup > setup + 1);
    A.deepEqual(P.pose(null, 0.5, o, f.loader), {});
  });
  test('pose validates time, speed and option types', () => {
    const f = fake();
    for (const bad of [() => P.pose(f.asset, -1, {}, f.loader), () => P.pose(f.asset, 61, {}, f.loader), () => P.pose(f.asset, 0, { speed: 5 }, f.loader), () => P.pose(f.asset, 0, { speed: NaN }, f.loader), () => P.pose(f.asset, 0, { animation: 1 }, f.loader), () => P.pose(f.asset, 0, { skin: 1 }, f.loader), () => P.pose(f.asset, 0, { visible: 1 }, f.loader)]) A.throws(bad, /Invalid frost aura pose options/);
  });
  test('physics advances on authored frames and resets when seeking backwards', () => {
    const f = fake(1), o = { animation: '', skin: '', speed: 1, visible: true };
    P.pose(f.asset, 0.25, o, f.loader);
    A.equal(f.calls.update, 16);
    const resets = f.calls.resets;
    P.pose(f.asset, 0.5, o, f.loader);
    A.equal(f.calls.update, 31);
    P.pose(f.asset, 0.1, o, f.loader);
    A.equal(f.calls.resets, resets + 1);
    const before = f.calls.update;
    P.pose(f.asset, 0.5, { ...o, speed: 2 }, f.loader);
    A.ok(f.calls.update - before >= 24);
    A.equal(f.calls.resets, resets + 2);
  });
  test('pose visibility reaches the model', () => {
    const f = fake(), o = { animation: '', skin: '', speed: 1, visible: true };
    A.equal(P.pose(f.asset, 0.2, o, f.loader)['emitter-1'].y, 1);
    A.equal(P.pose(f.asset, 0.2, { ...o, visible: false }, f.loader)['emitter-1'].y, 0);
  });
  test('authoring time helpers clamp and loop', () => {
    const loop = H.compile(H.defaults()).meta;
    A.equal(U.seek(-4, loop), 0); A.ok(U.seek(99, loop) < 1);
    A.equal(U.frame(0.9, loop), 54);
    A.ok(Math.abs(U.advance(0.99, 0.02, loop, true) - 0.01) < 1e-9);
    const once = H.compile((() => { const d = H.defaults(); d.mode = 'oneShot'; return d; })()).meta;
    A.equal(U.seek(9, once), (once.frames - 1) / 60);
    A.throws(() => U.seek(NaN, loop), /time\/frames/);
  });
  test('pointer maps viewport to the 512 logical plane', () => {
    A.deepEqual(U.pointer(100, 50, { left: 0, top: 0, width: 1024, height: 512 }), { x: 50, y: 50 });
    A.deepEqual(U.pointer(300, 200, { left: 44, top: 20, width: 512, height: 512 }), { x: 256, y: 180 });
    A.throws(() => U.pointer(1, 1, { left: 0, top: 0, width: 0, height: 10 }), /viewport/);
  });
  test('transform and inverse round-trip under rotation and scale', () => {
    const b = { x: 10, y: -5, rotation: 33, scale: 1.7 };
    const p = U.transform(b, 12, 8), q = U.inverse(b, p.x, p.y);
    A.ok(Math.abs(q.x - 12) < 1e-9 && Math.abs(q.y - 8) < 1e-9);
    A.throws(() => U.inverse({ scale: 0 }, 1, 1), /anchor/);
  });
  test('authoring bases inherit or override anchors per layer', () => {
    const d = H.defaults(), ctx = { world: { toLocal: p => p }, model: null };
    const a = U.bases(d, 'emitter-1', 'halo', ctx);
    A.deepEqual(a.base, { x: 256, y: 256, rotation: 0, scale: 1 });
    d.emitters[0].layers.flecks.x = 10; d.emitters[0].layers.flecks.rotation = 45;
    const b = U.bases(d, 'emitter-1', 'flecks', ctx);
    A.equal(b.layer.rotation, 45);
    A.equal(U.bases(d, 'missing', 'halo', ctx), null); A.equal(U.bases(d, 'emitter-1', 'nope', ctx), null);
  });
  test('session configures, seeks, validates options and owns lifecycle', async () => {
    class C { constructor() { this.children = []; this.destroyed = false; } addChild(...c) { this.children.push(...c); } destroy() { this.destroyed = true; } }
    const PIXI = { Container: C }, world = new C(), host = new C(), models = new C();
    const loader = { anchorPoses: () => ({}), create: async () => ({ model: new C(), defaultAnimation: 'idle', defaultSkin: '', animations: ['idle'], skins: [], destroy() { this.destroyed = true; } }) };
    const runtime = { createRenderer: ({ settings }) => ({ settings, meta: { frames: settings.durationFrames, loop: settings.mode === 'loop', duration: settings.durationFrames / 60 }, seek: t => ({ t }), destroy() { this.dead = true; }, sample: {}, missing: [] }) };
    const pose = { pose: () => ({}) };
    const s = U.createSession({ PIXI, Spine: {}, world, host, behindHost: host, models, loader, runtime, pose });
    A.equal(s.settings.durationFrames, 60);
    A.deepEqual(s.seek(2), { t: 1 - 1e-9 });
    const d = clone(s.settings); d.auraRadius = 120; s.configure(d); A.equal(s.settings.auraRadius, 120);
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
