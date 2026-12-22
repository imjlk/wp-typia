import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { stripVTControlCharacters } from 'node:util';

import { TTSC_LINT_CONFIG_FILENAMES } from '../shared/ttsc-lint-config.js';
import type { DoctorCheck } from './cli-doctor.js';

const rules = [
  'wordpress/i18n-text-domain',
  'wordpress/exhaustive-deps',
  'wordpress/click-events-have-key-events',
] as const;

const probe = [
  'declare function __(text: string, domain: string): string;',
  'declare function useSelect(get: () => number, deps: number[]): number;',
  "export const wrong = __('Wrong', 'wp-typia-wrong-domain');",
  '/** Read the post ID. */',
  'export function usePost(postId: number) {',
  '  return useSelect(() => postId, []);',
  '}',
  'export const clickable = <div onClick={() => undefined} />;',
  '',
].join('\n');

function result(
  status: 'fail' | 'pass',
  code: string,
  detail: string,
): DoctorCheck {
  return {
    scope: 'workspace',
    label: 'WordPress lint probe',
    code: 'wordpress-lint-probe-' + code,
    status,
    detail,
  };
}

function inspect(
  root: string,
  file: string,
  exit: number,
  output: string,
): DoctorCheck {
  const lines = stripVTControlCharacters(output).split(/\r?\n/u);
  const diagnostics: string[] = [];
  for (const line of lines) {
    const match = /^(.*?):\d+:\d+ - (?:error|warning) TS\d+: (.*)$/u.exec(line);
    if (match && path.resolve(root, match[1]!) === file) {
      diagnostics.push(match[2]!);
    }
  }
  const typeError = lines.find((line) => /\berror TS\d+: (?!\[)/u.test(line));
  if (typeError) {
    return result(
      'fail',
      'typescript',
      'TypeScript reported ' + typeError.match(/TS\d+/u)?.[0] +
        '. Resolve type or configuration errors with `ttsc check --noEmit` and retry.',
    );
  }
  if (exit !== 0 && diagnostics.length === 0 && !lines.some((line) =>
    /TS\d+: \[/u.test(line),
  )) {
    return result(
      'fail',
      'execution',
      `ttsc exited with code ${exit} before reporting any lint diagnostics. Run \`ttsc check --noEmit\` to inspect the compiler and plugin setup.`,
    );
  }
  const missing = rules.filter((rule) =>
    !diagnostics.some((line) =>
      line.startsWith('[' + rule + '] ') &&
      (rule !== 'wordpress/i18n-text-domain' || line.includes("Invalid text domain 'wp-typia-wrong-domain'")) &&
      (rule !== 'wordpress/exhaustive-deps' || (line.includes('useSelect') && line.includes("'postId'"))),
    ),
  );
  if (missing.length > 0) {
    return result(
      'fail',
      'missing',
      `Missing ${missing.join(', ')}. Check tsconfig.json coverage of src/**/*.tsx, the WordPress preset and its text domain.`,
    );
  }
  return result('pass', 'active', 'Detected ' + rules.join(', ') + '.');
}

/** Run only the installed local compiler, never an install or a package script. */
function execute(root: string): DoctorCheck {
  const src = path.join(root, 'src');
  if (
    !fs.lstatSync(src, { throwIfNoEntry: false })?.isDirectory() ||
    !fs.existsSync(path.join(root, 'tsconfig.json')) ||
    !TTSC_LINT_CONFIG_FILENAMES.some((name) => fs.existsSync(path.join(root, name)))
  ) {
    return result(
      'fail',
      'project',
      'Run from a project root with a local src directory, tsconfig.json and ttsc lint configuration.',
    );
  }
  const pkg = path.join(root, 'node_modules', 'ttsc');
  const manifest = path.join(pkg, 'package.json');
  const bin = fs.existsSync(manifest)
    ? (JSON.parse(fs.readFileSync(manifest, 'utf8')) as {
        bin?: { ttsc?: string };
      }).bin?.ttsc
    : undefined;
  const launcher = bin && path.resolve(pkg, bin);
  if (
    !launcher ||
    !launcher.startsWith(pkg + path.sep) ||
    !fs.existsSync(launcher)
  ) {
    return result(
      'fail',
      'compiler',
      'Install the project dependencies including ttsc and @ttsc/lint first.',
    );
  }

  const dir = fs.mkdtempSync(path.join(src, 'wp-typia-probe-'));
  const file = path.join(dir, 'check.tsx');
  try {
    fs.writeFileSync(file, probe, { flag: 'wx' });
    const child = spawnSync(
      'node',
      [launcher, 'check', '--noEmit', '--pretty', 'false'],
      {
        cwd: root,
        encoding: 'utf8',
        timeout: 180_000,
        maxBuffer: 4 * 1024 * 1024,
      },
    );
    if (child.error || child.status === null) {
      return result(
        'fail',
        'execution',
        child.error?.message ?? 'ttsc was interrupted.',
      );
    }
    return inspect(
      root,
      file,
      child.status,
      child.stdout + '\n' + child.stderr,
    );
  } finally {
    fs.rmSync(file, { force: true });
    fs.rmdirSync(dir);
  }
}

/** Opt-in because loading a project's ttsc plugins executes local code. */
export function probeWordPressLint(cwd: string): DoctorCheck {
  try {
    return execute(fs.realpathSync(cwd));
  } catch (error) {
    return result(
      'fail',
      'execution',
      error instanceof Error ? error.message : String(error),
    );
  }
}
