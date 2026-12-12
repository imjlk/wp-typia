import { describe, expect, test } from 'bun:test';
import type { ManifestAttribute } from '@wp-typia/block-runtime/migration-types';

import {
  defaultValueForManifestAttribute,
  fixtureInputForManifestAttribute,
  isOmittableManifestAttribute,
} from '../src/runtime/migration-manifest.js';
import { createDistinctFixtureValue } from '../src/runtime/migration/migration-fixtures.js';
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
  test('formatted samples are only used for fixture input', () => {
    const attribute = stringAttribute({ hasDefault: false, required: true });
    const uuid = '00000000-0000-4000-8000-000000000000';
    expect(fixtureInputForManifestAttribute(attribute)).toBe(uuid);
    expect(defaultValueForManifestAttribute(attribute)).toBe('');
    expect(createDistinctFixtureValue(attribute, undefined)).toBe(uuid);
    expect(createDistinctFixtureValue(attribute, uuid)).toBeUndefined();
    attribute.typia.constraints.maxLength = 5;
    expect(createDistinctFixtureValue(attribute, undefined)).toBeUndefined();
  });

  test('declared defaults and enums take precedence over formatted samples', () => {
    const attribute = stringAttribute({ format: 'email', hasDefault: false, required: true });
    attribute.wp.enum = ['owner@example.org'];
    expect(fixtureInputForManifestAttribute(attribute)).toBe('owner@example.org');
    attribute.wp.hasDefault = true;
    attribute.wp.defaultValue = 'writer@example.org';
    expect(fixtureInputForManifestAttribute(attribute)).toBe('writer@example.org');
  });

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

  test('a child transform runs once', () => {
    let calls = 0;
    const once = {
      'settings.label': () => {
        calls += 1;
        return calls === 1 ? 'Hi' : undefined;
      },
    };
    expect(resolveSettings({}, {}, once)).toEqual({ label: 'Hi' });
    expect(calls).toBe(1);
  });

  test('a transform of an unselected union branch does not run', () => {
    // `settings?: { choice?: { kind: 'a'; label: string } }`
    const kind = stringAttribute({
      format: null,
      hasDefault: false,
      required: true,
    });
    const branchA: ManifestAttribute = {
      ...kind,
      ts: { ...kind.ts, kind: 'object', properties: { kind, label: kind } },
      wp: { ...kind.wp, type: 'object' },
    };
    const choice: ManifestAttribute = {
      ...kind,
      ts: {
        ...kind.ts,
        kind: 'union',
        required: false,
        union: { branches: { a: branchA }, discriminator: 'kind' },
      },
      wp: { ...kind.wp, type: 'object' },
    };
    const withChoice: ManifestAttribute = {
      ...settings,
      ts: { ...settings.ts, properties: { choice } },
    };
    const trim = {
      'settings.choice.a.label': (value: unknown) => (value as string).trim(),
    };
    expect(
      resolveMigrationAttribute(
        withChoice,
        'settings',
        'settings',
        {},
        {},
        trim,
      ),
    ).toBeUndefined();
    expect(
      resolveMigrationAttribute(
        withChoice,
        'settings',
        'settings',
        { settings: { choice: { kind: 'a', label: ' Hi ' } } },
        {},
        trim,
      ),
    ).toEqual({ choice: { kind: 'a', label: 'Hi' } });
  });
});
