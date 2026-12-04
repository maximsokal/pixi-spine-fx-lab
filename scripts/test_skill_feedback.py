"""Offline tests for scripts/skill_feedback.py using a fake gh executable."""
import contextlib
import io
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import skill_feedback as S  # noqa: E402

FEEDBACK = {
    'skill': 'pixi-spine-fx-editor',
    'summary': 'Editor crashes when a snow layer has zero particles',
    'evidence': [
        'command: node scripts/build_snow_editor.py',
        'output: TypeError: cannot read properties of undefined (reading "count")',
        'path: scripts/build_snow_editor.py',
    ],
    'suggestion': 'Guard the particle count and show an empty-layer warning.',
    'severity': 'high',
    'sessionRef': 'session-2026-12-04-a',
}

# Records argv and serves canned JSON from files next to itself.
FAKE_GH = '''\
import json
import sys
from pathlib import Path

state = Path(__file__).resolve().parent
with (state / "calls.jsonl").open("a", encoding="utf-8") as handle:
    handle.write(json.dumps(sys.argv[1:], ensure_ascii=False) + "\\n")

args = sys.argv[1:]
if args[:2] == ["issue", "list"]:
    if (state / "fail_list").exists():
        sys.stderr.write("gh: simulated list failure\\n")
        raise SystemExit(1)
    issues = state / "issues.json"
    print(json.dumps(json.loads(issues.read_text(encoding="utf-8")) if issues.exists() else []))
elif args[:2] == ["issue", "view"]:
    if (state / "fail_view").exists():
        sys.stderr.write("gh: simulated view failure\\n")
        raise SystemExit(1)
    issue = state / "issue.json"
    if not issue.exists():
        sys.stderr.write("gh: issue not found\\n")
        raise SystemExit(1)
    print(issue.read_text(encoding="utf-8"))
elif args[:2] == ["issue", "create"]:
    if (state / "fail_create").exists():
        sys.stderr.write("gh: simulated create failure\\n")
        raise SystemExit(1)
    url = state / "create_url.txt"
    print(url.read_text(encoding="utf-8").strip() if url.exists()
          else "https://github.com/maximsokal/pixi-spine-fx-lab/issues/999")
elif args[:2] == ["issue", "comment"]:
    if (state / "fail_comment").exists():
        sys.stderr.write("gh: simulated comment failure\\n")
        raise SystemExit(1)
    url = state / "comment_url.txt"
    print(url.read_text(encoding="utf-8").strip() if url.exists()
          else "https://github.com/maximsokal/pixi-spine-fx-lab/issues/7#issuecomment-123456")
else:
    sys.stderr.write("gh: unsupported fake command: " + " ".join(args) + "\\n")
    raise SystemExit(2)
'''


class FakeGhTestCase(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.state = self.root / 'state'
        self.state.mkdir()
        self.gh_impl = self.state / 'gh_impl.py'
        self.gh_impl.write_text(FAKE_GH, encoding='utf-8')
        # A .cmd shim cannot be executed by CreateProcess without a shell on
        # Windows, so the fake gh is installed as a command prefix there; on
        # POSIX it is a real executable named gh.
        if os.name == 'nt':
            self.gh_command = [sys.executable, str(self.gh_impl)]
        else:
            bin_dir = self.root / 'bin'
            bin_dir.mkdir()
            launcher = bin_dir / 'gh'
            launcher.write_text(f'#!/bin/sh\nexec "{sys.executable}" "{self.gh_impl}" "$@"\n')
            launcher.chmod(0o755)
            path = f'{bin_dir}{os.pathsep}{os.environ.get("PATH", "")}'
            patcher = mock.patch.dict(os.environ, {'PATH': path})
            patcher.start()
            self.addCleanup(patcher.stop)
            self.gh_command = ['gh']
        patcher = mock.patch.object(S, 'GH', self.gh_command)
        patcher.start()
        self.addCleanup(patcher.stop)

    # -- helpers ---------------------------------------------------------
    def run_cli(self, argv):
        out, err = io.StringIO(), io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            code = S.main(argv)
        return code, out.getvalue(), err.getvalue()

    def write_feedback(self, data=None):
        path = self.root / 'feedback.json'
        path.write_text(json.dumps(data if data is not None else FEEDBACK), encoding='utf-8')
        return str(path)

    def set_issues(self, issues):
        (self.state / 'issues.json').write_text(json.dumps(issues), encoding='utf-8')

    def set_issue(self, **overrides):
        issue = {'number': 7, 'title': 'Existing feedback issue', 'state': 'OPEN',
                 'url': 'https://example.invalid/7', 'body': '', 'comments': []}
        issue.update(overrides)
        (self.state / 'issue.json').write_text(json.dumps(issue), encoding='utf-8')
        return issue

    def update_calls(self):
        return [call for call in self.calls() if call[:2] == ['issue', 'comment']]

    def view_calls(self):
        return [call for call in self.calls() if call[:2] == ['issue', 'view']]

    def touch(self, name):
        (self.state / name).touch()

    def calls(self):
        path = self.state / 'calls.jsonl'
        if not path.exists():
            return []
        return [json.loads(line) for line in path.read_text(encoding='utf-8').splitlines() if line]

    def create_calls(self):
        return [call for call in self.calls() if call[:2] == ['issue', 'create']]

    def rendered(self, data=None):
        return S.render_issue(S.validate_feedback(data if data is not None else FEEDBACK))

    def rendered_comment(self, data=None):
        return S.render_comment(S.validate_feedback(data if data is not None else FEEDBACK))

    # -- dry run ---------------------------------------------------------
    def test_dry_run_renders_title_body_labels_and_marker(self):
        path = self.write_feedback()
        code, out, err = self.run_cli(['--dry-run', path])
        self.assertEqual(code, 0)
        self.assertEqual(err, '')
        issue = self.rendered()
        self.assertIn(f"Title: {issue['title']}", out)
        self.assertIn('Labels: skill-feedback', out)
        self.assertIn(issue['body'], out)
        self.assertIn(f"<!-- skill-feedback:{issue['digest']} -->", out)
        self.assertEqual(self.calls(), [])

    def test_default_mode_is_dry_run(self):
        path = self.write_feedback()
        self.assertEqual(self.run_cli([path]), self.run_cli(['--dry-run', path]))

    def test_stdin_input(self):
        with mock.patch.object(sys, 'stdin', io.StringIO(json.dumps(FEEDBACK))):
            code, out, _ = self.run_cli([])
        self.assertEqual(code, 0)
        self.assertIn('Title: [skill-feedback]', out)

    def test_rendering_is_deterministic(self):
        self.assertEqual(self.rendered(), self.rendered())
        self.assertEqual(self.rendered()['body'], self.rendered()['body'])

    # -- dual opt-in -----------------------------------------------------
    def test_file_requires_approve(self):
        path = self.write_feedback()
        with self.assertRaises(SystemExit) as caught:
            self.run_cli(['--file', path])
        self.assertEqual(caught.exception.code, 2)
        self.assertEqual(self.calls(), [])

    def test_approve_requires_file(self):
        path = self.write_feedback()
        with self.assertRaises(SystemExit) as caught:
            self.run_cli(['--approve', path])
        self.assertEqual(caught.exception.code, 2)

    def test_force_requires_file(self):
        path = self.write_feedback()
        with self.assertRaises(SystemExit) as caught:
            self.run_cli(['--force', path])
        self.assertEqual(caught.exception.code, 2)

    def test_dry_run_and_file_are_mutually_exclusive(self):
        path = self.write_feedback()
        with self.assertRaises(SystemExit) as caught:
            self.run_cli(['--dry-run', '--file', '--approve', path])
        self.assertEqual(caught.exception.code, 2)

    # -- filing ----------------------------------------------------------
    def test_file_creates_issue_with_exact_argv(self):
        path = self.write_feedback()
        code, out, err = self.run_cli(['--file', '--approve', path])
        self.assertEqual(code, 0, err)
        self.assertEqual(out.strip(), 'https://github.com/maximsokal/pixi-spine-fx-lab/issues/999')
        issue = self.rendered()
        expected = ['issue', 'create', '--repo', S.REPO, '--title', issue['title'],
                    '--body', issue['body'], '--label', S.LABEL]
        self.assertEqual(self.create_calls(), [expected])
        searches = [call for call in self.calls() if call[:2] == ['issue', 'list']]
        self.assertEqual(len(searches), 2)
        self.assertTrue(all('--search' in call for call in searches))

    def test_file_reports_create_failure(self):
        self.touch('fail_create')
        path = self.write_feedback()
        code, out, err = self.run_cli(['--file', '--approve', path])
        self.assertEqual(code, 1)
        self.assertIn('simulated create failure', err)
        self.assertNotIn('https://', out)

    # -- dedupe ----------------------------------------------------------
    def test_dedupe_refuses_identical_normalized_title(self):
        issue = self.rendered()
        self.set_issues([{'number': 7, 'title': '  ' + issue['title'].upper() + ' ',
                          'body': '', 'url': 'https://example.invalid/7'}])
        path = self.write_feedback()
        code, _, err = self.run_cli(['--file', '--approve', path])
        self.assertEqual(code, 1)
        self.assertIn('#7', err)
        self.assertIn('--force', err)
        self.assertIn('--update 7', err)
        self.assertEqual(self.create_calls(), [])

    def test_dedupe_refuses_matching_body_marker(self):
        issue = self.rendered()
        self.set_issues([{'number': 8, 'title': 'Something else entirely',
                          'body': f'Details\n\n{issue["body"].splitlines()[0]}\n',
                          'url': 'https://example.invalid/8'}])
        path = self.write_feedback()
        code, _, err = self.run_cli(['--file', '--approve', path])
        self.assertEqual(code, 1)
        self.assertIn('#8', err)
        self.assertEqual(self.create_calls(), [])

    def test_force_overrides_dedupe(self):
        issue = self.rendered()
        self.set_issues([{'number': 7, 'title': issue['title'], 'body': '',
                          'url': 'https://example.invalid/7'}])
        path = self.write_feedback()
        code, out, err = self.run_cli(['--file', '--approve', '--force', path])
        self.assertEqual(code, 0, err)
        self.assertIn('issues/999', out)
        self.assertEqual(len(self.create_calls()), 1)
        self.assertEqual([call for call in self.calls() if call[:2] == ['issue', 'list']], [])

    def test_dedupe_search_failure_blocks_filing(self):
        self.touch('fail_list')
        path = self.write_feedback()
        code, _, err = self.run_cli(['--file', '--approve', path])
        self.assertEqual(code, 1)
        self.assertIn('simulated list failure', err)
        self.assertEqual(self.create_calls(), [])

    # -- validation ------------------------------------------------------
    def test_invalid_feedback_rejected(self):
        cases = {
            'not an object': [],
            'missing skill': {key: value for key, value in FEEDBACK.items() if key != 'skill'},
            'missing evidence': {key: value for key, value in FEEDBACK.items() if key != 'evidence'},
            'empty summary': dict(FEEDBACK, summary='   '),
            'wrong skill type': dict(FEEDBACK, skill=7),
            'empty evidence': dict(FEEDBACK, evidence=[]),
            'whitespace evidence': dict(FEEDBACK, evidence=['  ']),
            'non-string evidence': dict(FEEDBACK, evidence=[1]),
            'unknown field': dict(FEEDBACK, extra='nope'),
            'bad severity': dict(FEEDBACK, severity='urgent'),
            'empty session ref': dict(FEEDBACK, sessionRef=' '),
            'control character': dict(FEEDBACK, summary='bad \x00 value'),
        }
        for name, data in cases.items():
            with self.subTest(name), self.assertRaises(S.FeedbackError):
                S.validate_feedback(data)

    def test_cli_rejects_invalid_feedback(self):
        path = self.write_feedback(dict(FEEDBACK, evidence=[]))
        code, out, err = self.run_cli([path])
        self.assertEqual(code, 1)
        self.assertEqual(out, '')
        self.assertIn('skill_feedback: evidence', err)

    # -- no shell injection ----------------------------------------------
    def test_no_shell_injection_payload_stays_one_argv_element(self):
        pwned = self.root / 'pwned'
        payload = f'$(touch "{pwned}") `touch "{pwned}"` & echo'
        data = dict(FEEDBACK, summary=f'Crash with {payload}',
                    evidence=[f'command: echo {payload}', f'output: `{payload}`'])
        path = self.write_feedback(data)
        real_run = subprocess.run
        with mock.patch('subprocess.run', wraps=real_run) as spy:
            code, _, err = self.run_cli(['--file', '--approve', path])
        self.assertEqual(code, 0, err)
        for call in spy.call_args_list:
            self.assertIsInstance(call.args[0], list)
            self.assertIs(call.kwargs.get('shell'), False)
            self.assertTrue(all(isinstance(part, str) for part in call.args[0]))
        issue = self.rendered(data)
        create = self.create_calls()[0]
        self.assertEqual(create[create.index('--title') + 1], issue['title'])
        self.assertEqual(create[create.index('--body') + 1], issue['body'])
        self.assertIn(payload, create[create.index('--title') + 1])
        self.assertFalse(pwned.exists())

    # -- update existing issue -------------------------------------------
    def test_update_preview_renders_comment_and_writes_nothing(self):
        self.set_issue()
        path = self.write_feedback()
        code, out, err = self.run_cli(['--update', '7', path])
        self.assertEqual(code, 0, err)
        self.assertEqual(err, '')
        comment = self.rendered_comment()
        self.assertIn('Update: #7 Existing feedback issue (OPEN)', out)
        self.assertIn('URL: https://example.invalid/7', out)
        self.assertIn(comment['body'], out)
        self.assertIn(f"<!-- skill-feedback:{comment['digest']} -->", out)
        self.assertEqual(self.view_calls(), [
            ['issue', 'view', '7', '--repo', S.REPO,
             '--json', 'number,title,state,url,body,comments'],
        ])
        self.assertEqual(self.update_calls(), [])
        self.assertEqual(self.create_calls(), [])

    def test_update_posts_exactly_one_comment_and_never_creates(self):
        self.set_issue()
        path = self.write_feedback()
        code, out, err = self.run_cli(['--update', '7', '--approve', path])
        self.assertEqual(code, 0, err)
        self.assertEqual(
            out.strip(),
            'https://github.com/maximsokal/pixi-spine-fx-lab/issues/7#issuecomment-123456')
        comment = self.rendered_comment()
        self.assertEqual(self.calls(), [
            ['issue', 'view', '7', '--repo', S.REPO,
             '--json', 'number,title,state,url,body,comments'],
            ['issue', 'comment', '7', '--repo', S.REPO, '--body', comment['body']],
        ])
        self.assertEqual(self.create_calls(), [])

    def test_update_without_approve_is_only_a_preview(self):
        self.set_issue()
        path = self.write_feedback()
        code, _, err = self.run_cli(['--update', '7', path])
        self.assertEqual(code, 0, err)
        self.assertEqual(self.update_calls(), [])

    def test_update_rejects_missing_issue(self):
        path = self.write_feedback()
        code, out, err = self.run_cli(['--update', '7', '--approve', path])
        self.assertEqual(code, 1)
        self.assertEqual(out, '')
        self.assertIn('issue not found', err)
        self.assertEqual(self.update_calls(), [])
        self.assertEqual(self.create_calls(), [])

    def test_update_reports_view_failure_without_writing(self):
        self.touch('fail_view')
        path = self.write_feedback()
        code, _, err = self.run_cli(['--update', '7', '--approve', path])
        self.assertEqual(code, 1)
        self.assertIn('simulated view failure', err)
        self.assertEqual(self.update_calls(), [])
        self.assertEqual(self.create_calls(), [])

    def test_update_rejects_closed_issue(self):
        self.set_issue(state='CLOSED')
        path = self.write_feedback()
        code, _, err = self.run_cli(['--update', '7', '--approve', path])
        self.assertEqual(code, 1)
        self.assertIn('#7 is closed', err)
        self.assertEqual(self.update_calls(), [])
        self.assertEqual(self.create_calls(), [])

    def test_update_refuses_digest_already_recorded(self):
        comment = self.rendered_comment()
        cases = {
            'issue body': {'body': f'Prior report\n\n{comment["body"].splitlines()[0]}\n'},
            'existing comment': {'comments': [{'id': 'IC_1', 'body': comment['body']}]},
        }
        for name, overrides in cases.items():
            with self.subTest(name):
                self.set_issue(**overrides)
                path = self.write_feedback()
                code, _, err = self.run_cli(['--update', '7', '--approve', path])
                self.assertEqual(code, 1)
                self.assertIn('already recorded', err)
                self.assertEqual(self.update_calls(), [])
                self.assertEqual(self.create_calls(), [])

    def test_update_preview_notes_already_recorded_digest(self):
        comment = self.rendered_comment()
        self.set_issue(comments=[{'id': 'IC_1', 'body': comment['body']}])
        path = self.write_feedback()
        code, out, err = self.run_cli(['--update', '7', path])
        self.assertEqual(code, 0, err)
        self.assertIn('already recorded', out)
        self.assertIn('would be refused', out)
        self.assertEqual(self.update_calls(), [])

    def test_update_comment_failure_is_reported_and_not_retried(self):
        self.set_issue()
        self.touch('fail_comment')
        path = self.write_feedback()
        code, out, err = self.run_cli(['--update', '7', '--approve', path])
        self.assertEqual(code, 1)
        self.assertEqual(out, '')
        self.assertIn('simulated comment failure', err)
        self.assertEqual(len(self.update_calls()), 1)
        self.assertEqual(self.create_calls(), [])

    def test_update_invalid_comment_url_reports_ambiguity_without_retry(self):
        self.set_issue()
        path = self.write_feedback()
        cases = {
            'not a url': 'not a comment url',
            'wrong issue': 'https://github.com/maximsokal/pixi-spine-fx-lab/issues/77#issuecomment-1',
        }
        for name, url in cases.items():
            with self.subTest(name):
                calls = self.state / 'calls.jsonl'
                if calls.exists():
                    calls.unlink()
                (self.state / 'comment_url.txt').write_text(url + '\n', encoding='utf-8')
                code, out, err = self.run_cli(['--update', '7', '--approve', path])
                self.assertEqual(code, 1)
                self.assertEqual(out, '')
                self.assertIn('verify the issue before retrying', err)
                self.assertEqual(len(self.update_calls()), 1)
                self.assertEqual(self.create_calls(), [])

    def test_update_requires_a_positive_numeric_issue(self):
        path = self.write_feedback()
        for value in ('0', '-1', 'abc'):
            with self.subTest(value), self.assertRaises(SystemExit) as caught:
                self.run_cli(['--update', value, path])
            self.assertEqual(caught.exception.code, 2)
        self.assertEqual(self.calls(), [])

    def test_update_rejects_force(self):
        self.set_issue()
        path = self.write_feedback()
        with self.assertRaises(SystemExit) as caught:
            self.run_cli(['--update', '7', '--approve', '--force', path])
        self.assertEqual(caught.exception.code, 2)
        self.assertEqual(self.calls(), [])

    def test_update_and_file_are_mutually_exclusive(self):
        path = self.write_feedback()
        with self.assertRaises(SystemExit) as caught:
            self.run_cli(['--file', '--approve', '--update', '7', path])
        self.assertEqual(caught.exception.code, 2)
        self.assertEqual(self.calls(), [])

    # -- list ------------------------------------------------------------
    def test_list_prints_filed_issues_in_number_order(self):
        self.set_issues([
            {'number': 12, 'title': 'Second', 'state': 'OPEN', 'url': 'https://example.invalid/12'},
            {'number': 3, 'title': 'First', 'state': 'CLOSED', 'url': 'https://example.invalid/3'},
        ])
        code, out, err = self.run_cli(['--list'])
        self.assertEqual(code, 0, err)
        self.assertEqual(out.splitlines(), [
            '#3 [CLOSED] First https://example.invalid/3',
            '#12 [OPEN] Second https://example.invalid/12',
        ])
        self.assertEqual(self.calls(), [['issue', 'list', '--repo', S.REPO, '--label', S.LABEL,
                                         '--state', 'all', '--limit', '100', '--json',
                                         'number,title,state,url']])

    def test_list_does_not_read_stdin(self):
        class NoRead:
            def read(self):
                raise AssertionError('stdin must not be read')

        self.set_issues([])
        with mock.patch.object(sys, 'stdin', NoRead()):
            code, _, _ = self.run_cli(['--list'])
        self.assertEqual(code, 0)

    def test_list_rejects_feedback_file(self):
        path = self.write_feedback()
        with self.assertRaises(SystemExit) as caught:
            self.run_cli(['--list', path])
        self.assertEqual(caught.exception.code, 2)


if __name__ == '__main__':
    unittest.main()
