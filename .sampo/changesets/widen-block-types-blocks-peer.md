---
npm/@wp-typia/block-types: patch
---

Accept `@wordpress/blocks` 16 and 17 as the optional peer. Projects from `@wordpress/create-block` 5.3 install the latest `@wordpress/blocks`, and npm refused to install `@wp-typia/block-types` next to it. The registration facade compiles against `@wordpress/blocks` 16.0 and 17.3.
