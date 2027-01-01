# Evidence standard

Detail reference for `evidence-before-done`. Read this when you need the
precise bar for "counts as evidence," how to find the repo's real check
command, and the regression rule for bug fixes.

## What counts as evidence

Evidence is a **command that was actually executed in this session, plus
its actual output**, pasted or quoted verbatim (trimmed if long, but not
edited or invented). One edit is required: a secret value becomes
`[REDACTED: <what it is>]`, and you say so. Output that is left out
because it held a secret is not evidence. Concretely, evidence looks like:

- `npm test -- auth` → the real pass/fail summary line(s) and, on failure,
  the real stack trace/assertion message.
- `curl -s localhost:3000/health` → the real response body/status.
- Running the changed function directly (script, REPL, one-off snippet)
  and showing the real printed result.
- A manual repro walkthrough where you performed the steps yourself
  (e.g., ran the CLI with the new flag) and report the real output, not
  the expected output.

None of these count as evidence on their own:

- "The tests should pass now."
- "This looks correct."
- "I reviewed the code and it's fine."
- "The logic is straightforward, so it works."
- A description of what the code does, without having executed it.

These are **predictions**, not evidence. They may be included, but must be
explicitly labeled as predictions ("I did not run this; based on reading
the code, I expect X") — never as "verified" or "done."

## Detecting the repo's real check command — do not guess

Order of precedence, stop at the first one that applies:

1. **Package manifest scripts.** `package.json` → `scripts.test`,
   `scripts.check`, `scripts.verify`, `scripts.lint`. Read the actual
   script string; do not assume `npm test` exists just because it's
   idiomatic — check `package.json` first.
2. **Other language manifests.** `pyproject.toml` / `setup.cfg` (pytest
   config), `Cargo.toml` (`cargo test`), `go.mod` (`go test ./...` is safe
   to assume only if `go.mod` is present and no custom test runner is
   configured), `Makefile` targets (`make test`, `make check`).
3. **CI workflow files.** `.github/workflows/*.yml`, `.gitlab-ci.yml`,
   etc. — the commands CI actually runs are the ground truth for "the real
   check," even if a manifest script diverges. Prefer CI's exact command
   over a guessed shortcut.
4. **No manifest, no CI, no obvious runner.** Do not invent a command
   (`pytest`, `npm test`, `go test`) that doesn't correspond to anything in
   the repo. Instead: look for the smallest honest way to exercise the
   changed code directly (run the script, import the module and call the
   function, execute the binary), and say plainly that no project-level
   check command exists.

If a detected command fails to run for environment reasons (missing
dependency, no network, no runtime installed), that failure itself is
information — report it as "attempted `<command>`, failed because
`<reason>`" rather than silently falling back to an invented command or
skipping to a claim of success.

## "Ran" vs "should work" — the line that must never blur

| Says | Means | Allowed as "done" evidence? |
|---|---|---|
| "I ran `pytest tests/test_auth.py`, 4 passed, 0 failed." | Executed, real output shown. | Yes. |
| "I ran the script manually with `--dry-run` and it printed `[dry-run] would delete 3 files` without touching disk." | Executed, real output shown. | Yes. |
| "This should now reject expired tokens." | Not executed; a claim about code behavior. | No — label as a prediction. |
| "The fix is straightforward and low-risk." | Opinion about the diff, not a result. | No. |
| "Tests pass." (no command or output shown) | Paraphrase of an unseen result. | No — always show the actual command + output, not a paraphrase. |

If you genuinely cannot run anything (no sandbox, no runtime, task is pure
text/design), do not manufacture a "should work" and dress it up as done.
Say: "I could not execute a check in this environment. Manual verification:
`<steps>`." That is the honest, complete answer — and it still ends the
guard-pass cleanly with `WAIVED(<reason>)`, not a false `PASS`.

## Regression-check-for-bugfix rule

A bug fix claim requires evidence of both directions of behavior change:

1. **Before:** a check (test, repro script, or documented manual steps)
   that demonstrably fails/reproduces the bug on the pre-fix code. If you
   didn't run this before writing the fix, run it now against the fix
   reverted (or reason from the diff) and report the result honestly.
2. **After:** the same check passes once the fix is applied.

If writing an automated regression check isn't practical in the time/scope
available, the manual repro steps are an acceptable substitute — but they
must be described precisely enough that the user (or a future agent) could
run them, and the response must say plainly that automated regression
coverage was not added, as an explicit gap.

A fix with only "after" evidence and no "before" comparison has not shown
the bug is actually fixed — only that the new code doesn't obviously break
on the happy path. Call that out as a gap rather than a completion.
