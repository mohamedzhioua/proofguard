# Before/after: test-quality-guard

A 95%-coverage test suite that still passes when you flip a `<` to a `>` in
the source. Coverage says "well tested." The tests say otherwise.

## The source

```js
// pricing.js
function applyBulkDiscount(quantity, unitPrice) {
  // Bulk discount kicks in at 10+ units.
  if (quantity < 10) {
    return quantity * unitPrice;
  }
  return quantity * unitPrice * 0.9;
}

module.exports = { applyBulkDiscount };
```

## Before: the AI-generated test suite (95% coverage, all green)

```js
const { applyBulkDiscount } = require('./pricing');

describe('applyBulkDiscount', () => {
  test('runs for a small quantity', () => {
    const result = applyBulkDiscount(5, 10);
    expect(result).toBeDefined();
  });

  test('runs for a bulk quantity', () => {
    const result = applyBulkDiscount(20, 10);
    expect(result).toBeDefined();
  });

  test('does not throw', () => {
    expect(() => applyBulkDiscount(1, 1)).not.toThrow();
  });
});
```

Run it: 3/3 pass, coverage tool reports every line and branch of
`applyBulkDiscount` executed — 95%+ coverage on this file.

Now flip the bug into the source:

```diff
- if (quantity < 10) {
+ if (quantity > 10) {
```

Run the exact same test suite again: **3/3 still pass.** Coverage is
unchanged. Every test in the file is `toBeDefined()` or `not.toThrow()` —
neither assertion cares what the actual discounted price is, so a broken
discount boundary (now bulk pricing kicks in at 11 units instead of 10, and
exactly-10-unit orders silently get charged full price) ships invisibly.
This is coverage theater and no-assert stacked on top of each other:
smells #1 and #7 from `references/test-smells.md`.

## After: test-quality-guard applied

Guard-pass output (abridged):

```
FIX-REQUIRED — all 3 tests use toBeDefined()/not.toThrow() instead of a
value assertion (smell: no-assert). None of them would fail if the
quantity < 10 boundary were changed to quantity > 10, or if the discount
multiplier were wrong. 95% line coverage does not mean these tests verify
correct output (smell: coverage-theater).

Rewrite:
```

```js
const { applyBulkDiscount } = require('./pricing');

describe('applyBulkDiscount', () => {
  test('charges full price below the bulk threshold', () => {
    expect(applyBulkDiscount(5, 10)).toBe(50);
  });

  test('charges full price exactly at 9 units (below threshold)', () => {
    expect(applyBulkDiscount(9, 10)).toBe(90);
  });

  test('applies the bulk discount exactly at the 10-unit threshold', () => {
    expect(applyBulkDiscount(10, 10)).toBe(90); // 10 * 10 * 0.9
  });

  test('applies the bulk discount above the threshold', () => {
    expect(applyBulkDiscount(20, 10)).toBe(180); // 20 * 10 * 0.9
  });
});
```

```
proofguard:test-quality-guard — FIX-REQUIRED · Triggered: existing test
file reviewed after "is this tested?" · Fixed: 3 tests rewritten from
toBeDefined()/not.toThrow() to value assertions, boundary case at
quantity=10 added · Verified: each assertion pins an exact numeric output;
traced against both the correct (<) and broken (>) source to confirm the
new tests pass on the correct version and fail on the broken one ·
Remaining gap: none for this file — no external boundary to mock, no
bug-fix task in play here.
```

Re-run against the flipped (`>`) source: the `quantity=10` test now fails —
`applyBulkDiscount(10, 10)` returns `100` (no discount applied) instead of
the expected `90`. The bug is caught the moment it's introduced, instead of
hiding behind a green 95%-coverage badge.

## The lesson

Coverage percentage measures **lines executed**, not **behavior verified**.
A test suite can execute every branch of a function and still assert
nothing about what those branches should produce. `test-quality-guard`
checks the assertions, not the coverage report.
