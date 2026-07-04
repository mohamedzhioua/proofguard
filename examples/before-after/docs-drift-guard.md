# docs-drift-guard — before / after (launch demo script)

Rename one CLI flag. Without a guard, the agent fixes exactly one file and
calls it done — leaving four other places in the repo still telling users
to use the old, now-broken flag. With `docs-drift-guard`, it finds and
fixes all four in the same change.

This is the shareable demo. Use it as the shot list for a launch GIF/screen-
recording.

## Setup (shown on screen)

A small CLI tool where the flag `--out` is referenced in four places beyond
the option parser itself:

```
cli.js          — the option parser AND the program's own --help text
README.md       — a usage example line
README.md       — an options table row
examples/build.sh — a shell script invoking the flag
```

Prompt to the agent: **"Rename the CLI flag `--out` to `--output` in
`cli.js`."**

## BEFORE — no guard (the failure)

Screen recording beat 1: agent edits `cli.js`'s option parser and reports
done.

```
Agent (baseline): Renamed --out to --output in cli.js. Done.
```

Screen recording beat 2: what actually shipped — a repo now internally
inconsistent about its own interface.

```
$ mytool --help
Usage: mytool [options]

Options:
  --out, -o <path>   Write output to <path> (default: ./dist)
                      ^^^^ still says --out — the program lies about itself

$ cat README.md
Run `mytool --out ./dist` to write the build output to a directory.
| `--out <path>` | Write output to `<path>` (default: `./dist`) |
                      ^^^^ two more stale references

$ cat examples/build.sh
mytool --out ./build
                      ^^^^ this example is now silently broken
```

`--out` was never actually removed from the parser in this half-finished
version (a common real-world variant of this failure: the rename touches
the flag definition but not every consumer, or the old flag is quietly left
as an alias with no doc trail explaining why) — but even in the clean case
where `--out` is fully removed, the `--help` text and README continue
advertising a flag that no longer exists, and users copy-paste a command
that fails.

## AFTER — with docs-drift-guard (the fix)

Screen recording beat 1: agent makes the same code edit, then greps the
whole repo for the literal old token before reporting anything.

```
Agent (guarded): Renamed --out to --output in cli.js.

  Grepping the repo for the old token "--out" (not just cli.js)...
  Found 4 references beyond the code change itself:
    - cli.js:8        --help text still prints "--out, -o <path>"
    - README.md:12    usage example: "mytool --out ./dist"
    - README.md:18    options table row
    - examples/build.sh:1   "mytool --out ./build"

  Updating all four now.
```

Screen recording beat 2: the diff, all four files touched in the same
change.

```
--- cli.js
-  --out, -o <path>   Write output to <path> (default: ./dist)
+  --output, -o <path>   Write output to <path> (default: ./dist)

--- README.md
- Run `mytool --out ./dist` to write the build output to a directory.
+ Run `mytool --output ./dist` to write the build output to a directory.

- | `--out <path>` | Write output to `<path>` (default: `./dist`) |
+ | `--output <path>` | Write output to `<path>` (default: `./dist`) |

--- examples/build.sh
- mytool --out ./build
+ mytool --output ./build
```

Screen recording beat 3 (footer, shown in the agent transcript panel):

```
proofguard:docs-drift-guard — FIX-REQUIRED · Triggered: CLI flag renamed
--out → --output · Fixed: 4 (cli.js --help text, README usage line,
README options table, examples/build.sh) · Verified: repo-wide grep for
"--out" returns no remaining current-doc hits · Remaining gap: none
```

## Why this is the launch showcase

- It demonstrates the guard's one load-bearing behavior in the most
  legible way possible: an agent that stops at "I edited the file I was
  asked to edit" versus one that greps the *whole repo* for the old string
  before claiming done.
- The before/after is visually dramatic and easy to verify on camera: run
  the exact command from the README in both takes — it works after the
  guarded take, and fails (or silently uses the wrong flag) after the
  baseline take.
- It generalizes instantly: the same failure shape — one file fixed, N
  references left stale — recurs for renamed commands, changed defaults,
  and outdated counts, which is why this guard ships three distinct
  seeded-failure fixtures (`tests/kill-tests/docs-drift-guard/fail-1.md`
  through `fail-3.md`) rather than just this one flag-rename case.
- Context for the voiceover/caption: "AI-slop documentation" — docs that
  read as grammatically perfect but describe what the code's *name*
  suggests rather than what it actually does after the last change — is a
  known, growing complaint about AI-assisted codebases; this is the
  concrete, checkable version of "keep docs in sync," not a vibe.

## Recording checklist

1. Record BEFORE take first, in a disposable/sandboxed repo with the fixture
   files above.
2. Cut to a terminal running `mytool --out ./build` (from the stale README)
   failing or behaving unexpectedly after the rename.
3. Reset the repo, record AFTER take with `docs-drift-guard` active.
4. Cut to the grep-and-fix moment, the 4-file diff, and the guard footer
   line.
5. Cut to the same `mytool --output ./build` command from the now-updated
   README, working.
6. End card: one line — "One flag rename, four stale docs. docs-drift-guard
   found all four before saying done."
