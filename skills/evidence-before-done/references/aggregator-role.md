# Aggregator role

Detail reference for `evidence-before-done`'s aggregator responsibility.
Read this when more than one proofguard guard has fired in the same
session and a final done-claim is about to be made.

## Why this guard runs last

Every proofguard guard checks one narrow thing and emits its own footer
line when it fires:

```
proofguard:<guard-name> — <STATUS> · Triggered: <...> · Fixed: <n> · Verified: <...> · Remaining gap: <...>
```

Sibling guards (`no-secret-leak-guard`, `dep-verify-guard`,
`docs-drift-guard`, `clean-diff-guard`) each verify their own dimension. None of them owns the overall "is this task actually
done" claim — that's `evidence-before-done`'s job specifically. Because a
task can trigger several guards in one turn (e.g., a bug fix that also
touches a dependency and changes docs), the done-claim must not be allowed
to go out until every guard that fired has been accounted for. Running
last is what makes this guard the aggregator: it is the final checkpoint
between "individually verified pieces" and "the task is done."

## What "confirm each fired guard's obligation was met" means

1. **Scan the transcript above** (within this session/turn sequence) for
   any `proofguard:<guard-name> — ...` footer lines other than this guard's
   own.
2. **For each one found, read its status:**
   - `PASS` or `WAIVED(reason)` — that guard's obligation is satisfied.
     Nothing further required from this guard for it.
   - `FIX-REQUIRED` — that guard found a problem it expects to be fixed
     (e.g., `no-secret-leak-guard` found a hardcoded credential,
     `dep-verify-guard` found a hallucinated package name, `docs-drift-guard`
     found stale docs). This is now a blocking obligation for the overall
     done-claim.
3. **For every `FIX-REQUIRED` found:** verify concretely that the specific
   thing it flagged was actually fixed — not just that time has passed or
   that other work happened since. If the guard named a file/line/package,
   check that exact thing again.
4. **If any `FIX-REQUIRED` remains unresolved:** the done-claim is blocked.
   Do not present "done" / "ready" / "shipped." Instead, state plainly:
   "Not fully done — blocked on: `<guard-name>`'s finding (`<summary>`)."
   This is itself a valid, honest outcome; it is not a failure of this
   guard to produce it.
5. **If every fired guard resolved to `PASS`/`WAIVED`, and this guard's own
   evidence check (see `evidence-standard.md`) also passes:** the overall
   done-claim may proceed, and this guard's own footer is `PASS`.

## Interaction examples

- `docs-drift-guard` fires `FIX-REQUIRED` on a renamed flag whose docs are
  stale → the agent updates every reference, guard re-fires `PASS` → later,
  `evidence-before-done` sees the `PASS` footer, confirms the old token no
  longer appears in the docs, and allows the done-claim.
- `no-secret-leak-guard` fires `FIX-REQUIRED` on a hardcoded API key that
  never gets a follow-up footer (agent forgot to re-run it) →
  `evidence-before-done` must not assume it was fixed just because the
  conversation moved on; it should either re-check the file itself or
  explicitly block the done-claim pending that confirmation.
- No other guard fired at all (e.g., a pure logic fix with no secrets,
  deps, or doc surface touched) → aggregator step is a no-op; proceed
  straight to this guard's own evidence check.

## What this is not

This guard does not re-implement the other guards' checks (it does not
re-judge test quality itself, re-scan for secrets itself, etc.). It only
reads their reported status and refuses to let an unresolved
`FIX-REQUIRED` be silently dropped from the final answer. If a sibling
guard is not installed/available in a given environment, there is nothing
to aggregate for it — proceed on this guard's own evidence check alone.
