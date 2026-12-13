"""Developer-demo animation oracle shared by the Sandstorm browser and release gates (BUG-028).

It replaces "two screenshots after a fixed delay, compare compressed bytes" with a bounded, deterministic check:
  1. the demo really ticks (its own seek+render ticks, distinct from service GPU calls), within a bounded wait;
  2. the page clock is paused, an idle control proves the canvas is stable, then the clock advances by a step that
     is not a multiple of the period and the DECODED pixels must change while the demo's displayed phase changed;
  3. the loop period comes from the settings the demo actually runs (durationFrames, mode), and after one full
     period the demo must show the same phase again with ZERO differing pixels (enforced);
  4. page errors and device loss are evaluated before AND after the pixel comparisons;
  5. a verdict is PASS / FAIL / NOT RUN; NOT RUN only for the concrete known software-WebGPU signature
     (classify) or when the caller proves the backend is unavailable; everything else is FAIL.
Verdict aggregation (combine/backend_status) never turns an empty, partial or unknown result set into PASS.
"""
import io
import os
import re
import time
from collections import namedtuple

from PIL import Image

PASS, FAIL, NOT_RUN = 'PASS', 'FAIL', 'NOT RUN'
STATUSES = (PASS, FAIL, NOT_RUN)
SOFTWARE = re.compile(r'swiftshader|llvmpipe|software|lavapipe', re.I)
LOST_KNOWN = re.compile(r'A valid external Instance reference no longer exists')
COPY_KNOWN = re.compile(r'copyExternalImageToTexture.*Failed to copy content from external image', re.S)
UNAVAILABLE_TEXT = re.compile(r'^Renderer mismatch: webgl\d?$')   # the developer demo's strict-renderer error when WebGPU is absent
MIN_TICKS = 3
MIN_FRAMES = 8
FRAME_SKEW = 1e-7    # virtual frame = 1000/60 ms * (1 + FRAME_SKEW): the demo's floor((t-start)*.06) can never land one frame short
Image_ = namedtuple('Image_', 'size data')


class Verdict(Exception):
    def __init__(self, status, reason, evidence=None):
        super().__init__(reason)
        self.status, self.reason, self.evidence = status, reason, evidence


def combine(statuses):
    """FAIL beats NOT RUN beats PASS. An empty set, a non-string or an unknown status (ERROR, UNKNOWN, None) is FAIL."""
    values = list(statuses.values()) if isinstance(statuses, dict) else list(statuses)
    if not values or any(s not in STATUSES for s in values):
        return FAIL
    if FAIL in values:
        return FAIL
    return NOT_RUN if NOT_RUN in values else PASS


def backend_status(results, required):
    """Combine per-backend statuses; every required backend must have reported."""
    if not isinstance(results, dict) or any(name not in results for name in required):
        return FAIL
    return combine([results[name] for name in required] + [v for k, v in results.items() if k not in required])


def exit_code(status):
    """Repository convention: PASS=0, NOT RUN=2, everything else (FAIL, unknown) = 1."""
    return {PASS: 0, NOT_RUN: 2}.get(status, 1)


def classify(target, device, events, renders=0):
    """Pure. An application problem is FAIL unless it is the known software-WebGPU environment signature.

    device: facts of the adapter that produced the app's own device (never a separate requestAdapter()).
    events: [{'t','kind':'lost'|'pageerror'|'uncaptured','msg','ticks'?}]; renders: demo ticks that completed (seek+render),
    NOT service GPU submits. NOT RUN needs ALL of: WebGPU, software adapter, device lost with the known reason, the
    demo had not rendered a frame (neither at loss time nor since) and no error other than the known
    copyExternalImageToTexture failure that follows the loss."""
    errs = [e for e in events if e['kind'] != 'lost']
    lost = [e for e in events if e['kind'] == 'lost']
    if target != 'webgpu' or not device:
        return FAIL, 'application error on a non-WebGPU or unidentified device', events
    software = device.get('isFallbackAdapter') is True or bool(
        SOFTWARE.search(' '.join(str(device.get(k, '')) for k in ('vendor', 'architecture', 'device', 'description'))))
    if not software:
        return FAIL, 'application error on a hardware WebGPU adapter', events
    if not lost:
        return FAIL, 'software adapter but no device loss was observed', events
    if not all(LOST_KNOWN.search(e['msg']) for e in lost):
        return FAIL, 'software adapter, device lost with an UNKNOWN reason', events
    if renders > 0 or any(e.get('ticks', 0) > 0 for e in lost):
        return FAIL, 'device lost although the demo had rendered frames (not the init-time software-adapter signature)', events
    if not all(COPY_KNOWN.search(e['msg']) for e in errs):
        return FAIL, 'software adapter with device loss but an UNKNOWN error signature', events
    if errs and min(e['t'] for e in lost) > min(e['t'] for e in errs):
        return FAIL, 'known error signature appeared BEFORE the device was lost', events
    return NOT_RUN, 'known software-WebGPU environment signature: init-time device loss on a software adapter, no demo frame rendered', events


def guard_not_run(status, page_errors=(), blocked=()):
    """NOT RUN justifies only the environment problem itself. Whatever else went wrong on the page - a request that had
    to be blocked (missing required resource or external host) or a page error other than the known copy failure that
    follows the device loss - turns it into FAIL. Returns (status, reason)."""
    if status != NOT_RUN:
        return status, None
    if blocked:
        return FAIL, 'environment problem does not excuse blocked/external or missing-resource requests: %s' % list(blocked)[:3]
    unknown = [e for e in page_errors if not COPY_KNOWN.search(str(e))]
    if unknown:
        return FAIL, 'environment problem does not excuse an independent page error: %s' % str(unknown[0])[:200]
    return NOT_RUN, None


def unavailable_status(target, text, adapter_present, page_errors=(), blocked=()):
    """The demo reached state=error. (status, reason): NOT RUN only if WebGPU was requested, no adapter exists, the page
    says exactly what the demo says for a missing WebGPU, and nothing else went wrong; every other error is a FAIL."""
    if target != 'webgpu':
        return FAIL, '%s developer demo failed: %s' % (target, text)
    if adapter_present:
        return FAIL, 'webgpu developer demo failed although a WebGPU adapter exists: %s' % text
    if not UNAVAILABLE_TEXT.match(str(text).strip()):
        return FAIL, 'webgpu developer demo failed with an error that is not the missing-WebGPU message: %s' % text
    # No adapter means no device was ever created, so the known copyExternalImageToTexture failure (which follows the loss
    # of a software-adapter device, see classify) is NOT explained here: ANY page error is an independent problem.
    if blocked:
        return FAIL, 'environment problem does not excuse blocked/external or missing-resource requests: %s' % list(blocked)[:3]
    if page_errors:
        return FAIL, 'environment problem does not excuse an independent page error: %s' % str(list(page_errors)[0])[:200]
    return NOT_RUN, 'WebGPU unavailable: %s' % text


def loop_geometry(settings):
    """Period and step from the settings the demo really runs."""
    if not isinstance(settings, dict):
        raise Verdict(FAIL, 'developer demo settings were not observed')
    if settings.get('mode') != 'loop':
        raise Verdict(FAIL, 'developer demo does not run a loop preset (mode=%r)' % (settings.get('mode'),))
    frames = settings.get('durationFrames')
    if not isinstance(frames, int) or isinstance(frames, bool) or frames < MIN_FRAMES:
        raise Verdict(FAIL, 'developer demo durationFrames is not a usable loop length: %r' % (frames,))
    step = max(1, frames // 4)
    if step % frames == 0:
        step += 1
    return {'frames': frames, 'periodMs': round(frames * 1000 / 60), 'stepFrames': step, 'stepMs': round(step * 1000 / 60)}


def decoded(png):
    with Image.open(io.BytesIO(png)) as im:
        im = im.convert('RGBA')
        return Image_(im.size, im.tobytes())


def changed_pixels(a, b):
    """Differing RGBA pixels. Different dimensions or inconsistent buffers are a FAIL, never an equal/partial compare."""
    if a.size != b.size:
        raise Verdict(FAIL, 'canvas size changed between samples: %r -> %r' % (tuple(a.size), tuple(b.size)))
    expected = a.size[0] * a.size[1] * 4
    if len(a.data) != expected or len(b.data) != expected:
        raise Verdict(FAIL, 'decoded buffer length does not match the image size (%d / %d vs %d)' % (len(a.data), len(b.data), expected))
    pa, pb = a.data, b.data
    return sum(1 for i in range(0, expected, 4) if pa[i:i + 4] != pb[i:i + 4])


PROBE = r"""(()=>{
 // rendered = demo ticks whose app.render() RETURNED after a runtime.seek and did real GPU work on a live device/context
 // (WebGPU: queue.submit grew during the render, device not lost; WebGL: context not lost). A seek alone is not a render.
 const S=window.__fxProbe={submits:0,rendered:0,renders:0,seeks:0,phases:[],settings:null,device:null,events:[],ignoreSeek:false,frozen:false,
   deviceLost:false,seekPhase:null,pendingSeek:false};
 const T=()=>Math.round(performance.now());
 // Phase control without clock.pause_at/run_for (they race the clock's own real-time pump on Playwright 1.51.0 and stall rAF).
 // The (fake, real-time) rAF is used until pause(); then rAF callbacks are queued and run ONLY by advance(frames) at an exact virtual timestamp.
 const raf=window.requestAnimationFrame.bind(window),caf=window.cancelAnimationFrame.bind(window);
 Object.assign(S,{virtual:false,queue:[],vt:0,lastT:0,vid:0});
 window.requestAnimationFrame=cb=>{
   if(S.virtual){const id=--S.vid;S.queue.push({id,cb});return id;}
   return raf(t=>{S.lastT=t;if(S.frozen)return;if(S.virtual){S.queue.push({id:0,cb});return;}cb(t);});};
 window.cancelAnimationFrame=id=>{if(id<0||S.virtual){S.queue=S.queue.filter(q=>q.id!==id);}return caf(id);};
 S.pause=()=>new Promise(done=>{S.virtual=true;raf(()=>raf(()=>{S.vt=S.lastT;done(S.vt);}));});   // two real frames: in-flight callbacks land in the queue
 S.advance=frames=>{for(let i=0;i<frames;i++){S.vt+=1000/60*(1+FRAME_SKEW_JS);const q=S.queue;S.queue=[];for(const {cb} of q){if(!S.frozen)cb(S.vt);}}return S.vt;};
 addEventListener('error',e=>S.events.push({t:T(),kind:'pageerror',msg:String(e.message)}));
 addEventListener('unhandledrejection',e=>S.events.push({t:T(),kind:'pageerror',msg:String(e.reason)}));
 if(window.GPUQueue){const o=GPUQueue.prototype.submit;GPUQueue.prototype.submit=function(...a){S.submits++;return o.apply(this,a);};}
 for(const C of [window.WebGLRenderingContext,window.WebGL2RenderingContext]){if(!C)continue;
  for(const fn of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced']){const o=C.prototype[fn];if(o)C.prototype[fn]=function(...a){S.submits++;return o.apply(this,a);};}}
 if(window.GPUAdapter){const rd=GPUAdapter.prototype.requestDevice;GPUAdapter.prototype.requestDevice=async function(...a){
   const i=this.info||{};const d=await rd.apply(this,a);   // 'this' IS the adapter that produced the app's device
   S.device={isFallbackAdapter:this.isFallbackAdapter===true,vendor:i.vendor||'',architecture:i.architecture||'',device:i.device||'',description:i.description||''};
   d.lost.then(l=>{S.deviceLost=true;S.events.push({t:T(),kind:'lost',msg:l.reason+': '+l.message,ticks:S.rendered});});
   d.addEventListener('uncapturederror',e=>S.events.push({t:T(),kind:'uncaptured',msg:String(e.error&&e.error.message)}));
   return d;};}
 // ignoreSeek is a negative-control knob only: ticks and render calls continue, the scene content does not.
 // The demo's own tick = runtime.seek(frame/60) followed synchronously by app.render(): that is the displayed phase.
 let real;Object.defineProperty(globalThis,'FxSandstormRuntime',{configurable:true,get(){return real;},set(v){
   real=Object.freeze({...v,createSandstorm(...a){const fx=v.createSandstorm(...a);const w=Object.create(fx);
     const st=a[0]&&a[0].settings;if(st)S.settings={mode:st.mode,durationFrames:st.durationFrames};
     Object.defineProperty(w,'seek',{value(sec){S.seeks++;S.seekPhase=Math.round(sec*60);S.pendingSeek=true;if(!S.ignoreSeek)fx.seek(sec);}});return w;}});}});
 // The demo tick is runtime.seek(...) then app.render(): count the render when it has actually completed.
 let realPixi;Object.defineProperty(globalThis,'PIXI',{configurable:true,get(){return realPixi;},set(v){realPixi=v;
   const P=v&&v.Application&&v.Application.prototype;if(!P||P.__fxProbed||typeof P.render!=='function')return;
   const o=P.render;P.__fxProbed=true;
   P.render=function(...a){const before=S.submits;const r=o.apply(this,a);   // an exception propagates and is not counted
     S.renders++;
     const gl=this.renderer&&this.renderer.gl;
     const alive=gl?!(gl.isContextLost&&gl.isContextLost()):(!S.deviceLost&&S.submits>before);
     if(S.pendingSeek&&alive){S.phases.push(S.seekPhase);S.rendered++;}
     S.pendingSeek=false;return r;};}});
 let realPose;Object.defineProperty(globalThis,'FxSandstormPose',{configurable:true,get(){return realPose;},set(v){
   realPose=Object.freeze({...v,seek(...a){if(S.ignoreSeek)return;return v.seek(...a);}});}});
})();"""


PROBE = PROBE.replace('FRAME_SKEW_JS', repr(FRAME_SKEW))


class Oracle:
    """Attach BEFORE navigation: the Playwright clock is installed first so the probe's rAF wrapper sits on top of the
    fake rAF (the startup timing the NOT RUN signature was defined against). The clock only supplies the real-time pump;
    pausing and stepping time is done by the probe's virtual frame pump (pause/advance), never by clock.pause_at/run_for,
    which race that pump on Playwright 1.51.0."""

    def __init__(self, page, progress_timeout_ms=None):
        self.page = page
        self.timeout = int(progress_timeout_ms or os.environ.get('DEMO_PROGRESS_TIMEOUT_MS', '8000'))
        self.pyerr, self.origin = [], None
        page.on('pageerror', lambda e: self.pyerr.append((time.time() * 1000, str(e))))
        page.clock.install()
        page.add_init_script(PROBE)

    def pause(self):
        """Stop real animation frames; the demo's queued callbacks now run only through advance()."""
        self.page.evaluate('__fxProbe.pause()')

    def advance(self, frames):
        """Run exactly `frames` virtual 1/60 s frames. A separate method so a negative control can withhold time."""
        return self.page.evaluate('n=>__fxProbe.advance(n)', int(frames))

    def snapshot(self):
        s = self.page.evaluate('({submits:__fxProbe.submits,rendered:__fxProbe.rendered,renders:__fxProbe.renders,seeks:__fxProbe.seeks,phases:__fxProbe.phases.slice(),'
                               'settings:__fxProbe.settings,device:__fxProbe.device,events:__fxProbe.events.slice()})')
        if self.origin is None:
            self.origin = self.page.evaluate('performance.timeOrigin')
        seen = {e['msg'] for e in s['events'] if e['kind'] == 'pageerror'}
        for t, m in self.pyerr:                     # Playwright's pageerror stream on the page's time axis
            if m not in seen:
                s['events'].append({'t': round(t - self.origin), 'kind': 'pageerror', 'msg': m})
        s['events'].sort(key=lambda e: e['t'])
        return s

    def check_environment(self, target, where):
        s = self.snapshot()
        if s['events']:
            status, why, ev = classify(target, s['device'], s['events'], s['rendered'])
            raise Verdict(status, '%s: %s' % (where, why), {'device': s['device'], 'events': ev})
        return s

    def assert_animating(self, canvas, target):
        base = self.snapshot()
        try:
            self.page.wait_for_function('b=>window.__fxProbe.rendered>=b+%d' % MIN_TICKS, arg=base['rendered'],
                                        timeout=self.timeout, polling=250)
        except Exception:
            self.check_environment(target, 'no demo frames within %d ms' % self.timeout)
            now = self.snapshot()
            raise Verdict(FAIL, 'no demo render progress within %d ms (completed renders %d -> %d, seeks %d -> %d, GPU calls %d -> %d)' %
                          (self.timeout, base['rendered'], now['rendered'], base['seeks'], now['seeks'], base['submits'], now['submits']))
        self.check_environment(target, 'before pixel comparison')
        geo = loop_geometry(self.snapshot()['settings'])
        self.pause()
        self.advance(1)                           # let the demo tick (seek+render) at the paused time before sampling
        d0, d0b = decoded(canvas.screenshot()), decoded(canvas.screenshot())
        idle = changed_pixels(d0, d0b)
        if idle:
            raise Verdict(FAIL, 'canvas unstable while time is paused (%d px)' % idle)
        frames = geo['frames']
        ph0 = self.snapshot()['phases'][-1:]
        self.advance(geo['stepFrames'])
        s1 = self.snapshot()
        d1, ph1 = decoded(canvas.screenshot()), s1['phases'][-1:]
        if not ph0 or not ph1 or ph1[0] % frames == ph0[0] % frames:
            raise Verdict(FAIL, 'animation time did not advance: displayed phase %s -> %s after %d frames (%d ms) of virtual time' %
                          (ph0[:1], ph1[:1], geo['stepFrames'], geo['stepMs']))
        moved = changed_pixels(d0, d1)
        if moved == 0:
            raise Verdict(FAIL, 'developer example is frozen: phase %s -> %s but 0 decoded pixels changed (ticks=%d, GPU calls=%d)' %
                          (ph0[0], ph1[0], s1['rendered'], s1['submits']))
        self.advance(geo['frames'] - geo['stepFrames'])
        same = None
        for _ in range(6):                          # bounded search for the SAME phase (rAF granularity)
            d2, s2 = decoded(canvas.screenshot()), self.snapshot()
            ph2 = s2['phases'][-1:]
            if ph2 and ph2[0] % frames == ph0[0] % frames:
                same = changed_pixels(d0, d2)
                break
            self.advance(1)
        if same is None:
            raise Verdict(FAIL, 'loop did not return to phase %s after one full period of %d frames (last phase %s)' % (ph0[0], frames, ph2[:1]))
        if same != 0:
            raise Verdict(FAIL, 'same phase %s after a full period but %d decoded pixels differ (stale or non-deterministic frame)' % (ph0[0], same))
        end = self.check_environment(target, 'after pixel comparison')
        return {'ticksGrewBy': end['rendered'] - base['rendered'], 'gpuCallsGrewBy': end['submits'] - base['submits'],
                'idleChangedPx': idle, 'loop': geo, 'phaseStart': ph0[0], 'phaseAfterStep': ph1[0],
                'stepChangedPx': moved, 'samePhaseChangedPx': same, 'device': end['device']}

    def verdict(self, canvas, target):
        """{'status','reason','evidence'} — never raises for an animation/environment problem."""
        try:
            return {'status': PASS, 'reason': None, 'evidence': self.assert_animating(canvas, target)}
        except Verdict as v:
            return {'status': v.status, 'reason': v.reason, 'evidence': v.evidence}

    def finalize(self, verdict, page_errors=(), blocked=()):
        """Apply guard_not_run to a verdict: NOT RUN survives only when nothing but the environment problem happened."""
        status, why = guard_not_run(verdict['status'], page_errors, blocked)
        if status != verdict['status']:
            return dict(verdict, status=status, reason='%s (oracle said NOT RUN: %s)' % (why, verdict['reason']))
        return verdict
