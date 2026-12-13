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

## Add test checks for Jest or Vitest

The WordPress Scripts `lint-js` command layers test rules on top of the
recommended preset. Generated projects leave the choice of runner to you.
To spot focused tests before CI, add a fourth file named `lint.wp-unit.mts`
in your project root.

```ts
// For a Jest project
export { wpScriptsJest as default } from '@wp-typia/ttsc-lint-plugin-wp';
```

For Vitest, use `wpScriptsVitest` as the named export instead. In
`lint.config.mts`, replace `extends: './lint.wp-typescript.mts'` with
`extends: './lint.wp-unit.mts'`. Keep the other files. Both runner profiles
extend the TypeScript settings, which in turn include the WordPress JS test
exceptions.

| Runner | Reference configuration     | Files with runner checks                                                                                           | Native unit rules |
| ------ | --------------------------- | ------------------------------------------------------------------------------------------------------------------ | ----------------: |
| Jest   | `@wordpress/scripts` 35.0.0 | JS and JSX in `test/` and `__tests__/`, or named `test` or `*.test` before the extension                           |          11 of 19 |
| Vitest | `@wordpress/scripts` 37.3.0 | JS, JSX, TS, TSX, MJS, CJS, MTS and CTS in those directories, or ending in `.test` or `.spec` before the extension |           8 of 17 |

Run `npx wp-typia@0.32.0 doctor`, then `npm run check:code`. Try
`test.only` in `src/button.test.js`. Expect `jest/no-focused-tests` or
`vitest/no-focused-tests`. Remove `.only` and run your normal test suite.
The lint command never runs your tests.

Keep ESLint checks you still need. For example, WordPress lets Jest tests
assert through `measurePerformance` and Vitest tests use arguments in titles.
The native profiles omit `jest/expect-expect` and `vitest/valid-title` to
preserve these exceptions. Restore `extends: './lint.wp-typescript.mts'` to
return to the base checks.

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

## If the ESLint comparison stops before linting

Check which TypeScript API your ESLint parser loads. In a project using
WordPress Scripts 35.0.0, typescript-eslint 8.75.0 and TypeScript 7.0.2,
`wp-scripts lint-js` stopped while loading the parser. A separate ESLint
installation with the TypeScript 6 API could read the same rules. See
[Microsoft's guidance on using the two versions together](https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/#running-side-by-side-with-typescript-6.0).
Keep the generated project's ttsc dependencies in place.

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

The table covers the plugin preset alone. WordPress Scripts can select a
different plugin version and add unit test rules. For example, in the
Scripts 35.0.0 default config with plugin 26.0.0, `src/edit.tsx` enabled 124
rules. The new gate covered 93 of them natively. Formatting accounted for one
and 30 remained. On `src/view.test.jsx`, the matching optional runner
covered 11 more rules with Scripts 35.0.0 or eight more with Scripts 37.3.0.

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
