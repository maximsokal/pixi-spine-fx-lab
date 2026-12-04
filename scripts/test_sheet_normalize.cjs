'use strict';
const A = require('node:assert/strict'), { test } = require('node:test');
const N = require('../assets/template/src/sheet-normalize.js');

function cell(w, h, paint) {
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
function alphaBounds(pixels, w, h) {
  let minX = w, minY = h, maxX = -1, maxY = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (pixels[(y * w + x) * 4 + 3]) {
    if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
  }
  return maxX < 0 ? null : { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 };
}

test('fixed-cell is the default and keeps every cell byte-identical without re-centering', () => {
  const a = cell(4, 4, (p, w) => { put(p, w, 1, 1, [10, 20, 30, 255]); put(p, w, 2, 1, [5, 6, 7, 128]); });
  const b = cell(3, 5, (p, w) => { put(p, w, 1, 3, [200, 0, 100, 64]); });
  const plan = N.planNormalization({ cells: [a, b] });
  A.equal(plan.mode, 'fixed-cell');
  A.equal(plan.scale, 1);
  A.equal(plan.frameWidth, 4);
  A.equal(plan.frameHeight, 5);
  const r = N.applyNormalization(plan, [a, b]);
  for (let y = 0; y < 4; y++) {
    A.deepEqual(Array.from(r.frames[0].pixels.slice(y * 4 * 4, (y + 1) * 4 * 4)), Array.from(a.pixels.slice(y * 4 * 4, (y + 1) * 4 * 4)), 'cell a keeps its bytes at the canonical origin');
  }
  for (let y = 0; y < 5; y++) {
    A.deepEqual(Array.from(r.frames[1].pixels.slice(y * 4 * 4, y * 4 * 4 + 3 * 4)), Array.from(b.pixels.slice(y * 3 * 4, (y + 1) * 3 * 4)), 'cell b keeps its bytes at the canonical origin');
  }
  A.notEqual(r.frames[0].pixels, a.pixels, 'normalized frames must be fresh buffers');
  A.equal(r.sources[0], a, 'source cells are returned unchanged');
  A.equal(r.sources[1], b);
  A.deepEqual(r.warnings, []);
  A.deepEqual(pixelAt(r.frames[1].pixels, 4, 1, 3), [200, 0, 100, 64]);
  A.equal(r.frames[1].pixels[(3 * 4 + 3) * 4 + 3], 0, 'empty canonical area stays transparent');
});

test('content-anchor applies one uniform scale to every cell, never a per-frame fit', () => {
  const c1 = cell(8, 8, (p, w) => { for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) put(p, w, x, y, [255, 0, 0, 255]); });
  const c2 = cell(8, 8, (p, w) => { for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) put(p, w, 4 + x, y, [0, 255, 0, 255]); });
  const plan = N.planNormalization({ cells: [c1, c2], mode: 'content-anchor', frameWidth: 3, frameHeight: 3 });
  // union content is 6x4, so the single sheet-wide scale is min(3/6, 3/4) = 0.5
  A.equal(plan.scale, 0.5);
  const ratios = plan.cells.filter(c => c.contentBounds).map(c => c.mappedBounds.width / c.contentBounds.width);
  A.deepEqual(ratios, [0.5, 0.5]);
  const r = N.applyNormalization(plan, [c1, c2]);
  A.equal(r.frames[0].scale, 0.5);
  A.equal(r.frames[1].scale, 0.5);
  const b1 = alphaBounds(r.frames[0].pixels, 3, 3), b2 = alphaBounds(r.frames[1].pixels, 3, 3);
  A.ok(b1 && b1.width >= 2 && b1.width <= 3, '4px content at 0.5 scale spans about 2px');
  A.ok(b2 && b2.width <= 2, '2px content is not upscaled to fill the frame');
  A.ok(b2.width < b1.width);
});

test('content-anchor at scale 1 is an exact integer translation, not a resample', () => {
  const c = cell(4, 4, (p, w) => { put(p, w, 1, 1, [11, 22, 33, 44]); put(p, w, 2, 2, [55, 66, 77, 255]); });
  const plan = N.planNormalization({ cells: [c], mode: 'content-anchor', frameWidth: 8, frameHeight: 8 });
  A.equal(plan.scale, 1);
  const r = N.applyNormalization(plan, [c]);
  const f = r.frames[0], b = plan.cells[0].contentBounds, p = f.placement;
  for (let y = b.y; y < b.y + b.height; y++) for (let x = b.x; x < b.x + b.width; x++) {
    A.deepEqual(pixelAt(f.pixels, 8, x - b.x + p.x, y - b.y + p.y), pixelAt(c.pixels, 4, x, y));
  }
});

test('non-transparent pixels touching a cell border produce irreversible-loss warnings', () => {
  const clipped = cell(3, 3, (p, w) => { put(p, w, 0, 1, [255, 0, 0, 255]); put(p, w, 2, 1, [0, 255, 0, 255]); put(p, w, 1, 0, [0, 0, 255, 128]); });
  const clean = cell(3, 3, (p, w) => put(p, w, 1, 1, [9, 9, 9, 255]));
  const plan = N.planNormalization({ cells: [clipped, clean] });
  const r = N.applyNormalization(plan, [clipped, clean]);
  A.equal(r.warnings.length, 1);
  const warning = r.warnings[0];
  A.equal(warning.code, 'irreversible-loss');
  A.equal(warning.cell, 0);
  A.deepEqual(Array.from(warning.edges), ['left', 'right', 'top']);
  A.deepEqual({ ...warning.edgePixels }, { left: 1, right: 1, top: 1, bottom: 0 });
  A.ok(Object.isFrozen(warning) && Object.isFrozen(warning.edgePixels) && Object.isFrozen(warning.edges));
  A.equal(r.frames[0].lossy, true);
  A.equal(r.frames[1].lossy, false);
  A.equal(r.warnings.some(w => w.cell === 1), false);
});

test('safe padding adds a transparent border without rescaling or rewriting content', () => {
  const src = cell(2, 2, (p, w) => { put(p, w, 0, 0, [255, 0, 0, 255]); put(p, w, 1, 1, [0, 128, 255, 200]); });
  const plan = N.planNormalization({ cells: [src], padding: { top: 1, right: 2, bottom: 3, left: 4 } });
  A.equal(plan.outWidth, 8);
  A.equal(plan.outHeight, 6);
  A.equal(plan.scale, 1);
  const f = N.applyNormalization(plan, [src]).frames[0];
  A.equal(f.width, 8);
  A.equal(f.height, 6);
  for (let y = 0; y < f.height; y++) for (let x = 0; x < f.width; x++) {
    const inside = x >= 4 && x < 6 && y >= 1 && y < 3;
    if (!inside) A.equal(f.pixels[(y * f.width + x) * 4 + 3], 0, 'padding must be transparent at ' + x + ',' + y);
  }
  A.deepEqual(pixelAt(f.pixels, 8, 4, 1), [255, 0, 0, 255]);
  A.deepEqual(pixelAt(f.pixels, 8, 5, 2), [0, 128, 255, 200]);
  A.deepEqual({ ...f.placement }, { x: 4, y: 1, width: 2, height: 2 });
  // padding cannot undo clipping that already happened upstream
  const clipped = cell(2, 2, (p, w) => put(p, w, 0, 0, [1, 2, 3, 255]));
  const padded = N.planNormalization({ cells: [clipped], padding: 1 });
  A.equal(N.applyNormalization(padded, [clipped]).warnings[0].code, 'irreversible-loss');
});

test('premultiplied bytes are untouched and never converted, with or without the flag', () => {
  const pma = cell(2, 1, (p, w) => { put(p, w, 0, 0, [128, 64, 32, 128]); });
  const plan = N.planNormalization({ cells: [pma] });
  const plain = N.applyNormalization(plan, [pma]);
  A.deepEqual(plain.frames[0].pixels, pma.pixels);
  A.equal(plain.alphaMode, 'straight');
  const flagged = N.applyNormalization(plan, [pma], { premultiplied: true });
  A.deepEqual(flagged.frames[0].pixels, pma.pixels, 'the flag never rewrites bytes');
  A.equal(flagged.alphaMode, 'premultiplied');

  // under scaling the flag selects the sampling math; the output representation never changes
  const one = cell(2, 2, (p, w) => put(p, w, 0, 0, [255, 0, 0, 255]));
  const scalePlan = N.planNormalization({ cells: [one], mode: 'content-anchor', frameWidth: 4, frameHeight: 4, maxScale: 2, anchor: { x: 0.5, y: 0.5 }, frameAnchor: { x: 2, y: 2 } });
  A.equal(scalePlan.scale, 2);
  const straight = N.applyNormalization(scalePlan, [one]).frames[0];
  const premul = N.applyNormalization(scalePlan, [one], { premultiplied: true }).frames[0];
  const sp = pixelAt(straight.pixels, 4, 1, 1), pp = pixelAt(premul.pixels, 4, 1, 1);
  A.equal(sp[3], 143);
  A.equal(sp[0], 255, 'straight alpha keeps the un-darkened color at partial coverage');
  A.equal(pp[3], 143);
  A.equal(pp[0], 143, 'premultiplied sampling keeps color weighted by coverage');
});

test('chromaKey is rejected because green flames are legitimate FX content', () => {
  const green = cell(2, 2, (p, w) => { for (let i = 0; i < 4; i++) put(p, w, i % 2, Math.floor(i / 2), [0, 255, 0, 255]); });
  A.throws(() => N.planNormalization({ cells: [green], chromaKey: { color: '#00ff00' } }), /chromaKey.*out of scope/);
  const plan = N.planNormalization({ cells: [green] });
  A.throws(() => N.applyNormalization(plan, [green], { chromaKey: true }), /chromaKey.*out of scope/);
  A.deepEqual(N.applyNormalization(plan, [green]).frames[0].pixels, green.pixels);
});

test('color profile metadata passes through untouched', () => {
  const profile = Object.freeze({ name: 'sRGB', bytes: new Uint8Array([1, 2, 3]) });
  const c = { ...cell(2, 2, (p, w) => put(p, w, 0, 0, [1, 2, 3, 255])), colorProfile: profile };
  const plan = N.planNormalization({ cells: [c] });
  const r = N.applyNormalization(plan, [c]);
  A.equal(r.frames[0].colorProfile, profile);
  A.equal(r.sources[0].colorProfile, profile);
  A.equal(r.frames[0].colorProfile.bytes, profile.bytes);
});

test('plans and frames are deterministic and frozen', () => {
  const c = cell(5, 5, (p, w) => { put(p, w, 2, 2, [12, 34, 56, 78]); put(p, w, 4, 4, [1, 2, 3, 4]); });
  const planA = N.planNormalization({ cells: [c], mode: 'content-anchor', frameWidth: 8, frameHeight: 8, maxScale: 2 });
  const planB = N.planNormalization({ cells: [c], mode: 'content-anchor', frameWidth: 8, frameHeight: 8, maxScale: 2 });
  A.deepEqual(planA, planB);
  const rA = N.applyNormalization(planA, [c]);
  const rB = N.applyNormalization(planB, [c]);
  A.deepEqual(rA.frames.map(f => Array.from(f.pixels)), rB.frames.map(f => Array.from(f.pixels)));
  A.ok(Object.isFrozen(planA) && Object.isFrozen(planA.cells) && Object.isFrozen(planA.cells[0]));
  A.ok(Object.isFrozen(rA.frames[0]) && Object.isFrozen(rA.warnings) && Object.isFrozen(rA.frames));
  const again = N.applyNormalization(planA, [c]);
  A.deepEqual(again.frames.map(f => Array.from(f.pixels)), rA.frames.map(f => Array.from(f.pixels)));
});

test('invalid plans, anchors and mismatched pixel data are rejected', () => {
  const c = cell(4, 4);
  A.throws(() => N.planNormalization({ cells: [] }), /cells/);
  A.throws(() => N.planNormalization({ cells: [c], mode: 'magic' }), /mode/);
  A.throws(() => N.planNormalization({ cells: [c], frameWidth: 3 }), /canonical frame/);
  A.throws(() => N.planNormalization({ cells: [c], anchor: { x: 1, y: 1 } }), /content-anchor/);
  A.throws(() => N.planNormalization({ cells: [{ width: 4, height: 4 }], mode: 'content-anchor' }), /pixels/);
  const painted = cell(4, 4, (p, w) => put(p, w, 3, 3, [1, 2, 3, 255]));
  A.throws(() => N.planNormalization({ cells: [painted], mode: 'content-anchor', frameWidth: 4, frameHeight: 4, anchor: { x: 4, y: 4 }, frameAnchor: { x: 0, y: 0 } }), /outside/);
  const plan = N.planNormalization({ cells: [c] });
  A.throws(() => N.applyNormalization(plan, []), /match/);
  A.throws(() => N.applyNormalization(plan, [{ width: 3, height: 4, pixels: new Uint8Array(48) }]), /dimensions/);
  A.throws(() => N.applyNormalization(plan, [c], { mystery: 1 }), /unexpected field/);
  A.throws(() => N.applyNormalization(plan, [{ width: 4, height: 4, pixels: new Uint8Array(3) }]), /cell pixels/);
});
