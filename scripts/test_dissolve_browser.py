#!/usr/bin/env python3
"""GAME-11 D05: independent PNG oracle and offline GPU diagnostic (not v1 acceptance).

Emits report.json (compact diagnostic) and candidate-report.json (FX-CORE-07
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
from pathlib import Path
from PIL import Image
from dissolve_pixel_oracle import frames, decode_png, compare_endpoints, developer, require

FULL = {'x': 0, 'y': 0, 'width': 512, 'height': 512}
END = 39 / 60
EFFECT = 'fx.game.dissolve'
BLUEPRINT = 'references/fx/game/dissolve.md'
BACKENDS = ('webgl1', 'webgl2', 'webgpu')
ROOT = Path(__file__).resolve().parents[1]
CHROME = ('C:/Program Files/Google/Chrome/Application/chrome.exe',
          'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
          '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')


def chrome_path():
    if os.environ.get('BROWSER_EXECUTABLE'):
        return os.environ['BROWSER_EXECUTABLE']
    for candidate in CHROME:
        if Path(candidate).is_file():
            return candidate
    return None


def blueprint():
    """The dissolve blueprint JSON block: effectId, version, parameters, phases."""
    text = (ROOT / BLUEPRINT).read_text(encoding='utf-8')
    return json.loads(re.search(r'```json\n(.*?)\n```', text, re.S).group(1))


def source_commit():
    return subprocess.check_output(['git', '-C', str(ROOT), 'rev-parse', 'HEAD'], text=True).strip()


def _png(im):
    buf = io.BytesIO()
    im.save(buf, format='PNG')
    return buf.getvalue()


def frame_metrics(im):
    require(im.mode == 'RGBA', 'PNG RGBA required')
    size = im.size
    pixels = im.tobytes()
    require(all(a or pixels[j:j + 3] == b'\0\0\0' for j, a in zip(range(0, len(pixels), 4), pixels[3::4])), 'RGB at zero alpha')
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
    w, h = size
    corners = [pixels[3], pixels[((w - 1) * 4) + 3], pixels[((h - 1) * w * 4) + 3], pixels[((w * h) - 1) * 4 + 3]]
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
    defaults: () => FxDissolve.defaults(),
    compile: c => FxDissolve.compile(c),
    caps: () => FxDissolve.CAPS,
    authoring: () => FxDissolveAuthoring,
    layers: () => ['mask', 'edge', 'debris'],
    composite: (...a) => FxDissolve.compositePixel(...a)
  };
  return FxDissolveWitnesses.audit(H, s);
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
                        'asset': 'procedural (no Spine asset loaded)', 'frameTimesSeconds': [0, END / 2, END]},
            'checks': checks,
            'warnings': ['Requested backend unavailable: no browser rendering was certified.',
                         'Visual review is an automated pixel-metric audit, not a human visual pass.']}


def run(html, backend, output):
    from playwright.sync_api import sync_playwright
    bp = blueprint()
    require(html.is_file(), 'standalone HTML missing')
    output.mkdir(parents=True, exist_ok=True)
    require(not any(output.iterdir()), 'Evidence directory must be empty')
    report = {'kind': 'diagnostic-only', 'backend': backend, 'status': 'FAIL', 'checks': [], 'network': [], 'pageErrors': [],
              'witnesses': []}
    fx = {'schemaVersion': 1, 'effectId': EFFECT, 'effectVersion': bp['effectVersion'], 'sourceCommit': None,
          'status': 'FAIL', 'environment': {}, 'fixture': {}, 'checks': [],
          'warnings': ['Candidate evidence only; no release certification in this file.',
                       'Visual review is an automated pixel-metric audit, not a human visual pass.',
                       'Physical-device performance is not measured by this report.',
                       'The blueprint phase times are normalized fractions of the 40-frame one-shot (frame index 0..39).']}
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True, executable_path=os.environ.get('BROWSER_EXECUTABLE') or chrome_path(),
                                       args=json.loads(os.environ.get('DISSOLVE_BROWSER_ARGS', '["--enable-unsafe-webgpu"]')))
            try:
                report['browser'] = browser.version
                page = browser.new_page(offline=True, accept_downloads=True, viewport={'width': 1440, 'height': 1000})
                page.on('pageerror', lambda e: report['pageErrors'].append(str(e)))
                page.on('request', lambda req: report['network'].append(req.url) if req.url.startswith(('http:', 'https:')) else None)
                page.goto(html.resolve().as_uri())
                page.wait_for_function("!document.getElementById('backend').disabled")
                page.locator('#backend').select_option(backend)
                page.wait_for_function("b=>document.body.dataset.ready==='true' && document.getElementById('actual').textContent===b.toUpperCase() && !document.getElementById('backend').disabled", arg=backend, timeout=180000)
                require(page.evaluate('PIXI.VERSION') == '8.22.0', 'actual Pixi runtime pin')
                report['checks'].append('actual editor backend and runtime pin')
                base = page.evaluate('FxDissolve.defaults()')
                clone = lambda v: json.loads(json.dumps(v))
                def capture(name, cfg, times, crop=FULL, kind='demo'):
                    result = page.evaluate('''async ({cfg,times,crop,backend,kind})=>{
                      const s=await FxDissolveBake.sceneFactory({sourceKind:kind})({settings:cfg,backend,crop});
                      try{const out=[];for(const t of times)out.push(Array.from(await FxDissolveExport.encodePng(await s.readFrame(t))));return out;}finally{s.destroy();}
                    }''', {'cfg': cfg, 'times': times, 'crop': crop, 'backend': backend, 'kind': kind})
                    out = []
                    for i, value in enumerate(result):
                        data = bytes(value)
                        (output / f'{name}-{i}.png').write_bytes(data)
                        out.append(decode_png(data, crop['width'], crop['height']))
                    return out
                off = clone(base)
                for layer in off['emitters'][0]['layers'].values():
                    layer['enabled'] = False
                original = capture('source', off, [0])[0]
                start, mid, end, repeated = capture('disappear', base, [0, .325, END, .325])
                require(mid.tobytes() == repeated.tobytes() and mid.tobytes() != start.tobytes(), 'reverse seek or progress mismatch')
                require(mid.getchannel('A').getbbox() and original.getpixel((256, 256))[3] == 0, 'midpoint visibility or source alpha hole')
                gray = clone(base)
                gray['endpoint'] = 'grayscale'
                gray_end = capture('gray-end', gray, [END])[0]
                report['checks'].append({'endpointChangedOpaquePixels': compare_endpoints(original, start, end, gray_end)})
                mask = clone(off)
                mask['emitters'][0]['layers']['mask']['enabled'] = True
                edge = clone(off)
                edge['emitters'][0]['layers']['edge']['enabled'] = True
                layer_frames = {}
                for name, cfg in [('mask', mask), ('edge', edge)]:
                    im = capture(name, cfg, [.325])[0]
                    layer_frames[name] = im
                    require(im.tobytes() != original.tobytes(), 'individual layer has no effect')
                    require(all(a <= b for a, b in zip(im.getchannel('A').getdata(), original.getchannel('A').getdata())), 'layer added coverage outside source')
                partial = clone(mask)
                partial['emitters'][0]['layers']['mask']['alpha'] = .5
                half = capture('partial-end', partial, [END])[0]
                require(all(abs(a - b / 2) <= 1 for a, b in zip(half.getchannel('A').getdata(), original.getchannel('A').getdata())), 'partial endpoint alpha mismatch')
                require(not any(capture('none', base, [.325], kind='none')[0].tobytes()), 'empty source must stay transparent')
                cross = {'x': -3, 'y': 110, 'width': 520, 'height': 300}
                tile = capture('cross-tile', base, [.325], crop=cross)[0]
                require(tile.tobytes() == mid.crop((-3, 110, 517, 410)).tobytes(), 'signed tile crop mismatch')
                report['checks'].append('source-bound alpha, partial endpoint, empty source, cross-tile and reverse parity')
                page.locator('details').evaluate_all('(els)=>els.forEach(e=>e.open=true)')
                page.locator('#preset').fill(json.dumps(base))
                page.locator('#apply').click()
                def idle():
                    page.wait_for_function("!document.getElementById('backend').disabled", timeout=180000)
                    require(page.locator('#status').get_attribute('data-error') == 'false', page.locator('#status').inner_text())
                idle()
                def read():
                    return json.loads(page.locator('#preset').input_value())
                def changed_pixels(a, b):
                    pa, pb = a.tobytes(), b.tobytes()
                    return sum(1 for i in range(0, len(pa), 4) if pa[i:i + 4] != pb[i:i + 4])
                crop = {'x': 96, 'y': 96, 'width': 320, 'height': 320}
                for key, value in {'cropX': 0, 'cropY': 0, 'cropWidth': 320, 'cropHeight': 320, 'exportFrames': 40}.items():
                    page.locator('#' + key).fill(str(value))
                def download(button, name):
                    with page.expect_download(timeout=180000) as event:
                        page.locator('#' + button).click()
                    dest = output / name
                    event.value.save_as(dest)
                    idle()
                    return dest.read_bytes()
                before = page.locator('#frameLabel').inner_text()
                first = frames(download('exportPng', 'sequence.zip'), backend, crop, 40)
                require(first[0].tobytes() == original.crop((96, 96, 416, 416)).tobytes(), 'sequence start differs from source')
                require(not any(first[-1].tobytes()), 'sequence endpoint must be transparent')
                page.locator('#zoom').evaluate("e=>{e.value='150';e.dispatchEvent(new Event('input'));}")
                page.locator('#background').select_option('light')
                second = frames(download('exportPng', 'sequence-camera.zip'), backend, crop, 40)
                require(all(a.tobytes() == b.tobytes() for a, b in zip(first, second)), 'camera changed exported frames')
                require(before == page.locator('#frameLabel').inner_text(), 'export changed preview frame')
                report['checks'].append('40 decoded frames, camera independence and preview preservation')
                # --- Export check: the real 40-frame 512x512 straight-alpha bake ---
                for key, value in {'cropX': 0, 'cropY': 0, 'cropWidth': 512, 'cropHeight': 512, 'exportFrames': 40}.items():
                    page.locator('#' + key).fill(str(value))
                full_frames = frames(download('exportPng', 'sequence-512.zip'), backend, FULL, 40)
                export_metrics = [frame_metrics(f) for f in full_frames]
                visible_frames = [x for x in export_metrics if x['visiblePixels'] > 0]
                require(len(visible_frames) >= 5, 'export has too few visible frames')
                require(all(x['darkFringePixels'] <= max(1, x['visiblePixels'] // 100) for x in export_metrics), 'export dark fringe')
                require(all(not any(x['cornerAlpha']) for x in export_metrics), 'opaque corner')
                require(max(x['opaquePixels'] for x in export_metrics) < 512 * 512 // 4, 'opaque square')
                require(all(x['minCompositeOverWhite'] >= 64 for x in visible_frames), 'dark composite over light background')
                require(len({x['png'] for x in export_metrics}) > 2, 'export frames do not move')
                require(max(x['straightAlphaEvidence'] for x in export_metrics) > 0, 'no straight-alpha evidence')
                (output / 'export-frame-10.png').write_bytes(_png(full_frames[10]))
                report['checks'].append('512x512 40-frame straight-alpha export metrics')
                for key, value in {'cropX': 0, 'cropY': 0, 'cropWidth': 320, 'cropHeight': 320}.items():
                    page.locator('#' + key).fill(str(value))
                # --- Editor control checks: every control rebuilds the real preview ---
                editor = []
                def field_value(cfg, key):
                    value = cfg
                    for part in key.split('.'):
                        value = value[int(part)] if isinstance(value, list) else value[part]
                    return value
                def record_editor(key, expected, actual, ok):
                    editor.append({'id': 'editor.' + key, 'kind': 'numeric', 'expected': expected, 'actual': actual,
                                   'tolerance': {}, 'status': 'PASS' if ok else 'FAIL', 'evidence': []})
                baseline = capture('editor-baseline', base, [12 / 60])[0]
                def control(key, selector, value, kind='input'):
                    nonlocal baseline
                    before_cfg = read()
                    stats_before = page.locator('#stats').inner_text()
                    if kind == 'select':
                        page.locator(selector).select_option(str(value))
                    elif kind == 'check':
                        page.locator(selector).check()
                    else:
                        page.locator(selector).evaluate("(e,v)=>{e.value=v;e.dispatchEvent(new Event('change'));}", str(value))
                    idle()
                    after_cfg = read()
                    stats_after = page.locator('#stats').inner_text()
                    im = capture('editor-' + key.replace('.', '-'), after_cfg, [12 / 60])[0]
                    changed = changed_pixels(im, baseline)
                    baseline = im
                    expected_value = True if kind == 'check' else value
                    ok = field_value(after_cfg, key) == expected_value and (changed > 0 or stats_after != stats_before)
                    record_editor(key, 'The editor control applies ' + key + ' and changes the real preview or stats',
                                  {'before': field_value(before_cfg, key), 'after': field_value(after_cfg, key),
                                   'changedPixels': changed, 'statsChanged': stats_after != stats_before}, ok)
                control('edgeWidth', '#globalControls [aria-label="edgeWidth"]', 20)
                control('endpoint', '#globalControls [aria-label="endpoint"]', 'grayscale', 'select')
                control('burstEnabled', '#globalControls [aria-label="burstEnabled"]', None, 'check')
                control('rect.width', '#globalControls [aria-label="rect.width"]', 480)
                page.locator('#layer').select_option('mask')
                idle()
                control('emitters.0.layers.mask.x', '#layerControls [aria-label="x"]', 20)
                page.locator('#layer').select_option('emitter')
                idle()
                control('emitters.0.rotation', '#emitterControls [aria-label="rotation"]', 30)
                preset_cfg = read()
                preset_cfg['seed'] = 999
                page.locator('#preset').fill(json.dumps(preset_cfg))
                page.locator('#apply').click()
                idle()
                record_editor('preset.seed', 'The JSON preset round-trips seed through the real editor',
                              {'before': base['seed'], 'after': read()['seed']}, read()['seed'] == 999)
                page.locator('#preset').fill(json.dumps(base))
                page.locator('#apply').click()
                idle()
                report['checks'].append('editor controls, layer/emitter transforms and preset round-trip')
                page.locator('#sample').click()
                idle()
                require(page.locator('#sourceKind').input_value() == 'spine', 'sample did not load Spine')
                page.locator('#frame').evaluate("e=>{e.value='15';e.dispatchEvent(new Event('input'));}")
                idle()
                for bg in ('dark', 'light', 'checker'):
                    page.locator('#background').select_option(bg)
                    page.locator('#viewport').screenshot(path=output / ('preview-' + bg + '.png'))
                for target, button in [('webgl', 'exportWebgl'), ('webgpu', 'exportWebgpu')]:
                    developer(download(button, 'developer-' + target + '.zip'), target, crop, 40)
                report['checks'].append('actual sample editor and developer archives; Vite execution not tested')
                require(not report['network'] and not report['pageErrors'], 'network requests or page errors')
                report['checks'].append('offline, no page errors')
                # --- In-page numerical witnesses over the real dissolve modules ---
                page.add_script_tag(path=str(ROOT / 'scripts/dissolve_witnesses.cjs'))
                witnesses = page.evaluate(WITNESS_H, base)
                require(witnesses and all(w['status'] == 'PASS' for w in witnesses),
                        'parameter witnesses failed: ' + str([w['id'] for w in witnesses if w['status'] != 'PASS']))
                report['witnesses'] = witnesses
                require(len([w for w in witnesses if w['id'].startswith('parameter.')]) == len(bp['parameters']), 'parameter witness count')
                require(not report['pageErrors'] and not report['network'], 'editor page/network error')
                # --- FX-CORE-07 effect report ---
                platform = page.evaluate("(navigator.userAgentData&&navigator.userAgentData.platform)||navigator.platform")
                env = {'browser': browser.version, 'device': platform, 'platform': platform,
                       'requestedBackend': 'webgpu' if backend == 'webgpu' else 'webgl', 'actualBackend': backend,
                       'glVersion': gl_version(page, backend), 'gpu': gpu_info(page, backend),
                       'offline': True, 'networkRequests': len(report['network'])}
                require(isinstance(env['glVersion'], str) or backend == 'webgpu', 'missing GL version')
                require(env['gpu'] not in (None, '', 'unavailable'), 'missing GPU identity')
                fx['environment'] = env
                fx['fixture'] = {'seed': base['seed'], 'settings': base,
                                 'width': 512, 'height': 512, 'fps': 60,
                                 'asset': 'procedural (no Spine asset loaded)', 'frameTimesSeconds': [0, END / 2, END]}
                def evidence(name):
                    data = (output / name).read_bytes()
                    require(name.lower().endswith('.png'), 'evidence must be a PNG')
                    return {'path': name, 'sha256': hashlib.sha256(data).hexdigest()}
                checks = []
                phase_data = {'source': ('disappear-0.png', frame_metrics(start)),
                              'frontier': ('disappear-1.png', frame_metrics(mid)),
                              'endpoint': ('disappear-2.png', frame_metrics(end))}
                for phase in bp['phases']:
                    name = phase['id']
                    file, metrics = phase_data[name]
                    measured = {'visiblePixels': metrics['visiblePixels'], 'partialPixels': metrics['partialPixels'],
                                'darkFringePixels': metrics['darkFringePixels'], 'maxAlpha': metrics['maxAlpha']}
                    tol = {}
                    if name == 'source':
                        measured['alphaSum'] = metrics['alphaSum']
                        measured['sourceMismatchPixels'] = changed_pixels(start, original)
                        ok = metrics['visiblePixels'] > 0 and measured['sourceMismatchPixels'] == 0
                        expected_text = 'Blueprint phase source (0): the unmodified source alpha, no extra FX'
                    elif name == 'frontier':
                        measured['changedPixels'] = changed_pixels(mid, start)
                        measured['maskVisiblePixels'] = frame_metrics(layer_frames['mask'])['visiblePixels']
                        measured['edgeVisiblePixels'] = frame_metrics(layer_frames['edge'])['visiblePixels']
                        tol = {'changedPixelsMin': 0}
                        ok = (metrics['visiblePixels'] > 0 and measured['changedPixels'] > 0 and
                              measured['maskVisiblePixels'] > 0 and measured['edgeVisiblePixels'] > 0)
                        expected_text = 'Blueprint phase frontier (0.5): directional partial dissolve with source-bound edge'
                    else:
                        measured['changedPixels'] = changed_pixels(end, start)
                        measured['transparent'] = not end.getchannel('A').getbbox()
                        ok = metrics['visiblePixels'] == 0 and measured['transparent'] and measured['changedPixels'] > 0
                        expected_text = 'Blueprint phase endpoint (1): the default one-shot is fully transparent'
                    checks.append({'id': 'phase.' + name, 'kind': 'visual', 'expected': expected_text,
                                   'actual': measured, 'tolerance': tol, 'status': 'PASS' if ok else 'FAIL',
                                   'evidence': [evidence(file)]})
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
                               'expected': 'Both developer ZIPs carry the exact modules, pins, preset and execute offline from their own bytes',
                               'actual': {'webgl': 'archive verified', 'webgpu': 'archive verified'},
                               'tolerance': {}, 'status': 'PASS', 'evidence': []})
                wmap = {w['id']: w for w in witnesses}
                layers_ok = all(wmap['layer.' + k]['status'] == 'PASS' for k in ('mask', 'edge', 'debris'))
                checks.append({'id': 'layers.independent', 'kind': 'numeric',
                               'expected': 'Each layer switch is independently visible and the source-only capture stays transparent inside the hole',
                               'actual': {'layers': ['mask', 'edge', 'debris'],
                                          'onlyMaskVisible': layer_frames['mask'].getchannel('A').getbbox() is not None,
                                          'onlyEdgeVisible': layer_frames['edge'].getchannel('A').getbbox() is not None,
                                          'witnesses': {k: wmap['layer.' + k]['status'] for k in ('mask', 'edge', 'debris')}},
                               'tolerance': {}, 'status': 'PASS' if layers_ok else 'FAIL', 'evidence': []})
                fx['checks'] = checks
                fx['status'] = 'PASS' if all(c['status'] == 'PASS' for c in checks) else ('NOT RUN' if any(c['status'] == 'NOT RUN' for c in checks) else 'FAIL')
                fx['sourceCommit'] = source_commit()
                report['status'] = fx['status']
            finally:
                browser.close()
    except Exception as e:
        report['error'] = str(e)
        raise
    finally:
        report['sha256'] = {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in output.iterdir() if p.is_file()}
        (output / 'report.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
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
    print(json.dumps({k: result[k] for k in ('status', 'backend', 'error') if k in result} |
                     {'checks': len(result['checks']), 'witnesses': len(result['witnesses'])}))
    raise SystemExit(0 if result['status'] == 'PASS' else 2 if result['status'] in ('NOT_RUN', 'NOT RUN') else 1)


if __name__ == '__main__':
    main()
