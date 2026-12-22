import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';

import { isPlainObject } from '../shared/object-utils.js';
import { quoteTypeScriptString } from '../shared/ts-string-literals.js';
import { discoverMigrationEntries } from './migration-project.js';
import {
  collectSchemaAttributeNames,
  storedType,
} from './migration-render-generated.js';
import { readJson } from './migration-utils.js';
import type {
  JsonObject,
  ManifestDocument,
  MigrationEntry,
  MigrationFixtureDocument,
  MigrationProjectState,
  RenderLine,
  ResolvedMigrationBlockTarget,
} from './migration-types.js';

interface Contract {
  metadata: Record<string, unknown>;
  manifest: ManifestDocument;
}

// isEligible sees saved comment attributes, not hydrated values. Source
// attributes come from HTML, and WordPress normally omits default values.
function savedFields(input: JsonObject, metadata: Record<string, unknown>) {
  const attrs = metadata.attributes;
  return Object.fromEntries(Object.entries(input).filter(([name, value]) => {
    const field = isPlainObject(attrs) ? attrs[name] : null;
    return isPlainObject(field) && !field.source && field.role !== 'local' &&
      !isDeepStrictEqual(field.default, value);
  }));
}

function accepts(
  contract: Contract,
  fields: Record<string, unknown>,
  schema: Set<string>,
) {
  const { metadata, manifest } = contract;
  const attrs = metadata.attributes;
  return Object.entries(fields).every(([name, value]) => {
    if (!schema.has(name)) return true;
    if (
      !isPlainObject(attrs) || !Object.prototype.hasOwnProperty.call(attrs, name)
    )
      return false;
    const type = storedType(metadata, manifest, name);
    return !type || typeof value === type;
  });
}

/**
 * Exercise the actual generated callbacks with the local project compiler.
 * A Node process cannot mount the editor or decide whether a particular
 * HTML string validates. Skip save imports and unselected rule modules.
 */
export function verifyDeprecations(
  state: MigrationProjectState,
  block: ResolvedMigrationBlockTarget,
  selected: MigrationEntry[],
  compiler: string,
  renderLine: RenderLine,
  captureScriptOutput = false,
) {
  const entries = discoverMigrationEntries(state)
    .filter((entry) => entry.block.key === block.key);
  const dir = path.resolve(selected[0].generatedDir);
  const file = path.join(dir, 'deprecated.ts');
  const refresh = 'Run `wp-typia migrate scaffold --all` and check the generated deprecations.';
  if (!fs.existsSync(file)) throw new Error(`Missing ${file}. ${refresh}`);
  let source = fs.readFileSync(file, 'utf8');
  const current = {
    metadata: block.currentBlockJson,
    manifest: block.currentManifest,
  };
  const active = new Set(selected.map((entry) => entry.fromVersion));
  const versions = entries.map((entry, index): Contract => {
    const save = `import save${index} from ${quoteTypeScriptString(entry.saveImport)};`;
    const module = quoteTypeScriptString(entry.ruleImport);
    const rule = `import * as rule${index} from ${module};`;
    if (!source.includes(save) || !source.includes(rule)) {
      throw new Error(`Unexpected imports in ${file}. ${refresh}`);
    }
    source = source.replace(save, `const save${index} = () => null;`);
    if (!active.has(entry.fromVersion)) {
      // Compare all eligibility callbacks without running other rule modules.
      source = source.replace(
        rule,
        `const rule${index} = {} as typeof import(${module});`,
      );
    }
    return {
      metadata: readJson(path.resolve(dir, entry.blockJsonImport)),
      manifest: readJson(path.resolve(dir, entry.manifestImport)),
    };
  });
  const schema = new Set(
    collectSchemaAttributeNames(
      current.metadata,
      versions.map((item) => item.metadata),
    ),
  );
  const probes = selected.flatMap((entry) => {
    const index = entries.findIndex((item) => item.fromVersion === entry.fromVersion);
    const fixture = readJson<MigrationFixtureDocument>(
      path.resolve(dir, entry.fixtureImport),
    );
    return fixture.cases.map(({ name, input }) => {
      const saved = savedFields(input, versions[index].metadata);
      // Only require a particular entry when saved data identifies it
      // uniquely. Markup or InnerBlocks can still distinguish other cases.
      const unique = !accepts(current, saved, schema) &&
        versions.filter((item) => accepts(item, saved, schema)).length === 1 &&
        accepts(versions[index], saved, schema);
      return { label: entry.fromVersion + ' ' + name, index, input, saved, unique };
    });
  });
  const indexes = entries.map((_, index) => index);
  const rules = entries.map((entry, index) =>
    active.has(entry.fromVersion) ? `rule${index}.migrate` : 'undefined',
  );
  const blocks = indexes.map((index) => 'block' + index);
  const marker = 'wp-typia:deprecations:' + randomUUID();
  const script = `${source}

import { deepStrictEqual, ok } from 'node:assert';

{
type Attributes = Record<string, unknown>;
type Deprecation = {
  attributes?: unknown;
  apiVersion?: number;
  supports?: unknown;
  isEligible?: (attrs: Attributes) => boolean;
  migrate: (attrs: Attributes, inner: unknown[]) => Attributes | [Attributes, unknown[]];
};
const wrappers = deprecated as unknown as Deprecation[];
const rules = [${rules.join(', ')}];
const blocks: Partial<Deprecation>[] = [${blocks.join(', ')}];
const probes: Array<{
  label: string;
  index: number;
  input: Attributes;
  saved: Attributes;
  unique: boolean;
}> = JSON.parse(${quoteTypeScriptString(JSON.stringify(probes))});

deepStrictEqual(wrappers.length, rules.length, 'Unexpected deprecation count');
for (const { label, index, input, saved, unique } of probes) {
  const entry = wrappers[index]!;
  const metadata = blocks[index]!;
  deepStrictEqual(entry.attributes, metadata.attributes ?? {}, label + ' attributes');
  deepStrictEqual(entry.supports, metadata.supports, label + ' supports');
  deepStrictEqual(entry.apiVersion, metadata.apiVersion, label + ' apiVersion');
  const selected = wrappers.flatMap((item, i) =>
    item.isEligible?.(saved) ? [i] : [],
  );
  ok(selected.length <= 1, label + ' selected multiple deprecations');
  if (unique) {
    deepStrictEqual(selected, [index], label + ' isEligible');
  }

  const sample = { lock: { move: true }, ...input };
  const expected = rules[index]!(structuredClone(sample));
  const migrated = entry.migrate(structuredClone(sample), []);
  const attrs = Array.isArray(migrated) ? migrated[0] : migrated;
  deepStrictEqual(attrs.lock, sample.lock, label + ' lost the block lock');
  for (const [name, value] of Object.entries(expected)) {
    deepStrictEqual(attrs[name], value, label + ' migrate ' + name);
  }
  ok(!wrappers.some((item) => item.isEligible?.(attrs)), label + ' matched a current block');
}
process.stdout.write(${quoteTypeScriptString(marker)});
}
`;
  // Keep relative imports intact and never replace an existing project file.
  const runner = path.join(dir, 'verify-deprecations-' + randomUUID() + '.ts');
  fs.writeFileSync(runner, script, { flag: 'wx', mode: 0o600 });
  try {
    const result = spawnSync(compiler, [runner], {
      cwd: state.projectDir,
      shell: process.platform === 'win32',
      encoding: 'utf8',
      stdio: ['inherit', 'pipe', captureScriptOutput ? 'pipe' : 'inherit'],
    });
    if (result.error) throw result.error;
    const output = result.stdout.replace(marker, '').trim();
    if (output) renderLine(output);
    const detail = result.stderr?.trim().slice(-4096);
    if (result.status !== 0) {
      throw new Error([
        'Deprecation verification failed for ' + block.blockName, detail,
      ].filter(Boolean).join('\n'));
    }
    if (detail) renderLine(`WARN Deprecations ${block.blockName}: ${detail}`);
    if (!result.stdout.includes(marker)) {
      throw new Error(
        'ttsx exited without completing the deprecation checks. Check the local compiler and tsconfig.',
      );
    }
  } finally {
    fs.unlinkSync(runner);
  }
  const unique = probes.filter((probe) => probe.unique).length;
  renderLine(
    `Verified deprecations for ${block.blockName}: ${probes.length} migration case(s), ${unique} uniquely identifiable saved case(s). Check saved HTML in WordPress.`,
  );
}
