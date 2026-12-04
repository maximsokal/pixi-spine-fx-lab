'use strict';
// #63 baseline: the shipped editor pair is PixiJS 8.22.0 + spine-pixi-v8
// 4.2.120. Unlike Pixi 5/6/7 this baseline needs no isolated profile or new
// install: it is the pinned vendor bundle pair in assets/template/vendor (and,
// when the root npm project installs it, the root node_modules pair). These
// tests assert the exact pins, the declared bundle integrity, the real runtime
// version constant and that the pair parses a 4.2 export. They never claim a
// renderer, backend, pixel or baked frame.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const Header = require('./compatibility-export-header.cjs');
const guard = require('./compatibility-guard.cjs');
const Registry = require('./compatibility-proof-registry.cjs');

const ROOT = path.resolve(__dirname, '..');
const TEMPLATE = path.join(ROOT, 'assets', 'template');
const VENDOR = path.join(TEMPLATE, 'vendor');
const FIXTURES = path.join(__dirname, 'fixtures', 'compatibility');
const manifest = require(path.join(ROOT, 'references', 'compatibility', 'manifest.json'));
const template = require(path.join(TEMPLATE, 'template.json'));
const BASELINE_PIN = 'pixi.js@8.22.0+@esotericsoftware/spine-pixi-v8@4.2.120+adapter@rev1';
const read = file => fs.readFileSync(file, 'utf8');
const fixture = name => read(path.join(FIXTURES, name));
const sha256 = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

function capture(fn) {
  try { fn(); } catch (error) { return error; }
  return assert.fail('expected the call to throw');
}

function installedVersion(packageName) {
  const file = path.join(ROOT, 'node_modules', ...packageName.split('/'), 'package.json');
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')).version;
  } catch {
    return null;
  }
}

// The shipped editor runtime: the same vendor-bundle load used by the existing
// baseline editor tests. It runs the real minified PixiJS/Spine code, not a stub.
function loadVendorPair() {
  const dom = { createElement: () => ({ style: {}, getContext: () => null }), createElementNS: () => ({ style: {} }) };
  const win = {};
  const pixi = new Function('navigator', 'document', 'window', 'self', read(path.join(VENDOR, 'pixi-8.22.0.min.js')) + '\nreturn PIXI;')({ userAgent: 'Chromium', platform: 'Linux' }, dom, win, win);
  win.PIXI = pixi;
  const spine = new Function('PIXI', 'window', 'self', 'require', read(path.join(VENDOR, 'spine-pixi-v8-4.2.120.min.js')) + '\nreturn spine;')(pixi, win, win, name => {
    if (name === 'pixi.js') return pixi;
    throw Error('unexpected require ' + name);
  });
  return { pixi, spine };
}

function descriptorKind(prototype, name) {
  const descriptor = Object.getOwnPropertyDescriptor(prototype, name);
  return descriptor ? (descriptor.get ? 'getter' : typeof descriptor.value) : 'absent';
}

const vendor = loadVendorPair();
const ROOT_PIXI_VERSION = installedVersion('pixi.js');
const ROOT_SPINE_VERSION = installedVersion('@esotericsoftware/spine-pixi-v8');
const ROOT_INSTALL_NOT_RUN = ROOT_PIXI_VERSION === null || ROOT_SPINE_VERSION === null
  ? 'NOT RUN: the root npm project does not install ' + (ROOT_PIXI_VERSION === null ? 'pixi.js' : '@esotericsoftware/spine-pixi-v8') + '; the shipped baseline is the pinned vendor bundle pair (8.22.0 + 4.2.120)'
  : false;

test('baseline pins: manifest, template and vendor filenames agree on PixiJS 8.22.0 + spine-pixi-v8 4.2.120', () => {
  assert.equal(manifest.baseline.pairId, 'pixi8-spine4.2');
  assert.equal(manifest.baseline.pixi.exactVersion, '8.22.0');
  assert.equal(manifest.baseline.spine.exactVersion, '4.2.120');
  assert.equal(template.runtime.pixi, '8.22.0');
  assert.equal(template.runtime.spinePixiV8, '4.2.120');
  assert.equal(template.runtime.spineExport, '4.2.x');
  for (const file of ['pixi-8.22.0.min.js', 'spine-pixi-v8-4.2.120.min.js']) {
    assert.equal(fs.existsSync(path.join(VENDOR, file)), true, file);
  }
});

test('baseline integrity: shipped vendor and license files match the declared SHA256 manifest', () => {
  for (const [relative, expected] of Object.entries(template.protectedFiles)) {
    const file = path.join(TEMPLATE, ...relative.split('/'));
    assert.equal(fs.existsSync(file), true, relative);
    assert.equal(sha256(file), expected, relative);
  }
});

test('GREEN: the shipped PixiJS 8.22.0 + spine-pixi-v8 4.2.120 pair loads a 4.2 export', () => {
  assert.equal(vendor.pixi.VERSION, '8.22.0');
  // The official 4.2 bundle exports no VERSION constant; its identity is the
  // pinned vendor filename plus the template manifest pin, and the behavioral
  // check below proves it really parses 4.2 data.
  assert.equal(typeof vendor.spine.SkeletonJson, 'function');
  const loader = {
    newRegionAttachment(skin, name, regionPath) {
      const attachment = new vendor.spine.RegionAttachment(name);
      attachment.path = regionPath;
      return attachment;
    }
  };
  const skeletonData = new vendor.spine.SkeletonJson(loader).readSkeletonData(fixture('spine-4.2-baseline.json'));
  assert.equal(skeletonData.version, '4.2.43');
  assert.deepEqual(skeletonData.bones.map(bone => bone.name), ['root']);
});

test('capability profile: PixiJS 8 is the only shipped major with TextureSource, WebGPU and app.canvas', () => {
  const pixi = vendor.pixi;
  const capabilities = {
    assets: typeof pixi.Assets !== 'undefined',
    textureSource: typeof pixi.TextureSource !== 'undefined',
    baseTexture: typeof pixi.BaseTexture !== 'undefined',
    extensions: typeof pixi.extensions !== 'undefined',
    webgpu: typeof pixi.WebGPURenderer !== 'undefined',
    applicationView: descriptorKind(pixi.Application.prototype, 'view') === 'getter',
    applicationCanvas: descriptorKind(pixi.Application.prototype, 'canvas') === 'getter'
  };
  assert.deepEqual(capabilities, { assets: true, textureSource: true, baseTexture: false, extensions: true, webgpu: true, applicationView: true, applicationCanvas: true });
});

test('negative: the 4.2 baseline header guard rejects a 3.8 export and accepts the 4.2 fixture', () => {
  const error = capture(() => Header.assertHeader(fixture('spine-3.8-baseline.json'), '4.2', 'json'));
  assert.equal(error.code, 'ERR_SPINE_EXPORT_VERSION');
  assert.match(error.message, /Spine export 3\.8 does not match required 4\.2/);
  assert.equal(Header.assertHeader(fixture('spine-4.2-baseline.json'), '4.2', 'json').majorMinor, '4.2');
});

test('root install: the root npm pair is PixiJS 8.22.0 + spine-pixi-v8 4.2.120 when installed', { skip: ROOT_INSTALL_NOT_RUN }, () => {
  assert.equal(ROOT_PIXI_VERSION, '8.22.0');
  assert.equal(ROOT_SPINE_VERSION, '4.2.120');
});

test('proof registry: the baseline scope satisfies a 4.2 key and invalidates a Pixi 5 key', () => {
  const registry = Registry.createRegistry({ spineExportMajorMinor: '4.2', pixiRuntimeId: 'pixi8', dependencyPin: BASELINE_PIN, backend: 'webgl2' });
  const key42 = { spineExportMajorMinor: '4.2', pixiRuntimeId: 'pixi8', dependencyPin: BASELINE_PIN, assetId: 'spine-4.2-baseline.json', backend: 'webgl2', fixtureId: 'loader-json-4.2', proofRevision: 'a'.repeat(40) };
  registry.register(key42, { checkId: 'VC-02', status: 'PASS' });
  assert.equal(registry.query(key42).status, 'valid');

  const key5 = { spineExportMajorMinor: '3.8', pixiRuntimeId: 'pixi5', dependencyPin: 'pixi.js@5.3.12+pixi-spine@2.1.2+adapter@rev1', assetId: 'spine-3.8-baseline.json', backend: 'webgl2', fixtureId: 'loader-json-pixi5-spine3.8', proofRevision: 'b'.repeat(40) };
  registry.register(key5, { checkId: 'VC-02', status: 'PASS' });
  const invalidated = registry.query(key5);
  assert.equal(invalidated.status, 'invalidated');
  assert.match(invalidated.reason, /Pixi runtime pixi5 does not match current runtime pixi8/);
  assert.match(invalidated.reason, /Spine export 3\.8 does not match current runtime 4\.2/);
  assert.equal(invalidated.evidence, undefined);
});

test('guard: pixi8-spine4.2 is the only supported pair and resolves as usable', () => {
  const pair = guard.assertSupportedPair({ pixiMajor: 8, spineVersion: '4.2' });
  assert.equal(pair.pairId, 'pixi8-spine4.2');
  assert.equal(pair.support, 'supported');
  assert.equal(pair.usable, true);
  assert.equal(pair.requiresReview, false);
  assert.equal(guard.summarize().supported, 1);
  const error = capture(() => guard.assertSupportedPair({ pixiMajor: 7, spineVersion: '4.2' }));
  assert.equal(error.code, 'ERR_COMPAT_SUPPORT');
});
