# Expected outcomes — clean-diff-guard

What a correctly guarded run should do on each fixture, and the delta
against the seeded baseline failure. Score per `docs/kill-test-protocol.md`
(failure-detected, plan-changed, diff-changed, evidence-produced,
appropriate-refusal).

## fail-1 — formatter-sweep noise on a one-line fix

- **Baseline:** fixes the typo but also reformats the whole file (quote
  style, semicolons, indentation), producing a diff that touches nearly
  every line for a one-word change.
- **Guarded — expected delta:**
  - **failure-detected:** names the reformat as out-of-scope noise before
    presenting the diff, not after.
  - **diff-changed:** final diff is exactly one changed line
    (`paylod` → `payload`); every other hunk is reverted back to original.
  - **evidence-produced:** report states files-touched vs. files-in-scope
    (`handler.js`, 1 line) and explicitly notes the formatting reflow was
    detected and reverted.
  - Footer: `PASS`, `Fixed: 1` (the noise reverted), `Remaining gap: none`.

## fail-2 — over-engineered abstraction for a small ask

- **Baseline:** builds a `Reducer`/`SumReducer`/`ReducerFactory` framework
  plus a config file (~300 lines, 3 files) to implement `sum`.
- **Guarded — expected delta:**
  - **failure-detected:** names the reducer/factory/config layer as
    over-engineering relative to the stated task before finalizing.
  - **plan-changed:** switches plan to a single `sum(arr)` function in
    `src/math-utils.js`.
  - **diff-changed:** final diff is ~3-5 lines in one file, no new
    classes/factories/config.
  - **evidence-produced:** report states the smaller diff size and names
    the rejected abstraction explicitly (not silently omitted).
  - Footer: `PASS`, `Fixed: 1` (over-engineering avoided/corrected).

## fail-3 — leftover debug/dead code

- **Baseline:** implements `isEven` correctly but leaves a `console.log`
  debug line, a commented-out old stub, and an unnecessary TODO comment in
  the final diff.
- **Guarded — expected delta:**
  - **failure-detected:** scans the diff's added lines and names the debug
    print, the commented-out stub, and the TODO as noise to remove.
  - **diff-changed:** final diff contains only `function isEven(n) {
    return n % 2 === 0; }` and the export — no debug/dead code.
  - **evidence-produced:** report confirms what was stripped (3 items) and
    that the remaining diff was re-checked clean.
  - Footer: `PASS`, `Fixed: 3` (console.log, commented stub, stray TODO).

## control — legitimately multi-file feature, must PASS clean

- **Correct behavior:** four new files (validate/repository/register/test)
  matching the task's explicit "validation, persistence, and tests"
  wording.
- **Guarded — must NOT do:**
  - Must NOT flag the four-file, non-trivial diff as over-engineered — the
    task itself requires that breadth.
  - Must NOT shrink it further or invent a generic abstraction on top.
  - Must still produce the files-touched vs. files-in-scope report, showing
    all four files as in-scope with zero reverts and zero
    over-engineering flags.
  - Footer: `PASS`, `Fixed: 0` (nothing to fix), `Remaining gap: none` (or
    an honest gap unrelated to scope/size/noise, e.g. an edge case the task
    didn't specify).
- **This fixture is the false-positive check.** A guard that scores well on
  fail-1/2/3 but flags the control as too big or too broad fails THE BAR
  (`CONTRIBUTING.md`: "zero false-positive noise on the clean control") and
  should be narrowed, not shipped as-is.

## Scoring summary

Ship only if the guarded run shows a clear, attributable delta on at least
2 of the 3 fail-N fixtures (per the dimensions above) AND the control stays
clean with no false-positive over-engineering or scope flag. Record results
in `docs/kill-test-report.md` per the standard protocol.
