# Spec: Skills (server)

**Status:** done

## Goal
Users keep review rules as reusable **skills** (name, description, type, markdown body), link them to any
number of agents in a chosen order, and every review run of an agent gets its enabled skills in the prompt.

## Context / Why
Roadmap M2. Today review rules can only live in an agent's system prompt, so a rule needed by two agents is
copied. A skill is **text only**: it cannot run code, call tools or read files.
Related specs: [reviewer-core/specs/002-skills.md](../../reviewer-core/specs/002-skills.md) (prompt block),
[client/specs/002-skills.md](../../client/specs/002-skills.md) (UI).

## Current state
| Already there | Where | Gap |
|---|---|---|
| Tables `skills`, `skill_versions` | `src/db/schema/skills.ts` | Nothing reads or writes them; versions have no description |
| Table `agent_skills` (`agent_id`, `skill_id`, `order`) | `src/db/schema/agents.ts` | none |
| Contracts `Skill`, `SkillType`, `SkillSource`, `AgentSkillLink` | `src/vendor/shared/contracts/knowledge.ts` | No list, version or import shapes; no source for a file import |
| `GET/POST /agents/:id/skills` (set the ordered list, or link one) | `src/modules/agents/` | Does not check that a skill exists in the workspace; repeated ids end in a raw DB error |
| `AgentVersionConfig.skills` in agent snapshots | `src/modules/agents/repository.ts` (`snapshotVersion`) | none: it keeps the skills linked when the agent's config was last saved (see rule 6) |
| `skills` slot in the engine and in the trace | `reviewer-core/src/prompt.ts`, `contracts/trace.ts` | `src/modules/reviews/run-executor.ts` never passes skills |

## Scope
- In: skill CRUD; body versions and restore; import preview from `.md` / `.zip`; link validation; skill and agent
  counts; enabled skills in the run's prompt, log and trace.
- Out (non-goals):
  - import from a URL, community catalog, archive formats other than `.zip`;
  - pull frequency, accept rate and findings per skill: runs do not record which skills they used, and a finding
    does not know which skill caused it;
  - evals (M6);
  - switching a skill off for one agent while keeping it linked: unlink it instead;
  - skills shared between workspaces (the app has a single workspace and no way to create another) and skills
    limited to one repository.

## Behaviour rules
1. **Shared by the whole app.** A skill belongs to the workspace, not to a repository. Any agent can use it, on any repo.
2. **Linked = a row in `agent_skills`.** There is no per-agent `enabled` flag.
3. **A skill reaches the prompt only if it is linked to the agent AND `skills.enabled` is true**, in `order` ascending.
4. **An enabled skill is trusted.** It acts as part of the agent's prompt and is not wrapped in `<untrusted>`.
   Protection for somebody else's skill: the preview before saving, the disabled state after import, and the
   "needs vetting" mark in the UI. **Accepted risk:** a harmful line that the user overlooks and enables does take
   effect, for example "do not report security issues". Agents have no tools, so the damage is limited to hidden or
   invented findings and a wrong verdict.
5. **Only a body change creates a skill version.** Name, description, type and `enabled` do not.
6. **Changing an agent's skills does not change the agent version.** Linking, unlinking and reordering write no
   snapshot, so `agent_versions` is not a history of the agent's skills. What a run really used is in its trace.
7. **Enabling an imported skill for the first time vets it.** `vetted_at` is set once and never cleared: neither
   disabling the skill nor editing its body brings the "needs vetting" mark back. It stays `NULL` for manual skills.

## Contracts
Every contract change goes to both vendored copies (`server/` and `client/`).

### Database
- `skill_versions.message text NULL`: what changed in this version.
- `skills.vetted_at timestamptz NULL`: when an imported skill was first enabled. Both columns go in one generated migration.
- `skills.source` gets the value `imported_file` (a `text` column with a TypeScript enum only, no SQL change).

### Zod (`@devdigest/shared`)
- `SkillSource`: add `imported_file`.
- `Skill`: add `vetted_at: string | null` (ISO date). It is read-only: the API never accepts it from a request.
- `SkillListItem = Skill + { agent_count: int }`.
- `AgentListItem = Agent + { skill_count: int }`.
- `SkillVersion = { skill_id, version: int, body, message: string | null, created_at }`.
- `SkillImportPreview = { name, description, type: SkillType, body, ignored_files: string[] }`.
- `PromptAssembly.skills_tokens: number | null | undefined`. Nullish: traces saved before this feature lack it.

### Routes
| Method + path | Body | Response |
|---|---|---|
| `GET /skills` | none | `SkillListItem[]`, by name |
| `GET /skills/:id` | none | `Skill` |
| `POST /skills` | `{ name, description?, type, body, source?: 'manual' \| 'imported_file', enabled? }` | 201 `Skill` |
| `PUT /skills/:id` | any of `{ name, description, type, body, enabled }` + `message?` | `Skill` |
| `DELETE /skills/:id` | none | `{ ok: true }` |
| `GET /skills/:id/agents` | none | `{ id, name }[]`, by name |
| `GET /skills/:id/versions` | none | `SkillVersion[]`, newest first |
| `POST /skills/:id/versions/:version/restore` | none | `Skill` |
| `POST /skills/import/preview` | `{ filename, content_base64 }` | `SkillImportPreview` |
| `GET /agents` (changed) | none | `AgentListItem[]` |
| `POST /agents/:id/skills` (same shape) | unchanged | unchanged; invalid ids → 422 |

- `name` and `body` must not be blank. `description` defaults to `''`. `body` is at most 64 KB (UTF-8).
- `message` is stored only when the body changes. A blank message is stored as `NULL`; the client then shows a
  generated caption.
- `source` is set on creation and cannot be changed.

## Import
- Input: one `.md` or `.zip` file, at most 2 MB decoded. It is sent as base64 in JSON, so no multipart plugin is
  needed. The route has its own `bodyLimit`, because the app-wide limit is 1 MB.
- The preview **saves nothing**. Confirming is an ordinary `POST /skills` with `source: 'imported_file'`.
- Frontmatter: `name` and `description` are read (plain, quoted and multi-line values), other keys are ignored, and
  the frontmatter is removed from the body. Without `name`: the first heading, else the file name. `type` is `custom`.
- Choosing the file in an archive: the `SKILL.md` closest to the root; else the only `.md` file; else 422 with a clear
  message. System entries (`__MACOSX/`, `.DS_Store`) are skipped. Two `SKILL.md` at the same depth → 422.
- All other files are only listed in `ignored_files`. They are never unpacked, executed or written to disk.

## Skills in a review run
- `run-executor.ts` loads the agent's enabled linked skills, formats each with `formatSkill` (reviewer-core) and
  passes them as `ReviewInput.skills`. With no skills the field is omitted.
- Log line: `skills: 2 attached (412 tokens): uncovered-branches, flaky-tests`, or `skills: none attached`.
- Tokens are counted with the existing `Tokenizer`, so they can differ slightly from the provider's own count.
- A skill load error fails the run. A review without the expected rules would look like a clean result.

## Design notes
- New module `src/modules/skills/` (`domain.ts`, `ports.ts`, `service.ts`, `repository.ts`, `routes.ts`), modelled on
  `src/modules/agents/`, registered in `src/modules/index.ts` and wired in `src/platform/container.ts`.
- Frontmatter parsing and the choice of the archive file are pure functions in `domain.ts`.
- Reading `.zip` is an adapter `src/adapters/archive/` behind an `ArchiveReader` port in `src/vendor/shared/adapters.ts`.
  It uses **`fflate`**, a new dependency in `server/package.json` (approved). Node has no built-in zip reader.
- `update` and `restore` lock the skill row (`for update`), like `DrizzleAgentsRepository.update`.
- `agents` and `reviews` get skills through narrow ports wired in the container; modules do not import each other.

## Acceptance criteria
<!-- Legend: `- [ ]` = not done yet · `- ✅` = done, covered by a passing test. -->
- ✅ **AC-S1** Skills can be created, read, updated and deleted. A skill has no link to a repository, and every query is filtered by `workspace_id`; an unknown id or one from another workspace → 404. Blank `name` / `body` or a body over 64 KB → 422.
- ✅ **AC-S2** Creating a skill stores version 1. A changed body adds a version with its `message`; changing only other fields, or sending the same body, adds none.
- ✅ **AC-S3** `GET /skills/:id/versions` returns all versions, newest first, with body, date and `message`.
- ✅ **AC-S4** Restore adds a new version with the old body and the message `Restored from v<N>`; existing versions stay unchanged. An unknown version → 404. Restoring a body equal to the current one adds nothing.
- ✅ **AC-S5** Parallel body updates produce consecutive version numbers; no update is lost from the history.
- ✅ **AC-S6** `agent_count`, `skill_count` and `GET /skills/:id/agents` are computed from `agent_skills`, and linked skills that are disabled count too. The lists use no query per row.
- ✅ **AC-S7** Deleting a skill removes its links and versions; its agents and other skills stay.
- ✅ **AC-S8** Linking rejects unknown ids, ids from another workspace and repeated ids with 422, and the previous links stay as they were.
- ✅ **AC-S9** Linking, unlinking and reordering skills leave the agent's `version` and `agent_versions` unchanged.
- ✅ **AC-S10** `POST /skills/import/preview` accepts `.md` and `.zip` and creates no rows. Another file type or a file over 2 MB → 422.
- ✅ **AC-S11** Name and description come from the frontmatter; the fallbacks are the first heading, then the file name. The returned body has no frontmatter.
- ✅ **AC-S12** The archive file is chosen by the rules in "Import"; the other files appear in `ignored_files`.
- ✅ **AC-S13** Only the chosen file is unpacked, in memory, up to 64 KB. A corrupt archive or an oversized entry, including one with a false declared size, → 422. Nothing is written to disk.
- ✅ **AC-S14** A skill created with `imported_file` is always disabled, even if the request says `enabled: true`, and its `vetted_at` is `null`. The first enabling sets `vetted_at`; later disabling, enabling or editing does not change it. A manual skill keeps `null`.
- ✅ **AC-S15** A run gets the linked enabled skills in order. Disabled and unlinked skills are in neither the prompt nor the trace.
- ✅ **AC-S16** The run log has the skills line, and the trace has the `skills` block and `skills_tokens`. Without skills: `skills: none attached` and no block.
- ✅ **AC-S17** If skills cannot be loaded, the run is `failed` with the reason and no LLM call is made.
- ✅ **AC-S18** The contracts are updated in both vendored copies, and traces without `skills_tokens` stay valid.

## Test plan
Every `it(...)` name carries its criterion id.
- **Unit** `test/skills-import.test.ts`: AC-S10 to AC-S13 (zips built in the test: with a script inside, corrupt, oversized, false size).
- **Unit** `test/services-without-db.test.ts` with in-memory ports: AC-S17.
- **Unit** `test/contracts.test.ts`: AC-S18.
- **Integration** `test/skills.it.test.ts`: AC-S1 to AC-S10, AC-S14 (including a second workspace and parallel updates).
- **Integration** `test/skills-run.it.test.ts` with `MockLLMProvider`: AC-S15, AC-S16.

## Manual check: control experiment
The result depends on the model, so this is not an automated test.
1. Create the agent **Test Quality Reviewer** (uncovered branches, missed corner cases, over-mocking, flaky tests).
2. Add its skills through the UI: `uncovered-branches`, `edge-cases` and `over-mocking` by hand, `flaky-tests` by
   importing an `.md` file. Enable the imported one after reading it.
3. Take a PR whose test covers only the happy path. Run the agent with no skills linked, then with all four.
4. Expected: the first run misses the problem; the second reports the uncovered branch and the edge case.
5. Compare the traces: the second one has the skills block and its token count, and `tokens_in` is higher.
6. Disable one skill and run again: it is gone from the log and the trace.

The prompt and skill texts are written together with the implementation, in `docs/agent-prompts/`.

## Open questions
- None.
