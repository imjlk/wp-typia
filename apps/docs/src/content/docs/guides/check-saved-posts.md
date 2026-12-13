---
title: Will old posts keep their values?
description: Test a block change by editing a different paragraph, saving the draft and checking the serialized attributes.
---

Suppose an editor fixes a typo in a post from last year. A notice in that
post was hidden. It should stay hidden even if you renamed its visibility
setting and new notices start out visible.

WordPress checks whether a block can reproduce its saved markup. A value
used only in a block comment can change while the HTML stays identical.
That makes **save and reopen** a useful test even when the editor shows no
validation error.

## Try it without installing anything

1. [Open a draft with a numeric attribute in Playground](https://playground.wordpress.net/?blueprint-url=https://imjlk.github.io/wp-typia/playground/type.json).
   The left column shows the original number `7`. The right column reads the
   current string `"7"` from the editor.
2. Add a paragraph **outside** the example block. Leave its settings alone.
   Save the draft and reload it.
3. In the toolbar menu, choose **Code editor**. Find the comment starting with
   `<!-- wp:wp-typia-e2e/migration-type`. Look for `"schemaVersion":"7"`
   including the quotes around the value. Compare it with the
   [original and migrated post files](https://github.com/imjlk/wp-typia-examples/tree/main/migration-type/posts).
4. [Try two older PHP-rendered blocks](https://playground.wordpress.net/?blueprint-url=https://imjlk.github.io/wp-typia/playground/dynamic.json).
   Repeat the paragraph edit. Both block comments should contain
   `"visible":false`. Preview the post to check that PHP reports both as hidden.

## What happens if WordPress skips the rule?

We used three copies of one draft in WordPress 7.2 with PHP 8.3 and
`wp-typia` 0.31.0. Each copy contained the same four blocks. We changed
only which deprecations the editor registered, edited a separate paragraph,
saved and reopened each copy.

| What the draft contained                                | No deprecations | Old save functions and rules, without `isEligible` | Same rules with generated `isEligible` |
| ------------------------------------------------------- | --------------- | -------------------------------------------------- | -------------------------------------- |
| Static notice with hidden markup and `isVisible: false` | Invalid block   | `show: false`                                      | `show: false`                          |
| Unchanged HTML and `schemaVersion: 7`                   | Default `"1"`   | Default `"1"`                                      | `"7"`                                  |
| Dynamic v1 notice with `isVisible: false`               | Visible         | Visible                                            | Hidden                                 |
| Dynamic v2 notice with `show: false`                    | Visible         | Visible                                            | Hidden                                 |

The last three blocks looked valid in all three drafts. Where a value
fell back to the default, WordPress left the corresponding key out of the
saved comment. These results depend on the defaults and markup in
[these examples](./playground.md).

WordPress can try a [deprecation](https://developer.wordpress.org/block-editor/reference-guides/block-api/block-deprecation/)
when the new markup fails validation or when `isEligible` identifies an older
block. The old `save` still has to match. The rule then converts the old
attributes directly to the current version. A v1 post skips v2 on the way
to v3, so test both starting points.

If an old default was never stored, or several old versions could have
written the same value, the value alone cannot identify the right rule.
Check [how eligibility works](./migration-faq.md#what-if-the-saved-html-is-still-valid)
and test real posts before choosing a fallback.

## Run the same check on your block

1. On a test site, keep a copy of each released version's original post
   content and code. Include a value that differs from the new default,
   an omitted default and any widths, locks or nested blocks you support.
   Remove private content before committing examples.
2. [Snapshot the released block](./migrations.md#first-release) before
   editing the type or `save`. If you already edited them, recover the
   released files from version control first.
3. [Generate and review a migration](../tutorials/migration-tutorial.md).
   Check the rename or conversion and add an explicit `expected` value to
   the matching fixture. Run `migration:doctor`, `migration:verify` and
   `migration:fuzz`. These checks cannot tell you which deprecation the
   WordPress editor will select.
4. Install the new build. Preview an **unsaved** copy first. A PHP renderer
   may still receive old attributes until a post is saved. Repeat the
   paragraph edit, save and reopen. Compare the block comments, the
   editor controls and the front end. Save a second time to catch a
   transformation applied twice.

For an automated example, see the [editor tests](https://github.com/imjlk/wp-typia/blob/main/tests/e2e/migration-deprecations.spec.ts)
and [CI results](../reference/compatibility.md#migration-test-results).
