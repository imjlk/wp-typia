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
