#!/usr/bin/env python3
"""Pure (browser-free) tests of the developer-demo animation oracle verdict logic (BUG-028).

Run: python scripts/test_developer_demo_oracle.py
The browser-backed behaviour and the negative controls are exercised by scripts/test_developer_demo_controls.py.
"""
import shutil
import subprocess
import unittest
from unittest import mock

import developer_demo_oracle
from developer_demo_oracle import (PASS, FAIL, NOT_RUN, Verdict, backend_status, classify, combine, changed_pixels,
                                   exit_code, guard_not_run, loop_geometry, unavailable_status, Image_ as Img)

SW = {'isFallbackAdapter': False, 'vendor': 'google', 'architecture': 'swiftshader', 'device': '', 'description': ''}
HW = {'isFallbackAdapter': False, 'vendor': 'nvidia', 'architecture': 'blackwell', 'device': '', 'description': ''}
LOST = {'t': 10, 'kind': 'lost', 'msg': 'unknown: A valid external Instance reference no longer exists.', 'ticks': 0}
COPY = {'t': 125, 'kind': 'pageerror',
        'msg': "TypeError: Failed to execute 'copyExternalImageToTexture' on 'GPUQueue': Failed to copy content from external image"}


class Classify(unittest.TestCase):
    def test_known_init_time_software_loss_is_not_run(self):
        self.assertEqual(classify('webgpu', SW, [LOST], renders=0)[0], NOT_RUN)
        self.assertEqual(classify('webgpu', SW, [LOST, COPY], renders=0)[0], NOT_RUN)

    def test_loss_after_the_demo_rendered_is_fail(self):                       # owner case: renders=7 was NOT RUN
        self.assertEqual(classify('webgpu', SW, [LOST], renders=7)[0], FAIL)
        self.assertEqual(classify('webgpu', SW, [LOST, COPY], renders=7)[0], FAIL)
        self.assertEqual(classify('webgpu', SW, [dict(LOST, ticks=5)], renders=0)[0], FAIL)

    def test_other_cases_are_fail(self):
        self.assertEqual(classify('webgpu', HW, [LOST, COPY])[0], FAIL)
        self.assertEqual(classify('webgpu', HW, [LOST])[0], FAIL)
        self.assertEqual(classify('webgpu', SW, [COPY])[0], FAIL)                # no device loss observed
        self.assertEqual(classify('webgpu', SW, [dict(LOST, msg='unknown: GPU hang')])[0], FAIL)
        self.assertEqual(classify('webgpu', SW, [LOST, {'t': 130, 'kind': 'pageerror', 'msg': 'TypeError: x is undefined'}])[0], FAIL)
        self.assertEqual(classify('webgpu', SW, [dict(LOST, t=500), COPY])[0], FAIL)  # error before loss
        self.assertEqual(classify('webgl', None, [LOST, COPY])[0], FAIL)
        self.assertEqual(classify('webgpu', None, [LOST, COPY])[0], FAIL)
        self.assertEqual(classify('webgpu', SW, [])[0], FAIL)


class Combine(unittest.TestCase):
    def test_precedence(self):
        self.assertEqual(combine([PASS, PASS]), PASS)
        self.assertEqual(combine([PASS, NOT_RUN]), NOT_RUN)
        self.assertEqual(combine([NOT_RUN, FAIL, PASS]), FAIL)

    def test_empty_unknown_and_error_are_never_pass(self):                       # owner cases
        self.assertEqual(combine([]), FAIL)
        self.assertEqual(combine(['PASS', 'ERROR']), FAIL)
        self.assertEqual(combine(['PASS', 'UNKNOWN']), FAIL)
        self.assertEqual(combine([PASS, None]), FAIL)
        self.assertEqual(combine({}), FAIL)

    def test_required_backends_must_all_report(self):
        self.assertEqual(backend_status({'webgl': PASS, 'webgpu': PASS}, ('webgl', 'webgpu')), PASS)
        self.assertEqual(backend_status({'webgl': PASS}, ('webgl', 'webgpu')), FAIL)
        self.assertEqual(backend_status({}, ('webgl', 'webgpu')), FAIL)
        self.assertEqual(backend_status({'webgl': PASS, 'webgpu': NOT_RUN}, ('webgl', 'webgpu')), NOT_RUN)
        self.assertEqual(backend_status({'webgl': FAIL, 'webgpu': NOT_RUN}, ('webgl', 'webgpu')), FAIL)
        self.assertEqual(backend_status({'webgl': PASS, 'webgpu': 'ERROR'}, ('webgl', 'webgpu')), FAIL)

    def test_exit_codes(self):
        self.assertEqual([exit_code(s) for s in (PASS, NOT_RUN, FAIL)], [0, 2, 1])
        self.assertEqual([exit_code(s) for s in ('ERROR', None, '')], [1, 1, 1])


class Pixels(unittest.TestCase):
    def test_identical_and_different_images(self):
        a = Img((2, 1), bytes([1, 2, 3, 255, 4, 5, 6, 255]))
        self.assertEqual(changed_pixels(a, a), 0)
        self.assertEqual(changed_pixels(a, Img((2, 1), bytes([1, 2, 3, 255, 9, 5, 6, 255]))), 1)

    def test_different_dimensions_never_compare_as_equal(self):                  # owner case: zip() truncates
        a = Img((2, 1), bytes([1, 2, 3, 255] * 2))
        for other in (Img((1, 1), bytes([1, 2, 3, 255])), Img((1, 2), bytes([1, 2, 3, 255] * 2)), Img((4, 1), bytes([1, 2, 3, 255] * 4))):
            with self.assertRaises(Verdict) as ctx:
                changed_pixels(a, other)
            self.assertEqual(ctx.exception.status, FAIL)

    def test_inconsistent_buffer_length_is_fail(self):
        with self.assertRaises(Verdict):
            changed_pixels(Img((2, 1), bytes(4)), Img((2, 1), bytes(8)))


class Geometry(unittest.TestCase):
    def test_period_comes_from_the_actual_preset(self):                          # owner case: no hard-coded 2000 ms
        g = loop_geometry({'mode': 'loop', 'durationFrames': 120})
        self.assertEqual((g['frames'], g['periodMs'], g['stepFrames'], g['stepMs']), (120, 2000, 30, 500))
        g = loop_geometry({'mode': 'loop', 'durationFrames': 90})
        self.assertEqual((g['periodMs'], g['stepFrames']), (1500, 22))
        g = loop_geometry({'mode': 'loop', 'durationFrames': 240})
        self.assertEqual(g['periodMs'], 4000)
        self.assertNotEqual(g['stepFrames'] % g['frames'], 0)

    def test_non_loop_or_missing_settings_are_fail(self):
        for bad in (None, {}, {'mode': 'once', 'durationFrames': 120}, {'mode': 'loop'}, {'mode': 'loop', 'durationFrames': 3},
                    {'mode': 'loop', 'durationFrames': 'x'}):
            with self.assertRaises(Verdict) as ctx:
                loop_geometry(bad)
            self.assertEqual(ctx.exception.status, FAIL)

MISSING = 'Renderer mismatch: webgl'


class NotRunGuards(unittest.TestCase):
    """NOT RUN justifies the missing environment only, never an independent application problem."""

    def test_missing_webgpu_alone_is_not_run(self):
        self.assertEqual(unavailable_status('webgpu', MISSING, False)[0], NOT_RUN)
        self.assertEqual(unavailable_status('webgpu', MISSING, False, [], [])[0], NOT_RUN)

    def test_missing_webgpu_plus_an_independent_page_error_is_fail(self):
        status, why = unavailable_status('webgpu', MISSING, False, ['TypeError: x is not a function'], [])
        self.assertEqual(status, FAIL)
        self.assertIn('independent page error', why)

    def test_missing_adapter_gives_no_exception_for_the_copy_error(self):    # follow-up: the copy error belongs to a lost software device
        status, why = unavailable_status('webgpu', MISSING, False, [COPY['msg']])
        self.assertEqual(status, FAIL)
        self.assertIn('independent page error', why)
        self.assertEqual(unavailable_status('webgpu', MISSING, False, [COPY['msg'], 'x'])[0], FAIL)
        # the exception is still valid for the proven software-device-loss signature (oracle branch)
        self.assertEqual(guard_not_run(NOT_RUN, [COPY['msg']], [])[0], NOT_RUN)
        self.assertEqual(classify('webgpu', SW, [LOST, COPY], renders=0)[0], NOT_RUN)

    def test_missing_webgpu_plus_blocked_or_external_request_is_fail(self):
        self.assertEqual(unavailable_status('webgpu', MISSING, False, [], ['https://example.com/x'])[0], FAIL)
        self.assertEqual(unavailable_status('webgpu', MISSING, False, [], ['https://sandstorm.test/preset.json'])[0], FAIL)

    def test_an_error_that_is_not_the_missing_webgpu_message_is_fail(self):   # e.g. a missing required resource
        for text in ('Cannot read preset.json', 'Failed to fetch', 'Invalid developer manifest', 'Renderer mismatch: unknown', ''):
            self.assertEqual(unavailable_status('webgpu', text, False)[0], FAIL, text)

    def test_adapter_present_or_other_target_is_fail(self):
        self.assertEqual(unavailable_status('webgpu', MISSING, True)[0], FAIL)
        self.assertEqual(unavailable_status('webgl', MISSING, True)[0], FAIL)
        self.assertEqual(unavailable_status('webgl', MISSING, False)[0], FAIL)

    def test_guard_for_the_oracle_not_run_branch(self):
        self.assertEqual(guard_not_run(NOT_RUN, [COPY['msg']], [])[0], NOT_RUN)      # the known copy failure after the loss
        self.assertEqual(guard_not_run(NOT_RUN, [COPY['msg'], 'RangeError: boom'], [])[0], FAIL)
        self.assertEqual(guard_not_run(NOT_RUN, [], ['https://example.com/'])[0], FAIL)
        self.assertEqual(guard_not_run(PASS, ['x'], ['y']), (PASS, None))             # only NOT RUN is rewritten
        self.assertEqual(guard_not_run(FAIL, [], []), (FAIL, None))


class TimeControl(unittest.TestCase):
    """BUG-028: phase control must not go through Playwright's clock.pause_at/run_for (units trap + 1.51.0 rAF stall)."""

    def test_pause_and_advance_use_the_probe_not_the_playwright_clock(self):
        page = mock.MagicMock()
        o = developer_demo_oracle.Oracle(page)
        page.clock.reset_mock()
        o.pause()
        o.advance(30)
        page.evaluate.assert_any_call('__fxProbe.pause()')
        page.evaluate.assert_any_call('n=>__fxProbe.advance(n)', 30)
        self.assertEqual(page.clock.method_calls, [])             # neither pause_at nor run_for nor any other clock call

    def test_oracle_source_never_calls_pause_at_or_run_for(self):
        import inspect
        code = inspect.getsource(developer_demo_oracle.Oracle)
        self.assertNotIn('pause_at', code.replace('pause_at/run_for', ''))
        self.assertNotIn('.run_for(', code)

    @unittest.skipUnless(shutil.which('node'), 'node is required to parse the probe')
    def test_probe_is_valid_javascript_without_placeholders(self):
        self.assertNotIn('FRAME_SKEW_JS', developer_demo_oracle.PROBE)
        r = subprocess.run(['node', '--check', '-'], input=developer_demo_oracle.PROBE, text=True, capture_output=True)
        self.assertEqual(r.returncode, 0, r.stderr)


if __name__ == '__main__':
    unittest.main()
