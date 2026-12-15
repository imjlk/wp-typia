import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

// Use the SDK from the checkout as the client. The server and the child
// create command must both start from the installed npm package with only Node.
const [, , cli, version] = process.argv;
assert.ok(cli && path.isAbsolute(cli) && version);
const client = new Client({ name: 'wp-typia-install-smoke', version: '1' });
const root = fs.mkdtempSync(path.join(process.cwd(), 'stdio-'));

async function call(name: string, args: Record<string, unknown>) {
  const reply = await client.callTool({ name, arguments: args });
  assert.ok(!reply.isError, JSON.stringify(reply.content));
  const result = reply.structuredContent;
  assert.ok(
    result && typeof result === 'object' && 'ok' in result && result.ok === true,
  );
  assert.ok('data' in result && result.data && typeof result.data === 'object');
  return result.data;
}

try {
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [cli, 'mcp', 'serve', '--root', root],
      cwd: root,
      env: { PATH: path.dirname(process.execPath) },
    }),
  );
  assert.equal(client.getServerVersion()?.version, version);
  const { tools } = await client.listTools();
  const names = tools.map((item) => item.name);
  for (const name of [
    'create_block',
    'migration_release',
    'migration_upgrade_rules',
    'preview_url',
  ]) {
    assert.ok(names.includes(name), 'Missing installed MCP tool ' + name);
  }

  const slug = 'promo-banner';
  const proposal = await call('propose_attributes', {
    slug,
    examples: {
      title: 'Sale',
      buttonText: 'Shop',
      buttonUrl: 'https://example.org/offers',
    },
  });
  assert.ok('spec' in proposal);
  const created = await call('create_block', { spec: proposal.spec });
  assert.ok('project' in created && created.project === slug);
  const types = await call('read_types', { project: slug });
  assert.ok('source' in types && typeof types.source === 'string');
  assert.match(types.source, /buttonText: string/);
  const manifest = JSON.parse(
    fs.readFileSync(path.join(root, slug, 'package.json'), 'utf8'),
  );
  assert.ok(
    manifest.scripts['preview:share'].includes(`wp-typia@${version} playground`),
  );
  assert.ok(
    manifest.scripts['migration:release'].includes(
      `wp-typia@${version} migrate release`,
    ),
  );
} finally {
  await client.close();
  fs.rmSync(root, { force: true, recursive: true });
}
