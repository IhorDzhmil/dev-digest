# Spec: Skills (reviewer-core)

**Status:** done

## Goal
An agent's skills appear in the prompt as separate, named blocks in the order the user chose, so the model can tell
where one skill ends and the next begins.

## Context / Why
Roadmap M2. The engine can already take skill texts, but nobody sends them, and several texts would run together.
Related specs: [server/specs/002-skills.md](../../server/specs/002-skills.md) (which skills are sent),
[client/specs/002-skills.md](../../client/specs/002-skills.md) (UI).

## Current state
| Already there | Where | Gap |
|---|---|---|
| `ReviewInput.skills?: string[]` | `src/review/run.ts` | The server never fills it |
| `## Skills / rules` section, after the PR description and before memory | `src/prompt.ts` (`assemblePrompt`) | Texts are joined with a blank line, with no name or boundary |
| `PromptAssembly.skills` for the trace | `src/prompt.ts` | none |
| The section is omitted when there are no skills | `src/prompt.ts` | none |

## Scope
- In: a pure `formatSkill` function, exported from `src/index.ts`; tests for skills in the prompt; docs.
- Out (non-goals): choosing, loading or ordering skills and counting tokens (server); new prompt sections; any change
  to `INJECTION_GUARD`, grounding, score or verdict.

## Contracts
- `formatSkill(skill: { name: string; description: string; body: string }): string`
  ```
  ### <name>
  <description>

  <body>
  ```
  A blank description is left out together with its line. Outer whitespace of the body is trimmed; the rest is unchanged.
- `ReviewInput.skills` stays `string[]`: the caller passes blocks that are already formatted.

## Design notes
- **Skills are trusted**, like the system prompt, so they are not wrapped in `<untrusted>`. `INJECTION_GUARD` tells the
  model to ignore instructions inside those blocks, so a wrapped skill would not work. The reasons and the accepted risk
  are in the server spec, "Behaviour rules".
- The section keeps its place in the user message, so existing prompts do not change.
- Headings inside a skill body are kept as written. A body may contain its own `##` headings, and the exact text matters
  more than the heading levels.
- Update the `skills[]` row in `docs/prompt-assembly.md`: fed by the server, formatted with `formatSkill`.

## Acceptance criteria
<!-- Legend: `- [ ]` = not done yet · `- ✅` = done, covered by a passing test. -->
- ✅ **AC-S1** `formatSkill` returns the name heading, the description and the body; a blank description leaves no empty line behind.
- ✅ **AC-S2** Skill blocks appear in the prompt in the order of the input array.
- ✅ **AC-S3** With `skills` undefined or empty, the messages are identical to those built without the field, and `assembly.skills` is `null`.
- ✅ **AC-S4** Skills are not inside `<untrusted>`; the diff and the PR description still are.
- ✅ **AC-S5** In map-reduce every LLM call gets the same skills section.

## Test plan
Every `it(...)` name carries its criterion id.
- `test/skills.test.ts`: AC-S1 to AC-S4, and AC-S5 with a stubbed `LLMProvider`.

## Open questions
- None.
