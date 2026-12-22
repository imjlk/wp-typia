import fs from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import {
  CLI_DIAGNOSTIC_CODES,
  createCliDiagnosticCodeError,
} from '../cli/cli-diagnostics.js';

export function invalidSpec(message: string) {
  return createCliDiagnosticCodeError(
    CLI_DIAGNOSTIC_CODES.INVALID_ARGUMENT,
    message,
  );
}

const reserved = new Set([
  ...Object.getOwnPropertyNames(Object.prototype),
  'prototype',
  'id',
  'schemaVersion',
  'metadata',
  'lock',
  'align',
  'anchor',
  'className',
  'style',
  'backgroundColorPreset',
  'fontSize',
  'textColor',
  'gradient',
  'ref',
  'key',
  'children',
  'blockId',
  'ariaLabel',
]);
const slug = z.string().max(80).regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u);
const name = z.string().max(48).regex(/^[a-z][a-zA-Z0-9]*$/u)
  .refine((value) => !reserved.has(value), 'Use a custom attribute name.');
// These strings are shared by the plugin header, JSON and Markdown templates.
const metadata = z.string().trim().min(1).max(160).refine(
  (value) => !/["<>\\{}]|\*\/|\p{Cc}|[\u2028\u2029]/u.test(value),
  'Use one line of plain text without template or comment delimiters.',
);
const label = z.string().trim().min(1).max(80).refine(
  (value) => !/\p{Cc}/u.test(value),
  'Use a single line for the control label.',
);
const field = { name, label: label.optional() };
const length = z.number().int().min(0).max(10_000);
const text = z.strictObject({
  ...field,
  type: z.literal('string'),
  default: z.string().max(10_000),
  control: z.enum(['text', 'textarea', 'url', 'color', 'select']).default(
    'text',
  ),
  minLength: length.optional(),
  maxLength: length.optional(),
  enum: z.array(label).min(2).max(32).optional(),
  linkText: name.optional(),
  heading: z.boolean().optional(),
});
const numeric = z.strictObject({
  ...field,
  type: z.literal('number'),
  default: z.number().finite(),
  control: z.enum(['number', 'range']).default('number'),
  minimum: z.number().finite().optional(),
  maximum: z.number().finite().optional(),
});
const toggle = z.strictObject({
  ...field,
  type: z.literal('boolean'),
  default: z.boolean(),
  control: z.literal('toggle').default('toggle'),
});
const attribute = z.discriminatedUnion('type', [text, numeric, toggle]);

export type BlockSpecField = z.output<typeof attribute>;

function checkField(item: BlockSpecField, fields: readonly BlockSpecField[]) {
  if (item.type === 'number') {
    const { minimum, maximum, control } = item;
    if ((minimum !== undefined && item.default < minimum) ||
        (maximum !== undefined && item.default > maximum)) {
      return 'The default must be within the numeric bounds.';
    }
    if (control === 'range' && (
      minimum === undefined || maximum === undefined || minimum >= maximum ||
      ![minimum, maximum, item.default].every(Number.isSafeInteger)
    )) {
      return 'A range needs increasing integer bounds and an integer default.';
    }
  }
  if (item.type !== 'string') return;
  const validLength = (value: string) =>
    value.length >= (item.minLength ??
      0) &&
      value.length <= (item.maxLength ??
      10_000);
  if (!validLength(item.default)) {
    return 'The default must satisfy minLength and maxLength.';
  }
  if (item.control === 'select') {
    const choices = item.enum;
    if (!choices || !choices.includes(item.default) ||
        new Set(choices).size !== choices.length || !choices.every(validLength)) {
      return 'Provide distinct enum values that satisfy the bounds and include the default.';
    }
  } else if (item.enum) {
    return 'Use the select control with enum.';
  }
  if (item.control === 'color' && !/^#[0-9a-f]{6}$/iu.test(item.default)) {
    return 'Use a six-digit hex color such as #fafafa.';
  }
  if (item.control === 'url' && item.default &&
      (!/^https?:\/\//iu.test(item.default) || !URL.canParse(item.default))) {
    return 'Use an absolute HTTP or HTTPS link or an empty default.';
  }
  if (item.linkText !== undefined) {
    const source = fields.find((candidate) => candidate.name === item.linkText);
    if (item.control !== 'url' || source?.control !== 'text' || source.heading) {
      return 'linkText must name a separate plain text field for this URL.';
    }
  }
  if (item.heading && item.control !== 'text') {
    return 'Use a text control for a heading.';
  }
}

/** Declarative data only. Spec files never contain modules, code or template paths. */
export const blockSpecSchema = z.strictObject({
  version: z.literal(1).default(1),
  slug: slug.optional(),
  namespace: slug.optional(),
  title: metadata.optional(),
  author: metadata.optional(),
  description: metadata.optional(),
  attributes: z.array(attribute).min(1).max(32),
}).superRefine(({ attributes }, ctx) => {
  const names = new Set<string>();
  const links = new Set<string>();
  let background = false;
  attributes.forEach((item, index) => {
    const issue = (message: string) => ctx.addIssue({
      code: 'custom', message, path: ['attributes', index, item.name],
    });
    if (names.has(item.name)) issue('Duplicate attribute name.');
    names.add(item.name);
    if (item.control === 'color') {
      if (background)
        issue('A block can have only one background color control.');
      background = true;
    }
    if (item.type === 'string' && item.linkText) {
      if (links.has(item.linkText))
        issue('Choose a separate label for each link.');
      links.add(item.linkText);
    }
    const message = checkField(item, attributes);
    if (message) issue(message);
  });
});

export type BlockSpecInput = z.input<typeof blockSpecSchema>;

export function parseBlockSpec(input: unknown) {
  const parsed = blockSpecSchema.safeParse(input);
  if (!parsed.success) {
    const issues = parsed.error.issues.slice(0, 8).map(({ path, message }) =>
      (path.join('.') || 'spec') + ': ' + message,
    );
    throw invalidSpec('Invalid block spec. ' + issues.join(' '));
  }
  return parsed.data;
}

export async function readBlockSpec(cwd: string, file: string) {
  const source = path.resolve(cwd, file);
  const stat = await fs.stat(source).catch(() => undefined);
  if (!stat)
    throw invalidSpec(`Cannot read block spec ${file}. Check the file path and permissions.`);
  if (!stat.isFile() || stat.size > 256 * 1024) {
    throw invalidSpec('Pass a JSON file up to 256 KiB to --from-spec.');
  }
  const text = await fs.readFile(source, 'utf8');
  let input: unknown;
  try {
    input = JSON.parse(text.replace(/^\uFEFF/u, ''));
  } catch {
    throw invalidSpec(
      `Invalid JSON in block spec ${file}. Check double quotes and trailing commas.`,
    );
  }
  return parseBlockSpec(input);
}
