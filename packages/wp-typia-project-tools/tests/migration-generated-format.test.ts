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

  test('accepts formatted conversion checks but rejects invalid JSON or changed values', () => {
    const file = 'conversion-checks.json';
    const expected = '{"format":1,"requiredMembers":["wide size"]}';
    expect(generatedArtifactMatches(
      file,
      '{\n\t"format": 1,\n\t"requiredMembers": ["wide size"]\n}\n',
      expected,
    )).toBe(true);
    expect(generatedArtifactMatches(file, expected.replace('wide size', 'widesize'), expected)).toBe(false);
    expect(generatedArtifactMatches(file, expected.slice(1), expected)).toBe(false);
  });

  test('rejects repeated conversion check keys even when JSON.parse hides an old edge', () => {
    const file = 'conversion-checks.json';
    const expected = '{"format":1,"rules":{"card/v1-to-v3.ts":{}}}';
    const current = '"card/v1-to-v3.ts":{}';
    for (const source of [
      '{"format":1,"rules":{"card/v1-to-v2.ts":{}},"rules":{' + current + '}}',
      String.raw`{"format":1,"r\u0075les":{},"rules":{${current}}}`,
      '{"format":1,"rules":{"card/v1-to-v3.ts":{"size":{}},' + current + '}}',
    ]) {
      expect(JSON.parse(source)).toEqual(JSON.parse(expected));
      expect(generatedArtifactMatches(file, source, expected)).toBe(false);
    }
    expect(generatedArtifactMatches(file, '{"rules":{' + current + '},"format":1}', expected)).toBe(true);
  });

  test('compares the PHP registry byte for byte', () => {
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
