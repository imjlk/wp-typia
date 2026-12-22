import { afterAll, describe, expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import {
  alignCliCoverage,
  findUnhandledErrors,
  findUnconfirmedTests,
  type JunitReport,
  listProjectToolsTestFiles,
  planCoverageRetry,
  planTimedOutTestSelection,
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
      {
        file: 'tests/a.test.ts',
        name: 'group > inner > times out',
        timedOut: true,
      },
      {
        file: 'tests/a.test.ts',
        name: 'group > inner > reads "output"',
        timedOut: false,
      },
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

  // bun test output in GitHub Actions, as the coverage job printed it when two
  // doctor tests timed out and kept running.
  const unhandledError = [
    '# Unhandled error between tests',
    '-------------------------------',
    'error: Command failed: node packages/wp-typia/bin/wp-typia.js add binding-source',
    ' signal: "SIGTERM",',
    '-------------------------------',
  ];
  const summary = (failures: number, errors: number) =>
    [
      '',
      ' 1222 pass',
      ` ${failures} fail`,
      ...(errors > 0 ? [` ${errors} error${errors === 1 ? '' : 's'}`] : []),
      'Ran 1229 tests across 89 files. [4441.53s]',
    ].join('\n');

  test('traces errors between tests to the test file that printed them', () => {
    const testFiles = [
      path.join('tests', 'a.test.ts'),
      path.join('tests', 'b.test.ts'),
    ];
    const output = [
      unhandledError[0],
      '::group::tests/a.test.ts:',
      'killed 1 dangling process',
      '(fail) a > times out [20007.12ms]',
      '  ^ this test timed out after 20000ms.',
      ...unhandledError,
      // Not a test file of this run.
      '::group::tests/other.test.ts:',
      ...unhandledError,
      '::endgroup::',
      ...unhandledError,
      // The job log shows the group commands this way.
      '##[group]tests/a.test.ts:',
      ...unhandledError,
      '##[endgroup]',
      // Outside GitHub Actions, with terminal colors.
      '\u001b[1mtests/b.test.ts:\u001b[0m',
      'Expected:',
      ...unhandledError,
      summary(1, 6),
    ].join('\n');

    expect(findUnhandledErrors(output, testFiles)).toEqual({
      files: new Map([
        ['tests/a.test.ts', 2],
        ['tests/b.test.ts', 1],
      ]),
      untraced: 3,
    });
  });

  test('runs test files again only when every failure comes from a timeout', () => {
    const testFiles = [
      path.join('tests', 'a.test.ts'),
      path.join('tests', 'b.test.ts'),
    ];
    const files = new Set(['tests/a.test.ts', 'tests/b.test.ts']);
    const timedOut: JunitReport = {
      cases: [],
      failed: [{ file: 'tests/a.test.ts', name: 'a > slow', timedOut: true }],
      files,
    };
    const timeoutWithError = [
      '::group::tests/a.test.ts:',
      '(fail) a > slow [20007.12ms]',
      '  ^ this test timed out after 20000ms.',
      ...unhandledError,
      '::endgroup::',
      '::group::tests/b.test.ts:',
      '(pass) b > passes [1.00ms]',
      '::endgroup::',
    ];

    expect(
      planCoverageRetry(timedOut, timeoutWithError.join('\n'), testFiles),
    ).toEqual({
      reason: 'bun test printed no result summary.',
    });
    expect(
      planCoverageRetry(
        timedOut,
        [...timeoutWithError, summary(1, 1)].join('\n'),
        testFiles,
      ),
    ).toEqual({ files: ['tests/a.test.ts'], tests: [] });
    // Tests time out in two files, and one file prints two errors.
    expect(
      planCoverageRetry(
        {
          cases: [],
          failed: [
            { file: 'tests/b.test.ts', name: 'b > slow', timedOut: true },
            { file: 'tests/a.test.ts', name: 'a > slow', timedOut: true },
          ],
          files,
        },
        [
          ...timeoutWithError.slice(0, 3),
          ...unhandledError,
          ...unhandledError,
          '::endgroup::',
          '::group::tests/b.test.ts:',
          '(fail) b > slow [5004.00ms]',
          '::endgroup::',
          summary(2, 2),
        ].join('\n'),
        testFiles,
      ),
    ).toEqual({
      files: ['tests/a.test.ts', 'tests/b.test.ts'],
      tests: [],
    });
    // A file that does not load has no results and an error.
    expect(
      planCoverageRetry(
        timedOut,
        [...timeoutWithError, summary(2, 2)].join('\n'),
        [...testFiles, path.join('tests', 'c.test.ts')],
      ),
    ).toEqual({
      reason: 'The JUnit report has no results for tests/c.test.ts.',
    });
    expect(
      planCoverageRetry(
        timedOut,
        [...timeoutWithError, summary(3, 1)].join('\n'),
        testFiles,
      ),
    ).toEqual({
      reason: 'bun test reported 3 failure(s), and the JUnit report names 1.',
    });
    expect(
      planCoverageRetry(
        { cases: [], failed: [{ name: 'no file', timedOut: true }], files },
        [...timeoutWithError, summary(1, 1)].join('\n'),
        testFiles,
      ),
    ).toEqual({
      reason: 'The JUnit report does not name the file of every failed test.',
    });
    expect(
      planCoverageRetry(
        {
          cases: [],
          failed: [
            ...timedOut.failed,
            {
              file: 'tests/b.test.ts',
              name: 'b > reads "output"',
              timedOut: false,
            },
          ],
          files,
        },
        [...timeoutWithError, summary(2, 1)].join('\n'),
        testFiles,
      ),
    ).toEqual({
      reason:
        'This test failed for a reason other than a timeout: tests/b.test.ts: b > reads "output".',
    });
    expect(
      planCoverageRetry(
        timedOut,
        [...timeoutWithError, ...unhandledError, summary(1, 2)].join('\n'),
        testFiles,
      ),
    ).toEqual({
      reason:
        'bun test reported 2 error(s) outside a test case, and 1 of them appear in the output of a test file.',
    });
    expect(
      planCoverageRetry(
        timedOut,
        [
          ...timeoutWithError.slice(0, 3),
          '::endgroup::',
          '::group::tests/b.test.ts:',
          ...unhandledError,
          '::endgroup::',
          summary(1, 1),
        ].join('\n'),
        testFiles,
      ),
    ).toEqual({
      reason:
        'bun test reported an error outside a test case in tests/b.test.ts, where no test timed out.',
    });
    expect(
      planCoverageRetry({ cases: [], failed: [], files }, summary(0, 0), testFiles),
    ).toEqual({ reason: 'bun test failed, and no test timed out.' });
  });

  // Runs real bun test processes. FAKE_CLI_COVERAGE stands in for the hook.
  async function runFakeCoverage(name: string, failingTest: string) {
    const root = path.join(tempRoot, name);
    writeFile(
      path.join(root, 'tests', 'cli.test.ts'),
      failingTest.startsWith('import ')
        ? failingTest
        : `import { expect, test } from 'bun:test';\n${failingTest}\n`,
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

  test('passes when the timed-out tests pass again without the hook', async () => {
    // Like a CLI test under the hook: bun stops the slow child at the
    // timeout, and the test throws after bun has moved on.
    const { log, status } = await runFakeCoverage(
      'retry-passes',
      [
        "import { spawnSync } from 'node:child_process';",
        "test('times out while recording', async () => {",
        '  await Bun.sleep(1);',
        '  const delay = process.env.FAKE_CLI_COVERAGE ? 5000 : 0;',
        '  const child = spawnSync(process.execPath, [',
        "    '-e',",
        '    `setTimeout(() => {}, ${delay})`,',
        '  ]);',
        '  expect(child.status).toBe(0);',
        '}, 1000);',
      ].join('\n'),
    );

    expect(status).toBe(0);
    expect(log).toContain('# Unhandled error between tests');
    expect(log).toContain(
      'Running this timed-out test again without CLI coverage: tests/cli.test.ts: times out while recording',
    );
    expect(log).toContain(
      '::warning title=Project Tools coverage::This test timed out only while CLI coverage was recorded, so its CLI coverage is incomplete: tests/cli.test.ts: times out while recording',
    );
  });

  test('fails when the timed-out tests time out again without the hook', async () => {
    const { log, status } = await runFakeCoverage(
      'retry-fails',
      "test('always times out', async () => { await Bun.sleep(400); }, 50);",
    );

    expect(status).not.toBe(0);
    expect(log).toContain(
      'Running this timed-out test again without CLI coverage: tests/cli.test.ts: always times out',
    );
    expect(log).not.toContain('::warning');
  });

  test('fails without a second run when a test fails for another reason', async () => {
    const { log, status } = await runFakeCoverage(
      'retry-other-failure',
      "test('fails while recording', () => expect(process.env.FAKE_CLI_COVERAGE).toBeUndefined());",
    );

    expect(status).not.toBe(0);
    expect(log).toContain(
      'The tests failed, and they cannot run again without CLI coverage. This test failed for a reason other than a timeout: tests/cli.test.ts: fails while recording.',
    );
    expect(log).not.toContain('again without CLI coverage: tests/');
  });

  test('fails without a second run when a test file does not load', async () => {
    const { log, status } = await runFakeCoverage(
      'retry-load-error',
      "import './missing-module';\ntest('never runs', () => expect(1).toBe(1));",
    );

    expect(status).not.toBe(0);
    expect(log).toContain(
      'The tests failed, and they cannot run again without CLI coverage. The JUnit report has no results for tests/cli.test.ts.',
    );
    expect(log).not.toContain('again without CLI coverage: tests/');
  });

  test('runs only the timed-out tests again, not the rest of their files', async () => {
    // The passing sibling appends a line each time it runs.
    const { log, status } = await runFakeCoverage(
      'retry-selected',
      [
        "import fs from 'node:fs';",
        "import { describe, expect, test } from 'bun:test';",
        "describe('group (a) [x]', () => {",
        "  test('passes beside the timeout', () => {",
        "    fs.appendFileSync('sibling-runs.txt', 'ran\\n');",
        '    expect(1).toBe(1);',
        '  });',
        "  test('times out (only) while recording + hook?', async () => {",
        '    await Bun.sleep(process.env.FAKE_CLI_COVERAGE ? 300 : 0);',
        '  }, 100);',
        '});',
      ].join('\n'),
    );
    const runs = fs
      .readFileSync(
        path.join(tempRoot, 'retry-selected', 'sibling-runs.txt'),
        'utf8',
      )
      .trim()
      .split('\n');

    expect(status).toBe(0);
    expect(log).toContain(
      'Running this timed-out test again without CLI coverage: tests/cli.test.ts: group (a) [x] > times out (only) while recording + hook?',
    );
    expect(runs).toHaveLength(1);
  });

  test('selects timed-out tests by the name bun matches, and confirms they ran', () => {
    const xml = (cases: string) =>
      `<?xml version="1.0" encoding="UTF-8"?>\n<testsuites name="bun test">\n${cases}\n</testsuites>\n`;
    const report = readJunitReport(
      xml(
        [
          '  <testsuite name="tests/a.test.ts" file="tests/a.test.ts">',
          '    <testsuite name="outer" file="tests/a.test.ts" line="2">',
          '      <testsuite name="inner (x)" file="tests/a.test.ts" line="3">',
          '        <testcase name="slow + one?" classname="inner (x) &gt; outer" line="4" file="tests/a.test.ts">',
          '          <failure type="TimeoutError" message="test timed out" />',
          '        </testcase>',
          '      </testsuite>',
          '    </testsuite>',
          '  </testsuite>',
          '  <testsuite name="tests/b.test.ts" file="tests/b.test.ts">',
          '    <testcase name="fast" classname="" line="2" file="tests/b.test.ts" />',
          '  </testsuite>',
        ].join('\n'),
      ),
    );
    const timedOut = report.cases.filter((testCase) => testCase.timedOut);
    expect(timedOut.map((testCase) => testCase.patternName)).toEqual([
      'outer inner (x) slow + one?',
    ]);
    const files = ['tests/a.test.ts'];
    const selection = planTimedOutTestSelection(report, timedOut, files);
    expect(selection).toMatchObject({
      pattern: '^(?:outer inner \\(x\\) slow \\+ one\\?)$',
    });
    if ('reason' in selection) {
      throw new Error(selection.reason);
    }

    const rerun = (body: string) =>
      findUnconfirmedTests(
        readJunitReport(
          xml(
            [
              '  <testsuite name="tests/a.test.ts" file="tests/a.test.ts">',
              '    <testsuite name="outer" file="tests/a.test.ts" line="2">',
              '      <testsuite name="inner (x)" file="tests/a.test.ts" line="3">',
              `        ${body}`,
              '      </testsuite>',
              '    </testsuite>',
              '  </testsuite>',
            ].join('\n'),
          ),
        ),
        selection.keys,
      );
    const testCase =
      '<testcase name="slow + one?" classname="inner (x) &gt; outer" line="4" file="tests/a.test.ts"';
    expect(rerun(`${testCase} />`)).toEqual([]);
    expect(rerun(`${testCase}>\n          <skipped />\n        </testcase>`)).toHaveLength(1);
    expect(
      rerun(
        `${testCase}>\n          <failure type="TimeoutError" message="test timed out" />\n        </testcase>`,
      ),
    ).toHaveLength(1);
    expect(rerun('')).toHaveLength(1);

    // A skipped test with the same name would run again, so the files do.
    const withSkipped = readJunitReport(
      xml(
        [
          '  <testsuite name="tests/a.test.ts" file="tests/a.test.ts">',
          '    <testcase name="slow" classname="" line="2" file="tests/a.test.ts">',
          '      <failure type="TimeoutError" message="test timed out" />',
          '    </testcase>',
          '    <testcase name="slow" classname="" line="6" file="tests/a.test.ts">',
          '      <skipped />',
          '    </testcase>',
          '  </testsuite>',
        ].join('\n'),
      ),
    );
    expect(
      planTimedOutTestSelection(
        withSkipped,
        withSkipped.cases.filter((testCase) => testCase.timedOut),
        files,
      ),
    ).toEqual({
      reason:
        'the same name also selects tests/a.test.ts: slow, which did not run or failed for another reason.',
    });
  });

  test('fails when the targeted rerun exits without a JUnit report', async () => {
    // The test exits the rerun process before bun writes its report, only
    // the first time it runs without the hook. Running the files again
    // would pass and hide that exit.
    const { log, status } = await runFakeCoverage(
      'retry-exits',
      [
        "import fs from 'node:fs';",
        "import { expect, test } from 'bun:test';",
        "test('times out while recording, then exits', async () => {",
        '  if (process.env.FAKE_CLI_COVERAGE) {',
        '    await Bun.sleep(300);',
        '    return;',
        '  }',
        "  if (!fs.existsSync('rerun-exited.txt')) {",
        "    fs.writeFileSync('rerun-exited.txt', 'exited');",
        '    process.exit(23);',
        '  }',
        '  expect(1).toBe(1);',
        '}, 100);',
      ].join('\n'),
    );

    expect(status).toBe(23);
    expect(log).toContain(
      'Running this timed-out test again without CLI coverage:',
    );
    expect(log).not.toContain('test file again without CLI coverage');
    expect(log).not.toContain('::warning');
  });

  test('fails when another test fails in the targeted rerun', async () => {
    // Both tests are named `shared`. Without the hook, the timed-out one is
    // skipped, and the other fails only the first time it runs without the
    // hook. Running the files again would pass and hide that failure.
    const { log, status } = await runFakeCoverage(
      'retry-other-fails',
      [
        "import fs from 'node:fs';",
        "import { expect, test } from 'bun:test';",
        "test.skipIf(!process.env.FAKE_CLI_COVERAGE)('shared', async () => {",
        '  await Bun.sleep(300);',
        '}, 100);',
        "test('shared', () => {",
        '  if (!process.env.FAKE_CLI_COVERAGE) {',
        "    if (!fs.existsSync('rerun-failed.txt')) {",
        "      fs.writeFileSync('rerun-failed.txt', 'failed');",
        "      throw new Error('fails only in the targeted rerun');",
        '    }',
        '  }',
        '  expect(1).toBe(1);',
        '});',
      ].join('\n'),
    );

    expect(status).not.toBe(0);
    expect(log).toContain(
      'Running this timed-out test again without CLI coverage:',
    );
    expect(log).not.toContain('test file again without CLI coverage');
    expect(log).not.toContain('::warning');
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
