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
  return report.status ?? 1;
}

if (import.meta.main) {
  process.exitCode = runProjectToolsCoverage();
}
