// Editor-only annotation for the Playground draft. The generated block owns
// all parsing, deprecations, attribute updates and serialization.
(() => {
  const { blocks, blockEditor, data, element } = window.wp;
  const el = element.createElement;

  function panel(title, values) {
    return el(
      'div',
      null,
      el('strong', null, title),
      el(
        'code',
        null,
        Object.entries(values)
          .map(
            ([key, value]) => `${key}: ${JSON.stringify(value) ?? 'missing'}`,
          )
          .join('\n'),
      ),
    );
  }

  blocks.registerBlockType('wp-typia-demo/comparison', {
    apiVersion: 3,
    title: 'Migration comparison',
    category: 'widgets',
    attributes: {
      before: { type: 'array', default: [] },
      kind: { type: 'string', default: 'rename' },
    },
    supports: { html: false, inserter: false },
    edit({ attributes }) {
      const props = blockEditor.useBlockProps();
      const all = data.useSelect(
        (select) => select('core/block-editor').getBlocks(),
        [],
      );
      const { kind, before } = attributes;
      const slug = kind === 'rename' ? 'fixture' : kind;
      const matches = all.filter(
        (block) => block.name === 'wp-typia-e2e/migration-' + slug,
      );
      const [current, second] = matches;
      if (!current?.isValid || (kind === 'dynamic' && !second?.isValid)) {
        return el(
          'p',
          props,
          'Restore the example block to compare its attributes.',
        );
      }
      if (kind === 'type') {
        return el(
          'div',
          props,
          panel('Saved in v1', { schemaVersion: before[0] }),
          panel('Live in v2', {
            schemaVersion: current.attributes.schemaVersion,
          }),
        );
      }
      if (kind === 'dynamic') {
        return el(
          'div',
          props,
          panel('Original comments', {
            'v1 · isVisible': before[0],
            'v2 · show': before[1],
          }),
          panel('Live in v3', {
            'First · visible': current.attributes.visible,
            'Second · visible': second.attributes.visible,
          }),
        );
      }
      const [isVisible, schemaVersion] = before;
      const { show, schemaRevision } = current.attributes;
      return el(
        'div',
        props,
        panel('Saved in v1', { isVisible, schemaVersion }),
        panel('Live in v2', { show, schemaRevision }),
      );
    },
    save: () => null,
  });
})();
