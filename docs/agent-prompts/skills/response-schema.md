---
name: response-schema
description: Check changes to the shape of a response or a shared schema - field types, required versus optional, nullability, enums. Apply to every changed response, DTO, Zod/JSON schema or serializer.
---
# Response schema

For every changed response, schema or serializer, compare the shape before and after:

- **Type:** a field that changed type (number to string, string to object, a date as an ISO
  string versus a timestamp, an integer that became a decimal string).
- **Required versus optional:** a field that was always present and is now optional or may be
  missing; a field that became `nullable`; `null` replaced by a missing key or by `''` / `0`.
- **Enum:** a removed value, a renamed value, or a new value that a caller handles with an
  exhaustive switch.
- **Structure:** an object that became an array (or the reverse), a field moved into a nested
  object, pagination or an envelope added around a list.
- **Schema versus code:** the schema says one thing and the handler returns another, so the
  response fails validation or the client type is a lie.
- **Copies of a contract:** a schema that exists in more than one place (a vendored copy, a
  generated client, a type duplicated in the client) changed in one place only.

Report a change only if a reader of the response would break or get a wrong value. Name the
field, its shape before and after, and the code that reads it.

Severity: CRITICAL when code in the diff or the repo reads the field and fails for certain
(a crash on `null`, a wrong type at run time, a schema that rejects the real response).
WARNING when the shape changed in a public response but no reader is visible. A new optional
field is not a finding.
