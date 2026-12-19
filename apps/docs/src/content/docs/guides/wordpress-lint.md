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

In a block project, `check:code` checks the generated files with
`sync --check` and runs `ttsc check --noEmit`. A Query Loop variation runs
only the ttsc command because it uses the core block. The command combines the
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

## Check migration conversions

With `@wp-typia/ttsc-lint-plugin-wp` 0.9.x, new wp-typia projects enable
`wordpress/migration-conversions`. It is a wp-typia extension. To opt in
with a custom `lint.config.mts`, keep your existing contributor and add
`'wordpress/migration-conversions': 'error'` to `rules`.

Suppose `iconSize` used to be `'small' | 'large'` and now stores pixels.
An unfinished `large: null` can still pass TypeScript because the scaffold
allows a placeholder. `npm run check:code` reports the rule file and line,
for example `Fill conversions["iconSize"].map["large"].` Decide which size
the author meant, fill the value and review the [saved cases](./migrations.md#convert-changed-types-with-declarative-conversions).

Deleting the whole `iconSize` entry also leaves a decision open. The rule
checks the current source path, reports a missing required table or member
and accepts a custom `transforms.iconSize` in its place. A missing safe
conversion, such as `numberFromString` for text that always holds a number,
is reported the same way. A missing lossy conversion fails only
`wp-typia migrate doctor --strict`.

The rule reads the generated conversion checks and the fixture for that
specific version pair. A lossy conversion needs a non-empty reason under
`approvedLossy`. A reason from `v1-to-v2.json` cannot authorize `v1-to-v3.ts`.
A transform at the same destination takes precedence. The lint check never
runs your migration.

Use `wp-typia migrate scaffold --all` after changing a source or conversion.
In projects missing `src/migrations/generated/conversion-checks.json`, the
linter can still catch `null` map entries and missing reasons for `clamp`,
`truncate` and `firstItem`. Run `wp-typia migrate doctor --all --strict` and
`wp-typia migrate verify --all --strict` to check the current contracts,
fixture coverage and actual migrated values.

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

## Test the installed rules

From a **trusted plugin root** with dependencies installed, run

```sh
npx wp-typia doctor --probe-lint --workspace-only
```

The probe writes a temporary TSX file inside `src`, loads the project's
installed ttsc and plugins, then removes the file on success or failure.
Normal doctor runs skip this step. The example uses a wrong translation
domain, omits `postId` from a `useSelect` dependency list and attaches
a click handler without keyboard support. Doctor checks all three rule IDs
on that file so an unrelated failing build cannot make the check pass.

Add `--format json` to read the workspace check code. An active preset
reports `wordpress-lint-probe-active`. For `wordpress-lint-probe-missing`,
check that the project includes `src/**/*.tsx`, the WordPress preset is
enabled and the domain is configured. For `wordpress-lint-probe-typescript`,
resolve the compiler errors first. Run `npm run check:code` separately
to check the rest of the project.

### When ttsx exits 2 without a message

A [ttsc 0.40.1 issue](https://github.com/samchon/ttsc/issues/2121)
can affect `sync` with lint plugins even if `ttsc check --noEmit` succeeds.
Both `init` and `doctor` warn about the affected settings, including
inherited values. Review `allowImportingTsExtensions` in the base config.
If imports already use `.js` paths, a local override of `false` may be
enough. Check the effect on all emitted paths before enabling
`rewriteRelativeImportExtensions`. The warning leaves your config untouched.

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

## Catch stale selectors and check controls

This section describes `@wp-typia/ttsc-lint-plugin-wp` **0.8.x**.
CLI 0.32.0 selected `^0.7.0`. Check your installed version with
`npm ls @wp-typia/ttsc-lint-plugin-wp` before comparing results.

Suppose an inspector lets the author pick a post. If its ID changes while the
editor is open, a [`useSelect`](https://developer.wordpress.org/block-editor/reference-guides/packages/packages-data/#useselect)
callback with an empty dependency array can keep using the old ID.

To try this example in a basic scaffold, install the two packages it
imports. These versions work together with the scaffold's block packages.

```sh
npm install @wordpress/data@10.57.0 @wordpress/core-data@7.54.0
```

Save this hook as `src/use-selected-post.ts`.

```tsx
import { useSelect } from '@wordpress/data';
import { store as coreStore } from '@wordpress/core-data';

export function useSelectedPost(postId: number) {
  return useSelect(
    (select) => select(coreStore).getEntityRecord('postType', 'post', postId),
    [postId],
  );
}
```

Run `npm run check:code` once with `[postId]`. Change it to `[]` and run the
same command again. Look for a `wordpress/exhaustive-deps` warning about
`postId`. The command can still exit successfully because the default
severity is `warn`. Restore `[postId]` so picking a new post refreshes the
record. The imported store is stable. Keep the store-only overload
`useSelect(coreStore)` as is. The check also covers `useSuspenseSelect` and
standard React dependency hooks.

When comparing results with WordPress ESLint 29, expect a few differences.
The contributor treats `[postId!]` as `[postId]` and follows property reads
such as `row!.postId`. In `[state, dispatch, pending]` from
[`useActionState`](https://react.dev/reference/react/useActionState), the
dispatcher is stable. Include `state` and `pending` if the hook reads them.

- **Keyboard access.** A clickable `div` needs keyboard handling even with
  `role="button"`. A link with `href={undefined}` and a video or audio
  player without native controls also need keyboard handling for clicks.
  Use a native `button` for an action. Interaction checks
  skip custom components such as `Link` because their rendered element is
  unknown. Test the rendered control with a keyboard.
- **Array callbacks.** A `map` callback that returns a title only for
  visible cards also adds an `undefined` item for every hidden card.
  Filter first, then return a title for every remaining card. Use `forEach`
  for side effects. `wordpress/array-callback-return` checks direct
  callbacks and reports bare returns or paths that fall through. It uses
  TypeScript control flow. Keep ESLint for callbacks returned by a factory
  or when you rely on custom rule options.
- **Duplicate imports.** In TypeScript, `wordpress/import-no-duplicates`
  groups repeated imports from the same module, including relative paths
  that TypeScript resolves to one file. A separate `import type` can coexist
  with a value import. Keep ESLint for custom resolvers and automatic fixes.
  JavaScript continues to use `no-duplicate-imports`.
- **ARIA.** `aria-valuemin` is valid on `role="progressbar"`.
  `aria-checked` on a button triggers `wordpress/role-supports-aria-props`.
- **JSDoc.** If a documented function changes `title` to `headline`, update
  its `@param` too. A stale name triggers `wordpress/jsdoc-check-param-names`.
  The preset adds 22 checks for documented APIs, types, tags and layout.
  These checks leave your source unchanged. Review custom JSDoc dialects,
  complex Closure types and cross-file references separately.

## Review the remaining ESLint rules

The [WordPress ESLint plugin](https://developer.wordpress.org/block-editor/reference-guides/packages/packages-eslint-plugin/)
ships WordPress rules and also enables rules from other packages. With
`@wp-typia/ttsc-lint-plugin-wp` 0.8.x the comparison baseline is
[`@wordpress/eslint-plugin` 29.0.0](https://www.npmjs.com/package/@wordpress/eslint-plugin/v/29.0.0).
All 36 WordPress-owned rules have native implementations. The recommended
preset enables 20 of them for ordinary block files.

These counts use the pinned recommended configuration with TypeScript
and Prettier present. The native column includes rules whose options differ
and partial replacements listed in `partialRules`.
Local overrides and dependency versions can change these numbers.

| File                | Enabled in ESLint | Native checks | Formatting | Remaining |
| ------------------- | ----------------: | ------------: | ---------: | --------: |
| `src/edit.tsx`      |               132 |           126 |          1 |         5 |
| `src/view.js`       |               144 |           132 |          1 |        11 |
| `src/view.test.jsx` |               142 |           130 |          1 |        11 |

The table covers the plugin preset alone. WordPress Scripts can select a
different plugin version and add unit test rules. For example, in the
Scripts 35.0.0 default config with plugin 26.0.0, `src/edit.tsx` enabled 124
rules. The contributor covers 118 of those rule IDs. Formatting accounts
for one and five remain. On `src/view.test.jsx`, the matching optional runner
covered 11 more rules with Scripts 35.0.0 or eight more with Scripts 37.3.0.

These counts measure active rule IDs. Eight native rules in each example
use the upstream severity with different options. For `src/edit.tsx`,
keep these five checks in ESLint if your project relies on them.

- `@typescript-eslint/no-shadow` and `@typescript-eslint/no-unused-vars`
- `import/no-extraneous-dependencies`
- `react/jsx-uses-react` and `react/jsx-uses-vars`

The WordPress preset checks HTML and SVG property names in JSX. For example,
use `className` in `save.tsx` and keep `data-wp-interactive` as written.
It also checks that a React class component's `render` method returns a value.
When updating an older plugin, `wordpress/no-deprecated` checks for legacy
React APIs and lifecycle methods. For example, it flags `ReactDOM.render`
and the named import below, even though the local name is `mount`.

```js
import { render as mount } from 'react-dom';
```

Review the call site before switching to `createRoot`. A similarly named
import from `@wordpress/element` is outside this check. The three React
rules target the default React syntax and the pinned React 19 preset.
Keep ESLint for custom pragmas, older React targets or component classes
identified only through JSDoc.

In JavaScript and JSX, the recommended preset checks each documented
`@param` and `@return` for a type. For example, when a block label comes
from an optional parameter, document the default and the return value.

```js
/**
 * @param {string} [label=Save] Button label.
 * @return {string} Label for the button.
 */
export function buttonLabel(label = 'Save') {
  return label;
}
```

The two checks are `wordpress/jsdoc-require-param-type` and
`wordpress/jsdoc-require-returns-type`. The TypeScript override turns
both off for `.ts` and `.tsx` files. Keep other JavaScript checks such as
`no-undef` and `import/no-unresolved` where needed. Compare `wp-scripts lint-js`
and `npm run check:code` on the same files before removing any CI checks.
Keep project-specific ESLint rules, Stylelint and formatting checks.
Review `eslint-disable` comments when you switch. They refer to ESLint
rule IDs, so a previously suppressed warning can appear under a new
`wordpress/` name. Check why the code needed the exception before
changing the dependency list.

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
[Create Block adoption](./create-block.md) follows the same workflow. The
example targets CLI 0.34.0. Use the same released version throughout.

```sh
npx wp-typia@0.34.0 init
```

Check that the preview lists the intended contributor version. The 0.9.x
upgrade adds the migration check to unchanged managed configs and restores
missing project overrides. It can also update unchanged type declarations
in the migration UI, registry, fuzz runner and Interactivity store. Review
the file changes before applying.

```sh
npx wp-typia@0.34.0 init --apply
npm install
```

Run `npm run sync` for a block project. If you have saved migration versions,
refresh the generated checks before running the compiler. This leaves
released snapshots intact.

```sh
npx wp-typia@0.34.0 migrate scaffold --all
```

The generated `conversion-checks.json` lets ttsc detect missing tables and
members, including tables required by a rename. If a merge repeats a JSON
key, regenerate the file. Both doctor and ttsc reject ambiguous checks.

Finally, run these checks. A standalone Query Loop scaffold can go directly
from `npm install` to this step.

```sh
npm run check:code
npm run build
```

The CLI adds a missing `@param` to the migration helper, Query Loop extension
or Interactivity validator only when the comment and function still match
the generated version. If you customized the function, document the
parameter yourself. For the original `useTrackElement` in `interactivity.ts`,
the plan also removes two stable module references from effect dependencies.
The element check runs on mount with `[]`. The context update depends on
`[hasElement]`. Review your own dependencies if you edited this hook.

Check the CLI version in your `migration:*` scripts. An older pinned CLI can
write the old signatures again when it regenerates `registry.ts` and
`fuzz.ts`. Use the same CLI version for `init` and `migrate scaffold --all`.
If you already ran the old command, preview `init` again. It recognizes the
old declarations even after the managed lint config has been upgraded.

If you maintain your own config, follow the
[contributor setup](https://github.com/imjlk/wp-typia/tree/main/packages/ttsc-lint-plugin-wp#install).
Keep your existing rules and domain. Resolve any conflicting files before
running `init --apply` again. For customized interfaces, convert only the
signatures flagged by the checker. Review the changes and rerun your tests.
