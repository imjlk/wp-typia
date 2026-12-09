import { describe, expect, test } from 'bun:test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Root contributor and agent docs drift silently: commands get renamed and
 * paths move while the prose stays. These checks make every `bun run` command
 * and repo-relative path those docs mention resolve against the checkout.
 */

const repoRoot = path.resolve(import.meta.dir, '../..');
const DOCS = ['AGENTS.md', 'CONTRIBUTING.md', 'README.md', 'UPGRADE.md'];

/**
 * AGENTS.md is loaded into every agent session; keep it to what automated
 * checks cannot catch. Raise this only with evidence that the extra text helps.
 */
const AGENTS_MD_BYTE_BUDGET = 1024;

/** Agent-facing instruction files other tools pick up from a checkout. */
const AGENT_TEXT_PATTERN =
  /(^|\/)(AGENTS\.md|CLAUDE\.md|GEMINI\.md|SKILL\.md|\.cursorrules|\.clinerules|\.windsurfrules|copilot-instructions\.md)$|^\.(cursor|zcode|claude\/(skills|commands|agents)|agents|windsurf)\//;

/**
 * Scripts and paths that only exist inside generated projects. Each entry must
 * still be emitted by a scaffold template, so the allowlist cannot go stale.
 */
const GENERATED_PROJECT_SCRIPTS = [
  'wp-typia:add',
  'wp-typia:doctor',
  'wp-typia:sync',
];
const GENERATED_PROJECT_PATHS = [
  'scripts/block-config.ts',
  'scripts/apply-ttsc-lint-compat.mjs',
];
const TEMPLATE_ROOTS = [
  'packages/create-workspace-template',
  'packages/wp-typia-project-tools/templates',
  'packages/wp-typia-project-tools/src/runtime',
];

const read = (relativePath: string) =>
  fs.readFileSync(path.join(repoRoot, relativePath), 'utf8');

const readJson = (relativePath: string) =>
  JSON.parse(read(relativePath)) as {
    name?: string;
    scripts?: Record<string, string>;
  };

function packageScriptsByName(): Map<string, Set<string>> {
  const scripts = new Map<string, Set<string>>();
  for (const entry of fs.readdirSync(path.join(repoRoot, 'packages'))) {
    const manifestPath = path.join('packages', entry, 'package.json');
    if (!fs.existsSync(path.join(repoRoot, manifestPath))) continue;
    const manifest = readJson(manifestPath);
    if (manifest.name)
      scripts.set(manifest.name, new Set(Object.keys(manifest.scripts ?? {})));
  }
  return scripts;
}

function templateSourcesMention(needle: string): boolean {
  const stack = TEMPLATE_ROOTS.map((root) => path.join(repoRoot, root));
  while (stack.length > 0) {
    const current = stack.pop()!;
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name === 'dist') continue;
      const fullPath = path.join(current, entry.name);
      if (entry.isDirectory()) {
        stack.push(fullPath);
      } else if (fs.readFileSync(fullPath, 'utf8').includes(needle)) {
        return true;
      }
    }
  }
  return false;
}

function collectCommands(source: string) {
  return [
    ...source.matchAll(/bun run (?:--filter (\S+) )?([a-z0-9][a-z0-9:_-]*)/g),
  ].map(([, filter, script]) => ({ filter, script: script! }));
}

function collectRepoPaths(source: string) {
  return [
    ...source.matchAll(
      /`((?:packages|examples|scripts|tests|apps|\.github)\/[^`\s*{}<>]+)`/g,
    ),
  ].map(([, candidate]) => candidate!.replace(/[.,:;]+$/, ''));
}

describe('agent and contributor doc references', () => {
  test('CLAUDE.md only imports AGENTS.md', () => {
    expect(read('CLAUDE.md')).toBe('@AGENTS.md\n');
  });

  test('AGENTS.md is the only tracked agent instruction text', () => {
    // Skills, rules and plans from other agent tools bypass the byte budget
    // and go stale unseen. Tool configuration (.codex/config.toml) is fine.
    const tracked = execFileSync('git', ['ls-files'], {
      cwd: repoRoot,
      encoding: 'utf8',
    })
      .split('\n')
      .filter((file) => AGENT_TEXT_PATTERN.test(file));
    expect(tracked.sort()).toEqual(['AGENTS.md', 'CLAUDE.md']);
  });

  test(`AGENTS.md stays within ${AGENTS_MD_BYTE_BUDGET} bytes`, () => {
    expect(Buffer.byteLength(read('AGENTS.md'))).toBeLessThanOrEqual(
      AGENTS_MD_BYTE_BUDGET,
    );
  });

  test('generated-project allowlists are still emitted by scaffold templates', () => {
    for (const script of GENERATED_PROJECT_SCRIPTS) {
      expect({
        script,
        emitted: templateSourcesMention(`"${script}"`),
      }).toEqual({
        script,
        emitted: true,
      });
    }
    for (const generatedPath of GENERATED_PROJECT_PATHS) {
      expect({
        generatedPath,
        emitted: templateSourcesMention(path.basename(generatedPath)),
      }).toEqual({ generatedPath, emitted: true });
    }
  });

  const rootScripts = new Set(
    Object.keys(readJson('package.json').scripts ?? {}),
  );
  const workspaceScripts = packageScriptsByName();

  for (const doc of DOCS) {
    test(`${doc} only names existing bun scripts and repo paths`, () => {
      const source = read(doc);
      const missing: string[] = [];

      for (const { filter, script } of collectCommands(source)) {
        if (filter) {
          if (!workspaceScripts.get(filter)?.has(script)) {
            missing.push(`bun run --filter ${filter} ${script}`);
          }
        } else if (
          !rootScripts.has(script) &&
          !GENERATED_PROJECT_SCRIPTS.includes(script)
        ) {
          missing.push(`bun run ${script}`);
        }
      }

      for (const repoPath of collectRepoPaths(source)) {
        if (
          !GENERATED_PROJECT_PATHS.includes(repoPath) &&
          !fs.existsSync(path.join(repoRoot, repoPath))
        ) {
          missing.push(repoPath);
        }
      }

      expect(missing).toEqual([]);
    });
  }
});
