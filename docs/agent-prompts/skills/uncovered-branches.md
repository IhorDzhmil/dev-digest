---
name: uncovered-branches
description: Flag every new or changed branch that no test in the diff executes. Apply whenever the diff changes logic.
---
# Uncovered branches

For every changed function, list its outcomes: each side of an `if`, `switch`, ternary,
`??`, `||` and `&&`, each early return, each `throw` and each `catch`.

1. For each outcome, find a test in the diff whose input reaches it.
2. Report an outcome that no test reaches. Cite the line of the branch, not of the function.
3. Name an input that would reach it and the result a test should expect.

A test that runs a branch but asserts nothing about its result does not cover it.

Severity: WARNING by default. CRITICAL only if the branch decides about money, access or
data loss and you can show that it is wrong now.

Report several missing branches of one function as one finding.
