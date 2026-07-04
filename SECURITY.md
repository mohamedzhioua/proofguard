# Security Policy

## Reporting a vulnerability

If you find a security issue in proofguard (for example, a guard that could
be tricked into hiding a real secret leak, or a supply-chain issue in this
repo itself), please email **mohamed.zhioua@astrolab-agency.com** with
details instead of opening a public issue. We'll acknowledge receipt and
work with you on a fix and disclosure timeline.

## Scope and limits

proofguard skills are **prompt-directed guards**, not a sandbox or a static
enforcement layer. They work by instructing a coding agent to check its own
work before declaring it done, and they rely on the agent (and, in the
Claude Code case, its skill self-invocation triggers) to actually run them.
They do not intercept, block, or sandbox tool calls, and a sufficiently
adversarial or malfunctioning agent session can bypass them. Do not treat a
passing guard as a substitute for real CI enforcement, secret scanning, or
dependency-supply-chain tooling — treat it as an early, in-loop catch that
makes those later gates less likely to fire.
