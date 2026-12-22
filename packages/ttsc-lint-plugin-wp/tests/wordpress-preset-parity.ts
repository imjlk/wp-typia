import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { stripVTControlCharacters } from 'node:util';

import type { ESLint } from 'eslint';

import { renderReactTables } from '../scripts/upstream-react.js';
import { renderJsdocTypes } from '../scripts/upstream-jsdoc.js';
import { renderAccessibilityData } from '../scripts/upstream-accessibility.js';
import {
  UPSTREAM_THEME_VERSION,
  UPSTREAM_VERSION,
} from '../scripts/upstream-wordpress.js';
import { compatibilityManifest } from '../src/compatibility.js';

const fixtures = path.join(import.meta.dirname, 'fixtures');
const timeout = 300_000;

// The ESLint parser still uses the JS TypeScript API. Keep that dependency
// isolated from the packed TypeScript 7 / ttsc consumer and the Bun workspace.
function prepareReference(consumerRoot: string, fixtureRoot: string) {
  const root = path.join(
    path.dirname(consumerRoot),
    'wp-typia-eslint-recommended',
  );
  const spec = JSON.stringify({
    private: true,
    dependencies: {
      '@wordpress/eslint-plugin': UPSTREAM_VERSION,
      '@wordpress/theme': UPSTREAM_THEME_VERSION,
      eslint: '10.16.0',
      prettier: '3.10.1',
      typescript: 'npm:@typescript/typescript6@6.0.2',
      'typescript-eslint': '8.75.0',
    },
    overrides: {
      'eslint-plugin-react-hooks': '7.1.1',
      'eslint-plugin-jsx-a11y': '6.10.2',
      'eslint-plugin-jsdoc': '64.5.4',
      'aria-query': '5.3.2',
      'axobject-query': '4.1.0',
    },
  });
  const marker = path.join(root, '.install-key');
  const manifest = path.join(root, 'package.json');
  if (!fs.existsSync(marker) || fs.readFileSync(marker, 'utf8') !== spec) {
    fs.rmSync(root, { recursive: true, force: true });
    fs.mkdirSync(root, { recursive: true });
    fs.writeFileSync(manifest, spec);
    execFileSync(
      'npm',
      ['install', '--ignore-scripts', '--no-audit', '--no-fund'],
      {
        cwd: root,
        timeout,
        stdio: 'pipe',
      },
    );
    fs.writeFileSync(marker, spec);
  }
  const resolve = createRequire(manifest);
  assert.equal(
    fs.readFileSync(
      path.join(import.meta.dirname, '../rules/accessibility_data.go'),
      'utf8',
    ),
    renderAccessibilityData(
      path.join(root, 'node_modules/@wordpress/eslint-plugin'),
    ),
    'Regenerate the ARIA tables from the pinned accessibility data.',
  );
  assert.equal(
    fs.readFileSync(
      path.join(import.meta.dirname, '../rules/jsdoc_data.go'),
      'utf8',
    ),
    renderJsdocTypes(path.join(root, 'node_modules/@wordpress/eslint-plugin')),
    'Regenerate the WordPress JSDoc type list.',
  );
  assert.equal(
    fs.readFileSync(
      path.join(import.meta.dirname, '../rules/react_properties_data.go'),
      'utf8',
    ),
    renderReactTables(path.join(root, 'node_modules/@wordpress/eslint-plugin')),
    'Regenerate the React property and deprecation tables from the reference installation.',
  );
  const { ESLint: Reference } = resolve('eslint') as typeof import('eslint');
  const wp = resolve('@wordpress/eslint-plugin') as {
    configs: { recommended: ESLint.Options['overrideConfig'] };
  };
  assert.ok(Array.isArray(wp.configs.recommended));
  return new Reference({
    cwd: fixtureRoot,
    overrideConfigFile: true,
    overrideConfig: [
      { files: ['**/*.{js,jsx,ts,tsx}'] },
      ...wp.configs.recommended,
    ],
  });
}

const ports = new Map<string, string>();
for (const { source, target, kind } of compatibilityManifest.compatibility) {
  if (
    kind === 'contributor' &&
    target &&
    (source === 'array-callback-return' || source === 'import/no-duplicates' ||
      source === 'react/no-deprecated' || source === 'react/no-unknown-property' || source === 'react/require-render-return' ||
      /^(?:react-hooks|jsx-a11y|jsdoc)\//u.test(source))
  ) {
    ports.set(source, target);
  }
}

async function verifyCoverage(reference: ESLint) {
  const preset = compatibilityManifest.compiledPresets.recommended;
  for (const [file, enabled, native, remaining] of [
    ['src/edit.tsx', 132, 126, 5],
    ['src/view.js', 144, 132, 11],
    ['src/view.test.jsx', 142, 130, 11],
  ] as const) {
    const { rules } = (await reference.calculateConfigForFile(file)) as {
      rules: Record<string, [number, ...unknown[]]>;
    };
    const active = Object.keys(rules).filter((id) => rules[id][0] !== 0);
    assert.equal(active.length, enabled, file);
    assert.equal(
      active.filter((id) => preset.supportedRules.includes(id)).length,
      native,
      file,
    );
    assert.equal(
      active.filter((id) => preset.unsupportedRules.includes(id)).length,
      remaining,
      file,
    );
    assert.equal(
      active.filter((id) => preset.runnerRules.includes(id)).length,
      1,
      file,
    );
    assert.equal(
      preset.optionDowngrades.filter(({ source }) => active.includes(source))
        .length,
      8,
      file,
    );
    const effective: Record<string, unknown> = {};
    for (const entry of preset.entries) {
      if (
        !entry.files ||
        entry.files.some((pattern) => new Bun.Glob(pattern).match(file))
      ) {
        Object.assign(effective, entry.rules);
      }
    }
    for (const [source, target] of ports) {
      if (source === 'import/no-duplicates' && !file.endsWith('.tsx')) {
        assert.equal(rules[source], undefined);
        continue;
      }
      const level = ['off', 'warn', 'error'][rules[source][0]];
      const setting = effective[target];
      assert.equal(
        Array.isArray(setting) ? setting[0] : setting,
        level,
        source,
      );
    }
  }
}

// Compare only the replacement rules. Other rules still run so duplicate host
// diagnostics and panics in a real project config are visible.
export async function verifyEcosystem(
  consumerRoot: string,
  ttscBinary: string,
  env: NodeJS.ProcessEnv,
): Promise<void> {
  const root = fs.mkdtempSync(path.join(consumerRoot, 'ecosystem-'));
  try {
    const reference = prepareReference(consumerRoot, root);
    await verifyCoverage(reference);
    fs.cpSync(path.join(fixtures, 'compiled-preset'), root, {
      recursive: true,
    });
    fs.cpSync(path.join(fixtures, 'ecosystem'), path.join(root, 'src'), {
      recursive: true,
    });
    // Verify Windows line endings without relying on checkout settings.
    const windows = path.join(root, 'src/edge.ts');
    fs.writeFileSync(
      windows,
      fs.readFileSync(windows, 'utf8').replace(/\r?\n/gu, '\r\n'),
    );
    const config = path.join(root, 'tsconfig.json');
    const { compilerOptions } = JSON.parse(fs.readFileSync(config, 'utf8')) as {
      compilerOptions: Record<string, unknown>;
    };
    fs.writeFileSync(
      config,
      JSON.stringify({ compilerOptions, include: ['src/**/*'] }),
    );
    const referenceLocations: string[] = [];
    const contributorLocations: string[] = [];
    const seen = new Set<string>();
    const expected: string[] = [];
    for (const file of fs.readdirSync(path.join(root, 'src'))) {
      if (file.endsWith('.d.ts')) continue;
      const source = fs.readFileSync(path.join(root, 'src', file), 'utf8');
      const [result] = await reference.lintText(source, {
        filePath: 'src/' + file,
      });
      assert.ok(result);
      assert.equal(result.fatalErrorCount, 0, JSON.stringify(result.messages));
      for (const message of result.messages) {
        if (!message.ruleId) continue;
        const target = ports.get(message.ruleId);
        if (!target) continue;
        seen.add(message.ruleId);
        if (message.ruleId === 'react/no-deprecated') {
          referenceLocations.push(
            [file, message.line, message.column, message.message].join(':'),
          );
        }
        let detail = message.message;
        if (message.ruleId === 'import/no-duplicates') {
          // ESLint prints the resolved file path. The contributor reports the
          // module specifier as written, even when a different alias matched.
          const line = source.split(/\r?\n/u)[message.line - 1] ?? '';
          const specifier = line.match(/'([^']+)';$/u)?.[1];
          assert.ok(specifier);
          detail = detail.replace(/^'[^']+' /u, "'" + specifier + "' ");
        }
        expected.push(
          key(file, message.line, target, message.severity, detail),
        );
      }
    }
    assert.deepEqual(
      [...seen].sort(),
      [...ports.keys()].sort(),
      'Exercise every replacement against WordPress.',
    );
    const result = spawnSync(
      ttscBinary,
      ['--noEmit', '--pretty', 'false', '--project', 'tsconfig.json'],
      {
        cwd: root,
        encoding: 'utf8',
        env,
        timeout,
      },
    );
    assert.ifError(result.error);
    assert.equal(result.signal, null);
    const output = stripVTControlCharacters(result.stdout + result.stderr);
    assert.equal(result.status, 2, output);
    assert.doesNotMatch(
      output,
      /panicked|\[react\/exhaustive-deps\]|\[jsx-a11y\/(?:anchor-is-valid|click-events-have-key-events|no-static-element-interactions|role-supports-aria-props)\]| - error TS\d+: (?!\[)/u,
    );
    assert.doesNotMatch(
      output,
      /^src\/duplicate-imports\.ts:\d+:.*\[no-duplicate-imports\]/mu,
    );
    const actual: string[] = [];
    const targets = new Set(ports.values());
    for (const match of output.matchAll(
      /^src\/([^:]+):(\d+):(\d+) - (error|warning) TS\d+: \[([^\]]+)\] (.*)$/gmu,
    )) {
      const [, file, line, column, level, target, message] = match;
      if (target === 'wordpress/no-deprecated') {
        contributorLocations.push([file, line, column, message].join(':'));
      }
      if (file && target && targets.has(target)) {
        actual.push(
          key(
            file,
            Number(line),
            target,
            level === 'error' ? 2 : 1,
            message ?? '',
          ),
        );
      }
    }
    const matched = compareDiagnostics(expected, actual);
    assert.deepEqual(contributorLocations.sort(), referenceLocations.sort());
    verifyPropertyFixes(root, ttscBinary, env, compilerOptions);
    console.log(
      'Matched',
      matched,
      'WordPress preset diagnostics across',
      ports.size,
      'ecosystem rule(s). Verified runtime.tsx and anchor-values.jsx separately.',
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

function verifyPropertyFixes(
  root: string,
  binary: string,
  env: NodeJS.ProcessEnv,
  compilerOptions: Record<string, unknown>,
) {
  const file = path.join(root, 'src/properties.jsx');
  const original = fs.readFileSync(file, 'utf8');
  fs.writeFileSync(
    path.join(root, 'tsconfig.json'),
    JSON.stringify({ compilerOptions, files: ['src/properties.jsx'] }),
  );
  fs.writeFileSync(
    path.join(root, 'lint.config.mjs'),
    [
      "import plugin from '@wp-typia/ttsc-lint-plugin-wp';",
      'export default { plugins: { wordpress: plugin },',
      "  rules: { 'wordpress/no-unknown-property': 'error' } };",
    ].join('\n'),
  );
  const result = spawnSync(
    binary,
    ['fix', '--pretty', 'false', '--project', 'tsconfig.json'],
    { cwd: root, encoding: 'utf8', env, timeout },
  );
  assert.ifError(result.error);
  const output = result.stdout + result.stderr;
  assert.equal(result.status, 2, output);
  assert.doesNotMatch(output, /panicked/u);
  // Only distinct, unambiguous spellings can change. Keep two conflicting
  // attributes for review even when both could resolve to className.
  assert.equal(
    fs.readFileSync(file, 'utf8'),
    original
      .replace('class="banner" tabindex', 'className="banner" tabIndex')
      .replace('<label for=', '<label htmlFor=')
      .replace('xlink:href=', 'xlinkHref=')
      .replace('stroke-width=', 'strokeWidth='),
    output,
  );
}

function key(
  file: string,
  line: number,
  target: string,
  severity: number,
  message: string,
) {
  return [file, line, target, severity, message.split('. ')[0]].join(' ');
}

// Keep both outputs exact for cases where the pinned ESLint rules differ
// from the behavior of rendered JSX or values passed to React.
function compareDiagnostics(reference: string[], native: string[]) {
  const file = 'runtime.tsx';
  const runtime = (entry: string) =>
    entry.startsWith(file + ' ') || entry.startsWith('anchor-values.jsx ');
  const hook = (line: number, message: string) =>
    key(file, line, 'wordpress/exhaustive-deps', 1, 'React Hook ' + message);
  const anchor = key(
    file,
    23,
    'wordpress/anchor-is-valid',
    2,
    'Anchor used as a button',
  );
  const invalidLink = (line: number, missing = false) =>
    key(
      'anchor-values.jsx',
      line,
      'wordpress/anchor-is-valid',
      2,
      missing
        ? 'The href attribute is required for an anchor to be keyboard accessible'
        : 'The href attribute requires a valid value to be accessible',
    );
  const missing = (line: number, name: string, caller = 'useSelect') =>
    hook(line, caller + " has a missing dependency: '" + name + "'");
  const missingEffect = (line: number, name: string) =>
    missing(line, name, 'useEffect');
  const assertion = (line: number, name: string) => [
    missing(line, name),
    hook(line, 'useSelect has a complex expression in the dependency array'),
  ];
  assert.deepEqual(
    reference.filter(runtime).sort(),
    [
      anchor,
      invalidLink(5),
      invalidLink(6),
      ...assertion(5, 'postId'),
      ...assertion(6, 'row'),
      ...assertion(7, 'postId'),
      missing(8, 'row'),
      ...assertion(9, 'postId'),
      missingEffect(16, 'submit'),
      key(
        file,
        23,
        'wordpress/role-supports-aria-props',
        2,
        'The attribute aria-checked is not supported by the role link',
      ),
      ...[34, 35, 36, 45].map((line) =>
        hook(
          line,
          'useEffect received a function whose dependencies are unknown',
        ),
      ),
    ].sort(),
  );
  const links = [23, 24];
  const media = [25, 26, 27, 28];
  assert.deepEqual(
    native.filter(runtime).sort(),
    [
      anchor,
      // A later spread may supply a URL. React omits boolean href values.
      invalidLink(4, true),
      invalidLink(5),
      invalidLink(8, true),
      invalidLink(9, true),
      invalidLink(10, true),
      missing(8, 'row.postId'),
      missingEffect(39, 'publish'),
      missingEffect(40, 'publish'),
      missingEffect(48, 'ref'),
      missingEffect(51, 'start'),
      missingEffect(54, 'dispatch'),
      ...links.map((line) =>
        key(
          file,
          line,
          'wordpress/no-static-element-interactions',
          2,
          'Avoid non-native interactive elements',
        ),
      ),
      ...[...links, ...media].map((line) =>
        key(
          file,
          line,
          'wordpress/click-events-have-key-events',
          2,
          'Visible, non-interactive elements with click handlers must have at least one keyboard listener.',
        ),
      ),
    ].sort(),
  );
  const shared = (entry: string) => !runtime(entry);
  const matched = native.filter(shared);
  assert.deepEqual(matched.sort(), reference.filter(shared).sort());
  return matched.length;
}
