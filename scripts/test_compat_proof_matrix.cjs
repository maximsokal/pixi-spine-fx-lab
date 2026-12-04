'use strict';
// #54 slice 1: version-scoped proof-key registry and Spine export-header
// RED→GREEN fixtures. These tests are metadata/header-only: they never import a
// Spine export, allocate an atlas, create a renderer or claim a backend result.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const Registry = require('./compatibility-proof-registry.cjs');
const Header = require('./compatibility-export-header.cjs');
const Profile = require('./compatibility-profile.cjs');

const FIXTURES = path.join(__dirname, 'fixtures', 'compatibility');
const fixture = name => fs.readFileSync(path.join(FIXTURES, name), 'utf8');
const BASELINE_SAMPLE = path.resolve(__dirname, '..', 'assets', 'template', 'sample', 'Doctor_head.json');

const BASELINE_PIN = 'pixi.js@8.22.0+@esotericsoftware/spine-pixi-v8@4.2.120+adapter@rev1';
function scope(overrides = {}) {
  return { spineExportMajorMinor: '4.2', pixiRuntimeId: 'pixi8', dependencyPin: BASELINE_PIN, backend: 'webgl2', ...overrides };
}
function key(overrides = {}) {
  return {
    spineExportMajorMinor: '4.2',
    pixiRuntimeId: 'pixi8',
    dependencyPin: BASELINE_PIN,
    assetId: 'synthetic-spine-4.2.json',
    backend: 'webgl2',
    fixtureId: 'loader-json-4.2',
    proofRevision: 'a'.repeat(40),
    ...overrides
  };
}
const EVIDENCE = Object.freeze({ checkId: 'VC-02', status: 'PASS', note: 'synthetic metadata only' });
function capture(fn) {
  try { fn(); } catch (error) { return error; }
  return assert.fail('expected the call to throw');
}

test('proof-key lifecycle: register -> valid -> invalidated by version/pin change -> re-register', () => {
  const registry = Registry.createRegistry(scope());
  const original = key();
  assert.deepEqual(registry.register(original, EVIDENCE), { keyId: Registry.keyId(original), status: 'registered' });
  const valid = registry.query(original);
  assert.equal(valid.status, 'valid');
  assert.deepEqual(valid.evidence, EVIDENCE);

  registry.setScope(scope({ spineExportMajorMinor: '4.3' }));
  const versionChanged = registry.query(original);
  assert.equal(versionChanged.status, 'invalidated');
  assert.match(versionChanged.reason, /Spine export 4\.2 does not match current runtime 4\.3/);
  assert.equal(versionChanged.evidence, undefined, 'stale evidence must not be returned');

  registry.setScope(scope({ dependencyPin: BASELINE_PIN.replace('8.22.0', '8.22.1') }));
  assert.match(registry.query(original).reason, /dependency pin .* does not match current pin/);

  registry.setScope(scope({ pixiRuntimeId: 'pixi7' }));
  assert.match(registry.query(original).reason, /Pixi runtime pixi8 does not match current runtime pixi7/);

  registry.setScope(scope({ spineExportMajorMinor: '4.3' }));
  const upgraded = key({ spineExportMajorMinor: '4.3', dependencyPin: 'pixi.js@8.22.0+@esotericsoftware/spine-pixi-v8@4.3.10+adapter@rev2' });
  registry.setScope(scope({ spineExportMajorMinor: '4.3', dependencyPin: upgraded.dependencyPin }));
  assert.equal(registry.register(upgraded, { checkId: 'VC-02', status: 'NOT_RUN' }).status, 'registered');
  assert.equal(registry.query(upgraded).status, 'valid');
  assert.equal(registry.query(original).status, 'invalidated');
  assert.equal(registry.register(original, EVIDENCE).status, 'replaced');
  assert.equal(registry.size, 2);
  assert.deepEqual(registry.entries().map(entry => entry.status).sort(), ['invalidated', 'valid']);
});

test('negative Spine JSON headers 3.8, 4.1 and 4.3 are rejected against the 4.2 baseline', () => {
  for (const [name, version] of [['spine-3.8-mismatch.json', '3.8'], ['spine-4.1-mismatch.json', '4.1'], ['spine-4.3-mismatch.json', '4.3']]) {
    const text = fixture(name);
    const error = capture(() => Header.assertHeader(text, '4.2', 'json'));
    assert.equal(error.code, 'ERR_SPINE_EXPORT_VERSION', name);
    assert.match(error.message, new RegExp('Spine export ' + version.replace('.', '\\.') + ' does not match required 4\\.2'), name);
    // The existing metadata guard rejects the same fixture: both JSON guards agree.
    assert.throws(() => Profile.assertExport(text, '4.2'), /COMPAT/, name);
  }
});

test('matching 4.2 JSON fixture and the real 4.2 sample are accepted', () => {
  const synthetic = Header.assertHeader(fixture('spine-4.2-baseline.json'), '4.2', 'json');
  assert.deepEqual(synthetic, { format: 'json', version: '4.2.43', majorMinor: '4.2' });
  assert.equal(Profile.assertExport(fixture('spine-4.2-baseline.json'), '4.2').majorMinor, '4.2');
  const sample = fs.readFileSync(BASELINE_SAMPLE, 'utf8');
  assert.equal(Header.assertHeader(sample, '4.2', 'json').version, '4.2.43');
  assert.equal(Profile.inspectExport(sample).majorMinor, '4.2');
});

test('malformed JSON headers fail closed and member order does not matter', () => {
  for (const bad of ['', 'null', '[]', '{}', '{"skeleton":{}}', '{"skeleton":{"spine":4.2}}', '{"skeleton":{"spine":"4.2"}}', '{"skeleton":{"spine":"4.2.43"']) {
    assert.throws(() => Header.readJsonHeader(bad), /COMPAT EXPORT HEADER/, JSON.stringify(bad));
  }
  assert.equal(Header.readJsonHeader('{"bones":[],"skeleton":{"spine":"4.2.43"}}').majorMinor, '4.2');
  assert.throws(() => Header.readBinaryHeader('4.2.43'), /COMPAT EXPORT HEADER/);
  assert.throws(() => Header.inspectHeader('x', 'yaml'), /COMPAT EXPORT HEADER/);
});

test('header guard rejects before parsing: a valid 4.2 header wins over an invalid tail, a 4.3 header fails first', () => {
  const truncated = '{"skeleton":{"hash":"synthetic","spine":"4.2.43"},"bones":[\n';
  assert.throws(() => JSON.parse(truncated), SyntaxError, 'the document is not valid JSON');
  assert.equal(Header.readJsonHeader(truncated).majorMinor, '4.2');
  const mismatched = truncated.replace('4.2.43', '4.3.1');
  const error = capture(() => Header.assertHeader(mismatched, '4.2', 'json'));
  assert.equal(error.code, 'ERR_SPINE_EXPORT_VERSION');
  assert.doesNotMatch(error.message, /unterminated|invalid JSON value/, 'the tail was never parsed');
  // Real exports put skeleton metadata first; the same rule holds for file fixtures.
  assert.equal(Header.assertHeader(fixture('spine-4.2-baseline.json'), '4.2', 'json').majorMinor, '4.2');
});

test('no fabricated backend claims: WebGPU is never satisfied by a WebGL fallback', () => {
  assert.equal(Registry.backendSatisfies('webgl', 'webgl1'), true);
  assert.equal(Registry.backendSatisfies('webgl', 'webgl2'), true);
  assert.equal(Registry.backendSatisfies('webgpu', 'webgl2'), false);
  assert.equal(Registry.backendSatisfies('webgl2', 'webgl1'), false);
  assert.equal(Registry.backendSatisfies('webgl', 'webgpu'), false);
  const registry = Registry.createRegistry(scope({ backend: 'webgl2' }));
  const webgpu = key({ backend: 'webgpu', fixtureId: 'loader-json-webgpu' });
  registry.register(webgpu, { checkId: 'VC-08', status: 'PASS', backend: 'webgpu' });
  const queried = registry.query(webgpu);
  assert.equal(queried.status, 'invalidated');
  assert.match(queried.reason, /backend webgpu cannot be satisfied by observed webgl2/);
  const generic = key({ backend: 'webgl', fixtureId: 'loader-json-webgl' });
  registry.register(generic, { checkId: 'VC-08', status: 'PASS', backend: 'webgl' });
  assert.equal(registry.query(generic).status, 'valid');
  registry.setScope(scope({ backend: 'webgpu' }));
  assert.equal(registry.query(generic).status, 'invalidated');
  // An unobserved backend cannot disprove a claim, but it also cannot certify it.
  registry.setScope(scope({ backend: null }));
  assert.equal(registry.query(webgpu).status, 'valid');
});

test('synthetic .skel header fixture covers binary mismatch; a real binary export is not fabricated', () => {
  // Honest header-only fixture: 8 hash bytes + length-prefixed version, no body.
  // A real .skel needs the Spine Editor or the licensed official export; the
  // real parser path is scripts/test_real_spine_binary.cjs when supplied.
  const binary = version => {
    const text = Buffer.from(version, 'ascii');
    return Uint8Array.from([0, 0, 0, 0, 0, 0, 0, 0, text.length + 1, ...text]);
  };
  assert.deepEqual(Header.assertHeader(binary('4.2.43'), '4.2', 'skel'), { format: 'skel', version: '4.2.43', majorMinor: '4.2' });
  for (const version of ['3.8.75', '4.1.99', '4.3.1']) {
    const error = capture(() => Header.assertHeader(binary(version), '4.2', 'skel'));
    assert.equal(error.code, 'ERR_SPINE_EXPORT_VERSION', version);
  }
  for (const truncated of [new Uint8Array(0), new Uint8Array(9), binary('4.2.43').slice(0, -1)]) {
    assert.throws(() => Header.readBinaryHeader(truncated), /COMPAT EXPORT HEADER/);
  }
});

test('malformed proof keys and scopes are rejected with typed errors', () => {
  const malformedKeys = [
    undefined, null, [], 'key',
    {},
    { ...key(), extra: true },
    { ...key(), spineExportMajorMinor: '4.2.43' },
    { ...key(), spineExportMajorMinor: '04.2' },
    { ...key(), pixiRuntimeId: 'pixi' },
    { ...key(), pixiRuntimeId: 8 },
    { ...key(), dependencyPin: 'pixi 8.22.0' },
    { ...key(), dependencyPin: '' },
    { ...key(), assetId: '' },
    { ...key(), assetId: 'bad\u0000id' },
    { ...key(), backend: 'canvas' },
    { ...key(), fixtureId: 42 },
    { ...key(), proofRevision: 'x'.repeat(257) }
  ];
  for (const input of malformedKeys) {
    const error = capture(() => Registry.normalizeKey(input));
    assert.equal(error.code, 'ERR_PROOF_KEY', JSON.stringify(input));
    assert.match(error.message, /^COMPAT PROOF KEY: /);
  }
  for (const input of [null, {}, { ...scope(), extra: true }, { ...scope(), backend: 'webgl' }, { ...scope(), spineExportMajorMinor: 4.2 }]) {
    assert.equal(capture(() => Registry.createRegistry(input)).code, 'ERR_PROOF_KEY', JSON.stringify(input));
  }
  const registry = Registry.createRegistry(scope());
  assert.throws(() => registry.register(key(), null), /COMPAT PROOF KEY/);
  assert.throws(() => registry.register(key(), {}), /COMPAT PROOF KEY/);
  assert.equal(registry.query(key()).status, 'missing');
});

test('key identity is field-exact: any pin, asset, backend, fixture or revision change misses', () => {
  const registry = Registry.createRegistry(scope());
  const original = key();
  registry.register(original, EVIDENCE);
  for (const change of [{ dependencyPin: BASELINE_PIN + '-2' }, { assetId: 'other.json' }, { backend: 'webgl1' }, { fixtureId: 'other' }, { proofRevision: 'b'.repeat(40) }]) {
    assert.equal(registry.query(key(change)).status, 'missing', JSON.stringify(change));
  }
  // Insertion order must not change identity.
  const reordered = Object.fromEntries(Object.entries(original).reverse());
  assert.equal(Registry.keyId(reordered), Registry.keyId(original));
  assert.equal(registry.query(reordered).status, 'valid');
  // Evidence is frozen: later mutation cannot rewrite cached proof.
  assert.throws(() => { registry.query(original).evidence.status = 'FAIL'; }, TypeError);
});
