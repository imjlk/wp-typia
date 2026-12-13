var value = 1;
declare const process: { env: { IS_WORDPRESS_CORE: string } };

process.env.IS_WORDPRESS_CORE;

export { value };

declare function _n(singular: string, plural: string, count: number): string;
_n('One draft', 'Many drafts', 2);

export interface NestedMethods {
  reload(): string;
}
