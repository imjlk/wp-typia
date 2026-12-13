---
npm/@wp-typia/block-runtime: patch
npm/@wp-typia/create-workspace-template: patch
---

Preserve script module dependencies emitted by WordPress Scripts. The browser can resolve `@wordpress/interactivity` on older editors when a persistence block loads. Rebuild standalone projects after updating the runtime. For workspaces, follow the webpack configuration steps in UPGRADE.md.
