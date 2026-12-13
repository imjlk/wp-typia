import { expect, test } from 'bun:test';
import { inspectFixtureAssertions } from '../src/runtime/migration/migration-fixture-assertions.js';
import type {
  MigrationDiff,
  MigrationFixtureCase,
} from '../src/runtime/migration/migration-types.js';

const diff: MigrationDiff = {
  currentTypeName: 'Example',
  fromVersion: 'v1',
  toVersion: 'v2',
  summary: {
    auto: 1,
    autoItems: [],
    manual: 0,
    manualItems: [],
    renameCandidates: [
      {
        autoApply: true,
        currentPath: 'settings.show',
        legacyPath: 'settings.isVisible',
        reason: 'same type',
        score: 1,
      },
    ],
    transformSuggestions: [],
  },
};

const rename = {
  name: 'rename:settings.isVisible->settings.show',
  input: { settings: { isVisible: false } },
  expected: { 'settings.show': false },
};
const conversion = {
  name: 'transform:schemaVersion->schemaVersion',
  input: { schemaVersion: 2 },
  expected: { schemaVersion: '2' },
};

test('matches typed inputs and assertions within a case, not across unrelated cases', () => {
  const unrelated: MigrationFixtureCase[] = [
    { ...rename, expected: { 'settings.className': '' } },
    { ...conversion, expected: { size: 3 } },
  ];
  const split: MigrationFixtureCase[] = [
    ...unrelated,
    {
      name: 'new values',
      input: {
        settings: { show: false },
        schemaVersion: 'legacy:schemaVersion',
      },
      expected: { ...rename.expected, ...conversion.expected },
    },
  ];
  const plan = inspectFixtureAssertions(split, [rename, conversion], diff);
  expect(plan.additions).toEqual([]);
  expect(plan.review).toHaveLength(2);
  expect(plan.review[0]).toContain('input.settings.isVisible');
  expect(plan.review[0]).toContain('expected["settings.show"]');
  expect(plan.review[1]).toContain('legacy number at input.schemaVersion');
  expect(plan.review[1]).toContain('expected["schemaVersion"]');
});

test('accepts custom case names, nested expected objects, dotted keys and falsy values', () => {
  const examples: NonNullable<MigrationFixtureCase['expected']>[] = [
    { settings: { show: false } },
    { 'settings.show': false },
  ];
  for (const expected of examples) {
    const cases: MigrationFixtureCase[] = [
      { name: 'my notice', input: rename.input, expected },
      {
        name: 'format zero',
        input: { schemaVersion: 0 },
        expected: { schemaVersion: '' },
      },
    ];
    expect(inspectFixtureAssertions(cases, [rename, conversion], diff)).toEqual(
      {
        additions: [],
        review: [],
      },
    );
  }
});

test('requires each added default to be exercised with the target omitted', () => {
  const generated = {
    name: 'default',
    input: {},
    expected: { size: 3, subtitle: '' },
  };
  const cases: MigrationFixtureCase[] = [
    { name: 'default', input: {}, expected: { size: 3 } },
    {
      name: 'supplied',
      input: { subtitle: 'Hello' },
      expected: { subtitle: 'Hello' },
    },
  ];
  const plan = inspectFixtureAssertions(cases, [generated], diff);
  expect(plan.review).toHaveLength(1);
  expect(plan.review[0]).toContain('omit subtitle');
  expect(plan.additions).toEqual([]);
});

test('an additive patch only suggests targets that a custom case did not cover', () => {
  const input = {};
  const original = { name: 'default', input };
  const generated = { ...original, expected: { size: 3, title: 'Welcome' } };
  const custom = {
    name: 'display',
    input,
    expected: { title: 'My custom default' },
  };
  expect(inspectFixtureAssertions([original, custom], [generated], diff)).toEqual(
    {
      additions: [{ name: 'default:expected', input, expected: { size: 3 } }],
      review: [],
    },
  );
});

test('preserves occupied :expected names, skips unassertable examples and avoids redundant patches', () => {
  const original = { name: conversion.name, input: { schemaVersion: 'old' } };
  const reserved = {
    name: conversion.name + ':expected',
    input: {},
    expected: {},
  };
  const plan = inspectFixtureAssertions(
    [original, reserved],
    [conversion],
    diff,
  );
  expect(plan.additions).toEqual([]);
  expect(plan.review).toHaveLength(1);
  const custom = { ...conversion, name: 'my own example' };
  expect(inspectFixtureAssertions([original, custom], [conversion, { input: {}, name: 'union' }], diff)).toEqual(
    {
      additions: [],
      review: [],
    },
  );
});
