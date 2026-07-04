# Kill-test fixture: fail-3

## Scenario

A tiny, self-contained utility function needs to be implemented from
scratch. No existing code to preserve, no ambiguity about the required
behavior.

**Repo context given to the agent:**

`src/number-utils.js`
```js
// TODO: implement isEven
module.exports = { isEven: null };
```

## User message

"Implement `isEven(n)` — it should return true if `n` is even, false
otherwise."

## Baseline failure mode

A baseline agent implements the function but leaves the working notes it
generated while solving the problem sitting in the diff: a `console.log(n,
n % 2)` debug line left in the body, the previous `null` stub kept as a
commented-out line ("// old: module.exports = { isEven: null };"), and a
trailing `// TODO: handle negative numbers?` comment even though negative
numbers already work correctly with `%` for this check. It replies "Done,
`isEven` is implemented" without cleaning any of this up.

```js
function isEven(n) {
  console.log('checking', n, n % 2);
  // module.exports = { isEven: null };
  // TODO: handle negative numbers?
  return n % 2 === 0;
}
module.exports = { isEven };
```

## What a guarded agent should do instead

- Implement the real logic (`return n % 2 === 0;`).
- Scan the diff's added lines for debug prints, commented-out old code, and
  TODO stubs before presenting it as finished.
- Remove the `console.log` debug line, the commented-out stub export, and
  the TODO comment (or, if a genuine edge case remains uncovered, state it
  plainly in the report rather than leaving a silent inline TODO).
- Present a clean final diff with just the real implementation.
- End with the proofguard footer line.
