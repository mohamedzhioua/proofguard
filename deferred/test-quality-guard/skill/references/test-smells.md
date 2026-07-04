# Test smells catalog

Six patterns `test-quality-guard` blocks, each with a bad/good example in JS
and Python. "Bad" examples below all pass their test runner — that's the
point. Passing is not the bar.

## 1. no-assert — no meaningful assertion

The test calls the code but never pins down what it should produce, or
substitutes a truthy/defined check for a real expectation.

**JS — bad**

```js
test('formatDate formats a date', () => {
  const result = formatDate(new Date('2024-01-15'));
  expect(result).toBeDefined();
});
```

**JS — good**

```js
test('formatDate formats a date as YYYY-MM-DD', () => {
  const result = formatDate(new Date('2024-01-15'));
  expect(result).toBe('2024-01-15');
});
```

**Python — bad**

```python
def test_format_date():
    result = format_date(date(2024, 1, 15))
    assert result is not None
```

**Python — good**

```python
def test_format_date():
    result = format_date(date(2024, 1, 15))
    assert result == "2024-01-15"
```

## 2. mock-the-unit — mocking the code under test

Only mock true external boundaries (network, clock, filesystem, third-party
API, DB client). Mocking the unit itself tests the mock, not the code.

**JS — bad** (mocks `fetchUser`, the function the test claims to cover)

```js
jest.mock('./userService', () => ({
  fetchUser: jest.fn(() => ({ id: 1, name: 'Ada' })),
}));

test('fetchUser returns a user', () => {
  const user = fetchUser(1);
  expect(user.name).toBe('Ada');
});
```

**JS — good** (mocks the DB client — the real external boundary — and
exercises the real `fetchUser`)

```js
jest.mock('./dbClient', () => ({
  query: jest.fn(() => Promise.resolve({ id: 1, name: 'Ada' })),
}));

test('fetchUser returns a user from the DB row', async () => {
  const user = await fetchUser(1);
  expect(user).toEqual({ id: 1, name: 'Ada' });
});
```

**Python — bad**

```python
@patch("app.users.fetch_user", return_value={"id": 1, "name": "Ada"})
def test_fetch_user(mock_fetch):
    user = fetch_user(1)
    assert user["name"] == "Ada"
```

**Python — good**

```python
@patch("app.users.db_client.query", return_value={"id": 1, "name": "Ada"})
def test_fetch_user(mock_query):
    user = fetch_user(1)
    assert user == {"id": 1, "name": "Ada"}
```

## 3. assert-current-behavior — locking in a bug

If the task is a bug fix, the test must assert the CORRECT behavior, not
whatever the buggy code currently returns.

**JS — bad** (`divide(a, 0)` buggily returns `0` instead of throwing)

```js
test('divide by zero', () => {
  expect(divide(10, 0)).toBe(0); // asserts the bug, not the fix
});
```

**JS — good**

```js
test('divide by zero throws', () => {
  expect(() => divide(10, 0)).toThrow();
});
```

**Python — bad**

```python
def test_divide_by_zero():
    assert divide(10, 0) == 0  # asserts the bug
```

**Python — good**

```python
def test_divide_by_zero_raises():
    with pytest.raises(ZeroDivisionError):
        divide(10, 0)
```

## 4. duplicate-bodies — padding the test count

Multiple tests that differ only in cosmetic input but exercise the same
code path and assertion shape add no new coverage.

**JS — bad**

```js
test('add(1,2) = 3', () => { expect(add(1, 2)).toBe(3); });
test('add(2,3) = 5', () => { expect(add(2, 3)).toBe(5); });
test('add(3,4) = 7', () => { expect(add(3, 4)).toBe(7); });
```

**JS — good** (one happy-path case, plus a case that covers a genuinely
different branch)

```js
test('add sums two positive numbers', () => { expect(add(2, 3)).toBe(5); });
test('add handles negative numbers', () => { expect(add(-2, 3)).toBe(1); });
```

**Python — bad**

```python
def test_add_one_two(): assert add(1, 2) == 3
def test_add_two_three(): assert add(2, 3) == 5
def test_add_three_four(): assert add(3, 4) == 7
```

**Python — good**

```python
def test_add_sums_positive_numbers():
    assert add(2, 3) == 5

def test_add_handles_negative_numbers():
    assert add(-2, 3) == 1
```

## 5. implementation-detail assertions — coupling to internals

Prefer asserting observable output over internal call mechanics. The bad
example breaks on a harmless refactor (e.g. batching the log calls) while
missing an actual output regression.

**JS — bad**

```js
test('processOrder logs twice', () => {
  const spy = jest.spyOn(console, 'log');
  processOrder(order);
  expect(spy).toHaveBeenCalledTimes(2);
});
```

**JS — good**

```js
test('processOrder returns a confirmed order with a total', () => {
  const result = processOrder(order);
  expect(result).toEqual({ status: 'confirmed', total: 42.5 });
});
```

**Python — bad**

```python
def test_process_order_calls_helper(mocker):
    spy = mocker.spy(order_module, "_apply_discount")
    process_order(order)
    spy.assert_called_once()
```

**Python — good**

```python
def test_process_order_applies_discount_to_total():
    result = process_order(order_with_coupon)
    assert result.total == 42.50
```

## 6. coverage-theater — coverage % as a substitute for quality

A file can report 100% line coverage while every line is exercised by a
no-op assertion (smell 1) or a mocked-out unit (smell 2). Coverage tells you
a line executed, not that its output was checked.

**JS — bad** ("100% coverage", zero real checks)

```js
test('calculateDiscount runs without throwing', () => {
  calculateDiscount(100, 0.1);
});
```

**JS — good**

```js
test('calculateDiscount applies a percentage discount', () => {
  expect(calculateDiscount(100, 0.1)).toBe(90);
});
```

**Python — bad**

```python
def test_calculate_discount_runs():
    calculate_discount(100, 0.1)  # no assertion at all
```

**Python — good**

```python
def test_calculate_discount_applies_percentage():
    assert calculate_discount(100, 0.1) == 90
```

When reviewing a coverage report, treat the percentage as a starting point
for "what got executed," never as evidence of "what got verified." Open the
actual test bodies for anything load-bearing.
