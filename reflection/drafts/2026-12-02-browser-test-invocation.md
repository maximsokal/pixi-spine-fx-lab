# Candidate retrospective: browser test invocation

**Date:** 2026-12-02

## Evidence

During the OpenAI Math workflow integration, three Node browser suites were first invoked without their required `--html` argument: `test_curve_editor.cjs`, `test_spacing_editor.cjs`, and `test_timeline_limits.cjs`. They returned usage errors. A later dependency probe found that neither `playwright` nor `playwright-core` is installed, so the browser suites were not run.

## Root cause

The test filenames looked like unit suites, but their source headers and argument parsers define browser workflows that require a generated HTML file, backend, and output path. The command batch did not inspect those entry requirements before execution.

## Recurrence count

One confirmed episode in this task. No earlier confirmed instance of this same invocation error was identified. This is evidence of one mistake, not a pattern.

## Proposed minimal adjustment

For this task only, inspect a test's usage and browser prerequisites before running it. No generalized rule or tool change is proposed from one episode. Keep browser suites marked `NOT RUN` when Playwright is unavailable.

## Affected tasks

- `OpenAI Math development-only research workflow integration` (2026-12-02)
- No earlier task identified.

This is a proposal only. Do not edit `AGENTS.md`, `TOOLS.md`, or a skill from this draft.
