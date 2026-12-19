---
npm/@wp-typia/ttsc-lint-plugin-wp: patch
---

Report a missing safe migration conversion, such as `numberFromString` for text that always holds a number, during `ttsc check`, as `wp-typia migrate doctor` already does. Before, `wordpress/migration-conversions` reported only a missing value map. A missing lossy conversion is still left to `wp-typia migrate doctor --strict`.
