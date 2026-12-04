#!/usr/bin/env python3
"""ICE-01 Freeze Spread candidate browser acceptance; not a release certificate.

Emits candidate-browser.json (compact summary of the measured audit) and
candidate-report.json (FX-CORE-07 effect evidence report: phases, parameter
witnesses, backend honesty).

The Freeze Spread editor samples the compiled plan on the CPU and displays it
through Pixi on the selected WebGL1/WebGL2/WebGPU backend (#backend selector,
#actual label). The harness selects the requested backend, proves the GPU canvas
reads back the same pixels as the CPU reference, measures the 40-frame 512x512
straight-alpha PNG export, the blueprint phase frames, independent layer toggles,
both developer ZIPs and the numerical witness suite (12 parameters + layer
isolation + terminal held-covered state). A backend the browser cannot provide is
reported NOT RUN with a specific reason; it is never fabricated into a PASS.
"""
import argparse
import base64
import hashlib
import io
import json
import os
import re
import subprocess
import zipfile
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
EFFECT = 'fx.ice.freeze-spread'
LAYERS = ('frost', 'branches', 'mist')
CROP = {'x': 0, 'y': 0, 'width': 512, 'height': 512}
BLUEPRINT = 'references/fx/ice/freeze-spread.md'
MODULES = ('curve-core.js', 'color-core.js', 'spritesheet-core.js', 'spritesheet-png.js', 'shield-export.js',
           'cellular-front.js', 'freeze-mask.js', 'freeze-static.js', 'freeze-spread-core.js', 'freeze-spread-runtime.js')
PHASE_FRAMES = {'nuclei': 0, 'spread': 16, 'covered': 39}


def check(ok, message):
    if not ok:
        raise ValueError(message)


def blueprint():
    """The freeze-spread blueprint JSON block: effectId, version, parameters, phases."""
    text = (ROOT / BLUEPRINT).read_text(encoding='utf-8')
    return json.loads(re.search(r'```json\n(.*?)\n```', text, re.S).group(1))


def source_commit():
    return subprocess.check_output(['git', '-C', str(ROOT), 'rev-parse', 'HEAD'], text=True).strip()


def archive(data):
    check(len(data) <= 256 * 1024**2, 'ZIP size budget')
    z = zipfile.ZipFile(io.BytesIO(data))
    try:
        names = z.namelist()
        check(len(names) == len(set(names)), 'duplicate ZIP entry')
        check(all(n and '\\' not in n and ':' not in n and all(p not in ('', '.', '..') for p in n.split('/')) for n in names), 'unsafe ZIP path')
        check(sum(i.file_size for i in z.infolist()) <= 256 * 1024**2, 'ZIP expanded budget')
        check(z.testzip() is None, 'ZIP CRC')
        return z
    except Exception:
        z.close()
        raise


def image_metrics(im):
    check(im.mode == 'RGBA', 'PNG format')
    pixels = im.tobytes()
    visible = sum(1 for a in pixels[3::4] if a)
    partial = sum(1 for a in pixels[3::4] if 0 < a < 255)
    dark = sum(1 for i in range(0, len(pixels), 4)
               if pixels[i + 3] >= 16 and min(pixels[i], pixels[i + 1], pixels[i + 2]) < 32)
    light = min((min(pixels[i], pixels[i + 1], pixels[i + 2]) * (pixels[i + 3] / 255) + 255 * (1 - pixels[i + 3] / 255)
                 for i in range(0, len(pixels), 4)), default=255)
    straight = sum(1 for i in range(0, len(pixels), 4)
                   if 0 < pixels[i + 3] < 255 and max(pixels[i], pixels[i + 1], pixels[i + 2]) > pixels[i + 3])
    corners = [im.getpixel((0, 0))[3], im.getpixel((im.width - 1, 0))[3],
               im.getpixel((0, im.height - 1))[3], im.getpixel((im.width - 1, im.height - 1))[3]]
    return {'visiblePixels': visible, 'partialPixels': partial, 'darkFringePixels': dark,
            'maxAlpha': max(pixels[3::4]), 'opaquePixels': sum(1 for a in pixels[3::4] if a == 255),
            'alphaSum': sum(pixels[3::4]), 'straightAlphaEvidence': straight,
            'minCompositeOverWhite': round(light, 3), 'cornerAlpha': corners}


def changed_pixels(a, b):
    pa, pb = a.tobytes(), b.tobytes()
    return sum(1 for i in range(0, len(pa), 4) if pa[i:i + 4] != pb[i:i + 4])


def sequence(data, settings):
    """Validate the real 40-frame PNG sequence and decode every frame."""
    with archive(data) as z:
        names = [f'frames/frame_{i:05}.png' for i in range(40)]
        check(set(z.namelist()) == set(names + ['sequence.json', 'README.txt']), 'sequence entries')
        m = json.loads(z.read('sequence.json'))
        check((m['schemaVersion'], m['effectId'], m['backend'], m['fps'], m['count'], m['alpha']) ==
              (1, EFFECT, 'cpu-static', 60, 40, 'straight-rgba8'), 'sequence manifest identity')
        check((m['settings'], m['crop'], m['width'], m['height']) == (settings, CROP, 512, 512), 'sequence settings/crop')
        check((m['frameFormula'], m['phaseFormula'], m['endpoint']) ==
              ('frameIndex/60', 'frameIndex/39', 'hold-radius-limited-frost'), 'sequence timing/endpoint')
        check((m['source']['width'], m['source']['height'], m['source']['format']) == (512, 512, 'png-rgba8') and
              re.fullmatch(r'[0-9a-f]{64}', m['source']['sha256'] or '') is not None, 'sequence source identity')
        check(isinstance(m['nuclei'], list) and len(m['nuclei']) == settings['nucleiCount'] and
              all(isinstance(p, list) and len(p) == 2 for p in m['nuclei']), 'sequence nuclei')
        d = m['diagnostics']
        check(isinstance(d['transparentOrigin'], bool) and isinstance(d['clampedOrigin'], bool) and
              type(d['visiblePixels']) is int and d['visiblePixels'] > 0 and d['nuclei'] == settings['nucleiCount'], 'sequence diagnostics')
        check(m['frames'] == [{'file': n, 'frame': i, 'timeSeconds': i / 60, 'sourceFrame': i} for i, n in enumerate(names)], 'frame times')
        frames, metrics = [], []
        for n in names:
            raw = z.read(n)
            with Image.open(io.BytesIO(raw)) as im:
                check(im.format == 'PNG' and im.mode == 'RGBA' and im.size == (512, 512), 'PNG format/dimensions')
                pixels = im.tobytes()
                check(all(pixels[i + 3] or pixels[i:i + 3] == b'\0\0\0' for i in range(0, len(pixels), 4)), 'RGB at zero alpha')
                frames.append(im.copy())
                metrics.append(image_metrics(im))
        check(len({im.tobytes() for im in frames}) > 2, 'sequence frames do not move')
        check(metrics[39]['visiblePixels'] > 0, 'terminal frame lost the held silhouette')
        return m, frames, metrics


def developer(data, target, settings, preset, sources, crop, count, seconds):
    """Validate one developer ZIP against the exact editor sources and preset."""
    with archive(data) as z:
        expected = set(MODULES) | {'LICENSES.txt', 'preset.json', 'public/preset.json', 'package.json',
                                   'freeze-demo.js', 'example.js', 'index.html', 'README.md'}
        check(set(z.namelist()) == expected, 'developer entries: ' + str(sorted(set(z.namelist()) ^ expected)))
        p = json.loads(z.read('preset.json'))
        check((p['schemaVersion'], p['effectId'], p['rendererPreference']) == (1, EFFECT, target), 'developer preset identity')
        check(set(p['settings']) == {x['key'] for x in blueprint()['parameters']} and
              p['settings'] == {k: settings[k] for k in p['settings']}, 'developer preset parameter parity')
        check((p['layers'], p['curves'], p['palettes']) ==
              (preset['layers'], preset['curves'], preset['palettes']), 'developer preset layer/curve/palette parity')
        check((p['previewSeconds'], p['crop'], p['frameCount']) == (seconds, crop, count), 'developer preset timing/crop')
        check(p['sourceKind'] == 'demo' and p['source'] is None, 'developer preset source')
        check(p['compatibility'] == {'pixi': '8.22.0', 'spine': '4.2.120'}, 'developer compatibility pins')
        check(z.read('public/preset.json') == z.read('preset.json'), 'developer public preset parity')
        package = json.loads(z.read('package.json'))
        check(package['dependencies'] == {'pixi.js': '8.22.0', '@esotericsoftware/spine-pixi-v8': '4.2.120'}, 'package pins')
        check(package.get('type') == 'module' and package.get('devDependencies') == {'vite': '7.1.12'} and
              package.get('scripts', {}).get('build') == 'vite build --base ./', 'developer Vite metadata')
        for n in MODULES:
            check(z.read(n) == sources[n].encode(), 'module parity: ' + n)
        check(z.read('LICENSES.txt') == sources['runtimeLicenses'].encode(), 'license parity')
        for n in ('index.html', 'example.js', 'freeze-demo.js', 'README.md'):
            check(bool(z.read(n)), 'missing/empty ' + n)
        html = z.read('index.html').decode()
        check('./example.js' in html and 'id="backend"' in html and 'id="preview"' in html, 'developer HTML entry')
        return p


def probe(page, backend):
    return page.evaluate('''async b=>{if(b==='webgpu'){try{return !!(navigator.gpu && await navigator.gpu.requestAdapter());}catch{return false;}}
      return !!document.createElement('canvas').getContext(b==='webgl2'?'webgl2':'webgl');}''', backend)


def not_run_report(bp, settings, backend, reason):
    """A structurally complete FX-CORE-07 report that claims no measurement."""
    env = {'browser': None, 'device': None, 'platform': None, 'requestedBackend': None, 'actualBackend': None,
           'glVersion': None, 'gpu': None, 'offline': None, 'networkRequests': None}
    checks = []
    for phase in bp['phases']:
        checks.append({'id': 'phase.' + phase['id'], 'kind': 'visual',
                       'expected': 'Blueprint phase ' + phase['id'] + ' measured on a real backend',
                       'actual': None, 'tolerance': {}, 'status': 'NOT RUN', 'evidence': [], 'reason': reason})
    for parameter in bp['parameters']:
        checks.append({'id': 'parameter.' + parameter['key'], 'kind': 'numeric',
                       'expected': 'Measured scalar witness for ' + parameter['key'],
                       'actual': None, 'tolerance': {}, 'status': 'NOT RUN', 'evidence': [], 'reason': reason})
    checks.append({'id': 'backend.actual', 'kind': 'backend', 'expected': backend,
                   'actual': None, 'tolerance': {}, 'status': 'NOT RUN', 'evidence': [], 'reason': reason})
    return {'schemaVersion': 1, 'effectId': EFFECT, 'effectVersion': bp['effectVersion'],
            'sourceCommit': source_commit(), 'status': 'NOT RUN', 'environment': env,
            'fixture': {'seed': settings['seed'], 'settings': settings,
                        'width': 512, 'height': 512, 'fps': 60,
                        'asset': 'procedural demo silhouette (no Spine asset loaded)',
                        'frameTimesSeconds': [0, 0.325, 0.65]},
            'checks': checks,
            'warnings': ['Requested backend ' + backend + ' was not measured: ' + reason,
                         'The candidate-browser.json audit in this directory records the backend-independent measurements.',
                         'Visual review is an automated pixel-metric audit, not a human visual pass.']}


WITNESS_H = """(s) => {
  const H = {
    defaults: () => FxFreezeSpread.defaults(),
    compile: (cfg) => window.__freezeCompile(cfg),
    demo: (w, h) => FxFreezeSpreadRuntime.demoRgba(w, h),
    layers: () => FxFreezeSpread.LAYERS.slice(),
    authoring: () => FxFreezeSpreadAuthoring
  };
  return FxFreezeSpreadWitnesses.audit(H, s);
}"""

WITNESS_SETUP = """async () => {
  const bytes = await FxShieldExport.encodePng({pixels: FxFreezeSpreadRuntime.demoRgba(128, 128), width: 128, height: 128, alpha: 'straight'});
  window.__freezeCompile = (cfg) => FxFreezeSpread.compile(bytes, cfg);
  return bytes.length;
}"""

CANVAS = """() => {const c = document.getElementById('canvas'), x = c.getContext('2d');
  const d = x.getImageData(0, 0, c.width, c.height).data;
  return Array.from(d);}"""


def gl_version(page, backend):
    if backend == 'webgpu':
        return None
    return page.evaluate("""()=>{const c=document.querySelector('#surface canvas[data-role=gpu]');if(!c)return null;
      const g2=c.getContext('webgl2'),g=g2||c.getContext('webgl');return g?g.getParameter(g.VERSION):null;}""")


def gpu_info(page, backend):
    if backend == 'webgpu':
        return page.evaluate("""async()=>{try{if(!navigator.gpu)return 'unavailable';const a=await navigator.gpu.requestAdapter();
          if(!a)return 'unavailable';const i=a.info||{};return [i.vendor,i.architecture,i.device,i.description].filter(Boolean).join(' ')||'webgpu adapter';}catch{return 'unavailable';}}""")
    return page.evaluate("""()=>{try{const c=document.querySelector('#surface canvas[data-role=gpu]');
      const g2=c.getContext('webgl2'),g=g2||c.getContext('webgl');if(!g)return 'unavailable';
      const e=g.getExtension('WEBGL_debug_renderer_info');return e?g.getParameter(e.UNMASKED_RENDERER_WEBGL):(g.getParameter(g.RENDERER)||'unavailable');}catch{return 'unavailable';}}""")


def capture_png(page, name, output):
    """Capture the Pixi canvas as a PNG data URL and decode it to an image."""
    data = page.evaluate('()=>window.__freezeAudit.capture()')
    check(isinstance(data, str) and data.startswith('data:image/png;base64,'), 'GPU capture unavailable: ' + name)
    raw = base64.b64decode(data.split(',', 1)[1])
    (output / name).write_bytes(raw)
    with Image.open(io.BytesIO(raw)) as im:
        check(im.mode == 'RGBA' and im.size == (512, 512), 'GPU capture format: ' + name)
        return im.copy()


def run(html, backend, output):
    from playwright.sync_api import sync_playwright
    bp = blueprint()
    check(html.is_file(), 'build standalone HTML first')
    output.mkdir(parents=True, exist_ok=True)
    check(not any(output.iterdir()), 'evidence directory must be empty')
    report = {'status': 'FAIL', 'requestedBackend': backend, 'actualBackend': None, 'actualRenderer': None,
              'backendSelectable': None, 'backendSupportedByBrowser': None,
              'htmlSha256': hashlib.sha256(html.read_bytes()).hexdigest(),
              'checks': [], 'witnesses': [], 'audit': {}, 'pageErrors': [], 'network': [],
              'remaining': ['human visual pass', 'physical-device performance']}
    fx = {'schemaVersion': 1, 'effectId': EFFECT, 'effectVersion': bp['effectVersion'], 'sourceCommit': None,
          'status': 'FAIL', 'environment': {}, 'fixture': {}, 'checks': [],
          'warnings': ['Candidate evidence only; no release certification in this file.',
                       'Visual review is an automated pixel-metric audit, not a human visual pass.',
                       'Physical-device performance is not measured by this report.',
                       'The blueprint phase times are normalized fractions of the 40-frame one-shot.']}
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=os.environ.get('FREEZE_HEADED') != '1',
                                       executable_path=os.environ.get('BROWSER_EXECUTABLE'),
                                       args=json.loads(os.environ.get('FREEZE_BROWSER_ARGS', '[]')))
            try:
                report['browser'] = browser.version
                page = browser.new_page(offline=True, accept_downloads=True, viewport={'width': 1440, 'height': 1000},
                                        service_workers='block')
                page.on('pageerror', lambda e: report['pageErrors'].append(str(e)))
                page.on('request', lambda r: report['network'].append(r.url) if r.url.startswith(('http:', 'https:')) else None)
                page.goto(html.resolve().as_uri())
                page.wait_for_function("!document.getElementById('exportPng').disabled", timeout=120000)
                check(not report['pageErrors'] and not report['network'], 'startup page/network error')
                page.locator('details').evaluate_all('(els)=>els.forEach(e=>e.open=true)')
                report['backendSelectable'] = page.locator('#backend').count() > 0
                check(report['backendSelectable'], 'editor has no #backend selector')
                report['backendSupportedByBrowser'] = probe(page, backend)
                page.locator('#backend').select_option(backend)
                page.wait_for_function(
                    "()=>!document.getElementById('backend').disabled && document.getElementById('actual').textContent!=='Initializing…'",
                    timeout=180000)
                def read():
                    return json.loads(page.locator('#preset').input_value())
                def settled():
                    page.wait_for_function("!document.getElementById('exportPng').disabled", timeout=180000)
                    check(page.locator('#status').get_attribute('data-error') == 'false',
                          'editor error: ' + page.locator('#status').inner_text())
                def download(button, name):
                    with page.expect_download(timeout=300000) as event:
                        page.locator('#' + button).click()
                    event.value.save_as(output / name)
                    settled()
                    return (output / name).read_bytes()
                actual_text = page.locator('#actual').inner_text().strip()
                report['actualRenderer'] = actual_text
                actual = actual_text.split(' ')[0]
                report['actualBackend'] = actual if actual in ('webgl1', 'webgl2', 'webgpu') else None
                base = read()
                if actual != backend:
                    reason = ('Requested backend ' + backend + ' is unavailable: the Freeze Spread editor reports "' +
                              actual_text + '"' + (' after a Pixi fallback' if 'fallback' in actual_text else '') + '.')
                    check(not report['backendSupportedByBrowser'], 'backend available but editor failed: ' + reason)
                    fx = not_run_report(bp, base, backend, reason)
                    report.update(status='NOT RUN', error=reason)
                    check(not report['pageErrors'] and not report['network'], 'page/network error before backend verdict')
                else:
                    check(page.evaluate('()=>PIXI.VERSION') == '8.22.0', 'Pixi runtime pin')
                    check((base['schemaVersion'], base['effectId'], base['seed'], base['growthRadius'], base['edgeWidth'],
                           base['frostOpacity'], base['edgeGlow'], base['nucleiCount'], base['branchDensity'], base['mistDensity'],
                           base['spatialJitter'], base['timeJitter'], base['neighborhood'], base['quality']) ==
                          (1, EFFECT, 4411, 60, 8, 1, 0.6, 1, 0.3, 0.2, 0.2, 0, '8', 'balanced'), 'default settings')
                    check(list(base['layers']) == list(LAYERS) and all(base['layers'][k]['enabled'] for k in LAYERS), 'default layers')
                    # --- 40-frame 512x512 straight-alpha export from the real editor ---
                    for k, v in (('cropX', 0), ('cropY', 0), ('cropWidth', 512), ('cropHeight', 512), ('exportFrames', 40)):
                        page.locator('#' + k).fill(str(v))
                    manifest, frames, metrics = sequence(download('exportPng', 'freeze-40-512.zip'), base)
                    visible_frames = [x for x in metrics if x['visiblePixels'] > 0]
                    check(len(visible_frames) >= 5, 'export has too few visible frames')
                    check(all(x['darkFringePixels'] <= max(1, x['visiblePixels'] // 100) for x in metrics), 'export dark fringe')
                    check(all(not any(x['cornerAlpha']) for x in metrics), 'opaque corner')
                    # FxFreezeSpread recolours the source silhouette and never changes its alpha:
                    # frame 0 has zero coverage, so its alpha channel is the source reference.
                    source_alpha = frames[0].getchannel('A').tobytes()
                    check(all(im.getchannel('A').tobytes() == source_alpha for im in frames), 'alpha changed from the source silhouette')
                    check(max(x['opaquePixels'] for x in metrics) == metrics[0]['opaquePixels'], 'new opaque pixels outside the source')
                    check(all(x['minCompositeOverWhite'] >= 64 for x in visible_frames), 'dark composite over light background')
                    # The demo silhouette is binary alpha; no partial pixel can hide a premultiplied buffer.
                    check(all(x['partialPixels'] == 0 for x in metrics), 'unexpected partial alpha')
                    frames[16].save(output / 'export-frame-16.png')
                    # --- Blueprint phase frames from the same real bake and from the GPU canvas ---
                    phases, gpu_phases = {}, {}
                    for name, at in PHASE_FRAMES.items():
                        frames[at].save(output / ('phase-' + name + '.png'))
                        page.locator('#frame').evaluate("(e,v)=>{e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));}", at)
                        stats = page.locator('#stats').inner_text()
                        m = re.search(r'step (\d+) · coverage ([\d.]+) · branches (\d+) · mist (\d+)', stats)
                        check(m is not None, 'stats format: ' + stats)
                        phases[name] = {'frame': at, 'step': int(m.group(1)), 'coverageProgress': float(m.group(2)),
                                        'branches': int(m.group(3)), 'mist': int(m.group(4)),
                                        'visiblePixels': metrics[at]['visiblePixels'], 'maxAlpha': metrics[at]['maxAlpha'],
                                        'changedPixels': changed_pixels(frames[at], frames[0])}
                        gpu_phases[name] = capture_png(page, 'gpu-phase-' + name + '.png', output)
                        check(page.evaluate('()=>window.__freezeAudit.backend()') == backend, 'GPU audit backend mismatch')
                    check(phases['nuclei']['step'] == 0 and phases['nuclei']['coverageProgress'] == 0, 'nuclei is not the origin state')
                    check(phases['spread']['coverageProgress'] > 0 and phases['spread']['changedPixels'] > 0, 'spread did not grow')
                    check(phases['covered']['step'] > phases['spread']['step'] and phases['covered']['changedPixels'] > 0, 'covered did not hold')
                    # --- GPU canvas is the same sampled plan as the CPU reference ---
                    page.locator('#frame').evaluate("(e,v)=>{e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));}", 16)
                    parity = page.evaluate('()=>window.__freezeAudit.readback()')
                    cpu = page.evaluate(CANVAS)
                    check(parity and parity['backend'] == backend and parity['width'] == 512 and parity['height'] == 512,
                          'GPU readback identity')
                    gpu_pixels = parity['pixels']
                    check(len(gpu_pixels) == len(cpu), 'GPU readback size')
                    mismatch = sum(1 for i in range(0, len(cpu), 4) if cpu[i:i + 4] != gpu_pixels[i:i + 4])
                    check(mismatch == 0, 'GPU canvas differs from the CPU reference in ' + str(mismatch) + ' pixels')
                    check(sum(cpu[3::4]) == sum(gpu_pixels[3::4]), 'GPU alpha differs from the CPU reference')
                    # --- Independent layer toggles through the real UI ---
                    layers = {}
                    full = cpu
                    for name in LAYERS:
                        page.locator('#layer').select_option(name)
                        before = page.locator('#layerEnabled').is_checked()
                        page.locator('#layerEnabled').click()
                        settled()
                        off = read()
                        check(off['layers'][name]['enabled'] is False and
                              all(off['layers'][k]['enabled'] == base['layers'][k]['enabled'] for k in LAYERS if k != name),
                              'layer toggle changed other layers: ' + name)
                        part = page.evaluate(CANVAS)
                        changed = sum(1 for i in range(0, len(full), 4) if full[i:i + 4] != part[i:i + 4])
                        page.locator('#layerEnabled').click()
                        settled()
                        check(read() == base, 'layer toggle did not restore: ' + name)
                        layers[name] = {'enabledBefore': before, 'changedPixels': changed}
                        check(before and changed > 0, 'layer toggle has no visible effect: ' + name)
                    # --- Both developer ZIPs ---
                    sources = page.evaluate('(ids)=>Object.fromEntries(ids.map(id=>[id,document.getElementById(id).textContent]))',
                                            [*MODULES, 'runtimeLicenses'])
                    developer_zips = {}
                    for target, button in (('webgl', 'exportWebgl'), ('webgpu', 'exportWebgpu')):
                        data = download(button, 'developer-' + target + '.zip')
                        p = developer(data, target, base, base, sources, CROP, 40, 16 / 60)
                        with archive(data) as z:
                            developer_zips[target] = {'entries': len(z.namelist()), 'rendererPreference': p['rendererPreference']}
                    # --- Numerical witnesses over the real frozen modules ---
                    page.add_script_tag(path=str(ROOT / 'scripts/freeze_spread_witnesses.cjs'))
                    check(page.evaluate("()=>typeof FxFreezeSpreadWitnesses") == 'object', 'witness module missing')
                    page.evaluate(WITNESS_SETUP)
                    witnesses = page.evaluate(WITNESS_H, base)
                    check(witnesses and len([w for w in witnesses if w['id'].startswith('parameter.')]) == len(bp['parameters']),
                          'parameter witness count')
                    check(all(w['status'] == 'PASS' for w in witnesses),
                          'witnesses failed: ' + str([w['id'] for w in witnesses if w['status'] != 'PASS']))
                    report['witnesses'] = witnesses
                    report['audit'] = {'preset': {'seed': base['seed'], 'layers': {k: base['layers'][k] for k in LAYERS}},
                                       'export': {'frames': len(frames), 'visibleFrames': len(visible_frames),
                                                  'maxAlpha': max(x['maxAlpha'] for x in metrics),
                                                  'terminalVisiblePixels': metrics[39]['visiblePixels'],
                                                  'terminalAlphaSum': metrics[39]['alphaSum'],
                                                  'distinctFrames': len({im.tobytes() for im in frames}),
                                                  'darkFringePixels': sum(x['darkFringePixels'] for x in metrics),
                                                  'straightAlphaEvidence': max(x['straightAlphaEvidence'] for x in metrics)},
                                       'phases': phases, 'layers': layers, 'developer': developer_zips,
                                       'gpu': {'backend': parity['backend'], 'mismatchedPixels': mismatch,
                                               'cpuAlphaSum': sum(cpu[3::4]), 'gpuAlphaSum': sum(gpu_pixels[3::4])},
                                       'witnesses': {'total': len(witnesses), 'pass': sum(w['status'] == 'PASS' for w in witnesses),
                                                     'fail': sum(w['status'] != 'PASS' for w in witnesses),
                                                     'ids': [w['id'] for w in witnesses]},
                                       'diagnostics': manifest['diagnostics'], 'nuclei': manifest['nuclei']}
                    report['checks'] = ['export.40-frame-512-straight-alpha', 'phases.nuclei-spread-covered',
                                        'layers.independent-ui', 'developer.both-zips', 'witnesses.numeric',
                                        'gpu.cpu-parity']
                    # --- FX-CORE-07 effect report ---
                    platform = page.evaluate("(navigator.userAgentData&&navigator.userAgentData.platform)||navigator.platform")
                    env = {'browser': browser.version, 'device': platform, 'platform': platform,
                           'requestedBackend': 'webgpu' if backend == 'webgpu' else 'webgl',
                           'actualBackend': backend, 'glVersion': gl_version(page, backend),
                           'gpu': gpu_info(page, backend), 'offline': True, 'networkRequests': len(report['network'])}
                    check(len(report['network']) == 0, 'network requests recorded')
                    check(backend == 'webgpu' or (isinstance(env['glVersion'], str) and env['glVersion']), 'missing GL version')
                    check(env['gpu'] not in (None, '', 'unavailable'), 'missing GPU identity')
                    fx['environment'] = env
                    fx['fixture'] = {'seed': base['seed'], 'settings': base, 'width': 512, 'height': 512, 'fps': 60,
                                     'asset': 'procedural demo silhouette (no Spine asset loaded)',
                                     'frameTimesSeconds': [0, 0.325, 0.65]}
                    def evidence(name):
                        return {'path': name, 'sha256': hashlib.sha256((output / name).read_bytes()).hexdigest()}
                    blank = Image.new('RGBA', (512, 512), (0, 0, 0, 0))
                    gpu_metrics = {name: image_metrics(im) for name, im in gpu_phases.items()}
                    phase_data = {
                        'nuclei': {'file': 'gpu-phase-nuclei.png',
                                   'expected': 'Blueprint phase nuclei (0): frost nuclei appear at the origin and seeded extra nuclei',
                                   'actual': {'visiblePixels': gpu_metrics['nuclei']['visiblePixels'],
                                              'maxAlpha': gpu_metrics['nuclei']['maxAlpha'],
                                              'changedPixels': changed_pixels(gpu_phases['nuclei'], blank),
                                              'step': phases['nuclei']['step'],
                                              'coverageProgress': phases['nuclei']['coverageProgress']},
                                   'tolerance': {},
                                   'ok': gpu_metrics['nuclei']['visiblePixels'] > 0 and phases['nuclei']['step'] == 0},
                        'spread': {'file': 'gpu-phase-spread.png',
                                   'expected': 'Blueprint phase spread (0.4): radial/branched spread with a glowing edge band',
                                   'actual': {'visiblePixels': gpu_metrics['spread']['visiblePixels'],
                                              'maxAlpha': gpu_metrics['spread']['maxAlpha'],
                                              'changedPixels': changed_pixels(gpu_phases['spread'], gpu_phases['nuclei']),
                                              'coverageProgress': phases['spread']['coverageProgress']},
                                   'tolerance': {'changedPixelsMin': 0},
                                   'ok': changed_pixels(gpu_phases['spread'], gpu_phases['nuclei']) > 0 and phases['spread']['coverageProgress'] > 0},
                        'covered': {'file': 'gpu-phase-covered.png',
                                    'expected': 'Blueprint phase covered (1): fully covered held state (no melt is authored); the terminal frame stays covered',
                                    'actual': {'visiblePixels': gpu_metrics['covered']['visiblePixels'],
                                               'maxAlpha': gpu_metrics['covered']['maxAlpha'],
                                               'changedPixels': changed_pixels(gpu_phases['covered'], gpu_phases['spread']),
                                               'coverageProgress': phases['covered']['coverageProgress'],
                                               'terminalFullyTransparent': gpu_metrics['covered']['visiblePixels'] == 0},
                                    'tolerance': {'changedPixelsMin': 0},
                                    'ok': changed_pixels(gpu_phases['covered'], gpu_phases['spread']) > 0 and gpu_metrics['covered']['visiblePixels'] > 0}}
                    checks = []
                    for phase in bp['phases']:
                        item = phase_data[phase['id']]
                        checks.append({'id': 'phase.' + phase['id'], 'kind': 'visual', 'expected': item['expected'],
                                       'actual': item['actual'], 'tolerance': item['tolerance'],
                                       'status': 'PASS' if item['ok'] else 'FAIL',
                                       'evidence': [evidence(item['file'])]})
                    checks.extend({'id': w['id'], 'kind': w['kind'], 'expected': w['expected'], 'actual': w['actual'],
                                   'tolerance': w['tolerance'], 'status': w['status'], 'evidence': []} for w in witnesses)
                    checks.append({'id': 'backend.actual', 'kind': 'backend', 'expected': backend, 'actual': env['actualBackend'],
                                   'tolerance': {}, 'status': 'PASS', 'evidence': []})
                    checks.append({'id': 'export.png', 'kind': 'export',
                                   'expected': 'The 40-frame 512x512 UI bake decodes as straight-alpha PNGs with no dark fringe, opaque corner or dark composite over light',
                                   'actual': {'frames': len(metrics), 'width': 512, 'height': 512,
                                              'maxAlpha': max(x['maxAlpha'] for x in metrics),
                                              'minCompositeOverWhite': min(x['minCompositeOverWhite'] for x in metrics),
                                              'cornerAlpha': max(max(x['cornerAlpha']) for x in metrics),
                                              'darkFringePixels': sum(x['darkFringePixels'] for x in metrics),
                                              'opaquePixels': max(x['opaquePixels'] for x in metrics),
                                              'straightAlphaEvidence': max(x['straightAlphaEvidence'] for x in metrics),
                                              'visibleFrames': len(visible_frames)},
                                   'tolerance': {}, 'status': 'PASS', 'evidence': [evidence('export-frame-16.png')]})
                    checks.append({'id': 'developer.archives', 'kind': 'export',
                                   'expected': 'Both developer ZIPs carry the exact modules, pins and preset identities',
                                   'actual': developer_zips, 'tolerance': {}, 'status': 'PASS', 'evidence': []})
                    checks.append({'id': 'layers.independent', 'kind': 'numeric',
                                   'expected': 'Each layer switch is independently visible through the editor UI',
                                   'actual': {k: v['changedPixels'] for k, v in layers.items()},
                                   'tolerance': {}, 'status': 'PASS', 'evidence': []})
                    checks.append({'id': 'gpu.parity', 'kind': 'numeric',
                                   'expected': 'The Pixi canvas on the requested backend reads back the exact CPU-sampled plan',
                                   'actual': {'backend': parity['backend'], 'mismatchedPixels': mismatch,
                                              'alphaSum': sum(gpu_pixels[3::4])},
                                   'tolerance': {'mismatchedPixelsMax': 0}, 'status': 'PASS' if mismatch == 0 else 'FAIL',
                                   'evidence': []})
                    fx['checks'] = checks
                    fx['status'] = 'PASS' if all(c['status'] == 'PASS' for c in checks) else ('NOT RUN' if any(c['status'] == 'NOT RUN' for c in checks) else 'FAIL')
                    fx['sourceCommit'] = source_commit()
                    report['status'] = fx['status']
                    check(not report['pageErrors'] and not report['network'], 'final page/network error')
            finally:
                browser.close()
    except Exception as e:
        report['error'] = str(e)
    finally:
        if fx['checks']:
            report['fxChecks'] = len(fx['checks'])
            (output / 'candidate-report.json').write_text(json.dumps(fx, indent=2, allow_nan=False), encoding='utf-8')
        report['evidence'] = {p.name: hashlib.sha256(p.read_bytes()).hexdigest()
                              for p in sorted(output.iterdir())
                              if p.is_file() and p.name not in ('candidate-browser.json', 'candidate-report.json')}
        (output / 'candidate-browser.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
    return report


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--html', type=Path, required=True)
    ap.add_argument('--backend', choices=('webgl1', 'webgl2', 'webgpu'), required=True)
    ap.add_argument('--output', type=Path, required=True)
    args = ap.parse_args()
    result = run(args.html, args.backend, args.output)
    print(json.dumps({k: result[k] for k in ('status', 'actualRenderer', 'error') if k in result} |
                     {'checks': result.get('fxChecks', 0), 'auditChecks': len(result['checks']),
                      'witnesses': len(result['witnesses'])}))
    raise SystemExit(0 if result['status'] == 'PASS' else 2 if result['status'] == 'NOT RUN' else 1)
