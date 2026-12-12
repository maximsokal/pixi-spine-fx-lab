#!/usr/bin/env python3
"""Freeze Spread real-pointer acceptance (BUG-001, BUG-027).

Drives the standalone editor with a real mouse (and, for cancel, real touch events from the browser) and checks the
origin handle end to end: no page error, the coordinates the editor stores in `#preset`, the handle position and the
rendered frame. It never replaces a drag with a synthetic event or a source-text search.

    python scripts/test_freeze_spread_pointer_browser.py HTML --backend webgl2|webgl1|webgpu|cpu [--json OUT]

Environment: FX_GPU_MODE=hardware (real GPU: asserts a non-software adapter and no backend fallback),
BROWSER_EXECUTABLE (optional Chromium path). `cpu` hides Pixi so the visible 2D canvas is the preview.
A backend the browser does not provide is reported NOT_RUN with the reason; a requested WebGPU that fell back to
WebGL is NOT_RUN, never PASS.

Exit codes: 0 PASS, 1 FAIL, 2 ERROR, 3 NOT_RUN.
"""
import argparse
import base64
import hashlib
import json
import math
import os
import sys
import tempfile
from pathlib import Path

from PIL import Image

HARDWARE = os.environ.get('FX_GPU_MODE') == 'hardware'
VIEWPORTS = ((960, 640), (1280, 800), (1920, 1080))
ZOOMS = (50, 100, 150, 200)
HANDLE_TOLERANCE_PX = 0.6  # rounding of a fractional CSS rectangle, fixed before any run

STATE = '''()=>{const r=e=>{const b=e.getBoundingClientRect();return {left:b.left,top:b.top,width:b.width,height:b.height}};
 const g=document.querySelector('canvas[data-role=gpu]');
 return {surface:r(document.getElementById('surface')),handle:r(document.getElementById('handle')),
  cpuHidden:document.getElementById('canvas').hidden,gpuPresent:!!g,actual:document.getElementById('actual').textContent,
  zoom:document.getElementById('zoom').value,stats:document.getElementById('stats').textContent,
  status:document.getElementById('status').textContent,statusError:document.getElementById('status').dataset.error,
  layers:JSON.parse(document.getElementById('preset').value).layers}}'''

FRAME = '''async(mode)=>{let w,h,px;
 if(mode==='cpu'){const c=document.getElementById('canvas');const d=c.getContext('2d').getImageData(0,0,c.width,c.height);w=c.width;h=c.height;px=d.data;}
 else{const r=await window.__freezeAudit.readback();if(!r)return null;w=r.width;h=r.height;px=Uint8Array.from(r.pixels);}
 let s='';const C=0x8000;for(let i=0;i<px.length;i+=C)s+=String.fromCharCode.apply(null,px.subarray(i,i+C));
 return {w,h,b64:btoa(s)};}'''

SET_FRAME = "f=>{const e=document.getElementById('frame');e.value=f;e.dispatchEvent(new Event('input'));}"


class D:
    """A drag target relative to the handle centre, measured after the handle is scrolled into view."""

    def __init__(self, dx, dy):
        self.dx, self.dy = dx, dy


def js_round(v):
    return math.floor(v + 0.5)


def clamp(v, lo, hi):
    return max(lo, min(hi, v))


class NotRun(Exception):
    pass


class Session:
    """One page plus the helpers every scenario shares."""

    def __init__(self, browser, html, backend, viewport, source=None):
        self.backend = backend
        self.errors = []
        self.page = browser.new_page(viewport={'width': viewport[0], 'height': viewport[1]}, offline=True,
                                     service_workers='block', has_touch=False)
        self.cdp = None
        self.page.on('pageerror', lambda e: self.errors.append(str(e)))
        if backend == 'cpu':
            self.page.add_init_script("Object.defineProperty(globalThis,'PIXI',{configurable:true,get(){return undefined},set(v){}});")
        self.page.goto(Path(html).resolve().as_uri())
        self.page.wait_for_function("document.getElementById('status').textContent==='Ready'&&document.getElementById('actual').textContent!=='Initializing…'", timeout=120000)
        self.page.locator('details').evaluate_all('(els)=>els.forEach(e=>e.open=true)')
        self.require_backend(backend)
        if source:
            self.load_source(source)

    # ---- plumbing -------------------------------------------------------------------------------------------
    def state(self):
        return self.page.evaluate(STATE)

    def settle(self):
        self.page.wait_for_function("!document.getElementById('exportPng').disabled", timeout=180000)
        s = self.state()
        if s['statusError'] != 'false':
            raise AssertionError('editor reported an error: ' + s['status'])

    def require_backend(self, backend):
        if backend == 'cpu':
            s = self.state()
            if s['actual'] != 'unavailable (Pixi missing)' or s['cpuHidden'] or s['gpuPresent']:
                raise AssertionError('CPU mode not active: ' + json.dumps({k: s[k] for k in ('actual', 'cpuHidden', 'gpuPresent')}))
            return
        s = self.state()
        if s['actual'].split(' ')[0] != backend:
            self.page.select_option('#backend', backend)
            self.page.wait_for_function("()=>!document.getElementById('backend').disabled&&document.getElementById('actual').textContent!=='Initializing…'&&!document.getElementById('exportPng').disabled", timeout=180000)
            s = self.state()
        actual = s['actual'].split(' ')[0]
        if actual != backend:
            raise NotRun('requested ' + backend + ', the editor reports "' + s['actual'] + '"')
        if not (s['gpuPresent'] and s['cpuHidden']):
            raise AssertionError('GPU canvas is not the displayed preview (the BUG-001 precondition): ' + json.dumps(s['cpuHidden']))

    def load_source(self, source):
        kind, w, h = source
        path = Path(tempfile.gettempdir()) / ('fz-pointer-%s-%dx%d.png' % (kind, w, h))
        Image.new('RGBA', (w, h), (131, 150, 218, 255)).save(path)
        self.page.set_input_files('#files', str(path))
        self.page.click('#load')
        self.page.wait_for_function("n=>document.getElementById('assetLabel').textContent.startsWith(n)", arg=path.name, timeout=120000)
        self.settle()

    def raster(self):
        t = self.page.inner_text('#stats')
        part = [p for p in t.split('·') if '×' in p][0].strip()
        w, h = part.split('×')
        return int(w), int(h)

    def layer(self, name=None):
        s = self.state()
        return s['layers'][name or self.page.input_value('#layer')]

    def set_layers(self, **changes):
        """Apply layer origins through the JSON preset: the independent reference path for coordinates."""
        preset = json.loads(self.page.input_value('#preset'))
        for name, (x, y) in changes.items():
            preset['layers'][name]['x'] = x
            preset['layers'][name]['y'] = y
        self.page.fill('#preset', json.dumps(preset))
        self.page.click('#apply')
        self.settle()

    def frame(self, index):
        self.page.evaluate(SET_FRAME, index)
        data = self.page.evaluate(FRAME, 'cpu' if self.backend == 'cpu' else 'gpu')
        if data is None:
            raise AssertionError('GPU readback returned null; no pixels to compare (not treated as a pass)')
        return data['w'], data['h'], base64.b64decode(data['b64'])

    def zoom(self, value):
        self.page.locator('#zoom').fill(str(value))
        self.page.wait_for_timeout(80)

    # ---- pointer ----------------------------------------------------------------------------------------------
    def drag(self, to, start=None):
        """Real mouse drag of the handle from its centre to absolute window point `to`. Returns the expected origin."""
        self.page.locator('#handle').scroll_into_view_if_needed()
        s = self.state()
        w, h = self.raster()
        hd = s['handle']
        sx, sy = hd['left'] + hd['width'] / 2, hd['top'] + hd['height'] / 2
        if isinstance(to, D):
            to = (sx + to.dx, sy + to.dy)
        before = self.layer()
        r = s['surface']
        q0x, q0y = (sx - r['left']) * w / r['width'], (sy - r['top']) * h / r['height']
        q1x, q1y = (to[0] - r['left']) * w / r['width'], (to[1] - r['top']) * h / r['height']
        ex = clamp(js_round(q1x + (before['x'] - q0x)), 0, w - 1)
        ey = clamp(js_round(q1y + (before['y'] - q0y)), 0, h - 1)
        self.page.mouse.move(sx, sy)
        self.page.mouse.down()
        self.page.mouse.move(to[0], to[1], steps=8)
        self.page.mouse.up()
        self.settle()
        return ex, ey

    def handle_error(self):
        """Distance in px between the handle centre and the position implied by the stored origin."""
        s = self.state()
        w, h = self.raster()
        a = self.layer()
        r, hd = s['surface'], s['handle']
        ex = r['left'] + clamp(a['x'], 0, w - 1) / w * r['width']
        ey = r['top'] + clamp(a['y'], 0, h - 1) / h * r['height']
        return max(abs(hd['left'] + hd['width'] / 2 - ex), abs(hd['top'] + hd['height'] / 2 - ey))

    def close(self):
        self.page.close()


class Report:
    def __init__(self):
        self.checks = []

    def add(self, name, status, detail=''):
        self.checks.append({'name': name, 'status': status, 'detail': detail})
        print('%-6s %s %s' % (status, name, detail), flush=True)

    def run(self, name, fn):
        try:
            detail = fn()
            self.add(name, 'PASS', detail or '')
        except NotRun as e:
            self.add(name, 'NOT_RUN', str(e))
        except AssertionError as e:
            self.add(name, 'FAIL', str(e))
        except Exception as e:  # noqa: BLE001 - a harness problem must be visible, not a pass
            self.add(name, 'ERROR', type(e).__name__ + ': ' + str(e))

    def code(self):
        st = {c['status'] for c in self.checks}
        return 2 if 'ERROR' in st else 1 if 'FAIL' in st else 3 if 'NOT_RUN' in st else 0


def need(cond, message):
    if not cond:
        raise AssertionError(message)


def no_errors(sess):
    need(not sess.errors, 'page errors: ' + json.dumps(sess.errors))


def check_drag(sess, to, label):
    exp = sess.drag(to)
    got = sess.layer()
    no_errors(sess)
    need((got['x'], got['y']) == exp, '%s: expected %s got %s' % (label, exp, (got['x'], got['y'])))
    err = sess.handle_error()
    need(err <= HANDLE_TOLERANCE_PX, '%s: handle is %.2f px from the stored origin' % (label, err))
    return exp


def scenarios(browser, html, backend, rep):
    def open_session(vp, source=None):
        return Session(browser, html, backend, vp, source)

    # 1. Square default raster, three windows, two drags in a row without touching Zoom.
    for vp in VIEWPORTS:
        def square(vp=vp):
            s = open_session(vp)
            try:
                a = check_drag(s, D(40, 30), 'first drag')
                b = check_drag(s, D(-70, +55), 'second drag')
                return '%dx%d %s -> %s' % (vp[0], vp[1], a, b)
            finally:
                s.close()
        rep.run('%s square 512x512 drag x2 @%dx%d' % (backend, *vp), square)

    # 2. Zoom matrix; the slider is never touched between the two drags of one session.
    for z in ZOOMS:
        def zoomed(z=z):
            s = open_session((1280, 800))
            try:
                s.zoom(z)
                size = s.state()['surface']['width']
                a = check_drag(s, D(+30, +20), 'first drag')
                b = check_drag(s, D(-25, +15), 'second drag')
                return 'zoom %d surface %.0f px: %s -> %s' % (z, size, a, b)
            finally:
                s.close()
        rep.run('%s zoom %d%% drag x2' % (backend, z), zoomed)

    # 3. Rectangular rasters (X and Y use different scales).
    for src in (('rect', 320, 160), ('rect', 160, 320)):
        def rect(src=src):
            s = open_session((1280, 800), src)
            try:
                w, h = s.raster()
                need((w, h) == (src[1], src[2]), 'raster is %dx%d' % (w, h))
                s.set_layers(frost=(w // 2, h // 2))
                a = check_drag(s, D(+31, +17), 'drag +31,+17')
                b = check_drag(s, D(-20, -11), 'drag -20,-11')
                s.zoom(200)
                c = check_drag(s, D(+15, +40), 'drag at zoom 200')
                return '%dx%d: %s %s %s' % (w, h, a, b, c)
            finally:
                s.close()
        rep.run('%s rectangular %dx%d drag' % (backend, src[1], src[2]), rect)

    # 4. Edges: far outside the surface in every direction clamps to the raster.
    def edges():
        s = open_session((1280, 800))
        try:
            w, h = s.raster()
            out = []
            for name, to, want in (('bottom-right', (1279, 799), None), ('top-left', (1, 1), (0, 0))):
                s.page.locator('#handle').scroll_into_view_if_needed()
                exp = check_drag(s, to, name)
                if want:
                    need(exp == want, '%s did not clamp to %s: %s' % (name, want, exp))
                out.append((name, exp))
            r = s.state()['surface']
            need(s.layer()['x'] == 0 and s.layer()['y'] == 0, 'top-left origin is (0,0)')
            exp = check_drag(s, (r['left'] + r['width'] + 400, r['top'] + r['height'] + 400), 'far bottom-right')
            need(exp == (w - 1, h - 1), 'far bottom-right did not clamp to (%d,%d): %s' % (w - 1, h - 1, exp))
            return json.dumps(out + [('far', exp)])
        finally:
            s.close()
    rep.run('%s drag to the raster edges clamps' % backend, edges)

    # 5. Layer isolation: dragging the selected layer moves only that layer.
    def isolation():
        s = open_session((1280, 800))
        try:
            before = s.state()['layers']
            s.page.select_option('#layer', 'mist')
            exp = check_drag(s, D(+33, -21), 'mist drag')
            after = s.state()['layers']
            need(after['frost'] == before['frost'] and after['branches'] == before['branches'], 'other layers changed')
            need((after['mist']['x'], after['mist']['y']) == exp, 'mist origin mismatch')
            return 'mist -> %s' % (exp,)
        finally:
            s.close()
    rep.run('%s drag moves only the selected layer' % backend, isolation)

    # 6. A press without movement and a cancelled drag leave the origin unchanged and the editor usable.
    def click_and_cancel():
        s = open_session((1280, 800))
        try:
            base = s.layer()
            hd = s.state()['handle']
            cx, cy = hd['left'] + 9, hd['top'] + 9
            s.page.mouse.move(cx, cy)
            s.page.mouse.down()
            s.page.mouse.up()
            need(s.layer() == base, 'press without movement changed the origin')
            no_errors(s)
            # Browser-generated pointercancel via touch emulation; the listener only proves delivery.
            s.cdp = s.page.context.new_cdp_session(s.page)
            s.cdp.send('Emulation.setTouchEmulationEnabled', {'enabled': True, 'maxTouchPoints': 1})
            s.page.evaluate("()=>{window.__seen=[];const h=document.getElementById('handle');for(const t of ['pointerdown','pointercancel','lostpointercapture'])h.addEventListener(t,e=>window.__seen.push(e.type+':'+e.pointerType),true);}")
            s.cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': cx, 'y': cy, 'id': 1}]})
            for i in range(1, 6):
                s.cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': cx + 12 * i, 'y': cy + 8 * i, 'id': 1}]})
            moved = s.state()['handle']
            need(abs(moved['left'] + 9 - cx) > 20, 'the handle did not follow the touch before the cancel')
            s.cdp.send('Input.dispatchTouchEvent', {'type': 'touchCancel', 'touchPoints': []})
            s.page.wait_for_timeout(200)
            seen = s.page.evaluate('()=>window.__seen')
            need(any(x.startswith('pointercancel') or x.startswith('lostpointercapture') for x in seen), 'the browser delivered no cancel event: %s' % seen)
            s.cdp.send('Emulation.setTouchEmulationEnabled', {'enabled': False})
            need(s.layer() == base, 'a cancelled drag changed the origin: %s' % s.layer())
            need(s.handle_error() <= HANDLE_TOLERANCE_PX, 'handle did not return to the stored origin after the cancel')
            no_errors(s)
            check_drag(s, (cx + 25, cy + 25), 'drag after cancel')
            return 'events %s' % seen
        finally:
            s.close()
    rep.run('%s press without move and cancelled drag' % backend, click_and_cancel)

    # 7. Keyboard: steps of 1 and 10, clamped at both ends.
    def keyboard():
        s = open_session((1280, 800))
        try:
            w, h = s.raster()
            s.set_layers(frost=(1, 1))
            s.page.locator('#handle').focus()
            for key in ('ArrowLeft', 'ArrowLeft', 'ArrowUp', 'Shift+ArrowUp'):
                s.page.keyboard.press(key)
                s.settle()
            need((s.layer()['x'], s.layer()['y']) == (0, 0), 'keyboard clamp at the top-left: %s' % s.layer())
            s.page.keyboard.press('ArrowRight'); s.settle()
            s.page.keyboard.press('Shift+ArrowDown'); s.settle()
            need((s.layer()['x'], s.layer()['y']) == (1, 10), 'keyboard steps: %s' % s.layer())
            s.set_layers(frost=(w - 2, h - 2))
            s.page.locator('#handle').focus()
            for key in ('ArrowRight', 'ArrowRight', 'Shift+ArrowDown'):
                s.page.keyboard.press(key)
                s.settle()
            need((s.layer()['x'], s.layer()['y']) == (w - 1, h - 1), 'keyboard clamp at the bottom-right: %s' % s.layer())
            no_errors(s)
            return 'ok'
        finally:
            s.close()
    rep.run('%s arrow keys step and clamp' % backend, keyboard)

    # 8. Window resize between drags, including a window that shrinks the surface below 512 px.
    def resize():
        s = open_session((1280, 800))
        try:
            out = []
            for vp in ((1280, 800), (960, 640), (700, 700), (1920, 1080), (560, 700)):
                s.page.set_viewport_size({'width': vp[0], 'height': vp[1]})
                s.page.wait_for_timeout(120)
                exp = check_drag(s, D(+17, +11), 'drag @%dx%d' % vp)
                out.append((vp, round(s.state()['surface']['width']), exp))
            return json.dumps(out)
        finally:
            s.close()
    rep.run('%s drag after window resizes' % backend, resize)

    # 9. Backend switch keeps dragging correct (GPU backends only).
    if backend != 'cpu':
        other = 'webgl1' if backend != 'webgl1' else 'webgl2'

        def switch():
            s = open_session((1280, 800))
            try:
                a = check_drag(s, D(+20, +14), 'drag on ' + backend)
                s.page.select_option('#backend', other)
                s.page.wait_for_function("()=>!document.getElementById('backend').disabled&&!document.getElementById('exportPng').disabled&&document.getElementById('actual').textContent!=='Initializing…'", timeout=180000)
                st = s.state()
                need(st['actual'].split(' ')[0] == other and st['cpuHidden'] and st['gpuPresent'], 'switch to %s gave "%s"' % (other, st['actual']))
                b = check_drag(s, D(-18, +22), 'drag on ' + other)
                s.page.select_option('#backend', backend)
                s.page.wait_for_function("()=>!document.getElementById('backend').disabled&&!document.getElementById('exportPng').disabled&&document.getElementById('actual').textContent!=='Initializing…'", timeout=180000)
                need(s.state()['actual'].split(' ')[0] == backend, 'switching back landed on "%s"' % s.state()['actual'])
                c = check_drag(s, D(+9, -9), 'drag after switching back')
                return '%s -> %s -> %s: %s %s %s' % (backend, other, backend, a, b, c)
            finally:
                s.close()
        rep.run('%s drag across backend switches' % backend, switch)

    # 11. BUG-027: an applied edit keeps the chosen Zoom (the real surface size is measured, not the slider).
    def surface_wh(sess):
        r = sess.state()['surface']
        return r['width'], r['height']

    def expect_size(sess, z, label):
        w, h = sess.raster()
        sw, sh = surface_wh(sess)
        need(abs(sw - w * z / 100) <= 0.5 and abs(sh - h * z / 100) <= 0.5, '%s: surface %.1fx%.1f px, expected %.1fx%.1f at zoom %s' % (label, sw, sh, w * z / 100, h * z / 100, z))
        need(sess.state()['zoom'] == str(z), '%s: slider is %s' % (label, sess.state()['zoom']))

    for z in (50, 150, 200):
        def keeps(z=z):
            s = open_session((1280, 800))
            try:
                s.zoom(z)
                expect_size(s, z, 'after setting the slider')
                field = s.page.locator('#globalControls input[data-key="growthRadius"]')
                field.fill('61')
                field.press('Tab')
                s.settle()
                need(json.loads(s.page.input_value('#preset'))['growthRadius'] == 61, 'parameter edit was not applied')
                expect_size(s, z, 'after a parameter edit')
                s.page.locator('#layerEnabled').uncheck()
                s.settle()
                s.page.locator('#layerEnabled').check()
                s.settle()
                expect_size(s, z, 'after toggling a layer')
                check_drag(s, D(12, 9), 'drag')
                expect_size(s, z, 'after a drag')
                check_drag(s, D(-8, 6), 'second drag')
                expect_size(s, z, 'after a second drag')
                s.page.locator('#handle').focus()
                s.page.keyboard.press('ArrowRight')
                s.settle()
                expect_size(s, z, 'after an arrow key')
                s.page.click('#apply')
                s.settle()
                expect_size(s, z, 'after Apply JSON')
                s.page.click('#defaults')
                s.settle()
                expect_size(s, z, 'after Reset settings')
                s.zoom(100 if z != 100 else 150)
                s.page.locator('#layerEnabled').uncheck()
                s.settle()
                expect_size(s, 100, 'zoom changed after an edit, then edited again')
                no_errors(s)
                return 'zoom %d kept through 8 operations' % z
            finally:
                s.close()
        rep.run('%s zoom %d%% survives edits and drags' % (backend, z), keeps)

    def rect_zoom():
        s = open_session((1280, 800), ('rect', 320, 160))
        try:
            s.zoom(200)
            expect_size(s, 200, 'rectangular before the edit')
            s.set_layers(frost=(100, 60))
            expect_size(s, 200, 'rectangular after Apply of a preset')
            return 'surface %s' % (surface_wh(s),)
        finally:
            s.close()
    rep.run('%s rectangular 320x160 keeps zoom 200%%' % backend, rect_zoom)

    # Initial fit and loading a new source keep their current behaviour (controls, expected to pass before and after).
    def fit_unchanged():
        s = open_session((1280, 800), ('big', 1024, 512))
        try:
            sw, sh = surface_wh(s)
            need(abs(sw - 512) <= 0.5 and abs(sh - 256) <= 0.5, 'initial fit of a 1024x512 source is %.1fx%.1f, expected 512x256' % (sw, sh))
            field = s.page.locator('#globalControls input[data-key="growthRadius"]')
            field.fill('59')
            field.press('Tab')
            s.settle()
            sw, sh = surface_wh(s)
            need(abs(sw - 512) <= 0.5, 'an edit changed the fit width to %.1f' % sw)
            s.load_source(('small', 640, 320))
            s.zoom(150)
            expect_size(s, 150, 'zoom 150 on a 640x320 source')
            s.load_source(('other', 480, 480))
            sw, sh = surface_wh(s)
            need(abs(sw - 480) <= 0.5 and abs(sh - 480) <= 0.5, 'loading a new source gave %.1fx%.1f, the existing behaviour is the fit 480x480' % (sw, sh))
            field = s.page.locator('#globalControls input[data-key="growthRadius"]')
            field.fill('58')
            field.press('Tab')
            s.settle()
            sw, sh = surface_wh(s)
            need(abs(sw - 480) <= 0.5, 'an edit after loading a source jumped back to the old zoom: %.1f' % sw)
            s.page.click('#demo')
            s.page.wait_for_function("document.getElementById('assetLabel').textContent.startsWith('Demo')")
            s.settle()
            sw, sh = surface_wh(s)
            need(abs(sw - 512) <= 0.5, 'demo silhouette fit is %.1f, expected 512' % sw)
            no_errors(s)
            return 'fit and source loading unchanged'
        finally:
            s.close()
    rep.run('%s initial fit and loading a source are unchanged' % backend, fit_unchanged)

    # 10. The rendered frame changes where the dragged layer is visible, and equals the JSON-preset reference.
    def pixels():
        src = ('opaque', 512, 512)
        s = open_session((1280, 800), src)
        ref = None
        try:
            for name in ('branches', 'mist'):
                s.page.select_option('#layer', name)
                s.page.locator('#layerEnabled').uncheck()
                s.settle()
            s.page.select_option('#layer', 'frost')
            w, h, before = s.frame(16)
            old = (s.layer()['x'], s.layer()['y'])
            exp = check_drag(s, D(+40, +30), 'pixel drag')
            _, _, after = s.frame(16)
            changed = [i // 4 for i in range(0, len(before), 4) if before[i:i + 4] != after[i:i + 4]]
            need(len(changed) >= 1000, 'only %d pixels changed at frame 16: the dragged layer is not visible there' % len(changed))
            xs = [p % w for p in changed]
            ys = [p // w for p in changed]
            box = (min(xs), min(ys), max(xs), max(ys))
            for label, pt in (('old origin', old), ('new origin', exp)):
                need(box[0] <= pt[0] <= box[2] and box[1] <= pt[1] <= box[3], 'changed region %s misses the %s %s' % (box, label, pt))
            ref = open_session((1280, 800), src)
            for name in ('branches', 'mist'):
                ref.page.select_option('#layer', name)
                ref.page.locator('#layerEnabled').uncheck()
                ref.settle()
            ref.page.select_option('#layer', 'frost')
            ref.set_layers(frost=exp)
            _, _, expected = ref.frame(16)
            mism = sum(1 for i in range(0, len(after), 4) if after[i:i + 4] != expected[i:i + 4])
            need(mism == 0, 'frame after the drag differs from the JSON-preset reference in %d pixels' % mism)
            no_errors(s)
            return 'changed %d px, box %s, reference mismatch 0, sha256 %s' % (len(changed), box, hashlib.sha256(after).hexdigest()[:16])
        finally:
            s.close()
            if ref:
                ref.close()
    rep.run('%s frame changes at the dragged layer and matches the preset reference' % backend, pixels)


def probe_adapter(page, backend):
    return page.evaluate('''async b=>{const o={};
      try{const a=await navigator.gpu?.requestAdapter({powerPreference:'high-performance'});o.webgpu=a?{vendor:a.info.vendor,architecture:a.info.architecture,isFallbackAdapter:!!a.isFallbackAdapter}:null}catch(e){o.webgpu='error: '+e.message}
      const c=document.createElement('canvas'),g=c.getContext('webgl2');if(g){const x=g.getExtension('WEBGL_debug_renderer_info');o.webgl={renderer:g.getParameter(x?x.UNMASKED_RENDERER_WEBGL:g.RENDERER)}}else o.webgl=null;return o;}''', backend)


def main():
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('html', type=Path)
    ap.add_argument('--backend', choices=('webgl2', 'webgl1', 'webgpu', 'cpu'), required=True)
    ap.add_argument('--json', type=Path)
    a = ap.parse_args()
    from playwright.sync_api import sync_playwright
    html = a.html.resolve()
    if not html.is_file():
        print('build the standalone HTML first', file=sys.stderr)
        return 2
    args = ['--no-sandbox']
    if HARDWARE:
        args += ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--disable-gpu-sandbox', '--enable-features=WebGPUService', '--enable-unsafe-webgpu', '--enable-webgl']
    else:
        args += ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl'] + (['--enable-unsafe-webgpu'] if a.backend == 'webgpu' else [])
    rep = Report()
    out = {'html': str(html), 'htmlSha256': hashlib.sha256(html.read_bytes()).hexdigest(), 'backendRequested': a.backend,
           'gpuMode': 'hardware' if HARDWARE else 'software', 'launchArgs': args}
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True, executable_path=os.environ.get('BROWSER_EXECUTABLE'), args=args)
        try:
            out['browser'] = browser.version
            probe = browser.new_page()
            probe.goto(html.as_uri())
            out['adapter'] = probe_adapter(probe, a.backend)
            probe.close()
            if HARDWARE and a.backend != 'cpu':
                if a.backend == 'webgpu':
                    ad = out['adapter'].get('webgpu')
                    ok = isinstance(ad, dict) and not ad.get('isFallbackAdapter') and 'nvidia' in (ad.get('vendor') or '').lower()
                else:
                    gl = out['adapter'].get('webgl')
                    ok = bool(gl) and 'swiftshader' not in gl['renderer'].lower() and 'nvidia' in gl['renderer'].lower()
                if not ok:
                    rep.add('hardware adapter', 'FAIL', 'FX_GPU_MODE=hardware but adapter is ' + json.dumps(out['adapter']))
                else:
                    rep.add('hardware adapter', 'PASS', json.dumps(out['adapter']))
            if rep.code() == 0 or not HARDWARE:
                scenarios(browser, html, a.backend, rep)
        finally:
            browser.close()
    out['checks'] = rep.checks
    out['summary'] = {k: sum(1 for c in rep.checks if c['status'] == k) for k in ('PASS', 'FAIL', 'ERROR', 'NOT_RUN')}
    out['exitCode'] = rep.code()
    print(json.dumps({'summary': out['summary'], 'exitCode': out['exitCode'], 'htmlSha256': out['htmlSha256'], 'backend': a.backend, 'gpuMode': out['gpuMode']}))
    if a.json:
        a.json.parent.mkdir(parents=True, exist_ok=True)
        a.json.write_text(json.dumps(out, indent=1), encoding='utf-8')
    return rep.code()


if __name__ == '__main__':
    sys.exit(main())
