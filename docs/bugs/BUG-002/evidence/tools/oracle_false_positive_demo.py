"""Shows that the CONTROLS/TABS oracle of fc87c8a accepted a deliberately covered button and the current one rejects it.
usage: python oracle_false_positive_demo.py OLD_test_air_layout_browser.py NEW_test_air_layout_browser.py HTML"""
import importlib.util, json, sys
from pathlib import Path
from playwright.sync_api import sync_playwright
def load(path, name):
    spec = importlib.util.spec_from_file_location(name, path); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m); return m
old, new, html = load(sys.argv[1], 'old_oracle'), load(sys.argv[2], 'new_oracle'), Path(sys.argv[3]).resolve().as_uri()
with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl'])
    out = {}
    for label, mod in (('fc87c8a', old), ('current', new)):
        pg = b.new_page(viewport={'width': 1280, 'height': 800}); pg.goto(html)
        pg.wait_for_function("()=>/ready/i.test(document.getElementById('status').textContent)", timeout=120000)
        pg.locator('details').evaluate_all('(els)=>els.forEach(e=>e.open=true)')
        pg.evaluate("""()=>{const b=document.getElementById('play');b.scrollIntoView({block:'center'});const r=b.getBoundingClientRect();
          const o=document.createElement('div');o.style.cssText='position:fixed;z-index:2147483647;background:#f00;left:'+(r.left-2)+'px;top:'+(r.top-2)+'px;width:'+(r.width+4)+'px;height:'+(r.height+4)+'px';document.body.append(o);}""")
        res = pg.evaluate(mod.CONTROLS)
        pg.evaluate("()=>{document.getElementById('play').focus();}")
        tab = pg.evaluate(mod.TABS)
        out[label] = {'covered_button_reported_by_CONTROLS': [x for x in res['bad'] if x.startswith('play')], 'TABS_ok_for_covered_focus': tab['ok']}
        pg.close()
    b.close()
print(json.dumps(out, indent=1))
