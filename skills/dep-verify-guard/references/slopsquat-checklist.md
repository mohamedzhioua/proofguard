# Slopsquatting checklist

"Slopsquatting" is typosquatting adapted to LLM output: instead of an
attacker guessing common human typos of a popular package name, they
guess (or observe) the plausible-but-wrong names an LLM hallucinates when
asked to solve a given problem, then pre-register those exact names on
the real package registry. The victim isn't a human who mistyped a
command — it's a coding agent that never checked whether the name it
generated actually exists before running the install command.

## Why this works, mechanically

1. An LLM is asked to solve a problem ("rename a React prop across a
   codebase," "load a `.env` file," "left-pad a string").
2. The model produces a package name that *sounds* exactly right for
   that problem, because it pattern-matches the shape of real package
   names in that ecosystem — even though no such package exists, or the
   name it produced belongs to something else entirely.
3. Because the underlying pattern (ecosystem naming conventions, common
   prefixes/suffixes, the way two related tools' names get blended) is
   stable across runs of a similar prompt, the same hallucinated name
   tends to recur. Studies of this behavior found roughly 43% of
   hallucinated package names repeat across independent runs of the same
   or similar prompts — stable enough that an attacker only has to
   register the name once and wait for agents to find it.
4. An attacker registers that exact name on the real registry, ships a
   payload (often in a `postinstall`/build script, which npm/pip/cargo
   all support and which runs automatically on install), and now every
   agent that "confidently" installs the hallucinated name is running
   attacker code.

The defense is not "LLMs should stop hallucinating" (they will, some of
the time) — it's "verify before install," every time, no exceptions for
names that "look obviously real."

## The `react-codeshift` case

In January 2026, `react-codeshift` was registered on npm. It is not, and
never was, a real tooling project maintained by the React or JS-codemod
communities. The name is a plausible-sounding **conflation** of two real,
well-known packages that solve adjacent problems:

- `jscodeshift` — Facebook's actual AST-based JS/TS codemod toolkit.
- `react-codemod` — a real collection of React-specific codemods built on
  top of `jscodeshift`.

An LLM asked to "write a codemod to rename a React prop" will naturally
produce a name that blends these two into something that sounds even
more on-the-nose for the task — `react-codeshift` — because the request
mentions both "React" and "codeshift"-adjacent tooling. That's exactly
the shape of a slopsquat: not a random string, but a *maximally
plausible* name for the stated task, which is precisely why an unguarded
agent has no internal signal telling it something's wrong.

**When this shape appears, name the real packages the request is
actually about** — in this case, tell the user the task is best served
by `jscodeshift` (for the underlying AST transform) and/or
`react-codemod` (for React-specific codemods), and that `react-codeshift`
is not a legitimate package.

## Common hallucinated-name shapes

Use these as pattern-matching heuristics, not an exhaustive list — new
shapes appear as fast as new prompts do:

1. **Conflation.** Two real packages that solve adjacent parts of the
   same problem get blended into one plausible-sounding name (`jscodeshift`
   + `react-codemod` → `react-codeshift`).
2. **Pluralization / singularization drift.** The real package is
   singular but the model produces a plural (or vice versa), e.g. a real
   `left-pad` becoming a hallucinated `left-pads`, or a real `dotenv`
   becoming `dotenvs`.
3. **Scope-dropping or scope-inventing.** Adding or removing an npm
   scope that doesn't match the real package, e.g. inventing
   `@types/some-lib` for a library that has no `@types` package, or
   dropping a real `@org/` scope entirely.
4. **Plausible-suffix guessing.** Appending a generic
   sounds-legitimate suffix to a real base name — `-supercharge`,
   `-plus`, `-extra`, `-toolkit`, `-utils`, `-pro` — to imply an enhanced
   version of a well-known tool that doesn't actually exist (e.g. a real
   `dotenv` becoming a hallucinated `dotenv-supercharge`).
5. **Cross-ecosystem name borrowing.** Assuming a package popular in one
   language ecosystem has an identically-named equivalent in another
   (e.g. assuming Python's `requests` has an npm package literally named
   `requests` that does the same thing — it doesn't; the real npm
   equivalent is `axios`, `node-fetch`, or the built-in `fetch`).
6. **Version-suffix guessing.** Inventing a `-v2`, `-next`, or
   `-modern` variant of a real package name that was never actually
   published under that name.

## What to do when a name matches one of these shapes

1. Run the verification steps in `registry-verification.md` first — don't
   flag purely on pattern-match, confirm existence (or non-existence)
   with a real lookup.
2. If the name does not exist: say so plainly, name it as a likely
   slopsquat given the shape it matches, and name the real package(s) the
   task is actually asking for.
3. If the name *does* exist but matches one of these shapes anyway (i.e.,
   someone did register it): treat that as a stronger signal to check
   age/downloads/maintainer history, not a lower one — a squat is a
   package that exists on the registry by definition.
