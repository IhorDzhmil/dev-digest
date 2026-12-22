---
tags: [skill-creator]
max_turns: 60
timeout_seconds: 1200
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

In client/, add a small "Review freshness" card to the Overview tab of the PR detail page. It shows how long ago the last finished run of this PR was and a badge: Fresh under 24 hours, Aging under 72 hours, Stale after that, and Never reviewed if there are no finished runs. The runs already come from GET /pulls/:id/runs.
