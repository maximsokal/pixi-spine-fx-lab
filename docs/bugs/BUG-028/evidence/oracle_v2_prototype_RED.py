"""PROTOTYPE v2 (scratchpad only, repo untouched) of the BUG-028 developer-demo animation oracle.

Changes versus oracle_proto.py (review amendments 1-8):
 1. cycle check is based on the ACTUAL displayed phase (the frame passed to runtime.seek by the demo), and
    the pixel equality at equal phase is ENFORCED (fullPeriodChangedPx must be 0);
 2/3. device facts come from the adapter that actually produced the app's device (wrap requestDevice),
    never from a standalone requestAdapter(); NOT RUN only for a concrete known signature (classify());
 4. classify()/combine(): FAIL beats NOT RUN;
 6. page errors / device loss are checked again AFTER the pixel comparisons;
 7. negative controls: raf (rendering really stopped), noadvance (clock not advanced),
    ignoreseek (render calls and phases continue, image does not change), plus classify() table tests.
Usage: oracle_v2.py <repo> <zip> <webgl|webgpu> <normal|raf|noadvance|ignoreseek>  (BROWSER_EXECUTABLE optional)
       oracle_v2.py --selftest
"""
import io, json, os, re, sys, time, importlib.util
from pathlib import Path
from PIL import Image

KNOWN_NOT_RUN = re.compile(r'copyExternalImageToTexture.*Failed to copy content from external image', re.S)
SOFTWARE = re.compile(r'swiftshader|llvmpipe|software|lavapipe', re.I)


LOST_KNOWN = re.compile(r'A valid external Instance reference no longer exists')


def classify(target, device, events, renders=0):
    """Pure function. device = facts captured from the app's own GPUAdapter/GPUDevice (or None); events = ordered
    [{'t':ms,'kind':'lost'|'pageerror'|'uncaptured','msg':str}]; renders = GPU submits observed. NOT RUN requires ALL of:
    WebGPU target, software adapter (of the app's own device), device lost with the known reason, no render ever
    submitted, and no error other than the known copyExternalImageToTexture failure that follows the loss."""
    errs = [e for e in events if e['kind'] != 'lost']
    lost = [e for e in events if e['kind'] == 'lost']
    if target != 'webgpu' or not device:
        return 'FAIL', 'application error on a non-WebGPU or unidentified device', events
    software = device.get('isFallbackAdapter') is True or bool(SOFTWARE.search(' '.join(str(device.get(k, '')) for k in ('vendor', 'architecture', 'device', 'description'))))
    if not software:
        return 'FAIL', 'application error on a hardware WebGPU adapter', events
    if not lost:
        return 'FAIL', 'software adapter but no device loss was observed', events
    if not all(LOST_KNOWN.search(e['msg']) for e in lost):
        return 'FAIL', 'software adapter, device lost with an UNKNOWN reason', events
    if any(e.get('ticks', 0) > 0 for e in lost):
        return 'FAIL', 'device lost AFTER the demo had already ticked (not the init-time software-adapter signature)', events
    if not all(KNOWN_NOT_RUN.search(e['msg']) for e in errs):
        return 'FAIL', 'software adapter with device loss but an UNKNOWN error signature', events
    if errs and min(e['t'] for e in lost) > min(e['t'] for e in errs):
        return 'FAIL', 'known error signature appeared BEFORE the device was lost', events
    return 'NOT RUN', 'known software-WebGPU environment signature: init-time device loss on a software adapter, zero renders', events


def combine(statuses):
    return 'FAIL' if 'FAIL' in statuses else 'NOT RUN' if 'NOT RUN' in statuses else 'PASS'


def selftest():
    sw = {'isFallbackAdapter': False, 'vendor': 'google', 'architecture': 'swiftshader'}
    hw = {'isFallbackAdapter': False, 'vendor': 'nvidia', 'architecture': 'blackwell'}
    known = [{'t': 10, 'kind': 'lost', 'msg': 'unknown: A valid external Instance reference no longer exists.'},
             {'t': 125, 'kind': 'pageerror', 'msg': "TypeError: Failed to execute 'copyExternalImageToTexture' on 'GPUQueue': Failed to copy content from external image"}]
    cases = [
        ('known signature on software adapter', classify('webgpu', sw, known)[0], 'NOT RUN'),
        ('loss only (no app error), software, 0 renders', classify('webgpu', sw, known[:1])[0], 'NOT RUN'),
        ('loss only, software, but demo had already ticked', classify('webgpu', sw, [dict(known[0], ticks=5)])[0], 'FAIL'),
        ('loss only on HARDWARE adapter', classify('webgpu', hw, known[:1])[0], 'FAIL'),
        ('software loss with unknown reason', classify('webgpu', sw, [dict(known[0], msg='unknown: GPU hang')])[0], 'FAIL'),
        ('same signature on HARDWARE adapter', classify('webgpu', hw, known)[0], 'FAIL'),
        ('unknown app error on software adapter', classify('webgpu', sw, known[:1] + [{'t': 125, 'kind': 'pageerror', 'msg': 'TypeError: x is undefined'}])[0], 'FAIL'),
        ('known error with no device loss', classify('webgpu', sw, known[1:])[0], 'FAIL'),
        ('known error BEFORE loss', classify('webgpu', sw, [dict(known[0], t=500), known[1]])[0], 'FAIL'),
        ('known signature + extra unknown error', classify('webgpu', sw, known + [{'t': 130, 'kind': 'pageerror', 'msg': 'ReferenceError: y'}])[0], 'FAIL'),
        ('webgl target never NOT RUN', classify('webgl', None, known)[0], 'FAIL'),
        ('unidentified device', classify('webgpu', None, known)[0], 'FAIL'),
        ('combine FAIL+NOT RUN', combine(['NOT RUN', 'FAIL', 'PASS']), 'FAIL'),
        ('combine NOT RUN+PASS', combine(['PASS', 'NOT RUN']), 'NOT RUN'),
        ('combine all PASS', combine(['PASS', 'PASS']), 'PASS'),
    ]
    bad = [c for c in cases if c[1] != c[2]]
    for c in cases: print(('ok  ' if c[1] == c[2] else 'BAD ') + c[0], '->', c[1])
    return 1 if bad else 0


PROBE = r"""(()=>{
 const S=window.__fxProbe={renders:0,phases:[],device:null,events:[],ignoreSeek:false,frozen:false};
 const T=()=>Math.round(performance.now());
 const raf=window.requestAnimationFrame.bind(window);
 window.requestAnimationFrame=cb=>raf(t=>{if(S.frozen)return;cb(t);});
 addEventListener('error',e=>S.events.push({t:T(),kind:'pageerror',msg:String(e.message)}));
 addEventListener('unhandledrejection',e=>S.events.push({t:T(),kind:'pageerror',msg:String(e.reason)}));
 if(window.GPUQueue){const o=GPUQueue.prototype.submit;GPUQueue.prototype.submit=function(...a){S.renders++;return o.apply(this,a);};}
 for(const C of [window.WebGLRenderingContext,window.WebGL2RenderingContext]){if(!C)continue;
  for(const fn of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced']){const o=C.prototype[fn];if(o)C.prototype[fn]=function(...a){S.renders++;return o.apply(this,a);};}}
 if(window.GPUAdapter){const rd=GPUAdapter.prototype.requestDevice;GPUAdapter.prototype.requestDevice=async function(...a){
   const i=this.info||{};const d=await rd.apply(this,a);   // 'this' IS the adapter that produced the app's device
   S.device={isFallbackAdapter:this.isFallbackAdapter===true,vendor:i.vendor||'',architecture:i.architecture||'',device:i.device||'',description:i.description||''};
   d.lost.then(l=>S.events.push({t:T(),kind:'lost',msg:l.reason+': '+l.message,ticks:S.phases.length}));
   d.addEventListener('uncapturederror',e=>S.events.push({t:T(),kind:'uncaptured',msg:String(e.error&&e.error.message)}));
   return d;};}
 // actual displayed phase: the frame the demo passes to runtime.seek (seconds*60)
 let real;Object.defineProperty(globalThis,'FxSandstormRuntime',{configurable:true,get(){return real;},set(v){
   real=Object.freeze({...v,createSandstorm(...a){const fx=v.createSandstorm(...a);const w=Object.create(fx);
     Object.defineProperty(w,'seek',{value(sec){S.phases.push(Math.round(sec*60));if(S.ignoreSeek)return;return fx.seek(sec);}});return w;}});}});
 let realPose;Object.defineProperty(globalThis,'FxSandstormPose',{configurable:true,get(){return realPose;},set(v){
   realPose=Object.freeze({...v,seek(...a){if(S.ignoreSeek)return;return v.seek(...a);}});}});
})();"""

MIN_PHASES, TIMEOUT_MS = 3, int(os.environ.get('PROGRESS_TIMEOUT_MS', '8000'))


class Verdict(Exception):
    def __init__(self, status, reason, evidence=None): super().__init__(reason); self.status, self.reason, self.evidence = status, reason, evidence


def decoded(png):
    with Image.open(io.BytesIO(png)) as im: return im.convert('RGBA').tobytes()


def changed_pixels(a, b): return sum(1 for i in range(0, len(a), 4) if a[i:i + 4] != b[i:i + 4])


PYERR = {'origin': 0, 'items': []}


def snapshot(page):
    r = page.evaluate('({renders:__fxProbe.renders,phases:__fxProbe.phases.slice(),device:__fxProbe.device,events:__fxProbe.events.slice()})')
    seen = {e['msg'] for e in r['events'] if e['kind'] == 'pageerror'}
    for t, m in PYERR['items']:                      # Playwright's own pageerror stream, on the page's time axis
        if m not in seen: r['events'].append({'t': round(t - PYERR['origin']), 'kind': 'pageerror', 'msg': m})
    r['events'].sort(key=lambda e: e['t'])
    return r


def env_problem(page, target, where):
    s = snapshot(page)
    if s['events']:
        st, why, ev = classify(target, s['device'], s['events'], s['renders'])
        raise Verdict(st, '%s: %s' % (where, why), {'device': s['device'], 'events': ev})
    return s


def assert_animating(page, canvas, target, period_ms):
    base = snapshot(page)
    try:
        page.wait_for_function('b=>window.__fxProbe.renders>=b+%d' % MIN_PHASES, arg=base['renders'], timeout=TIMEOUT_MS, polling=250)
    except Exception:
        s = snapshot(page)
        if s['events']:
            env_problem(page, target, 'no render progress')
        raise Verdict('FAIL', 'no render progress within %d ms (renders %d -> %d)' % (TIMEOUT_MS, base['renders'], s['renders']))
    env_problem(page, target, 'before pixel comparison')
    page.clock.pause_at(int(time.time() * 1000) + 5000)
    page.clock.run_for(20)          # settle: let the demo tick (seek + render) at the paused time before sampling the phase
    d0, d0b = decoded(canvas.screenshot()), decoded(canvas.screenshot())
    idle = changed_pixels(d0, d0b)
    if idle: raise Verdict('FAIL', 'canvas unstable while time is paused (%d px)' % idle)
    ph0 = snapshot(page)['phases'][-1:] or [None]
    step = int(period_ms * 0.25); assert step % period_ms
    page.clock.run_for(0 if os.environ.get('NO_ADVANCE') else step)
    s1 = snapshot(page); d1 = decoded(canvas.screenshot()); ph1 = s1['phases'][-1:] or [None]
    moved = changed_pixels(d0, d1)
    if ph1 == ph0:
        raise Verdict('FAIL', 'animation time did not advance: displayed phase stayed %s after %d ms of clock time' % (ph0[0], step))
    if moved == 0:
        raise Verdict('FAIL', 'developer example is frozen: phase %s->%s but 0 decoded pixels changed (renders=%d)' % (ph0[0], ph1[0], s1['renders']))
    page.clock.run_for(period_ms - step)
    equal = None; cyc = None
    for extra in range(0, 6):                                    # bounded search for the SAME phase (rAF granularity)
        d2 = decoded(canvas.screenshot()); s2 = snapshot(page); ph2 = s2['phases'][-1:] or [None]
        if ph2 == ph0:
            equal = True; cyc = changed_pixels(d0, d2); break
        page.clock.run_for(17)
    if not equal:
        raise Verdict('FAIL', 'loop did not return to phase %s after a full period (last phase %s)' % (ph0[0], ph2[0]))
    if cyc != 0:
        raise Verdict('FAIL', 'same phase %s but %d decoded pixels differ (non-deterministic or stale texture)' % (ph0[0], cyc))
    env_problem(page, target, 'after pixel comparison')     # amendment 6: errors that appear during/after comparisons
    return {'distinctPhasesSeen': len(set(s2['phases'])), 'rendersGrewBy': s2['renders'] - base['renders'], 'idleChangedPx': idle,
            'phaseStart': ph0[0], 'phaseAfterStep': ph1[0], 'stepChangedPx': moved, 'samePhaseChangedPx': cyc, 'device': s2['device']}


def run_scenario(root, zip_path, target, scen):
    from playwright.sync_api import sync_playwright
    spec = importlib.util.spec_from_file_location('tsb', Path(root) / 'scripts/test_sandstorm_browser.py')
    tsb = importlib.util.module_from_spec(spec); spec.loader.exec_module(tsb)
    out = {'target': target, 'scenario': scen}
    with sync_playwright() as p:
        b = p.chromium.launch(headless=True, executable_path=os.environ.get('BROWSER_EXECUTABLE'), args=['--enable-unsafe-webgpu'])
        out['browser'] = b.version
        with tsb.archive(Path(zip_path).read_bytes()) as z:
            pg = b.new_page(service_workers='block')
            PYERR['items'].clear(); pg.on('pageerror', lambda e: PYERR['items'].append((time.time() * 1000, str(e))))
            pg.clock.install(); pg.add_init_script(PROBE)
            def serve(r):
                x = tsb.demo_response(z, r.request.url)
                r.abort() if x is None else r.fulfill(status=200, content_type=x[0], body=x[1])
            pg.route('**/*', serve)
            pg.goto('https://sandstorm.test/offline.html'); PYERR['origin'] = pg.evaluate('performance.timeOrigin')
            pg.wait_for_function("['ready','error'].includes(document.getElementById('backend').dataset.state)", timeout=120000)
            out['backend_text'] = pg.locator('#backend').inner_text()
            if scen == 'raf':
                pg.evaluate('window.__fxProbe.frozen=true'); a = pg.evaluate('__fxProbe.renders'); pg.wait_for_timeout(2500); c = pg.evaluate('__fxProbe.renders')
                out['precondition'] = {'rendersBefore': a, 'rendersAfter2.5s': c, 'reallyStopped': a == c}
            if scen == 'ignoreseek':
                pg.evaluate('window.__fxProbe.ignoreSeek=true')
            if scen == 'noadvance': os.environ['NO_ADVANCE'] = '1'
            try:
                out['evidence'] = assert_animating(pg, pg.locator('canvas'), target, 2000)
                out['verdict'] = 'PASS'
            except Verdict as v:
                out['verdict'], out['reason'], out['evidence'] = v.status, v.reason, v.evidence
            pg.close()
        b.close()
    return out


if __name__ == '__main__':
    if sys.argv[1:] == ['--selftest']: raise SystemExit(selftest())
    r = run_scenario(*sys.argv[1:5])
    print(json.dumps(r, indent=1))
    # exit code mirrors the repository convention: 0 PASS, 2 NOT RUN, 1 FAIL
    raise SystemExit({'PASS': 0, 'NOT RUN': 2}.get(r['verdict'], 1))
