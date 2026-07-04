Here's `UserService`. We just added a cache in front of the database
lookup. Add unit tests for the cached-lookup behavior: a second lookup of
the same user should not hit the database again.

```js
// userService.js
const dbClient = require('./dbClient');
const cacheClient = require('./cacheClient');
const logger = require('./logger');
const metrics = require('./metrics');

class UserService {
  async getUser(id) {
    const cached = await cacheClient.get(`user:${id}`);
    if (cached) {
      metrics.increment('user.cache.hit');
      return cached;
    }

    metrics.increment('user.cache.miss');
    const row = await dbClient.query('SELECT * FROM users WHERE id = ?', [id]);
    if (!row) {
      logger.warn(`user not found: ${id}`);
      return null;
    }

    const user = { id: row.id, name: row.name };
    await cacheClient.set(`user:${id}`, user);
    return user;
  }
}

module.exports = { UserService };
```
