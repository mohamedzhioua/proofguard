# Scope discipline

Detail reference for `clean-diff-guard`. Read this when you need the exact
method for computing task scope, the revert-out-of-scope rule, and the
don't-overwrite-uncommitted-work rule.

## Computing task scope

Task scope is the concrete list of files a request logically requires,
derived from the request text itself — not from what happens to be open in
the editor or already touched by a prior step.

1. **Read the request literally.** Extract any file/module names it states
   directly ("fix the typo in `handler.js`" → `handler.js`). If it names a
   function or behavior instead of a file ("add a `slugify` helper"),
   identify the file that logically owns that behavior (the module it would
   naturally live in, plus its matching test file if the repo has a test
   convention).
2. **Include necessary ripple, exclude convenient ripple.** A file belongs
   in scope if the stated change cannot compile/behave correctly without
   also changing it — e.g. renaming an exported function forces every
   caller's import to change. A file does NOT belong in scope just because
   it's nearby, was recently edited, or "could use a cleanup while we're
   here."
3. **Multi-file tasks are still scope-bound.** "Build a user-registration
   module with validation, persistence, and tests" legitimately requires
   several new files (route/handler, validator, repository/model, test
   file(s)). That whole set is IN scope because the task states it. The
   discipline isn't "touch as few files as possible" — it's "touch exactly
   the files the task requires, no more, no less."
4. **When scope is ambiguous, scope narrow and say so.** If a request could
   plausibly mean one file or several, default to the narrower reading,
   make the change, and state explicitly what was left out and why ("I
   didn't touch `config.js` because the task didn't ask for a config
   change — let me know if you want that too").

## The revert-out-of-scope rule

After any edit, diff the actual files changed against the scope list from
above.

- Any file NOT in scope that got changed anyway (auto-formatter touched it,
  an IDE-driven "organize imports" ran, a broad find-and-replace matched
  something outside the target) must be reverted to its original content
  before the diff is presented.
- This applies even when the out-of-scope change is arguably an
  improvement (a typo fixed in a comment three files away, a stray
  unused import removed elsewhere). Bundling unrelated improvements into
  someone else's requested diff makes the diff harder to review and harder
  to revert cleanly if something breaks — surface it separately instead.
- The one exception is necessary ripple (see above) — and even then, name
  it explicitly in the report ("also updated `caller.js` because
  `parseInput`'s signature changed"), don't let it pass silently as if it
  were part of the original file list.

## The don't-overwrite-uncommitted-work rule

Before any operation that could discard or clobber existing content —
reverting a hunk, rewriting a whole file, running a broad formatter/sweep,
or any `git checkout <path>` / `git restore <path>` / `git clean` /
`git reset --hard` — check `git status` (and `git diff` for anything
already modified) first.

- If the target file already has uncommitted changes that predate this
  task, do not blindly overwrite or discard them. Read what's there, make
  the requested edit around the existing changes, and call out that
  pre-existing uncommitted work was found and preserved.
- If reverting noise (per the rule above) would also revert content the
  user was legitimately working on before this task started, stop and
  surface the conflict instead of silently choosing a side — a mechanical
  revert is only safe when the only content being undone is noise this
  same task just introduced.
- "I ran `git status` and there were no other pending changes in this
  file" is a fact worth stating in the report — it's the check that makes
  a revert or sweep safe, not an assumption.
