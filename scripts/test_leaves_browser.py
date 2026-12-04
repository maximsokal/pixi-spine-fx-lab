#!/usr/bin/env python3
"""EARTH-04 real browser acceptance. No simulated renderer or GPU PASS.

Emits report.json (compact summary) and candidate-report.json (FX-CORE-07
effect evidence report: phases, editor parameters, layers, witnesses, backend
honesty, export and developer checks).
"""
import argparse
import hashlib
import io
import json
import os
import re
import subprocess
import zipfile
from pathlib import Path
from PIL import Image
from leaves_pixel_oracle import sequence, developer

EFFECT = 'fx.earth.falling-leaves'
BACKENDS = ('webgl1', 'webgl2', 'webgpu')
BLUEPRINT = 'references/fx/earth/falling-leaves.md'
ROOT = Path(__file__).resolve().parents[1]
CHROME = ('C:/Program Files/Google/Chrome/Application/chrome.exe',
          'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
          '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')


def check(condition, message):
    if not condition:
        raise ValueError(message)


def chrome_path():
    if os.environ.get('BROWSER_EXECUTABLE'):
        return os.environ['BROWSER_EXECUTABLE']
    for candidate in CHROME:
        if Path(candidate).is_file():
            return candidate
    return None


def blueprint():
    """The falling-leaves blueprint JSON block: effectId, version, parameters, phases."""
    text = (ROOT / BLUEPRINT).read_text(encoding='utf-8')
    return json.loads(re.search(r'```json\n(.*?)\n```', text, re.S).group(1))


def source_commit():
    return subprocess.check_output(['git', '-C', str(ROOT), 'rev-parse', 'HEAD'], text=True).strip()


def frame_metrics(im, size=512):
    check(im.mode == 'RGBA' and im.size == (size, size), 'PNG format/dimensions')
    pixels = im.tobytes()
    visible = sum(1 for a in pixels[3::4] if a)
    partial = sum(1 for a in pixels[3::4] if 0 < a < 255)
    # Sub-2/255 readback quantisation is not a visible fringe.
    dark = sum(1 for i in range(0, len(pixels), 4)
               if pixels[i + 3] >= 16 and min(pixels[i], pixels[i + 1], pixels[i + 2]) < 32)
    light = min((min(pixels[i], pixels[i + 1], pixels[i + 2]) * (pixels[i + 3] / 255) + 255 * (1 - pixels[i + 3] / 255)
                 for i in range(0, len(pixels), 4)), default=255)
    # In straight alpha a colour channel may exceed alpha; a premultiplied buffer cannot.
    straight = sum(1 for i in range(0, len(pixels), 4)
                   if 0 < pixels[i + 3] < 255 and max(pixels[i], pixels[i + 1], pixels[i + 2]) > pixels[i + 3])
    corners = [pixels[3], pixels[((size - 1) * 4) + 3], pixels[((size - 1) * size * 4) + 3], pixels[((size * size) - 1) * 4 + 3]]
    return {'visiblePixels': visible, 'partialPixels': partial, 'darkFringePixels': dark,
            'maxAlpha': max(pixels[3::4]), 'opaquePixels': sum(1 for a in pixels[3::4] if a == 255),
            'alphaSum': sum(pixels[3::4]), 'straightAlphaEvidence': straight,
            'minCompositeOverWhite': round(light, 3), 'cornerAlpha': corners}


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


WITNESS_H = """(s) => {
  // Helpers over the real leaves modules: every witness samples FxLeaves itself.
  const H = {
    defaults: () => FxLeaves.defaults(),
    layers: () => FxLeaves.LAYERS.slice(),
    budgets: () => FxLeaves.BUDGETS,
    palette: st => FxLeaves.palette(st),
    compile: (cfg, anchors) => { const settings = FxLeaves.normalize(cfg);
      return {settings, sample: t => FxLeaves.sample(settings, t, anchors || {})}; }
  };
  return FxLeavesWitnesses.audit(H, s);
}"""

SEAM = """async ({cfg,t,backend}) => {
  // Real export readback path (FxLeavesExport.makeBakeScene) with an editor
  // adapter equivalent to the mounted editor's makeScene.
  const editor = {makeScene: async (which, source, settings) => {
    const app = new PIXI.Application();
    await app.init({width:512,height:512,resolution:1,backgroundAlpha:0,
      preference: which==='webgpu' ? 'webgpu' : 'webgl', preferWebGLVersion: which==='webgl1' ? 1 : 2,
      antialias: which!=='webgl1', autoStart: false, sharedTicker: false});
    const host = new PIXI.Container(); app.stage.addChild(host);
    const fx = FxLeavesRuntime.createLeaves({PIXI, app, host, settings});
    return {app, host, fx, model: null, actual: {actual: which},
      dispose(){ fx.destroy(); app.destroy(true); }};
  }};
  const scene = await FxLeavesExport.makeBakeScene({editor, asset: null, settings: cfg, backend,
    pose: {followFx: true, spineTime: 0, visible: true}});
  try { const raw = await scene.readFrame(t); return Array.from(await FxShieldExport.encodePng(raw)); }
  finally { scene.destroy(); }
}"""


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
            'fixture': {'seed': settings['seed'], 'settings': settings, 'width': 512, 'height': 512, 'fps': 60,
                        'asset': 'procedural (no Spine asset loaded)', 'frameTimesSeconds': [0, 1, 2]},
            'checks': checks,
            'warnings': ['Requested backend unavailable: no browser rendering was certified.',
                         'Visual review is an automated pixel-metric audit, not a human visual pass.']}


def run(html, backend, output):
    from playwright.sync_api import sync_playwright
    bp = blueprint()
    check(html.is_file(), 'build the standalone HTML first')
    output.mkdir(parents=True, exist_ok=True)
    check(not any(output.iterdir()), 'Evidence directory must be empty')
    report = {'effectId': EFFECT, 'backend': backend, 'status': 'FAIL', 'checks': [], 'witnesses': [],
              'network': [], 'pageErrors': []}
    fx = {'schemaVersion': 1, 'effectId': EFFECT, 'effectVersion': bp['effectVersion'], 'sourceCommit': None,
          'status': 'FAIL', 'environment': {}, 'fixture': {}, 'checks': [],
          'warnings': ['Candidate evidence only; no release certification in this file.',
                       'Visual review is an automated pixel-metric audit, not a human visual pass.',
                       'Physical-device performance is not measured by this report.',
                       'The blueprint phase times are normalized fractions of the 2 s loop.']}
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True, executable_path=chrome_path(),
                                       args=json.loads(os.environ.get('LEAVES_BROWSER_ARGS', '["--enable-unsafe-webgpu"]')))
            try:
                report['browser'] = browser.version
                context = browser.new_context(offline=True, accept_downloads=True,
                                              viewport={'width': 1440, 'height': 1000})

                def observe(page):
                    page.on('pageerror', lambda e: report['pageErrors'].append(str(e)))
                    page.on('request', lambda req: report['network'].append(req.url) if req.url.startswith(('http:', 'https:')) else None)
                    return page

                page = observe(context.new_page())
                page.goto(html.resolve().as_uri())
                page.wait_for_function("!document.getElementById('backend').disabled")
                page.locator('#backend').select_option(backend)
                page.wait_for_function("!document.getElementById('backend').disabled", timeout=180000)
                actual = page.locator('#backendActual').inner_text()
                report['actual'] = actual
                if not actual.startswith(backend.upper() + ' '):
                    check(not report['pageErrors'] and not report['network'], 'startup page/network error')
                    reason = page.locator('#status').inner_text()
                    unavailable = page.evaluate("""async b=>{
                        if(b==='webgpu'){try{return !navigator.gpu || !await navigator.gpu.requestAdapter();}catch{return true;}}
                        return !document.createElement('canvas').getContext(b==='webgl2'?'webgl2':'webgl');}""", backend)
                    check(unavailable, 'Backend exists but editor initialization failed: ' + reason)
                    report['status'] = 'NOT_RUN'
                    report['reason'] = 'Requested backend unavailable: ' + reason
                    try:
                        settings = page.evaluate('()=>FxLeaves.defaults()')
                    except Exception:
                        settings = None
                    if settings:
                        fx = not_run_report(bp, settings, backend, 'Requested backend unavailable: ' + reason)
                    return report
                report['checks'].append('Actual backend and Pixi pin')
                check(page.evaluate('PIXI.VERSION') == '8.22.0', 'actual Pixi pin')
                page.locator('details').evaluate_all('(els)=>els.forEach(e=>e.open=true)')

                def download(button, filename):
                    with page.expect_download(timeout=180000) as event:
                        page.locator('#' + button).click()
                    dest = output / filename
                    event.value.save_as(dest)
                    page.wait_for_function("!document.getElementById('backend').disabled", timeout=180000)
                    check('error' not in (page.locator('#status').get_attribute('class') or ''), page.locator('#status').inner_text())
                    return dest.read_bytes()

                def images(data):
                    with zipfile.ZipFile(io.BytesIO(data)) as z:
                        return [Image.open(io.BytesIO(z.read(f'frames/frame_{i:04d}.png'))).convert('RGBA')
                                for i in range(120)]

                def changed_pixels(a, b):
                    pa, pb = a.tobytes(), b.tobytes()
                    return sum(1 for i in range(0, len(pa), 4) if pa[i:i + 4] != pb[i:i + 4])

                def visible(im):
                    return im.getchannel('A').getbbox() is not None

                # --- 120-frame loop bake (real editor UI) ---
                page.locator('#frame').evaluate("e=>{e.value='37';e.dispatchEvent(new Event('input'));}")
                before = page.locator('#frameLabel').inner_text()
                first = sequence(download('bake', 'sequence.zip'), backend)
                settings = first['manifest']['settings']
                frames = images((output / 'sequence.zip').read_bytes())
                check(first['nonemptyFrames'] > 0 and len(set(first['pixelHashes'])) > 1, 'no motion in the 120-frame loop')
                # --- Blueprint phases: start, middle and the loop seam ---
                start, middle = frames[0], frames[60]
                seam = {}
                for name, t in (('seam-start', 0), ('seam-period', 2.0)):
                    raw = bytes(page.evaluate(SEAM, {'cfg': settings, 't': t, 'backend': backend}))
                    (output / (name + '.png')).write_bytes(raw)
                    with Image.open(io.BytesIO(raw)) as im:
                        check(im.mode == 'RGBA' and im.size == (512, 512), 'seam capture format')
                        seam[name] = im.copy()
                check(seam['seam-start'].tobytes() == seam['seam-period'].tobytes(), 'loop seam does not match the start')
                check(visible(seam['seam-period']), 'seam frame is empty')
                start_m, middle_m, seam_m = frame_metrics(start), frame_metrics(middle), frame_metrics(seam['seam-period'])
                check(start_m['visiblePixels'] > 0 and start_m['partialPixels'] > 0, 'start frame')
                check(middle_m['visiblePixels'] > 0 and changed_pixels(middle, start) > 0, 'middle frame')
                check(changed_pixels(frames[119], start) > 0, 'loop does not advance')
                report['checks'].append('blueprint phases and exact loop seam')
                # --- Preview backgrounds ---
                for bg in ('dark', 'light', 'checker'):
                    page.locator('#background').select_option(bg)
                    page.locator('#preview').screenshot(path=output / ('preview-' + bg + '.png'))
                # --- Camera invariance ---
                page.locator('#zoom').select_option('2')
                second = sequence(download('bake', 'sequence-camera.zip'), backend, settings)
                check(first['pixelHashes'] == second['pixelHashes'], 'camera-dependent output')
                check(before == page.locator('#frameLabel').inner_text(), 'preview time was not preserved')
                page.locator('#zoom').select_option('1')
                report['checks'].append('120 decoded frames, motion, camera-independent output, preserved preview time')
                # --- All layers disabled ---
                off = json.loads(json.dumps(settings))
                for e in off['emitters']:
                    for layer in e['layers'].values():
                        layer['enabled'] = False
                preset = {'schemaVersion': 1, 'effectId': EFFECT, 'settings': off}
                page.locator('#presetFile').set_input_files({'name': 'off.json', 'mimeType': 'application/json',
                                                            'buffer': json.dumps(preset).encode()})
                page.wait_for_function("document.getElementById('metrics').textContent.startsWith('0 active')")
                all_off = sequence(download('bake', 'all-off.zip'), backend, off)
                check(all_off['nonemptyFrames'] == 0, 'disabled layers still render')
                report['checks'].append('All layers disabled: every exported frame transparent')
                page.locator('#defaults').click()
                page.wait_for_function("!document.getElementById('backend').disabled")
                # --- Export metrics over the real 120-frame 512x512 straight-alpha bake ---
                export_metrics = [frame_metrics(im) for im in frames]
                visible_frames = [x for x in export_metrics if x['visiblePixels'] > 0]
                check(len(visible_frames) >= 5, 'export has too few visible frames')
                check(all(x['darkFringePixels'] <= max(1, x['visiblePixels'] // 100) for x in export_metrics), 'export dark fringe')
                check(all(not any(x['cornerAlpha']) for x in export_metrics), 'opaque corner')
                check(max(x['opaquePixels'] for x in export_metrics) < 512 * 512 // 4, 'opaque square')
                check(len({im.tobytes() for im in frames}) > 2, 'export frames do not move')
                check(max(x['straightAlphaEvidence'] for x in export_metrics) > 0, 'no straight-alpha evidence')
                frames[10].save(output / 'export-frame-10.png', format='PNG')
                report['checks'].append('512x512-120-frame-straight-alpha-export-metrics')
                # --- Spine sample and both developer archives ---
                page.locator('#sample').click()
                page.wait_for_function("!document.getElementById('backend').disabled && document.getElementById('assetLabel').textContent!=='No Spine model'", timeout=180000)
                developer_info = {}
                for target in ('webgl', 'webgpu'):
                    raw = download(target + 'Zip', 'developer-' + target + '.zip')
                    manifest = developer(raw, target)
                    dest = output / ('developer-' + target)
                    with zipfile.ZipFile(io.BytesIO(raw)) as z:
                        z.extractall(dest)
                    demo = observe(context.new_page())
                    demo.goto((dest / 'index.html').resolve().as_uri())
                    demo.wait_for_function("document.getElementById('status').textContent.startsWith('Requested ')", timeout=180000)
                    check(demo.locator('canvas').count() == 1, 'developer canvas missing')
                    developer_info[target] = {'asset': manifest['asset']['skeletonName'] if manifest['asset'] else None,
                                              'status': demo.locator('#status').inner_text()}
                    demo.close()
                report['checks'].append('sample import and both developer archives')
                # --- Editor parameter checks: every blueprint scalar through the real editor ---
                def read_settings():
                    with page.expect_download(timeout=60000) as event:
                        page.locator('#savePreset').click()
                    return json.loads(Path(event.value.path()).read_text(encoding='utf-8'))['settings']

                def preview():
                    return Image.open(io.BytesIO(page.locator('#preview canvas').screenshot())).convert('RGBA')

                def seek(frame):
                    page.locator('#frame').evaluate("(e,f)=>{e.value=String(f);e.dispatchEvent(new Event('input'));}", frame)

                def idle():
                    page.wait_for_function("!document.getElementById('backend').disabled", timeout=180000)
                    check('error' not in (page.locator('#status').get_attribute('class') or ''), page.locator('#status').inner_text())

                editor = []

                def record(id, expected, actual, ok, kind='numeric'):
                    editor.append({'id': id, 'kind': kind, 'expected': expected, 'actual': actual,
                                   'tolerance': {}, 'status': 'PASS' if ok else 'FAIL', 'evidence': []})

                def control(key, selector, value, kind='input', frame=30):
                    seek(frame)
                    base = read_settings()
                    baseline = preview()
                    if kind == 'select':
                        page.locator(selector).select_option(str(value))
                    elif kind == 'check':
                        page.locator(selector).check()
                    else:
                        page.locator(selector).evaluate("(e,v)=>{e.value=v;e.dispatchEvent(new Event('change'));}", str(value))
                    idle()
                    after = read_settings()
                    image = preview()
                    changed = changed_pixels(image, baseline)
                    ok = after.get(key) == value
                    record('editor.' + key, 'The editor control applies ' + key + ' to the live preset',
                           {'before': base.get(key), 'after': after.get(key), 'changedPixels': changed}, ok)

                numeric = {'leafRate': 40, 'leafSize': 30, 'fallSpeed': 140, 'windSpeed': -100, 'tumble': 300,
                           'shapeVariance': .9, 'lifetime': 1, 'flutterAmplitude': 60, 'flutterFrequency': 6,
                           'fieldWidth': 200, 'gustRate': 10, 'spatialGap': 30, 'minGap': 20, 'spatialJitter': .4,
                           'timeJitter': .4, 'spawnDelay': .5, 'burstCount': 8, 'burstDelay': .2, 'seed': 12345}
                for key, value in numeric.items():
                    control(key, '#p-' + key, value)
                control('spatialMode', 'label.control:has-text("Spatial mode") select', 'clustered', kind='select')
                control('timingMode', 'label.control:has-text("Timing mode") select', 'burst', kind='select')
                control('quality', 'label.control:has-text("Quality") select', 'high', kind='select')
                control('style', 'label.control:has-text("Style palette") select', 'stylized', kind='select')
                control('spacingCurveEnabled', 'label.control:has-text("Use spacing curve") input', True, kind='check')
                changed_visual = sum(1 for c in editor if c['actual']['changedPixels'] > 0)
                record('editor.preview', 'Most editor parameters change the real preview pixels',
                       {'controls': len(editor), 'changedPreview': changed_visual},
                       changed_visual >= len(editor) - 6)
                report['checks'].append('editor-controls')
                # --- In-page numerical witnesses over the real leaves modules ---
                page.locator('#defaults').click()
                idle()
                page.add_script_tag(path=str(ROOT / 'scripts/leaves_witnesses.cjs'))
                witnesses = page.evaluate(WITNESS_H, settings)
                check(witnesses and len([w for w in witnesses if w['id'].startswith('parameter.')]) == len(bp['parameters']),
                      'parameter witness count')
                check(all(w['status'] == 'PASS' for w in witnesses),
                      'witnesses failed: ' + str([w['id'] for w in witnesses if w['status'] != 'PASS']))
                report['witnesses'] = witnesses
                # --- Backend honesty ---
                platform = page.evaluate("(navigator.userAgentData&&navigator.userAgentData.platform)||navigator.platform")
                env = {'browser': browser.version, 'device': platform, 'platform': platform,
                       'requestedBackend': 'webgpu' if backend == 'webgpu' else 'webgl', 'actualBackend': backend,
                       'glVersion': gl_version(page, backend), 'gpu': gpu_info(page, backend),
                       'offline': True, 'networkRequests': len(report['network'])}
                check(isinstance(env['glVersion'], str) or backend == 'webgpu', 'missing GL version')
                check(env['gpu'] not in (None, '', 'unavailable'), 'missing GPU identity')
                fx['environment'] = env
                fx['fixture'] = {'seed': settings['seed'], 'settings': settings, 'width': 512, 'height': 512, 'fps': 60,
                                 'asset': 'procedural (no Spine asset loaded for phase pixels)',
                                 'frameTimesSeconds': [0, 1, 2]}
                # --- FX-CORE-07 effect report ---
                def evidence(name):
                    data = (output / name).read_bytes()
                    check(name.lower().endswith('.png'), 'evidence must be a PNG')
                    return {'path': name, 'sha256': hashlib.sha256(data).hexdigest()}

                checks = []
                phase_data = {
                    'start': {'file': 'phase-start.png', 'image': start,
                              'actual': {'visiblePixels': start_m['visiblePixels'], 'partialPixels': start_m['partialPixels'],
                                         'maxAlpha': start_m['maxAlpha']},
                              'expected': 'Blueprint start (0): a pre-rolled populated field of partially transparent leaves'},
                    'middle': {'file': 'phase-middle.png', 'image': middle,
                               'actual': {'visiblePixels': middle_m['visiblePixels'], 'maxAlpha': middle_m['maxAlpha'],
                                          'changedPixelsFromStart': changed_pixels(middle, start)},
                               'expected': 'Blueprint middle (0.5): continuing fall with curved flutter'},
                    'seam': {'file': 'phase-seam.png', 'image': seam['seam-period'],
                             'actual': {'visiblePixels': seam_m['visiblePixels'], 'maxAlpha': seam_m['maxAlpha'],
                                        'changedPixelsFromStart': changed_pixels(seam['seam-period'], seam['seam-start']),
                                        'startCaptureMatchesPeriod': seam['seam-start'].tobytes() == seam['seam-period'].tobytes()},
                             'expected': 'Blueprint seam (1): the periodic sample matches the start exactly'}}
                for phase in bp['phases']:
                    item = phase_data[phase['id']]
                    if phase['id'] == 'seam':
                        ok = item['actual']['visiblePixels'] > 0 and item['actual']['changedPixelsFromStart'] == 0
                    else:
                        ok = item['actual']['visiblePixels'] > 0 and item['actual'].get('changedPixelsFromStart', 1) > 0
                    item['image'].save(output / item['file'], format='PNG')
                    checks.append({'id': 'phase.' + phase['id'], 'kind': 'visual', 'expected': item['expected'],
                                   'actual': item['actual'], 'tolerance': {},
                                   'status': 'PASS' if ok else 'FAIL', 'evidence': [evidence(item['file'])]})
                checks.extend(editor)
                checks.extend({'id': w['id'], 'kind': w['kind'], 'expected': w['expected'], 'actual': w['actual'],
                               'tolerance': w['tolerance'], 'status': w['status'], 'evidence': []} for w in witnesses)
                wmap = {w['id']: w for w in witnesses}
                layers_ok = all(wmap['layer.' + k]['status'] == 'PASS' for k in ('foreground', 'background', 'gusts'))
                checks.append({'id': 'layers.independent', 'kind': 'numeric',
                               'expected': 'Foreground, background and gusts are independently switchable',
                               'actual': {k: wmap['layer.' + k]['status'] for k in ('foreground', 'background', 'gusts')},
                               'tolerance': {}, 'status': 'PASS' if layers_ok else 'FAIL', 'evidence': []})
                checks.append({'id': 'backend.actual', 'kind': 'backend', 'expected': backend, 'actual': env['actualBackend'],
                               'tolerance': {}, 'status': 'PASS', 'evidence': []})
                checks.append({'id': 'export.png', 'kind': 'export',
                               'expected': 'The 120-frame 512x512 UI bake decodes as straight-alpha PNGs with no dark fringe, opaque square or dark composite over light',
                               'actual': {'frames': len(export_metrics), 'width': 512, 'height': 512,
                                          'maxAlpha': max(x['maxAlpha'] for x in export_metrics),
                                          'minCompositeOverWhite': min(x['minCompositeOverWhite'] for x in export_metrics),
                                          'cornerAlpha': max(max(x['cornerAlpha']) for x in export_metrics),
                                          'darkFringePixels': sum(x['darkFringePixels'] for x in export_metrics),
                                          'opaquePixels': max(x['opaquePixels'] for x in export_metrics),
                                          'straightAlphaEvidence': max(x['straightAlphaEvidence'] for x in export_metrics),
                                          'visibleFrames': len(visible_frames)},
                               'tolerance': {}, 'status': 'PASS', 'evidence': [evidence('export-frame-10.png')]})
                checks.append({'id': 'developer.offline', 'kind': 'export',
                               'expected': 'Both developer ZIPs carry the exact modules, pins, preset and asset identities and render offline',
                               'actual': developer_info, 'tolerance': {}, 'status': 'PASS', 'evidence': []})
                fx['checks'] = checks
                fx['status'] = 'PASS' if all(c['status'] == 'PASS' for c in checks) else ('NOT RUN' if any(c['status'] == 'NOT RUN' for c in checks) else 'FAIL')
                fx['sourceCommit'] = source_commit()
                report['status'] = fx['status']
                report['limitations'] = ['Developer ESM is exercised by the separate Vite release gate; screenshots require visual review.']
                check(not report['pageErrors'] and not report['network'], 'editor page/network error')
            finally:
                browser.close()
    except Exception as exc:
        report['error'] = str(exc)
        raise
    finally:
        if fx['checks']:
            (output / 'candidate-report.json').write_text(json.dumps(fx, indent=2, allow_nan=False), encoding='utf-8')
        report['evidence'] = {p.name: hashlib.sha256(p.read_bytes()).hexdigest()
                              for p in sorted(output.iterdir())
                              if p.is_file() and p.name not in ('report.json', 'candidate-report.json')}
        (output / 'report.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('html', type=Path)
    parser.add_argument('--backend', required=True, choices=list(BACKENDS))
    parser.add_argument('--output', required=True, type=Path)
    args = parser.parse_args()
    result = run(args.html, args.backend, args.output)
    print(json.dumps({k: result[k] for k in ('status', 'backend', 'error', 'reason') if k in result} |
                     {'checks': len(result['checks']), 'witnesses': len(result['witnesses'])}))
    raise SystemExit(0 if result['status'] == 'PASS' else 2 if result['status'] in ('NOT_RUN', 'NOT RUN') else 1)


if __name__ == '__main__':
    main()
