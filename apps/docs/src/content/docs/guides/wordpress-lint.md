---
title: Replace WordPress block lint checks with ttsc
description: See which WordPress rules run in check:code, verify a custom text domain and keep the ESLint checks your project still needs.
---

A block can type-check and still ship a label that never gets translated.
For example, your plugin loads the `campus-words` text domain, but a new block
uses the block slug `team-card` for a button. TypeScript accepts both strings.

```ts
import { __ } from '@wordpress/i18n';

// In a plugin whose text domain is campus-words
const label = __('Open profile', 'team-card');
```

Run `npm run check:code`. The WordPress contributor reports
`wordpress/i18n-text-domain` at the call. Change the second argument to
`'campus-words'` and run the command again. Keep the domain literal so
translation tools can extract the string.

## What runs in a block project

In a new wp-typia project, `check:code` checks the generated files with
`sync --check` and runs `ttsc check --noEmit`. The latter combines the
TypeScript checker, native rules from `@ttsc/lint` and Go rules from
`@wp-typia/ttsc-lint-plugin-wp`. The contributor runs without loading ESLint.
Use `npm run check` for the project's additional style and formatting checks.

| Example                                               | Rule                                 | How to fix it                                                                                                                   |
| ----------------------------------------------------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| `__('Saving...', 'campus-words')`                     | `wordpress/i18n-ellipsis`            | Use `Saving…`.                                                                                                                  |
| `_n('One post', 'Many posts', count, 'campus-words')` | `wordpress/i18n-plural-placeholder`  | Include a count placeholder for a visible number. For labels without a number, choose between two separately translated labels. |
| `document.activeElement` in `edit.jsx`                | `wordpress/no-global-active-element` | Read `ownerDocument.activeElement` from a node in the editor. Its canvas can be in an iframe.                                   |
| `interface Actions { reload(): void }`                | `typescript/method-signature-style`  | Use `interface Actions { reload: () => void }`.                                                                                 |

The `ttsc fix` command leaves spaces around translated text intact. Review
the text before editing a translation key. For rules such as
`wordpress/no-i18n-in-save`, opt in explicitly under `rules` in
`lint.config.mts`. Check published markup before changing `save` and keep
[released snapshots](./migrations.md) intact.

## Keep file overrides in the project

`lint.config.mts` selects the global preset and binds the project's text
domain. Its `extends` path points to `./lint.wp-typescript.mts`, which loads
`./lint.wp-tests.mts`. These two small files re-export the native settings.
Keep all three in the project root. The host matches paths relative to
each declaring config, so selectors inside `node_modules` cannot see your
source files.

- TypeScript overrides apply to `.ts`, `.tsx`, `.mts` and `.cts` files.
- WordPress allows global focus and selection in `*.test.{js,jsx}` and
  `test/*.{js,jsx}`. Other checks such as `no-var` still run in those files.
- Check `allowJs` and `include` in `tsconfig.json` when a JavaScript file
  seems to be skipped. A config cannot lint a file outside the program.

## If the wrong domain passes

Check the project's `package.json` first. In a standalone block, declare
`@ttsc/lint` alongside `ttsc` and `@wp-typia/ttsc-lint-plugin-wp` in
`devDependencies`. With ttsc 0.40.1, installing the packages with
`--no-save` can leave the type check green while lint stays inactive.

Run `npx wp-typia@0.32.0 doctor` to check the managed dependency versions
and configuration files. Then try the wrong domain from the first example
in a file included by `tsconfig.json`, using a domain different from your
plugin's. Confirm the rule name in the output, undo the edit and check again.
A TypeScript error alone doesn't verify that the WordPress rules ran.

## Review the remaining ESLint rules

The [WordPress ESLint plugin](https://developer.wordpress.org/block-editor/reference-guides/packages/packages-eslint-plugin/)
ships WordPress rules and also enables rules from other packages. With
`@wp-typia/ttsc-lint-plugin-wp` 0.7.0 the comparison baseline is
[`@wordpress/eslint-plugin` 29.0.0](https://www.npmjs.com/package/@wordpress/eslint-plugin/v/29.0.0).
All 36 WordPress-owned rules have native implementations. The recommended
preset enables 20 of them for ordinary block files.

These counts use the pinned recommended configuration with TypeScript
and Prettier present. The native column includes rules whose options differ.
Local overrides and dependency versions can change these numbers.

| File                | Enabled in ESLint | Native checks | Formatting | Remaining |
| ------------------- | ----------------: | ------------: | ---------: | --------: |
| `src/edit.tsx`      |               132 |            96 |          1 |        35 |
| `src/view.js`       |               144 |           101 |          1 |        42 |
| `src/view.test.jsx` |               142 |            99 |          1 |        42 |

For an existing plugin, compare your current `wp-scripts lint-js` run with
`npm run check:code` on the same files. Keep project-specific rules and
checks you still rely on, such as JSDoc validation, import resolution and
the React dependency option for `useSelect` and `useSuspenseSelect`.
Keep your Stylelint and formatter checks as well.

To see the full inventory for the installed contributor, run this in the
project root. It lists differences across all scopes, including upstream rules
that a later entry may disable.

```sh
node --input-type=module <<'JS'
import { compatibilityManifest } from '@wp-typia/ttsc-lint-plugin-wp';
const preset = compatibilityManifest.compiledPresets.recommended;
console.log(compatibilityManifest.upstream.version);
console.log(preset.unsupportedRules);
console.table(preset.optionDowngrades);
console.table(preset.behaviorDowngrades);
JS
```

## Upgrade an existing wp-typia project

Commit or back up your working tree, then preview from the plugin root.
[Create Block adoption](./create-block.md) follows the same workflow.

```sh
npx wp-typia@0.32.0 init
npx wp-typia@0.32.0 init --apply
npm install
npm run sync
npm run check:code
npm run build
```

Review the preview before applying. The upgrade recognizes previous managed
configs and adds missing project overrides. For generated projects, the plan
can also list unchanged type declarations in the migration UI, registry,
fuzz runner and Interactivity store. The changes leave the implementations
and saved versions in place.

Check the CLI version in your `migration:*` scripts. An older pinned CLI can
write the old signatures again when it regenerates `registry.ts` and
`fuzz.ts`. Use `npx wp-typia@0.32.0 migrate scaffold --all` for new output.
If you already ran the old command, preview `init` again. It recognizes the
old declarations even after the managed lint config has been upgraded.

If you maintain your own config, follow the
[contributor setup](https://github.com/imjlk/wp-typia/tree/main/packages/ttsc-lint-plugin-wp#install).
Keep your existing rules and domain. Resolve any conflicting files before
running `init --apply` again. For customized interfaces, convert only the
signatures flagged by the checker. Review the changes and rerun your tests.
