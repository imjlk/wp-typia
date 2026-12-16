import type { GeneratedPackageJson } from '../shared/package-json-types.js';
import type { PackageManagerId } from '../shared/package-managers.js';

// Keep these dependency selectors in sync with the workspace manifest.
const WORDPRESS_TOOL_OVERRIDES = [
  ['@jest/reporters', null, 'glob@^13.0.6', '^14.0.6'],
  ['@php-wasm/node', null, 'ws@8.21.0', '8.23.1'],
  ['@php-wasm/xdebug-bridge', null, 'ws@8.21.0', '8.23.1'],
  ['@wordpress/components', null, 'uuid@^9.0.1', '11.1.1'],
  ['@wordpress/scripts', '35.0.0', 'markdownlint-cli', '0.50.1'],
  ['@wordpress/theme', '0.17.0', 'esbuild', '^0.28.1'],
  ['@wp-playground/cli', null, 'express@4.22.2', '4.22.3'],
  ['@wp-playground/storage', null, 'isomorphic-git@1.37.6', '1.38.8'],
  ['copy-webpack-plugin', '10.2.4', 'serialize-javascript', '^7.1.4'],
  ['css-select', null, 'css-what@^6.1.0', '^8.1.0'],
  ['css-select', null, 'css-what@^7.0.0', '^8.1.0'],
  ['jest-config', null, 'glob@^13.0.6', '^14.0.6'],
  ['jest-runtime', null, 'glob@^13.0.6', '^14.0.6'],
  ['micromark-extension-math', null, 'katex@^0.16.0', '^0.18.2'],
  // wp-scripts plugin-zip calls npm-packlist.sync, which uses glob.sync.
  ['npm-packlist', '3.0.0', 'glob@^7.1.6', '^14.0.6'],
  ['rimraf', null, 'glob@^10.3.7', '^14.0.6'],
  ['sockjs', null, 'uuid@^8.3.2', '11.1.1'],
  ['sockjs', null, 'websocket-driver@^0.7.4', '^0.8.3'],
  ['svgo', null, 'css-what@^6.1.0', '^8.1.0'],
  ['svgo', null, 'css-what@^7.0.0', '^8.1.0'],
  ['test-exclude', null, 'glob@^10.4.1', '^14.0.6'],
  ['test-exclude', null, 'minimatch@^10.2.2', '^11.0.8'],
] as const;

/** Apply the same scoped selectors to first-party scaffolds and the packaged create-block template. */
export function applyWordPressToolOverrides(
  manifest: GeneratedPackageJson,
  manager: PackageManagerId,
): void {
  for (const [parent, version, child, replacement] of WORDPRESS_TOOL_OVERRIDES) {
    // npm requires direct dependency selectors to match the declared range.
    const range =
      manager === 'npm' && version
        ? (manifest.devDependencies?.[parent] ?? version)
        : version;
    const protocol = manager === 'yarn' ? 'npm:' : '';
    const selector = range ? `${parent}@${protocol}${range}` : parent;
    if (manager === 'yarn') {
      manifest.resolutions ??= {};
      manifest.resolutions[`${selector}/${child}`] ??= replacement;
    } else if (manager === 'pnpm') {
      manifest.pnpm ??= {};
      manifest.pnpm.overrides ??= {};
      manifest.pnpm.overrides[`${selector}>${child}`] ??= replacement;
    } else {
      manifest.overrides ??= {};
      const children = manifest.overrides[selector] ??= {};
      if (typeof children === 'object') {
        children[child] ??= replacement;
      }
    }
  }
}
