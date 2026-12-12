"""Scratch probe (not part of the repo) for BUG-003: does the #play label match the real playback state?

Per editor: load the built HTML in Chromium, then record the label AND observed progress
(signature of #frame / #frameLabel / #time changes over ~1.2 s) at: startup, after Play, after
Pause, after Play+Reset, after Play+Reset settings (#defaults), after Play+preset load,
and after a one-shot run to its end. 'progress' is observed, never inferred from the label.
"""
import json, sys, time
from pathlib import Path
from playwright.sync_api import sync_playwright

B = Path(sys.argv[1]); OUT = Path(sys.argv[2]); names = sys.argv[3:]

SIG = """()=>['frame','frameLabel','time','timeLabel','scrub'].map(id=>{const e=document.getElementById(id);return e?(e.value!==undefined&&e.tagName==='INPUT'?e.value:e.textContent):''}).join('|')"""
LABEL = "()=>document.getElementById('play')?document.getElementById('play').textContent.trim():null"
READY = """()=>{const p=document.getElementById('play');if(!p||p.disabled||p.closest('fieldset:disabled'))return false;
 const s=document.getElementById('status');return !s||!/^(Initializing|Preparing|Loading)/i.test(s.textContent.trim());}"""
CLICK = "id=>{const e=document.getElementById(id);if(!e)return false;e.click();return true}"


def observe(page, ms=1300, step=260):
    sigs = []
    t0 = time.time()
    while (time.time() - t0) * 1000 < ms:
        sigs.append(page.evaluate(SIG)); page.wait_for_timeout(step)
    return len(set(sigs)) > 1


def state(page, tag, res):
    lab = page.evaluate(LABEL)
    prog = observe(page)
    res[tag] = {'label': lab, 'progressing': prog,
                'consistent': (lab == 'Pause') == prog}
    return res[tag]


def ensure_playing(pg):
    """Put the editor in REAL playing state judged by observed progress, not by the label."""
    for _ in range(3):
        if observe(pg, 800, 200): return True
        pg.evaluate(CLICK, 'play'); pg.wait_for_timeout(300)
    return observe(pg, 800, 200)


for name in names:
    f = B / (name + '.html')
    res = {'editor': name}
    errs = []
    try:
        with sync_playwright() as p:
            br = p.chromium.launch(headless=True, args=['--enable-unsafe-webgpu'])
            ctx = br.new_context(accept_downloads=True, viewport={'width': 1440, 'height': 1000})
            pg = ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)[:160]))
            pg.goto(f.resolve().as_uri())
            if pg.evaluate("!document.getElementById('play')"):
                res['skipped'] = 'no #play'; raise StopIteration
            try:
                pg.wait_for_function(READY, timeout=90000)
            except Exception as e:
                res['ready_timeout'] = True
            pg.wait_for_timeout(1500)
            res['hasApi'] = pg.evaluate("typeof window.EmbersEditor!=='undefined'||Object.keys(window).some(k=>/Editor$/.test(k)&&window[k]&&typeof window[k].getPlaying==='function')")
            state(pg, '1_startup', res)
            # steps 2-6 run in LOOP mode so playback cannot end by itself; one-shot is exercised in step 7
            res['loopMode'] = pg.evaluate('''()=>{const m=document.getElementById('mode');
              if(m){const o=[...m.options].find(o=>/loop/i.test(o.value));if(o&&m.value!==o.value){m.value=o.value;m.dispatchEvent(new Event('change',{bubbles:true}));}return 'mode='+(m.value);}
              const l=document.getElementById('loop');
              if(l){if(!l.checked){l.checked=true;l.dispatchEvent(new Event('change',{bubbles:true}));l.dispatchEvent(new Event('input',{bubbles:true}));}return 'loop.checked='+l.checked;}
              return 'no-mode-control';}''')
            pg.wait_for_timeout(500)
            pg.evaluate(CLICK, 'play'); pg.wait_for_timeout(300)
            state(pg, '2_after_play_click', res)
            pg.evaluate(CLICK, 'play'); pg.wait_for_timeout(300)
            state(pg, '3_after_second_click', res)
            # play again then Reset
            res['4_precondition_really_playing'] = ensure_playing(pg)
            for rid in ('reset', 'resetFrame', 'restart'):
                if pg.evaluate("id=>!!document.getElementById(id)", rid):
                    pg.evaluate(CLICK, rid); res['resetId'] = rid; break
            pg.wait_for_timeout(300)
            state(pg, '4_after_play_then_reset', res)
            # play then Reset settings (#defaults)
            if pg.evaluate("!!document.getElementById('defaults')"):
                res['5_precondition_really_playing'] = ensure_playing(pg)
                pre = pg.evaluate(LABEL)
                pg.evaluate(CLICK, 'defaults'); pg.wait_for_timeout(500)
                state(pg, '5_after_play_then_defaults', res); res['5_after_play_then_defaults']['labelBeforeDefaults'] = pre
            # preset load path
            if pg.evaluate("!!document.getElementById('savePreset')&&!!document.getElementById('presetFile')"):
                try:
                    res['6_precondition_really_playing'] = ensure_playing(pg)
                    with pg.expect_download(timeout=20000) as dl:
                        pg.evaluate(CLICK, 'savePreset')
                    path = dl.value.path()
                    pg.set_input_files('#presetFile', str(path)); pg.wait_for_timeout(700)
                    state(pg, '6_after_play_then_preset_load', res)
                except Exception as e:
                    res['6_preset_load_error'] = str(e)[:120]
            elif pg.evaluate("!!document.getElementById('apply')&&!!document.getElementById('preset')"):
                res['6_precondition_really_playing'] = ensure_playing(pg)
                pg.evaluate(CLICK, 'apply'); pg.wait_for_timeout(800)
                state(pg, '6_after_play_then_apply_preset', res)
            # one-shot completion
            mode = None
            if pg.evaluate("!!document.getElementById('mode')&&[...document.getElementById('mode').options].some(o=>/one/i.test(o.value))"):
                mode = pg.evaluate("()=>{const m=document.getElementById('mode');const o=[...m.options].find(o=>/one/i.test(o.value));m.value=o.value;m.dispatchEvent(new Event('change',{bubbles:true}));return o.value}")
            elif pg.evaluate("!!document.getElementById('loop')"):
                mode = pg.evaluate("()=>{const l=document.getElementById('loop');if(l.checked){l.checked=false;l.dispatchEvent(new Event('change',{bubbles:true}));l.dispatchEvent(new Event('input',{bubbles:true}))}return 'loop-unchecked'}")
            res['oneShotMode'] = mode
            pg.wait_for_timeout(600)
            pg.evaluate(CLICK, 'reset') if pg.evaluate("!!document.getElementById('reset')") else None
            pg.wait_for_timeout(300)
            pg.evaluate(CLICK, 'play') if not observe(pg, 600, 200) else None
            pg.wait_for_timeout(6000)   # longer than every one-shot duration (<= 120 frames @60fps, software GL slower)
            state(pg, '7_after_one_shot_end', res)
            br.close()
    except StopIteration:
        pass
    except Exception as e:
        res['error'] = str(e)[:200]
    res['pageErrors'] = errs[:3]
    (OUT / (name + '.json')).write_text(json.dumps(res, indent=1))
    print(name, json.dumps({k: (v if not isinstance(v, dict) else (v['label'], v['progressing'], v['consistent'])) for k, v in res.items() if k[0].isdigit() or k in ('error', 'skipped')}))
