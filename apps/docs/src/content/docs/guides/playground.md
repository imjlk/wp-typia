---
title: Try the blocks in WordPress Playground
description: Open a saved draft, test a type conversion, migrate two old versions, update inner blocks or try a persistent counter.
---

Each link opens a fresh WordPress site in your browser. The first four
open a draft in the block editor. The last one opens a published post on
the temporary site. Your changes stay in that Playground session.

| Open a live example                                                                                                                          | What to check                                                                                                                                |
| -------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| [Rename an attribute](https://playground.wordpress.net/?blueprint-url=https://imjlk.github.io/wp-typia/playground/migration.json)            | A saved `isVisible: false` opens as `show: false`, even though new blocks default to visible.                                                |
| [Convert a number to a string](https://playground.wordpress.net/?blueprint-url=https://imjlk.github.io/wp-typia/playground/type.json)        | The field name and HTML stay the same. The comparison shows `7` on the left and `"7"` on the right.                                          |
| [Open v1 and v2 directly in v3](https://playground.wordpress.net/?blueprint-url=https://imjlk.github.io/wp-typia/playground/dynamic.json)    | Both notices start with visibility off. Toggle one, save, then preview the PHP output.                                                       |
| [Migrate inner blocks](https://playground.wordpress.net/?blueprint-url=https://imjlk.github.io/wp-typia/playground/compound.json)            | Two item titles gain the prefix `Plain` because the parent had dividers turned off. Save and reload. Each title should have just one prefix. |
| [Persist a counter and a like](https://playground.wordpress.net/?blueprint-url=https://imjlk.github.io/wp-typia/playground/persistence.json) | Choose **Persist Count** twice and **Like this** once. Reload to see 2 and 1. **Unlike** should change only the second count.                |

## Check what WordPress actually saved

Opening an old post runs eligible deprecations in the editor. To inspect
the result in the database, edit a paragraph, save the draft and reload the
page. Open the three-dot menu in the editor toolbar and choose **Code editor**.

In the type example, look for `"schemaVersion":"7"` inside the
`wp:wp-typia-e2e/migration-type` comment. The original number is still shown
in a separate comparison block. That block displays values from the editor
and never edits the migrated block.

For the dynamic example, look for two self-closing block comments. Both use
`visible`. WordPress calls the current PHP render file when you preview the
post. Older posts on a live site may still need a PHP fallback until they
have been resaved.

## Reproduce the checks

Read the [original saved blocks](https://github.com/imjlk/wp-typia/tree/main/apps/docs/playground)
and the [fixture builder](https://github.com/imjlk/wp-typia/blob/main/scripts/build-migration-e2e-fixture.mjs).
The [test results](../reference/compatibility.md#migration-test-results) show
where to find the editor and published npm checks. To change your own block,
follow the [migration tutorial](../tutorials/migration-tutorial.md).
