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

/**
 * @see {@link https://example.org/block-editor}
 *
 * @param before Previous post ID.
 * @param next   New post ID.
 * @return Whether the post changed.
 */
export function changed(before: number, next: number) {
  return before !== next;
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

/**
 * @template T
 * @param    item Item from the store.
 * @return Selected item.
 */
export function selectItem<T>(item: T) {
  return item;
}

/**
 * @param  title Post title.
 * @return {string} Trimmed title.
 */
export const normalizeTitle = (title: string) => title.trim();

/**
 * @param {Object}                    options      Inspector options.
 * @param {( title: string ) => void} options.edit Handler.
 */
export function panel(options: object) {
  return options;
}

/**
 * @typedef Labels
 * @property {string[]} [visible=[]] Visible labels.
 * @property {number}   [limit=3]    Maximum count.
 */

/** @type {Record<string, object>} */
export const entities = {};
/** @type {object[]} */
export const items = [];
/** @type {(function(Object): (Object|boolean))} */
export const legacyTransform = null;

/**
 * @param {unknown} value Value to narrow.
 * @return {value is string} Whether the value is text.
 */
export function isText(value: unknown): value is string {
  return typeof value === 'string';
}

/** @param {*} props Inspector data. */
export function inspector({ name }: { name: string }) {
  return name;
}

/**
 * @param label Button label.
 * @return The label for the button.
 */
export function typedButtonLabel(label: string): string {
  return label;
}
