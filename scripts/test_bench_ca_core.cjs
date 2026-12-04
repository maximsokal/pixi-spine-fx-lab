'use strict';
// Regression guard for scripts/bench_ca_core.cjs. It asserts the harness emits
// a complete machine-readable report and that a tiny run finishes inside a
// generous timeout. It never asserts absolute speed: timings are machine- and
// load-dependent, so only shape, ranges and deterministic checksums are checked.
const A = require('node:assert/strict'), { test } = require('node:test');
const { execFileSync } = require('node:child_process');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const BENCH = path.join(__dirname, 'bench_ca_core.cjs');
const CASES = ['ca-life-run', 'front-bfs-full', 'ca-mask', 'front-mask'];

function runQuick() {
  const stdout = execFileSync(process.execPath, [BENCH, '--quick', '--json'], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 120000 // generous: the quick config normally finishes well under 5 s including startup
  });
  return JSON.parse(stdout);
}

function assertCase(entry, expectedSamples) {
  A.ok(CASES.includes(entry.name), 'known case ' + entry.name);
  A.equal(typeof entry.unit, 'string');
  A.equal(typeof entry.detail, 'string');
  A.ok(entry.detail.length > 0, entry.name + ' has a work description');
  A.ok(Number.isInteger(entry.unitsPerWork) && entry.unitsPerWork >= 1, entry.name + ' unitsPerWork');
  A.ok(Number.isInteger(entry.batch) && entry.batch >= 1, entry.name + ' batch');
  A.equal(entry.samplesMs.length, expectedSamples, entry.name + ' sample count');
  for (const value of entry.samplesMs) A.ok(Number.isFinite(value) && value > 0, entry.name + ' sample is a positive finite ms value');
  const { min, median, max } = entry.msPerUnit;
  for (const value of [min, median, max]) A.ok(Number.isFinite(value) && value > 0, entry.name + ' msPerUnit is positive and finite');
  A.ok(min <= median && median <= max, entry.name + ' min <= median <= max');
  A.ok(Number.isFinite(entry.unitsPerSec) && entry.unitsPerSec > 0, entry.name + ' unitsPerSec');
  A.ok(entry.spreadPct === null || (Number.isFinite(entry.spreadPct) && entry.spreadPct >= 0), entry.name + ' spreadPct');
  A.ok(Number.isInteger(entry.heapDeltaBytes), entry.name + ' heap delta is an integer byte count');
  A.ok(['gc', 'approx-no-gc'].includes(entry.heapDeltaMethod), entry.name + ' heap delta method');
  A.match(entry.checksum, /^[0-9a-f]{8}$/, entry.name + ' checksum');
}

test('quick benchmark produces valid JSON with every required field', () => {
  const report = runQuick();
  A.equal(report.harness, 'bench_ca_core');
  A.equal(report.schemaVersion, 1);
  A.equal(typeof report.createdAt, 'string');
  A.ok(!Number.isNaN(Date.parse(report.createdAt)), 'createdAt is a date');
  const env = report.environment;
  A.match(env.node, /^v\d+\.\d+\.\d+$/);
  A.equal(typeof env.platform, 'string');
  A.equal(typeof env.arch, 'string');
  A.ok(typeof env.cpu === 'string' && env.cpu.length > 0);
  A.ok(Number.isInteger(env.cpuCount) && env.cpuCount >= 1);
  A.ok(Number.isInteger(env.totalMemoryBytes) && env.totalMemoryBytes > 0);
  A.equal(typeof env.gcExposed, 'boolean');
  const config = report.config;
  A.equal(config.mode, 'quick');
  A.deepEqual(config.sizes, [16]);
  A.ok(Number.isInteger(config.steps) && config.steps >= 1);
  A.ok(Number.isInteger(config.runs) && config.runs >= 1);
  A.equal(config.warmupRuns, 1);
  A.equal(config.seed, 0x12345678);
  A.ok(config.density > 0 && config.density < 1);
  A.deepEqual([...config.cases].sort(), [...CASES].sort());
  A.equal(report.results.length, 1);
  const [result] = report.results;
  A.equal(result.width, 16);
  A.equal(result.height, 16);
  A.equal(result.cells, 256);
  A.deepEqual(result.cases.map(entry => entry.name).sort(), [...CASES].sort());
  for (const entry of result.cases) assertCase(entry, config.runs);
});

test('quick benchmark is deterministic apart from timings (checksums replay)', () => {
  const first = runQuick(), second = runQuick();
  const checksums = report => report.results.map(result => result.cases.map(entry => entry.name + ':' + entry.checksum).sort().join(','));
  A.deepEqual(checksums(first), checksums(second));
  // Timings must still be present and ordered in the replay.
  for (const result of second.results) for (const entry of result.cases) {
    A.ok(entry.msPerUnit.min <= entry.msPerUnit.median && entry.msPerUnit.median <= entry.msPerUnit.max);
  }
});
