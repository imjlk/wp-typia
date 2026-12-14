---
npm/@wp-typia/block-runtime: patch
npm/@wp-typia/create-workspace-template: patch
---

Prepare the standard `build/` directory before the editor and script-module compilers load WordPress lint rules. This prevents intermittent `@ttsc/lint: config dependency changed between base evaluations` errors on a clean webpack build. Existing output stays in place until webpack handles it.
