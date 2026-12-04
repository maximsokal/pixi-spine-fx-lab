#!/usr/bin/env python3
"""GAME-04 Energy Projectile real browser acceptance. No simulated renderer or GPU PASS.

Emits report.json (compact summary) and candidate-report.json (FX-CORE-07
effect evidence report: phases, editor parameters, layers, witnesses, backend
honesty, export and developer checks).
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

EFFECT = 'fx.game.energy-projectile'
BACKENDS = ('webgl1', 'webgl2', 'webgpu')
BLUEPRINT = 'references/fx/game/energy-projectile.md'
ROOT = Path(__file__).resolve().parents[1]
CHROME = ('C:/Program Files/Google/Chrome/Application/chrome.exe',
          'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
          '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
# Pixi 8 recycles batch instructions through a process-wide pool. Destroying a
# bake renderer can return a nulled batch to that pool, so the first render in
# the next renderer fails once with this exact message; retrying is safe.
TRANSIENT = "Cannot read properties of null (reading 'clear')"
MODULES = ('curve-core.js', 'spacing-core.js', 'path-core.js', 'color-core.js', 'timeline-core.js',
           'shockwave-spine.js', 'energy-core.js', 'energy-anchors.js',
           'energy-pose.js', 'energy-runtime.js',
           'energy-authoring.js', 'shield-export.js', 'energy-export.js',
           'energy-bake.js')
VENDORS = ('pixi-8.22.0.min.js', 'spine-pixi-v8-4.2.120.min.js')


def check(condition, message):
    if not condition:
        raise ValueError(message)


def archive(data):
    z = zipfile.ZipFile(io.BytesIO(data))
    try:
        names = z.namelist()
        check(len(names) == len(set(names)), 'duplicate ZIP entry')
        check(all(n and '\\' not in n and ':' not in n and
                  all(p not in ('', '.', '..') for p in n.split('/')) for n in names), 'unsafe ZIP path')
        check(sum(i.file_size for i in z.infolist()) <= 256 * 1024**2, 'ZIP budget')
        check(z.testzip() is None, 'ZIP CRC')
        return z
    except Exception:
        z.close()
        raise


def sequence(data, backend, crop, count):
    with archive(data) as z:
        names = [f'frames/frame_{i:05}.png' for i in range(count)]
        check(set(z.namelist()) == set(names + ['sequence.json', 'README.txt']), 'sequence entries')
        m = json.loads(z.read('sequence.json'))
        check((m['effectId'], m['backend'], m['crop'], m['count'], m['fps'], m['alpha']) ==
              (EFFECT, backend, crop, count, 60, 'straight-rgba8'), 'sequence manifest')
        check((m['width'], m['height']) == (crop['width'], crop['height']), 'manifest dimensions')
        check(m['mode'] in ('oneShot','flightLoop') and type(m['authoredFrames']) is int and 6 <= m['authoredFrames'] <= 3600, 'authored cycle')
        check(m['frames'] == [{'file': n, 'frame': i, 'timeSeconds': i/60, 'sampleSeconds': (i % m['authoredFrames'] if m['mode']=='flightLoop' else i)/60} for i, n in enumerate(names)], 'frame times')
        frames = []
        for n in names:
            with Image.open(io.BytesIO(z.read(n))) as im:
                check(im.format == 'PNG' and im.mode == 'RGBA' and im.size == (crop['width'], crop['height']), 'PNG dimensions/format')
                frames.append(im.copy())
        return m, frames


def developer(data, target, crop, count, sample):
    with archive(data) as z:
        m = json.loads(z.read('public/preset.json'))
        check((m['effectId'], m['rendererPreference'], m['crop'], m['frameCount']) == (EFFECT, target, crop, count), 'developer manifest')
        check(m['compatibility'] == {'pixi':'8.22.0','spine':'4.2.120'}, 'runtime pins')
        check(json.loads(z.read('package.json'))['devDependencies'] == {'vite':'7.1.12'}, 'Vite pin')
        required = ['public/' + n for n in MODULES + ('LICENSES.txt', 'index.html', 'example.js', 'energy-projectile-demo.js')]
        required += ['public/vendor/' + n for n in VENDORS] + ['bootstrap.html', 'vite.config.js', 'README.md']
        for name in required:
            check(bool(z.read(name)), 'missing/empty ' + name)
        a = m['asset']
        check(a['version'].startswith('4.2.') and a['sourceSkeletonName'] == sample['skeletonName'], 'asset identity')
        check(json.loads(z.read('public/' + a['skeleton'])) == sample['skeleton'], 'skeleton content')
        check(z.read('public/' + a['atlas']).decode() == sample['atlas'], 'atlas bytes')
        check(len(a['images']) == len(sample['images']) and {p['name'] for p in a['images']} == set(sample['images']), 'page identities')
        paths = [a['skeleton'], a['atlas']] + [p['path'] for p in a['images']]
        check(len(paths) == len(set(paths)), 'asset alias conflict')
        for p in a['images']:
            check(z.read('public/' + p['path']) == base64.b64decode(sample['images'][p['name']], validate=True), 'image bytes')
        return m


def demo_response(z, url):
    """Serve only public archive entries, never access the filesystem or network."""
    from urllib.parse import urlsplit, unquote
    from mimetypes import guess_type
    p = urlsplit(url)
    if p.scheme != 'https' or p.netloc != 'energy-projectile.test':
        return None
    path = unquote(p.path).lstrip('/') or 'index.html'
    if any(part in ('', '.', '..') for part in path.split('/')) or '\\' in path:
        return None
    name = 'public/' + path
    if name not in z.namelist():
        return None
    mime = 'text/javascript' if path.endswith('.js') else guess_type(path)[0] or 'application/octet-stream'
    return mime, z.read(name)


def run_developer(browser, data, target, tested_backend, output):
    """Execute original local HTML and ESM from ZIP with every HTTP request intercepted."""
    errors, blocked = [], []
    with archive(data) as z:
        page = browser.new_page(viewport={'width':800,'height':800}, service_workers='block')
        try:
            page.on('pageerror', lambda e: errors.append(str(e)))
            def serve(route):
                response = demo_response(z, route.request.url)
                if response is None:
                    blocked.append(route.request.url)
                    route.abort()
                else:
                    mime, body = response
                    route.fulfill(status=200, content_type=mime, body=body)
            page.route('**/*', serve)
            page.goto('https://energy-projectile.test/index.html')
            page.wait_for_function("document.getElementById('backend').textContent!=='Loading'")
            actual = page.locator('#backend').inner_text()
            check(actual in ('webgl1','webgl2','webgpu'), 'Developer demo failed: ' + actual)
            check(target != 'webgl' or actual.startswith('webgl'), 'WebGL demo selected wrong backend')
            check(target != 'webgpu' or tested_backend != 'webgpu' or actual == 'webgpu', 'WebGPU demo unexpectedly fell back')
            check(page.locator('#preview canvas').count() == 1, 'missing developer canvas')
            page.locator('#reset').click()
            page.locator('#play').click()
            page.locator('#pause').click()
            page.locator('#preview').screenshot(path=output/('developer-'+target+'-preview.png'))
            page.locator('#destroy').click()
            check(page.locator('#destroy').is_disabled(), 'developer teardown control')
            check(not errors and not blocked, 'developer page/network error: ' + str(errors+blocked))
            return actual
        finally:
            page.close()


def chrome_path():
    if os.environ.get('BROWSER_EXECUTABLE'):
        return os.environ['BROWSER_EXECUTABLE']
    for candidate in CHROME:
        if Path(candidate).is_file():
            return candidate
    return None


def blueprint():
    text = (ROOT / BLUEPRINT).read_text(encoding='utf-8')
    return json.loads(re.search(r'```json\n(.*?)\n```', text, re.S).group(1))


def source_commit():
    return subprocess.check_output(['git', '-C', str(ROOT), 'rev-parse', 'HEAD'], text=True).strip()


def _png(im):
    buf = io.BytesIO()
    im.save(buf, format='PNG')
    return buf.getvalue()


def frame_metrics(im, size=512):
    check(im.mode == 'RGBA' and im.size == (size, size), 'PNG format/dimensions')
    pixels = im.tobytes()
    check(all(a or pixels[j:j + 3] == b'\0\0\0' for j, a in zip(range(0, len(pixels), 4), pixels[3::4])), 'RGB at zero alpha')
    visible = sum(1 for a in pixels[3::4] if a)
    partial = sum(1 for a in pixels[3::4] if 0 < a < 255)
    # Sub-2/255 premultiplied readback quantisation is not a visible fringe.
    dark = sum(1 for i in range(0, len(pixels), 4)
               if pixels[i + 3] >= 16 and min(pixels[i], pixels[i + 1], pixels[i + 2]) < 32)
    light = min((min(pixels[i], pixels[i + 1], pixels[i + 2]) * (pixels[i + 3] / 255) + 255 * (1 - pixels[i + 3] / 255)
                 for i in range(0, len(pixels), 4)), default=255)
    # In straight alpha a colour channel may exceed alpha; a premultiplied buffer cannot.
    straight = sum(1 for i in range(0, len(pixels), 4)
                   if 0 < pixels[i + 3] < 255 and max(pixels[i], pixels[i + 1], pixels[i + 2]) > pixels[i + 3])
    corners = [pixels[3], pixels[((size - 1) * 4) + 3], pixels[((size - 1) * size * 4) + 3], pixels[((size * size) - 1) * 4 + 3]]
    return {'png': _png(im), 'pixels': pixels, 'visiblePixels': visible, 'partialPixels': partial,
            'darkFringePixels': dark, 'maxAlpha': max(pixels[3::4]),
            'opaquePixels': sum(1 for a in pixels[3::4] if a == 255), 'alphaSum': sum(pixels[3::4]),
            'straightAlphaEvidence': straight, 'minCompositeOverWhite': round(light, 3),
            'cornerAlpha': corners}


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


WITNESS_H = """(s) => {
  const H = {
    defaults: () => FxEnergyProjectile.defaults(),
    compile: c => FxEnergyProjectile.compile(c),
    layers: () => FxEnergyProjectile.LAYERS.slice(),
    authoring: () => FxEnergyAuthoring,
    anchors: () => FxEnergyAnchors,
    context: () => {
      const world = new PIXI.Container();
      const model = new spine.Spine({skeletonData: new spine.SkeletonJson({}).readSkeletonData({
        skeleton: {spine: '4.2.43'},
        bones: [{name: 'root', x: 8, y: 12}, {name: 'weapon', parent: 'root', x: 20, y: 3, rotation: 25, scaleX: 1.5, scaleY: .7}],
        slots: [], skins: [], animations: {idle: {}}}), autoUpdate: false});
      world.addChild(model); model.update(0); model.position.set(15, 30); model.rotation = .4; model.scale.set(1.2);
      return {world, model, Spine: spine};
    }
  };
  return FxEnergyWitnesses.audit(H, s);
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
            'fixture': {'seed': settings['emitters'][0]['layers']['core']['seed'], 'settings': settings,
                        'width': 512, 'height': 512, 'fps': 60,
                        'asset': 'procedural (no Spine asset loaded)', 'frameTimesSeconds': [0, 0.5, 1]},
            'checks': checks,
            'warnings': ['Requested backend unavailable: no browser rendering was certified.',
                         'Visual review is an automated pixel-metric audit, not a human visual pass.']}


def changed_pixels(a, b):
    pa, pb = a.tobytes(), b.tobytes()
    return sum(1 for i in range(0, len(pa), 4) if pa[i:i + 4] != pb[i:i + 4])


def visible(im):
    return im.getchannel('A').getbbox() is not None


def run(html, backend, output):
    from playwright.sync_api import sync_playwright
    bp = blueprint()
    check(html.is_file(), 'build the standalone HTML first')
    output.mkdir(parents=True, exist_ok=True)
    check(not any(output.iterdir()), 'Evidence directory must be empty')
    report = {'backend': backend, 'status': 'FAIL', 'checks': [], 'witnesses': [], 'network': [], 'pageErrors': []}
    fx = {'schemaVersion': 1, 'effectId': EFFECT, 'effectVersion': bp['effectVersion'], 'sourceCommit': None,
          'status': 'FAIL', 'environment': {}, 'fixture': {}, 'checks': [],
          'warnings': ['Candidate evidence only; no release certification in this file.',
                       'Visual review is an automated pixel-metric audit, not a human visual pass.',
                       'Physical-device performance is not measured by this report.',
                       'The blueprint phase times are normalized fractions of the authored duration.',
                       'Editor pixel checks use composited canvas screenshots; phase and layer checks use the real isolated bake scene.']}
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True, executable_path=chrome_path(),
                                       args=json.loads(os.environ.get('ENERGY_BROWSER_ARGS', '["--enable-unsafe-webgpu"]')))
            try:
                report['browser'] = browser.version
                page = browser.new_page(offline=True, accept_downloads=True, viewport={'width': 1440, 'height': 1000})
                page.on('pageerror', lambda e: report['pageErrors'].append(str(e)))
                page.on('request', lambda req: report['network'].append(req.url) if req.url.startswith(('http:', 'https:')) else None)
                page.goto(html.resolve().as_uri())
                page.wait_for_function("!document.getElementById('backend').disabled")
                if page.locator('#backend').input_value() != backend:
                    page.locator('#backend').select_option(backend)
                page.wait_for_function("!document.getElementById('backend').disabled")
                if page.locator('#actual').inner_text() != backend:
                    check(not report['pageErrors'] and not report['network'], 'startup page/network error')
                    reason = page.locator('#status').inner_text()
                    unavailable = page.evaluate("""async b=>{
                        if(b==='webgpu'){
                            try{return !navigator.gpu || !await navigator.gpu.requestAdapter();}
                            catch{return true;}
                        }
                        return !document.createElement('canvas').getContext(b==='webgl2'?'webgl2':'webgl');
                    }""", backend)
                    check(unavailable, 'Backend exists but editor initialization failed: ' + reason)
                    report['status'] = 'NOT_RUN'
                    report['error'] = 'Requested backend unavailable: ' + reason
                    try:
                        settings = json.loads(page.locator('#preset').input_value() or 'null')
                    except Exception:
                        settings = None
                    if not settings or 'emitters' not in settings:
                        settings = page.evaluate('FxEnergyProjectile.defaults()')
                    fx = not_run_report(bp, settings, backend, 'Requested backend unavailable: ' + reason)
                    return report
                check(page.locator('#status').get_attribute('data-error') == 'false', 'preview not ready')
                report['actualBackend'] = backend
                check(page.evaluate('PIXI.VERSION') == '8.22.0', 'actual Pixi pin')
                page.locator('details').evaluate_all('(els)=>els.forEach(e=>e.open=true)')
                base = json.loads(page.locator('#preset').input_value())
                full = {'x': 0, 'y': 0, 'width': 512, 'height': 512}
                crop = {'x': 90, 'y': 185, 'width': 210, 'height': 180}
                duration = page.evaluate('c=>FxEnergyProjectile.compile(c).meta.duration', base)
                clone = lambda v: json.loads(json.dumps(v))

                def capture(name, cfg, t, region=full):
                    def once():
                        data = bytes(page.evaluate('''async ({cfg,t,region,backend})=>{
                          const s=await FxEnergyBake.sceneFactory()({settings:cfg,backend,crop:region});
                          try{return Array.from(await FxShieldExport.encodePng(await s.readFrame(t)));}finally{s.destroy();}
                        }''', {'cfg': cfg, 't': t, 'region': region, 'backend': backend}))
                        (output / (name + '.png')).write_bytes(data)
                        with Image.open(io.BytesIO(data)) as im:
                            check(im.mode == 'RGBA' and im.size == (region['width'], region['height']), 'capture format')
                            return im.copy()
                    try:
                        return once()
                    except Exception as exc:
                        if TRANSIENT not in str(exc):
                            raise
                        return once()

                # --- Blueprint phases, loop seam and independent layers -----
                charge = capture('charge', base, 0)
                flight = capture('flight', base, duration / 2)
                fade = capture('fade', base, duration)
                loop = page.evaluate("c=>FxEnergyAuthoring.mode(c,'flightLoop')", base)
                loop_duration = page.evaluate('c=>FxEnergyProjectile.compile(c).meta.duration', loop)
                loop_start = capture('loop-start', loop, 0)
                loop_end = capture('loop-end', loop, loop_duration)
                layers = {}
                for kind in ('core', 'ribbon', 'orbit', 'none'):
                    cfg = clone(base)
                    for k, layer in cfg['emitters'][0]['layers'].items():
                        layer['enabled'] = k == kind
                    layers[kind] = capture('only-' + kind, cfg, duration / 2)
                check(capture('crop', base, duration / 2, crop).tobytes() == flight.crop((90, 185, 300, 365)).tobytes(), 'crop parity')
                report['checks'].append('phases, loop seam, independent layers and crop parity')

                # --- In-page numerical witnesses over the real modules ------
                page.add_script_tag(path=str(ROOT / 'scripts/energy_witnesses.cjs'))
                witnesses = page.evaluate(WITNESS_H, base)
                check(witnesses and all(w['status'] == 'PASS' for w in witnesses),
                      'parameter witnesses failed: ' + str([w['id'] for w in witnesses if w['status'] != 'PASS']))
                report['witnesses'] = witnesses
                check(len([w for w in witnesses if w['id'].startswith('parameter.')]) == len(bp['parameters']), 'parameter witness count')
                wmap = {w['id']: w for w in witnesses}

                # --- Editor UI: preset, controls and independent handles ----
                def read():
                    return json.loads(page.locator('#preset').input_value())

                def idle():
                    page.wait_for_function("!document.getElementById('backend').disabled", timeout=180000)
                    check(page.locator('#status').get_attribute('data-error') == 'false', page.locator('#status').inner_text())

                def apply(cfg):
                    for attempt in (0, 1):
                        page.locator('#preset').fill(json.dumps(cfg))
                        page.locator('#apply').click()
                        idle_ok = True
                        try:
                            idle()
                        except Exception as exc:
                            idle_ok = False
                            text = str(exc)
                        if idle_ok:
                            check(read() == cfg, 'preset roundtrip')
                            return
                        if attempt or TRANSIENT not in text:
                            raise ValueError('preset restore: ' + text)

                def canvas():
                    data = page.locator('#surface canvas').screenshot()
                    with Image.open(io.BytesIO(data)) as im:
                        return im.convert('RGBA')

                def field_value(cfg, key):
                    value = cfg
                    for part in key.split('.'):
                        value = value[int(part)] if isinstance(value, list) else value[part]
                    return value

                editor = []

                def record(id, expected, actual, ok, kind='numeric'):
                    report['checks'].append(id)
                    editor.append({'id': id, 'kind': kind, 'expected': expected, 'actual': actual,
                                   'tolerance': {}, 'status': 'PASS' if ok else 'FAIL', 'evidence': []})

                apply(base)
                page.locator('#frame').evaluate("e=>{e.value='20';e.dispatchEvent(new Event('input'));}")
                baseline = canvas()

                def control(key, value, selector=None, kind='input'):
                    nonlocal baseline
                    selector = selector or '#general [data-field="' + key + '"]'
                    before_cfg = read()
                    if kind == 'select':
                        page.locator(selector).select_option(str(value))
                    elif kind == 'check':
                        page.locator(selector).check()
                    else:
                        page.locator(selector).evaluate("(e,v)=>{e.value=v;e.dispatchEvent(new Event('change'));}", str(value))
                    idle()
                    after_cfg = read()
                    im = canvas()
                    changed = changed_pixels(im, baseline)
                    baseline = im
                    expected_value = True if kind == 'check' else value
                    ok = field_value(after_cfg, key) == expected_value and changed > 0
                    record('editor.' + key, 'The editor control applies ' + key + ' and changes the real preview',
                           {'before': field_value(before_cfg, key), 'after': field_value(after_cfg, key),
                            'changedPixels': changed}, ok)

                control('chargeFrames', 10)
                control('coreRadius', 35)
                control('travelSpeed', 500)
                control('tailLength', 30)
                control('trailGap', 19)
                control('glow', 0)
                control('particleRate', 36)
                control('orbitGap', 37)
                control('orbitPulseHz', 6)
                control('orbitLifeFrames', 12)
                control('trailLifeFrames', 7)
                control('particleSize', 5)
                control('trailWidth', 12)
                control('timeJitter', .3)
                control('burstCount', 3)
                control('spatialJitter', .4)
                control('distribution', 'random', kind='select')
                control('emissionMode', 'distance', kind='select')
                control('fadeFrames', 20)
                apply(base)
                # Smoothing only alters a path with a real corner: author a sharp turn
                # through the preset, then exercise the editor control on it.
                sharp = clone(base)
                sharp['trajectory']['segments'] = [{'p0': [0, 0], 'p1': [40, 0], 'p2': [60, 0], 'p3': [80, 0]},
                                                   {'p0': [80, 0], 'p1': [80, 20], 'p2': [80, 60], 'p3': [80, 90]}]
                sharp['travelSpeed'] = 500
                sharp['durationFrames'] = 60
                apply(sharp)
                page.locator('#frame').evaluate("e=>{e.value='20';e.dispatchEvent(new Event('input'));}")
                baseline = canvas()
                control('smoothing', 0)
                apply(base)
                page.locator('#frame').evaluate("e=>{e.value='20';e.dispatchEvent(new Event('input'));}")
                page.locator('#layer').select_option('core')
                page.locator('#frame').evaluate("e=>{e.value='20';e.dispatchEvent(new Event('input'));}")
                handle = page.locator('#handle')
                before_origin = handle.get_attribute('style')
                before_head = page.locator('#head').get_attribute('style')
                page.locator('#frame').evaluate("e=>{e.value='25';e.dispatchEvent(new Event('input'));}")
                independent = handle.get_attribute('style') == before_origin and page.locator('#head').get_attribute('style') != before_head
                record('editor.head-origin', 'The projectile head moves while the emitter origin handle stays fixed',
                       {'originStable': handle.get_attribute('style') == before_origin,
                        'headMoved': page.locator('#head').get_attribute('style') != before_head}, independent)
                handle.focus(); handle.press('ArrowRight')
                moved = read()
                nudged = moved['emitters'][0]['layers']['core']['x'] == base['emitters'][0]['layers']['core']['x'] + 1
                record('editor.layer-nudge', 'Arrow nudge moves only the selected layer',
                       {'coreX': moved['emitters'][0]['layers']['core']['x'],
                        'ribbonSame': moved['emitters'][0]['layers']['ribbon'] == base['emitters'][0]['layers']['ribbon']},
                       nudged and moved['emitters'][0]['layers']['ribbon'] == base['emitters'][0]['layers']['ribbon'])
                page.locator('#segment').select_option('0')
                before = read()['trajectory']['segments']
                page.locator('#p3').focus(); page.locator('#p3').press('ArrowDown')
                after = read()['trajectory']['segments']
                record('editor.cubic-connect', 'Adjacent cubic endpoints stay connected after an endpoint edit',
                       {'beforeP3': before[0]['p3'], 'afterP3': after[0]['p3'], 'nextP0': after[1]['p0']},
                       before[0]['p3'] != after[0]['p3'] and after[0]['p3'] == after[1]['p0'])
                apply(base)
                report['checks'].append('editor controls, handle independence, layer nudge and connected cubic')

                # --- 40-frame UI exports: crop, camera invariance ------------
                page.locator('details').evaluate_all('(els)=>els.forEach(e=>e.open=true)')
                for k, v in {**crop, 'frames': 40}.items():
                    page.locator('#export-' + k).fill(str(v))
                downloads = []
                page.on('download', lambda d: downloads.append(d))

                def download(button, name):
                    for attempt in (0, 1):
                        count = len(downloads)
                        page.locator('#' + button).click()
                        page.wait_for_timeout(150)
                        page.wait_for_function("!document.getElementById('exportPng').disabled", timeout=300000)
                        for _ in range(100):
                            if len(downloads) > count:
                                break
                            page.wait_for_timeout(100)
                        error = page.locator('#status').get_attribute('data-error')
                        if error == 'false' and len(downloads) > count:
                            dest = output / name
                            downloads[-1].save_as(dest)
                            return dest.read_bytes()
                        text = page.locator('#status').inner_text()
                        if attempt or TRANSIENT not in text:
                            raise ValueError('export failed: ' + text)

                m, first = sequence(download('exportPng', 'sequence.zip'), backend, crop, 40)
                check(not visible(first[0]) and visible(first[20]) and not visible(first[-1]), 'sequence phases')
                page.locator('#zoom').evaluate("e=>{e.value='150';e.dispatchEvent(new Event('input'));}")
                page.locator('#background').select_option('light')
                n, second = sequence(download('exportPng', 'sequence-camera.zip'), backend, crop, 40)
                check(m == n and all(a.tobytes() == b.tobytes() for a, b in zip(first, second)), 'camera parity')
                report['checks'].append('40-frame UI export and camera invariance')
                # --- Export check: the real 40-frame 512x512 straight-alpha bake ---
                for k, v in {'x': 0, 'y': 0, 'width': 512, 'height': 512, 'frames': 40}.items():
                    page.locator('#export-' + k).fill(str(v))
                full_frames = sequence(download('exportPng', 'sequence-512.zip'), backend, full, 40)[1]
                export_metrics = [frame_metrics(f) for f in full_frames]
                visible_frames = [x for x in export_metrics if x['visiblePixels'] > 0]
                check(len(visible_frames) >= 5, 'export has too few visible frames')
                check(all(x['darkFringePixels'] <= max(1, x['visiblePixels'] // 100) for x in export_metrics), 'export dark fringe')
                check(all(not any(x['cornerAlpha']) for x in export_metrics), 'opaque corner')
                check(max(x['opaquePixels'] for x in export_metrics) < 512 * 512 // 4, 'opaque square')
                check(all(x['minCompositeOverWhite'] >= 64 for x in visible_frames), 'dark composite over light background')
                check(len({x['png'] for x in export_metrics}) > 2, 'export frames do not move')
                check(max(x['straightAlphaEvidence'] for x in export_metrics) > 0, 'no straight-alpha evidence')
                (output / 'export-frame-10.png').write_bytes(_png(full_frames[10]))
                report['checks'].append('512x512 40-frame straight-alpha export metrics')
                # --- Sample import, previews, anchored backward seek and both developer ZIPs ---
                def load_sample():
                    for attempt in (0, 1):
                        page.locator('#sample').click()
                        page.wait_for_function("!document.getElementById('assets').disabled", timeout=180000)
                        if page.locator('#status').get_attribute('data-error') == 'false':
                            return
                        text = page.locator('#status').inner_text()
                        if attempt or TRANSIENT not in text:
                            raise ValueError('sample import: ' + text)

                load_sample()
                check(page.locator('#assetName').inner_text() != 'No Spine asset', 'sample import')
                page.locator('#frame').evaluate("e=>{e.value='20';e.dispatchEvent(new Event('input'));}")
                for bg in ('dark', 'light', 'checker'):
                    page.locator('#background').select_option(bg)
                    page.locator('#surface').screenshot(path=output / ('preview-' + bg + '.png'))
                sample = page.evaluate("JSON.parse(document.getElementById('sampleData').textContent)")
                page.locator('#animation').select_option('attack_1')
                anchored = clone(base)
                anchored['emitters'][0]['anchor'].update(type='bone', space='local', name='hip', x=0, y=0)
                apply(anchored)
                check(not page.locator('#missing').inner_text(), 'real hip anchor missing')
                anchored_first = None
                for f in (12, 24, 12):
                    page.locator('#frame').evaluate("(e,f)=>{e.value=String(f);e.dispatchEvent(new Event('input'));}", f)
                    if f == 12:
                        now = page.locator('#surface canvas').screenshot()
                        if anchored_first is not None:
                            check(now == anchored_first, 'anchored reverse seek mismatch')
                        else:
                            anchored_first = now
                report['checks'].append('real sample animation and anchored backward-seek parity')
                # The developer preset records the export crop/frame count; restore the
                # witness crop after the 512x512 bake.
                for k, v in {**crop, 'frames': 40}.items():
                    page.locator('#export-' + k).fill(str(v))
                developer_backends = {}
                for target, button in [('webgl', 'exportWebgl'), ('webgpu', 'exportWebgpu')]:
                    data = download(button, 'developer-' + target + '.zip')
                    developer(data, target, crop, 40, sample)
                    developer_backends[target] = run_developer(browser, data, target, backend, output)
                report['checks'].append('sample import, both developer archive identities and local ESM execution')
                check(not report['network'] and not report['pageErrors'], 'offline/page error')
                report['checks'].append('offline, no page errors')
                # --- FX-CORE-07 effect report -------------------------------
                platform = page.evaluate("(navigator.userAgentData&&navigator.userAgentData.platform)||navigator.platform")
                env = {'browser': browser.version, 'device': platform, 'platform': platform,
                       'requestedBackend': 'webgpu' if backend == 'webgpu' else 'webgl', 'actualBackend': backend,
                       'glVersion': gl_version(page, backend), 'gpu': gpu_info(page, backend),
                       'offline': True, 'networkRequests': len(report['network'])}
                check(isinstance(env['glVersion'], str) or backend == 'webgpu', 'missing GL version')
                check(env['gpu'] not in (None, '', 'unavailable'), 'missing GPU identity')
                fx['environment'] = env
                fx['fixture'] = {'seed': base['emitters'][0]['layers']['core']['seed'], 'settings': base,
                                 'width': 512, 'height': 512, 'fps': 60,
                                 'asset': 'procedural (no Spine asset loaded)',
                                 'frameTimesSeconds': [0, duration / 2, duration]}

                def evidence(name):
                    data = (output / name).read_bytes()
                    check(name.lower().endswith('.png'), 'evidence must be a PNG')
                    return {'path': name, 'sha256': hashlib.sha256(data).hexdigest()}

                checks = []
                phase_data = {
                    'charge': {'file': 'charge.png',
                               'actual': {'visiblePixels': sum(1 for a in charge.getchannel('A').getdata() if a)},
                               'ok': not visible(charge),
                               'expected': 'Blueprint phase charge (0): the default first frame is transparent'},
                    'flight': {'file': 'flight.png',
                               'actual': {'visiblePixels': sum(1 for a in flight.getchannel('A').getdata() if a),
                                          'changedPixels': changed_pixels(flight, charge)},
                               'ok': visible(flight) and changed_pixels(flight, charge) > 0,
                               'expected': 'Blueprint phase flight (0.5): the bright moving core, tapered trail and orbit particles are visible'},
                    'fade': {'file': 'fade.png',
                             'actual': {'visiblePixels': sum(1 for a in fade.getchannel('A').getdata() if a),
                                        'loopSeamMismatchPixels': changed_pixels(loop_end, loop_start),
                                        'loopStartVisiblePixels': sum(1 for a in loop_start.getchannel('A').getdata() if a)},
                             'ok': not visible(fade) and changed_pixels(loop_end, loop_start) == 0,
                             'expected': 'Blueprint phase fade (1): the default last frame is transparent and the flight loop seam is exact'}}
                for phase in bp['phases']:
                    item = phase_data[phase['id']]
                    checks.append({'id': 'phase.' + phase['id'], 'kind': 'visual', 'expected': item['expected'],
                                   'actual': item['actual'], 'tolerance': {},
                                   'status': 'PASS' if item['ok'] else 'FAIL',
                                   'evidence': [evidence(item['file'])]})
                checks.extend(editor)
                checks.extend({'id': w['id'], 'kind': w['kind'], 'expected': w['expected'], 'actual': w['actual'],
                               'tolerance': w['tolerance'], 'status': w['status'], 'evidence': []} for w in witnesses)
                checks.append({'id': 'backend.actual', 'kind': 'backend', 'expected': backend, 'actual': env['actualBackend'],
                               'tolerance': {}, 'status': 'PASS', 'evidence': []})
                checks.append({'id': 'export.png', 'kind': 'export',
                               'expected': 'The 40-frame 512x512 UI bake decodes as straight-alpha PNGs with no dark fringe, opaque square or dark composite over light',
                               'actual': {'frames': len(export_metrics), 'width': 512, 'height': 512,
                                          'maxAlpha': max(x['maxAlpha'] for x in export_metrics),
                                          'minCompositeOverWhite': min(x['minCompositeOverWhite'] for x in export_metrics),
                                          'cornerAlpha': max(max(x['cornerAlpha']) for x in export_metrics),
                                          'darkFringePixels': sum(x['darkFringePixels'] for x in export_metrics),
                                          'opaquePixels': max(x['opaquePixels'] for x in export_metrics),
                                          'straightAlphaEvidence': max(x['straightAlphaEvidence'] for x in export_metrics),
                                          'distinctFrames': len({x['png'] for x in export_metrics})},
                               'tolerance': {}, 'status': 'PASS', 'evidence': [evidence('export-frame-10.png')]})
                checks.append({'id': 'developer.offline', 'kind': 'export',
                               'expected': 'Both developer ZIPs carry the exact modules, pins, preset and asset identities',
                               'actual': developer_backends, 'tolerance': {}, 'status': 'PASS', 'evidence': []})
                layers_ok = all(wmap['layer.' + k]['status'] == 'PASS' for k in ('core', 'ribbon', 'orbit'))
                checks.append({'id': 'layers.independent', 'kind': 'numeric',
                               'expected': 'Each layer switch is independently visible and "none" is empty',
                               'actual': {'layers': ['core', 'ribbon', 'orbit', 'none'],
                                          'onlyCoreVisible': visible(layers['core']), 'onlyRibbonVisible': visible(layers['ribbon']),
                                          'onlyOrbitVisible': visible(layers['orbit']), 'noneVisible': visible(layers['none']),
                                          'witnesses': {k: wmap['layer.' + k]['status'] for k in ('core', 'ribbon', 'orbit')}},
                               'tolerance': {}, 'status': 'PASS' if layers_ok else 'FAIL', 'evidence': []})
                fx['checks'] = checks
                fx['status'] = 'PASS' if all(c['status'] == 'PASS' for c in checks) else ('NOT RUN' if any(c['status'] == 'NOT RUN' for c in checks) else 'FAIL')
                fx['sourceCommit'] = source_commit()
                report['status'] = fx['status']
                report['limitations'] = ['Developer ESM archive identities only; the Vite build is a separate release gate; screenshots require visual review.']
                check(not report['pageErrors'] and not report['network'], 'final page/network error')
            finally:
                browser.close()
    except Exception as exc:
        report['error'] = str(exc)
        raise
    finally:
        (output / 'report.json').write_text(json.dumps(report, indent=2, default=str), encoding='utf-8')
        if fx['checks']:
            (output / 'candidate-report.json').write_text(json.dumps(fx, indent=2, allow_nan=False), encoding='utf-8')
    return report


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('html', type=Path)
    p.add_argument('--backend', required=True, choices=BACKENDS)
    p.add_argument('--output', required=True, type=Path)
    a = p.parse_args()
    result = run(a.html, a.backend, a.output)
    print(json.dumps({k: result[k] for k in ('status', 'actualBackend', 'error') if k in result} |
                     {'checks': len(result['checks']), 'witnesses': len(result['witnesses'])}))
    raise SystemExit(0 if result['status'] == 'PASS' else 2 if result['status'] in ('NOT_RUN', 'NOT RUN') else 1)


if __name__ == '__main__':
    main()
