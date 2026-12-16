import { describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import type { CreateBlockTemplate } from '../src/create-block.cjs';
import { packageRoot } from './cli-package-test-helpers';

const loadTemplate = createRequire(import.meta.url);
const template: CreateBlockTemplate = loadTemplate(packageRoot);
const { defaultValues: defaults } = template;
const view = {
  namespace: 'acme-notices',
  plugin: true,
  requiresPHP: defaults.requiresPHP,
  slug: 'team-news',
  textdomain: 'team-notices',
  typescript: defaults.typescript,
};

describe('wp-typia as an external create-block template', () => {
  test('applies the npm tool fixes before create-block installs dependencies', () => {
    const selector = defaults.npmDevDependencies.find((spec) =>
      spec.startsWith('@wordpress/scripts@'),
    );
    expect(selector).toBe('@wordpress/scripts@^35.0.0');
    expect(defaults.customPackageJSON).toMatchObject({
      overrides: {
        '@wordpress/scripts@^35.0.0': { 'markdownlint-cli': '0.50.1' },
        sockjs: { 'websocket-driver@^0.7.4': '^0.8.3' },
        'npm-packlist@3.0.0': { 'glob@^7.1.6': '^14.0.6' },
        svgo: { 'css-what@^6.1.0': '^8.1.0' },
      },
    });
  });

  test('loads both template trees relative to the installed CLI', () => {
    const root = path.join(packageRoot, 'dist/create-block');
    expect(template.pluginTemplatesPath).toBe(path.join(root, 'plugin'));
    const readme = fs.readFileSync(path.join(root, 'plugin/README.md.mustache'), 'utf8');
    expect(readme).toContain('npm run migration:doctor -- --strict');
    expect(readme).toContain('npm run migration:verify -- --deprecations --strict');
    expect(template.blockTemplatesPath).toBe(path.join(root, 'block'));
    for (const file of [
      'block/index.ts',
      'block/types.ts',
      'block/edit.tsx',
      'block/save.tsx',
      'block/migrations/generated/deprecated.ts',
      'plugin/.gitignore',
      'plugin/{{slugKebabCase}}.php',
      'plugin/scripts/sync-project.ts',
      'plugin/scripts/tsconfig.sync.json',
      'plugin/scripts/sync-types-to-block-json.ts',
      'plugin/webpack.config.js',
    ]) {
      expect(fs.existsSync(path.join(root, file + '.mustache'))).toBe(true);
    }
  });

  test('pins the local migration CLI and uses the shared toolchain', () => {
    const manifest = JSON.parse(
      fs.readFileSync(path.join(packageRoot, 'package.json'), 'utf8'),
    );
    const { npmDependencies: deps, npmDevDependencies: dev } = defaults;
    expect(dev).toContain(`wp-typia@${manifest.version}`);
    expect(dev).toContain(`ttsc@${manifest.devDependencies.ttsc}`);
    expect(deps.join(' ')).toContain('@wordpress/block-editor@');
    expect([...deps, ...dev].join(' ')).not.toMatch(/workspace:|file:|\{\{/u);
    expect(defaults.customScripts.sync).toBe(
      'ttsx --project scripts/tsconfig.sync.json scripts/sync-project.ts',
    );
    expect(defaults.customScripts.build).toContain('npm run migration:init');
    expect(defaults.customScripts['migration:release']).toBe(
      'wp-typia migrate release',
    );
  });

  test('keeps the block namespace and text domain independent', () => {
    expect(defaults.transformer(view)).toMatchObject({
      slugKebabCase: 'team-news',
      phpPrefix: 'wp_typia_acme_notices_team_news',
      textDomain: 'team-notices',
      requiresPhp: '8.0',
      pascalCase: 'Block',
    });
    expect(defaults.folderName).toBe('src');
    expect(defaults.supports.align).toEqual(['wide', 'full']);
  });

  test('rejects incomplete plugins and invalid identifiers before writing', () => {
    for (const override of [
      { plugin: false },
      { typescript: false },
      { slug: '../shared' },
      { namespace: 'acme/other' },
      { textdomain: "a'quote" },
    ]) {
      expect(() => defaults.transformer({ ...view, ...override })).toThrow();
    }
  });
});
