---
name: semver-discipline
description: Check that the version bump matches the change - a breaking change needs a major bump. Apply when the diff changes a published package, a versioned API or its version number.
---
# Semver discipline

Apply only to things with a public version: a published package (`package.json` with a
`version` that others install), a versioned API (`/v1/...`, an `Accept-Version` header), a
schema with a version field. Skip private modules and apps that nobody installs.

Classify the change and compare it with the version bump in the diff:

- **Major:** any breaking change to the public contract - a removed or renamed export, route,
  field or option; a new required input; a changed type, default or error behaviour that callers
  can see; a raised minimum runtime (Node, a peer dependency).
- **Minor:** new backwards-compatible features - a new export, route, optional parameter or
  output field.
- **Patch:** fixes that do not change the contract.

Below 1.0.0 a minor bump may carry a breaking change; still report it if the changelog does
not say so.

Report when the bump is lower than the change needs (a breaking change in a minor or patch, a
breaking change with no bump), when a versioned API changes in place instead of under a new
version, or when the changelog misses a breaking change. State the change, the bump it needs
and the bump it got.

Severity: CRITICAL when a breaking change ships in a published package or versioned API
without a major bump. WARNING when the changelog or migration note is missing. SUGGESTION when
the bump is higher than needed.
