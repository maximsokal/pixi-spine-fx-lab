'use strict';
// CPU benchmark for the FxCA primitives versus the existing cellular-front BFS.
// Node stdlib only. Every number is a real measurement: warmup, batched samples,
// median of `runs` samples with min/max noise, and a heap delta around one
// isolated run (gc() before/after only when --expose-gc is available).
//
// Usage:
//   node scripts/bench_ca_core.cjs                 # full run, human table
//   node scripts/bench_ca_core.cjs --json          # full run, JSON only
//   node scripts/bench_ca_core.cjs --quick         # tiny config for the harness test
//   node --expose-gc scripts/bench_ca_core.cjs     # accurate heap deltas
//   node scripts/bench_ca_core.cjs --sizes=64,128 --steps=20 --runs=3
//
// Work equivalence (documented, not assumed silent): one full-grid BFS visit
// probes exactly cells x 8 neighbours, the same neighbour-probe count as one
// FxCA step over the whole grid with the Moore neighbourhood. The BFS is a
// single irreversible sweep; FxCA is N synchronous generations. They are
// compared per sweep, never summed across different amounts of work.

const os = require('node:os');
const CA = require('../assets/template/src/ca-core.js');
const FxCellularFront = require('../assets/template/src/cellular-front.js');

const SEED = 0x12345678; // fixed for reproducibility
const DENSITY = 0.3;
const CASES = ['ca-life-run', 'front-bfs-full', 'ca-mask', 'front-mask'];

const argv = process.argv.slice(2);
const hasFlag = name => argv.includes('--' + name);
function option(name, fallback) {
  const prefix = '--' + name + '=';
  const hit = argv.find(arg => arg.startsWith(prefix));
  return hit === undefined ? fallback : hit.slice(prefix.length);
}
function intOption(name, fallback) {
  const raw = option(name, String(fallback));
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1) throw new Error('--' + name + ' must be a positive integer, got ' + raw);
  return value;
}

const QUICK = hasFlag('quick');
const config = {
  mode: QUICK ? 'quick' : 'full',
  sizes: option('sizes', QUICK ? '16' : '64,128,256').split(',').map(value => {
    const size = Number(value);
    if (!Number.isInteger(size) || size < 8 || size > 1024) throw new Error('size must be an integer in [8, 1024], got ' + value);
    return size;
  }),
  steps: QUICK ? 3 : intOption('steps', 50),
  runs: QUICK ? 2 : intOption('runs', 5),
  warmupRuns: 1,
  minSampleMs: QUICK ? 2 : 20,
  maxBatch: 64,
  seed: SEED,
  density: DENSITY
};

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}
const round6 = value => Math.round(value * 1e6) / 1e6;

function fnv1a(bytes) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) {
    hash ^= bytes[i];
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}
function checksumArrivals(plan, width, height) {
  let hash = 0x811c9dc5;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    hash ^= (plan.arrivalAt(x, y) + 1) & 0xff;
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

// Keep the measured result reachable so the heap delta includes it.
let heapHold = null;
function measureHeap(work) {
  const gc = typeof global.gc === 'function';
  if (gc) global.gc();
  const before = process.memoryUsage().heapUsed;
  heapHold = work();
  const after = process.memoryUsage().heapUsed;
  heapHold = null;
  return { bytes: after - before, method: gc ? 'gc' : 'approx-no-gc' };
}

function benchCase(definition) {
  const unitsPerWork = definition.unitsPerWork || 1;
  // Heap first, so timing-loop garbage does not contaminate the approximation.
  const heap = measureHeap(definition.work);
  for (let i = 0; i < config.warmupRuns; i++) definition.work();
  // Calibrate a batch so each timed sample lasts at least minSampleMs.
  let batch = 1;
  for (;;) {
    const started = process.hrtime.bigint();
    for (let i = 0; i < batch; i++) definition.work();
    const elapsedMs = Number(process.hrtime.bigint() - started) / 1e6;
    if (elapsedMs >= config.minSampleMs || batch >= config.maxBatch) break;
    batch *= 2;
  }
  const samplesMs = [];
  for (let run = 0; run < config.runs; run++) {
    const started = process.hrtime.bigint();
    for (let i = 0; i < batch; i++) definition.work();
    samplesMs.push(Number(process.hrtime.bigint() - started) / 1e6 / batch / unitsPerWork);
  }
  const min = Math.min(...samplesMs), max = Math.max(...samplesMs), med = median(samplesMs);
  return {
    name: definition.name,
    unit: definition.unit,
    unitsPerWork,
    detail: definition.detail,
    batch,
    samplesMs: samplesMs.map(round6),
    msPerUnit: { min: round6(min), median: round6(med), max: round6(max) },
    unitsPerSec: med > 0 ? round6(1000 / med) : null,
    spreadPct: med > 0 ? round6(((max - min) / med) * 100) : null,
    heapDeltaBytes: heap.bytes,
    heapDeltaMethod: heap.method,
    checksum: definition.checksum
  };
}

function runSize(size) {
  const width = size, height = size, cells = width * height;
  const start = CA.seed({ width, height, seed: config.seed, density: config.density });
  const caOptions = { rule: 'life', neighborhood: 8, boundary: 'wrap', steps: config.steps };
  const finalGrid = CA.run(start, caOptions); // untimed setup, used by ca-mask

  // Wrap + Chebyshev: every cell is within ceil(max(width,height)/2) steps,
  // so a single centre nucleus makes the BFS visit (and probe) the whole grid.
  const diameter = Math.ceil(Math.max(width, height) / 2);
  const frontCells = new Uint8Array(cells);
  frontCells[Math.floor(height / 2) * width + Math.floor(width / 2)] = 1;
  const frontInput = { width, height, cells: frontCells, neighborhood: 8, boundary: 'wrap', maxSteps: diameter };
  const frontPlan = FxCellularFront.compile(frontInput); // untimed setup, used by front-mask
  let frame = 0;
  const maskCycle = diameter + 1; // maskAt accepts 0..maxSteps

  const cases = [
    {
      name: 'ca-life-run',
      unit: 'step',
      unitsPerWork: config.steps,
      detail: 'FxCA.run life B3/S23, Moore, wrap, ' + config.steps + ' steps from seeded density ' + DENSITY + ' (per step amortised over one run)',
      work: () => CA.run(start, caOptions),
      checksum: fnv1a(finalGrid.cells)
    },
    {
      name: 'front-bfs-full',
      unit: 'sweep',
      detail: 'FxCellularFront.compile, 1 centre nucleus, Moore, wrap, maxSteps=' + diameter + ' (visits all ' + cells + ' cells once)',
      work: () => FxCellularFront.compile(frontInput),
      checksum: checksumArrivals(frontPlan, width, height)
    },
    {
      name: 'ca-mask',
      unit: 'frame',
      detail: 'FxCA.toMask of the ' + config.steps + '-step evolved grid (full-grid raster export)',
      work: () => CA.toMask(finalGrid),
      checksum: fnv1a(CA.toMask(finalGrid))
    },
    {
      name: 'front-mask',
      unit: 'frame',
      detail: 'FxCellularFront maskAt(t), t cycling 0..' + diameter + ' (full-grid raster export)',
      work: () => frontPlan.maskAt(frame++ % maskCycle),
      checksum: fnv1a(frontPlan.maskAt(Math.min(config.steps, diameter)))
    }
  ];
  return { width, height, cells, cases: cases.map(benchCase) };
}

function environment() {
  const cpus = os.cpus();
  return {
    node: process.version,
    platform: process.platform,
    arch: process.arch,
    cpu: cpus.length ? cpus[0].model.trim() : 'unknown',
    cpuCount: cpus.length,
    totalMemoryBytes: os.totalmem(),
    gcExposed: typeof global.gc === 'function'
  };
}

function formatBytes(bytes) {
  const sign = bytes < 0 ? '-' : '';
  const value = Math.abs(bytes);
  if (value >= 1024 * 1024) return sign + (value / (1024 * 1024)).toFixed(2) + ' MiB';
  if (value >= 1024) return sign + (value / 1024).toFixed(1) + ' KiB';
  return sign + value + ' B';
}

function printTable(report) {
  const env = report.environment;
  console.log('bench_ca_core - CPU-only FxCA vs cellular-front benchmark');
  console.log('Node ' + env.node + ' | ' + env.platform + ' ' + env.arch + ' | ' + env.cpu + ' | ' + env.cpuCount + ' threads | ' + formatBytes(env.totalMemoryBytes) + ' RAM | gc: ' + (env.gcExposed ? 'exposed' : 'NOT exposed (heap delta is an approximation)'));
  console.log('config: sizes ' + report.config.sizes.join(',') + ' | ' + report.config.steps + ' steps | ' + report.config.runs + ' samples + ' + report.config.warmupRuns + ' warmup | seed ' + report.config.seed + ' | density ' + report.config.density);
  console.log('');
  const header = ['size', 'case', 'unit', 'median', 'min', 'max', 'spread', 'units/s', 'heap'].map((value, index) => value.padEnd([5, 15, 6, 11, 11, 11, 8, 12, 10][index]));
  console.log(header.join(''));
  for (const result of report.results) {
    for (const entry of result.cases) {
      const row = [
        String(result.width).padEnd(5),
        entry.name.padEnd(15),
        entry.unit.padEnd(6),
        (entry.msPerUnit.median.toFixed(3) + ' ms').padEnd(11),
        (entry.msPerUnit.min.toFixed(3) + ' ms').padEnd(11),
        (entry.msPerUnit.max.toFixed(3) + ' ms').padEnd(11),
        ((entry.spreadPct === null ? '-' : entry.spreadPct.toFixed(1) + '%')).padEnd(8),
        (entry.unitsPerSec === null ? '-' : entry.unitsPerSec.toFixed(1)).padEnd(12),
        formatBytes(entry.heapDeltaBytes).padEnd(10)
      ];
      console.log(row.join(''));
    }
  }
  console.log('');
  console.log('ms/unit is the median of ' + report.config.runs + ' batched samples; spread = (max-min)/median.');
  console.log('heap delta = heapUsed after - before around one isolated run (' + (env.gcExposed ? 'gc() before' : 'no gc available: approximation') + ').');
}

const results = config.sizes.map(runSize);
const report = {
  harness: 'bench_ca_core',
  schemaVersion: 1,
  createdAt: new Date().toISOString(),
  environment: environment(),
  config: { ...config, cases: CASES },
  notes: 'CPU-only single-process measurement in Node. No GPU backend exists in this repository, so no GPU numbers are reported.'
  , results
};

if (hasFlag('json')) console.log(JSON.stringify(report, null, 2));
else printTable(report);
