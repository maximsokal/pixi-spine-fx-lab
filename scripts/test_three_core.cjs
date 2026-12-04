'use strict';
// FX-3D-01 slice 1: exact fixtures for the deterministic Fx3D math core.
const A = require('node:assert/strict'), { test } = require('node:test');
const T = require('../assets/template/src/three-core.js');

const EPS = 1e-12;
const near = (actual, expected, eps = EPS, label = '') =>
  A.ok(Math.abs(actual - expected) <= eps, `${label}${actual} != ${expected}`);
const vecNear = (actual, expected, eps = EPS) => {
  A.equal(actual.length, expected.length);
  expected.forEach((value, index) => near(actual[index], value, eps, `[${index}] `));
};
const matrixNear = (actual, expected, eps = EPS) => vecNear(actual, expected, eps);
const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const qY90 = [0, Math.SQRT1_2, 0, Math.SQRT1_2];
const qZ90 = [0, 0, Math.SQRT1_2, Math.SQRT1_2];

test('mat4 identity is the neutral element and transformDirection ignores translation', () => {
  A.deepEqual(T.mat4.identity(), IDENTITY);
  const m = T.mat4.composeTRS({ translation: [4, -2, 7], rotation: qY90, scale: [2, 3, 0.5] });
  A.deepEqual(T.mat4.multiply(T.mat4.identity(), m), m);
  A.deepEqual(T.mat4.multiply(m, T.mat4.identity()), m);
  A.deepEqual(T.mat4.transformPoint(T.mat4.identity(), [1, 2, 3]), [1, 2, 3]);
  const moved = T.mat4.composeTRS({ translation: [10, 20, 30], rotation: qZ90 });
  vecNear(T.mat4.transformDirection(moved, [1, 0, 0]), [0, 1, 0]);
  vecNear(T.mat4.transformPoint(moved, [1, 0, 0]), [10, 21, 30]);
});

test('composeTRS applies translation * rotation * scale, quaternion or documented euler order', () => {
  const trs = T.mat4.composeTRS({
    translation: [10, 0, 0], rotation: { x: 0, y: 0, z: Math.PI / 2, order: 'XYZ' }, scale: [2, 1, 1],
  });
  vecNear(T.mat4.transformPoint(trs, [1, 0, 0]), [10, 2, 0]);
  // 90 degrees about +Y maps +X to -Z (right-handed).
  vecNear(T.mat4.transformPoint(T.mat4.composeTRS({ rotation: qY90 }), [1, 0, 0]), [0, 0, -1]);
  // 90 degrees about +Z maps +X to +Y.
  vecNear(T.mat4.transformPoint(T.mat4.composeTRS({ rotation: qZ90 }), [1, 0, 0]), [0, 1, 0]);
  A.throws(() => T.mat4.composeTRS({ rotation: { x: 0, y: 0, z: 0, order: 'ABC' } }), /FX 3D/);
  A.throws(() => T.mat4.composeTRS({ unknown: 1 }), /unknown transform field/);
});

test('mat4 multiply composes right-to-left and invert round-trips', () => {
  const translate = T.mat4.composeTRS({ translation: [1, 0, 0] });
  const rotate = T.mat4.composeTRS({ rotation: qZ90 });
  vecNear(T.mat4.transformPoint(T.mat4.multiply(translate, rotate), [1, 0, 0]), [1, 1, 0]);
  const m = T.mat4.composeTRS({ translation: [4, -2, 7], rotation: { x: 0.3, y: 0.5, z: 0.7, order: 'YXZ' }, scale: [2, 3, 0.5] });
  matrixNear(T.mat4.multiply(m, T.mat4.invert(m)), IDENTITY);
  matrixNear(T.mat4.multiply(T.mat4.invert(m), m), IDENTITY);
  near(T.mat4.determinant(m), 3);
});

test('singular matrices are rejected instead of producing infinities', () => {
  const flat = T.mat4.composeTRS({ scale: [1, 0, 1] });
  A.throws(() => T.mat4.invert(flat), /singular/);
  A.throws(() => T.mat4.invert(new Array(16).fill(0)), /singular/);
  A.throws(() => T.mat4.multiply(IDENTITY, [1, 2, 3]), /FX 3D/);
  A.throws(() => T.mat4.transformPoint(IDENTITY, [0, 0, NaN]), /FX 3D/);
  A.throws(() => T.vec3.normalize([0, 0, 0]), /zero-length/);
});

test('object hierarchy resolves world matrices through parents', () => {
  const root = T.createObject({ id: 'root', transform: { translation: [1, 2, 3] } });
  const child = T.createObject({ id: 'child', parent: root, transform: { translation: [10, 0, 0] } });
  const grand = T.createObject({ id: 'grand', parent: child, transform: { translation: [0, 5, 0] } });
  A.equal(root.id, 'root');
  A.equal(child.parent, root);
  A.equal(grand.parent, child);
  A.deepEqual(T.worldPosition(child), [11, 2, 3]);
  A.deepEqual(T.worldPosition(grand), [11, 7, 3]);
  A.deepEqual(T.worldMatrix(root), T.mat4.composeTRS({ translation: [1, 2, 3] }));
  const spin = T.createObject({ id: 'spin', transform: { rotation: qZ90 } });
  const arm = T.createObject({ id: 'arm', parent: spin, transform: { translation: [1, 0, 0] } });
  vecNear(T.worldPosition(arm), [0, 1, 0]);
});

test('reparenting rejects cycles, self-parenting and duplicate ancestor ids', () => {
  const root = T.createObject({ id: 'root' });
  const child = T.createObject({ id: 'child', parent: root });
  const grand = T.createObject({ id: 'grand', parent: child });
  A.throws(() => T.setParent(root, grand), /cycle/);
  A.throws(() => T.setParent(root, root), /cycle/);
  A.throws(() => T.createObject({ id: 'root', parent: child }), /duplicate id/);
  const other = T.createObject({ id: 'other', transform: { translation: [-5, 0, 0] } });
  T.setParent(child, other);
  A.equal(child.parent, other);
  A.deepEqual(T.worldPosition(child), [-5, 0, 0]);
  T.setParent(child, null);
  A.equal(child.parent, null);
  A.deepEqual(T.worldPosition(child), [0, 0, 0]);
});

test('object ids and parents are validated and transforms can be updated', () => {
  A.throws(() => T.createObject({ id: '' }), /invalid object id/);
  A.throws(() => T.createObject({ id: 'has space' }), /invalid object id/);
  A.throws(() => T.createObject({ id: 'ok', parent: { id: 'fake' } }), /createObject/);
  A.throws(() => T.createObject({ id: 'ok', extra: 1 }), /unknown object field/);
  const node = T.createObject({ id: 'node', transform: { translation: [1, 0, 0] } });
  T.updateTransform(node, { translation: [0, 0, 4] });
  A.deepEqual(T.worldPosition(node), [0, 0, 4]);
});

const perspective = (extra = {}) => T.createCamera({
  type: 'perspective', fov: 90, aspect: 1, near: 1, far: 10,
  position: [0, 0, 5], target: [0, 0, 0], viewport: { width: 100, height: 100 }, ...extra,
});

test('perspective view and projection matrices match exact OpenGL-style fixtures', () => {
  const camera = perspective();
  A.deepEqual(T.viewMatrix(camera), [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, -5, 1]);
  const projection = T.projectionMatrix(camera);
  matrixNear(projection, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -11 / 9, -1, 0, 0, -20 / 9, 0]);
  A.equal(projection[11], -1);
  A.deepEqual(T.viewPoint(camera, [0, 0, 0]), [0, 0, -5]);
  A.equal(T.depthOf(camera, [0, 0, 0]), 5);
});

test('perspective projection returns screen pixels, depth and near/far culling', () => {
  const camera = perspective();
  A.deepEqual(T.projectPoint(camera, [0, 0, 0]), { x: 50, y: 50, depth: 5, visible: true });
  const offset = T.projectPoint(camera, [1, 1, 0]);
  near(offset.x, 60); near(offset.y, 40); near(offset.depth, 5);
  A.equal(offset.visible, true);
  A.equal(T.projectPoint(camera, [0, 0, 4.5]).visible, false, 'closer than the near plane is culled');
  A.equal(T.projectPoint(camera, [0, 0, -6]).visible, false, 'behind the camera is culled');
  A.equal(T.projectPoint(camera, [0, 0, -5]).visible, true, 'far plane is inclusive');
  A.equal(T.projectPoint(camera, [0, 0, -5.1]).visible, false, 'beyond the far plane is culled');
  A.equal(T.projectPoint(camera, [50, 0, 0]).visible, false, 'outside the side planes is culled');
});

test('orthographic camera projects with a fixed view height', () => {
  const camera = T.createCamera({
    type: 'orthographic', height: 10, aspect: 1, near: 1, far: 10,
    position: [0, 0, 5], target: [0, 0, 0], viewport: { width: 100, height: 100 },
  });
  const projection = T.projectionMatrix(camera);
  near(projection[0], 0.2); near(projection[5], 0.2);
  near(projection[10], -2 / 9); A.equal(projection[11], 0);
  near(projection[14], -11 / 9); A.equal(projection[15], 1);
  A.deepEqual(T.projectPoint(camera, [0, 0, 0]), { x: 50, y: 50, depth: 5, visible: true });
  const corner = T.projectPoint(camera, [2.5, 2.5, 0]);
  near(corner.x, 75); near(corner.y, 25);
  A.equal(T.projectPoint(camera, [6, 0, 0]).visible, false);
  A.equal(T.projectPoint(camera, [0, 0, 4.5]).visible, false);
});

test('unproject returns a near-plane ray that passes through the projected point', () => {
  for (const camera of [perspective(), T.createCamera({
    type: 'orthographic', height: 10, aspect: 1, near: 1, far: 10,
    position: [0, 0, 5], target: [0, 0, 0], viewport: { width: 100, height: 100 },
  })]) {
    const center = T.unproject(camera, { x: 50, y: 50 });
    vecNear(center.origin, [0, 0, 4]);
    vecNear(center.direction, [0, 0, -1]);
    const point = [0.7, -0.4, 0.2];
    const screen = T.projectPoint(camera, point);
    A.equal(screen.visible, true);
    const ray = T.unproject(camera, screen);
    const toPoint = T.vec3.sub(point, ray.origin);
    A.ok(T.vec3.dot(toPoint, ray.direction) > 0, 'point is in front of the ray origin');
    near(T.vec3.length(T.vec3.cross(toPoint, ray.direction)), 0, 1e-9, 'point-to-ray distance: ');
  }
});

test('camera parameters are validated', () => {
  A.throws(() => perspective({ fov: 0 }), /fov/);
  A.throws(() => perspective({ fov: 180 }), /fov/);
  A.throws(() => perspective({ aspect: 0 }), /aspect/);
  A.throws(() => perspective({ near: 10, far: 1 }), /far/);
  A.throws(() => perspective({ up: [0, 0, 1] }), /parallel/);
  A.throws(() => perspective({ target: [0, 0, 5] }), /position/);
  A.throws(() => perspective({ viewport: { width: 0, height: 100 } }), /viewport/);
  A.throws(() => T.createCamera({ type: 'fisheye' }), /camera type/);
});

test('ray-sphere returns the nearest non-negative hit and reports misses', () => {
  const ray = T.createRay([0, 0, 5], [0, 0, -1]);
  const hit = T.raySphere(ray, [0, 0, 0], 1);
  near(hit.distance, 4);
  vecNear(hit.point, [0, 0, 1]);
  A.equal(T.raySphere(ray, [2, 0, 0], 1), null);
  const tangent = T.raySphere(ray, [1, 0, 0], 1);
  near(tangent.distance, 5);
  vecNear(tangent.point, [0, 0, 0]);
  A.equal(T.raySphere(ray, [0, 0, 10], 1), null, 'sphere behind the ray origin misses');
  const inside = T.raySphere(T.createRay([0, 0, 0], [0, 0, 1]), [0, 0, 0], 1);
  near(inside.distance, 1);
  vecNear(inside.point, [0, 0, 1]);
  const raw = T.raySphere({ origin: [0, 0, 5], direction: [0, 0, -2] }, [0, 0, 0], 1);
  near(raw.distance, 4, 1e-12, 'non-unit direction is normalized: ');
  A.throws(() => T.raySphere(ray, [0, 0, 0], -1), /radius/);
});

test('ray-plane intersects finite planes and rejects parallel or behind rays', () => {
  const ray = T.createRay([0, 0, 5], [0, 0, -1]);
  const hit = T.rayPlane(ray, { point: [0, 0, 0], normal: [0, 0, 1] });
  near(hit.distance, 5);
  vecNear(hit.point, [0, 0, 0]);
  near(T.rayPlane(ray, { point: [0, 0, 2], normal: [0, 0, 1] }).distance, 3);
  A.equal(T.rayPlane(ray, { point: [0, 0, 0], normal: [1, 0, 0] }), null);
  A.equal(T.rayPlane(ray, { point: [0, 0, 10], normal: [0, 0, 1] }), null);
});

test('depth sorting returns painter order using world positions', () => {
  const camera = T.createCamera({
    type: 'perspective', fov: 60, aspect: 1, near: 0.1, far: 100,
    position: [0, 0, 0], target: [0, 0, -1], viewport: { width: 100, height: 100 },
  });
  const a = T.createObject({ id: 'a', transform: { translation: [0, 0, -1] } });
  const b = T.createObject({ id: 'b', transform: { translation: [0, 0, -5] } });
  const c = T.createObject({ id: 'c', transform: { translation: [0, 0, -3] } });
  A.deepEqual(T.sortByDepth([a, b, c], camera).map(o => o.id), ['b', 'c', 'a']);
  const parent = T.createObject({ id: 'parent', transform: { translation: [0, 0, -10] } });
  const nested = T.createObject({ id: 'nested', parent, transform: { translation: [0, 0, 1] } });
  A.deepEqual(T.sortByDepth([a, nested], camera).map(o => o.id), ['nested', 'a']);
  const tie = T.createObject({ id: 'tie', transform: { translation: [0, 0, -1] } });
  A.deepEqual(T.sortByDepth([a, tie], camera).map(o => o.id), ['a', 'tie'], 'ties keep input order');
});

test('vec3 and quaternion helpers are deterministic and pure', () => {
  const v = [1, 2, 3];
  A.deepEqual(T.vec3.add(v, [4, 5, 6]), [5, 7, 9]);
  A.deepEqual(T.vec3.sub(v, [1, 1, 1]), [0, 1, 2]);
  A.deepEqual(T.vec3.scale(v, 2), [2, 4, 6]);
  A.deepEqual(v, [1, 2, 3], 'inputs are not mutated');
  A.equal(T.vec3.dot(v, [1, 0, 0]), 1);
  A.deepEqual(T.vec3.cross([1, 0, 0], [0, 1, 0]), [0, 0, 1]);
  near(T.vec3.length([3, 4, 0]), 5);
  vecNear(T.vec3.normalize([0, 3, 4]), [0, 0.6, 0.8]);
  A.deepEqual(T.vec3.negate(v), [-1, -2, -3]);
  const q = T.quat.fromAxisAngle([0, 1, 0], Math.PI / 2);
  vecNear(q, qY90);
  vecNear(T.quat.rotate(q, [1, 0, 0]), [0, 0, -1]);
  vecNear(T.quat.multiply(q, T.quat.identity()), q);
});
