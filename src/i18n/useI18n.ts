import { useCallback, useSyncExternalStore } from 'react';
import type { TranslationKey } from './it';
import { getIntlLocale } from './locale';
import {
  getLanguage,
  setLanguage,
  subscribeLanguage,
  toggleLanguage,
  type AppLanguage,
} from './store';
import { translate, type TranslationParams } from './translate';

function getServerLanguageSnapshot(): AppLanguage {
  return 'it';
}

export function useI18n() {
  const lang = useSyncExternalStore(
    subscribeLanguage,
    getLanguage,
    getServerLanguageSnapshot,
  );
  const intlLocale = getIntlLocale(lang);

  const t = useCallback(
    (key: TranslationKey, params?: TranslationParams) =>
      translate(key, params, lang),
    [lang],
  );

  return {
    lang,
    intlLocale,
    setLanguage,
    toggleLanguage,
    t,
  };
}
