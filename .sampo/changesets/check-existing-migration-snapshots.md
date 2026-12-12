---
npm/@wp-typia/project-tools: patch
npm/wp-typia: patch
---

Check existing snapshots when retrying `migrate init`. An interrupted build now stops at missing or unreadable history so you can restore the original files before rebuilding.
