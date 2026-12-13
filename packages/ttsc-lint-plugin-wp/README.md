# @wp-typia/ttsc-lint-plugin-wp

Run WordPress block checks in `ttsc check --noEmit` alongside TypeScript.
The contributor implements all **36 WordPress rules** in
[`@wordpress/eslint-plugin` 29.0.0](https://www.npmjs.com/package/@wordpress/eslint-plugin/v/29.0.0).
The recommended preset enables **20** of them. The other rules are opt-in,
including `wordpress/no-i18n-in-save`.

The wider WordPress preset also uses React, accessibility, import and JSDoc
rules. Review [coverage](#presets-and-compatibility) before retiring an
existing ESLint gate. The package has no runtime dependency on ESLint,
wp-typia, Typia or WordPress.

## Install

```sh
npm install --save-dev @wp-typia/ttsc-lint-plugin-wp @ttsc/lint@0.40.1 ttsc@0.40.1 typescript
```

In your project root, create these three files. When updating an existing
config, keep your text domain and any local overrides. The two re-exports
belong next to the main config because `ttsc` resolves file patterns relative
to the **declaring file**. A selector declared inside `node_modules` cannot
match your project's `src`.

```ts
// lint.wp-tests.mts
export { wpScriptsTests as default } from '@wp-typia/ttsc-lint-plugin-wp';
```

```ts
// lint.wp-typescript.mts
export { wpScriptsTypeScript as default } from '@wp-typia/ttsc-lint-plugin-wp';
```

```ts
// lint.config.mts
import type { ITtscLintConfig } from '@ttsc/lint';
import { configs } from '@wp-typia/ttsc-lint-plugin-wp';

export default {
  ...configs.wpScriptsRecommended,
  extends: './lint.wp-typescript.mts',
  rules: {
    'wordpress/i18n-text-domain': ['error', { allowedTextDomain: 'my-plugin' }],
  },
} satisfies ITtscLintConfig;
```

Run `npx ttsc check --noEmit`. For a quick check, add
`_n('One post', 'Many posts', count, 'my-plugin')` to a source file with
`_n` imported from `@wordpress/i18n`. The plural rule should flag the missing
count placeholder. Use a placeholder when displaying the count, or choose
between two separately translated labels when the number is hidden.

Using just `configs.wpScriptsRecommended` keeps the global checks. The two
local files add the TypeScript overrides for `.ts`, `.tsx`, `.mts` and `.cts`
and the WordPress exceptions for `*.test.{js,jsx}` and `test/*.{js,jsx}`.
For example, `document.activeElement` is flagged in `edit.jsx` and allowed in
`edit.test.jsx`. When adding your own `ignores`, spread
`configs.wpScriptsRecommended.ignores` to retain the declaration exclusions.

When the current `@ttsc/lint` baseline implements a rule but not an upstream
option payload, the compiled config keeps the severity and records the pair in
`compiledPresets.recommended.optionDowngrades`. Consumers never receive an
option tuple that the native host would silently ignore or reject.

Rules that the native engine exposes but cannot yet execute with equivalent
behavior are omitted and recorded in
`compiledPresets.recommended.behaviorDowngrades`. The current baseline omits
`no-shadow` because `@ttsc/lint` panics on catch clauses, and omits
`jsx-a11y/click-events-have-key-events` plus
`jsx-a11y/no-static-element-interactions` because imported WordPress
components are misclassified as native DOM elements. It also omits
`jsx-a11y/role-supports-aria-props` because the native baseline rejects valid
`aria-valuemin` usage on `role="progressbar"`. Each rule returns to the compiled
preset only after its engine or semantic parity regression passes.

Use `ttsc check --noEmit` as the combined TypeScript and lint gate, or `ttsc
fix` to apply available lint and format fixes. Expose the combined gate under a clear script name such as
`check:code`.

For JavaScript and JSX coverage, set `allowJs: true` and include the relevant
`.js`, `.jsx`, `.cjs`, and `.mjs` paths in the TypeScript project used by the
command. Stylelint and non-code formatting remain separate concerns.

## Optional test runner checks

WordPress Scripts adds a unit test preset on top of the recommended
configuration. Pick the profile that matches your runner. The base setup
does not assume a runner.

| Reference                                                                               | Export            | Native unit rules | Test files                                                                                                    |
| --------------------------------------------------------------------------------------- | ----------------- | ----------------: | ------------------------------------------------------------------------------------------------------------- |
| [Scripts 35.0.0](https://www.npmjs.com/package/@wordpress/scripts/v/35.0.0) with Jest   | `wpScriptsJest`   |          11 of 19 | JS and JSX in `test/` or `__tests__/`, plus `test.js`, `test.jsx` and `*.test.{js,jsx}`                       |
| [Scripts 37.3.0](https://www.npmjs.com/package/@wordpress/scripts/v/37.3.0) with Vitest | `wpScriptsVitest` |           8 of 17 | JS, JSX, TS, TSX, MJS, CJS, MTS and CTS in those directories or with `.test.` or `.spec.` in the final suffix |

Keep both existing overrides and add `lint.wp-unit.mts` in the project root.

```ts
// Use wpScriptsVitest here for a Vitest project.
export { wpScriptsJest as default } from '@wp-typia/ttsc-lint-plugin-wp';
```

In `lint.config.mts`, change only the `extends` value to
`'./lint.wp-unit.mts'`. The runner extends `./lint.wp-typescript.mts`.
Run `ttsc check --noEmit`. Both profiles flag `test.only` and warn on
`it.skip`. The original WordPress JS test exceptions keep their own scope.

Keep the remaining ESLint checks if you rely on them. In particular, the
native Jest profile leaves out `jest/expect-expect` because WordPress also
accepts `measurePerformance`. The Vitest profile leaves out
`vitest/valid-title` because WordPress allows arguments in titles.
These settings lint test code without executing tests.

## Native rules

- `wordpress/components-no-missing-40px-size-prop`
- `wordpress/components-no-unsafe-button-disabled`
- `wordpress/data-no-store-string-literals`
- `wordpress/dependency-group`
- `wordpress/i18n-ellipsis`
- `wordpress/i18n-hyphenated-range`
- `wordpress/i18n-no-collapsible-whitespace`
- `wordpress/i18n-no-flanking-whitespace`
- `wordpress/i18n-no-placeholders-only`
- `wordpress/i18n-no-variables`
- `wordpress/i18n-plural-placeholder`
- `wordpress/i18n-text-domain`
- `wordpress/i18n-translator-comments`
- `wordpress/jsx-no-comment-textnodes`
- `wordpress/no-base-control-with-label-without-id`
- `wordpress/no-dom-globals-in-constructor`
- `wordpress/no-dom-globals-in-module-scope`
- `wordpress/no-dom-globals-in-react-cc-render`
- `wordpress/no-dom-globals-in-react-fc`
- `wordpress/no-ds-tokens`
- `wordpress/no-global-active-element`
- `wordpress/no-global-get-selection`
- `wordpress/no-i18n-in-save`
- `wordpress/no-non-module-stylesheet-imports`
- `wordpress/no-render-return-value`
- `wordpress/no-setting-ds-tokens`
- `wordpress/no-unguarded-get-range-at`
- `wordpress/no-unknown-ds-tokens`
- `wordpress/no-unmerged-classname`
- `wordpress/no-unsafe-render-order`
- `wordpress/no-unsafe-wp-apis`
- `wordpress/no-unused-vars-before-return`
- `wordpress/no-wp-process-env`
- `wordpress/react-no-unsafe-timeout`
- `wordpress/use-import-as`
- `wordpress/use-recommended-components`
- `wordpress/valid-sprintf`
- `wordpress/wp-global-usage`

The `use-recommended-components` rule accepts `{ allowUseWithCaution: true }`
to allow the upstream caution list for `@wordpress/ui`. The default reports
those imports. The flanking-whitespace rule diagnoses the translation and
keeps its text intact on `ttsc fix`.

The two `components-*` rules accept the upstream `checkLocalImports` boolean
to also track relative default imports. `i18n-text-domain` accepts the upstream
`allowedTextDomain` string or string
array. `no-unsafe-wp-apis` accepts a map from an `@wordpress/*` package to the
unstable or experimental named imports allowed from that package.
`no-unsafe-render-order` accepts `checkLocalImports` to include tracked
components imported from relative paths. `no-unused-vars-before-return`
accepts an `excludePattern` for call names that should not be treated as
expensive initializers. The pattern uses Go RE2 syntax. JavaScript-only
lookaheads, lookbehinds, and backreferences are not supported.

The `no-dom-globals-*` rules embed the browser-minus-node global list from
`globals` 16.5.0, the revision satisfying the `globals@^16.0.0` dependency that
`@wordpress/eslint-plugin` 29.0.0 declares. The parity harness installs the
same pinned revision for its ESLint oracle and verifies the generated Go data
remains byte-equivalent, so the repository's own transitive `globals` copy can
never skew which identifiers the two engines treat as DOM-only globals. The
upstream rules are not part of any WordPress preset, so the compiled presets
are unchanged. Enable the rules individually when SSR safety is required.

The Design System token rules embed the 183-token list from
`@wordpress/theme` 5.1.0 used by the pinned ESLint oracle. The parity harness
verifies that the embedded ordered list remains exactly equivalent while the
published contributor retains no runtime dependency on the theme package.

The upstream `react-hooks/rules-of-hooks` and
`react-hooks/exhaustive-deps` identifiers map to the native
`react/rules-of-hooks` and `react/exhaustive-deps` rules. The WordPress
`additionalHooks` option for `useSelect` and `useSuspenseSelect` is recorded as
an option downgrade because the current native rule accepts severity only.
Standard React dependency hooks remain enabled.

## Presets and compatibility

The WordPress-only presets are `configs.custom`, `configs.i18n` and
`configs.recommended`. For a block project replacing `wp-scripts lint-js`,
use `configs.wpScriptsRecommended` with the local files above to include
the supported ecosystem rules and file overrides.

| Scope in the pinned WordPress release          | Coverage                                                                       |
| ---------------------------------------------- | ------------------------------------------------------------------------------ |
| WordPress-owned rules                          | 36 of 36 have native contributors                                              |
| WordPress-owned rules enabled by `recommended` | 20 of 20, including all 10 i18n rules                                          |
| Wider `recommended` configuration              | 114 rule IDs mapped to native checks, 10 handled by formatting, 83 unsupported |
| Differences within the mapped set              | 11 upstream option payloads reduced to severity                                |

Counts span all 17 upstream entries. File overrides can disable an earlier
rule, so these counts describe the inventory across scopes. They are not a
per-file diagnostic count. The four behavior exclusions described above are
included in the unsupported set.

With TypeScript and Prettier present at generation time, the pinned
`recommended` configuration resolves to these representative file scopes.
The native column includes rules running with reduced options.

| File                | Enabled upstream | Native | Formatting | Unsupported |
| ------------------- | ---------------: | -----: | ---------: | ----------: |
| `src/edit.tsx`      |              132 |     96 |          1 |          35 |
| `src/view.js`       |              144 |    101 |          1 |          42 |
| `src/view.test.jsx` |              142 |     99 |          1 |          42 |

When moving an existing project, keep custom ESLint checks and review
`unsupportedRules` and `optionDowngrades`. Examples include
`@typescript-eslint/no-unused-vars`, `import/no-duplicates`, JSDoc checks
and the WordPress-specific `additionalHooks` option. Keep Stylelint and
the project's formatting checks. The npm export `./compatibility.json`
lists all 13 presets, including disabled rules.

The compiled preset records formatter-classified rules in `runnerRules`.
Nine stylistic rules (`semi`, `quotes`, `indent`, `comma-dangle`,
`object-curly-spacing`, `arrow-parens`, `no-trailing-spaces`,
`no-multiple-empty-lines`, and `eol-last`) are runner-classified because
`ttsc format` provably normalizes each concern. The parity harness
re-verifies every claim on each run — a formatter regression fails the
build instead of silently invalidating the classification. Rules the
formatter leaves untouched (such as `key-spacing`, `space-infix-ops`, and
`brace-style`, which normalizes only on newer ttsc releases) deliberately
stay `unsupported`. The TypeScript checker can flag unknown names in TypeScript, but
`no-undef` also applies to unchecked JavaScript.

```ts
import { compatibilityManifest } from '@wp-typia/ttsc-lint-plugin-wp';
const coverage = compatibilityManifest.compiledPresets.recommended;
console.log(coverage.unsupportedRules, coverage.optionDowngrades);
```

The manifest pins the upstream package version and npm integrity. Parity tests
download that exact tarball plus its pinned `@wordpress/theme` token source,
verify both SHA-512 integrities, run the real ESLint rules as the oracle, and
compare their diagnostics with a linked `ttsc` contributor host. Native fixes preserve
template delimiters, non-range hyphens, concatenation separators, and quote
escaping. Dedicated regressions pin those safety guarantees.

## Contributor boundary

The package ships Go rule sources under `rules/` without a contributor-owned
`go.mod`. `@ttsc/lint` copies and links those sources into its own host module,
which is the upstream contributor contract. The `wordpress` namespace and Go
package name must remain aligned.

Rules are based on behavior from `@wordpress/eslint-plugin` 29.0.0 and are
distributed under `GPL-2.0-or-later`. WordPress and the WordPress logos are
trademarks of the WordPress Foundation. This independent compatibility
package has no affiliation with the Foundation.
