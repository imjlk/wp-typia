import type { CommandOptionMetadataMap } from './types';

export const PLAYGROUND_OPTION_METADATA = {
  block: {
    description: 'Insert this registered block in the new post, e.g. studio/promo-banner.',
    short: 'b',
    type: 'string',
  },
  'blueprint-url': {
    description: 'Create a link to an existing HTTPS Blueprint bundle.',
    type: 'string',
  },
  embed: {
    argumentKind: 'flag',
    requireBareFlag: true,
    description: 'Include the entire plugin ZIP in the link (up to 64 KiB).',
    type: 'boolean',
  },
  'plugin-url': {
    description: 'Create a link that installs an existing HTTPS plugin ZIP.',
    type: 'string',
  },
  'plugin-zip': {
    description: 'Local plugin ZIP in the project folder. Defaults to the package name plus .zip, as wp-scripts plugin-zip writes it.',
    type: 'string',
  },
} as const satisfies CommandOptionMetadataMap;
