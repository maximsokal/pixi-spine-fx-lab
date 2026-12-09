#!/usr/bin/env python3
"""BUG-019 release evidence: Developer ZIPs exported through the real Motion/Scene/Sheet Lab UI
install, build with Vite and run in a browser.

Variants: motion-webgl, motion-webgpu, scene, sheet. For each one this script exports the ZIP with the
editor's own button, extracts it into a temp directory, runs `npm install` and `npm run build`
(dist/index.html and a bundled JS asset are required), serves dist/ over HTTP and checks the page in
Chromium. Motion and Scene check Play/Pause and a moving frame; Sheet checks the decoded image, the
rendered frame and the info output. One `vite dev` smoke runs for the scene project. Optional
--node-versions rebuilds each project with the named Node versions.

Opt-in: needs network (npm install), Playwright (Python), Pillow and Chrome/Chromium. Set
BROWSER_EXECUTABLE to override the browser. Exit 0 = PASS, 1 = FAIL, 2 = BLOCKED (for example WebGPU
without a hardware adapter, or a missing prerequisite); BLOCKED is never reported as PASS.
Failed requests for /favicon.ico are tolerated (favicon is a separate, deferred item).
"""
import argparse
import http.server
import io
import json
import os
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import urllib.request
import zipfile

ROOT = pathlib.Path(__file__).resolve().parents[1]
PNG_FIXTURE = ROOT / 'scripts' / 'fixtures' / 'sheet-intake' / 'png_rgba_2x2.png'
VARIANTS = ('motion-webgl', 'motion-webgpu', 'scene', 'sheet')
BUILDERS = {'motion': 'build_motion_lab.py', 'scene': 'build_scene_lab.py', 'sheet': 'build_sheet_lab.py'}
CHROME = ('C:/Program Files/Google/Chrome/Application/chrome.exe',
          'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
          '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
BROWSER_ARGS = ['--no-sandbox', '--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU']


class Blocked(Exception):
    pass


def npm():
    return 'npm.cmd' if os.name == 'nt' else 'npm'


def chrome_path():
    if os.environ.get('BROWSER_EXECUTABLE'):
        return os.environ['BROWSER_EXECUTABLE']
    return next((c for c in CHROME if pathlib.Path(c).is_file()), None)


def run(cmd, cwd, timeout=900):
    proc = subprocess.run(cmd, cwd=str(cwd), text=True, capture_output=True, timeout=timeout)
    return proc.returncode, (proc.stdout or '') + (proc.stderr or '')


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def serve(directory):
    handler = lambda *a, **k: Quiet(*a, directory=str(directory), **k)
    server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server


def free_port():
    import socket
    with socket.socket() as s:
        s.bind(('127.0.0.1', 0))
        return s.getsockname()[1]


def distinct_colors(png_bytes):
    from PIL import Image
    image = Image.open(io.BytesIO(png_bytes)).convert('RGBA')
    return len(set(image.getdata()))


def build_editor(kind, workdir):
    out = workdir / (kind + '-lab.html')
    code, log = run([sys.executable, str(ROOT / 'scripts' / BUILDERS[kind]), '--output', str(out)], ROOT, 300)
    if code != 0:
        raise RuntimeError('editor build failed: ' + log[-400:])
    return out.read_text(encoding='utf-8')


def export_zip(playwright, variant, html):
    """Click the editor's own export button and return the downloaded ZIP bytes."""
    kind = variant.split('-')[0]
    launch = {'headless': True, 'args': BROWSER_ARGS}
    if chrome_path():
        launch['executable_path'] = chrome_path()
    browser = playwright.chromium.launch(**launch)
    try:
        context = browser.new_context(accept_downloads=True, viewport={'width': 1280, 'height': 900})
        page = context.new_page()
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.set_content(html, wait_until='load')
        if kind == 'sheet':
            page.evaluate('async () => await window.sheetLabHandle.ready')
            page.set_input_files('#sheetFile', str(PNG_FIXTURE))
            page.wait_for_function("document.querySelector('#sheetMeta').textContent.includes('png_rgba_2x2.png')")
            page.click('#detectGrid')
            page.wait_for_function("document.querySelector('#gridInfo').textContent.includes('2 × 2')")
        button = {'motion-webgl': '#exportWebGL', 'motion-webgpu': '#exportWebGPU',
                  'scene': '#exportDeveloper', 'sheet': '#exportDeveloper'}[variant]
        with page.expect_download(timeout=60000) as info:
            page.click(button)
        data = pathlib.Path(info.value.path()).read_bytes()
        if errors:
            raise RuntimeError('editor page errors: ' + '; '.join(errors))
        return data
    finally:
        browser.close()


def excerpt(log):
    at = log.find('error during build')
    return log[at:at + 300] if at >= 0 else log[-300:]


def install_and_build(variant, zip_bytes, project):
    checks = {}
    with zipfile.ZipFile(io.BytesIO(zip_bytes)) as archive:
        archive.extractall(project)
    code, log = run([npm(), 'install', '--no-audit', '--no-fund'], project)
    checks['npm_install'] = code == 0
    if code != 0:
        return checks, 'npm install failed: ' + excerpt(log)
    code, log = run([npm(), 'run', 'build'], project)
    checks['npm_build'] = code == 0
    if code != 0:
        return checks, 'npm run build failed: ' + excerpt(log)
    dist = project / 'dist'
    checks['dist_index'] = (dist / 'index.html').is_file()
    checks['dist_js_asset'] = any(dist.glob('assets/*.js'))
    return checks, ''


def watch(page, errors, failed):
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append('console: ' + m.text)
            if m.type == 'error' and 'favicon' not in m.text and not m.text.startswith('Failed to load resource') else None)
    page.on('requestfailed', lambda r: failed.append(r.url) if not r.url.endswith('/favicon.ico') else None)
    page.on('response', lambda r: failed.append('%s %s' % (r.status, r.url))
            if r.status >= 400 and not r.url.endswith('/favicon.ico') else None)


def preview_checks(playwright, variant, base_url):
    kind = variant.split('-')[0]
    launch = {'headless': True, 'args': BROWSER_ARGS}
    if chrome_path():
        launch['executable_path'] = chrome_path()
    checks, notes = {}, []
    browser = playwright.chromium.launch(**launch)
    try:
        page = browser.new_page(viewport={'width': 1100, 'height': 800})
        errors, failed = [], []
        watch(page, errors, failed)
        page.goto(base_url, wait_until='load')
        page.wait_for_timeout(2500)
        canvas = page.locator('canvas').first
        first = canvas.screenshot()
        checks['canvas_rendered'] = distinct_colors(first) > 1
        time_before = page.text_content('#time') if kind == 'scene' else None
        if kind in ('motion', 'scene'):
            before = page.text_content('#play')
            page.click('#play')
            after_pause = page.text_content('#play')
            page.click('#play')
            after_resume = page.text_content('#play')
            checks['play_pause'] = (before, after_pause, after_resume) == ('Pause', 'Play', 'Pause')
            page.wait_for_timeout(600)
            if kind == 'scene':
                checks['frame_advances'] = page.text_content('#time') != time_before
            else:
                # The motion demo holds its last frame; Reset restarts it, so the frame must move afterwards.
                page.click('#reset')
                restart = canvas.screenshot()
                page.wait_for_timeout(250)
                checks['frame_advances'] = canvas.screenshot() != restart
        if kind == 'motion':
            gpu = page.evaluate("async () => { if (!navigator.gpu) return false;"
                                " try { return !!(await navigator.gpu.requestAdapter()); } catch (e) { return false; } }")
            ctx = page.evaluate("() => { const c = document.querySelector('canvas');"
                                " return { webgpu: !!c.getContext('webgpu'), webgl: !!(c.getContext('webgl2') || c.getContext('webgl')) }; }")
            if variant == 'motion-webgpu':
                if gpu:
                    checks['webgpu_backend'] = ctx['webgpu']
                else:
                    notes.append('BLOCKED: no hardware WebGPU adapter; verified WebGL fallback only')
                    checks['webgl_fallback_renders'] = ctx['webgl'] and checks['canvas_rendered']
                    checks['_blocked_webgpu'] = True
            else:
                checks['webgl_backend'] = ctx['webgl'] and not ctx['webgpu']
        if kind == 'sheet':
            image = page.evaluate("async () => { const i = new Image(); i.src = '/sheet.png'; await i.decode();"
                                  " return [i.naturalWidth, i.naturalHeight]; }")
            checks['sheet_png_decoded'] = image == [64, 64]
            checks['info_output'] = bool(re.fullmatch(r'\d+ x \d+ frame \d+ / \d+', page.text_content('#info').strip()))
        checks['no_page_errors'] = not errors
        checks['no_failed_requests'] = not failed
        if errors or failed:
            notes.append('; '.join(errors + failed))
        return checks, notes
    finally:
        browser.close()


def dev_smoke(playwright, project):
    port = free_port()
    proc = subprocess.Popen([npm(), 'run', 'dev', '--', '--port', str(port), '--strictPort', '--host', '127.0.0.1'],
                            cwd=str(project), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    base = 'http://127.0.0.1:%d/' % port
    try:
        for _ in range(60):
            try:
                with urllib.request.urlopen(base, timeout=2) as response:
                    if response.status == 200:
                        break
            except Exception:
                time.sleep(0.5)
        else:
            return {'dev_server_up': False}, ['vite dev did not serve /']
        checks, notes = preview_checks(playwright, 'scene', base)
        checks['dev_server_up'] = True
        return {'dev_' + k: v for k, v in checks.items()}, notes
    finally:
        if os.name == 'nt':
            subprocess.run(['taskkill', '/PID', str(proc.pid), '/T', '/F'], capture_output=True)
        else:
            proc.terminate()


def node_compat(project, versions):
    checks = {}
    for version in versions:
        out = 'dist-node-' + version
        code, log = run([npm(), 'exec', '--yes', '--package=node@' + version, '--', 'node',
                         str(project / 'node_modules' / 'vite' / 'bin' / 'vite.js'), 'build', '--outDir', out], project)
        checks['node_' + version + '_build'] = code == 0 and (project / out / 'index.html').is_file()
        if code != 0:
            checks['node_' + version + '_log'] = log[-300:]
    return checks


def main():
    parser = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    parser.add_argument('--only', default=','.join(VARIANTS), help='comma list of: ' + ', '.join(VARIANTS))
    parser.add_argument('--node-versions', default='', help='comma list, for example 20.19.0,22.12.0')
    parser.add_argument('--skip-dev-smoke', action='store_true')
    args = parser.parse_args()
    chosen = [v for v in args.only.split(',') if v]
    if any(v not in VARIANTS for v in chosen):
        print('unknown variant', file=sys.stderr)
        return 2
    try:
        from playwright.sync_api import sync_playwright
        import PIL  # noqa: F401
    except ImportError as exc:
        print('BLOCKED: missing prerequisite: %s' % exc, file=sys.stderr)
        return 2
    node_versions = [v for v in args.node_versions.split(',') if v]
    workdir = pathlib.Path(tempfile.mkdtemp(prefix='bug019-release-'))
    report, status = {'node': subprocess.run(['node', '-v'], capture_output=True, text=True).stdout.strip(), 'variants': {}}, 0
    try:
        editors = {}
        with sync_playwright() as playwright:
            for variant in chosen:
                kind = variant.split('-')[0]
                result = report['variants'][variant] = {'checks': {}, 'notes': []}
                try:
                    editors.setdefault(kind, build_editor(kind, workdir))
                    zip_bytes = export_zip(playwright, variant, editors[kind])
                    project = workdir / variant
                    project.mkdir()
                    checks, error = install_and_build(variant, zip_bytes, project)
                    result['checks'].update(checks)
                    if error:
                        result['notes'].append(error)
                        continue
                    server = serve(project / 'dist')
                    try:
                        pcheck, notes = preview_checks(playwright, variant, 'http://127.0.0.1:%d/' % server.server_address[1])
                    finally:
                        server.shutdown()
                    result['checks'].update(pcheck)
                    result['notes'].extend(notes)
                    if variant == 'scene' and not args.skip_dev_smoke:
                        dcheck, dnotes = dev_smoke(playwright, project)
                        result['checks'].update(dcheck)
                        result['notes'].extend(dnotes)
                    if node_versions:
                        result['checks'].update(node_compat(project, node_versions))
                except Exception as exc:  # noqa: BLE001 - report every variant, never hide a failure
                    result['notes'].append('%s: %s' % (type(exc).__name__, exc))
                    result['checks']['completed'] = False
        for variant, result in report['variants'].items():
            blocked = result['checks'].pop('_blocked_webgpu', False)
            bad = [k for k, v in result['checks'].items() if v is False]
            result['status'] = 'FAIL' if bad else ('BLOCKED' if blocked else 'PASS')
            if bad:
                status = 1
            elif blocked and status == 0:
                status = 2
        report['status'] = {0: 'PASS', 1: 'FAIL', 2: 'BLOCKED'}[status]
        print(json.dumps(report, indent=2, ensure_ascii=False))
        return status
    finally:
        shutil.rmtree(workdir, ignore_errors=True)


if __name__ == '__main__':
    sys.exit(main())
