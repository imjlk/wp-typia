---
title: Compatibility and test coverage
description: WordPress scaffold targets, editor test environments, runtime versions and upgrade checks.
---

[![Pull request checks](https://github.com/imjlk/wp-typia/actions/workflows/ci.yml/badge.svg)](https://github.com/imjlk/wp-typia/actions/workflows/ci.yml)
[![WordPress test matrix](https://github.com/imjlk/wp-typia/actions/workflows/test-matrix.yml/badge.svg)](https://github.com/imjlk/wp-typia/actions/workflows/test-matrix.yml)

## WordPress and Gutenberg

The `--wp-version` target defaults to `7.2`. Choose `6.9`, `7.0`, `7.1` or
`7.2` to set the plugin's `Tested up to` header. The selected features determine
`Requires at least`. Setting a target does not install that version of WordPress.

| Check                 | Coverage                                                                                                 | Where to look                                                                                      |
| --------------------- | -------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Pull requests         | WordPress stable in wp-env with the bundled block editor and Chromium                                    | [CI workflow](https://github.com/imjlk/wp-typia/blob/main/.github/workflows/ci.yml)                |
| Weekly and manual E2E | WordPress stable and the pinned 7.1.5 release                                                            | [Matrix runs](https://github.com/imjlk/wp-typia/actions/workflows/test-matrix.yml)                 |
| Gutenberg plugin      | Weekly upstream TypeScript changes tracked in [issue #283](https://github.com/imjlk/wp-typia/issues/283) | [Upstream watch](https://github.com/imjlk/wp-typia/actions/workflows/gutenberg-upstream-watch.yml) |

The editor jobs test the WordPress core versions above. Test separately if
you support the Gutenberg plugin or an earlier core version. In an official
workspace, `wp-typia doctor --wp-version-check` compares feature requirements
with the plugin headers. It cannot check the behavior of a running editor.

## Migration test results

Open a [main branch run](https://github.com/imjlk/wp-typia/actions/workflows/ci.yml?query=branch%3Amain)
and select **E2E Tests → Run example E2E tests**. Search the log for
`migration-deprecations.spec.ts`. The [0.31.0 release PR editor run](https://github.com/imjlk/wp-typia/actions/runs/49049985427/job/150883052857)
tested v1 and v2 drafts in the v3 editor, a number changing to a string
without new markup, and a parent updating two child blocks.

The [editor tests](https://github.com/imjlk/wp-typia/blob/main/tests/e2e/migration-deprecations.spec.ts)
load saved posts in WordPress, edit the post, save and check the parsed result
after reopening. A missing fixture fails the CI job. The documentation build
uses the same plugin bundles for the [migration examples in Playground](../guides/playground.md).
The [Create Block notice](https://github.com/imjlk/wp-typia-examples/tree/main/typed-notice)
has its own Blueprint and a draft saved with v1 of the generated plugin.

For an npm release, select **Verify published migration** in the
[publish workflow](https://github.com/imjlk/wp-typia/actions/workflows/publish.yml).
The [0.31.0 run](https://github.com/imjlk/wp-typia/actions/runs/49053735406/job/150891541490)
installed the public CLI and tested two renames, two additions, a removed
field and a number changing to a string. The log includes a deliberate
failure when a rule returns `"dropped"` instead of `"2"`. The job then
verified the corrected rule, ran 25 fuzz iterations, checked that an
unchanged v3 would keep the existing rules, and built the plugin.

## Local tools

| Tool                 | Baseline                                                          | Use                                                                                                                       |
| -------------------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Node.js              | 24 or later                                                       | npm CLI and generated builds                                                                                              |
| npm                  | 10 or later                                                       | npm examples and `npx`                                                                                                    |
| Bun                  | 1.4.5 in this repository                                          | Monorepo development and tests. npm users can run the CLI with Node.js.                                                   |
| PHP                  | 8.0 for scaffold syntax checks, 8.1 for repository lint           | Generated plugins declare `Requires PHP: 8.0`. Check your plugins and WordPress installation for additional requirements. |
| TypeScript and Typia | TypeScript 7, typia 15, matching `ttsc` and `@ttsc/unplugin` 0.40 | Current generated toolchain                                                                                               |
| WordPress build      | `@wordpress/scripts` 35, Webpack 5                                | Current built-in scaffolds                                                                                                |
| Create Block         | `@wordpress/create-block` 5.3.0 JS and TypeScript fixtures        | [Adoption and external template examples](../guides/create-block.md)                                                      |

The [Create Block 5.3.0 package](https://www.npmjs.com/package/@wordpress/create-block/v/5.3.0)
declares Node.js 22.13.0 or later. Use Node.js 24 or later when working with
both CLIs. A plugin adopted with `init` keeps its own build setup.

For earlier project toolchains, check the [scaffold toolchain policy](../maintainers/scaffold-toolchain-policy.md)
and [upgrade guide](https://github.com/imjlk/wp-typia/blob/main/UPGRADE.md).
The repository pins its development tools in [mise.toml](https://github.com/imjlk/wp-typia/blob/main/mise.toml).
