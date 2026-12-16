const path: typeof import('node:path') = require('node:path');

declare const BLOCK_DEPENDENCIES: string[];
declare const BLOCK_DEV_DEPENDENCIES: string[];
declare const BLOCK_TOOL_OVERRIDES: Record<string, Record<string, string>>;

interface View {
  namespace: string;
  plugin: boolean;
  requiresPHP: string;
  slug: string;
  textdomain: string;
  typescript: boolean;
}

// create-block loads its template with require() before it writes the files.
const template = {
  pluginTemplatesPath: path.join(module.path, 'create-block/plugin'),
  blockTemplatesPath: path.join(module.path, 'create-block/block'),
  defaultValues: {
    slug: 'typed-notice',
    title: 'Typed Notice',
    description: 'A WordPress block with TypeScript attributes and migration tests.',
    dashicon: 'megaphone',
    requiresAtLeast: '6.9',
    requiresPHP: '8.0',
    testedUpTo: '7.2',
    typescript: true,
    folderName: 'src',
    editorStyle: null,
    style: null,
    attributes: {
      content: { type: 'string', default: '' },
      isVisible: { type: 'boolean', default: true },
    },
    supports: { html: false, align: ['wide', 'full'] },
    npmDependencies: BLOCK_DEPENDENCIES,
    npmDevDependencies: BLOCK_DEV_DEPENDENCIES,
    customPackageJSON: {
      engines: { node: '>=24.0.0' },
      files: ['build', '*.php', 'README.md'],
      overrides: BLOCK_TOOL_OVERRIDES,
    },
    customScripts: {
      postinstall: 'node scripts/apply-ttsc-lint-compat.mjs',
      sync: 'ttsx --project scripts/tsconfig.sync.json scripts/sync-project.ts',
      'sync-types': 'ttsx scripts/sync-types-to-block-json.ts',
      'check:code': 'npm run sync -- --check && ttsc check --noEmit',
      format: 'ttsc format --singleThreaded',
      typecheck: 'ttsc --noEmit',
      'plugin-zip': 'wp-scripts plugin-zip',
      build: 'npm run sync && npm run migration:init && wp-scripts build',
      start: 'npm run sync && npm run migration:init && wp-scripts start',
      'migration:init': 'wp-typia migrate init --current-migration-version v1',
      'migration:snapshot': 'wp-typia migrate snapshot',
      'migration:diff': 'wp-typia migrate diff',
      'migration:release': 'wp-typia migrate release',
      'migration:scaffold': 'wp-typia migrate scaffold',
      'migration:doctor': 'wp-typia migrate doctor --all',
      'migration:fixtures': 'wp-typia migrate fixtures --all',
      'migration:verify': 'wp-typia migrate verify --all',
      'migration:fuzz': 'wp-typia migrate fuzz --all',
    },
    transformer(view: View) {
      if (!view.plugin || !view.typescript) {
        throw new Error(
          'The wp-typia template creates a TypeScript plugin. Omit --no-plugin and --no-typescript.',
        );
      }
      for (const value of [view.namespace, view.slug, view.textdomain]) {
        if (!/^[a-z0-9][a-z0-9-]*$/u.test(value)) {
          throw new Error(
            'Use a lowercase block name, namespace and text domain with letters, digits and hyphens.',
          );
        }
      }
      return {
        ...view,
        pascalCase: 'Block',
        phpPrefix: 'wp_typia_' + (view.namespace + '_' + view.slug).replace(/-/gu, '_'),
        requiresPhp: view.requiresPHP,
        slugKebabCase: view.slug,
        textDomain: view.textdomain,
      };
    },
  },
};

export type CreateBlockTemplate = typeof template;
module.exports = template;
