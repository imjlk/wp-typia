import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import ts from '@typescript/typescript6';

// Read only literal attribute tables. Keep React's DOM/SVG spelling and
// tag restrictions pinned to the same version used by the parity tests.
export function renderReactProperties(upstream: string) {
  const require = createRequire(path.resolve(upstream, 'package.json'));
  const manifest = require.resolve('eslint-plugin-react/package.json');
  const root = path.dirname(manifest);
  assert.equal((require(manifest) as { version: string }).version, '7.37.5');
  const file = path.join(root, 'lib/rules/no-unknown-property.js');
  const source = ts.createSourceFile(
    file,
    fs.readFileSync(file, 'utf8'),
    ts.ScriptTarget.Latest,
  );
  const tables = new Map<string, ts.Expression>();
  for (const statement of source.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    for (const item of statement.declarationList.declarations) {
      if (ts.isIdentifier(item.name) && item.initializer) {
        tables.set(item.name.text, item.initializer);
      }
    }
  }
  function literal(node: ts.Expression) {
    assert.ok(ts.isStringLiteral(node));
    return node.text;
  }
  function strings(node: ts.Expression | undefined) {
    assert.ok(node && ts.isArrayLiteralExpression(node));
    return node.elements.map(literal);
  }
  function entries(key: string, read: (node: ts.Expression) => string) {
    const node = tables.get(key);
    assert.ok(node && ts.isObjectLiteralExpression(node));
    return node.properties.map((item) => {
      assert.ok(ts.isPropertyAssignment(item));
      assert.ok(ts.isIdentifier(item.name) || ts.isStringLiteral(item.name));
      return [item.name.text, read(item.initializer)] as const;
    });
  }

  const names = new Map<string, string>();
  for (const value of [
    ...strings(tables.get('DOM_PROPERTY_NAMES_TWO_WORDS')),
    ...strings(tables.get('DOM_PROPERTY_NAMES_ONE_WORD')),
    ...strings(tables.get('REACT_ON_PROPS')),
    'precedence', // Enabled in React 19.
  ]) {
    const lower = value.toLowerCase();
    if (!names.has(lower)) names.set(lower, value);
  }
  const license = fs.readFileSync(path.join(root, 'LICENSE'), 'utf8').trim();
  // A padded key/value table would ship every spelling twice. Keep the
  // canonical spelling once and index it when the contributor loads.
  function namesTable(name: string, values: Iterable<string>) {
    const lines: string[] = [];
    for (const value of values) {
      assert.match(value, /^[A-Za-z0-9_-]+$/u);
      const previous = lines[lines.length - 1];
      if (previous && previous.length + value.length < 84) {
        lines[lines.length - 1] = previous + ' ' + value;
      } else {
        lines.push(value);
      }
    }
    return 'var ' + name + ' = reactNameTable(`\n' + lines.join('\n') + '\n`)';
  }
  function table(name: string, rows: Iterable<readonly [string, string]>) {
    const data = [...new Map(rows)].sort(([a], [b]) =>
      a < b ? -1 : a > b ? 1 : 0,
    );
    const width = Math.max(...data.map(([key]) => key.length)) + 4;
    return [
      'var ' + name + ' = map[string]string{',
      ...data.map(([key, value]) =>
        '\t' + (JSON.stringify(key) + ':').padEnd(width) + JSON.stringify(value) + ',',
      ),
      '}',
    ].join('\n');
  }
  return [
    '// Code generated from eslint-plugin-react 7.37.5 by generate-compatibility-inventory.ts. DO NOT EDIT.',
    '/*\n' + license + '\n*/',
    'package wordpress',
    '',
    namesTable('reactPropertyNames', names.values()),
    '',
    table('reactPropertyAliases', [
      ...entries('DOM_ATTRIBUTE_NAMES', literal),
      ...entries('SVGDOM_ATTRIBUTE_NAMES', literal),
    ]),
    '',
    table('reactPropertyTags', entries('ATTRIBUTE_TAGS_MAP', (node) => strings(node).join(', '))),
    '',
    table('reactPropertyCase', strings(tables.get('DOM_PROPERTIES_IGNORE_CASE')).map(
      (key) => [key.toLowerCase(), key] as const,
    )),
    '',
    namesTable('reactARIA', strings(tables.get('ARIA_PROPERTIES'))),
    '',
  ].join('\n');
}
