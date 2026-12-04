// FX-3D-01 slice 3: deterministic 2D/3D composite draw list and PNG export.
// Takes a three-scene render list (3D) plus ordered 2D placeholder layers
// (Spine/FX) and produces one painter-ordered draw list. Each 2D layer declares
// whether it sits behind or above the 3D group; layers are partitioned by that
// plane and keep their input order inside each partition. The 3D group is
// re-sorted far-to-near with a stable render-list tie-break, so the composite is
// deterministic regardless of how the render list was produced. Pure and
// renderer-independent: no DOM, GPU, wall clock or randomness. Rasterization is
// an injected callback; PNG encoding (RGBA8, filter 0, stored deflate blocks) is
// byte-deterministic.
(function (root, make) {
  'use strict';
  const api = Object.freeze(make());
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Fx3DCompose = api;
})(globalThis, function () {
  'use strict';
  const VERSION = 1;
  const LIMITS = Object.freeze({
    layers: 256,
    meshEntries: 100000,
    points: 1024,
    pngDimension: 4096,
    pngPixels: 16777216,
  });
  const LAYER_KINDS = Object.freeze(['spine', 'fx', 'solid']);
  const PLANES = Object.freeze(['behind', 'above']);
  const FACINGS = Object.freeze(['front', 'back']);
  const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,79}$/;
  const RENDER_LIST_KIND = 'fx-3d-render-list';
  const DRAW_LIST_KIND = 'fx-composite-draw-list';
  const PNG_KIND = 'fx-composite-png';
  const EPSILON = 1e-9;

  function fail(message) { throw new TypeError('Invalid FX composite: ' + message); }
  const finite = value => typeof value === 'number' && Number.isFinite(value);
  function number(value, name, min, max) {
    if (!finite(value)) fail(name + ' must be a finite number');
    if (min !== undefined && value < min) fail(name + ' must be >= ' + min);
    if (max !== undefined && value > max) fail(name + ' must be <= ' + max);
    return value;
  }
  function integer(value, name, min, max) {
    if (!Number.isSafeInteger(value)) fail(name + ' must be an integer');
    if (value < min || value > max) fail(name + ' must be in [' + min + ', ' + max + ']');
    return value;
  }
  function object(value, name) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) fail(name + ' must be an object');
    return value;
  }
  function bool(value, name) {
    if (typeof value !== 'boolean') fail(name + ' must be a boolean');
    return value;
  }
  function checkFields(value, allowed, name) {
    for (const key of Object.keys(value)) if (!allowed.includes(key)) fail('unknown ' + name + ' field ' + key);
  }

  // --- Render list (3D input) ----------------------------------------------
  function readViewport(value, name) {
    object(value, name);
    checkFields(value, ['width', 'height'], name);
    const width = number(value.width, name + ' width');
    const height = number(value.height, name + ' height');
    if (!(width > 0) || !(height > 0)) fail(name + ' width and height must be > 0');
    return Object.freeze({ width, height });
  }
  function readPoint(value, name, viewport) {
    if (!Array.isArray(value) || value.length !== 2 || !value.every(finite)) fail(name + ' must be a finite [x,y]');
    const x = value[0], y = value[1];
    const slack = 1e-6 * Math.max(1, viewport.width, viewport.height);
    if (x < -slack || x > viewport.width + slack || y < -slack || y > viewport.height + slack) {
      fail(name + ' is outside the render-list viewport');
    }
    return Object.freeze([x, y]);
  }
  function readMeshEntry(value, index, viewport) {
    const name = 'render-list entry ' + index;
    object(value, name);
    checkFields(value, ['objectId', 'faceIndex', 'depth', 'sortDepth', 'facing', 'color', 'opacity', 'points'], name);
    if (typeof value.objectId !== 'string' || !ID_PATTERN.test(value.objectId)) fail(name + ' has an invalid objectId');
    const faceIndex = integer(value.faceIndex, name + ' faceIndex', 0, 1e9);
    const depth = number(value.depth, name + ' depth', 0);
    const sortDepth = number(value.sortDepth, name + ' sortDepth');
    if (!FACINGS.includes(value.facing)) fail(name + ' facing must be one of ' + FACINGS.join(', '));
    const color = integer(value.color, name + ' color', 0, 0xffffff);
    const opacity = number(value.opacity, name + ' opacity', 0, 1);
    if (!Array.isArray(value.points) || value.points.length < 3 || value.points.length > LIMITS.points) {
      fail(name + ' points must be an array of 3 to ' + LIMITS.points + ' [x,y] pairs');
    }
    const points = Object.freeze(value.points.map((point, pointIndex) => readPoint(point, name + ' point ' + pointIndex, viewport)));
    return Object.freeze({ objectId: value.objectId, faceIndex, depth, sortDepth, facing: value.facing, color, opacity, points });
  }
  function readRenderList(value) {
    object(value, 'render list');
    if (value.kind !== RENDER_LIST_KIND) fail('render list kind must be ' + RENDER_LIST_KIND);
    if (value.schemaVersion !== VERSION) fail('unsupported render list schema version');
    checkFields(value, ['schemaVersion', 'kind', 'viewport', 'entries', 'stats'], 'render list');
    const viewport = readViewport(value.viewport, 'render list viewport');
    if (!Array.isArray(value.entries)) fail('render list entries must be an array');
    if (value.entries.length > LIMITS.meshEntries) fail('render list exceeds ' + LIMITS.meshEntries + ' entries');
    const entries = Object.freeze(value.entries.map((entry, index) => readMeshEntry(entry, index, viewport)));
    return Object.freeze({ viewport, entries });
  }

  // --- 2D layers ------------------------------------------------------------
  function readRect(value, name, viewport) {
    if (value === undefined) return Object.freeze({ x: 0, y: 0, width: viewport.width, height: viewport.height });
    object(value, name);
    checkFields(value, ['x', 'y', 'width', 'height'], name);
    const x = number(value.x, name + ' x');
    const y = number(value.y, name + ' y');
    const width = number(value.width, name + ' width');
    const height = number(value.height, name + ' height');
    if (!(width > 0) || !(height > 0)) fail(name + ' width and height must be > 0');
    return Object.freeze({ x, y, width, height });
  }
  function readLayer(value, index, ids, viewport) {
    const name = 'layer ' + index;
    object(value, name);
    checkFields(value, ['id', 'kind', 'plane', 'visible', 'opacity', 'rect', 'color'], name);
    if (typeof value.id !== 'string' || !ID_PATTERN.test(value.id)) fail(name + ' has an invalid id');
    if (ids.has(value.id)) fail('duplicate layer id ' + value.id);
    ids.add(value.id);
    const kind = value.kind === undefined ? 'spine' : value.kind;
    if (!LAYER_KINDS.includes(kind)) fail(name + ' kind must be one of ' + LAYER_KINDS.join(', '));
    const plane = value.plane === undefined ? 'above' : value.plane;
    if (!PLANES.includes(plane)) fail(name + ' plane must be one of ' + PLANES.join(', '));
    const visible = value.visible === undefined ? true : bool(value.visible, name + ' visible');
    const opacity = value.opacity === undefined ? 1 : number(value.opacity, name + ' opacity', 0, 1);
    const color = value.color === undefined ? 0xffffff : integer(value.color, name + ' color', 0, 0xffffff);
    const rect = readRect(value.rect, name + ' rect', viewport);
    return Object.freeze({ id: value.id, kind, plane, visible, opacity, color, rect });
  }
  // Intersection with the viewport in pixels, or null when nothing is visible.
  function clipRect(rect, viewport) {
    const left = Math.max(0, rect.x), top = Math.max(0, rect.y);
    const right = Math.min(viewport.width, rect.x + rect.width), bottom = Math.min(viewport.height, rect.y + rect.height);
    if (!(right > left) || !(bottom > top)) return null;
    return Object.freeze({ x: left, y: top, width: right - left, height: bottom - top });
  }
  function polygonArea(points) {
    let sum = 0;
    for (let index = 0; index < points.length; index++) {
      const a = points[index], b = points[(index + 1) % points.length];
      sum += a[0] * b[1] - b[0] * a[1];
    }
    return Math.abs(sum / 2);
  }

  // --- Composite ------------------------------------------------------------
  // Draw order: behind layers (input order), 3D meshes (far to near), above
  // layers (input order). Layers with opacity 0, visible false or an empty
  // viewport intersection are culled; meshes with opacity 0 or no screen area
  // are culled. Ties in 3D depth keep the render-list order.
  function compose(renderList, layers) {
    const list = readRenderList(renderList);
    if (layers === undefined) layers = [];
    if (!Array.isArray(layers)) fail('layers must be an array');
    if (layers.length > LIMITS.layers) fail('composite exceeds ' + LIMITS.layers + ' layers');
    const ids = new Set();
    const records = layers.map((layer, index) => readLayer(layer, index, ids, list.viewport));
    const stats = { layers: records.length, culledLayers: 0, meshEntries: list.entries.length, culledMeshEntries: 0, draws: 0 };
    const behind = [], above = [], meshes = [];
    for (const record of records) {
      if (!record.visible || record.opacity === 0) { stats.culledLayers++; continue; }
      const rect = clipRect(record.rect, list.viewport);
      if (!rect) { stats.culledLayers++; continue; }
      const entry = Object.freeze({
        type: 'layer', layerId: record.id, kind: record.kind, plane: record.plane,
        opacity: record.opacity, color: record.color, rect,
      });
      (record.plane === 'behind' ? behind : above).push(entry);
    }
    const ordered = list.entries
      .map((entry, index) => ({ entry, index }))
      .filter(item => {
        if (item.entry.opacity === 0 || polygonArea(item.entry.points) <= EPSILON) { stats.culledMeshEntries++; return false; }
        return true;
      })
      .sort((a, b) => b.entry.sortDepth - a.entry.sortDepth || a.index - b.index);
    for (const item of ordered) {
      const entry = item.entry;
      meshes.push(Object.freeze({
        type: 'mesh', objectId: entry.objectId, faceIndex: entry.faceIndex, facing: entry.facing,
        color: entry.color, opacity: entry.opacity, depth: entry.depth, sortDepth: entry.sortDepth,
        points: Object.freeze(entry.points.map(point => Object.freeze([point[0], point[1]]))),
      }));
    }
    const entries = Object.freeze([...behind, ...meshes, ...above]);
    stats.draws = entries.length;
    return Object.freeze({
      schemaVersion: VERSION,
      kind: DRAW_LIST_KIND,
      viewport: list.viewport,
      entries,
      stats: Object.freeze(stats),
    });
  }

  // --- PNG export -----------------------------------------------------------
  // The rasterizer receives the frozen draw list and returns
  // { width, height, data } with straight RGBA8 bytes. The encoder writes
  // filter-0 scanlines inside stored (uncompressed) deflate blocks, so the same
  // pixels always produce the same bytes on every platform.
  const CRC_TABLE = (() => {
    const table = new Uint32Array(256);
    for (let index = 0; index < 256; index++) {
      let value = index;
      for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
      table[index] = value >>> 0;
    }
    return table;
  })();
  function crc32(bytes, start, end) {
    let value = 0xffffffff;
    for (let index = start; index < end; index++) value = CRC_TABLE[(value ^ bytes[index]) & 0xff] ^ (value >>> 8);
    return (value ^ 0xffffffff) >>> 0;
  }
  function adler32(bytes) {
    let a = 1, b = 0;
    for (let index = 0; index < bytes.length; index++) {
      a = (a + bytes[index]) % 65521;
      b = (b + a) % 65521;
    }
    return ((b << 16) | a) >>> 0;
  }
  function readImage(value, name) {
    if (name === undefined) name = 'image';
    object(value, name);
    checkFields(value, ['width', 'height', 'data'], name);
    const width = integer(value.width, name + ' width', 1, LIMITS.pngDimension);
    const height = integer(value.height, name + ' height', 1, LIMITS.pngDimension);
    if (width * height > LIMITS.pngPixels) fail(name + ' exceeds ' + LIMITS.pngPixels + ' pixels');
    const data = value.data;
    if (!(data instanceof Uint8Array) && !(data instanceof Uint8ClampedArray)) {
      fail(name + ' data must be a Uint8Array or Uint8ClampedArray of RGBA bytes');
    }
    if (data.length !== width * height * 4) fail(name + ' data length must be width * height * 4');
    return { width, height, data };
  }
  function storedZlib(raw) {
    const blocks = Math.max(1, Math.ceil(raw.length / 65535));
    const out = new Uint8Array(2 + blocks * 5 + raw.length + 4);
    out[0] = 0x78; out[1] = 0x01;
    let offset = 2, position = 0;
    for (let index = 0; index < blocks; index++) {
      const length = Math.min(65535, raw.length - position);
      out[offset++] = index === blocks - 1 ? 1 : 0;
      out[offset++] = length & 0xff;
      out[offset++] = (length >>> 8) & 0xff;
      out[offset++] = (~length) & 0xff;
      out[offset++] = ((~length) >>> 8) & 0xff;
      out.set(raw.subarray(position, position + length), offset);
      offset += length;
      position += length;
    }
    const check = adler32(raw);
    out[offset++] = (check >>> 24) & 0xff;
    out[offset++] = (check >>> 16) & 0xff;
    out[offset++] = (check >>> 8) & 0xff;
    out[offset++] = check & 0xff;
    return out;
  }
  function pngChunk(type, data) {
    const out = new Uint8Array(12 + data.length);
    const view = new DataView(out.buffer);
    view.setUint32(0, data.length);
    for (let index = 0; index < 4; index++) out[4 + index] = type.charCodeAt(index);
    out.set(data, 8);
    view.setUint32(8 + data.length, crc32(out, 4, 8 + data.length));
    return out;
  }
  function encodePng(image) {
    const { width, height, data } = readImage(image);
    const stride = width * 4, raw = new Uint8Array((stride + 1) * height);
    for (let y = 0; y < height; y++) {
      raw[y * (stride + 1)] = 0;
      raw.set(data.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
    }
    const ihdr = new Uint8Array(13);
    const header = new DataView(ihdr.buffer);
    header.setUint32(0, width);
    header.setUint32(4, height);
    ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
    const chunks = [
      Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10),
      pngChunk('IHDR', ihdr),
      pngChunk('IDAT', storedZlib(raw)),
      pngChunk('IEND', new Uint8Array(0)),
    ];
    const bytes = new Uint8Array(chunks.reduce((total, chunk) => total + chunk.length, 0));
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
    return bytes;
  }
  function readDrawList(value) {
    object(value, 'draw list');
    if (value.kind !== DRAW_LIST_KIND) fail('draw list kind must be ' + DRAW_LIST_KIND);
    if (value.schemaVersion !== VERSION) fail('unsupported draw list schema version');
    checkFields(value, ['schemaVersion', 'kind', 'viewport', 'entries', 'stats'], 'draw list');
    const viewport = readViewport(value.viewport, 'draw list viewport');
    if (!Array.isArray(value.entries)) fail('draw list entries must be an array');
    return viewport;
  }
  function renderPng(drawList, rasterizer) {
    const viewport = readDrawList(drawList);
    if (typeof rasterizer !== 'function') fail('rasterizer must be a function');
    if (!Number.isSafeInteger(viewport.width) || !Number.isSafeInteger(viewport.height)) {
      fail('PNG export requires integer viewport dimensions');
    }
    if (viewport.width > LIMITS.pngDimension || viewport.height > LIMITS.pngDimension || viewport.width * viewport.height > LIMITS.pngPixels) {
      fail('viewport exceeds the PNG export limits');
    }
    const image = readImage(rasterizer(drawList), 'rasterizer result');
    if (image.width !== viewport.width || image.height !== viewport.height) {
      fail('rasterizer dimensions must match the draw-list viewport');
    }
    const bytes = encodePng(image);
    return Object.freeze({ schemaVersion: VERSION, kind: PNG_KIND, width: image.width, height: image.height, bytes });
  }

  return {
    VERSION, LIMITS, LAYER_KINDS, PLANES,
    compose, encodePng, renderPng,
  };
});
