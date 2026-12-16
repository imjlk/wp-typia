# `wp-typia`

Will a hidden notice stay hidden after you rename `isVisible` to `show`?
The editor can accept the HTML while a stored attribute falls back to a
new default. [Check an old draft in WordPress Playground](https://imjlk.github.io/wp-typia/guides/check-saved-posts/).

Define attributes in TypeScript. `wp-typia` generates WordPress metadata
and validators, then Gutenberg deprecations, migration rules and test cases
when the attributes change. Review the mapping and the expected values
before releasing the new block.

## Start with a block

Use Node.js 24 or later. This creates a block with a v1 snapshot.

```bash
npx wp-typia create my-block --template basic --with-migration-ui --package-manager npm --yes
cd my-block
# Rename isVisible to show in src/types.ts, src/edit.tsx and src/save.tsx.
npm run migration:release -- --migration-version v2
npm run migration:doctor -- --strict
npm run migration:verify -- --deprecations --strict
```

If a rule needs review, the release stops after writing the snapshot.
[Review the rule and verify the result](https://imjlk.github.io/wp-typia/tutorials/migration-tutorial/#step-4-review-the-rule).
In CLI 0.33.0, `--strict` catches unapproved removals and missing expectations.
`--deprecations` exercises the generated callbacks in Node.js. Edit the body
of a v1 draft in WordPress, save it and reopen it to check the saved HTML.

When you prepare v3, run `npm run sync` and
`npx wp-typia migrate preview-reuse --all --to-migration-version v3`.
[Compare earlier decisions](https://imjlk.github.io/wp-typia/guides/migrations/#preview-earlier-decisions)
without running old rules or changing files.

From 0.31.0 you can also pass this package to WordPress Create Block.

```bash
npx @wordpress/create-block@5.3.0 typed-notice --template wp-typia
cd typed-notice
npm run migration:doctor
```

The first build snapshots v1. The plugin README walks through renaming a
saved field and checking that a hidden notice stays hidden.

Already using `@wordpress/create-block`? Run `npx wp-typia init` in the plugin
directory to preview the changes. [Compare the workflows](https://imjlk.github.io/wp-typia/guides/create-block/)
and check [runtime compatibility](https://imjlk.github.io/wp-typia/reference/compatibility/).

## Build a banner from JSON

Save the [sample spec](https://github.com/imjlk/wp-typia/blob/main/examples/promo-banner.block.spec.json)
as `promo-banner.block.spec.json`. With CLI 0.33.0 or later, try the block locally.

```bash
npx wp-typia create --from-spec promo-banner.block.spec.json --with-migration-ui --package-manager npm --yes
cd promo-banner
npm run preview
```

Stop the preview with Ctrl+C. Run `npm run plugin-zip` for an installable ZIP
or `npm run preview:share` to prepare a local Playground bundle for a reviewer.

## Work with a local coding agent

Start [the stdio server](https://imjlk.github.io/wp-typia/reference/mcp-tools/)
with `wp-typia mcp serve --root /absolute/path/to/plugins`. Pick a trusted
folder. Code checks, builds and migration verification run project code.
Review the proposed fields and saved-value changes before applying edits.
With `--format json`, show `error.userMessage` and `error.nextAction` to the
owner. Branch on `error.code` in scripts.

## More ways to start

- `npx wp-typia create my-block`
- `bunx wp-typia create my-block`
- `curl -fsSL https://github.com/imjlk/wp-typia/releases/latest/download/install-wp-typia.sh | sh`
- `npx wp-typia create my-plugin --template workspace`
- `npx wp-typia create my-plugin --template workspace --profile plugin-qa`
- `npx wp-typia create my-books --template query-loop --query-post-type book`

The npm CLI runs on Node.js alone, so the package declares only Node.js and
npm engines. Repository development uses Bun 1.4.5 or later.

Generated scaffolds default to WordPress 7.2 in their `Tested up to` plugin
headers. Pass `--wp-version` with `6.9`, `7.0`, or `7.1` to select an earlier
target. The `Requires at least` header follows the minimum version of the
selected features. Use
`wp-typia doctor --wp-version-check` to validate workspace headers against
generated block, ability, and AI feature metadata.

Extend an existing workspace with:

- `wp-typia add block counter-card --template basic`
- `wp-typia add integration-env local-smoke --wp-env --release-zip --service docker-compose`
- `wp-typia add style callout-emphasis --block counter-card`
- `wp-typia add transform quote-to-counter --from core/quote --to counter-card`
- `wp-typia add binding-source hero-data`
- `wp-typia add binding-source hero-data --block counter-card --attribute headline`
- `wp-typia add rest-resource snapshots --namespace my-plugin/v1 --methods list,read,create`
- `wp-typia add rest-resource snapshots --namespace my-plugin/v1 --methods read,update --route-pattern '/snapshots/(?P<id>[\d]+)' --permission-callback my_plugin_can_manage_snapshots`
- `wp-typia add rest-resource external-record --manual --namespace legacy/v1 --method GET --auth authenticated --path '/records/(?P<id>[\d]+)'`
- `wp-typia add rest-resource integration-settings --manual --namespace my-plugin/v1 --method POST --secret-field apiKey`
- `wp-typia add post-meta integration-state --post-type post --type IntegrationStateMeta`
- `wp-typia add ability review-workflow`
- `wp-typia add ability review-workflow --category editorial --public`
- `wp-typia add ai-feature brief-suggestions --namespace my-plugin/v1`
- `wp-typia add editor-plugin review-workflow --slot sidebar`
- `wp-typia add editor-plugin seo-notes --slot document-setting-panel`
- `wp-typia add hooked-block counter-card --anchor core/post-content --position after`

`wp-typia <project-dir>` remains available as a backward-compatible alias to
`wp-typia create <project-dir>` when `<project-dir>` is the only positional
argument.

Configuration files:

- `wp-typia` loads `~/.config/wp-typia/config.json`, `.wp-typiarc`, `.wp-typiarc.json`, then `package.json#wp-typia`; later sources override earlier sources
- `--config <path>` is an explicit override loaded after the default sources, relative to the current working directory unless absolute
- config files use a strict schema: unknown keys are errors rather than warnings or stripped values, so typos fail near the source config file
- object values are deep-merged, while arrays such as `mcp.schemaSources` replace earlier arrays instead of concatenating
- projects can declare block API compatibility intent with `wordpress.minVersion`, `wordpress.testedVersions`, `compatibility.strict`, and `compatibility.allowUnknownFutureKeys`; future Supports, Variations, and Bindings helpers use those values for version-aware diagnostics

Use the [CLI reference](https://imjlk.github.io/wp-typia/reference/cli/) or
`@wp-typia/project-tools` for integrations. [Standalone downloads](https://github.com/imjlk/wp-typia/releases/latest)
include checksums and installers for macOS, Linux and Windows.

Maintainers: see [`docs/gunshi-runtime-contract.md`](https://imjlk.github.io/wp-typia/maintainers/gunshi-runtime-contract/)
for the Gunshi runtime contract.

Project meta docs:

- [Upgrade Guide](https://github.com/imjlk/wp-typia/blob/main/UPGRADE.md)
- [License](https://github.com/imjlk/wp-typia/blob/main/LICENSE)
- [Security Policy](https://github.com/imjlk/wp-typia/blob/main/SECURITY.md)
- [Contributing Guide](https://github.com/imjlk/wp-typia/blob/main/CONTRIBUTING.md)
