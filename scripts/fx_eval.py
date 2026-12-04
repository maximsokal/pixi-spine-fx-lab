#!/usr/bin/env python3
"""Proof-driven FX eval harness for standalone editor HTMLs.

Runs declarative assertions against an editor HTML in headless Chrome
(Playwright) and writes eval-report.json with honest PASS/FAIL/NOT RUN
evidence. The browser context is offline; no network requests are allowed.

Spec format (JSON, version 1)::

    {
      "version": 1,
      "name": "motion-lab-smoke",
      "assertions": [
        {"id": "editor.mounted", "kind": "exists", "selector": "#surface canvas"},
        {"id": "editor.ready", "kind": "text", "selector": "#status", "expected": "Ready"},
        {"id": "canvas.painted", "kind": "pixels", "selector": "#canvas",
         "expected": {"mode": "nonempty", "minPixels": 100}},
        {"id": "frame.seek", "kind": "js", "expr": "...", "expected": "47"},
        {"id": "canvas.repainted", "kind": "pixels", "selector": "#canvas",
         "expected": {"mode": "changed", "minPixels": 100}}
      ]
    }

Assertion keys: ``id``, ``kind``, ``selector``, ``expr``, ``expected``,
``tolerance``, ``screenshot``.

Kinds:
  exists          selector present in the DOM.
  text            selector text; expected is a string (exact match) or
                  {"equals": string} / {"contains": string}.
  value           selector input value equals expected (string).
  js              evaluate expr in the page; compare the result to expected
                  (any JSON value) with optional absolute numeric tolerance.
                  Without expected the result must be truthy.
  pixels          screenshot of selector (or of the page) is non-uniform
                  ("nonempty": pixels differing from the modal colour >=
                  minPixels) or differs from the previous pixels assertion
                  ("changed"). expected may be an int (minPixels) or
                  {"mode": "nonempty"|"changed", "minPixels": int,
                   "region": [x, y, w, h]}.
  file            with selector: click it, save the download into the output
                  dir (expected optionally names the file). Without selector:
                  expected names an existing file in the output dir.
  noPageErrors    no uncaught page errors so far.
  noNetworkRequests  no http(s) requests so far.

An assertion that cannot be measured (requested backend unavailable, page
failed to load, Pillow missing) is reported NOT RUN with a reason in
``detail`` - never upgraded to PASS. A FAIL does not abort the run unless
``--fail-fast`` is given. Every failure is screenshotted into the output dir.

CLI::

    fx_eval.py --html editor.html --spec eval.json --output evidence-dir \
        [--backend webgl1|webgl2|webgpu] [--timeout seconds] [--fail-fast]

Exit codes: 0 all assertions PASS, 1 any FAIL, 2 any NOT RUN.

RED -> GREEN regression gate (same harness, two builds)::

    fx_eval.py --gate gate.json --baseline before.html --candidate after.html \
        --output evidence-dir [--backend webgl1|webgl2|webgpu]

Gate spec format (JSON, version 1)::

    {
      "version": 1,
      "name": "motion-lab-regression",
      "eval": "motion_lab_smoke.json",
      "fixed": ["canvas.repainted"]
    }

``eval`` is a safe relative path resolved against the gate spec's directory.
Every assertion listed in ``fixed`` must be FAIL on the baseline HTML (the
stored RED run) and PASS on the candidate (GREEN); every other assertion must
stay PASS on both sides. The evidence directory receives
``baseline/eval-report.json``, ``candidate/eval-report.json`` and
``gate-report.json`` (per-assertion transitions, verdicts, report/HTML/spec
SHA256 digests). An assertion that is NOT RUN on either side is reported
NOT RUN, never upgraded to PASS, and a baseline that already passes where RED
was expected is a FAIL (invalid RED premise), not a GREEN. Gate exit codes
match single-run mode: 0 PASS, 1 FAIL, 2 NOT RUN.
"""
import argparse
import hashlib
import io
import json
import math
import os
import re
from datetime import datetime, timezone
from pathlib import Path, PurePosixPath

VERSION = 1
GATE_VERSION = 1
BACKENDS = ('webgl1', 'webgl2', 'webgpu')
KINDS = ('exists', 'text', 'value', 'js', 'pixels', 'file', 'noPageErrors', 'noNetworkRequests')
STATUS = ('PASS', 'FAIL', 'NOT RUN')
TRANSITIONS = ('FIXED', 'STILL PASS', 'REGRESSED', 'STILL BROKEN', 'NOT RUN', 'MISSING')
VERDICTS = ('ok', 'fail', 'unverified')
ASSERTION_KEYS = {'id', 'kind', 'selector', 'expr', 'expected', 'tolerance', 'screenshot'}
ID_PATTERN = re.compile(r'[a-z][A-Za-z0-9._-]*')
HEX64 = re.compile(r'[0-9a-f]{64}')
REPORT_NAME = 'eval-report.json'
GATE_NAME = 'gate-report.json'


class SpecError(ValueError):
    """Invalid eval spec, HTML path or output directory."""


def require(condition, message):
    if not condition:
        raise SpecError(message)


# --- spec validation -------------------------------------------------------

def normalize_text_expected(expected):
    """Return (mode, needle) for a text assertion; mode is equals or contains."""
    if isinstance(expected, str):
        return 'equals', expected
    require(isinstance(expected, dict) and len(expected) == 1 and
            next(iter(expected)) in ('equals', 'contains'),
            'text expected must be a string or {"equals"|"contains": string}')
    mode, needle = next(iter(expected.items()))
    require(isinstance(needle, str), 'text expected value must be a string')
    return mode, needle


def normalize_pixels_expected(expected):
    """Return {mode, minPixels, region} for a pixels assertion."""
    if expected is None:
        return {'mode': 'nonempty', 'minPixels': 1, 'region': None}
    if type(expected) is int:
        require(expected >= 0, 'pixels minPixels must be >= 0')
        return {'mode': 'nonempty', 'minPixels': expected, 'region': None}
    require(isinstance(expected, dict), 'pixels expected must be an int or an object')
    require(set(expected) <= {'mode', 'minPixels', 'region'},
            'pixels expected supports only mode/minPixels/region')
    mode = expected.get('mode', 'nonempty')
    require(mode in ('nonempty', 'changed'), 'pixels mode must be nonempty or changed')
    min_pixels = expected.get('minPixels', 1)
    require(type(min_pixels) is int and min_pixels >= 0, 'pixels minPixels must be an int >= 0')
    region = expected.get('region')
    if region is not None:
        require(isinstance(region, list) and len(region) == 4 and
                all(type(v) is int for v in region),
                'pixels region must be [x, y, width, height] integers')
        require(region[0] >= 0 and region[1] >= 0 and region[2] > 0 and region[3] > 0,
                'pixels region must have non-negative x/y and positive width/height')
    return {'mode': mode, 'minPixels': min_pixels, 'region': region}


def require_safe_relative(name):
    """Reject absolute, Windows-drive or parent-escaping relative paths."""
    require(isinstance(name, str) and name and '\\' not in name and not name.startswith('/'),
            'file path must be a relative POSIX path')
    pure = PurePosixPath(name)
    require(pure.parts and all(part not in ('', '.', '..') for part in pure.parts) and
            not pure.is_absolute(), 'unsafe file path: ' + name)
    return pure


def validate_assertion(assertion, seen_ids):
    require(isinstance(assertion, dict), 'assertion must be an object')
    unknown = set(assertion) - ASSERTION_KEYS
    require(not unknown, 'unknown assertion keys: ' + ', '.join(sorted(unknown)))
    require('id' in assertion and 'kind' in assertion, 'assertion requires id and kind')
    ident = assertion['id']
    require(isinstance(ident, str) and ID_PATTERN.fullmatch(ident),
            'invalid assertion id: ' + repr(ident))
    require(ident not in seen_ids, 'duplicate assertion id: ' + ident)
    seen_ids.add(ident)
    kind = assertion['kind']
    require(kind in KINDS, 'invalid assertion kind: ' + repr(kind))
    if 'selector' in assertion:
        require(isinstance(assertion['selector'], str) and assertion['selector'].strip(),
                'selector must be a non-empty string: ' + ident)
    if 'expr' in assertion:
        require(isinstance(assertion['expr'], str) and assertion['expr'].strip(),
                'expr must be a non-empty string: ' + ident)
    if 'screenshot' in assertion:
        require(type(assertion['screenshot']) is bool, 'screenshot must be a boolean: ' + ident)
    tolerance = assertion.get('tolerance')
    if tolerance is not None:
        require(is_number(tolerance) and tolerance >= 0,
                'tolerance must be a finite number >= 0: ' + ident)
        require(kind == 'js', 'tolerance is only supported for js assertions: ' + ident)
        require('expected' in assertion and is_number(assertion['expected']),
                'tolerance requires a numeric expected value: ' + ident)
    if kind in ('exists', 'text', 'value'):
        require('selector' in assertion, kind + ' assertion requires selector: ' + ident)
    if kind == 'text':
        require('expected' in assertion, 'text assertion requires expected: ' + ident)
        normalize_text_expected(assertion['expected'])
    if kind == 'value':
        require(isinstance(assertion.get('expected'), str),
                'value assertion requires a string expected: ' + ident)
    if kind == 'js':
        require('expr' in assertion, 'js assertion requires expr: ' + ident)
    if kind == 'pixels':
        normalize_pixels_expected(assertion.get('expected'))
    if kind == 'file':
        require('selector' in assertion or 'expected' in assertion,
                'file assertion requires selector (download) or expected (existing file): ' + ident)
        if 'expected' in assertion:
            require_safe_relative(assertion['expected'])
        if 'selector' not in assertion:
            require(isinstance(assertion['expected'], str), 'file expected must be a string: ' + ident)
    if kind in ('noPageErrors', 'noNetworkRequests'):
        for key in ('selector', 'expr', 'expected', 'tolerance'):
            require(key not in assertion, kind + ' assertion does not accept ' + key + ': ' + ident)


def validate_spec(spec):
    require(isinstance(spec, dict), 'spec must be a JSON object')
    require(set(spec) == {'version', 'name', 'assertions'},
            'spec requires exactly version, name and assertions')
    require(type(spec['version']) is int and spec['version'] == VERSION,
            'unsupported spec version: ' + repr(spec['version']))
    require(isinstance(spec['name'], str) and spec['name'].strip(), 'spec name required')
    require(isinstance(spec['assertions'], list) and spec['assertions'],
            'spec assertions must be a non-empty list')
    try:
        json.dumps(spec, allow_nan=False)
    except (TypeError, ValueError) as exc:
        raise SpecError('spec must contain finite JSON values') from exc
    seen = set()
    for assertion in spec['assertions']:
        validate_assertion(assertion, seen)
    return spec


def load_spec(path):
    try:
        spec = json.loads(Path(path).read_text(encoding='utf-8'))
    except (OSError, ValueError) as exc:
        raise SpecError('cannot read spec ' + str(path) + ': ' + str(exc)) from exc
    return validate_spec(spec)


# --- gate spec -------------------------------------------------------------

def validate_gate_spec(gate):
    """Validate a RED -> GREEN gate spec; returns it unchanged."""
    require(isinstance(gate, dict), 'gate spec must be a JSON object')
    require(set(gate) == {'version', 'name', 'eval', 'fixed'},
            'gate spec requires exactly version, name, eval and fixed')
    require(type(gate['version']) is int and gate['version'] == GATE_VERSION,
            'unsupported gate spec version: ' + repr(gate['version']))
    require(isinstance(gate['name'], str) and gate['name'].strip(), 'gate spec name required')
    require_safe_relative(gate['eval'])
    require(isinstance(gate['fixed'], list), 'gate fixed must be a list of assertion ids')
    seen = set()
    for ident in gate['fixed']:
        require(isinstance(ident, str) and ID_PATTERN.fullmatch(ident),
                'invalid fixed assertion id: ' + repr(ident))
        require(ident not in seen, 'duplicate fixed assertion id: ' + ident)
        seen.add(ident)
    return gate


def load_gate_spec(path):
    try:
        gate = json.loads(Path(path).read_text(encoding='utf-8'))
    except (OSError, ValueError) as exc:
        raise SpecError('cannot read gate spec ' + str(path) + ': ' + str(exc)) from exc
    return validate_gate_spec(gate)


def sha256_bytes(data):
    return hashlib.sha256(data).hexdigest()


def sha256_file(path):
    digest = hashlib.sha256()
    with open(path, 'rb') as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b''):
            digest.update(chunk)
    return digest.hexdigest()


def spec_digest(spec):
    """Stable SHA256 of the canonical spec JSON, independent of key order."""
    canonical = json.dumps(spec, sort_keys=True, separators=(',', ':'), allow_nan=False)
    return sha256_bytes(canonical.encode('utf-8'))


# --- comparison ------------------------------------------------------------

def is_number(value):
    return type(value) in (int, float) and math.isfinite(value)


def json_equal(actual, expected):
    """Strict JSON equality: booleans never equal numbers, numbers compare by value."""
    if isinstance(actual, bool) or isinstance(expected, bool):
        return isinstance(actual, bool) and isinstance(expected, bool) and actual == expected
    if is_number(actual) and is_number(expected):
        return actual == expected
    if type(actual) is not type(expected) and not (isinstance(actual, (int, float)) and
                                                   isinstance(expected, (int, float))):
        return False
    if isinstance(actual, dict):
        return (isinstance(expected, dict) and actual.keys() == expected.keys() and
                all(json_equal(actual[key], expected[key]) for key in actual))
    if isinstance(actual, list):
        return (isinstance(expected, list) and len(actual) == len(expected) and
                all(json_equal(a, b) for a, b in zip(actual, expected)))
    return actual == expected


def compact(value, limit=200):
    text = json.dumps(value, sort_keys=True, default=str)
    return text if len(text) <= limit else text[:limit - 3] + '...'


def compare(actual, expected, tolerance=None):
    """Return (ok, detail) comparing one measured value to its expectation."""
    if tolerance is not None:
        if is_number(actual) and is_number(expected):
            delta = abs(actual - expected)
            ok = delta <= tolerance
            return ok, 'abs(%s - %s) = %s %s tolerance %s' % (
                compact(actual), compact(expected), compact(delta),
                '<=' if ok else '>', compact(tolerance))
        return False, 'tolerance requires numeric actual and expected (got %s and %s)' % (
            compact(actual), compact(expected))
    ok = json_equal(actual, expected)
    return ok, '' if ok else 'actual %s != expected %s' % (compact(actual), compact(expected))


# --- report ----------------------------------------------------------------

def utc_now():
    return datetime.now(timezone.utc).isoformat(timespec='seconds').replace('+00:00', 'Z')


def summarize(results):
    return {
        'pass': sum(1 for r in results if r['status'] == 'PASS'),
        'fail': sum(1 for r in results if r['status'] == 'FAIL'),
        'notRun': sum(1 for r in results if r['status'] == 'NOT RUN'),
    }


def report_status(summary):
    if summary['fail']:
        return 'FAIL'
    if summary['notRun']:
        return 'NOT RUN'
    return 'PASS'


def not_run_result(assertion, reason):
    """An honest NOT RUN: no fabricated actual value, always a reason."""
    return {'id': assertion['id'], 'kind': assertion['kind'], 'status': 'NOT RUN',
            'actual': None, 'expected': assertion.get('expected'), 'detail': reason}


def validate_report(report):
    require(isinstance(report, dict), 'report must be a JSON object')
    required = {'version', 'name', 'html', 'backend', 'startedAt', 'assertions', 'summary'}
    require(required <= set(report), 'missing report fields: ' + ', '.join(sorted(required - set(report))))
    require(type(report['version']) is int and report['version'] == VERSION,
            'unsupported report version')
    require(isinstance(report['name'], str) and report['name'].strip(), 'report name required')
    require(isinstance(report['html'], str) and report['html'], 'report html required')
    require(report['backend'] in BACKENDS, 'invalid report backend')
    require(isinstance(report['startedAt'], str) and report['startedAt'], 'report startedAt required')
    results = report['assertions']
    require(isinstance(results, list) and results, 'report assertions required')
    ids = []
    for result in results:
        require(isinstance(result, dict), 'assertion result must be an object')
        require({'id', 'kind', 'status', 'actual', 'expected', 'detail'} <= set(result),
                'assertion result fields missing')
        require(result['kind'] in KINDS, 'invalid assertion result kind')
        require(result['status'] in STATUS, 'invalid assertion result status')
        require(isinstance(result['detail'], str), 'assertion detail must be a string')
        ids.append(result['id'])
        if result['status'] == 'NOT RUN':
            require(result['actual'] is None and result['detail'].strip(),
                    'NOT RUN requires a reason and no fabricated actual: ' + str(result['id']))
    require(len(ids) == len(set(ids)), 'duplicate assertion ids in report')
    require(report['summary'] == summarize(results),
            'report summary must be computed from every assertion')
    if 'status' in report:
        require(report['status'] == report_status(report['summary']),
                'report status must be computed from every assertion')


# --- pixels ----------------------------------------------------------------

def decode_png(data):
    from PIL import Image
    with Image.open(io.BytesIO(data)) as image:
        return image.convert('RGBA')


def image_metrics(image):
    """Cadence-free pixel metrics: modal colour is treated as the background."""
    total = image.width * image.height
    colors = image.getcolors(maxcolors=total) or []
    background = max(colors)[0] if colors else 0
    return {'backgroundPixels': background, 'nonBackgroundPixels': total - background,
            'distinctColors': len(colors), 'width': image.width, 'height': image.height}


def changed_pixels(previous, current):
    if previous.size != current.size:
        return None
    before, after = previous.tobytes(), current.tobytes()
    return sum(1 for i in range(0, len(before), 4) if before[i:i + 4] != after[i:i + 4])


def capture(page, selector, region):
    if selector:
        shot = page.locator(selector).first.screenshot()
    else:
        shot = page.screenshot()
    image = decode_png(shot)
    if region is not None:
        x, y, width, height = region
        require(x + width <= image.width and y + height <= image.height,
                'pixels region %r outside screenshot %dx%d' % (region, image.width, image.height))
        image = image.crop((x, y, x + width, y + height))
    return image


# --- assertions ------------------------------------------------------------

def save_screenshot(page, output, assertion_id):
    target = output / (assertion_id + '.png')
    try:
        page.screenshot(path=str(target), full_page=True)
        return target.name
    except Exception:
        return None


def run_assertion(page, assertion, output, timeout, previous_pixels, page_errors, network_requests):
    """Execute one assertion; return (result, pixels image or None)."""
    kind = assertion['kind']
    result = {'id': assertion['id'], 'kind': kind, 'status': 'PASS',
              'actual': None, 'expected': assertion.get('expected'), 'detail': ''}
    image = None
    ok = False
    detail = ''
    wait_ms = timeout * 1000
    try:
        if kind == 'exists':
            page.wait_for_selector(assertion['selector'], state='attached', timeout=wait_ms)
            count = page.locator(assertion['selector']).count()
            result['actual'] = count
            result['expected'] = assertion.get('expected', 'present')
            ok = count >= 1
            detail = '%d element(s) match %s' % (count, assertion['selector'])
        elif kind == 'text':
            page.wait_for_selector(assertion['selector'], state='attached', timeout=wait_ms)
            text = page.locator(assertion['selector']).first.inner_text()
            mode, needle = normalize_text_expected(assertion['expected'])
            result['actual'] = text
            ok = text == needle if mode == 'equals' else needle in text
            detail = 'text must %s %s' % (mode, compact(needle))
        elif kind == 'value':
            page.wait_for_selector(assertion['selector'], state='attached', timeout=wait_ms)
            value = page.locator(assertion['selector']).first.input_value()
            result['actual'] = value
            ok = value == assertion['expected']
            detail = 'input value must equal ' + compact(assertion['expected'])
        elif kind == 'js':
            value = page.evaluate(assertion['expr'])
            result['actual'] = value
            if 'expected' in assertion:
                ok, detail = compare(value, assertion['expected'], assertion.get('tolerance'))
            else:
                ok = bool(value)
                detail = 'expression result must be truthy'
        elif kind == 'pixels':
            from PIL import Image  # noqa: F401 - capability probe
            expected = normalize_pixels_expected(assertion.get('expected'))
            image = capture(page, assertion.get('selector'), expected['region'])
            metrics = image_metrics(image)
            actual = {'mode': expected['mode'], 'minPixels': expected['minPixels'],
                      'width': image.width, 'height': image.height,
                      'distinctColors': metrics['distinctColors']}
            if expected['mode'] == 'nonempty':
                actual['changedPixels'] = metrics['nonBackgroundPixels']
                actual['backgroundPixels'] = metrics['backgroundPixels']
                ok = metrics['nonBackgroundPixels'] >= expected['minPixels']
                detail = 'non-background pixels must be >= %d' % expected['minPixels']
            elif previous_pixels is None:
                actual['changedPixels'] = None
                detail = 'changed mode requires an earlier pixels assertion'
            elif previous_pixels.size != image.size:
                actual['changedPixels'] = None
                detail = 'screenshot size changed from %dx%d to %dx%d' % (
                    previous_pixels.width, previous_pixels.height, image.width, image.height)
            else:
                changed = changed_pixels(previous_pixels, image)
                actual['changedPixels'] = changed
                ok = changed >= expected['minPixels']
                detail = 'changed pixels must be >= %d' % expected['minPixels']
            result['actual'] = actual
        elif kind == 'file':
            if assertion.get('selector'):
                with page.expect_download(timeout=wait_ms) as download_info:
                    page.locator(assertion['selector']).first.click()
                download = download_info.value
                name = assertion.get('expected') or download.suggested_filename
                name = re.sub(r'[^A-Za-z0-9._-]', '-', Path(name).name) or 'download.bin'
                target = output / name
                download.save_as(target)
                result['actual'] = {'file': name, 'bytes': target.stat().st_size}
                result['expected'] = assertion.get('expected', name)
                ok = target.is_file()
                detail = 'download must be saved as ' + name
            else:
                name = assertion['expected']
                target = output / name
                exists = target.is_file()
                result['actual'] = {'file': name, 'exists': exists,
                                    'bytes': target.stat().st_size if exists else None}
                ok = exists
                detail = 'file must exist in the output directory: ' + name
        elif kind == 'noPageErrors':
            result['actual'] = list(page_errors)
            result['expected'] = []
            ok = not page_errors
            detail = 'no uncaught page errors'
        elif kind == 'noNetworkRequests':
            result['actual'] = list(network_requests)
            result['expected'] = []
            ok = not network_requests
            detail = 'no http(s) requests'
        else:  # pragma: no cover - validate_spec rejects unknown kinds
            raise SpecError('unknown assertion kind: ' + kind)
    except ImportError as exc:
        result.update(status='NOT RUN', actual=None,
                      detail='pixels assertions require Pillow: ' + one_line(exc))
        return result, None
    except Exception as exc:
        result['status'] = 'FAIL'
        result['detail'] = one_line(exc)
        if result['actual'] is None and kind in ('exists', 'text', 'value'):
            try:
                result['actual'] = page.locator(assertion['selector']).count()
            except Exception:
                pass
        screenshot = save_screenshot(page, output, assertion['id'])
        if screenshot:
            result['screenshot'] = screenshot
        return result, None
    if ok:
        result['status'] = 'PASS'
    else:
        result['status'] = 'FAIL'
        result['detail'] = detail
        screenshot = save_screenshot(page, output, assertion['id'])
        if screenshot:
            result['screenshot'] = screenshot
    if ok and assertion.get('screenshot'):
        screenshot = save_screenshot(page, output, assertion['id'])
        if screenshot:
            result['screenshot'] = screenshot
    return result, image


def one_line(exc):
    return ' '.join(str(exc).split())[:500]


# --- browser ---------------------------------------------------------------

def browser_args(backend):
    override = os.environ.get('FX_EVAL_BROWSER_ARGS')
    if override:
        args = json.loads(override)
        require(isinstance(args, list) and all(isinstance(arg, str) for arg in args),
                'FX_EVAL_BROWSER_ARGS must be a JSON list of strings')
        return args
    return ['--enable-unsafe-webgpu'] if backend == 'webgpu' else []


def backend_available(page, backend):
    """Probe the requested backend; return (available, reason when unavailable)."""
    if backend == 'webgpu':
        available = page.evaluate(
            'async () => {try {return !!(navigator.gpu && await navigator.gpu.requestAdapter());}'
            ' catch {return false;}}')
        return bool(available), 'navigator.gpu.requestAdapter() returned no adapter'
    name = 'webgl2' if backend == 'webgl2' else 'webgl'
    available = page.evaluate(
        "(name) => {try {return !!document.createElement('canvas').getContext(name);}"
        " catch {return false;}}", name)
    return bool(available), name + ' context could not be created'


# --- runner ----------------------------------------------------------------

def run(html, spec, output, backend='webgl2', timeout=30.0, fail_fast=False, headed=False):
    """Execute the spec against the HTML and always write eval-report.json."""
    html = Path(html)
    output = Path(output)
    validate_spec(spec)
    require(backend in BACKENDS, 'backend must be one of ' + ', '.join(BACKENDS))
    require(is_number(timeout) and timeout > 0, 'timeout must be a positive number of seconds')
    require(html.is_file(), 'HTML file not found: ' + str(html))
    if output.exists():
        require(output.is_dir(), 'output path is not a directory: ' + str(output))
        require(not any(output.iterdir()), 'evidence directory must be empty: ' + str(output))
    else:
        output.mkdir(parents=True)

    report = {'version': spec['version'], 'name': spec['name'], 'html': str(html.resolve()),
              'backend': backend, 'startedAt': utc_now(), 'assertions': [],
              'summary': {'pass': 0, 'fail': 0, 'notRun': 0}}
    results = report['assertions']
    page_errors = []
    network_requests = []
    previous_pixels = None
    failed_id = None
    pending = 'harness did not run'

    try:
        from playwright.sync_api import sync_playwright
    except ImportError as exc:
        pending = 'Playwright is not installed: ' + one_line(exc)
    else:
        try:
            with sync_playwright() as playwright:
                browser = playwright.chromium.launch(
                    headless=not headed,
                    executable_path=os.environ.get('BROWSER_EXECUTABLE'),
                    args=browser_args(backend))
                report['browser'] = browser.version
                page = browser.new_page(offline=True, accept_downloads=True,
                                        viewport={'width': 1440, 'height': 1000},
                                        service_workers='block')
                page.on('pageerror', lambda error: page_errors.append(str(error)))
                page.on('request', lambda request: network_requests.append(request.url)
                        if request.url.startswith(('http:', 'https:')) else None)
                try:
                    page.goto(html.resolve().as_uri(), wait_until='load', timeout=timeout * 1000)
                except Exception as exc:
                    pending = 'page load failed: ' + one_line(exc)
                else:
                    available, why = backend_available(page, backend)
                    report['backendAvailable'] = available
                    if not available:
                        pending = 'requested backend ' + backend + ' is unavailable: ' + why
                    else:
                        pending = None
                        for assertion in spec['assertions']:
                            if failed_id is not None and fail_fast:
                                results.append(not_run_result(
                                    assertion, 'not run: --fail-fast after failed assertion ' + failed_id))
                                continue
                            result, image = run_assertion(page, assertion, output, timeout,
                                                          previous_pixels, page_errors,
                                                          network_requests)
                            if image is not None:
                                previous_pixels = image
                            results.append(result)
                            if result['status'] == 'FAIL' and failed_id is None:
                                failed_id = result['id']
        except Exception as exc:
            pending = 'harness error: ' + one_line(exc)

    if pending is not None:
        for assertion in spec['assertions'][len(results):]:
            results.append(not_run_result(assertion, pending))

    report['pageErrors'] = list(page_errors)
    report['networkRequests'] = list(network_requests)
    report['summary'] = summarize(results)
    report['status'] = report_status(report['summary'])
    report['finishedAt'] = utc_now()
    validate_report(report)
    (output / REPORT_NAME).write_text(
        json.dumps(report, indent=2, allow_nan=False) + '\n', encoding='utf-8')
    return report


# --- RED -> GREEN regression gate -----------------------------------------

def classify_transition(baseline_status, candidate_status):
    """Classify one assertion across the baseline (RED) and candidate (GREEN) run."""
    require(baseline_status in STATUS, 'invalid baseline status: ' + repr(baseline_status))
    require(candidate_status in STATUS, 'invalid candidate status: ' + repr(candidate_status))
    if 'NOT RUN' in (baseline_status, candidate_status):
        return 'NOT RUN'
    if baseline_status == 'FAIL' and candidate_status == 'PASS':
        return 'FIXED'
    if baseline_status == 'PASS' and candidate_status == 'PASS':
        return 'STILL PASS'
    if baseline_status == 'PASS' and candidate_status == 'FAIL':
        return 'REGRESSED'
    return 'STILL BROKEN'


def gate_verdict(role, transition):
    """Gate policy for one transition: ok, fail or unverified (never a fake PASS)."""
    if role == 'fixed':
        if transition == 'FIXED':
            return 'ok'
        if transition in ('NOT RUN', 'MISSING'):
            return 'unverified'
        return 'fail'
    if transition in ('STILL PASS', 'FIXED'):
        return 'ok'
    if transition in ('NOT RUN', 'MISSING'):
        return 'unverified'
    return 'fail'


def gate_reason(role, entry):
    transition = entry['transition']
    if entry['verdict'] == 'ok':
        if role == 'kept' and transition == 'FIXED':
            return 'unexpected extra fix (not declared in fixed)'
        return ''
    if transition == 'MISSING':
        side = 'baseline' if entry['baseline'] == 'MISSING' else 'candidate'
        return 'assertion missing from ' + side + ' report'
    if transition == 'NOT RUN':
        side = 'baseline' if entry['baseline'] == 'NOT RUN' else 'candidate'
        detail = entry[side + 'Detail']
        prefix = 'cannot establish RED->GREEN' if role == 'fixed' else 'cannot verify assertion'
        return prefix + ': ' + side + ' assertion was NOT RUN' + (': ' + detail if detail else '')
    if role == 'fixed':
        if transition == 'STILL PASS':
            return 'invalid RED premise: baseline already PASS'
        if transition == 'STILL BROKEN':
            return 'expected RED->GREEN but the candidate is still FAIL'
        return 'unexpected transition ' + transition
    if transition == 'REGRESSED':
        return 'new regression: PASS->FAIL'
    if transition == 'STILL BROKEN':
        return 'baseline already failing for an assertion not declared fixed'
    return 'unexpected transition ' + transition


def gate_entry(ident, role, baseline, candidate):
    """One per-assertion transition record; details come from the stored reports."""
    baseline_status = baseline['status'] if baseline else 'MISSING'
    candidate_status = candidate['status'] if candidate else 'MISSING'
    transition = ('MISSING' if baseline is None or candidate is None
                  else classify_transition(baseline_status, candidate_status))
    entry = {'id': ident, 'role': role, 'baseline': baseline_status,
             'candidate': candidate_status, 'transition': transition,
             'verdict': gate_verdict(role, transition),
             'baselineDetail': baseline['detail'] if baseline else '',
             'candidateDetail': candidate['detail'] if candidate else ''}
    if baseline and baseline.get('screenshot'):
        entry['baselineScreenshot'] = baseline['screenshot']
    if candidate and candidate.get('screenshot'):
        entry['candidateScreenshot'] = candidate['screenshot']
    entry['reason'] = gate_reason(role, entry)
    return entry


TRANSITION_KEYS = {'FIXED': 'fixed', 'STILL PASS': 'stillPass', 'REGRESSED': 'regressed',
                   'STILL BROKEN': 'stillBroken', 'NOT RUN': 'notRun', 'MISSING': 'missing'}


def summarize_gate(results):
    summary = {'ok': 0, 'fail': 0, 'unverified': 0,
               'fixed': 0, 'stillPass': 0, 'regressed': 0, 'stillBroken': 0,
               'notRun': 0, 'missing': 0}
    for result in results:
        summary[result['verdict']] += 1
        summary[TRANSITION_KEYS[result['transition']]] += 1
    return summary


def gate_status(summary):
    if summary['fail']:
        return 'FAIL'
    if summary['unverified']:
        return 'NOT RUN'
    return 'PASS'


def validate_gate_report(report):
    require(isinstance(report, dict), 'gate report must be a JSON object')
    required = {'version', 'name', 'backend', 'startedAt', 'finishedAt', 'baselineHtml',
                'candidateHtml', 'baselineHtmlSha256', 'candidateHtmlSha256', 'evalSpec',
                'evalSpecSha256', 'fixed', 'assertions', 'summary', 'status'}
    require(required <= set(report),
            'missing gate report fields: ' + ', '.join(sorted(required - set(report))))
    optional = {'browser', 'baselineReport', 'candidateReport',
                'baselineReportSha256', 'candidateReportSha256'}
    require(set(report) <= required | optional,
            'unknown gate report fields: ' + ', '.join(sorted(set(report) - required - optional)))
    require(type(report['version']) is int and report['version'] == GATE_VERSION,
            'unsupported gate report version')
    require(isinstance(report['name'], str) and report['name'].strip(), 'gate report name required')
    require(report['backend'] in BACKENDS, 'invalid gate report backend')
    for key in ('startedAt', 'finishedAt', 'baselineHtml', 'candidateHtml', 'evalSpec'):
        require(isinstance(report[key], str) and report[key], 'gate report ' + key + ' required')
    for key in ('baselineHtmlSha256', 'candidateHtmlSha256', 'evalSpecSha256'):
        require(isinstance(report[key], str) and HEX64.fullmatch(report[key]),
                'gate report ' + key + ' must be a SHA256 hex digest')
    for key in ('baselineReportSha256', 'candidateReportSha256'):
        if key in report:
            require(isinstance(report[key], str) and HEX64.fullmatch(report[key]),
                    'gate report ' + key + ' must be a SHA256 hex digest')
    fixed = report['fixed']
    require(isinstance(fixed, list), 'gate report fixed must be a list')
    seen_fixed = set()
    for ident in fixed:
        require(isinstance(ident, str) and ID_PATTERN.fullmatch(ident),
                'invalid fixed assertion id: ' + repr(ident))
        require(ident not in seen_fixed, 'duplicate fixed assertion id: ' + ident)
        seen_fixed.add(ident)
    results = report['assertions']
    require(isinstance(results, list) and results, 'gate report assertions required')
    entry_required = {'id', 'role', 'baseline', 'candidate', 'transition', 'verdict',
                      'reason', 'baselineDetail', 'candidateDetail'}
    entry_optional = {'baselineScreenshot', 'candidateScreenshot'}
    ids = []
    for result in results:
        require(isinstance(result, dict), 'gate assertion result must be an object')
        require(entry_required <= set(result), 'gate assertion result fields missing')
        require(set(result) <= entry_required | entry_optional,
                'unknown gate assertion result fields')
        require(isinstance(result['id'], str) and ID_PATTERN.fullmatch(result['id']),
                'invalid gate assertion id: ' + repr(result['id']))
        require(result['role'] in ('fixed', 'kept'), 'invalid gate assertion role')
        for key in ('baseline', 'candidate'):
            require(result[key] in STATUS + ('MISSING',), 'invalid gate assertion ' + key + ' status')
        require(result['transition'] in TRANSITIONS, 'invalid gate transition')
        require(result['verdict'] in VERDICTS, 'invalid gate verdict')
        for key in ('reason', 'baselineDetail', 'candidateDetail'):
            require(isinstance(result[key], str), 'gate assertion ' + key + ' must be a string')
        if 'MISSING' in (result['baseline'], result['candidate']):
            require(result['transition'] == 'MISSING',
                    'missing status requires the MISSING transition: ' + result['id'])
        else:
            require(result['transition'] == classify_transition(result['baseline'], result['candidate']),
                    'gate transition must match baseline/candidate status: ' + result['id'])
        require((result['id'] in seen_fixed) == (result['role'] == 'fixed'),
                'gate role must match the fixed list: ' + result['id'])
        require(result['verdict'] == gate_verdict(result['role'], result['transition']),
                'gate verdict must match role/transition: ' + result['id'])
        if result['verdict'] != 'ok':
            require(result['reason'].strip(), 'non-ok gate assertion requires a reason: ' + result['id'])
        ids.append(result['id'])
    require(len(ids) == len(set(ids)), 'duplicate assertion ids in gate report')
    require(seen_fixed <= set(ids), 'fixed assertion missing from gate report')
    require(isinstance(report['summary'], dict) and report['summary'] == summarize_gate(results),
            'gate summary must be computed from every assertion')
    require(report['status'] in STATUS, 'invalid gate report status')
    require(report['status'] == gate_status(report['summary']),
            'gate status must be computed from every assertion')


def read_eval_report(path, spec, backend):
    """Load and validate one stored eval report; return (report, error)."""
    try:
        report = json.loads(Path(path).read_text(encoding='utf-8'))
    except (OSError, ValueError) as exc:
        return None, 'cannot read ' + str(path) + ': ' + one_line(exc)
    try:
        validate_report(report)
    except SpecError as exc:
        return None, 'invalid eval report ' + str(path) + ': ' + one_line(exc)
    if report['name'] != spec['name']:
        return None, 'eval report name %r does not match spec %r' % (report['name'], spec['name'])
    if report['backend'] != backend:
        return None, 'eval report backend %r does not match requested %r' % (
            report['backend'], backend)
    return report, ''


def run_gate(baseline_html, candidate_html, gate, gate_path, output, backend='webgl2',
             timeout=30.0, headed=False, runner=run):
    """Run one eval spec against baseline and candidate HTML; write gate-report.json.

    The baseline run is the stored RED evidence, the candidate run the GREEN one.
    Both stored eval reports are read back and validated before classification,
    so the gate can only cite evidence that actually exists on disk.
    """
    baseline_html = Path(baseline_html)
    candidate_html = Path(candidate_html)
    output = Path(output)
    validate_gate_spec(gate)
    require(backend in BACKENDS, 'backend must be one of ' + ', '.join(BACKENDS))
    require(is_number(timeout) and timeout > 0, 'timeout must be a positive number of seconds')
    require(baseline_html.is_file(), 'baseline HTML not found: ' + str(baseline_html))
    require(candidate_html.is_file(), 'candidate HTML not found: ' + str(candidate_html))
    eval_path = Path(gate_path).resolve().parent / gate['eval']
    spec = load_spec(eval_path)
    spec_ids = [assertion['id'] for assertion in spec['assertions']]
    unknown = [ident for ident in gate['fixed'] if ident not in spec_ids]
    require(not unknown, 'fixed assertion not in eval spec: ' + ', '.join(unknown))
    if output.exists():
        require(output.is_dir(), 'output path is not a directory: ' + str(output))
        require(not any(output.iterdir()), 'evidence directory must be empty: ' + str(output))
    else:
        output.mkdir(parents=True)
    baseline_dir = output / 'baseline'
    candidate_dir = output / 'candidate'
    baseline_dir.mkdir()
    candidate_dir.mkdir()

    report = {'version': GATE_VERSION, 'name': gate['name'], 'backend': backend,
              'startedAt': utc_now(),
              'baselineHtml': str(baseline_html.resolve()),
              'candidateHtml': str(candidate_html.resolve()),
              'baselineHtmlSha256': sha256_file(baseline_html),
              'candidateHtmlSha256': sha256_file(candidate_html),
              'evalSpec': str(eval_path.resolve()),
              'evalSpecSha256': spec_digest(spec),
              'fixed': list(gate['fixed'])}
    runner(baseline_html, spec, baseline_dir, backend=backend, timeout=timeout,
           fail_fast=False, headed=headed)
    runner(candidate_html, spec, candidate_dir, backend=backend, timeout=timeout,
           fail_fast=False, headed=headed)
    baseline_report, baseline_error = read_eval_report(baseline_dir / REPORT_NAME, spec, backend)
    require(baseline_report is not None, 'baseline ' + baseline_error)
    candidate_report, candidate_error = read_eval_report(candidate_dir / REPORT_NAME, spec, backend)
    require(candidate_report is not None, 'candidate ' + candidate_error)
    require(baseline_report.get('browser') == candidate_report.get('browser'),
            'browser version differs between baseline and candidate runs')
    if baseline_report.get('browser'):
        report['browser'] = baseline_report['browser']
    report['baselineReport'] = 'baseline/' + REPORT_NAME
    report['candidateReport'] = 'candidate/' + REPORT_NAME
    report['baselineReportSha256'] = sha256_file(baseline_dir / REPORT_NAME)
    report['candidateReportSha256'] = sha256_file(candidate_dir / REPORT_NAME)

    baseline_by_id = {result['id']: result for result in baseline_report['assertions']}
    candidate_by_id = {result['id']: result for result in candidate_report['assertions']}
    ordered = list(spec_ids)
    for ident in list(baseline_by_id) + list(candidate_by_id):
        if ident not in ordered:
            ordered.append(ident)
    fixed = set(gate['fixed'])
    entries = [gate_entry(ident, 'fixed' if ident in fixed else 'kept',
                          baseline_by_id.get(ident), candidate_by_id.get(ident))
               for ident in ordered]
    report['assertions'] = entries
    report['summary'] = summarize_gate(entries)
    report['status'] = gate_status(report['summary'])
    report['finishedAt'] = utc_now()
    validate_gate_report(report)
    (output / GATE_NAME).write_text(
        json.dumps(report, indent=2, allow_nan=False) + '\n', encoding='utf-8')
    return report


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument('--html', type=Path, help='standalone editor HTML (single-run mode)')
    parser.add_argument('--spec', type=Path, help='eval spec JSON (version 1)')
    parser.add_argument('--gate', type=Path, help='RED->GREEN gate spec JSON (version 1)')
    parser.add_argument('--baseline', type=Path, help='baseline (pre-change) HTML for --gate')
    parser.add_argument('--candidate', type=Path, help='candidate (post-change) HTML for --gate')
    parser.add_argument('--output', type=Path, required=True, help='empty evidence directory')
    parser.add_argument('--backend', choices=BACKENDS, default='webgl2')
    parser.add_argument('--timeout', type=float, default=30.0,
                        help='page/assertion timeout in seconds (default 30)')
    parser.add_argument('--fail-fast', action='store_true',
                        help='stop executing assertions after the first FAIL')
    args = parser.parse_args(argv)
    if args.gate is None:
        if args.baseline is not None or args.candidate is not None:
            parser.error('--baseline/--candidate require --gate')
        if args.html is None or args.spec is None:
            parser.error('--html and --spec are required unless --gate is used')
        try:
            report = run(args.html, load_spec(args.spec), args.output, backend=args.backend,
                         timeout=args.timeout, fail_fast=args.fail_fast)
        except (SpecError, OSError) as exc:
            parser.error(str(exc))
        print(json.dumps({'status': report['status'], 'summary': report['summary'],
                          'report': str(Path(args.output) / REPORT_NAME)}))
        return 0 if report['status'] == 'PASS' else 1 if report['status'] == 'FAIL' else 2
    if args.html is not None or args.spec is not None:
        parser.error('--gate cannot be combined with --html/--spec')
    if args.baseline is None or args.candidate is None:
        parser.error('--gate requires --baseline and --candidate')
    if args.fail_fast:
        parser.error('--fail-fast is not supported with --gate (the RED run must be complete)')
    try:
        gate = load_gate_spec(args.gate)
        report = run_gate(args.baseline, args.candidate, gate, args.gate, args.output,
                          backend=args.backend, timeout=args.timeout)
    except (SpecError, OSError) as exc:
        parser.error(str(exc))
    print(json.dumps({'status': report['status'], 'summary': report['summary'],
                      'report': str(Path(args.output) / GATE_NAME)}))
    return 0 if report['status'] == 'PASS' else 1 if report['status'] == 'FAIL' else 2


if __name__ == '__main__':
    raise SystemExit(main())
