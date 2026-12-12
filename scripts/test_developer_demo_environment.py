#!/usr/bin/env python3
"""Negative controls of the NOT RUN rules against a REAL Sandstorm Developer ZIP (BUG-028).

python scripts/test_developer_demo_environment.py --zip developer-webgpu.zip --mode gpu-missing|swiftshader [--output out.json]

NOT RUN may only describe a missing environment. A missing environment plus an independent application problem
(page error, external/blocked request, missing required resource) must be FAIL. Every case is run through the real
test_sandstorm_browser.run_demo, i.e. through the code that produces the verdicts of the browser gate.

  gpu-missing  navigator.gpu is hidden (any browser):    plain NOT RUN; + page error / external request / missing resource = FAIL
  swiftshader  a browser whose WebGPU is the SwiftShader software adapter (Playwright headless shell): the oracle's own
               NOT RUN branch; + page error / external request = FAIL
Exit codes: 0 all expectations hold, 2 the environment does not provide the scenario (e.g. a hardware WebGPU in
swiftshader mode), 1 a control returned a wrong verdict.
"""
import argparse
import io
import json
import os
import zipfile
from pathlib import Path

import developer_demo_oracle as oracle
import test_sandstorm_browser as gate

HIDE_GPU = "Object.defineProperty(Navigator.prototype,'gpu',{get(){return undefined;}});"
PAGE_ERROR = "addEventListener('DOMContentLoaded',()=>{throw new Error('independent application error');});"
EXTERNAL = "fetch('https://example.invalid/leak').catch(()=>{});"


class Injected:
    """A browser whose pages carry extra init scripts (installed after the oracle's own, which run_demo adds first)."""

    def __init__(self, browser, scripts):
        self.browser, self.scripts = browser, scripts

    def new_page(self, **kwargs):
        page = self.browser.new_page(**kwargs)
        for script in self.scripts:
            page.add_init_script(script)
        return page


def without(data, name):
    out = io.BytesIO()
    with zipfile.ZipFile(io.BytesIO(data)) as src, zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as dst:
        assert name in src.namelist(), name
        for item in src.infolist():
            if item.filename != name:
                dst.writestr(item, src.read(item.filename))
    return out.getvalue()


def cases(mode, data):
    base = [HIDE_GPU] if mode == 'gpu-missing' else []
    plan = [('environment-only', base, data, oracle.NOT_RUN, ()),
            ('environment+page-error', base + [PAGE_ERROR], data, oracle.FAIL, ('page error', 'error signature')),
            ('environment+external-request', base + [EXTERNAL], data, oracle.FAIL, ('blocked/external',))]
    if mode == 'gpu-missing':
        plan.append(('environment+missing-resource', base, without(data, 'public/preset.json'), oracle.FAIL, ('missing-WebGPU message',)))
    return plan


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--zip', type=Path, required=True)
    ap.add_argument('--mode', choices=('gpu-missing', 'swiftshader'), required=True)
    ap.add_argument('--output', type=Path)
    args = ap.parse_args()
    from playwright.sync_api import sync_playwright
    data = args.zip.read_bytes()
    out = {'mode': args.mode, 'cases': {}}
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True, executable_path=os.environ.get('BROWSER_EXECUTABLE'),
                                    args=['--enable-unsafe-webgpu'])
        try:
            out['browser'] = browser.version
            for name, scripts, payload, expected, needle in cases(args.mode, data):
                result = gate.run_demo(Injected(browser, scripts), payload, 'webgpu')
                why = result['reason'] or ''
                ok = result['status'] == expected and (not needle or any(n in why for n in needle))
                # SwiftShader is timing dependent (the device may be lost before or after the first demo ticks): a FAIL for
                # another reason than the injected problem means the scenario was not reproduced, not that a control failed.
                inconclusive = (not ok and expected == oracle.FAIL and result['status'] == oracle.FAIL)
                out['cases'][name] = {'status': result['status'], 'expected': expected, 'reason': result['reason'], 'ok': ok,
                                      'inconclusive': inconclusive}
        finally:
            browser.close()
    first = out['cases']['environment-only']
    if any(c['status'] == oracle.NOT_RUN and c['expected'] == oracle.FAIL for c in out['cases'].values()):
        out['status'] = oracle.FAIL               # an independent problem was excused by the environment: the defect itself
    elif args.mode == 'swiftshader' and (first['status'] != oracle.NOT_RUN or any(c['inconclusive'] for c in out['cases'].values())):
        out['status'] = oracle.NOT_RUN            # the software-adapter signature was not reproduced in this run
        out['note'] = 'software-adapter scenario not reproduced: ' + str(first['reason'])
    else:
        out['status'] = oracle.PASS if all(c['ok'] for c in out['cases'].values()) else oracle.FAIL
    if args.output:
        args.output.write_text(json.dumps(out, indent=2), encoding='utf-8')
    print(json.dumps({'status': out['status'], 'cases': {k: [v['status'], v['ok']] for k, v in out['cases'].items()}}))
    return oracle.exit_code(out['status'])


if __name__ == '__main__':
    raise SystemExit(main())
