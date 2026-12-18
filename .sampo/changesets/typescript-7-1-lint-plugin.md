---
npm/@wp-typia/ttsc-lint-plugin-wp: patch
---

Build the WordPress lint rules with TypeScript 7.1 as well as 7.0. Projects install TypeScript with a caret range, so new installs resolved 7.1.2, and `ttsc` could not build the lint plugin because that release reads a symbol's declarations through a method and returns source file names as a path type.
