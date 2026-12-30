---
name: edge-cases
description: Check that tests cover boundary values and empty input. Apply to every changed function that takes a number, string, list, date or optional value.
---
# Edge cases

For every parameter of a changed function, check that some test uses the risky values:

- **Number:** zero, a negative value, the exact limit of each comparison (`> 20` needs 20
  and a value just above it), a fraction when cents or percents are involved.
- **String:** empty, only spaces, another letter case, when the code compares strings.
- **List:** empty, one item, duplicates.
- **Optional value:** `null` and `undefined`, separately from `0` and `''`.
- **Date:** the last moment of a period, another time zone.

Report a value only if the code treats it differently or would give a wrong result for it.
State the value, what the code returns for it, and what it should return.

Severity: WARNING. CRITICAL only if the code already returns a wrong result for a realistic
value.
