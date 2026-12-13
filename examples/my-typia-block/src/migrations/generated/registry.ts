import rawCurrentManifest from '../../manifest-document';
import type {
  ManifestDocument,
  MigrationRiskSummary,
} from '@wp-typia/block-runtime/migration-types';
import type { MyTypiaBlockAttributes } from '../../types';
import { parseManifestDocument } from '@wp-typia/block-runtime/editor';

interface MigrationRegistryEntry {
  fromMigrationVersion: string;
  manifest: ManifestDocument;
  riskSummary: MigrationRiskSummary;
  rule: {
    migrate: (input: Record<string, unknown>) => MyTypiaBlockAttributes;
    unresolved?: readonly string[];
  };
}

export const migrationRegistry: {
  currentMigrationVersion: string;
  currentManifest: ManifestDocument;
  entries: MigrationRegistryEntry[];
} = {
  currentMigrationVersion: 'v1',
  currentManifest: parseManifestDocument<ManifestDocument>(rawCurrentManifest),
  entries: [],
};

export default migrationRegistry;
