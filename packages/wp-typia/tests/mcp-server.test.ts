import { afterEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { Uint8ArrayReader, Uint8ArrayWriter, ZipWriter } from '@zip.js/zip.js';

import {
  createVersionedMigrationProject,
  createManifestAttribute,
  writeJson,
} from '../../wp-typia-project-tools/tests/helpers/migration-test-harness.js';
import { compilerDiagnostics } from '../src/mcp-server/process';
import { projectFolder, readTypes } from '../src/mcp-server/workspace';
import { entryPath, runCapturedCommand } from './cli-package-test-helpers';

const roots: string[] = [];
const clients: Client[] = [];
const protocolErrors: string[] = [];
const timeout = 120_000;

afterEach(async () => {
  for (const client of clients.splice(0)) await client.close();
  for (const root of roots.splice(0))
    fs.rmSync(root, { recursive: true, force: true });
  expect(protocolErrors.splice(0)).toEqual([]);
});

function workspace() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wp-typia-mcp-session-'));
  roots.push(dir);
  return dir;
}

async function session(root: string, runtime = 'node') {
  const transport = new StdioClientTransport({
    command: runtime,
    args: [entryPath, 'mcp', 'serve', '--root', root],
    cwd: path.dirname(root),
    env: {
      CODEX_THREAD_ID: 'mcp-test',
      PATH: process.env.PATH ?? '',
      HOME: root,
      TMPDIR: os.tmpdir(),
      npm_config_offline: 'true',
    },
    stderr: 'pipe',
  });
  const client = new Client({ name: 'wp-typia-tests', version: '1' });
  client.onerror = (error) => protocolErrors.push(error.message);
  await client.connect(transport);
  clients.push(client);
  expect(client.getServerVersion()?.name).toBe('wp-typia');
  const call = async (
    name: string,
    args: Record<string, unknown> = {},
    success = true,
  ) => {
    const payload = await client.callTool({ name, arguments: args });
    if (!Array.isArray(payload.content))
      throw new Error('No MCP content array.');
    const first = payload.content[0];
    if (first.type !== 'text') throw new Error('Expected a JSON text result.');
    const response = JSON.parse(first.text);
    expect(response).toEqual(payload.structuredContent);
    expect(response.ok).toBe(success);
    expect(payload.isError).toBe(!success);
    return response.ok ? response.data : response.error;
  };
  return { call, client };
}

test('SDK discovery, proposal, preview, create and hash-checked edits use one clean stdio session', async () => {
  const root = workspace();
  const { call, client } = await session(root);
  const { tools } = await client.listTools();
  expect(tools.map((item) => item.name).sort()).toEqual([
    'propose_attributes', 'create_block', 'read_types', 'update_types', 'sync',
    'check_code', 'build', 'package_zip', 'preview_url', 'migration_plan',
    'migration_diff', 'migration_scaffold', 'migration_release', 'migration_doctor',
    'migration_verify', 'migration_fuzz', 'migration_preview_reuse', 'migration_upgrade_rules',
  ].sort());
  expect(tools.every((item) => item.inputSchema.type === 'object')).toBe(true);
  expect(tools.find((item) => item.name === 'update_types')?.annotations?.readOnlyHint).toBe(false);

  const project = 'promo-banner';
  const { spec } = await call('propose_attributes', {
    slug: project,
    examples: {
      title: 'Sale', description: 'Today only', buttonText: 'Shop',
      buttonUrl: 'https://example.org/sale', backgroundColor: '#fafafa', visible: false,
    },
  });
  expect(spec.attributes.map((field: { control: string }) => field.control)).toEqual([
    'text', 'textarea', 'text', 'url', 'color', 'toggle',
  ]);
  expect(spec.attributes[3].linkText).toBe('buttonText');
  expect(await call('create_block', { spec, dryRun: true })).toMatchObject({ dryRun: true });
  expect(fs.existsSync(path.join(root, project))).toBe(false);
  expect(await call('create_block', { spec })).toMatchObject({ project, installed: false });
  const src = path.join(root, project, 'src');
  expect(fs.readFileSync(path.join(src, 'save.tsx'), 'utf8')).toContain('buttonUrl');
  expect(fs.existsSync(path.join(src, 'migrations/versions/v1'))).toBe(true);
  const before = await call('read_types', { project });
  const update = { project, source: before.source + '\n// reviewed\n', expectedSha256: before.sha256 };
  const changed = await call('update_types', update);
  expect(changed.sha256).not.toBe(before.sha256);
  const stale = await call('update_types', { ...update, source: 'lost change' }, false);
  expect(stale.detailLines.join(' ')).toContain('read_types');
  expect((await call('read_types', { project })).source).toBe(update.source);
  expect((await call('create_block', { spec }, false)).code).toBe('invalid-argument');
  const error = await call('sync', { project }, false);
  expect(error.code).toBe('dependencies-not-installed');
  expect(error.userMessage).toBeTruthy();
  expect(error.nextAction).toContain('Install');
}, { timeout });

test('a multiline button label stays editable without an invalid linkText pair', async () => {
  const { call } = await session(workspace());
  const { spec } = await call('propose_attributes', {
    slug: 'notice',
    examples: {
      buttonUrl: 'https://example.org/sale', buttonText: 'First\nSecond',
      moreUrl: 'https://example.org/more', moreText: 'Read more',
    },
  });
  expect(spec.attributes[0].control).toBe('url');
  expect(spec.attributes[0].linkText).toBeUndefined();
  expect(spec.attributes[1]).toMatchObject({ control: 'textarea', default: 'First\nSecond' });
  expect(spec.attributes[2].linkText).toBe('moreText');
  expect((await call('create_block', { spec, dryRun: true })).dryRun).toBe(true);
}, { timeout });

test(
  'read-only migration tools never run sync-types for missing metadata',
  async () => {
    const root = workspace();
    createVersionedMigrationProject(root);
    const file = path.join(root, 'package.json');
    writeJson(file, {
      ...JSON.parse(fs.readFileSync(file, 'utf8')),
      scripts: { 'sync-types': 'node sync.cjs' },
    });
    fs.writeFileSync(
      path.join(root, 'sync.cjs'),
      "require('node:fs').writeFileSync('ran', 'yes');",
    );
    fs.unlinkSync(path.join(root, 'typia.manifest.json'));
    const { call, client } = await session(root);
    const { tools } = await client.listTools();
    for (
      const name of
      ['migration_diff', 'migration_plan', 'migration_preview_reuse']
    ) {
      expect(tools.find((tool) => tool.name === name)?.annotations?.readOnlyHint).toBe(
        true,
      );
      const error = await call(name, { fromMigrationVersion: 'v1' }, false);
      expect(error.message).toContain('Missing current manifest');
      expect(fs.existsSync(path.join(root, 'ran'))).toBe(false);
    }
  },
  { timeout },
);

test('tool arguments stay within the project and ignore external schema configuration', async () => {
  const root = workspace();
  const outside = workspace();
  writeJson(path.join(root, 'package.json'), { name: 'test' });
  fs.mkdirSync(path.join(root, 'src'));
  fs.writeFileSync(path.join(root, '.wp-typiarc.json'), 'this is invalid JSON');
  fs.symlinkSync(outside, path.join(root, 'linked'), 'junction');
  fs.symlinkSync(outside, path.join(root, 'src/blocks'), 'junction');
  expect(() => projectFolder(root, 'linked')).toThrow();
  expect(() => readTypes(root, 'src/blocks/secret/types.ts')).toThrow();
  expect(() => readTypes(root, 'src/migrations/types.ts')).toThrow();
  const { call } = await session(root, 'bun');
  for (const args of [
    { project: '../other' }, { project: outside }, { file: 'package.json' },
    { file: 'src/../types.ts' }, { project: 'linked' },
    { command: 'npm publish' },
  ]) {
    const error = await call('read_types', args, false);
    expect(error.code).toBe('invalid-argument');
  }
  const url = 'https://example.org/promo.blueprint.zip?version=2';
  const preview = await call('preview_url', { blueprintUrl: url });
  expect(new URL(preview.url).searchParams.get('blueprint-url')).toBe(url);
  await call('create_block', { spec: { slug: '../outside', attributes: [] } }, false);
  await call('migration_release', { migrationVersion: 'v2', force: true }, false);
  expect(fs.readdirSync(outside)).toEqual([]);
}, { timeout });

test('project script output is isolated from JSON-RPC and exposes code and lint diagnostics', async () => {
  const root = workspace();
  writeJson(path.join(root, 'package.json'), {
    name: 'fixture',
    packageManager: 'bun@1.4.5',
    scripts: {
      build: 'node build.cjs',
      'check:code': 'node check.cjs',
      'plugin-zip': 'node pack.cjs',
    },
  });
  fs.writeFileSync(path.join(root, 'check.cjs'), [
    'console.log("src/edit.tsx(4,9): error TS2339: Unknown property.");',
    'console.error("src/save.tsx:12:3 - error TS13987: [react/no-unknown-property] Use className.");',
    'process.exitCode = 1;',
  ].join('\n'));
  fs.writeFileSync(path.join(root, 'build.cjs'), 'console.log("built");');
  fs.writeFileSync(path.join(root, 'pack.cjs'), 'require("node:fs").writeFileSync("fixture.zip", "fixture");');
  const { call } = await session(root);
  const failure = await call('check_code', {}, false);
  expect(failure.exitCode).toBe(1);
  expect(failure.diagnostics).toContainEqual(expect.objectContaining({
    code: 'TS2339', file: 'src/edit.tsx', line: 4, column: 9,
  }));
  expect(failure.diagnostics).toContainEqual(expect.objectContaining({
    file: 'src/save.tsx', line: 12, column: 3, rule: 'react/no-unknown-property',
  }));
  expect((await call('build')).output).toContain('built');
  expect((await call('package_zip')).pluginZip).toBe('fixture.zip');
  fs.writeFileSync(path.join(root, 'pack.cjs'), 'console.log("Skipped packaging.");');
  const stale = await call('package_zip', {}, false);
  expect(stale.detailLines.join(' ')).toContain('did not refresh fixture.zip');
  expect(fs.readFileSync(path.join(root, 'fixture.zip'), 'utf8')).toBe('fixture');
}, { timeout });

// A project whose plugin-zip script copies a valid plugin ZIP to each path
// given to pack(), as the script under test would write it.
async function zipProject(name: string) {
  const root = workspace();
  writeJson(path.join(root, 'package.json'), {
    name,
    packageManager: 'bun@1.4.5',
    scripts: { 'plugin-zip': 'node pack.cjs' },
  });
  const writer = new ZipWriter(new Uint8ArrayWriter());
  for (const [file, text] of [
    ['fixture/fixture.php', '<?php /* Plugin Name: Fixture */'],
    ['fixture/build/block.json', '{"name":"demo/fixture"}'],
  ]) {
    await writer.add(
      file,
      new Uint8ArrayReader(new TextEncoder().encode(text)),
      { useWebWorkers: false },
    );
  }
  fs.writeFileSync(path.join(root, 'plugin.bin'), await writer.close());
  const pack = (...files: string[]) => fs.writeFileSync(path.join(root, 'pack.cjs'), [
    'const fs = require("node:fs");',
    ...files.flatMap((file) => [
      `fs.mkdirSync(require("node:path").dirname(${JSON.stringify(file)}), { recursive: true });`,
      `fs.copyFileSync("plugin.bin", ${JSON.stringify(file)});`,
    ]),
  ].join('\n'));
  return { root, pack };
}

test('package_zip and preview_url find the ZIP that wp-scripts writes for a scoped package', async () => {
  const { root, pack } = await zipProject('@demo/fixture');
  // wp-scripts plugin-zip writes `${name}.zip`, inside the @demo folder here.
  pack('@demo/fixture.zip');
  const { call } = await session(root);
  expect((await call('package_zip')).pluginZip).toBe('@demo/fixture.zip');
  const preview = await call('preview_url');
  expect(preview).toMatchObject({
    mode: 'bundle', pluginZip: '@demo/fixture.zip', block: 'demo/fixture',
  });
  expect(preview.bundle).toMatch(/^fixture\.[a-f0-9]{12}\.blueprint\.zip$/);
  expect(fs.existsSync(path.join(root, preview.bundle))).toBe(true);
  const named = await call('preview_url', { pluginZip: '@demo/fixture.zip' });
  expect(named.bundle).toBe(preview.bundle);

  fs.writeFileSync(path.join(root, 'pack.cjs'), 'console.log("Skipped packaging.");');
  const stale = await call('package_zip', {}, false);
  expect(stale.detailLines.join(' ')).toContain('did not refresh @demo/fixture.zip');
  // A script that writes fixture.zip in the project folder, which earlier
  // releases expected, still passes. The older @demo/fixture.zip stays, and
  // preview_url reads the newer fixture.zip that package_zip reported.
  pack('fixture.zip');
  expect((await call('package_zip')).pluginZip).toBe('fixture.zip');
  expect((await call('preview_url')).pluginZip).toBe('fixture.zip');
  // When a script writes both, the preview reads the one package_zip reports.
  pack('@demo/fixture.zip', 'fixture.zip');
  const both = (await call('package_zip')).pluginZip;
  expect((await call('preview_url')).pluginZip).toBe(both);
}, { timeout });

test('package_zip skips an archive path that does not hold a regular file', async () => {
  const { root, pack } = await zipProject('@demo/fixture');
  const outside = workspace();
  const { call } = await session(root);
  // A linked @demo folder does not block a script that writes fixture.zip.
  fs.symlinkSync(outside, path.join(root, '@demo'), 'junction');
  pack('fixture.zip');
  expect((await call('package_zip')).pluginZip).toBe('fixture.zip');
  expect((await call('preview_url')).pluginZip).toBe('fixture.zip');
  // An archive written through that link is never reported.
  pack('@demo/fixture.zip');
  const linked = await call('package_zip', {}, false);
  expect(linked.detailLines.join(' ')).toContain('@demo/fixture.zip is not a regular file');
  expect(linked.detailLines.join(' ')).toContain('without symbolic links');
  // A folder named fixture.zip does not block a script that writes
  // @demo/fixture.zip either.
  fs.unlinkSync(path.join(root, '@demo'));
  fs.rmSync(path.join(root, 'fixture.zip'));
  fs.mkdirSync(path.join(root, 'fixture.zip'));
  expect((await call('package_zip')).pluginZip).toBe('@demo/fixture.zip');
  expect((await call('preview_url')).pluginZip).toBe('@demo/fixture.zip');
  // With neither path usable, the tool stops before the script runs.
  fs.rmSync(path.join(root, '@demo'), { recursive: true });
  fs.symlinkSync(outside, path.join(root, '@demo'), 'junction');
  fs.writeFileSync(path.join(root, 'pack.cjs'), 'require("node:fs").writeFileSync("ran", "");');
  const blocked = await call('package_zip', {}, false);
  expect(blocked.detailLines.join(' ')).toContain('without symbolic links');
  expect(fs.existsSync(path.join(root, 'ran'))).toBe(false);
  // An unscoped package has one path, so a linked ZIP still stops the script.
  writeJson(path.join(root, 'package.json'), {
    name: 'fixture',
    packageManager: 'bun@1.4.5',
    scripts: { 'plugin-zip': 'node pack.cjs' },
  });
  fs.rmSync(path.join(root, 'fixture.zip'), { recursive: true });
  fs.writeFileSync(path.join(outside, 'kept'), 'kept');
  fs.symlinkSync(path.join(outside, 'kept'), path.join(root, 'fixture.zip'));
  pack('fixture.zip');
  const single = await call('package_zip', {}, false);
  expect(single.detailLines.join(' ')).toContain('fixture.zip is not a regular file');
  expect(fs.readFileSync(path.join(outside, 'kept'), 'utf8')).toBe('kept');
}, { timeout });

test('package_zip reports only ZIP paths that preview_url accepts', async () => {
  // npm allows 214 characters in a package name, scope included, so this
  // 103-character scope is valid.
  const name = '@' + 'a'.repeat(102) + '/fixture';
  const { root, pack } = await zipProject(name);
  pack(name + '.zip');
  const { call, client } = await session(root);
  expect((await call('package_zip')).pluginZip).toBe(name + '.zip');
  expect(await call('preview_url')).toMatchObject({
    pluginZip: name + '.zip', block: 'demo/fixture',
  });
  expect((await call('preview_url', { pluginZip: name + '.zip' })).pluginZip)
    .toBe(name + '.zip');
  // The schema takes the longest path the tools accept, and no longer one.
  const { tools } = await client.listTools();
  const schema = tools.find((item) => item.name === 'preview_url')?.inputSchema;
  expect(schema?.properties?.pluginZip).toMatchObject({ maxLength: 218 });
  const longest = 'a'.repeat(214) + '.zip';
  const missing = await call('preview_url', { pluginZip: longest }, false);
  expect(missing.message).toContain('Run the plugin-zip script first');
  const tooLong = await call('preview_url', { pluginZip: 'a' + longest }, false);
  expect(tooLong.detailLines.join(' ')).toContain('pluginZip');
  // A name longer than npm allows has no ZIP path to report.
  writeJson(path.join(root, 'package.json'), {
    name: 'a'.repeat(215),
    packageManager: 'bun@1.4.5',
    scripts: { 'plugin-zip': 'node pack.cjs' },
  });
  const unnamed = await call('package_zip', {}, false);
  expect(unnamed.detailLines.join(' ')).toContain('valid npm name');
}, { timeout });

test('clients can request progress and cancel a build without blocking the next tool', async () => {
  const root = workspace();
  writeJson(path.join(root, 'package.json'), {
    name: 'fixture',
    packageManager: 'bun@1.4.5',
    scripts: { build: 'node build.cjs' },
  });
  fs.writeFileSync(path.join(root, 'build.cjs'),
    "setTimeout(() => require('node:fs').writeFileSync('late', 'done'), 5000);");
  const { call, client } = await session(root);
  const abort = new AbortController();
  const progress: number[] = [];
  const build = client.callTool(
    { name: 'build', arguments: {} },
    undefined,
    {
      signal: abort.signal,
      resetTimeoutOnProgress: true,
      onprogress(value) {
        progress.push(value.progress);
        abort.abort();
      },
    },
  );
  await expect(build).rejects.toThrow();
  expect(progress).toEqual([0]);
  const proposal = await call('propose_attributes', { slug: 'banner', examples: { title: 'Sale' } });
  expect(proposal.spec.slug).toBe('banner');
  expect(fs.existsSync(path.join(root, 'late'))).toBe(false);
}, { timeout });

test.skipIf(process.platform === 'win32')('cancellation also stops a running process group that ignores SIGTERM', async () => {
  const root = workspace();
  writeJson(path.join(root, 'package.json'), {
    name: 'fixture',
    packageManager: 'bun@1.4.5',
    scripts: { build: 'node build.cjs' },
  });
  fs.writeFileSync(path.join(root, 'build.cjs'), [
    "process.on('SIGTERM', () => {});",
    "require('node:fs').writeFileSync('ready', '1');",
    'setTimeout(() => process.exit(0), 20000);',
  ].join('\n'));
  const { client } = await session(root);
  const abort = new AbortController();
  const build = client.callTool({ name: 'build' }, undefined, { signal: abort.signal });
  const ready = path.join(root, 'ready');
  for (let i = 0; !fs.existsSync(ready) && i < 400; i++) await delay(25);
  expect(fs.existsSync(ready)).toBe(true);
  abort.abort();
  await expect(build).rejects.toThrow();
  const next = await client.callTool({
    name: 'propose_attributes',
    arguments: { slug: 'offer', examples: { title: 'Sale' } },
  }, undefined, { timeout: 7000 });
  expect(next.isError).toBe(false);
}, { timeout });

test('migrations preview, scaffold, verify and stop a changed version for review', async () => {
  const root = workspace();
  createVersionedMigrationProject(root);
  const { call } = await session(root);
  const edge = { fromMigrationVersion: 'v1' };
  const plan = await call('migration_plan', edge);
  expect(plan.report.includedBlocks).toEqual(['create-block/migration-smoke']);
  expect((await call('migration_diff', edge)).report.blocks[0].toVersion).toBe('v3');
  expect((await call('migration_preview_reuse', edge)).report.previews).toEqual([]);
  const rule = 'src/migrations/rules/v1-to-v3.ts';
  expect(fs.existsSync(path.join(root, rule))).toBe(false);
  expect((await call('migration_scaffold', edge)).scaffolded[0].rulePath).toBe(rule);
  const fixture = path.join(root, 'src/migrations/fixtures/v1-to-v3.json');
  const saved = fs.readFileSync(fixture, 'utf8');
  const legacy = JSON.parse(saved);
  delete legacy.cases[0].expected;
  writeJson(fixture, legacy);
  const preview = await call('migration_upgrade_rules', edge);
  expect(preview.report.patches[0].patch).toContain('isVisible');
  expect(JSON.parse(fs.readFileSync(fixture, 'utf8'))).toEqual(legacy);
  fs.writeFileSync(fixture, saved);
  expect((await call('migration_upgrade_rules')).report.patches).toEqual([]);
  expect((await call('migration_doctor')).report.failures).toEqual([]);
  const verified = await call('migration_verify');
  expect(verified.report.verifiedVersions).toEqual(['v1']);
  expect(verified.output).toContain('Verified deprecations');
  expect((await call('migration_fuzz', { iterations: 2, seed: 1 })).output).toContain('Fuzzed');

  for (const name of ['block.json', 'typia.manifest.json']) {
    const file = path.join(root, name);
    const content = JSON.parse(fs.readFileSync(file, 'utf8'));
    content.attributes.isVisible = name === 'block.json'
      ? { type: 'string', default: 'yes' }
      : createManifestAttribute('string', { defaultValue: 'yes', required: false });
    writeJson(file, content);
  }
  const review = await call('migration_release', { migrationVersion: 'v4' }, false);
  expect(review.data.report.failures.join('\n')).toContain('isVisible');
  expect(review.nextAction).toContain('migrate doctor');
  const blocked = await call('migration_verify', {}, false);
  expect(blocked.data.subcommand).toBe('verify');
  expect(blocked.data.report.failures.join('\n')).toContain('isVisible');
  expect(fs.existsSync(path.join(root, 'src/migrations/rules/v3-to-v4.ts'))).toBe(true);
}, { timeout });

test('formatting strips terminal colors and recognizes ESLint rows', () => {
  expect(compilerDiagnostics('\x1b[31m/project/src/save.tsx\x1b[0m\n  7:4  error  Missing label  jsx-a11y/label-has-associated-control', '/project')).toEqual(
    [
      {
        file: 'src/save.tsx',
        line: 7,
        column: 4,
        severity: 'error',
        message: 'Missing label',
        rule: 'jsx-a11y/label-has-associated-control',
      },
    ],
  );
});

test('mcp serve refuses an invalid workspace before opening the transport', () => {
  const { status, stderr, stdout } = runCapturedCommand('node', [
    entryPath,
    'mcp',
    'serve',
    '--root',
    path.join(workspace(), 'missing'),
    '--format',
    'json',
  ]);
  expect(status).toBe(1);
  expect(stdout).toBe('');
  expect(JSON.parse(stderr).error.code).toBe('invalid-argument');
});
