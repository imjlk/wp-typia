---
title: 'Migration Guide'
---

A hidden notice saved in v1 should still be hidden when an editor opens it
in v3, edits a different paragraph and saves. [Check a real draft](./check-saved-posts.md)
to see how the value can change even when WordPress accepts the HTML.

- **Before changing a released block**, keep its original attributes,
  `supports`, `save` and sample posts. [Capture the first snapshot](#first-release)
  while the code still matches that release.
- **When you change the block**, sync the current metadata and generate
  a direct migration from each older version. Review the proposed mappings
  and the fixture values. Follow the [Migration Tutorial](../tutorials/migration-tutorial.md)
  for a complete release.
- **Before deploying**, test the rules and open old posts in the new editor.
  Preview PHP output for dynamic blocks before and after saving.

For a new project, add `--with-migration-ui` to a supported scaffold to
capture `v1` and include the editor dashboard. Run the `migration:*` and
`sync-types` commands below from the plugin root. To try the reference app,
use [`examples/my-typia-block`](https://github.com/imjlk/wp-typia/tree/main/examples/my-typia-block).
The repository root has separate `examples:*` commands for its build and tests.

## What stays the source of truth

- `src/types.ts` describes the current block contract.
- `block.json` is generated from that contract for WordPress.
- `typia.manifest.json` v2 keeps richer Typia constraints, explicit default markers, and supported discriminated union metadata.
- Migration version labels like `v1`, `v2`, and `v3` track schema lineage only. They do not replace your package version, plugin version, OpenAPI `info.version`, or block attribute `schemaVersion`.

## Terminology note

In this guide, a migration snapshot always means a schema-lineage artifact under
`src/migrations/versions/`. It captures an older block contract so deprecated
entries, migration rules, fixtures, and verification can stay aligned with a
previous release.

That is separate from any application-level snapshot your product may use for
content review, export history, notification workflows, or other domain state.
Those app-level snapshots are not migration artifacts by default and should not
be stored under `src/migrations/` unless you are intentionally extending the
migration system for that purpose.

## Breaking reset for old workspaces

Older semver-based migration workspaces are no longer supported in place. If
you still have `currentVersion`, `supportedVersions`, or semver-named snapshot
or rule paths under `src/migrations/`, the CLI now fails early and asks you to:

1. back up `src/migrations/` if needed
2. remove or reset the old migration workspace
3. rerun `wp-typia migrate init --current-migration-version v1`

## Snapshot model

Legacy versions are stored as generated snapshots.

Single-block legacy projects may still use the original flat layout:

- `src/migrations/versions/<label>/block.json`
- `src/migrations/versions/<label>/typia.manifest.json`
- `src/migrations/versions/<label>/save.tsx`

New `--with-migration-ui` scaffolds use the multi-block-aware layout instead:

- `src/migrations/versions/<label>/<blockKey>/block.json`
- `src/migrations/versions/<label>/<blockKey>/typia.manifest.json`
- `src/migrations/versions/<label>/<blockKey>/save.tsx`

Those snapshots are committed so the project can keep deprecated Gutenberg
entries and migration rules aligned with old releases of the block schema. They
are not a generic content-version archive for application data.

## First release

After adopting an older project into the migration workflow:

```bash
bun run migration:init
```

This bootstraps the migration workspace and stores the first snapshot at `v1`.

For retrofit workflows, `migration:init` now auto-detects the common first-party
layouts:

- single-block projects using `src/block.json`, `src/types.ts`, and `src/save.tsx`
- legacy single-block projects still using root `block.json` plus `src/types.ts` and `src/save.tsx`
- multi-block projects using `src/blocks/*/block.json`

When `src/blocks/*` is present, every detected block target is added to
`src/migrations/config.ts`, including scaffolded hidden compound child blocks.

If you scaffolded with `--with-migration-ui`, that initialization already
happened during scaffold creation and you do not need to run `migration:init`
again.

For example, a retrofitted multi-block config now starts like this:

```ts
export const migrationConfig = {
  currentMigrationVersion: 'v1',
  supportedMigrationVersions: ['v1'],
  snapshotDir: 'src/migrations/versions',
  blocks: [
    {
      key: 'compound-parent',
      blockName: 'create-block/compound-parent',
      blockJsonFile: 'src/blocks/compound-parent/block.json',
      manifestFile: 'src/blocks/compound-parent/typia.manifest.json',
      saveFile: 'src/blocks/compound-parent/save.tsx',
      typesFile: 'src/blocks/compound-parent/types.ts',
    },
  ],
} as const;
```

Custom layouts can still skip auto-detection and author `src/migrations/config.ts`
manually.

## Previewing an edge before scaffold

The migration CLI now has two read-only preview entrypoints:

- `wp-typia migrate wizard`: interactive, TTY-only legacy-version discovery
- `wp-typia migrate plan --from-migration-version <label>`: scriptable preview when you already know the legacy migration version

Both commands stop after previewing one selected `from -> to` edge. They do not
write rules, fixtures, snapshots, or generated artifacts.

Use `wp-typia migrate wizard` when you want the CLI to show the configured
legacy migration versions first and let you pick one. Use
`wp-typia migrate plan --from-migration-version <label>` when you already know the migration version
you want to inspect and just need a read-only summary of:

- the current migration version
- available legacy migration versions
- the selected migration edge
- included and skipped block targets
- per-block diffs and risk summaries
- the exact next commands to run

For example:

```bash
wp-typia migrate wizard
wp-typia migrate plan --from-migration-version v1
```

## New schema version

A snapshot records the block as it is when you run `migration:snapshot` or
`migration:release`. Capture the version you are about to replace before
you edit the source. After you change the attributes or saved markup, use a
new migration label.

### The first snapshot still has the starter fields

The scaffold takes a v1 snapshot before you customize the block. After
syncing, `migration:doctor` compares the first snapshot with the current
block, including its saved markup. Differences produce a warning and leave
the files untouched. A damaged snapshot or stale generated registry still
fails the check.

- **Someone has saved a v1 block, including in a draft, or v1 has shipped.**
  Keep the original v1 and run `npm run migration:release -- --migration-version v2`.
- **No version has shipped and no saved content uses v1.** Check every block
  in the project first. Run `npm run migration:snapshot -- --migration-version v1 --force`
  to replace the starter snapshot, then `npm run migration:doctor`.

If the snapshot is missing or damaged, recover it from version control before
continuing.

### Check what changed

Starting with CLI 0.31.0, `migration:release` stops with a nonzero exit
status if all blocks match the current snapshot. It runs `sync-types`
first, then compares manifest attributes, the block name, API version,
attributes, supports and the captured save source. A change to one block
is enough. A rebuilt script, reordered JSON keys or a new title alone
leaves the migration label, snapshots, rules and fixtures in place.

If you only changed a rule, run `npm run migration:scaffold -- --all` and
verify the current version. The comparison covers the save source itself.
If you changed only a helper it imports, check the rendered HTML separately.
Use the explicit `migration:snapshot` steps below to record an intentional
new label with the same inputs.

### Protect saved versions

Start from the source that shipped. If you edited the block before
capturing v1, use a separate checkout of the original release to create
the v1 snapshot. Review and commit it before applying your edits.
Running `migrate init` again keeps the existing configuration and history.

Before advancing the version, `snapshot` and `release` check the existing
`block.json`, `typia.manifest.json` and `save.tsx` files. If the check stops,
restore the reported file from the original release and retry. When a
future version folder already exists, compare its contents to the config
before you move it aside or restore the matching config.

If a generated import points to a missing manifest under
`src/migrations/versions/`, `sync-types` can stop first with `TS2307`.
In a project that already has `src/migrations/config.ts`, run
`npm run migration:init` with CLI 0.31.0. It checks the saved history
before syncing and names the file to restore from the original release.

If an older version listed in the config has lost its folder, restore
the folder from that release. In a multi-block project, keep the rules
and fixtures too. They help the CLI distinguish a deleted snapshot from
a block that was introduced later.

If you advance an empty workspace from v1 to v2 with `snapshot`, the
CLI records `src/migrations/versions/v1/empty-workspace.json`. Commit that
file. It tells the CLI that a block first added at v2 has no v1 definition.
An empty folder alone cannot establish that. Add a block before using
`migrate release` so there is a definition to migrate.

If an older CLI did not write this file, check the original v1 release.
Only if its migration config had `blocks: []` and no blocks shipped,
record `{"version":"v1","blocks":[]}` in the file above. For a release
that had blocks, restore the snapshots from that release.

With wp-typia 0.30.1 or later, targeting an existing **older** version
prints a warning and keeps its files. If that version never shipped and
you intentionally need to replace it, commit a backup, check out its
source, then run `wp-typia migrate snapshot --migration-version v1 --force`
with the correct label. This replaces the snapshot immediately and leaves
the current version unchanged. Do not use it to recover a shipped snapshot.

Refreshing the **current** label still writes the files. The CLI prints
a note when its attributes change or when a new version matches the
previous attributes across all blocks. Check changes to the save markup
even if the attributes match.

When the block schema changes:

1. Change `src/types.ts`, and the code that reads renamed attributes.
2. Release the new version:

   ```bash
   npm run migration:release -- --migration-version v2
   ```

   This snapshots `v2`, scaffolds an edge from every older version to `v2`,
   regenerates `src/migrations/generated/`, and runs `doctor` and `verify`.
   Existing rules and fixtures are kept. If the project has no migration
   helpers, scaffolding also supplies `src/migrations/helpers.ts`. To fix
   a missing helper import in an older workspace, run
   `npm run migration:scaffold -- --all` with the updated CLI.

3. If the release stops because a rule needs review, review it: check the
   auto-applied renames, accept or reject suggested renames, review suggested
   transforms, and adjust nested paths such as `settings.label` if object or
   union fields moved. Then delete the `TODO MIGRATION` comments, empty
   `unresolved`, and run `migration:scaffold -- --all` so the generated files
   reflect the rule.
4. Add fixture cases from real legacy payloads, with the values they must
   produce.
5. Run `migration:doctor`, `migration:verify` and `migration:fuzz`.
6. Use the dashboard dry-run before a batch migration.

The steps `migration:release` runs are also commands of their own:

```bash
npm run migration:snapshot -- --migration-version v2
npm run migration:diff -- --from-migration-version v1
npm run migration:scaffold -- --all
npm run migration:doctor
npm run migration:verify
npm run migration:fuzz -- --iterations 25 --seed 1
```

`migration:scaffold -- --all` writes an edge from every older version with a
snapshot; `--from-migration-version <label>` writes one. For a later release,
`migration:release -- --migration-version v3` writes `v1 -> v3` and
`v2 -> v3`. Each edge migrates directly to the current version.
The CLI lists earlier rules such as `v1-to-v2.ts` so you can compare
decisions. The v3 registry skips rules targeting v2. Keep old rules and
fixtures in version control to document when each block existed. Before
archiving any files, check for imports in custom rules and retain the
original inputs for your tests.

The generated project scripts run `wp-typia migrate …` through the version of
`wp-typia` pinned in `package.json`, and `migration:doctor`, `migration:verify`
and `migration:fuzz` pass `--all`. Run `wp-typia migrate <command>` directly to
target one legacy version with `--from-migration-version <label>`.

## Preview earlier decisions

Suppose v1 saved `schemaVersion` as a number and you already reviewed its
conversion to a string for v2. Now v3 adds an unrelated field. WordPress
opens a v1 post **directly** in v3. You need a v1 to v3 rule, even if the
conversion stays the same.

Before taking a v3 snapshot, sync the current files. Give the preview the
next label so it can compare the v2 destination with your synced block.

```bash
npm run sync
npx wp-typia@latest migrate preview-reuse --all --to-migration-version v3 --format text
```

After `migration:release -- --migration-version v3` creates the new rule
files, omit the target label. Narrow the preview to the v1 source if you
want to compare just that rule.

```bash
npx wp-typia@latest migrate preview-reuse --from-migration-version v1 --format text
```

The preview shows the earlier and current rule paths, the original line
numbers and entries you can review. If the earlier rule used a custom
transform for `schemaVersion`, you might see

```text
EXISTING renameMap["show"] (line 22): Already in the new rule.
CANDIDATE transforms["schemaVersion"] (line 28): Same source and unchanged target contract. Review before copying.
  schemaVersion: (legacyValue) => String(legacyValue ?? ''),
```

| Result      | What to do                                                                                                                 |
| ----------- | -------------------------------------------------------------------------------------------------------------------------- |
| `CANDIDATE` | Compare the old decision with your intended result. Copy the entry into the matching map only if it still applies.         |
| `AUTOMATIC` | The next scaffold can infer this rename or conversion. Check the generated rule after scaffolding.                         |
| `EXISTING`  | The current rule already contains this decision. Keep one copy.                                                            |
| `REVIEW`    | Inspect the indicated field in the earlier file. The contract changed, a decision conflicts, or a transform needs context. |

To reuse decisions you have reviewed, first scaffold the current version.
Preview each source separately when you want to accept just one direct
rule. The following command copies **all eligible entries for v1** across
the selected blocks.

```bash
npx wp-typia@latest migrate preview-reuse --from-migration-version v1 --apply --format text
git diff -- src/migrations/rules
```

`APPLIED` means the command copied a decision into the current rule.
`--all --apply` selects every eligible source. Running it again leaves
existing entries alone. An explicit future version is preview-only. The command
never creates a missing rule, executes project code or changes a fixture.
Look for review notes on missing or unsupported rules.

Save your edits before applying. The CLI reserves the selected files
with temporary `.wp-typia-reuse.lock` files. On a filesystem without hard
links, use the read-only preview and copy the decisions by hand. If another
editor saves during apply, check the diff and any `.original` path in the
error. Previously updated rules can remain changed. After an interrupted
apply, confirm that no writer is active, recover a missing rule from its
original and review any remaining locks before removing them.

### Reuse a reviewed value map

Map reuse requires CLI 0.34 or later. Check the version pinned in your
`migration:*` scripts before following this example.

Suppose v1 stored `small`, `medium` or `large`. The v1 → v2 rule mapped
those names to `14`, `20` and `28`. When v3 adds an unrelated field, the
v1 → v3 rule may need the very same table. Run a preview from the project
root after scaffolding v3.

```bash
npx wp-typia@latest migrate preview-reuse --from-migration-version v1 --format text
```

If the new rule already has `small: 14` and the other two values are
`null`, the report lists the remaining decisions.

```text
CANDIDATE conversions["iconSize"] (line 32): Same saved members and target contract. Fill only the matching null entries.
  Fill map entries {"medium":20,"large":28}
```

Review the numbers, then repeat with `--apply`. It fills only literal
`null` entries in the current table. The command preserves comments, type
annotations and completed entries. A rename can supply a different input
to a completed table, so the preview checks its saved values too.

Review any changed field contract, conflicting fixture, different mapping
or transform override. Check that `fromVersion` and `toVersion` match each
fixture's filename. A mismatched fixture blocks reuse for the affected rule.
Loss approvals stay on their original edge. An earlier mapping cannot
authorize another loss.

Check numeric limits before applying a table. For example, `2147483648`
falls outside `int32`. Integers beyond JavaScript's safe range and formats
the preview cannot validate, such as email, stay in `REVIEW`. Check those
decisions with the project validator and a saved fixture.

Run `migrate upgrade-rules --all` to review expectations for the new edge.
The `preview-reuse` JSON report includes `kind: "conversions"` and `values`
for proposed or applied table entries. After applying the same decisions,
the next preview reports `EXISTING`.

When you release v4, `--all` checks v1 → v3 and v2 → v3 separately. If
`large` meant 24 pixels in v1 and 32 in v2, each new direct rule keeps its
own answer. Test a saved post from each version. If the old blocks stored
identical attributes and markup, the editor may have no way to
[identify which rule to use](./migration-faq.md#what-if-the-saved-html-is-still-valid).

### Reuse renames and transforms

Literal renames and self-contained scalar transforms can also be copied.
For example, `String(value ?? '')` can move with the rule. A transform
that calls a project helper stays for manual review, along with any rename
that supplies its input. The command clears corresponding rename and
type-change markers only on an untouched scaffold. An edited file retains
its comments, TODOs and unresolved entries.

Check every remaining TODO, including suggestions you declined in the past.
Preserve other mappings and any custom helpers. Review `migrateInnerBlocks()`
separately. Clear only the `unresolved` entries you have addressed. Add a
fixture that checks the result, such as `7` becoming `"7"`. Then run
`migration:scaffold -- --all`, `migration:doctor`, `migration:verify` and
`migration:fuzz`, and [reopen both versions in WordPress](./playground.md).

The comparison uses the latest configured destination before the selected
target. It reads literal mappings and inline transforms from TypeScript
without importing the rules or running sync. The default preview does
not write files. It compares
the containing attribute, including nested fields, defaults, constraints and
WordPress storage. It cannot prove that custom code still expresses the
right behavior. A missing rule or an unsupported declaration requires
manual review. For a scriptable report, use `--format json` and inspect
`data.report.previews`.

## Generated rule files

Scaffolded rules live in:

```text
src/migrations/rules/<from>-to-<to>.ts
```

Block-aware scaffolds scope those files per target:

```text
src/migrations/rules/<blockKey>/<from>-to-<to>.ts
```

Edge fixtures now live next to them:

```text
src/migrations/fixtures/<from>-to-<to>.json
```

Or, for block-aware scaffolds:

```text
src/migrations/fixtures/<blockKey>/<from>-to-<to>.json
```

Each fixture case has a `name` and a legacy `input`, and may list `expected`
values keyed by attribute path, such as `show` or `settings.label`.
`migrate verify` migrates the input, validates the result with the current
validator, and compares every `expected` path; paths that are not listed are
not compared. Scaffolded fixtures expect the defaults of added attributes, and
their rename cases save a value that differs from the default and expect it
under the new name.

From CLI 0.34, a declarative conversion gets its own cases. For example,
changing `schemaVersion` from a number with default `1` to an unrestricted
string with default `"1"` can produce this case and a second case for `0`.

```json
{
  "name": "conversion:schemaVersion->schemaVersion",
  "input": { "schemaVersion": 42 },
  "expected": { "schemaVersion": "42" }
}
```

Returning `"1"` for every post now fails this case even though it is a string.
If you want `"v42"`, write a transform for that key and test the intended
result. Add a real input and its expected output for ambiguous renames,
array items, union branches and constraints that prevent a safe sample.
For an existing project, [preview missing assertions](#upgrade-older-rules-and-fixtures)
before changing any saved tests.

Automatic cases are filled for you:

- copy compatible fields
- fill new defaults
- drop removed fields
- normalize additive object and array changes
- preserve compatible discriminated union branches
- auto-apply renames whose types match, whose names are similar or known
  synonyms (such as `isVisible` and `show`), and that have no close rival
- auto-apply the same renames for nested leaves inside objects and supported
  union branches

### Map fields inside array items and union branches

`renameMap` and `transforms` are keyed by attribute path, and `migrate()`
does not look inside array items. A key such as `rows[].heading` has no
effect, and the saved values fall back to the default. When a field inside
array items is renamed, the scaffold leaves the rename for review and
suggests a transform on the array instead:

```ts
export const transforms: TransformMap = {
  rows: (legacyValue) =>
    Array.isArray(legacyValue)
      ? legacyValue.map((item: Record<string, unknown>) => ({
          ...item,
          heading: item.title,
        }))
      : legacyValue,
};
```

The helpers then fit each item to the current item type: a field the type no
longer has is dropped, and a missing field gets its default.
`migration:doctor` fails on `renameMap` or `transforms` keys inside array
items, including renames that earlier versions applied without review.

A transform on an object or union attribute receives the whole saved value,
and its result replaces that value. Use one to move a value out of a removed
union branch. The result must match a current branch, or the attribute falls
back to its default:

```ts
export const transforms: TransformMap = {
  linkTarget: (legacyValue) => {
    const saved = legacyValue as { href?: string; kind?: string };
    return saved.kind === 'url'
      ? { kind: 'post', postId: Number(saved.href?.split('?p=')[1]) }
      : legacyValue;
  },
};
```

Check both with a fixture case that saves a real value and lists the result,
for example `"expected": { "rows.0.heading": "Saved text" }`.

`migration:doctor -- --strict` also asks which transform keeps each removed
value. List the old item fields under the array's key in `transformSources`,
and check the whole array in `expected` in the same case:

```json
{
  "transformSources": { "rows": ["rows[].title"] },
  "cases": [
    {
      "name": "saved row titles",
      "input": { "rows": [{ "title": "Saved text" }] },
      "expected": { "rows": [{ "heading": "Saved text" }] }
    }
  ]
}
```

Object and union transforms are listed under their own key in the same way.
They need the `src/migrations/helpers.ts` that 0.34 scaffolds. An older copy
skips these transforms and resolves the fields one by one, so
[compare it with a fresh scaffold](#upgrade-older-rules-and-fixtures) first.
`migrate scaffold` keeps an existing copy. Until the helper is updated,
`migrate doctor` fails with a `Rule helpers` check for each rule that has
such a transform, and a fixture case that checks the transformed value makes
`migration:verify` fail.

### Convert changed types with declarative conversions

When an attribute changes type or gets stricter constraints, the scaffold
looks for a declarative conversion before asking for a transform. The rule
then declares `conversions`, and the runtime is generated into
`src/migrations/generated/conversions.ts`.

- The scaffold can generate `numberFromString`, `stringFromNumber` and
  `wrapArray` automatically when the contracts allow it. For example,
  `^(0|[1-9][0-9]{0,14})$` is a reversible format for an unrestricted
  number. Review broader patterns such as `^[0-9]+$` before enabling the
  conversion. An identifier such as `"007"` becomes `7`, an empty string can
  fall back to the default, and large integers can lose precision. Keep the
  field as text if the original spelling matters.
- Enum changes whose members the new type rejects get a `valueMap`. Fill every
  `null`. For `iconSize` changing from `'small' | 'medium' | 'large'` to a
  number from 12 to 48:

  ```ts
  export const conversions: ConversionMap = {
    iconSize: {
      kind: 'valueMap',
      map: {
        small: 14,
        medium: 20,
        large: 28,
      } satisfies Record<'small' | 'medium' | 'large', number | null>,
    },
  };
  ```

  `satisfies` makes a missing or unknown member a compile error.
  `migration:doctor` checks for unfilled entries, missing required members
  and values the new type rejects. Both `migration:verify` and
  `migration:fuzz` exercise the legacy members and compare the migrated
  sizes with the table. After filling the table, run `npm run migration:scaffold -- --all`
  to refresh generated files. Then [preview the missing cases](#upgrade-older-rules-and-fixtures)
  with `wp-typia migrate upgrade-rules --all --format text`. The preview
  includes members that keep their old values.

  A default size of `20` still passes the new type. Review the proposed
  case for `large` against an actual saved notice. You can also add a case
  by hand. Keep any other required fields from your notice.

  ```json
  {
    "name": "saved large notice",
    "input": { "content": "Saved", "iconSize": "large" },
    "expected": { "iconSize": 28 }
  }
  ```

  Apply the reviewed expectations, then run `npm run migration:verify -- --strict`.
  A later edit that maps `large` to `20` will conflict with the saved case.

- Lossy conversions are only suggested as comments: `firstItem` (array to
  scalar), `truncate` (shorter `maxLength`), `clamp` (narrower minimum or
  maximum), and conversions that can discard values under the two contracts,
  such as changing an unrestricted string to a number. To use one,
  uncomment it, resolve the review item, and record why losing saved values is
  acceptable in the edge fixture:

  ```json
  {
    "approvedLossy": {
      "title": "Titles longer than 10 characters are shortened in v2."
    }
  }
  ```

  `migration:doctor --strict` fails when a lossy conversion has no reason.

A hand-written transform with the same key replaces its conversion. Include
an input and an expected value for that transform too. See the
[Typed Migration Conversions RFC](../maintainers/typed-migration-conversions-rfc.md)
for the design.

In new projects, `npm run check:code` also flags unfinished maps and missing
reasons while you edit a rule. The [ttsc migration check](./wordpress-lint.md#check-migration-conversions)
uses `src/migrations/generated/conversion-checks.json`. Regenerate this file
with `npm run migration:scaffold -- --all` after changing a mapping or a
source path. Keep running strict doctor and verify to check saved values.

### Ask about the saved values

Before editing a rule, ask the block author what should happen to old
content. To collect the questions for a script or an agent, sync the
project and request JSON.

```bash
npm run sync
npx wp-typia@latest migrate diff --from-migration-version v1 --format json
```

Each entry in `data.report.blocks` identifies one block and the two
versions. A proposed rename can produce this item in `questions`.

```json
{
  "kind": "rename",
  "source": "buttonText",
  "target": "buttonLabel",
  "message": "Should saved values of \"buttonText\" move to \"buttonLabel\"?"
}
```

Use the answer to decide whether to add `buttonLabel: 'buttonText'` to
`renameMap`. Verify a saved label such as `Read more` reaches the new
field. For a conversion, ask for one old value and its intended result.
For a removal, confirm that losing the value is intentional.

The report compares schemas before running any rule. `valuesAtRisk` lists
old paths that can lose data if left unmapped. Check the actual rule and
run `migrate doctor` before concluding that a value will be lost.
Automatic renames appear in `renames` without a confirmation question.

A matching type alone is an `INFO` hint. For example, removing `className`
and adding `subtitle` leaves the new default in place. The removal still
appears in the value loss report. An automatic rename reserves both paths,
so `content` cannot also supply `subtitle` after it moves to `headline`.
A new enum that excludes old strings cannot accept a direct rename.

Manual work is still required for:

- plausible renames that share a word, such as `buttonText` and
  `buttonLabel` or `schemaVersion` and `schemaRevision`. Check whether the
  new field should keep the saved value before editing `renameMap`
- removals: a removed attribute is dropped, and `migrate diff` lists it under
  "Values dropped on migration". Map it in `renameMap` or a transform to keep
  its value
- type changes without an automatic conversion
- enum values the new type rejects, lossy operations or stricter formats
- semantic transforms
- discriminator changes or branch removals in discriminated unions
- renamed fields inside array items, such as `rows[].title` and
  `rows[].heading`. [Map them in a transform on the array](#map-fields-inside-array-items-and-union-branches)

Scaffolded rules expose:

- `renameMap`: `currentField -> legacy.path`
- `conversions` for declarative type or constraint changes when applicable
- `transforms`: field-level semantic overrides. A transform on an object or
  union attribute replaces the whole value
- `unresolved`: issues that must be resolved before `verify`
- `migrate()`: the generated edge implementation used by deprecated entries and batch migration

`migration:doctor` is the deep read-only audit for migration-enabled workspaces.
Use root `wp-typia doctor` for environment readiness and lightweight workspace
source-tree drift checks. Use `migration:doctor` when you want to verify:

- migration block targets stay aligned with the current workspace `BLOCKS` inventory
- snapshot directories and required files
- generated `registry.ts`, `deprecated.ts`, `verify.ts`, and `fuzz.ts`
- missing or empty edge fixtures
- unresolved `TODO MIGRATION:` markers and entries left in a rule's `unresolved`
- `renameMap` or `transforms` keys inside array items, which have no effect
- rules written before the manifest import was typed, which fail type checking
- deprecated / generated registry drift
- fixture coverage for defaults, renames, active conversions, transforms and supported union branches

The generated TypeScript files are compared without regard to formatting, so
running `npm run format` or another formatter that only rewraps them does not
make `migration:doctor` report drift. A change to the code itself still fails.
JSON formatting changes to `conversion-checks.json` are also accepted.
The PHP registry is compared byte for byte.

`migration:doctor` also prints a `WARN Value loss` line for every removed
attribute that no `renameMap` entry reads, and a `NOTE` when a version changes
the type or the value of an attribute but keeps every attribute name.
A value-loss warning is non-blocking. Before releasing, confirm each removal
is intentional or map the stored value and assert the result.
Use saved posts to check whether the editor can distinguish that version. See
[Deprecated Gutenberg entries](#deprecated-gutenberg-entries).

The value-loss warning describes the typed migration rule. WordPress can
also store attributes through block supports. For example, if you remove
`className` from your type, a custom CSS class can still survive in the
editor when the block supports custom classes. Check both the rule output
and the block comment after saving a draft.

### Require a decision for every removed value

Use strict mode in CI to stop before running a migration with unreviewed
removals or missing fixture assertions. Run it on your own block project.

```bash
npm run migration:doctor -- --strict
npm run migration:verify -- --strict --deprecations
```

For a new version, `npm run migration:release -- --migration-version v2 --strict`
keeps the snapshot, rules and fixtures for review if the checks fail. Resolve
the reported issues and run the two commands above. The version already exists.

For example, if `buttonText` becomes `buttonLabel`, map it with
`renameMap`, then add a case that checks the original text reached the new
field. If the author **intentionally removed** the old `badge` field,
record the decision alongside `cases` in that block's `v1-to-v2.json` fixture.
Keep the existing cases and version labels.

```json
{
  "fromVersion": "v1",
  "toVersion": "v2",
  "approvedDrops": {
    "badge": "The campaign ended and existing badges must disappear."
  },
  "cases": [
    { "name": "default", "input": {} },
    {
      "name": "button label",
      "input": { "buttonText": "Buy", "badge": "Sale" },
      "expected": { "buttonLabel": "Buy" }
    }
  ]
}
```

For a parent rename such as `settings: 'options'`, the check follows each
child. If `settings.text` survives but `options.badge` disappears, only
`options.badge` needs a decision.

A transform can combine multiple old values through its second argument.
Declare those removed sources in the same fixture and check the result.
For instance, a `fullName` transform that combines two names can use this
fragment alongside the fixture's version labels and remaining cases.

```json
{
  "transformSources": { "fullName": ["firstName", "lastName"] },
  "cases": [
    {
      "name": "combined name",
      "input": { "firstName": "Ada", "lastName": "Lovelace" },
      "expected": { "fullName": "Ada Lovelace" }
    }
  ]
}
```

Doctor checks the active transform key and the declared input and output
paths without executing the rule. Verification runs the transform. A
declaration alone cannot suppress a warning.

Each approval needs an exact removed path and a non-empty reason.
A stale path, wildcard or incorrect version fails strict checks. Other blocks
and later versions require their own review. The warning stays visible even
for approved removals. Regenerating fixtures with `--force` replaces your
handwritten decisions along with the test cases.

Strict checks read literal rule maps and flag gaps in generated expectations
and custom conversions. Use concrete object literals for `renameMap` and
`transforms`. Run `migrate upgrade-rules --all` to preview missing cases.
Only verification runs the rules and compares values. Include realistic inputs
for each branch of custom code and test the result in WordPress.

### Refresh fixtures

`migration:fixtures` is the explicit refresh path for edge fixtures. Without
`--force`, existing fixture files are preserved and reported as skipped. Use
`--force` when you want the CLI to refresh those files from the current
generated edge output.

In TTY usage, `migration:fixtures -- --force` asks once before overwriting
existing fixture files and reports how many files will be replaced. In
non-interactive usage, `--force` still overwrites immediately so scripted flows
stay compatible. `--all` does not change that overwrite rule by itself; it only
widens the set of legacy migration versions and block targets considered for
generation.

`migration:fuzz` is intentionally separate from `migration:verify`. `verify` stays deterministic and fixture-driven, while `fuzz` replays fixture cases and then generates seeded random current samples with `validators.random()`, converts the safe subset back into legacy-shaped inputs, migrates them, and validates the result against the current Typia validator.

High-confidence renames are written into `renameMap` automatically. Ambiguous candidates stay unresolved, and semantic-risk coercions are emitted as suggested transform bodies with unresolved markers left in place. Nested authoring uses the current-path convention:

- `settings.label`
- `cta.href`
- `linkTarget.url.href`

### Exercise deprecation callbacks

A passing rule can still be connected to the wrong deprecation. In a
trusted plugin, run

```bash
wp-typia migrate verify --all --deprecations
wp-typia migrate verify --from-migration-version v1 --deprecations
```

The usual verification runs first. The extra check executes the generated
`isEligible` and `migrate` callbacks with the local ttsx compiler. It checks
metadata, preserves a block lock and compares migrated values with the
direct rule. It also checks that a migrated block no longer matches a legacy
version. Only the selected migration callbacks run. As with regular
verification, keep rule modules safe to import.

To simulate saved comment attributes, the check omits defaults, local
values and fields sourced from HTML. When those attributes identify one
older schema, the matching callback must select it. Check the reported
count of identifiable cases. Add an explicit non-default input when a
fixture only exercises defaults.

The check uses a temporary TypeScript file beside `deprecated.ts` and
substitutes inert functions for the browser-only save imports. It removes
the temporary file after the check. Open real saved posts in WordPress to
check markup validation, inner block rendering and editor behavior.

If unresolved `TODO MIGRATION:` markers or unresolved entries remain, `migration:verify` fails on purpose.

If `verify` or `fuzz` report missing generated inputs, rerun
`migration:scaffold -- --from-migration-version <label>` for the missing edge and then
`migration:doctor -- --all` to confirm the workspace is back in sync.

`wp-typia migrate wizard` is TTY-only by design. If you are in a
non-interactive shell, use `wp-typia migrate plan --from-migration-version <label>` instead.

## Upgrade older rules and fixtures

A project generated by 0.29.4 can have a rule that passes an untyped JSON
import to `resolveMigrationAttribute()`. The source files `manifest-document.ts`
and `manifest-defaults-document.ts` can also lack `with { type: 'json' }`.
Node needs this attribute when it loads the manifest during verification.

In 0.30.1, a type-change fixture can use a string placeholder for a field
that used to be a number. A transform that always returns the same string
can pass even if it discards every saved value.

CLI 0.31 added typed samples for transform suggestions. Use 0.34 or later
for declarative conversions and for transforms on object and union attributes. Commit your files and lockfile first. Update
the CLI version in your `migration:*` scripts.
Compare your runtime dependencies,
`src/migrations/helpers.ts` and `webpack.config.js` with a fresh scaffold, and
install the updated dependencies. Keep the original snapshots and any custom
transforms. If a current manifest is missing, run `npm run sync-types` first.

The following command prints a unified diff. It never writes project files
or runs your sync scripts. For a single source version, replace `--all` with
`--from-migration-version v1`. The source wrappers are shared by all versions.

```bash
npx wp-typia@latest migrate doctor --all --format text
npx wp-typia@latest migrate upgrade-rules --all --format text
```

Check the proposed imports and test expectations against saved posts.
An older rename test can pass because the input equals the new default.
For a matching case without `expected`, the preview can add a separate case
ending in `:expected` and keep the original input. For an unrecognized
import, follow the manual review notice and parse the JSON with
`parseManifestDocument()`.

For example, the [type-change fixture](https://github.com/imjlk/wp-typia-examples/blob/main/migration-type/src/migrations/fixtures/migration-type/v1-to-v2.json)
checks that a saved number `2` becomes the string `"2"`. In an older project,
look for a `transform:schemaVersion->schemaVersion:expected` case alongside
the old one. If your rule formats that value differently, adjust the expected
string to match your intended result when you review the patch.

Look for `NOTE Fixture assertions` in the doctor report. A case can have
the right name and pass verification while checking only an unrelated
field. For example, checking `"alignment": "left"` alone lets a conversion
that always returns `"dropped"` pass. The diagnostic names the fixture,
the input and the missing target. This is advisory by default and fails
strict checks. Missing required cases still fail the separate coverage check.

The generator looks for a representative input and tries to include a
valid zero, `false` or empty string. Check the cases against real posts,
especially when an optional parent has required fields or an array has a
fixed length. If the CLI cannot construct a valid example, add a saved
input and its expected result by hand.
For example, the conversion from a saved number to a string tests
`42 → "42"` and `0 → "0"` when both numbers are allowed. A completed
`valueMap` gets one example for each saved member. The preview can add these
examples to an older fixture or to one created before the table was filled.
It preserves existing assertions, approvals and custom cases. It compares
reviewed inputs with the conversion even when new samples differ. For
example, raising the maximum from 100 to 120 means a saved `101` should
now stay `101`. An old expectation of `100` needs review. An ordinary doctor run reports gaps. Strict checks
require the missing assertions.

The CLI checks generated defaults, automatic renames and conversions with
a known expected value. It also checks scalar renames and transforms you
enabled in the rule, even if the original suggestion had no example.
For a reviewed, one-to-one scalar rename, `upgrade-rules` can propose a
separate `:expected` case. It uses the old field as input and expects the
same value on the new field, choosing a value distinct from the default.
The preview leaves existing cases intact. Newly generated fixtures include
the case when the rule is already resolved.

The rename check skips ambiguous sources, nested paths, changed constraints
and fields with a custom transform. It never runs the rule to decide the
correct output. For a mapping such as `schemaRevision: 'schemaVersion'`, put the
saved number in `input.schemaVersion` and assert `expected.schemaRevision`
in the same case. You decide what value is correct. For an added default,
leave that field out of the input.
A custom case name is fine. Keep existing assertions and add the converted
value to the same case, or add a separate example.

```json
{
  "name": "transform:schemaVersion->schemaVersion",
  "input": { "alignment": "left", "schemaVersion": 2 },
  "expected": { "alignment": "left", "schemaVersion": "2" }
}
```

Keep any other required input fields. If your original input is a string
placeholder, preserve it and add a separate case using a saved number.

You can edit the files yourself or save the output to a patch. For example,
from the project root in a POSIX shell, inspect the exact file you plan to apply.

```bash
patch_file="$(mktemp)"
npx wp-typia@latest migrate upgrade-rules --all --format text > "$patch_file"
cat "$patch_file"
```

If there are diff hunks and you accept them, run the following in the same
shell. Skip this step when there is no patch or you edited the files by hand.

```bash
git apply --check "$patch_file" && git apply "$patch_file"
```

Refresh the generated registrations and run the checks below. `scaffold` keeps
existing rules and fixture files. Avoid `fixtures --force` when you need to keep
custom cases. Check that `build/` excludes `migrations/versions/` and reopen a
saved post in WordPress. If a transform changes a value unexpectedly, restore
the affected files from your saved commit and review the rule.

```bash
npm run migration:scaffold -- --all
npm run migration:doctor
npm run migration:verify
npm run migration:fuzz -- --seed 1
npm run check:code
npm run build
```

## Deprecated Gutenberg entries

The CLI also regenerates:

- `src/migrations/generated/registry.ts`
- `src/migrations/generated/deprecated.ts`
- `src/migrations/generated/verify.ts`

Block-aware scaffolds use scoped generated directories such as:

- `src/migrations/generated/<blockKey>/registry.ts`
- `src/migrations/generated/<blockKey>/deprecated.ts`
- `src/migrations/generated/<blockKey>/verify.ts`
- `src/migrations/generated/<blockKey>/fuzz.ts`
- `src/migrations/generated/index.ts`

`src/index.tsx` wires `deprecated` into `registerBlockType`, so legacy blocks can be upgraded through the normal Gutenberg deprecation flow.

Each generated deprecation entry takes `attributes`, `supports` and
`apiVersion` from the legacy snapshot's `block.json`, and `save` from the
snapshot's `save.tsx`.

WordPress does not carry `supports` or `apiVersion` from the current block
type into a deprecation, so the legacy values are needed to validate markup
that supports added.

When the markup still validates, WordPress can run a deprecation through
[`isEligible`](https://developer.wordpress.org/block-editor/reference-guides/block-api/block-deprecation/).
This matters for dynamic blocks that return `null` from `save` and for
attributes stored in the block comment that never appear in the HTML.

The generated check selects at most one entry using the raw saved values.
It ignores support attributes such as `align`, `lock` and `className`.

- With a legacy-only key, the newest matching definition wins. It must
  include every stored schema key and match any distinguishable scalar types.
- From CLI 0.31.0, a stored top-level number, string or boolean can also
  identify an older version. The saved type must differ from today's type
  and match a single legacy definition. The generator checks the manifest
  and `block.json` together. A stored `false` or `0` counts.
- A missing value, HTML-sourced field, local attribute, nested change or
  constraint change alone cannot identify a version. If more than one
  older version matches by type alone, the editor skips this selection.

Regenerate the deprecations after upgrading the CLI. A matching entry still
needs valid legacy markup and a reviewed transform. Check the saved block
comment after reopening a draft from each version.

`migrate()` returns attributes only. A rule for a block that saves inner
blocks, such as a compound parent, can also export `migrateInnerBlocks()`.
The scaffolded rule shows it as a comment:

```ts
import type { BlockInstance } from '@wp-typia/block-types/blocks/registration';

export function migrateInnerBlocks(
  innerBlocks: BlockInstance[],
  input: Record<string, unknown>,
): BlockInstance[] {
  return innerBlocks;
}
```

`input` holds the legacy attributes of the block itself. After you add the
function, run `migrate scaffold --all`: the generated deprecation then returns
`[attributes, innerBlocks]`. The inner blocks' own deprecations still run for
changes to the inner block types; use `migrateInnerBlocks()` for changes that
depend on the parent, such as moving a value from the parent into its items.
`migrate verify` does not run it, so cover it in an editor test.

The rules return only the block's own attributes, and WordPress replaces the
attributes of a migrated block with what `migrate` returns. The generated
`migrate` therefore keeps the attributes that block supports add, such as
`lock`, `metadata` or `style`, as the block stored them.

Opening a post can migrate a block in memory without changing the stored post.
To check persistence, edit the body, save the draft and reopen it. The
repository's editor tests do this for a static block with wide alignment, a
dynamic block saved as a single comment and a compound block with two items.
They also check the dynamic block's PHP output, a valid block migrated through
`isEligible` and a current block that must stay as it is.

The generated `verify.ts` and `fuzz.ts` run in Node. They import the rules,
fixtures and validators, but not `deprecated.ts`, which loads the legacy save
components and the WordPress editor packages.

`migrate scaffold` does not rewrite a rule or fixture file that exists. A rule
written before `@wp-typia/project-tools` typed its manifest import fails
`check:code` with TS2345 on `resolveMigrationAttribute()`, and
`migration:doctor` reports it. [Preview the upgrade](#upgrade-older-rules-and-fixtures)
or wrap the manifest import in `parseManifestDocument()` and keep the custom
parts of the rule.

## Dashboard and site scan

The reference app and `--with-migration-ui` scaffolds include an editor-side
migration dashboard that can:

- scan posts for legacy block attributes
- summarize version distribution
- preview migration work with before/after payloads
- batch-migrate matching blocks
- export markdown and JSON reports

This scan is REST-based and stays on the JavaScript side. It does not depend on PHP migration code.

Dry-run and batch execution share the same `autoMigrate()` path, so the preview you see in the dashboard is the same migration logic that will be applied during writes.

For compound scaffolds, the dashboard entrypoint lives on the parent block, but
the scan and migration runtime cover both the parent and the scaffolded hidden
child blocks.

That same parent-plus-hidden-child coverage now applies to retrofitted compound
projects when `migration:init` discovers both block directories under
`src/blocks/*`.

The dashboard preview now highlights:

- changed field paths
- discriminated union branch matches
- migration risk summary buckets (`additive`, `rename`, `semanticTransform`, `unionBreaking`)
- validation errors
- unresolved/manual review badges
- compact post summaries with expandable before/after payload detail

## Example pack

The reference app also ships a reference-only example pack at:

```text
src/migrations/examples/rename-transform-union/
```

It demonstrates:

- a top-level rename
- a nested path rename
- a semantic transform
- a discriminated union branch change that still needs manual review

The example pack does not register itself into `supportedMigrationVersions` and does not affect runtime migration execution.

## Server-side foundation

The reference app and other migration-capable projects can also ship:

- `typia-validator.php`
- `typia-migration-registry.php`
- `render.php`

`render.php` demonstrates the intended server boundary: normalize with the generated validator, validate the supported subset, and render only when the payload is safe. Migration execution still stays JS-first.
