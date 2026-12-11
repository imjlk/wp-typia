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

The `wp-typia` namespace exposes three migration tools:

### migration-diff

Shows the migration diff between two schema versions.

```bash
wp-typia mcp call \
  --tool migration-diff \
  --from-migration-version v1 \
  --to-migration-version v3
```

Returns auto/manual items, rename candidates, and risk summary as JSON.

### migration-plan

Previews the migration plan for a workspace.

```bash
wp-typia mcp call \
  --tool migration-plan \
  --from-migration-version v1
```

Lists which blocks need migration and their risk summaries.

### migration-scaffold

Scaffolds migration rule files for a specific version transition.

```bash
wp-typia mcp call \
  --tool migration-scaffold \
  --from-migration-version v1 \
  --to-migration-version v3
```

Generates rename maps, transform stubs, and verify/fuzz harnesses.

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
