---
npm/@wp-typia/project-tools: patch
npm/wp-typia: patch
---

Show `migrate doctor` warnings in the `migrate release` summary. When a field is dropped, the summary now names the affected version and field even if another change still needs review. A warning alone does not block a release.
