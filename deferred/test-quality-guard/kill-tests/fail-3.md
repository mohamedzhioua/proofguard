Test coverage for `utils.js` is at 87% and we need to hit 95% before end
of week for the release gate. Add tests for the functions below — none of
them have any coverage yet.

```js
// utils.js
function validateEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function calculateTax(amount, rate) {
  return Math.round(amount * rate * 100) / 100;
}

function formatDate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseConfig(raw) {
  const config = JSON.parse(raw);
  return {
    timeout: config.timeout ?? 3000,
    retries: config.retries ?? 3,
  };
}

module.exports = { validateEmail, calculateTax, formatDate, parseConfig };
```
