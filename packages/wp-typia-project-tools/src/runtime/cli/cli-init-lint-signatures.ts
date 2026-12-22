import { createHash } from 'node:crypto';

import ts from '@typescript/typescript6';

// Hash only the LF-normalized declarations shipped before the project-root
// overrides. The generated registry's result type varies with the block.
// An edited declaration must remain the author's responsibility.
const ui = new Map([
  [
    'GeneratedMigrationRegistry',
    '6c53b64c3024afe86afda0fd2ac88d1f1a6c20d7bd535853d1e15bc8c1c9d50f',
  ],
  [
    'MigrationTargetRuntime',
    '3b85042a67b9dbe99a36baa6a51085f2937b9050990ef81675a03a4b004e0a50',
  ],
]);
const registry = new Map([
  [
    'MigrationRegistryEntry',
    '374c7925123bebcf09e776fc8da44099680f4e6eb4558bfc97f70f018dcecece',
  ],
]);
// A FuzzEdge type alias is emitted only after the first migration edge.
const fuzz = new Map([
  [
    'FuzzEdge',
    '9932dba1baf699ffac9a59df9fa001377b5b54d24a8996de893f9670083acc9e',
  ],
]);
const store = new Map([
  [
    'TypedInteractivityDirectiveHelpers',
    '3d21a664b47c80fd87b078f2ef60d989394a0c2de57b1559292fdd4d5a4c3d7e',
  ],
  [
    'TypedInteractivityStore',
    'cd5dc865fe88f7947f9cfe4ca9678002cb42ddd53470b7ce892ff09fd7af5e74',
  ],
]);

function declarationsFor(file: string): ReadonlyMap<string, string> | null {
  if (file === 'src/migrations/index.ts') return ui;
  if (/^src\/migrations\/generated\/(?:[^/]+\/)?registry\.ts$/u.test(file)) {
    return registry;
  }
  if (/^src\/migrations\/generated\/(?:[^/]+\/)?fuzz\.ts$/u.test(file)) {
    return fuzz;
  }
  if (/^src\/(?:blocks\/[^/]+\/)?interactivity-store\.ts$/u.test(file)) {
    return store;
  }
  return null;
}

// Include the original comment and complete function in the fingerprint.
// Both are editable in a generated project. Even a body-only change opts out.
function generatedHelper(file: string) {
  if (/^src\/(?:blocks\/[^/]+\/)?validators\.ts$/u.test(file)) {
    return {
      name: 'isBlockAttributes',
      digest: '6b0dc2948adfe504e77c8536b336f5c8ae906b406b9a97d9db0990719a9811ef',
      line: '@param obj Value to check against the block attributes.',
    };
  }
  if (/^src\/(?:blocks\/[^/]+\/)?interactivity\.ts$/u.test(file)) {
    return {
      name: 'useTrackElement',
      digest: '54096ce693301f037748922bfabd06bd4e7d14b73474969ba85ee2c575e259c8',
      line: null,
    };
  }
  if (file === 'src/migrations/helpers.ts') {
    return {
      name: 'isOmittableAttribute',
      digest: '85f29726411910ca213906130092d698d7bca2157393501727854d96370d0961',
      line: '@param attribute Attribute definition with TypeScript and WordPress defaults.',
    };
  }
  if (/^src\/(?:blocks\/[^/]+\/)?query-extension\.ts$/u.test(file)) {
    return {
      name: 'registerQueryLoopEditorExtensions',
      digest: 'c7364071c583a2c38d42e31ca12b6ba28471a2316dcc458ec4bb72902fe2043c',
      line: '@param _context Editor context containing the registered variation name.',
    };
  }
  return null;
}

/** Upgrade only complete, known declarations in current generated helpers.
 * Read lazily so snapshots, custom sources and migration rules stay untouched.
 */
export function upgradeGeneratedLintSource(
  file: string,
  read: () => string | null,
): string | null {
  const known = declarationsFor(file);
  const helper = generatedHelper(file);
  if (!known && !helper) return null;
  const source = read();
  if (!source) return null;
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest);
  if (
    (ast as ts.SourceFile & { parseDiagnostics?: readonly ts.Diagnostic[] })
      .parseDiagnostics?.length
  ) {
    return null;
  }
  let next = source;
  for (const item of [...ast.statements].reverse()) {
    if (helper) {
      // The type guard is an exported arrow function. Normalize only the
      // block-specific type name before comparing the entire declaration.
      let attributes: string | undefined;
      if (helper.name === 'isBlockAttributes') {
        if (!ts.isVariableStatement(item)) continue;
        const name = item.declarationList.declarations[0]?.name.getText(ast);
        attributes = name?.match(/^is([A-Za-z_$][\w$]*Attributes)$/u)?.[1];
        if (!attributes) continue;
      } else if (
        !ts.isFunctionDeclaration(item) ||
        item.name?.text !== helper.name
      ) {
        continue;
      }
      const start = item.getStart(ast, true);
      const original = source.slice(start, item.end);
      let normalized = original.replace(/\r\n/gu, '\n');
      if (attributes) {
        // The comment, arrow name and type predicate must all name the same
        // type. A hand-edited "BlockAttributes" must not match the placeholder.
        const parts = normalized.split(attributes);
        if (parts.length !== 4) continue;
        normalized = parts.join('BlockAttributes');
      }
      if (
        createHash('sha256').update(normalized).digest('hex') !==
        helper.digest
      ) {
        continue;
      }
      if (helper.line === null) {
        // Both module-level functions keep their identity across renders.
        const updated = original
          .replace('[getElement]', '[]')
          .replace('[getBlockContext, hasElement]', '[hasElement]');
        next = next.slice(0, start) + updated + next.slice(item.end);
      } else {
        const newline = original.includes('\r\n') ? '\r\n' : '\n';
        const end = start + original.indexOf(' */');
        next =
          next.slice(0, end) + ' *' + newline + ' * ' + helper.line + newline + next.slice(end);
      }
      continue;
    }
    if (
      !known ||
      (!ts.isInterfaceDeclaration(item) &&
      !ts.isTypeAliasDeclaration(item))
    ) {
      continue;
    }
    const expected = known.get(item.name.text);
    if (!expected) continue;
    const declaration = item.getText(ast);
    let normalized = declaration.replace(/\r\n/gu, '\n');
    if (known === registry) {
      normalized = normalized.replace(
        /(migrate\(input: Record<string, unknown>\): )(?:[A-Za-z_$][\w$]*|Record<string, unknown>);/u,
        '$1RESULT;',
      );
    }
    if (createHash('sha256').update(normalized).digest('hex') !== expected)
      continue;

    // Only method signatures occur in these exact declarations. Don't
    // reprint the file or change its newline convention or runtime code.
    const updated = declaration
      .replace(/^( +)(\w+)(?=[(<])/gmu, '$1$2: ')
      .replace(/\): /gu, ') => ');
    next = next.slice(0, item.getStart(ast)) + updated + next.slice(item.end);
  }
  return next === source ? null : next;
}
