---
title: MCP Tools
description: Built-in MCP tools exposed by wp-typia for AI agent discovery and execution.
---

## Connect an MCP client

Use wp-typia 0.33.0 or later, or [build the CLI from a source checkout](./cli.md#check-command-availability)
if the npm release is pending. The example uses a local build. Replace both
paths with absolute paths on your computer and choose an existing plugins
folder you trust.

```json
{
  "mcpServers": {
    "wp-typia": {
      "command": "node",
      "args": [
        "/absolute/path/to/wp-typia/packages/wp-typia/bin/wp-typia.js",
        "mcp",
        "serve",
        "--root",
        "/absolute/path/to/plugins"
      ]
    }
  }
}
```

Use the same command and argument list in a Claude Code or Cursor stdio
configuration. With a compatible standalone or npm installation, set
`command` to the absolute path of the installed executable and start the
arguments at `mcp`. The working directory is the default root when you omit
`--root`.

For example, you can register the server in Claude Code from the project
directory and check the connection.

```sh
claude mcp add --scope local --transport stdio wp-typia -- node /absolute/path/to/wp-typia/packages/wp-typia/bin/wp-typia.js mcp serve --root /absolute/path/to/plugins
claude mcp list
```

The server waits for a client on stdin. It speaks [MCP over stdio](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports).
After the client initializes, check that `tools/list` includes
`propose_attributes`, `sync` and `migration_plan`. The server has no HTTP
endpoint. In WordPress Studio, you can point an external MCP client at your
local plugins folder. Use the [wp-typia skill](./cli.md#node-first-utility-commands)
for agents that can run terminal commands directly.

The first sync or build can take several minutes while the compiler prepares
plugins. Allow enough time for a cold build. Clients that request
[MCP progress](https://modelcontextprotocol.io/specification/2025-11-25/basic/utilities/progress)
receive elapsed seconds while the call is queued or running. A client can
use these updates to reset its timeout. If you cancel a command, inspect
any files it already wrote before retrying.

**Choose a trusted workspace.** These tools can write files and run project
scripts with your local permissions. The root limits project selection and
direct source edits. It does not isolate the plugin's code, dependencies or
scripts. Review a project before enabling those tools. Keep approval prompts
for installations, changes to saved content and sharing plugin files.

## Try a banner

Ask the agent to propose fields for a banner with a heading, offer, linked
button and background color. The client supplies example values to
`propose_attributes`. The server infers controls from the names and values.
You can change the proposal before creating anything.

```json
{
  "slug": "promo-banner",
  "examples": {
    "title": "Summer offers",
    "description": "Save on this week’s collection.",
    "buttonText": "View collection",
    "buttonUrl": "https://example.org/offers",
    "backgroundColor": "#e6f6ed"
  }
}
```

1. Review `data.spec`. Check the button destination and defaults. Pass it as
   the `spec` argument of `create_block` with `dryRun: true`. It accepts the
   same [basic block spec](../guides/templates.md#start-from-a-block-spec)
   as `create --from-spec`.
2. After review, call `create_block` without `dryRun`. Set `install: true` to
   install dependencies. The default creates files only. The default package
   manager is npm and the first migration snapshot is enabled. The tool
   creates `<root>/promo-banner` and refuses an existing destination.
3. Pass `{"project":"promo-banner"}` to `sync`, `check_code` and `build` in
   order. Install the project dependencies first if you skipped installation.
   A failed call returns `isError: true`. Show `error.userMessage` and
   `error.nextAction` to the owner. Compiler and lint errors can include
   `error.diagnostics` with file, line, column, code and rule.
4. Use `package_zip` and `preview_url` to prepare a [local Playground bundle](../guides/playground.md#share-your-own-block).
   Use `data.bundle`, `data.localCommand` and `data.landingPage` to open it.
   Change the body of the draft, save and reopen it. Editing the post title
   alone can leave the original block markup in storage. Share only reviewed files.

## Server tools

Calls return a JSON text value and matching `structuredContent`. Read
`ok` and either `data` or `error`. For an existing project, pass its path
relative to the server root in `project` or omit it to use the root itself.

| Tool                                                          | Inputs and effect                                                                                                                                                                                                                                                         |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `propose_attributes`                                          | Supply `slug` and `examples` to get a proposed JSON spec without writing files.                                                                                                                                                                                           |
| `create_block`                                                | Supply a reviewed `spec` with `slug`. Optional settings include `dryRun`, `install`, `packageManager` and `withMigrationUi`.                                                                                                                                              |
| `read_types`, `update_types`                                  | The default `file` is `src/types.ts`. For a workspace use `src/blocks/<slug>/types.ts`. To update, pass the full new `source` and the last `sha256` as `expectedSha256`. If it changed, read the file again. Edit the matching editor and save components in the project. |
| `sync`, `check_code`, `build`                                 | Regenerate or check metadata (`check: true`), run the project's `check:code` script and build the plugin.                                                                                                                                                                 |
| `package_zip`                                                 | Run the project's `plugin-zip` script. If it leaves an older ZIP untouched, check the script before sharing the plugin.                                                                                                                                                   |
| `preview_url`                                                 | Prepare a bundle from the packaged ZIP. Select a `block` for a workspace. Supply `blueprintUrl` or `pluginUrl` for a hosted link. With explicit permission, `embed: true` includes the **entire** local ZIP in the URL and the tool response.                             |
| `migration_plan`, `migration_diff`, `migration_preview_reuse` | Pass `fromMigrationVersion` such as `v1` and optionally `toMigrationVersion`. Review the current plan, changed fields and earlier decisions before editing a rule.                                                                                                        |
| `migration_upgrade_rules`                                     | Preview patches for older rules and missing fixture expectations. Limit the preview with `fromMigrationVersion` or omit it to check all transitions.                                                                                                                      |
| `migration_release`                                           | Pass a newer `migrationVersion`, for example `v2`. Saves local migration files and runs strict checks. Nothing is published.                                                                                                                                              |
| `migration_scaffold`                                          | Supply `fromMigrationVersion` for one transition or omit it to refresh all current transitions.                                                                                                                                                                           |
| `migration_doctor`, `migration_verify`                        | Check every transition. Both use `strict: true` by default. Verification also executes the generated deprecation callbacks.                                                                                                                                               |
| `migration_fuzz`                                              | Exercise random inputs with optional `iterations` (default 25) and `seed` (default 1).                                                                                                                                                                                    |

## Rename the banner button

Suppose you want to keep the old button text, rename its field and add
an optional icon. Keep the snapshot of any version used in saved posts.

1. Read the source with `read_types`, then use `update_types` with the
   returned hash. Rename `buttonText` to `buttonLabel` and give `icon` an
   empty default. Update the editor and save components in the project.
2. Call `migration_release` with `migrationVersion: "v2"`. If the snapshot
   was saved and the release stopped for review, inspect
   `error.data.report.failures`. Call `migration_diff` with
   `fromMigrationVersion: "v1"` and check `data.report.blocks[].questions`.
3. Ask the owner "Should the new button label use the text already saved
   in each post?" If they agree, set `buttonLabel: 'buttonText'` in
   `renameMap`. Leave `icon` independent. Clear the matching TODO and
   unresolved entry after you have reviewed the change.
4. Use `migration_upgrade_rules` to preview any missing test cases. Check
   that a custom label survives the rename and that the icon starts empty.
   Review and apply the relevant patch in the project. This tool only
   previews changes.
5. Run `migration_scaffold`, `migration_doctor`, `migration_verify` and
   `migration_fuzz`. For verification, inspect `data.report.verifiedVersions`
   and `data.output`. If a strict check fails, use `error.data.report.failures`
   to find the omitted test or decision. Check the code and rebuild before
   packaging.
   See [migration decisions](../guides/migrations.md) for expected values
   and explicit approvals.

## Discover CLI metadata

The separate `mcp list`, `mcp sync` and `mcp call` commands retain the three
hyphenated migration tool names. Configured schema sources describe external
tools for those commands. The stdio server only runs the fixed tools above.

```bash
wp-typia mcp list
```

Lists all available tool groups, including the built-in `wp-typia` namespace and any external schema sources configured in `package.json`.

```bash
wp-typia mcp list --format json
```

Returns machine-readable JSON for agent consumption.

## Syncing tool schemas

```bash
wp-typia mcp sync
```

Generates TypeScript type definitions and a registry JSON from all tool groups (built-in + external) into `.wp-typia/mcp/`.

## Built-in tools

Run the following commands from a migration-enabled project with a saved `v1`
snapshot and a newer current schema. Use wp-typia 0.30.0 or later. Older CLI
versions can list these tools but reject the `--tool` flag.

`migration-plan` and `migration-diff` read the project without running sync
scripts. `migration-scaffold` writes files. Only the three built-in tools in
the `wp-typia` namespace can be called. External schemas are available for
discovery and sync.

### migration-diff

Shows the migration diff between two schema versions.

```bash
wp-typia mcp call \
  --tool migration-diff \
  --from-migration-version v1 \
  --to-migration-version current \
  --format json
```

Read `result.summaries` for one entry per block. Each entry contains
`blockName`, `diff` and `riskSummary`. For example,
`diff.summary.renameCandidates` lists proposed attribute renames.

### migration-plan

Previews the migration plan for a workspace.

```bash
wp-typia mcp call \
  --tool migration-plan \
  --from-migration-version v1 \
  --format json
```

Check `result.includedBlocks` and `result.skippedBlocks` before scaffolding.
The plan includes the same per-block summaries as the diff, the target version
and the next CLI commands.

### migration-scaffold

Scaffolds migration rule files for a specific version transition.

```bash
wp-typia mcp call \
  --tool migration-scaffold \
  --from-migration-version v1 \
  --to-migration-version current \
  --format json
```

Review the plan first. This call generates missing rules and fixtures and
refreshes the verification and fuzz scripts. Existing rules and fixtures stay
in place. `result.scaffolded` lists each block and its project-relative
`rulePath`. Review the files and run `wp-typia migrate doctor --all` before
verification.

## External schema sources

Projects can define additional MCP tool groups via `package.json`:

```json
{
  "wp-typia": {
    "mcp": {
      "schemaSources": [
        {
          "namespace": "my-plugin",
          "path": "./mcp-tools.json"
        }
      ]
    }
  }
}
```

For example, save the following array in `mcp-tools.json` next to `package.json`
and run `wp-typia mcp list --format json`. Look for `ping` in the `my-plugin`
group. The tool is listed for discovery. `mcp call` accepts only the built-in
migration tools.

```json
[{ "name": "ping", "description": "Check the plugin connection" }]
```

The `wp-typia` namespace is reserved. If one external source fails to load,
the CLI lists only the built-in group. Check all paths and JSON files if
an external group is missing.

## sync-typia-llm integration

If your project defines a `sync` script, `wp-typia sync` runs that script.
Include `sync-typia-llm` there to generate `*.llm.application.json` artifacts.
Otherwise, the CLI runs `sync-types` followed by any configured `sync-rest`,
`sync-typia-llm` and `sync-ai` scripts in that order.
