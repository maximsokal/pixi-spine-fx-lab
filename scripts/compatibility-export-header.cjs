'use strict';
// Header-only Spine export version guard. Reads the declared version from JSON
// text with a string/brace-aware scan (no document object graph is built) or
// from the length-prefixed `.skel` header, before any skeleton parse or atlas
// allocation. Dependency-free, offline, read-only: it never loads a runtime.
const VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const FAMILY = /^(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

class ExportHeaderError extends TypeError {
  constructor(message, code) {
    super('COMPAT EXPORT HEADER: ' + message);
    this.name = 'ExportHeaderError';
    this.code = code;
  }
}

function fail(message, code = 'ERR_SPINE_EXPORT_HEADER') {
  throw new ExportHeaderError(message, code);
}

function skipSpace(text, index) {
  while (index < text.length && (text[index] === ' ' || text[index] === '\t' || text[index] === '\r' || text[index] === '\n')) index++;
  return index;
}

function scanString(text, index) {
  if (text[index] !== '"') fail('expected a JSON string at offset ' + index);
  let value = '';
  let cursor = index + 1;
  while (cursor < text.length) {
    const char = text[cursor];
    if (char === '"') return { value, end: cursor + 1 };
    if (char === '\\') {
      const escape = text[cursor + 1];
      if (escape === '"' || escape === '\\' || escape === '/') { value += escape; cursor += 2; }
      else if (escape === 'b') { value += '\b'; cursor += 2; }
      else if (escape === 'f') { value += '\f'; cursor += 2; }
      else if (escape === 'n') { value += '\n'; cursor += 2; }
      else if (escape === 'r') { value += '\r'; cursor += 2; }
      else if (escape === 't') { value += '\t'; cursor += 2; }
      else if (escape === 'u' && /^[a-f0-9]{4}$/i.test(text.slice(cursor + 2, cursor + 6))) { value += String.fromCharCode(parseInt(text.slice(cursor + 2, cursor + 6), 16)); cursor += 6; }
      else fail('invalid JSON string escape at offset ' + cursor);
    } else if (char < ' ') fail('unescaped control character at offset ' + cursor);
    else { value += char; cursor++; }
  }
  return fail('unterminated JSON string');
}

function scanValue(text, index) {
  index = skipSpace(text, index);
  const char = text[index];
  if (char === '"') return scanString(text, index).end;
  if (char === '{' || char === '[') {
    let depth = 0;
    let cursor = index;
    while (cursor < text.length) {
      const current = text[cursor];
      if (current === '"') { cursor = scanString(text, cursor).end; continue; }
      if (current === '{' || current === '[') depth++;
      else if (current === '}' || current === ']') { depth--; if (depth === 0) return cursor + 1; }
      cursor++;
    }
    return fail('unterminated JSON value at offset ' + index);
  }
  let cursor = index;
  while (cursor < text.length && !',}] \t\r\n'.includes(text[cursor])) cursor++;
  if (cursor === index) fail('invalid JSON value at offset ' + index);
  return cursor;
}

// Returns the raw source slice of a member value, or null when absent.
function member(text, name) {
  let index = skipSpace(text, 0);
  if (text[index] !== '{') fail('expected a JSON object');
  index++;
  while (true) {
    index = skipSpace(text, index);
    if (text[index] === '}') return null;
    const key = scanString(text, index);
    index = skipSpace(text, key.end);
    if (text[index] !== ':') fail('expected ":" after ' + JSON.stringify(key.value));
    index = skipSpace(text, index + 1);
    const end = scanValue(text, index);
    if (key.value === name) return text.slice(index, end);
    index = skipSpace(text, end);
    if (text[index] === ',') { index++; continue; }
    if (text[index] === '}') return null;
    fail('expected "," or "}" at offset ' + index);
  }
}

function describe(format, version) {
  if (typeof version !== 'string' || !VERSION.test(version)) fail('invalid Spine export version ' + JSON.stringify(version) + '; expected major.minor.patch');
  return Object.freeze({ format, version, majorMinor: version.split('.').slice(0, 2).join('.') });
}

function readJsonHeader(text) {
  if (typeof text !== 'string') fail('JSON export must be text');
  const skeleton = member(text, 'skeleton');
  if (skeleton === null) fail('missing top-level skeleton metadata');
  const spine = member(skeleton, 'spine');
  if (spine === null) fail('missing skeleton.spine export version');
  return describe('json', scanString(spine, skipSpace(spine, 0)).value);
}

function readBinaryHeader(bytes) {
  if (!(bytes instanceof Uint8Array)) fail('.skel export must be bytes');
  if (bytes.length < 10) fail('truncated .skel header');
  const length = bytes[8];
  if (length < 2 || bytes.length < 8 + length) fail('truncated .skel version string');
  let version = '';
  for (let index = 1; index < length; index++) version += String.fromCharCode(bytes[8 + index]);
  return describe('skel', version);
}

function inspectHeader(input, format) {
  if (format === 'json') return readJsonHeader(input);
  if (format === 'skel') return readBinaryHeader(input);
  return fail('format must be "json" or "skel"');
}

function assertHeader(input, expected, format) {
  if (typeof expected !== 'string' || !FAMILY.test(expected)) fail('expected major.minor family required');
  const info = inspectHeader(input, format);
  if (info.majorMinor !== expected) fail('Spine export ' + info.majorMinor + ' does not match required ' + expected + '; re-export from the original .spine source instead of editing the version header', 'ERR_SPINE_EXPORT_VERSION');
  return info;
}

module.exports = Object.freeze({ inspectHeader, assertHeader, readJsonHeader, readBinaryHeader, ExportHeaderError });
