import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import ts from '@typescript/typescript6';

import { unwrapStaticExpression } from '../doctor/cli-doctor-standalone-control-flow.js';
import { isPlainObject } from '../shared/object-utils.js';
import { getPropertyNameText } from '../shared/ts-property-names.js';
import type { ResolvedMigrationBlockTarget } from './migration-types.js';

function literalProperty(expression: ts.Expression, key: string) {
  const object = unwrapStaticExpression(expression);
  if (!ts.isObjectLiteralExpression(object)) return;
  for (const field of [...object.properties].reverse()) {
    // A later spread or computed key can override an earlier declaration.
    if (ts.isSpreadAssignment(field) || ts.isComputedPropertyName(field.name)) {
      return;
    }
    if (getPropertyNameText(field.name) === key) {
      return ts.isPropertyAssignment(field)
        ? unwrapStaticExpression(field.initializer)
        : undefined;
    }
  }
}

// Basic scaffolds through 0.30.0 registered widths only in the editor.
// Read the actual override, never import or evaluate the project's entry.
function editorAlignment(file: string) {
  if (!fs.statSync(file, { throwIfNoEntry: false })?.isFile()) return;
  const source = fs.readFileSync(file, 'utf8');
  if (!source.includes('buildScaffoldBlockRegistration')) return;
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest);
  const constants = new Map<string, ts.Expression>();
  for (const statement of tree.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    const list = statement.declarationList;
    if (!(list.flags & ts.NodeFlags.Const)) continue;
    for (const declaration of list.declarations) {
      if (!ts.isIdentifier(declaration.name) || !declaration.initializer)
        continue;
      const value = unwrapStaticExpression(declaration.initializer);
      constants.set(declaration.name.text, value);
      if (
        !ts.isCallExpression(value) ||
        !ts.isIdentifier(value.expression) ||
        value.expression.text !== 'buildScaffoldBlockRegistration' ||
        !value.arguments[1]
      ) {
        continue;
      }
      const override = literalProperty(value.arguments[1], 'supports');
      if (!override) continue;
      const supports = ts.isIdentifier(override)
        ? constants.get(override.text)
        : override;
      const align = supports && literalProperty(supports, 'align');
      if (!align) continue;
      if (align.kind === ts.SyntaxKind.TrueKeyword) return true;
      if (align.kind === ts.SyntaxKind.FalseKeyword) return false;
      if (ts.isArrayLiteralExpression(align)) {
        const widths: string[] = [];
        for (const item of align.elements) {
          if (!ts.isStringLiteral(item)) return;
          widths.push(item.text);
        }
        return widths;
      }
    }
  }
}

/** Compare the selected snapshots with the editor without assuming that older releases had the same settings. */
export function inspectBlockSupports(
  projectDir: string,
  block: ResolvedMigrationBlockTarget,
  renderLine: (line: string) => void,
) {
  const entry = path.join(path.dirname(block.saveFile), 'index.tsx');
  const align = editorAlignment(path.join(projectDir, entry));
  const current = block.currentBlockJson.supports;
  const active = isPlainObject(current) ? { ...current } : {};
  const overridden = align !== undefined &&
    !isDeepStrictEqual(active.align, align);
  if (overridden) {
    active.align = align;
    renderLine(
      `NOTE Supports ${block.blockName}: ${entry} sets supports.align to ${JSON.stringify(align)}. Check ${block.blockJsonFile} before capturing a snapshot.`,
    );
  }

  return (version: string, file: string, snapshot: unknown) => {
    const saved = isPlainObject(snapshot) ? snapshot : {};
    const keys = new Set([...Object.keys(active), ...Object.keys(saved)]);
    const changed = [...keys].filter(
      (key) => !isDeepStrictEqual(active[key], saved[key]),
    );
    if (changed.length === 0) return;
    const fields = changed.sort().map((key) => `supports.${key}`).join(', ');
    renderLine(
      `NOTE Supports ${block.blockName} @ ${version}: ${path.relative(projectDir, file)} differs from the current registration in ${fields}. ` +
        `Check the original registration for ${version} before resaving posts. Restore only settings that shipped with that version.`,
    );
  };
}
