#!/usr/bin/env python3
"""Offline unit tests for scripts/fx_eval.py (no browser, no network).

Run from the scripts directory: ``python -m unittest test_fx_eval``.
The real headless-Chrome smoke run is a separate CLI invocation documented in
the fx_eval.py module docstring.
"""
import json
import tempfile
import unittest
from pathlib import Path

import fx_eval as F


def assertion(**fields):
    base = {'id': 'check.one', 'kind': 'exists', 'selector': '#canvas'}
    base.update(fields)
    return base


def spec(*assertions, **overrides):
    document = {'version': 1, 'name': 'fixture', 'assertions': list(assertions)}
    document.update(overrides)
    return document


def result(ident='check.one', kind='exists', status='PASS', actual=1, expected='present', detail=''):
    return {'id': ident, 'kind': kind, 'status': status, 'actual': actual,
            'expected': expected, 'detail': detail}


def report_for(results, **overrides):
    summary = F.summarize(results)
    document = {'version': 1, 'name': 'fixture', 'html': 'editor.html', 'backend': 'webgl2',
                'startedAt': '2026-01-01T00:00:00Z', 'assertions': results,
                'summary': summary, 'status': F.report_status(summary)}
    document.update(overrides)
    return document


class SpecValidationTests(unittest.TestCase):
    def test_valid_specs_accepted(self):
        F.validate_spec(spec(assertion()))
        F.validate_spec(spec(
            assertion(id='editor.mounted'),
            assertion(id='editor.ready', kind='text', selector='#status', expected='Ready'),
            assertion(id='frame.value', kind='value', selector='#frame', expected='0'),
            assertion(id='pixi.version', kind='js', expr='PIXI.VERSION', expected='8.22.0'),
            assertion(id='frame.number', kind='js', expr='1.05', expected=1.0, tolerance=0.1),
            assertion(id='canvas.painted', kind='pixels', selector='#canvas',
                      expected={'mode': 'nonempty', 'minPixels': 10, 'region': [0, 0, 8, 8]}),
            assertion(id='archive.download', kind='file', selector='#export'),
            assertion(id='archive.exists', kind='file', expected='archive.zip'),
            {'id': 'page.errors', 'kind': 'noPageErrors'},
            {'id': 'page.network', 'kind': 'noNetworkRequests'}))

    def test_invalid_kind_rejected(self):
        with self.assertRaisesRegex(F.SpecError, 'invalid assertion kind'):
            F.validate_spec(spec(assertion(kind='screenshot')))

    def test_duplicate_ids_rejected(self):
        with self.assertRaisesRegex(F.SpecError, 'duplicate assertion id'):
            F.validate_spec(spec(assertion(id='same.id'), assertion(id='same.id', kind='noPageErrors')))

    def test_invalid_id_rejected(self):
        with self.assertRaisesRegex(F.SpecError, 'invalid assertion id'):
            F.validate_spec(spec(assertion(id='Bad Id')))

    def test_unknown_assertion_key_rejected(self):
        with self.assertRaisesRegex(F.SpecError, 'unknown assertion keys'):
            F.validate_spec(spec(assertion(timeout=5)))

    def test_missing_selector_rejected(self):
        for kind in ('exists', 'text', 'value'):
            fields = {'id': 'check.one', 'kind': kind}
            if kind in ('text', 'value'):
                fields['expected'] = 'x'
            with self.assertRaisesRegex(F.SpecError, 'requires selector'):
                F.validate_spec(spec(fields))

    def test_missing_expr_rejected(self):
        with self.assertRaisesRegex(F.SpecError, 'js assertion requires expr'):
            F.validate_spec(spec({'id': 'js.one', 'kind': 'js'}))

    def test_text_expected_variants(self):
        F.normalize_text_expected('Ready')
        F.normalize_text_expected({'equals': 'Ready'})
        F.normalize_text_expected({'contains': 'Read'})
        with self.assertRaises(F.SpecError):
            F.normalize_text_expected({'contains': 'a', 'equals': 'b'})
        with self.assertRaises(F.SpecError):
            F.normalize_text_expected({'matches': 'a'})
        with self.assertRaises(F.SpecError):
            F.normalize_text_expected(['Ready'])

    def test_text_requires_expected(self):
        with self.assertRaisesRegex(F.SpecError, 'text assertion requires expected'):
            F.validate_spec(spec(assertion(kind='text')))

    def test_value_requires_string_expected(self):
        with self.assertRaisesRegex(F.SpecError, 'string expected'):
            F.validate_spec(spec(assertion(kind='value', expected=0)))

    def test_pixels_expected_validation(self):
        self.assertEqual(F.normalize_pixels_expected(None),
                         {'mode': 'nonempty', 'minPixels': 1, 'region': None})
        self.assertEqual(F.normalize_pixels_expected(5),
                         {'mode': 'nonempty', 'minPixels': 5, 'region': None})
        with self.assertRaises(F.SpecError):
            F.normalize_pixels_expected({'mode': 'blank'})
        with self.assertRaises(F.SpecError):
            F.normalize_pixels_expected({'minPixels': -1})
        with self.assertRaises(F.SpecError):
            F.normalize_pixels_expected({'region': [0, 0, 0, 4]})
        with self.assertRaises(F.SpecError):
            F.normalize_pixels_expected({'region': [0, 0]})
        with self.assertRaises(F.SpecError):
            F.normalize_pixels_expected({'unknown': 1})

    def test_tolerance_requires_js_and_numeric_expected(self):
        with self.assertRaisesRegex(F.SpecError, 'only supported for js'):
            F.validate_spec(spec(assertion(kind='text', expected='x', tolerance=0.1)))
        with self.assertRaisesRegex(F.SpecError, 'numeric expected'):
            F.validate_spec(spec(assertion(kind='js', expr='"x"', expected='x', tolerance=0.1)))
        with self.assertRaisesRegex(F.SpecError, 'finite number'):
            F.validate_spec(spec(assertion(kind='js', expr='1', expected=1, tolerance=-1)))

    def test_file_requires_selector_or_expected(self):
        with self.assertRaisesRegex(F.SpecError, 'file assertion requires'):
            F.validate_spec(spec({'id': 'file.one', 'kind': 'file'}))

    def test_file_rejects_unsafe_paths(self):
        for name in ('../outside.zip', '/absolute.zip', 'a\\b.zip', 'dir/../x.zip'):
            with self.assertRaises(F.SpecError):
                F.validate_spec(spec(assertion(id='file.one', kind='file', expected=name)))

    def test_events_reject_meaningless_fields(self):
        with self.assertRaisesRegex(F.SpecError, 'does not accept selector'):
            F.validate_spec(spec(assertion(kind='noPageErrors', selector='#x')))

    def test_spec_version_and_shape(self):
        with self.assertRaisesRegex(F.SpecError, 'unsupported spec version'):
            F.validate_spec(spec(assertion(), version=2))
        with self.assertRaisesRegex(F.SpecError, 'exactly version, name and assertions'):
            F.validate_spec(spec(assertion(), extra=True))
        with self.assertRaisesRegex(F.SpecError, 'non-empty list'):
            F.validate_spec(spec())
        with self.assertRaisesRegex(F.SpecError, 'name required'):
            F.validate_spec({'version': 1, 'name': ' ', 'assertions': [assertion()]})
        with self.assertRaisesRegex(F.SpecError, 'finite JSON values'):
            F.validate_spec(spec(assertion(kind='js', expr='1', expected=float('nan'))))

    def test_load_spec_roundtrip(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'spec.json'
            path.write_text(json.dumps(spec(assertion())), encoding='utf-8')
            self.assertEqual(F.load_spec(path)['name'], 'fixture')
            path.write_text('{not json', encoding='utf-8')
            with self.assertRaisesRegex(F.SpecError, 'cannot read spec'):
                F.load_spec(path)


class CompareTests(unittest.TestCase):
    def test_numeric_tolerance(self):
        self.assertTrue(F.compare(1.05, 1.0, 0.1)[0])
        self.assertTrue(F.compare(0.9, 1.0, 0.1)[0])
        self.assertFalse(F.compare(1.11, 1.0, 0.1)[0])
        self.assertIn('tolerance', F.compare(1.11, 1.0, 0.1)[1])

    def test_exact_equality_without_tolerance(self):
        self.assertTrue(F.compare('8.22.0', '8.22.0')[0])
        self.assertFalse(F.compare('8.22.1', '8.22.0')[0])
        self.assertTrue(F.compare(3, 3)[0])
        self.assertTrue(F.compare(3, 3.0)[0])

    def test_booleans_are_not_numbers(self):
        self.assertFalse(F.compare(True, 1)[0])
        self.assertFalse(F.compare(1, True)[0])
        self.assertTrue(F.compare(True, True)[0])
        self.assertFalse(F.compare(True, 1, 0.5)[0])

    def test_tolerance_requires_numbers(self):
        ok, detail = F.compare('1.0', 1.0, 0.1)
        self.assertFalse(ok)
        self.assertIn('numeric', detail)

    def test_structured_equality(self):
        self.assertTrue(F.compare({'a': [1, 2]}, {'a': [1, 2]})[0])
        self.assertFalse(F.compare({'a': [1, 2]}, {'a': [2, 1]})[0])
        self.assertFalse(F.compare({'a': 1}, {'a': 1, 'b': 2})[0])
        self.assertFalse(F.compare(None, 0)[0])

    def test_non_finite_is_not_a_number(self):
        self.assertFalse(F.is_number(float('inf')))
        self.assertFalse(F.is_number(float('nan')))
        self.assertFalse(F.is_number(True))
        self.assertTrue(F.is_number(0))


class ReportTests(unittest.TestCase):
    def test_summary_and_status_precedence(self):
        results = [result('a.one'), result('a.two', status='NOT RUN', actual=None, detail='unavailable'),
                   result('a.three', status='FAIL')]
        self.assertEqual(F.summarize(results), {'pass': 1, 'fail': 1, 'notRun': 1})
        self.assertEqual(F.report_status(F.summarize(results)), 'FAIL')
        self.assertEqual(F.report_status({'pass': 1, 'fail': 0, 'notRun': 1}), 'NOT RUN')
        self.assertEqual(F.report_status({'pass': 2, 'fail': 0, 'notRun': 0}), 'PASS')

    def test_not_run_results_are_honest(self):
        document = spec(assertion(id='backend.webgpu', kind='js', expr='1'))
        results = [F.not_run_result(document['assertions'][0], 'requested backend webgpu is unavailable')]
        self.assertEqual(results[0]['status'], 'NOT RUN')
        self.assertIsNone(results[0]['actual'])
        self.assertIn('unavailable', results[0]['detail'])
        report = report_for(results)
        F.validate_report(report)
        self.assertEqual(report['status'], 'NOT RUN')
        self.assertNotEqual(report['status'], 'PASS')

    def test_valid_report_accepted(self):
        F.validate_report(report_for([result('a.one'), result('a.two', kind='js', actual='8.22.0',
                                                          expected='8.22.0')]))

    def test_not_run_without_reason_rejected(self):
        with self.assertRaisesRegex(F.SpecError, 'NOT RUN requires a reason'):
            F.validate_report(report_for([result('a.one', status='NOT RUN', actual=None, detail=' ')]))

    def test_not_run_with_fabricated_actual_rejected(self):
        with self.assertRaisesRegex(F.SpecError, 'no fabricated actual'):
            F.validate_report(report_for([result('a.one', status='NOT RUN', actual=1,
                                                detail='unavailable')]))

    def test_summary_must_match_assertions(self):
        document = report_for([result('a.one')])
        document['summary'] = {'pass': 0, 'fail': 0, 'notRun': 1}
        with self.assertRaisesRegex(F.SpecError, 'summary must be computed'):
            F.validate_report(document)

    def test_status_must_be_computed(self):
        document = report_for([result('a.one', status='FAIL', actual=0)])
        document['status'] = 'PASS'
        with self.assertRaisesRegex(F.SpecError, 'status must be computed'):
            F.validate_report(document)

    def test_missing_fields_rejected(self):
        document = report_for([result('a.one')])
        del document['startedAt']
        with self.assertRaisesRegex(F.SpecError, 'missing report fields'):
            F.validate_report(document)


if __name__ == '__main__':
    unittest.main()
