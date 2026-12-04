'use strict';
const A = require('node:assert/strict'), { test } = require('node:test');
const T = require('../assets/template/src/sheet-turntable.js');

function frame(w, h, paint) {
  const pixels = new Uint8Array(w * h * 4);
  if (paint) paint(pixels, w, h);
  return { width: w, height: h, pixels };
}
function put(pixels, w, x, y, rgba) {
  const o = (y * w + x) * 4;
  pixels[o] = rgba[0]; pixels[o + 1] = rgba[1]; pixels[o + 2] = rgba[2]; pixels[o + 3] = rgba[3];
}
function pixelAt(pixels, w, x, y) {
  const o = (y * w + x) * 4;
  return Array.from(pixels.slice(o, o + 4));
}
const painted = (w, h) => frame(w, h, (p, width) => {
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) put(p, width, x, y, [(x * 37 + y * 11) % 256, (x * 13 + y * 71) % 256, (x * 91 + y * 5) % 256, (x + y) % 3 === 0 ? 128 : 255]);
});

test('zero yaw and pitch is an exact identity for even and odd dimensions', () => {
  for (const [w, h] of [[4, 4], [3, 2], [5, 3], [1, 1]]) {
    const plan = T.planTurntable({ width: w, height: h });
    A.equal(plan.yaw, 0);
    A.equal(plan.pitch, 0);
    A.deepEqual(Array.from(plan.homography), [1, 0, 0, 0, 1, 0, 0, 0, 1], 'identity homography for ' + w + 'x' + h);
    A.equal(plan.frameWidth, w);
    A.equal(plan.frameHeight, h);
    A.deepEqual(plan.bounds, { x: -w / 2, y: -h / 2, width: w, height: h });
    A.deepEqual(plan.quad.map(p => [p.x, p.y]), [[0, 0], [w, 0], [w, h], [0, h]]);
    const source = painted(w, h), out = T.renderTurntable(plan, source);
    A.deepEqual(Array.from(out.pixels), Array.from(source.pixels), 'identity render is byte-identical for ' + w + 'x' + h);
    A.equal(out.sampledPixels, w * h);
    A.equal(out.coverage, 1);
  }
});

test('positive yaw turns the right edge away, shrinking it', () => {
  const plan = T.planTurntable({ width: 8, height: 8, yaw: 30 });
  const leftHeight = plan.quad[3].y - plan.quad[0].y, rightHeight = plan.quad[2].y - plan.quad[1].y;
  A.ok(rightHeight < leftHeight, 'far right edge is shorter');
  A.ok(plan.frameWidth < 8, 'turned sheet is narrower than its source');
  A.ok(plan.frameWidth > 0 && plan.frameHeight > 0);
  A.equal(plan.focal, plan.distance);
  A.ok(plan.fov > 0 && plan.fov < 180);
  A.deepEqual(T.planTurntable({ width: 8, height: 8, yaw: 30 }), plan, 'plan is deterministic');
});

test('positive pitch pushes the top edge away and widens the bottom edge', () => {
  const plan = T.planTurntable({ width: 8, height: 8, pitch: 30 });
  const topWidth = plan.quad[1].x - plan.quad[0].x, bottomWidth = plan.quad[2].x - plan.quad[3].x;
  A.ok(topWidth < bottomWidth, 'far top edge is narrower than the near bottom edge');
  A.ok(plan.quad[0].y < plan.quad[3].y && plan.quad[1].y < plan.quad[2].y, 'quad keeps top above bottom');
  const level = T.planTurntable({ width: 8, height: 8 });
  A.ok(plan.frameHeight < level.frameHeight, 'foreshortening outweighs the near-edge stretch at 30 degrees');
});

test('yaw sign symmetry keeps the output width and swaps left/right edge heights', () => {
  const plus = T.planTurntable({ width: 7, height: 5, yaw: 40, pitch: 12 }), minus = T.planTurntable({ width: 7, height: 5, yaw: -40, pitch: 12 });
  A.equal(plus.frameWidth, minus.frameWidth);
  A.equal(plus.frameHeight, minus.frameHeight);
  const plusLeft = plus.quad[3].y - plus.quad[0].y, plusRight = plus.quad[2].y - plus.quad[1].y;
  const minusLeft = minus.quad[3].y - minus.quad[0].y, minusRight = minus.quad[2].y - minus.quad[1].y;
  A.ok(Math.abs(plusLeft - minusRight) < 1e-9);
  A.ok(Math.abs(plusRight - minusLeft) < 1e-9);
});

test('plans and renders are deterministic, frozen and never mutate the source', () => {
  const plan = T.planTurntable({ width: 6, height: 5, yaw: 25, pitch: 10, padding: 1 });
  const source = painted(6, 5), before = Array.from(source.pixels);
  const a = T.renderTurntable(plan, source), b = T.renderTurntable(plan, source);
  A.deepEqual(a, b);
  A.deepEqual(Array.from(a.pixels), Array.from(b.pixels));
  A.notEqual(a.pixels, b.pixels);
  A.deepEqual(Array.from(source.pixels), before, 'source pixels are never rewritten');
  A.ok(Object.isFrozen(plan) && Object.isFrozen(plan.quad) && Object.isFrozen(plan.quad[0]) && Object.isFrozen(plan.homography) && Object.isFrozen(plan.inverse) && Object.isFrozen(plan.bounds));
  A.ok(Object.isFrozen(a) && Object.isFrozen(b));
  A.equal(a.sampledPixels + a.emptyPixels, a.width * a.height);
  A.equal(a.coverage, Math.round(a.sampledPixels / (a.width * a.height) * 1e6) / 1e6);
});

test('alpha is sampled, never invented: transparent input stays transparent', () => {
  const clear = frame(4, 4), plan = T.planTurntable({ width: 4, height: 4 });
  const empty = T.renderTurntable(plan, clear);
  A.equal(empty.sampledPixels, 0);
  A.equal(empty.coverage, 0);
  A.ok(empty.pixels.every(v => v === 0));
  const opaque = frame(4, 4, (p, w) => { for (let i = 0; i < 16; i++) put(p, w, i % 4, Math.floor(i / 4), [10, 20, 30, 255]); });
  A.equal(T.renderTurntable(plan, opaque).coverage, 1);
  const turned = T.renderTurntable(T.planTurntable({ width: 4, height: 4, yaw: 30 }), opaque);
  let counted = 0;
  for (let o = 3; o < turned.pixels.length; o += 4) if (turned.pixels[o]) counted++;
  A.equal(counted, turned.sampledPixels, 'only sampled pixels carry alpha');
});

test('premultiplied is declared, never converted, and identity keeps bytes', () => {
  const source = painted(4, 4), plan = T.planTurntable({ width: 4, height: 4 });
  const plain = T.renderTurntable(plan, source), flagged = T.renderTurntable(plan, source, { premultiplied: true });
  A.deepEqual(Array.from(plain.pixels), Array.from(source.pixels));
  A.deepEqual(Array.from(flagged.pixels), Array.from(source.pixels), 'the flag never rewrites bytes at identity');
  A.equal(plain.alphaMode, 'straight');
  A.equal(flagged.alphaMode, 'premultiplied');
});

test('padding expands the canvas without moving content in the rotated frame', () => {
  const plan = T.planTurntable({ width: 3, height: 2, padding: 2 });
  A.equal(plan.frameWidth, 7);
  A.equal(plan.frameHeight, 6);
  A.deepEqual(plan.bounds, { x: -3.5, y: -3, width: 7, height: 6 });
  A.deepEqual(plan.quad.map(p => [p.x, p.y]), [[2, 2], [5, 2], [5, 4], [2, 4]]);
  const source = frame(3, 2, (p, w) => { put(p, w, 0, 0, [255, 0, 0, 255]); put(p, w, 2, 1, [0, 0, 255, 128]); });
  const out = T.renderTurntable(plan, source);
  A.deepEqual(pixelAt(out.pixels, 7, 2, 2), [255, 0, 0, 255], 'content keeps its source position inside the padded canvas');
  A.deepEqual(pixelAt(out.pixels, 7, 4, 3), [0, 0, 255, 128]);
  A.equal(pixelAt(out.pixels, 7, 0, 0)[3], 0, 'padding is transparent');
  A.equal(out.sampledPixels, 2);
});

test('invalid geometry, frames and options are rejected with typed errors', () => {
  A.throws(() => T.planTurntable(), /FX-SHEET-TURNTABLE/);
  A.throws(() => T.planTurntable({}), /width/);
  A.throws(() => T.planTurntable({ width: 0, height: 4 }), /width/);
  A.throws(() => T.planTurntable({ width: 4097, height: 4 }), /width/);
  A.throws(() => T.planTurntable({ width: 4, height: 4, yaw: 76 }), /yaw/);
  A.throws(() => T.planTurntable({ width: 4, height: 4, pitch: -76 }), /pitch/);
  A.throws(() => T.planTurntable({ width: 4, height: 4, yaw: NaN }), /yaw/);
  A.throws(() => T.planTurntable({ width: 4, height: 4, pitch: '30' }), /pitch/);
  A.throws(() => T.planTurntable({ width: 4, height: 4, distance: 0 }), /distance/);
  A.throws(() => T.planTurntable({ width: 4, height: 4, distance: Infinity }), /distance/);
  A.throws(() => T.planTurntable({ width: 4, height: 4, padding: -1 }), /padding/);
  A.throws(() => T.planTurntable({ width: 4, height: 4, padding: 1.5 }), /padding/);
  A.throws(() => T.planTurntable({ width: 4, height: 4, fov: 45 }), /unexpected field/);
  A.throws(() => T.planTurntable({ width: 100, height: 100, distance: 1, yaw: 75 }), /crosses the camera/);
  A.throws(() => T.planTurntable({ width: 4096, height: 4096, yaw: 75 }), /bounds exceed limits/);

  const plan = T.planTurntable({ width: 4, height: 4 }), source = painted(4, 4);
  A.throws(() => T.renderTurntable({}, source), /invalid plan/);
  A.throws(() => T.renderTurntable(plan, { width: 3, height: 4, pixels: source.pixels }), /dimensions differ/);
  A.throws(() => T.renderTurntable(plan, { width: 4, height: 4, pixels: new Uint8Array(3) }), /frame pixels/);
  A.throws(() => T.renderTurntable(plan, source, { mystery: true }), /unexpected field/);
  A.throws(() => T.renderTurntable(plan, source, { premultiplied: 'yes' }), /premultiplied/);
  A.throws(() => T.renderTurntable(plan, { ...source, shape: 'circle' }), /unexpected field/);
});
