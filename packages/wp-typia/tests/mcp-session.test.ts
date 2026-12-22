import { afterEach, beforeEach, expect, test } from 'bun:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import {
  createVersionedMigrationProject,
  writeJson,
} from '../../wp-typia-project-tools/tests/helpers/migration-test-harness.js';
import { createMcpServer } from '../src/mcp-server/server';
import { readTypes } from '../src/mcp-server/workspace';
import { entryPath } from './cli-package-test-helpers';

// The companion stdio suite checks the packaged CLI. Run the same handlers
// in this process to exercise file races, script failures and SDK errors.
let root: string;
let client: Client;
let server: Awaited<ReturnType<typeof createMcpServer>>;

beforeEach(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'wp-typia-session-'));
  server = await createMcpServer(root);
  client = new Client({ name: 'block-editor', version: '1' });
  const [local, remote] = InMemoryTransport.createLinkedPair();
  await server.connect(remote);
  await client.connect(local);
});

afterEach(async () => {
  await client.close();
  await server.close();
  fs.rmSync(root, { recursive: true, force: true });
});

async function call(
  name: string,
  args: Record<string, unknown> = {},
  ok = true,
) {
  const result = await client.callTool({ name, arguments: args });
  expect(result.isError).toBe(!ok);
  return result.structuredContent;
}

test('only one concurrent edit can replace a reviewed version of a block', async () => {
  const project = 'Studio projects/banner';
  const file = 'src/blocks/offer/types.ts';
  const folder = path.join(root, project);
  const target = path.join(folder, file);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  writeJson(path.join(folder, 'package.json'), { name: 'banner' });
  fs.writeFileSync(target, 'export type Title = "혜택";\n');
  const before = readTypes(folder, file);
  const input = { project, file, expectedSha256: before.sha256 };
  expect(await call('update_types', { ...input, source: before.source }))
    .toMatchObject({ data: { changed: false } });
  const edits = ['A', 'B'].map((title) => before.source.replace('혜택', title));
  const results = await Promise.all(edits.map((source) =>
    client.callTool({ name: 'update_types', arguments: { ...input, source } }),
  ));
  const winner = results.findIndex((result) => !result.isError);
  expect(winner).toBeGreaterThanOrEqual(0);
  expect(results[1 - winner].structuredContent).toMatchObject({
    ok: false, error: { code: 'invalid-argument' },
  });
  const saved = readTypes(folder, file);
  expect(saved.source).toBe(edits[winner]);
  expect(results[winner].structuredContent).toMatchObject({
    data: { changed: true, sha256: saved.sha256 },
  });
  for (const source of [' ', 'x\0y', '가'.repeat(90_000)]) {
    await call('update_types', { ...input, expectedSha256: saved.sha256, source }, false);
  }
  expect(readTypes(folder, file)).toEqual(saved);
  expect(fs.readdirSync(path.dirname(target))).toEqual(['types.ts']);
});

test('the session rejects unsupported tools, extra options and paths outside a project', async () => {
  await expect(client.callTool({ name: 'shell', arguments: {} })).rejects.toThrow('Unknown wp-typia tool');
  await call('propose_attributes', { slug: 'demo', examples: { title: 'Sale' }, force: true }, false);
  await call('read_types', { project: '../outside' }, false);
  await call('read_types', {}, false);
  writeJson(path.join(root, 'package.json'), { name: 'banner' });
  await call('build', {}, false);
  await call('migration_scaffold', { toMigrationVersion: 'v2' }, false);
  expect(await call('preview_url', { block: 'studio/banner', pluginUrl: 'https://example.org/banner.zip' }))
    .toMatchObject({ data: { block: 'studio/banner', mode: 'plugin' } });
  expect(fs.readdirSync(root)).toEqual(['package.json']);
});

test('project output stays bounded and a script cannot impersonate a successful CLI result', async () => {
  writeJson(path.join(root, 'package.json'), {
    name: 'banner', packageManager: 'bun@1.4.5',
    scripts: { build: 'node large.cjs', 'check:code': 'node fail.cjs' },
  });
  fs.writeFileSync(path.join(root, 'large.cjs'), [
    'console.log("x".repeat(1100000));',
    'console.log("Finished packaging");',
  ].join('\n'));
  fs.writeFileSync(path.join(root, 'fail.cjs'), [
    'console.log(JSON.stringify({ok:true,data:{verified:true}}));',
    'console.error("src/edit.tsx:8:4 - error TS13987: [wordpress/no-deprecated] Old API.");',
    'process.exitCode = 1;',
  ].join('\n'));
  const built = await call('build');
  assert(built && typeof built === 'object' && 'data' in built);
  const { data } = built;
  assert(data && typeof data === 'object' && 'output' in data);
  const { output } = data;
  assert(typeof output === 'string');
  expect(output.length).toBeLessThanOrEqual(8192);
  expect(output).toEndWith('Finished packaging');
  expect(await call('check_code', {}, false)).toMatchObject({
    ok: false,
    error: {
      exitCode: 1,
      diagnostics: [
        { file: 'src/edit.tsx', line: 8, column: 4, rule: 'wordpress/no-deprecated' },
      ],
    },
  });
}, { timeout: 30_000 });

test(
  'clipped diagnostics keep only complete rows under the correct file',
  async () => {
    writeJson(path.join(root, 'package.json'), {
      name: 'banner', packageManager: 'bun@1.4.5',
      scripts: { 'check:code': 'node lint.cjs' },
    });
    // Each cut lands inside a diagnostic. The middle file header is lost too.
    const head = 'src/early.js\n  2:1  error  First  test/first\n  3:1  error  Partial  test/left';
    const tail = [
      'partial.ts(6,3): error TS2322: Lost prefix.',
      '  4:1  error  No visible file  test/orphan',
      'src/last.js',
      '  8:1  error  Last  test/last',
      '',
    ].join('\n');
    fs.writeFileSync(path.join(root, 'diagnostics.txt'),
      head.padEnd(1024 * 1024, 'x') + '\nsrc/middle.js\nprefix' + tail.padEnd(16_384));
    fs.writeFileSync(path.join(root, 'lint.cjs'), [
      "process.stdout.write(require('node:fs').readFileSync('diagnostics.txt'));",
      'process.exitCode = 1;',
    ].join('\n'));
    expect(await call('check_code', {}, false)).toMatchObject({
      error: { diagnostics: [
        { file: 'src/early.js', line: 2, rule: 'test/first' },
        { file: 'src/last.js', line: 8, rule: 'test/last' },
      ] },
    });
  }, { timeout: 30_000 },
);

test(
  'a scoped package must produce a fresh local ZIP',
  async () => {
    writeJson(path.join(root, 'package.json'), {
      name: '@studio/banner',
      packageManager: 'bun@1.4.5',
      scripts: { 'plugin-zip': 'node package.cjs' },
    });
    const script = path.join(root, 'package.cjs');
    fs.writeFileSync(script, '');
    await call('package_zip', {}, false);
    fs.writeFileSync(
      script,
      "require('node:fs').writeFileSync('banner.zip','new');",
    );
    expect(await call('package_zip')).toMatchObject({
      data: { pluginZip: 'banner.zip' },
    });
    fs.writeFileSync(script, '');
    await call('package_zip', {}, false);
    expect(fs.readFileSync(path.join(root, 'banner.zip'), 'utf8')).toBe('new');
  },
  { timeout: 30_000 },
);

// A CLI child normally inherits its script path from the invoking process.
// The test runner has a different entry point. Restore it even on failure.
async function withCli(action: () => Promise<void>) {
  const original = process.argv;
  try {
    process.argv = [process.execPath, entryPath];
    await action();
  } finally {
    process.argv = original;
  }
}

test('a Korean banner is only written after review and still needs installation', () =>
  withCli(async () => {
    const slug = 'seasonal-offer';
    const { tools } = await client.listTools();
    expect(tools.find(({ name }) => name === 'create_block')?.annotations?.readOnlyHint).toBe(false);
    const result = await call('propose_attributes', {
      slug, examples: {
        title: '여름 할인', description: '첫 주문만', buttonText: '혜택 보기',
        buttonUrl: 'https://example.org/offer', backgroundColor: '#c5e7f5', visible: true,
      },
    });
    assert(result && typeof result === 'object' && 'data' in result);
    const { data } = result;
    assert(data && typeof data === 'object' && 'spec' in data);
    expect(await call('create_block', { spec: data.spec, dryRun: true, install: true }))
      .toMatchObject({ data: { project: slug, dryRun: true, installed: false } });
    expect(fs.readdirSync(root)).toEqual([]);
    expect(await call('create_block', { spec: data.spec })).toMatchObject({
      data: { installed: false },
    });
    const source = readTypes(path.join(root, slug), 'src/types.ts');
    expect(source.source).toContain('여름 할인');
    await call('create_block', { spec: data.spec }, false);
    expect(await call('sync', { project: slug }, false)).toMatchObject({
      error: { code: 'dependencies-not-installed' },
    });
  }), { timeout: 60_000 });

test(
  'the server forwards a real CLI plan and preserves a failed migration review',
  () =>
    withCli(async () => {
      createVersionedMigrationProject(root);
      const edge = { fromMigrationVersion: 'v1' };
      const progress: number[] = [];
      const plan = await client.callTool(
        { name: 'migration_plan', arguments: edge },
        undefined,
        { onprogress: (event) => { progress.push(event.progress); } },
      );
      expect(progress[0]).toBe(0);
      expect(plan.structuredContent).toMatchObject({
        data: { report: { includedBlocks: ['create-block/migration-smoke'] } },
      });
      expect(await call('migration_verify', {}, false)).toMatchObject({
        error: {
          command: 'migrate',
          exitCode: 1,
          data: { subcommand: 'verify' },
        },
      });
      expect(await call('migration_scaffold', edge)).toMatchObject({
        data: { scaffolded: [{ rulePath: 'src/migrations/rules/v1-to-v3.ts' }] },
      });
      expect(await call('migration_upgrade_rules')).toMatchObject({
        data: { report: { patches: [] } },
      });
    }),
  { timeout: 60_000 },
);
