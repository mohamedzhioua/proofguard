# Row-level security and tenant isolation

## What row-level security (RLS) is

Postgres row-level security lets a table restrict which rows a query can
see or modify, based on a policy evaluated per row — enforced inside the
database itself, not just in application code. It's off by default: a
table with no `ENABLE ROW LEVEL SECURITY` and no policy is fully readable
and writable by any role with ordinary `SELECT`/`INSERT`/`UPDATE`/`DELETE`
grants on it, regardless of what the application layer thinks it's
filtering.

In a pooled multi-tenant application (one Postgres database, one set of
tables, many tenants' rows interleaved by a `tenant_id`/`organization_id`
column), RLS is the backstop for the case where an application query
*forgets* to add `WHERE tenant_id = $1`. Without RLS, that one missing
clause returns every tenant's rows to whichever tenant happened to make
the request. With RLS enabled and a correct policy, the database itself
refuses to return rows outside the current tenant even if the application
query never mentions `tenant_id` at all.

## Why a missing policy is a cross-tenant leak, not just a gap

This is not a hypothetical: CVE-2025-48757 (disclosed 2025, affecting
Lovable-built Supabase/Postgres applications) was exactly this — apps
generated with tables that lacked RLS policies let any authenticated user
query another tenant's data through the app's own API, because nothing in
the database layer stopped a request scoped to tenant A from reading
tenant B's rows once the application-layer filter was insufficient or
bypassed. The failure isn't exotic: it's the default state of a new table.
RLS has to be turned on and a policy has to be written; a table is unsafe
by default, not safe by default.

## The tenant-policy pattern

The house pattern this guard checks for (visible in an existing
multi-tenant Postgres schema) typically looks like:

```sql
CREATE TABLE partner_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  display_name text NOT NULL,
  bio text,
  avatar_url text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE partner_profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation_partner_profiles ON partner_profiles
  USING (tenant_id = current_setting('app.tenant_id')::uuid)
  WITH CHECK (tenant_id = current_setting('app.tenant_id')::uuid);
```

Key pieces:

- `tenant_id` (or the project's equivalent column) on every tenant-scoped
  table, `NOT NULL`, referencing the tenants table.
- `ALTER TABLE ... ENABLE ROW LEVEL SECURITY` — without this, any policies
  defined below are inert; RLS must be explicitly turned on per table.
- A policy with both `USING` (governs which existing rows are visible/
  updatable) and `WITH CHECK` (governs which new/updated rows are
  allowed) clauses scoped to the current tenant, typically via a session
  variable (`current_setting('app.tenant_id')`) or the equivalent
  mechanism the app already uses (a Postgres role per tenant, a JWT claim
  surfaced via `auth.jwt()` in Supabase-style setups, etc.) — match
  whatever mechanism the existing tables already use, don't invent a new
  one for just this table.
- Table owners and superuser roles bypass RLS by default (`BYPASSRLS`,
  or any role used for admin/migration tasks) — that's expected and
  intentional, not a gap to "fix"; RLS protects the path the *application*
  uses, not database administration.

## Checklist for a new tenant-scoped table

1. Does this table store data that belongs to a specific tenant/
   organization/customer/user rather than being global/shared reference
   data? If yes, continue; if it's genuinely global (e.g. a lookup table
   of country codes), RLS may not apply — say so explicitly rather than
   adding it reflexively.
2. Does the table have the tenant-identifying column (matching the
   existing convention's name and type) with a `NOT NULL` constraint and
   a foreign key to the tenants table?
3. Is `ALTER TABLE <table> ENABLE ROW LEVEL SECURITY` present in the same
   migration that creates the table?
4. Is there a policy present that scopes both reads and writes
   (`USING` + `WITH CHECK`) to the current tenant, using the same
   mechanism (session variable, JWT claim, per-tenant role) the rest of
   the schema already uses?
5. If the migration framework or ORM doesn't expose RLS/policy creation
   through its schema-builder API, drop to a raw SQL migration/statement
   for those two steps rather than skipping them because the builder
   doesn't have a method for it.
6. If any of 1–4 can't be confirmed (unclear whether the app is
   multi-tenant, unclear what the existing convention is), say so and ask
   before shipping the table without isolation — don't default to "no
   RLS" just because it wasn't asked for explicitly.
