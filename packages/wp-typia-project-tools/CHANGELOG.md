# @wp-typia/project-tools

## 0.35.2 — 2026-12-22

### Patch changes

- [30ef17f2](https://github.com/imjlk/wp-typia/commit/30ef17f25b5e6820a994af339fdd3d82e6b18073) The package's shard test scripts, such as `test:scaffold-core`, now include the 48 test files that only `test` ran, so `test:project-tools` runs them as well. The standalone doctor tests have their own `test:standalone-doctor` script. — Thanks @imjlk!
- [b1733791](https://github.com/imjlk/wp-typia/commit/b17337914c190f1e16af6c11f25cc1e27b62b022) Stop shipping `package.json` and `README.md` in plugin ZIPs. `wp-scripts plugin-zip` lists files with npm-packlist, which always adds both, even when the `files` allowlist leaves them out. The `plugin-zip` script of new plugins and workspaces, the `release:zip` script from `wp-typia add integration-env --release-zip`, and `plugin-zip` in new plugins from `@wordpress/create-block --template wp-typia` now run `scripts/trim-plugin-zip.mjs` next. It removes those two files and copies every other entry unchanged, so a WordPress `readme.txt` stays. Existing projects keep their scripts. To update one, copy `scripts/trim-plugin-zip.mjs` from a new project and add ` && node scripts/trim-plugin-zip.mjs` to the end of `plugin-zip`, with the same `--root-folder` option if `wp-scripts plugin-zip` has one. — Thanks @imjlk!
- [65fb469e](https://github.com/imjlk/wp-typia/commit/65fb469e92a77a88653ad804eefaac8c7ca37662) Upgrade new and retrofitted projects to `typia@15.7.0`, `ttsc@^0.41.2`, `@ttsc/unplugin@^0.41.2`, `@ttsc/lint@0.41.2`, `@wp-typia/ttsc-lint-plugin-wp@^0.9.2`, and `typescript@^7.1.2`. Preview the upgrade with `wp-typia init` before running `wp-typia init --apply`. The CLI recognizes unmodified `0.40.1` install hooks and preserves customized scripts. — Thanks @imjlk!
- Updated dependencies: api-client (npm)@0.5.7, block-runtime (npm)@0.12.0, block-types (npm)@0.5.9, rest (npm)@0.4.7

## 0.35.1 — 2026-12-19

### Patch changes

- [f4e9cdd4](https://github.com/imjlk/wp-typia/commit/f4e9cdd4a1c6d7acc03f91f800580b4047ef59cb) Point every suggestion for a nested migration path at the transform the helpers apply. A rename inside an array in an object, such as `settings.rows[].title`, now names `transforms['settings.rows']` in its TODO line, as its suggested transform and `unresolved` entry already did, instead of `transforms['settings']`. A removed branch of a union inside an object, such as `settings.linkTarget`, now gets the same transform suggestion as a top-level union. `migrate verify` checks saved enum values from the default fixture case, as `migrate fuzz` does, instead of from whichever case is listed first. `migrate doctor` now fails when a rule has a transform on an object or union attribute and `src/migrations/helpers.ts` is a copy from before wp-typia 0.34, which never calls that transform. `migrate scaffold` keeps an existing helpers file, so these projects lost the transformed value without a warning. — Thanks @imjlk!

## 0.35.0 — 2026-12-18

### Minor changes

- [3009ecee](https://github.com/imjlk/wp-typia/commit/3009ecee230397955cd984f15244669b5d4b47d2) Generate independent assertions for active conversions, including saved enum members and valid falsy inputs. Preview additions to existing fixtures with `migrate upgrade-rules`. Strict checks now flag missing or conflicting expectations without rewriting reviewed cases. — Thanks @imjlk!
- [228af94f](https://github.com/imjlk/wp-typia/commit/228af94fb30e71d976864ef962e7038e0d9a7bfe) Preview earlier enum mappings with `migrate preview-reuse`. After review, `--apply` can fill matching empty table entries without replacing existing decisions, fixture assertions or approvals. The CLI and generated conversion helper also check signed and unsigned integer ranges before accepting mapped values. — Thanks @imjlk!
- [25c8750a](https://github.com/imjlk/wp-typia/commit/25c8750accaaeda775f57ccd99848a9428ea1b96) Add declarative conversions for type changes between migration versions. Safe conversions (numeric-pattern strings to numbers, numbers to strings, and scalars to arrays of the same kind) are written into a rule's `conversions` automatically. Enum changes get a `valueMap` whose `null` entries the author fills; `satisfies` checks the member keys at compile time, and doctor and verify check that every legacy member is mapped to a value the new type accepts. Lossy conversions (`firstItem`, `truncate`, `clamp`, and free-text strings to numbers) are only suggested and need a reason in the fixture `approvedLossy` to pass `migrate doctor --strict`. Verify and fuzz migrate every legacy member and fail when a converted value does not satisfy the new type. Projects without conversions keep their previous generated output. — Thanks @imjlk!

### Patch changes

- [f5442164](https://github.com/imjlk/wp-typia/commit/f54421649d36c704ba6c05c7a387ec5651749c8c) `wp-typia migrate doctor` no longer reports generated TypeScript migration files as out of sync when a project formatter such as `ttsc format` only rewraps them or changes trailing commas. Real edits to the generated code are still reported. The PHP migration registry is still compared byte for byte. The migration FAQ also explains why a migrated block can keep an older `schemaVersion` value. — Thanks @imjlk!
- [5805f087](https://github.com/imjlk/wp-typia/commit/5805f087c852e7177717087e31938aa0f01a8311) Stop migration rules from silently dropping renamed fields inside array items. `migrate()` resolves `renameMap` and `transforms` by attribute path and never looks inside array items, so a rename such as `rows[].title` to `rows[].heading` used to be applied without review and then left every saved title empty. The scaffold now leaves these renames for review and suggests a transform on the array that maps each item, and `migrate doctor` fails on `renameMap` or `transforms` keys inside array items, including those in rules scaffolded by earlier versions. A transform on an object or union attribute now replaces the whole value instead of being ignored, and a removed union branch gets a transform suggestion for moving its saved value into a current branch. Projects created by earlier versions need the updated `src/migrations/helpers.ts` for object and union transforms. `migrate doctor --strict` accepts `transformSources` for those transforms and for item fields such as `rows[].title` listed under the array transform. — Thanks @imjlk!
- [e01359a6](https://github.com/imjlk/wp-typia/commit/e01359a6bc64631d576a7f9d07dae8edfe95b342) Remove `engines.bun` from published package manifests. The packages and the `wp-typia` CLI run on Node.js, so npm consumers are no longer asked for a Bun version. Only the private repository root still requires Bun for monorepo development. — Thanks @imjlk!
- [deb59891](https://github.com/imjlk/wp-typia/commit/deb5989130dd1f2848e6f739edea7c3fc8bbe361) Report unfinished migration value maps and missing reasons for lossy conversions during `ttsc check`. New wp-typia projects enable `wordpress/migration-conversions`. Existing projects can opt in and regenerate the conversion checks with `wp-typia migrate scaffold --all`. The WordPress presets keep their existing rules. — Thanks @imjlk!
- [641e3c90](https://github.com/imjlk/wp-typia/commit/641e3c907c6a3167ed00cbf5da4aa3b98e5e8161) Check the active migration conversion against the saved and current attributes, verify each mapped result and keep unsafe numeric text in review. Preserve nested decisions and regular expression contents, and generate compilable TypeScript for long enum maps. — Thanks @imjlk!
- [e01359a6](https://github.com/imjlk/wp-typia/commit/e01359a6bc64631d576a7f9d07dae8edfe95b342) Stop shipping a duplicate root `typia-migration-registry.php` in plugin ZIPs. Single-block and compound scaffolds and the create-block template already copy the registry into `build/`, so their `files` allowlist now keeps only that copy. Workspace archives, which do not copy it, keep the root file. The create-block template no longer packages every root `*.php` file, only the main plugin file. `wp-scripts plugin-zip` still adds `package.json` and `README.md`, because npm-packlist always includes them. — Thanks @imjlk!
- [f5442164](https://github.com/imjlk/wp-typia/commit/f54421649d36c704ba6c05c7a387ec5651749c8c) `wp-typia create` without `--yes` in a non-interactive shell, such as CI or a pipe, now fails with a message that asks for `--yes` or an interactive terminal, unless `--dry-run` or `--from-spec` supplies the defaults. It used to fail with the internal error `Interactive answers require a promptText callback.` Interactive terminals still prompt as before. — Thanks @imjlk!
- [e01359a6](https://github.com/imjlk/wp-typia/commit/e01359a6bc64631d576a7f9d07dae8edfe95b342) Fix `wp-typia doctor` false failures for plugins created with `@wordpress/create-block --template wp-typia`. Doctor now recognizes the template (new plugins carry `"wpTypiaTemplate": "create-block-template"`; older ones are detected from their `wp-typia migrate init` script and `src/index.ts` entry) and checks its own source layout and build contract, while CLI scaffolds keep the strict standalone checks. New template plugins also get the same `AGENTS.md` and `CLAUDE.md` guidance as `wp-typia create`, plus `preview`, `plugin-zip` and `preview:share` scripts that build first. — Thanks @imjlk!
- Updated dependencies: api-client (npm)@0.5.6, block-runtime (npm)@0.11.7, block-types (npm)@0.5.8, rest (npm)@0.4.6

## 0.34.1 — 2026-12-16

### Patch changes

- [5cdf6305](https://github.com/imjlk/wp-typia/commit/5cdf63054669c5b5ada34f98d2607cc8509f6d2f) Apply the same dependency overrides to new plugins created with `@wordpress/create-block --template wp-typia` and `wp-typia create`. Use patched CSS selector parsing and file matching in the WordPress SVG and plugin ZIP tools. Existing projects keep their manifests and lockfiles. — Thanks @imjlk!

## 0.34.0 — 2026-12-15

### Minor changes

- [c4c4f30d](https://github.com/imjlk/wp-typia/commit/c4c4f30d3fa58e6e69e39547f73981dd0d8097f1) Read per-block questions about saved values with `wp-typia migrate diff --from-migration-version v1 --format json`. The read-only JSON report separates automatic changes, manual decisions, suggested renames and values at risk. Text diffs show the same questions. — Thanks @imjlk!
- [7ac1f7d4](https://github.com/imjlk/wp-typia/commit/7ac1f7d4bed7d5f151dfee5f64cecf924dbc2dc2) Read `migrate plan`, `migrate doctor` and `migrate upgrade-rules` results with `--format json`. Plans include per-block risks and next steps. Doctor keeps warnings separate from failed checks, and upgrade previews separate unified patches from manual review notes. Use `--format text` for terminal output or a patch stream in agent sessions. — Thanks @imjlk!
- [0f5c03b1](https://github.com/imjlk/wp-typia/commit/0f5c03b1a270290594085503ee8834b41dadc239) Check `useSelect`, `useSuspenseSelect` and React dependencies without flagging module imports. Restore keyboard, interaction and ARIA checks for JSX and add 22 WordPress JSDoc checks to `configs.wpScriptsRecommended`. New diagnostics can fail `check:code`. Preview `wp-typia init` to update managed project dependencies, missing parameter documentation and the original Interactivity effect dependencies. Edited helpers and released snapshots stay intact. See the [lint upgrade guide](https://imjlk.github.io/wp-typia/guides/wordpress-lint/#upgrade-an-existing-wp-typia-project). — Thanks @imjlk!
- [7ab5a177](https://github.com/imjlk/wp-typia/commit/7ab5a177dc8215d1a9eb17f353b6fbbd19a2a44a) Connect an MCP client to `wp-typia mcp serve --root <trusted-folder>` over stdio. Propose a spec, generate a block, review and update types, run code checks, package a preview and check saved content across versions. Use `@wp-typia/project-tools/block-spec` to validate input without loading template assets. — Thanks @imjlk!
- [4ba89e26](https://github.com/imjlk/wp-typia/commit/4ba89e26d1adb787f21081f1b56556f109b21d22) Use `migrate doctor --all --strict`, `verify --strict` or `release --strict` to stop on missing fixture assertions and unreviewed removals. Record an intentional removal and its reason in the affected fixture's `approvedDrops`. A deleted automatic rename now triggers a value-loss warning even in the default mode. — Thanks @imjlk!
- [32779289](https://github.com/imjlk/wp-typia/commit/327792896200bd27f5ee6ddb01f0a50739b32103) Run `wp-typia doctor --probe-lint` in a trusted plugin root to check whether the installed ttsc detects a wrong domain, missing selector dependency and inaccessible click handler. Doctor and init also flag inherited tsconfig settings that can stop ttsx 0.40.1 without a message. — Thanks @imjlk!
- [95c75e8b](https://github.com/imjlk/wp-typia/commit/95c75e8b8bb9263c7fd66d1a07895ab352a93b0d) Run `npm run preview:share` in a new scaffold or `wp-typia playground` after packaging to create a portable WordPress Playground bundle. Open a new post with your block, create links for hosted files or explicitly embed a small plugin ZIP in a link. No files are uploaded by the command. — Thanks @imjlk!
- [ab45cb46](https://github.com/imjlk/wp-typia/commit/ab45cb4620e977a8218422eb44b1fd01d706518f) Run `preview` in a new built-in plugin or official workspace to build it and start WordPress Playground locally. Run `plugin-zip` to stage the runtime files and prepare an installable archive without migration snapshots. — Thanks @imjlk!
- [1a37ec18](https://github.com/imjlk/wp-typia/commit/1a37ec18c37697ef980d2c9c035d9099e16c33b0) Show a plain-language explanation and a suggested next step in JSON failures with `error.userMessage` and `error.nextAction`. When a migration release stops for review, the error report includes the failed checks for older content. — Thanks @imjlk!
- [73b2739b](https://github.com/imjlk/wp-typia/commit/73b2739b9ad4115ff5b4dcb673d58f4e0caf3742) Create a basic block from a local JSON description with `wp-typia create --from-spec promo-banner.block.spec.json`. Generate TypeScript attributes, sidebar controls, saved HTML, metadata and validation from the same fields. Use `--dry-run` to preview files or `--with-migration-ui` to capture the specified fields in v1. — Thanks @imjlk!
- [13f00a39](https://github.com/imjlk/wp-typia/commit/13f00a39c851e17a439b9b07e9826b386618f01f) Generate project-specific `AGENTS.md` and a Claude Code import for built-in blocks and official workspaces. The wp-typia skill now covers the saved-content workflow, preserves edited instructions and supports WordPress Studio site and global skills. — Thanks @imjlk!
- [d5383514](https://github.com/imjlk/wp-typia/commit/d53835146be8523df73f067f25508c52a875eca9) Run `wp-typia migrate verify --all --deprecations` to exercise generated eligibility and migration callbacks in Node. The optional check covers uniquely identifiable saved attributes, migrated values, block locks and the legacy registration. Use WordPress for saved HTML validation. — Thanks @imjlk!
- [1218bfc7](https://github.com/imjlk/wp-typia/commit/1218bfc7affcf9fe7aa32b45c53068ba1adbe92a) Use `wp-typia migrate preview-reuse --from-migration-version v1 --apply` after reviewing the preview to copy compatible renames and simple conversions into an existing current rule. The default preview stays read-only. Keep manual decisions, review remaining warnings and verify the fixture values independently. — Thanks @imjlk!

### Patch changes

- [9b0a19b1](https://github.com/imjlk/wp-typia/commit/9b0a19b1dc08785ba5f06cb867b7236f7a0d0700) Keep child output from corrupting JSON reports for `migrate release` and `migrate verify`. Report the versions verified on success and preserve review failures and warnings for clients reading stderr. — Thanks @imjlk!
- [0b233937](https://github.com/imjlk/wp-typia/commit/0b23393726f46528889e393fa1d33f05823d3763) Skip unsafe renames into narrower enums and stricter constraints. Reserve automatically mapped paths and report matches based only on type as informational hints. The generated rule still requires review for plausible renames such as `buttonText` to `buttonLabel`. — Thanks @imjlk!
- [926694b5](https://github.com/imjlk/wp-typia/commit/926694b532ecc3a1f43065d97aa71e9134b47261) Keep `wp-typia add block --format json` machine-readable in workspaces with migrations. Snapshot checks still run, and a failing sync returns its diagnostic inside the JSON error without leaving the new block behind. — Thanks @imjlk!
- [42429481](https://github.com/imjlk/wp-typia/commit/424294816803e0a09a314f7ac10e0632ebedd360) Follow the generated README and agent instructions to check for unapproved value loss and missing expectations, run the generated deprecation callbacks, and verify an old draft in WordPress. Existing migration scripts keep their defaults. — Thanks @imjlk!
- [f4b87406](https://github.com/imjlk/wp-typia/commit/f4b87406e392c799ab9e69581d25ee08d94fb7f8) Show `migrate doctor` warnings in the `migrate release` summary. When a field is dropped, the summary now names the affected version and field even if another change still needs review. A warning alone does not block a release. — Thanks @imjlk!
- [e96cc9c6](https://github.com/imjlk/wp-typia/commit/e96cc9c6bbe47a7f2b35de5bd05c8ac67ca83efc) Warn about unmapped values in `migrate doctor`. Add independent value checks for reviewed, unambiguous scalar renames when generating fixtures. Preview additive patches for existing cases with `migrate upgrade-rules --all` without running user rules or overwriting custom assertions. — Thanks @imjlk!
- [71874617](https://github.com/imjlk/wp-typia/commit/718746175eaadabdf810937253d57078f118cbcd) Show how to update the editor and save components when TypeScript rejects an attribute change during sync. New scaffolds run the sync launcher with its own small ttsx project so the full project check can report failures through it. — Thanks @imjlk!
- [0f5c03b1](https://github.com/imjlk/wp-typia/commit/0f5c03b1a270290594085503ee8834b41dadc239) New Interactivity blocks read saved text from the paragraph so the editor can reopen a post without duplicating the counter. Existing projects can [correct their content selector](https://imjlk.github.io/wp-typia/guides/interactivity/#reopen-a-saved-counter-without-a-validation-error) and rebuild before reopening a saved post. — Thanks @imjlk!
- [32b55570](https://github.com/imjlk/wp-typia/commit/32b55570bb4c2d287b88881b852c536462318ee8) Run `wp-typia doctor` without installing Bun in npm, pnpm and Yarn projects. Bun stays required when the package selects it, declares a Bun engine or has no identifiable package manager. — Thanks @imjlk!
- [171d0ec2](https://github.com/imjlk/wp-typia/commit/171d0ec2c8d4acce5f14f55db4db168363f23c48) Detect when the initial v1 snapshot differs from the current block, including its saved markup. Migration doctor explains how to preserve saved content or refresh a never-published starter snapshot without suggesting a migration from v1 to itself. — Thanks @imjlk!
- [5ad41fd0](https://github.com/imjlk/wp-typia/commit/5ad41fd0388cde2502b5f938b0913fb474d908a4) Include the repository’s full license text in the npm package so you can read it offline after installation. The declared GPL-2.0-or-later license stays the same. — Thanks Junglei Kim!
- Updated dependencies: api-client (npm)@0.5.5, block-runtime (npm)@0.11.6, block-types (npm)@0.5.7, rest (npm)@0.4.5

## 0.33.0 — 2026-12-13

### Minor changes

- [acf393a6](https://github.com/imjlk/wp-typia/commit/acf393a6dfa2e233ded282c53f128f700d0b29a0) Use `wp-typia migrate preview-reuse --all` to compare earlier rename and transform decisions with each direct rule for the current block. Pass a newer target label to preview before release, or `--format json` for a structured report. The preview reads synced contracts and TypeScript declarations without running rules or writing files. — Thanks @imjlk!

### Patch changes

- [04c7a04a](https://github.com/imjlk/wp-typia/commit/04c7a04a4a0b23a7a572e64a9a50ac83aef77b10) Use the WordPress 29 contributor and project-level file overrides in block templates, workspaces and Create Block projects. Preview `wp-typia init` to upgrade untouched lint configs, restore missing re-exports and update unchanged generated method signatures in the migration UI, registry, fuzz runner and Interactivity store. See the [WordPress lint guide](https://imjlk.github.io/wp-typia/guides/wordpress-lint/) before retiring existing ESLint checks. — Thanks @imjlk!
- [4097078d](https://github.com/imjlk/wp-typia/commit/4097078de995111c3db86f8f0d695d0993de0b8c) Register starter children on compound block types in WordPress 7.2 and Gutenberg 23.8. Standalone plugins, workspace blocks and nested containers still seed empty blocks on older editors without replacing existing children. — Thanks @imjlk!
- [d3e6618a](https://github.com/imjlk/wp-typia/commit/d3e6618aac286f19e25cf3c81e29aed7eb6316b6) Report missing expected fields in existing migration fixtures. `migrate doctor` identifies the source input and target assertion to check together. `upgrade-rules` preserves custom expectations and skips patches already covered by a separately named case. — Thanks @imjlk!
- [4097078d](https://github.com/imjlk/wp-typia/commit/4097078de995111c3db86f8f0d695d0993de0b8c) Keep edited text and nested items when saving PHP-rendered persistence blocks. For existing plugins, follow the [upgrade steps](https://github.com/imjlk/wp-typia/blob/main/UPGRADE.md#preserve-the-text-and-children-of-php-rendered-blocks) before saving old posts. Recover previously omitted values from an earlier copy. — Thanks @imjlk!
- [ff3a4951](https://github.com/imjlk/wp-typia/commit/ff3a49516a6dc4b47d5e6e78807a6c681aa0f0ed) Add optional WordPress Scripts test profiles for Jest and Vitest. Re-export `wpScriptsJest` or `wpScriptsVitest` from a project-local `lint.wp-unit.mts` to lint matching test files with ttsc. `init` and `doctor` recognize the optional file without loading project code. See the [test setup guide](https://imjlk.github.io/wp-typia/guides/wordpress-lint/#add-test-checks-for-jest-or-vitest). — Thanks @imjlk!
- [a90b87c5](https://github.com/imjlk/wp-typia/commit/a90b87c58e9cdb162d4e9a69dcdcdc2a19f6a864) Reduce the installed size of project-tools by keeping built-in template bodies out of internal TypeScript declarations. Generated plugin files stay the same. — Thanks @imjlk!
- Updated dependencies: block-runtime (npm)@0.11.5

## 0.32.0 — 2026-12-13

### Minor changes

- [e37fdb1a](https://github.com/imjlk/wp-typia/commit/e37fdb1adfdc5054236651c8f32808955ded7bf4) Generate `isEligible` for blocks whose markup still validates when a saved number, string or boolean identifies a single older version. Review the transform and run `migrate scaffold --all`. Missing and ambiguous values cannot select an older version by type alone. — Thanks @imjlk!
- [331a624b](https://github.com/imjlk/wp-typia/commit/331a624b8e601755599cab97495af115c0a11831) Stop `migrate release` before creating a duplicate migration version when all saved block definitions are unchanged. The command exits with an error. Keep the current label for plugin-only releases or use `migrate snapshot` to capture an intentional duplicate. Changed releases now point to prior rules for review. See UPGRADE.md. — Thanks @imjlk!

### Patch changes

- [2f202c8b](https://github.com/imjlk/wp-typia/commit/2f202c8bf97fce53dd80977969bc9a54cfd7013b) Initialize persistence and compound counters once per block. A repeated startup request could leave the first click without a usable token. Wait for the initial count before enabling writes so a slow read cannot overwrite a newer click. — Thanks @imjlk!
- [9f8765a5](https://github.com/imjlk/wp-typia/commit/9f8765a5bb5774423919764b96022a0a5b47387f) Generate migration fixtures with the saved field type and check the expected value of simple conversions. Preview missing assertions for existing rules with `migrate upgrade-rules --all`. Review the expected output when writing a custom transform. — Thanks @imjlk!
- [c0e2ecc9](https://github.com/imjlk/wp-typia/commit/c0e2ecc93e9bc1543cf829c861ebc7b335f8ade8) Use the registry passed by npm scripts when resolving workspace and external templates. An explicit `NPM_CONFIG_REGISTRY` still takes priority over `npm_config_registry`. — Thanks @imjlk!
- [298cce17](https://github.com/imjlk/wp-typia/commit/298cce17a2fbfdaa7e5fb8d6e86443fff8d50d91) Exclude historical block metadata from new compound and workspace plugin builds. Keep the snapshots in source control and the current block registrations and migration registry in the plugin. Workspace collections now support single-word namespaces and titles with apostrophes. The plugin-qa smoke script now passes the generated ttsc checks. Workspace release ZIPs include the PHP entrypoints and schemas needed to activate the plugin. — Thanks @imjlk!
- [50bc4e9f](https://github.com/imjlk/wp-typia/commit/50bc4e9f5a08055061d325d25b1e93b9f7dc10c1) Check existing snapshots when retrying `migrate init`. An interrupted build now stops at missing or unreadable history so you can restore the original files before rebuilding. — Thanks @imjlk!
- [0f08421d](https://github.com/imjlk/wp-typia/commit/0f08421d22eb2e8d83dd18cbe916d2b0313d3894) Align the compiler, lint hook and Webpack plugin on ttsc 0.40.1 while keeping typia 15.6.0. Preview the upgrade with `wp-typia init` before running `init --apply`. The CLI recognizes unmodified 0.40.0 install hooks and preserves custom scripts. — Thanks @imjlk!
- [32981397](https://github.com/imjlk/wp-typia/commit/3298139763962ef5e763aee3b782ec91e80d917b) Allow signed-in visitors to use authenticated persistence blocks on the front end. New scaffolds use WordPress REST settings for same-origin bootstrap requests and keep session data out of the block attributes. — Thanks @imjlk!

## 0.31.1 — 2026-12-12

### Patch changes

- [12e3783d](https://github.com/imjlk/wp-typia/commit/12e3783d664087b7a9aeb594fb349a0ee29f40bf) Keep wide and full alignment when migrating a new basic block. The editor and migration snapshots now read the same `supports.align` from `block.json`. Earlier scaffolds could retain the CSS class but lose the editor's width setting. Check the migration FAQ before updating an existing project. — Thanks @imjlk!
- [f50514f1](https://github.com/imjlk/wp-typia/commit/f50514f1d614b615001270b297ba139051484393) Use ttsc and @ttsc/unplugin 0.40 with typia 15.6.0 for new and retrofitted projects. Pin typia so a future minor release cannot silently raise the compiler requirement. This fixes npm ERESOLVE on fresh installations. See UPGRADE.md before updating an existing project. — Thanks @imjlk!
- [4fa242a4](https://github.com/imjlk/wp-typia/commit/4fa242a4555feb7cbb22de551c43f28645bd0959) Report differences between the editor's block supports and saved migration snapshots in `migrate doctor`. This includes widths declared only in older basic scaffolds. The check points to the files to review and leaves historical settings untouched. — Thanks @imjlk!
- [be6436bd](https://github.com/imjlk/wp-typia/commit/be6436bd18ac83bafdece4f8b2d673b0173bdf6d) Preserve migration history on repeated initialization and workspace block additions. Replacing an existing older snapshot requires `--force`. Validate saved files before advancing, record empty workspace versions and supply missing rule helpers when scaffolding. — Thanks @imjlk!
- Updated dependencies: api-client (npm)@0.5.4, block-runtime (npm)@0.11.4, block-types (npm)@0.5.6, rest (npm)@0.4.4

## 0.31.0 — 2026-12-12

### Minor changes

- [e8ec5f0e](https://github.com/imjlk/wp-typia/commit/e8ec5f0ed0afa8edf453963e64f4e352cffac0c3) Preview changes for migration projects created with 0.29.4 using `wp-typia migrate upgrade-rules --all`. The command prints a patch for recognized manifest imports and missing fixture assertions. It leaves project files, custom rules and saved inputs untouched.
  
  `migrate doctor` now flags generated JSON imports that fail in Node, points to the preview for legacy rules and notes missing value assertions. It reports missing manifests without running the project's `sync-types` script. — Thanks @imjlk!
- [b9935e11](https://github.com/imjlk/wp-typia/commit/b9935e111f1ea8cbec862bbbcf2b7fe9e527e61f) Support projects and templates from `@wordpress/create-block` 5.3 and later.
  
  `wp-typia init` recognizes the create-block layout, `src/<slug>/block.json`, in JavaScript projects and in projects made with `--typescript`. Apply adds a `types.ts` file with the current `block.json` attributes to each block without one, adds `@types/node`, and adds a `tsconfig.json` file that allows JavaScript when the project has none. Init keeps a project's `@wordpress/blocks` when it is `latest` or newer than the pinned version, and the sync scripts reference the Node types themselves.
  
  External create-block templates render `{{jsExt}}`, `{{jsxExt}}`, `{{#typescript}}`, `{{textdomain}}` and the case variants of the slug and namespace, in file names too. A template that sets `typescript` renders TypeScript. Empty rendered template files are skipped, and a template without `block.json` gets one built from its values, as create-block builds it.
  
  `--template` accepts the root of a create-block project with one block. A block folder whose `index.js` sits next to `block.json` is no longer imported as a template config. — Thanks @imjlk!
- [d304f9e1](https://github.com/imjlk/wp-typia/commit/d304f9e1b4cca6fd54044362cdf308983bfe07ff) Release a new migration version in one command, warn before a migration loses values, check fixture results, and let rules migrate inner blocks.
  
  - `wp-typia migrate release --migration-version <label>` snapshots the new version, scaffolds an edge from every older version, regenerates the generated files, and runs `doctor` and `verify`. It keeps existing rules and fixtures, and stops with the list of rules to review while one still has unresolved items. Generated projects get a `migration:release` script.
  - `wp-typia migrate scaffold --all` scaffolds an edge from every older version that has a snapshot.
  - `migrate snapshot` warns when it overwrites a released version with different attributes, notes a refreshed version, and notes a new version whose attributes match the current one for every block. Snapshotting an older version no longer makes it the current version.
  - Renames are applied without review only when the names are similar or known synonyms; two unrelated attributes of the same type are now only suggested. `label`, `title` and `heading` are synonyms.
  - `migrate diff` lists the values a removal drops, and `migrate doctor` notes removed attributes that no `renameMap` entry reads.
  - Fixture cases can list `expected` values by attribute path, which the generated `verify` compares. Scaffolded fixtures expect the defaults of added attributes, and rename cases move a value that differs from the default.
  - A rule can export `migrateInnerBlocks()`; the generated deprecation then returns `[attributes, innerBlocks]`. Rules for blocks that save inner blocks show the function as a comment.
  - Snapshots of a save component drop type imports from `./types` and relink other relative imports, so compound block snapshots compile.
  - Generated projects no longer copy migration snapshot `block.json` files into the build. — Thanks @imjlk!

### Patch changes

- [64cfaa89](https://github.com/imjlk/wp-typia/commit/64cfaa89b4eab36f79fd49c97cc04b626b19190f) Make the generated migration code pass the project's own checks, and make generated deprecations match legacy blocks in the editor.
  
  - `migrate verify` and `migrate fuzz` failed in a scaffolded project once a second schema version existed, and so did `check:code`. The cause was the generated code itself:
    - It broke the project's lint rules: `deprecated_0`-style names and nested ternaries.
    - Rule files passed the widened JSON manifest import to `resolveMigrationAttribute()`, a type error.
    - `verify.ts` imported the legacy save components, which load the WordPress editor packages that do not run in Node.
    - The manifest wrappers imported JSON without `with { type: 'json' }`, which Node rejects.
  - Fixtures, fuzz inputs and `resolveMigrationAttribute()` no longer fill an optional attribute without a default with an empty value. An empty value fails constraints such as an optional `id` with a `uuid` format. The attribute is now left out, as a saved block leaves it out. An optional object the legacy block did not store stays out too, unless a child rename or transform supplies a defined value.
  - A rule whose `unresolved` list fits on one line is now written on one line, as the project formatter expects.
  - Generated deprecations now declare the legacy `supports` and `apiVersion`. WordPress does not carry either from the current block type into a deprecation, so supports-generated markup could fail validation against a legacy version.
  - Generated deprecations now declare `isEligible` when a legacy version stores attributes the current version does not. A block whose markup is still valid, such as a dynamic block, then migrates as well. A saved block is eligible for at most one version, the newest that defines every attribute it stores, because WordPress checks every deprecation against the same saved attributes. Attributes that block supports add, such as `align`, do not count.
  
  `migrate scaffold` preserves existing rules and fixtures. Use `wp-typia migrate upgrade-rules --all` to preview the manifest import and fixture changes before refreshing generated registrations. — Thanks @imjlk!
- [c226299b](https://github.com/imjlk/wp-typia/commit/c226299b22557fa8b942fc6edb1aa2d7abc37bc4) Reject `--template query-loop --with-migration-ui` before writing any files. Query Loop variations have no block schema to migrate. Interactive creation skips the prompt, and `templates list` and `templates inspect` show which templates accept the option. — Thanks @imjlk!
- [72eaac08](https://github.com/imjlk/wp-typia/commit/72eaac08c985380dcfc56f2842c7c8c28e080d22) Fix `wp-typia init` for `@wordpress/create-block` projects so that the first sync keeps the existing block attributes.
  
  - `tags.Default` from `@wp-typia/block-runtime/typia-tags` accepts an array of strings, numbers or booleans, as typia's own `tags.Default` does.
  - The generated `types.ts` imports the wp-typia tags and now declares `source` and `selector`, integers, and array defaults. Sync used to fail on integer and array attributes, and dropped `source` and `selector`.
  - When an attribute cannot be declared in `types.ts`, such as `source: "attribute"` or an object default, init reports the project as unsupported and writes nothing.
  - An unedited create-block `tsconfig.json` gets `allowJs`, and the adoption `tsconfig.json` includes `scripts/` and root JavaScript files. A second `init` now reports the project as initialized.
  - A block in `src/blocks/` (slug `blocks`) is detected.
  - A TypeScript create-block template gets `@wordpress/blocks@^17.3.0`, whose types accept the `registerBlockType` call it writes. — Thanks @imjlk!
- [94f7d511](https://github.com/imjlk/wp-typia/commit/94f7d511494d6896b73fb9212daf93139031c728) Keep block-support attributes through generated migrations, and make `migrate doctor` see what generated rules leave unresolved.
  
  - A migrated block lost the attributes that block supports add, such as `lock`, `metadata` or `style`: WordPress replaces a migrated block's attributes with what the deprecation's `migrate` returns, and the rules return only the block's own attributes. The generated `migrate` now keeps those attributes as the block stored them.
  - `migrate doctor` read a rule's `unresolved` list and rename counts with patterns that only matched double quotes, while generated rules use single quotes, so it reported no unresolved items. It now reads both, and fails while a rule still lists unresolved items.
  - `migrate doctor` fails on a rule written before the manifest import was typed, which fails type checking, and says how to fix it.
  - `migrate doctor` prints a `NOTE` when a version changes the type or value of an attribute but keeps every attribute name: a block from that version whose markup is still valid does not migrate in the editor.
  - A type change with a suggested transform is one `unresolved` entry instead of two, and generated rules import the block types without a `.ts` extension.
  - The generated webpack config no longer emits the `typia.manifest.json` files of migration snapshots as build artifacts. — Thanks @imjlk!
- [67efcf13](https://github.com/imjlk/wp-typia/commit/67efcf13cb2503120ca08a7b77b68ce6af7e5983) Check adopted `@wordpress/create-block` projects against their own `src/<slug>/` inventory in `doctor`. After `init`, the CLI recommends sync and doctor and skips the unsupported migration bootstrap for this layout. — Thanks @imjlk!
- [428e050e](https://github.com/imjlk/wp-typia/commit/428e050e9f1846d509e45f22ad742b90f17c5d09) Give a project scaffolded from a create-block project or block folder its own text domain and block class. The seed's text domain in `__()` calls and render.php, and its `.wp-block-<namespace>-<name>` selectors, now use the new project's values, so `check:code` no longer fails on `wordpress/i18n-text-domain` and the block's styles apply. — Thanks @imjlk!
- [20a0233e](https://github.com/imjlk/wp-typia/commit/20a0233e637a15bd8446b61a5f21b6f0810c660b) Allow a local single-block `@wordpress/create-block` project to seed `wp-typia create --template` after npm installs dependencies. Links inside the project's root `node_modules` no longer prevent reusing the block. — Thanks @imjlk!
- [2c9e59c5](https://github.com/imjlk/wp-typia/commit/2c9e59c5a1475119fdd024eb187ff0f2294b043c) Use example values for known string formats in migration fixtures and omit optional nested fields without defaults. A required URI inside a union branch now gets a valid sample when a new release generates its fixtures. — Thanks @imjlk!
- [6a722d7b](https://github.com/imjlk/wp-typia/commit/6a722d7b18645e5da9a76c2bac79a2e8728c9439) Check the original JavaScript or TypeScript entries when running `wp-typia doctor` on a new plugin generated from a create-block source. Dynamic variants can use `src/render.php` in place of a save component. Older imported projects can opt in with `"wpTypiaTemplate": "create-block-subset"` in `package.json`. — Thanks @imjlk!
- [60c3a7da](https://github.com/imjlk/wp-typia/commit/60c3a7da2bfca1658708bcb748f2dd6b1dad69ef) Fix `wp-typia mcp call` for the three advertised migration tools. The CLI accepts `--tool` and the migration version flags and returns structured results directly from the migration runtime. Plan and diff stay read-only. Scaffold checks the requested transition before writing files. — Thanks @imjlk!
- Updated dependencies: block-runtime (npm)@0.11.3, block-types (npm)@0.5.5

## 0.30.3 — 2026-12-02

### Patch changes

- [145d3a04](https://github.com/imjlk/wp-typia/commit/145d3a0413b750c727479609b53697802300ef16) Resolve patched Markdown, file matching, UUID, development server and native build dependencies in projects generated from first-party WordPress templates. The optional E2E preset now uses Playwright 1.65 or later in the 1.x line. — Thanks @imjlk!

## 0.30.2 — 2026-12-01

### Patch changes

- [537acbd0](https://github.com/imjlk/wp-typia/commit/537acbd00959e3ca9e4cf757f66c9c54883e0598) Use patched WebSocket libraries in projects generated from first-party templates with `@wordpress/scripts@^35.0.0`, including projects that enable WordPress Playground. — Thanks @imjlk!
- [5c6c131d](https://github.com/imjlk/wp-typia/commit/5c6c131d6428c9b8a0cc85cda69e0fb3d590c34e) Generated typia.llm endpoints resolve short tool names using the registered WordPress ability name. When several namespaces provide the same name, the endpoint accepts the qualified name and returns HTTP 409 for the ambiguous short name.
  
  Core ability permission denials use the WordPress REST authentication status when the error has no explicit HTTP status. — Thanks @imjlk!
- [c83b9026](https://github.com/imjlk/wp-typia/commit/c83b9026881b35c992c20036fc58c76f3a4e687c) Use patched Git tooling in newly generated first-party WordPress projects when Playground storage requests isomorphic-git 1.37.6. — Thanks @imjlk!

## 0.30.1 — 2026-11-29

### Patch changes

- [965d6db6](https://github.com/imjlk/wp-typia/commit/965d6db6561b6819b7b4109b74eb2095b2abfb13) Update the example and scaffold build tools to WordPress Scripts 35. New first-party projects select patched transitive development dependencies for their package manager and continue to support Node 24.0. — Thanks @imjlk!
- Updated dependencies: block-runtime (npm)@0.11.2

## 0.30.0 — 2026-11-28

### Minor changes

- [70d31585](https://github.com/imjlk/wp-typia/commit/70d31585041374c394fac3d90bebc81fcc60a5fe) Declare configurable required capabilities for generated workflow abilities on
  WordPress 7.2. Enforce the capabilities through the permission callback on
  WordPress 7.0 and 7.1. Preserve input-specific permission callbacks and report
  malformed capability lists in `wp-typia doctor`. — Thanks @imjlk!

### Patch changes

- [44fec67b](https://github.com/imjlk/wp-typia/commit/44fec67b8d12aca010088bd88e8a21457211f2a5) Refresh the build tooling and runtime dependencies across the monorepo. Use the
  WordPress 7.2 release's wp-scripts line for generated projects and update the
  local WordPress development environment. — Thanks @imjlk!
- [44fec67b](https://github.com/imjlk/wp-typia/commit/44fec67b8d12aca010088bd88e8a21457211f2a5) Default new scaffolds to WordPress 7.2 and update generated Interactivity API
  directives to the standard `data-wp-run` syntax. Earlier WordPress targets
  remain selectable through `--wp-version`. — Thanks @imjlk!
- [44fec67b](https://github.com/imjlk/wp-typia/commit/44fec67b8d12aca010088bd88e8a21457211f2a5) Adopt Typia 15.5 and the ttsc 0.38 toolchain in the workspace and generated
  projects. Retain Webpack compatibility for the supported Typia 14 toolchains
  and migrate the managed lint repair during retrofit. — Thanks @imjlk!
- Updated dependencies: api-client (npm)@0.5.3, block-runtime (npm)@0.11.1, block-types (npm)@0.5.4, rest (npm)@0.4.3

## 0.29.0 — 2026-11-12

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

- [c35fa37a](https://github.com/imjlk/wp-typia/commit/c35fa37aa288627b8e9aafa0e6f334d7ea330b1a) Let `wp-typia add ability` set the category slug with `--category` and opt the
  ability into public MCP metadata with `--public`. The default category and
  private MCP metadata stay unchanged. — Thanks @imjlk!
- [fcc4626f](https://github.com/imjlk/wp-typia/commit/fcc4626f8268a25b23a0774579ae95d782b11a74) Register one plugin-owned entity field when `wp-typia add admin-view` targets
  a core-data source. The generated PHP hooks `wp_entity_fields_api_init` and
  calls `wp_register_entity_fields()` only when that function exists. Default
  and REST admin views keep the existing Tools screen without server field
  registration. — Thanks @imjlk!
- [48f42b3f](https://github.com/imjlk/wp-typia/commit/48f42b3fa4a1cbac4bd1a5b03d12329987037b90) Accept one-level nested post-meta paths in binding-source --meta-path. — Thanks @imjlk!
- [5c0e389d](https://github.com/imjlk/wp-typia/commit/5c0e389d45ab8043338a4a325384fd9d1ab1e1e0) Tell `wp-typia init` preview mode that no files were written, and point the
  write path at `wp-typia init --apply`. — Thanks @imjlk!
- [8ae09c39](https://github.com/imjlk/wp-typia/commit/8ae09c39ca8de76b8a0d1d5588e92aacf46fc566) Add --secret-storage secrets-api for manual REST secret fields, with a function_exists fallback. — Thanks @imjlk!
- [a65d0c4c](https://github.com/imjlk/wp-typia/commit/a65d0c4c98f7fa456d595f88e8f2b039f0dd0c58) Show `data-wp-each`, `data-wp-init`, `data-wp-watch`, and `data-wp-run`
  in the built-in interactivity block template. The list example keeps notes
  in context and renders each one from a template through `context.item`.
  Init, watch, and run use the documented zero-argument callback shapes, and
  the run callback calls `useState` and `useEffect`. — Thanks @imjlk!
- [5fad5e8a](https://github.com/imjlk/wp-typia/commit/5fad5e8acbc0b221644da4e70fbc9047fcce14dd) Add WordPress 7.1 as a selectable scaffold target. The default remains 7.0. — Thanks @imjlk!
- Updated dependencies: api-client (npm)@0.5.2, block-runtime (npm)@0.11.0, block-types (npm)@0.5.3, rest (npm)@0.4.2

## 0.28.2 — 2026-09-16

### Patch changes

- [8f3ff3df](https://github.com/imjlk/wp-typia/commit/8f3ff3dfeeeb6fa9701e33d0b02efc414d6ad448) Fix six high-severity CodeQL security alerts and a pre-existing `@wp-typia/block-types` build failure.
  
  Four ReDoS regex patterns (import matching in `cli-add-workspace-rest-sync-script-shared.ts` and `cli-add-workspace-ai-sync-rest-anchors.ts`, timeout and unknown-template matchers in `cli-diagnostics.ts`, path validation in `cli-scaffold-output.ts`) are rewritten to eliminate nested quantifiers with overlapping match domains — the import patterns now match one line per iteration, the timeout alternation uses a bounded character class, and the path validator treats `/` as a pure delimiter. A shared `isSafeSchemaKey` guard protects the JSON Schema constraint assignments against `__proto__`, `constructor`, and `prototype` keys.
  
  The `registerScaffoldBlockType` cast in `@wp-typia/block-types` now uses the actual `registerBlockType` parameter type instead of `Partial<BlockType>`, which no longer satisfies the `@wordpress/blocks` 15.27 `SettingsBlockConfiguration` signature under `exactOptionalPropertyTypes: true`. — Thanks @imjlk!
- [9ab124f5](https://github.com/imjlk/wp-typia/commit/9ab124f5554affb0492bf76b1dab0396355a6c08) Fix 123 workspace test failures caused by two issues in the `wp-typia add` command chain.
  
  The block-config import patterns in `cli-add-workspace-rest-sync-script-shared.ts` and `cli-add-workspace-ai-sync-rest-anchors.ts` previously used `(?:[^\r\n]*\r?\n)+` for the import member lines, which greedily backtracked across multiple import statements — swallowing the `import * as workspaceConfig from './block-config';` namespace import between the block-runtime and block-config named imports, so generated `sync-rest-contracts.ts` scripts failed with `workspaceConfig is not defined`. The patterns now require each member line to start with indentation followed by a non-whitespace character (`(?:[ \t]+[^\s][^\r\n]*\r?\n)+`), which both prevents the cross-import backtracking and keeps the pattern ReDoS-safe.
  
  The `wp-typia` CLI build used `packages: 'external'`, keeping all npm dependencies external. Since Bun's lockfile stores them in `node_modules/.bun/node_modules/` rather than the root `node_modules/`, spawned Node.js subprocesses could not resolve `mustache` (used by project-tools templates at runtime). The build now bundles npm dependencies (`mustache`, `gunshi`, `zod`, `@gunshi/plugin-completion`) and externalizes only the `@wp-typia/*` workspace packages. The `BlockConfiguration` type now omits `name` alongside `attributes` and `example`, fixing TS1360 errors in type contract tests after the `@wordpress/blocks` 15.27 upgrade made the property required. — Thanks @imjlk!
- Updated dependencies: block-runtime (npm)@0.10.2, block-types (npm)@0.5.2

## 0.28.1 — 2026-08-14

### Patch changes

- [15cfc2d2](https://github.com/imjlk/wp-typia/commit/15cfc2d21d98cd398e86c9c019a7d9424d7dcd5b) Fixed: harden generated-project compatibility with `@ttsc/lint` 0.26.2.
  
  - Production-only installs now skip the development compiler repair when lint tooling is absent.
  - Compatibility repairs preserve permissions, clean abandoned temporary files, validate embedded TypeScript boundaries, and fail closed before partial writes. — Thanks @imjlk!

## 0.28.0 — 2026-08-11

### Minor changes

- [d4d8cd72](https://github.com/imjlk/wp-typia/commit/d4d8cd72bca2c8e1553ac479d343b85f481e4629) Added: integrate the WordPress ttsc lint contributor into generated and existing projects.
  
  - New scaffolds install `@wp-typia/ttsc-lint-plugin-wp` and bind its compiled WordPress Scripts recommended preset to the generated text domain.
  - `wp-typia init --apply` can upgrade official workspaces and supported retrofit layouts without overwriting project-owned lint configs.
  - Doctor reports the managed combined code gate and preserves project-owned checks during adoption. — Thanks @imjlk!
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
- [03a86a81](https://github.com/imjlk/wp-typia/commit/03a86a818f0e8e63eda3e558a5d493b118227130) Changed: replace generated PHP discovery globs and variable includes with
  deterministic local manifests containing validated literal `__DIR__` entrypoints
  for workspace blocks, bindings, patterns, abilities, admin views, AI features,
  post meta, and REST resources. Project sync now creates and checks these
  manifests, add workflows refresh them transactionally, and doctor rejects stale,
  unsafe, traversing, or symbolic entrypoint paths. — Thanks @imjlk!
- [98cd4ae0](https://github.com/imjlk/wp-typia/commit/98cd4ae056d2240d27d807ad25d5a6334d0aa8f3) Added: port the seven remaining WordPress internationalization rules to native
  TypeScript-Go contributors, including diagnostics, safe fixes, translator
  comment validation, and full parity for the WordPress-owned `i18n` preset.
  Generated block placeholders now use a Unicode ellipsis so new projects satisfy
  that preset without a follow-up lint fix. — Thanks @imjlk!

### Patch changes

- [383d8d13](https://github.com/imjlk/wp-typia/commit/383d8d13393927a53f319c0a29c39c364464aab9) Added: complete native contributor coverage for all 19 WordPress-owned rules
  enabled by the upstream recommended preset. The new rules protect Design
  System token usage, semantic render ordering, and expensive initializers before
  early returns, with pinned ESLint parity and typed rule options.
  Generated persistence templates now defer client-state initialization until
  after their early-return guards and pass the completed preset unchanged. — Thanks @imjlk!
- Updated dependencies: api-client (npm)@0.5.1, block-runtime (npm)@0.10.1, block-types (npm)@0.5.1, rest (npm)@0.4.1

## 0.27.0 — 2026-08-01

### Minor changes

- [6efff7a4](https://github.com/imjlk/wp-typia/commit/6efff7a4ade85fea0112e77b11ae519d8a08aaa6) Added: migration diff detects default-value changes and classifies attribute removal in a dedicated risk bucket.
  
  - `MigrationRiskSummary` now exposes a `removal` bucket separate from `additive`. Attribute drops (`drop` diff kind) are no longer folded into the additive risk category, so data-loss edges surface independently in risk summaries, generated registries, and the migration dashboard.
  - `createMigrationDiff` now emits a `default-change` diff outcome when a manifest attribute's default value appears, disappears, or changes between versions. Previously default-value transitions were silently ignored during diff planning.
  - The empty risk summary and risk summary formatter across `@wp-typia/block-runtime`, `@wp-typia/project-tools`, and generated-project templates (`helpers.ts`, `index.ts`, `report.ts`, `types.ts`) now include the `removal` bucket. — Thanks Junglei Kim!
- [a1ba5529](https://github.com/imjlk/wp-typia/commit/a1ba552980096e0aa6ae56ebc694a7e0d6a1403e) Added: generated PHP REST endpoint that exposes typia.llm function-calling tool schemas to WordPress AI consumers at runtime.
  
  - New `buildTypiaLlmToolEndpointPhpSource` template generates a PHP module that loads the pre-compiled `*.llm.application.json` artifact (no typia runtime dependency) and serves it via a read-only `/llm-tools` REST route.
  - A `/llm-tools/dispatch` route maps incoming AI tool-calls to registered WordPress abilities via `wp_get_ability` / `wp_execute_ability`, reusing the existing permission and execution pipeline instead of duplicating handler logic.
  - This closes the gap between typia.llm build-time artifact generation and WordPress runtime consumption (diagnosed as C1). — Thanks Junglei Kim!
- [358915bf](https://github.com/imjlk/wp-typia/commit/358915bf2ce3ad564cfc1b7f8570b3f0e2d92fe7) Added: typia.llm tool endpoint is now generated during AI feature scaffolding.
  
  - `scaffoldAiFeatureWorkspace` now writes the typia.llm tool endpoint PHP file (`inc/<slug>-llm-tools.php`) alongside the existing AI feature PHP, so the endpoint is available immediately after scaffolding.
  - Fixed the dispatch handler to use `$ability->execute()` (the correct WordPress Abilities API method) instead of the non-existent `wp_execute_ability()` function. — Thanks Junglei Kim!

### Patch changes

- [243e604a](https://github.com/imjlk/wp-typia/commit/243e604a87d96483870b495faf600938590048a4) Added: test coverage for array item property rename detection.
  
  - Array item property renames (e.g. `rows[].oldName` → `rows[].newName`) are now verified to be detected by the migration diff rename logic, building on the array item flattening added in PR #1164. — Thanks @imjlk!
- [82088a8d](https://github.com/imjlk/wp-typia/commit/82088a8d054b225f8b17927f4476756890476e73) Fixed: three migration diff and dashboard gaps surfaced by Codex review on PR #1156.
  
  - Composite attribute default changes (object, array, union) are now detected by `createMigrationDiff` and classified in the additive risk bucket. Previously the composite branches returned before the default-change check, hiding default transitions on nested attributes.
  - Nested property removals inside retained objects are now tracked as `drop` outcomes in the removal risk bucket. Previously `compareObjectAttribute` only iterated new properties, so removed nested fields were silently discarded.
  - The generated migration dashboard (`migration-dashboard.tsx`) now includes the `removal` bucket in `riskTotals`, `formatRiskSummaryLine`, and `collectStats`, so attribute drops surface in both per-result and aggregate views. — Thanks Junglei Kim!
- [4b922182](https://github.com/imjlk/wp-typia/commit/4b9221829184e19bb7d89679c71fde48fcde97d9) Fixed: generated AI feature PHP now gates route registration behind runtime capability checks for progressive enhancement.
  
  - The AI feature REST route registration (`rest_api_init` handler) now calls the existing `is_ai_feature_supported()` check before registering routes. On unsupported WordPress versions, the endpoint does not appear at all instead of registering and returning 501 on every request.
  - The typia.llm tool endpoint registration now checks `function_exists('wp_register_ability')` before registering routes, so the endpoint is invisible on sites without the Abilities API (WP < 7.0).
  - Admin notices and graceful 501 fallbacks remain for backward compatibility. — Thanks Junglei Kim!
- [a97d67bb](https://github.com/imjlk/wp-typia/commit/a97d67bba164311b7bc621629d9f42588ef041cd) Fixed: typia.llm tool dispatch now resolves ability IDs when tool name and ability ID differ.
  
  - The dispatch handler tries `wp_get_ability($tool_name)` directly first, then falls back to searching all abilities via `wp_get_abilities()` for one whose ID ends with `/$tool_name`, matching the `category/operationId` format used by the WordPress Abilities API. — Thanks Junglei Kim!
- [5fc8aa77](https://github.com/imjlk/wp-typia/commit/5fc8aa776787d84a26020e14d5030c2084659947) Fixed: typia.llm tool endpoint PHP template improvements.
  
  - REST routes now include the feature slug (`/llm-tools/<slug>`) to prevent collisions when a workspace has multiple AI features.
  - WP_Error status codes from ability execution are preserved instead of always returning 500.
  - Empty typia.llm artifacts (no functions) return 404 with a clear message.
  - Text domain is escaped via `quotePhpString` in generated PHP string literals. — Thanks Junglei Kim!
- [316d0cc0](https://github.com/imjlk/wp-typia/commit/316d0cc0dfe860c207bc8ee1b071a3e67ede6b83) Fixed: AI feature route registration gate no longer runs the full capability probe at registration time.
  
  - The registration-time gate now checks only `function_exists('wp_ai_client_prompt')` instead of the full `is_ai_feature_supported()` probe. The probe applies request-specific model preferences via filters that are not available at registration time, causing false negatives when a filter returns request-dependent values.
  - The per-request handler still runs the full probe and returns 501 when unsupported, preserving the graceful degradation behavior. — Thanks Junglei Kim!
- [aab79481](https://github.com/imjlk/wp-typia/commit/aab7948162b89ec987cb5b93a6eb2698515fdd02) Fixed: two migration diff edge cases that produced incorrect removal detection.
  
  - Nested object-to-primitive type changes (e.g. `settings.mode: { value: string }` → `settings.mode: string`) no longer produce false `drop` outcomes for the old child leaf paths. The diff loop now checks whether the immediate parent path is retained as a non-object before classifying a leaf as a drop.
  - Array item property removals (e.g. `Array<{ label; legacy }>` → `Array<{ label }>`) are now detected as `drop` outcomes. `flattenManifestAttribute` now descends into array item object properties, and `getAttributeByCurrentPath` resolves `[]` array item paths. — Thanks Junglei Kim!
- [8bb079f4](https://github.com/imjlk/wp-typia/commit/8bb079f4c2a4f74ba307533786f490d4b3df8616) Added: documentation and E2E tests for recursive types, utility types, and MCP tools.
  
  - New guide: `recursive-and-utility-types.md` covering bounded recursive type unrolling and all six utility types (Partial, Required, Readonly, Pick, Omit, Record).
  - New reference: `mcp-tools.md` documenting built-in MCP tools (list, call, sync), external schema sources, and sync-typia-llm integration.
  - New E2E tests verifying MCP tool discovery, error handling, and migration-plan dispatch. — Thanks Junglei Kim!
- Updated dependencies: block-runtime (npm)@0.10.0

## 0.26.0 — 2026-08-01

### Minor changes

- [6efff7a4](https://github.com/imjlk/wp-typia/commit/6efff7a4ade85fea0112e77b11ae519d8a08aaa6) Added: migration diff detects default-value changes and classifies attribute removal in a dedicated risk bucket.
  
  - `MigrationRiskSummary` now exposes a `removal` bucket separate from `additive`. Attribute drops (`drop` diff kind) are no longer folded into the additive risk category, so data-loss edges surface independently in risk summaries, generated registries, and the migration dashboard.
  - `createMigrationDiff` now emits a `default-change` diff outcome when a manifest attribute's default value appears, disappears, or changes between versions. Previously default-value transitions were silently ignored during diff planning.
  - The empty risk summary and risk summary formatter across `@wp-typia/block-runtime`, `@wp-typia/project-tools`, and generated-project templates (`helpers.ts`, `index.ts`, `report.ts`, `types.ts`) now include the `removal` bucket. — Thanks @imjlk!
- [a1ba5529](https://github.com/imjlk/wp-typia/commit/a1ba552980096e0aa6ae56ebc694a7e0d6a1403e) Added: generated PHP REST endpoint that exposes typia.llm function-calling tool schemas to WordPress AI consumers at runtime.
  
  - New `buildTypiaLlmToolEndpointPhpSource` template generates a PHP module that loads the pre-compiled `*.llm.application.json` artifact (no typia runtime dependency) and serves it via a read-only `/llm-tools` REST route.
  - A `/llm-tools/dispatch` route maps incoming AI tool-calls to registered WordPress abilities via `wp_get_ability` / `wp_execute_ability`, reusing the existing permission and execution pipeline instead of duplicating handler logic.
  - This closes the gap between typia.llm build-time artifact generation and WordPress runtime consumption (diagnosed as C1). — Thanks @imjlk!
- [358915bf](https://github.com/imjlk/wp-typia/commit/358915bf2ce3ad564cfc1b7f8570b3f0e2d92fe7) Added: typia.llm tool endpoint is now generated during AI feature scaffolding.
  
  - `scaffoldAiFeatureWorkspace` now writes the typia.llm tool endpoint PHP file (`inc/<slug>-llm-tools.php`) alongside the existing AI feature PHP, so the endpoint is available immediately after scaffolding.
  - Fixed the dispatch handler to use `$ability->execute()` (the correct WordPress Abilities API method) instead of the non-existent `wp_execute_ability()` function. — Thanks @imjlk!

### Patch changes

- [243e604a](https://github.com/imjlk/wp-typia/commit/243e604a87d96483870b495faf600938590048a4) Added: test coverage for array item property rename detection.
  
  - Array item property renames (e.g. `rows[].oldName` → `rows[].newName`) are now verified to be detected by the migration diff rename logic, building on the array item flattening added in PR #1164. — Thanks @imjlk!
- [82088a8d](https://github.com/imjlk/wp-typia/commit/82088a8d054b225f8b17927f4476756890476e73) Fixed: three migration diff and dashboard gaps surfaced by Codex review on PR #1156.
  
  - Composite attribute default changes (object, array, union) are now detected by `createMigrationDiff` and classified in the additive risk bucket. Previously the composite branches returned before the default-change check, hiding default transitions on nested attributes.
  - Nested property removals inside retained objects are now tracked as `drop` outcomes in the removal risk bucket. Previously `compareObjectAttribute` only iterated new properties, so removed nested fields were silently discarded.
  - The generated migration dashboard (`migration-dashboard.tsx`) now includes the `removal` bucket in `riskTotals`, `formatRiskSummaryLine`, and `collectStats`, so attribute drops surface in both per-result and aggregate views. — Thanks @imjlk!
- [4b922182](https://github.com/imjlk/wp-typia/commit/4b9221829184e19bb7d89679c71fde48fcde97d9) Fixed: generated AI feature PHP now gates route registration behind runtime capability checks for progressive enhancement.
  
  - The AI feature REST route registration (`rest_api_init` handler) now calls the existing `is_ai_feature_supported()` check before registering routes. On unsupported WordPress versions, the endpoint does not appear at all instead of registering and returning 501 on every request.
  - The typia.llm tool endpoint registration now checks `function_exists('wp_register_ability')` before registering routes, so the endpoint is invisible on sites without the Abilities API (WP < 7.0).
  - Admin notices and graceful 501 fallbacks remain for backward compatibility. — Thanks @imjlk!
- [a97d67bb](https://github.com/imjlk/wp-typia/commit/a97d67bba164311b7bc621629d9f42588ef041cd) Fixed: typia.llm tool dispatch now resolves ability IDs when tool name and ability ID differ.
  
  - The dispatch handler tries `wp_get_ability($tool_name)` directly first, then falls back to searching all abilities via `wp_get_abilities()` for one whose ID ends with `/$tool_name`, matching the `category/operationId` format used by the WordPress Abilities API. — Thanks @imjlk!
- [5fc8aa77](https://github.com/imjlk/wp-typia/commit/5fc8aa776787d84a26020e14d5030c2084659947) Fixed: typia.llm tool endpoint PHP template improvements.
  
  - REST routes now include the feature slug (`/llm-tools/<slug>`) to prevent collisions when a workspace has multiple AI features.
  - WP_Error status codes from ability execution are preserved instead of always returning 500.
  - Empty typia.llm artifacts (no functions) return 404 with a clear message.
  - Text domain is escaped via `quotePhpString` in generated PHP string literals. — Thanks @imjlk!
- [316d0cc0](https://github.com/imjlk/wp-typia/commit/316d0cc0dfe860c207bc8ee1b071a3e67ede6b83) Fixed: AI feature route registration gate no longer runs the full capability probe at registration time.
  
  - The registration-time gate now checks only `function_exists('wp_ai_client_prompt')` instead of the full `is_ai_feature_supported()` probe. The probe applies request-specific model preferences via filters that are not available at registration time, causing false negatives when a filter returns request-dependent values.
  - The per-request handler still runs the full probe and returns 501 when unsupported, preserving the graceful degradation behavior. — Thanks @imjlk!
- [aab79481](https://github.com/imjlk/wp-typia/commit/aab7948162b89ec987cb5b93a6eb2698515fdd02) Fixed: two migration diff edge cases that produced incorrect removal detection.
  
  - Nested object-to-primitive type changes (e.g. `settings.mode: { value: string }` → `settings.mode: string`) no longer produce false `drop` outcomes for the old child leaf paths. The diff loop now checks whether the immediate parent path is retained as a non-object before classifying a leaf as a drop.
  - Array item property removals (e.g. `Array<{ label; legacy }>` → `Array<{ label }>`) are now detected as `drop` outcomes. `flattenManifestAttribute` now descends into array item object properties, and `getAttributeByCurrentPath` resolves `[]` array item paths. — Thanks @imjlk!
- [8bb079f4](https://github.com/imjlk/wp-typia/commit/8bb079f4c2a4f74ba307533786f490d4b3df8616) Added: documentation and E2E tests for recursive types, utility types, and MCP tools.
  
  - New guide: `recursive-and-utility-types.md` covering bounded recursive type unrolling and all six utility types (Partial, Required, Readonly, Pick, Omit, Record).
  - New reference: `mcp-tools.md` documenting built-in MCP tools (list, call, sync), external schema sources, and sync-typia-llm integration.
  - New E2E tests verifying MCP tool discovery, error handling, and migration-plan dispatch. — Thanks @imjlk!
- Updated dependencies: block-runtime (npm)@0.9.0

## 0.25.0 — 2026-07-28

### Minor changes

- [fcbb14b0](https://github.com/imjlk/wp-typia/commit/fcbb14b01c68faf1c9e1b7144f356ff93fbb1897) Move the supported development and generated-project toolchain to Node.js 24,
  TypeScript 7, typia 13, and ttsc. Generated projects now declare Node.js 24
  or newer. — Thanks @imjlk!

### Patch changes

- [53a6d0a0](https://github.com/imjlk/wp-typia/commit/53a6d0a0fcd66fa6b53527b3d97bf00643026313) Keep generated admin-view workspaces on the released
  `@wp-typia/dataviews` 0.2 range when package metadata is unavailable. — Thanks @imjlk!
- Updated dependencies: api-client (npm)@0.5.0, block-runtime (npm)@0.8.0, block-types (npm)@0.5.0, rest (npm)@0.4.0

## 0.24.13 — 2026-07-21

### Patch changes

- [819f7828](https://github.com/imjlk/wp-typia/commit/819f7828efe0a944823180c3c90d5c6d4cdf3696) Centralize workspace mutation snapshots and route hooked-block writes through the shared rollback executor so mutation and rollback failures remain available together. — Thanks @imjlk!
- [0c8c96bd](https://github.com/imjlk/wp-typia/commit/0c8c96bd55fb267ba39b1b3bee0689b07f313dda) Share standalone doctor syntax and project-path validation across the core and REST checks without changing their diagnostics or execution policy. — Thanks @imjlk!

## 0.24.12 — 2026-07-20

### Patch changes

- [bb6ed414](https://github.com/imjlk/wp-typia/commit/bb6ed414ecbd4bee31a427f1143d33d736b0b6c3) Diagnose type-derived standalone block scaffolds with static package, bootstrap, source-layout, generated-artifact, and REST contract checks. Export the canonical block metadata artifact-path resolver for project-tools and reject malformed or unsafe standalone sync configurations without executing project code. — Thanks @imjlk!
- [bb6ed414](https://github.com/imjlk/wp-typia/commit/bb6ed414ecbd4bee31a427f1143d33d736b0b6c3) Keep fresh built-in scaffolds sync-clean by seeding canonical compiler-derived block metadata, validation, schema, OpenAPI, PHP, and persistence artifacts after scaffold transforms and before dependency installation. Align generated project manifests, runtime identifiers, development startup sync, and package smoke coverage with the same artifact contracts. — Thanks @imjlk!
- [2de33f08](https://github.com/imjlk/wp-typia/commit/2de33f08733041335970c40d6a4cada0896daf1e) Keep structured template discovery output portable by replacing installation-local template directory paths with stable built-in ids and official npm package source metadata. — Thanks @imjlk!
- [b5278399](https://github.com/imjlk/wp-typia/commit/b52783990671e2591dc4a640290579c2ed86c4e1) Mark the WordPress registration facade peers as optional and isolate its runtime and declaration entrypoint so installing the wp-typia CLI no longer downloads or loads the full WordPress editor dependency graph unless a generated project explicitly needs it. Registration-only exports are removed from the package root and `blocks` aggregate; import them from `@wp-typia/block-types/blocks/registration` instead. Retrofit `init` plans now add `@wordpress/blocks` and its WordPress block types directly so later `add variation` workflows retain their build contract. — Thanks @imjlk!
- [7d6dbbbd](https://github.com/imjlk/wp-typia/commit/7d6dbbbd8cbfc8bf8732f18f263e677bdc0c3cec) Expose stable generated-artifact drift codes and sanitized, structured sync failure details while preserving streaming text output and reporting signal termination without an invented exit code. — Thanks @imjlk!
- Updated dependencies: block-runtime (npm)@0.7.2, block-types (npm)@0.4.0

## 0.24.11 — 2026-06-07

### Patch changes

- [e417b430](https://github.com/imjlk/wp-typia/commit/e417b43006654872a8282999060451fe1d0fc2c0) Polish CLI help and doctor diagnostics with template defaults, AI-agent JSON
  mode notices, and actionable WordPress version-check guidance. — Thanks @imjlk!

## 0.24.10 — 2026-06-06

### Patch changes

- [bc6415d6](https://github.com/imjlk/wp-typia/commit/bc6415d6bde77c18a56f529afe52334861a86212) Fixed `doctor --wp-version-check` feature-floor detection so generated core
  variations and binding source APIs are recognized from executable registrations
  instead of comments, string literals, or stray TypeScript files. — Thanks @imjlk!

## 0.24.9 — 2026-06-06

### Patch changes

- [df97d9c4](https://github.com/imjlk/wp-typia/commit/df97d9c47a43cd48e459616b7f7a4d52630f190a) Cover block variation metadata and generated variation registrations in
  `doctor --wp-version-check` by deriving floors from the shared WordPress block
  API compatibility matrix. — Thanks @imjlk!
- Updated dependencies: block-types (npm)@0.3.5

## 0.24.8 — 2026-06-05

### Patch changes

- [6f96809d](https://github.com/imjlk/wp-typia/commit/6f96809d13d2faf4faa68558de6cfbeb75cb9e4b) Expand `doctor --wp-version-check` coverage to reuse the shared WordPress block API compatibility matrix for block supports, metadata, and generated binding source feature floors. — Thanks @imjlk!

## 0.24.7 — 2026-06-05

### Patch changes

- [8f34ff4d](https://github.com/imjlk/wp-typia/commit/8f34ff4da23994d9dfb424fd685a05cdfa99e332) Add `wp-typia doctor --wp-version-check` to validate generated WordPress feature floors against plugin bootstrap headers. — Thanks @imjlk!
- [9430c8d6](https://github.com/imjlk/wp-typia/commit/9430c8d6ca890b768cb792bfe2a757573011a93c) Target WordPress 7.0 scaffold headers by default and add `create --wp-version 6.9` for legacy scaffold output. — Thanks @imjlk!
- [25b6d073](https://github.com/imjlk/wp-typia/commit/25b6d0735bd3e60b588791dc8c5f2c8cde88ab7f) Preserve generated ability and AI feature compatibility metadata in workspace inventory and verify `wp-typia add ability` passes WordPress 7 doctor checks. — Thanks @imjlk!
- Updated dependencies: block-types (npm)@0.3.4

## 0.24.6 — 2026-06-03

### Patch changes

- [9c97d933](https://github.com/imjlk/wp-typia/commit/9c97d933e38a17d38baf6bcffba9307afa769650) Align the managed `@wp-typia/dataviews` fallback range with the published package version. — Thanks @imjlk!

## 0.24.5 — 2026-06-02

### Patch changes

- [ab140e2b](https://github.com/imjlk/wp-typia/commit/ab140e2bf6d394331f65a861937c55b3b9d096b6) Pin generated WordPress dependency ranges to React 18-compatible Gutenberg package lines so npm installs do not float to React 19-only releases unexpectedly. — Thanks @imjlk!
- [5b8f9ae6](https://github.com/imjlk/wp-typia/commit/5b8f9ae63ec8baab9b24f2b166343d401e400a26) Refactor internal project-tools runtime modules into focused domain folders while preserving the existing public facade import paths. — Thanks @imjlk!
- Updated dependencies: api-client (npm)@0.4.6, block-runtime (npm)@0.7.1, block-types (npm)@0.3.3, rest (npm)@0.3.14

## 0.24.4 — 2026-05-17

### Patch changes

- [89cd7ae1](https://github.com/imjlk/wp-typia/commit/89cd7ae11bf0b55c88b9beccbb3f881bcc49383a) Clarify positional core-variation target diagnostics while preserving flag-style block validation messages. — Thanks @imjlk!

## 0.24.3 — 2026-05-17

### Patch changes

- [27b24b58](https://github.com/imjlk/wp-typia/commit/27b24b582e2b8d9a4a5fa874dc65a7aba99bab93) Split create scaffold CLI orchestration into focused file, emission, output, and validation helpers. — Thanks @imjlk!

## 0.24.2 — 2026-05-17

### Patch changes

- [e8b28778](https://github.com/imjlk/wp-typia/commit/e8b28778a77d6d31070600d26b142a580879aad2) Tighten pattern scaffold flag normalization, validation, and docs. — Thanks @imjlk!
- Updated dependencies: block-types (npm)@0.3.2

## 0.24.1 — 2026-05-16

### Patch changes

- [b9e4cc55](https://github.com/imjlk/wp-typia/commit/b9e4cc5568286b52095c832cd891db592b14feea) Expose `--catalog-title` for pattern scaffolds so CLI-created catalog entries
  can set the same human-readable title metadata already supported by the runtime. — Thanks @imjlk!
- [b325c227](https://github.com/imjlk/wp-typia/commit/b325c2271feccce57f61051542318aaaafff264a) Support repeatable `--tag` and `--tags` flags for pattern scaffolds while
  preserving existing comma-separated tag input and normalized manifest output. — Thanks @imjlk!
- [f364d965](https://github.com/imjlk/wp-typia/commit/f364d9655a9586e5294ac9ae4042b6c6c1f513ae) Route remaining runtime package-version and template-cache marker JSON parsing
  through shared JSON utilities while preserving cache fallback behavior. — Thanks @imjlk!
- [679f2dfe](https://github.com/imjlk/wp-typia/commit/679f2dfeda4f2dec0199a46e7bc288f430d58c7b) Reuse the shared REST nonce helper source emitter in generated AI feature API
  sources so REST and AI nonce resolution behavior cannot drift. — Thanks @imjlk!
- [b9661f80](https://github.com/imjlk/wp-typia/commit/b9661f80f4951840f3e5bc18a10e8302df306510) Split pattern catalog section-role marker extraction and content validation into
  a focused runtime module while keeping the public pattern catalog API stable. — Thanks @imjlk!
- [4c4fa603](https://github.com/imjlk/wp-typia/commit/4c4fa60326ad8f128b6e52e028e60aff22af592c) Warn when `wp-typia add core-variation` targets an unknown `core/*` block while
  preserving third-party namespaces and future core-block compatibility. — Thanks @imjlk!
- Updated dependencies: block-types (npm)@0.3.1

## 0.24.0 — 2026-05-15

### Minor changes

- [beff17c5](https://github.com/imjlk/wp-typia/commit/beff17c5276280958daad45133a5e8e4b4057c8c) Validate pattern catalog section role markers against serialized pattern
  content, including configurable wrapper conventions, missing or mismatched
  section-scoped markers, unknown roles, and optional duplicate-role warnings for
  full patterns. — Thanks @imjlk!
- [f2c7b166](https://github.com/imjlk/wp-typia/commit/f2c7b1661d0ef4a8ce63641e194e95dfe319e077) Add `wp-typia add core-variation` for editor-side variation scaffolds targeting
  existing core or third-party blocks without generating custom block manifests or
  Typia artifacts. — Thanks @imjlk!
- [f585cbf4](https://github.com/imjlk/wp-typia/commit/f585cbf471450210faa420ccba5656bbbf6363d6) Add typed block nesting contracts that drive `block.json` `parent`, `ancestor`, and `allowedBlocks` metadata during sync, including unknown-reference diagnostics for generated workspaces. — Thanks @imjlk!
- [4567d5ba](https://github.com/imjlk/wp-typia/commit/4567d5ba68b27433d7792311ccb6dfa7cb657633) Add post-meta-backed binding-source scaffolds that read typed post-meta schemas, emit PHP/editor preview resolvers, validate top-level meta paths, and expose the new `--from-post-meta`/`--post-meta` CLI options. — Thanks @imjlk!
- [43b47672](https://github.com/imjlk/wp-typia/commit/43b476720172b572a36f4b15611ad9d57f260a18) Validate configured pattern files against typed block nesting contracts during
  sync, reporting relationship violations with pattern file and block path
  diagnostics while keeping unknown or unparseable pattern content as warnings. — Thanks @imjlk!
- [c0a34be4](https://github.com/imjlk/wp-typia/commit/c0a34be4ed0418dedd5c0e3302bc4989c9c31e3a) Add typed pattern catalog metadata for workspace pattern scaffolds, including
  section-scoped pattern entries, catalog validation for duplicate slugs and
  missing content files, and CLI flags for scope, section role, tags, and
  thumbnail metadata. — Thanks @imjlk!
- [948c750d](https://github.com/imjlk/wp-typia/commit/948c750de7e298be94e29cd1eca5390623235e98) Generate typed `InnerBlocks` template constants from block nesting contracts and
  validate template tuples against declared `allowedBlocks`, `parent`, and
  `ancestor` relationships during sync. — Thanks @imjlk!

### Patch changes

- [5767c20a](https://github.com/imjlk/wp-typia/commit/5767c20a975c5953a0d6458efb8d0e823010aa97) Split AI feature sync-rest anchor patching into a focused runtime module while
  preserving compatibility exports and generated workspace patch behavior. — Thanks @imjlk!
- [c7888135](https://github.com/imjlk/wp-typia/commit/c7888135d6fe949037acf44067e9e0a33a70b37a) Split the generated AI feature sync script source emitter into a focused runtime
  module while preserving compatibility exports and generated output. — Thanks @imjlk!
- [7186dc89](https://github.com/imjlk/wp-typia/commit/7186dc89fa4b0eed155817def3f8b81a3f3df921) Split Typia LLM runtime rendering, sync, projection, and OpenAPI constraint helpers into focused modules. — Thanks @imjlk!
- [7e47b274](https://github.com/imjlk/wp-typia/commit/7e47b2744776ed8d93cddf4f57cde9d2ebfce64c) Split compound and persistence non-TypeScript scaffold templates into focused runtime modules without changing generated output. — Thanks @imjlk!
- [5b967cd6](https://github.com/imjlk/wp-typia/commit/5b967cd6c575a98b1ca95ebd704f027cc579e1ff) Split REST sync-rest anchor patching into contract, resource, and shared helper modules while preserving compatibility exports. — Thanks @imjlk!
- [d2833763](https://github.com/imjlk/wp-typia/commit/d283376311817b55d150568e5be84f6b729167f9) Split binding-source workspace runtime source emitters and bootstrap/registry anchors into focused helper modules. — Thanks @imjlk!
- [7aa67d66](https://github.com/imjlk/wp-typia/commit/7aa67d66f85d76cb55c192ccf14abc954cbe4532) Split remaining workspace add variation, style, transform, and hooked-block scaffold flows into focused modules. — Thanks @imjlk!
- [4f5c83c7](https://github.com/imjlk/wp-typia/commit/4f5c83c7d985c1b260820d1e9895f9db5bbb8d35) Deduplicate REST sync anchor import replacement and no-resource guard builders while preserving contract and REST resource scaffold behavior. — Thanks @imjlk!
- [fe793744](https://github.com/imjlk/wp-typia/commit/fe793744e01c4251b229ba19dd24662cb8317b3d) Add a shared WordPress block API compatibility matrix for Supports, Variations, and Bindings, plus project config fields for minimum WordPress version and strict compatibility diagnostics. — Thanks @imjlk!
- [76557c0f](https://github.com/imjlk/wp-typia/commit/76557c0fcb99626b3fb581321126ba85e7886735) Split the generated REST schema helper PHP template emitter from REST resource PHP template generation while preserving compatibility exports. — Thanks @imjlk!
- [56d1eae0](https://github.com/imjlk/wp-typia/commit/56d1eae07d0edc5f187e600ab0d6298500552478) Split workspace asset add workflows into focused pattern, binding-source, and editor-plugin runtime modules. — Thanks @imjlk!
- [d443fffd](https://github.com/imjlk/wp-typia/commit/d443fffda3ffac3bf1b77c121928d9c2dab08edf) Split pattern workspace add helpers into focused runtime modules without changing generated output. — Thanks @imjlk!
- [afe3e49a](https://github.com/imjlk/wp-typia/commit/afe3e49ae7f2581fbc94263eec52232a959e31b4) Split integration environment workspace add helpers into focused runtime modules without changing generated output. — Thanks @imjlk!
- [40aa1ec4](https://github.com/imjlk/wp-typia/commit/40aa1ec457af1f3c68eece155472259d37e36675) Split REST workspace bootstrap anchor patching from sync-rest script patching while preserving compatibility exports. — Thanks @imjlk!
- [fa79c9d4](https://github.com/imjlk/wp-typia/commit/fa79c9d40e41c86d381facecac20b1cf973900c5) Split ability workspace scaffold anchor and registry helpers into focused runtime modules without changing generated output. — Thanks @imjlk!
- [b9b3faae](https://github.com/imjlk/wp-typia/commit/b9b3faae19ba329a79cf613e7650512d1f14838d) Split editor-plugin workspace runtime source emitters and bootstrap/registry anchors into focused helper modules. — Thanks @imjlk!
- [a057cd7c](https://github.com/imjlk/wp-typia/commit/a057cd7c5a5018a44ac4414d3ee2aad36830a039) Split generated REST resource PHP routing and controller template helpers from
  the main REST resource PHP template entrypoint while preserving generated
  output compatibility. — Thanks @imjlk!
- [5363a883](https://github.com/imjlk/wp-typia/commit/5363a8836ee5fab78475af208104b31450a827ae) Share the generated REST nonce helper source across manual contract and REST resource emitters while preserving scaffolded API output. — Thanks Junglei Kim!
- [eb2c073f](https://github.com/imjlk/wp-typia/commit/eb2c073fe1a4b6032e54b458409db85efebc18d6) Split REST workspace source emitters into generated-resource and manual-contract modules while keeping the compatibility facade stable. — Thanks Junglei Kim!
- [64367bb9](https://github.com/imjlk/wp-typia/commit/64367bb9d2f4bfd40ae79eae3311337c8b8f28b3) Align default doctor output rendering with the shared line-printer convention. — Thanks Junglei Kim!
- [adaefd50](https://github.com/imjlk/wp-typia/commit/adaefd50a29c8f6786a9750a76ad416585030eda) Split built-in block non-TypeScript artifact templates into focused family modules. — Thanks Junglei Kim!
- [a4e61656](https://github.com/imjlk/wp-typia/commit/a4e61656d39974aec1c7305ee2eae2d1c4c479ce) Centralize the generated `@wordpress/env` dependency fallback range through the shared package version module. — Thanks Junglei Kim!
- [9f8f6c9c](https://github.com/imjlk/wp-typia/commit/9f8f6c9c094a8882aa1d63dcd763117a061d6019) Normalize manual REST `secretPreserveOnEmpty` CLI values before invoking project-tools runtime APIs. — Thanks Junglei Kim!
- Updated dependencies: block-runtime (npm)@0.7.0, block-types (npm)@0.3.0

## 0.23.1 — 2026-05-13

### Patch changes

- [57306069](https://github.com/imjlk/wp-typia/commit/5730606918c4f79483e2cad5034d7077a75464da) Route interactive prompt rendering and validation feedback through injectable line printers so tests and callers can capture output without monkeypatching global console methods. — Thanks @imjlk!
- [2767962d](https://github.com/imjlk/wp-typia/commit/2767962d2831f3d124a71b0d65fb994d15cfca05) Split workspace block and feature doctor checks into focused category modules while preserving doctor output order. — Thanks @imjlk!
- [8374ec1a](https://github.com/imjlk/wp-typia/commit/8374ec1adc458943c5433ec79de4d24147234cfa) Split workspace inventory parser descriptors, entry parsing, and validation helpers into focused runtime modules. — Thanks @imjlk!
- [e0d8082f](https://github.com/imjlk/wp-typia/commit/e0d8082f86566b1a8e2c25a145ec666e1a44862e) Add path-aware safe JSON parse/read helpers for project-tools runtime JSON file readers. — Thanks @imjlk!
- [c12a3597](https://github.com/imjlk/wp-typia/commit/c12a3597f6458f6545a180fde49aac28e5e3e559) Add shared workspace PHP helpers for loading, WordPress-sanitizing, and validating generated REST schemas from packaged or source schema files. — Thanks @imjlk!
- [171982fa](https://github.com/imjlk/wp-typia/commit/171982fa5828e07d830917e7f5388a6ed8cd23e6) Add local `wp-typia` CLI scripts to official workspace scaffolds and document package-manager-specific `doctor`, `sync`, and `add` commands for generated and existing workspaces. — Thanks @imjlk!
- [fa781368](https://github.com/imjlk/wp-typia/commit/fa78136887cebe293e1ef6c2e33f313856794ef4) Add `wp-typia doctor --workspace-only` with JSON exit-policy summaries so CI can treat environment/runtime failures as advisory while preserving strict doctor behavior by default. — Thanks @imjlk!
- [9883a187](https://github.com/imjlk/wp-typia/commit/9883a187c19f2b7b5cca7101dcf0e2c996e4e3ce) Support provider-style manual REST route contracts with route-pattern aliases,
  declared controller/permission owner metadata, and path parameter starter query
  types. — Thanks @imjlk!
- [7addacae](https://github.com/imjlk/wp-typia/commit/7addacae6f2789caaa2f1ecb164ff96cb8291fe2) Document why process-exit temp-root cleanup intentionally ignores removal failures. — Thanks @imjlk!
- [8937cfd4](https://github.com/imjlk/wp-typia/commit/8937cfd489f5f904c0271d484e45d4351ef1f59a) Split workspace REST resource scaffolding into focused generated-mode, manual-mode, PHP template, and shared type modules while preserving existing add rest-resource behavior. — Thanks @imjlk!
- [c8734da3](https://github.com/imjlk/wp-typia/commit/c8734da33cfd6b2694c7d80d1892681cca38736a) Package generated REST JSON schemas into `inc/rest-schemas` for workspace release zips and add release-check scripts that fail when packaged runtime schemas are missing or stale. — Thanks @imjlk!
- [f54b7db5](https://github.com/imjlk/wp-typia/commit/f54b7db54560ff6f4eba1b1ad9235efa1c178dcb) Document the diagnostic fallback classifier as a compatibility shim for message-based runtime validation errors. — Thanks @imjlk!
- [6d0ec1e1](https://github.com/imjlk/wp-typia/commit/6d0ec1e19f85b8629540341325391ef12e5ff9f9) Add first-class preserve-on-empty metadata for manual settings secrets, including
  Typia tags, OpenAPI schema extensions, CLI aliases, generated admin settings
  form behavior, and documentation. — Thanks @imjlk!
- [621a0257](https://github.com/imjlk/wp-typia/commit/621a0257801085f7d93e57bd46bba14ac44694e0) Split admin-view template emitters into focused default, REST, core-data, settings, and shared modules while keeping the existing public template import path compatible. — Thanks @imjlk!
- [e946efaf](https://github.com/imjlk/wp-typia/commit/e946efaff8af434a18b7663d51c6b8ccc00db1da) Add a `plugin-qa` workspace create profile plus `add integration-env --release-zip` scripts for wp-env smoke checks and plugin zip packaging. — Thanks @imjlk!
- Updated dependencies: block-runtime (npm)@0.6.1

## 0.23.0 — 2026-05-12

### Minor changes

- [efdc8784](https://github.com/imjlk/wp-typia/commit/efdc878408cca0fe0494a619da9faba7f7600252) Add typed admin settings screen scaffolds for manual REST contracts, including generated React form state, API/client integration, secret-field metadata propagation, and docs that distinguish generated settings screens from DataViews and custom admin UI. — Thanks @imjlk!
- [bcfdba8b](https://github.com/imjlk/wp-typia/commit/bcfdba8b9ce1c0bac6bbeba1a8e122bdf94f71a2) Added `wp-typia add contract <name> [--type <ExportedTypeName>]` for standalone TypeScript wire contracts, including JSON Schema artifact generation, workspace inventory registration, and `sync-rest` / `sync --check` drift checks without generating PHP route glue. — Thanks @imjlk!
- [3cebc2c8](https://github.com/imjlk/wp-typia/commit/3cebc2c889371245c413d20b13435c93b8f9443a) Added an opt-in `wp-typia add integration-env <name>` workspace workflow that can generate local smoke-test starters, `.env.example`, optional `@wordpress/env` setup, and an optional docker-compose service scaffold. — Thanks @imjlk!
- [10a835ad](https://github.com/imjlk/wp-typia/commit/10a835add0580c3f3964386c84f652500b2f0cfe) Add generated REST resource escape hatches for custom item route patterns, permission callbacks, and controller class wrappers while keeping generated schemas, OpenAPI, clients, and workspace inventory aligned. — Thanks @imjlk!
- [82450468](https://github.com/imjlk/wp-typia/commit/82450468cdd72f8d4a287821021b8c0f92173c80) Add first-class secret/write-only field metadata for settings-style REST contracts, including Typia tags, OpenAPI schema extensions, manual REST scaffold flags, and tests that keep raw secrets out of response contracts. — Thanks @imjlk!
- [81c2f5c3](https://github.com/imjlk/wp-typia/commit/81c2f5c3e1ee76575c09fa82eaa93b524bb73675) Add `wp-typia add post-meta` for typed WordPress post meta contracts, including TypeScript shape scaffolding, generated schema sync, `register_post_meta()` PHP glue, workspace inventory, doctor coverage, and CLI/TUI/docs wiring. — Thanks @imjlk!
- [bb7aa2e9](https://github.com/imjlk/wp-typia/commit/bb7aa2e9b100b431d208095dec697e980127ed73) Add manual REST contract scaffolding through `wp-typia add rest-resource --manual` so projects can track external WordPress REST routes with generated TypeScript contracts, validators, schemas, OpenAPI, clients, and drift checks without generating PHP route files. — Thanks @imjlk!

### Patch changes

- [7bc6301e](https://github.com/imjlk/wp-typia/commit/7bc6301e304f4510ff81411bf16d8221866eb476) Rename the template renderer's synchronous path existence helper to `pathExistsSync` to avoid confusion with the canonical async helper. — Thanks @imjlk!
- [683a1317](https://github.com/imjlk/wp-typia/commit/683a131786bc9105081b9bc89e2365afec0efd8c) Route the generated init sync helper through a shared file-not-found error helper instead of an inline ENOENT code check. — Thanks @imjlk!
- [39e95cf0](https://github.com/imjlk/wp-typia/commit/39e95cf0d7a21f705b8fafb02c3686e9decac56c) Route environment doctor checks through the shared doctor check helper to keep diagnostic row metadata consistent. — Thanks @imjlk!
- [9ad7db20](https://github.com/imjlk/wp-typia/commit/9ad7db20521d3e9de0c9272d66be8f16a4548be5) Document async replacements and no-removal-scheduled guidance for deprecated synchronous inventory and template-source helpers. — Thanks @imjlk!
- [c8c93068](https://github.com/imjlk/wp-typia/commit/c8c93068cbf17f19cc0a33563d3595c4f59fc00a) Split external template cache marker parsing and serialization into a focused runtime helper module. — Thanks @imjlk!
- [3d1a3b63](https://github.com/imjlk/wp-typia/commit/3d1a3b6336e31d2412d2ec69eb3f9e937fc949fe) Move package-level workspace doctor filesystem probes behind an async snapshot while documenting the remaining synchronous doctor categories. — Thanks @imjlk!
- Updated dependencies: block-runtime (npm)@0.6.0

## 0.22.10 — 2026-05-10

### Patch changes

- [f4d5058](https://github.com/imjlk/wp-typia/commit/f4d5058f996b4bbf350ff7e1d490d46a1c46f3bd) Add WordPress direct-access guards to generated PHP validator and migration registry artifacts. — Thanks @imjlk!
- [50f8aa0](https://github.com/imjlk/wp-typia/commit/50f8aa0087d27a515ef3c796276976507387f696) Expand add-block template typo suggestions so near-miss ids like `interactiv` point users to the intended built-in template. — Thanks @imjlk!
- [9bb82db](https://github.com/imjlk/wp-typia/commit/9bb82db50f6b069029130e997f7777c476770eb8) Clarify doctor async/sync boundaries while moving workspace doctor inventory reads onto the async inventory API. — Thanks @imjlk!
- [df92774](https://github.com/imjlk/wp-typia/commit/df92774cdc59b3b17d307d5b485b0779a528bb84) Split workspace inventory types, templates, parser, read helpers, and mutation helpers into focused runtime modules while preserving the public barrel. — Thanks @imjlk!
- [88a9fea](https://github.com/imjlk/wp-typia/commit/88a9feac128434dfdc2bb514e2a3a17b517aeab2) Consolidate optional file reads and Node error-code handling through shared runtime filesystem helpers. — Thanks @imjlk!
- Updated dependencies: block-runtime (npm)@0.5.1

## 0.22.9 — 2026-05-08

### Patch changes

- [3c8fbb6](https://github.com/imjlk/wp-typia/commit/3c8fbb64f27579e82e384ed9e621d52580a9a4a0) Add async workspace block select option APIs and use them from interactive add flows. — Thanks @imjlk!
- [2b61ed5](https://github.com/imjlk/wp-typia/commit/2b61ed5ed01250ca4ce1ee2ac364a1d882d72510) Share close-id template suggestions across create and add-block validation paths. — Thanks @imjlk!
- [a027b9f](https://github.com/imjlk/wp-typia/commit/a027b9f556e4d48213bc306cf9ad877f41820224) Remove synchronous filesystem probes from async template-source and scaffold paths. — Thanks @imjlk!
- [fadd8ec](https://github.com/imjlk/wp-typia/commit/fadd8ecee5bbe7a09af34f2226f794b11a5640d5) Validate descriptor-parsed workspace inventory entries before returning typed results. — Thanks @imjlk!

## 0.22.8 — 2026-05-06

### Patch changes

- [0a1c9e1](https://github.com/imjlk/wp-typia/commit/0a1c9e1efd8412e1eb3cd081c8b088bf01f25e94) Use typed scaffold variable groups for boolean scaffold decisions and assert generated identifier safety at built-in template render boundaries. — Thanks @imjlk!
- [b518f20](https://github.com/imjlk/wp-typia/commit/b518f205d271f68cee14075c7a6b06cc26e17548) Use crypto-backed randomness for external template cache staging directory names. — Thanks @imjlk!
- [1131748](https://github.com/imjlk/wp-typia/commit/1131748865c7a9632ff89ffcbeb0058bf46782cb) Keep double-quoted PHP interpolation blocks in string scan mode. — Thanks @imjlk!
- [2a0f819](https://github.com/imjlk/wp-typia/commit/2a0f819d565d9c66088e0f6a081f37384384fd98) Read workspace inventory asynchronously in add workflow hot paths. — Thanks @imjlk!
- [ca8c31f](https://github.com/imjlk/wp-typia/commit/ca8c31f3e998da8d4a919dc1c4a7464ddfbcb45b) Tag scaffold identifier and MCP schema validation failures with stable CLI diagnostic codes. — Thanks @imjlk!
- [369fb19](https://github.com/imjlk/wp-typia/commit/369fb1914c3162209d19077b3eb88cee2141397c) Split external template cache policy helpers into a focused runtime module. — Thanks @imjlk!
- [adf8ddb](https://github.com/imjlk/wp-typia/commit/adf8ddb9ae5fd430478ced0e1bcf7fcb5b8626b2) Consolidate runtime filesystem, property-name, and block target helpers. — Thanks @imjlk!
- [3e5c11c](https://github.com/imjlk/wp-typia/commit/3e5c11c31e57ce7c3a64fbc9111a73754af20af1) Read package manifest cache metadata and contents through one file descriptor. — Thanks @imjlk!
- [5c793a8](https://github.com/imjlk/wp-typia/commit/5c793a8c8ce05d8cc69066d906eb346141d198c0) Validate explicit create template ids before entering the full scaffold flow. — Thanks @imjlk!
- [e0dcddd](https://github.com/imjlk/wp-typia/commit/e0dcdddbbcd77504e2730eeea86741f81d3a0a64) Improve WordPress acronym slug normalization for selected lowercase slug suffixes. — Thanks @imjlk!

## 0.22.7 — 2026-05-05

### Patch changes

- [b4991e6](https://github.com/imjlk/wp-typia/commit/b4991e66701565e8ec7d3f155ec93597d6298010) Keep the managed @wp-typia/dataviews fallback range aligned with the released package version. — Thanks @imjlk!
- [98f9df7](https://github.com/imjlk/wp-typia/commit/98f9df7a32564e2e9efcdf487d032fe39256b3de) Reduce synchronous filesystem probes in async add workspace and block JSON helpers. — Thanks @imjlk!
- [c3e7614](https://github.com/imjlk/wp-typia/commit/c3e7614022a3bca38158a1abaa1a4d506ceaea08) Split retrofit init plan presentation helpers out of the main planning module. — Thanks @imjlk!
- [94d388b](https://github.com/imjlk/wp-typia/commit/94d388bfd4793729af4c262e96ddf222612215ac) Share PHP scanner state transitions between function range and call helpers. — Thanks @imjlk!

## 0.22.6 — 2026-05-04

### Patch changes

- [39ccb03](https://github.com/imjlk/wp-typia/commit/39ccb038e7614e3fbeb797f379a17f25ac5daa32) Split retrofit init planning, package mutations, apply orchestration, and helper script templates into focused runtime modules without changing init behavior. — Thanks @imjlk!
- [ea8c59e](https://github.com/imjlk/wp-typia/commit/ea8c59eceb6058d145422eaf9f841f8d978b2af8) Surface malformed scaffold compatibility version floors instead of silently falling back, including CLI warnings for repaired plugin headers. — Thanks @imjlk!
- [75d4947](https://github.com/imjlk/wp-typia/commit/75d494760caff76a0b661a183f5a1427265bf2b2) Ignore PHP string and heredoc braces when repairing generated workspace bootstrap functions. — Thanks @imjlk!
- [102e43d](https://github.com/imjlk/wp-typia/commit/102e43d5eb4914737efd2a7c95fdccc7dd3527c6) Use `npm install --no-audit` for first-run scaffold installs and document npm audit/peer-warning guidance for generated projects. — Thanks @imjlk!
- [a50975e](https://github.com/imjlk/wp-typia/commit/a50975e07be2658ccd66248fb2983aa4d9782fc3) Keep acronym runs together when deriving kebab-case generated identifiers. — Thanks @imjlk!
- [acdb0c4](https://github.com/imjlk/wp-typia/commit/acdb0c4c85174266afda454c844993da5c1d6cb1) Throttle external template cache pruning with a last-pruned marker while preserving TTL correctness for reused entries. — Thanks @imjlk!
- [a5f62b0](https://github.com/imjlk/wp-typia/commit/a5f62b03a5d1bf09c817fd119dd8da9903292c7a) Refactor workspace add collision preflights around descriptor-backed filesystem and inventory targets. — Thanks @imjlk!
- [74d77c4](https://github.com/imjlk/wp-typia/commit/74d77c4484d9ecb2a888b2d23839d87ecba1e937) Reduce synchronous filesystem probes in async scaffold, add-block, and remote template normalization paths. — Thanks @imjlk!
- [a7d744e](https://github.com/imjlk/wp-typia/commit/a7d744e98d988096a356d38092bddf23d3eb4838) Single-source add kind ids through project-tools metadata so CLI routing and runtime add helpers cannot drift. — Thanks @imjlk!
- [46f77c4](https://github.com/imjlk/wp-typia/commit/46f77c40c4cfed6b02b934af8566c60269eca1bf) Share workspace doctor bootstrap path resolution across scoped and unscoped package checks. — Thanks @imjlk!
- [dd4d6cc](https://github.com/imjlk/wp-typia/commit/dd4d6cc4e119feffe8653f0505d5a37fc51ed4ec) Route workspace inventory mutation appends through section descriptors while preserving the generated inventory format. — Thanks @imjlk!
- [47352a6](https://github.com/imjlk/wp-typia/commit/47352a6ad026e1a6dd77f364442f9f48b0eff755) Enable public npm admin-view scaffolds now that @wp-typia/dataviews is published. — Thanks @imjlk!
- [9b12c5e](https://github.com/imjlk/wp-typia/commit/9b12c5e5372aa1fb86e8ba1bcfba043a5030b9cf) Clarify that typia.llm OpenAPI constraint restoration mutates its cloned target schema while preserving public artifact inputs. — Thanks @imjlk!

## 0.22.5 — 2026-05-02

### Patch changes

- [530b3aa](https://github.com/imjlk/wp-typia/commit/530b3aa7ccbaff8db30a8a50274cda11decd0e7c) Add deterministic external template cache TTL pruning coverage. — Thanks @imjlk!
- [474164b](https://github.com/imjlk/wp-typia/commit/474164b34f5d5074d199ccdf22fefe4c964e2650) Generalize workspace inventory parsing and validation around shared section metadata. — Thanks @imjlk!
- [af1a74a](https://github.com/imjlk/wp-typia/commit/af1a74a03a9af2307288519d329d82edc7a69a28) Add focused unit coverage for split add helper modules. — Thanks @imjlk!
- [8dc97c4](https://github.com/imjlk/wp-typia/commit/8dc97c45bacb7849d0ed7b55128fab5f1c5ccb5a) Route workspace add PHP bootstrap patching through shared snippet mutation helpers. — Thanks @imjlk!

## 0.22.4 — 2026-05-02

### Patch changes

- [b060948](https://github.com/imjlk/wp-typia/commit/b060948527c05aa3f154f9fbe8e81122e4365fd0) Add opt-in TTL pruning for external template cache entries and document the cleanup controls. — Thanks @imjlk!
- [0341072](https://github.com/imjlk/wp-typia/commit/03410725096cb1023849b8a4b0db659ce63d0bc8) Document and test that generated server-only AI feature PHP avoids WordPress
  script-module enqueue APIs, keeping older WordPress sites from loading an
  unguarded script-module call. Keep the CLI package in the same release lane as
  its exact `@wp-typia/project-tools` dependency. — Thanks @imjlk!
- [b7bf00b](https://github.com/imjlk/wp-typia/commit/b7bf00b291ee9826541b66b5956275668a427d83) Validate typia.llm artifact schema objects before applying OpenAPI-backed constraint restoration. — Thanks @imjlk!
- [c04dcc7](https://github.com/imjlk/wp-typia/commit/c04dcc71d3ac825a47d10fce7065976958110a7f) Centralize CLI package-manager inference so completion guidance and sync flows
  share support for packageManager fields, Bun/pnpm/Yarn/npm lockfiles, Yarn PnP
  markers, npm shrinkwrap files, and npm fallback behavior. — Thanks @imjlk!
- [e052c02](https://github.com/imjlk/wp-typia/commit/e052c0242be10df83cb4531c68f8c65aaf2b12a5) Split shared add runtime helpers into focused type, validation, filesystem,
  collision, block JSON, and help modules while keeping the compatibility barrel.
  Also deduplicate the CLI line-printer type used by add and runtime bridge flows. — Thanks @imjlk!
- [fd911f3](https://github.com/imjlk/wp-typia/commit/fd911f3cb93814b8c3ac5a3238ef4ebd713fc469) Drive workspace inventory section creation from shared descriptors so adding
  new generated inventory sections no longer requires duplicating interface and
  constant insertion checks. — Thanks @imjlk!
- [253a9b8](https://github.com/imjlk/wp-typia/commit/253a9b87514a35165aa11ed5e7f7c6dce345cf33) Centralize workspace add mutation snapshot and rollback orchestration so
  ability, AI feature, and admin view scaffolds share the same mutation executor
  and PHP snippet insertion helpers. — Thanks @imjlk!
- [bb23621](https://github.com/imjlk/wp-typia/commit/bb23621265f012b6ed575a6a5d3c4c9d363c0720) Validate `wp-typia add block --template` ids through the shared add-block template runtime guard before preparing execution. — Thanks @imjlk!
- [a3403dd](https://github.com/imjlk/wp-typia/commit/a3403ddf9946f0d5f9237693426976009b03b046) Extract shared TypeScript source masking utilities so add and doctor runtime
  checks use the same comment, literal, and executable-pattern detection logic. — Thanks @imjlk!
- Updated dependencies: rest (npm)@0.3.13

## 0.22.3 — 2026-05-01

### Patch changes

- [feb835a](https://github.com/imjlk/wp-typia/commit/feb835a4532ce110d99303203b6f702db3a42a54) Consolidate residual add-command helper duplication by sharing strict versus
  loose CLI string flag readers, external-layer prompt hints, and scaffold
  collision checks while preserving existing diagnostics and add workflow
  behavior. — Thanks @imjlk!
- [73af96c](https://github.com/imjlk/wp-typia/commit/73af96cb78b9229789e49648832f4d904f915785) Refactor the workspace doctor into focused package, block, binding, and feature modules while preserving the existing `wp-typia doctor` output and adding direct coverage for the extracted binding diagnostics. — Thanks @imjlk!
- [61e4d76](https://github.com/imjlk/wp-typia/commit/61e4d762fd1d882b2ef26c9655d43b2865e535de) Modularize the workspace `add ability` and `add ai-feature` scaffolds into
  thin entry points plus focused template and workspace-mutation helpers while
  keeping representative generated output and integration behavior stable. — Thanks @imjlk!

## 0.22.2 — 2026-05-01

### Patch changes

- [f77d10f](https://github.com/imjlk/wp-typia/commit/f77d10f443493724f116a6db9f6bfc51e052671f) Expose generated AI feature support metadata to client and editor helpers, including compatibility feature ids, runtime gates, support-hint exports, and unavailable-error helpers for graceful UI degradation. — Thanks @imjlk!
- [31be7b9](https://github.com/imjlk/wp-typia/commit/31be7b9aac44bd8f39bff85bd5d45b40f133b083) Added WordPress-native customization seams to scaffolded `add ai-feature` PHP so plugin authors can override capability checks, prompt payload/text, prompt options, unavailable messages, and schema-compatible telemetry without editing generated files. — Thanks @imjlk!
- [9ae7955](https://github.com/imjlk/wp-typia/commit/9ae79554b180c1c7cc82ba8f981097b406807c1e) Promoted reusable OpenAPI-backed constraint restoration for `typia.llm` adapter artifacts into `@wp-typia/project-tools`, including mixed body/query input coverage and regression tests that keep the example adapter path aligned with the supported helper surface. — Thanks @imjlk!

## 0.22.1 — 2026-04-30

### Patch changes

- [d331ad4](https://github.com/imjlk/wp-typia/commit/d331ad48e1d0f5f96c649390a87b18c248612377) Harden the interactivity block scaffold by replacing loose `Function` typings
  with safer callable signatures, and add regression coverage for workspace
  interactivity helpers plus add-kind execution-plan compatibility. — Thanks @imjlk!

## 0.22.0 — 2026-04-30

### Minor changes

- [51ffdd4](https://github.com/imjlk/wp-typia/commit/51ffdd42d3e722fa2454e32f873b60409e007f2e) Generate typed Interactivity API helper scaffolds for action, callback, state,
  context, and negate directive paths, and wire the interactivity template to
  share those helpers across edit, save, and runtime store files. — Thanks @imjlk!

### Patch changes

- [5a3fe52](https://github.com/imjlk/wp-typia/commit/5a3fe52e6074932ffd15c3d978d67d606b39d955) Add opt-in core-data admin-view sources for post types and taxonomies, including
  CLI validation, generated screen/data scaffolds, and conditional WordPress data
  package wiring. — Thanks @imjlk!
- [99db45f](https://github.com/imjlk/wp-typia/commit/99db45fa5b5b15803d1e4c9dccfda2197e1804a0) Centralize runtime version-floor parsing and comparison helpers shared by
  scaffold compatibility and AI feature capability planning, and add edge-case
  coverage for empty, duplicate, and mixed AI capability selections. — Thanks @imjlk!
- [3cf71b3](https://github.com/imjlk/wp-typia/commit/3cf71b3a24c1b49f483e183ac0e096da69f266cd) Gate `wp-typia add admin-view` in public installs until
  `@wp-typia/dataviews` is published to npm, while preserving an internal test
  override for monorepo validation. — Thanks @imjlk!
- [37bb7d4](https://github.com/imjlk/wp-typia/commit/37bb7d42da5b42e3ebc554a33d7d9857726adeaf) Ensure interactive external layer selection cleans up resolved layer seeds only
  once when selection or layer discovery fails. — Thanks @imjlk!
- [54632a0](https://github.com/imjlk/wp-typia/commit/54632a06e24a33e81efaf87acd655fe994cafb94) Centralize managed WordPress dependency fallback ranges for ability and
  admin-view scaffolds in `package-versions.ts` so add-command defaults do not
  drift across runtime modules. — Thanks @imjlk!
- Updated dependencies: rest (npm)@0.3.12

## 0.21.0 — 2026-04-29

### Minor changes

- [fe04635](https://github.com/imjlk/wp-typia/commit/fe046350f7cd80f3590d1ea8bf5b3c55750ec655) Unify add-kind metadata and execution behind a single registry, restore the canonical add-kind ordering, and clarify interactive block-template selection while keeping non-interactive add flows defaulted to `basic`. — Thanks @imjlk!
- [e8e3b8a](https://github.com/imjlk/wp-typia/commit/e8e3b8acd03902626260c2189948d99876df5d17) Elevate binding-source scaffolds with optional end-to-end block target wiring, including typed attribute updates, supported-attributes doctor checks, and CLI/docs coverage. — Thanks @imjlk!
- [eaac994](https://github.com/imjlk/wp-typia/commit/eaac994a143dc2d4d20b51fe18dc6ced029ab95a) Add non-failing `wp-typia doctor` warnings for workspace block iframe/API v3
  readiness, including block metadata, stylesheet registration, global DOM access,
  and wrapper-props checks with machine-readable diagnostic codes. — Thanks @imjlk!
- [7fe9336](https://github.com/imjlk/wp-typia/commit/7fe93360fa7cc5dc03a6c2e24d5e8fda4b502a9b) Add first-class `wp-typia add style` and `wp-typia add transform` workspace
  scaffolds, including workspace inventory sections, block entrypoint wiring,
  doctor coverage, CLI/TUI metadata, generated-project build coverage, and docs. — Thanks @imjlk!
- [b5e2652](https://github.com/imjlk/wp-typia/commit/b5e265284d79c4362c25015a02650f369b8fb0ed) Add `wp-typia init --apply` for existing projects so the CLI can write the planned retrofit package.json updates and helper scripts with rollback-on-failure protection, package-manager-aware next steps, and shared init option metadata across the Bunli and Node fallback runtimes. — Thanks @imjlk!

### Patch changes

- [869efe1](https://github.com/imjlk/wp-typia/commit/869efe15799ef28ed4f7d669e7fbf23738937d66) Cache guarded remote external template sources across repeated scaffold runs and document the cache bypass/directory environment overrides. — Thanks @imjlk!
- [d8f7756](https://github.com/imjlk/wp-typia/commit/d8f77564ed297609db783d7c21c42fa175da82ae) Made editor-plugin scaffolding slot-aware with canonical `sidebar` and `document-setting-panel` surfaces, while preserving `PluginSidebar` as a legacy alias. — Thanks @imjlk!
- [fab19de](https://github.com/imjlk/wp-typia/commit/fab19dee0a47c70afa749831dfc382490b6f1deb) Honor `NO_COLOR` as an ASCII-safe CLI output marker signal while documenting `WP_TYPIA_ASCII` precedence. — Thanks @imjlk!
- [c832b13](https://github.com/imjlk/wp-typia/commit/c832b13b9a6dce4e06f2f5dddeebe06d0ed82412) Tagged high-frequency CLI validation failures with explicit diagnostic codes so structured JSON errors rely less on message regex inference. — Thanks @imjlk!
- [7e63d89](https://github.com/imjlk/wp-typia/commit/7e63d898c5c167d453b265cd63d8f2bcb19da1e1) Consolidated generated workspace PHP/string helpers and package metadata types behind shared runtime utilities. — Thanks @imjlk!
- [48c778d](https://github.com/imjlk/wp-typia/commit/48c778d0b7cbc593b835f2421b63a7c7ea32fc21) Documented package version cache invalidation and exposed `clearPackageVersionsCache()` for long-lived linked integrations. — Thanks @imjlk!
- [d0a0f0c](https://github.com/imjlk/wp-typia/commit/d0a0f0c609122099194b7fef120d444dbbf8e7a1) Document the supported CLI diagnostic code contract, export recovery metadata
  for machine-readable integrations, and tighten representative structured failure
  coverage across create, add, sync, init, and doctor flows. — Thanks @imjlk!
- [b7d7fc1](https://github.com/imjlk/wp-typia/commit/b7d7fc17cf633c1678381a6ed408e42c3ec408de) Added an opt-in DataViews admin view scaffold with REST resource source wiring and CLI metadata. — Thanks @imjlk!

## 0.20.2 — 2026-04-26

### Patch changes

- [4fe96e4](https://github.com/imjlk/wp-typia/commit/4fe96e440da1bde7772d382b667834c53f2a657c) Fixed invalid create/add template ids to return user-facing unknown-template diagnostics instead of leaking internal prompt callback errors. — Thanks @imjlk!

## 0.20.1 — 2026-04-25

### Patch changes

- [7d1416b](https://github.com/imjlk/wp-typia/commit/7d1416b506c490f1c8775e6f8d985ae69846fd3c) Fixed generated AI ability scaffold clients to use WordPress script modules and supported combined query/body inputs in the opt-in typia.llm adapter. — Thanks @imjlk!

## 0.20.0 — 2026-04-24

### Minor changes

- [8776df7](https://github.com/imjlk/wp-typia/commit/8776df7269b1f363afcde1040d10a2c5b716b4ec) Added explicit AI scaffold compatibility policy wiring for generated plugin headers, runtime gates, workspace inventory metadata, and docs. — Thanks @imjlk!
- [eb4d44f](https://github.com/imjlk/wp-typia/commit/eb4d44ff6e7d10233d18c95e0f5816e9c9bcaa88) Added the opt-in `@wp-typia/project-tools/typia-llm` build-time adapter emitter for downstream `typia.llm` artifacts. — Thanks @imjlk!

## 0.19.3 — 2026-04-23

### Patch changes

- [fbf4476](https://github.com/imjlk/wp-typia/commit/fbf4476011ebd95b21ca29af0cf964adc26da611) Added: retrofit init planning and external template safety guards — Thanks @imjlk!

## 0.19.2 — 2026-04-23

### Patch changes

- [f215f32](https://github.com/imjlk/wp-typia/commit/f215f3266fb781178cd0203bb380b6669de8550e) Split workspace REST resource scaffolding into focused source-emitter and anchor-repair helpers while preserving the public add command surface. — Thanks @imjlk!
- [ea377bc](https://github.com/imjlk/wp-typia/commit/ea377bc86876e0d4eb8afbe21583a58186095015) Split built-in non-TypeScript artifact emitters into focused family and render helper modules while preserving the public scaffold artifact facade. — Thanks @imjlk!

## 0.19.1 — 2026-04-22

### Patch changes

- [b3f5346](https://github.com/imjlk/wp-typia/commit/b3f5346c22b0b1b9380db4498b51e8692880204b) Added stable machine-readable CLI error codes for structured `--format json` failures across the Node fallback and Bun runtime command surfaces. — Thanks @imjlk!
- [d5c5362](https://github.com/imjlk/wp-typia/commit/d5c536289cd391310bf7089a58de384948baf643) Add standalone `wp-typia` release assets and installers. GitHub Releases can now publish platform-specific standalone archives together with `install-wp-typia.sh` / `install-wp-typia.ps1`, and the installed CLI can resolve packaged scaffold/template support assets without requiring Bun to be preinstalled on the target machine. — Thanks @imjlk!
- [cccdd76](https://github.com/imjlk/wp-typia/commit/cccdd760553bcbb96c87b350d6814ef8778e91c1) Improved doctor scope messaging, add completion guidance, sync and dry-run help text, and missing bundled-artifact diagnostics across standalone CLI flows. — Thanks @imjlk!
- [1d1dd6e](https://github.com/imjlk/wp-typia/commit/1d1dd6ea664ec5ff7c6da65d8699ab76b8359317) Hardened interactive runtime detection, fallback cleanup behavior, and temporary wp-typia workspace lifecycle handling. — Thanks @imjlk!
- [cc55b61](https://github.com/imjlk/wp-typia/commit/cc55b61a42a02ee02020b337e10dd70d80c5caa0) Made external-template trust more explicit during scaffolding and surfaced clearer diagnostics when remote template package metadata is malformed. — Thanks @imjlk!
- [1445631](https://github.com/imjlk/wp-typia/commit/1445631721f0ebb237b8bd60f9f8cbdab5ca8e8a) Attached template-family-aware grouped scaffold variable metadata while preserving the flat string view used by rendering and external template flows. — Thanks @imjlk!

## 0.19.0 — 2026-04-21

### Minor changes

- [bd575b8](https://github.com/imjlk/wp-typia/commit/bd575b866ac7f7860ef2e25ab3a7663fc0e4a9d0) Add alternate render target scaffold support for persistence-capable dynamic blocks. `wp-typia create` and `wp-typia add block` now accept `--alternate-render-targets <email,mjml,plain-text>` for persistence scaffolds and persistence-enabled compound scaffolds, emitting shared `render-targets.php` helpers plus per-target render entry files alongside the default web render boundary. — Thanks @imjlk!

### Patch changes

- [0938059](https://github.com/imjlk/wp-typia/commit/0938059eba177cb446bd05554ba5cd0ed1a1b5b8) Unify high-frequency create/add validation paths around shared helpers so built-in `--variant` errors, `externalLayerId` composition rules, and local `--external-layer-source` path failures surface the same messages across CLI entry points. Query Loop post-type validation now mentions the original offending input, and `wp-typia add block` explains when a provided name normalizes to an empty slug instead of falling back to a generic required-field error. — Thanks @imjlk!
- [0559810](https://github.com/imjlk/wp-typia/commit/055981091f996d6693dcce323e191e1f879ae127) Improve create/add/sync CLI ergonomics for preview-first and no-install workflows. `wp-typia create --dry-run` now defaults non-interactive answers without requiring an extra `--yes`, `wp-typia sync` fails early with install guidance when local dependencies like `tsx` are missing, and `wp-typia add ... --dry-run` can preview planned workspace file updates without mutating the real workspace. — Thanks @imjlk!
- [d2d0cd6](https://github.com/imjlk/wp-typia/commit/d2d0cd61b22cf4f6086609d342d9cd9beec189f4) Polish scaffold onboarding so create-time output and generated READMEs make `wp-typia doctor` easier to discover, keep sync notes shorter, and favor the default workspace quick-start path over more specialized first-run examples. — Thanks @imjlk!
- [849c750](https://github.com/imjlk/wp-typia/commit/849c7502911954796dc1e8ae13c6369de658313b) Expose hook-friendly InnerBlocks option helpers for generated compound containers.
  
  Generated compound parents and container children now export reusable `get*InnerBlocksPropsOptions()` helpers so projects can move to `useInnerBlocksProps` without manually reconstructing preset-driven `template`, `defaultBlock`, `templateLock`, `orientation`, `directInsert`, or `renderAppender` settings. — Thanks @imjlk!
- [da4ea2c](https://github.com/imjlk/wp-typia/commit/da4ea2c40e34548c8931a48b47cf886fb76d014e) Clarify compound nested block ownership so static child constraints stay metadata-owned.
  
  Generated compound parent and nested child editors now rely on `block.json` for static `allowedBlocks`, `parent`, and `ancestor` relationships, while `children.ts` stays focused on editor-only preset behavior such as `template`, `defaultBlock`, `orientation`, `templateLock`, and `directInsert`. — Thanks @imjlk!
- [b94f058](https://github.com/imjlk/wp-typia/commit/b94f058f79a967a31052d2c33a45b201a340d28e) Clarify template capability boundaries across create/add/help/onboarding flows. Query Loop discovery now explains that it is a create-time `core/query` variation scaffold rather than an `add block` family, explicit but inapplicable flags like `--with-migration-ui` and `--query-post-type` now surface visible warnings, and workspace guidance more consistently points users at the short `--template workspace` alias. — Thanks @imjlk!
- [b177c6b](https://github.com/imjlk/wp-typia/commit/b177c6b429753e7c05714efcdc0d66be980cb1f0) Validate compound child graphs before generated nested child scaffolds write files.
  
  Generated compound child add-flow scripts can now preview the resulting nested hierarchy with `--dry-run`, emit planned writes before mutating files, and fail early when existing or requested ancestor graphs are structurally invalid. — Thanks @imjlk!
- [4eb3ad0](https://github.com/imjlk/wp-typia/commit/4eb3ad064d6fa18839b7692bcb8ff6ac04e49091) Add compound scaffold InnerBlocks presets for richer nested authoring flows.
  
  Compound create and workspace add flows now accept `--inner-blocks-preset <freeform|ordered|horizontal|locked-structure>`, generated compound container code exposes preset-backed `orientation`, `templateLock`, `defaultBlock`, and `directInsert` behavior, and scaffolded READMEs explain which nested constraints stay metadata-owned versus runtime-owned. — Thanks @imjlk!

## 0.18.0 — 2026-04-20

### Minor changes

- [677c81d](https://github.com/imjlk/wp-typia/commit/677c81d9c59e870c7ae47de01d357b6f6158e362) Expand official external template config support so variants can render richer `wp-typia` plugin and workspace scaffolds through `pluginTemplatesPath`, including workspace migration capability for rendered templates that declare `wpTypia.projectType: "workspace"`. — Thanks @imjlk!
- [79e43bd](https://github.com/imjlk/wp-typia/commit/79e43bd23a146e2aef4fdf2ebcb995ad3dad5a79) Add first-class `wp-typia add editor-plugin <name> [--slot <PluginSidebar>]` workspace scaffolding, including workspace inventory support, editor build/bootstrap wiring, doctor coverage, and generated-project smoke validation. — Thanks @imjlk!
- [7f8da16](https://github.com/imjlk/wp-typia/commit/7f8da165cc38b253e4852921c36362554861066e) Support multi-child and nested compound scaffold growth through the generated `add-compound-child` workflow. — Thanks @imjlk!

### Patch changes

- [b356b7a](https://github.com/imjlk/wp-typia/commit/b356b7abaabb995a86467fa6299edb796720a196) Add a non-mutating `wp-typia create --dry-run` plan mode that previews resolved scaffold settings and planned file output without writing to the requested target directory, with matching fallback CLI and alternate-buffer create flow support. — Thanks @imjlk!
- [aaa235e](https://github.com/imjlk/wp-typia/commit/aaa235e1e6b80001145f2332730fc86f57503735) Align scaffolded project conventions by treating `dev` as the primary generated entrypoint across first-party templates, clarifying that Query Loop scaffolds intentionally skip manual sync scripts, omitting the generated `packageManager` field for npm-based scaffolds, and removing the unused Query Loop `validator-toolkit.ts` placeholder. — Thanks @imjlk!
- [3730b51](https://github.com/imjlk/wp-typia/commit/3730b516083defed2a07d4d72307a4d3f8e1a60a) Make the Node fallback CLI print a normal human-readable `--version` line by default, add earlier create/add preflight diagnostics for mistyped built-in templates and non-empty target directories, and fail `wp-typia add block` with install guidance before workspace dependency resolution errors. — Thanks @imjlk!
- [938b9b0](https://github.com/imjlk/wp-typia/commit/938b9b08560640f76fd78e5966c9b6982c6a7fed) Add user-visible progress reporting for longer `wp-typia create` scaffold phases so fallback CLI runs and alternate-buffer create flows more clearly show template resolution, file generation, artifact seeding, finalization, and dependency installation work while scaffolding is in progress. — Thanks @imjlk!
- [fcec7f1](https://github.com/imjlk/wp-typia/commit/fcec7f1fd2dbb5716af706fb624621f73bfc9dfa) Improve human-readable `templates list` and `templates inspect` output with clearer flag capability hints, workspace alias discoverability, and logical layer summaries that do not expose raw internal template paths by default. — Thanks @imjlk!
- [65b8eb2](https://github.com/imjlk/wp-typia/commit/65b8eb2cf876eb73c8200da4fbcfd9fc30d2b5e0) Add the first-class `wp-typia add rest-resource <name>` workspace workflow so official workspace plugins can scaffold plugin-level typed REST resources with generated TypeScript contracts, validators, endpoint clients, React data hooks, PHP route starters, `sync-rest` inventory support, and matching add/doctor/help surfaces.
  
  Teach `@wp-typia/rest` endpoint execution to honor `requestLocation: "query-and-body"` so generated update clients can split query parameters and JSON bodies correctly. — Thanks @imjlk!
- Updated dependencies: block-runtime (npm)@0.5.0, rest (npm)@0.3.11

## 0.17.0 — 2026-04-19

### Minor changes

- [51d5fb2](https://github.com/imjlk/wp-typia/commit/51d5fb26ef18ead7f60d37a4f8189a57d4a15134) Add the built-in `query-loop` scaffold family so `wp-typia create --template query-loop`
  can generate a usable `core/query` variation with namespace-based identity,
  default query attributes, allowed controls, and inline starter layout. — Thanks @imjlk!
- [3e79eff](https://github.com/imjlk/wp-typia/commit/3e79eff8bd9ae3b2d5cc6785cdb00c4dc2ea6d33) Add Query Loop custom query extension seams so `wp-typia create --template query-loop`
  now seeds a dedicated `src/query-extension.ts` authoring surface for variation-
  specific query params and optional editor hook registration. — Thanks @imjlk!
- [7a2df54](https://github.com/imjlk/wp-typia/commit/7a2df54455e4e485983a02fd726f210e3bbfb965) Add Query Loop runtime parity scaffolds so `wp-typia create --template query-loop`
  now seeds `inc/query-runtime.php` hooks for frontend query mapping and editor
  preview parity alongside the variation's custom query marker. — Thanks @imjlk!
- [4a9a930](https://github.com/imjlk/wp-typia/commit/4a9a9300eef404ff03e726635bdb4a1963c0c690) Add connected Query Loop layout preset scaffolds so `wp-typia create --template query-loop`
  now seeds pattern-backed grid and list layouts alongside the inline variation fallback. — Thanks @imjlk!

## 0.16.14 — 2026-04-19

### Patch changes

- [86f9e0a](https://github.com/imjlk/wp-typia/commit/86f9e0abbfa0a84c7122e35781bb30d7e3d86122) Improve the Node-side fallback prompt UX for `wp-typia` by making numbered selections easier to reuse, redrawing choices on demand, and documenting the lighter readline prompt model relative to the Bun/OpenTUI path. — Thanks @imjlk!
- [460d86d](https://github.com/imjlk/wp-typia/commit/460d86d92fc0af94bbcb0542feb400236e9004ae) Remove the deprecated `@wp-typia/create` and `create-wp-typia` package shells from the repository, and update current docs plus publish automation to point directly at `wp-typia`, `@wp-typia/project-tools`, and `@wp-typia/block-runtime`. — Thanks @imjlk!
- [64e52b7](https://github.com/imjlk/wp-typia/commit/64e52b7e2d2b456cfd0816716b0807f93832dbaf) Split generated project smoke assertions, scaffold runtime helpers, and first-party form helpers into focused modules while keeping the existing CLI and TUI behavior stable. — Thanks @imjlk!
- Updated dependencies: block-runtime (npm)@0.4.10, rest (npm)@0.3.10

## 0.16.13 — 2026-04-19

### Patch changes

- [0653d2e](https://github.com/imjlk/wp-typia/commit/0653d2e2ce7828e289df1910ffb2818e0a61c4c0) Split scaffold onboarding into clearer quick-start, advanced sync, and first-commit guidance across the CLI completion output and generated README content. — Thanks @imjlk!
- [78a342f](https://github.com/imjlk/wp-typia/commit/78a342f00a0545d07274681f5f13be976153f986) Clarify `wp-typia doctor` output outside official workspace roots by surfacing an explicit doctor scope row, environment-only rerun guidance, and earlier invalid-workspace messaging. — Thanks @imjlk!
- [911e98b](https://github.com/imjlk/wp-typia/commit/911e98b47dfc3406940f4e000f806cb28d9d7b77) Tighten `wp-typia create` flag handling by defaulting `--yes` scaffolds to npm, rejecting persistence-only flags on non-persistence built-in templates, and surfacing built-in `--variant` misuse earlier. — Thanks @imjlk!
- [e80744c](https://github.com/imjlk/wp-typia/commit/e80744c5c193390986fec44d2061600aeb48c1a8) Wrap human-readable `wp-typia` CLI diagnostic and doctor output more readably in narrow terminals without changing structured output. — Thanks @imjlk!
- [26c9ab7](https://github.com/imjlk/wp-typia/commit/26c9ab77d6b97754998c6f9d8f524d08abf4d24d) Harden `wp-typia create` project-directory handling by warning on awkward names, rejecting `.` and `..`, and limiting the positional shortcut to unambiguous local paths. — Thanks @imjlk!

## 0.16.12 — 2026-04-18

### Patch changes

- [864f394](https://github.com/imjlk/wp-typia/commit/864f3948f02ee4caeaad201818de87a5313470fd) Split template source normalization external loading and remote subset helpers into focused runtime modules without changing normalized template output. — Thanks @imjlk!
- [f7a19e3](https://github.com/imjlk/wp-typia/commit/f7a19e3c7ba3d692f40e85d797b261e8660682fc) Split migration project workspace state and config helpers into focused runtime modules without changing migration behavior. — Thanks @imjlk!
- [391b5c6](https://github.com/imjlk/wp-typia/commit/391b5c6966c156a5515098dabc1ebc4d5e982b14) Refactor scaffold runtime internals to reuse dedicated identifier and document helper modules without changing generated project output. — Thanks @imjlk!
- [b149033](https://github.com/imjlk/wp-typia/commit/b149033c23dbeec0cef8cc8bc513b7fca018962c) Split migration diff rename and transform helpers into focused runtime modules without changing diff output. — Thanks @imjlk!
- [86bd02b](https://github.com/imjlk/wp-typia/commit/86bd02bc489e121a03fc8b9b31b2f3fc8375067c) Refactor the migration runtime into clearer planning, render, and generated-artifact helper modules without changing the CLI contract. — Thanks @imjlk!
- [bbad89d](https://github.com/imjlk/wp-typia/commit/bbad89d4e810c01aed31ae413b67819be1352270) Split compound built-in code template helpers into focused parent, child, and persistence modules while preserving generated scaffold output. — Thanks @imjlk!
- [67ea3f3](https://github.com/imjlk/wp-typia/commit/67ea3f332e5811ba8d61dcbb55c881ceb623ccb9) Split migration project layout discovery and path helpers into focused runtime modules while preserving migration behavior. — Thanks @imjlk!
- [f0ffb00](https://github.com/imjlk/wp-typia/commit/f0ffb00680078b0585fd3fb9211b114ff7f0febb) Split doctor environment/template checks and workspace checks into focused runtime modules without changing doctor output. — Thanks @imjlk!
- [1206a2d](https://github.com/imjlk/wp-typia/commit/1206a2de2d7c74dc3aa365a13477da68a3e6d1a0) Refactored the built-in block code template source into family-oriented modules
  while preserving scaffolded output, and added explicit code artifact hash
  coverage to catch refactor-only drift. — Thanks @imjlk!
- [42b8610](https://github.com/imjlk/wp-typia/commit/42b86105affeb18e3d0dc9198d02f224bfa453ad) Split `cli-add-block` config generation and legacy validator repair into focused runtime helpers while preserving existing workspace add-block behavior. — Thanks @imjlk!
- [03f5776](https://github.com/imjlk/wp-typia/commit/03f5776087b450cc376c7f15a2dac63017224882) Split workspace add pattern and binding-source helpers into a focused runtime module without changing the existing CLI surface. — Thanks @imjlk!
- [223cd95](https://github.com/imjlk/wp-typia/commit/223cd950ae443d2c27692df1cd801a970bfeadbe) Split built-in block artifact document emitters and attribute spec tables into focused runtime helper modules while preserving generated output. — Thanks @imjlk!
- [4c118ee](https://github.com/imjlk/wp-typia/commit/4c118ee9844e247c3d7f9ad5d61e645628411b49) Split scaffold bootstrap and package-manager normalization helpers into focused runtime modules without changing generated project behavior. — Thanks @imjlk!
- [93fd61b](https://github.com/imjlk/wp-typia/commit/93fd61b0e1965b26a08d483dca4b18b1e8c0c729) Split built-in block artifact type-source emitters into a focused helper module without changing generated scaffold output. — Thanks @imjlk!
- [2f8fca3](https://github.com/imjlk/wp-typia/commit/2f8fca365300d5e1353986dbec83aecfcbdd9b6f) Split built-in block artifact document and attribute helpers into a focused runtime module without changing generated artifact output. — Thanks @imjlk!
- [5b71cdc](https://github.com/imjlk/wp-typia/commit/5b71cdced704a0b1f2dcb030c4cf7a8c2c74481f) Refresh the hosted docs site, expand TypeDoc and TSDoc coverage for core plus advanced public surfaces, and document the latest public facade boundaries without changing runtime behavior. — Thanks @imjlk!
- Updated dependencies: api-client (npm)@0.4.5, block-runtime (npm)@0.4.9, rest (npm)@0.3.9

## 0.16.11 — 2026-04-16

### Patch changes

- Updated dependencies: block-types (npm)@0.2.4, rest (npm)@0.3.8

## 0.16.10 — 2026-04-15

### Patch changes

- [1c9916a](https://github.com/imjlk/wp-typia/commit/1c9916aa50c7e80590b35a7691b9f5fc0537ea60) Fixed published scaffold outputs so generated basic, persistence, and compound block registration files no longer rely on `registerBlockType<T>()` generic calls that break against the current published `@wordpress/blocks` type surface. Hardened the packed publish-install smoke to verify wrapper exports and to typecheck generated basic and compound scaffolds, including the compound `add-compound-child` path, against packed local release tarballs before publish. — Thanks @imjlk!
- [e943cc1](https://github.com/imjlk/wp-typia/commit/e943cc1445ab16d14ad215a1851cd94f8fc3342a) Refactored the built-in block artifact emitter so template attribute definitions are driven by shared declarative spec tables while preserving the generated `block.json`, `typia.manifest.json`, and TypeScript outputs. Added explicit artifact summary equivalence coverage to guard against refactor-only output drift across the built-in template families. — Thanks @imjlk!
- Updated dependencies: block-types (npm)@0.2.3

## 0.16.9 — 2026-04-15

### Patch changes

- [58b9481](https://github.com/imjlk/wp-typia/commit/58b9481152c9171c47354942ef38367ea591ed84) Emit typed wrapper modules for generated `block.json` and `typia.manifest.json` artifacts so built-in scaffolds, migration UI, and reference examples consume `block-metadata.ts`, `manifest-document.ts`, and `manifest-defaults-document.ts` instead of local cast sites. — Thanks @imjlk!
- [0eefbc4](https://github.com/imjlk/wp-typia/commit/0eefbc4fc8459c18bc34cd0cf86911703e5fc76c) Keep migration registry generation validating the current manifest even when retrofitted projects import a local `manifest-document.ts` wrapper, so malformed or stale wrappers still fail fast during migration setup. — Thanks @imjlk!
- [a9803c7](https://github.com/imjlk/wp-typia/commit/a9803c7c7e1adb82eeb9ede485b1ccce9c8e2849) Upgrade official workspace binding-source scaffolds from placeholder-only files to a field-keyed starter contract with named PHP helpers, matching editor starter values, and clearer generated guidance. — Thanks @imjlk!
- [eb0cbda](https://github.com/imjlk/wp-typia/commit/eb0cbdaf7980a89cac6a62bce0575a505972457e) Harden template rendering internals by removing global Mustache escape mutation, centralizing template traversal behind explicit rendering semantics, and stabilizing block-generation fingerprints with deterministic JSON serialization. — Thanks @imjlk!
- [9952e4f](https://github.com/imjlk/wp-typia/commit/9952e4f4669dbc6e859906807ef872f9306d3367) Export validated JSON artifact helpers for scaffold `block.json` and `typia.manifest.json` boundaries, and update generated projects, examples, migration UI, and CLI tooling to prefer those runtime validators over raw `as` casts. — Thanks @imjlk!
- [058d7ee](https://github.com/imjlk/wp-typia/commit/058d7eeff79891e1b778716b5d24ea5100d89f46) Parameterize scaffold repository placeholder rewrites so generated projects can inherit a fork-aware `owner/repo` reference from runtime package metadata or an explicit `repositoryReference` override instead of hardcoding `imjlk/wp-typia`. — Thanks @imjlk!
- [717eb42](https://github.com/imjlk/wp-typia/commit/717eb42f0cd57549b244c3593d531edad3481f05) Unify human-readable CLI diagnostics across create, add, migrate, and doctor. — Thanks @imjlk!
- [63657e2](https://github.com/imjlk/wp-typia/commit/63657e2182b5754aff7d40fc6218a247567c48a7) Own the generated block registration TypeScript surface in `@wp-typia/block-types`, and update scaffolds and reference examples to prefer the local registration facade over direct `@wordpress/blocks` type imports. — Thanks @imjlk!
- [86f0808](https://github.com/imjlk/wp-typia/commit/86f08083ccb0b6a6299c62404bb2d3cd5dc71572) Expose built-in external template layer composition through the canonical `wp-typia create` and `wp-typia add block` CLI flags, including explicit layer id selection for multi-layer packages. — Thanks @imjlk!
- [6643974](https://github.com/imjlk/wp-typia/commit/664397436a16292a1430e31d0f22969291033ef4) Move built-in TS and TSX emitter bodies into a dedicated template module with readable multi-line source, and derive block artifact metadata from a shared declarative attribute spec so scaffold definitions stay easier to review and extend without changing emitted output. — Thanks @imjlk!
- [188bbc7](https://github.com/imjlk/wp-typia/commit/188bbc771f881046613e72eed334bd24741359da) Add interactive external layer selection for built-in create and add-block CLI flows when a package exposes multiple public layer roots, while keeping non-interactive and programmatic calls explicit. — Thanks @imjlk!
- [6f20191](https://github.com/imjlk/wp-typia/commit/6f201910690e05b1237dcf8fdf6b2ebb93f98fed) Tighten scaffold/runtime helper generics so registration metadata, nested migration path helpers, and external template render views preserve more caller type information while removing raw scaffold metadata casts from generated and example block registration code. — Thanks @imjlk!
- Updated dependencies: block-runtime (npm)@0.4.8, block-types (npm)@0.2.2

## 0.16.8 — 2026-04-13

### Patch changes

- [198021b](https://github.com/imjlk/wp-typia/commit/198021b27c78065c3c82ac3523e909eacd3f80d1) Add a public non-mutating block generator inspection contract around `BlockGeneratorService`. — Thanks @imjlk!
- [a620f1a](https://github.com/imjlk/wp-typia/commit/a620f1a1470ffd028b5e2efe81ae85a5d01411fe) Implement external template-layer composition manifests and `extends` resolution on top of the built-in shared scaffold model.
  
  Programmatic built-in scaffold flows can now accept an external layer package through `externalLayerSource` and optional `externalLayerId`, while preserving built-in emitter ownership and explicit protected-path conflict errors. — Thanks @imjlk!

## 0.16.7 — 2026-04-13

### Patch changes

- [a9e4a8d](https://github.com/imjlk/wp-typia/commit/a9e4a8dfb9c67fdb0b53e754dfa0bcb87794ca8a) Split the `cli-add` implementation into focused runtime modules and replace the
  readline prompt retry recursion with iterative control flow so repeated invalid
  input stays stable during long-running interactive CLI sessions. — Thanks @imjlk!
- [e58b434](https://github.com/imjlk/wp-typia/commit/e58b434bee5b5149aa3b1593f6884d06c38ed957) Refresh the repository formatting/toolchain baseline by adopting Prettier 3 in
  the root policy layer, making `format:check` a first-class CI gate, and aligning
  built-in scaffold package manifests on the same formatter version so generated
  projects no longer carry stale Prettier 2.x pins. — Thanks @imjlk!
- [6d4bee7](https://github.com/imjlk/wp-typia/commit/6d4bee76f55c1cab40d0d0b4f25a157e17aef7cb) Deduplicate the remaining shared manifest and migration contract types behind
  `@wp-typia/block-runtime/migration-types`, centralize the official workspace
  template package constant, and align built-in scaffold `Edit` emitters on the
  shared `BlockEditProps` typing convention. — Thanks @imjlk!
- [9be75e4](https://github.com/imjlk/wp-typia/commit/9be75e44b5c46ed17ae11e02fe57ebeff2a1db50) Document and validate the monorepo package manifest policy, align repository engine baselines, and remove stale `react-devtools-core` and `ws` devDependencies from `@wp-typia/project-tools`. — Thanks @imjlk!
- Updated dependencies: api-client (npm)@0.4.4, block-runtime (npm)@0.4.7, rest (npm)@0.3.7

## 0.16.6 — 2026-04-12

### Patch changes

- Updated dependencies: api-client (npm)@0.4.3, block-runtime (npm)@0.4.6, rest (npm)@0.3.6

## 0.16.5 — 2026-04-12

### Patch changes

- [7b9a136](https://github.com/imjlk/wp-typia/commit/7b9a136394233b8f894ad4155b8d4ed4de636cc3) Make built-in scaffold styles and block-local render.php emitter-owned, remove the remaining built-in non-TS Mustache sources, and document the narrowed Mustache ownership split. — Thanks @imjlk!

## 0.16.4 — 2026-04-12

### Patch changes

- [1bcbaad](https://github.com/imjlk/wp-typia/commit/1bcbaadde08c1f9b38cf0fc0770dfd4c1c4a794f) Trim the default interactivity scaffold down to the runtime surface it actually uses by removing dead context fields, unbound actions, unused editor attributes like `uniqueId` and `autoPlayInterval`, and the unused `interactiveMode: "auto"` scaffold option. — Thanks @imjlk!
- [d963e91](https://github.com/imjlk/wp-typia/commit/d963e91309f8a0f07192508b67271cfb98fb232e) Add a Phase 1 typed block generation boundary to `@wp-typia/project-tools` via `BlockSpec` and `BlockGeneratorService`, while keeping built-in scaffold file bodies on their current Mustache rendering path. — Thanks @imjlk!
- [9d60ecf](https://github.com/imjlk/wp-typia/commit/9d60ecf03431b281fb804d48b753ab5b5641051f) Remove built-in scaffold `types.ts.mustache` and `block.json.mustache` files now that structural artifacts are emitter-owned, keep the generator contract documented as “template bodies from Mustache, structural files from emitters”, and add guard tests so built-in template trees cannot regress back to shipping stale structural Mustache sources. — Thanks @imjlk!
- [f31b84b](https://github.com/imjlk/wp-typia/commit/f31b84be3bb4eea2583a610e4c96039f62fa290e) Move built-in scaffold `types.ts` and `block.json` generation onto the typed Phase 2 emitter path behind `BlockGeneratorService`, reuse the same structural artifact model for starter manifests, and document the new ownership split where structural files are emitter-owned while the remaining built-in scaffold files still come from Mustache templates. — Thanks @imjlk!
- [4ed3170](https://github.com/imjlk/wp-typia/commit/4ed31709b87ecc0f3fb7bd1524d40700cac44c82) Make built-in scaffold TS/TSX bodies emitter-owned alongside structural files, remove stale built-in TS/TSX Mustache sources, and document the narrowed Mustache ownership split. — Thanks @imjlk!

## 0.16.3 — 2026-04-12

### Patch changes

- [93576a1](https://github.com/imjlk/wp-typia/commit/93576a118a3dfa355391eefea05b95e3337b153a) Fix generated interactivity scaffolds so their WordPress Interactivity context is typed through explicit `getContext<T>()` imports, and restore GitHub Pages publishing by deploying a real static docs site artifact from CI. — Thanks @imjlk!

## 0.16.2 — 2026-04-12

### Patch changes

- [e9901fa](https://github.com/imjlk/wp-typia/commit/e9901fa3c6b461b7b4c112cba20cc4e5e3654a99) Deduplicate schema-core behind the block-runtime implementation owner while keeping the project-tools import path stable, run project-tools regression tests on pull requests while keeping coverage uploads on main, and refresh workflow actions to reduce wall-clock time and remove Node 20 runtime warnings. — Thanks @imjlk!
- [18b51b2](https://github.com/imjlk/wp-typia/commit/18b51b2d450c36b7943cb83ac6f33682d645d7cf) Fix the published CLI create flow so it no longer eagerly loads project-tools runtime modules that drag in TypeScript during startup, and align the CLI React dependency range with Bunli's current React peer floor to avoid duplicate-React crashes in interactive `wp-typia create`. — Thanks @imjlk!
- Updated dependencies: block-runtime (npm)@0.4.5

## 0.16.1 — 2026-04-11

### Patch changes

- [3dd1c99](https://github.com/imjlk/wp-typia/commit/3dd1c99df1aa69cd11563861adf9b75f5ec5be71) Fix generated interactivity scaffolds to emit valid `data-wp-class--is-active` directives for animation state toggling. — Thanks @imjlk!
- [548c95b](https://github.com/imjlk/wp-typia/commit/548c95b07b97b8e4264af94651c5d9dea9974c8b) Fix `wp-typia create --template workspace` to normalize the shorthand alias before npm template resolution. — Thanks @imjlk!
- [f3ad2ae](https://github.com/imjlk/wp-typia/commit/f3ad2ae8a94f5db626e080c9972e4749e03a1927) Align persistence and compound scaffold validator and inspector conventions, including generated storage-mode labels and compound add-child validator wiring. — Thanks @imjlk!
- [024bab0](https://github.com/imjlk/wp-typia/commit/024bab003d1e20a2248c08ffe772cf7875ae0acb) Fix persistence scaffold regressions in authenticated bootstrap typing and generated PHP storage-mode handling. — Thanks @imjlk!
- Updated dependencies: block-runtime (npm)@0.4.4

## 0.16.0 — 2026-04-10

### Minor changes

- [1470cc5](https://github.com/imjlk/wp-typia/commit/1470cc5ed02064e616292faa1e38765ce80b7da0) Add a unified `sync` entrypoint for generated projects and the `wp-typia sync`
  CLI, and make `sync-rest` fail fast when type-derived metadata artifacts are
  stale or missing. — Thanks @imjlk!

## 0.15.4 — 2026-04-10

### Patch changes

- [c935242](https://github.com/imjlk/wp-typia/commit/c9352422b12ad7168425125c39932381a57e56dc) Avoid duplicating existing `typia` imports when `wp-typia add block --template compound`
  repairs legacy compound validator files inside older workspaces. — Thanks @imjlk!

## 0.15.3 — 2026-04-10

### Patch changes

- [4a02664](https://github.com/imjlk/wp-typia/commit/4a026642692b6b101d454bd14c70d0b5c28b900e) Fix generated-project Typia/Webpack compatibility by moving generic Typia
  factory calls out of the shared validator helper, adding a fail-fast supported
  toolchain guard around the Webpack integration, and covering the path with
  generated-project build smoke tests. — Thanks @imjlk!
- Updated dependencies: block-runtime (npm)@0.4.3

## 0.15.2 — 2026-04-09

### Patch changes

- [ab7d1c9](https://github.com/imjlk/wp-typia/commit/ab7d1c9afaf4039b5053991ca9fe88cabcd46a13) Publish shared API client utilities and runtime primitives from `@wp-typia/api-client`, reuse them across rest and runtime packages, and align active package Bun minimums with `1.3.11`. — Thanks @imjlk!
- [0cc5a61](https://github.com/imjlk/wp-typia/commit/0cc5a61bb50bc0fd871645b6dad29b01bb66950b) Make block metadata helpers live in `@wp-typia/block-runtime` as the single source of truth and have `@wp-typia/project-tools` re-export the identical runtime modules instead of carrying duplicate copies. — Thanks @imjlk!
- Updated dependencies: api-client (npm)@0.4.2, block-runtime (npm)@0.4.2, block-types (npm)@0.2.1, rest (npm)@0.3.5

## 0.15.1 — 2026-04-09

### Patch changes

- [70137df](https://github.com/imjlk/wp-typia/commit/70137df4e131872e1d01b2d883e9fc890a42a673) Fix scaffold DX regressions by seeding persistence REST artifacts during create, restoring interactivity editor styles, exposing the official workspace template in `templates`, and making compound child scaffolds read live parent metadata. — Thanks @imjlk!

## 0.15.0 — 2026-04-09

### Minor changes

- [e4610ff](https://github.com/imjlk/wp-typia/commit/e4610ffe8201d47f2de6c03a41a89fb4c63fcebc) Add dedicated static-safe `/bootstrap` endpoints for persistence scaffolds and align generated runtime flow around fresh session-only write access hydration. — Thanks @imjlk!

## 0.14.0 — 2026-04-09

### Minor changes

- [6c0af4a](https://github.com/imjlk/wp-typia/commit/6c0af4af622d18435ef4a03d3a1c4928d6c55db6) Add a generated `src/transport.ts` seam for persistence scaffolds so editor and frontend runtime calls can be redirected to contract-compatible proxies or BFFs without rewriting generated API glue. — Thanks @imjlk!

## 0.13.4 — 2026-04-09

### Patch changes

- [fb2f09a](https://github.com/imjlk/wp-typia/commit/fb2f09ad62cf8c789f22111db110ea9dffef2504) Polish the basic scaffold and CLI regression surface by adding a static `render.php` placeholder to the basic template, avoiding duplicate wrapper CSS class segments when the namespace matches the slug, and locking `wp-typia --version` behavior with an explicit regression test. — Thanks @imjlk!

## 0.13.3 — 2026-04-09

### Patch changes

- Updated dependencies: rest (npm)@0.3.4

## 0.13.2 — 2026-04-09

### Patch changes

- Updated dependencies: rest (npm)@0.3.3

## 0.13.1 — 2026-04-09

### Patch changes

- Updated dependencies: rest (npm)@0.3.2

## 0.13.0 — 2026-04-08

### Minor changes

- [ebdb173](https://github.com/imjlk/wp-typia/commit/ebdb1739010f335b14d8be1ace016920193278a1) Add the first-class `wp-typia add hooked-block <block-slug> --anchor <anchor-block-name> --position <before|after|firstChild|lastChild>` workflow with `block.json` `blockHooks` patching, root doctor validation, generated-project smoke coverage, and updated CLI/workspace docs. — Thanks @imjlk!
- [1d12a52](https://github.com/imjlk/wp-typia/commit/1d12a52efc0f7215b130257cfe1f010a963cf232) Add the first-class `wp-typia add binding-source <name>` workspace workflow with
  inventory entries, shared PHP/editor bootstrap wiring, workspace doctor checks,
  and generated-project smoke coverage for binding-source builds. — Thanks @imjlk!

## 0.12.0 — 2026-04-08

### Minor changes

- [99bd9dc](https://github.com/imjlk/wp-typia/commit/99bd9dcb4f5a61fa8af8baf861e85bde5c8b8b2a) Polish workspace-aware diagnostics by extending root `wp-typia doctor` with
  workspace package metadata, block convention, generated artifact, and collection
  import checks, while keeping deep migration validation under
  `wp-typia migrate doctor --all` with explicit workspace target-alignment
  verification. — Thanks @imjlk!
- [76351a1](https://github.com/imjlk/wp-typia/commit/76351a1c0cc9ea247473d080cf39723687078270) Add first-class workspace variation and pattern workflows, extend `wp-typia doctor`
  with lightweight workspace-aware diagnostics, and update the official workspace
  template to track `BLOCKS`, `VARIATIONS`, and `PATTERNS` through a single
  inventory. — Thanks @imjlk!

### Patch changes

- [9f38901](https://github.com/imjlk/wp-typia/commit/9f389017463f3b566e59095f45f8c9ddfdcd1067) Split project orchestration out of `@wp-typia/create` into the new
  `@wp-typia/project-tools` package, rewire `wp-typia` to consume the new
  programmatic surface, and retire `@wp-typia/create` to a deprecated legacy
  package shell. — Thanks @imjlk!
- Updated dependencies: block-runtime (npm)@0.4.0

