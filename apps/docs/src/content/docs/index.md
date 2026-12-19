---
title: Build and migrate WordPress blocks
description: Define block attributes in TypeScript and keep older posts editable as the schema changes.
---

A hidden notice can become visible when someone edits a different paragraph
and saves the post. The block may still look valid. [Open an old draft and
check the saved values](./guides/check-saved-posts.md) in WordPress Playground.

Use `wp-typia` to define today's block in TypeScript and test how older
posts will open after your next release.

## [Migrate a released block](./tutorials/migration-tutorial.md)

Rename `isVisible` to `show` without losing a saved `false`. Follow a v1
post through the editor in [WordPress Playground](https://playground.wordpress.net/?blueprint-url=https://imjlk.github.io/wp-typia/playground/migration.json)
or read the [migration FAQ](./guides/migration-faq.md) for dynamic and nested blocks.
Try [six working examples](./guides/playground.md) to see how a type change,
a direct upgrade to v3 and edits to inner blocks affect saved content.

## Before and after: a label becomes pixels

Suppose `iconSize: 'small' | 'large'` becomes `iconSize: number`. By hand,
`block.json`, the TypeScript attributes and `deprecated` must agree on what
each saved label becomes. A missed mapping can reset the size to the new
default, and markup that no longer matches asks for **Attempt Block
Recovery**.

With `wp-typia`, change the type and release v2. The scaffold writes a
`valueMap` whose `small` and `large` entries are `null`. `ttsc` flags each
`null` while you edit, for example `Fill conversions["iconSize"].map["small"].`
Fill in `small: 16` and `large: 28`, then run
`npm run migration:verify -- --strict`. The
[conversion guide](./guides/migrations.md#convert-changed-types-with-declarative-conversions)
shows the full rule and fixture.

[Try the migration in WordPress Playground](https://playground.wordpress.net/?blueprint-url=https://imjlk.github.io/wp-typia/playground/migration-demo.blueprint.json):
a draft saved by v1 opens as v2 with 28px and 16px icons and no recovery
warning.

## [Start a new block](./tutorials/basic-block-tutorial.md)

For the `basic` template, edit `src/types.ts` and run `npm run sync` to
keep WordPress metadata and runtime validation in step. Other
[templates](./guides/templates.md) have their own layouts and setup steps.
To create a basic block with a v1 snapshot, run

```bash
npx wp-typia create my-block --template basic --with-migration-ui --package-manager npm --yes
```

## [Adopt an existing project](./guides/create-block.md)

Keep your plugin's PHP registration and editor components. Run
`npx wp-typia init` in the plugin root to preview the type files and sync
scripts. The [retrofit guide](./guides/retrofit-init.md) explains which
layouts can add migration history separately.

## Reference

[Compatibility](./reference/compatibility.md) · [CLI](./reference/cli.md) ·
[API overview](./reference/api.md) · [Architecture](./guides/architecture.md) ·
[Migration guide](./guides/migrations.md)
