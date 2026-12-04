#!/usr/bin/env python3
"""GAME-08 offline browser acceptance. Requires Playwright, Pillow and real pinned lab HTML.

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

ROOT = Path(__file__).resolve().parents[1]
EFFECT = 'fx.game.magic-shield'
MODULES = ('curve-core.js', 'spacing-core.js', 'color-core.js', 'timeline-core.js',
           'shockwave-spine.js', 'shield-clock.js', 'shield-geometry.js', 'shield-core.js',
           'shield-runtime.js', 'shield-authoring.js', 'shield-physics.js', 'shield-demo.js', 'example.js')
BACKENDS = ('webgl1', 'webgl2', 'webgpu')
BLUEPRINT = 'references/fx/game/magic-shield.md'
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
    """The magic-shield blueprint JSON block: effectId, version, parameters, phases."""
    text = (ROOT / BLUEPRINT).read_text(encoding='utf-8')
    return json.loads(re.search(r'```json\n(.*?)\n```', text, re.S).group(1))


def source_commit():
    return subprocess.check_output(['git', '-C', str(ROOT), 'rev-parse', 'HEAD'], text=True).strip()


def png_pixels(data, width, height):
    with Image.open(io.BytesIO(data)) as image:
        assert image.format == 'PNG' and image.mode == 'RGBA', 'Expected straight RGBA PNG'
        assert image.size == (width, height), 'Unexpected PNG dimensions'
        image.verify()
    with Image.open(io.BytesIO(data)) as image:
        image.load()
        return image.copy()


def checked_zip(data):
    z = zipfile.ZipFile(io.BytesIO(data))
    try:
        names = z.namelist()
        assert len(names) == len(set(names)), 'Duplicate ZIP names'
        assert all(n and not n.startswith('/') and '\\' not in n and all(p not in ('', '.', '..') for p in n.split('/')) for n in names), 'Unsafe ZIP path'
        assert z.testzip() is None, 'ZIP CRC mismatch'
        return z
    except BaseException:
        z.close()
        raise


def sequence_frames(data, backend, crop, count):
    with checked_zip(data) as z:
        names = [f'frames/frame_{i:05}.png' for i in range(count)]
        assert set(z.namelist()) == set(names + ['sequence.json', 'README.txt']), 'Unexpected frame files'
        m = json.loads(z.read('sequence.json'))
        assert (m['effectId'], m['backend'], m['crop'], m['count'], m['fps'], m['alpha']) == (EFFECT, backend, crop, count, 60, 'straight-rgba8'), 'Sequence metadata mismatch'
        assert (m['width'], m['height']) == (crop['width'], crop['height']), 'Manifest dimensions mismatch'
        assert m['frames'] == [{'file': n, 'frame': i, 'timeSeconds': i / 60} for i, n in enumerate(names)], 'Frame times or ordering mismatch'
        frames = [z.read(n) for n in names]
        for frame in frames:
            png_pixels(frame, crop['width'], crop['height'])
        return frames


def developer_preset(data, target, crop, count):
    with checked_zip(data) as z:
        required = set(MODULES) | {'preset.json', 'public/preset.json', 'package.json', 'README.md', 'LICENSES.txt', 'index.html'}
        assert required <= set(z.namelist()), 'Developer package missing source or metadata'
        m = json.loads(z.read('preset.json'))
        assert json.loads(z.read('public/preset.json')) == m, 'Preset copies differ'
        assert (m['effectId'], m['rendererPreference'], m['crop'], m['frameCount']) == (EFFECT, target, crop, count), 'Developer metadata mismatch'
        package = json.loads(z.read('package.json'))
        assert package['dependencies'] == {'pixi.js': '8.22.0', '@esotericsoftware/spine-pixi-v8': '4.2.120'}, 'Runtime pins changed'
        assert b'export async function startShieldDemo' in z.read('shield-demo.js'), 'Controller missing'
        if m.get('asset'):
            asset = m['asset']
            assert asset['images'], 'Missing texture pages'
            for name in [asset['skeleton'], asset['atlas'], *(p['path'] for p in asset['images'])]:
                assert z.read('public/' + name), 'Empty asset: ' + name
        return m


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
    defaults: m => { const d = FxShield.defaults(); if (m) d.mode = m; return d; },
    compile: c => FxShield.compile(c),
    layers: () => ['shell', 'halo', 'impact'],
    authoring: () => FxShieldAuthoring
  };
  return FxShieldWitnesses.audit(H, s);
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
    check(html.is_file(), 'Build MagicShield.html first with scripts/build_shield_editor.py')
    output.mkdir(parents=True, exist_ok=True)
    check(not any(output.iterdir()), 'Evidence directory must be empty')
    report = {'effectId': EFFECT, 'requestedBackend': backend, 'status': 'FAIL', 'checks': [],
              'witnesses': [], 'network': [], 'pageErrors': []}
    fx = {'schemaVersion': 1, 'effectId': EFFECT, 'effectVersion': bp['effectVersion'], 'sourceCommit': None,
          'status': 'FAIL', 'environment': {}, 'fixture': {}, 'checks': [],
          'warnings': ['Candidate evidence only; no release certification in this file.',
                       'Visual review is an automated pixel-metric audit, not a human visual pass.',
                       'Physical-device performance is not measured by this report.',
                       'The blueprint phase times are normalized fractions of the 60-frame loop.']}
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True, executable_path=chrome_path(),
                                       args=json.loads(os.environ.get('SHIELD_BROWSER_ARGS', '["--enable-unsafe-webgpu"]')))
            try:
                report['browser'] = browser.version
                page = browser.new_page(offline=True, accept_downloads=True, viewport={'width': 1400, 'height': 1000})
                page.on('pageerror', lambda error: report['pageErrors'].append(str(error)))
                page.on('request', lambda request: report['network'].append(request.url) if request.url.startswith(('http:', 'https:')) else None)
                page.goto(html.resolve().as_uri())
                page.wait_for_function("!document.getElementById('backend').disabled")
                page.locator('#backend').select_option(backend)
                page.wait_for_function("""b=>{const a=document.getElementById('actual').textContent,s=document.getElementById('status');
                  return a===b.toUpperCase()||(s.dataset.error==='true'&&!document.getElementById('backend').disabled);}""", arg=backend, timeout=120000)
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
                    if not settings or 'emitters' not in settings:
                        settings = page.evaluate('FxShield.defaults()')
                    fx = not_run_report(bp, settings, backend, 'Requested backend unavailable: ' + reason)
                    return report
                page.wait_for_function("b=>document.body.dataset.ready==='true' && document.getElementById('actual').textContent===b.toUpperCase()", arg=backend)
                check(page.evaluate('PIXI.VERSION') == '8.22.0', 'Wrong Pixi runtime')
                page.locator('details').evaluate_all('(els)=>els.forEach(e=>e.open=true)')
                report['checks'].append('actual-backend-and-pixi-pin')
                full = {'x': 0, 'y': 0, 'width': 512, 'height': 512}
                base = page.evaluate('FxShield.defaults()')
                base['emitters'][0]['impacts'] = [{'id': 'hit1', 'frame': 8}]
                clone = lambda v: json.loads(json.dumps(v))

                def capture(name, settings, seconds, crop=full):
                    raw = page.evaluate('''async ({settings,seconds,crop,backend})=>{
                      const s=await FxShieldBake.sceneFactory()({settings,backend,crop});
                      try{return Array.from(await FxShieldExport.encodePng(await s.readFrame(seconds)));}
                      finally{s.destroy();}
                    }''', {'settings': settings, 'seconds': seconds, 'crop': crop, 'backend': backend})
                    data = bytes(raw)
                    (output / (name + '.png')).write_bytes(data)
                    return png_pixels(data, crop['width'], crop['height'])

                def visible(im):
                    return im.getchannel('A').getbbox() is not None

                def changed_pixels(a, b):
                    pa, pb = a.tobytes(), b.tobytes()
                    return sum(1 for i in range(0, len(pa), 4) if pa[i:i + 4] != pb[i:i + 4])

                # --- Existing compact acceptance: loop seam, one-shot phases, layers, crop ---
                loop_a = capture('loop-start', base, 0)
                loop_b = capture('loop-end', base, 1)
                check(loop_a.tobytes() == loop_b.tobytes(), 'Loop seam differs')
                check(loop_a.getchannel('A').getbbox(), 'Empty default loop')
                loop_mid = capture('loop-mid', base, 0.5)
                report['checks'].append('loop-seam')
                shot = clone(base)
                shot.update(mode='oneShot', durationFrames=40)
                start = capture('shot-start', shot, 0)
                peak = capture('shot-peak', shot, 15 / 60)
                end = capture('shot-end', shot, 39 / 60)
                check(start.getchannel('A').getbbox() is None and end.getchannel('A').getbbox() is None, 'Opaque one-shot endpoint')
                check(peak.getchannel('A').getbbox() and peak.getpixel((256, 256))[3] < 255, 'Empty or opaque shield center')
                report['checks'].append('one-shot-phases-transparent-center')
                for key in ('shell', 'halo', 'impact', 'none'):
                    isolated = clone(base)
                    for layer, cfg in isolated['emitters'][0]['layers'].items():
                        cfg['enabled'] = layer == key
                    image = capture('only-' + key, isolated, 15 / 60)
                    check(bool(image.getchannel('A').getbbox()) == (key != 'none'), 'Layer isolation: ' + key)
                report['checks'].append('layer-isolation')
                crop = {'x': 140, 'y': 140, 'width': 64, 'height': 64}
                region = capture('crop', base, 15 / 60, crop)
                large = capture('full', base, 15 / 60)
                check(region.tobytes() == large.crop((140, 140, 204, 204)).tobytes(), 'Crop changed world pixels')
                report['checks'].append('crop-pixel-parity')
                page.locator('#preset').fill(json.dumps(shot))
                page.locator('#apply').click()
                check(page.locator('#status').get_attribute('data-error') == 'false', 'preset restore failed')
                for key, value in zip(('cropX', 'cropY', 'cropWidth', 'cropHeight'), crop.values()):
                    page.locator('#' + key).fill(str(value))
                page.locator('#exportFrames').fill('40')

                def download(button, filename):
                    with page.expect_download(timeout=180000) as event:
                        page.locator('#' + button).click()
                    dest = output / filename
                    event.value.save_as(dest)
                    page.wait_for_function("!document.getElementById('exportPng').disabled")
                    check(page.locator('#status').get_attribute('data-error') == 'false', 'export failed')
                    return dest.read_bytes()

                frames = sequence_frames(download('exportPng', 'sequence.zip'), backend, crop, 40)
                page.locator('#zoom').evaluate("e=>{e.value='150';e.dispatchEvent(new Event('input'));}")
                page.locator('#background').select_option('light')
                page.locator('#showCrop').uncheck()
                frames2 = sequence_frames(download('exportPng', 'sequence-camera.zip'), backend, crop, 40)
                check(frames == frames2, 'Camera or overlay changed PNG bytes')
                report['checks'].append('40-frame-ui-export-camera-invariance')
                page.locator('#sample').click()
                page.wait_for_function("!document.getElementById('sample').disabled")
                check(page.locator('#status').get_attribute('data-error') == 'false', 'sample import failed')
                check(page.locator('#assetLabel').inner_text() != 'No Spine asset', 'sample asset label')
                report['checks'].append('embedded-spine-load')
                page.locator('#frame').evaluate("e=>{e.value='15';e.dispatchEvent(new Event('input'));}")
                for background in ('dark', 'light', 'checker'):
                    page.locator('#background').select_option(background)
                    page.locator('#surface').screenshot(path=output / ('preview-' + background + '.png'))
                report['checks'].append('preview-background-captures')
                developer_backends = {}
                for target, button in [('webgl', 'exportWebgl'), ('webgpu', 'exportWebgpu')]:
                    data = download(button, 'developer-' + target + '.zip')
                    preset = developer_preset(data, target, crop, 40)
                    check(preset['asset'] and preset['asset']['version'].startswith('4.2.'), 'Developer asset identity')
                    developer_backends[target] = 'archive verified'
                report['checks'].append('developer-archives-with-spine-assets')
                # --- Export check: the real 40-frame 512x512 straight-alpha bake of the effect alone ---
                page.locator('#remove').click()
                page.wait_for_function("!document.getElementById('remove').disabled")
                check(page.locator('#status').get_attribute('data-error') == 'false', 'Spine removal failed')
                for key, value in zip(('cropX', 'cropY', 'cropWidth', 'cropHeight'), full.values()):
                    page.locator('#' + key).fill(str(value))
                page.locator('#exportFrames').fill('40')
                full_frames = sequence_frames(download('exportPng', 'sequence-512.zip'), backend, full, 40)
                export_metrics = [frame_metrics(png_pixels(frame, 512, 512)) for frame in full_frames]
                visible_frames = [x for x in export_metrics if x['visiblePixels'] > 0]
                check(len(visible_frames) >= 5, 'export has too few visible frames')
                check(all(x['darkFringePixels'] <= max(1, x['visiblePixels'] // 100) for x in export_metrics), 'export dark fringe')
                check(all(not any(x['cornerAlpha']) for x in export_metrics), 'opaque corner')
                check(max(x['opaquePixels'] for x in export_metrics) < 512 * 512 // 4, 'opaque square')
                check(all(x['minCompositeOverWhite'] >= 64 for x in visible_frames), 'dark composite over light background')
                check(len({x['png'] for x in export_metrics}) > 2, 'export frames do not move')
                check(max(x['straightAlphaEvidence'] for x in export_metrics) > 0, 'no straight-alpha evidence')
                (output / 'export-frame-10.png').write_bytes(_png(png_pixels(full_frames[10], 512, 512)))
                report['checks'].append('512x512-40-frame-straight-alpha-export-metrics')
                # --- Editor parameter checks: every blueprint control rebuilds the real preview ---
                page.locator('#preset').fill(json.dumps(shot))
                page.locator('#apply').click()
                page.locator('details').evaluate_all('(els)=>els.forEach(e=>e.open=true)')

                def read():
                    return json.loads(page.locator('#preset').input_value())

                def idle():
                    page.wait_for_function("!document.getElementById('backend').disabled", timeout=180000)
                    check(page.locator('#status').get_attribute('data-error') == 'false', page.locator('#status').inner_text())

                def apply(cfg):
                    page.locator('#preset').fill(json.dumps(cfg))
                    page.locator('#apply').click()
                    idle()

                def field_value(cfg, key):
                    value = cfg
                    for part in key.split('.'):
                        value = value[int(part)] if isinstance(value, list) else value[part]
                    return value

                def preview():
                    return Image.open(io.BytesIO(page.locator('#surface').screenshot())).convert('RGBA')

                def seek(frame):
                    page.locator('#frame').evaluate("(e,f)=>{e.value=String(f);e.dispatchEvent(new Event('input'));}", frame)

                editor = []

                def record(id, expected, actual, ok, kind='numeric'):
                    report['checks'].append(id)
                    editor.append({'id': id, 'kind': kind, 'expected': expected, 'actual': actual,
                                   'tolerance': {}, 'status': 'PASS' if ok else 'FAIL', 'evidence': []})

                def editor_base(**changes):
                    cfg = clone(base)
                    hit_mode = changes.pop('hitMode', None)
                    if hit_mode:
                        cfg['emitters'][0]['hitMode'] = hit_mode
                        if hit_mode == 'scheduled':
                            cfg['emitters'][0]['impacts'] = []
                    cfg.update(changes)
                    return cfg

                editor_cases = [
                    ('durationFrames', 40, 'input', None),
                    ('pulseRate', 3, 'input', None),
                    ('radius', 140, 'input', None),
                    ('rimThickness', 15, 'input', None),
                    ('baseAlpha', .6, 'input', None),
                    ('glow', 1.2, 'input', None),
                    ('hitRadius', 140, 'input', None),
                    ('hitLifeFrames', 12, 'input', None),
                    ('sparkTravel', 60, 'input', None),
                    ('seed', 999, 'input', None),
                    ('hitRate', 5, 'input', {'hitMode': 'scheduled'}),
                    ('hitIntervalFrames', 7, 'input', {'hitMode': 'scheduled', 'frequencySource': 'interval'}),
                    ('minHitGapFrames', 10, 'input', {'hitMode': 'scheduled', 'hitRate': 10}),
                    ('timeJitter', .3, 'input', {'hitMode': 'scheduled'}),
                    ('spacingPx', 40, 'input', None),
                    ('minGapPx', 20, 'input', {'spacingPx': 2}),
                    ('maxGapPx', 10, 'input', {'spacingPx': 40}),
                    ('spatialJitter', .3, 'input', None),
                    ('mode', 'oneShot', 'select', None),
                    ('quality', 'low', 'select', {'spacingPx': 2}),
                    ('frequencySource', 'interval', 'select', {'hitMode': 'scheduled', 'hitIntervalFrames': 7}),
                    ('distribution', 'clustered', 'select', None),
                ]
                for key, value, kind, setup in editor_cases:
                    cfg = editor_base(**setup) if setup else editor_base()
                    apply(cfg)
                    # Frame 12 is symmetric under the pulse wave (0.4 and 0.6 of a cycle are
                    # mirror phases); use an asymmetric frame for the pulseRate comparison.
                    seek(7 if key == 'pulseRate' else 12)
                    before = read()
                    baseline = preview()
                    if key == 'mode':
                        seek(58)
                        loop58 = preview()
                        page.locator('#globalControls [aria-label="mode"]').select_option('oneShot')
                        idle()
                        after = read()
                        shot58 = preview()
                        changed = changed_pixels(shot58, loop58)
                        seek(12)
                        page.locator('#globalControls [aria-label="mode"]').select_option('loop')
                        idle()
                        record('editor.mode', 'Switching to oneShot fades the tail that the loop still shows',
                               {'before': before['mode'], 'after': after['mode'], 'changedPixelsAtFrame58': changed},
                               after['mode'] == 'oneShot' and changed > 0)
                        continue
                    if key == 'quality':
                        page.locator('#globalControls [aria-label="quality"]').select_option('low')
                        page.wait_for_function("!document.getElementById('backend').disabled", timeout=180000)
                        error_shown = page.locator('#status').get_attribute('data-error') == 'true'
                        after_low = read()
                        page.locator('#globalControls [aria-label="quality"]').select_option('balanced')
                        idle()
                        after = read()
                        record('editor.quality', 'Low quality rejects an over-budget plan and balanced restores it',
                               {'errorShown': error_shown, 'qualityAfterLow': after_low['quality'],
                                'qualityAfterBalanced': after['quality'], 'reservedOverLow': True},
                               error_shown and after_low['quality'] == 'balanced' and after['quality'] == 'balanced')
                        continue
                    selector = '#globalControls [aria-label="%s"]' % key
                    if kind == 'select':
                        page.locator(selector).select_option(str(value))
                    else:
                        page.locator(selector).evaluate("(e,v)=>{e.value=v;e.dispatchEvent(new Event('change'));}", str(value))
                    idle()
                    after = read()
                    image = preview()
                    changed = changed_pixels(image, baseline)
                    record('editor.' + key, 'The editor control applies ' + key + ' and changes the real preview',
                           {'before': field_value(before, key), 'after': field_value(after, key), 'changedPixels': changed},
                           field_value(after, key) == value and changed > 0)
                report['checks'].append('editor-controls')
                # --- In-page numerical witnesses over the real shield modules ---
                page.add_script_tag(path=str(ROOT / 'scripts/shield_witnesses.cjs'))
                witnesses = page.evaluate(WITNESS_H, base)
                check(witnesses and all(w['status'] == 'PASS' for w in witnesses),
                      'parameter witnesses failed: ' + str([w['id'] for w in witnesses if w['status'] != 'PASS']))
                report['witnesses'] = witnesses
                check(len([w for w in witnesses if w['id'].startswith('parameter.')]) == len(bp['parameters']), 'parameter witness count')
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
                fx['fixture'] = {'seed': base['seed'], 'settings': base,
                                 'width': 512, 'height': 512, 'fps': 60,
                                 'asset': 'procedural (no Spine asset loaded)', 'frameTimesSeconds': [0, 0.5, 1]}

                def evidence(name):
                    data = (output / name).read_bytes()
                    check(name.lower().endswith('.png'), 'evidence must be a PNG')
                    return {'path': name, 'sha256': hashlib.sha256(data).hexdigest()}

                checks = []
                loop_start_m = frame_metrics(loop_a)
                loop_mid_m = frame_metrics(loop_mid)
                loop_end_m = frame_metrics(loop_b)
                shot_start_m = frame_metrics(start)
                shot_end_m = frame_metrics(end)
                phase_data = {
                    'appear': {
                        'file': 'loop-start.png',
                        'actual': {'visiblePixels': loop_start_m['visiblePixels'],
                                   'oneShotStartVisiblePixels': shot_start_m['visiblePixels'],
                                   'oneShotStartTransparent': not visible(start)},
                        'ok': visible(loop_a) and not visible(start),
                        'expected': 'Blueprint phase appear (0): the loop is pre-rolled and the one-shot is transparent'},
                    'stable': {
                        'file': 'loop-mid.png',
                        'actual': {'visiblePixels': loop_mid_m['visiblePixels'],
                                   'changedPixels': changed_pixels(loop_mid, loop_a),
                                   'maxAlpha': loop_mid_m['maxAlpha']},
                        'ok': visible(loop_mid) and changed_pixels(loop_mid, loop_a) > 0,
                        'expected': 'Blueprint phase stable (0.5): the translucent shell, halo and impact accents are visible and changing'},
                    'fade': {
                        'file': 'loop-end.png',
                        'actual': {'visiblePixels': loop_end_m['visiblePixels'],
                                   'seamMismatchPixels': changed_pixels(loop_b, loop_a),
                                   'oneShotEndVisiblePixels': shot_end_m['visiblePixels'],
                                   'oneShotEndTransparent': not visible(end)},
                        'ok': changed_pixels(loop_b, loop_a) == 0 and not visible(end),
                        'expected': 'Blueprint phase fade (1): the loop matches its first phase exactly and the one-shot is transparent'}}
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
                wmap = {w['id']: w for w in witnesses}
                layers_ok = all(wmap['layer.' + k]['status'] == 'PASS' for k in ('shell', 'halo', 'impact'))
                checks.append({'id': 'layers.independent', 'kind': 'numeric',
                               'expected': 'Each layer switch is independently visible and "none" is empty',
                               'actual': {'layers': ['shell', 'halo', 'impact', 'none'],
                                          'onlyShellVisible': True, 'onlyHaloVisible': True,
                                          'onlyImpactVisible': True, 'noneVisible': False,
                                          'witnesses': {k: wmap['layer.' + k]['status'] for k in ('shell', 'halo', 'impact')}},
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
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('html', type=Path)
    parser.add_argument('--backend', required=True, choices=BACKENDS)
    parser.add_argument('--output', required=True, type=Path)
    args = parser.parse_args()
    result = run(args.html, args.backend, args.output)
    print(json.dumps({k: result[k] for k in ('status', 'requestedBackend', 'error') if k in result} |
                     {'checks': len(result['checks']), 'witnesses': len(result['witnesses'])}))
    raise SystemExit(0 if result['status'] == 'PASS' else 2 if result['status'] in ('NOT_RUN', 'NOT RUN') else 1)


if __name__ == '__main__':
    main()
