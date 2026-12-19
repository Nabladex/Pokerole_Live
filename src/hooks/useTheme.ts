import { useCallback, useSyncExternalStore } from 'react';
import {
  applyTheme,
  getStoredTheme,
  subscribeThemeChange,
  toggleStoredTheme,
  type AppTheme,
} from '../utils/theme';

export function useTheme(): {
  theme: AppTheme;
  isLight: boolean;
  setTheme: (theme: AppTheme) => void;
  toggleTheme: () => AppTheme;
} {
  const theme = useSyncExternalStore(
    subscribeThemeChange,
    getStoredTheme,
    () => 'light' as AppTheme,
  );

  const setTheme = useCallback((next: AppTheme) => {
    applyTheme(next);
  }, []);

  const toggleTheme = useCallback(() => {
    return toggleStoredTheme();
  }, []);

  return {
    theme,
    isLight: theme === 'light',
    setTheme,
    toggleTheme,
  };
}
