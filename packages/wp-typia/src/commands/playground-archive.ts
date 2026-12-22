import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

import type { Entry } from '@zip.js/zip.js';
import {
  CLI_DIAGNOSTIC_CODES,
  createCliDiagnosticCodeError,
} from '@wp-typia/project-tools/cli-diagnostics';

const MAX_PLUGIN_BYTES = 16 * 1024 * 1024;
const MAX_METADATA_BYTES = 1024 * 1024;
// npm limits a package name to 214 characters, so its ZIP path has at most 218.
export const MAX_PLUGIN_ZIP_PATH = 218;
export const blockName = /^[a-z0-9][a-z0-9-]*\/[a-z0-9][a-z0-9-]*$/;

export function invalidPreview(message: string): never {
  throw createCliDiagnosticCodeError(
    CLI_DIAGNOSTIC_CODES.INVALID_ARGUMENT,
    message,
  );
}

/**
 * Whether a path names a ZIP in the project folder, or in the @scope folder of
 * a scoped package. `package_zip`, the preview and the MCP schema share this
 * test, so the preview accepts every path that `package_zip` reports.
 */
export function isPluginZipPath(file: string) {
  return file.length <= MAX_PLUGIN_ZIP_PATH &&
    /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*\.zip$/i.test(file);
}

/**
 * List the plugin ZIP paths for a package name, the default one first.
 *
 * `wp-scripts plugin-zip` writes `${name}.zip`, so `@studio/banner` writes
 * `@studio/banner.zip` inside an `@studio` folder. Earlier wp-typia releases
 * expected `banner.zip` in the project folder, so a scoped name accepts it too.
 */
export function pluginZipNames(name: string) {
  const slug = name.split('/').pop() + '.zip';
  return /^@[^/]+\/[^/]+$/.test(name) ? [name + '.zip', slug] : [slug];
}

// Accept the ZIP and its @scope folder only as real entries of the project
// folder, so a symbolic link cannot point the preview at another file.
async function localZipInfo(cwd: string, file: string) {
  const scope = path.dirname(file);
  if (scope !== '.') {
    const folder = await fs.lstat(path.join(cwd, scope)).catch(() => undefined);
    if (!folder?.isDirectory()) return;
  }
  const info = await fs.lstat(path.join(cwd, file), { bigint: true })
    .catch(() => undefined);
  return info?.isFile() ? info : undefined;
}

async function projectZip(cwd: string): Promise<string> {
  try {
    const { name } = JSON.parse(
      await fs.readFile(path.join(cwd, 'package.json'), 'utf8'),
    );
    if (typeof name === 'string' && /^(?:@[^/]+\/)?[^/]+$/.test(name)) {
      // Read the newest ZIP, as package_zip reports the one the script wrote.
      // A tie keeps the order of pluginZipNames().
      const names = pluginZipNames(name);
      let newest: { file: string; mtimeNs: bigint } | undefined;
      for (const file of names) {
        const info = isPluginZipPath(file)
          ? await localZipInfo(cwd, file)
          : undefined;
        if (info && (!newest || info.mtimeNs > newest.mtimeNs)) {
          newest = { file, mtimeNs: info.mtimeNs };
        }
      }
      return newest?.file ?? names[0];
    }
  } catch {
    // A local ZIP is also usable without a package manifest.
  }
  return invalidPreview(
    'Run this in the plugin folder or pass --plugin-zip my-block.zip.',
  );
}

// Read only built metadata, in memory. Bound the actual bytes as well as the
// declared entry sizes. Nothing in the plugin is extracted or executed here.
async function topLevelBlock(entry: Entry) {
  if (!entry.getData || entry.uncompressedSize > MAX_METADATA_BYTES) {
    return invalidPreview('The packaged block.json exceeds 1 MiB.');
  }
  const chunks: Uint8Array[] = [];
  let size = 0;
  await entry.getData(
    new WritableStream<Uint8Array>({
      write(chunk) {
        size += chunk.byteLength;
        if (size > MAX_METADATA_BYTES)
          invalidPreview('The packaged block.json exceeds 1 MiB.');
        chunks.push(chunk);
      },
    }),
    { checkSignature: true },
  );
  const { name, parent, ancestor } = JSON.parse(
    Buffer.concat(chunks).toString('utf8'),
  );
  if (typeof name !== 'string' || !blockName.test(name)) {
    return invalidPreview(
      'Rebuild the plugin with a valid block name in block.json.',
    );
  }
  if (!parent?.length && !ancestor?.length) return name;
}

async function inspectPlugin(bytes: Uint8Array) {
  const { Uint8ArrayReader, ZipReader } = await import('@zip.js/zip.js');
  const reader = new ZipReader(new Uint8ArrayReader(new Uint8Array(bytes)), {
    useWebWorkers: false,
  });
  try {
    const blocks = new Set<string>();
    let php = false;
    let total = 0;
    let count = 0;
    for await (const entry of reader.getEntriesGenerator()) {
      total += entry.uncompressedSize;
      if (++count > 10_000 || total > 128 * 1024 * 1024) {
        invalidPreview(
          'The plugin has too many files or exceeds 128 MiB unpacked.',
        );
      }
      const file = entry.filename;
      if (
        entry.encrypted ||
        /[\\:\x00-\x1f]|^\/|(?:^|\/)\.{1,2}(?:\/|$)/u.test(file)
      ) {
        invalidPreview(
          'Rebuild the plugin ZIP without encrypted files or unsafe paths.',
        );
      }
      if (entry.directory) continue;
      if (/^(?:[^/]+\/)?[^/]+\.php$/i.test(file)) php = true;
      if (/^(?:[^/]+\/)?build\/(?:[^/]+\/)*block\.json$/.test(file) &&
          !file.includes('/migrations/')) {
        const name = await topLevelBlock(entry);
        if (name) blocks.add(name);
      }
    }
    if (!php)
      invalidPreview('The plugin ZIP needs a PHP entry file. Run the plugin-zip script first.');
    return [...blocks].sort();
  } catch (error) {
    if (
      error instanceof Error &&
      'code' in error &&
      error.code === CLI_DIAGNOSTIC_CODES.INVALID_ARGUMENT
    ) {
      throw error;
    }
    return invalidPreview(
      'Cannot read the plugin ZIP or its block metadata. Run the plugin-zip script again.',
    );
  } finally {
    await reader.close();
  }
}

export async function readPluginZip(cwd: string, filename?: string) {
  const file = filename ?? await projectZip(cwd);
  if (!isPluginZipPath(file) || file.endsWith('.blueprint.zip')) {
    invalidPreview(
      'Choose a plugin ZIP filename in the project folder, such as my-block.zip.',
    );
  }
  const zip = path.join(cwd, file);
  const info = await localZipInfo(cwd, file);
  if (!info || Number(info.size) > MAX_PLUGIN_BYTES) {
    invalidPreview(
      'Run the plugin-zip script first. Expected a local ZIP up to 16 MiB named ' + file + '. For another filename use --plugin-zip <filename>.',
    );
  }
  const bytes = await fs.readFile(zip);
  return { file, bytes, blocks: await inspectPlugin(bytes) };
}

export async function writePreviewBundle(
  cwd: string,
  archive: { file: string; bytes: Uint8Array },
  blueprint: object,
) {
  const { Uint8ArrayReader, Uint8ArrayWriter, ZipWriter } = await import(
    '@zip.js/zip.js'
  );
  const writer = new ZipWriter(new Uint8ArrayWriter(), {
    level: 0,
    lastModDate: new Date(2000, 0, 1),
    extendedTimestamp: false,
  });
  const options = { useWebWorkers: false };
  const json = new TextEncoder().encode(JSON.stringify(blueprint));
  await writer.add('blueprint.json', new Uint8ArrayReader(json), options);
  await writer.add('plugin.zip', new Uint8ArrayReader(archive.bytes), options);
  const bytes = await writer.close();
  const id = createHash('sha256').update(bytes).digest('hex').slice(0, 12);
  // Write the bundle beside package.json, even for @scope/name.zip, so the
  // printed command also works in the folder where a reviewer saves it.
  const file = path.basename(archive.file).slice(0, -4) +
    '.' +
    id +
    '.blueprint.zip';
  const output = path.join(cwd, file);
  // A failed write must leave the final name available for a retry. Link
  // the completed file on the same volume so an existing file always wins.
  const staging = await fs.mkdtemp(path.join(cwd, '.wp-typia-preview-'));
  const candidate = path.join(staging, 'bundle');
  try {
    await fs.writeFile(candidate, bytes, { flag: 'wx', mode: 0o600 });
    try {
      await fs.link(candidate, output);
    } catch (error) {
      if (
        !(error instanceof Error &&
        'code' in error &&
        error.code === 'EEXIST')
      )
        throw error;
      const info = await fs.lstat(output);
      if (
        !info.isFile() ||
        info.size !== bytes.length ||
        !(await fs.readFile(output)).equals(bytes)
      ) {
        invalidPreview(
          'A different file already exists at ' + file + '. Move it before trying again.',
        );
      }
    }
  } finally {
    await fs.rm(staging, { force: true, recursive: true });
  }
  return file;
}
