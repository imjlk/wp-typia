import fs from 'node:fs';
import path from 'node:path';
import ts from '@typescript/typescript6';

import { MIGRATIONS_DIR } from './migration-constants.js';

/** File extensions of the `src/migrations/helpers` module that rules import. */
export const RULE_HELPERS_EXTENSIONS = [
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mts',
  '.mjs',
  '.cts',
  '.cjs',
] as const;

/** The `src/migrations/helpers` path that every rule imports, without an extension. */
export function getRuleHelpersStem(projectDir: string) {
  return path.join(projectDir, MIGRATIONS_DIR, 'helpers');
}

/**
 * Reads whether the project's rule helpers pass the whole saved value to a
 * transform on an object or union attribute. Helpers copied before wp-typia
 * 0.34 never call such a transform: they rebuild the value from its fields, so
 * the value the transform should keep, for example one in a removed union
 * branch, falls back to the default.
 *
 * Returns undefined when there is no helpers file to read, such as a project
 * that keeps its helpers in a directory.
 */
export function readRuleHelpersSupport(
  projectDir: string,
): { file: string; wholeValueTransforms: boolean } | undefined {
  const stem = getRuleHelpersStem(projectDir);
  const file = RULE_HELPERS_EXTENSIONS.map((extension) => stem + extension).find(
    (candidate) => fs.existsSync(candidate) && fs.statSync(candidate).isFile(),
  );
  if (!file) {
    return undefined;
  }
  const source = ts.createSourceFile(
    file,
    fs.readFileSync(file, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
  );
  return { file, wholeValueTransforms: hasWholeValueTransformBranch(source) };
}

/**
 * The helpers since wp-typia 0.34 check for a transform before they resolve an
 * object or union field by field:
 *
 * ```ts
 * if (
 *   (attribute.ts.kind === 'object' || attribute.ts.kind === 'union') &&
 *   transforms[currentPath]
 * ) {
 * ```
 *
 * Earlier copies have no `if` that tests both a `transforms[...]` lookup and
 * one of those kinds.
 */
function hasWholeValueTransformBranch(source: ts.SourceFile) {
  let found = false;
  const visit = (node: ts.Node) => {
    if (found) {
      return;
    }
    if (ts.isIfStatement(node)) {
      let looksUpTransform = false;
      let testsKind = false;
      const scan = (child: ts.Node) => {
        if (
          ts.isElementAccessExpression(child) &&
          ts.isIdentifier(child.expression) &&
          child.expression.text === 'transforms'
        ) {
          looksUpTransform = true;
        }
        if (
          ts.isStringLiteralLike(child) &&
          (child.text === 'object' || child.text === 'union')
        ) {
          testsKind = true;
        }
        ts.forEachChild(child, scan);
      };
      scan(node.expression);
      if (looksUpTransform && testsKind) {
        found = true;
        return;
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}
