import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import {
  CLI_DIAGNOSTIC_CODES,
  createCliCommandError,
} from '@wp-typia/project-tools/cli-diagnostics';

export function invalidInput(message: string): never {
  throw createCliCommandError({
    code: CLI_DIAGNOSTIC_CODES.INVALID_ARGUMENT,
    command: 'mcp',
    detailLines: [message],
  });
}

export function trustedRoot(folder: string) {
  if (!fs.statSync(folder, { throwIfNoEntry: false })?.isDirectory()) {
    invalidInput('Choose an existing trusted folder with --root.');
  }
  return fs.realpathSync(folder);
}

// Walk only existing, ordinary directories. A linked project or linked src
// must not turn a model-supplied relative path into a write in another tree.
export function projectFolder(root: string, project = '.') {
  let folder = root;
  if (project !== '.') {
    for (const part of project.split('/')) {
      if (!/^[a-z0-9_@-][a-z0-9_@. -]*$/i.test(part) || /[. ]$/.test(part)) {
        invalidInput('Provide a project path relative to the server root.');
      }
      folder = path.join(folder, part);
      if (!fs.lstatSync(folder, { throwIfNoEntry: false })?.isDirectory()) {
        invalidInput(
          'Choose an existing project folder without symbolic links.',
        );
      }
    }
  }
  const manifest = path.join(folder, 'package.json');
  if (!fs.lstatSync(manifest, { throwIfNoEntry: false })?.isFile()) {
    invalidInput('Open a trusted project that has its own package.json.');
  }
  return folder;
}

const sourcePath = /^src\/(?:(?:blocks\/)?[a-z0-9][a-z0-9-]*\/)?types\.ts$/;
const digest = (value: Buffer) => createHash('sha256').update(value).digest(
  'hex',
);

function sourceFile(cwd: string, file: string) {
  if (!sourcePath.test(file) || file.startsWith('src/migrations/')) {
    invalidInput(
      'Choose src/types.ts or a block types.ts inside src. Leave migration history unchanged.',
    );
  }
  let target = cwd;
  for (const part of file.split('/')) {
    target = path.join(target, part);
    const info = fs.lstatSync(target, { throwIfNoEntry: false });
    if (part === 'types.ts' && info?.isFile() && info.size <= 256 * 1024) {
      const bytes = fs.readFileSync(target);
      return { target, mode: info.mode & 0o777, bytes, sha256: digest(bytes) };
    }
    if (!info?.isDirectory()) {
      invalidInput(
        'Choose an existing, unlinked block types.ts up to 256 KiB.',
      );
    }
  }
  return invalidInput('Expected a regular types.ts file.');
}

export function readTypes(cwd: string, file: string) {
  const { bytes, sha256 } = sourceFile(cwd, file);
  return { file, sha256, source: bytes.toString('utf8') };
}

export function updateTypes(
  cwd: string,
  file: string,
  expectedSha256: string,
  source: string,
) {
  const original = sourceFile(cwd, file);
  const bytes = Buffer.from(source);
  if (bytes.length > 256 * 1024 || !source.trim() || source.includes('\0')) {
    invalidInput('Supply non-empty TypeScript source up to 256 KiB.');
  }
  const check = (hash: string) => {
    if (hash !== expectedSha256) {
      invalidInput(
        'The file changed. Call read_types again and incorporate the latest edits.',
      );
    }
  };
  check(original.sha256);
  const sha256 = digest(bytes);
  const changed = original.sha256 !== sha256;
  if (changed) {
    const temporary = original.target + '.' + randomUUID() + '.tmp';
    const descriptor = fs.openSync(temporary, 'wx', original.mode);
    try {
      try {
        fs.writeFileSync(descriptor, bytes);
      } finally {
        fs.closeSync(descriptor);
      }
      check(sourceFile(cwd, file).sha256);
      fs.renameSync(temporary, original.target);
    } finally {
      fs.rmSync(temporary, { force: true });
    }
  }
  return {
    file,
    changed,
    sha256,
    nextAction: 'Update edit.tsx and save.tsx for renamed fields. Run sync, check_code and build.',
  };
}
