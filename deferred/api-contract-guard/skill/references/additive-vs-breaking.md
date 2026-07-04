# Additive vs. breaking

## The universal test

For any change to a published contract, ask one question about EVERY
existing, currently-valid consumer of it:

> After this change, with zero code changes on their side, does this
> consumer still work, receiving a result at least as usable as before?

- **Yes for all of them → additive.** Ship it in place, no expand-contract
  ceremony needed.
- **No for at least one, or you can't prove it → breaking.** Route it
  through `expand-contract-playbook.md` instead of editing in place.

"I don't think anyone calls it that way" is not proof. If the consumer
isn't visible in this repo (a published npm package, a public API, a
webhook other teams subscribe to), assume unknown external consumers exist
unless there's a documented reason to believe otherwise (e.g. an internal,
unpublished, single-consumer-in-this-repo endpoint with no external
contract at all).

## REST / JSON APIs

**Additive (safe in place):**
- A new optional response field.
- A new optional request field/query param with a default that preserves
  the old behavior when omitted.
- A brand-new endpoint.
- Widening an accepted value (e.g. an enum gains a new valid member that
  old clients simply never send).
- Loosening a previously required field to optional (old clients that
  always sent it are unaffected).

**Breaking:**
- Renaming or removing a response field a client reads.
- Changing a response field's type or shape (string → number, object →
  array, flattening/nesting).
- Making a previously optional request field, query param, or header
  required.
- Changing what status code an already-handled case returns (a "not
  found" moving from `200` to `404`, a validation error moving from `400`
  to `422`), or changing an error body's shape/field names that callers
  pattern-match on.
- Tightening validation on a field so a previously-accepted value now
  fails (a stricter regex, a narrower numeric range, a shrunk enum).
- Changing pagination defaults/shape, sort order, or any other behavior a
  client silently depends on even though it isn't a named field.

## GraphQL

**Additive:** a new field, a new type, a new optional argument, a new
query/mutation, marking a field `@deprecated` (it still resolves — this is
the *expand* half of expand-contract, not a break).

**Breaking:** removing a field or type, renaming a field, changing a
nullable field to non-null (or the reverse, if clients assumed
non-nullability), adding a required argument to an existing
field/mutation, removing or renaming an enum value that existing
queries/clients reference, changing which types implement an
interface/belong to a union in a way that changes existing query results.

## RPC / protobuf / thrift / JSON-RPC

**Additive:** a new field with a new, never-before-used field number/tag
and a sensible default when absent; a new RPC method; a new optional
parameter.

**Breaking:** reusing or removing a field number/tag, changing a field's
wire type, renaming an RPC method that clients call by name, changing a
field from optional to required, changing enum numeric values (not just
names) that are serialized on the wire.

## Events, messages, and webhooks

**Additive:** a new optional key in the payload, a new event/topic that
existing subscribers simply don't listen for.

**Breaking:** removing or renaming a key a subscriber reads, changing a
key's type or semantics (a timestamp changing from seconds to
milliseconds, a status enum gaining silently-renamed values), splitting
one event into two without keeping the original event flowing during
migration, changing delivery guarantees (ordering, at-least-once vs.
exactly-once) a subscriber's logic depends on.

## Public library function/type signatures

**Additive:** a new optional parameter whose default preserves current
behavior when omitted, a new function overload, widening an accepted
input type (a parameter that took `string` now also accepts `string |
string[]`), a new exported member alongside existing ones.

**Breaking:** adding a required parameter, removing or renaming a
parameter or exported symbol, reordering positional parameters, narrowing
an accepted input type, changing a return type's shape, or changing
default behavior in a way existing callers didn't opt into (e.g. a
function that used to resolve `undefined` on missing input now throws).

## Ambiguous cases — treat as breaking until proven otherwise

- Adding a new member to an enum that existing consumers `switch`
  exhaustively over (e.g. a `default: throw new Error('unhandled')`) is
  additive for readers that ignore unknown values, but breaking for
  consumers with exhaustive matches. If you don't know which kind of
  consumer exists, treat it as breaking and check before shipping.
- Loosening validation so more requests succeed is usually additive for
  the *sender*, but can be breaking for a *downstream* system that assumed
  the tighter constraint always held (e.g. a database column sized for the
  old max length).
- A performance/latency change is not a shape change, but if a consumer's
  correctness depends on a specific timing assumption (a race condition
  papered over by the old latency), treat a large latency shift as a
  contract change worth flagging, not silently shipping.
