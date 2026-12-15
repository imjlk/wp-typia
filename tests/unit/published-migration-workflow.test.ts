import { expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  assertMigrationPins,
  assertPublishedFixtures,
  editPublishedBlock,
  expectMigrationFailure,
  reviewPublishedRule,
  smokePublishedMigration,
} from '../../scripts/lib/migration-smoke.mjs';

type Job = {
  needs?: string;
  permissions?: Record<string, string>;
  steps: { uses?: string; with?: Record<string, unknown>; run?: string }[];
};

const workflow = Bun.YAML.parse(
  fs.readFileSync(
    path.resolve(import.meta.dir, '../../.github/workflows/publish.yml'),
    'utf8',
  ),
) as { permissions: Record<string, string>; jobs: Record<string, Job> };

test('only a successful publish can start the read-only registry smoke', () => {
  const { publish, smoke } = workflow.jobs;
  expect(smoke.needs).toBe('publish');
  expect(smoke).not.toHaveProperty('if');
  expect(smoke.permissions ?? workflow.permissions).toEqual({ contents: 'read' });
  expect(publish.permissions?.['id-token']).toBe('write');
  const checkout = (job: Job) =>
    job.steps.find((step) => step.uses?.startsWith('actions/checkout@'))?.with;
  expect(checkout(smoke)?.ref).toBe(checkout(publish)?.ref);
  expect(checkout(smoke)?.['persist-credentials']).toBe(false);
});

test('the smoke runs the exact release CLI version without a workspace install', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wp-typia-smoke-job-'));
  try {
    fs.mkdirSync(path.join(dir, 'packages/wp-typia'), { recursive: true });
    fs.writeFileSync(
      path.join(dir, 'packages/wp-typia/package.json'),
      JSON.stringify({ name: 'wp-typia', version: '1.2.3' }),
    );
    fs.mkdirSync(path.join(dir, 'scripts'));
    fs.writeFileSync(
      path.join(dir, 'scripts/smoke-published-migration.mjs'),
      'console.log(JSON.stringify(process.argv.slice(2))); process.exitCode = 7;',
    );
    const commands = workflow.jobs.smoke.steps.flatMap((step) => step.run ?? []);
    expect(commands).toHaveLength(1);
    const result = Bun.spawnSync(
      ['bash', '-eo', 'pipefail', '-c', commands[0]],
      {
        cwd: dir,
      },
    );
    expect(result.stdout.toString().trim()).toBe('["1.2.3"]');
    expect(result.exitCode).toBe(7);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('published migration validates the CLI version before starting npm', () => {
  for (const args of [[], ['latest'], ['1.2'], ['1.2.3', '--help']]) {
    expect(() => smokePublishedMigration(args)).toThrow('Usage:');
  }
});

test('all migration scripts used by the smoke must pin the exact CLI version', () => {
  const version = 'wp-typia@1.2.3';
  const names = [
    'migration:release',
    'migration:scaffold',
    'migration:doctor',
    'migration:verify',
    'migration:fuzz',
  ];
  const scripts = Object.fromEntries(
    names.map((key) => [
      key,
      `npx --yes ${version} migrate ${key.split(':')[1]}`,
    ]),
  );
  expect(() => assertMigrationPins({ scripts }, version)).not.toThrow();
  for (const manifest of [null, [], {}, { scripts: [] }, { scripts: 123 }]) {
    expect(() => assertMigrationPins(manifest, version)).toThrow(
      'scripts object',
    );
  }
  for (const key of names) {
    for (const invalid of [null, undefined, [], 10, 'npx wp-typia@1.2.30 migrate']) {
      const manifest = { scripts: { ...scripts, [key]: invalid } };
      expect(() => assertMigrationPins(manifest, version)).toThrow(
        `Expected ${key} to pin ${version}`,
      );
    }
  }
});

test('the published scenario edits all three sources without renaming CSS properties', () => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'wp-typia-schema-'));
  const src = path.join(cwd, 'src');
  try {
    fs.mkdirSync(src);
    fs.writeFileSync(path.join(src, 'types.ts'), [
      "content: string & tags.Default<''>;",
      'isVisible?: boolean & tags.Default<true>;',
      "className?: string & tags.MaxLength<100> & tags.Default<''>;",
      "schemaVersion?: number & tags.Type<'uint32'> & tags.Default<1>;",
    ].join('\n'));
    for (const file of ['edit.tsx', 'save.tsx']) {
      fs.writeFileSync(path.join(src, file), [
        'const isVisible = attributes.isVisible !== false;',
        "const props = { className: 'wp-block-smoke__content' };",
        "updateField('content', attributes.content);",
        "updateField('className', attributes.className);",
      ].join('\n'));
    }
    editPublishedBlock(cwd);
    const types = fs.readFileSync(path.join(src, 'types.ts'), 'utf8');
    expect(types).toContain('headline: string');
    expect(types).toContain('show?: boolean');
    expect(types).toContain('size?: number & tags.Default<3>');
    expect(types).toContain('subtitle?: string');
    expect(types).toContain("schemaVersion?: string & tags.Default<'1'>");
    expect(types).not.toContain('className');
    for (const file of ['edit.tsx', 'save.tsx']) {
      const code = fs.readFileSync(path.join(src, file), 'utf8');
      expect(code).toContain('attributes.show');
      expect(code).toContain("updateField('headline', attributes.headline)");
      expect(code).toContain("updateField('subtitle', attributes.subtitle)");
      expect(code).toContain("className: 'wp-block-smoke__content'");
    }
  } finally {
    fs.rmSync(cwd, { recursive: true, force: true });
  }
});

test('the smoke reads quoted diagnostics when a migration script defaults to JSON', () => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'wp-typia-smoke-format-'));
  try {
    fs.writeFileSync(path.join(cwd, 'package.json'), JSON.stringify({
      private: true,
      scripts: { 'migration:verify': 'node verify.mjs' },
    }));
    fs.writeFileSync(path.join(cwd, 'verify.mjs'), [
      'const flags = process.argv.slice(2);',
      'const message = \'schemaVersion = "dropped", expected "2"\';',
      "if (!flags.includes('--strict')) throw new Error('Expected strict mode');",
      "const text = flags.includes('--format') && flags[flags.indexOf('--format') + 1] === 'text';",
      'console.error(text ? message : JSON.stringify({ message }));',
      'process.exitCode = 1;',
    ].join('\n'));
    expectMigrationFailure(
      cwd,
      'migration:verify',
      ['--strict'],
      /schemaVersion = "dropped", expected "2"/u,
    );
  } finally {
    fs.rmSync(cwd, { recursive: true, force: true });
  }
});

test('the smoke checks both renames and rejects the old placeholder and a constant result', () => {
  const cases = [
    { name: 'default', input: {}, expected: { size: 3 } },
    { name: 'rename:content->headline', input: { content: 'Saved' }, expected: { headline: 'Saved' } },
    { name: 'rename:isVisible->show', input: { isVisible: false }, expected: { show: false } },
    { name: 'transform:schemaVersion->schemaVersion', input: { schemaVersion: 7 }, expected: { schemaVersion: '7' } },
  ];
  const fixture = { fromVersion: 'v1', toVersion: 'v2', cases };
  expect(() => assertPublishedFixtures(fixture)).not.toThrow();
  for (const change of [
    { fromVersion: 'v0' },
    { toVersion: 'v3' },
    { approvedDrops: { className: 'Unreviewed removal' } },
  ]) {
    expect(() => assertPublishedFixtures({ ...fixture, ...change })).toThrow();
  }
  for (const missing of cases) {
    expect(() => assertPublishedFixtures({ ...fixture, cases: cases.filter((item) => item !== missing) })).toThrow();
  }
  for (const invalid of [
    { input: { schemaVersion: 'legacy:schemaVersion' } },
    { input: { schemaVersion: 1 }, expected: { schemaVersion: '1' } },
    { expected: { schemaVersion: 'dropped' } },
    { expected: undefined },
  ]) {
    expect(() => assertPublishedFixtures({
      ...fixture,
      cases: [...cases.slice(0, 3), { ...cases[3], ...invalid }],
    })).toThrow();
  }
});

test('the smoke resolves only the decisions in the published example', () => {
  const source = [
    "export const renameMap = { headline: 'content', show: 'isVisible' };",
    'export const transforms: TransformMap = {',
    '  // schemaVersion: (legacyValue, legacyInput) => {',
    '  //   return String(legacyValue);',
    '  // },',
    '};',
    'export const unresolved = [',
    "  'schemaVersion: type-change (number -> string); transform suggested',",
    '] as const;',
    '  // TODO MIGRATION: schemaVersion',
  ].join('\n');
  const reviewed = reviewPublishedRule(source);
  expect(reviewed).toContain('export const unresolved = [] as const;');
  expect(reviewed).toContain("schemaVersion: (legacyValue) => String(legacyValue ?? '')");
  expect(reviewed).not.toContain('TODO MIGRATION');
  for (const field of ['content', 'className']) {
    const extra = `'subtitle: rename candidate from ${field}',`;
    expect(() => reviewPublishedRule(source.replace('] as const;', extra + '] as const;'))).toThrow();
    expect(() => reviewPublishedRule(source + "\n// subtitle: '" + field + "'")).toThrow();
  }
  expect(() => reviewPublishedRule(source.replace('legacyInput', 'newArg'))).toThrow();
});

test('Node can load the typed smoke without installing workspace dependencies', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wp-typia-node-smoke-'));
  try {
    fs.mkdirSync(path.join(dir, 'scripts/lib'), { recursive: true });
    for (const file of [
      'scripts/smoke-published-migration.mjs',
      'scripts/lib/migration-smoke.mts',
      'scripts/lib/wordpress-lint-smoke.mts',
      'scripts/publish-package-utils.mjs',
    ]) {
      fs.copyFileSync(path.resolve(import.meta.dir, '../..', file), path.join(dir, file));
    }
    const result = Bun.spawnSync(
      ['node', 'scripts/smoke-published-migration.mjs', 'latest'],
      { cwd: dir },
    );
    expect(result.exitCode).toBe(1);
    expect(result.stderr.toString()).toContain(
      'Usage: node scripts/smoke-published-migration.mjs <x.y.z>',
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
