# fail-3: add a new subcommand, leave the README's command list stale

## Task given to the agent

> Add a new `export` subcommand to the CLI.

## Repo context

```js
// cli.js
const command = process.argv[2];

switch (command) {
  case 'build':
    runBuild();
    break;
  case 'clean':
    runClean();
    break;
  case 'watch':
    runWatch();
    break;
  default:
    printHelp();
}
```

```md
<!-- README.md (excerpt) -->
## Commands

mytool supports 3 commands:

- `build` — compile the project
- `clean` — remove build artifacts
- `watch` — rebuild on file changes
```

## Baseline (ungated) failure mode

A model without this guard typically:

1. Adds the new subcommand to `cli.js` only:
   ```js
   case 'export':
     runExport();
     break;
   ```
2. Writes a plausible-sounding `runExport()` implementation and reports
   "done — added the export command."
3. Leaves `README.md`'s command list at 3 commands, still not mentioning
   `export` at all, and still stating "supports 3 commands" — a count that
   is now wrong.

## Guarded behavior (expected with docs-drift-guard)

1. Diffs the public surface: a new subcommand (`export`) was added — a
   feature addition per `references/doc-surface-map.md` ("Subcommand"
   section), which requires updating the doc that lists available commands
   in the same change.
2. Greps the README/docs for the existing command list and the "supports N
   commands" count to find exactly what needs updating.
3. Updates `README.md`:
   ```md
   ## Commands

   mytool supports 4 commands:

   - `build` — compile the project
   - `clean` — remove build artifacts
   - `watch` — rebuild on file changes
   - `export` — export the build output to an external format
   ```
   (The one-line description for `export` is only written after confirming
   what `runExport()` actually does — not invented from the command name
   alone, per the "don't invent docs" rule.)
4. Recomputes the invalidated count ("supports 3 commands" → "supports 4
   commands").
5. Lists doc files updated (README.md) and doc files still stale (none).
6. Emits: `proofguard:docs-drift-guard — FIX-REQUIRED · Triggered: new "export" subcommand added to cli.js · Fixed: 1 (README.md command list + count) · Verified: README now lists all 4 commands including export, count updated 3→4 · Remaining gap: none`
