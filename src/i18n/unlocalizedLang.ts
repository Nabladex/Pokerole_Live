import { useSyncExternalStore } from 'react';
import { getLanguage, subscribeLanguage, type AppLanguage } from './store';

export interface ItalianFallbackLangProps {
  readonly lang: 'it' | undefined;
}

const ITALIAN_FALLBACK_LANG_PROPS: ItalianFallbackLangProps = { lang: 'it' };
const NO_FALLBACK_LANG_PROPS: ItalianFallbackLangProps = { lang: undefined };

/**
 * Returns `{ lang: 'it' }` when the active app locale is `'en'` so assistive
 * technologies switch to Italian speech synthesis for unlocalized Italian
 * subtrees (WCAG 2.2 SC 3.1.2 / Technique H58). Returns `{ lang: undefined }`
 * when the active locale is already `'it'` to avoid redundant attributes.
 */
export function getItalianFallbackLangProps(
  lang: AppLanguage,
): ItalianFallbackLangProps {
  return lang === 'en' ? ITALIAN_FALLBACK_LANG_PROPS : NO_FALLBACK_LANG_PROPS;
}

/**
 * Subscribes to the shared i18n language store and returns `{ lang: 'it' }`
 * when the active locale is `'en'`, or `{ lang: undefined }` when `'it'`.
 *
 * Uses `getLanguage` as both client and server snapshot so static-markup tests
 * reflect `setLanguage(...)` immediately while preserving store defaults.
 */
export function useItalianFallbackLangProps(): ItalianFallbackLangProps {
  const lang = useSyncExternalStore(
    subscribeLanguage,
    getLanguage,
    getLanguage,
  );
  return getItalianFallbackLangProps(lang);
}
