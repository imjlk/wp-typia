import type { ITtscLintConfig } from '@ttsc/lint';
import { describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';

import plugin, {
  compatibilityManifest,
  configs,
  presetCompatibility,
  ruleNames,
} from '../src/index.js';

describe('@wp-typia/ttsc-lint-plugin-wp contracts', () => {
  test('exports an absolute contributor source with no private Go module', () => {
    const packageJson = JSON.parse(
      fs.readFileSync(path.resolve(import.meta.dirname, '../package.json'), 'utf8'),
    ) as {
      dependencies?: Record<string, string>;
      peerDependencies?: Record<string, string>;
      version: string;
    };
    expect(plugin.meta).toMatchObject({
      name: '@wp-typia/ttsc-lint-plugin-wp',
      namespace: 'wordpress',
    });
    expect(plugin.rules).toEqual(ruleNames);
    expect(plugin.meta?.version).toBe(packageJson.version);
    expect(packageJson.dependencies).toBeUndefined();
    expect(packageJson.peerDependencies).toEqual({
      '@ttsc/lint': compatibilityManifest.ttscRange,
      ttsc: compatibilityManifest.ttscRange,
    });
    expect(fs.statSync(plugin.source).isDirectory()).toBe(true);
    expect(fs.existsSync(`${plugin.source}/go.mod`)).toBe(false);
  });

  test('keeps preset coverage explicit', () => {
    expect(Object.keys(configs)).toEqual([
      'custom',
      'i18n',
      'recommended',
      'wpScriptsRecommended',
    ]);
    expect(Object.values(presetCompatibility)).toEqual([
      {
        coverage: 'partial',
        upstream: '@wordpress/eslint-plugin/custom',
      },
      {
        coverage: 'full',
        upstream: '@wordpress/eslint-plugin/i18n',
      },
      {
        coverage: 'partial',
        upstream: '@wordpress/eslint-plugin/recommended',
      },
      {
        coverage: 'partial',
        upstream: '@wordpress/eslint-plugin/recommended',
      },
    ]);
    expect(configs.wpScriptsRecommended.plugins).toEqual({ wordpress: plugin });
    expect(fs.existsSync(configs.wpScriptsRecommended.extends)).toBe(true);
    expect(
      configs.recommended.rules['wordpress/no-unused-vars-before-return'],
    ).toEqual(['error', { excludePattern: '^use' }]);
  });

  test('publishes an immutable upstream inventory baseline', () => {
    expect(compatibilityManifest.schemaVersion).toBe(2);
    expect(compatibilityManifest.upstream).toEqual({
      integrity:
        'sha512-yH14bWFDVxe8WvbGlAP/3MQMg2O6NyyAcnZQANofCRmAQ/P0ZEqzXUfrOUJcCB/J192j6Zo4D4pX0/eG2o1Gcg==',
      package: '@wordpress/eslint-plugin',
      version: '29.0.0',
    });
    expect(compatibilityManifest.wordpressRules).toHaveLength(36);
    expect(
      compatibilityManifest.wordpressRules.filter(
        ({ kind }) => kind === 'contributor',
      ),
    ).toHaveLength(36);
    expect(
      compatibilityManifest.compiledPresets.recommended.supportedRules,
    ).toHaveLength(146);
    expect(
      compatibilityManifest.compiledPresets.recommended.partialRules,
    ).toEqual([
      'array-callback-return',
      'import/no-duplicates',
      'react/no-deprecated',
      'react/no-unknown-property',
      'react/require-render-return',
    ]);
    expect(
      compatibilityManifest.compiledPresets.recommended.unsupportedRules,
    ).toHaveLength(51);
    expect(
      compatibilityManifest.compiledPresets.recommended.optionDowngrades,
    ).toHaveLength(10);
    expect(
      compatibilityManifest.compiledPresets.recommended.behaviorDowngrades,
    ).toHaveLength(1);
    expect(
      compatibilityManifest.compiledPresets.recommended.sourceEntryCount,
    ).toBe(17);
    expect(
      compatibilityManifest.compiledPresets.recommended.unsupportedRules.filter(
        (name) => name.startsWith('@wordpress/'),
      ),
    ).toEqual([]);
    expect(
      compatibilityManifest.compatibility.find(
        ({ source }) => source === 'react-hooks/exhaustive-deps',
      ),
    ).toEqual({
      kind: 'contributor',
      source: 'react-hooks/exhaustive-deps',
      target: 'wordpress/exhaustive-deps',
    });
    expect(
      compatibilityManifest.compatibility.find(
        ({ source }) => source === 'react-hooks/rules-of-hooks',
      ),
    ).toEqual({
      kind: 'mapped',
      source: 'react-hooks/rules-of-hooks',
      target: 'react/rules-of-hooks',
    });
  });
});

const typedConfig = {
  plugins: { wordpress: plugin },
  rules: {
    'wordpress/exhaustive-deps': ['warn', { additionalHooks: '^useSelect$' }],
    'wordpress/i18n-ellipsis': 'error',
    'wordpress/migration-conversions': 'error',
    'wordpress/i18n-plural-placeholder': 'error',
    'wordpress/use-recommended-components': [
      'error',
      { allowUseWithCaution: true },
    ],
    'wordpress/i18n-text-domain': [
      'error',
      { allowedTextDomain: ['my-plugin'] },
    ],
    'wordpress/no-unsafe-wp-apis': [
      'warning',
      { '@wordpress/components': ['__unstableAllowed'] },
    ],
    'wordpress/no-unsafe-render-order': ['error', { checkLocalImports: true }],
    'wordpress/no-unused-vars-before-return': [
      'error',
      { excludePattern: '^use' },
    ],
    'wordpress/valid-sprintf': 'error',
  },
} satisfies ITtscLintConfig;

void typedConfig;

const invalidTextDomainConfig = {
  rules: {
    'wordpress/i18n-text-domain': [
      'error',
      {
        // @ts-expect-error -- contributor augmentation rejects non-string domains.
        allowedTextDomain: 42,
      },
    ],
  },
} satisfies ITtscLintConfig;

void invalidTextDomainConfig;

const invalidOptionlessConfig = {
  rules: {
    // @ts-expect-error -- use-recommended-components accepts a boolean flag.
    'wordpress/use-recommended-components': ['error', { allowUseWithCaution: 1 }],
    // @ts-expect-error -- optionless contributor rules reject payloads.
    'wordpress/i18n-ellipsis': ['error', { replacement: '...' }],
  },
} satisfies ITtscLintConfig;

void invalidOptionlessConfig;
