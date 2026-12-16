import { describe, expect, test } from 'bun:test';

import {
  generatedArtifactMatches,
  normalizeGeneratedTypeScript,
} from '../src/runtime/migration/migration-generated-format.js';

const generated = `export const registry = {
  riskSummary: {
    rename: {
      count: 1,
      items: ['message <- content (auto, high-confidence compatible field)'],
    },
  },
  label: 'a  b,] [  two spaces]',
};
`;

// What `ttsc format` writes: the long array is rewrapped and trailing commas go.
const formatted = `export const registry = {
  riskSummary: {
    rename: {
      count: 1,
      items: [
        'message <- content (auto, high-confidence compatible field)',
      ]
    }
  },
  label: 'a  b,] [  two spaces]',
};
`;

describe('generated migration artifact comparison', () => {
  test('treats rewrapped arrays and dropped trailing commas as the same file', () => {
    expect(generated).not.toBe(formatted);
    expect(normalizeGeneratedTypeScript(generated)).toBe(
      normalizeGeneratedTypeScript(formatted),
    );
    expect(generatedArtifactMatches('registry.ts', formatted, generated)).toBe(
      true,
    );
  });

  test('ignores CRLF line endings and a leading byte order mark', () => {
    expect(
      generatedArtifactMatches(
        'registry.ts',
        '\uFEFF' + generated.replace(/\n/gu, '\r\n'),
        generated,
      ),
    ).toBe(true);
  });

  test('still detects edits to code, strings and comments', () => {
    expect(
      generatedArtifactMatches(
        'registry.ts',
        generated.replace('count: 1', 'count: 2'),
        generated,
      ),
    ).toBe(false);
    expect(
      generatedArtifactMatches(
        'registry.ts',
        generated.replace("'a  b,]", "'a b,]"),
        generated,
      ),
    ).toBe(false);
    expect(
      generatedArtifactMatches(
        'registry.ts',
        generated.replace('[  two', '[ two'),
        generated,
      ),
    ).toBe(false);
    expect(
      generatedArtifactMatches(
        'registry.ts',
        generated + '\n// drift\n',
        generated,
      ),
    ).toBe(false);
  });

  test('keeps a space between two identifiers significant', () => {
    expect(normalizeGeneratedTypeScript('const a = b;')).not.toBe(
      normalizeGeneratedTypeScript('consta = b;'),
    );
  });

  test('compares non-TypeScript artifacts byte for byte', () => {
    expect(
      generatedArtifactMatches(
        'typia-migration-registry.php',
        "<?php\nreturn [\n  'a',\n];\n",
        "<?php return ['a'];\n",
      ),
    ).toBe(false);
  });
});
