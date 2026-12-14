import { afterAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import {
  addLegacyVersion,
  cleanupMigrationTempRoot,
  createManifestAttribute,
  createMigrationTempRoot,
  createMultiBlockMigrationProject,
  createVersionedMigrationProject,
  entryPath,
  runCli,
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

function snapshot(cwd: string) {
  return fs.readdirSync(cwd, { recursive: true, encoding: 'utf8' })
    .sort()
    .filter((name) => fs.lstatSync(path.join(cwd, name)).isFile())
    .map((name) => [name, fs.readFileSync(path.join(cwd, name), 'utf8')]);
}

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
