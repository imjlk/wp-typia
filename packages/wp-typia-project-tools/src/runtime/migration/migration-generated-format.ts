import { isDeepStrictEqual } from 'node:util';
import ts from '@typescript/typescript6';

/**
 * Compares generated TypeScript migration artifacts without regard to
 * formatting, so a project formatter such as `ttsc format` can rewrap a
 * generated file without making `migrate doctor` report it as out of sync.
 */

// A slash can start either division or a regex. Use the TypeScript parser
// to identify literals, including character classes and escaped slashes.
function literalEnds(source: string): Map<number, number> {
  const ends = new Map<number, number>();
  if (!source.includes('/')) return ends;
  const file = ts.createSourceFile(
    'generated.ts',
    source,
    ts.ScriptTarget.Latest,
  );
  function visit(node: ts.Node) {
    if (ts.isRegularExpressionLiteral(node)) {
      ends.set(node.getStart(file), node.end);
    } else {
      ts.forEachChild(node, visit);
    }
  }
  visit(file);
  return ends;
}

const WHITESPACE = /\s/u;
const IDENTIFIER_CHAR = /[\p{L}\p{N}_$\\]/u;
const CLOSING_PUNCTUATION = new Set(['}', ']', ')']);
// Tokens after which a line break ends the statement (automatic semicolon
// insertion), so a line break there is kept instead of ignored.
const LINE_BREAK_SENSITIVE_TOKENS = new Set([
  'return',
  'throw',
  'break',
  'continue',
  'yield',
  '++',
  '--',
]);

/**
 * Reduces TypeScript source to a token stream.
 *
 * Whitespace between tokens is dropped, except between two identifier
 * characters, where it is kept as one separator so `a b` and `ab` stay
 * different. Line breaks are also kept after `return`, `throw`, `break`,
 * `continue`, `yield`, `++` and `--`, where they end the statement. Trailing
 * commas before `}`, `]` or `)` are dropped, except array holes such as
 * `[,]`. A leading byte order mark and the difference between LF and CRLF. String,
 * template and comment contents are kept verbatim, so a real edit still
 * changes the result.
 */
export function normalizeGeneratedTypeScript(source: string): string {
  const input = source.replace(/^\uFEFF/u, '').replace(/\r\n?/gu, '\n');
  const tokens: string[] = [];
  const literals = literalEnds(input);
  let separated = false;
  let lineBreak = false;
  let index = 0;

  const push = (text: string) => {
    const previous = tokens[tokens.length - 1];
    if (
      lineBreak &&
      previous !== undefined &&
      LINE_BREAK_SENSITIVE_TOKENS.has(previous)
    ) {
      tokens.push('\n');
    }
    lineBreak = false;
    if (
      separated &&
      previous !== undefined &&
      IDENTIFIER_CHAR.test(previous[previous.length - 1] ?? '') &&
      IDENTIFIER_CHAR.test(text[0] ?? '')
    ) {
      tokens.push(' ');
    }
    tokens.push(text);
    separated = false;
  };

  const readQuoted = (start: number, quote: string): number => {
    let cursor = start + 1;
    while (cursor < input.length) {
      const char = input[cursor];
      if (char === '\\') {
        cursor += 2;
        continue;
      }
      cursor += 1;
      if (char === quote || (char === '\n' && quote !== '`')) {
        break;
      }
    }
    return Math.min(cursor, input.length);
  };

  while (index < input.length) {
    const char = input[index] as string;
    const next = input[index + 1];

    const literalEnd = literals.get(index);
    if (literalEnd !== undefined) {
      push(input.slice(index, literalEnd));
      index = literalEnd;
      continue;
    }

    if (WHITESPACE.test(char)) {
      separated = true;
      lineBreak ||= char === '\n';
      index += 1;
      continue;
    }

    if (char === '/' && next === '/') {
      const end = input.indexOf('\n', index);
      const stop = end === -1 ? input.length : end;
      push(input.slice(index, stop).trimEnd());
      lineBreak = end !== -1;
      separated = true;
      index = stop;
      continue;
    }

    if (char === '/' && next === '*') {
      const end = input.indexOf('*/', index + 2);
      const stop = end === -1 ? input.length : end + 2;
      const comment = input.slice(index, stop);
      push(comment);
      lineBreak = comment.includes('\n');
      separated = true;
      index = stop;
      continue;
    }

    if (char === "'" || char === '"' || char === '`') {
      const stop = readQuoted(index, char);
      push(input.slice(index, stop));
      index = stop;
      continue;
    }

    if (char === ',') {
      let lookahead = index + 1;
      while (
        lookahead < input.length &&
        WHITESPACE.test(input[lookahead] as string)
      ) {
        lookahead += 1;
      }
      const previous = tokens[tokens.length - 1];
      const isArrayHole =
        input[lookahead] === ']' && (previous === '[' || previous === ',');
      if (CLOSING_PUNCTUATION.has(input[lookahead] ?? '') && !isArrayHole) {
        index += 1;
        continue;
      }
    }

    if ((char === '+' || char === '-') && next === char) {
      push(char + char);
      index += 2;
      continue;
    }

    if (IDENTIFIER_CHAR.test(char)) {
      let stop = index + 1;
      while (stop < input.length && IDENTIFIER_CHAR.test(input[stop] as string)) {
        stop += 1;
      }
      push(input.slice(index, stop));
      index = stop;
      continue;
    }

    push(char);
    index += 1;
  }

  return tokens.join('');
}

// JSON.parse keeps the last occurrence of an object member. A second
// decoder may merge repeated objects instead. Reject ambiguous indexes
// while allowing key reordering and whitespace changes.
function hasRepeatedKey(node: ts.Node): boolean {
  if (ts.isObjectLiteralExpression(node)) {
    const keys = new Set<string>();
    for (const property of node.properties) {
      if (
        !ts.isPropertyAssignment(property) ||
        !ts.isStringLiteral(property.name)
      )
        return true;
      const key = property.name.text;
      if (keys.has(key)) return true;
      keys.add(key);
    }
  }
  return ts.forEachChild(node, hasRepeatedKey) ?? false;
}

/**
 * Returns whether a generated artifact on disk matches the freshly rendered
 * source. Allow formatting changes in TypeScript and JSON. Compare the PHP
 * registry byte for byte.
 */
export function generatedArtifactMatches(
  filePath: string,
  actualSource: string,
  expectedSource: string,
): boolean {
  if (filePath.endsWith('.json')) {
    try {
      return isDeepStrictEqual(JSON.parse(actualSource), JSON.parse(expectedSource)) &&
        !hasRepeatedKey(ts.parseJsonText(filePath, actualSource));
    } catch {
      return false;
    }
  }
  if (actualSource === expectedSource) {
    return true;
  }
  if (!filePath.endsWith('.ts')) {
    return false;
  }
  return (
    normalizeGeneratedTypeScript(actualSource) ===
    normalizeGeneratedTypeScript(expectedSource)
  );
}
