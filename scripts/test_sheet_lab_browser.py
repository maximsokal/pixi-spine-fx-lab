#!/usr/bin/env python3
"""#72 Sheet Lab browser smoke test: real Chromium, offline, no console errors."""
import base64
import json
import os
import pathlib
import subprocess
import sys
import tempfile

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[1]


def build():
    out = pathlib.Path(tempfile.mkdtemp(prefix='sheet-lab-')) / 'sheet-lab.html'
    subprocess.run([sys.executable, str(ROOT / 'scripts/build_sheet_lab.py'), '--output', str(out)],
                   check=True, capture_output=True)
    return out.read_text(encoding='utf-8')


def main():
    html = build()
    chrome = os.environ.get('BROWSER_EXECUTABLE') or r'C:\Program Files\Google\Chrome\Application\chrome.exe'
    launch = {'headless': True, 'args': ['--no-sandbox']}
    if pathlib.Path(chrome).exists():
        launch['executable_path'] = chrome
    checks = {}
    with sync_playwright() as p:
        browser = p.chromium.launch(**launch)
        context = browser.new_context(accept_downloads=True, viewport={'width': 1280, 'height': 900})
        page = context.new_page()
        console, errors, network = [], [], []
        page.on('console', lambda m: console.append((m.type, m.text)))
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('request', lambda r: network.append(r.url) if r.url.startswith(('http://', 'https://')) else None)
        page.set_content(html, wait_until='load')

        page.evaluate('async () => await window.sheetLabHandle.ready')
        checks['mounted'] = page.evaluate('!!window.sheetLabHandle')
        checks['digest'] = 'doc ' in page.text_content('#digestLabel')
        checks['fixtures'] = page.locator('#fixtureSelect option').count() == 7

        page.select_option('#fixtureSelect', 'png_rgba_2x2.png')
        page.click('#loadFixture')
        page.wait_for_function("document.querySelector('#sheetMeta').textContent.includes('png_rgba_2x2.png')")
        checks['sheet_loaded'] = page.evaluate('window.sheetLabHandle.session.sheet.file.width') == 64

        page.click('#detectGrid')
        page.wait_for_function("document.querySelector('#gridInfo').textContent.includes('2 × 2')")
        checks['grid_detected'] = page.evaluate('window.sheetLabHandle.document.cells.length') == 4

        page.fill('#clipId', 'flame')
        page.fill('#clipFrames', '0-3')
        page.click('#addClip')
        page.wait_for_selector('#clipList .row')
        checks['clip_created'] = page.evaluate('window.sheetLabHandle.document.clips[0].id') == 'flame'

        page.click('#palette button.swatch')
        page.fill('#recolorTarget', '#00ff00')
        page.click('#addRule')
        page.wait_for_selector('#ruleList .row')
        checks['recolor_rule'] = page.evaluate('window.sheetLabHandle.document.recolor.rules.length') == 1

        page.eval_on_selector('#yaw', "el => { el.value = '20'; el.dispatchEvent(new Event('input', { bubbles: true })); }")
        page.check('#turntableOn')
        page.wait_for_function("document.querySelector('#turntableInfo').textContent.includes('yaw 20')")
        checks['turntable'] = page.evaluate('window.sheetLabHandle.document.turntable.yaw') == 20
        checks['preview_painted'] = page.evaluate(
            "() => { const c = document.querySelector('#preview'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;"
            " return Array.from(d).some(v => v !== 0); }")

        page.click('#undo')
        checks['undo'] = page.evaluate('window.sheetLabHandle.document.turntable.yaw') == 0

        with page.expect_download() as info:
            page.click('#exportPng')
        download = info.value
        checks['png_export'] = download.suggested_filename == 'sheet-lab-frames.png' and len(download.path().read_bytes()) > 0

        with page.expect_download() as info:
            page.click('#exportJson')
        download = info.value
        payload = json.loads(download.path().read_text(encoding='utf-8'))
        checks['json_export'] = (download.suggested_filename == 'sheet-lab.json'
                                 and payload['labId'] == 'fx.sheet.sheet-lab'
                                 and payload['digest'] == page.evaluate('FxSheetLab.digest(window.sheetLabHandle.document)'))

        with page.expect_download() as info:
            page.click('#exportDeveloper')
        download = info.value
        checks['developer_export'] = (download.suggested_filename == 'sheet-lab-developer.zip'
                                      and len(download.path().read_bytes()) > 0)

        browser.close()

    report = {'checks': checks, 'console': console, 'page_errors': errors, 'network_requests': network}
    print(json.dumps(report, indent=2))
    failed = [name for name, ok in checks.items() if not ok]
    if failed or errors or network or any(level == 'error' for level, _ in console):
        print('FAILED: ' + ', '.join(failed + errors + network), file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
