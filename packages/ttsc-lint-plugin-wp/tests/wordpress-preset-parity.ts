import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { stripVTControlCharacters } from 'node:util';

import type { ESLint } from 'eslint';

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
function prepareReference(consumerRoot: string) {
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
  const { ESLint: Reference } = resolve('eslint') as typeof import('eslint');
  const wp = resolve('@wordpress/eslint-plugin') as {
    configs: { recommended: ESLint.Options['overrideConfig'] };
  };
  assert.ok(Array.isArray(wp.configs.recommended));
  return new Reference({
    cwd: root,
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
    /^(?:react-hooks|jsx-a11y|jsdoc)\//u.test(source)
  ) {
    ports.set(source, target);
  }
}

// Compare only the replacement rules. Other rules still run so duplicate host
// diagnostics and panics in a real project config are visible.
export async function verifyEcosystem(
  consumerRoot: string,
  ttscBinary: string,
  env: NodeJS.ProcessEnv,
): Promise<void> {
  const reference = prepareReference(consumerRoot);
  const root = fs.mkdtempSync(path.join(consumerRoot, 'ecosystem-'));
  try {
    fs.cpSync(path.join(fixtures, 'compiled-preset'), root, {
      recursive: true,
    });
    fs.cpSync(path.join(fixtures, 'ecosystem'), path.join(root, 'src'), {
      recursive: true,
    });
    const config = path.join(root, 'tsconfig.json');
    const { compilerOptions } = JSON.parse(fs.readFileSync(config, 'utf8')) as {
      compilerOptions: Record<string, unknown>;
    };
    fs.writeFileSync(
      config,
      JSON.stringify({ compilerOptions, include: ['src/**/*'] }),
    );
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
        expected.push(
          key(file, message.line, target, message.severity, message.message),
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
    assert.doesNotMatch(
      output,
      /panicked|\[react\/exhaustive-deps\]|\[jsx-a11y\/(?:click-events-have-key-events|no-static-element-interactions|role-supports-aria-props)\]| - error TS\d+: (?!\[)/u,
    );
    const actual: string[] = [];
    const targets = new Set(ports.values());
    for (const match of output.matchAll(
      /^src\/([^:]+):(\d+):\d+ - (error|warning) TS\d+: \[([^\]]+)\] (.*)$/gmu,
    )) {
      const [, file, line, level, target, message] = match;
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
    assert.deepEqual(actual.sort(), expected.sort());
    console.log(
      'Matched',
      actual.length,
      'WordPress preset diagnostics across',
      ports.size,
      'ecosystem rule(s).',
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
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
