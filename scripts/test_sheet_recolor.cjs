'use strict';
const A = require('node:assert/strict'), { test } = require('node:test');
const R = require('../assets/template/src/sheet-recolor.js');

const DIGEST = 'ab'.repeat(32);
const SOURCE = { assetId: 'flame-art', clipId: 'loop', sourceFileDigest: DIGEST, rights: 'user-owned' };
const recipe = (rules, extra = {}) => R.defineRecolor({ variantId: 'blue-flame', source: SOURCE, rules, ...extra });
const frame = (w, h, paint) => {
  const pixels = new Uint8Array(w * h * 4);
  if (paint) paint(pixels, w, h);
  return { width: w, height: h, pixels };
};
const put = (pixels, w, x, y, rgba) => {
  const o = (y * w + x) * 4;
  pixels[o] = rgba[0]; pixels[o + 1] = rgba[1]; pixels[o + 2] = rgba[2]; pixels[o + 3] = rgba[3];
};
const pixelAt = (pixels, w, x, y) => {
  const o = (y * w + x) * 4;
  return Array.from(pixels.slice(o, o + 4));
};

test('defineRecolor canonicalizes rules by source color and freezes the variant', () => {
  const r = recipe([{ from: [200, 0, 0], to: [0, 0, 200] }, { from: [10, 20, 30], to: [40, 50, 60] }]);
  A.equal(r.schemaVersion, 1);
  A.equal(r.variantId, 'blue-flame');
  A.equal(r.ruleCount, 2);
  A.deepEqual(r.rules.map(rule => rule.from), [[10, 20, 30], [200, 0, 0]], 'rules are sorted by packed source color');
  A.deepEqual(r.rules.map(rule => rule.to), [[40, 50, 60], [0, 0, 200]]);
  A.deepEqual({ ...r.source }, SOURCE);
  A.ok(Object.isFrozen(r) && Object.isFrozen(r.rules) && Object.isFrozen(r.rules[0]) && Object.isFrozen(r.source) && Object.isFrozen(r.rules[0].from));
  A.equal(recipe([{ from: [1, 2, 3], to: [4, 5, 6] }], { schemaVersion: 1 }).schemaVersion, 1);
});

test('exact-match remap changes only mapped RGB and copies every alpha byte', () => {
  const f = frame(4, 1, (p, w) => {
    put(p, w, 0, 0, [255, 0, 0, 255]);
    put(p, w, 1, 0, [255, 0, 0, 0]);
    put(p, w, 2, 0, [1, 2, 3, 128]);
    put(p, w, 3, 0, [9, 9, 9, 255]);
  });
  const r = recipe([{ from: [255, 0, 0], to: [0, 255, 0] }]);
  const out = R.applyRecolor([f], r);
  A.deepEqual(pixelAt(out.frames[0].pixels, 4, 0, 0), [0, 255, 0, 255]);
  A.deepEqual(pixelAt(out.frames[0].pixels, 4, 1, 0), [255, 0, 0, 0], 'fully transparent pixels keep all four bytes by default');
  A.deepEqual(pixelAt(out.frames[0].pixels, 4, 2, 0), [1, 2, 3, 128], 'unknown colors are untouched');
  A.deepEqual(pixelAt(out.frames[0].pixels, 4, 3, 0), [9, 9, 9, 255]);
  A.equal(out.frames[0].changedPixels, 1);
  A.equal(out.frames[0].matchedPixels, 1);
  const transparent = R.applyRecolor([f], r, { recolorTransparent: true });
  A.deepEqual(pixelAt(transparent.frames[0].pixels, 4, 1, 0), [0, 255, 0, 0], 'hidden RGB is remapped only on request and alpha still stays 0');
});

test('alpha is preserved for every 8-bit alpha value, including near-transparent pixels', () => {
  const f = frame(16, 16, (p, w) => { for (let a = 0; a < 256; a++) put(p, w, a % 16, Math.floor(a / 16), [10, 20, 30, a]); });
  const out = R.applyRecolor([f], recipe([{ from: [10, 20, 30], to: [200, 100, 50] }]));
  for (let a = 0; a < 256; a++) {
    const [r, g, b, alpha] = pixelAt(out.frames[0].pixels, 16, a % 16, Math.floor(a / 16));
    A.equal(alpha, a, 'alpha byte is unchanged for a=' + a);
    if (a === 0) A.deepEqual([r, g, b], [10, 20, 30]);
    else A.deepEqual([r, g, b], [200, 100, 50]);
  }
  A.equal(out.stats.transparentPixels, 1);
  A.equal(out.stats.opaquePixels, 1);
  A.equal(out.stats.translucentPixels, 254);
  A.equal(out.frames[0].changedPixels, 255);
});

test('near-transparent and neutral pixels are not recolored unless exactly listed', () => {
  const f = frame(3, 1, (p, w) => {
    put(p, w, 0, 0, [10, 20, 30, 1]);
    put(p, w, 1, 0, [11, 20, 30, 1]);
    put(p, w, 2, 0, [128, 128, 128, 64]);
  });
  const out = R.applyRecolor([f], recipe([{ from: [10, 20, 30], to: [200, 100, 50] }]));
  A.deepEqual(pixelAt(out.frames[0].pixels, 3, 0, 0), [200, 100, 50, 1]);
  A.deepEqual(pixelAt(out.frames[0].pixels, 3, 1, 0), [11, 20, 30, 1], 'one channel off is a different exact key');
  A.deepEqual(pixelAt(out.frames[0].pixels, 3, 2, 0), [128, 128, 128, 64], 'neutral colors change only through an explicit rule');
});

test('applyRecolor is deterministic, never mutates the source and aliases provenance', () => {
  const f = frame(3, 3, (p, w) => { put(p, w, 1, 1, [5, 6, 7, 200]); put(p, w, 2, 2, [1, 2, 3, 0]); });
  const before = Array.from(f.pixels);
  const r = recipe([{ from: [5, 6, 7], to: [50, 60, 70] }]);
  const a = R.applyRecolor([f], r), b = R.applyRecolor([f], r);
  A.deepEqual(Array.from(f.pixels), before, 'source pixels are never rewritten');
  A.notEqual(a.frames[0].pixels, f.pixels, 'output frames are fresh buffers');
  A.equal(a.sources[0], f, 'sources alias the caller entries');
  A.equal(a.source, r.source, 'provenance is the recipe provenance object itself');
  A.deepEqual(a, b);
  A.deepEqual(Array.from(a.frames[0].pixels), Array.from(b.frames[0].pixels));
  A.ok(Object.isFrozen(a) && Object.isFrozen(a.frames) && Object.isFrozen(a.frames[0]) && Object.isFrozen(a.stats) && Object.isFrozen(a.warnings));
  A.ok(Object.isFrozen(a.frames[0].changedByRule));
});

test('per-frame change counters follow the canonical rule order', () => {
  const f = frame(2, 1, (p, w) => { put(p, w, 0, 0, [200, 0, 0, 255]); put(p, w, 1, 0, [10, 20, 30, 255]); });
  const r = recipe([{ from: [200, 0, 0], to: [0, 0, 200] }, { from: [10, 20, 30], to: [40, 50, 60] }]);
  A.deepEqual(r.rules.map(rule => rule.from), [[10, 20, 30], [200, 0, 0]]);
  const out = R.applyRecolor([f], r);
  A.deepEqual(Array.from(out.frames[0].changedByRule), [1, 1]);
  A.equal(out.frames[0].changedPixels, 2);
  A.equal(out.stats.matchedPixels, 2);
});

test('analyzePalette samples opaque pixels by default and orders swatches deterministically', () => {
  const f = frame(4, 1, (p, w) => {
    put(p, w, 0, 0, [255, 0, 0, 255]);
    put(p, w, 1, 0, [255, 0, 0, 255]);
    put(p, w, 2, 0, [0, 0, 255, 128]);
    put(p, w, 3, 0, [0, 255, 0, 0]);
  });
  const opaque = R.analyzePalette([f]);
  A.deepEqual(opaque.entries.map(e => ({ rgb: Array.from(e.rgb), count: e.count })), [{ rgb: [255, 0, 0], count: 2 }]);
  A.equal(opaque.opaquePixels, 2);
  A.equal(opaque.translucentPixels, 1);
  A.equal(opaque.transparentPixels, 1);
  const all = R.analyzePalette([f], { includeTranslucent: true });
  A.deepEqual(all.entries.map(e => [Array.from(e.rgb), e.count, e.translucentCount]), [[[255, 0, 0], 2, 0], [[0, 0, 255], 1, 1]]);
  const tie = frame(2, 1, (p, w) => { put(p, w, 0, 0, [9, 0, 0, 255]); put(p, w, 1, 0, [1, 0, 0, 255]); });
  A.deepEqual(R.analyzePalette([tie]).entries.map(e => Array.from(e.rgb)), [[1, 0, 0], [9, 0, 0]], 'equal counts sort by packed RGB');
  A.ok(Object.isFrozen(all.entries) && Object.isFrozen(all.entries[0]) && Object.isFrozen(all.entries[0].rgb));
});

test('analyzePalette reports deterministic truncation at the swatch limit', () => {
  const f = frame(4096, 2, (p, w) => { for (let i = 0; i <= 4096; i++) put(p, w, i % 4096, Math.floor(i / 4096), [i >> 8, i & 255, 0, 255]); });
  const palette = R.analyzePalette([f]);
  A.equal(palette.entries.length, R.LIMITS.colors);
  A.equal(palette.bucketCount, 4097);
  A.deepEqual(palette.warnings.map(w => [w.code, w.dropped]), [['PALETTE_TRUNCATED', 1]]);
});

test('recipes round-trip through canonical JSON without losing provenance', () => {
  const r = recipe([{ from: [200, 0, 0], to: [0, 0, 200] }, { from: [10, 20, 30], to: [40, 50, 60] }]);
  const text = R.serializeRecipe(r);
  const parsed = R.parseRecipe(text);
  A.deepEqual(parsed, r);
  A.deepEqual({ ...parsed.source }, SOURCE);
  A.equal(parsed.variantId, 'blue-flame');
  A.deepEqual(parsed.rules.map(rule => Array.from(rule.from)), [[10, 20, 30], [200, 0, 0]]);
  A.equal(R.serializeRecipe(parsed), text, 'serialization is canonical and stable');
  A.throws(() => R.parseRecipe('{'), /invalid recipe JSON/);
  A.throws(() => R.parseRecipe(''), /recipe text/);
  A.throws(() => R.parseRecipe('[]'), /FX-SHEET-RECOLOR/);
  A.throws(() => R.parseRecipe(JSON.stringify({ variantId: 'x', source: SOURCE, rules: [{ from: [1, 2, 3], to: [4, 5, 6] }], extra: 1 })), /unexpected field/);
  A.throws(() => R.parseRecipe(JSON.stringify({ schemaVersion: 2, variantId: 'x', source: SOURCE, rules: [{ from: [1, 2, 3], to: [4, 5, 6] }] })), /schema/);
});

test('invalid rules, colors and provenance are rejected with typed errors', () => {
  A.throws(() => R.defineRecolor({ variantId: 'x', source: SOURCE, rules: [] }), /rules required/);
  A.throws(() => R.defineRecolor({ variantId: 'x', source: SOURCE, rules: [{ from: [1, 2], to: [3, 4, 5] }] }), /invalid rule 0 from/);
  A.throws(() => R.defineRecolor({ variantId: 'x', source: SOURCE, rules: [{ from: [1, 2, 3, 4], to: [3, 4, 5] }] }), /invalid rule 0 from/);
  A.throws(() => R.defineRecolor({ variantId: 'x', source: SOURCE, rules: [{ from: [1, 2, 256], to: [3, 4, 5] }] }), /channel 2/);
  A.throws(() => R.defineRecolor({ variantId: 'x', source: SOURCE, rules: [{ from: [1, 2, 3], to: [1, 2, 3] }] }), /maps a color to itself/);
  A.throws(() => R.defineRecolor({ variantId: 'x', source: SOURCE, rules: [{ from: [1, 2, 3], to: [4, 5, 6] }, { from: [1, 2, 3], to: [7, 8, 9] }] }), /duplicate source color/);
  A.throws(() => R.defineRecolor({ variantId: 'x', source: SOURCE, rules: [{ from: [1, 2, 3], to: [4, 5, 6], easing: 1 }] }), /unexpected fields/);
  A.throws(() => R.defineRecolor({ variantId: 'bad id', source: SOURCE, rules: [{ from: [1, 2, 3], to: [4, 5, 6] }] }), /variant ID/);
  A.throws(() => R.defineRecolor({ variantId: 'x', source: { ...SOURCE, rights: 'stolen' }, rules: [{ from: [1, 2, 3], to: [4, 5, 6] }] }), /rights/);
  A.throws(() => R.defineRecolor({ variantId: 'x', source: { ...SOURCE, sourceFileDigest: 'xyz' }, rules: [{ from: [1, 2, 3], to: [4, 5, 6] }] }), /digest/);
  A.throws(() => R.defineRecolor({ variantId: 'x', source: { assetId: 'a' }, rules: [{ from: [1, 2, 3], to: [4, 5, 6] }] }), /FX-SHEET-RECOLOR/);
  A.throws(() => R.defineRecolor({ variantId: 'x', source: SOURCE, rules: [{ from: [1, 2, 3], to: [4, 5, 6] }], extra: 1 }), /unexpected field/);
});

test('invalid frames, recipes and options are rejected without partial output', () => {
  const f = frame(2, 2, (p, w) => put(p, w, 0, 0, [1, 2, 3, 255]));
  const r = recipe([{ from: [1, 2, 3], to: [4, 5, 6] }]);
  A.throws(() => R.applyRecolor([], r), /frames required/);
  A.throws(() => R.applyRecolor([f], {}), /invalid recipe/);
  A.throws(() => R.applyRecolor([f], { ...r, ruleCount: 2 }), /rule count/);
  A.throws(() => R.applyRecolor([f], r, { mystery: true }), /unexpected field/);
  A.throws(() => R.applyRecolor([f], r, { recolorTransparent: 'yes' }), /recolorTransparent/);
  A.throws(() => R.applyRecolor([{ width: 2, height: 2, pixels: new Uint8Array(3) }], r), /frame pixels/);
  A.throws(() => R.applyRecolor([{ width: 2, height: 3, pixels: f.pixels }], r), /frame pixels/);
  A.throws(() => R.applyRecolor([{ width: 0, height: 2, pixels: f.pixels }], r), /frame width/);
  A.throws(() => R.analyzePalette([], {}), /frames required/);
  A.throws(() => R.analyzePalette([f], { includeTranslucent: 1 }), /includeTranslucent/);
  A.throws(() => R.analyzePalette([f], { opaqueOnly: true }), /unexpected field/);
});

test('a recipe that matches nothing reports NO_MATCHING_COLORS and keeps bytes', () => {
  const f = frame(2, 1, (p, w) => { put(p, w, 0, 0, [1, 2, 3, 128]); put(p, w, 1, 0, [4, 5, 6, 255]); });
  const out = R.applyRecolor([f], recipe([{ from: [9, 9, 9], to: [8, 8, 8] }]));
  A.deepEqual(out.warnings.map(w => w.code), ['NO_MATCHING_COLORS']);
  A.equal(out.stats.changedPixels, 0);
  A.deepEqual(Array.from(out.frames[0].pixels), Array.from(f.pixels));
});

test('color profile metadata passes through by reference', () => {
  const profile = Object.freeze({ name: 'sRGB', bytes: new Uint8Array([1, 2, 3]) });
  const f = { ...frame(2, 2, (p, w) => put(p, w, 0, 0, [1, 2, 3, 255])), colorProfile: profile };
  const out = R.applyRecolor([f], recipe([{ from: [1, 2, 3], to: [4, 5, 6] }]));
  A.equal(out.frames[0].colorProfile, profile);
  A.equal(out.sources[0].colorProfile, profile);
  A.equal(R.analyzePalette([f]).entries.length, 1);
});
