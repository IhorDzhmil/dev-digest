---
name: pr-self-review
description: Reviews all local changes against the project skills before a pull request is opened and returns BLOCKED if there is at least one critical finding. Run manually with /pr-self-review.
disable-model-invocation: true
license: MIT
metadata:
  version: "1.0.0"
  author: DevDigest
  created: "2026-12-18"
  updated: "2026-12-18"
  category: workflow
  scope: client, server, reviewer-core
  tags: code-review, pull-request, quality-gate, subagents
---

# PR Self Review

Check the local changes with the skills this repo already has: frontend skills on frontend files,
backend skills on backend files. **One confirmed CRITICAL finding blocks the PR.**

Only the user starts this skill, by typing `/pr-self-review`. Never start it yourself, not even
right before a PR: remind the user to run it instead.

The skill only reads and reports. Do not fix, stage or commit anything while it runs.

You are the orchestrator: collect the diff, pick the skills, start the reviewers, verify what they
find, give the verdict.

## 1. Collect the changes

```sh
git rev-parse --verify origin/main                        # fails → verdict INCOMPLETE, stop
git merge-base origin/main HEAD                           # the base, name it in the report
git diff --merge-base --name-status origin/main           # commits + staged + unstaged
git ls-files --others --exclude-standard                  # untracked files are changes too
```

- Nothing changed → say so and stop.
- Do not review: `pnpm-lock.yaml`, `package-lock.json`, `server/clones/**`,
  `server/src/db/migrations/meta/**`.
- `.env`, `.env.local`, key and credential files: never read, print or pass on their content. Such a
  file among the changes is a CRITICAL finding by itself. `.env.example` is a normal file.

## 2. Pick the skills

1. Read the frontmatter of every `.claude/skills/*/SKILL.md`.
2. Match each changed file to its skills with [references/routing.md](references/routing.md).
3. A skill missing from that table: match it by its `description` and say so in the report, so that
   the table can be updated.

## 3. Start the reviewers

Use the `pr-reviewer` agent, once per scope that has files:

| Scope | Files | `model` |
|-------|-------|---------|
| frontend | `client/` | `haiku` |
| backend | `server/`, `reviewer-core/` | `haiku` |
| security | every file routed to `security`, from any package | `haiku` |

- Pass `model` explicitly. Skip a scope without files.
- Start all reviewers in one message so they run in parallel.
- Split a scope only above about 2500 changed lines (added + removed), by module, one reviewer per part.
  The number of files does not matter.

Save the diff of each scope to a temporary file outside the repo. Name the files explicitly, without
secret files; `--literal-pathspecs` is needed for paths such as `[repoId]`:

```sh
git --literal-pathspecs diff --merge-base origin/main -- <files> > <temp dir>/frontend.diff
```

A reviewer sees nothing of this conversation. Its prompt must contain:
- the scope and the absolute path of the repo;
- the path of the diff file, and the list of changed files with the skills matched to each;
- the untracked files, marked "new, read in full";
- the paths of the `SKILL.md` files to apply.

Do not tell a reviewer what you expect to be wrong or right: it needs a fresh look.

## 4. Verify the findings

Reviewers get lines, files and severity wrong, so check every finding yourself:

- Compare `SKILLS READ` with the skills you passed. If one is missing, ask the same reviewer to read it
  and complete its answer. Still missing → the review is incomplete.
- Search the file for the line quoted in `Code:`. Wrong line number → correct it. No such code → drop
  the finding.
- Read the code around it: it must do what is claimed.
- Confirm that this diff introduced the problem. Older problems never block.
- Merge duplicates. One cause is one finding; split a finding that bundles several causes.
- Set the final severity with the scale below. What you could not confirm is at most a WARNING.
- Drop false positives, and report how many you dropped.

## 5. Severity

The scale is the one in `docs/agent-prompts/general-reviewer.md` (section "Severity"):

- **CRITICAL** - once merged, it can cause a security breach, data loss or corruption, incorrect
  results, a crash, or a broken contract that callers depend on. The only level that blocks.
- **WARNING** - a real problem that does not block.
- **SUGGESTION** - a minor improvement.

Two common mistakes:
- The CRITICAL labels inside `zod` and `react-best-practices` rank categories of rules. They are not
  the severity of a finding: a plain string instead of an enum does not block a PR.
- Breaking an architecture rule is a WARNING by itself. It is CRITICAL only with a consequence from
  the list above, such as a query without `workspaceId` or related writes without a transaction.

## 6. Verdict

| Verdict | When |
|---------|------|
| `BLOCKED` | At least one CRITICAL, even if the review is also incomplete |
| `INCOMPLETE` | No CRITICAL, but a reviewer failed, skipped files or did not read a skill, or a step could not be done |
| `PASSED` | Every step finished and there is no CRITICAL |

Report in the chat, in the user's language:

```
BLOCKED - 2 critical

CRITICAL
1. server/src/modules/x/repository.ts:42 - <what is wrong>
   Rule: onion-architecture, "Every method takes workspaceId"
   Breaks: <input or state → wrong result>
   Fix: <what to change>

WARNING / SUGGESTION
...

Coverage (base <sha>, <n> files)
- backend (haiku): onion-architecture, drizzle-orm-patterns → 6 files
- Not covered by any skill: README.md, ...
- Dropped as false positives: 1
```

After the verdict:
- `BLOCKED` or `INCOMPLETE`: do not push, open a PR or merge in this session until the user runs the
  skill again and gets `PASSED`. Say clearly that the changes must not be merged.
- The verdict covers only the state that was reviewed. If the code changes later, remind the user to
  run the skill again.
- The user disputes a finding: read the code again, then withdraw the finding with a reason or keep
  it. Do not lower a severity only because you were asked to.
- This is not a technical lock: it cannot stop a manual `git push` or the Merge button on GitHub.
