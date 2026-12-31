import {
  ensureActiveEnNamespacesLoaded,
  getCatalogMessage,
} from './catalogRegistry';

export type AppLanguage = 'it' | 'en';

export const LANGUAGE_STORAGE_KEY = 'pokerole-lang';
const DEFAULT_LANGUAGE: AppLanguage = 'it';

let currentLanguage: AppLanguage | null = null;
const languageListeners = new Set<() => void>();
let activeStorageHandler: ((event: StorageEvent) => void) | null = null;

function isAppLanguage(value: string | null | undefined): value is AppLanguage {
  return value === 'it' || value === 'en';
}

function syncDocumentLanguage(lang: AppLanguage): void {
  if (typeof document !== 'undefined') {
    document.documentElement.lang = lang;
    document.title = getCatalogMessage(lang, 'app.documentTitle');
  }
}

function loadEnNamespacesAndSyncTitle(): void {
  void ensureActiveEnNamespacesLoaded().then(() => {
    if (currentLanguage === 'en') {
      syncDocumentLanguage('en');
    }
  });
}

function notifyListeners(): void {
  for (const listener of languageListeners) {
    listener();
  }
}

export function detectBrowserLanguage(navLanguage?: string | null): AppLanguage {
  const raw =
    navLanguage !== undefined
      ? navLanguage
      : typeof navigator !== 'undefined'
        ? navigator.language
        : undefined;

  if (!raw || typeof raw !== 'string') {
    return DEFAULT_LANGUAGE;
  }

  const normalized = raw.trim().toLowerCase();
  if (!normalized) {
    return DEFAULT_LANGUAGE;
  }

  return normalized.startsWith('it') ? 'it' : 'en';
}

export function getInitialLanguage(): AppLanguage {
  if (typeof window !== 'undefined') {
    try {
      const stored = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
      if (isAppLanguage(stored)) {
        return stored;
      }
    } catch {
      // Ignore storage access errors (private mode / blocked storage)
    }
  }

  return detectBrowserLanguage();
}

export function getLanguage(): AppLanguage {
  if (currentLanguage === null) {
    currentLanguage = getInitialLanguage();
  }
  return currentLanguage;
}

export function setLanguage(lang: AppLanguage): void {
  currentLanguage = lang;

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(LANGUAGE_STORAGE_KEY, lang);
    } catch {
      // Ignore storage quota or private-mode errors
    }
  }

  if (lang === 'en') {
    loadEnNamespacesAndSyncTitle();
  }

  syncDocumentLanguage(lang);
  notifyListeners();
}

export function toggleLanguage(): AppLanguage {
  const next: AppLanguage = getLanguage() === 'it' ? 'en' : 'it';
  setLanguage(next);
  return next;
}

export function subscribeLanguage(listener: () => void): () => void {
  languageListeners.add(listener);

  if (typeof window !== 'undefined' && activeStorageHandler === null) {
    activeStorageHandler = (event: StorageEvent) => {
      if (event.key !== LANGUAGE_STORAGE_KEY && event.key !== null) return;
      const next = isAppLanguage(event.newValue)
        ? event.newValue
        : detectBrowserLanguage();
      if (currentLanguage === next) return;
      currentLanguage = next;
      if (next === 'en') {
        loadEnNamespacesAndSyncTitle();
      }
      syncDocumentLanguage(next);
      notifyListeners();
    };
    window.addEventListener('storage', activeStorageHandler);
  }

  return () => {
    languageListeners.delete(listener);
    if (
      languageListeners.size === 0 &&
      typeof window !== 'undefined' &&
      activeStorageHandler !== null
    ) {
      window.removeEventListener('storage', activeStorageHandler);
      activeStorageHandler = null;
    }
  };
}

export function initLanguage(): AppLanguage {
  const initial = getInitialLanguage();
  currentLanguage = initial;
  if (initial === 'en') {
    loadEnNamespacesAndSyncTitle();
  }
  syncDocumentLanguage(initial);
  return initial;
}

export function resetLanguageStoreForTests(): void {
  currentLanguage = null;
  languageListeners.clear();
  if (typeof window !== 'undefined' && activeStorageHandler !== null) {
    window.removeEventListener('storage', activeStorageHandler);
  }
  activeStorageHandler = null;
}
