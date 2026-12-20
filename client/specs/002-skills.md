# Spec: Skills (client)

**Status:** done

## Goal
Users create, import, edit and version skills on a **Skills** page, and choose and order an agent's skills in a new
**Skills** tab of the Agent Editor.

## Context / Why
Roadmap M2. The API and the run behaviour are in [server/specs/002-skills.md](../../server/specs/002-skills.md), the prompt
block is in [reviewer-core/specs/002-skills.md](../../reviewer-core/specs/002-skills.md).
Design: the Skills page has a list on the left and an editor with tabs on the right, like the Agent Editor. The
requirement "a click opens a preview at the side" is met by the Preview tab next to the list.

## Current state
| Already there | Where | Gap |
|---|---|---|
| Agent pages: list, editor with `?tab=`, forms | `src/app/agents/` | The model for Skills; only the Config tab exists |
| `AgentCard` prop `skillCount` | `src/app/agents/_components/AgentCard/` | Nobody passes it |
| Texts | `messages/en/skills.json`, `agents.json` (`skills`, `editor.tabs.skills`) | No component uses `skills.json`; some texts contradict this spec (see "Texts") |
| Skills block in the run trace | `RunTraceDrawer/_components/TraceBody/TraceBody.tsx` | No data arrives; no token count |
| Active menu key `skills` | `src/components/app-shell/helpers.ts` | No menu item in `src/vendor/ui/nav.ts` |
| `Markdown`, `Modal`, `Tabs`, `Toggle`, `Checkbox` | `@devdigest/ui` | none |
| `diff-viewer` | `src/components/diff-viewer/` | Shows ready GitHub patches; cannot compare two texts |

There are no skill hooks and no `/skills` routes.

## Scope
- In: the Skills page with the tabs Config, Preview, Stats and Versions; create and import; the Skills tab of an agent;
  skill counts on agent cards; menu item; skill tokens in the trace.
- Out (non-goals):
  - the Evals tab and "Run on evals" (M6). Nothing inactive is shown in their place;
  - pull frequency, accept rate, findings and the category chart from the Stats design, and the "71% pull · 74% accept"
    line on cards: there is no data for them (see the server spec);
  - Evals / Stats / CI tabs and run statistics for agents; other menu items from the design;
  - import from a URL and the community catalog.

## Screens

### 1. Skills page: `/skills` and `/skills/:id?tab=`
- **List (left):** title, Add Skill menu (Create / Import from file), search, cards. `/skills` shows "Select a skill" on the right.
- **Card:** name, description, type badge, source, number of agents, enabled toggle, delete button. A disabled skill is dimmed.
- **Header (right):** name, type, version. **Tabs:** Config, Preview, Stats, Versions.

### 2. Config tab
- Enabled, Name*, Description, Type, Skill body*, Save, Cancel.
- Hint under Description: it is the skill's interface, so write it as a directive: what to check and when to apply it.
- A note says how many agents use the skill, because saving affects all of them.
- Body editor: file name, line numbers, highlighted headings, an `unsaved` mark, an approximate token count
  (`~166 tokens`, characters / 4). The exact number is in the run trace.
- When the body has changed, an optional "What changed?" field appears next to Save.

### 3. Preview, Stats and Versions tabs
- **Preview:** the body as rendered markdown, including unsaved edits.
- **Stats:** "Used by N agents" and the list of those agents. Open goes to `/agents/:id?tab=skills`.
- **Versions:** one row per version: number, message or a generated caption (`+4 −1 lines`, compared with the previous
  version; "Initial version" for v1), date. The newest is marked Current, the others have Diff (compared with the
  current version) and Restore.

### 4. Create and Import windows
- **Create:** the same fields as Config, without Enabled.
- **Import:** choose a `.md` or `.zip` file → the server returns a preview → the user checks and can edit the fields.
  The window lists ignored files and warns: this is somebody else's text, and once enabled it acts as an instruction to
  the agent. "Import skill" saves it; the skill is disabled and marked "needs vetting".

### 5. Agent Editor: Skills tab
- All skills with a checkbox, name and type; the counter "3 of 6 enabled"; a filter. Checked means linked to this agent.
- Linked skills come first in their order, the others follow by name. The order of unlinked skills is not stored.
- Reorder by dragging the handle, or with the arrow keys when the handle is focused.

### 6. Other places
- Agent cards (list page and editor sidebar) show the number of skills.
- Menu: a SKILLS LAB section with Skills and Agents; shortcut `g s`. Agents moves there from WORKSPACE.
- Run trace: the skills block shows its token count.

## Contracts
- Consumes `Skill`, `SkillListItem`, `SkillVersion`, `SkillImportPreview`, `AgentListItem`, `AgentSkillLink` and
  `PromptAssembly.skills_tokens` (server spec).
- `src/lib/hooks/skills.ts`: `useSkills`, `useSkill`, `useSkillAgents`, `useSkillVersions`, `useCreateSkill`,
  `useUpdateSkill`, `useDeleteSkill`, `useRestoreSkillVersion`, `usePreviewSkillImport`.
- `src/lib/hooks/agents.ts`: `useAgentSkills`, `useSetAgentSkills`.
- Query keys: `["skills"]`, `["skill", id]`, `["skill-agents", id]`, `["skill-versions", id]`, `["agent-skills", agentId]`.

| After | Invalidate |
|---|---|
| create a skill | `skills` |
| update or restore a skill | `skills`, `skill`, `skill-versions` |
| delete a skill | `skills`, `agents`, every `agent-skills`; remove the deleted skill's keys |
| change an agent's skills | `agent-skills`, `agents`, `skills`, every `skill-agents` |

## Design notes
- `src/app/skills/` follows the folder layout of `src/app/agents/`. `SkillForm` is shared by Create, Import and Config.
- The draft lives above the tabs, so switching a tab does not lose it and Preview can show it.
- Comparing two texts is a small pure helper (lines added, removed, unchanged), used by Diff and the generated
  caption. No new dependency.
- Dragging uses native browser events, also without a new dependency.
- "Needs vetting" is shown when the source is `imported_file` and `vetted_at` is `null`. The server sets `vetted_at` on
  the first enabling, so there is no separate "vetted" button.
- Link changes are saved at once and sent one after another, so a slow earlier response cannot overwrite a later change.
- `Modal` has no Esc handling and passes clicks to its parent (`client/INSIGHTS.md`, 2026-12-15).

### Texts
`skills.json` says that a skill body is "wrapped as untrusted data, never executed as instructions". That is not how
skills work: an enabled skill **is** an instruction. Replace `file.bodyHint`, `file.success` and `preview.untrustedNotice`,
add the missing keys, and remove the keys of the URL and community import, which are out of scope.

## Acceptance criteria
<!-- Legend: `- [ ]` = not done yet · `- ✅` = done, covered by a passing test. -->

### Skills page
- ✅ **AC-S1** `/skills` shows the list and "Select a skill"; a click on a card opens `/skills/:id?tab=config`. Loading, error and empty states exist.
- ✅ **AC-S2** A card shows all the fields from "Screens"; the toggle and the delete button do not open the skill. Search matches name and description.
- ✅ **AC-S3** Add Skill offers Create and Import from file. After saving, the new skill opens.
- ✅ **AC-S4** The header shows name, type and version. The tab is kept in `?tab=`; an unknown value opens Config. There is no Evals tab.
- ✅ **AC-S5** Config edits all the fields and shows the description hint and the number of affected agents. Save is disabled while name or body is blank; Cancel returns the saved values.
- ✅ **AC-S6** The body editor shows line numbers, highlighted headings, the approximate token count, and `unsaved` only while the body differs from the saved one.
- ✅ **AC-S7** "What changed?" appears only when the body has changed. After saving, the new version number is shown.
- ✅ **AC-S8** Unsaved edits survive a tab switch. Opening another skill with unsaved edits asks for confirmation.
- ✅ **AC-S9** Preview renders the current text as markdown, including unsaved edits.
- ✅ **AC-S10** Stats shows the number and list of agents; Open goes to that agent's Skills tab. No other metrics are shown.
- ✅ **AC-S11** Versions lists all versions with a message or a generated caption. Diff shows the changes against the current version. Restore asks for confirmation and then shows the new version.
- ✅ **AC-S12** Import shows an editable preview, the ignored files and the warning. `POST /skills` is not sent before the user confirms. A file error is shown in the window.
- ✅ **AC-S13** An imported skill that was never enabled has the "needs vetting" mark. Enabling it removes the mark for good: it does not return when the skill is disabled later. Manual skills never have it.
- ✅ **AC-S14** Delete asks for confirmation and names the number of agents that will lose the skill. Deleting the open skill returns to `/skills`.

### Agents, menu, trace
- ✅ **AC-S15** The agent's Skills tab lists all skills, linked first in order and the rest by name, with the counter and the filter. A checkbox links or unlinks a skill.
- ✅ **AC-S16** The order can be changed by dragging and with the keyboard. Reordering is off while a filter is active.
- ✅ **AC-S17** Each change is saved at once, and quick changes are sent in order. After an error the list shows the server state.
- ✅ **AC-S18** A skill that is disabled globally is marked `disabled` in this tab and can still be linked.
- ✅ **AC-S19** Agent cards show the number of skills in both places, and the numbers refresh after links change or a skill is deleted.
- ✅ **AC-S20** The menu has SKILLS LAB with Skills and Agents; `g s` opens Skills.
- ✅ **AC-S21** The trace shows the token count at the skills block; old traces without it show the block alone.

## Test plan
Every `it(...)` name carries its criterion id. Test files sit next to the component they cover.
- Pure helpers: text comparison (AC-S11), vetting mark (AC-S13), order of the agent's skills (AC-S15), reordering (AC-S16).
- `SkillsSidebar`: AC-S1 to AC-S3, AC-S13, AC-S14. `SkillsLayout`: AC-S8. `SkillEditor` with all its tabs: AC-S4 to AC-S11.
- `ImportSkillModal`: AC-S12.
- `SkillsTab` (agent): AC-S15 to AC-S18. `AgentsSidebar`: AC-S19. Navigation: AC-S20. `RunTraceDrawer`: AC-S21.
- E2E `e2e/specs/08-skills.flow.json`: the Skills page opens from the menu.

## Open questions
- None.
