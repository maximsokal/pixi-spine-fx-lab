'use strict';
const A = require('node:assert/strict'), { test } = require('node:test');
const S = require('../assets/template/src/scene-core.js');
const T = require('../assets/template/src/scene-timeline.js');
const C = require('../assets/template/src/clip-core.js');
const P = require('../assets/template/src/scene-preview.js');

const VIEWPORT = { width: 128, height: 96 };
const ctx = () => S.createContext({ viewport: VIEWPORT });
const base = (id, kind, extra = {}) => ({
  id, kind,
  assetRef: `assets/${id}.png`,
  space: 'world',
  transform: { x: 40, y: 40, scale: 1, rotation: 0 },
  opacity: 1, visible: true, zOrder: 0, blend: 'normal',
  ...extra
});
const ANCHORS = [{ type: 'bone', name: 'root' }];
const approx = (actual, expected, message) => A.ok(Math.abs(actual - expected) <= 1e-9, message || `${actual} != ${expected}`);

// One context covering every composed layer kind with distinct marker positions so
// raster colours never fully occlude each other.
function buildScene() {
  let c = ctx();
  c = S.addLayer(c, base('bg', 'background', { zOrder: 0, assetRef: 'bg/sky.png', transform: { x: 64, y: 48, scale: 1, rotation: 0 } }));
  c = S.addLayer(c, base('hero', 'spine-skeleton', {
    zOrder: 1, spineRef: 'hero.json', space: 'spine', anchor: { type: 'bone', name: 'root' },
    transform: { x: 20, y: 20, scale: 1, rotation: 0 }
  }));
  c = S.addLayer(c, base('fire', 'fx-emitter-instance', {
    zOrder: 2, fxPresetRef: 'preset:fire', transform: { x: 104, y: 20, scale: 1, rotation: 0 }
  }));
  c = S.addLayer(c, base('walk', 'spritesheet-clip', {
    zOrder: 3, playback: { clipId: 'walk', time: 0, direction: 'forward', playing: true },
    transform: { x: 20, y: 76, scale: 1, rotation: 0 }
  }));
  return c;
}
function buildTimeline() {
  let t = T.createTimeline({ durationSeconds: 10, fps: 60 });
  t = T.addTrack(t, { id: 'bg', kind: 'background' });
  t = T.addTrack(t, { id: 'ev', kind: 'event' });
  t = T.addTrack(t, { id: 'fx', kind: 'fx-instance' });
  t = T.addTrack(t, { id: 'sheet', kind: 'spritesheet' });
  t = T.addTrack(t, { id: 'sp', kind: 'spine-instance' });
  t = T.addClip(t, 'bg', { id: 'sky', start: 0, end: 10, assetRef: 'bg/sky.png' });
  t = T.addClip(t, 'sp', { id: 'hero', start: 0, end: 10, spineRef: 'hero.json', offset: 0.5, speed: 1 });
  // offset 2 with speed 2 wraps at t=5 ((5-2)*2 + 2 = 8 -> 0) inside the active span.
  t = T.addClip(t, 'fx', { id: 'fire', start: 2, end: 6, fxRef: 'preset:fire', offset: 2, speed: 2, loop: true, endBehavior: 'loop' });
  t = T.addClip(t, 'sheet', { id: 'walk', start: 0, end: 10, clipRef: 'walk', offset: 0, speed: 1, loop: true });
  t = T.addClip(t, 'ev', { id: 'start', start: 0, end: 0, name: 'start' });
  t = T.addClip(t, 'ev', { id: 'hit', start: 2, end: 2, name: 'hit' });
  t = T.addClip(t, 'ev', { id: 'zap', start: 2, end: 2, name: 'zap' });
  t = T.addClip(t, 'ev', { id: 'boom', start: 5, end: 5, name: 'boom' });
  return t;
}
const compose = (over = {}) => P.composeFrame({
  context: buildScene(), timeline: buildTimeline(), tSeconds: 3, anchors: ANCHORS, ...over
});
const byId = (frame, id) => frame.layers.find(layer => layer.id === id);

test('composeFrame orders layers by zOrder and never drops a layer', () => {
  let c = ctx();
  c = S.addLayer(c, base('late', 'static-image', { zOrder: 9 }));
  c = S.addLayer(c, base('early', 'static-image', { zOrder: 1 }));
  c = S.addLayer(c, base('middle', 'static-image', { zOrder: 5 }));
  const frame = P.composeFrame({ context: c, timeline: T.createTimeline({ durationSeconds: 1 }), tSeconds: 0 });
  A.deepEqual(frame.layers.map(layer => layer.id), ['early', 'middle', 'late']);
  A.deepEqual(frame.layers.map(layer => layer.zIndex), [1, 5, 9]);
  A.equal(frame.t, 0);
  A.ok(Object.isFrozen(frame) && Object.isFrozen(frame.layers) && Object.isFrozen(frame.events) && Object.isFrozen(frame.diagnostics));
  A.ok(frame.layers.every(Object.isFrozen));

  const missing = P.composeFrame({ context: buildScene(), timeline: buildTimeline(), tSeconds: 3, anchors: [] });
  A.equal(missing.layers.length, buildScene().layers.length, 'hidden layers stay in the frame description');
});

test('composeFrame maps context time per layer domain (t_fx, t_spine, t_sheet)', () => {
  const frame = compose();
  approx(byId(frame, 'fire').sourceTime, 4, '(3-2)*2 + offset 2');
  approx(byId(frame, 'hero').sourceTime, 3.5, 'offset 0.5 + elapsed 3');
  approx(byId(frame, 'walk').sourceTime, 3);
  approx(byId(frame, 'bg').sourceTime, 3);
  A.equal(byId(frame, 'fire').visible, true);
  A.equal(frame.diagnostics.filter(d => d.code === 'no-active-clip').length, 0);
});

test('time mapping follows each layer and clipFrame wraps at the clip duration', () => {
  approx(byId(compose({ tSeconds: 4.9 }), 'fire').sourceTime, 7.8, '2 + (4.9-2)*2');
  approx(byId(compose({ tSeconds: 5.999 }), 'fire').sourceTime, 9.998, 'a looped clip approaches offset + span');

  const clips = { walk: C.defineClip({ id: 'walk', frames: [0, 1, 2, 3], fps: 4, loop: true }) };
  A.equal(byId(compose({ tSeconds: 0.9, clips }), 'walk').clipFrame, 3);
  A.equal(byId(compose({ tSeconds: 1.0, clips }), 'walk').clipFrame, 0, 'clip frame wraps at its own duration');
  A.equal(byId(compose({ tSeconds: 3 }), 'walk').clipFrame, null, 'no clip metadata means no clipFrame');
});

test('events fire exactly at their context time and once per frame step', () => {
  const events = t => compose({ tSeconds: t }).events;
  A.deepEqual(events(0), [{ name: 'start', trackId: 'ev', clipId: 'start' }]);
  A.deepEqual(events(1.99), []);
  A.deepEqual(events(2), [
    { name: 'hit', trackId: 'ev', clipId: 'hit' },
    { name: 'zap', trackId: 'ev', clipId: 'zap' }
  ]);
  A.deepEqual(events(2 + 1 / 60), [], 'a marker does not fire twice on the next frame');
  A.deepEqual(events(5), [{ name: 'boom', trackId: 'ev', clipId: 'boom' }]);
  A.deepEqual(events(5.5), []);
});

test('a missing anchor hides only that layer, with a diagnostic and no raster pixel', () => {
  let c = ctx();
  c = S.addLayer(c, base('hero', 'spine-skeleton', {
    zOrder: 0, spineRef: 'hero.json', space: 'spine', anchor: { type: 'bone', name: 'root' }
  }));
  let t = T.createTimeline({ durationSeconds: 5 });
  t = T.addTrack(t, { id: 'sp', kind: 'spine-instance' });
  t = T.addClip(t, 'sp', { id: 'hero', start: 0, end: 5, spineRef: 'hero.json' });

  const withAnchor = P.composeFrame({ context: c, timeline: t, tSeconds: 1, anchors: ANCHORS });
  const without = P.composeFrame({ context: c, timeline: t, tSeconds: 1, anchors: [] });
  A.equal(byId(withAnchor, 'hero').visible, true);
  A.equal(byId(without, 'hero').visible, false);
  A.equal(byId(without, 'hero').diagnostic, 'missing-anchor:root');
  A.ok(without.diagnostics.some(d => d.layerId === 'hero' && d.code === 'missing-anchor'));
  A.equal(without.layers.length, 1, 'the layer is reported, never dropped');

  const rasterWith = P.rasterFrame(withAnchor, { width: 128, height: 96 });
  const rasterWithout = P.rasterFrame(without, { width: 128, height: 96 });
  A.ok(P.colorsOf(rasterWith).includes('#40c0a0ff'));
  A.deepEqual(P.colorsOf(rasterWithout), []);
  A.equal(P.countNonTransparent(rasterWithout), 0);
  A.ok(P.countNonTransparent(rasterWith) > 0);
});

test('composeFrame and rasterFrame are deterministic for identical inputs', () => {
  const opts = { context: buildScene(), timeline: buildTimeline(), tSeconds: 3, anchors: ANCHORS };
  const a = P.composeFrame(opts), b = P.composeFrame(opts);
  A.deepEqual(a, b);
  A.equal(JSON.stringify(a), JSON.stringify(b));
  const ra = P.rasterFrame(a, { width: 128, height: 96 });
  const rb = P.rasterFrame(b, { width: 128, height: 96 });
  A.deepEqual(ra.data, rb.data);
  A.equal(Buffer.from(ra.data).toString('hex'), Buffer.from(rb.data).toString('hex'));
});

test('rasterFrame draws one deterministic marker colour per layer kind', () => {
  const raster = P.rasterFrame(compose(), { width: 128, height: 96 });
  A.equal(raster.width, 128);
  A.equal(raster.height, 96);
  A.equal(raster.data.length, 128 * 96 * 4);
  const colors = P.colorsOf(raster);
  for (const hex of ['#204060ff', '#40c0a0ff', '#ff8020ff', '#ff40a0ff']) A.ok(colors.includes(hex), hex);
  A.equal(P.countNonTransparent(raster), 128 * 96, 'the background marker covers the viewport');
});

test('layer opacity is applied to the raster alpha channel', () => {
  const frameAt = opacity => {
    let c = ctx();
    c = S.addLayer(c, base('logo', 'static-image', { zOrder: 0, opacity, transform: { x: 16, y: 16, scale: 1, rotation: 0 } }));
    return P.composeFrame({ context: c, timeline: T.createTimeline({ durationSeconds: 1 }), tSeconds: 0 });
  };
  const opaque = P.colorsOf(P.rasterFrame(frameAt(1), { width: 32, height: 32 }));
  const half = P.colorsOf(P.rasterFrame(frameAt(0.5), { width: 32, height: 32 }));
  A.ok(opaque.includes('#8080ffff'));
  A.ok(half.includes('#8080ff80'));
  A.ok(!half.includes('#8080ffff'));
});

test('changedPixels detects raster changes between two times', () => {
  let c = ctx();
  c = S.addLayer(c, base('fire', 'fx-emitter-instance', {
    zOrder: 0, fxPresetRef: 'preset:fire', transform: { x: 32, y: 32, scale: 1, rotation: 0 }
  }));
  let t = T.createTimeline({ durationSeconds: 10 });
  t = T.addTrack(t, { id: 'fx', kind: 'fx-instance' });
  t = T.addClip(t, 'fx', { id: 'fire', start: 2, end: 6, fxRef: 'preset:fire' });
  const at = seconds => P.rasterFrame(
    P.composeFrame({ context: c, timeline: t, tSeconds: seconds }), { width: 64, height: 64 });

  const before = at(1), during = at(3), again = at(3);
  const hidden = P.composeFrame({ context: c, timeline: t, tSeconds: 1 });
  A.equal(hidden.layers[0].visible, false);
  A.equal(hidden.layers[0].diagnostic, 'no-active-clip:fire');
  A.ok(hidden.diagnostics.some(d => d.code === 'no-active-clip' && d.layerId === 'fire'));
  A.ok(P.changedPixels(before, during) > 0);
  A.equal(P.changedPixels(during, again), 0);
  A.equal(P.changedPixels(before, before), 0);
  A.throws(() => P.changedPixels(before, P.rasterFrame(
    P.composeFrame({ context: c, timeline: t, tSeconds: 3 }), { width: 32, height: 32 })), /dimension/);
});

test('spine anchor transforms compose into the world-resolved layer transform', () => {
  let c = ctx();
  c = S.addLayer(c, base('hero', 'spine-skeleton', {
    zOrder: 0, spineRef: 'hero.json', space: 'spine', anchor: { type: 'bone', name: 'root' },
    transform: { x: 10, y: 5, scale: 1.5, rotation: 2 }
  }));
  const t = T.createTimeline({ durationSeconds: 5 });
  const plain = P.composeFrame({ context: c, timeline: t, tSeconds: 0, anchors: ['root'] });
  A.deepEqual(byId(plain, 'hero').transform, { x: 10, y: 5, scale: 1.5, rotation: 2 });
  const anchored = P.composeFrame({
    context: c, timeline: t, tSeconds: 0,
    anchors: [{ type: 'bone', name: 'root', transform: { x: 100, y: 50, scale: 2, rotation: 0 } }]
  });
  A.deepEqual(byId(anchored, 'hero').transform, { x: 120, y: 60, scale: 3, rotation: 2 });
});

test('invalid inputs are rejected before producing a frame or raster', () => {
  const c = ctx(), t = T.createTimeline({ durationSeconds: 10 });
  A.throws(() => P.composeFrame(), /FX-SCENE/);
  A.throws(() => P.composeFrame({}), /missing context/);
  A.throws(() => P.composeFrame({ context: c, timeline: t }), /missing tSeconds/);
  A.throws(() => P.composeFrame({ context: c, timeline: t, tSeconds: 0, extra: 1 }), /unexpected field/);
  A.throws(() => P.composeFrame({ context: c, timeline: t, tSeconds: -1 }), /invalid tSeconds/);
  A.throws(() => P.composeFrame({ context: c, timeline: t, tSeconds: 11 }), /FX-SCENE/);
  A.throws(() => P.composeFrame({ context: null, timeline: t, tSeconds: 0 }), /FX-SCENE/);
  A.throws(() => P.composeFrame({ context: c, timeline: null, tSeconds: 0 }), /FX-SCENE/);
  A.throws(() => P.composeFrame({ context: c, timeline: t, tSeconds: 0, anchors: 'root' }), /FX-SCENE/);
  A.throws(() => P.composeFrame({ context: c, timeline: t, tSeconds: 0, clips: [] }), /invalid clips/);

  const frame = P.composeFrame({ context: c, timeline: t, tSeconds: 0 });
  A.throws(() => P.rasterFrame(null, { width: 4, height: 4 }), /invalid frame/);
  A.throws(() => P.rasterFrame(frame, { width: 0, height: 4 }), /invalid raster width/);
  A.throws(() => P.rasterFrame(frame, { width: 4 }), /invalid raster height/);
  A.throws(() => P.rasterFrame(frame, { width: 4, height: 4, extra: 1 }), /unexpected field/);
  A.throws(() => P.rasterFrame(frame, { width: 9000, height: 9000 }), /raster budget/);
  A.throws(() => P.countNonTransparent(null), /invalid raster/);
  A.throws(() => P.colorsOf({ width: 1, height: 1, data: [0, 0, 0, 0] }), /invalid raster data/);
});
