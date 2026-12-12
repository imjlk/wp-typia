---
npm/wp-typia: patch
---

Make the installed standalone CLI respect package exports when checking project dependencies. `wp-typia doctor` could report an installed package such as `@wp-typia/block-runtime/metadata-core` as missing even when the npm CLI found it.
