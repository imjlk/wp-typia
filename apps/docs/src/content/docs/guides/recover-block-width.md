---
title: Recover a block’s width after upgrading
description: Check a basic block created with wp-typia 0.30.0, repair missing alignment metadata and verify the saved post in WordPress.
---

A wide block can still **look wide** while the editor has lost its width
setting. In the code editor, look for `"align":"wide"` in the opening block
comment. A CSS class such as `alignwide` on its own does not confirm that
the setting survived.

This guide uses the basic `my-block` plugin from the
[migration tutorial](../tutorials/migration-tutorial.md). The example changes
only `isVisible` to `show` between v1 and v2. The block should stay hidden
and wide, with centered text.

| Saved value            | Meaning                         | Expected after saving v2 |
| ---------------------- | ------------------------------- | ------------------------ |
| `"align":"wide"`       | Width of the whole block        | `"align":"wide"`         |
| `"alignment":"center"` | Text alignment inside the block | `"alignment":"center"`   |
| `"isVisible":false`    | Visibility                      | `"show":false`           |

## Check before saving posts

Work on a clean branch. Keep a copy of the original post and a backup of
the plugin files. Run these commands in the plugin directory with Node.js
24 or later and npm 10 or later.

```bash
npm pkg get scripts.migration:doctor
npx --yes wp-typia@0.30.1 migrate doctor --all --format text
```

A project created by 0.30.0 can still pin that version in its
`migration:*` scripts. The direct command above runs the newer doctor
without changing those scripts. Look for `NOTE Supports` even when the
summary says all checks passed.

Keep your existing lockfile for this repair. If a new install reports
`ERESOLVE` between typia 15.6 and ttsc 0.38, pin typia to `15.5.0` for
the old compiler or follow the [ttsc 0.40 upgrade steps](https://github.com/imjlk/wp-typia/blob/main/UPGRADE.md#update-a-0300-project-to-ttsc-040)
before continuing.

- If a file is missing or damaged, restore it from the release that wrote
  it. Do not run `migrate init` or recreate v1 from v2 types.
- If a note mentions `supports.align`, compare the named file with the
  **original** editor registration for that release. A difference between
  versions can be intentional.
- If the registration computes its settings at runtime, inspect that code
  too. The doctor can read a literal width list in the older basic template.

## Repair only the missing setting

The old basic template declared `align: ['wide', 'full']` in
`src/index.tsx`. Its snapshots read `block.json`, so these widths could
be missing from the deprecations that WordPress uses for old posts.

Suppose the v1 and v2 releases both enabled these widths. Apply this
change inside the existing `supports` object of each affected file.
Keep any other flags as they are.

```diff
 "supports": {
-  "html": false
+  "html": false,
+  "align": ["wide", "full"]
 }
```

| File in the example                              | What to check                     |
| ------------------------------------------------ | --------------------------------- |
| `src/migrations/versions/v1/my-block/block.json` | Widths enabled when v1 shipped    |
| `src/migrations/versions/v2/my-block/block.json` | Widths enabled when v2 shipped    |
| `src/block.json`                                 | Widths the current editor enables |

Use the actual block key from `src/migrations/config.ts`. A legacy single
block can have a snapshot at `src/migrations/versions/v1/block.json`.
Leave old attributes, `save.tsx`, manifests and migration rules intact.
Installing a new CLI does not edit these files for you.

## Regenerate and verify

In `package.json`, change only the CLI version in the generated
`migration:*` scripts from `wp-typia@0.30.0` to `wp-typia@0.30.1`. Keep
the commands, flags and any project-specific options. Check the diff.

```bash
npm run sync
npm run migration:scaffold -- --all
npm run migration:doctor
npm run migration:verify
npm run migration:fuzz -- --iterations 25 --seed 1
npm run check:code
npm run build
```

If v1 is the only version, skip `scaffold`, `verify` and `fuzz` until
you have a migration to test. Keep the corrected v1 snapshot before
[releasing v2](./migrations.md#new-schema-version).

## Save a copy in WordPress

Install the rebuilt plugin on a test site. Open a copy of a v1 post.
For a disposable test of this exact `my-block/my-block` example, paste
the saved v1 block into the code editor of a new draft.

```text
<!-- wp:my-block/my-block {"content":"Stored content from v1","alignment":"center","isVisible":false,"schemaVersion":5,"align":"wide"} -->
<div class="wp-block-my-block-my-block alignwide wp-block-my-block-block is-hidden" hidden aria-hidden="true"><div class="wp-block-my-block-block__content" data-align="center"><p>Stored content from v1</p></div></div>
<!-- /wp:my-block/my-block -->
```

Switch to the visual editor. Add a paragraph outside the block so the
post has a real edit, save it, and reopen it. Verify the three values
in the table above and check that the old key is gone. Also test a
full-width post if v1 enabled that option.

If a post has already been resaved with only a CSS class, inspect an
earlier revision and restore its intended width in the editor. A metadata
repair does not rewrite posts in the database.
