#!/usr/bin/env node

import path from 'node:path';
import {
  addMigrationReleaseAttribute,
  run,
  runGeneratedProjectBuild,
} from './lib/generated-project-smoke-core.mjs';
import {
  getNpmCommand,
  readJson,
  withTempDir,
} from './publish-package-utils.mjs';

const [version, ...extra] = process.argv.slice(2);
if (!/^\d+\.\d+\.\d+$/u.test(version) || extra.length) {
  throw new Error('Usage: node scripts/smoke-published-migration.mjs <x.y.z>');
}

// Use an empty directory outside the monorepo. There must be no workspace
// links, dependency rewrites or calls to a checkout's CLI in this smoke.
withTempDir('wp-typia-published-migration-', (root) => {
  const specifier = `wp-typia@${version}`;
  const slug = 'migration-smoke';
  const cwd = path.join(root, slug);
  const npm = getNpmCommand();
  run(
    npm,
    [
      'exec',
      '--yes',
      '--',
      specifier,
      'create',
      slug,
      '--template',
      'basic',
      '--with-migration-ui',
      '--package-manager',
      'npm',
      '--yes',
      '--no-install',
    ],
    { cwd: root },
  );

  const { scripts } = readJson(path.join(cwd, 'package.json'));
  for (const name of ['release', 'doctor', 'verify', 'fuzz']) {
    if (!scripts?.[`migration:${name}`]?.split(/\s+/u).includes(specifier)) {
      throw new Error(`Expected migration:${name} to pin ${specifier}.`);
    }
  }
  run(npm, ['install', '--no-audit', '--no-fund'], { cwd });
  addMigrationReleaseAttribute(cwd);
  for (const args of [
    ['migration:release', '--', '--migration-version', 'v2'],
    ['migration:doctor'],
    ['migration:verify'],
    ['migration:fuzz', '--', '--seed', '1'],
    ['check:code'],
  ]) {
    run(npm, ['run', ...args], { cwd });
  }
  runGeneratedProjectBuild(cwd, 'npm');
  console.log(`Verified the published ${specifier} migration from v1 to v2.`);
});
