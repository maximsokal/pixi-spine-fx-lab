#!/usr/bin/env python3
"""Regression guard for the WebGL2 CA harness (scripts/bench_ca_gpu.py + fixtures/ca-gpu/harness.html).

Parity only: every final grid must be byte-identical to the FxCA CPU reference
before any timing is meaningful. No absolute timing is asserted - GPU timings
are machine- and load-dependent. The browser tests skip (never fail) when
Playwright or Chrome is unavailable; the pure comparator tests always run.

Usage: python scripts/test_bench_ca_gpu.py
"""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import bench_ca_gpu as bench  # noqa: E402

try:
    from playwright.sync_api import sync_playwright
    PLAYWRIGHT_ERROR = None
except ImportError as exc:  # pragma: no cover - depends on the interpreter
    sync_playwright = None
    PLAYWRIGHT_ERROR = str(exc)


class Comparator(unittest.TestCase):
    def test_exact_grid_comparison_and_checksums(self):
        cpu = bytes([0, 1, 1, 0, 1])
        self.assertEqual(bench.compare_grids(cpu, cpu), (0, -1))
        mutated = bytearray(cpu)
        mutated[3] = 1
        self.assertEqual(bench.compare_grids(cpu, bytes(mutated)), (1, 3))
        self.assertEqual(bench.compare_grids(cpu, bytes([1, 1, 1, 0, 1])), (1, 0))
        self.assertNotEqual(bench.fnv1a(cpu), bench.fnv1a(bytes(mutated)))
        self.assertEqual(bench.fnv1a(b''), '811c9dc5')

    def test_spread_is_relative_and_total(self):
        self.assertIsNone(bench.spread_pct([1.0]))
        self.assertAlmostEqual(bench.spread_pct([1.0, 3.0]), 100.0)


@unittest.skipIf(sync_playwright is None, 'playwright not installed: ' + str(PLAYWRIGHT_ERROR))
@unittest.skipUnless(bench.chrome_executable(), 'no Chrome/Chromium executable (set BROWSER_EXECUTABLE)')
class Parity(unittest.TestCase):
    """Exact CPU/GPU equality on small deterministic cases; no timing assertions."""

    CASES = ((64, 0x12345678, 10), (64, 0x0BADF00D, 10), (128, 0x12345678, 10))

    def test_gpu_grid_equals_cpu_grid(self):
        with sync_playwright() as playwright:
            browser = bench.launch_browser(playwright)
            try:
                page = bench.open_harness(browser)
                environment = page.evaluate('window.caGpu.environment()')
                if not str(environment.get('version', '')).startswith('WebGL 2'):
                    self.skipTest('WebGL2 unavailable: ' + str(environment.get('version')))
                for size, seed, steps in self.CASES:
                    case = bench.parity_case(page, size, seed, steps, 0.3)
                    self.assertEqual(case['status'], 'PASS', case)
                    self.assertEqual(case['mismatches'], 0, case)
                    self.assertEqual(case['roundTripMismatches'], 0, case)
                    self.assertEqual(case['cpuChecksum'], case['gpuChecksum'], case)
                    self.assertTrue(case['transferOk'], case)
            finally:
                browser.close()


if __name__ == '__main__':
    unittest.main()
