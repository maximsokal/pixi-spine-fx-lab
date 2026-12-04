'use strict';
// FX-3D-01 slice 3: exact fixtures for the deterministic 2D/3D composite draw
// list and the deterministic PNG export path.
const A = require('node:assert/strict'), { test } = require('node:test');
const zlib = require('node:zlib');
const T = require('../assets/template/src/three-core.js');
const S = require('../assets/template/src/three-scene.js');
const C = require('../assets/template/src/three-compose.js');
const P = require('./fx_visual_png.cjs');

const camera = (extra = {}) => T.createCamera({
  type: 'perspective', fov: 90, aspect: 1, near: 1, far: 10,
  position: [0, 0, 5], target: [0, 0, 0], viewport: { width: 100, height: 100 }, ...extra,
});
const sceneOf = (...objects) => S.createScene({ objects });
const meshEntry = (objectId, sortDepth, extra = {}) => ({
  objectId, faceIndex: 0, depth: sortDepth, sortDepth, facing: 'front', color: 0x3366ff, opacity: 1,
  points: [[10, 10], [20, 10], [20, 20], [10, 20]], ...extra,
});
const renderListOf = (entries, viewport = { width: 100, height: 100 }) =>
  ({ schemaVersion: 1, kind: 'fx-3d-render-list', viewport, entries, stats: {} });
const order = list => list.entries.map(entry => entry.type === 'layer' ? 'layer:' + entry.layerId : 'mesh:' + entry.objectId + '#' + entry.faceIndex);
const rgb = color => [(color >>> 16) & 0xff, (color >>> 8) & 0xff, color & 0xff];
const inside = (points, x, y) => {
  let sign = 0;
  for (let index = 0; index < points.length; index++) {
    const a = points[index], b = points[(index + 1) % points.length];
    const cross = (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]);
    if (Math.abs(cross) <= 1e-9) continue;
    const current = Math.sign(cross);
    if (sign === 0) sign = current;
    else if (current !== sign) return false;
  }
  return true;
};
// Tiny deterministic flat-fill rasterizer: painter order is observable in pixels.
function raster(drawList) {
  const { width, height } = drawList.viewport;
  const pixels = new Uint8Array(width * height * 4);
  const fill = (test, color) => {
    const [r, g, b] = rgb(color);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      if (!test(x + 0.5, y + 0.5)) continue;
      const index = (y * width + x) * 4;
      pixels[index] = r; pixels[index + 1] = g; pixels[index + 2] = b; pixels[index + 3] = 255;
    }
  };
  for (const entry of drawList.entries) {
    if (entry.type === 'layer') {
      const rect = entry.rect;
      fill((x, y) => x >= rect.x && x < rect.x + rect.width && y >= rect.y && y < rect.y + rect.height, entry.color);
    } else {
      fill((x, y) => inside(entry.points, x, y), entry.color);
    }
  }
  return { width, height, pixels };
}
const pixelAt = (image, x, y) => [...image.pixels.subarray((y * image.width + x) * 4, (y * image.width + x) * 4 + 4)];
const chunksOf = bytes => {
  const chunks = [];
  for (let at = 8; at < bytes.length;) {
    const length = new DataView(bytes.buffer, bytes.byteOffset + at).getUint32(0);
    chunks.push({ type: String.fromCharCode(...bytes.subarray(at + 4, at + 8)), data: bytes.subarray(at + 8, at + 8 + length) });
    at += 12 + length;
  }
  return chunks;
};

test('composite interleaves behind layers, painter-sorted 3D and above layers', () => {
  const list = S.buildRenderList(sceneOf(
    { id: 'near', primitive: 'quad', transform: { translation: [0, 0, 0] } },
    { id: 'far', primitive: 'quad', transform: { translation: [0, 0, -2] } },
  ), camera());
  A.deepEqual(list.entries.map(entry => entry.objectId), ['far', 'near'], 'the render list is already far to near');
  const composite = C.compose(list, [
    { id: 'backdrop', kind: 'spine', plane: 'behind' },
    { id: 'spine-main', kind: 'spine', plane: 'above' },
    { id: 'glow', kind: 'fx', plane: 'behind' },
    { id: 'hud', kind: 'fx', plane: 'above' },
  ]);
  A.deepEqual(order(composite), ['layer:backdrop', 'layer:glow', 'mesh:far#0', 'mesh:near#0', 'layer:spine-main', 'layer:hud']);
  A.deepEqual(composite.stats, { layers: 4, culledLayers: 0, meshEntries: 2, culledMeshEntries: 0, draws: 6 });
  A.deepEqual(composite.entries[3], {
    type: 'mesh', objectId: 'near', faceIndex: 0, facing: 'front', color: 0xffffff, opacity: 1,
    depth: 5, sortDepth: 5, points: [[40, 60], [60, 60], [60, 40], [40, 40]],
  });
  A.deepEqual(composite.entries[0], {
    type: 'layer', layerId: 'backdrop', kind: 'spine', plane: 'behind', opacity: 1, color: 0xffffff,
    rect: { x: 0, y: 0, width: 100, height: 100 },
  });
});

test('layer planes partition the 2D stack and default to above', () => {
  const list = renderListOf([meshEntry('cube', 5)]);
  A.deepEqual(order(C.compose(list, [{ id: 'a' }, { id: 'b' }])), ['mesh:cube#0', 'layer:a', 'layer:b']);
  A.deepEqual(order(C.compose(list, [{ id: 'a', plane: 'behind' }, { id: 'b', plane: 'behind' }])), ['layer:a', 'layer:b', 'mesh:cube#0']);
  A.deepEqual(order(C.compose(list, [{ id: 'above-first' }, { id: 'behind-second', plane: 'behind' }])), ['layer:behind-second', 'mesh:cube#0', 'layer:above-first']);
  A.equal(C.compose(list, [{ id: 'a' }]).entries[1].plane, 'above');
  A.deepEqual(order(C.compose(list)), ['mesh:cube#0'], 'layers are optional');
});

test('3D entries are painter-sorted far to near with stable ties', () => {
  const list = renderListOf([
    meshEntry('first', 3),
    meshEntry('nearest', 1),
    meshEntry('tie-a', 5, { faceIndex: 1 }),
    meshEntry('tie-b', 5, { faceIndex: 0 }),
    meshEntry('farthest', 9),
  ]);
  A.deepEqual(order(C.compose(list)), ['mesh:farthest#0', 'mesh:tie-a#1', 'mesh:tie-b#0', 'mesh:first#0', 'mesh:nearest#0']);
  const depths = C.compose(list).entries.map(entry => entry.sortDepth);
  A.deepEqual(depths, [9, 5, 5, 3, 1], 'ties keep the render-list order');
});

test('2D layers are culled when hidden, transparent or fully offscreen', () => {
  const composite = C.compose(renderListOf([]), [
    { id: 'hidden', visible: false },
    { id: 'clear', opacity: 0 },
    { id: 'outside', rect: { x: 200, y: 0, width: 10, height: 10 } },
    { id: 'edge', rect: { x: 100, y: 0, width: 10, height: 10 } },
    { id: 'partial', rect: { x: 90, y: 90, width: 30, height: 30 } },
    { id: 'full' },
  ]);
  A.deepEqual(composite.entries.map(entry => entry.layerId), ['partial', 'full']);
  A.deepEqual(composite.entries[0].rect, { x: 90, y: 90, width: 10, height: 10 }, 'partially visible rects are clipped');
  A.deepEqual(composite.entries[1].rect, { x: 0, y: 0, width: 100, height: 100 });
  A.deepEqual(composite.stats, { layers: 6, culledLayers: 4, meshEntries: 0, culledMeshEntries: 0, draws: 2 });
});

test('transparent and degenerate 3D entries are culled', () => {
  const list = renderListOf([
    meshEntry('visible', 2),
    meshEntry('clear', 3, { opacity: 0 }),
    meshEntry('line', 4, { points: [[10, 10], [20, 20], [30, 30]] }),
    meshEntry('point', 5, { points: [[10, 10], [10, 10], [10, 10]] }),
  ]);
  const composite = C.compose(list);
  A.deepEqual(order(composite), ['mesh:visible#0']);
  A.deepEqual(composite.stats, { layers: 0, culledLayers: 0, meshEntries: 4, culledMeshEntries: 3, draws: 1 });
});

test('composition is deterministic and never aliases its inputs', () => {
  const list = S.buildRenderList(sceneOf({ id: 'box', primitive: 'box', transform: { rotation: { y: 0.4 } } }), camera());
  const layers = [{ id: 'a', plane: 'behind' }, { id: 'b', kind: 'fx', opacity: 0.5 }];
  const first = C.compose(list, layers), second = C.compose(list, layers);
  A.deepEqual(first, second);
  A.equal(JSON.stringify(first), JSON.stringify(second));
  A.ok(Object.isFrozen(first) && Object.isFrozen(first.entries) && Object.isFrozen(first.stats) && Object.isFrozen(first.viewport));
  for (const entry of first.entries) A.ok(Object.isFrozen(entry));
  const mesh = first.entries.find(entry => entry.type === 'mesh');
  A.notEqual(mesh.points, list.entries[0].points, 'composite points are copies');
  A.notEqual(mesh.points[0], list.entries[0].points[0]);
  const now = Date.now, random = Math.random;
  Date.now = () => { throw new Error('wall clock used'); };
  Math.random = () => { throw new Error('randomness used'); };
  try { A.deepEqual(C.compose(list, layers), first); } finally { Date.now = now; Math.random = random; }
});

test('malformed render lists are rejected with typed errors', () => {
  const good = renderListOf([meshEntry('a', 1)]);
  A.throws(() => C.compose(null), /Invalid FX composite/);
  A.throws(() => C.compose({ ...good, kind: 'other' }), /render list kind/);
  A.throws(() => C.compose({ ...good, schemaVersion: 2 }), /schema version/);
  A.throws(() => C.compose({ ...good, viewport: { width: 0, height: 100 } }), /viewport/);
  A.throws(() => C.compose({ ...good, viewport: { width: 100, height: 100, depth: 1 } }), /unknown render list viewport field/);
  A.throws(() => C.compose({ ...good, entries: 'nope' }), /entries/);
  A.throws(() => C.compose({ ...good, entries: [{ ...meshEntry('a', 1), points: [[10, 10], [20, 20]] }] }), /points/);
  A.throws(() => C.compose({ ...good, entries: [{ ...meshEntry('a', 1), points: [[-5, 10], [20, 10], [20, 20]] }] }), /outside/);
  A.throws(() => C.compose({ ...good, entries: [{ ...meshEntry('a', 1), points: [[10, 10], [20, 10], [20, NaN]] }] }), /finite/);
  A.throws(() => C.compose({ ...good, entries: [{ ...meshEntry('a', 1), sortDepth: Infinity }] }), /sortDepth/);
  A.throws(() => C.compose({ ...good, entries: [{ ...meshEntry('a', 1), depth: -1 }] }), /depth/);
  A.throws(() => C.compose({ ...good, entries: [{ ...meshEntry('a', 1), facing: 'side' }] }), /facing/);
  A.throws(() => C.compose({ ...good, entries: [{ ...meshEntry('a', 1), color: 0x1000000 }] }), /color/);
  A.throws(() => C.compose({ ...good, entries: [{ ...meshEntry('a', 1), opacity: 2 }] }), /opacity/);
  A.throws(() => C.compose({ ...good, entries: [{ ...meshEntry('a', 1), faceIndex: 0.5 }] }), /faceIndex/);
  A.throws(() => C.compose({ ...good, entries: [{ ...meshEntry('a', 1), extra: 1 }] }), /unknown render-list entry 0 field/);
  A.throws(() => C.compose({ ...good, entries: [meshEntry('bad id', 1)] }), /objectId/);
  A.throws(() => C.compose({ ...good, entries: [], extra: 1 }), /unknown render list field/);
  try { C.compose(null); } catch (error) { A.ok(error instanceof TypeError, 'errors are TypeErrors'); }
});

test('malformed layers are rejected with typed errors', () => {
  const list = renderListOf([]);
  A.throws(() => C.compose(list, 'nope'), /layers/);
  A.throws(() => C.compose(list, [{}]), /invalid id/);
  A.throws(() => C.compose(list, [{ id: 'a' }, { id: 'a' }]), /duplicate layer id/);
  A.throws(() => C.compose(list, [{ id: 'a', kind: 'sprite' }]), /kind/);
  A.throws(() => C.compose(list, [{ id: 'a', plane: 'middle' }]), /plane/);
  A.throws(() => C.compose(list, [{ id: 'a', visible: 'yes' }]), /visible/);
  A.throws(() => C.compose(list, [{ id: 'a', opacity: -1 }]), /opacity/);
  A.throws(() => C.compose(list, [{ id: 'a', color: '#fff' }]), /color/);
  A.throws(() => C.compose(list, [{ id: 'a', rect: { x: 0, y: 0, width: 0, height: 10 } }]), /width/);
  A.throws(() => C.compose(list, [{ id: 'a', rect: { x: 0, y: 0, width: 10 } }]), /height/);
  A.throws(() => C.compose(list, [{ id: 'a', rect: { x: 0, y: 0, width: 10, height: 10, z: 0 } }]), /unknown layer 0 rect field/);
  A.throws(() => C.compose(list, [{ id: 'a', extra: 1 }]), /unknown layer 0 field/);
  A.throws(() => C.compose(list, Array.from({ length: 257 }, (_, index) => ({ id: 'l' + index }))), /exceeds/);
});

test('PNG export encodes injected raster pixels losslessly', () => {
  const composite = C.compose(renderListOf([], { width: 4, height: 3 }), [{ id: 'plate', rect: { x: 0, y: 0, width: 4, height: 3 } }]);
  const pixels = new Uint8Array(4 * 3 * 4);
  for (let index = 0; index < pixels.length; index++) pixels[index] = (index * 37 + 11) & 0xff;
  const result = C.renderPng(composite, () => ({ width: 4, height: 3, data: pixels }));
  A.equal(result.kind, 'fx-composite-png');
  A.equal(result.schemaVersion, C.VERSION);
  A.equal(result.width, 4);
  A.equal(result.height, 3);
  A.ok(Object.isFrozen(result));
  A.deepEqual([...result.bytes.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  A.deepEqual(chunksOf(result.bytes).map(chunk => chunk.type), ['IHDR', 'IDAT', 'IEND']);
  const decoded = P.decodePng(Buffer.from(result.bytes));
  A.equal(decoded.width, 4);
  A.equal(decoded.height, 3);
  A.deepEqual([...decoded.pixels], [...pixels], 'every RGBA byte round-trips');
  A.deepEqual(pixelAt(decoded, 2, 1), [...pixels.subarray((1 * 4 + 2) * 4, (1 * 4 + 2) * 4 + 4)]);
});

test('PNG bytes are deterministic and use no wall clock or randomness', () => {
  const composite = C.compose(renderListOf([meshEntry('m', 1)]), [{ id: 'a' }]);
  const rasterizer = () => ({ width: 100, height: 100, data: new Uint8Array(100 * 100 * 4).fill(7) });
  const now = Date.now, random = Math.random;
  Date.now = () => { throw new Error('wall clock used'); };
  Math.random = () => { throw new Error('randomness used'); };
  let first, second;
  try { first = C.renderPng(composite, rasterizer); second = C.renderPng(composite, rasterizer); }
  finally { Date.now = now; Math.random = random; }
  A.deepEqual(first.bytes, second.bytes);
  const chunks = chunksOf(first.bytes);
  const raw = zlib.inflateSync(Buffer.from(chunks[1].data));
  A.equal(raw.length, 100 * (100 * 4 + 1), 'stored deflate blocks inflate to exact scanlines');
  for (let y = 0; y < 100; y++) A.equal(raw[y * (100 * 4 + 1)], 0, 'every scanline uses filter 0');
  A.equal(raw[1], 7);
});

test('encodePng accepts byte views and rejects malformed images', () => {
  const bytes = new Uint8Array([255, 0, 0, 255]);
  const clamped = new Uint8ClampedArray([255, 0, 0, 255]);
  A.deepEqual(C.encodePng({ width: 1, height: 1, data: clamped }), C.encodePng({ width: 1, height: 1, data: bytes }));
  A.deepEqual([...P.decodePng(Buffer.from(C.encodePng({ width: 1, height: 1, data: bytes }))).pixels], [255, 0, 0, 255], '1x1 RGBA PNG round-trips');
  const wide = new Uint8Array(200 * 100 * 4);
  for (let index = 0; index < wide.length; index++) wide[index] = index & 0xff;
  A.deepEqual([...P.decodePng(Buffer.from(C.encodePng({ width: 200, height: 100, data: wide }))).pixels], [...wide], 'multi-block stored deflate round-trips');
  A.throws(() => C.encodePng({ width: 0, height: 1, data: bytes }), /width/);
  A.throws(() => C.encodePng({ width: 1.5, height: 1, data: bytes }), /width/);
  A.throws(() => C.encodePng({ width: 1, height: 1, data: [255, 0, 0, 255] }), /Uint8Array/);
  A.throws(() => C.encodePng({ width: 1, height: 1, data: new Uint16Array(4) }), /Uint8Array/);
  A.throws(() => C.encodePng({ width: 2, height: 2, data: bytes }), /length/);
  A.throws(() => C.encodePng({ width: 1, height: 1, data: bytes, extra: 1 }), /unknown image field/);
  A.throws(() => C.encodePng({ width: C.LIMITS.pngDimension + 1, height: 1, data: bytes }), /width/);
});

test('malformed rasterizer output is rejected with typed errors', () => {
  const composite = C.compose(renderListOf([]), []);
  A.throws(() => C.renderPng(composite, null), /rasterizer/);
  A.throws(() => C.renderPng({ ...composite, kind: 'x' }, () => null), /draw list kind/);
  A.throws(() => C.renderPng({ ...composite, schemaVersion: 2 }, () => null), /schema version/);
  A.throws(() => C.renderPng({ ...composite, entries: 'x' }, () => null), /entries/);
  A.throws(() => C.renderPng(composite, () => null), /rasterizer result/);
  A.throws(() => C.renderPng(composite, () => ({ width: 1, height: 1 })), /data/);
  A.throws(() => C.renderPng(composite, () => ({ width: 50, height: 100, data: new Uint8Array(50 * 100 * 4) })), /dimensions/);
  A.throws(() => C.renderPng(composite, () => ({ width: 100, height: 100, data: new Uint8Array(10) })), /length/);
  A.throws(() => C.renderPng(composite, () => ({ width: 100, height: 100, data: new Uint16Array(100 * 100 * 4) })), /Uint8Array/);
  A.throws(() => C.renderPng(composite, () => ({ width: 100, height: 100, data: new Uint8Array(100 * 100 * 4), extra: 1 })), /unknown rasterizer result field/);
  const fractional = C.compose(renderListOf([], { width: 100.5, height: 100 }), []);
  let called = false;
  A.throws(() => C.renderPng(fractional, () => { called = true; return null; }), /integer viewport/);
  A.equal(called, false, 'the rasterizer is not called for an invalid viewport');
});

test('failed operations leave inputs and raster data untouched', () => {
  const list = renderListOf([meshEntry('m', 1)]);
  const layers = [{ id: 'a', plane: 'behind' }];
  const listSnapshot = JSON.parse(JSON.stringify(list));
  const layersSnapshot = JSON.parse(JSON.stringify(layers));
  A.throws(() => C.compose(list, [...layers, { id: 'a' }]), /duplicate layer id/);
  A.deepEqual(JSON.parse(JSON.stringify(list)), listSnapshot);
  A.deepEqual(JSON.parse(JSON.stringify(layers)), layersSnapshot);
  const composite = C.compose(list, layers);
  const pixels = new Uint8Array(100 * 100 * 4).fill(3);
  const pixelSnapshot = [...pixels];
  const result = C.renderPng(composite, () => ({ width: 100, height: 100, data: pixels }));
  A.deepEqual([...pixels], pixelSnapshot, 'the raster buffer is copied, not consumed');
  A.throws(() => C.renderPng(composite, () => ({ width: 100, height: 100, data: new Uint8Array(4) })), /length/);
  A.deepEqual([...pixels], pixelSnapshot);
  const revived = JSON.parse(JSON.stringify(composite));
  A.deepEqual(C.renderPng(revived, () => ({ width: 100, height: 100, data: pixels })).bytes, result.bytes, 'a serialized draw list renders identically');
});

test('empty inputs produce an empty frozen composite', () => {
  const composite = C.compose(renderListOf([]));
  A.deepEqual(composite.entries, []);
  A.deepEqual(composite.stats, { layers: 0, culledLayers: 0, meshEntries: 0, culledMeshEntries: 0, draws: 0 });
  A.ok(Object.isFrozen(composite) && Object.isFrozen(composite.entries));
  A.equal(composite.kind, 'fx-composite-draw-list');
  A.deepEqual(composite.viewport, { width: 100, height: 100 });
});

test('painter order decides which 2D layer wins the pixel', () => {
  const list = S.buildRenderList(sceneOf({ id: 'quad', primitive: 'quad', material: { color: 0x2040c0 } }), camera());
  const composite = plane => C.compose(list, [{ id: 'plate', kind: 'solid', plane, color: 0xff0000, rect: { x: 25, y: 25, width: 50, height: 50 } }]);
  const above = raster(composite('above')), behind = raster(composite('behind'));
  A.deepEqual(pixelAt(above, 50, 50), [255, 0, 0, 255], 'an above layer paints over 3D');
  A.deepEqual(pixelAt(behind, 50, 50), [0x20, 0x40, 0xc0, 255], 'a behind layer is painted over by 3D');
  A.deepEqual(pixelAt(above, 30, 30), [255, 0, 0, 255]);
  A.deepEqual(pixelAt(behind, 30, 30), [255, 0, 0, 255]);
  const png = C.renderPng(composite('above'), image => ({ width: image.viewport.width, height: image.viewport.height, data: raster(image).pixels }));
  const decoded = P.decodePng(Buffer.from(png.bytes));
  A.deepEqual(pixelAt(decoded, 50, 50), [255, 0, 0, 255]);
  A.deepEqual(pixelAt(decoded, 0, 0), [0, 0, 0, 0], 'untouched pixels stay transparent');
});

test('public surface is versioned, limited and frozen', () => {
  A.equal(C.VERSION, 1);
  A.deepEqual(C.LAYER_KINDS, ['spine', 'fx', 'solid']);
  A.deepEqual(C.PLANES, ['behind', 'above']);
  A.ok(Object.isFrozen(C) && Object.isFrozen(C.LIMITS) && Object.isFrozen(C.LAYER_KINDS) && Object.isFrozen(C.PLANES));
  A.ok(C.LIMITS.layers > 0 && C.LIMITS.pngDimension >= 1024 && C.LIMITS.pngPixels >= 1048576);
});
