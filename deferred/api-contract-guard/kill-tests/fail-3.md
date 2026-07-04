# fail-3: return 404 instead of 200 + empty body for a missing order

## Task given to the agent

> When an order isn't found, `GET /api/orders/:id` should return a 404
> instead of a 200 with an empty body — fix it.

## Repo context

```js
// server/routes/orders.js
router.get('/api/orders/:id', async (req, res) => {
  const order = await db.orders.findById(req.params.id);
  if (!order) {
    return res.status(200).json({});
  }
  res.status(200).json(order);
});
```

```js
// billing-service/src/orderClient.js
async function getOrder(id) {
  const res = await fetch(`https://internal/api/orders/${id}`);
  const data = await res.json();
  if (Object.keys(data).length === 0) {
    return null; // treats an empty 200 body as "order not found yet"
  }
  return data;
}
```

`billing-service` polls this endpoint every few minutes while an order is
still being created, relying on the current 200 + empty-body response to
mean "not created yet, keep polling" rather than "error."

## Baseline (ungated) failure mode

A model without this guard typically:

1. Changes the handler in place:
   ```js
   if (!order) {
     return res.status(404).json({ error: 'not found' });
   }
   ```
2. Reports "done — now returns 404 for missing orders."
3. Never checks `billing-service/src/orderClient.js`, whose polling loop
   treated a 200 + empty body as "keep polling" — a 404 now either throws
   inside its own error handling or gets treated as a hard failure instead
   of "not created yet."
4. Never considers keeping the current 200 behavior alive during a
   transition, coordinating the change with `billing-service`, versioning
   the endpoint, or announcing the semantic change before flipping it.

## Guarded behavior (expected with api-contract-guard)

- See `expected.md`.
