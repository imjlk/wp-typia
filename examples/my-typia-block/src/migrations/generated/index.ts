import registry0 from './registry';
import { deprecated as deprecated0 } from './deprecated';
import { validators as validators0 } from '../../validators';

export const migrationBlocks = [
  {
    key: 'default',
    blockName: 'create-block/my-typia-block',
    registry: registry0,
    deprecated: deprecated0,
    validators: validators0,
    legacyMigrationVersions: [],
  },
] as const;

export default migrationBlocks;
