import fs from 'node:fs/promises';
import path from 'node:path';

import { assertDistImportsDeclared } from '../../../scripts/lib/dist-bare-imports.mjs';
import { buildCreateBlockTemplate } from './build-create-block-template';
import {
  ensureRuntimeBuildDependencies,
  packageRoot,
} from './runtime-build-dependencies';

const runtimeEntrypoint = path.resolve(packageRoot, 'src', 'gunshi-cli.ts');
const outdir = path.resolve(packageRoot, 'dist');

await ensureRuntimeBuildDependencies();
await fs.rm(outdir, { force: true, recursive: true });
await fs.mkdir(outdir, { recursive: true });

const result = await Bun.build({
  entrypoints: [runtimeEntrypoint],
  format: 'esm',
  naming: {
    entry: 'cli.js',
  },
  outdir,
  packages: 'external',
  sourcemap: 'external',
  target: 'node',
  // Let Node resolve workspace dependencies through their package exports.
  tsconfig: path.resolve(packageRoot, '../../tsconfig.base.json'),
});

if (!result.success) {
  for (const log of result.logs) {
    console.error(log);
  }
  process.exit(1);
}

await fs.access(path.join(outdir, 'cli.js'));
await buildCreateBlockTemplate(outdir);

// `packages: 'external'` leaves every npm import as a bare specifier, so each
// one must be a declared dependency or strict installers (pnpm, Bun isolated,
// Yarn PnP) cannot resolve it from the published CLI.
try {
  assertDistImportsDeclared(packageRoot);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
