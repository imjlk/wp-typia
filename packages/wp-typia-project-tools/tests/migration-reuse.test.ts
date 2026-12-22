import { afterAll, expect, spyOn, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import {
  addLegacyVersion,
  cleanupMigrationTempRoot,
  createManifestAttribute,
  createMigrationTempRoot,
  createMultiBlockMigrationProject,
  createVersionedMigrationProject,
  entryPath,
  runCli,
  snapshotMigrationFixture as snapshot,
  writeJson,
} from './helpers/migration-test-harness.js';
import { previewMigrationReuse } from '../src/runtime/migration/migration-reuse.js';
import { parseMigrationArgs } from '../src/runtime/migrations.js';

const temp = createMigrationTempRoot('wp-typia-reuse-');
afterAll(() => cleanupMigrationTempRoot(temp));

function preview(cwd: string, ...flags: string[]) {
  const args = parseMigrationArgs(['preview-reuse', ...flags]);
  return previewMigrationReuse(cwd, args.flags, () => {});
}

test('fixture snapshots track project files and links without reading linked packages', () => {
  const cwd = path.join(temp, 'snapshot');
  const modules = path.join(cwd, 'node_modules');
  const link = path.join(modules, 'compiler');
  const owned = path.join(modules, 'local.bin');
  const first = path.join(temp, 'first-package');
  const second = path.join(temp, 'second-package');
  fs.mkdirSync(modules, { recursive: true });
  fs.mkdirSync(first);
  fs.mkdirSync(second);
  fs.writeFileSync(owned, Buffer.from([0xff]));
  fs.writeFileSync(path.join(first, 'index.js'), 'before');
  fs.symlinkSync(first, link, 'junction');
  const before = snapshot(cwd);

  fs.writeFileSync(path.join(first, 'index.js'), 'after');
  expect(snapshot(cwd)).toEqual(before);
  fs.writeFileSync(owned, Buffer.from([0xfe]));
  expect(snapshot(cwd)).not.toEqual(before);
  fs.writeFileSync(owned, Buffer.from([0xff]));
  const empty = path.join(cwd, 'generated');
  fs.mkdirSync(empty);
  expect(snapshot(cwd)).not.toEqual(before);
  fs.rmdirSync(empty);
  fs.writeFileSync(path.join(second, 'index.js'), 'after');
  fs.unlinkSync(link);
  fs.symlinkSync(second, link, 'junction');
  expect(snapshot(cwd)).not.toEqual(before);
});

const oldRule = `import { writeFileSync } from 'node:fs';
writeFileSync('must-not-run.txt', 'executed');
export const fromVersion = 'v1' as const;
export const toVersion = "v2" as const;
export const renameMap: RenameMap = {
  // ignored: 'summary',
  'content': "summary",
};
export const transforms: TransformMap = {
  isVisible: (old) => {
    // The braces here }; do not end the map.
    return Boolean(old);
  },
};
export const unresolved = [] as const;
`;

function project(id: string) {
  const cwd = path.join(temp, id);
  createVersionedMigrationProject(cwd);
  addLegacyVersion(cwd, 'v2');
  const root = path.join(cwd, 'src', 'migrations');
  for (const file of ['block.json', 'typia.manifest.json']) {
    fs.copyFileSync(path.join(cwd, file), path.join(root, 'versions/v2', file));
  }
  writeJson(path.join(root, 'versions/v1/typia.manifest.json'), {
    attributes: {
      summary: createManifestAttribute('string'),
      isVisible: createManifestAttribute('number'),
    },
    manifestVersion: 2,
  });
  const previous = path.join(root, 'rules/v1-to-v2.ts');
  const target = path.join(root, 'rules/v1-to-v3.ts');
  fs.mkdirSync(path.dirname(previous), { recursive: true });
  fs.writeFileSync(previous, oldRule);
  return { cwd, previous, target };
}

test('previews a direct rule before scaffolding and after review without executing either source', () => {
  const { cwd, previous, target } = project('cli');
  const before = snapshot(cwd);
  const output = runCli(
    'node',
    [entryPath, 'migrate', 'preview-reuse', '--all', '--format', 'text'],
    { cwd },
  );
  expect(output).toContain('v1 -> v3');
  expect(output).toContain('src/migrations/rules/v1-to-v2.ts');
  expect(output).toContain('src/migrations/rules/v1-to-v3.ts');
  expect(output).toContain('CANDIDATE transforms["isVisible"]');
  expect(output).toContain('return Boolean(old);');
  expect(output).not.toContain('ignored');
  expect(output).not.toContain('must-not-run');
  expect(snapshot(cwd)).toEqual(before);

  const result = JSON.parse(
    runCli(
      'node',
      [
        entryPath,
        'migrate',
        'preview-reuse',
        '--from-migration-version',
        'v1',
        '--format',
        'json',
      ],
      { cwd },
    ),
  );
  expect(result.ok).toBe(true);
  expect(result.data.mode).toBe('preview');
  expect(result.data.report.targetVersion).toBe('v3');
  expect(result.data.report.previews).toHaveLength(1);
  expect(result.data.report.previews[0].decisions[0]).toMatchObject({
    source: 'summary',
    target: 'content',
    entry: `'content': "summary"`,
  });
  expect(snapshot(cwd)).toEqual(before);

  const reviewed = oldRule.replace('"v2"', '"v3"');
  fs.writeFileSync(target, reviewed);
  const existing = preview(cwd, '--all').previews[0];
  expect(existing.decisions.map((d) => d.status)).toEqual([
    'existing',
    'existing',
  ]);
  expect(existing.decisions.every((d) => !d.entry)).toBe(true);
  fs.writeFileSync(
    target,
    reviewed.replace('"summary"', '"body"').replace('Boolean(old)', 'false'),
  );
  const conflict = preview(cwd, '--all').previews[0];
  expect(conflict.decisions.map((d) => d.status)).toEqual(['review', 'review']);
  expect(conflict.decisions[0].reason).toContain('different source');
  expect(conflict.decisions[1].reason).toContain('different transform');
  expect(fs.readFileSync(previous, 'utf8')).toBe(oldRule);
  expect(fs.existsSync(path.join(cwd, 'must-not-run.txt'))).toBe(false);
});

test('distinguishes automatic renames from a conflicting direct rule', () => {
  const { cwd, previous, target } = project('automatic');
  const file = path.join(cwd, 'src/migrations/versions/v1/typia.manifest.json');
  writeJson(file, {
    attributes: {
      headline: createManifestAttribute('string', { defaultValue: 'Hello' }),
      isVisible: createManifestAttribute('number'),
    },
    manifestVersion: 2,
  });
  const source = oldRule.replace('"summary"', '"headline"');
  fs.writeFileSync(previous, source);
  expect(preview(cwd, '--all').previews[0].decisions[0].status).toBe(
    'automatic',
  );
  fs.writeFileSync(
    target,
    source.replace('"v2"', '"v3"').replace("'content'", "'other'"),
  );
  const result = preview(cwd, '--all').previews[0];
  expect(result.decisions[0].reason).toContain('another target');
  expect(result.decisions[0].entry).toBeUndefined();
});

test('preserves nested paths and skips a transform when the containing field is remapped', () => {
  const { cwd, previous, target } = project('nested');
  for (const version of ['v1', 'v2', 'current']) {
    const dir = version === 'current' ? cwd : path.join(cwd, 'src/migrations/versions', version);
    const settings = createManifestAttribute('object');
    settings.ts.properties = { value: createManifestAttribute(version === 'v1' ? 'number' : 'string') };
    writeJson(path.join(dir, 'typia.manifest.json'), {
      attributes: { settings },
      manifestVersion: 2,
    });
    const json = path.join(dir, 'block.json');
    writeJson(json, { ...JSON.parse(fs.readFileSync(json, 'utf8')), attributes: { settings: { type: 'object' } } });
  }
  const source = oldRule.replace(`'content': "summary",`, '')
    .replace('isVisible:', "'settings.value':").replace('Boolean(old)', 'String(old)');
  fs.writeFileSync(previous, source);
  expect(preview(cwd, '--all').previews[0].decisions[0]).toMatchObject({
    source: 'settings.value', target: 'settings.value', status: 'candidate',
  });
  fs.writeFileSync(target, oldRule.replace('"v2"', '"v3"').replace("'content'", "'settings'"));
  expect(preview(cwd, '--all').previews[0].decisions[0].reason).toContain('containing');
});

test('limits reuse to unchanged target definitions including validation and WordPress storage', () => {
  const { cwd, target } = project('drift');
  const manifest = path.join(cwd, 'typia.manifest.json');
  const json = path.join(cwd, 'block.json');
  const contract = JSON.parse(fs.readFileSync(manifest, 'utf8'));
  const metadata = JSON.parse(fs.readFileSync(json, 'utf8'));
  contract.attributes.content.typia.constraints.maxLength = 12;
  metadata.attributes.isVisible.default = true;
  writeJson(manifest, contract);
  writeJson(json, metadata);
  const before = snapshot(cwd);
  const result = preview(cwd, '--all').previews[0];
  expect(result.decisions.every((d) => d.status === 'review' && !d.entry)).toBe(
    true,
  );
  expect(result.decisions[0].reason).toContain('changed');
  expect(result.decisions[1].reason).toContain('changed');
  expect(snapshot(cwd)).toEqual(before);
  expect(fs.existsSync(target)).toBe(false);
  delete contract.attributes.content;
  writeJson(manifest, contract);
  expect(preview(cwd, '--all').previews[0].decisions[0].reason).toContain(
    'Target missing',
  );
});

test('keeps ambiguous, unresolved and project-dependent decisions for manual review', () => {
  const { cwd, previous, target } = project('manual');
  for (const source of [
    oldRule.replace('[] as const', '["not ready"] as const'),
    oldRule + '// TODO MIGRATION: inspect this field',
    oldRule.replace('"v2"', '"v9"'),
    oldRule.replace(`'content': "summary"`, '...external'),
    oldRule.replace(`'content': "summary"`, `content: 'a', content: 'b'`),
    oldRule + 'const unfinished = ',
  ]) {
    fs.writeFileSync(previous, source);
    const result = preview(cwd, '--all').previews[0];
    expect(result.decisions).toEqual([]);
    expect(result.notes).toHaveLength(1);
  }
  fs.writeFileSync(previous, oldRule.replace('Boolean(old)', 'fromMyPlugin(old)') +
    'export function migrateInnerBlocks(children) { return children; }');
  const manual = preview(cwd, '--all').previews[0];
  expect(manual.decisions[1].status).toBe('review');
  expect(manual.decisions[1].entry).toBeUndefined();
  expect(manual.notes.join(' ')).toContain('migrateInnerBlocks');
  fs.writeFileSync(target, 'export const renameMap = custom;');
  expect(preview(cwd, '--all').previews[0].decisions).toEqual([]);
  fs.rmSync(previous);
  expect(preview(cwd, '--all').previews[0].notes.join(' ')).toContain('No earlier direct rule');
});

test('compares a future target only with the most recent destination and leaves history untouched', () => {
  const { cwd, target } = project('future');
  const versions = path.join(cwd, 'src/migrations/versions');
  fs.cpSync(path.join(versions, 'v2'), path.join(versions, 'v3'), {
    recursive: true,
  });
  fs.writeFileSync(target, oldRule.replace('"v2"', '"v3"'));
  const before = snapshot(cwd);
  const report = preview(cwd, '--all', '--to-migration-version', 'v10');
  expect(report.targetVersion).toBe('v10');
  expect(report.previews.map((p) => p.fromVersion)).toEqual(['v1', 'v2']);
  expect(report.previews[0].previousRule).toBe(
    'src/migrations/rules/v1-to-v3.ts',
  );
  expect(report.previews[0].targetRule).toBe(
    'src/migrations/rules/v1-to-v10.ts',
  );
  expect(report.previews[0].decisions[1].status).toBe('candidate');
  expect(report.previews[1].decisions).toEqual([]);
  expect(snapshot(cwd)).toEqual(before);
});

test('isolates blocks introduced at different versions and never runs sync to fill missing files', () => {
  const cwd = path.join(temp, 'multi');
  createMultiBlockMigrationProject(cwd, { includeLegacyChild: false });
  addLegacyVersion(cwd, 'v2');
  const root = path.join(cwd, 'src/migrations');
  const dir = path.join(root, 'rules/multi-parent');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'v1-to-v2.ts'), oldRule);
  const result = preview(cwd, '--all');
  expect(result.previews).toHaveLength(1);
  expect(result.previews[0].block).toBe('create-block/multi-parent');
  expect(result.previews[0].previousRule).toBe(
    'src/migrations/rules/multi-parent/v1-to-v2.ts',
  );
  expect(result.previews[0].decisions[0].status).toBe('review');
  const file = path.join(cwd, 'src/blocks/multi-parent/typia.manifest.json');
  fs.rmSync(file);
  const pkg = path.join(cwd, 'package.json');
  const manifest = JSON.parse(fs.readFileSync(pkg, 'utf8'));
  manifest.scripts['sync-types'] = 'touch sync-ran';
  writeJson(pkg, manifest);
  const before = snapshot(cwd);
  expect(() => preview(cwd, '--all')).toThrow(/read-only/);
  expect(snapshot(cwd)).toEqual(before);
});

test('rejects mutating and ambiguous flags and does not invent a previous release', () => {
  const { cwd } = project('flags');
  expect(preview(cwd, '--from-migration-version', 'v2').previews).toEqual([]);
  for (const flags of [
    [], ['--all','--force'], ['--all','--from-migration-version','v1'],
    ['--all','--to-migration-version','v2'], ['--all','--to-migration-version','../v5'],
    ['--from-migration-version','v8'],
  ]) {
    expect(() => preview(cwd, ...flags)).toThrow();
  }
});

const emptyDirect = `export const fromVersion = 'v1' as const;
export const toVersion = 'v3' as const;
export const transforms: TransformMap = {};
export const renameMap: RenameMap = {
  // braces }; in comments do not close the object
  subtitle: 'oldTitle'
};
export const unresolved = ['subtitle: manual'] as const;
// TODO MIGRATION: inspect subtitle
`;

test('apply copies reviewed entries once and preserves edited rules and fixtures', () => {
  const { cwd, previous, target } = project('apply');
  const fixture = path.join(cwd, 'src/migrations/fixtures/v1-to-v3.json');
  writeJson(fixture, { cases: [{ expected: { content: 'do not replace' } }] });
  const original = fs.readFileSync(fixture, 'utf8');
  fs.writeFileSync(target, emptyDirect.replace(/\n/gu, '\r\n'));
  const result = JSON.parse(
    runCli(
      'node',
      [
        entryPath,
        'migrate',
        'preview-reuse',
        '--from-migration-version',
        'v1',
        '--apply',
        '--format',
        'json',
      ],
      { cwd },
    ),
  );
  expect(result.data.mode).toBe('apply');
  const [rule] = result.data.report.previews;
  expect(rule.decisions.map(({ status }: { status: string }) => status)).toEqual(
    ['applied', 'applied'],
  );
  const updated = fs.readFileSync(target, 'utf8');
  expect(updated).toContain(`'content': "summary",`);
  expect(updated).toContain('return Boolean(old);');
  expect(updated).toContain("subtitle: 'oldTitle'");
  expect(updated).toContain('// braces }; in comments');
  expect(updated).toContain("['subtitle: manual']");
  expect(updated).toContain('// TODO MIGRATION: inspect subtitle');
  expect(updated).not.toMatch(/[^\r]\n/u);
  expect(fs.readFileSync(previous, 'utf8')).toBe(oldRule);
  expect(fs.readFileSync(fixture, 'utf8')).toBe(original);
  expect(fs.existsSync(path.join(cwd, 'must-not-run.txt'))).toBe(false);
  const before = snapshot(cwd);
  const repeated = preview(cwd, '--all', '--apply').previews[0];
  expect(repeated.decisions.map((d) => d.status)).toEqual([
    'existing',
    'existing',
  ]);
  expect(snapshot(cwd)).toEqual(before);
});

test('apply clears only corresponding generated blockers in an untouched scaffold', () => {
  const { cwd, previous, target } = project('fresh');
  runCli(
    'node',
    [entryPath, 'migrate', 'scaffold', '--from-migration-version', 'v1'],
    { cwd },
  );
  const fresh = fs.readFileSync(target, 'utf8');
  expect(fresh).toContain('isVisible: type-change');
  const { decisions } = preview(cwd, '--all', '--apply').previews[0];
  expect(decisions.find((d) => d.kind === 'transforms')?.status).toBe('applied');
  const updated = fs.readFileSync(target, 'utf8');
  expect(updated).not.toContain('isVisible: type-change');
  expect(updated).not.toContain("review transforms['isVisible']");
  expect(updated).toContain('return Boolean(old);');
  expect(updated).toContain('export function migrate(');
  expect(fs.readFileSync(previous, 'utf8')).toBe(oldRule);
  expect(fs.existsSync(path.join(cwd, 'must-not-run.txt'))).toBe(false);
});

test('apply refuses future labels and skips absent, invalid and linked targets', () => {
  const { cwd, target, previous } = project('apply-bounds');
  const before = snapshot(cwd);
  expect(() => preview(cwd, '--all', '--to-migration-version', 'v4', '--apply')).toThrow(/current version/);
  expect(() => preview(cwd, '--all', '--apply', '--force')).toThrow();
  expect(() => parseMigrationArgs(['verify', '--all', '--apply'])).toThrow(/only supported/);
  expect(preview(cwd, '--all', '--apply').previews[0].notes.join(' ')).toContain('scaffold');
  expect(snapshot(cwd)).toEqual(before);
  for (const invalid of [
    'export const transforms = custom;',
    emptyDirect.replace('subtitle:', '...unknown, subtitle:'),
    emptyDirect.replace("'v3'", "'v4'"),
    emptyDirect + 'export const renameMap = {};',
  ]) {
    fs.writeFileSync(target, invalid);
    expect(preview(cwd, '--all', '--apply').previews[0].decisions).toEqual([]);
    expect(fs.readFileSync(target, 'utf8')).toBe(invalid);
  }
  if (process.platform !== 'win32') {
    fs.unlinkSync(target);
    fs.symlinkSync(previous, target);
    expect(preview(cwd, '--all', '--apply').previews[0].notes.join(' ')).toContain('unlinked');
    expect(fs.lstatSync(target).isSymbolicLink()).toBe(true);
    expect(fs.readFileSync(previous, 'utf8')).toBe(oldRule);
  }
});

test('never copies half a conflicting rename and transform or a shadowed conversion', () => {
  const { cwd, previous, target } = project('paired');
  const pair = oldRule.replace('isVisible:', 'content:');
  for (const [source, direct] of [
    [pair.replace('Boolean(old)', 'normalize(old)'), emptyDirect],
    [pair.replace('Boolean(old)', 'old.toString()'), emptyDirect],
    [pair.replace('Boolean(old)', 'old.constructor("return 1")()'), emptyDirect],
    [pair.replace('Boolean(old)', 'old = true'), emptyDirect],
    [pair + 'const Boolean = custom;', emptyDirect],
    [pair, 'import { Boolean } from "local";\n' + emptyDirect],
    [pair, emptyDirect.replace("subtitle: 'oldTitle'", "subtitle: 'summary'")],
    [pair, emptyDirect.replace('TransformMap = {}', 'TransformMap = { content: custom }')],
  ]) {
    fs.writeFileSync(previous, source);
    fs.writeFileSync(target, direct);
    const report = preview(cwd, '--all', '--apply').previews[0];
    expect(report.decisions.map((d) => d.status)).toEqual(['review', 'review']);
    expect(fs.readFileSync(target, 'utf8')).toBe(direct);
    expect(fs.readFileSync(previous, 'utf8')).toBe(source);
  }
});

test('requires a conversion for a type or constraint change on a renamed value', () => {
  const { cwd, target } = project('changed-rename');
  fs.writeFileSync(target, emptyDirect);
  const manifest = path.join(cwd, 'src/migrations/versions/v1/typia.manifest.json');
  for (const attribute of [
    createManifestAttribute('number'),
    createManifestAttribute('string'),
  ]) {
    if (attribute.ts.kind === 'string') attribute.wp.enum = ['Choice'];
    writeJson(manifest, {
      attributes: { summary: attribute },
      manifestVersion: 2,
    });
    const [rename] = preview(cwd, '--all', '--apply').previews[0].decisions;
    expect(rename.status).toBe('review');
    expect(rename.reason).toContain('value contract');
    expect(fs.readFileSync(target, 'utf8')).toBe(emptyDirect);
  }
});

function valueMapProject(id: string) {
  const { cwd, previous, target } = project('map-' + id);
  const root = path.join(cwd, 'src/migrations');
  const legacy = createManifestAttribute('string', { defaultValue: 'medium' });
  legacy.wp.enum = ['small', 'medium', 'large'];
  const current = createManifestAttribute('number', { defaultValue: 20 });
  current.typia.constraints.minimum = 12;
  current.typia.constraints.maximum = 48;
  for (const version of ['v1', 'v2', 'v3', '']) {
    const folder = version ? path.join(root, 'versions', version) : cwd;
    const item = version === 'v1' ? legacy : current;
    const manifest = path.join(folder, 'typia.manifest.json');
    writeJson(manifest, {
      ...JSON.parse(fs.readFileSync(manifest, 'utf8')),
      attributes: { iconSize: item },
    });
    const file = path.join(folder, 'block.json');
    writeJson(file, {
      ...JSON.parse(fs.readFileSync(file, 'utf8')),
      attributes: { iconSize: { type: item.ts.kind } },
    });
  }
  const old = `import { writeFileSync } from 'node:fs';
writeFileSync('must-not-run.txt', 'executed');
export const fromVersion = 'v1' as const;
export const toVersion = 'v2' as const;
export const renameMap = {};
export const transforms = {};
export const conversions = {
  iconSize: {
    kind: 'valueMap',
    map: { small: 14, medium: 20, large: 28 } satisfies Record<'small' | 'medium' | 'large', number>,
  },
};
export const unresolved = [] as const;
`;
  const direct = old.replace("'v2'", "'v3'")
    .replace('small: 14, medium: 20, large: 28', 'small: 14, medium: /* chosen below */ null, large: null')
    .replace('number>', 'number | null>')
    .replace(/\n/gu, '\r\n');
  fs.writeFileSync(previous, old);
  return { cwd, previous, target, old, direct, root };
}

test('previews each saved member and fills only null slots of a matching direct map', () => {
  const { cwd, previous, target, old, direct, root } = valueMapProject('copy');
  const before = snapshot(cwd);
  const initial = preview(cwd, '--all').previews[0];
  expect(initial.decisions[0]).toMatchObject({
    kind: 'conversions',
    source: 'iconSize',
    target: 'iconSize',
    status: 'candidate',
    values: { small: 14, medium: 20, large: 28 },
  });
  expect(snapshot(cwd)).toEqual(before);

  fs.writeFileSync(target, direct);
  const fixture = path.join(root, 'fixtures/v1-to-v3.json');
  writeJson(fixture, {
    fromVersion: 'v1',
    toVersion: 'v3',
    cases: [{ name: 'saved', input: { iconSize: 'small' } }],
    approvedDrops: { old: 'current edge' },
  });
  const fixtureBefore = fs.readFileSync(fixture, 'utf8');
  const result = JSON.parse(
    runCli(
      'node',
      [
        entryPath,
        'migrate',
        'preview-reuse',
        '--from-migration-version',
        'v1',
        '--apply',
        '--format',
        'json',
      ],
      { cwd },
    ),
  );
  expect(result.data.report.previews[0].decisions[0]).toMatchObject({
    kind: 'conversions',
    status: 'applied',
    values: { medium: 20, large: 28 },
  });
  expect(fs.readFileSync(target, 'utf8')).toBe(
    direct.replace('*/ null', '*/ 20').replace('large: null', 'large: 28'),
  );
  expect(fs.readFileSync(fixture, 'utf8')).toBe(fixtureBefore);
  expect(fs.readFileSync(previous, 'utf8')).toBe(old);
  const once = snapshot(cwd);
  expect(preview(cwd, '--all', '--apply').previews[0].decisions[0].status).toBe(
    'existing',
  );
  expect(snapshot(cwd)).toEqual(once);
  expect(fs.existsSync(path.join(cwd, 'must-not-run.txt'))).toBe(false);
});

test(
  'applies complete maps to a real scaffold and leaves the fixture for review',
  () => {
    const { cwd, target } = valueMapProject('scaffold');
    const invoke = (...flags: string[]) =>
      runCli(
        'node',
        [
          entryPath,
          'migrate',
          ...flags,
          '--from-migration-version',
          'v1',
          '--format',
          'text',
        ],
        { cwd },
      );
    invoke('scaffold');
    expect(fs.readFileSync(target, 'utf8')).toContain('large: null');
    expect(invoke('preview-reuse', '--apply')).toContain(
      'APPLIED conversions["iconSize"]',
    );
    expect(fs.readFileSync(target, 'utf8')).toContain('large: 28');
    const diff = invoke('upgrade-rules');
    expect(diff).toContain('"iconSize": 28');
    expect(diff).toContain('"iconSize": "large"');
  },
  { timeout: 120_000 },
);

test('refuses conflicting destinations, invalid earlier maps, overrides and changed storage', () => {
  const { cwd, target, previous, old, direct } = valueMapProject('conflicts');
  for (const [earlier, next] of [
    [old, direct.replace('small: 14', 'small: 15')],
    [old, direct.replace("kind: 'valueMap'", "kind: 'clamp'")],
    [old, direct.replace('transforms = {}', 'transforms = { iconSize: (value) => 24 }')],
    [old.replace('large: 28', 'large: null'), direct],
    [old.replace('large: 28', 'large: 52'), direct],
    [old.replace('large: 28', 'large: 28, giant: 42'), direct],
    [old.replace('large: 28', 'large: other()'), direct],
    [old, direct.replace('large: null', 'large: null, medium: null')],
    [old, direct.replace('large: null', 'large: /* missing */ undefined')],
    [old, direct.replace('large: null', 'large: 27')],
  ]) {
    fs.writeFileSync(previous, earlier);
    fs.writeFileSync(target, next);
    const result = preview(cwd, '--all', '--apply').previews[0];
    expect(result.decisions.some((item) =>
      item.status === 'candidate' || item.status === 'applied',
    )).toBe(false);
    expect(fs.readFileSync(target, 'utf8')).toBe(next);
  }
  fs.writeFileSync(previous, old);
  fs.writeFileSync(target, direct);
  const file = path.join(cwd, 'block.json');
  const metadata = JSON.parse(fs.readFileSync(file, 'utf8'));
  metadata.attributes.iconSize.source = 'attribute';
  writeJson(file, metadata);
  expect(preview(cwd, '--all', '--apply').previews[0].decisions[0].reason).toContain('changed');
  expect(fs.readFileSync(target, 'utf8')).toBe(direct);
});

test('leaves out-of-range values, unsafe integers and unchecked formats for review', () => {
  const { cwd, root, target, previous, old, direct } = valueMapProject('unverified-values');
  for (const [label, literal] of [
    ['int32', '2147483648'],
    ['uint64', '9007199254740993'],
    ['number', '9007199254740993'],
    ['email', "'not an address'"],
  ] as const) {
    const email = label === 'email';
    const field = createManifestAttribute(email ? 'string' : 'number');
    if (email) field.typia.constraints.format = 'email';
    else if (label !== 'number') field.typia.constraints.typeTag = label;
    for (const folder of [cwd, path.join(root, 'versions/v2')]) {
      const file = path.join(folder, 'typia.manifest.json');
      const manifest = JSON.parse(fs.readFileSync(file, 'utf8'));
      manifest.attributes.iconSize = field;
      writeJson(file, manifest);
      const metadata = path.join(folder, 'block.json');
      const block = JSON.parse(fs.readFileSync(metadata, 'utf8'));
      block.attributes.iconSize.type = field.ts.kind;
      writeJson(metadata, block);
    }
    const typed = (text: string) => email
      ? text.replace('small: 14', "small: 'a@example.org'")
        .replace('medium: 20', "medium: 'b@example.org'")
        .replace('number', 'string')
      : text;
    fs.writeFileSync(previous, typed(old.replace('large: 28', 'large: ' + literal)));
    fs.writeFileSync(target, typed(direct));
    const before = snapshot(cwd);
    const result = preview(cwd, '--all', '--apply').previews[0];
    expect(result.decisions[0].status).toBe('review');
    expect(snapshot(cwd)).toEqual(before);
  }
});

test('keeps earlier loss approvals on the original version', () => {
  const { cwd, previous, target, root, old, direct } = valueMapProject('lossy');
  const file = path.join(root, 'versions/v1/typia.manifest.json');
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  data.attributes.iconSize.wp.enum = null;
  writeJson(file, data);
  const numeric = (text: string) =>
    text.replace(
      /iconSize: \{[\s\S]*?\},\r?\n\};/u,
      "iconSize: { kind: 'numberFromString' },\n};",
    );
  fs.writeFileSync(previous, numeric(old));
  fs.writeFileSync(target, numeric(direct));
  writeJson(path.join(root, 'fixtures/v1-to-v2.json'), {
    approvedLossy: { iconSize: 'Old decision' },
  });
  const before = snapshot(cwd);
  const decision = preview(cwd, '--all', '--apply').previews[0].decisions[0];
  expect(decision.status).toBe('review');
  expect(decision.reason).toContain('loss');
  expect(snapshot(cwd)).toEqual(before);
});

test('never reuses a table against a saved expectation on either edge', () => {
  const { cwd, target, direct, root } = valueMapProject('saved-conflict');
  fs.writeFileSync(target, direct);
  for (const version of ['v2', 'v3']) {
    const fixture = path.join(root, 'fixtures', 'v1-to-' + version + '.json');
    writeJson(fixture, {
      fromVersion: 'v1',
      toVersion: version,
      cases: [
        {
          name: 'published size',
          input: { iconSize: 'large' },
          expected: { iconSize: 32 },
        },
      ],
    });
    const before = snapshot(cwd);
    const result = preview(cwd, '--all', '--apply').previews[0].decisions[0];
    expect(result.status).toBe('review');
    expect(result.reason).toContain('published size');
    expect(result.values).toBeUndefined();
    expect(snapshot(cwd)).toEqual(before);
    fs.unlinkSync(fixture);
  }
});

test('checks the saved result before a rename connects an already filled table', () => {
  const { cwd, root, target, previous, old } = valueMapProject('paired-rename');
  for (const file of ['typia.manifest.json', 'block.json']) {
    const legacy = path.join(root, 'versions/v1', file);
    const data = JSON.parse(fs.readFileSync(legacy, 'utf8'));
    data.attributes = { size: data.attributes.iconSize };
    writeJson(legacy, data);
  }
  fs.writeFileSync(previous, old.replace('renameMap = {}', "renameMap = { iconSize: 'size' }"));
  // The author has already filled the v3 table, but its input is not wired yet.
  fs.writeFileSync(target, old.replace("'v2'", "'v3'"));
  for (const toVersion of ['v2', 'v3']) {
    const fixture = path.join(root, 'fixtures/v1-to-' + toVersion + '.json');
    const save = (iconSize: number) => writeJson(fixture, {
      fromVersion: 'v1',
      toVersion,
      cases: [{ name: 'saved size', input: { size: 'large' }, expected: { iconSize } }],
    });
    save(32);
    const before = snapshot(cwd);
    for (const flags of [[], ['--apply']]) {
      const result = preview(cwd, '--all', ...flags).previews[0];
      expect(result.decisions.map((item) => item.status)).toEqual(['review', 'review']);
      expect(result.decisions[1].reason).toContain('saved size');
      expect(snapshot(cwd)).toEqual(before);
    }
    save(28);
  }
  const applied = preview(cwd, '--all', '--apply').previews[0].decisions;
  expect(applied.map((item) => item.status)).toEqual(['applied', 'existing']);
  expect(fs.readFileSync(target, 'utf8')).toContain("iconSize: 'size'");
});

test('does not reuse a map when either fixture belongs to a different edge', () => {
  const { cwd, target, direct, root } = valueMapProject('wrong-edge');
  fs.writeFileSync(target, direct);
  for (const version of ['v2', 'v3']) {
    const fixture = path.join(root, 'fixtures', 'v1-to-' + version + '.json');
    writeJson(fixture, {
      fromVersion: version === 'v2' ? 'v0' : 'v1',
      toVersion: 'v2',
      cases: [
        {
          name: 'saved',
          input: { iconSize: 'large' },
          expected: { iconSize: 28 },
        },
      ],
    });
    const before = snapshot(cwd);
    for (const flags of [[], ['--apply']]) {
      const result = preview(cwd, '--all', ...flags).previews[0];
      expect(result.notes.join(' ')).toContain('Check fixture versions');
      expect(result.decisions).toEqual([]);
      expect(snapshot(cwd)).toEqual(before);
    }
    fs.unlinkSync(fixture);
  }
});

test('preserves a reviewed negative zero and distinguishes a filled positive zero', () => {
  const { cwd, root, previous, old, target, direct } = valueMapProject(
    'signed-zero',
  );
  for (const folder of [cwd, path.join(root, 'versions/v2')]) {
    const file = path.join(folder, 'typia.manifest.json');
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    data.attributes.iconSize.typia.constraints.minimum = 0;
    writeJson(file, data);
  }
  fs.writeFileSync(previous, old.replace('large: 28', 'large: -0'));
  fs.writeFileSync(target, direct);
  const lines: string[] = [];
  const { flags } = parseMigrationArgs(['preview-reuse', '--all']);
  const planned = previewMigrationReuse(cwd, flags, (line) => lines.push(line));
  expect(lines.join(' ')).toContain('"large":-0');
  expect(planned.previews[0].notes.join(' ')).toContain('Keep -0');
  const applied = preview(cwd, '--all', '--apply').previews[0];
  expect(applied.decisions[0].values?.large).toBe(-0);
  expect(fs.readFileSync(target, 'utf8')).toContain('large: -0');
  expect(preview(cwd, '--all').previews[0].decisions[0].status).toBe('existing');

  fs.writeFileSync(target, direct.replace('large: null', 'large: 0'));
  const before = snapshot(cwd);
  expect(preview(cwd, '--all', '--apply').previews[0].decisions[0].status).toBe(
    'review',
  );
  expect(snapshot(cwd)).toEqual(before);
});

test('an existing apply lock protects both the current file and the other writer', () => {
  const { cwd, target, direct } = valueMapProject('already-locked');
  fs.writeFileSync(target, direct);
  fs.writeFileSync(target + '.wp-typia-reuse.lock', 'another writer');
  const before = snapshot(cwd);
  expect(() => preview(cwd, '--all', '--apply')).toThrow(/already in use/u);
  expect(snapshot(cwd)).toEqual(before);
});

test('does not move a rule on a filesystem that cannot reserve it', () => {
  const { cwd, target, direct } = valueMapProject('no-hard-links');
  fs.writeFileSync(target, direct);
  const before = snapshot(cwd);
  const link = spyOn(fs, 'linkSync').mockImplementation(() => {
    throw Object.assign(new Error('unsupported'), { code: 'ENOTSUP' });
  });
  try {
    expect(() => preview(cwd, '--all', '--apply')).toThrow('hard link support');
  } finally {
    link.mockRestore();
  }
  expect(snapshot(cwd)).toEqual(before);
});

test.each(['before', 'after'])(
  'keeps a competing save %s reserving a rule during apply',
  (when) => {
    const { cwd, target, direct } = valueMapProject('concurrent-' + when);
    fs.writeFileSync(target, direct);
    const edited = direct.replace('large: null', 'large: 32');
    const rename = fs.renameSync.bind(fs);
    const writer = spyOn(fs, 'renameSync').mockImplementation((from, to) => {
      const replacing = from === target || to === target;
      if (replacing && when === 'before') fs.writeFileSync(target, edited);
      rename(from, to);
      if (replacing && when === 'after') fs.writeFileSync(target, edited);
    });
    try {
      expect(() => preview(cwd, '--all', '--apply')).toThrow(/Rule changed/u);
    } finally {
      writer.mockRestore();
    }
    expect(fs.readFileSync(target, 'utf8')).toBe(edited);
    expect(fs.existsSync(target + '.wp-typia-reuse.lock')).toBe(false);
    const dir = path.dirname(target);
    const saved = fs.readdirSync(dir).filter((file) =>
      file.endsWith('.original'),
    );
    expect(saved).toHaveLength(when === 'after' ? 1 : 0);
    if (when === 'after')
      expect(fs.readFileSync(path.join(dir, saved[0]), 'utf8')).toBe(direct);
  },
);

test('copies string literals as data, including empty strings and quotes', () => {
  const { cwd, target, previous, old, direct, root } = valueMapProject('strings');
  const converted = (source: string) => source.replace('number | null', 'string | null')
    .replace('number>', 'string>');
  for (const folder of [cwd, path.join(root, 'versions/v2')]) {
    const file = path.join(folder, 'typia.manifest.json');
    const manifest = JSON.parse(fs.readFileSync(file, 'utf8'));
    const field = createManifestAttribute('string');
    field.wp.enum = ['', "a'b", 'large'];
    manifest.attributes.iconSize = field;
    writeJson(file, manifest);
  }
  fs.writeFileSync(previous, converted(old).replace(
    'small: 14, medium: 20, large: 28', `small: '', medium: "a'b", large: 'large'`,
  ));
  fs.writeFileSync(target, converted(direct).replace('small: 14', 'small: null'));
  const result = preview(cwd, '--all', '--apply').previews[0].decisions[0];
  expect(result.status).toBe('applied');
  const updated = fs.readFileSync(target, 'utf8');
  expect(updated).toContain("small: ''");
  expect(updated).toContain("/* chosen below */ 'a\\'b'");
  expect(preview(cwd, '--all').previews[0].decisions[0].status).toBe('existing');
});

test('keeps distinct reviewed answers for the same member on both direct edges into v4', () => {
  const { cwd, root, old, direct } = valueMapProject('separate-edges');
  addLegacyVersion(cwd, 'v4', 'v3');
  const config = path.join(root, 'config.ts');
  fs.writeFileSync(
    config,
    fs.readFileSync(config, 'utf8').replace('currentMigrationVersion: "v3"', 'currentMigrationVersion: "v4"'),
  );
  fs.cpSync(path.join(root, 'versions/v1'), path.join(root, 'versions/v2'), {
    recursive: true,
  });

  // An even older v1 to v2 rule mapped large to 28. Neither edge should use it.
  const choices = [['v1', 24], ['v2', 32]] as const;
  for (const [from, size] of choices) {
    fs.writeFileSync(
      path.join(root, 'rules', from + '-to-v3.ts'),
      old.replace("'v2'", "'v3'").replace("'v1'", "'" + from + "'")
        .replace('large: 28', 'large: ' + size),
    );
    fs.writeFileSync(
      path.join(root, 'rules', from + '-to-v4.ts'),
      direct.replace("'v3'", "'v4'").replace("'v1'", "'" + from + "'"),
    );
    writeJson(path.join(root, 'fixtures', from + '-to-v3.json'), {
      fromVersion: from,
      toVersion: 'v3',
      cases: [{ name: 'saved', input: { iconSize: 'large' }, expected: { iconSize: size } }],
    });
  }
  const before = snapshot(cwd);
  const { previews } = preview(cwd, '--all');
  expect(snapshot(cwd)).toEqual(before);
  expect(previews).toHaveLength(2);
  for (const [from, large] of choices) {
    const rule = previews.find((item) => item.fromVersion === from);
    expect(rule?.decisions[0]).toMatchObject({
      status: 'candidate',
      values: { medium: 20, large },
    });
  }
  const held = path.join(root, 'rules/v2-to-v4.ts.wp-typia-reuse.lock');
  fs.writeFileSync(held, 'in use');
  const locked = snapshot(cwd);
  expect(() => preview(cwd, '--all', '--apply')).toThrow('already in use');
  expect(snapshot(cwd)).toEqual(locked);
  fs.unlinkSync(held);
  preview(cwd, '--all', '--apply');
  const after = snapshot(cwd);
  for (const [from, size] of choices) {
    const file = path.join(root, 'rules', from + '-to-v4.ts');
    expect(fs.readFileSync(file, 'utf8')).toContain('large: ' + size);
  }
  const previous = new Map(before.map((entry) => [entry[0], entry] as const));
  const changed = after.filter((entry) => !isDeepStrictEqual(entry, previous.get(entry[0])));
  expect(changed.map(([name]) => name)).toEqual(
    choices.map(([from]) => path.join('src', 'migrations', 'rules', from + '-to-v4.ts')),
  );
  expect(after).toHaveLength(before.length);
  preview(cwd, '--all', '--apply');
  expect(snapshot(cwd)).toEqual(after);
});
