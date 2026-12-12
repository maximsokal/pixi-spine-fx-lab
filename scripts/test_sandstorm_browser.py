#!/usr/bin/env python3
"""AIR-06 G05 candidate browser acceptance; not a release certificate.

Emits candidate-browser.json (compact summary) and candidate-report.json
(FX-CORE-07 effect evidence report: phases, parameter witnesses, backend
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
from pathlib import Path
from urllib.parse import unquote, urlsplit
import zipfile
from PIL import Image

import developer_demo_oracle as oracle

EFFECT = 'fx.air.sandstorm'
LAYERS = ('grains', 'haze', 'streaks')
MODULES = ('curve-core', 'spacing-core', 'color-core', 'sandstorm-field', 'sandstorm-particles',
           'sandstorm-scene', 'sandstorm-runtime', 'sandstorm-pose', 'sandstorm-editor')
GLOBALS = {'curve-core': 'FxCurves', 'spacing-core': 'FxSpacing', 'color-core': 'FxColors',
           'sandstorm-field': 'FxSandField', 'sandstorm-particles': 'FxSandParticles',
           'sandstorm-scene': 'FxSandstormScene', 'sandstorm-runtime': 'FxSandstormRuntime',
           'sandstorm-pose': 'FxSandstormPose', 'sandstorm-editor': 'FxSandstormEditor'}
DEPS = {'curve-core': (), 'spacing-core': ('curve-core',), 'color-core': ('curve-core',),
        'sandstorm-field': (), 'sandstorm-particles': ('sandstorm-field', 'curve-core', 'spacing-core', 'color-core'),
        'sandstorm-scene': ('sandstorm-field', 'sandstorm-particles', 'curve-core', 'color-core'),
        'sandstorm-runtime': ('sandstorm-scene',), 'sandstorm-pose': (),
        'sandstorm-editor': ('sandstorm-scene', 'sandstorm-pose')}
SIZES = {'low': 128, 'balanced': 256, 'high': 512}
FULL = {'x': 0, 'y': 0, 'width': 512, 'height': 512}
ROOT = Path(__file__).resolve().parents[1]
BLUEPRINT = 'references/fx/air/sandstorm.md'


def check(ok, message):
    if not ok:
        raise ValueError(message)


def blueprint():
    """The sandstorm blueprint JSON block: effectId, version, parameters, phases."""
    text = (ROOT / BLUEPRINT).read_text(encoding='utf-8')
    return json.loads(re.search(r'```json\n(.*?)\n```', text, re.S).group(1))


def source_commit():
    return subprocess.check_output(['git', '-C', str(ROOT), 'rev-parse', 'HEAD'], text=True).strip()


def archive(data):
    z = zipfile.ZipFile(io.BytesIO(data))
    try:
        names = z.namelist()
        check(len(names) == len(set(names)), 'duplicate ZIP entry')
        check(all(n and '\\' not in n and ':' not in n and all(p not in ('', '.', '..') for p in n.split('/')) for n in names), 'unsafe ZIP path')
        check(sum(i.file_size for i in z.infolist()) <= 256 * 1024 ** 2, 'ZIP budget')
        check(z.testzip() is None, 'ZIP CRC')
        return z
    except Exception:
        z.close()
        raise


def sequence(data, backend, settings, count, quality, *, pose=None, terminal=False, require_motion=False):
    """Validate one Sandstorm PNG bake ZIP against the real manifest and PNGs."""
    side = SIZES[quality]
    with archive(data) as z:
        names = [f'frames/{i:04d}.png' for i in range(count)]
        check(set(z.namelist()) == set(names + ['sequence.json']), 'sequence entries')
        m = json.loads(z.read('sequence.json'))
        check((m['schemaVersion'], m['effectId'], m['quality'], m['generation'], m['width'], m['height'],
               m['logicalCrop'], m['fps'], m['frameCount'], m['alpha'], m['frameFormula']) ==
              (1, EFFECT, quality, 'cpu-rgba', side, side, FULL, 60, count, 'straight-rgba8', 'frameIndex/60'),
              'sequence manifest')
        check(m['settings'] == settings, 'sequence settings')
        check(m['loopPolicy'] == ('periodic-half-open' if settings['mode'] == 'loop' else 'one-shot-stop-fade'),
              'sequence loop policy')
        if pose is None:
            check(m['anchorPolicy'] == 'snapshot-setup-pose' and 'poseSelection' not in m, 'anchor policy')
            check(m['frames'] == [{'frame': i, 'file': n, 'timeSeconds': i / 60} for i, n in enumerate(names)], 'frame times')
        else:
            check(m['anchorPolicy'] == 'per-frame-pose' and m['poseSelection'] == pose, 'pose anchor policy')
            check([(f['frame'], f['file'], f['timeSeconds'], isinstance(f.get('anchors'), list))
                   for f in m['frames']] == [(i, n, i / 60, True) for i, n in enumerate(names)], 'pose frame entries')
        frames = []
        visible_pixel_hashes = set()
        for i, n in enumerate(names):
            raw = z.read(n)
            with Image.open(io.BytesIO(raw)) as im:
                check(im.format == 'PNG' and im.mode == 'RGBA' and im.size == (side, side), 'PNG format/dimensions')
                pixels = im.tobytes()
                check(all(pixels[j + 3] or pixels[j:j + 3] == b'\0\0\0' for j in range(0, len(pixels), 4)), 'RGB at zero alpha')
                visible = im.getchannel('A').getbbox() is not None
                frames.append((hashlib.sha256(raw).hexdigest(), visible))
                if require_motion and i < count - 1 and visible:
                    visible_pixel_hashes.add(hashlib.sha256(pixels).digest())
        if require_motion:
            check(len(visible_pixel_hashes) >= 2, 'expected at least two distinct visible decoded frames')
        if terminal:
            check(frames[-1][1] is False, 'terminal frame is not fully transparent')
            check(any(v for _, v in frames[:-1]), 'no visible frame before the terminal frame')
        return m, frames


def decode_sequence(data, side, count):
    """Decode the real PNG frames of an already validated sequence archive."""
    with archive(data) as z:
        frames = []
        for i in range(count):
            with Image.open(io.BytesIO(z.read(f'frames/{i:04d}.png'))) as im:
                check(im.mode == 'RGBA' and im.size == (side, side), 'PNG format/dimensions')
                frames.append(im.copy())
        return frames


def developer(data, target, preset, sample, pose_selection, sources):
    """Validate one developer ZIP against the exact preset, assets and sources."""
    with archive(data) as z:
        manifest = json.loads(z.read('preset.json'))
        check(manifest == json.loads(z.read('public/preset.json')), 'preset aliases differ')
        check(set(manifest) == {'schemaVersion', 'target', 'generation', 'preset', 'poseSelection', 'asset'}, 'developer manifest fields')
        check((manifest['schemaVersion'], manifest['target'], manifest['generation']) == (1, target, 'cpu-rgba'), 'developer manifest')
        check(manifest['preset'] == preset, 'developer preset')
        check(manifest['poseSelection'] == pose_selection, 'developer pose selection')
        expected = {'preset.json', 'public/preset.json', 'LICENSES.txt', 'Sandstorm.mjs', 'demo.mjs',
                    'public/offline/demo.js', 'example.mjs', 'index.html', 'public/offline.html',
                    'package.json', 'README.md', 'public/offline/pixi.js', 'public/offline/spine.js'}
        expected |= {f'public/offline/{m}.js' for m in MODULES} | {f'modules/{m}.mjs' for m in MODULES}
        a = manifest['asset']
        if sample is None:
            check(a is None, 'developer asset without a loaded model')
        else:
            check(a is not None and (a['skeletonName'], a['skeleton'], a['atlas']) ==
                  ('skeleton.json', 'assets/skeleton.json', 'assets/atlas.atlas'), 'developer asset identity')
            expected |= {'public/' + a['skeleton'], 'public/' + a['atlas']} | {'public/' + p['path'] for p in a['images']}
            check(json.loads(z.read('public/' + a['skeleton'])) == sample['skeleton'], 'developer skeleton content')
            check(z.read('public/' + a['atlas']) == sample['atlas'].encode(), 'developer atlas bytes')
            check({p['name'] for p in a['images']} == set(sample['images']), 'developer page identities')
            for p in a['images']:
                check(z.read('public/' + p['path']) == base64.b64decode(sample['images'][p['name']], validate=True),
                      'developer page bytes')
        check(set(z.namelist()) == expected, 'developer entries')
        for module in MODULES:
            check(z.read(f'public/offline/{module}.js') == sources[module].encode(), 'source parity: ' + module)
            mjs = z.read(f'modules/{module}.mjs').decode()
            check(mjs == ''.join(f"import './{d}.mjs';\n" for d in DEPS[module]) + sources[module] +
                  f'\nexport const {GLOBALS[module]}=globalThis.{GLOBALS[module]};\n', 'module parity: ' + module)
        check(z.read('public/offline/pixi.js') == sources['pixi-8.22.0.min'].encode(), 'pixi parity')
        check(z.read('public/offline/spine.js') == sources['spine-pixi-v8-4.2.120.min'].encode(), 'spine parity')
        check(z.read('LICENSES.txt') == sources['runtimeLicenses'].encode(), 'license parity')
        package = json.loads(z.read('package.json'))
        check(package['dependencies'] == {'pixi.js': '8.22.0', '@esotericsoftware/spine-pixi-v8': '4.2.120'}, 'package pins')
        check(package['devDependencies'] == {'vite': '7.1.12'} and package['scripts']['build'] == 'vite build', 'vite pin')
        check(z.read('demo.mjs') == z.read('public/offline/demo.js'), 'demo parity')
        for n in ('index.html', 'public/offline.html', 'example.mjs', 'README.md', 'Sandstorm.mjs'):
            check(bool(z.read(n)), 'missing/empty ' + n)
        check(b"export {FxSandstormScene}" in z.read('Sandstorm.mjs'), 'Sandstorm.mjs exports')
        return manifest


def probe(page, backend):
    return page.evaluate('''async b=>{if(b==='webgpu'){try{return !!(navigator.gpu && await navigator.gpu.requestAdapter());}catch{return false;}}return !!document.createElement('canvas').getContext(b==='webgl2'?'webgl2':'webgl');}''', backend)


def demo_response(z, url):
    p = urlsplit(url)
    if p.scheme != 'https' or p.netloc != 'sandstorm.test':
        return None
    path = unquote(p.path).lstrip('/') or 'offline.html'
    if '\\' in path or any(k in ('', '.', '..') for k in path.split('/')):
        return None
    name = 'public/' + path
    if name not in z.namelist():
        return None
    mime = {'js': 'text/javascript', 'html': 'text/html', 'json': 'application/json',
            'txt': 'text/plain', 'atlas': 'text/plain'}.get(path.rsplit('.', 1)[-1], 'application/octet-stream')
    return mime, z.read(name)


def run_demo(browser, data, target):
    """One developer demo. Every outcome is a per-backend verdict dict (status PASS / FAIL / NOT RUN); a failing
    backend never aborts the other one, and NOT RUN is only returned for a proven-unavailable backend or the
    concrete known environment signature (developer_demo_oracle.classify)."""
    errors, blocked = [], []
    result = {'target': target, 'backend': None, 'demo': 'FAIL', 'status': oracle.FAIL, 'reason': None}
    with archive(data) as z:
        page = browser.new_page(service_workers='block')
        try:
            demo_oracle = oracle.Oracle(page)
            page.on('pageerror', lambda e: errors.append(str(e)))

            def serve(route):
                response = demo_response(z, route.request.url)
                if response is None:
                    blocked.append(route.request.url)
                    route.abort()
                else:
                    route.fulfill(status=200, content_type=response[0], body=response[1])

            page.route('**/*', serve)
            page.goto('https://sandstorm.test/offline.html')
            page.wait_for_function("['ready','error'].includes(document.getElementById('backend').dataset.state)", timeout=120000)
            state = page.locator('#backend').get_attribute('data-state')
            text = page.locator('#backend').inner_text()
            if state == 'error':
                # NOT RUN only for a WebGPU adapter that really does not exist AND the demo's own missing-WebGPU message
                # AND no other page error / blocked or external request; any other error is a FAIL, never a hidden one.
                adapter = probe(page, 'webgpu') if target == 'webgpu' else True
                status, why = oracle.unavailable_status(target, text, adapter, errors, blocked)
                result.update(status=status, reason=why, demo='NOT RUN' if status == oracle.NOT_RUN else 'FAIL')
                return result
            actual = text.split(' ')[0]
            result['backend'] = actual
            if actual != target:
                result['reason'] = target + ' developer demo rendered ' + actual
                return result
            canvas = page.locator('canvas')
            if canvas.count() != 1:
                result['reason'] = 'developer canvas'
                return result
            verdict = demo_oracle.finalize(demo_oracle.verdict(canvas, target), errors, blocked)
            result.update(status=verdict['status'], reason=verdict['reason'], animation=verdict['evidence'])
            if verdict['status'] == oracle.PASS:
                if errors or blocked:
                    result.update(status=oracle.FAIL, reason='developer page/network error: ' + str(errors + blocked))
                else:
                    result.update(demo='ready', canvas=[canvas.get_attribute('width'), canvas.get_attribute('height')],
                                  pageErrors=0, blockedRequests=0)
            elif verdict['status'] == oracle.NOT_RUN:
                result['demo'] = 'NOT RUN'
            return result
        except Exception as e:
            result.update(status=oracle.FAIL, reason=target + ' developer demo error: ' + str(e)[:300])
            return result
        finally:
            page.close()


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


def image_metrics(im):
    check(im.mode == 'RGBA', 'PNG format')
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
    corners = [im.getpixel((0, 0))[3], im.getpixel((im.width - 1, 0))[3],
               im.getpixel((0, im.height - 1))[3], im.getpixel((im.width - 1, im.height - 1))[3]]
    return {'visiblePixels': visible, 'partialPixels': partial, 'darkFringePixels': dark,
            'maxAlpha': max(pixels[3::4]), 'opaquePixels': sum(1 for a in pixels[3::4] if a == 255),
            'alphaSum': sum(pixels[3::4]), 'straightAlphaEvidence': straight,
            'minCompositeOverWhite': round(light, 3), 'cornerAlpha': corners}


def changed_pixels(a, b):
    pa, pb = a.tobytes(), b.tobytes()
    return sum(1 for i in range(0, len(pa), 4) if pa[i:i + 4] != pb[i:i + 4])


WITNESS_H = """(s) => {
  const H = {
    defaults: () => FxSandstormScene.defaults(),
    compile: (cfg) => FxSandstormScene.createPlan(cfg),
    layers: () => FxSandstormScene.defaults().layers.map(l => l.id),
    authoring: () => FxSandstormScene
  };
  return FxSandstormWitnesses.audit(H, s);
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
            'fixture': {'seed': settings['seed'], 'settings': settings,
                        'width': 512, 'height': 512, 'fps': 60,
                        'asset': 'procedural (no Spine asset loaded)', 'frameTimesSeconds': [0, 0.05, 0.1]},
            'checks': checks,
            'warnings': ['Requested backend unavailable: no browser rendering was certified.',
                         'Visual review is an automated pixel-metric audit, not a human visual pass.']}


def run(html, backend, output):
    from playwright.sync_api import sync_playwright
    bp = blueprint()
    check(html.is_file(), 'build standalone HTML first')
    output.mkdir(parents=True, exist_ok=True)
    check(not any(output.iterdir()), 'evidence directory must be empty')
    report = {'status': 'FAIL', 'requestedBackend': backend, 'actualBackend': None,
              'htmlSha256': hashlib.sha256(html.read_bytes()).hexdigest(), 'checks': [], 'witnesses': [],
              'pageErrors': [], 'network': [],
              'remaining': ['visual review', 'all individual parameter witnesses', 'architecture', 'physical-device performance']}
    fx = {'schemaVersion': 1, 'effectId': EFFECT, 'effectVersion': bp['effectVersion'], 'sourceCommit': None,
          'status': 'FAIL', 'environment': {}, 'fixture': {}, 'checks': [],
          'warnings': ['Candidate evidence only; no release certification in this file.',
                       'Visual review is an automated pixel-metric audit, not a human visual pass.',
                       'Physical-device performance is not measured by this report.',
                       'The blueprint phase times are normalized fractions of the 40-frame one-shot.']}
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=os.environ.get('SANDSTORM_HEADED') != '1',
                                       executable_path=os.environ.get('BROWSER_EXECUTABLE'),
                                       args=json.loads(os.environ.get('SANDSTORM_BROWSER_ARGS', '["--enable-unsafe-webgpu"]')))
            try:
                report['browser'] = browser.version
                page = browser.new_page(offline=True, accept_downloads=True, viewport={'width': 1440, 'height': 1000}, service_workers='block')
                page.on('pageerror', lambda e: report['pageErrors'].append(str(e)))
                page.on('request', lambda r: report['network'].append(r.url) if r.url.startswith(('http:', 'https:')) else None)

                def settle(timeout=180000):
                    page.wait_for_function("""() => {
                      const c=document.getElementById('controls'), s=document.getElementById('status');
                      return !c.disabled && !['Initializing','Preparing offline scene'].includes(s.textContent);
                    }""", timeout=timeout)

                def status_error():
                    return page.locator('#status').evaluate("e=>e.classList.contains('error')")

                page.goto(html.resolve().as_uri())
                settle()
                if page.locator('#actual').inner_text().split(' ')[0] != backend:
                    page.locator('#backend').select_option(backend)
                    settle()
                check(not report['pageErrors'] and not report['network'], 'startup page/network error')
                if page.locator('#actual').inner_text().split(' ')[0] != backend:
                    check(not probe(page, backend), 'backend available but editor failed: ' + page.locator('#status').inner_text())
                    report.update(status='NOT RUN', error='Requested backend unavailable')
                    try:
                        preset = json.loads(page.locator('#preset').input_value() or 'null')
                    except Exception:
                        preset = None
                    settings = preset.get('settings') if isinstance(preset, dict) else None
                    if not settings or 'layers' not in settings:
                        settings = page.evaluate("()=>FxSandstormScene.defaults()")
                    fx = not_run_report(bp, settings, backend, 'Requested backend unavailable: ' + page.locator('#status').inner_text())
                    return report
                check(not status_error(), 'preview not ready: ' + page.locator('#status').inner_text())
                report['actualBackend'] = backend
                check(page.evaluate('PIXI.VERSION') == '8.22.0', 'Pixi runtime pin')
                page.locator('details').evaluate_all('(els)=>els.forEach(e=>e.open=true)')

                def read():
                    return json.loads(page.locator('#preset').input_value())

                def apply(cfg):
                    page.locator('#preset').fill(json.dumps(cfg))
                    page.locator('#apply').click()
                    settle()
                    check(read() == cfg and not status_error(), 'preset restore')

                def download(button, name):
                    with page.expect_download(timeout=300000) as event:
                        page.locator('#' + button).click()
                    event.value.save_as(output / name)
                    settle()
                    check(not status_error(), 'export failed: ' + page.locator('#status').inner_text())
                    return (output / name).read_bytes()

                page.locator('#mode').select_option('oneShot')
                settle()
                check(page.locator('#durationFrames').input_value() == '40', 'one-shot duration')
                base = read()
                base_settings = base['settings']
                m, frames = sequence(download('bakePng', 'default.zip'), backend, base_settings, 40, base['quality'],
                                     terminal=True, require_motion=True)
                check(frames[20][1] and not frames[39][1], 'default bake peak/terminal')
                page.locator('#zoom').select_option('1.5')
                page.locator('#background').select_option('dark')
                page.locator('#frame').evaluate("e=>{e.value=20;e.dispatchEvent(new Event('input',{bubbles:true}));}")
                settle()
                check(page.locator('#frame').input_value() == '20', 'preview seek failed')
                _, again = sequence(download('bakePng', 'zoomed.zip'), backend, base_settings, 40, base['quality'],
                                    terminal=True, require_motion=True)
                check(frames == again, 'camera/background/preview time changed PNG bytes')
                for kind in (*LAYERS, 'none'):
                    cfg = json.loads(json.dumps(base))
                    for layer in cfg['settings']['layers']:
                        layer['enabled'] = layer['id'] == kind
                    apply(cfg)
                    _, layer_frames = sequence(download('bakePng', 'only-' + kind + '.zip'), backend,
                                               cfg['settings'], 40, cfg['quality'])
                    check(any(v for _, v in layer_frames[:39]) == (kind != 'none') and not layer_frames[39][1],
                          'independent layer: ' + kind)
                apply(base)
                report['checks'].append('actual backend, 40 frames, distinct visible decoded frames, terminal transparency, independent layers, camera/background/preview time byte parity')

                # --- Blueprint phase captures from the real scene plan ---
                def capture(name, t, side=512):
                    raw = bytes(page.evaluate('''async ({cfg,t,side})=>{
                      const plan=FxSandstormScene.createPlan(cfg),frame=plan.frameAt(t);
                      const pixels=frame.rasterize(side,side);
                      const png=await FxBlizzardPng.encodePng({pixels,width:side,height:side,alpha:'straight'});
                      return Array.from(png);
                    }''', {'cfg': base_settings, 't': t, 'side': side}))
                    (output / (name + '.png')).write_bytes(raw)
                    with Image.open(io.BytesIO(raw)) as im:
                        check(im.mode == 'RGBA' and im.size == (side, side), 'capture format')
                        return im.copy()

                end = 39 / 60
                front_frame = 1
                dense_frame = round(bp['phases'][1]['at'] * 39)
                front = capture('front', front_frame / 60)
                dense = capture('dense', dense_frame / 60)
                haze = capture('haze', end)
                check(front.getchannel('A').getbbox() is not None, 'front phase invisible')
                check(dense.getchannel('A').getbbox() is not None, 'dense phase invisible')
                check(haze.getchannel('A').getbbox() is None, 'haze phase not transparent')
                report['checks'].append('blueprint-phases-front-dense-haze')

                # --- 512x512 40-frame export metrics of the effect alone ---
                page.locator('#textureQuality').select_option('high')
                settle()
                high = read()
                check(high['quality'] == 'high' and high['settings']['quality'] == 'high', 'texture quality')
                raw = download('bakePng', 'full-512.zip')
                sequence(raw, backend, high['settings'], 40, 'high', terminal=True, require_motion=True)
                full_frames = decode_sequence(raw, 512, 40)
                export_metrics = [image_metrics(im) for im in full_frames]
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
                page.locator('#textureQuality').select_option('balanced')
                settle()
                report['checks'].append('512x512-40-frame-straight-alpha-export-metrics')

                # --- Bundled Spine sample, pose selection and real anchors ---
                page.locator('#sample').click()
                page.wait_for_function("document.getElementById('status').textContent==='Spine model loaded'", timeout=120000)
                settle()
                sample = page.evaluate("JSON.parse(document.getElementById('sampleData').textContent)")
                animation = page.locator('#animation option').nth(1).get_attribute('value')
                check(bool(animation), 'sample animation missing')
                page.locator('#animation').select_option(animation)
                settle()
                pose_selection = {'skin': page.locator('#skin').input_value(), 'animation': animation}
                bone = sample['skeleton']['bones'][0]['name']
                sample_base = read()
                anchored = json.loads(json.dumps(sample_base))
                anchored['settings']['layers'][0]['anchor'] = {'type': 'bone', 'space': 'world', 'name': bone,
                                                               'slot': '', 'x': 10, 'y': 5, 'rotation': 0}
                apply(anchored)
                check(page.locator('#diagnostics').inner_text() == '', 'valid anchor reported missing')
                m, sample_frames = sequence(download('bakePng', 'sample.zip'), backend, anchored['settings'], 40,
                                            anchored['quality'], pose=pose_selection)
                check(m['frames'][0]['anchors'] and all(e['pose'] is not None for e in m['frames'][0]['anchors']), 'resolved anchor pose')
                check(any(v for _, v in sample_frames[:39]), 'sample bake invisible')
                missing = json.loads(json.dumps(anchored))
                missing['settings']['layers'][0]['anchor']['name'] = 'missing-bone-air06'
                apply(missing)
                check('missing-anchor' in page.locator('#diagnostics').inner_text(), 'missing anchor not reported')
                m, _ = sequence(download('bakePng', 'missing-anchor.zip'), backend, missing['settings'], 40,
                                missing['quality'], pose=pose_selection)
                check(any(e['pose'] is None for e in m['frames'][0]['anchors']), 'missing anchor must hide only that layer')
                report['checks'].append('sample pose, resolved bone anchor, missing anchor hides only its layer')

                # --- exact developer sources/assets, offline demo startup and teardown ---
                apply(anchored)
                # The developer demo has no transport controls; a loop preset keeps
                # its requestAnimationFrame cycle running so the animation check is real.
                page.locator('#mode').select_option('loop')
                settle()
                dev_preset = read()
                sources = page.evaluate("""() => Object.fromEntries(%s.map(id => [id, document.getElementById(id).textContent]))""" %
                                        json.dumps(['pixi-8.22.0.min', 'spine-pixi-v8-4.2.120.min', 'runtimeLicenses', *MODULES]))
                report['developerBackends'] = {}
                for target, button in [('webgl', 'developerWebgl'), ('webgpu', 'developerWebgpu')]:
                    data = download(button, 'developer-' + target + '.zip')
                    developer(data, target, dev_preset, sample, pose_selection, sources)
                    report['developerBackends'][target] = run_demo(browser, data, target)
                check(not report['network'] and not report['pageErrors'], 'editor page/network error')
                report['checks'].append('sample, exact developer sources/assets, offline demo startup and animation')

                # --- In-page numerical witnesses over the real sandstorm modules ---
                page.locator('#reset').click()
                settle()
                check(not status_error(), page.locator('#status').inner_text())
                witness_base = read()['settings']
                page.add_script_tag(path=str(ROOT / 'scripts/sandstorm_witnesses.cjs'))
                witnesses = page.evaluate(WITNESS_H, witness_base)
                check(witnesses and len([w for w in witnesses if w['id'].startswith('parameter.')]) == len(bp['parameters']),
                      'parameter witness count')
                check(len([w for w in witnesses if w['id'].startswith('layer.')]) == len(LAYERS), 'layer witness count')
                check(any(w['id'] == 'terminal.transparency' for w in witnesses), 'terminal witness')
                check(all(w['status'] == 'PASS' for w in witnesses),
                      'witnesses failed: ' + str([w['id'] for w in witnesses if w['status'] != 'PASS']))
                report['witnesses'] = witnesses

                # --- FX-CORE-07 effect report ---
                platform = page.evaluate("(navigator.userAgentData&&navigator.userAgentData.platform)||navigator.platform")
                env = {'browser': browser.version, 'device': platform, 'platform': platform,
                       'requestedBackend': 'webgpu' if backend == 'webgpu' else 'webgl', 'actualBackend': backend,
                       'glVersion': gl_version(page, backend), 'gpu': gpu_info(page, backend),
                       'offline': True, 'networkRequests': len(report['network'])}
                check(isinstance(env['glVersion'], str) or backend == 'webgpu', 'missing GL version')
                check(env['gpu'] not in (None, '', 'unavailable'), 'missing GPU identity')
                fx['environment'] = env
                fx['fixture'] = {'seed': witness_base['seed'], 'settings': witness_base, 'width': 512, 'height': 512, 'fps': 60,
                                 'asset': 'Bundled sample ' + sample['skeletonName'] + ' (Spine ' + sample['skeleton']['skeleton']['spine'] + ')',
                                 'frameTimesSeconds': [0, 0.05, 0.1]}

                def evidence(name):
                    data = (output / name).read_bytes()
                    check(name.lower().endswith('.png'), 'evidence must be a PNG')
                    return {'path': name, 'sha256': hashlib.sha256(data).hexdigest()}

                checks = []
                front_m, dense_m, haze_m = image_metrics(front), image_metrics(dense), image_metrics(haze)
                phase_data = {
                    'front': {'file': 'front.png', 'at': bp['phases'][0]['at'],
                              'actual': {'at': bp['phases'][0]['at'], 'frame': front_frame,
                                         'visiblePixels': front_m['visiblePixels'], 'maxAlpha': front_m['maxAlpha']},
                              'ok': front.getchannel('A').getbbox() is not None,
                              'expected': 'Blueprint phase front (0): gust front begins; first grains appear as the one-shot envelope opens'},
                    'dense': {'file': 'dense.png', 'at': bp['phases'][1]['at'],
                              'actual': {'at': bp['phases'][1]['at'], 'frame': dense_frame,
                                         'visiblePixels': dense_m['visiblePixels'], 'maxAlpha': dense_m['maxAlpha'],
                                         'changedPixels': changed_pixels(dense, front)},
                              'ok': dense.getchannel('A').getbbox() is not None and changed_pixels(dense, front) > 0,
                              'expected': 'Blueprint phase dense (0.4): haze thickens, grains at peak density'},
                    'haze': {'file': 'haze.png', 'at': bp['phases'][2]['at'],
                             'actual': {'at': bp['phases'][2]['at'], 'frame': 39,
                                        'visiblePixels': haze_m['visiblePixels'], 'maxAlpha': haze_m['maxAlpha'],
                                        'changedPixels': changed_pixels(haze, dense)},
                             'ok': haze.getchannel('A').getbbox() is None,
                             'expected': 'Blueprint phase haze (1): trailing haze thins to a fully transparent terminal frame'}}
                for phase in bp['phases']:
                    item = phase_data[phase['id']]
                    checks.append({'id': 'phase.' + phase['id'], 'kind': 'visual', 'expected': item['expected'],
                                   'actual': item['actual'], 'tolerance': {},
                                   'status': 'PASS' if item['ok'] else 'FAIL',
                                   'evidence': [evidence(item['file'])]})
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
                demo_status = oracle.backend_status({k: v.get('status') for k, v in report['developerBackends'].items()},
                                                    ('webgl', 'webgpu'))
                checks.append({'id': 'developer.offline', 'kind': 'export',
                               'expected': 'Both developer ZIPs carry the exact modules, pins, preset and asset identities',
                               'actual': report['developerBackends'], 'tolerance': {}, 'status': demo_status, 'evidence': []})
                wmap = {w['id']: w for w in witnesses}
                layers_ok = all(wmap['layer.' + k]['status'] == 'PASS' for k in LAYERS)
                checks.append({'id': 'layers.independent', 'kind': 'numeric',
                               'expected': 'Each layer switch is independently visible and "none" is empty',
                               'actual': {'layers': [*LAYERS, 'none'],
                                          'witnesses': {k: wmap['layer.' + k]['status'] for k in LAYERS}},
                               'tolerance': {}, 'status': 'PASS' if layers_ok else 'FAIL', 'evidence': []})
                check(not report['pageErrors'] and not report['network'], 'final page/network error')
                fx['checks'] = checks
                fx['status'] = oracle.combine(c['status'] for c in checks)
                fx['sourceCommit'] = source_commit()
                report['status'] = fx['status']
                report['limitations'] = ['Developer ESM is exercised by the separate Vite release gate; screenshots require visual review.']
            finally:
                browser.close()
    except Exception as e:
        report['error'] = str(e)
        report['status'] = oracle.FAIL     # an exception can never leave a PASS/NOT RUN computed earlier
        fx['status'] = oracle.FAIL
    finally:
        if fx['checks']:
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
    print(json.dumps(result))
    raise SystemExit(oracle.exit_code(result['status']))
