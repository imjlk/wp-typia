---
title: Migration FAQ
description: Check old markup, comment-only blocks, type changes, nested blocks and older migration rules.
---

## Why did the editor keep the old post content?

The editor can run a deprecation in memory when a post opens. Edit the body,
save the draft and reopen it before checking the stored comment. Try this in
[WordPress Playground](https://playground.wordpress.net/?blueprint-url=https://imjlk.github.io/wp-typia/playground/migration.json).
The left column shows the values from the original v1 draft and the right
column follows the live v2 attributes.

## What if the saved HTML is still valid?

WordPress can still run a [deprecation](https://developer.wordpress.org/block-editor/reference-guides/block-api/block-deprecation/)
when `isEligible` matches. The generated check looks for a stored attribute
that only a legacy version declares. It ignores attributes from block
supports, such as `lock` and `align`, when matching the schema.

A type-only change that keeps all the same names and leaves the markup valid
does not trigger this generated check. Test a real saved post. Review the
warning from `migration:doctor` and use the dashboard's dry run to inspect
the planned changes before a batch migration.

## Does this work for a dynamic block?

A block whose `save` returns `null` can use the same stored-key check.
For example, a comment containing `"isVisible":false` can migrate to
`"show":false` without any HTML. A post that omitted the old key has no
such signal. Verify the saved comment and the PHP-rendered page separately.
Deploying an editor deprecation by itself does not rewrite older posts on
the server.

## How do I change inner blocks?

Use the child's own deprecations for changes local to that child. For a
change that depends on its parent, export `migrateInnerBlocks()` from the
parent rule, then run `npx wp-typia migrate scaffold --all`. The Node
verifier checks attributes. Exercise nested content in the editor, save it
and reopen it to catch lost children or a transform applied twice.

## Why did release stop for review?

Inspect the generated rule, resolve each `TODO MIGRATION` and update the
unresolved list. Map values you need to retain with `renameMap` or
`transforms`. Add a fixture with a non-default legacy value and check the
output in `expected`. A new snapshot may already exist. Continue with the
checks below once you have reviewed the rule.

```bash
npm run migration:doctor
npm run migration:verify
npm run migration:fuzz -- --iterations 25 --seed 1
```

## How do I update older rules?

Commit your rules, fixtures and frozen snapshots first. For a project
created with 0.29.4, use CLI 0.30.0 or newer to preview a patch.

```bash
npx wp-typia@0.30.0 migrate upgrade-rules --all --format text
```

This command prints suggested imports and extra test cases without changing
files. Check each expected value against a saved post. Compare custom rules
that need manual review with a fresh scaffold in a disposable copy. Keep
your transformations when adding `parseManifestDocument()`.

Follow the [migration guide](./migrations.md) to apply the reviewed changes,
refresh generated files and run verification. `migrate scaffold` preserves
existing rules and fixtures. `migrate fixtures --force` overwrites the
selected fixtures.

See the [step-by-step tutorial](../tutorials/migration-tutorial.md) for the full release flow.
