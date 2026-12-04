// FX-MATH-CELLULAR-01 - a DOM-free, dependency-free deterministic cellular
// automaton and raster propagation primitive for artist-controlled FX research.
// Bounded grids, seeded initial states, Moore/von Neumann neighborhoods,
// wrap/clamp/dead boundaries, threshold fronts and an explicit step budget.
(function (root, create) {
  const api = Object.freeze(create());
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.FxCA = api;
})(globalThis, function () {
  'use strict';
  const VERSION = 1, MAX_DIMENSION = 1024, MAX_CELLS = MAX_DIMENSION * MAX_DIMENSION, MAX_STEPS = 3600;
  const NEIGHBORHOODS = Object.freeze({ VON_NEUMANN: 4, MOORE: 8 });
  const BOUNDARIES = Object.freeze(['wrap', 'clamp', 'dead']);
  const SYMMETRIES = Object.freeze(['none', 'mirror-x', 'mirror-y', 'quad']);
  const VON_NEUMANN = Object.freeze([Object.freeze([-1, 0]), Object.freeze([1, 0]), Object.freeze([0, -1]), Object.freeze([0, 1])]);
  const MOORE = Object.freeze([...VON_NEUMANN, Object.freeze([-1, -1]), Object.freeze([-1, 1]), Object.freeze([1, -1]), Object.freeze([1, 1])]);
  const RULES = Object.freeze({
    life: Object.freeze({ type: 'count', birth: Object.freeze([3]), survive: Object.freeze([2, 3]) }),
    seeds: Object.freeze({ type: 'count', birth: Object.freeze([2]), survive: Object.freeze([]) }),
    parity: Object.freeze({ type: 'parity' }),
    majority: Object.freeze({ type: 'majority' })
  });

  function fail(message, Type = RangeError) { throw new Type('CA invalid ' + message); }
  function object(value, label) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) fail(label + ' must be an object', TypeError);
    return value;
  }
  function keys(value, required, optional, label) {
    object(value, label);
    const allowed = required.concat(optional);
    for (const name of Object.keys(value)) if (!allowed.includes(name)) fail(label + ' has unknown property ' + name);
    for (const name of required) if (!Object.hasOwn(value, name)) fail(label + ' is missing ' + name);
    return value;
  }
  function integer(value, min, max, label) {
    if (!Number.isInteger(value) || value < min || value > max) fail(label + ' must be an integer in [' + min + ', ' + max + ']');
    return value;
  }
  function number(value, min, max, label) {
    if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) fail(label + ' must be a finite number in [' + min + ', ' + max + ']');
    return value;
  }
  function choice(value, allowed, label) {
    if (!allowed.includes(value)) fail(label + ' must be one of ' + allowed.join(', '));
    return value;
  }
  function topology(neighborhood, boundary) {
    if (neighborhood !== 4 && neighborhood !== 8) fail('neighborhood must be 4 (von Neumann) or 8 (Moore)');
    choice(boundary, BOUNDARIES, 'boundary');
  }
  function offsets(neighborhood) { return neighborhood === 4 ? VON_NEUMANN : MOORE; }
  function dimensions(width, height) {
    integer(width, 1, MAX_DIMENSION, 'width');
    integer(height, 1, MAX_DIMENSION, 'height');
    const size = width * height;
    if (!Number.isSafeInteger(size) || size > MAX_CELLS) fail('grid area exceeds ' + MAX_CELLS + ' cells');
    return size;
  }
  function map(x, y, width, height, boundary) {
    if (boundary === 'wrap') return (((y % height) + height) % height) * width + (((x % width) + width) % width);
    if (boundary === 'clamp') return Math.max(0, Math.min(height - 1, y)) * width + Math.max(0, Math.min(width - 1, x));
    if (x < 0 || x >= width || y < 0 || y >= height) return -1;
    return y * width + x;
  }
  function hash(seed, index) {
    let value = (seed ^ Math.imul(index + 1, 0x9e3779b1)) | 0;
    value = Math.imul(value ^ (value >>> 16), 0x7feb352d);
    value = Math.imul(value ^ (value >>> 15), 0x846ca68b);
    return ((value ^ (value >>> 16)) >>> 0) / 4294967296;
  }

  function state(input) {
    keys(input, ['width', 'height', 'cells'], [], 'state');
    const width = integer(input.width, 1, MAX_DIMENSION, 'width'), height = integer(input.height, 1, MAX_DIMENSION, 'height'), size = dimensions(width, height);
    if (!(input.cells instanceof Uint8Array) || input.cells.length !== size) fail('cells must be a Uint8Array with width*height entries', TypeError);
    const cells = new Uint8Array(input.cells);
    for (let i = 0; i < size; i++) if (cells[i] > 1) fail('cells must contain only 0 or 1');
    return Object.freeze({ width, height, cells });
  }
  function createGrid(input) {
    keys(input, ['width', 'height'], ['fill'], 'grid');
    const width = integer(input.width, 1, MAX_DIMENSION, 'width'), height = integer(input.height, 1, MAX_DIMENSION, 'height'), size = dimensions(width, height);
    const fill = Object.hasOwn(input, 'fill') ? integer(input.fill, 0, 1, 'fill') : 0;
    return Object.freeze({ width, height, cells: new Uint8Array(size).fill(fill) });
  }
  function seed(input) {
    keys(input, ['width', 'height', 'seed'], ['density', 'scale', 'symmetry'], 'seed');
    const width = integer(input.width, 1, MAX_DIMENSION, 'width'), height = integer(input.height, 1, MAX_DIMENSION, 'height'), size = dimensions(width, height);
    const seedValue = integer(input.seed, -2147483648, 2147483647, 'seed');
    const density = Object.hasOwn(input, 'density') ? number(input.density, 0, 1, 'density') : 0.5;
    const scale = Object.hasOwn(input, 'scale') ? integer(input.scale, 1, MAX_DIMENSION, 'scale') : 1;
    const symmetry = Object.hasOwn(input, 'symmetry') ? choice(input.symmetry, SYMMETRIES, 'symmetry') : 'none';
    const columns = Math.ceil(width / scale), rows = Math.ceil(height / scale), coarse = new Uint8Array(columns * rows);
    for (let i = 0; i < coarse.length; i++) coarse[i] = hash(seedValue, i) < density ? 1 : 0;
    const cells = new Uint8Array(size);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) cells[y * width + x] = coarse[Math.floor(y / scale) * columns + Math.floor(x / scale)];
    if (symmetry === 'mirror-x' || symmetry === 'quad') for (let y = 0; y < height; y++) for (let x = 0; x < width >> 1; x++) cells[y * width + width - 1 - x] = cells[y * width + x];
    if (symmetry === 'mirror-y' || symmetry === 'quad') for (let y = 0; y < height >> 1; y++) for (let x = 0; x < width; x++) cells[(height - 1 - y) * width + x] = cells[y * width + x];
    return Object.freeze({ width, height, cells });
  }
  function neighborCount(input, options) {
    const grid = state(input);
    keys(options, ['x', 'y', 'neighborhood', 'boundary'], [], 'neighbor options');
    const x = integer(options.x, 0, grid.width - 1, 'x'), y = integer(options.y, 0, grid.height - 1, 'y');
    topology(options.neighborhood, options.boundary);
    let count = 0;
    for (const [dx, dy] of offsets(options.neighborhood)) {
      const index = map(x + dx, y + dy, grid.width, grid.height, options.boundary);
      if (index >= 0 && grid.cells[index]) count++;
    }
    return count;
  }
  function normalizeRule(input) {
    if (typeof input === 'string') { if (!Object.hasOwn(RULES, input)) fail('unknown rule ' + input); return RULES[input]; }
    object(input, 'rule');
    if (input.type === 'count') {
      keys(input, ['type', 'birth', 'survive'], [], 'count rule');
      const list = (value, label) => {
        if (!Array.isArray(value)) fail(label + ' must be an array of neighbor counts', TypeError);
        const seen = new Set(), out = [];
        for (const entry of value) {
          if (!Number.isInteger(entry) || entry < 0 || entry > 8) fail(label + ' entries must be integers in [0, 8]');
          if (seen.has(entry)) fail(label + ' entries must be unique');
          seen.add(entry); out.push(entry);
        }
        return Object.freeze(out.sort((a, b) => a - b));
      };
      return Object.freeze({ type: 'count', birth: list(input.birth, 'birth'), survive: list(input.survive, 'survive') });
    }
    if (input.type === 'parity') { keys(input, ['type'], [], 'parity rule'); return RULES.parity; }
    if (input.type === 'majority') { keys(input, ['type'], [], 'majority rule'); return RULES.majority; }
    fail('rule type must be count, parity or majority');
  }
  function step(input, options) {
    const grid = state(input);
    keys(options, ['rule', 'neighborhood', 'boundary'], [], 'step options');
    const rule = normalizeRule(options.rule);
    topology(options.neighborhood, options.boundary);
    if (rule.type === 'count') for (const count of rule.birth.concat(rule.survive)) if (count > options.neighborhood) fail('rule count ' + count + ' exceeds neighborhood ' + options.neighborhood);
    const width = grid.width, height = grid.height, cells = grid.cells, next = new Uint8Array(cells.length);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      let count = 0;
      for (const [dx, dy] of offsets(options.neighborhood)) {
        const index = map(x + dx, y + dy, width, height, options.boundary);
        if (index >= 0 && cells[index]) count++;
      }
      const index = y * width + x, alive = cells[index] === 1;
      next[index] = rule.type === 'parity' ? (count & 1) : rule.type === 'majority' ? (count * 2 > options.neighborhood ? 1 : 0) : (alive ? rule.survive.includes(count) : rule.birth.includes(count)) ? 1 : 0;
    }
    return Object.freeze({ width, height, cells: next });
  }
  function run(input, options) {
    let grid = state(input);
    keys(options, ['rule', 'neighborhood', 'boundary', 'steps'], [], 'run options');
    const steps = integer(options.steps, 0, MAX_STEPS, 'steps');
    for (let i = 0; i < steps; i++) grid = step(grid, { rule: options.rule, neighborhood: options.neighborhood, boundary: options.boundary });
    return grid;
  }
  function toMask(input) {
    const grid = state(input), out = new Uint8Array(grid.cells.length);
    for (let i = 0; i < out.length; i++) out[i] = grid.cells[i] ? 255 : 0;
    return out;
  }
  function propagate(input) {
    keys(input, ['width', 'height', 'values', 'seeds', 'threshold'], ['neighborhood', 'boundary', 'maxSteps'], 'propagation');
    const width = integer(input.width, 1, MAX_DIMENSION, 'width'), height = integer(input.height, 1, MAX_DIMENSION, 'height'), size = dimensions(width, height);
    if (!(input.values instanceof Uint8Array) || input.values.length !== size) fail('values must be a Uint8Array with width*height entries', TypeError);
    const values = input.values, threshold = integer(input.threshold, 0, 255, 'threshold');
    const neighborhood = Object.hasOwn(input, 'neighborhood') ? input.neighborhood : 4;
    const boundary = Object.hasOwn(input, 'boundary') ? input.boundary : 'dead';
    topology(neighborhood, boundary);
    const maxSteps = Object.hasOwn(input, 'maxSteps') ? integer(input.maxSteps, 0, MAX_STEPS, 'maxSteps') : 64;
    if (!Array.isArray(input.seeds) || input.seeds.length === 0) fail('seeds must be a non-empty array of cell indices', TypeError);
    const arrivals = new Int32Array(size).fill(-1), queue = new Uint32Array(size), seen = new Set();
    let head = 0, tail = 0;
    for (const index of input.seeds) {
      if (!Number.isInteger(index) || index < 0 || index >= size) fail('seed index must be an integer in [0, ' + (size - 1) + ']');
      if (seen.has(index)) fail('seed indices must be unique');
      if (values[index] < threshold) fail('seed ' + index + ' is below threshold');
      seen.add(index); arrivals[index] = 0; queue[tail++] = index;
    }
    while (head < tail) {
      const index = queue[head++], next = arrivals[index] + 1;
      if (next > maxSteps) continue;
      const x = index % width, y = (index - x) / width;
      for (const [dx, dy] of offsets(neighborhood)) {
        const target = map(x + dx, y + dy, width, height, boundary);
        if (target < 0 || arrivals[target] >= 0 || values[target] < threshold) continue;
        arrivals[target] = next; queue[tail++] = target;
      }
    }
    const check = (value, label) => integer(value, 0, maxSteps, label);
    const raster = (value, frontier) => {
      const stepIndex = check(value, 'sample step'), out = new Uint8Array(size);
      for (let i = 0; i < size; i++) if (frontier ? arrivals[i] === stepIndex : arrivals[i] >= 0 && arrivals[i] <= stepIndex) out[i] = 255;
      return out;
    };
    return Object.freeze({
      width, height, threshold, maxSteps, neighborhood, boundary,
      arrivalAt(x, y) {
        const xx = integer(x, 0, width - 1, 'x'), yy = integer(y, 0, height - 1, 'y');
        return arrivals[yy * width + xx];
      },
      maskAt(value) { return raster(value, false); },
      frontierAt(value) { return raster(value, true); }
    });
  }

  return Object.freeze({
    VERSION, MAX_DIMENSION, MAX_CELLS, MAX_STEPS, NEIGHBORHOODS, BOUNDARIES, SYMMETRIES, RULES,
    state, createGrid, seed, neighborCount, normalizeRule, step, run, toMask, propagate
  });
});
