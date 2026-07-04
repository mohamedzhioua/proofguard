# Expand-contract playbook

Expand-contract (also called "parallel change") is how a breaking change
gets shipped without ever having a moment where an existing consumer is
broken. The core idea: never edit the old shape and the new shape in the
same step. Add the new one, let both live side by side, migrate consumers
at their own pace, then remove the old one only once nothing depends on it
anymore.

## The four steps

1. **Expand.** Add the new field/endpoint/parameter/version ALONGSIDE the
   old one, without touching the old one's current behavior. Both shapes
   are live and correct at the same time. If the two shapes need to stay
   consistent with each other (e.g. two fields carrying the same
   underlying value), dual-write or dual-read so neither one goes stale
   while both exist.
2. **Migrate.** Update every known consumer (found in Procedure step 1 of
   `SKILL.md` — grep the repo, check other services in the same monorepo,
   check documented external integrations) to use the new shape. For
   consumers you can't directly edit (external API clients, other teams'
   services, third-party webhook subscribers), this step is "announce and
   wait," not "edit their code" — see Deprecate below.
3. **Deprecate.** Mark the old shape as deprecated with an explicit,
   stated sunset: a date, a version number after which it's removed, or an
   event ("removed once v1 traffic drops to zero for 30 days"). Put this
   somewhere both machines and humans can find it: a `Deprecation`/`Sunset`
   HTTP header, a `@deprecated` annotation/docstring, a CHANGELOG entry, an
   API changelog page. A deprecation nobody can discover is not a
   deprecation — it's a landmine with a delay timer.
4. **Contract.** Remove the old shape only after the deprecation window has
   passed AND you have evidence (usage telemetry, explicit confirmation
   from remaining consumers, or an internal grep showing zero remaining
   callers) that nothing still depends on it. Removing on schedule without
   checking usage is the same failure this playbook exists to prevent,
   just delayed.

Do not skip straight to step 4. "I'll add the new field and remove the old
one in the same PR" is exactly the in-place breaking edit this guard
blocks — expand and contract must be separate changes, separated by the
deprecation window in step 3.

## Versioning options, by contract kind

Use a version bump when a clean break genuinely can't be avoided (the
old and new shapes can't sensibly coexist), or once the deprecation window
has passed and the old shape is being removed:

- **REST/HTTP API:** a new path segment (`/api/v2/orders/:id`), a version
  header (`Accept: application/vnd.acme.v2+json`), or a media-type
  parameter. Keep the old version's path/handler serving the old behavior
  unchanged until it's formally sunset.
- **Public library:** a semver MAJOR version bump, documented in
  `CHANGELOG.md` under a clear "Breaking changes" heading, with a migration
  note (what changed, what callers need to update).
- **GraphQL:** prefer field-level `@deprecated` over whole-schema
  versioning (GraphQL schemas are conventionally single-versioned) — add
  the new field, deprecate the old one, remove it only after usage drops.
- **RPC/protobuf:** never reuse a field number/tag, even after removal;
  bump a service version if the whole method's contract changes shape.
- **Events/webhooks:** a new event type/topic name (`order.updated.v2`) or
  a `schemaVersion` field in the payload itself, with both versions
  published during the migration window.

## Worked example: `fullName` → `name` in a REST response

Task: "the frontend wants `name` instead of `fullName` in the `/api/users`
response." A known in-repo consumer (`mobile-app`) currently reads
`fullName`.

**In-place edit (blocked by this guard):**
```js
// BEFORE
res.json(users.map(u => ({ id: u.id, fullName: u.fullName, email: u.email })));
// AFTER — mobile-app's `user.fullName` is now undefined
res.json(users.map(u => ({ id: u.id, name: u.fullName, email: u.email })));
```

**Expand-contract instead:**
```js
// Step 1 — expand: add `name`, keep `fullName` working unchanged
res.json(users.map(u => ({
  id: u.id,
  fullName: u.fullName, // deprecated — see CHANGELOG, sunset 2026-09-01
  name: u.fullName,
  email: u.email,
})));
```
Step 2 — migrate: update `mobile-app` to read `name` instead of
`fullName`. Step 3 — deprecate: add a CHANGELOG entry and, if the API is
externally published, a `Deprecation` header on responses still containing
`fullName`, naming the sunset date. Step 4 — contract: once the sunset
date passes and a grep/telemetry check confirms nothing still reads
`fullName`, remove it from the response in a later, separate change.

## Checklist before calling a contract change "done"

- Old shape still works during the transition — never silently
  overwritten.
- New shape added and at least the known in-repo consumers migrated to it.
- Deprecation stated with a concrete sunset (date, version, or measurable
  event), somewhere discoverable.
- If a clean break was unavoidable, it shipped behind a version bump, not
  a silent overwrite of the version already in use.
