import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createSafeStateStorage,
  dismissStorageWarning,
  getStorageWarningState,
  resetStorageWarningState,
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
