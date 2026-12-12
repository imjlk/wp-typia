#!/usr/bin/env node
import { buildPlaygrounds } from './lib/block-playgrounds.mts';

buildPlaygrounds(process.argv.includes('--all'));
