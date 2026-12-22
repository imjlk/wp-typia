import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

// Runs every Project Tools test with coverage for
// `bun run test:coverage:project-tools`. `bun test --coverage` sees the code
// the tests import, but most migration and scaffold tests run the built
// `wp-typia` CLI in child `node` processes. A preload hook records those
// processes, and c8 maps the result to `src` through the build's source maps,
// so that script builds Project Tools with source maps first.
//
// Recording makes each CLI process slower, by 1.4 times for the median test
// and up to 3.7 times in CI, so a test with a tight timeout can time out only
// because of the hook. When tests time out, only those tests run again
// without the hook, selected with bun's `--test-name-pattern`. The run passes only if they pass there, and a warning names those
// tests, whose CLI coverage is incomplete. Every other failure fails the run
// without a second attempt: a test that fails for another reason, flaky or
// not, a test file that does not load, and an error outside a test case that
// does not come from a test that timed out.

const repoRoot = path.resolve(import.meta.dir, '..');
const packageRoot = path.join(repoRoot, 'packages', 'wp-typia-project-tools');
const coverageDirectory = path.join(packageRoot, 'coverage');
const cliCoverageHook = path.join(
  repoRoot,
  'scripts',
  'record-cli-coverage.mjs',
);
/** Raw V8 coverage from CLI processes, converted into `cli/lcov.info`. */
export const CLI_COVERAGE_RAW_DIRECTORY = path.join(
  coverageDirectory,
  'cli-v8',
);
export const CLI_COVERAGE_REPORT_DIRECTORY = path.join(
  coverageDirectory,
  'cli',
);

/** Adds the CLI coverage hook to NODE_OPTIONS and keeps any existing flags. */
export function withCliCoverageHook(
  nodeOptions: string | undefined,
  hookPath = cliCoverageHook,
): string {
  // A file URL keeps a path with spaces in one NODE_OPTIONS argument.
  const flag = `--import=${pathToFileURL(hookPath).href}`;
  const existing = nodeOptions?.trim();
  return existing ? `${existing} ${flag}` : flag;
}

interface LcovRecord {
  /** The `SF:` value as the report wrote it. */
  source: string;
  file: string;
  lines: Map<number, number>;
}

/** Line hits per file. Paths in the report are relative to `root`. */
function readLcov(lcov: string, root: string): LcovRecord[] {
  const records: LcovRecord[] = [];
  let current: LcovRecord | undefined;
  for (const line of lcov.split(/\r?\n/u)) {
    if (line.startsWith('SF:')) {
      const source = line.slice(3);
      current = { file: path.resolve(root, source), lines: new Map(), source };
      records.push(current);
    } else if (line.startsWith('DA:') && current) {
      const [lineNumber, hits] = line.slice(3).split(',').map(Number);
      current.lines.set(
        lineNumber,
        Math.max(current.lines.get(lineNumber) ?? 0, hits),
      );
    } else if (line === 'end_of_record') {
      current = undefined;
    }
  }
  return records;
}

/**
 * Keeps the CLI line hits on the lines that the `bun test` report counts.
 *
 * bun counts executable lines and reports no branches. c8 counts every
 * source line, including comments, blank lines, imports and the later lines
 * of a statement, most of them hit, and it reports branches. Uploaded as it
 * is, the CLI report would add tens of thousands of lines to Project Tools
 * coverage, and Codecov would mark lines that bun counts as hit as partial.
 * The kept report only adds hits to lines bun already counts. Files that no
 * test imports stay out of the upload, as they were before.
 */
export function alignCliCoverage(
  cliLcov: string,
  testLcov: string,
  roots: { cli: string; test: string },
): string {
  const counted = new Map<string, Set<number>>();
  for (const { file, lines } of readLcov(testLcov, roots.test)) {
    const known = counted.get(file) ?? new Set<number>();
    for (const lineNumber of lines.keys()) {
      known.add(lineNumber);
    }
    counted.set(file, known);
  }
  const records: string[] = [];
  for (const { file, lines, source } of readLcov(cliLcov, roots.cli)) {
    const known = counted.get(file);
    const kept = [...lines]
      .filter(([lineNumber]) => known?.has(lineNumber))
      .sort(([left], [right]) => left - right);
    if (kept.length === 0) {
      continue;
    }
    records.push(
      [
        'TN:',
        `SF:${source}`,
        ...kept.map(([lineNumber, hits]) => `DA:${lineNumber},${hits}`),
        `LF:${kept.length}`,
        `LH:${kept.filter(([, hits]) => hits > 0).length}`,
        'end_of_record',
      ].join('\n'),
    );
  }
  return records.length > 0 ? `${records.join('\n')}\n` : '';
}

export function listProjectToolsTestFiles(root = packageRoot): string[] {
  return fs
    .readdirSync(path.join(root, 'tests'))
    .filter((name) => name.endsWith('.test.ts'))
    .sort()
    .map((name) => path.join('tests', name));
}

export interface JunitReport {
  /** Every test case, in report order. */
  cases: JunitTestCase[];
  /** Every test file with results, relative to the directory bun ran in. */
  files: Set<string>;
  /** Failed test cases, with their file when the report names it. */
  failed: Array<{ file?: string; name: string; timedOut: boolean }>;
}

export interface JunitTestCase {
  file?: string;
  /** The `line` attribute, which tells apart tests with the same name. */
  line?: string;
  /** The test name as bun prints it after its describe blocks. */
  name: string;
  /** The failed cases, named as bun prints them: describe blocks, then name. */
  fullName: string;
  /**
   * The name bun's `--test-name-pattern` matches: the describe blocks from
   * the outermost one, then the test name, joined by spaces.
   */
  patternName: string;
  failed: boolean;
  skipped: boolean;
  timedOut: boolean;
}

/** A test file path as bun prints it and writes it in the JUnit report. */
function toReportPath(file: string): string {
  return file.split(path.sep).join('/').replace(/^\.\//u, '');
}

const TERMINAL_COLOR = /\u001b\[[\d;]*m/gu;

const XML_ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  apos: "'",
  gt: '>',
  lt: '<',
  quot: '"',
};

function decodeXml(value: string): string {
  return value.replace(
    /&(#x[\da-f]+|#\d+|[a-z]+);/giu,
    (entity, name: string) => {
      if (name.startsWith('#')) {
        const hex = name[1] === 'x' || name[1] === 'X';
        return String.fromCodePoint(
          Number.parseInt(name.slice(hex ? 2 : 1), hex ? 16 : 10),
        );
      }
      return XML_ENTITIES[name.toLowerCase()] ?? entity;
    },
  );
}

function xmlAttribute(attributes: string, name: string): string | undefined {
  const value = new RegExp(`\\s${name}="([^"]*)"`, 'u').exec(attributes)?.[1];
  return value === undefined ? undefined : decodeXml(value);
}

// Attribute values may contain `>`, so the patterns read them as quoted pairs.
const XML_ATTRIBUTES = String.raw`((?:\s+[\w:-]+="[^"]*")*)`;
const TEST_SUITE = new RegExp(
  String.raw`<testsuite${XML_ATTRIBUTES}\s*\/?>`,
  'gu',
);
const TEST_FAILURE = new RegExp(
  String.raw`<(?:failure|error)${XML_ATTRIBUTES}\s*\/?>`,
  'gu',
);
const JUNIT_ELEMENT = new RegExp(
  String.raw`<(\/?)(testsuite|testcase)${XML_ATTRIBUTES}\s*(\/?)>`,
  'gu',
);
const TEST_SKIPPED = /<skipped[\s/>]/u;

/**
 * Every test case of a JUnit report, with the describe blocks around it.
 *
 * A `<testsuite>` is a file at the top level and a describe block inside
 * one. `classname` lists the describe blocks from the innermost one, and
 * describe names may contain ` > `, so the enclosing elements give the order
 * that `--test-name-pattern` needs.
 */
function readJunitCases(xml: string): JunitTestCase[] {
  const cases: JunitTestCase[] = [];
  const describes: string[] = [];
  let depth = 0;
  for (const match of xml.matchAll(JUNIT_ELEMENT)) {
    const [tag, closing = '', element, attributes = '', selfClosing = ''] =
      match;
    if (element === 'testsuite') {
      if (closing) {
        depth -= 1;
        if (depth >= 1) {
          describes.pop();
        }
      } else if (!selfClosing) {
        if (depth >= 1) {
          describes.push(xmlAttribute(attributes, 'name') ?? '');
        }
        depth += 1;
      }
      continue;
    }
    if (closing) {
      continue;
    }
    let body = '';
    if (!selfClosing) {
      const start = match.index + tag.length;
      const end = xml.indexOf('</testcase>', start);
      body = xml.slice(start, end === -1 ? undefined : end);
    }
    const failureTypes = [...body.matchAll(TEST_FAILURE)].map(
      ([, failure = '']) => xmlAttribute(failure, 'type'),
    );
    const name = xmlAttribute(attributes, 'name') ?? '';
    cases.push({
      failed: failureTypes.length > 0,
      file: xmlAttribute(attributes, 'file'),
      fullName: [
        xmlAttribute(attributes, 'classname'),
        xmlAttribute(attributes, 'name'),
      ]
        .filter(Boolean)
        .join(' > '),
      line: xmlAttribute(attributes, 'line'),
      name,
      patternName: [...describes, name].join(' '),
      skipped: TEST_SKIPPED.test(body),
      // bun's type for a test that runs past its timeout.
      timedOut:
        failureTypes.length > 0 &&
        failureTypes.every((type) => type === 'TimeoutError'),
    });
  }
  return cases;
}

/** Reads the test files and failed test cases of a `bun test --reporter=junit` report. */
export function readJunitReport(xml: string): JunitReport {
  const files = new Set<string>();
  for (const [, attributes = ''] of xml.matchAll(TEST_SUITE)) {
    const file = xmlAttribute(attributes, 'file');
    if (file) {
      files.add(file);
    }
  }
  const cases = readJunitCases(xml);
  const failed: JunitReport['failed'] = cases
    .filter((testCase) => testCase.failed)
    .map(({ file, fullName, timedOut }) => ({
      file,
      name: fullName,
      timedOut,
    }));
  return { cases, failed, files };
}

/** The `N fail` and `N error` counts that end bun test's output. */
export function readBunTestSummary(
  output: string,
): { errors: number; failures: number } | undefined {
  // Drop terminal colors before matching the summary lines.
  const text = output.replace(TERMINAL_COLOR, '');
  const last = (pattern: RegExp) => {
    const values = [...text.matchAll(pattern)].map((match) => Number(match[1]));
    return values[values.length - 1];
  };
  const failures = last(/^\s*(\d+) fail\s*$/gmu);
  if (failures === undefined) {
    return undefined;
  }
  return { errors: last(/^\s*(\d+) errors?\s*$/gmu) ?? 0, failures };
}

/**
 * Counts the errors bun test reports outside a test case, by the test file
 * whose output they appear in.
 *
 * bun prints each of them under `# Unhandled error between tests`, after the
 * name of the file that was running: `tests/a.test.ts:` on its own line, or
 * `::group::tests/a.test.ts:` in GitHub Actions, where `::endgroup::` closes
 * the file. The job log shows those commands as `##[group]` and
 * `##[endgroup]`, so both forms are read. An error printed before any file,
 * or after a group closes, is untraced.
 */
export function findUnhandledErrors(
  output: string,
  testFiles: readonly string[],
): { files: Map<string, number>; untraced: number } {
  const known = new Set(testFiles.map(toReportPath));
  const files = new Map<string, number>();
  let current: string | undefined;
  let untraced = 0;
  for (const line of output.replace(TERMINAL_COLOR, '').split(/\r?\n/u)) {
    const text = line.trimEnd();
    const group = /^(?:::group::|##\[group\])(.*)$/u.exec(text)?.[1];
    if (group !== undefined) {
      // A group opens the output of one file, even a file this run does not
      // list, so errors there are not the previous file's.
      const file = toReportPath(group.replace(/:$/u, ''));
      current = known.has(file) ? file : undefined;
    } else if (text === '::endgroup::' || text === '##[endgroup]') {
      current = undefined;
    } else if (
      text.endsWith(':') &&
      known.has(toReportPath(text.slice(0, -1)))
    ) {
      current = toReportPath(text.slice(0, -1));
    } else if (text === '# Unhandled error between tests') {
      if (current) {
        files.set(current, (files.get(current) ?? 0) + 1);
      } else {
        untraced += 1;
      }
    }
  }
  return { files, untraced };
}

function listFailedTests(failed: JunitReport['failed']): string {
  return failed.map(({ file, name }) => `${file}: ${name}`).join('; ');
}

/**
 * Returns the test files to run again without the CLI coverage hook, or why
 * the failures do not come from tests that timed out.
 *
 * The hook only makes CLI processes slower, so every failed test must have
 * timed out. A test keeps running after its timeout, and bun reports what it
 * throws then as an error between tests, in the output of its file. Errors
 * are accepted only in a file where a test timed out.
 */
export function planCoverageRetry(
  report: JunitReport,
  output: string,
  testFiles: readonly string[],
): { files: string[]; tests: JunitTestCase[] } | { reason: string } {
  const summary = readBunTestSummary(output);
  if (!summary) {
    return { reason: 'bun test printed no result summary.' };
  }
  // A test file that fails to load has no results in the report.
  const missing = testFiles
    .map(toReportPath)
    .filter((file) => !report.files.has(file));
  if (missing.length > 0) {
    return {
      reason: `The JUnit report has no results for ${missing.join(', ')}.`,
    };
  }
  if (report.failed.length !== summary.failures) {
    return {
      reason: `bun test reported ${summary.failures} failure(s), and the JUnit report names ${report.failed.length}.`,
    };
  }
  if (report.failed.some(({ file }) => !file)) {
    return {
      reason: 'The JUnit report does not name the file of every failed test.',
    };
  }
  const otherFailures = report.failed.filter(({ timedOut }) => !timedOut);
  if (otherFailures.length > 0) {
    return {
      reason: `${otherFailures.length === 1 ? 'This test' : `These ${otherFailures.length} tests`} failed for a reason other than a timeout: ${listFailedTests(otherFailures)}.`,
    };
  }
  const timedOutFiles = new Set(report.failed.map(({ file }) => file!));
  const errors = findUnhandledErrors(output, testFiles);
  const traced = [...errors.files.values()].reduce(
    (total, count) => total + count,
    0,
  );
  if (traced !== summary.errors) {
    return {
      reason: `bun test reported ${summary.errors} error(s) outside a test case, and ${traced} of them appear in the output of a test file.`,
    };
  }
  const strayErrorFiles = [...errors.files.keys()].filter(
    (file) => !timedOutFiles.has(file),
  );
  if (strayErrorFiles.length > 0) {
    return {
      reason: `bun test reported an error outside a test case in ${strayErrorFiles.join(', ')}, where no test timed out.`,
    };
  }
  if (timedOutFiles.size === 0) {
    return { reason: 'bun test failed, and no test timed out.' };
  }
  return {
    files: [...timedOutFiles].sort(),
    tests: report.cases.filter((testCase) => testCase.failed),
  };
}

/** A test case in one file, told apart by its line and its name. */
function caseKey(testCase: JunitTestCase): string {
  return JSON.stringify([
    testCase.file && toReportPath(testCase.file),
    testCase.line,
    testCase.patternName,
  ]);
}

/** The pattern's source for a literal name. */
function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\/-]/gu, '\\$&');
}

/**
 * Plans to run only the timed-out tests again, or explains why the whole
 * files run again instead.
 *
 * `--test-name-pattern` matches names, not files, so the pattern also runs a
 * test with the same name in another of these files. The rerun then checks
 * that every timed-out test ran, so a pattern that misses one cannot pass.
 */
export function planTimedOutTestSelection(
  report: JunitReport,
  timedOut: readonly JunitTestCase[],
  files: readonly string[],
): { keys: Set<string>; pattern: string } | { reason: string } {
  if (timedOut.length === 0) {
    return { reason: 'no timed-out test is known.' };
  }
  const withoutLine = timedOut.filter((testCase) => !testCase.line);
  if (withoutLine.length > 0) {
    return {
      reason: `the JUnit report has no line for ${listFailedTests(
        withoutLine.map(({ file, fullName, timedOut }) => ({
          file,
          name: fullName,
          timedOut,
        })),
      )}.`,
    };
  }
  const inFiles = new Set(files.map(toReportPath));
  const names = new Set(timedOut.map((testCase) => testCase.patternName));
  // A test that runs again must have passed or timed out in the first run.
  const changed = report.cases.filter(
    (testCase) =>
      testCase.file &&
      inFiles.has(toReportPath(testCase.file)) &&
      names.has(testCase.patternName) &&
      (testCase.skipped || (testCase.failed && !testCase.timedOut)),
  );
  if (changed.length > 0) {
    return {
      reason: `the same name also selects ${listFailedTests(
        changed.map(({ file, fullName, timedOut }) => ({
          file,
          name: fullName,
          timedOut,
        })),
      )}, which did not run or failed for another reason.`,
    };
  }
  return {
    keys: new Set(timedOut.map(caseKey)),
    pattern: `^(?:${[...names].sort().map(escapeRegExp).join('|')})$`,
  };
}

/**
 * The timed-out tests that a rerun without the hook did not show passing:
 * tests it did not run, skipped, or that failed.
 */
export function findUnconfirmedTests(
  rerun: JunitReport,
  keys: ReadonlySet<string>,
): string[] {
  const passed = new Set(
    rerun.cases
      .filter((testCase) => !testCase.skipped && !testCase.failed)
      .map(caseKey),
  );
  return [...keys].filter((key) => !passed.has(key));
}

type OutputStream = Pick<NodeJS.WritableStream, 'write'>;

/**
 * Runs bun test and streams its output. bun prints its results to stderr,
 * from each file's name to the summary, so that stream is also returned.
 */
function runBunTest(
  cwd: string,
  args: readonly string[],
  env: NodeJS.ProcessEnv,
  output: { stderr: OutputStream; stdout: OutputStream },
): Promise<{ status: number; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['test', ...args], {
      cwd,
      env,
      stdio: ['inherit', 'pipe', 'pipe'],
    });
    let stderr = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => output.stdout.write(chunk));
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk: string) => {
      output.stderr.write(chunk);
      stderr += chunk;
    });
    child.on('error', reject);
    child.on('close', (code) => resolve({ status: code ?? 1, stderr }));
  });
}

export interface CoverageTestRun {
  /** The directory bun test runs in. Test files are relative to it. */
  cwd: string;
  testFiles: readonly string[];
  /** Coverage flags for the run with the hook. */
  coverageArgs: readonly string[];
  /** The environment without the hook, used to run failed files again. */
  env: NodeJS.ProcessEnv;
  /** The variables that turn the hook on. */
  hookEnv: NodeJS.ProcessEnv;
  junitReport: string;
  output?: { stderr: OutputStream; stdout: OutputStream };
}

/**
 * Runs the tests with the CLI coverage hook. When tests time out, runs only
 * those tests again without it, and returns 0 only if they pass there. When
 * the timed-out tests cannot be selected safely, or the selection does not
 * run all of them, their whole files run again instead.
 */
export async function runTestsWithCliCoverage(
  run: CoverageTestRun,
): Promise<number> {
  const output = run.output ?? {
    stderr: process.stderr,
    stdout: process.stdout,
  };
  fs.rmSync(run.junitReport, { force: true });
  // bun test does not create the directory of the JUnit report.
  fs.mkdirSync(path.dirname(run.junitReport), { recursive: true });
  const tests = await runBunTest(
    run.cwd,
    [
      ...run.testFiles,
      ...run.coverageArgs,
      '--reporter=junit',
      `--reporter-outfile=${run.junitReport}`,
    ],
    { ...run.env, ...run.hookEnv },
    output,
  );
  if (tests.status === 0) {
    return 0;
  }
  const report = fs.existsSync(run.junitReport)
    ? readJunitReport(fs.readFileSync(run.junitReport, 'utf8'))
    : { cases: [], failed: [], files: new Set<string>() };
  const plan = planCoverageRetry(report, tests.stderr, run.testFiles);
  if ('reason' in plan) {
    output.stderr.write(
      `The tests failed, and they cannot run again without CLI coverage. ${plan.reason}\n`,
    );
    return tests.status;
  }
  const rerunReport = `${run.junitReport}.rerun.xml`;
  const readReport = (file: string): JunitReport | undefined =>
    fs.existsSync(file)
      ? readJunitReport(fs.readFileSync(file, 'utf8'))
      : undefined;
  const runFilesAgain = async () => {
    output.stdout.write(
      `\nRunning ${plan.files.length === 1 ? 'this test file' : `these ${plan.files.length} test files`} again without CLI coverage: ${plan.files.join(', ')}\n`,
    );
    return (await runBunTest(run.cwd, plan.files, run.env, output)).status;
  };

  let status: number;
  const selection = planTimedOutTestSelection(report, plan.tests, plan.files);
  if ('reason' in selection) {
    output.stdout.write(
      `\nThe timed-out tests cannot be selected individually, because ${selection.reason}`,
    );
    status = await runFilesAgain();
  } else {
    const count = plan.tests.length;
    output.stdout.write(
      `\nRunning ${count === 1 ? 'this timed-out test' : `these ${count} timed-out tests`} again without CLI coverage: ${listFailedTests(report.failed)}\n`,
    );
    fs.rmSync(rerunReport, { force: true });
    const rerun = await runBunTest(
      run.cwd,
      [
        ...plan.files,
        `--test-name-pattern=${selection.pattern}`,
        '--reporter=junit',
        `--reporter-outfile=${rerunReport}`,
      ],
      run.env,
      output,
    );
    const rerunResult = readReport(rerunReport);
    const unconfirmed = rerunResult
      ? findUnconfirmedTests(rerunResult, selection.keys)
      : [...selection.keys];
    const anyFailed = rerunResult?.cases.some((testCase) => testCase.failed);
    if (rerunResult === undefined) {
      // bun writes the report even when the pattern matches no tests, so a
      // missing report means the rerun did not finish normally, for example
      // because a test called `process.exit`. Running the files again could
      // pass and hide that.
      status = rerun.status || 1;
    } else if (rerun.status === 0 && unconfirmed.length === 0 && !anyFailed) {
      status = 0;
    } else if (
      anyFailed ||
      (rerun.status !== 0 && unconfirmed.length === 0)
    ) {
      // A test failed without the hook, or the rerun failed for another
      // reason after running every timed-out test. Running the files again
      // would retry it.
      status = rerun.status || 1;
    } else {
      // The report shows that the pattern ran none of the tests, or not
      // every timed-out test, and nothing failed.
      output.stdout.write(
        '\nThe rerun did not run every timed-out test without CLI coverage.',
      );
      status = await runFilesAgain();
    }
  }
  if (status !== 0) {
    return status;
  }
  const message = `${report.failed.length === 1 ? 'This test' : `These ${report.failed.length} tests`} timed out only while CLI coverage was recorded, so ${report.failed.length === 1 ? 'its' : 'their'} CLI coverage is incomplete: ${listFailedTests(report.failed)}`;
  output.stderr.write(
    run.env.GITHUB_ACTIONS === 'true'
      ? `::warning title=Project Tools coverage::${message}\n`
      : `Warning: ${message}\n`,
  );
  return 0;
}

async function runProjectToolsCoverage(): Promise<number> {
  fs.rmSync(CLI_COVERAGE_RAW_DIRECTORY, { force: true, recursive: true });
  fs.rmSync(CLI_COVERAGE_REPORT_DIRECTORY, { force: true, recursive: true });

  // The JUnit report, which decides what runs again, belongs to this run
  // alone, so another run in the same checkout cannot replace it.
  const reportDirectory = fs.mkdtempSync(
    path.join(os.tmpdir(), 'wp-typia-coverage-'),
  );
  let status: number;
  try {
    status = await runTestsWithCliCoverage({
      coverageArgs: [
        '--coverage',
        '--coverage-reporter=lcov',
        '--coverage-dir=coverage',
      ],
      cwd: packageRoot,
      env: process.env,
      hookEnv: {
        NODE_OPTIONS: withCliCoverageHook(process.env.NODE_OPTIONS),
        WP_TYPIA_CLI_COVERAGE_DIR: CLI_COVERAGE_RAW_DIRECTORY,
      },
      junitReport: path.join(reportDirectory, 'junit.xml'),
      testFiles: listProjectToolsTestFiles(),
    });
  } finally {
    fs.rmSync(reportDirectory, { force: true, recursive: true });
  }
  // Failed tests fail the job, and the job then skips the Codecov upload, so
  // the CLI report is only built after the tests pass.
  if (status !== 0) {
    return status;
  }
  if (!fs.existsSync(CLI_COVERAGE_RAW_DIRECTORY)) {
    console.error(
      'No CLI process recorded coverage. Check that the tests still run packages/wp-typia/bin/wp-typia.js with node.',
    );
    return 1;
  }

  // Paths in the report are relative to the repository root.
  const report = spawnSync(
    'node',
    [
      createRequire(import.meta.url).resolve('c8/bin/c8.js'),
      'report',
      '--temp-directory',
      CLI_COVERAGE_RAW_DIRECTORY,
      '--reports-dir',
      CLI_COVERAGE_REPORT_DIRECTORY,
      '--reporter',
      'lcovonly',
      '--merge-async',
    ],
    { cwd: repoRoot, stdio: 'inherit' },
  );
  if (report.error) {
    throw report.error;
  }
  if (report.status !== 0) {
    return report.status ?? 1;
  }

  const cliReport = path.join(CLI_COVERAGE_REPORT_DIRECTORY, 'lcov.info');
  const aligned = alignCliCoverage(
    fs.readFileSync(cliReport, 'utf8'),
    fs.readFileSync(path.join(coverageDirectory, 'lcov.info'), 'utf8'),
    { cli: repoRoot, test: packageRoot },
  );
  if (!aligned) {
    console.error(
      'The CLI coverage has no lines in common with the bun test report. Check that both reports cover packages/wp-typia-project-tools/src.',
    );
    return 1;
  }
  fs.writeFileSync(cliReport, aligned);
  return 0;
}

if (import.meta.main) {
  process.exitCode = await runProjectToolsCoverage();
}
