// FX-3D-01 slice 1: deterministic, renderer-independent 3D math core.
// Conventions: right-handed world, +Y up, a camera looks down -Z in view space.
// Vec3 = [x,y,z]; Mat4 = 16 numbers in column-major order (WebGL layout, so
// m[12..14] is the translation); Quaternion = [x,y,z,w]; angles are radians
// except the perspective camera fov, which is documented in degrees.
// Every function is pure: inputs are never mutated and new arrays are returned.
(function (root, make) {
  'use strict';
  const api = Object.freeze(make());
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Fx3D = api;
})(globalThis, function () {
  'use strict';
  const VERSION = 1, EPSILON = 1e-9, MAX_HIERARCHY_DEPTH = 256;
  const DEG_TO_RAD = Math.PI / 180;
  const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,79}$/;
  const EULER_ORDERS = Object.freeze(['XYZ', 'XZY', 'YXZ', 'YZX', 'ZXY', 'ZYX']);
  const NODES = new WeakSet(), CAMERAS = new WeakSet();

  function fail(message) { throw new TypeError('Invalid FX 3D: ' + message); }
  const finite = value => typeof value === 'number' && Number.isFinite(value);
  function number(value, name, min, max) {
    if (!finite(value)) fail(name + ' must be a finite number');
    if (min !== undefined && value < min) fail(name + ' must be >= ' + min);
    if (max !== undefined && value > max) fail(name + ' must be <= ' + max);
    return value;
  }
  function vec3(value, name) {
    if (!Array.isArray(value) || value.length !== 3 || !value.every(finite)) fail(name + ' must be a finite [x,y,z]');
    return [value[0], value[1], value[2]];
  }
  function quat(value, name) {
    if (!Array.isArray(value) || value.length !== 4 || !value.every(finite)) fail(name + ' must be a finite [x,y,z,w]');
    return [value[0], value[1], value[2], value[3]];
  }
  function mat4(value, name) {
    if (!Array.isArray(value) || value.length !== 16 || !value.every(finite)) fail(name + ' must be 16 finite numbers');
    return value;
  }
  function object(value, name) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) fail(name + ' must be an object');
    return value;
  }

  // --- Vec3 -----------------------------------------------------------------
  const vadd = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const vsub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const vscale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
  const vdot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const vcross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const vlength = a => Math.hypot(a[0], a[1], a[2]);
  function vnormalize(a) {
    const length = vlength(a);
    if (length <= EPSILON) fail('cannot normalize zero-length vector');
    return [a[0] / length, a[1] / length, a[2] / length];
  }
  const vec3Api = {
    create: (x = 0, y = 0, z = 0) => [number(x, 'x'), number(y, 'y'), number(z, 'z')],
    add: (a, b) => vadd(vec3(a, 'a'), vec3(b, 'b')),
    sub: (a, b) => vsub(vec3(a, 'a'), vec3(b, 'b')),
    scale: (a, s) => vscale(vec3(a, 'a'), number(s, 'scalar')),
    dot: (a, b) => vdot(vec3(a, 'a'), vec3(b, 'b')),
    cross: (a, b) => vcross(vec3(a, 'a'), vec3(b, 'b')),
    length: a => vlength(vec3(a, 'a')),
    normalize: a => vnormalize(vec3(a, 'a')),
    negate: a => vscale(vec3(a, 'a'), -1),
  };

  // --- Quaternion -----------------------------------------------------------
  const quatApi = {
    identity: () => [0, 0, 0, 1],
    fromAxisAngle(axis, radians) {
      const a = vnormalize(vec3(axis, 'axis')), half = number(radians, 'radians') / 2, s = Math.sin(half);
      return [a[0] * s, a[1] * s, a[2] * s, Math.cos(half)];
    },
    normalize(q) {
      const value = quat(q, 'quaternion'), length = Math.hypot(...value);
      if (length <= EPSILON) fail('cannot normalize zero-length quaternion');
      return value.map(component => component / length);
    },
    multiply(a, b) { // a * b applies b first, then a (Hamilton product).
      const [ax, ay, az, aw] = quat(a, 'a'), [bx, by, bz, bw] = quat(b, 'b');
      return [
        aw * bx + ax * bw + ay * bz - az * by,
        aw * by - ax * bz + ay * bw + az * bx,
        aw * bz + ax * by - ay * bx + az * bw,
        aw * bw - ax * bx - ay * by - az * bz,
      ];
    },
    rotate(q, v) {
      const [x, y, z, w] = quat(q, 'quaternion'), p = vec3(v, 'vector');
      const u = [x, y, z], t = vscale(vcross(u, p), 2);
      return vadd(vadd(p, vscale(t, w)), vcross(u, t));
    },
  };

  // --- Euler / rotation matrices -------------------------------------------
  function euler(value) {
    object(value, 'euler rotation');
    for (const key of Object.keys(value)) if (!['x', 'y', 'z', 'order'].includes(key)) fail('unknown euler field ' + key);
    const order = value.order === undefined ? 'XYZ' : value.order;
    if (!EULER_ORDERS.includes(order)) fail('euler order must be one of ' + EULER_ORDERS.join(', '));
    return { x: number(value.x === undefined ? 0 : value.x, 'euler x'), y: number(value.y === undefined ? 0 : value.y, 'euler y'), z: number(value.z === undefined ? 0 : value.z, 'euler z'), order };
  }
  function axisRotation(axis, angle) {
    const c = Math.cos(angle), s = Math.sin(angle);
    if (axis === 'X') return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1];
    if (axis === 'Y') return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1];
    return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  }
  function eulerMatrix(value) {
    const e = euler(value);
    let m = identityMatrix();
    // 'XYZ' means R = Rx * Ry * Rz for column vectors (Rz is applied first).
    for (const axis of e.order) m = multiplyMat4(m, axisRotation(axis, e[axis.toLowerCase()]));
    return m;
  }
  function quatMatrix(q) {
    const [x, y, z, w] = quatApi.normalize(q), x2 = x + x, y2 = y + y, z2 = z + z;
    const xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2, wx = w * x2, wy = w * y2, wz = w * z2;
    return [
      1 - (yy + zz), xy + wz, xz - wy, 0,
      xy - wz, 1 - (xx + zz), yz + wx, 0,
      xz + wy, yz - wx, 1 - (xx + yy), 0,
      0, 0, 0, 1,
    ];
  }
  function rotationMatrix(rotation) {
    if (rotation === undefined || rotation === null) return identityMatrix();
    if (Array.isArray(rotation)) return quatMatrix(rotation);
    return eulerMatrix(rotation);
  }

  // --- Mat4 -----------------------------------------------------------------
  function identityMatrix() { return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; }
  function multiplyMat4(a, b) {
    const out = new Array(16);
    for (let column = 0; column < 4; column++) {
      for (let row = 0; row < 4; row++) {
        out[column * 4 + row] = a[row] * b[column * 4] + a[4 + row] * b[column * 4 + 1] +
          a[8 + row] * b[column * 4 + 2] + a[12 + row] * b[column * 4 + 3];
      }
    }
    return out;
  }
  function composeTRS(transform) {
    if (transform === undefined) transform = {};
    object(transform, 'transform');
    for (const key of Object.keys(transform)) if (!['translation', 'rotation', 'scale'].includes(key)) fail('unknown transform field ' + key);
    const translation = transform.translation === undefined ? [0, 0, 0] : vec3(transform.translation, 'translation');
    const scale = transform.scale === undefined ? [1, 1, 1] : vec3(transform.scale, 'scale');
    const rotation = rotationMatrix(transform.rotation);
    return [
      rotation[0] * scale[0], rotation[1] * scale[0], rotation[2] * scale[0], 0,
      rotation[4] * scale[1], rotation[5] * scale[1], rotation[6] * scale[1], 0,
      rotation[8] * scale[2], rotation[9] * scale[2], rotation[10] * scale[2], 0,
      translation[0], translation[1], translation[2], 1,
    ];
  }
  function determinant(m) {
    const [a00, a01, a02, a03, a10, a11, a12, a13, a20, a21, a22, a23, a30, a31, a32, a33] = m;
    return a00 * (a11 * (a22 * a33 - a23 * a32) - a12 * (a21 * a33 - a23 * a31) + a13 * (a21 * a32 - a22 * a31)) -
      a01 * (a10 * (a22 * a33 - a23 * a32) - a12 * (a20 * a33 - a23 * a30) + a13 * (a20 * a32 - a22 * a30)) +
      a02 * (a10 * (a21 * a33 - a23 * a31) - a11 * (a20 * a33 - a23 * a30) + a13 * (a20 * a31 - a21 * a30)) -
      a03 * (a10 * (a21 * a32 - a22 * a31) - a11 * (a20 * a32 - a22 * a30) + a12 * (a20 * a31 - a21 * a30));
  }
  function invertMat4(m) {
    const [a00, a01, a02, a03, a10, a11, a12, a13, a20, a21, a22, a23, a30, a31, a32, a33] = m;
    const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10;
    const b03 = a01 * a12 - a02 * a11, b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12;
    const b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30, b08 = a20 * a33 - a23 * a30;
    const b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
    const det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
    const scale = Math.max(...m.map(Math.abs));
    if (!Number.isFinite(det) || Math.abs(det) <= 1e-12 * Math.max(1, scale) ** 4) fail('matrix is singular and cannot be inverted');
    const out = [
      a11 * b11 - a12 * b10 + a13 * b09, a02 * b10 - a01 * b11 - a03 * b09,
      a31 * b05 - a32 * b04 + a33 * b03, a22 * b04 - a21 * b05 - a23 * b03,
      a12 * b08 - a10 * b11 - a13 * b07, a00 * b11 - a02 * b08 + a03 * b07,
      a32 * b02 - a30 * b05 - a33 * b01, a20 * b05 - a22 * b02 + a23 * b01,
      a10 * b10 - a11 * b08 + a13 * b06, a01 * b08 - a00 * b10 - a03 * b06,
      a30 * b04 - a31 * b02 + a33 * b00, a21 * b02 - a20 * b04 - a23 * b00,
      a11 * b07 - a10 * b09 - a12 * b06, a00 * b09 - a01 * b07 + a02 * b06,
      a31 * b01 - a30 * b03 - a32 * b00, a20 * b03 - a21 * b01 + a22 * b00,
    ];
    return out.map(value => value / det);
  }
  const mat4Api = {
    identity: identityMatrix,
    multiply(a, b) { mat4(a, 'a'); mat4(b, 'b'); return multiplyMat4(a, b); },
    composeTRS,
    determinant(m) { return determinant(mat4(m, 'matrix')); },
    invert(m) { return invertMat4(mat4(m, 'matrix')); },
    transformPoint(m, point) {
      mat4(m, 'matrix');
      const p = vec3(point, 'point');
      const x = m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12];
      const y = m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13];
      const z = m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14];
      const w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
      if (w === 1) return [x, y, z];
      if (Math.abs(w) <= EPSILON) fail('point projects to infinity (w = 0)');
      return [x / w, y / w, z / w];
    },
    transformDirection(m, direction) {
      mat4(m, 'matrix');
      const d = vec3(direction, 'direction');
      return [
        m[0] * d[0] + m[4] * d[1] + m[8] * d[2],
        m[1] * d[0] + m[5] * d[1] + m[9] * d[2],
        m[2] * d[0] + m[6] * d[1] + m[10] * d[2],
      ];
    },
  };

  // --- Object hierarchy -----------------------------------------------------
  // Nodes are mutable only through setParent/updateTransform; ids are stable
  // and unique along every ancestor chain. Reparenting rejects cycles.
  function normalizeTransform(input) {
    if (input === undefined) input = {};
    object(input, 'transform');
    for (const key of Object.keys(input)) if (!['translation', 'rotation', 'scale'].includes(key)) fail('unknown transform field ' + key);
    let rotation = [0, 0, 0, 1];
    if (input.rotation !== undefined) {
      if (Array.isArray(input.rotation)) rotation = Object.freeze(quatApi.normalize(input.rotation));
      else { const e = euler(input.rotation); rotation = Object.freeze({ x: e.x, y: e.y, z: e.z, order: e.order }); }
    }
    return Object.freeze({
      translation: Object.freeze(input.translation === undefined ? [0, 0, 0] : vec3(input.translation, 'translation')),
      rotation,
      scale: Object.freeze(input.scale === undefined ? [1, 1, 1] : vec3(input.scale, 'scale')),
    });
  }
  function requireNode(value, name) {
    if (!value || typeof value !== 'object' || !NODES.has(value)) fail(name + ' must be an object created by Fx3D.createObject');
    return value;
  }
  function checkAncestorChain(start, node) {
    for (let current = start, depth = 0; current; current = current.parent, depth++) {
      if (depth >= MAX_HIERARCHY_DEPTH) fail('object hierarchy exceeds ' + MAX_HIERARCHY_DEPTH + ' levels');
      if (current === node) fail('parent cycle rejected for object ' + node.id);
      if (current.id === node.id) fail('duplicate id in ancestor chain: ' + node.id);
    }
  }
  function createObject(spec) {
    object(spec, 'object spec');
    for (const key of Object.keys(spec)) if (!['id', 'parent', 'transform'].includes(key)) fail('unknown object field ' + key);
    if (typeof spec.id !== 'string' || !ID_PATTERN.test(spec.id)) fail('invalid object id (expected a stable identifier like "flame-layer")');
    const parent = spec.parent === undefined || spec.parent === null ? null : requireNode(spec.parent, 'parent');
    const node = { id: spec.id, parent, transform: normalizeTransform(spec.transform) };
    if (parent) checkAncestorChain(parent, node);
    node.localMatrix = composeTRS(node.transform);
    NODES.add(node);
    return node;
  }
  function setParent(node, parent) {
    requireNode(node, 'object');
    const next = parent === undefined || parent === null ? null : requireNode(parent, 'parent');
    if (next) checkAncestorChain(next, node);
    node.parent = next;
    return node;
  }
  function updateTransform(node, transform) {
    requireNode(node, 'object');
    node.transform = normalizeTransform(transform);
    node.localMatrix = composeTRS(node.transform);
    return node;
  }
  function worldMatrix(node) {
    requireNode(node, 'object');
    const chain = [];
    for (let current = node, depth = 0; current; current = current.parent, depth++) {
      if (depth >= MAX_HIERARCHY_DEPTH) fail('object hierarchy exceeds ' + MAX_HIERARCHY_DEPTH + ' levels');
      chain.push(current);
    }
    let matrix = identityMatrix();
    for (let index = chain.length - 1; index >= 0; index--) matrix = multiplyMat4(matrix, chain[index].localMatrix);
    return matrix;
  }
  function worldPosition(node) {
    const matrix = worldMatrix(node);
    return [matrix[12], matrix[13], matrix[14]];
  }

  // --- Camera ---------------------------------------------------------------
  // Perspective fov is in degrees. Orthographic height is the full vertical
  // world extent (width = height * aspect). Viewport pixels use a top-left
  // origin with +y down.
  function createCamera(spec) {
    if (spec === undefined) spec = {};
    object(spec, 'camera spec');
    const allowed = ['type', 'fov', 'aspect', 'near', 'far', 'position', 'target', 'up', 'height', 'viewport'];
    for (const key of Object.keys(spec)) if (!allowed.includes(key)) fail('unknown camera field ' + key);
    const type = spec.type === undefined ? 'perspective' : spec.type;
    if (type !== 'perspective' && type !== 'orthographic') fail('camera type must be perspective or orthographic');
    const fov = spec.fov === undefined ? 60 : number(spec.fov, 'fov');
    if (!(fov > 0 && fov < 180)) fail('fov must be in (0, 180) degrees');
    const aspect = spec.aspect === undefined ? 1 : number(spec.aspect, 'aspect');
    if (!(aspect > 0)) fail('aspect must be > 0');
    const near = spec.near === undefined ? 0.1 : number(spec.near, 'near');
    if (!(near > 0)) fail('near must be > 0');
    const far = spec.far === undefined ? 1000 : number(spec.far, 'far');
    if (!(far > near)) fail('far must be greater than near');
    const height = spec.height === undefined ? 10 : number(spec.height, 'height');
    if (type === 'orthographic' && !(height > 0)) fail('orthographic height must be > 0');
    const position = vec3(spec.position === undefined ? [0, 0, 5] : spec.position, 'camera position');
    const target = vec3(spec.target === undefined ? [0, 0, 0] : spec.target, 'camera target');
    const up = vec3(spec.up === undefined ? [0, 1, 0] : spec.up, 'camera up');
    if (vlength(vsub(position, target)) <= EPSILON) fail('camera position and target must differ');
    const backward = vnormalize(vsub(position, target));
    if (vlength(vcross(up, backward)) <= EPSILON) fail('camera up vector is parallel to the view direction');
    const viewportSpec = spec.viewport === undefined ? { width: 1, height: 1 } : object(spec.viewport, 'viewport');
    for (const key of Object.keys(viewportSpec)) if (!['width', 'height'].includes(key)) fail('unknown viewport field ' + key);
    const viewport = Object.freeze({
      width: number(viewportSpec.width === undefined ? 1 : viewportSpec.width, 'viewport width'),
      height: number(viewportSpec.height === undefined ? 1 : viewportSpec.height, 'viewport height'),
    });
    if (!(viewport.width > 0) || !(viewport.height > 0)) fail('viewport width and height must be > 0');
    const camera = Object.freeze({
      type, fov, aspect, near, far, height,
      position: Object.freeze(position), target: Object.freeze(target), up: Object.freeze(up), viewport,
    });
    CAMERAS.add(camera);
    return camera;
  }
  function requireCamera(camera) {
    if (!camera || typeof camera !== 'object' || !CAMERAS.has(camera)) fail('camera must be created by Fx3D.createCamera');
    return camera;
  }
  function lookAt(eye, target, up) {
    const backward = vnormalize(vsub(eye, target));
    const right = vnormalize(vcross(up, backward));
    const upward = vcross(backward, right);
    const zeroSafe = value => value === 0 ? 0 : value;
    return [
      right[0], right[1], right[2], 0,
      upward[0], upward[1], upward[2], 0,
      backward[0], backward[1], backward[2], 0,
      zeroSafe(-vdot(right, eye)), zeroSafe(-vdot(upward, eye)), zeroSafe(-vdot(backward, eye)), 1,
    ];
  }
  function viewMatrix(camera) {
    const c = requireCamera(camera);
    return lookAt(c.position, c.target, c.up);
  }
  function projectionMatrix(camera) {
    const c = requireCamera(camera);
    if (c.type === 'perspective') {
      const f = 1 / Math.tan(c.fov * DEG_TO_RAD / 2), depth = c.near - c.far;
      return [f / c.aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (c.far + c.near) / depth, -1, 0, 0, (2 * c.far * c.near) / depth, 0];
    }
    const halfHeight = c.height / 2, halfWidth = halfHeight * c.aspect, depth = c.far - c.near;
    return [1 / halfWidth, 0, 0, 0, 0, 1 / halfHeight, 0, 0, 0, 0, -2 / depth, 0, 0, 0, -(c.far + c.near) / depth, 1];
  }
  function viewProjectionMatrix(camera) { return multiplyMat4(projectionMatrix(camera), viewMatrix(camera)); }
  function viewPoint(camera, point) {
    const c = requireCamera(camera), p = vec3(point, 'point');
    const view = viewMatrix(c);
    return [
      view[0] * p[0] + view[4] * p[1] + view[8] * p[2] + view[12],
      view[1] * p[0] + view[5] * p[1] + view[9] * p[2] + view[13],
      view[2] * p[0] + view[6] * p[1] + view[10] * p[2] + view[14],
    ];
  }
  // depth is the positive distance along the camera forward axis (-view z).
  function depthOf(camera, point) { return -viewPoint(camera, point)[2]; }
  // visible means the point is inside the view frustum: in front of the camera,
  // inside [near, far] depth (near/far inclusive) and inside NDC x/y [-1, 1].
  // Points closer than near are near-plane culled. For points behind the camera
  // x/y are still finite but not meaningful (the projective divide mirrors them).
  function projectPoint(camera, point) {
    const c = requireCamera(camera), v = viewPoint(c, point), p = projectionMatrix(c);
    const x = p[0] * v[0] + p[4] * v[1] + p[8] * v[2] + p[12];
    const y = p[1] * v[0] + p[5] * v[1] + p[9] * v[2] + p[13];
    const z = p[2] * v[0] + p[6] * v[1] + p[10] * v[2] + p[14];
    const w = p[3] * v[0] + p[7] * v[1] + p[11] * v[2] + p[15];
    const depth = -v[2];
    const ndcX = Math.abs(w) > EPSILON ? x / w : 0;
    const ndcY = Math.abs(w) > EPSILON ? y / w : 0;
    const ndcZ = Math.abs(w) > EPSILON ? z / w : 0;
    return {
      x: (ndcX * 0.5 + 0.5) * c.viewport.width,
      y: (0.5 - ndcY * 0.5) * c.viewport.height,
      depth,
      visible: w > 0 && depth >= c.near && depth <= c.far && ndcX >= -1 && ndcX <= 1 && ndcY >= -1 && ndcY <= 1 && ndcZ >= -1 && ndcZ <= 1,
    };
  }
  function unprojectNdc(inverse, x, y, z) {
    const out = [
      inverse[0] * x + inverse[4] * y + inverse[8] * z + inverse[12],
      inverse[1] * x + inverse[5] * y + inverse[9] * z + inverse[13],
      inverse[2] * x + inverse[6] * y + inverse[10] * z + inverse[14],
      inverse[3] * x + inverse[7] * y + inverse[11] * z + inverse[15],
    ];
    if (Math.abs(out[3]) <= EPSILON) fail('cannot unproject a point at infinity');
    return [out[0] / out[3], out[1] / out[3], out[2] / out[3]];
  }
  // unproject returns a world-space ray starting on the near plane.
  function unproject(camera, screen) {
    const c = requireCamera(camera);
    object(screen, 'screen point');
    const sx = number(screen.x, 'screen x'), sy = number(screen.y, 'screen y');
    const inverse = invertMat4(viewProjectionMatrix(c));
    const ndcX = (sx / c.viewport.width) * 2 - 1, ndcY = 1 - (sy / c.viewport.height) * 2;
    const origin = unprojectNdc(inverse, ndcX, ndcY, -1);
    const far = unprojectNdc(inverse, ndcX, ndcY, 1);
    return Object.freeze({ origin: Object.freeze(origin), direction: Object.freeze(vnormalize(vsub(far, origin))) });
  }

  // --- Depth sorting --------------------------------------------------------
  // Painter's order: farthest camera-space z first (most negative), ties keep
  // the input order. Uses each object's world-space origin.
  function sortByDepth(objects, camera) {
    requireCamera(camera);
    if (!Array.isArray(objects)) fail('objects must be an array');
    const entries = objects.map((node, index) => {
      requireNode(node, 'object');
      return { node, index, z: viewPoint(camera, worldPosition(node))[2] };
    });
    entries.sort((a, b) => a.z - b.z || a.index - b.index);
    return entries.map(entry => entry.node);
  }

  // --- Picking --------------------------------------------------------------
  function readRay(ray) {
    object(ray, 'ray');
    return { origin: vec3(ray.origin, 'ray origin'), direction: vnormalize(vec3(ray.direction, 'ray direction')) };
  }
  function createRay(origin, direction) {
    const ray = readRay({ origin, direction });
    return Object.freeze({ origin: Object.freeze(ray.origin), direction: Object.freeze(ray.direction) });
  }
  // Nearest intersection with t >= 0, or null. A ray starting inside the
  // sphere returns its exit point. Direction need not be unit length.
  function raySphere(ray, center, radius) {
    const r = readRay(ray), c = vec3(center, 'sphere center'), distance = number(radius, 'radius', 0);
    const oc = vsub(r.origin, c);
    const b = vdot(oc, r.direction), cc = vdot(oc, oc) - distance * distance;
    const discriminant = b * b - cc;
    if (discriminant < 0) return null;
    const root = Math.sqrt(discriminant);
    let t = -b - root;
    if (t < 0) t = -b + root;
    if (t < 0) return null;
    return { distance: t, point: vadd(r.origin, vscale(r.direction, t)) };
  }
  // Plane = {point, normal}. Returns null when parallel or behind the ray.
  function rayPlane(ray, plane) {
    const r = readRay(ray);
    object(plane, 'plane');
    for (const key of Object.keys(plane)) if (!['point', 'normal'].includes(key)) fail('unknown plane field ' + key);
    const point = vec3(plane.point, 'plane point'), normal = vnormalize(vec3(plane.normal, 'plane normal'));
    const denominator = vdot(r.direction, normal);
    if (Math.abs(denominator) <= EPSILON) return null;
    const t = vdot(vsub(point, r.origin), normal) / denominator;
    if (t < 0) return null;
    return { distance: t, point: vadd(r.origin, vscale(r.direction, t)) };
  }

  return {
    VERSION, EPSILON,
    vec3: Object.freeze(vec3Api),
    quat: Object.freeze(quatApi),
    mat4: Object.freeze(mat4Api),
    createObject, setParent, updateTransform, worldMatrix, worldPosition,
    createCamera, viewMatrix, projectionMatrix, viewProjectionMatrix, viewPoint, depthOf, projectPoint, unproject, sortByDepth,
    createRay, raySphere, rayPlane,
  };
});
