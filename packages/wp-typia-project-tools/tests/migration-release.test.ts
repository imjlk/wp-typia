import { spawnSync } from 'node:child_process';
import { afterAll, describe, expect, test } from 'bun:test';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  addLegacyVersion,
  cleanupMigrationTempRoot,
  createCurrentProjectFiles,
  createManifestAttribute,
  createMigrationTempRoot,
  createMultiBlockMigrationProject,
  createRemovalProject,
  createVersionedMigrationProject,
  entryPath,
  runCli,
  writeJson,
} from './helpers/migration-test-harness.js';
import {
  doctorProjectMigrations,
  initProjectMigrations,
  releaseProjectVersion,
  scaffoldProjectMigrations,
  snapshotProjectVersion,
} from '../src/runtime/migrations.js';
import { writeMigrationConfig } from '../src/runtime/migration-project.js';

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

function releaseJson(cwd: string, failSync = false) {
  const manifest = path.join(cwd, 'package.json');
  writeJson(manifest, {
    ...readJson(manifest),
    packageManager: 'npm@11.0.0',
    scripts: { 'sync-types': 'node sync.cjs' },
  });
  fs.writeFileSync(path.join(cwd, 'sync.cjs'), [
    "console.log('Syncing block metadata');",
    "console.warn('Only in typia.manifest.json: maxLength');",
    failSync ? "console.error('Invalid block type'); process.exitCode = 1;" : '',
  ].join('\n'));
  return spawnSync(
    'node',
    [
      entryPath,
      'migrate',
      'release',
      '--migration-version',
      'v4',
      '--strict',
      '--format',
      'json',
    ],
    { cwd, encoding: 'utf8' },
  );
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
    'doctor explains how to keep a published v1 and replace only a starter snapshot',
    () => {
      const dir = path.join(tempRoot, 'initial-advice');
      const { lines, renderLine } = captureLines();
      createCurrentProjectFiles(dir);
      const pkg = path.join(dir, 'package.json');
      writeJson(pkg, {
        ...readJson(pkg),
        packageManager: 'npm@11.0.0',
        scripts: {
          'migration:snapshot': 'wp-typia migrate snapshot',
          'migration:release': 'wp-typia migrate release',
        },
      });
      initProjectMigrations(dir, 'v1', { renderLine });
      const doctor = () => doctorProjectMigrations(dir, { all: true, renderLine });
      doctor();
      const file = path.join(dir, 'src/migrations/versions/v1/typia.manifest.json');
      const before = fs.readFileSync(file, 'utf8');
      setCurrentAttribute(dir, 'headline', 'string', 'Sale');
      lines.length = 0;
      expect(doctor).toThrow('Migration doctor failed');
      const report = lines.join('\n');
      expect(report).toContain('WARN Initial snapshot');
      expect(report).toContain('FAIL Generated typia-migration-registry.php');
      expect(report).toContain('If anyone has saved v1 content, keep v1');
      expect(report).toContain('npm run migration:release -- --migration-version v2');
      expect(report).toContain('Only if v1 has never shipped');
      expect(report).toContain('npm run migration:snapshot -- --migration-version v1 --force');
      expect(report).not.toContain('migrate scaffold');

      const cli = spawnSync(
        'node',
        [entryPath, 'migrate', 'doctor', '--all', '--format', 'json'],
        { cwd: dir, encoding: 'utf8' },
      );
      expect(cli.status).toBe(1);
      const error = JSON.parse(cli.stderr).error;
      expect(error.message).toContain('Only if v1 has never shipped');
      expect(error.message).toContain('npm run migration:release -- --migration-version v2');
      expect(fs.readFileSync(file, 'utf8')).toBe(before);

      snapshotProjectVersion(dir, 'v1', { force: true, renderLine });
      expect(readJson(file).attributes.headline).toBeDefined();
      lines.length = 0;
      doctor();
      expect(lines.join('\n')).not.toContain('Initial snapshot');

      fs.appendFileSync(path.join(dir, 'src/save.tsx'), '\n// custom saved markup\n');
      doctor();
      expect(lines.join('\n')).toContain('WARN Initial snapshot');
      expect(lines.join('\n')).toContain('Only if v1 has never shipped');
      expect(lines.join('\n')).toContain('PASS Migration doctor summary');
    },
    { timeout: RELEASE_TIMEOUT_MS },
  );

  test('doctor never suggests forcing damaged or historical snapshots', () => {
    const dir = path.join(tempRoot, 'damaged-initial');
    createCurrentProjectFiles(dir);
    const { lines, renderLine } = captureLines();
    initProjectMigrations(dir, 'v1', { renderLine });
    fs.writeFileSync(path.join(dir, 'src/migrations/versions/v1/typia.manifest.json'), '{}');
    expect(() => doctorProjectMigrations(dir, { all: true, renderLine })).toThrow();
    expect(lines.join('\n')).toContain('Restore');
    expect(lines.join('\n')).not.toContain('--force');

    const released = path.join(tempRoot, 'released-v1');
    createVersionedMigrationProject(released);
    setCurrentAttribute(released, 'headline', 'string', 'Sale');
    lines.length = 0;
    expect(() => doctorProjectMigrations(released, { all: true, renderLine })).toThrow();
    expect(lines.join('\n')).not.toContain('Initial snapshot');
    expect(lines.join('\n')).not.toContain('--force');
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

  test('structured releases keep sync warnings and verification progress inside one result', () => {
    const cwd = path.join(tempRoot, 'release-success-json');
    createVersionedMigrationProject(cwd);
    setCurrentAttribute(cwd, 'subtitle', 'string', '');
    const cli = releaseJson(cwd);
    expect(cli.status).toBe(0);
    expect(cli.stderr).toBe('');
    const { ok, data } = JSON.parse(cli.stdout);
    expect(ok).toBe(true);
    expect(data.subcommand).toBe('release');
    expect(data.mode).toBe('apply');
    expect(data.report.migrationVersion).toBe('v4');
    expect(data.report.verifiedVersions).toEqual(['v1', 'v3']);
    expect(data.report.warnings.join('\n')).toContain('Only in typia.manifest.json');
    expect(data.report.summary).toContain('Released migration version v4');
  }, RELEASE_TIMEOUT_MS);

  test('verification failures after the snapshot retain the child diagnostic in the release report', () => {
    const cwd = path.join(tempRoot, 'release-verification-failed-json');
    createVersionedMigrationProject(cwd);
    setCurrentAttribute(cwd, 'subtitle', 'string', '');
    const runner = path.join(cwd, 'node_modules/.bin/ttsx');
    fs.unlinkSync(runner);
    fs.writeFileSync(runner, [
      '#!/usr/bin/env node',
      "console.log('Checking older blocks');",
      "console.error('Unexpected saved value');",
      'process.exitCode = 1;',
    ].join('\n'), { flag: 'wx', mode: 0o755 });
    const cli = releaseJson(cwd);
    expect(cli.status).toBe(1);
    expect(cli.stdout).toBe('');
    const { error } = JSON.parse(cli.stderr);
    expect(error.userMessage).toContain('new version was saved');
    expect(error.data.report.failures.join('\n')).toContain('Unexpected saved value');
    expect(error.data.report.warnings.join('\n')).toContain('Only in typia.manifest.json');
  }, RELEASE_TIMEOUT_MS);

  test('a failed sync returns its diagnostic before saving a release snapshot', () => {
    const cwd = path.join(tempRoot, 'release-sync-failed-json');
    createVersionedMigrationProject(cwd);
    setCurrentAttribute(cwd, 'subtitle', 'string', '');
    const cli = releaseJson(cwd, true);
    expect(cli.status).toBe(1);
    expect(cli.stdout).toBe('');
    const { error } = JSON.parse(cli.stderr);
    expect(error.message).toContain('Invalid block type');
    expect(error.userMessage).not.toContain('new version was saved');
    expect(fs.existsSync(path.join(cwd, 'src/migrations/versions/v4'))).toBe(false);
  }, RELEASE_TIMEOUT_MS);

  test(
    'structured release errors explain what was saved and retain failed checks',
    () => {
      const cwd = path.join(tempRoot, 'release-review-json');
      createVersionedMigrationProject(cwd);
      setCurrentAttribute(cwd, 'isVisible', 'string', 'yes');
      const cli = releaseJson(cwd);
      expect(cli.status).toBe(1);
      expect(cli.stdout).toBe('');
      const { error } = JSON.parse(cli.stderr);
      expect(error.data.report.warnings.join('\n')).toContain('Only in typia.manifest.json');
      expect(error.userMessage).toContain('new version was saved');
      expect(error.nextAction).toContain('wp-typia migrate doctor --all');
      expect(error.nextAction).not.toContain('--force');
      expect(error.data.subcommand).toBe('release');
      expect(error.data.report.failures.join('\n')).toContain('isVisible: type-change');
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

  test('strict release leaves the edge available for review and never carries old approvals forward', () => {
    const cwd = path.join(tempRoot, 'strict-release');
    createRemovalProject(cwd);
    const { lines, renderLine } = captureLines();
    scaffoldProjectMigrations(cwd, { fromMigrationVersion: 'v1', renderLine });
    const root = path.join(cwd, 'src/migrations/fixtures');
    const file = path.join(root, 'v1-to-v3.json');
    writeJson(file, { ...readJson(file), approvedDrops: { title: 'Retire the old heading.' } });
    doctorProjectMigrations(cwd, { all: true, strict: true, renderLine });
    setCurrentAttribute(cwd, 'edition', 'number', 4);
    const result = spawnSync('node', [
      entryPath, 'migrate', 'release', '--migration-version', 'v4', '--strict', '--format', 'text',
    ], { cwd, encoding: 'utf8' });
    expect(result.status).toBe(1);
    expect(result.stdout).toContain('approvedDrops["title"]');
    expect(result.stdout).toContain('migration:verify -- --strict');
    expect(result.stdout).not.toContain('Released migration version');
    expect(readJson(path.join(root, 'v1-to-v4.json')).approvedDrops).toBeUndefined();
    expect(readJson(file).approvedDrops).toEqual({ title: 'Retire the old heading.' });
    lines.length = 0;
    doctorProjectMigrations(cwd, { fromMigrationVersion: 'v3', strict: true, renderLine });
    expect(lines.join('\n')).not.toContain('approvedDrops');
  }, RELEASE_TIMEOUT_MS);

  for (const needsReview of [false, true]) {
    test(
      `release forwards dropped-value warnings when review is ${needsReview ? 'required' : 'unnecessary'}`,
      () => {
        const dir = path.join(tempRoot, `release-warning-${needsReview}`);
        createRemovalProject(dir);
        setCurrentAttribute(dir, needsReview ? 'content' : 'edition', 'number', 4);
        const { lines, renderLine } = captureLines();
        const release = () => releaseProjectVersion(dir, 'v4', { renderLine });
        if (needsReview) {
          expect(release).toThrow('Migration release v4 needs review.');
        } else {
          release();
          expect(lines.join('\n')).toContain('Released migration version v4');
        }
        const warnings = lines.filter((line) =>
          line.startsWith('WARN Value loss '),
        );
        expect(warnings).toHaveLength(1);
        expect(warnings[0]).toContain('v1: title is not in the current schema');
      },
      { timeout: RELEASE_TIMEOUT_MS },
    );
  }

  test('an unchanged release keeps the reviewed migration history intact', () => {
    const cwd = path.join(tempRoot, 'same-version-input');
    createVersionedMigrationProject(cwd);
    const root = path.join(cwd, 'src/migrations');
    const source = path.join(cwd, 'src/save.tsx');
    const original = fs.readFileSync(source, 'utf8');
    fs.writeFileSync(path.join(cwd, 'src/format.ts'), "export const format = 'plain';\n");
    fs.writeFileSync(source, "import { format } from './format';\n" + original);
    snapshotProjectVersion(cwd, 'v3', { renderLine() {} });
    scaffoldProjectMigrations(cwd, { fromMigrationVersion: 'v1', renderLine() {} });
    const files = () => fs.readdirSync(root, { recursive: true, encoding: 'utf8' })
      .filter((name) => fs.statSync(path.join(root, name)).isFile())
      .sort().map((name) => [name, fs.readFileSync(path.join(root, name), 'utf8')]);
    const before = files();
    const meta = path.join(cwd, 'block.json');
    const block = readJson(meta);
    block.editorScript = 'file:./rebuilt.js';
    block.title = 'Another title';
    block.attributes = Object.fromEntries(Object.entries(block.attributes).reverse());
    writeJson(meta, block);
    expect(() => runCli('node', [
      entryPath, 'migrate', 'release', '--migration-version', 'v4',
    ], { cwd })).toThrow(/No migration changes since v3/);
    expect(files()).toEqual(before);
    expect(fs.existsSync(path.join(root, 'versions/v4'))).toBe(false);
  }, { timeout: RELEASE_TIMEOUT_MS });

  test(
    'a save-only release compares the captured source and keeps earlier rules',
    () => {
      const dir = path.join(tempRoot, 'save-only-release');
      createVersionedMigrationProject(dir);
      const root = path.join(dir, 'src/migrations');
      scaffoldProjectMigrations(dir, { fromMigrationVersion: 'v1', renderLine() {} });
      const prior = path.join(root, 'rules/v1-to-v3.ts');
      const before = fs.readFileSync(prior, 'utf8');
      fs.writeFileSync(path.join(dir, 'src/save.tsx'), 'export default function Save() { return null; }\n');
      const { lines, renderLine } = captureLines();
      releaseProjectVersion(dir, 'v4', { renderLine });
      expect(fs.readFileSync(prior, 'utf8')).toBe(before);
      expect(lines.join('\n')).toContain('v1-to-v3.ts');
      expect(lines.join('\n')).toContain('migrate preview-reuse --from-migration-version v1');
      expect(lines.join('\n')).not.toContain('nothing to migrate');
      expect(lines.join('\n')).toContain('v1 -> v4, v3 -> v4');
    },
    { timeout: RELEASE_TIMEOUT_MS },
  );

  test(
    'changing supports on just the child allows the whole workspace to advance',
    () => {
      const dir = path.join(tempRoot, 'new-child-supports');
      createMultiBlockMigrationProject(dir);
      snapshotProjectVersion(dir, 'v3', { renderLine() {} });
      expect(() => releaseProjectVersion(dir, 'v4')).toThrow('No migration changes');
      const file = path.join(dir, 'src/blocks/multi-parent-item/block.json');
      writeJson(file, { ...readJson(file), supports: { align: ['wide'] } });
      const { lines, renderLine } = captureLines();
      releaseProjectVersion(dir, 'v4', { renderLine });
      expect(lines.join('\n')).not.toContain('nothing to migrate');
      const snapshot = path.join(dir, 'src/migrations/versions/v4/multi-parent-item');
      expect(readJson(path.join(snapshot, 'block.json')).supports).toEqual({ align: ['wide'] });
    },
    { timeout: RELEASE_TIMEOUT_MS },
  );

  test('an API version change alone is a migration change', () => {
    const dir = path.join(tempRoot, 'new-api-version');
    createVersionedMigrationProject(dir);
    const file = path.join(dir, 'src/migrations/versions/v3/block.json');
    writeJson(file, { ...readJson(file), apiVersion: 2 });
    const { lines, renderLine } = captureLines();
    releaseProjectVersion(dir, 'v4', { renderLine });
    expect(lines.join('\n')).toContain('Released migration version v4');
  }, { timeout: RELEASE_TIMEOUT_MS });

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

  test('scaffold supplies missing rule helpers and respects an existing module', () => {
    const dir = path.join(tempRoot, 'missing-rule-helpers');
    createVersionedMigrationProject(dir);
    const root = path.join(dir, 'src/migrations');
    const helper = path.join(root, 'helpers.ts');
    const scaffold = () => scaffoldProjectMigrations(dir, {
      fromMigrationVersion: 'v1',
      renderLine() {},
    });
    fs.appendFileSync(helper, '\n// Project-specific transformation.\n');
    const original = fs.readFileSync(helper, 'utf8');
    scaffold();
    expect(fs.readFileSync(helper, 'utf8')).toBe(original);
    const rule = path.join(root, 'rules/v1-to-v3.ts');
    const savedRule = fs.readFileSync(rule, 'utf8');
    fs.renameSync(helper, path.join(root, 'helpers.js'));
    scaffold();
    expect(fs.existsSync(helper)).toBe(false);
    fs.unlinkSync(path.join(root, 'helpers.js'));
    scaffold();
    expect(fs.readFileSync(helper, 'utf8')).toContain('export function resolveMigrationAttribute');
    expect(fs.readFileSync(rule, 'utf8')).toBe(savedRule);
  });

  test('snapshot preserves older files unless explicitly refreshed and keeps the current label', () => {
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
    const versionDir = path.join(projectDir, 'src/migrations/versions/v1');
    const before = fs.readdirSync(versionDir).map((file) =>
      fs.readFileSync(path.join(versionDir, file), 'utf8'),
    );
    const released = captureLines();
    snapshotProjectVersion(projectDir, 'v1', {
      renderLine: released.renderLine,
    });
    expect(released.lines.join('\n')).toContain(
      'WARN Snapshot v1: preserved',
    );
    expect(released.lines.join('\n')).toContain('--force');
    expect(fs.readdirSync(versionDir).map((file) =>
      fs.readFileSync(path.join(versionDir, file), 'utf8'),
    )).toEqual(before);
    const forced = runCli('node', [
      entryPath, 'migrate', 'snapshot', '--migration-version', 'v1', '--force',
    ], { cwd: projectDir });
    expect(forced).toContain('WARN Snapshot v1: overwrote');
    expect(readJson(path.join(versionDir, 'block.json')).attributes.subtitle).toBeDefined();
    expect(fs.readFileSync(path.join(projectDir, 'src/migrations/config.ts'), 'utf8'))
      .toMatch(/currentMigrationVersion: ['"]v4['"]/);

    const refreshed = captureLines();
    snapshotProjectVersion(projectDir, 'v4', {
      renderLine: refreshed.renderLine,
    });
    expect(refreshed.lines.join('\n')).toContain(
      'NOTE Snapshot v4: refreshed with changed attributes.',
    );
  });

  test('a repeated init leaves the history intact and never runs sync-types', () => {
    const dir = path.join(tempRoot, 'repeat-init');
    createVersionedMigrationProject(dir);
    const config = path.join(dir, 'src/migrations/config.ts');
    const before = fs.readFileSync(config, 'utf8');
    writeJson(path.join(dir, 'package.json'), {
      ...readJson(path.join(dir, 'package.json')),
      scripts: { 'sync-types': 'exit 42' },
    });
    const { lines, renderLine } = captureLines();
    const state = initProjectMigrations(dir, 'v1', { renderLine });
    expect(state.config.currentMigrationVersion).toBe('v3');
    expect(lines.join('\n')).toContain('already initialized');
    expect(fs.readFileSync(config, 'utf8')).toBe(before);
    fs.unlinkSync(config);
    expect(() => initProjectMigrations(dir, 'v1')).toThrow(/Restore.*config\.ts/);
    expect(fs.existsSync(config)).toBe(false);
  });

  test('retrying init refuses incomplete history without recapturing it', () => {
    const dir = path.join(tempRoot, 'partial-init');
    createCurrentProjectFiles(dir);
    const { renderLine } = captureLines();
    initProjectMigrations(dir, 'v1', { renderLine });
    const root = path.join(dir, 'src/migrations/versions/v1');
    const metadata = path.join(root, 'block.json');
    const manifest = path.join(root, 'typia.manifest.json');
    const original = fs.readFileSync(metadata, 'utf8');
    setCurrentAttribute(dir, 'subtitle', 'string', 'newer source');
    fs.unlinkSync(manifest);
    const retry = () => initProjectMigrations(dir, 'v1', { renderLine });
    expect(retry).toThrow(/Restore .*typia\.manifest\.json/);
    expect(fs.existsSync(manifest)).toBe(false);
    expect(fs.readFileSync(metadata, 'utf8')).toBe(original);
    fs.rmSync(root, { recursive: true });
    expect(retry).toThrow(/Restore .*block\.json/);
    expect(fs.existsSync(root)).toBe(false);
  });

  test('a failed initial sync can be retried without a partially initialized project', () => {
    const dir = path.join(tempRoot, 'retry-init');
    createCurrentProjectFiles(dir);
    const file = path.join(dir, 'package.json');
    const manifest = readJson(file);
    writeJson(file, { ...manifest, scripts: { 'sync-types': 'exit 42' } });
    const { lines, renderLine } = captureLines();
    expect(() => initProjectMigrations(dir, 'v1', { renderLine })).toThrow('sync-types');
    expect(fs.existsSync(path.join(dir, 'src/migrations/config.ts'))).toBe(false);
    writeJson(file, manifest);
    initProjectMigrations(dir, 'v1', { renderLine });
    expect(lines.join('\n')).toContain('original release');
    expect(fs.existsSync(path.join(dir, 'src/migrations/versions/v1/save.tsx'))).toBe(true);
  });

  test('a broken current save cannot replace a working snapshot or leave a partial new one', () => {
    const dir = path.join(tempRoot, 'broken-current-save');
    createMultiBlockMigrationProject(dir);
    const root = path.join(dir, 'src/migrations/versions');
    const file = path.join(root, 'v3/multi-parent/save.tsx');
    const original = fs.readFileSync(file, 'utf8');
    fs.appendFileSync(path.join(dir, 'src/blocks/multi-parent/save.tsx'), '\n// local edit\n');
    fs.writeFileSync(path.join(dir, 'src/blocks/multi-parent-item/save.tsx'), ' ');
    for (const version of ['v3', 'v4']) {
      expect(() => snapshotProjectVersion(dir, version)).toThrow('multi-parent-item/save.tsx');
      expect(fs.readFileSync(file, 'utf8')).toBe(original);
      expect(fs.existsSync(path.join(root, 'v4'))).toBe(false);
    }
  });

  for (const [file, invalid] of [
    ['v3/typia.manifest.json', null],
    ['v3/block.json', '{'],
    ['v3/save.tsx', '  '],
    ['v1/typia.manifest.json', '{}'],
  ] as const) {
    test(`release checks ${file} before writing a new version`, () => {
      const dir = path.join(tempRoot, 'incomplete-' + file.replace('/', '-'));
      createVersionedMigrationProject(dir);
      const root = path.join(dir, 'src/migrations');
      const target = path.join(root, 'versions', file);
      if (invalid === null) fs.unlinkSync(target);
      else fs.writeFileSync(target, invalid);
      const config = fs.readFileSync(path.join(root, 'config.ts'), 'utf8');
      expect(() => releaseProjectVersion(dir, 'v4')).toThrow(file);
      expect(fs.existsSync(path.join(root, 'versions/v4'))).toBe(false);
      expect(fs.readFileSync(path.join(root, 'config.ts'), 'utf8')).toBe(config);
      expect(fs.existsSync(path.join(root, 'rules/v1-to-v4.ts'))).toBe(false);
    });
  }

  test('snapshot preflights every block and respects children added after v1', () => {
    const dir = path.join(tempRoot, 'multi-block-history');
    createMultiBlockMigrationProject(dir, { includeLegacyChild: false });
    const versions = path.join(dir, 'src/migrations/versions');
    const child = path.join(versions, 'v3/multi-parent-item/save.tsx');
    const save = fs.readFileSync(child);
    fs.unlinkSync(child);
    expect(() => snapshotProjectVersion(dir, 'v4')).toThrow('multi-parent-item/save.tsx');
    expect(fs.existsSync(path.join(versions, 'v4'))).toBe(false);
    fs.writeFileSync(child, save);
    snapshotProjectVersion(dir, 'v4', { renderLine() {} });
    expect(fs.existsSync(path.join(versions, 'v4/multi-parent-item/save.tsx'))).toBe(true);
    expect(fs.existsSync(path.join(versions, 'v1/multi-parent-item'))).toBe(false);
  });

  test('snapshot does not reconstruct a missing configured version from later source', () => {
    const dir = path.join(tempRoot, 'missing-older-folder');
    createVersionedMigrationProject(dir);
    const v1 = path.join(dir, 'src/migrations/versions/v1');
    fs.rmSync(v1, { recursive: true });
    expect(() => snapshotProjectVersion(dir, 'v1')).toThrow(/Restore.*versions\/v1/);
    expect(fs.existsSync(v1)).toBe(false);
  });

  test('an empty workspace cannot release a version or relabel populated history', () => {
    const dir = path.join(tempRoot, 'empty-release');
    createMultiBlockMigrationProject(dir);
    const root = path.join(dir, 'src/migrations');
    writeMigrationConfig(dir, {
      blocks: [],
      currentMigrationVersion: 'v3',
      snapshotDir: 'src/migrations/versions',
      supportedMigrationVersions: ['v1', 'v3'],
    });
    const config = fs.readFileSync(path.join(root, 'config.ts'), 'utf8');
    expect(() => releaseProjectVersion(dir, 'v4')).toThrow('Add a block');
    expect(() => snapshotProjectVersion(dir, 'v4')).toThrow('existing files');
    expect(fs.readFileSync(path.join(root, 'config.ts'), 'utf8')).toBe(config);
    expect(fs.existsSync(path.join(root, 'versions/v3/empty-workspace.json'))).toBe(false);
    expect(fs.existsSync(path.join(root, 'versions/v4'))).toBe(false);
  });

  test('an empty version folder cannot make every block look newly introduced', () => {
    const dir = path.join(tempRoot, 'empty-older-folder');
    createMultiBlockMigrationProject(dir, { includeLegacyChild: false });
    const versions = path.join(dir, 'src/migrations/versions');
    fs.rmSync(path.join(versions, 'v1/multi-parent'), { recursive: true });
    expect(() => snapshotProjectVersion(dir, 'v4')).toThrow('versions/v1');
    const record = path.join(versions, 'v1/empty-workspace.json');
    for (const invalid of ['{', '{"version":"v2","blocks":[]}', '{"version":"v1","blocks":["a"]}']) {
      fs.writeFileSync(record, invalid);
      expect(() => snapshotProjectVersion(dir, 'v4')).toThrow('versions/v1');
    }
    expect(fs.existsSync(path.join(versions, 'v4'))).toBe(false);
  });

  for (const [folder, file] of [
    ['rules', 'v1-to-v3.ts'],
    ['fixtures', 'v1-to-v3.json'],
  ]) {
    test(`saved ${folder} show that a deleted block existed at v1`, () => {
      const dir = path.join(tempRoot, 'missing-older-block-' + folder);
      createMultiBlockMigrationProject(dir);
      const root = path.join(dir, 'src/migrations');
      const target = path.join(root, folder, 'multi-parent-item');
      fs.mkdirSync(target, { recursive: true });
      fs.writeFileSync(path.join(target, file), folder === 'rules' ? 'export {};' : '[]');
      fs.rmSync(path.join(root, 'versions/v1/multi-parent-item'), { recursive: true });
      expect(() => snapshotProjectVersion(dir, 'v4')).toThrow('versions/v1/multi-parent-item');
      expect(fs.existsSync(path.join(root, 'versions/v4'))).toBe(false);
    });
  }

  test('an older rule still identifies a block after consecutive snapshots are lost', () => {
    const dir = path.join(tempRoot, 'older-rule');
    createMultiBlockMigrationProject(dir);
    const root = path.join(dir, 'src/migrations');
    snapshotProjectVersion(dir, 'v4', { renderLine() {} });
    const target = path.join(root, 'rules/multi-parent-item');
    fs.mkdirSync(target, { recursive: true });
    fs.writeFileSync(path.join(target, 'v1-to-v3.ts'), 'export {};');
    for (const version of ['v1', 'v3']) {
      fs.rmSync(path.join(root, 'versions', version, 'multi-parent-item'), { recursive: true });
    }
    expect(() => snapshotProjectVersion(dir, 'v5')).toThrow('versions/v1/multi-parent-item');
    expect(fs.existsSync(path.join(root, 'versions/v5'))).toBe(false);
  });

  test('release preserves an unregistered snapshot at the requested version', () => {
    const dir = path.join(tempRoot, 'orphaned-future');
    createVersionedMigrationProject(dir);
    const target = path.join(dir, 'src/migrations/versions/v4');
    fs.mkdirSync(target);
    const file = path.join(target, 'save.tsx');
    fs.writeFileSync(file, 'manually preserved');
    expect(() => releaseProjectVersion(dir, 'v4')).toThrow(/v4.*already exists/);
    expect(fs.readFileSync(file, 'utf8')).toBe('manually preserved');
  });
});
