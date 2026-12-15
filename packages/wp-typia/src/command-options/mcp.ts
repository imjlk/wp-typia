import { MIGRATE_OPTION_METADATA } from './migrate';
import type { CommandOptionMetadataMap } from './types';

/**
 * Shared `wp-typia mcp` option metadata.
 */
export const MCP_OPTION_METADATA = {
  'from-migration-version': MIGRATE_OPTION_METADATA['from-migration-version'],
  'output-dir': {
    description: 'Output directory for generated MCP metadata.',
    type: 'string',
  },
  root: {
    description: 'Trusted workspace folder for mcp serve. Defaults to the current directory.',
    type: 'string',
  },
  'to-migration-version': MIGRATE_OPTION_METADATA['to-migration-version'],
  tool: {
    description: 'Built-in tool to call: migration-plan, migration-diff or migration-scaffold.',
    type: 'string',
  },
} as const satisfies CommandOptionMetadataMap;
