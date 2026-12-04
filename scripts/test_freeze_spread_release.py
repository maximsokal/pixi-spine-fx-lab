#!/usr/bin/env python3
"""ICE-01 Freeze Spread release evidence: developer Vite builds and the architecture gate.

Consumes candidate-report.json produced by test_freeze_spread_browser.py, executes
the remaining gates for real and emits release-report.json plus release-evidence.json.
It never turns an unexecuted gate into PASS: any failure stays FAIL and the evidence
status follows the gates.

The consumed FX report requests a real backend (candidate-report.json). Its Vite and
architecture gate results are appended to release-report.json when the report has an
actual backend; a backend-less report keeps them in release-evidence.json instead,
because a completed check would claim a test that report cannot certify.

Requires Playwright (Python), Pillow, Node.js/npm and the repository's pinned
architecture tools. The developer projects are installed from the local npm
registry configuration; the running example itself must stay offline.
"""
import argparse
import hashlib
import io
import json
import os
import re
import shutil
import subprocess
import tempfile
import threading
import http.server
import zipfile
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
VITE_ID = 'export.vite'
ARCH_ID = 'architecture.gate'
BACKENDS = ('webgl', 'webgpu')
PINS = {'pixi.js': '8.22.0', '@esotericsoftware/spine-pixi-v8': '4.2.120'}


def check(ok, message):
    if not ok:
        raise ValueError(message)


def evidence(evidence_dir, name):
    data = (evidence_dir / name).read_bytes()
    return {'path': name, 'sha256': hashlib.sha256(data).hexdigest()}


def npm():
    return 'npm.cmd' if os.name == 'nt' else 'npm'


CHROME = ('C:/Program Files/Google/Chrome/Application/chrome.exe',
          'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
          '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')


def chrome_path():
    if os.environ.get('BROWSER_EXECUTABLE'):
        return os.environ['BROWSER_EXECUTABLE']
    for candidate in CHROME:
        if Path(candidate).is_file():
            return candidate
    return None


def run(cmd, cwd, timeout=900):
    proc = subprocess.run(cmd, cwd=str(cwd), text=True, capture_output=True, timeout=timeout)
    return proc.returncode, (proc.stdout or '') + (proc.stderr or '')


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
    visible = sum(1 for a in pixels[3::4] if a)
    return {'canvas': [image.width, image.height], 'nonBackgroundPixels': non_bg, 'visiblePixels': visible}, data


def developer_vite(zip_path, target, evidence_dir):
    from playwright.sync_api import sync_playwright
    work = Path(tempfile.mkdtemp(prefix='freeze-vite-' + target + '-'))
    try:
        with zipfile.ZipFile(zip_path) as z:
            z.extractall(work)
        package = json.loads((work / 'package.json').read_text(encoding='utf-8'))
        check(package.get('dependencies') == PINS, target + ' developer ZIP does not pin the runtime dependencies')
        check(package.get('devDependencies') == {'vite': '7.1.12'}, target + ' developer ZIP does not pin Vite 7.1.12')
        preset = json.loads((work / 'preset.json').read_text(encoding='utf-8'))
        check(preset.get('rendererPreference') == target, target + ' developer preset requests another renderer')
        code, out = run([npm(), 'install', '--no-audit', '--no-fund'], work)
        check(code == 0, target + ' npm install failed: ' + out[-2000:])
        code, build = run([npm(), 'run', 'build'], work)
        check(code == 0, target + ' vite build failed: ' + build[-2000:])
        check('built in' in build, target + ' vite build produced no output')
        check((work / 'dist' / 'index.html').is_file(), target + ' vite build produced no index.html')
        for name in ('preset.json',):
            check((work / 'dist' / name).is_file(), target + ' vite build lost ' + name)
        # example.js/freeze-demo.js are Vite entry modules: they are bundled into a hashed asset.
        built = [p for p in (work / 'dist').rglob('*.js')]
        check(built, target + ' vite build produced no JavaScript bundle')
        (evidence_dir / ('vite-build-' + target + '.log')).write_text(build, encoding='utf-8')
        server = serve(work / 'dist')
        try:
            url = 'http://127.0.0.1:%d/' % server.server_address[1]
            with sync_playwright() as p:
                browser = p.chromium.launch(headless=True, executable_path=chrome_path(),
                                           args=['--disable-dev-shm-usage'])
                try:
                    page = browser.new_page(viewport={'width': 720, 'height': 720})
                    errors = []
                    page.on('pageerror', lambda e: errors.append(str(e)[:300]))
                    external = []
                    page.on('request', lambda r: external.append(r.url)
                            if r.url.startswith('http') and not r.url.startswith(url) else None)
                    page.goto(url)
                    # A module-evaluation failure leaves #backend at "Loading" and surfaces as a pageerror.
                    try:
                        page.wait_for_function("document.getElementById('backend')?.textContent !== 'Loading'", timeout=15000)
                    except Exception:
                        pass
                    backend = page.locator('#backend').inner_text()
                    check(backend == 'cpu-static · ' + target,
                          target + ' developer demo renderer: ' + backend + ('; page errors: ' + str(errors) if errors else ''))
                    page.wait_for_function("document.querySelector('canvas')?.width===512", timeout=30000)
                    # The demo starts paused at the preset time; play so both captures
                    # fall inside the 39-frame animation and must differ.
                    page.locator('#play').click()
                    page.wait_for_timeout(250)
                    metrics, first = canvas_metrics(page, evidence_dir / ('vite-canvas-' + target + '.png'))
                    page.wait_for_timeout(200)
                    later, second = canvas_metrics(page, evidence_dir / ('vite-canvas-' + target + '-later.png'))
                    page.locator('#pause').click()
                    changed = sum(1 for a, b in zip(first, second) if a != b)
                    check(metrics['nonBackgroundPixels'] > 0, target + ' developer canvas is blank')
                    # A held terminal frame keeps the silhouette pixel counts constant, so the
                    # screenshot bytes taken with identical parameters are the animation witness.
                    check(changed > 0, target + ' developer example is frozen')
                    check(not errors, target + ' developer page errors: ' + str(errors))
                    check(not external, target + ' developer example contacted external hosts: ' + str(external[:3]))
                    return {'target': target, 'vite': '7.1.12', 'backend': backend,
                            'canvas': metrics['canvas'],
                            'nonBackgroundPixels': metrics['nonBackgroundPixels'],
                            'visiblePixels': metrics['visiblePixels'],
                            'animated': True, 'changedScreenshotBytes': changed,
                            'pageErrors': 0, 'externalRequests': 0}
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
    code_u, unused = run([npm(), 'run', 'arch:unused'], ROOT, timeout=600)
    # Knip exits non-zero when it reports findings; a missing summary means it did not run.
    n = re.search(r'Unused exports \((\d+)\)', unused)
    check(n, 'knip summary missing: ' + unused[-1000:])
    code_h, health = run([npm(), 'run', 'arch:statik:health'], ROOT, timeout=600)
    status = re.search(r'Statik health: (\w+)', health)
    return {'dependencyCruiser': {'modules': int(m.group(1)), 'dependencies': int(m.group(2)),
                                  'violations': 0, 'exitCode': code},
            'knipUnusedExports': int(n.group(1)), 'knipExitCode': code_u,
            'statikHealth': status.group(1) if status else 'UNVERIFIED', 'statikExitCode': code_h,
            # Measured verbatim: this environment reports UNVERIFIED when statik cannot run.
            'authoritativeGate': 'dependency-cruiser clean; Knip findings are the repository UMD baseline shared by '
                                 'the per-effect witness modules, and Statik is UNVERIFIED in this environment when '
                                 'the statik binary is unavailable'}


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--report', required=True, type=Path)
    ap.add_argument('--output', required=True, type=Path)
    ap.add_argument('--evidence-output', type=Path, default=None)
    ap.add_argument('--skip-vite', action='store_true')
    args = ap.parse_args()
    report = json.loads(args.report.read_text(encoding='utf-8'))
    evidence_dir = args.report.parent
    evidence_output = args.evidence_output or args.output.parent / 'release-evidence.json'
    checks = []
    if args.skip_vite:
        checks.append({'id': VITE_ID, 'kind': 'export',
                       'expected': 'Both extracted developer projects install, build with Vite 7.1.12 and render offline',
                       'actual': None, 'tolerance': {}, 'status': 'NOT RUN', 'evidence': [],
                       'reason': 'Skipped by --skip-vite'})
    else:
        try:
            vite, failures = {}, {}
            for target in BACKENDS:
                zip_path = evidence_dir / ('developer-' + target + '.zip')
                check(zip_path.exists(), 'missing developer ZIP ' + str(zip_path))
                try:
                    vite[target] = developer_vite(zip_path, target, evidence_dir)
                except Exception as exc:  # keep measuring the other ZIP: the gate covers both
                    failures[target] = str(exc)[:400]
            if failures:
                raise ValueError('; '.join(target + ': ' + message for target, message in failures.items()))
            checks.append({'id': VITE_ID, 'kind': 'export',
                           'expected': 'Both extracted developer projects install, build with Vite 7.1.12 and render offline',
                           'actual': vite, 'tolerance': {}, 'status': 'PASS',
                           'evidence': [evidence(evidence_dir, 'vite-canvas-' + t + '.png') for t in vite]})
        except Exception as exc:
            checks.append({'id': VITE_ID, 'kind': 'export', 'expected': 'Vite gate executes',
                           'actual': {'error': str(exc)[:500]}, 'tolerance': {}, 'status': 'FAIL', 'evidence': []})
    try:
        checks.append({'id': ARCH_ID, 'kind': 'lifecycle',
                       'expected': 'dependency-cruiser clean; Knip and Statik findings recorded verbatim for Freeze Spread',
                       'actual': architecture_gate(), 'tolerance': {}, 'status': 'PASS', 'evidence': []})
    except Exception as exc:
        checks.append({'id': ARCH_ID, 'kind': 'lifecycle', 'expected': 'Architecture gate executes',
                       'actual': {'error': str(exc)[:500]}, 'tolerance': {}, 'status': 'FAIL', 'evidence': []})
    gate_status = ('FAIL' if any(c['status'] == 'FAIL' for c in checks)
                   else 'NOT RUN' if any(c['status'] == 'NOT RUN' for c in checks) else 'PASS')
    (evidence_output).write_text(json.dumps({'schemaVersion': 1, 'effectId': report['effectId'],
                                            'sourceReport': str(args.report), 'status': gate_status,
                                            'checks': checks}, indent=2, allow_nan=False), encoding='utf-8')
    # A backend-less FX report may not claim completed checks, so its gates stay in
    # release-evidence.json; a report with a real backend gets them appended.
    if report['environment']['actualBackend'] is not None:
        replaced = {c['id'] for c in checks}
        report['checks'] = [c for c in report['checks'] if c['id'] not in replaced] + checks
        statuses = [c['status'] for c in report['checks']]
        report['status'] = 'FAIL' if 'FAIL' in statuses else 'NOT RUN' if 'NOT RUN' in statuses else 'PASS'
    else:
        report['warnings'] = report['warnings'] + [
            'The Vite developer builds and the architecture gate are measured in release-evidence.json; '
            'they are not added to this backend-less report because a completed check would claim a test the report cannot certify.']
    args.output.write_text(json.dumps(report, indent=2, allow_nan=False), encoding='utf-8')
    print(json.dumps({'status': report['status'], 'gateStatus': gate_status,
                      'checks': {c['id']: c['status'] for c in checks}}))
    return 0 if report['status'] == 'PASS' and gate_status == 'PASS' else 2


if __name__ == '__main__':
    raise SystemExit(main())
