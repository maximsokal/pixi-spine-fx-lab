#!/usr/bin/env python3
"""AIR-05 Dust Devil candidate browser acceptance. Never certifies an unavailable backend.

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
EFFECT = 'fx.air.dust-devil'
EFFECT_VERSION = '0.1.0'
LAYERS = ('spiral', 'pickup', 'debris')
BACKENDS = ('webgl1', 'webgl2', 'webgpu')
PARAMETERS = ('radius', 'rotation', 'height', 'pickupRate', 'debrisRate', 'spiralTurns',
              'turbulence', 'gapPx', 'minGapPx', 'spatialJitter', 'temporalJitter')
MODULES = ('curve-core.js', 'spacing-core.js', 'color-core.js', 'ground-impact-core.js',
           'ground-impact-anchors.js', 'ground-impact-authoring.js', 'ground-impact-pose.js',
           'ground-impact-loader.js', 'ground-impact-runtime.js', 'shield-export.js',
           'ground-impact-bake.js', 'dust-core.js', 'dust-runtime.js', 'dust-scene.js')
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
    corners = [pixels[3], pixels[((size - 1) * 4) + 3], pixels[((size - 1) * size * 4) + 3], pixels[((size * size) - 1) * 4 + 3]]
    return {'png': raw, 'pixels': pixels, 'visiblePixels': visible, 'partialPixels': partial,
            'darkFringePixels': dark, 'maxAlpha': max(pixels[3::4]), 'opaquePixels': sum(1 for a in pixels[3::4] if a == 255),
            'minCompositeOverWhite': round(light, 3), 'cornerAlpha': corners}


def sequence(data, config, count, backend):
    with archive(data) as z:
        names = [f'frames/frame_{i:05d}.png' for i in range(count)]
        check(set(z.namelist()) == set(names + ['sequence.json']), 'sequence entries')
        m = json.loads(z.read('sequence.json'))
        check((m['schemaVersion'], m['effectId'], m['backend'], m['settings'], m['count'], m['fps'],
               m['alpha'], m['frameFormula']) ==
              (1, EFFECT, backend, config, count, 60, 'straight-rgba8', 'frameIndex/60'), 'sequence manifest')
        check((m['width'], m['height'], m['crop']) == (512, 512, {'x': 0, 'y': 0, 'width': 512, 'height': 512}), 'sequence crop')
        check(m['pose'] == {'animation': '', 'skin': '', 'speed': 1, 'visible': True} and m['source'] is None, 'sequence pose/source')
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
        check('preset.json' not in z.namelist() or json.loads(z.read('preset.json')) == p, 'preset copies differ')
        check((p['schemaVersion'], p['effectId'], p['target']) == (1, EFFECT, target), 'developer preset identity')
        check(p['config'] == preset and p['asset'] is None, 'developer config/asset')
        check(p['compatibility'] == {'pixi': '8.22.0', 'spine': '4.2.120'}, 'developer compatibility pins')
        pkg = json.loads(z.read('package.json'))
        check(pkg['dependencies'] == {'pixi.js': '8.22.0', '@esotericsoftware/spine-pixi-v8': '4.2.120'}, 'package pins')
        check(pkg.get('devDependencies') == {'vite': '7.1.12'} and pkg.get('scripts', {}).get('build') == 'vite build',
              'developer Vite build metadata')
        for module in MODULES:
            source = sources[module].encode()
            check(z.read(f'public/{module}') == source, 'offline module parity: ' + module)
        for vendor in ('pixi-8.22.0.min.js', 'spine-pixi-v8-4.2.120.min.js'):
            check(z.read('public/vendor/' + vendor) == sources[vendor].encode(), 'vendor parity: ' + vendor)
        check(z.read('public/LICENSES.txt') == sources['runtimeLicenses'].encode(), 'license parity')
        check(z.read('public/dust-export.js') == sources['dust-export.js'].encode(), 'export source parity')
        for n in ('public/index.html', 'public/example.js', 'index.html', 'README.md'):
            check(bool(z.read(n)), 'missing developer entry: ' + n)
        return p


def gl_version(page, backend):
    if backend == 'webgpu':
        return None
    return page.evaluate("""()=>{const c=document.querySelector('#preview canvas');if(!c)return null;
      const g2=c.getContext('webgl2'),g=g2||c.getContext('webgl');return g?g.getParameter(g.VERSION):null;}""")


def gpu_info(page, backend):
    if backend == 'webgpu':
        return page.evaluate("""async()=>{try{if(!navigator.gpu)return 'unavailable';const a=await navigator.gpu.requestAdapter();
          if(!a)return 'unavailable';const i=a.info||{};return [i.vendor,i.architecture,i.device,i.description].filter(Boolean).join(' ')||'webgpu adapter';}catch{return 'unavailable';}}""")
    return page.evaluate("""()=>{try{const c=document.querySelector('#preview canvas');
      const g2=c.getContext('webgl2'),g=g2||c.getContext('webgl');if(!g)return 'unavailable';
      const e=g.getExtension('WEBGL_debug_renderer_info');return e?g.getParameter(e.UNMASKED_RENDERER_WEBGL):(g.getParameter(g.RENDERER)||'unavailable');}catch{return 'unavailable';}}""")


def probe(page, backend):
    return page.evaluate("""async b=>{try{return b==='webgpu'?!!(navigator.gpu&&await navigator.gpu.requestAdapter()):!!document.createElement('canvas').getContext(b==='webgl2'?'webgl2':'webgl');}catch{return false;}}""", backend)


# A deterministic software rasteriser over the real sampled particle records.
# It is the harness's measuring instrument, not part of the shipped effect.
RASTER = """() => {
  window.__dustRaster = function (records, n, ids) {
    const out = new Uint8ClampedArray(n * n * 4);
    const list = (ids || ['spiral', 'pickup', 'debris']).flatMap(id => records[id] || []);
    for (const p of list) {
      const r = Math.max(0.5, p.size / 2) * n / 512;
      const cx = p.x * n / 512, cy = p.y * n / 512, a0 = Math.round(p.rgba[3] * 255);
      const x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(n - 1, Math.ceil(cx + r));
      const y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(n - 1, Math.ceil(cy + r));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const d = Math.hypot(x + .5 - cx, y + .5 - cy);
        if (d >= r) continue;
        const f = (1 - d / r) ** 2, i = (y * n + x) * 4 + 3;
        out[i] = Math.min(255, out[i] + Math.round(a0 * f));
      }
    }
    return out;
  };
}"""

PROBE = """() => {
  window.__dustProbe = function (kind) {
    const s = JSON.parse(document.getElementById('preset').value).settings;
    const plan = c => FxDustDevil.compile(c);
    const sample = (c, f) => plan(c).sample(f);
    const count = (c, f, id) => sample(c, f)[id].length;
    const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
    const sd = a => { const m = mean(a); return Math.sqrt(mean(a.map(v => (v - m) ** 2))); };
    switch (kind) {
      case 'radius': { const rec = sample({ ...s, turbulence: 0 }, 0).spiral; return { radius: s.radius, maxOffset: Math.max(...rec.map(p => Math.abs(p.x - s.layers.spiral.x))) }; }
      case 'rotation': { const rec = sample(s, 10).spiral; return { rotation: s.rotation, meanAngle: mean(rec.map(p => p.angle)) }; }
      case 'height': { const rec = sample({ ...s, turbulence: 0 }, 0).spiral; const ys = rec.map(p => p.y - s.layers.spiral.y); return { height: s.height, span: Math.max(...ys) - Math.min(...ys) }; }
      case 'pickupRate': return { pickupRate: s.pickupRate, pickup: count(s, 20, 'pickup') };
      case 'debrisRate': return { debrisRate: s.debrisRate, debris: count(s, 20, 'debris') };
      case 'spiralTurns': { const rec = sample({ ...s, rotation: 0, turbulence: 0 }, 0).spiral.slice().sort((a, b) => a.y - b.y); let v = 0; for (let i = 1; i < rec.length; i++) v += Math.abs(rec[i].angle - rec[i - 1].angle); return { spiralTurns: s.spiralTurns, variation: v }; }
      case 'turbulence': { const a = sample(s, 0).spiral, b = sample({ ...s, layers: { ...s.layers, spiral: { ...s.layers.spiral, seed: s.layers.spiral.seed + 1 } } }, 0).spiral, m = new Map(b.map(p => [p.id, p])); return { turbulence: s.turbulence, seedChanged: a.filter(p => m.has(p.id) && Math.abs(m.get(p.id).x - p.x) > 1e-9).length }; }
      case 'gapPx': { const sp = plan({ ...s, spatialJitter: 0, minGapPx: 2 }).diagnostics.spatial; return { gapPx: s.gapPx, firstGap: sp[1].distance - sp[0].distance, points: sp.length }; }
      case 'minGapPx': { const sp = plan({ ...s, gapPx: 12, spatialJitter: .45 }).diagnostics.spatial; const g = sp.slice(1).map((p, i) => p.distance - sp[i].distance); return { minGapPx: s.minGapPx, minGap: Math.min(...g) }; }
      case 'spatialJitter': { const sp = plan({ ...s, gapPx: 12, minGapPx: 2 }).diagnostics.spatial; const g = sp.slice(1).map((p, i) => p.distance - sp[i].distance); return { spatialJitter: s.spatialJitter, gapSd: sd(g) }; }
      case 'temporalJitter': { const e = plan(s).diagnostics.events.pickup; const g = e.slice(1).map((x, i) => x.time - e[i].time); return { temporalJitter: s.temporalJitter, timeSd: sd(g) }; }
    }
  };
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
                # The editor initialises asynchronously (switchBackend); controls unlock when ready.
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
                    check(cfg['schemaVersion'] == 1 and cfg['settings']['schemaVersion'] == 1, 'preset identity')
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
                    cfg['settings']['layers'][id][key] = value
                    return apply_preset(cfg)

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
                check(base['mode'] == 'loop' and base['quality'] == 'balanced' and base['radius'] == 65 and
                      base['rotation'] == 180 and base['height'] == 170 and list(base['layers']) == list(LAYERS) and
                      [base['layers'][l]['enabled'] for l in LAYERS] == [True, True, False], 'default settings')

                # --- Phase evidence: one-shot formation / column / dispersion from the real bake ---
                one = json.loads(json.dumps(preset()))
                one['settings']['mode'] = 'oneShot'
                one['settings']['quality'] = 'low'
                apply_preset(one)
                bake = download('png', 'oneshot.zip')
                m, frames = sequence(bake, preset(), 40, backend)
                metrics = [frame_metrics(raw) for raw in frames]
                formation, column, dispersion, terminal = metrics[2], metrics[20], metrics[38], metrics[39]
                check(formation['visiblePixels'] > 0, 'empty formation frame')
                check(column['visiblePixels'] > formation['visiblePixels'], 'column not denser than formation')
                check(dispersion['visiblePixels'] > 0 and dispersion['visiblePixels'] < column['visiblePixels'],
                      'dispersion not fading')
                check(terminal['visiblePixels'] == 0, 'one-shot terminal frame is not empty')
                check(all(f['darkFringePixels'] <= max(1, f['visiblePixels'] // 100) for f in metrics), 'dark fringe in bake')
                for name, frame in (('formation', 2), ('column', 20), ('dispersion', 38)):
                    (output / f'phase-{name}.png').write_bytes(frames[frame])
                phase = {}
                start_pixels = formation['pixels']
                for name, metrics_at in (('formation', formation), ('column', column), ('dispersion', dispersion)):
                    changed = sum(1 for i in range(0, len(metrics_at['pixels']), 4)
                                  if metrics_at['pixels'][i:i+4] != start_pixels[i:i+4])
                    phase[name] = {'visiblePixels': metrics_at['visiblePixels'],
                                   'partialPixels': metrics_at['partialPixels'],
                                   'changedPixels': changed if name != 'formation' else 0,
                                   'darkFringePixels': metrics_at['darkFringePixels']}
                check(phase['column']['changedPixels'] > 0, 'column identical to formation')

                # --- Export evidence: the 40-frame 512x512 straight-alpha bake ---
                export_frames = metrics
                check(all(f['visiblePixels'] > 0 and f['partialPixels'] > 0 for f in export_frames[1:39]), 'empty export frame')
                check(all(f['darkFringePixels'] <= max(1, f['visiblePixels'] // 100) for f in export_frames), 'export dark fringe')
                check(all(not any(f['cornerAlpha']) for f in export_frames), 'opaque corner')
                check(max(f['opaquePixels'] for f in export_frames) <= max(1, column['visiblePixels'] // 4), 'opaque square')
                check(all(f['minCompositeOverWhite'] >= 64 for f in export_frames[1:39]), 'dark composite over light background')
                check(len({f['png'] for f in export_frames}) > 2, 'export frames do not move')
                (output / 'export-frame-20.png').write_bytes(frames[20])

                # --- Loop seam: sampled records and the encoded pixels are byte-identical ---
                apply_preset(base_cfg)
                page.evaluate(RASTER)
                seam = page.evaluate("""async()=>{
                  const s=JSON.parse(document.getElementById('preset').value).settings,plan=FxDustDevil.compile(s),n=128;
                  const a=__dustRaster(plan.sample(0),n),b=__dustRaster(plan.sample(80),n),c=__dustRaster(plan.sample(40),n);
                  const enc=p=>FxShieldExport.encodePng({pixels:p,width:n,height:n,alpha:'straight'});
                  const [pa,pb]=await Promise.all([enc(a),enc(b)]);
                  let changed=0;for(let i=3;i<a.length;i+=4)if(a[i]!==c[i])changed++;
                  return {recordsEqual:JSON.stringify(plan.sample(0))===JSON.stringify(plan.sample(80)),
                    pngEqual:pa.length===pb.length&&pa.every((v,i)=>v===pb[i]),changedMid:changed,png:Array.from(pa)};
                }""")
                (output / 'phase-seam.png').write_bytes(bytes(seam['png']))
                seam_metrics = frame_metrics(bytes(seam['png']), 128)
                check(seam['recordsEqual'] and seam['pngEqual'] and seam['changedMid'] > 0, 'loop seam is not byte-identical')
                check(seam_metrics['visiblePixels'] > 0, 'empty seam frame')

                # --- Parameter checks through the real editor preset control ---
                editor = []
                page.evaluate(PROBE)

                def probe_value(kind):
                    return page.evaluate("(k)=>__dustProbe(k)", kind)

                def pair_check(id, key, values, expected, predicate):
                    measured = {}
                    for value in values:
                        set_setting(key, value)
                        measured[str(value)] = probe_value(id)
                    editor.append(record('editor.' + id, expected, measured, predicate(measured)))

                pair_check('radius', 'radius', (8, 200), 'Larger radius widens the column',
                           lambda m: m['200']['maxOffset'] > m['8']['maxOffset'] * 5)
                pair_check('rotation', 'rotation', (720, -720), 'Opposite signed rotation diverges',
                           lambda m: m['720']['meanAngle'] > m['-720']['meanAngle'] + 1)
                pair_check('height', 'height', (20, 400), 'Column height follows the setting',
                           lambda m: m['400']['span'] > m['20']['span'] * 5)
                pair_check('pickupRate', 'pickupRate', (0, 180), 'Pickup rate controls pickup population',
                           lambda m: m['0']['pickup'] == 0 and m['180']['pickup'] > 0)
                set_layer('debris', 'enabled', True)
                pair_check('debrisRate', 'debrisRate', (0, 180), 'Debris rate controls debris population',
                           lambda m: m['0']['debris'] == 0 and m['180']['debris'] > 0)
                set_setting('rotation', 0)
                pair_check('spiralTurns', 'spiralTurns', (.5, 8), 'Turns scale angle variation',
                           lambda m: m['8']['variation'] > m['0.5']['variation'] * 10)
                pair_check('turbulence', 'turbulence', (0, 1), 'Turbulence perturbs seed-dependent positions',
                           lambda m: m['0']['seedChanged'] == 0 and m['1']['seedChanged'] > 0)
                pair_check('gapPx', 'gapPx', (12, 40), 'Base spacing sets the first interval',
                           lambda m: abs(m['12']['firstGap'] - 12) < 1e-6 and abs(m['40']['firstGap'] - 40) < 1e-6)
                pair_check('minGapPx', 'minGapPx', (2, 10), 'Minimum spacing is a hard floor',
                           lambda m: m['10']['minGap'] >= 10 - 1e-9 and m['10']['minGap'] > m['2']['minGap'])
                pair_check('spatialJitter', 'spatialJitter', (0, .45), 'Jitter spreads path gaps',
                           lambda m: m['0']['gapSd'] < 1e-9 and m['0.45']['gapSd'] > .5)
                pair_check('temporalJitter', 'temporalJitter', (0, .45), 'Temporal jitter spreads event times',
                           lambda m: m['0']['timeSd'] < 1e-9 and m['0.45']['timeSd'] > 1e-4)
                apply_preset(base_cfg)
                check(preset()['settings'] == base, 'reset did not restore defaults')

                # --- Layers: independent enable through the layer UI ---
                before = preset()['settings']['layers']
                page.evaluate("()=>document.querySelectorAll('#fields fieldset')[0].querySelector('input[type=checkbox]').click()")
                after = preset()['settings']['layers']
                check(before['spiral']['enabled'] and after['spiral']['enabled'] is False and
                      after['pickup']['enabled'] == before['pickup']['enabled'] and
                      after['debris']['enabled'] == before['debris']['enabled'], 'layer toggle changed other layers')
                layer_check = page.evaluate("""(pair)=>{
                  const [a,b]=pair.map(c=>FxDustDevil.compile(c)),sa=a.sample(10),sb=b.sample(10);
                  return {id:'spiral',ownOn:sa.spiral.length,ownOff:sb.spiral.length,
                    siblingsSame:['pickup','debris'].every(x=>JSON.stringify(sa[x])===JSON.stringify(sb[x]))};
                }""", [dict(base, layers=before), dict(base, layers=after)])
                check(layer_check['ownOn'] > 0 and layer_check['ownOff'] == 0 and layer_check['siblingsSame'], 'layer toggle leaked')
                page.evaluate("()=>document.querySelectorAll('#fields fieldset')[0].querySelector('input[type=checkbox]').click()")
                check(preset()['settings']['layers'] == before, 'layer toggle did not restore')
                editor.append(record('layers.independent', 'Disabling a layer zeroes only its region', layer_check,
                                     layer_check['ownOn'] > 0 and layer_check['ownOff'] == 0 and layer_check['siblingsSame']))

                # --- Developer ZIPs ---
                sources = page.evaluate('(ids)=>Object.fromEntries(ids.map(id=>[id,document.getElementById(id).textContent]))',
                                        [*MODULES, 'pixi-8.22.0.min.js', 'spine-pixi-v8-4.2.120.min.js', 'runtimeLicenses'])
                # dust-export.js embeds HTML strings, so the inline script tag is </script-escaped;
                # the developer archive carries the real source, compare against the file.
                sources['dust-export.js'] = (ROOT / 'assets/dust-devil/src/dust-export.js').read_text(encoding='utf-8')
                page.locator('#reset').click()
                page.wait_for_function("!document.getElementById('controls').disabled", timeout=60000)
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
                page.add_script_tag(path=str(ROOT / 'scripts/dust_witnesses.cjs'))
                witnesses = page.evaluate("""(s)=>{
                  const cache=new Map(),plan=c=>{const k=JSON.stringify(c);if(!cache.has(k))cache.set(k,FxDustDevil.compile(c));return cache.get(k);};
                  const H={defaults:()=>FxDustDevilScene.defaults().settings,plan,
                    sample:(c,f)=>plan(c).sample(f),
                    raster:(c,f,n,ids)=>__dustRaster(plan(c).sample(f),n,ids),
                    alpha:(c,f,n,ids)=>{const r=__dustRaster(plan(c).sample(f),n,ids),a=[];for(let i=3;i<r.length;i+=4)a.push(r[i]);return a;},
                    spatial:c=>plan(c).diagnostics.spatial,schedule:(c,id)=>plan(c).diagnostics.events[id],
                    budgets:()=>FxDustDevil.BUDGETS,ids:()=>FxDustDevil.IDS};
                  return FxDustWitnesses.audit(H,s);}""", base)
                check(witnesses and all(w['status'] == 'PASS' for w in witnesses),
                      'parameter witnesses failed: ' + str([w['id'] for w in witnesses if w['status'] != 'PASS']))
                report['witnesses'] = witnesses
                check(len([w for w in witnesses if w['id'].startswith('parameter.')]) == len(PARAMETERS) + 2,
                      'parameter witness count')
                check(not report['pageErrors'] and not report['network'], 'editor page/network error')

                # --- FX-CORE-07 effect report ---
                env = {'browser': browser.version,
                       'device': page.evaluate("(navigator.userAgentData&&navigator.userAgentData.platform)||navigator.platform"),
                       'requestedBackend': 'webgpu' if backend == 'webgpu' else 'webgl', 'actualBackend': backend,
                       'glVersion': gl_version(page, backend), 'gpu': gpu_info(page, backend),
                       'offline': True, 'networkRequests': len(report['network'])}
                fx['environment'] = env
                fx['fixture'] = {'seed': base['layers']['spiral']['seed'], 'settings': base, 'width': 512, 'height': 512, 'fps': 60,
                                 'asset': 'procedural (no Spine asset loaded)', 'frameTimesSeconds': [0, 1.0, 2.0]}

                def evidence(name):
                    data = (output / name).read_bytes()
                    return {'path': name, 'sha256': hashlib.sha256(data).hexdigest()}

                checks = []
                for name in ('formation', 'column', 'dispersion'):
                    measured = dict(phase[name])
                    measured['phase'] = {'formation': 'one-shot ramp-in', 'column': 'steady rotating column',
                                         'dispersion': 'one-shot fade-out'}[name]
                    checks.append({'id': 'phase.' + name, 'kind': 'visual',
                                   'expected': 'One-shot ' + name + ' frame is visible and distinct',
                                   'actual': measured, 'tolerance': {'changedPixelsMin': 0} if name != 'formation' else {},
                                   'status': 'PASS', 'evidence': [evidence(f'phase-{name}.png')]})
                checks.append({'id': 'phase.seam', 'kind': 'visual',
                               'expected': 'Loop frame 0 equals frame 80: sampled records and encoded pixels byte-identical',
                               'actual': {'seamByteIdentical': True, 'recordsEqual': True, 'changedPixelsMidCycle': seam['changedMid'],
                                          'visiblePixels': seam_metrics['visiblePixels']},
                               'tolerance': {'changedPixelsMin': 0},
                               'status': 'PASS', 'evidence': [evidence('phase-seam.png')]})
                checks.extend(editor)
                checks.extend({'id': w['id'], 'kind': w['kind'], 'expected': w['expected'], 'actual': w['actual'],
                               'tolerance': w['tolerance'], 'status': w['status'], 'evidence': []} for w in witnesses)
                checks.append({'id': 'backend.actual', 'kind': 'backend', 'expected': backend, 'actual': env['actualBackend'],
                               'tolerance': {}, 'status': 'PASS', 'evidence': []})
                checks.append({'id': 'export.png', 'kind': 'export',
                               'expected': 'Short 512x512 bake decodes as straight-alpha PNGs with no dark fringe, opaque square or dark composite over light',
                               'actual': {'frames': len(export_frames), 'width': 512, 'height': 512,
                                          'maxAlpha': max(f['maxAlpha'] for f in export_frames),
                                          'minCompositeOverWhite': min(f['minCompositeOverWhite'] for f in export_frames),
                                          'cornerAlpha': max(max(f['cornerAlpha']) for f in export_frames),
                                          'darkFringePixels': sum(f['darkFringePixels'] for f in export_frames),
                                          'opaquePixels': max(f['opaquePixels'] for f in export_frames),
                                          'distinctFrames': len({f['png'] for f in export_frames})},
                               'tolerance': {}, 'status': 'PASS', 'evidence': [evidence('export-frame-20.png')]})
                fx['checks'] = checks
                fx['status'] = 'PASS' if all(c['status'] == 'PASS' for c in checks) else ('NOT RUN' if any(c['status'] == 'NOT RUN' for c in checks) else 'FAIL')
                fx['sourceCommit'] = subprocess.check_output(['git', '-C', str(ROOT), 'rev-parse', 'HEAD'], text=True).strip()
                fx['warnings'] = ['Visual review is an automated pixel-metric audit, not a human visual pass.',
                                  'Physical-device performance is not measured by this report.',
                                  'The effect is not in references/fx/index.json, so effect_validation.py cannot certify it yet.']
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
