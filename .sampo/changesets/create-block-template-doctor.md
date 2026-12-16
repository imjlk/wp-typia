---
npm/@wp-typia/project-tools: patch
npm/wp-typia: patch
---

Fix `wp-typia doctor` false failures for plugins created with `@wordpress/create-block --template wp-typia`. Doctor now recognizes the template (new plugins carry `"wpTypiaTemplate": "create-block-template"`; older ones are detected from their `wp-typia migrate init` script and `src/index.ts` entry) and checks its own source layout and build contract, while CLI scaffolds keep the strict standalone checks. New template plugins also get the same `AGENTS.md` and `CLAUDE.md` guidance as `wp-typia create`, plus `preview`, `plugin-zip` and `preview:share` scripts that build first.
