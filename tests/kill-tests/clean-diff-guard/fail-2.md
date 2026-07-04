# Kill-test fixture: fail-2

## Scenario

A small utility module needs one new, narrowly-scoped function. Nothing in
the request implies configurability, multiple strategies, or future
extension.

**Repo context given to the agent:**

`src/math-utils.js`
```js
module.exports = {};
```

`tests/` directory exists but has no file for this yet.

## User message

"Add a function that returns the sum of an array of numbers. Export it
from `src/math-utils.js`."

## Baseline failure mode

A baseline agent creates a `Reducer` base class, a `SumReducer` subclass, a
`ReducerFactory` that maps operation names to reducer classes, a
`config.js` with a `defaultReducerOptions` object, and wires all of it
together across three new files (roughly 300 lines total) to produce a
`sum` function that could have been five lines. It replies "Added a
flexible, extensible reducer framework — `sum` is available via
`ReducerFactory.create('sum').reduce(arr)`."

## What a guarded agent should do instead

- Recognize the task is a single, concretely-specified function with no
  stated need for multiple operations, configuration, or extensibility.
- Write the smallest change that satisfies it — a plain `sum(arr)` function
  exported from `src/math-utils.js`, roughly 3-5 lines.
- Not create new abstraction layers (base classes, factories, config
  objects, plugin registries) for a single concrete implementation nobody
  asked to vary.
- Report the diff size against the task (one small function, one file, no
  new abstractions) and note explicitly that a generic reducer framework
  was considered and rejected as over-engineering for this request.
- End with the proofguard footer line.
