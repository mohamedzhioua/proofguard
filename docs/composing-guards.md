# Composing guards

Guards are independent skills — each ships, is kill-tested, and can be
installed on its own. But most real sessions touch more than one failure
mode (a diff with a new dependency, a new test, and a docs update, say), so
guards share a common footer format that lets their outcomes be scanned
together and aggregated by `evidence-before-done`.

## The shared footer

Every guard ends its check with one line in this exact shape:

```
proofguard:<name> — <PASS|FIX-REQUIRED|WAIVED(reason)> · Triggered: <..> · Fixed: <..> · Verified: <..> · Remaining gap: <..>
```

Fields, left to right:

- `<name>` — the guard's directory name (e.g. `no-secret-leak-guard`).
- `PASS | FIX-REQUIRED | WAIVED(reason)` — the outcome, per
  `docs/guard-noise-policy.md`. `WAIVED` always carries a specific reason in
  parentheses.
- **Triggered** — the concrete condition that made the guard fire (what it
  saw, not a restatement of its description).
- **Fixed** — what changed as a result, or "n/a" if PASS.
- **Verified** — how the fix was confirmed (command run, check re-done), or
  "n/a" if PASS.
- **Remaining gap** — anything the guard couldn't fully close (scope it
  didn't cover, a check it can't perform), or "none".

A guard that can't fill in all five fields honestly should not claim PASS.

## How evidence-before-done aggregates

`evidence-before-done` is the last guard in the chain. Before it lets the
agent declare a task done, it collects every other guard's footer line that
fired during the session and reprints them together, so the final "done"
message carries the full accounting in one place instead of scattering it
across the transcript. If any collected footer reads `FIX-REQUIRED`,
`evidence-before-done` treats the task as not done and surfaces that guard's
remaining gap rather than overriding it.

## Ordering

There's no fixed execution order across the five upstream guards — each
fires on its own trigger, independently. `evidence-before-done` is the only
one guaranteed to run last, because its trigger (declaring the task done) is
definitionally the final step.

## Composing across agents

The footer format is plain text, not tied to Claude Code's skill mechanism,
so it works the same way whether a guard fired via Claude Code
self-invocation, an explicit `$guard-name` call, or the `openai.yaml`
adapter on a Codex-style agent. Aggregation only depends on the footer
appearing in the transcript, not on how the guard was invoked.
