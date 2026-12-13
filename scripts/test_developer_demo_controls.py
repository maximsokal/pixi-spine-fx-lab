#!/usr/bin/env python3
"""Negative controls of the developer-demo animation oracle against a REAL Sandstorm Developer ZIP (BUG-028).

python scripts/test_developer_demo_controls.py --zip developer-webgl.zip --target webgl [--output controls.json]
Exit codes follow the repository convention: 0 all expectations hold, 2 NOT RUN (backend unavailable / known
software-WebGPU signature on the unmodified demo), 1 any control did not fail as required.

Controls (each must FAIL with the stated reason; the unmodified demo must PASS):
  rendering-stopped  the demo's requestAnimationFrame loop is really stopped (counter proven flat);
  no-time-advance    virtual time is not advanced between the two samples;
  unchanged-image    ticks and render calls continue, but runtime.seek/pose.seek are ignored (image stays);
  render-skipped     runtime.seek keeps being called but app.render() does nothing: a completed seek is not a render.
"""
import argparse
import json
import os
from pathlib import Path

import developer_demo_oracle as oracle
from test_sandstorm_browser import archive, demo_response

CONTROLS = (('rendering-stopped', 'no demo render progress'),
            ('no-time-advance', 'did not advance'),
            ('unchanged-image', 'frozen'),
            ('render-skipped', 'no demo render progress'))


def scenario(browser, data, target, name):
    with archive(data) as z:
        page = browser.new_page(service_workers='block')
        try:
            o = oracle.Oracle(page, progress_timeout_ms=3000 if name == 'rendering-stopped' else None)

            def serve(route):
                response = demo_response(z, route.request.url)
                route.abort() if response is None else route.fulfill(status=200, content_type=response[0], body=response[1])

            page.route('**/*', serve)
            page.goto('https://sandstorm.test/offline.html')
            page.wait_for_function("['ready','error'].includes(document.getElementById('backend').dataset.state)", timeout=120000)
            pre = {}
            if name == 'rendering-stopped':
                page.evaluate('window.__fxProbe.frozen=true')
                before = page.evaluate('__fxProbe.rendered')
                page.wait_for_timeout(2500)
                pre = {'ticksBefore': before, 'ticksAfter2.5s': page.evaluate('__fxProbe.rendered')}
                pre['reallyStopped'] = pre['ticksBefore'] == pre['ticksAfter2.5s']
            elif name == 'no-time-advance':
                o.advance = lambda frames: None   # virtual time is never advanced between the samples
            elif name == 'unchanged-image':
                page.evaluate('window.__fxProbe.ignoreSeek=true')
            elif name == 'render-skipped':
                page.evaluate('()=>{PIXI.Application.prototype.render=function(){};}')
                before = page.evaluate('({seeks:__fxProbe.seeks,rendered:__fxProbe.rendered})')
                page.wait_for_timeout(1500)
                after = page.evaluate('({seeks:__fxProbe.seeks,rendered:__fxProbe.rendered})')
                pre = {'before': before, 'after': after,
                       'reallyStopped': after['seeks'] > before['seeks'] and after['rendered'] == before['rendered']}
            v = o.verdict(page.locator('canvas'), target)
            return dict(v, precondition=pre)
        finally:
            page.close()


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--zip', type=Path, required=True)
    ap.add_argument('--target', choices=('webgl', 'webgpu'), required=True)
    ap.add_argument('--output', type=Path)
    args = ap.parse_args()
    from playwright.sync_api import sync_playwright
    data = args.zip.read_bytes()
    out = {'target': args.target, 'controls': {}}
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True, executable_path=os.environ.get('BROWSER_EXECUTABLE'),
                                    args=['--enable-unsafe-webgpu'])
        try:
            out['browser'] = browser.version
            normal = scenario(browser, data, args.target, 'normal')
            out['normal'] = normal
            if normal['status'] == oracle.PASS:
                for name, reason in CONTROLS:
                    r = scenario(browser, data, args.target, name)
                    good = r['status'] == oracle.FAIL and reason in (r['reason'] or '') and r['precondition'].get('reallyStopped', True)
                    r['expected'] = 'FAIL containing %r' % reason
                    r['ok'] = good
                    out['controls'][name] = r
        finally:
            browser.close()
    if out['normal']['status'] == oracle.PASS:
        out['status'] = oracle.PASS if all(c['ok'] for c in out['controls'].values()) else oracle.FAIL
    else:
        out['status'] = out['normal']['status']
    if args.output:
        args.output.write_text(json.dumps(out, indent=2), encoding='utf-8')
    print(json.dumps({'status': out['status'], 'normal': out['normal']['status'],
                      'controls': {k: [v['status'], v['ok']] for k, v in out['controls'].items()}}))
    return oracle.exit_code(out['status'])


if __name__ == '__main__':
    raise SystemExit(main())
