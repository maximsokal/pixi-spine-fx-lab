'use strict';
// Documentation-first version guard. Resolves one PixiJS major and one Spine
// major.minor against the reviewed compatibility manifest. Dependency-free,
// offline and read-only: it never loads a runtime, vendor bundle or editor.
const path = require('node:path');

const MANIFEST_PATH = path.join(__dirname, '..', 'references', 'compatibility', 'manifest.json');
const PIXI_MAJORS = Object.freeze([5, 6, 7, 8]);
const SPINE_FAMILIES = Object.freeze(['3.7', '3.8', '4.0', '4.1', '4.2', '4.3']);
const SUPPORT = Object.freeze(['supported', 'experimental', 'unsupported']);
const STATUS_SUPPORT = Object.freeze({
  baseline: 'supported',
  unverified: 'experimental',
  research: 'experimental',
  unsupported: 'unsupported'
});
const SUPPORT_RANK = Object.freeze({ supported: 0, experimental: 1 });

class CompatError extends TypeError {
  constructor(message, code, details) {
    super('COMPAT GUARD: ' + message);
    this.name = 'CompatError';
    this.code = code;
    if (details) Object.assign(this, details);
  }
}

function fail(message, code = 'ERR_COMPAT_REQUEST', details) {
  throw new CompatError(message, code, details);
}

function isPlainObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}

const PIN = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
function parsePin(value, label) {
  if (typeof value !== 'string' || !PIN.test(value)) fail('invalid manifest: ' + label + ' pin ' + JSON.stringify(value), 'ERR_COMPAT_MANIFEST');
  return value.split('.').map(Number);
}

function validateManifest(input) {
  const invalid = message => fail('invalid manifest: ' + message, 'ERR_COMPAT_MANIFEST');
  if (!isPlainObject(input)) invalid('root must be an object');
  if (input.schemaVersion !== 1) invalid('unsupported schemaVersion');

  const pixiModules = input.pixiModules;
  if (!Array.isArray(pixiModules) || pixiModules.length !== PIXI_MAJORS.length) invalid('pixiModules must list exactly ' + PIXI_MAJORS.length + ' majors');
  for (const module of pixiModules) {
    if (!isPlainObject(module) || !PIXI_MAJORS.includes(module.major)) invalid('invalid Pixi module major');
    if (typeof module.runtimePackage !== 'string' || !module.runtimePackage) invalid('missing Pixi runtime package');
    if (!Array.isArray(module.renderers) || !module.renderers.length || module.renderers.some(renderer => !['webgl', 'webgl1', 'webgl2', 'webgpu'].includes(renderer))) invalid('invalid Pixi renderer list');
    if (module.major < 8 && module.renderers.includes('webgpu')) invalid('WebGPU cannot be claimed for Pixi ' + module.major);
    if (typeof module.docs !== 'string' || !module.docs.startsWith('references/compatibility/pixi/')) invalid('invalid Pixi guide path');
  }
  if (pixiModules.map(module => module.major).join(',') !== PIXI_MAJORS.join(',')) invalid('pixiModules must be exactly ' + PIXI_MAJORS.join('/') + ' in ascending order');

  const spineModules = input.spineModules;
  if (!Array.isArray(spineModules) || spineModules.length !== SPINE_FAMILIES.length) invalid('spineModules must list exactly ' + SPINE_FAMILIES.length + ' families');
  for (const module of spineModules) {
    if (!isPlainObject(module) || !SPINE_FAMILIES.includes(module.majorMinor)) invalid('invalid Spine module family');
    if (typeof module.runtimeFamily !== 'string' || !module.runtimeFamily) invalid('missing Spine runtime family');
    if (typeof module.docs !== 'string' || !module.docs.startsWith('references/compatibility/spine/')) invalid('invalid Spine guide path');
  }
  if (spineModules.map(module => module.majorMinor).join(',') !== SPINE_FAMILIES.join(',')) invalid('spineModules must be exactly ' + SPINE_FAMILIES.join('/') + ' in ascending order');

  const pairs = input.pairs;
  const expectedCells = PIXI_MAJORS.length * SPINE_FAMILIES.length;
  if (!Array.isArray(pairs) || pairs.length !== expectedCells) invalid('pairs must cover the full ' + expectedCells + '-cell matrix');
  const seenCells = new Set();
  const seenIds = new Set();
  for (const pair of pairs) {
    if (!isPlainObject(pair)) invalid('pair must be an object');
    if (!PIXI_MAJORS.includes(pair.pixiMajor) || !SPINE_FAMILIES.includes(pair.spine)) invalid('pair outside the catalog axes');
    if (pair.id !== 'pixi' + pair.pixiMajor + '-spine' + pair.spine) invalid('pair id does not match its axes: ' + JSON.stringify(pair.id));
    if (seenIds.has(pair.id)) invalid('duplicate pair id: ' + pair.id);
    seenIds.add(pair.id);
    const cell = pair.pixiMajor + ':' + pair.spine;
    if (seenCells.has(cell)) invalid('duplicate pair: ' + cell);
    seenCells.add(cell);
    if (!SUPPORT.includes(pair.support)) invalid('invalid support status: ' + JSON.stringify(pair.support));
    if (!Object.hasOwn(STATUS_SUPPORT, pair.status)) invalid('invalid catalog status: ' + JSON.stringify(pair.status));
    if (STATUS_SUPPORT[pair.status] !== pair.support) invalid('status/support mismatch for ' + pair.id);
    if (typeof pair.evidence !== 'string' || !pair.evidence) invalid('missing evidence label for ' + pair.id);
    if (pair.support === 'unsupported') {
      if (pair.runtimePackage !== null) invalid('unsupported pair cannot name a runtime package: ' + pair.id);
      if (pair.exactPins !== null) invalid('unsupported pair cannot pin a runtime: ' + pair.id);
    } else if (typeof pair.runtimePackage !== 'string' || !/^(@[a-z0-9-]+\/)?[a-z0-9][a-z0-9._-]*$/.test(pair.runtimePackage)) {
      invalid('invalid runtime package for ' + pair.id);
    }
    if (pair.exactPins !== null) {
      if (!isPlainObject(pair.exactPins)) invalid('exactPins must be an object or null: ' + pair.id);
      parsePin(pair.exactPins.pixi, pair.id + '.pixi');
      parsePin(pair.exactPins.spine, pair.id + '.spine');
      if (pair.support !== 'supported') invalid('only a supported pair may declare exact pins: ' + pair.id);
    }
  }
  for (const major of PIXI_MAJORS) for (const spine of SPINE_FAMILIES) if (!seenCells.has(major + ':' + spine)) invalid('missing pair: ' + major + ':' + spine);

  const baseline = input.baseline;
  if (!isPlainObject(baseline)) invalid('missing baseline');
  const baselinePair = pairs.find(pair => pair.id === baseline.pairId);
  if (!baselinePair || baselinePair.support !== 'supported') invalid('baseline must reference the supported pair');
  if (!isPlainObject(baseline.pixi) || !isPlainObject(baseline.spine)) invalid('baseline must describe both engines');
  if (baseline.pixi.major !== baselinePair.pixiMajor || baseline.spine.majorMinor !== baselinePair.spine) invalid('baseline pair mismatch');
  parsePin(baseline.pixi.exactVersion, 'baseline Pixi');
  parsePin(baseline.spine.exactVersion, 'baseline Spine');
  if (baselinePair.exactPins.pixi !== baseline.pixi.exactVersion || baselinePair.exactPins.spine !== baseline.spine.exactVersion) invalid('baseline exact pins mismatch');
  if (baseline.spine.spineExport !== baseline.spine.majorMinor + '.x') invalid('baseline Spine export series mismatch');
  if (typeof baseline.pixi.vendorModule !== 'string' || typeof baseline.spine.vendorModule !== 'string') invalid('baseline vendor modules are required');
  const supported = pairs.filter(pair => pair.support === 'supported');
  if (supported.length !== 1) invalid('exactly one supported pair is allowed');

  if (!isPlainObject(input.policy) || input.policy.fallback !== 'forbidden') invalid('fallback policy must be forbidden');
  if (input.policy.defaultPairId !== baseline.pairId) invalid('default pair must be the baseline');

  const licensing = input.licensing;
  if (!isPlainObject(licensing) || !isPlainObject(licensing.pixi) || !isPlainObject(licensing.spine)) invalid('missing licensing notes');
  if (licensing.pixi.license !== 'MIT') invalid('Pixi must be recorded as MIT');
  if (typeof licensing.pixi.note !== 'string' || !licensing.pixi.note) invalid('missing Pixi licensing note');
  if (typeof licensing.spine.license !== 'string' || !/spine/i.test(licensing.spine.license)) invalid('Spine runtime license must be recorded');
  if (typeof licensing.spine.note !== 'string' || !licensing.spine.note) invalid('missing Spine licensing note');
  return input;
}

const MANIFEST = deepFreeze(validateManifest(require(MANIFEST_PATH)));

/**
 * @typedef {Object} PairRequest
 * @property {number} pixiMajor PixiJS major, one of 5-8.
 * @property {string} spineVersion Spine major.minor family, e.g. "4.2".
 */

/**
 * @typedef {Object} PairDescriptor
 * @property {number} schemaVersion
 * @property {string} pairId
 * @property {'supported'|'experimental'|'unsupported'} support
 * @property {string} status
 * @property {string} evidence
 * @property {boolean} usable
 * @property {boolean} requiresReview
 * @property {Object} pixi Exactly one Pixi module descriptor.
 * @property {Object} spine Exactly one Spine module descriptor.
 * @property {{pixi: string, spine: string}} baseline
 * @property {Object} requested
 */

function normalizeRequest(input) {
  if (!isPlainObject(input)) fail('request must be an object with pixiMajor and spineVersion');
  for (const key of Object.keys(input)) if (!['pixiMajor', 'spineVersion'].includes(key)) fail('unknown request property: ' + key);
  const { pixiMajor, spineVersion } = input;
  if (!Number.isInteger(pixiMajor) || !PIXI_MAJORS.includes(pixiMajor)) fail('pixiMajor must be one of ' + PIXI_MAJORS.join(', ') + ' (got ' + JSON.stringify(pixiMajor) + ')');
  if (typeof spineVersion !== 'string') fail('spineVersion must be a string like "4.2" (got ' + typeof spineVersion + ')');
  if (!SPINE_FAMILIES.includes(spineVersion)) fail('spineVersion must be a Spine major.minor family, one of ' + SPINE_FAMILIES.join(', ') + ' (got ' + JSON.stringify(spineVersion) + '); exact export patches are validated separately');
  return Object.freeze({ pixiMajor, spineFamily: spineVersion });
}

function nearestCatalogPair(request, manifest) {
  const spineIndex = SPINE_FAMILIES.indexOf(request.spineFamily);
  const ranked = manifest.pairs
    .filter(pair => pair.support !== 'unsupported')
    .map(pair => ({
      pair,
      distance: Math.abs(pair.pixiMajor - request.pixiMajor) * SPINE_FAMILIES.length + Math.abs(SPINE_FAMILIES.indexOf(pair.spine) - spineIndex)
    }))
    .sort((left, right) => left.distance - right.distance ||
      SUPPORT_RANK[left.pair.support] - SUPPORT_RANK[right.pair.support] ||
      left.pair.pixiMajor - right.pair.pixiMajor ||
      SPINE_FAMILIES.indexOf(left.pair.spine) - SPINE_FAMILIES.indexOf(right.pair.spine));
  return ranked.length ? ranked[0].pair : null;
}

/**
 * Resolve a request to exactly one Pixi module and one Spine module descriptor.
 * Unsupported pairs throw; experimental pairs resolve with usable=false.
 * @param {PairRequest} input
 * @param {Object} [manifest]
 * @returns {PairDescriptor}
 */
function resolvePair(input, manifest = MANIFEST) {
  const request = normalizeRequest(input);
  const pair = manifest.pairs.find(candidate => candidate.pixiMajor === request.pixiMajor && candidate.spine === request.spineFamily);
  if (!pair) fail('no catalog entry for Pixi ' + request.pixiMajor + ' + Spine ' + request.spineFamily);
  if (pair.support === 'unsupported') {
    const baseline = manifest.baseline;
    const nearest = nearestCatalogPair(request, manifest);
    let message = 'unsupported pair Pixi ' + request.pixiMajor + ' + Spine ' + request.spineFamily +
      '; no runtime module may be loaded. Closest supported pair: Pixi ' + baseline.pixi.major + ' + Spine ' + baseline.spine.majorMinor +
      ' (Pixi ' + baseline.pixi.exactVersion + ' + Spine ' + baseline.spine.exactVersion + ').';
    if (nearest && nearest.id !== baseline.pairId) message += ' Nearest catalog pair: Pixi ' + nearest.pixiMajor + ' + Spine ' + nearest.spine + ' (' + nearest.support + ').';
    fail(message, 'ERR_COMPAT_VERSION', {
      requested: 'Pixi ' + request.pixiMajor + ' + Spine ' + request.spineFamily,
      closest: nearest ? Object.freeze({ pairId: nearest.id, pixiMajor: nearest.pixiMajor, spine: nearest.spine, support: nearest.support }) : null
    });
  }
  const pixiModule = manifest.pixiModules.find(module => module.major === pair.pixiMajor);
  const spineModule = manifest.spineModules.find(module => module.majorMinor === pair.spine);
  return deepFreeze({
    schemaVersion: 1,
    pairId: pair.id,
    support: pair.support,
    status: pair.status,
    evidence: pair.evidence,
    usable: pair.support === 'supported',
    requiresReview: pair.support !== 'supported',
    pixi: {
      major: pixiModule.major,
      runtimePackage: pixiModule.runtimePackage,
      renderers: pixiModule.renderers.slice(),
      vendorModule: pair.support === 'supported' ? manifest.baseline.pixi.vendorModule : null,
      exactVersion: pair.exactPins ? pair.exactPins.pixi : null,
      docs: pixiModule.docs
    },
    spine: {
      majorMinor: spineModule.majorMinor,
      runtimeFamily: spineModule.runtimeFamily,
      runtimePackage: pair.runtimePackage,
      vendorModule: pair.support === 'supported' ? manifest.baseline.spine.vendorModule : null,
      exactVersion: pair.exactPins ? pair.exactPins.spine : null,
      docs: spineModule.docs
    },
    baseline: Object.freeze({ pixi: manifest.baseline.pixi.exactVersion, spine: manifest.baseline.spine.exactVersion }),
    requested: Object.freeze({
      pixiMajor: request.pixiMajor,
      spineVersion: request.spineFamily
    })
  });
}

/**
 * Resolve a request and require the supported baseline pair.
 * @param {PairRequest} input
 * @param {Object} [manifest]
 * @returns {PairDescriptor}
 */
function assertSupportedPair(input, manifest = MANIFEST) {
  const pair = resolvePair(input, manifest);
  if (pair.support !== 'supported') {
    fail('pair Pixi ' + pair.pixi.major + ' + Spine ' + pair.spine.majorMinor + ' is ' + pair.support + ', not supported. Only Pixi ' + pair.baseline.pixi.split('.')[0] + ' + Spine 4.2 (Pixi ' + pair.baseline.pixi + ' + Spine ' + pair.baseline.spine + ') is supported; audit and pin an adapter before use.', 'ERR_COMPAT_SUPPORT', {
      requested: pair.pairId,
      closest: Object.freeze({ pairId: 'pixi8-spine4.2', pixiMajor: Number(pair.baseline.pixi.split('.')[0]), spine: pair.baseline.spine.split('.').slice(0, 2).join('.'), support: 'supported' })
    });
  }
  return pair;
}

function summarize(manifest = MANIFEST) {
  const counts = { supported: 0, experimental: 0, unsupported: 0 };
  for (const pair of manifest.pairs) counts[pair.support]++;
  return deepFreeze({ total: manifest.pairs.length, ...counts });
}

module.exports = Object.freeze({ manifest: MANIFEST, validateManifest, resolvePair, assertSupportedPair, summarize, CompatError });

if (require.main === module) {
  try {
    const [action, pixi, spine, ...extra] = process.argv.slice(2);
    if (extra.length) fail('usage: summary | resolve <pixiMajor> <spineVersion> | assert <pixiMajor> <spineVersion>');
    if (action === 'summary') process.stdout.write(JSON.stringify(summarize(), null, 2) + '\n');
    else if (action === 'resolve' || action === 'assert') {
      const request = { pixiMajor: Number(pixi), spineVersion: spine };
      const pair = action === 'resolve' ? resolvePair(request) : assertSupportedPair(request);
      process.stdout.write(JSON.stringify(pair, null, 2) + '\n');
    } else fail('unknown action: ' + JSON.stringify(action));
  } catch (error) {
    process.stderr.write(error.message + '\n');
    process.exitCode = 1;
  }
}
