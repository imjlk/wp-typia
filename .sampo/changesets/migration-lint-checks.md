---
npm/@wp-typia/ttsc-lint-plugin-wp: minor
npm/@wp-typia/create-workspace-template: patch
npm/@wp-typia/project-tools: patch
npm/wp-typia: patch
---

Report unfinished migration value maps and missing reasons for lossy conversions during `ttsc check`. New wp-typia projects enable `wordpress/migration-conversions`. Existing projects can opt in and regenerate the conversion checks with `wp-typia migrate scaffold --all`. The WordPress presets keep their existing rules.
