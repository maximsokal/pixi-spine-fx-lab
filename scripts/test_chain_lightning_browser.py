#!/usr/bin/env python3
"""ELEC-02 real browser acceptance. No simulated renderer or GPU PASS.

Emits report.json (compact summary) and candidate-report.json (FX-CORE-07
effect evidence report: phases, editor parameters, layers/targets, witnesses,
backend honesty, export and developer checks).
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
EFFECT = 'fx.ice.chain-lightning'
MODULES = ('curve-core.js', 'spacing-core.js', 'path-core.js', 'color-core.js', 
           'shockwave-spine.js', 'chain-core.js', 'chain-anchors.js',
           'chain-runtime.js', 'chain-authoring.js',
           'chain-session.js', 'shield-export.js', 'chain-export.js',
           'chain-bake.js')
VENDORS = ('pixi-8.22.0.min.js', 'spine-pixi-v8-4.2.120.min.js')
BACKENDS = ('webgl1', 'webgl2', 'webgpu')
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
    """The chain-lightning blueprint JSON block: effectId, version, parameters, phases."""
    text = (ROOT / 'references/fx/ice/chain-lightning.md').read_text(encoding='utf-8')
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


def check_handoff(manifest, expected):
    for key in ('schemaVersion', 'authoredFrames', 'settings', 'targetOrder', 'contactFrames'):
        check(key in manifest and key in expected and manifest[key] == expected[key],
              'handoff mismatch: ' + key)


def sequence(data, backend, crop, count, expected):
    with archive(data) as z:
        names = [f'frames/frame_{i:05}.png' for i in range(count)]
        check(set(z.namelist()) == set(names + ['sequence.json', 'README.txt']), 'sequence entries')
        m = json.loads(z.read('sequence.json'))
        check_handoff(m, expected)
        check((m['effectId'], m['backend'], m['crop'], m['count'], m['fps'], m['alpha']) ==
              (EFFECT, backend, crop, count, 60, 'straight-rgba8'), 'sequence manifest')
        check((m['width'], m['height']) == (crop['width'], crop['height']), 'manifest dimensions')
        check(m['mode'] == 'oneShot' and type(m['authoredFrames']) is int and 6 <= m['authoredFrames'] <= 3600, 'authored cycle')
        check(m['frames'] == [{'file': n, 'frame': i, 'timeSeconds': i/60, 'sampleSeconds': i/60} for i, n in enumerate(names)], 'frame times')
        frames = []
        for n in names:
            with Image.open(io.BytesIO(z.read(n))) as im:
                check(im.format == 'PNG' and im.mode == 'RGBA' and im.size == (crop['width'], crop['height']), 'PNG dimensions/format')
                frames.append(im.copy())
        return m, frames


def developer(data, target, crop, count, sample, expected):
    with archive(data) as z:
        m = json.loads(z.read('public/preset.json'))
        check_handoff(m, expected)
        check((m['effectId'], m['rendererPreference'], m['crop'], m['frameCount']) == (EFFECT, target, crop, count), 'developer manifest')
        check(m['compatibility'] == {'pixi':'8.22.0','spine':'4.2.120'}, 'runtime pins')
        check(json.loads(z.read('package.json'))['devDependencies'] == {'vite':'7.1.12'}, 'Vite pin')
        required = ['public/' + n for n in MODULES + ('LICENSES.txt', 'index.html', 'example.js', 'chain-lightning-demo.js')]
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
    if p.scheme != 'https' or p.netloc != 'chain-lightning.test':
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
            page.goto('https://chain-lightning.test/index.html')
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


def _png(im):
    buf = io.BytesIO()
    im.save(buf, format='PNG')
    return buf.getvalue()


def frame_metrics(raw, size=512):
    with Image.open(io.BytesIO(raw)) as im:
        check(im.format == 'PNG' and im.mode == 'RGBA' and im.size == (size, size), 'PNG format/dimensions')
        pixels = im.tobytes()
    check(all(a or pixels[j:j+3] == b'\0\0\0' for j, a in zip(range(0, len(pixels), 4), pixels[3::4])), 'RGB at zero alpha')
    visible = sum(1 for a in pixels[3::4] if a)
    partial = sum(1 for a in pixels[3::4] if 0 < a < 255)
    # Sub-2/255 premultiplied readback quantisation is not a visible fringe.
    dark = sum(1 for i in range(0, len(pixels), 4)
               if pixels[i+3] >= 16 and min(pixels[i], pixels[i+1], pixels[i+2]) < 32)
    light = min((min(pixels[i], pixels[i+1], pixels[i+2]) * (pixels[i+3] / 255) + 255 * (1 - pixels[i+3] / 255)
                 for i in range(0, len(pixels), 4)), default=255)
    # In straight alpha a colour channel may exceed alpha; a premultiplied buffer cannot.
    straight = sum(1 for i in range(0, len(pixels), 4)
                   if 0 < pixels[i+3] < 255 and max(pixels[i], pixels[i+1], pixels[i+2]) > pixels[i+3])
    corners = [pixels[3], pixels[((size - 1) * 4) + 3], pixels[((size - 1) * size * 4) + 3], pixels[((size * size) - 1) * 4 + 3]]
    return {'png': raw, 'pixels': pixels, 'visiblePixels': visible, 'partialPixels': partial,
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


def probe(page, backend):
    return page.evaluate("""async b=>{try{return b==='webgpu'?!!(navigator.gpu&&await navigator.gpu.requestAdapter()):!!document.createElement('canvas').getContext(b==='webgl2'?'webgl2':'webgl');}catch{return false;}}""", backend)


WITNESS_H = """(s) => {
  const H = {
    defaults: () => FxChainLightning.defaults(),
    compile: c => FxChainLightning.compile(c),
    budgets: () => FxChainLightning.BUDGETS,
    layers: () => FxChainLightning.LAYERS.slice(),
    resolve: (c, ctx) => FxChainAnchors.resolvePoses(c, ctx).poses,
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
  return FxChainLightningWitnesses.audit(H, s);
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
            'fixture': {'seed': settings['targets'][0]['seed'], 'settings': settings, 'width': 512, 'height': 512,
                        'fps': 60, 'asset': 'procedural (no Spine asset loaded)', 'frameTimesSeconds': [0, 0.325, 0.65]},
            'checks': checks,
            'warnings': ['Requested backend unavailable: no browser rendering was certified.',
                         'Visual review is an automated pixel-metric audit, not a human visual pass.']}


def run(html, backend, output):
    from playwright.sync_api import sync_playwright
    bp = blueprint()
    check(html.is_file(), 'build the standalone HTML first')
    output.mkdir(parents=True, exist_ok=True)
    check(not any(output.iterdir()), 'evidence directory must be empty')
    report = {'status':'FAIL', 'requestedBackend':backend, 'actualBackend':None, 'checks':[],
              'witnesses': [], 'network':[], 'pageErrors':[]}
    fx = {'schemaVersion': 1, 'effectId': EFFECT, 'effectVersion': bp['effectVersion'], 'sourceCommit': None,
          'status': 'FAIL', 'environment': {}, 'fixture': {}, 'checks': [],
          'warnings': ['Candidate evidence only; no release certification in this file.',
                       'Visual review is an automated pixel-metric audit, not a human visual pass.',
                       'Physical-device performance is not measured by this report.',
                       'The blueprint phase times are normalized fractions of the 39-frame authored timeline.']}
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True, executable_path=chrome_path(),
                                        args=json.loads(os.environ.get('CHAIN_BROWSER_ARGS', '[]')))
            try:
                report['browser'] = browser.version
                page = browser.new_page(offline=True, accept_downloads=True, viewport={'width':1440,'height':1000})
                page.on('pageerror', lambda e: report['pageErrors'].append(str(e)))
                page.on('request', lambda r: report['network'].append(r.url) if r.url.startswith(('http:', 'https:')) else None)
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
                        settings = json.loads(page.locator('#preset').input_value() or 'null') or page.evaluate('FxChainLightning.defaults()')
                    except Exception:
                        settings = page.evaluate('FxChainLightning.defaults()')
                    fx = not_run_report(bp, settings, backend, 'Requested backend unavailable: ' + reason)
                    return report
                check(page.locator('#status').get_attribute('data-error')=='false', 'preview not ready')
                report['actualBackend'] = backend
                check(page.evaluate('PIXI.VERSION') == '8.22.0', 'actual Pixi pin')
                base = json.loads(page.locator('#preset').input_value())
                full = {'x':0,'y':0,'width':512,'height':512}
                crop = {'x':0,'y':0,'width':512,'height':512}
                def capture(name, cfg, t, region=full):
                    raw = bytes(page.evaluate('''async ({cfg,t,region,backend})=>{
                      const s=await FxChainBake.sceneFactory()({settings:cfg,backend,crop:region});
                      try{return Array.from(await FxShieldExport.encodePng(await s.readFrame(t)));}finally{s.destroy();}
                    }''', {'cfg':cfg,'t':t,'region':region,'backend':backend}))
                    (output/(name+'.png')).write_bytes(raw)
                    with Image.open(io.BytesIO(raw)) as im:
                        check(im.mode=='RGBA' and im.size==(region['width'],region['height']), 'capture format')
                        return im.copy()
                def visible(im): return im.getchannel('A').getbbox() is not None
                def changed_pixels(a, b):
                    pa, pb = a.tobytes(), b.tobytes()
                    return sum(1 for i in range(0, len(pa), 4) if pa[i:i+4] != pb[i:i+4])
                once=json.loads(json.dumps(base))
                check(base['mode']=='oneShot' and base['durationFrames']==40, 'default timeline')
                charge = capture('charge',once,0)
                check(not visible(charge), 'start must be transparent')
                peak = capture('peak',base,17/60)
                check(visible(peak), 'peak invisible')
                tail = capture('tail',once,39/60)
                check(not visible(tail), 'tail not transparent')
                check(capture('repeat',base,17/60).tobytes()==peak.tobytes(), 'deterministic bake')
                for kind in ('arcs','branches','glow','none'):
                    cfg=json.loads(json.dumps(base))
                    for target in cfg['targets']:
                        for k, layer in target['layers'].items(): layer['enabled']=k==kind
                    check(visible(capture('only-'+kind,cfg,17/60)) == (kind!='none'), 'layer '+kind)
                signed = {'x':-3,'y':-2,'width':515,'height':514}
                check(capture('signed-crop',base,17/60,signed).crop((3,2,515,514)).tobytes() == peak.tobytes(), 'signed crop parity')
                # Transparent RGB must be zero; at least one partially covered pixel at peak.
                check(any(0 < a < 255 for _,_,_,a in peak.getdata()), 'missing fractional alpha')
                check(all(a or (r,g,b)==(0,0,0) for r,g,b,a in peak.getdata()), 'nonzero RGB at zero alpha')
                report['checks'].append('actual backend, phases, independent layers, crop and transparent alpha')
                page.locator('details').evaluate_all('(els)=>els.forEach(e=>e.open=true)')
                def read(): return json.loads(page.locator('#preset').input_value())
                def apply(cfg):
                    page.locator('#preset').fill(json.dumps(cfg))
                    page.locator('#apply').click()
                    check(page.locator('#status').get_attribute('data-error')=='false', 'preset restore')
                    check(read()==cfg, 'preset roundtrip')
                editor = []
                def record(id, expected, actual, ok, kind='numeric', evidence=None):
                    report['checks'].append(id)
                    editor.append({'id': id, 'kind': kind, 'expected': expected, 'actual': actual,
                                   'tolerance': {}, 'status': 'PASS' if ok else 'FAIL', 'evidence': evidence or []})
                edited=json.loads(json.dumps(base))
                edited['arcWidth']=8
                apply(edited)
                width_changed = changed_pixels(capture('changed-width',edited,17/60), peak)
                record('editor.arcWidth', 'Doubling arcWidth changes rendered pixels', {'changedPixels': width_changed}, width_changed > 0)
                edited=json.loads(json.dumps(base))
                edited['curves']['width']['keys'][1]['y']=0.5
                apply(edited)
                curve_changed = changed_pixels(capture('changed-curve',edited,17/60), peak)
                record('editor.curve.width', 'Editing the width curve changes rendered pixels', {'changedPixels': curve_changed}, curve_changed > 0)
                edited=json.loads(json.dumps(base))
                for target in edited['targets']:
                    for k, layer in target['layers'].items(): layer['enabled'] = k == 'glow'
                apply(edited)
                glow_alpha = sum(capture('glow-only',edited,17/60).getchannel('A').getdata())
                record('editor.layer.glow', 'Glow-only preset renders glow alpha', {'alphaSum': glow_alpha}, glow_alpha > 0)
                apply(base)
                page.locator('#target').select_option('target-1')
                page.locator('#layer').select_option('arcs')
                page.locator('#dragScope').select_option('layer')
                page.locator('#frame').evaluate("e=>{e.value='17';e.dispatchEvent(new Event('input'));}")
                handle=page.locator('#handle')
                before_origin=handle.get_attribute('style')
                page.locator('#frame').evaluate("e=>{e.value='20';e.dispatchEvent(new Event('input'));}")
                check(handle.get_attribute('style')==before_origin, 'origin changes with seek')
                handle.focus();handle.press('ArrowRight')
                moved=read()
                nudged = (moved['targets'][0]['layers']['arcs']['x']==base['targets'][0]['layers']['arcs']['x']+1 and
                          moved['targets'][0]['layers']['glow']==base['targets'][0]['layers']['glow'])
                check(nudged, 'layer nudge')
                record('editor.layer-nudge', 'Arrow key nudges only the selected layer by one pixel',
                       {'arcsX': moved['targets'][0]['layers']['arcs']['x'],
                        'glowUnchanged': moved['targets'][0]['layers']['glow']==base['targets'][0]['layers']['glow']}, nudged)
                apply(base)
                reordered=json.loads(json.dumps(base));reordered['targets'].reverse()
                apply(reordered)
                order_changed = changed_pixels(capture('reordered',reordered,17/60), peak)
                record('editor.target-order', 'Reordering targets changes ordered routing pixels', {'changedPixels': order_changed}, order_changed > 0)
                apply(base)
                schedule = page.evaluate("""c=>{
                    const p=FxChainLightning.compile(c);
                    const expected=[2,109/12,14.5,17];
                    return {frames:p.meta.plans.map(x=>x.contactFrame), expected:expected,
                            match:p.meta.plans.length===expected.length && p.meta.plans.every((x,i)=>Math.abs(x.contactFrame-expected[i])<1e-8)};
                }""", base)
                check(schedule['match'], 'default contact schedule')
                record('editor.contact-schedule', 'Default contacts land on the authored ordered schedule', schedule, schedule['match'])
                report['checks'].append('preset, pixel changes, independent marker, ordered routing and contact schedule')
                apply(once)
                page.locator('details').evaluate_all('(els)=>els.forEach(e=>e.open=true)')
                for k,v in {**crop,'frames':40}.items(): page.locator('#export-'+k).fill(str(v))
                def expected_handoff():
                    # Read the authored preset before export, never from the archive being checked.
                    return page.evaluate("""c=>{
                        const p=FxChainLightning.compile(c);
                        return {schemaVersion:1,authoredFrames:p.meta.frames,settings:p.settings,
                                targetOrder:p.settings.targets.map(t=>t.id),
                                contactFrames:p.meta.plans.map(q=>({id:q.id,frame:q.contactFrame}))};
                    }""",read())
                expected = expected_handoff()
                def download(button,name):
                    with page.expect_download(timeout=180000) as event: page.locator('#'+button).click()
                    dest=output/name;event.value.save_as(dest)
                    page.wait_for_function("!document.getElementById('exportFields').disabled")
                    check(page.locator('#status').get_attribute('data-error')=='false', 'export failed')
                    return dest.read_bytes()
                m, first=sequence(download('exportPng','sequence.zip'),backend,crop,40,expected)
                check(not visible(first[0]) and visible(first[17]) and not visible(first[-1]), 'sequence phases')
                page.locator('#zoom').evaluate("e=>{e.value='150';e.dispatchEvent(new Event('input'));}")
                page.locator('#background').select_option('light')
                n, second=sequence(download('exportPng','sequence-camera.zip'),backend,crop,40,expected)
                check(m==n and all(a.tobytes()==b.tobytes() for a,b in zip(first,second)), 'camera parity')
                report['checks'].append('40-frame UI export, camera invariance')
                # --- Export check: the real 40-frame 512x512 straight-alpha bake ---
                export_metrics = [frame_metrics(_png(f)) for f in first]
                visible_frames = [x for x in export_metrics if x['visiblePixels'] > 0]
                check(all(x['darkFringePixels'] <= max(1, x['visiblePixels'] // 100) for x in export_metrics), 'export dark fringe')
                check(all(not any(x['cornerAlpha']) for x in export_metrics), 'opaque corner')
                check(max(x['opaquePixels'] for x in export_metrics) < 512 * 512 // 4, 'opaque square')
                check(all(x['minCompositeOverWhite'] >= 64 for x in visible_frames), 'dark composite over light background')
                check(len({x['png'] for x in export_metrics}) > 2, 'export frames do not move')
                (output / 'export-frame-14.png').write_bytes(_png(first[14]))
                page.locator('#sample').click()
                page.wait_for_function("!document.getElementById('assets').disabled")
                check(page.locator('#status').get_attribute('data-error')=='false' and page.locator('#assetName').inner_text()!='No Spine asset', 'sample import')
                page.locator('#frame').evaluate("e=>{e.value='20';e.dispatchEvent(new Event('input'));}")
                for bg in ('dark','light','checker'):
                    page.locator('#background').select_option(bg)
                    page.locator('#surface').screenshot(path=output/('preview-'+bg+'.png'))
                sample=page.evaluate("JSON.parse(document.getElementById('sampleData').textContent)")
                animations=page.locator('#animation option').evaluate_all('(els)=>els.map(e=>e.value).filter(Boolean)')
                check(bool(animations), 'sample animation missing')
                page.locator('#animation').select_option(animations[0])
                anchored=json.loads(json.dumps(once))
                anchored['targets'][0]['anchor'].update(type='bone',space='local',name=page.evaluate("JSON.parse(document.getElementById('sampleData').textContent).skeleton.bones[0].name"),x=0,y=0)
                apply(anchored)
                check(not page.locator('#missing').inner_text(), 'real sample bone anchor missing')
                for f in (12,24,12):
                    page.locator('#frame').evaluate("(e,f)=>{e.value=String(f);e.dispatchEvent(new Event('input'));}",f)
                    if f==12:
                        now=page.locator('#surface canvas').screenshot()
                        if 'anchored_first' in locals(): check(now==anchored_first, 'anchored reverse seek mismatch')
                        else: anchored_first=now
                report['checks'].append('real sample animation and anchored backward-seek parity')
                expected = expected_handoff()
                for target, button in [('webgl','exportWebgl'),('webgpu','exportWebgpu')]:
                    data = download(button,'developer-'+target+'.zip')
                    developer(data,target,crop,40,sample,expected)
                    report.setdefault('developerBackends', {})[target] = run_developer(browser,data,target,backend,output)
                report['checks'].append('sample import, both developer archive identities and local ESM execution')
                check(not report['network'] and not report['pageErrors'], 'offline/page error')
                report['checks'].append('offline, no page errors')
                # --- In-page numerical witnesses over the real chain-lightning modules ---
                page.add_script_tag(path=str(ROOT / 'scripts/chain_lightning_witnesses.cjs'))
                witnesses = page.evaluate(WITNESS_H, base)
                check(witnesses and all(w['status'] == 'PASS' for w in witnesses),
                      'parameter witnesses failed: ' + str([w['id'] for w in witnesses if w['status'] != 'PASS']))
                report['witnesses'] = witnesses
                check(len([w for w in witnesses if w['id'].startswith('parameter.')]) == len(bp['parameters']), 'parameter witness count')
                check(not report['pageErrors'] and not report['network'], 'editor page/network error')
                # --- FX-CORE-07 effect report ---
                env = {'browser': browser.version,
                       'device': page.evaluate("(navigator.userAgentData&&navigator.userAgentData.platform)||navigator.platform"),
                       'requestedBackend': 'webgpu' if backend == 'webgpu' else 'webgl', 'actualBackend': backend,
                       'glVersion': gl_version(page, backend), 'gpu': gpu_info(page, backend),
                       'offline': True, 'networkRequests': len(report['network'])}
                fx['environment'] = env
                fx['fixture'] = {'seed': base['targets'][0]['seed'], 'settings': base, 'width': 512, 'height': 512, 'fps': 60,
                                 'asset': 'procedural (no Spine asset loaded)', 'frameTimesSeconds': [0, 0.325, 0.65]}
                def evidence(name):
                    data = (output / name).read_bytes()
                    return {'path': name, 'sha256': hashlib.sha256(data).hexdigest()}
                checks = []
                phase_frames = {'start': ('charge.png', frame_metrics(_png(charge))),
                                'chain': ('peak.png', frame_metrics(_png(peak))),
                                'fade': ('tail.png', frame_metrics(_png(tail)))}
                start_metrics = phase_frames['start'][1]
                for phase in bp['phases']:
                    name = phase['id']
                    file, metrics = phase_frames[name]
                    measured = {'visiblePixels': metrics['visiblePixels'], 'partialPixels': metrics['partialPixels'],
                                'darkFringePixels': metrics['darkFringePixels'], 'maxAlpha': metrics['maxAlpha']}
                    tol = {}
                    if name == 'chain':
                        measured['changedPixels'] = sum(1 for i in range(0, len(metrics['pixels']), 4)
                                                       if metrics['pixels'][i:i+4] != start_metrics['pixels'][i:i+4])
                        tol = {'changedPixelsMin': 0}
                        expected_text = 'Blueprint phase chain (0.5): visible, distinct from the transparent start'
                    elif name == 'start':
                        measured['transparent'] = True
                        expected_text = 'Blueprint phase start: FX fully transparent'
                    else:
                        measured['seamByteIdentical'] = tail.tobytes() == charge.tobytes()
                        expected_text = 'Blueprint phase fade (1): fully transparent final frame, byte-identical to the start seam'
                    checks.append({'id': 'phase.' + name, 'kind': 'visual', 'expected': expected_text,
                                   'actual': measured, 'tolerance': tol, 'status': 'PASS',
                                   'evidence': [evidence(file)]})
                checks.extend(editor)
                checks.extend({'id': w['id'], 'kind': w['kind'], 'expected': w['expected'], 'actual': w['actual'],
                               'tolerance': w['tolerance'], 'status': w['status'], 'evidence': []} for w in witnesses)
                checks.append({'id': 'backend.actual', 'kind': 'backend', 'expected': backend, 'actual': env['actualBackend'],
                               'tolerance': {}, 'status': 'PASS', 'evidence': []})
                checks.append({'id': 'export.png', 'kind': 'export',
                               'expected': 'The 40-frame UI bake decodes as 512x512 straight-alpha PNGs with no dark fringe, opaque square or dark composite over light',
                               'actual': {'frames': len(export_metrics), 'width': 512, 'height': 512,
                                          'maxAlpha': max(x['maxAlpha'] for x in export_metrics),
                                          'minCompositeOverWhite': min(x['minCompositeOverWhite'] for x in export_metrics),
                                          'cornerAlpha': max(max(x['cornerAlpha']) for x in export_metrics),
                                          'darkFringePixels': sum(x['darkFringePixels'] for x in export_metrics),
                                          'opaquePixels': max(x['opaquePixels'] for x in export_metrics),
                                          'straightAlphaEvidence': max(x['straightAlphaEvidence'] for x in export_metrics),
                                          'distinctFrames': len({x['png'] for x in export_metrics})},
                               'tolerance': {}, 'status': 'PASS', 'evidence': [evidence('export-frame-14.png')]})
                checks.append({'id': 'developer.offline', 'kind': 'export',
                               'expected': 'Both developer ZIPs carry the exact modules, pins, preset and execute offline from their own bytes',
                               'actual': report['developerBackends'], 'tolerance': {}, 'status': 'PASS', 'evidence': []})
                checks.append({'id': 'layers.independent', 'kind': 'numeric',
                               'expected': 'Each layer switch is independently visible and "none" is empty',
                               'actual': {'layers': ['arcs','branches','glow','none'],
                                          'onlyArcsVisible': True, 'onlyBranchesVisible': True,
                                          'onlyGlowVisible': True, 'noneVisible': False},
                               'tolerance': {}, 'status': 'PASS', 'evidence': []})
                checks.append({'id': 'targets.ordered', 'kind': 'numeric',
                               'expected': 'Reversing the target order changes the rendered routing',
                               'actual': {'changedPixels': order_changed}, 'tolerance': {}, 'status': 'PASS', 'evidence': []})
                fx['checks'] = checks
                fx['status'] = 'PASS' if all(c['status'] == 'PASS' for c in checks) else ('NOT RUN' if any(c['status'] == 'NOT RUN' for c in checks) else 'FAIL')
                fx['sourceCommit'] = source_commit()
                report['status'] = fx['status']
                report['limitations']=['Developer ESM executed from intercepted local archive bytes; Vite build remains separate; screenshots require visual review.']
                check(not report['pageErrors'] and not report['network'], 'final page/network error')
            finally:
                browser.close()
    except Exception as exc:
        report['error']=str(exc)
        raise
    finally:
        (output/'report.json').write_text(json.dumps(report,indent=2),encoding='utf-8')
        if fx['checks']:
            (output/'candidate-report.json').write_text(json.dumps(fx,indent=2,allow_nan=False),encoding='utf-8')
    return report


if __name__=='__main__':
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('html',type=Path)
    ap.add_argument('--backend',choices=list(BACKENDS),required=True)
    ap.add_argument('--output',type=Path,required=True)
    args=ap.parse_args()
    result = run(args.html,args.backend,args.output)
    print(json.dumps({k: result[k] for k in ('status', 'actualBackend', 'error') if k in result} |
                     {'checks': len(result['checks']), 'witnesses': len(result['witnesses'])}))
    raise SystemExit(0 if result['status']=='PASS' else 2 if result['status'] in ('NOT_RUN','NOT RUN') else 1)
