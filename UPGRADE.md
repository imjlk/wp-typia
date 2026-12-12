# Upgrade Guide

Use this document for high-signal `wp-typia` upgrade notes that are easy to miss
if you only skim package changelogs.

## What this guide covers

- command or package role changes that affect maintainer workflows
- scaffold/runtime defaults that may change how generated projects are operated
- deprecations that need a migration step

It does not replace per-package `CHANGELOG.md` files.

## Recent upgrade checkpoints

### WordPress 7.2 scaffold target and Interactivity API migration

New scaffolds write `Tested up to: 7.2`. Use `--wp-version` with `6.9`, `7.0`,
or `7.1` to select an earlier target. The `Requires at least` header follows
the minimum WordPress version of the selected features. The scheduled test matrix
exercises the example plugins on the stable release and 7.2 RC3.
[WordPress 7.2 RC3](https://wordpress.org/news/2026/11/wordpress-7-2-release-candidate-3/)

Earlier persistence and compound scaffolds may emit `data-wp-run--mounted` in
PHP render templates and their attribute allowlists. Use `data-wp-run` for a
single callback, or `data-wp-run---mounted` when the element needs a unique
directive ID. Apply the same three-hyphen ID syntax to other lifecycle and
event directives with legacy IDs. For example, rename `data-wp-on--click--save`
to `data-wp-on--click---save`. WordPress 7.2 also removes `data-wp-ignore` and
negation of action or callback functions in directive values. Use derived state
for a value that needs negating. Review existing render templates and run
`wp-typia doctor --wp-version-check` to review compatibility headers before
marking the workspace tested with 7.2.
[Interactivity API changes in WordPress 7.2](https://make.wordpress.org/core/2026/11/17/changes-to-the-interactivity-api-in-wordpress-7-2/)

Workspace `doctor` already includes always-iframed editor checks. Those
iframe/API v3 warnings cover `block.json` `apiVersion` 3, registered block
styles, direct `window`/`document`/`parent`/`top` access, and missing
`useBlockProps` or `useInnerBlocksProps` wrappers. They do not depend on
the selected WordPress target.

### Existing migration rules from wp-typia 0.29.4

In 0.30.0, `migrate doctor` reports missing current manifests without running
project scripts. Run `npm run sync-types` yourself if a current manifest is
missing. Keep the released snapshots unchanged.

Before editing your types, save your work in Git and run
`npx wp-typia@0.30.0 migrate upgrade-rules --all --format text`. Review the
proposed changes to the rule imports, manifest wrappers and fixture cases.
Missing JSON import attributes can cause `ERR_IMPORT_ATTRIBUTE_MISSING`
during verification even after refreshing the generated registry.

Compare `src/migrations/helpers.ts` and `webpack.config.js` with a new project
using the same template. Merge your customizations and check that the plugin
build excludes `migrations/versions/`. The preview leaves those two files
alone. Follow the [review and verification steps](apps/docs/src/content/docs/guides/migrations.md#upgrade-older-rules-and-fixtures)
before starting another block version.

### Node.js 24, TypeScript 7, typia 15, and ttsc 0.38

Published packages and newly generated projects now require Node.js 24 or
newer. Upgrade local development, CI, and deployment runtimes before updating
the package family.

Generated TypeScript workflows now use `ttsc` and `ttsx`:

- replace direct `tsc`, `tspc`, and `ts-patch` build or typecheck commands with
  `ttsc`
- replace transform-dependent `tsx` commands with `ttsx`
- upgrade `typia` to 15.5 and use matching `ttsc` and `@ttsc/unplugin` 0.38 for Webpack
- remove `@typia/unplugin`, `ts-patch`, and other superseded transformer wiring

Typia has counted Unicode code points since 14.x for `MinLength` and `MaxLength`. Generated
PHP validators, migration checks, and generated example values use the same
definition. A Korean character or an emoji counts as one; combining marks count
separately. Regenerate validators with the managed sync command when upgrading.
Upgrade typia together with block-runtime to use the matching Webpack preflight.

`wp-typia init` previews the retrofit adoption plan and does not write files.
`wp-typia init --apply` removes the obsolete `@typia/unplugin` dependency and
migrates standard `webpack.config.*` imports to `@ttsc/unplugin/webpack` on
supported retrofit layouts. Unsupported layouts and project-owned lint configs
stop the write. See
[Retrofitting an Existing Project](https://imjlk.github.io/wp-typia/guides/retrofit-init/).
New and retrofitted projects pin `@ttsc/lint@0.38.1` and run the generated
`scripts/apply-ttsc-lint-compat.mjs` install hook until an unpatched upstream
release passes the mapped/`infer` formatter regression. The hook affects only
the development compiler plugin; it is not a WordPress runtime dependency.

Generated project code checks now use one explicit combined workflow:

- use `check:code` for sync validation and `ttsc check --noEmit`
- use `check` to add Stylelint plus JavaScript and non-code Prettier validation
- remove the old `lint`, `lint:ts`, `lint:js`, `lint:css`, `typecheck`, and
  `format:check` scaffold aliases
- set `allowJs: true` and include JavaScript, JSX, CJS, and MJS so the same ttsc
  WordPress preset checks JavaScript and TypeScript code
- name the contributor configuration `lint.config.mts` in CommonJS projects

Generated lint configs leave ttsc format diagnostics disabled during checks.
`ttsc format` remains the TypeScript write path, Prettier gates JavaScript and
non-code formatting, and `ttsc check --noEmit` owns compiler and lint
diagnostics.

The combined code gate can report both compiler and lint diagnostics. It is not
exposed under a lint-only alias because `ttsc` intentionally does not provide a
lint-only command. Style diagnostics remain available separately through
`check:style`.

TypeScript 7 does not expose the JavaScript Compiler API. Custom tooling that
imports `typescript` at runtime should use the isolated
`@typescript/typescript6` compatibility package instead.

### CLI shape moved to explicit `create` and `add` commands

Recent releases standardized the CLI around explicit top-level verbs:

- `wp-typia create <project-dir>`
- `wp-typia add <kind> ...`
- `wp-typia migrate <subcommand>`

Compatibility aliases still exist in some places, but maintainers should update
docs, shell scripts, and CI examples to use the explicit command group shape.

### Workspace flow is now an official external template

Multi-block plugin workflows now live behind the official external workspace
template package instead of the built-in template list:

- `@wp-typia/create-workspace-template`

Use that template when you want a plugin workspace that can grow via:

- `wp-typia add block`
- `wp-typia add variation`
- `wp-typia add pattern`
- `wp-typia add binding-source`
- `wp-typia add hooked-block`

If you only need a single block scaffold, stay on the built-in templates.

### Canonical runtime/import surfaces were narrowed

The current package-role split is:

- `wp-typia` owns the CLI
- `@wp-typia/project-tools` owns programmatic scaffold/migrate/doctor helpers
- `@wp-typia/block-runtime/*` owns generated-project runtime helpers

Generated projects and examples should import runtime helpers from
`@wp-typia/block-runtime/*`, not local copied helpers or deprecated compatibility
paths.

### Removed package shells should not be used for new installs

These historical package names are no longer kept in-repo and should not be
used for new installs:

- `@wp-typia/create`
- `create-wp-typia`

Use these packages instead:

- `wp-typia`
- `@wp-typia/create-workspace-template` for empty workspaces

## Upgrade checklist

When upgrading maintainers or generated project docs, verify:

1. CLI examples use `wp-typia create`, `add`, and `migrate`.
2. Multi-block plugin guidance points to the workspace template package.
3. Runtime helper imports use `@wp-typia/block-runtime/*`.
4. Removed package shells are not suggested for new installs.
5. Local, CI, and deployment runtimes use Node.js 24 or newer.
6. Generated TypeScript commands use `ttsc`/`ttsx` 0.38 with typia 15.
7. Release/process changes still match [`CONTRIBUTING.md`](./CONTRIBUTING.md).
