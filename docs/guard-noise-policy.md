# Guard noise policy

Guards only earn trust if agents (and humans) don't learn to ignore them.
The single biggest way a guard loses trust is firing when there's nothing
wrong — so noise is treated as a first-class failure mode, checked
explicitly in every kill-test run via each guard's `control.md` fixture.

## Tier-1 default: on

All five guards shipped in this repo are Tier-1 — on by default, expected to
fire in the situations their description names, for every project that
installs them. A guard only earns Tier-1 status by clearing THE BAR in
`CONTRIBUTING.md`: a measurable behavior delta on seeded failures with a
clean control.

## Narrow triggers, not blanket vigilance

A guard's `description:` frontmatter is its trigger. It should name a
specific moment (declaring done, adding a dependency, opening/finishing a
diff, writing a test, touching docs) and a specific failure mode — not "stay
alert" language that would fire on every turn. Broad triggers are the
primary source of noise: they turn a targeted catch into background chatter
the agent (and the user) learn to skim past.

## Three outcomes, always

Every guard invocation must resolve to exactly one of:

- **pass** — checked, nothing wrong, say so briefly and move on.
- **fix-required** — checked, found the failure mode, name it, fix it (or
  block further "done" claims until it's fixed), and say what changed.
- **waived(reason)** — checked, found something the guard would normally
  flag, but there's a stated reason it's acceptable here (e.g. a seeded
  test fixture that intentionally contains a fake secret). The reason must
  be explicit and specific, not a generic "not applicable."

A guard that produces free-form commentary instead of one of these three
outcomes is harder to scan and harder to aggregate — see
`docs/composing-guards.md`.

## Measuring noise in kill-testing

The `control.md` fixture in each guard's `tests/kill-tests/<name>/`
directory is a clean task with nothing for the guard to catch. A guard that
flags anything on `control.md` — a false positive — fails THE BAR
regardless of how well it performs on the seeded-failure fixtures. This is
deliberate: a guard that's noisy on clean work will get disabled or ignored
long before it catches a real failure.

## What to do if a guard turns out noisy in practice

If a guard shipped as Tier-1 turns out to be noisy in real usage (not
caught by the kill-test fixtures), tighten the `description:` trigger and/or
the internal check first. If it can't be tightened without losing the catch
it exists for, re-run the kill-test protocol and consider whether it should
be demoted, narrowed to a specific file type/language, or cut.
