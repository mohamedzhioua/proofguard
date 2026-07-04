# proofguard GitHub Action

Run [proofguard](https://github.com/mohamedzhioua/proofguard)'s deterministic,
zero-dependency guard checks (secret scanning, diff hygiene) in CI. No LLM, no
API key, no network calls beyond checking out your code.

## Usage

```yaml
name: proofguard

on:
  pull_request:
  push:
    branches: [main]

permissions:
  contents: read

jobs:
  proofguard:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0 # needed so the PR base...head range is resolvable

      - uses: mohamedzhioua/proofguard/.github/actions/proofguard@v0.2.0
        with:
          command: check
```

On `pull_request` events the action automatically scans the PR's
`base...head` range. On other events (`push`, `workflow_dispatch`, etc.) it
falls back to scanning the working tree vs `HEAD`. Findings are reported as
native `::error`/`::warning` annotations on the changed lines.

## Inputs

| Input     | Default | Description                                                                            |
| --------- | ------- | ---------------------------------------------------------------------------------------- |
| `command` | `check` | `scan-secrets`, `check-diff`, or `check` (both, aggregated).                              |
| `range`   | _(auto)_ | Explicit commit range, e.g. `${{ github.event.pull_request.base.sha }}...${{ github.sha }}`. Overrides the automatic PR-range detection. |
| `args`    | _(none)_ | Extra CLI flags passed through verbatim, e.g. `--json --strict`.                          |

## Exit behavior

- A block-tier finding (exit `1`) fails the step.
- A tool/usage error (exit `2` — e.g. proofguard couldn't run) is reported as
  a `::warning` and does **not** fail the build. proofguard is fail-open by
  design: it should never be the reason your CI goes red for a reason
  unrelated to your change.

## Pinning

Reference a tagged release (`@v0.2.0`) rather than `@main`, so an update to
proofguard's guards can't silently change what blocks your build.
