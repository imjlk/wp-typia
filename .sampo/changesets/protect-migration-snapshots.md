---
npm/@wp-typia/project-tools: patch
npm/wp-typia: patch
---

Preserve migration history on repeated initialization and workspace block additions. An existing older snapshot now requires an explicit `--force` to replace it. Before advancing a version, check the saved files and report missing or damaged history without writing the new snapshot.
