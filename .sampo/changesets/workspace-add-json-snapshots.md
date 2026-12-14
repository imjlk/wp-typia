---
npm/@wp-typia/project-tools: patch
npm/wp-typia: patch
---

Keep `wp-typia add block --format json` machine-readable in workspaces with migrations. Snapshot checks still run, and a failing sync returns its diagnostic inside the JSON error without leaving the new block behind.
