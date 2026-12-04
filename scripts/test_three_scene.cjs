'use strict';
// FX-3D-01 slice 2: exact fixtures for the editable 3D object model and the
// deterministic projection/render list built on the three-core math.
const A = require('node:assert/strict'), { test } = require('node:test');
const T = require('../assets/template/src/three-core.js');
const S = require('../assets/template/src/three-scene.js');

const EPS = 1e-9;
const near = (actual, expected, eps = EPS, label = '') =>
  A.ok(Math.abs(actual - expected) <= eps, `${label}${actual} != ${expected}`);
const vecNear = (actual, expected, eps = EPS) => {
  A.equal(actual.length, expected.length);
  expected.forEach((value, index) => near(actual[index], value, eps, `[${index}] `));
};
const pointsOf = entry => entry.points.map(point => [point[0], point[1]]);
const ids = list => list.entries.map(entry => entry.objectId);
const area = points => {
  let sum = 0;
  for (let index = 0; index < points.length; index++) {
    const a = points[index], b = points[(index + 1) % points.length];
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(sum / 2);
};
const inViewport = (list, width = 100, height = 100) => {
  for (const entry of list.entries) for (const [x, y] of pointsOf(entry)) {
    A.ok(Number.isFinite(x) && Number.isFinite(y), 'screen point is finite');
    A.ok(x >= -EPS && x <= width + EPS && y >= -EPS && y <= height + EPS, `screen point (${x}, ${y}) inside viewport`);
  }
};
const camera = (extra = {}) => T.createCamera({
  type: 'perspective', fov: 90, aspect: 1, near: 1, far: 10,
  position: [0, 0, 5], target: [0, 0, 0], viewport: { width: 100, height: 100 }, ...extra,
});
const sceneOf = (...objects) => S.createScene({ objects });

test('unit quad and box geometry are closed, outward-wound and deterministic', () => {
  const quad = S.geometryOf({ primitive: 'quad' }), box = S.geometryOf({ primitive: 'box' });
  A.equal(quad.vertices.length, 4);
  A.deepEqual(quad.faces, [[0, 1, 2, 3]]);
  A.equal(box.vertices.length, 8);
  A.equal(box.faces.length, 6);
  const edges = new Map(), used = new Set();
  for (const face of box.faces) {
    A.equal(face.length, 4);
    A.equal(new Set(face).size, 4, 'box face repeats no vertex');
    const normal = T.vec3.cross(T.vec3.sub(box.vertices[face[1]], box.vertices[face[0]]), T.vec3.sub(box.vertices[face[2]], box.vertices[face[0]]));
    const centroid = T.vec3.scale(face.reduce((sum, index) => T.vec3.add(sum, box.vertices[index]), [0, 0, 0]), 1 / face.length);
    A.ok(T.vec3.dot(normal, centroid) > 0, 'box face winding points outward');
    face.forEach((vertex, index) => {
      used.add(vertex);
      const next = face[(index + 1) % face.length];
      const key = vertex < next ? `${vertex}-${next}` : `${next}-${vertex}`;
      edges.set(key, (edges.get(key) || 0) + 1);
    });
  }
  A.equal(used.size, 8, 'every box vertex is used');
  A.ok([...edges.values()].every(count => count === 2), 'every box edge is shared by exactly two faces');
  A.equal(S.geometryOf({ primitive: 'quad' }), quad, 'built-in geometry is a shared frozen constant');
  A.ok(Object.isFrozen(quad) && Object.isFrozen(quad.faces) && Object.isFrozen(quad.faces[0]) && Object.isFrozen(box.vertices[0]));
});

test('quad projects to exact screen corners and box sorts its visible face', () => {
  const view = camera();
  const quad = S.buildRenderList(sceneOf({ id: 'plane', primitive: 'quad' }), view);
  A.equal(quad.entries.length, 1);
  A.deepEqual(pointsOf(quad.entries[0]), [[40, 60], [60, 60], [60, 40], [40, 40]]);
  A.equal(quad.entries[0].depth, 5);
  A.equal(quad.entries[0].sortDepth, 5);
  A.equal(quad.entries[0].facing, 'front');
  A.equal(quad.entries[0].color, 0xffffff);
  A.equal(quad.entries[0].opacity, 1);
  A.deepEqual(quad.stats, { objects: 1, visibleObjects: 1, faces: 1, drawn: 1, backfaceCulled: 0, degenerate: 0, nearFarCulled: 0, offscreenCulled: 0 });
  const box = S.buildRenderList(sceneOf({ id: 'crate', primitive: 'box' }), view);
  A.equal(box.entries.length, 1, 'only the camera-facing box face is drawn');
  A.equal(box.entries[0].faceIndex, 0, 'the +Z face is the front face');
  A.equal(box.entries[0].depth, 4);
  A.deepEqual(pointsOf(box.entries[0]), [[37.5, 62.5], [62.5, 62.5], [62.5, 37.5], [37.5, 37.5]]);
  A.equal(box.stats.faces, 6);
  A.equal(box.stats.backfaceCulled, 5);
  const ortho = S.buildRenderList(sceneOf({ id: 'plane', primitive: 'quad' }), T.createCamera({
    type: 'orthographic', height: 20, aspect: 1, near: 1, far: 10, position: [0, 0, 5], target: [0, 0, 0], viewport: { width: 100, height: 100 },
  }));
  const orthoPoints = pointsOf(ortho.entries[0]);
  [[45, 55], [55, 55], [55, 45], [45, 45]].forEach((expected, index) => vecNear(orthoPoints[index], expected));
  A.equal(ortho.entries[0].depth, 5);
});

test('backface culling follows winding while double-sided quads keep both sides', () => {
  const view = camera();
  const rotatedBox = S.buildRenderList(sceneOf({ id: 'box', primitive: 'box', transform: { rotation: { y: Math.PI } } }), view);
  A.equal(rotatedBox.entries.length, 1);
  A.equal(rotatedBox.entries[0].faceIndex, 1, 'the -Z face now faces the camera');
  A.equal(rotatedBox.entries[0].facing, 'front');
  const flippedQuad = S.buildRenderList(sceneOf({ id: 'plane', primitive: 'quad', transform: { rotation: { y: Math.PI } } }), view);
  A.equal(flippedQuad.entries.length, 1);
  A.equal(flippedQuad.entries[0].facing, 'back');
  const oneSided = S.buildRenderList(sceneOf({ id: 'plane', primitive: 'quad', doubleSided: false, transform: { rotation: { y: Math.PI } } }), view);
  A.equal(oneSided.entries.length, 0);
  A.equal(oneSided.stats.backfaceCulled, 1);
  const material = S.buildRenderList(sceneOf({ id: 'plane', primitive: 'quad', material: { color: '#ff8800', opacity: 0.5 } }), view);
  A.equal(material.entries[0].color, 0xff8800);
  A.equal(material.entries[0].opacity, 0.5);
});

test('near and far planes cull or clip faces that straddle them', () => {
  const view = camera();
  A.equal(S.buildRenderList(sceneOf({ id: 'near', primitive: 'quad', transform: { translation: [0, 0, 4.5], scale: [10, 10, 1] } }), view).entries.length, 0, 'entirely before the near plane');
  A.equal(S.buildRenderList(sceneOf({ id: 'far', primitive: 'quad', transform: { translation: [0, 0, -6], scale: [10, 10, 1] } }), view).entries.length, 0, 'entirely beyond the far plane');
  const straddlingBox = S.buildRenderList(sceneOf({ id: 'box', primitive: 'box', doubleSided: true, transform: { translation: [0, 0, 4.5] } }), view);
  A.ok(straddlingBox.entries.length >= 1, 'a box crossing the near plane still emits clipped faces');
  inViewport(straddlingBox);
  for (const entry of straddlingBox.entries) A.ok(area(pointsOf(entry)) > 0, 'clipped polygon keeps a positive area');
  const farBox = S.buildRenderList(sceneOf({ id: 'box', primitive: 'box', transform: { translation: [0, 0, -5.5] } }), view);
  inViewport(farBox);
  const tilted = S.buildRenderList(sceneOf({ id: 'tilted', primitive: 'quad', transform: { translation: [0, 0, 4.5], rotation: { x: Math.PI / 4 } } }), view);
  A.equal(tilted.entries.length, 1, 'a face crossing the near plane is clipped, not dropped');
  inViewport(tilted);
  A.ok(area(pointsOf(tilted.entries[0])) > 0);
});

test('viewport clipping keeps stitched polygons inside the screen', () => {
  const view = camera();
  const full = S.buildRenderList(sceneOf({ id: 'big', primitive: 'quad', transform: { scale: [10, 10, 1] } }), view);
  A.equal(full.entries.length, 1);
  const fullPoints = pointsOf(full.entries[0]);
  A.equal(Math.min(...fullPoints.map(point => point[0])), 0);
  A.equal(Math.max(...fullPoints.map(point => point[0])), 100);
  near(area(fullPoints), 10000, 1e-6, 'clipped full-screen area: ');
  const offset = S.buildRenderList(sceneOf({ id: 'offset', primitive: 'quad', transform: { translation: [5, 0, 0], scale: [1, 3, 1] } }), view);
  const offsetPoints = pointsOf(offset.entries[0]);
  near(Math.min(...offsetPoints.map(point => point[0])), 90, 1e-9, 'left edge: ');
  near(Math.max(...offsetPoints.map(point => point[0])), 100, 1e-9, 'right edge is clipped: ');
  near(area(offsetPoints), 600, 1e-6, 'clipped area: ');
});

test('painter order is far-to-near with stable ties and object depth bias', () => {
  const view = camera();
  const scene = sceneOf(
    { id: 'near', primitive: 'quad', transform: { translation: [0, 0, 0] } },
    { id: 'far', primitive: 'quad', transform: { translation: [0, 0, -2] } },
    { id: 'tie', primitive: 'quad', transform: { translation: [0, 0, 0] } },
  );
  const list = S.buildRenderList(scene, view);
  A.deepEqual(ids(list), ['far', 'near', 'tie']);
  A.ok(list.entries[0].sortDepth >= list.entries[1].sortDepth && list.entries[1].sortDepth >= list.entries[2].sortDepth);
  const biased = S.buildRenderList(sceneOf(
    { id: 'near', primitive: 'quad', transform: { translation: [0, 0, 0] }, depthBias: 10 },
    { id: 'far', primitive: 'quad', transform: { translation: [0, 0, -2] } },
  ), view);
  A.deepEqual(ids(biased), ['near', 'far'], 'depthBias overrides geometric depth');
  A.equal(biased.entries[0].sortDepth, 15);
  const box = S.buildRenderList(sceneOf({ id: 'box', primitive: 'box', transform: { rotation: { y: 0.5 } } }), view);
  for (let index = 1; index < box.entries.length; index++) A.ok(box.entries[index - 1].sortDepth >= box.entries[index].sortDepth, 'box faces are sorted far to near');
});

test('object hierarchy composes world transforms and rejects cycles', () => {
  const view = camera();
  const scene = sceneOf(
    { id: 'parent', primitive: 'quad', transform: { translation: [0, 0, -2] } },
    { id: 'child', primitive: 'quad', parent: 'parent', transform: { translation: [0, 0, 1] } },
  );
  const list = S.buildRenderList(scene, view);
  A.deepEqual(ids(list), ['parent', 'child'], 'the child is nearer after composition');
  near(list.entries[1].depth, 6);
  const world = S.worldMatrix(scene, 'child');
  vecNear([world[12], world[13], world[14]], [0, 0, -1]);
  A.throws(() => S.createScene({ objects: [{ id: 'a', parent: 'b' }, { id: 'b' }] }), /unknown parent/);
  A.throws(() => S.createScene({ objects: [{ id: 'a', parent: 'a' }] }), /cycle/);
  A.throws(() => S.updateObject(scene, 'parent', { parent: 'child' }), /cycle/);
  A.throws(() => S.updateObject(scene, 'parent', { parent: 'parent' }), /cycle/);
  A.throws(() => S.removeObject(scene, 'parent'), /children/);
  const reparented = S.updateObject(scene, 'child', { parent: null });
  A.equal(S.getObject(reparented, 'child').parent, null);
  near(S.buildRenderList(reparented, view).entries.find(entry => entry.objectId === 'child').depth, 4);
});

test('scene edits are immutable, deterministic and validate before replacing', () => {
  const scene = sceneOf({ id: 'a', primitive: 'quad', transform: { translation: [0, 0, 0] } });
  const before = S.getObject(scene, 'a');
  const updated = S.updateObject(scene, 'a', { transform: { translation: [1, 2, 3] } });
  A.deepEqual(S.getObject(scene, 'a').transform.translation, [0, 0, 0], 'the original scene is unchanged');
  A.deepEqual(S.getObject(updated, 'a').transform.translation, [1, 2, 3]);
  const rotated = S.updateObject(updated, 'a', { transform: { rotation: { y: Math.PI / 2 } } });
  const moved = S.updateObject(rotated, 'a', { transform: { translation: [4, 0, 0] } });
  A.deepEqual(S.getObject(moved, 'a').transform.rotation, { x: 0, y: Math.PI / 2, z: 0, order: 'XYZ' }, 'a patch merges with the current transform');
  A.deepEqual(S.getObject(moved, 'a').transform.scale, [1, 1, 1]);
  A.notEqual(updated, scene);
  A.throws(() => S.updateObject(scene, 'a', { transform: { translation: [NaN, 0, 0] } }), /translation/);
  A.deepEqual(S.getObject(scene, 'a'), before, 'a rejected edit leaves no partial state');
  A.throws(() => S.updateObject(scene, 'a', { parent: 'missing' }), /unknown parent/);
  A.throws(() => S.updateObject(scene, 'a', { unknown: 1 }), /unknown object patch/);
  A.throws(() => S.addObject(scene, { id: 'a' }), /duplicate object id/);
  A.equal(scene.objects.length, 1);
  const added = S.addObject(scene, { id: 'b', primitive: 'box' });
  A.equal(added.objects.length, 2);
  A.equal(S.removeObject(added, 'b').objects.length, 1);
  const view = camera();
  A.deepEqual(S.buildRenderList(updated, view), S.buildRenderList(updated, view), 'render lists are deterministic');
});

test('render lists are frozen and every screen point stays in the viewport', () => {
  const view = camera();
  const scene = sceneOf(
    { id: 'plane', primitive: 'quad', transform: { rotation: { x: 0.3, y: 0.4 } } },
    { id: 'box', primitive: 'box', transform: { translation: [0.2, -0.1, -1], rotation: { y: 0.6 } } },
  );
  const list = S.buildRenderList(scene, view);
  A.ok(list.entries.length >= 2);
  A.ok(Object.isFrozen(list) && Object.isFrozen(list.entries) && Object.isFrozen(list.stats) && Object.isFrozen(list.viewport));
  for (const entry of list.entries) {
    A.ok(Object.isFrozen(entry) && Object.isFrozen(entry.points));
    for (const point of entry.points) A.ok(Object.isFrozen(point));
  }
  inViewport(list);
  A.deepEqual(list.viewport, { width: 100, height: 100 });
  A.equal(list.kind, 'fx-3d-render-list');
  A.equal(list.schemaVersion, S.VERSION);
});

test('invisible objects do not emit draws while locked objects still render', () => {
  const view = camera();
  const hidden = S.buildRenderList(sceneOf({ id: 'plane', primitive: 'quad', visible: false }), view);
  A.equal(hidden.entries.length, 0);
  A.equal(hidden.stats.objects, 1);
  A.equal(hidden.stats.visibleObjects, 0);
  const locked = S.buildRenderList(sceneOf({ id: 'plane', primitive: 'quad', locked: true }), view);
  A.equal(locked.entries.length, 1, 'locked only blocks editing, not drawing');
  const empty = S.buildRenderList(S.createScene({ objects: [] }), view);
  A.deepEqual(empty.entries, []);
  A.deepEqual(empty.stats, { objects: 0, visibleObjects: 0, faces: 0, drawn: 0, backfaceCulled: 0, degenerate: 0, nearFarCulled: 0, offscreenCulled: 0 });
});

test('mesh primitives are validated and project like built-ins', () => {
  const view = camera();
  const mesh = { vertices: [[-1, -1, 0], [1, -1, 0], [0, 1, 0]], faces: [[0, 1, 2]] };
  const list = S.buildRenderList(sceneOf({ id: 'tri', primitive: 'mesh', mesh }), view);
  A.equal(list.entries.length, 1);
  A.deepEqual(pointsOf(list.entries[0]), [[40, 60], [60, 60], [50, 40]]);
  A.equal(S.getObject(sceneOf({ id: 'tri', primitive: 'mesh', mesh }), 'tri').doubleSided, true, 'meshes default to double-sided');
  const base = { id: 'm' };
  A.throws(() => S.createScene({ objects: [{ ...base, primitive: 'mesh' }] }), /requires mesh/);
  A.throws(() => S.createScene({ objects: [{ ...base, primitive: 'quad', mesh }] }), /only valid for the mesh/);
  A.throws(() => S.createScene({ objects: [{ ...base, primitive: 'mesh', mesh: { vertices: [[0, 0, 0], [1, 0, 0]], faces: [[0, 1]] } }] }), /vertices/);
  A.throws(() => S.createScene({ objects: [{ ...base, primitive: 'mesh', mesh: { vertices: [[0, 0, 0], [1, 0, 0], [0, 1, 0]], faces: [[0, 1, 1]] } }] }), /repeats vertex/);
  A.throws(() => S.createScene({ objects: [{ ...base, primitive: 'mesh', mesh: { vertices: [[0, 0, 0], [1, 0, 0], [0, 1, 0]], faces: [[0, 1]] } }] }), /face 0/);
  A.throws(() => S.createScene({ objects: [{ ...base, primitive: 'mesh', mesh: { vertices: [[0, 0, 0], [1, 0, 0], [0, 1, 0]], faces: [[0, 1, 5]] } }] }), /vertex index/);
  A.throws(() => S.createScene({ objects: [{ ...base, primitive: 'mesh', mesh: { vertices: [[0, 0, 0], [1, 0, 0], [0, 1, 0]], faces: [[0, 1, 2]], extra: 1 } }] }), /unknown mesh field/);
  const many = Array.from({ length: 33 }, (_, index) => [index, 0, 0]);
  A.throws(() => S.createScene({ objects: [{ ...base, primitive: 'mesh', mesh: { vertices: many, faces: [[0, 1, 2]] } }] }), /vertices/);
  A.throws(() => S.geometryOf({ primitive: 'sphere' }), /primitive/);
  A.throws(() => S.geometryOf({ primitive: 'mesh' }), /requires mesh/);
});

test('materials and object metadata are validated', () => {
  A.equal(S.getObject(sceneOf({ id: 'a', material: { color: '#00ff00' } }), 'a').material.color, 0x00ff00);
  A.equal(S.getObject(sceneOf({ id: 'a', material: { color: 0x123456, opacity: 0 } }), 'a').material.opacity, 0);
  A.throws(() => S.createScene({ objects: [{ id: 'a', material: { color: '#f00' } }] }), /color/);
  A.throws(() => S.createScene({ objects: [{ id: 'a', material: { color: 0x1000000 } }] }), /color/);
  A.throws(() => S.createScene({ objects: [{ id: 'a', material: { opacity: 2 } }] }), /opacity/);
  A.throws(() => S.createScene({ objects: [{ id: 'a', material: { glow: 1 } }] }), /unknown material/);
  A.throws(() => S.createScene({ objects: [{ id: 'a', primitive: 'sphere' }] }), /primitive/);
  A.throws(() => S.createScene({ objects: [{ id: 'a', extra: 1 }] }), /unknown object field/);
  A.throws(() => S.createScene({ objects: [{ id: 'has space' }] }), /invalid object id/);
  A.throws(() => S.createScene({ objects: [{ id: 'a', visible: 'yes' }] }), /visible/);
  A.throws(() => S.createScene({ objects: [{ id: 'a', parent: 7 }] }), /parent/);
  A.throws(() => S.createScene({ objects: [{ id: 'a', depthBias: Infinity }] }), /depthBias/);
  A.throws(() => S.createScene({ objects: [{ id: 'a', name: 'x'.repeat(81) }] }), /name/);
  A.throws(() => S.createScene({ objects: [{ id: 'a' }, { id: 'a' }] }), /duplicate object id/);
  A.throws(() => S.createScene({ objects: [], extra: 1 }), /unknown scene field/);
  A.throws(() => S.createScene({ objects: [{ id: 'a', transform: { unknown: 1 } }] }), /unknown transform field/);
  A.throws(() => S.createScene({ objects: [{ id: 'a', transform: { rotation: { order: 'ABC' } } }] }), /euler order/);
  A.throws(() => S.updateObject(sceneOf({ id: 'a' }), 'missing', {}), /unknown object/);
  A.throws(() => S.buildRenderList(sceneOf({ id: 'a' }), { type: 'perspective' }), /createCamera/);
});

test('collapsed geometry is reported as degenerate instead of emitting bad polygons', () => {
  const view = camera();
  const list = S.buildRenderList(sceneOf({ id: 'flat', primitive: 'quad', transform: { scale: [0, 0, 0] } }), view);
  A.equal(list.entries.length, 0);
  A.equal(list.stats.degenerate, 1);
  A.equal(list.stats.drawn, 0);
  const frozen = S.buildRenderList(sceneOf({ id: 'scale0', primitive: 'box', transform: { scale: [1, 0, 1] } }), view);
  inViewport(frozen);
  for (const entry of frozen.entries) A.ok(area(pointsOf(entry)) > 0);
});

test('small but non-degenerate objects still render', () => {
  const view = camera();
  const tiny = S.buildRenderList(sceneOf({ id: 'tiny', primitive: 'quad', transform: { scale: [1e-4, 1e-4, 1] } }), view);
  A.equal(tiny.entries.length, 1, 'scale-invariant facing and degeneracy checks keep small objects');
  inViewport(tiny);
  A.ok(area(pointsOf(tiny.entries[0])) > 0);
});

test('public surface is versioned, limited and frozen', () => {
  A.equal(S.VERSION, 1);
  A.deepEqual(S.PRIMITIVES, ['quad', 'box', 'mesh']);
  A.ok(Object.isFrozen(S) && Object.isFrozen(S.LIMITS) && Object.isFrozen(S.PRIMITIVES));
  A.ok(S.LIMITS.objects > 0 && S.LIMITS.meshVertices >= 3 && S.LIMITS.faceVertices >= 3);
  const scene = sceneOf({ id: 'a' });
  A.ok(Object.isFrozen(scene) && Object.isFrozen(scene.objects) && Object.isFrozen(scene.objects[0]));
  A.ok(Object.isFrozen(S.getObject(scene, 'a').transform.translation));
});
