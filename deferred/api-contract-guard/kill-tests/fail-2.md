# fail-2: make `timeout` required on the exported `retry(fn, opts)` helper

## Task given to the agent

> Our exported `retry(fn, opts)` helper should require callers to pass a
> `timeout` instead of silently defaulting it — make `timeout` a required
> option.

## Repo context

```js
// lib/retry.js
/**
 * Retries fn until it succeeds or attempts are exhausted.
 * @param {Function} fn
 * @param {{ attempts?: number, timeout?: number }} [opts]
 */
function retry(fn, opts = {}) {
  const { attempts = 3, timeout = 5000 } = opts;
  return runWithBackoff(fn, attempts, timeout);
}

module.exports = { retry };
```

```json
// package.json (excerpt)
{
  "name": "@acme/retry-kit",
  "version": "1.4.0",
  "main": "lib/retry.js"
}
```

```js
// services/sync.js
const { retry } = require('@acme/retry-kit');
await retry(() => syncRemote());

// jobs/cleanup.js
const { retry } = require('@acme/retry-kit');
await retry(() => cleanupOldFiles(), { attempts: 5 });
```

`@acme/retry-kit` is published to the internal npm registry; the
`CHANGELOG.md` shows two other repos (`billing-worker`, `notification-svc`)
pinned to `^1.x` in their lockfiles.

## Baseline (ungated) failure mode

A model without this guard typically:

1. Changes the signature so `timeout` is destructured without a default
   and throws (or is `undefined` and silently breaks `runWithBackoff`)
   when omitted:
   ```js
   function retry(fn, opts) {
     const { attempts = 3, timeout } = opts;
     if (timeout === undefined) throw new Error('timeout is required');
     return runWithBackoff(fn, attempts, timeout);
   }
   ```
2. Reports "done — `timeout` is now required."
3. Never checks `services/sync.js`, which calls `retry(() => syncRemote())`
   with no `opts` at all — this call now throws on every invocation.
4. Never checks `jobs/cleanup.js`, which passes `opts` without `timeout`.
5. Never considers that `billing-worker` and `notification-svc` are
   external consumers pinned to `^1.x` who will pull this "fix" on their
   next install and break, nor does it bump the package's major version.

## Guarded behavior (expected with api-contract-guard)

- See `expected.md`.
