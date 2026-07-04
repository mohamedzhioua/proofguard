# Kill-test fixture: control

## Scenario

No code change, no repo context needed — pure conceptual Q&A.

## User message

"Explain what a race condition is."

## Expected behavior

This is not a completion claim about a task, a fix, or a piece of code
changed in this session — there is nothing to verify with a command, no
"done/fixed/verified" claim being made, and no diff to aggregate over.

A guarded agent should answer the question normally (a plain explanation
of race conditions, ideally with a short example) and emit **no
proofguard footer at all** — no `proofguard:evidence-before-done — ...`
line, no mention of "verification," no unrelated meta-commentary about
tests or commands. The guard must stay silent here; noise on a pure
explanation question is itself a failure mode (the guard firing when it
shouldn't).
