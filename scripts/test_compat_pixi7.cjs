'use strict';
// #63: PixiJS 7 adapter profile. Runtime-dependent tests are NOT RUN
// (node:test skip with a reason) when compatibility/profiles/pixi-7 is not
// installed; they never report a fake PASS. The RED header-guard test and the
// guard/status tests run without the profile because they do not load a runtime.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const Header = require('./compatibility-export-header.cjs');
const guard = require('./compatibility-guard.cjs');
const adapter = require('./adapters/pixi-7-adapter.cjs');

const FIXTURES = path.join(__dirname, 'fixtures', 'compatibility');
const fixture = name => fs.readFileSync(path.join(FIXTURES, name), 'utf8');
const BASELINE_SAMPLE = path.resolve(__dirname, '..', 'assets', 'template', 'sample', 'Doctor_head.json');
const status = adapter.profileStatus();
const NOT_INSTALLED = status.installed ? false : 'NOT RUN: ' + status.reason;
const BASELINE_42_PIN = 'pixi.js@8.22.0+@esotericsoftware/spine-pixi-v8@4.2.120+adapter@rev1';

function capture(fn) {
  try { fn(); } catch (error) { return error; }
  return assert.fail('expected the call to throw');
}

// Synthetic .skel header: 8 hash bytes (empty string) + length-prefixed version.
function skelHeader(version) {
  const chars = [...version].map(char => char.charCodeAt(0));
  return new Uint8Array([0, 0, 0, 0, 0, 0, 0, 0, chars.length + 1, ...chars]);
}

test('profile status matches the filesystem and never claims a missing runtime', () => {
  const runtimeManifest = path.join(status.absolutePath, 'node_modules', '@pixi-spine', 'runtime-3.8', 'package.json');
  assert.equal(status.installed, fs.existsSync(runtimeManifest));
  assert.equal(status.profilePath, 'compatibility/profiles/pixi-7');
  if (status.installed) {
    assert.equal(status.actual.pixiVersion, '7.4.3');
    assert.equal(status.actual.runtimeVersion, '4.0.6');
    assert.equal(status.actual.baseVersion, '4.0.6');
    assert.equal(status.reason, null);
    assert.deepEqual(status.capabilities, { pixi: true, spineJson: true, spineBinary: true, attachments: ['region'] });
  } else {
    assert.equal(status.actual, null);
    assert.match(status.reason, /not installed/);
    assert.equal(status.capabilities.pixi, false);
    assert.equal(status.capabilities.spineJson, false);
  }
});

test('RED: the 4.2 baseline header guard rejects the synthetic 3.8 export', () => {
  const text = fixture('spine-3.8-baseline.json');
  const error = capture(() => Header.assertHeader(text, '4.2', 'json'));
  assert.equal(error.code, 'ERR_SPINE_EXPORT_VERSION');
  assert.match(error.message, /Spine export 3\.8 does not match required 4\.2/);
  // A 4.3 baseline request rejects it too: only the 3.8 family may accept it.
  assert.equal(capture(() => Header.assertHeader(text, '4.3', 'json')).code, 'ERR_SPINE_EXPORT_VERSION');
});

test('GREEN: the same 3.8 export loads through the real PixiJS 7 + @pixi-spine profile', { skip: NOT_INSTALLED }, () => {
  const text = fixture('spine-3.8-baseline.json');
  // The 4.2 baseline header guard still rejects it (RED stays true).
  assert.equal(capture(() => Header.assertHeader(text, '4.2', 'json')).code, 'ERR_SPINE_EXPORT_VERSION');
  const loaded = adapter.loadSkeletonJson(text);
  assert.equal(loaded.runtime.pixiMajor, 7);
  assert.equal(loaded.runtime.pixiVersion, '7.4.3');
  assert.equal(loaded.runtime.detection, 'PIXI.VERSION constant');
  assert.equal(loaded.runtime.spineFamily, '3.8');
  assert.equal(loaded.runtime.runtimePackage, '@pixi-spine/runtime-3.8');
  assert.equal(loaded.runtime.runtimeVersion, '4.0.6');
  assert.equal(loaded.runtime.basePackage, '@pixi-spine/base');
  assert.equal(loaded.runtime.baseVersion, '4.0.6');
  assert.equal(loaded.runtime.spineNamespace, '@pixi-spine/runtime-3.8 exports');
  assert.deepEqual(loaded.skeleton, {
    version: '3.8.75',
    hash: 'synthetic-3.8',
    width: 100,
    height: 100,
    fps: 30,
    boneNames: ['root', 'child'],
    slotNames: ['slot1'],
    skinNames: ['default'],
    animationNames: ['wave'],
    eventNames: ['ping']
  });
  // Real SkeletonData queries beyond the summary, using the runtime object.
  assert.equal(loaded.skeletonData.findBone('child').parent.name, 'root');
  assert.equal(loaded.skeletonData.findAnimation('wave').duration, 1);
  const attachment = loaded.skeletonData.findSkin('default').getAttachment(0, 'region1');
  assert.equal(attachment.width, 32);
  assert.equal(attachment.height, 16);
});

test('negative: a 4.2 export is rejected by the Pixi 7 adapter', { skip: NOT_INSTALLED }, () => {
  for (const [label, text] of [
    ['synthetic 4.2 fixture', fixture('spine-4.2-baseline.json')],
    ['real Doctor_head 4.2 sample', fs.readFileSync(BASELINE_SAMPLE, 'utf8')]
  ]) {
    const error = capture(() => adapter.loadSkeletonJson(text));
    assert.equal(error.code, 'ERR_PIXI7_EXPORT_VERSION', label);
    assert.match(error.message, /Spine export 4\.2 is not a 3\.8 export/, label);
    assert.equal(capture(() => adapter.assertExportFamily(JSON.parse(text))).code, 'ERR_PIXI7_EXPORT_VERSION', label);
  }
});

test('version detection identifies PixiJS 7 and gates capabilities that differ across majors', { skip: NOT_INSTALLED }, () => {
  const runtime = adapter.detectRuntime();
  assert.equal(runtime.profileId, 'pixi-7');
  assert.equal(runtime.pixiMajor, 7);
  assert.equal(runtime.pixiVersion, '7.4.3');
  assert.equal(runtime.detection, 'PIXI.VERSION constant');
  assert.equal(runtime.domBootstrap, false);
  assert.equal(runtime.globalPixiNamespace, false);
  assert.deepEqual(runtime.capabilities, adapter.EXPECTED_CAPABILITIES);
  assert.deepEqual(runtime.capabilities, {
    assets: true,
    textureSource: false,
    baseTexture: true,
    extensions: true,
    webgpu: false,
    applicationView: true,
    applicationCanvas: false
  });
  // Present APIs: the gates return true (Pixi 7 bundles Assets).
  assert.equal(adapter.assertCapability('applicationView'), true);
  assert.equal(adapter.assertCapability('extensions'), true);
  assert.equal(adapter.assertCapability('assets'), true);
  // APIs that only exist on v8 fail honestly, never silently.
  for (const name of ['textureSource', 'webgpu']) {
    const error = capture(() => adapter.assertCapability(name));
    assert.equal(error.code, 'ERR_PIXI7_CAPABILITY', name);
    assert.match(error.message, /PixiJS 7/, name);
  }
  assert.equal(capture(() => adapter.assertCapability('renderer')).code, 'ERR_PIXI7_CAPABILITY');
});

test('binary: the 3.8 family gate rejects a 4.2 .skel header and a truncated payload fails closed', { skip: NOT_INSTALLED }, () => {
  const wrong = capture(() => adapter.loadSkeletonBinary(skelHeader('4.2.43')));
  assert.equal(wrong.code, 'ERR_PIXI7_EXPORT_VERSION');
  assert.match(wrong.message, /Spine export 4\.2 is not a 3\.8 export/);
  // A matching header reaches the real SkeletonBinary, which fails closed on
  // the truncated payload instead of silently falling back to JSON.
  const truncated = capture(() => adapter.loadSkeletonBinary(skelHeader('3.8.75')));
  assert.equal(truncated.code, undefined);
  assert.match(truncated.message, /DataView|bounds|Uint8Array|offset/i);
  // A truncated header fails closed in the shared header guard.
  assert.equal(capture(() => adapter.loadSkeletonBinary(new Uint8Array([0, 0]))).code, 'ERR_SPINE_EXPORT_HEADER');
});

test('guard integration: the pixi7-spine3.8 pair is experimental and never baseline-supported', () => {
  const pair = adapter.pairDescriptor();
  assert.equal(pair.pairId, 'pixi7-spine3.8');
  assert.equal(pair.pixi.major, 7);
  assert.equal(pair.spine.majorMinor, '3.8');
  assert.equal(pair.support, 'experimental');
  assert.equal(pair.usable, false);
  assert.equal(pair.requiresReview, true);
  const error = capture(() => guard.assertSupportedPair({ pixiMajor: 7, spineVersion: '3.8' }));
  assert.equal(error.code, 'ERR_COMPAT_SUPPORT');
  assert.match(error.message, /experimental, not supported/);
});

test('proof registry: a pixi7 key is valid only under the real Pixi 7 runtime scope', { skip: NOT_INSTALLED }, () => {
  const registry = adapter.createProofRegistry('webgl2');
  assert.deepEqual(registry.scope, adapter.proofScope('webgl2'));
  assert.equal(registry.scope.spineExportMajorMinor, '3.8');
  assert.equal(registry.scope.pixiRuntimeId, 'pixi7');
  assert.match(registry.scope.dependencyPin, /^pixi\.js@7\.4\.3\+@pixi-spine\/runtime-3\.8@4\.0\.6\+@pixi-spine\/base@4\.0\.6\+adapter@rev1$/);

  const key7 = adapter.proofKey({ assetId: 'spine-3.8-baseline.json', fixtureId: 'loader-json-pixi7-spine3.8', proofRevision: 'a'.repeat(40) });
  assert.equal(registry.register(key7, { checkId: 'VC-02', status: 'PASS', note: 'synthetic 3.8 JSON parse in the isolated Pixi 7 profile' }).status, 'registered');
  assert.equal(registry.query(key7).status, 'valid');

  // The shipped 4.2 baseline scope invalidates the Pixi 7 proof: it can only be
  // satisfied while the current runtime really is the Pixi 7 profile.
  registry.setScope({ spineExportMajorMinor: '4.2', pixiRuntimeId: 'pixi8', dependencyPin: BASELINE_42_PIN, backend: 'webgl2' });
  const invalidated = registry.query(key7);
  assert.equal(invalidated.status, 'invalidated');
  assert.match(invalidated.reason, /Spine export 3\.8 does not match current runtime 4\.2/);
  assert.match(invalidated.reason, /Pixi runtime pixi7 does not match current runtime pixi8/);
  assert.match(invalidated.reason, /dependency pin .* does not match current pin/);
  assert.equal(invalidated.evidence, undefined);

  // A 4.2 proof key is likewise never satisfied by the Pixi 7 scope.
  const key42 = { spineExportMajorMinor: '4.2', pixiRuntimeId: 'pixi8', dependencyPin: BASELINE_42_PIN, assetId: 'spine-4.2-baseline.json', backend: 'webgl2', fixtureId: 'loader-json-4.2', proofRevision: 'b'.repeat(40) };
  registry.setScope(adapter.proofScope('webgl2'));
  registry.register(key42, { checkId: 'VC-02', status: 'PASS' });
  assert.equal(registry.query(key42).status, 'invalidated');
});

test('absent profile fails closed instead of falling back to the baseline runtime', { skip: status.installed ? 'profile is installed; the absence path is exercised by temporarily removing node_modules' : false }, () => {
  for (const call of [() => adapter.detectRuntime(), () => adapter.loadSkeletonJson(fixture('spine-3.8-baseline.json')), () => adapter.loadSkeletonBinary(new Uint8Array())]) {
    const error = capture(call);
    assert.equal(error.code, 'ERR_PIXI7_NOT_INSTALLED');
    assert.match(error.message, /no baseline fallback/);
  }
  assert.equal(capture(() => adapter.createProofRegistry()).code, 'ERR_PIXI7_NOT_INSTALLED');
  // The baseline guard still resolves 4.2, proving the adapter never borrowed it.
  assert.equal(guard.resolvePair({ pixiMajor: 8, spineVersion: '4.2' }).pairId, 'pixi8-spine4.2');
});
