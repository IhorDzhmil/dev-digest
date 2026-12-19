---
tags: [skill-creator]
max_turns: 60
timeout_seconds: 1200
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

In client/, the findings modal (src/components/findings-modal) should show when the PR was last updated, like "Updated 3h" in its header. The PR list already formats times exactly like that in its UPDATED column, reuse that. The PR row that opens the modal has the timestamp.
