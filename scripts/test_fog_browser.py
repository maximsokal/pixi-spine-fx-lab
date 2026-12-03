#!/usr/bin/env python3
"""AIR-04 candidate browser acceptance. Never certifies an unavailable backend.

Emits candidate-browser.json (compact summary) and candidate-report.json
(FX-CORE-07 effect evidence report: phases, parameter witnesses, backend).
"""
import argparse
import hashlib
import io
import json
import os
import subprocess
import zipfile
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
EFFECT = 'fx.air.rolling-fog'
EFFECT_VERSION = '0.1.0'
LAYERS = ('far-bank', 'far-bank-2', 'near-bank', 'tendril')
BACKENDS = ('webgl1', 'webgl2', 'webgpu')
PHASES = (('start', 0), ('thicken', 0.4), ('end', 1))
PARAMETERS = ('flowSpeed', 'noiseScale', 'maximumAlpha', 'softness', 'height', 'seed', 'durationFrames', 'mode')
MODULES = ('curve-core', 'spacing-core', 'color-core', 'fog-field', 'fog-wisps', 'fog-scene', 'fog-runtime', 'fog-pose', 'fog-editor')
CHROME = ('C:/Program Files/Google/Chrome/Application/chrome.exe',
          'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
          '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')


def check(ok, message):
    if not ok:
        raise ValueError(message)


def chrome_path():
    if os.environ.get('BROWSER_EXECUTABLE'):
        return os.environ['BROWSER_EXECUTABLE']
    for candidate in CHROME:
        if Path(candidate).is_file():
            return candidate
    return None


def archive(data):
    check(len(data) <= 256 * 1024**2, 'ZIP size budget')
    z = zipfile.ZipFile(io.BytesIO(data))
    try:
        names = z.namelist()
        keys = {n.lower() for n in names}
        check(len(keys) == len(names), 'duplicate ZIP entry')
        for n in names:
            parts = n.split('/')
            check(n and '\\' not in n and ':' not in n and all(p not in ('', '.', '..') for p in parts), 'unsafe ZIP path')
            check(not any('/'.join(parts[:i]).lower() in keys for i in range(1, len(parts))), 'ZIP file/directory conflict')
        check(sum(i.file_size for i in z.infolist()) <= 256 * 1024**2, 'ZIP expanded budget')
        check(z.testzip() is None, 'ZIP CRC')
        return z
    except Exception:
        z.close()
        raise


def frame_metrics(raw, size=512):
    with Image.open(io.BytesIO(raw)) as im:
        check(im.format == 'PNG' and im.mode == 'RGBA' and im.size == (size, size), 'PNG format/dimensions')
        pixels = im.tobytes()
    check(all(a or pixels[j:j+3] == b'\0\0\0' for j, a in zip(range(0, len(pixels), 4), pixels[3::4])), 'RGB at zero alpha')
    visible = sum(1 for a in pixels[3::4] if a)
    partial = sum(1 for a in pixels[3::4] if 0 < a < 255)
    dark = sum(1 for i in range(0, len(pixels), 4) if pixels[i+3] > 0 and min(pixels[i], pixels[i+1], pixels[i+2]) < 32)
    light = min((min(pixels[i], pixels[i+1], pixels[i+2]) * (pixels[i+3] / 255) + 255 * (1 - pixels[i+3] / 255)
                 for i in range(0, len(pixels), 4)), default=255)
    corners = [pixels[3], pixels[((size - 1) * 4) + 3], pixels[((size - 1) * size * 4) + 3], pixels[((size * size) - 1) * 4 + 3]]
    return {'png': raw, 'pixels': pixels, 'visiblePixels': visible, 'partialPixels': partial,
            'darkFringePixels': dark, 'maxAlpha': max(pixels[3::4]),
            'minCompositeOverWhite': round(light, 3), 'cornerAlpha': corners}


def sequence(data, settings, count, quality, mode='loop'):
    side = {'low': 128, 'balanced': 256, 'high': 512}[quality]
    with archive(data) as z:
        names = [f'frames/{i:04}.png' for i in range(count)]
        check(set(z.namelist()) == set(names + ['sequence.json']), 'sequence entries')
        m = json.loads(z.read('sequence.json'))
        check('backend' not in m, 'fog export must not claim a backend')
        check((m['schemaVersion'], m['effectId'], m['settings'], m['frameCount'], m['fps'], m['alpha'],
               m['quality'], m['generation']) ==
              (1, EFFECT, settings, count, 60, 'straight-rgba8', quality, 'cpu-rgba'), 'sequence manifest')
        check((m['width'], m['height'], m['logicalCrop'], m['frameFormula']) ==
              (side, side, {'x': 0, 'y': 0, 'width': 512, 'height': 512}, 'frameIndex/60'), 'sequence crop/timing')
        check(m['loopPolicy'] == ('periodic-half-open' if mode == 'loop' else 'one-shot-stop-fade'), 'loop policy')
        check(m['anchorPolicy'] == 'snapshot-setup-pose' and m['anchors'] == [], 'anchor policy')
        check(m['frames'] == [{'frame': i, 'file': n, 'timeSeconds': i/60} for i, n in enumerate(names)], 'frame times')
        frames = []
        for n in names:
            raw = z.read(n)
            with Image.open(io.BytesIO(raw)) as im:
                check(im.format == 'PNG' and im.mode == 'RGBA' and im.size == (side, side), 'PNG format/dimensions')
            frames.append(raw)
        return m, frames


def developer(data, target, preset, sources):
    with archive(data) as z:
        p = json.loads(z.read('preset.json'))
        check(p == json.loads(z.read('public/preset.json')), 'preset copies differ')
        check((p['schemaVersion'], p['target'], p['generation'], p['preset'], p['poseSelection'], p['asset']) ==
              (1, target, 'cpu-rgba', preset, {'skin': '', 'animation': ''}, None), 'developer manifest')
        check(p['preset']['effectId'] == EFFECT and p['preset']['schemaVersion'] == 1, 'developer preset identity')
        pkg = json.loads(z.read('package.json'))
        check(pkg['dependencies'] == {'pixi.js': '8.22.0', '@esotericsoftware/spine-pixi-v8': '4.2.120'} and
              pkg['devDependencies'] == {'vite': '7.1.12'} and pkg['type'] == 'module', 'package pins')
        for module in MODULES:
            source = sources[module].encode()
            check(z.read(f'public/offline/{module}.js') == source, 'offline module parity: ' + module)
            check(source in z.read(f'modules/{module}.mjs'), 'ESM source parity: ' + module)
        check(z.read('public/offline/pixi.js') == sources['pixi-8.22.0.min'].encode(), 'pixi parity')
        check(z.read('public/offline/spine.js') == sources['spine-pixi-v8-4.2.120.min'].encode(), 'spine parity')
        check(z.read('LICENSES.txt') == sources['runtimeLicenses'].encode(), 'license parity')
        for n in ('RollingFog.mjs', 'demo.mjs', 'public/offline/demo.js', 'example.mjs', 'index.html', 'public/offline.html', 'README.md'):
            check(bool(z.read(n)), 'missing developer entry: ' + n)
        return p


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


def probe(page, backend):
    return page.evaluate("""async b=>{try{return b==='webgpu'?!!(navigator.gpu&&await navigator.gpu.requestAdapter()):!!document.createElement('canvas').getContext(b==='webgl2'?'webgl2':'webgl');}catch{return false;}}""", backend)


def run(html, backend, output):
    from playwright.sync_api import sync_playwright
    check(html.is_file(), 'build standalone HTML first')
    output.mkdir(parents=True, exist_ok=True)
    check(not any(output.iterdir()), 'evidence directory must be empty')
    report = {'status': 'FAIL', 'requestedBackend': backend, 'actualBackend': None, 'htmlSha256': hashlib.sha256(html.read_bytes()).hexdigest(),
              'checks': [], 'witnesses': [], 'pageErrors': [], 'network': [],
              'remaining': ['human visual pass', 'physical-device performance']}
    fx = {'schemaVersion': 1, 'effectId': EFFECT, 'effectVersion': EFFECT_VERSION, 'sourceCommit': None, 'status': 'FAIL',
          'environment': {}, 'fixture': {}, 'checks': [], 'warnings': ['Candidate evidence only; no release certification in this file.']}
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True, executable_path=chrome_path(), args=['--disable-dev-shm-usage'])
            try:
                report['browser'] = browser.version
                page = browser.new_page(offline=True, accept_downloads=True, viewport={'width': 1440, 'height': 1000}, service_workers='block')
                page.on('pageerror', lambda e: report['pageErrors'].append(str(e)))
                page.on('request', lambda r: report['network'].append(r.url) if r.url.startswith(('http:', 'https:')) else None)
                page.goto(html.resolve().as_uri())
                # The fog page initializes asynchronously (switchScene); #actual leaves 'Not initialized' when ready.
                page.wait_for_function("""!document.getElementById('actual').textContent.includes('Not initialized')
                  && !document.getElementById('controls').disabled""", timeout=120000)
                if not page.locator('#actual').inner_text().startswith(backend):
                    page.locator('#backend').select_option(backend)
                    page.wait_for_function("!document.getElementById('controls').disabled", timeout=120000)
                    page.wait_for_timeout(300)
                check(not report['pageErrors'] and not report['network'], 'startup page/network error')
                actual = page.locator('#actual').inner_text()
                if not actual.startswith(backend):
                    check(not probe(page, backend), 'available backend failed: ' + page.locator('#status').inner_text())
                    report.update(status='NOT RUN', error='Requested backend unavailable')
                    return report
                report['actualBackend'] = backend
                check(page.evaluate('PIXI.VERSION') == '8.22.0', 'Pixi pin')
                page.locator('details').evaluate_all('(els)=>els.forEach(e=>e.open=true)')

                def preset():
                    p = json.loads(page.locator('#preset').input_value())
                    check(p['schemaVersion'] == 1 and p['effectId'] == EFFECT and p['quality'] in ('low', 'balanced', 'high'), 'preset identity')
                    return p

                def download(button, name, timeout=300000):
                    with page.expect_download(timeout=timeout) as event:
                        page.locator('#' + button).click()
                    event.value.save_as(output / name)
                    page.wait_for_function("!document.getElementById('controls').disabled", timeout=timeout)
                    check('error' not in (page.locator('#status').get_attribute('class') or '').split(),
                          'export failed: ' + page.locator('#status').inner_text())
                    return (output / name).read_bytes()

                def set_control(control, value):
                    page.evaluate("([id,v])=>{const el=document.getElementById(id);el.value=v;el.dispatchEvent(new Event('change',{bubbles:true}));}",
                                  [control, value])
                    return preset()

                base = preset()['settings']
                check(base['durationFrames'] == 120 and base['mode'] == 'loop' and base['seed'] == 217 and
                      [l['id'] for l in base['layers']] == list(LAYERS), 'default settings')

                # --- Phase evidence: the authored loop at start / thicken / end (seam) ---
                loop_data = download('bakePng', 'loop.zip')
                m, frames = sequence(loop_data, base, 120, 'low')
                start = frame_metrics(frames[0], 128)
                phase_frames = {}
                for name, at in PHASES:
                    if at == 1:
                        # The seam frame at t=durationFrames/60 is outside the 120-frame bake; render it
                        # through the same plan/composite/encoder pipeline the bake uses.
                        png = bytes(page.evaluate("""async()=>{
                          const preset=JSON.parse(document.getElementById('preset').value),plan=FxFogScene.createPlan(preset.settings);
                          const side={low:128,balanced:256,high:512}[preset.quality],s=plan.settings;
                          const far=s.layers.filter(l=>l.kind==='far').map(l=>l.id),near=s.layers.filter(l=>l.kind!=='far').map(l=>l.id);
                          const frame=plan.frameAt(s.durationFrames/60);
                          const pixels=FxFogExport.composite(frame.rasterize(side,side,far),frame.rasterize(side,side,near));
                          const out=await FxBlizzardPng.encodePng({pixels,width:side,height:side,alpha:'straight'});
                          return Array.from(out);}"""))
                        (output / f'phase-{name}.png').write_bytes(png)
                        metrics = frame_metrics(png, 128)
                    else:
                        metrics = frame_metrics(frames[round(at * 120)], 128)
                        (output / f'phase-{name}.png').write_bytes(metrics['png'])
                    metrics['changedPixels'] = sum(1 for i in range(0, len(metrics['pixels']), 4)
                                                   if metrics['pixels'][i:i+4] != start['pixels'][i:i+4])
                    phase_frames[name] = metrics
                check(phase_frames['start']['visiblePixels'] > 0, 'empty start frame')
                check(phase_frames['thicken']['changedPixels'] > 0, 'thicken identical to start')
                check(phase_frames['end']['png'] == start['png'], 'seam frame differs from start')
                for name, metrics in phase_frames.items():
                    check(metrics['darkFringePixels'] <= max(1, metrics['visiblePixels'] // 100), f'dark fringe exceeds 1% in {name}')

                # --- Export evidence: a short high-quality PNG sequence ---
                set_control('quality', 'high')
                set_control('durationFrames', '6')
                export_data = download('bakePng', 'export.zip')
                export_settings = preset()['settings']
                em, eframes = sequence(export_data, export_settings, 6, 'high')
                export_frames = [frame_metrics(f) for f in eframes]
                check(all(f['visiblePixels'] > 0 and f['partialPixels'] > 0 for f in export_frames), 'empty export frame')
                check(all(f['darkFringePixels'] <= max(1, f['visiblePixels'] // 100) for f in export_frames), 'export dark fringe')
                check(all(f['maxAlpha'] < 255 and not any(f['cornerAlpha']) for f in export_frames), 'opaque square')
                check(all(f['minCompositeOverWhite'] >= 64 for f in export_frames), 'dark composite over light background')
                check(len({f['png'] for f in export_frames}) > 1, 'export frames do not move')
                set_control('durationFrames', '120')
                set_control('quality', 'low')

                # --- Eight parameter checks through the real editor controls ---
                def record(id, expected, actual, ok):
                    report['checks'].append(id)
                    return {'id': id, 'kind': 'numeric', 'expected': expected, 'actual': actual, 'tolerance': {},
                            'status': 'PASS' if ok else 'FAIL', 'evidence': []}

                editor = []
                flow = {}
                for value in ('0', '100'):
                    set_control('flowSpeed', value)
                    flow[value] = page.evaluate("""()=>{const s=JSON.parse(document.getElementById('preset').value).settings;
                      const p=FxFogScene.createPlan({...s,appearance:null});const a=p.frameAt(.25).rasterize(16,16),b=p.frameAt(.25+1/60).rasterize(16,16);
                      let c=0;for(let i=0;i<a.length;i++)if(a[i]!==b[i])c++;return {flowSpeed:s.flowSpeed,changed:c};}""")
                editor.append(record('editor.flowSpeed', '0 px/s is time-invariant; 100 px/s moves',
                                     {'at0': flow['0'], 'at100': flow['100']},
                                     flow['0']['flowSpeed'] == 0 and flow['0']['changed'] == 0 and flow['100']['flowSpeed'] == 100 and flow['100']['changed'] > 0))
                noise = {}
                for value in ('.002', '.08'):
                    set_control('noiseScale', value)
                    noise[value] = page.evaluate("""()=>{const s=JSON.parse(document.getElementById('preset').value).settings;
                      const f=FxFogField.createField({flowSpeed:s.flowSpeed,noiseScale:s.noiseScale,maximumAlpha:s.maximumAlpha,softness:s.softness,height:s.height,durationFrames:s.durationFrames,seed:s.seed});
                      let d=0;for(let x=-12;x<12;x++)d+=Math.abs(f.sample(x,0,.5)-f.sample(x+1,0,.5));return {noiseScale:s.noiseScale,adjacent:Math.round(d/24*1e6)/1e6};}""")
                editor.append(record('editor.noiseScale', 'Higher scale raises spatial frequency',
                                     {'at002': noise['.002'], 'at08': noise['.08']},
                                     noise['.08']['adjacent'] > noise['.002']['adjacent'] * 5))
                peak_js = """()=>{const s=JSON.parse(document.getElementById('preset').value).settings;
                  const p=FxFogScene.createPlan({...s,appearance:null,layers:s.layers.map(l=>({...l,enabled:l.id==='near-bank'}))});
                  const a=p.frameAt(.5).rasterize(24,24);let m=0;for(let i=3;i<a.length;i+=4)m=Math.max(m,a[i]);return {maximumAlpha:s.maximumAlpha,peak:m};}"""
                alpha = {}
                for value in ('0', '.45', '.9'):
                    set_control('maximumAlpha', value)
                    alpha[value] = page.evaluate(peak_js)
                editor.append(record('editor.maximumAlpha', 'Zero alpha is empty; peak scales with the setting',
                                     {'at0': alpha['0'], 'at045': alpha['.45'], 'at09': alpha['.9']},
                                     alpha['0']['peak'] == 0 and alpha['.45']['peak'] > 0 and
                                     abs(alpha['.9']['peak'] / max(alpha['.45']['peak'], 1) - 2) < .3))
                edge_js = """()=>{const s=JSON.parse(document.getElementById('preset').value).settings;
                  const p=FxFogScene.createPlan({...s,appearance:null,layers:s.layers.map(l=>({...l,enabled:l.id==='near-bank'}))}),f=p.frameAt(.5);
                  const at=x=>{let v=0;for(let y=-8;y<=8;y++)v+=f.sampleLayer('near-bank',x,256+y)[3];return v/17;};
                  const center=(at(240)+at(250)+at(260)+at(270))/4,edge=(at(480)+at(490)+at(500)+at(508))/4;
                  return {softness:s.softness,edgeRatio:Math.round((center?edge/center:0)*1000)/1000};}"""
                soft = {}
                for value in ('0', '1'):
                    set_control('softness', value)
                    soft[value] = page.evaluate(edge_js)
                editor.append(record('editor.softness', 'Softness widens the edge gradient',
                                     {'at0': soft['0'], 'at1': soft['1']}, soft['0']['edgeRatio'] > soft['1']['edgeRatio'] * 3))
                rows_js = """()=>{const s=JSON.parse(document.getElementById('preset').value).settings;
                  const p=FxFogScene.createPlan({...s,appearance:null,layers:s.layers.map(l=>({...l,enabled:l.id==='near-bank'}))}),a=p.frameAt(.5).rasterize(64,64);
                  const rows=new Set();for(let i=0;i<a.length;i+=4)if(a[i+3]>0)rows.add(Math.floor((i/4)/64));
                  return {height:s.height,rows:rows.size,fieldHeight:FxFogField.createField({flowSpeed:s.flowSpeed,noiseScale:s.noiseScale,maximumAlpha:s.maximumAlpha,softness:s.softness,height:s.height,durationFrames:s.durationFrames,seed:s.seed}).settings.height};}"""
                heights = {}
                for value in ('15', '400'):
                    set_control('height', value)
                    heights[value] = page.evaluate(rows_js)
                editor.append(record('editor.height', 'Taller field covers more rows',
                                     {'at15': heights['15'], 'at400': heights['400']},
                                     heights['400']['rows'] > heights['15']['rows'] and heights['15']['fieldHeight'] == 15 and heights['400']['fieldHeight'] == 400))
                seed_js = """()=>{const s=JSON.parse(document.getElementById('preset').value).settings;
                  const r=c=>Array.from(FxFogScene.createPlan(c).frameAt(.5).rasterize(24,24));
                  const a=r(s),b=r(s),c=r({...s,seed:s.seed+1});
                  let changed=0;for(let i=0;i<a.length;i++)if(a[i]!==c[i])changed++;
                  return {seed:s.seed,repeatEqual:a.every((v,i)=>v===b[i]),differentSeedChanged:changed};}"""
                seeds = {}
                for value in ('217', '218'):
                    set_control('seed', value)
                    seeds[value] = page.evaluate(seed_js)
                editor.append(record('editor.seed', 'Seed is deterministic and changes the pattern',
                                     {'at217': seeds['217'], 'at218': seeds['218']},
                                     seeds['217']['repeatEqual'] and seeds['217']['differentSeedChanged'] > 0 and seeds['218']['seed'] == 218))
                duration_js = """()=>{const s=JSON.parse(document.getElementById('preset').value).settings;const p=FxFogScene.createPlan(s);
                  const a=p.frameAt(0).rasterize(24,24),b=p.frameAt(s.durationFrames/60).rasterize(24,24);
                  return {durationFrames:s.durationFrames,mode:s.mode,period:p.period,seamEqual:a.every((v,i)=>v===b[i])};}"""
                durations = {}
                for value in ('60', '120'):
                    set_control('durationFrames', value)
                    durations[value] = page.evaluate(duration_js)
                editor.append(record('editor.durationFrames', 'Period equals durationFrames/60 and the seam repeats',
                                     {'at60': durations['60'], 'at120': durations['120']},
                                     durations['60']['period'] == 1 and durations['120']['period'] == 2 and
                                     durations['60']['seamEqual'] and durations['120']['seamEqual']))
                set_control('mode', 'oneShot')
                one = page.evaluate("""()=>{const s=JSON.parse(document.getElementById('preset').value).settings,p=FxFogScene.createPlan(s);
                  const peak=t=>{const a=p.frameAt(t).rasterize(24,24);let m=0;for(let i=3;i<a.length;i+=4)m=Math.max(m,a[i]);return m;};
                  return {mode:s.mode,durationFrames:s.durationFrames,start:peak(0),mid:peak(20/60),end:peak(39/60)};}""")
                set_control('mode', 'loop')
                loop = page.evaluate("""()=>{const s=JSON.parse(document.getElementById('preset').value).settings,p=FxFogScene.createPlan(s);
                  const a=p.frameAt(0).rasterize(16,16),b=p.frameAt(2).rasterize(16,16);
                  return {mode:s.mode,durationFrames:s.durationFrames,repeats:a.every((v,i)=>v===b[i])};}""")
                editor.append(record('editor.mode', 'One-shot is transparent at start/terminal; loop repeats',
                                     {'oneShot': one, 'loop': loop},
                                     one['mode'] == 'oneShot' and one['durationFrames'] == 40 and one['start'] == 0 and
                                     one['mid'] > 0 and one['end'] == 0 and loop['mode'] == 'loop' and loop['repeats']))
                page.locator('#reset').click()
                page.wait_for_function("!document.getElementById('controls').disabled", timeout=60000)
                check(preset()['settings'] == base, 'reset did not restore defaults')

                # --- Layers: independent enable through the layer UI ---
                layers_before = preset()['settings']['layers']
                page.evaluate("()=>document.querySelectorAll('#layers .layer')[0].querySelector('input[type=checkbox]').click()")
                layers_after = preset()['settings']['layers']
                check([l['enabled'] for l in layers_before] == [True, True, True, False], 'unexpected default layer enables')
                check([l['enabled'] for l in layers_after] == [False, True, True, False], 'layer toggle changed other layers')
                layer_check = page.evaluate("""(pair)=>{
                  const [a,b]=pair.map(c=>FxFogScene.createPlan(c));
                  const id=a.settings.layers[0].id,siblings=a.settings.layers.map(l=>l.id).filter(v=>v!==id);
                  const alpha=p=>{const r=p.frameAt(.5).rasterize(32,32,[id]);let s=0;for(let i=3;i<r.length;i+=4)s+=r[i];return s;};
                  const sibA=Array.from(a.frameAt(.5).rasterize(16,16,siblings)),sibB=Array.from(b.frameAt(.5).rasterize(16,16,siblings));
                  return {id,ownOn:alpha(a),ownOff:alpha(b),siblingsSame:sibA.every((v,i)=>v===sibB[i])};}""",
                                             [dict(base, layers=layers_before), dict(base, layers=layers_after)])
                check(layer_check['ownOn'] > 0 and layer_check['ownOff'] == 0 and layer_check['siblingsSame'], 'layer toggle leaked')
                page.evaluate("()=>document.querySelectorAll('#layers .layer')[0].querySelector('input[type=checkbox]').click()")
                check([l['enabled'] for l in preset()['settings']['layers']] == [True, True, True, False], 'layer toggle did not restore')
                editor.append(record('layers.independent', 'Disabling a layer zeroes only its region', layer_check,
                                     layer_check['ownOn'] > 0 and layer_check['ownOff'] == 0 and layer_check['siblingsSame']))

                # --- Developer ZIPs ---
                sources = page.evaluate('(ids)=>Object.fromEntries(ids.map(id=>[id,document.getElementById(id).textContent]))',
                                        [*MODULES, 'pixi-8.22.0.min', 'spine-pixi-v8-4.2.120.min', 'runtimeLicenses'])
                developer_preset = preset()
                report['developerBackends'] = {}
                for target, button in (('webgl', 'developerWebgl'), ('webgpu', 'developerWebgpu')):
                    data = download(button, 'developer-' + target + '.zip')
                    developer(data, target, developer_preset, sources)
                    with archive(data) as z:
                        report['developerBackends'][target] = {'status': 'PASS', 'entries': len(z.namelist())}
                editor.append(record('developer.offline', 'Both developer ZIPs contain the exact modules, pins and preset',
                                     report['developerBackends'], True))

                # --- Parameter witnesses: the in-page numerical audit ---
                page.add_script_tag(path=str(ROOT / 'scripts/fog_witnesses.cjs'))
                witnesses = page.evaluate("""(s)=>{
                  const H={defaults:()=>FxFogScene.defaults(),plan:c=>FxFogScene.createPlan(c),field:c=>FxFogField.createField(c),
                    wispDefaults:()=>FxFogWisps.defaults(),raster:(p,t,n,ids)=>Array.from(p.frameAt(t).rasterize(n,n,ids)),
                    alpha:(p,t,n,ids)=>{const r=p.frameAt(t).rasterize(n,n,ids),a=[];for(let i=3;i<r.length;i+=4)a.push(r[i]);return a;},
                    sample:(p,t,id,x,y)=>p.frameAt(t).sampleLayer(id,x,y),schedule:(c,id)=>FxFogScene.createPlan(c).wispSchedule(id)};
                  return FxFogWitnesses.audit(H,s);}""", base)
                check(witnesses and all(w['status'] == 'PASS' for w in witnesses),
                      'parameter witnesses failed: ' + str([w['id'] for w in witnesses if w['status'] != 'PASS']))
                report['witnesses'] = witnesses
                check(len([w for w in witnesses if w['id'].startswith('parameter.')]) == len(PARAMETERS), 'parameter witness count')
                check(not report['pageErrors'] and not report['network'], 'editor page/network error')

                # --- FX-CORE-07 effect report ---
                env = {'browser': browser.version,
                       'device': page.evaluate("(navigator.userAgentData&&navigator.userAgentData.platform)||navigator.platform"),
                       'requestedBackend': 'webgpu' if backend == 'webgpu' else 'webgl', 'actualBackend': backend,
                       'glVersion': gl_version(page, backend), 'gpu': gpu_info(page, backend),
                       'offline': True, 'networkRequests': len(report['network'])}
                fx['environment'] = env
                fx['fixture'] = {'seed': base['seed'], 'settings': base, 'width': 512, 'height': 512, 'fps': 60,
                                 'asset': 'procedural (no Spine asset loaded)', 'frameTimesSeconds': [0, 0.5, 1.0]}
                def evidence(name):
                    data = (output / name).read_bytes()
                    return {'path': name, 'sha256': hashlib.sha256(data).hexdigest()}
                checks = []
                for name, at in PHASES:
                    metrics = phase_frames[name]
                    actual = {'visiblePixels': metrics['visiblePixels'], 'partialPixels': metrics['partialPixels'],
                              'darkFringePixels': metrics['darkFringePixels']}
                    if at not in (0, 1):
                        actual['changedPixels'] = metrics['changedPixels']
                    else:
                        actual['seamByteIdentical' if at == 1 else 'startFrame'] = True
                    checks.append({'id': 'phase.' + name, 'kind': 'visual',
                                   'expected': f'Authored loop frame at phase {at}: visible, fringe-free' +
                                               (' and byte-identical to the start seam' if at == 1 else ' and distinct from start'),
                                   'actual': actual, 'tolerance': {'changedPixelsMin': 0} if at not in (0, 1) else {},
                                   'status': 'PASS', 'evidence': [evidence(f'phase-{name}.png')]})
                checks.extend(editor)
                checks.extend({'id': w['id'], 'kind': w['kind'], 'expected': w['expected'], 'actual': w['actual'],
                               'tolerance': w['tolerance'], 'status': w['status'], 'evidence': []} for w in witnesses)
                checks.append({'id': 'backend.actual', 'kind': 'backend', 'expected': backend, 'actual': env['actualBackend'],
                               'tolerance': {}, 'status': 'PASS', 'evidence': []})
                checks.append({'id': 'export.png', 'kind': 'export',
                               'expected': 'Short high-quality bake decodes as 512x512 straight-alpha PNGs with no dark fringe, opaque square or dark composite over light',
                               'actual': {'frames': len(export_frames), 'width': 512, 'height': 512,
                                          'maxAlpha': max(f['maxAlpha'] for f in export_frames),
                                          'minCompositeOverWhite': min(f['minCompositeOverWhite'] for f in export_frames),
                                          'cornerAlpha': max(max(f['cornerAlpha']) for f in export_frames),
                                          'darkFringePixels': sum(f['darkFringePixels'] for f in export_frames),
                                          'distinctFrames': len({f['png'] for f in export_frames})},
                               'tolerance': {}, 'status': 'PASS', 'evidence': []})
                fx['checks'] = checks
                fx['status'] = 'PASS' if all(c['status'] == 'PASS' for c in checks) else ('NOT RUN' if any(c['status'] == 'NOT RUN' for c in checks) else 'FAIL')
                fx['sourceCommit'] = subprocess.check_output(['git', '-C', str(ROOT), 'rev-parse', 'HEAD'], text=True).strip()
                fx['warnings'] = ['Visual review is an automated pixel-metric audit, not a human visual pass.',
                                  'Physical-device performance is not measured by this report.']
                report['status'] = fx['status'] if all(v['status'] == 'PASS' for v in report['developerBackends'].values()) else 'NOT RUN'
                check(not report['pageErrors'] and not report['network'], 'final page/network error')
            finally:
                browser.close()
    except Exception as e:
        report['error'] = str(e)
    finally:
        (output / 'candidate-browser.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
        if fx['checks']:
            (output / 'candidate-report.json').write_text(json.dumps(fx, indent=2, allow_nan=False), encoding='utf-8')
    return report


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--html', type=Path, required=True)
    ap.add_argument('--backend', choices=BACKENDS, required=True)
    ap.add_argument('--output', type=Path, required=True)
    args = ap.parse_args()
    result = run(args.html, args.backend, args.output)
    print(json.dumps({k: result[k] for k in ('status', 'actualBackend', 'error') if k in result} |
                     {'checks': len(result['checks']), 'witnesses': len(result['witnesses'])}))
    raise SystemExit(0 if result['status'] == 'PASS' else 2 if result['status'] == 'NOT RUN' else 1)
