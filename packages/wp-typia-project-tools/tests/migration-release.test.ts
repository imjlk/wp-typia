import { afterAll, describe, expect, test } from 'bun:test';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  addLegacyVersion,
  cleanupMigrationTempRoot,
  createManifestAttribute,
  createMigrationTempRoot,
  createVersionedMigrationProject,
  entryPath,
  runCli,
  writeJson,
} from './helpers/migration-test-harness.js';
import {
  releaseProjectVersion,
  snapshotProjectVersion,
} from '../src/runtime/migrations.js';

const RELEASE_TIMEOUT_MS = 120_000;

function readJson(filePath: string): Record<string, any> {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

/**
 * Adds or changes an attribute of the current block, as a change to
 * `src/types.ts` and a `sync-types` run would.
 */
function setCurrentAttribute(
  projectDir: string,
  name: string,
  type: 'boolean' | 'number' | 'string',
  defaultValue: unknown,
) {
  const blockJsonPath = path.join(projectDir, 'block.json');
  const blockJson = readJson(blockJsonPath);
  blockJson.attributes[name] = { default: defaultValue, type };
  writeJson(blockJsonPath, blockJson);

  const manifestPath = path.join(projectDir, 'typia.manifest.json');
  const manifest = readJson(manifestPath);
  manifest.attributes[name] = createManifestAttribute(type, {
    defaultValue,
    required: false,
  });
  writeJson(manifestPath, manifest);
}

function captureLines() {
  const lines: string[] = [];
  return { lines, renderLine: (line: string) => lines.push(line) };
}

describe('wp-typia migrate release', () => {
  const tempRoot = createMigrationTempRoot('wp-typia-migration-release-');

  afterAll(() => {
    cleanupMigrationTempRoot(tempRoot);
  });

  test(
    'scaffold --all writes an edge from every legacy version',
    () => {
      const projectDir = path.join(tempRoot, 'scaffold-all-project');
      createVersionedMigrationProject(projectDir);
      addLegacyVersion(projectDir, 'v2');

      const output = runCli(
        'node',
        [entryPath, 'migrate', 'scaffold', '--all'],
        { cwd: projectDir },
      );

      const rulesDir = path.join(projectDir, 'src', 'migrations', 'rules');
      expect(fs.existsSync(path.join(rulesDir, 'v1-to-v3.ts'))).toBe(true);
      expect(fs.existsSync(path.join(rulesDir, 'v2-to-v3.ts'))).toBe(true);
      expect(output).toContain('Migration diff: v1 -> v3');
      expect(output).toContain('Migration diff: v2 -> v3');
    },
    { timeout: RELEASE_TIMEOUT_MS },
  );

  test(
    'release snapshots the new version, scaffolds every edge and verifies',
    () => {
      const projectDir = path.join(tempRoot, 'release-success-project');
      createVersionedMigrationProject(projectDir);
      setCurrentAttribute(projectDir, 'subtitle', 'string', '');

      const output = runCli(
        'node',
        [entryPath, 'migrate', 'release', '--migration-version', 'v4'],
        { cwd: projectDir },
      );

      const migrationsDir = path.join(projectDir, 'src', 'migrations');
      expect(
        fs.existsSync(
          path.join(migrationsDir, 'versions', 'v4', 'typia.manifest.json'),
        ),
      ).toBe(true);
      expect(
        fs.existsSync(path.join(migrationsDir, 'rules', 'v1-to-v4.ts')),
      ).toBe(true);
      expect(
        fs.existsSync(path.join(migrationsDir, 'rules', 'v3-to-v4.ts')),
      ).toBe(true);
      expect(
        fs.readFileSync(path.join(migrationsDir, 'config.ts'), 'utf8'),
      ).toMatch(/currentMigrationVersion: ['"]v4['"]/);
      expect(output).toContain(
        'Released migration version v4 with 2 edge(s): v1 -> v4, v3 -> v4',
      );
    },
    { timeout: RELEASE_TIMEOUT_MS },
  );

  test(
    'release stops before verify while a rule needs review',
    () => {
      const projectDir = path.join(tempRoot, 'release-review-project');
      createVersionedMigrationProject(projectDir);
      setCurrentAttribute(projectDir, 'isVisible', 'string', 'yes');

      const { lines, renderLine } = captureLines();
      expect(() =>
        releaseProjectVersion(projectDir, 'v4', { renderLine }),
      ).toThrow('Migration release v4 needs review.');

      const output = lines.join('\n');
      // v1 has no isVisible, so only the v3 edge has the type change.
      expect(output).toContain(
        'FAIL Rule unresolved v3: isVisible: type-change (boolean -> string); transform suggested',
      );
      expect(output).toContain('Release v4 needs review before it ships.');
      expect(output).toContain('migration:scaffold -- --all');
      expect(output).not.toContain('Released migration version');
      // The rule is kept for review.
      expect(
        fs.existsSync(
          path.join(projectDir, 'src', 'migrations', 'rules', 'v3-to-v4.ts'),
        ),
      ).toBe(true);
    },
    { timeout: RELEASE_TIMEOUT_MS },
  );

  test('release refuses a version that is not newer than the current one', () => {
    const projectDir = path.join(tempRoot, 'release-old-version-project');
    createVersionedMigrationProject(projectDir);

    expect(() => releaseProjectVersion(projectDir, 'v3')).toThrow(
      /needs a version newer than the current migration version v3/,
    );
    expect(() => releaseProjectVersion(projectDir, 'v2')).toThrow(
      /migrate snapshot --migration-version v2/,
    );
  });

  test('snapshot warns before it records the wrong schema', () => {
    const projectDir = path.join(tempRoot, 'snapshot-warning-project');
    createVersionedMigrationProject(projectDir);

    const unchanged = captureLines();
    snapshotProjectVersion(projectDir, 'v4', {
      renderLine: unchanged.renderLine,
    });
    expect(unchanged.lines.join('\n')).toContain(
      'NOTE Snapshot v4: the attributes match v3.',
    );

    setCurrentAttribute(projectDir, 'subtitle', 'string', '');
    const released = captureLines();
    snapshotProjectVersion(projectDir, 'v1', {
      renderLine: released.renderLine,
    });
    expect(released.lines.join('\n')).toContain(
      'WARN Snapshot v1: overwrote the attributes of a released migration version.',
    );

    const refreshed = captureLines();
    snapshotProjectVersion(projectDir, 'v4', {
      renderLine: refreshed.renderLine,
    });
    expect(refreshed.lines.join('\n')).toContain(
      'NOTE Snapshot v4: refreshed with changed attributes.',
    );
  });
});
