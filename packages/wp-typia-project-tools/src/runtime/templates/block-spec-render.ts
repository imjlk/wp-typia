import { quoteTypeScriptString as quote } from '../shared/ts-string-literals.js';
import { buildAttributesFromSpecs } from './built-in-block-attribute-emitters.js';
import { buildBasicAttributes } from './built-in-block-attribute-specs.js';
import { parseBlockSpec, type BlockSpecField } from './block-spec-input.js';
import type { ScaffoldTemplateVariables } from './scaffold.js';

function bounds(field: BlockSpecField) {
  if (field.type === 'number') {
    return { minimum: field.minimum, maximum: field.maximum };
  }
  if (field.type === 'string') {
    return { minLength: field.minLength, maxLength: field.maxLength };
  }
  return {};
}

/** Use the same attribute definitions for the starter metadata and types. */
export function specAttributes(input: readonly BlockSpecField[]) {
  const { attributes } = parseBlockSpec({ attributes: input });
  const fields = attributes.map((field) => {
    const value = field.default;
    const choices = field.type === 'string' ? field.enum : undefined;
    const base = choices
      ? '(' + choices.map(quote).join(' | ') + ')'
      : field.type;
    const tags = [base];
    const constraints: Record<string, number> = {};
    for (const [name, limit] of Object.entries(bounds(field))) {
      if (limit === undefined) continue;
      constraints[name] = limit;
      tags.push(
        'tags.' + name[0].toUpperCase() + name.slice(1) + '<' + limit + '>',
      );
    }
    const literal = typeof value === 'string' ? quote(value) : String(value);
    tags.push('tags.Default<' + literal + '>');
    return {
      attributeType: field.type,
      constraints,
      defaultValue: value,
      enumValues: choices,
      name: field.name,
      optional: false,
      typeExpression: tags.join(' & '),
    };
  });
  return [
    ...buildAttributesFromSpecs(fields, undefined),
    ...buildBasicAttributes().filter(({ name }) => name === 'id' || name === 'schemaVersion'),
  ];
}

function component(field: BlockSpecField) {
  switch (field.control) {
    case 'color':
      return 'ColorPicker';
    case 'textarea':
      return 'TextareaControl';
    case 'select':
      return 'SelectControl';
    case 'range':
      return 'RangeControl';
    case 'toggle':
      return 'ToggleControl';
    default:
      return 'TextControl';
  }
}

function label(field: BlockSpecField) {
  return field.label ?? field.name.replace(/([a-z])([A-Z])/gu, '$1 $2')
    .replace(/^./u, (letter) => letter.toUpperCase());
}

function renderControl(field: BlockSpecField, domain: string) {
  const name = field.name;
  if (field.control === 'color') {
    return [
      '          <fieldset>',
      '            <legend>{__(' + quote(label(field)) + ', ' + quote(domain) + ')}</legend>',
      '            <ColorPicker',
      '              color={attributes.' + name + '}',
      '              onChange={(value) => {',
      '                setAttributes({ ' + name + ': value });',
      '              }}',
      '            />',
      '          </fieldset>',
    ];
  }
  const lines = [
    '          <' + component(field),
    '            label={__(' + quote(label(field)) + ', ' + quote(domain) + ')}',
  ];
  if (field.control === 'toggle') {
    lines.push('            checked={attributes.' + name + '}');
  } else {
    lines.push('            value={attributes.' + name + '}');
  }
  if (['number', 'url'].includes(field.control)) {
    lines.push('            type="' + field.control + '"');
  }
  if (field.type === 'number') {
    if (field.minimum !== undefined)
      lines.push('            min={' + field.minimum + '}');
    if (field.maximum !== undefined)
      lines.push('            max={' + field.maximum + '}');
  }
  if (field.type === 'string' && field.maxLength !== undefined &&
      ['textarea', 'text', 'url'].includes(field.control)) {
    lines.push('            maxLength={' + field.maxLength + '}');
  }
  if (field.control === 'select') {
    lines.push(
      '            options={[',
      ...(field.enum ?? []).map((item) => '              { label: ' + quote(item) + ', value: ' + quote(item) + ' },'),
      '            ]}',
      '            onChange={(value) => {',
      '              switch (value) {',
      ...(field.enum ?? []).map((item) => '                case ' + quote(item) + ':'),
      '                  setAttributes({ ' + name + ': value });',
      '                  break;',
      '              }',
      '            }}',
    );
  } else if (field.type === 'number') {
    lines.push(
      '            onChange={(value) => {',
      '              const next = Number(value);',
      '              if (Number.isFinite(next)) {',
      '                setAttributes({ ' + name + ': next });',
      '              }',
      '            }}',
    );
  } else {
    lines.push(
      '            onChange={(value) => {',
      '              setAttributes({ ' + name + ': value });',
      '            }}',
    );
  }
  lines.push('          />');
  return lines;
}

function markup(fields: readonly BlockSpecField[], editing: boolean) {
  const labels = new Set(
    fields.flatMap((field) =>
      field.type === 'string' && field.linkText ? [field.linkText] : [],
    ),
  );
  const lines: string[] = [];
  for (const field of fields) {
    const name = field.name;
    if (labels.has(name) || field.control === 'color') continue;
    const prop = 'attributes.' + name;
    if (field.control === 'url') {
      const text = field.linkText ? 'attributes.' + field.linkText : prop;
      if (editing) {
        lines.push('<p>{' + text + '}</p>');
      } else {
        lines.push(
          '{isWebLink(' + prop + ') ? (',
          '  <a href={' + prop + '}>{' + text + ' || ' + prop + '}</a>',
          ') : (',
          '  <span>{' + (field.linkText ? text : "''") + '}</span>',
          ')}',
        );
      }
    } else if (field.type === 'boolean') {
      lines.push(
        '{' + prop + ' && <span>{' + quote(label(field)) + '}</span>}',
      );
    } else {
      const tag = field.type === 'string' && field.heading ? 'h2' : 'p';
      lines.push('<' + tag + '>{' + prop + '}</' + tag + '>');
    }
  }
  return lines;
}

function props(fields: readonly BlockSpecField[], editing: boolean) {
  const color = fields.find((field) => field.control === 'color');
  const hook = editing ? 'useBlockProps' : 'useBlockProps.save';
  if (!color) return ['  const blockProps = ' + hook + '();'];
  return [
    '  const color = attributes.' + color.name + ';',
    '  const blockProps = ' + hook + '({',
    '    style: /^#[0-9a-f]{6}$/i.test(color)',
    '      ? { backgroundColor: color }',
    '      : undefined,',
    '  });',
  ];
}

export function specSources(
  input: readonly BlockSpecField[],
  variables: ScaffoldTemplateVariables,
) {
  const { attributes: fields } = parseBlockSpec({ attributes: input });
  const type = variables.pascalCase + 'Attributes';
  const typeImport = 'import type { ' + type + " } from './types';";
  const validate = 'validate' + type;
  const components = [...new Set(fields.map(component))];
  const edit = [
    "import type { BlockEditProps } from '@wp-typia/block-types/blocks/registration';",
    "import { InspectorControls, useBlockProps } from '@wordpress/block-editor';",
    'import {',
    ...['Notice', 'PanelBody', ...components].sort().map((item) => '  ' + item + ','),
    "} from '@wordpress/components';",
    "import { __ } from '@wordpress/i18n';",
    "import { useTypiaValidation } from './hooks';",
    typeImport,
    'import { ' + validate + " } from './validators';",
    '',
    'type EditProps = BlockEditProps<' + type + '>;',
    '',
    'export default function Edit({ attributes, setAttributes }: EditProps) {',
    ...props(fields, true),
    '  const { errorMessages, isValid } = useTypiaValidation(',
    '    attributes,',
    '    ' + validate + ',',
    '  );',
    '',
    '  return (',
    '    <>',
    '      <InspectorControls>',
    "        <PanelBody title={__('Settings', " + quote(variables.textDomain) + ')}>',
    ...fields.flatMap((field) => renderControl(field, variables.textDomain)),
    '        </PanelBody>',
    '      </InspectorControls>',
    '      <div {...blockProps}>',
    ...markup(fields, true).map((line) => '        ' + line),
    '        {!isValid && (',
    '          <Notice status="error" isDismissible={false}>',
    "            {errorMessages.join(' ')}",
    '          </Notice>',
    '        )}',
    '      </div>',
    '    </>',
    '  );',
    '}',
    '',
  ].join('\n');

  // Keep the saved markup and its link check self-contained. A v1 snapshot
  // must continue to render the original post after the live editor changes.
  const save = [
    "import { useBlockProps } from '@wordpress/block-editor';",
    typeImport,
    '',
    'interface SaveProps {',
    '  attributes: ' + type + ';',
    '}',
    '',
    ...(fields.some((field) => field.control === 'url') ? [
      'function isWebLink(value: unknown): value is string {',
      "  if (typeof value !== 'string' || !/^https?:\\/\\//i.test(value)) {",
      '    return false;',
      '  }',
      '  try {',
      '    return Boolean(new URL(value).hostname);',
      '  } catch {',
      '    return false;',
      '  }',
      '}',
      '',
    ] : []),
    'export default function Save({ attributes }: SaveProps) {',
    ...props(fields, false),
    '  return (',
    '    <div {...blockProps}>',
    ...markup(fields, false).map((line) => '      ' + line),
    '    </div>',
    '  );',
    '}',
    '',
  ].join('\n');
  return { edit, save };
}
