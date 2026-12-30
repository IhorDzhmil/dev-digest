/**
 * Built-in skills used by the seed: API-contract rubrics.
 *
 * These mirror `docs/agent-prompts/skills/<name>.md` (frontmatter → name and
 * description, the text below it → body). Keep the two in sync when you edit a
 * skill. The DB row is the source of truth at run time; editing a skill here only
 * affects freshly seeded workspaces.
 */

export interface SeedSkill {
  name: string;
  description: string;
  body: string;
}

export const SEED_SKILLS: SeedSkill[] = [
  {
    name: 'breaking-change',
    description:
      'Flag changes that remove or alter a public contract that existing callers rely on. Apply to every changed route, exported function, type, event, CLI flag or config key.',
    body: `# Breaking change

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
visible. Do not report breaking changes in code that has no callers outside this change.`,
  },
  {
    name: 'response-schema',
    description:
      'Check changes to the shape of a response or a shared schema - field types, required versus optional, nullability, enums. Apply to every changed response, DTO, Zod/JSON schema or serializer.',
    body: `# Response schema

For every changed response, schema or serializer, compare the shape before and after:

- **Type:** a field that changed type (number to string, string to object, a date as an ISO
  string versus a timestamp, an integer that became a decimal string).
- **Required versus optional:** a field that was always present and is now optional or may be
  missing; a field that became \`nullable\`; \`null\` replaced by a missing key or by \`''\` / \`0\`.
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
(a crash on \`null\`, a wrong type at run time, a schema that rejects the real response).
WARNING when the shape changed in a public response but no reader is visible. A new optional
field is not a finding.`,
  },
  {
    name: 'semver-discipline',
    description:
      'Check that the version bump matches the change - a breaking change needs a major bump. Apply when the diff changes a published package, a versioned API or its version number.',
    body: `# Semver discipline

Apply only to things with a public version: a published package (\`package.json\` with a
\`version\` that others install), a versioned API (\`/v1/...\`, an \`Accept-Version\` header), a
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
the bump is higher than needed.`,
  },
];
