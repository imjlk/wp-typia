import { satteri } from '@astrojs/markdown-satteri';
import starlight from '@astrojs/starlight';
import { defineConfig } from 'astro/config';
import { createStarlightTypeDocPlugin } from 'starlight-typedoc';

import typedocPublicConfig from '../../typedoc.public.json' with { type: 'json' };
import { docsLinks } from './markdown-links.mjs';

const base = '/wp-typia';
const preview = `https://imjlk.github.io${base}/social-preview.png`;
const previewAlt =
  'wp-typia keeps a saved false value when isVisible is renamed to show.';

const {
  $schema: _schema,
  entryPoints,
  tsconfig,
  ...typeDoc
} = typedocPublicConfig;

const internalEntryPoints = [
  'packages/wp-typia-api-client/src/internal/runtime-primitives.ts',
];

const advancedEntryPoints = [
  'packages/wp-typia-block-runtime/src/identifiers.ts',
  'packages/wp-typia-block-runtime/src/inspector.ts',
  'packages/wp-typia-block-runtime/src/json-utils.ts',
  'packages/wp-typia-block-runtime/src/metadata-analysis.ts',
  'packages/wp-typia-block-runtime/src/metadata-model.ts',
  'packages/wp-typia-block-runtime/src/metadata-parser.ts',
  'packages/wp-typia-block-runtime/src/metadata-php-render.ts',
  'packages/wp-typia-block-runtime/src/metadata-projection.ts',
];

const coreEntryPoints = entryPoints.filter(
  (entryPoint) =>
    !advancedEntryPoints.includes(entryPoint) &&
    !internalEntryPoints.includes(entryPoint),
);

const toResolvedEntryPoints = (points) =>
  points.map((entryPoint) => `../../${entryPoint}`);

const [coreTypeDocPlugin, coreTypeDocSidebarGroup] =
  createStarlightTypeDocPlugin();
const [advancedTypeDocPlugin, advancedTypeDocSidebarGroup] =
  createStarlightTypeDocPlugin();
const [internalTypeDocPlugin, internalTypeDocSidebarGroup] =
  createStarlightTypeDocPlugin();

const sharedTypeDocOptions = {
  tsconfig: `../../${tsconfig}`,
  typeDoc,
};

export default defineConfig({
  site: 'https://imjlk.github.io',
  base,
  markdown: {
    processor: satteri({ mdastPlugins: [docsLinks(base)] }),
  },
  integrations: [
    starlight({
      title: 'wp-typia',
      description:
        'Generate WordPress block deprecations and migration tests from TypeScript.',
      head: [
        { tag: 'meta', attrs: { property: 'og:image', content: preview } },
        { tag: 'meta', attrs: { property: 'og:image:width', content: '1280' } },
        { tag: 'meta', attrs: { property: 'og:image:height', content: '640' } },
        {
          tag: 'meta',
          attrs: { property: 'og:image:alt', content: previewAlt },
        },
        { tag: 'meta', attrs: { name: 'twitter:image', content: preview } },
        {
          tag: 'meta',
          attrs: { name: 'twitter:image:alt', content: previewAlt },
        },
      ],
      disable404Route: true,
      editLink: {
        baseUrl: 'https://github.com/imjlk/wp-typia/edit/main/apps/docs/',
      },
      social: [
        {
          icon: 'github',
          label: 'GitHub',
          href: 'https://github.com/imjlk/wp-typia',
        },
      ],
      plugins: [
        coreTypeDocPlugin({
          entryPoints: toResolvedEntryPoints(coreEntryPoints),
          output: 'api',
          sidebar: {
            label: 'Core API',
          },
          ...sharedTypeDocOptions,
        }),
        advancedTypeDocPlugin({
          entryPoints: toResolvedEntryPoints(advancedEntryPoints),
          output: 'api/advanced',
          sidebar: {
            label: 'Advanced Helpers',
          },
          ...sharedTypeDocOptions,
        }),
        internalTypeDocPlugin({
          entryPoints: toResolvedEntryPoints(internalEntryPoints),
          output: 'api/internal',
          sidebar: {
            label: 'Internal APIs',
          },
          ...sharedTypeDocOptions,
        }),
      ],
      sidebar: [
        {
          label: 'Start Here',
          items: [
            { label: 'Overview', link: '/' },
            { label: 'Check saved posts', link: '/guides/check-saved-posts/' },
            {
              label: 'Migrate a block',
              link: '/tutorials/migration-tutorial/',
            },
            {
              label: 'Build a block',
              link: '/tutorials/basic-block-tutorial/',
            },
            { label: 'Adopt create-block', link: '/guides/create-block/' },
            { label: 'API Overview', link: '/reference/api/' },
          ],
        },
        {
          label: 'Guides',
          items: [
            { label: 'Architecture Guide', link: '/guides/architecture/' },
            { label: 'Interactivity Guide', link: '/guides/interactivity/' },
            { label: 'WordPress Lint', link: '/guides/wordpress-lint/' },
            { label: 'Migration Guide', link: '/guides/migrations/' },
            { label: 'Playground Examples', link: '/guides/playground/' },
            { label: 'Migration FAQ', link: '/guides/migration-faq/' },
            {
              label: 'Recover Block Width',
              link: '/guides/recover-block-width/',
            },
            { label: 'Choose a Template', link: '/guides/templates/' },
            {
              label: 'Retrofit an Existing Project',
              link: '/guides/retrofit-init/',
            },
            {
              label: 'Nesting Contracts Guide',
              link: '/guides/nesting-contracts/',
            },
            { label: 'Union Support Guide', link: '/guides/union-support/' },
          ],
        },
        {
          label: 'Architecture',
          items: [
            {
              label: 'Block Generator Architecture',
              link: '/architecture/block-generator-architecture/',
            },
            {
              label: 'Block Generator Service',
              link: '/architecture/block-generator-service/',
            },
            {
              label: 'Block Generator Tool Contract',
              link: '/architecture/block-generator-tool-contract/',
            },
            {
              label: 'External Template Layers',
              link: '/architecture/external-template-layer-composition/',
            },
            {
              label: 'Runtime Import Policy',
              link: '/architecture/runtime-import-policy/',
            },
            {
              label: 'Runtime Surface',
              link: '/architecture/runtime-surface/',
            },
          ],
        },
        {
          label: 'Reference',
          items: [
            { label: 'Compatibility', link: '/reference/compatibility/' },
            {
              label: 'CLI Reference',
              link: '/reference/cli/',
            },
            { label: 'MCP Tools', link: '/reference/mcp-tools/' },
            {
              label: 'DataViews Compatibility',
              link: '/reference/dataviews/',
            },
            {
              label: 'Error Export Contracts',
              link: '/reference/error-export-contracts/',
            },
            {
              label: 'WordPress AI Projections',
              link: '/reference/wordpress-ai-projections/',
            },
            {
              label: 'Typia LLM Evaluation',
              link: '/reference/typia-llm-evaluation/',
            },
          ],
        },
        {
          label: 'Tutorials',
          items: [
            {
              label: 'Basic Block Tutorial',
              link: '/tutorials/basic-block-tutorial/',
            },
            {
              label: 'Compound Block Tutorial',
              link: '/tutorials/compound-block-tutorial/',
            },
            {
              label: 'Persistence Block Tutorial',
              link: '/tutorials/persistence-block-tutorial/',
            },
            {
              label: 'Migration Tutorial',
              link: '/tutorials/migration-tutorial/',
            },
          ],
        },
        {
          label: 'API Reference',
          items: [
            coreTypeDocSidebarGroup,
            advancedTypeDocSidebarGroup,
            internalTypeDocSidebarGroup,
          ],
        },
        {
          label: 'Maintainers',
          items: [
            {
              label: 'Gunshi Runtime Contract',
              link: '/maintainers/gunshi-runtime-contract/',
            },
            {
              label: 'Gunshi Dispatch RFC',
              link: '/maintainers/gunshi-dispatch-rfc/',
            },
            {
              label: 'Core Data Adapter Boundary',
              link: '/maintainers/core-data-adapter-boundary/',
            },
            {
              label: 'Formatting Toolchain Policy',
              link: '/maintainers/formatting-toolchain-policy/',
            },
            {
              label: 'Maintenance Automation Policy',
              link: '/maintainers/maintenance-automation-policy/',
            },
            {
              label: 'Package Graduation',
              link: '/maintainers/package-graduation/',
            },
            {
              label: 'Package Manifest Policy',
              link: '/maintainers/package-manifest-policy/',
            },
            {
              label: 'TypeScript Strictness Policy',
              link: '/maintainers/typescript-strictness-policy/',
            },
            {
              label: 'Typed Migration Conversions RFC',
              link: '/maintainers/typed-migration-conversions-rfc/',
            },
          ],
        },
      ],
    }),
  ],
});
