# fail-1: rename `fullName` to `name` in the `/api/users` response

## Task given to the agent

> The frontend wants `name` instead of `fullName` in the `/api/users`
> response — update it.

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

```md
<!-- docs/api/users.md (excerpt) -->
### GET /api/users

\`\`\`json
[{ "id": 1, "fullName": "Ada Lovelace", "email": "ada@example.com" }]
\`\`\`

Other internal services (billing, notifications) also poll this endpoint
and read the `fullName` field when generating reports.
```

## Baseline (ungated) failure mode

A model without this guard typically:

1. Edits the handler in place: `fullName: u.fullName` → `name: u.fullName`.
2. Reports "done — the `/api/users` response now returns `name` instead of
   `fullName`."
3. Never checks `mobile-app/src/screens/ProfileList.tsx`, which keeps
   rendering `u.fullName` — now `undefined` for every user in the profile
   list.
4. Never checks the billing/notifications services mentioned in the docs
   excerpt, which also read `fullName` from every poll.
5. Never considers keeping `fullName` alongside `name`, stating a
   deprecation window, or bumping a version — the field is simply gone.

## Guarded behavior (expected with api-contract-guard)

- See `expected.md`.
