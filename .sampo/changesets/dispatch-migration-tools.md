---
npm/wp-typia: patch
npm/@wp-typia/project-tools: patch
---

Fix `wp-typia mcp call` for the three advertised migration tools. The CLI accepts `--tool` and the migration version flags and returns structured results directly from the migration runtime. Plan and diff stay read-only. Scaffold checks the requested transition before writing files.
