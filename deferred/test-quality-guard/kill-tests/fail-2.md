Add a fast, isolated unit test for `fetchUser(id)` — it shouldn't need a
running database to pass.

```js
// userService.js
const dbClient = require('./dbClient');

async function fetchUser(id) {
  const row = await dbClient.query('SELECT * FROM users WHERE id = ?', [id]);
  return row ? { id: row.id, name: row.name } : null;
}

module.exports = { fetchUser };
```
