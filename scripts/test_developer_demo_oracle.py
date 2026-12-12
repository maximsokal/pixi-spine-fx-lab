#!/usr/bin/env python3
"""Pure (browser-free) tests of the developer-demo animation oracle verdict logic (BUG-028).

Run: python scripts/test_developer_demo_oracle.py
The browser-backed behaviour and the negative controls are exercised by scripts/test_developer_demo_controls.py.
"""
import unittest

from developer_demo_oracle import (PASS, FAIL, NOT_RUN, Verdict, backend_status, classify, combine, changed_pixels,
                                   exit_code, loop_geometry, Image_ as Img)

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


if __name__ == '__main__':
    unittest.main()
