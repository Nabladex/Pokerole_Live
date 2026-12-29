import { useCallback, useEffect, useSyncExternalStore } from 'react';
import {
  ensureActiveEnNamespacesLoaded,
  getCatalogVersion,
  subscribeCatalog,
} from './catalogRegistry';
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
  const catalogVersion = useSyncExternalStore(
    subscribeCatalog,
    getCatalogVersion,
    getServerOverlayVersionSnapshot,
  );
  const dataOverlayVersion = useSyncExternalStore(
    subscribeEnDataOverlay,
    getEnDataOverlayVersion,
    getServerOverlayVersionSnapshot,
  );
  const intlLocale = getIntlLocale(lang);

  useEffect(() => {
    if (lang === 'en') {
      void ensureActiveEnNamespacesLoaded();
    }
  }, [lang]);

  const t = useCallback(
    (key: TranslationKey, params?: TranslationParams) => {
      void catalogVersion;
      return translate(key, params, lang);
    },
    [lang, catalogVersion],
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
