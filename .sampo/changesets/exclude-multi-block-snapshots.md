---
npm/@wp-typia/create-workspace-template: patch
npm/@wp-typia/project-tools: patch
npm/wp-typia: patch
---

Exclude historical block metadata from new compound and workspace plugin builds. Keep the snapshots in source control and the current block registrations and migration registry in the plugin. Workspace collections now support single-word namespaces and titles with apostrophes. The plugin-qa smoke script now passes the generated ttsc checks. Workspace release ZIPs include the PHP entrypoints and schemas needed to activate the plugin.
