import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { getNpmCommand } from '../publish-package-utils.mjs';
import { smokeWordPressLint } from './wordpress-lint-smoke.mts';

/** Ask the official generator to consume the installed tarball via require(). */
export function smokeCreateBlockTemplate(
  cliDir: string,
  version: string,
  install: (directory: string) => void,
  env: NodeJS.ProcessEnv,
) {
  const npm = getNpmCommand();
  const slug = 'typed-notice';
  const cwd = path.join(cliDir, slug);
  // Defer the install so every wp-typia package comes from the candidate tarballs.
  execFileSync(
    npm,
    [
      'exec',
      '--yes',
      '--package=@wordpress/create-block@5.3.0',
      '--',
      'wp-create-block',
      slug,
      '--template',
      path.join(cliDir, 'node_modules/wp-typia'),
      '--namespace',
      'smoke-space',
      '--textdomain',
      'notices',
      '--no-wp-scripts',
    ],
    { cwd: cliDir, env, stdio: 'inherit' },
  );
  const read = (file: string) => fs.readFileSync(path.join(cwd, file), 'utf8');
  const manifest = JSON.parse(read('package.json'));
  assert.equal(manifest.devDependencies['wp-typia'], version);
  assert.match(read('src/edit.tsx'), /'notices'/u);
  assert.match(read('typed-notice.php'), /wp_typia_smoke_space_typed_notice/u);
  assert.match(read('.gitignore'), /node_modules/u);
  install(cwd);
  for (const script of ['format', 'build', 'migration:doctor']) {
    execFileSync(npm, ['run', script], { cwd, env, stdio: 'inherit' });
  }
  smokeWordPressLint(cwd, 'notices', env);
  execFileSync(npm, ['run', 'check:code'], { cwd, env, stdio: 'inherit' });
  const metadata = JSON.parse(read('build/block.json'));
  assert.equal(metadata.name, 'smoke-space/typed-notice');
  assert.equal(metadata.textdomain, 'notices');
  assert.equal(metadata.attributes.isVisible.default, true);
  assert.deepEqual(metadata.supports.align, ['wide', 'full']);
  assert.equal(fs.existsSync(path.join(cwd, 'build/migrations')), false);
  assert.match(read('src/migrations/versions/v1/save.tsx'), /isVisible/u);
  assert.ok(read('build/index.js').length > 0);
}
