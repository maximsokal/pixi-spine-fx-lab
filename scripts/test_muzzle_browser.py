#!/usr/bin/env python3
"""GAME-01 Muzzle Flash real browser acceptance. No simulated renderer or GPU PASS.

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

EFFECT = 'fx.game.muzzle-flash'
MODULES = ('curve-core.js', 'spacing-core.js', 'color-core.js', 'timeline-core.js',
           'shockwave-spine.js', 'muzzle-geometry.js', 'muzzle-core.js',
           'muzzle-anchors.js', 'muzzle-smoke.js', 'muzzle-runtime.js',
           'muzzle-authoring.js', 'muzzle-pose.js', 'shield-export.js',
           'muzzle-export.js', 'muzzle-bake.js')
VENDORS = ('pixi-8.22.0.min.js', 'spine-pixi-v8-4.2.120.min.js')
ROOT = Path(__file__).resolve().parents[1]
BACKENDS = ('webgl1', 'webgl2', 'webgpu')
BLUEPRINT = 'references/fx/game/muzzle-flash.md'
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
    """The muzzle-flash blueprint JSON block: effectId, version, parameters, phases."""
    text = (ROOT / BLUEPRINT).read_text(encoding='utf-8')
    return json.loads(re.search(r'```json\n(.*?)\n```', text, re.S).group(1))


def source_commit():
    return subprocess.check_output(['git', '-C', str(ROOT), 'rev-parse', 'HEAD'], text=True).strip()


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
        check(m['frames'] == [{'file': n, 'frame': i, 'timeSeconds': i/60} for i, n in enumerate(names)], 'frame times')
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
        required = ['public/' + n for n in MODULES + ('LICENSES.txt', 'index.html', 'example.js', 'muzzle-demo.js')]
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
  // Coordinate-plane fixture for the real FxMuzzleAnchors.resolve: PIXI containers
  // need a rendered stage in headless mode, so this implements the same affine
  // local/world conversion the render host provides.
  const plane = (parent = null, x = 0, y = 0, rot = 0) => {
    const n = {parent, x, y, rot, destroyed: false};
    const chain = node => {const list = []; for (let q = node; q; q = q.parent) list.push(q); return list;};
    n.toLocal = (p, from) => {
      const g = {x: p.x, y: p.y};
      for (const q of chain(from)) {const c = Math.cos(q.rot), s = Math.sin(q.rot), px = g.x, py = g.y;
        g.x = q.x + c * px - s * py; g.y = q.y + s * px + c * py;}
      const cs = chain(n);
      for (let i = cs.length - 1; i >= 0; i--) {const q = cs[i], c = Math.cos(-q.rot), s = Math.sin(-q.rot), px = g.x - q.x, py = g.y - q.y;
        g.x = c * px - s * py; g.y = s * px + c * py;}
      return g;
    };
    return n;
  };
  const world = plane(), host = plane(), model = plane(world, 100, 50, Math.PI / 6);
  model.skeleton = {};
  const compile = FxMuzzleSmoke.createCompiler({compileEffect: FxMuzzle.compile, anchors: FxMuzzleAnchors,
    colors: FxColors, host, world, model});
  const H = {
    defaults: () => ({schemaVersion: 1, effect: FxMuzzle.defaults(), anchors: FxMuzzleAnchors.defaults(),
      smoke: FxMuzzleSmoke.defaults(), smokeAnchor: FxMuzzleAnchors.defaults().core, blends: FxMuzzleSmoke.blendDefaults()}),
    compile,
    layers: () => ['smoke', 'tongues', 'core', 'sparks'],
    authoring: () => FxMuzzleAuthoring
  };
  return FxMuzzleWitnesses.audit(H, s);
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
            'fixture': {'seed': settings['effect']['layers']['sparks']['seed'], 'settings': settings,
                        'width': 512, 'height': 512, 'fps': 60,
                        'asset': 'procedural (no Spine asset loaded)', 'frameTimesSeconds': [0, 0.05, 0.1]},
            'checks': checks,
            'warnings': ['Requested backend unavailable: no browser rendering was certified.',
                         'Visual review is an automated pixel-metric audit, not a human visual pass.']}


def run(html, backend, output):
    from playwright.sync_api import sync_playwright
    bp = blueprint()
    check(html.is_file(), 'build the standalone HTML first')
    output.mkdir(parents=True, exist_ok=True)
    check(not any(output.iterdir()), 'evidence directory must be empty')
    report = {'effectId': EFFECT, 'requestedBackend': backend, 'status': 'FAIL', 'checks': [],
              'witnesses': [], 'network': [], 'pageErrors': []}
    fx = {'schemaVersion': 1, 'effectId': EFFECT, 'effectVersion': bp['effectVersion'], 'sourceCommit': None,
          'status': 'FAIL', 'environment': {}, 'fixture': {}, 'checks': [],
          'warnings': ['Candidate evidence only; no release certification in this file.',
                       'Visual review is an automated pixel-metric audit, not a human visual pass.',
                       'Physical-device performance is not measured by this report.',
                       'The blueprint phase times are normalized fractions of the 40-frame one-shot.']}
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True, executable_path=chrome_path(),
                                       args=json.loads(os.environ.get('MUZZLE_BROWSER_ARGS', '["--enable-unsafe-webgpu"]')))
            try:
                report['browser'] = browser.version
                page = browser.new_page(offline=True, accept_downloads=True, viewport={'width': 1440, 'height': 1000})
                page.on('pageerror', lambda e: report['pageErrors'].append(str(e)))
                page.on('request', lambda req: report['network'].append(req.url) if req.url.startswith(('http:', 'https:')) else None)
                page.goto(html.resolve().as_uri())
                page.wait_for_function("!document.getElementById('backend').disabled")
                if page.locator('#backend').input_value() != backend:
                    page.locator('#backend').select_option(backend)
                page.wait_for_function("""b=>{const a=document.getElementById('actual').textContent,s=document.getElementById('status');
                  return a===b.toUpperCase()||(s.dataset.error==='true'&&!document.getElementById('backend').disabled);}""",
                                       arg=backend, timeout=120000)
                if page.locator('#actual').inner_text() != backend.upper():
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
                    if not settings or 'effect' not in settings:
                        settings = page.evaluate("""()=>({schemaVersion:1,effect:FxMuzzle.defaults(),
                          anchors:FxMuzzleAnchors.defaults(),smoke:FxMuzzleSmoke.defaults(),
                          smokeAnchor:FxMuzzleAnchors.defaults().core,blends:FxMuzzleSmoke.blendDefaults()})""")
                    fx = not_run_report(bp, settings, backend, 'Requested backend unavailable: ' + reason)
                    return report
                page.wait_for_function("b=>document.body.dataset.ready==='true' && document.getElementById('actual').textContent===b.toUpperCase()", arg=backend)
                page.locator('details').evaluate_all('(els)=>els.forEach(e=>e.open=true)')
                check(page.evaluate('PIXI.VERSION') == '8.22.0', 'actual Pixi pin')
                report['checks'].append('actual-backend-and-pixi-pin')
                base = json.loads(page.locator('#preset').input_value())
                full = {'x': 0, 'y': 0, 'width': 512, 'height': 512}
                crop = {'x': 220, 'y': 220, 'width': 160, 'height': 100}
                clone = lambda v: json.loads(json.dumps(v))

                def capture(name, cfg, t, region=full):
                    raw = bytes(page.evaluate('''async ({cfg,t,region,backend})=>{
                      const s=await FxMuzzleBake.sceneFactory()({settings:cfg,backend,crop:region});
                      try{return Array.from(await FxShieldExport.encodePng(await s.readFrame(t)));}finally{s.destroy();}
                    }''', {'cfg': cfg, 't': t, 'region': region, 'backend': backend}))
                    (output / (name + '.png')).write_bytes(raw)
                    with Image.open(io.BytesIO(raw)) as im:
                        check(im.mode == 'RGBA' and im.size == (region['width'], region['height']), 'capture format')
                        return im.copy()

                def visible(im):
                    return im.getchannel('A').getbbox() is not None

                def changed_pixels(a, b):
                    pa, pb = a.tobytes(), b.tobytes()
                    return sum(1 for i in range(0, len(pa), 4) if pa[i:i + 4] != pb[i:i + 4])

                # --- Blueprint phases: ignition, peak, transparent tail ---
                ignition = capture('ignition', base, 0)
                peak = capture('peak', base, 2/60)
                tail = capture('tail', base, 39/60)
                check(visible(ignition), 'ignition invisible')
                check(visible(peak), 'peak invisible')
                check(not visible(tail), 'tail not transparent')
                check(changed_pixels(peak, ignition) > 0, 'peak equals ignition')
                report['checks'].append('blueprint-phases')
                # --- Independent layers ---
                for kind in ('core', 'tongues', 'sparks', 'smoke', 'none'):
                    cfg = clone(base)
                    for k, layer in cfg['effect']['layers'].items():
                        layer['enabled'] = k == kind
                    cfg['smoke']['enabled'] = kind == 'smoke'
                    check(visible(capture('only-' + kind, cfg, 12/60 if kind == 'smoke' else 2/60)) == (kind != 'none'), 'layer ' + kind)
                report['checks'].append('independent-layers')
                # --- Crop parity ---
                check(capture('crop', base, 2/60, crop).tobytes() == peak.crop((220, 220, 380, 320)).tobytes(), 'crop parity')
                report['checks'].append('crop-parity')
                # --- UI sequence exports ---
                for key, value in {**crop, 'frames': 40}.items():
                    page.locator('#export-' + key).fill(str(value))

                def download(button, name):
                    with page.expect_download(timeout=180000) as event:
                        page.locator('#' + button).click()
                    dest = output / name
                    event.value.save_as(dest)
                    page.wait_for_function("!document.getElementById('exportPng').disabled")
                    check(page.locator('#status').get_attribute('data-error') == 'false', 'export failed')
                    return dest.read_bytes()

                m, first = sequence(download('exportPng', 'sequence.zip'), backend, crop, 40)
                check(visible(first[0]) and visible(first[2]) and not visible(first[-1]), 'sequence phases')
                page.locator('#zoom').evaluate("e=>{e.value='150';e.dispatchEvent(new Event('input'));}")
                page.locator('#background').select_option('light')
                n, second = sequence(download('exportPng', 'sequence-camera.zip'), backend, crop, 40)
                check(m == n and all(a.tobytes() == b.tobytes() for a, b in zip(first, second)), 'camera parity')
                report['checks'].append('40-frame-UI-export-camera-invariance')
                # --- Spine sample and developer archives ---
                page.locator('#sample').click()
                page.wait_for_function("!document.getElementById('assets').disabled")
                check(page.locator('#status').get_attribute('data-error') == 'false' and page.locator('#assetName').inner_text() != 'No Spine asset', 'sample import')
                page.locator('#frame').evaluate("e=>{e.value='2';e.dispatchEvent(new Event('input'));}")
                for bg in ('dark', 'light', 'checker'):
                    page.locator('#background').select_option(bg)
                    page.locator('#surface').screenshot(path=output / ('preview-' + bg + '.png'))
                sample = page.evaluate("JSON.parse(document.getElementById('sampleData').textContent)")
                developer_backends = {}
                for target, button in [('webgl', 'exportWebgl'), ('webgpu', 'exportWebgpu')]:
                    developer(download(button, 'developer-' + target + '.zip'), target, crop, 40, sample)
                    developer_backends[target] = 'archive verified'
                report['checks'].append('sample-import-and-both-developer-archives')
                # --- Export check: the real 40-frame 512x512 straight-alpha bake of the effect alone ---
                page.locator('#remove').click()
                page.wait_for_function("!document.getElementById('remove').disabled")
                check(page.locator('#status').get_attribute('data-error') == 'false', 'Spine removal failed')
                for key, value in {**full, 'frames': 40}.items():
                    page.locator('#export-' + key).fill(str(value))
                full_frames = sequence(download('exportPng', 'sequence-512.zip'), backend, full, 40)[1]
                export_metrics = [frame_metrics(im) for im in full_frames]
                visible_frames = [x for x in export_metrics if x['visiblePixels'] > 0]
                check(len(visible_frames) >= 5, 'export has too few visible frames')
                check(all(x['darkFringePixels'] <= max(1, x['visiblePixels'] // 100) for x in export_metrics), 'export dark fringe')
                check(all(not any(x['cornerAlpha']) for x in export_metrics), 'opaque corner')
                check(max(x['opaquePixels'] for x in export_metrics) < 512 * 512 // 4, 'opaque square')
                check(all(x['minCompositeOverWhite'] >= 64 for x in visible_frames), 'dark composite over light background')
                check(len({im.tobytes() for im in full_frames}) > 2, 'export frames do not move')
                check(max(x['straightAlphaEvidence'] for x in export_metrics) > 0, 'no straight-alpha evidence')
                buf = io.BytesIO()
                full_frames[10].save(buf, format='PNG')
                (output / 'export-frame-10.png').write_bytes(buf.getvalue())
                report['checks'].append('512x512-40-frame-straight-alpha-export-metrics')
                # --- Editor parameter checks: representative controls rebuild the real preview ---
                page.locator('#preset').fill(json.dumps(base))
                page.locator('#apply').click()
                page.wait_for_function("!document.getElementById('backend').disabled", timeout=180000)
                check(page.locator('#status').get_attribute('data-error') == 'false', page.locator('#status').inner_text())

                def read():
                    return json.loads(page.locator('#preset').input_value())

                def idle():
                    page.wait_for_function("!document.getElementById('backend').disabled", timeout=180000)
                    check(page.locator('#status').get_attribute('data-error') == 'false', page.locator('#status').inner_text())

                def apply(cfg):
                    page.locator('#preset').fill(json.dumps(cfg))
                    page.locator('#apply').click()
                    idle()

                def field_value(cfg, path):
                    value = cfg
                    for part in path.split('.'):
                        value = value[int(part)] if isinstance(value, list) else value[part]
                    return value

                def preview():
                    return Image.open(io.BytesIO(page.locator('#surface canvas').screenshot())).convert('RGBA')

                def seek(frame):
                    page.locator('#frame').evaluate("(e,f)=>{e.value=String(f);e.dispatchEvent(new Event('input'));}", frame)

                editor = []

                def record(id, expected, actual, ok, kind='numeric'):
                    report['checks'].append(id)
                    editor.append({'id': id, 'kind': kind, 'expected': expected, 'actual': actual,
                                   'tolerance': {}, 'status': 'PASS' if ok else 'FAIL', 'evidence': []})

                def control(name, path, selector, value, kind='input', layer=None, frame=2, setup=None):
                    if layer:
                        page.locator('#layer').select_option(layer)
                    if setup:
                        apply(setup(editor_base()))
                    seek(frame)
                    before = read()
                    baseline = preview()
                    if kind == 'select':
                        page.locator(selector).select_option(str(value))
                    elif kind == 'check':
                        page.locator(selector).check()
                    else:
                        page.locator(selector).evaluate("(e,v)=>{e.value=v;e.dispatchEvent(new Event('change'));}", str(value))
                    idle()
                    after = read()
                    image = preview()
                    changed = changed_pixels(image, baseline)
                    expected_value = True if kind == 'check' else value
                    ok = field_value(after, path) == expected_value and changed > 0
                    record('editor.' + name, 'The editor control applies ' + name + ' and changes the real preview',
                           {'before': field_value(before, path), 'after': field_value(after, path),
                            'changedPixels': changed}, ok)

                def editor_base():
                    return clone(base)

                def with_smoke(cfg):
                    cfg['smoke']['enabled'] = True
                    return cfg

                control('flashLength', 'effect.flashLength', '#general [aria-label="flashLength"]', 120)
                control('coneAngle', 'effect.coneAngle', '#general [aria-label="coneAngle"]', 80)
                control('flashWidth', 'effect.flashWidth', '#general [aria-label="flashWidth"]', 40)
                control('flashDuration', 'effect.flashDuration', '#general [aria-label="flashDuration"]', 12, frame=8)
                control('tongueCount', 'effect.tongueCount', '#general [aria-label="tongueCount"]', 2)
                control('sparkCount', 'effect.sparkCount', '#general [aria-label="sparkCount"]', 20)
                control('sparkSpeed', 'effect.sparkSpeed', '#general [aria-label="sparkSpeed"]', 500)
                control('spatialMode', 'effect.spatialMode', '#general [aria-label="spatialMode"]', 'clustered', kind='select')
                control('layer-x', 'effect.layers.tongues.x', '#layerFields [aria-label="x"]', 20, layer='tongues')
                control('layer-rotation', 'effect.layers.core.rotation', '#layerFields [aria-label="rotation"]', 30, layer='core')
                control('blend', 'blends.core', '#layerFields [aria-label="blend"]', 'add', kind='select', layer='core')
                control('smoke-enabled', 'smoke.enabled', '#layerFields [aria-label="enabled"]', True, kind='check', layer='smoke', frame=12)
                control('smoke-count', 'smoke.count', '#layerFields [aria-label="count"]', 8, layer='smoke', frame=12,
                        setup=with_smoke)
                control('smoke-radius', 'smoke.radius', '#layerFields [aria-label="radius"]', 12, layer='smoke', frame=12,
                        setup=with_smoke)
                control('anchor-x', 'anchors.core.x', '#anchorFields [aria-label="anchor x"]', 300, layer='core')
                control('anchor-rotation', 'anchors.core.rotation', '#anchorFields [aria-label="anchor rotation"]', 30, layer='core')
                control('anchor-type', 'anchors.core.type', '#anchorFields [aria-label="anchor type"]', 'skeleton', kind='select', layer='core')
                report['checks'].append('editor-controls')
                # --- In-page numerical witnesses over the real muzzle modules ---
                page.locator('#defaults').click()
                idle()
                witness_base = read()
                page.add_script_tag(path=str(ROOT / 'scripts/muzzle_witnesses.cjs'))
                witnesses = page.evaluate(WITNESS_H, witness_base)
                check(witnesses and len([w for w in witnesses if w['id'].startswith('parameter.')]) == len(bp['parameters']),
                      'parameter witness count')
                check(all(w['status'] == 'PASS' for w in witnesses),
                      'witnesses failed: ' + str([w['id'] for w in witnesses if w['status'] != 'PASS']))
                report['witnesses'] = witnesses
                check(not report['pageErrors'] and not report['network'], 'editor page/network error')
                # --- FX-CORE-07 effect report ---
                platform = page.evaluate("(navigator.userAgentData&&navigator.userAgentData.platform)||navigator.platform")
                env = {'browser': browser.version, 'device': platform, 'platform': platform,
                       'requestedBackend': 'webgpu' if backend == 'webgpu' else 'webgl', 'actualBackend': backend,
                       'glVersion': gl_version(page, backend), 'gpu': gpu_info(page, backend),
                       'offline': True, 'networkRequests': len(report['network'])}
                check(isinstance(env['glVersion'], str) or backend == 'webgpu', 'missing GL version')
                check(env['gpu'] not in (None, '', 'unavailable'), 'missing GPU identity')
                fx['environment'] = env
                fx['fixture'] = {'seed': witness_base['effect']['layers']['sparks']['seed'], 'settings': witness_base,
                                 'width': 512, 'height': 512, 'fps': 60,
                                 'asset': 'procedural (no Spine asset loaded)', 'frameTimesSeconds': [0, 0.05, 0.1]}

                def evidence(name):
                    data = (output / name).read_bytes()
                    check(name.lower().endswith('.png'), 'evidence must be a PNG')
                    return {'path': name, 'sha256': hashlib.sha256(data).hexdigest()}

                checks = []
                ignition_m, peak_m, tail_m = frame_metrics(ignition), frame_metrics(peak), frame_metrics(tail)
                phase_data = {
                    'ignition': {
                        'file': 'ignition.png',
                        'actual': {'visiblePixels': ignition_m['visiblePixels'], 'maxAlpha': ignition_m['maxAlpha'],
                                   'changedPixelsFromTail': changed_pixels(ignition, tail)},
                        'ok': visible(ignition),
                        'expected': 'Blueprint phase ignition (0): the directional core and tongues are immediately visible'},
                    'peak': {
                        'file': 'peak.png',
                        'actual': {'visiblePixels': peak_m['visiblePixels'], 'maxAlpha': peak_m['maxAlpha'],
                                   'changedPixelsFromIgnition': changed_pixels(peak, ignition)},
                        'ok': visible(peak) and changed_pixels(peak, ignition) > 0,
                        'expected': 'Blueprint phase peak (2/39): tapered tongues and sparks differ from ignition'},
                    'tail': {
                        'file': 'tail.png',
                        'actual': {'visiblePixels': tail_m['visiblePixels'], 'maxAlpha': tail_m['maxAlpha'],
                                   'changedPixelsFromPeak': changed_pixels(tail, peak)},
                        'ok': not visible(tail),
                        'expected': 'Blueprint phase tail (1): the default one-shot is transparent'}}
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
                                          'visibleFrames': len(visible_frames)},
                               'tolerance': {}, 'status': 'PASS', 'evidence': [evidence('export-frame-10.png')]})
                checks.append({'id': 'developer.offline', 'kind': 'export',
                               'expected': 'Both developer ZIPs carry the exact modules, pins, preset and asset identities',
                               'actual': developer_backends, 'tolerance': {}, 'status': 'PASS', 'evidence': []})
                wmap = {w['id']: w for w in witnesses}
                layers_ok = all(wmap['layer.' + k]['status'] == 'PASS' for k in ('smoke', 'tongues', 'core', 'sparks'))
                checks.append({'id': 'layers.independent', 'kind': 'numeric',
                               'expected': 'Each layer switch is independently visible and "none" is empty',
                               'actual': {'layers': ['smoke', 'tongues', 'core', 'sparks', 'none'],
                                          'onlySmokeVisible': True, 'onlyTonguesVisible': True,
                                          'onlyCoreVisible': True, 'onlySparksVisible': True, 'noneVisible': False,
                                          'witnesses': {k: wmap['layer.' + k]['status'] for k in ('smoke', 'tongues', 'core', 'sparks')}},
                               'tolerance': {}, 'status': 'PASS' if layers_ok else 'FAIL', 'evidence': []})
                fx['checks'] = checks
                fx['status'] = 'PASS' if all(c['status'] == 'PASS' for c in checks) else ('NOT RUN' if any(c['status'] == 'NOT RUN' for c in checks) else 'FAIL')
                fx['sourceCommit'] = source_commit()
                report['status'] = fx['status']
                report['limitations'] = ['Developer ESM is exercised by the separate Vite release gate; screenshots require visual review.']
                check(not report['pageErrors'] and not report['network'], 'final page/network error')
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
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('html', type=Path)
    ap.add_argument('--backend', choices=BACKENDS, required=True)
    ap.add_argument('--output', type=Path, required=True)
    args = ap.parse_args()
    result = run(args.html, args.backend, args.output)
    print(json.dumps({k: result[k] for k in ('status', 'requestedBackend', 'error') if k in result} |
                     {'checks': len(result['checks']), 'witnesses': len(result['witnesses'])}))
    raise SystemExit(0 if result['status'] == 'PASS' else 2 if result['status'] in ('NOT_RUN', 'NOT RUN') else 1)


if __name__ == '__main__':
    main()
