import type {
  PersistStorage,
  StateStorage,
  StorageValue,
} from 'zustand/middleware';
import { safeLocalStorage } from './safeStorage';

export const DEFAULT_PERSIST_DEBOUNCE_MS = 300;
export const DEFAULT_PERSIST_MAX_WAIT_MS = 1500;

export interface CreateDebouncedPersistedStorageOptions {
  /** Backing string storage (defaults to resilient safeLocalStorage). */
  storage?: StateStorage;
  /** Trailing debounce delay in milliseconds (default: 300). Set <= 0 for synchronous writes. */
  debounceMs?: number;
  /** Maximum wait before flushing continuous rapid writes in milliseconds (default: 1500). */
  maxWaitMs?: number;
  /** Register pagehide / beforeunload / hidden visibilitychange flush listeners (default: true). */
  registerLifecycleListeners?: boolean;
}

export interface ClearPendingOptions {
  /** Also clear the cached lastCommitted snapshot(s) (useful in tests). */
  resetCommitted?: boolean;
}

export interface DebouncedPersistStorage<S = unknown>
  extends PersistStorage<S> {
  getItem: (name: string) => StorageValue<S> | null;
  setItem: (name: string, value: StorageValue<S>) => void;
  removeItem: (name: string) => void;
  /** Synchronously flush pending dirty writes for one key or all keys. */
  flush: (name?: string) => void;
  /** Cancel pending timers and discard queued writes without writing to storage. */
  clearPending: (name?: string, options?: ClearPendingOptions) => void;
  /** Return whether one key or any key currently has a pending dirty write. */
  hasPending: (name?: string) => boolean;
  /** Unregister lifecycle listeners and cancel all active timers. */
  dispose: () => void;
}

interface StorageKeyEntry<S> {
  lastCommitted: StorageValue<S> | null;
  pendingValue: StorageValue<S> | null;
  debounceTimer: ReturnType<typeof setTimeout> | null;
  maxWaitTimer: ReturnType<typeof setTimeout> | null;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Shallow key-by-key reference equality check for Zustand StorageValue payloads.
 * Compares `version` and each own enumerable field of `state` via `Object.is`.
 */
export function areStorageValuesShallowEqual<S>(
  prev: StorageValue<S> | null,
  next: StorageValue<S> | null,
): boolean {
  if (prev === next) return true;
  if (prev === null || next === null) return false;
  if (!Object.is(prev.version, next.version)) return false;

  const prevState = prev.state;
  const nextState = next.state;
  if (Object.is(prevState, nextState)) return true;

  if (!isPlainObject(prevState) || !isPlainObject(nextState)) {
    return false;
  }

  const prevKeys = Object.keys(prevState);
  const nextKeys = Object.keys(nextState);
  if (prevKeys.length !== nextKeys.length) return false;

  for (let i = 0; i < nextKeys.length; i += 1) {
    const key = nextKeys[i];
    if (!Object.prototype.hasOwnProperty.call(prevState, key)) {
      return false;
    }
    if (!Object.is(prevState[key], nextState[key])) {
      return false;
    }
  }

  return true;
}

/**
 * Creates a change-guarded, trailing-debounced Zustand PersistStorage adapter
 * with bounded max-wait and synchronous lifecycle flush on pagehide,
 * beforeunload, and hidden visibilitychange.
 */
export function createDebouncedPersistedStorage<S = unknown>(
  options: CreateDebouncedPersistedStorageOptions = {},
): DebouncedPersistStorage<S> {
  const backingStorage = options.storage ?? safeLocalStorage;
  const debounceMs = options.debounceMs ?? DEFAULT_PERSIST_DEBOUNCE_MS;
  const maxWaitMs = options.maxWaitMs ?? DEFAULT_PERSIST_MAX_WAIT_MS;
  const shouldRegisterLifecycle = options.registerLifecycleListeners ?? true;

  const entries = new Map<string, StorageKeyEntry<S>>();

  let attachedWindow: (Window & typeof globalThis) | null = null;
  let attachedDocument: Document | null = null;
  let disposed = false;

  const getOrCreateEntry = (name: string): StorageKeyEntry<S> => {
    let entry = entries.get(name);
    if (!entry) {
      entry = {
        lastCommitted: null,
        pendingValue: null,
        debounceTimer: null,
        maxWaitTimer: null,
      };
      entries.set(name, entry);
    }
    return entry;
  };

  const cancelEntryTimers = (entry: StorageKeyEntry<S>): void => {
    if (entry.debounceTimer !== null) {
      clearTimeout(entry.debounceTimer);
      entry.debounceTimer = null;
    }
    if (entry.maxWaitTimer !== null) {
      clearTimeout(entry.maxWaitTimer);
      entry.maxWaitTimer = null;
    }
  };

  const commitValue = (
    name: string,
    entry: StorageKeyEntry<S>,
    value: StorageValue<S>,
  ): void => {
    let serialized: string;
    try {
      serialized = JSON.stringify(value);
    } catch {
      return;
    }
    try {
      backingStorage.setItem(name, serialized);
    } catch {
      // Backing storage (such as safeLocalStorage) handles fallback/reporting;
      // never throw uncaught exceptions from persistence flushes.
    }
    entry.lastCommitted = value;
  };

  const flushKey = (name: string): void => {
    const entry = entries.get(name);
    if (!entry) return;
    cancelEntryTimers(entry);
    if (entry.pendingValue === null) return;
    const toWrite = entry.pendingValue;
    entry.pendingValue = null;
    commitValue(name, entry, toWrite);
  };

  const flush = (name?: string): void => {
    if (name !== undefined) {
      flushKey(name);
      return;
    }
    for (const key of entries.keys()) {
      flushKey(key);
    }
  };

  const handleLifecycleFlush = (): void => {
    flush();
  };

  const handleVisibilityChange = (): void => {
    if (
      typeof document !== 'undefined' &&
      document.visibilityState === 'hidden'
    ) {
      flush();
    }
  };

  const detachLifecycleListeners = (): void => {
    if (
      attachedWindow &&
      typeof attachedWindow.removeEventListener === 'function'
    ) {
      attachedWindow.removeEventListener('pagehide', handleLifecycleFlush);
      attachedWindow.removeEventListener('beforeunload', handleLifecycleFlush);
    }
    attachedWindow = null;

    if (
      attachedDocument &&
      typeof attachedDocument.removeEventListener === 'function'
    ) {
      attachedDocument.removeEventListener(
        'visibilitychange',
        handleVisibilityChange,
      );
    }
    attachedDocument = null;
  };

  const ensureLifecycleListeners = (): void => {
    if (!shouldRegisterLifecycle || disposed) return;

    if (
      typeof window !== 'undefined' &&
      typeof window.addEventListener === 'function'
    ) {
      if (attachedWindow !== window) {
        if (
          attachedWindow &&
          typeof attachedWindow.removeEventListener === 'function'
        ) {
          attachedWindow.removeEventListener('pagehide', handleLifecycleFlush);
          attachedWindow.removeEventListener(
            'beforeunload',
            handleLifecycleFlush,
          );
        }
        window.addEventListener('pagehide', handleLifecycleFlush);
        window.addEventListener('beforeunload', handleLifecycleFlush);
        attachedWindow = window;
      }
    }

    if (
      typeof document !== 'undefined' &&
      typeof document.addEventListener === 'function'
    ) {
      if (attachedDocument !== document) {
        if (
          attachedDocument &&
          typeof attachedDocument.removeEventListener === 'function'
        ) {
          attachedDocument.removeEventListener(
            'visibilitychange',
            handleVisibilityChange,
          );
        }
        document.addEventListener('visibilitychange', handleVisibilityChange);
        attachedDocument = document;
      }
    }
  };

  ensureLifecycleListeners();

  return {
    getItem(name: string): StorageValue<S> | null {
      let raw: string | null = null;
      try {
        const result = backingStorage.getItem(name);
        raw = typeof result === 'string' ? result : null;
      } catch {
        return null;
      }
      if (raw === null) return null;

      try {
        const parsed = JSON.parse(raw) as StorageValue<S> | null;
        if (parsed && typeof parsed === 'object' && 'state' in parsed) {
          const entry = getOrCreateEntry(name);
          entry.lastCommitted = parsed;
          return parsed;
        }
        return null;
      } catch {
        return null;
      }
    },

    setItem(name: string, value: StorageValue<S>): void {
      const entry = getOrCreateEntry(name);
      const baseline = entry.pendingValue ?? entry.lastCommitted;

      if (areStorageValuesShallowEqual(baseline, value)) {
        return;
      }

      // If a pending dirty write was reverted back to the last committed value,
      // cancel the scheduled write instead of writing unchanged state.
      if (
        entry.pendingValue !== null &&
        areStorageValuesShallowEqual(entry.lastCommitted, value)
      ) {
        cancelEntryTimers(entry);
        entry.pendingValue = null;
        return;
      }

      if (debounceMs <= 0) {
        cancelEntryTimers(entry);
        entry.pendingValue = null;
        commitValue(name, entry, value);
        return;
      }

      ensureLifecycleListeners();
      entry.pendingValue = value;

      if (entry.debounceTimer !== null) {
        clearTimeout(entry.debounceTimer);
      }
      entry.debounceTimer = setTimeout(() => {
        flushKey(name);
      }, debounceMs);

      if (maxWaitMs > 0 && entry.maxWaitTimer === null) {
        const effectiveMaxWait = Math.max(maxWaitMs, debounceMs);
        entry.maxWaitTimer = setTimeout(() => {
          flushKey(name);
        }, effectiveMaxWait);
      }
    },

    removeItem(name: string): void {
      const entry = entries.get(name);
      if (entry) {
        cancelEntryTimers(entry);
        entries.delete(name);
      }
      try {
        backingStorage.removeItem(name);
      } catch {
        // Ignore removal errors from restricted storage environments.
      }
    },

    flush,

    clearPending(name?: string, clearOptions?: ClearPendingOptions): void {
      const resetCommitted = clearOptions?.resetCommitted ?? false;
      if (name !== undefined) {
        const entry = entries.get(name);
        if (!entry) return;
        cancelEntryTimers(entry);
        entry.pendingValue = null;
        if (resetCommitted) {
          entry.lastCommitted = null;
        }
        return;
      }

      for (const entry of entries.values()) {
        cancelEntryTimers(entry);
        entry.pendingValue = null;
        if (resetCommitted) {
          entry.lastCommitted = null;
        }
      }
    },

    hasPending(name?: string): boolean {
      if (name !== undefined) {
        return entries.get(name)?.pendingValue != null;
      }
      for (const entry of entries.values()) {
        if (entry.pendingValue !== null) return true;
      }
      return false;
    },

    dispose(): void {
      disposed = true;
      detachLifecycleListeners();
      for (const entry of entries.values()) {
        cancelEntryTimers(entry);
        entry.pendingValue = null;
      }
    },
  };
}

/**
 * Shared debounced, change-guarded PersistStorage singleton used by both
 * `useGameStore` (`pokerole-3-companion-v1`) and `useRoomStore`
 * (`pokerole-3-room-session-v1`).
 */
export const appPersistedStorage: DebouncedPersistStorage<unknown> =
  createDebouncedPersistedStorage<unknown>();

export function getAppPersistedStorage<S>(): DebouncedPersistStorage<S> {
  return appPersistedStorage as DebouncedPersistStorage<S>;
}
