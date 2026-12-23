export type AppTheme = 'dark' | 'light';

export const DEFAULT_THEME: AppTheme = 'light';
export const THEME_STORAGE_KEY = 'pokerole-theme';

const themeListeners = new Set<() => void>();

function normalizeTheme(value: string | null | undefined): AppTheme {
  return value === 'dark' ? 'dark' : DEFAULT_THEME;
}

export function getStoredTheme(): AppTheme {
  if (typeof document !== 'undefined') {
    const domTheme = document.documentElement.dataset.theme;
    if (domTheme === 'light' || domTheme === 'dark') {
      return domTheme;
    }
  }

  if (typeof window !== 'undefined') {
    try {
      return normalizeTheme(window.localStorage.getItem(THEME_STORAGE_KEY));
    } catch {
      return DEFAULT_THEME;
    }
  }

  return DEFAULT_THEME;
}

export function applyTheme(theme: AppTheme): void {
  const next = normalizeTheme(theme);

  if (typeof document !== 'undefined') {
    document.documentElement.dataset.theme = next;
    document.documentElement.style.colorScheme = next;
    const metaScheme = document.querySelector('meta[name="color-scheme"]');
    if (metaScheme) {
      metaScheme.setAttribute('content', next);
    }
  }

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Ignore storage quota or private-mode errors
    }
  }

  for (const listener of themeListeners) {
    listener();
  }
}

export function toggleStoredTheme(): AppTheme {
  const next: AppTheme = getStoredTheme() === 'light' ? 'dark' : 'light';
  applyTheme(next);
  return next;
}

export function subscribeThemeChange(listener: () => void): () => void {
  themeListeners.add(listener);

  const handleStorage = (event: StorageEvent) => {
    if (event.key !== THEME_STORAGE_KEY && event.key !== null) return;
    const next = normalizeTheme(event.newValue);
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.theme = next;
      document.documentElement.style.colorScheme = next;
      const metaScheme = document.querySelector('meta[name="color-scheme"]');
      if (metaScheme) {
        metaScheme.setAttribute('content', next);
      }
    }
    listener();
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('storage', handleStorage);
  }

  return () => {
    themeListeners.delete(listener);
    if (typeof window !== 'undefined') {
      window.removeEventListener('storage', handleStorage);
    }
  };
}
