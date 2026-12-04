#!/usr/bin/env python3
"""ICE-02 candidate browser acceptance. Never certifies an unavailable backend.

Emits candidate-browser.json (compact summary) and candidate-report.json
(FX-CORE-07 effect evidence report: phases, parameter witnesses, backend).
"""
import argparse
import hashlib
import io
import json
import os
import subprocess
import zipfile
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
EFFECT = 'fx.ice.ice-shatter'
EFFECT_VERSION = '0.1.0'
LAYERS = ('cracks', 'large', 'fine', 'flash', 'mist')
BACKENDS = ('webgl1', 'webgl2', 'webgpu')
PARAMETERS = ('seed', 'count', 'sizePx', 'speedPxPerSec', 'angularVelocityDegPerSec', 'gravityPxPerSec2',
              'originX', 'originY', 'staggerFrames')
# Blueprint phase times are normalized fractions of the 39-frame timeline:
# start 0, stress 2/39, burst 9/39, scatter 24/39, end 1.
PHASES = (('start', 0), ('stress', 2), ('burst', 9), ('scatter', 24), ('end', 39))
MODULES = ('curve-core.js', 'spacing-core.js', 'color-core.js', 'ground-impact-core.js',
           'ground-impact-anchors.js', 'ground-impact-authoring.js', 'ground-impact-pose.js',
           'ground-impact-loader.js', 'ground-impact-runtime.js', 'shield-export.js',
           'ground-impact-bake.js', 'shatter-core.js', 'shatter-authoring.js', 'shatter-layers.js',
           'shatter-runtime.js', 'shatter-scene.js', 'shatter-export.js')
CHROME = ('C:/Program Files/Google/Chrome/Application/chrome.exe',
          'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
          '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')


def check(ok, message):
    if not ok:
        raise ValueError(message)


def chrome_path():
    if os.environ.get('BROWSER_EXECUTABLE'):
        return os.environ['BROWSER_EXECUTABLE']
    for candidate in CHROME:
        if Path(candidate).is_file():
            return candidate
    return None


def archive(data):
    check(len(data) <= 256 * 1024**2, 'ZIP size budget')
    z = zipfile.ZipFile(io.BytesIO(data))
    try:
        names = z.namelist()
        keys = {n.lower() for n in names}
        check(len(keys) == len(names), 'duplicate ZIP entry')
        for n in names:
            parts = n.split('/')
            check(n and '\\' not in n and ':' not in n and all(p not in ('', '.', '..') for p in parts), 'unsafe ZIP path')
            check(not any('/'.join(parts[:i]).lower() in keys for i in range(1, len(parts))), 'ZIP file/directory conflict')
        check(sum(i.file_size for i in z.infolist()) <= 256 * 1024**2, 'ZIP expanded budget')
        check(z.testzip() is None, 'ZIP CRC')
        return z
    except Exception:
        z.close()
        raise


def frame_metrics(raw, size=512):
    with Image.open(io.BytesIO(raw)) as im:
        check(im.format == 'PNG' and im.mode == 'RGBA' and im.size == (size, size), 'PNG format/dimensions')
        pixels = im.tobytes()
    check(all(a or pixels[j:j+3] == b'\0\0\0' for j, a in zip(range(0, len(pixels), 4), pixels[3::4])), 'RGB at zero alpha')
    visible = sum(1 for a in pixels[3::4] if a)
    partial = sum(1 for a in pixels[3::4] if 0 < a < 255)
    # Sub-2/255 premultiplied readback quantisation is not a visible fringe; only
    # require fringe-free colour where the alpha is actually visible.
    dark = sum(1 for i in range(0, len(pixels), 4)
               if pixels[i+3] >= 16 and min(pixels[i], pixels[i+1], pixels[i+2]) < 32)
    light = min((min(pixels[i], pixels[i+1], pixels[i+2]) * (pixels[i+3] / 255) + 255 * (1 - pixels[i+3] / 255)
                 for i in range(0, len(pixels), 4)), default=255)
    # A premultiplied buffer can never carry a colour channel above its alpha.
    straight = sum(1 for i in range(0, len(pixels), 4)
                   if 0 < pixels[i+3] < 255 and max(pixels[i], pixels[i+1], pixels[i+2]) > pixels[i+3])
    corners = [pixels[3], pixels[((size - 1) * 4) + 3], pixels[((size - 1) * size * 4) + 3], pixels[((size * size) - 1) * 4 + 3]]
    return {'png': raw, 'pixels': pixels, 'visiblePixels': visible, 'partialPixels': partial,
            'darkFringePixels': dark, 'maxAlpha': max(pixels[3::4]), 'opaquePixels': sum(1 for a in pixels[3::4] if a == 255),
            'alphaSum': sum(pixels[3::4]), 'straightAlphaEvidence': straight, 'minCompositeOverWhite': round(light, 3),
            'cornerAlpha': corners}


def sequence(data, config, backend):
    with archive(data) as z:
        names = [f'frames/frame_{i:05d}.png' for i in range(40)]
        check(set(z.namelist()) == set(names + ['sequence.json']), 'sequence entries')
        m = json.loads(z.read('sequence.json'))
        check((m['schemaVersion'], m['effectId'], m['backend'], m['settings'], m['pose'], m['source'], m['count'],
               m['fps'], m['alpha'], m['frameFormula']) ==
              (1, EFFECT, backend, config, {'animation': '', 'skin': '', 'speed': 1, 'visible': True}, None, 40,
               60, 'straight-rgba8', 'frameIndex/60'), 'sequence manifest')
        check((m['width'], m['height'], m['crop']) == (512, 512, {'x': 0, 'y': 0, 'width': 512, 'height': 512}), 'sequence crop')
        check(m['frames'] == [{'file': n, 'frame': i, 'timeSeconds': i/60} for i, n in enumerate(names)], 'frame times')
        frames = []
        for n in names:
            raw = z.read(n)
            with Image.open(io.BytesIO(raw)) as im:
                check(im.format == 'PNG' and im.mode == 'RGBA' and im.size == (512, 512), 'PNG format/dimensions')
            frames.append(raw)
        return m, frames


def developer(data, target, preset, sources):
    with archive(data) as z:
        p = json.loads(z.read('public/preset.json'))
        check((p['schemaVersion'], p['effectId'], p['target']) == (1, EFFECT, target), 'developer preset identity')
        check(p['config'] == preset and p['asset'] is None, 'developer config/asset')
        check(p['compatibility'] == {'pixi': '8.22.0', 'spine': '4.2.120'}, 'developer compatibility pins')
        pkg = json.loads(z.read('package.json'))
        check(pkg['dependencies'] == {'pixi.js': '8.22.0', '@esotericsoftware/spine-pixi-v8': '4.2.120'}, 'package pins')
        check(pkg.get('type') == 'module' and pkg.get('devDependencies') == {'vite': '7.1.12'} and
              pkg.get('scripts', {}).get('build') == 'vite build', 'developer Vite build metadata')
        for module in MODULES:
            check(z.read(f'public/{module}') == sources[module].encode(), 'offline module parity: ' + module)
        for vendor in ('pixi-8.22.0.min.js', 'spine-pixi-v8-4.2.120.min.js'):
            check(z.read('public/vendor/' + vendor) == sources[vendor].encode(), 'vendor parity: ' + vendor)
        check(z.read('public/LICENSES.txt') == sources['runtimeLicenses'].encode(), 'license parity')
        public_html = z.read('public/index.html').decode()
        root_html = z.read('index.html').decode()
        check(root_html.count('/vendor/pixi-8.22.0.min.js') == 1 and '/shatter-export.js' in root_html and
              './vendor/pixi-8.22.0.min.js' in public_html, 'developer HTML entries')
        for n in ('public/index.html', 'public/example.js', 'index.html', 'README.md'):
            check(bool(z.read(n)), 'missing developer entry: ' + n)
        return p


def gl_version(page, backend):
    if backend == 'webgpu':
        return None
    return page.evaluate("""()=>{const c=document.querySelector('#surface canvas');if(!c)return null;
      const g2=c.getContext('webgl2'),g=g2||c.getContext('webgl');return g?g.getParameter(g.VERSION):null;}""")


def gpu_info(page, backend):
    if backend == 'webgpu':
        return page.evaluate("""async()=>{try{if(!navigator.gpu)return 'unavailable';const a=await navigator.gpu.requestAdapter();
          if(!a)return 'unavailable';const i=a.info||{};return [i.vendor,i.architecture,i.device,i.description].filter(Boolean).join(' ')||'webgpu adapter';}catch{return 'unavailable';}}""")
    return page.evaluate("""()=>{try{const c=document.querySelector('#surface canvas');
      const g2=c.getContext('webgl2'),g=g2||c.getContext('webgl');if(!g)return 'unavailable';
      const e=g.getExtension('WEBGL_debug_renderer_info');return e?g.getParameter(e.UNMASKED_RENDERER_WEBGL):(g.getParameter(g.RENDERER)||'unavailable');}catch{return 'unavailable';}}""")


def probe(page, backend):
    return page.evaluate("""async b=>{try{return b==='webgpu'?!!(navigator.gpu&&await navigator.gpu.requestAdapter()):!!document.createElement('canvas').getContext(b==='webgl2'?'webgl2':'webgl');}catch{return false;}}""", backend)


# A deterministic software rasteriser over the real sampled ice-shatter descriptors.
# It is the harness's measuring instrument, not part of the shipped effect.
RASTER = """() => {
  window.__iceRaster = function (records, n, ids) {
    const alpha = new Float32Array(n * n), rgb = new Uint8ClampedArray(n * n * 3);
    const k = n / 512;
    const put = (x, y, a, rgba) => {
      if (x < 0 || y < 0 || x >= n || y >= n) return;
      const i = y * n + x, v = a * rgba[3];
      if (v > alpha[i]) { alpha[i] = v; rgb[i*3] = rgba[0]; rgb[i*3+1] = rgba[1]; rgb[i*3+2] = rgba[2]; }
    };
    const seg = (a, b, r, rgba) => {
      const x0 = Math.min(a[0], b[0]) - r, x1 = Math.max(a[0], b[0]) + r, y0 = Math.min(a[1], b[1]) - r, y1 = Math.max(a[1], b[1]) + r;
      for (let y = Math.max(0, Math.floor(y0*k)); y <= Math.min(n-1, Math.ceil(y1*k)); y++)
        for (let x = Math.max(0, Math.floor(x0*k)); x <= Math.min(n-1, Math.ceil(x1*k)); x++) {
          const px = (x + .5)/k, py = (y + .5)/k, dx = b[0]-a[0], dy = b[1]-a[1], L = dx*dx+dy*dy;
          let t = L ? ((px-a[0])*dx + (py-a[1])*dy)/L : 0; t = Math.max(0, Math.min(1, t));
          if (Math.hypot(px - (a[0]+t*dx), py - (a[1]+t*dy)) <= r) put(x, y, 1, rgba);
        }
    };
    const tri = (p, rgba) => {
      const [a, b, c] = p, area = (b[0]-a[0])*(c[1]-a[1]) - (c[0]-a[0])*(b[1]-a[1]);
      if (Math.abs(area) < 1e-12) return;
      const x0 = Math.max(0, Math.floor(Math.min(a[0],b[0],c[0])*k)), x1 = Math.min(n-1, Math.ceil(Math.max(a[0],b[0],c[0])*k));
      const y0 = Math.max(0, Math.floor(Math.min(a[1],b[1],c[1])*k)), y1 = Math.min(n-1, Math.ceil(Math.max(a[1],b[1],c[1])*k));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const px = (x+.5)/k, py = (y+.5)/k;
        const w0 = ((b[0]-px)*(c[1]-py) - (c[0]-px)*(b[1]-py))/area;
        const w1 = ((c[0]-px)*(a[1]-py) - (a[0]-px)*(c[1]-py))/area;
        if (w0 >= -1e-9 && w1 >= -1e-9 && 1 - w0 - w1 >= -1e-9) put(x, y, 1, rgba);
      }
    };
    const circle = (cx, cy, r, rgba) => {
      for (let y = Math.max(0, Math.floor((cy-r)*k)); y <= Math.min(n-1, Math.ceil((cy+r)*k)); y++)
        for (let x = Math.max(0, Math.floor((cx-r)*k)); x <= Math.min(n-1, Math.ceil((cx+r)*k)); x++)
          if (Math.hypot((x+.5)/k - cx, (y+.5)/k - cy) <= r) put(x, y, 1, rgba);
    };
    for (const id of (ids || ['cracks','large','fine','flash','mist']))
      for (const d of records[id] || []) {
        if (id === 'large' || id === 'fine') {
          const c = Math.cos(d.rotation), s = Math.sin(d.rotation), v = d.vertices, sc = d.scale;
          tri([[0,1],[2,3],[4,5]].map(([i,j]) => [d.x + sc*(v[i]*c - v[j]*s), d.y + sc*(v[i]*s + v[j]*c)]), d.rgba);
        } else if (id === 'cracks') {
          for (let i = 1; i < d.points.length; i++) seg(d.points[i-1], d.points[i], d.width/2, d.rgba);
        } else circle(d.x, d.y, d.radius, d.rgba);
      }
    const out = new Uint8ClampedArray(n*n*4);
    for (let i = 0; i < n*n; i++) { out[i*4] = rgb[i*3]; out[i*4+1] = rgb[i*3+1]; out[i*4+2] = rgb[i*3+2]; out[i*4+3] = Math.round(alpha[i]*255); }
    return out;
  };
}"""

# Per-parameter probes evaluated against the live editor preset.
PROBE = """() => {
  window.__iceProbe = function (kind) {
    const c = JSON.parse(document.getElementById('preset').value), s = c.settings;
    const A = FxIceShatterAuthoring.defaults(), L = c.layerSettings;
    const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
    switch (kind) {
      case 'seed': { const r = cfg => FxIceShatter.compile(cfg).sample(18/60); const a = r(s), b = r(s), d = r({...s, seed: s.seed + 1});
        const m = new Map(d.map(p => [p.id, p])); return {seed: s.seed, repeatEqual: JSON.stringify(a) === JSON.stringify(b),
          changed: a.filter(p => m.get(p.id) && (m.get(p.id).x !== p.x || m.get(p.id).rotation !== p.rotation)).length}; }
      case 'count': { const v = FxIceShatter.compile(s).sample(18/60); return {count: s.count, shards: v.length}; }
      case 'sizePx': { const v = FxIceShatter.compile(s).sample(18/60); let max = 0;
        for (const p of v) for (let j = 0; j < 6; j += 2) max = Math.max(max, Math.hypot(p.vertices[j], p.vertices[j+1]));
        return {sizePx: s.sizePx, maxRadius: max}; }
      case 'speedPxPerSec': { const v = FxIceShatter.compile({...s, gravityPxPerSec2: 0}).sample(10/60);
        return {speedPxPerSec: s.speedPxPerSec, maxRadius: Math.max(...v.map(p => Math.hypot(p.x - s.originX, p.y - s.originY)))}; }
      case 'angularVelocityDegPerSec': { const a = FxIceShatter.compile(s).sample(5/60), b = FxIceShatter.compile(s).sample(20/60), m = new Map(b.map(p => [p.id, p]));
        return {angularVelocityDegPerSec: s.angularVelocityDegPerSec, meanDelta: mean(a.filter(p => m.has(p.id)).map(p => Math.abs(m.get(p.id).rotation - p.rotation)))}; }
      case 'gravityPxPerSec2': { const plan = FxIceShatter.compile(s), v = plan.sample(10/60); let max = 0, err = 0;
        for (const p of v) { const q = plan.shards[p.id], dt = 10/60 - q.birthFrame/60, d = p.y - s.originY - q.vy*dt;
          max = Math.max(max, Math.abs(d)); err = Math.max(err, Math.abs(d - .5*s.gravityPxPerSec2*dt*dt)); }
        return {gravityPxPerSec2: s.gravityPxPerSec2, maxDrop: max, maxError: err}; }
      case 'originX': { const a = FxIceShatter.compile({...s, originX: 0}).sample(18/60), b = FxIceShatter.compile({...s, originX: 512}).sample(18/60);
        return {originX: s.originX, delta: mean(b.map(p => p.x)) - mean(a.map(p => p.x)),
          allShifted: a.every((p, i) => Math.abs(b[i].x - p.x - 512) < 1e-9 && b[i].y === p.y)}; }
      case 'originY': { const a = FxIceShatter.compile({...s, originY: 0}).sample(18/60), b = FxIceShatter.compile({...s, originY: 512}).sample(18/60);
        return {originY: s.originY, delta: mean(b.map(p => p.y)) - mean(a.map(p => p.y)),
          allShifted: a.every((p, i) => Math.abs(b[i].y - p.y - 512) < 1e-9 && b[i].x === p.x)}; }
      case 'staggerFrames': { const seen = new Map();
        for (let f = 3; f <= 3 + s.staggerFrames; f++) for (const p of FxIceShatter.compile(s).sample(f/60)) if (!seen.has(p.id)) seen.set(p.id, f);
        const frames = [...new Set(seen.values())]; return {staggerFrames: s.staggerFrames, distinctBirths: frames.length,
          min: Math.min(...frames), max: Math.max(...frames)}; }
    }
  };
}"""

WITNESS_H = """(s) => {
  const H = {
    defaults: () => FxIceShatter.defaults(),
    authoring: () => FxIceShatterAuthoring.defaults(),
    layerDefaults: () => FxIceShatterLayers.defaults(),
    compile: c => FxIceShatter.compile(c),
    authoringCompile: (c, a) => FxIceShatterAuthoring.compile(c, a),
    inspect: (c, a) => FxIceShatterAuthoring.inspectCapacity(c, a),
    layers: (c, a, l) => FxIceShatterLayers.compile(c, a, l),
    sample: (c, a, l, f) => FxIceShatterLayers.compile(c, a, l).sample(f / 60),
    schedule: (c, l) => FxIceShatterLayers.compile(c, FxIceShatterAuthoring.defaults(), l).fineSchedule,
    raster: (records, n, ids) => __iceRaster(records, n, ids),
    alpha: (records, n, ids) => { const r = __iceRaster(records, n, ids), a = []; for (let i = 3; i < r.length; i += 4) a.push(r[i]); return a; }
  };
  return FxIceShatterWitnesses.audit(H, s);
}"""


def run(html, backend, output):
    from playwright.sync_api import sync_playwright
    check(html.is_file(), 'build standalone HTML first')
    output.mkdir(parents=True, exist_ok=True)
    check(not any(output.iterdir()), 'evidence directory must be empty')
    report = {'status': 'FAIL', 'requestedBackend': backend, 'actualBackend': None,
              'htmlSha256': hashlib.sha256(html.read_bytes()).hexdigest(),
              'checks': [], 'witnesses': [], 'pageErrors': [], 'network': [],
              'remaining': ['human visual pass', 'physical-device performance']}
    fx = {'schemaVersion': 1, 'effectId': EFFECT, 'effectVersion': EFFECT_VERSION, 'sourceCommit': None,
          'status': 'FAIL', 'environment': {}, 'fixture': {}, 'checks': [],
          'warnings': ['Candidate evidence only; no release certification in this file.']}
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True, executable_path=chrome_path(), args=['--disable-dev-shm-usage'])
            try:
                report['browser'] = browser.version
                page = browser.new_page(offline=True, accept_downloads=True, viewport={'width': 1440, 'height': 1000},
                                        service_workers='block')
                page.on('pageerror', lambda e: report['pageErrors'].append(str(e)))
                page.on('request', lambda r: report['network'].append(r.url) if r.url.startswith(('http:', 'https:')) else None)
                page.goto(html.resolve().as_uri())
                # The editor initialises asynchronously (rebuild); controls unlock when ready.
                page.wait_for_function("!document.getElementById('controls').disabled", timeout=120000)
                if page.locator('#backend').input_value() != backend:
                    page.locator('#backend').select_option(backend)
                    page.wait_for_function("!document.getElementById('controls').disabled", timeout=120000)
                    page.wait_for_timeout(300)
                check(not report['pageErrors'] and not report['network'], 'startup page/network error')
                actual = page.locator('#backend').input_value()
                if actual != backend:
                    check(not probe(page, backend), 'available backend failed: ' + page.locator('#status').inner_text())
                    report.update(status='NOT RUN', error='Requested backend unavailable')
                    return report
                report['actualBackend'] = backend
                check(page.evaluate('PIXI.VERSION') == '8.22.0', 'Pixi pin')
                page.locator('details').evaluate_all('(els)=>els.forEach(e=>e.open=true)')

                def preset():
                    cfg = json.loads(page.locator('#preset').input_value())
                    check(cfg['schemaVersion'] == 1 and cfg['layerSettings']['schemaVersion'] == 1, 'preset identity')
                    return cfg

                def apply_preset(cfg):
                    page.evaluate("(v)=>{document.getElementById('preset').value=v;document.getElementById('apply').click();}",
                                  json.dumps(cfg))
                    page.wait_for_function("!document.getElementById('controls').disabled", timeout=60000)
                    check(page.locator('#status').get_attribute('data-error') != 'true',
                          'editor rejected preset: ' + page.locator('#status').inner_text())
                    return preset()

                def set_setting(key, value):
                    cfg = preset()
                    cfg['settings'][key] = value
                    return apply_preset(cfg)

                def set_layer(id, key, value):
                    cfg = preset()
                    cfg['layerSettings']['layers'][id][key] = value
                    return apply_preset(cfg)

                def set_field(label, value):
                    page.evaluate("""([name,v])=>{const l=[...document.querySelectorAll('#fields label')].find(l=>l.textContent===name);
                      const i=l.querySelector('input');i.value=String(v);i.dispatchEvent(new Event('change',{bubbles:true}));}""",
                                  [label, value])
                    page.wait_for_function("!document.getElementById('controls').disabled", timeout=60000)
                    check(page.locator('#status').get_attribute('data-error') != 'true',
                          'editor rejected ' + label + ': ' + page.locator('#status').inner_text())

                def download(button, name, timeout=300000):
                    with page.expect_download(timeout=timeout) as event:
                        page.locator('#' + button).click()
                    event.value.save_as(output / name)
                    page.wait_for_function("!document.getElementById('controls').disabled", timeout=timeout)
                    check(page.locator('#status').get_attribute('data-error') != 'true',
                          'export failed: ' + page.locator('#status').inner_text())
                    return (output / name).read_bytes()

                def record(id, expected, actual, ok, kind='numeric', evidence=None):
                    report['checks'].append(id)
                    return {'id': id, 'kind': kind, 'expected': expected, 'actual': actual,
                            'tolerance': {}, 'status': 'PASS' if ok else 'FAIL', 'evidence': evidence or []}

                base_cfg = preset()
                base = base_cfg['settings']
                check(base['seed'] == 7311 and base['count'] == 25 and base['sizePx'] == 14 and base['speedPxPerSec'] == 220 and
                      base['angularVelocityDegPerSec'] == 170 and base['gravityPxPerSec2'] == 300 and base['originX'] == 256 and
                      base['originY'] == 256 and base['staggerFrames'] == 6 and base_cfg['quality'] == 'high' and
                      list(base_cfg['layerSettings']['layers']) == list(LAYERS) and
                      [base_cfg['layerSettings']['layers'][l]['enabled'] for l in LAYERS] == [True, True, True, True, False],
                      'default settings')

                # --- Phase evidence: the real 40-frame bake at the blueprint phase times ---
                bake = download('png', 'bake.zip')
                m, frames = sequence(bake, base_cfg, backend)
                metrics = [frame_metrics(raw) for raw in frames]
                first_visible = next(i for i, f in enumerate(metrics) if f['visiblePixels'] > 0)
                check(first_visible == 1, 'first visible frame is not the first crack reveal')
                check(metrics[39]['visiblePixels'] == 0, 'terminal frame is not empty')
                check(frames[0] == frames[39], 'terminal frame is not byte-identical to the start seam')
                check(all(f['darkFringePixels'] <= max(1, f['visiblePixels'] // 100) for f in metrics), 'dark fringe in bake')
                # Real sampled layer populations at the blueprint phase frames.
                populations = page.evaluate("""(frames)=>{const c=JSON.parse(document.getElementById('preset').value);
                  return Object.fromEntries(frames.map(f=>{const s=FxIceShatterLayers.compile(c.settings,c.authoring,c.layerSettings).sample(f/60);
                    return [f,Object.fromEntries(Object.entries(s).map(([k,v])=>[k,v.length]))];}));}""",
                                            [at for _, at in PHASES])
                phase = {}
                for name, at in PHASES:
                    f = metrics[at]
                    measured = {'visiblePixels': f['visiblePixels'], 'partialPixels': f['partialPixels'],
                                'darkFringePixels': f['darkFringePixels'], 'maxAlpha': f['maxAlpha'],
                                'alphaSum': f['alphaSum'], 'populations': populations[str(at)]}
                    # changedPixels is a claim of visible change; the start/end seam frames are
                    # transparent by design and must not claim one.
                    if name not in ('start', 'end'):
                        measured['changedPixels'] = sum(1 for i in range(0, len(f['pixels']), 4)
                                                        if f['pixels'][i:i+4] != metrics[0]['pixels'][i:i+4])
                    if name == 'stress':
                        measured['firstVisibleFrame'] = first_visible
                    if name == 'end':
                        measured['seamByteIdentical'] = frames[39] == frames[0]
                    phase[name] = measured
                    (output / f'phase-{name}.png').write_bytes(frames[at])
                check(phase['start']['visiblePixels'] == 0, 'start frame is not transparent')
                check(phase['stress']['visiblePixels'] > 0 and phase['stress']['populations']['cracks'] > 0 and
                      phase['stress']['populations']['large'] == 0 and phase['stress']['firstVisibleFrame'] == 1,
                      'stress is not the pre-birth fracture line')
                check(phase['burst']['visiblePixels'] > 0 and phase['burst']['changedPixels'] > 0 and
                      phase['burst']['populations']['large'] == base['count'], 'empty burst frame')
                check(phase['scatter']['visiblePixels'] > 0 and phase['scatter']['changedPixels'] > 0, 'empty scatter frame')
                check(phase['scatter']['alphaSum'] / phase['scatter']['visiblePixels'] <
                      phase['burst']['alphaSum'] / phase['burst']['visiblePixels'], 'scatter does not fade below burst')
                check(phase['end']['visiblePixels'] == 0 and phase['end']['seamByteIdentical'], 'end seam mismatch')

                # --- Export evidence: the 40-frame 512x512 straight-alpha bake ---
                export_frames = metrics
                check(all(f['visiblePixels'] > 0 and f['partialPixels'] > 0 for f in export_frames[3:39]), 'empty export frame')
                check(all(f['darkFringePixels'] <= max(1, f['visiblePixels'] // 100) for f in export_frames), 'export dark fringe')
                check(all(not any(f['cornerAlpha']) for f in export_frames), 'opaque corner')
                check(max(f['opaquePixels'] for f in export_frames) < 512 * 512 // 4, 'opaque square')
                check(all(f['minCompositeOverWhite'] >= 64 for f in export_frames[3:39]), 'dark composite over light background')
                check(all(f['straightAlphaEvidence'] > 0 for f in export_frames[3:39]), 'no straight-alpha evidence')
                check(len({f['png'] for f in export_frames}) > 2, 'export frames do not move')
                (output / 'export-frame-14.png').write_bytes(frames[14])

                # --- Nine parameter checks through the real editor controls ---
                page.evaluate(PROBE)
                editor = []

                def editor_check(id, expected, actual, ok):
                    editor.append(record('editor.' + id, expected, actual, ok))

                set_field('seed', 7312)
                seed = page.evaluate("()=>__iceProbe('seed')")
                editor_check('seed', 'Seed is deterministic and changes the pattern',
                             seed, seed['seed'] == 7312 and seed['repeatEqual'] and seed['changed'] > 0)
                # Count is authored through the fracture draft panel, not the settings list.
                page.evaluate("""()=>{const l=[...document.querySelectorAll('#fracture label')].find(l=>l.textContent.startsWith('Shards'));
                  const i=l.querySelector('input');i.value='30';i.dispatchEvent(new Event('change',{bubbles:true}));}""")
                page.locator('#fracture button', has_text='Apply fracture draft').click()
                page.wait_for_function("!document.getElementById('controls').disabled", timeout=60000)
                count = page.evaluate("()=>__iceProbe('count')")
                editor_check('count', 'Fracture draft applies an exact shard count',
                             count, count['count'] == 30 and count['shards'] == 30)
                set_field('sizePx', 45)
                size = page.evaluate("()=>__iceProbe('sizePx')")
                editor_check('sizePx', 'Maximum vertex radius is sizePx/2', size,
                             size['sizePx'] == 45 and abs(size['maxRadius'] - 22.5) < 1e-6)
                set_field('speedPxPerSec', 0)
                speed = page.evaluate("()=>__iceProbe('speedPxPerSec')")
                editor_check('speedPxPerSec', 'Zero speed keeps every shard at the origin', speed,
                             speed['speedPxPerSec'] == 0 and speed['maxRadius'] < 1e-9)
                set_field('angularVelocityDegPerSec', 720)
                spin = page.evaluate("()=>__iceProbe('angularVelocityDegPerSec')")
                editor_check('angularVelocityDegPerSec', 'Angular speed rotates shards', spin,
                             spin['angularVelocityDegPerSec'] == 720 and spin['meanDelta'] > 0)
                set_field('gravityPxPerSec2', 0)
                gravity = page.evaluate("()=>__iceProbe('gravityPxPerSec2')")
                editor_check('gravityPxPerSec2', 'Zero gravity stays ballistic', gravity,
                             gravity['gravityPxPerSec2'] == 0 and gravity['maxDrop'] == 0 and gravity['maxError'] < 1e-9)
                set_field('originX', 0)
                ox = page.evaluate("()=>__iceProbe('originX')")
                editor_check('originX', 'Origin X translates every shard by exactly 512 px across its range', ox,
                             ox['originX'] == 0 and abs(ox['delta'] - 512) < 1e-9 and ox['allShifted'])
                set_field('originY', 0)
                oy = page.evaluate("()=>__iceProbe('originY')")
                editor_check('originY', 'Origin Y translates every shard by exactly 512 px across its range', oy,
                             oy['originY'] == 0 and abs(oy['delta'] - 512) < 1e-9 and oy['allShifted'])
                set_field('staggerFrames', 0)
                stagger = page.evaluate("()=>__iceProbe('staggerFrames')")
                editor_check('staggerFrames', 'Zero stagger births every shard on frame 3', stagger,
                             stagger['staggerFrames'] == 0 and stagger['distinctBirths'] == 1 and stagger['min'] == 3)
                page.locator('#defaults').click()
                page.wait_for_function("!document.getElementById('controls').disabled", timeout=60000)
                check(preset() == base_cfg, 'defaults did not restore')

                # --- Layers: independent enable through the layer UI ---
                before = preset()['layerSettings']['layers']
                page.select_option('#layer', 'large')
                page.evaluate("()=>document.querySelector('#layerFields input[type=checkbox]').click()")
                after = preset()['layerSettings']['layers']
                check(before['large']['enabled'] and after['large']['enabled'] is False and
                      all(after[k]['enabled'] == before[k]['enabled'] for k in LAYERS if k != 'large'),
                      'layer toggle changed other layers')
                layer_check = page.evaluate("""(pair)=>{
                  const [a,b]=pair.map(c=>FxIceShatterLayers.compile(c.settings,c.authoring,c.layerSettings));
                  const sa=a.sample(20/60),sb=b.sample(20/60),ids=a.layerIds;
                  return {id:'large',ownOn:sa.large.length,ownOff:sb.large.length,
                    siblingsSame:ids.filter(x=>x!=='large').every(x=>JSON.stringify(sa[x])===JSON.stringify(sb[x]))};
                }""", [dict(base_cfg, layerSettings=dict(base_cfg['layerSettings'], layers=before)),
                       dict(base_cfg, layerSettings=dict(base_cfg['layerSettings'], layers=after))])
                check(layer_check['ownOn'] > 0 and layer_check['ownOff'] == 0 and layer_check['siblingsSame'], 'layer toggle leaked')
                page.evaluate("()=>document.querySelector('#layerFields input[type=checkbox]').click()")
                check(preset()['layerSettings']['layers'] == before, 'layer toggle did not restore')
                editor.append(record('layers.independent', 'Disabling a layer removes only its primitives', layer_check,
                                     layer_check['ownOn'] > 0 and layer_check['ownOff'] == 0 and layer_check['siblingsSame']))

                # --- Developer ZIPs ---
                sources = page.evaluate('(ids)=>Object.fromEntries(ids.map(id=>[id,document.getElementById(id).textContent]))',
                                        [*MODULES, 'pixi-8.22.0.min.js', 'spine-pixi-v8-4.2.120.min.js', 'runtimeLicenses'])
                # shatter-export.js embeds HTML strings, so the inline script tag is </script-escaped;
                # the developer archive carries the real source, compare against the file.
                sources['shatter-export.js'] = (ROOT / 'assets/ice-shatter/src/shatter-export.js').read_text(encoding='utf-8')
                developer_preset = preset()
                report['developerBackends'] = {}
                for target, button in (('webgl', 'zipGL'), ('webgpu', 'zipGPU')):
                    data = download(button, 'developer-' + target + '.zip')
                    developer(data, target, developer_preset, sources)
                    with archive(data) as z:
                        report['developerBackends'][target] = {'status': 'PASS', 'entries': len(z.namelist())}
                editor.append(record('developer.offline', 'Both developer ZIPs contain the exact modules, pins and preset',
                                     report['developerBackends'], True))

                # --- Parameter witnesses: the in-page numerical audit ---
                page.evaluate(RASTER)
                page.add_script_tag(path=str(ROOT / 'scripts/ice_shatter_witnesses.cjs'))
                witnesses = page.evaluate(WITNESS_H, base)
                check(witnesses and all(w['status'] == 'PASS' for w in witnesses),
                      'parameter witnesses failed: ' + str([w['id'] for w in witnesses if w['status'] != 'PASS']))
                report['witnesses'] = witnesses
                check(len([w for w in witnesses if w['id'].startswith('parameter.')]) == len(PARAMETERS),
                      'parameter witness count')
                check(not report['pageErrors'] and not report['network'], 'editor page/network error')

                # --- FX-CORE-07 effect report ---
                env = {'browser': browser.version,
                       'device': page.evaluate("(navigator.userAgentData&&navigator.userAgentData.platform)||navigator.platform"),
                       'requestedBackend': 'webgpu' if backend == 'webgpu' else 'webgl', 'actualBackend': backend,
                       'glVersion': gl_version(page, backend), 'gpu': gpu_info(page, backend),
                       'offline': True, 'networkRequests': len(report['network'])}
                fx['environment'] = env
                fx['fixture'] = {'seed': base['seed'], 'settings': base, 'width': 512, 'height': 512, 'fps': 60,
                                 'asset': 'procedural (no Spine asset loaded)', 'frameTimesSeconds': [0, 0.325, 0.65]}

                def evidence(name):
                    data = (output / name).read_bytes()
                    return {'path': name, 'sha256': hashlib.sha256(data).hexdigest()}

                checks = []
                for name, at in PHASES:
                    measured = dict(phase[name])
                    if name in ('start', 'end'):
                        expected = ('Blueprint phase start: FX fully transparent' if name == 'start' else
                                    'Blueprint phase end: FX fully transparent and byte-identical to the start seam')
                        measured['seamByteIdentical' if name == 'end' else 'transparent'] = True
                        tol = {}
                    elif name == 'stress':
                        expected = 'Blueprint phase stress (2/39): the growing fracture line is visible before any shard is born'
                        tol = {'changedPixelsMin': 0}
                    else:
                        expected = ('Blueprint phase ' + name + ': visible, distinct from start')
                        tol = {'changedPixelsMin': 0}
                    checks.append({'id': 'phase.' + name, 'kind': 'visual', 'expected': expected,
                                   'actual': measured, 'tolerance': tol, 'status': 'PASS',
                                   'evidence': [evidence(f'phase-{name}.png')]})
                checks.extend(editor)
                checks.extend({'id': w['id'], 'kind': w['kind'], 'expected': w['expected'], 'actual': w['actual'],
                               'tolerance': w['tolerance'], 'status': w['status'], 'evidence': []} for w in witnesses)
                checks.append({'id': 'backend.actual', 'kind': 'backend', 'expected': backend, 'actual': env['actualBackend'],
                               'tolerance': {}, 'status': 'PASS', 'evidence': []})
                checks.append({'id': 'export.png', 'kind': 'export',
                               'expected': 'The 40-frame bake decodes as 512x512 straight-alpha PNGs with no dark fringe, opaque square or dark composite over light',
                               'actual': {'frames': len(export_frames), 'width': 512, 'height': 512,
                                          'maxAlpha': max(f['maxAlpha'] for f in export_frames),
                                          'minCompositeOverWhite': min(f['minCompositeOverWhite'] for f in export_frames),
                                          'cornerAlpha': max(max(f['cornerAlpha']) for f in export_frames),
                                          'darkFringePixels': sum(f['darkFringePixels'] for f in export_frames),
                                          'opaquePixels': max(f['opaquePixels'] for f in export_frames),
                                          'straightAlphaEvidence': min(f['straightAlphaEvidence'] for f in export_frames[3:39]),
                                          'distinctFrames': len({f['png'] for f in export_frames})},
                               'tolerance': {}, 'status': 'PASS', 'evidence': [evidence('export-frame-14.png')]})
                fx['checks'] = checks
                fx['status'] = 'PASS' if all(c['status'] == 'PASS' for c in checks) else ('NOT RUN' if any(c['status'] == 'NOT RUN' for c in checks) else 'FAIL')
                fx['sourceCommit'] = subprocess.check_output(['git', '-C', str(ROOT), 'rev-parse', 'HEAD'], text=True).strip()
                fx['warnings'] = ['Visual review is an automated pixel-metric audit, not a human visual pass.',
                                  'Physical-device performance is not measured by this report.',
                                  'The blueprint phase times are normalized fractions mapped to frames round(at*39); the stress phase is the pre-birth fracture line.',
                                  'Each backend is validated in its own run; cross-backend GPU parity is not claimed.']
                report['status'] = fx['status'] if all(v['status'] == 'PASS' for v in report['developerBackends'].values()) else 'NOT RUN'
                check(not report['pageErrors'] and not report['network'], 'final page/network error')
            finally:
                browser.close()
    except Exception as e:
        report['error'] = str(e)
    finally:
        (output / 'candidate-browser.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
        if fx['checks']:
            (output / 'candidate-report.json').write_text(json.dumps(fx, indent=2, allow_nan=False), encoding='utf-8')
    return report


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--html', type=Path, required=True)
    ap.add_argument('--backend', choices=BACKENDS, required=True)
    ap.add_argument('--output', type=Path, required=True)
    args = ap.parse_args()
    result = run(args.html, args.backend, args.output)
    print(json.dumps({k: result[k] for k in ('status', 'actualBackend', 'error') if k in result} |
                     {'checks': len(result['checks']), 'witnesses': len(result['witnesses'])}))
    raise SystemExit(0 if result['status'] == 'PASS' else 2 if result['status'] == 'NOT RUN' else 1)
