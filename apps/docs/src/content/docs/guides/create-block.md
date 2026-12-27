---
title: Choose between create-block and wp-typia
description: Start a new WordPress block, adopt a create-block plugin in place, or reuse an external template.
---

If you already have a plugin, [preview adoption in place](#adopt-a-create-block-plugin).
Keep the existing PHP registration, `edit` and `save`. Start by checking
whether the attributes you ship today can round-trip through TypeScript
and `block.json` without a change in defaults.

For a new plugin, the [official WordPress scaffolder](https://developer.wordpress.org/block-editor/reference-guides/packages/packages-create-block/)
can use `wp-typia` as an external template. Choose `wp-typia create` to
include the optional migration dashboard. Both versioned examples below
capture v1 so you can [test old posts](./check-saved-posts.md) in v2.

| Goal                                             | Command                                                              | What changes                                                                        |
| ------------------------------------------------ | -------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Follow a WordPress tutorial with the stock files | `npx @wordpress/create-block team-card --typescript`                 | Generates a plugin that you maintain with `wp-scripts`                              |
| Use Create Block with migration tests            | `npx @wordpress/create-block@5.3.0 typed-notice --template wp-typia` | Generates one TypeScript block, then snapshots v1 on the first build                |
| Keep attributes, validation and defaults in sync | `npx wp-typia create team-card --template basic`                     | Generates a block with a TypeScript contract and sync scripts                       |
| Prepare for future schema changes                | Add `--with-migration-ui` to a supported `wp-typia create` template  | Captures v1 and adds migration scripts and an editor dashboard                      |
| Adopt an existing plugin in place                | `npx wp-typia init`, then `npx wp-typia init --apply`                | Adds the typed sync layer while preserving the plugin's registration and components |
| Reuse one block in a new project                 | `npx wp-typia create another-card --template ./team-card`            | Seeds a new scaffold from the source block                                          |

## Start a new versioned block

Use Node.js 24 or later and npm 10 or later. The release shortcut requires
`wp-typia` 0.30.0 or later.

```bash
npx wp-typia create team-card --template basic --with-migration-ui --package-manager npm --yes
cd team-card
npm run sync -- --check
npm run build
```

Keep the generated v1 snapshot. Change the current attributes in `src/types.ts`
and the code that reads them. The [migration tutorial](../tutorials/migration-tutorial.md)
walks through a rename, a removed value and the generated fixtures. See the
[template matrix](./templates.md) for other starting points.

## Use wp-typia as a Create Block template

Starting with `wp-typia` 0.31.0, the npm package also works as an
[external template](https://developer.wordpress.org/block-editor/reference-guides/packages/packages-create-block/packages-create-block-external-template/)
for the official generator. Use Node.js 24 and npm 10 or later.

```bash
npx @wordpress/create-block@5.3.0 typed-notice --template wp-typia --namespace acme
cd typed-notice
npm run migration:doctor
```

Create Block writes the plugin and installs its dependencies. The plugin pins
the CLI as a development dependency. Its first build captures
`src/migrations/versions/v1`. Commit that snapshot with the sources and lockfile.
If you used `--no-wp-scripts`, run `npm install` and `npm run build` before
making any edits.

From template version 0.33.1, Create Block writes the same npm `overrides`
as a new basic plugin from `wp-typia create`. This includes fixes for the
development server, SVG optimizer and ZIP packager. For an older plugin,
[compare its build dependencies with a fresh manifest](https://github.com/imjlk/wp-typia/blob/main/UPGRADE.md#refresh-wordpress-build-dependencies-in-cli-0331)
before updating the lockfile.

Newer template versions also write the `AGENTS.md` and `CLAUDE.md` guidance
from `wp-typia create` and add `preview`, `plugin-zip` and `preview:share`
scripts that build first. `npx wp-typia doctor` recognizes the template and
checks its own layout instead of the CLI scaffold's. The ZIP ships `build/`
and the main plugin file. `wp-scripts plugin-zip` always adds `package.json`
and `README.md`, so newer template versions remove them with
`scripts/trim-plugin-zip.mjs`. For WordPress.org language packs, use
`npm run plugin-zip -- --exclude-languages` to omit the root `languages/`
directory from the archive while keeping the files in your project.

1. Run `npm run plugin-zip` after the default setup. Install the ZIP on a test
   site. Insert **Typed Notice**, write a message, choose a wide width and turn
   off **Show on site**. Save the draft.
2. Rename `isVisible` to `show` in `src/types.ts`, `src/edit.tsx` and
   `src/save.tsx`. Leave the v1 files unchanged.
3. Run the commands below. Check the rule in `src/migrations/rules/v1-to-v2.ts`
   and the matching fixture. It should expect `show: false`.

```bash
npm run migration:release -- --migration-version v2
npm run migration:verify
npm run migration:fuzz -- --iterations 25 --seed 1
npm run check:code
npm run build
npm run plugin-zip
```

Replace the plugin with the new ZIP. Open the draft, change another paragraph,
save and reopen. The notice should keep its text, width and hidden state.
Check for `"show":false` in the block comment in the code editor.

[Open the saved notice in Playground](https://playground.wordpress.net/?blueprint-url=https://raw.githubusercontent.com/imjlk/wp-typia-examples/main/playground/typed-notice.json)
or compare the [v1 and v2 block comments](https://github.com/imjlk/wp-typia-examples/tree/main/typed-notice/posts).
The example uses the `acme-notices` namespace and the `acme-alerts` text
domain. The [full command](https://github.com/imjlk/wp-typia-examples#start-with-create-block)
recreates that setup.

This template uses the single-block `src/` layout. It requires the TypeScript
plugin options. Omit `--no-plugin` and `--no-typescript`. For the editor
migration dashboard, use the `wp-typia create` example above.

## Adopt a create-block plugin

Work on a clean branch so you can review the generated changes. For a
reproducible example, create a TypeScript plugin with the version used by the
compatibility tests. In an existing project, start in the directory containing
`package.json` and skip this command.

```bash
npx @wordpress/create-block@5.3.0 team-card --typescript
cd team-card
```

For this example, add an `attributes` entry to `src/team-card/block.json`.
Keep the rest of the file intact.

```json
{
  "attributes": {
    "message": { "type": "string", "default": "Hello" }
  }
}
```

### 1. Preview the changes

```bash
npx wp-typia init
```

Check the block names, target files and proposed dependency changes. Each
`src/<slug>/` folder needs a `block.json` and an `index` entry point.
JavaScript and TypeScript blocks can coexist. An existing `types.ts` is kept.

If a block has no `types.ts` and the adapter cannot preserve its attributes,
the plan stops before writing. For example, `source: "attribute"`, query
attributes and object defaults need manual attention. Read the
[attribute mapping table](./retrofit-init.md#projects-made-with-wordpresscreate-block)
before changing the contract of a released block.

### 2. Apply and review

```bash
npx wp-typia init --apply
npm install
npm run sync
```

The new `src/team-card/types.ts` declares the existing default.

```ts
import type { tags } from '@wp-typia/block-runtime/typia-tags';

export interface TeamCardAttributes {
  message?: string & tags.Default<'Hello'>;
}
```

Review `scripts/block-config.ts` and the sync scripts. The original plugin
PHP, `edit` and `save` stay in place. You can keep JavaScript components while
using a typed attribute contract.

### 3. Check the result

In the new example only, change `'Hello'` to `'Welcome'` in the type. Run
the following from the plugin root and check the new default in
`src/team-card/block.json`. On a released block, changing a default can
also affect posts where WordPress omitted that attribute. Test the original
default on a copy of a saved post first.

```bash
npm run sync
npm run sync -- --check
npx wp-typia doctor
npm run check:code
npm run build
```

Use the [WordPress lint checklist](./wordpress-lint.md) to confirm the
plugin text domain and compare the native checks with your existing ESLint
rules before removing a CI step.

Commit the contract and its generated artifacts together. In CI,
`npm run sync -- --check` reports drift without writing files.

`migrate init` does not yet discover `src/<slug>/`. For automatic migration
setup, use the [supported migration layouts](./migrations.md) or start a new
versioned scaffold. Applying `init` to a released plugin does not reconstruct
its historical saves.

## Use an external template

The two commands accept different template contracts.

- [`@wordpress/create-block --template`](https://developer.wordpress.org/block-editor/reference-guides/packages/packages-create-block/packages-create-block-external-template/) uses the official generator and its template configuration. Choose it when you need the original plugin layout and template behavior.
- `wp-typia create --template` can use a supported create-block template or a block folder as a starting point. It generates the wp-typia package setup, typed sync scripts and runtime helpers. Review the generated plugin, especially custom PHP and build steps.

For a create-block project with exactly one block, pass the project root. If it
has several blocks, select a folder such as `./news/src/team-card`. To keep
all blocks in the existing plugin, use `init` instead.

```bash
npx wp-typia create another-card --template ./team-card --package-manager npm --yes
npx wp-typia create feature-card --template ./news/src/team-card --package-manager npm --yes
```

Use `--variant` when the external configuration offers variants. Local paths,
`github:owner/repo/path#ref` locators and npm package specs are supported.
External JavaScript configuration can run code. Use sources you trust.

See [template inputs and cache controls](./templates.md#external-template-inputs)
and the [full retrofit guide](./retrofit-init.md).
