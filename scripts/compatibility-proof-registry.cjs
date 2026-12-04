'use strict';
// Version-scoped proof-key registry. Stores compatibility evidence under an
// exact proof key and never returns it after the runtime/adapter pin, Pixi
// runtime, Spine export family or observed backend changes. In-memory only,
// dependency-free, offline: it does not probe a runtime or certify a backend.
const KEY_FIELDS = Object.freeze(['spineExportMajorMinor', 'pixiRuntimeId', 'dependencyPin', 'assetId', 'backend', 'fixtureId', 'proofRevision']);
const SCOPE_FIELDS = Object.freeze(['spineExportMajorMinor', 'pixiRuntimeId', 'dependencyPin', 'backend']);
const OBSERVED_BACKENDS = Object.freeze(['webgl1', 'webgl2', 'webgpu']);
const KEY_BACKENDS = Object.freeze(['webgl', 'webgl1', 'webgl2', 'webgpu']);
const FAMILY = /^(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const PIXI_RUNTIME = /^pixi(0|[1-9]\d*)$/;
const PIN = /^[A-Za-z0-9@][A-Za-z0-9@._+:/=;-]*$/;

class ProofKeyError extends TypeError {
  constructor(message, code) {
    super('COMPAT PROOF KEY: ' + message);
    this.name = 'ProofKeyError';
    this.code = code;
  }
}

function fail(message, code = 'ERR_PROOF_KEY') {
  throw new ProofKeyError(message, code);
}

function exactObject(value, fields, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(label + ' must be an object');
  const actual = Object.keys(value);
  for (const key of actual) if (!fields.includes(key)) fail('unknown ' + label + ' property: ' + key);
  for (const field of fields) if (!Object.hasOwn(value, field)) fail('missing ' + label + ' property: ' + field);
}

function text(value, label) {
  if (typeof value !== 'string' || !value.trim() || value.length > 256 || /[\x00-\x1f\x7f]/.test(value)) fail('invalid ' + label);
  return value;
}

function family(value, label) {
  if (typeof value !== 'string' || !FAMILY.test(value)) fail('invalid ' + label + '; expected major.minor');
  return value;
}

function pin(value, label) {
  if (typeof value !== 'string' || value.length > 512 || !PIN.test(value)) fail('invalid ' + label + '; use one canonical no-whitespace pin string');
  return value;
}

function keyBackend(value) {
  if (!KEY_BACKENDS.includes(value)) fail('invalid backend; expected one of ' + KEY_BACKENDS.join(', '));
  return value;
}

function observedBackend(value) {
  if (value === null) return null;
  if (!OBSERVED_BACKENDS.includes(value)) fail('invalid observed backend; expected null or one of ' + OBSERVED_BACKENDS.join(', '));
  return value;
}

function pixiRuntime(value) {
  if (typeof value !== 'string' || !PIXI_RUNTIME.test(value)) fail('invalid Pixi runtime id; expected pixi<major>');
  return value;
}

function normalizeKey(input) {
  exactObject(input, KEY_FIELDS, 'proof key');
  return Object.freeze({
    spineExportMajorMinor: family(input.spineExportMajorMinor, 'Spine export major.minor'),
    pixiRuntimeId: pixiRuntime(input.pixiRuntimeId),
    dependencyPin: pin(input.dependencyPin, 'dependency pin'),
    assetId: text(input.assetId, 'asset id'),
    backend: keyBackend(input.backend),
    fixtureId: text(input.fixtureId, 'fixture id'),
    proofRevision: text(input.proofRevision, 'proof revision')
  });
}

function normalizeScope(input) {
  exactObject(input, SCOPE_FIELDS, 'registry scope');
  return Object.freeze({
    spineExportMajorMinor: family(input.spineExportMajorMinor, 'Spine export major.minor'),
    pixiRuntimeId: pixiRuntime(input.pixiRuntimeId),
    dependencyPin: pin(input.dependencyPin, 'dependency pin'),
    backend: observedBackend(input.backend)
  });
}

// A generic webgl claim is satisfiable by either actual WebGL version; a
// WebGPU claim is satisfiable only by an actual WebGPU observation.
function backendSatisfies(claimed, observed) {
  if (!KEY_BACKENDS.includes(claimed)) fail('invalid claimed backend');
  if (!OBSERVED_BACKENDS.includes(observed)) fail('invalid observed backend');
  if (claimed === observed) return true;
  return claimed === 'webgl' && (observed === 'webgl1' || observed === 'webgl2');
}

function keyId(key) {
  const normalized = normalizeKey(key);
  return JSON.stringify(KEY_FIELDS.map(field => normalized[field]));
}

function cloneEvidence(evidence) {
  if (!evidence || typeof evidence !== 'object' || Array.isArray(evidence)) fail('evidence must be a plain object');
  if (!Object.keys(evidence).length) fail('evidence must not be empty');
  try {
    return deepFreeze(structuredClone(evidence));
  } catch {
    return fail('evidence must be structured-cloneable');
  }
}

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}

function invalidations(key, scope) {
  const reasons = [];
  if (key.spineExportMajorMinor !== scope.spineExportMajorMinor) reasons.push('Spine export ' + key.spineExportMajorMinor + ' does not match current runtime ' + scope.spineExportMajorMinor);
  if (key.pixiRuntimeId !== scope.pixiRuntimeId) reasons.push('Pixi runtime ' + key.pixiRuntimeId + ' does not match current runtime ' + scope.pixiRuntimeId);
  if (key.dependencyPin !== scope.dependencyPin) reasons.push('dependency pin ' + JSON.stringify(key.dependencyPin) + ' does not match current pin ' + JSON.stringify(scope.dependencyPin));
  if (scope.backend !== null && !backendSatisfies(key.backend, scope.backend)) reasons.push('backend ' + key.backend + ' cannot be satisfied by observed ' + scope.backend);
  return reasons;
}

function createRegistry(initialScope) {
  let scope = normalizeScope(initialScope);
  const records = new Map();
  return Object.freeze({
    get scope() { return scope; },
    setScope(next) {
      scope = normalizeScope(next);
      return scope;
    },
    register(key, evidence) {
      const normalized = normalizeKey(key);
      const id = keyId(normalized);
      const frozen = cloneEvidence(evidence);
      const replaced = records.has(id);
      records.set(id, Object.freeze({ key: normalized, evidence: frozen }));
      return Object.freeze({ keyId: id, status: replaced ? 'replaced' : 'registered' });
    },
    query(key) {
      const normalized = normalizeKey(key);
      const id = keyId(normalized);
      if (!records.has(id)) return Object.freeze({ status: 'missing', keyId: id });
      const reasons = invalidations(normalized, scope);
      if (reasons.length) return Object.freeze({ status: 'invalidated', keyId: id, reasons: Object.freeze(reasons), reason: reasons.join('; ') });
      return Object.freeze({ status: 'valid', keyId: id, evidence: records.get(id).evidence });
    },
    entries() {
      return Object.freeze(Array.from(records, ([id, record]) => Object.freeze({ keyId: id, key: record.key, status: invalidations(record.key, scope).length ? 'invalidated' : 'valid' })));
    },
    get size() { return records.size; }
  });
}

module.exports = Object.freeze({ createRegistry, normalizeKey, normalizeScope, keyId, backendSatisfies, ProofKeyError, KEY_FIELDS, SCOPE_FIELDS });
