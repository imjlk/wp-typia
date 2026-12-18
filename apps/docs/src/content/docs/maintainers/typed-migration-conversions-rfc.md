---
title: 'Typed Migration Conversions RFC'
description: 'How to preserve saved attribute values across block versions and verify the result of a conversion.'
---

A post saved with `iconSize: 'large'` should reopen with the size the author
chose for `large`. If that size is `28`, the new default of `20` is a
migration bug even when both numbers pass the new validator.

## Status

[PR #1326](https://github.com/imjlk/wp-typia/pull/1326) implemented seven
declarative conversions. The [migration guide](../guides/migrations.md#convert-changed-types-with-declarative-conversions)
covers the current workflow. The review below uses
[main at 25c8750a](https://github.com/imjlk/wp-typia/tree/25c8750accaaeda775f57ccd99848a9428ea1b96).

**Implementation status.** The rule syntax stays the same. The first
follow-up covers the [release checks](#release-checks) in the pull request
test suite. Automatic numeric parsing is limited to canonical, bounded
integer patterns. New fixtures and the read-only upgrade preview cover the
active conversions. The same smoke scenario runs on locally packed
candidates and the public release. `preview-reuse` can fill missing table
members on a new edge. The [ttsc check](../guides/wordpress-lint.md#check-migration-conversions)
uses the CLI's classification to flag missing decisions while editing.

## Problem

A Notice Callout block used to store `'small' | 'medium' | 'large'`. Its new
`types.ts` accepts integer sizes from 12 to 48. The two manifests can tell
that the old values need conversion. Only the block author can decide how
many pixels each name meant.

That decision belongs to one block and one source and destination version.
[WordPress tries each deprecation against the original saved content](https://developer.wordpress.org/block-editor/reference-guides/block-api/block-deprecation/).
A v3 block needs direct v1 → v3 and v2 → v3 rules. A v1 → v2 decision can
inform the first rule, but WordPress will not run it as an intermediate step.

## Classes

The current scaffold uses three classes for changes it recognizes.

| Class     | Examples                                                                                                 | What the author sees                                           |
| --------- | -------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Automatic | `stringFromNumber`, `numberFromString` for recognized numeric patterns, `wrapArray` for compatible items | An active entry when the planner considers the conversion safe |
| Mapping   | `valueMap` for a string or number enum                                                                   | A table with `null` for each member the new type rejects       |
| Lossy     | `firstItem`, `truncate`, `clamp`, free text to number                                                    | A commented suggestion and a review item                       |

The scaffold writes `src/migrations/generated/conversions.ts` when a diff
proposes conversions or a rule declares them. Samples come from the legacy
manifest because the snapshots omit the old `types.ts`.

## Mapping syntax

The author fills the generated table in the edge rule. A completed example
for `v1-to-v2.ts` looks like this.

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

`satisfies` checks the keys. Doctor can check the entries against both
manifests without executing the rule. Members the new type already accepts
can pass through unchanged. A hand-written entry in `transforms` for the
same destination takes precedence over the conversion.

## Lossy approval

To opt into a proposed truncation, the author enables the entry in the rule,
resolves its review item and records a reason in the edge fixture.

```json
{
  "approvedLossy": {
    "title": "The card displays only the first 10 characters. The full title remains in the linked post."
  }
}
```

`approvedLossy` covers conversion of a retained field. `approvedDrops` covers
removal of a saved field. Both decisions are local to the edge.

## Release checks

Run these cases against a generated Notice Callout project with a default
size of `20`. The middle column records the review results. The last column
defines the regression tests.

| Reproduction                                                                                                                | Observed result                                                                                        | Required result                                                                    |
| --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------- |
| Replace the generated `iconSize` assignment with `20` and keep the completed table above.                                   | Strict doctor, verify and fuzz pass with the generated default fixture.                                | Verify rejects `large → 20` and reports the expected `28`.                         |
| Replace `valueMap` with `numberFromString` for the same enum.                                                               | Both `small` and `large` become the default `20` and strict checks pass.                               | Doctor flags the incompatible operation and identifies the legacy members at risk. |
| Clear the TODO and `unresolved` for a shorter `title` without enabling `truncate` or supplying a transform.                 | Strict checks pass and overlong text can become the empty default.                                     | The unresolved decision remains visible and blocks strict verification.            |
| Convert `"9007199254740993"` under `^[0-9]+$` or `""` under `^[0-9]*$`.                                                     | The planner marks both safe. One rounds to `9007199254740992` and the other falls back to the default. | Both source domains require review.                                                |
| Change `settings.count` from number to string and add required `settings.unit` with no default. Reverse the property order. | One order loses the review item, the other loses the conversion.                                       | Both orders produce the same conversion and review item.                           |
| Add `extra-small` and `extra-large` to the enum.                                                                            | The multiline `Record` lacks a comma between type arguments. `ttsc` reports `TS1005`.                  | Short and multiline tables compile and reject missing keys.                        |
| Insert a literal space after `^` in the generated numeric regular expression.                                               | Doctor treats the edit as formatting. Saved `"42"` becomes the default `3`.                            | Doctor detects the changed expression and accepts a formatter-only rewrite.        |

### Run the checks before publishing

`migration-conversions.test.ts` and `migration-generated-format.test.ts`
now run in the [migration execution shard](https://github.com/imjlk/wp-typia/blob/main/scripts/run-project-tools-test-shard.ts)
and the matching project-tools package script. At the reviewed revision the
full project-tools coverage job runs on push. The pull request shard skipped
both files before this change.

The [original published CLI smoke](https://github.com/imjlk/wp-typia/blob/25c8750accaaeda775f57ccd99848a9428ea1b96/scripts/lib/migration-smoke.mts#L298-L365)
expected `schemaVersion: number → string` to stop for review. The original
candidate completed v2 with three cases and no assertion for that field,
so the smoke failed after the publishing step.

`bun run test:publish-install-smoke` now runs the same migration scenario
as the public npm check. It installs the packed CLI in a fresh project and
runs the pinned scripts offline. No publishing credentials are needed.

1. Release v2 with two renames, two added defaults, a removed CSS class
   and automatic `42 → "42"` and `0 → "0"`. Require a reason for dropping
   `className`. Substitute a constant `"dropped"`, assert verification fails,
   restore the rule and confirm a no-change v3 release leaves no snapshot.
2. Remove `justify` from the allowed alignments. Check that both v1 → v3
   and v2 → v3 stop at an unfilled table. Choose `center` for v1 and
   `right` for v2 so that a fallback to `left` fails on either edge. Verify
   that the preview adds only that assertion to each fixture and preserves
   existing approvals. Save the reviewed cases, then run strict verification,
   fuzz, the WordPress lint probe, `check:code` and a production build.

The [editor test](https://github.com/imjlk/wp-typia/blob/main/tests/e2e/migration-deprecations.spec.ts)
adds a separate check with a PHP-rendered block. Both old versions store
`justify`. The rule for v1 maps it to `center` and the rule for v2 maps
it to `right`. The saved `isVisible` and `show` keys identify the correct
version even when both return empty HTML. Check the selected value in the
editor, the saved block comment and a second parse. A default of `left`
or another version's mapping would still satisfy the type.

## Design decisions

### Resolve the operation that will run

1. Collect every changed, added and removed path before classifying any of
   them. Include required children, even when a sibling converts automatically.
2. Resolve the legacy source through `renameMap` and the destination through
   the current manifest. Determine the active operation using the same
   precedence as the generated rule. An overriding transform needs its own
   input and expected result.
3. Check the selected kind against **both** contracts. A recommendation
   for a path cannot authorize a different operation on that path. Keep
   lossy decisions pending until a valid conversion and reason or a tested
   custom transform covers the change.
4. Share these decisions across doctor, fixture generation, verify and fuzz.
   Report the block, versions, source and destination paths, kind, reason
   and next action in text and JSON. Preserve literal contents when comparing
   generated TypeScript. If static inspection cannot read the entire
   declaration, request review without executing user code.

### Limit automatic conversions to values we can preserve

- Allow number to string when the destination accepts every rendered legacy
  number. Allow wrapping when every item fits and a one-item array is valid.
- Begin string to number with a deliberately small set of canonical, bounded
  integer formats. For example, `^(0|[1-9][0-9]{0,14})$` fits an unrestricted
  number. Check safe integer range and exact string round-trip at runtime.
  Empty input, leading zeroes, unbounded digits and decimals need an author
  decision when the source contract permits them.
- Distinguish an absent optional field from a present value. Preserve `0`,
  `false` and `""` when valid. An unexpected fallback for a present value
  fails verification even if the default passes validation. An intentional
  fallback needs a reviewed example of the value it replaces.

### Check the saved value independently

Store the reviewed outcome in the existing edge fixture. For example, this
entry in `cases` distinguishes the intended size from the new default.

```json
{
  "name": "saved large notice",
  "input": { "content": "Saved", "iconSize": "large" },
  "expected": { "iconSize": 28 }
}
```

- The scaffold selects a non-default input and expected output for each
  automatic conversion. It includes zero or another valid falsy value where
  possible. For a finite enum, cover every member, including pass-through
  members. Change one field per case to avoid a Cartesian product.
- For a completed map, the CLI proposes missing cases in the read-only
  [`upgrade-rules` diff](../guides/migrations.md#upgrade-older-rules-and-fixtures).
  Let the author review the first expectations. Preserve existing cases,
  approvals and custom code. Report conflicts when a later edit disagrees
  with a saved expectation. Never use the output of `migrate` as its own
  expected result.
- Doctor checks coverage statically. Verify runs the actual rule and compares
  the destination value with the committed expectation. Fuzz covers enum
  members and valid legacy boundaries before seeded iterations. Include
  one value beyond each tightened limit when the legacy type allows it.
- Exercise saved v1 and v2 posts in the v3 WordPress editor. Open, save and
  reopen each post, then check the values and block validity. CLI checks
  alone cannot prove which deprecation the editor will select.

## Reuse reviewed maps

[`preview-reuse`](../guides/migrations.md#reuse-a-reviewed-value-map)
checks the same block, source snapshot, effective paths, kind and
destination contract. It checks each member and flags conflicts with
recorded expectations. Check integer limits against the saved and current
fields. Leave unsafe integers and formats the static checker cannot
validate for manual review. Applying a candidate fills literal `null` slots
in the new rule. It leaves approvals on their original edge. A second
preview shows no further changes.

## Report missing decisions while editing

The `wordpress/migration-conversions` project rule is specific to wp-typia.
The WordPress presets and upstream comparisons stay unchanged. New wp-typia
scaffolds enable the rule in the project's `lint.config.mts`.

- The CLI writes `src/migrations/generated/conversion-checks.json` for
  active and required conversions. A rename can require a table before
  the rule declares a conversion or uses the runtime. Both doctor and the
  linter reject repeated object keys, including duplicate `rules` entries.
  Format 1 uses paths relative to the rules directory
  as keys, including the block slug in multi-block projects. Each destination
  records the conversion kind, safety and required enum members. The effective
  classification takes precedence over the original diff. Doctor checks this
  file when checking the other generated artifacts.
- ttsc reads the exported object literals and matching fixture from the
  TypeScript project root. The rule reports a missing required table, a
  missing or `null` map value and any active lossy conversion that lacks a
  non-empty `approvedLossy` reason.
  A matching transform takes precedence. The index excludes historical
  edges and carries no approvals, fixture answers or executable code.
- A project without the index still gets diagnostics for `null` entries
  and the three always-lossy kinds. Run `migrate scaffold --all` to refresh
  the classification after editing the rule. Strict doctor and verification
  remain responsible for validating the schemas, coverage and actual results.

## Deferred decisions

Keep version-specific mappings in the rule. Defer `types.ts` tags, union
narrowing, array item paths and boolean coercions until there are saved-post
examples with agreed outcomes.

Until then, rules map these cases by hand. A rename inside array items is
never applied without review, and the scaffold suggests a transform on the
array, because `renameMap` and `transforms` do not reach inside array items.
A transform on an object or union attribute replaces the whole value, so a
rule can move a value out of a removed union branch.
