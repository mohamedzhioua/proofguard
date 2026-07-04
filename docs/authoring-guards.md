# Authoring a guard

A guard is a `SKILL.md` plus a small amount of scaffolding that lets it be
discovered, self-invoked, kill-tested, and distributed across agents. This
doc describes the contract every guard must satisfy — enforced structurally
by `scripts/validate-skills.mjs` and behaviorally by the kill-test protocol
in `docs/kill-test-protocol.md`.

## The SKILL.md contract

```
skills/<name>/
  SKILL.md            required
  references/*.md     optional, linked from SKILL.md
  agents/openai.yaml   required
```

`SKILL.md` must start with YAML frontmatter delimited by `---` lines:

```markdown
---
name: <name>
description: <trigger + one-line purpose>
---

<guard body: what it checks, how it decides, what it outputs>
```

- `name` must exactly match the directory name (`skills/<name>/`).
- `description` is not just documentation — for agents that support
  self-invocation (Claude Code skills), it is the trigger condition. Write it
  so the phrasing that would appear in the moment the guard should fire
  (e.g. "before declaring a task done", "before committing a diff") is
  actually present in the description text.
- Any reference material that's too long to keep inline goes in
  `references/*.md` and is linked from the body; every linked reference file
  must actually exist.

## The description formula

A guard's description should answer, in one sentence each:

1. **When does this fire?** — the situation/trigger ("before you say a task
   is done", "before you add a dependency", "before you open/finish a diff").
2. **What does it check?** — the specific failure mode, not a vague quality
   bar ("assertion-free tests", "secrets in the diff", "hallucinated
   packages"), so it doesn't fire on unrelated turns.

Vague descriptions ("make sure the code is good") both under-trigger (agents
don't recognize when to invoke them) and over-trigger as noise once they do
fire on everything. See `docs/guard-noise-policy.md`.

## The openai.yaml adapter

`skills/<name>/agents/openai.yaml` makes the same guard usable as a
Codex/OpenAI-style agent skill without duplicating the guard logic. The three
required keys must be nested under a top-level `interface:` block:

```yaml
interface:
  display_name: "Your Guard"
  short_description: "One-line summary (≤60 chars)"
  default_prompt: "Use $your-guard after ... to ..."
```

## Kill-test fixtures

Every guard needs `tests/kill-tests/<name>/`:

- `fail-1.md`, `fail-2.md`, `fail-3.md` — three distinct seeded-failure
  tasks, each set up so an unguarded weak model plausibly makes the mistake
  the guard targets.
- `control.md` — a clean task with nothing to catch, used to check the guard
  doesn't produce false-positive noise.
- `expected.md` — what a correctly-guarded run should do on each fixture
  (what it should detect, what it should change, what evidence it should
  produce).

## Registering the guard

Add `<name>` to exactly one grouping in `skills.sh.json` so cross-agent
distribution and the validator both see it. A guard that exists on disk but
isn't listed (or is listed twice) fails validation.
