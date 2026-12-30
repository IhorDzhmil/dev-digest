---
name: deprecation-policy
description: Check that public things are deprecated before they are removed, not removed silently. Apply when the diff removes, renames or replaces a public route, export, field, option or config key.
---
# Deprecation policy

A public route, export, field, option or config key is not removed in the same change that
stops using it. First it is marked deprecated and still works. Check that the diff does this:

- **Marked:** a `@deprecated` JSDoc tag (or the language's equivalent) that names the
  replacement; for HTTP, a `Deprecation` and `Sunset` header or a `deprecated: true` flag in
  the OpenAPI or schema description.
- **Still works:** the old name keeps working, usually as a thin alias that calls the new one.
  Its behaviour does not change.
- **Announced:** an entry in the changelog or release notes with the replacement and the
  version or date of removal.
- **Visible at run time** when practical: a one-time warning in the log, not a warning on
  every call.
- **Removal:** happens only in a major version, after the announced period, and the changelog
  says so.

Report a public thing that is removed or renamed with no deprecation step, a deprecation with
no replacement named, or an alias that behaves differently from the original. State what was
removed and what step is missing.

Severity: WARNING. CRITICAL only if callers visible in the diff or the repo break for certain.
Do not report internal code that has no callers outside this change.
