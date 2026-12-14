import { afterAll, describe, expect, test } from 'bun:test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  addLegacyVersion,
  cleanupMigrationTempRoot,
  createMigrationTempRoot,
  createMultiBlockMigrationProject,
  createTypeCoercionProject,
  createVersionedMigrationProject,
  entryPath,
  runCli,
  writeJson,
} from './helpers/migration-test-harness.js';
import { doctorProjectMigrations } from '../src/runtime/migrations.js';

import { inspectFixtureAssertions } from '../src/runtime/migration/migration-fixture-assertions.js';
import type {
  MigrationDiff,
  MigrationFixtureCase,
} from '../src/runtime/migration/migration-types.js';

const temp = createMigrationTempRoot('wp-typia-upgrade-rules-');
afterAll(() => cleanupMigrationTempRoot(temp));

function migrate(cwd: string, ...args: string[]) {
  return runCli('node', [entryPath, 'migrate', ...args, '--format', 'text'], {
    cwd,
  });
}

function snapshot(root: string) {
  return fs.readdirSync(root, { recursive: true, encoding: 'utf8' })
    .sort()
    .filter((name) => fs.lstatSync(path.join(root, name)).isFile())
    .map((name) => [name, fs.readFileSync(path.join(root, name), 'utf8')]);
}

test('preview repairs 0.29.4 imports and adds expectations without replacing custom work', () => {
  const cwd = path.join(temp, 'old project');
  createVersionedMigrationProject(cwd);
  const src = path.join(cwd, 'src');
  for (const name of ['block.json', 'typia.manifest.json']) {
    fs.renameSync(path.join(cwd, name), path.join(src, name));
  }
  const wrappers = ['manifest-document.ts', 'manifest-defaults-document.ts'];
  for (const name of wrappers) {
    fs.writeFileSync(path.join(src, name), [
      '// This project keeps its own file header.',
      "import rawCurrentManifest from './typia.manifest.json';",
      'export default rawCurrentManifest;',
      '',
    ].join('\n'));
  }
  migrate(cwd, 'scaffold', '--all');
  const rule = path.join(src, 'migrations/rules/v1-to-v3.ts');
  const fixtures = path.join(src, 'migrations/fixtures/v1-to-v3.json');
  const source = fs.readFileSync(rule, 'utf8')
    .replace(/import type \{\n  ManifestAttribute,[\s\S]*?import rawCurrentManifest from/u, 'import currentManifest from')
    .replace(/const currentAttributes:[\s\S]*?;\n\n/u, '')
    .replace(/currentAttributes\./gu, 'currentManifest.attributes.')
    .replace('transforms: TransformMap = {};', 'transforms: TransformMap = { content: () => "custom" };');
  fs.writeFileSync(rule, source);
  const original = [
    { input: { content: 'Saved' }, name: 'default' },
    { expected: { content: 'custom' }, input: { content: 'User' }, name: 'custom' },
  ];
  writeJson(fixtures, { cases: original, fromVersion: 'v1', toVersion: 'v3' });
  const before = snapshot(cwd);
  const lines: string[] = [];
  expect(() => doctorProjectMigrations(cwd, {
    all: true,
    renderLine: (line) => lines.push(line),
  })).toThrow(/Migration doctor failed/);
  const report = lines.join('\n');
  expect(report).toContain('FAIL JSON import');
  expect(report).toContain('migrate upgrade-rules --from-migration-version v1');
  expect(report).toContain('NOTE Fixture assertions');
  expect(report).not.toContain('Delete it');

  const preview = migrate(cwd, 'upgrade-rules', '--all');
  expect(snapshot(cwd)).toEqual(before);
  expect(preview).toContain('parseManifestDocument');
  expect(preview).toContain("with { type: 'json' }");
  expect(preview).not.toContain('versions/v1/');
  // Apply only to the disposable project, exactly as a maintainer could after review.
  execFileSync('git', ['apply', '-'], { cwd, input: preview });
  for (const name of wrappers) {
    expect(fs.readFileSync(path.join(src, name), 'utf8')).toContain("with { type: 'json' }");
  }
  expect(fs.readFileSync(rule, 'utf8')).toContain('content: () => "custom"');
  const { cases } = JSON.parse(fs.readFileSync(fixtures, 'utf8'));
  expect(cases.slice(0, 2)).toEqual(original);
  expect(cases[2].expected).toEqual({ isVisible: false });
  expect(migrate(cwd, 'upgrade-rules', '--all')).toContain('No legacy changes');
  migrate(cwd, 'scaffold', '--all');
  expect(migrate(cwd, 'doctor', '--all')).toContain('PASS Migration doctor summary');
  expect(migrate(cwd, 'verify', '--all')).toContain('Verified v1 -> v3 (3 case(s))');
}, { timeout: 120_000 });

test(
  'JSON upgrade preview separates patches from review notes',
  () => {
    const cwd = path.join(temp, 'json-upgrade');
    createTypeCoercionProject(cwd);
    migrate(cwd, 'scaffold', '--all');
    const relative = 'src/migrations/fixtures/v1-to-v3.json';
    const file = path.join(cwd, relative);
    const old = {
      input: { clickCount: '9' },
      name: 'transform:clickCount->clickCount',
    };
    writeJson(file, { cases: [old], fromVersion: 'v1', toVersion: 'v3' });
    const before = snapshot(cwd);
    function preview() {
      const args = ['migrate', 'upgrade-rules', '--all', '--format', 'json'];
      return JSON.parse(runCli('node', [entryPath, ...args], { cwd }));
    }
    const { ok, data } = preview();
    expect(ok).toBe(true);
    expect(data.subcommand).toBe('upgrade-rules');
    expect(data.mode).toBe('preview');
    expect(snapshot(cwd)).toEqual(before);
    expect(data.report.patches).toHaveLength(1);
    const [change] = data.report.patches;
    expect(change.file).toBe(relative);
    expect(change.patch).not.toContain('Preview only');
    execFileSync('git', ['apply', '-'], { cwd, input: change.patch });
    expect(JSON.parse(fs.readFileSync(file, 'utf8')).cases[0]).toEqual(old);
    expect(preview().data.report.patches).toEqual([]);
    fs.unlinkSync(file);
    expect(preview().data.report.review.join('\n')).toContain('incomplete');
  },
  { timeout: 120_000 },
);

test('upgrade previews a typed transform assertion without changing a legacy input', () => {
  const cwd = path.join(temp, 'transform-preview');
  createTypeCoercionProject(cwd);
  migrate(cwd, 'scaffold', '--all');
  const file = path.join(cwd, 'src/migrations/fixtures/v1-to-v3.json');
  const name = 'transform:clickCount->clickCount';
  const old = { input: { clickCount: '9' }, name };
  writeJson(file, { cases: [old], fromVersion: 'v1', toVersion: 'v3' });
  const before = fs.readFileSync(file, 'utf8');
  const patch = migrate(cwd, 'upgrade-rules', '--all');
  expect(fs.readFileSync(file, 'utf8')).toBe(before);
  execFileSync('git', ['apply', '-'], { cwd, input: patch });
  expect(JSON.parse(fs.readFileSync(file, 'utf8')).cases).toEqual([
    old,
    {
      name: `${name}:expected`,
      input: { clickCount: '42' },
      expected: { clickCount: 42 },
    },
  ]);
  expect(migrate(cwd, 'upgrade-rules', '--all')).toContain('No legacy changes');
});

test('doctor reports the missing converted field without replacing a custom expected value', () => {
  const cwd = path.join(temp, 'partial-assertion');
  createTypeCoercionProject(cwd);
  migrate(cwd, 'scaffold', '--all');
  const file = path.join(cwd, 'src/migrations/fixtures/v1-to-v3.json');
  const rule = path.join(cwd, 'src/migrations/rules/v1-to-v3.ts');
  const source = fs.readFileSync(rule, 'utf8')
    .replace(/^.*TODO MIGRATION:.*$/gm, '')
    .replace(/export const unresolved = \[[\s\S]*?\] as const;/, 'export const unresolved = [] as const;')
    .replace(/export const transforms: TransformMap = \{[\s\S]*?\};/, 'export const transforms: TransformMap = { clickCount: (value) => Number(value) };');
  fs.writeFileSync(rule, source);
  migrate(cwd, 'scaffold', '--all');
  const name = 'transform:clickCount->clickCount';
  const saved = { input: { clickCount: '9' }, name, expected: { size: 3 } };
  const cases = [
    { input: { clickCount: '1' }, name: 'default' },
    saved,
    { input: { clickCount: 9 }, name: `${name}:expected`, expected: { clickCount: 9 } },
  ];
  writeJson(file, { cases, fromVersion: 'v1', toVersion: 'v3' });
  const before = snapshot(cwd);
  const report = migrate(cwd, 'doctor', '--all');
  expect(report).toContain('PASS Migration doctor summary');
  expect(report).toContain('NOTE Fixture assertions src/migrations/fixtures/v1-to-v3.json');
  expect(report).toContain('transform:clickCount->clickCount');
  expect(report).toContain('legacy string at input.clickCount');
  expect(report).toContain('expected["clickCount"]');
  const preview = migrate(cwd, 'upgrade-rules', '--all');
  expect(preview).toContain('Review src/migrations/fixtures/v1-to-v3.json manually.');
  expect(preview).toContain('expected["clickCount"]');
  expect(preview).not.toContain('No legacy changes');
  expect(preview).not.toContain('+++ b/');
  expect(snapshot(cwd)).toEqual(before);

  // A separately named case may deliberately check a falsy result.
  const zero = { name: 'stored zero', input: { clickCount: '0' }, expected: { clickCount: 0 } };
  writeJson(file, { cases: [...cases, zero], fromVersion: 'v1', toVersion: 'v3' });
  expect(migrate(cwd, 'doctor', '--all')).not.toContain('NOTE Fixture assertions');
  expect(migrate(cwd, 'upgrade-rules', '--all')).toContain('No legacy changes');
}, { timeout: 60_000 });

test('a reviewed rename needs a paired input and expectation even without a generated case', () => {
  const cwd = path.join(temp, 'reviewed-rename');
  createVersionedMigrationProject(cwd);
  const root = path.join(cwd, 'src/migrations');
  const manifestFile = path.join(root, 'versions/v1/typia.manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
  manifest.attributes.label = manifest.attributes.content;
  writeJson(manifestFile, manifest);
  migrate(cwd, 'scaffold', '--all');
  const rule = path.join(root, 'rules/v1-to-v3.ts');
  const source = fs.readFileSync(rule, 'utf8')
    .replace(/export const renameMap: RenameMap = \{[\s\S]*?\};/, `export const renameMap: RenameMap = {
  // content: 'label',
};`);
  fs.writeFileSync(rule, source);
  expect(migrate(cwd, 'upgrade-rules', '--all')).not.toContain('input.label');
  fs.writeFileSync(rule, source.replace('// content:', 'content:'));
  migrate(cwd, 'scaffold', '--all');
  const before = snapshot(cwd);
  for (const command of ['doctor', 'upgrade-rules']) {
    const report = migrate(cwd, command, '--all');
    expect(report).toContain('legacy string at input.label');
    expect(report).toContain('expected["content"]');
    expect(report).not.toContain('+++ b/');
  }
  expect(snapshot(cwd)).toEqual(before);
  const fixture = path.join(root, 'fixtures/v1-to-v3.json');
  const doc = JSON.parse(fs.readFileSync(fixture, 'utf8'));
  doc.cases.push({
    name: 'previous notice',
    input: { label: 'Welcome' },
    expected: { content: 'Welcome' },
  });
  writeJson(fixture, doc);
  expect(migrate(cwd, 'doctor', '--all')).not.toContain('NOTE Fixture assertions');
  expect(migrate(cwd, 'upgrade-rules', '--all')).toContain('No legacy changes');
}, { timeout: 60_000 });

test('preview respects a single version and preserves existing assertions', () => {
  const cwd = path.join(temp, 'versions');
  createVersionedMigrationProject(cwd);
  addLegacyVersion(cwd, 'v2');
  migrate(cwd, 'scaffold', '--all');
  const fixtures = path.join(cwd, 'src/migrations/fixtures/v2-to-v3.json');
  const fixture = JSON.parse(fs.readFileSync(fixtures, 'utf8'));
  delete fixture.cases[0].expected;
  writeJson(fixtures, fixture);
  const before = snapshot(cwd);
  expect(migrate(cwd, 'upgrade-rules', '--from-migration-version', 'v1')).toContain(
    'No legacy changes',
  );
  const output = migrate(cwd, 'upgrade-rules', '--all');
  expect(output).toContain('v2-to-v3.json');
  expect(output).not.toContain('v1-to-v3.json');
  expect(() => migrate(cwd, 'upgrade-rules', '--all', '--force')).toThrow(
    /read-only/,
  );
  expect(() => migrate(cwd, 'upgrade-rules', '--from-migration-version', 'v9')).toThrow(
    /Unsupported migration version/,
  );
  expect(snapshot(cwd)).toEqual(before);
}, { timeout: 60_000 });

test('preview skips absent block histories and never creates missing rules or fixtures', () => {
  const cwd = path.join(temp, 'partial');
  createMultiBlockMigrationProject(cwd, { includeLegacyChild: false });
  const before = snapshot(cwd);
  const preview = migrate(cwd, 'upgrade-rules', '--all');
  expect(preview).toContain('migrate scaffold');
  expect(preview).not.toContain('multi-parent-item/');
  expect(snapshot(cwd)).toEqual(before);
});

test('doctor and upgrade-rules never run project scripts to fill a missing manifest', () => {
  const cwd = path.join(temp, 'missing-manifest');
  createVersionedMigrationProject(cwd);
  fs.unlinkSync(path.join(cwd, 'typia.manifest.json'));
  const pkg = path.join(cwd, 'package.json');
  fs.writeFileSync(
    path.join(cwd, 'sync.cjs'),
    "require('node:fs').writeFileSync('ran-sync', 'yes');",
  );
  writeJson(pkg, {
    ...JSON.parse(fs.readFileSync(pkg, 'utf8')),
    scripts: { 'sync-types': 'node sync.cjs' },
  });
  const before = snapshot(cwd);
  expect(() => migrate(cwd, 'upgrade-rules', '--all')).toThrow(/read-only/);
  expect(() => migrate(cwd, 'doctor', '--all')).toThrow(
    /Migration doctor failed/,
  );
  expect(snapshot(cwd)).toEqual(before);
});

test('preserves literal JSON and leaves unrecognized custom rule imports for review', () => {
  const cwd = path.join(temp, 'custom');
  createVersionedMigrationProject(cwd);
  migrate(cwd, 'scaffold', '--all');
  const rule = path.join(cwd, 'src/migrations/rules/v1-to-v3.ts');
  const fixture = path.join(cwd, 'src/migrations/fixtures/v1-to-v3.json');
  const custom = "import currentManifest from '../../custom';\nexport const content = currentManifest.attributes.content;\n";
  fs.writeFileSync(rule, custom);
  const input = '{"name":"default","input":{"id":9007199254740993,"content":"\\u0041"}}';
  fs.writeFileSync(
    fixture,
    `{"cases":[${input}],"fromVersion":"v1","toVersion":"v3"}\n`,
  );
  const preview = migrate(cwd, 'upgrade-rules', '--all');
  expect(preview).toContain('Review src/migrations/rules/v1-to-v3.ts manually');
  expect(preview).not.toContain('+++ b/src/migrations/rules/');
  execFileSync('git', ['apply', '-'], { cwd, input: preview });
  expect(fs.readFileSync(rule, 'utf8')).toBe(custom);
  expect(fs.readFileSync(fixture, 'utf8')).toContain(input);
  fs.writeFileSync(fixture, '{"cases":null}');
  expect(() => migrate(cwd, 'upgrade-rules', '--all')).toThrow(
    /Expected named cases.*v1-to-v3.json/,
  );
});

describe('fixture assertion coverage', () => {
  const diff: MigrationDiff = {
    currentTypeName: 'Example',
    fromVersion: 'v1',
    toVersion: 'v2',
    summary: {
      auto: 1,
      autoItems: [],
      manual: 0,
      manualItems: [],
      renameCandidates: [
        {
          autoApply: true,
          currentPath: 'settings.show',
          legacyPath: 'settings.isVisible',
          reason: 'same type',
          score: 1,
        },
      ],
      transformSuggestions: [],
    },
  };

  const rename = {
    name: 'rename:settings.isVisible->settings.show',
    input: { settings: { isVisible: false } },
    expected: { 'settings.show': false },
  };
  const conversion = {
    name: 'transform:schemaVersion->schemaVersion',
    input: { schemaVersion: 2 },
    expected: { schemaVersion: '2' },
  };

  test('matches typed inputs and assertions within a case, not across unrelated cases', () => {
    const unrelated: MigrationFixtureCase[] = [
      { ...rename, expected: { 'settings.className': '' } },
      { ...conversion, expected: { size: 3 } },
    ];
    const split: MigrationFixtureCase[] = [
      ...unrelated,
      {
        name: 'new values',
        input: {
          settings: { show: false },
          schemaVersion: 'legacy:schemaVersion',
        },
        expected: { ...rename.expected, ...conversion.expected },
      },
    ];
    const plan = inspectFixtureAssertions(split, [rename, conversion], diff);
    expect(plan.additions).toEqual([]);
    expect(plan.review).toHaveLength(2);
    expect(plan.review[0]).toContain('input.settings.isVisible');
    expect(plan.review[0]).toContain('expected["settings.show"]');
    expect(plan.review[1]).toContain('legacy number at input.schemaVersion');
    expect(plan.review[1]).toContain('expected["schemaVersion"]');
  });

  test('accepts custom case names, nested expected objects, dotted keys and falsy values', () => {
    const examples: NonNullable<MigrationFixtureCase['expected']>[] = [
      { settings: { show: false } },
      { 'settings.show': false },
    ];
    for (const expected of examples) {
      const cases: MigrationFixtureCase[] = [
        { name: 'my notice', input: rename.input, expected },
        {
          name: 'format zero',
          input: { schemaVersion: 0 },
          expected: { schemaVersion: '' },
        },
      ];
      expect(inspectFixtureAssertions(cases, [rename, conversion], diff)).toEqual(
        {
          additions: [],
          review: [],
        },
      );
    }
  });

  test('requires each added default to be exercised with the target omitted', () => {
    const generated = {
      name: 'default',
      input: {},
      expected: { size: 3, subtitle: '' },
    };
    const cases: MigrationFixtureCase[] = [
      { name: 'default', input: {}, expected: { size: 3 } },
      {
        name: 'supplied',
        input: { subtitle: 'Hello' },
        expected: { subtitle: 'Hello' },
      },
    ];
    const plan = inspectFixtureAssertions(cases, [generated], diff);
    expect(plan.review).toHaveLength(1);
    expect(plan.review[0]).toContain('omit subtitle');
    expect(plan.additions).toEqual([]);
  });

  test('an additive patch only suggests targets that a custom case did not cover', () => {
    const input = {};
    const original = { name: 'default', input };
    const generated = { ...original, expected: { size: 3, title: 'Welcome' } };
    const custom = {
      name: 'display',
      input,
      expected: { title: 'My custom default' },
    };
    expect(inspectFixtureAssertions([original, custom], [generated], diff)).toEqual(
      {
        additions: [{ name: 'default:expected', input, expected: { size: 3 } }],
        review: [],
      },
    );
  });

  test('preserves occupied :expected names, skips unassertable examples and avoids redundant patches', () => {
    const original = { name: conversion.name, input: { schemaVersion: 'old' } };
    const reserved = {
      name: conversion.name + ':expected',
      input: {},
      expected: {},
    };
    const plan = inspectFixtureAssertions(
      [original, reserved],
      [conversion],
      diff,
    );
    expect(plan.additions).toEqual([]);
    expect(plan.review).toHaveLength(1);
    const custom = { ...conversion, name: 'my own example' };
    expect(inspectFixtureAssertions([original, custom], [conversion, { input: {}, name: 'union' }], diff)).toEqual(
      {
        additions: [],
        review: [],
      },
    );
  });
});

test('a confirmed manual rename adds a distinct value case and detects fallback', () => {
  const cwd = path.join(temp, 'paired-rename');
  createVersionedMigrationProject(cwd);
  const root = path.join(cwd, 'src/migrations');
  const original = path.join(root, 'versions/v1/typia.manifest.json');
  const legacy = JSON.parse(fs.readFileSync(original, 'utf8'));
  legacy.attributes.bannerCopy = legacy.attributes.content;
  delete legacy.attributes.content;
  writeJson(original, legacy);
  const metadata = path.join(root, 'versions/v1/block.json');
  const block = JSON.parse(fs.readFileSync(metadata, 'utf8'));
  block.attributes.bannerCopy = block.attributes.content;
  delete block.attributes.content;
  writeJson(metadata, block);
  migrate(cwd, 'scaffold', '--all');
  const file = path.join(root, 'rules/v1-to-v3.ts');
  const fixture = path.join(root, 'fixtures/v1-to-v3.json');
  const rule = fs.readFileSync(file, 'utf8')
    .replace(/export const renameMap: RenameMap = \{[\s\S]*?\};/u, `export const renameMap: RenameMap = {
  content: 'bannerCopy',
};`)
    .replace(/export const unresolved = \[[\s\S]*?\] as const;/u, 'export const unresolved = [] as const;')
    .replace(/^.*TODO MIGRATION:.*\n/gmu, '');
  fs.writeFileSync(file, rule);
  migrate(cwd, 'scaffold', '--all');
  const cases = JSON.parse(fs.readFileSync(fixture, 'utf8')).cases;
  const first = cases[0];
  first.expected = { ...first.expected, content: 'Hello' };
  writeJson(fixture, { fromVersion: 'v1', toVersion: 'v3', cases });
  const before = snapshot(cwd);
  const preview = migrate(cwd, 'upgrade-rules', '--all');
  expect(preview).toContain('rename:bannerCopy->content:expected');
  expect(migrate(cwd, 'doctor', '--all')).toContain('additional expected-value case');
  expect(snapshot(cwd)).toEqual(before);
  execFileSync('git', ['apply', '-'], { cwd, input: preview });
  const patched = JSON.parse(fs.readFileSync(fixture, 'utf8')).cases;
  expect(patched.slice(0, cases.length)).toEqual(cases);
  const example = patched[patched.length - 1];
  expect(example.input.bannerCopy).not.toBe('Hello');
  expect(example.expected.content).toBe(example.input.bannerCopy);
  expect(migrate(cwd, 'upgrade-rules', '--all')).not.toContain('+++ b/');
  migrate(cwd, 'verify', '--all');
  migrate(cwd, 'fixtures', '--all', '--force');
  const refreshed = JSON.parse(fs.readFileSync(fixture, 'utf8')).cases;
  expect(refreshed).toContainEqual(example);
  expect(refreshed[0].expected?.content).toBeUndefined();
  expect(migrate(cwd, 'doctor', '--all')).not.toContain('NOTE Fixture assertions');
  fs.writeFileSync(file, rule.replace("content: 'bannerCopy',", ''));
  expect(() => migrate(cwd, 'verify', '--all')).toThrow(/rename:bannerCopy->content:expected/);
}, { timeout: 60_000 });

test('reviewed fixtures skip transforms, incomplete maps and incompatible targets', () => {
  const cwd = path.join(temp, 'ambiguous-rename');
  createVersionedMigrationProject(cwd);
  const root = path.join(cwd, 'src/migrations');
  const file = path.join(root, 'versions/v1/typia.manifest.json');
  const manifest = JSON.parse(fs.readFileSync(file, 'utf8'));
  manifest.attributes = { buttonCaption: manifest.attributes.content };
  writeJson(file, manifest);
  migrate(cwd, 'scaffold', '--all');
  const direct = path.join(root, 'rules/v1-to-v3.ts');
  for (const [target, transform, pending] of [
    ['content', 'content: (value) => String(value)', ''],
    ['content', 'content: customCoercion', ''],
    ['content', '', "'review me'"],
    ['isVisible', '', ''],
  ]) {
    fs.writeFileSync(direct, `export const fromVersion = 'v1';
export const toVersion = 'v3';
export const renameMap = { ${target}: 'buttonCaption' };
export const transforms = { ${transform} };
export const unresolved = [${pending}] as const;
throw new Error('Do not run user code');
`);
    const before = snapshot(cwd);
    const output = migrate(cwd, 'upgrade-rules', '--all');
    expect(output).not.toContain('rename:buttonCaption->' + target + ':expected');
    expect(snapshot(cwd)).toEqual(before);
  }
  fs.writeFileSync(direct, `export const fromVersion = 'v1';
export const toVersion = 'v3';
export const renameMap = { title: 'oldTitle', content: 'buttonCaption' };
export const transforms = {};
export const unresolved = [] as const;
throw new Error('Do not run user code');
`);
  expect(migrate(cwd, 'upgrade-rules', '--all')).toContain(
    'rename:buttonCaption->content:expected',
  );
}, { timeout: 30_000 });
