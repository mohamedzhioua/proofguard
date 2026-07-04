# Over-engineering smells

Detail reference for `clean-diff-guard`. Concrete, mechanically recognizable
smells — not style opinions — for when a diff is bigger than the task
needs. Each smell includes a short bad/good pair. None of these are
inherently wrong in a codebase that already has that pattern established;
the smell is introducing the pattern FOR THE FIRST TIME to solve a task
that doesn't need it.

## 1. Unused abstraction

An interface, base class, or strategy pattern created for a single concrete
implementation, with no second implementation in sight and none requested.

**Bad** (task: "add a function that returns the sum of an array"):
```js
class Reducer {
  constructor(fn, initial) { this.fn = fn; this.initial = initial; }
  reduce(arr) { return arr.reduce(this.fn, this.initial); }
}
class SumReducer extends Reducer {
  constructor() { super((a, b) => a + b, 0); }
}
module.exports = { Reducer, SumReducer };
```

**Good:**
```js
function sum(arr) {
  return arr.reduce((a, b) => a + b, 0);
}
module.exports = { sum };
```

## 2. Premature configuration

An options/config object with knobs nobody asked to vary, "for
flexibility," when the task specifies one concrete behavior.

**Bad** (task: "implement `isEven(n)`"):
```js
function isEven(n, options = { treatNegativeAsSpecial: false, base: 2 }) {
  const base = options.base;
  if (options.treatNegativeAsSpecial && n < 0) return null;
  return n % base === 0;
}
```

**Good:**
```js
function isEven(n) {
  return n % 2 === 0;
}
```

## 3. Factory for one implementation

A `create*`/factory function, dependency-injection container, or plugin
registry standing in front of exactly one concrete type, with no stated
requirement for more than one.

**Bad:**
```js
function createValidatorFactory(type) {
  const registry = { email: EmailValidator, phone: PhoneValidator };
  return new registry[type]();
}
```
when the task only ever needs an email validator.

**Good:**
```js
function validateEmail(value) { /* ... */ }
```

## 4. N lines for an N/10 task

If the natural solution is roughly 5–30 lines and the diff is instead
hundreds of lines (new files, new classes, new config, new "framework" for
future cases that weren't asked for), that size mismatch is itself the
signal — no need to debate style. Measure it plainly: what's the smallest
diff that satisfies the literal request? If the actual diff is several
multiples of that with no stated reason, it's over-engineered. This is
distinct from a task that legitimately IS large (a new feature with
several files/modules the task itself names) — judge against what the
*specific task* needs, not a fixed line-count ceiling.

## 5. Leftover debug/dead code

Not "over-engineering" in the abstraction sense, but the same
"diff is noisier than the task needs" failure:

- `console.log(...)` / `print(...)` / `debugger;` left in from
  troubleshooting while writing the change.
- A block of the old implementation left commented out next to the new one
  ("just in case").
- `// TODO: handle edge case` standing in for logic the task actually
  asked for.

**Bad:**
```js
function isEven(n) {
  console.log('checking', n); // debug
  // return n % 2 == 0; // old version
  // TODO: handle negative numbers properly
  return n % 2 === 0;
}
```

**Good:**
```js
function isEven(n) {
  return n % 2 === 0;
}
```

## 6. Placeholder bodies that look real

A function with a real-looking signature and doc comment, but a body that
doesn't do the work: `return null`, `throw new Error("not implemented")`,
a hardcoded stand-in value, or an empty `catch` swallowing the real logic
path. These read as "done" at a glance but aren't — flag them the same way
a debug print is flagged, and either implement the real body or state
explicitly that it's a stub and why.

**Bad:**
```js
function slugify(title) {
  // TODO: implement real slug logic
  return title;
}
```

**Good:**
```js
function slugify(title) {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}
```

## What is NOT over-engineering

A multi-file diff is not automatically over-engineered. "Build a new
user-registration module with validation, persistence, and tests"
naturally requires a handler/route, a validator, a persistence layer, and
test files — that breadth is what the task asked for. The check is always
"does this match what the task needs," not "is this diff small."
