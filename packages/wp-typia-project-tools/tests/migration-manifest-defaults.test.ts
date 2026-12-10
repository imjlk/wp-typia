import { describe, expect, test } from 'bun:test';
import type { ManifestAttribute } from '@wp-typia/block-runtime/migration-types';

import { isOmittableManifestAttribute } from '../src/runtime/migration-manifest.js';
import { resolveMigrationAttribute } from '../templates/_shared/migration-ui/common/src/migrations/helpers.js';

function stringAttribute(options: {
  format?: string | null;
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
        format: options.format === undefined ? 'uuid' : options.format,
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

describe('migration helpers for optional objects', () => {
  // `settings?: { label: string }`, where `label` has no default.
  const label = stringAttribute({
    format: null,
    hasDefault: false,
    required: true,
  });
  const settings: ManifestAttribute = {
    ...label,
    ts: {
      ...label.ts,
      kind: 'object',
      properties: { label },
      required: false,
    },
    wp: { ...label.wp, type: 'object' },
  };

  function resolveSettings(
    input: Record<string, unknown>,
    renameMap: Record<string, string> = {},
    transforms: Parameters<typeof resolveMigrationAttribute>[5] = {},
  ): unknown {
    return resolveMigrationAttribute(
      settings,
      'settings',
      'settings',
      input,
      renameMap,
      transforms,
    );
  }

  test('an omitted optional object stays absent', () => {
    // Rebuilding it would give `label` an empty string.
    expect(resolveSettings({})).toBeUndefined();
  });

  test('a stored optional object is migrated', () => {
    expect(resolveSettings({ settings: { label: 'Hi' } })).toEqual({
      label: 'Hi',
    });
  });

  test('a renamed child supplies the object', () => {
    expect(
      resolveSettings({ title: 'Hi' }, { 'settings.label': 'title' }),
    ).toEqual({ label: 'Hi' });
    expect(
      resolveSettings({}, { 'settings.label': 'title' }),
    ).toBeUndefined();
  });

  test('a child transform supplies the object only with a defined value', () => {
    const fromTitle = {
      'settings.label': (_value: unknown, input: Record<string, unknown>) =>
        input.title,
    };
    expect(resolveSettings({ title: 'Hi' }, {}, fromTitle)).toEqual({
      label: 'Hi',
    });
    // A transform that returns undefined must not rebuild `{ label: '' }`.
    expect(resolveSettings({}, {}, fromTitle)).toBeUndefined();
  });
});
