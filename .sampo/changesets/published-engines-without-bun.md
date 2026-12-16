---
npm/@wp-typia/api-client: patch
npm/@wp-typia/block-runtime: patch
npm/@wp-typia/block-types: patch
npm/@wp-typia/create-workspace-template: patch
npm/@wp-typia/dataviews: patch
npm/@wp-typia/project-tools: patch
npm/@wp-typia/rest: patch
npm/@wp-typia/ttsc-lint-plugin-wp: patch
npm/wp-typia: patch
---

Remove `engines.bun` from published package manifests. The packages and the `wp-typia` CLI run on Node.js, so npm consumers are no longer asked for a Bun version. Only the private repository root still requires Bun for monorepo development.
