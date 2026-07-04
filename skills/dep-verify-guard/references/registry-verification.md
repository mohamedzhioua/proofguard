# Registry verification

proofguard ships no network code and no API-key dependency for this
guard. Verification means using the tools already available in the
session — the package manager's own CLI, a registry's public (unauthenticated)
JSON API via whatever fetch/browse capability the agent has, or the
user's own terminal — never a hardcoded scraper or a bundled dependency
that itself needs to be verified.

If none of the tools below are reachable (no network, no shell access,
sandboxed environment), say so explicitly per SKILL.md item 6 and ask the
user to confirm the package before installing. Do not silently skip
verification and proceed.

## The stdlib-first rule

Before checking whether a package exists, check whether it's needed at
all:

- **Node.js**: does `String.prototype.padStart`/`padEnd`, `structuredClone`,
  `Array.prototype.at`, the `node:crypto`/`node:fs`/`node:path`/`node:util`
  modules, or a dependency already in the manifest cover this? Left-padding
  a string, deep-cloning an object, parsing a URL, and hashing a string all
  have stdlib answers as of modern Node — no package needed.
- **Python**: does `pathlib`, `functools`, `itertools`, `dataclasses`,
  `json`, `re`, `argparse`, or `os.environ` cover this? Many "add a
  package for X" requests (slugify, simple config parsing, basic HTTP in
  a script) are a few lines of stdlib.
- **Rust**: does `std::` (e.g. `std::collections`, `std::fs`,
  `std::time`) cover this, or does the workspace already depend on a
  crate (e.g. `serde`, `tokio`) that already exposes the needed
  capability without adding a new one?

If stdlib or an existing dependency covers the need, recommend that
instead and stop — do not proceed to registry verification for a package
that shouldn't be added in the first place.

## npm (Node.js)

- **Existence + metadata**: `npm view <name>` (or `npm view <name> --json`
  for structured output) returns version, description, maintainers,
  homepage, and dependency count. A nonexistent package returns a `404`
  / "not found" error — that error IS the signal, not a fallback to
  guessing.
- **Publish/release history**: `npm view <name> time` shows the
  `created` timestamp (registration date) and per-version publish dates
  — use this to judge "brand-new."
- **Download volume**: the npm registry's public download-counts API
  (`https://api.npmjs.org/downloads/point/last-week/<name>`) or `npm
  view <name> --json` combined with a registry download-count lookup
  gives weekly download volume — near-zero downloads on a package
  claiming to solve a common problem is a signal to flag, not a hard
  block by itself.
- **Alternative check**: `npm search <query>` surfaces what packages
  actually exist for a described need, which is also how you find the
  real package(s) a hallucinated name was likely confused with.

## PyPI (Python)

- **Existence + metadata**: the public PyPI JSON API,
  `https://pypi.org/pypi/<name>/json`, returns package info (version,
  author, release history) or a `404` if the name doesn't exist. `pip
  index versions <name>` (pip ≥ 21.2) also surfaces available versions
  from the configured index and errors clearly if the name isn't found.
- **Publish history**: the same JSON API's `releases` object lists every
  published version with upload timestamps — use the earliest timestamp
  to judge "brand-new," and the most recent to judge "abandoned."
- **Download volume**: PyPI does not expose live download counts via the
  main JSON API; use a service like pypistats.org's public API
  (`https://pypistats.org/api/packages/<name>/recent`) if download signal
  is needed, and note when it isn't checked.

## crates.io (Rust)

- **Existence + metadata**: `cargo search <name>` lists matching crates
  with a short description, or returns nothing/an unrelated list if the
  exact name doesn't exist — treat "not an exact match in the results" as
  "does not exist" rather than picking the closest-looking result. The
  public API `https://crates.io/api/v1/crates/<name>` returns crate
  metadata (including `created_at`, `downloads`) or a `404`.
- **Publish/release history and downloads**: the same crates.io API
  response includes total downloads and the most recent version's
  release date directly — no separate lookup needed.

## What "verified" means in the guard footer

A package only counts as `Verified` in the guard's Output line when at
least one of the above concrete lookups was actually performed and its
result (exists/not-found/ambiguous, plus age/downloads if checked) is
stated in the response — not when the agent asserts "I checked and it's
fine" with no lookup shown. If a lookup genuinely could not be run in
this environment, say that explicitly instead of stating a verified
result that didn't happen.
