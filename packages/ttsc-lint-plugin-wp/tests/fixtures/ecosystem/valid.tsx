import type { store } from '@wordpress/data';

type Settings = { enabled: boolean };
type Store = typeof store;

/**
 * A WordPress block reader. Use `@deprecated` for an obsolete API.
 *
 * @template T
 * @param {T} value Value to preserve.
 * @return {T} Unchanged value.
 */
export function identity<T>(value: T): T {
  return value;
}

/**
 * @typedef {Object} Controls
 * @property {boolean} enabled Whether the control is enabled.
 * @property {number}  postId  Selected post.
 */

/**
 * @param {Settings} options Block settings.
 * @return {boolean} Whether the block is enabled.
 */
export const read = ({ enabled }: Settings) => enabled;

/**
 * @param {WPBlock} block WordPress block.
 * @param {Store}   data  Data store.
 * @return {ReadonlyArray<WPBlock>} Blocks.
 */
export function blocks(block: unknown, data: Store) {
  void data;
  return [block];
}

/**
 * @param {Object} props      Control props.
 * @param {string} props.name Field name.
 * @return {string} Label.
 */
export function label({ name }: { name: string }) {
  return name;
}

/** @type {Promise<Partial<Controls>[]>} */
export const controls = Promise.resolve([]);
/** @type {import('@wordpress/blocks').BlockInstance} */
export const block = null;
/** @type {HTMLDivElement | null} */
export const element = null;
/** @type {Record<string, { nested: string; active?: boolean }>} */
export const lookup = {};
/** @type {React.ReactNode} */
export const icon = null;

/** @implements {Settings} */
export class Panel implements Settings {
  enabled = true;

  /**
   * @param {number} count Row count.
   * @yield {number} Current row.
   */
  *rows(count: number) {
    for (let i = 0; i < count; i++) yield i;
  }

  /** @return {void} No result. */
  reset() {
    this.enabled = true;
  }
}

export const quoted = '/** @access invalid */';
export const sample = `before ${quoted} /** @access invalid */`;
export const inlineExample = <code>/** @access invalid */</code>;
// /** @access invalid */
