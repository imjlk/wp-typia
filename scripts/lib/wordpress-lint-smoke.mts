import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { stripVTControlCharacters } from 'node:util';

import { getNpmCommand } from '../publish-package-utils.mjs';

/** Require the contributor, its project domain and both scoped overrides. */
export function assertWordPressDiagnostics(
  output: string,
  probeDir = '',
): void {
  const lines = stripVTControlCharacters(output).split(/\r?\n/u);
  const reports = (file: string, rule: string) => {
    const relative = path.posix.join(probeDir, file);
    return lines.filter((line) => {
      if (!line.includes('[' + rule + ']')) return false;
      const location = /^(.*?):\d+:\d+\b/u.exec(line)?.[1].replace(/\\/gu, '/');
      return location === relative || location?.endsWith('/' + relative);
    });
  };
  const expected = [
    ['block-check.ts', 'wordpress/i18n-text-domain'],
    ['block-check.ts', 'wordpress/i18n-plural-placeholder'],
    ['block-check.ts', 'wordpress/no-global-active-element'],
    ['block-check.ts', 'typescript/method-signature-style'],
    ['editor.test.jsx', 'no-var'],
    ['selector.tsx', 'wordpress/exhaustive-deps'],
    ['selector.tsx', 'wordpress/jsdoc-require-param'],
    ['selector.tsx', 'wordpress/click-events-have-key-events'],
    ['selector.tsx', 'wordpress/no-static-element-interactions'],
  ];
  for (const [file, rule] of expected) {
    assert.equal(
      reports(file, rule).length,
      1,
      `Expected one ${rule} in ${file}.\n${output}`,
    );
  }
  assert.match(
    reports('block-check.ts', 'wordpress/i18n-text-domain')[0],
    /Invalid text domain 'wp-typia-wrong-domain'/u,
  );
  assert.match(
    reports('selector.tsx', 'wordpress/exhaustive-deps')[0],
    /useSelect.*'postId'/u,
  );
  assert.equal(reports('selector.tsx', 'react/exhaustive-deps').length, 0);
  assert.equal(
    reports('selector.tsx', 'wordpress/role-supports-aria-props').length,
    0,
  );
  assert.equal(
    reports('editor.test.jsx', 'wordpress/no-global-active-element').length,
    0,
    'WordPress exempts JS and JSX tests from the global active element rule.',
  );
}

/** Run before the normal passing check so leftover probe files also fail CI. */
export function smokeWordPressLint(
  cwd: string,
  textDomain: string,
  env: NodeJS.ProcessEnv = process.env,
): void {
  const dir = fs.mkdtempSync(path.join(cwd, 'src', 'wp-lint-smoke-'));
  try {
    const domain = JSON.stringify(textDomain);
    fs.writeFileSync(
      path.join(dir, 'block-check.ts'),
      [
        "import { __, _n } from '@wordpress/i18n';",
        "export const wrong = __('Wrong', 'wp-typia-wrong-domain');",
        "export const label = _n('One post', 'Many posts', 2, " + domain + ');',
        'export const active = document.activeElement;',
        'export interface Methods { reload(): string; }',
        '',
      ].join('\n'),
      { flag: 'wx' },
    );
    fs.writeFileSync(
      path.join(dir, 'editor.test.jsx'),
      'export var current = document.activeElement;\n',
      { flag: 'wx' },
    );
    fs.writeFileSync(
      path.join(dir, 'selector.tsx'),
      [
        'declare function useSelect(get: () => number, deps: number[]): number;',
        '/** Read the post ID. */',
        'export function usePost(postId: number) {',
        '  return useSelect(() => postId, []);',
        '}',
        'export const clickable = <div onClick={() => undefined} />;',
        'export const meter = <div role="progressbar" aria-valuemin={0} />;',
        '',
      ].join('\n'),
      { flag: 'wx' },
    );
    const result = spawnSync(getNpmCommand(), ['run', 'check:code'], {
      cwd,
      env,
      encoding: 'utf8',
      maxBuffer: 4 * 1024 * 1024,
    });
    assert.ifError(result.error);
    const output = result.stdout + result.stderr;
    assert.ok(result.status !== null && result.status !== 0, output);
    assertWordPressDiagnostics(output, 'src/' + path.basename(dir));
    console.log(
      `Verified WordPress lint for ${textDomain}, including selectors, JSDoc, accessible controls and file overrides.`,
    );
  } finally {
    fs.rmSync(dir, { force: true, recursive: true });
  }
}
