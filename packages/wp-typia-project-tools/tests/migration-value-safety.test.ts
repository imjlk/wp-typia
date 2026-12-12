import { afterAll, describe, expect, test } from 'bun:test';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  cleanupMigrationTempRoot,
  createManifestAttribute,
  createMigrationTempRoot,
  createNestedRenameProject,
  createRemovalProject,
  createUnionProject,
  createVersionedMigrationProject,
  entryPath,
  runCli,
  typecheckMigrationProject,
  writeJson,
} from './helpers/migration-test-harness.js';
import {
  createDistinctFixtureValue,
  createRenameFixtureCases,
} from '../src/runtime/migration/migration-fixtures.js';

const TIMEOUT_MS = 120_000;

function readJson(filePath: string): Record<string, any> {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

/** Adds a string attribute to a block.json and manifest pair. */
function addStringAttribute(
  blockJsonPath: string,
  manifestPath: string,
  name: string,
) {
  const blockJson = readJson(blockJsonPath);
  blockJson.attributes[name] = { type: 'string' };
  writeJson(blockJsonPath, blockJson);

  const manifest = readJson(manifestPath);
  manifest.attributes[name] = createManifestAttribute('string', {
    required: false,
  });
  writeJson(manifestPath, manifest);
}

describe('migration value safety', () => {
  const tempRoot = createMigrationTempRoot('wp-typia-migration-value-safety-');

  afterAll(() => {
    cleanupMigrationTempRoot(tempRoot);
  });

  test('a union fixture supplies a valid URI and omits absent optional fields', () => {
    const projectDir = path.join(tempRoot, 'formatted-union');
    createUnionProject(projectDir);
    const migrations = path.join(projectDir, 'src', 'migrations');
    const manifest = readJson(path.join(projectDir, 'typia.manifest.json'));
    const properties = manifest.attributes.linkTarget.ts.union.branches.url.ts.properties;
    properties.href.typia.constraints.format = 'uri';
    properties.id = createManifestAttribute('string', { required: false });
    properties.id.typia.constraints.format = 'uuid';
    properties.contact = createManifestAttribute('string', {
      defaultValue: 'editor@example.org',
    });
    properties.contact.typia.constraints.format = 'email';
    for (const root of [
      projectDir,
      path.join(migrations, 'versions', 'v1'),
      path.join(migrations, 'versions', 'v3'),
    ]) {
      writeJson(path.join(root, 'typia.manifest.json'), manifest);
    }
    runCli('node', [entryPath, 'migrate', 'scaffold', '--all'], { cwd: projectDir });
    const fixture = readJson(path.join(migrations, 'fixtures', 'v1-to-v3.json'));
    const urlCase = fixture.cases.find(
      (entry: { name: string }) => entry.name === 'union:linkTarget:url',
    );
    expect(urlCase.input.linkTarget).toEqual({
      contact: 'editor@example.org',
      href: 'https://example.com/',
      kind: 'url',
    });
  });

  test(
    'fixtures expect added defaults and renamed values, and verify checks them',
    () => {
      const projectDir = path.join(tempRoot, 'expected-values-project');
      createVersionedMigrationProject(projectDir);
      runCli(
        'node',
        [entryPath, 'migrate', 'scaffold', '--from-migration-version', 'v1'],
        {
          cwd: projectDir,
        },
      );

      const fixture = readJson(
        path.join(projectDir, 'src', 'migrations', 'fixtures', 'v1-to-v3.json'),
      );
      const defaultCase = fixture.cases.find(
        (entry: { name: string }) => entry.name === 'default',
      );
      expect(defaultCase.expected).toEqual({ isVisible: false });

      // A transform that ignores the default makes the expected value fail.
      const rulePath = path.join(
        projectDir,
        'src',
        'migrations',
        'rules',
        'v1-to-v3.ts',
      );
      fs.writeFileSync(
        rulePath,
        fs
          .readFileSync(rulePath, 'utf8')
          .replace(
            /export const transforms: TransformMap = \{[\s\S]*?\};/,
            'export const transforms: TransformMap = {\n  isVisible: () => true,\n};',
          ),
      );
      expect(() =>
        runCli(
          'node',
          [entryPath, 'migrate', 'verify', '--from-migration-version', 'v1'],
          {
            cwd: projectDir,
          },
        ),
      ).toThrow(/case default has isVisible = true, expected false/);
    },
    { timeout: TIMEOUT_MS },
  );

  test(
    'a rename fixture moves a value that differs from the default',
    () => {
      const projectDir = path.join(tempRoot, 'expected-rename-project');
      createNestedRenameProject(projectDir);
      runCli(
        'node',
        [entryPath, 'migrate', 'scaffold', '--from-migration-version', 'v1'],
        {
          cwd: projectDir,
        },
      );

      const fixture = readJson(
        path.join(projectDir, 'src', 'migrations', 'fixtures', 'v1-to-v3.json'),
      );
      const renameCase = fixture.cases.find(
        (entry: { name: string }) =>
          entry.name === 'rename:settings.title->settings.label',
      );
      expect(renameCase.input.settings.title).toBe('renamed value');
      expect(renameCase.expected).toEqual({
        'settings.label': 'renamed value',
      });

      const output = runCli('node', [entryPath, 'migrate', 'verify', '--all'], {
        cwd: projectDir,
      });
      expect(output).toContain('Migration verification passed');

      // An expected object matches whatever order its keys are in.
      const { title, ...otherSettings } = renameCase.input.settings;
      const migratedSettings: Record<string, unknown> = {
        ...otherSettings,
        label: title,
      };
      renameCase.expected = {
        settings: Object.fromEntries(Object.entries(migratedSettings).reverse()),
      };
      fs.writeFileSync(
        path.join(projectDir, 'src', 'migrations', 'fixtures', 'v1-to-v3.json'),
        JSON.stringify(fixture, null, '\t'),
      );
      expect(
        runCli('node', [entryPath, 'migrate', 'verify', '--all'], {
          cwd: projectDir,
        }),
      ).toContain('Migration verification passed');
    },
    { timeout: TIMEOUT_MS },
  );

  test('array item renames keep the base input and expect nothing', () => {
    const cases = createRenameFixtureCases(
      { rows: [] },
      {},
      [
        {
          autoApply: true,
          currentPath: 'rows[].label',
          legacyPath: 'rows[].title',
          reason: 'high-confidence compatible field',
          score: 0.9,
        },
      ],
    );

    expect(cases).toEqual([
      { input: { rows: [] }, name: 'rename:rows[].title->rows[].label' },
    ]);
  });

  test('fixture values respect integer type tags and multipleOf', () => {
    const numberAttribute = (constraints: Record<string, unknown>) =>
      ({
        ts: { kind: 'number' },
        typia: { constraints },
        wp: {},
      }) as unknown as Parameters<typeof createDistinctFixtureValue>[0];

    expect(
      createDistinctFixtureValue(
        numberAttribute({ typeTag: 'uint32' }),
        4294967295,
      ),
    ).toBe(4294967294);
    expect(
      createDistinctFixtureValue(numberAttribute({ typeTag: 'uint32' }), 0),
    ).toBe(1);
    expect(
      createDistinctFixtureValue(numberAttribute({ multipleOf: 5 }), 10),
    ).toBe(15);
    expect(
      createDistinctFixtureValue(
        numberAttribute({ maximum: 10, minimum: 10 }),
        10,
      ),
    ).toBeUndefined();
  });

  test(
    'diff and doctor warn about values a removal drops',
    () => {
      const projectDir = path.join(tempRoot, 'value-loss-project');
      createRemovalProject(projectDir);

      const diffOutput = runCli(
        'node',
        [entryPath, 'migrate', 'diff', '--from-migration-version', 'v1'],
        { cwd: projectDir },
      );
      expect(diffOutput).toContain('Values dropped on migration:');
      expect(diffOutput).toContain(
        '  - title: saved values are lost unless renameMap or a transform reads them',
      );

      runCli(
        'node',
        [entryPath, 'migrate', 'scaffold', '--from-migration-version', 'v1'],
        {
          cwd: projectDir,
        },
      );
      const doctorOutput = runCli(
        'node',
        [entryPath, 'migrate', 'doctor', '--all'],
        {
          cwd: projectDir,
        },
      );
      expect(doctorOutput).toContain(
        'NOTE Value loss v1: title is not in the current schema, so saved values are dropped on migration.',
      );
    },
    { timeout: TIMEOUT_MS },
  );

  test('an unrelated attribute of the same type is suggested, not renamed', () => {
    const projectDir = path.join(tempRoot, 'unrelated-rename-project');
    createVersionedMigrationProject(projectDir);
    const v1Dir = path.join(projectDir, 'src', 'migrations', 'versions', 'v1');
    addStringAttribute(
      path.join(v1Dir, 'block.json'),
      path.join(v1Dir, 'typia.manifest.json'),
      'summary',
    );
    addStringAttribute(
      path.join(projectDir, 'block.json'),
      path.join(projectDir, 'typia.manifest.json'),
      'caption',
    );

    const output = runCli(
      'node',
      [entryPath, 'migrate', 'diff', '--from-migration-version', 'v1'],
      { cwd: projectDir },
    );
    expect(output).not.toContain('Auto-applied renames:');
    expect(output).toContain('Suggested renames:\n  - caption <- summary');
  });
  test(
    'a rule can migrate inner blocks through the generated deprecation',
    () => {
      const projectDir = path.join(tempRoot, 'inner-blocks-project');
      createVersionedMigrationProject(projectDir);
      // The rule offers the hook when the block's save renders inner blocks.
      fs.writeFileSync(
        path.join(projectDir, 'src', 'save.tsx'),
        [
          '// A real block renders <InnerBlocks.Content /> here.',
          'export default function Save({ attributes }: { attributes: any }) {',
          '  return attributes.content ?? null;',
          '}',
          '',
        ].join('\n'),
      );
      runCli(
        'node',
        [entryPath, 'migrate', 'scaffold', '--from-migration-version', 'v1'],
        { cwd: projectDir },
      );

      const rulePath = path.join(
        projectDir,
        'src',
        'migrations',
        'rules',
        'v1-to-v3.ts',
      );
      const ruleSource = fs.readFileSync(rulePath, 'utf8');
      expect(ruleSource).toContain('// export function migrateInnerBlocks(');
      const deprecatedPath = path.join(
        projectDir,
        'src',
        'migrations',
        'generated',
        'deprecated.ts',
      );
      expect(fs.readFileSync(deprecatedPath, 'utf8')).not.toContain(
        'migrateInnerBlocks',
      );

      fs.writeFileSync(
        rulePath,
        [
          'import type {',
          '  BlockInstance,',
          "} from '@wp-typia/block-types/blocks/registration';",
          ruleSource,
          'export function migrateInnerBlocks(',
          '  innerBlocks: BlockInstance[],',
          '  input: Record<string, unknown>,',
          '): BlockInstance[] {',
          '  return input.content === undefined ? [] : innerBlocks;',
          '}',
          '',
        ].join('\n'),
      );
      runCli('node', [entryPath, 'migrate', 'scaffold', '--all'], {
        cwd: projectDir,
      });

      const deprecatedSource = fs.readFileSync(deprecatedPath, 'utf8');
      expect(deprecatedSource).toContain('  BlockInstance,');
      expect(deprecatedSource).toContain(
        [
          '  migrate(',
          '    attributes: Record<string, unknown>,',
          '    innerBlocks: BlockInstance[],',
          '  ): [MigrationAttributes, BlockInstance[]] {',
        ].join('\n'),
      );
      expect(deprecatedSource).toContain(
        '      rule0.migrateInnerBlocks(innerBlocks, attributes),',
      );
      typecheckMigrationProject(projectDir);
    },
    { timeout: TIMEOUT_MS },
  );
});
