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
