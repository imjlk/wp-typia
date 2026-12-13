---
npm/@wp-typia/project-tools: patch
npm/wp-typia: patch
---

Initialize persistence and compound counters once per block. A repeated startup request could leave the first click without a usable token. Wait for the initial count before enabling writes so a slow read cannot overwrite a newer click.
