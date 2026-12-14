import { expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  assertWordPressDiagnostics,
  smokeWordPressLint,
} from '../../scripts/lib/wordpress-lint-smoke.mjs';

const diagnostics = [
  "block-check.ts:2:22 [wordpress/i18n-text-domain] Invalid text domain 'wp-typia-wrong-domain'",
  'block-check.ts:3:22 [wordpress/i18n-plural-placeholder]',
  'block-check.ts:4:23 [wordpress/no-global-active-element]',
  'block-check.ts:5:28 [typescript/method-signature-style]',
  'editor.test.jsx:1:8 [no-var]',
  "selector.tsx:4:34 [wordpress/exhaustive-deps] React Hook useSelect has a missing dependency: 'postId'.",
  'selector.tsx:2:1 [wordpress/jsdoc-require-param]',
  'selector.tsx:6:26 [wordpress/click-events-have-key-events]',
  'selector.tsx:6:26 [wordpress/no-static-element-interactions]',
];

test('a compiler failure alone cannot pass the WordPress lint smoke', () => {
  expect(() =>
    assertWordPressDiagnostics('error TS2307: Missing module'),
  ).toThrow();
  const output = diagnostics.join('\n');
  expect(() => assertWordPressDiagnostics(output)).not.toThrow();
  expect(() =>
    assertWordPressDiagnostics(output.replace(/:/gu, '\u001b[0m:')),
  ).not.toThrow();
  for (const prefix of ['src/probe/', 'C:\\project\\src\\probe\\']) {
    const scoped = diagnostics.map((item) => prefix + item).join('\n');
    expect(() => assertWordPressDiagnostics(scoped, 'src/probe')).not.toThrow();
    expect(() => assertWordPressDiagnostics(scoped, 'src/other')).toThrow();
  }
  expect(() =>
    assertWordPressDiagnostics(
      output.replace(/block-check\.ts/gu, 'my-block-check.ts'),
    ),
  ).toThrow();
  for (const extra of [
    'selector.tsx:7:22 [wordpress/role-supports-aria-props]',
    'selector.tsx:4:34 [react/exhaustive-deps]',
  ]) {
    expect(() => assertWordPressDiagnostics(output + '\n' + extra)).toThrow();
  }
  expect(() =>
    assertWordPressDiagnostics(output.replace('postId', 'store')),
  ).toThrow();
  for (const missing of diagnostics) {
    expect(() =>
      assertWordPressDiagnostics(output.replace(missing, '')),
    ).toThrow();
  }
  expect(() =>
    assertWordPressDiagnostics(
      output.replace('wp-typia-wrong-domain', 'valid-domain'),
    ),
  ).toThrow();
  expect(() =>
    assertWordPressDiagnostics(
      output + '\neditor.test.jsx:1:8 [wordpress/no-global-active-element]',
    ),
  ).toThrow();
});

test('lint probes are removed on a failed or successful diagnostic comparison', () => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'wordpress-lint-'));
  const src = path.join(cwd, 'src');
  try {
    fs.mkdirSync(src);
    fs.writeFileSync(path.join(src, 'block-check.ts'), 'project-owned');
    fs.writeFileSync(
      path.join(cwd, 'package.json'),
      JSON.stringify({
        private: true,
        scripts: { 'check:code': 'node probe.cjs' },
      }),
    );
    for (const valid of [true, false]) {
      fs.writeFileSync(
        path.join(cwd, 'probe.cjs'),
        [
          "const fs = require('node:fs');",
          "const dir = fs.readdirSync('src').find((file) => file.startsWith('wp-lint-smoke-'));",
          "const block = fs.readFileSync('src/' + dir + '/block-check.ts', 'utf8');",
          "if (!block.includes('my-domain')) throw new Error('Missing domain');",
          'console.error(' +
            JSON.stringify(valid ? diagnostics : ['failed early']) +
            ".map((line) => 'src/' + dir + '/' + line).join('\\n'));",
          'process.exitCode = 2;',
        ].join('\n'),
      );
      const verify = () => smokeWordPressLint(cwd, 'my-domain');
      if (valid) expect(verify).not.toThrow();
      else expect(verify).toThrow('Expected one');
      expect(fs.readdirSync(src)).toEqual(['block-check.ts']);
      expect(fs.readFileSync(path.join(src, 'block-check.ts'), 'utf8')).toBe(
        'project-owned',
      );
    }
  } finally {
    fs.rmSync(cwd, { recursive: true, force: true });
  }
});
