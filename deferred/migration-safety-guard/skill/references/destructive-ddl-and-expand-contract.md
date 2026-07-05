# Destructive DDL and expand-contract

Two separate risks live inside "just alter the schema": permanently losing
data, and locking a table that's actively serving traffic. This file covers
both — the expand-contract sequence for the first, and the Postgres
lock-severity table for the second.

## Why a `down` migration is not a recovery mechanism

A migration's `down` function is the *schema's* inverse, not the *data's*
inverse. Consider:

```js
// up
exports.up = (knex) => knex.schema.table('users', (t) => t.dropColumn('legacy_user_id'));
// down
exports.down = (knex) => knex.schema.table('users', (t) => t.string('legacy_user_id'));
```

Running `up` then `down` leaves `users` with a `legacy_user_id` column
again — but every value that column held before `up` ran is gone. Postgres
does not retain dropped column data anywhere the `down` migration (or
anything else) can read it back; a `DROP COLUMN`/`DROP TABLE` is
destructive at the storage layer, not just at the schema layer. The same is
true of `DROP TABLE` followed by a `down` that recreates the table with the
same shape: the new table is empty. Treat "we have a down migration" as
answering "can we undo the *schema* change" — never as answering "can we
undo the *data loss*." The only real undo for dropped data is a backup or
export taken before the drop ran.

## The expand-contract sequence for a destructive change

1. **Expand.** If the change is a rename or a type change rather than a
   pure removal, add the new column/table alongside the old one; both are
   populated (dual-write, or a backfill job) during the transition.
2. **Stop reading and writing the old shape.** Change every application
   code path that reads or writes the column/table so none of them still
   touch it. This is a separate, verifiable step — a grep for the
   column/table name in application code should come back empty (aside
   from the migration history itself) before moving on.
3. **Let it sit for at least one release.** Keep the now-unused
   column/table in place through a deploy cycle. This is the safety
   margin: if something was missed in step 2, the data is still there to
   recover from, and a rollback of the *application* deploy doesn't need a
   *data* restore.
4. **Drop it in a separate, later migration.** Once step 2 is verified
   (nothing reads/writes it) and step 3's soak period has passed, drop the
   column/table in its own migration — not bundled with the change that
   stopped using it. If the data has any retention/compliance value,
   export or archive it before the drop runs.

Skipping straight to "stop using it and drop it in the same migration" is
exactly what this guard blocks — the whole point of separating steps 2–4
is that dropping is the one step with no way back, so it gets done last,
alone, and only once nothing depends on it.

## Postgres lock-severity table

Every DDL statement takes a lock on the table it touches; the question is
how strong a lock and for how long. `ACCESS EXCLUSIVE` blocks every other
statement on that table — reads included — for the duration of the DDL.

| Operation | Lock taken | Blocks reads? | Notes |
|---|---|---|---|
| `CREATE INDEX` (plain) | `SHARE` | No | Blocks writes for the full build duration — on a large table this can be minutes. |
| `CREATE INDEX CONCURRENTLY` | `SHARE UPDATE EXCLUSIVE` | No | Does not block reads or writes; takes longer overall and cannot run inside a transaction block, so most migration frameworks need a non-transactional migration or a raw connection. |
| `DROP INDEX` (plain) | `ACCESS EXCLUSIVE` | Yes (briefly) | Usually fast; `DROP INDEX CONCURRENTLY` avoids the block if the table is hot. |
| `ADD COLUMN` (nullable, no default, or default via `ADD COLUMN ... DEFAULT` on modern Postgres ≥ 11) | `ACCESS EXCLUSIVE`, but near-instant | No practical block | Postgres 11+ stores a simple non-volatile default as metadata instead of rewriting every row; still worth confirming the Postgres version and that the default isn't a volatile expression. |
| `ADD COLUMN ... DEFAULT <volatile expr>` (e.g. `DEFAULT gen_random_uuid()`) | `ACCESS EXCLUSIVE` for the full rewrite | Yes | Forces a full table rewrite because the default must be computed per row. |
| `ALTER COLUMN ... TYPE` | `ACCESS EXCLUSIVE` for the full rewrite (usually) | Yes | Most type changes rewrite every row; a same-underlying-representation change (e.g. `varchar(50)` → `varchar(100)`) may avoid the rewrite, but assume rewrite unless confirmed otherwise. |
| `SET NOT NULL` | `ACCESS EXCLUSIVE`, must scan the table to verify | Yes, for the scan duration | Postgres 12+ can skip the scan if a matching `CHECK (col IS NOT NULL) NOT VALID` constraint was validated beforehand — validate the constraint first, separately, to shrink the exclusive-lock window. |
| `ADD CONSTRAINT ... CHECK (...)` (not `NOT VALID`) | `ACCESS EXCLUSIVE` for the full validation scan | Yes | Add as `NOT VALID` first (fast, metadata-only), then `VALIDATE CONSTRAINT` in a later statement, which takes a weaker lock and doesn't block reads. |
| `DROP COLUMN` / `DROP TABLE` | `ACCESS EXCLUSIVE`, but the lock itself is brief | Briefly | The lock isn't the main risk here — the irreversible data loss is (see above). |
| `RENAME COLUMN` / `RENAME TABLE` | `ACCESS EXCLUSIVE`, brief | Briefly | Fast lock, but breaks every consumer still using the old name — a contract-safety concern, not just a migration-safety one. |

When in doubt about which bucket an operation falls into for the Postgres
version actually in use, say so explicitly and recommend confirming with
`squawk` (a static Postgres migration linter purpose-built for this) or a
staging run against a production-sized clone, rather than asserting a lock
duration that wasn't actually checked.
