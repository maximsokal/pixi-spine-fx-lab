'use strict';
// ICE-03 Frost Aura runtime against the real pinned PixiJS and Spine CPU objects (no GPU).
const fs = require('node:fs'), path = require('node:path');
const root = path.resolve(__dirname, '..');
function harness() {
  const read = p => fs.readFileSync(path.join(root, p), 'utf8');
  const A = require('node:assert/strict'), T = require('node:test');
  const collect = [];
  function test(name, fn) { collect.push([name, fn]); }
  suite(read, A, test);
  for (const [name, fn] of collect) T.test('frost runtime: ' + name, fn);
}
function suite(read, A, test) {
  const fx = 'assets/frost-aura/src/', shared = 'assets/template/src/', vendor = 'assets/template/vendor/';
  const doc = { createElement: () => ({ style: {}, getContext: () => null }), createElementNS: () => ({ style: {} }) }, win = {};
  const P = new Function('navigator', 'document', 'window', 'self', read(vendor + 'pixi-8.22.0.min.js') + '\nreturn PIXI;')({ userAgent: 'Chromium', platform: 'Linux' }, doc, win, win); win.PIXI = P;
  const Sp = new Function('PIXI', 'window', 'self', 'require', read(vendor + 'spine-pixi-v8-4.2.120.min.js') + '\nreturn spine;')(P, win, win, n => { if (n === 'pixi.js') return P; throw Error(n); });
  const mods = {};
  for (const p of [...['curve', 'spacing', 'path', 'color', 'motion'].map(n => shared + n + '-core.js'), ...['core', 'anchors', 'runtime'].map(n => fx + 'frost-' + n + '.js')]) {
    const m = { exports: {} };
    new Function('module', 'require', read(p))(m, n => { const k = n.split('/').at(-1); if (!Object.hasOwn(mods, k)) throw Error(n); return mods[k]; });
    mods[p.split('/').at(-1)] = m.exports;
  }
  const H = mods['frost-core.js'], An = mods['frost-anchors.js'], R = mods['frost-runtime.js'];
  const near = (a, b, e = 1e-5) => A.ok(Math.abs(a - b) <= e, a + ' != ' + b);
  const at = (type, name = '', slot = '', space = 'local', x = 0, y = 0, rotation = 0) => ({ type, name, slot, space, x, y, rotation });
  function scene(rig = false) {
    const camera = new P.Container(), world = new P.Container(), behindHost = new P.Container(), host = new P.Container();
    camera.addChild(world); world.addChild(behindHost);
    let model = null;
    if (rig) {
      const data = { skeleton: { spine: '4.2.43' }, bones: [{ name: 'root', x: 8, y: 12 }, { name: 'weapon', parent: 'root', x: 20, y: 3, rotation: 25, scaleX: 1.5, scaleY: .7 }], slots: [{ name: 'impact', bone: 'weapon', attachment: 'tip' }], skins: [{ name: 'default', attachments: { impact: { tip: { type: 'point', x: 12, y: 5 } } } }], animations: { idle: {} } };
      model = new Sp.Spine({ skeletonData: new Sp.SkeletonJson({ newPointAttachment: (skin, name) => new Sp.PointAttachment(name) }).readSkeletonData(data), autoUpdate: false });
      world.addChild(model); model.skeleton.setSkinByName('default'); model.skeleton.setToSetupPose(); model.update(0); model.position.set(15, 30); model.rotation = .4; model.scale.set(1.2, 1.2);
    }
    world.addChild(host);
    return { camera, world, behindHost, host, model, Spine: Sp };
  }
  const create = (s, d = H.defaults()) => R.createRenderer({ ...s, PIXI: P, settings: d });
  const views = g => g.children.flatMap(v => v.children.flatMap(v => v.children));
  const all = f => [...views(f.owned.behind), ...views(f.owned.front)];
  const nodes = (f, k, order, id = 'emitter-1') => f.owned[order].children.find(x => x.label === k).children.find(x => x.label === id + ':' + k)?.children ?? [];
  test('real native batch, PMA halo texture, sprite masks and fixed buffers', () => {
    const s = scene(), d = H.defaults();
    for (const p of Object.values(d.palettes)) p.stops[0].rgba = [100, 50, 25, .5];
    const f = create(s, d);
    try {
      A.equal(P.VERSION, '8.22.0');
      const q = f.seek(.2), halo = nodes(f, 'halo', 'behind')[0], flecks = nodes(f, 'flecks', 'front'), vapor = nodes(f, 'vapor', 'behind');
      A.ok(halo instanceof P.Mesh && halo.geometry instanceof P.MeshGeometry);
      A.equal(halo.texture.source.alphaMode, 'premultiplied-alpha');
      let offset = 0, index = 0;
      for (let i = 0; i < q.halo.length; i++) {
        const p = q.halo[i], n = p.positions.length / 2, [r, g, b, a] = p.rgba;
        A.deepEqual([...halo.geometry.positions.slice(offset * 2, (offset + n) * 2)], [...Float32Array.from(p.positions)]);
        A.deepEqual([...halo.geometry.indices.slice(index, index + p.indices.length)], p.indices.map(x => x + offset));
        near(halo.geometry.uvs[offset * 2], (i + .5) / halo.texture.source.width); offset += n; index += p.indices.length;
      }
      A.equal(q.halo.length, 2);
      A.ok(halo.geometry.indices.slice(index).every(x => x === 0));
      const tex = halo.texture.source, data = tex.resource, w = tex.width, h = tex.height;
      A.equal(h, 16); A.equal(w, 2); A.equal(data[3], 0); A.equal(data[((h - 1) * w) * 4 + 3], 0); A.ok(data[(Math.floor(h / 2) * w) * 4 + 3] > 0);
      const [hr, hg, hb, ha] = q.halo[1].rgba;
      for (let y = 0; y < h; y++) A.deepEqual([...data.slice((y * w + 1) * 4, (y * w + 2) * 4)], [Math.round(hr * ha), Math.round(hg * ha), Math.round(hb * ha), Math.round(255 * ha)]);
      A.ok(flecks.every(v => v instanceof P.Sprite) && vapor.every(v => v instanceof P.Sprite));
      A.equal(flecks.filter(v => v.visible).length, q.flecks.length); A.equal(vapor.filter(v => v.visible).length, q.vapor.length);
      const mask = flecks[0].texture.source.resource;
      A.equal(mask[3], 0); A.ok(mask[(32 * 64 + 32) * 4 + 3] > 200); A.ok(mask.every((v, i) => i % 4 === 3 || v === mask[i - i % 4 + 3]));
      const objects = all(f), buffers = [halo.geometry.positions, halo.geometry.uvs, halo.geometry.indices, halo.texture.source.resource], count = f.allocated;
      for (let i = 0; i < 140; i++) f.seek((i % 60) / 60);
      A.equal(f.allocated, count); A.deepEqual(all(f), objects);
      A.equal(halo.geometry.positions, buffers[0]); A.equal(halo.geometry.uvs, buffers[1]); A.equal(halo.geometry.indices, buffers[2]); A.equal(halo.texture.source.resource, buffers[3]);
      A.ok(f.allocatedViews < f.allocated); A.equal(f.allocatedVertices, f.meta.vertexBound);
      for (const v of all(f)) A.ok([v.x, v.y, v.scale.x, v.alpha].every(Number.isFinite));
    } finally { f.destroy(); s.camera.destroy({ children: true }); }
  });
  test('actual Spine bone/slot/attachment anchors, camera cancellation, per-layer offsets', () => {
    const s = scene(true);
    try {
      const b = s.model.skeleton.findBone('weapon'), base = An.resolve(at('bone', 'weapon'), s);
      A.ok(base);
      const p = s.world.toLocal({ x: b.worldX, y: b.worldY }, s.model), x = s.world.toLocal({ x: b.worldX + b.a, y: b.worldY + b.c }, s.model);
      near(base.x, p.x); near(base.y, p.y); near(base.scale, Math.hypot(x.x - p.x, x.y - p.y)); near(base.rotation, Math.atan2(x.y - p.y, x.x - p.x) * 180 / Math.PI);
      const local = An.resolve(at('bone', 'weapon', '', 'local', 4, 7, 15), s), oracle = s.world.toLocal({ x: b.worldX + b.a * 4 + b.b * 7, y: b.worldY + b.c * 4 + b.d * 7 }, s.model);
      near(local.x, oracle.x); near(local.y, oracle.y); near(local.rotation, base.rotation + 15);
      const w = An.resolve(at('bone', 'weapon', '', 'world', 4, 7), s);
      near(w.x, base.x + 4); near(w.y, base.y + 7);
      A.deepEqual(An.resolve(at('slot', 'impact'), s), base);
      const tip = An.resolve(at('attachment', 'tip', 'impact'), s), v = s.model.skeleton.findSlot('impact').getAttachment().computeWorldPosition(b, { x: 0, y: 0 }), q = s.world.toLocal(v, s.model);
      near(tip.x, q.x); near(tip.y, q.y);
      s.camera.position.set(180, 90); s.camera.rotation = .6; s.camera.scale.set(2.5);
      const after = An.resolve(at('bone', 'weapon'), s);
      near(after.x, base.x); near(after.y, base.y); near(after.rotation, base.rotation); near(after.scale, base.scale);
      A.equal(An.resolve(at('bone', 'missing'), s), null);
      b.active = false; A.equal(An.resolve(at('slot', 'impact'), s), null);
      A.throws(() => An.resolve(at('inherit'), s), /inherit resolved by core/);
    } finally { s.camera.destroy({ children: true }); }
  });
  test('missing attachment hides only its layer, offsets rotate, rollback and ownership', () => {
    const s = scene(true), d = H.defaults(), e = d.emitters[0];
    e.anchor = at('attachment', 'tip', 'impact'); e.layers.halo.x = 7;
    const f = create(s, d);
    try {
      const q = f.seek(.2), p = An.resolve(e.anchor, s);
      near(q.emitters[0].layers.halo.origin.x, p.x + Math.cos(p.rotation * Math.PI / 180) * 7 * p.scale);
      s.model.position.x += 30; const moved = f.seek(.2);
      near(moved.emitters[0].layers.halo.origin.x, q.emitters[0].layers.halo.origin.x + 30);
      s.model.skeleton.findSlot('impact').setAttachment(null);
      const missing = f.seek(.2);
      A.deepEqual(f.missing, ['emitter-1:halo', 'emitter-1:flecks', 'emitter-1:vapor']);
      A.equal(missing.halo.length + missing.flecks.length + missing.vapor.length, 0);
      A.ok(nodes(f, 'halo', 'behind').every(v => !v.visible));
      f.setModel(null); A.ok(f.sample.flecks.length === 0);
      const world = H.defaults(); world.emitters[0].anchor = at('world', '', '', 'world', 200, 300); f.configure(world);
      A.deepEqual(f.sample.emitters[0].layers.halo.origin, { x: 200, y: 300 });
      const bad = H.defaults(); bad.auraRadius = 5; const old = f.owned;
      A.throws(() => f.configure(bad)); A.equal(f.owned.front, old.front);
      s.host.position.set(1, 0); A.throws(() => f.seek(.2), /logical world plane/); s.host.position.set(0, 0);
      const fresh = H.defaults(); fresh.mode = 'oneShot'; const objects = all(f); f.configure(fresh);
      A.ok(old.front.destroyed && old.behind.destroyed); A.ok(objects.every(v => v.destroyed));
      f.seek(59 / 60); A.equal(all(f).filter(v => v.visible).length, 0); f.seek(.2); A.ok(all(f).some(v => v.visible));
      f.destroy(); f.destroy(); A.equal(s.host.children.length, 0); A.throws(() => f.seek(0));
    } finally { f.destroy(); s.camera.destroy({ children: true }); }
  });
  test('backend selection rejects silent mismatches and reports explicit fallback', async () => {
    const apps = [];
    class GL2 {}
    class App { constructor() { apps.push(this); } async init(o) { this.options = o; this.renderer = o.preference === 'webgpu' ? { gl: new GL2() } : { gl: o.preferWebGLVersion === 2 ? new GL2() : {} }; } destroy() { this.dead = true; } }
    const opts = { PIXI: { Application: App }, backend: 'webgpu', GL2 };
    const f = await R.initApplication(opts);
    A.equal(f.requested, 'webgpu'); A.equal(f.actual, 'webgl2'); A.equal(f.fallback, true); A.ok(apps[0].dead); A.equal(apps.length, 2);
    await A.rejects(() => R.initApplication({ ...opts, allowFallback: false }), /requested webgpu/); A.ok(apps.at(-1).dead);
    const webgl = await R.initApplication({ ...opts, backend: 'webgl1' });
    A.equal(webgl.actual, 'webgl1'); A.equal(webgl.fallback, false);
    A.equal(R.actualBackend({ gpu: { device: {} } }, GL2), 'webgpu'); A.equal(R.actualBackend({}, GL2), 'unsupported');
  });
}
module.exports = { suite };
if (require.main === module) harness();
