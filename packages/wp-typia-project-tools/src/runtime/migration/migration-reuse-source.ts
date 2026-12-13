import fs from 'node:fs';
import ts from '@typescript/typescript6';
import { MIGRATION_TODO_PREFIX } from './migration-constants.js';

export interface RuleEntry {
  key: string;
  line: number;
  value: string;
  entry: string;
  needsReview: boolean;
}

export interface RuleDecisions {
  renameMap: Map<string, RuleEntry>;
  transforms: Map<string, RuleEntry>;
  unresolved: boolean;
  innerBlocks: boolean;
}

function unwrap(node: ts.Expression): ts.Expression {
  while (ts.isAsExpression(node) || ts.isParenthesizedExpression(node) || ts.isSatisfiesExpression(node)) {
    node = node.expression;
  }
  return node;
}

// Limit copyable snippets to standalone arrow functions. A transform that
// needs an import, a closure, or a project helper still gets a file and line.
function isLocalTransform(node: ts.Expression) {
  if (!ts.isArrowFunction(node) || node.modifiers?.length || node.typeParameters) return false;
  const body = node.body;
  const names = new Set(['String', 'Boolean', 'Number', 'undefined']);
  for (const parameter of node.parameters) {
    if (!ts.isIdentifier(parameter.name) || parameter.initializer) return false;
    names.add(parameter.name.text);
  }
  function needsContext(child: ts.Node): boolean {
    // A nested scope may shadow or capture a binding. Keep the analysis
    // conservative instead of trying to reconstruct TypeScript scopes.
    if (child !== node && (ts.isFunctionLike(child) ||
      (ts.isBlock(child) && child !== body))) return true;
    if (ts.isVariableDeclaration(child)) {
      if (!ts.isIdentifier(child.name)) return true;
      names.add(child.name.text);
    }
    if (ts.isIdentifier(child)) {
      if (ts.isPropertyAccessExpression(child.parent) && child.parent.name === child) return false;
      return !names.has(child.text);
    }
    if (child.kind === ts.SyntaxKind.ThisKeyword || child.kind === ts.SyntaxKind.ImportKeyword) return true;
    return ts.forEachChild(child, needsContext) ?? false;
  }
  return !needsContext(node);
}

function readMap(
  source: ts.SourceFile,
  kind: 'renameMap' | 'transforms',
  node: ts.Expression | undefined,
): Map<string, RuleEntry> {
  if (!node || !ts.isObjectLiteralExpression(node)) {
    throw new Error(`Expected an object literal for ${kind}.`);
  }
  const entries = new Map<string, RuleEntry>();
  for (const field of node.properties) {
    if (!ts.isPropertyAssignment(field) ||
      !(ts.isIdentifier(field.name) || ts.isStringLiteral(field.name))) {
      throw new Error(`Review dynamic or computed ${kind} entries manually.`);
    }
    const key = field.name.text;
    if (entries.has(key)) throw new Error(`Duplicate ${kind} key ${key}.`);
    const value = unwrap(field.initializer);
    if (kind === 'renameMap' && !ts.isStringLiteral(value)) {
      throw new Error(
        `Expected a literal source path for renameMap[${JSON.stringify(key)}].`,
      );
    }
    entries.set(key, {
      key,
      line: source.getLineAndCharacterOfPosition(field.getStart(source)).line + 1,
      entry: field.getText(source),
      value: ts.isStringLiteral(value) ? value.text : value.getText(source),
      needsReview: kind === 'transforms' && !isLocalTransform(field.initializer),
    });
  }
  return entries;
}

/** Parse declarations without importing the rule or resolving its dependencies. */
export function readRuleDecisions(file: string, from: string, to: string): RuleDecisions {
  const text = fs.readFileSync(file, 'utf8');
  const source = ts.createSourceFile(
    file,
    text,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  ) as
    ts.SourceFile & { parseDiagnostics?: readonly ts.Diagnostic[] };
  if (source.parseDiagnostics?.length) throw new Error('Invalid TypeScript in migration rule.');
  const declarations = new Map<string, ts.Expression>();
  let innerBlocks = false;
  for (const statement of source.statements) {
    if (ts.isFunctionDeclaration(statement) && statement.name?.text === 'migrateInnerBlocks') {
      innerBlocks = true;
    }
    if (!ts.isVariableStatement(statement) ||
      !statement.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword) ||
      !(statement.declarationList.flags & ts.NodeFlags.Const)) continue;
    for (const declaration of statement.declarationList.declarations) {
      if (!ts.isIdentifier(declaration.name) || !declaration.initializer) continue;
      const key = declaration.name.text;
      if (declarations.has(key)) throw new Error(`Duplicate export ${key}.`);
      declarations.set(key, unwrap(declaration.initializer));
    }
  }
  for (const [key, label] of [
    ['fromVersion', from],
    ['toVersion', to],
  ]) {
    const value = declarations.get(key);
    if (!value || !ts.isStringLiteral(value) || value.text !== label) {
      throw new Error(`Expected ${key} to match ${label}.`);
    }
  }
  const unresolved = declarations.get('unresolved');
  return {
    renameMap: readMap(source, 'renameMap', declarations.get('renameMap')),
    transforms: readMap(source, 'transforms', declarations.get('transforms')),
    unresolved: !unresolved || !ts.isArrayLiteralExpression(unresolved) ||
      unresolved.elements.length !== 0 || text.includes(MIGRATION_TODO_PREFIX),
    innerBlocks: innerBlocks || declarations.has('migrateInnerBlocks'),
  };
}
