---
npm/@wp-typia/ttsc-lint-plugin-wp: minor
npm/@wp-typia/project-tools: patch
npm/wp-typia: patch
---

Add optional WordPress Scripts test profiles for Jest and Vitest. Re-export `wpScriptsJest` or `wpScriptsVitest` from a project-local `lint.wp-unit.mts` to lint matching test files with ttsc. `init` and `doctor` recognize the optional file without loading project code. See the [test setup guide](https://imjlk.github.io/wp-typia/guides/wordpress-lint/#add-test-checks-for-jest-or-vitest).
