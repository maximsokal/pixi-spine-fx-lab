#!/usr/bin/env python3
"""WebGL2 CA parity gate and GPU/CPU comparison for the FxCA life/Moore/wrap rule.

Drives scripts/fixtures/ca-gpu/harness.html in a real Chrome (BROWSER_EXECUTABLE
or the standard Chrome install) through Playwright. The harness computes the
seeded initial state with the product's own ca-core.js, runs the same rule in a
WebGL2 ping-pong fragment shader, and reads the final grid back. This runner
decodes both grids and compares them byte-for-byte BEFORE any timing: if parity
fails, the process reports FAIL, exits non-zero and does not time anything.

Only after parity passes: per size, warm up the shader, time `runs` batches of
`steps` dispatches (EXT_disjoint_timer_query_webgl2 when available, otherwise
gl.finish + wall clock), and report median/min/max/spread plus readback and
upload cost. The CPU reference is measured in the same page (FxCA.run) and the
recorded Node numbers from docs/research/cellular-automata-evaluation.md 6.2 are
quoted for comparison.

Usage:
  python scripts/bench_ca_gpu.py                 # full parity gate + timing
  python scripts/bench_ca_gpu.py --json          # machine-readable report
  python scripts/bench_ca_gpu.py --quick         # small fast config (one size, two seeds)
  python scripts/bench_ca_gpu.py --sizes=64,128 --seeds=0x12345678 --steps=20
"""
import argparse
import base64
import json
import os
import shutil
import statistics
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
HARNESS = ROOT / 'scripts/fixtures/ca-gpu/harness.html'

# Recorded CPU medians (ms per step) from docs/research/cellular-automata-evaluation.md
# section 6.2: Node v24.22.3, AMD Ryzen 5 8400F, FxCA.run life B3/S23 Moore wrap,
# 50 steps, median of 5 batched samples. Quoted, not re-measured here.
RECORDED_CPU_MS_PER_STEP = {64: 1.118, 128: 4.026, 256: 13.951}
RECORDED_CPU_CONTEXT = 'docs/research/cellular-automata-evaluation.md 6.2 (Node v24.22.3, Ryzen 5 8400F, 50 steps, median of 5)'

DEFAULT_SEEDS = [0x12345678, 0x0BADF00D, 0x5EED5EED]
LIMITATIONS = [
    'GPU time is fragment-shader dispatch time (one full-screen draw per generation), not a compute kernel: at 64-256 square it is dispatch-bound and the absolute numbers are tiny.',
    'Texture readback (gl.readPixels) and upload are reported separately and are much more expensive than the timed steps; they are excluded from the per-step GPU median.',
    'u8 R8 state is exact for the binary CA (neighbour counts are small integers); float colour buffers were available but are not needed, so no float-precision caveat applies to parity.',
    'The CPU reference is FxCA.run in the same Chrome page; the recorded Node numbers are quoted from the docs for cross-process context, not re-measured by this script.',
    'One machine, one browser session, 5 samples per size: this is a research comparison, not a performance guarantee or a mobile/GPU-vendor claim.',
]


def chrome_executable():
    """BROWSER_EXECUTABLE first, then the standard Chrome/Chromium locations."""
    env = os.environ.get('BROWSER_EXECUTABLE')
    if env:
        return env if Path(env).exists() else None
    candidates = [
        r'C:\Program Files\Google\Chrome\Application\chrome.exe',
        r'C:\Program Files (x86)\Google\Chrome\Application\chrome.exe',
        '/usr/bin/google-chrome',
        '/usr/bin/chromium',
        '/usr/bin/chromium-browser',
        '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    ]
    for candidate in candidates:
        if Path(candidate).exists():
            return candidate
    for name in ('chrome', 'google-chrome', 'chromium', 'chromium-browser'):
        found = shutil.which(name)
        if found:
            return found
    return None


def fnv1a(data):
    """FNV-1a 32-bit, matching the JS harness and bench_ca_core.cjs."""
    value = 0x811C9DC5
    for byte in data:
        value ^= byte
        value = (value * 0x01000193) & 0xFFFFFFFF
    return f'{value:08x}'


def compare_grids(cpu, gpu):
    """Exact byte comparison; returns (mismatches, first index)."""
    if len(cpu) != len(gpu):
        return max(len(cpu), len(gpu)), 0
    mismatches = 0
    first = -1
    for index, (a, b) in enumerate(zip(cpu, gpu)):
        if a != b:
            mismatches += 1
            if first < 0:
                first = index
    return mismatches, first


def spread_pct(values):
    if len(values) < 2:
        return None
    median = statistics.median(values)
    if median <= 0:
        return None
    return (max(values) - min(values)) / median * 100


def launch_browser(playwright, headed=False):
    chrome = chrome_executable()
    if not chrome:
        raise RuntimeError('no Chrome/Chromium executable: set BROWSER_EXECUTABLE or install Chrome')
    return playwright.chromium.launch(headless=not headed, executable_path=chrome, args=[])


def open_harness(browser):
    page = browser.new_page()
    page.set_default_timeout(180000)
    page.goto(HARNESS.as_uri())
    page.wait_for_function('window.caGpu !== undefined', timeout=30000)
    error = page.evaluate('window.caGpuError')
    if error:
        raise RuntimeError('harness init failed: ' + error)
    return page


def parity_case(page, size, seed, steps, density):
    raw = page.evaluate('(c) => window.caGpu.parity(c)', {'size': size, 'seed': seed, 'density': density, 'steps': steps})
    cpu = base64.b64decode(raw['cpu'])
    gpu = base64.b64decode(raw['gpu'])
    mismatches, first = compare_grids(cpu, gpu)
    cpu_checksum = fnv1a(cpu)
    gpu_checksum = fnv1a(gpu)
    transfer_ok = (cpu_checksum == raw['cpuChecksum'] and gpu_checksum == raw['gpuChecksum']
                   and len(cpu) == size * size and len(gpu) == size * size)
    passed = mismatches == 0 and raw['roundTripMismatches'] == 0 and transfer_ok
    return {
        'size': size,
        'seed': seed,
        'seedHex': f'0x{seed:08X}',
        'steps': steps,
        'density': density,
        'status': 'PASS' if passed else 'FAIL',
        'mismatches': mismatches,
        'firstMismatchIndex': first,
        'roundTripMismatches': raw['roundTripMismatches'],
        'firstDivergenceStep': raw['firstDivergenceStep'],
        'cpuChecksum': cpu_checksum,
        'gpuChecksum': gpu_checksum,
        'jsCpuChecksum': raw['cpuChecksum'],
        'jsGpuChecksum': raw['gpuChecksum'],
        'transferOk': transfer_ok,
    }


def bench_case(page, size, seed, steps, runs, warmup, density):
    raw = page.evaluate('(c) => window.caGpu.bench(c)', {'size': size, 'seed': seed, 'density': density, 'steps': steps, 'runs': runs, 'warmup': warmup})
    samples = raw['gpuMsPerStep']
    return {
        'size': size,
        'seed': seed,
        'seedHex': f'0x{seed:08X}',
        'steps': steps,
        'runs': runs,
        'warmup': warmup,
        'method': raw['method'],
        'samplesMsPerStep': samples,
        'medianMsPerStep': statistics.median(samples) if samples else None,
        'minMsPerStep': min(samples) if samples else None,
        'maxMsPerStep': max(samples) if samples else None,
        'spreadPct': spread_pct(samples),
        'samples': len(samples),
        'verifyMismatches': raw['verifyMismatches'],
        'finalChecksum': raw['finalChecksum'],
        'readbackMedianMs': raw['readbackMedianMs'],
        'uploadMedianMs': raw['uploadMedianMs'],
        'cpuMedianMsPerStep': raw['cpuMedianMsPerStep'],
        'cpuSamplesMsPerStep': raw['cpuMsPerStep'],
    }


def environment(page, chrome):
    env = page.evaluate('window.caGpu.environment()')
    env['chrome'] = chrome
    env['platform'] = sys.platform
    env['python'] = sys.version.split()[0]
    return env


def parse_seeds(values):
    seeds = []
    for value in values:
        seed = int(value, 0)
        if not -2147483648 <= seed <= 2147483647:
            raise argparse.ArgumentTypeError(f'seed {value} is outside the int32 range ca-core accepts')
        seeds.append(seed)
    return seeds


def parse_sizes(values):
    sizes = []
    for value in values:
        size = int(value)
        if not 8 <= size <= 1024:
            raise argparse.ArgumentTypeError(f'size {value} must be in [8, 1024]')
        sizes.append(size)
    return sizes


def build_parser():
    parser = argparse.ArgumentParser(description='WebGL2 CA parity gate + GPU/CPU timing')
    parser.add_argument('--sizes', default='64,128,256', help='comma-separated square grid sizes (default 64,128,256)')
    parser.add_argument('--seeds', default=','.join(f'0x{seed:08X}' for seed in DEFAULT_SEEDS), help='comma-separated int32 seeds for the parity gate')
    parser.add_argument('--steps', type=int, default=50, help='generations per parity case and per timed batch (default 50)')
    parser.add_argument('--runs', type=int, default=5, help='timed samples per size (default 5)')
    parser.add_argument('--warmup', type=int, default=2, help='warmup batches per size (default 2)')
    parser.add_argument('--density', type=float, default=0.3, help='seeded initial density (default 0.3)')
    parser.add_argument('--bench-seed', default='0x12345678', help='seed used for the timing phase (default 0x12345678)')
    parser.add_argument('--headed', action='store_true', help='show the browser window')
    parser.add_argument('--json', action='store_true', help='print the machine-readable report only')
    parser.add_argument('--quick', action='store_true', help='small fast config: 64x64, two seeds, 10 steps, 3 runs')
    return parser


def main(argv=None):
    args = build_parser().parse_args(argv)
    sizes = parse_sizes(args.sizes.split(','))
    seeds = parse_seeds(args.seeds.split(','))
    steps, runs, warmup, density = args.steps, args.runs, args.warmup, args.density
    bench_seed = parse_seeds([args.bench_seed])[0]
    if args.quick:
        sizes, seeds, steps, runs = [64], seeds[:2], 10, 3

    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        print('NOT RUN: playwright is not installed for this Python interpreter', file=sys.stderr)
        return 2
    if not HARNESS.exists():
        print(f'NOT RUN: harness missing at {HARNESS}', file=sys.stderr)
        return 2
    chrome = chrome_executable()
    if not chrome:
        print('NOT RUN: no Chrome/Chromium executable (set BROWSER_EXECUTABLE)', file=sys.stderr)
        return 2

    started = time.time()
    with sync_playwright() as playwright:
        browser = launch_browser(playwright, args.headed)
        try:
            page = open_harness(browser)
            env = environment(page, chrome)
            if not env.get('version', '').startswith('WebGL 2'):
                print(f"NOT RUN: WebGL2 unavailable ({env.get('version')})", file=sys.stderr)
                return 2
            parity_cases = [parity_case(page, size, seed, steps, density) for size in sizes for seed in seeds]
            parity_status = 'PASS' if all(case['status'] == 'PASS' for case in parity_cases) else 'FAIL'
            timing = []
            if parity_status == 'PASS':
                timing = [bench_case(page, size, bench_seed, steps, runs, warmup, density) for size in sizes]
        finally:
            browser.close()

    report = {
        'harness': 'bench_ca_gpu',
        'schemaVersion': 1,
        'createdAt': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()),
        'durationSeconds': round(time.time() - started, 3),
        'environment': env,
        'config': {'sizes': sizes, 'seeds': seeds, 'steps': steps, 'runs': runs, 'warmup': warmup, 'density': density, 'benchSeed': bench_seed, 'quick': args.quick},
        'parity': {'status': parity_status, 'cases': parity_cases},
        'gpuTiming': timing,
        'cpuReference': {
            'recordedNodeMsPerStep': {str(size): RECORDED_CPU_MS_PER_STEP.get(size) for size in sizes},
            'recordedContext': RECORDED_CPU_CONTEXT,
            'inPageMsPerStep': {str(entry['size']): entry['cpuMedianMsPerStep'] for entry in timing},
        },
        'limitations': LIMITATIONS,
    }

    if args.json:
        print(json.dumps(report, indent=2))
    else:
        print('bench_ca_gpu - WebGL2 CA parity gate + GPU/CPU comparison')
        print(f"Chrome {env.get('chrome')} | {env.get('renderer')} | timer query: {env.get('timerQuery')} | float colour buffer: {env.get('floatColorBuffer')}")
        print(f"parity config: sizes {sizes} x seeds {[hex(seed) for seed in seeds]} | {steps} steps | density {density}")
        print('')
        print(f"{'size':>5}  {'seed':>10}  {'status':>6}  {'mismatch':>8}  {'roundtrip':>9}  {'cpu fnv':>8}  {'gpu fnv':>8}")
        for case in parity_cases:
            print(f"{case['size']:>5}  {case['seedHex']:>10}  {case['status']:>6}  {case['mismatches']:>8}  {case['roundTripMismatches']:>9}  {case['cpuChecksum']:>8}  {case['gpuChecksum']:>8}")
        print('')
        if parity_status != 'PASS':
            print('PARITY FAIL: timing skipped (the GPU does not compute the same work as the CPU).')
        else:
            print('PARITY PASS: all grids identical, timing follows.')
            print('')
            print(f"{'size':>5}  {'gpu median':>11}  {'min':>11}  {'max':>11}  {'spread':>7}  {'cpu in-page':>11}  {'cpu docs':>9}  {'readback':>9}  {'method':>11}")
            for entry in timing:
                spread = '-' if entry['spreadPct'] is None else f"{entry['spreadPct']:.1f}%"
                recorded = RECORDED_CPU_MS_PER_STEP.get(entry['size'])
                print(f"{entry['size']:>5}  {entry['medianMsPerStep']*1000:>9.3f} us  {entry['minMsPerStep']*1000:>9.3f} us  {entry['maxMsPerStep']*1000:>9.3f} us  {spread:>7}  {entry['cpuMedianMsPerStep']:>9.3f} ms  {('-' if recorded is None else f'{recorded:.3f} ms'):>9}  {entry['readbackMedianMs']:>7.3f} ms  {entry['method']:>11}")
            print('')
            print('GPU ms/step = median of ' + str(runs) + ' timer-query samples over ' + str(steps) + ' dispatches; spread = (max-min)/median.')
            print('CPU docs = recorded Node median from ' + RECORDED_CPU_CONTEXT + '.')
        print('')
        print('Limitations:')
        for line in LIMITATIONS:
            print('- ' + line)
    return 0 if parity_status == 'PASS' else 1


if __name__ == '__main__':
    sys.exit(main())
