---
npm/@wp-typia/project-tools: minor
npm/wp-typia: minor
---

Release a new migration version in one command, warn before a migration loses values, check fixture results, and let rules migrate inner blocks.

- `wp-typia migrate release --migration-version <label>` snapshots the new version, scaffolds an edge from every older version, regenerates the generated files, and runs `doctor` and `verify`. It keeps existing rules and fixtures, and stops with the list of rules to review while one still has unresolved items. Generated projects get a `migration:release` script.
- `wp-typia migrate scaffold --all` scaffolds an edge from every older version that has a snapshot.
- `migrate snapshot` warns when it overwrites a released version with different attributes, notes a refreshed version, and notes a new version whose attributes match the current one for every block. Snapshotting an older version no longer makes it the current version.
- Renames are applied without review only when the names are similar or known synonyms; two unrelated attributes of the same type are now only suggested. `label`, `title` and `heading` are synonyms.
- `migrate diff` lists the values a removal drops, and `migrate doctor` notes removed attributes that no `renameMap` entry reads.
- Fixture cases can list `expected` values by attribute path, which the generated `verify` compares. Scaffolded fixtures expect the defaults of added attributes, and rename cases move a value that differs from the default.
- A rule can export `migrateInnerBlocks()`; the generated deprecation then returns `[attributes, innerBlocks]`. Rules for blocks that save inner blocks show the function as a comment.
- Snapshots of a save component drop type imports from `./types` and relink other relative imports, so compound block snapshots compile.
- Generated projects no longer copy migration snapshot `block.json` files into the build.
