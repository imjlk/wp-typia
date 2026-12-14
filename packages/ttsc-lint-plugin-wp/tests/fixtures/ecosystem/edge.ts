/**
 * @private
 * @public
 * @access public
 */
export function access() {}

/**
 * @param {number} id    First.
 * @param {string} title Second.
 */
export function swapped(title: string, id: number) {
  return [title, id];
}

/**
 * @param {Object} props Settings.
 */
export function destructured({ enabled, postId }: { enabled: boolean; postId: number }) {
  return enabled && postId;
}

/**
 * @return {number} A count.
 */
export const counter = () => {
  function nested() { return 1; }
  void nested;
};

/** @return {never} No result. */
export function value() { return 0; }

/**
 * @type {Map<string, MissingBlock[]>}
 */
export const missing = null;

/** @type {string |} */
export const broken = null;

/**
 * @param {string} value A.
 * @param {string} value B.
 */
export function repeated(value: string) { return value; }

/**
 * @typedef {Object} Example
 * @property {string} details.name Missing parent.
 */

/** Render a label. */
export function renderLabel({ 'aria-label': label }: { 'aria-label': string }) {
  return label;
}

/**
 * @param {Object} props    Props.
 * @param {string} props... Other props.
 */
export const brokenPath = (props: object) => props;

type ButtonProps = { 'aria-describedby': string };

/** Read a control description. */
export function readDescription({ 'aria-describedby': id }: ButtonProps) {
  return id;
}

/** @type {(<Item>() => Item) | Item} */
export const after = null;
/** @type {Item | (<Item>() => Item)} */
export const before = null;
/** @type {<Item>() => Item} */
export const scoped = null;

/**
 * @param {{
 *   foo: string
 * }} opts
 */
export function configure(opts: object) { return opts; }

/**
 * @param {{
 *   foo: string
 * }} opts Options.
 * @param {string}      test Other.
 */
export function paired(opts: object, test: string) { return [opts, test]; }

/**
 * @param  {{
 *   foo: string
 * }} opts
 */
export function offset(opts: object) { return opts; }

/** @type {Array<string> extends Array<infer Entry> ? Entry : never} */
export const entry = null;
/** @type {Entry} */
export const unrelated = null;
/** @type {Promise<string[]> extends Promise<Array<infer Value>> ? { value: Value } : never} */
export const nestedInference = null;
/** @type {Outside | (string[] extends Array<infer Outside> ? Outside : never)} */
export const sibling = null;
/** @type {string[] extends Array<infer Value> ? UnknownResult : never} */
export const misspelled = null;
