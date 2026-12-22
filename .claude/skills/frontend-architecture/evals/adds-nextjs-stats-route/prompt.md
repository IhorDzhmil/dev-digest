---
tags: [skill-creator]
max_turns: 60
timeout_seconds: 1200
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

In client/, add a new page at /repos/:repoId/stats. It shows three numbers for the repository's pull requests: how many there are per status, the average size in changed lines, and how many were not updated for more than 14 days. Add a Refresh button that reloads the data. Use the same API the PR list uses.
