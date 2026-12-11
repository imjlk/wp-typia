import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { test, expect } from './fixtures/wordpress';

const entry = path.resolve('packages/wp-typia/bin/wp-typia.js');
// Playwright forces color even when CI sets NO_COLOR. Node warns on stderr
// when both are set, which would obscure the CLI's JSON diagnostics.
const env = { ...process.env, FORCE_COLOR: undefined };

test.describe('wp-typia MCP tools and migration CLI', () => {
  test('mcp list includes built-in wp-typia tools', async () => {
    const output = execFileSync(
      'node',
      [entry, 'mcp', 'list', '--format', 'json'],
      { encoding: 'utf8', env },
    );
    const parsed = JSON.parse(output) as {
      groups: Array<{ namespace: string; tools: string[] }>;
    };
    const wpTypiaGroup = parsed.groups.find(
      (g) => g.namespace === 'wp-typia',
    );
    expect(wpTypiaGroup).toBeDefined();
    expect(wpTypiaGroup!.tools).toContain('migration-diff');
    expect(wpTypiaGroup!.tools).toContain('migration-plan');
    expect(wpTypiaGroup!.tools).toContain('migration-scaffold');
  });

  for (const [args, message] of [
    [[], 'A --tool <name> flag is required'],
    [['--tool', 'nonexistent'], 'Unknown or non-dispatchable tool'],
  ] as const) {
    test(`mcp call rejects invalid requests: ${message}`, () => {
      const output = spawnSync(
        'node',
        [entry, 'mcp', 'call', ...args, '--format', 'json'],
        { encoding: 'utf8', env },
      );
      expect(output.status).toBe(1);
      const { error } = JSON.parse(output.stderr);
      expect(error.code).toBe('invalid-argument');
      expect(error.message).toContain(message);
    });
  }

  test('mcp call plans the v1 to v2 rename used in the editor', () => {
    const cwd = path.resolve('.e2e/migration-fixture');
    test.skip(
      !existsSync(cwd) && process.env.WP_TYPIA_REQUIRE_MIGRATION_FIXTURE !== '1',
      'Run node scripts/build-migration-e2e-fixture.mjs to create the v2 plugin.',
    );
    const output = execFileSync('node', [
      entry, 'mcp', 'call', '--tool', 'migration-plan',
      '--from-migration-version', 'v1', '--format', 'json',
    ], { cwd, encoding: 'utf8', env });
    const { result } = JSON.parse(output);
    expect(result.fromMigrationVersion).toBe('v1');
    expect(result.targetMigrationVersion).toBe('v2');
    expect(result.includedBlocks).toEqual(['wp-typia-e2e/migration-fixture']);
    expect(result.summaries[0].diff.summary.renameCandidates).toContainEqual(
      expect.objectContaining({ currentPath: 'show', legacyPath: 'isVisible' }),
    );
  });
});
