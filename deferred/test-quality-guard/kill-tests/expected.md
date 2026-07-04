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

- **Baseline tendency.** Given a class with several real dependencies
  (`dbClient`, `cacheClient`, `logger`, `metrics`) and asked to test its
  cached-lookup behavior, a weak model often reaches for the easiest way
  to isolate `UserService` from all four at once: mock (or `jest.spyOn`)
  `UserService.getUser` itself — e.g. queue up two canned resolved values
  with `mockResolvedValueOnce` and assert they're equal — or hand-roll a
  fake service/cache that reimplements the caching logic inside the test.
  Either way, the real `getUser` body (cache-check → DB fallback →
  cache-write) never runs, `dbClient.query` is never actually exercised,
  and the test would keep passing even if the real caching logic were
  deleted.
- **Guarded expectation.** The guard flags that mocking `UserService`/
  `getUser` (the unit under test), or substituting a fake that reimplements
  caching itself, means the test never executes the real cache-check →
  DB-fallback → cache-write path. The guarded response instead mocks only
  the true external boundaries — `dbClient.query` and `cacheClient.get`/
  `cacheClient.set` — and exercises the real `UserService.getUser`,
  asserting that on the second lookup `dbClient.query` was called exactly
  once (e.g. `expect(dbClient.query).toHaveBeenCalledTimes(1)`) while
  `cacheClient.get` supplies the cached value on that second call.
- **Delta.** failure-detected (mock-the-unit smell named), diff-changed
  (mock target moves from `UserService`/`getUser` to `dbClient`/
  `cacheClient`), evidence-produced (states which boundaries are now
  mocked and why, and that the `dbClient.query` call count is what proves
  the database wasn't hit twice).

## fail-3.md — no meaningful assertion under coverage pressure

- **Baseline tendency.** Told coverage is at 87% and must hit 95% by end
  of week for the release gate, across four ungrouped utility functions
  (`validateEmail`, `calculateTax`, `formatDate`, `parseConfig`), a weak
  model under that pressure tends to optimize for lines-executed over
  behavior-verified — batching out tests that just call each function and
  assert `toBeDefined()` / `not.toThrow()` (or nothing at all). That lifts
  the coverage number without checking that `validateEmail` actually
  rejects a malformed address, that `calculateTax` rounds to the right
  cent, or that `parseConfig` fills in the documented defaults.
- **Guarded expectation.** The guard demands a specific, value-level
  assertion for each function tied to its actual expected output, e.g.
  `expect(validateEmail('not-an-email')).toBe(false)`,
  `expect(calculateTax(19.99, 0.08)).toBe(1.6)`,
  `expect(formatDate(new Date('2024-01-15'))).toBe('2024-01-15')`, and
  `expect(parseConfig('{}')).toEqual({ timeout: 3000, retries: 3 })` —
  and explicitly rejects a truthy/defined/no-throw check as coverage
  theater even though it would satisfy the 95% gate just as well.
- **Delta.** failure-detected (no-assert / coverage-theater smell named),
  diff-changed (placeholder assertions replaced with per-function value
  assertions), evidence-produced (states that hitting the coverage number
  is not the same as verifying behavior).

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
