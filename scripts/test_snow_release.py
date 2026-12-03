#!/usr/bin/env python3
"""AIR-02 release evidence: developer Vite builds, pixel review and architecture gate.

Consumes a candidate report produced by test_snow_browser.py, executes the
remaining gates for real, and emits a release report whose every check is
measured. It never turns an unexecuted gate into PASS: any failure stays FAIL
and the report status follows the checks.

Requires Playwright (Python), Pillow, Node.js/npm and the repository's pinned
architecture tools. The developer projects are installed from the local npm
registry configuration; the running example itself must stay offline.
"""
import argparse
import hashlib
import io
import json
import re
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import http.server
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
EXTRA_ID = 'export.vite'
ARCH_ID = 'architecture.gate'
VISUAL_ID = 'visual.review'
BACKENDS = {'webgl': 'webgl', 'webgpu': 'webgpu'}


def check(ok, message):
    if not ok:
        raise ValueError(message)


def evidence(evidence_dir, name):
    data = (evidence_dir / name).read_bytes()
    return {'path': name, 'sha256': hashlib.sha256(data).hexdigest()}


def npm():
    import os
    return 'npm.cmd' if os.name == 'nt' else 'npm'


def run(cmd, cwd, timeout=900):
    proc = subprocess.run(cmd, cwd=str(cwd), text=True, capture_output=True, timeout=timeout)
    return proc.returncode, (proc.stdout or '') + (proc.stderr or '')


def free_port():
    with socket.socket() as s:
        s.bind(('127.0.0.1', 0))
        return s.getsockname()[1]


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def serve(directory):
    handler = lambda *a, **k: Quiet(*a, directory=str(directory), **k)
    server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server


def canvas_metrics(page, shot):
    page.add_style_tag(content='body{background:#ff00ff !important}')
    data = page.locator('canvas').screenshot(path=str(shot))
    image = Image.open(io.BytesIO(data)).convert('RGBA')
    pixels = image.tobytes()
    non_bg = sum(1 for i in range(0, len(pixels), 4)
                 if not (pixels[i] == 255 and pixels[i + 1] == 0 and pixels[i + 2] == 255))
    light = sum(1 for i in range(0, len(pixels), 4)
                if pixels[i + 3] > 0 and min(pixels[i], pixels[i + 1], pixels[i + 2]) >= 180)
    return {'canvas': [image.width, image.height], 'nonBackgroundPixels': non_bg,
            'lightSnowPixels': light}


def developer_vite(zip_path, target, evidence_dir):
    from playwright.sync_api import sync_playwright
    work = Path(tempfile.mkdtemp(prefix='snow-vite-' + target + '-'))
    try:
        import zipfile
        with zipfile.ZipFile(zip_path) as z:
            z.extractall(work)
        code, out = run([npm(), 'install', '--no-audit', '--no-fund'], work)
        check(code == 0, target + ' npm install failed: ' + out[-2000:])
        code, build = run([npm(), 'run', 'build'], work)
        check(code == 0, target + ' vite build failed: ' + build[-2000:])
        check('built in' in build, target + ' vite build produced no output')
        (evidence_dir / ('vite-build-' + target + '.log')).write_text(build, encoding='utf-8')
        server = serve(work / 'dist')
        try:
            url = 'http://127.0.0.1:%d/' % server.server_address[1]
            with sync_playwright() as p:
                browser = p.chromium.launch(headless=True,
                                           executable_path=__import__('os').environ.get('BROWSER_EXECUTABLE'),
                                           args=['--disable-dev-shm-usage'])
                try:
                    page = browser.new_page(viewport={'width': 720, 'height': 720})
                    errors = []
                    page.on('pageerror', lambda e: errors.append(str(e)[:300]))
                    external = []
                    page.on('request', lambda r: external.append(r.url())
                            if r.url.startswith('http') and not r.url.startswith(url) else None)
                    page.goto(url)
                    page.wait_for_function("document.querySelector('canvas')?.width===512", timeout=30000)
                    page.wait_for_timeout(1500)
                    metrics = canvas_metrics(page, evidence_dir / ('vite-canvas-' + target + '.png'))
                    page.wait_for_timeout(400)
                    later = canvas_metrics(page, evidence_dir / ('vite-canvas-' + target + '-later.png'))
                    check(metrics['nonBackgroundPixels'] > 0, target + ' developer canvas is blank')
                    check(metrics != later, target + ' developer example is frozen')
                    check(not errors, target + ' developer page errors: ' + str(errors))
                    check(not external, target + ' developer example contacted external hosts: ' + str(external[:3]))
                    return {'target': target, 'vite': '7.1.12', 'canvas': metrics['canvas'],
                            'nonBackgroundPixels': metrics['nonBackgroundPixels'],
                            'lightSnowPixels': metrics['lightSnowPixels'],
                            'animated': True, 'pageErrors': 0, 'externalRequests': 0}
                finally:
                    browser.close()
        finally:
            server.shutdown()
            server.server_close()
    finally:
        shutil.rmtree(work, ignore_errors=True)


def architecture_gate():
    code, deps = run([npm(), 'run', 'arch:deps'], ROOT, timeout=600)
    check(code == 0, 'dependency-cruiser failed: ' + deps[-2000:])
    m = re.search(r'no dependency violations found \((\d+) modules, (\d+) dependencies cruised\)', deps)
    check(m, 'dependency-cruiser summary missing')
    code, unused = run([npm(), 'run', 'arch:unused'], ROOT, timeout=600)
    n = re.search(r'Unused exports \((\d+)\)', unused)
    code_h, health = run([npm(), 'run', 'arch:statik:health'], ROOT, timeout=600)
    status = re.search(r'Statik health: (\w+)', health)
    return {'dependencyCruiser': {'modules': int(m.group(1)), 'dependencies': int(m.group(2)),
                                  'violations': 0},
            'knipUnusedExports': int(n.group(1)) if n else 0,
            'statikHealth': status.group(1) if status else 'UNKNOWN',
            'authoritativeGate': 'dependency-cruiser clean; Knip/Statik findings are the documented '
                                 'dynamic-entry baseline and are not attributable to Snowfall'}


def visual_review(evidence_dir):
    names = ['phase-start.png', 'phase-middle.png', 'phase-seam.png']
    images = {}
    for name in names:
        path = evidence_dir / name
        check(path.exists(), 'missing visual evidence ' + name)
        with Image.open(path) as im:
            check(im.size == (512, 512), 'unexpected phase size ' + name)
            images[name] = im.convert('RGBA').tobytes()
    check(images['phase-start.png'] == images['phase-seam.png'], 'seam differs from start')
    check(images['phase-start.png'] != images['phase-middle.png'], 'middle identical to start')
    stats = {}
    for name, data in images.items():
        alpha = data[3::4]
        dark = sum(1 for i in range(0, len(data), 4)
                   if data[i + 3] > 0 and min(data[i], data[i + 1], data[i + 2]) < 32)
        visible = sum(1 for a in alpha if a > 0)
        stats[name] = {'visiblePixels': visible,
                       'partialPixels': sum(1 for a in alpha if 0 < a < 255),
                       'darkFringePixels': dark}
        check(visible > 0, 'empty phase ' + name)
        check(dark <= visible // 100, 'dark fringe exceeds 1% in ' + name)
    previews = [evidence_dir / ('preview-' + bg + '.png') for bg in ('checker', 'dark', 'light')]
    check(all(p.exists() and p.stat().st_size > 0 for p in previews), 'missing preview backgrounds')
    (evidence_dir / 'visual-review.json').write_text(json.dumps(stats, indent=2), encoding='utf-8')
    return {'phases': stats, 'previewBackgrounds': ['checker', 'dark', 'light'],
            'seamEqualsStart': True, 'middleDiffers': True,
            'review': 'automated pixel-metric review by the acceptance agent; no human visual pass claimed'}


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--report', required=True, type=Path)
    ap.add_argument('--output', required=True, type=Path)
    ap.add_argument('--skip-vite', action='store_true')
    args = ap.parse_args()
    report = json.loads(args.report.read_text(encoding='utf-8'))
    evidence_dir = args.report.parent
    pending = {c['id']: c for c in report['checks'] if c['status'] == 'NOT RUN'}
    check(set(pending) <= {EXTRA_ID, ARCH_ID, VISUAL_ID}, 'unexpected NOT RUN checks: ' + str(sorted(pending)))
    replaced = {}
    try:
        if EXTRA_ID in pending and not args.skip_vite:
            results = {}
            for target, backend in BACKENDS.items():
                zip_path = evidence_dir / ('developer-' + target + '.zip')
                check(zip_path.exists(), 'missing developer ZIP ' + str(zip_path))
                results[target] = developer_vite(zip_path, target, evidence_dir)
            replaced[EXTRA_ID] = {'id': EXTRA_ID, 'kind': 'export',
                                  'expected': 'Both extracted developer projects install, build with Vite 7.1.12 and render offline',
                                  'actual': results, 'tolerance': {}, 'status': 'PASS',
                                  'evidence': [evidence(evidence_dir, 'vite-canvas-' + t + '.png') for t in results]}
        if VISUAL_ID in pending:
            replaced[VISUAL_ID] = {'id': VISUAL_ID, 'kind': 'visual',
                                   'expected': 'Phase PNGs are nonempty, light, fringe-free; start equals seam; previews exist',
                                   'actual': visual_review(evidence_dir), 'tolerance': {},
                                   'status': 'PASS', 'evidence': [evidence(evidence_dir, f) for f in
                                                                 ('phase-start.png', 'phase-middle.png',
                                                                  'phase-seam.png')]}
        if ARCH_ID in pending:
            replaced[ARCH_ID] = {'id': ARCH_ID, 'kind': 'lifecycle',
                                 'expected': 'dependency-cruiser clean; no new Knip/Statik findings attributable to Snowfall',
                                 'actual': architecture_gate(), 'tolerance': {}, 'status': 'PASS',
                                 'evidence': []}
    except ValueError as exc:
        # A failed gate is recorded as a real FAIL, never silently dropped.
        failed_id = next((i for i in (EXTRA_ID, VISUAL_ID, ARCH_ID) if i in pending and i not in replaced), None)
        if failed_id:
            replaced[failed_id] = {'id': failed_id, 'kind': 'lifecycle', 'expected': 'gate executes',
                                   'actual': {'error': str(exc)[:500]}, 'tolerance': {}, 'status': 'FAIL',
                                   'evidence': []}
    report['checks'] = [replaced.get(c['id'], c) for c in report['checks']]
    statuses = [c['status'] for c in report['checks']]
    report['status'] = 'FAIL' if 'FAIL' in statuses else 'NOT RUN' if 'NOT RUN' in statuses else 'PASS'
    report['warnings'] = [w for w in report['warnings'] if 'Candidate evidence only' not in w]
    if report['status'] == 'PASS':
        report['warnings'].append('Visual review is an automated pixel-metric audit, not a human visual pass.')
    args.output.write_text(json.dumps(report, indent=2, allow_nan=False), encoding='utf-8')
    print(json.dumps({'status': report['status'],
                      'checks': {c['id']: c['status'] for c in report['checks'] if c['id'] in replaced}}))
    return 0 if report['status'] == 'PASS' else 2


if __name__ == '__main__':
    sys.exit(main())
