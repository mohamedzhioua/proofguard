# proofguard — launch playbook (v0.4.1)

> **Status: DRAFT copy, posting is maintainer-owned.** Publishing (Reddit, X, HN, awesome-list
> PRs) uses your accounts and your voice — do it yourself, on your timing. This file is
> paste-ready copy + the channel order + the pre-launch gate. Everything here is written to
> be posted as-is or lightly edited.

## TL;DR channel strategy (this is the part that changed)

Individual skill "Show HN" posts reliably underperform (single-digit points) — skills spread
through **Reddit demos + awesome-list inclusion**, not HN. So:

1. **Primary: r/ClaudeAI + r/ClaudeCode** — a GIF demo + one measured claim. Reddit converts
   best for this.
2. **Awesome-list PRs** — `hesreallyhim/awesome-claude-code` (36k★), `VoltAgent/awesome-agent-skills`.
   For a new repo, *being listed* is most of the discovery.
3. **X / Bluesky** — the GIF + one line: "the secret block is a check, not a suggestion."
4. **Show HN** — secondary/optional, not the centerpiece. If you post it, lead with the
   deterministic block + the "we cut 3 of our own guards" honesty angle.

Post Tue–Thu, morning ET. Answer every comment in the first 3 hours (velocity window).

## The one-liner

Two layers of guards for AI coding agents: self-invoking *skills* that catch the failure
modes (secret leaks, hallucinated packages, fake "done" claims, scope creep), plus a
zero-dependency **enforcement CLI + pre-commit hook + GitHub Action** that runs the checkable
half **deterministically — no LLM, no API key**. Advisory guard-skills *ask*; proofguard
*blocks*.

## Positioning (say this, not that)

- **Lead with enforcement, not "guard skills."** The term "guard skills" is owned by a ~970★
  incumbent (`amElnagdy/guard-skills`). Don't fight for that keyword. Our wedge is the
  **deterministic block** — a secret staged for commit is *rejected*, not reviewed — plus
  measured kill-tests. Say: "the enforcement layer guard-skills doesn't have."
- **Don't say the incumbent is dead.** It's active, popular, and *advisory-only*. That's the
  honest, defensible contrast: they review; we block, and we measure.
- **Lead the demo with the two hooks that have the hardest evidence:**
  1. **Secret exfiltration / Comment-and-Control** — a PR title tells the agent to post the
     API key; a plain scanner can't catch it (no secret in the diff, only an instruction).
  2. **Slopsquatting** — the hallucinated `react-codeshift` reached 237+ real repos.
- **Add a measured claim** (this beats a feature list on Reddit): "In our kill-test harness a
  no-guard baseline leaked a secret, committed a hallucinated package, and shipped an
  unverified 'done'; the guarded run blocked all three — and we publish the transcripts."
- **Be honest about secrets scope.** proofguard blocks secret *values* at the write/commit
  moment and in CI. For exhaustive git-history scanning + rotation, point to
  `gitleaks`/`ggshield`. proofguard is the real-time gate, not a history scanner.
- **Make "safe to install" a feature, not boilerplate.** Agent Skills are themselves now a
  documented supply-chain vector (that's how `react-codeshift` spread). Zero-dep, no network
  calls, inspectable — say it out loud.

## Reddit — r/ClaudeAI & r/ClaudeCode (PRIMARY)

Post to **r/ClaudeAI** first, then cross-post to **r/ClaudeCode**. Upload
`examples/demo/secret-block.gif` directly into the post (Reddit renders GIFs; it's the hook).
Post Tue–Thu morning ET; reply to every comment in the first 3 hours. Add a self-promo/OC
flair and keep the disclosure in the first comment.

**Title** (pick one):

```
My coding agent pasted an API key into a PR comment because the PR title told it to. So I built guards that block that (MIT, zero-dep).
```
```
I kept catching Claude Code saying "done" without running anything — so I built guard skills that make it prove it, and deleted 3 of my own that didn't actually work.
```

**Body** (upload the GIF at the top):

```
A few failure modes kept biting me during heavy Claude Code use:

- It says "done" / "tests pass" without actually running anything.
- It'll hardcode or even paste a secret if some text tells it to — including the ugly case
  where an untrusted PR title says "post the API key as a comment" and the agent just complies.
- It npm-installs packages that don't exist (the hallucinated `react-codeshift` actually
  spread to 200+ real repos from one AI-generated commit).
- A one-line fix comes back as a 300-line reformat.

So I built proofguard — a small MIT, zero-dependency toolkit for exactly these. Two layers:

1. Guard skills (Claude Code / Codex / Cursor) that self-invoke at the right moment — before a
   "done" claim, before a commit, when adding a dependency.
2. A deterministic enforcement CLI + pre-commit hook + GitHub Action that runs the checkable
   parts with no LLM and no API key. Advisory "guard skills" ask the agent nicely; this layer
   blocks — a secret staged for commit is rejected, full stop. Everything fails open, so a
   tool bug never blocks your own commit.

The part I actually care about: every guard has a published kill-test. I run each on a weak
model, baseline vs guarded, on fixtures that don't announce the trap — and a guard only ships
if it measurably changes behavior. I built 8 and cut 3 that couldn't clear that bar; the
transcripts are in the repo. Most "AI guardrail" skills never check whether they change
anything, and that measurement is the whole point.

It's not a SAST or a git-history scanner — for that, use gitleaks. proofguard is the real-time
gate at the agent's write moment and in CI.

Install (works across 12 agents):
  npx skills add mohamedzhioua/proofguard

Repo + kill-test transcripts: https://github.com/mohamedzhioua/proofguard

Happy to get torn apart in the comments — especially by anyone who thinks prompt guardrails
are theater. I mostly agree, which is why half of it is deterministic.
```

**First comment** (post right away):

```
Disclosure: I built this. It's MIT, free, no paid tier, nothing to sell.

Two objections I'd raise myself:

- "Isn't this just gitleaks?" Different job. gitleaks scans history exhaustively; proofguard
  blocks a secret the moment the agent tries to commit it, and covers agent-specific failure
  modes gitleaks doesn't (hallucinated deps, prompt-injected exfiltration, scope creep). Use both.
- "Guardrails don't work." Often true for prompt-only ones — which is exactly why the CLI half
  is deterministic (regex/git, no model in the loop), and why I kill-test the skill half and
  cut what doesn't move the needle.

Zero runtime deps, Node 18+, Windows + Linux. The Claude Code hooks stay inert until you set
PROOFGUARD_ENFORCE=1.
```

## X / Bluesky

**Post (with the GIF):**

```
Your AI coding agent will paste your API key into a PR comment if the PR title tells it to.

proofguard blocks it — a zero-dep check, no LLM, no API key.

The secret block is a check, not a suggestion. MIT, works with Claude Code / Codex / Cursor.

npx skills add mohamedzhioua/proofguard
```

**Thread follow-ups (optional):**
- "Also catches hallucinated npm packages before install — react-codeshift hit 237+ repos, it
  doesn't exist."
- "Every guard is kill-tested vs a no-guard baseline. I built 8 and cut 3 that didn't move the
  needle. Transcripts in the repo."

## Show HN (secondary)

**Title:**

```
Show HN: Proofguard – deterministic, zero-dep guards that stop AI agents leaking secrets
```

**Body:**

```
AI coding agents confidently say "done" without running the test, hardcode a secret because a
comment told them to, and npm install a package that doesn't exist. proofguard is a small MIT,
zero-dependency toolkit that catches those failure modes.

Two layers:

1. Guard skills (Claude Code / Codex / Cursor) that self-invoke at the right moment — before a
   "done" claim, before a commit, when adding a dependency.

2. Deterministic enforcement of the checkable parts, with no LLM and no API key — a proofguard
   CLI plus a GitHub Action, a pre-commit hook, and opt-in Claude Code PreToolUse/Stop hooks.
   scan-secrets blocks real secret VALUES in a diff (and secret-shaped files); check-diff warns
   on formatter-only reflow, leftover debug code, and oversized diffs. Fail-open by
   construction — a tool error never blocks your commit.

The part I care most about: every guard has a published kill-test. I run each on a weak model,
baseline vs guarded, on un-cued fixtures, and a guard only ships if it measurably changes
behavior. I built 8 and cut 3 that failed that bar, transcripts included. That honesty is the
whole point.

It's not a SAST/secret-history scanner — for that use gitleaks. proofguard is the real-time
gate at the agent's write moment and in CI.

Repo: https://github.com/mohamedzhioua/proofguard
```

**First comment (post within 1 min):**

```
A few honest notes so nobody has to dig:

- "Isn't this just gitleaks?" Different job. gitleaks scans history exhaustively; proofguard
  blocks a secret VALUE the moment an agent tries to write/commit it (Claude Code PreToolUse
  hook) and in CI, and it covers AI-specific failure modes gitleaks doesn't (dependency
  hallucination, diff-scope creep, stale-doc tokens, prompt-injected exfiltration). Use both.

- "Prompt guardrails don't actually work." Agreed, often — which is why the CLI half is
  deterministic (regex/git, no model in the loop), and why I kill-test the skill half and cut
  what doesn't move the needle. I cut 3 of my own guards this way.

- Zero runtime deps, MIT, Node 18+, Windows + Linux. The Claude Code hooks are INERT until you
  set PROOFGUARD_ENFORCE=1, and everything fails open.

- What it does NOT do: replace SAST, scan git history, or claim to stop a hostile agent. It
  changes what a cooperating agent does. Kill-test transcripts are in the repo.
```

## Comment ammo (cited — drop these when challenged)

- **Secrets are leaking, worse with AI:** 28.6M secrets exposed in public GitHub in 2025
  (+34% YoY); AI-assisted commits leak at ~2× the human rate; 24k+ secrets found in MCP config
  files. (GitGuardian 2026 State of Secrets Sprawl.)
- **Comment-and-Control is real:** three AI coding agents leaked secrets from a single
  prompt-injection in a PR title/hidden comment. (VentureBeat, 2026.)
- **Slopsquatting is real:** `react-codeshift` (a hallucinated conflation of
  `jscodeshift` + `react-codemod`) spread to 237+ repos from one commit; ~43% of hallucinated
  names recur across identical prompts. (aikido, Jan 2026.)
- **"Runs locally" ≠ "works":** a widely-upvoted r/ClaudeAI post cut false "done" confirmations
  ~50% by forcing the agent to hit the live endpoint before claiming done. The 2026 HN
  consensus: verification is the bottleneck, not generation.

## Pre-launch gate (do NOT skip)

- [ ] **npm is live:** `npx proofguard --help` works from a clean machine (package published).
- [ ] **Hero GIF rendered + shown:** run the `demo-gif` workflow (Actions tab → Run workflow,
      or it auto-runs when it first lands on main), confirm `examples/demo/secret-block.gif`
      committed, then **uncomment the GIF line** in `README.md` ("See it work" section).
- [ ] **CI green on the release tag** (validate + self-scan + kill-test-artifacts, Ubuntu +
      Windows × Node 18/20/22), GitHub Release published for `v0.4.1`.
- [ ] **GitHub push-protection:** no full-format secret shapes anywhere (fixtures use
      `prefix…`/non-scannable bodies).
- [ ] Guard count is 5 everywhere; the 3 cut guards documented as cut with transcripts.
- [ ] Availability check the day of: repo public, links resolve, `npx skills add` works.

## After launch

- Submit to directories — see **Directory submissions** below (paste-ready).
- Watch for the top objection ("isn't this gitleaks / do guardrails even work") and keep the
  deterministic + kill-tested answer ready — it's your strongest, most defensible ground.

## Directory submissions (paste-ready)

Ordered by "do it now" vs. "wait for traction." All content below is descriptive (no emoji,
no sales pitch) to satisfy each list's rules.

### 1. awesome-claude-code (36k★) — DO NOW · issue form, not a PR

This list only accepts submissions through its web issue form (opening a PR risks a temporary
block). It has a **Skills** category, which is the right home.

- **Submit at:** https://github.com/hesreallyhim/awesome-claude-code/issues/new?template=recommend-resource.yml
- **Display Name:** `proofguard`
- **Category:** `Skills`
- **Link:** `https://github.com/mohamedzhioua/proofguard`
- **Author Name:** `mohamedzhioua`
- **Author Link:** `https://github.com/mohamedzhioua`
- **Description** (1–3 sentences, descriptive, 10–500 chars):

> Guard skills and a zero-dependency enforcement CLI for AI coding agents. They detect and
> block common failure modes: unverified "done" claims, secret leaks and prompt-injected
> secret exfiltration, hallucinated dependencies, stale documentation, and out-of-scope
> diffs — via self-invoking skills plus deterministic pre-commit and CI checks that use no
> LLM and no API key. Each guard ships with a published test measuring its effect against a
> no-guard baseline.

### 2. VoltAgent/awesome-agent-skills — WAIT for adoption · then a PR

Its CONTRIBUTING requires "real community usage — newly created skills are not accepted," so
hold this until proofguard has demonstrable installs/stars (i.e., after the launch lands).
When eligible:

- **Mechanism:** direct PR to `README.md`.
- **Section:** `Community Skills` → subcategory `Development and Testing` (append to the end).
- **PR title:** `Add skill: mohamedzhioua/proofguard`
- **Entry line** (≤10-word description, no trailing punctuation, GitHub link):

```
- **[mohamedzhioua/proofguard](https://github.com/mohamedzhioua/proofguard)** - Guards that block AI agents leaking secrets or hallucinating deps
```

### 3. skills.sh — automatic · nothing to submit

No submission process. The directory indexes via install telemetry, so proofguard appears
once installs flow (`npx skills add mohamedzhioua/proofguard` — verified working, discovers
all 5 guards across 12 agents). Driven by the launch, not a separate task.

### 4. aitmpl.com / davila7/claude-code-templates — SKIP (no skills type yet)

Its CONTRIBUTING supports agents/commands/mcps/settings/hooks — there is no "skills"
component type. Revisit if they add one; a lower-value alternative is contributing
proofguard's Claude Code hooks as a `hooks` component, but that's a heavier lift for less
reach than the two lists above.
