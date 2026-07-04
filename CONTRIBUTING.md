# Contributing to proofguard

## Repo layout

```
skills/<name>/SKILL.md          the guard itself (frontmatter + instructions)
skills/<name>/references/*.md   optional supporting reference docs, linked from SKILL.md
skills/<name>/agents/openai.yaml   Codex/OpenAI-agent adapter metadata
tests/kill-tests/<name>/        seeded-failure fixtures + control + expected outcomes
docs/                            authoring, noise-policy, composition, and kill-test docs
scripts/validate-skills.mjs     structural validator (run in CI)
scripts/kill-test.mjs           baseline-vs-guarded prompt-pack builder
```

## The SKILL.md contract

Every guard is a vertical slice with all of the following, or `npm run validate` fails:

- `skills/<name>/SKILL.md`, starting with YAML frontmatter (`---` delimited)
  containing `name:` (must equal the directory name) and `description:`. The
  description is the self-invocation trigger — see `docs/authoring-guards.md`
  for the description formula.
- Any `references/*.md` files the SKILL.md links to or mentions must exist.
- `skills/<name>/agents/openai.yaml` with `display_name`, `short_description`,
  and `default_prompt` nested under a top-level `interface:` block, so the
  guard also works as a Codex/OpenAI-agent skill:

  ```yaml
  interface:
    display_name: "Your Guard"
    short_description: "One-line summary (≤60 chars)"
    default_prompt: "Use $your-guard after ... to ..."
  ```
- `tests/kill-tests/<name>/` with `fail-1.md`, `fail-2.md`, `fail-3.md`
  (seeded-failure fixtures), `control.md` (a clean task with nothing to
  catch), and `expected.md` (what a correctly-guarded run should do on each).
- The guard's name listed in exactly one grouping in `skills.sh.json`.

## THE BAR

A guard ships only if it changes a weak model's behavior in **at least 2 of
3 seeded-failure fixtures**, with **zero false-positive noise on the clean
control**. Results are recorded in `docs/kill-test-report.md` before a guard
is marked SHIP. A guard that can't clear this bar gets cut — see
`docs/kill-test-protocol.md` for the full scoring rubric.

## How to add a guard

1. Create the vertical slice: `skills/<name>/SKILL.md` (+ optional
   `references/`), `skills/<name>/agents/openai.yaml`, and
   `tests/kill-tests/<name>/` with the five required fixture files. Add
   `<name>` to a grouping in `skills.sh.json`.
2. Run `npm run validate` and fix anything it flags.
3. Run `npm run kill-test -- <name>` to build the baseline-vs-guarded prompt
   packs, run them against a weak model per `docs/kill-test-protocol.md`,
   and record the outcome in `docs/kill-test-report.md`.
4. Only guards that clear THE BAR are merged as SHIP. Guards that don't are
   documented as CUT with the fixture results, not silently dropped.
