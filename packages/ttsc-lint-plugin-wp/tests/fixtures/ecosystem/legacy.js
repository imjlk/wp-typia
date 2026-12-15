import { useSelect, store } from '@wordpress/data';

/**
 * @param {number} id The selected post.
 * @return {string} Post name.
 */
export function usePost(id) {
  return useSelect((select) => select(store).getPost(id), []);
}

/** @param {number} oldId The old post id. */
export const legacy = (postId) => postId;

/** @type {WordPressTypo} */
export const settings = {};

/** @param {slug?} slug Post slug. */
export function postSlug(slug) {
  return slug;
}

/**
 * @template {string} Label, Text
 * @param {Label} title Label.
 * @param {Text}  value Value.
 */
export function field(title, value) {
  return { title, value };
}

/** Forward remaining options. */
export function forward({ ...rest }) { return rest; }

/** @param {Object} options Options passed to the block. */
export function documented({ ...rest }) { return rest; }

/** Forward all items. */
export function arrayRest([...items]) { return items; }

/** Forward the last items. */
export function remaining([, ...rest]) { return rest; }

/**
 * @param [label=Save] Button label.
 * @return Button label.
 */
export function buttonLabel(label = 'Save') {
  return label;
}

/**
 * @param {Object} options  Block settings.
 * @param options.title Field title.
 * @return {string} Field title.
 */
export const getTitle = (options) => options.title;

/** @param ...labels */
export const labels = (...labels) => labels;

/**
 * @override
 * @param current The current page.
 * @return The next page.
 */
export function nextPage(current) { return current + 1; }

/**
 * @arg field The original label.
 * @returns The same label.
 */
export function alias(field) { return field; }

/** @param unrelated */
export const placeholder = 1;
