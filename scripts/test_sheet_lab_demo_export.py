#!/usr/bin/env python3
"""BUG-004 acceptance: the Sheet Lab Developer ZIP works for the demo sheet, not only for a loaded file.

For three flows, driven ONLY through the real UI buttons of the built single-file editor:
  first-screen   the startup demo, frame 5 selected
  load-demo      a user PNG is loaded, then "Load Demo" is pressed, a recolor rule is applied, frame 3 selected
  user-png       a loaded PNG with a detected grid, frame 2 selected
it presses "Developer ZIP" and asserts (a failed assertion exits 1):
  * public/sheet.png is a real PNG whose SHA-256 equals document.source.digest, preset.document.source.digest,
    the editor sheet digest and the manifest source digest; recolor recipes carry the same file digest;
  * preset.digest equals FxSheetLab.digest(document) of the editor document;
  * for every demo cell (all eight frames) an INDEPENDENT decode of sheet.png (PIL, not FxSheet) equals the editor frame;
  * the extracted project installs and builds with Vite, and the built consumer, offline, draws the selected frame:
    equal to the independent PIL reference (crop of the document cell pasted into a transparent frame canvas) when
    no recolor is active, else equal to the editor frame; `#info` names the selected frame;
  * a one-pixel-shifted crop control differs, so the oracle can fail.
Exit codes: 0 PASS, 1 FAIL. Needs Playwright (Python), Pillow, Node/npm (Vite 7.1.12 from the registry/cache).
Usage: python scripts/test_sheet_lab_demo_export.py --output EMPTY_OR_NEW_DIR [--only first-screen,load-demo,user-png]
"""
import argparse
import base64
import hashlib
import http.server
import io
import json
import os
import shutil
import socketserver
import subprocess
import sys
import tempfile
import threading
import zipfile
from functools import partial
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
NPM = 'npm.cmd' if os.name == 'nt' else 'npm'
FIXTURE = 'png_rgba_2x2.png'


def check(ok, message):
    if not ok:
        raise AssertionError(message)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def diff_pixels(a, b):
    check(a.size == b.size, 'image size mismatch %s vs %s' % (a.size, b.size))
    pa, pb = a.convert('RGBA').tobytes(), b.convert('RGBA').tobytes()
    return sum(1 for i in range(0, len(pa), 4) if pa[i:i + 4] != pb[i:i + 4])


def reference_frame(sheet_png, cell, frame_w, frame_h, shift=0):
    """Independent reference: crop the document cell out of the PIL-decoded sheet and paste it at (0, 0) of a transparent
    frame canvas (placement x=0,y=0, scale 1 for every flow here). shift=1 builds the deliberately wrong control."""
    check(cell['width'] <= frame_w and cell['height'] <= frame_h, 'oracle precondition: the cell fits the frame')
    src = Image.open(io.BytesIO(sheet_png)).convert('RGBA')
    out = Image.new('RGBA', (frame_w, frame_h), (0, 0, 0, 0))
    out.paste(src.crop((cell['x'] + shift, cell['y'] + shift, cell['x'] + shift + cell['width'], cell['y'] + shift + cell['height'])), (0, 0))
    return out


def serve(directory):
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *args):
            pass
    server = socketserver.TCPServer(('127.0.0.1', 0), partial(Quiet, directory=str(directory)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server


EDITOR_STATE = """() => {
  const h = window.sheetLabHandle, s = h.session, d = s.document, sheet = s.sheet;
  const frames = FxSheetLab.variantFrames(d, sheet.pixels).frames;
  const b64 = u => btoa(String.fromCharCode(...u));
  return {
    sheetName: sheet.name, sheetDigest: sheet.digest, sourceDigest: d.source.digest, fileSize: d.source.fileSize,
    hasBytes: !!sheet.bytes, bytesLength: sheet.bytes ? sheet.bytes.length : 0,
    manifestDigest: FxSheetLab.manifest(d, sheet).sourceFileDigest,
    docDigest: FxSheetLab.digest(d), recolor: d.recolor ? d.recolor.source.sourceFileDigest : null,
    cells: d.cells, frameW: d.metadata.frameWidth, frameH: d.metadata.frameHeight, frameCount: d.metadata.frameCount,
    previewIndex: h.previewIndex, frames: frames.map(f => ({w: f.width, h: f.height, px: b64(f.pixels)}))
  };
}"""


def set_frame(page, index):
    page.eval_on_selector('#frameIndex', "(el, v) => { el.value = String(v); el.dispatchEvent(new Event('input', {bubbles: true})); }", index)


def load_fixture(page):
    page.select_option('#fixtureSelect', FIXTURE)
    page.click('#loadFixture')
    page.wait_for_function("document.querySelector('#sheetMeta').textContent.includes('%s')" % FIXTURE)


def press_export(page, zip_path):
    with page.expect_download() as info:
        page.click('#exportDeveloper')
    download = info.value
    check(download.suggested_filename == 'sheet-lab-developer.zip', 'unexpected download ' + download.suggested_filename)
    data = Path(download.path()).read_bytes()
    zip_path.write_bytes(data)
    return data


def run_flow(browser, html, name, work):
    page = browser.new_page(accept_downloads=True, viewport={'width': 1280, 'height': 900})
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)[:200]))
    try:
        page.set_content(html, wait_until='load')
        check(page.evaluate('async () => await window.sheetLabHandle.ready') is True, name + ': editor ready did not resolve true')
        expect_demo = name != 'user-png'
        if name == 'load-demo':
            load_fixture(page)
            check(page.evaluate('window.sheetLabHandle.session.sheet.name') == FIXTURE, 'fixture not loaded')
            page.click('#loadDemo')
            page.wait_for_function("document.querySelector('#status').textContent === 'Loaded demo sheet'", timeout=30000)
        if name == 'user-png':
            load_fixture(page)
            page.click('#detectGrid')
            page.wait_for_function("document.querySelector('#gridInfo').textContent.includes('2 × 2')")
        recolor = name == 'load-demo'
        if recolor:
            page.click('#palette button.swatch')
            page.fill('#recolorTarget', '#00ff00')
            page.click('#addRule')
            page.wait_for_selector('#ruleList .row')
        frame = {'first-screen': 5, 'load-demo': 3, 'user-png': 2}[name]
        set_frame(page, frame)
        state = page.evaluate(EDITOR_STATE)
        check(state['previewIndex'] == frame, name + ': frame selection not applied')
        check(state['hasBytes'], name + ': editor sheet has no encoded bytes')
        check(state['sheetName'] == ('demo-sheet' if expect_demo else FIXTURE), name + ': unexpected sheet ' + state['sheetName'])

        zip_path = work / (name + '.zip')
        data = press_export(page, zip_path)
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            sheet_png = z.read('public/sheet.png')
            preset = json.loads(z.read('public/preset.json'))
            z.extractall(work / ('proj-' + name))
        digest = sha(sheet_png)
        ident = {'sheetPngSha256': digest, 'sourceDigest': state['sourceDigest'], 'presetSourceDigest': preset['document']['source']['digest'],
                 'sheetDigest': state['sheetDigest'], 'manifestDigest': state['manifestDigest'], 'recipeDigest': state['recolor']}
        check(sheet_png[:8] == b'\x89PNG\r\n\x1a\n', name + ': public/sheet.png is not a PNG')
        for key in ('sourceDigest', 'presetSourceDigest', 'sheetDigest', 'manifestDigest'):
            check(ident[key] == digest, '%s: %s %s != SHA-256 of public/sheet.png %s' % (name, key, ident[key], digest))
        check(preset['document']['source']['fileSize'] == len(sheet_png), name + ': fileSize != PNG length')
        check(preset['digest'] == state['docDigest'], name + ': preset digest != editor document digest')
        if recolor:
            check(state['recolor'] == digest, name + ': recolor recipe sourceFileDigest != PNG digest')

        cells, fw, fh = state['cells'], state['frameW'], state['frameH']
        all_frames = None
        if expect_demo:
            check(state['frameCount'] == 8 and len(cells) == 8, name + ': demo must have eight frames')
            if not recolor:
                all_frames = []
                for i, cell in enumerate(cells):                       # all eight frames, independent decode of the shipped PNG
                    ref = reference_frame(sheet_png, cell, fw, fh)
                    editor = Image.frombytes('RGBA', (fw, fh), base64.b64decode(state['frames'][i]['px']))
                    d = diff_pixels(ref, editor)
                    all_frames.append(d)
                    check(d == 0, '%s: frame %d differs between the shipped PNG and the editor (%d px)' % (name, i, d))

        proj = work / ('proj-' + name)
        for cmd in ([NPM, 'install', '--no-audit', '--no-fund', '--prefer-offline'], [NPM, 'run', 'build']):
            pr = subprocess.run(cmd, cwd=str(proj), text=True, capture_output=True, timeout=900)
            (work / (name + '-npm-%s.log' % cmd[1])).write_text((pr.stdout or '') + (pr.stderr or ''), encoding='utf-8')
            check(pr.returncode == 0, '%s: %s failed (exit %d)' % (name, ' '.join(cmd), pr.returncode))
        check((proj / 'dist' / 'index.html').is_file(), name + ': vite build produced no index.html')
        server = serve(proj / 'dist')
        consumer = browser.new_page()
        consumer_errors, external = [], []
        consumer.on('pageerror', lambda e: consumer_errors.append(str(e)[:200]))
        url = 'http://127.0.0.1:%d/' % server.server_address[1]
        consumer.on('request', lambda r: external.append(r.url) if r.url.startswith('http') and not r.url.startswith(url) else None)
        try:
            consumer.goto(url)
            consumer.wait_for_function("document.querySelector('#info') && /frame \\d+ \\/ \\d+/.test(document.querySelector('#info').textContent)", timeout=30000)
            info = consumer.text_content('#info')
            data_url = consumer.evaluate("() => document.getElementById('preview').toDataURL('image/png')")
        finally:
            server.shutdown()
            server.server_close()
            consumer.close()
        check(not consumer_errors, name + ': consumer page errors ' + str(consumer_errors))
        check(not external, name + ': consumer contacted external hosts ' + str(external))
        check('frame %d / %d' % (frame, state['frameCount']) in info, '%s: consumer shows "%s", expected frame %d' % (name, info, frame))
        got = Image.open(io.BytesIO(base64.b64decode(data_url.split(',')[1]))).convert('RGBA')
        editor_frame = Image.frombytes('RGBA', (fw, fh), base64.b64decode(state['frames'][frame]['px']))
        d_editor = diff_pixels(got, editor_frame)
        check(d_editor == 0, '%s: consumer frame differs from the editor frame (%d px)' % (name, d_editor))
        result = {'flow': name, 'consumerInfo': info, 'identity': ident, 'allEightFramesDiffPx': all_frames,
                  'consumerVsEditorDiffPx': d_editor, 'consumerPageErrors': 0, 'externalRequests': 0, 'recolor': recolor,
                  'pngBytes': len(sheet_png)}
        if not recolor:
            ref = reference_frame(sheet_png, cells[frame], fw, fh)
            d_ref = diff_pixels(got, ref)
            shifted = diff_pixels(got, reference_frame(sheet_png, cells[frame], fw, fh, shift=1))
            check(d_ref == 0, '%s: consumer frame differs from the independent PIL reference (%d px)' % (name, d_ref))
            check(shifted > 0, name + ': a one-pixel-shifted reference matched; the oracle cannot fail')
            result.update(independentReferenceDiffPx=d_ref, shiftedCropControlDiffPx=shifted, oracleCanFail=shifted > 0,
                          visiblePx=sum(1 for a in ref.tobytes()[3::4] if a))
            check(result['visiblePx'] > 0, name + ': reference frame is empty; the check would be vacuous')
        check(not errors, name + ': editor page errors ' + str(errors))
        result['status'] = 'PASS'
        return result
    finally:
        page.close()


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--output', type=Path, required=True)
    ap.add_argument('--only', default='first-screen,load-demo,user-png')
    args = ap.parse_args()
    from playwright.sync_api import sync_playwright
    args.output.mkdir(parents=True, exist_ok=True)
    build = Path(tempfile.mkdtemp(prefix='sheet-lab-demo-')) / 'sheet-lab.html'
    subprocess.run([sys.executable, str(ROOT / 'scripts/build_sheet_lab.py'), '--output', str(build)], check=True, capture_output=True)
    html = build.read_text(encoding='utf-8')
    results, failures = [], []
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True, executable_path=os.environ.get('BROWSER_EXECUTABLE'), args=['--no-sandbox'])
        try:
            for name in args.only.split(','):
                work = args.output / name
                work.mkdir(parents=True, exist_ok=True)
                try:
                    results.append(run_flow(browser, html, name, work))
                except Exception as exc:
                    failures.append({'flow': name, 'status': 'FAIL', 'reason': str(exc)[:500]})
                    results.append(failures[-1])
        finally:
            browser.close()
    status = 'FAIL' if failures or not results else 'PASS'
    report = {'status': status, 'browser': os.environ.get('BROWSER_EXECUTABLE') or 'playwright chromium', 'flows': results}
    (args.output / 'sheet-lab-demo-export.json').write_text(json.dumps(report, indent=1), encoding='utf-8')
    print(json.dumps({'status': status, 'flows': {r['flow']: r['status'] for r in results}}))
    for f in failures:
        print('FAIL ' + f['flow'] + ': ' + f['reason'], file=sys.stderr)
    shutil.rmtree(build.parent, ignore_errors=True)
    return 0 if status == 'PASS' else 1


if __name__ == '__main__':
    sys.exit(main())
