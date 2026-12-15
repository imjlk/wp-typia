---
npm/wp-typia: patch
npm/@wp-typia/project-tools: patch
---

Run `wp-typia doctor` without installing Bun in npm, pnpm and Yarn projects. Bun stays required when the package selects it, declares a Bun engine or has no identifiable package manager.
