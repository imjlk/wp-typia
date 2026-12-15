import { describe, expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import {
  compatibilityManifest,
  configs,
  wpScriptsJest,
  wpScriptsVitest,
} from '../src/index.js';

interface LoadedConfig {
  extends?: string;
  files?: readonly string[];
  ignores?: readonly string[];
  rules?: Readonly<Record<string, unknown>>;
}

const fixtureRoot = path.join(import.meta.dirname, 'fixtures/compiled-preset');
const projectConfig = path.join(fixtureRoot, 'lint.config.mjs');

describe('compiled WordPress presets', () => {
  test('applies project selectors after the matching global rules', async () => {
    const entries = await loadConfigChain(projectConfig);
    const [base, tests, general, ts, declarations, tsOverrides] =
      compatibilityManifest.compiledPresets.recommended.entries;
    expect(entries).toEqual([
      { rules: { ...base.rules, ...general.rules } },
      { files: tests.files, rules: tests.rules },
      { files: ts.files, rules: { ...ts.rules, ...tsOverrides.rules } },
      { ignores: declarations.ignores },
    ]);
    expect(ts.files).toEqual(tsOverrides.files);
    expect(declarations.ignores).toEqual(configs.wpScriptsRecommended.ignores);
  });

  test('keeps the documented native rule counts for representative files', async () => {
    const entries = await loadConfigChain(projectConfig);
    for (const [file, count, wordpress] of [
      ['src/edit.tsx', 125, 20],
      ['src/view.js', 131, 20],
      ['src/view.test.jsx', 129, 18],
    ] as const) {
      const effective: Record<string, unknown> = {};
      for (const { files, rules } of entries) {
        if (
          !files ||
          files.some((pattern) => new Bun.Glob(pattern).match(file))
        ) {
          Object.assign(effective, rules);
        }
      }
      const active = Object.keys(effective).filter(
        (name) => effective[name] !== 'off',
      );
      expect(active).toHaveLength(count);
      for (const rule of ['param', 'returns']) {
        expect(effective[`wordpress/jsdoc-require-${rule}-type`]).toBe(
          file.endsWith('.tsx') ? 'off' : 'error',
        );
      }
      expect(active.includes('wordpress/import-no-duplicates')).toBe(
        file.endsWith('.tsx'),
      );
      expect(active.includes('no-duplicate-imports')).toBe(!file.endsWith('.tsx'));
      expect(
        compatibilityManifest.wordpressRules.filter(
          ({ target }) => target && active.includes(target),
        ),
      ).toHaveLength(wordpress);
    }
  });

  test('keeps test runner selection explicit and WordPress exceptions intact', async () => {
    const entries = await loadConfigChain(projectConfig);
    for (const entry of entries) {
      expect(
        Object.keys(entry.rules ?? {}).some((rule) =>
          /^(?:jest|vitest)\//u.test(rule),
        ),
      ).toBe(false);
    }
    for (const [name, preset, count, omitted] of [
      ['jest', wpScriptsJest, 11, 'jest/expect-expect'],
      ['vitest', wpScriptsVitest, 8, 'vitest/valid-title'],
    ] as const) {
      expect(preset.extends).toBe('./lint.wp-typescript.mts');
      const rules = Object.entries(preset.rules ?? {});
      expect(rules).toHaveLength(count);
      expect(rules.map(([rule]) => rule)).not.toContain(omitted);
      for (const [rule, level] of rules) {
        expect(rule.startsWith(name + '/')).toBe(true);
        expect(level).toBe(
          rule.endsWith('/no-disabled-tests') ? 'warn' : 'error',
        );
        expect(compatibilityManifest.compatibility).toContainEqual({
          kind: 'builtin',
          source: rule,
          target: rule,
        });
      }
    }
  });

  test('retains mapped rule identifiers and exposes option downgrades', async () => {
    const entries = await loadConfigChain(projectConfig);
    const rules = Object.assign({}, ...entries.map(({ rules }) => rules));

    expect(rules['jsx-a11y/interactive-supports-focus']).toBe('error');
    expect(
      compatibilityManifest.compiledPresets.recommended.optionDowngrades,
    ).toContainEqual({
      source: 'jsx-a11y/interactive-supports-focus',
      target: 'jsx-a11y/interactive-supports-focus',
    });
    expect(rules['typescript/method-signature-style']).toBe('error');
    expect(rules['wordpress/i18n-ellipsis']).toBe('error');
    expect(rules['wordpress/i18n-plural-placeholder']).toBe('error');
    expect(rules['wordpress/i18n-hyphenated-range']).toBe('error');
    expect(rules['wordpress/i18n-no-collapsible-whitespace']).toBe('error');
    expect(rules['wordpress/i18n-no-flanking-whitespace']).toBe('error');
    expect(rules['wordpress/i18n-no-placeholders-only']).toBe('error');
    expect(rules['wordpress/i18n-no-variables']).toBe('error');
    expect(rules['wordpress/i18n-text-domain']).toBe('error');
    expect(rules['wordpress/i18n-translator-comments']).toBe('error');
    expect(rules['wordpress/no-base-control-with-label-without-id']).toBe(
      'error',
    );
    expect(rules['wordpress/no-unguarded-get-range-at']).toBe('error');
    expect(rules['wordpress/no-setting-ds-tokens']).toBe('error');
    expect(rules['wordpress/no-unknown-ds-tokens']).toBe('error');
    expect(rules['wordpress/no-unsafe-render-order']).toBe('error');
    expect(rules['wordpress/no-unsafe-wp-apis']).toBe('error');
    expect(rules['wordpress/no-unused-vars-before-return']).toEqual([
      'error',
      { excludePattern: '^use' },
    ]);
    expect(rules['wordpress/no-wp-process-env']).toBe('error');
    expect(rules['wordpress/valid-sprintf']).toBe('error');
    expect(rules['react/exhaustive-deps']).toBeUndefined();
    expect(rules['wordpress/exhaustive-deps']).toEqual([
      'warn',
      { additionalHooks: '^(useSelect|useSuspenseSelect)$' },
    ]);
    expect(rules['react/rules-of-hooks']).toBe('error');
    expect(rules['no-shadow']).toBeUndefined();
    expect(rules['jsx-a11y/anchor-is-valid']).toBeUndefined();
    expect(rules['wordpress/anchor-is-valid']).toBe('error');
    expect(rules['jsx-a11y/click-events-have-key-events']).toBeUndefined();
    expect(rules['jsx-a11y/no-static-element-interactions']).toBeUndefined();
    expect(rules['jsx-a11y/role-supports-aria-props']).toBeUndefined();
    expect(rules['wordpress/click-events-have-key-events']).toBe('error');
    expect(rules['wordpress/role-supports-aria-props']).toBe('error');
    expect(rules['wordpress/no-static-element-interactions']).toEqual([
      'error',
      {
        allowExpressionValues: true,
        handlers: [
          'onClick',
          'onMouseDown',
          'onMouseUp',
          'onKeyPress',
          'onKeyDown',
          'onKeyUp',
        ],
      },
    ]);
    expect(
      compatibilityManifest.compiledPresets.recommended.behaviorDowngrades,
    ).toEqual([
      {
        reason: 'engine-failure',
        source: 'no-shadow',
        target: 'no-shadow',
      },
    ]);
    expect(
      compatibilityManifest.compiledPresets.recommended.optionDowngrades,
    ).toContainEqual({
      source: 'no-cond-assign',
      target: 'no-cond-assign',
    });
    expect(entries[0]?.rules?.['wordpress/no-global-active-element']).toBe(
      'error',
    );
    expect(entries[0]?.rules?.['wordpress/no-global-get-selection']).toBe(
      'error',
    );
    expect(entries[1]?.rules?.['wordpress/no-global-active-element']).toBe(
      'off',
    );
    expect(entries[1]?.rules?.['wordpress/no-global-get-selection']).toBe(
      'off',
    );
    expect(rules['prettier/prettier']).toBeUndefined();
  });

  test('retains upstream entry names and scoped overrides', () => {
    const [accessibilityEntry, testEntry, globalEntry, typescriptEntry] =
      compatibilityManifest.compiledPresets.recommended.entries;

    expect(accessibilityEntry?.sourceNames).toEqual(['jsx-a11y/recommended']);
    expect(testEntry?.files).toEqual([
      '**/*.test.{js,jsx}',
      '**/test/*.{js,jsx}',
    ]);
    expect(globalEntry?.sourceNames).toEqual(['jsdoc/flat/recommended']);
    expect(typescriptEntry?.sourceNames).toEqual([
      'typescript-eslint/eslint-recommended',
    ]);
    expect(typescriptEntry?.files).toEqual([
      '**/*.ts',
      '**/*.tsx',
      '**/*.mts',
      '**/*.cts',
    ]);
  });

  test('loads and reports through the published ttsc config contract', () => {
    const ttscBinary = path.resolve(
      import.meta.dirname,
      '../../../node_modules/.bin/ttsc',
    );
    const result = spawnSync(
      ttscBinary,
      ['check', '--noEmit', '--pretty', 'false', '--project', 'tsconfig.json'],
      {
        cwd: fixtureRoot,
        encoding: 'utf8',
        env: {
          ...process.env,
          NO_COLOR: '1',
        },
        timeout: 300_000,
      },
    );

    expect(result.error).toBeUndefined();
    expect(`${result.stdout}${result.stderr}`).toContain(
      '[no-var] Unexpected var, use let or const instead.',
    );
    expect(`${result.stdout}${result.stderr}`).toContain('fixture.js');
    expect(`${result.stdout}${result.stderr}`).toContain(
      '[wordpress/no-wp-process-env] `IS_WORDPRESS_CORE` should not be accessed from process.env.',
    );
    expect(`${result.stdout}${result.stderr}`).toContain(
      '[wordpress/i18n-plural-placeholder]',
    );
    expect(`${result.stdout}${result.stderr}`).toContain(
      '[typescript/method-signature-style]',
    );
    expect(`${result.stdout}${result.stderr}`).not.toContain('Cannot find');
    expect(result.status).toBe(2);
  }, 300_000);
});

async function loadConfigChain(configPath: string): Promise<LoadedConfig[]> {
  const config = await importConfig(configPath);
  const inherited = config.extends
    ? await loadConfigChain(
        path.resolve(path.dirname(configPath), config.extends),
      )
    : [];
  const entry = {
    ...(config.files ? { files: config.files } : {}),
    ...(config.ignores ? { ignores: config.ignores } : {}),
    ...(config.rules ? { rules: config.rules } : {}),
  };
  if (
    !entry.files &&
    !entry.ignores &&
    Object.keys(entry.rules ?? {}).length === 0
  ) {
    return inherited;
  }
  return [...inherited, entry];
}

async function importConfig(configPath: string): Promise<LoadedConfig> {
  const resolvedPath = path.resolve(configPath);
  const module = (await import(pathToFileURL(resolvedPath).href)) as {
    default?: LoadedConfig;
  };
  if (!module.default) {
    throw new Error(`Missing default export from ${resolvedPath}.`);
  }
  return module.default;
}
