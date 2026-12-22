# @wp-typia/ttsc-lint-plugin-wp

## 0.9.2 — 2026-12-22

### Patch changes

- [65fb469e](https://github.com/imjlk/wp-typia/commit/65fb469e92a77a88653ad804eefaac8c7ca37662) Support `ttsc` and `@ttsc/lint` 0.41.x alongside TypeScript 7.1.x in the WordPress lint contributor peer dependencies and compatibility inventory while keeping all earlier supported `ttsc` ranges intact. — Thanks @imjlk!

## 0.9.1 — 2026-12-19

### Patch changes

- [f4e9cdd4](https://github.com/imjlk/wp-typia/commit/f4e9cdd4a1c6d7acc03f91f800580b4047ef59cb) Report a missing safe migration conversion, such as `numberFromString` for text that always holds a number, during `ttsc check`, as `wp-typia migrate doctor` already does. Before, `wordpress/migration-conversions` reported only a missing value map. A missing lossy conversion is still left to `wp-typia migrate doctor --strict`. — Thanks @imjlk!

## 0.9.0 — 2026-12-18

### Minor changes

- [deb59891](https://github.com/imjlk/wp-typia/commit/deb5989130dd1f2848e6f739edea7c3fc8bbe361) Report unfinished migration value maps and missing reasons for lossy conversions during `ttsc check`. New wp-typia projects enable `wordpress/migration-conversions`. Existing projects can opt in and regenerate the conversion checks with `wp-typia migrate scaffold --all`. The WordPress presets keep their existing rules. — Thanks @imjlk!

### Patch changes

- [e01359a6](https://github.com/imjlk/wp-typia/commit/e01359a6bc64631d576a7f9d07dae8edfe95b342) Remove `engines.bun` from published package manifests. The packages and the `wp-typia` CLI run on Node.js, so npm consumers are no longer asked for a Bun version. Only the private repository root still requires Bun for monorepo development. — Thanks @imjlk!
- [17370570](https://github.com/imjlk/wp-typia/commit/173705704bdd3c009cb8428ca6b982baa1b34428) Build the WordPress lint rules with TypeScript 7.1 as well as 7.0. Projects install TypeScript with a caret range, so new installs resolved 7.1.2, and `ttsc` could not build the lint plugin because that release reads a symbol's declarations through a method and returns source file names as a path type. — Thanks @imjlk!

## 0.8.0 — 2026-12-15

### Minor changes

- [f203c59e](https://github.com/imjlk/wp-typia/commit/f203c59ec827af7c689d9a46ddcb5e4e3757345c) Check deprecated React APIs and component lifecycle methods with `wordpress/no-deprecated` in the recommended WordPress preset. Review each diagnostic against the React version your plugin supports. Projects using a custom React pragma can keep the original ESLint rule. — Thanks @imjlk!
- [e96ab4f0](https://github.com/imjlk/wp-typia/commit/e96ab4f00de1cf0f84e3a82840a88a3912abf843) Report missing JSDoc types on JavaScript function parameters and return values in the compiled WordPress preset. Keep both checks disabled on TypeScript files in line with WordPress. Existing JavaScript and JSX projects can add types to their `@param` and `@return` tags before enabling the new checks. — Thanks @imjlk!
- [0f5c03b1](https://github.com/imjlk/wp-typia/commit/0f5c03b1a270290594085503ee8834b41dadc239) Check `useSelect`, `useSuspenseSelect` and React dependencies without flagging module imports. Restore keyboard, interaction and ARIA checks for JSX and add 22 WordPress JSDoc checks to `configs.wpScriptsRecommended`. New diagnostics can fail `check:code`. Preview `wp-typia init` to update managed project dependencies, missing parameter documentation and the original Interactivity effect dependencies. Edited helpers and released snapshots stay intact. See the [lint upgrade guide](https://imjlk.github.io/wp-typia/guides/wordpress-lint/#upgrade-an-existing-wp-typia-project). — Thanks @imjlk!
- [9764ca47](https://github.com/imjlk/wp-typia/commit/9764ca47dfdb23c46aec2432122e22f7131bde04) Catch misspelled JSX attributes and missing returns in React class render methods with `wordpress/no-unknown-property` and `wordpress/require-render-return`. The recommended preset checks HTML and SVG names while allowing WordPress data directives and custom elements. Both replacements are listed in `partialRules`. — Thanks @imjlk!
- [d8fcb1c0](https://github.com/imjlk/wp-typia/commit/d8fcb1c0625d7f493d26b2f3e79f39be0e4caf89) Check for missing values in inline array callbacks with `wordpress/array-callback-return`. The recommended preset flags incomplete `map`, `filter` and `reduce` callbacks and leaves `forEach` available for side effects. The compatibility inventory identifies partial coverage through `partialRules`.
  
  Catch duplicate TypeScript imports with `wordpress/import-no-duplicates`, including module paths resolved to the same relative file. Keep separate value and type-only imports. JavaScript keeps the existing host rule. — Thanks @imjlk!

### Patch changes

- [f30f7de2](https://github.com/imjlk/wp-typia/commit/f30f7de2e59f3a8701f92471977f98dff99d3394) Accept dynamic block URLs such as `href={attributes.buttonUrl}` in the WordPress preset. The new `wordpress/anchor-is-valid` check keeps reporting missing and invalid literal destinations. — Thanks @imjlk!
- [5ad41fd0](https://github.com/imjlk/wp-typia/commit/5ad41fd0388cde2502b5f938b0913fb474d908a4) Include the repository’s full license text in the npm package so you can read it offline after installation. The declared GPL-2.0-or-later license stays the same. — Thanks @imjlk!

## 0.7.0 — 2026-12-13

### Minor changes

- [ff3a4951](https://github.com/imjlk/wp-typia/commit/ff3a49516a6dc4b47d5e6e78807a6c681aa0f0ed) Add optional WordPress Scripts test profiles for Jest and Vitest. Re-export `wpScriptsJest` or `wpScriptsVitest` from a project-local `lint.wp-unit.mts` to lint matching test files with ttsc. `init` and `doctor` recognize the optional file without loading project code. See the [test setup guide](https://imjlk.github.io/wp-typia/guides/wordpress-lint/#add-test-checks-for-jest-or-vitest). — Thanks @imjlk!
- [35fb60cb](https://github.com/imjlk/wp-typia/commit/35fb60cbab868700abfd9b68ebea9a7c87b1f98c) Match all 36 rules from `@wordpress/eslint-plugin` 29.0.0, including plural placeholders, updated design tokens and component recommendations. Keep translation whitespace intact during fixes. Add project-local `wpScriptsTests` and `wpScriptsTypeScript` exports so JS test exceptions and TypeScript overrides apply to consumer files. Follow the package README to add both re-exports when upgrading an existing project. — Thanks @imjlk!

## 0.6.3 — 2026-12-12

### Patch changes

- [f50514f1](https://github.com/imjlk/wp-typia/commit/f50514f1d614b615001270b297ba139051484393) Support the ttsc 0.40 toolchain. Keep the earlier lint contributor peer ranges and check that typia 15.6 uses a matching compiler and Webpack plugin before building. — Thanks @imjlk!

## 0.6.2 — 2026-11-28

### Patch changes

- [44fec67b](https://github.com/imjlk/wp-typia/commit/44fec67b8d12aca010088bd88e8a21457211f2a5) Refresh the build tooling and runtime dependencies across the monorepo. Use the
  WordPress 7.2 release's wp-scripts line for generated projects and update the
  local WordPress development environment. — Thanks @imjlk!
- [44fec67b](https://github.com/imjlk/wp-typia/commit/44fec67b8d12aca010088bd88e8a21457211f2a5) Adopt Typia 15.5 and the ttsc 0.38 toolchain in the workspace and generated
  projects. Retain Webpack compatibility for the supported Typia 14 toolchains
  and migrate the managed lint repair during retrofit. — Thanks @imjlk!

## 0.6.1 — 2026-11-12

### Patch changes

- [d969ddd4](https://github.com/imjlk/wp-typia/commit/d969ddd4ec1aa5d34c1bd53d5e0c790e47c288a8) Update the supported build toolchain to ttsc 0.30.4 and typia 14.0.6,
  including generated projects and the WordPress lint contributor compatibility
  range. Retain the version-pinned native compatibility repairs and their
  regression coverage.
  
  Generated and retrofitted projects now require typia 14. Its standalone CLI was
  removed upstream; use the managed ttsc/ttsx commands and @ttsc/unplugin integration.
  
  Match typia 14 Unicode code-point length checks in generated PHP validators,
  migration helpers, and example-value generation. Non-ASCII limits now count
  characters instead of UTF-8 bytes or UTF-16 code units. — Thanks @imjlk!

## 0.6.0 — 2026-09-16

### Minor changes

- [e810a4e0](https://github.com/imjlk/wp-typia/commit/e810a4e01f213b3f91be1c1b95e131560111f86c) Classify nine more compiled-preset rules as verified `runner` coverage instead of leaving them unsupported.
  
  `semi`, `quotes`, `indent`, `comma-dangle`, `object-curly-spacing`, `arrow-parens`, `no-trailing-spaces`, `no-multiple-empty-lines`, and `eol-last` move to the `runner` classification because `ttsc format` provably normalizes each concern. The parity harness re-verifies every claim on each run across both the minimum (0.23.0) and current (0.26.x) supported ttsc releases: a formatter probe starts from real violations and asserts each concern is normalized with anchored assertions, so an engine regression fails the build instead of silently invalidating the classification.
  
  Rules the formatter leaves untouched (such as `key-spacing` and `space-infix-ops`) stay unsupported, as does `brace-style`, which normalizes only on 0.26.x. Correctness rules like `no-undef` and `import/no-unresolved` also stay unsupported: the TypeScript checker reports their diagnostics only for TypeScript files, while the upstream preset also enables them for unchecked JavaScript. Unsupported preset rules drop from 89 to 80. — Thanks @imjlk!
- [089938b1](https://github.com/imjlk/wp-typia/commit/089938b198cbc10f3f11cb65cb7fdb828cd3bfeb) Port two React correctness rules enabled by the WordPress recommended presets as native `@ttsc/lint` contributors: `react/jsx-no-comment-textnodes` and `react/no-render-return-value`, exposed as `wordpress/jsx-no-comment-textnodes` and `wordpress/no-render-return-value`.
  
  The parity oracle now loads `eslint-plugin-react` 7.37.5 from the pinned Bun store so the react-namespace diagnostics compare directly, and the compiled preset maps the two upstream `react/*` sources to the contributor rule names. Unsupported preset rules drop from 80 to 78. — Thanks @imjlk!

## 0.5.0 — 2026-08-15

### Minor changes

- [d5a384ed](https://github.com/imjlk/wp-typia/commit/d5a384ed37c8a28fbed99f3d5082a332c859b595) Complete WordPress-owned rule parity: port the remaining eight rules from `@wordpress/eslint-plugin` 25.8.0 as native `@ttsc/lint` contributors — `components-no-missing-40px-size-prop`, `components-no-unsafe-button-disabled`, `data-no-store-string-literals`, `dependency-group`, `no-non-module-stylesheet-imports`, `no-unmerged-classname`, `use-import-as`, and `use-recommended-components`.
  
  All 35 WordPress-owned rules now have native contributors; the unsupported classification is empty. Highlights: the two `components-*` rules port the `checkLocalImports` option with kebab-to-Pascal inference for relative default imports; `use-recommended-components` embeds the upstream `@wordpress/ui` allowlist and 29-entry denylist with the shared `unlock( privateApis )` analysis; `dependency-group` ports both grouping modes with their docblock fixes; `data-no-store-string-literals` ports the import-reference and callback-parameter reference collection across direct, callback, and `controls.*` call shapes.
  
  None of the rules belongs to an upstream preset, so compiled presets are unchanged. The eight additional rule sources raise the contributor package's installed footprint
  budget from 360,000 bytes / 40 files to 430,000 bytes / 48 files, following the
  established documented-dataset budget pattern. The parity harness now matches 152
  diagnostics and autofixes on ttsc 0.23.0 and 0.26.2 across three fixture files. — Thanks @imjlk!

## 0.4.0 — 2026-08-14

### Minor changes

- [9891bc70](https://github.com/imjlk/wp-typia/commit/9891bc7068569482cdd00f2d47beb2f597767a80) Port four more WordPress rules from `@wordpress/eslint-plugin` 25.8.0 as native `@ttsc/lint` contributors: `no-ds-tokens`, `no-i18n-in-save`, `react-no-unsafe-timeout`, and `wp-global-usage`.
  
  `wp-global-usage` ports both diagnostics plus their autofixes (`globalThis.NAME` rewrites, including the `window.NAME` member fix); `no-ds-tokens` mirrors the upstream case-insensitive `--wpds-*` boundary regex that the token-validation rules intentionally keep case-sensitive. None of the four rules belongs to an upstream WordPress preset, so compiled presets are unchanged; WordPress-owned rule coverage moves from 23 to 27 contributors (8 unsupported remain).
  
  The additional rules raise the contributor package's unpacked footprint budget from 360,000 to 385,000 bytes, following the documented-dataset budget pattern. — Thanks @imjlk!

## 0.3.0 — 2026-08-14

### Minor changes

- [57bf88e0](https://github.com/imjlk/wp-typia/commit/57bf88e017f072aa1531df06e0af39f9233b5d10) Port the four SSR-safety DOM globals rules from `@wordpress/eslint-plugin` 25.8.0 to native `@ttsc/lint` contributors: `no-dom-globals-in-constructor`, `no-dom-globals-in-module-scope`, `no-dom-globals-in-react-cc-render`, and `no-dom-globals-in-react-fc`.
  
  The rules embed the browser-minus-node global list from `globals` 16.5.0, the pinned revision matching the upstream plugin's `globals@^16.0.0` dependency, and the parity oracle now installs that same revision so the DOM-only global set cannot drift between engines. The upstream rules belong to no WordPress preset, so compiled presets are unchanged; enable the rules individually for SSR safety. WordPress-owned rule coverage moves from 19 to 23 contributors. The embedded global list raises the contributor package's unpacked footprint budget from 275,000 to 360,000 bytes, mirroring the documented-dataset budget pattern used by the Design System token rules. — Thanks @imjlk!

## 0.2.0 — 2026-08-11

### Minor changes

- [47bcc15f](https://github.com/imjlk/wp-typia/commit/47bcc15f755c9b57705fb9299b61898979e28bde) Added: port five WordPress runtime safety rules to native TypeScript-Go
  contributors and map the upstream React Hooks rules to their `@ttsc/lint`
  counterparts. The compiled WordPress recommended preset now preserves test-file
  overrides and records the unsupported WordPress-specific dependency-hook option
  as an explicit downgrade. — Thanks @imjlk!
- [383d8d13](https://github.com/imjlk/wp-typia/commit/383d8d13393927a53f319c0a29c39c364464aab9) Added: complete native contributor coverage for all 19 WordPress-owned rules
  enabled by the upstream recommended preset. The new rules protect Design
  System token usage, semantic render ordering, and expensive initializers before
  early returns, with pinned ESLint parity and typed rule options.
  Generated persistence templates now defer client-state initialization until
  after their early-return guards and pass the completed preset unchanged. — Thanks @imjlk!
- [e3a7bd29](https://github.com/imjlk/wp-typia/commit/e3a7bd290c0b27c3e095736d7aaa39c6b8451c35) Added: compile the supported portion of the ordered WordPress ESLint recommended
  preset into a static ttsc config chain that preserves file scopes, ignores,
  severities, and supported rule options without a consumer runtime dependency on
  ESLint. Unsupported option payloads retain their severity and are recorded as
  option downgrades in the compatibility manifest. — Thanks @imjlk!
- [c275a84e](https://github.com/imjlk/wp-typia/commit/c275a84ee7d8a975715e216c7d76740862de3f03) Changed: make `ttsc check --noEmit` the generated WordPress code-quality gate
  for TypeScript and JavaScript, backed by the compiled WordPress Scripts preset.
  Scaffolds and retrofit plans now expose explicit `check:code` and `check`
  scripts without lint-only aliases, preserve existing project-owned aggregate
  checks, use ESM-safe lint configuration files, and remove the legacy WordPress
  ESLint and TypeScript 6 compatibility stack from consumer projects. Updated the
  ttsc toolchain to 0.26.2 and retained the exact mapped-type formatting repair
  until an unpatched upstream release passes the regression. The compiled preset
  also publishes explicit behavior downgrades for one native engine failure and
  three JSX semantic mismatches instead of enabling unsafe rules, covering two
  component-classification false positives and valid progressbar ARIA values.
  Generated checks keep ttsc formatting write-only, retain Prettier for
  JavaScript and non-code formatting, and let `ttsc check` own TypeScript,
  JavaScript, and WordPress lint diagnostics. — Thanks @imjlk!
- [98cd4ae0](https://github.com/imjlk/wp-typia/commit/98cd4ae056d2240d27d807ad25d5a6334d0aa8f3) Added: port the seven remaining WordPress internationalization rules to native
  TypeScript-Go contributors, including diagnostics, safe fixes, translator
  comment validation, and full parity for the WordPress-owned `i18n` preset.
  Generated block placeholders now use a Unicode ellipsis so new projects satisfy
  that preset without a follow-up lint fix. — Thanks @imjlk!

## 0.1.1 — 2026-08-08

### Patch changes

- [18bb0794](https://github.com/imjlk/wp-typia/commit/18bb07946096c463f08fab39d16001fe8c311796) Fixed: harden the initial WordPress ttsc lint contributor after its 0.1.0 seed publish.
  
  - Invalid rule options now fail closed instead of silently disabling WordPress diagnostics.
  - The upstream parity harness verifies cached tarball integrity before executing the pinned WordPress rule oracle.
  - Contextual translation helpers and consecutive diagnostic parsing have additional parity coverage. — Thanks @imjlk!

