#!/usr/bin/env node

import { smokePublishedMigration } from './lib/migration-smoke.mts';

smokePublishedMigration(process.argv.slice(2));
