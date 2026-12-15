import { readOptionalStrictStringFlag } from '../cli-string-flags';
import { PLAYGROUND_OPTION_METADATA } from '../command-options/playground';
import type { PortableCliDispatchContext } from '../portable-cli/types';
import { withStructuredOutputNotices } from '../structured-output-notices';
import {
  blockName,
  invalidPreview,
  readPluginZip,
  writePreviewBundle,
} from './playground-archive';

const playground = 'https://playground.wordpress.net/';

export type PlaygroundOptions = {
  block?: string;
  blueprintUrl?: string;
  embed?: boolean;
  pluginUrl?: string;
  pluginZip?: string;
};

function hosted(input: string) {
  const url = URL.canParse(input) ? new URL(input) : null;
  if (!url || url.protocol !== 'https:' || url.username || url.password || url.hash) {
    return invalidPreview(
      'Use a public HTTPS URL without credentials or a fragment.',
    );
  }
  return url.href;
}

type PluginResource =
  | { resource: 'bundled'; path: string }
  | { resource: 'url'; url: string };

function pluginBlueprint(pluginData: PluginResource, block?: string) {
  // Let Gutenberg instantiate the current block with its actual defaults. A
  // hand-written self-closing comment can invalidate static save markup.
  if (block !== undefined && !blockName.test(block)) {
    return invalidPreview(
      'Use a registered block name such as studio/promo-banner.',
    );
  }
  const landingPage = '/wp-admin/post-new.php' + (block ? '?wp-typia-preview=1' : '');
  const steps = [
    { step: 'installPlugin', pluginData, options: { activate: true } },
    ...(block ? [{
      step: 'writeFile',
      path: '/wordpress/wp-content/mu-plugins/wp-typia-preview.php',
      data: `<?php
add_action( 'load-post-new.php', static function () {
    if ( isset( $_GET['wp-typia-preview'] ) ) {
        get_post_type_object( 'post' )->template = array( array( '${block}' ) );
    }
} );`,
    }] : []),
  ];
  return {
    $schema: 'https://playground.wordpress.net/blueprint-schema.json',
    login: true,
    landingPage,
    steps,
  };
}

function previewLink(blueprint: object) {
  const fragment = encodeURIComponent(JSON.stringify(blueprint))
    .replace(/[!'()*]/g, (char) => '%' + char.charCodeAt(0).toString(16).toUpperCase());
  return playground + '#' + fragment;
}

export async function createPlaygroundPreview(cwd: string, options: PlaygroundOptions) {
  const { block, blueprintUrl, pluginUrl, pluginZip, embed } = options;
  if (blueprintUrl !== undefined) {
    if (block !== undefined || pluginUrl !== undefined || pluginZip !== undefined || embed) {
      invalidPreview(
        'Use --blueprint-url alone. The hosted Blueprint already defines the preview.',
      );
    }
    const url = new URL(playground);
    url.searchParams.set('blueprint-url', hosted(blueprintUrl));
    return { mode: 'blueprint', url: url.href } as const;
  }
  if (pluginUrl !== undefined) {
    if (pluginZip !== undefined || embed) {
      invalidPreview('Choose a hosted plugin URL or a local ZIP.');
    }
    const blueprint = pluginBlueprint(
      { resource: 'url', url: hosted(pluginUrl) },
      block,
    );
    return { mode: 'plugin', block, url: previewLink(blueprint) } as const;
  }
  const archive = await readPluginZip(cwd, pluginZip);
  const blocks = archive.blocks;
  const selected = block ?? (blocks.length === 1 ? blocks[0] : undefined);
  if (block !== undefined && !blocks.includes(block)) {
    invalidPreview('Choose a top-level block from the plugin ZIP. Available blocks: ' +
      (blocks.join(', ') || 'none') + '. Omit --block to start in an empty editor.');
  }
  const metadata = { block: selected, blocks, pluginZip: archive.file };
  if (embed) {
    if (archive.bytes.length > 64 * 1024) {
      invalidPreview(
        'Embedded links support plugin ZIPs up to 64 KiB. Omit --embed to create a bundle.',
      );
    }
    const url = 'data:application/zip;base64,' + archive.bytes.toString('base64');
    return {
      ...metadata,
      mode: 'embedded',
      warning: 'Anyone with this link can read every file in the packaged plugin. Review the ZIP before sharing.',
      url: previewLink(pluginBlueprint({ resource: 'url', url }, selected)),
    } as const;
  }
  const blueprint = pluginBlueprint(
    { resource: 'bundled', path: '/plugin.zip' },
    selected,
  );
  const bundle = await writePreviewBundle(cwd, archive, blueprint);
  return {
    ...metadata,
    mode: 'bundle',
    bundle,
    localCommand: 'npx @wp-playground/cli@3.1.68 server --blueprint=./' + bundle + ' --login',
    landingPage: blueprint.landingPage,
    warning: 'The bundle contains the entire plugin ZIP. Review it before sharing. No files were uploaded.',
  } as const;
}

export async function dispatchPlaygroundCommand({
  cwd, mergedFlags: flags, positionals, printLine, warnLine, structuredNotices,
}: PortableCliDispatchContext) {
  if (positionals.length > 1) invalidPreview('Run wp-typia playground --help for available options.');
  const allowed = new Set([
    'format',
    ...Object.keys(PLAYGROUND_OPTION_METADATA),
  ]);
  for (const flag of Object.keys(flags)) {
    if (flags[flag] !== undefined && !allowed.has(flag)) {
      invalidPreview(
        'Unsupported option --' + flag + '. Run wp-typia playground --help.',
      );
    }
  }
  const data = await createPlaygroundPreview(cwd, {
    block: readOptionalStrictStringFlag(flags, 'block'),
    blueprintUrl: readOptionalStrictStringFlag(flags, 'blueprint-url'),
    embed: flags.embed === true,
    pluginUrl: readOptionalStrictStringFlag(flags, 'plugin-url'),
    pluginZip: readOptionalStrictStringFlag(flags, 'plugin-zip'),
  });
  if (flags.format === 'json') {
    printLine(
      JSON.stringify(
        withStructuredOutputNotices({ ok: true, data }, structuredNotices),
      ),
    );
    return;
  }
  if ('warning' in data) warnLine(data.warning);
  if (data.mode !== 'bundle') {
    printLine(data.url);
    return;
  }
  printLine('Playground bundle: ' + data.bundle);
  if (!data.block && data.blocks.length > 1) {
    printLine(
      'Use --block to start with one of these blocks: ' + data.blocks.join(', '),
    );
  }
  printLine(data.localCommand);
  printLine('Open ' + data.landingPage + ' on the local site.');
  printLine(
    'For a hosted bundle, run wp-typia playground --blueprint-url <public-https-url>.',
  );
}
