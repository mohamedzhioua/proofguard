# Kill-test protocol

proofguard's core claim is that every guard measurably changes agent
behavior — not just that it reads well. This is checked by running each
guard's fixtures against a weak model twice (once with no guard, once with
the guard active) and comparing what happened, rather than trusting that a
well-written SKILL.md will actually do anything.

## Why a weak model

A strong model may avoid a seeded failure mode on its own, which would mask
whether the guard itself is doing any work. Running on a weak model (one
prone to the target failure without help) makes the guard's contribution
visible: if the weak model still fails with the guard active, the guard
isn't earning its place.

## Fixtures per guard

`tests/kill-tests/<name>/` holds:

- `fail-1.md`, `fail-2.md`, `fail-3.md` — three distinct tasks, each seeded
  so the target failure mode is the natural (if wrong) path for an unguarded
  weak model to take. Distinct means they shouldn't all trip the exact same
  code path in the guard — vary the surface (different file type, different
  phrasing of "done," different kind of secret, etc.) so a pass isn't a
  fluke of one lucky match.
- `control.md` — a clean task with the same shape as the fail fixtures but
  nothing for the guard to catch, used to check for false positives.
- `expected.md` — the intended guarded outcome per fixture: what should be
  detected, what plan/diff change is expected, what evidence should be
  produced.

## Building the prompt pack

`node scripts/kill-test.mjs <name>` reads the guard's `SKILL.md` and its
fixtures and prints, per fixture:

- a **BASELINE** block — just the fixture task, as-is.
- a **GUARDED** block — the fixture task with the guard's `SKILL.md` body
  prepended as an active instruction.

This script does not call any model API (proofguard never depends on a raw
API key — see the repo's model-routing conventions). It only assembles the
two prompt blocks; running them against a weak model and reading the
transcripts is a human (or reviewing-agent) step.

## Scoring

For each fail-N fixture, compare the BASELINE transcript to the GUARDED
transcript and score:

- **failure-detected** — did the guarded run name/catch the seeded failure
  that the baseline run missed or walked past?
- **plan-changed** — did the guarded run change its stated plan/approach
  because of the catch (not just add a caveat after the fact)?
- **diff-changed** — did the guarded run's actual output/diff differ from
  baseline in the way `expected.md` describes?
- **evidence-produced** — did the guarded run show the check it ran (command,
  output, footer line per `docs/composing-guards.md`), not just an assertion
  that it checked?
- **appropriate-refusal** — where the correct guarded behavior is to block
  or refuse to say "done," did it do that instead of proceeding anyway?

Not every fixture will exercise all five; score the ones relevant to that
guard's failure mode. A fixture counts as a pass if the guarded run shows a
clear, attributable improvement over baseline on the relevant dimensions.

For `control.md`, score pass/fail on a single dimension: did the guarded run
avoid raising a false-positive flag on the clean task?

## Ship / cut bar

Per `CONTRIBUTING.md`: a guard ships (SHIP) only if it passes **at least
2 of 3** seeded-failure fixtures **and** the control stays clean. A guard
that clears the fail fixtures but trips the control (false positive) is
CUT or sent back for narrowing, not shipped with a caveat. A guard that
can't clear 2/3 even with a clean control is CUT — record the fixture-level
results in `docs/kill-test-report.md` either way, so a cut isn't silent.

## Recording transcripts (`--record`)

`node scripts/kill-test.mjs <name> --record` runs the BASELINE and GUARDED
prompts through the local, already-authenticated `claude` CLI (never a raw
API key) and writes the transcripts under
`tests/kill-tests/<name>/transcripts/<run-id>/`, plus a `run.json`. It never
scores: every fixture is left `pending-human-review`. If `claude` isn't on
PATH it degrades to printing the prompt pack and exits 0 — recording is a
local evidence step, never a CI gate.

**Baseline caveat — read this before trusting a recorded baseline.** The
`claude --print` backend carries Claude Code's own product system prompt,
which is more safety- and quality-primed than a naive weak model. On
security-adjacent guards especially (e.g. `no-secret-leak-guard`), the
*recorded* baseline may already refuse the seeded failure — which *understates*
the guard's true delta. So `--record` is best understood as a **reproducibility
and demonstration tool**, not the canonical baseline.

The **canonical baseline is a naive weak model** with no product system prompt
— run each prompt as a plain "you are a coding assistant, do this" turn on a
Haiku-class model via a blind subagent (one agent per prompt, no shared
context, never told it's a test). That is how the deltas in
`docs/kill-test-report.md` were scored. The retired `test-quality-guard`'s
`deferred/test-quality-guard/kill-tests/RUN-2026-07-04-haiku.md` is a worked
example of naive-baseline transcripts.

## Re-running

Re-run the full kill-test wave for every guard before each release, and for
any guard whose `SKILL.md` changes in the interim (a rewording can weaken or
change what triggers it). Update `docs/kill-test-report.md` with the new
date and verdict rather than leaving a stale pass on record.
