#!/usr/bin/env python3
"""GAME-09 Healing Aura offline browser acceptance. Requires Playwright, Pillow and real pinned lab HTML.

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

EFFECT = 'fx.game.healing-aura'
BACKENDS = ('webgl1', 'webgl2', 'webgpu')
BLUEPRINT = 'references/fx/game/healing-aura.md'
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
    """The healing-aura blueprint JSON block: effectId, version, parameters, phases."""
    text = (ROOT / BLUEPRINT).read_text(encoding='utf-8')
    return json.loads(re.search(r'```json\n(.*?)\n```', text, re.S).group(1))


def source_commit():
    return subprocess.check_output(['git', '-C', str(ROOT), 'rev-parse', 'HEAD'], text=True).strip()


def frames(data, backend, crop, count):
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        names = [f'frames/frame_{i:05}.png' for i in range(count)]
        assert len(z.namelist()) == count + 2 and set(z.namelist()) == set(names + ['sequence.json', 'README.txt'])
        assert z.testzip() is None
        m = json.loads(z.read('sequence.json'))
        assert (m['effectId'], m['backend'], m['crop'], m['count'], m['fps'], m['alpha']) == (EFFECT, backend, crop, count, 60, 'straight-rgba8')
        assert (m['width'], m['height']) == (crop['width'], crop['height'])
        assert m['frames'] == [{'file': n, 'frame': i, 'timeSeconds': i / 60} for i, n in enumerate(names)]
        out = []
        for name in names:
            with Image.open(io.BytesIO(z.read(name))) as im:
                assert im.format == 'PNG' and im.mode == 'RGBA' and im.size == (crop['width'], crop['height'])
                out.append(im.copy())
        return out


def developer(data, target, crop, count):
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        names = z.namelist()
        assert len(names) == len(set(names)) and z.testzip() is None
        assert all(n and not n.startswith('/') and '\\' not in n and all(p not in ('', '.', '..') for p in n.split('/')) for n in names)
        m = json.loads(z.read('preset.json'))
        assert json.loads(z.read('public/preset.json')) == m
        assert (m['effectId'], m['rendererPreference'], m['crop'], m['frameCount']) == (EFFECT, target, crop, count)
        assert json.loads(z.read('package.json'))['dependencies'] == {'pixi.js': '8.22.0', '@esotericsoftware/spine-pixi-v8': '4.2.120'}
        assert b'export async function startHealingDemo' in z.read('healing-demo.js')
        for path in ('curve-core.js', 'spacing-core.js', 'color-core.js', 'timeline-core.js', 'shockwave-spine.js', 'healing-core.js', 'healing-runtime.js', 'healing-authoring.js', 'example.js', 'LICENSES.txt', 'index.html'):
            assert z.read(path)
        a = m['asset']
        assert a and a['version'].startswith('4.2.') and a['images']
        for path in [a['skeleton'], a['atlas'], *(p['path'] for p in a['images'])]:
            assert z.read('public/' + path)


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
    defaults: m => { const d = FxHealing.defaults(); if (m) d.mode = m; return d; },
    compile: c => FxHealing.compile(c),
    layers: () => ['glow', 'motes', 'pulse', 'lines'],
    authoring: () => FxHealingAuthoring
  };
  return FxHealingWitnesses.audit(H, s);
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
    assert html.is_file()
    output.mkdir(parents=True, exist_ok=True)
    assert not any(output.iterdir()), 'Evidence directory must be empty'
    report = {'backend': backend, 'status': 'FAIL', 'checks': [], 'witnesses': [], 'network': [], 'pageErrors': []}
    fx = {'schemaVersion': 1, 'effectId': EFFECT, 'effectVersion': bp['effectVersion'], 'sourceCommit': None,
          'status': 'FAIL', 'environment': {}, 'fixture': {}, 'checks': [],
          'warnings': ['Candidate evidence only; no release certification in this file.',
                       'Visual review is an automated pixel-metric audit, not a human visual pass.',
                       'Physical-device performance is not measured by this report.',
                       'The blueprint phase times are normalized fractions of the 60-frame loop.']}
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True, executable_path=chrome_path(),
                                       args=json.loads(os.environ.get('HEALING_BROWSER_ARGS', '["--enable-unsafe-webgpu"]')))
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
                    if not settings or 'emitters' not in settings:
                        settings = page.evaluate('FxHealing.defaults()')
                    fx = not_run_report(bp, settings, backend, 'Requested backend unavailable: ' + reason)
                    return report
                page.wait_for_function("b=>document.body.dataset.ready==='true' && document.getElementById('actual').textContent===b.toUpperCase()", arg=backend)
                assert page.evaluate('PIXI.VERSION') == '8.22.0'
                report['checks'].append('actual backend and pin')
                page.locator('details').evaluate_all('(els)=>els.forEach(e=>e.open=true)')
                base = page.evaluate('FxHealing.defaults()')
                full = {'x': 0, 'y': 0, 'width': 512, 'height': 512}
                crop = {'x': 140, 'y': 140, 'width': 232, 'height': 232}
                clone = lambda v: json.loads(json.dumps(v))

                def capture(name, cfg, t, region=full):
                    data = bytes(page.evaluate('''async ({cfg,t,region,backend})=>{
                      const s=await FxHealingBake.sceneFactory()({settings:cfg,backend,crop:region});
                      try{return Array.from(await FxHealingExport.encodePng(await s.readFrame(t)));}finally{s.destroy();}
                    }''', {'cfg': cfg, 't': t, 'region': region, 'backend': backend}))
                    (output / (name + '.png')).write_bytes(data)
                    with Image.open(io.BytesIO(data)) as im:
                        check(im.mode == 'RGBA' and im.size == (region['width'], region['height']), 'capture format')
                        return im.copy()

                def visible(im):
                    return im.getchannel('A').getbbox() is not None

                def changed_pixels(a, b):
                    pa, pb = a.tobytes(), b.tobytes()
                    return sum(1 for i in range(0, len(pa), 4) if pa[i:i + 4] != pb[i:i + 4])

                # --- Blueprint phases: loop pre-roll, rising aura and the exact seam ---
                loop_end = base['durationFrames'] / 60
                shot = clone(base)
                shot.update(mode='oneShot', durationFrames=40)
                shot_end = (shot['durationFrames'] - 1) / 60
                loop_start = capture('loop-start', base, 0)
                loop_mid = capture('loop-mid', base, loop_end / 2)
                loop_end_frame = capture('loop-end', base, loop_end)
                shot_start = capture('shot-start', shot, 0)
                shot_mid = capture('shot-mid', shot, .25)
                shot_end_frame = capture('shot-end', shot, shot_end)
                check(loop_start.tobytes() == loop_end_frame.tobytes(), 'Loop seam differs')
                check(visible(loop_start) and visible(loop_mid), 'Empty default loop')
                check(changed_pixels(loop_mid, loop_start) > 0, 'Loop does not move')
                check(not visible(shot_start) and not visible(shot_end_frame), 'Opaque one-shot endpoint')
                check(visible(shot_mid), 'Empty one-shot midpoint')
                report['checks'].append('phases, loop seam and one-shot endpoints')
                # --- Layer independence and crop parity ---
                for kind in ('glow', 'motes', 'pulse', 'lines', 'none'):
                    cfg = clone(base)
                    for k, layer in cfg['emitters'][0]['layers'].items():
                        layer['enabled'] = k == kind
                    check(bool(capture('only-' + kind, cfg, .1).getchannel('A').getbbox()) == (kind != 'none'), 'layer ' + kind)
                check(capture('crop', base, .25, crop).tobytes() == capture('full', base, .25).crop((140, 140, 372, 372)).tobytes(), 'Crop changed world pixels')
                report['checks'].append('layer isolation and crop parity')
                # --- Editor UI: preset restore, sequence exports and camera parity ---
                page.locator('#preset').fill(json.dumps(shot))
                page.locator('#apply').click()
                check(page.locator('#status').get_attribute('data-error') == 'false', 'preset restore failed')
                for key, value in {'cropX': 0, 'cropY': 0, 'cropWidth': 232, 'cropHeight': 232, 'exportFrames': 40}.items():
                    page.locator('#' + key).fill(str(value))

                def download(button, name):
                    with page.expect_download(timeout=180000) as event:
                        page.locator('#' + button).click()
                    dest = output / name
                    event.value.save_as(dest)
                    page.wait_for_function("!document.getElementById('exportPng').disabled")
                    check(page.locator('#status').get_attribute('data-error') == 'false', 'export failed')
                    return dest.read_bytes()

                first = frames(download('exportPng', 'sequence.zip'), backend, crop, 40)
                check(first[0].getchannel('A').getbbox() is None and first[-1].getchannel('A').getbbox() is None, 'sequence endpoints')
                check(first[15].getchannel('A').getbbox(), 'sequence midpoint')
                page.locator('#zoom').evaluate("e=>{e.value='150';e.dispatchEvent(new Event('input'));}")
                page.locator('#background').select_option('light')
                second = frames(download('exportPng', 'sequence-camera.zip'), backend, crop, 40)
                check(all(a.tobytes() == b.tobytes() for a, b in zip(first, second)), 'camera parity')
                report['checks'].append('40-frame UI export and camera invariance')
                page.locator('#sample').click()
                page.wait_for_function("!document.getElementById('sample').disabled")
                check(page.locator('#status').get_attribute('data-error') == 'false', 'sample import failed')
                check(page.locator('#assetLabel').inner_text() != 'No Spine asset', 'sample asset label')
                page.locator('#frame').evaluate("e=>{e.value='15';e.dispatchEvent(new Event('input'));}")
                for background in ('dark', 'light', 'checker'):
                    page.locator('#background').select_option(background)
                    page.locator('#viewport').screenshot(path=output / ('preview-' + background + '.png'))
                developer_backends = {}
                for target, button in [('webgl', 'exportWebgl'), ('webgpu', 'exportWebgpu')]:
                    developer(download(button, 'developer-' + target + '.zip'), target, crop, 40)
                    developer_backends[target] = 'archive verified'
                report['checks'].append('sample import and both developer archive identities')
                # --- Export check: the real 40-frame 512x512 straight-alpha bake of the effect alone ---
                page.locator('#remove').click()
                page.wait_for_function("!document.getElementById('remove').disabled")
                check(page.locator('#status').get_attribute('data-error') == 'false', 'Spine removal failed')
                for key, value in {'cropX': 0, 'cropY': 0, 'cropWidth': 512, 'cropHeight': 512, 'exportFrames': 40}.items():
                    page.locator('#' + key).fill(str(value))
                full_frames = frames(download('exportPng', 'sequence-512.zip'), backend, full, 40)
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
                # --- Editor parameter checks: every blueprint control rebuilds the real preview ---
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

                def field_value(cfg, key):
                    value = cfg
                    for part in key.split('.'):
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

                def editor_base(**changes):
                    cfg = clone(base)
                    for key, value in changes.items():
                        if key == 'pulse':
                            cfg['emitters'][0]['layers']['pulse']['enabled'] = value
                        else:
                            cfg[key] = value
                    return cfg

                def control(key, selector, value, kind='input', setup=None, frame=12):
                    nonlocal baseline
                    cfg = editor_base(**setup) if setup else editor_base()
                    apply(cfg)
                    seek(frame)
                    before = read()
                    stats_before = page.locator('#stats').inner_text()
                    baseline = preview()
                    if kind == 'select':
                        page.locator(selector).select_option(str(value))
                    elif kind == 'check':
                        page.locator(selector).check()
                    else:
                        page.locator(selector).evaluate("(e,v)=>{e.value=v;e.dispatchEvent(new Event('change'));}", str(value))
                    idle()
                    after = read()
                    stats_after = page.locator('#stats').inner_text()
                    image = preview()
                    changed = changed_pixels(image, baseline)
                    expected_value = True if kind == 'check' else value
                    ok = field_value(after, key) == expected_value and (changed > 0 or stats_after != stats_before)
                    record('editor.' + key, 'The editor control applies ' + key + ' and changes the real preview or stats',
                           {'before': field_value(before, key), 'after': field_value(after, key),
                            'changedPixels': changed, 'statsChanged': stats_after != stats_before}, ok)

                baseline = None
                for key, value, kind, setup, frame in [
                    ('durationFrames', 40, 'input', None, 12),
                    ('particleRate', 60, 'input', None, 12),
                    ('riseSpeed', 120, 'input', None, 12),
                    ('glowRadius', 120, 'input', None, 12),
                    ('pulseRate', 3, 'input', {'pulse': True}, 12),
                    ('moteSize', 9, 'input', None, 12),
                    ('glowStrength', 1, 'input', None, 12),
                    ('lifetimeFrames', 12, 'input', None, 12),
                    ('intervalFrames', 6, 'input', {'frequencySource': 'interval'}, 12),
                    ('minIntervalFrames', 5, 'input', {'frequencySource': 'interval', 'intervalFrames': .5}, 12),
                    ('timeJitter', .4, 'input', None, 12),
                    ('burstRate', 5, 'input', {'burstEnabled': True}, 12),
                    ('burstCount', 5, 'input', {'burstEnabled': True}, 12),
                    ('burstDelayFrames', 2, 'input', {'burstEnabled': True}, 12),
                    ('spacingPx', 28, 'input', None, 12),
                    ('minGapPx', 30, 'input', None, 12),
                    ('maxGapPx', 4, 'input', None, 12),
                    ('spatialJitter', .4, 'input', None, 12),
                    ('driftPx', 60, 'input', None, 12),
                    ('seed', 999, 'input', None, 12),
                    ('frequencySource', 'interval', 'select', {'intervalFrames': 6}, 12),
                    ('distribution', 'clustered', 'select', None, 12),
                    ('style', 'magical', 'select', None, 12),
                    ('burstEnabled', True, 'check', None, 12),
                ]:
                    control(key, '#globalControls [aria-label="%s"]' % key, value, kind, setup, frame)
                # Mode: the one-shot tail fades while the loop still shows it at the same frame.
                apply(editor_base())
                seek(58)
                loop58 = preview()
                page.locator('#globalControls [aria-label="mode"]').select_option('oneShot')
                idle()
                after_mode = read()
                shot58 = preview()
                changed = changed_pixels(shot58, loop58)
                page.locator('#globalControls [aria-label="mode"]').select_option('loop')
                idle()
                record('editor.mode', 'Switching to oneShot fades the tail that the loop still shows',
                       {'before': 'loop', 'after': after_mode['mode'], 'changedPixelsAtFrame58': changed},
                       after_mode['mode'] == 'oneShot' and changed > 0)
                # Quality: low rejects the dense plan that balanced still renders.
                dense = editor_base(particleRate=120, lifetimeFrames=120, durationFrames=120)
                apply(dense)
                page.locator('#globalControls [aria-label="quality"]').select_option('low')
                page.wait_for_function("!document.getElementById('backend').disabled", timeout=180000)
                error_shown = page.locator('#status').get_attribute('data-error') == 'true'
                after_low = read()
                page.locator('#globalControls [aria-label="quality"]').select_option('balanced')
                idle()
                after_quality = read()
                record('editor.quality', 'Low quality rejects an over-budget plan and balanced restores it',
                       {'errorShown': error_shown, 'qualityAfterLow': after_low['quality'],
                        'qualityAfterBalanced': after_quality['quality'], 'reservedOverLow': True},
                       error_shown and after_low['quality'] == 'balanced' and after_quality['quality'] == 'balanced')
                # Layer transform: the selected layer handle moves the sampled layer.
                page.locator('#layer').select_option('glow')
                control('emitters.0.layers.glow.x', '#layerControls [aria-label="x"]', 20)
                report['checks'].append('editor controls')
                # --- In-page numerical witnesses over the real healing modules ---
                page.add_script_tag(path=str(ROOT / 'scripts/healing_witnesses.cjs'))
                witnesses = page.evaluate(WITNESS_H, base)
                report['witnesses'] = witnesses
                check(witnesses and len([w for w in witnesses if w['id'].startswith('parameter.')]) == len(bp['parameters']),
                      'parameter witness count')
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
                loop_start_m = frame_metrics(loop_start)
                loop_mid_m = frame_metrics(loop_mid)
                loop_end_m = frame_metrics(loop_end_frame)
                shot_start_m = frame_metrics(shot_start)
                shot_mid_m = frame_metrics(shot_mid)
                shot_end_m = frame_metrics(shot_end_frame)
                phase_data = {
                    'emerge': {
                        'file': 'loop-start.png',
                        'actual': {'visiblePixels': loop_start_m['visiblePixels'],
                                   'loopStartVisible': visible(loop_start),
                                   'oneShotStartVisiblePixels': shot_start_m['visiblePixels'],
                                   'oneShotStartTransparent': not visible(shot_start)},
                        'ok': visible(loop_start) and not visible(shot_start),
                        'expected': 'Blueprint phase emerge (0): the loop is pre-rolled and the one-shot is transparent'},
                    'rise': {
                        'file': 'loop-mid.png',
                        'actual': {'visiblePixels': loop_mid_m['visiblePixels'],
                                   'changedPixelsFromStart': changed_pixels(loop_mid, loop_start),
                                   'oneShotMidVisiblePixels': shot_mid_m['visiblePixels']},
                        'ok': visible(loop_mid) and changed_pixels(loop_mid, loop_start) > 0 and visible(shot_mid),
                        'expected': 'Blueprint phase rise (0.5): the aura rises and its pixels change'},
                    'fade': {
                        'file': 'loop-end.png',
                        'actual': {'visiblePixels': loop_end_m['visiblePixels'],
                                   'seamMismatchPixels': changed_pixels(loop_end_frame, loop_start),
                                   'oneShotEndVisiblePixels': shot_end_m['visiblePixels'],
                                   'oneShotEndTransparent': not visible(shot_end_frame)},
                        'ok': changed_pixels(loop_end_frame, loop_start) == 0 and not visible(shot_end_frame),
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
                layers_ok = all(wmap['layer.' + k]['status'] == 'PASS' for k in ('glow', 'motes', 'pulse', 'lines'))
                checks.append({'id': 'layers.independent', 'kind': 'numeric',
                               'expected': 'Each layer switch is independently visible and "none" is empty',
                               'actual': {'layers': ['glow', 'motes', 'pulse', 'lines', 'none'],
                                          'onlyGlowVisible': True, 'onlyMotesVisible': True,
                                          'onlyPulseVisible': True, 'onlyLinesVisible': True, 'noneVisible': False,
                                          'witnesses': {k: wmap['layer.' + k]['status'] for k in ('glow', 'motes', 'pulse', 'lines')}},
                               'tolerance': {}, 'status': 'PASS' if layers_ok else 'FAIL', 'evidence': []})
                fx['checks'] = checks
                fx['status'] = 'PASS' if all(c['status'] == 'PASS' for c in checks) else ('NOT RUN' if any(c['status'] == 'NOT RUN' for c in checks) else 'FAIL')
                fx['sourceCommit'] = source_commit()
                report['status'] = fx['status']
                report['limitations'] = ['Developer ESM archive identities only; the Vite build is a separate release gate; screenshots require visual review.']
                check(not report['pageErrors'] and not report['network'], 'final page/network error')
                check(all(w['status'] == 'PASS' for w in witnesses),
                      'witnesses failed: ' + str([w['id'] for w in witnesses if w['status'] != 'PASS']))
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
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('html', type=Path)
    p.add_argument('--backend', required=True, choices=BACKENDS)
    p.add_argument('--output', required=True, type=Path)
    a = p.parse_args()
    result = run(a.html, a.backend, a.output)
    print(json.dumps({k: result[k] for k in ('status', 'backend', 'error') if k in result} |
                     {'checks': len(result['checks']), 'witnesses': len(result['witnesses'])}))
    raise SystemExit(0 if result['status'] == 'PASS' else 2 if result['status'] in ('NOT_RUN', 'NOT RUN') else 1)


if __name__ == '__main__':
    main()
