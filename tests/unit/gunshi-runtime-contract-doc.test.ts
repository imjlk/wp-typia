import { describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';

import { CLI_DIAGNOSTIC_CODES } from '../../packages/wp-typia-project-tools/src/runtime/cli-diagnostics';
import {
  WP_TYPIA_COMMAND_REGISTRY,
  WP_TYPIA_PORTABLE_CLI_TOP_LEVEL_COMMAND_NAMES,
} from '../../packages/wp-typia/src/command-registry';

const contractDoc = fs.readFileSync(
  path.join(
    import.meta.dir,
    '..',
    '..',
    'apps',
    'docs',
    'src',
    'content',
    'docs',
    'maintainers',
    'gunshi-runtime-contract.md',
  ),
  'utf8',
);

/**
 * Registry entries that are documented as `--help` / `--version` flags rather
 * than as canonical subcommands.
 */
const FLAG_ONLY_REGISTRY_NAMES = ['help', 'version'];

/**
 * Returns the first contiguous list of backticked single-token bullets that
 * follows `marker`, skipping any intro prose in between.
 */
function listBulletsAfter(marker: string): string[] {
  const start = contractDoc.indexOf(marker);
  if (start === -1) {
    throw new Error(`Missing ${JSON.stringify(marker)} in the contract doc.`);
  }
  const lines = contractDoc.slice(start + marker.length).split('\n');
  const bullets: string[] = [];

  for (const line of lines.slice(1)) {
    if (line.startsWith('#')) {
      break;
    }
    const match = line.match(/^- `([^`\s]+)`$/u);
    if (match) {
      bullets.push(match[1]);
    } else if (bullets.length > 0) {
      break;
    }
  }

  return bullets;
}

function sorted(values: readonly string[]): string[] {
  return [...values].sort();
}

describe('gunshi runtime contract doc', () => {
  test('stable error.code vocabulary matches CLI_DIAGNOSTIC_CODES', () => {
    expect(
      sorted(listBulletsAfter('Current stable `error.code` vocabulary:')),
    ).toEqual(sorted(Object.values(CLI_DIAGNOSTIC_CODES)));
  });

  test('canonical command surface matches the command registry', () => {
    const registryNames = WP_TYPIA_COMMAND_REGISTRY.map(
      (command) => command.name as string,
    );

    for (const flagOnlyName of FLAG_ONLY_REGISTRY_NAMES) {
      expect(registryNames).toContain(flagOnlyName);
    }
    expect(
      sorted(listBulletsAfter('## Canonical CLI command surface')),
    ).toEqual(
      sorted(
        registryNames.filter(
          (name) => !FLAG_ONLY_REGISTRY_NAMES.includes(name),
        ),
      ),
    );
  });

  test('portable Node support list matches portable registry commands', () => {
    const match = contractDoc.match(
      /Portable Node support is guaranteed for ([^.]+)\./u,
    );
    expect(match).not.toBeNull();
    const documented = [...(match?.[1] ?? '').matchAll(/`([^`]+)`/gu)].map(
      (entry) => entry[1].replace(/^--/u, ''),
    );

    expect(sorted(documented)).toEqual(
      sorted(WP_TYPIA_PORTABLE_CLI_TOP_LEVEL_COMMAND_NAMES),
    );
  });
});
