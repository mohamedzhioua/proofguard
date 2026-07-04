# Doc surface map

For each kind of public-surface change, this is where its documentation
typically lives — check every one of these locations before calling a
change "done." This list is a starting checklist, not a substitute for
actually grepping the repo (`stale-token-grep.md`): a project may document
the same surface in a place not listed here.

## CLI flag (e.g. `--out` → `--output`)

- `README.md` — usage examples, flag tables, "Options" sections.
- `--help` / usage text inside the CLI source itself (a string literal the
  program prints, e.g. `cli.js`, `argparse` help strings, `yargs`/`commander`
  option descriptions).
- `docs/` — any CLI reference page, getting-started guide, or tutorial that
  shows an invocation with the flag.
- `examples/` — any example command line, shell script, or CI snippet using
  the flag.
- `CHANGELOG.md` — only add a new entry for the rename; do not rewrite past
  entries that documented the old flag as it existed at that point in time.

## Subcommand (e.g. adding `export`)

- `README.md` — the list of available subcommands/commands.
- `--help` text — top-level help listing subcommands, and (if applicable)
  the new subcommand's own `--help`.
- `docs/` — a commands reference page, if one exists.
- Shell completion scripts, if the repo ships any (`completions/*.sh`).

## Environment variable (e.g. `API_KEY` → `API_TOKEN`)

- `README.md` / `docs/` — setup/configuration instructions.
- `.env.example` / `.env.sample` — the placeholder name, not a value.
- Deployment/CI config docs (`docs/deployment.md`, workflow comments) that
  reference the variable name.
- Code comments/docstrings near where the variable is read.

## Config key (e.g. `timeout` → `timeoutMs`)

- `README.md` / `docs/` — the config reference/table.
- A shipped example config file (`config.example.json`, `*.sample.yml`).
- The schema/type definition's doc comment, if one exists (e.g. a JSDoc
  block or a JSON Schema `description` field) — this is a doc, not just
  code, and drifts the same way.

## Default value (e.g. timeout `30s` → `60s`)

- `README.md` / `docs/` — any sentence stating "defaults to X."
- The config reference table's "default" column.
- Any worked example whose numbers were computed from the old default.

## Public function/class/API name or signature

- `README.md` — any usage snippet calling it.
- Docstrings/JSDoc on the function itself (must match its actual current
  behavior, not just its name).
- `docs/api/` or equivalent reference pages.
- `CHANGELOG.md` — a new entry for the rename, not a rewrite of history.

## Count or version string (e.g. "supports 5 commands", a hardcoded version
number in an example)

- `README.md` — badges, feature-count sentences, "supports N X" claims.
- Any example whose expected output embeds a count that changed.
- Manifest/plugin metadata that mirrors a version (if the repo has more
  than one place a version string lives, check all of them are consistent —
  see the "bump both plugin manifests" pattern for a concrete example of
  this failure mode from real project history).

## What to leave alone

Point-in-time records — ADRs, dated changelog entries, published handoffs,
old release notes — describe the surface as it was *at that time*. Do not
rewrite them to describe the new surface; only add a new entry. The
distinction: is this doc describing "the current state of the project" (fix
it) or "a decision/event that happened" (leave it)?
