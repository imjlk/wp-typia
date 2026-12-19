import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { stripVTControlCharacters } from 'node:util';
import { execFileSync, spawnSync } from 'node:child_process';

import { ESLint } from 'eslint';

import { compatibilityManifest } from '../src/compatibility.js';
import { verifyEcosystem } from './wordpress-preset-parity.js';

import {
  installPinnedGlobals,
  pinnedGlobalsRoot,
  verifyEmbeddedDomGlobals,
} from '../scripts/upstream-dom-globals';
import { installPinnedTarball } from '../scripts/pinned-tarball';
import {
  UPSTREAM_INTEGRITY,
  UPSTREAM_THEME_INTEGRITY,
  UPSTREAM_THEME_VERSION,
  UPSTREAM_VERSION,
  renderWordPressRuleData,
} from '../scripts/upstream-wordpress.js';

const require = createRequire(import.meta.url);
const installedTtscPackage = require('ttsc/package.json') as {
  version?: string;
};
const UPSTREAM_TARBALL = `https://registry.npmjs.org/@wordpress/eslint-plugin/-/eslint-plugin-${UPSTREAM_VERSION}.tgz`;
const UPSTREAM_THEME_TARBALL = `https://registry.npmjs.org/@wordpress/theme/-/theme-${UPSTREAM_THEME_VERSION}.tgz`;
const TTSC_CONSUMER_VERSION =
  process.env.TTSC_CONSUMER_VERSION ?? installedTtscPackage.version ?? '';
assert.match(
  TTSC_CONSUMER_VERSION,
  /^\d+\.\d+\.\d+$/u,
  'the parity consumer must resolve an exact ttsc version',
);
const NETWORK_TIMEOUT_MS = 60_000;
const PACKAGE_INSTALL_TIMEOUT_MS = 300_000;
const TTSC_PROCESS_TIMEOUT_MS = 300_000;
const packageRoot = path.resolve(import.meta.dirname, '..');
const repoRoot = path.resolve(packageRoot, '../..');
const rootPackageJson = JSON.parse(
  fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf8'),
) as { devDependencies?: { typescript?: string } };
// Contributor rules ported from ecosystem plugins keep their upstream
// namespace so parity compares apples to apples.
const WP_REACT_RANGE = '^7.37.0';

const TTSC_RULE_ID_ALIASES: Readonly<Record<string, string>> = {
  '@wordpress/jsx-no-comment-textnodes': 'react/jsx-no-comment-textnodes',
  '@wordpress/no-render-return-value': 'react/no-render-return-value',
};

function ttscRuleIdAlias(ruleId: string): string {
  return TTSC_RULE_ID_ALIASES[ruleId] ?? ruleId;
}

const TYPESCRIPT_CONSUMER_VERSION =
  rootPackageJson.devDependencies?.typescript ?? '';
assert.match(
  TYPESCRIPT_CONSUMER_VERSION,
  /^7\.\d+\.\d+$/u,
  "the parity consumer must use the repository's exact TypeScript 7 version",
);
const sourceFixtureRoot = path.join(import.meta.dirname, 'fixtures/parity');
const fixtureSource = fs.readFileSync(
  path.join(sourceFixtureRoot, 'fixture.tsx'),
  'utf8',
);
// Script-variant sources exercise the no-i18n-in-save file-name checks; the
// paths must carry a directory prefix because the upstream rule matches
// `/save.*` and `/deprecated.*` suffixes.
const scriptExtensions = ['js', 'jsx', 'mjs', 'cjs', 'ts', 'tsx', 'mts', 'cts'];
const scriptTargets = ['save', 'deprecated'].flatMap((stem) => {
  const source = fs.readFileSync(
    path.join(sourceFixtureRoot, stem + '-fixture.tsx'),
    'utf8',
  );
  return scriptExtensions.map((ext) => ({
    filePath: 'src/' + ext + '/' + stem + '.' + ext,
    source,
  }));
});
// The upstream fixer for these decoded literals proposes a byte-identical
// edit on every pass. Compare diagnostics and pin the unchanged bytes instead
// of repeatedly feeding that no-op edit back to ESLint.
const escapedSource = fs.readFileSync(
  path.join(sourceFixtureRoot, 'escaped.js'),
  'utf8',
);
scriptTargets.push({ filePath: 'src/escaped.js', source: escapedSource });

const parityLintTargets = [
  { filePath: 'fixture.tsx', source: fixtureSource },
  ...scriptTargets,
];

const reactPluginRoot = resolveReactPluginRoot();
const upstreamRoot = await prepareUpstreamPackage();
assert.equal(
  fs.readFileSync(path.join(packageRoot, 'rules/wordpress_data.go'), 'utf8'),
  renderWordPressRuleData(upstreamRoot),
  'Regenerate the WordPress component and token lists from the pinned packages.',
);
verifyEmbeddedDomGlobals(packageRoot, pinnedGlobalsRoot(upstreamRoot));
const upstreamRuleNames = fs
  .readdirSync(path.join(upstreamRoot, 'rules'))
  .filter((file) => file.endsWith('.js') && file !== 'index.js')
  .map((file) => file.slice(0, -3))
  .sort();
assert.deepEqual(
  compatibilityManifest.wordpressRules.map(({ source }) => source),
  upstreamRuleNames.map((name) => '@wordpress/' + name),
  'Inventory must include every rule shipped by the pinned WordPress plugin.',
);
const upstreamRules = Object.fromEntries(
  upstreamRuleNames.map((name) => [
    name,
    require(path.join(upstreamRoot, 'rules', name + '.js')),
  ]),
);

const reactPlugin = require(reactPluginRoot) as import('eslint').ESLint.Plugin;
for (const name of ['jsx-no-comment-textnodes', 'no-render-return-value']) {
  assert.ok(
    reactPlugin.rules?.[name] !== null &&
      reactPlugin.rules?.[name] !== undefined,
    `eslint-plugin-react must expose ${name}`,
  );
}
const eslint = createUpstreamEslint(false);
const expected = [];
for (const target of parityLintTargets) {
  const [eslintResult] = await eslint.lintText(target.source, {
    filePath: target.filePath,
  });
  assert.ok(eslintResult);
  assert.equal(eslintResult.fatalErrorCount, 0, target.filePath);
  expected.push(
    ...eslintResult.messages
      .filter(
        ({ ruleId }) =>
          ruleId?.startsWith('@wordpress/') || ruleId?.startsWith('react/'),
      )
      .map(({ column, line, message, ruleId }) => ({
        column,
        file: path.basename(target.filePath),
        line,
        message,
        ruleId,
      })),
  );
}
expected.sort(compareDiagnostic);
assert.deepEqual(
  [...new Set(expected.map(({ ruleId }) => ruleId))].sort(),
  [
    ...upstreamRuleNames.map((name) => '@wordpress/' + name),
    ...Object.values(TTSC_RULE_ID_ALIASES),
  ].sort(),
  'Every native rule must produce a real upstream diagnostic.',
);

const { consumerRoot, fixtureRoot } = prepareConsumerProject();
const ttscBinary = path.join(consumerRoot, 'node_modules/.bin/ttsc');
const ttscEnv = {
  ...process.env,
  NO_COLOR: '1',
  TTSC_CACHE_DIR:
    process.env.TTSC_CACHE_DIR ??
    path.join(repoRoot, 'node_modules/.cache/ttsc'),
  TTSC_GO_CACHE_DIR:
    process.env.TTSC_GO_CACHE_DIR ??
    path.join(repoRoot, 'node_modules/.cache/ttsc/go-build'),
};
const ttscResult = spawnSync(
  ttscBinary,
  ['--noEmit', '--pretty', 'false', '--project', 'tsconfig.json'],
  {
    cwd: fixtureRoot,
    encoding: 'utf8',
    env: ttscEnv,
    timeout: TTSC_PROCESS_TIMEOUT_MS,
  },
);
assert.ifError(ttscResult.error);
const ttscOutput = `${ttscResult.stdout}${ttscResult.stderr}`;
assert.notEqual(
  ttscResult.status,
  0,
  'the parity fixture must emit diagnostics',
);
const actual = parseTtscDiagnostics(ttscOutput).sort(compareDiagnostic);

assert.ok(
  actual.length > 0,
  `ttsc emitted no parsed diagnostics:\n${ttscOutput}`,
);
assert.deepEqual(actual, expected, ttscOutput);

const [eslintFixResult] = await createUpstreamEslint(true).lintText(
  fixtureSource,
  { filePath: 'fixture.tsx' },
);
assert.ok(eslintFixResult);
const expectedFixedSource = eslintFixResult.output ?? fixtureSource;
const ttscFixResult = spawnSync(
  ttscBinary,
  ['fix', '--pretty', 'false', '--project', 'tsconfig.json'],
  {
    cwd: fixtureRoot,
    encoding: 'utf8',
    env: ttscEnv,
    timeout: TTSC_PROCESS_TIMEOUT_MS,
  },
);
assert.ifError(ttscFixResult.error);
assert.notEqual(
  ttscFixResult.status,
  0,
  'non-fixable parity diagnostics must remain after ttsc fix',
);
assert.equal(
  fs.readFileSync(path.join(fixtureRoot, 'fixture.tsx'), 'utf8'),
  expectedFixedSource,
  `${ttscFixResult.stdout}${ttscFixResult.stderr}`,
);
assert.equal(
  fs.readFileSync(path.join(fixtureRoot, 'src/escaped.js'), 'utf8'),
  escapedSource,
);
verifySafeI18nFixes(fixtureRoot, ttscBinary, ttscEnv);
verifyInvalidOptionsFailClosed(fixtureRoot, ttscBinary, ttscEnv);
verifyBehaviorDowngradesRemainRequired(fixtureRoot, ttscBinary, ttscEnv);
verifyRunnerAndCompilerCoverage(fixtureRoot, ttscBinary, ttscEnv);
await verifyRuleOptions(consumerRoot, ttscBinary, ttscEnv);
verifyProjectScopes(consumerRoot, ttscBinary, ttscEnv);
verifyMigrationConversions(consumerRoot, ttscBinary, ttscEnv);
await verifyEcosystem(consumerRoot, ttscBinary, ttscEnv);
console.log(
  `Matched ${actual.length} diagnostics and autofixes against @wordpress/eslint-plugin ${UPSTREAM_VERSION} from a packed, unpatched ttsc ${TTSC_CONSUMER_VERSION} registry install.`,
);

function createUpstreamEslint(fix: boolean): ESLint {
  return new ESLint({
    fix,
    overrideConfigFile: true,
    overrideConfig: {
      files: ['**/*.{js,jsx,mjs,cjs,ts,tsx,mts,cts}'],
      languageOptions: {
        ecmaVersion: 'latest',
        parserOptions: {
          ecmaFeatures: {
            jsx: true,
          },
        },
        sourceType: 'module',
      },
      plugins: {
        '@wordpress': { rules: upstreamRules },
        react: reactPlugin,
      },
      settings: {
        react: { version: '19.3' },
      },
      rules: {
        '@wordpress/components-no-missing-40px-size-prop': [
          'error',
          { checkLocalImports: true },
        ],
        '@wordpress/components-no-unsafe-button-disabled': [
          'error',
          { checkLocalImports: true },
        ],
        '@wordpress/data-no-store-string-literals': 'error',
        '@wordpress/dependency-group': 'error',
        '@wordpress/i18n-ellipsis': 'error',
        '@wordpress/i18n-hyphenated-range': 'error',
        '@wordpress/i18n-no-collapsible-whitespace': 'error',
        '@wordpress/i18n-no-flanking-whitespace': 'error',
        '@wordpress/i18n-no-placeholders-only': 'error',
        '@wordpress/i18n-no-variables': 'error',
        '@wordpress/i18n-plural-placeholder': 'error',
        '@wordpress/i18n-text-domain': [
          'error',
          { allowedTextDomain: 'my-plugin' },
        ],
        '@wordpress/i18n-translator-comments': 'error',
        'react/jsx-no-comment-textnodes': 'error',
        'react/no-render-return-value': 'error',
        '@wordpress/no-base-control-with-label-without-id': 'error',
        '@wordpress/no-dom-globals-in-constructor': 'error',
        '@wordpress/no-dom-globals-in-module-scope': 'error',
        '@wordpress/no-dom-globals-in-react-cc-render': 'error',
        '@wordpress/no-dom-globals-in-react-fc': 'error',
        '@wordpress/no-ds-tokens': 'error',
        '@wordpress/no-global-active-element': 'error',
        '@wordpress/no-global-get-selection': 'error',
        '@wordpress/no-i18n-in-save': 'error',
        '@wordpress/no-non-module-stylesheet-imports': 'error',
        '@wordpress/no-setting-ds-tokens': 'error',
        '@wordpress/no-unknown-ds-tokens': 'error',
        '@wordpress/no-unmerged-classname': 'error',
        '@wordpress/no-unguarded-get-range-at': 'error',
        '@wordpress/no-unsafe-render-order': [
          'error',
          { checkLocalImports: true },
        ],
        '@wordpress/no-unsafe-wp-apis': [
          'error',
          { '@wordpress/components': ['__unstableAllowed'] },
        ],
        '@wordpress/no-unused-vars-before-return': [
          'error',
          { excludePattern: '^ignore' },
        ],
        '@wordpress/no-wp-process-env': 'error',
        '@wordpress/react-no-unsafe-timeout': 'error',
        '@wordpress/use-import-as': [
          'error',
          { '@wordpress/components': { Button: 'RenamedButton' } },
        ],
        '@wordpress/use-recommended-components': 'error',
        '@wordpress/valid-sprintf': 'error',
        '@wordpress/wp-global-usage': 'error',
      },
    },
  });
}

function prepareConsumerProject(): {
  consumerRoot: string;
  fixtureRoot: string;
} {
  const packRoot = path.join(
    repoRoot,
    'node_modules/.cache/ttsc-lint-plugin-wp-pack',
  );
  const consumerRoot = path.join(
    repoRoot,
    'node_modules/.cache/ttsc-lint-plugin-wp-consumer',
  );
  fs.mkdirSync(packRoot, { recursive: true });
  const packOutput = execFileSync(
    'npm',
    ['pack', '--json', '--pack-destination', packRoot],
    { cwd: packageRoot, encoding: 'utf8', timeout: NETWORK_TIMEOUT_MS },
  );
  const [packMetadata] = JSON.parse(packOutput) as Array<{
    filename?: string;
    integrity?: string;
  }>;
  assert.ok(packMetadata?.filename);
  assert.ok(packMetadata.integrity);
  const tarballPath = path.join(packRoot, packMetadata.filename);
  const installKey = [
    packMetadata.integrity,
    `@ttsc/lint@${TTSC_CONSUMER_VERSION}`,
    `ttsc@${TTSC_CONSUMER_VERSION}`,
    `typescript@${TYPESCRIPT_CONSUMER_VERSION}`,
  ].join('\n');
  const markerPath = path.join(consumerRoot, '.install-key');
  const installedKey = fs.existsSync(markerPath)
    ? fs.readFileSync(markerPath, 'utf8')
    : '';
  if (installedKey !== installKey) {
    fs.rmSync(consumerRoot, { force: true, recursive: true });
    fs.mkdirSync(consumerRoot, { recursive: true });
    fs.writeFileSync(
      path.join(consumerRoot, 'package.json'),
      `${JSON.stringify(
        {
          dependencies: {
            '@ttsc/lint': TTSC_CONSUMER_VERSION,
            '@wp-typia/ttsc-lint-plugin-wp': `file:${tarballPath}`,
            ttsc: TTSC_CONSUMER_VERSION,
            typescript: TYPESCRIPT_CONSUMER_VERSION,
          },
          private: true,
          type: 'module',
        },
        null,
        2,
      )}\n`,
    );
    execFileSync(
      'npm',
      ['install', '--ignore-scripts', '--no-audit', '--no-fund'],
      {
        cwd: consumerRoot,
        stdio: 'pipe',
        timeout: PACKAGE_INSTALL_TIMEOUT_MS,
      },
    );
    fs.writeFileSync(markerPath, installKey);
  }

  const consumerLintRoot = path.dirname(
    require.resolve('@ttsc/lint/package.json', { paths: [consumerRoot] }),
  );
  assert.notEqual(
    fs.realpathSync(consumerLintRoot),
    fs.realpathSync(path.join(repoRoot, 'node_modules/@ttsc/lint')),
    'consumer smoke must not inherit the Bun-patched root @ttsc/lint',
  );

  const fixtureRoot = path.join(consumerRoot, 'fixture');
  fs.mkdirSync(fixtureRoot, { recursive: true });
  fs.writeFileSync(path.join(fixtureRoot, 'fixture.tsx'), fixtureSource);
  fs.copyFileSync(
    path.join(sourceFixtureRoot, 'wordpress-components.d.ts'),
    path.join(fixtureRoot, 'wordpress-components.d.ts'),
  );
  fs.copyFileSync(
    path.join(sourceFixtureRoot, 'local-ui.js'),
    path.join(fixtureRoot, 'local-ui.js'),
  );
  for (const { filePath, source } of scriptTargets) {
    const file = path.join(fixtureRoot, filePath);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, source);
  }
  fs.copyFileSync(
    path.join(sourceFixtureRoot, 'button.js'),
    path.join(fixtureRoot, 'button.js'),
  );
  fs.copyFileSync(
    path.join(sourceFixtureRoot, 'icon-button.js'),
    path.join(fixtureRoot, 'icon-button.js'),
  );
  fs.writeFileSync(
    path.join(fixtureRoot, 'tsconfig.json'),
    `${JSON.stringify(
      {
        compilerOptions: {
          module: 'ESNext',
          moduleResolution: 'bundler',
          noEmit: true,
          noImplicitAny: false,
          allowJs: true,
          jsx: 'preserve',
          plugins: [{ transform: '@ttsc/lint' }],
          skipLibCheck: true,
          target: 'ES2020',
          types: [],
        },
        files: [
          './fixture.tsx',
          './local-ui.js',
          './wordpress-components.d.ts',
          ...scriptTargets.map(({ filePath }) => './' + filePath),
          './button.js',
          './icon-button.js',
        ],
      },
      null,
      2,
    )}\n`,
  );
  fs.writeFileSync(
    path.join(fixtureRoot, 'lint.config.mjs'),
    `import plugin from '@wp-typia/ttsc-lint-plugin-wp';

export default {
  plugins: { wordpress: plugin },
  rules: {
    'wordpress/components-no-missing-40px-size-prop': [
      'error',
      { checkLocalImports: true },
    ],
    'wordpress/components-no-unsafe-button-disabled': [
      'error',
      { checkLocalImports: true },
    ],
    'wordpress/data-no-store-string-literals': 'error',
    'wordpress/dependency-group': 'error',
    'wordpress/i18n-ellipsis': 'error',
    'wordpress/i18n-hyphenated-range': 'error',
    'wordpress/i18n-no-collapsible-whitespace': 'error',
    'wordpress/i18n-no-flanking-whitespace': 'error',
    'wordpress/i18n-no-placeholders-only': 'error',
    'wordpress/i18n-no-variables': 'error',
    'wordpress/i18n-plural-placeholder': 'error',
    'wordpress/i18n-text-domain': [
      'error',
      { allowedTextDomain: 'my-plugin' },
    ],
    'wordpress/i18n-translator-comments': 'error',
    'wordpress/jsx-no-comment-textnodes': 'error',
    'wordpress/no-render-return-value': 'error',
    'wordpress/no-base-control-with-label-without-id': 'error',
    'wordpress/no-dom-globals-in-constructor': 'error',
    'wordpress/no-dom-globals-in-module-scope': 'error',
    'wordpress/no-dom-globals-in-react-cc-render': 'error',
    'wordpress/no-dom-globals-in-react-fc': 'error',
    'wordpress/no-ds-tokens': 'error',
    'wordpress/no-global-active-element': 'error',
    'wordpress/no-global-get-selection': 'error',
    'wordpress/no-i18n-in-save': 'error',
    'wordpress/no-non-module-stylesheet-imports': 'error',
    'wordpress/no-setting-ds-tokens': 'error',
    'wordpress/no-unknown-ds-tokens': 'error',
    'wordpress/no-unmerged-classname': 'error',
    'wordpress/no-unguarded-get-range-at': 'error',
    'wordpress/no-unsafe-render-order': [
      'error',
      { checkLocalImports: true },
    ],
    'wordpress/no-unsafe-wp-apis': [
      'error',
      { '@wordpress/components': ['__unstableAllowed'] },
    ],
    'wordpress/no-unused-vars-before-return': [
      'error',
      { excludePattern: '^ignore' },
    ],
    'wordpress/no-wp-process-env': 'error',
    'wordpress/react-no-unsafe-timeout': 'error',
    'wordpress/use-import-as': [
      'error',
      { '@wordpress/components': { Button: 'RenamedButton' } },
    ],
    'wordpress/use-recommended-components': 'error',
    'wordpress/valid-sprintf': 'error',
    'wordpress/wp-global-usage': 'error',
  },
};
`,
  );
  return { consumerRoot, fixtureRoot };
}

/** The combined upstream rules cannot process numeric translation forms. */
async function verifyRuleOptions(
  consumerRoot: string,
  ttscBinary: string,
  env: NodeJS.ProcessEnv,
): Promise<void> {
  const rules = {
    '@wordpress/dependency-group': ['error', 'never'],
    '@wordpress/use-recommended-components': [
      'error',
      { allowUseWithCaution: true },
    ],
    '@wordpress/i18n-plural-placeholder': 'error',
  } satisfies NonNullable<import('eslint').Linter.Config['rules']>;
  const source = [
    '/**',
    ' * nOde Dependencies.',
    ' */',
    "import { Button, SelectControl, NotRecommended } from '@wordpress/ui';",
    '',
    '/*',
    ' * WordPress dependencies.',
    ' */',
    "import { Notice } from '@wordpress/components';",
    '/**',
    ' * Other dependencies',
    ' */',
    "_n(1, 'Entries', 3, 'my-plugin');",
    "_n('Entry', 'Entries', 3, 'my-plugin');",
    '',
  ].join('\n');
  const file = 'options.js';
  const oracle = new ESLint({
    overrideConfigFile: true,
    overrideConfig: {
      plugins: { '@wordpress': { rules: upstreamRules } },
      rules,
    },
  });
  const [linted] = await oracle.lintText(source, { filePath: file });
  const expected = linted.messages
    .map(({ column, line, message, ruleId }) => ({
      column,
      file,
      line,
      message,
      ruleId,
    }))
    .sort(compareDiagnostic);
  assert.equal(
    expected.filter(({ ruleId }) => ruleId === '@wordpress/dependency-group')
      .length,
    2,
  );
  assert.equal(
    expected.filter(
      ({ ruleId }) => ruleId === '@wordpress/i18n-plural-placeholder',
    ).length,
    1,
  );
  assert.equal(
    expected.filter(
      ({ ruleId }) => ruleId === '@wordpress/use-recommended-components',
    ).length,
    2,
  );
  const root = fs.mkdtempSync(path.join(consumerRoot, 'options-'));
  try {
    const tsconfig = {
      compilerOptions: {
        target: 'ES2020',
        allowJs: true,
        types: [],
        noEmit: true,
        plugins: [{ transform: '@ttsc/lint' }],
      },
      files: [file],
    };
    fs.writeFileSync(path.join(root, file), source);
    fs.writeFileSync(
      path.join(root, 'tsconfig.json'),
      JSON.stringify(tsconfig),
    );
    const native = Object.fromEntries(
      Object.entries(rules).map(([name, value]) => [name.slice(1), value]),
    );
    fs.writeFileSync(
      path.join(root, 'lint.config.mjs'),
      "import wordpress from '@wp-typia/ttsc-lint-plugin-wp';\n" +
        'export default { plugins: { wordpress }, rules: ' +
        JSON.stringify(native) +
        ' };\n',
    );
    const run = (...command: string[]) => {
      const result = spawnSync(
        ttscBinary,
        [...command, '--pretty', 'false', '--project', 'tsconfig.json'],
        { cwd: root, encoding: 'utf8', env, timeout: TTSC_PROCESS_TIMEOUT_MS },
      );
      assert.ifError(result.error);
      const output = result.stdout + result.stderr;
      assert.notEqual(result.status, null, output);
      assert.notEqual(result.status, 0, output);
      return output;
    };
    const output = run('--noEmit');
    assert.deepEqual(
      parseTtscDiagnostics(output).sort(compareDiagnostic),
      expected,
      output,
    );
    const [fixed] = await new ESLint({
      fix: true,
      overrideConfigFile: true,
      overrideConfig: {
        plugins: { '@wordpress': { rules: upstreamRules } },
        rules,
      },
    }).lintText(source, { filePath: file });
    run('fix');
    assert.equal(fs.readFileSync(path.join(root, file), 'utf8'), fixed.output);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

/** Test the wp-typia extension separately from upstream ESLint parity. */
function verifyMigrationConversions(
  consumerRoot: string,
  ttscBinary: string,
  env: NodeJS.ProcessEnv,
): void {
  const root = fs.mkdtempSync(path.join(consumerRoot, 'migration-'));
  const write = (file: string, source: string) => {
    const target = path.join(root, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, source);
  };
  const check = (errors: number) => {
    const result = spawnSync(
      ttscBinary,
      ['--pretty', 'false', '--noEmit', '--project', 'tsconfig.json'],
      { cwd: root, encoding: 'utf8', env, timeout: TTSC_PROCESS_TIMEOUT_MS },
    );
    assert.ifError(result.error);
    const output = stripVTControlCharacters(result.stdout + result.stderr);
    assert.equal(result.status, errors ? 2 : 0, output);
    assert.equal(
      output.split('[wordpress/migration-conversions]').length - 1,
      errors,
      output,
    );
    return output;
  };
  try {
    write(
      'tsconfig.json',
      JSON.stringify({
        compilerOptions: {
          module: 'ESNext',
          target: 'ES2022',
          types: [],
          skipLibCheck: true,
          plugins: [{ transform: '@ttsc/lint' }],
        },
        include: ['src/**/*.ts'],
      }),
    );
    write('lint.config.mjs', `import wordpress from '@wp-typia/ttsc-lint-plugin-wp';
export default { plugins: { wordpress }, rules: { 'wordpress/migration-conversions': 'error' } };
`);
    const rule = 'src/migrations/rules/card/v1-to-v3.ts';
    const fixture = 'src/migrations/fixtures/card/v1-to-v3.json';
    const checks = 'src/migrations/generated/conversion-checks.json';
    const broken = `export const transforms = { title: () => 'replacement' };
export const conversions = ({
  size: { kind: 'valueMap', map: { large: null } satisfies Record<'large', number | null> },
  'settings.count': { kind: 'numberFromString' },
  title: { kind: 'truncate' },
}) as const;
`;
    write('src/unrelated.ts', broken);
    write(rule, broken);
    assert.match(check(1), /Fill conversions\["size"\]\.map\["large"\]/u);
    // Older single-block projects have no index or block directory. Only
    // the three always-lossy kinds can be identified without a manifest.
    const legacyFixture = 'src/migrations/fixtures/v1-to-v2.json';
    write('src/migrations/rules/v1-to-v2.ts', `export const conversions = {
  size: { kind: 'clamp' },
  title: { kind: 'truncate' },
  icon: { kind: 'firstItem' },
};
`);
    const legacy = check(4);
    for (const key of ['size', 'title', 'icon']) {
      assert.ok(
        legacy.includes(`approvedLossy["${key}"] in ${legacyFixture}`),
        legacy,
      );
    }
    write(
      legacyFixture,
      JSON.stringify({
        fromVersion: 'v1',
        toVersion: 'v2',
        approvedLossy: {
          size: true,
          title: 'Short preview',
          icon: 'Only one visible icon',
        },
      }),
    );
    const partial = check(2);
    assert.ok(
      partial.includes('approvedLossy["size"] in ' + legacyFixture),
      partial,
    );
    write('src/migrations/rules/card/v1-to-v2.ts', broken);
    write(
      checks,
      JSON.stringify({
        format: 1,
        rules: {
          'card/v1-to-v3.ts': {
            size: {
              kind: 'valueMap',
              safety: 'mapping',
              requiredMembers: ['large', 'small'],
            },
            'settings.count': { kind: 'numberFromString', safety: 'lossy' },
            title: { kind: 'truncate', safety: 'lossy' },
          },
        },
      }),
    );
    const approve = (toVersion: string, reason: string) =>
      write(
        fixture,
        JSON.stringify({
          fromVersion: 'v1',
          toVersion,
          approvedLossy: { 'settings.count': reason },
        }),
      );
    approve('v2', 'Earlier decision');
    const output = check(3);
    assert.ok(
      output.includes(rule + ':3 Fill conversions["size"].map["large"]'),
      output,
    );
    assert.ok(
      output.includes('Missing saved value in conversions["size"].map["small"]'),
      output,
    );
    assert.ok(
      output.includes('approvedLossy["settings.count"] in ' + fixture),
      output,
    );
    write(
      rule,
      broken.replace('large: null', 'large: 28, small: 14').replace(
        "Record<'large',",
        "Record<'large' | 'small',",
      ),
    );
    approve('v3', '  ');
    check(1);
    approve('v3', 'Accept leading zero normalization on this edge.');
    check(0);
    const removed = broken.replace(/^  size: .*$/mu, '');
    write(rule, removed);
    assert.ok(check(1).includes('Add conversions["size"] (valueMap)'));
    write(rule, 'export {};\n');
    assert.ok(
      check(1).includes(rule + ':1 Add conversions["size"] (valueMap)'),
    );
    write(rule, 'export const transforms = {};\n');
    assert.ok(check(1).includes('Add conversions["size"] (valueMap)'));
    write(rule, removed.replace('title: ()', 'size: () => 20, title: ()'));
    check(0);
    // migrate doctor fails on a missing safe conversion, and on a missing
    // lossy one only with --strict, so only the safe one is reported.
    write(
      checks,
      JSON.stringify({
        format: 1,
        rules: {
          'card/v1-to-v3.ts': {
            size: {
              kind: 'valueMap',
              safety: 'mapping',
              requiredMembers: ['large', 'small'],
            },
            'settings.count': { kind: 'numberFromString', safety: 'lossy' },
            title: { kind: 'truncate', safety: 'lossy' },
            views: { kind: 'numberFromString', safety: 'safe' },
            summary: { kind: 'truncate', safety: 'lossy' },
          },
        },
      }),
    );
    const missingSafe = check(1);
    assert.ok(
      missingSafe.includes(
        'Add conversions["views"] (numberFromString) or a transform for it.',
      ),
      missingSafe,
    );
    write(
      rule,
      removed.replace('title: ()', 'size: () => 20, views: () => 0, title: ()'),
    );
    check(0);
    for (const malformed of [
      '{}',
      '{"format":1,"rules":{"card/v1-to-v2.ts":{}},"rules":{}}',
      String.raw`{"format":1,"r\u0075les":{},"rules":{}}`,
      '{"format":1,"rules":{"card/v1-to-v3.ts":{"size":{}},"card/v1-to-v3.ts":{}}}',
    ]) {
      write(checks, malformed);
      const problem = check(1);
      assert.ok(problem.includes('Cannot read ' + checks), problem);
      assert.ok(problem.includes('wp-typia migrate scaffold --all'), problem);
    }
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

/** Exercise path-sensitive entries from outside the installed npm package. */
function verifyProjectScopes(
  consumerRoot: string,
  ttscBinary: string,
  env: NodeJS.ProcessEnv,
): void {
  const root = fs.mkdtempSync(path.join(consumerRoot, 'project-'));
  try {
    fs.cpSync(
      path.join(import.meta.dirname, 'fixtures/compiled-preset'),
      root,
      {
        recursive: true,
      },
    );
    const configPath = path.join(root, 'tsconfig.json');
    // The packed consumer lives outside the fixture's workspace extends chain.
    const { compilerOptions } = JSON.parse(
      fs.readFileSync(configPath, 'utf8'),
    ) as {
      compilerOptions: Record<string, unknown>;
    };
    const scripts = [
      'src/edit.js',
      'src/view.jsx',
      'src/button.test.js',
      'src/link.test.jsx',
      'src/test/edit.js',
      'src/test/view.jsx',
      'src/test/render.ts',
    ];
    const types = [
      'src/list.ts',
      'src/editor.tsx',
      'src/store.mts',
      'src/api.cts',
    ];
    const declarations = ['src/foo.d.ts', 'src/bar.d.mts', 'src/baz.d.cts'];
    fs.mkdirSync(path.join(root, 'src/test'), { recursive: true });
    for (const file of scripts) {
      // no-var proves that test files still receive unrelated checks.
      fs.writeFileSync(
        path.join(root, file),
        'export var active = document.activeElement;\nexport const range = window.getSelection();\n',
      );
    }
    for (const file of [...types, ...declarations]) {
      fs.writeFileSync(
        path.join(root, file),
        'export interface Methods { reload(): string; }\n',
      );
    }
    const files = [...scripts, ...types, ...declarations];
    fs.writeFileSync(configPath, JSON.stringify({ compilerOptions, files }));
    const result = spawnSync(
      ttscBinary,
      ['--pretty', 'false', '--noEmit', '--project', 'tsconfig.json'],
      { cwd: root, encoding: 'utf8', env, timeout: TTSC_PROCESS_TIMEOUT_MS },
    );
    assert.ifError(result.error);
    const output = stripVTControlCharacters(result.stdout + result.stderr);
    assert.equal(result.status, 2, output);
    const filesFor = (name: string) =>
      output
        .split(/\r?\n/u)
        .filter((line) => line.includes('[' + name + ']'))
        .map((line) => line.split(':')[0].replace(/\\/gu, '/'))
        .sort();
    assert.deepEqual(filesFor('no-var'), [...scripts].sort(), output);
    for (const name of [
      'wordpress/no-global-active-element',
      'wordpress/no-global-get-selection',
    ]) {
      assert.deepEqual(
        filesFor(name),
        ['src/edit.js', 'src/test/render.ts', 'src/view.jsx'],
        output,
      );
    }
    assert.deepEqual(
      filesFor('typescript/method-signature-style'),
      types.sort(),
      output,
    );
    verifyUnitScopes(root, ttscBinary, compilerOptions, env);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

/** Run the two optional unit-test profiles through the installed package. */
function verifyUnitScopes(
  root: string,
  binary: string,
  compilerOptions: Record<string, unknown>,
  env: NodeJS.ProcessEnv,
): void {
  // Distinct basenames prevent TS from preferring a .ts sibling over a .js input.
  const shared = [
    'src/simple.test.js',
    'src/component.test.jsx',
    'src/test/util.js',
    'src/__tests__/nested/button.jsx',
    'src/test/nested/thing.js',
  ];
  const modern = [
    'src/button.spec.jsx',
    'src/logic.test.ts',
    'src/panel.spec.tsx',
    'src/store.spec.mjs',
    'src/render.test.cjs',
    'src/__tests__/core.cts',
    'src/test/feature.mts',
  ];
  const classic = ['src/test.js', 'src/path/test.jsx'];
  const probes = [
    ...shared,
    ...modern,
    ...classic,
    'src/editor.js',
    'src/testing/panel.ts',
    'src/untested.jsx',
  ];
  for (const file of probes) {
    const local = path.join(root, file);
    fs.mkdirSync(path.dirname(local), { recursive: true });
    fs.writeFileSync(
      local,
      "test.only('renders', () => { expect(1).toBe(1); });\n",
    );
  }
  fs.writeFileSync(
    path.join(root, 'src/globals.d.ts'),
    [
      'declare const test: { only: (name: string, f: () => void) => void };',
      'declare function expect(value: number): { toBe: (other: number) => void };',
    ].join('\n'),
  );
  fs.writeFileSync(
    path.join(root, 'src/rules.test.js'),
    [
      "describe('group', () => {",
      "  it.skip('skipped', () => {});",
      "  it('duplicate', () => { if (test) expect(1).toBe(1); });",
      "  it('duplicate', () => { expect(1); });",
      "  it('async', done => { expect(2).toBe(1); done(); });",
      '});',
      'expect(1).toBe(1);',
      "describe('no callback');",
      "it('', () => {});",
      "xit('prefix', () => {});",
      'export const count = 1;',
    ].join('\n'),
  );
  const files = [
    ...probes,
    'src/globals.d.ts',
    'src/rules.test.js',
    'src/button.test.js',
    'src/edit.js',
    'src/editor.tsx',
  ];
  fs.writeFileSync(
    path.join(root, 'tsconfig.json'),
    JSON.stringify({ compilerOptions, files }),
  );
  const configPath = path.join(root, 'lint.config.mjs');
  fs.writeFileSync(
    configPath,
    fs
      .readFileSync(configPath, 'utf8')
      .replace('./lint.wp-typescript.mts', './lint.wp-unit.mts'),
  );
  for (const [preset, runner, target, count] of [
    ['wpScriptsJest', 'jest', classic, 11],
    ['wpScriptsVitest', 'vitest', modern, 8],
  ] as const) {
    fs.writeFileSync(
      path.join(root, 'lint.wp-unit.mts'),
      `export { ${preset} as default } from '@wp-typia/ttsc-lint-plugin-wp';\n`,
    );
    const result = spawnSync(
      binary,
      ['--pretty', 'false', '--noEmit', '--project', 'tsconfig.json'],
      {
        cwd: root,
        encoding: 'utf8',
        env,
        timeout: TTSC_PROCESS_TIMEOUT_MS,
      },
    );
    assert.ifError(result.error);
    const output = stripVTControlCharacters(result.stdout + result.stderr);
    assert.equal(result.status, 2, output);
    assert.doesNotMatch(output, /Cannot find|TS2307|TS2593/u);
    const lines = output.split(/\r?\n/u);
    const matches = (rule: string) =>
      lines
        .filter((line) => line.includes('[' + rule + ']'))
        .map((line) => line.split(':')[0].replace(/\\/gu, '/'))
        .sort();
    assert.deepEqual(
      matches(runner + '/no-focused-tests'),
      [...shared, ...target].sort(),
      output,
    );
    assert.deepEqual(
      matches('wordpress/no-global-active-element'),
      ['src/edit.js'],
      output,
    );
    assert.deepEqual(
      matches('typescript/method-signature-style'),
      ['src/editor.tsx'],
      output,
    );
    const reported = new Set(
      Array.from(
        output.matchAll(/\[((?:vitest|jest)\/[\w-]+)\]/gu),
        (match) => match[1],
      ),
    );
    assert.equal(reported.size, count, output);
    assert.ok(
      [...reported].every((name) => name.startsWith(runner + '/')),
      output,
    );
    assert.ok(
      lines.some(
        (line) =>
          line.includes('warning') &&
          line.includes('[' + runner + '/no-disabled-tests]'),
      ),
      output,
    );
  }
}

function verifySafeI18nFixes(
  fixtureRoot: string,
  ttscBinary: string,
  env: NodeJS.ProcessEnv,
): void {
  const source = `const value = 'two';
const __ = (text = '') => text;
__(\`Choose 2-4 items\`);
__(\`Choose \${value} from 2-4 items\`);
__('State-of-the-art pages 1-5 and 10-15');
__('1' + '-2');
__(' hello ' + 'world ');
__(" It's okay ");
`;
  const expected = `const value = 'two';
const __ = (text = '') => text;
__(\`Choose 2–4 items\`);
__(\`Choose \${value} from 2–4 items\`);
__('State-of-the-art pages 1–5 and 10–15');
__('1' + '-2');
__(' hello ' + 'world ');
__(" It's okay ");
`;
  const fixturePath = path.join(fixtureRoot, 'fixture.tsx');
  const configPath = path.join(fixtureRoot, 'lint.config.mjs');
  const savedConfig = fs.readFileSync(configPath, 'utf8');
  try {
    fs.writeFileSync(fixturePath, source);
    fs.writeFileSync(
      configPath,
      `import plugin from '@wp-typia/ttsc-lint-plugin-wp';

export default {
  plugins: { wordpress: plugin },
  rules: {
    'wordpress/i18n-hyphenated-range': 'error',
    'wordpress/i18n-no-flanking-whitespace': 'error',
  },
};
`,
    );
    const result = spawnSync(
      ttscBinary,
      ['fix', '--pretty', 'false', '--project', 'tsconfig.json'],
      {
        cwd: fixtureRoot,
        encoding: 'utf8',
        env,
        timeout: TTSC_PROCESS_TIMEOUT_MS,
      },
    );
    assert.ifError(result.error);
    assert.notEqual(result.status, 0, 'cross-boundary ranges are not fixable');
    assert.match(
      `${result.stdout}${result.stderr}`,
      /\[wordpress\/i18n-hyphenated-range\]/u,
    );
    assert.equal(
      fs.readFileSync(fixturePath, 'utf8'),
      expected,
      'safe fixes must preserve template boundaries, non-range hyphens, join spacing, and quotes',
    );
  } finally {
    fs.writeFileSync(fixturePath, fixtureSource);
    fs.writeFileSync(configPath, savedConfig);
  }
}

async function prepareUpstreamPackage(): Promise<string> {
  const cacheParent = path.join(repoRoot, 'node_modules/.cache');
  const cacheRoot = path.join(
    cacheParent,
    `wp-typia-eslint-plugin-${UPSTREAM_VERSION}`,
  );
  fs.mkdirSync(cacheParent, { recursive: true });
  if (fs.existsSync(cacheRoot)) {
    const extractedRoot = validateUpstreamCache(cacheRoot);
    await prepareUpstreamTheme(cacheRoot, extractedRoot);
    await installPinnedGlobals(cacheRoot, extractedRoot, {
      networkTimeoutMs: NETWORK_TIMEOUT_MS,
    });
    return extractedRoot;
  }

  const stagingRoot = fs.mkdtempSync(
    path.join(cacheParent, `.wp-typia-eslint-plugin-${UPSTREAM_VERSION}-`),
  );
  const response = await fetch(UPSTREAM_TARBALL, {
    signal: AbortSignal.timeout(NETWORK_TIMEOUT_MS),
  });
  assert.equal(response.ok, true, `Unable to download ${UPSTREAM_TARBALL}`);
  const tarball = Buffer.from(await response.arrayBuffer());
  const integrity = `sha512-${crypto.createHash('sha512').update(tarball).digest('base64')}`;
  assert.equal(
    integrity,
    UPSTREAM_INTEGRITY,
    `@wordpress/eslint-plugin ${UPSTREAM_VERSION} tarball integrity mismatch`,
  );
  const tarballPath = path.join(stagingRoot, 'package.tgz');
  fs.writeFileSync(tarballPath, tarball);
  execFileSync('tar', ['-xzf', tarballPath, '-C', stagingRoot], {
    timeout: NETWORK_TIMEOUT_MS,
  });
  validateUpstreamCache(stagingRoot);

  try {
    fs.renameSync(stagingRoot, cacheRoot);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code !== 'EEXIST' && code !== 'ENOTEMPTY') {
      throw error;
    }
  } finally {
    if (fs.existsSync(stagingRoot)) {
      fs.rmSync(stagingRoot, { force: true, recursive: true });
    }
  }
  const extractedRoot = validateUpstreamCache(cacheRoot);
  await prepareUpstreamTheme(cacheRoot, extractedRoot);
  await installPinnedGlobals(cacheRoot, extractedRoot, {
    networkTimeoutMs: NETWORK_TIMEOUT_MS,
  });
  return extractedRoot;
}

async function prepareUpstreamTheme(
  cacheRoot: string,
  upstreamRoot: string,
): Promise<void> {
  await installPinnedTarball({
    label: `@wordpress/theme ${UPSTREAM_THEME_VERSION}`,
    url: UPSTREAM_THEME_TARBALL,
    integrity: UPSTREAM_THEME_INTEGRITY,
    cachePath: path.join(cacheRoot, `theme-${UPSTREAM_THEME_VERSION}.tgz`),
    stagingParent: cacheRoot,
    stagingPrefix: `.wp-typia-theme-${UPSTREAM_THEME_VERSION}-`,
    destination: path.join(upstreamRoot, 'node_modules/@wordpress/theme'),
    verify: verifyUpstreamTheme,
    networkTimeoutMs: NETWORK_TIMEOUT_MS,
  });
}

function verifyUpstreamTheme(themeRoot: string): void {
  const metadata = JSON.parse(
    fs.readFileSync(path.join(themeRoot, 'package.json'), 'utf8'),
  ) as { name?: string; version?: string };
  assert.equal(metadata.name, '@wordpress/theme');
  assert.equal(metadata.version, UPSTREAM_THEME_VERSION);
}

function validateUpstreamCache(cacheRoot: string): string {
  const tarballPath = path.join(cacheRoot, 'package.tgz');
  assert.ok(
    fs.existsSync(tarballPath),
    `Missing cached upstream tarball at ${tarballPath}`,
  );
  const tarball = fs.readFileSync(tarballPath);
  const integrity = `sha512-${crypto.createHash('sha512').update(tarball).digest('base64')}`;
  assert.equal(
    integrity,
    UPSTREAM_INTEGRITY,
    `Cached @wordpress/eslint-plugin ${UPSTREAM_VERSION} tarball integrity mismatch`,
  );
  const extractedRoot = path.join(cacheRoot, 'package');
  const packageJsonPath = path.join(extractedRoot, 'package.json');
  const metadata = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8')) as {
    name?: string;
    version?: string;
  };
  assert.equal(metadata.name, '@wordpress/eslint-plugin');
  assert.equal(metadata.version, UPSTREAM_VERSION);
  return extractedRoot;
}

function verifyInvalidOptionsFailClosed(
  fixtureRoot: string,
  ttscBinary: string,
  env: NodeJS.ProcessEnv,
): void {
  const configPath = path.join(fixtureRoot, 'lint.config.mjs');
  const validConfig = fs.readFileSync(configPath, 'utf8');
  try {
    fs.writeFileSync(
      configPath,
      `import plugin from '@wp-typia/ttsc-lint-plugin-wp';

export default {
  plugins: { wordpress: plugin },
  rules: {
    'wordpress/components-no-missing-40px-size-prop': [
      'error',
      { checkLocalImports: 'yes' },
    ],
    'wordpress/components-no-unsafe-button-disabled': [
      'error',
      { checkLocalImports: 'yes' },
    ],
    'wordpress/dependency-group': ['error', 'sometimes'],
    'wordpress/exhaustive-deps': ['error', { additionalHooks: '[' }],
    'wordpress/i18n-text-domain': [
      'error',
      { allowedTextDomain: 42 },
    ],
    'wordpress/no-unsafe-wp-apis': ['error', 'invalid'],
    'wordpress/no-unsafe-render-order': [
      'error',
      { checkLocalImports: 'yes' },
    ],
    'wordpress/no-unused-vars-before-return': [
      'error',
      { excludePattern: '[' },
    ],
    'wordpress/use-import-as': ['error', 42],
    'wordpress/use-recommended-components': ['error', { allowUseWithCaution: 'yes' }],
  },
};
`,
    );
    const result = spawnSync(
      ttscBinary,
      ['--noEmit', '--pretty', 'false', '--project', 'tsconfig.json'],
      {
        cwd: fixtureRoot,
        encoding: 'utf8',
        env,
        timeout: TTSC_PROCESS_TIMEOUT_MS,
      },
    );
    assert.ifError(result.error);
    assert.notEqual(
      result.status,
      null,
      'invalid-options ttsc process was killed by a signal',
    );
    const output = `${result.stdout}${result.stderr}`;
    assert.notEqual(result.status, 0, 'invalid options must fail closed');
    assert.match(
      output,
      /\[wordpress\/components-no-missing-40px-size-prop\] Invalid wordpress\/components-no-missing-40px-size-prop options/u,
    );
    assert.match(
      output,
      /\[wordpress\/components-no-unsafe-button-disabled\] Invalid wordpress\/components-no-unsafe-button-disabled options/u,
    );
    assert.match(
      output,
      /\[wordpress\/dependency-group\] Invalid wordpress\/dependency-group options/u,
    );
    assert.match(
      output,
      /\[wordpress\/exhaustive-deps\] Invalid wordpress\/exhaustive-deps additionalHooks pattern/u,
    );
    assert.match(
      output,
      /\[wordpress\/i18n-text-domain\] Invalid wordpress\/i18n-text-domain options/u,
    );
    assert.match(
      output,
      /\[wordpress\/use-import-as\] Invalid wordpress\/use-import-as options/u,
    );
    assert.match(
      output,
      /\[wordpress\/use-recommended-components\] Invalid wordpress\/use-recommended-components options/u,
    );
    assert.match(
      output,
      /\[wordpress\/no-unsafe-wp-apis\] Usage of `__experimentalBlocked`/u,
    );
    assert.match(
      output,
      /\[wordpress\/no-unsafe-render-order\] Invalid wordpress\/no-unsafe-render-order options/u,
    );
    assert.match(
      output,
      /\[wordpress\/no-unused-vars-before-return\] Invalid wordpress\/no-unused-vars-before-return options/u,
    );
  } finally {
    fs.writeFileSync(configPath, validConfig);
  }
}

function verifyBehaviorDowngradesRemainRequired(
  fixtureRoot: string,
  ttscBinary: string,
  env: NodeJS.ProcessEnv,
): void {
  const fixturePath = path.join(fixtureRoot, 'fixture.tsx');
  const configPath = path.join(fixtureRoot, 'lint.config.mjs');
  const validFixture = fs.readFileSync(fixturePath, 'utf8');
  const validConfig = fs.readFileSync(configPath, 'utf8');
  try {
    fs.writeFileSync(
      fixturePath,
      `const error = 'outer';
try {
  throw new Error('inner');
} catch (error) {
  console.log(error);
}
console.log(error);
`,
    );
    fs.writeFileSync(
      configPath,
      `export default {
  rules: {
    'no-shadow': 'error',
  },
};
`,
    );
    const result = spawnSync(
      ttscBinary,
      ['--noEmit', '--pretty', 'false', '--project', 'tsconfig.json'],
      {
        cwd: fixtureRoot,
        encoding: 'utf8',
        env,
        timeout: TTSC_PROCESS_TIMEOUT_MS,
      },
    );
    assert.ifError(result.error);
    assert.notEqual(
      result.status,
      null,
      'behavior-downgrade ttsc process was killed by a signal',
    );
    const output = `${result.stdout}${result.stderr}`;
    assert.notEqual(
      result.status,
      0,
      'documented behavior downgrades must remain observable until removed',
    );
    assert.match(
      output,
      /Rule "no-shadow" panicked/u,
      'Review the no-shadow exclusion if the underlying engine has changed.',
    );
  } finally {
    fs.writeFileSync(fixturePath, validFixture);
    fs.writeFileSync(configPath, validConfig);
  }
}

// Verifies the runner (ttsc format) and compiler (ttsc typecheck)
// classifications recorded in the compatibility manifest: every claimed
// formatter concern must be normalized by `ttsc format`, and every claimed
// compiler rule must surface its TypeScript diagnostic under `ttsc check`.
function verifyRunnerAndCompilerCoverage(
  fixtureRoot: string,
  ttscBinary: string,
  env: NodeJS.ProcessEnv,
): void {
  const configPath = path.join(fixtureRoot, 'lint.config.mjs');
  const tsconfigPath = path.join(fixtureRoot, 'tsconfig.json');
  const validConfig = fs.readFileSync(configPath, 'utf8');
  const validTsconfig = fs.readFileSync(tsconfigPath, 'utf8');
  const formatProbePath = path.join(fixtureRoot, 'format-coverage.ts');
  // The formatter may rewrite any program file, so snapshot every fixture
  // the tsconfig lists and restore them afterwards.
  const snapshotPaths =
    (JSON.parse(validTsconfig) as { files?: string[] }).files ?? [];
  const snapshots = new Map(
    snapshotPaths.map((name) => {
      const filePath = path.join(fixtureRoot, name);
      return [filePath, fs.readFileSync(filePath, 'utf8')] as const;
    }),
  );
  try {
    // One violation per runner-classified stylistic rule.
    fs.writeFileSync(
      formatProbePath,
      [
        '// semi / indent / comma-dangle / object-curly-spacing',
        'const semiMissing = 1',
        '    const misIndented = 2',
        'const trailing = [',
        '  1,',
        '  2',
        ']',
        'const curly = {value: trailing.length}',
        '// brace-style',
        'if (curly) {',
        '  void 0',
        '}',
        'else {',
        '  void 1',
        '}',
        '// no-multiple-empty-lines / no-trailing-spaces / eol-last',
        '',
        '',
        'void misIndented;   ',
        '// quotes / arrow-parens',
        "const quoted = 'single'",
        'const parensless = flag => flag ? quoted : quoted',
        'void semiMissing; void parensless;',
      ].join('\n'),
    );
    fs.writeFileSync(configPath, 'export default { rules: {} };\n');
    const tsconfig = JSON.parse(validTsconfig) as { files?: string[] };
    tsconfig.files = [
      ...(tsconfig.files ?? []).filter(
        (name) =>
          name !== './fixture.tsx' &&
          !scriptTargets.some(({ filePath }) => name === './' + filePath),
      ),
      './format-coverage.ts',
    ];
    fs.writeFileSync(tsconfigPath, `${JSON.stringify(tsconfig, null, 2)}\n`);

    const formatResult = spawnSync(
      ttscBinary,
      ['format', '--pretty', 'false', '--project', 'tsconfig.json'],
      {
        cwd: fixtureRoot,
        encoding: 'utf8',
        env,
        timeout: TTSC_PROCESS_TIMEOUT_MS,
      },
    );
    assert.ifError(formatResult.error);
    assert.equal(
      formatResult.status,
      0,
      `ttsc format failed:\n${formatResult.stdout}${formatResult.stderr}`,
    );
    const formatted = fs.readFileSync(formatProbePath, 'utf8');
    const formatterExpectations: ReadonlyArray<
      [rule: string, pattern: RegExp]
    > = [
      ['semi', /const semiMissing = 1;\n/u],
      // Anchored so the untouched four-space indented probe line cannot
      // satisfy the assertion.
      ['indent', /^const misIndented = 2;$/mu],
      ['comma-dangle', /const trailing = \[1, 2\];/u],
      ['object-curly-spacing', /const curly = \{ value: trailing\.length \};/u],
      ['quotes', /const quoted = "single";/u],
      ['arrow-parens', /const parensless = \(flag\) =>/u],
    ];
    for (const [rule, pattern] of formatterExpectations) {
      assert.ok(
        pattern.test(formatted),
        `ttsc format no longer normalizes the ${rule} concern (expected ${String(pattern)}):\n${formatted}\n${formatResult.stdout}${formatResult.stderr}`,
      );
    }
    assert.ok(
      !/ $/mu.test(formatted),
      'ttsc format left trailing whitespace behind',
    );
    assert.ok(
      !/\n\n\n/u.test(formatted),
      'ttsc format left multiple empty lines behind',
    );
    assert.ok(
      formatted.endsWith('\n'),
      'ttsc format did not restore the final newline',
    );

    // brace-style deliberately stays unsupported: ttsc format normalizes it
    // only on 0.26.x, so no single expectation holds across the supported
    // range. Revisit once the minimum supported ttsc release catches up.
  } finally {
    fs.rmSync(formatProbePath, { force: true });
    for (const [filePath, contents] of snapshots) {
      fs.writeFileSync(filePath, contents);
    }
    fs.writeFileSync(configPath, validConfig);
    fs.writeFileSync(tsconfigPath, validTsconfig);
  }
}

// The react plugin version is not hard-coded: the oracle accepts whatever
// satisfies the eslint-plugin-react range that the pinned
// @wordpress/eslint-plugin declares, so a routine lockfile bump keeps the
// oracle working while a range change fails loudly.
function satisfiesReactRange(version: string): boolean {
  const parsed = /^(\d+)\.(\d+)\.(\d+)/u.exec(version);
  assert.ok(parsed, `Unsupported eslint-plugin-react version ${version}`);
  const [, major, minor, patch] = parsed;
  const range = /^\^(\d+)\.(\d+)\.(\d+)$/u.exec(WP_REACT_RANGE);
  assert.ok(range, `Unsupported range shape ${WP_REACT_RANGE}`);
  const [, rMajor, rMinor, rPatch] = range;
  return (
    major === rMajor &&
    (Number(minor) > Number(rMinor) ||
      (minor === rMinor && Number(patch) >= Number(rPatch)))
  );
}

// Prefers a directly resolvable eslint-plugin-react install and only falls
// back to Bun's store layout, which is a Bun implementation detail.
function resolveReactPluginRoot(): string {
  const candidates: string[] = [];
  const directPath = path.join(repoRoot, 'node_modules/eslint-plugin-react');
  if (fs.existsSync(path.join(directPath, 'package.json'))) {
    candidates.push(directPath);
  }
  const storeRoot = path.join(repoRoot, 'node_modules/.bun');
  if (fs.existsSync(storeRoot)) {
    candidates.push(
      ...fs
        .readdirSync(storeRoot)
        .filter(
          (name) =>
            name.startsWith('eslint-plugin-react@') &&
            name.includes('+') &&
            !name.endsWith('.node'),
        )
        .map((name) =>
          path.join(storeRoot, name, 'node_modules/eslint-plugin-react'),
        ),
    );
  }
  for (const pluginRoot of candidates) {
    const metadata = JSON.parse(
      fs.readFileSync(path.join(pluginRoot, 'package.json'), 'utf8'),
    ) as { name?: string; version?: string };
    if (
      metadata.name === 'eslint-plugin-react' &&
      metadata.version !== undefined &&
      satisfiesReactRange(metadata.version)
    ) {
      return pluginRoot;
    }
  }
  assert.fail(
    'eslint-plugin-react satisfying the @wordpress/eslint-plugin range must be installed (checked node_modules and the Bun store)',
  );
}

function parseTtscDiagnostics(output: string) {
  const diagnostics: Array<{
    column: number;
    file: string;
    line: number;
    message: string;
    ruleId: string | null;
  }> = [];
  const lines = stripVTControlCharacters(output).split(/\r?\n/);
  const pattern =
    /^([\w.@/-]+\.(?:[cm]?[jt]s|[jt]sx)):(\d+):(\d+) - error TS\d+: \[wordpress\/([^\]]+)\] (.*)$/u;
  for (let index = 0; index < lines.length; index += 1) {
    const match = pattern.exec(lines[index] ?? '');
    if (!match) {
      continue;
    }
    const messageLines = [match[5] ?? ''];
    let next = index + 1;
    for (; next < lines.length; next += 1) {
      const line = lines[next] ?? '';
      if (line === '' || pattern.test(line)) {
        break;
      }
      messageLines.push(line);
    }
    index = next - 1;
    diagnostics.push({
      column: Number(match[3]),
      file: path.basename(match[1] ?? ''),
      line: Number(match[2]),
      message: messageLines.join('\n').trim(),
      ruleId: ttscRuleIdAlias(`@wordpress/${match[4]}`),
    });
  }
  return diagnostics;
}

function compareDiagnostic(
  left: {
    column: number;
    file?: string;
    line: number;
    message: string;
    ruleId: string | null;
  },
  right: {
    column: number;
    file?: string;
    line: number;
    message: string;
    ruleId: string | null;
  },
) {
  return (
    (left.file ?? '').localeCompare(right.file ?? '') ||
    left.line - right.line ||
    left.column - right.column ||
    (left.ruleId ?? '').localeCompare(right.ruleId ?? '') ||
    left.message.localeCompare(right.message)
  );
}
