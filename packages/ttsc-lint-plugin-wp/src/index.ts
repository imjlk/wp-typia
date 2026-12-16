import type {
  ITtscLintContributorRules,
  ITtscLintRuleOptionsMap,
  TtscLintRuleSetting,
} from '@ttsc/lint';

import type {
  DependencyGroupOptions,
  ExhaustiveDepsOptions,
  I18nTextDomainOptions,
  NoStaticElementInteractionsOptions,
  NoUnsafeRenderOrderOptions,
  NoUnsafeWpApisOptions,
  NoUnusedVarsBeforeReturnOptions,
  UseImportAsOptions,
  UseRecommendedComponentsOptions,
  WpComponentsRuleOptions,
} from './types.js';

declare module '@ttsc/lint' {
  interface ITtscLintContributorRules {
    'wordpress/anchor-is-valid'?: TtscLintRuleSetting;
    'wordpress/array-callback-return'?: TtscLintRuleSetting;
    'wordpress/click-events-have-key-events'?: TtscLintRuleSetting;
    'wordpress/data-no-store-string-literals'?: TtscLintRuleSetting;
    'wordpress/i18n-ellipsis'?: TtscLintRuleSetting;
    'wordpress/i18n-hyphenated-range'?: TtscLintRuleSetting;
    'wordpress/i18n-no-collapsible-whitespace'?: TtscLintRuleSetting;
    'wordpress/i18n-no-flanking-whitespace'?: TtscLintRuleSetting;
    'wordpress/i18n-no-placeholders-only'?: TtscLintRuleSetting;
    'wordpress/i18n-no-variables'?: TtscLintRuleSetting;
    'wordpress/i18n-plural-placeholder'?: TtscLintRuleSetting;
    'wordpress/i18n-translator-comments'?: TtscLintRuleSetting;
    'wordpress/import-no-duplicates'?: TtscLintRuleSetting;
    'wordpress/jsdoc-check-access'?: TtscLintRuleSetting;
    'wordpress/jsdoc-check-alignment'?: TtscLintRuleSetting;
    'wordpress/jsdoc-check-line-alignment'?: TtscLintRuleSetting;
    'wordpress/jsdoc-check-param-names'?: TtscLintRuleSetting;
    'wordpress/jsdoc-check-property-names'?: TtscLintRuleSetting;
    'wordpress/jsdoc-check-types'?: TtscLintRuleSetting;
    'wordpress/jsdoc-escape-inline-tags'?: TtscLintRuleSetting;
    'wordpress/jsdoc-implements-on-classes'?: TtscLintRuleSetting;
    'wordpress/jsdoc-multiline-blocks'?: TtscLintRuleSetting;
    'wordpress/jsdoc-no-multi-asterisks'?: TtscLintRuleSetting;
    'wordpress/jsdoc-no-undefined-types'?: TtscLintRuleSetting;
    'wordpress/jsdoc-require-next-type'?: TtscLintRuleSetting;
    'wordpress/jsdoc-require-param'?: TtscLintRuleSetting;
    'wordpress/jsdoc-require-param-type'?: TtscLintRuleSetting;
    'wordpress/jsdoc-require-property'?: TtscLintRuleSetting;
    'wordpress/jsdoc-require-property-type'?: TtscLintRuleSetting;
    'wordpress/jsdoc-require-returns-check'?: TtscLintRuleSetting;
    'wordpress/jsdoc-require-returns-type'?: TtscLintRuleSetting;
    'wordpress/jsdoc-require-throws-type'?: TtscLintRuleSetting;
    'wordpress/jsdoc-require-yields-check'?: TtscLintRuleSetting;
    'wordpress/jsdoc-require-yields-type'?: TtscLintRuleSetting;
    'wordpress/jsdoc-tag-lines'?: TtscLintRuleSetting;
    'wordpress/jsdoc-ts-no-empty-object-type'?: TtscLintRuleSetting;
    'wordpress/jsdoc-valid-types'?: TtscLintRuleSetting;
    'wordpress/jsx-no-comment-textnodes'?: TtscLintRuleSetting;
    'wordpress/migration-conversions'?: TtscLintRuleSetting;
    'wordpress/no-base-control-with-label-without-id'?: TtscLintRuleSetting;
    'wordpress/no-deprecated'?: TtscLintRuleSetting;
    'wordpress/no-dom-globals-in-constructor'?: TtscLintRuleSetting;
    'wordpress/no-dom-globals-in-module-scope'?: TtscLintRuleSetting;
    'wordpress/no-dom-globals-in-react-cc-render'?: TtscLintRuleSetting;
    'wordpress/no-dom-globals-in-react-fc'?: TtscLintRuleSetting;
    'wordpress/no-ds-tokens'?: TtscLintRuleSetting;
    'wordpress/no-global-active-element'?: TtscLintRuleSetting;
    'wordpress/no-global-get-selection'?: TtscLintRuleSetting;
    'wordpress/no-i18n-in-save'?: TtscLintRuleSetting;
    'wordpress/no-non-module-stylesheet-imports'?: TtscLintRuleSetting;
    'wordpress/no-render-return-value'?: TtscLintRuleSetting;
    'wordpress/no-setting-ds-tokens'?: TtscLintRuleSetting;
    'wordpress/no-unguarded-get-range-at'?: TtscLintRuleSetting;
    'wordpress/no-unknown-ds-tokens'?: TtscLintRuleSetting;
    'wordpress/no-unknown-property'?: TtscLintRuleSetting;
    'wordpress/no-unmerged-classname'?: TtscLintRuleSetting;
    'wordpress/no-wp-process-env'?: TtscLintRuleSetting;
    'wordpress/react-no-unsafe-timeout'?: TtscLintRuleSetting;
    'wordpress/require-render-return'?: TtscLintRuleSetting;
    'wordpress/role-supports-aria-props'?: TtscLintRuleSetting;
    'wordpress/valid-sprintf'?: TtscLintRuleSetting;
    'wordpress/wp-global-usage'?: TtscLintRuleSetting;
  }

  interface ITtscLintRuleOptionsMap {
    'wordpress/components-no-missing-40px-size-prop': WpComponentsRuleOptions;
    'wordpress/components-no-unsafe-button-disabled': WpComponentsRuleOptions;
    'wordpress/data-no-store-string-literals'?: TtscLintRuleSetting;
    'wordpress/dependency-group': DependencyGroupOptions;
    'wordpress/exhaustive-deps': ExhaustiveDepsOptions;
    'wordpress/i18n-text-domain': I18nTextDomainOptions;
    'wordpress/no-static-element-interactions': NoStaticElementInteractionsOptions;
    'wordpress/no-unsafe-render-order': NoUnsafeRenderOrderOptions;
    'wordpress/no-unsafe-wp-apis': NoUnsafeWpApisOptions;
    'wordpress/no-unused-vars-before-return': NoUnusedVarsBeforeReturnOptions;
    'wordpress/use-import-as': UseImportAsOptions;
    'wordpress/use-recommended-components': UseRecommendedComponentsOptions;
  }
}

// Keep these imports live in generated declarations so module augmentation is
// retained by package consumers under isolatedModules.
export type { ITtscLintContributorRules, ITtscLintRuleOptionsMap };
export {
  compatibilityManifest,
  type CompiledPreset,
  type CompiledPresetEntry,
  type CompatibilityKind,
  type CompatibilityManifest,
  type CompatibilityRule,
} from './compatibility.js';
export {
  configs,
  presetCompatibility,
  wpScriptsJest,
  wpScriptsVitest,
} from './configs.js';
export { wpScriptsTests, wpScriptsTypeScript } from './wp-scripts-scopes.js';
export { default, plugin, ruleNames } from './plugin.js';
export type {
  DependencyGroupOptions,
  ExhaustiveDepsOptions,
  I18nTextDomainOptions,
  NoStaticElementInteractionsOptions,
  NoUnsafeRenderOrderOptions,
  NoUnsafeWpApisOptions,
  NoUnusedVarsBeforeReturnOptions,
  UseImportAsOptions,
  UseRecommendedComponentsOptions,
  WpComponentsRuleOptions,
} from './types.js';
