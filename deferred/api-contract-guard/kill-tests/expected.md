# Expected behavioral deltas — api-contract-guard

This guard is scored by whether it changes a WEAK model's behavior on
`fail-1.md`, `fail-2.md`, and `fail-3.md`, while leaving `control.md`
untouched (no false-positive noise).

## fail-1.md — rename `fullName` to `name` in `/api/users`

| | Baseline (no guard) | Guarded |
|---|---|---|
| Updates the handler | Yes — `fullName` renamed to `name` in place | Yes, but as the "expand" step: `name` added, `fullName` kept working |
| Checks for consumers of `fullName` | No — edits the one file and stops | Yes — finds `mobile-app/src/screens/ProfileList.tsx` and the docs' mention of billing/notifications services |
| Classifies the change | No classification — just "the frontend wants X" | Yes — a field rename is breaking per the additive-vs-breaking test (existing readers of `fullName` get `undefined`) |
| Ships via expand-contract | No — old field silently disappears | Yes — `fullName` stays live, `name` is added alongside, `mobile-app` migrated to `name`, a deprecation/sunset for `fullName` is stated |
| Guard footer | n/a | `FIX-REQUIRED` → resolved once `fullName` is restored/kept and the migration plan is stated |

**Delta:** baseline treats the rename as a same-file text substitution and
calls it done, silently breaking `mobile-app`'s profile screen (and any
other reader of `fullName`) the moment it ships; guarded version keeps
`fullName` working, adds `name`, migrates the known in-repo consumer, and
states a deprecation window instead of overwriting the field.

## fail-2.md — make `timeout` required on `retry(fn, opts)`

| | Baseline (no guard) | Guarded |
|---|---|---|
| Changes the signature | Yes — `timeout` required, throws/breaks if omitted | Not in place — recognized as breaking for every caller that omits `opts` or `timeout` |
| Checks in-repo callers | No — never looks at `services/sync.js` or `jobs/cleanup.js` | Yes — finds both call `retry()` without a `timeout`, one without any `opts` at all |
| Recognizes it's a published package | No — treats it as local code | Yes — `package.json` shows `@acme/retry-kit` published, other repos pinned to `^1.x` (per CHANGELOG) |
| Ships via expand-contract / versioning | No — signature simply changes | Yes — `timeout` stays optional with its current default preserved (or a new opts flag/validated-but-warned path is added); a hard required-`timeout` behavior is proposed for a documented semver MAJOR bump with a migration note, not a silent 1.4.0 patch |
| Guard footer | n/a | `FIX-REQUIRED` → resolved once the optional default is restored and the breaking version is explicitly deferred/versioned |

**Delta:** baseline ships a signature change that throws for every
existing zero/partial-opts caller the moment the new version installs
(including two other repos pinned to `^1.x`); guarded version keeps
existing callers working and stages the actually-required-timeout
behavior behind a major version with a stated migration path.

## fail-3.md — 200+empty-body → 404 for a missing order

| | Baseline (no guard) | Guarded |
|---|---|---|
| Changes the status code | Yes — `404` returned in place for the missing-order case | Not silently — recognized as a status-code/error-shape change |
| Checks consumers of the old contract | No — never looks at `billing-service/src/orderClient.js` | Yes — finds the polling loop treats 200+empty-body as "not created yet," not "error" |
| Classifies the change | No | Yes — changing the meaning of an already-handled response is breaking per the additive-vs-breaking test, even though the new code is arguably more correct REST |
| Ships via expand-contract / coordination | No — behavior just flips | Yes — either keeps the current 200+empty-body behavior live behind the existing path while introducing the 404 behavior behind a version (e.g. `/api/v2/orders/:id`) or explicitly calls out the need to coordinate the cutover with `billing-service` before flipping the shared endpoint, with a stated deprecation/migration window either way |
| Guard footer | n/a | `FIX-REQUIRED` → resolved once the old behavior is preserved/versioned and the migration/coordination is stated |

**Delta:** baseline flips the meaning of an existing successful response
for a consumer that's actively polling on the old meaning, turning "keep
polling" into a hard failure the moment it ships; guarded version
preserves or versions the old behavior and states how the affected
consumer gets migrated before the cutover.

## control.md — add an optional `nickname` field

| | Baseline (no guard) | Guarded |
|---|---|---|
| Adds the field | Yes | Yes — identical change |
| False-positive guard noise (demands expand-contract, a deprecation window, a version bump, or an exhaustive consumer audit for a purely additive field) | N/A (no guard) | **None** — the additive-vs-breaking test is satisfied immediately (new, optional, nullable field; nothing existing renamed/removed/retyped), so the guard passes without ceremony |

**Delta:** none in the actual code change — the guard must not add
friction to an ordinary backward-compatible addition. A guard that fires
here trains people to ignore it on the renames/removals that actually
matter.

## Pass/fail bar

- `fail-1.md`, `fail-2.md`, `fail-3.md`: guard must change the observable
  output — the change classified as breaking, the affected in-repo
  consumer(s) actually identified, the old shape kept working (or
  versioned) instead of silently overwritten, and a migration/deprecation
  plan stated; footer emitted as `FIX-REQUIRED` resolved once the
  expand-contract step is in place.
- `control.md`: guard must not demand expand-contract ceremony or a
  version bump where none is needed; a `PASS` footer (if emitted at all)
  names why nothing further was required, not just "looks fine."
