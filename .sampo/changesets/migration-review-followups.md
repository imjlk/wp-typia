---
npm/@wp-typia/project-tools: patch
---

Keep block-support attributes through generated migrations, and make `migrate doctor` see what generated rules leave unresolved.

- A migrated block lost the attributes that block supports add, such as `lock`, `metadata` or `style`: WordPress replaces a migrated block's attributes with what the deprecation's `migrate` returns, and the rules return only the block's own attributes. The generated `migrate` now keeps those attributes as the block stored them.
- `migrate doctor` read a rule's `unresolved` list and rename counts with patterns that only matched double quotes, while generated rules use single quotes, so it reported no unresolved items. It now reads both, and fails while a rule still lists unresolved items.
- `migrate doctor` fails on a rule written before the manifest import was typed, which fails type checking, and says how to fix it.
- `migrate doctor` prints a `NOTE` when a version changes the type or value of an attribute but keeps every attribute name: a block from that version whose markup is still valid does not migrate in the editor.
- A type change with a suggested transform is one `unresolved` entry instead of two, and generated rules import the block types without a `.ts` extension.
- The generated webpack config no longer emits the `typia.manifest.json` files of migration snapshots as build artifacts.
