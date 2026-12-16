---
title: 'Typed Migration Conversions RFC'
description: 'Declarative conversions for type changes between block migration versions.'
---

Type changes between block versions should need at most a declarative mapping
or an approval, not a hand-written transform. This page records the design of
declarative migration conversions and what is implemented.

## Status

- Status: implemented
- Scope: `wp-typia migrate` rules, doctor, verify and fuzz
- Public behavior impact: rules that declare `conversions` gain a generated
  `src/migrations/generated/conversions.ts`; other projects are unchanged
- Release impact: minor for `@wp-typia/project-tools` and `wp-typia`

## Problem

When an attribute changes type between versions, for example `iconSize` from
`'small' | 'medium' | 'large'` to a number from 12 to 48, the scaffold marked
the change for manual review and suggested a commented transform. The author
wrote the conversion by hand, and nothing checked that every saved value was
covered.

## Classes

| Class                        | Change                                                                                                                                          | Author work                                                                       | Checks                                                                                                                                                    |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Automatic safe conversion | numeric-pattern string to number (`numberFromString`), number to string (`stringFromNumber`), scalar to an array of the same kind (`wrapArray`) | none; the scaffold writes the entry                                               | a converted value the current type rejects fails verify and fuzz                                                                                          |
| 2. Declarative value map     | enum to a scalar that rejects some members (`valueMap`)                                                                                         | fill each `null` in `conversions[path].map`                                       | missing members, unfilled `null`, values the current type rejects and keys that are not members fail doctor and verify; fuzz migrates every legacy member |
| 3. Lossy conversion          | array to scalar (`firstItem`), shorter `maxLength` (`truncate`), narrower min/max (`clamp`), string without a numeric pattern to number         | uncomment the suggestion and record a reason in the fixture `approvedLossy[path]` | `migration:doctor --strict` fails without the reason; otherwise it prints a `NOTE`                                                                        |

A string without a numeric pattern can hold text that is not a number, which
falls back to the default, so it is treated as lossy.

## Mapping syntax

Scaffolding v2 for the `iconSize` change writes this into the rule:

```ts
export const conversions: ConversionMap = {
  iconSize: {
    kind: 'valueMap',
    map: {
      small: null,
      medium: null,
      large: null,
    } satisfies Record<'small' | 'medium' | 'large', number | null>,
  },
};
```

`satisfies Record<'small' | 'medium' | 'large', number | null>` makes a missing
or unknown member a compile error. Doctor fails until every `null` is filled
and every value satisfies the current type. The rule then combines the
conversions with hand-written transforms:

```ts
const activeTransforms: TransformMap = {
  ...createConversionTransforms(conversions, currentAttributes),
  ...transforms,
};
```

A transform with the same key replaces its conversion.

## Lossy approval

A lossy conversion is only suggested, as a comment such as
`// title: { kind: 'truncate' },`, and the change stays in manual review. After
the author enables it, the edge fixture records why losing values is acceptable:

```json
{
  "approvedLossy": {
    "title": "Titles longer than 10 characters are shortened in v2."
  }
}
```

This mirrors `approvedDrops`. Unused `approvedLossy` entries are reported.

## Design decisions

- The mapping lives in the rule file next to `renameMap`. Doctor reads it with
  a static parser and never runs rule code.
- The runtime is generated into `src/migrations/generated/conversions.ts`, so
  it does not depend on the installed `@wp-typia/block-runtime` version. It is
  written only when a rule declares `conversions`.
- Verify migrates every legacy member of each value map. Fuzz sweeps samples
  built from the legacy manifest metadata: every legacy member for value maps
  and boundary values for truncate and clamp.
- Snapshots do not contain the legacy `types.ts`, so `typia.random<Legacy>` is
  not available. Samples come from the legacy manifest that typia generated.

## Follow-ups

- Declare conversions with JSDoc or typia tags in `types.ts`.
- A ttsc lint rule for unfilled or unapproved conversions.
- Union narrowing and default fallback conversions.
- Array item paths.
- Reuse conversions in previews.
- Automatic fixture cases for each value-map member.
- Boolean and string conversions.
