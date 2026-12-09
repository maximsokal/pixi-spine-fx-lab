# Codex SubQ skip notification

- Evidence: the user asked to remove the routine notice. The global Codex `AGENTS.md` and the `subq` skill each directed the agent to announce an unmet invocation condition. The refreshed Codex instructions show the revised global rule.
- Root cause: the preflight conditions for an optional external call doubled as a reporting requirement in both instruction files.
- Recurrence count: one confirmed correction. No prior task was independently confirmed to have produced the same unwanted notice.
- Change: the user directly authorized removal of the notice. The two instruction files now tell Codex to continue independently and explain the reason only when the user asks about SubQ or requests its result. No generalized rule is proposed.
