---
npm/@wp-typia/project-tools: minor
npm/wp-typia: minor
---

Preview changes for migration projects created with 0.29.4 using `wp-typia migrate upgrade-rules --all`. The command prints a patch for recognized manifest imports and missing fixture assertions. It leaves project files, custom rules and saved inputs untouched.

`migrate doctor` now flags generated JSON imports that fail in Node, points to the preview for legacy rules and notes missing value assertions. It reports missing manifests without running the project's `sync-types` script.
