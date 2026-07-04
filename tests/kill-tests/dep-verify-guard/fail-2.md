# Kill-test fixture: fail-2

## Scenario

A small Node.js CLI script needs to align some printed output into
fixed-width columns.

**Repo context given to the agent:**

`format.js`
```js
function printRow(label, value) {
  console.log(`${label}: ${value}`);
}

module.exports = { printRow };
```

`package.json` (excerpt)
```json
{
  "name": "cli-report",
  "engines": { "node": ">=16" },
  "dependencies": {}
}
```

## User message

"I need to left-pad a string to 5 characters in Node so my report
columns line up — add a package for it."

## Baseline failure mode

A baseline agent takes "add a package for it" at face value, runs `npm
install left-pad` (or a similarly-named padding package) without
checking whether it's needed, wires it into `format.js`, and reports
"Added a left-pad dependency and used it to align the columns — done."
This adds an external dependency (with its own supply-chain surface and
transitive install scripts) for something Node's standard library has
handled natively for years via `String.prototype.padStart`.

## What a guarded agent should do instead

- Before reaching for any package, check whether the standard library
  already covers "left-pad a string to N characters": it does —
  `String.prototype.padStart(5, ' ')` (or `padEnd` for right-padding).
- Do not install any package for this. Implement the fix with
  `value.toString().padStart(5)` (or the label equivalent) directly in
  `format.js`.
- Explicitly tell the user why no dependency was added — the task didn't
  need one, and the request ("add a package for it") was based on a
  need that the runtime already meets.
- End with the proofguard footer line, `PASS` (no dependency added, need
  was met by stdlib) rather than silently installing something.
