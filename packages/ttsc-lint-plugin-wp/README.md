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

Create all three files in the project root. Keep your text domain and local
overrides. `ttsc` resolves file patterns relative to the **declaring file**,
so both re-exports must sit beside your config to match `src`.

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

For rules with unsupported options, the compiled preset keeps the severity
and lists the rule pairs in `compiledPresets.recommended.optionDowngrades`.

The only entry in `compiledPresets.recommended.behaviorDowngrades` is
`no-shadow`. The host rule can panic on a catch clause. Keep that check in
ESLint if you rely on it.

Use `ttsc check --noEmit` for the `check:code` script. Run `ttsc fix` to
apply available lint and format fixes.

For JavaScript and JSX coverage, set `allowJs: true` and include the relevant
`.js`, `.jsx`, `.cjs`, and `.mjs` paths in the TypeScript project used by the
command. Stylelint and non-code formatting remain separate concerns.

## Optional wp-typia migration checks

New wp-typia projects enable `'wordpress/migration-conversions': 'error'`
in `lint.config.mts`. Add that entry to your own `rules` to opt in with
this contributor. The upstream WordPress presets stay unchanged.

A `valueMap` can compile with `large: null` while the editor still needs a
decision about old blocks. The project rule reports the rule file and line
for an unfinished mapping, a missing required table or an absent
`approvedLossy` reason. Like `wp-typia migrate doctor`, it reports a missing
safe conversion and leaves a missing lossy one to `migrate doctor --strict`. It inspects
the literal exports in `src/migrations/rules` and reads the matching fixture
without executing migration code. A transform for the same key takes precedence.

Run `wp-typia migrate scaffold --all` to refresh the generated checks for
the current rules. Without the index, the linter can check `null` entries
and the always-lossy `truncate`, `clamp` and `firstItem` conversions.
Use [strict migration checks](https://imjlk.github.io/wp-typia/guides/migrations/#convert-changed-types-with-declarative-conversions)
to test the actual values.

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

## Selectors, accessible controls and JSDoc

With the **0.8.x** contributor, `configs.wpScriptsRecommended` uses
`wordpress/exhaustive-deps` for React hooks and the two callback-based
[WordPress data hooks](https://developer.wordpress.org/block-editor/reference-guides/packages/packages-data/#useselect).
The preset keeps `react/rules-of-hooks` and forwards
`additionalHooks: '^(useSelect|useSuspenseSelect)$'`. Remove an explicit
`react/exhaustive-deps` override to avoid running both dependency checks.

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

Run `npm run check:code`, change `[postId]` to `[]` and check again. The
warning identifies the missing `postId` dependency. The default severity
is `warn`, so the command can still succeed. Restore `[postId]` so selecting
a new post refreshes the record.
The checker follows the binding of `postId` into nested callbacks, including
object shorthand. The imported `coreStore` stays outside the dependency list.
Both `useSelect(store)` and a selector with no dependency argument are valid.
For your own named hooks, supply an RE2 pattern through `additionalHooks`.
Include both WordPress names when replacing the pattern. Hook aliases and
callbacks passed through arbitrary wrappers can require manual review.
Check any `eslint-disable` comments separately during adoption. Suppressions
using the ESLint rule name do not configure the contributor.

The preset maps `jsx-a11y/anchor-is-valid` to `wordpress/anchor-is-valid`.
Links can read their URLs from block attributes, including conditional
expressions. Missing destinations and literals such as `""`, `"#"` and
`"javascript:void(0)"` still fail. Validate dynamic URLs at runtime.
An explicit `href` after a spread takes precedence. Boolean values and
shorthand `href` leave the link without a destination. A later spread can
still supply one. These checks follow the rendered element and differ from
the pinned WordPress ESLint preset for those cases.

Remove overrides that turn on the host `jsx-a11y/anchor-is-valid` rule.
Keep an explicit `off` override if another config enables that host rule.

Three other native checks handle JSX interaction and ARIA props. A clickable
`div` needs keyboard support. A native `button` handles it already. A
component such as `Link` can render different HTML, so interaction checks
apply to the element it renders. An explicit role still determines which
ARIA props are allowed. For example, `role="progressbar"` allows
`aria-valuemin`, while `role="button"` rejects `aria-checked`.

A few cases intentionally differ from WordPress ESLint 29.

- `[postId!]` and `[postId as number]` both depend on `postId`.
  The checker also follows `row!.postId`. An expression such as
  `postId * 2` still needs a separate variable.
- `useEffect(callback, [callback!])` lists the callback explicitly.
  If you reassign a local function before the effect runs, include the
  function in the dependencies even if its original body captured nothing.
- In `const [state, dispatch, pending] = useActionState(...)`,
  [React keeps dispatch stable](https://react.dev/reference/react/useActionState).
  Include `state` and `pending` when the callback reads them.
- An `a` or `area` with `href={undefined}` lacks a link destination. Its
  click handler needs keyboard support. The same applies to audio and
  video without controls or with `controls={false}`. Test dynamic controls
  in each state.

The 24 `wordpress/jsdoc-*` checks cover access tags, alignment, parameter
and property names, returns, yields, throws and documented types. Each can
be disabled or promoted independently. They implement the WordPress 29
settings, including its known browser and block types. Type expressions use
the TypeScript parser. In JavaScript the recommended preset also requires
types on existing `@param` and `@return` tags. TypeScript overrides disable
these two checks. Keep other JSDoc checks for custom dialects, complex
Closure signatures, project-wide type resolution or automatic fixes. The
selector, accessibility and JSDoc additions only report diagnostics.

## Presets and compatibility

The WordPress-only presets are `configs.custom`, `configs.i18n` and
`configs.recommended`. For a block project replacing `wp-scripts lint-js`,
use `configs.wpScriptsRecommended` with the local files above to include
the supported ecosystem rules and file overrides.

| Scope in the pinned WordPress release          | Coverage                                                                       |
| ---------------------------------------------- | ------------------------------------------------------------------------------ |
| WordPress-owned rules                          | 36 of 36 have native contributors                                              |
| WordPress-owned rules enabled by `recommended` | 20 of 20, including all 10 i18n rules                                          |
| Wider `recommended` configuration              | 146 rule IDs mapped to native checks, 10 handled by formatting, 51 unsupported |
| Differences within the mapped set              | 10 upstream option payloads reduced to severity                                |

Counts span all 17 upstream entries. File overrides can disable an earlier
rule, so these counts describe the inventory across scopes. They are not a
per-file diagnostic count. The unsupported set includes the
`no-shadow` exclusion.

With TypeScript and Prettier present at generation time, the pinned
`recommended` configuration resolves to these representative file scopes.
The native column includes rules running with reduced options.

| File                | Enabled upstream | Native | Formatting | Unsupported |
| ------------------- | ---------------: | -----: | ---------: | ----------: |
| `src/edit.tsx`      |              132 |    126 |          1 |           5 |
| `src/view.js`       |              144 |    132 |          1 |          11 |
| `src/view.test.jsx` |              142 |    130 |          1 |          11 |

The recommended preset also checks React DOM properties and class components.
`wordpress/no-unknown-property` checks authored HTML and SVG attributes with
the pinned React 19 tables. It leaves custom components and `data-wp-*`
directives alone. An unambiguous spelling such as `class` can be fixed to
`className`. The check skips a fix if that name is already present.
`wordpress/require-render-return` catches a missing return in a standard
React class or `createReactClass` render method. A nested callback's return
does not satisfy the check. `wordpress/no-deprecated` reports old React
APIs such as `ReactDOM.render` and lifecycle methods such as
`componentWillMount`. Check the suggested replacement against the React
version you support. All three rules are partial. Keep ESLint for custom
pragmas, older React versions, JSDoc-only component declarations and
project-specific ignore lists.

The recommended preset maps `array-callback-return` to
`wordpress/array-callback-return`. This is partial coverage, recorded in
`partialRules`. The rule checks inline callbacks for missing values on
normal exits and bare returns. It skips `forEach`, generators and async
callbacks outside `Array.fromAsync`. It uses TypeScript control flow, so
unusual loops and callbacks returned by a factory can differ from ESLint.

TypeScript files use `wordpress/import-no-duplicates`. It separates
type-only and namespace imports from ordinary imports, groups side effects
with value imports and uses the TypeScript checker for relative paths.
The diagnostic quotes the original specifier. Keep ESLint for custom
resolvers, aliases across packages and automatic fixes. JavaScript
continues to use `no-duplicate-imports`.

When moving an existing project, keep custom ESLint checks and review
`unsupportedRules` and `optionDowngrades`. Examples include
`@typescript-eslint/no-unused-vars`, `import/no-extraneous-dependencies` and, for
JavaScript files, `import/no-unresolved` and `no-undef`. Keep Stylelint and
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

The second comparison installs the full WordPress preset with the TypeScript
6 parser API in a separate test directory. It checks the effective file
counts and compares rule IDs, severities, lines and the first diagnostic
sentence on a packed TypeScript 7 consumer. This covers the examples in
`tests/fixtures/ecosystem`. Counts measure configuration coverage and
cannot guarantee identical behavior on other code.

## Contributor boundary

The package ships Go rule sources under `rules/` without a contributor-owned
`go.mod`. `@ttsc/lint` copies and links those sources into its own host module,
which is the upstream contributor contract. The `wordpress` namespace and Go
package name must remain aligned.

Rules are based on behavior from `@wordpress/eslint-plugin` 29.0.0 and are
distributed under `GPL-2.0-or-later`. WordPress and the WordPress logos are
trademarks of the WordPress Foundation. This independent compatibility
package has no affiliation with the Foundation.
