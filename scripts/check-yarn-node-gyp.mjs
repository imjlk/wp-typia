import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import fs from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import { promisify } from 'node:util';

const [projectDir, tempRoot] = process.argv.slice(2);
const projectRequire = createRequire(path.resolve(projectDir, 'package.json'));
const nodeGyp = projectRequire.resolve('node-gyp/bin/node-gyp.js');
const version = process.versions.node;
const releaseDir = `node-v${version}`;
const header = 'include/node/node.h';
const contents = '#define SMOKE_HEADER 1\n';
fs.mkdirSync(path.join(tempRoot, releaseDir, path.dirname(header)), { recursive: true });
fs.writeFileSync(path.join(tempRoot, releaseDir, header), contents);
const archive = execFileSync('tar', ['-czf', '-', releaseDir], { cwd: tempRoot });
const filename = `${releaseDir}-headers.tar.gz`;
let checksum = createHash('sha256').update(archive).digest('hex');
const server = createServer((request, response) => {
  if (request.url === `/v${version}/${filename}`) {
    response.end(archive);
  } else if (request.url === `/v${version}/SHASUMS256.txt`) {
    response.end(`${checksum}  ${filename}\n`);
  } else {
    response.writeHead(404).end();
  }
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');

try {
  const distUrl = `http://127.0.0.1:${server.address().port}`;
  const install = (devDir) => promisify(execFile)(
    process.execPath,
    [nodeGyp, 'install', version, `--devdir=${devDir}`, `--dist-url=${distUrl}`],
    { cwd: projectDir },
  );
  const validDir = path.join(tempRoot, 'verified-node-headers');
  await install(validDir);
  assert.equal(fs.readFileSync(path.join(validDir, version, header), 'utf8'), contents);

  checksum = '0'.repeat(64);
  const invalidDir = path.join(tempRoot, 'rejected-node-headers');
  await assert.rejects(install(invalidDir), (error) => /checksum/i.test(error.stderr));
  assert.equal(fs.existsSync(path.join(invalidDir, version)), false);
} finally {
  await new Promise((resolve) => server.close(resolve));
}
