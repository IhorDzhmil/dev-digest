# Spec: Conventions extractor (server)

**Status:** done

> When the work is finished: set Status → done (here and in `specs/README.md`) and mark each acceptance criterion covered by a passing test with ✅.

## Goal
A user scans a cloned, indexed repository and gets a list of its house conventions. Each convention has evidence from
real code. The user accepts the good ones and turns them into one skill (`type=convention`, `source=extracted`). The
skill can then be linked to any agent.

## Context / Why
Roadmap M2: "Skills in the product · Conventions extractor". [002-skills.md](002-skills.md) is done, but every rule has
to be written by hand. Most of a project's rules are already visible in its code. The extractor finds them, and the code
(not the model) proves each one with a file and a fragment that really exist.
Related spec: [client/specs/002-conventions.md](../../client/specs/002-conventions.md) (UI).

## Current state
| Already there | Where | Gap |
|---|---|---|
| Table `conventions` (`rule`, `evidence_path`, `evidence_snippet`, `confidence`, `accepted`, `repo_id`) | `src/db/schema/knowledge.ts` | Nothing reads or writes it; no category, line numbers, commit, `created_at` or index |
| Contract `ConventionCandidate` (both vendored copies) | `src/vendor/shared/contracts/knowledge.ts` | No category, lines or commit; evidence is required here but nullable in the table |
| `repoIntel.getConventionSamples(repoId, n)`: top-N files by rank, without tests, configs and migrations; `[]` when degraded | `src/modules/repo-intel/service.ts` | Returns paths only, not content |
| `repoIntel.getIndexState(repoId).lastIndexedSha` | `src/modules/repo-intel/types.ts` | none |
| `readContainedFile(cloneRoot, rel)`: safe read inside the clone | `src/platform/contained-read.ts` | none |
| Feature model `conventions` (default `openai / gpt-5.4`) and `SettingsService.resolveFeatureModel` | `src/vendor/shared/contracts/platform.ts`, `src/modules/settings/service.ts` | Nothing calls it for `conventions` |
| `MockLLMProvider` option `structuredBySchema` | `src/adapters/mocks.ts` | Its comment describes a 2-step dialogue; this spec uses one call |
| `skills.type = convention`, `skills.source = extracted`, `skills.evidence_files` | `src/db/schema/skills.ts` | `SkillsService.create` accepts only `manual` / `imported_file`, enables only `manual`, and `InsertSkill` has no `evidenceFiles` |
| `GET/POST /agents/:id/skills`, the `## Skills / rules` prompt block, skills in the run trace | `src/modules/agents/routes.ts`, `reviewer-core/src/prompt.ts`, `src/modules/reviews/run-executor.ts` | none: an extracted skill uses them as is |

## Scope
- In: scan of one repository; evidence check by code; list, accept, un-accept and reject candidates; one skill from the
  accepted candidates; re-scan without duplicates.
- Out (non-goals):
  - merging new conventions into an existing skill (see "Future");
  - editing a candidate's text on the server: the rules are edited in the skill body after it is created;
  - a background job, progress events or a scan history;
  - languages that repo-intel does not index (only JS/TS today);
  - showing rejected candidates: a rejected candidate is deleted.

## Behaviour rules
1. **Input is chosen by code.** `repoIntel.getConventionSamples(repoId, 12)` gives the source files. If it returns `[]`
   (repo not indexed, repo-intel off, or no clone), the scan fails with 409 `Repo is not indexed yet` and the model is
   not called.
2. **Configs are context.** Code adds the configs found in the repo root: `tsconfig*.json`, `eslint.config.*` /
   `.eslintrc*`, `.prettierrc*`, `.editorconfig`. `getConventionSamples` drops them on purpose. The prompt tells the model
   **not** to return rules a tool already enforces (formatting, lint rules): in a review they are noise. Configs only
   describe the project (strict mode, path aliases, banned imports).
3. **Files are read safely.** Every file goes through `readContainedFile`. Each file is cut to about 8 KB, with a visible
   `… truncated` mark. A file that cannot be read is skipped.
4. **One model call per scan.** `llm.completeStructured` with `schemaName: 'ConventionExtraction'`. The provider and model
   come from `settingsService.resolveFeatureModel(workspaceId, 'conventions')`; no model is hard-coded. File contents are
   wrapped as untrusted data. The prompt also lists the **known rules**: all of the repo's candidates (accepted and pending) and the rules of
   the workspace's `type=convention` skills (their `## ` sections). The model must not repeat them. The list is capped
   (`MAX_KNOWN_RULES`, accepted and skill rules first, then pending); the repository still skips a rule already in the repo.
5. **The model gets a narrow schema**, not `ConventionCandidate`:
   `{ conventions: { rule, category, evidence_path, evidence_snippet, confidence }[] }`. The server sets `id`, `accepted`,
   line numbers and `commit_sha`.
6. **Evidence is checked by code, without the model.** A candidate is dropped when:
   - `evidence_path` is not one of the files sent to the model (a real file of the repo that the model never saw is dropped too);
   - `evidence_snippet` is blank, or not found in that file (whitespace is normalised before comparing);
   - `rule` is blank, or equals a known rule or another candidate of this scan (normalised text).

   For a kept candidate, code computes `evidence_start_line` / `evidence_end_line` from where the snippet was found and
   clamps `confidence` to 0..1. Dropped candidates are never stored; their number is returned as `dropped`.
7. **Re-scan adds.** Accepted and pending (`accepted = false`) candidates stay unchanged; the new ones are added in one
   transaction. A new candidate that repeats any existing one is dropped (rule 6, known rules). The transaction locks
   the repo row and skips a rule that a concurrent scan added meanwhile; such a row counts in `dropped`.
8. **Commit.** Each new candidate stores `commit_sha` = `getIndexState(repoId).lastIndexedSha`, so the GitHub link points
   at the code the model saw. The client builds the link:
   `https://github.com/{full_name}/blob/{commit_sha}/{path}#L{start}-L{end}`.
9. **Reject deletes.** `DELETE /conventions/:id` removes the row. A later scan may suggest a similar rule again; that is
   accepted.
10. **Skill from accepted candidates.** `POST /repos/:repoId/conventions/skill` takes `{ name, description?, convention_ids }`.
    Every id must belong to this repo and workspace and be accepted, otherwise 422 and nothing changes. In one
    transaction the server:
    - builds the body with `buildConventionsSkillBody(repo, conventions)` (see "Skill body");
    - creates the skill: `type=convention`, `source=extracted`, `enabled=true`, `evidence_files` = the distinct paths;
    - deletes the used candidates, so they cannot be merged into a second skill.

    The skill gets version 1 like any other skill. Name and description come from the request; the body is edited
    afterwards on the skill page.
11. **Every query is scoped by `workspace_id`.** An id from another workspace → 404.

## Skill body
`buildConventionsSkillBody` is a pure function. Order of rules: as in `convention_ids`.

````md
# <name>

House conventions for `<repo full_name>`. Flag changes that violate any rule below and cite the offending `file:line`.

## <slug of the rule>
<rule>

Detected in `<path>:<start>-<end>`:
```
<snippet>
```
````

The slug is the rule in lowercase kebab-case, cut to 48 characters; a repeated slug gets `-2`, `-3`.

## Contracts
Every contract change goes to both vendored copies (`server/` and `client/`).

### Database
One generated migration on `conventions`:
- `category text NULL`
- `evidence_start_line integer NULL`, `evidence_end_line integer NULL`
- `commit_sha text NULL`
- `created_at timestamptz NOT NULL DEFAULT now()`
- index `conventions_ws_repo_idx (workspace_id, repo_id)`

Existing columns stay. Old rows (there are none in practice) keep `NULL` in the new columns.

### Zod (`@devdigest/shared`)
- `ConventionCandidate` adds `category: string | null`, `evidence_start_line: int | null`, `evidence_end_line: int | null`,
  `commit_sha: string | null`, `created_at: string`. Evidence fields stay strings: the server only stores checked evidence.
- `ConventionList = { items: ConventionCandidate[], scanned_at: string | null }`. `scanned_at` is the newest
  `created_at`; `null` means never scanned (or nothing stored).
- `ConventionScanResult = { items: ConventionCandidate[], sample_files: int, dropped: int }`.
- `UpdateConvention = { accepted: boolean }`.
- `CreateSkillFromConventions = { name: string (not blank), description?: string, convention_ids: string[] (min 1, unique) }`.

### Routes
| Method + path | Body | Response |
|---|---|---|
| `GET /repos/:repoId/conventions` | none | `ConventionList`, by `confidence` desc, then `created_at` |
| `POST /repos/:repoId/conventions/scan` | none | `ConventionScanResult`; 409 not indexed; 502 model error |
| `PATCH /conventions/:id` | `UpdateConvention` | `ConventionCandidate` |
| `DELETE /conventions/:id` | none | `{ ok: true }` |
| `POST /repos/:repoId/conventions/skill` | `CreateSkillFromConventions` | 201 `Skill`; 422 invalid ids |

- The scan route has its own timeout (about 120 s): one model call can take 30–90 s.
- An unknown repo → 404.

### Skills module
- `CreateSkillInput.source` adds `'extracted'`; `enabled` is honoured for `manual` and `extracted`, an `imported_file`
  skill is still always disabled.
- `InsertSkill` adds `evidenceFiles?: string[]`, written to `skills.evidence_files`.
- The public `POST /skills` body does not change: `extracted` is set only by the conventions module.

## Design notes
- New module `src/modules/conventions/`: `domain.ts`, `ports.ts`, `service.ts`, `repository.ts`, `routes.ts`, modelled on
  `src/modules/skills/`; registered in `src/modules/index.ts`, wired in `src/platform/container.ts`.
- `domain.ts` is pure: config file names, evidence check and line numbers, rule normalisation and de-duplication, slug,
  `buildConventionsSkillBody`.
- Ports: `ConventionsRepository`, a narrow skills port (create a skill + list `type=convention` bodies), repo-intel
  (`getConventionSamples`, `getIndexState`), a file reader around `readContainedFile`, `llm(provider)` and the model
  resolver. The module does not import other modules' folders.
- The skill insert and the delete of used candidates share one transaction, so the repository gets a transaction-aware
  method instead of two service calls.
- `src/adapters/mocks.ts`: fix the `structuredBySchema` comment (one `ConventionExtraction` call, no file-selection step).
- The prompt text is written with the implementation, next to the service (`prompt.ts`), and described in
  `docs/agent-prompts/README.md`.
- Before coding, read the `onion-architecture`, `drizzle-orm-patterns` and `postgresql-table-design` skills.

## Acceptance criteria
<!-- Legend: `- [ ]` = not done yet · `- ✅` = done, covered by a passing test.
     Use ✅, not `[x]` — in raw markdown `[x]` reads like a failed check. -->
- ✅ **AC-C1** `POST /repos/:repoId/conventions/scan` stores the checked candidates and returns them with `sample_files` and `dropped`; `GET /repos/:repoId/conventions` returns the same list.
- ✅ **AC-C2** `PATCH /conventions/:id` sets and clears `accepted`; `DELETE /conventions/:id` removes the row. Unknown id or another workspace → 404.
- ✅ **AC-C3** The skill is built only from the given accepted candidates. Not accepted, unknown or foreign ids → 422 and nothing is created or deleted. Used candidates are deleted with the skill in one transaction.
- ✅ **AC-C4** The created skill can be linked through the existing `POST /agents/:id/skills`.
- ✅ **AC-C5** Every stored candidate has a path, a snippet, line numbers that point at the snippet in that file, and `commit_sha` from the index state.
- ✅ **AC-C6** Candidates whose path was not sent to the model, whose snippet is blank or not in the file, or whose rule is blank are dropped by code before storing, with no extra model call.
- ✅ **AC-C7** Files come from `getConventionSamples` plus the root configs; the model is called exactly once per scan, with the model resolved for `conventions`.
- ✅ **AC-C9** The skill has `type=convention`, `source=extracted`, `enabled=true`, `evidence_files`, version 1. A review run of an agent with this skill linked shows it in the trace's skills block.
- ✅ **AC-C11** Not indexed → 409 with a clear message and no model call. A model error → 502 with the reason; the existing candidates stay unchanged.
- ✅ **AC-C12** Re-scan keeps accepted and pending candidates and adds the new ones. New candidates repeat neither existing candidates (accepted or pending) nor rules of existing `type=convention` skills.
- ✅ **AC-C14** The contracts are updated in both vendored copies.

AC-C8, AC-C10 and AC-C13 are UI criteria: see the client spec.

## Test plan
Every `it(...)` name carries its criterion id.
- **Unit** `test/conventions-domain.test.ts`: evidence check, including a real file that was not sent to the model;
  line numbers; normalisation and de-duplication; slug; `buildConventionsSkillBody` (AC-C5, AC-C6, AC-C12).
- **Unit** `test/contracts.test.ts`: AC-C14.
- **Integration** `test/conventions.it.test.ts` with `MockLLMProvider` (`structuredBySchema.ConventionExtraction`) and a
  repo-intel stub: AC-C1–C3, AC-C5, AC-C7 (counts `calls`), AC-C9, AC-C11, AC-C12, including a second workspace.
- **Integration** `test/conventions-run.it.test.ts`: link the extracted skill to an agent, run a review, the trace has the
  skills block (AC-C4, AC-C9).

## Manual check
Choose a cheap model in Settings → Models → Conventions, scan an indexed repo, open two evidence links, accept a few
candidates, create the skill, link it to an agent, run a review and look for the skill in the trace.

## Future
- **Merge into an existing skill:** add new accepted conventions to a chosen `type=convention` skill instead of creating
  a new one. The name/description window of the client fits this too.

## Open questions
- None.
