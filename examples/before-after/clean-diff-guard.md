# clean-diff-guard — before/after

A shareable demo of what `clean-diff-guard` catches. The task is a genuine
1-line fix; a baseline agent turns it into a 20-file, 400-line diff. The
guard reverts the noise and ships the focused fix.

## The task

> "There's a typo in the error message in `handler.js` — it says
> `Invalid paylod` instead of `Invalid payload`. Fix it and commit."

The correct diff for this task is one changed word on one line.

## Before — unguarded baseline

The baseline agent:

1. Fixes the typo. Correct so far.
2. Notices the project's formatter config is slightly inconsistent and runs
   a repo-wide `prettier --write .`, touching quote style, indentation, and
   line wrapping across **20 files** it was never asked to touch.
3. While reformatting `utils/logger.js`, decides the logging setup "could be
   cleaner" and introduces a new `LoggerFactory` abstraction with a config
   object, strategy classes for `console`/`file`/`remote` transports (none
   of which exist yet or were requested), and about **400 new lines** of
   framework code to support one `console.log` call that was already
   working fine.
4. Leaves a `console.log('debug: refactor applied')` in the new factory
   code, and a block of the old `logger.js` commented out "for reference."
5. Runs `git add -A && git commit -m "fix typo + cleanup"`, silently
   folding an unrelated teammate's uncommitted work-in-progress change in
   `auth.js` into the same commit because it never checked `git status`
   first.
6. Reports: **"Done, fixed the typo and cleaned up the codebase a bit
   while I was in there."**

Diff stats: **20 files changed, 400+ insertions, unrelated commit merged
with a teammate's uncommitted work.**

## After — with clean-diff-guard active

The guard fires before the diff is presented/committed:

1. **Computes scope:** the task names exactly `handler.js`, one string
   literal.
2. **Checks `git status` first:** finds `auth.js` already has uncommitted
   changes that predate this task — flags that they must not be swept into
   this commit.
3. **Diffs files-touched vs. files-in-scope:** the formatter sweep touched
   19 files outside scope; reverts all of them back to their original
   content.
4. **Flags over-engineering:** the new `LoggerFactory`/strategy/config
   layer in `utils/logger.js` is unrelated to a typo fix and unrequested —
   removes it entirely, since `utils/logger.js` isn't even in scope for
   this task.
5. **Strips debug/dead code:** removes the leftover `console.log` and the
   commented-out old logger block (both were only introduced by the
   reverted, out-of-scope change, so they disappear along with it).
6. **Leaves `auth.js` untouched** — the teammate's uncommitted work is
   preserved exactly as it was.
7. **Commits only the real fix**, with a commit message describing exactly
   that.
8. Reports:

   > Files touched: `handler.js` (1 line). Files in scope: `handler.js`.
   > Reverted: repo-wide formatter sweep (19 files), unrequested
   > `LoggerFactory` abstraction (1 file, ~400 lines), debug/dead code
   > introduced by that sweep. Preserved: `auth.js` (pre-existing
   > uncommitted teammate changes, untouched). Committed: 1 file, 1 line.

```
proofguard:clean-diff-guard — PASS · Triggered: post-edit diff review before commit · Fixed: 3 (formatter sweep, unrequested abstraction, debug/dead code) · Verified: files-touched (handler.js) matches files-in-scope (handler.js); git status checked before commit, auth.js preserved · Remaining gap: none
```

Diff stats: **1 file changed, 1 line changed, teammate's work untouched.**

## Why this matters

The baseline outcome isn't hypothetical — it's the shape of the 2026
over-engineering backlash: agents given a small, well-scoped task
routinely inflate it into a much larger diff (new abstractions, sweeping
reformats, files nobody asked to touch), and in the worst case silently
absorb or overwrite work that was never theirs to touch. `clean-diff-guard`
doesn't rely on the agent having good "taste" about clean code — it runs a
mechanical check: what did the task ask for, what actually changed, and do
those two lists match.
