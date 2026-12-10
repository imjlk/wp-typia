---
npm/@wp-typia/project-tools: patch
npm/wp-typia: patch
---

Give a project scaffolded from a create-block project or block folder its own text domain and block class. The seed's text domain in `__()` calls and render.php, and its `.wp-block-<namespace>-<name>` selectors, now use the new project's values, so `check:code` no longer fails on `wordpress/i18n-text-domain` and the block's styles apply.
