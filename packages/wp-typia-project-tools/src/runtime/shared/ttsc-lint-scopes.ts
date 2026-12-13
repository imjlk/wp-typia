import fs from 'node:fs';
import path from 'node:path';

import {
  isWordPressLintScopeExport,
  WP_LINT_CONTRIBUTOR,
  type WordPressLintEntry,
} from './ttsc-lint-config.js';

const scopeExports = {
  'lint.wp-typescript.mts': 'wpScriptsTypeScript',
  'lint.wp-tests.mts': 'wpScriptsTests',
} as const;
const unitFile = 'lint.wp-unit.mts';
const scopeFiles = [...Object.keys(scopeExports), unitFile];

export interface WordPressLintScopes {
  /** Project-owned or unreadable entries must never be replaced by init. */
  conflict: string | null;
  /** Absent entries mapped to the re-exports that init may add. */
  missing: Record<string, string>;
  /** Only admit an entry point after every file in its chain is verified. */
  verifiedEntries: readonly WordPressLintEntry[];
  /** The optional runner is never added or rewritten by init. */
  unitIssue: string | null;
}

function classifyScopes(
  entries: readonly (readonly [string, string | null | undefined])[],
): WordPressLintScopes {
  const missing: Record<string, string> = {};
  let conflict: string | null = null;
  let unitIssue: string | null = 'missing ' + unitFile;
  for (const [file, source] of entries) {
    if (file === unitFile) {
      if (
        typeof source === 'string' &&
        isWordPressLintScopeExport(
          source,
          file,
          'wpScriptsJest',
          'wpScriptsVitest',
        )
      ) {
        unitIssue = null;
      } else if (source !== undefined) {
        unitIssue =
          'check the wpScriptsJest or wpScriptsVitest re-export in ' + unitFile;
      }
      continue;
    }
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
  const verifiedEntries: WordPressLintEntry[] = [];
  if (!conflict && !Object.keys(missing).length) {
    verifiedEntries.push('./lint.wp-typescript.mts');
    if (!unitIssue) verifiedEntries.push('./lint.wp-unit.mts');
  }
  return { conflict, missing, verifiedEntries, unitIssue };
}

function classifyError(error: unknown): null | undefined {
  return (error as NodeJS.ErrnoException).code === 'ENOENT' ? undefined : null;
}

export function inspectWordPressLintScopes(
  projectDir: string,
): WordPressLintScopes {
  return classifyScopes(
    scopeFiles.map((file) => {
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
      scopeFiles.map(async (file) => {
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

export function lintScopeIssue(
  scopes: WordPressLintScopes,
  source?: string | null,
): string | null {
  if (scopes.conflict)
    return `check the WordPress preset re-export in ${scopes.conflict}`;
  const missing = Object.keys(scopes.missing);
  if (missing.length) return `missing ${missing.join(', ')}`;
  return source?.includes(unitFile) ? scopes.unitIssue : null;
}
