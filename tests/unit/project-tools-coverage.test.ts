import { afterAll, describe, expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import {
  alignCliCoverage,
  listProjectToolsTestFiles,
  planCoverageRetry,
  readBunTestSummary,
  readJunitReport,
  runTestsWithCliCoverage,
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

  // The shape bun 1.4 writes with --reporter=junit, including a nested
  // describe block and a class name with an escaped and a raw `>`.
  const junit = `<?xml version="1.0" encoding="UTF-8"?>
<testsuites name="bun test" tests="4" assertions="2" failures="2" skipped="0" time="0.2">
  <testsuite name="tests/b.test.ts" file="tests/b.test.ts" tests="1" assertions="1" failures="0" skipped="0" time="0.001">
    <testcase name="b passes" classname="" time="0.0001" file="tests/b.test.ts" line="2" assertions="1" />
  </testsuite>
  <testsuite name="tests/a.test.ts" file="tests/a.test.ts" tests="3" assertions="1" failures="2" skipped="0" time="0.2">
    <testsuite name="group" file="tests/a.test.ts" line="2" tests="3" assertions="1" failures="2" skipped="0" time="0.2">
      <testcase name="passes" classname="group" time="0.0001" file="tests/a.test.ts" line="3" assertions="1" />
      <testcase name="times out" classname="group &gt; inner" time="0.1" file="tests/a.test.ts" line="4" assertions="0">
        <failure type="TimeoutError" message="test timed out" />
      </testcase>
      <testcase name="reads &quot;output&quot;" classname="group > inner" time="0.1" file="tests/a.test.ts" line="8" assertions="0">
        <failure type="Error" message="Expected JSON output">Error: Expected JSON output&#10;</failure>
      </testcase>
    </testsuite>
  </testsuite>
</testsuites>
`;

  test('reads the test files and failed cases of a bun JUnit report', () => {
    const report = readJunitReport(junit);

    expect([...report.files].sort()).toEqual([
      'tests/a.test.ts',
      'tests/b.test.ts',
    ]);
    expect(report.failed).toEqual([
      { file: 'tests/a.test.ts', name: 'group > inner > times out' },
      { file: 'tests/a.test.ts', name: 'group > inner > reads "output"' },
    ]);
  });

  test('reads the failure and error counts that end bun test output', () => {
    expect(
      readBunTestSummary(
        '(fail) slow [5006.12ms]\n\n 1222 pass\n 7 fail\n 3 expect() calls\nRan 1229 tests across 89 files. [4161.73s]\n',
      ),
    ).toEqual({ errors: 0, failures: 7 });
    expect(
      readBunTestSummary(
        '\u001b[32m 1 pass\u001b[0m\n\u001b[31m 2 fail\u001b[0m\n\u001b[31m 1 error\u001b[0m\n',
      ),
    ).toEqual({ errors: 1, failures: 2 });
    expect(readBunTestSummary('bun test v1.4.5\nKilled\n')).toBeUndefined();
  });

  test('runs failed test files again only when the report explains every failure', () => {
    const report = readJunitReport(junit);
    const testFiles = [
      path.join('tests', 'a.test.ts'),
      path.join('tests', 'b.test.ts'),
    ];

    expect(
      planCoverageRetry(report, { errors: 0, failures: 2 }, testFiles),
    ).toEqual({ files: ['tests/a.test.ts'] });
    // A file that does not load is reported outside any test case.
    expect(
      planCoverageRetry(report, { errors: 1, failures: 3 }, testFiles),
    ).toEqual({
      reason: 'bun test reported 1 error(s) outside a test case.',
    });
    expect(
      planCoverageRetry(report, { errors: 0, failures: 2 }, [
        ...testFiles,
        path.join('tests', 'c.test.ts'),
      ]),
    ).toEqual({
      reason: 'The JUnit report has no results for tests/c.test.ts.',
    });
    expect(
      planCoverageRetry(report, { errors: 0, failures: 3 }, testFiles),
    ).toEqual({
      reason: 'bun test reported 3 failure(s), and the JUnit report names 2.',
    });
    expect(planCoverageRetry(report, undefined, testFiles)).toEqual({
      reason: 'bun test printed no result summary.',
    });
    expect(
      planCoverageRetry(
        {
          failed: [{ name: 'no file' }],
          files: new Set(['tests/a.test.ts', 'tests/b.test.ts']),
        },
        { errors: 0, failures: 1 },
        testFiles,
      ),
    ).toEqual({
      reason: 'The JUnit report does not name the file of every failed test.',
    });
  });

  // Runs real bun test processes. FAKE_CLI_COVERAGE stands in for the hook.
  async function runFakeCoverage(name: string, failingTest: string) {
    const root = path.join(tempRoot, name);
    writeFile(
      path.join(root, 'tests', 'cli.test.ts'),
      `import { expect, test } from 'bun:test';\n${failingTest}\n`,
    );
    writeFile(
      path.join(root, 'tests', 'other.test.ts'),
      "import { expect, test } from 'bun:test';\ntest('passes', () => expect(1).toBe(1));\n",
    );
    const env: NodeJS.ProcessEnv = { ...process.env, GITHUB_ACTIONS: 'true' };
    delete env.FAKE_CLI_COVERAGE;
    let log = '';
    const collect = { write: (chunk: string) => ((log += chunk), true) };
    const status = await runTestsWithCliCoverage({
      coverageArgs: [],
      cwd: root,
      env,
      hookEnv: { FAKE_CLI_COVERAGE: '1' },
      junitReport: path.join(root, 'coverage', 'junit.xml'),
      output: { stderr: collect, stdout: collect },
      testFiles: [
        path.join('tests', 'cli.test.ts'),
        path.join('tests', 'other.test.ts'),
      ],
    });
    return { log, status };
  }

  test('passes when the failed tests pass again without the hook', async () => {
    const { log, status } = await runFakeCoverage(
      'retry-passes',
      "test('only fails while recording', () => expect(process.env.FAKE_CLI_COVERAGE).toBeUndefined());",
    );

    expect(status).toBe(0);
    expect(log).toContain(
      'Running this test file again without CLI coverage: tests/cli.test.ts',
    );
    expect(log).toContain(
      '::warning title=Project Tools coverage::This test failed only while CLI coverage was recorded, so its CLI coverage is incomplete: tests/cli.test.ts: only fails while recording',
    );
  });

  test('fails when the failed tests fail again without the hook', async () => {
    const { log, status } = await runFakeCoverage(
      'retry-fails',
      "test('always fails', () => expect(1).toBe(2));",
    );

    expect(status).not.toBe(0);
    expect(log).toContain(
      'Running this test file again without CLI coverage: tests/cli.test.ts',
    );
    expect(log).not.toContain('::warning');
  });

  test('fails without a second run when a test file does not load', async () => {
    const { log, status } = await runFakeCoverage(
      'retry-load-error',
      "import './missing-module';\ntest('never runs', () => expect(1).toBe(1));",
    );

    expect(status).not.toBe(0);
    expect(log).toContain(
      'The tests failed, and they cannot run again without CLI coverage:',
    );
    expect(log).not.toContain('again without CLI coverage: tests/');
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
