import { describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';

import { getEnvironmentDoctorChecks } from '../../packages/wp-typia-project-tools/src/runtime/cli-doctor-environment';
import { inferPackageManagerId } from '../../packages/wp-typia-project-tools/src/runtime/package-managers';
import {
  createTempFixture,
  writeJsonFile,
  writeTextFile,
} from '../helpers/file-fixtures';

async function checkWithoutBun(cwd: string) {
  const original = process.env.PATH;
  let checks;
  try {
    // Version probes run synchronously. Restore PATH before yielding to any other test.
    process.env.PATH = path.join(cwd, 'missing-bin');
    checks = getEnvironmentDoctorChecks(cwd);
  } finally {
    if (original === undefined) delete process.env.PATH;
    else process.env.PATH = original;
  }
  return (await checks).find((row) => row.label === 'Bun');
}

describe('doctor environment', () => {
  test.skipIf(!Bun.which('bun'))('reports the detected Bun version even in an npm project', async () => {
    const cwd = createTempFixture({ 'package.json': '{"packageManager":"npm@11.0.0"}' });
    try {
      const checks = await getEnvironmentDoctorChecks(cwd);
      expect(checks.find((row) => row.label === 'Bun')).toMatchObject({
        status: 'pass',
        detail: expect.stringMatching(/^Detected \d+/),
      });
    } finally {
      fs.rmSync(cwd, { force: true, recursive: true });
    }
  });

  test('distinguishes explicit package manager signals from the default npm fallback', async () => {
    const root = createTempFixture({ 'package.json': '{}', 'src/index.ts': '' });
    const cwd = path.join(root, 'src');
    const manifest = path.join(root, 'package.json');
    try {
      expect(inferPackageManagerId(root)).toBe('npm');
      expect(await checkWithoutBun(cwd)).toMatchObject({ status: 'fail', detail: 'Not available' });
      for (const [file, manager] of [
        ['npm-shrinkwrap.json', 'npm'],
        ['.pnp.cjs', 'yarn'],
        ['pnpm-lock.yaml', 'pnpm'],
      ] as const) {
        writeTextFile(path.join(root, file), '');
        expect(inferPackageManagerId(root)).toBe(manager);
        expect(await checkWithoutBun(cwd)).toMatchObject({
          status: 'pass',
          detail: expect.stringContaining(`Optional for ${manager}`),
        });
      }
      writeTextFile(path.join(root, 'bun.lockb'), '');
      expect((await checkWithoutBun(cwd))?.status).toBe('fail');
      writeJsonFile(manifest, { packageManager: 'yarn@4.0.0' });
      expect((await checkWithoutBun(cwd))?.status).toBe('pass');
      writeJsonFile(manifest, { packageManager: 'npm@11.0.0', engines: { bun: '>=1' } });
      expect((await checkWithoutBun(cwd))?.status).toBe('fail');
    } finally {
      fs.rmSync(root, { force: true, recursive: true });
    }
  });

  test('stops at project boundaries and keeps invalid or unknown manifests strict', async () => {
    const root = createTempFixture({
      'package.json': '{"packageManager":"npm@11.0.0"}',
      'child/.git': 'gitdir: ../repo',
    });
    const cwd = path.join(root, 'child');
    try {
      expect((await checkWithoutBun(cwd))?.status).toBe('fail');
      fs.rmSync(path.join(cwd, '.git'));
      writeTextFile(path.join(cwd, 'package.json'), '{}');
      expect((await checkWithoutBun(cwd))?.status).toBe('fail');
      writeTextFile(path.join(cwd, 'package-lock.json'), '{}');
      for (const contents of [
        '{',
        '[]',
        '{"packageManager":false}',
        '{"packageManager":"unknown@1"}',
        '{"packageManager":"bun@1.4.5"}',
      ]) {
        writeTextFile(path.join(cwd, 'package.json'), contents);
        expect((await checkWithoutBun(cwd))?.status).toBe('fail');
      }
    } finally {
      fs.rmSync(root, { force: true, recursive: true });
    }
  });
});
