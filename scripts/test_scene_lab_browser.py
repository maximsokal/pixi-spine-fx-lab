#!/usr/bin/env python3
"""Real-browser smoke for the #73 Scene Lab GUI integration.

Builds the standalone offline editor (scripts/build_scene_lab.py), loads it into
Chromium with no network, and drives the actual DOM: mount, clip edit, undo/redo,
scrub, event dispatch, flow transition and a PNG sequence download. The PNG
archive is inspected in Python and its manifest digest is compared with the
document digest shown by the editor.
"""
import io
import json
import os
import sys
import zipfile
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
from build_scene_lab import build  # noqa: E402


def main():
    executable = os.environ.get('BROWSER_EXECUTABLE') or None
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True, executable_path=executable,
                                   args=['--no-sandbox'])
        page = browser.new_page(viewport={'width': 1280, 'height': 900}, accept_downloads=True)
        errors, network = [], []
        page.on('pageerror', lambda exc: errors.append(str(exc)))
        page.on('console', lambda msg: errors.append(msg.text) if msg.type == 'error' else None)
        page.on('request', lambda req: network.append(req.url) if req.url.startswith(('http://', 'https://')) else None)
        try:
            page.set_content(build(ROOT), wait_until='load')
            page.wait_for_function('window.sceneLabHandle && window.sceneLabHandle.document')
            mount = page.evaluate("""() => ({
                status: document.getElementById('status').textContent,
                digest: document.getElementById('digestLabel').textContent,
                clips: document.querySelectorAll('[data-clip-id]').length,
                events: document.querySelectorAll('[data-kind="event"]').length,
                tracks: document.querySelectorAll('[data-track-id]').length,
                alpha: (() => {
                    const canvas = document.getElementById('preview');
                    const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
                    let n = 0;
                    for (let i = 3; i < data.length; i += 4) if (data[i]) n++;
                    return n;
                })()
            })""")

            page.click('[data-clip-id="fire"]')
            page.fill('#inspector-start', '2')
            page.click('#inspector-apply')
            edited = page.evaluate("""() => ({
                start: window.sceneLabHandle.document.timeline.tracks
                    .flatMap(track => track.clips).find(clip => clip.id === 'fire').start,
                status: document.getElementById('status').textContent
            })""")
            page.click('#undo')
            undone = page.evaluate("""() => window.sceneLabHandle.document.timeline.tracks
                .flatMap(track => track.clips).find(clip => clip.id === 'fire').start""")
            page.click('#redo')
            redone = page.evaluate("""() => window.sceneLabHandle.document.timeline.tracks
                .flatMap(track => track.clips).find(clip => clip.id === 'fire').start""")
            page.click('#undo')

            page.evaluate("""() => {
                const scrub = document.getElementById('scrub');
                scrub.value = '120';
                scrub.dispatchEvent(new Event('input'));
            }""")
            time_label = page.text_content('#timeLabel')

            page.click('#dispatch')
            receipts = page.text_content('#receipts')

            page.fill('#flowState', '{"mode":"battle"}')
            page.select_option('#flowTrigger', 'interaction')
            page.click('#transition')
            flow = page.evaluate("""() => ({
                result: document.getElementById('flowResult').textContent,
                scene: document.getElementById('flowScene').textContent
            })""")

            page.fill('#exportWidth', '64')
            page.fill('#exportHeight', '48')
            page.fill('#exportFrames', '2')
            with page.expect_download() as info:
                page.click('#exportPng')
            download = info.value
            archive = Path(download.path()).read_bytes()
            digest_label = page.text_content('#digestLabel')
        finally:
            browser.close()

    with zipfile.ZipFile(io.BytesIO(archive)) as z:
        manifest = json.loads(z.read('sequence.json'))
        frames = sorted(name for name in z.namelist() if name.startswith('frames/'))
        first = z.read(frames[0]) if frames else b''

    checks = {
        'no page errors': errors == [],
        'offline: no http(s) requests': network == [],
        'mount ready': mount['status'] == 'Ready',
        'digest shown': mount['digest'].startswith('digest '),
        'timeline rendered': mount['clips'] == 8 and mount['events'] == 4 and mount['tracks'] == 4,
        'preview painted': mount['alpha'] > 0,
        'clip edit applied': edited['start'] == 2 and edited['status'].startswith('Applied'),
        'undo restores clip': undone == 0,
        'redo reapplies clip': redone == 2,
        'scrub moves time label': time_label == '2.000 / 10.000 s',
        'event dispatch executes': '#0 hit' in receipts and 'executed' in receipts,
        'flow transition follows edge': flow['result'].startswith('transitioned · intro → battle'),
        'flow scene updated': flow['scene'] == 'current scene: battle',
        'PNG sequence downloaded': download.suggested_filename == 'scene-lab-png.zip',
        'PNG manifest count': manifest.get('count') == 2,
        'PNG frames present': len(frames) == 2 and first.startswith(b'\x89PNG\r\n\x1a\n'),
        'PNG manifest matches editor digest': manifest.get('digest') in digest_label,
    }
    failed = [name for name, ok in checks.items() if not ok]
    evidence = {
        'browser': f"chromium headless ({'BROWSER_EXECUTABLE' if executable else 'playwright bundled'})",
        'mode': 'offline standalone HTML; real DOM, 2D canvas QA raster, no network',
        'mount': mount,
        'edited': edited,
        'undo_redo': [undone, redone],
        'time_label': time_label,
        'receipts': receipts,
        'flow': flow,
        'download': {'name': download.suggested_filename, 'bytes': len(archive),
                     'manifest': {k: manifest.get(k) for k in ('count', 'digest', 'labId')}},
        'checks': checks,
    }
    if failed:
        print('FAIL SCENE-LAB BROWSER SMOKE ' + json.dumps({'failed': failed, 'evidence': evidence}))
        return 1
    print('PASS SCENE-LAB BROWSER SMOKE ' + json.dumps(evidence))
    return 0


if __name__ == '__main__':
    sys.exit(main())
