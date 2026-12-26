import { useCallback, useEffect, useSyncExternalStore } from 'react';
import {
  getEnDataOverlayVersion,
  subscribeEnDataOverlay,
} from './dataOverlay';
import {
  ensureEnMessagesLoaded,
  getEnMessagesVersion,
  subscribeEnMessages,
} from './enLoader';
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
  const enMessagesVersion = useSyncExternalStore(
    subscribeEnMessages,
    getEnMessagesVersion,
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
      void ensureEnMessagesLoaded();
    }
  }, [lang]);

  const t = useCallback(
    (key: TranslationKey, params?: TranslationParams) => {
      void enMessagesVersion;
      return translate(key, params, lang);
    },
    [lang, enMessagesVersion],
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
