import { useSyncExternalStore } from 'react';
import type { StateStorage } from 'zustand/middleware';

export type StorageWarningReason =
  | 'quota'
  | 'security'
  | 'unavailable'
  | 'unknown';

export interface StorageWarningState {
  active: boolean;
  dismissed: boolean;
  reason: StorageWarningReason | null;
  messageIt: string | null;
  failedKey: string | null;
}

const INITIAL_WARNING_STATE: StorageWarningState = {
  active: false,
  dismissed: false,
  reason: null,
  messageIt: null,
  failedKey: null,
};

let warningState: StorageWarningState = INITIAL_WARNING_STATE;
const listeners = new Set<() => void>();

function notifyListeners(): void {
  for (const listener of listeners) {
    listener();
  }
}

export function classifyStorageError(error: unknown): StorageWarningReason {
  if (error && typeof error === 'object') {
    const errObj = error as { name?: unknown; code?: unknown };
    const name = typeof errObj.name === 'string' ? errObj.name : '';
    const code = typeof errObj.code === 'number' ? errObj.code : -1;
    if (
      name === 'QuotaExceededError' ||
      name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
      code === 22 ||
      code === 1014
    ) {
      return 'quota';
    }
    if (name === 'SecurityError') {
      return 'security';
    }
  }
  return 'unknown';
}

export function formatStorageWarningMessageIt(
  reason: StorageWarningReason,
): string {
  if (reason === 'quota') {
    return 'Spazio di archiviazione del browser esaurito: le modifiche restano attive in memoria ma non possono essere salvate automaticamente. Esporta un backup JSON per non perdere i progressi.';
  }
  if (reason === 'security' || reason === 'unavailable') {
    return 'Salvataggio automatico bloccato dal browser (modalità privata o permessi localStorage): le modifiche restano attive solo in memoria. Esporta un backup JSON per proteggere i progressi.';
  }
  return 'Impossibile salvare automaticamente nel browser: le modifiche restano attive in memoria. Esporta un backup JSON per proteggere i progressi.';
}

export function reportStorageWriteFailure(
  error: unknown,
  failedKey: string | null = null,
  reasonOverride?: StorageWarningReason,
): void {
  const reason = reasonOverride ?? classifyStorageError(error);
  const messageIt = formatStorageWarningMessageIt(reason);
  if (
    warningState.active &&
    warningState.reason === reason &&
    warningState.failedKey === failedKey
  ) {
    return;
  }
  warningState = {
    active: true,
    dismissed: warningState.active ? warningState.dismissed : false,
    reason,
    messageIt,
    failedKey,
  };
  notifyListeners();
}

export function reportStorageWriteSuccess(): void {
  if (!warningState.active && !warningState.dismissed) return;
  warningState = INITIAL_WARNING_STATE;
  notifyListeners();
}

export function dismissStorageWarning(): void {
  if (!warningState.active || warningState.dismissed) return;
  warningState = {
    ...warningState,
    dismissed: true,
  };
  notifyListeners();
}

export function getStorageWarningState(): StorageWarningState {
  return warningState;
}

export function subscribeStorageWarning(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useStorageWarning(): StorageWarningState {
  return useSyncExternalStore(
    subscribeStorageWarning,
    getStorageWarningState,
    getStorageWarningState,
  );
}

export function resetStorageWarningState(): void {
  warningState = INITIAL_WARNING_STATE;
  notifyListeners();
}

function resolveDefaultBrowserStorage(): {
  storage: Storage | null;
  error: unknown | null;
} {
  try {
    if (typeof window !== 'undefined') {
      return { storage: window.localStorage ?? null, error: null };
    }
    if (typeof localStorage !== 'undefined') {
      return { storage: localStorage, error: null };
    }
    return { storage: null, error: null };
  } catch (err) {
    return { storage: null, error: err };
  }
}

export interface CreateSafeStateStorageOptions {
  getStorage?: () => Storage | null;
  notifyOnWriteFailure?: boolean;
}

/**
 * Resilient Zustand StateStorage adapter that wraps localStorage calls in
 * try/catch, falls back cleanly to an in-memory Map, and reports non-persisted
 * write failures so the UI can warn players to export a JSON backup.
 */
export function createSafeStateStorage(
  options: CreateSafeStateStorageOptions = {},
): StateStorage {
  const memoryFallback = new Map<string, string>();
  const shouldNotify = options.notifyOnWriteFailure ?? true;

  const getBackingStorage = (): {
    storage: Storage | null;
    error: unknown | null;
  } => {
    if (options.getStorage) {
      try {
        return { storage: options.getStorage(), error: null };
      } catch (err) {
        return { storage: null, error: err };
      }
    }
    return resolveDefaultBrowserStorage();
  };

  return {
    getItem(name: string): string | null {
      const { storage } = getBackingStorage();
      if (storage) {
        try {
          const value = storage.getItem(name);
          if (value !== null) {
            return value;
          }
        } catch {
          // Fall through to in-memory fallback.
        }
      }
      return memoryFallback.get(name) ?? null;
    },

    setItem(name: string, value: string): void {
      const { storage, error: accessError } = getBackingStorage();
      if (!storage) {
        memoryFallback.set(name, value);
        if (shouldNotify) {
          if (accessError !== null) {
            reportStorageWriteFailure(accessError, name);
          } else {
            reportStorageWriteFailure(null, name, 'unavailable');
          }
        }
        return;
      }
      try {
        storage.setItem(name, value);
        memoryFallback.delete(name);
        if (shouldNotify) {
          reportStorageWriteSuccess();
        }
      } catch (err) {
        memoryFallback.set(name, value);
        if (shouldNotify) {
          reportStorageWriteFailure(err, name);
        }
      }
    },

    removeItem(name: string): void {
      memoryFallback.delete(name);
      const { storage } = getBackingStorage();
      if (!storage) return;
      try {
        storage.removeItem(name);
      } catch {
        // Ignore storage removal errors; memory fallback is already cleared.
      }
    },
  };
}

export const safeLocalStorage: StateStorage = createSafeStateStorage();
