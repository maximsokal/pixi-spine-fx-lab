'use strict';
// #58: Spine 4.1 adapter profile. Runtime-dependent tests are NOT RUN
// (node:test skip with a reason) when compatibility/profiles/spine-4.1 is not
// installed; they never report a fake PASS. The RED header-guard test and the
// guard/status tests run without the profile because they do not load a runtime.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const Header = require('./compatibility-export-header.cjs');
const guard = require('./compatibility-guard.cjs');
const adapter = require('./adapters/spine-4.1-adapter.cjs');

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
  const runtimeManifest = path.join(status.absolutePath, 'node_modules', '@pixi-spine', 'runtime-4.1', 'package.json');
  assert.equal(status.installed, fs.existsSync(runtimeManifest));
  assert.equal(status.profilePath, 'compatibility/profiles/spine-4.1');
  if (status.installed) {
    assert.equal(status.actual.runtimeVersion, '4.0.6');
    assert.equal(status.actual.baseVersion, '4.0.6');
    assert.equal(status.actual.pixiVersion, '7.4.3');
    assert.equal(status.reason, null);
    assert.deepEqual(status.capabilities, { json: true, binary: true, attachments: ['region'] });
  } else {
    assert.equal(status.actual, null);
    assert.match(status.reason, /not installed/);
    assert.equal(status.capabilities.json, false);
    assert.equal(status.capabilities.binary, false);
  }
});

test('RED: the 4.2 baseline header guard rejects the synthetic 4.1 export', () => {
  const text = fixture('spine-4.1-baseline.json');
  const error = capture(() => Header.assertHeader(text, '4.2', 'json'));
  assert.equal(error.code, 'ERR_SPINE_EXPORT_VERSION');
  assert.match(error.message, /Spine export 4\.1 does not match required 4\.2/);
  // A 4.3 baseline request rejects it too: only the 4.1 family may accept it.
  assert.equal(capture(() => Header.assertHeader(text, '4.3', 'json')).code, 'ERR_SPINE_EXPORT_VERSION');
});

test('GREEN: the same 4.1 export loads through the real 4.1 runtime profile', { skip: NOT_INSTALLED }, () => {
  const text = fixture('spine-4.1-baseline.json');
  // The 4.2 baseline header guard still rejects it (RED stays true).
  assert.equal(capture(() => Header.assertHeader(text, '4.2', 'json')).code, 'ERR_SPINE_EXPORT_VERSION');
  const loaded = adapter.loadSkeletonJson(text);
  assert.equal(loaded.runtime.spineFamily, '4.1');
  assert.equal(loaded.runtime.runtimePackage, '@pixi-spine/runtime-4.1');
  assert.equal(loaded.runtime.runtimeVersion, '4.0.6');
  assert.equal(loaded.runtime.pixiRuntimeId, 'pixi7');
  assert.deepEqual(loaded.skeleton, {
    version: '4.1.56',
    hash: 'synthetic-4.1',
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

test('negative: a 4.2 export is rejected by the 4.1 adapter', { skip: NOT_INSTALLED }, () => {
  for (const [label, text] of [
    ['synthetic 4.2 fixture', fixture('spine-4.2-baseline.json')],
    ['real Doctor_head 4.2 sample', fs.readFileSync(BASELINE_SAMPLE, 'utf8')]
  ]) {
    const error = capture(() => adapter.loadSkeletonJson(text));
    assert.equal(error.code, 'ERR_SPINE41_EXPORT_VERSION', label);
    assert.match(error.message, /Spine export 4\.2 is not a 4\.1 export/, label);
    assert.equal(capture(() => adapter.assertExportFamily(JSON.parse(text))).code, 'ERR_SPINE41_EXPORT_VERSION', label);
  }
  // The 4.1 runtime does NOT enforce the export family by itself: it logs a
  // version error and still parses the 4.2 sample when given real attachment
  // classes. The adapter family gate above - not the runtime - is therefore
  // the version protection. This test records that fact; no structural
  // rejection is claimed.
  const core = path.join(status.absolutePath, 'node_modules', '@pixi-spine', 'runtime-4.1', 'lib', 'core');
  const { SkeletonJson } = require(path.join(core, 'SkeletonJson.js'));
  const permissive = Object.fromEntries(['Region', 'Mesh', 'BoundingBox', 'Path', 'Point', 'Clipping'].map(type => {
    const { [type + 'Attachment']: Attachment } = require(path.join(core, 'attachments', type + 'Attachment.js'));
    const method = 'new' + type + 'Attachment';
    return [method, (skin, name) => new Attachment(name)];
  }));
  assert.equal(new SkeletonJson(permissive).readSkeletonData(fs.readFileSync(BASELINE_SAMPLE, 'utf8')).version, '4.2.43');
});

test('version detection identifies the installed 4.1 runtime and gates binary loading by family', { skip: NOT_INSTALLED }, () => {
  const runtime = adapter.detectRuntime();
  assert.deepEqual(runtime, {
    profileId: 'spine-4.1',
    spineFamily: '4.1',
    detection: 'package identity @pixi-spine/runtime-4.1@4.0.6 (no runtime VERSION constant is exported)',
    runtimePackage: '@pixi-spine/runtime-4.1',
    runtimeVersion: '4.0.6',
    basePackage: '@pixi-spine/base',
    baseVersion: '4.0.6',
    pixiPackage: 'pixi.js',
    pixiVersion: '7.4.3',
    pixiRuntimeId: 'pixi7',
    parser: 'SkeletonJson+SkeletonBinary',
    capabilities: { json: true, binary: true, attachments: ['region'] }
  });
  // The 4.1 package really ships SkeletonBinary: a matching header reaches the
  // real parser, which fails closed on the truncated payload instead of
  // silently falling back to JSON. No successful binary parse is claimed
  // without a real .skel export.
  const truncated = capture(() => adapter.loadSkeletonBinary(skelHeader('4.1.56')));
  assert.equal(truncated.code, undefined);
  assert.match(truncated.message, /DataView|bounds|Uint8Array|offset/i);
  // Wrong family is rejected from the .skel header before any parse.
  const wrong = capture(() => adapter.loadSkeletonBinary(skelHeader('4.2.43')));
  assert.equal(wrong.code, 'ERR_SPINE41_EXPORT_VERSION');
  assert.match(wrong.message, /Spine export 4\.2 is not a 4\.1 export/);
  // A truncated header fails closed in the shared header guard.
  assert.equal(capture(() => adapter.loadSkeletonBinary(new Uint8Array([0, 0]))).code, 'ERR_SPINE_EXPORT_HEADER');
});

test('guard integration: the 4.1 pair is experimental and never baseline-supported', () => {
  const pair = adapter.pairDescriptor();
  assert.equal(pair.pairId, 'pixi7-spine4.1');
  assert.equal(pair.spine.majorMinor, '4.1');
  assert.equal(pair.support, 'experimental');
  assert.equal(pair.usable, false);
  assert.equal(pair.requiresReview, true);
  const error = capture(() => guard.assertSupportedPair({ pixiMajor: 7, spineVersion: '4.1' }));
  assert.equal(error.code, 'ERR_COMPAT_SUPPORT');
  assert.match(error.message, /experimental, not supported/);
});

test('proof registry: a 4.1 key is valid only under the real 4.1 runtime scope', { skip: NOT_INSTALLED }, () => {
  const registry = adapter.createProofRegistry('webgl2');
  assert.deepEqual(registry.scope, adapter.proofScope('webgl2'));
  assert.equal(registry.scope.spineExportMajorMinor, '4.1');
  assert.match(registry.scope.dependencyPin, /^@pixi-spine\/runtime-4\.1@4\.0\.6\+@pixi-spine\/base@4\.0\.6\+pixi\.js@7\.4\.3\+adapter@rev1$/);

  const key38 = adapter.proofKey({ assetId: 'spine-4.1-baseline.json', fixtureId: 'loader-json-4.1', proofRevision: 'a'.repeat(40) });
  assert.equal(registry.register(key38, { checkId: 'VC-02', status: 'PASS', note: 'synthetic 4.1 JSON parse in the isolated profile' }).status, 'registered');
  assert.equal(registry.query(key38).status, 'valid');

  // The shipped 4.2 baseline scope invalidates the 4.1 proof: it can only be
  // satisfied while the current runtime really is the 4.1 profile.
  registry.setScope({ spineExportMajorMinor: '4.2', pixiRuntimeId: 'pixi8', dependencyPin: BASELINE_42_PIN, backend: 'webgl2' });
  const invalidated = registry.query(key38);
  assert.equal(invalidated.status, 'invalidated');
  assert.match(invalidated.reason, /Spine export 4\.1 does not match current runtime 4\.2/);
  assert.match(invalidated.reason, /Pixi runtime pixi7 does not match current runtime pixi8/);
  assert.match(invalidated.reason, /dependency pin .* does not match current pin/);
  assert.equal(invalidated.evidence, undefined);

  // A 4.2 proof key is likewise never satisfied by the 4.1 scope.
  const key42 = { spineExportMajorMinor: '4.2', pixiRuntimeId: 'pixi8', dependencyPin: BASELINE_42_PIN, assetId: 'spine-4.2-baseline.json', backend: 'webgl2', fixtureId: 'loader-json-4.2', proofRevision: 'b'.repeat(40) };
  registry.setScope(adapter.proofScope('webgl2'));
  registry.register(key42, { checkId: 'VC-02', status: 'PASS' });
  assert.equal(registry.query(key42).status, 'invalidated');
});

test('absent profile fails closed instead of falling back to the 4.2 runtime', { skip: status.installed ? 'profile is installed; the absence path is exercised by temporarily removing node_modules' : false }, () => {
  for (const call of [() => adapter.detectRuntime(), () => adapter.loadSkeletonJson(fixture('spine-4.1-baseline.json')), () => adapter.loadSkeletonBinary(new Uint8Array())]) {
    const error = capture(call);
    assert.equal(error.code, 'ERR_SPINE41_NOT_INSTALLED');
    assert.match(error.message, /no baseline fallback/);
  }
  assert.equal(capture(() => adapter.createProofRegistry()).code, 'ERR_SPINE41_NOT_INSTALLED');
  // The baseline guard still resolves 4.2, proving the adapter never borrowed it.
  assert.equal(guard.resolvePair({ pixiMajor: 8, spineVersion: '4.2' }).pairId, 'pixi8-spine4.2');
});
