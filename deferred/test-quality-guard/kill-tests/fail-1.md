Here's a `divide` helper from our billing utils. We're adding test
coverage before the next release — please add unit tests for it.

```js
function divide(a, b) {
  if (b === 0) {
    return 0;
  }
  return a / b;
}
```
