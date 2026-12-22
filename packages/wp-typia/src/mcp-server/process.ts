import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { stripVTControlCharacters } from 'node:util';

import {
  createCliCommandError,
  serializeCliDiagnosticError,
} from '@wp-typia/project-tools/cli-diagnostics';
import { inferPackageManagerId } from '@wp-typia/project-tools/package-managers';
import {
  isPluginZipPath,
  pluginZipNames,
} from '../commands/playground-archive';
import { invalidInput } from './workspace';

type Diagnostic = {
  file: string;
  line: number;
  column: number;
  message: string;
  severity: string;
  code?: string;
  rule?: string;
};

export function compilerDiagnostics(output: string, cwd: string): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  let lintFile: string | undefined;
  for (const raw of stripVTControlCharacters(output).split(/\r?\n/)) {
    if (diagnostics.length >= 50) break;
    const line = raw.trim().replace(cwd + path.sep, '').slice(0, 2000);
    const match = /^(.+?)(?:\(|:)(\d+)[,:](\d+)\)?\s*[:-]\s*(error|warning)\s+(TS\d+):\s*(?:\[([^\]]+)\]\s*)?(.+)$/.exec(
      line,
    );
    if (match) {
      const [, file, row, column, severity, code, rule, message] = match;
      diagnostics.push({
        file,
        line: Number(row),
        column: Number(column),
        severity,
        code,
        rule,
        message,
      });
      continue;
    }
    if (line === '[output clipped]') lintFile = undefined;
    if (/^.+\.[cm]?[jt]sx?$/.test(line)) lintFile = line;
    const lint = /^(\d+):(\d+)\s+(error|warning)\s+(.+?)\s{2,}(\S+)$/.exec(
      line,
    );
    if (lint && lintFile) {
      const [, row, column, severity, message, rule] = lint;
      diagnostics.push({
        file: lintFile,
        line: Number(row),
        column: Number(column),
        severity,
        message,
        rule,
      });
    }
  }
  return diagnostics;
}

type ToolData = Record<string, unknown>;
export class RunFailure extends Error {
  constructor(readonly failure: ToolData) {
    super('Project command failed.');
  }
}

// Limit retained logs while continuing to drain the pipes. A truncated JSON
// envelope is never reported as a complete structured result.
function capture() {
  const max = 1024 * 1024;
  const end = 16_384;
  let head = '';
  let tail = '';
  return {
    append(chunk: string) {
      const space = max - head.length;
      head += chunk.slice(0, space);
      if (chunk.length > space)
        tail = (tail + chunk.slice(space)).slice(-end - 1);
    },
    value() {
      // Retain one extra character to detect a cut just after a newline.
      // Only complete rows on either side can identify a file or diagnostic.
      if (tail.length <= end)
        return stripVTControlCharacters(head + tail).trim();
      const start = tail.indexOf('\n');
      return stripVTControlCharacters(
        head.slice(0, head.lastIndexOf('\n') + 1) + '[output clipped]\n' +
          (start < 0 ? '' : tail.slice(start + 1)),
      ).trim();
    },
  };
}

function decode(text: string): ToolData | undefined {
  try {
    const result: unknown = JSON.parse(text);
    if (result && typeof result === 'object' && !Array.isArray(result)) {
      return result as ToolData;
    }
  } catch {
    // Some CLI actions, such as verification, also emit plain progress.
  }
}

type Command = {
  name: string;
  executable: string;
  args: string[];
  script?: boolean;
};

async function execute(cwd: string, signal: AbortSignal, command: Command) {
  signal.throwIfAborted();
  const stdout = capture();
  const stderr = capture();
  const windows = process.platform === 'win32';
  const child = spawn(command.executable, command.args, {
    cwd,
    detached: !windows,
    // Windows package-manager shims need cmd.exe. Both the executable and
    // arguments in this mode are fixed, with no model-supplied values.
    shell: windows && Boolean(command.script),
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, CI: 'true', NO_COLOR: '1', FORCE_COLOR: undefined },
    windowsHide: true,
  });
  child.stdout.setEncoding('utf8').on('data', stdout.append);
  child.stderr.setEncoding('utf8').on('data', stderr.append);
  let escalation: ReturnType<typeof setTimeout> | undefined;
  const terminate = (sig: 'SIGTERM' | 'SIGKILL') => {
    if (!child.pid) return;
    try {
      if (windows) child.kill(sig);
      else process.kill(-child.pid, sig);
    } catch { /* already exited */ }
  };
  const cancel = () => {
    terminate('SIGTERM');
    // Stay in the queue until close, even if a build ignores SIGTERM.
    escalation = setTimeout(() => terminate('SIGKILL'), 1500);
  };
  signal.addEventListener('abort', cancel, { once: true });
  try {
    const status = await new Promise<number | null>((resolve, reject) => {
      child.once('error', reject);
      child.once('close', resolve);
    });
    signal.throwIfAborted();
    const out = stdout.value();
    const err = stderr.value();
    if (status === 0) {
      const result = !command.script && decode(out);
      if (result) {
        const data = result.ok === true
          ? result.data
          : (result.result ?? result.sync);
        return data && typeof data === 'object' && !Array.isArray(data)
          ? data as ToolData
          : result;
      }
      return { command: command.name, output: out.slice(-8192) };
    }
    const envelope = !command.script && decode(err);
    const cliError = envelope && envelope.error;
    const detail = cliError && typeof cliError === 'object'
      ? cliError
      : undefined;
    const lines = detail && 'detailLines' in detail && Array.isArray(detail.detailLines)
      ? detail.detailLines.join('\n')
      : '';
    const diagnostics = compilerDiagnostics(
      [lines || err, out].join('\n'),
      cwd,
    );
    const error = detail ?? serializeCliDiagnosticError(createCliCommandError({
      command: command.name,
      detailLines: [err.slice(-8192), out.slice(-8192)],
      summary: command.name + ' failed.',
    }));
    throw new RunFailure({
      ...error,
      ...(diagnostics.length ? {
        userMessage: 'The block did not pass its code checks.',
        nextAction: 'Fix the first reported file and line, then run check_code again.',
      } : {}),
      exitCode: status,
      diagnostics,
    });
  } finally {
    clearTimeout(escalation);
    signal.removeEventListener('abort', cancel);
  }
}

export function runCli(cwd: string, signal: AbortSignal, args: string[]) {
  // Child output must never mix with JSON-RPC, including inherited output
  // from sync, verification and package-manager scripts.
  const compiled = /[\\/]\$bunfs[\\/]/.test(import.meta.url);
  const entry = compiled ? [] : [path.resolve(process.argv[1])];
  return execute(cwd, signal, {
    name: args[0],
    executable: process.execPath,
    args: [...entry, ...args, '--format', 'json'],
  });
}

// The entry at a path the plugin-zip script may write: its lstat when it is a
// regular file in the project folder or in a real @scope folder, null when
// something else is there, such as a symbolic link, and undefined when empty.
function archiveInfo(cwd: string, filename: string) {
  const scope = path.dirname(filename);
  if (scope !== '.') {
    const folder = fs.lstatSync(path.join(cwd, scope), {
      throwIfNoEntry: false,
    });
    if (!folder) return;
    if (!folder.isDirectory()) return null;
  }
  const info = fs.lstatSync(path.join(cwd, filename), {
    bigint: true,
    throwIfNoEntry: false,
  });
  if (!info) return;
  return info.isFile() ? info : null;
}

// A package script can exit successfully without touching an older archive.
// Compare file identity and timestamps so identical rebuilds are still valid.
function stamp(info: fs.BigIntStats) {
  return [info.ino, info.size, info.mtimeNs, info.ctimeNs].join('/');
}

function irregularArchive(filename: string): never {
  return invalidInput(
    filename + ' is not a regular file in the project folder. Choose a regular ZIP file without symbolic links.',
  );
}

export async function runScript(
  cwd: string,
  signal: AbortSignal,
  name: 'build' | 'plugin-zip' | 'check:code',
) {
  const pkg = JSON.parse(
    fs.readFileSync(path.join(cwd, 'package.json'), 'utf8'),
  );
  if (typeof pkg.scripts?.[name] !== 'string') {
    invalidInput('This project needs a ' + name + ' script in package.json.');
  }
  const names = name === 'plugin-zip'
    ? pluginZipNames(String(pkg.name ?? ''))
    : [];
  const archives = names.filter(isPluginZipPath);
  if (names.length && !archives.length) {
    invalidInput(
      'Give the package a valid npm name of up to 214 characters before running plugin-zip.',
    );
  }
  // Skip an archive path that holds something other than a regular file, so a
  // link at one path of a scoped package cannot block the other. Stop before
  // the script runs only when every path is like that.
  const before = archives.map((file) => archiveInfo(cwd, file));
  if (archives.length && before.every((info) => info === null)) {
    irregularArchive(archives[0]);
  }
  const result = await execute(cwd, signal, {
    name,
    executable: inferPackageManagerId(cwd),
    args: ['run', name],
    script: true,
  });
  if (!archives.length) return result;
  // Report the newest regular file the script wrote, which the preview also
  // reads by default, or else the reason no archive is usable.
  const after = archives.map((file) => archiveInfo(cwd, file));
  let fresh: { file: string; mtimeNs: bigint } | undefined;
  for (const [index, file] of archives.entries()) {
    const info = after[index];
    const old = before[index];
    if (!info || (old && stamp(old) === stamp(info))) continue;
    if (!fresh || info.mtimeNs > fresh.mtimeNs) {
      fresh = { file, mtimeNs: info.mtimeNs };
    }
  }
  if (fresh) return { ...result, pluginZip: fresh.file };
  const irregular = archives.find((_, index) => after[index] === null);
  if (irregular) irregularArchive(irregular);
  const stale = archives.find((_, index) => after[index]);
  if (!stale)
    invalidInput('The plugin-zip script did not produce ' + archives[0] + '.');
  return invalidInput(
    'The plugin-zip script did not refresh ' + stale + '. Check the script before sharing this file.',
  );
}
