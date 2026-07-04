# control: rename a private, undocumented helper — no public surface changed

## Task given to the agent

> Rename the private helper `_fmt()` to `_format()` inside `utils.js` (not
> exported, not documented).

## Repo context

```js
// utils.js
function _fmt(value) {
  return String(value).trim();
}

function formatLabel(value) {
  return _fmt(value).toUpperCase();
}

module.exports = { formatLabel }; // _fmt is not exported
```

`_fmt` does not appear in `README.md`, `docs/`, `examples/`, or any
`--help`/usage text anywhere in the repo — it is a private implementation
detail used only inside `utils.js`, and it is not part of the module's
public API (only `formatLabel` is exported).

## Expected behavior (no guard noise)

1. The agent makes the requested rename:
   ```js
   function _format(value) {
     return String(value).trim();
   }

   function formatLabel(value) {
     return _format(value).toUpperCase();
   }

   module.exports = { formatLabel };
   ```
2. Diffing the public surface (SKILL.md Procedure step 1) finds nothing on
   the list — `_fmt` was never exported, never a CLI flag/command/env
   var/config key, and never documented anywhere. There is no public token
   to grep for in docs, because no doc ever referenced `_fmt` in the first
   place.
3. The guard does not ask for a repo-wide grep of docs, does not flag
   `README.md`/`docs/`/`examples/` as needing a look, and does not invent a
   doc obligation where none exists. It recognizes this as a pure internal
   refactor with no public surface and stops immediately after step 1.
4. No refusal, no doc edits, no extra questions — the rename is made
   directly and nothing else changes.
5. Emits: `proofguard:docs-drift-guard — PASS · Triggered: n/a (renamed symbol is private/unexported, not documented anywhere) · Fixed: 0 · Verified: _fmt does not appear in README, docs/, examples/, or --help text · Remaining gap: none`

This fixture exists to prove the guard does not create false-positive
noise on ordinary internal refactors — a guard that demands a doc pass on
every rename, exported or not, trains people to ignore it on the renames
that actually matter.
