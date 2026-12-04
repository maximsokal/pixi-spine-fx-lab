// FX-3D-01 slice 2: editable 3D object model and deterministic render list.
// Builds on three-core (Fx3D) for matrices, cameras and projection. Load
// three-core.js before three-scene.js in a browser, or require the latter in
// Node. Pure and renderer-independent: no DOM, GPU, wall clock or randomness.
// Scene edits return new frozen documents; an invalid edit throws before
// anything is replaced.
(function (root, make) {
  'use strict';
  const api = Object.freeze(make(root.Fx3D || (typeof require === 'function' ? require('./three-core.js') : null)));
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Fx3DScene = api;
})(globalThis, function (Core) {
  'use strict';
  if (!Core) throw new TypeError('Invalid FX 3D scene: Fx3D core is required');
  const VERSION = 1;
  const LIMITS = Object.freeze({ objects: 256, meshVertices: 32, meshFaces: 1024, faceVertices: 8, hierarchyDepth: 256, depthBias: 1e6, nameLength: 80 });
  const PRIMITIVES = Object.freeze(['quad', 'box', 'mesh']);
  const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,79}$/;
  const EULER_ORDERS = Object.freeze(['XYZ', 'XZY', 'YXZ', 'YZX', 'ZXY', 'ZYX']);

  function fail(message) { throw new TypeError('Invalid FX 3D scene: ' + message); }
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
  function vec3(value, name) {
    if (!Array.isArray(value) || value.length !== 3 || !value.every(finite)) fail(name + ' must be a finite [x,y,z]');
    return value.slice();
  }
  function readName(value, id) {
    if (value === undefined) return id;
    if (typeof value !== 'string' || !value.trim() || value.length > LIMITS.nameLength || /[\u0000-\u001f]/.test(value)) fail('invalid object name');
    return value;
  }
  function readRotation(value) {
    if (Array.isArray(value)) {
      if (value.length !== 4 || !value.every(finite)) fail('rotation quaternion must be a finite [x,y,z,w]');
      if (Math.hypot(...value) <= Core.EPSILON) fail('rotation quaternion cannot be zero length');
      return Object.freeze(value.slice());
    }
    object(value, 'rotation');
    for (const key of Object.keys(value)) if (!['x', 'y', 'z', 'order'].includes(key)) fail('unknown rotation field ' + key);
    const x = value.x === undefined ? 0 : number(value.x, 'rotation x');
    const y = value.y === undefined ? 0 : number(value.y, 'rotation y');
    const z = value.z === undefined ? 0 : number(value.z, 'rotation z');
    const order = value.order === undefined ? 'XYZ' : value.order;
    if (!EULER_ORDERS.includes(order)) fail('euler order must be one of ' + EULER_ORDERS.join(', '));
    return Object.freeze({ x, y, z, order });
  }
  function readTransform(input) {
    if (input === undefined) input = {};
    object(input, 'transform');
    for (const key of Object.keys(input)) if (!['translation', 'rotation', 'scale'].includes(key)) fail('unknown transform field ' + key);
    return Object.freeze({
      translation: Object.freeze(input.translation === undefined ? [0, 0, 0] : vec3(input.translation, 'translation')),
      rotation: input.rotation === undefined ? Object.freeze([0, 0, 0, 1]) : readRotation(input.rotation),
      scale: Object.freeze(input.scale === undefined ? [1, 1, 1] : vec3(input.scale, 'scale')),
    });
  }
  function mergeTransform(current, patch) {
    if (patch === undefined) return current;
    object(patch, 'transform patch');
    for (const key of Object.keys(patch)) if (!['translation', 'rotation', 'scale'].includes(key)) fail('unknown transform field ' + key);
    return Object.freeze({
      translation: Object.freeze(patch.translation === undefined ? current.translation.slice() : vec3(patch.translation, 'translation')),
      rotation: patch.rotation === undefined ? current.rotation : readRotation(patch.rotation),
      scale: Object.freeze(patch.scale === undefined ? current.scale.slice() : vec3(patch.scale, 'scale')),
    });
  }
  function readColor(value) {
    if (value === undefined) return 0xffffff;
    if (typeof value === 'string') {
      if (!/^#[0-9a-fA-F]{6}$/.test(value)) fail('material color must be #rrggbb or an integer 0..0xffffff');
      return parseInt(value.slice(1), 16);
    }
    if (!Number.isSafeInteger(value) || value < 0 || value > 0xffffff) fail('material color must be #rrggbb or an integer 0..0xffffff');
    return value;
  }
  function readMaterial(input) {
    if (input === undefined) input = {};
    object(input, 'material');
    for (const key of Object.keys(input)) if (!['color', 'opacity'].includes(key)) fail('unknown material field ' + key);
    return Object.freeze({
      color: readColor(input.color),
      opacity: input.opacity === undefined ? 1 : number(input.opacity, 'material opacity', 0, 1),
    });
  }

  // --- Primitive geometry ---------------------------------------------------
  // Unit primitives: a quad spans [-1,1] on x/y at z=0, a box spans [-1,1]^3.
  // Faces are convex polygons with outward counter-clockwise winding.
  function geometry(kind, vertices, faces) {
    return Object.freeze({
      kind,
      vertices: Object.freeze(vertices.map(vertex => Object.freeze(vertex.slice()))),
      faces: Object.freeze(faces.map(face => Object.freeze(face.slice()))),
    });
  }
  const BUILTINS = Object.freeze({
    quad: geometry('quad', [[-1, -1, 0], [1, -1, 0], [1, 1, 0], [-1, 1, 0]], [[0, 1, 2, 3]]),
    box: geometry('box', [
      [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1],
      [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1],
    ], [
      [4, 5, 6, 7], [0, 3, 2, 1], [1, 2, 6, 5], [0, 4, 7, 3], [3, 7, 6, 2], [0, 1, 5, 4],
    ]),
  });
  const DEFAULT_DOUBLE_SIDED = Object.freeze({ quad: true, box: false, mesh: true });

  function readMesh(input) {
    object(input, 'mesh geometry');
    for (const key of Object.keys(input)) if (!['vertices', 'faces'].includes(key)) fail('unknown mesh field ' + key);
    if (!Array.isArray(input.vertices) || input.vertices.length < 3 || input.vertices.length > LIMITS.meshVertices) {
      fail('mesh vertices must be an array of 3 to ' + LIMITS.meshVertices + ' points');
    }
    const vertices = input.vertices.map((vertex, index) => vec3(vertex, 'mesh vertex ' + index));
    if (!Array.isArray(input.faces) || input.faces.length < 1 || input.faces.length > LIMITS.meshFaces) {
      fail('mesh faces must be an array of 1 to ' + LIMITS.meshFaces + ' polygons');
    }
    const faces = input.faces.map((face, index) => {
      if (!Array.isArray(face) || face.length < 3 || face.length > LIMITS.faceVertices) fail('mesh face ' + index + ' must have 3 to ' + LIMITS.faceVertices + ' vertices');
      const seen = new Set();
      for (const vertex of face) {
        integer(vertex, 'mesh face ' + index + ' vertex index', 0, vertices.length - 1);
        if (seen.has(vertex)) fail('mesh face ' + index + ' repeats vertex index ' + vertex);
        seen.add(vertex);
      }
      return face.slice();
    });
    return geometry('mesh', vertices, faces);
  }
  function geometryOf(value) {
    object(value, 'object');
    if (value.primitive === 'mesh') {
      if (!value.mesh) fail('mesh primitive requires mesh geometry');
      return value.mesh;
    }
    const builtin = BUILTINS[value.primitive];
    if (!builtin) fail('unknown primitive ' + value.primitive);
    return builtin;
  }

  // --- Object model ---------------------------------------------------------
  function readObject(input, ids) {
    object(input, 'object spec');
    const allowed = ['id', 'name', 'parent', 'primitive', 'transform', 'visible', 'locked', 'material', 'doubleSided', 'depthBias', 'mesh'];
    for (const key of Object.keys(input)) if (!allowed.includes(key)) fail('unknown object field ' + key);
    if (typeof input.id !== 'string' || !ID_PATTERN.test(input.id)) fail('invalid object id (expected a stable identifier like "flame-layer")');
    if (ids.has(input.id)) fail('duplicate object id ' + input.id);
    let parent = null;
    if (input.parent !== undefined && input.parent !== null) {
      if (typeof input.parent !== 'string') fail('parent must be an object id or null');
      if (input.parent === input.id) fail('parent cycle rejected for object ' + input.id);
      if (!ids.has(input.parent)) fail('unknown parent ' + input.parent);
      parent = input.parent;
    }
    const primitive = input.primitive === undefined ? 'quad' : input.primitive;
    if (!PRIMITIVES.includes(primitive)) fail('primitive must be one of ' + PRIMITIVES.join(', '));
    if (input.mesh !== undefined && primitive !== 'mesh') fail('mesh geometry is only valid for the mesh primitive');
    if (primitive === 'mesh' && input.mesh === undefined) fail('mesh primitive requires mesh geometry');
    const record = {
      id: input.id,
      name: readName(input.name, input.id),
      primitive,
      parent,
      transform: readTransform(input.transform),
      visible: input.visible === undefined ? true : bool(input.visible, 'visible'),
      locked: input.locked === undefined ? false : bool(input.locked, 'locked'),
      material: readMaterial(input.material),
      doubleSided: input.doubleSided === undefined ? DEFAULT_DOUBLE_SIDED[primitive] : bool(input.doubleSided, 'doubleSided'),
      depthBias: input.depthBias === undefined ? 0 : number(input.depthBias, 'depthBias', -LIMITS.depthBias, LIMITS.depthBias),
    };
    if (primitive === 'mesh') record.mesh = readMesh(input.mesh);
    return Object.freeze(record);
  }
  function freezeScene(objects) {
    return Object.freeze({ schemaVersion: VERSION, objects: Object.freeze(objects) });
  }
  function useScene(scene) {
    object(scene, 'scene');
    if (scene.schemaVersion !== VERSION) fail('unsupported scene schema version');
    if (!Array.isArray(scene.objects)) fail('scene objects must be an array');
    return scene;
  }
  function requireObject(scene, objectId) {
    if (typeof objectId !== 'string') fail('object id must be a string');
    const found = scene.objects.find(candidate => candidate.id === objectId);
    if (!found) fail('unknown object ' + objectId);
    return found;
  }
  function createScene(spec) {
    if (spec === undefined) spec = {};
    object(spec, 'scene spec');
    for (const key of Object.keys(spec)) if (key !== 'objects') fail('unknown scene field ' + key);
    if (!Array.isArray(spec.objects)) fail('objects must be an array');
    if (spec.objects.length > LIMITS.objects) fail('scene exceeds ' + LIMITS.objects + ' objects');
    const ids = new Set(), objects = [];
    for (const input of spec.objects) {
      const record = readObject(input, ids);
      ids.add(record.id);
      objects.push(record);
    }
    return freezeScene(objects);
  }
  function addObject(scene, spec) {
    const doc = useScene(scene);
    if (doc.objects.length >= LIMITS.objects) fail('scene exceeds ' + LIMITS.objects + ' objects');
    const ids = new Set(doc.objects.map(entry => entry.id));
    return freezeScene([...doc.objects, readObject(spec, ids)]);
  }
  function updateObject(scene, objectId, patch) {
    const doc = useScene(scene);
    const current = requireObject(doc, objectId);
    object(patch, 'object patch');
    const allowed = ['name', 'parent', 'transform', 'visible', 'locked', 'material', 'doubleSided', 'depthBias'];
    for (const key of Object.keys(patch)) if (!allowed.includes(key)) fail('unknown object patch field ' + key);
    let parent = current.parent;
    if (patch.parent !== undefined) {
      if (patch.parent === null) parent = null;
      else {
        if (typeof patch.parent !== 'string') fail('parent must be an object id or null');
        if (patch.parent === objectId) fail('parent cycle rejected for object ' + objectId);
        let walk = doc.objects.find(entry => entry.id === patch.parent);
        if (!walk) fail('unknown parent ' + patch.parent);
        for (let depth = 0; walk; depth++) {
          if (depth >= LIMITS.hierarchyDepth) fail('object hierarchy exceeds ' + LIMITS.hierarchyDepth + ' levels');
          if (walk.id === objectId) fail('parent cycle rejected for object ' + objectId);
          walk = walk.parent === null ? null : doc.objects.find(entry => entry.id === walk.parent);
        }
        parent = patch.parent;
      }
    }
    const next = Object.freeze({
      ...current,
      name: patch.name === undefined ? current.name : readName(patch.name, current.id),
      parent,
      transform: mergeTransform(current.transform, patch.transform),
      visible: patch.visible === undefined ? current.visible : bool(patch.visible, 'visible'),
      locked: patch.locked === undefined ? current.locked : bool(patch.locked, 'locked'),
      material: patch.material === undefined ? current.material : readMaterial(patch.material),
      doubleSided: patch.doubleSided === undefined ? current.doubleSided : bool(patch.doubleSided, 'doubleSided'),
      depthBias: patch.depthBias === undefined ? current.depthBias : number(patch.depthBias, 'depthBias', -LIMITS.depthBias, LIMITS.depthBias),
    });
    const objects = doc.objects.slice();
    objects[doc.objects.indexOf(current)] = next;
    return freezeScene(objects);
  }
  function removeObject(scene, objectId) {
    const doc = useScene(scene);
    const target = requireObject(doc, objectId);
    if (doc.objects.some(entry => entry.parent === objectId)) fail('object ' + objectId + ' has children; reparent or remove them first');
    return freezeScene(doc.objects.filter(entry => entry !== target));
  }
  function getObject(scene, objectId) {
    return requireObject(useScene(scene), objectId);
  }
  function computeWorld(byId, entry, cache, depth) {
    if (depth > LIMITS.hierarchyDepth) fail('object hierarchy exceeds ' + LIMITS.hierarchyDepth + ' levels');
    if (cache.has(entry.id)) return cache.get(entry.id);
    const parent = entry.parent === null ? null : byId.get(entry.parent);
    if (entry.parent !== null && !parent) fail('missing parent ' + entry.parent);
    const local = Core.mat4.composeTRS(entry.transform);
    const world = parent ? Core.mat4.multiply(computeWorld(byId, parent, cache, depth + 1), local) : local;
    cache.set(entry.id, world);
    return world;
  }
  function worldMatrix(scene, objectId) {
    const doc = useScene(scene);
    const byId = new Map(doc.objects.map(entry => [entry.id, entry]));
    return computeWorld(byId, requireObject(doc, objectId), new Map(), 0);
  }

  // --- Deterministic render list -------------------------------------------
  // View space: camera looks down -Z, so a point is in front when z <= -near.
  // Each face is clipped to the near/far planes, projected and clipped to the
  // NDC viewport, so every emitted polygon is finite and fully on screen.
  // Painter order uses the clipped-polygon centroid depth: an approximation for
  // intersecting faces, with a stable object/face tie-break for determinism.
  function clipPolygon(points, isInside, intersect) {
    const out = [];
    for (let index = 0; index < points.length; index++) {
      const current = points[index], next = points[(index + 1) % points.length];
      const currentInside = isInside(current), nextInside = isInside(next);
      if (currentInside) out.push(current);
      if (currentInside !== nextInside) out.push(intersect(current, next));
    }
    return out;
  }
  function clipNear(points, near) {
    return clipPolygon(points, point => point[2] <= -near, (a, b) => {
      const t = (-near - a[2]) / (b[2] - a[2]);
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, -near];
    });
  }
  function clipFar(points, far) {
    return clipPolygon(points, point => point[2] >= -far, (a, b) => {
      const t = (-far - a[2]) / (b[2] - a[2]);
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, -far];
    });
  }
  function clipNdc(points, axis, limit, below) {
    const isInside = below ? point => point[axis] <= limit : point => point[axis] >= limit;
    return clipPolygon(points, isInside, (a, b) => {
      const t = (limit - a[axis]) / (b[axis] - a[axis]);
      const out = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      out[axis] = limit;
      return out;
    });
  }
  function projectView(projection, point) {
    const x = projection[0] * point[0] + projection[4] * point[1] + projection[8] * point[2] + projection[12];
    const y = projection[1] * point[0] + projection[5] * point[1] + projection[9] * point[2] + projection[13];
    const w = projection[3] * point[0] + projection[7] * point[1] + projection[11] * point[2] + projection[15];
    if (!(w > Core.EPSILON)) return null;
    return [x / w, y / w];
  }
  function faceNormal(points) {
    for (let index = 2; index < points.length; index++) {
      const edge1 = Core.vec3.sub(points[1], points[0]);
      const edge2 = Core.vec3.sub(points[index], points[0]);
      const normal = Core.vec3.cross(edge1, edge2);
      // Scale-invariant degeneracy test: cross length is |e1||e2|sin(angle).
      const scale = Core.vec3.length(edge1) * Core.vec3.length(edge2);
      if (Core.vec3.length(normal) > 1e-12 * Math.max(scale, 1e-30)) return normal;
    }
    return null;
  }
  function polygonArea(points) {
    let sum = 0;
    for (let index = 0; index < points.length; index++) {
      const a = points[index], b = points[(index + 1) % points.length];
      sum += a[0] * b[1] - b[0] * a[1];
    }
    return sum / 2;
  }
  function buildRenderList(scene, camera) {
    const doc = useScene(scene);
    const view = Core.viewMatrix(camera);
    const projection = Core.projectionMatrix(camera);
    const viewport = camera.viewport, near = camera.near, far = camera.far;
    const byId = new Map(doc.objects.map(entry => [entry.id, entry]));
    const worldCache = new Map(), entries = [];
    const stats = { objects: doc.objects.length, visibleObjects: 0, faces: 0, drawn: 0, backfaceCulled: 0, degenerate: 0, nearFarCulled: 0, offscreenCulled: 0 };
    doc.objects.forEach((entry, objectIndex) => {
      if (!entry.visible) return;
      stats.visibleObjects++;
      const viewWorld = Core.mat4.multiply(view, computeWorld(byId, entry, worldCache, 0));
      const mesh = geometryOf(entry);
      mesh.faces.forEach((face, faceIndex) => {
        stats.faces++;
        const points = face.map(vertexIndex => Core.mat4.transformPoint(viewWorld, mesh.vertices[vertexIndex]));
        const normal = faceNormal(points);
        if (!normal) { stats.degenerate++; return; }
        const front = normal[2] / Core.vec3.length(normal) > Core.EPSILON;
        if (!entry.doubleSided && !front) { stats.backfaceCulled++; return; }
        const polygon = clipFar(clipNear(points, near), far);
        if (polygon.length < 3) { stats.nearFarCulled++; return; }
        let depth = 0;
        for (const point of polygon) depth -= point[2] / polygon.length;
        const projected = [];
        for (const point of polygon) {
          const ndcPoint = projectView(projection, point);
          if (!ndcPoint) { stats.nearFarCulled++; return; }
          projected.push(ndcPoint);
        }
        let ndc = clipNdc(clipNdc(clipNdc(clipNdc(projected, 0, -1, false), 0, 1, true), 1, -1, false), 1, 1, true);
        if (ndc.length < 3) { stats.offscreenCulled++; return; }
        const screen = ndc.map(point => [(point[0] * 0.5 + 0.5) * viewport.width, (0.5 - point[1] * 0.5) * viewport.height]);
        if (Math.abs(polygonArea(screen)) <= 1e-9) { stats.degenerate++; return; }
        entries.push({
          objectIndex, faceIndex,
          entry: Object.freeze({
            objectId: entry.id,
            faceIndex,
            depth,
            sortDepth: depth + entry.depthBias,
            facing: front ? 'front' : 'back',
            color: entry.material.color,
            opacity: entry.material.opacity,
            points: Object.freeze(screen.map(point => Object.freeze(point))),
          }),
        });
      });
    });
    entries.sort((a, b) => b.entry.sortDepth - a.entry.sortDepth || a.objectIndex - b.objectIndex || a.faceIndex - b.faceIndex);
    stats.drawn = entries.length;
    return Object.freeze({
      schemaVersion: VERSION,
      kind: 'fx-3d-render-list',
      viewport: Object.freeze({ width: viewport.width, height: viewport.height }),
      entries: Object.freeze(entries.map(item => item.entry)),
      stats: Object.freeze(stats),
    });
  }

  return {
    VERSION, LIMITS, PRIMITIVES,
    createScene, addObject, updateObject, removeObject, getObject, worldMatrix,
    geometryOf, buildRenderList,
  };
});
