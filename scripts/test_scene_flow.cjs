'use strict';
const A = require('node:assert/strict'), { test } = require('node:test');
const F = require('../assets/template/src/scene-flow.js');

const scene = (id, extra = {}) => ({ id, resources: [], ...extra });
const edge = (id, from, to, extra = {}) => ({ id, from, to, ...extra });
const snapshot = graph => JSON.stringify(graph);
function throwsCode(fn, code, pattern) {
  A.throws(fn, err => {
    A.equal(err.code, code, `error code ${err.code} != ${code}: ${err.message}`);
    if (pattern) A.match(err.message, pattern);
    return true;
  });
}
function demo() {
  let g = F.createGraph({ flowId: 'demo' });
  g = F.addScene(g, scene('a'));
  g = F.addScene(g, scene('b'));
  g = F.addScene(g, scene('c'));
  g = F.addEdge(g, edge('ab', 'a', 'b'));
  g = F.addEdge(g, edge('bc', 'b', 'c'));
  return g;
}

test('createGraph/addScene/addEdge build a frozen, typed, deterministic scene registry', () => {
  const g = F.createGraph();
  A.equal(g.schemaVersion, 1);
  A.equal(g.revision, 0);
  A.match(g.flowId, /^flow-[0-9a-f]{8}$/);
  A.deepEqual(g.scenes, []);
  A.deepEqual(g.edges, []);
  A.equal(g.provenance.generator, 'FxSceneFlow');
  A.equal(g.provenance.format, 'scene-flow-graph');
  A.ok(Object.isFrozen(g) && Object.isFrozen(g.scenes) && Object.isFrozen(g.edges) && Object.isFrozen(g.provenance));
  A.equal(F.createGraph().flowId, g.flowId, 'same input produces the same flow ID');
  A.equal(F.createGraph({ flowId: 'boss-flow' }).flowId, 'boss-flow');

  let built = F.createGraph({ flowId: 'demo' });
  built = F.addScene(built, { id: 'b', label: 'Boss room', contextRef: 'ctx-b', resources: ['tex:b'], layout: { x: 10, y: -20 } });
  built = F.addScene(built, scene('a'));
  built = F.addEdge(built, edge('ab', 'a', 'b'));
  A.equal(built.revision, 3);
  A.deepEqual(built.scenes.map(s => s.id), ['a', 'b'], 'scenes stay sorted by stable ID');
  const b = F.getScene(built, 'b');
  A.equal(b.label, 'Boss room');
  A.equal(b.contextRef, 'ctx-b');
  A.deepEqual(b.resources, ['tex:b']);
  A.deepEqual(b.layout, { x: 10, y: -20 });
  A.ok(Object.isFrozen(b) && Object.isFrozen(b.resources) && Object.isFrozen(b.layout));
  const ab = F.getEdge(built, 'ab');
  A.deepEqual(ab, {
    id: 'ab', from: 'a', to: 'b', kind: 'scene-transition', trigger: 'auto',
    guard: { kind: 'always' }, priority: 0, resources: []
  });
  A.ok(Object.isFrozen(ab) && Object.isFrozen(ab.guard) && Object.isFrozen(ab.resources));
  A.deepEqual(F.outgoingEdges(built, 'a').map(e => e.id), ['ab']);
  A.deepEqual(F.outgoingEdges(built, 'b'), []);
  A.equal(F.serializeGraph(built), F.serializeGraph(F.deserializeGraph(F.serializeGraph(built))));
});

test('addScene/addEdge reject duplicates, invalid fields and budgets without partial mutation', () => {
  let g = demo();
  const before = snapshot(g);
  throwsCode(() => F.addScene(g, scene('a')), 'duplicate', /duplicate scene ID a/);
  throwsCode(() => F.addScene(g, { id: 'bad id' }), 'invalid', /invalid scene ID/);
  throwsCode(() => F.addScene(g, { id: 'x', extra: 1 }), 'unexpected-field', /unexpected field/);
  throwsCode(() => F.addScene(g, { id: 'x', resources: ['r', 'r'] }), 'invalid', /duplicate resource/);
  throwsCode(() => F.addScene(g, { id: 'x', layout: { x: 0 } }), 'unexpected-field');
  throwsCode(() => F.addScene(g, { id: 'x', layout: { x: Infinity, y: 0 } }), 'invalid', /invalid layout x/);
  throwsCode(() => F.addEdge(g, edge('ab', 'a', 'b')), 'duplicate', /duplicate edge ID ab/);
  throwsCode(() => F.addEdge(g, edge('x', 'a', 'b', { kind: 'teleport' })), 'invalid', /invalid edge kind/);
  throwsCode(() => F.addEdge(g, edge('x', 'a', 'b', { trigger: 'magic' })), 'invalid', /invalid edge trigger/);
  throwsCode(() => F.addEdge(g, edge('x', 'a', 'b', { priority: -1 })), 'invalid', /invalid edge priority/);
  throwsCode(() => F.addEdge(g, edge('x', 'a', 'b', { guard: { kind: 'run_js' } })), 'invalid', /invalid guard kind/);
  throwsCode(() => F.addEdge(g, edge('x', 'a', 'b', { guard: { kind: 'state-equals', params: { key: 'mode' } } })), 'unexpected-field');
  A.equal(snapshot(g), before, 'every rejected operation leaves the graph untouched');

  let full = F.createGraph();
  for (let i = 0; i < F.LIMITS.scenes; i++) full = F.addScene(full, scene('s' + i));
  throwsCode(() => F.addScene(full, scene('overflow')), 'budget', /scene budget/);
  let dense = full;
  for (let i = 0; i < F.LIMITS.edges; i++) dense = F.addEdge(dense, edge('e' + i, 's0', 's1'));
  throwsCode(() => F.addEdge(dense, edge('overflow', 's0', 's1')), 'budget', /edge budget/);
});

test('dangling edges are rejected on add, update and deserialize', () => {
  const g = demo();
  const before = snapshot(g);
  throwsCode(() => F.addEdge(g, edge('x', 'ghost', 'b')), 'dangling-edge', /references unknown scene ghost/);
  throwsCode(() => F.addEdge(g, edge('x', 'a', 'ghost')), 'dangling-edge', /references unknown scene ghost/);
  throwsCode(() => F.updateEdge(g, 'ab', { to: 'ghost' }), 'dangling-edge', /references unknown scene ghost/);
  A.equal(snapshot(g), before, 'a dangling update never partially applies');

  const raw = JSON.parse(F.serializeGraph(g));
  raw.edges[0].to = 'missing';
  throwsCode(() => F.deserializeGraph(JSON.stringify(raw)), 'dangling-edge', /references unknown scene missing/);
});

test('cycle insertion is rejected with a typed error carrying the cycle path', () => {
  const g = demo();
  const before = snapshot(g);

  throwsCode(() => F.addEdge(g, edge('aa', 'a', 'a')), 'cycle', /cycle detected: a -> a/);
  try { F.addEdge(g, edge('aa', 'a', 'a')); } catch (err) { A.deepEqual(err.path, ['a', 'a']); }

  throwsCode(() => F.addEdge(g, edge('ba', 'b', 'a')), 'cycle', /cycle detected: b -> a -> b/);
  try { F.addEdge(g, edge('ba', 'b', 'a')); } catch (err) { A.deepEqual(err.path, ['b', 'a', 'b']); }

  throwsCode(() => F.addEdge(g, edge('ca', 'c', 'a')), 'cycle', /cycle detected: c -> a -> b -> c/);
  try { F.addEdge(g, edge('ca', 'c', 'a')); } catch (err) { A.deepEqual(err.path, ['c', 'a', 'b', 'c']); }

  throwsCode(() => F.updateEdge(g, 'bc', { to: 'a' }), 'cycle', /cycle detected: b -> a -> b/);
  A.equal(snapshot(g), before, 'cycle rejection never mutates the graph');

  let overlay = demo();
  overlay = F.addEdge(overlay, edge('ac-overlay', 'a', 'c', { kind: 'ui-overlay', trigger: 'interaction' }));
  A.equal(overlay.edges.length, 3);
  throwsCode(() => F.addEdge(overlay, edge('ca-nav', 'c', 'a', { kind: 'ui-navigation' })), 'cycle', /cycle detected: c -> a -> c/);
});

test('guard evaluation follows priority then ID order and short-circuits', () => {
  let g = F.createGraph();
  for (const id of ['a', 'b', 'c', 'd']) g = F.addScene(g, scene(id));
  g = F.addEdge(g, edge('z1', 'a', 'b', { priority: 5, guard: { kind: 'state-equals', params: { key: 'mode', value: 'x' } } }));
  g = F.addEdge(g, edge('a2', 'a', 'c', { priority: 1, guard: { kind: 'state-equals', params: { key: 'mode', value: 'y' } } }));
  g = F.addEdge(g, edge('m3', 'a', 'd', { priority: 1 }));
  g = F.addEdge(g, edge('i4', 'a', 'b', { trigger: 'interaction' }));

  A.deepEqual(F.outgoingEdges(g, 'a').map(e => e.id), ['i4', 'a2', 'm3', 'z1'], 'priority, then ID; trigger is not part of the base order');
  A.deepEqual(F.outgoingEdges(g, 'a', 'auto').map(e => e.id), ['a2', 'm3', 'z1']);

  let out = F.stepTransition(g, { sceneId: 'a', state: { mode: 'y' } });
  A.equal(out.status, 'transitioned');
  A.equal(out.edgeId, 'a2');
  A.equal(out.nextSceneId, 'c');
  A.deepEqual(out.trace.map(t => [t.edgeId, t.passed]), [['a2', true]], 'short-circuits at the first passing guard');

  out = F.stepTransition(g, { sceneId: 'a', state: { mode: 'nope' } });
  A.equal(out.edgeId, 'm3', 'always is evaluated after the higher-priority failing guard');
  A.deepEqual(out.trace.map(t => [t.edgeId, t.passed, t.reason]), [['a2', false, 'value-mismatch'], ['m3', true, 'always']]);
  A.equal(out.nextSceneId, 'd');

  out = F.stepTransition(g, { sceneId: 'a', state: { mode: 'x' }, trigger: 'interaction' });
  A.equal(out.edgeId, 'i4', 'trigger filters candidate edges');
  A.deepEqual(out.trace.map(t => t.edgeId), ['i4']);

  let strict = F.createGraph();
  for (const id of ['a', 'b']) strict = F.addScene(strict, scene(id));
  strict = F.addEdge(strict, edge('s1', 'a', 'b', { guard: { kind: 'state-equals', params: { key: 'mode', value: 'x' } } }));
  strict = F.addEdge(strict, edge('s2', 'a', 'b', { priority: 1, guard: { kind: 'state-truthy', params: { key: 'alive' } } }));
  out = F.stepTransition(strict, { sceneId: 'a', state: {} });
  A.equal(out.status, 'no-transition');
  A.equal(out.edgeId, null);
  A.equal(out.nextSceneId, null);
  A.deepEqual(out.trace.map(t => [t.edgeId, t.reason]), [['s1', 'missing-key'], ['s2', 'missing-key']], 'a no-transition receipt reports every evaluated guard');
  A.deepEqual([out.released, out.acquired, out.retained], [[], [], []], 'no transition touches no resources');
});

test('guard kinds are typed and evaluate purely against scene context state', () => {
  const state = { mode: 'boss', hp: 3, alive: true, empty: 0 };
  A.deepEqual(F.evaluateGuard(undefined, state), { passed: true, reason: 'always' });
  A.deepEqual(F.evaluateGuard({ kind: 'state-equals', params: { key: 'mode', value: 'boss' } }, state), { passed: true, reason: 'matched' });
  A.deepEqual(F.evaluateGuard({ kind: 'state-not-equals', params: { key: 'mode', value: 'intro' } }, state), { passed: true, reason: 'matched' });
  A.deepEqual(F.evaluateGuard({ kind: 'state-in', params: { key: 'mode', values: ['intro', 'boss'] } }, state), { passed: true, reason: 'matched' });
  A.deepEqual(F.evaluateGuard({ kind: 'state-truthy', params: { key: 'alive' } }, state), { passed: true, reason: 'matched' });
  A.deepEqual(F.evaluateGuard({ kind: 'state-falsy', params: { key: 'empty' } }, state), { passed: true, reason: 'matched' });
  A.deepEqual(F.evaluateGuard({ kind: 'state-gte', params: { key: 'hp', value: 3 } }, state), { passed: true, reason: 'matched' });
  A.deepEqual(F.evaluateGuard({ kind: 'state-lte', params: { key: 'hp', value: 2 } }, state), { passed: false, reason: 'value-mismatch' });
  A.deepEqual(F.evaluateGuard({ kind: 'state-equals', params: { key: 'missing', value: 0 } }, state), { passed: false, reason: 'missing-key' });
  A.deepEqual(F.evaluateGuard({ kind: 'state-not-equals', params: { key: 'missing', value: 0 } }, state), { passed: false, reason: 'missing-key' }, 'a missing key never satisfies not-equals');
  A.deepEqual(F.evaluateGuard({ kind: 'state-truthy', params: { key: 'empty' } }, state), { passed: false, reason: 'value-mismatch' });

  A.throws(() => F.evaluateGuard({ kind: 'state-equals', params: { key: 'k', value: {} } }, state), /invalid guard value/);
  A.throws(() => F.evaluateGuard({ kind: 'state-equals', params: { key: 'k', value: [] } }, state), /invalid guard value/);
  A.throws(() => F.evaluateGuard({ kind: 'state-in', params: { key: 'k', values: [] } }, state), /invalid guard values/);
  A.throws(() => F.evaluateGuard({ kind: 'state-in', params: { key: 'k', values: [1, 1] } }, state), /duplicate guard value/);
  A.throws(() => F.evaluateGuard({ kind: 'state-gte', params: { key: 'k', value: '1' } }, state), /invalid guard value/);
  A.throws(() => F.evaluateGuard({ kind: 'always', params: { key: 'k' } }, state), /unexpected fields/);
  A.throws(() => F.evaluateGuard({ kind: 'always' }, { 'bad key': 1 }), /invalid state key/);
  A.throws(() => F.evaluateGuard({ kind: 'always' }, { k: {} }), /invalid state value/);
  A.throws(() => F.evaluateGuard({ kind: 'always' }, null), /invalid state/);
});

test('BFS and DFS traversal are deterministic and documented', () => {
  let g = F.createGraph();
  for (const id of ['a', 'b', 'c', 'd', 'e']) g = F.addScene(g, scene(id));
  g = F.addEdge(g, edge('ab', 'a', 'b'));
  g = F.addEdge(g, edge('ac', 'a', 'c', { priority: 2 }));
  g = F.addEdge(g, edge('bd', 'b', 'd'));
  g = F.addEdge(g, edge('cd', 'c', 'd'));
  g = F.addEdge(g, edge('de', 'd', 'e'));

  const bfs = F.traverse(g, 'a');
  A.deepEqual(bfs.map(e => e.sceneId), ['a', 'b', 'c', 'd', 'e']);
  A.deepEqual(bfs.map(e => e.depth), [0, 1, 1, 2, 3]);
  A.deepEqual(bfs.map(e => e.viaEdgeId), [null, 'ab', 'ac', 'bd', 'de']);
  const dfs = F.traverse(g, 'a', { order: 'dfs' });
  A.deepEqual(dfs.map(e => e.sceneId), ['a', 'b', 'd', 'e', 'c']);
  A.deepEqual(dfs.map(e => e.depth), [0, 1, 2, 3, 1], 'depth is first-discovery depth in both orders');
  A.deepEqual(F.traverse(g, 'a'), bfs, 'repeated traversal is byte-identical');
  A.deepEqual(F.traverse(g, 'a', { order: 'dfs' }), dfs);
  A.ok(Object.isFrozen(bfs) && bfs.every(Object.isFrozen));

  // Lower priority wins adjacency ties regardless of insertion order.
  let tie = F.createGraph();
  tie = F.addScene(tie, scene('a'));
  tie = F.addScene(tie, scene('b'));
  tie = F.addScene(tie, scene('c'));
  tie = F.addEdge(tie, edge('zz', 'a', 'c', { priority: 9 }));
  tie = F.addEdge(tie, edge('aa', 'a', 'b', { priority: 9 }));
  A.deepEqual(F.traverse(tie, 'a').map(e => e.sceneId), ['a', 'b', 'c'], 'equal priority falls back to edge ID');
  A.deepEqual(F.traverse(g, 'e').map(e => e.sceneId), ['e'], 'a sink is a one-entry traversal');
  throwsCode(() => F.traverse(g, 'ghost'), 'unknown-scene', /unknown scene ID ghost/);
  throwsCode(() => F.traverse(g, 'a', { order: 'zigzag' }), 'invalid', /invalid traversal order/);
  throwsCode(() => F.traverse(g, 'a', { extra: 1 }), 'unexpected-field');
});

test('removing a scene cascades edges and releases only unreferenced resources', () => {
  let g = F.createGraph();
  g = F.addScene(g, scene('a', { resources: ['tex:a', 'tex:shared', 'fx:torch'] }));
  g = F.addScene(g, scene('b', { resources: ['tex:b', 'tex:shared'] }));
  g = F.addScene(g, scene('c', { resources: ['tex:c'] }));
  g = F.addEdge(g, edge('ab', 'a', 'b', { resources: ['fx:wipe'] }));
  g = F.addEdge(g, edge('bc', 'b', 'c'));
  const before = snapshot(g);

  let receipt = F.removeEdge(g, 'ab');
  A.deepEqual(receipt.cleanup, ['fx:wipe'], 'an edge-owned resource is released with its edge');
  A.deepEqual(receipt.graph.edges.map(e => e.id), ['bc']);
  A.equal(receipt.graph.revision, g.revision + 1);
  A.ok(Object.isFrozen(receipt) && Object.isFrozen(receipt.cleanup) && Object.isFrozen(receipt.graph));
  A.equal(snapshot(g), before, 'the input graph is untouched');
  g = receipt.graph;

  receipt = F.removeScene(g, 'b');
  A.deepEqual(receipt.cleanup, ['tex:b'], 'a shared resource survives while another scene holds it');
  A.deepEqual(receipt.graph.scenes.map(s => s.id), ['a', 'c']);
  A.deepEqual(receipt.graph.edges, [], 'incident edges are cascaded away, never left dangling');
  g = receipt.graph;

  receipt = F.removeScene(g, 'a');
  A.deepEqual(receipt.cleanup, ['fx:torch', 'tex:a', 'tex:shared'], 'all remaining references are released, sorted');
  A.deepEqual(receipt.graph.scenes.map(s => s.id), ['c']);
  throwsCode(() => F.removeScene(g, 'ghost'), 'unknown-scene');
  throwsCode(() => F.removeEdge(g, 'ghost'), 'unknown-edge');
});

test('transition execution reports old/new texture lifetime without duplicate FX invocation', () => {
  let g = F.createGraph();
  g = F.addScene(g, scene('a', { resources: ['tex:bg', 'fx:torch', 'tex:a'] }));
  g = F.addScene(g, scene('b', { resources: ['tex:bg', 'fx:torch', 'tex:b'] }));
  g = F.addEdge(g, edge('ab', 'a', 'b'));

  const out = F.stepTransition(g, { sceneId: 'a' });
  A.equal(out.status, 'transitioned');
  A.deepEqual(out.released, ['tex:a']);
  A.deepEqual(out.acquired, ['tex:b']);
  A.deepEqual(out.retained, ['fx:torch', 'tex:bg'], 'shared FX/texture handles are never re-acquired');
  A.ok(Object.isFrozen(out) && Object.isFrozen(out.trace) && Object.isFrozen(out.released) && Object.isFrozen(out.state));
  A.deepEqual(F.stepTransition(g, { sceneId: 'a' }), out, 'identical input replays an identical receipt');

  // Reconnecting the same edge must not duplicate FX invocation or leak a handle.
  const removed = F.removeEdge(g, 'ab');
  const reconnected = F.addEdge(removed.graph, edge('ab', 'a', 'b'));
  A.deepEqual(F.stepTransition(reconnected, { sceneId: 'a' }), out);
  A.deepEqual(removed.cleanup, []);

  const dead = F.stepTransition(g, { sceneId: 'b' });
  A.equal(dead.status, 'no-transition');
  A.deepEqual([dead.released, dead.acquired, dead.retained], [[], [], []]);
  throwsCode(() => F.stepTransition(g, { sceneId: 'ghost' }), 'unknown-scene');
  throwsCode(() => F.stepTransition(g, { sceneId: 'a', trigger: 'magic' }), 'invalid', /invalid trigger/);
  throwsCode(() => F.stepTransition(g, { sceneId: 'a', extra: 1 }), 'unexpected-field');
});

test('graph serialization is canonical, versioned and round-trips exactly', () => {
  const build = () => {
    let g = F.createGraph({ flowId: 'demo', provenance: { source: 'editor', label: 'boss board' } });
    g = F.addScene(g, scene('b', { label: 'Boss', contextRef: 'ctx-b', resources: ['tex:b'], layout: { x: 2, y: 3 } }));
    g = F.addScene(g, scene('a', { resources: ['tex:a', 'fx:torch'] }));
    g = F.addEdge(g, edge('ab', 'a', 'b', {
      guard: { kind: 'state-gte', params: { key: 'hp', value: 2 } }, priority: 3, resources: ['fx:wipe']
    }));
    g = F.addEdge(g, edge('ab-overlay', 'a', 'b', { kind: 'ui-overlay', trigger: 'interaction', guard: { kind: 'state-in', params: { key: 'mode', values: ['boss', 1, true, null] } } }));
    return g;
  };
  const a = build(), b = build();
  const sa = F.serializeGraph(a);
  A.equal(sa, F.serializeGraph(b), 'same authored input is byte-identical');
  A.equal(sa, F.serializeGraph(a), 'serialization is stable across calls');
  const parsed = JSON.parse(sa);
  A.equal(parsed.schemaVersion, 1);
  A.deepEqual(Object.keys(parsed), [...Object.keys(parsed)].sort());
  A.deepEqual(parsed.scenes.map(s => s.id), ['a', 'b']);
  A.deepEqual(parsed.edges.map(e => e.id), ['ab', 'ab-overlay']);
  A.deepEqual(parsed.edges[0].guard, { kind: 'state-gte', params: { key: 'hp', value: 2 } });
  A.deepEqual(parsed.edges[1].guard.params.values, ['boss', 1, true, null]);
  const round = F.deserializeGraph(sa);
  A.deepEqual(round, a);
  A.equal(F.serializeGraph(round), sa);
  A.ok(Object.isFrozen(round) && round.scenes.every(Object.isFrozen) && round.edges.every(Object.isFrozen));

  A.throws(() => F.deserializeGraph('{'), /invalid JSON/);
  A.throws(() => F.deserializeGraph({}), /JSON text required/);
  A.throws(() => F.deserializeGraph(JSON.stringify({ ...parsed, schemaVersion: 2 })), /unsupported schema version/);
  A.throws(() => F.deserializeGraph(JSON.stringify({ ...parsed, extra: 1 })), /unexpected field/);
  const missing = JSON.parse(sa);
  delete missing.provenance;
  throwsCode(() => F.deserializeGraph(JSON.stringify(missing)), 'invalid', /missing provenance/);
  const dupScene = JSON.parse(sa);
  dupScene.scenes.push({ ...dupScene.scenes[0] });
  throwsCode(() => F.deserializeGraph(JSON.stringify(dupScene)), 'duplicate', /duplicate scene ID a/);
  const dupEdge = JSON.parse(sa);
  dupEdge.edges.push({ ...dupEdge.edges[0] });
  throwsCode(() => F.deserializeGraph(JSON.stringify(dupEdge)), 'duplicate', /duplicate edge ID ab/);
  const badGuard = JSON.parse(sa);
  badGuard.edges[0].guard = { kind: 'eval_js', params: { code: 'alert(1)' } };
  throwsCode(() => F.deserializeGraph(JSON.stringify(badGuard)), 'invalid', /invalid guard kind/);
  const cyclic = JSON.parse(sa);
  cyclic.edges.push({ id: 'back', from: 'b', to: 'a', kind: 'scene-transition', trigger: 'auto', guard: { kind: 'always' }, priority: 0, resources: [] });
  throwsCode(() => F.deserializeGraph(JSON.stringify(cyclic)), 'cycle', /cycle detected: a -> b -> a/);
});

test('failed operations never mutate the input graph and every result is deeply frozen', () => {
  const g = demo();
  const before = snapshot(g);
  const attempts = [
    () => F.addScene(g, scene('a')),
    () => F.addEdge(g, edge('ca', 'c', 'a')),
    () => F.addEdge(g, edge('x', 'ghost', 'a')),
    () => F.updateScene(g, 'ghost', { label: 'x' }),
    () => F.updateScene(g, 'a', { id: 'renamed' }),
    () => F.updateEdge(g, 'ab', { from: 'ghost' }),
    () => F.updateEdge(g, 'ab', { priority: 'high' }),
    () => F.removeScene(g, 'ghost'),
    () => F.removeEdge(g, 'ghost')
  ];
  for (const attempt of attempts) A.throws(attempt);
  A.equal(snapshot(g), before, 'no failed attempt partially mutates the graph');

  const next = F.addEdge(g, edge('ac', 'a', 'c', { guard: { kind: 'state-in', params: { key: 'mode', values: ['x'] } } }));
  A.equal(g.revision, 5, 'the original value keeps its revision');
  A.equal(next.revision, 6);
  A.ok(Object.isFrozen(next) && Object.isFrozen(next.scenes) && Object.isFrozen(next.edges));
  const ac = F.getEdge(next, 'ac');
  A.ok(Object.isFrozen(ac) && Object.isFrozen(ac.guard) && Object.isFrozen(ac.guard.params) && Object.isFrozen(ac.guard.params.values));
  A.equal(snapshot(g), before);

  const cleared = F.updateEdge(next, 'ac', { guard: null, resources: null, priority: null });
  A.deepEqual(F.getEdge(cleared, 'ac').guard, { kind: 'always' }, 'null clears a guard back to always');
  A.equal(F.getEdge(cleared, 'ac').priority, 0);
  A.deepEqual(F.getEdge(cleared, 'ac').resources, []);
  const clearedScene = F.updateScene(cleared, 'b', { label: null, layout: null, resources: null });
  A.equal('label' in F.getScene(clearedScene, 'b'), false);
  A.deepEqual(F.getScene(clearedScene, 'b').resources, []);
});
