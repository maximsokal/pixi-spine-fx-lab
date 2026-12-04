#!/usr/bin/env python3
"""Real-browser smoke for the #73 scene flow-board slice.

Loads the actual UMD scene-flow.js into an offline Chromium page and checks that
cycle rejection, guard order, BFS/DFS traversal, transition lifetime, cleanup and
serialization round-trip agree with the Node test oracle.

This is a CPU/JS-module smoke: it proves the module runs in a real browser engine
without wall-clock dependencies or network access. It does NOT render WebGL pixels.
"""
import json
import os
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
SOURCES = ('scene-flow.js',)


def html():
    scripts = []
    for name in SOURCES:
        source = (ROOT / 'assets' / 'template' / 'src' / name).read_text(encoding='utf-8')
        scripts.append(f'<script>\n{source}\n</script>')
    return '<!doctype html><meta charset="utf-8"><title>scene flow smoke</title>' + ''.join(scripts)


JS = r"""
() => {
  const F = FxSceneFlow;
  const scene = (id, extra = {}) => ({ id, resources: [], ...extra });
  const edge = (id, from, to, extra = {}) => ({ id, from, to, ...extra });
  let g = F.createGraph({ flowId: 'browser' });
  g = F.addScene(g, scene('a', { resources: ['fx:torch', 'tex:bg'] }));
  g = F.addScene(g, scene('b', { resources: ['fx:torch', 'tex:b'] }));
  g = F.addScene(g, scene('c'));
  g = F.addEdge(g, edge('ab', 'a', 'b', { guard: { kind: 'state-equals', params: { key: 'mode', value: 'go' } } }));
  g = F.addEdge(g, edge('bc', 'b', 'c'));
  let cycle = null;
  try { F.addEdge(g, edge('ca', 'c', 'a')); } catch (err) { cycle = { code: err.code, path: err.path }; }
  const step = F.stepTransition(g, { sceneId: 'a', state: { mode: 'go' } });
  const noStep = F.stepTransition(g, { sceneId: 'a', state: {} });
  const bfs = F.traverse(g, 'a').map(e => [e.sceneId, e.depth]);
  const dfs = F.traverse(g, 'a', { order: 'dfs' }).map(e => e.sceneId);
  const serialized = F.serializeGraph(g);
  const round = F.deserializeGraph(serialized);
  const removed = F.removeScene(round, 'b');
  return {
    cycle,
    step: { status: step.status, edgeId: step.edgeId, released: step.released,
            acquired: step.acquired, retained: step.retained },
    noStep: { status: noStep.status, trace: noStep.trace.map(t => [t.edgeId, t.reason]) },
    bfs, dfs,
    roundTrip: F.serializeGraph(round) === serialized,
    cleanup: removed.cleanup,
    scenesAfterRemove: removed.graph.scenes.map(s => s.id),
    edgesAfterRemove: removed.graph.edges.map(e => e.id)
  };
}
"""


def main():
    executable = os.environ.get('BROWSER_EXECUTABLE') or None
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True, executable_path=executable,
                                   args=['--no-sandbox'])
        page = browser.new_page(viewport={'width': 800, 'height': 600})
        errors, network = [], []
        page.on('pageerror', lambda exc: errors.append(str(exc)))
        page.on('console', lambda msg: errors.append(msg.text) if msg.type == 'error' else None)
        page.on('request', lambda req: network.append(req.url) if req.url.startswith(('http://', 'https://')) else None)
        try:
            page.set_content(html())
            result = page.evaluate(JS)
        finally:
            browser.close()

    checks = {
        'no page errors': errors == [],
        'offline: no http(s) requests': network == [],
        'cycle is typed with its path': result['cycle'] == {'code': 'cycle', 'path': ['c', 'a', 'b', 'c']},
        'guard transition selects the passing edge': result['step']['status'] == 'transitioned' and result['step']['edgeId'] == 'ab',
        'shared fx handle retained, textures swapped': (
            result['step']['released'] == ['tex:bg'] and
            result['step']['acquired'] == ['tex:b'] and
            result['step']['retained'] == ['fx:torch']),
        'missing key fails the guard': result['noStep'] == {
            'status': 'no-transition', 'trace': [['ab', 'missing-key']]},
        'BFS order and depth': result['bfs'] == [['a', 0], ['b', 1], ['c', 2]],
        'DFS order': result['dfs'] == ['a', 'b', 'c'],
        'serialization round-trips in the browser': result['roundTrip'] is True,
        'removal releases only unshared resources': result['cleanup'] == ['tex:b'],
        'removal cascades incident edges': result['scenesAfterRemove'] == ['a', 'c'] and result['edgesAfterRemove'] == []
    }
    failed = [name for name, ok in checks.items() if not ok]
    evidence = {
        'browser': f"chromium headless ({'BROWSER_EXECUTABLE' if executable else 'playwright bundled'})",
        'mode': 'offline CPU/JS UMD module; no WebGL/GPU rendering',
        'result': result,
        'checks': checks
    }
    if failed:
        print('FAIL SCENE-FLOW BROWSER SMOKE ' + json.dumps({'failed': failed, 'evidence': evidence}))
        return 1
    print('PASS SCENE-FLOW BROWSER SMOKE ' + json.dumps(evidence))
    return 0


if __name__ == '__main__':
    sys.exit(main())
