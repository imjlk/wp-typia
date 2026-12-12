---
npm/@wp-typia/project-tools: patch
npm/wp-typia: patch
---

Preserve migration history on repeated initialization and workspace block additions. Replacing an existing older snapshot requires `--force`. Validate saved files before advancing, record empty workspace versions and supply missing rule helpers when scaffolding.
