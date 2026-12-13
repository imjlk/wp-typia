---
npm/@wp-typia/project-tools: patch
npm/wp-typia: patch
---

Register starter children on compound block types for WordPress 7.2 and Gutenberg 23.8. Older editors still receive an InnerBlocks template when the block mounts. New standalone plugins, workspace blocks and generated nested containers share the same template definitions.

Keep edited text in the block comment for PHP-rendered persistence blocks and save the children of dynamic compound parents. Existing projects need the source changes in UPGRADE.md. Previously omitted values require an earlier copy.
