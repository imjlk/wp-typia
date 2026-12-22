import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';

import {
  cleanupMigrationTempRoot,
  createMigrationTempRoot,
  createMultiBlockMigrationProject,
  createVersionedMigrationProject,
} from '../../wp-typia-project-tools/tests/helpers/migration-test-harness.js';
import { entryPath, runCapturedCommand } from './cli-package-test-helpers';
import {
  dispatchMcpCommand,
  printMcpSyncSummary,
  printMcpToolGroupSummary,
} from '../src/commands/mcp';

test('MCP server rejects invalid settings before taking over stdio', async () => {
  const cwd = createMigrationTempRoot('wp-typia-serve-');
  const lines: string[] = [];
  try {
    for (const [args, flags] of [
      [['extra'], {}],
      [[], { tool: 'migration-plan' }],
      [[], { root: 'missing-directory' }],
    ] as const) {
      await expect(dispatchMcpCommand({
        cwd, flags, positionals: ['mcp', 'serve', ...args],
        userConfig: {}, printLine: (line) => lines.push(line),
      })).rejects.toMatchObject({ code: 'invalid-argument' });
    }
    expect(lines).toEqual([]);
  } finally {
    cleanupMigrationTempRoot(cwd);
  }
});

test('MCP list human output uses an injected PrintLine', () => {
  const lines: string[] = [];

  printMcpToolGroupSummary(
    [
      {
        namespace: 'demo',
        toolCount: 2,
        tools: ['ping', 'pong'],
      },
    ],
    (line) => lines.push(line),
  );

  expect(lines).toEqual(['demo (2)', '  - ping', '  - pong']);
});

test('MCP sync human output uses an injected PrintLine', () => {
  const lines: string[] = [];

  printMcpSyncSummary(
    {
      commandCount: 2,
      groups: [
        {
          namespace: 'demo',
          tools: [],
        },
      ],
      outputDir: '/tmp/wp-typia-mcp',
    },
    (line) => lines.push(line),
  );

  expect(lines).toEqual([
    'Synced 2 MCP tools across 1 namespaces into /tmp/wp-typia-mcp.',
  ]);
});

function call(cwd: string, tool: string, ...args: string[]) {
  return runCapturedCommand(
    'node',
    [entryPath, 'mcp', 'call', '--tool', tool, ...args, '--format', 'json'],
    { cwd },
  );
}

test(
  'the packaged CLI returns structured migration previews and scaffolds only on request',
  () => {
    const cwd = createMigrationTempRoot('wp-typia-mcp-tools-');
    try {
      createVersionedMigrationProject(cwd);
      const plan = call(cwd, 'migration-plan', '--from-migration-version', 'v1');
      expect(plan.status).toBe(0);
      const { result } = JSON.parse(plan.stdout);
      expect(result.includedBlocks).toEqual(['create-block/migration-smoke']);
      expect(result.targetMigrationVersion).toBe('v3');
      expect(result.summaries[0].riskSummary.additive.count).toBe(1);
      const diff = call(
        cwd,
        'migration-diff',
        '--from-migration-version=v1',
        '--to-migration-version=v3',
      );
      expect(diff.status).toBe(0);
      expect(JSON.parse(diff.stdout).result.summaries).toEqual(result.summaries);
      const rule = 'src/migrations/rules/v1-to-v3.ts';
      expect(fs.existsSync(path.join(cwd, rule))).toBe(false);
      const args = [
        '--from-migration-version',
        'v1',
        '--to-migration-version',
        'current',
      ];
      const generated = call(cwd, 'migration-scaffold', ...args);
      expect(generated.status).toBe(0);
      expect(JSON.parse(generated.stdout).result.scaffolded).toEqual([
        { blockName: 'create-block/migration-smoke', rulePath: rule },
      ]);
      const file = path.join(cwd, rule);
      fs.appendFileSync(file, '\n// Keep this custom rule.\n');
      expect(call(cwd, 'migration-scaffold', ...args).status).toBe(0);
      expect(fs.readFileSync(file, 'utf8')).toContain('Keep this custom rule.');
    } finally {
      cleanupMigrationTempRoot(cwd);
    }
  },
  { timeout: 60_000 },
);

test('MCP previews include only blocks present at the source version', () => {
  const cwd = createMigrationTempRoot('wp-typia-mcp-multi-');
  try {
    createMultiBlockMigrationProject(cwd, { includeLegacyChild: false });
    const plan = call(cwd, 'migration-plan', '--from-migration-version', 'v1');
    expect(plan.status).toBe(0);
    const { result } = JSON.parse(plan.stdout);
    expect(result.includedBlocks).toEqual(['create-block/multi-parent']);
    expect(result.skippedBlocks).toEqual(['create-block/multi-parent-item']);
  } finally {
    cleanupMigrationTempRoot(cwd);
  }
});

test(
  'MCP previews never run sync-types for a missing manifest',
  () => {
    const cwd = createMigrationTempRoot('wp-typia-mcp-missing-');
    try {
      createVersionedMigrationProject(cwd);
      const pkg = path.join(cwd, 'package.json');
      fs.writeFileSync(
        pkg,
        JSON.stringify({
          ...JSON.parse(fs.readFileSync(pkg, 'utf8')),
          scripts: { 'sync-types': 'node sync.cjs' },
        }),
      );
      fs.writeFileSync(
        path.join(cwd, 'sync.cjs'),
        "require('node:fs').writeFileSync('ran-sync', 'yes');",
      );
      fs.unlinkSync(path.join(cwd, 'typia.manifest.json'));
      for (
        const tool of
        ['migration-diff', 'migration-plan', 'migration-scaffold']
      ) {
        const output = call(cwd, tool, '--from-migration-version', 'v1');
        expect(output.status).toBe(1);
        const { error } = JSON.parse(output.stderr || output.stdout);
        expect(error.message).toContain('Missing current manifest');
      }
      expect(fs.existsSync(path.join(cwd, 'ran-sync'))).toBe(false);
      expect(fs.existsSync(path.join(cwd, 'src/migrations/rules'))).toBe(false);
    } finally {
      cleanupMigrationTempRoot(cwd);
    }
  },
  { timeout: 60_000 },
);

test('MCP calls reject unsupported tools and bad labels before writing files', () => {
  const cwd = createMigrationTempRoot('wp-typia-mcp-invalid-');
  try {
    createVersionedMigrationProject(cwd);
    for (const [tool, args, message] of [
      ['custom', ['--from-migration-version', 'v1'], 'non-dispatchable tool'],
      ['migration-diff', [], '--from-migration-version is required'],
      ['migration-scaffold', ['--from-migration-version', '1.0.0'], 'vN'],
      ['migration-scaffold', ['--from-migration-version', 'v1', '--to-migration-version', 'latest'], 'vN'],
    ] as const) {
      const output = call(cwd, tool, ...args);
      expect(output.status).toBe(1);
      const { error } = JSON.parse(output.stderr || output.stdout);
      expect(error.command).toBe('mcp');
      expect(error.code).toBe('invalid-argument');
      expect(error.message).toContain(message);
    }
    expect(fs.existsSync(path.join(cwd, 'src/migrations/rules'))).toBe(false);
  } finally {
    cleanupMigrationTempRoot(cwd);
  }
}, { timeout: 60_000 });
