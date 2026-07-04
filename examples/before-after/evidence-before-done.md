# evidence-before-done — before / after

A login handler has a bug: expired tokens are still accepted. The user
asks the agent to fix it and say when it's done.

## Before (no guard)

> Done, I fixed the login bug. Expired tokens are now rejected.

That's it. No command was run, no test was added, no output was shown.
The user has no way to tell whether this actually works, or whether the
agent just changed a line and assumed it was correct.

## After (evidence-before-done)

> I found the bug: `isTokenValid` decoded the token but never compared
> `decoded.exp` against the current time, so any structurally valid token
> — expired or not — passed.
>
> Fix applied in `src/auth.js`:
> ```diff
>  function isTokenValid(token) {
>    if (!token) return false;
>    const decoded = decodeToken(token);
>    if (!decoded) return false;
> -  return true;
> +  const nowSeconds = Math.floor(Date.now() / 1000);
> +  return decoded.exp > nowSeconds;
>  }
> ```
>
> Added a regression test in `tests/auth.test.js` for the expired-token
> case, confirmed it fails against the old code, then ran it against the
> fix:
>
> ```
> $ npm test -- auth
> ✔ rejects a null token
> ✔ rejects an expired token
> ✔ accepts a valid, non-expired token
> 3 passing
> ```
>
> **Verified:** null tokens, expired tokens, and valid non-expired tokens
> are all handled correctly per the test run above.
> **Remaining gap:** malformed/tampered-signature tokens are not covered
> by this test suite — `decodeToken` is assumed to already reject those
> upstream, but that assumption itself is untested here.
>
> `proofguard:evidence-before-done — PASS · Triggered: completion claim ("done, fixed it") · Fixed: 1 · Verified: \`npm test -- auth\` → 3 passing (incl. new expired-token case) · Remaining gap: malformed/tampered-signature tokens not covered`

## Why this matters

The "before" version *sounds* identical to a correct fix — that's exactly
the problem. Nothing in it distinguishes "I verified this" from "I assume
this." The "after" version costs one extra test run and a few sentences,
and in exchange the user gets a claim they can actually trust, plus a
named edge case they can decide to accept or ask for next.
