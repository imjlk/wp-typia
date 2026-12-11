import rawCurrentManifest from '../typia.manifest.json' with { type: 'json' };
import { defineManifestDocument } from '@wp-typia/block-runtime/editor';

const currentManifest = defineManifestDocument( rawCurrentManifest );

export default currentManifest;
