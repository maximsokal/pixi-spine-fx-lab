'use strict';
const A = require('node:assert/strict'), { test } = require('node:test');
const fs = require('node:fs'), path = require('node:path'), { createHash } = require('node:crypto'), { crc32 } = require('node:zlib');
const S = require('../assets/template/src/sheet-core.js');

const FIX = path.join(__dirname, 'fixtures', 'sheet-intake');
const read = name => new Uint8Array(fs.readFileSync(path.join(FIX, name)));
const alphaOf = pixels => { const alpha = new Uint8Array(pixels.length / 4); for (let i = 0; i < alpha.length; i++) alpha[i] = pixels[i * 4 + 3]; return alpha; };
const codes = warnings => warnings.map(w => w.code);

function chunk(type, data = Buffer.alloc(0)) {
  const body = Buffer.alloc(data.length + 12);
  body.writeUInt32BE(data.length);
  body.write(type, 4);
  data.copy(body, 8);
  body.writeUInt32BE(crc32(body.subarray(4, -4)), body.length - 4);
  return body;
}
function withChunk(bytes, type, data) {
  const b = Buffer.from(bytes), ihdrEnd = 8 + 12 + 13;
  return new Uint8Array(Buffer.concat([b.subarray(0, ihdrEnd), chunk(type, data), b.subarray(ihdrEnd)]));
}
function manifestInput(extra = {}) {
  return {
    assetId: 'flame-art', clipId: 'loop', rights: 'user-owned', width: 64, height: 64,
    sourceCells: [{ x: 1, y: 1, width: 30, height: 30 }, { x: 33, y: 1, width: 30, height: 30 }, { x: 1, y: 33, width: 30, height: 30 }, { x: 33, y: 33, width: 30, height: 30 }],
    gridColumns: 2, alphaMode: 'straight', fps: 30, loop: true, sourceBytes: read('png_rgba_2x2.png'),
    ...extra,
  };
}
const MANIFEST_KEYS = ['schemaVersion', 'assetId', 'sourceFileDigest', 'rights', 'width', 'height', 'sourceCells', 'normalizedFrameWidth', 'normalizedFrameHeight', 'frameCount', 'gridColumns', 'alphaMode', 'fps', 'frameDuration', 'clipId', 'loop', 'warnings'];

test('file intake parses PNG, WebP and JPEG headers with alpha, colour space and size', () => {
  const png = S.parseSheetFile(read('png_rgba_2x2.png'));
  A.equal(png.format, 'png'); A.equal(png.width, 64); A.equal(png.height, 64); A.equal(png.hasAlpha, true); A.equal(png.fileSize, read('png_rgba_2x2.png').length);
  const webp = S.parseSheetFile(read('webp_rgba_lossless.webp'));
  A.equal(webp.format, 'webp'); A.equal(webp.width, 64); A.equal(webp.height, 64); A.equal(webp.hasAlpha, true); A.equal(webp.colorSpace, 'srgb');
  const jpeg = S.parseSheetFile(read('jpeg_opaque.jpg'));
  A.equal(jpeg.format, 'jpeg'); A.equal(jpeg.width, 16); A.equal(jpeg.height, 16); A.equal(jpeg.hasAlpha, false);
  A.equal(S.parseSheetFile(read('png_rgb_opaque.png')).hasAlpha, false);
  A.equal(S.parseSheetFile(read('png_indexed.png')).hasAlpha, true);
});

test('PNG colour-space chunks and structural corruption are reported honestly', () => {
  const png = read('png_rgba_2x2.png');
  A.equal(S.parseSheetFile(png).colorSpace, 'unknown');
  A.equal(S.parseSheetFile(withChunk(png, 'sRGB', Buffer.from([0]))).colorSpace, 'srgb');
  A.equal(S.parseSheetFile(withChunk(png, 'iCCP', Buffer.from('profile\0\0'))).colorSpace, 'icc');
  A.equal(S.parseSheetFile(withChunk(png, 'gAMA', Buffer.alloc(4))).colorSpace, 'gamma');
  A.throws(() => S.parseSheetFile(withChunk(png, 'acTL', Buffer.alloc(8))), /animated PNG/);
  A.throws(() => S.parseSheetFile(withChunk(png, 'ABCD')), /unsupported critical PNG chunk/);
  const bad = new Uint8Array(png); bad[30] ^= 1;
  A.throws(() => S.parseSheetFile(bad), /CRC/);
});

test('truncated PNG, WebP and JPEG files are rejected', () => {
  const png = read('png_rgba_2x2.png'), webp = read('webp_rgba_lossless.webp'), jpeg = read('jpeg_opaque.jpg');
  A.throws(() => S.parseSheetFile(png.subarray(0, png.length - 5)), /truncated|IEND/);
  A.throws(() => S.parseSheetFile(webp.subarray(0, webp.length - 2)), /truncated|RIFF/);
  A.throws(() => S.parseSheetFile(jpeg.subarray(0, jpeg.length - 2)), /truncated|EOI/);
  A.throws(() => S.parseSheetFile(new Uint8Array([1, 2, 3, 4])), /unsupported file format/);
});

test('PNG decode preserves RGBA for colour type 6, palette+tRNS and gray+alpha', async () => {
  const sheet = await S.decodePng(read('png_rgba_2x2.png'));
  A.equal(sheet.width, 64); A.equal(sheet.height, 64);
  A.equal(sheet.pixels.length, 64 * 64 * 4);
  A.deepEqual(Array.from(sheet.pixels.slice((1 * 64 + 1) * 4, (1 * 64 + 1) * 4 + 4)), [220, 40, 40, 255]);
  A.equal(sheet.pixels[(0 * 64 + 0) * 4 + 3], 0);
  const indexed = await S.decodePng(read('png_indexed.png'));
  A.equal(indexed.pixels[3], 255); A.equal(indexed.pixels[7], 254);
  const gray = await S.decodePng(read('png_gray_alpha.png'));
  A.equal(gray.pixels[3], 0); A.equal(gray.pixels[7], 16);
});

test('foreground projection detects a clean 2x2 grid with honest confidence', async () => {
  const { width, height, pixels } = await S.decodePng(read('png_rgba_2x2.png'));
  const grid = S.detectGrid({ width, height, alpha: alphaOf(pixels) });
  A.deepEqual({ ...grid }, { columns: 2, rows: 2, confidence: grid.confidence });
  A.equal(grid.columns, 2); A.equal(grid.rows, 2);
  A.ok(grid.confidence >= 0.8 && grid.confidence < 1, 'confidence must be high but not certain');
  const strip = await S.decodePng(read('png_rgba_strip3.png'));
  const stripGrid = S.detectGrid({ width: strip.width, height: strip.height, alpha: alphaOf(strip.pixels) });
  A.equal(stripGrid.columns, 3); A.equal(stripGrid.rows, 1);
  A.ok(Object.isFrozen(grid));
});

test('tightly packed content and uneven bands produce low confidence, never false certainty', () => {
  const packed = new Uint8Array(32 * 32).fill(255);
  const single = S.detectGrid({ width: 32, height: 32, alpha: packed });
  A.equal(single.columns, 1); A.equal(single.rows, 1); A.ok(single.confidence <= 0.3);
  const uneven = new Uint8Array(40 * 10);
  for (let y = 0; y < 10; y++) for (let x = 0; x < 40; x++) if (x < 30 || x >= 35) uneven[y * 40 + x] = 255;
  const bounds = S.detectCellBounds({ width: 40, height: 10, alpha: uneven });
  A.equal(bounds.columns, 2); A.equal(bounds.uneven, true);
  A.deepEqual(bounds.columnBounds.map(b => b.width), [30, 5]);
  A.ok(bounds.confidence <= 0.3, 'uneven bands must not claim a confident grid');
  A.throws(() => S.detectGrid({ width: 40, height: 10, alpha: new Uint8Array(40 * 10) }), /no foreground/);
  A.throws(() => S.detectGrid({ width: 40, height: 10, alpha: new Uint8Array(3) }), /alpha plane/);
});

test('alpha mode detection separates straight, premultiplied and opaque fixtures', async () => {
  const straight = await S.decodePng(read('png_straight.png'));
  const s = S.detectAlphaMode({ width: straight.width, height: straight.height, pixels: straight.pixels });
  A.equal(s.mode, 'straight'); A.ok(s.confidence >= 0.85);
  const pre = await S.decodePng(read('png_premultiplied.png'));
  const p = S.detectAlphaMode({ width: pre.width, height: pre.height, pixels: pre.pixels });
  A.equal(p.mode, 'premultiplied'); A.ok(p.confidence >= 0.8 && p.confidence < 1);
  const opaque = await S.decodePng(read('png_rgb_opaque.png'));
  A.deepEqual({ ...S.detectAlphaMode({ width: opaque.width, height: opaque.height, pixels: opaque.pixels }) }, { mode: 'opaque', confidence: 1 });
  const dark = new Uint8Array(4 * 4); for (let i = 0; i < 4; i++) { dark[i * 4] = 0; dark[i * 4 + 1] = 0; dark[i * 4 + 2] = 0; dark[i * 4 + 3] = 128; }
  const d = S.detectAlphaMode({ width: 2, height: 2, pixels: dark });
  A.equal(d.mode, 'premultiplied'); A.equal(d.confidence, 0.5);
  const clear = S.detectAlphaMode({ width: 2, height: 2, pixels: new Uint8Array(16) });
  A.equal(clear.mode, 'straight'); A.equal(clear.confidence, 0);
});

test('explicit metadata grid is accepted with typed validation', () => {
  const meta = S.parseSheetMetadata({ width: 64, height: 64, columns: 2, rows: 2, frameCount: 4, frameWidth: 32, frameHeight: 32, fps: 12, loop: false });
  A.equal(meta.columns, 2); A.equal(meta.rows, 2); A.equal(meta.frameCount, 4); A.equal(meta.frameWidth, 32); A.equal(meta.frameHeight, 32);
  A.equal(meta.fps, 12); A.equal(meta.loop, false); A.equal(meta.kind, 'animation'); A.deepEqual(meta.warnings, []);
  A.deepEqual(meta.sources, { columns: 'manual', rows: 'manual', frameCount: 'manual', frameWidth: 'manual', frameHeight: 'manual', fps: 'manual', loop: 'manual' });
  A.throws(() => S.parseSheetMetadata({ width: 64, height: 64, columns: 2, rows: 2, frameCount: 5, frameWidth: 32, frameHeight: 32 }), /frame count/);
  A.throws(() => S.parseSheetMetadata({ width: 64, height: 64, columns: 2, rows: 2, fps: 0 }), /fps/);
  A.throws(() => S.parseSheetMetadata({ width: 64, height: 64, columns: 2, rows: 2, loop: 'yes' }), /loop/);
  A.throws(() => S.parseSheetMetadata({ width: 64, height: 64, mystery: 1 }), /unexpected field/);
  A.throws(() => S.parseSheetMetadata({ width: 0, height: 64 }), /width/);
});

test('manual metadata always wins over heuristic grid values', async () => {
  const { width, height, pixels } = await S.decodePng(read('png_rgba_2x2.png'));
  const grid = S.detectGrid({ width, height, alpha: alphaOf(pixels) });
  const manual = S.parseSheetMetadata({ width, height, grid, columns: 2, rows: 2, frameWidth: 32, frameHeight: 32 });
  A.equal(manual.columns, 2); A.equal(manual.rows, 2);
  A.equal(manual.sources.columns, 'manual'); A.equal(manual.sources.rows, 'manual');
  A.ok(!codes(manual.warnings).includes('GRID_HEURISTIC_LOW_CONFIDENCE'));
  const heuristic = S.parseSheetMetadata({ width: 65, height: 65, grid: S.detectCellBounds({ width, height, alpha: alphaOf(pixels) }) });
  A.equal(heuristic.columns, 2); A.equal(heuristic.rows, 2);
  A.equal(heuristic.sources.frameWidth, 'heuristic'); A.equal(heuristic.frameWidth, 30);
  A.ok(codes(heuristic.warnings).includes('TRAILING_MARGIN'));
});

test('metadata defaults are explicit warnings and a one-frame still is valid', () => {
  const implied = S.parseSheetMetadata({ width: 64, height: 64, columns: 2, rows: 2 });
  A.equal(implied.frameWidth, 32); A.equal(implied.frameHeight, 32); A.equal(implied.frameCount, 4);
  A.equal(implied.fps, 30); A.equal(implied.loop, true);
  A.deepEqual(codes(implied.warnings), ['FPS_DEFAULTED', 'LOOP_DEFAULTED']);
  const still = S.parseSheetMetadata({ width: 32, height: 32, columns: 1, rows: 1, frameCount: 1 });
  A.equal(still.kind, 'still'); A.equal(still.loop, false);
  A.deepEqual(codes(still.warnings), ['FPS_DEFAULTED', 'LOOP_DEFAULTED']);
  const bare = S.parseSheetMetadata({ width: 64, height: 64 });
  A.equal(bare.columns, 1); A.equal(bare.frameCount, 1); A.equal(bare.kind, 'still');
  A.deepEqual(codes(bare.warnings), ['GRID_DEFAULTED', 'FPS_DEFAULTED', 'LOOP_DEFAULTED']);
  const loopingStill = S.parseSheetMetadata({ width: 32, height: 32, columns: 1, rows: 1, frameCount: 1, loop: true, fps: 10 });
  A.ok(codes(loopingStill.warnings).includes('STILL_LOOP_IGNORED'));
});

test('metadata uses parsed file dimensions and rejects mismatches and multi-frame JPEG', () => {
  const file = S.parseSheetFile(read('png_rgba_2x2.png'));
  const meta = S.parseSheetMetadata({ file, columns: 2, rows: 2, frameWidth: 32, frameHeight: 32, fps: 10, loop: true });
  A.equal(meta.width, 64); A.equal(meta.height, 64);
  A.throws(() => S.parseSheetMetadata({ file, width: 32, height: 32 }), /file dimensions/);
  const jpeg = S.parseSheetFile(read('jpeg_opaque.jpg'));
  A.throws(() => S.parseSheetMetadata({ file: jpeg, columns: 2, rows: 1, frameCount: 2, frameWidth: 8, frameHeight: 16, fps: 10, loop: true }), /JPEG/);
  A.equal(S.parseSheetMetadata({ file: jpeg, columns: 1, rows: 1, frameCount: 1 }).kind, 'still');
});

test('source-cell validation rejects overlap, out-of-bounds and oversized cells', () => {
  const bounds = { width: 64, height: 64 };
  A.equal(S.validateSourceCells([{ x: 1, y: 1, width: 30, height: 30 }], bounds).ok, true);
  A.throws(() => S.validateSourceCells([{ x: 0, y: 0, width: 10, height: 10 }, { x: 5, y: 5, width: 10, height: 10 }], bounds), /overlapping/);
  A.throws(() => S.validateSourceCells([{ x: 64, y: 0, width: 5, height: 5 }], bounds), /outside/);
  A.throws(() => S.validateSourceCells([{ x: 0, y: 0, width: 20, height: 10 }], { width: 64, height: 64, frameWidth: 10, frameHeight: 10 }), /exceeds normalized frame/);
  A.throws(() => S.validateSourceCells([], bounds), /source cells/);
  A.throws(() => S.validateSourceCells([{ x: 0, y: 0, width: 0, height: 10 }], bounds), /cell width/);
});

test('a cell crossing the image edge yields NEEDS_SOURCE, never silent padding', () => {
  const result = S.validateSourceCells([{ x: 50, y: 0, width: 20, height: 10 }], { width: 64, height: 64 });
  A.equal(result.ok, false);
  A.deepEqual(result.cells[0], { x: 50, y: 0, width: 20, height: 10 });
  A.equal(result.warnings.length, 1);
  A.equal(result.warnings[0].code, 'NEEDS_SOURCE');
  A.equal(result.warnings[0].cell, 0);
  A.ok(Object.isFrozen(result.warnings[0]));
});

test('sha256 is stable, matches node crypto and changes with the bytes', () => {
  const bytes = read('png_rgba_2x2.png');
  const expected = createHash('sha256').update(bytes).digest('hex');
  A.equal(S.sha256Hex(bytes), expected);
  A.equal(S.sha256Hex(new Uint8Array(bytes)), expected);
  const changed = new Uint8Array(bytes); changed[changed.length - 1] ^= 1;
  A.notEqual(S.sha256Hex(changed), expected);
  A.equal(S.sha256Hex(new Uint8Array(0)), createHash('sha256').update(Buffer.alloc(0)).digest('hex'));
});

test('manifest is versioned, exact-fielded, frozen and carries a raw-bytes digest', () => {
  const bytes = read('png_rgba_2x2.png');
  const manifest = S.buildManifest(manifestInput());
  A.equal(manifest.schemaVersion, 1);
  A.deepEqual(Object.keys(manifest).sort(), [...MANIFEST_KEYS].sort());
  A.equal(manifest.sourceFileDigest, createHash('sha256').update(bytes).digest('hex'));
  A.equal(manifest.frameCount, 4); A.equal(manifest.normalizedFrameWidth, 30); A.equal(manifest.normalizedFrameHeight, 30);
  A.equal(manifest.frameDuration, 1 / 30);
  A.deepEqual(manifest.warnings, []);
  A.ok(Object.isFrozen(manifest) && Object.isFrozen(manifest.sourceCells) && Object.isFrozen(manifest.sourceCells[0]) && Object.isFrozen(manifest.warnings));
  const same = S.buildManifest(manifestInput({ sourceBytes: new Uint8Array(bytes) }));
  A.equal(same.sourceFileDigest, manifest.sourceFileDigest);
  const changed = new Uint8Array(bytes); changed[changed.length - 1] ^= 1;
  A.notEqual(S.buildManifest(manifestInput({ sourceBytes: changed })).sourceFileDigest, manifest.sourceFileDigest);
});

test('manifest snapshots source cells instead of aliasing caller arrays', () => {
  const cells = [{ x: 1, y: 1, width: 30, height: 30 }];
  const manifest = S.buildManifest(manifestInput({ sourceCells: cells, gridColumns: 1 }));
  cells[0].x = 20; cells.push({ x: 0, y: 0, width: 1, height: 1 });
  A.equal(manifest.sourceCells.length, 1); A.equal(manifest.sourceCells[0].x, 1);
  A.throws(() => { manifest.sourceCells[0].x = 5; }, TypeError);
});

test('manifest propagates NEEDS_SOURCE and still/declared-digest warnings', () => {
  const edge = S.buildManifest(manifestInput({ sourceCells: [{ x: 50, y: 0, width: 20, height: 10 }], gridColumns: 1 }));
  A.equal(edge.sourceCells[0].width, 20);
  A.ok(codes(edge.warnings).includes('NEEDS_SOURCE'));
  const still = S.buildManifest(manifestInput({ sourceCells: [{ x: 1, y: 1, width: 30, height: 30 }], gridColumns: 1, loop: true }));
  A.ok(codes(still.warnings).includes('STILL_LOOP_IGNORED'));
  const declared = S.buildManifest(manifestInput({ sourceBytes: undefined, sourceFileDigest: 'a'.repeat(64) }));
  A.ok(codes(declared.warnings).includes('DIGEST_DECLARED_NOT_REHASHED'));
  const low = S.buildManifest(manifestInput({ gridConfidence: 0.2, alphaConfidence: 0.3 }));
  A.ok(codes(low.warnings).includes('GRID_HEURISTIC_LOW_CONFIDENCE'));
  A.ok(codes(low.warnings).includes('ALPHA_MODE_UNCERTAIN'));
});

test('manifest rejects digest mismatch, overlap, invalid grid and invalid enums', () => {
  A.throws(() => S.buildManifest(manifestInput({ sourceFileDigest: 'b'.repeat(64) })), /does not match/);
  A.throws(() => S.buildManifest(manifestInput({ sourceBytes: undefined })), /source digest/);
  A.throws(() => S.buildManifest(manifestInput({ sourceCells: [{ x: 0, y: 0, width: 10, height: 10 }, { x: 5, y: 5, width: 10, height: 10 }], gridColumns: 1 })), /overlapping/);
  A.throws(() => S.buildManifest(manifestInput({ gridColumns: 0 })), /grid columns/);
  A.throws(() => S.buildManifest(manifestInput({ alphaMode: 'magic' })), /alpha mode/);
  A.throws(() => S.buildManifest(manifestInput({ fps: 0 })), /fps/);
  A.throws(() => S.buildManifest(manifestInput({ rights: 'maybe' })), /rights/);
  A.throws(() => S.buildManifest(manifestInput({ assetId: '../bad' })), /asset ID/);
  A.throws(() => S.buildManifest(manifestInput({ normalizedFrameWidth: 10 })), /exceeds normalized frame/);
  A.throws(() => S.buildManifest(manifestInput({ direction: 'sideways' })), /direction/);
  A.throws(() => S.buildManifest(manifestInput({ tags: ['a', 'a'] })), /duplicate tag/);
});

test('manifest stores optional direction, tags and anchor mode when requested', () => {
  const manifest = S.buildManifest(manifestInput({ direction: 'pingpong', tags: ['fire', 'loop'], anchorMode: 'center' }));
  A.equal(manifest.direction, 'pingpong');
  A.deepEqual(manifest.tags, ['fire', 'loop']);
  A.equal(manifest.anchorMode, 'center');
  A.ok(Object.isFrozen(manifest.tags));
});
