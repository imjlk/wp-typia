# Upgrade Guide

Use this document for high-signal `wp-typia` upgrade notes that are easy to miss
if you only skim package changelogs.

## What this guide covers

- command or package role changes that affect maintainer workflows
- scaffold/runtime defaults that may change how generated projects are operated
- deprecations that need a migration step

It does not replace per-package `CHANGELOG.md` files.

## Versioning and breaking changes

The CLI and libraries have independent package versions. During `0.x`,
patches cover compatible fixes and documentation. Minor releases can add
features or introduce breaking changes. Review the changeset and this guide
before crossing a minor version. Keep the CLI and generated project scripts
on the versions selected for the release.

Treat a removed command or flag, a changed JSON field or exit status, a new
runtime floor, or an incompatible generated file format as a breaking change.
In the same PR, add a Sampo changeset and an `UPGRADE.md` entry with the
affected packages and versions, the old and new behavior, the steps to
upgrade, a check to run and a way to recover custom files. Include a
regression test using an existing project.

Before declaring CLI 1.0, require documented and tested contracts for public
commands, flags, diagnostics, JSON output and exit statuses. Document which
generated files developers own and how to upgrade manifests, snapshots,
rules and fixtures. Exercise upgrades from the previous supported release
in a fresh project and on saved posts in WordPress. From 1.0 onward, use
[Semantic Versioning](https://semver.org/) for each package's public API.
A breaking change then requires a major version.

## Recent upgrade checkpoints

### Check conversions with CLI 0.34 and the WordPress lint contributor 0.9

CLI 0.34 and `@wp-typia/project-tools` 0.35 add saved-value checks for
declarative migrations. A rule can still type-check while returning the
new default for an old value. Strict verification can now stop for a
missing expectation or loss decision. New managed lint configs enable
`wordpress/migration-conversions` with `@wp-typia/ttsc-lint-plugin-wp` 0.9.
The standalone WordPress presets keep their existing rules.

1. Commit your project, including snapshots, rules, fixtures and lockfile.
   After the release, preview `npx wp-typia@0.34 init`. Review managed
   lint updates before `init --apply` and `npm install`. For a custom
   config, add the [migration rule](apps/docs/src/content/docs/guides/wordpress-lint.md#check-migration-conversions)
   yourself. Keep the CLI version in `migration:*` scripts aligned.
2. In a migration project with saved versions, run
   `npx wp-typia@0.34 migrate scaffold --all` to refresh generated files,
   including `conversion-checks.json` for active or required conversions.
   Preview `npx wp-typia@0.34 migrate upgrade-rules --all --format text`.
   Inspect the expected values against saved posts before applying any
   [fixture patch](apps/docs/src/content/docs/guides/migrations.md#upgrade-older-rules-and-fixtures).
   Resolve missing map entries and record intentional loss on each edge.
3. Run `npm run check:code`, `npx wp-typia@0.34 migrate doctor --all --strict`
   and `npx wp-typia@0.34 migrate verify --all --strict`. If a custom rule
   changed unexpectedly, restore the affected files from your commit,
   review the diff and reapply only the changes you intend.

### Refresh WordPress build dependencies in CLI 0.33.1

New npm plugins from `@wordpress/create-block --template wp-typia` now
use the same dependency overrides as `wp-typia create`. Both generators
select patched dependencies for SVG processing and plugin ZIPs. This
changes the build tools. Saved blocks and migration snapshots stay intact.

Updating the CLI alone leaves an existing project's `package.json` and
lockfile unchanged. For an npm project using `@wordpress/scripts` 35,
create a reference plugin in a separate directory with Node.js 24 or later.

```bash
npx --yes wp-typia@0.33.1 create reference-block --template basic --package-manager npm --no-install --yes
```

Compare the two `overrides` sections. Merge the relevant entries into
your plugin, keeping any project-specific settings. Match the selector
for `@wordpress/scripts` to your declared range. The `npm-packlist@3.0.0`
override targets the synchronous API used by `wp-scripts plugin-zip`.
Skip that override if another tool calls its asynchronous API, which
expects the old `glob` callback interface.

Run `npm install` and `npm ls glob` in the existing plugin. If npm still
marks `glob@7.2.3` under `npm-packlist@3.0.0` as invalid, check your
version 3 `package-lock.json` into source control before proceeding.
Remove only the `node_modules/npm-packlist/node_modules/glob` entry
from `packages` if it matches that version. Run
`npm install --package-lock-only`, review the diff, then run
`npm install` and `npm ls glob` again.

Run `npm audit`, `npm run build` and `npm run plugin-zip`. Check that
the ZIP includes the plugin PHP file and the built block assets.

### Connect an agent or share a preview with CLI 0.33.0

The CLI now reserves `playground` as a command. If you used `wp-typia playground`
to create a folder named `playground`, use `wp-typia create playground`.
Existing project files and scripts are unchanged. To try sharing in a project
with an existing packaging script, run `npm run plugin-zip` and then
`wp-typia playground` using CLI 0.33.0 or later. If npm lists an earlier
version, [use a source checkout](apps/docs/src/content/docs/reference/cli.md#check-command-availability).
Check the printed filename and inspect the
plugin archive before sharing it. If the script writes a ZIP with a different
name than `<package-name>.zip`, pass its filename in the project folder, for
example `wp-typia playground --plugin-zip campaign.zip`.
Keep the original ZIP for WordPress installs.

The [stdio server](apps/docs/src/content/docs/reference/mcp-tools.md) adds
`mcp serve` alongside the existing metadata commands. Use a trusted root.
Inspect `tools/list` after connecting. If you need to revert the connection,
remove the server entry from your client and keep using the CLI directly.
The server runs strict checks for `migration_release`. Check the recorded
rules and fixture expectations if it stops. Keep snapshots that match
versions already used in posts.

### Choose the migration output format in CLI 0.33.0

CLI 0.32.0 printed terminal text for `migrate plan`, `migrate doctor` and
`migrate upgrade-rules` even when an agent requested JSON. With CLI 0.33.0
and `@wp-typia/project-tools` 0.34.0, these commands return a single
[JSON report](apps/docs/src/content/docs/reference/cli.md#machine-readable-diagnostics)
when you pass `--format json` or the CLI detects an agent.

- Check `wp-typia migrate doctor --all --format json` in a migration project.
  Read `data.report.warnings` even on success. On failure, inspect the error
  on stderr before editing rules.
- Pin `--format text` in scripts that parse terminal lines or save an
  `upgrade-rules` diff for `git apply`. If an existing pipeline saved JSON,
  regenerate the patch with `--format text` and review it before applying.
  These report commands leave your rules, fixtures and snapshots intact.

`migrate release` and `migrate verify` also return one document in JSON mode.
Use `data.report.verifiedVersions` for successful runs. On a strict review
failure, show the owner `error.data.report.failures` from stderr before
changing a rule. A release can save a new snapshot before stopping for
review. Keep that snapshot and rerun verification after editing the rules.
Scripts that use terminal progress lines can request `--format text`.

### Reopen Interactivity blocks created with CLI 0.32.0

If the editor marks a saved counter as invalid, check the `content` selector.
The original `__content` wrapper includes buttons and status text. The
corrected template reads just the `__text` paragraph saved by `RichText.Content`.
For an existing project, [check the saved class and update the selector](apps/docs/src/content/docs/guides/interactivity.md#reopen-a-saved-counter-without-a-validation-error)
in `src/types.ts`, then sync and rebuild. Test the rebuilt plugin on the
original post before attempting recovery. `init --apply` leaves this change
to you because the selector depends on your saved markup.

### Adopt WordPress lint contributor 0.8.x

CLI 0.32.0 and project-tools 0.33.0 selected `^0.7.0`. The next minor
versions select `^0.8.0`. Existing lockfiles stay on the installed version
until you update the dependency. The wider `configs.wpScriptsRecommended`
preset now checks `useSelect` and `useSuspenseSelect`, JSX interaction and
ARIA properties, React DOM property spelling, deprecated React APIs such as
`ReactDOM.render`, missing returns in class render methods and 24 more
JSDoc rules. In JavaScript, add types to existing
`@param` and `@return` tags. The TypeScript override disables these two
type checks for `.ts` and `.tsx` files. Check custom React pragmas and
the React version when reviewing new JSX diagnostics. New errors can fail
`npm run check:code` and commands that check a project before syncing it.

1. Commit or back up the project, including your lint config and lockfile.
   After the release, run `npx wp-typia@latest init` and inspect the plan.
   If you manage the config yourself, update the contributor dependency
   and move overrides for `react/exhaustive-deps` to
   `wordpress/exhaustive-deps`. Preserve the
   [WordPress hook pattern](packages/ttsc-lint-plugin-wp/README.md#selectors-accessible-controls-and-jsdoc)
   when adding custom hooks. Remove the old rule override to avoid duplicate warnings.
   The preset also selects `wordpress/anchor-is-valid` for links such as
   `<a href={attributes.buttonUrl}>`. Keep the host `jsx-a11y/anchor-is-valid`
   rule off in ttsc and validate the URL at runtime.
2. For managed projects, run `npx wp-typia@latest init --apply`, then
   `npm install`. The CLI recognizes unchanged 0.32.0 helpers in
   `src/migrations/helpers.ts`, `src/query-extension.ts` and the Interactivity
   template's `src/validators.ts`. For customized functions, document
   `attribute` in `isOmittableAttribute`, `_context` in
   `registerQueryLoopEditorExtensions` or `obj` in the attribute type guard.
   The generated Query Loop plan lists `scaffoldedBy: 'query-loop'` and leaves
   the variation's scripts intact. In the original `useTrackElement` hook,
   the upgrade removes `getElement` and `getBlockContext` from the two
   dependency arrays, leaving `[]` and `[hasElement]`. Edited hooks are skipped.
3. In a trusted project, run `npx wp-typia@latest doctor --probe-lint --workspace-only`
   after updating. The probe loads the installed toolchain, checks a temporary
   TSX file for translation, selector and keyboard errors, then removes it.
   Add `--format json` to check for `wordpress-lint-probe-active`.
   Keep ESLint if you use custom import resolvers or array callbacks
   returned by a factory. See the
   [WordPress lint guide](https://imjlk.github.io/wp-typia/guides/wordpress-lint/).
4. Run `npm run check:code` and `npm run build`. Check selector dependencies,
   keyboard behavior and documented parameter names before accepting fixes.
   If you need to defer the update, restore the saved files and reinstall
   with your previous lockfile.

### Activate WordPress file overrides in existing projects

CLI 0.32.0 and project-tools 0.33.0 generate configs for
`@wp-typia/ttsc-lint-plugin-wp` 0.7.0. In 0.6.x the global rules ran,
but file globs inside the installed package could miss project files.
Two project-root re-exports now put TypeScript-specific checks and
JavaScript test exceptions in scope. The new baseline matches the
WordPress-owned rules in `@wordpress/eslint-plugin` 29.0.0. Plural strings
can now trigger `wordpress/i18n-plural-placeholder`. Review trailing and
leading whitespace by hand because `ttsc fix` leaves it in place.

1. Commit or back up your plugin and lockfile. Run `npx wp-typia@0.32.0 init`
   and review the plan. On an existing generated project the plan may
   include type-only edits to unchanged declarations in the migration UI,
   registry, fuzz runner and Interactivity store. Released snapshots, rule
   logic and edited declarations stay intact.
2. Run `npx wp-typia@0.32.0 init --apply` followed by `npm install`.
   Keep `lint.wp-tests.mts` and `lint.wp-typescript.mts` next to
   `lint.config.mts`. If a file is project-owned, follow the
   [manual setup](packages/ttsc-lint-plugin-wp/README.md#install) and keep
   your domain and overrides.
3. Run `npm run sync`, `npm run check:code` and `npm run build`.
   For edited interfaces, convert flagged signatures such as
   `migrate(value: Input): Output` to `migrate: (value: Input) => Output`.
   Keep method implementations unchanged. Compare the
   [remaining ESLint rules](https://imjlk.github.io/wp-typia/guides/wordpress-lint/)
   with your CI checks before removing any of them.
4. Check the `migration:*` scripts in `package.json` separately. The lint
   upgrade leaves existing CLI pins alone. To try the new commands without
   changing those scripts, use `npx wp-typia@0.32.0 migrate --help`.
   If an older CLI regenerates method signatures in `registry.ts` or
   `fuzz.ts`, rerun the `init` preview and apply the listed changes.
5. To roll back, restore the original configs, helper files, package
   manifest and lockfile together, then reinstall from the lockfile.

### Preserve the text and children of PHP-rendered blocks

Check projects generated with CLI 0.31.0 or earlier if you use `persistence`
or a `compound` block with persistence enabled. A saved post could lose an
edited title or body. A compound parent could also reopen with two starter
items in place of its actual children. Updating the CLI leaves existing
source files in place.

1. Back up the post and plugin. On a test site, check the block comment in
   **Code editor** before saving again. For a single dynamic block, look for
   its edited `content`. For a dynamic compound block, look for the edited
   `heading` and `intro` and the nested item comments.
2. In the affected block's `types.ts`, remove `tags.Source<'html'>` and
   `tags.Selector<…>` from those fields if the HTML is produced only by
   PHP. Keep the constraints and defaults. Leave HTML selectors on static
   parents and children that save their own markup.
3. For a dynamic compound parent whose `save.tsx` returns `null`, save the
   children with [WordPress's dynamic block pattern](https://developer.wordpress.org/block-editor/how-to-guides/block-tutorial/creating-dynamic-blocks/).

   ```tsx
   import { InnerBlocks } from '@wordpress/block-editor';

   export default function Save() {
     return <InnerBlocks.Content />;
   }
   ```

4. Run `npm run sync`, review the generated metadata and follow your normal
   [migration release process](https://imjlk.github.io/wp-typia/guides/migrations/)
   if you keep snapshots. Keep released versions intact. Run
   `npm run check:code` and `npm run build`.
5. Test a draft with non-default text and one edited child. Save, reload
   and preview the post. The text and exactly that child should remain.

The change preserves future saves. If the original values were absent
from the saved post, check older revisions, backups or the original source
for a copy before re-entering them.

### Keep WordPress script module dependencies

If the browser reports that it cannot resolve `@wordpress/interactivity`,
check the built `interactivity.asset.php` next to `interactivity.js`. When
the JavaScript imports that module, the PHP dependency list must include
its ID so WordPress can [build the import map](https://developer.wordpress.org/block-editor/reference-guides/packages/packages-dependency-extraction-webpack-plugin/).

- For a standalone plugin that calls `createTypiaWebpackConfig`, update
  `@wp-typia/block-runtime` to 0.11.5 or later in the 0.11 series.
- In an older workspace's `webpack.config.js`, remove the asset rewrites
  that call `normalizeScriptModuleAssetSource` during compilation and
  `normalizeScriptModuleAssetsInDirectory` after emit. Keep the metadata
  copy step. Compare with the [current workspace configuration](https://github.com/imjlk/wp-typia/blob/main/packages/create-workspace-template/webpack.config.js.mustache).

Rebuild and check the generated dependency list. Open the editor and the
front end on the oldest WordPress version you support. Confirm that the
module loads and the block's controls work.

### Register compound templates for WordPress 7.2

Compound projects generated with CLI 0.31.0 and earlier pass a starter
template to `InnerBlocks`. WordPress 7.2 and Gutenberg 23.8 warn about that
prop. Updating the CLI leaves existing plugin files in place. The warning
alone requires no changes to saved posts or snapshots.

To update an existing plugin, generate a separate compound project with the
same options on the newer CLI and compare the following files.

1. Move the parent's `DEFAULT_CHILD_TEMPLATE` and each container's
   `getChildTemplate(metadata.name)` into the registration settings in
   `index.tsx`. Update the generated `add-compound-child.ts` in the plugin's
   scripts directory for future children.
2. Port the `children.ts` editor options and the matching PHP hook together.
   Standalone projects put the hook in the main plugin file. Workspaces
   load it from the parent's `server.php`. Earlier editors still need the
   prop to seed a new block. Keep your existing specs and locks.
3. Rebuild and [check new and saved blocks](https://imjlk.github.io/wp-typia/tutorials/compound-block-tutorial/#step-4-how-the-parent-tracks-child-blocks)
   on your oldest supported editor and on 7.2. If starter children disappear,
   restore the registration, options and PHP files together from version
   control.

### Initialize persistence blocks once in CLI 0.31.0

Older persistence blocks could send two sets of requests for one counter.
If the responses arrived out of order, the button could appear ready while
the first click failed validation.

For an existing persistence or compound plugin, check `interactivity.ts`
and the PHP that renders its web view. Move the hydration indicator and the
initial reads from `callbacks.mounted` to the end of `callbacks.init`, after
it sets up the local client state. Keep `data-wp-init="callbacks.init"` on
the block wrapper. Remove the run directive for that startup callback from
`render.php` or `render-targets.php`. Leave unrelated render hooks in place.

Compare the two startup actions with a fresh scaffold. The new code passes
the pending state read into `loadBootstrap`. Both requests start together.
The button stays disabled until the initial read settles, so a delayed
count cannot replace a newer click. If the public write token expires
during the wait, the block retries the bootstrap before enabling the
button. Later credential refreshes still use `loadBootstrap()` without a
state read.

Rebuild both the JavaScript and the PHP assets. On a clean page load with
one block and successful requests, expect one state read and one bootstrap
read. Click once, reload and check that the count remains 1.

### Signed-in persistence buttons in CLI 0.31.0

In earlier generated plugins, an authenticated counter could stay disabled
for a signed-in visitor. WordPress treated the initial REST request as
anonymous. New authenticated persistence and compound blocks generated with
`wp-typia` 0.31.0 and `@wp-typia/project-tools` 0.32.0 load core REST settings
when rendering the block and send a nonce on the local bootstrap request.

To update a customized block, generate the same template in a separate folder
and compare its PHP `_record_rendered_block_instance()` helper and the frontend
read handler in `transport.ts`. Keep any custom proxy authentication. Rebuild,
then click the button on a published post while signed in. Reload and check
the count. Check that the button stays disabled in a signed-out browser.
Restore your previous files from version control if the changes conflict with
your site's authentication setup.

### Check existing type conversions in CLI 0.31.0

A fixture generated with 0.30.1 can check the result's type without checking
the value. For example, a rule that returns a constant string can discard
a saved number and still pass verification.

Keep the existing migration history. After updating the CLI pins in your
`migration:*` scripts, preview the fixture changes with
`npx wp-typia@0.31.0 migrate upgrade-rules --all --format text`. Look for
a separate case ending in `:expected`. For a number converted with `String`,
check that input `2` produces `"2"`. Preserve any project-specific cases.

If the preview adds no `:expected` case, inspect the existing `expected`
object. The CLI keeps it even when it checks only an unrelated field like
`alignment`. Verify that it also checks `schemaVersion`. Add that assertion by
hand or add a separate case with a real numeric input and its expected
string if the old case uses a placeholder.

[Review and apply the patch](apps/docs/src/content/docs/guides/migrations.md#upgrade-older-rules-and-fixtures)
and run `npm run migration:scaffold -- --all` to refresh generated deprecations.
There is no need to create a new block version for this change.

### Skip unchanged migration releases in CLI 0.31.0

Earlier CLIs could create a v3 snapshot and request another review of the
v1 rules even when v2 and v3 were identical. With `wp-typia` 0.31.0 and
`@wp-typia/project-tools` 0.32.0, `migrate release` exits unsuccessfully
when the saved block definitions are unchanged. It checks after `sync-types`
and before advancing the migration label or writing rules and fixtures.

Keep the current label for plugin-only releases. When updating a rule,
run `npm run migration:scaffold -- --all` followed by
`npm run migration:doctor` and `npm run migration:verify`. Update CI scripts
that run a migration release for every plugin version. For a deliberate
duplicate snapshot, use [the individual snapshot and scaffold commands](apps/docs/src/content/docs/guides/migrations.md#new-schema-version).

If an earlier CLI already created an unwanted version, back up your work.
For an unpublished label, recover the last reviewed migration directory and
registry from version control and reapply any custom rules or fixtures.
Keep the history of any label that has shipped.

### Check compound and workspace builds for old block metadata

Older multi-block builds can include `build/migrations/versions/*/block.json`
or the same file inside a block subfolder. That metadata belongs to the
migration history. A plugin should register only the current blocks.

With CLI 0.31.0, project-tools 0.32.0 and the workspace template 0.21.4,
new compound and workspace projects exclude the snapshot directories from
the WordPress copy step. For an existing project, generate a matching
scaffold in a separate folder. Compare `ignoreMigrationSnapshots` and its
call site in `webpack.config.js`. On a workspace, also compare
`src/collection.ts` if a one-word namespace causes a `dot-notation` error.
In a generated `plugin-qa` project, `npm run smoke:local-smoke` runs
`<workspace>/scripts/integration-smoke/local-smoke.mjs`. Compare the
last line and use `process.stdout.write` for the success message to
satisfy the generated `no-console` rule.
Keep your custom entries and restore the original configuration from version
control if they stop building.

For `plugin-qa` or `add integration-env --release-zip`, compare the
`package.json` files list with a fresh workspace using the same profile.
Earlier ZIPs could omit required `src/blocks/wp-typia-modules.php` and
related PHP modules even when the development copy worked. Merge the
runtime entries into your own list. The generator preserves custom lists.
For a workspace without a package name, the release preset fills in the
directory name. Scoped npm packages use the unscoped plugin name for the
folder inside the ZIP.

Rebuild with a clean output folder. Check the plugin ZIP for the active
`build/blocks/<slug>/block.json` files. When using the migration dashboard,
check that the ZIP still includes `typia-migration-registry.php`. Keep
`src/migrations/versions` in source control.

### Update a typia 15.6 / ttsc 0.40 project to typia 15.7 and ttsc 0.41

New and retrofitted projects now pair `typia@15.7.0` with `ttsc@^0.41.2`,
`@ttsc/unplugin@^0.41.2`, `@ttsc/lint@0.41.2`, `@wp-typia/ttsc-lint-plugin-wp@^0.9.2`,
and `typescript@^7.1.2`.

1. Preview the upgrade without writing files:

   ```bash
   npx wp-typia init
   ```

2. Apply the toolchain update:

   ```bash
   npx wp-typia init --apply
   ```

   `wp-typia init --apply` recognizes unmodified `0.40.1` install hooks
   (`scripts/apply-ttsc-lint-compat.mjs`), updates them to target `@ttsc/lint@0.41.2`,
   and stops if you customized the file.

3. Reinstall dependencies and verify:

   ```bash
   npm install
   npm run check
   npm run build
   ```

### Update a 0.30.0 project to ttsc 0.40

The old `^15.5.0` range now includes typia 15.6, which requires ttsc
0.40 or later. With ttsc 0.38, npm can stop at `ERESOLVE` and Bun can fail
to build the native typia plugin during sync.

If you already upgraded to wp-typia 0.30.1, the same steps bring the
compiler, native plugin and lint hook from 0.40.0 to 0.40.1. CLI 0.31.0
recognizes the original install hook even with Windows line endings.
It preserves local edits. If the preview reports a conflict, compare your
script with a clean scaffold and merge your changes before reinstalling.

Keep the working lockfile and start on a clean branch. Preview the toolchain
upgrade in the plugin directory. For a generated basic block, check that the
plan keeps your sync scripts, block source and migration history.

```bash
npx --yes wp-typia@0.31.0 init
```

If the preview lists the expected changes, apply them together. Use your
project's package manager for the install and checks.

```bash
npx --yes wp-typia@0.31.0 init --apply
npm install
npm run check:code
npm run build
```

The generated toolchain pairs `typia@15.6.0` with `ttsc@^0.40.1` and
`@ttsc/unplugin@^0.40.1`. The install hook targets `@ttsc/lint@0.40.1`
exactly. Keep the hook and lint version together. Review any project-owned
hook before changing it. Updated projects use the WordPress lint contributor
from 0.6.3 and the Webpack compatibility check from block-runtime 0.11.4.
Review the generated `migration:*` scripts separately. Change any pinned
CLI version to `wp-typia@0.31.0` and keep your existing flags.

For a generated workspace, `init` also recognizes the original `typia`
and `@wp-typia/block-runtime` ranges. Check any custom versions against
the pair above. If your workspace runs the local CLI, update `wp-typia`
to 0.31.0 and `@wp-typia/project-tools` to 0.32.0 in the workspace and
its lockfile before using the new migration commands.

The Query Loop variation has no standalone block for `init` to adopt.
To update its lint tools, create a reference scaffold in a temporary
directory with `npx --yes wp-typia@0.31.0 create reference-query --template query-loop --no-install --yes`.
Compare the `ttsc`, `@ttsc/lint`, `@wp-typia/ttsc-lint-plugin-wp` and
`@wp-typia/block-types` entries and `scripts/apply-ttsc-lint-compat.mjs`.
Apply those changes together, reinstall and run the checks above.
Keep the variation source and its existing build scripts.

If you need to stay on ttsc 0.38 for now, use the original lockfile or
pin the existing `typia` entry to `15.5.0` before reinstalling. Leave the
0.38.1 lint hook in place on that toolchain.

### Install dependencies after using the 0.30.0 standalone CLI

The 0.30.0 standalone download could write `"@wp-typia/block-types": "^0.0.0"`
to a new plugin's `devDependencies`. If npm reports `ETARGET` for that
range, change that entry to `"@wp-typia/block-types": "^0.5.6"`. Check
the typia version above before running `npm install`, `npm run sync` and
`npm run check:code`. Keep your existing source files. Install the 0.30.1
standalone release before creating another plugin.

### Keep migration history when upgrading from 0.30.0

The 0.30.1 CLI and project-tools 0.31.1 preserve existing older snapshots
by default. Older CLIs could replace them on a repeated initialization,
an explicit snapshot or a workspace block addition.

Before running `migration:init` again, update every generated `migration:*`
script in `package.json`, including `migration:init`, from `wp-typia@0.30.0`
to `wp-typia@0.30.1`. Keep any custom flags and review the diff. Running
the newer doctor once does not update those pins. The old initialization
script can still reset a v2 project to v1 and overwrite the v1 snapshot.

Run `npx wp-typia@0.30.1 migrate doctor --all` and compare any suspect files
with the source that shipped. Restore missing history from version control
before advancing. Repeating `migrate init` keeps the existing configuration.
Use `snapshot --force` only for a deliberate refresh of an unpublished older
version. The current label can still be refreshed without that flag.
See [how to protect saved versions](apps/docs/src/content/docs/guides/migrations.md#protect-saved-versions).

### Wide and full alignment in basic blocks

Basic scaffolds from `wp-typia` 0.30.0 and earlier could declare wide and
full alignment only in `src/index.tsx`. New scaffolds register the widths
from `src/block.json` so migration snapshots record them too.

Upgrading the CLI leaves existing snapshots untouched. Before resaving
posts, back up the project, compare the original registration with each
snapshot and follow the [alignment recovery steps](apps/docs/src/content/docs/guides/migration-faq.md#why-did-a-wide-block-lose-its-width-setting).
Check that a saved wide block still has `"align":"wide"` after a round trip
through the editor.

### CLI 0.30 and the migration release shortcut

Check `package.json` before following the new migration tutorial. Projects
created with 0.29.4 can still invoke that CLI through pinned `migration:*`
scripts even after you update a global installation.

1. Commit or back up your current rules, fixtures, snapshots and lockfile.
2. Generate a clean project with the same template and `--with-migration-ui`
   using the released CLI version you intend to adopt. Compare its package
   scripts, runtime dependencies and migration helpers with yours. Update the
   CLI pins together and include `migration:release`. Keep the historical
   saves and any custom rules.
3. Install the dependencies, run `migration:doctor` and review reported
   differences before changing your current types. Use `migrate scaffold
--all` to refresh generated registrations when needed. It preserves
   existing rules and fixtures.
4. Run `migration:verify`, seeded `migration:fuzz`, `check:code` and `build`.
   Open a saved post, edit the body, save and reopen it. If a custom transform
   loses data, restore the backed-up files and lockfile before retrying.

A schema label such as `v2` belongs to the block's history. Pick the next
unused label for your block, independently of the CLI package version.

### WordPress 7.2 scaffold target and Interactivity API migration

New scaffolds write `Tested up to: 7.2`. Use `--wp-version` with `6.9`, `7.0`,
or `7.1` to select an earlier target. The `Requires at least` header follows
the minimum WordPress version of the selected features. The scheduled test matrix
exercises the example plugins on the stable release and 7.1.5.
See the [compatibility matrix](https://imjlk.github.io/wp-typia/reference/compatibility/)
for separate scaffold targets and test coverage.

For a callback that needs to run during render, use `data-wp-run` for a
single callback or `data-wp-run---mounted` for a unique directive ID.
Replace the old `data-wp-run--mounted` spelling in PHP and attribute
allowlists. For startup requests, follow the [one-time initialization
steps](#initialize-persistence-blocks-once-in-cli-0310) instead.
Apply the same three-hyphen ID syntax to other lifecycle and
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
`npx wp-typia@0.31.0 migrate upgrade-rules --all --format text`. Review the
proposed changes to the rule imports, manifest wrappers and fixture cases.
Missing JSON import attributes can cause `ERR_IMPORT_ATTRIBUTE_MISSING`
during verification even after refreshing the generated registry.

Compare `src/migrations/helpers.ts` and `webpack.config.js` with a new project
using the same template. Merge your customizations and check that the plugin
build excludes `migrations/versions/`. The preview leaves those two files
alone. Follow the [review and verification steps](apps/docs/src/content/docs/guides/migrations.md#upgrade-older-rules-and-fixtures)
before starting another block version.

### Node.js 24, TypeScript 7, typia 15, and ttsc 0.41

Published packages and newly generated projects now require Node.js 24 or
newer. Upgrade local development, CI, and deployment runtimes before updating
the package family.

Generated TypeScript workflows now use `ttsc` and `ttsx`:

- replace direct `tsc`, `tspc`, and `ts-patch` build or typecheck commands with
  `ttsc`
- replace transform-dependent `tsx` commands with `ttsx`
- upgrade `typia` to 15.7 and use matching `ttsc` and `@ttsc/unplugin` 0.41 for Webpack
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
New and retrofitted projects pin `@ttsc/lint@0.41.2` and run the generated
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
6. Generated TypeScript commands use `ttsc`/`ttsx` 0.41 with typia 15.
7. Release/process changes still match [`CONTRIBUTING.md`](./CONTRIBUTING.md).
