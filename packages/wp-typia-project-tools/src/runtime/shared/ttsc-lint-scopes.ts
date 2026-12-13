import fs from 'node:fs';
import path from 'node:path';

import {
  isWordPressLintScopeExport,
  WP_LINT_CONTRIBUTOR,
} from './ttsc-lint-config.js';

const scopeExports = {
  'lint.wp-typescript.mts': 'wpScriptsTypeScript',
  'lint.wp-tests.mts': 'wpScriptsTests',
} as const;

export interface WordPressLintScopes {
  /** Project-owned or unreadable entries must never be replaced by init. */
  conflict: string | null;
  /** Absent entries mapped to the re-exports that init may add. */
  missing: Record<string, string>;
}

function classifyScopes(
  entries: readonly (readonly [string, string | null | undefined])[],
): WordPressLintScopes {
  const missing: Record<string, string> = {};
  let conflict: string | null = null;
  for (const [file, source] of entries) {
    const name = scopeExports[file as keyof typeof scopeExports];
    if (source === undefined) {
      missing[file] =
        `export { ${name} as default } from '${WP_LINT_CONTRIBUTOR}';\n`;
    } else if (
      source === null ||
      !isWordPressLintScopeExport(source, file, name)
    ) {
      conflict ??= file;
    }
  }
  return { conflict, missing };
}

function classifyError(error: unknown): null | undefined {
  return (error as NodeJS.ErrnoException).code === 'ENOENT' ? undefined : null;
}

export function inspectWordPressLintScopes(
  projectDir: string,
): WordPressLintScopes {
  return classifyScopes(
    Object.keys(scopeExports).map((file) => {
      const location = path.join(projectDir, file);
      try {
        const source = fs.lstatSync(location).isFile()
          ? fs.readFileSync(location, 'utf8')
          : null;
        return [file, source] as const;
      } catch (error) {
        return [file, classifyError(error)] as const;
      }
    }),
  );
}

export async function inspectWordPressLintScopesAsync(
  projectDir: string,
): Promise<WordPressLintScopes> {
  return classifyScopes(
    await Promise.all(
      Object.keys(scopeExports).map(async (file) => {
        const location = path.join(projectDir, file);
        try {
          const source = (await fs.promises.lstat(location)).isFile()
            ? await fs.promises.readFile(location, 'utf8')
            : null;
          return [file, source] as const;
        } catch (error) {
          return [file, classifyError(error)] as const;
        }
      }),
    ),
  );
}

export function lintScopeIssue(scopes: WordPressLintScopes): string | null {
  if (scopes.conflict)
    return `check the WordPress preset re-export in ${scopes.conflict}`;
  const missing = Object.keys(scopes.missing);
  return missing.length ? `missing ${missing.join(', ')}` : null;
}
