#!/usr/bin/env python3
"""Offline unit tests for scripts/fx_eval.py (no browser, no network).

Run from the scripts directory: ``python -m unittest test_fx_eval``.
The real headless-Chrome gate run is opt-in with ``FX_EVAL_REAL_BROWSER=1``
(see RealBrowserGateTests); it reports honest NOT RUN when no browser exists.
"""
import contextlib
import io
import json
import os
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


def named_report(name, backend, statuses):
    """A valid stored eval report; statuses maps assertion id -> PASS/FAIL/NOT RUN."""
    results = []
    for ident, status in statuses.items():
        if status == 'NOT RUN':
            results.append({'id': ident, 'kind': 'exists', 'status': 'NOT RUN',
                            'actual': None, 'expected': 'present',
                            'detail': 'requested backend unavailable'})
        elif status == 'FAIL':
            results.append({'id': ident, 'kind': 'exists', 'status': 'FAIL',
                            'actual': 0, 'expected': 'present', 'detail': 'no element matched'})
        else:
            results.append({'id': ident, 'kind': 'exists', 'status': 'PASS',
                            'actual': 1, 'expected': 'present', 'detail': ''})
    summary = F.summarize(results)
    document = {'version': 1, 'name': name, 'html': 'editor.html', 'backend': backend,
                'startedAt': '2026-01-01T00:00:00Z', 'assertions': results,
                'summary': summary, 'status': F.report_status(summary)}
    F.validate_report(document)
    return document


def fake_runner(statuses_by_html):
    """Offline stand-in for fx_eval.run: writes a valid eval report per HTML."""
    def runner(html, spec, output, **kwargs):
        document = named_report(spec['name'], kwargs['backend'],
                                statuses_by_html[Path(html).stem])
        (Path(output) / F.REPORT_NAME).write_text(
            json.dumps(document, indent=2), encoding='utf-8')
        return document
    return runner


def gate_workspace(root, fixed, spec_ids, baseline_statuses, candidate_statuses):
    root = Path(root)
    (root / 'baseline.html').write_text('<html><body>baseline</body></html>', encoding='utf-8')
    (root / 'candidate.html').write_text('<html><body>candidate</body></html>', encoding='utf-8')
    spec_document = {'version': 1, 'name': 'fixture-gate',
                     'assertions': [{'id': ident, 'kind': 'exists', 'selector': '#x'}
                                    for ident in spec_ids]}
    (root / 'eval.json').write_text(json.dumps(spec_document), encoding='utf-8')
    gate = {'version': 1, 'name': 'fixture-gate', 'eval': 'eval.json', 'fixed': list(fixed)}
    (root / 'gate.json').write_text(json.dumps(gate), encoding='utf-8')
    report = F.run_gate(root / 'baseline.html', root / 'candidate.html', gate,
                        root / 'gate.json', root / 'evidence', backend='webgl2',
                        runner=fake_runner({'baseline': baseline_statuses,
                                            'candidate': candidate_statuses}))
    return report, root / 'evidence'


class GateSpecValidationTests(unittest.TestCase):
    def test_valid_gate_specs_accepted(self):
        F.validate_gate_spec({'version': 1, 'name': 'gate', 'eval': 'eval.json',
                              'fixed': ['a.one', 'a.two']})
        F.validate_gate_spec({'version': 1, 'name': 'gate', 'eval': 'nested/eval.json',
                              'fixed': []})

    def test_invalid_gate_specs_rejected(self):
        base = {'version': 1, 'name': 'gate', 'eval': 'eval.json', 'fixed': []}
        for change, message in (
                ({'version': 2}, 'unsupported gate spec version'),
                ({'version': True}, 'unsupported gate spec version'),
                ({'name': ' '}, 'gate spec name required'),
                ({'eval': '../outside.json'}, 'unsafe file path'),
                ({'eval': '/abs.json'}, 'relative POSIX path'),
                ({'fixed': 'a.one'}, 'gate fixed must be a list'),
                ({'fixed': ['Bad Id']}, 'invalid fixed assertion id'),
                ({'fixed': ['a.one', 'a.one']}, 'duplicate fixed assertion id')):
            document = dict(base)
            document.update(change)
            with self.assertRaisesRegex(F.SpecError, message):
                F.validate_gate_spec(document)
        with self.assertRaisesRegex(F.SpecError, 'exactly version, name, eval and fixed'):
            F.validate_gate_spec({**base, 'extra': 1})
        with self.assertRaisesRegex(F.SpecError, 'must be a JSON object'):
            F.validate_gate_spec([])

    def test_load_gate_spec_roundtrip(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'gate.json'
            path.write_text(json.dumps({'version': 1, 'name': 'gate', 'eval': 'eval.json',
                                        'fixed': []}), encoding='utf-8')
            self.assertEqual(F.load_gate_spec(path)['name'], 'gate')
            path.write_text('{not json', encoding='utf-8')
            with self.assertRaisesRegex(F.SpecError, 'cannot read gate spec'):
                F.load_gate_spec(path)

    def test_digests_are_stable_and_bound_to_content(self):
        document = spec(assertion())
        reordered = {'assertions': document['assertions'], 'name': document['name'],
                     'version': document['version']}
        self.assertEqual(F.spec_digest(document), F.spec_digest(reordered))
        self.assertRegex(F.spec_digest(document), r'^[0-9a-f]{64}$')
        self.assertNotEqual(F.spec_digest(document),
                            F.spec_digest(spec(assertion(id='other.one'))))
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'a.html'
            path.write_bytes(b'hello')
            self.assertEqual(F.sha256_file(path),
                             '2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824')


class GateLogicTests(unittest.TestCase):
    def test_transition_matrix(self):
        self.assertEqual(F.classify_transition('FAIL', 'PASS'), 'FIXED')
        self.assertEqual(F.classify_transition('PASS', 'PASS'), 'STILL PASS')
        self.assertEqual(F.classify_transition('PASS', 'FAIL'), 'REGRESSED')
        self.assertEqual(F.classify_transition('FAIL', 'FAIL'), 'STILL BROKEN')
        self.assertEqual(F.classify_transition('NOT RUN', 'PASS'), 'NOT RUN')
        self.assertEqual(F.classify_transition('FAIL', 'NOT RUN'), 'NOT RUN')
        self.assertEqual(F.classify_transition('NOT RUN', 'NOT RUN'), 'NOT RUN')
        with self.assertRaises(F.SpecError):
            F.classify_transition('MAYBE', 'PASS')

    def test_verdict_matrix(self):
        self.assertEqual(F.gate_verdict('fixed', 'FIXED'), 'ok')
        self.assertEqual(F.gate_verdict('fixed', 'STILL PASS'), 'fail')
        self.assertEqual(F.gate_verdict('fixed', 'STILL BROKEN'), 'fail')
        self.assertEqual(F.gate_verdict('fixed', 'NOT RUN'), 'unverified')
        self.assertEqual(F.gate_verdict('fixed', 'MISSING'), 'unverified')
        self.assertEqual(F.gate_verdict('kept', 'STILL PASS'), 'ok')
        self.assertEqual(F.gate_verdict('kept', 'FIXED'), 'ok')
        self.assertEqual(F.gate_verdict('kept', 'REGRESSED'), 'fail')
        self.assertEqual(F.gate_verdict('kept', 'STILL BROKEN'), 'fail')
        self.assertEqual(F.gate_verdict('kept', 'NOT RUN'), 'unverified')

    def test_status_precedence(self):
        self.assertEqual(F.gate_status({'fail': 1, 'unverified': 1}), 'FAIL')
        self.assertEqual(F.gate_status({'fail': 0, 'unverified': 1}), 'NOT RUN')
        self.assertEqual(F.gate_status({'fail': 0, 'unverified': 0}), 'PASS')

    def test_entry_reasons_are_explicit(self):
        failed = result('t.one', status='FAIL', actual=0, detail='no element')
        passed = result('t.one')
        self.assertEqual(F.gate_entry('t.one', 'fixed', failed, passed)['reason'], '')
        self.assertIn('invalid RED premise',
                      F.gate_entry('t.one', 'fixed', passed, passed)['reason'])
        self.assertIn('still FAIL',
                      F.gate_entry('t.one', 'fixed', failed, failed)['reason'])
        self.assertIn('new regression',
                      F.gate_entry('t.one', 'kept', passed, failed)['reason'])
        self.assertIn('baseline already failing',
                      F.gate_entry('t.one', 'kept', failed, failed)['reason'])
        unavailable = result('t.one', status='NOT RUN', actual=None, detail='no browser')
        not_run = F.gate_entry('t.one', 'fixed', unavailable, passed)
        self.assertEqual(not_run['transition'], 'NOT RUN')
        self.assertEqual(not_run['verdict'], 'unverified')
        self.assertIn('no browser', not_run['reason'])
        self.assertNotIn('baselineScreenshot', not_run)
        self.assertEqual(F.gate_entry('t.one', 'kept', passed, passed)['reason'], '')
        extra = F.gate_entry('t.one', 'kept', failed, passed)
        self.assertEqual(extra['verdict'], 'ok')
        self.assertIn('unexpected extra fix', extra['reason'])

    def test_summary_counts_both_groups(self):
        entries = [F.gate_entry('a.one', 'fixed', result('a.one', status='FAIL'), result('a.one')),
                   F.gate_entry('a.two', 'kept', result('a.two'), result('a.two'))]
        summary = F.summarize_gate(entries)
        self.assertEqual(summary['ok'], 2)
        self.assertEqual(summary['fixed'], 1)
        self.assertEqual(summary['stillPass'], 1)
        self.assertEqual(summary['fail'], 0)
        self.assertEqual(F.gate_status(summary), 'PASS')


class GateReportTests(unittest.TestCase):
    def entries(self):
        return [F.gate_entry('a.one', 'fixed', result('a.one', status='FAIL'), result('a.one')),
                F.gate_entry('a.two', 'kept', result('a.two'), result('a.two'))]

    def report(self, entries=None, **overrides):
        entries = self.entries() if entries is None else entries
        summary = F.summarize_gate(entries)
        document = {'version': 1, 'name': 'fixture', 'backend': 'webgl2',
                    'startedAt': '2026-01-01T00:00:00Z', 'finishedAt': '2026-01-01T00:00:01Z',
                    'baselineHtml': 'b.html', 'candidateHtml': 'c.html',
                    'baselineHtmlSha256': 'a' * 64, 'candidateHtmlSha256': 'b' * 64,
                    'evalSpec': 'eval.json', 'evalSpecSha256': 'c' * 64,
                    'fixed': ['a.one'], 'assertions': entries,
                    'summary': summary, 'status': F.gate_status(summary)}
        document.update(overrides)
        return document

    def test_valid_gate_report_accepted(self):
        F.validate_gate_report(self.report())

    def test_transition_must_match_statuses(self):
        document = self.report()
        document['assertions'][0] = dict(document['assertions'][0], transition='REGRESSED')
        with self.assertRaisesRegex(F.SpecError, 'transition must match'):
            F.validate_gate_report(document)

    def test_verdict_must_match_policy(self):
        document = self.report()
        document['assertions'][0] = dict(document['assertions'][0], verdict='fail')
        with self.assertRaisesRegex(F.SpecError, 'verdict must match'):
            F.validate_gate_report(document)

    def test_role_must_match_fixed_list(self):
        document = self.report()
        document['assertions'][1] = dict(document['assertions'][1], role='fixed')
        with self.assertRaisesRegex(F.SpecError, 'role must match'):
            F.validate_gate_report(document)

    def test_summary_and_status_must_be_computed(self):
        document = self.report()
        document['summary'] = dict(document['summary'], fixed=5)
        with self.assertRaisesRegex(F.SpecError, 'summary must be computed'):
            F.validate_gate_report(document)
        document = self.report()
        document['status'] = 'NOT RUN'
        with self.assertRaisesRegex(F.SpecError, 'status must be computed'):
            F.validate_gate_report(document)

    def test_non_ok_requires_reason(self):
        unavailable = result('a.one', status='NOT RUN', actual=None, detail='no browser')
        entry = F.gate_entry('a.one', 'fixed', unavailable, result('a.one'))
        document = self.report([entry], fixed=['a.one'])
        document['assertions'][0]['reason'] = ' '
        with self.assertRaisesRegex(F.SpecError, 'requires a reason'):
            F.validate_gate_report(document)

    def test_missing_fields_and_unknown_fields_rejected(self):
        document = self.report()
        del document['evalSpecSha256']
        with self.assertRaisesRegex(F.SpecError, 'missing gate report fields'):
            F.validate_gate_report(document)
        document = self.report()
        document['tampered'] = True
        with self.assertRaisesRegex(F.SpecError, 'unknown gate report fields'):
            F.validate_gate_report(document)

    def test_fixed_assertion_must_appear(self):
        entries = [F.gate_entry('a.one', 'kept', result('a.one', status='FAIL'), result('a.one')),
                   F.gate_entry('a.two', 'kept', result('a.two'), result('a.two'))]
        document = self.report(entries, fixed=['a.three'])
        with self.assertRaisesRegex(F.SpecError, 'fixed assertion missing'):
            F.validate_gate_report(document)


class GateRunTests(unittest.TestCase):
    def test_red_to_green_gate_passes_and_stores_evidence(self):
        with tempfile.TemporaryDirectory() as tmp:
            report, evidence = gate_workspace(
                tmp, ['target.one'], ['target.one', 'kept.one'],
                {'target.one': 'FAIL', 'kept.one': 'PASS'},
                {'target.one': 'PASS', 'kept.one': 'PASS'})
            self.assertEqual(report['status'], 'PASS')
            self.assertEqual(report['summary']['fixed'], 1)
            self.assertEqual(report['summary']['stillPass'], 1)
            transitions = {entry['id']: entry['transition'] for entry in report['assertions']}
            self.assertEqual(transitions, {'target.one': 'FIXED', 'kept.one': 'STILL PASS'})
            stored = json.loads((evidence / F.GATE_NAME).read_text(encoding='utf-8'))
            F.validate_gate_report(stored)
            self.assertEqual(stored['baselineReport'], 'baseline/' + F.REPORT_NAME)
            self.assertEqual(stored['baselineReportSha256'],
                             F.sha256_file(evidence / 'baseline' / F.REPORT_NAME))
            self.assertEqual(stored['candidateReportSha256'],
                             F.sha256_file(evidence / 'candidate' / F.REPORT_NAME))
            self.assertEqual(stored['baselineHtmlSha256'],
                             F.sha256_file(Path(tmp) / 'baseline.html'))
            self.assertEqual(stored['evalSpecSha256'],
                             F.spec_digest(F.load_spec(Path(tmp) / 'eval.json')))

    def test_regression_fails(self):
        with tempfile.TemporaryDirectory() as tmp:
            report, _ = gate_workspace(
                tmp, [], ['kept.one'],
                {'kept.one': 'PASS'}, {'kept.one': 'FAIL'})
            self.assertEqual(report['status'], 'FAIL')
            self.assertEqual(report['assertions'][0]['transition'], 'REGRESSED')
            self.assertIn('new regression', report['assertions'][0]['reason'])

    def test_baseline_that_already_passes_is_invalid_red(self):
        with tempfile.TemporaryDirectory() as tmp:
            report, _ = gate_workspace(
                tmp, ['target.one'], ['target.one'],
                {'target.one': 'PASS'}, {'target.one': 'PASS'})
            self.assertEqual(report['status'], 'FAIL')
            self.assertIn('invalid RED premise', report['assertions'][0]['reason'])

    def test_still_broken_fails(self):
        with tempfile.TemporaryDirectory() as tmp:
            report, _ = gate_workspace(
                tmp, ['target.one'], ['target.one'],
                {'target.one': 'FAIL'}, {'target.one': 'FAIL'})
            self.assertEqual(report['status'], 'FAIL')
            self.assertEqual(report['assertions'][0]['transition'], 'STILL BROKEN')

    def test_not_run_is_never_upgraded_to_green(self):
        for baseline, candidate in (('NOT RUN', 'PASS'), ('FAIL', 'NOT RUN'),
                                    ('NOT RUN', 'NOT RUN')):
            with tempfile.TemporaryDirectory() as tmp:
                report, _ = gate_workspace(
                    tmp, ['target.one'], ['target.one'],
                    {'target.one': baseline}, {'target.one': candidate})
                self.assertEqual(report['status'], 'NOT RUN')
                self.assertNotEqual(report['status'], 'PASS')
                self.assertEqual(report['assertions'][0]['verdict'], 'unverified')
                self.assertTrue(report['assertions'][0]['reason'])

    def test_missing_assertion_is_unverified(self):
        with tempfile.TemporaryDirectory() as tmp:
            report, _ = gate_workspace(
                tmp, ['target.one'], ['target.one', 'kept.one'],
                {'target.one': 'FAIL', 'kept.one': 'PASS'},
                {'target.one': 'PASS'})
            self.assertEqual(report['status'], 'NOT RUN')
            entry = {e['id']: e for e in report['assertions']}['kept.one']
            self.assertEqual(entry['transition'], 'MISSING')
            self.assertIn('missing from candidate', entry['reason'])

    def test_unexpected_extra_fix_is_reported_not_failed(self):
        with tempfile.TemporaryDirectory() as tmp:
            report, _ = gate_workspace(
                tmp, [], ['target.one'],
                {'target.one': 'FAIL'}, {'target.one': 'PASS'})
            self.assertEqual(report['status'], 'PASS')
            self.assertEqual(report['assertions'][0]['transition'], 'FIXED')
            self.assertIn('unexpected extra fix', report['assertions'][0]['reason'])

    def test_invalid_stored_eval_report_is_rejected(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / 'baseline.html').write_text('<html></html>', encoding='utf-8')
            (root / 'candidate.html').write_text('<html></html>', encoding='utf-8')
            spec_document = {'version': 1, 'name': 'fixture-gate',
                             'assertions': [{'id': 'a.one', 'kind': 'exists', 'selector': '#x'}]}
            (root / 'eval.json').write_text(json.dumps(spec_document), encoding='utf-8')
            gate = {'version': 1, 'name': 'fixture-gate', 'eval': 'eval.json', 'fixed': []}
            (root / 'gate.json').write_text(json.dumps(gate), encoding='utf-8')

            def bad_runner(html, spec, output, **kwargs):
                document = named_report(spec['name'], kwargs['backend'], {'a.one': 'PASS'})
                document['assertions'][0]['status'] = 'NOT RUN'  # fabricated actual
                (Path(output) / F.REPORT_NAME).write_text(json.dumps(document), encoding='utf-8')

            with self.assertRaisesRegex(F.SpecError, 'baseline invalid eval report'):
                F.run_gate(root / 'baseline.html', root / 'candidate.html', gate,
                           root / 'gate.json', root / 'evidence', runner=bad_runner)

    def test_fixed_id_must_exist_in_eval_spec(self):
        with tempfile.TemporaryDirectory() as tmp:
            with self.assertRaisesRegex(F.SpecError, 'fixed assertion not in eval spec'):
                gate_workspace(tmp, ['nope.one'], ['target.one'],
                               {'target.one': 'FAIL'}, {'target.one': 'PASS'})

    def test_output_directory_must_be_empty(self):
        with tempfile.TemporaryDirectory() as tmp:
            (Path(tmp) / 'evidence').mkdir()
            (Path(tmp) / 'evidence' / 'stale.txt').write_text('old', encoding='utf-8')
            with self.assertRaisesRegex(F.SpecError, 'must be empty'):
                gate_workspace(tmp, [], ['target.one'],
                               {'target.one': 'PASS'}, {'target.one': 'PASS'})

    def test_missing_html_rejected(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            gate = {'version': 1, 'name': 'g', 'eval': 'eval.json', 'fixed': []}
            (root / 'eval.json').write_text(json.dumps(spec(assertion())), encoding='utf-8')
            with self.assertRaisesRegex(F.SpecError, 'baseline HTML not found'):
                F.run_gate(root / 'missing.html', root / 'missing2.html', gate,
                           root / 'eval.json', root / 'out')


class GateCliTests(unittest.TestCase):
    def main_exit(self, argv):
        with contextlib.redirect_stderr(io.StringIO()):
            with self.assertRaises(SystemExit) as caught:
                F.main(argv)
        return caught.exception.code

    def test_gate_requires_baseline_and_candidate(self):
        self.assertEqual(self.main_exit(['--gate', 'gate.json', '--output', 'out']), 2)

    def test_gate_rejects_single_run_flags(self):
        self.assertEqual(self.main_exit(['--gate', 'gate.json', '--html', 'a.html',
                                         '--baseline', 'b.html', '--candidate', 'c.html',
                                         '--output', 'out']), 2)

    def test_gate_rejects_fail_fast(self):
        self.assertEqual(self.main_exit(['--gate', 'gate.json', '--baseline', 'b.html',
                                         '--candidate', 'c.html', '--fail-fast',
                                         '--output', 'out']), 2)

    def test_baseline_requires_gate(self):
        self.assertEqual(self.main_exit(['--html', 'a.html', '--spec', 's.json',
                                         '--baseline', 'b.html', '--output', 'out']), 2)

    def test_single_run_still_requires_html_and_spec(self):
        self.assertEqual(self.main_exit(['--output', 'out']), 2)


REAL_BROWSER = os.environ.get('FX_EVAL_REAL_BROWSER') == '1'
GATE_FIXTURES = Path(__file__).resolve().parent / 'fixtures' / 'fx_eval' / 'regression_gate'


@unittest.skipUnless(REAL_BROWSER, 'set FX_EVAL_REAL_BROWSER=1 for the real headless-Chrome gate')
class RealBrowserGateTests(unittest.TestCase):
    def test_fixture_gate_red_green_and_reversed_direction(self):
        gate = F.load_gate_spec(GATE_FIXTURES / 'gate.json')
        with tempfile.TemporaryDirectory() as tmp:
            forward = F.run_gate(GATE_FIXTURES / 'baseline.html',
                                 GATE_FIXTURES / 'candidate.html', gate,
                                 GATE_FIXTURES / 'gate.json', Path(tmp) / 'forward')
            if forward['status'] == 'NOT RUN':
                # No browser/Pillow: honest NOT RUN, never a fabricated GREEN.
                self.assertEqual(forward['summary']['ok'], 0)
                self.assertTrue(all(entry['transition'] == 'NOT RUN'
                                    for entry in forward['assertions']))
                return
            self.assertEqual(forward['status'], 'PASS')
            transitions = {entry['id']: entry['transition'] for entry in forward['assertions']}
            self.assertEqual(transitions['status.ready'], 'FIXED')
            self.assertEqual(transitions['canvas.painted'], 'STILL PASS')
            self.assertEqual(transitions['page.network'], 'STILL PASS')
            self.assertTrue((Path(tmp) / 'forward' / 'baseline' / 'status.ready.png').is_file())
            stored = json.loads((Path(tmp) / 'forward' / F.GATE_NAME).read_text(encoding='utf-8'))
            F.validate_gate_report(stored)
            self.assertTrue(stored['browser'])
            # Swapping the builds must flip the gate to FAIL (REGRESSED), not PASS.
            reverse = F.run_gate(GATE_FIXTURES / 'candidate.html',
                                 GATE_FIXTURES / 'baseline.html', gate,
                                 GATE_FIXTURES / 'gate.json', Path(tmp) / 'reverse')
            self.assertEqual(reverse['status'], 'FAIL')
            reversed_entry = {e['id']: e for e in reverse['assertions']}['status.ready']
            self.assertEqual(reversed_entry['transition'], 'REGRESSED')


if __name__ == '__main__':
    unittest.main()
