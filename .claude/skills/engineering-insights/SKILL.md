---
name: engineering-insights
description: Use at the END of any coding task anywhere in this repo (wrap-up), and IMMEDIATELY when something non-obvious happens mid-task (capture as you go) — a dead end, a dependency quirk, a recurring error and its fix, a measured fact, a surprising codebase pattern. Appends dated, file:line-backed entries to the nearest INSIGHTS.md. Skip trivial sessions (typos, renames, config tweaks with no surprise).
---

# Engineering Insights

Turn what this session learned the hard way into short, verified, actionable entries in the
nearest `INSIGHTS.md`, so the next agent reading it cold knows exactly what to do or avoid.

Signal quality over volume. **Zero entries is a valid, common outcome.**

## Modes — pick yourself, the user never passes arguments

| Mode | When | Output |
|------|------|--------|
| **capture** | Mid-task, right after something non-obvious happened (fix found, dead end confirmed, quirk measured) | exactly 1 entry, then continue the task |
| **wrap-up** | Before reporting a coding task as done, or when the user types `/engineering-insights` | 0–5 entries + 1 Session Note |

In wrap-up, don't re-add what you already captured earlier in the session — reference it in the Session Note.

## 1. Route: which INSIGHTS.md

1. Find the file where the **root cause** of the finding lives (not where the symptom showed up).
2. Walk up from its folder to the **nearest `INSIGHTS.md`**. Nearest wins — e.g.
   `server/src/modules/repo-intel/…` → `server/src/modules/repo-intel/INSIGHTS.md`, not `server/INSIGHTS.md`.
3. Fallback is the root `INSIGHTS.md`: `scripts/`, `.github/`, Docker/Postgres, root configs,
   and findings that genuinely span parts.
4. `e2e/` has no file yet → on its first entry, create `e2e/INSIGHTS.md` from [template.md](template.md).
   For any other folder, do **not** create new INSIGHTS files on your own — write to the nearest one
   and suggest a new file to the user.
5. Cross-part finding → full entry in the root-cause file, plus a one-line pointer in the other:
   `- 2026-12-09 — <title> → see ../server/INSIGHTS.md`.
6. **Never** read or write anything under `server/clones/**` (runtime clones, incl. a copy of this repo).

Files touched this session: `git status --porcelain` and `git diff --name-only main...HEAD`.

## 2. Collect candidates (wrap-up)

Go through the session and ask, per section:

- **What Works** — which approach solved it, and why the obvious one didn't?
- **What Doesn't Work** — what did you try and abandon? *Most skipped, most valuable — never skip the question.*
- **Codebase Patterns** — which convention/architecture constraint did you discover by breaking it?
- **Tool & Library Notes** — which dependency behaved differently from its docs or your expectation? (version!)
- **Recurring Errors & Fixes** — which error showed up more than once, and what is the exact fix?
- **Open Questions** — what is still unexplained or unverified?

## 3. Quality gate — drop the candidate if ANY answer is "no"

1. **Actionable cold:** could an agent with no session context act on it without investigating?
2. **Non-obvious:** *if it would be obvious to anyone reading the code — don't write it.*
3. **Evidenced:** there is a `path:line (symbol)`, a command + its output, or a measured number.
4. **New:** not already in CLAUDE.md / the part's CLAUDE.md / an existing entry (grep the target file first).
5. **Specific:** names the concrete file, API, version, limit. "be careful with async" is noise.
6. **Safe:** no secrets, tokens, private URLs, personal data.

If you can't be that specific yet, put it in **Open Questions** or don't write it at all.
See [examples.md](examples.md) for good vs bad.

## 4. Verify evidence before writing

- `Read`/`grep` each cited `path:line` **at current HEAD** — the line must show what you claim.
- Always add the symbol name in parentheses: lines drift, symbols survive.
- Paths are repo-relative. Commands are runnable as written (include `cd <part> &&` if needed).

## 5. Entry format

Every section except Session Notes and Open Questions:

```md
### 2026-12-09 — <specific title: what + where>
**Evidence:** `server/src/vendor/shared/index.ts:12` (`ReviewSchema`) · `pnpm test` → "Expected string, received undefined"
**Lesson:** <the non-obvious fact, 1–3 sentences>
**Do:** <what to do / avoid next time; concrete files, APIs, commands>
```

Optional extra line when replacing an older entry: `**Supersedes:** 2026-11-02 — <old title>`.

Session Notes (one per wrap-up):

```md
### 2026-12-09 — <task in a few words>
<2–4 lines: what was done, outcome, links to entries above by title. "No new insights" is fine.>
```

Open Questions:

```md
- [ ] 2026-12-09 — <question> (evidence: `path:line` / observed behaviour)
```

## 6. Write

1. Date = today's absolute date (from context or `date +%F`). Never "today"/"yesterday".
2. **Append-only.** Add the entry at the **end of its section** with `Edit`. Never rewrite, reorder or
   delete existing entries — that causes merge conflicts and silently erases lessons. Outdated entry →
   write a new one with `**Supersedes:**`; leave cleanup to a human.
3. Remove the section's `_None yet._` placeholder when adding its first entry.
4. Max 5 entries per wrap-up, 1 per capture.
5. `git add <INSIGHTS.md>` for every file you touched. **Do not commit.**

## 7. Report

End with one short block to the user:

```
Insights: +2 → server/INSIGHTS.md (What Doesn't Work, Recurring Errors & Fixes), Session Note added.
```

or `Insights: nothing worth recording (0 entries).`

## Maintenance — suggest, never do it yourself

- An entry has become a stable rule → suggest promoting it to `<part>/CLAUDE.md` → Gotchas.
- A file grows past ~300 lines, or entries contradict each other → tell the user; pruning is a human task.
