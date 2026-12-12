---
npm/@wp-typia/project-tools: patch
npm/wp-typia: patch
---

Use the registry passed by npm scripts when resolving workspace and external templates. An explicit `NPM_CONFIG_REGISTRY` still takes priority over `npm_config_registry`.
