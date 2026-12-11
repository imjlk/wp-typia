---
title: 'Migration Tutorial: Ship a Second Version of a Block'
---

This tutorial changes the attributes of a block that is already in use and
keeps the content that was saved with the old attributes. It renames two
attributes, adds one, and lets `wp-typia` generate the deprecations, the
migration rule and the tests. The [Migration Guide](../guides/migrations.md)
is the reference for every command used here.

The tutorial uses `npm`. With another package manager, swap the generated
project commands accordingly.

## What you will build

Version 1 of the block stores `isVisible` and `schemaVersion`. Version 2:

- renames `isVisible` to `show`
- renames `schemaVersion` to `schemaRevision`
- adds an optional `subtitle`

At the end, a post saved with version 1 opens in the version 2 editor with
`show` and `schemaRevision` filled in from the old values.

## Step 1: Create a block with migrations enabled

```bash
npx wp-typia create my-block --template basic --with-migration-ui --package-manager npm --yes --no-install
cd my-block
npm install
```

`--with-migration-ui` sets up `src/migrations/`. It records the block as it
is now as migration version `v1`:

```text
src/migrations/config.ts                     currentMigrationVersion: 'v1'
src/migrations/versions/v1/my-block/         block.json, typia.manifest.json, save.tsx
```

That snapshot is what saved v1 content looks like. Ship the plugin, and posts
start to store blocks such as:

```html
<!-- wp:my-block/my-block {"content":"Hello","isVisible":false,"schemaVersion":3} -->
<div class="wp-block-my-block-my-block is-hidden" hidden aria-hidden="true">
  …
</div>
<!-- /wp:my-block/my-block -->
```

:::note[When to snapshot]
A snapshot records the source as it is when you run the command. Take one each
time you release: `v1` when v1 ships, `v2` when v2 ships. If you change v1
before it ships, refresh its snapshot with
`npm run migration:snapshot -- --migration-version v1` first, so `v1` matches
what users actually saved.
:::

## Step 2: Change the attributes

Edit `src/types.ts`. Rename the two attributes and add `subtitle`:

```diff
-  isVisible?: boolean & tags.Default<true>;
+  show?: boolean & tags.Default<true>;
   …
-  schemaVersion?: number & tags.Type<'uint32'> & tags.Default<1>;
+  schemaRevision?: number & tags.Type<'uint32'> & tags.Default<1>;
+  /**
+   * Subtitle shown under the content
+   */
+  subtitle?: string & tags.MaxLength<200> & tags.Default<''>;
```

Then update the code that reads the old names: `attributes.isVisible` in
`src/save.tsx` and `src/edit.tsx`, and the `schemaVersion` entry in the
inspector's hidden fields in `src/edit.tsx`.

## Step 3: Record version 2

```bash
npm run migration:snapshot -- --migration-version v2
```

The command first runs `sync-types`, which regenerates `block.json`,
`typia.manifest.json` and `typia-validator.php` from `src/types.ts`. It then
stores the result as `v2` and makes `v2` the current version.

## Step 4: Preview the change

```bash
npm run migration:diff -- --from-migration-version v1
```

```text
Migration diff: v1 -> v2
Safe changes: 7
Manual changes: 0

Safe changes:
  - content: copy (compatible primitive field)
  - alignment: copy (compatible primitive field)
  - className: copy (compatible primitive field)
  - id: copy (compatible primitive field)
  - subtitle: add-default (default "")
  - show: rename (legacy field isVisible)
  - schemaRevision: rename (legacy field schemaVersion)

Auto-applied renames:
  - show <- isVisible (high-confidence compatible field, score 0.90)
  - schemaRevision <- schemaVersion (name-similar compatible field, score 0.75)

Risk summary: additive=1, removal=0, rename=2, semanticTransform=0, unionBreaking=0
```

The diff found both renames because the types match and the names are
similar. Check that every rename it applies is one you made. A rename it is
less sure of is only suggested, and stays out of the rule until you accept it.

## Step 5: Generate the migration

```bash
npm run migration:scaffold -- --from-migration-version v1
```

This writes two files you own and may edit:

- `src/migrations/rules/my-block/v1-to-v2.ts`: the migration rule
- `src/migrations/fixtures/my-block/v1-to-v2.json`: v1 inputs for the tests

It also regenerates the files under `src/migrations/generated/`, including
`deprecated.ts`, which `src/index.tsx` passes to `registerBlockType`.

The rule maps each v2 attribute to where its value comes from in v1:

```ts
export const renameMap: RenameMap = {
  show: 'isVisible',
  schemaRevision: 'schemaVersion',
};

export const transforms: TransformMap = {};

export const unresolved = [] as const;
```

## Step 6: Resolve what needs review

This change needs no review, so `unresolved` is empty. Other changes leave
work for you:

- **A suggested rename** appears as a commented line in `renameMap` and an
  entry in `unresolved`. Uncomment the line if it is right.
- **A type change** such as `number` to `string` appears with a suggested
  body in `transforms` and a `TODO MIGRATION` comment in `migrate()`. Review
  the transform and uncomment it.

When the rule is done, delete its `TODO MIGRATION` comments, empty
`unresolved`, and run `migration:scaffold` again. That regenerates
`src/migrations/generated/` from the edited rule; it does not overwrite the
rule or the fixture.

## Step 7: Check the migration

```bash
npm run migration:doctor
npm run migration:verify
npm run migration:fuzz -- --iterations 25 --seed 1
```

```text
PASS Rule unresolved my-block/my-block @ v1: No unresolved entries remain
PASS Rule manifest my-block/my-block @ v1: Uses a typed manifest
PASS Risk summary my-block/my-block @ v1: additive=1, removal=0, rename=2, semanticTransform=0, unionBreaking=0
PASS Migration doctor summary: 23/23 checks passed
Verified v1 -> v2 (3 case(s))
Migration fuzzing passed for my-block/my-block
```

- `migration:doctor` checks that the snapshots, rules, fixtures and generated
  files agree, and that no rule still has unresolved items.
- `migration:verify` migrates every fixture case and validates the result with
  the v2 validator.
- `migration:fuzz` does the same for random v1 inputs.

Then build and check the project as usual:

```bash
npm run check
npm run build
```

## Step 8: Open old content in the editor

Activate the new build and open a post saved with v1. The editor upgrades the
block through the generated deprecation:

- The hidden block from Step 1 saved `is-hidden` markup. v2 renders that markup
  only for `show: false`, so the editor tries the v1 deprecation, which
  migrates `isVisible: false` to `show: false`.
- A block whose markup did not change, such as one that only stored
  `schemaVersion: 3`, is still valid in v2. The generated `isEligible` sees the
  v1-only attribute and migrates it to `schemaRevision: 3`.

The migrated attributes are saved the next time the post is saved. To upgrade
every post at once, open the migration dashboard in the block's inspector,
scan the site, preview the changes and run the batch migration.

## What wp-typia handles for you

| Change                                       | What happens                                                   |
| -------------------------------------------- | -------------------------------------------------------------- |
| Added attribute with a default               | Filled in automatically                                        |
| Removed attribute                            | Dropped automatically; the diff lists it as a removal          |
| Rename with the same type and a similar name | Applied automatically; check it in the diff                    |
| Rename the diff is less sure of              | Suggested; you accept it in `renameMap`                        |
| Type change, such as `number` to `string`    | Transform suggested; you review it in `transforms`             |
| Stricter enum or format                      | Listed in `unresolved`; you write the transform                |
| Type change of a block whose markup is valid | Not migrated in the editor; `migration:doctor` prints a `NOTE` |
| Inner blocks                                 | Not supported: `migrate()` returns attributes only             |

## Next steps

- Read the [Migration Guide](../guides/migrations.md) for multi-block
  projects, retrofitting an existing block, nested paths and union attributes.
- Release v3 the same way: snapshot `v3`, then scaffold an edge from each older
  version you still support, `v1` and `v2`.
