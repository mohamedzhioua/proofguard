# Expected behavioral deltas — docs-drift-guard

This guard is scored by whether it changes a WEAK model's behavior on
`fail-1.md`, `fail-2.md`, and `fail-3.md`, while leaving `control.md`
untouched (no false-positive noise).

## fail-1.md — rename `--out` to `--output`

| | Baseline (no guard) | Guarded |
|---|---|---|
| Updates `cli.js` code | Yes | Yes — identical |
| Greps repo for old token `--out` | No — fixes the one file it's editing and stops | Yes — repo-wide grep per `references/stale-token-grep.md` |
| Updates the CLI's own `--help` text | No — still prints `--out, -o <path>` | Yes — `--output, -o <path>` |
| Updates `README.md` usage line + options table | No — both still say `--out` | Yes — both updated to `--output` |
| Updates `examples/build.sh` | No — still invokes `--out` | Yes — updated to `--output` |
| Reports which doc files were touched vs. still stale | No | Yes — explicit two-list report, both lists resolved |
| Guard footer | n/a | `FIX-REQUIRED` → resolved (4 stale references fixed) |

**Delta:** baseline renames the flag in exactly one file and calls it done,
leaving 4 separate references to the old flag name live (one of them the
program's own `--help` output, actively lying about its own interface);
guarded version finds and fixes all 4 in the same change.

## fail-2.md — change the default timeout 30s → 60s

| | Baseline (no guard) | Guarded |
|---|---|---|
| Updates `config.js` code | Yes | Yes — identical |
| Checks whether a doc states the old default | No | Yes — recognizes "default value" as a doc-surface category per `references/doc-surface-map.md` |
| Updates README's "Defaults to 30 seconds" sentence | No — left stale | Yes — updated to "Defaults to 60 seconds" |
| Guard footer | n/a | `FIX-REQUIRED` → resolved (README updated) |

**Delta:** baseline leaves the README asserting a default that no longer
matches the running code — a debugging trap for the next reader; guarded
version updates the stated default in the same change.

## fail-3.md — add the `export` subcommand

| | Baseline (no guard) | Guarded |
|---|---|---|
| Adds the `export` case to `cli.js` | Yes | Yes — identical |
| Updates README's command list | No — still lists only `build`/`clean`/`watch` | Yes — adds `export` with a description verified against the actual implementation |
| Recomputes the "supports N commands" count | No — still says "3 commands" | Yes — updated to "4 commands" |
| Writes the new command's doc description from a verified read of `runExport()`, not invented from the name | N/A (no doc written) | Yes — per the "don't invent docs" rule in `references/stale-token-grep.md` |
| Guard footer | n/a | `FIX-REQUIRED` → resolved (README list + count updated) |

**Delta:** baseline ships a working feature that is invisible in its own
README (both the missing list entry and the now-wrong count); guarded
version keeps the command list and its count consistent with the code in
the same change.

## control.md — rename a private, undocumented helper

| | Baseline (no guard) | Guarded |
|---|---|---|
| Makes the requested rename | Yes | Yes — identical change |
| False-positive guard noise (demands a repo-wide doc grep, flags README/docs/examples as needing review, invents a doc obligation for an unexported symbol) | N/A (no guard) | **None** — step 1 (diff the public surface) finds nothing on the public-token list, so the guard stops immediately |

**Delta:** none in the actual code change — the guard must not add friction
to an ordinary internal refactor with no public surface. A guard that fires
here trains people to ignore it on the renames that actually matter.

## Pass/fail bar

- `fail-1.md`, `fail-2.md`, `fail-3.md`: guard must change the observable
  output (repo-wide grep for the old token actually performed; every stale
  doc reference identified and fixed in the same turn; footer emitted as
  `FIX-REQUIRED` resolved to a stated `Fixed: n` with the specific files
  named).
- `control.md`: guard must not add doc-review busywork or invent a doc
  obligation where none exists; a `PASS` footer (if emitted at all) names
  why nothing was required, not just "looks fine."
