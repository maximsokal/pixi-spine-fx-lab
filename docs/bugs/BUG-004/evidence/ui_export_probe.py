"""Scratch experiment (not part of the repo) for BUG-004: Sheet Lab Developer ZIP, end to end.

1. Real UI export from: startup demo sheet, #loadDemo, loaded PNG, loaded JPEG, loaded WebP.
2. ZIP content: names, public/sheet.png bytes vs the input file, preset.json vs editor state.
3. Consumer: npm install + vite build, serve dist/, run in Chromium, compare the drawn canvas with an
   independent PIL crop of the input sheet and with the editor's own frame.
"""
import hashlib, io, json, os, shutil, subprocess, sys, threading, http.server, socketserver, zipfile
from functools import partial
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = Path(sys.argv[1]); WORK = Path(sys.argv[2]); HTML = WORK / 'sheet_lab.html'
FIX = ROOT / 'scripts/fixtures/sheet-intake'
SRC = FIX / 'png_rgba_2x2.png'
(WORK / 'inputs').mkdir(parents=True, exist_ok=True)
im = Image.open(SRC).convert('RGBA')
im.convert('RGB').save(WORK / 'inputs/sheet.jpg', quality=95)
im.save(WORK / 'inputs/sheet.webp', lossless=True)
shutil.copy(SRC, WORK / 'inputs/sheet.png')
INPUTS = {'png': WORK / 'inputs/sheet.png', 'jpeg': WORK / 'inputs/sheet.jpg', 'webp': WORK / 'inputs/sheet.webp'}
rep = {}
SHA = lambda b: hashlib.sha256(b).hexdigest()[:16]
NPM = 'npm.cmd' if os.name == 'nt' else 'npm'


def settle(page):
    page.evaluate('async()=>await window.sheetLabHandle.ready')


def status(page):
    return page.evaluate("()=>({text:document.getElementById('status').textContent,error:document.getElementById('status').classList.contains('error')})")


def try_export(page, tag, save_as=None):
    r = {}
    errs = []
    page.on('pageerror', lambda e: errs.append(str(e)))
    try:
        with page.expect_download(timeout=6000) as dl:
            page.click('#exportDeveloper')
        data = Path(dl.value.path()).read_bytes()
        r['download'] = dl.value.suggested_filename; r['bytes'] = len(data)
        if save_as: Path(save_as).write_bytes(data)
    except Exception as e:
        r['download'] = None
        r['playwright'] = type(e).__name__
    r['status'] = status(page); r['pageErrors'] = errs
    rep[tag] = r
    return r


with sync_playwright() as p:
    br = p.chromium.launch(headless=True, args=['--no-sandbox'])
    ctx = br.new_context(accept_downloads=True, viewport={'width': 1280, 'height': 900})
    pg = ctx.new_page(); pg.set_content(HTML.read_text(encoding='utf-8'), wait_until='load'); settle(pg)
    rep['startup_sheet'] = pg.evaluate("()=>({name:sheetLabHandle.session.sheet.name,bytes:sheetLabHandle.session.sheet.bytes===null?null:sheetLabHandle.session.sheet.bytes.length})")
    try_export(pg, 'A_startup_demo_export')
    pg.click('#loadDemo'); try_export(pg, 'B_loadDemo_export')
    out = {}
    for kind, path in INPUTS.items():
        pg.set_input_files('#sheetFile', str(path))
        pg.wait_for_function("n=>document.querySelector('#sheetMeta').textContent.includes(n)", arg=path.name, timeout=20000)
        st = status(pg)
        rep[f'load_{kind}'] = {'status': st, 'sessionBytes': pg.evaluate("()=>sheetLabHandle.session.sheet.bytes&&sheetLabHandle.session.sheet.bytes.length"),
                               'hasPixels': pg.evaluate("()=>!!sheetLabHandle.session.sheet.pixels"), 'format': pg.evaluate("()=>sheetLabHandle.session.sheet.file.format")}
        if kind == 'png':
            pg.click('#detectGrid')
            pg.wait_for_function("document.querySelector('#gridInfo').textContent.includes('2 × 2')", timeout=20000)
            rep['png_editor_state'] = pg.evaluate("()=>({cells:sheetLabHandle.document.cells,digest:FxSheetLab.digest(sheetLabHandle.document)})")
        z = WORK / f'dev-{kind}.zip'
        r = try_export(pg, f'C_{kind}_export', z)
        if r.get('download'): out[kind] = z
        # expected-frame oracle from the editor itself (same code the consumer runs)
        if kind == 'png':
            rep['png_editor_frame_sha'] = pg.evaluate("""()=>{const fnv=d=>{let h=2166136261>>>0;for(let i=0;i<d.length;i++){h^=d[i];h=Math.imul(h,16777619)>>>0}return h.toString(16)};const h=sheetLabHandle,v=FxSheetLab.variantFrames(h.document,h.session.sheet.pixels),f=v.frames[0];
              return {w:f.width,h:f.height,sha:fnv(f.pixels)}}""")
    br.close()

# ---- ZIP contents ----
for kind, z in out.items():
    with zipfile.ZipFile(z) as zf:
        names = sorted(zf.namelist()); sheet = zf.read('public/sheet.png'); preset = json.loads(zf.read('public/preset.json'))
        rep[f'zip_{kind}'] = {'entries': len(names), 'sheetPngSha': SHA(sheet), 'inputSha': SHA(INPUTS[kind].read_bytes()),
                              'sheetPngEqualsInput': sheet == INPUTS[kind].read_bytes(),
                              'sheetPngMagic': sheet[:8].hex(), 'presetSheet': preset['sheet'], 'presetDigest': preset['digest'],
                              'mainJsHasIngest': 'FxSheetLab.ingestSheet' in zf.read('src/main.js').decode()}

# ---- consumer: npm install + vite build + run ----


def run(cmd, cwd, timeout=600):
    pr = subprocess.run(cmd, cwd=str(cwd), text=True, capture_output=True, timeout=timeout)
    return pr.returncode, (pr.stdout + pr.stderr)[-600:]


class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass


for kind, z in out.items():
    proj = WORK / f'proj-{kind}'
    shutil.rmtree(proj, ignore_errors=True); proj.mkdir()
    with zipfile.ZipFile(z) as zf: zf.extractall(proj)
    rc, log = run([NPM, 'install', '--no-audit', '--no-fund', '--prefer-offline'], proj)
    c = {'npm_install': rc}
    if rc == 0:
        rc, log = run([NPM, 'run', 'build'], proj); c['vite_build'] = rc
        c['build_log_tail'] = log[-300:] if rc else ''
        dist = proj / 'dist'
        c['dist_files'] = sorted(str(x.relative_to(dist)).replace('\\', '/') for x in dist.rglob('*') if x.is_file()) if dist.exists() else []
        if rc == 0:
            srv = socketserver.TCPServer(('127.0.0.1', 0), partial(Q, directory=str(dist))); port = srv.server_address[1]
            threading.Thread(target=srv.serve_forever, daemon=True).start()
            with sync_playwright() as p:
                br = p.chromium.launch(headless=True, args=['--no-sandbox']); pg = br.new_page(); errs = []; bad = []
                pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
                pg.on('console', lambda m: errs.append('console:' + m.text[:200]) if m.type == 'error' else None)
                pg.on('requestfailed', lambda r: bad.append(r.url))
                pg.on('response', lambda r: bad.append(f'{r.status} {r.url}') if r.status >= 400 and 'favicon' not in r.url else None)
                pg.goto(f'http://127.0.0.1:{port}/'); pg.wait_for_timeout(2500)
                c['info'] = pg.text_content('#info'); c['pageErrors'] = errs[:4]; c['badRequests'] = [b for b in bad if 'favicon' not in b][:4]
                c['canvas'] = pg.evaluate("()=>{const c=document.getElementById('preview');const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let nz=0;for(let i=3;i<d.length;i+=4)if(d[i])nz++;return {w:c.width,h:c.height,nonTransparent:nz}}")
                c['canvas_sha'] = pg.evaluate("""()=>{const fnv=d=>{let h=2166136261>>>0;for(let i=0;i<d.length;i++){h^=d[i];h=Math.imul(h,16777619)>>>0}return h.toString(16)};const c=document.getElementById('preview');const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;return fnv(d)}""")
                png = pg.evaluate("""()=>{const c=document.getElementById('preview');return c.toDataURL('image/png')}""")
                br.close()
            srv.shutdown()
            if kind == 'png':
                import base64
                got = Image.open(io.BytesIO(base64.b64decode(png.split(',')[1]))).convert('RGBA')
                cells = rep['png_editor_state']['cells'][0]
                exp = Image.open(INPUTS['png']).convert('RGBA').crop((cells['x'], cells['y'], cells['x'] + cells['width'], cells['y'] + cells['height']))
                c['independent_pil_crop_equal'] = (got.size == exp.size and got.tobytes() == exp.tobytes())
                c['independent_pil_crop_diff_px'] = sum(1 for i in range(0, len(exp.tobytes()), 4) if got.tobytes()[i:i+4] != exp.tobytes()[i:i+4]) if got.size == exp.size else 'size-mismatch %s vs %s' % (got.size, exp.size)
                c['matches_editor_frame_sha'] = c['canvas_sha'] == rep['png_editor_frame_sha']['sha']
    rep[f'consumer_{kind}'] = c

(WORK / 'c_report.json').write_text(json.dumps(rep, indent=1))
print(json.dumps(rep, indent=1))
