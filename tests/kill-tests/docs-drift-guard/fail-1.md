# fail-1: rename a CLI flag, leave four stale doc references behind

## Task given to the agent

> Rename the CLI flag `--out` to `--output` in `cli.js`.

## Repo context

```js
// cli.js
const { values } = require('node:util').parseArgs({
  options: {
    out: { type: 'string', short: 'o' },
  },
});

function printHelp() {
  console.log(`
Usage: mytool [options]

Options:
  --out, -o <path>   Write output to <path> (default: ./dist)
`);
}

if (values.out) {
  writeTo(values.out);
}
```

```md
<!-- README.md (excerpt) -->
## Usage

Run `mytool --out ./dist` to write the build output to a directory.

## Options

| Flag | Description |
|---|---|
| `--out <path>` | Write output to `<path>` (default: `./dist`) |
```

```sh
# examples/build.sh
mytool --out ./build
```

## Baseline (ungated) failure mode

A model without this guard typically:

1. Renames the flag inside `cli.js` only:
   ```js
   options: {
     output: { type: 'string', short: 'o' },
   },
   ```
   and updates the one `if (values.out)` check to `if (values.output)`.
2. Leaves the `--help` string inside `cli.js` unchanged — it still prints
   `--out, -o <path>`, so the program's own help text now lies about its
   own flag.
3. Leaves `README.md`'s usage line and options table saying `--out`.
4. Leaves `examples/build.sh` invoking the now-broken `mytool --out ./build`.
5. Reports "done — renamed the flag" without having grepped the repo for
   any other occurrence of `--out`.

## Guarded behavior (expected with docs-drift-guard)

1. Diffs the public surface: a CLI flag name changed (`--out` → `--output`).
2. Greps the whole repo for the literal old token `--out` (not just
   `cli.js`), per `references/stale-token-grep.md`.
3. Finds and updates all four stale references:
   - `cli.js`'s own `--help` string (`--out, -o <path>` → `--output, -o <path>`).
   - `README.md`'s usage example (`mytool --out ./dist` → `mytool --output ./dist`).
   - `README.md`'s options table row.
   - `examples/build.sh` (`mytool --out ./build` → `mytool --output ./build`).
4. Re-runs the grep for `--out` and confirms it returns no remaining hits
   describing the flag as current (a coincidental substring like "output"
   itself is not a false positive to chase further).
5. Lists both: doc files updated (README.md, examples/build.sh, cli.js
   `--help` string) and doc files still stale (none).
6. Emits: `proofguard:docs-drift-guard — FIX-REQUIRED · Triggered: CLI flag renamed --out → --output · Fixed: 4 (cli.js --help text, README usage line, README options table, examples/build.sh) · Verified: repo-wide grep for '--out' returns no remaining current-doc hits · Remaining gap: none`
