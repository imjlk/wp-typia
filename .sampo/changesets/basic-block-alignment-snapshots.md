---
npm/@wp-typia/project-tools: patch
npm/wp-typia: patch
---

Keep wide and full alignment when migrating a new basic block. The editor and migration snapshots now read the same `supports.align` from `block.json`. Earlier scaffolds could retain the CSS class but lose the editor's width setting. Check the migration FAQ before updating an existing project.
