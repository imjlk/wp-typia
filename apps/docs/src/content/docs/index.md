---
title: Build and migrate WordPress blocks
description: Define block attributes in TypeScript and keep older posts editable as the schema changes.
---

Define your block's attributes in TypeScript. When they change, `wp-typia`
generates deprecations, migration rules and fixtures for older posts.

## [Migrate a released block](./tutorials/migration-tutorial.md)

Rename `isVisible` to `show` without losing a saved `false`. Follow a v1
post through the editor in [WordPress Playground](https://playground.wordpress.net/?blueprint-url=https://imjlk.github.io/wp-typia/playground/migration.json)
or read the [migration FAQ](./guides/migration-faq.md) for dynamic and nested blocks.
Try [five working examples](./guides/playground.md) to see how a type change,
a direct upgrade to v3 and edits to inner blocks affect saved content.

## [Start a new block](./tutorials/basic-block-tutorial.md)

Choose a [template](./guides/templates.md) and generate a plugin. For a
single block with a v1 snapshot, run the following command.

```bash
npx wp-typia create my-block --template basic --with-migration-ui --package-manager npm --yes
```

## [Adopt an existing project](./guides/create-block.md)

Run `npx wp-typia init` from your plugin root to preview the type files and
sync scripts. Read the [retrofit guide](./guides/retrofit-init.md) before
applying the plan.

## Reference

[Compatibility](./reference/compatibility.md) · [CLI](./reference/cli.md) ·
[API overview](./reference/api.md) · [Architecture](./guides/architecture.md) ·
[Migration guide](./guides/migrations.md)
