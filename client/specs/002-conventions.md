# Spec: Conventions extractor (client)

**Status:** done

> When the work is finished: set Status → done (here and in `specs/README.md`) and mark each acceptance criterion covered by a passing test with ✅.

## Goal
On a **Conventions** page of a repository the user runs a scan, reviews the found conventions with their evidence,
accepts or rejects each one, and creates a skill from the accepted ones. After saving, the new skill opens on its Config tab.

## Context / Why
Roadmap M2. The API and the scan rules are in [server/specs/002-conventions.md](../../server/specs/002-conventions.md).
The skill page itself is from [002-skills.md](002-skills.md).
Design: four screenshots (the list, a card with its parts, the accepted state, the "Create skill from conventions"
window). This spec changes two things in it: a rejected card is removed rather than marked, and the window holds only
name and description.

## Current state
| Already there | Where | Gap |
|---|---|---|
| Texts for the page and card | `messages/en/conventions.json` | No Reject, "N of M accepted", Create skill, window or "not indexed" texts |
| Menu label and active key `conventions` | `messages/en/shell.json`, `src/components/app-shell/helpers.ts` | No item in `src/vendor/ui/nav.ts` |
| Skill page `/skills/:id?tab=config` | `src/app/skills/` | none |
| `Modal`, `Button`, badges | `@devdigest/ui` | none |
| Field style for name and description | `src/app/skills/_components/SkillForm/` | none |

There is no conventions route, component or hook.

## Scope
- In: the Conventions page, cards, scan and re-scan, accept / un-accept / reject, the create-skill window, menu item.
- Out (non-goals):
  - editing a rule on its card: rules are edited in the skill body on the skill page;
  - type, enabled and body fields in the window;
  - a "Rejected" mark and moving rejected cards down: Reject deletes the card;
  - merging into an existing skill (see "Future").

## Screens

### 1. Conventions page: `/repos/[repoId]/conventions`
- **Header:** "Conventions in {repo}", the subtitle from `conventions.json`, "N of M accepted", **Re-scan** and
  **Create skill**. Create skill is enabled when at least one candidate is accepted.
- **Order:** by confidence, highest first, as the server returns it. Accepting does not move a card.
- **States:**
  - loading;
  - empty (never scanned): title, body and the **Run extraction** button;
  - scanning: "Scanning…", every button on the page is disabled;
  - scan error: "Extraction failed" and the server's message (for example "Repo is not indexed yet"); the previous list
    stays;
  - load error: "Could not load conventions."

### 2. Convention card
1. **Rule** in bold, with a **category** badge under it.
2. **Evidence:** `path:start-end` as a link to GitHub (new tab), and the snippet in a monospace block.
3. **Confidence:** a bar and "N% confidence".
4. **Accept** and **Reject** buttons.
5. **Accepted** mark and a green border when accepted. Accept works as a toggle: pressed again, it clears the mark.

Reject deletes the candidate at once, with no confirmation, and the card disappears.
The GitHub link is `https://github.com/{full_name}/blob/{commit_sha}/{path}#L{start}-L{end}`. Without `commit_sha`
the repo's default branch is used.

### 3. "Create skill from conventions" window
- Banner: "Merged from N accepted conventions in {repo}." and a hint that the rules can be edited on the skill page after
  saving.
- **Name\*** (default `<repo name>-conventions`) and **Description** (default "N house conventions extracted from
  <repo name>"). Type, enabled and body are not in the window.
- **Cancel** and **Create skill**. Create skill is disabled while the name is blank or the request is running. A server
  error is shown in the window and the window stays open.
- After saving: the window closes and the app goes to `/skills/{id}?tab=config`, where the new skill is selected.

### 4. Menu
A **Conventions** item in SKILLS LAB, `href: /repos/:repoId/conventions`, icon from `@devdigest/ui`.

## Contracts
- Consumes `ConventionCandidate`, `ConventionList`, `ConventionScanResult`, `UpdateConvention`,
  `CreateSkillFromConventions` and `Skill` (server spec), from `src/vendor/shared`.
- `src/lib/hooks/conventions.ts`: `useConventions(repoId)`, `useScanConventions(repoId)`, `useSetConventionAccepted(repoId)`,
  `useRejectConvention(repoId)`, `useCreateSkillFromConventions(repoId)`.
- Query key: `["conventions", repoId]`.

| After | Invalidate |
|---|---|
| scan | `conventions` (or set it from the response) |
| accept / un-accept, reject | `conventions` |
| create a skill | `conventions`, `skills` |

## Design notes
- `src/app/repos/[repoId]/conventions/page.tsx` stays thin; the UI is in `_components/`: `ConventionsView`,
  `ConventionCard`, `CreateSkillFromConventionsModal`, following `docs/component-conventions.md`.
- Pure helpers in `helpers.ts`: the GitHub link, the "N of M" count, the default name and description.
- The scan request is long (30–90 s): no client timeout shorter than the server's.
- `Modal` has no Esc handling and passes clicks to its parent (`client/INSIGHTS.md`, 2026-12-15).

### Texts
Every text comes from `messages/en/conventions.json` (`useTranslations("conventions")`). Add the keys for Reject, the
"N of M accepted" counter, Create skill, the window (title, banner, hint, fields, buttons) and the "not indexed" error.
Change `card.acceptAsSkill`: a single card is no longer turned into a skill.

## Acceptance criteria
<!-- Legend: `- [ ]` = not done yet · `- ✅` = done, covered by a passing test.
     Use ✅, not `[x]` — in raw markdown `[x]` reads like a failed check. -->
- ✅ **AC-C1** Run extraction (and Re-scan) shows "Scanning…", disables the buttons, and then shows the found conventions.
- ✅ **AC-C2** Accept sets and clears the Accepted mark and the green border; Reject removes the card. "N of M accepted" follows both.
- ✅ **AC-C3** Create skill is enabled only with at least one accepted candidate, and sends only the accepted ids.
- ✅ **AC-C5** Each card shows the rule, category, `path:start-end`, the snippet and the confidence. The evidence link opens the file at those lines on GitHub in a new tab.
- ✅ **AC-C8** The window lets the user change name and description before saving; both have defaults. It has no type, enabled or body field.
- ✅ **AC-C10** All page, card and window texts come from `conventions.json`.
- ✅ **AC-C11** Before the first scan the page shows the empty state with Run extraction. A failed scan shows "Extraction failed" and the server's message, and keeps the previous list. A failed load shows the load error.
- ✅ **AC-C13** After the skill is created the app opens `/skills/{id}?tab=config` with the new skill selected.
- ✅ **AC-C15** The menu has Conventions in SKILLS LAB, and it is active on the Conventions page.

AC-C4, AC-C6, AC-C7, AC-C9, AC-C12 and AC-C14 are server criteria: see the server spec.

## Test plan
Every `it(...)` name carries its criterion id. Test files sit next to the component they cover.
- Pure helpers: GitHub link with and without `commit_sha` (AC-C5), counter and defaults (AC-C2, AC-C8).
- `ConventionCard`: AC-C2, AC-C5.
- `ConventionsView`: AC-C1, AC-C3, AC-C10, AC-C11.
- `CreateSkillFromConventionsModal`: AC-C8, AC-C13 (router mocked).
- Navigation: AC-C15.
- E2E `e2e/specs/09-conventions.flow.json`: the Conventions page opens from the menu and shows the empty state.

## Future
- **Merge into an existing skill:** the same window, with a choice "new skill / add to <existing convention skill>".

## Open questions
- None.
