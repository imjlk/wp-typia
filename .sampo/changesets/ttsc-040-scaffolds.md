---
npm/@wp-typia/project-tools: patch
npm/@wp-typia/create-workspace-template: patch
npm/wp-typia: patch
---

Use ttsc and @ttsc/unplugin 0.40 with typia 15.6.0 for new and retrofitted projects. Pin typia so a future minor release cannot silently raise the compiler requirement. This fixes npm ERESOLVE on fresh installations. See UPGRADE.md before updating an existing project.
