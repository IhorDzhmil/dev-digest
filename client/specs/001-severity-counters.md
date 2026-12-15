# Spec: Severity counters + severity filter (client)

**Status:** draft

> ⚠️ **Temporary section inside:** "Implementation delta (TEMPORARY)" at the end of this file.
> This spec **cannot be set to done** (here, in `specs/README.md`, or in the server spec) until that
> section is deleted. Delete it once AC-S11…S16 and server AC-SRV1…6 are implemented and green.

## Goal
On the PR **Agent runs** tab, users see how many findings a run produced at each severity level
("3 CRITICAL · 5 WARNING · 2 SUGGESTION"), both on the run's timeline row and inside the run's
review card, and can click a level in the review card to show only that level's findings.
Part 2: the PR list shows the same counters for each PR's latest finished run, and clicking the
counters (in the PR list or on a timeline run row) opens a read-only modal listing that run's findings.

## Context / Why
Today the timeline row only says "N finding(s) · N blockers" and the review card has no per-level
breakdown, so a reviewer must scroll the whole list to see what kind of findings a run produced.
Continues the run-summary work of [001-run-cost](001-run-cost.md) on the same timeline row.
Design: timeline row = icons + numbers only; review card = labelled, clickable counters in the
findings toolbar, left of "Hide low confidence". Part 2 design: a FINDINGS column in the PR list
(icons + numbers), and a modal "N FINDINGS IN THIS RUN" with one short row per finding.
Part 2 needs a small server change, specified in [server/specs/001-severity-counters.md](../../server/specs/001-severity-counters.md).

## Scope
- In:
  - per-severity counting helper + severity filter in `FindingsPanel`;
  - a `SeverityCounters` component (compact and interactive variants);
  - counters on the timeline run row (`RunHistory`) and in the review card (`FindingsPanel` toolbar);
  - i18n keys, tests.
  - Part 2:
    - FINDINGS column in the PR list (`PRRow`) with compact counters of the PR's latest `done` run;
    - read-only findings modal, opened from the PR list column and from the timeline counters;
    - `SeverityCounters` moves to `src/components/severity-counters/` (now used on two pages);
    - consume the new `PrMeta.findings_counts` / `PrMeta.latest_run_id` (server spec).
- Out (non-goals):
  - server / DB / contract changes beyond the server spec above;
  - **no new query hooks and no extra requests** beyond the one described in Data source;
  - any action inside the modal: clicking a finding does nothing (no navigation, no accept/dismiss);
  - filter on the timeline row (it is display-only);
  - only one severity filter can be active at a time; selecting several levels together
    (e.g. Critical + Warning) is not supported;
  - no separate "clear" button: the filter is removed by clicking the active level again;
  - the selected filter is not saved, neither in the URL nor in browser storage. After a page reload or
    when opening a link to the PR, the full list is shown;
  - counters for an "Info" level. The shared severity styles (`SEV` in `@devdigest/ui`) also define
    `INFO`, but findings from the API can only be `CRITICAL`, `WARNING` or `SUGGESTION`, so the
    counters show exactly these three.

## Data source (important)
- **Data is not re-requested.** Everything is computed from data the client already holds:
  the `["reviews", prId]` query (`usePrReviews` → `GET /pulls/:id/reviews`) that the PR page
  already loads. No new endpoint, no new `useQuery`, no extra fetch, no polling.
- Review card: counts come from `review.findings` already passed to `FindingsPanel`.
- Timeline row: `RunSummary` (`GET /pulls/:id/runs`) has only `findings_count` / `blockers`,
  so per-level counts are derived on the client by matching `review.run_id === run.run_id`
  over the same `reviews` data. `FindingsTab` builds a `run_id → counts` map with `useMemo` and passes it down.
- Counters refresh only when `reviews` refreshes through existing invalidations:
  run finished, accept/dismiss, run/review deleted.
- **Part 2, PR list counters:** come with the list itself, in the existing `GET /repos/:id/pulls`
  response (`PrMeta.findings_counts`). No request per row.
- **Part 2, modal from the timeline:** 0 requests. Findings are taken from the cached `reviews`
  (the review whose `run_id` matches the clicked run).
- **Part 2, modal from the PR list:** the list has no findings, so the modal uses the existing
  `usePrReviews(pr.id)` (`GET /pulls/:id/reviews`) with `enabled` only while the modal is open, and
  picks the review whose `run_id === pr.latest_run_id`. That is one request, only on click; the cache
  key `["reviews", prId]` is shared with the PR page, so reopening the modal or opening the PR does not refetch.

## Contracts
- Consumes (unchanged): `ReviewRecord`, `FindingRecord`, `RunSummary` from `@devdigest/shared`;
  `SEV` (color `c`, background `bg`, `icon`, `label`) and `Icon` from `@devdigest/ui`.
- `FindingsPanel/helpers.ts`:
  - `type SeverityCounts = { CRITICAL: number; WARNING: number; SUGGESTION: number }`
  - `countBySeverity(findings: FindingRecord[]): SeverityCounts`: always all 3 keys, zeros included.
  - `visibleFindings(findings, hideLow, severity?: "CRITICAL" | "WARNING" | "SUGGESTION" | null)`: existing hide-low + severity sort,
    plus an optional exact-level filter.
- `_components/SeverityCounters/SeverityCounters.tsx`:
  - `<SeverityCounters counts variant: "compact" | "interactive" active?: "CRITICAL" | "WARNING" | "SUGGESTION" | null onSelect?: (s: "CRITICAL" | "WARNING" | "SUGGESTION") => void />`
- `RunHistory`: new optional prop `severityCounts?: Record<string /* run_id */, SeverityCounts>`.
- i18n (`messages/en/prReview.json` → `panel`): `filterBySeverity` = "Show only {label} findings" (tooltip, `title`).
  Level labels and colors come from `SEV`, not from new strings.
- Part 2:
  - Consumes `PrMeta.findings_counts: { CRITICAL: number; WARNING: number; SUGGESTION: number } | null`
    and `PrMeta.latest_run_id: string | null` (both from `GET /repos/:id/pulls`, see server spec).
  - `src/components/severity-counters/`: `SeverityCounters` moved here unchanged (same props); the
    `SeverityCounts` type moves with it. Old imports are updated.
  - `SeverityCounters` compact variant gets an optional `onClick?: () => void`. With it, the block
    renders as one `<button>` (opens the modal); without it, it stays display-only.
  - `src/components/findings-modal/FindingsModal.tsx`:
    `<FindingsModal findings: FindingRecord[] | undefined loading?: boolean error?: boolean onClose: () => void />`,
    built on `Modal` from `@devdigest/ui`.
  - `RunHistory`: new optional prop `onOpenFindings?: (runId: string) => void`.
  - i18n (`messages/en/prReview.json`): `list.columns.findings` = "Findings";
    `findingsModal.title` = "{count, plural, one {# finding} other {# findings}} in this run";
    `findingsModal.openLabel` = "Show findings of this run" (tooltip on the clickable block);
    `findingsModal.loadError` = "Could not load findings".

## Filter behaviour
1. At most **one** level is selected at a time. Clicking another level switches the filter to it.
2. Clicking the **selected** level again clears the filter and the full list returns.
3. There is **no "clear" button**, matching the design.
4. While a filter is active, the active counter is highlighted in its `SEV` color (background
   `SEV.bg` + border `SEV.c`), and the other shown levels are dimmed. With no filter, all shown levels look normal.
5. The filter lives in `FindingsPanel` local state, one per review card. It is not shared between
   cards and is not persisted, so it resets on reload.
6. It combines with "Hide low confidence": the list shows findings that pass hide-low **and** match the level.
7. Changing the filter resets keyboard focus (j/k) to the first visible finding.
8. When "Hide low confidence" is toggled while a filter is active:
   - if the active level now has **0** findings, the filter is removed and the full (hide-low) list is shown;
   - if the active level still has **more than 0** findings, the filter stays.

## Counting rules
- The review card counts the findings **visible under hide-low, before the severity filter**.
  The numbers therefore match the list, and the inactive levels keep their real numbers while a
  filter is on. When a filter is on, the active counter's number equals the length of the shown list.
- The timeline row counts all findings of the run's review. Hide-low is per-card UI state and does
  not apply to the timeline.
- Dismissed and accepted findings are counted, because they stay in the list.
- On the timeline row, " · N blockers" comes from the server (`RunSummary.blockers`, findings that trip
  the agent's gate), while the counters come from `review.findings` (dismissed included). Numbers like
  "2 Critical · 3 blockers" are expected, not a bug.
- A level with **0 findings is not shown**, neither on the timeline row nor in the review card.
  Only levels with at least one finding get a counter. If all three levels are 0, no counters are
  rendered at all.

## Part 2: findings modal behaviour
1. Opened by clicking the compact counters block:
   - on a PR list row (FINDINGS column);
   - on a `done` timeline run row that has counters.
2. The block is clickable only when it shows at least one counter. An empty block (no data or 0 findings) does nothing.
3. Clicking the block in a PR row **does not** open the PR (the row's navigation does not fire).
4. Header: "N findings in this run", where N is the number of findings listed.
5. One row per finding, sorted by severity (Critical → Warning → Suggestion), each showing:
   - `SEV` severity icon + title (one line, truncated with an ellipsis);
   - category tag (`CategoryTag` from `@devdigest/ui`);
   - `file:start_line` in mono and the confidence as a percentage ("95% conf");
   - the rationale as a short description: plain text, one line, truncated with an ellipsis.
6. The modal is **read-only**: clicking a finding, its file or anything inside does nothing.
7. It closes with the close button, a click on the backdrop, or Esc.
8. Dismissed and accepted findings are listed too, consistent with the counters.
9. From the PR list, while the reviews load the modal shows a skeleton; on a load error it shows
   `findingsModal.loadError`.

## Part 2: PR list column
- New column `findings` in `COLUMN_KEYS` (`pulls/constants.ts`), after `score`, with its own `GRID` width.
- Cell content, from `PrMeta.findings_counts`:
  - `null` (PR never reviewed, or its latest done run predates this feature) → "—", like SCORE / COST;
  - all three levels 0 → empty cell;
  - otherwise compact counters for the non-zero levels (same zero rule as the timeline).

## Design notes
- `SeverityCounters` (new folder per conventions: `SeverityCounters.tsx`, `styles.ts`, `index.ts`,
  `SeverityCounters.test.tsx`), placed under `pulls/[number]/_components/`. Each level renders
  `Icon[SEV[level].icon]` + count in `SEV[level].c`. This is the same source `SeverityBadge` uses.
  - `compact`: inline `icon + number` for each non-zero level, not interactive (timeline, design screenshot 1).
  - `interactive`: `<button aria-pressed>` per non-zero level with `icon + label + number`. The label is
    `SEV[level].label` ("Critical"/"Warning"/"Suggestion"). Rendered in the `FindingsPanel` toolbar,
    left of the hide-low toggle (design screenshot 2).
- `RunHistory.tsx`: for a `done` run that has counts, render compact counters in place of the
  "N finding(s)" text and keep the " · N blockers" suffix. A `done` run with 0 findings shows no
  counters and no "0 finding(s)" text. Runs without a matching review
  (running / failed / cancelled, or reviews not loaded yet) keep today's behaviour.
- `FindingsTab.tsx`: `useMemo` map `run_id → countBySeverity(review.findings)` built from `runs` (`ReviewRecord[]`), not `prRuns`; passed to `RunHistory`.
- `FindingsPanel.tsx`: `const [severity, setSeverity] = useState<"CRITICAL" | "WARNING" | "SUGGESTION" | null>(null)`;
  `onSelect = (s) => setSeverity(cur => cur === s ? null : s)`.
- Part 2:
  - `FindingsTab.tsx` keeps the open run id in state, passes `onOpenFindings` to `RunHistory` and renders
    `FindingsModal` with the findings of the review whose `run_id` matches.
  - `PRRow.tsx` keeps a local `open` state. The findings cell calls `e.stopPropagation()` before opening.
    A small `PrLatestRunFindings` wrapper calls `usePrReviews(open ? pr.id : null)` and passes the matching
    review's findings to `FindingsModal`.
  - The modal sorts with the existing `SEVERITY_ORDER` (`FindingsPanel/constants.ts`).

## Acceptance criteria
<!-- Legend: `- [ ]` = not done yet · `- ✅` = done, covered by a passing test. -->
- [ ] **AC-S1** `countBySeverity` returns all three levels (zeros included) and the counts equal the number of findings of each level.
- [ ] **AC-S2** The review card toolbar shows Critical / Warning / Suggestion counters with `SEV` icon, label, and color, and the numbers match the visible list (hide-low respected).
- [ ] **AC-S3** Clicking a level leaves only that level's findings in the list. Clicking another level switches to it, and only one level is active at a time.
- [ ] **AC-S4** Clicking the active level again clears the filter and shows the full list. No "clear" button is rendered.
- [ ] **AC-S5** While filtered, the active counter has `aria-pressed="true"` and is highlighted with `SEV.bg` / `SEV.c`, and the other two are dimmed.
- [ ] **AC-S6** A level with 0 findings is not rendered, neither on the timeline row nor in the review card; with 0 findings in total, no counters are rendered.
- [ ] **AC-S7** A `done` timeline row shows compact counters (icon + number, no labels) that match its review's findings. Rows without a review show no counters.
- [ ] **AC-S8** No new network request: counters and filter work purely from the `reviews` data passed as props. Tests render with fixtures; no `fetch` mock is needed. The existing `useFindingAction` mock in `FindingsPanel.test.tsx` stays.
- [ ] **AC-S9** `pnpm test` and `pnpm typecheck` in `client/` pass.
- [ ] **AC-S10** Toggling "Hide low confidence" while a filter is active removes the filter if the active level drops to 0 findings, and keeps it if the level still has findings.
- [ ] **AC-S11** The PR list has a FINDINGS column: compact counters of the latest done run for non-zero levels; "—" when `findings_counts` is `null`; empty when all levels are 0.
- [ ] **AC-S12** Clicking the FINDINGS block in a PR row opens the modal and does not navigate to the PR. An empty block is not clickable.
- [ ] **AC-S13** Clicking the counters on a `done` timeline row opens the modal with that run's findings, with no network request.
- [ ] **AC-S14** The modal header shows "N findings in this run"; each row shows severity icon, title, category, `file:line`, confidence % and a one-line description; rows are sorted Critical → Warning → Suggestion.
- [ ] **AC-S15** The modal is read-only: clicking a row does nothing. It closes via the close button, the backdrop and Esc.
- [ ] **AC-S16** From the PR list, the reviews are requested only after the modal is opened (one `GET /pulls/:id/reviews`), the review matching `latest_run_id` is shown, a skeleton shows while loading, and an error message on failure.

## Test plan
Every `it(...)` name carries its criterion id.
- `FindingsPanel/helpers.test.ts` (new): AC-S1 (`countBySeverity`, empty list, all levels), and
  `visibleFindings` with severity + hide-low combined.
- `SeverityCounters/SeverityCounters.test.tsx` (new): AC-S5 (aria-pressed, dimmed others), AC-S6 (zero levels not rendered, all-zero renders nothing), compact variant has no labels.
- `FindingsPanel/FindingsPanel.test.tsx`: AC-S2, AC-S3, AC-S4 (re-click restores, no clear button), AC-S10 (hide-low drops active level to 0 → filter removed; stays > 0 → filter kept).
- `RunHistory/RunHistory.test.tsx`: AC-S7 (done run with counts, run without a review), AC-S6 (done run with 0 findings shows no counters).
- AC-S8: the components receive data only via props; no test mocks `fetch`, and no hook is mocked for the counters (the existing `useFindingAction` mock stays).
- AC-S9: run in CI / locally.
- Part 2:
  - `src/components/findings-modal/FindingsModal.test.tsx` (new): AC-S14 (header count, row content, sort order),
    AC-S15 (row click does nothing; close button, backdrop and Esc call `onClose`), AC-S16 skeleton / error states.
  - `pulls/_components/PRRow/PRRow.test.tsx`: AC-S11 (counters, "—", empty), AC-S12 (click opens the modal, router `push`
    not called; empty block not clickable), AC-S16 (`usePrReviews` mocked: not enabled before click, called with `pr.id`
    after; picks the review with `latest_run_id`).
  - `RunHistory/RunHistory.test.tsx`: AC-S13 (clicking counters calls `onOpenFindings(runId)`).
  - `FindingsTab` modal wiring is covered by AC-S13 + `FindingsModal` tests; no fetch mock is used.
  - Existing `SeverityCounters` tests move with the component and keep passing.

## Open questions
- None.

## Implementation delta (TEMPORARY — delete after implementation)
Hand-off for the next implementer: what is new compared to what is already implemented.
Part 1 (AC-S1…S10) was implemented before Part 2 and the server spec existed. If this section and the
rest of the spec (or the server spec) disagree, the spec wins.
**Delete this whole section once AC-S11…S16 and server AC-SRV1…6 are done; only then may Status become done.**

### Already done (do not redo)
Client part 1, AC-S1…S10, is implemented and green on `feature/lab1`, staged and not committed.
- `client/src/app/repos/[repoId]/pulls/[number]/_components/`:
  - `SeverityCounters/`: compact and interactive variants, zero levels hidden, `aria-pressed`, tooltip via `panel.filterBySeverity`;
  - `FindingsPanel/helpers.ts`: `SeverityCounts`, `countBySeverity`, `countTotal`, `visibleFindings(..., severity)`;
  - `FindingsPanel.tsx`: severity filter state, the AC-S10 auto-clear, focus reset;
  - `RunHistory.tsx`: `severityCounts` prop, compact counters on `done` rows;
  - `FindingsTab.tsx`: `useMemo` map `run_id → counts` from `runs` (reviews).
- Tests for all of the above. `messages/en/prReview.json` has `panel.filterBySeverity`.

### Order
1. Server first, because the client consumes the new `PrMeta` fields.
2. Then the client.
3. In both: write tests first, confirm the new ones fail, implement, confirm green. Every `it(...)` name carries its AC id.

### Server (all new): `server/specs/001-severity-counters.md`
- **AC-SRV1** `src/db/schema/runs.ts`: `criticalCount` / `warningCount` / `suggestionCount`, nullable `integer`, no default.
  Then `pnpm db:generate` (next after `0010`). Never hand-edit migrations or `meta/*`.
- **AC-SRV2 / SRV3** Fill the columns when a run completes:
  - `src/modules/reviews/run-executor.ts`, success path: count `keptFindings` by severity next to `countBlockers(...)` and pass them to `completeAgentRun`;
  - failure, cancel and `failAll` paths store `NULL`;
  - `src/modules/reviews/repository/run.repo.ts` + the wrapper in `repository.ts`: `completeAgentRun` accepts the three optional values.
- **AC-SRV4** `src/modules/pulls/routes.ts`: the existing `agent_runs` query that reads `cost_usd` (done runs, newest `ran_at` first, first row per PR) also selects `id` and the three counts.
  - Return `latest_run_id` and `findings_counts` (`null` when there is no done run, or when the counts are `NULL`).
  - No new DB query.
- **AC-SRV5** `PrMeta` in `contracts/platform.ts` gets `findings_counts` (object of 3 ints, nullish) and `latest_run_id` (string, nullish).
  Change BOTH copies: `server/src/vendor/shared` and `client/src/vendor/shared`.
- **AC-SRV6** `cd server && pnpm typecheck && pnpm test`. Integration tests need Docker (`*.it.test.ts`).
- Tests: a migration test, `test/reviews.it.test.ts`, `test/contracts.test.ts` (see the spec's Test plan).

### Client: change what exists
- Move `SeverityCounters/` to `client/src/components/severity-counters/` with the same props and tests.
  - Move the `SeverityCounts` type with it, out of `FindingsPanel/helpers.ts`.
  - Update the imports in `FindingsPanel.tsx`, `RunHistory.tsx`, `RunHistory.test.tsx` and `FindingsTab.tsx`.
- `SeverityCounters` compact variant: new optional `onClick?: () => void`.
  - With it, the whole block is one `<button>` with tooltip `findingsModal.openLabel`.
  - Without it, it renders as today.
- `RunHistory.tsx`: new optional prop `onOpenFindings?: (runId) => void`. When it is set, `done` rows with counters pass `onClick` to the counters (**AC-S13**).

### Client: new
- `client/src/components/findings-modal/FindingsModal.tsx` (+ `styles.ts`, `index.ts`, test):
  - props `findings | undefined`, `loading?`, `error?`, `onClose`; built on `Modal` from `@devdigest/ui`;
  - header `findingsModal.title` ("N findings in this run");
  - rows sorted with `SEVERITY_ORDER`; each row: SEV icon, title (ellipsis), `CategoryTag`, `file:start_line` (mono), confidence % ("95% conf"), and the rationale on one line (ellipsis);
  - read-only: no click handlers on rows (**AC-S14**, **AC-S15**);
  - closes via the close button, the backdrop and Esc. Check whether `Modal` already handles Esc; if not, add a keydown listener in `FindingsModal`;
  - skeleton while loading, `findingsModal.loadError` on error (**AC-S16**).
- `FindingsTab.tsx`: state for the open run id, `onOpenFindings` passed to `RunHistory`, and the modal rendered with the matching review's findings. No request.
- PR list:
  - `pulls/constants.ts`: `"findings"` in `COLUMN_KEYS` after `"score"`, plus a `GRID` column width;
  - `PRRow.tsx`, the findings cell:
    - `findings_counts === null` → "—";
    - all three levels 0 → empty;
    - otherwise compact counters with `onClick`;
    - the click calls `e.stopPropagation()` and sets a local `open` state (**AC-S11**, **AC-S12**);
  - `PrLatestRunFindings` (next to `PRRow`): `usePrReviews(open ? pr.id : null)`, picks the review with `run_id === pr.latest_run_id`, and renders `FindingsModal` (**AC-S16**). Reuse the existing hook; don't add a new one.
- i18n `messages/en/prReview.json`: `list.columns.findings`, `findingsModal.title` (plural), `findingsModal.openLabel`, `findingsModal.loadError`.
- Tests (see the client spec's Test plan, Part 2):
  - `FindingsModal.test.tsx` (new);
  - `PRRow.test.tsx` (extend; mock `usePrReviews` and the router);
  - `RunHistory.test.tsx` (AC-S13).
- Finish with `cd client && pnpm test && pnpm typecheck`.

### Don't
- Change reviewer-core, backfill old runs, or add any action inside the modal (clicking a finding does nothing).
- Add new query hooks or requests beyond the one lazy `usePrReviews` on modal open.
- Edit the specs, commit, push, or switch branches.
