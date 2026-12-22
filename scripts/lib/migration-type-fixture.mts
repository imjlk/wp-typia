import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Keep the save source and all names unchanged. Only the stored scalar type
 * differs: `schemaVersion` changes from a number to a string. The release
 * converts it with the safe `stringFromNumber` conversion, so it needs no
 * review.
 */
export const typeChangeFixture = {
  prepareV2(projectDir: string) {
    const file = path.join(projectDir, 'src/types.ts');
    const previous = fs.readFileSync(file, 'utf8');
    const current = previous.replace(
      /schemaVersion\?: number & tags\.Type<'uint32'> & tags\.Default<1>;/u,
      "schemaVersion?: string & tags.Default<'1'>;",
    );
    assert.notEqual(current, previous);
    fs.writeFileSync(file, current);
  },
  renames: [],
  ruleKey: 'migration-type',
  slug: 'migration-type',
  template: 'basic',
};

/**
 * The old schemas both accept "justify". Give the two direct edges different
 * answers so the editor test can detect a default or the wrong deprecation.
 */
export function reviewDynamicAlignment(
  projectDir: string,
  rulesDir: string,
): void {
  for (const [version, from, alignment] of [
    ['v1', 'isVisible', 'center'],
    ['v2', 'show', 'right'],
  ] as const) {
    const edge = version + '-to-v3';
    const file = path.join(rulesDir, edge + '.ts');
    const rule = fs.readFileSync(file, 'utf8');
    assert.ok(rule.includes(`visible: '${from}',`), file);
    assert.match(rule, /justify: null,/u);
    fs.writeFileSync(
      file,
      rule.replace('justify: null,', `justify: '${alignment}',`),
    );

    const fixture = path.join(
      projectDir,
      'src/migrations/fixtures',
      path.basename(rulesDir),
      edge + '.json',
    );
    const document = JSON.parse(fs.readFileSync(fixture, 'utf8'));
    assert.equal(document.fromVersion, version);
    assert.equal(document.toVersion, 'v3');
    document.cases.push({
      name: 'saved justified paragraph from ' + version,
      input: {
        ...document.cases[0].input,
        alignment: 'justify',
        [from]: false,
      },
      expected: { alignment, visible: false },
    });
    fs.writeFileSync(fixture, JSON.stringify(document, null, '\t') + '\n');
  }
}
