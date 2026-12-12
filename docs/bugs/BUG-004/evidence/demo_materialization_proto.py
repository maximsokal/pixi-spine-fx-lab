"""Scratch prototype (repo untouched) for BUG-004 option 'materialize the demo sheet at the editor boundary'.

Uses ONLY existing APIs inside the built editor page: FxSheetLab.demo()/ingestSheet/createDocument/variantFrames,
FxShieldExport.encodePng, FxSheetLabDeveloper.developer. Answers:
 E1  is browserDeflate PNG output byte-stable across Chromium builds?  (sha of encoded demo PNG)
 E2  is a stored-block deflate (injectable `deflate` parameter, no new encoder) byte-stable and decodable?
 E3  what changes in document.source / digest / frames between H.demo() and the materialized demo?
 E4  does the resulting Developer ZIP build with Vite and draw the editor frame (independent PIL oracle, exit != 0 on mismatch)?
"""
import base64, hashlib, io, json, os, shutil, subprocess, sys, threading, socketserver, http.server, zipfile
from functools import partial
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = Path(sys.argv[1]); WORK = Path(sys.argv[2]); HTML = WORK / 'sheet_lab.html'
EXE = os.environ.get('BROWSER_EXECUTABLE')
OUT = {}
NPM = 'npm.cmd' if os.name == 'nt' else 'npm'

STORED = """
const storedDeflate = async (raw) => {            // zlib stream made of stored blocks: deterministic by construction
  const parts = [new Uint8Array([0x78, 0x01])]; let a = 1, b = 0;
  for (let i = 0; i < raw.length; i++) { a = (a + raw[i]) % 65521; b = (b + a) % 65521; }
  for (let o = 0; o < raw.length || o === 0; o += 65535) {
    const n = Math.min(65535, raw.length - o), last = o + n >= raw.length ? 1 : 0, h = new Uint8Array(5);
    h[0] = last; h[1] = n & 255; h[2] = n >> 8; h[3] = ~n & 255; h[4] = (~n >> 8) & 255;
    parts.push(h, raw.subarray(o, o + n)); if (!raw.length) break;
  }
  parts.push(new Uint8Array([(b >> 8) & 255, b & 255, (a >> 8) & 255, a & 255]));
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0)); let p0 = 0; for (const p of parts) { out.set(p, p0); p0 += p.length; } return out;
};"""

JS = STORED + """
async () => {
  const hex = u => [...u].map(x => x.toString(16).padStart(2, '0')).join('');
  const sha = b => FxSheet.sha256Hex(b);
  const demo = FxSheetLab.demo(), s = demo.sheet, d = demo.document;
  const enc = (deflate) => FxShieldExport.encodePng({pixels: s.pixels, width: s.file.width, height: s.file.height, alpha: 'straight'}, deflate);
  const nat = await enc(undefined), nat2 = await enc(undefined), stored = await enc(storedDeflate);
  async function materialize(bytes) {
    const sheet = await FxSheetLab.ingestSheet({bytes, name: 'demo-sheet'});
    const doc = FxSheetLab.createDocument({sheet, columns: 4, rows: 2, frameWidth: 16, frameHeight: 16, fps: 12, loop: true});
    return {sheet, doc};
  }
  const fh = (doc, px) => FxSheetLab.variantFrames(doc, px).frames.map(f => sha(f.pixels)).join(',');
  const mNat = await materialize(nat), mSto = await materialize(stored);
  const diffKeys = (a, b) => Object.keys(a).filter(k => JSON.stringify(a[k]) !== JSON.stringify(b[k]));
  return {
    pngSha: {browserDeflate: sha(nat), browserDeflateAgain: sha(nat2), stored: sha(stored)}, pngLen: {browserDeflate: nat.length, stored: stored.length},
    demoSource: d.source, materializedSource: mNat.doc.source,
    sourceFieldsThatDiffer: diffKeys(d.source, mNat.doc.source),
    otherDocFieldsDiffer: diffKeys({...d, source: 0}, {...mNat.doc, source: 0}),
    docDigest: {demo: FxSheetLab.digest(d), materializedNatural: FxSheetLab.digest(mNat.doc), materializedStored: FxSheetLab.digest(mSto.doc)},
    framesEqualDemoVsMaterialized: fh(d, s.pixels) === fh(mNat.doc, mNat.sheet.pixels) && fh(d, s.pixels) === fh(mSto.doc, mSto.sheet.pixels),
    pixelsEqual: sha(s.pixels) === sha(mNat.sheet.pixels),
    manifestDemo: FxSheetLab.manifest(d, s).sourceFileDigest.slice(0, 16), manifestMaterialized: FxSheetLab.manifest(mNat.doc, mNat.sheet).sourceFileDigest.slice(0, 16),
    materializedSheetDigest: mNat.sheet.digest.slice(0, 16), demoSheetDigest: s.digest.slice(0, 16),
    pngBase64Stored: btoa(String.fromCharCode(...stored)), pngBase64Natural: btoa(String.fromCharCode(...nat)),
  };
}"""

for tag, exe in (('shell159', None), ('chrome158', 'C:/Program Files/Google/Chrome/Application/chrome.exe')):
    with sync_playwright() as p:
        br = p.chromium.launch(headless=True, executable_path=exe, args=['--no-sandbox']); pg = br.new_page(accept_downloads=True)
        pg.set_content(HTML.read_text(encoding='utf-8'), wait_until='load'); pg.evaluate('async()=>await window.sheetLabHandle.ready')
        r = pg.evaluate(JS); OUT[tag] = r
        if tag == 'shell159':
            # E4: real Developer ZIP for the materialized demo (sources/licenses from the page itself, exactly as exportDeveloper does)
            z = pg.evaluate("""async()=>{""" + STORED.replace('const storedDeflate', 'const storedDeflate') + """
              const demo=FxSheetLab.demo(),s=demo.sheet;
              const bytes=await FxShieldExport.encodePng({pixels:s.pixels,width:s.file.width,height:s.file.height,alpha:'straight'},storedDeflate);
              const sheet=await FxSheetLab.ingestSheet({bytes,name:'demo-sheet'});
              const doc=FxSheetLab.createDocument({sheet,columns:4,rows:2,frameWidth:16,frameHeight:16,fps:12,loop:true});
              const data=JSON.parse(document.getElementById('developerData').textContent);
              const res=await FxSheetLabDeveloper.developer({document:doc,sheet,sources:data.sources,licenses:data.licenses,codec:FxShieldExport,width:512,height:512,frameIndex:0});
              const cells=doc.cells, meta=doc.metadata;
              return {zip:btoa(String.fromCharCode(...res.zip)),cells,frameW:meta.frameWidth,frameH:meta.frameHeight,docDigest:FxSheetLab.digest(doc),sourceDigest:doc.source.digest};
            }""")
            zb = base64.b64decode(z['zip']); (WORK / 'demo-materialized.zip').write_bytes(zb)
            OUT['zipPrep'] = {k: z[k] for k in ('frameW', 'frameH', 'docDigest', 'sourceDigest')}
            proj = WORK / 'proj-demo'; shutil.rmtree(proj, ignore_errors=True); proj.mkdir()
            with zipfile.ZipFile(io.BytesIO(zb)) as zf:
                zf.extractall(proj)
                OUT['zipChecks'] = {'sheetPngSha256': hashlib.sha256(zf.read('public/sheet.png')).hexdigest(),
                                    'presetDocSourceDigest': json.loads(zf.read('public/preset.json'))['document']['source']['digest'],
                                    'presetDigest': json.loads(zf.read('public/preset.json'))['digest']}
            OUT['zipChecks']['sheetPngSha256_equals_source_digest'] = OUT['zipChecks']['sheetPngSha256'] == OUT['zipChecks']['presetDocSourceDigest']
            for cmd in ([NPM, 'install', '--no-audit', '--no-fund', '--prefer-offline'], [NPM, 'run', 'build']):
                pr = subprocess.run(cmd, cwd=str(proj), text=True, capture_output=True, timeout=600); OUT.setdefault('npm', []).append(pr.returncode)
            dist = proj / 'dist'
            class Q(http.server.SimpleHTTPRequestHandler):
                def log_message(self, *a): pass
            srv = socketserver.TCPServer(('127.0.0.1', 0), partial(Q, directory=str(dist))); port = srv.server_address[1]
            threading.Thread(target=srv.serve_forever, daemon=True).start()
            pg2 = br.new_page(); errs = []; pg2.on('pageerror', lambda e: errs.append(str(e)[:160]))
            pg2.goto(f'http://127.0.0.1:{port}/'); pg2.wait_for_timeout(2000)
            url = pg2.evaluate("()=>document.getElementById('preview').toDataURL('image/png')"); info = pg2.text_content('#info'); srv.shutdown()
            got = Image.open(io.BytesIO(base64.b64decode(url.split(',')[1]))).convert('RGBA')
            src = Image.open(io.BytesIO(zb and zipfile.ZipFile(io.BytesIO(zb)).read('public/sheet.png'))).convert('RGBA')   # decoded by PIL, NOT by FxSheet
            c = z['cells'][0]; fw, fh = z['frameW'], z['frameH']
            exp = Image.new('RGBA', (fw, fh), (0, 0, 0, 0)); exp.paste(src.crop((c['x'], c['y'], c['x'] + c['width'], c['y'] + c['height'])), (0, 0))
            g, e = got.tobytes(), exp.tobytes()
            OUT['consumer'] = {'info': info, 'pageErrors': errs, 'size': [got.size, exp.size],
                               'independent_oracle_diff_px': sum(1 for i in range(0, len(e), 4) if g[i:i+4] != e[i:i+4]) if got.size == exp.size else 'size-mismatch',
                               'expected_visible_px': sum(1 for a in e[3::4] if a)}
            # wrong-crop control proves the oracle can fail (the earlier c_oracle.py defect)
            wrong = src.crop((c['x'] + 1, c['y'] + 1, c['x'] + 1 + fw, c['y'] + 1 + fh)).tobytes()      # control: 1px-shifted crop MUST differ
            OUT['consumer']['shifted_crop_control_diff_px'] = sum(1 for i in range(0, len(wrong), 4) if g[i:i+4] != wrong[i:i+4])
            OUT['consumer']['oracle_can_fail'] = OUT['consumer']['shifted_crop_control_diff_px'] > 0
        br.close()
for tag in ('shell159', 'chrome158'):
    OUT[tag].pop('pngBase64Natural', None); OUT[tag].pop('pngBase64Stored', None)
(WORK / 'c_demo_proto.json').write_text(json.dumps(OUT, indent=1)); print(json.dumps(OUT, indent=1))
bad = (not OUT['consumer']['oracle_can_fail']) or OUT['consumer']['independent_oracle_diff_px'] != 0 or OUT['consumer']['pageErrors'] or OUT['npm'] != [0, 0]
sys.exit(1 if bad else 0)
