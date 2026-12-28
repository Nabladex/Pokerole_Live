import { useSyncExternalStore } from 'react';
import { getLanguage, subscribeLanguage, type AppLanguage } from './store';

export interface ItalianFallbackLangProps {
  readonly lang: 'it' | undefined;
}

export interface LocalizedSubtreeLangProps {
  readonly lang: 'en' | undefined;
}

/**
 * Returns `{ lang: 'it' }` when the active app locale is `'en'` so assistive
 * technologies switch to Italian speech synthesis for unlocalized Italian
 * subtrees (WCAG 2.2 SC 3.1.2 / Technique H58). Returns `{ lang: undefined }`
 * when the active locale is already `'it'` to avoid redundant attributes.
 */
export function getItalianFallbackLangProps(
  lang: AppLanguage,
): ItalianFallbackLangProps {
  return { lang: lang === 'en' ? 'it' : undefined };
}

/**
 * Returns `{ lang: 'en' }` when the active app locale is `'en'` so a localized
 * subtree (such as a `<dialog>`) mounted inside an unlocalized `lang="it"`
 * ancestor explicitly resets its language boundary back to English (WCAG 2.2
 * SC 3.1.2 / Technique H58). Returns `{ lang: undefined }` when `'it'` is active.
 */
export function getLocalizedSubtreeLangProps(
  lang: AppLanguage,
): LocalizedSubtreeLangProps {
  return { lang: lang === 'en' ? 'en' : undefined };
}

/**
 * Subscribes to the shared i18n language store and returns `{ lang: 'it' }`
 * when the active locale is `'en'`, or `{ lang: undefined }` when `'it'`.
 *
 * Uses `getLanguage` as both client and server snapshot so static-markup tests
 * reflect `setLanguage(...)` immediately while preserving store defaults.
 */
export function useItalianFallbackLangProps(): ItalianFallbackLangProps {
  return getItalianFallbackLangProps(
    useSyncExternalStore(subscribeLanguage, getLanguage, getLanguage),
  );
}

/**
 * Subscribes to the shared i18n language store and returns `{ lang: 'en' }`
 * when the active locale is `'en'`, or `{ lang: undefined }` when `'it'`.
 */
export function useLocalizedSubtreeLangProps(): LocalizedSubtreeLangProps {
  return getLocalizedSubtreeLangProps(
    useSyncExternalStore(subscribeLanguage, getLanguage, getLanguage),
  );
}
