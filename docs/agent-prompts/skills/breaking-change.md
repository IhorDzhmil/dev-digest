---
name: breaking-change
description: Flag changes that remove or alter a public contract that existing callers rely on. Apply to every changed route, exported function, type, event, CLI flag or config key.
---
# Breaking change

A public contract is anything a caller outside this change can depend on: an HTTP route, an
exported function or type of a package, an event or message shape, a CLI flag, an env or config
key. Check the diff for changes that make a call that worked before fail or behave differently:

- **Removed or renamed:** a route, method, exported symbol, field, query or path parameter,
  header, enum value, event name, flag or config key.
- **Changed signature:** a new required parameter or field in the input, a parameter that
  changed position or type, a narrower accepted type.
- **Changed behaviour:** another HTTP method, path or status code for the same outcome, a
  different default value, an error that used to be a success (or the other way round).
- **Stricter validation:** input that was accepted before is now rejected.

Not breaking: a new optional input, a new route or export, a new field in the output (unless
callers validate the output strictly), an internal symbol that is not exported.

Report a change only if a caller would break. Name the caller when the diff or the repo shows
it (the client, another package, a test), say which call breaks and how. If the change is
intended, say what is missing: a version bump, a migration path or a deprecation step.

Severity: CRITICAL when a caller visible in the diff or the repo breaks for certain, or the
route or package is documented as public. WARNING when the contract is public but no caller is
visible. Do not report breaking changes in code that has no callers outside this change.
