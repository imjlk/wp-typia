import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { getNpmCommand } from '../publish-package-utils.mjs';
import { smokeWordPressLint } from './wordpress-lint-smoke.mts';

/** Verify that the SVG optimizer bundled with the installed scripts still matches CSS selectors. */
function checkSvgSelectors(cwd: string) {
  const project = createRequire(path.join(cwd, 'package.json'));
  const scripts = createRequire(
    project.resolve('@wordpress/scripts/package.json'),
  );
  const loader = createRequire(scripts.resolve('@svgr/webpack'));
  const plugin = createRequire(loader.resolve('@svgr/plugin-svgo'));
  const { optimize } = plugin('svgo');
  const svg = '<svg><g><path class="mark" fill="red"/><path fill="blue"/></g></svg>';
  const result = optimize(svg, {
    plugins: [
      {
        name: 'removeAttributesBySelector',
        params: { selector: 'g > path.mark', attributes: 'fill' },
      },
    ],
  });
  assert.match(result.data, /class="mark"/u);
  assert.doesNotMatch(result.data, /fill="red"/u);
  assert.match(result.data, /fill="blue"/u);
}

/** Ask the official generator to consume the installed tarball via require(). */
export function smokeCreateBlockTemplate(
  cliDir: string,
  version: string,
  basicOverrides: Record<string, unknown>,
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
  assert.ok(basicOverrides.sockjs);
  assert.deepEqual(manifest.overrides, basicOverrides);
  assert.match(read('src/edit.tsx'), /'notices'/u);
  assert.match(read('typed-notice.php'), /wp_typia_smoke_space_typed_notice/u);
  assert.match(read('.gitignore'), /node_modules/u);
  assert.equal(manifest.wpTypiaTemplate, 'create-block-template');
  assert.deepEqual(manifest.files, [
    'build/!(migrations)',
    'build/migrations/!(versions)',
    'typed-notice.php',
  ]);
  assert.equal(read('CLAUDE.md'), '@AGENTS.md\n');
  assert.match(read('AGENTS.md'), /npx wp-typia doctor/u);
  // The packed install points wp-typia dependencies at file: tarballs, but
  // doctor validates the declared version ranges users actually receive.
  const declaredManifest = read('package.json');
  install(cwd);
  checkSvgSelectors(cwd);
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

  // plugin-zip reads the files patterns through npm-packlist's synchronous API.
  execFileSync(npm, ['run', 'plugin-zip'], { cwd, env, stdio: 'inherit' });
  const bin = path.join(cliDir, 'node_modules/wp-typia/bin/wp-typia.js');
  const preview = execFileSync(
    process.execPath,
    [bin, 'playground', '--format', 'json'],
    {
      cwd,
      env,
      encoding: 'utf8',
    },
  );
  assert.equal(JSON.parse(preview).data.block, metadata.name);

  // Doctor applies the create-block template contract instead of reporting
  // CLI scaffold files the template never generates.
  // Environment rows depend on the runner, so only project rows must pass.
  const installedManifestText = read('package.json');
  fs.writeFileSync(path.join(cwd, 'package.json'), declaredManifest);
  const doctorRun = spawnSync(
    process.execPath,
    [bin, 'doctor', '--format', 'json'],
    { cwd, env, encoding: 'utf8' },
  );
  fs.writeFileSync(path.join(cwd, 'package.json'), installedManifestText);
  const doctor = JSON.parse(doctorRun.stdout) as {
    checks: { label: string; scope?: string; status: string }[];
  };
  const projectChecks = doctor.checks.filter(
    (check) => check.scope === 'workspace',
  );
  assert.ok(projectChecks.length > 0);
  assert.deepEqual(
    projectChecks.filter((check) => check.status !== 'pass'),
    [],
  );
}
