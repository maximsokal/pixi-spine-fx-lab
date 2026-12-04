'use strict';
// Spine 3.8 runtime adapter for the isolated compatibility profile (#56).
//
// It loads the REAL 3.8 runtime from compatibility/profiles/spine-3.8 (its own
// node_modules) and never from the shipped 4.2 baseline, the vendor bundles or
// a CDN. The profile is an npm project; when it is not installed every runtime
// entry point fails closed with ERR_SPINE38_NOT_INSTALLED instead of falling
// back to the baseline runtime.
//
// Scope: JSON and binary skeleton parsing plus skeleton-data queries. Unlike
// 3.7, the 3.8 package ships both SkeletonJson and SkeletonBinary, so binary
// loading is wired to the real parser (family-gated from the .skel header)
// instead of being declared unavailable. Attachments are region only (stub
// loader, no atlas). No Pixi renderer, atlas page, texture, pixel or backend
// result is claimed.
const fs = require('node:fs');
const path = require('node:path');
const Header = require('../compatibility-export-header.cjs');
const guard = require('../compatibility-guard.cjs');
const Registry = require('../compatibility-proof-registry.cjs');

const PROFILE_ID = 'spine-3.8';
const PROFILE_DIR = path.join(__dirname, '..', '..', 'compatibility', 'profiles', PROFILE_ID);
const SPINE_FAMILY = '3.8';
const PIXI_MAJOR = 7;
const ADAPTER_REVISION = 'rev1';
const RUNTIME_PACKAGE = '@pixi-spine/runtime-3.8';
const BASE_PACKAGE = '@pixi-spine/base';

class Spine38AdapterError extends TypeError {
  constructor(message, code, details) {
    super('SPINE 3.8 ADAPTER: ' + message);
    this.name = 'Spine38AdapterError';
    this.code = code;
    if (details) Object.assign(this, details);
  }
}

function fail(message, code = 'ERR_SPINE38_ADAPTER', details) {
  throw new Spine38AdapterError(message, code, details);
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
// "exports" map (the runtime only exports ".", so package.json is not requirable).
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
 * @property {boolean} installed True only when the real runtime, base and Pixi packages exist on disk.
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
  const baseVersion = installedVersion(BASE_PACKAGE);
  const pixiVersion = installedVersion('pixi.js');
  const installed = runtimeVersion !== null && baseVersion !== null && pixiVersion !== null;
  return Object.freeze({
    profileId: PROFILE_ID,
    profilePath: profileRelativePath(),
    absolutePath: PROFILE_DIR,
    installed,
    expected: Object.freeze({
      runtimePackage: RUNTIME_PACKAGE,
      runtimeVersion: dependencies[RUNTIME_PACKAGE] || null,
      baseVersion: dependencies[BASE_PACKAGE] || null,
      pixiVersion: dependencies['pixi.js'] || null
    }),
    actual: installed ? Object.freeze({ runtimePackage: RUNTIME_PACKAGE, runtimeVersion, baseVersion, pixiVersion }) : null,
    capabilities: Object.freeze({ json: installed, binary: installed, attachments: Object.freeze(installed ? ['region'] : []) }),
    reason: installed ? null : 'Spine 3.8 profile is not installed; run "npm install" in ' + profileRelativePath() + ' (no baseline fallback is allowed)'
  });
}

let runtimeCache = null;

function loadRuntime() {
  const status = profileStatus();
  if (!status.installed) fail(status.reason, 'ERR_SPINE38_NOT_INSTALLED', { profilePath: status.profilePath });
  if (runtimeCache) return runtimeCache;
  // Direct file paths because the runtime package only exports ".". Its own
  // requires resolve against the profile's node_modules, never the repository root.
  const core = path.join(PROFILE_DIR, 'node_modules', '@pixi-spine', 'runtime-3.8', 'lib', 'core');
  const { SkeletonJson } = require(path.join(core, 'SkeletonJson.js'));
  const { SkeletonBinary } = require(path.join(core, 'SkeletonBinary.js'));
  const { RegionAttachment } = require(path.join(core, 'attachments', 'RegionAttachment.js'));
  runtimeCache = Object.freeze({ status, SkeletonJson, SkeletonBinary, RegionAttachment });
  return runtimeCache;
}

// Region attachments are parsed without a texture. Every other attachment type
// needs an atlas/loader decision that this JSON/binary pilot does not implement.
function createAttachmentLoader(RegionAttachment) {
  const unsupported = type => () => fail('attachment type "' + type + '" is not supported by the pilot adapter; add a reviewed atlas loader before claiming it', 'ERR_SPINE38_ATTACHMENT_UNSUPPORTED');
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

/**
 * Detect the runtime actually present in the profile. The community package
 * exposes no VERSION constant, so the family is established by package identity
 * here and cross-checked behaviorally by the adapter tests (a 3.8 fixture must
 * load; a 4.2 fixture must be rejected).
 * @returns {Object}
 */
function detectRuntime() {
  const runtime = loadRuntime();
  const { runtimeVersion, baseVersion, pixiVersion } = runtime.status.actual;
  return Object.freeze({
    profileId: PROFILE_ID,
    spineFamily: SPINE_FAMILY,
    detection: 'package identity ' + RUNTIME_PACKAGE + '@' + runtimeVersion + ' (no runtime VERSION constant is exported)',
    runtimePackage: RUNTIME_PACKAGE,
    runtimeVersion,
    basePackage: BASE_PACKAGE,
    baseVersion,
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
    if (!match) fail('invalid skeleton.spine export version ' + JSON.stringify(input.skeleton.spine) + '; expected major.minor.patch', 'ERR_SPINE38_EXPORT');
    return match[1] + '.' + match[2];
  }
  fail('expected Spine JSON text or a parsed object with skeleton.spine', 'ERR_SPINE38_EXPORT');
}

/**
 * Reject any export that does not declare the 3.8 family before parsing.
 * @param {string|Object} input
 * @returns {{spineFamily: string}}
 */
function assertExportFamily(input) {
  const family = declaredFamily(input);
  if (family !== SPINE_FAMILY) {
    fail('Spine export ' + family + ' is not a 3.8 export. This adapter only parses Spine ' + SPINE_FAMILY + '; re-export from the original .spine source instead of editing the version header', 'ERR_SPINE38_EXPORT_VERSION', { requested: family, required: SPINE_FAMILY });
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
 * Load a matching 3.8 JSON export with the real 3.8 runtime and summarize the
 * parsed SkeletonData. The raw runtime object is returned as `skeletonData` for
 * callers that need full queries; the summary keeps assertions readable.
 * @param {string|Object} input Spine 3.8 JSON text or parsed document.
 */
function loadSkeletonJson(input) {
  const runtime = loadRuntime();
  assertExportFamily(input);
  const skeletonData = new runtime.SkeletonJson(createAttachmentLoader(runtime.RegionAttachment)).readSkeletonData(input);
  return summarize(detectRuntime(), skeletonData);
}

/**
 * Load a matching 3.8 binary export with the real SkeletonBinary. The family
 * gate reads the length-prefixed version header before the parser allocates
 * anything; a malformed header fails closed in the shared header guard.
 * @param {Uint8Array} input .skel bytes.
 */
function loadSkeletonBinary(input) {
  const runtime = loadRuntime();
  if (!(input instanceof Uint8Array)) fail('.skel export must be a Uint8Array', 'ERR_SPINE38_EXPORT');
  const header = Header.readBinaryHeader(input);
  if (header.majorMinor !== SPINE_FAMILY) {
    fail('Spine export ' + header.majorMinor + ' is not a 3.8 export. This adapter only parses Spine ' + SPINE_FAMILY + '; re-export from the original .spine source instead of editing the version header', 'ERR_SPINE38_EXPORT_VERSION', { requested: header.majorMinor, required: SPINE_FAMILY });
  }
  const skeletonData = new runtime.SkeletonBinary(createAttachmentLoader(runtime.RegionAttachment)).readSkeletonData(input);
  return summarize(detectRuntime(), skeletonData);
}

/** Resolve the 3.8 pair through the shared compatibility guard (experimental, not supported). */
function pairDescriptor() {
  const pair = guard.resolvePair({ pixiMajor: PIXI_MAJOR, spineVersion: SPINE_FAMILY });
  if (pair.spine.majorMinor !== SPINE_FAMILY) fail('guard resolved Spine ' + pair.spine.majorMinor + ' instead of ' + SPINE_FAMILY, 'ERR_SPINE38_GUARD_MISMATCH');
  return pair;
}

/** Exact runtime pin for proof keys; changes whenever the profile runtime or adapter revision changes. */
function dependencyPin() {
  const runtime = loadRuntime();
  const { runtimeVersion, baseVersion, pixiVersion } = runtime.status.actual;
  return RUNTIME_PACKAGE + '@' + runtimeVersion + '+' + BASE_PACKAGE + '@' + baseVersion + '+pixi.js@' + pixiVersion + '+adapter@' + ADAPTER_REVISION;
}

/**
 * Registry scope bound to the runtime that is actually installed. Creating a
 * scope requires the real 3.8 profile, so a 3.8 proof key cannot be evaluated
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
 * Build a proof key scoped to the installed 3.8 runtime.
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
    fixtureId: 'loader-json-3.8',
    proofRevision: ADAPTER_REVISION,
    ...rest
  });
}

/** Proof-key registry whose current scope is the installed 3.8 runtime. */
function createProofRegistry(backend = 'webgl2') {
  return Registry.createRegistry(proofScope(backend));
}

module.exports = Object.freeze({
  PROFILE_ID,
  SPINE_FAMILY,
  PIXI_MAJOR,
  ADAPTER_REVISION,
  RUNTIME_PACKAGE,
  BASE_PACKAGE,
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
  Spine38AdapterError
});
