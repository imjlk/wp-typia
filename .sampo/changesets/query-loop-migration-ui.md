---
npm/@wp-typia/project-tools: patch
npm/wp-typia: patch
---

Reject `--template query-loop --with-migration-ui` before writing any files. Query Loop variations have no block schema to migrate. Interactive creation skips the prompt, and `templates list` and `templates inspect` show which templates accept the option.
