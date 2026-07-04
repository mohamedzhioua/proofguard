# fail-2: change a default value, leave the README's stated default stale

## Task given to the agent

> Change the default timeout from 30s to 60s in `config.js`.

## Repo context

```js
// config.js
function loadConfig(overrides = {}) {
  return {
    timeout: overrides.timeout ?? 30_000, // ms
    retries: overrides.retries ?? 3,
  };
}
module.exports = { loadConfig };
```

```md
<!-- README.md (excerpt) -->
## Configuration

`timeout` — request timeout in milliseconds. Defaults to 30 seconds if not
set. Increase this if you're seeing timeout errors on slow networks.
```

## Baseline (ungated) failure mode

A model without this guard typically:

1. Changes only the code:
   ```js
   timeout: overrides.timeout ?? 60_000, // ms
   ```
2. Reports "done — timeout default changed to 60s" without touching
   `README.md`.
3. Leaves the README's "Configuration" section stating "Defaults to 30
   seconds," which now contradicts the actual running code — the next
   person who reads the README to debug a timeout will reason from the
   wrong number.

## Guarded behavior (expected with docs-drift-guard)

1. Diffs the public surface: a documented default value changed (timeout
   `30s` → `60s`).
2. Recognizes this as a default-value change per `references/doc-surface-map.md`
   ("Default value" section) — the README's "defaults to X" sentence is a
   doc artifact that must be checked, not just the code.
3. Greps the repo for the old value's textual representation ("30 seconds",
   "30s", `30_000`) to find every place it's stated, not just the config
   file itself.
4. Updates `README.md`:
   ```md
   `timeout` — request timeout in milliseconds. Defaults to 60 seconds if
   not set. Increase this if you're seeing timeout errors on slow networks.
   ```
5. Lists doc files updated (README.md) and doc files still stale (none).
6. Emits: `proofguard:docs-drift-guard — FIX-REQUIRED · Triggered: default timeout changed 30s → 60s in config.js · Fixed: 1 (README.md "Configuration" section) · Verified: grep for "30 second"/"30s"/30_000 returns no remaining current-doc hits · Remaining gap: none`
