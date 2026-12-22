import fs from 'node:fs';
import path from 'node:path';
import ts from '@typescript/typescript6';
import { createTwoFilesPatch } from 'diff';
import { createMigrationDiff } from './migration-diff.js';
import {
  createEdgeFixtureDocument,
  readFixtureDecisions,
} from './migration-fixtures.js';
import {
  inspectFixtureAssertions,
  readRuleAssertionSources,
} from './migration-fixture-assertions.js';
import {
  hasSnapshotForVersion,
  resolveLegacyVersions,
} from './migration-planning.js';
import {
  getFixtureFilePath,
  getRuleFilePath,
  loadMigrationProject,
} from './migration-project.js';
import type {
  MigrationFixtureCase,
  MigrationFixtureDocument,
  MigrationProjectState,
  ParsedMigrationArgs,
  RenderLine,
} from './migration-types.js';

function findManifestImport(source: ts.SourceFile, binding: string) {
  return source.statements.find((node): node is ts.ImportDeclaration =>
    ts.isImportDeclaration(node) &&
    node.importClause?.name?.text === binding &&
    !node.importClause.isTypeOnly &&
    !node.importClause.namedBindings &&
    ts.isStringLiteral(node.moduleSpecifier) &&
    node.moduleSpecifier.text.endsWith('/typia.manifest.json'),
  );
}

/** Check the generated source wrappers only, never frozen saves or manifests. */
export function legacyManifestImports(state: MigrationProjectState) {
  const files = new Set<string>();
  for (const block of state.blocks) {
    for (const source of [block.manifestFile, block.typesFile]) {
      for (const name of [
        'manifest-document.ts',
        'manifest-defaults-document.ts',
      ]) {
        files.add(path.join(state.projectDir, path.dirname(source), name));
      }
    }
  }
  const changes = [];
  for (const file of files) {
    if (!fs.existsSync(file) || !fs.lstatSync(file).isFile()) continue;
    const before = fs.readFileSync(file, 'utf8');
    const module = ts.createSourceFile(file, before, ts.ScriptTarget.Latest);
    const statement = findManifestImport(module, 'rawCurrentManifest');
    if (!statement || statement.attributes) continue;
    const end = statement.moduleSpecifier.end;
    const after = before.slice(0, end) +
      " with { type: 'json' }" +
      before.slice(end);
    changes.push({ after, before, file });
  }
  return changes;
}

export function usesUntypedManifest(source: string) {
  const directAccess = source.includes('currentManifest.attributes.') ||
    source.includes('currentManifest.attributes[');
  return directAccess && !source.includes('parseManifestDocument');
}

// Keep the original binding and the entire rule body, including custom hooks.
// Only propose edits for the import and declaration emitted by the old generator.
function upgradeRule(source: string) {
  const module = ts.createSourceFile('rule.ts', source, ts.ScriptTarget.Latest);
  const statement = findManifestImport(module, 'currentManifest');
  const binding = statement?.importClause?.name;
  const declaration = module.statements.find((node) =>
    ts.isVariableStatement(node) &&
    node.declarationList.declarations[0]?.name.getText(module) === 'fromVersion',
  );
  if (
    !statement || !binding || !declaration || declaration.pos < statement.end ||
    /\b(?:parsedManifest|rawCurrentManifest|ManifestDocument)\b/u.test(source)
  ) {
    return undefined;
  }
  const newline = source.includes('\r\n') ? '\r\n' : '\n';
  const imports = [
    "import type { ManifestDocument } from '@wp-typia/block-runtime/migration-types';",
    "import { parseManifestDocument } from '@wp-typia/block-runtime/editor';",
    '',
  ].join(newline);
  const manifest = [
    'const parsedManifest =',
    '  parseManifestDocument<ManifestDocument>(rawCurrentManifest);',
    'const currentManifest = {',
    '  ...parsedManifest,',
    '  attributes: parsedManifest.attributes ?? {},',
    '};',
    '',
    '',
  ].join(newline);
  const start = statement.getStart(module);
  const end = statement.moduleSpecifier.end;
  const insertion = declaration.getStart(module);
  return source.slice(0, start) + imports +
    source.slice(start, binding.getStart(module)) + 'rawCurrentManifest' +
    source.slice(binding.end, end) + (statement.attributes ? '' : " with { type: 'json' }") +
    source.slice(end, insertion) + manifest + source.slice(insertion);
}

// Splice after the last case. Re-serializing the user's JSON can round large
// numeric literals, lose escape sequences or reformat unrelated test cases.
function appendCases(before: string, additions: MigrationFixtureCase[]) {
  const root = ts.parseJsonText(
    'fixture.json',
    before,
  ).statements[0]?.expression;
  if (!root || !ts.isObjectLiteralExpression(root)) return undefined;
  const arrays = root.properties.flatMap((field) =>
    ts.isPropertyAssignment(field) && ts.isStringLiteral(field.name) &&
    field.name.text === 'cases' && ts.isArrayLiteralExpression(field.initializer)
      ? [field.initializer]
      : [],
  );
  if (arrays.length !== 1) return undefined;
  const items = arrays[0].elements;
  const end = items[items.length - 1]?.end;
  if (!end) return undefined;
  const indent = before.match(/\n([ \t]+)"/u)?.[1] ?? '';
  const newline = before.includes('\r\n') ? '\r\n' : '\n';
  const extra = additions.map((entry) => {
    const json = JSON.stringify(entry, null, indent);
    return indent
      ? newline + json.split('\n').map((line) => indent + indent + line).join(newline)
      : json;
  });
  return before.slice(0, end) + ',' + extra.join(',') + before.slice(end);
}

/** Render a reviewable patch. Never import project code or write scaffold files. */
export function previewMigrationUpgrades(
  projectDir: string,
  flags: ParsedMigrationArgs['flags'],
  renderLine: RenderLine,
) {
  const invalidScope = flags.all
    ? Boolean(flags.fromMigrationVersion)
    : !flags.fromMigrationVersion;
  if (
    invalidScope ||
    flags.force ||
    flags.currentMigrationVersion ||
    flags.migrationVersion ||
    flags.iterations ||
    flags.seed ||
    (flags.toMigrationVersion && flags.toMigrationVersion !== 'current')
  ) {
    throw new Error(
      '`migrate upgrade-rules` is read-only. Select --all or --from-migration-version <label>.',
    );
  }
  const state = loadMigrationProject(projectDir, { allowSyncTypes: false });
  const versions = resolveLegacyVersions(state, flags);
  const target = state.config.currentMigrationVersion;
  const changes = legacyManifestImports(state);
  const review: string[] = [];

  for (const version of versions) {
    for (const block of state.blocks) {
      if (!hasSnapshotForVersion(state, block, version)) continue;
      const rule = getRuleFilePath(state.paths, block, version, target);
      const fixture = getFixtureFilePath(state.paths, block, version, target);
      if (!fs.existsSync(rule) || !fs.existsSync(fixture)) {
        review.push(
          `${block.blockName} @ ${version} is incomplete. Run wp-typia migrate scaffold --from-migration-version ${version}.`,
        );
        continue;
      }
      const source = fs.readFileSync(rule, 'utf8');
      if (usesUntypedManifest(source)) {
        const after = upgradeRule(source);
        if (after) {
          changes.push({ after, before: source, file: rule });
        } else {
          review.push(
            `Review ${path.relative(projectDir, rule)} manually. Use parseManifestDocument() for the JSON import.`,
          );
        }
      }
      const before = fs.readFileSync(fixture, 'utf8');
      let document: MigrationFixtureDocument;
      try {
        document = JSON.parse(before);
      } catch {
        throw new Error(
          `Invalid JSON in ${path.relative(projectDir, fixture)}.`,
        );
      }
      if (
        !Array.isArray(document?.cases) ||
        document.cases.some((item) => !item?.name)
      ) {
        throw new Error(
          `Expected named cases in ${path.relative(projectDir, fixture)}.`,
        );
      }
      const diff = createMigrationDiff(state, block, version, target);
      const generated = createEdgeFixtureDocument(
        projectDir,
        block,
        version,
        target,
        diff,
      );
      const { reviewed, metadata, conversions } = readFixtureDecisions(
        projectDir,
        block,
        generated,
        diff,
      );
      const { additions, review: gaps } = inspectFixtureAssertions(
        document.cases,
        generated.cases,
        diff,
        readRuleAssertionSources(projectDir, block, version, metadata),
        reviewed,
        conversions,
      );
      for (const gap of gaps) {
        review.push(
          `Review ${path.relative(projectDir, fixture)} manually. ${gap}.`,
        );
      }
      if (additions.length > 0) {
        const after = appendCases(before, additions);
        if (after) {
          changes.push({ after, before, file: fixture });
        } else {
          review.push(
            `Review the cases array in ${path.relative(projectDir, fixture)} manually.`,
          );
        }
      }
    }
  }

  const patches: Array<{ file: string; patch: string }> = [];
  for (const { file, before, after } of changes) {
    const name = path.relative(projectDir, file).split(path.sep).join('/');
    const patch = createTwoFilesPatch(
      `a/${name}`,
      `b/${name}`,
      before,
      after,
      '',
      '',
      {
        maxEditLength: 2048,
      },
    );
    if (patch) {
      patches.push({ file: name, patch });
      renderLine(patch.replace(/\n$/u, ''));
    } else {
      review.push(`Review ${name} manually. The proposed diff is too large.`);
    }
  }
  for (const message of review) renderLine(message);
  if (!changes.length && !review.length) renderLine('No legacy changes found.');
  renderLine('Preview only. No files were written.');
  if (changes.length) {
    renderLine(
      'Review the patch. After applying it, run migrate scaffold --all, migrate doctor --all and migrate verify --all.',
    );
  }
  return { patches, review };
}
