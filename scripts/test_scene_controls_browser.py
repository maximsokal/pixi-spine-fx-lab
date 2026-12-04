#!/usr/bin/env python3
"""Real-browser smoke for the #73 scene controls slice.

Loads the actual UMD sources (scene-core, scene-timeline, scene-controls) into an
offline Chromium page and checks history undo/redo, deterministic clipboard paste,
the pure shortcut map, a clip card and QA overlay state against the Node oracle.

This is a CPU/JS-module smoke: it proves the modules load and run in a real browser
engine without DOM listeners or wall-clock dependencies. It does NOT render WebGL/GPU
pixels and it does not exercise a GUI.
"""
import json
import os
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
SOURCES = ('scene-core.js', 'scene-timeline.js', 'scene-controls.js')


def html():
    scripts = []
    for name in SOURCES:
        source = (ROOT / 'assets' / 'template' / 'src' / name).read_text(encoding='utf-8')
        scripts.append(f'<script>\n{source}\n</script>')
    return '<!doctype html><meta charset="utf-8"><title>scene controls smoke</title>' + ''.join(scripts)


JS = r"""
() => {
  const S = FxScene, T = FxSceneTimeline, F = FxSceneControls;
  let context = S.createContext({ viewport: { width: 64, height: 64 } });
  let history = F.createHistory(context);
  const add = { kind: 'add-layer', layer: { id: 'fire', kind: 'fx-emitter-instance', assetRef: 'preset:fire', fxPresetRef: 'preset:fire' } };
  history = F.execute(history, add);
  const afterAdd = history.document.layers.length;
  history = F.undo(history);
  const afterUndo = history.document.layers.length;
  history = F.redo(history);
  const afterRedo = history.document.layers.length;
  const summary = F.historySummary(history);

  let timeline = T.createTimeline({ durationSeconds: 30, fps: 60 });
  timeline = T.addTrack(timeline, { id: 'fx', kind: 'fx-instance' });
  timeline = T.addClip(timeline, 'fx', { id: 'fire', start: 2, end: 4, fxRef: 'preset:fire' });
  const board = F.copyClips(timeline, ['fire']);
  const pasted = F.pasteClips(timeline, board, { offsetSeconds: 5 });
  const card = F.clipCard(pasted, 'fire-copy', { tContext: 8, provenance: 'smoke' });

  const shortcut = F.resolveShortcut({ key: 'z', ctrlKey: true });
  const editable = F.resolveShortcut({ key: 'z', ctrlKey: true, editable: true });
  let overlays = F.createOverlayState();
  overlays = F.setOverlay(overlays, 'onionSkin', true);
  return {
    afterAdd, afterUndo, afterRedo,
    summary: { canUndo: summary.canUndo, canRedo: summary.canRedo, undoLabel: summary.undoLabel },
    pastedIds: pasted.tracks[0].clips.map(clip => clip.id),
    card: { clipId: card.clipId, active: card.active, title: card.title, enabled: card.enabled, provenance: card.provenance },
    shortcut: shortcut === null ? null : shortcut.id,
    editable: editable === null ? null : editable.id,
    overlays: F.activeOverlays(overlays),
    exportOverlays: F.overlaysForMode(overlays, 'export'),
    frozen: Object.isFrozen(F.KEYMAP) && Object.isFrozen(history) && Object.isFrozen(card)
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
        'history add': result['afterAdd'] == 1,
        'history undo': result['afterUndo'] == 0,
        'history redo': result['afterRedo'] == 1,
        'history summary': result['summary'] == {'canUndo': True, 'canRedo': False, 'undoLabel': 'add layer fire'},
        'paste stable ID': result['pastedIds'] == ['fire', 'fire-copy'],
        'card active at playhead': result['card'] == {
            'clipId': 'fire-copy', 'active': True, 'title': 'preset:fire', 'enabled': True, 'provenance': 'smoke'},
        'shortcut resolves': result['shortcut'] == 'undo',
        'editable field ignored': result['editable'] is None,
        'overlay toggled': result['overlays'] == ['onionSkin'],
        'overlay never exported': result['exportOverlays'] == [],
        'module data frozen': result['frozen'] is True
    }
    failed = [name for name, ok in checks.items() if not ok]
    evidence = {
        'browser': f"chromium headless ({'BROWSER_EXECUTABLE' if executable else 'playwright bundled'})",
        'mode': 'offline CPU/JS modules; no WebGL/GPU rendering, no GUI',
        'result': result,
        'checks': checks
    }
    if failed:
        print('FAIL SCENE-CONTROLS BROWSER SMOKE ' + json.dumps({'failed': failed, 'evidence': evidence}))
        return 1
    print('PASS SCENE-CONTROLS BROWSER SMOKE ' + json.dumps(evidence))
    return 0


if __name__ == '__main__':
    sys.exit(main())
