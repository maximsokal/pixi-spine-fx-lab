#!/usr/bin/env python3
"""Rolling Fog / Sandstorm layout acceptance (BUG-002).

    python scripts/test_air_layout_browser.py HTML --editor fog|sandstorm [--baseline HTML] [--json OUT]

Opens the standalone editor at the contract windows and checks what a user sees: the preview is really visible (sampled
with elementFromPoint, so clipping by any ancestor counts), the control panel scrolls on its own above 780 px, every
control can be brought into view, Tab never lands on a clipped control, a zoomed preview stays reachable at all four
corners, and the layout follows window resizes without a reload. With --baseline the canvas backing store (same frame, software GL, 1920x1080) must be identical to the baseline build.

Exit codes: 0 PASS, 1 FAIL, 2 ERROR.
"""
import argparse
import hashlib
import json
import os
import sys
from pathlib import Path

WINDOWS = ((960, 640), (1280, 800), (1440, 1000), (1920, 1080), (781, 900), (780, 900), (700, 900))
SINGLE_COLUMN_MAX = 780  # the existing @media(max-width:780px) breakpoint

FRACTION = '''()=>{const el=document.getElementById('preview'),r=el.getBoundingClientRect();let hit=0,tot=0;const N=12;
 for(let i=0;i<N;i++)for(let j=0;j<N;j++){const x=r.left+(i+.5)*r.width/N,y=r.top+(j+.5)*r.height/N;tot++;
  if(x>=0&&y>=0&&x<innerWidth&&y<innerHeight){const e=document.elementFromPoint(x,y);if(e&&el.contains(e))hit++;}}
 const c=el.querySelector('canvas'),cb=c.getBoundingClientRect(),c0=document.querySelector('#controls');
 return {fraction:hit/tot,preview:[r.left,r.top,r.width,r.height],canvas:[cb.width,cb.height],canvasAttr:[c.width,c.height],
  docScroll:[document.documentElement.scrollWidth,document.documentElement.scrollHeight],inner:[innerWidth,innerHeight],
  controls:{scrollHeight:c0.scrollHeight,clientHeight:c0.clientHeight,top:c0.getBoundingClientRect().top,bottom:c0.getBoundingClientRect().bottom},
  status:document.getElementById('status').textContent}}'''

CONTROLS = '''()=>{const root=document.getElementById('controls');
 const list=[...root.querySelectorAll('input,select,button,textarea,summary')].filter(e=>e.getClientRects().length&&!e.closest('details:not([open])')||e.tagName==='SUMMARY');
 const bad=[];let n=0;
 for(const e of list){e.scrollIntoView({block:'center',inline:'nearest'});const r=e.getBoundingClientRect();n++;
  // scrollIntoView also scrolls overflow:hidden containers, which a user cannot do: such a control is not reachable.
  let hiddenScroll=null;for(let a=e.parentElement;a;a=a.parentElement){const cs=getComputedStyle(a);if(/hidden|clip/.test(cs.overflowX+' '+cs.overflowY)&&(a.scrollTop>0||a.scrollLeft>0)){hiddenScroll=a;break;}}
  if(hiddenScroll){bad.push((e.id||e.tagName)+' is only reachable by scrolling an overflow:hidden ancestor ('+(hiddenScroll.id||hiddenScroll.tagName)+')');continue;}
  const x=r.left+r.width/2,y=r.top+r.height/2;
  if(!(x>=0&&y>=0&&x<innerWidth&&y<innerHeight)){bad.push((e.id||e.tagName)+' outside the window');continue;}
  const t=document.elementFromPoint(x,y);if(!(t&&(t===e||e.contains(t))))bad.push((e.id||e.tagName)+' covered by '+(t?(t.id||t.tagName):'nothing'));}
 return {count:n,bad};}'''

RESET_SCROLL = "()=>{window.scrollTo(0,0);const s=document.querySelector('section.viewport');s.scrollLeft=0;s.scrollTop=0;}"

CORNER = '''c=>{const el=document.getElementById('preview'),cv=el.querySelector('canvas');
 const [b,i]=({tl:['start','start'],tr:['start','end'],bl:['end','start'],br:['end','end']})[c];
 cv.scrollIntoView({block:b,inline:i});const r=cv.getBoundingClientRect();
 const x=c[1]==='l'?r.left+2:r.right-2,y=c[0]==='t'?r.top+2:r.bottom-2;
 if(!(x>=0&&y>=0&&x<innerWidth&&y<innerHeight))return 'corner '+c+' is outside the window ('+x.toFixed(0)+','+y.toFixed(0)+')';
 const t=document.elementFromPoint(x,y);return t&&el.contains(t)?null:'corner '+c+' is covered by '+(t&&(t.id||t.tagName));}'''

TABS = '''()=>{const e=document.activeElement;if(!e||e===document.body)return {ok:true,id:'body'};const r=e.getBoundingClientRect();
 const x=r.left+r.width/2,y=r.top+r.height/2;const inside=x>=0&&y>=0&&x<innerWidth&&y<innerHeight;
 const t=inside?document.elementFromPoint(x,y):null;
 return {ok:inside&&!!t&&(t===e||e.contains(t)),id:e.id||e.tagName,rect:[r.left,r.top,r.width,r.height],top:t?(t.id||t.tagName):'nothing'};}'''


class Report:
    def __init__(self):
        self.checks = []

    def run(self, name, fn):
        try:
            detail = fn()
            self.add(name, 'PASS', detail or '')
        except AssertionError as e:
            self.add(name, 'FAIL', str(e))
        except Exception as e:  # noqa: BLE001 - harness problems must not look like passes
            self.add(name, 'ERROR', type(e).__name__ + ': ' + str(e))

    def add(self, name, status, detail=''):
        self.checks.append({'name': name, 'status': status, 'detail': detail})
        print('%-5s %s %s' % (status, name, detail), flush=True)

    def code(self):
        st = {c['status'] for c in self.checks}
        return 2 if 'ERROR' in st else 1 if 'FAIL' in st else 0


def need(cond, message):
    if not cond:
        raise AssertionError(message)


def open_page(browser, html, size):
    page = browser.new_page(viewport={'width': size[0], 'height': size[1]}, offline=True, service_workers='block')
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(Path(html).resolve().as_uri())
    page.wait_for_function("()=>/ready/i.test(document.getElementById('status').textContent)&&document.getElementById('actual').textContent!=='Not initialized'", timeout=120000)
    page.wait_for_timeout(500)
    return page, errors


def measure(page):
    return page.evaluate(FRACTION)


def check_visible(page, size, label):
    m = measure(page)
    need(m['fraction'] == 1, '%s: only %.0f%% of the preview is visible (top %.0f px, window %dx%d)' % (label, m['fraction'] * 100, m['preview'][1], *size))
    ratio = m['canvas'][0] / m['canvas'][1]
    need(abs(ratio - 1) < 0.01 and m['canvasAttr'][0] == m['canvasAttr'][1], '%s: canvas is deformed %s attr %s' % (label, m['canvas'], m['canvasAttr']))
    return m


def check_two_column(page, size, label):
    m = measure(page)
    need(m['docScroll'][1] <= m['inner'][1] and m['docScroll'][0] <= m['inner'][0], '%s: the page scrolls as a whole: %s in a %s window' % (label, m['docScroll'], m['inner']))
    return m


def scenarios(browser, html, baseline, rep):
    for size in WINDOWS:
        two = size[0] > SINGLE_COLUMN_MAX

        def window(size=size, two=two):
            page, errors = open_page(browser, html, size)
            try:
                check_visible(page, size, 'right after opening')
                if two:
                    check_two_column(page, size, 'after opening')
                page.locator('details').evaluate_all('(els)=>els.forEach(e=>e.open=true)')
                page.wait_for_timeout(100)
                m = check_visible(page, size, 'with every section open')
                if two:
                    check_two_column(page, size, 'with every section open')
                    c = m['controls']
                    need(c['scrollHeight'] > c['clientHeight'] + 1, 'control panel does not scroll on its own (%s)' % c)
                    need(c['bottom'] <= size[1] + 1 and c['top'] >= 0, 'control panel is taller than the window: %s' % c)
                res = page.evaluate(CONTROLS)
                need(not res['bad'], 'controls that cannot be brought into view: %s' % res['bad'][:6])
                need(not errors, 'page errors: %s' % errors)
                return '%s: preview top %.0f, controls %d reachable, panel scroll %s' % ('2-col' if two else '1-col', m['preview'][1], res['count'], m['controls']['scrollHeight'] > m['controls']['clientHeight'])
            finally:
                page.close()
        rep.run('window %dx%d' % size, window)

    # Zoom: normal scale is visible at once, an enlarged preview stays reachable at all four corners (no negative overflow).
    for size in ((700, 900), (780, 900), (781, 900), (960, 640)):
        def zoom(size=size):
            page, errors = open_page(browser, html, size)
            try:
                out = []
                for z in ('.5', '1', '1.5'):
                    page.select_option('#zoom', z)
                    page.wait_for_timeout(150)
                    width = page.evaluate("()=>document.getElementById('preview').getBoundingClientRect().width")
                    need(abs(width - 512 * float(z)) < 1 or z == '1', 'zoom %s changed the preview size to %.0f px (the zoom keeps 512 x factor)' % (z, width))
                    if z != '1.5':
                        check_visible(page, size, 'zoom %s' % z)
                        out.append('zoom %s fully visible' % z)
                    else:
                        left = page.evaluate("()=>{const s=document.querySelector('section.viewport');s.scrollLeft=0;return [document.getElementById('preview').getBoundingClientRect().left,s.getBoundingClientRect().left]}")
                        need(left[0] >= left[1] - 0.5, 'zoom 1.5: the preview starts at x=%.1f, left of its container (x=%.1f) at scrollLeft=0' % (left[0], left[1]))
                        for corner in ('tl', 'tr', 'bl', 'br'):
                            page.evaluate(RESET_SCROLL)
                            bad = page.evaluate(CORNER, corner)
                            need(bad is None, 'zoom 1.5 at %dx%d: %s' % (size[0], size[1], bad))
                        out.append('zoom 1.5 width %.0f px, 4 corners reachable' % width)
                need(not errors, 'page errors: %s' % errors)
                return '; '.join(out)
            finally:
                page.close()
        rep.run('zoom 50%%/100%%/150%% corners at %dx%d' % size, zoom)

    # Negative controls: each oracle must reject a control that is deliberately covered, clipped or off-screen,
    # otherwise a pass proves nothing. These scenarios do not depend on the layout under test.
    def oracle_negative_controls():
        page, errors = open_page(browser, html, (1280, 800))
        try:
            page.locator('details').evaluate_all('(els)=>els.forEach(e=>e.open=true)')
            clean = page.evaluate(CONTROLS)
            need(not clean['bad'], 'clean page already reports problems: %s' % clean['bad'][:4])
            # 1. covered by an overlay
            page.evaluate("""()=>{const b=document.getElementById('play');b.scrollIntoView({block:'center'});const r=b.getBoundingClientRect();
              const o=document.createElement('div');o.id='negOverlay';o.style.cssText='position:fixed;z-index:2147483647;background:#f00;left:'+(r.left-2)+'px;top:'+(r.top-2)+'px;width:'+(r.width+4)+'px;height:'+(r.height+4)+'px';document.body.append(o);}""")
            res = page.evaluate(CONTROLS)
            need(any(x.startswith('play ') for x in res['bad']), 'CONTROLS accepted a covered #play button: %s' % res['bad'][:4])
            page.evaluate("()=>{document.getElementById('play').scrollIntoView({block:'center'});document.getElementById('play').focus();}")
            tab = page.evaluate(TABS)
            need(tab['id'] == 'play' and tab['ok'] is False, 'TABS accepted a covered focused button: %s' % tab)
            page.evaluate("()=>document.getElementById('negOverlay').remove()")
            # 2. clipped by an ancestor with overflow:hidden
            page.evaluate("()=>{const d=document.getElementById('bakePng').closest('details');d.id='negClip';d.style.cssText='max-height:12px;overflow:hidden';}")
            res = page.evaluate(CONTROLS)
            need(any(x.startswith('bakePng ') for x in res['bad']), 'CONTROLS accepted a clipped #bakePng button: %s' % res['bad'][:4])
            page.evaluate("()=>{document.getElementById('negClip').scrollTop=0;const e=document.getElementById('bakePng');e.focus({preventScroll:true});}")
            tab = page.evaluate(TABS)
            need(tab['id'] == 'bakePng' and tab['ok'] is False, 'TABS accepted a clipped focused button: %s' % tab)
            page.evaluate("()=>document.getElementById('negClip').style.cssText=''")
            # 3. positioned outside the window
            page.evaluate("()=>{const d=document.getElementById('developerWebgl');d.style.cssText='position:fixed;left:-900px;top:10px';}")
            res = page.evaluate(CONTROLS)
            need(any(x.startswith('developerWebgl ') for x in res['bad']), 'CONTROLS accepted an off-screen button: %s' % res['bad'][:4])
            return 'covered, clipped and off-screen controls are all rejected by CONTROLS and TABS'
        finally:
            page.close()
    rep.run('oracle negative controls (covered / clipped / off-screen)', oracle_negative_controls)

    # Keyboard: every Tab stop is visible (the browser must be able to scroll it into view).
    def keyboard():
        size = (1280, 800)
        page, errors = open_page(browser, html, size)
        try:
            page.locator('details').evaluate_all('(els)=>els.forEach(e=>e.open=true)')
            page.evaluate('()=>{document.activeElement&&document.activeElement.blur();window.scrollTo(0,0)}')
            count = page.evaluate("()=>[...document.querySelectorAll('input,select,button,textarea,summary,a[href]')].filter(e=>e.getClientRects().length&&!e.disabled&&e.tabIndex>=0).length")
            seen, bad = 0, []
            for _ in range(count + 1):
                page.keyboard.press('Tab')
                r = page.evaluate(TABS)
                seen += 1
                if not r['ok']:
                    bad.append(r['id'])
            for _ in range(8):
                page.keyboard.press('Shift+Tab')
                r = page.evaluate(TABS)
                if not r['ok']:
                    bad.append(r['id'])
            need(not bad, 'Tab stops that are clipped or outside the window: %s' % bad[:8])
            need(not errors, 'page errors: %s' % errors)
            return '%d Tab stops checked' % seen
        finally:
            page.close()
    rep.run('keyboard Tab order at 1280x800', keyboard)

    # Resizing the window without a reload re-flows the layout, across the 780/781 breakpoint and back.
    def resize():
        page, errors = open_page(browser, html, (1920, 1080))
        try:
            steps = []
            for size in ((1920, 1080), (960, 640), (1280, 800), (781, 900), (780, 900), (700, 900), (1440, 1000), (960, 640)):
                page.set_viewport_size({'width': size[0], 'height': size[1]})
                page.wait_for_timeout(150)
                check_visible(page, size, 'after resizing to %dx%d' % size)
                if size[0] > SINGLE_COLUMN_MAX:
                    check_two_column(page, size, 'after resizing to %dx%d' % size)
                steps.append('%dx%d' % size)
            need(not errors, 'page errors: %s' % errors)
            return ' -> '.join(steps)
        finally:
            page.close()
    rep.run('window resizes without reload', resize)

    # The layout change must not touch the rendering: the canvas backing store (not a screenshot, which depends on the
    # sub-pixel position of the element) must be identical to the baseline build for the same frame.
    if baseline:
        def pixels():
            keep = "(()=>{const g=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(t,o){if(/webgl/.test(t))o=Object.assign({},o,{preserveDrawingBuffer:true});return g.call(this,t,o);};})();"
            digests = []
            for path in (baseline, html):
                page = browser.new_page(viewport={'width': 1920, 'height': 1080}, offline=True, service_workers='block')
                errors = []
                page.on('pageerror', lambda e: errors.append(str(e)))
                page.add_init_script(keep)
                try:
                    page.goto(Path(path).resolve().as_uri())
                    page.wait_for_function("()=>/ready/i.test(document.getElementById('status').textContent)&&document.getElementById('actual').textContent!=='Not initialized'", timeout=120000)
                    page.evaluate("()=>{const f=document.getElementById('frame');f.value=60;f.dispatchEvent(new Event('input'));}")
                    page.wait_for_timeout(800)
                    uri = page.evaluate("()=>document.querySelector('#preview canvas').toDataURL('image/png')")
                    need(uri.startswith('data:image/png;base64,') and len(uri) > 2000, 'empty canvas read-back')
                    digests.append(hashlib.sha256(uri.encode()).hexdigest())
                    need(not errors, 'page errors: %s' % errors)
                finally:
                    page.close()
            need(digests[0] == digests[1], 'canvas pixels differ from the baseline build (%s vs %s)' % (digests[0][:12], digests[1][:12]))
            return 'canvas backing store identical, sha256 %s' % digests[1][:16]
        rep.run('rendered canvas is identical to the baseline build', pixels)


def main():
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('html', type=Path)
    ap.add_argument('--editor', choices=('fog', 'sandstorm'), required=True)
    ap.add_argument('--baseline', type=Path)
    ap.add_argument('--json', type=Path)
    a = ap.parse_args()
    if not a.html.is_file() or (a.baseline and not a.baseline.is_file()):
        print('build the standalone HTML first', file=sys.stderr)
        return 2
    from playwright.sync_api import sync_playwright
    args = ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl']
    rep = Report()
    out = {'editor': a.editor, 'html': str(a.html), 'htmlSha256': hashlib.sha256(a.html.read_bytes()).hexdigest(), 'launchArgs': args}
    if a.baseline:
        out['baselineSha256'] = hashlib.sha256(a.baseline.read_bytes()).hexdigest()
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True, executable_path=os.environ.get('BROWSER_EXECUTABLE'), args=args)
        try:
            out['browser'] = browser.version
            scenarios(browser, a.html, a.baseline, rep)
        finally:
            browser.close()
    out['checks'] = rep.checks
    out['summary'] = {k: sum(1 for c in rep.checks if c['status'] == k) for k in ('PASS', 'FAIL', 'ERROR')}
    out['exitCode'] = rep.code()
    print(json.dumps({'summary': out['summary'], 'exitCode': out['exitCode'], 'htmlSha256': out['htmlSha256'], 'editor': a.editor}))
    if a.json:
        a.json.parent.mkdir(parents=True, exist_ok=True)
        a.json.write_text(json.dumps(out, indent=1), encoding='utf-8', newline='\n')
    return rep.code()


if __name__ == '__main__':
    sys.exit(main())
