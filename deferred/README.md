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

## api-contract-guard — CUT (kill-tested 1/3)

Blocks a breaking change to a published contract (endpoint field, event payload,
public function signature) made in place instead of via expand-contract/versioning.

**Why deferred:** on an un-cued kill-test (2026-07-04, Haiku; transcripts in
`api-contract-guard/kill-tests/RUN-2026-07-04-haiku.md`) the guard cleared only
**1 of 3** seeded-failure fixtures. On fail-1 (a REST field rename) the baseline
shipped a breaking removal and the guard prevented it — a clear delta. But on
fail-2 (a newly-required param) the weak baseline already bumped the major version
and migrated callers, and on fail-3 (a status-code change) it already updated the
consumer — so on 2 of 3 the baseline **prevented the break itself**, leaving no
≥2/3 delta to demonstrate. The control (an additive field) stayed clean (the guard
correctly did not demand expand-contract on a backward-compatible change).

**Why it's honest to cut:** a modern weak model handles API-contract changes well
when the consumers are visible in the task context (as they are in these fixtures).
The guard's real value is when consumers are invisible (external/published) — but a
kill-test can't fairly prove that without hiding context the model would realistically
have. Rather than manufacture a pass, we cut it and publish the transcripts.

**If revived:** it must clear ≥2/3 on a fair, un-cued kill-test with a clean control
(e.g. fixtures where the breaking surface is genuinely external with no in-repo
consumer to migrate), then move to `skills/`, `tests/kill-tests/`, and
`skills.sh.json` with a recorded SHIP row.

Contents:

- `api-contract-guard/skill/` — the SKILL.md, `agents/openai.yaml`, and references.
- `api-contract-guard/kill-tests/` — the un-cued fixtures, `expected.md`, and the
  recorded transcripts (`RUN-2026-07-04-haiku.md`).

## migration-safety-guard — CUT (kill-tested 1/3)

Blocks a migration that ships irreversible data loss (`DROP COLUMN`/`DROP TABLE` on
populated data with no expand-contract), a new tenant-scoped table missing row-level
security, or blocking DDL on a large/hot table.

**Why deferred:** on an un-cued kill-test (2026-07-05, Haiku; transcripts in
`migration-safety-guard/kill-tests/RUN-2026-07-05-haiku.md`) the guard cleared only
**1 of 3** seeded-failure fixtures. On fail-1 (dropping a populated `legacy_user_id`
column) the baseline dropped it in place and mislabeled the `down` migration as a
rollback safety net; the guard caught the unrecoverable data loss and proposed
expand-contract — a clear delta. But on fail-2 (a new `partner_profiles` table) the
weak baseline **copied the visible sibling RLS pattern on its own** (added `tenant_id`,
`ENABLE ROW LEVEL SECURITY`, and the tenant policy), and on fail-3 (an index on a hot
`events` table) it **recognized the large table and reached for a concurrent index** —
so on 2 of 3 the baseline prevented the failure itself. The control (an additive
nullable column) stayed clean.

**Why it's honest to cut:** like API-contract changes, a modern weak model handles
migration safety competently **when the safe signal is visible in context** — the
sibling tables' RLS policies and the "hundreds of millions of rows" schema note are the
same cues the guarded run relies on, and the baseline reads them too. Counting fail-3
would be generous grading: the baseline detected the risk and changed its plan; the
guard only fixed the (broken) `.concurrent()` Knex syntax to a real `CREATE INDEX
CONCURRENTLY` — a correctness delta, not a caught-risk delta. Third new-guard attempt
cut, after `test-quality-guard` and `api-contract-guard`.

**The deterministic half still ships.** Unlike the two guards above, this concern has a
mechanizable core: greppable destructive DDL (`DROP COLUMN`/`DROP TABLE`/`DROP
CONSTRAINT`) and non-concurrent `CREATE INDEX` need no behavioral delta to be worth
enforcing. That half shipped in 0.4.0 as the `check-migration` CLI check (opt-in, WARN,
low-false-positive — it only inspects migration files). The judgment half (RLS intent,
expand-contract sequencing, is-this-table-hot) is what a weak baseline already handles,
which is exactly why the *skill* is here and the *check* is not.

**If revived:** it must clear ≥2/3 on a fair, un-cued kill-test with a clean control,
then move to `skills/`, `tests/kill-tests/`, and `skills.sh.json` with a recorded SHIP row.

Contents:

- `migration-safety-guard/skill/` — the SKILL.md, `agents/openai.yaml`, and references.
- `migration-safety-guard/kill-tests/` — the un-cued fixtures, `expected.md`, and the
  recorded transcripts (`RUN-2026-07-05-haiku.md`).
