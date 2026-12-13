import type { ITtscLintConfig } from '@ttsc/lint';

import { plugin } from './plugin.js';
import { wpScriptsBasePath, wpScriptsIgnores } from './wp-scripts-scopes.js';

const plugins = { wordpress: plugin } as const;

export const configs = {
  custom: {
    plugins,
    rules: {
      'wordpress/no-base-control-with-label-without-id': 'error',
      'wordpress/no-global-active-element': 'error',
      'wordpress/no-global-get-selection': 'error',
      'wordpress/no-setting-ds-tokens': 'error',
      'wordpress/no-unguarded-get-range-at': 'error',
      'wordpress/no-unknown-ds-tokens': 'error',
      'wordpress/no-unsafe-render-order': 'error',
      'wordpress/no-unsafe-wp-apis': 'error',
      'wordpress/no-unused-vars-before-return': 'error',
      'wordpress/no-wp-process-env': 'error',
    },
  },
  i18n: {
    plugins,
    rules: {
      'wordpress/i18n-ellipsis': 'error',
      'wordpress/i18n-hyphenated-range': 'error',
      'wordpress/i18n-no-collapsible-whitespace': 'error',
      'wordpress/i18n-no-flanking-whitespace': 'error',
      'wordpress/i18n-no-placeholders-only': 'error',
      'wordpress/i18n-no-variables': 'error',
      'wordpress/i18n-plural-placeholder': 'error',
      'wordpress/i18n-text-domain': 'error',
      'wordpress/i18n-translator-comments': 'error',
      'wordpress/valid-sprintf': 'error',
    },
  },
  recommended: {
    plugins,
    rules: {
      'wordpress/i18n-ellipsis': 'error',
      'wordpress/i18n-hyphenated-range': 'error',
      'wordpress/i18n-no-collapsible-whitespace': 'error',
      'wordpress/i18n-no-flanking-whitespace': 'error',
      'wordpress/i18n-no-placeholders-only': 'error',
      'wordpress/i18n-no-variables': 'error',
      'wordpress/i18n-plural-placeholder': 'error',
      'wordpress/i18n-text-domain': 'error',
      'wordpress/i18n-translator-comments': 'error',
      'wordpress/no-base-control-with-label-without-id': 'error',
      'wordpress/no-global-active-element': 'error',
      'wordpress/no-global-get-selection': 'error',
      'wordpress/no-setting-ds-tokens': 'error',
      'wordpress/no-unguarded-get-range-at': 'error',
      'wordpress/no-unknown-ds-tokens': 'error',
      'wordpress/no-unsafe-render-order': 'error',
      'wordpress/no-unsafe-wp-apis': 'error',
      'wordpress/no-unused-vars-before-return': [
        'error',
        { excludePattern: '^use' },
      ],
      'wordpress/no-wp-process-env': 'error',
      'wordpress/valid-sprintf': 'error',
    },
  },
  wpScriptsRecommended: {
    extends: wpScriptsBasePath,
    ignores: wpScriptsIgnores,
    plugins,
  },
} as const satisfies Record<
  'custom' | 'i18n' | 'recommended' | 'wpScriptsRecommended',
  ITtscLintConfig
>;

export const presetCompatibility = {
  custom: {
    coverage: 'partial',
    upstream: '@wordpress/eslint-plugin/custom',
  },
  i18n: {
    coverage: 'full',
    upstream: '@wordpress/eslint-plugin/i18n',
  },
  recommended: {
    coverage: 'partial',
    upstream: '@wordpress/eslint-plugin/recommended',
  },
  wpScriptsRecommended: {
    coverage: 'partial',
    upstream: '@wordpress/eslint-plugin/recommended',
  },
} as const satisfies Record<
  keyof typeof configs,
  {
    coverage: 'full' | 'none' | 'partial';
    upstream: string;
  }
>;

// Opt-in only. The test runner and file discovery changed between Scripts
// 35 and 37.3. Re-export one preset in the consumer's lint.wp-unit.mts
// so the selectors run relative to project files.
const unitBase = './lint.wp-typescript.mts';

/** @wordpress/scripts 35 with @wordpress/eslint-plugin 26 (Jest). */
export const wpScriptsJest: ITtscLintConfig = {
  extends: unitBase,
  files: [
    '**/test/**/*.{js,jsx}',
    '**/__tests__/**/*.{js,jsx}',
    '**/*.test.{js,jsx}',
    '**/test.{js,jsx}',
  ],
  rules: {
    // expect-expect has a WordPress-specific measurePerformance exception.
    'jest/no-conditional-expect': 'error',
    'jest/no-disabled-tests': 'warn',
    'jest/no-done-callback': 'error',
    'jest/no-export': 'error',
    'jest/no-focused-tests': 'error',
    'jest/no-identical-title': 'error',
    'jest/no-standalone-expect': 'error',
    'jest/no-test-prefixes': 'error',
    'jest/valid-describe-callback': 'error',
    'jest/valid-expect': 'error',
    'jest/valid-title': 'error',
  },
};

/** @wordpress/scripts 37.3 with @wordpress/eslint-plugin 29 (Vitest). */
export const wpScriptsVitest: ITtscLintConfig = {
  extends: unitBase,
  files: [
    '**/test/**/*.{js,jsx,ts,tsx,mjs,cjs,mts,cts}',
    '**/__tests__/**/*.{js,jsx,ts,tsx,mjs,cjs,mts,cts}',
    '**/*.test.{js,jsx,ts,tsx,mjs,cjs,mts,cts}',
    '**/*.spec.{js,jsx,ts,tsx,mjs,cjs,mts,cts}',
  ],
  rules: {
    // WordPress allows title arguments. The native valid-title has no such option.
    'vitest/expect-expect': 'error',
    'vitest/no-conditional-expect': 'error',
    'vitest/no-disabled-tests': 'warn',
    'vitest/no-focused-tests': 'error',
    'vitest/no-identical-title': 'error',
    'vitest/no-standalone-expect': 'error',
    'vitest/valid-describe-callback': 'error',
    'vitest/valid-expect': 'error',
  },
};
