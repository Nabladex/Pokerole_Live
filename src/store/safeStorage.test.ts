import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  classifyStorageError,
  createSafeStateStorage,
  dismissStorageWarning,
  formatStorageWarningMessageIt,
  getStorageWarningState,
  reportStorageWriteFailure,
  reportStorageWriteSuccess,
  resetStorageWarningState,
  subscribeStorageWarning,
} from './safeStorage';
import { appPersistedStorage } from './persistedStorage';
import { selectPersistedState, useGameStore } from './useGameStore';
import { useRoomStore } from './useRoomStore';

function makeDomError(name: string, message: string): Error {
  const err = new Error(message);
  err.name = name;
  return err;
}

function makeMockStorage(overrides?: Partial<Storage>): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    getItem(key: string) {
      return map.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
    removeItem(key: string) {
      map.delete(key);
    },
    ...overrides,
  };
}

describe('safeStorage adapter and warning lifecycle', () => {
  beforeEach(() => {
    resetStorageWarningState();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    resetStorageWarningState();
  });

  it('catches QuotaExceededError on setItem, falls back to memory, and clears warning on next successful write', () => {
    let shouldFail = true;
    const backing = makeMockStorage({
      setItem: vi.fn((key: string, value: string) => {
        if (shouldFail) {
          throw makeDomError('QuotaExceededError', 'Storage quota exceeded');
        }
        backingMap.set(key, value);
      }),
      getItem: vi.fn((key: string) => backingMap.get(key) ?? null),
    });
    const backingMap = new Map<string, string>();

    const adapter = createSafeStateStorage({ getStorage: () => backing });

    expect(() =>
      adapter.setItem('pokerole-3-companion-v1', '{"state":{"a":1}}'),
    ).not.toThrow();

    expect(adapter.getItem('pokerole-3-companion-v1')).toBe('{"state":{"a":1}}');
    const warning = getStorageWarningState();
    expect(warning.active).toBe(true);
    expect(warning.dismissed).toBe(false);
    expect(warning.reason).toBe('quota');
    expect(warning.messageIt).toContain('backup JSON');

    dismissStorageWarning();
    expect(getStorageWarningState().dismissed).toBe(true);

    // Next write succeeds -> warning clears automatically
    shouldFail = false;
    adapter.setItem('pokerole-3-companion-v1', '{"state":{"a":2}}');
    expect(backingMap.get('pokerole-3-companion-v1')).toBe('{"state":{"a":2}}');
    expect(getStorageWarningState().active).toBe(false);
    expect(getStorageWarningState().dismissed).toBe(false);
  });

  it('catches SecurityError when accessing or writing localStorage', () => {
    const adapter = createSafeStateStorage({
      getStorage: () => {
        throw makeDomError('SecurityError', 'Access denied');
      },
    });

    expect(() => adapter.setItem('k', 'v')).not.toThrow();
    expect(adapter.getItem('k')).toBe('v');
    expect(() => adapter.removeItem('k')).not.toThrow();
    expect(adapter.getItem('k')).toBeNull();

    const warning = getStorageWarningState();
    expect(warning.active).toBe(true);
    expect(warning.reason).toBe('security');
    expect(warning.messageIt).toContain('backup JSON');
  });

  it('does not throw on useGameStore or useRoomStore mutations when window.localStorage throws QuotaExceededError or SecurityError', () => {
    const quotaStorage = makeMockStorage({
      setItem: () => {
        throw makeDomError('QuotaExceededError', 'Quota exceeded');
      },
    });
    vi.stubGlobal('window', { localStorage: quotaStorage });
    vi.stubGlobal('localStorage', quotaStorage);

    expect(() => {
      useGameStore.getState().setActiveTab('arena');
      appPersistedStorage.flush('pokerole-3-companion-v1');
    }).not.toThrow();
    expect(useGameStore.getState().activeTab).toBe('arena');
    expect(getStorageWarningState().active).toBe(true);
    expect(getStorageWarningState().reason).toBe('quota');

    // Persisted payload does NOT contain any storage warning flag
    const persisted = selectPersistedState(useGameStore.getState()) as Record<
      string,
      unknown
    >;
    expect('storageWarning' in persisted).toBe(false);

    // Now test SecurityError on useRoomStore mutation (persisted field)
    resetStorageWarningState();
    const securityStorage = makeMockStorage({
      setItem: () => {
        throw makeDomError('SecurityError', 'Blocked');
      },
    });
    vi.stubGlobal('window', { localStorage: securityStorage });
    vi.stubGlobal('localStorage', securityStorage);

    expect(() => {
      useRoomStore.setState({ savedRoomCode: 'TEST01' });
      appPersistedStorage.flush('pokerole-3-room-session-v1');
    }).not.toThrow();
    expect(useRoomStore.getState().savedRoomCode).toBe('TEST01');
    expect(getStorageWarningState().active).toBe(true);
    expect(getStorageWarningState().reason).toBe('security');

    // Restore defaults cleanly
    useRoomStore.setState({ savedRoomCode: null });
    useGameStore.getState().resetToDefaults();
    appPersistedStorage.clearPending(undefined, { resetCommitted: true });
  });

  it('reports unavailable warning when getStorage returns null without throwing and clears once storage recovers', () => {
    let backing: Storage | null = null;
    const adapter = createSafeStateStorage({ getStorage: () => backing });

    expect(() => adapter.setItem('null-storage-key', 'payload')).not.toThrow();
    expect(adapter.getItem('null-storage-key')).toBe('payload');

    const warning = getStorageWarningState();
    expect(warning.active).toBe(true);
    expect(warning.dismissed).toBe(false);
    expect(warning.reason).toBe('unavailable');
    expect(warning.failedKey).toBe('null-storage-key');
    expect(warning.messageIt).toBe(formatStorageWarningMessageIt('unavailable'));

    expect(() => adapter.removeItem('null-storage-key')).not.toThrow();
    expect(adapter.getItem('null-storage-key')).toBeNull();

    // Once backing storage becomes available, a successful write clears the warning
    backing = makeMockStorage();
    adapter.setItem('null-storage-key', 'persisted');
    expect(backing.getItem('null-storage-key')).toBe('persisted');
    expect(getStorageWarningState().active).toBe(false);
    expect(getStorageWarningState().reason).toBeNull();
  });

  it('respects notifyOnWriteFailure: false for null storage, access errors, and write errors', () => {
    const nullAdapter = createSafeStateStorage({
      getStorage: () => null,
      notifyOnWriteFailure: false,
    });
    nullAdapter.setItem('silent-null', 'v1');
    expect(nullAdapter.getItem('silent-null')).toBe('v1');
    expect(getStorageWarningState().active).toBe(false);
    expect(getStorageWarningState().reason).toBeNull();

    const accessErrorAdapter = createSafeStateStorage({
      getStorage: () => {
        throw makeDomError('SecurityError', 'Blocked');
      },
      notifyOnWriteFailure: false,
    });
    accessErrorAdapter.setItem('silent-access', 'v2');
    expect(accessErrorAdapter.getItem('silent-access')).toBe('v2');
    expect(getStorageWarningState().active).toBe(false);

    const writeErrorAdapter = createSafeStateStorage({
      getStorage: () =>
        makeMockStorage({
          setItem: () => {
            throw makeDomError('QuotaExceededError', 'Full');
          },
        }),
      notifyOnWriteFailure: false,
    });
    writeErrorAdapter.setItem('silent-write', 'v3');
    expect(writeErrorAdapter.getItem('silent-write')).toBe('v3');
    expect(getStorageWarningState().active).toBe(false);
  });

  it('classifies unknown errors and primitive thrown values as unknown', () => {
    expect(classifyStorageError(null)).toBe('unknown');
    expect(classifyStorageError(undefined)).toBe('unknown');
    expect(classifyStorageError('disk full')).toBe('unknown');
    expect(classifyStorageError(500)).toBe('unknown');
    expect(classifyStorageError(new Error('Unexpected I/O failure'))).toBe('unknown');

    const genericErrorAdapter = createSafeStateStorage({
      getStorage: () =>
        makeMockStorage({
          setItem: () => {
            throw new Error('Unexpected I/O failure');
          },
        }),
    });
    genericErrorAdapter.setItem('unknown-err-key', 'v1');
    expect(getStorageWarningState()).toEqual({
      active: true,
      dismissed: false,
      reason: 'unknown',
      messageIt: formatStorageWarningMessageIt('unknown'),
      failedKey: 'unknown-err-key',
    });

    resetStorageWarningState();
    const primitiveThrowAdapter = createSafeStateStorage({
      getStorage: () =>
        makeMockStorage({
          setItem: () => {
            throw 'raw-string-error';
          },
        }),
    });
    primitiveThrowAdapter.setItem('primitive-err-key', 'v2');
    expect(getStorageWarningState().reason).toBe('unknown');
    expect(getStorageWarningState().failedKey).toBe('primitive-err-key');
  });

  it('classifies legacy quota errors (NS_ERROR_DOM_QUOTA_REACHED, code 22, code 1014) as quota', () => {
    const legacyErrors: unknown[] = [
      makeDomError('NS_ERROR_DOM_QUOTA_REACHED', 'Firefox legacy quota'),
      { name: 'DOMException', code: 22 },
      { name: 'DOMException', code: 1014 },
    ];

    for (const [index, legacyError] of legacyErrors.entries()) {
      resetStorageWarningState();
      expect(classifyStorageError(legacyError)).toBe('quota');

      const adapter = createSafeStateStorage({
        getStorage: () =>
          makeMockStorage({
            setItem: () => {
              throw legacyError;
            },
          }),
      });
      const key = `legacy-quota-${index}`;
      adapter.setItem(key, 'data');
      const warning = getStorageWarningState();
      expect(warning.active).toBe(true);
      expect(warning.reason).toBe('quota');
      expect(warning.failedKey).toBe(key);
      expect(warning.messageIt).toBe(formatStorageWarningMessageIt('quota'));
    }
  });

  it('notifies subscribeStorageWarning listeners on state transitions and stops after unsubscribe', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeStorageWarning(listener);

    reportStorageWriteFailure(makeDomError('QuotaExceededError', 'Full'), 'k1');
    expect(listener).toHaveBeenCalledTimes(1);

    dismissStorageWarning();
    expect(listener).toHaveBeenCalledTimes(2);

    // Dismissing again when already dismissed is a no-op
    dismissStorageWarning();
    expect(listener).toHaveBeenCalledTimes(2);

    reportStorageWriteSuccess();
    expect(listener).toHaveBeenCalledTimes(3);

    // Succeeding again when already inactive is a no-op
    reportStorageWriteSuccess();
    expect(listener).toHaveBeenCalledTimes(3);

    unsubscribe();

    reportStorageWriteFailure(makeDomError('SecurityError', 'Blocked'), 'k2');
    dismissStorageWarning();
    reportStorageWriteSuccess();
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it('suppresses duplicate failures for the same reason and failedKey while notifying on distinct failures', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeStorageWarning(listener);

    try {
      reportStorageWriteFailure(null, 'same-key', 'unavailable');
      const firstState = getStorageWarningState();
      expect(listener).toHaveBeenCalledTimes(1);

      // Identical reason + failedKey -> suppressed
      reportStorageWriteFailure(null, 'same-key', 'unavailable');
      expect(listener).toHaveBeenCalledTimes(1);
      expect(getStorageWarningState()).toBe(firstState);

      // Different failedKey with same reason -> notifies and updates
      reportStorageWriteFailure(null, 'other-key', 'unavailable');
      expect(listener).toHaveBeenCalledTimes(2);
      expect(getStorageWarningState().failedKey).toBe('other-key');

      // Different reason with same failedKey -> notifies and updates
      reportStorageWriteFailure(makeDomError('QuotaExceededError', 'Full'), 'other-key');
      expect(listener).toHaveBeenCalledTimes(3);
      expect(getStorageWarningState().reason).toBe('quota');
    } finally {
      unsubscribe();
    }
  });

  it('preserves dismissed state across distinct failures until a write succeeds', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeStorageWarning(listener);

    try {
      reportStorageWriteFailure(null, 'k1', 'unavailable');
      expect(getStorageWarningState().dismissed).toBe(false);

      dismissStorageWarning();
      expect(getStorageWarningState().dismissed).toBe(true);
      expect(listener).toHaveBeenCalledTimes(2);

      // Distinct failure (different reason and key) keeps dismissed: true
      reportStorageWriteFailure(makeDomError('QuotaExceededError', 'Full'), 'k2');
      expect(listener).toHaveBeenCalledTimes(3);
      expect(getStorageWarningState()).toEqual({
        active: true,
        dismissed: true,
        reason: 'quota',
        messageIt: formatStorageWarningMessageIt('quota'),
        failedKey: 'k2',
      });

      // After a successful write clears the warning, a new failure starts undismissed
      reportStorageWriteSuccess();
      expect(getStorageWarningState().active).toBe(false);
      expect(getStorageWarningState().dismissed).toBe(false);

      reportStorageWriteFailure(makeDomError('SecurityError', 'Denied'), 'k3');
      expect(getStorageWarningState().active).toBe(true);
      expect(getStorageWarningState().dismissed).toBe(false);
      expect(getStorageWarningState().reason).toBe('security');
    } finally {
      unsubscribe();
    }
  });
});

describe('useGameStore hydration and importStateJson normalization', () => {
  beforeEach(() => {
    resetStorageWarningState();
    useGameStore.getState().resetToDefaults();
  });

  afterEach(() => {
    useGameStore.getState().resetToDefaults();
    resetStorageWarningState();
  });

  it('normalizes malformed extendedCheck, activeContest, and lastNewDayReport in importStateJson', () => {
    const baseJson = JSON.parse(useGameStore.getState().exportStateJson()) as Record<
      string,
      unknown
    >;
    const malformedPayload = {
      ...baseJson,
      extendedCheck: {
        id: 'ec-legacy',
        title: 'Salvataggio legacy',
        targetSuccesses: 5,
        currentSuccesses: 2,
        currentRound: 1,
        status: 'active',
        contributions: 'not-an-array',
      },
      activeContest: {
        id: 'contest-legacy',
        title: 'Gara di Cuoripoli',
        category: 'beauty',
        rank: 'starter',
        phase: 'appeal',
        participants: null,
        appeals: 42,
      },
      lastNewDayReport: {
        daysAdvanced: 1,
        summaryLinesIt: 'invalid',
        readyToHatchEggIds: null,
        pickupFinds: 'bad',
        warningsIt: undefined,
        trainerOutcome: null,
      },
    };

    const res = useGameStore
      .getState()
      .importStateJson(JSON.stringify(malformedPayload));
    expect(res.ok).toBe(true);

    const state = useGameStore.getState();
    expect(state.extendedCheck).not.toBeNull();
    expect(Array.isArray(state.extendedCheck?.contributions)).toBe(true);
    expect(state.extendedCheck?.contributions).toEqual([]);

    expect(state.activeContest).not.toBeNull();
    expect(Array.isArray(state.activeContest?.participants)).toBe(true);
    expect(Array.isArray(state.activeContest?.appeals)).toBe(true);
    expect(state.activeContest?.participants).toEqual([]);
    expect(state.activeContest?.appeals).toEqual([]);

    expect(state.lastNewDayReport).not.toBeNull();
    expect(Array.isArray(state.lastNewDayReport?.summaryLinesIt)).toBe(true);
    expect(Array.isArray(state.lastNewDayReport?.readyToHatchEggIds)).toBe(true);
    expect(Array.isArray(state.lastNewDayReport?.pickupFinds)).toBe(true);
    expect(Array.isArray(state.lastNewDayReport?.warningsIt)).toBe(true);
    expect(state.lastNewDayReport?.trainerOutcome).toBeDefined();
    expect(Array.isArray(state.lastNewDayReport?.trainerOutcome.warningsIt)).toBe(
      true,
    );
  });

  it('normalizes malformed persisted payloads during persist.merge rehydration', () => {
    const merge = useGameStore.persist.getOptions().merge;
    expect(merge).toBeTypeOf('function');

    const current = useGameStore.getState();
    const merged = merge!(
      {
        extendedCheck: {
          id: 'ec-hydrated',
          title: 'Prova corrotta',
          targetSuccesses: 4,
          currentSuccesses: 1,
          currentRound: 2,
          status: 'active',
        },
        activeContest: {
          id: 'c-hydrated',
          title: 'Gara corrotta',
          participants: 'broken',
          appeals: null,
        },
        lastNewDayReport: {
          daysAdvanced: 2,
          summaryLinesIt: [123, 'Giorno 2'],
          trainerOutcome: { trainerName: 'Red', warningsIt: null },
        },
      },
      current,
    );

    expect(merged.extendedCheck?.contributions).toEqual([]);
    expect(merged.activeContest?.participants).toEqual([]);
    expect(merged.activeContest?.appeals).toEqual([]);
    expect(merged.lastNewDayReport?.summaryLinesIt).toEqual(['Giorno 2']);
    expect(merged.lastNewDayReport?.trainerOutcome.trainerName).toBe('Red');
    expect(merged.lastNewDayReport?.trainerOutcome.warningsIt).toEqual([]);
  });
});
