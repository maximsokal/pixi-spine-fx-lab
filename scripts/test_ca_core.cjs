'use strict';
const A = require('node:assert/strict'), { test } = require('node:test');
const CA = () => require('../assets/template/src/ca-core.js');

function state(rows) {
  const height = rows.length, width = rows[0].length;
  for (const row of rows) A.equal(row.length, width, 'fixture rows must be rectangular');
  const cells = new Uint8Array(width * height);
  rows.forEach((row, y) => { for (let x = 0; x < width; x++) cells[y * width + x] = row[x] === '#' ? 1 : 0; });
  return CA().state({ width, height, cells });
}
function lines(value) {
  const out = [];
  for (let y = 0; y < value.height; y++) {
    let row = '';
    for (let x = 0; x < value.width; x++) row += value.cells[y * value.width + x] ? '#' : '.';
    out.push(row);
  }
  return out;
}
const LIFE = { rule: 'life', neighborhood: 8, boundary: 'dead' };

test('state and createGrid expose exact binary rows', () => {
  const s = state(['.#.', '##.']);
  A.deepEqual(lines(s), ['.#.', '##.']);
  A.equal(s.width, 3); A.equal(s.height, 2);
  const g = CA().createGrid({ width: 2, height: 2 });
  A.deepEqual([...g.cells], [0, 0, 0, 0]);
  A.deepEqual([...CA().createGrid({ width: 2, height: 1, fill: 1 }).cells], [1, 1]);
  A.deepEqual([...CA().toMask(s)], [0, 255, 0, 255, 255, 0]);
});

test('Conway glider on a bounded 8x8 grid translates by (1,1) after four generations', () => {
  const initial = state([
    '........',
    '..#.....',
    '...#....',
    '.###....',
    '........',
    '........',
    '........',
    '........'
  ]);
  const fourth = CA().run(initial, { ...LIFE, steps: 4 });
  A.deepEqual(lines(fourth), [
    '........',
    '........',
    '...#....',
    '....#...',
    '..###...',
    '........',
    '........',
    '........'
  ]);
  // Period four: one more run of four translates again by exactly one cell.
  const eighth = CA().run(fourth, { ...LIFE, steps: 4 });
  A.deepEqual(lines(eighth), [
    '........',
    '........',
    '........',
    '....#...',
    '.....#..',
    '...###..',
    '........',
    '........'
  ]);
});

test('Conway blinker oscillates with period two', () => {
  const vertical = state(['.....', '..#..', '..#..', '..#..', '.....']);
  const horizontal = CA().step(vertical, LIFE);
  A.deepEqual(lines(horizontal), ['.....', '.....', '.###.', '.....', '.....']);
  A.deepEqual(lines(CA().step(horizontal, LIFE)), lines(vertical));
});

test('parity rule produces the exact center ring and then the empty grid', () => {
  const centre = state(['...', '.#.', '...']);
  const options = { rule: 'parity', neighborhood: 8, boundary: 'dead' };
  const ring = CA().step(centre, options);
  A.deepEqual(lines(ring), ['###', '#.#', '###']);
  const empty = CA().step(ring, options);
  A.deepEqual(lines(empty), ['...', '...', '...']);
  // Negative control: parity must not resurrect a pattern from an empty grid.
  A.deepEqual(lines(CA().run(empty, { ...options, steps: 7 })), ['...', '...', '...']);
});

test('negative control: life block is a still life and empty stays empty', () => {
  const block = state(['......', '.##...', '.##...', '......', '......', '......']);
  A.deepEqual(lines(CA().run(block, { ...LIFE, steps: 5 })), lines(block));
  const empty = CA().createGrid({ width: 6, height: 6 });
  A.deepEqual(lines(CA().run(empty, { ...LIFE, steps: 5 })), lines(empty));
});

test('neighborCount distinguishes dead, clamp and wrap boundaries exactly', () => {
  const s = state(['#..']);
  const count = boundary => CA().neighborCount(s, { x: 0, y: 0, neighborhood: 4, boundary });
  // 3x1 row [1,0,0] at (0,0), von Neumann.
  A.equal(count('dead'), 0);
  A.equal(count('clamp'), 3); // left/up/down clamp back onto the live cell itself
  A.equal(count('wrap'), 2);  // up/down wrap to the same row, left wraps to x=2
});

test('seeded grids replay exactly and different seeds differ', () => {
  const config = { width: 16, height: 16, seed: 1234, density: 0.5 };
  const a = CA().seed(config), b = CA().seed(config), c = CA().seed({ ...config, seed: 1235 });
  A.deepEqual(a.cells, b.cells);
  A.notDeepEqual(a.cells, c.cells);
  A.deepEqual([...CA().seed({ ...config, density: 0 }).cells], new Array(256).fill(0));
  A.deepEqual([...CA().seed({ ...config, density: 1 }).cells], new Array(256).fill(1));
});

test('seeded symmetry and scale are exact', () => {
  const w = 16, h = 16;
  const mirrored = CA().seed({ width: w, height: h, seed: 77, symmetry: 'mirror-x' });
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) A.equal(mirrored.cells[y * w + x], mirrored.cells[y * w + (w - 1 - x)]);
  const quad = CA().seed({ width: w, height: h, seed: 77, symmetry: 'quad' });
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    A.equal(quad.cells[y * w + x], quad.cells[y * w + (w - 1 - x)]);
    A.equal(quad.cells[y * w + x], quad.cells[(h - 1 - y) * w + x]);
  }
  const scaled = CA().seed({ width: w, height: h, seed: 77, scale: 4 });
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) A.equal(scaled.cells[y * w + x], scaled.cells[Math.floor(y / 4) * 4 * w + Math.floor(x / 4) * 4]);
});

test('run is deterministic and bounded by the step budget', () => {
  const start = CA().seed({ width: 12, height: 12, seed: 99, density: 0.4 });
  const once = CA().step(start, LIFE);
  A.deepEqual(CA().run(start, { ...LIFE, steps: 1 }).cells, once.cells);
  let manual = start;
  for (let i = 0; i < 5; i++) manual = CA().step(manual, LIFE);
  A.deepEqual(CA().run(start, { ...LIFE, steps: 5 }).cells, manual.cells);
  A.deepEqual(CA().run(start, { ...LIFE, steps: 0 }).cells, start.cells);
  const tiny = CA().createGrid({ width: 1, height: 1, fill: 1 });
  A.deepEqual([...CA().run(tiny, { ...LIFE, steps: 3600 }).cells], [0]);
});

test('raster propagation follows threshold-passable cells with exact arrivals', () => {
  const values = Uint8Array.of(255, 255, 0, 255, 255);
  const plan = CA().propagate({ width: 5, height: 1, values, seeds: [0], threshold: 128, neighborhood: 4, boundary: 'dead', maxSteps: 4 });
  A.deepEqual([0, 1, 2, 3, 4].map(x => plan.arrivalAt(x, 0)), [0, 1, -1, -1, -1]);
  A.deepEqual([...plan.maskAt(0)], [255, 0, 0, 0, 0]);
  A.deepEqual([...plan.maskAt(1)], [255, 255, 0, 0, 0]);
  A.deepEqual([...plan.frontierAt(1)], [0, 255, 0, 0, 0]);
  // Threshold 255 still reaches 255-valued cells, threshold 0 makes the zero cell passable too.
  A.deepEqual([0, 1, 2, 3, 4].map(x => CA().propagate({ width: 5, height: 1, values, seeds: [0], threshold: 0, neighborhood: 4, boundary: 'dead', maxSteps: 4 }).arrivalAt(x, 0)), [0, 1, 2, 3, 4]);
  A.equal(CA().propagate({ width: 5, height: 1, values, seeds: [0], threshold: 255, neighborhood: 4, boundary: 'dead', maxSteps: 4 }).arrivalAt(1, 0), 1);
});

test('raster propagation boundary modes and cutoff are exact', () => {
  const values = Uint8Array.of(255, 255, 0, 255, 255);
  const wrap = CA().propagate({ width: 5, height: 1, values, seeds: [0], threshold: 128, neighborhood: 4, boundary: 'wrap', maxSteps: 4 });
  A.deepEqual([0, 1, 2, 3, 4].map(x => wrap.arrivalAt(x, 0)), [0, 1, -1, 2, 1]);
  const cut = CA().propagate({ width: 5, height: 1, values, seeds: [0], threshold: 128, neighborhood: 4, boundary: 'wrap', maxSteps: 1 });
  A.deepEqual([0, 1, 2, 3, 4].map(x => cut.arrivalAt(x, 0)), [0, 1, -1, -1, 1]);
  A.deepEqual([...cut.maskAt(1)], [255, 255, 0, 0, 255]);
  A.deepEqual([0, 1, 2].map(x => CA().propagate({ width: 3, height: 1, values: Uint8Array.of(255, 0, 255), seeds: [0], threshold: 1, neighborhood: 4, boundary: 'clamp', maxSteps: 2 }).arrivalAt(x, 0)), [0, -1, -1]);
  A.deepEqual([0, 1, 2].map(x => CA().propagate({ width: 3, height: 1, values: Uint8Array.of(255, 0, 255), seeds: [0], threshold: 1, neighborhood: 4, boundary: 'wrap', maxSteps: 2 }).arrivalAt(x, 0)), [0, -1, 1]);
});

test('majority rule exact transition', () => {
  const cross = state(['.....', '..#..', '.###.', '..#..', '.....']);
  A.deepEqual(lines(CA().step(cross, { rule: 'majority', neighborhood: 4, boundary: 'dead' })), ['.....', '.....', '..#..', '.....', '.....']);
});

test('rule normalization is typed and rejects malformed rules', () => {
  A.deepEqual(CA().normalizeRule('life'), { type: 'count', birth: [3], survive: [2, 3] });
  A.deepEqual(CA().normalizeRule({ type: 'parity' }), { type: 'parity' });
  for (const bad of [
    'unknown',
    { type: 'count', birth: [3, 3], survive: [] },
    { type: 'count', birth: [3] },
    { type: 'count', birth: [9], survive: [] },
    { type: 'count', birth: [-1], survive: [] },
    { type: 'parity', birth: [] },
    { type: 'majority', survive: [2] },
    null
  ]) A.throws(() => CA().normalizeRule(bad), /CA invalid/);
  // A globally valid count is rejected when it exceeds the chosen neighborhood.
  A.throws(() => CA().step(state(['#']), { rule: { type: 'count', birth: [5], survive: [] }, neighborhood: 4, boundary: 'dead' }), /CA invalid/);
});

test('invalid input is rejected for every entry point', () => {
  const base = { width: 2, height: 1, cells: Uint8Array.of(1, 0) };
  for (const patch of [{ width: 0 }, { width: -1 }, { width: 1.5 }, { width: NaN }, { width: 1025 }, { height: 0 }, { height: 2.5 }, { cells: [1, 0] }, { cells: Uint8Array.of(1) }, { cells: Uint8Array.of(1, 2) }, { extra: true }]) {
    A.throws(() => CA().state({ ...base, ...patch }), /CA invalid/);
  }
  A.throws(() => CA().state(null), /CA invalid/);
  A.throws(() => CA().state([]), /CA invalid/);
  A.throws(() => CA().createGrid({ width: 0, height: 1 }), /CA invalid/);
  A.throws(() => CA().createGrid({ width: 1, height: 1, fill: 2 }), /CA invalid/);
  A.throws(() => CA().createGrid({ width: 1, height: 1, extra: 2 }), /CA invalid/);
  A.throws(() => CA().createGrid({ width: 1024, height: 1025 }), /CA invalid/);
  const seedBase = { width: 2, height: 2, seed: 1 };
  for (const patch of [{ density: -0.1 }, { density: 1.1 }, { scale: 0 }, { scale: 1.5 }, { symmetry: 'diagonal' }, { seed: 1.5 }, { seed: 2147483648 }, { extra: true }]) {
    A.throws(() => CA().seed({ ...seedBase, ...patch }), /CA invalid/);
  }
  const s = state(['#.']);
  for (const patch of [{ rule: 'unknown' }, { boundary: 'mirror' }, { neighborhood: 6 }, { extra: true }]) {
    A.throws(() => CA().step(s, { rule: 'life', neighborhood: 8, boundary: 'dead', ...patch }), /CA invalid/);
  }
  A.throws(() => CA().step(s, { rule: 'life', neighborhood: 8 }), /CA invalid/);
  for (const steps of [-1, 1.5, 3601, NaN]) A.throws(() => CA().run(s, { rule: 'life', neighborhood: 8, boundary: 'dead', steps }), /CA invalid/);
  for (const patch of [{ x: -1 }, { x: 2 }, { y: 1 }, { y: 0.5 }, { neighborhood: 5 }, { boundary: 'x' }]) {
    A.throws(() => CA().neighborCount(s, { x: 0, y: 0, neighborhood: 4, boundary: 'dead', ...patch }), /CA invalid/);
  }
  const propBase = { width: 2, height: 1, values: Uint8Array.of(255, 255), seeds: [0], threshold: 1, neighborhood: 4, boundary: 'dead', maxSteps: 2 };
  for (const patch of [
    { values: [255, 255] }, { values: Uint8Array.of(1) }, { threshold: -1 }, { threshold: 256 },
    { seeds: [] }, { seeds: [2] }, { seeds: [0, 0] }, { seeds: [0.5] }, { seeds: '0' },
    { maxSteps: -1 }, { maxSteps: 3601 }, { neighborhood: 6 }, { boundary: 'x' }, { extra: true }
  ]) A.throws(() => CA().propagate({ ...propBase, ...patch }), /CA invalid/);
  A.throws(() => CA().propagate({ width: 2, height: 1, values: Uint8Array.of(0, 255), seeds: [0], threshold: 1, neighborhood: 4, boundary: 'dead', maxSteps: 2 }), /CA invalid/);
  A.throws(() => CA().propagate({ ...propBase, maxSteps: 1 }).maskAt(2), /CA invalid/);
  A.throws(() => CA().propagate(propBase).arrivalAt(2, 0), /CA invalid/);
  A.throws(() => CA().toMask({ width: 1, height: 1, cells: Uint8Array.of(2) }), /CA invalid/);
});

test('input snapshots are isolated from caller mutation', () => {
  const cells = Uint8Array.of(1, 0, 0, 0);
  const s = CA().state({ width: 2, height: 2, cells });
  cells.fill(1);
  A.deepEqual([...s.cells], [1, 0, 0, 0]);
  const out = CA().step(s, LIFE);
  out.cells.fill(1);
  // Life on a single corner cell dies (0 live neighbors): recomputing gives the exact same result.
  A.deepEqual([...CA().step(s, LIFE).cells], [0, 0, 0, 0]);
});
