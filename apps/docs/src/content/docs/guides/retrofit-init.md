---
title: 'Retrofitting an Existing Project'
description: Preview and apply the minimum wp-typia sync surface on an existing WordPress block project.
---

If you already maintain `block.json` and TypeScript types by hand, start
by checking that they agree. Run `wp-typia init` to preview the typed files
and sync scripts. Your plugin keeps its source layout, editor components
and registration.

Keep the last released `block.json`, `save` and a sample post for comparison.
Review the first sync for changes in defaults and attribute sources before
changing any fields. Adding sync leaves migration history as a separate
step. [Check the saved post](./check-saved-posts.md) on a test site.

## Preview, then apply

From the project root:

```bash
npx wp-typia init
npx wp-typia init --apply
```

You can pass a project directory and a package manager:

```bash
npx wp-typia init ./my-plugin --package-manager npm
npx wp-typia init ./my-plugin --apply --package-manager npm
```

`--format json` prints the standard success envelope. The retrofit plan is
`data.plan`.

The preview lists the detected layout, dependency and script changes, helper
files, and the commands to run next. Nothing is written until `--apply`.

Apply snapshots `package.json`, the helper files it plans to change, standard
Webpack edits, and package-manager configuration. If a write fails, those
files roll back.

## Layouts that apply accepts

| Layout              | Required files                                                                                |
| ------------------- | --------------------------------------------------------------------------------------------- |
| Single block        | `src/block.json`, `src/types.ts`, and `src/save.tsx`                                          |
| Legacy single block | root `block.json`, `src/types.ts`, and `src/save.tsx`                                         |
| Multi-block         | `src/blocks/<slug>/block.json` with matching `types.ts` and `save.tsx`                        |
| Create Block        | `src/<slug>/block.json` with an `index` file, as `@wordpress/create-block` writes it          |
| Generated project   | an existing generated `wp-typia` project; apply refreshes managed lint and toolchain files    |
| Official workspace  | an official `wp-typia` workspace; apply refreshes the managed WordPress ttsc lint integration |

`src/blocks/*` wins over a single-block layout. A tree that does not match one
of these shapes is `unsupported`. `--apply` stops and tells you to read the
preview notes. The same happens when `types.ts` has more than one object-like
export that could be the attribute type: leave one candidate, or rename the
intended type, then rerun `init`.

## Projects made with `@wordpress/create-block`

`init` recognizes the layout that `@wordpress/create-block` writes: each block
in `src/<slug>/`, with `block.json` and an `index.js` or `index.ts` file. Both
JavaScript projects and projects made with `--typescript` work.

```bash
npx @wordpress/create-block@latest my-block --typescript
cd my-block
npx wp-typia init
npx wp-typia init --apply
npm install
npm run sync
npx wp-typia doctor
```

For each block without a `types.ts` file, apply adds one that declares the
current `block.json` attributes. From then on `types.ts` is the source of
truth: edit it, then run `sync` to regenerate `block.json`.

Sync rewrites every attribute from `types.ts`, so `init` only writes a
`types.ts` file that keeps the attributes as they are:

| `block.json` attribute                                                                                | In `types.ts`                                                       |
| ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| `type` string, number, boolean, array or object, or only `enum`                                       | kept                                                                |
| `type: "integer"`                                                                                     | `number & tags.Type<'int32'>`; `block.json` then records `"number"` |
| `default`: a string, number or boolean, or an array of one of them                                    | `tags.Default`                                                      |
| `source` `"html"`, `"text"` or `"rich-text"`, and `selector`                                          | `tags.Source` and `tags.Selector`                                   |
| another `source` such as `"attribute"` or `"query"`, an object default, or another key such as `role` | not supported                                                       |
| an `enum` with values of more than one type, or of another type than `type`                           | not supported                                                       |
| an integer `default` or `enum` value outside the 32-bit range                                         | not supported                                                       |

When a block has an attribute that is not supported, `init` reports the
project as unsupported, lists those attributes, and writes nothing. Write that
block's `types.ts` yourself, or change the attributes, then run `init` again.
An array without a string, number or boolean default is declared as a list of
objects; change its item type in `types.ts` if the block stores something
else.

A JavaScript project gets the `tsconfig.json` file that `--typescript` writes,
with `allowJs` enabled. A `tsconfig.json` file that is still exactly the one
`--typescript` wrote gets `allowJs` too. Both include `src/`, `scripts/` and
the JavaScript files at the project root, which the wp-typia code gate checks.
An edited `tsconfig.json` file is kept as it is. JavaScript block sources stay
JavaScript, and the preview lists them. Rename a file to `.ts` or `.tsx` when
you want TypeScript to check it.

Apply adds `@types/node`, which the sync scripts need. It keeps the project's
`@wordpress/blocks` when that is `latest` or newer than the version `wp-typia`
pins: TypeScript blocks from `@wordpress/create-block` 5.3 need its newer
`registerBlockType` types. `@wp-typia/block-types` accepts `@wordpress/blocks`
15, 16 and 17 as its optional peer.

A TypeScript create-block project or template used with `wp-typia create
--template` gets `@wordpress/blocks@^17.3.0`. Before 17.3.0 its types reject
`registerBlockType( metadata.name, { edit, save } )`.

After adoption, `doctor` checks the entries in `scripts/block-config.ts`
against each `src/<slug>/` directory, checks the installed dependencies and
compares the generated files with the TypeScript contracts. It reads the
inventory without running your sync scripts. The plugin keeps its own build
and PHP registration code. Run your usual build to test those parts.

`wp-typia migrate init` does not discover the `src/<slug>/` layout yet. For
migrations in such a project, write `src/migrations/config.ts` by hand.

## What stays yours

Apply keeps block PHP, `edit` and `save` components, migration rules and
released snapshots intact. When upgrading a managed lint config in a
generated project, the preview may list type-only corrections to unchanged
generated interfaces. These let the existing migration UI, registry and
Interactivity store pass the [TypeScript file overrides](./wordpress-lint.md).
Edited declarations are left for you to review.

Apply also preserves a project-owned lint setup. Conflicts include

- an existing ttsc lint config that does not already include
  `@wp-typia/ttsc-lint-plugin-wp` and `wordpress/i18n-text-domain`
- a conflicting lint config destination or project-owned `lint.wp-tests.mts` or `lint.wp-typescript.mts`
- a project-owned `scripts/apply-ttsc-lint-compat.mjs`

Extend or move those files, then rerun `wp-typia init --apply`. If
`tsconfig.json` does not set `allowJs` or excludes JavaScript sources, doctor
warns and leaves that config for you to merge.

## What a supported block project gains

On a supported single-block or multi-block project, apply adds the canonical
`wp-typia` dependencies, sync scripts, and these helpers when they are missing:

- `scripts/block-config.ts`
- `scripts/sync-types-to-block-json.ts`
- `scripts/sync-project.ts`
- `scripts/apply-ttsc-lint-compat.mjs`
- `lint.config.mts`, `lint.wp-typescript.mts` and `lint.wp-tests.mts` when the lint config write is safe

Standard `webpack.config.*` imports move from `@typia/unplugin/webpack` to
`@ttsc/unplugin/webpack`. An obsolete `@typia/unplugin` dependency is removed
on those layouts.

Official workspaces and generated projects receive the lint and toolchain
updates only.

## Next commands

After a successful apply, the CLI prints package-manager-specific commands.
For npm, run the following commands in order.

```bash
npm install
npm run sync
npx wp-typia doctor
```

Replace `npm` with the package manager you passed to `--package-manager`.
If your project has a supported migration layout, the CLI also suggests
`npx wp-typia migrate init --current-migration-version v1` as an optional step.

Flag reference: [CLI `init`](../reference/cli.md#init).
Maintainer contract:
[Retrofit and Init](https://github.com/imjlk/wp-typia/blob/main/RETROFIT_INIT_DIRECTION.md).
