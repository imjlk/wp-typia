import { afterEach, expect, spyOn, test } from 'bun:test';
import fs from 'node:fs/promises';
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  Uint8ArrayReader,
  Uint8ArrayWriter,
  ZipReader,
  ZipWriter,
} from '@zip.js/zip.js';
import {
  createPlaygroundPreview,
  dispatchPlaygroundCommand,
} from '../src/commands/playground';
import { MAX_PLUGIN_ZIP_PATH } from '../src/commands/playground-archive';
import { entryPath, runCapturedCommand } from './cli-package-test-helpers';

const folders: string[] = [];
afterEach(() => {
  for (const dir of folders.splice(0))
    rmSync(dir, { recursive: true, force: true });
});

async function plugin(
  extra: Record<string, string> = {},
  comment?: Uint8Array,
) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'wp-typia-preview-'));
  folders.push(dir);
  const writer = new ZipWriter(new Uint8ArrayWriter(), { level: 0 });
  const files = {
    'banner/banner.php': '<?php /* Plugin Name: Banner */',
    'banner/build/block.json': JSON.stringify({ name: 'studio/banner' }),
    ...extra,
  };
  for (const [key, value] of Object.entries(files)) {
    await writer.add(
      key,
      new Uint8ArrayReader(new TextEncoder().encode(value)),
      { useWebWorkers: false },
    );
  }
  const bytes = await writer.close(comment);
  writeFileSync(path.join(dir, 'banner.zip'), bytes);
  writeFileSync(path.join(dir, 'package.json'), '{"name":"@studio/banner"}');
  writeFileSync(path.join(dir, '.env'), 'private');
  return { dir, bytes };
}

test('a custom archive name is discoverable and accepted in the project folder', async () => {
  const { dir } = await plugin();
  const pluginZip = 'campaign.zip';
  await fs.rename(path.join(dir, 'banner.zip'), path.join(dir, pluginZip));
  await expect(createPlaygroundPreview(dir, {})).rejects.toThrow('--plugin-zip');
  expect(await createPlaygroundPreview(dir, { pluginZip })).toMatchObject({
    mode: 'bundle',
    pluginZip,
  });
});

test('a scoped package reads the ZIP that wp-scripts writes in its @scope folder', async () => {
  const { dir, bytes } = await plugin();
  // wp-scripts plugin-zip writes `${name}.zip`, so the package @studio/banner
  // gets @studio/banner.zip inside an @studio folder.
  mkdirSync(path.join(dir, '@studio'));
  await fs.rename(path.join(dir, 'banner.zip'), path.join(dir, '@studio', 'banner.zip'));
  const preview = await createPlaygroundPreview(dir, {});
  if (preview.mode !== 'bundle') throw new Error('Expected a local bundle');
  expect(preview).toMatchObject({ pluginZip: '@studio/banner.zip', block: 'studio/banner' });
  // The bundle goes beside package.json, so the printed command also works in
  // the folder where a reviewer saves the file.
  expect(preview.bundle).toMatch(/^banner\.[a-f0-9]{12}\.blueprint\.zip$/);
  expect(preview.localCommand).toContain(' --blueprint=./' + preview.bundle + ' ');
  expect(readdirSync(dir)).toContain(preview.bundle);
  expect(readdirSync(path.join(dir, '@studio'))).toEqual(['banner.zip']);
  expect(await createPlaygroundPreview(dir, { pluginZip: '@studio/banner.zip' }))
    .toMatchObject({ pluginZip: '@studio/banner.zip', bundle: preview.bundle });

  // With banner.zip in the project folder too, the newer file is read, as
  // package_zip reports the one the script just wrote. A tie keeps @studio.
  const scoped = path.join(dir, '@studio', 'banner.zip');
  const older = new Date(2000, 0, 1);
  writeFileSync(path.join(dir, 'banner.zip'), 'stale');
  utimesSync(path.join(dir, 'banner.zip'), older, older);
  expect(await createPlaygroundPreview(dir, {})).toMatchObject({ pluginZip: '@studio/banner.zip' });
  utimesSync(scoped, older, older);
  expect(await createPlaygroundPreview(dir, {})).toMatchObject({ pluginZip: '@studio/banner.zip' });
  writeFileSync(path.join(dir, 'banner.zip'), bytes);
  writeFileSync(scoped, 'stale');
  utimesSync(scoped, older, older);
  expect(await createPlaygroundPreview(dir, {})).toMatchObject({ pluginZip: 'banner.zip' });
  // Without the @studio archive, banner.zip is still read, as in earlier releases.
  writeFileSync(path.join(dir, 'banner.zip'), bytes);
  rmSync(path.join(dir, '@studio'), { recursive: true });
  expect(await createPlaygroundPreview(dir, {})).toMatchObject({ pluginZip: 'banner.zip' });

  // An unscoped name reads only banner.zip in the project folder.
  writeFileSync(path.join(dir, 'package.json'), '{"name":"banner"}');
  expect(await createPlaygroundPreview(dir, {})).toMatchObject({ pluginZip: 'banner.zip' });
  mkdirSync(path.join(dir, '@studio'));
  await fs.rename(path.join(dir, 'banner.zip'), path.join(dir, '@studio', 'banner.zip'));
  await expect(createPlaygroundPreview(dir, {})).rejects.toThrow('named banner.zip');
});

test('a ZIP path may be as long as the longest npm package name', async () => {
  const { dir, bytes } = await plugin();
  // npm allows 214 characters in a package name, scope included.
  const scope = '@' + 'a'.repeat(102);
  const name = scope + '/' + 'b'.repeat(214 - scope.length - 1);
  expect((name + '.zip').length).toBe(MAX_PLUGIN_ZIP_PATH);
  mkdirSync(path.join(dir, scope));
  writeFileSync(path.join(dir, name + '.zip'), bytes);
  writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name }));
  expect(await createPlaygroundPreview(dir, {})).toMatchObject({ pluginZip: name + '.zip' });
  expect(await createPlaygroundPreview(dir, { pluginZip: name + '.zip' }))
    .toMatchObject({ pluginZip: name + '.zip' });
  // One character more is refused, even though the file exists.
  const longest = 'c'.repeat(214) + '.zip';
  writeFileSync(path.join(dir, longest), bytes);
  writeFileSync(path.join(dir, 'c' + longest), bytes);
  expect(await createPlaygroundPreview(dir, { pluginZip: longest }))
    .toMatchObject({ pluginZip: longest });
  await expect(createPlaygroundPreview(dir, { pluginZip: 'c' + longest }))
    .rejects.toThrow('Choose a plugin ZIP filename');
});

function fragment(url: string) {
  expect(url).toStartWith('https://playground.wordpress.net/#');
  return JSON.parse(decodeURIComponent(new URL(url).hash.slice(1)));
}

test('the packaged CLI shares a repeatable bundle with only the packaged ZIP and a Blueprint', async () => {
  const { dir, bytes } = await plugin({
    'banner/build/child/block.json': '{"name":"studio/item","parent":["studio/banner"]}',
    'banner/build/migrations/versions/v1/block.json': '{"name":"studio/retired"}',
  });
  const invoke = (runtime: string) => runCapturedCommand(
    runtime, [entryPath, 'playground', '--format', 'json'], { cwd: dir },
  );
  const first = invoke('node');
  expect(first.status).toBe(0);
  expect(first.stderr).toBe('');
  const { data } = JSON.parse(first.stdout);
  expect(data).toMatchObject({
    mode: 'bundle', pluginZip: 'banner.zip', block: 'studio/banner', blocks: ['studio/banner'],
  });
  expect(data.url).toBeUndefined();
  expect(data.localCommand).toContain('--blueprint=./' + data.bundle);
  expect(JSON.parse(invoke('bun').stdout).data.bundle).toBe(data.bundle);
  const file = path.join(dir, data.bundle);
  const reader = new ZipReader(new Uint8ArrayReader(new Uint8Array(readFileSync(file))), {
    useWebWorkers: false,
  });
  try {
    const entries = await reader.getEntries();
    expect(entries.map((entry) => entry.filename)).toEqual(['blueprint.json', 'plugin.zip']);
    const get = (index: number) => entries[index].getData!(new Uint8ArrayWriter(), { checkSignature: true });
    const blueprint = JSON.parse(new TextDecoder().decode(await get(0)));
    expect(blueprint.landingPage).toBe('/wp-admin/post-new.php?wp-typia-preview=1');
    expect(blueprint.steps[0].pluginData).toEqual({ resource: 'bundled', path: '/plugin.zip' });
    expect(blueprint.steps[1].data).toContain("'studio/banner'");
    expect(await get(1)).toEqual(bytes);
  } finally {
    await reader.close();
  }
  writeFileSync(file, 'mine');
  expect(invoke('node').status).toBe(1);
  expect(readFileSync(file, 'utf8')).toBe('mine');
});

test('partial writes leave no bundle and concurrent retries publish just one complete file', async () => {
  const { dir } = await plugin();
  const initial = readdirSync(dir).sort();
  const write = spyOn(fs, 'writeFile').mockImplementationOnce(async (file) => {
    if (typeof file !== 'string') throw new Error('Expected a path');
    writeFileSync(file, 'partial');
    throw new Error('Disk full');
  });
  try {
    await expect(createPlaygroundPreview(dir, {})).rejects.toThrow('Disk full');
  } finally {
    write.mockRestore();
  }
  expect(readdirSync(dir).sort()).toEqual(initial);
  const [first, second] = await Promise.all([
    createPlaygroundPreview(dir, {}), createPlaygroundPreview(dir, {}),
  ]);
  if (first.mode !== 'bundle' || second.mode !== 'bundle')
    throw new Error('Expected bundles');
  expect(second.bundle).toBe(first.bundle);
  expect(readdirSync(dir).sort()).toEqual([...initial, first.bundle].sort());
  expect(readFileSync(path.join(dir, first.bundle)).subarray(0, 2).toString()).toBe('PK');
});

test('only explicit embedding puts the entire plugin in a link and warns the recipient', async () => {
  // A long ZIP comment guarantees a long final base64 segment, regardless of
  // timestamps and the number of slashes in the rest of the encoded archive.
  const { dir, bytes } = await plugin({}, new TextEncoder().encode('a'.repeat(1024)));
  const url = 'data:application/zip;base64,' + Buffer.from(bytes).toString('base64');
  expect(new URL(url).pathname.split('/').pop()?.length).toBeGreaterThan(255);
  const { status, stdout, stderr } = runCapturedCommand(
    'node',
    [entryPath, 'playground', '--embed', '--format', 'text'],
    { cwd: dir },
  );
  expect(status).toBe(0);
  expect(stderr).toContain('Anyone with this link');
  const disabled = runCapturedCommand(
    'node',
    [entryPath, 'playground', '--embed=false', '--format', 'json'],
    { cwd: dir },
  );
  expect(disabled.status).toBe(1);
  expect(disabled.stdout).toBe('');
  expect(disabled.stderr).not.toContain('base64');
  const dry = runCapturedCommand(
    'node',
    [entryPath, 'playground', '--dry-run', '--format', 'json'],
    { cwd: dir },
  );
  expect(dry.status).toBe(1);
  expect(dry.stderr).toContain('--dry-run');
  const [write, install, cleanup, insert] = fragment(stdout.trim()).steps;
  expect(write).toMatchObject({
    step: 'writeFile', data: { resource: 'url', url },
  });
  expect(write.path).toMatch(/^\/tmp\/[a-z0-9-]{1,64}\.zip$/u);
  expect(install).toEqual({
    step: 'installPlugin',
    pluginData: { resource: 'vfs', path: write.path },
    options: { activate: true },
  });
  expect(cleanup).toEqual({ step: 'rm', path: write.path });
  expect(insert.data).toContain("'studio/banner'");
  const large = await plugin({ 'banner/build/index.js': 'x'.repeat(65536) });
  await expect(createPlaygroundPreview(large.dir, { embed: true })).rejects.toThrow('64 KiB');
  expect((await createPlaygroundPreview(large.dir, {})).mode).toBe('bundle');
});

test('multiple blocks need an explicit selection for insertion', async () => {
  const { dir } = await plugin({ 'banner/build/cards/block.json': '{"name":"studio/cards"}' });
  const empty = await createPlaygroundPreview(dir, { embed: true });
  if (empty.mode !== 'embedded')
    throw new Error('Expected the embedded preview');
  expect(fragment(empty.url).steps.map((step: { step: string }) => step.step))
    .toEqual(['writeFile', 'installPlugin', 'rm']);
  const chosen = await createPlaygroundPreview(dir, { block: 'studio/cards', embed: true });
  if (chosen.mode !== 'embedded')
    throw new Error('Expected the embedded preview');
  expect(fragment(chosen.url).steps[3].data).toContain("'studio/cards'");
  await expect(createPlaygroundPreview(dir, { block: 'studio/absent' })).rejects.toThrow('studio/cards');
});

test('a local multi-block preview explains selection without exposing ZIP bytes', async () => {
  const { dir } = await plugin({ 'banner/build/cards/block.json': '{"name":"studio/cards"}' });
  await fs.rename(path.join(dir, 'banner.zip'), path.join(dir, 'campaign.zip'));
  const output: string[] = [];
  const warnings: string[] = [];
  const context = {
    config: {},
    cwd: dir,
    mergedFlags: { 'plugin-zip': 'campaign.zip' },
    positionals: ['playground'],
    printLine: (line: string) => output.push(line),
    warnLine: (line: string) => warnings.push(line),
  };
  await dispatchPlaygroundCommand(context);
  expect(warnings.join(' ')).toContain('No files were uploaded');
  expect(output.join(' ')).toContain('--block');
  expect(output.join(' ')).toContain('studio/banner, studio/cards');
  expect(output.join(' ')).toContain('--blueprint-url');
  expect([...output, ...warnings].join(' ')).not.toContain('base64');

  output.length = 0;
  warnings.length = 0;
  await dispatchPlaygroundCommand({
    ...context,
    mergedFlags: { ...context.mergedFlags, block: 'studio/cards', embed: true, format: 'json' },
  });
  expect(warnings).toEqual([]);
  expect(output).toHaveLength(1);
  const { data } = JSON.parse(output[0]);
  expect(data.warning).toContain('Anyone with this link');
  expect(data.block).toBe('studio/cards');
  expect(fragment(data.url).steps[1].pluginData.resource).toBe('vfs');
  await expect(dispatchPlaygroundCommand({
    ...context,
    positionals: ['playground', 'campaign.zip'],
  })).rejects.toThrow('wp-typia playground --help');
});

test('a child-only ZIP can open an empty editor without offering the child for insertion', async () => {
  const { dir } = await plugin({
    'banner/build/block.json': '{"name":"studio/banner","parent":["studio/layout"]}',
  });
  await expect(createPlaygroundPreview(dir, { block: 'studio/banner' }))
    .rejects.toThrow('No top-level blocks found');
  await expect(createPlaygroundPreview(dir, {})).resolves.toMatchObject({
    blocks: [],
    landingPage: '/wp-admin/post-new.php',
  });
});

test('hosted links round-trip the supplied URL without fetching it or reading a local project', async () => {
  const url = 'https://example.invalid/banner.zip?version=v2&foo=x%20y';
  const preview = await createPlaygroundPreview('missing', { blueprintUrl: url });
  if (preview.mode !== 'blueprint') throw new Error('Expected the bundle link');
  expect(new URL(preview.url).searchParams.get('blueprint-url')).toBe(url);
  const link = await createPlaygroundPreview('missing', { pluginUrl: url, block: 'studio/cards' });
  if (link.mode !== 'plugin') throw new Error('Expected the plugin link');
  const data = fragment(link.url);
  expect(data.steps[0]).toMatchObject({
    step: 'installPlugin',
    options: { activate: true },
    pluginData: { resource: 'url', url },
  });
  expect(data.steps[1].data).toContain("'studio/cards'");
});

test('rejects contradictory inputs, unsafe paths, invalid archives and code in block names', async () => {
  const url = 'https://example.invalid/banner.zip';
  const { dir, bytes } = await plugin();
  symlinkSync('banner.zip', path.join(dir, 'alias.zip'));
  writeFileSync(path.join(dir, 'broken.zip'), 'not a plugin');
  // Each of these folders holds a valid plugin ZIP. Only the @scope folder of
  // a package may hold the archive, and never through a link.
  symlinkSync((await plugin()).dir, path.join(dir, '@linked'), 'junction');
  for (const folder of ['nested', '@studio/nested']) {
    mkdirSync(path.join(dir, folder), { recursive: true });
    writeFileSync(path.join(dir, folder, 'banner.zip'), bytes);
  }
  for (const options of [
    { blueprintUrl: 'file:///private/file' },
    { pluginUrl: 'https://user:pass@example.invalid/file' },
    { pluginUrl: url, block: "oops/slug'); phpinfo();" },
    { pluginUrl: url, pluginZip: 'banner.zip' },
    { blueprintUrl: url, block: 'studio/banner' },
    { pluginUrl: url, embed: true },
    { pluginZip: '../banner.zip' },
    { pluginZip: '@linked/banner.zip' },
    { pluginZip: '@studio/../banner.zip' },
    { pluginZip: 'nested/banner.zip' },
    { pluginZip: '@studio/nested/banner.zip' },
    { pluginZip: 'alias.zip' },
    { pluginZip: 'broken.zip' },
    { pluginZip: 'missing.zip' },
  ]) {
    await expect(createPlaygroundPreview(dir, options)).rejects.toThrow();
  }
  const unsafe = await plugin({ 'banner/../private': 'secret' });
  await expect(createPlaygroundPreview(unsafe.dir, {})).rejects.toThrow('unsafe paths');
});
