# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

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
