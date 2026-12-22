import { expect, test } from 'bun:test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { requiredMigrationPlugins } from '../helpers/migration-plugins';
import { buildBlockCssClassName } from '../../packages/wp-typia-project-tools/src/runtime/templates/scaffold-identifiers';

const repoRoot = path.resolve(import.meta.dir, '../..');

test('the tutorial includes both editor paths and the default scaffold classes', () => {
  const guide = fs.readFileSync(
    path.join(
      repoRoot,
      'apps/docs/src/content/docs/tutorials/migration-tutorial.md',
    ),
    'utf8',
  );
  const snippet = guide.match(/```html\n([\s\S]*?)\n```/u)?.[1] ?? '';
  const notices = snippet.split('\n\n');
  const css = buildBlockCssClassName('my-block', 'my-block');
  expect(notices).toHaveLength(2);
  expect(notices[0]).toContain('"isVisible":false');
  expect(notices[0]).toContain(`wp-block-my-block-my-block ${css} is-hidden"`);
  expect(notices[1]).toContain('"schemaVersion":3');
  expect(notices[1]).toContain(`wp-block-my-block-my-block ${css}"`);
  const saved = JSON.parse(
    notices[1].match(/my-block (\{.*\}) -->/u)?.[1] ?? '{}',
  );
  const examples = [...guide.matchAll(/```json\n([\s\S]*?)\n```/gu)].map(
    ([, json]) => JSON.parse(json),
  );
  expect(examples).toContainEqual({
    name: 'visible notice saved in v1',
    input: saved,
    expected: { schemaRevision: saved.schemaVersion },
  });
  for (const notice of notices) {
    expect(notice).toContain('<!-- wp:my-block/my-block ');
    expect(notice).toContain(`class="${css}__content"`);
  }
});

test('the editor gate activates this build’s migration plugins on a cached wp-env home', () => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'wp-typia-mounts-'));
  try {
    expect(requiredMigrationPlugins(cwd, false)).toEqual([]);
    expect(() => requiredMigrationPlugins(cwd, true)).toThrow(
      'Missing migration plugin mounts',
    );
    const plugins = [
      './examples/my-typia-block',
      './.e2e/migration-fixture',
      './.e2e/migration-compound',
      './.e2e/migration-fixture',
      './.e2e/migration-invalid/other',
    ];
    const file = path.join(cwd, '.wp-env.test.override.json');
    fs.writeFileSync(file, JSON.stringify({ plugins }));
    expect(requiredMigrationPlugins(cwd, true)).toEqual([
      'migration-fixture',
      'migration-compound',
    ]);
    plugins.push('./.e2e\\migration-dynamic');
    fs.writeFileSync(file, JSON.stringify({ plugins }));
    expect(requiredMigrationPlugins(cwd, true)).toEqual([
      'migration-fixture',
      'migration-compound',
      'migration-dynamic',
    ]);
    expect(requiredMigrationPlugins(cwd, false)).toEqual([]);
  } finally {
    fs.rmSync(cwd, { recursive: true, force: true });
  }
});

test('site links resolve Markdown files against the source document and keep anchors', async () => {
  const { docsLinks } = await import(
    new URL('../../apps/docs/markdown-links.mjs', import.meta.url).href
  );
  const plugin = docsLinks('/wp-typia');
  const docs = new URL('../../apps/docs/src/content/docs/', import.meta.url);
  const { link, definition } = plugin({ fileURL: new URL('guides/create-block.md', docs) });
  expect(link({ url: '../reference/cli.md#init' }).url).toBe('/wp-typia/reference/cli/#init');
  expect(link({ url: './migrations.md' }).url).toBe('/wp-typia/guides/migrations/');
  expect(definition({ url: '../index.md?lang=en#reference' }).url).toBe('/wp-typia/?lang=en#reference');
  for (
    const url of
    ['https://example.org/guide.md', '../../external.md', './image.png', '#intro']
  ) {
    expect(link({ url })).toBeUndefined();
  }
  expect(plugin({ fileURL: new URL('api/readme.md', docs) })).toBeUndefined();
});

test('Playground packages only the v2 block assets and opens the v1 draft', () => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'wp-typia-playground-'));
  try {
    const project = path.join(cwd, '.e2e', 'migration-fixture');
    const build = path.join(project, 'build');
    fs.mkdirSync(build, { recursive: true });
    const plugin = path.join(project, 'migration-fixture.php');
    const source = '<?php\n/**\n * Author:            Local Builder\n */\n';
    fs.writeFileSync(plugin, source);
    for (const file of [
      'index.js', 'index.asset.php', 'index.css', 'index-rtl.css',
      'style-index.css', 'style-index-rtl.css', 'unrelated.php',
    ]) {
      fs.writeFileSync(path.join(build, file), file);
    }
    fs.writeFileSync(path.join(build, 'block.json'), JSON.stringify({
      attributes: { show: { type: 'boolean' }, schemaRevision: { type: 'number' } },
      editorScript: 'file:./index.js',
      editorStyle: 'file:./index.css',
      name: 'wp-typia-e2e/migration-fixture',
    }));
    execFileSync('node', [
      path.join(repoRoot, 'scripts/build-migration-playground.mjs'),
    ], { cwd });
    const blueprint = JSON.parse(fs.readFileSync(
      path.join(cwd, '.e2e/playground/migration.json'),
      'utf8',
    ));
    const [install, draft] = blueprint.steps;
    expect(blueprint.login).toBe(true);
    expect(install.step).toBe('installPlugin');
    expect(install.options.activate).toBe(true);
    expect(install.pluginData.resource).toBe('literal:directory');
    const files = install.pluginData.files;
    expect(Object.keys(files).sort()).toEqual(['build', 'migration-fixture.php']);
    const { author } = JSON.parse(fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf8'));
    expect(files['migration-fixture.php']).toBe(source.replace('Local Builder', author));
    expect(fs.readFileSync(plugin, 'utf8')).toBe(source);
    expect(Object.keys(files.build)).not.toContain('unrelated.php');
    expect(files.build['index.js']).toBe('index.js');
    expect(JSON.parse(files.build['block.json']).editorScript).toEqual([
      'file:./index.js', 'file:./comparison.js',
    ]);
    expect(draft.step).toBe('runPHP');
    const page = new URL(blueprint.landingPage, 'https://example.org');
    expect(page.pathname).toBe('/wp-admin/post.php');
    expect(page.searchParams.get('action')).toBe('edit');
    expect(draft.code).toContain(`'import_id' => ${page.searchParams.get('post')}`);
    expect(draft.code).toContain('"isVisible":false,"schemaVersion":5');
    expect(draft.code).toContain('"before":[false,5]');
  } finally {
    fs.rmSync(cwd, { recursive: true, force: true });
  }
});
