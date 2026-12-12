import { expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dir, '../..');

// Exercise the real package order, including the workspace template.
function publish(mode: 'delayed' | 'timeout' | 'denied' | 'dry-run') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wp-typia-registry-'));
  try {
    const script = 'scripts/publish-oidc.sh';
    fs.mkdirSync(path.join(dir, 'scripts'));
    fs.copyFileSync(path.join(root, script), path.join(dir, script));
    for (const entry of fs.readdirSync(path.join(root, 'packages'))) {
      const manifest = path.join('packages', entry, 'package.json');
      if (!fs.existsSync(path.join(root, manifest))) continue;
      const { name } = JSON.parse(
        fs.readFileSync(path.join(root, manifest), 'utf8'),
      );
      fs.mkdirSync(path.dirname(path.join(dir, manifest)), { recursive: true });
      fs.writeFileSync(
        path.join(dir, manifest),
        JSON.stringify({ name, version: '1.2.3' }),
      );
    }

    const log = path.join(dir, 'actions');
    fs.writeFileSync(
      path.join(dir, 'sleep'),
      '#!/bin/sh\necho wait >> "$LOG"\n',
      { mode: 0o755 },
    );
    fs.writeFileSync(
      path.join(dir, 'npm'),
      `#!/usr/bin/env bash
set -eu
case "$1" in
  view)
    case "$2" in
      @wp-typia/project-tools@1.2.3) [[ "$MODE" == timeout ]] ;;
      wp-typia@1.2.3) exit 1 ;;
    esac ;;
  publish)
    echo "publish \${PWD##*/}" >> "$LOG" ;;
  pack)
    [[ " $* " == *" --dry-run "* && " $* " == *" --ignore-scripts "* ]]
    case "$2" in
      @wp-typia/project-tools@1.2.3|@wp-typia/create-workspace-template@1.2.3|wp-typia@1.2.3) ;;
      *) exit 0 ;;
    esac
    echo "pack $2" >> "$LOG"
    if [[ "$2" == @wp-typia/project-tools@1.2.3 ]]; then
      count=$(grep -c "^pack $2$" "$LOG")
      case "$MODE:$count" in
        denied:*) echo "npm error code E403" >&2; exit 1 ;;
        delayed:1) echo "npm error code ETARGET" >&2; exit 1 ;;
        delayed:2|timeout:*) echo "npm error code E404" >&2; exit 1 ;;
      esac
    fi ;;
  *) exit 2 ;;
esac
`,
      { mode: 0o755 },
    );

    const result = spawnSync('bash', [script], {
      cwd: dir,
      encoding: 'utf8',
      timeout: 20_000,
      env: {
        ...process.env,
        PATH: dir + path.delimiter + process.env.PATH,
        MODE: mode,
        TMPDIR: dir,
        LOG: log,
        DRY_RUN: mode === 'dry-run' ? '1' : '0',
      },
    });
    if (result.error) throw result.error;
    const actions = fs.readFileSync(log, 'utf8').trim().split('\n');
    return { actions, status: result.status, stderr: result.stderr };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('waits for project-tools and the workspace template before publishing the CLI', () => {
  const { actions, status } = publish('delayed');
  expect(status).toBe(0);
  expect(actions).toEqual([
    'publish wp-typia-project-tools',
    'pack @wp-typia/project-tools@1.2.3',
    'wait',
    'pack @wp-typia/project-tools@1.2.3',
    'wait',
    'pack @wp-typia/project-tools@1.2.3',
    'pack @wp-typia/create-workspace-template@1.2.3',
    'publish wp-typia',
    'pack wp-typia@1.2.3',
  ]);
}, 30_000);

test('a rerun stops if the dependency is listed but still cannot be downloaded', () => {
  const { actions, status, stderr } = publish('timeout');
  expect(status).toBe(1);
  expect(stderr).toContain('@wp-typia/project-tools@1.2.3');
  expect(stderr).toContain('E404');
  expect(actions.filter((entry) => entry === 'wait')).toHaveLength(30);
  expect(actions.some((action) => action.startsWith('publish '))).toBe(false);
}, 30_000);

test('does not retry unrelated registry errors or publish dependents', () => {
  const { actions, status, stderr } = publish('denied');
  expect(status).toBe(1);
  expect(stderr).toContain('E403');
  expect(actions).not.toContain('wait');
  expect(actions).not.toContain('publish wp-typia');
}, 30_000);

test('a dry run does not wait for unpublished packages', () => {
  const { actions, status } = publish('dry-run');
  expect(status).toBe(0);
  expect(actions).toEqual([
    'publish wp-typia-project-tools',
    'publish wp-typia',
  ]);
}, 30_000);
