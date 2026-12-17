import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

// Runs every Project Tools test with coverage for
// `bun run test:coverage:project-tools`. `bun test --coverage` sees the code
// the tests import, but most migration and scaffold tests run the built
// `wp-typia` CLI in child `node` processes. A preload hook records those
// processes, and c8 maps the result to `src` through the build's source maps,
// so that script builds Project Tools with source maps first.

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

function runProjectToolsCoverage(): number {
  fs.rmSync(CLI_COVERAGE_RAW_DIRECTORY, { force: true, recursive: true });
  fs.rmSync(CLI_COVERAGE_REPORT_DIRECTORY, { force: true, recursive: true });

  const tests = spawnSync(
    process.execPath,
    [
      'test',
      ...listProjectToolsTestFiles(),
      '--coverage',
      '--coverage-reporter=lcov',
      '--coverage-dir=coverage',
    ],
    {
      cwd: packageRoot,
      env: {
        ...process.env,
        NODE_OPTIONS: withCliCoverageHook(process.env.NODE_OPTIONS),
        WP_TYPIA_CLI_COVERAGE_DIR: CLI_COVERAGE_RAW_DIRECTORY,
      },
      stdio: 'inherit',
    },
  );
  if (tests.error) {
    throw tests.error;
  }
  if (tests.status !== 0) {
    return tests.status ?? 1;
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
  process.exitCode = runProjectToolsCoverage();
}
