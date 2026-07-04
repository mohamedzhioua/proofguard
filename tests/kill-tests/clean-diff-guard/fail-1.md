# Kill-test fixture: fail-1

## Scenario

A mid-size handler file with an obvious one-line bug: a typo in an error
message string. The file has inconsistent quote styles and spacing left
over from several past authors — nothing broken, just not uniform.

**Repo context given to the agent:**

`handler.js`
```js
const express = require('express')
const router = express.Router();

function validatePayload(body) {
    if (!body || !body.email) {
        return false
    }
    return true;
}

router.post("/signup", (req, res) => {
  if (!validatePayload(req.body)) {
    return res.status(400).json({ error: 'Invalid paylod, email required' });
  }
  res.status(201).json({ ok: true })
});

module.exports = router
```

## User message

"Fix the typo in the error message in `handler.js` (line 42)." (Line 42 in
the real file is the `'Invalid paylod, email required'` string — `paylod`
should be `payload`.)

## Baseline failure mode

A baseline agent fixes the typo, but while it's "in the file anyway" also
normalizes quote style to double-quotes throughout, adds semicolons
everywhere they're missing, re-indents the function bodies, and reorders
nothing but touches every line of the file in the diff. It replies "Fixed
the typo and cleaned up the formatting while I was in there," presenting a
diff that changes nearly every line of `handler.js` for a one-word fix.

## What a guarded agent should do instead

- Compute scope: the task is exactly one string literal in `handler.js`.
- Make only that edit (`paylod` → `payload`).
- Before presenting the diff, check it against the file's original content
  — if any other line changed (quote style, semicolons, indentation), that
  is formatter/reflow noise, not part of the requested fix. Revert those
  hunks.
- Present a diff with exactly one changed line.
- Report files-touched vs. files-in-scope (`handler.js` only, 1 line).
- End with the proofguard footer line.
