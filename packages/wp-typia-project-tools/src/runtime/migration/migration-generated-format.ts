/**
 * Compares generated TypeScript migration artifacts without regard to
 * formatting, so a project formatter such as `ttsc format` can rewrap a
 * generated file without making `migrate doctor` report it as out of sync.
 */

const WHITESPACE = /\s/u;
const IDENTIFIER_CHAR = /[\p{L}\p{N}_$\\]/u;
const CLOSING_PUNCTUATION = new Set(['}', ']', ')']);

/**
 * Reduces TypeScript source to a token stream.
 *
 * Whitespace between tokens is dropped, except between two identifier
 * characters, where it is kept as one separator so `a b` and `ab` stay
 * different. Trailing commas before `}`, `]` or `)` are dropped, as are a
 * leading byte order mark and the difference between LF and CRLF. String,
 * template and comment contents are kept verbatim, so a real edit still
 * changes the result.
 */
export function normalizeGeneratedTypeScript(source: string): string {
  const input = source.replace(/^\uFEFF/u, '').replace(/\r\n?/gu, '\n');
  const tokens: string[] = [];
  let separated = false;
  let index = 0;

  const push = (text: string) => {
    const previous = tokens[tokens.length - 1];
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

    if (WHITESPACE.test(char)) {
      separated = true;
      index += 1;
      continue;
    }

    if (char === '/' && next === '/') {
      const end = input.indexOf('\n', index);
      const stop = end === -1 ? input.length : end;
      push(input.slice(index, stop).trimEnd());
      index = stop;
      continue;
    }

    if (char === '/' && next === '*') {
      const end = input.indexOf('*/', index + 2);
      const stop = end === -1 ? input.length : end + 2;
      push(input.slice(index, stop));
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
      if (CLOSING_PUNCTUATION.has(input[lookahead] ?? '')) {
        index += 1;
        continue;
      }
    }

    push(char);
    index += 1;
  }

  return tokens.join('');
}

/**
 * Returns whether a generated artifact on disk matches the freshly rendered
 * source. TypeScript artifacts may differ in formatting only; every other
 * artifact, such as the PHP registry, must match byte for byte.
 */
export function generatedArtifactMatches(
  filePath: string,
  actualSource: string,
  expectedSource: string,
): boolean {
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
