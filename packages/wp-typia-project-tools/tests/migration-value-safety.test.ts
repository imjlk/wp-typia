import { afterAll, describe, expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  cleanupMigrationTempRoot,
  createArrayItemRenameProject,
  createManifestAttribute,
  createMigrationTempRoot,
  createNestedRenameProject,
  createNestedDropProject,
  createObjectBranchManifestAttribute,
  createRemovalProject,
  createTypeCoercionProject,
  createUnionManifestAttribute,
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
import { renderMigrationRuleFile } from '../src/runtime/migration/migration-render-diff-rule.js';
import {
  inspectDroppedValues,
  reviewSavedValues,
} from '../src/runtime/migration/migration-value-review.js';
import { createMigrationDiff } from '../src/runtime/migration-diff.js';
import { loadMigrationProject } from '../src/runtime/migration-project.js';
import {
  createRenameCandidates,
  hasStricterConstraints,
} from '../src/runtime/migration-diff-rename.js';
import type {
  ManifestAttribute,
  MigrationFixtureDocument,
} from '../src/runtime/migration/migration-types.js';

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

  test(
    'verify rejects a type-correct transform that replaces the old value',
    () => {
      const cwd = path.join(tempRoot, 'transform-expected');
      createTypeCoercionProject(cwd);
      const migrate = (command: string) =>
        runCli('node', [entryPath, 'migrate', command, '--all'], { cwd });
      migrate('scaffold');
      const root = path.join(cwd, 'src/migrations');
      const file = path.join(root, 'fixtures/v1-to-v3.json');
      const fixture: MigrationFixtureDocument = JSON.parse(fs.readFileSync(file, 'utf8'));
      const name = 'transform:clickCount->clickCount';
      expect(fixture.cases.find((item) => item.name === name)).toEqual({
        name,
        input: { clickCount: '42' },
        expected: { clickCount: 42 },
      });

      const rule = path.join(root, 'rules/v1-to-v3.ts');
      const reviewed = fs.readFileSync(rule, 'utf8')
        .replace(/^.*TODO MIGRATION:.*$/gm, '')
        .replace(/export const unresolved = \[[\s\S]*?\] as const;/, 'export const unresolved = [] as const;')
        .replace(/export const transforms: TransformMap = \{[\s\S]*?\};/, 'export const transforms: TransformMap = { clickCount: (value) => Number(value) };');
      fs.writeFileSync(rule, reviewed);
      migrate('scaffold');
      expect(migrate('verify')).toContain('Verified v1 -> v3 (2 case(s))');
      fs.writeFileSync(rule, reviewed.replace('Number(value)', '0'));
      expect(() => migrate('verify')).toThrow(
        'case transform:clickCount->clickCount has clickCount = 0, expected 42',
      );
    },
    { timeout: TIMEOUT_MS },
  );

  test('number and boolean changes sample the old schema and expect strings', () => {
    const cwd = path.join(tempRoot, 'numeric-legacy');
    createTypeCoercionProject(cwd);
    const root = path.join(cwd, 'src/migrations');
    const old = path.join(root, 'versions/v1');
    const count = createManifestAttribute('number', { defaultValue: 1 });
    count.typia.constraints.typeTag = 'uint32';
    count.typia.constraints.maximum = 2;
    const hidden = createManifestAttribute('boolean', { defaultValue: true });
    const current = createManifestAttribute('string', { defaultValue: '1' });
    const limited = createManifestAttribute('string', { defaultValue: 'small' });
    limited.wp.enum = ['small', 'large'];
    const optional = createManifestAttribute('number', { required: false });
    optional.typia.constraints.minimum = 4;
    optional.typia.constraints.multipleOf = 2;
    for (const dir of [old, cwd, path.join(root, 'versions/v3')]) {
      const filename = path.join(dir, 'typia.manifest.json');
      const manifest = readJson(filename);
      manifest.attributes.schemaVersion = dir === old ? count : current;
      manifest.attributes.hidden = dir === old ? hidden : current;
      manifest.attributes.limit = dir === old ? count : limited;
      manifest.attributes.quantity = dir === old ? optional : current;
      writeJson(filename, manifest);
    }
    runCli('node', [entryPath, 'migrate', 'scaffold', '--all'], { cwd });
    const file = path.join(root, 'fixtures/v1-to-v3.json');
    const fixture: MigrationFixtureDocument = JSON.parse(fs.readFileSync(file, 'utf8'));
    const transform = (key: string) => fixture.cases.find(
      (item) => item.name === `transform:${key}->${key}`,
    );
    // Preserve independent number -> string expectations for both paths.
    const versionExamples = fixture.cases.filter((item) => item.name.startsWith('conversion:schemaVersion'));
    expect(versionExamples.map((item) => item.expected?.schemaVersion)).toEqual(['2', '0']);
    const quantity = fixture.cases.find((item) => item.name === 'conversion:quantity->quantity');
    expect(quantity?.input.quantity).toBe(42);
    expect(quantity?.expected?.quantity).toBe('42');
    expect(transform('schemaVersion')).toBeUndefined();
    expect(transform('quantity')).toBeUndefined();
    const rule = fs.readFileSync(path.join(root, 'rules/v1-to-v3.ts'), 'utf8');
    expect(rule).toContain("schemaVersion: { kind: 'stringFromNumber' },");
    expect(rule).toContain("quantity: { kind: 'stringFromNumber' },");
    expect(transform('hidden')?.input.hidden).toBe(false);
    expect(transform('hidden')?.expected).toEqual({ hidden: 'false' });
    // Mapping numbers to application-specific enum labels needs a user decision.
    expect(transform('limit')?.input.limit).toBe(1);
    expect(transform('limit')).not.toHaveProperty('expected');
    expect(fixture.cases[0].input).not.toHaveProperty('quantity');
    expect(fixture.cases[0].input.schemaVersion).toBe(1);
    expect(fixture.cases[0].input.hidden).toBe(true);
  });

  test(
    'array item renames stay in review and map through the array transform',
    () => {
      const projectDir = path.join(tempRoot, 'array-item-review-project');
      createArrayItemRenameProject(projectDir);
      // `title` and `heading` are synonyms, which used to apply the rename.
      const rewrite = (file: string, from: string, to: string) => {
        const target = path.join(projectDir, file);
        fs.writeFileSync(
          target,
          fs.readFileSync(target, 'utf8').split(from).join(to),
        );
      };
      for (const file of [
        'typia.manifest.json',
        'src/migrations/versions/v3/typia.manifest.json',
        'src/types.ts',
        'src/save.tsx',
        'src/validators.ts',
      ]) {
        rewrite(file, 'newName', 'heading');
      }
      rewrite(
        'src/migrations/versions/v1/typia.manifest.json',
        '"oldName"',
        '"title"',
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
      const rule = fs.readFileSync(rulePath, 'utf8');
      expect(rule).toContain('export const renameMap: RenameMap = {};');
      expect(rule).toContain('  // rows: (legacyValue) =>');
      expect(rule).toContain('  //         heading: item.title,');
      expect(rule).toContain(
        'rows[].heading: rename candidate from rows[].title (map it in the rows transform)',
      );
      expect(rule).toContain(
        "// TODO MIGRATION: map rows[].title to rows[].heading in transforms['rows']",
      );

      // A rule from an earlier version applied the rename by path, which
      // drops the saved titles. An item path transform has no effect either,
      // whatever its arrow syntax. Doctor names both entries and the fix.
      fs.writeFileSync(
        rulePath,
        rule
          .replace(
            'export const renameMap: RenameMap = {};',
            "export const renameMap: RenameMap = {\n  'rows[].heading': 'rows[].title',\n};",
          )
          .replace(
            'export const transforms: TransformMap = {',
            "export const transforms: TransformMap = {\n  'rows[].heading': value => value,",
          )
          .replace(/export const unresolved = \[[\s\S]*?\] as const;/u, 'export const unresolved = [] as const;')
          .split('\n')
          .filter((line) => !line.includes('TODO MIGRATION'))
          .join('\n'),
      );
      const doctor = spawnSync(
        'node',
        [entryPath, 'migrate', 'doctor', '--all', '--format', 'json'],
        { cwd: projectDir, encoding: 'utf8' },
      );
      expect(doctor.status).not.toBe(0);
      const failures: string[] = JSON.parse(doctor.stderr).error.data.report
        .failures;
      expect(failures).toContain(
        'FAIL Rule array items v1: renameMap["rows[].heading"], ' +
          'transforms["rows[].heading"] have no effect: ' +
          'migrate() does not look inside array items, so the saved values ' +
          'fall back to the default. Map the items in transforms["rows"] instead.',
      );

      // Accepting the suggested transform keeps the saved titles.
      fs.writeFileSync(
        rulePath,
        rule
          .split('\n')
          .filter((line) => !line.includes('TODO MIGRATION'))
          .map((line) =>
            /^ {2}\/\/ {1,9}(?:rows:|Array\.isArray|\? legacyValue|\.\.\.item|heading:|\}\)\)|: legacyValue)/u.test(
              line,
            )
              ? line.replace('// ', '')
              : line,
          )
          .join('\n')
          .replace(
            /export const unresolved = \[[\s\S]*?\] as const;/u,
            'export const unresolved = [] as const;',
          ),
      );
      const fixturePath = path.join(
        projectDir,
        'src',
        'migrations',
        'fixtures',
        'v1-to-v3.json',
      );
      const fixture = JSON.parse(fs.readFileSync(fixturePath, 'utf8'));
      fixture.cases.push({
        expected: { 'rows.0.heading': 'Saved text' },
        input: { rows: [{ title: 'Saved text' }] },
        name: 'saved row titles',
      });
      writeJson(fixturePath, fixture);
      for (const command of ['scaffold', 'doctor', 'verify']) {
        runCli('node', [entryPath, 'migrate', command, '--all'], {
          cwd: projectDir,
        });
      }

      // The fixture fails if the transform maps the wrong field.
      fs.writeFileSync(
        rulePath,
        fs
          .readFileSync(rulePath, 'utf8')
          .replace('heading: item.title,', 'heading: item.heading,'),
      );
      const verify = spawnSync(
        'node',
        [entryPath, 'migrate', 'verify', '--all', '--format', 'json'],
        { cwd: projectDir, encoding: 'utf8' },
      );
      expect(verify.status).not.toBe(0);
      expect(JSON.parse(verify.stderr).error.detailLines.join('\n')).toMatch(
        /case saved row titles has rows\.0\.heading = \S+, expected "Saved text"/u,
      );
    },
    { timeout: TIMEOUT_MS },
  );

  test('a field moved to another array is read from legacyInput', () => {
    const projectDir = '/tmp/wp-typia-cross-array-rename';
    const rule = renderMigrationRuleFile({
      block: {
        blockJsonFile: 'block.json',
        blockName: 'demo/cross-array',
        key: 'cross-array',
        manifestFile: 'typia.manifest.json',
        saveFile: 'src/save.tsx',
        typesFile: 'src/types.ts',
      },
      currentAttributes: {
        cards: createManifestAttribute('array', { required: true }),
        rows: createManifestAttribute('array', { required: true }),
      } as unknown as Parameters<
        typeof renderMigrationRuleFile
      >[0]['currentAttributes'],
      currentTypeName: null,
      diff: {
        currentTypeName: null,
        fromVersion: 'v1',
        summary: {
          auto: 0,
          autoItems: [],
          manual: 2,
          manualItems: [],
          renameCandidates: [
            {
              autoApply: false,
              currentPath: 'cards[].heading',
              legacyPath: 'rows[].title',
              reason: 'compatible field requiring review',
              score: 0.7,
            },
            {
              autoApply: false,
              currentPath: 'rows[].heading',
              legacyPath: 'rows[].title',
              reason: 'compatible field requiring review',
              score: 0.7,
            },
          ],
          transformSuggestions: [],
        },
        toVersion: 'v2',
      },
      fromVersion: 'v1',
      projectDir,
      rulePath: `${projectDir}/src/migrations/rules/v1-to-v2.ts`,
      targetVersion: 'v2',
    });

    // A `cards` item has no `title`, so the transform must not copy it.
    expect(rule).toContain(
      '  // cards: (legacyValue, legacyInput) =>\n' +
        '  //   Array.isArray(legacyValue)\n' +
        '  //     ? legacyValue.map((item: Record<string, unknown>) => ({\n' +
        '  //         ...item,\n' +
        '  //         // cards[].heading <- rows[].title: rename candidate\n',
    );
    expect(rule).toContain(
      '  // rows: (legacyValue) =>\n' +
        '  //   Array.isArray(legacyValue)\n' +
        '  //     ? legacyValue.map((item: Record<string, unknown>) => ({\n' +
        '  //         ...item,\n' +
        '  //         heading: item.title,\n',
    );
  });

  test(
    'a removed union branch suggests a transform on the union',
    () => {
      const projectDir = path.join(tempRoot, 'union-branch-removal-project');
      createUnionProject(projectDir, { removeBranch: true });
      runCli(
        'node',
        [entryPath, 'migrate', 'scaffold', '--from-migration-version', 'v1'],
        { cwd: projectDir },
      );
      const rule = fs.readFileSync(
        path.join(projectDir, 'src', 'migrations', 'rules', 'v1-to-v3.ts'),
        'utf8',
      );
      expect(rule).toContain(
        '  // linkTarget: (legacyValue, legacyInput) => {\n' +
          '  //   // union-branch-removal (branch url was removed): return the\n' +
          '  //   // saved value in a current branch, or undefined for the default.\n' +
          '  //   // Needs src/migrations/helpers.ts from wp-typia 0.34 or later.\n' +
          '  //   return legacyValue;\n' +
          '  // },\n',
      );
      expect(rule).toContain(
        "'linkTarget: union-branch-removal (branch url was removed)'",
      );

      // The project keeps helpers from before wp-typia 0.34, which never
      // call the union transform. Doctor names the file and the fix.
      const rulePath = path.join(
        projectDir,
        'src',
        'migrations',
        'rules',
        'v1-to-v3.ts',
      );
      fs.writeFileSync(
        rulePath,
        rule
          .replace(
            '  // linkTarget: (legacyValue, legacyInput) => {\n',
            '  linkTarget: (legacyValue) => {\n',
          )
          .replace('  //   return legacyValue;\n  // },\n', '    return legacyValue;\n  },\n')
          .replace(
            /export const unresolved = \[[\s\S]*?\] as const;/u,
            'export const unresolved = [] as const;',
          )
          .split('\n')
          .filter(
            (line) =>
              !line.includes('TODO MIGRATION') && !/^ {2}\/\/ {3}/u.test(line),
          )
          .join('\n'),
      );
      const doctor = () => {
        const result = spawnSync(
          'node',
          [entryPath, 'migrate', 'doctor', '--all', '--format', 'json'],
          { cwd: projectDir, encoding: 'utf8' },
        );
        return result.status === 0
          ? []
          : (JSON.parse(result.stderr).error.data.report.failures as string[]);
      };
      expect(doctor()).toContain(
        'FAIL Rule helpers v1: src/migrations/helpers.ts does not apply ' +
          'transforms on object and union attributes, so ' +
          'transforms["linkTarget"] in src/migrations/rules/v1-to-v3.ts has ' +
          'no effect: migrate() rebuilds the saved value from its fields. ' +
          'Helpers from wp-typia 0.34 or later pass the whole value to the ' +
          'transform. Delete src/migrations/helpers.ts and run ' +
          '`wp-typia migrate scaffold --from-migration-version v1` to copy ' +
          'them; your rules are kept. If you changed src/migrations/helpers.ts, ' +
          'copy the object and union branch of resolveTracked() from a new ' +
          'scaffold instead.',
      );

      // Following the advice brings the current helpers and keeps the rule.
      fs.rmSync(path.join(projectDir, 'src', 'migrations', 'helpers.ts'));
      runCli(
        'node',
        [entryPath, 'migrate', 'scaffold', '--from-migration-version', 'v1'],
        { cwd: projectDir },
      );
      expect(fs.readFileSync(rulePath, 'utf8')).toContain(
        '  linkTarget: (legacyValue) => {\n',
      );
      expect(
        doctor().filter((failure) => failure.startsWith('FAIL Rule helpers')),
      ).toEqual([]);
    },
    { timeout: TIMEOUT_MS },
  );

  test('nested arrays and unions name the transform the helpers apply', () => {
    // The rule is only rendered, so nothing is written to this directory.
    const projectDir = path.join(tempRoot, 'nested-transform-keys');
    const settings = createManifestAttribute('object', { required: true });
    (settings as { ts: Record<string, unknown> }).ts.properties = {
      linkTarget: createUnionManifestAttribute('kind', {
        post: createObjectBranchManifestAttribute('kind', 'post', {
          postId: createManifestAttribute('number', { required: true }),
        }),
      }),
      rows: createManifestAttribute('array', { required: true }),
    };
    const manualItem = (itemPath: string) => ({
      detail: 'branch url was removed',
      kind: 'union-branch-removal',
      path: itemPath,
      status: 'manual' as const,
    });
    const rule = renderMigrationRuleFile({
      block: {
        blockJsonFile: 'block.json',
        blockName: 'demo/nested-transforms',
        key: 'nested-transforms',
        manifestFile: 'typia.manifest.json',
        saveFile: 'src/save.tsx',
        typesFile: 'src/types.ts',
      },
      currentAttributes: { settings } as unknown as Parameters<
        typeof renderMigrationRuleFile
      >[0]['currentAttributes'],
      currentTypeName: null,
      diff: {
        currentTypeName: null,
        fromVersion: 'v1',
        summary: {
          auto: 0,
          autoItems: [],
          manual: 2,
          manualItems: [
            manualItem('settings.linkTarget'),
            manualItem('settings.rows[].link'),
          ],
          renameCandidates: [
            {
              autoApply: false,
              currentPath: 'settings.rows[].heading',
              legacyPath: 'settings.rows[].title',
              reason: 'compatible field requiring review',
              score: 0.7,
            },
          ],
          transformSuggestions: [],
        },
        toVersion: 'v2',
      },
      fromVersion: 'v1',
      projectDir,
      rulePath: `${projectDir}/src/migrations/rules/v1-to-v2.ts`,
      targetVersion: 'v2',
    });

    // The helpers read an array inside an object as one value at its path.
    expect(rule).toContain(
      "  // 'settings.rows': (legacyValue) =>\n" +
        '  //   Array.isArray(legacyValue)\n' +
        '  //     ? legacyValue.map((item: Record<string, unknown>) => ({\n' +
        '  //         ...item,\n' +
        '  //         heading: item.title,\n',
    );
    expect(rule).toContain(
      "// TODO MIGRATION: map settings.rows[].title to settings.rows[].heading in transforms['settings.rows']",
    );
    expect(rule).toContain(
      'settings.rows[].heading: rename candidate from settings.rows[].title (map it in the settings.rows transform)',
    );
    expect(rule).not.toContain("transforms['settings']");
    // They also apply a transform to a union inside an object.
    expect(rule).toContain(
      "  // 'settings.linkTarget': (legacyValue, legacyInput) => {\n" +
        '  //   // union-branch-removal (branch url was removed): return the\n' +
        '  //   // saved value in a current branch, or undefined for the default.\n' +
        '  //   // Needs src/migrations/helpers.ts from wp-typia 0.34 or later.\n' +
        '  //   return legacyValue;\n' +
        '  // },\n',
    );
    // An item of an array has no path of its own, so it keeps only its TODO.
    expect(rule).not.toContain("// 'settings.rows[].link'");
    expect(rule).toContain(
      '// TODO MIGRATION: settings.rows[].link: union-branch-removal (branch url was removed)',
    );
  });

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

  test('a mapped parent preserves only the descendants present in the destination', () => {
    const cwd = path.join(tempRoot, 'moved-objects');
    createNestedDropProject(cwd);
    const state = loadMigrationProject(cwd);
    const block = state.blocks[0];
    const oldFile = path.join(cwd, 'src/migrations/versions/v1/typia.manifest.json');
    const original = readJson(oldFile);
    const old = original.attributes.settings;
    const current = block.currentManifest.attributes!.settings;
    const check = (renameMap: Record<string, string>) => {
      const diff = createMigrationDiff(state, block, 'v1', 'v3');
      return inspectDroppedValues(
        diff, readJson(oldFile), block,
        {
          transforms: [],
          renameMap: Object.entries(renameMap).map((
            [currentPath, legacyPath],
          ) => ({
            currentPath, legacyPath,
          })),
        },
        { cases: [], fromVersion: 'v1', toVersion: 'v3' },
      ).droppedPaths;
    };
    writeJson(oldFile, { ...original, attributes: { options: old } });
    expect(check({ settings: 'options' })).toEqual(['options.legacyFlag']);
    const combined = inspectDroppedValues(
      createMigrationDiff(state, block, 'v1', 'v3'), readJson(oldFile), block,
      { transforms: ['settings.label'], renameMap: [] },
      {
        fromVersion: 'v1', toVersion: 'v3',
        transformSources: { 'settings.label': ['options.label'] },
        cases: [{
          name: 'combined',
          input: { options: { label: 'Buy', legacyFlag: true } },
          expected: { settings: { label: 'Buy now' } },
        }],
      },
    );
    expect(combined).toEqual({ droppedPaths: ['options.legacyFlag'], problems: [] });
    expect(check({ settings: 'options', 'settings.label': 'options.label' }))
      .toEqual(['options.legacyFlag']);
    expect(check({ settings: 'options', 'settings.label': 'other' }).sort())
      .toEqual(['options.label', 'options.legacyFlag']);
    const nested = (name: string, item: ManifestAttribute) => ({
      ...old, ts: { ...old.ts, properties: { [name]: item } },
    });
    block.currentManifest.attributes = { settings: nested('right', current) };
    writeJson(oldFile, { ...original, attributes: { settings: nested('left', old) } });
    expect(check({ 'settings.right': 'settings.left' })).toEqual(['settings.left.legacyFlag']);
  });

  test('strict review accepts sources that a whole object transform keeps', () => {
    const cwd = path.join(tempRoot, 'whole-value-sources');
    createNestedDropProject(cwd);
    const state = loadMigrationProject(cwd);
    const block = state.blocks[0];
    const oldFile = path.join(cwd, 'src/migrations/versions/v1/typia.manifest.json');
    const original = readJson(oldFile);
    writeJson(oldFile, {
      ...original,
      attributes: { options: original.attributes.settings },
    });
    const fixture = {
      fromVersion: 'v1',
      toVersion: 'v3',
      transformSources: { settings: ['options.label'] },
      cases: [{
        name: 'moved label',
        input: { options: { label: 'Buy', legacyFlag: true } },
        expected: { settings: { label: 'Buy' } },
      }],
    };
    const review = (transforms: string[]) =>
      inspectDroppedValues(
        createMigrationDiff(state, block, 'v1', 'v3'),
        readJson(oldFile),
        block,
        { renameMap: [], transforms },
        fixture,
      );

    // The helpers pass the whole saved value to a transform on an object or
    // union attribute, so its declared sources count as kept.
    expect(review(['settings'])).toEqual({
      droppedPaths: ['options.legacyFlag'],
      problems: [],
    });
    expect(review([]).problems).toEqual([
      'Expected an active transform for transformSources["settings"].',
    ]);
  });

  test('strict review reads array item sources through the array transform', () => {
    const cwd = path.join(tempRoot, 'array-item-sources');
    createArrayItemRenameProject(cwd);
    const state = loadMigrationProject(cwd);
    const block = state.blocks[0];
    const diff = createMigrationDiff(state, block, 'v1', 'v3');
    const legacy = readJson(
      path.join(cwd, 'src/migrations/versions/v1/typia.manifest.json'),
    );
    const decisions = { renameMap: [], transforms: ['rows'] };
    const savedRow = {
      name: 'saved row names',
      input: { rows: [{ oldName: 'Saved' }] },
      expected: { rows: [{ newName: 'Saved' }] },
    };
    const review = (
      fixture: Partial<Parameters<typeof inspectDroppedValues>[4]>,
    ) =>
      inspectDroppedValues(diff, legacy, block, decisions, {
        cases: [savedRow],
        fromVersion: 'v1',
        toVersion: 'v3',
        ...fixture,
      });

    expect(review({ transformSources: { rows: ['rows[].oldName'] } })).toEqual({
      droppedPaths: [],
      problems: [],
    });
    // Rows without a saved name do not show that the transform keeps it.
    expect(
      review({
        cases: [{ ...savedRow, input: { rows: [{}] } }],
        transformSources: { rows: ['rows[].oldName'] },
      }).problems,
    ).toEqual([
      'Include rows[].oldName in input and check expected["rows"] in the same case.',
    ]);
    // migrate() never runs a transform keyed inside the items.
    expect(
      review({ transformSources: { 'rows[].newName': ['rows[].oldName'] } })
        .problems,
    ).toEqual([
      'Move transformSources["rows[].newName"] to transformSources["rows"]: ' +
        'migrate() does not run transforms inside array items, so only the ' +
        'transform on the array keeps these values.',
    ]);
    // An undeclared item field is a drop, and the advice names the array
    // transform because renameMap cannot reach it.
    const undeclared = review({});
    expect(undeclared.droppedPaths).toEqual(['rows[].oldName']);
    expect(
      reviewSavedValues(
        { cases: [savedRow], fromVersion: 'v1', toVersion: 'v3' },
        diff,
        block,
        decisions,
        undeclared.droppedPaths,
        new Map(),
      ),
    ).toEqual([
      'Map "rows[].oldName" in the transform on the current array, for ' +
        'example transforms["rows"], and list it in transformSources under ' +
        'the same key to preserve it. For an intentional removal, record the ' +
        'reason in approvedDrops["rows[].oldName"].',
    ]);
  });

  test(
    'diff and doctor warn about values a removal drops',
    () => {
      const projectDir = path.join(tempRoot, 'value-loss-project');
      createRemovalProject(projectDir);

      const diffOutput = runCli(
        'node',
        [entryPath, 'migrate', 'diff', '--from-migration-version', 'v1', '--format', 'text'],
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
        'WARN Value loss v1: title is not in the current schema, so saved values are dropped on migration.',
      );
    },
    { timeout: TIMEOUT_MS },
  );

  test('a shared parent alone is informational and does not block a rule', () => {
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
      [entryPath, 'migrate', 'diff', '--from-migration-version', 'v1', '--format', 'text'],
      { cwd: projectDir },
    );
    expect(output).not.toContain('Auto-applied renames:');
    expect(output).toContain('INFO Compatible types only (no rename proposed):\n  - caption <- summary');
    expect(output).toContain('Values dropped on migration:');
    expect(output).toContain('rename=0');
    runCli('node', [entryPath, 'migrate', 'scaffold', '--all'], { cwd: projectDir });
    const rule = fs.readFileSync(
      path.join(projectDir, 'src/migrations/rules/v1-to-v3.ts'),
      'utf8',
    );
    expect(rule).toContain('export const unresolved = []');
    expect(rule).not.toContain("caption: 'summary'");
    expect(rule).not.toContain('TODO MIGRATION');
  });

  function scalar(kind: 'string' | 'number' | 'boolean'): ManifestAttribute {
    return {
      ts: { kind, required: true },
      wp: { type: kind },
      typia: { constraints: {} },
    };
  }

  test('rename suggestions require compatible saved values and unused paths', () => {
    const string = scalar('string');
    const icon = scalar('string');
    icon.wp.enum = ['star', 'tag'];
    function pairs(
      oldAttributes: Record<string, ManifestAttribute>,
      newAttributes: Record<string, ManifestAttribute>,
    ) {
      return createRenameCandidates({
        addedKeys: Object.keys(newAttributes),
        removedKeys: Object.keys(oldAttributes),
        oldAttributes,
        newAttributes,
        oldLeafAttributes: [],
        newLeafAttributes: [],
        isUnionRenameCompatible: () => false,
      });
    }

    const banner = pairs({ buttonText: string }, { buttonLabel: string, icon });
    expect(banner).toHaveLength(1);
    expect(banner[0]).toMatchObject({
      autoApply: false,
      legacyPath: 'buttonText',
      currentPath: 'buttonLabel',
    });
    expect(banner[0]?.informational).toBeFalsy();
    const renamed = pairs(
      { content: string, className: string },
      { headline: string, subtitle: string },
    );
    expect(renamed).toHaveLength(2);
    expect(renamed[0]).toMatchObject({
      autoApply: true, legacyPath: 'content', currentPath: 'headline',
    });
    expect(renamed[1]).toMatchObject({
      informational: true, legacyPath: 'className', currentPath: 'subtitle',
    });
    expect(pairs({ content: string }, { headline: icon })).toEqual([]);
    expect(pairs({ content: icon }, { headline: string })[0]?.autoApply).toBe(true);
    const subset = scalar('string');
    subset.wp.enum = ['star'];
    expect(pairs({ content: icon }, { headline: subset })).toEqual([]);
    expect(pairs({ content: subset }, { headline: icon })[0]?.autoApply).toBe(true);
  });

  test('a previously removed value cannot become a fresh rename or transform', () => {
    const projectDir = path.join(tempRoot, 'dropped-before-target');
    createVersionedMigrationProject(projectDir);
    const state = loadMigrationProject(projectDir);
    state.config.supportedMigrationVersions = ['v1', 'v2', 'v3'];
    const string = scalar('string');
    const manifest = (version: string) =>
      path.join(projectDir, 'src/migrations/versions', version, 'typia.manifest.json');
    writeJson(manifest('v1'), { attributes: { title: string, content: string } });
    writeJson(manifest('v2'), { attributes: { headline: string } });
    state.blocks[0]!.currentManifest.attributes = { headline: string, label: string };
    const { summary } = createMigrationDiff(state, 'v1', 'v3');
    expect(summary.renameCandidates).toEqual([
      expect.objectContaining({ legacyPath: 'content', currentPath: 'headline', autoApply: true }),
    ]);
    expect(summary.transformSuggestions).toEqual([]);
    expect(summary.manualItems).toContainEqual(expect.objectContaining({ path: 'label' }));
    expect(summary.autoItems).toContainEqual(expect.objectContaining({ kind: 'drop', path: 'title' }));
  });

  test('a resolved v1 rename can move again on the direct v1 to v3 edge', () => {
    const projectDir = path.join(tempRoot, 'rename-twice');
    createVersionedMigrationProject(projectDir);
    const state = loadMigrationProject(projectDir);
    state.config.supportedMigrationVersions = ['v1', 'v2', 'v3'];
    const flag = scalar('boolean');
    const root = path.join(projectDir, 'src/migrations');
    writeJson(path.join(root, 'versions/v1/typia.manifest.json'), {
      attributes: { isVisible: flag },
    });
    writeJson(path.join(root, 'versions/v2/typia.manifest.json'), {
      attributes: { show: flag },
    });
    state.blocks[0]!.currentManifest.attributes = { visible: flag };
    const rule = path.join(root, 'rules/v1-to-v2.ts');
    fs.mkdirSync(path.dirname(rule), { recursive: true });
    const diff = (version: string) => createMigrationDiff(state, version, 'v3').summary;
    expect(diff('v1').renameCandidates).toEqual([]);
    fs.writeFileSync(rule, [
      "export const fromVersion = 'v1' as const;",
      "export const toVersion = 'v2' as const;",
      "export const renameMap: RenameMap = { show: 'isVisible' };",
      'export const transforms: TransformMap = {};',
      'export const unresolved = [] as const;',
    ].join('\n'));
    for (
      const [version, legacyPath] of
      [['v1', 'isVisible'], ['v2', 'show']] as const
    ) {
      const direct = diff(version);
      expect(direct.renameCandidates).toEqual([
        expect.objectContaining({ autoApply: true, legacyPath, currentPath: 'visible' }),
      ]);
      expect(direct.autoItems.some((item) => item.kind === 'drop')).toBe(false);
    }
    const resolved = fs.readFileSync(rule, 'utf8');
    for (const change of [
      resolved.replace('[]', "['pending']"),
      resolved.replace("'v2'", "'v3'"),
      resolved.replace('= {};', '= { show: () => true };'),
      resolved.replace("show: 'isVisible'", '...overrides'),
    ]) {
      fs.writeFileSync(rule, change);
      expect(diff('v1').renameCandidates).toEqual([]);
    }
    // An explicit prior drop stays a drop even if the target already existed.
    fs.writeFileSync(rule, resolved.replace("show: 'isVisible'", ''));
    state.blocks[0]!.currentManifest.attributes = { show: flag };
    expect(diff('v1').renameCandidates).toEqual([]);
  });

  test('new or tighter limits exclude values that were valid before', () => {
    for (const [key, strict, relaxed] of [
      ['minimum', 1, 0], ['maximum', 5, 10],
      ['minLength', 4, 2], ['maxLength', 4, 7],
      ['exclusiveMinimum', 2, 1], ['exclusiveMaximum', 3, 4],
    ] as const) {
      const kind = key.endsWith('Length') ? 'string' : 'number';
      const earlier = scalar(kind);
      const later = scalar(kind);
      later.typia.constraints[key] = strict;
      expect(hasStricterConstraints(earlier, later)).toBe(true);
      earlier.typia.constraints[key] = relaxed;
      expect(hasStricterConstraints(earlier, later)).toBe(true);
      expect(hasStricterConstraints(later, earlier)).toBe(false);
    }
    const free = scalar('string');
    const url = scalar('string');
    url.typia.constraints.format = 'uri';
    expect(hasStricterConstraints(free, url)).toBe(true);
    expect(hasStricterConstraints(url, free)).toBe(false);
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
