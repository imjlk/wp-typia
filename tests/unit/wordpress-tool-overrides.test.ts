import { expect, test } from 'bun:test';
import type { GeneratedPackageJson } from '../../packages/wp-typia-project-tools/src/runtime/shared/package-json-types';
import { applyWordPressToolOverrides } from '../../packages/wp-typia-project-tools/src/runtime/templates/wordpress-tool-overrides';

test('npm keeps the declared scripts range and existing project overrides', () => {
  const manifest: GeneratedPackageJson = {
    devDependencies: { '@wordpress/scripts': '^35.0.0' },
    overrides: {
      svgo: '3.3.5',
      sockjs: { 'websocket-driver@^0.7.4': '0.8.3' },
      'other-tool': '2.0.0',
    },
  };
  applyWordPressToolOverrides(manifest, 'npm');
  expect(manifest.overrides).toMatchObject({
    '@wordpress/scripts@^35.0.0': { 'markdownlint-cli': '0.50.1' },
    'npm-packlist@3.0.0': { 'glob@^7.1.6': '^14.0.6' },
    sockjs: { 'uuid@^8.3.2': '11.1.1', 'websocket-driver@^0.7.4': '0.8.3' },
    svgo: '3.3.5',
    'other-tool': '2.0.0',
  });
  expect(manifest.overrides?.['@wordpress/scripts@35.0.0']).toBeUndefined();
  expect(manifest.overrides?.glob).toBeUndefined();
  expect(manifest.overrides?.['css-what']).toBeUndefined();
});

test('each manager scopes transitive fixes without replacing custom resolutions', () => {
  const bun: GeneratedPackageJson = {};
  applyWordPressToolOverrides(bun, 'bun');
  expect(bun.overrides?.['@wordpress/scripts@35.0.0']).toEqual({
    'markdownlint-cli': '0.50.1',
  });

  const pnpm: GeneratedPackageJson = {
    pnpm: { overrides: { 'css-select>css-what@^6.1.0': '8.1.0' } },
  };
  applyWordPressToolOverrides(pnpm, 'pnpm');
  expect(pnpm.pnpm?.overrides).toMatchObject({
    'css-select>css-what@^6.1.0': '8.1.0',
    'css-select>css-what@^7.0.0': '^8.1.0',
    'npm-packlist@3.0.0>glob@^7.1.6': '^14.0.6',
  });

  const yarn: GeneratedPackageJson = {
    resolutions: { 'svgo/css-what@^7.0.0': '8.1.0' },
  };
  applyWordPressToolOverrides(yarn, 'yarn');
  expect(yarn.resolutions).toMatchObject({
    'svgo/css-what@^7.0.0': '8.1.0',
    'svgo/css-what@^6.1.0': '^8.1.0',
    'npm-packlist@npm:3.0.0/glob@^7.1.6': '^14.0.6',
  });
});
