#!/usr/bin/env python3
"""ELEC-01 Lightning Strike candidate browser acceptance; not a release certificate.

Emits candidate-browser.json (compact summary) and candidate-report.json
(FX-CORE-07 effect evidence report: Blueprint phases, the 12 parameter
witnesses, layer isolation, terminal state, backend honesty, export metrics and
developer handoff checks). Every claim comes from a real browser measurement.
"""
import argparse
import base64
import hashlib
import io
import json
import os
import re
from pathlib import Path
import subprocess
import zipfile
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
EFFECT = 'fx.ice.lightning-strike'
BLUEPRINT = 'references/fx/ice/lightning-strike.md'
MODULES = ('curve-core.js', 'spacing-core.js', 'path-core.js', 'color-core.js',
           'shockwave-spine.js', 'strike-core.js', 'strike-anchors.js',
           'strike-runtime.js', 'strike-authoring.js', 'strike-session.js',
           'shield-export.js', 'strike-export.js', 'strike-bake.js')
VENDORS = ('pixi-8.22.0.min.js', 'spine-pixi-v8-4.2.120.min.js')
BACKENDS = ('webgl1', 'webgl2', 'webgpu')
CROP = {'x': 128, 'y': 128, 'width': 256, 'height': 256}
FULL = {'x': 0, 'y': 0, 'width': 512, 'height': 512}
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
    """The lightning-strike blueprint JSON block: effectId, version, parameters, phases."""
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


def sequence(data, backend, crop, count, settings, asset=None, require_motion=False,
             terminal_empty=True):
    """Validate a PNG sequence ZIP produced by the real editor bake."""
    with archive(data) as z:
        names = [f'frames/frame_{i:05}.png' for i in range(count)]
        check(set(z.namelist()) == set(names + ['sequence.json', 'README.txt']), 'sequence entries')
        m = json.loads(z.read('sequence.json'))
        check((m['schemaVersion'], m['effectId'], m['backend']) == (1, EFFECT, backend), 'sequence identity')
        check((m['crop'], m['width'], m['height']) == (crop, crop['width'], crop['height']), 'sequence crop')
        check((m['count'], m['authoredFrames'], m['fps'], m['alpha']) == (count, 40, 60, 'straight-rgba8'), 'sequence timing')
        check((m['mode'], m['frameFormula']) == ('oneShot', 'frameIndex/60'), 'sequence mode')
        check(m['settings'] == settings, 'sequence settings')
        check(m['contactFrames'] == [{'id': 'end', 'frame': 2}], 'sequence contact frames')
        check(m['asset'] == asset, 'sequence asset metadata')
        check(m['frames'] == [{'file': n, 'frame': i, 'timeSeconds': i / 60, 'sampleSeconds': i / 60}
                              for i, n in enumerate(names)], 'frame times')
        frames = []
        visible_hashes = set()
        for i, n in enumerate(names):
            with Image.open(io.BytesIO(z.read(n))) as im:
                check(im.format == 'PNG' and im.mode == 'RGBA' and im.size == (crop['width'], crop['height']),
                      'PNG format/dimensions')
                pixels = im.tobytes()
                check(all(a or pixels[j:j + 3] == b'\0\0\0'
                          for j, a in zip(range(0, len(pixels), 4), pixels[3::4])), 'RGB at zero alpha')
                visible = im.getchannel('A').getbbox() is not None
                frames.append((hashlib.sha256(z.read(n)).hexdigest(), visible))
                if require_motion and i < 39 and visible:
                    visible_hashes.add(hashlib.sha256(pixels).digest())
        if require_motion:
            check(len(visible_hashes) >= 2, 'expected at least two distinct visible decoded frames before terminal')
        if terminal_empty:
            check(not any(v for _, v in frames[39:]), 'frames after the one-shot terminal must be empty')
        return m, frames


def developer(data, target, settings, crop, count, preview_seconds, sources, vendors, licenses):
    """The developer ZIP carries the exact pinned modules, preset and Vite project."""
    with archive(data) as z:
        m = json.loads(z.read('public/preset.json'))
        check((m['schemaVersion'], m['effectId'], m['rendererPreference']) == (1, EFFECT, target), 'developer identity')
        check((m['settings'], m['crop'], m['frameCount'], m['authoredFrames']) == (settings, crop, count, 40), 'developer handoff')
        check(m['previewSeconds'] == preview_seconds, 'developer preview time')
        check(m['contactFrames'] == [{'id': 'end', 'frame': 2}], 'developer contact frames')
        check(m['asset'] is None, 'developer asset must be null without a Spine source')
        check(m['compatibility'] == {'pixi': '8.22.0', 'spine': '4.2.120'}, 'runtime pins')
        package = json.loads(z.read('package.json'))
        check(package['devDependencies'] == {'vite': '7.1.12'} and package['type'] == 'module', 'Vite pin')
        check(package['scripts']['build'] == 'vite build', 'Vite build script')
        for n in MODULES:
            check(sources.get(n) and z.read('public/' + n) == sources[n].encode(), 'source parity: ' + n)
        for n in VENDORS:
            check(vendors.get(n) and z.read('public/vendor/' + n) == vendors[n].encode(), 'vendor parity: ' + n)
        check(z.read('public/LICENSES.txt') == licenses.encode(), 'license parity')
        for n in ('public/index.html', 'public/example.js', 'public/lightning-strike-demo.js',
                  'bootstrap.html', 'vite.config.js', 'README.md'):
            check(bool(z.read(n)), 'missing/empty ' + n)
        check('bootstrap.html' in z.read('vite.config.js').decode(), 'Vite entry')
        return m


def demo_response(z, url):
    """Serve only public archive entries from the fake origin; never touch the filesystem or network."""
    from urllib.parse import urlsplit, unquote
    from mimetypes import guess_type
    p = urlsplit(url)
    if p.scheme != 'https' or p.netloc != 'lightning-strike.test':
        return None
    path = unquote(p.path).lstrip('/') or 'index.html'
    if any(part in ('', '.', '..') for part in path.split('/')) or '\\' in path:
        return None
    if path == 'favicon.ico':
        return 'image/x-icon', b''
    name = 'public/' + path
    if name not in z.namelist():
        return None
    mime = 'text/javascript' if path.endswith('.js') else guess_type(path)[0] or 'application/octet-stream'
    return mime, z.read(name)


def run_developer(browser, data, target, tested_backend, output):
    """Execute the original local HTML and ESM from the ZIP with every request intercepted."""
    errors, blocked = [], []
    with archive(data) as z:
        page = browser.new_page(viewport={'width': 800, 'height': 800}, service_workers='block')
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
            page.goto('https://lightning-strike.test/index.html')
            page.wait_for_function("document.getElementById('backend').textContent!=='Loading'")
            actual = page.locator('#backend').inner_text()
            check(actual in ('webgl1', 'webgl2', 'webgpu'), 'Developer demo failed: ' + actual)
            check(target != 'webgl' or actual.startswith('webgl'), 'WebGL demo selected wrong backend')
            check(target != 'webgpu' or tested_backend != 'webgpu' or actual == 'webgpu',
                  'WebGPU demo unexpectedly fell back')
            check(page.locator('#preview canvas').count() == 1, 'missing developer canvas')
            page.locator('#reset').click()
            page.locator('#play').click()
            page.wait_for_timeout(120)
            page.locator('#pause').click()
            page.locator('#preview').screenshot(path=output / ('developer-' + target + '-preview.png'))
            page.locator('#destroy').click()
            check(page.locator('#destroy').is_disabled(), 'developer teardown control')
            check(not errors and not blocked, 'developer page/network error: ' + str(errors + blocked))
            return actual
        finally:
            page.close()


def frame_metrics(im):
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


WITNESS_H = """(s) => {
  const H = {
    defaults: () => FxLightningStrike.defaults(),
    compile: c => FxLightningStrike.compile(c),
    budgets: () => FxLightningStrike.BUDGETS,
    layers: () => FxLightningStrike.LAYERS.slice()
  };
  return FxLightningStrikeWitnesses.audit(H, s);
}"""


def not_run_report(bp, settings, backend, reason):
    """A structurally complete FX-CORE-07 report that claims no measurement."""
    env = {'browser': None, 'device': None, 'requestedBackend': None, 'actualBackend': None,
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
            'fixture': {'seed': settings['seed'], 'settings': settings, 'width': 512, 'height': 512,
                        'fps': 60, 'asset': 'procedural (no Spine asset loaded)',
                        'frameTimesSeconds': [0, 0.325, 0.65]},
            'checks': checks,
            'warnings': ['Requested backend unavailable: no browser rendering was certified.',
                         'Visual review is an automated pixel-metric audit, not a human visual pass.']}


def decode_sequence(data, crop, count):
    """Decode the real PNG frames of an already validated sequence archive."""
    with archive(data) as z:
        frames = []
        for i in range(count):
            with Image.open(io.BytesIO(z.read(f'frames/frame_{i:05}.png'))) as im:
                check(im.mode == 'RGBA' and im.size == (crop['width'], crop['height']), 'PNG format/dimensions')
                frames.append(im.copy())
        return frames


def run(html, backend, output):
    from playwright.sync_api import sync_playwright
    bp = blueprint()
    check(html.is_file(), 'build the standalone HTML first')
    output.mkdir(parents=True, exist_ok=True)
    check(not any(output.iterdir()), 'evidence directory must be empty')
    report = {'status': 'FAIL', 'requestedBackend': backend, 'actualBackend': None, 'checks': [],
              'witnesses': [], 'network': [], 'pageErrors': [],
              'remaining': ['visual review', 'physical-device performance']}
    fx = {'schemaVersion': 1, 'effectId': EFFECT, 'effectVersion': bp['effectVersion'], 'sourceCommit': None,
          'status': 'FAIL', 'environment': {}, 'fixture': {}, 'checks': [],
          'warnings': ['Candidate evidence only; no release certification in this file.',
                       'Visual review is an automated pixel-metric audit, not a human visual pass.',
                       'Physical-device performance is not measured by this report.',
                       'The blueprint phase times are normalized fractions of the 39-frame authored timeline.']}
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=os.environ.get('LIGHTNING_HEADED') != '1',
                                       executable_path=chrome_path(),
                                       args=json.loads(os.environ.get('LIGHTNING_BROWSER_ARGS', '[]')))
            try:
                report['browser'] = browser.version
                page = browser.new_page(offline=True, accept_downloads=True, viewport={'width': 1440, 'height': 1000})
                page.on('pageerror', lambda e: report['pageErrors'].append(str(e)))
                page.on('request', lambda r: report['network'].append(r.url) if r.url.startswith(('http:', 'https:')) else None)
                page.goto(html.resolve().as_uri())
                page.wait_for_function("!document.getElementById('backend').disabled")
                if page.locator('#backend').input_value() != backend:
                    page.locator('#backend').select_option(backend)
                page.wait_for_function("!document.getElementById('backend').disabled")
                if page.locator('#actual').inner_text().split(' ')[0] != backend:
                    check(not report['pageErrors'] and not report['network'], 'startup page/network error')
                    reason = page.locator('#status').inner_text()
                    check(not probe(page, backend), 'Backend exists but editor initialization failed: ' + reason)
                    report.update(status='NOT RUN', error='Requested backend unavailable: ' + reason)
                    try:
                        settings = json.loads(page.locator('#preset').input_value() or 'null') or page.evaluate('FxLightningStrike.defaults()')
                    except Exception:
                        settings = page.evaluate('FxLightningStrike.defaults()')
                    fx = not_run_report(bp, settings, backend, 'Requested backend unavailable: ' + reason)
                    return report
                check(page.locator('#status').get_attribute('data-error') == 'false', 'preview not ready')
                report['actualBackend'] = backend
                check(page.evaluate('PIXI.VERSION') == '8.22.0', 'actual Pixi pin')
                page.locator('details').evaluate_all('(els)=>els.forEach(e=>e.open=true)')
                def read():
                    return json.loads(page.locator('#preset').input_value())
                def apply(cfg):
                    page.locator('#preset').fill(json.dumps(cfg))
                    page.locator('#apply').click()
                    check(page.locator('#status').get_attribute('data-error') == 'false', 'preset restore')
                    check(read() == cfg, 'preset roundtrip')
                def fields(crop, count):
                    for k, v in {**crop, 'frames': count}.items():
                        page.locator('#export-' + k).fill(str(v))
                def download(button, name):
                    with page.expect_download(timeout=300000) as event:
                        page.locator('#' + button).click()
                    dest = output / name
                    event.value.save_as(dest)
                    page.wait_for_function("!document.getElementById('exportFields').disabled")
                    check(page.locator('#status').get_attribute('data-error') == 'false', 'export failed')
                    return dest.read_bytes()
                base = read()
                fields(CROP, 42)
                m, frames = sequence(download('exportPng', 'default.zip'), backend, CROP, 42, base, require_motion=True)
                check(frames[12][1], 'flash frame invisible')
                page.locator('#zoom').evaluate("e=>{e.value='200';e.dispatchEvent(new Event('input'));}")
                page.locator('#frame').evaluate("e=>{e.value='20';e.dispatchEvent(new Event('input'));}")
                check(page.locator('#frame').input_value() == '20', 'preview seek failed')
                n, again = sequence(download('exportPng', 'zoomed.zip'), backend, CROP, 42, base, require_motion=True)
                check(m == n and frames == again, 'camera/guide/preview time changed PNG bytes')
                for kind in ('bolt', 'branches', 'impact', 'none'):
                    cfg = json.loads(json.dumps(base))
                    for k in ('bolt', 'branches', 'impact'):
                        cfg['target']['layers'][k]['enabled'] = k == kind
                    apply(cfg)
                    _, layer = sequence(download('exportPng', 'only-' + kind + '.zip'), backend, CROP, 42, cfg)
                    check(any(v for _, v in layer[:39]) == (kind != 'none'), 'independent layer: ' + kind)
                apply(base)
                report['checks'].append('actual backend, 42 frames, distinct visible decoded frames, flash/terminal, independent layers, camera/preview time byte parity')
                page.locator('#frame').evaluate("e=>{e.value='12';e.dispatchEvent(new Event('input'));}")
                sources = page.evaluate("()=>Object.fromEntries(FxStrikeDeveloper.FILES.map(n=>[n,document.getElementById(n)?.textContent||'']))")
                vendors = page.evaluate("()=>Object.fromEntries(FxStrikeDeveloper.VENDORS.map(n=>[n,document.getElementById(n)?.textContent||'']))")
                licenses = page.evaluate("()=>document.getElementById('runtimeLicenses')?.textContent||''")
                report['developerBackends'] = {}
                for target, button in (('webgl', 'exportWebgl'), ('webgpu', 'exportWebgpu')):
                    data = download(button, 'developer-' + target + '.zip')
                    developer(data, target, base, CROP, 42, 12 / 60, sources, vendors, licenses)
                    report['developerBackends'][target] = run_developer(browser, data, target, backend, output)
                def capture(name, cfg, t, region=FULL):
                    raw = bytes(page.evaluate('''async ({cfg,t,region,backend})=>{
                      const s=await FxStrikeBake.sceneFactory()({settings:cfg,backend,crop:region});
                      try{return Array.from(await FxShieldExport.encodePng(await s.readFrame(t)));}finally{s.destroy();}
                    }''', {'cfg': cfg, 't': t, 'region': region, 'backend': backend}))
                    (output / (name + '.png')).write_bytes(raw)
                    with Image.open(io.BytesIO(raw)) as im:
                        check(im.mode == 'RGBA' and im.size == (region['width'], region['height']), 'capture format')
                        return im.copy()
                def visible(im):
                    return im.getchannel('A').getbbox() is not None
                flash_t = bp['phases'][1]['at'] * 39 / 60
                leader = capture('leader', base, 2 / 60)
                flash = capture('flash', base, flash_t)
                decay = capture('decay', base, 39 / 60)
                check(visible(leader), 'leader invisible')
                check(visible(flash) and changed_pixels(flash, leader) > 0, 'flash invisible or unchanged')
                check(not visible(decay), 'decay not transparent')
                check(capture('flash-repeat', base, flash_t).tobytes() == flash.tobytes(), 'nondeterministic bake')
                report['checks'].append('blueprint-phases-leader-flash-decay')
                fields(FULL, 40)
                raw = download('exportPng', 'full-512.zip')
                sequence(raw, backend, FULL, 40, base, require_motion=True)
                full_frames = decode_sequence(raw, FULL, 40)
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
                page.locator('#sample').click()
                page.wait_for_function("!document.getElementById('assets').disabled && document.getElementById('assetName').textContent!=='No Spine asset'")
                check(page.locator('#status').get_attribute('data-error') == 'false', 'sample load failed')
                sample = page.evaluate("JSON.parse(document.getElementById('sampleData').textContent)")
                animations = page.locator('#animation option').evaluate_all('(els)=>els.map(e=>e.value).filter(Boolean)')
                check(bool(animations), 'sample animation missing')
                page.locator('#animation').select_option(animations[0])
                page.locator('#speed').fill('1.5')
                page.locator('#speed').dispatch_event('change')
                page.locator('#frame').evaluate("e=>{e.value='12';e.dispatchEvent(new Event('input'));}")
                options = {'animation': animations[0], 'skin': page.locator('#skin').input_value(),
                           'speed': 1.5, 'visible': True}
                fields(FULL, 42)
                m, asset_frames = sequence(download('exportPng', 'sample.zip'), backend, FULL, 42, base,
                                           asset={'name': sample['skeletonName'],
                                                  'version': sample['skeleton']['skeleton']['spine'],
                                                  'options': options},
                                           terminal_empty=False)
                check(any(v for _, v in asset_frames[39:]), 'Spine must remain visible after FX terminal')
                report['checks'].append('sample, extended Spine bake, exact developer sources/assets, offline demo startup and teardown')
                page.locator('#defaults').click()
                page.wait_for_function("!document.getElementById('backend').disabled")
                check(page.locator('#status').get_attribute('data-error') == 'false', page.locator('#status').inner_text())
                witness_base = read()
                page.add_script_tag(path=str(ROOT / 'scripts/lightning_strike_witnesses.cjs'))
                witnesses = page.evaluate(WITNESS_H, witness_base)
                check(witnesses and len([w for w in witnesses if w['id'].startswith('parameter.')]) == len(bp['parameters']),
                      'parameter witness count')
                report['witnesses'] = witnesses
                platform = page.evaluate("(navigator.userAgentData&&navigator.userAgentData.platform)||navigator.platform")
                env = {'browser': browser.version, 'device': platform, 'platform': platform,
                       'requestedBackend': 'webgpu' if backend == 'webgpu' else 'webgl',
                       'actualBackend': backend, 'glVersion': gl_version(page, backend),
                       'gpu': gpu_info(page, backend), 'offline': True,
                       'networkRequests': len(report['network'])}
                check(isinstance(env['glVersion'], str) or backend == 'webgpu', 'missing GL version')
                check(env['gpu'] not in (None, '', 'unavailable'), 'missing GPU identity')
                fx['environment'] = env
                fx['fixture'] = {'seed': witness_base['seed'], 'settings': witness_base, 'width': 512,
                                 'height': 512, 'fps': 60,
                                 'asset': 'procedural (no Spine asset loaded)',
                                 'frameTimesSeconds': [0, 0.325, 0.65]}
                def evidence(name):
                    data = (output / name).read_bytes()
                    check(name.lower().endswith('.png'), 'evidence must be a PNG')
                    return {'path': name, 'sha256': hashlib.sha256(data).hexdigest()}
                checks = []
                leader_m, flash_m, decay_m = frame_metrics(leader), frame_metrics(flash), frame_metrics(decay)
                phase_data = {
                    'leader': {'file': 'leader.png',
                               'actual': {'visiblePixels': leader_m['visiblePixels'],
                                          'maxAlpha': leader_m['maxAlpha'],
                                          'changedPixels': changed_pixels(leader, decay)},
                               'ok': visible(leader),
                               'expected': 'Blueprint phase leader (0): thin jagged path connects the anchors at contact'},
                    'flash': {'file': 'flash.png',
                              'actual': {'visiblePixels': flash_m['visiblePixels'],
                                         'maxAlpha': flash_m['maxAlpha'],
                                         'changedPixels': changed_pixels(flash, leader)},
                              'ok': visible(flash) and changed_pixels(flash, leader) > 0,
                              'expected': 'Blueprint phase flash (0.25): intense flicker with impact glow'},
                    'decay': {'file': 'decay.png',
                              'actual': {'visiblePixels': decay_m['visiblePixels'],
                                         'maxAlpha': decay_m['maxAlpha'],
                                         'changedPixels': changed_pixels(decay, flash)},
                              'ok': not visible(decay),
                              'expected': 'Blueprint phase decay (1): branching decay to a fully transparent terminal frame'}}
                for phase in bp['phases']:
                    item = phase_data[phase['id']]
                    checks.append({'id': 'phase.' + phase['id'], 'kind': 'visual',
                                   'expected': item['expected'], 'actual': item['actual'],
                                   'tolerance': {}, 'status': 'PASS' if item['ok'] else 'FAIL',
                                   'evidence': [evidence(item['file'])]})
                checks.extend({'id': w['id'], 'kind': w['kind'], 'expected': w['expected'],
                               'actual': w['actual'], 'tolerance': w['tolerance'],
                               'status': w['status'], 'evidence': []} for w in witnesses)
                checks.append({'id': 'backend.actual', 'kind': 'backend', 'expected': backend,
                               'actual': env['actualBackend'], 'tolerance': {}, 'status': 'PASS',
                               'evidence': []})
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
                               'tolerance': {}, 'status': 'PASS',
                               'evidence': [evidence('export-frame-10.png')]})
                checks.append({'id': 'developer.offline', 'kind': 'export',
                               'expected': 'Both developer ZIPs carry the exact modules, pins, preset and asset identities and execute offline from their own bytes',
                               'actual': report['developerBackends'], 'tolerance': {}, 'status': 'PASS',
                               'evidence': []})
                wmap = {w['id']: w for w in witnesses}
                layers_ok = all(wmap['layer.' + k]['status'] == 'PASS' for k in ('bolt', 'branches', 'impact'))
                checks.append({'id': 'layers.independent', 'kind': 'numeric',
                               'expected': 'Each layer switch is independently visible and "none" is empty',
                               'actual': {'layers': ['bolt', 'branches', 'impact', 'none'],
                                          'witnesses': {k: wmap['layer.' + k]['status'] for k in ('bolt', 'branches', 'impact')}},
                               'tolerance': {}, 'status': 'PASS' if layers_ok else 'FAIL', 'evidence': []})
                fx['checks'] = checks
                fx['status'] = 'PASS' if all(c['status'] == 'PASS' for c in checks) else ('NOT RUN' if any(c['status'] == 'NOT RUN' for c in checks) else 'FAIL')
                fx['sourceCommit'] = source_commit()
                report['status'] = fx['status']
                report['limitations'] = ['Developer ESM is executed from intercepted local archive bytes; the Vite build is a separate release gate; screenshots require visual review.']
                check(not report['pageErrors'] and not report['network'], 'final page/network error')
            finally:
                browser.close()
    except Exception as exc:
        report['error'] = str(exc)
    finally:
        (output / 'candidate-browser.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
        if fx['checks']:
            (output / 'candidate-report.json').write_text(json.dumps(fx, indent=2, allow_nan=False), encoding='utf-8')
    return report


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--html', type=Path, required=True)
    ap.add_argument('--backend', choices=list(BACKENDS), required=True)
    ap.add_argument('--output', type=Path, required=True)
    args = ap.parse_args()
    result = run(args.html, args.backend, args.output)
    print(json.dumps({k: result[k] for k in ('status', 'actualBackend', 'error') if k in result} |
                     {'checks': len(result['checks']), 'witnesses': len(result['witnesses'])}))
    raise SystemExit(0 if result['status'] == 'PASS' else 2 if result['status'] in ('NOT_RUN', 'NOT RUN') else 1)
