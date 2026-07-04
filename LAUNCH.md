# proofguard — launch playbook (v0.2.0)

> **Status: DRAFT, not published.** Publishing (Show HN, Reddit, X) is a maintainer
> action behind an explicit go. This file is paste-ready copy + a checklist. Do the
> 48h spike Tue–Thu, 9am–12pm ET (GitHub Trending rewards velocity; ~92% of the star
> effect lands in the first 48h).

## The one-liner

Kill-tested guard skills that make AI coding agents prove their work is done — now
with **deterministic, zero-dependency enforcement** (a CLI + GitHub Action +
pre-commit hook + Claude Code hooks) that runs the checkable parts with **no LLM and
no API key**.

## Positioning (say this, not that)

- **Say:** proofguard adds *deterministic enforcement* to the guard-skills idea — the
  secret block is a check, not a suggestion — and every guard ships with a published
  kill-test proving it changes a weak model's behavior.
- **Don't say** the incumbent (`amElnagdy/guard-skills`) is abandoned. It's active and
  popular; it's *advisory* (prompt-only). Our wedge is enforcement + measured evidence,
  not "they're dead."
- **Be honest about secrets:** proofguard blocks secret *values* at the agent's write
  moment and in CI. For exhaustive git-history scanning + rotation, point people at
  `gitleaks`/`ggshield` — proofguard is the real-time gate, not a history scanner.
- **The sharpest differentiator** (lead with it in comments): the public record shows
  advisory skills often don't move a model's behavior. proofguard *measures* the delta
  on a weak baseline and **cuts guards that don't clear the bar** — we retired
  `test-quality-guard` after it failed the kill-test twice, and we publish the transcripts.

## Show HN

**Title** (plain, technical, no superlatives):

```
Show HN: Proofguard – deterministic, zero-dep guards that stop AI agents leaking secrets
```

Alternates (pick per audience):
- `Show HN: Proofguard – kill-tested guard skills for AI coding agents, now with CI enforcement`
- `Show HN: Block AI coding agents from committing secrets (zero-dep, no API key)`

**Body:**

```
AI coding agents confidently say "done" without running the test, hardcode a
secret because a comment told them to, and turn a one-line fix into a 300-line
refactor. proofguard is a small MIT, zero-dependency toolkit that catches those
failure modes.

Two layers:

1. Guard skills (Claude Code / Codex / Cursor) that self-invoke at the right
   moment — before a "done" claim, before a commit, when adding a dependency.

2. New in 0.2.0: deterministic enforcement of the checkable parts, with no LLM
   and no API key — one `proofguard` CLI plus a GitHub Action, a pre-commit hook,
   and opt-in Claude Code PreToolUse/Stop hooks. `proofguard scan-secrets` blocks
   real secret VALUES in a diff (and secret-shaped files); `check-diff` warns on
   formatter-only reflow, leftover debug code, and oversized diffs. Everything is
   fail-open by construction — a tool error never blocks your commit.

The part I care most about: every guard has a *published kill-test*. We run each
one on a weak model, baseline vs guarded, on un-cued fixtures, and a guard only
ships if it measurably changes behavior. One guard (test-quality-guard) failed
that bar twice, so we cut it and published the transcripts. That honesty is the
whole point.

It's not a SAST/secret-history scanner — for that use gitleaks. proofguard is the
real-time gate at the agent's write moment and in CI.

Repo: https://github.com/mohamedzhioua/proofguard
```

**First comment (post immediately, pre-empts the top objections):**

```
A few honest notes so nobody has to dig:

- "Isn't this just gitleaks?" No — different job. gitleaks scans history
  exhaustively; proofguard blocks a secret VALUE the moment an agent tries to
  write/commit it (Claude Code PreToolUse hook) and in CI, and it also covers
  AI-specific failure modes gitleaks doesn't (dependency hallucination coming,
  diff-scope creep, stale-doc tokens). Use both.

- "Prompt guardrails don't actually work." Agreed, often — which is why the CLI
  half is deterministic (regex/git, no model in the loop), and why we kill-test
  the skill half and cut what doesn't move the needle.

- Zero runtime deps, MIT, Node 18+, Windows + Linux. The Claude Code hooks are
  INERT until you set PROOFGUARD_ENFORCE=1, and everything fails open.

- What it does NOT do: replace SAST, scan git history, or claim to stop a hostile
  agent. It changes what a cooperating agent does. Details + the kill-test
  transcripts are in the repo.

Happy to answer anything.
```

## 48h channel checklist

- [ ] **Render the hero GIF**: `vhs examples/demo/secret-block.tape` → `examples/demo/secret-block.gif`; put it above the fold in README (replaces the text transcript).
- [ ] **Verify availability/links** the day of: repo public, CI green on the release tag, GitHub Release published.
- [ ] **Show HN** (Tue–Thu 9–12 ET), title above, body above, first comment within 1 min.
- [ ] **r/ClaudeAI** + **r/ExperiencedDevs** — lead with the GIF + the "we cut a guard that failed the bar" angle (Reddit converts better than HN for OSS).
- [ ] **X/Bluesky** — the GIF + one line: "the secret block is a check, not a suggestion."
- [ ] Respond to every comment in the first 3 hours (velocity window).
- [ ] After: pursue awesome-list + community-marketplace inclusion (VoltAgent, Composio, travisvn).

## Pre-launch gate (do NOT skip)

- [ ] GitHub push-protection: confirm no full-format secret shapes anywhere (fixtures use `prefix…`/non-scannable bodies).
- [ ] `node scripts/validate-skills.mjs` + `node scripts/cli-selftest.mjs` green on the tagged SHA in CI (Ubuntu + Windows × Node 18/20/22).
- [ ] Guard count is 5 everywhere; test-quality-guard documented as retired.
- [ ] README hero GIF present; FAQ no longer says blocking mode is "on the roadmap".
