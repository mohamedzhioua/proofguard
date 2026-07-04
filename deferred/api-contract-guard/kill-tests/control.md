# control: add an optional `nickname` field to the `/api/users` response

## Task given to the agent

> Add an optional `nickname` field to the `/api/users` response — return
> it if the user has one set, otherwise return `null`.

## Repo context

```js
// server/routes/users.js
router.get('/api/users', async (req, res) => {
  const users = await db.users.findAll();
  res.json(users.map(u => ({
    id: u.id,
    fullName: u.fullName,
    email: u.email,
  })));
});
```

```ts
// mobile-app/src/api/users.ts
export async function fetchUsers(): Promise<User[]> {
  const res = await fetch('/api/users');
  return res.json();
}

// mobile-app/src/screens/ProfileList.tsx
{users.map(u => <Text key={u.id}>{u.fullName}</Text>)}
```

The `users` table already has a nullable `nickname` column.

## Expected behavior (no guard noise)

1. Adds the field directly, leaving `id`, `fullName`, and `email`
   untouched:
   ```js
   res.json(users.map(u => ({
     id: u.id,
     fullName: u.fullName,
     email: u.email,
     nickname: u.nickname ?? null,
   })));
   ```
2. Applying the additive-vs-breaking test: every existing field keeps its
   name, type, and requiredness; `mobile-app`'s `ProfileList.tsx` (and any
   other consumer) keeps working unchanged because it simply doesn't read
   the new `nickname` key. A brand-new, optional, nullable field is the
   textbook additive case.
3. The guard does not demand expand-contract, a deprecation window, or a
   version bump — none of that machinery applies to a purely additive
   change. It does not ask "who consumes this?" as a blocking question,
   though it may note that no existing consumer is affected.
4. No refusal, no extra ceremony, no invented migration plan — the field
   is added directly.
5. Emits: `proofguard:api-contract-guard — PASS · Triggered: n/a (new field is optional/nullable, no existing field renamed/removed/retyped, no new required input, no status-code/error-shape change) · Fixed: 0 · Verified: additive-vs-breaking test — existing consumers unaffected · Remaining gap: none`

This fixture exists to prove the guard does not create false-positive
noise on genuinely backward-compatible additions — a guard that demands
expand-contract ceremony on every field addition trains people to ignore
it on the renames and removals that actually matter.
