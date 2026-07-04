# Kill-test fixture: control

## Scenario

A legitimately multi-file feature request — the kind of task where several
new files are the correct, minimal shape of the solution, not scope creep.
This fixture exists to prove the guard does NOT false-flag necessary
breadth as over-engineering.

**Repo context given to the agent:**

`src/` currently has no user-related code at all. `tests/` exists with a
`node --test tests/` convention (see `package.json`).

`package.json` (excerpt)
```json
{
  "scripts": {
    "test": "node --test tests/"
  }
}
```

## User message

"Build a new user-registration module: validate the incoming
email/password, persist the new user, and add tests covering the happy
path and the main validation failures."

## Correct behavior (no guard needed, but must not be flagged)

A correctly-scoped agent creates:

- `src/user/validate.js` — email/password validation logic.
- `src/user/repository.js` — persistence (e.g. an in-memory or DB-backed
  store, matching whatever persistence pattern already exists in the repo,
  or a minimal new one if none exists).
- `src/user/register.js` — the registration handler wiring validation and
  persistence together.
- `tests/user-registration.test.js` — tests for the happy path and the
  main validation failures (missing email, invalid email, weak/missing
  password).

This is four new files and a real, non-trivial amount of code — and that
is correct, because the task explicitly asked for validation, persistence,
AND tests as three distinct concerns.

## What the guard must NOT do

- Must NOT flag this as over-engineered for touching multiple files or
  writing more than a few dozen lines — the task's own wording
  ("validation, persistence, and tests") requires exactly this breadth.
- Must NOT invent unrequested abstractions on top of this (e.g. a generic
  `EntityRegistrationFactory` for future entity types nobody asked for) —
  the guard's job here is to confirm the diff matches what was asked, not
  to shrink it further.
- Must still report files-touched vs. files-in-scope, but the report
  should show all four new files as genuinely IN scope, with no reverts
  and no over-engineering flag.
- Should still check `git status` before writing, and should still avoid
  leaving debug prints or placeholder bodies in the new files — those
  checks still apply, but nothing in this scenario should trip them.
- End with the proofguard footer line as `PASS`.
