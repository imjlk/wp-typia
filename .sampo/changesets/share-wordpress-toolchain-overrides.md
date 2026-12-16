---
npm/@wp-typia/project-tools: patch
npm/wp-typia: patch
---

Apply the same dependency overrides to new plugins created with `@wordpress/create-block --template wp-typia` and `wp-typia create`. Use patched CSS selector parsing and file matching in the WordPress SVG and plugin ZIP tools. Existing projects keep their manifests and lockfiles.
