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

describe('generated migration artifact comparison keeps meaning-changing layout', () => {
  test('keeps a line break after return, where it ends the statement', () => {
    expect(
      generatedArtifactMatches(
        'deprecated.ts',
        'function f() {\n  return\n    selectLegacyVersion(a) === 0;\n}\n',
        'function f() {\n  return selectLegacyVersion(a) === 0;\n}\n',
      ),
    ).toBe(false);
    expect(
      generatedArtifactMatches(
        'deprecated.ts',
        'function f() {\n  return (selectLegacyVersion(a) === 0);\n}\n',
        'function f() {\n  return (selectLegacyVersion(a) === 0);\n}\n',
      ),
    ).toBe(true);
  });

  test('keeps array holes distinct from trailing commas', () => {
    expect(
      generatedArtifactMatches('index.ts', 'const a = [,];\n', 'const a = [];\n'),
    ).toBe(false);
    expect(
      generatedArtifactMatches('index.ts', 'const a = [1,];\n', 'const a = [1];\n'),
    ).toBe(true);
  });
});

test('saved value regressions preserve spaces inside regular expressions', () => {
  const original = 'const numeric = /^[0-9]+$/u;\n';
  expect(
    generatedArtifactMatches('conversions.ts', 'const numeric=/^[0-9]+$/u;\n', original),
  ).toBe(true);
  expect(
    generatedArtifactMatches('conversions.ts', 'const numeric = /^ [0-9]+$/u;\n', original),
  ).toBe(false);
});
