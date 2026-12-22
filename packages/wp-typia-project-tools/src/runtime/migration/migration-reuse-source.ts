import fs from 'node:fs';
import ts from '@typescript/typescript6';
import type { RuleMetadata } from './migration-types.js';
import { getPropertyNameText } from '../shared/ts-property-names.js';
import { MIGRATION_TODO_PREFIX } from './migration-constants.js';

export interface RuleEntry {
  key: string;
  line: number;
  value: string;
  entry: string;
  needsReview: boolean;
}

export interface RuleDecisions {
  text: string;
  insertion: { renameMap: number; transforms: number };
  shadowedConverters: boolean;
  renameMap: Map<string, RuleEntry>;
  transforms: Map<string, RuleEntry>;
  conversions: Map<string, RuleEntry>;
  /** Offsets of literal null values. Never replace a whole user declaration. */
  holes: Map<string, Map<string, number>>;
  unresolved: boolean;
  innerBlocks: boolean;
}

function unwrap(node: ts.Expression): ts.Expression {
  while (
    ts.isAsExpression(node) ||
    ts.isParenthesizedExpression(node) ||
    ts.isSatisfiesExpression(node)
  ) {
    node = node.expression;
  }
  return node;
}

const converters = new Set(['String', 'Boolean', 'Number', 'undefined']);

// Even an apparently standalone String(value) changes meaning if a rule
// imports or declares its own String. Be conservative about shadowing.
function shadowsConverter(node: ts.Node): boolean {
  if (ts.isIdentifier(node) && converters.has(node.text)) {
    const parent = node.parent;
    if (ts.isVariableDeclaration(parent) || ts.isBindingElement(parent) ||
      ts.isParameter(parent) || ts.isImportSpecifier(parent) ||
      ts.isImportClause(parent) || ts.isNamespaceImport(parent) ||
      ts.isImportEqualsDeclaration(parent) || ts.isClassDeclaration(parent) ||
      ts.isFunctionDeclaration(parent) || ts.isEnumDeclaration(parent) ||
      ts.isModuleDeclaration(parent)) return true;
  }
  return ts.forEachChild(node, shadowsConverter) ?? false;
}

// Only move inline conversions. A helper dependency, method call or
// nested scope needs a separate review even when the property is familiar.
function isLocalTransform(node: ts.Expression) {
  if (
    !ts.isArrowFunction(node) ||
    node.modifiers?.length ||
    node.typeParameters
  )
    return false;
  const names = new Set(['undefined']);
  for (const parameter of node.parameters) {
    if (!ts.isIdentifier(parameter.name) || parameter.initializer ||
      parameter.dotDotDotToken || parameter.modifiers || parameter.type) return false;
    names.add(parameter.name.text);
  }

  function scalar(value: ts.Expression): boolean {
    if (ts.isIdentifier(value)) return names.has(value.text);
    if (ts.isStringLiteral(value) || ts.isNumericLiteral(value) ||
      value.kind === ts.SyntaxKind.NullKeyword || value.kind === ts.SyntaxKind.TrueKeyword ||
      value.kind === ts.SyntaxKind.FalseKeyword) return true;
    if (ts.isParenthesizedExpression(value) || ts.isTypeOfExpression(value)) {
      return scalar(value.expression);
    }
    if (ts.isConditionalExpression(value)) {
      return scalar(value.condition) &&
        scalar(value.whenTrue) &&
        scalar(value.whenFalse);
    }
    if (ts.isBinaryExpression(value)) {
      return [
        ts.SyntaxKind.QuestionQuestionToken, ts.SyntaxKind.BarBarToken,
        ts.SyntaxKind.AmpersandAmpersandToken, ts.SyntaxKind.EqualsEqualsEqualsToken,
        ts.SyntaxKind.ExclamationEqualsEqualsToken,
      ].includes(value.operatorToken.kind) && scalar(value.left) && scalar(value.right);
    }
    if (!ts.isCallExpression(value) || value.arguments.length !== 1 ||
      value.typeArguments || !scalar(value.arguments[0])) return false;
    const callee = value.expression;
    if (ts.isIdentifier(callee))
      return ['Number', 'String', 'Boolean'].includes(callee.text);
    return ts.isPropertyAccessExpression(callee) && ts.isIdentifier(callee.expression) &&
      callee.expression.text === 'Number' && ['isNaN', 'isFinite'].includes(callee.name.text);
  }

  if (node.type) return false;
  if (!ts.isBlock(node.body)) return scalar(node.body);
  const statements = [...node.body.statements];
  const last = statements.pop();
  for (const item of statements) {
    if (!ts.isVariableStatement(item) ||
      !(item.declarationList.flags & ts.NodeFlags.Const)) return false;
    for (const decl of item.declarationList.declarations) {
      if (!ts.isIdentifier(decl.name) || decl.type || !decl.initializer ||
        !scalar(decl.initializer)) return false;
      names.add(decl.name.text);
    }
  }
  return !!last &&
    ts.isReturnStatement(last) &&
    !!last.expression &&
    scalar(last.expression);
}

function readMap(
  source: ts.SourceFile,
  kind: 'renameMap' | 'transforms' | 'conversions',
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
      value: ts.isStringLiteral(value)
        ? value.text
        : value.getText(source).replace(/\r\n/gu, '\n'),
      needsReview: kind === 'transforms'
        ? !isLocalTransform(field.initializer)
        : kind === 'renameMap' && !ts.isStringLiteral(field.initializer),
    });
  }
  return entries;
}

function conversionHoles(node: ts.Expression | undefined) {
  const holes = new Map<string, Map<string, number>>();
  if (!node || !ts.isObjectLiteralExpression(node)) return holes;
  for (const field of node.properties) {
    if (!ts.isPropertyAssignment(field)) continue;
    const path = getPropertyNameText(field.name);
    const spec = unwrap(field.initializer);
    if (!path || !ts.isObjectLiteralExpression(spec)) continue;
    for (const property of spec.properties) {
      if (!ts.isPropertyAssignment(property) ||
        getPropertyNameText(property.name) !== 'map') continue;
      const map = unwrap(property.initializer);
      if (!ts.isObjectLiteralExpression(map)) continue;
      const slots = new Map<string, number>();
      for (const member of map.properties) {
        if (!ts.isPropertyAssignment(member)) continue;
        const key = getPropertyNameText(member.name);
        const value = unwrap(member.initializer);
        if (key !== null && value.kind === ts.SyntaxKind.NullKeyword) {
          slots.set(key, value.getStart());
        }
      }
      holes.set(path, slots);
    }
  }
  return holes;
}

/** Parse declarations without importing the rule or resolving its dependencies. */
function readRuleExports(file: string, from: string, to: string, text: string) {
  const source = ts.createSourceFile(
    file,
    text,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  ) as
    ts.SourceFile & { parseDiagnostics?: readonly ts.Diagnostic[] };
  if (source.parseDiagnostics?.length)
    throw new Error('Invalid TypeScript in migration rule.');
  const declarations = new Map<string, ts.Expression>();
  let innerBlocks = false;
  for (const statement of source.statements) {
    if (
      ts.isFunctionDeclaration(statement) &&
      statement.name?.text === 'migrateInnerBlocks'
    ) {
      innerBlocks = true;
    }
    if (!ts.isVariableStatement(statement) ||
      !statement.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword) ||
      !(statement.declarationList.flags & ts.NodeFlags.Const)) continue;
    for (const declaration of statement.declarationList.declarations) {
      if (!ts.isIdentifier(declaration.name) || !declaration.initializer)
        continue;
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
  return { source, declarations, innerBlocks };
}

// A missing export still needs a lint check. Reuse requires a real literal
// to edit, so only this read-only path treats absent maps as empty.
export function readConversionMetadata(
  file: string,
  from: string,
  to: string,
  text: string,
): Pick<RuleMetadata, 'renameMap' | 'transforms'> {
  const { source, declarations } = readRuleExports(file, from, to, text);
  const optional = (key: 'renameMap' | 'transforms') =>
    declarations.has(key)
      ? readMap(source, key, declarations.get(key))
      : new Map<string, RuleEntry>();
  return decisionMetadata({
    renameMap: optional('renameMap'),
    transforms: optional('transforms'),
  });
}

export function readRuleDecisions(
  file: string,
  from: string,
  to: string,
  text = fs.readFileSync(file, 'utf8'),
): RuleDecisions {
  const { source, declarations, innerBlocks } = readRuleExports(
    file,
    from,
    to,
    text,
  );
  const unresolved = declarations.get('unresolved');
  const conversions = declarations.get('conversions');
  const renameMap = readMap(source, 'renameMap', declarations.get('renameMap'));
  const transforms = readMap(
    source,
    'transforms',
    declarations.get('transforms'),
  );
  return {
    text,
    insertion: {
      renameMap: declarations.get('renameMap')!.getStart(source) + 1,
      transforms: declarations.get('transforms')!.getStart(source) + 1,
    },
    conversions: conversions
      ? readMap(source, 'conversions', conversions)
      : new Map<string, RuleEntry>(),
    holes: conversionHoles(conversions),
    shadowedConverters: shadowsConverter(source),
    renameMap,
    transforms,
    unresolved: !unresolved || !ts.isArrayLiteralExpression(unresolved) ||
      unresolved.elements.length !== 0 || text.includes(MIGRATION_TODO_PREFIX),
    innerBlocks: innerBlocks || declarations.has('migrateInnerBlocks'),
  };
}

/** Literal source paths and override keys used by generated rules. */
export function decisionMetadata(
  rule: Pick<RuleDecisions, 'renameMap' | 'transforms'>,
): Pick<RuleMetadata, 'renameMap' | 'transforms'> {
  return {
    renameMap: Array.from(rule.renameMap.values(), ({ key, value }) => ({
      currentPath: key,
      legacyPath: value,
    })),
    transforms: [...rule.transforms.keys()],
  };
}
