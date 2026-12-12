---
title: MCP Tools
description: Built-in MCP tools exposed by wp-typia for AI agent discovery and execution.
---

## Overview

wp-typia exposes migration diagnostics as self-describing MCP (Model Context Protocol) tools. AI agents can discover and invoke these tools without memorizing CLI flags.

## Discovering tools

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
