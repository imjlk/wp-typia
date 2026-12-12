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
          .map(([key, value]) => `${key}: ${value ?? 'missing'}`)
          .join('\n'),
      ),
    );
  }

  blocks.registerBlockType('wp-typia-demo/comparison', {
    apiVersion: 3,
    title: 'Migration comparison',
    category: 'widgets',
    attributes: { before: { type: 'array', default: [] } },
    supports: { html: false, inserter: false },
    edit({ attributes }) {
      const props = blockEditor.useBlockProps();
      const current = data.useSelect(
        (select) =>
          select('core/block-editor')
            .getBlocks()
            .find((block) => block.name === 'wp-typia-e2e/migration-fixture'),
        [],
      );
      if (!current?.isValid) {
        return el(
          'p',
          props,
          'Restore the example block to compare its attributes.',
        );
      }
      const [isVisible, schemaVersion] = attributes.before;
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
