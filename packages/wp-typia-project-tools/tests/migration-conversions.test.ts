import { afterAll, describe, expect, test } from 'bun:test';
import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';

import {
  cleanupMigrationTempRoot,
  createManifestAttribute,
  createMigrationTempRoot,
  createProjectShell,
  entryPath,
  repoTtsxPath,
  runCli,
  typecheckMigrationProject,
  writeFile,
  writeJson,
} from './helpers/migration-test-harness.js';
import {
  acceptsManifestValue,
  classifyConversion,
  createConversionSamples,
} from '../src/runtime/migration/migration-diff-conversion.js';
import {
  inspectRuleConversions,
  readRuleConversions,
} from '../src/runtime/migration/migration-rule-conversions.js';
import {
  conversionCoverage,
  inspectConversionCoverage,
} from '../src/runtime/migration/migration-conversion-fixtures.js';
import { ensureEdgeFixtureFile } from '../src/runtime/migration/migration-fixtures.js';
import { createMigrationDiff } from '../src/runtime/migration/migration-diff.js';
import { loadMigrationProject } from '../src/runtime/migration-project.js';
import {
  doctorProjectMigrations,
  scaffoldProjectMigrations,
} from '../src/runtime/migrations.js';
import {
  acceptsValue,
  checkRuleConversions,
  createConversionTransforms,
  takeConversionFailures,
} from '../templates/_shared/migration-runtime/conversions.js';

type RuntimeManifestAttribute = Parameters<typeof classifyConversion>[0];

function manifestAttribute(
  ...args: Parameters<typeof createManifestAttribute>
): RuntimeManifestAttribute {
  return createManifestAttribute(...args) as RuntimeManifestAttribute;
}

const BLOCK_NAME = 'create-block/notice-callout';
const tempRoot = createMigrationTempRoot('wp-typia-migration-conversions-');

afterAll(() => {
  cleanupMigrationTempRoot(tempRoot);
});

function readJson(filePath: string): Record<string, any> {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function iconSizeV1() {
  const attribute = manifestAttribute('string', {
    defaultValue: 'medium',
    required: false,
  });
  attribute.wp.enum = ['small', 'medium', 'large'];
  return attribute;
}

function iconSizeV2() {
  const attribute = manifestAttribute('number', {
    defaultValue: 20,
    required: false,
  });
  attribute.typia.constraints.minimum = 12;
  attribute.typia.constraints.maximum = 48;
  attribute.typia.constraints.typeTag = 'uint32';
  return attribute;
}

function stringWithMaxLength(maxLength: number | null) {
  const attribute = manifestAttribute('string', {
    defaultValue: '',
    required: false,
  });
  attribute.typia.constraints.maxLength = maxLength;
  return attribute;
}

const VALIDATORS_SOURCE = `type Attributes = Record<string, unknown>;

function isIconSize(value: unknown): boolean {
  return (
    value === undefined ||
    (typeof value === 'number' &&
      Number.isInteger(value) &&
      value >= 12 &&
      value <= 48)
  );
}

function isTitle(value: unknown): boolean {
  return (
    value === undefined || (typeof value === 'string' && value.length <= 10)
  );
}

export const validators = {
  validate(input: unknown) {
    const attributes = input as Attributes;
    const success =
      typeof attributes.content === 'string' &&
      isIconSize(attributes.iconSize) &&
      (attributes.count === undefined || typeof attributes.count === 'number') &&
      isTitle(attributes.title);
    return success
      ? { success: true as const, data: attributes }
      : {
          success: false as const,
          errors: [{ path: '$input', expected: 'NoticeCalloutAttributes' }],
        };
  },
  random() {
    return { content: 'Hello', count: 3, iconSize: 20, title: 'Hi' };
  },
};
`;

/**
 * The Notice Callout block: v1 stored `iconSize` as 'small' | 'medium' |
 * 'large', v2 stores pixels as a number from 12 to 48.
 */
function createNoticeCalloutProject(
  projectDir: string,
  { lossyTitle = false }: { lossyTitle?: boolean } = {},
) {
  createProjectShell(projectDir);
  // The generated WordPress preset checks braces even with formatting off.
  const lintConfig = path.join(projectDir, 'lint.config.mts');
  writeFile(
    lintConfig,
    fs.readFileSync(lintConfig, 'utf8').replace(
      'rules: {',
      "rules: {\n    curly: 'error',",
    ),
  );
  writeFile(
    path.join(projectDir, 'src', 'types.ts'),
    [
      'export interface NoticeCalloutAttributes {',
      '  content: string;',
      '  count?: number;',
      '  iconSize?: number;',
      ...(lossyTitle ? ['  title?: string;'] : []),
      '}',
      '',
    ].join('\n'),
  );
  writeFile(path.join(projectDir, 'src', 'validators.ts'), VALIDATORS_SOURCE);
  writeFile(
    path.join(projectDir, 'src', 'migrations', 'config.ts'),
    [
      'export const migrationConfig = {',
      `  blockName: '${BLOCK_NAME}',`,
      "  currentMigrationVersion: 'v2',",
      "  supportedMigrationVersions: ['v1', 'v2'],",
      "  snapshotDir: 'src/migrations/versions',",
      '} as const;',
      '',
      'export default migrationConfig;',
      '',
    ].join('\n'),
  );
  fs.copyFileSync(
    path.join(
      __dirname,
      '..',
      'templates',
      '_shared',
      'migration-ui',
      'common',
      'src',
      'migrations',
      'helpers.ts',
    ),
    path.join(projectDir, 'src', 'migrations', 'helpers.ts'),
  );

  const numericCount = manifestAttribute('string', {
    defaultValue: '3',
    required: false,
  });
  numericCount.typia.constraints.pattern = '^(0|[1-9][0-9]{0,14})$';
  const legacyAttributes: Record<string, unknown> = {
    content: manifestAttribute('string', { defaultValue: '' }),
    count: numericCount,
    iconSize: iconSizeV1(),
    ...(lossyTitle ? { title: stringWithMaxLength(40) } : {}),
  };
  const currentAttributes: Record<string, unknown> = {
    content: manifestAttribute('string', { defaultValue: '' }),
    count: manifestAttribute('number', {
      defaultValue: 3,
      required: false,
    }),
    iconSize: iconSizeV2(),
    ...(lossyTitle ? { title: stringWithMaxLength(10) } : {}),
  };
  const blockJson = (attributes: Record<string, unknown>) => ({
    apiVersion: 3,
    attributes: Object.fromEntries(
      Object.entries(attributes).map(([key, attribute]) => [
        key,
        { type: (attribute as { ts: { kind: string } }).ts.kind },
      ]),
    ),
    name: BLOCK_NAME,
    title: 'Notice Callout',
  });
  const manifest = (attributes: Record<string, unknown>) => ({
    attributes,
    manifestVersion: 2,
    sourceType: 'NoticeCalloutAttributes',
  });

  writeJson(path.join(projectDir, 'block.json'), blockJson(currentAttributes));
  writeJson(
    path.join(projectDir, 'typia.manifest.json'),
    manifest(currentAttributes),
  );
  for (const [version, attributes] of [
    ['v1', legacyAttributes],
    ['v2', currentAttributes],
  ] as const) {
    const dir = path.join(projectDir, 'src', 'migrations', 'versions', version);
    writeJson(path.join(dir, 'block.json'), blockJson(attributes));
    writeJson(path.join(dir, 'typia.manifest.json'), manifest(attributes));
    fs.copyFileSync(
      path.join(projectDir, 'src', 'save.tsx'),
      path.join(dir, 'save.tsx'),
    );
  }

  const localBinDir = path.join(projectDir, 'node_modules', '.bin');
  fs.mkdirSync(localBinDir, { recursive: true });
  fs.symlinkSync(repoTtsxPath, path.join(localBinDir, 'ttsx'));
}

function rulePathOf(projectDir: string) {
  return path.join(projectDir, 'src', 'migrations', 'rules', 'v1-to-v2.ts');
}

function fixturePathOf(projectDir: string) {
  return path.join(
    projectDir,
    'src',
    'migrations',
    'fixtures',
    'v1-to-v2.json',
  );
}

function doctorReport(projectDir: string, strict = true) {
  const lines: string[] = [];
  let failed = false;
  try {
    doctorProjectMigrations(projectDir, {
      all: true,
      renderLine: (line) => lines.push(line),
      strict,
    });
  } catch {
    failed = true;
  }
  return { failed, report: lines.join('\n') };
}

function previewUpgrades(projectDir: string) {
  return runCli(
    'node',
    [entryPath, 'migrate', 'upgrade-rules', '--all', '--format', 'text'],
    {
      cwd: projectDir,
    },
  );
}

function acceptReviewedCases(projectDir: string) {
  const before = fs.readFileSync(fixturePathOf(projectDir), 'utf8');
  const patch = previewUpgrades(projectDir);
  expect(fs.readFileSync(fixturePathOf(projectDir), 'utf8')).toBe(before);
  execFileSync('git', ['apply', '-'], { cwd: projectDir, input: patch });
  expect(previewUpgrades(projectDir)).toContain('No legacy changes');
}

/** Fill the value table without editing the generated migration function. */
function fillIconSizeMap(
  projectDir: string,
  values: Record<string, string> = { large: '28', medium: '20', small: '14' },
) {
  const rulePath = rulePathOf(projectDir);
  let source = fs.readFileSync(rulePath, 'utf8');
  for (const [member, value] of Object.entries(values)) {
    source =
      source.replace(`      ${member}: null,`, `      ${member}: ${value},`);
  }
  fs.writeFileSync(rulePath, source);
}

describe('declarative migration conversions', () => {
  test('classifies safe, mapped and lossy type changes', () => {
    expect(classifyConversion(iconSizeV1(), iconSizeV2())).toMatchObject({
      kind: 'valueMap',
      requiredMembers: ['small', 'medium', 'large'],
      safety: 'mapping',
    });

    const widened = manifestAttribute('string');
    widened.wp.enum = ['small', 'medium', 'large', 'huge'];
    expect(classifyConversion(iconSizeV1(), widened)).toBeNull();

    const narrowed = manifestAttribute('string');
    narrowed.wp.enum = ['small', 'large'];
    expect(classifyConversion(iconSizeV1(), narrowed)).toMatchObject({
      kind: 'valueMap',
      requiredMembers: ['medium'],
    });

    const numericText = manifestAttribute('string');
    numericText.typia.constraints.pattern = '^(0|[1-9][0-9]{0,14})$';
    const number = manifestAttribute('number');
    expect(classifyConversion(numericText, number)).toMatchObject({
      kind: 'numberFromString',
      safety: 'safe',
    });
    expect(
      classifyConversion(manifestAttribute('string'), number),
    ).toMatchObject({ kind: 'numberFromString', safety: 'lossy' });
    expect(
      classifyConversion(number, manifestAttribute('string')),
    ).toMatchObject({ kind: 'stringFromNumber', safety: 'safe' });

    const list = manifestAttribute('array');
    list.ts.items = manifestAttribute('string');
    expect(
      classifyConversion(manifestAttribute('string'), list),
    ).toMatchObject({ kind: 'wrapArray', safety: 'safe' });
    expect(
      classifyConversion(list, manifestAttribute('string')),
    ).toMatchObject({ kind: 'firstItem', safety: 'lossy' });

    expect(
      classifyConversion(stringWithMaxLength(40), stringWithMaxLength(10)),
    ).toMatchObject({ kind: 'truncate', safety: 'lossy' });
    const wide = manifestAttribute('number');
    wide.typia.constraints.maximum = 100;
    const narrow = manifestAttribute('number');
    narrow.typia.constraints.maximum = 50;
    expect(classifyConversion(wide, narrow)).toMatchObject({
      kind: 'clamp',
      safety: 'lossy',
    });
    expect(
      classifyConversion(
        manifestAttribute('boolean'),
        manifestAttribute('number'),
      ),
    ).toBeNull();
  });

  test('fuzz samples exercise every legacy member and lossy edges', () => {
    const plan = {
      ...classifyConversion(iconSizeV1(), iconSizeV2())!,
      currentPath: 'iconSize',
      legacyPath: 'iconSize',
    };
    expect(createConversionSamples(plan, iconSizeV1(), iconSizeV2())).toEqual([
      'small',
      'medium',
      'large',
    ]);
    const truncate = {
      ...classifyConversion(stringWithMaxLength(40), stringWithMaxLength(10))!,
      currentPath: 'title',
      legacyPath: 'title',
    };
    expect(
      createConversionSamples(
        truncate,
        stringWithMaxLength(40),
        stringWithMaxLength(10),
      ),
    ).toEqual(['', 'x'.repeat(10), 'x'.repeat(40)]);
  });

  test('reads conversions as data without running the rule', () => {
    expect(readRuleConversions('export const renameMap = {};')).toBeNull();
    const parsed = readRuleConversions(`
export const conversions: ConversionMap = {
  // A comment with a } brace.
  count: { kind: 'numberFromString' },
  'settings.size': {
    kind: 'valueMap',
    map: {
      small: 14,
      "medium": 20.5,
      large: null,
    } satisfies Record<'small' | 'medium' | 'large', number | null>,
  },
};
`);
    expect(parsed).toEqual({
      entries: {
        count: { kind: 'numberFromString' },
        'settings.size': {
          kind: 'valueMap',
          map: { large: null, medium: 20.5, small: 14 },
        },
      },
    });
    expect(
      readRuleConversions(
        "export const conversions = { size: { kind: 'valueMap', map: SIZES } };",
      )?.error,
    ).toContain('Use plain data instead of SIZES');
  });

  test('rejects partial literals and duplicate keys without invoking rule code', () => {
    for (const expression of [
      '{} && getTable()',
      "{ size: { kind: 'clamp', kind: 'truncate' } }",
      '{ ...spread }',
      "{ size: { kind: 'valueMap', map: {} satisfies MapType || fallback } }",
    ]) {
      const declaration = 'export const conversions = ' + expression + ';';
      expect(readRuleConversions(declaration)?.error).toContain('plain data');
    }
    expect(readRuleConversions("const hint = 'export const conversions = {}';")).toBeNull();
  });

  test('unsafe integer values cannot round silently in generated rules', () => {
    const transform = createConversionTransforms(
      { count: { kind: 'numberFromString' } },
      { count: manifestAttribute('number') },
    ).count!;
    takeConversionFailures();
    expect(transform('0', {})).toBe(0);
    expect(transform('999999999999999', {})).toBe(999999999999999);
    expect(takeConversionFailures()).toEqual([]);
    expect(transform('9007199254740993', {})).toBeUndefined();
    expect(takeConversionFailures().join(' ')).toContain('safe range. Use a custom transform');
  });

  test('the planner and generated helper enforce the same integer bounds on mapped values', () => {
    for (const [typeTag, low, high] of [
      ['int32', -2147483648, 2147483647],
      ['uint32', 0, 4294967295],
      ['int64', Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER],
      ['uint64', 0, Number.MAX_SAFE_INTEGER],
    ] as const) {
      const field = manifestAttribute('number');
      field.typia.constraints.typeTag = typeTag;
      for (const value of [low, low - 1, high, high + 1, 0.5]) {
        const valid = value === low || value === high;
        expect(acceptsManifestValue(field, value)).toBe(valid);
        expect(acceptsValue(field, value)).toBe(valid);
      }
    }
  });

  test('the runtime converts, validates and reports failures loudly', () => {
    const attributes = { iconSize: iconSizeV2() as any };
    const transforms = createConversionTransforms(
      {
        iconSize: {
          kind: 'valueMap',
          map: { large: 28, medium: 50, small: null },
        },
      },
      attributes,
    );
    takeConversionFailures();
    expect(transforms.iconSize!('large', {})).toBe(28);
    expect(transforms.iconSize!(undefined, {})).toBeUndefined();
    expect(takeConversionFailures()).toEqual([]);
    expect(transforms.iconSize!('medium', {})).toBeUndefined();
    expect(transforms.iconSize!('small', {})).toBeUndefined();
    expect(transforms.iconSize!('huge', {})).toBeUndefined();
    expect(takeConversionFailures()).toEqual([
      'iconSize: 50 (from "medium") does not satisfy the current type',
      'iconSize: map["small"] is not filled',
      'iconSize: "huge" (from "huge") does not satisfy the current type',
    ]);

    const problems = checkRuleConversions(
      {
        conversions: {
          iconSize: { kind: 'valueMap', map: { large: 28, small: null } },
        },
        migrate: (input) => ({
          iconSize: transforms.iconSize!(input.iconSize, input),
        }),
      },
      { attributes: { iconSize: iconSizeV1() } },
      {},
      () => true,
    );
    expect(problems).toContain('Fill conversions.iconSize.map.small.');
    expect(problems.join(' ')).toContain('Saved iconSize "medium"');
  });

  test.each([true, false])('emits a renamed enum check without a conversion runtime (transforms export %s)', (
    withTransforms,
  ) => {
    const cwd = path.join(tempRoot, 'renamed-enum-' + String(withTransforms));
    createNoticeCalloutProject(cwd);
    const root = path.join(cwd, 'src/migrations');
    for (const name of ['block.json', 'typia.manifest.json']) {
      const file = path.join(root, 'versions/v1', name);
      const data = readJson(file);
      data.attributes.count = readJson(path.join(cwd, name)).attributes.count;
      data.attributes.oldSize = data.attributes.iconSize;
      delete data.attributes.iconSize;
      writeJson(file, data);
    }
    const rule = [
      "export const fromVersion = 'v1';",
      "export const toVersion = 'v2';",
      "export const renameMap = { iconSize: 'oldSize' };",
      withTransforms ? 'export const transforms = {};' : '',
      'export const unresolved = [] as const;',
    ].join('\n');
    writeFile(rulePathOf(cwd), rule);
    const diff = createMigrationDiff(loadMigrationProject(cwd), 'v1', 'v2');
    expect(diff.summary.conversions ?? []).toHaveLength(0);
    scaffoldProjectMigrations(cwd, { fromMigrationVersion: 'v1', renderLine: () => {} });
    expect(fs.readFileSync(rulePathOf(cwd), 'utf8')).toBe(rule);
    expect(fs.existsSync(path.join(root, 'generated/conversions.ts'))).toBe(false);
    const index = readJson(path.join(root, 'generated/conversion-checks.json'));
    expect(index.rules['v1-to-v2.ts'].iconSize).toEqual({
      kind: 'valueMap',
      requiredMembers: ['small', 'medium', 'large'],
      safety: 'mapping',
    });
  });

  test('lint keeps a missing table visible and follows the effective rename or transform', () => {
    const cwd = path.join(tempRoot, 'missing-value-map');
    createNoticeCalloutProject(cwd);
    const refresh = () => scaffoldProjectMigrations(cwd, {
      fromMigrationVersion: 'v1',
      renderLine: () => {},
    });
    refresh();
    const file = rulePathOf(cwd);
    const before = fs.readFileSync(file, 'utf8');
    const empty = before.replace(
      /export const conversions: ConversionMap = \{[\s\S]*?\n\};/u,
      'export const conversions: ConversionMap = {};',
    );
    expect(empty).not.toBe(before);
    const checks = (source: string) => {
      fs.writeFileSync(file, source);
      refresh();
      return readJson(
        path.join(cwd, 'src/migrations/generated/conversion-checks.json'),
      ).rules['v1-to-v2.ts'];
    };
    expect(checks(empty).iconSize).toEqual({
      kind: 'valueMap',
      requiredMembers: ['small', 'medium', 'large'],
      safety: 'mapping',
    });
    expect(checks(empty.replace(
      'transforms: TransformMap = {}',
      'transforms: TransformMap = { iconSize: () => 28 }',
    )).iconSize).toBeUndefined();
    expect(checks(empty.replace(
      'renameMap: RenameMap = {}',
      "renameMap: RenameMap = { iconSize: 'count' }",
    )).iconSize).toEqual({ kind: 'numberFromString', safety: 'lossy' });
  });

  test(
    'iconSize string -> number migrates with a value table and no transform code',
    () => {
      const projectDir = path.join(tempRoot, 'notice-callout');
      createNoticeCalloutProject(projectDir);

      const diff = createMigrationDiff(
        loadMigrationProject(projectDir),
        'v1',
        'v2',
      );
      expect(diff.summary.conversions).toEqual([
        expect.objectContaining({
          currentPath: 'count',
          kind: 'numberFromString',
          safety: 'safe',
        }),
        expect.objectContaining({
          currentPath: 'iconSize',
          kind: 'valueMap',
          requiredMembers: ['small', 'medium', 'large'],
          safety: 'mapping',
        }),
      ]);
      expect(diff.summary.autoItems).toContainEqual(
        expect.objectContaining({ kind: 'convert', path: 'count' }),
      );
      expect(diff.summary.transformSuggestions).toEqual([]);

      scaffoldProjectMigrations(projectDir, {
        fromMigrationVersion: 'v1',
        renderLine: () => {},
      });
      const rule = fs.readFileSync(rulePathOf(projectDir), 'utf8');
      expect(rule).toContain('export const transforms: TransformMap = {};');
      expect(rule).toContain("count: { kind: 'numberFromString' },");
      expect(rule).toContain(
        "    } satisfies Record<'small' | 'medium' | 'large', number | null>,",
      );
      expect(rule).toContain('export const unresolved = [] as const;');
      expect(rule).not.toContain('TODO');
      expect(
        fs.existsSync(
          path.join(projectDir, 'src/migrations/generated/conversions.ts'),
        ),
      ).toBe(true);

      const checks = path.join(
        projectDir,
        'src/migrations/generated/conversion-checks.json',
      );
      const data = fs.readFileSync(checks, 'utf8');
      expect(readJson(checks)).toEqual({
        format: 1,
        rules: {
          'v1-to-v2.ts': {
            count: { kind: 'numberFromString', safety: 'safe' },
            iconSize: {
              kind: 'valueMap',
              requiredMembers: ['small', 'medium', 'large'],
              safety: 'mapping',
            },
          },
        },
      });
      fs.writeFileSync(checks, JSON.stringify(readJson(checks), null, '\t'));
      expect(doctorReport(projectDir).report).toContain(
        'PASS Generated src/migrations/generated/conversion-checks.json',
      );
      fs.writeFileSync(checks, data.replace('safe', 'lossy'));
      expect(doctorReport(projectDir).report).toContain(
        'FAIL Generated src/migrations/generated/conversion-checks.json',
      );
      fs.writeFileSync(checks, data);
      // Before the table is filled, doctor, verify and fuzz all fail.
      const pending = doctorReport(projectDir);
      expect(pending.failed).toBe(true);
      expect(pending.report).toContain('FAIL Conversions v1:');
      expect(pending.report).toContain('Fill conversions["iconSize"].map["small"]');
      expect(() =>
        runCli('node', [entryPath, 'migrate', 'verify', '--all'], {
          cwd: projectDir,
        }),
      ).toThrow();

      // A value outside Minimum<12>/Maximum<48> is rejected.
      fillIconSizeMap(projectDir, { large: '28', medium: '50', small: '14' });
      const outOfRange = doctorReport(projectDir);
      expect(outOfRange.failed).toBe(true);
      expect(outOfRange.report).toContain(
        'conversions["iconSize"].map["medium"] = 50 does not satisfy the current iconSize type',
      );

      fs.writeFileSync(
        rulePathOf(projectDir),
        fs
          .readFileSync(rulePathOf(projectDir), 'utf8')
          .replace('      medium: 50,', '      medium: 20,'),
      );
      runCli(
        'node',
        [entryPath, 'migrate', 'scaffold', '--from-migration-version', 'v1'],
        { cwd: projectDir },
      );
      const uncovered = doctorReport(projectDir);
      expect(uncovered.failed).toBe(true);
      expect(uncovered.report).toContain('Preview 3 additional expected-value case(s)');
      expect(doctorReport(projectDir, false).failed).toBe(false);
      acceptReviewedCases(projectDir);
      const ready = doctorReport(projectDir);
      expect(ready.report).toContain('PASS Conversions v1');
      expect(ready.report.split('\n').filter((l) => l.includes('FAIL'))).toEqual([]);
      expect(ready.failed).toBe(false);

      const fixture = readJson(fixturePathOf(projectDir));
      fixture.cases.push({
        expected: { count: 7, iconSize: 14 },
        input: { content: 'Saved', count: '7', iconSize: 'small' },
        name: 'saved small notice',
      });
      writeJson(fixturePathOf(projectDir), fixture);

      const verify = runCli(
        'node',
        [
          entryPath,
          'migrate',
          'verify',
          '--all',
          '--deprecations',
          '--strict',
        ],
        { cwd: projectDir },
      );
      expect(verify).toContain('Verified v1 -> v2');
      const fuzz = runCli(
        'node',
        [entryPath, 'migrate', 'fuzz', '--all', '--iterations', '10', '--seed', '7'],
        { cwd: projectDir },
      );
      expect(fuzz).toContain('Migration fuzzing passed');
      const fuzzSource = fs.readFileSync(
        path.join(projectDir, 'src/migrations/generated/fuzz.ts'),
        'utf8',
      );
      expect(fuzzSource).toContain("values: ['small', 'medium', 'large']");

      // A custom fixture may omit the named default. The enum sweep still
      // needs the legacy content field along with the individual member.
      writeJson(fixturePathOf(projectDir), { ...fixture, cases: fixture.cases.slice(-1) });
      expect(runCli('node', [
        entryPath, 'migrate', 'fuzz', '--all', '--iterations', '1', '--seed', '3',
      ], { cwd: projectDir })).toContain('Migration fuzzing passed');
      writeJson(fixturePathOf(projectDir), fixture);

      // The rule and generated runtime pass the project type and format check.
      typecheckMigrationProject(projectDir);

      // A missing legacy member is reported.
      fs.writeFileSync(
        rulePathOf(projectDir),
        fs
          .readFileSync(rulePathOf(projectDir), 'utf8')
          .replace('      large: 28,\n', ''),
      );
      const missing = doctorReport(projectDir, false);
      expect(missing.failed).toBe(true);
      expect(missing.report).toContain(
        'conversions["iconSize"].map has no value for saved "large"',
      );
    },
    { timeout: 180_000 },
  );

  test(
    'a hand-written transform replaces its conversion',
    () => {
      const projectDir = path.join(tempRoot, 'notice-callout-transform');
      createNoticeCalloutProject(projectDir);
      scaffoldProjectMigrations(projectDir, {
        fromMigrationVersion: 'v1',
        renderLine: () => {},
      });
      fs.writeFileSync(
        rulePathOf(projectDir),
        fs
          .readFileSync(rulePathOf(projectDir), 'utf8')
          .replace(
            'export const transforms: TransformMap = {};',
            [
              'export const transforms: TransformMap = {',
              "  iconSize: (legacyValue) => (legacyValue === 'large' ? 32 : 16),",
              '};',
            ].join('\n'),
          ),
      );
      runCli(
        'node',
        [entryPath, 'migrate', 'scaffold', '--from-migration-version', 'v1'],
        { cwd: projectDir },
      );
      const { failed, report } = doctorReport(projectDir, false);
      expect(report).toContain('PASS Conversions v1');
      expect(report.split('\n').filter((l) => l.includes('FAIL'))).toEqual([]);
      expect(failed).toBe(false);
      const verify = runCli('node', [entryPath, 'migrate', 'verify', '--all'], {
        cwd: projectDir,
      });
      expect(verify).toContain('Verified v1 -> v2');
    },
    { timeout: 120_000 },
  );

  test(
    'lossy conversions need an approvedLossy reason under --strict',
    () => {
      const projectDir = path.join(tempRoot, 'notice-callout-lossy');
      createNoticeCalloutProject(projectDir, { lossyTitle: true });
      scaffoldProjectMigrations(projectDir, {
        fromMigrationVersion: 'v1',
        renderLine: () => {},
      });
      fillIconSizeMap(projectDir);
      let rule = fs.readFileSync(rulePathOf(projectDir), 'utf8');
      // The lossy conversion is only suggested, and the change stays in review.
      expect(rule).toContain("  // title: { kind: 'truncate' },");
      expect(rule).toMatch(/unresolved = \[[\s\S]*title: stricter-constraints/u);

      // The author accepts it: uncomment it and resolve the review item.
      rule = rule
        .replace("  // title: { kind: 'truncate' },", "  title: { kind: 'truncate' },")
        .replace(/export const unresolved = \[[\s\S]*?\] as const;/u, 'export const unresolved = [] as const;')
        .replace(/^\s*\/\/ TODO MIGRATION.*\n/gmu, '')
        .replace(/^\s*\/\/ title: \(legacyValue[\s\S]*?\/\/ \},\n/mu, '');
      fs.writeFileSync(rulePathOf(projectDir), rule);
      runCli(
        'node',
        [entryPath, 'migrate', 'scaffold', '--from-migration-version', 'v1'],
        { cwd: projectDir },
      );

      const lenient = doctorReport(projectDir, false);
      expect(lenient.report).toContain('NOTE Lossy conversion');
      const strict = doctorReport(projectDir);
      expect(strict.failed).toBe(true);
      expect(strict.report).toContain(
        'Record why truncate may lose saved "title" values in approvedLossy["title"]',
      );

      const fixture = readJson(fixturePathOf(projectDir));
      fixture.approvedLossy = {
        title: 'Titles longer than 10 characters are shortened in v2.',
      };
      writeJson(fixturePathOf(projectDir), fixture);
      acceptReviewedCases(projectDir);
      const approved = doctorReport(projectDir);
      expect(approved.failed).toBe(false);
      expect(readJson(fixturePathOf(projectDir)).approvedLossy).toEqual(fixture.approvedLossy);
      expect(approved.report).toContain('PASS Conversions v1');

      const fuzz = runCli(
        'node',
        [entryPath, 'migrate', 'fuzz', '--all', '--iterations', '5', '--seed', '3'],
        { cwd: projectDir },
      );
      expect(fuzz).toContain('Migration fuzzing passed');
    },
    { timeout: 120_000 },
  );
});

describe('conversion expectations', () => {
  test('freezes numeric examples, map members and the unchanged default independently', () => {
    const dir = path.join(tempRoot, 'freeze-expectations');
    createNoticeCalloutProject(dir);
    const scaffold = () => scaffoldProjectMigrations(dir, {
      fromMigrationVersion: 'v1',
      renderLine: () => {},
    });
    scaffold();
    const before = readJson(fixturePathOf(dir));
    expect(before.cases).toContainEqual(expect.objectContaining({
      input: expect.objectContaining({ count: '42' }), expected: { count: 42 },
    }));
    expect(before.cases).toContainEqual(expect.objectContaining({
      input: expect.objectContaining({ count: '0' }), expected: { count: 0 },
    }));
    const original = before.cases[0];
    before.cases = [original, {
      name: 'my snapshot', input: { content: 'Saved', iconSize: 'small' },
      expected: { iconSize: 14 },
    }];
    writeJson(fixturePathOf(dir), before);
    fillIconSizeMap(dir);
    scaffold();
    expect(readJson(fixturePathOf(dir))).toEqual(before);
    acceptReviewedCases(dir);
    const frozen = readJson(fixturePathOf(dir));
    expect(frozen.cases).toHaveLength(6);
    expect(frozen.cases.slice(0, 2)).toEqual(before.cases);
    expect(frozen.cases).toContainEqual(expect.objectContaining({
      input: expect.objectContaining({ iconSize: 'medium' }), expected: { iconSize: 20 },
    }));
    const file = rulePathOf(dir);
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('large: 28', 'large: 24'));
    scaffold();
    const changed = previewUpgrades(dir);
    expect(changed).toContain('expects iconSize = 28, but the conversion specifies 24');
    expect(changed).not.toContain('+++ b/');
    expect(doctorReport(dir).failed).toBe(true);
    expect(readJson(fixturePathOf(dir))).toEqual(frozen);
  }, { timeout: 120_000 });

  test('uses the renamed source, preserves false, and skips transform overrides', () => {
    const flag = manifestAttribute('boolean', { required: false });
    const flags = manifestAttribute('array');
    flags.ts.items = flag;
    const before = { attributes: { enabled: flag }, manifestVersion: 2, sourceType: 'Old' };
    const after = { attributes: { flags }, manifestVersion: 2, sourceType: 'New' };
    const renameMap = [{ currentPath: 'flags', legacyPath: 'enabled' }];
    const text = "export const conversions = { flags: { kind: 'wrapArray' } };";
    const report = conversionCoverage(text, before, after, { renameMap, transforms: [] }, {});
    expect(report[0]?.cases).toContainEqual(expect.objectContaining({
      input: { enabled: false }, expected: { flags: [false] },
    }));
    expect(conversionCoverage(text, before, after, { renameMap, transforms: ['flags'] }, {})).toEqual([]);
  });

  test('preserves the added default when an optional renamed conversion source is absent', () => {
    const dir = path.join(tempRoot, 'optional-renamed-count');
    createNoticeCalloutProject(dir);
    const snapshot = path.join(dir, 'src/migrations/versions/v1');
    const legacy = readJson(path.join(snapshot, 'typia.manifest.json'));
    const field = manifestAttribute('string', { required: false });
    field.typia.constraints.pattern = '^[0-9]$';
    legacy.attributes = { content: legacy.attributes.content, total: field, iconSize: iconSizeV2() };
    writeJson(path.join(snapshot, 'typia.manifest.json'), legacy);
    writeJson(path.join(snapshot, 'block.json'), {
      name: BLOCK_NAME,
      attributes: {
        content: { type: 'string' },
        total: { type: 'string' },
        iconSize: { type: 'number' },
      },
    });
    const state = loadMigrationProject(dir);
    const block = state.blocks[0]!;
    const diff = createMigrationDiff(state, block, 'v1', 'v2');
    writeFile(rulePathOf(dir), `export const fromVersion = 'v1';
export const toVersion = 'v2';
export const renameMap = { count: 'total' };
export const transforms = {};
export const conversions = { count: { kind: 'numberFromString' } };
export const unresolved = [] as const;
`);
    ensureEdgeFixtureFile(dir, block, 'v1', 'v2', diff, { force: true });
    const fixture = readJson(fixturePathOf(dir));
    expect(fixture.cases[0].input.total).toBeUndefined();
    expect(fixture.cases[0].expected?.count).toBe(3);
    expect(fixture.cases).toContainEqual(expect.objectContaining({
      input: expect.objectContaining({ total: '7' }), expected: { count: 7 },
    }));
    delete fixture.cases[0].expected;
    writeJson(fixturePathOf(dir), fixture);
    const preview = previewUpgrades(dir);
    expect(preview).toContain('default:expected');
    expect(preview).toContain('"count": 3');
    expect(readJson(fixturePathOf(dir))).toEqual(fixture);
  }, { timeout: 30_000 });

  test('flags saved values outside the new clamp samples and covers an allowed zero', () => {
    const before = manifestAttribute('number');
    const after = manifestAttribute('number', { defaultValue: 1 });
    after.typia.constraints.maximum = 120;
    const coverage = conversionCoverage(
      "export const conversions = { x: { kind: 'clamp' } };",
      { attributes: { x: before }, manifestVersion: 2, sourceType: 'Old' },
      { attributes: { x: after }, manifestVersion: 2, sourceType: 'New' },
      { renameMap: [], transforms: [] }, {},
    );
    const existing = [{ name: 'saved 101', input: { x: 101 }, expected: { x: 100 } }];
    const plan = inspectConversionCoverage(existing, coverage);
    expect(plan.review.join(' ')).toContain('expects x = 100, but the conversion specifies 101');
    expect(plan.additions.map(({ input }) => input.x)).toEqual([121, 0]);
    expect(inspectConversionCoverage([...existing, ...plan.additions], coverage).review).toEqual(plan.review);
    expect(existing[0]!.expected).toEqual({ x: 100 });
  });

  test('keeps required siblings valid in an absent optional conversion parent', () => {
    const parent = manifestAttribute('object', { required: false });
    const label = manifestAttribute('string');
    label.typia.constraints.minLength = 3;
    parent.ts.properties = { label, size: manifestAttribute('number') };
    const next = manifestAttribute('object', { required: false });
    next.ts.properties = { label, size: manifestAttribute('string') };
    const samples = () => conversionCoverage(
      "export const conversions = { 'settings.size': { kind: 'stringFromNumber' } };",
      { attributes: { settings: parent }, manifestVersion: 2, sourceType: 'Old' },
      { attributes: { settings: next }, manifestVersion: 2, sourceType: 'New' },
      { renameMap: [], transforms: [] }, {},
    );
    const cases = samples()[0]!.cases;
    expect(cases).toHaveLength(2);
    for (const { input } of cases) {
      expect(input.settings).toMatchObject({ label: expect.stringMatching(/^.{3,}$/u) });
    }
    label.typia.constraints.pattern = '^abc$';
    const unknown = samples();
    expect(unknown[0]!.cases).toHaveLength(0);
    expect(inspectConversionCoverage([], unknown).review.join(' ')).toContain('saved input.settings.size');
  });

  test('builds a non-default first item for a fixed three-item boolean array', () => {
    const list = manifestAttribute('array');
    list.ts.items = manifestAttribute('boolean');
    list.typia.constraints.minItems = list.typia.constraints.maxItems = 3;
    const coverage = conversionCoverage(
      "export const conversions = { flag: { kind: 'firstItem' } };",
      { attributes: { flag: list }, manifestVersion: 2, sourceType: 'Old' },
      { attributes: { flag: manifestAttribute('boolean', { defaultValue: true }) }, manifestVersion: 2, sourceType: 'New' },
      { renameMap: [], transforms: [] }, {},
    );
    expect(coverage[0]!.cases).toContainEqual(expect.objectContaining({
      input: { flag: [false, true, true] },
      expected: { flag: false },
    }));
  });

  test('wraps empty text independently of a nonempty default and samples actual formats', () => {
    const label = manifestAttribute('string', { defaultValue: 'caption' });
    const labels = manifestAttribute('array');
    labels.ts.items = label;
    const cases = () => conversionCoverage(
      "export const conversions = { labels: { kind: 'wrapArray' } };",
      { attributes: { labels: label }, manifestVersion: 2, sourceType: 'Old' },
      { attributes: { labels }, manifestVersion: 2, sourceType: 'New' },
      { renameMap: [], transforms: [] }, { labels: 'caption' },
    )[0]!.cases;
    expect(cases()).toContainEqual(expect.objectContaining({
      input: { labels: '' }, expected: { labels: [''] },
    }));
    label.typia.constraints.format = 'email';
    label.wp.defaultValue = label.typia.defaultValue = 'admin@example.org';
    expect(cases().map(({ input }) => input.labels)).toEqual(['example@example.com']);
  });

  test('checks the first saved item against a different last item in a fixed-length array', () => {
    const label = manifestAttribute('string', { defaultValue: 'x' });
    const labels = manifestAttribute('array');
    labels.ts.items = label;
    labels.typia.constraints.minItems = 2;
    labels.typia.constraints.maxItems = 2;
    const [coverage] = conversionCoverage(
      "export const conversions = { label: { kind: 'firstItem' } };",
      { attributes: { label: labels }, manifestVersion: 2, sourceType: 'Old' },
      { attributes: { label }, manifestVersion: 2, sourceType: 'New' },
      { renameMap: [], transforms: [] }, {},
    );
    expect(coverage!.cases).toHaveLength(1);
    const example = coverage!.cases[0]!;
    const input = example.input.label as string[];
    expect(input).toHaveLength(2);
    expect(input[0]).not.toEqual(input[1]);
    expect(input[0]).not.toBe('x');
    expect(example.expected).toEqual({ label: input[0] });
  });

  test('covers pass-through members of nested partial maps and respects custom assertions', () => {
    const parent = manifestAttribute('object', { required: false });
    const child = iconSizeV1();
    parent.ts.properties = { child };
    const narrowed = iconSizeV1();
    narrowed.wp.enum = ['medium', 'large'];
    const next = manifestAttribute('object', { required: false });
    next.ts.properties = { child: narrowed };
    const text = "export const conversions = { 'options.child': { kind: 'valueMap', map: { small: 'medium' } } };";
    const metadata = { renameMap: [{ currentPath: 'options', legacyPath: 'settings' }], transforms: [] };
    const base = { manifestVersion: 2, sourceType: 'Notice' };
    const report = conversionCoverage(
      text,
      { ...base, attributes: { settings: parent } },
      { ...base, attributes: { options: next } },
      metadata, {},
    );
    expect(report[0]?.cases.map((item) => item.expected?.['options.child'])).toEqual([
      'medium', 'medium', 'large',
    ]);
    const custom = [{ name: 'old', input: { settings: { child: 'large' } },
      expected: { options: { child: 'large' } } }];
    expect(inspectConversionCoverage(custom, report).additions).toHaveLength(2);
  });
});

describe('saved value regressions', () => {
  function makeProject(label: string, lossyTitle = false) {
    const dir = path.join(tempRoot, label);
    createNoticeCalloutProject(dir, { lossyTitle });
    const legacy = path.join(dir, 'src/migrations/versions/v1/typia.manifest.json');
    const snapshot = readJson(legacy);
    // Isolate the case under review from the numeric-pattern decision.
    snapshot.attributes.count = readJson(
      path.join(dir, 'typia.manifest.json'),
    ).attributes.count;
    writeJson(legacy, snapshot);
    return dir;
  }

  function scaffold(dir: string) {
    scaffoldProjectMigrations(dir, {
      fromMigrationVersion: 'v1',
      renderLine: () => {},
    });
  }

  function editRule(dir: string, change: (source: string) => string) {
    const file = rulePathOf(dir);
    const source = fs.readFileSync(file, 'utf8');
    const next = change(source);
    expect(next).not.toBe(source);
    fs.writeFileSync(file, next);
    scaffold(dir);
  }

  test('verifies the result of the table even if the default is valid', () => {
    const dir = makeProject('constant-result');
    scaffold(dir);
    fillIconSizeMap(dir);
    const verify = () =>
      runCli(
        'node',
        [entryPath, 'migrate', 'verify', '--all', '--format', 'text'],
        { cwd: dir, stdio: 'pipe' },
      );
    expect(verify()).toContain('Verified v1 -> v2');
    editRule(dir, (source) =>
      source.replace(
        /    iconSize: resolveMigrationAttribute\([\s\S]*?    \),/u,
        '    iconSize: 20,',
      ),
    );
    expect(verify).toThrow(/iconSize/u);
    expect(() => runCli(
      'node',
      [entryPath, 'migrate', 'fuzz', '--all', '--iterations', '1', '--format', 'text'],
      { cwd: dir, stdio: 'pipe' },
    )).toThrow(/iconSize/u);
  }, { timeout: 120_000 });

  test('verify checks the table from the default case, as fuzz does', () => {
    const dir = makeProject('conversion-input');
    scaffold(dir);
    const verifySource = fs.readFileSync(
      path.join(dir, 'src', 'migrations', 'generated', 'verify.ts'),
      'utf8',
    );
    expect(verifySource).toContain(
      [
        '  const conversionInput0 =',
        "    cases0.find((fixtureCase) => fixtureCase.name === 'default')?.input ??",
        '    cases0.find((fixtureCase) => fixtureCase.input)?.input ??',
        '    {};',
        '  const conversionProblems0 = checkRuleConversions(',
        '    rule0,',
        '    legacyManifest0,',
        '    conversionInput0,',
      ].join('\n'),
    );

    // Another case listed first does not change the saved input.
    fillIconSizeMap(dir);
    const fixturePath = fixturePathOf(dir);
    const fixture = readJson(fixturePath);
    fixture.cases.unshift({ input: { content: 'Saved' }, name: 'partial' });
    writeJson(fixturePath, fixture);
    expect(
      runCli(
        'node',
        [entryPath, 'migrate', 'verify', '--all', '--format', 'text'],
        { cwd: dir, stdio: 'pipe' },
      ),
    ).toContain('Verified v1 -> v2');
  }, { timeout: 120_000 });

  test('checks the selected kind against the enum source', () => {
    const dir = makeProject('wrong-kind');
    scaffold(dir);
    editRule(dir, (source) =>
      source.replace(
        /export const conversions: ConversionMap = \{[\s\S]*?\n\};/u,
        [
          'export const conversions: ConversionMap = {',
          "  iconSize: { kind: 'numberFromString' },",
          '};',
        ].join('\n'),
      ),
    );
    const result = doctorReport(dir);
    expect(result.failed).toBe(true);
    expect(result.report).toMatch(/FAIL .*iconSize/u);
  });

  test('checks selected sources, explicit widened maps and unsupported branch paths', () => {
    const dir = makeProject('source-plans');
    const state = loadMigrationProject(dir);
    const block = state.blocks[0]!;
    const diff = createMigrationDiff(state, 'v1', 'v2');
    const old = iconSizeV1();
    const wider = iconSizeV1();
    wider.wp.enum = ['small', 'medium', 'large', 'huge'];
    const display = manifestAttribute('object');
    const compact = manifestAttribute('object');
    compact.ts.properties = { iconSize: old };
    display.ts.kind = 'union';
    display.ts.union = { discriminator: 'variant', branches: { compact } };
    const current = block.currentManifest;
    const legacyManifest = {
      ...current,
      attributes: {
        count: manifestAttribute('string'), savedCount: manifestAttribute('number'),
        iconSize: old, display,
      },
    };
    const check = (
      entries: NonNullable<ReturnType<typeof readRuleConversions>>['entries'],
    ) =>
      inspectRuleConversions({
        block: { ...block, currentManifest: {
          ...current, attributes: { ...current.attributes, iconSize: wider, display },
        } },
        conversions: { entries },
        diff: { ...diff, summary: {
          ...diff.summary, conversions: [{
            kind: 'numberFromString', safety: 'lossy', detail: 'text',
            currentPath: 'count', legacyPath: 'count',
          }],
        } },
        metadata: {
          transforms: [],
          renameMap: [{ currentPath: 'count', legacyPath: 'savedCount' }],
        },
        fixture: { cases: [], fromVersion: 'v1', toVersion: 'v2' },
        legacyManifest,
      });
    expect(check({ iconSize: { kind: 'valueMap', map: { small: 'huge' } } }))
      .toEqual({ approvals: [], problems: [] });
    expect(check({ iconSize: { kind: 'valueMap', map: { small: 'bad', missing: 'huge' } } })
      .problems).toHaveLength(2);
    expect(check({ 'display.compact.iconSize': { kind: 'valueMap', map: {} } })
      .problems.join(' ')).toContain('transform with an expected-value fixture');
  });

  test('requires a decision after someone deletes the review markers', () => {
    const dir = makeProject('missing-lossy', true);
    scaffold(dir);
    fillIconSizeMap(dir);
    editRule(dir, (source) =>
      source
        .replace(
          /export const unresolved = \[[\s\S]*?\] as const;/u,
          'export const unresolved = [] as const;',
        )
        .replace(/^\s*\/\/ TODO MIGRATION.*\n/gmu, ''),
    );
    const result = doctorReport(dir);
    expect(result.failed).toBe(true);
    expect(result.report).toMatch(/FAIL .*title/u);
    const lenient = doctorReport(dir, false);
    expect(lenient.failed).toBe(false);
    expect(lenient.report).toMatch(/NOTE Lossy conversion .*title/u);
  });

  test.each([
    ['^[0-9]+$', '9007199254740993'],
    ['^[0-9]*$', ''],
    ['^(0|[1-9][0-9]{0,15})$', '9007199254740993'],
    ['^[0-9]{3}$', '007'],
  ])('requires review when %s admits %j', (pattern, example) => {
    const legacy = manifestAttribute('string');
    legacy.typia.constraints.pattern = pattern;
    expect(new RegExp(pattern).test(example)).toBe(true);
    const plan = classifyConversion(legacy, manifestAttribute('number'));
    expect(plan).toMatchObject({ kind: 'numberFromString', safety: 'lossy' });
  });

  test('keeps every nested decision in both declaration orders', () => {
    const plans = ['first', 'last'].map((order) => {
      const dir = makeProject('nested-' + order);
      const count = manifestAttribute('string');
      const unit = manifestAttribute('string');
      for (const version of ['v1', 'v2']) {
        const file = path.join(dir, 'src/migrations/versions', version, 'typia.manifest.json');
        const snapshot = readJson(file);
        const settings = manifestAttribute('object');
        settings.ts.properties = version === 'v1'
          ? { count: manifestAttribute('number') }
          : order === 'first' ? { count, unit } : { unit, count };
        snapshot.attributes.settings = settings;
        writeJson(file, snapshot);
        if (version === 'v2')
          writeJson(path.join(dir, 'typia.manifest.json'), snapshot);
      }
      const { summary } = createMigrationDiff(loadMigrationProject(dir), 'v1', 'v2');
      return {
        converted: summary.conversions?.map((item) => item.currentPath)
          .filter((key) => key.startsWith('settings.')) ?? [],
        pending: summary.manualItems.map((item) => item.path)
          .filter((key) => key.startsWith('settings.')),
      };
    });
    const expected = { converted: ['settings.count'], pending: ['settings.unit'] };
    expect(plans).toEqual([expected, expected]);
  });

  test('compiles the multiline Record for a long enum with ttsc', () => {
    const dir = makeProject('long-enum');
    const file = path.join(dir, 'src/migrations/versions/v1/typia.manifest.json');
    const snapshot = readJson(file);
    snapshot.attributes.iconSize.wp.enum = [
      'extra-small', 'small', 'medium', 'large', 'extra-large',
    ];
    writeJson(file, snapshot);
    scaffold(dir);
    expect(fs.readFileSync(rulePathOf(dir), 'utf8')).toContain('satisfies Record<');
    typecheckMigrationProject(dir);
  }, { timeout: 120_000 });
});
