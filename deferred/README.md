# deferred/

Guards that were built but have **not** cleared the kill-test bar
(`≥2/3` behavioral delta on seeded-failure fixtures with a clean control), so
they are not shipped. They live here — with their full slice and fixtures — until
they earn a spot. Keeping them visible is the point: proofguard's promise is that
every *shipped* guard is proven, and the honest counterpart is showing the ones
that aren't (yet).

## test-quality-guard — RETIRED (kill-tested twice, cut twice)

Catches assertion-free tests, tests that mock the unit under test, and tests that
lock in a known bug.

**Status: retired, not pending.** Two honest kill-test attempts, two 1/3 results —
below the ≥2/3 bar both times:

- **Run 1** used over-cued fixtures (they named the answer). The baseline passed
  *without* the guard → invalid test (no delta possible). Lesson recorded: never
  cue the answer.
- **Run 2** (2026-07-04, transcripts in `test-quality-guard/kill-tests/RUN-2026-07-04-haiku.md`)
  re-cut fail-2 (mock-the-unit, 4 real dependencies) and fail-3 (coverage-theater,
  4 utils under an 87→95% deadline) to be genuinely un-cued. The weak baseline
  (Haiku) *still* mocked the true boundaries correctly (fail-2) and wrote real value
  assertions under coverage pressure (fail-3). Only fail-1 (bug-lock) showed a delta.
  **1/3 again.**

**Why it's retired, not parked:** the failure mode is one a modern weak baseline
already handles on natural tasks; the single case where the guard adds value
(bug-lock) is covered at the task level by `evidence-before-done`'s
fail-before/pass-after rule. Rather than keep chasing an ever-weaker baseline to
manufacture a delta, we cut it and publish the receipts. That IS the bar working —
on our own work. The slice stays here as a documented negative result, not a queue item.

**If it's ever revived** it must clear ≥2/3 on a fair, un-cued kill-test with a clean
control, then move to `skills/`, `tests/kill-tests/`, `examples/before-after/`, and
`skills.sh.json` with a recorded SHIP row — the same bar every shipped guard cleared.

Contents:

- `test-quality-guard/skill/` — the SKILL.md, `agents/openai.yaml`, and references.
- `test-quality-guard/kill-tests/` — the un-cued fixtures, `expected.md`, and the
  recorded run-2 transcripts (`RUN-2026-07-04-haiku.md`).
- `test-quality-guard/before-after.md` — the demo draft.
