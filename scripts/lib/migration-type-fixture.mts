import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

/** Keep the save source and all names unchanged. Only the delimiter value differs. */
export const typeChangeFixture = {
  expectedReview: 'schemaVersion: type-change (number -> string)',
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
  reviewRule(source: string) {
    const reviewed = source.replace(
      /export const transforms: TransformMap = \{[\s\S]*?\};/u,
      [
        'export const transforms: TransformMap = {',
        "  schemaVersion: (value) => String(value ?? '1'),",
        '};',
      ].join('\n'),
    );
    assert.notEqual(reviewed, source);
    return reviewed;
  },
  ruleKey: 'migration-type',
  slug: 'migration-type',
  template: 'basic',
};
