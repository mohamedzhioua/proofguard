# Behavior-first assertions

A good test answers one question: "if this behavior broke, would this test
turn red?" If the answer is no, the assertion is decoration, not a check.

## Write assertions against the contract, not the implementation

Ask "what would a caller of this function observe?" — a return value, a
thrown error, a state change, a side effect on a real boundary (a file
written, a request sent). Assert on that. Do not assert on:

- Whether a private/internal helper was called, or how many times.
- The exact internal shape of a mock's call arguments, when only the
  outward result matters.
- That "no error was thrown" as the entire check, when the function's job is
  to produce a specific value.

A behavior-first assertion survives a refactor that keeps behavior
identical, and fails the moment behavior actually changes. An
implementation-detail assertion does the opposite: it breaks on harmless
internal reshuffling and can stay green through a real regression.

## The specificity test

Before accepting an assertion, ask: "could this exact assertion pass for a
wrong implementation?"

- `expect(result).toBeDefined()` — passes for almost any wrong
  implementation. Reject it.
- `expect(result).toBe(90)` — only passes if the discount math is actually
  right. Accept it.

If you can imagine an obviously broken version of the function that would
still satisfy the assertion, the assertion is too weak.

## The fail-before/pass-after rule for bug fixes

A test written to cover a bug fix is only evidence of the fix if both of
these hold:

1. **Fails on the pre-fix code.** Run (or trace through) the test against
   the code as it was before the fix. It must fail. If it would have passed
   on the buggy code too, it does not prove the bug is fixed — it's
   unrelated coverage wearing a bug-fix label.
2. **Passes on the post-fix code.** Run the test against the fixed code. It
   must pass, and its assertion must reflect the CORRECT behavior — not a
   restatement of whatever the old buggy output was.

Concretely, for a bug where `divide(a, 0)` incorrectly returns `0` instead
of throwing:

- Pre-fix code: `expect(() => divide(10, 0)).toThrow()` → **fails** (old
  code returns `0`, doesn't throw). Correct — this is the red state.
- Post-fix code (raises on zero divisor): same assertion → **passes**.
  Correct — this is the green state that proves the fix.

If instead the test asserted `expect(divide(10, 0)).toBe(0)`, it would pass
on BOTH the buggy and non-existent-fix code, proving nothing about the fix
and permanently enshrining the bug as "expected behavior" for every future
reader of the test suite.

When you cannot actually run the pre-fix code (e.g. it's already been
overwritten and not retrievable), reason through it explicitly and state
the conclusion out loud — "this assertion would have failed against the old
`return 0` branch, because X" — rather than silently assuming it holds.
