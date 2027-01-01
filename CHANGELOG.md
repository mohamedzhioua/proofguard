# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Security

- `evidence-before-done` asked for the exact command and its real output, but did not say what
  to do with a secret in them (Snyk W007). Now only the secret value is masked, as
  `[REDACTED: <what it is>]`. A secret is no reason to skip the check or to leave its output out.
  Kill test run again with Claude Sonnet 5.6: a difference in 2 of 3 cases, control clean. See
  `docs/kill-test-report.md`.

## [0.4.1] - 2026-07-06

Docs + distribution release. No behavior change to the guards or the CLI checks.

### Added

- **npm distribution** — the `proofguard` enforcement CLI is now published to npm, so
  `npx proofguard <check>` works without cloning the repo. (Previously the CLI was only
  reachable via `node bin/proofguard.mjs` or a repo clone, which made the README's
  `npx proofguard …` examples non-functional.)
- **`demo-gif` workflow** (`.github/workflows/demo-gif.yml`) — renders the hero GIF
  (`examples/demo/secret-block.gif`) reproducibly in CI via `charmbracelet/vhs-action` and
  commits it back, so the launch demo needs no local `vhs`/`ttyd`/`ffmpeg`. Runs on manual
  dispatch and when the demo tape/script or CLI it drives changes.

### Changed

- **README reframed around enforcement** — leads with the deterministic block ("guards that
  *block*, not just advise") to differentiate from advisory guard-skills, surfaces the two
  hardest-evidence failure modes (Comment-and-Control secret exfiltration; the `react-codeshift`
  slopsquatting incident that reached 237+ real repos), and corrects the count to the honest
  "built eight guards, cut three."
- GitHub Action usage examples pinned to `@v0.4.1` (were the stale `@v0.2.0`), in `README.md`,
  `docs/blocking-mode.md`, and the action's own README.
- Dropped the dated "(new in 0.2.0)" markers now that enforcement is a core, established part
  of the tool.
- Launch playbook (`LAUNCH.md`) rewritten around a Reddit-primary channel strategy (skill
  Show HNs underperform) with paste-ready copy and cited comment ammo.

## [0.4.0] - 2026-07-05

### Added

- **`check-migration`** (guard: `migration-safety-guard`) — deterministic scan of ADDED lines in migration files only (path contains `migrat`, or `.sql`) for destructive DDL (`DROP COLUMN`/`DROP TABLE`/`DROP CONSTRAINT`, Knex `dropColumn`/`dropTable`) and non-concurrent `CREATE INDEX`. WARN-tier, opt-in, fail-open. An advisory review surface — it also fires on `down`-migration drops, which is why it's opt-in and never blocks by default. The judgment half (RLS intent, expand-contract sequencing) stays out of the CLI — see the cut note below.
- **`check-commit`** (guard: `commit-hygiene-guard`) — deterministic commit-message + size hygiene: subject length (`maxSubjectLength`, default 72), empty subject, total changed lines (`maxCommitLines`, default 400), and — only when configured — a ticket ref (`requireTicket`) or Conventional-Commits format (`requireConventional`). Message source resolves `--message-file` (the git `commit-msg` hook surface) → each commit in `--range` → `HEAD`. WARN-tier, opt-in, fail-open.
- New `--message-file <path>` source selector for `check-commit`.
- Both new checks are **opt-in**: off by default in the umbrella `check` (enable via `.proofguard.json`); a direct invocation always runs. 12 new `cli-selftest.mjs` cases (seeded + clean-control + block-override + off-by-default), CI-gated (54 total, all green).

### Deferred

- **`migration-safety-guard`** was built and kill-tested for this release but **cut at 1/3** (2026-07-05, Haiku; transcripts in `deferred/migration-safety-guard/kill-tests/RUN-2026-07-05-haiku.md`). fail-1 (dropping a populated column) showed a clear delta, but on fail-2 (a new tenant table) the weak baseline **copied the visible sibling RLS pattern on its own**, and on fail-3 (an index on a hot table) it **recognized the large table and reached for a concurrent index** — the same intrinsic ceiling that cut `api-contract-guard`. Third new-guard attempt cut. Shipped guards: still five. The mechanizable half shipped anyway as `check-migration`.

## [0.3.0] - 2026-07-04

### Added

- **`check-deps`** (guard: `dep-verify-guard`) — deterministic existence check for dependencies added in a change. Verifies each new npm/PyPI/crates package against the real public registry via keyless `fetch` (no API key); a 404 is a WARN (`dep-nonexistent`). Network is optional — any failure/timeout degrades to skip (fail-open). Registry base URLs are env-overridable (`PROOFGUARD_NPM_REGISTRY`, `PROOFGUARD_PYPI_REGISTRY`, `PROOFGUARD_CRATES_REGISTRY`) for private mirrors.
- **`check-docs`** (guard: `docs-drift-guard`) — deterministic drift signal: a public token removed in the change (a `--flag` or an `UNDERSCORED_CONST`/env var) that still appears in a live doc (`README*`, `docs/`, `examples/`, `*.md`), excluding changed files and historical records (CHANGELOG, ADRs). WARN (`stale-doc-token`).
- Both new checks are **opt-in**: off by default in the umbrella `check` (enable via `.proofguard.json`); a direct `proofguard check-deps` / `check-docs` invocation always runs. Both are WARN-tier and fail-open.

### Changed

- The `enabled` flag in `.proofguard.json` now gates participation in the umbrella `check` only; a direct single-check command is an explicit request and runs regardless. Disabling a default-on check (`scan-secrets`/`check-diff`) in the umbrella still prints a `NOTICE`.

### Deferred

- **`api-contract-guard`** was built and kill-tested for this release but **cut at 1/3** — a weak baseline already major-bumps and migrates callers on breaking API changes when the consumers are visible in context, so it couldn't clear the ≥2/3 bar. Slice + transcripts in `deferred/api-contract-guard/`. Shipped guards: still five.

## [0.2.0] - 2026-07-04

### Added

- **Deterministic enforcement mode** — a zero-dependency `proofguard` CLI (`bin/proofguard.mjs`) that runs the checkable half of the guards with no LLM and no API key: `scan-secrets` (blocks real secret values in a diff + secret-shaped staged files), `check-diff` (warns on whitespace-only reflow, leftover debug code, oversized diffs), and `check` (umbrella). Source selectors `--staged`/`--working`/`--range`/`--files`, `--json` output, exit codes 0/1/2, fail-open by construction.
- **`.proofguard.json`** config + waivers — per-check `enabled`/`block` toggles, `ignorePaths`, and `allow` waivers (rule + optional path/match + a required reason) plus inline `proofguard-disable-next-line <rule> reason: …`.
- **Four enforcement surfaces**, all opt-in and fail-open: the CLI, a composite **GitHub Action** (`.github/actions/proofguard`), a **pre-commit** hook (`proofguard install-hook` and the pre-commit framework via `.pre-commit-hooks.yaml`), and **Claude Code PreToolUse/Stop hooks** (`hooks/`) that are inert until `PROOFGUARD_ENFORCE=1`.
- **`scripts/kill-test.mjs --record`** — records real baseline-vs-guarded transcripts through the local `claude` CLI (key-free), with graceful fallback to the prompt pack. `docs/kill-test-protocol.md` documents the baseline caveat and the canonical naive-baseline method.
- **`scripts/cli-selftest.mjs`** — the CLI's kill-test analog (seeded blocks + clean controls + waivers + fail-open + hook cases), run in CI on Ubuntu + Windows × Node 18/20/22, plus a `self-scan` job that dogfoods proofguard on its own tree.
- `docs/blocking-mode.md` — the enforcement how-to.

### Changed

- `no-secret-leak-guard` secret patterns are now sourced from a single module (`lib/secret-patterns.mjs`); `validate-skills.mjs` asserts the SKILL reference cannot drift from it.

### Removed

- **`test-quality-guard` is retired** (not just deferred). Re-cut to harder, un-cued fixtures, it still showed only a 1/3 behavioral delta on a weak baseline — a second time — because modern weak models already mock true boundaries and write real assertions on natural tasks. Transcripts published in `deferred/test-quality-guard/kill-tests/RUN-2026-07-04-haiku.md`.

## [0.1.0] - 2026-07-03

### Added

- `evidence-before-done` guard — blocks "done" claims that aren't backed by run commands and observed output.
- `no-secret-leak-guard` guard — catches secrets/credentials before they land in a diff, commit, or log, and refuses prompt-injected secret exfiltration (Comment-and-Control class).
- `dep-verify-guard` guard — catches hallucinated packages and unverified/supply-chain-risky dependencies before install.
- `docs-drift-guard` guard — catches docs left out of sync with a behavior/interface change.
- `clean-diff-guard` guard — catches unrelated scope creep and drive-by changes riding along in a diff.
- Kill-test harness (`scripts/kill-test.mjs`, `tests/kill-tests/`, `docs/kill-test-protocol.md`, `docs/kill-test-report.md`) — every guard ships only after it measurably changes a weak model's behavior on seeded-failure fixtures vs. a no-guard baseline.
- `scripts/validate-skills.mjs` — zero-dependency structural validator for the SKILL.md contract, enforced in CI.
- Claude Code plugin packaging (`.claude-plugin/plugin.json`, `.claude-plugin/marketplace.json`) and `skills.sh.json` for cross-agent distribution.

### Deferred

- `test-quality-guard` — built but cut from this release: on the un-cued kill-test a capable baseline already wrote sound tests on 2 of 3 fixtures, so the guard could not clear the ≥2/3 behavioral-delta bar. Parked in `deferred/` pending harder fixtures or a weaker baseline. See `docs/kill-test-report.md`.
