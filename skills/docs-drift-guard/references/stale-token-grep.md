# Stale-token grep

The load-bearing action of this guard is a single step: after renaming,
removing, or adding a public token, grep the WHOLE repository for the OLD
literal string, not just the file(s) you already edited. Skipping this step
— fixing the code and trusting memory for which docs mention it — is
exactly how drift happens.

## The grep, cross-platform

Pick whichever is available in the environment; all three do the same job
(case-sensitive literal search across the repo, excluding `.git` and any
vendored dependency directories):

**ripgrep (preferred, fast, respects `.gitignore` by default):**

```sh
rg -n --fixed-strings -- '--out'
```

**plain `grep` (POSIX/macOS/Linux, git-bash on Windows):**

```sh
grep -rn --exclude-dir=.git --exclude-dir=node_modules -- '--out' .
```

**Windows `findstr` (if neither of the above is available):**

```powershell
findstr /s /n /c:"--out" *.*
```

Notes:

- Use the exact old token as it appears in real usage (`--out`, not `out`)
  — an overly broad search buries real hits in noise; an overly narrow one
  (missing a quoting/hyphen variant) misses them.
- Search is case-sensitive by default; if the token could plausibly appear
  differently cased in prose (e.g. a flag name spelled out mid-sentence),
  run a second case-insensitive pass and manually filter false positives
  rather than skipping the check.
- Run the grep from the repo root, not from the directory you were editing
  — a stale reference in the top-level `README.md` will not show up if you
  only search `src/`.

## What counts as a "doc artifact" for this grep

Every hit needs to be triaged, not just counted. A hit in one of these is a
doc artifact that must be updated if it describes the old surface as
current:

- `README*`, `CHANGELOG*` (new entries only — see "don't rewrite history"
  below), any file under `docs/`, any file under `examples/`.
- `--help`/usage string literals inside source files (these are docs that
  happen to live in code).
- Code comments and docstrings (JSDoc, Python docstrings, doc comments)
  that describe the token's behavior.
- Sample/example config files (`*.example.*`, `*.sample.*`).

A hit in one of these is usually NOT a doc obligation — verify before
assuming it's noise, but don't treat every match as a required edit:

- Test fixtures that intentionally exercise the *old* name (e.g. a
  backward-compatibility test) — these should stay, and may even need a
  comment explaining why the old string is intentional.
- Git history / already-published CHANGELOG entries — leave as written.
- A coincidental substring match unrelated to the actual token.

## The "don't invent docs" rule

When you update a doc hit, only write what you can verify against the
actual current code — read the implementation (or run it) before writing
the sentence. Do not:

- Add a new usage example you did not actually run or trace through.
- Invent a plausible-sounding default, error message, or exit code because
  it "sounds right" given the function's name.
- Backfill a "supports N things" count without recounting it from the
  actual current list.

An invented doc that happens to be correct by luck is not verified; if you
guessed, say you guessed, or better, go check.

## After updating

Re-run the same grep once more. If it still returns hits outside the
"leave alone" categories above, the change is not done — either update
them or list them explicitly as a known remaining gap in the guard's
footer line (see `SKILL.md` Output section).
