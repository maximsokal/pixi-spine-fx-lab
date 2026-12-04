#!/usr/bin/env python3
"""Turn user-approved skill feedback into a structured GitHub issue.

Input is a JSON object (file or stdin) with ``skill``, ``summary``, ``evidence``
and ``suggestion`` (required) plus optional ``severity`` and ``sessionRef``.
Nothing is published by default: ``--file`` additionally requires ``--approve``
for the exact rendered payload, and an existing open issue with the same
normalized title or body marker blocks filing unless ``--force`` is given.
``--update ISSUE`` previews a follow-up comment on an existing issue and posts
it only with ``--approve``; it never creates an issue and refuses to repeat a
digest already recorded on that issue.
"""
import argparse
import hashlib
import json
import re
import subprocess
import sys
from pathlib import Path

REPO = 'maximsokal/pixi-spine-fx-lab'
LABEL = 'skill-feedback'
GH = ['gh']
REQUIRED_FIELDS = ('skill', 'summary', 'evidence', 'suggestion')
OPTIONAL_FIELDS = ('severity', 'sessionRef')
SEVERITIES = ('low', 'medium', 'high', 'critical')
TITLE_LIMIT = 200
MAX_EVIDENCE = 20
FIELD_LIMITS = {'skill': 100, 'summary': 500, 'suggestion': 8000, 'sessionRef': 200, 'evidence': 4000}
# Control characters that cannot be rendered or passed safely as an argument.
CONTROL = re.compile(r'[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]')


class FeedbackError(ValueError):
    """Invalid feedback or a failed gh operation."""


def text_field(value, name, limit):
    if not isinstance(value, str) or not value.strip():
        raise FeedbackError(f'{name} must be a non-empty string')
    if len(value) > limit:
        raise FeedbackError(f'{name} exceeds {limit} characters')
    if CONTROL.search(value):
        raise FeedbackError(f'{name} contains control characters')
    return value.replace('\r\n', '\n').replace('\r', '\n').strip()


def evidence_field(value):
    items = [value] if isinstance(value, str) else value
    if not isinstance(items, list) or not items:
        raise FeedbackError('evidence must be a non-empty string or list of strings')
    if len(items) > MAX_EVIDENCE:
        raise FeedbackError(f'evidence has more than {MAX_EVIDENCE} entries')
    return [text_field(item, f'evidence[{index}]', FIELD_LIMITS['evidence'])
            for index, item in enumerate(items)]


def validate_feedback(data):
    """Validate a raw feedback object and return the normalized form."""
    if not isinstance(data, dict):
        raise FeedbackError('feedback must be a JSON object')
    unknown = sorted(set(data) - set(REQUIRED_FIELDS) - set(OPTIONAL_FIELDS))
    if unknown:
        raise FeedbackError('unknown field(s): ' + ', '.join(unknown))
    missing = [name for name in REQUIRED_FIELDS if name not in data]
    if missing:
        raise FeedbackError('missing required field(s): ' + ', '.join(missing))
    result = {
        'skill': text_field(data['skill'], 'skill', FIELD_LIMITS['skill']),
        'summary': text_field(data['summary'], 'summary', FIELD_LIMITS['summary']),
        'evidence': evidence_field(data['evidence']),
        'suggestion': text_field(data['suggestion'], 'suggestion', FIELD_LIMITS['suggestion']),
        'severity': 'medium',
        'sessionRef': None,
    }
    if 'severity' in data:
        severity = data['severity']
        if not isinstance(severity, str) or severity.strip().lower() not in SEVERITIES:
            raise FeedbackError('severity must be one of: ' + ', '.join(SEVERITIES))
        result['severity'] = severity.strip().lower()
    if 'sessionRef' in data:
        result['sessionRef'] = text_field(data['sessionRef'], 'sessionRef', FIELD_LIMITS['sessionRef'])
    return result


def load_feedback(source):
    try:
        if source == '-':
            stream = getattr(sys.stdin, 'buffer', sys.stdin)
            raw = stream.read()
            text = raw.decode('utf-8') if isinstance(raw, bytes) else raw
        else:
            text = Path(source).read_text(encoding='utf-8')
    except (OSError, UnicodeDecodeError) as error:
        raise FeedbackError(f'cannot read feedback: {error}') from error
    try:
        return json.loads(text)
    except json.JSONDecodeError as error:
        raise FeedbackError(f'invalid JSON: {error.msg} at line {error.lineno} column {error.colno}') from error


def feedback_digest(feedback):
    """Stable hash of the normalized content, independent of severity/session."""
    payload = {name: feedback[name] for name in REQUIRED_FIELDS}
    canonical = json.dumps(payload, ensure_ascii=False, sort_keys=True, separators=(',', ':'))
    return hashlib.sha256(canonical.encode('utf-8')).hexdigest()


def marker(digest):
    return f'<!-- skill-feedback:{digest} -->'


def clip(text, limit):
    if len(text) <= limit:
        return text
    return text[:limit - 3].rstrip() + '...'


def issue_title(feedback):
    summary = ' '.join(feedback['summary'].split())
    return clip(f"[skill-feedback] {feedback['skill']}: {summary}", TITLE_LIMIT)


def fenced(text):
    """Wrap text in a backtick fence longer than any run inside it."""
    runs = re.findall(r'`+', text)
    fence = '`' * max(3, max((len(run) for run in runs), default=0) + 1)
    return f'{fence}\n{text}\n{fence}'


def issue_body(feedback, digest):
    evidence = '\n\n'.join(feedback['evidence'])
    session = feedback['sessionRef'] or 'not provided'
    return '\n'.join([
        marker(digest),
        '## Summary', '', feedback['summary'], '',
        '## Skill', '',
        f"- **Skill:** {feedback['skill']}",
        f"- **Severity:** {feedback['severity']}",
        f'- **Session reference:** {session}', '',
        '## Evidence', '', fenced(evidence), '',
        '## Suggestion', '', feedback['suggestion'], '',
        '## Provenance', '',
        '- Generated by `scripts/skill_feedback.py` from user-approved feedback.',
        f'- Feedback digest: `sha256:{digest}`',
        f'- Target repository: `{REPO}`',
        '',
    ])


def render_issue(feedback):
    digest = feedback_digest(feedback)
    return {'title': issue_title(feedback), 'body': issue_body(feedback, digest),
            'labels': [LABEL], 'digest': digest}


def comment_body(feedback, digest):
    evidence = '\n\n'.join(feedback['evidence'])
    session = feedback['sessionRef'] or 'not provided'
    return '\n'.join([
        marker(digest),
        '## Follow-up skill feedback', '',
        '### Summary', '', feedback['summary'], '',
        f"- **Skill:** {feedback['skill']}",
        f"- **Severity:** {feedback['severity']}",
        f'- **Session reference:** {session}', '',
        '### Evidence', '', fenced(evidence), '',
        '### Suggestion', '', feedback['suggestion'], '',
        '### Provenance', '',
        '- Appended by `scripts/skill_feedback.py` from user-approved feedback.',
        f'- Feedback digest: `sha256:{digest}`',
        f'- Target repository: `{REPO}`',
        '',
    ])


def render_comment(feedback):
    digest = feedback_digest(feedback)
    return {'body': comment_body(feedback, digest), 'digest': digest}


def normalize_title(title):
    return ' '.join(title.casefold().split())


def run_gh(args):
    try:
        result = subprocess.run([*GH, *args], capture_output=True, text=True,
                                encoding='utf-8', errors='replace', shell=False)
    except OSError as error:
        raise FeedbackError(f'cannot run gh: {error}') from error
    if result.returncode != 0:
        detail = result.stderr.strip() or result.stdout.strip() or f'exit {result.returncode}'
        raise FeedbackError(f'gh {" ".join(args[:2])} failed: {detail}')
    return result


def gh_json(args):
    try:
        return json.loads(run_gh(args).stdout)
    except json.JSONDecodeError as error:
        raise FeedbackError('gh returned invalid JSON') from error


def find_duplicate(title, digest):
    """Search open issues for the same normalized title or body marker."""
    queries = [f'"{title.replace(chr(34), "")}" in:title', digest]
    for query in queries:
        issues = gh_json(['issue', 'list', '--repo', REPO, '--state', 'open', '--search', query,
                          '--json', 'number,title,body,url', '--limit', '100'])
        if not isinstance(issues, list):
            raise FeedbackError('gh returned an unexpected issue list')
        for issue in issues:
            if not isinstance(issue, dict) or not isinstance(issue.get('number'), int):
                raise FeedbackError('gh returned an unexpected issue record')
            if (normalize_title(issue.get('title') or '') == normalize_title(title)
                    or marker(digest) in (issue.get('body') or '')):
                return {'number': issue['number'], 'title': issue.get('title') or '',
                        'url': issue.get('url') or ''}
    return None


def file_issue(issue):
    result = run_gh(['issue', 'create', '--repo', REPO, '--title', issue['title'],
                     '--body', issue['body'], '--label', LABEL])
    url = next((line.strip() for line in reversed(result.stdout.splitlines()) if line.strip()), '')
    if not url.startswith('https://'):
        raise FeedbackError('gh issue create did not return an issue URL')
    return url


def get_issue(number):
    issue = gh_json(['issue', 'view', str(number), '--repo', REPO,
                     '--json', 'number,title,state,url,body,comments'])
    if not isinstance(issue, dict) or not isinstance(issue.get('number'), int):
        raise FeedbackError('gh returned an unexpected issue record')
    return issue


def recorded_feedback(issue, digest):
    """Return where the digest is already recorded on the issue, if anywhere."""
    if marker(digest) in (issue.get('body') or ''):
        return 'the issue body'
    comments = issue.get('comments') or []
    if not isinstance(comments, list):
        raise FeedbackError('gh returned an unexpected comment list')
    for comment in comments:
        if not isinstance(comment, dict):
            raise FeedbackError('gh returned an unexpected comment record')
        if marker(digest) in (comment.get('body') or ''):
            return 'an existing comment'
    return None


def comment_issue(number, body):
    result = run_gh(['issue', 'comment', str(number), '--repo', REPO, '--body', body])
    url = next((line.strip() for line in reversed(result.stdout.splitlines()) if line.strip()), '')
    if not url.startswith('https://') or not re.search(rf'/issues/{number}(?:#|$)', url):
        raise FeedbackError(
            f'gh issue comment did not return a comment URL for #{number}; '
            'the comment may still have been posted - verify the issue before retrying')
    return url


def list_filed():
    issues = gh_json(['issue', 'list', '--repo', REPO, '--label', LABEL, '--state', 'all',
                      '--limit', '100', '--json', 'number,title,state,url'])
    if not isinstance(issues, list):
        raise FeedbackError('gh returned an unexpected issue list')
    lines = []
    for issue in sorted(issues, key=lambda item: item.get('number', 0)):
        if not isinstance(issue, dict) or not isinstance(issue.get('number'), int):
            raise FeedbackError('gh returned an unexpected issue record')
        lines.append(f"#{issue['number']} [{issue.get('state') or 'UNKNOWN'}] "
                     f"{issue.get('title') or ''} {issue.get('url') or ''}".rstrip())
    return lines


def build_parser():
    parser = argparse.ArgumentParser(description=__doc__,
                                     formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('feedback', nargs='?', default='-',
                        help="feedback JSON file, or '-' for stdin (default)")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--dry-run', action='store_true',
                      help='render the issue title/body/labels only (default)')
    mode.add_argument('--file', action='store_true',
                      help='file the issue; requires --approve')
    mode.add_argument('--list', action='store_true',
                      help='list previously filed skill-feedback issues')
    mode.add_argument('--update', metavar='ISSUE', type=int,
                      help='preview or append the feedback as a comment on an existing issue '
                           '(posts only with --approve; never creates an issue)')
    parser.add_argument('--approve', action='store_true',
                        help='explicit approval of the exact rendered issue or comment '
                             '(required with --file; enables posting with --update)')
    parser.add_argument('--force', action='store_true',
                        help='file even when an open duplicate exists')
    return parser


def main(argv=None):
    parser = build_parser()
    args = parser.parse_args(argv)
    if args.file and not args.approve:
        parser.error('--file requires --approve')
    if args.approve and not (args.file or args.update is not None):
        parser.error('--approve is only valid with --file or --update')
    if args.force and not args.file:
        parser.error('--force is only valid with --file')
    if args.list and args.feedback != '-':
        parser.error('--list does not take a feedback file')
    if args.update is not None and args.update < 1:
        parser.error('--update requires a positive issue number')
    try:
        if args.list:
            for line in list_filed():
                print(line)
            return 0
        feedback = validate_feedback(load_feedback(args.feedback))
        if args.update is not None:
            issue = get_issue(args.update)
            state = str(issue.get('state') or 'UNKNOWN').upper()
            if state != 'OPEN':
                raise FeedbackError(
                    f'issue #{args.update} is {state.lower()}; refusing to comment on a non-open issue')
            comment = render_comment(feedback)
            recorded = recorded_feedback(issue, comment['digest'])
            if not args.approve:
                print(f"Update: #{issue['number']} {issue.get('title') or ''} ({state})".rstrip())
                print(f"URL: {issue.get('url') or 'unknown'}")
                print()
                print(comment['body'])
                if recorded:
                    print(f'Note: this feedback is already recorded in {recorded}; '
                          'posting it again would be refused.')
                return 0
            if recorded:
                raise FeedbackError(
                    f'this feedback is already recorded in {recorded} on #{args.update}; '
                    'not posting it again')
            print(comment_issue(args.update, comment['body']))
            return 0
        issue = render_issue(feedback)
        if not args.file:
            print(f"Title: {issue['title']}")
            print(f"Labels: {', '.join(issue['labels'])}")
            print()
            print(issue['body'])
            return 0
        if not args.force:
            duplicate = find_duplicate(issue['title'], issue['digest'])
            if duplicate:
                raise FeedbackError(
                    f"duplicate of #{duplicate['number']} ({duplicate['url'] or 'no url'}); "
                    f"use --update {duplicate['number']} to append evidence or --force to file anyway")
        print(file_issue(issue))
        return 0
    except FeedbackError as error:
        print(f'skill_feedback: {error}', file=sys.stderr)
        return 1


if __name__ == '__main__':
    sys.exit(main())
