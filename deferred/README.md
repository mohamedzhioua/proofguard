# deferred/

Guards that were built but have **not** cleared the kill-test bar
(`≥2/3` behavioral delta on seeded-failure fixtures with a clean control), so
they are not shipped. They live here — with their full slice and fixtures — until
they earn a spot. Keeping them visible is the point: proofguard's promise is that
every *shipped* guard is proven, and the honest counterpart is showing the ones
that aren't (yet).

## test-quality-guard

Catches assertion-free tests, tests that mock the unit under test, and tests that
lock in a known bug.

**Why deferred:** on the un-cued kill-test (see `../docs/kill-test-report.md`), a
capable baseline (Haiku) already wrote sound tests on 2 of the 3 seeded fixtures —
it only fell into the bug-locking trap. That caps the demonstrable delta at 1/3,
below the ≥2/3 bar. The guard's content is sound; the *evidence* isn't there yet.

**How it graduates:** author failure fixtures that a competent baseline reliably
falls into *without* the guard (harder mock-the-unit and coverage-theater setups
that don't announce the answer), and/or score against a weaker baseline. When the
delta reaches ≥2/3 with a clean control, move the slice back to `skills/`,
`tests/kill-tests/`, and `examples/before-after/`, add it to `skills.sh.json`, and
record the SHIP row.

Contents:

- `test-quality-guard/skill/` — the SKILL.md, `agents/openai.yaml`, and references.
- `test-quality-guard/kill-tests/` — the un-cued fixtures + `expected.md`.
- `test-quality-guard/before-after.md` — the demo draft.
