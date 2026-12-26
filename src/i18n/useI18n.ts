import { useCallback, useSyncExternalStore } from 'react';
import {
  getEnDataOverlayVersion,
  subscribeEnDataOverlay,
} from './dataOverlay';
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

function getServerOverlayVersionSnapshot(): number {
  return 0;
}

export function useI18n() {
  const lang = useSyncExternalStore(
    subscribeLanguage,
    getLanguage,
    getServerLanguageSnapshot,
  );
  const dataOverlayVersion = useSyncExternalStore(
    subscribeEnDataOverlay,
    getEnDataOverlayVersion,
    getServerOverlayVersionSnapshot,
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
    dataOverlayVersion,
    setLanguage,
    toggleLanguage,
    t,
  };
}
