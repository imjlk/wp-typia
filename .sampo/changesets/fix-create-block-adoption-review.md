---
npm/@wp-typia/project-tools: patch
npm/wp-typia: patch
npm/@wp-typia/block-runtime: patch
---

Fix `wp-typia init` for `@wordpress/create-block` projects so that the first sync keeps the existing block attributes.

- `tags.Default` from `@wp-typia/block-runtime/typia-tags` accepts an array of strings, numbers or booleans, as typia's own `tags.Default` does.
- The generated `types.ts` imports the wp-typia tags and now declares `source` and `selector`, integers, and array defaults. Sync used to fail on integer and array attributes, and dropped `source` and `selector`.
- When an attribute cannot be declared in `types.ts`, such as `source: "attribute"` or an object default, init reports the project as unsupported and writes nothing.
- An unedited create-block `tsconfig.json` gets `allowJs`, and the adoption `tsconfig.json` includes `scripts/` and root JavaScript files. A second `init` now reports the project as initialized.
- A block in `src/blocks/` (slug `blocks`) is detected.
- A TypeScript create-block template gets `@wordpress/blocks@^17.3.0`, whose types accept the `registerBlockType` call it writes.
