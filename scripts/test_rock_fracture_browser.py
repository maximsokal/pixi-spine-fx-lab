#!/usr/bin/env python3
"""EARTH-02 G05 candidate browser acceptance; not a release certificate.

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

EFFECT = 'fx.earth.rock-fracture'
LAYERS = ('chunks', 'chips', 'dust')
VENDORS = ('pixi-8.22.0.min.js', 'spine-pixi-v8-4.2.120.min.js')
CROP = {'x': 128, 'y': 128, 'width': 256, 'height': 256}
FULL = {'x': 0, 'y': 0, 'width': 512, 'height': 512}
COUNT = 40
ROOT = Path(__file__).resolve().parents[1]
BLUEPRINT = 'references/fx/earth/rock-fracture.md'


def check(ok, message):
    if not ok:
        raise ValueError(message)


def blueprint():
    """The rock-fracture blueprint JSON block: effectId, version, parameters, phases."""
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


def sequence(data, backend, settings, crop, count, *, require_motion=False, pose=None, source=None, terminal=True):
    with archive(data) as z:
        names = [f'frames/frame_{i:05}.png' for i in range(count)]
        check(set(z.namelist()) == set(names + ['sequence.json', 'README.txt']), 'sequence entries')
        m = json.loads(z.read('sequence.json'))
        check((m['schemaVersion'], m['effectId'], m['backend'], m['settings'], m['crop'], m['width'], m['height'], m['count'], m['fps'], m['alpha'], m['frameFormula']) ==
              (1, EFFECT, backend, settings, crop, crop['width'], crop['height'], count, 60, 'straight-rgba8', 'frameIndex/60'), 'sequence manifest')
        check(m['frames'] == [{'file': n, 'frame': i, 'timeSeconds': i / 60} for i, n in enumerate(names)], 'frame times')
        if pose is not None:
            check(m['pose'] == pose, 'sequence pose options')
        if source is None:
            check(m['source'] is None, 'sequence source must be null')
        else:
            check(m['source']['name'] == source['skeletonName'] and m['source']['atlasName'] == source['atlasName'] and
                  set(m['source']['images']) == set(source['images']), 'sequence source metadata')
        frames = []
        visible_pixel_hashes = set()
        for i, n in enumerate(names):
            raw = z.read(n)
            with Image.open(io.BytesIO(raw)) as im:
                check(im.format == 'PNG' and im.mode == 'RGBA' and im.size == (crop['width'], crop['height']), 'PNG format/dimensions')
                pixels = im.tobytes()
                check(all(pixels[j + 3] or pixels[j:j + 3] == b'\0\0\0' for j in range(0, len(pixels), 4)), 'RGB at zero alpha')
                visible = im.getchannel('A').getbbox() is not None
                frames.append((hashlib.sha256(raw).hexdigest(), visible))
                if require_motion and i < count - 1 and visible:
                    visible_pixel_hashes.add(hashlib.sha256(pixels).digest())
        if require_motion:
            check(len(visible_pixel_hashes) >= 2, 'expected at least two distinct visible decoded frames before terminal')
        if terminal:
            check(not frames[count - 1][1], 'terminal frame must be fully transparent')
        return m, frames


def decode_sequence(data, crop, count):
    """Decode the real PNG frames of an already validated sequence archive."""
    with archive(data) as z:
        frames = []
        for i in range(count):
            with Image.open(io.BytesIO(z.read(f'frames/frame_{i:05}.png'))) as im:
                check(im.mode == 'RGBA' and im.size == (crop['width'], crop['height']), 'PNG format/dimensions')
                frames.append(im.copy())
        return frames


def developer(data, target, settings, crop, count, seconds, sample, options, sources, modules):
    with archive(data) as z:
        m = json.loads(z.read('public/preset.json'))
        check((m['schemaVersion'], m['effectId'], m['target'], m['config']) == (1, EFFECT, target, settings), 'developer manifest')
        check((m['seconds'], m['options']) == (seconds, options), 'developer time/pose')
        check(m['compatibility'] == {'pixi': '8.22.0', 'spine': '4.2.120'}, 'runtime pins')
        package = json.loads(z.read('package.json'))
        check(package['dependencies'] == {'pixi.js': '8.22.0', '@esotericsoftware/spine-pixi-v8': '4.2.120'}, 'package pins')
        check(package['devDependencies'] == {'vite': '7.1.12'} and package['scripts']['build'] == 'vite build', 'vite scaffold')
        for n in modules:
            check(z.read('public/' + n) == sources['sources'][n].encode(), 'source parity: ' + n)
        for n in VENDORS:
            check(z.read('public/vendor/' + n) == sources['vendors'][n].encode(), 'vendor parity: ' + n)
        check(z.read('public/LICENSES.txt') == sources['licenses'].encode(), 'license parity')
        for n in ('public/index.html', 'public/example.js', 'index.html', 'README.md'):
            check(bool(z.read(n)), 'missing/empty ' + n)
        a = m['asset']
        check((a['skeletonName'], a['atlasName'], a['atlas']) == (sample['skeletonName'], sample['atlasName'], ''), 'asset identity')
        check(json.loads(base64.b64decode(a['skeletonBytes'], validate=True)) == sample['skeleton'], 'skeleton content')
        check(base64.b64decode(a['atlasBytes'], validate=True) == sample['atlas'].encode(), 'atlas bytes')
        check(set(a['images']) == set(sample['images']), 'page identities')
        for name in a['images']:
            check(base64.b64decode(a['images'][name], validate=True) == base64.b64decode(sample['images'][name], validate=True), 'page bytes: ' + name)
        return m


def probe(page, backend):
    return page.evaluate('''async b=>{if(b==='webgpu'){try{return !!(navigator.gpu && await navigator.gpu.requestAdapter());}catch{return false;}}return !!document.createElement('canvas').getContext(b==='webgl2'?'webgl2':'webgl');}''', backend)


def demo_response(z, url):
    p = urlsplit(url)
    if p.scheme != 'https' or p.netloc != 'rock-fracture.test':
        return None
    path = unquote(p.path).lstrip('/') or 'index.html'
    if '\\' in path or any(k in ('', '.', '..') for k in path.split('/')):
        return None
    name = 'public/' + path
    if name not in z.namelist():
        return None
    mime = {'js': 'text/javascript', 'html': 'text/html', 'json': 'application/json'}.get(path.rsplit('.', 1)[-1], 'application/octet-stream')
    return mime, z.read(name)


def run_demo(browser, data, target, backend):
    errors = []
    blocked = []
    with archive(data) as z:
        page = browser.new_page(service_workers='block')
        try:
            page.on('pageerror', lambda e: errors.append(str(e)))
            def serve(route):
                response = demo_response(z, route.request.url)
                if response is None:
                    blocked.append(route.request.url)
                    route.abort()
                else:
                    route.fulfill(status=200, content_type=response[0], body=response[1])
            page.route('**/*', serve)
            page.goto('https://rock-fracture.test/index.html')
            page.wait_for_function("document.getElementById('backend').textContent!=='Loading'")
            actual = page.locator('#backend').inner_text().split(' ')[0]
            check(actual in ('webgl1', 'webgl2', 'webgpu'), 'developer startup failed: ' + page.locator('#backend').inner_text())
            check(target != 'webgl' or actual.startswith('webgl'), 'WebGL ZIP selected wrong backend')
            check(target != 'webgpu' or not probe(page, 'webgpu') or actual == 'webgpu', 'WebGPU adapter available but demo fell back')
            check(target != 'webgpu' or backend != 'webgpu' or actual == 'webgpu', 'unexpected WebGPU fallback')
            check(page.locator('#preview canvas').count() == 1, 'developer canvas')
            for k in ('reset', 'play', 'pause', 'destroy'):
                page.locator('#' + k).click()
            check(page.locator('#destroy').is_disabled() and page.locator('#preview canvas').count() == 0, 'developer teardown')
            check(not errors and not blocked, 'developer page/network error: ' + str(errors + blocked))
            return actual
        finally:
            page.close()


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
    defaults: () => FxRockFracture.defaults(),
    compile: (cfg) => FxRockFracture.compile(cfg),
    authoringDefaults: () => FxRockFractureAuthoring.defaults(),
    layersDefaults: () => FxRockFractureLayers.defaults(),
    layersCompile: (a,b,c) => FxRockFractureLayers.compile(a,b,c),
    limits: () => FxRockFractureRuntime.LIMITS,
    runtime: FxRockFractureRuntime,
    PIXI: PIXI,
    layerIds: () => FxRockFractureLayers.IDS,
    END: FxRockFracture.END,
    FPS: FxRockFracture.FPS
  };
  return FxRockFractureWitnesses.audit(H, s);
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


def set_crop(page, crop):
    inputs = page.locator('#crop label').locator('input')
    check(inputs.count() == 4, 'crop inputs')
    for i, k in enumerate(('x', 'y', 'width', 'height')):
        inputs.nth(i).fill(str(crop[k]))
        inputs.nth(i).dispatch_event('change')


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
            browser = p.chromium.launch(headless=os.environ.get('ROCK_HEADED') != '1',
                                       executable_path=os.environ.get('BROWSER_EXECUTABLE'),
                                       args=json.loads(os.environ.get('ROCK_BROWSER_ARGS', '[]')))
            try:
                report['browser'] = browser.version
                page = browser.new_page(offline=True, accept_downloads=True, viewport={'width': 1440, 'height': 1000}, service_workers='block')
                page.on('pageerror', lambda e: report['pageErrors'].append(str(e)))
                page.on('request', lambda r: report['network'].append(r.url) if r.url.startswith(('http:', 'https:')) else None)
                page.goto(html.resolve().as_uri())
                page.wait_for_function("!document.getElementById('backend').disabled")
                if page.locator('#actual').inner_text().split(' ')[0] != backend:
                    page.locator('#backend').select_option(backend)
                    page.wait_for_function("!document.getElementById('backend').disabled")
                check(not report['pageErrors'] and not report['network'], 'startup page/network error')
                if page.locator('#actual').inner_text().split(' ')[0] != backend:
                    check(not probe(page, backend), 'backend available but editor failed: ' + page.locator('#status').inner_text())
                    report.update(status='NOT RUN', error='Requested backend unavailable')
                    try:
                        settings = json.loads(page.locator('#preset').input_value() or 'null')
                    except Exception:
                        settings = None
                    if not settings or 'settings' not in settings:
                        settings = {'settings': page.evaluate("()=>FxRockFracture.defaults()")}
                    fx = not_run_report(bp, settings['settings'], backend, 'Requested backend unavailable: ' + page.locator('#status').inner_text())
                    return report
                check(page.locator('#status').get_attribute('data-error') == 'false', 'preview not ready')
                report['actualBackend'] = backend
                check(page.evaluate('PIXI.VERSION') == '8.22.0', 'Pixi runtime pin')
                page.locator('details').evaluate_all('(els)=>els.forEach(e=>e.open=true)')
                modules = page.evaluate("Array.from(FxRockFractureExport.FILES).concat(['fracture-export.js'])")

                def read():
                    return json.loads(page.locator('#preset').input_value())
                def apply(cfg):
                    page.locator('#preset').fill(json.dumps(cfg))
                    page.locator('#apply').click()
                    check(read() == cfg and page.locator('#status').get_attribute('data-error') == 'false', 'preset restore')
                def download(button, name):
                    with page.expect_download(timeout=180000) as event:
                        page.locator('#' + button).click()
                    event.value.save_as(output / name)
                    page.wait_for_function("!document.getElementById('backend').disabled")
                    check(page.locator('#status').get_attribute('data-error') == 'false', 'export failed')
                    return (output / name).read_bytes()
                base = read()
                set_crop(page, CROP)
                m, frames = sequence(download('png', 'default.zip'), backend, base, CROP, COUNT, require_motion=True)
                page.locator('#frame').evaluate("e=>{e.value=20;e.dispatchEvent(new Event('input',{bubbles:true}));}")
                check(page.locator('#frame').input_value() == '20', 'preview seek failed')
                _, again = sequence(download('png', 'seeked.zip'), backend, base, CROP, COUNT, require_motion=True)
                check(frames == again, 'preview time changed PNG bytes')
                for kind in (*LAYERS, 'none'):
                    cfg = json.loads(json.dumps(base))
                    for k in LAYERS:
                        cfg['layerSettings']['layers'][k]['enabled'] = k == kind
                    apply(cfg)
                    _, layer = sequence(download('png', 'only-' + kind + '.zip'), backend, cfg, CROP, COUNT)
                    check(any(v for _, v in layer[:COUNT - 1]) == (kind != 'none') and not any(v for _, v in layer[COUNT - 1:]), 'independent layer: ' + kind)
                apply(base)
                report['checks'].append('actual backend, 40 frames, distinct visible decoded frames, terminal transparency, independent layers, preview time byte parity')
                # --- Blueprint phase captures from the real bake scene ---
                def capture(name, cfg, t, region=FULL):
                    raw = bytes(page.evaluate('''async ({cfg,t,region,backend})=>{
                      const f=FxRockFractureExport.sceneFactory({source:null,options:{animation:'',skin:'',speed:1,visible:true},env:globalThis});
                      const s=await f({settings:cfg,backend,crop:region});
                      try{return Array.from(await FxShieldExport.encodePng(await s.readFrame(t)));}finally{s.destroy();}
                    }''', {'cfg': cfg, 't': t, 'region': region, 'backend': backend}))
                    (output / (name + '.png')).write_bytes(raw)
                    with Image.open(io.BytesIO(raw)) as im:
                        check(im.mode == 'RGBA' and im.size == (region['width'], region['height']), 'capture format')
                        return im.copy()
                fracture = capture('fracture', base, 0)
                separate = capture('separate', base, bp['phases'][1]['at'] * (COUNT - 1) / 60)
                fall = capture('fall', base, (COUNT - 1) / 60)
                check(fracture.getchannel('A').getbbox() is not None, 'fracture invisible')
                check(separate.getchannel('A').getbbox() is not None and changed_pixels(separate, fracture) > 0, 'separate invisible or unchanged')
                check(fall.getchannel('A').getbbox() is None, 'fall not transparent')
                report['checks'].append('blueprint-phases-fracture-separate-fall')
                # --- 512x512 40-frame export metrics of the effect alone ---
                set_crop(page, FULL)
                raw = download('png', 'full-512.zip')
                sequence(raw, backend, base, FULL, COUNT, require_motion=True)
                full_frames = decode_sequence(raw, FULL, COUNT)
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
                set_crop(page, CROP)
                report['checks'].append('512x512-40-frame-straight-alpha-export-metrics')
                # --- Spine sample and both developer handoffs ---
                page.locator('#sample').click()
                page.wait_for_function("!document.getElementById('backend').disabled")
                check(page.locator('#status').inner_text() == 'Source accepted', 'sample load failed')
                sample = page.evaluate("JSON.parse(document.getElementById('sampleData').textContent)")
                sources = page.evaluate("JSON.parse(document.getElementById('developerData').textContent)")
                animation = page.locator('#pose label').nth(0).locator('select').evaluate("e=>[...e.options].map(o=>o.value).find(v=>v==='idle')||[...e.options].map(o=>o.value).filter(Boolean)[0]")
                check(bool(animation), 'sample animation missing')
                page.locator('#pose label').nth(0).locator('select').select_option(animation)
                page.locator('#pose label').nth(2).locator('input').fill('1.5')
                page.locator('#pose label').nth(2).locator('input').dispatch_event('change')
                page.locator('#frame').evaluate("e=>{e.value=12;e.dispatchEvent(new Event('input',{bubbles:true}));}")
                options = {'animation': animation, 'skin': page.locator('#pose label').nth(1).locator('select').input_value(), 'speed': 1.5, 'visible': True}
                m, asset_frames = sequence(download('png', 'sample.zip'), backend, base, CROP, COUNT, pose=options, source=sample, terminal=False)
                check(any(v for _, v in asset_frames[COUNT - 1:]), 'Spine must remain visible after FX terminal')
                report['developerBackends'] = {}
                for target, button in [('webgl', 'zipGL'), ('webgpu', 'zipGPU')]:
                    data = download(button, 'developer-' + target + '.zip')
                    developer(data, target, base, CROP, COUNT, 12 / 60, sample, options, sources, modules)
                    report['developerBackends'][target] = run_demo(browser, data, target, backend)
                check(not report['network'] and not report['pageErrors'], 'editor page/network error')
                report['checks'].append('sample, extended Spine bake, exact developer sources/assets, offline demo startup and teardown')
                # --- In-page numerical witnesses over the real rock-fracture modules ---
                page.locator('#defaults').click()
                page.wait_for_function("!document.getElementById('backend').disabled", timeout=180000)
                check(page.locator('#status').get_attribute('data-error') == 'false', page.locator('#status').inner_text())
                witness_base = read()
                page.add_script_tag(path=str(ROOT / 'scripts/rock_fracture_witnesses.cjs'))
                witnesses = page.evaluate(WITNESS_H, witness_base)
                check(witnesses and len([w for w in witnesses if w['id'].startswith('parameter.')]) == len(bp['parameters']), 'parameter witness count')
                check(all(w['status'] == 'PASS' for w in witnesses), 'witnesses failed: ' + str([w['id'] for w in witnesses if w['status'] != 'PASS']))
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
                fx['fixture'] = {'seed': witness_base['settings']['seed'], 'settings': witness_base['settings'],
                                 'width': 512, 'height': 512, 'fps': 60,
                                 'asset': 'procedural rock-fracture chunks (Spine sample exercised only in the developer handoff)',
                                 'frameTimesSeconds': [0, 0.05, 0.1]}
                def evidence(name):
                    data = (output / name).read_bytes()
                    check(name.lower().endswith('.png'), 'evidence must be a PNG')
                    return {'path': name, 'sha256': hashlib.sha256(data).hexdigest()}
                checks = []
                fracture_m, separate_m, fall_m = image_metrics(fracture), image_metrics(separate), image_metrics(fall)
                phase_data = {
                    'fracture': {'file': 'fracture.png',
                                 'actual': {'visiblePixels': fracture_m['visiblePixels'], 'maxAlpha': fracture_m['maxAlpha'],
                                            'changedPixels': changed_pixels(fracture, fall)},
                                 'ok': fracture.getchannel('A').getbbox() is not None,
                                 'expected': 'Blueprint phase fracture (0): piece outlines split from the source shape at the impact point'},
                    'separate': {'file': 'separate.png',
                                 'actual': {'visiblePixels': separate_m['visiblePixels'], 'maxAlpha': separate_m['maxAlpha'],
                                            'changedPixels': changed_pixels(separate, fracture)},
                                 'ok': separate.getchannel('A').getbbox() is not None and changed_pixels(separate, fracture) > 0,
                                 'expected': 'Blueprint phase separate (0.3): chunks separate along the expansion curve with spin and throw'},
                    'fall': {'file': 'fall.png',
                             'actual': {'visiblePixels': fall_m['visiblePixels'], 'maxAlpha': fall_m['maxAlpha'],
                                        'changedPixels': changed_pixels(fall, separate)},
                             'ok': fall.getchannel('A').getbbox() is None,
                             'expected': 'Blueprint phase fall (1): pieces fall under gravity and fade to a fully transparent terminal frame'}}
                for phase in bp['phases']:
                    item = phase_data[phase['id']]
                    checks.append({'id': 'phase.' + phase['id'], 'kind': 'visual', 'expected': item['expected'],
                                   'actual': item['actual'], 'tolerance': {},
                                   'status': 'PASS' if item['ok'] else 'FAIL', 'evidence': [evidence(item['file'])]})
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
                               'actual': report['developerBackends'], 'tolerance': {}, 'status': 'PASS', 'evidence': []})
                wmap = {w['id']: w for w in witnesses}
                layers_ok = all(wmap['layer.' + k]['status'] == 'PASS' for k in LAYERS)
                checks.append({'id': 'layers.independent', 'kind': 'numeric',
                               'expected': 'Each layer switch is independently visible and "none" is empty',
                               'actual': {'layers': [*LAYERS, 'none'],
                                          'witnesses': {k: wmap['layer.' + k]['status'] for k in LAYERS}},
                               'tolerance': {}, 'status': 'PASS' if layers_ok else 'FAIL', 'evidence': []})
                fx['checks'] = checks
                fx['status'] = 'PASS' if all(c['status'] == 'PASS' for c in checks) else ('NOT RUN' if any(c['status'] == 'NOT RUN' for c in checks) else 'FAIL')
                fx['sourceCommit'] = source_commit()
                report['status'] = fx['status']
                report['limitations'] = ['Developer ESM is exercised by the separate Vite release gate; screenshots require visual review.']
                check(not report['pageErrors'] and not report['network'], 'final page/network error')
            finally:
                browser.close()
    except Exception as e:
        report['error'] = str(e)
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
    raise SystemExit(0 if result['status'] == 'PASS' else 2 if result['status'] == 'NOT RUN' else 1)
