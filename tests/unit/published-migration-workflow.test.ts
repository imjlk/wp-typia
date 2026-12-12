import { expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

type Job = {
  needs?: string;
  permissions?: Record<string, string>;
  steps: { uses?: string; with?: Record<string, unknown>; run?: string }[];
};

const workflow = Bun.YAML.parse(
  fs.readFileSync(
    path.resolve(import.meta.dir, '../../.github/workflows/publish.yml'),
    'utf8',
  ),
) as { permissions: Record<string, string>; jobs: Record<string, Job> };

test('only a successful publish can start the read-only registry smoke', () => {
  const { publish, smoke } = workflow.jobs;
  expect(smoke.needs).toBe('publish');
  expect(smoke).not.toHaveProperty('if');
  expect(smoke.permissions ?? workflow.permissions).toEqual({ contents: 'read' });
  expect(publish.permissions?.['id-token']).toBe('write');
  const checkout = (job: Job) =>
    job.steps.find((step) => step.uses?.startsWith('actions/checkout@'))?.with;
  expect(checkout(smoke)?.ref).toBe(checkout(publish)?.ref);
  expect(checkout(smoke)?.['persist-credentials']).toBe(false);
});

test('the smoke runs the exact release CLI version without a workspace install', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wp-typia-smoke-job-'));
  try {
    fs.mkdirSync(path.join(dir, 'packages/wp-typia'), { recursive: true });
    fs.writeFileSync(
      path.join(dir, 'packages/wp-typia/package.json'),
      JSON.stringify({ name: 'wp-typia', version: '1.2.3' }),
    );
    fs.mkdirSync(path.join(dir, 'scripts'));
    fs.writeFileSync(
      path.join(dir, 'scripts/smoke-published-migration.mjs'),
      'console.log(JSON.stringify(process.argv.slice(2))); process.exitCode = 7;',
    );
    const commands = workflow.jobs.smoke.steps.flatMap((step) => step.run ?? []);
    expect(commands).toHaveLength(1);
    const result = Bun.spawnSync(
      ['bash', '-eo', 'pipefail', '-c', commands[0]],
      {
        cwd: dir,
      },
    );
    expect(result.stdout.toString().trim()).toBe('["1.2.3"]');
    expect(result.exitCode).toBe(7);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
