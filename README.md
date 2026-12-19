# wp-typia

[![CI](https://github.com/imjlk/wp-typia/actions/workflows/ci.yml/badge.svg)](https://github.com/imjlk/wp-typia/actions/workflows/ci.yml)
[![WordPress test matrix](https://github.com/imjlk/wp-typia/actions/workflows/test-matrix.yml/badge.svg)](https://github.com/imjlk/wp-typia/actions/workflows/test-matrix.yml)
[![wp-env migration E2E results](https://img.shields.io/badge/wp--env-migration%20E2E-3858e9)](https://imjlk.github.io/wp-typia/reference/compatibility/#migration-test-results)
[![License: GPL-2.0-or-later](https://img.shields.io/badge/license-GPL--2.0--or--later-blue.svg)](#license)
[![npm version](https://badge.fury.io/js/wp-typia.svg)](https://www.npmjs.com/package/wp-typia)
[![codecov](https://codecov.io/gh/imjlk/wp-typia/branch/main/graph/badge.svg)](https://codecov.io/gh/imjlk/wp-typia)

Build WordPress blocks that can change their attributes without breaking
saved content.

**You renamed a block attribute. Will last year's posts keep their values?**
A hidden notice can become visible again. A saved number can revert to a
default. Both can happen without a block validation error.

Define attributes once in TypeScript. `wp-typia` generates WordPress metadata
and validators for today's block, then deprecations, migration rules and
tests for posts saved with earlier versions.

[Try the migration in WordPress Playground](https://playground.wordpress.net/?blueprint-url=https://imjlk.github.io/wp-typia/playground/migration.json) ·
[Six live examples](https://imjlk.github.io/wp-typia/guides/playground/) ·
[Example source and saved posts](https://github.com/imjlk/wp-typia-examples) ·
[Start a new block](#quick-start) ·
[Use an existing create-block project](https://imjlk.github.io/wp-typia/guides/create-block/) ·
[Compatibility](https://imjlk.github.io/wp-typia/reference/compatibility/) ·
[한국어](README.ko.md)

## Will a hidden notice stay hidden?

A reader should never see a notice just because an editor fixed a typo
elsewhere in the post. Here's what to check after saving and reopening it.

| Old post                            | What can go wrong                                           | What to test                             |
| ----------------------------------- | ----------------------------------------------------------- | ---------------------------------------- |
| `isVisible: false` becomes `show`   | A new block defaults to visible                             | The saved notice still has `show: false` |
| `schemaVersion: 7` becomes a string | The HTML looks identical, but the value falls back to `"1"` | The block comment contains `"7"`         |
| Both v1 and v2 posts open in v3     | A rule handles only the last version                        | Each old post migrates directly to v3    |

[Check a saved post in WordPress](https://imjlk.github.io/wp-typia/guides/check-saved-posts/)
with no local install. The [six examples](https://imjlk.github.io/wp-typia/guides/playground/)
include static, PHP-rendered and nested blocks.

### 30-second demo

![A v1 to v2 CLI migration with a generated test that expects show to stay false](apps/docs/public/migration-release.gif)

Use Node.js 24 or later and `wp-typia` 0.30.0 or later for this walkthrough.
The GIF condenses the command output and skips installation time. See
[how the same rename looks in a saved notice](https://github.com/imjlk/wp-typia-examples/tree/main/typed-notice/posts).

```bash
npx wp-typia create my-block --template basic --with-migration-ui --package-manager npm --yes
cd my-block
# Rename isVisible to show in src/types.ts, src/edit.tsx and src/save.tsx.
npm run migration:release -- --migration-version v2
npm run migration:verify
```

```text
Auto-applied renames:
  - show <- isVisible (high-confidence compatible field, score 0.90)
Scaffolded src/migrations/rules/my-block/v1-to-v2.ts
Verified v1 -> v2 (2 case(s))
Released migration version v2 with 1 edge(s): v1 -> v2
```

`--with-migration-ui` captures v1 **before** you edit the block.
`migration:release` snapshots v2 and creates a direct rule, a WordPress
`deprecated` entry and test cases for each older version. Review the generated
fixture. Its expected value should be `false`, even though the new default
is `true`.

`migration:verify` checks the rules against fixtures. In projects created with
CLI 0.33.0 or later, run `npm run migration:verify -- --deprecations --strict`
to exercise the generated callbacks and catch unapproved removals and missing
expectations. [Edit, save and reopen an old draft](https://imjlk.github.io/wp-typia/tutorials/migration-tutorial/)
in WordPress to check the saved HTML.

| Change                                          | What `wp-typia` does                                         |
| ----------------------------------------------- | ------------------------------------------------------------ |
| Added attribute with a default                  | Fills in the default                                         |
| Removed attribute                               | Warns about loss. Strict mode requires a decision            |
| Rename with the same type and a similar name    | Applies it automatically. Check the diff                     |
| Less certain rename                             | Suggests an entry for `renameMap`                            |
| Number to plain string at the same path (0.34+) | Generates `stringFromNumber` and a saved-value test          |
| Enum member removed (0.34+)                     | Generates a `valueMap`. You choose the replacement           |
| Shorter text limit (0.34+)                      | Can suggest `truncate`. Review the loss or write a transform |
| Type change with valid markup                   | Migrates when a saved scalar identifies one old version      |
| Inner blocks                                    | Your rule's `migrateInnerBlocks()` changes them              |

For an [enum conversion](https://imjlk.github.io/wp-typia/guides/migrations/#convert-changed-types-with-declarative-conversions),
suppose a saved `"large"` icon should be `28` pixels. Both `28` and the
default `20` pass the new type. Keep `"large" → 28` in a fixture so the
test catches an accidental reset to `20`. Check the CLI pinned in your
`migration:*` scripts. Earlier versions can suggest a transform instead.

Review the rule and its fixture before shipping. `migration:release`,
`migration:verify` and `migration:doctor` fail while unresolved items remain.
For dynamic blocks, valid markup or older rules, read the
[migration FAQ](https://imjlk.github.io/wp-typia/guides/migration-faq/).

If you created a basic block with 0.30.0 or earlier, [check its width
settings](https://imjlk.github.io/wp-typia/guides/recover-block-width/)
before resaving wide or full-width posts.

## Before and after: `iconSize` changes from a label to pixels

**Before.** `block.json`, the TypeScript attributes and the `deprecated`
entries are maintained by hand. When `iconSize: 'small' | 'large'` becomes
`iconSize: number`, each saved label needs a pixel value in the migration.
Miss one, or let it fall back to the new default, and the old post can lose
its size. If the saved markup no longer matches, the editor asks for
**Attempt Block Recovery**.

**After.** Change the type in `src/types.ts` (here from
`'small' | 'large'` to a number from 12 to 48) and release v2:

```ts
// v1
iconSize?: IconSize & tags.Default<'small'>; // type IconSize = 'small' | 'large'
// v2
iconSize?: number & tags.Type<'uint32'> & tags.Minimum<12> & tags.Maximum<48> & tags.Default<20>;
```

```bash
npm run migration:release -- --migration-version v2
```

The scaffold writes a `valueMap` with one empty entry per saved label:

```ts
export const conversions: ConversionMap = {
  iconSize: {
    kind: 'valueMap',
    map: {
      small: null,
      large: null,
    } satisfies Record<'small' | 'large', number | null>,
  },
};
```

While an entry is still `null`, `ttsc` reports it in the editor, for example
`Fill conversions["iconSize"].map["small"].`, and `migration:doctor` fails.
Fill in the sizes you chose, here `small: 16` and `large: 28`, add the
expected saved values that `wp-typia migrate upgrade-rules --all` proposes,
then run `npm run migration:verify -- --strict`.

[Try the migration in WordPress Playground](https://playground.wordpress.net/?blueprint-url=https://imjlk.github.io/wp-typia/playground/migration-demo.blueprint.json).
It opens a draft saved by v1 with `"iconSize":"large"` and
`"iconSize":"small"`. Both blocks open as v2 with 28px and 16px icons and
no recovery warning.

## Who this is for

If you only need a reusable layout, try a WordPress block pattern first.
If you maintain a custom block, start with a post saved by the last release.
Use it to decide which values must survive the next change, even when an
AI assistant writes the migration.

| If you want to…                           | Start with                                                          | What you get                                                    |
| ----------------------------------------- | ------------------------------------------------------------------- | --------------------------------------------------------------- |
| Follow the official WordPress starter     | `npx @wordpress/create-block my-block --typescript`                 | A plugin that uses the standard WordPress build tools           |
| Start a versioned block with Create Block | `npx @wordpress/create-block@5.3.0 my-block --template wp-typia`    | A typed notice block that saves v1 on its first build (0.31.0+) |
| Ship a block whose attributes will change | `npx wp-typia create my-block --template basic --with-migration-ui` | Typed metadata, validation, a v1 snapshot and migration tools   |
| Keep an existing create-block plugin      | `npx wp-typia init`                                                 | A preview of the typed sync layer for your existing files       |
| Reuse a block in a new plugin             | `npx wp-typia create new-card --template ./team-card`               | A new scaffold seeded from the project's single block           |

[Compare the two generators](https://imjlk.github.io/wp-typia/guides/create-block/)
and follow an example using a JavaScript or TypeScript plugin.

## Quick Start

For a new block with a v1 snapshot and a migration dashboard, run

```bash
npx wp-typia create my-block --template basic --with-migration-ui --package-manager npm --yes
cd my-block
npm run sync -- --check
npm run build
```

Omit `--with-migration-ui` for a basic block without migration history.

Have a list of fields already? With CLI 0.33.0+, save the
[banner spec](examples/promo-banner.block.spec.json) and run
`wp-typia create --from-spec promo-banner.block.spec.json --with-migration-ui --yes`.
If `npm view wp-typia version` shows an earlier release, [try the dry run from source](https://imjlk.github.io/wp-typia/reference/cli/#check-command-availability).
The [spec guide](https://imjlk.github.io/wp-typia/guides/templates/#start-from-a-block-spec)
shows how to generate the editor controls and saved HTML alongside the attributes.

When the scaffold includes the [Playground and ZIP scripts](https://imjlk.github.io/wp-typia/guides/playground/#preview-your-own-plugin), you can test it without Docker.

1. Run `npm run preview`, open the local URL and insert the block in a post. Press Ctrl+C to stop.
2. Run `npm run plugin-zip` to rebuild and create `my-block.zip`.
3. On a test site, go to **Plugins → Add New Plugin → Upload Plugin**, select the ZIP, install it and activate it.

Run `npm run preview:share` to prepare a [Playground bundle for a reviewer](https://imjlk.github.io/wp-typia/guides/playground/#share-your-own-block). The command keeps the files local. Inspect the plugin ZIP before sharing.

Use `bunx wp-typia create my-block` if you prefer Bun as a package runner.
The npm CLI runs on Node.js. `wp-typia <project-dir>` remains an alias for
`create` when the directory is the only positional argument.

New scaffolds default to WordPress 7.2 in their `Tested up to` plugin headers.
Pass `--wp-version` with `6.9`, `7.0`, or `7.1` to select an earlier target.
The `Requires at least` header follows the minimum version of the selected
features. Run `wp-typia doctor --wp-version-check` in a workspace to check its
headers against generated block, ability, and AI feature metadata.

For an install outside package runners, use the standalone installers published
with each GitHub Release:

- macOS / Linux: `curl -fsSL https://github.com/imjlk/wp-typia/releases/latest/download/install-wp-typia.sh | sh`
- Windows: `irm https://github.com/imjlk/wp-typia/releases/latest/download/install-wp-typia.ps1 | iex`

### Connect a coding agent

Use [`wp-typia mcp serve --root /absolute/path/to/plugins`](https://imjlk.github.io/wp-typia/reference/mcp-tools/) as a local stdio server. Give the agent example content for a banner, review the proposed fields, then ask it to build the block and prepare a Playground preview. Choose a trusted folder because project scripts run with your account.

### Define attributes in TypeScript

A TypeScript compiler can check your component code, but posts already in
the database can contain values your new code no longer accepts. Start by
describing the current block once in `src/types.ts`.

```ts
import type { TextAlignment } from '@wp-typia/block-types/block-editor/alignment';
import { tags } from 'typia';

export interface MyBlockAttributes {
  content: string & tags.MaxLength<1000> & tags.Default<''>;
  alignment?: TextAlignment & tags.Default<'left'>;
  isVisible?: boolean & tags.Default<true>;
}
```

Run `npm run sync`. WordPress reads attribute types and defaults from
`block.json`. The generated `typia.manifest.json` retains richer constraints
such as the 1,000-character limit. PHP code can use `typia-validator.php` to
validate incoming values. Update the components and any PHP that read them.

Commit these files together. Use `npm run sync -- --check` in CI to catch
drift. Sync updates the current contract. Migration tests check what happens
to earlier values.

### Built-in templates

| Template        | Start here for                                                      |
| --------------- | ------------------------------------------------------------------- |
| `basic`         | An HTML block with typed attributes and runtime validation          |
| `interactivity` | Client-side actions and state with the WordPress Interactivity API  |
| `persistence`   | A REST contract and authenticated or public writes                  |
| `compound`      | A parent block with nested children and optional persistence        |
| `query-loop`    | A variation of `core/query` that uses the existing WordPress schema |

Run `npx wp-typia templates list` or `npx wp-typia templates inspect compound`.
The [template matrix](https://imjlk.github.io/wp-typia/guides/templates/)
compares REST, migration support, wp-env and generated PHP validators.
For nested blocks, see the [nesting contracts guide](https://imjlk.github.io/wp-typia/guides/nesting-contracts/).

### Add blocks and extensions to a workspace

```bash
npx wp-typia create my-plugin --template workspace --package-manager npm --yes
cd my-plugin
npm run wp-typia:add -- block counter-card --template basic
npm run wp-typia:sync -- --check
npm run wp-typia:doctor
```

Use `--profile plugin-qa` for a workspace with wp-env, a smoke test and
release zip scripts. The [workspace examples](https://imjlk.github.io/wp-typia/guides/templates/#start-an-empty-workspace)
cover variations, styles, transforms, REST resources, editor plugins and
post-meta bindings.

## Retrofitting Existing Projects

Preview the changes from the plugin root. If the plan matches your source
tree, apply it and review the diff.

```bash
npx wp-typia init
npx wp-typia init --apply
npm install
npm run sync
npx wp-typia doctor
```

For `@wordpress/create-block` projects, `init` recognizes `src/<slug>/block.json`
with an index entry point. The plugin keeps its PHP registration and editor
components. The [retrofit guide](https://imjlk.github.io/wp-typia/guides/retrofit-init/)
lists supported attributes and other layouts.

Run `npm run check:code` to catch mistakes such as a translation that uses
the block slug instead of the plugin's text domain. With the 0.8.x lint
plugin, the same command warns when `useSelect` captures a post ID missing
from the dependency array and flags stale JSDoc parameter names. The
[WordPress lint guide](https://imjlk.github.io/wp-typia/guides/wordpress-lint/)
shows which checks run in `ttsc`, how to opt into Jest or Vitest rules
and which ESLint checks to keep.

`wp-typia migrate init` is a separate step for compatible layouts. It does
not yet discover `src/<slug>/`. Preserve the last released types and save
implementation before starting a migration.

## Remote templates

Use `--template` with a local block folder, a `github:owner/repo/path#ref`
locator or an npm package. A supported create-block template can supply
`blockTemplatesPath` and variants. When templates run JavaScript, use only
sources you trust. See [external template inputs](https://imjlk.github.io/wp-typia/guides/templates/#external-template-inputs).

## Reference Apps

- [My Typia Block](examples/my-typia-block) combines server rendering, richer types, migrations and a dashboard.
- [Persistence examples](examples/persistence-examples) show a signed public counter and an authenticated like button.
- [Compound patterns](examples/compound-patterns) demonstrates children that survive an editor save and reopen.

## Packages

- [`wp-typia`](https://www.npmjs.com/package/wp-typia) as the canonical CLI package
- [`@wp-typia/create-workspace-template`](https://www.npmjs.com/package/@wp-typia/create-workspace-template) as the official empty workspace template package
- [`@wp-typia/project-tools`](https://www.npmjs.com/package/@wp-typia/project-tools) as the canonical programmatic project orchestration package
- [`@wp-typia/block-types`](https://www.npmjs.com/package/@wp-typia/block-types)
- [`@wp-typia/rest`](https://www.npmjs.com/package/@wp-typia/rest)
- [`@wp-typia/api-client`](https://www.npmjs.com/package/@wp-typia/api-client)
- [`@wp-typia/dataviews`](https://www.npmjs.com/package/@wp-typia/dataviews) as the opt-in DataViews compatibility contract for generated admin screens
- [`@wp-typia/block-runtime`](https://www.npmjs.com/package/@wp-typia/block-runtime) as the current graduation prototype for defaults/editor/validation helpers
- [`@wp-typia/ttsc-lint-plugin-wp`](https://www.npmjs.com/package/@wp-typia/ttsc-lint-plugin-wp) for WordPress-specific native `@ttsc/lint` rules and preset compatibility

## Documentation

- [Build your first block](https://imjlk.github.io/wp-typia/tutorials/basic-block-tutorial/)
- [Add types to an existing create-block plugin](https://imjlk.github.io/wp-typia/guides/create-block/)
- [Change attributes in a released block](https://imjlk.github.io/wp-typia/tutorials/migration-tutorial/)
- [Check an old post before and after saving](https://imjlk.github.io/wp-typia/guides/check-saved-posts/)
- [Choose which WordPress lint checks to keep](https://imjlk.github.io/wp-typia/guides/wordpress-lint/)
- [Look up a CLI command or flag](https://imjlk.github.io/wp-typia/reference/cli/)

## Repository Development

[Upgrade Guide](UPGRADE.md) · [Security Policy](SECURITY.md) · [License](LICENSE)

The repository uses Bun. With mise, review `mise.toml` and run `mise trust`,
`mise install` and `mise exec -- bun install --frozen-lockfile`. With the
listed versions already installed, use the commands below.

```bash
bun install --frozen-lockfile
bun run test:repo:fast
bun run typecheck
bun run ci:local
```

`bun run ci:local` runs the preflight checks, tests and builds. See
[Contributing](CONTRIBUTING.md) for the separate WordPress E2E suite.
Root ESLint covers JavaScript, CJS, and MJS infrastructure. `ttsc` checks
TypeScript and TSX. `bun run lint:fix` runs both fixers. `bun run format:write`
uses `ttsc format` and Prettier 3.10.1 for the files each tool owns.

Run `bun run formatting-policy:validate` and
`bun run maintenance-automation:validate` when changing tooling or workflows.
PHP 8.1 is the maintainer lint baseline. CI checks generated PHP syntax on 8.0.

<details>
<summary>Architecture and maintainer guides</summary>

- [Block Generator Architecture](https://imjlk.github.io/wp-typia/architecture/block-generator-architecture/)
- [Block Generator Tool Contract](https://imjlk.github.io/wp-typia/architecture/block-generator-tool-contract/)
- [External Template-Layer Composition RFC](https://imjlk.github.io/wp-typia/architecture/external-template-layer-composition/)
- [Core Data Adapter Boundary](https://imjlk.github.io/wp-typia/maintainers/core-data-adapter-boundary/)
- [Error and Export Contract Guide](https://imjlk.github.io/wp-typia/reference/error-export-contracts/)
- [Formatting Toolchain Policy](https://imjlk.github.io/wp-typia/maintainers/formatting-toolchain-policy/)
- [Maintenance Automation Policy](https://imjlk.github.io/wp-typia/maintainers/maintenance-automation-policy/)
- [More contributor resources](CONTRIBUTING.md#project-meta-docs)

</details>

## License

Unless otherwise noted, this repository is licensed under the [GNU General
Public License](LICENSE), version 2 or any later version.

`SPDX-License-Identifier: GPL-2.0-or-later`
