---
title: 'Migration Tutorial: Ship a Second Version of a Block'
---

An editor hid a notice in v1. New notices start out visible in v2.
After the editor corrects a typo elsewhere in the post and saves it, the
old notice must stay hidden. [Try the save and reopen test](../guides/check-saved-posts.md)
in your browser or follow along in a local plugin.

You will rename two attributes and add a third. `wp-typia` generates the
deprecation, rule and fixtures. You decide which saved values must survive.
The [Migration Guide](../guides/migrations.md) covers each command.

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

To try both editor paths, run `npm run build` and activate the v1 plugin on a
test site. Create a draft. In **Code editor**, paste these two blocks. If you
chose a different name or namespace, adjust the block comments and CSS
classes to match your build.

<!-- prettier-ignore -->
```html
<!-- wp:my-block/my-block {"content":"Hidden notice","isVisible":false} -->
<div class="wp-block-my-block-my-block wp-block-my-block-block is-hidden" hidden aria-hidden="true"><div class="wp-block-my-block-block__content" data-align="left"><p>Hidden notice</p></div></div>
<!-- /wp:my-block/my-block -->

<!-- wp:my-block/my-block {"content":"Visible notice","schemaVersion":3} -->
<div class="wp-block-my-block-my-block wp-block-my-block-block"><div class="wp-block-my-block-block__content" data-align="left"><p>Visible notice</p></div></div>
<!-- /wp:my-block/my-block -->
```

Switch back to **Visual editor** and save the draft. The first block has
hidden markup. In the second block, the only sign of the old schema is
`schemaVersion` in its comment. Close the editor until Step 6.

:::note[When to snapshot]
A snapshot records the source as it is when you run the command. Take one each
time you release. The draft in Step 1 already depends on `v1`. Keep its
snapshot and use `v2` for the next change.

In a fresh project with **no saved blocks and no published version**, the
starter snapshot can differ from your first design. Sync the project, then
run `npm run migration:snapshot -- --migration-version v1 --force` and
`npm run migration:doctor`. This replaces v1 for every block in the project.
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

In `src/edit.tsx`, change every use of `isVisible` to `show`, including the
inspector label and `paths` list. Change `schemaVersion` to `schemaRevision`
in the inspector's hidden fields. In `src/save.tsx`, change
`attributes.isVisible` to `attributes.show`. Leave the v1 snapshot intact.

## Step 3: Release version 2

```bash
npm run migration:release -- --migration-version v2
```

`migration:release` does the whole release in one command:

1. It runs `sync-types`, which regenerates `block.json`, `typia.manifest.json`
   and `typia-validator.php` from `src/types.ts`, and stores the result as
   snapshot `v2`. `v2` becomes the current version.
2. It compares every older version with `v2` and writes, for each one, a
   migration rule and its test cases. Here that is the `v1 -> v2` edge:
   - `src/migrations/rules/my-block/v1-to-v2.ts`: the migration rule
   - `src/migrations/fixtures/my-block/v1-to-v2.json`: v1 inputs and the
     values the migration must produce
3. It regenerates `src/migrations/generated/`, including `deprecated.ts`,
   which `src/index.tsx` passes to `registerBlockType`.
4. It checks the result and stops if a rule still needs review.

This release stops:

```text
Migration diff: v1 -> v2
Safe changes: 8
Manual changes: 0

Safe changes:
  - content: copy (compatible primitive field)
  - alignment: copy (compatible primitive field)
  - className: copy (compatible primitive field)
  - id: copy (compatible primitive field)
  - schemaRevision: add-default (default 1)
  - subtitle: add-default (default "")
  - schemaVersion: drop (field removed from current schema)
  - show: rename (legacy field isVisible)

Values dropped on migration:
  - schemaVersion: saved values are lost unless renameMap or a transform reads them

Auto-applied renames:
  - show <- isVisible (high-confidence compatible field, score 0.90)

Suggested renames:
  - schemaRevision <- schemaVersion (name-similar compatible field, score 0.80)

Risk summary: additive=2, removal=1, rename=2, semanticTransform=0, unionBreaking=0
Scaffolded src/migrations/rules/my-block/v1-to-v2.ts
FAIL Rule TODOs my-block/my-block @ v1: Migration rule still contains TODO MIGRATION: markers: src/migrations/rules/my-block/v1-to-v2.ts
FAIL Rule unresolved my-block/my-block @ v1: schemaRevision: rename candidate from schemaVersion
WARN Value loss my-block/my-block @ v1: schemaVersion is not in the current schema, so saved values are dropped on migration. Map it in renameMap or a transform to keep it.
Release v2 needs review before it ships.
```

`show <- isVisible` was applied: the types match and `show` and `isVisible`
are known synonyms. `schemaRevision <- schemaVersion` was only suggested:
the types match, but the names share only `schema`, and a guess here would
move a value into the wrong attribute. Until you decide, `schemaVersion` is
dropped, and the release says so.

## Step 4: Review the rule

Open `src/migrations/rules/my-block/v1-to-v2.ts`. The rule maps each v2
attribute to where its value comes from in v1. The suggested rename is a
commented line in `renameMap` and an entry in `unresolved`:

```ts
export const renameMap: RenameMap = {
  show: 'isVisible',
  // schemaRevision: 'schemaVersion',
};

export const transforms: TransformMap = {};

export const unresolved = [
  'schemaRevision: rename candidate from schemaVersion',
] as const;
```

`migrate()` also has a comment at the attribute:

```ts
    // TODO MIGRATION: consider renameMap['schemaRevision'] = 'schemaVersion'
    schemaRevision: resolveMigrationAttribute(
```

The rename is right, so accept it:

1. Uncomment `schemaRevision: 'schemaVersion',` in `renameMap`.
2. Delete the `TODO MIGRATION` comment.
3. Empty `unresolved`: `export const unresolved = [] as const;`

Check your pinned CLI version when the type also changes. From 0.34,
changing a number to an unrestricted string at the same path generates
`stringFromNumber` and a fixture that checks the resulting text. With
earlier versions, review the suggested transform.

If you also accept a rename manually, check the rule for the new key.
Scaffolding preserves your edits. Add the conversion and a saved-value
expectation if either is missing. When an enum loses a member, decide what should
replace it in the [conversion table](../guides/migrations.md#convert-changed-types-with-declarative-conversions).
To remove a field intentionally, record the reason in the fixture's
`approvedDrops` for strict verification.

Then regenerate `src/migrations/generated/` from the edited rule:

```bash
npm run migration:scaffold -- --all
```

`migration:scaffold` keeps existing rules and fixtures. It fills in missing
files and refreshes the generated code.

## Step 5: Check the migration

The generated cases check the new subtitle and the automatic rename to
`show`. You chose the other rename yourself. A rule that silently resets
the revision to its default of `1` could still pass both cases.

Run `npx wp-typia@latest migrate upgrade-rules --all --format text` to
preview an extra case for a reviewed rename. You can also use a real saved
value, as we do here. Keep one case that tests the renamed field.

Append this object to the `cases` array in
`src/migrations/fixtures/my-block/v1-to-v2.json`. It uses the visible
notice from Step 1 and checks that its saved revision survives.

```json
{
  "name": "visible notice saved in v1",
  "input": { "content": "Visible notice", "schemaVersion": 3 },
  "expected": { "schemaRevision": 3 }
}
```

Run the checks with all three cases in place.

```bash
npm run migration:doctor
npm run migration:verify
npm run migration:fuzz -- --iterations 25 --seed 1
```

```text
PASS Risk summary my-block/my-block @ v1: additive=2, removal=1, rename=2, semanticTransform=0, unionBreaking=0
PASS Migration doctor summary: 23/23 checks passed
Verified v1 -> v2 (3 case(s))
Migration verification passed for my-block/my-block
Migration fuzzing passed for my-block/my-block
```

- `migration:doctor` checks that the snapshots, rules, fixtures and generated
  files agree, and that no rule still has unresolved items.
- `migration:verify` migrates every fixture case, validates the result with
  the v2 validator, and compares it with the case's `expected` values.
- `migration:fuzz` does the same for random v1 inputs, without `expected`.

The fixture lists what each case must produce:

```json
{
  "expected": { "show": false },
  "input": {
    "content": "",
    "alignment": "left",
    "isVisible": false,
    "className": "",
    "schemaVersion": 1
  },
  "name": "rename:isVisible->show"
}
```

The rename case uses `false` because the default is `true`. A rule that
lost the saved value would fail this check. Add cases for other v1 content
your site depends on, then check and build the project.

```bash
npm run check
npm run build
```

## Step 6: Open old content in the editor

Activate the new build and open a post saved with v1. The editor upgrades the
block through the generated deprecation:

- The hidden block from Step 1 saved `is-hidden` markup. v2 renders that markup
  only for `show: false`, so the editor tries the v1 deprecation, which
  migrates `isVisible: false` to `show: false`.
- The second block still has valid markup in v2. The generated `isEligible`
  sees the v1-only attribute and migrates `schemaVersion: 3` to
  `schemaRevision: 3`.

Add a paragraph below both blocks. Save the draft and reopen it. Check
**Code editor** for `"show":false` on the hidden block and
`"schemaRevision":3` on the second example. Check the front end too.
Opening a post alone leaves its database content unchanged.

For a site with many posts, use the migration dashboard in the block's
inspector to scan and preview the affected posts before running a batch
migration.

## What wp-typia handles for you

| Change                                          | What happens                                                     |
| ----------------------------------------------- | ---------------------------------------------------------------- |
| Added attribute with a default                  | Filled in automatically                                          |
| Removed attribute                               | Warns about loss. Strict mode requires a decision                |
| Rename with the same type and a similar name    | Applies it automatically. Check the diff                         |
| Less certain rename                             | Suggests an entry for `renameMap`                                |
| Number to plain string at the same path (0.34+) | Generates `stringFromNumber` and a saved-value test              |
| Enum member removed (0.34+)                     | Generates a `valueMap`. You choose the replacement               |
| Shorter text limit (0.34+)                      | Can suggest `truncate`. Review the loss or write a transform     |
| Type change with valid markup                   | Migrates when a stored scalar distinguishes a single old version |
| Inner blocks                                    | Changed by your rule's `migrateInnerBlocks()`                    |

## Next steps

- Read the [Migration Guide](../guides/migrations.md) for multi-block
  projects, retrofitting an existing block, nested paths and union attributes.
- Release v3 the same way: `npm run migration:release -- --migration-version v3`
  writes an edge from each older version, `v1` and `v2`, straight to `v3`.
