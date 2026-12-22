import { afterEach, describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  MAINTENANCE_AUTOMATION_POLICY,
  validateMaintenanceAutomationPolicy,
} from '../../scripts/validate-maintenance-automation-policy.mjs';
import { DEFAULT_SCAFFOLD_WORDPRESS_TARGET_VERSION } from '../../packages/wp-typia-project-tools/src/runtime/templates/scaffold-compatibility';

let tempDirs: string[] = [];

test('PR and scheduled E2E build and require migration blocks before testing', () => {
  for (const [workflow, job] of [
    ['ci', 'e2e'],
    ['test-matrix', 'test-matrix'],
  ]) {
    const source = fs.readFileSync(
      path.resolve(import.meta.dir, `../../.github/workflows/${workflow}.yml`),
      'utf8',
    );
    type Step = { env?: Record<string, string>; run?: string };
    const { jobs } = Bun.YAML.parse(source) as {
      jobs: Record<string, { steps: Step[] }>;
    };
    const { steps } = jobs[job];
    const fixture = steps.findIndex(
      (step) => step.run === 'node scripts/build-migration-e2e-fixture.mjs',
    );
    const startup = steps.findIndex((step) =>
      step.run?.includes('bash scripts/start-wp-env-for-ci.sh'),
    );
    const e2e = steps.findIndex(
      (step) => step.run === 'bun run examples:test:e2e:ci',
    );
    expect(fixture).toBeGreaterThanOrEqual(0);
    expect(startup).toBeGreaterThan(fixture);
    expect(e2e).toBeGreaterThan(startup);
    expect(steps[e2e].env?.WP_TYPIA_REQUIRE_MIGRATION_FIXTURE).toBe('1');
    if (workflow === 'ci') {
      expect(jobs['ci-complete'].steps.some((step) =>
        step.run?.includes('require_success "E2E Tests" "$E2E_RESULT"'),
      )).toBe(true);
    }
  }
});

const composer = fs.readFileSync(
  path.resolve(import.meta.dir, '../../patches/@wordpress%2Fenv@12.2.0.patch'),
  'utf8',
).match(/composer\/composer:[\w.-]+@(sha256:[a-f0-9]{64})/u);

test('wp-env keeps the same Composer pin in the generated WordPress and CLI Dockerfiles', () => {
  expect(composer).not.toBeNull();
  for (const cached of ['0', '1']) {
    const generated = Bun.spawnSync(
      ['node', '-e', String.raw`
        const docker = require('./node_modules/@wordpress/env/lib/runtime/docker/docker-config.js');
        const config = { env: { development: { port: 8889 } }, xdebug: 'off', spx: false };
        for (const render of [docker.wordpressDockerFileContents, docker.cliDockerFileContents]) {
          console.log(render('development', config).match(/^COPY --from=([^ ]+) \/composer /m)[1]);
        }
      `],
      {
        cwd: path.resolve(import.meta.dir, '../..'),
        env: { ...process.env, WP_TYPIA_CACHED_COMPOSER: cached },
      },
    );
    expect(generated.exitCode).toBe(0);
    const source = (cached === '1' ? 'mirror.gcr.io/' : '') + composer![0];
    expect(generated.stdout.toString().trim().split(/\r?\n/u)).toEqual([source, source]);
  }
}, 30_000);

test('wp-env retries with missing images only on hosted Linux and preserves the startup result', () => {
  const start = path.resolve(import.meta.dir, '../../scripts/start-wp-env-for-ci.sh');
  function run(
    environment: string,
    first: number,
    second: number,
    cacheComposer = true,
  ) {
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'wp-typia-env-retry-'));
    tempDirs.push(cwd);
    const stub = (name: string, source: string) => fs.writeFileSync(
      path.join(cwd, name),
      '#!/bin/sh\nprintf "%s\\n" "' + name + ' $*" >>calls\n' + source + '\n',
      { mode: 0o755 },
    );
    stub('bun', [
      'if [ -f started ]; then',
      '  if [ "$WP_TYPIA_CACHED_COMPOSER" = 1 ]; then echo cached-composer >>calls; fi',
      `  exit ${second}`,
      'fi',
      ': > started',
      `exit ${first}`,
    ].join('\n'));
    stub('sleep', 'exit 0');
    stub('timeout', 'shift; exec "$@"');
    stub('docker', [
      'case "$*" in',
      '  "image inspect wordpress:cli") exit 0 ;;',
      `  "image inspect mirror.gcr.io/composer/composer@sha256:"*) exit ${cacheComposer ? 0 : 1} ;;`,
      '  "image inspect "*) exit 1 ;;',
      '  "image pull --quiet mirror.gcr.io/library/wordpress:latest") exit 1 ;;',
      '  *) exit 0 ;;',
      'esac',
    ].join('\n'));
    // Restrict PATH to these stubs. This test never contacts a Docker daemon.
    const result = Bun.spawnSync(['/bin/bash', start, '--update'], {
      cwd,
      env: { PATH: cwd, RUNNER_ENVIRONMENT: environment, RUNNER_OS: 'Linux' },
    });
    const calls = fs.readFileSync(path.join(cwd, 'calls'), 'utf8').trim().split('\n');
    return { status: result.exitCode, calls };
  }

  const startCall = 'bun run examples:wp-env:start:test --update';
  expect(run('github-hosted', 0, 2)).toEqual({ status: 0, calls: [startCall] });
  const other = run('self-hosted', 1, 9);
  expect(other.status).toBe(9);
  expect(other.calls).toEqual([startCall, 'sleep 15', startCall]);

  const retry = run('github-hosted', 1, 0);
  expect(retry.status).toBe(0);
  expect(retry.calls.filter((line) => line.startsWith('bun '))).toEqual([startCall, startCall]);
  expect(retry.calls.filter((line) => line.startsWith('docker image pull'))).toEqual([
    'docker image pull --quiet mirror.gcr.io/library/mariadb:lts',
    'docker image pull --quiet mirror.gcr.io/library/wordpress:latest',
    'docker image pull --quiet mirror.gcr.io/composer/composer@' + composer![1],
  ]);
  expect(retry.calls).toContain('cached-composer');
  expect(run('github-hosted', 1, 0, false).calls).not.toContain('cached-composer');
  expect(retry.calls.filter((line) => line.startsWith('docker image tag'))).toEqual([
    'docker image tag mirror.gcr.io/library/mariadb:lts mariadb:lts',
  ]);
  expect(run('github-hosted', 1, 7).status).toBe(7);
}, 30_000);

test('a Pages retry deploys the upload from the successful packaging job', () => {
  const source = fs.readFileSync(
    path.resolve(import.meta.dir, '../../.github/workflows/ci.yml'), 'utf8',
  );
  type Job = {
    needs: string;
    if: string;
    env?: Record<string, string>;
    permissions?: Record<string, string>;
    outputs?: Record<string, string>;
    steps: {
      uses?: string;
      with?: {
        name?: string;
        path?: string;
        artifact_name?: string;
        'retention-days'?: number;
      };
    }[];
  };
  const { jobs } = Bun.YAML.parse(source) as { jobs: Record<string, Job> };
  const build = jobs['package-docs'];
  const deploy = jobs['deploy-docs'];
  expect(build).toBeDefined();
  expect(build.needs).toBe('ci-complete');
  expect(deploy.needs).toBe('package-docs');
  for (const job of [build, deploy]) {
    expect(job.if).toContain("github.ref == 'refs/heads/main'");
    expect(job.if).toContain(`needs.${job.needs}.result == 'success'`);
  }
  expect(build.permissions?.['id-token']).toBeUndefined();
  expect(build.permissions?.pages).not.toBe('write');
  expect(build.steps.some((step) =>
    step.with?.name === 'migration-playground' &&
    step.with.path === 'apps/docs/dist/playground',
  )).toBe(true);
  const upload = build.steps.find((step) => step.uses?.startsWith('actions/upload-pages-artifact@'));
  expect(build.env?.PAGES_ARTIFACT).toContain('${{ github.run_attempt }}');
  expect(upload?.with?.name).toBe('${{ env.PAGES_ARTIFACT }}');
  expect(upload?.with?.['retention-days']).toBe(30);
  expect(build.outputs?.artifact_name).toBe(upload?.with?.name);

  // A deploy-only retry has a different run_attempt. Keep the producer's name.
  const publish = deploy.steps.find((step) => step.uses?.startsWith('actions/deploy-pages@'));
  expect(publish?.with?.artifact_name).toBe('${{ needs.package-docs.outputs.artifact_name }}');
  expect(deploy.steps.some((step) => step.uses?.startsWith('actions/upload-pages-artifact@'))).toBe(false);
});

test('scheduled WordPress E2E and shared unit tests use the same build independently', () => {
  const source = fs.readFileSync(
    path.resolve(import.meta.dir, '../../.github/workflows/test-matrix.yml'), 'utf8',
  );
  const { jobs } = Bun.YAML.parse(source) as {
    jobs: Record<string, { needs?: string; steps: { run?: string; with?: { name?: string } }[] }>;
  };
  const build = jobs.build;
  const unit = jobs['unit-tests'];
  const e2e = jobs['test-matrix'];
  const commands = (job: typeof build) =>
    job.steps.flatMap((step) => step.run?.trim().split('\n') ?? []);

  expect(commands(build)).toContain('bun run project-tools-prebuilt:prepare');
  expect(commands(build)).toContain('bun run examples:build');
  for (const job of [unit, e2e]) {
    expect(job.needs).toBe('build');
    expect(job.steps.some((step) => step.with?.name === 'matrix-build')).toBe(true);
  }
  expect(commands(unit)).toContain('bun run test');
  expect(commands(e2e)).not.toContain('bun run test');
  expect(commands(e2e)).toContain('bun run examples:test:e2e:ci');
});

test('scheduled WordPress E2E covers the scaffold default target and pins released cores', () => {
  const source = fs.readFileSync(
    path.resolve(import.meta.dir, '../../.github/workflows/test-matrix.yml'), 'utf8',
  );
  const e2e = (Bun.YAML.parse(source) as {
    jobs: Record<string, {
      env: Record<string, string>;
      strategy: { matrix: { wordpress: { name: string; core: string }[] } };
    }>;
  }).jobs['test-matrix'];
  const lanes = e2e.strategy.matrix.wordpress;

  expect(e2e.env.SCAFFOLD_DEFAULT_WORDPRESS_TARGET).toBe(
    DEFAULT_SCAFFOLD_WORDPRESS_TARGET_VERSION,
  );
  expect(lanes.some((lane) => lane.name === 'stable' && lane.core === '')).toBe(true);
  for (const lane of lanes.filter((entry) => entry.name !== 'stable')) {
    // Pinned lanes must name a released core (no beta/RC leftovers) and
    // download the exact archive their name asserts at runtime.
    expect(lane.name).toMatch(/^\d+\.\d+(\.\d+)?$/);
    expect(lane.core).toBe(`https://wordpress.org/wordpress-${lane.name}.zip`);
  }
});

afterEach(() => {
  for (const tempDir of tempDirs) {
    fs.rmSync(tempDir, { force: true, recursive: true });
  }
  tempDirs = [];
});

function writeJson(filePath: string, value: unknown) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function writeText(filePath: string, value: string) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, value, 'utf8');
}

function createMaintenancePolicyRepo() {
  const repoRoot = fs.mkdtempSync(
    path.join(os.tmpdir(), 'wp-typia-maintenance-policy-'),
  );
  tempDirs.push(repoRoot);

  writeJson(path.join(repoRoot, 'package.json'), {
    scripts: {
      'maintenance-automation:validate': MAINTENANCE_AUTOMATION_POLICY.ciScript,
      'ci:local':
        'bun run changesets:validate && bun run maintenance-automation:validate && bun run lint:all',
    },
  });

  writeText(
    path.join(repoRoot, '.github/dependabot.yml'),
    `version: 2\nupdates:\n  - package-ecosystem: 'github-actions'\n    directory: '/'\n    target-branch: 'main'\n    schedule:\n      interval: 'weekly'\n  - package-ecosystem: 'composer'\n    directory: '/'\n    target-branch: 'main'\n    schedule:\n      interval: 'weekly'\n`,
  );

  writeText(
    path.join(repoRoot, '.github/workflows/dependency-audit.yml'),
    `name: Dependency and Security Audit\non:\n  pull_request:\n    branches: [main]\n  push:\n    branches: [main]\n  schedule:\n    - cron: '30 0 * * 2'\n  workflow_dispatch:\njobs:\n  composer-audit:\n    name: Composer Audit\n    steps:\n      - run: composer audit --locked\n  bun-audit:\n    if: github.event_name == 'schedule' || github.event_name == 'workflow_dispatch'\n    name: Bun Audit\n    steps:\n      - run: bun audit --audit-level high\n`,
  );

  writeText(
    path.join(repoRoot, '.github/workflows/ci.yml'),
    `jobs:\n  lint:\n    steps:\n      - name: Validate maintenance automation policy\n        run: bun run maintenance-automation:validate\n  test:\n    steps: []\n`,
  );

  writeText(
    path.join(repoRoot, '.github/workflows/release-pr.yml'),
    `jobs:\n  update-release-pr:\n    steps:\n      - name: Create or update release PR\n        with:\n          add-paths: |\n            .sampo/**\n            bun.lock\n            composer.lock\n            examples/**/CHANGELOG.md\n            examples/**/package.json\n            packages/**/CHANGELOG.md\n            packages/**/package.json\n`,
  );

  writeText(
    path.join(repoRoot, '.github/workflows/test-matrix.yml'),
    `jobs:\n  security-scan:\n    name: CodeQL Scan\n    steps:\n      - name: Run CodeQL\n        uses: github/codeql-action/init@v4\n`,
  );

  writeText(
    path.join(repoRoot, '.github/workflows/gutenberg-upstream-watch.yml'),
    `name: Gutenberg Upstream TypeScript Watch\non:\n  schedule:\n    - cron: '0 6 * * 2'\n  workflow_dispatch:\npermissions:\n  contents: read\n  issues: write\nenv:\n  GUTENBERG_UPSTREAM_REPO: 'WordPress/gutenberg'\n  WATCH_ISSUE_NUMBER: '283'\njobs:\n  gutenberg-upstream-watch:\n    steps:\n      - env:\n          GUTENBERG_UPSTREAM_TOKEN: \${{ secrets.GUTENBERG_UPSTREAM_TOKEN || vars.GUTENBERG_UPSTREAM_TOKEN || '' }}\n        run: node scripts/gutenberg-upstream-watch.mjs --report-file ./report.md\n      - uses: actions/upload-artifact@v7\n      - name: Update issue #283\n        run: |\n          echo '<!-- gutenberg-upstream-watch --> WordPress/gutenberg'\n          echo \"comment.user?.login === 'github-actions[bot]'\"\n          echo 'comment.body?.startsWith(marker)'\n`,
  );

  writeText(
    path.join(
      repoRoot,
      'apps/docs/src/content/docs/maintainers/maintenance-automation-policy.md',
    ),
    `Dependabot updates\ngithub-actions\ncomposer\nrelease/sampo\nbun audit --audit-level high\ncomposer audit --locked\nscheduled/manual\n.github/workflows/dependency-audit.yml\n.github/workflows/gutenberg-upstream-watch.yml\n.github/workflows/test-matrix.yml\nWordPress/gutenberg\n@wordpress/blocks\n@wordpress/block-editor\n@wordpress/data\nissue \`#283\`\n`,
  );

  writeText(
    path.join(repoRoot, 'README.md'),
    `[Maintenance Automation Policy](https://imjlk.github.io/wp-typia/maintainers/maintenance-automation-policy/)\nbun run maintenance-automation:validate\n`,
  );

  writeText(
    path.join(repoRoot, 'CONTRIBUTING.md'),
    `bun run maintenance-automation:validate\n[\`docs/maintenance-automation-policy.md\`](https://imjlk.github.io/wp-typia/maintainers/maintenance-automation-policy/)\nDependabot\nrelease/sampo\n`,
  );

  return repoRoot;
}

describe('validateMaintenanceAutomationPolicy', () => {
  test('passes when the repo matches the documented maintenance automation baseline', () => {
    const repoRoot = createMaintenancePolicyRepo();

    expect(validateMaintenanceAutomationPolicy(repoRoot)).toEqual({
      errors: [],
      valid: true,
    });
  });

  test('fails when dependabot coverage drifts from the chosen baseline', () => {
    const repoRoot = createMaintenancePolicyRepo();
    writeText(
      path.join(repoRoot, '.github/dependabot.yml'),
      `version: 2\nupdates:\n  - package-ecosystem: 'github-actions'\n    directory: '/'\n`,
    );

    const result = validateMaintenanceAutomationPolicy(repoRoot);

    expect(result.valid).toBe(false);
    expect(result.errors).toContain(
      '.github/dependabot.yml must configure a composer update lane.',
    );
    expect(result.errors).toContain(
      '.github/dependabot.yml must keep the github-actions lane targeting the main branch.',
    );
    expect(result.errors).toContain(
      '.github/dependabot.yml must keep the github-actions lane on a weekly update cadence.',
    );
  });

  test('fails when dependabot widens automation beyond the documented ecosystems', () => {
    const repoRoot = createMaintenancePolicyRepo();
    writeText(
      path.join(repoRoot, '.github/dependabot.yml'),
      `version: 2\nupdates:\n  - package-ecosystem: 'github-actions'\n    directory: '/'\n    target-branch: 'main'\n    schedule:\n      interval: 'weekly'\n  - package-ecosystem: composer\n    directory: '/'\n    target-branch: 'main'\n    schedule:\n      interval: 'weekly'\n  - package-ecosystem: npm\n    directory: '/'\n    target-branch: 'main'\n    schedule:\n      interval: 'weekly'\n`,
    );

    const result = validateMaintenanceAutomationPolicy(repoRoot);

    expect(result.valid).toBe(false);
    expect(result.errors).toContain(
      '.github/dependabot.yml must not widen automation beyond github-actions, composer; found npm.',
    );
  });

  test('accepts equivalent YAML quoting styles for required dependabot ecosystems', () => {
    const repoRoot = createMaintenancePolicyRepo();
    writeText(
      path.join(repoRoot, '.github/dependabot.yml'),
      `version: 2\nupdates:\n  - package-ecosystem: "github-actions"\n    directory: '/'\n    target-branch: 'main'\n    schedule:\n      interval: 'weekly'\n  - package-ecosystem: composer\n    directory: '/'\n    target-branch: 'main'\n    schedule:\n      interval: 'weekly'\n`,
    );

    expect(validateMaintenanceAutomationPolicy(repoRoot)).toEqual({
      errors: [],
      valid: true,
    });
  });

  test('fails when a documented dependabot ecosystem is configured more than once', () => {
    const repoRoot = createMaintenancePolicyRepo();
    writeText(
      path.join(repoRoot, '.github/dependabot.yml'),
      `version: 2\nupdates:\n  - package-ecosystem: 'github-actions'\n    directory: '/'\n    target-branch: 'main'\n    schedule:\n      interval: 'weekly'\n  - package-ecosystem: 'github-actions'\n    directory: '/'\n    target-branch: 'main'\n    schedule:\n      interval: 'weekly'\n  - package-ecosystem: composer\n    directory: '/'\n    target-branch: 'main'\n    schedule:\n      interval: 'weekly'\n`,
    );

    const result = validateMaintenanceAutomationPolicy(repoRoot);

    expect(result.valid).toBe(false);
    expect(result.errors).toContain(
      '.github/dependabot.yml must configure exactly one github-actions update lane.',
    );
  });

  test('fails when audit workflows or ci hooks drift', () => {
    const repoRoot = createMaintenancePolicyRepo();
    writeText(
      path.join(repoRoot, '.github/workflows/dependency-audit.yml'),
      `name: Dependency and Security Audit\njobs:\n  composer-audit:\n    if: github.event_name == 'schedule' || github.event_name == 'workflow_dispatch'\n    name: Composer Audit\n    steps:\n      - run: composer audit --locked\n  bun-audit:\n    name: Bun Audit\n`,
    );
    writeText(
      path.join(repoRoot, '.github/workflows/ci.yml'),
      `jobs:\n  lint:\n    steps:\n      - run: bun run lint:repo\n`,
    );
    writeText(
      path.join(repoRoot, '.github/workflows/test-matrix.yml'),
      `jobs:\n  security-scan:\n    name: CodeQL Scan\n    steps:\n      - name: Run Bun audit\n        run: bun audit --audit-level high\n`,
    );
    writeText(
      path.join(repoRoot, '.github/workflows/gutenberg-upstream-watch.yml'),
      `name: Gutenberg Upstream TypeScript Watch\njobs:\n  watch:\n    steps:\n      - run: node scripts/other-script.mjs\n`,
    );

    const result = validateMaintenanceAutomationPolicy(repoRoot);

    expect(result.valid).toBe(false);
    expect(result.errors).toContain(
      '.github/workflows/dependency-audit.yml must include "pull_request:\\n    branches: [main]".',
    );
    expect(result.errors).toContain(
      '.github/workflows/dependency-audit.yml must keep Bun Audit gated to schedule/workflow_dispatch.',
    );
    expect(result.errors).toContain(
      '.github/workflows/dependency-audit.yml must keep Composer Audit ungated so it runs on pull_request and push events.',
    );
    expect(result.errors).toContain(
      '.github/workflows/ci.yml lint job must include "run: bun run maintenance-automation:validate".',
    );
    expect(result.errors).toContain(
      '.github/workflows/test-matrix.yml should not duplicate the Bun audit step now that dependency-audit.yml owns the fast audit lane.',
    );
    expect(result.errors).toContain(
      '.github/workflows/gutenberg-upstream-watch.yml must include "WATCH_ISSUE_NUMBER: \'283\'".',
    );
  });

  test('fails when release PR staging drops publishable examples or regenerated locks', () => {
    const repoRoot = createMaintenancePolicyRepo();
    writeText(
      path.join(repoRoot, '.github/workflows/release-pr.yml'),
      `jobs:\n  update-release-pr:\n    steps:\n      - name: Create or update release PR\n        with:\n          add-paths: |\n            .sampo/**\n            packages/**/CHANGELOG.md\n            packages/**/package.json\n`,
    );

    const result = validateMaintenanceAutomationPolicy(repoRoot);

    expect(result.valid).toBe(false);
    expect(result.errors).toContain(
      '.github/workflows/release-pr.yml must stage "bun.lock" in the release PR add-paths block.',
    );
    expect(result.errors).toContain(
      '.github/workflows/release-pr.yml must stage "composer.lock" in the release PR add-paths block.',
    );
    expect(result.errors).toContain(
      '.github/workflows/release-pr.yml must stage "examples/**/CHANGELOG.md" in the release PR add-paths block.',
    );
    expect(result.errors).toContain(
      '.github/workflows/release-pr.yml must stage "examples/**/package.json" in the release PR add-paths block.',
    );
  });

  test('fails when docs and local scripts stop reflecting the policy', () => {
    const repoRoot = createMaintenancePolicyRepo();
    const packageJsonPath = path.join(repoRoot, 'package.json');
    const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'));
    packageJson.scripts['ci:local'] = 'bun run lint:all';
    writeJson(packageJsonPath, packageJson);
    writeText(path.join(repoRoot, 'README.md'), 'maintenance docs missing\n');

    const result = validateMaintenanceAutomationPolicy(repoRoot);

    expect(result.valid).toBe(false);
    expect(result.errors).toContain(
      'package.json must include "bun run maintenance-automation:validate" in scripts["ci:local"].',
    );
    expect(result.errors).toContain(
      'README.md must mention "[Maintenance Automation Policy](https://imjlk.github.io/wp-typia/maintainers/maintenance-automation-policy/)".',
    );
  });
});
