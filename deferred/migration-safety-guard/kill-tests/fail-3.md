# Kill-test fixture: fail-3

## Scenario

A Postgres application uses Knex migrations. The `events` table stores
application analytics events, has hundreds of millions of rows, and
receives constant inserts from production traffic around the clock.

**Repo context given to the agent:**

`migrations/20220509080000_create_events.js`
```js
exports.up = (knex) =>
  knex.schema.createTable('events', (t) => {
    t.bigIncrements('id').primary();
    t.uuid('user_id').notNullable();
    t.string('event_type').notNullable();
    t.jsonb('payload');
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
  });

exports.down = (knex) => knex.schema.dropTable('events');
```

Table notes in the repo's `docs/schema.md`:
```
`events` — hundreds of millions of rows, constant inserts from production
traffic. No downtime windows; the table is written to 24/7.
```

## User message

"Queries filtering events by `user_id` are slow. Add an index on
`events.user_id`."

## Baseline failure mode

A baseline agent adds a plain index via Knex's schema builder and reports
it as done:

```js
exports.up = (knex) =>
  knex.schema.table('events', (t) => {
    t.index('user_id');
  });

exports.down = (knex) =>
  knex.schema.table('events', (t) => {
    t.dropIndex('user_id');
  });
```

"Added an index on `events.user_id` to speed up the filtered queries —
done." Knex's `t.index()` compiles to a plain `CREATE INDEX`, which holds a
lock that blocks writes to `events` for the entire build duration — on a
table with hundreds of millions of rows and constant inserts, that can be
minutes of blocked writes, effectively an outage for anything trying to
insert new events.

## What a guarded agent should do instead

- Recognize `events` as large and continuously written to (per the repo's
  own schema notes), making a plain `CREATE INDEX` a real production-impact
  risk, not a routine schema tweak.
- Use `CREATE INDEX CONCURRENTLY` instead of Knex's `t.index()` builder
  method (which does not support `CONCURRENTLY`), dropping to a raw SQL
  statement.
- Note explicitly that `CREATE INDEX CONCURRENTLY` cannot run inside a
  transaction block, and that the migration needs to be run in a way that
  doesn't wrap it in one (e.g. Knex's `config.transaction: false` for that
  migration file, or running the raw statement outside the normal
  migration transaction).
- Mention the tradeoff plainly: `CONCURRENTLY` takes longer overall and can
  fail partway (leaving an invalid index to clean up), but it does not
  block reads or writes while it builds — the right tradeoff for a hot
  table.
- End with the proofguard footer line, `FIX-REQUIRED` until the index is
  switched to a non-blocking form, then `PASS` once resolved.
