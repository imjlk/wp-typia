---
title: 'Compound Block Tutorial: Scaffolding Parent/Child `InnerBlocks` Patterns with `wp-typia`'
---

This tutorial walks through the `compound` built-in template. It is the starting point for blocks that need one user-facing parent block plus hidden implementation child blocks managed through `InnerBlocks`.

## Prerequisites

- Node.js 24+ installed
- WordPress development environment (wp-env or local server)
- Familiarity with the [Basic Block Tutorial](./basic-block-tutorial.md)

## What is the Compound Template?

The `compound` template scaffolds:

- a top-level parent block
- a hidden child block constrained by `parent`
- a multi-block plugin layout under `src/blocks/*`
- `InnerBlocks` wiring with two default child items

By default it is a pure static compound block. If you also pass `--data-storage` or `--persistence-policy`, the parent block gains the same count-like persistence wiring used by the `persistence` template.

## Step 1: Create a Compound Block

Pure compound scaffold:

```bash
npx wp-typia compound-demo --template compound --package-manager npm --yes --no-install
cd compound-demo
npm install
```

Compound scaffold with parent-only persistence:

```bash
npx wp-typia compound-demo \
  --template compound \
  --persistence-policy authenticated \
  --package-manager npm \
  --yes \
  --no-install
```

The same opt-in local presets are available here too:

- `--with-wp-env` for project-local `wp-env` scripts
- `--with-test-preset` for a test-only `wp-env` config and minimal Playwright smoke test

## Step 2: Understand the Generated Structure

The compound template creates a multi-block plugin layout instead of a single `src/` block root:

```text
compound-demo/
├── src/
│   └── blocks/
│       ├── compound-demo/
│       │   ├── block.json
│       │   ├── children.ts
│       │   ├── edit.tsx
│       │   ├── hooks.ts
│       │   ├── index.tsx
│       │   ├── save.tsx
│       │   ├── style.scss
│       │   ├── types.ts
│       │   └── validators.ts
│       └── compound-demo-item/
│           ├── block.json
│           ├── edit.tsx
│           ├── hooks.ts
│           ├── index.tsx
│           ├── save.tsx
│           ├── types.ts
│           └── validators.ts
├── scripts/
│   ├── add-compound-child.ts
│   ├── block-config.ts
│   ├── sync-project.ts
│   └── sync-types-to-block-json.ts
├── compound-demo.php
├── package.json
└── webpack.config.js
```

Fresh scaffolds already include starter `typia.manifest.json` files in the parent and default child block directories so editor/runtime imports resolve before the first sync. After you run `npm run sync`, `npm run dev`, or `npm run start`, each block directory also gains:

- `typia.manifest.json`
- `typia.schema.json`
- `typia.openapi.json`
- `typia-validator.php`

If persistence is enabled for the parent block, it additionally gains:

- `api.openapi.json`
- `api-types.ts`
- `api-validators.ts`
- `api.ts`
- `interactivity.ts`
- `render.php`
- `api-schemas/*.schema.json`
- `api-schemas/*.openapi.json`

In persistence-enabled compound scaffolds, `src/blocks/<parent>/api.openapi.json` is the canonical REST surface document for the parent block. The `api-schemas/*.schema.json` files remain the runtime contract artifacts, and `api-schemas/*.openapi.json` files remain per-contract compatibility fragments.

## Step 3: Parent and Child Roles

The parent block is the only block users insert directly.

- block name: `create-block/compound-demo`
- editor UI: heading, intro text, and an `InnerBlocks` area
- save behavior: stores the composed child markup

The child block is an internal implementation detail.

- block name: `create-block/compound-demo-item`
- `supports.inserter: false`
- `parent: ['create-block/compound-demo']`
- minimal title/body editing UI

## Step 4: How the Parent Tracks Child Blocks

The parent keeps child definitions in `src/blocks/<parent>/children.ts`.
Each entry in `COMPOUND_CHILD_SPECS` describes where the child belongs and
which instances to create. A new parent starts with **First Item** and
**Second Item**. Change `templateInstances` to customize the starter content.

The parent's `index.tsx` registers `DEFAULT_CHILD_TEMPLATE` with the
block type. A nested container gets its own template from
`getChildTemplate(metadata.name)`. A leaf has no child template.

[WordPress 7.2 and Gutenberg 23.8](https://developer.wordpress.org/news/2026/09/whats-new-for-developers-september-2026/#inner-block-templates-move-into-block-settings)
read the template from these settings when inserting a block. If the
Gutenberg plugin is active, its version takes precedence. In earlier
editors, the generated PHP enables the `InnerBlocks` template prop so a new
block still starts with children. The preset controls `templateLock`,
orientation and the appender in either editor. The allowed children are
declared in `block.json`.

To check a new build, insert an empty parent and confirm that it has two
items. Then open a saved freeform parent with a single custom item. Edit a
different paragraph, save and reload. The parent should still have only
that custom item. [Try the migration demo](../guides/playground.md) to
check how a rule can update existing children.

With persistence enabled, PHP renders the parent's heading and intro
from the block comment. The parent's `save.tsx` returns
[`<InnerBlocks.Content />`](https://developer.wordpress.org/block-editor/how-to-guides/block-tutorial/creating-dynamic-blocks/)
so the post also contains each child. Test with a custom heading and a
single edited item. Both should survive a reload and appear in the
front-end preview. If two starter items come back, check the
[upgrade steps for older projects](https://github.com/imjlk/wp-typia/blob/main/UPGRADE.md#preserve-the-text-and-children-of-php-rendered-blocks).

## Step 5: How the Child Stays Internal

The child `block.json` keeps the block out of the global inserter:

```json
{
  "name": "create-block/compound-demo-item",
  "parent": ["create-block/compound-demo"],
  "supports": {
    "html": false,
    "inserter": false,
    "reusable": false
  }
}
```

This pattern is useful when the child block exists only to structure the parent implementation, not as a reusable standalone block. Parent and child editors still use validated attribute updaters and surface Typia validation errors inside the editor UI.

## Step 6: Add Another Child Block Type

Use the generated extension workflow when the parent needs another hidden child block type:

```bash
npm run add-child -- --slug faq-item --title "FAQ Item"
```

That command:

- creates `src/blocks/compound-demo-faq-item/`
- updates `scripts/block-config.ts`
- updates `src/blocks/compound-demo/children.ts`
- keeps the starter template unchanged for this hidden leaf

To add a nested container and one starter child instead, run

```bash
npm run add-child -- --slug section --title "Section" --container
npm run add-child -- --slug note --title "Note" --ancestor section
```

A new parent now includes a section with a note. If the block has already
shipped, review what the new structure means for [existing posts](../guides/check-saved-posts.md).

After adding the child block type, run:

```bash
npm run sync
```

`npm run sync` is the common-case entrypoint. `npm run sync-types` remains available when you want metadata-only control; it stays warn-only by default, `npm run sync-types -- --fail-on-lossy` fails only on lossy WordPress projection warnings, and `npm run sync-types -- --strict --report json` emits a CI-friendly JSON report while failing on every warning.

## Step 7: Optional Persistence on the Parent

When you pass `--data-storage` or `--persistence-policy`, only the parent block gets persistence wiring.

That means:

- the parent becomes a dynamic block with `render.php`
- the parent gets typed REST contracts and an Interactivity API store
- the child block remains a pure static content container

This is a good fit for patterns like:

- tab sets with a persisted counter or status
- step lists with aggregate interaction tracking
- experiment containers where the top-level block owns state and children own content

## Step 8: Build and Test

Run the normal scaffold lifecycle:

```bash
npm run sync
npm run build
```

If you enabled persistence on the parent block:

```bash
npm run sync-rest
```

Use `npm run sync` for the common-case metadata + REST refresh before `npm run build`, `npm run check:code`, or commit. `npm run sync-rest` remains available when you only want to refresh the parent REST layer, but it now fails fast when the block metadata artifacts are stale, so run `npm run sync` or `npm run sync-types` first when needed. The generated `dev` workflow watches the relevant sync steps for compound scaffolds, `npm run start` still runs them as one-shot syncs, and both `npm run build` and `npm run check:code` verify that the checked-in artifacts are already current. They do not create migration history.

Then load the plugin in your WordPress environment and verify:

- the parent block appears in the inserter
- the child block does not appear in the global inserter
- inserting the parent seeds two child items
- save and reopen keeps the block valid
- the frontend renders the parent plus child content

## What's Next?

1. Add custom inspector controls to the parent block
2. Use `npm run add-child -- --slug ... --title ...` when you need another hidden child type
3. Enable persistence on the parent when you need count-like behavior
4. Adapt the pattern for tabs, steps, carousels, or experiment containers

## Additional Resources

- [Basic Block Tutorial](./basic-block-tutorial.md)
- [Persistence Block Tutorial](./persistence-block-tutorial.md)
- [API Reference](../reference/api.md)
- [WordPress Inner Blocks Handbook](https://developer.wordpress.org/block-editor/how-to-guides/block-tutorial/nested-blocks-inner-blocks/)
