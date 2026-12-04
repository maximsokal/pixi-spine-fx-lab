'use strict';
// Spine 4.3 runtime adapter for the isolated compatibility profile (#59).
//
// It loads the REAL 4.3 runtime from compatibility/profiles/spine-4.3 (its own
// node_modules) and never from the shipped 4.2 baseline, the vendor bundles or
// a CDN. The profile is an npm project; when it is not installed every runtime
// entry point fails closed with ERR_SPINE43_NOT_INSTALLED instead of falling
// back to the baseline runtime.
//
// The 4.3 runtime is the official @esotericsoftware/spine-pixi-v8 package
// (ESM, loaded through Node's require(esm) support). There is no
// @pixi-spine/runtime-4.3 package on npm. Attachments are region only (stub
// loader, no atlas): 4.3 computes sequence UVs against a real atlas region
// while parsing, so the stub attachment skips that texture-dependent step.
// No Pixi renderer, atlas page, texture, pixel or backend result is claimed.
const fs = require('node:fs');
const path = require('node:path');
const Header = require('../compatibility-export-header.cjs');
const guard = require('../compatibility-guard.cjs');
const Registry = require('../compatibility-proof-registry.cjs');

const PROFILE_ID = 'spine-4.3';
const PROFILE_DIR = path.join(__dirname, '..', '..', 'compatibility', 'profiles', PROFILE_ID);
const SPINE_FAMILY = '4.3';
const PIXI_MAJOR = 8;
const ADAPTER_REVISION = 'rev1';
const RUNTIME_PACKAGE = '@esotericsoftware/spine-pixi-v8';

class Spine43AdapterError extends TypeError {
  constructor(message, code, details) {
    super('SPINE 4.3 ADAPTER: ' + message);
    this.name = 'Spine43AdapterError';
    this.code = code;
    if (details) Object.assign(this, details);
  }
}

function fail(message, code = 'ERR_SPINE43_ADAPTER', details) {
  throw new Spine43AdapterError(message, code, details);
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
// "exports" map.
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
 * @property {boolean} installed True only when the real runtime and Pixi packages exist on disk.
 * @property {Object|null} actual Installed exact versions, or null.
 * @property {Object} expected Pins declared by the profile package.json.
 * @property {{json: boolean, binary: boolean, attachments: string[]}} capabilities
 * @property {string|null} reason Why runtime entry points are unavailable.
 */

/** @returns {ProfileStatus} */
function profileStatus() {
  const manifest = readJson(path.join(PROFILE_DIR, 'package.json')) || {};
  const dependencies = manifest.dependencies || {};
  const runtimeVersion = installedVersion(RUNTIME_PACKAGE);
  const pixiVersion = installedVersion('pixi.js');
  const installed = runtimeVersion !== null && pixiVersion !== null;
  return Object.freeze({
    profileId: PROFILE_ID,
    profilePath: profileRelativePath(),
    absolutePath: PROFILE_DIR,
    installed,
    expected: Object.freeze({
      runtimePackage: RUNTIME_PACKAGE,
      runtimeVersion: dependencies[RUNTIME_PACKAGE] || null,
      pixiVersion: dependencies['pixi.js'] || null
    }),
    actual: installed ? Object.freeze({ runtimePackage: RUNTIME_PACKAGE, runtimeVersion, pixiVersion }) : null,
    capabilities: Object.freeze({ json: installed, binary: installed, attachments: Object.freeze(installed ? ['region'] : []) }),
    reason: installed ? null : 'Spine 4.3 profile is not installed; run "npm install" in ' + profileRelativePath() + ' (no baseline fallback is allowed)'
  });
}

let runtimeCache = null;

function loadRuntime() {
  const status = profileStatus();
  if (!status.installed) fail(status.reason, 'ERR_SPINE43_NOT_INSTALLED', { profilePath: status.profilePath });
  if (runtimeCache) return runtimeCache;
  // Direct file path into the profile: the package is ESM and Node's
  // require(esm) support loads it from a CommonJS adapter (Node >= 22.12).
  // Its own imports resolve against the profile's node_modules, never the root.
  const entry = path.join(PROFILE_DIR, 'node_modules', '@esotericsoftware', 'spine-pixi-v8', 'dist', 'index.js');
  let spine;
  try {
    spine = require(entry);
  } catch (error) {
    fail('cannot load the 4.3 runtime from the profile: ' + error.message, 'ERR_SPINE43_RUNTIME_LOAD', { cause: error.message });
  }
  const { SkeletonJson, SkeletonBinary, RegionAttachment } = spine;
  if (typeof SkeletonJson !== 'function' || typeof SkeletonBinary !== 'function' || typeof RegionAttachment !== 'function') {
    fail('the installed 4.3 runtime does not export SkeletonJson, SkeletonBinary and RegionAttachment', 'ERR_SPINE43_RUNTIME_LOAD');
  }
  runtimeCache = Object.freeze({ status, SkeletonJson, SkeletonBinary, RegionAttachment });
  return runtimeCache;
}

// Region attachments are parsed without a texture. Every other attachment type
// needs an atlas/loader decision that this JSON/binary pilot does not implement.
function createAttachmentLoader(RegionAttachment) {
  const unsupported = type => () => fail('attachment type "' + type + '" is not supported by the pilot adapter; add a reviewed atlas loader before claiming it', 'ERR_SPINE43_ATTACHMENT_UNSUPPORTED');
  return Object.freeze({
    newRegionAttachment(skin, placeholder, name, regionPath, sequence) {
      const attachment = new RegionAttachment(name, sequence);
      attachment.path = regionPath;
      // 4.3 computes sequence UVs/offsets against a real atlas region during
      // parsing. This pilot has no atlas page or texture, so the parsed
      // sequence is kept but the texture-dependent computation is skipped.
      // Sequence UVs/offsets are NOT RUN, never claimed as passing.
      attachment.updateSequence = () => {};
      return attachment;
    },
    newMeshAttachment: unsupported('mesh'),
    newBoundingBoxAttachment: unsupported('boundingbox'),
    newPathAttachment: unsupported('path'),
    newPointAttachment: unsupported('point'),
    newClippingAttachment: unsupported('clipping')
  });
}

/**
 * Detect the runtime actually present in the profile. The official package
 * exposes no VERSION constant, so the family is established by package identity
 * here and cross-checked behaviorally by the adapter tests (a 4.3 fixture must
 * load; a 4.2 fixture must be rejected by the family gate).
 * @returns {Object}
 */
function detectRuntime() {
  const runtime = loadRuntime();
  const { runtimeVersion, pixiVersion } = runtime.status.actual;
  return Object.freeze({
    profileId: PROFILE_ID,
    spineFamily: SPINE_FAMILY,
    detection: 'package identity ' + RUNTIME_PACKAGE + '@' + runtimeVersion + ' (no runtime VERSION constant is exported)',
    runtimePackage: RUNTIME_PACKAGE,
    runtimeVersion,
    pixiPackage: 'pixi.js',
    pixiVersion,
    pixiRuntimeId: 'pixi' + PIXI_MAJOR,
    parser: 'SkeletonJson+SkeletonBinary',
    capabilities: runtime.status.capabilities
  });
}

function declaredFamily(input) {
  if (typeof input === 'string') return Header.readJsonHeader(input).majorMinor;
  if (input && typeof input === 'object' && input.skeleton && typeof input.skeleton.spine === 'string') {
    const match = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(input.skeleton.spine);
    if (!match) fail('invalid skeleton.spine export version ' + JSON.stringify(input.skeleton.spine) + '; expected major.minor.patch', 'ERR_SPINE43_EXPORT');
    return match[1] + '.' + match[2];
  }
  fail('expected Spine JSON text or a parsed object with skeleton.spine', 'ERR_SPINE43_EXPORT');
}

/**
 * Reject any export that does not declare the 4.3 family before parsing. The
 * official 4.3 SkeletonJson does not validate the export header itself, so this
 * gate is the only version protection in the adapter.
 * @param {string|Object} input
 * @returns {{spineFamily: string}}
 */
function assertExportFamily(input) {
  const family = declaredFamily(input);
  if (family !== SPINE_FAMILY) {
    fail('Spine export ' + family + ' is not a 4.3 export. This adapter only parses Spine ' + SPINE_FAMILY + '; re-export from the original .spine source instead of editing the version header', 'ERR_SPINE43_EXPORT_VERSION', { requested: family, required: SPINE_FAMILY });
  }
  return Object.freeze({ spineFamily: family });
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
 * Load a matching 4.3 JSON export with the real 4.3 runtime and summarize the
 * parsed SkeletonData. The raw runtime object is returned as `skeletonData` for
 * callers that need full queries; the summary keeps assertions readable.
 * @param {string|Object} input Spine 4.3 JSON text or parsed document.
 */
function loadSkeletonJson(input) {
  const runtime = loadRuntime();
  assertExportFamily(input);
  const skeletonData = new runtime.SkeletonJson(createAttachmentLoader(runtime.RegionAttachment)).readSkeletonData(input);
  return summarize(detectRuntime(), skeletonData);
}

/**
 * Load a matching 4.3 binary export with the real SkeletonBinary. The family
 * gate reads the length-prefixed version header before the parser allocates
 * anything; a malformed header fails closed in the shared header guard.
 * @param {Uint8Array} input .skel bytes.
 */
function loadSkeletonBinary(input) {
  const runtime = loadRuntime();
  if (!(input instanceof Uint8Array)) fail('.skel export must be a Uint8Array', 'ERR_SPINE43_EXPORT');
  const header = Header.readBinaryHeader(input);
  if (header.majorMinor !== SPINE_FAMILY) {
    fail('Spine export ' + header.majorMinor + ' is not a 4.3 export. This adapter only parses Spine ' + SPINE_FAMILY + '; re-export from the original .spine source instead of editing the version header', 'ERR_SPINE43_EXPORT_VERSION', { requested: header.majorMinor, required: SPINE_FAMILY });
  }
  const skeletonData = new runtime.SkeletonBinary(createAttachmentLoader(runtime.RegionAttachment)).readSkeletonData(input);
  return summarize(detectRuntime(), skeletonData);
}

/** Resolve the 4.3 pair through the shared compatibility guard (experimental, not supported). */
function pairDescriptor() {
  const pair = guard.resolvePair({ pixiMajor: PIXI_MAJOR, spineVersion: SPINE_FAMILY });
  if (pair.spine.majorMinor !== SPINE_FAMILY) fail('guard resolved Spine ' + pair.spine.majorMinor + ' instead of ' + SPINE_FAMILY, 'ERR_SPINE43_GUARD_MISMATCH');
  return pair;
}

/** Exact runtime pin for proof keys; changes whenever the profile runtime or adapter revision changes. */
function dependencyPin() {
  const runtime = loadRuntime();
  const { runtimeVersion, pixiVersion } = runtime.status.actual;
  return RUNTIME_PACKAGE + '@' + runtimeVersion + '+pixi.js@' + pixiVersion + '+adapter@' + ADAPTER_REVISION;
}

/**
 * Registry scope bound to the runtime that is actually installed. Creating a
 * scope requires the real 4.3 profile, so a 4.3 proof key cannot be evaluated
 * under a fabricated or baseline runtime.
 * @param {'webgl'|'webgl1'|'webgl2'|'webgpu'|null} [backend] Observed backend, null when unobserved.
 */
function proofScope(backend = 'webgl2') {
  const runtime = detectRuntime();
  return Object.freeze({
    spineExportMajorMinor: runtime.spineFamily,
    pixiRuntimeId: runtime.pixiRuntimeId,
    dependencyPin: dependencyPin(),
    backend
  });
}

/**
 * Build a proof key scoped to the installed 4.3 runtime.
 * @param {Object} [overrides] Key fields such as assetId, fixtureId, backend, proofRevision.
 */
function proofKey(overrides = {}) {
  const { backend = 'webgl2', ...rest } = overrides;
  const scope = proofScope(backend);
  return Object.freeze({
    spineExportMajorMinor: scope.spineExportMajorMinor,
    pixiRuntimeId: scope.pixiRuntimeId,
    dependencyPin: scope.dependencyPin,
    assetId: 'spine-4.3-baseline.json',
    backend,
    fixtureId: 'loader-json-4.3',
    proofRevision: ADAPTER_REVISION,
    ...rest
  });
}

/** Proof-key registry whose current scope is the installed 4.3 runtime. */
function createProofRegistry(backend = 'webgl2') {
  return Registry.createRegistry(proofScope(backend));
}

module.exports = Object.freeze({
  PROFILE_ID,
  SPINE_FAMILY,
  PIXI_MAJOR,
  ADAPTER_REVISION,
  RUNTIME_PACKAGE,
  profileStatus,
  detectRuntime,
  assertExportFamily,
  loadSkeletonJson,
  loadSkeletonBinary,
  pairDescriptor,
  dependencyPin,
  proofScope,
  proofKey,
  createProofRegistry,
  Spine43AdapterError
});
