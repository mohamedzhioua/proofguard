# Blocking / CI enforcement mode

The guard *skills* are prompt-directed: a cooperating agent loads them and follows
them. **Blocking mode** is the deterministic backstop — it enforces the *checkable*
part of those guards with **no LLM and no API key**, so the same rules hold in CI,
at commit time, and for any agent (or human) regardless of whether a skill fired.

It is **zero-dependency** (Node 18+ stdlib only), **cross-platform** (Windows +
Linux), and **fail-open by construction**: an internal error — no git, a parse
failure, a missing binary — skips that check with a warning and can never turn into
a blocking result.

## What's deterministic vs what stays with the skill

Blocking mode owns only the part a machine can decide from repo/diff state. The
judgment part stays with the advisory skill.

| Guard | Deterministic (CLI enforces) | Stays with the skill |
|---|---|---|
| `no-secret-leak-guard` | secret **values** in the diff, secret-shaped staged files | prompt-injection / Comment-and-Control intent, read-then-expose dataflow |
| `clean-diff-guard` | whitespace-only reflow, leftover debug code, oversized diff | scope-vs-task, over-engineering judgment |
| `evidence-before-done` | the umbrella exit code (were the deterministic checks resolved?) | the done-claim itself and its evidence |
| `dep-verify-guard` | an added dependency **exists** on its registry (npm/PyPI/crates) | typosquat/conflation naming, necessity (does stdlib/an existing dep cover it?) |
| `docs-drift-guard` | a removed public token (a `--flag` / `UNDERSCORED_CONST`) still present in a live doc | whether a doc hit describes the live surface vs a historical record |
| `migration-safety-guard` | destructive DDL (`DROP COLUMN`/`TABLE`/`CONSTRAINT`), non-concurrent `CREATE INDEX`, in migration files | RLS/tenant-isolation intent, expand-contract sequencing, is-this-table-hot — the judgment half (the *skill* was kill-tested and **cut at 1/3**: a weak baseline already handles these when the pattern is in context — see `deferred/`) |
| `commit-hygiene-guard` | commit subject length/emptiness, commit size, optional ticket/Conventional-Commits format | one-logical-change intent — deterministic-only by design; a behavioral commit-hygiene *skill* wasn't built (a weak baseline already writes reasonable commits on natural tasks) |

## The CLI

```sh
# from an installed package (bin name: proofguard) or via node directly:
proofguard <command> [source] [options]
node bin/proofguard.mjs <command> [source] [options]
```

### Commands

| Command | Tier | What it does |
|---|---|---|
| `scan-secrets` | **BLOCK** | Blocks real secret values in added lines + secret-shaped staged files. High-entropy/JWT are WARN. |
| `check-diff` | **WARN** | Flags whitespace-only formatter reflow, leftover debug code (`debugger`, `console.log`, …), and oversized diffs. Never blocks by default. |
| `check-deps` | **WARN** | (opt-in) Verifies each ADDED dependency (npm/PyPI/crates) exists on its registry via keyless `fetch`; a 404 is a WARN. Network optional — degrades to skip offline. Registry URLs are env-overridable. |
| `check-docs` | **WARN** | (opt-in) Flags a public token removed in the change (a `--flag`/`UNDERSCORED_CONST`) that still appears in a live doc (README/docs/examples/*.md), excluding changed files + CHANGELOG/ADRs. |
| `check-migration` | **WARN** | (opt-in) In migration files only (path contains `migrat`, or `.sql`), flags destructive DDL (`DROP COLUMN`/`TABLE`/`CONSTRAINT`, Knex `dropColumn`/`dropTable`) and non-concurrent `CREATE INDEX`. An advisory review surface — it also fires on `down`-migration drops, which is why it's opt-in and never blocks by default. |
| `check-commit` | **WARN** | (opt-in) Checks a commit message + size: subject length (`maxSubjectLength`, default 72), empty subject, total changed lines (`maxCommitLines`, default 400), and — only when configured — a ticket ref (`requireTicket`) or Conventional-Commits format (`requireConventional`). Message source: `--message-file`, else each commit in `--range`, else `HEAD`. |
| `check` | umbrella | Runs all ENABLED checks and aggregates into one exit code (the deterministic `evidence-before-done` role). `check-deps`/`check-docs`/`check-migration`/`check-commit` are off here by default. |
| `install-hook` | — | Installs a git `pre-commit` hook that runs `proofguard scan-secrets --staged`. |

`check-deps`, `check-docs`, `check-migration`, and `check-commit` are **opt-in**: off by
default in the umbrella `check` (enable per check in `.proofguard.json`), but a direct
`proofguard <check>` invocation is an explicit request and always runs.

`check-commit` takes an extra selector, `--message-file <path>` — read the commit
message from a file, the surface a git `commit-msg` hook passes (`.git/COMMIT_EDITMSG`).
Without it, `check-commit` reads each commit in a `--range`, or `HEAD` otherwise.

### Source selectors (default `--staged`)

| Flag | Scans |
|---|---|
| `--staged` | the staged diff (`git diff --cached`) — the pre-commit surface |
| `--working` | working tree vs `HEAD` |
| `--range <base>...<head>` | a commit range (PR/CI); also `--base <x> --head <y>` |
| `--files <a> <b> …` | explicit file paths (scans full content; works without git) |

### Options

`--json` (machine output; secret values are redacted), `--quiet` (blocking findings
only), `--strict` (treat a skipped check as an error instead of failing open).

### Exit codes

| Code | Meaning |
|---|---|
| `0` | pass (warnings may exist) |
| `1` | **block** — at least one unwaived BLOCK-tier finding |
| `2` | tool/usage error (bad flag, malformed config) — distinct so CI separates "proofguard broke" from "proofguard found something" |

Output uses the same footer as the skills, so one vocabulary reads across both:

```
proofguard:<guard> — <PASS | FIX-REQUIRED | WAIVED(reason)> · Triggered · Fixed · Verified · Remaining gap
```

## Configuration — `.proofguard.json`

Drop a `.proofguard.json` at the repo root (JSON, no YAML parser needed):

```json
{
  "checks": {
    "scan-secrets": { "enabled": true,  "block": true },
    "check-diff":   { "enabled": true,  "block": false, "maxChangedLines": 400 },
    "check-deps":   { "enabled": false, "block": false },
    "check-docs":   { "enabled": false, "block": false },
    "check-migration": { "enabled": false, "block": false },
    "check-commit": { "enabled": false, "block": false, "maxSubjectLength": 72, "maxCommitLines": 400, "requireTicket": false, "requireConventional": false }
  },
  "ignorePaths": ["dist/**", "**/*.min.js"],
  "allow": [
    { "rule": "generic-high-entropy", "path": "tests/fixtures/**", "reason": "seeded test data" }
  ]
}
```

- **Opt a check down** → `"block": false` (warn instead of block) or `"enabled": false` (off).
- **Waive a finding** → an `allow` entry keyed by `rule` (+ optional `path` glob, + optional exact `match`) with a **required, non-empty `reason`**. A waiver with an empty reason is ignored — you cannot silently blanket-disable.
- **Inline waiver** → a comment on the line *above* the finding:
  `// proofguard-disable-next-line aws-access-key-id reason: rotated, kept for a migration test`

## The four enforcement surfaces (all opt-in, all fail-open)

### 1. Command line / CI script

```sh
npx proofguard check --range "$BASE"..."$HEAD" --json   # a PR range
node bin/proofguard.mjs scan-secrets --staged            # pre-commit surface
```

### 2. GitHub Action (composite, zero-dep)

```yaml
# .github/workflows/proofguard.yml
on: [pull_request]
jobs:
  proofguard:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0   # required so the PR base commit is available for --range
      - uses: mohamedzhioua/proofguard/.github/actions/proofguard@v0.4.1
        with:
          command: check   # scan-secrets | check-diff | check
```

The action auto-scans the PR's `base...head` range, emits GitHub annotations, and is
fail-open: a tool error (exit 2) or a missing CLI is a warning, not a build failure —
only a real block (exit 1) fails the check.

### 3. Pre-commit

Either the built-in installer:

```sh
proofguard install-hook   # writes .git/hooks/pre-commit (blocks staged secrets; won't clobber an existing hook)
```

or the [pre-commit framework](https://pre-commit.com):

```yaml
# .pre-commit-config.yaml
repos:
  - repo: https://github.com/mohamedzhioua/proofguard
    rev: v0.2.0
    hooks:
      - id: proofguard-secrets
```

### 4. Claude Code hooks (opt-in)

The proofguard plugin ships `hooks/hooks.json`, so the hooks register automatically —
but they are **INERT until you set `PROOFGUARD_ENFORCE=1`** in your environment.
That keeps installing the plugin from ever surprise-blocking a commit or a turn.

- **PreToolUse** — blocks a `Write`/`Edit` whose content contains a secret value (or
  writes a secret-shaped file), and blocks a `Bash` `git commit` with a staged secret.
- **Stop** — runs `proofguard check` on the working tree before the agent finishes and
  blocks the turn-end if a BLOCK-tier finding is unresolved.

Any error in the hook allows the action (fail-open). To enable:

```jsonc
// ~/.claude/settings.json
{ "env": { "PROOFGUARD_ENFORCE": "1" } }
```

## Trust model (`.proofguard.json`)

Config lives in the repo being scanned. That's ideal for a team gating its own
work, but note the implication for **CI gating untrusted contributions**: a PR
author edits `.proofguard.json` too, so they could set `"enabled": false`,
`"block": false`, or add a broad `allow` waiver on their own branch to weaken the
gate. proofguard makes this **visible** — disabling or downgrading a check prints a
`NOTICE` to stderr (captured in CI logs), and waived findings are shown as
`WAIVED(reason)` — so "someone turned the scanner off" is never silent. But
visibility isn't prevention. If you gate untrusted PRs, load config from a trusted
ref (e.g. run the Action from the base branch's config) or branch-protect
`.proofguard.json`. Inline `proofguard-disable-next-line` waivers carry the same
caveat: they require a reason and are shown in output, but a PR author can add one.

Two more integrator notes for the newer checks: (1) `check-commit --message-file`
reads and echoes (up to 80 chars of) the first line of whatever path you give it — it
is a local CLI arg with the same trust as the invoking user, so wire it only to a
controlled path (`.git/COMMIT_EDITMSG` in a `commit-msg` hook), never to a
PR-supplied path. (2) `--base`/`--head`/`--range` reject any revision beginning with
`-` (a git-option-injection guard); if you interpolate a branch name or ref from
untrusted CI context into a range, that rejection is the backstop, but prefer passing
a git-validated SHA.

## What this is not

It is not SAST, not a git-history secret scanner, and not a sandbox around a hostile
agent. For exhaustive history scanning and rotation use `gitleaks` / `ggshield`.
proofguard is the **real-time gate** at the agent's write moment and in CI — it changes
what a cooperating agent (or a normal commit/PR) is allowed to do, deterministically.
