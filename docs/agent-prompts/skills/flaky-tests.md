---
name: flaky-tests
description: Find tests that can pass or fail without a code change. Apply to every changed test file.
---
# Flaky tests

Look for a result that depends on something the test does not control:

- **Time:** `Date.now()`, `new Date()` or a fixed `setTimeout` / `sleep` instead of fake
  timers or waiting for a condition.
- **Order:** state shared between tests, a missing cleanup, or an assertion on the order of a
  query without `ORDER BY`.
- **Randomness:** `Math.random()` or generated ids inside an assertion.
- **Async:** a promise without `await`, or an assertion inside a callback that may never run.
- **Environment:** a real network, a fixed port, the local time zone or locale.

State what must happen for the test to fail, for example "when the run crosses midnight", and
suggest the smallest fix.

Severity: WARNING. CRITICAL only for an assertion that never runs, because then the test
always passes.
