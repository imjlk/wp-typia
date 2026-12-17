import { afterAll, describe, expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import {
  alignCliCoverage,
  listProjectToolsTestFiles,
  withCliCoverageHook,
} from '../../scripts/run-project-tools-coverage';

const repoRoot = path.resolve(import.meta.dir, '..', '..');
const tempRoot = fs.mkdtempSync(
  path.join(os.tmpdir(), 'wp-typia-cli-coverage-'),
);

afterAll(() => {
  fs.rmSync(tempRoot, { force: true, recursive: true });
});

function writeFile(filePath: string, contents: string) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, contents);
}

// A repository layout with the hook, a Project Tools build, another module
// and a `wp-typia` entrypoint that loads both.
function createFakeRepository(name: string) {
  const root = path.join(tempRoot, name);
  const hookPath = path.join(root, 'scripts', 'record-cli-coverage.mjs');
  writeFile(
    hookPath,
    fs.readFileSync(
      path.join(repoRoot, 'scripts', 'record-cli-coverage.mjs'),
      'utf8',
    ),
  );
  writeFile(
    path.join(root, 'packages', 'wp-typia-project-tools', 'dist', 'tool.js'),
    'export function run(value) {\n  return value ? "yes" : "no";\n}\n',
  );
  writeFile(
    path.join(root, 'other', 'helper.js'),
    'export const helper = () => 1;\n',
  );
  const program =
    "import { run } from '../../wp-typia-project-tools/dist/tool.js';\n" +
    "import { helper } from '../../../other/helper.js';\n" +
    'console.log(run(helper()));\n';
  writeFile(
    path.join(root, 'packages', 'wp-typia', 'bin', 'wp-typia.js'),
    program,
  );
  writeFile(path.join(root, 'packages', 'other', 'bin', 'other.js'), program);
  return { hookPath, root };
}

function runWithHook(root: string, hookPath: string, entrypoint: string) {
  const outputDirectory = path.join(root, 'coverage-output');
  const result = spawnSync('node', [entrypoint], {
    encoding: 'utf8',
    env: {
      ...process.env,
      NODE_OPTIONS: withCliCoverageHook(undefined, hookPath),
      WP_TYPIA_CLI_COVERAGE_DIR: outputDirectory,
    },
  });
  return { outputDirectory, result };
}

describe('Project Tools CLI coverage', () => {
  test('adds the hook to NODE_OPTIONS without dropping other flags', () => {
    const hookPath = path.join(tempRoot, 'with space', 'hook.mjs');
    const flag = `--import=${pathToFileURL(hookPath).href}`;

    expect(flag).not.toContain(' ');
    expect(withCliCoverageHook(undefined, hookPath)).toBe(flag);
    expect(withCliCoverageHook('  ', hookPath)).toBe(flag);
    expect(withCliCoverageHook('--max-old-space-size=4096', hookPath)).toBe(
      `--max-old-space-size=4096 ${flag}`,
    );
  });

  test('keeps CLI hits only on the lines the bun test report counts', () => {
    // bun writes paths relative to the package, c8 relative to the repository.
    const testLcov = [
      'TN:',
      'SF:src/run.ts',
      'DA:2,0',
      'DA:3,4',
      'DA:5,0',
      'LF:3',
      'LH:1',
      'end_of_record',
      'TN:',
      'SF:../other/src/index.ts',
      'DA:1,1',
      'end_of_record',
      '',
    ].join('\n');
    const cliLcov = [
      'TN:',
      'SF:packages/tools/src/run.ts',
      'FN:2,run',
      'FNDA:1,run',
      'FNF:1',
      'FNH:1',
      'DA:1,1',
      'DA:2,1',
      'DA:3,0',
      'DA:4,1',
      'DA:5,1',
      'BRDA:2,0,0,1',
      'BRDA:2,0,1,0',
      'BRF:2',
      'BRH:1',
      'LF:5',
      'LH:4',
      'end_of_record',
      'TN:',
      'SF:packages/tools/src/cli-only.ts',
      'DA:1,1',
      'LF:1',
      'LH:1',
      'end_of_record',
      '',
    ].join('\n');

    expect(
      alignCliCoverage(cliLcov, testLcov, {
        cli: '/repo',
        test: '/repo/packages/tools',
      }),
    ).toBe(
      [
        'TN:',
        'SF:packages/tools/src/run.ts',
        'DA:2,1',
        'DA:3,0',
        'DA:5,1',
        'LF:3',
        'LH:2',
        'end_of_record',
        '',
      ].join('\n'),
    );
    expect(
      alignCliCoverage(
        cliLcov,
        'TN:\nSF:src/other.ts\nDA:1,1\nend_of_record\n',
        {
          cli: '/repo',
          test: '/repo/packages/tools',
        },
      ),
    ).toBe('');
  });

  test('runs every top-level Project Tools test file', () => {
    const files = listProjectToolsTestFiles();

    expect(files.length).toBeGreaterThan(0);
    expect(files).toEqual([...files].sort());
    expect(files).toContain(path.join('tests', 'migration-doctor.test.ts'));
    expect(
      files.every((file) => /^tests[\\/][^\\/]+\.test\.ts$/u.test(file)),
    ).toBe(true);
  });

  test('records only the Project Tools build from wp-typia CLI processes', () => {
    const { hookPath, root } = createFakeRepository('cli');
    const { outputDirectory, result } = runWithHook(
      root,
      hookPath,
      path.join(root, 'packages', 'wp-typia', 'bin', 'wp-typia.js'),
    );

    expect(result.status).toBe(0);
    expect(result.stdout).toBe('yes\n');
    const files = fs.readdirSync(outputDirectory);
    expect(files).toHaveLength(1);
    const coverage = JSON.parse(
      fs.readFileSync(path.join(outputDirectory, files[0]!), 'utf8'),
    ) as {
      result: Array<{
        functions: Array<{ functionName: string; ranges: unknown[] }>;
        url: string;
      }>;
    };
    expect(coverage.result.map(({ url }) => url)).toEqual([
      pathToFileURL(
        path.join(
          root,
          'packages',
          'wp-typia-project-tools',
          'dist',
          'tool.js',
        ),
      ).href,
    ]);
    // Block coverage, which c8 needs for branch and line counts.
    expect(
      coverage.result[0]!.functions.some(
        ({ functionName, ranges }) =>
          functionName === 'run' && ranges.length > 1,
      ),
    ).toBe(true);
  });

  test('leaves other node processes alone', () => {
    const { hookPath, root } = createFakeRepository('other');
    const { outputDirectory, result } = runWithHook(
      root,
      hookPath,
      path.join(root, 'packages', 'other', 'bin', 'other.js'),
    );

    expect(result.status).toBe(0);
    expect(result.stdout).toBe('yes\n');
    expect(fs.existsSync(outputDirectory)).toBe(false);
  });
});
