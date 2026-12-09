import { describe, expect, test } from 'bun:test';
import type { ManifestAttribute } from '@wp-typia/block-runtime/migration-types';

import { isOmittableManifestAttribute } from '../src/runtime/migration-manifest.js';

function stringAttribute(options: {
  hasDefault: boolean;
  required: boolean;
}): ManifestAttribute {
  return {
    ts: {
      items: null,
      kind: 'string',
      properties: null,
      required: options.required,
      union: null,
    },
    typia: {
      constraints: {
        exclusiveMaximum: null,
        exclusiveMinimum: null,
        format: 'uuid',
        maxItems: null,
        maxLength: null,
        maximum: null,
        minItems: null,
        minLength: null,
        minimum: null,
        multipleOf: null,
        pattern: null,
        typeTag: null,
      },
      defaultValue: options.hasDefault ? '' : null,
      hasDefault: options.hasDefault,
    },
    wp: {
      defaultValue: options.hasDefault ? '' : null,
      enum: null,
      hasDefault: options.hasDefault,
      type: 'string',
    },
  } as ManifestAttribute;
}

describe('migration fixture defaults', () => {
  test('an optional attribute without a default is left out', () => {
    // An empty string would fail the `uuid` format of an optional `id`.
    const attribute = stringAttribute({ hasDefault: false, required: false });
    expect(isOmittableManifestAttribute(attribute)).toBe(true);
  });

  test('a required attribute or one with a default is kept', () => {
    const required = stringAttribute({ hasDefault: false, required: true });
    const withDefault = stringAttribute({ hasDefault: true, required: false });
    expect(isOmittableManifestAttribute(required)).toBe(false);
    expect(isOmittableManifestAttribute(withDefault)).toBe(false);
  });
});
