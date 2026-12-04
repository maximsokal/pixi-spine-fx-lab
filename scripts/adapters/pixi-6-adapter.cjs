'use strict';
// PixiJS 6 engine adapter for the isolated compatibility profile (#62).
//
// It loads the REAL PixiJS 6 runtime and the community @pixi-spine 3.1 Spine
// 3.8 runtime from compatibility/profiles/pixi-6 (its own node_modules) and
// never from the shipped 8.22 baseline, the vendor bundles or a CDN. The
// profile is an npm project; when it is not installed every runtime entry point
// fails closed with ERR_PIXI6_NOT_INSTALLED instead of falling back.
//
// PixiJS 6 imports cleanly in Node (no DOM bootstrap) but still predates the
// bundled Assets API and has no WebGPU renderer; those differences are explicit
// capability gates. Scope: Pixi version detection, capability gating, Spine 3.8
// JSON/binary parsing and skeleton-data queries. No renderer, atlas page,
// texture, shader, baked frame, pixel or backend result is claimed.
const fs = require('node:fs');
const path = require('node:path');
const Header = require('../compatibility-export-header.cjs');
const guard = require('../compatibility-guard.cjs');
const Registry = require('../compatibility-proof-registry.cjs');

const PROFILE_ID = 'pixi-6';
const PROFILE_DIR = path.join(__dirname, '..', '..', 'compatibility', 'profiles', PROFILE_ID);
const PIXI_MAJOR = 6;
const SPINE_FAMILY = '3.8';
const ADAPTER_REVISION = 'rev1';
const RUNTIME_PACKAGE = '@pixi-spine/runtime-3.8';
const BASE_PACKAGE = '@pixi-spine/base';
const SPINE_NAMESPACE = '@pixi-spine/runtime-3.8 exports';

// Capability profile observed on the exact pinned PixiJS 6.5.10 package. A
// different installed patch that no longer matches fails as capability drift.
const EXPECTED_CAPABILITIES = Object.freeze({
  assets: false,
  textureSource: false,
  baseTexture: true,
  extensions: true,
  webgpu: false,
  applicationView: true,
  applicationCanvas: false
});

// APIs that differ across Pixi majors and the honest reason each is gated.
const CAPABILITY_GATES = Object.freeze({
  assets: 'PixiJS 6 does not bundle the Assets API; use the legacy Loader (@pixi/loaders) instead',
  textureSource: 'PixiJS 6 uses BaseTexture, not TextureSource',
  extensions: 'PixiJS 6 extensions API',
  webgpu: 'PixiJS 6 has no WebGPU renderer; only WebGL is possible',
  applicationView: 'PixiJS 6 applications expose app.view'
});

class Pixi6AdapterError extends TypeError {
  constructor(message, code, details) {
    super('PIXI 6 ADAPTER: ' + message);
    this.name = 'Pixi6AdapterError';
    this.code = code;
    if (details) Object.assign(this, details);
  }
}

function fail(message, code = 'ERR_PIXI6_ADAPTER', details) {
  throw new Pixi6AdapterError(message, code, details);
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

function profileRelativePath() {
  return ['compatibility', 'profiles', PROFILE_ID].join('/');
}

// Reads an installed package version without resolving through the package's
// "exports" map (the runtime only exports ".").
function installedVersion(packageName) {
  const file = path.join(PROFILE_DIR, 'node_modules', ...packageName.split('/'), 'package.json');
  const manifest = readJson(file);
  return manifest && typeof manifest.version === 'string' ? manifest.version : null;
}

/**
 * @typedef {Object} ProfileStatus
 * @property {string} profileId
 * @property {string} profilePath Repository-relative profile path.
 * @property {string} absolutePath
 * @property {boolean} installed True only when the real Pixi, Spine runtime and base packages exist on disk.
 * @property {Object|null} actual Installed exact versions, or null.
 * @property {Object} expected Pins declared by the profile package.json.
 * @property {{pixi: boolean, spineJson: boolean, spineBinary: boolean, attachments: string[]}} capabilities
 * @property {string|null} reason Why runtime entry points are unavailable.
 */

/** @returns {ProfileStatus} */
function profileStatus() {
  const manifest = readJson(path.join(PROFILE_DIR, 'package.json')) || {};
  const dependencies = manifest.dependencies || {};
  const pixiVersion = installedVersion('pixi.js');
  const runtimeVersion = installedVersion(RUNTIME_PACKAGE);
  const baseVersion = installedVersion(BASE_PACKAGE);
  const installed = pixiVersion !== null && runtimeVersion !== null && baseVersion !== null;
  return Object.freeze({
    profileId: PROFILE_ID,
    profilePath: profileRelativePath(),
    absolutePath: PROFILE_DIR,
    installed,
    expected: Object.freeze({
      pixiVersion: dependencies['pixi.js'] || null,
      runtimePackage: RUNTIME_PACKAGE,
      runtimeVersion: dependencies[RUNTIME_PACKAGE] || null,
      basePackage: BASE_PACKAGE,
      baseVersion: dependencies[BASE_PACKAGE] || null
    }),
    actual: installed ? Object.freeze({ pixiPackage: 'pixi.js', pixiVersion, runtimePackage: RUNTIME_PACKAGE, runtimeVersion, basePackage: BASE_PACKAGE, baseVersion }) : null,
    capabilities: Object.freeze({ pixi: installed, spineJson: installed, spineBinary: installed, attachments: Object.freeze(installed ? ['region'] : []) }),
    reason: installed ? null : 'PixiJS 6 profile is not installed; run "npm install" in ' + profileRelativePath() + ' (no baseline fallback is allowed)'
  });
}

let pixiCache = null;
let spineCache = null;

function loadPixi() {
  const status = profileStatus();
  if (!status.installed) fail(status.reason, 'ERR_PIXI6_NOT_INSTALLED', { profilePath: status.profilePath });
  if (pixiCache) return pixiCache;
  const pixi = require(path.join(PROFILE_DIR, 'node_modules', 'pixi.js'));
  pixiCache = Object.freeze({ status, pixi });
  return pixiCache;
}

function loadSpine() {
  loadPixi();
  if (spineCache) return spineCache;
  // The runtime package only exports ".", so it is loaded from the profile by
  // package path; its own requires resolve against the profile node_modules.
  const runtime = require(path.join(PROFILE_DIR, 'node_modules', '@pixi-spine', 'runtime-3.8'));
  spineCache = Object.freeze({ runtime, SkeletonJson: runtime.SkeletonJson, SkeletonBinary: runtime.SkeletonBinary, RegionAttachment: runtime.RegionAttachment, namespace: SPINE_NAMESPACE });
  return spineCache;
}

function descriptorKind(prototype, name) {
  const descriptor = Object.getOwnPropertyDescriptor(prototype, name);
  return descriptor ? (descriptor.get ? 'getter' : typeof descriptor.value) : 'absent';
}

function detectCapabilities(pixi) {
  const kind = name => typeof pixi[name];
  return Object.freeze({
    assets: kind('Assets') !== 'undefined',
    textureSource: kind('TextureSource') !== 'undefined',
    baseTexture: kind('BaseTexture') !== 'undefined',
    extensions: kind('extensions') !== 'undefined',
    webgpu: kind('WebGPURenderer') !== 'undefined',
    applicationView: descriptorKind(pixi.Application.prototype, 'view') === 'getter',
    applicationCanvas: descriptorKind(pixi.Application.prototype, 'canvas') === 'getter'
  });
}

function assertCapabilityProfile(capabilities) {
  for (const [name, expected] of Object.entries(EXPECTED_CAPABILITIES)) {
    if (capabilities[name] !== expected) {
      fail('installed PixiJS 6 capability "' + name + '" is ' + capabilities[name] + ' but the reviewed profile expects ' + expected + '; re-review the adapter before claiming this release', 'ERR_PIXI6_CAPABILITY_DRIFT', { capability: name, expected, actual: capabilities[name] });
    }
  }
}

/**
 * Detect the PixiJS major and the Spine runtime actually present in the
 * profile. PixiJS exports a real VERSION constant; the Spine family is
 * established by package identity and cross-checked behaviorally by the
 * adapter tests (a 3.8 fixture must load; a 4.2 fixture must be rejected).
 * @returns {Object}
 */
function detectRuntime() {
  const { status, pixi } = loadPixi();
  if (typeof pixi.VERSION !== 'string' || !pixi.VERSION.startsWith(PIXI_MAJOR + '.')) {
    fail('expected PixiJS ' + PIXI_MAJOR + '.x but the profile loaded ' + JSON.stringify(pixi.VERSION), 'ERR_PIXI6_VERSION');
  }
  const capabilities = detectCapabilities(pixi);
  assertCapabilityProfile(capabilities);
  const { pixiVersion, runtimeVersion, baseVersion } = status.actual;
  return Object.freeze({
    profileId: PROFILE_ID,
    pixiMajor: PIXI_MAJOR,
    pixiVersion,
    detection: 'PIXI.VERSION constant',
    spineFamily: SPINE_FAMILY,
    runtimePackage: RUNTIME_PACKAGE,
    runtimeVersion,
    basePackage: BASE_PACKAGE,
    baseVersion,
    spineNamespace: SPINE_NAMESPACE,
    domBootstrap: false,
    globalPixiNamespace: false,
    capabilities
  });
}

/**
 * Gate one API that differs across Pixi majors. Present capabilities return
 * true; absent ones fail with the honest reason instead of a silent fallback.
 * @param {'assets'|'textureSource'|'extensions'|'webgpu'|'applicationView'} name
 */
function assertCapability(name) {
  if (!Object.hasOwn(CAPABILITY_GATES, name)) fail('unknown capability ' + JSON.stringify(name), 'ERR_PIXI6_CAPABILITY');
  const runtime = detectRuntime();
  if (runtime.capabilities[name]) return true;
  return fail(CAPABILITY_GATES[name], 'ERR_PIXI6_CAPABILITY', { capability: name });
}

function declaredFamily(input) {
  if (typeof input === 'string') return Header.readJsonHeader(input).majorMinor;
  if (input && typeof input === 'object' && input.skeleton && typeof input.skeleton.spine === 'string') {
    const match = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(input.skeleton.spine);
    if (!match) fail('invalid skeleton.spine export version ' + JSON.stringify(input.skeleton.spine) + '; expected major.minor.patch', 'ERR_PIXI6_EXPORT');
    return match[1] + '.' + match[2];
  }
  fail('expected Spine JSON text or a parsed object with skeleton.spine', 'ERR_PIXI6_EXPORT');
}

/**
 * Reject any Spine export that does not declare the 3.8 family before parsing.
 * @param {string|Object} input
 * @returns {{spineFamily: string}}
 */
function assertExportFamily(input) {
  const family = declaredFamily(input);
  if (family !== SPINE_FAMILY) {
    fail('Spine export ' + family + ' is not a 3.8 export. This adapter only parses Spine ' + SPINE_FAMILY + '; re-export from the original .spine source instead of editing the version header', 'ERR_PIXI6_EXPORT_VERSION', { requested: family, required: SPINE_FAMILY });
  }
  return Object.freeze({ spineFamily: family });
}

// Region attachments are parsed without a texture. Every other attachment type
// needs an atlas/loader decision that this JSON/binary pilot does not implement.
function createAttachmentLoader(RegionAttachment) {
  const unsupported = type => () => fail('attachment type "' + type + '" is not supported by the pilot adapter; add a reviewed atlas loader before claiming it', 'ERR_PIXI6_ATTACHMENT_UNSUPPORTED');
  return Object.freeze({
    newRegionAttachment(skin, name, regionPath) {
      const attachment = new RegionAttachment(name);
      attachment.path = regionPath;
      return attachment;
    },
    newMeshAttachment: unsupported('mesh'),
    newBoundingBoxAttachment: unsupported('boundingbox'),
    newPathAttachment: unsupported('path'),
    newPointAttachment: unsupported('point'),
    newClippingAttachment: unsupported('clipping')
  });
}

function summarize(runtime, skeletonData) {
  return Object.freeze({
    runtime,
    skeleton: Object.freeze({
      version: skeletonData.version,
      hash: skeletonData.hash,
      width: skeletonData.width,
      height: skeletonData.height,
      fps: skeletonData.fps,
      boneNames: Object.freeze(skeletonData.bones.map(bone => bone.name)),
      slotNames: Object.freeze(skeletonData.slots.map(slot => slot.name)),
      skinNames: Object.freeze(skeletonData.skins.map(skin => skin.name)),
      animationNames: Object.freeze(skeletonData.animations.map(animation => animation.name)),
      eventNames: Object.freeze(skeletonData.events.map(event => event.name))
    }),
    skeletonData
  });
}

/**
 * Load a matching 3.8 JSON export with the real Spine 3.8 runtime and
 * summarize the parsed SkeletonData.
 * @param {string|Object} input Spine 3.8 JSON text or parsed document.
 */
function loadSkeletonJson(input) {
  const spine = loadSpine();
  assertExportFamily(input);
  const skeletonData = new spine.SkeletonJson(createAttachmentLoader(spine.RegionAttachment)).readSkeletonData(input);
  return summarize(detectRuntime(), skeletonData);
}

/**
 * Load a matching 3.8 binary export with the real SkeletonBinary. The family
 * gate reads the length-prefixed version header before the parser allocates
 * anything; a malformed header fails closed in the shared header guard.
 * @param {Uint8Array} input .skel bytes.
 */
function loadSkeletonBinary(input) {
  const spine = loadSpine();
  if (!(input instanceof Uint8Array)) fail('.skel export must be a Uint8Array', 'ERR_PIXI6_EXPORT');
  const header = Header.readBinaryHeader(input);
  if (header.majorMinor !== SPINE_FAMILY) {
    fail('Spine export ' + header.majorMinor + ' is not a 3.8 export. This adapter only parses Spine ' + SPINE_FAMILY + '; re-export from the original .spine source instead of editing the version header', 'ERR_PIXI6_EXPORT_VERSION', { requested: header.majorMinor, required: SPINE_FAMILY });
  }
  const skeletonData = new spine.SkeletonBinary(createAttachmentLoader(spine.RegionAttachment)).readSkeletonData(input);
  return summarize(detectRuntime(), skeletonData);
}

/** Resolve the Pixi 6 + Spine 3.8 pair through the shared compatibility guard (experimental, not supported). */
function pairDescriptor() {
  const pair = guard.resolvePair({ pixiMajor: PIXI_MAJOR, spineVersion: SPINE_FAMILY });
  if (pair.pixi.major !== PIXI_MAJOR || pair.spine.majorMinor !== SPINE_FAMILY) fail('guard resolved Pixi ' + pair.pixi.major + ' + Spine ' + pair.spine.majorMinor + ' instead of Pixi ' + PIXI_MAJOR + ' + Spine ' + SPINE_FAMILY, 'ERR_PIXI6_GUARD_MISMATCH');
  return pair;
}

/** Exact runtime pin for proof keys; changes whenever a profile runtime or the adapter revision changes. */
function dependencyPin() {
  const runtime = loadPixi();
  const { pixiVersion, runtimeVersion, baseVersion } = runtime.status.actual;
  return 'pixi.js@' + pixiVersion + '+' + RUNTIME_PACKAGE + '@' + runtimeVersion + '+' + BASE_PACKAGE + '@' + baseVersion + '+adapter@' + ADAPTER_REVISION;
}

/**
 * Registry scope bound to the runtime that is actually installed. Creating a
 * scope requires the real Pixi 6 profile, so a Pixi 6 proof key cannot be
 * evaluated under a fabricated or baseline runtime.
 * @param {'webgl'|'webgl1'|'webgl2'|'webgpu'|null} [backend] Observed backend, null when unobserved.
 */
function proofScope(backend = 'webgl2') {
  const runtime = detectRuntime();
  return Object.freeze({
    spineExportMajorMinor: runtime.spineFamily,
    pixiRuntimeId: 'pixi' + runtime.pixiMajor,
    dependencyPin: dependencyPin(),
    backend
  });
}

/**
 * Build a proof key scoped to the installed Pixi 6 runtime.
 * @param {Object} [overrides] Key fields such as assetId, fixtureId, backend, proofRevision.
 */
function proofKey(overrides = {}) {
  const { backend = 'webgl2', ...rest } = overrides;
  const scope = proofScope(backend);
  return Object.freeze({
    spineExportMajorMinor: scope.spineExportMajorMinor,
    pixiRuntimeId: scope.pixiRuntimeId,
    dependencyPin: scope.dependencyPin,
    assetId: 'spine-3.8-baseline.json',
    backend,
    fixtureId: 'loader-json-pixi6-spine3.8',
    proofRevision: ADAPTER_REVISION,
    ...rest
  });
}

/** Proof-key registry whose current scope is the installed Pixi 6 runtime. */
function createProofRegistry(backend = 'webgl2') {
  return Registry.createRegistry(proofScope(backend));
}

module.exports = Object.freeze({
  PROFILE_ID,
  PIXI_MAJOR,
  SPINE_FAMILY,
  ADAPTER_REVISION,
  RUNTIME_PACKAGE,
  BASE_PACKAGE,
  EXPECTED_CAPABILITIES,
  profileStatus,
  detectRuntime,
  assertCapability,
  assertExportFamily,
  loadSkeletonJson,
  loadSkeletonBinary,
  pairDescriptor,
  dependencyPin,
  proofScope,
  proofKey,
  createProofRegistry,
  Pixi6AdapterError
});
