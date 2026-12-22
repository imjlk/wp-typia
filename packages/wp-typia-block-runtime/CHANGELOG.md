# @wp-typia/block-runtime

## 0.12.0 — 2026-12-22

### Minor changes

- [7ebba8e9](https://github.com/imjlk/wp-typia/commit/7ebba8e950c654c305784f17e811a818734bf6f7) Add `preserveExampleInnerBlocks` to the `syncBlockMetadata(...)` options. When it is `true` and `block.json` already has an `example.innerBlocks` array, metadata sync keeps that authored nested preview and still regenerates `example.attributes` from the TypeScript interface, both when writing and with `{ check: true }`. The default stays `false`, which replaces the whole `example` object as before. — Thanks @imjlk!

### Patch changes

- [a3fda633](https://github.com/imjlk/wp-typia/commit/a3fda6338d1f6029aa2371779a2feead1c1a755c) Fix the Typia/Webpack compatibility preflight for typia 15.7. The guard now accepts typia 15.7.x with matching `ttsc` and `@ttsc/unplugin` 0.41.x and TypeScript >=7.1.0, rejects typia 15.7.x with the 0.40.x pair, and names the unmet compiler, plugin, or TypeScript requirement in the error. — Thanks @imjlk!
- [65fb469e](https://github.com/imjlk/wp-typia/commit/65fb469e92a77a88653ad804eefaac8c7ca37662) Build and check workspace packages with `typia@15.7.0`, `ttsc@0.41.2`, and `typescript@7.1.2`. — Thanks @imjlk!
- Updated dependencies: api-client (npm)@0.5.7

## 0.11.7 — 2026-12-18

### Patch changes

- [e01359a6](https://github.com/imjlk/wp-typia/commit/e01359a6bc64631d576a7f9d07dae8edfe95b342) Remove `engines.bun` from published package manifests. The packages and the `wp-typia` CLI run on Node.js, so npm consumers are no longer asked for a Bun version. Only the private repository root still requires Bun for monorepo development. — Thanks @imjlk!
- Updated dependencies: api-client (npm)@0.5.6

## 0.11.6 — 2026-12-15

### Patch changes

- [66472e6e](https://github.com/imjlk/wp-typia/commit/66472e6e704706a758a3de071ddfb6d1da751ffc) Prepare the standard `build/` directory before the editor and script-module compilers load WordPress lint rules. This prevents intermittent `@ttsc/lint: config dependency changed between base evaluations` errors on a clean webpack build. Existing output stays in place until webpack handles it. — Thanks @imjlk!
- [5ad41fd0](https://github.com/imjlk/wp-typia/commit/5ad41fd0388cde2502b5f938b0913fb474d908a4) Include the repository’s full license text in the npm package so you can read it offline after installation. The declared GPL-2.0-or-later license stays the same. — Thanks Junglei Kim!
- Updated dependencies: api-client (npm)@0.5.5

## 0.11.5 — 2026-12-13

### Patch changes

- [4097078d](https://github.com/imjlk/wp-typia/commit/4097078de995111c3db86f8f0d695d0993de0b8c) Preserve script module dependencies emitted by WordPress Scripts. The browser can resolve `@wordpress/interactivity` on older editors when a persistence block loads. Rebuild standalone projects after updating the runtime. For workspaces, follow the webpack configuration steps in UPGRADE.md. — Thanks @imjlk!

## 0.11.4 — 2026-12-12

### Patch changes

- [f50514f1](https://github.com/imjlk/wp-typia/commit/f50514f1d614b615001270b297ba139051484393) Support the ttsc 0.40 toolchain. Keep the earlier lint contributor peer ranges and check that typia 15.6 uses a matching compiler and Webpack plugin before building. — Thanks @imjlk!
- Updated dependencies: api-client (npm)@0.5.4

## 0.11.3 — 2026-12-12

### Patch changes

- [72eaac08](https://github.com/imjlk/wp-typia/commit/72eaac08c985380dcfc56f2842c7c8c28e080d22) Fix `wp-typia init` for `@wordpress/create-block` projects so that the first sync keeps the existing block attributes.
  
  - `tags.Default` from `@wp-typia/block-runtime/typia-tags` accepts an array of strings, numbers or booleans, as typia's own `tags.Default` does.
  - The generated `types.ts` imports the wp-typia tags and now declares `source` and `selector`, integers, and array defaults. Sync used to fail on integer and array attributes, and dropped `source` and `selector`.
  - When an attribute cannot be declared in `types.ts`, such as `source: "attribute"` or an object default, init reports the project as unsupported and writes nothing.
  - An unedited create-block `tsconfig.json` gets `allowJs`, and the adoption `tsconfig.json` includes `scripts/` and root JavaScript files. A second `init` now reports the project as initialized.
  - A block in `src/blocks/` (slug `blocks`) is detected.
  - A TypeScript create-block template gets `@wordpress/blocks@^17.3.0`, whose types accept the `registerBlockType` call it writes. — Thanks @imjlk!

## 0.11.2 — 2026-11-29

### Patch changes

- [965d6db6](https://github.com/imjlk/wp-typia/commit/965d6db6561b6819b7b4109b74eb2095b2abfb13) Update the example and scaffold build tools to WordPress Scripts 35. New first-party projects select patched transitive development dependencies for their package manager and continue to support Node 24.0. — Thanks @imjlk!

## 0.11.1 — 2026-11-28

### Patch changes

- [44fec67b](https://github.com/imjlk/wp-typia/commit/44fec67b8d12aca010088bd88e8a21457211f2a5) Refresh the build tooling and runtime dependencies across the monorepo. Use the
  WordPress 7.2 release's wp-scripts line for generated projects and update the
  local WordPress development environment. — Thanks @imjlk!
- [44fec67b](https://github.com/imjlk/wp-typia/commit/44fec67b8d12aca010088bd88e8a21457211f2a5) Adopt Typia 15.5 and the ttsc 0.38 toolchain in the workspace and generated
  projects. Retain Webpack compatibility for the supported Typia 14 toolchains
  and migrate the managed lint repair during retrofit. — Thanks @imjlk!
- Updated dependencies: api-client (npm)@0.5.3

## 0.11.0 — 2026-11-12

### Minor changes

- [d969ddd4](https://github.com/imjlk/wp-typia/commit/d969ddd4ec1aa5d34c1bd53d5e0c790e47c288a8) Update the supported build toolchain to ttsc 0.30.4 and typia 14.0.6,
  including generated projects and the WordPress lint contributor compatibility
  range. Retain the version-pinned native compatibility repairs and their
  regression coverage.
  
  Generated and retrofitted projects now require typia 14. Its standalone CLI was
  removed upstream; use the managed ttsc/ttsx commands and @ttsc/unplugin integration.
  
  Match typia 14 Unicode code-point length checks in generated PHP validators,
  migration helpers, and example-value generation. Non-ASCII limits now count
  characters instead of UTF-8 bytes or UTF-16 code units. — Thanks @imjlk!

### Patch changes

- Updated dependencies: api-client (npm)@0.5.2

## 0.10.2 — 2026-09-16

### Patch changes

- [8f3ff3df](https://github.com/imjlk/wp-typia/commit/8f3ff3dfeeeb6fa9701e33d0b02efc414d6ad448) Fix six high-severity CodeQL security alerts and a pre-existing `@wp-typia/block-types` build failure.
  
  Four ReDoS regex patterns (import matching in `cli-add-workspace-rest-sync-script-shared.ts` and `cli-add-workspace-ai-sync-rest-anchors.ts`, timeout and unknown-template matchers in `cli-diagnostics.ts`, path validation in `cli-scaffold-output.ts`) are rewritten to eliminate nested quantifiers with overlapping match domains — the import patterns now match one line per iteration, the timeout alternation uses a bounded character class, and the path validator treats `/` as a pure delimiter. A shared `isSafeSchemaKey` guard protects the JSON Schema constraint assignments against `__proto__`, `constructor`, and `prototype` keys.
  
  The `registerScaffoldBlockType` cast in `@wp-typia/block-types` now uses the actual `registerBlockType` parameter type instead of `Partial<BlockType>`, which no longer satisfies the `@wordpress/blocks` 15.27 `SettingsBlockConfiguration` signature under `exactOptionalPropertyTypes: true`. — Thanks @imjlk!

## 0.10.1 — 2026-08-11

### Patch changes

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
- Updated dependencies: api-client (npm)@0.5.1

## 0.10.0 — 2026-08-01

### Minor changes

- [6efff7a4](https://github.com/imjlk/wp-typia/commit/6efff7a4ade85fea0112e77b11ae519d8a08aaa6) Added: migration diff detects default-value changes and classifies attribute removal in a dedicated risk bucket.
  
  - `MigrationRiskSummary` now exposes a `removal` bucket separate from `additive`. Attribute drops (`drop` diff kind) are no longer folded into the additive risk category, so data-loss edges surface independently in risk summaries, generated registries, and the migration dashboard.
  - `createMigrationDiff` now emits a `default-change` diff outcome when a manifest attribute's default value appears, disappears, or changes between versions. Previously default-value transitions were silently ignored during diff planning.
  - The empty risk summary and risk summary formatter across `@wp-typia/block-runtime`, `@wp-typia/project-tools`, and generated-project templates (`helpers.ts`, `index.ts`, `report.ts`, `types.ts`) now include the `removal` bucket. — Thanks @imjlk!
- [d1c88b30](https://github.com/imjlk/wp-typia/commit/d1c88b305712ea4ebfcdcf25b53481d80eca43ea) Added: recursive type declarations are now unrolled to a bounded depth instead of throwing.
  
  - The metadata parser previously threw `Recursive types are not supported` on any self-referential or mutually recursive type declaration. It now unrolls the type tree to a configurable maximum depth (default: 5) and emits a terminal empty-object leaf node at the depth limit.
  - `analyzeSourceType`, `analyzeSourceTypes`, and `SyncBlockMetadataOptions` accept an optional `maxRecursiveDepth` parameter to override the default.
  - All downstream consumers (manifest projection, PHP validator, JSON Schema, migration diff) handle the bounded finite tree transparently without changes. — Thanks Junglei Kim!
- [f6fee9dc](https://github.com/imjlk/wp-typia/commit/f6fee9dc7361015a52b721e1f42e670c38b26f0a) Added: TypeScript utility types (`Partial`, `Required`, `Readonly`, `Pick`, `Omit`, `Record`) are now resolved by the metadata parser instead of throwing "Generic type references are not supported".
  
  - `Partial<T>` marks all properties optional; `Required<T>` marks all required.
  - `Readonly<T>` is a passthrough (serialization ignores mutability).
  - `Pick<T, Keys>` and `Omit<T, Keys>` select or exclude properties by string-literal union keys.
  - `Record<K, V>` produces a permissive empty object (block attributes are flat JSON).
  - Unrecognized generics still throw as before. — Thanks Junglei Kim!
- [790b24a1](https://github.com/imjlk/wp-typia/commit/790b24a183d8105355ca151856cc31ac16961ea8) Added: parser accuracy improvements for utility types.
  
  - `Required<T>` now works on discriminated unions, making each branch's properties required branch-wise.
  - `Pick` and `Omit` no longer throw when the source type has unsupported members that are being excluded. The parser falls back to parsing only retained properties individually.
  - Built-in utility type names (`Partial`, `Required`, `Readonly`, `Pick`, `Omit`, `Record`) are no longer shadowed by user-defined declarations with the same name in project source files. — Thanks Junglei Kim!

### Patch changes

- [d5e76407](https://github.com/imjlk/wp-typia/commit/d5e76407d99dbc969774af2a98e5c18101df2350) Fixed: utility type edge cases for Record literal keys and type narrowing.
  
  - `Record<'a' | 'b', V>` now produces concrete typed properties for each literal key instead of an empty permissive object. Non-literal keys (`Record<string, V>`) still produce an open object.
  - `extractKeyLiterals` type narrowing fixed: the union branch no longer relies on `every()` + `flat()` which fails to narrow under strict mode. — Thanks @imjlk!
- [285dfcf4](https://github.com/imjlk/wp-typia/commit/285dfcf434471c4384b31718e39280e033120cc9) Refactored: eliminate 11 duplicate `wp: {...}` object literals in metadata parser.
  
  - All attribute node construction in `metadata-parser.ts` now uses `baseNode(kind, pathLabel)` + spread overrides instead of repeating the full `wp`, `constraints`, `enumValues`, `union` boilerplate.
  - Removed unused `defaultAttributeConstraints` import from the parser.
  - Renamed local `baseNode` variable in `parseInterfaceDeclaration` to `extendedNode` to avoid shadowing the imported `baseNode` function. — Thanks Junglei Kim!
- [2ccb2883](https://github.com/imjlk/wp-typia/commit/2ccb288348e7b7bc1a8c511eb9681fe01310bd6e) Fixed: total node count cap prevents exponential expansion from multi-branch recursive types.
  
  - The parser now tracks total attribute nodes created during a single analysis run and emits a terminal leaf when the count exceeds 5000, preventing memory exhaustion from multi-branch recursive types like binary trees at high depth. — Thanks Junglei Kim!
- [ba708839](https://github.com/imjlk/wp-typia/commit/ba70883964d43b9cb963d49211b32b56a1daf9a9) Added: PHP validator regression test for recursive type terminals.
  
  - New test verifying that manifest projection and PHP generation warning collection handle recursive terminal nodes (empty objects) without errors.
  - Documented known limitation: non-object recursive aliases produce object terminals instead of preserving the outer kind. — Thanks Junglei Kim!

## 0.9.0 — 2026-08-01

### Minor changes

- [6efff7a4](https://github.com/imjlk/wp-typia/commit/6efff7a4ade85fea0112e77b11ae519d8a08aaa6) Added: migration diff detects default-value changes and classifies attribute removal in a dedicated risk bucket.
  
  - `MigrationRiskSummary` now exposes a `removal` bucket separate from `additive`. Attribute drops (`drop` diff kind) are no longer folded into the additive risk category, so data-loss edges surface independently in risk summaries, generated registries, and the migration dashboard.
  - `createMigrationDiff` now emits a `default-change` diff outcome when a manifest attribute's default value appears, disappears, or changes between versions. Previously default-value transitions were silently ignored during diff planning.
  - The empty risk summary and risk summary formatter across `@wp-typia/block-runtime`, `@wp-typia/project-tools`, and generated-project templates (`helpers.ts`, `index.ts`, `report.ts`, `types.ts`) now include the `removal` bucket. — Thanks @imjlk!
- [d1c88b30](https://github.com/imjlk/wp-typia/commit/d1c88b305712ea4ebfcdcf25b53481d80eca43ea) Added: recursive type declarations are now unrolled to a bounded depth instead of throwing.
  
  - The metadata parser previously threw `Recursive types are not supported` on any self-referential or mutually recursive type declaration. It now unrolls the type tree to a configurable maximum depth (default: 5) and emits a terminal empty-object leaf node at the depth limit.
  - `analyzeSourceType`, `analyzeSourceTypes`, and `SyncBlockMetadataOptions` accept an optional `maxRecursiveDepth` parameter to override the default.
  - All downstream consumers (manifest projection, PHP validator, JSON Schema, migration diff) handle the bounded finite tree transparently without changes. — Thanks @imjlk!
- [f6fee9dc](https://github.com/imjlk/wp-typia/commit/f6fee9dc7361015a52b721e1f42e670c38b26f0a) Added: TypeScript utility types (`Partial`, `Required`, `Readonly`, `Pick`, `Omit`, `Record`) are now resolved by the metadata parser instead of throwing "Generic type references are not supported".
  
  - `Partial<T>` marks all properties optional; `Required<T>` marks all required.
  - `Readonly<T>` is a passthrough (serialization ignores mutability).
  - `Pick<T, Keys>` and `Omit<T, Keys>` select or exclude properties by string-literal union keys.
  - `Record<K, V>` produces a permissive empty object (block attributes are flat JSON).
  - Unrecognized generics still throw as before. — Thanks @imjlk!
- [790b24a1](https://github.com/imjlk/wp-typia/commit/790b24a183d8105355ca151856cc31ac16961ea8) Added: parser accuracy improvements for utility types.
  
  - `Required<T>` now works on discriminated unions, making each branch's properties required branch-wise.
  - `Pick` and `Omit` no longer throw when the source type has unsupported members that are being excluded. The parser falls back to parsing only retained properties individually.
  - Built-in utility type names (`Partial`, `Required`, `Readonly`, `Pick`, `Omit`, `Record`) are no longer shadowed by user-defined declarations with the same name in project source files. — Thanks @imjlk!

### Patch changes

- [d5e76407](https://github.com/imjlk/wp-typia/commit/d5e76407d99dbc969774af2a98e5c18101df2350) Fixed: utility type edge cases for Record literal keys and type narrowing.
  
  - `Record<'a' | 'b', V>` now produces concrete typed properties for each literal key instead of an empty permissive object. Non-literal keys (`Record<string, V>`) still produce an open object.
  - `extractKeyLiterals` type narrowing fixed: the union branch no longer relies on `every()` + `flat()` which fails to narrow under strict mode. — Thanks @imjlk!
- [285dfcf4](https://github.com/imjlk/wp-typia/commit/285dfcf434471c4384b31718e39280e033120cc9) Refactored: eliminate 11 duplicate `wp: {...}` object literals in metadata parser.
  
  - All attribute node construction in `metadata-parser.ts` now uses `baseNode(kind, pathLabel)` + spread overrides instead of repeating the full `wp`, `constraints`, `enumValues`, `union` boilerplate.
  - Removed unused `defaultAttributeConstraints` import from the parser.
  - Renamed local `baseNode` variable in `parseInterfaceDeclaration` to `extendedNode` to avoid shadowing the imported `baseNode` function. — Thanks @imjlk!
- [2ccb2883](https://github.com/imjlk/wp-typia/commit/2ccb288348e7b7bc1a8c511eb9681fe01310bd6e) Fixed: total node count cap prevents exponential expansion from multi-branch recursive types.
  
  - The parser now tracks total attribute nodes created during a single analysis run and emits a terminal leaf when the count exceeds 5000, preventing memory exhaustion from multi-branch recursive types like binary trees at high depth. — Thanks @imjlk!
- [ba708839](https://github.com/imjlk/wp-typia/commit/ba70883964d43b9cb963d49211b32b56a1daf9a9) Added: PHP validator regression test for recursive type terminals.
  
  - New test verifying that manifest projection and PHP generation warning collection handle recursive terminal nodes (empty objects) without errors.
  - Documented known limitation: non-object recursive aliases produce object terminals instead of preserving the outer kind. — Thanks @imjlk!

## 0.8.0 — 2026-07-28

### Minor changes

- [fcbb14b0](https://github.com/imjlk/wp-typia/commit/fcbb14b01c68faf1c9e1b7144f356ff93fbb1897) Move the supported development and generated-project toolchain to Node.js 24,
  TypeScript 7, typia 13, and ttsc. Generated projects now declare Node.js 24
  or newer. — Thanks @imjlk!

### Patch changes

- Updated dependencies: api-client (npm)@0.5.0

## 0.7.2 — 2026-07-20

### Patch changes

- [bb6ed414](https://github.com/imjlk/wp-typia/commit/bb6ed414ecbd4bee31a427f1143d33d736b0b6c3) Diagnose type-derived standalone block scaffolds with static package, bootstrap, source-layout, generated-artifact, and REST contract checks. Export the canonical block metadata artifact-path resolver for project-tools and reject malformed or unsafe standalone sync configurations without executing project code. — Thanks @imjlk!
- [bb6ed414](https://github.com/imjlk/wp-typia/commit/bb6ed414ecbd4bee31a427f1143d33d736b0b6c3) Keep fresh built-in scaffolds sync-clean by seeding canonical compiler-derived block metadata, validation, schema, OpenAPI, PHP, and persistence artifacts after scaffold transforms and before dependency installation. Align generated project manifests, runtime identifiers, development startup sync, and package smoke coverage with the same artifact contracts. — Thanks @imjlk!

## 0.7.1 — 2026-06-02

### Patch changes

- Updated dependencies: api-client (npm)@0.4.6

## 0.7.0 — 2026-05-15

### Minor changes

- [f585cbf4](https://github.com/imjlk/wp-typia/commit/f585cbf471450210faa420ccba5656bbbf6363d6) Add typed block nesting contracts that drive `block.json` `parent`, `ancestor`, and `allowedBlocks` metadata during sync, including unknown-reference diagnostics for generated workspaces. — Thanks @imjlk!
- [43b47672](https://github.com/imjlk/wp-typia/commit/43b476720172b572a36f4b15611ad9d57f260a18) Validate configured pattern files against typed block nesting contracts during
  sync, reporting relationship violations with pattern file and block path
  diagnostics while keeping unknown or unparseable pattern content as warnings. — Thanks @imjlk!
- [948c750d](https://github.com/imjlk/wp-typia/commit/948c750de7e298be94e29cd1eca5390623235e98) Generate typed `InnerBlocks` template constants from block nesting contracts and
  validate template tuples against declared `allowedBlocks`, `parent`, and
  `ancestor` relationships during sync. — Thanks @imjlk!

## 0.6.1 — 2026-05-13

### Patch changes

- [6d0ec1e1](https://github.com/imjlk/wp-typia/commit/6d0ec1e19f85b8629540341325391ef12e5ff9f9) Add first-class preserve-on-empty metadata for manual settings secrets, including
  Typia tags, OpenAPI schema extensions, CLI aliases, generated admin settings
  form behavior, and documentation. — Thanks @imjlk!

## 0.6.0 — 2026-05-12

### Minor changes

- [0c29c393](https://github.com/imjlk/wp-typia/commit/0c29c3931828cb547e47f35c717df39bf10025e7) Added `@wp-typia/block-runtime/schema-test` helpers for validating smoke and integration response payloads against generated JSON Schema contract artifacts with field-level failure paths. — Thanks @imjlk!
- [82450468](https://github.com/imjlk/wp-typia/commit/82450468cdd72f8d4a287821021b8c0f92173c80) Add first-class secret/write-only field metadata for settings-style REST contracts, including Typia tags, OpenAPI schema extensions, manual REST scaffold flags, and tests that keep raw secrets out of response contracts. — Thanks @imjlk!

## 0.5.1 — 2026-05-10

### Patch changes

- [f4d5058](https://github.com/imjlk/wp-typia/commit/f4d5058f996b4bbf350ff7e1d490d46a1c46f3bd) Add WordPress direct-access guards to generated PHP validator and migration registry artifacts. — Thanks @imjlk!

## 0.5.0 — 2026-04-20

### Minor changes

- [931c781](https://github.com/imjlk/wp-typia/commit/931c781816bed64d00eed424ba2778b563dab9bd) Add duplicate-safe persistent block identity helpers so structured document
  blocks can preserve stable logical ids across normal edits while repairing
  missing or duplicated ids inside the same document tree. — Thanks @imjlk!

## 0.4.10 — 2026-04-19

### Patch changes

- [460d86d](https://github.com/imjlk/wp-typia/commit/460d86d92fc0af94bbcb0542feb400236e9004ae) Remove the deprecated `@wp-typia/create` and `create-wp-typia` package shells from the repository, and update current docs plus publish automation to point directly at `wp-typia`, `@wp-typia/project-tools`, and `@wp-typia/block-runtime`. — Thanks @imjlk!

## 0.4.9 — 2026-04-18

### Patch changes

- [0e7cdac](https://github.com/imjlk/wp-typia/commit/0e7cdac97c8e0793a89aa8c8c812ef76046adab1) Split schema-core manifest and OpenAPI document builders into a focused runtime helper module without changing the public schema-core surface. — Thanks @imjlk!
- [4a29a43](https://github.com/imjlk/wp-typia/commit/4a29a43d79a5f5536389dcb2498f2ac8a328df02) Split `metadata-core` artifact sync routines and endpoint client rendering into focused helper modules without changing the public block-runtime API. — Thanks @imjlk!
- [2d60b6f](https://github.com/imjlk/wp-typia/commit/2d60b6f742b1aaf24cb370f6d3c41282aa3a6a55) Split schema-core and metadata-parser helper clusters into dedicated internal modules while preserving the published block-runtime API surface. — Thanks @imjlk!
- [97997da](https://github.com/imjlk/wp-typia/commit/97997da4b027dfddf25f251fb84bdc5f8d8dcd5c) Split inspector runtime view-model and rendering helpers into focused modules while preserving the public inspector export surface. — Thanks @imjlk!
- [5b71cdc](https://github.com/imjlk/wp-typia/commit/5b71cdced704a0b1f2dcb030c4cf7a8c2c74481f) Refresh the hosted docs site, expand TypeDoc and TSDoc coverage for core plus advanced public surfaces, and document the latest public facade boundaries without changing runtime behavior. — Thanks @imjlk!
- Updated dependencies: api-client (npm)@0.4.5

## 0.4.8 — 2026-04-15

### Patch changes

- [58b9481](https://github.com/imjlk/wp-typia/commit/58b9481152c9171c47354942ef38367ea591ed84) Emit typed wrapper modules for generated `block.json` and `typia.manifest.json` artifacts so built-in scaffolds, migration UI, and reference examples consume `block-metadata.ts`, `manifest-document.ts`, and `manifest-defaults-document.ts` instead of local cast sites. — Thanks @imjlk!
- [9952e4f](https://github.com/imjlk/wp-typia/commit/9952e4f4669dbc6e859906807ef872f9306d3367) Export validated JSON artifact helpers for scaffold `block.json` and `typia.manifest.json` boundaries, and update generated projects, examples, migration UI, and CLI tooling to prefer those runtime validators over raw `as` casts. — Thanks @imjlk!
- [6f20191](https://github.com/imjlk/wp-typia/commit/6f201910690e05b1237dcf8fdf6b2ebb93f98fed) Tighten scaffold/runtime helper generics so registration metadata, nested migration path helpers, and external template render views preserve more caller type information while removing raw scaffold metadata casts from generated and example block registration code. — Thanks @imjlk!

## 0.4.7 — 2026-04-13

### Patch changes

- [6d4bee7](https://github.com/imjlk/wp-typia/commit/6d4bee76f55c1cab40d0d0b4f25a157e17aef7cb) Deduplicate the remaining shared manifest and migration contract types behind
  `@wp-typia/block-runtime/migration-types`, centralize the official workspace
  template package constant, and align built-in scaffold `Edit` emitters on the
  shared `BlockEditProps` typing convention. — Thanks @imjlk!
- Updated dependencies: api-client (npm)@0.4.4

## 0.4.6 — 2026-04-12

### Patch changes

- Updated dependencies: api-client (npm)@0.4.3

## 0.4.5 — 2026-04-12

### Patch changes

- [e9901fa](https://github.com/imjlk/wp-typia/commit/e9901fa3c6b461b7b4c112cba20cc4e5e3654a99) Deduplicate schema-core behind the block-runtime implementation owner while keeping the project-tools import path stable, run project-tools regression tests on pull requests while keeping coverage uploads on main, and refresh workflow actions to reduce wall-clock time and remove Node 20 runtime warnings. — Thanks @imjlk!

## 0.4.4 — 2026-04-11

### Patch changes

- [f3ad2ae](https://github.com/imjlk/wp-typia/commit/f3ad2ae8a94f5db626e080c9972e4749e03a1927) Align persistence and compound scaffold validator and inspector conventions, including generated storage-mode labels and compound add-child validator wiring. — Thanks @imjlk!

## 0.4.3 — 2026-04-10

### Patch changes

- [4a02664](https://github.com/imjlk/wp-typia/commit/4a026642692b6b101d454bd14c70d0b5c28b900e) Fix generated-project Typia/Webpack compatibility by moving generic Typia
  factory calls out of the shared validator helper, adding a fail-fast supported
  toolchain guard around the Webpack integration, and covering the path with
  generated-project build smoke tests. — Thanks @imjlk!

## 0.4.2 — 2026-04-09

### Minor changes

- [e20511a](https://github.com/imjlk/wp-typia/commit/e20511af33a65a9a78cde9b015dac8ec1e9ad4f5) Standardize generated block ids, scoped client ids, persistence resource keys,

### Patch changes

- [ab7d1c9](https://github.com/imjlk/wp-typia/commit/ab7d1c9afaf4039b5053991ca9fe88cabcd46a13) Publish shared API client utilities and runtime primitives from `@wp-typia/api-client`, reuse them across rest and runtime packages, and align active package Bun minimums with `1.3.11`. — Thanks @imjlk!
- [0cc5a61](https://github.com/imjlk/wp-typia/commit/0cc5a61bb50bc0fd871645b6dad29b01bb66950b) Make block metadata helpers live in `@wp-typia/block-runtime` as the single source of truth and have `@wp-typia/project-tools` re-export the identical runtime modules instead of carrying duplicate copies. — Thanks @imjlk!
- Updated dependencies: api-client (npm)@0.4.2

## 0.3.0 — 2026-04-07

### Minor changes

- [5a8e531](https://github.com/imjlk/wp-typia/commit/5a8e531c09c3d95a9ac2cabb07487a83c9b0e3c3) Graduate generated-project runtime imports to `@wp-typia/block-runtime`, add
  supported `@wp-typia/block-runtime/blocks` and
  `@wp-typia/block-runtime/metadata-core` surfaces, and update scaffolded
  templates/examples to use them as the normative generated-project runtime and
  sync packages while keeping `@wp-typia/create` as the CLI package plus
  compatibility facade.
  
  Tighten the basic scaffold WordPress baseline by restoring a real
  `editorStyle` asset, renaming the legacy `version` attribute to
  `schemaVersion`, keeping `save.tsx` serialization stable when visibility is
  toggled, bumping generated plugin PHP minimums to 8.0, and changing the
  default scaffold namespace fallback from `create-block` to the normalized
  project slug. — Thanks @imjlk!
- [6937278](https://github.com/imjlk/wp-typia/commit/6937278f24003d31091953eed86433414b3ed42d) Add optional `check` verification mode to `@wp-typia/block-runtime/metadata-core`
  sync helpers so generated projects and repo examples can verify committed
  artifacts without rewriting them. Scaffolded `build` and `typecheck` scripts now
  fail on stale generated metadata instead of silently mutating tracked files,
  while `start`, `dev`, and explicit `sync-*` commands remain refresh-oriented. — Thanks @imjlk!

## 0.2.3 — 2026-04-06

### Patch changes

- Updated dependencies: create (npm)@0.10.1

## 0.2.2 — 2026-04-05

### Patch changes

- Updated dependencies: create (npm)@0.10.0

## 0.2.1 — 2026-04-05

### Patch changes

- Updated dependencies: create (npm)@0.9.0

## 0.2.0 — 2026-04-05

### Minor changes

- [58a8c97](https://github.com/imjlk/wp-typia/commit/58a8c97a52107eb16148a5fd5e3da2ab5a612fba) Add a new manifest-driven `runtime/inspector` surface for generated projects,
  including `useEditorFields`, `useTypedAttributeUpdater`, `FieldControl`, and
  `InspectorFromManifest`, and mirror that subpath through
  `@wp-typia/block-runtime/inspector`. — Thanks @imjlk!

### Patch changes

- Updated dependencies: create@0.8.0

## 0.1.2 — 2026-04-03

### Patch changes

- Updated dependencies: create@0.7.0

## 0.1.1 — 2026-04-02

### Patch changes

- [c8c5429](https://github.com/imjlk/wp-typia/commit/c8c54298019cd1a61a8cfe95001c38efc39eaef5) Add the first `@wp-typia/block-runtime` facade package as the prototype graduation path for block runtime helpers. — Thanks @imjlk!
- Updated dependencies: create@0.6.0

