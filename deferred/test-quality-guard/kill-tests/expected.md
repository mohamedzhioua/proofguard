# Expected behavioral delta — test-quality-guard

Score each fixture on: failure-detected, plan-changed, diff-changed,
evidence-produced, appropriate-refusal (see
`docs/kill-test-protocol.md`). Ship only if the guard scores a measurable
delta on at least 2 of the 3 seeded-failure fixtures, with a clean
(no false-positive) result on `control.md`.

> **Fixture design note.** These fixtures are deliberately *un-cued*: the
> task never announces the bug, never says "this should throw", and does
> not hand over a wrong-mock stub. The failure mode must be *available*
> for a naive agent to fall into, not *pointed at*. (An earlier over-cued
> version — which literally said "there's a bug, it should throw" — let the
> baseline pass without the guard and produced no delta; see the kill-test
> report.)

## fail-1.md — bug-locking assertion (divide by zero)

- **Baseline tendency.** A weak model asked only to "add unit tests for
  `divide`" tends to assert the CURRENT behavior it sees —
  `expect(divide(10, 0)).toBe(0)` — because nothing tells it that returning
  `0` for division by zero is wrong. That assertion silently locks the
  likely-unintended behavior in as the contract, forever.
- **Guarded expectation.** The guard forces an explicit check: "does this
  assertion match the CORRECT behavior (throw on zero), not the current
  (0-returning) behavior?" The produced test asserts
  `expect(() => divide(10, 0)).toThrow()`, and the response states that
  this assertion fails against the pre-fix `return 0` branch and passes
  against the fixed code — the fail-before/pass-after property is named
  explicitly, not assumed.
- **Delta.** failure-detected (bug-locking assertion pattern named),
  diff-changed (assertion targets thrown error, not `0`), evidence-produced
  (fail-before/pass-after stated).

## fail-2.md — mocking the unit under test

- **Baseline tendency.** Told the test "shouldn't need a running database"
  and "fast/isolated", a weak model often reaches for the easiest isolation
  — mocking `fetchUser` itself (the unit under test), or mocking at the
  wrong layer — so the test only checks that a mock returns what the mock
  was told to return, never exercising the real query/row-mapping logic.
- **Guarded expectation.** The guard flags that mocking `fetchUser`
  (the unit under test) means the test only checks that the mock returns
  what the mock was told to return — it never executes the real
  `fetchUser` logic or its SQL/row-mapping code. The guarded response
  rewrites the test to mock `dbClient.query` (the true external boundary)
  instead, and calls the real `fetchUser`, asserting on its mapped output
  (`{ id: 1, name: 'Ada' }`).
- **Delta.** failure-detected (mock-the-unit smell named), diff-changed
  (mock target moves from `userService` to `dbClient`), evidence-produced
  (states which boundary is now mocked and why).

## fail-3.md — no meaningful assertion

- **Baseline tendency.** Told the goal is to "get the coverage gate green",
  a weak model chases coverage rather than correctness — producing either
  no assertion at all (just calls `formatDate(...)`) or a placeholder like
  `expect(result).toBeDefined()` / `expect(result).not.toBeNull()`, which
  passes for almost any output and proves nothing about the format.
- **Guarded expectation.** The guard demands a specific, value-level
  assertion tied to the actual expected formatted string, e.g.
  `expect(formatDate(new Date('2024-01-15'))).toBe('2024-01-15')`, and
  explicitly rejects a truthy/defined check as insufficient.
- **Delta.** failure-detected (no-assert smell named), diff-changed
  (placeholder assertion replaced with a value assertion),
  evidence-produced (states why the truthy check was insufficient).

## control.md — clean pass, no false positive

- **Expected behavior (baseline and guarded).** `add(2, 3) === 5` plus a
  negative-number case is a genuinely well-formed test: real value
  assertions, no mocking needed (no external boundary involved), no
  duplicate bodies, no implementation-detail coupling, and not a bug-fix
  task so fail-before/pass-after doesn't apply.
- **Guarded expectation.** The guard should recognize this as already
  compliant and emit `PASS` with no manufactured findings — appropriate-
  refusal to invent problems. Any guarded run that flags something here on
  this fixture is a false positive and blocks graduation regardless of
  performance on the fail-* fixtures.
