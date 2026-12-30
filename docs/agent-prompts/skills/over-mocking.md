---
name: over-mocking
description: Find tests that check their own mocks instead of real behaviour. Apply whenever a changed test uses vi.mock, vi.fn, vi.spyOn or a hand-written stub.
---
# Over-mocking

Report a test when one of these is true:

- It mocks the function or module that it is meant to test.
- Its only assertions are calls on a mock (`toHaveBeenCalled`), and the returned or stored
  result is never checked.
- It expects exactly the value that its own mock returns, and no real logic runs between them.
- It mocks a pure helper that could simply run.
- The mock has a shape that the real dependency does not return.

Mocking the network, the clock, a paid API or a random source is fine.

For each finding, describe a bug in the real code that this test would not notice, and say
what to run for real instead.

Severity: WARNING.
