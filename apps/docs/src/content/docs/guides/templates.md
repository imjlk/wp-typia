---
title: Choose a block template
description: Compare the five built-in scaffolds, see workspace commands and reuse a local or remote template.
---

Run `npx wp-typia templates list` to see the available templates and
`npx wp-typia templates inspect compound` to check a template's options.
Use `--format json` for a machine-readable result.

## Built-in templates

| Template        | Typical use               | Typed attributes and validation | REST             | Interactivity API | Migration UI | wp-env   | PHP validator |
| --------------- | ------------------------- | ------------------------------- | ---------------- | ----------------- | ------------ | -------- | ------------- |
| `basic`         | A block that saves HTML   | Yes                             | —                | —                 | Optional     | Optional | Yes           |
| `interactivity` | Browser actions and state | Yes                             | —                | Yes               | Optional     | Optional | Yes           |
| `persistence`   | Data-backed actions       | Yes                             | Yes              | Yes               | Optional     | Optional | Yes           |
| `compound`      | Parent and child blocks   | Yes                             | With persistence | With persistence  | Optional     | Optional | Per block     |
| `query-loop`    | A `core/query` variation  | —                               | —                | —                 | —            | Optional | —             |

Optional features use `--with-migration-ui` and `--with-wp-env`. The PHP
column means the scaffold generates `typia-validator.php`. A static block
can still save its HTML in JavaScript. Adding a PHP validator alone does not
turn it into a server-rendered block.

### Start from a block spec

For a static block, describe the editor fields in a local JSON file.
This workflow needs CLI 0.33.0 or later. Check `npm view wp-typia version`
first. If npm lists an earlier version, [preview the example from a checkout](../reference/cli.md#check-command-availability)
and skip the installation steps below.

Save the following as `promo-banner.block.spec.json`, or
[download the sample](https://github.com/imjlk/wp-typia/blob/main/examples/promo-banner.block.spec.json).
The editor uses the block sidebar for controls. The saved HTML includes
a heading, a description, a link and the selected background color.

```json
{
  "version": 1,
  "slug": "promo-banner",
  "namespace": "studio",
  "title": "Promo banner",
  "description": "A campaign banner with a call to action.",
  "author": "Block team",
  "attributes": [
    {
      "name": "title",
      "type": "string",
      "label": "Title",
      "heading": true,
      "default": "Summer offers",
      "maxLength": 96
    },
    {
      "name": "description",
      "type": "string",
      "control": "textarea",
      "default": "Save on this week’s collection.",
      "maxLength": 260
    },
    {
      "name": "buttonText",
      "type": "string",
      "default": "View collection"
    },
    {
      "name": "buttonUrl",
      "type": "string",
      "control": "url",
      "linkText": "buttonText",
      "default": "https://example.com/offers",
      "label": "Button URL"
    },
    {
      "name": "backgroundColor",
      "type": "string",
      "control": "color",
      "default": "#e6f6ed"
    }
  ]
}
```

Use your installed CLI. With a compatible npm release, you can also replace
`wp-typia` with `npx wp-typia@latest`.

```bash
wp-typia create --from-spec promo-banner.block.spec.json --dry-run --with-migration-ui
wp-typia create --from-spec promo-banner.block.spec.json --with-migration-ui --package-manager npm --yes
cd promo-banner
npm run check:code
npm run build
npm run preview
```

Insert **Promo banner**, change the button text in the sidebar and save
a draft. Reopen it and verify that the button still has the new text. Links
use absolute HTTP or HTTPS destinations. The editor shows the link text
without navigating away. Empty or invalid links save as plain text.

The file describes one `basic` block. The command uses `slug` as the
directory when you omit a positional path. Otherwise the supplied path
selects the directory and the spec's slug names the block. If the spec
omits `slug`, pass a directory. The CLI's `--namespace` takes precedence.
The optional `title`, `author` and `description` become plugin metadata.

Each field needs a unique camelCase `name`, a `type` and a `default`.
Set `label` for a custom sidebar label. Use up to 32 fields.

| Type      | Control                      | Options                                                                        |
| --------- | ---------------------------- | ------------------------------------------------------------------------------ |
| `string`  | `text` (default), `textarea` | `minLength`, `maxLength`. Set `heading: true` on text for a heading.           |
| `string`  | `url`                        | Use `linkText` to name another text field. Its value becomes the link label.   |
| `string`  | `color`                      | One background color per block. Use a six-digit hex value.                     |
| `string`  | `select`                     | Supply an `enum` of distinct strings including the default.                    |
| `number`  | `number` (default), `range`  | Use `minimum` and `maximum`. A range needs both limits and an integer default. |
| `boolean` | `toggle`                     | Show the label when enabled.                                                   |

The scaffold keeps `id` and `schemaVersion` for runtime use. It rejects
reserved names and incompatible templates before writing the project.
With `--with-migration-ui`, the v1 snapshot already describes your fields.
The JSON file is used only at creation. Make later edits in `src/types.ts`,
`src/edit.tsx` and `src/save.tsx`. Use the
[migration workflow](./migrations.md) to preserve existing posts.

### One block or a family

```bash
npx wp-typia create notice-card --template basic --with-migration-ui --with-wp-env --package-manager npm --yes
npx wp-typia create live-toggle --template interactivity --package-manager npm --yes
npx wp-typia create faq-stack --template compound --package-manager npm --yes
```

Use `basic` for [type-driven metadata](../tutorials/basic-block-tutorial.md)
and `interactivity` for [front-end actions](./interactivity.md). The
[compound tutorial](../tutorials/compound-block-tutorial.md) starts with a
parent and a hidden item block. The generated `add-child` workflow can add
visible containers and deeper ancestor chains.

In a workspace, keep `BLOCK_NESTING`, `BLOCK_TEMPLATES` and `PATTERNS` in
`scripts/block-config.ts`. Run `wp-typia sync --check` to check relationships
and serialized pattern content. The [nesting guide](./nesting-contracts.md)
covers the generated `parent`, `ancestor` and `allowedBlocks` fields and
custom section markers.

### Persistence

Choose a policy for who writes the data and a storage backend. The
[reference plugins](https://github.com/imjlk/wp-typia/tree/main/examples/persistence-examples)
show an authenticated like button and a public counter with signed writes.

```bash
npx wp-typia create my-likes --template persistence --data-storage custom-table --persistence-policy authenticated --package-manager npm --yes
npx wp-typia create total --template persistence --data-storage post-meta --persistence-policy public --package-manager npm --yes
npx wp-typia create checklist --template compound --persistence-policy public --package-manager npm --yes
```

### Query Loop

```bash
npx wp-typia create my-books --template query-loop --query-post-type book --package-manager npm --yes
```

The plugin registers a variation of `core/query`. Configure the inserter
identity, query and controls in `src/index.ts`, layouts in `src/patterns/*.php`,
editor hooks in `src/query-extension.ts` and the matching PHP hooks in
`inc/query-runtime.php`. WordPress owns the block schema. There is no custom
`block.json` or migration snapshot here.

For a preset on another existing block, use `wp-typia add core-variation
core/group section-hero` in an official workspace.

## Start an empty workspace

The `workspace` alias selects `@wp-typia/create-workspace-template`. Use
`--profile plugin-qa` to include wp-env configuration, a smoke test and
release zip scripts. Add `--no-install` if you will install dependencies later.

Start with these three commands. Each subsequent `add` command is an independent example. Choose one version of a command when examples share a slug.

```bash
npx wp-typia create my-plugin --template workspace --package-manager bun --yes --no-install
cd my-plugin
bun install
bun run wp-typia:add block counter-card --template basic
bun run wp-typia:add block faq-stack --template compound --persistence-policy public --data-storage custom-table
bun run wp-typia:add integration-env local-smoke --wp-env --release-zip --service docker-compose
bun run wp-typia:add core-variation core/group section-hero
bun run wp-typia:add style callout-emphasis --block counter-card
bun run wp-typia:add transform quote-to-counter --from core/quote --to counter-card
bun run wp-typia:add binding-source hero-data
bun run wp-typia:add binding-source hero-data --block counter-card --attribute headline
bun run wp-typia:add contract external-retrieve-response --type ExternalRetrieveResponse
bun run wp-typia:add rest-resource snapshots --namespace my-plugin/v1 --methods list,read,create
bun run wp-typia:add rest-resource snapshots --namespace my-plugin/v1 --methods read,update --route-pattern '/snapshots/(?P<id>[\d]+)' --permission-callback my_plugin_can_manage_snapshots
bun run wp-typia:add rest-resource external-record --manual --namespace legacy/v1 --method GET --auth authenticated --route-pattern '/records/(?P<post_id>[\d]+)' --permission-callback legacy_can_read_records --controller-class Legacy\\Records\\Controller
bun run wp-typia:add rest-resource integration-settings --manual --namespace my-plugin/v1 --method POST --secret-field apiKey --secret-preserve-on-empty true
bun run wp-typia:add admin-view integration-settings --source rest-resource:integration-settings
bun run wp-typia:add post-meta integration-state --post-type post --type IntegrationStateMeta
bun run wp-typia:add binding-source integration-state-source --from-post-meta integration-state --meta-path status --block counter-card --attribute headline
bun run wp-typia:add editor-plugin review-workflow --slot sidebar
bun run wp-typia:add editor-plugin seo-notes --slot document-setting-panel
bun run wp-typia:add hooked-block counter-card --anchor core/post-content --position after
```

Use the local CLI through the generated package scripts.

| Package manager | Doctor                     | Sync check                         | Add a block                                                   |
| --------------- | -------------------------- | ---------------------------------- | ------------------------------------------------------------- |
| npm             | `npm run wp-typia:doctor`  | `npm run wp-typia:sync -- --check` | `npm run wp-typia:add -- block counter-card --template basic` |
| pnpm            | `pnpm run wp-typia:doctor` | `pnpm run wp-typia:sync --check`   | `pnpm run wp-typia:add block counter-card --template basic`   |
| bun             | `bun run wp-typia:doctor`  | `bun run wp-typia:sync --check`    | `bun run wp-typia:add block counter-card --template basic`    |
| yarn            | `yarn run wp-typia:doctor` | `yarn run wp-typia:sync --check`   | `yarn run wp-typia:add block counter-card --template basic`   |

Existing workspaces can adopt the same policy without regenerating: add a
`wp-typia` devDependency pinned to the CLI version you want CI to execute, then
add `wp-typia:sync`, `wp-typia:doctor`, `wp-typia:doctor:workspace`, and
`wp-typia:add` scripts to `package.json`.

REST-heavy workspace releases should also run `sync-rest:package` before
building a zip and `sync-rest:package:check` in release CI. Those scripts copy
generated REST schemas into `inc/rest-schemas`, so runtime validation does not
depend on shipping TypeScript source directories.

Generated workspaces include `inc/rest-schema.php`, which exposes
plugin-prefixed helpers such as
`<phpPrefix>_get_wordpress_rest_schema( 'settings-response', array( 'resource' => 'settings' ) )`
and `<phpPrefix>_validate_and_sanitize_rest_payload(...)`. Custom PHP REST
resources can call those helpers to load packaged or source schemas, strip
fields WordPress REST does not need, and receive `WP_Error` responses for
missing or malformed schema files.

## Connect to existing data

- Need to describe a REST route owned by another plugin or legacy controller?
  Use `wp-typia add rest-resource <name> --manual` to generate TypeScript
  contracts, schemas, OpenAPI, and clients without PHP route glue. Use `--path`
  or `--route-pattern` for provider route shapes such as
  `/(?P<post_id>...)`; named captures are seeded into the starter query type so
  generated clients can fill path parameters. You may also declare
  `--permission-callback`, `--controller-class`, and `--controller-extends` as
  metadata for the external route owner.
- Need settings contracts that accept secrets without returning them? Add
  `--secret-field <field>` to a manual REST contract that has a request body,
  typically generated by `--method POST`, `PUT`, or `PATCH`. The request body
  gets `tags.Secret<"has<Field>">` and
  `tags.PreserveOnEmpty<true>` write-only metadata from
  `@wp-typia/block-runtime/typia-tags`, while the response scaffold exposes
  only a masked boolean such as `hasApiKey`. Use
  `--secret-has-value-field <field>` or `--secret-state-field <field>` to name
  that safe response indicator, and set `--secret-preserve-on-empty false` only
  when blank submissions should be sent through instead of preserving the stored
  credential.
- Need a typed settings screen for that contract? Run
  `wp-typia add admin-view <name> --source rest-resource:<manual-contract>`.
  Manual REST contracts with a request body scaffold a React form with loading,
  save, error, and secret-state messaging instead of a DataViews collection.
  Keep that generated path for singleton settings routes without path
  parameters or regex groups; use custom UI for per-record routes such as
  `/(?P<id>...)`.
- Need generated REST contracts to fit an existing controller or permission
  model? Add `--route-pattern`, `--permission-callback`, or `--controller-class`
  while keeping generated OpenAPI and client paths aligned.
- Need typed post meta as shared integration state? Use
  `wp-typia add post-meta <name> --post-type <post-type>` to generate a
  TypeScript shape, schema artifact, and `register_post_meta()` helper.
- Need a Block Bindings source backed by that typed meta? Use
  `wp-typia add binding-source <name> --from-post-meta <post-meta> --meta-path <field>`
  to read top-level schema fields with `get_post_meta()` and generated editor
  preview fallbacks. Nested meta paths are intentionally rejected for now; keep
  binding fields at the post-meta schema root.
- Need smoke tests for external/manual payloads? Use `@wp-typia/block-runtime/schema-test`
  to assert responses against generated `*.schema.json` contract artifacts.

## External template inputs

Read the [create-block comparison](./create-block.md) before choosing between
a new scaffold and in-place adoption.

Choose one of the following template sources.

- built-in template ids
- local paths
- GitHub locators in the form `github:owner/repo/path[#ref]`
- npm package specs such as `@scope/create-block-template@latest`

When the source is an official external template config, `--variant <name>` is supported. If the config defines variants and no variant is passed, the first variant is selected automatically.

External configurations can render either of the following layouts.

- a create-block-style subset via `blockTemplatesPath`
- a richer `wp-typia` template root via `pluginTemplatesPath`

The create-block subset adapter recognizes the following files.

- `block.json`
- `src/index.*`, `src/edit.*`, `src/save.*`
- optional `render.php`
- style/editor/view assets
- a project made by `@wordpress/create-block`, passed by its root, when it has
  one block in `src/<slug>/`

The adapter supports these conventions from `@wordpress/create-block` 5.3.

- A config that sets `typescript` in its default values renders TypeScript,
  because `wp-typia` projects are TypeScript. `{{jsExt}}` renders `ts`,
  `{{jsxExt}}` renders `tsx`, and `{{#typescript}}` sections render. Other
  configs render `js` and `jsx`.
- File names can use these values, for example `edit.{{jsxExt}}.mustache`.
- `{{textdomain}}`, `{{slugPascalCase}}`, `{{slugSnakeCase}}`,
  `{{namespacePascalCase}}`, and `{{namespaceSnakeCase}}` render as they do in
  create-block.
- A template file that renders empty is not written.
- When the rendered block has no `block.json`, `wp-typia` builds one from the
  config values (`attributes`, `supports`, `render`, `viewScript`,
  `customBlockJSON`, and the rest), as create-block does.

The richer `pluginTemplatesPath` route can seed broader plugin/workspace shapes such as editor plugins, REST resources, shared support files, and workspace migration participation when the rendered template declares `wpTypia.projectType: "workspace"`.

The remote source is treated as a seed. `wp-typia` still regenerates its own package setup, Typia sync flow, and runtime helpers around it.

External template configs execute trusted JavaScript (`index.js` / `index.cjs` / `index.mjs`) and can run a `transformer(view)` hook before normalization. Only use template sources you trust.
Remote template metadata, tarball downloads, and executable config loading now
run behind bounded timeout and size guards so malformed or hostile template
sources fail more directly instead of blocking the CLI indefinitely.

For npm templates, including `--template workspace`, the CLI looks up package
metadata in `NPM_CONFIG_REGISTRY` first, then `npm_config_registry` when npm
passes it to a script. With neither variable set it uses
`https://registry.npmjs.org`. This setting selects the metadata endpoint.
It does not supply private registry credentials.

Remote npm templates with registry integrity metadata and GitHub templates with
resolvable remote revisions are cached under a private per-user local temp cache
so repeated scaffolds can reuse the same unpacked source. Set
`WP_TYPIA_EXTERNAL_TEMPLATE_CACHE=0` to force a refresh, or
`WP_TYPIA_EXTERNAL_TEMPLATE_CACHE_DIR=/path/to/cache` to place the cache in a
project- or CI-managed directory. Cache pruning is disabled by default; set
`WP_TYPIA_EXTERNAL_TEMPLATE_CACHE_TTL_DAYS=7` to remove stale completed cache
entries older than the configured TTL during cache access, or call the exported
`pruneExternalTemplateCache()` helper from `@wp-typia/project-tools` for an
explicit cleanup pass. Pruning only removes guarded cache entry directories under
the configured cache root.

Replace the paths and names in these examples with your own sources.

```bash
npx wp-typia create my-block --template ./local-template-dir --package-manager npm --yes --no-install
npx wp-typia create my-block --template github:owner/repo/path#main --package-manager npm --yes --no-install
npx wp-typia create my-block --template @scope/create-block-template --variant hero --package-manager npm --yes --no-install
```
