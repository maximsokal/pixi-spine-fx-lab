#!/usr/bin/env python3
"""Real-browser smoke for the #73 scene event slice.

Loads the actual UMD sources (scene-core, scene-timeline, scene-preview,
scene-events) into an offline Chromium page and checks that dispatch receipts,
loop epochs and preview frames agree with the Node test oracle.

This is a CPU/JS-module smoke: it proves the modules run in a real browser
engine without wall-clock dependencies. It does NOT render WebGL/GPU pixels.
"""
import json
import os
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
SOURCES = ('scene-core.js', 'scene-timeline.js', 'scene-preview.js', 'scene-events.js')


def html():
    scripts = []
    for name in SOURCES:
        source = (ROOT / 'assets' / 'template' / 'src' / name).read_text(encoding='utf-8')
        scripts.append(f'<script>\n{source}\n</script>')
    return '<!doctype html><meta charset="utf-8"><title>scene events smoke</title>' + ''.join(scripts)


JS = r"""
() => {
  const S = FxScene, T = FxSceneTimeline, P = FxScenePreview, E = FxSceneEvents;
  const timeline = () => {
    let t = T.createTimeline({ durationSeconds: 10, fps: 60 });
    t = T.addTrack(t, { id: 'ev', kind: 'event' });
    t = T.addTrack(t, { id: 'fx', kind: 'fx-instance' });
    t = T.addTrack(t, { id: 'bg', kind: 'background' });
    t = T.addClip(t, 'bg', { id: 'sky', start: 0, end: 10, assetRef: 'bg/sky.png' });
    t = T.addClip(t, 'fx', { id: 'fire', start: 2, end: 6, fxRef: 'preset:fire' });
    t = T.addClip(t, 'ev', { id: 'start', start: 0, end: 0, name: 'start' });
    t = T.addClip(t, 'ev', { id: 'hit', start: 2, end: 2, name: 'hit' });
    t = T.addClip(t, 'ev', { id: 'zap', start: 2, end: 2, name: 'zap' });
    t = T.addClip(t, 'ev', { id: 'boom', start: 5, end: 5, name: 'boom' });
    t = T.addClip(t, 'ev', { id: 'end', start: 10, end: 10, name: 'end' });
    return t;
  };
  const registry = () => {
    let r = E.createRegistry();
    r = E.registerEvent(r, { name: 'start', action: 'set_scene_state', stateRef: 'intro' });
    r = E.registerEvent(r, { name: 'hit', action: 'play_fx', fxPresetRef: 'preset:fire', emitterInstanceId: 'torch-a', seed: 7 });
    r = E.registerEvent(r, { name: 'zap', action: 'play_fx', fxPresetRef: 'preset:fire', emitterInstanceId: 'torch-b', seed: 9 });
    r = E.registerEvent(r, { name: 'boom', action: 'play_fx', fxPresetRef: 'preset:boom', emitterInstanceId: 'boom-a' });
    r = E.registerEvent(r, { name: 'end', action: 'stop_fx', fxPresetRef: 'preset:fire', emitterInstanceId: 'torch-a' });
    return r;
  };
  const summary = receipts => receipts.map(r => [r.sequence, r.eventName, r.status, r.triggerTime, r.epoch]);
  const run = step => {
    let d = E.createDispatcher({ timeline: timeline(), registry: registry(), sceneId: 'scene-1', sourceRevision: 'rev-7' });
    const receipts = [];
    for (let i = 1; i <= Math.ceil(10 / step); i++) {
      const out = E.dispatchTo(d, Math.min(10, i * step));
      d = out.state;
      receipts.push(...out.receipts);
    }
    return summary(receipts);
  };
  const runLoop = () => {
    let d = E.createDispatcher({ timeline: timeline(), registry: registry(), sceneId: 'scene-1', sourceRevision: 'rev-7', loop: true });
    const out = [];
    for (const t of [0, 10, 10.5, 15, 20]) {
      const step = E.dispatchTo(d, t);
      d = step.state;
      out.push(...step.receipts.map(r => [r.eventName, r.epoch]));
    }
    return out;
  };
  const context = (() => {
    let c = S.createContext({ viewport: { width: 64, height: 64 } });
    c = S.addLayer(c, { id: 'bg', kind: 'background', assetRef: 'bg/sky.png', space: 'world', transform: { x: 32, y: 32, scale: 1, rotation: 0 }, opacity: 1, visible: true, zOrder: 0, blend: 'normal' });
    c = S.addLayer(c, { id: 'fire', kind: 'fx-emitter-instance', fxPresetRef: 'preset:fire', assetRef: 'preset:fire', space: 'world', transform: { x: 40, y: 20, scale: 1, rotation: 0 }, opacity: 1, visible: true, zOrder: 1, blend: 'normal' });
    return c;
  })();
  const frameAt = time => P.composeFrame({ context, timeline: timeline(), tSeconds: time });
  const rasterAt = time => P.rasterFrame(frameAt(time), { width: 64, height: 64 });
  const hash = bytes => {
    let h = 0x811c9dc5;
    for (let i = 0; i < bytes.length; i++) { h ^= bytes[i]; h = Math.imul(h, 0x01000193) >>> 0; }
    return h.toString(16).padStart(8, '0');
  };
  const before = rasterAt(1.9), during = rasterAt(2.1), again = rasterAt(2.1);
  return {
    step60: run(1 / 60),
    step1: run(1),
    loop: runLoop(),
    previewEventsAt2: frameAt(2).events.map(e => e.name),
    rasterBefore: hash(before.data),
    rasterDuring: hash(during.data),
    rasterAgain: hash(again.data),
    changedPixels: P.changedPixels(before, during),
    nonTransparent: P.countNonTransparent(during)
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
        '60Hz and 1Hz receipts agree': result['step60'] == result['step1'],
        'five markers fired once': len(result['step60']) == 5,
        'marker order': [row[1] for row in result['step60']] == ['start', 'hit', 'zap', 'boom', 'end'],
        'loop epochs': result['loop'] == [
            ['start', 0], ['hit', 0], ['zap', 0], ['boom', 0], ['end', 0],
            ['start', 1], ['hit', 1], ['zap', 1], ['boom', 1], ['end', 1]],
        'preview events at t=2': result['previewEventsAt2'] == ['hit', 'zap'],
        'raster deterministic': result['rasterDuring'] == result['rasterAgain'],
        'raster changes across event time': result['changedPixels'] > 0,
        'raster has visible pixels': result['nonTransparent'] > 0
    }
    failed = [name for name, ok in checks.items() if not ok]
    evidence = {
        'browser': f"chromium headless ({'BROWSER_EXECUTABLE' if executable else 'playwright bundled'})",
        'mode': 'offline CPU/JS modules; no WebGL/GPU rendering',
        'receipts': result['step60'],
        'loop': result['loop'],
        'raster': {'before': result['rasterBefore'], 'during': result['rasterDuring'],
                   'changedPixels': result['changedPixels'], 'nonTransparent': result['nonTransparent']},
        'checks': checks
    }
    if failed:
        print('FAIL SCENE-EVENTS BROWSER SMOKE ' + json.dumps({'failed': failed, 'evidence': evidence}))
        return 1
    print('PASS SCENE-EVENTS BROWSER SMOKE ' + json.dumps(evidence))
    return 0


if __name__ == '__main__':
    sys.exit(main())
