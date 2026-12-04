#!/usr/bin/env python3
"""ICE-03 G05 candidate browser acceptance; not a release certificate.

Emits candidate-browser.json (compact summary) and candidate-report.json
(FX-CORE-07 effect evidence report: phases, parameter witnesses, backend
honesty, export and developer checks). Adapted from the Ground Impact
FX-CORE-07 template to this editor's actual DOM ids and this effect's
60-frame seamless loop (phase repeat is a loop seam, not terminal fade).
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

EFFECT = 'fx.ice.frost-aura'
LAYERS = ('halo', 'flecks', 'vapor')
FILES = ('curve-core.js', 'spacing-core.js', 'path-core.js', 'color-core.js',
         'shockwave-spine.js', 'frost-core.js', 'frost-anchors.js', 'frost-pose.js',
         'frost-runtime.js', 'frost-authoring.js', 'shield-export.js',
         'frost-export.js', 'frost-bake.js')
VENDORS = ('pixi-8.22.0.min.js', 'spine-pixi-v8-4.2.120.min.js')
CROP = {'x': 128, 'y': 128, 'width': 256, 'height': 256}
FULL = {'x': 0, 'y': 0, 'width': 512, 'height': 512}
ROOT = Path(__file__).resolve().parents[1]
BLUEPRINT = 'references/fx/ice/frost-aura.md'


def check(ok, message):
    if not ok:
        raise ValueError(message)


MODULE_DIRS = ('assets/frost-aura/src', 'assets/template/src', 'assets/shockwave/src', 'assets/magic-shield/src')


def module_path(name):
    for base in MODULE_DIRS:
        candidate = ROOT / base / name
        if candidate.is_file():
            return candidate
    raise ValueError('unknown module ' + name)


def blueprint():
    """The frost-aura blueprint JSON block: effectId, version, parameters, phases."""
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


def sequence(data, backend, settings, crop, count, *, asset=None, require_motion=False):
    """Validate a Frost Aura PNG sequence; loop frame `count-1` beyond 60 must
    reproduce frame 0 exactly (seam), and every frame is straight RGBA8."""
    with archive(data) as z:
        names = [f'frames/frame_{i:05}.png' for i in range(count)]
        check(set(z.namelist()) == set(names + ['sequence.json', 'README.txt']), 'sequence entries')
        m = json.loads(z.read('sequence.json'))
        check((m['schemaVersion'], m['effectId'], m['backend'], m['crop'], m['count'], m['fps'], m['alpha']) == (1, EFFECT, backend, crop, count, 60, 'straight-rgba8'), 'sequence manifest')
        check(m['settings'] == settings, 'sequence settings')
        check((m['width'], m['height'], m['authoredFrames'], m['mode'], m['frameFormula']) == (crop['width'], crop['height'], 60, 'loop', 'frameIndex/60'), 'sequence timing/dimensions')
        check(m['asset'] == asset, 'sequence asset metadata')
        check(m['frames'] == [{'file': n, 'frame': i, 'timeSeconds': i / 60, 'sampleSeconds': (i % 60) / 60} for i, n in enumerate(names)], 'frame times')
        frames = []
        visible_pixel_hashes = set()
        seam = None
        for i, n in enumerate(names):
            raw = z.read(n)
            with Image.open(io.BytesIO(raw)) as im:
                check(im.format == 'PNG' and im.mode == 'RGBA' and im.size == (crop['width'], crop['height']), 'PNG format/dimensions')
                pixels = im.tobytes()
                check(all(pixels[j + 3] or pixels[j:j + 3] == b'\0\0\0' for j in range(0, len(pixels), 4)), 'RGB at zero alpha')
                visible = im.getchannel('A').getbbox() is not None
                frames.append((hashlib.sha256(raw).hexdigest(), visible))
                if require_motion and i < 60 and visible:
                    visible_pixel_hashes.add(hashlib.sha256(pixels).digest())
                if i == 0:
                    seam = pixels
                elif i == 60:
                    check(pixels == seam, 'loop seam frame 60 differs from frame 0')
        if require_motion:
            check(len(visible_pixel_hashes) >= 2, 'expected at least two distinct visible decoded frames')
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


def developer(data, target, settings, crop, count, seconds, sources, vendors, licenses):
    with archive(data) as z:
        m = json.loads(z.read('public/preset.json'))
        check((m['schemaVersion'], m['effectId'], m['rendererPreference'], m['settings'], m['crop'], m['frameCount'], m['previewSeconds'], m['authoredFrames']) == (1, EFFECT, target, settings, crop, count, seconds, 60), 'developer manifest')
        check(m['compatibility'] == {'pixi': '8.22.0', 'spine': '4.2.120'}, 'runtime pins')
        check(m['asset'] is None, 'developer preset unexpectedly claims a Spine asset')
        check(json.loads(z.read('package.json'))['devDependencies'] == {'vite': '7.1.12'}, 'vite pin')
        for n in FILES:
            check(z.read('public/' + n) == sources[n].encode(), 'source parity: ' + n)
        for n in VENDORS:
            check(z.read('public/vendor/' + n) == vendors[n].encode(), 'vendor parity: ' + n)
        check(z.read('public/LICENSES.txt') == licenses.encode(), 'license parity')
        for n in ('public/index.html', 'public/example.js', 'public/frost-aura-demo.js',
                  'vite.config.js', 'bootstrap.html', 'README.md'):
            check(bool(z.read(n)), 'missing/empty ' + n)
        return m


def probe(page, backend):
    return page.evaluate('''async b=>{if(b==='webgpu'){try{return !!(navigator.gpu && await navigator.gpu.requestAdapter());}catch{return false;}}return !!document.createElement('canvas').getContext(b==='webgl2'?'webgl2':'webgl');}''', backend)


def demo_response(z, url):
    p = urlsplit(url)
    if p.scheme != 'https' or p.netloc != 'frost-aura.test':
        return None
    path = unquote(p.path).lstrip('/') or 'index.html'
    if '\\' in path or any(k in ('', '.', '..') for k in path.split('/')):
        return None
    name = 'public/' + path
    if name not in z.namelist():
        return None
    ext = path.rsplit('.', 1)[-1].lower()
    mime = {'js': 'text/javascript', 'html': 'text/html', 'json': 'application/json',
            'txt': 'text/plain', 'png': 'image/png', 'webp': 'image/webp',
            'jpg': 'image/jpeg', 'jpeg': 'image/jpeg', 'atlas': 'text/plain',
            'skel': 'application/octet-stream'}.get(ext, 'application/octet-stream')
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
            page.goto('https://frost-aura.test/index.html')
            page.wait_for_function("document.getElementById('backend').textContent!=='Loading'", timeout=60000)
            actual = page.locator('#backend').inner_text().split(' ')[0]
            check(actual in ('webgl1', 'webgl2', 'webgpu'), 'developer startup failed')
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
    defaults: () => FxFrostAura.defaults(),
    compile: (cfg) => FxFrostAura.compile(cfg),
    layers: () => FxFrostAura.LAYERS.slice(),
    budgets: () => FxFrostAura.BUDGETS
  };
  return FxFrostAuraWitnesses.audit(H, s);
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
                        'asset': 'procedural (no Spine asset loaded)', 'frameTimesSeconds': [0, 0.5, 1]},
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
              'remaining': ['visual review', 'architecture', 'physical-device performance']}
    fx = {'schemaVersion': 1, 'effectId': EFFECT, 'effectVersion': bp['effectVersion'], 'sourceCommit': None,
          'status': 'FAIL', 'environment': {}, 'fixture': {}, 'checks': [],
          'warnings': ['Candidate evidence only; no release certification in this file.',
                      'Visual review is an automated pixel-metric audit, not a human visual pass.',
                      'Physical-device performance is not measured by this report.',
                      'The Blueprint phase times are normalized fractions of the 60-frame loop.']}
    try:
        with sync_playwright() as p:
            args = json.loads(os.environ.get('FROST_BROWSER_ARGS', '["--enable-unsafe-webgpu"]' if backend == 'webgpu' else '[]'))
            browser = p.chromium.launch(headless=os.environ.get('FROST_HEADED') != '1',
                                       executable_path=os.environ.get('BROWSER_EXECUTABLE'), args=args)
            try:
                report['browser'] = browser.version
                page = browser.new_page(offline=True, accept_downloads=True,
                                        viewport={'width': 1440, 'height': 1000}, service_workers='block')
                page.on('pageerror', lambda e: report['pageErrors'].append(str(e)))
                page.on('request', lambda r: report['network'].append(r.url) if r.url.startswith(('http:', 'https:')) else None)
                page.goto(html.resolve().as_uri())

                def ready():
                    page.wait_for_function("document.getElementById('status').textContent==='Offline preview ready' && !document.getElementById('backend').disabled", timeout=180000)
                    check(page.locator('#status').get_attribute('data-error') == 'false', 'preview not ready: ' + page.locator('#status').inner_text())

                ready()
                if page.locator('#actual').inner_text().split(' ')[0] != backend:
                    page.locator('#backend').select_option(backend)
                    page.wait_for_function("""(b)=>{const a=document.getElementById('actual').textContent;
                      return !document.getElementById('backend').disabled &&
                        document.getElementById('status').textContent==='Offline preview ready' &&
                        (a.split(' ')[0]===b || a.includes('fallback from '+b));}""", arg=backend, timeout=180000)
                if page.locator('#actual').inner_text().split(' ')[0] != backend:
                    check(not probe(page, backend), 'backend available but editor failed: ' + page.locator('#status').inner_text())
                    report.update(status='NOT RUN', error='Requested backend unavailable')
                    try:
                        settings = json.loads(page.locator('#preset').input_value() or 'null')
                    except Exception:
                        settings = None
                    if not settings or 'emitters' not in settings:
                        settings = page.evaluate("()=>FxFrostAura.defaults()")
                    fx = not_run_report(bp, settings, backend, 'Requested backend unavailable: ' + page.locator('#actual').inner_text())
                    return report
                ready()
                report['actualBackend'] = backend
                check(page.evaluate('PIXI.VERSION') == '8.22.0', 'Pixi runtime pin')
                page.locator('details').evaluate_all('(els)=>els.forEach(e=>e.open=true)')

                def read():
                    return json.loads(page.locator('#preset').input_value())

                def apply(cfg):
                    page.locator('#preset').fill(json.dumps(cfg))
                    page.locator('#apply').click()
                    check(read() == cfg and page.locator('#status').get_attribute('data-error') == 'false', 'preset restore')

                def download(button, name):
                    with page.expect_download(timeout=300000) as event:
                        page.locator('#' + button).click()
                    event.value.save_as(output / name)
                    page.wait_for_function("!document.getElementById('backend').disabled", timeout=180000)
                    check(page.locator('#status').get_attribute('data-error') == 'false', 'export failed: ' + page.locator('#status').inner_text())
                    return (output / name).read_bytes()

                def export_fields(width, height, x, y, frames):
                    for k, v in [('export-width', width), ('export-height', height), ('export-x', x),
                                 ('export-y', y), ('export-frames', frames)]:
                        page.locator('#' + k).fill(str(v))

                base = read()
                export_fields(256, 256, 128, 128, 61)
                _, frames = sequence(download('exportPng', 'default.zip'), backend, base, CROP, 61, require_motion=True)
                # Camera and preview time must not change exported PNG bytes.
                page.locator('#zoom').evaluate("e=>{e.value=200;e.dispatchEvent(new Event('input',{bubbles:true}));}")
                page.locator('#frame').evaluate("e=>{e.value=20;e.dispatchEvent(new Event('input',{bubbles:true}));}")
                check(page.locator('#frame').input_value() == '20', 'preview seek failed')
                again = download('exportPng', 'zoomed.zip')
                check((output / 'default.zip').read_bytes() == again, 'camera/preview time changed PNG bytes')
                page.locator('#zoom').evaluate("e=>{e.value=100;e.dispatchEvent(new Event('input',{bubbles:true}));}")
                page.locator('#frame').evaluate("e=>{e.value=0;e.dispatchEvent(new Event('input',{bubbles:true}));}")
                # Independent layer switches rendered through the real bake.
                export_fields(256, 256, 128, 128, 12)
                for kind in (*LAYERS, 'none'):
                    cfg = json.loads(json.dumps(base))
                    for k in LAYERS:
                        cfg['emitters'][0]['layers'][k]['enabled'] = k == kind
                    apply(cfg)
                    _, layer = sequence(download('exportPng', 'only-' + kind + '.zip'), backend, cfg, CROP, 12)
                    check(any(v for _, v in layer) == (kind != 'none'), 'independent layer: ' + kind)
                apply(base)
                report['checks'].append('actual backend, 61-frame loop seam, distinct visible decoded frames, independent layers, camera/preview-time byte parity')
                # --- Blueprint phase captures from the real bake scene ---
                def capture(name, cfg, t, region=FULL):
                    raw = bytes(page.evaluate('''async ({cfg,t,region,backend})=>{
                      const s=await FxFrostBake.sceneFactory()({settings:cfg,backend,crop:region});
                      try{return Array.from(await FxShieldExport.encodePng(await s.readFrame(t)));}finally{s.destroy();}
                    }''', {'cfg': cfg, 't': t, 'region': region, 'backend': backend}))
                    (output / (name + '.png')).write_bytes(raw)
                    with Image.open(io.BytesIO(raw)) as im:
                        check(im.mode == 'RGBA' and im.size == (region['width'], region['height']), 'capture format')
                        return im.copy()

                pulse = capture('pulse', base, 0)
                shrink = capture('shrink', base, bp['phases'][1]['at'])
                repeat = capture('repeat', base, 1)
                check(pulse.getchannel('A').getbbox() is not None, 'pulse invisible')
                check(shrink.getchannel('A').getbbox() is not None, 'shrink invisible')
                check(repeat.getchannel('A').getbbox() is not None, 'repeat/seam invisible')
                check(repeat.tobytes() == pulse.tobytes(), 'loop seam capture differs from frame 0')
                report['checks'].append('blueprint-phases-pulse-shrink-repeat-loop-seam')
                # --- 512x512 60-frame export metrics of the effect alone ---
                export_fields(512, 512, 0, 0, 60)
                raw = download('exportPng', 'full-512.zip')
                sequence(raw, backend, base, FULL, 60, require_motion=True)
                full_frames = decode_sequence(raw, FULL, 60)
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
                report['checks'].append('512x512-60-frame-straight-alpha-export-metrics')
                # --- Developer ZIPs (offline demo served from the archive) ---
                export_fields(256, 256, 128, 128, 61)
                page.locator('#reset').click()
                sources = page.evaluate("()=>Object.fromEntries(FxFrostDeveloper.FILES.map(n=>[n,document.getElementById(n).textContent]))")
                vendors = page.evaluate("()=>Object.fromEntries(FxFrostDeveloper.VENDORS.map(n=>[n,document.getElementById(n).textContent]))")
                licenses = page.evaluate("()=>document.getElementById('runtimeLicenses').textContent")
                for n in FILES:
                    check(sources[n] == module_path(n).read_text(encoding='utf-8'), 'standalone HTML is stale for ' + n)
                report['developerBackends'] = {}
                for target, button in [('webgl', 'exportWebgl'), ('webgpu', 'exportWebgpu')]:
                    data = download(button, 'developer-' + target + '.zip')
                    developer(data, target, base, CROP, 61, 0, sources, vendors, licenses)
                    report['developerBackends'][target] = run_demo(browser, data, target, backend)
                check(not report['network'] and not report['pageErrors'], 'editor page/network error')
                report['checks'].append('exact developer sources/pins, offline demo startup and teardown')
                # --- In-page numerical witnesses over the real frost-aura modules ---
                page.locator('#defaults').click()
                page.wait_for_function("!document.getElementById('backend').disabled", timeout=180000)
                check(page.locator('#status').get_attribute('data-error') == 'false', 'defaults restore failed')
                witness_base = read()
                page.add_script_tag(path=str(ROOT / 'scripts/frost_aura_witnesses.cjs'))
                witnesses = page.evaluate(WITNESS_H, witness_base)
                check(witnesses and len([w for w in witnesses if w['id'].startswith('parameter.')]) == len(bp['parameters']), 'parameter witness count')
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
                fx['fixture'] = {'seed': witness_base['seed'], 'settings': witness_base, 'width': 512, 'height': 512,
                                 'fps': 60, 'asset': 'procedural (no Spine asset loaded)',
                                 'frameTimesSeconds': [0, 0.5, 1]}

                def evidence(name):
                    data = (output / name).read_bytes()
                    check(name.lower().endswith('.png'), 'evidence must be a PNG')
                    return {'path': name, 'sha256': hashlib.sha256(data).hexdigest()}

                checks = []
                pulse_m, shrink_m, repeat_m = image_metrics(pulse), image_metrics(shrink), image_metrics(repeat)
                phase_data = {
                    'pulse': {'file': 'pulse.png',
                              'actual': {'visiblePixels': pulse_m['visiblePixels'], 'maxAlpha': pulse_m['maxAlpha'],
                                         'changedPixels': changed_pixels(pulse, shrink)},
                              'ok': pulse.getchannel('A').getbbox() is not None,
                              'expected': 'Blueprint phase pulse (0): halo at its base glow with drifting flecks'},
                    'shrink': {'file': 'shrink.png',
                               'actual': {'visiblePixels': shrink_m['visiblePixels'], 'maxAlpha': shrink_m['maxAlpha'],
                                          'changedPixels': changed_pixels(shrink, pulse)},
                               'ok': shrink.getchannel('A').getbbox() is not None and changed_pixels(shrink, pulse) > 0,
                               'expected': 'Blueprint phase shrink (0.5): halo contracts and flecks drift'},
                    'repeat': {'file': 'repeat.png',
                               'actual': {'visiblePixels': repeat_m['visiblePixels'], 'maxAlpha': repeat_m['maxAlpha'],
                                          'seamPixelDifference': changed_pixels(repeat, pulse)},
                               'ok': repeat.tobytes() == pulse.tobytes(),
                               'expected': 'Blueprint phase repeat (1): loop seam, frame 60 matches frame 0'}}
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
                               'expected': 'The 60-frame 512x512 UI bake decodes as straight-alpha PNGs with no dark fringe, opaque square or dark composite over light',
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
                               'expected': 'Both developer ZIPs carry the exact modules, pins, preset and runnable offline demo',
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
