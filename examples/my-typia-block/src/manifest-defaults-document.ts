import rawCurrentManifest from '../typia.manifest.json' with { type: 'json' };
import { defineManifestDefaultsDocument } from '@wp-typia/block-runtime/defaults';

const currentManifest = defineManifestDefaultsDocument( rawCurrentManifest );

export default currentManifest;
