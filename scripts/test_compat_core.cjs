'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { test } = require('node:test');
const root = path.resolve(__dirname, '..');
const guard = require('./compatibility-guard.cjs');
const manifest = require('../references/compatibility/manifest.json');
const template = require('../assets/template/template.json');

function capture(fn) {
  try { fn(); } catch (error) { return error; }
  return assert.fail('expected the guard to throw');
}

test('baseline pair resolves as supported with the shipped exact pins', () => {
  const pair = guard.resolvePair({ pixiMajor: 8, spineVersion: '4.2' });
  assert.equal(pair.pairId, 'pixi8-spine4.2');
  assert.equal(pair.support, 'supported');
  assert.equal(pair.status, 'baseline');
  assert.equal(pair.usable, true);
  assert.equal(pair.requiresReview, false);
  assert.equal(pair.pixi.exactVersion, '8.22.0');
  assert.equal(pair.spine.exactVersion, '4.2.120');
  assert.equal(pair.pixi.docs, 'references/compatibility/pixi/8.md');
  assert.equal(pair.spine.docs, 'references/compatibility/spine/4.2.md');
  assert.deepEqual(pair.baseline, { pixi: '8.22.0', spine: '4.2.120' });
  assert.deepEqual(pair.requested, { pixiMajor: 8, spineVersion: '4.2' });
});

test('every declared unsupported pair rejects and names the closest supported pair', () => {
  const unsupported = manifest.pairs.filter(pair => pair.support === 'unsupported');
  assert.equal(unsupported.length, 8);
  for (const pair of unsupported) {
    const error = capture(() => guard.resolvePair({ pixiMajor: pair.pixiMajor, spineVersion: pair.spine }));
    assert.equal(error.code, 'ERR_COMPAT_VERSION', pair.id);
    assert.match(error.message, new RegExp('unsupported pair Pixi ' + pair.pixiMajor + ' \\+ Spine ' + pair.spine.replace('.', '\\.')));
    assert.match(error.message, /Closest supported pair: Pixi 8 \+ Spine 4\.2/);
    assert.match(error.message, /8\.22\.0 \+ Spine 4\.2\.120/);
    assert.ok(error.closest, pair.id + ' must report a nearest catalog pair');
    assert.notEqual(error.closest.support, 'unsupported');
  }
  const nearest = capture(() => guard.resolvePair({ pixiMajor: 5, spineVersion: '4.2' }));
  assert.equal(nearest.closest.pairId, 'pixi5-spine4.1');
  assert.match(nearest.message, /Nearest catalog pair: Pixi 5 \+ Spine 4\.1 \(experimental\)/);
});

test('experimental pairs resolve honestly but never as usable support', () => {
  const experimental = manifest.pairs.filter(pair => pair.support === 'experimental');
  assert.equal(experimental.length, 15);
  for (const entry of experimental) {
    const pair = guard.resolvePair({ pixiMajor: entry.pixiMajor, spineVersion: entry.spine });
    assert.equal(pair.support, 'experimental', entry.id);
    assert.equal(pair.usable, false, entry.id);
    assert.equal(pair.requiresReview, true, entry.id);
    assert.equal(pair.pixi.exactVersion, null, entry.id);
    assert.equal(pair.spine.exactVersion, null, entry.id);
  }
  const error = capture(() => guard.assertSupportedPair({ pixiMajor: 7, spineVersion: '4.3' }));
  assert.equal(error.code, 'ERR_COMPAT_SUPPORT');
  assert.match(error.message, /experimental, not supported/);
  assert.match(error.message, /Only Pixi 8 \+ Spine 4\.2 \(Pixi 8\.22\.0 \+ Spine 4\.2\.120\) is supported/);
});

test('guard returns exactly one Pixi module and one Spine module descriptor', () => {
  const pixiKeys = ['docs', 'exactVersion', 'major', 'renderers', 'runtimePackage', 'vendorModule'];
  const spineKeys = ['docs', 'exactVersion', 'majorMinor', 'runtimeFamily', 'runtimePackage', 'vendorModule'];
  for (const request of [{ pixiMajor: 8, spineVersion: '4.2' }, { pixiMajor: 7, spineVersion: '4.3' }, { pixiMajor: 5, spineVersion: '3.7' }]) {
    const pair = guard.resolvePair(request);
    assert.ok(!Array.isArray(pair.pixi));
    assert.ok(!Array.isArray(pair.spine));
    assert.deepEqual(Object.keys(pair.pixi).sort(), pixiKeys);
    assert.deepEqual(Object.keys(pair.spine).sort(), spineKeys);
    assert.equal(pair.pixi.major, request.pixiMajor);
    assert.equal(pair.spine.majorMinor, request.spineVersion);
    const serialized = JSON.stringify(pair);
    for (const module of manifest.pixiModules.filter(entry => entry.major !== request.pixiMajor)) assert.ok(!serialized.includes(module.docs), 'must not load ' + module.docs);
    for (const module of manifest.spineModules.filter(entry => entry.majorMinor !== request.spineVersion)) assert.ok(!serialized.includes(module.docs), 'must not load ' + module.docs);
  }
});

test('malformed requests are rejected before any lookup', () => {
  const malformed = [
    undefined, null, [], 'pixi8',
    {},
    { pixiMajor: '8', spineVersion: '4.2' },
    { pixiMajor: 8.5, spineVersion: '4.2' },
    { pixiMajor: 9, spineVersion: '4.2' },
    { pixiMajor: 4, spineVersion: '4.2' },
    { pixiMajor: 8, spineVersion: 4.2 },
    { pixiMajor: 8, spineVersion: '4' },
    { pixiMajor: 8, spineVersion: '4.2.120' },
    { pixiMajor: 8, spineVersion: '4.2.1.2' },
    { pixiMajor: 8, spineVersion: 'v4.2' },
    { pixiMajor: 8, spineVersion: '4.x' },
    { pixiMajor: 8, spineVersion: '04.2' },
    { pixiMajor: 8, spineVersion: ' 4.2' },
    { pixiMajor: 8, spineVersion: '4.2-beta' },
    { pixiMajor: 8, spineVersion: '' },
    { pixiMajor: 8, spineVersion: '4.2', pixiVersion: '8.22.0' },
    { pixiMajor: 8, spineVersion: '4.2', extra: true }
  ];
  for (const request of malformed) {
    const error = capture(() => guard.resolvePair(request));
    assert.equal(error.code, 'ERR_COMPAT_REQUEST', JSON.stringify(request));
    assert.match(error.message, /^COMPAT GUARD: /);
  }
});

test('manifest integrity: unique pairs, parseable pins and shipped-baseline agreement', () => {
  assert.equal(manifest.pairs.length, 24);
  assert.equal(new Set(manifest.pairs.map(pair => pair.pixiMajor + ':' + pair.spine)).size, 24);
  assert.equal(new Set(manifest.pairs.map(pair => pair.id)).size, 24);
  assert.deepEqual(guard.summarize(), { total: 24, supported: 1, experimental: 15, unsupported: 8 });
  for (const pin of [manifest.baseline.pixi.exactVersion, manifest.baseline.spine.exactVersion]) assert.match(pin, /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/);
  assert.equal(template.runtime.pixi, manifest.baseline.pixi.exactVersion);
  assert.equal(template.runtime.spinePixiV8, manifest.baseline.spine.exactVersion);
  assert.equal(template.runtime.spineExport, manifest.baseline.spine.spineExport);
  assert.deepEqual(template.browserScripts, [manifest.baseline.pixi.vendorModule, manifest.baseline.spine.vendorModule]);
  for (const module of [...manifest.pixiModules, ...manifest.spineModules]) assert.ok(fs.existsSync(path.join(root, module.docs)), 'missing guide ' + module.docs);
});

test('manifest validation fails closed on duplicates, bad pins and unsafe claims', () => {
  const mutations = [
    bad => { bad.pairs[1] = structuredClone(bad.pairs[0]); },
    bad => { bad.pairs.find(pair => pair.id === 'pixi8-spine4.2').exactPins.spine = '4.2'; },
    bad => { bad.baseline.spine.exactVersion = '4.2.121'; },
    bad => { bad.pairs[0].support = 'supported'; },
    bad => { bad.pixiModules[0].renderers = ['webgpu']; },
    bad => { bad.pairs.find(pair => pair.support === 'unsupported').runtimePackage = 'pixi-spine'; },
    bad => { bad.policy.fallback = 'allowed'; },
    bad => { delete bad.licensing.spine; }
  ];
  for (const mutate of mutations) {
    const bad = structuredClone(manifest);
    mutate(bad);
    const error = capture(() => guard.validateManifest(bad));
    assert.equal(error.code, 'ERR_COMPAT_MANIFEST');
    assert.match(error.message, /invalid manifest/);
  }
});

test('no silent fallback: a rejected or experimental request never returns the baseline', () => {
  const error = capture(() => guard.resolvePair({ pixiMajor: 8, spineVersion: '3.7' }));
  assert.equal(error.code, 'ERR_COMPAT_VERSION');
  const experimental = guard.resolvePair({ pixiMajor: 7, spineVersion: '4.3' });
  assert.equal(experimental.pairId, 'pixi7-spine4.3');
  assert.notEqual(experimental.pixi.major, 8);
  assert.notEqual(experimental.spine.majorMinor, '4.2');
});

test('CLI prints a descriptor for the baseline and exits 1 for an unsupported pair', () => {
  const cli = path.join(root, 'scripts', 'compatibility-guard.cjs');
  const ok = spawnSync(process.execPath, [cli, 'resolve', '8', '4.2'], { encoding: 'utf8' });
  assert.equal(ok.status, 0, ok.stderr);
  assert.equal(JSON.parse(ok.stdout).pairId, 'pixi8-spine4.2');
  const rejected = spawnSync(process.execPath, [cli, 'assert', '8', '3.7'], { encoding: 'utf8' });
  assert.equal(rejected.status, 1);
  assert.match(rejected.stderr, /unsupported pair Pixi 8 \+ Spine 3\.7/);
  assert.equal(rejected.stdout, '');
});
