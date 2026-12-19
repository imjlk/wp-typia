import { describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { listProjectToolsTestFiles } from '../../scripts/run-project-tools-coverage';
import {
  PROJECT_TOOLS_TEST_SHARDS,
  PROJECT_TOOLS_TEST_SHARD_TIMEOUT_MS,
  resolveProjectToolsTestShards,
  resolveProjectToolsShardStatus,
  runProjectToolsTestShards,
} from '../../scripts/run-project-tools-test-shard';

function getWorkflowJobBlock(workflow: string, jobName: string): string {
  const marker = `  ${jobName}:\n`;
  const start = workflow.indexOf(marker);
  if (start === -1) {
    return '';
  }

  const remainder = workflow.slice(start + marker.length);
  const nextJob = remainder.search(/^  [a-z0-9-]+:\n/m);
  return nextJob === -1 ? remainder : remainder.slice(0, nextJob);
}

const repoRoot = path.resolve(import.meta.dir, '..', '..');
const testsRoot = path.join(
  repoRoot,
  'packages',
  'wp-typia-project-tools',
  'tests',
);
const packageManifest = JSON.parse(
  fs.readFileSync(
    path.join(repoRoot, 'packages', 'wp-typia-project-tools', 'package.json'),
    'utf8',
  ),
) as { scripts?: Record<string, string> };
const rootManifest = JSON.parse(
  fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf8'),
) as { scripts?: Record<string, string> };
const ciWorkflow = fs.readFileSync(
  path.join(repoRoot, '.github', 'workflows', 'ci.yml'),
  'utf8',
);
const workspaceAddTestSource = fs.readFileSync(
  path.join(testsRoot, 'workspace-add.test.ts'),
  'utf8',
);
const migrationInitTestSource = fs.readFileSync(
  path.join(testsRoot, 'migration-init.test.ts'),
  'utf8',
);
const scaffoldBasicTestSource = fs.readFileSync(
  path.join(testsRoot, 'scaffold-basic.test.ts'),
  'utf8',
);
const scaffoldPersistenceTestSource = fs.readFileSync(
  path.join(testsRoot, 'scaffold-persistence.test.ts'),
  'utf8',
);

describe('Project Tools test shard manifest', () => {
  test('resolves all shards in declaration order', () => {
    expect(resolveProjectToolsTestShards('all').map(String)).toEqual(
      Object.keys(PROJECT_TOOLS_TEST_SHARDS),
    );
    expect(resolveProjectToolsTestShards('workspace')).toEqual(['workspace']);
  });

  test('contains existing, non-overlapping test files', () => {
    const testFiles = Object.values(PROJECT_TOOLS_TEST_SHARDS).flat();

    expect(new Set(testFiles).size).toBe(testFiles.length);
    for (const testFile of testFiles) {
      expect(fs.statSync(path.join(testsRoot, testFile)).isFile()).toBe(true);
    }
  });

  // Pull requests run Project Tools tests only through the shards. The
  // push-only coverage job runs every file that listProjectToolsTestFiles
  // returns, so a file left out of the shards would first fail on main.
  test('assigns every top-level test file to a shard', () => {
    const shardedFiles = new Set(
      Object.values(PROJECT_TOOLS_TEST_SHARDS)
        .flat()
        .map((testFile) => path.join('tests', testFile)),
    );
    const projectToolsTestFiles = listProjectToolsTestFiles();

    expect(projectToolsTestFiles.length).toBeGreaterThan(0);
    expect(
      projectToolsTestFiles.filter((testFile) => !shardedFiles.has(testFile)),
    ).toEqual([]);
  });

  test('runs every shard in the pull request CI matrix', () => {
    const projectToolsJob = getWorkflowJobBlock(
      ciWorkflow,
      'test-project-tools',
    );

    // A job-level condition, such as the coverage job's push-only one, would
    // keep the shards from running on pull requests.
    expect(projectToolsJob).toContain('matrix:');
    expect(projectToolsJob).not.toMatch(/^ {4}if:/mu);
    for (const shard of Object.keys(PROJECT_TOOLS_TEST_SHARDS)) {
      expect(rootManifest.scripts?.[`test:project-tools:${shard}:run`]).toBe(
        `bun scripts/run-project-tools-test-shard.ts ${shard}`,
      );
      // A whole line, so a commented-out matrix entry does not count.
      expect(projectToolsJob).toMatch(
        new RegExp(`^ +script: test:project-tools:${shard}:run$`, 'mu'),
      );
    }
  });

  for (const [shard, files] of Object.entries(PROJECT_TOOLS_TEST_SHARDS)) {
    test(`keeps the package ${shard} wrapper aligned with its CI shard`, () => {
      const packageScript = packageManifest.scripts?.[`test:${shard}`] ?? '';
      const packageTestFiles = Array.from(
        packageScript.matchAll(/\btests\/([a-z0-9-]+\.test\.ts)\b/g),
        (match) => match[1],
      );
      const expectedTestFiles = files.filter(
        (name) => name !== 'scaffold-test-workspace-prebuilt.test.ts',
      );
      expect(packageTestFiles).toEqual(expectedTestFiles);
    });
  }

  test('keeps generated workspace builds on the cold-build timeout', () => {
    expect(workspaceAddTestSource).toContain(
      'const GENERATED_PROJECT_BUILD_TIMEOUT_MS = 300_000;',
    );

    const generatedBuildTests = Array.from(
      workspaceAddTestSource.matchAll(
        /(?:^|\n)test\([\s\S]*?(?=\ntest\(|\s*$)/g,
      ),
      (match) => match[0],
    ).filter((testSource) =>
      testSource.includes(
        "runCli('npm', ['run', 'build'], { cwd: targetDir });",
      ),
    );

    expect(generatedBuildTests).toHaveLength(12);
    for (const testSource of generatedBuildTests) {
      expect(testSource.trimEnd()).toEndWith(
        '}, GENERATED_PROJECT_BUILD_TIMEOUT_MS);',
      );
    }
  });

  test('keeps generated migration typechecks on the cold-build timeout', () => {
    expect(migrationInitTestSource).toContain(
      'const GENERATED_PROJECT_TYPECHECK_TIMEOUT_MS = 300_000;',
    );

    const generatedTypecheckTest =
      migrationInitTestSource.match(
        /test\('migrate init keeps deprecated generation compatible[\s\S]*?(?=\ntest\()/,
      )?.[0] ?? '';

    expect(generatedTypecheckTest).toContain(
      'typecheckMigrationProject(projectDir, {',
    );
    expect(generatedTypecheckTest.trimEnd()).toEndWith(
      '}, { timeout: GENERATED_PROJECT_TYPECHECK_TIMEOUT_MS });',
    );
    expect(generatedTypecheckTest).not.toContain('timeout: 30_000');
  });

  test('keeps generated interactivity typechecks on the cold-build timeout', () => {
    expect(scaffoldBasicTestSource).toContain(
      'const GENERATED_INTERACTIVITY_TYPECHECK_TIMEOUT_MS = 300_000;',
    );

    const generatedTypecheckTest =
      scaffoldBasicTestSource.match(
        /test\(\n\s*'scaffoldProject creates an interactivity template with typed validation wiring'[\s\S]*?(?=\n\s*test\()/,
      )?.[0] ?? '';

    expect(generatedTypecheckTest).toContain(
      'typecheckGeneratedProject(targetDir);',
    );
    expect(generatedTypecheckTest.trimEnd()).toEndWith(
      '{ timeout: GENERATED_INTERACTIVITY_TYPECHECK_TIMEOUT_MS },\n  );',
    );
    expect(generatedTypecheckTest).not.toContain('timeout: 30_000');
  });

  test('keeps generated persistence typechecks on the cold-build timeout', () => {
    expect(scaffoldPersistenceTestSource).toContain(
      'const GENERATED_PERSISTENCE_TYPECHECK_TIMEOUT_MS = 300_000;',
    );

    for (const testName of [
      'scaffoldProject creates a persistence template with signed public writes and explicit storage mode',
      'scaffoldProject creates a persistence template with authenticated writes by default',
    ]) {
      const generatedTypecheckTest =
        scaffoldPersistenceTestSource.match(
          new RegExp(
            `test\\(\\n\\s*'${testName}'[\\s\\S]*?(?=\\n\\s*test\\()`,
          ),
        )?.[0] ?? '';

      expect(generatedTypecheckTest).toContain(
        'typecheckGeneratedProject(targetDir);',
      );
      expect(generatedTypecheckTest.trimEnd()).toEndWith(
        '{ timeout: GENERATED_PERSISTENCE_TYPECHECK_TIMEOUT_MS },\n);',
      );
      expect(generatedTypecheckTest).not.toMatch(/timeout: (?:20|30)_000/u);
    }
  });

  test('isolates the generated persistence cold sync from its fast adapter integration', () => {
    expect(scaffoldPersistenceTestSource).toContain(
      'const GENERATED_PERSISTENCE_SYNC_TIMEOUT_MS = 300_000;',
    );

    const adapterIntegration =
      scaffoldPersistenceTestSource.match(
        /describe\('generated persistence adapter transport',[\s\S]*?(?=\n\s*test\('scaffoldProject supports explicit text-domain overrides)/,
      )?.[0] ?? '';

    const adapterSetup =
      adapterIntegration.match(
        /beforeAll\(async \(\) => \{[\s\S]*?(?=\n\n  afterAll)/,
      )?.[0] ?? '';
    expect(adapterSetup).toContain(
      'beforeAll(async () => {',
    );
    expect(adapterSetup).toContain(
      "runGeneratedScript(targetDir, 'scripts/sync-project.ts');",
    );
    expect(adapterSetup).toContain(
      '}, GENERATED_PERSISTENCE_SYNC_TIMEOUT_MS);',
    );

    const adapterTest =
      adapterIntegration.match(
        /test\(\n\s*'can point at a local adapter stub by editing only src\/transport\.ts'[\s\S]*?(?=\n  \);\n\}\);)/,
      )?.[0] ?? '';
    expect(adapterTest).toContain(
      "'can point at a local adapter stub by editing only src/transport.ts'",
    );
    expect(adapterTest).toContain('{ timeout: 20_000 },');
    expect(adapterTest).not.toContain('scripts/sync-project.ts');
  });

  test('rejects missing and unknown selections', () => {
    expect(() => resolveProjectToolsTestShards('')).toThrow(
      'Unknown Project Tools test shard',
    );
    expect(() => resolveProjectToolsTestShards('unknown')).toThrow(
      'Unknown Project Tools test shard',
    );
    expect(() => resolveProjectToolsTestShards('constructor')).toThrow(
      'Unknown Project Tools test shard',
    );
  });

  test('fails before spawning a run-only shard when prebuilt output is missing', () => {
    const testRoot = fs.mkdtempSync(
      path.join(os.tmpdir(), 'wp-typia-project-tools-shard-'),
    );
    try {
      expect(() => runProjectToolsTestShards(['compound'], testRoot)).toThrow(
        'Project Tools prebuilt workspace is incomplete',
      );
    } finally {
      fs.rmSync(testRoot, { force: true, recursive: true });
    }
  });

  test('bounds hung shards and reports timeout or signal termination', () => {
    expect(PROJECT_TOOLS_TEST_SHARD_TIMEOUT_MS).toBe(30 * 60 * 1000);
    const messages: string[] = [];
    const logError = (message: string) => messages.push(message);
    const timeoutError = Object.assign(new Error('timed out'), {
      code: 'ETIMEDOUT',
    });

    expect(
      resolveProjectToolsShardStatus(
        'workspace',
        { error: timeoutError, signal: 'SIGTERM', status: null },
        logError,
      ),
    ).toBe(1);
    expect(
      resolveProjectToolsShardStatus(
        'compound',
        { error: timeoutError, signal: 'SIGTERM', status: null },
        logError,
      ),
    ).toBe(1);
    expect(
      resolveProjectToolsShardStatus(
        'compound',
        { signal: 'SIGTERM', status: null },
        logError,
      ),
    ).toBe(1);
    expect(messages).toEqual([
      'bun test for Project Tools shard "workspace" exceeded the 45-minute timeout.',
      'bun test for Project Tools shard "compound" exceeded the 30-minute timeout.',
      'bun test for Project Tools shard "compound" was terminated by signal SIGTERM.',
    ]);
  });
});
