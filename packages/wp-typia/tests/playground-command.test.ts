import { afterEach, expect, spyOn, test } from 'bun:test';
import fs from 'node:fs/promises';
import {
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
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
import { entryPath, runCapturedCommand } from './cli-package-test-helpers';

const folders: string[] = [];
afterEach(() => {
  for (const dir of folders.splice(0)) rmSync(dir, { recursive: true, force: true });
});

async function plugin(extra: Record<string, string> = {}, comment?: Uint8Array) {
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
  if (first.mode !== 'bundle' || second.mode !== 'bundle') throw new Error('Expected bundles');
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
  if (empty.mode !== 'embedded') throw new Error('Expected the embedded preview');
  expect(fragment(empty.url).steps.map((step: { step: string }) => step.step))
    .toEqual(['writeFile', 'installPlugin', 'rm']);
  const chosen = await createPlaygroundPreview(dir, { block: 'studio/cards', embed: true });
  if (chosen.mode !== 'embedded') throw new Error('Expected the embedded preview');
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
  const { dir } = await plugin();
  symlinkSync('banner.zip', path.join(dir, 'alias.zip'));
  writeFileSync(path.join(dir, 'broken.zip'), 'not a plugin');
  for (const options of [
    { blueprintUrl: 'file:///private/file' },
    { pluginUrl: 'https://user:pass@example.invalid/file' },
    { pluginUrl: url, block: "oops/slug'); phpinfo();" },
    { pluginUrl: url, pluginZip: 'banner.zip' },
    { blueprintUrl: url, block: 'studio/banner' },
    { pluginUrl: url, embed: true },
    { pluginZip: '../banner.zip' },
    { pluginZip: 'alias.zip' },
    { pluginZip: 'broken.zip' },
    { pluginZip: 'missing.zip' },
  ]) {
    await expect(createPlaygroundPreview(dir, options)).rejects.toThrow();
  }
  const unsafe = await plugin({ 'banner/../private': 'secret' });
  await expect(createPlaygroundPreview(unsafe.dir, {})).rejects.toThrow('unsafe paths');
});
