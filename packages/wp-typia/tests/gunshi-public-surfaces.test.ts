import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { describe, expect, test } from 'bun:test';

import { detectAIAgents } from '../src/ai-agent-detection';
import {
  prefersStructuredCliArgv,
  prefersStructuredCliOutput,
} from '../src/cli-diagnostic-output';
import { renderCompletionScript } from '../src/completions';
import { loadMcpToolGroups, syncMcpSchemas } from '../src/mcp';
import { getSkillCommandSummaries, syncSkills } from '../src/skills';

const AI_ENV_KEYS = [
  'AGENT',
  'AMP_CURRENT_THREAD_ID',
  'CLAUDE_CODE',
  'CLAUDECODE',
  'CODEX_CI',
  'CODEX_SANDBOX',
  'CODEX_THREAD_ID',
  'CURSOR_AGENT',
  'GEMINI_CLI',
  'OPENCODE',
] as const;

function withProcessEnv<T>(
  overrides: Partial<NodeJS.ProcessEnv>,
  callback: () => T,
): T {
  const keys = new Set([...AI_ENV_KEYS, ...Object.keys(overrides)]);
  const previous = new Map<string, string | undefined>();

  for (const key of keys) {
    previous.set(key, process.env[key]);
    delete process.env[key];
  }
  for (const [key, value] of Object.entries(overrides)) {
    if (value !== undefined) {
      process.env[key] = value;
    }
  }

  try {
    return callback();
  } finally {
    for (const key of keys) {
      const value = previous.get(key);
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  }
}

function writeJson(filePath: string, value: unknown): void {
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

describe('Gunshi public CLI surfaces', () => {
  test('detects supported AI-agent environments and structured-output defaults', () => {
    expect(detectAIAgents({ CODEX_THREAD_ID: 'thread-1' }).aiAgents).toEqual([
      'codex',
    ]);
    expect(detectAIAgents({ AGENT: 'amp' }).aiAgents).toEqual(['amp']);
    expect(detectAIAgents({ OPENCODE: '1' }).aiAgents).toEqual(['opencode']);
    expect(
      detectAIAgents({
        CLAUDE_CODE: '1',
        CURSOR_AGENT: '1',
        GEMINI_CLI: '1',
      }).aiAgents,
    ).toEqual(['claude', 'cursor', 'gemini']);

    withProcessEnv({ CODEX_SANDBOX: 'read-write' }, () => {
      expect(prefersStructuredCliArgv(['doctor'])).toBe(true);
      expect(prefersStructuredCliArgv(['doctor', '--format', 'text'])).toBe(
        false,
      );
      expect(prefersStructuredCliArgv(['doctor', '--format=json'])).toBe(true);
    });

    withProcessEnv({}, () => {
      expect(prefersStructuredCliArgv(['doctor'])).toBe(false);
      expect(
        prefersStructuredCliOutput({
          context: { store: { isAIAgent: true } },
          output: () => undefined,
        }),
      ).toBe(true);
    });
  });

  test('renders first-party shell completion scripts for public aliases', () => {
    const bash = renderCompletionScript('bash');
    const zsh = renderCompletionScript('zsh');
    const fish = renderCompletionScript('fish');

    expect(bash).toContain('# bash completion for wp-typia');
    expect(bash).toContain('wp-typia complete -- bash');
    expect(zsh).toContain('#compdef wp-typia');
    expect(fish).toContain('complete -c wp-typia');
    expect(fish).toContain('-a "skills"');
  });

  test('installs the block workflow for Studio and Claude Code and preserves edits', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wp-typia-studio-'));
    const home = path.join(root, 'home');
    const cwd = path.join(root, 'site');
    const runtime = {
      homeDir: () => home,
      dataHome: () => path.join(root, 'data'),
    };
    const claude = path.join(home, '.claude');
    const studio = path.join(home, '.studio');
    const file = (base: string) => path.join(base, 'skills/wp-typia/SKILL.md');
    try {
      for (const dir of [claude, studio, cwd])
        fs.mkdirSync(dir, { recursive: true });
      const env = {
        CLAUDE_CONFIG_DIR: claude,
        CODEX_HOME: path.join(home, '.codex'),
        XDG_CONFIG_HOME: path.join(home, '.config'),
      };
      const sync = (global: boolean) => withProcessEnv(
        env,
        () => syncSkills({ cwd, global, runtime }),
      );
      const global = await sync(true);
      expect(global.agents.map((agent) => agent.agent)).toContain('WordPress Studio');
      const guide = fs.readFileSync(file(studio), 'utf8');
      expect(fs.readFileSync(file(claude), 'utf8')).toBe(guide);
      expect(guide).toContain("buttonLabel: 'buttonText'");
      expect(guide).toContain('data.report.warnings');
      expect(guide).toContain('migrate upgrade-rules --all');
      expect(guide).toContain('migration:verify -- --deprecations');
      expect(guide).toContain('migration-version v1 --force');
      expect(guide).toContain('tags.MaxLength<120>');
      expect(guide.indexOf('## Change a block')).toBeLessThan(guide.indexOf('## Command lookup'));
      await sync(false);
      const shared = file(path.join(cwd, '.agents'));
      expect(fs.readFileSync(shared, 'utf8')).toBe(guide);
      expect(fs.readFileSync(file(path.join(cwd, '.claude')), 'utf8')).toBe(guide);
      expect(fs.existsSync(path.join(cwd, '.studio'))).toBe(false);
      fs.writeFileSync(shared, '# Local instructions');
      const again = await sync(false);
      expect(again.updated).toBe(false);
      expect(again.agents[0]?.mode).toBe('skipped');
      expect(fs.readFileSync(shared, 'utf8')).toBe('# Local instructions');

      const disabled = path.join(studio, 'disabled-skills/wp-typia');
      fs.mkdirSync(path.dirname(disabled), { recursive: true });
      fs.renameSync(path.dirname(file(studio)), disabled);
      await sync(true);
      expect(fs.existsSync(file(studio))).toBe(false);

      // A disabled link still records the user's choice if its target is gone.
      if (fs.lstatSync(disabled).isSymbolicLink()) {
        fs.rmSync(path.dirname(file(path.join(home, '.agents'))), { recursive: true });
        expect(fs.existsSync(disabled)).toBe(false);
        await sync(true);
        expect(fs.readFileSync(file(claude), 'utf8')).toBe(guide);
        expect(fs.readFileSync(path.join(disabled, 'SKILL.md'), 'utf8')).toBe(guide);
        expect(fs.existsSync(file(studio))).toBe(false);
      }
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  test('derives skill command metadata and syncs compact SKILL.md files', async () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'wp-typia-skills-'));
    const home = path.join(tempRoot, 'home');
    const cwd = path.join(tempRoot, 'project');
    const dataHome = path.join(tempRoot, 'data');

    try {
      fs.mkdirSync(path.join(home, '.codex'), { recursive: true });
      fs.mkdirSync(cwd, { recursive: true });

      const commands = getSkillCommandSummaries();
      expect(
        commands.find((command) => command.name === 'skills'),
      ).toMatchObject({
        options: ['force', 'global', 'local'],
        subcommands: ['list', 'sync'],
      });
      expect(commands.find((command) => command.name === 'mcp')).toMatchObject({
        subcommands: ['serve', 'list', 'sync', 'call'],
        options: expect.arrayContaining(['root', 'tool']),
      });
      expect(commands.find((command) => command.name === 'add')?.options).toContain(
        'tags',
      );
      expect(
        commands.find((command) => command.name === 'add')?.options,
      ).not.toContain('tag');

      const result = await withProcessEnv(
        {
          CODEX_HOME: path.join(home, '.codex'),
          XDG_CONFIG_HOME: path.join(home, '.config'),
          XDG_DATA_HOME: dataHome,
        },
        () =>
          syncSkills({
            cwd,
            global: true,
            runtime: {
              dataHome: () => dataHome,
              homeDir: () => home,
            },
          }),
      );

      const canonicalSkill = path.join(
        home,
        '.agents',
        'skills',
        'wp-typia',
        'SKILL.md',
      );
      const codexSkill = path.join(home, '.codex', 'skills', 'wp-typia');

      expect(result.updated).toBe(true);
      expect(result.paths).toContain(path.dirname(canonicalSkill));
      expect(fs.readFileSync(canonicalSkill, 'utf8')).toContain(
        '`wp-typia skills`',
      );
      expect(fs.readFileSync(canonicalSkill, 'utf8')).toContain('wp-typia mcp serve');
      expect(fs.existsSync(codexSkill)).toBe(true);
      expect(result.agents).toContainEqual(
        expect.objectContaining({
          agent: 'Codex',
          path: codexSkill,
        }),
      );

      fs.rmSync(codexSkill, { force: true, recursive: true });
      const resync = await withProcessEnv(
        {
          CODEX_HOME: path.join(home, '.codex'),
          XDG_CONFIG_HOME: path.join(home, '.config'),
          XDG_DATA_HOME: dataHome,
        },
        () =>
          syncSkills({
            cwd,
            global: true,
            runtime: {
              dataHome: () => dataHome,
              homeDir: () => home,
            },
          }),
      );

      expect(resync.updated).toBe(true);
      expect(fs.existsSync(path.join(codexSkill, 'SKILL.md'))).toBe(true);

      fs.rmSync(codexSkill, { force: true, recursive: true });
      fs.mkdirSync(codexSkill, { recursive: true });
      fs.writeFileSync(path.join(codexSkill, 'SKILL.md'), '# Custom skill\n');
      const preserved = await withProcessEnv(
        {
          CODEX_HOME: path.join(home, '.codex'),
          XDG_CONFIG_HOME: path.join(home, '.config'),
          XDG_DATA_HOME: dataHome,
        },
        () =>
          syncSkills({
            cwd,
            global: true,
            runtime: {
              dataHome: () => dataHome,
              homeDir: () => home,
            },
          }),
      );

      expect(preserved.agents).toContainEqual(
        expect.objectContaining({
          agent: 'Codex',
          mode: 'skipped',
          path: codexSkill,
          reason: expect.stringContaining('not managed by wp-typia'),
        }),
      );
      expect(fs.readFileSync(path.join(codexSkill, 'SKILL.md'), 'utf8')).toBe(
        '# Custom skill\n',
      );

      const generatedSkill = fs.readFileSync(canonicalSkill, 'utf8');
      fs.writeFileSync(path.join(codexSkill, 'SKILL.md'), generatedSkill);
      fs.writeFileSync(path.join(codexSkill, 'NOTES.md'), 'keep me\n');
      const extraFileDataHome = path.join(tempRoot, 'data-extra-file');
      const preservedExtraFile = await withProcessEnv(
        {
          CODEX_HOME: path.join(home, '.codex'),
          XDG_CONFIG_HOME: path.join(home, '.config'),
          XDG_DATA_HOME: extraFileDataHome,
        },
        () =>
          syncSkills({
            cwd,
            global: true,
            runtime: {
              dataHome: () => extraFileDataHome,
              homeDir: () => home,
            },
          }),
      );

      expect(preservedExtraFile.agents).toContainEqual(
        expect.objectContaining({
          agent: 'Codex',
          mode: 'skipped',
          path: codexSkill,
        }),
      );
      expect(fs.readFileSync(path.join(codexSkill, 'NOTES.md'), 'utf8')).toBe(
        'keep me\n',
      );
    } finally {
      fs.rmSync(tempRoot, { force: true, recursive: true });
    }
  });

  test('syncs local skills and maintains the generated skill gitignore entry', async () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'wp-typia-skills-'));
    const home = path.join(tempRoot, 'home');
    const cwd = path.join(tempRoot, 'project');
    const dataHome = path.join(tempRoot, 'data');
    const gitignorePath = path.join(cwd, '.gitignore');

    try {
      fs.mkdirSync(path.join(home, '.codex'), { recursive: true });
      fs.mkdirSync(path.join(home, '.claude'), { recursive: true });
      fs.mkdirSync(path.join(home, '.continue'), { recursive: true });
      fs.mkdirSync(path.join(home, '.codeium', 'windsurf'), {
        recursive: true,
      });
      fs.mkdirSync(cwd, { recursive: true });
      fs.writeFileSync(gitignorePath, 'node_modules\r\n', 'utf8');

      const env = {
        CLAUDE_CONFIG_DIR: path.join(home, '.claude'),
        CODEX_HOME: path.join(home, '.codex'),
        XDG_CONFIG_HOME: path.join(home, '.config'),
        XDG_DATA_HOME: dataHome,
      };
      const runtime = {
        dataHome: () => dataHome,
        homeDir: () => home,
      };
      const result = await withProcessEnv(env, () =>
        syncSkills({ cwd, global: false, runtime }),
      );
      const gitignore = fs.readFileSync(gitignorePath, 'utf8');

      expect(result.updated).toBe(true);
      expect(result.gitignore).toEqual({
        entries: ['.agents/skills/wp-typia/'],
        path: gitignorePath,
        updated: true,
      });
      expect(gitignore).toBe('node_modules\r\n.agents/skills/wp-typia/\r\n');
      expect(gitignore).not.toContain('.claude/skills');
      expect(gitignore).not.toContain('.continue/skills');
      expect(gitignore).not.toContain('.windsurf/skills');

      const resync = await withProcessEnv(env, () =>
        syncSkills({ cwd, global: false, runtime }),
      );
      const idempotentGitignore = fs.readFileSync(gitignorePath, 'utf8');

      expect(resync.updated).toBe(false);
      expect(resync.gitignore).toEqual({
        entries: ['.agents/skills/wp-typia/'],
        path: gitignorePath,
        updated: false,
      });
      expect(idempotentGitignore).toBe(gitignore);

      const globalSync = await withProcessEnv(env, () =>
        syncSkills({ cwd, global: true, runtime }),
      );

      expect(globalSync.gitignore).toBeUndefined();
      expect(fs.readFileSync(gitignorePath, 'utf8')).toBe(gitignore);
    } finally {
      fs.rmSync(tempRoot, { force: true, recursive: true });
    }
  });

  test('syncs MCP schemas to the new default directory and custom output directory', async () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'wp-typia-mcp-'));
    const schemaPath = path.join(tempRoot, 'tools.json');

    try {
      writeJson(schemaPath, [
        {
          description: 'Create a typed block scaffold.',
          inputSchema: {
            properties: {
              blockName: {
                description: '[-b] Block name.',
                type: 'string',
              },
              count: {
                default: 1,
                minimum: 1,
                type: 'integer',
              },
              enabled: {
                minimum: 1,
                type: 'boolean',
              },
              severity: {
                enum: [1],
                maximum: 5,
                minimum: 1,
                type: 'integer',
              },
            },
            required: ['blockName'],
            type: 'object',
          },
          name: 'CreateBlock',
        },
      ]);

      const defaultSync = await syncMcpSchemas(tempRoot, [
        { namespace: 'wp', path: schemaPath },
      ]);
      const customDir = path.join(tempRoot, '.cache', 'mcp');
      const customSync = await syncMcpSchemas(
        tempRoot,
        [{ namespace: 'wp', path: schemaPath }],
        customDir,
      );
      const registry = JSON.parse(
        fs.readFileSync(
          path.join(defaultSync.outputDir, 'registry.json'),
          'utf8',
        ),
      ) as Array<{
        namespace: string;
        tools: Array<{ name: string; options: Record<string, unknown> }>;
      }>;
      const generated = fs.readFileSync(
        path.join(defaultSync.outputDir, 'mcp-wp.gen.ts'),
        'utf8',
      );

      expect(defaultSync.outputDir).toBe(
        path.join(tempRoot, '.wp-typia', 'mcp'),
      );
      expect(defaultSync.commandCount).toBe(1);
      expect(customSync.outputDir).toBe(customDir);
      expect(
        fs.existsSync(path.join(defaultSync.outputDir, 'mcp-index.gen.ts')),
      ).toBe(true);
      expect(registry[0]?.namespace).toBe('wp');
      expect(registry[0]?.tools[0]?.name).toBe('wp:create-block');
      expect(registry[0]?.tools[0]?.options).toHaveProperty('block-name');
      expect(generated).toContain("import { z } from 'zod';");
      expect(generated).toContain(
        "'count': z.coerce.number().int().min(1).default(1),",
      );
      expect(generated).toContain("'enabled': z.boolean().optional(),");
      expect(generated).toContain("'severity': z.literal(1).optional(),");
      expect(generated).not.toContain('z.union([z.literal(1)])');
      expect(generated).not.toContain('z.boolean().min(');
      expect(generated).not.toContain('z.literal(1).min(');
      expect(generated).not.toContain('@bunli');
    } finally {
      fs.rmSync(tempRoot, { force: true, recursive: true });
    }
  });

  test('syncs MCP schemas with path-like namespaces and multiline descriptions', async () => {
    const tempRoot = fs.mkdtempSync(
      path.join(os.tmpdir(), 'wp-typia-mcp-safe-'),
    );
    const schemaPath = path.join(tempRoot, 'tools.json');

    try {
      writeJson(schemaPath, [
        {
          description: 'Create a typed block scaffold.\nGenerated by docs.',
          name: 'CreateBlock',
        },
      ]);

      const result = await syncMcpSchemas(tempRoot, [
        { namespace: 'my-plugin/v1', path: schemaPath },
      ]);
      const generatedFile = fs
        .readdirSync(result.outputDir)
        .find((file) => /^mcp-my-plugin-v1-[a-z0-9]+\.gen\.ts$/u.test(file));

      expect(generatedFile).toBeDefined();
      if (!generatedFile) {
        throw new Error(
          'Expected syncMcpSchemas to generate a safe namespace file.',
        );
      }
      expect(fs.existsSync(path.join(result.outputDir, 'mcp-my-plugin'))).toBe(
        false,
      );

      const generated = fs.readFileSync(
        path.join(result.outputDir, generatedFile),
        'utf8',
      );
      const index = fs.readFileSync(
        path.join(result.outputDir, 'mcp-index.gen.ts'),
        'utf8',
      );

      expect(generated).toContain('// Create a typed block scaffold.');
      expect(generated).toContain('// Generated by docs.');
      expect(generated).toContain('export const MyPluginV1CreateBlockSchema');
      expect(index).toContain(
        `export * from './${generatedFile.replace(/\.ts$/u, '.js')}';`,
      );
    } finally {
      fs.rmSync(tempRoot, { force: true, recursive: true });
    }
  });

  test('syncs MCP schemas with digit-starting tool identifiers', async () => {
    const tempRoot = fs.mkdtempSync(
      path.join(os.tmpdir(), 'wp-typia-mcp-digit-'),
    );
    const schemaPath = path.join(tempRoot, 'tools.json');

    try {
      writeJson(schemaPath, {
        namespace: '123-mcp',
        tools: [
          {
            description: 'Export a numbered tool.',
            name: '123-export',
          },
        ],
      });

      const result = await syncMcpSchemas(tempRoot, [
        { namespace: 'wp', path: schemaPath },
      ]);
      const generated = fs.readFileSync(
        path.join(result.outputDir, 'mcp-123-mcp.gen.ts'),
        'utf8',
      );

      expect(generated).toContain('export const Mcp123Mcp123ExportSchema');
      expect(generated).toContain('export type Mcp123Mcp123ExportFlags');
      expect(generated).not.toContain('export const 123Mcp123ExportSchema');
    } finally {
      fs.rmSync(tempRoot, { force: true, recursive: true });
    }
  });

  test('gracefully skips malformed MCP schema sources', async () => {
    const tempRoot = fs.mkdtempSync(
      path.join(os.tmpdir(), 'wp-typia-mcp-invalid-'),
    );
    const malformedJsonPath = path.join(tempRoot, 'malformed.json');
    const invalidShapePath = path.join(tempRoot, 'invalid-shape.json');

    try {
      fs.writeFileSync(malformedJsonPath, '{ nope', 'utf8');
      writeJson(invalidShapePath, [{ name: 1 }]);

      // Malformed sources are skipped (not thrown) so valid groups survive.
      const result1 = await loadMcpToolGroups(tempRoot, [
        { namespace: 'bad', path: malformedJsonPath },
      ]);
      expect(result1).toEqual([]);

      const result2 = await loadMcpToolGroups(tempRoot, [
        { namespace: 'bad', path: invalidShapePath },
      ]);
      expect(result2).toEqual([]);
    } finally {
      fs.rmSync(tempRoot, { force: true, recursive: true });
    }
  });
});
