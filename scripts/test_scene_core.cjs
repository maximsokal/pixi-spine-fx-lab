'use strict';
const A = require('node:assert/strict'), { test } = require('node:test');
const S = require('../assets/template/src/scene-core.js');

const VIEWPORT = { width: 1280, height: 720 };
const ctx = (extra = {}) => S.createContext({ viewport: VIEWPORT, ...extra });
const base = (extra = {}) => ({
  id: 'layer-1',
  kind: 'static-image',
  assetRef: 'assets/hero.png',
  space: 'world',
  transform: { x: 10, y: 20, scale: 1, rotation: 0 },
  opacity: 1,
  visible: true,
  zOrder: 0,
  blend: 'normal',
  ...extra
});
const approx = (actual, expected, eps = 1e-12) => A.ok(Math.abs(actual - expected) <= eps, `${actual} != ${expected}`);

test('createContext builds a versioned, frozen context with deterministic identity', () => {
  const c = ctx();
  A.equal(c.schemaVersion, 1);
  A.equal(c.revision, 0);
  A.deepEqual(c.viewport, VIEWPORT);
  A.equal(c.backgroundRef, null);
  A.equal(c.timelineRef, null);
  A.deepEqual(c.layers, []);
  A.equal(c.provenance.generator, 'FxScene');
  A.equal(c.provenance.format, 'scene-context');
  A.ok(Object.isFrozen(c) && Object.isFrozen(c.layers) && Object.isFrozen(c.provenance) && Object.isFrozen(c.viewport));
  const again = ctx();
  A.equal(again.contextId, c.contextId, 'same input produces the same deterministic context ID');
  A.notEqual(ctx({ viewport: { width: 800, height: 600 } }).contextId, c.contextId);
  A.equal(ctx({ contextId: 'scene-a' }).contextId, 'scene-a');
  A.equal(ctx({ backgroundRef: 'bg/sky.png' }).backgroundRef, 'bg/sky.png');
  A.deepEqual(
    ctx({ provenance: { source: 'editor', label: 'boss fight' } }).provenance,
    { generator: 'FxScene', format: 'scene-context', source: 'editor', label: 'boss fight' }
  );
  A.throws(() => S.createContext({}), /FX-SCENE/);
  A.throws(() => S.createContext({ viewport: { width: 0, height: 10 } }), /FX-SCENE/);
  A.throws(() => S.createContext({ viewport: { width: 10, height: 10 }, unknown: 1 }), /unexpected field/);
});

test('addLayer/updateLayer/removeLayer/reorderLayers maintain IDs, zOrder and revision', () => {
  let c = ctx();
  c = S.addLayer(c, base());
  A.equal(c.revision, 1);
  A.equal(c.layers.length, 1);
  const [l] = c.layers;
  A.equal(l.id, 'layer-1');
  A.deepEqual(l.transform, { x: 10, y: 20, scale: 1, rotation: 0 });
  A.equal(l.blend, 'normal');
  A.ok(Object.isFrozen(l) && Object.isFrozen(l.transform));
  c = S.addLayer(c, base({ id: 'layer-2', zOrder: 5, opacity: 0.25 }));
  A.equal(c.revision, 2);
  A.deepEqual(c.layers.map(x => x.id), ['layer-1', 'layer-2']);
  A.throws(() => S.updateLayer(c, 'layer-2', { zOrder: 0 }), /duplicate zOrder/);
  c = S.updateLayer(c, 'layer-1', { transform: { x: 99 }, opacity: 0.5, visible: false });
  A.equal(c.revision, 3);
  const l1 = c.layers.find(x => x.id === 'layer-1');
  A.deepEqual(l1.transform, { x: 99, y: 20, scale: 1, rotation: 0 });
  A.equal(l1.opacity, 0.5);
  A.equal(l1.visible, false);
  A.throws(() => S.reorderLayers(c, ['layer-1']), /reorder requires every layer ID/);
  A.throws(() => S.reorderLayers(c, ['layer-1', 'layer-1']), /duplicate layer ID in reorder/);
  A.throws(() => S.reorderLayers(c, ['layer-1', 'ghost']), /reorder is missing layer/);
  c = S.reorderLayers(c, ['layer-2', 'layer-1']);
  A.deepEqual(c.layers.map(x => x.id), ['layer-2', 'layer-1']);
  A.deepEqual(c.layers.map(x => x.zOrder), [0, 1]);
  A.equal(new Set(c.layers.map(x => x.zOrder)).size, c.layers.length);
  c = S.removeLayer(c, 'layer-2');
  A.equal(c.layers.length, 1);
  A.equal(c.layers[0].id, 'layer-1');
  A.equal(c.revision, 5);
  A.throws(() => S.removeLayer(c, 'nope'), /unknown layer ID/);
  A.throws(() => S.updateLayer(c, 'nope', { opacity: 0.5 }), /unknown layer ID/);
  A.throws(() => S.updateLayer(c, 'layer-1', { id: 'x' }), /unexpected field/);
  A.throws(() => S.updateLayer(c, 'layer-1', { kind: 'background' }), /unexpected field/);
});

test('addLayer enforces explicit kinds, spaces, transforms, opacity, blend and unique zOrder/ID', () => {
  const c = ctx();
  A.throws(() => S.addLayer(c, base({ kind: 'mesh' })), /invalid layer kind/);
  A.throws(() => S.addLayer(c, base({ space: 'screen' })), /invalid layer space/);
  A.throws(() => S.addLayer(c, base({ opacity: 1.5 })), /invalid opacity/);
  A.throws(() => S.addLayer(c, base({ opacity: -0.1 })), /invalid opacity/);
  A.throws(() => S.addLayer(c, base({ opacity: NaN })), /invalid opacity/);
  A.throws(() => S.addLayer(c, base({ opacity: '0.5' })), /invalid opacity/);
  A.throws(() => S.addLayer(c, base({ blend: 'overlay' })), /invalid blend/);
  A.throws(() => S.addLayer(c, base({ transform: { x: 0, y: 0, scale: 1 } })), /unexpected fields/);
  A.throws(() => S.addLayer(c, base({ transform: { x: 0, y: 0, scale: NaN, rotation: 0 } })), /invalid transform scale/);
  A.throws(() => S.addLayer(c, base({ zOrder: 1.5 })), /invalid zOrder/);
  A.throws(() => S.addLayer(c, base({ id: 'bad id!' })), /invalid layer ID/);
  A.throws(() => S.addLayer(c, base({ unknown: true })), /unexpected field/);
  A.throws(() => S.addLayer(c, base({ space: 'spine' })), /spine space requires an anchor/);
  A.throws(() => S.addLayer(c, base({ playback: { clipId: 'walk' } })), /playback is only valid/);
  A.throws(() => S.addLayer(c, base({ kind: 'fx-emitter-instance', spineRef: 'hero' })), /spineRef is only valid/);
  A.throws(() => S.addLayer(c, base({ kind: 'spine-skeleton', fxPresetRef: 'fire' })), /fxPresetRef is only valid/);
  A.throws(() => S.addLayer(c, base({ anchor: { type: 'bone' } })), /invalid anchor name/);
  const once = S.addLayer(c, base());
  A.throws(() => S.addLayer(once, base()), /duplicate layer ID/);
  A.throws(() => S.addLayer(once, base({ id: 'layer-2', zOrder: 0 })), /duplicate zOrder/);
});

test('layer budget is bounded', () => {
  let c = ctx();
  for (let i = 0; i < S.LIMITS.layers; i++) c = S.addLayer(c, base({ id: 'l' + i, zOrder: i }));
  A.equal(c.layers.length, S.LIMITS.layers);
  A.throws(() => S.addLayer(c, base({ id: 'overflow', zOrder: 0 })), /layer budget/);
});

test('spritesheet-clip playback is validated against FxClip metadata', () => {
  let c = ctx();
  c = S.addLayer(c, base({
    kind: 'spritesheet-clip',
    assetRef: 'sheet/fire.png',
    playback: { clipId: 'fire-loop', time: 0.5, direction: 'pingpong', playing: true }
  }));
  A.deepEqual(c.layers[0].playback, { clipId: 'fire-loop', time: 0.5, direction: 'pingpong', playing: true });
  const defaults = S.addLayer(ctx(), base({ kind: 'spritesheet-clip', playback: { clipId: 'idle' } })).layers[0].playback;
  A.deepEqual(defaults, { clipId: 'idle', time: 0, direction: 'forward', playing: false });
  A.throws(() => S.addLayer(ctx(), base({ kind: 'spritesheet-clip', playback: { clipId: 'idle', direction: 'sideways' } })), /invalid playback direction/);
  A.throws(() => S.addLayer(ctx(), base({ kind: 'spritesheet-clip', playback: { clipId: 'idle', time: -1 } })), /invalid playback time/);
  A.throws(() => S.addLayer(ctx(), base({ kind: 'spritesheet-clip', playback: { clipId: 'idle', extra: 1 } })), /unexpected field/);
});

test('resolveAnchor returns the named anchor or hides with a stable diagnostic - never (0,0)', () => {
  const layer = base({ space: 'spine', anchor: { type: 'bone', name: 'hand' } });
  A.deepEqual(S.resolveAnchor(layer, [{ type: 'bone', name: 'hand' }]), { visible: true, anchor: { type: 'bone', name: 'hand' } });
  A.equal(S.resolveAnchor(layer, ['hand']).visible, true);
  const miss = S.resolveAnchor(layer, [{ type: 'slot', name: 'hand' }]);
  A.deepEqual(miss, { visible: false, diagnostic: 'missing-anchor:hand' });
  A.equal('x' in miss || 'y' in miss || 'position' in miss, false, 'never falls back to (0,0)');
  A.deepEqual(S.resolveAnchor(base(), []), { visible: true, anchor: null });
  A.throws(() => S.resolveAnchor(layer, 'hand'), /FX-SCENE/);
});

test('composeOrder sorts by zOrder and aggregates diagnostics without dropping layers', () => {
  let c = ctx();
  c = S.addLayer(c, base({ id: 'spine-a', kind: 'spine-skeleton', space: 'spine', anchor: { type: 'bone', name: 'hand' }, zOrder: 0 }));
  c = S.addLayer(c, base({ id: 'hidden-b', visible: false, zOrder: 1 }));
  c = S.addLayer(c, base({ id: 'orphan-c', kind: 'fx-emitter-instance', space: 'spine', anchor: { type: 'slot', name: 'tail' }, zOrder: 2 }));
  const composed = S.composeOrder(c, [{ type: 'bone', name: 'hand' }]);
  A.deepEqual(composed.layers.map(x => x.id), ['spine-a', 'hidden-b', 'orphan-c']);
  A.deepEqual(composed.layers.map(x => x.visible), [true, false, false]);
  A.equal(composed.layers.length, c.layers.length, 'no layer is silently dropped');
  A.deepEqual(composed.diagnostics.map(d => d.diagnostic), ['invisible-layer:hidden-b', 'missing-anchor:tail']);
  const none = S.composeOrder(c);
  A.deepEqual(none.layers.map(x => x.visible), [false, false, false]);
  A.equal(none.diagnostics.filter(d => d.code === 'missing-anchor').length, 2);
  A.ok(Object.isFrozen(composed) && Object.isFrozen(composed.layers) && Object.isFrozen(composed.diagnostics));
});

test('camera is editor-only and its world/context transforms are exact inverses', () => {
  const cam = S.createCamera({ x: 10, y: -5, zoom: 2 });
  A.deepEqual(cam, { x: 10, y: -5, zoom: 2 });
  A.deepEqual(S.createCamera(), { x: 0, y: 0, zoom: 1 });
  const world = S.contextToWorld(cam, { x: 3, y: 4 });
  A.deepEqual(world, { x: 16, y: 3 });
  const back = S.worldToContext(cam, world);
  approx(back.x, 3);
  approx(back.y, 4);
  A.deepEqual(S.panBy(cam, 5, 5), { x: 15, y: 0, zoom: 2 });
  const anchorWorld = S.contextToWorld(cam, { x: 7, y: -2 });
  const zoomed = S.zoomAt(cam, anchorWorld, 4);
  A.equal(zoomed.zoom, 8);
  const fixed = S.worldToContext(zoomed, anchorWorld);
  approx(fixed.x, 7);
  approx(fixed.y, -2);
  A.equal(S.zoomAt(cam, { x: 0, y: 0 }, 1e9).zoom, S.LIMITS.zoomMax);
  A.equal(S.zoomAt(cam, { x: 0, y: 0 }, 1e-9).zoom, S.LIMITS.zoomMin);
  const c = ctx();
  A.equal('camera' in c, false);
  A.equal(S.serializeContext(c).includes('camera'), false);
  A.throws(() => S.createCamera({ zoom: 0 }), /FX-SCENE/);
  A.throws(() => S.panBy(cam, NaN, 0), /FX-SCENE/);
});

test('serialization is deterministic, versioned and round-trips exactly', () => {
  const build = () => {
    let c = ctx({ backgroundRef: 'bg/sky.png' });
    c = S.addLayer(c, base({ id: 'bg', kind: 'background', zOrder: 0 }));
    c = S.addLayer(c, base({ id: 'hero', kind: 'spine-skeleton', spineRef: 'hero.json', space: 'spine', anchor: { type: 'bone', name: 'root' }, zOrder: 1 }));
    c = S.addLayer(c, base({ id: 'fire', kind: 'fx-emitter-instance', fxPresetRef: 'preset:fire', zOrder: 2, opacity: 0.75, blend: 'additive' }));
    c = S.addLayer(c, base({ id: 'clip', kind: 'spritesheet-clip', playback: { clipId: 'fire-loop', time: 0.25 }, zOrder: 3 }));
    return c;
  };
  const a = build(), b = build();
  const sa = S.serializeContext(a), sb = S.serializeContext(b);
  A.equal(sa, sb, 'same authored input is byte-identical');
  const parsed = JSON.parse(sa);
  A.equal(parsed.schemaVersion, 1);
  A.deepEqual(Object.keys(parsed), [...Object.keys(parsed)].sort(), 'top-level keys are stable');
  A.deepEqual(Object.keys(parsed.layers[0]), [...Object.keys(parsed.layers[0])].sort(), 'layer keys are stable');
  const round = S.deserializeContext(sa);
  A.deepEqual(round, a);
  A.equal(S.serializeContext(round), sa);
  A.throws(() => S.deserializeContext(JSON.stringify({ ...parsed, schemaVersion: 2 })), /unsupported schema version/);
  A.throws(() => S.deserializeContext('{'), /invalid JSON/);
  A.throws(() => S.deserializeContext({}), /JSON text/);
  A.throws(() => S.deserializeContext(JSON.stringify({ ...parsed, extra: 1 })), /unexpected field/);
  const dup = JSON.parse(sa);
  dup.layers[1].zOrder = dup.layers[0].zOrder;
  A.throws(() => S.deserializeContext(JSON.stringify(dup)), /duplicate zOrder/);
  const bad = JSON.parse(sa);
  bad.layers[0].space = 'screen';
  A.throws(() => S.deserializeContext(JSON.stringify(bad)), /invalid layer space/);
  const noZ = JSON.parse(sa);
  delete noZ.layers[0].zOrder;
  A.throws(() => S.deserializeContext(JSON.stringify(noZ)), /missing zOrder/);
});

test('layer serialization order is canonical regardless of insertion order', () => {
  let a = ctx({ contextId: 'same' });
  a = S.addLayer(a, base({ id: 'second', zOrder: 2 }));
  a = S.addLayer(a, base({ id: 'first', zOrder: 1 }));
  let b = ctx({ contextId: 'same' });
  b = S.addLayer(b, base({ id: 'first', zOrder: 1 }));
  b = S.addLayer(b, base({ id: 'second', zOrder: 2 }));
  A.equal(S.serializeContext(a), S.serializeContext(b));
});

test('a full context composes every explicit layer kind', () => {
  let c = ctx();
  const layers = [
    { id: 'bg', kind: 'background', assetRef: 'bg/arena.png', zOrder: 0 },
    { id: 'hero', kind: 'spine-skeleton', assetRef: 'spine/hero.json', spineRef: 'hero.json', space: 'spine', anchor: { type: 'bone', name: 'root' }, zOrder: 1 },
    { id: 'fx', kind: 'fx-emitter-instance', assetRef: 'fx/fire.json', fxPresetRef: 'preset:fire', space: 'local', zOrder: 2 },
    { id: 'logo', kind: 'static-image', assetRef: 'ui/logo.png', zOrder: 3 },
    { id: 'clip', kind: 'spritesheet-clip', assetRef: 'sheets/fire.png', playback: { clipId: 'fire-loop' }, zOrder: 4 }
  ];
  for (const l of layers) c = S.addLayer(c, l);
  A.equal(c.revision, layers.length);
  const composed = S.composeOrder(c, [{ type: 'bone', name: 'root' }]);
  A.deepEqual(composed.layers.map(x => x.kind), ['background', 'spine-skeleton', 'fx-emitter-instance', 'static-image', 'spritesheet-clip']);
  A.deepEqual(composed.diagnostics, []);
  const round = S.deserializeContext(S.serializeContext(c));
  A.deepEqual(round, c);
});
