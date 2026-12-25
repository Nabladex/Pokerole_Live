import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createJSONStorage, type StateStorage } from 'zustand/middleware';
import type { MasterActionRequest, PokemonInstance } from '../types';
import {
  appPersistedStorage,
  areStorageValuesShallowEqual,
  createDebouncedPersistedStorage,
} from './persistedStorage';
import { resetStorageWarningState } from './safeStorage';
import { selectPersistedState, useGameStore } from './useGameStore';
import { useRoomStore } from './useRoomStore';

interface MockStorageHarness {
  storage: Storage;
  map: Map<string, string>;
  setItemSpy: ReturnType<typeof vi.fn>;
  getItemSpy: ReturnType<typeof vi.fn>;
  removeItemSpy: ReturnType<typeof vi.fn>;
}

function createMockStorageHarness(): MockStorageHarness {
  const map = new Map<string, string>();
  const getItemSpy = vi.fn((key: string) => map.get(key) ?? null);
  const setItemSpy = vi.fn((key: string, value: string) => {
    map.set(key, value);
  });
  const removeItemSpy = vi.fn((key: string) => {
    map.delete(key);
  });

  const storage: Storage = {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    getItem: getItemSpy,
    setItem: setItemSpy,
    removeItem: removeItemSpy,
  };

  return { storage, map, setItemSpy, getItemSpy, removeItemSpy };
}

function createMockEventTarget() {
  const listeners = new Map<string, Set<() => void>>();
  return {
    addEventListener: vi.fn((event: string, listener: () => void) => {
      let set = listeners.get(event);
      if (!set) {
        set = new Set();
        listeners.set(event, set);
      }
      set.add(listener);
    }),
    removeEventListener: vi.fn((event: string, listener: () => void) => {
      listeners.get(event)?.delete(listener);
    }),
    dispatch(event: string) {
      for (const listener of listeners.get(event) ?? []) {
        listener();
      }
    },
    listenerCount(event: string): number {
      return listeners.get(event)?.size ?? 0;
    },
  };
}

function makeTestPokemon(id: string, hp = 5): PokemonInstance {
  return {
    instanceId: id,
    speciesId: 'bulbasaur',
    nickname: `Mon-${id}`,
    rank: 'starter',
    abilityId: 'overgrow',
    nature: 'Audace',
    attributes: {
      strength: 2,
      dexterity: 2,
      vitality: 2,
      special: 2,
      insight: 2,
    },
    socialAttributes: {
      tough: 1,
      cool: 1,
      beauty: 1,
      cute: 1,
      clever: 1,
    },
    skills: {
      brawl: 1,
      evasion: 1,
      alert: 1,
    },
    currentHp: hp,
    currentWill: 4,
    trainingPoints: 0,
    happiness: 3,
    loyalty: 3,
    knownMoveIds: ['tackle', 'vine-whip'],
    statuses: [],
  };
}

describe('areStorageValuesShallowEqual', () => {
  it('compares version and top-level state fields via Object.is', () => {
    const sharedObj = { hp: 5 };
    expect(
      areStorageValuesShallowEqual(
        { state: { a: 1, b: sharedObj }, version: 0 },
        { state: { a: 1, b: sharedObj }, version: 0 },
      ),
    ).toBe(true);

    expect(
      areStorageValuesShallowEqual(
        { state: { a: 1, b: sharedObj }, version: 0 },
        { state: { a: 1, b: sharedObj }, version: 1 },
      ),
    ).toBe(false);

    expect(
      areStorageValuesShallowEqual(
        { state: { a: 1, b: sharedObj }, version: 0 },
        { state: { a: 1, b: { hp: 5 } }, version: 0 },
      ),
    ).toBe(false);

    expect(
      areStorageValuesShallowEqual(
        { state: { a: 1 }, version: 0 },
        { state: { a: 1, b: undefined }, version: 0 },
      ),
    ).toBe(false);
  });
});

describe('createDebouncedPersistedStorage', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetStorageWarningState();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    resetStorageWarningState();
  });

  it('skips JSON.stringify and setItem when state fields and version are unchanged', () => {
    const harness = createMockStorageHarness();
    const stringifySpy = vi.spyOn(JSON, 'stringify');
    const adapter = createDebouncedPersistedStorage<{
      count: number;
      nested: { x: number };
    }>({
      storage: harness.storage,
      debounceMs: 300,
      registerLifecycleListeners: false,
    });

    const nested = { x: 42 };
    adapter.setItem('test-key', { state: { count: 1, nested }, version: 0 });
    vi.advanceTimersByTime(300);

    expect(harness.setItemSpy).toHaveBeenCalledTimes(1);
    expect(stringifySpy).toHaveBeenCalledTimes(1);

    // 20 identical snapshots (new wrapper objects, same field references)
    for (let i = 0; i < 20; i += 1) {
      adapter.setItem('test-key', { state: { count: 1, nested }, version: 0 });
    }
    vi.advanceTimersByTime(2000);

    expect(harness.setItemSpy).toHaveBeenCalledTimes(1);
    expect(stringifySpy).toHaveBeenCalledTimes(1);
    expect(adapter.hasPending('test-key')).toBe(false);

    adapter.dispose();
  });

  it('coalesces 10 rapid offline edits within the debounce window into 1 localStorage.setItem call', () => {
    const harness = createMockStorageHarness();
    const adapter = createDebouncedPersistedStorage<{ count: number }>({
      storage: harness.storage,
      debounceMs: 300,
      maxWaitMs: 1500,
      registerLifecycleListeners: false,
    });

    for (let i = 1; i <= 10; i += 1) {
      adapter.setItem('pokerole-3-companion-v1', {
        state: { count: i },
        version: 0,
      });
      vi.advanceTimersByTime(25);
    }

    // Still inside trailing debounce window after the 10th edit
    expect(harness.setItemSpy).toHaveBeenCalledTimes(0);
    expect(adapter.hasPending('pokerole-3-companion-v1')).toBe(true);

    vi.advanceTimersByTime(300);

    expect(harness.setItemSpy).toHaveBeenCalledTimes(1);
    expect(adapter.hasPending('pokerole-3-companion-v1')).toBe(false);
    expect(
      JSON.parse(harness.map.get('pokerole-3-companion-v1') ?? '{}'),
    ).toEqual({
      state: { count: 10 },
      version: 0,
    });

    adapter.dispose();
  });

  it('flushes continuous edits once maxWaitMs elapses', () => {
    const harness = createMockStorageHarness();
    const adapter = createDebouncedPersistedStorage<{ tick: number }>({
      storage: harness.storage,
      debounceMs: 300,
      maxWaitMs: 900,
      registerLifecycleListeners: false,
    });

    // Emit an edit every 200ms so the 300ms trailing timer keeps resetting:
    // t=0 (tick 1, maxWait@900), t=200 (2), t=400 (3), t=600 (4), t=800 (5),
    // at t=900 maxWait flushes tick 5, then t=1000 queues tick 6.
    for (let i = 1; i <= 6; i += 1) {
      adapter.setItem('k', { state: { tick: i }, version: 0 });
      vi.advanceTimersByTime(200);
    }

    // maxWaitMs (900ms) flushed once mid-burst; tick 6 is still debouncing
    expect(harness.setItemSpy).toHaveBeenCalledTimes(1);
    expect(JSON.parse(harness.map.get('k') ?? '{}')).toEqual({
      state: { tick: 5 },
      version: 0,
    });

    vi.advanceTimersByTime(300);
    expect(harness.setItemSpy).toHaveBeenCalledTimes(2);
    expect(JSON.parse(harness.map.get('k') ?? '{}')).toEqual({
      state: { tick: 6 },
      version: 0,
    });

    adapter.dispose();
  });

  it('cancels a pending write if state reverts to the last committed snapshot before flush', () => {
    const harness = createMockStorageHarness();
    const adapter = createDebouncedPersistedStorage<{ tab: string }>({
      storage: harness.storage,
      debounceMs: 300,
      registerLifecycleListeners: false,
    });

    adapter.setItem('k', { state: { tab: 'team' }, version: 0 });
    adapter.flush('k');
    expect(harness.setItemSpy).toHaveBeenCalledTimes(1);

    adapter.setItem('k', { state: { tab: 'arena' }, version: 0 });
    expect(adapter.hasPending('k')).toBe(true);

    // Revert back before 300ms
    adapter.setItem('k', { state: { tab: 'team' }, version: 0 });
    expect(adapter.hasPending('k')).toBe(false);

    vi.advanceTimersByTime(1000);
    expect(harness.setItemSpy).toHaveBeenCalledTimes(1);

    adapter.dispose();
  });

  it('flushes pending dirty writes synchronously on pagehide, beforeunload, and hidden visibilitychange', () => {
    const harness = createMockStorageHarness();
    const mockWindow = createMockEventTarget();
    let visibilityState: DocumentVisibilityState = 'visible';
    const mockDocument = {
      ...createMockEventTarget(),
      get visibilityState() {
        return visibilityState;
      },
    };

    vi.stubGlobal('window', mockWindow);
    vi.stubGlobal('document', mockDocument);

    const adapter = createDebouncedPersistedStorage<{ step: string }>({
      storage: harness.storage,
      debounceMs: 300,
      registerLifecycleListeners: true,
    });

    // 1. pagehide
    adapter.setItem('k', { state: { step: 'pagehide' }, version: 0 });
    expect(harness.setItemSpy).toHaveBeenCalledTimes(0);
    mockWindow.dispatch('pagehide');
    expect(harness.setItemSpy).toHaveBeenCalledTimes(1);
    expect(JSON.parse(harness.map.get('k') ?? '{}')).toEqual({
      state: { step: 'pagehide' },
      version: 0,
    });
    expect(adapter.hasPending('k')).toBe(false);

    // 2. beforeunload
    adapter.setItem('k', { state: { step: 'beforeunload' }, version: 0 });
    mockWindow.dispatch('beforeunload');
    expect(harness.setItemSpy).toHaveBeenCalledTimes(2);
    expect(JSON.parse(harness.map.get('k') ?? '{}')).toEqual({
      state: { step: 'beforeunload' },
      version: 0,
    });

    // 3. visibilitychange: visible should NOT flush, hidden MUST flush
    adapter.setItem('k', { state: { step: 'hidden-tab' }, version: 0 });
    visibilityState = 'visible';
    mockDocument.dispatch('visibilitychange');
    expect(harness.setItemSpy).toHaveBeenCalledTimes(2);
    expect(adapter.hasPending('k')).toBe(true);

    visibilityState = 'hidden';
    mockDocument.dispatch('visibilitychange');
    expect(harness.setItemSpy).toHaveBeenCalledTimes(3);
    expect(JSON.parse(harness.map.get('k') ?? '{}')).toEqual({
      state: { step: 'hidden-tab' },
      version: 0,
    });

    // Advancing timers after flush must not re-write
    vi.advanceTimersByTime(2000);
    expect(harness.setItemSpy).toHaveBeenCalledTimes(3);

    adapter.dispose();
    expect(mockWindow.listenerCount('pagehide')).toBe(0);
    expect(mockWindow.listenerCount('beforeunload')).toBe(0);
    expect(mockDocument.listenerCount('visibilitychange')).toBe(0);
  });

  it('hydrates synchronously via getItem, handles corrupt JSON, and supports clearPending & removeItem', () => {
    const harness = createMockStorageHarness();
    harness.map.set(
      'pokerole-3-room-session-v1',
      JSON.stringify({
        state: { playerId: 'p1', savedRoomCode: 'ABC123' },
        version: 0,
      }),
    );

    const adapter = createDebouncedPersistedStorage<{
      playerId: string;
      savedRoomCode: string | null;
    }>({
      storage: harness.storage,
      debounceMs: 300,
      registerLifecycleListeners: false,
    });

    // Synchronous hydration
    const hydrated = adapter.getItem('pokerole-3-room-session-v1');
    expect(hydrated).toEqual({
      state: { playerId: 'p1', savedRoomCode: 'ABC123' },
      version: 0,
    });

    // Matching snapshot immediately after hydration does NOT schedule a write
    adapter.setItem('pokerole-3-room-session-v1', {
      state: { playerId: 'p1', savedRoomCode: 'ABC123' },
      version: 0,
    });
    expect(adapter.hasPending('pokerole-3-room-session-v1')).toBe(false);

    // clearPending discards dirty write without writing
    adapter.setItem('pokerole-3-room-session-v1', {
      state: { playerId: 'p1', savedRoomCode: 'XYZ999' },
      version: 0,
    });
    expect(adapter.hasPending('pokerole-3-room-session-v1')).toBe(true);
    adapter.clearPending('pokerole-3-room-session-v1');
    expect(adapter.hasPending('pokerole-3-room-session-v1')).toBe(false);
    vi.advanceTimersByTime(1000);
    expect(harness.setItemSpy).toHaveBeenCalledTimes(0);

    // Corrupt JSON returns null safely
    harness.map.set('corrupt-key', '{not-valid-json');
    expect(adapter.getItem('corrupt-key')).toBeNull();

    // removeItem cancels pending write and removes from backing storage
    adapter.setItem('pokerole-3-room-session-v1', {
      state: { playerId: 'p1', savedRoomCode: 'NEW001' },
      version: 0,
    });
    adapter.removeItem('pokerole-3-room-session-v1');
    expect(harness.removeItemSpy).toHaveBeenCalledWith(
      'pokerole-3-room-session-v1',
    );
    expect(adapter.hasPending('pokerole-3-room-session-v1')).toBe(false);

    adapter.dispose();
  });

  it('never throws when backing storage throws QuotaExceededError or is unavailable', () => {
    const throwingStorage: StateStorage = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        const err = new Error('QuotaExceededError');
        err.name = 'QuotaExceededError';
        throw err;
      },
      removeItem: () => {
        throw new Error('SecurityError');
      },
    };

    const adapter = createDebouncedPersistedStorage<{ a: number }>({
      storage: throwingStorage,
      debounceMs: 100,
      registerLifecycleListeners: false,
    });

    expect(() => adapter.getItem('k')).not.toThrow();
    expect(adapter.getItem('k')).toBeNull();
    expect(() =>
      adapter.setItem('k', { state: { a: 1 }, version: 0 }),
    ).not.toThrow();
    expect(() => adapter.flush('k')).not.toThrow();
    expect(() => adapter.removeItem('k')).not.toThrow();

    adapter.dispose();
  });
});

describe('useGameStore and useRoomStore persistence integration & regressions', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetStorageWarningState();
    appPersistedStorage.clearPending(undefined, { resetCommitted: true });
    useGameStore.getState().resetToDefaults();
    useRoomStore.setState({
      savedRoomCode: null,
      savedRole: null,
      savedRoomTrainerName: null,
      roomCode: null,
      role: null,
      roomDoc: null,
      status: 'disconnected',
      isFromCache: false,
      errorMessage: null,
    });
    appPersistedStorage.flush();
  });

  afterEach(() => {
    appPersistedStorage.clearPending(undefined, { resetCommitted: true });
    useGameStore.getState().resetToDefaults();
    useRoomStore.setState({
      savedRoomCode: null,
      savedRole: null,
      savedRoomTrainerName: null,
      roomCode: null,
      role: null,
      roomDoc: null,
      status: 'disconnected',
      isFromCache: false,
      errorMessage: null,
    });
    appPersistedStorage.clearPending(undefined, { resetCommitted: true });
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    resetStorageWarningState();
  });

  it('produces zero localStorage.setItem and zero JSON.stringify calls across 20 consecutive unchanged Firestore snapshots', () => {
    const harness = createMockStorageHarness();
    vi.stubGlobal('window', { localStorage: harness.storage });
    vi.stubGlobal('localStorage', harness.storage);

    // Establish baseline persisted state for both stores
    useRoomStore.setState({
      savedRoomCode: 'ROOM42',
      savedRole: 'player',
      savedRoomTrainerName: 'Red',
      roomCode: 'ROOM42',
      role: 'player',
      status: 'connected',
    });
    useGameStore.getState().enterLiveSession({
      team: [makeTestPokemon('live-1', 5)],
      trainerName: 'Red',
      trainerRank: 'rookie',
    });
    appPersistedStorage.flush();

    harness.setItemSpy.mockClear();
    const stringifySpy = vi.spyOn(JSON, 'stringify');

    // Simulate 20 consecutive Firestore snapshot deliveries with unchanged persisted fields
    const request: MasterActionRequest = {
      id: 'req-1',
      kind: 'skill_check',
      createdAt: 1000,
      targetPlayerIds: 'all',
      subject: 'trainer',
      reason: 'Perception check',
      completedBy: [],
      attribute: 'insight',
      skill: 'alert',
    };
    useGameStore.getState().setActiveMasterRequest(request);
    appPersistedStorage.flush();
    harness.setItemSpy.mockClear();
    stringifySpy.mockClear();

    for (let i = 0; i < 20; i += 1) {
      // Unchanged masterRequest (new object reference with identical fields)
      useGameStore.getState().setActiveMasterRequest({
        ...request,
        completedBy: [...request.completedBy],
      });
      // Unchanged room session persisted fields; only ephemeral snapshot fields change
      useRoomStore.setState({
        isFromCache: i % 2 === 0,
        status: i % 2 === 0 ? 'reconnecting' : 'connected',
        errorMessage: null,
      });
    }

    vi.advanceTimersByTime(2000);
    appPersistedStorage.flush();

    expect(harness.setItemSpy).toHaveBeenCalledTimes(0);
    expect(stringifySpy).toHaveBeenCalledTimes(0);
  });

  it('guards setActiveMasterRequest against repeated null and structurally identical requests', () => {
    const listener = vi.fn();
    const unsub = useGameStore.subscribe(listener);

    // Already null -> repeated null must NOT trigger set
    useGameStore.getState().setActiveMasterRequest(null);
    useGameStore.getState().setActiveMasterRequest(null);
    expect(listener).toHaveBeenCalledTimes(0);

    const req: MasterActionRequest = {
      id: 'req-42',
      kind: 'arena_reaction',
      createdAt: 2000,
      targetPlayerIds: ['plr_1'],
      subject: 'pokemon',
      reason: 'Dodge incoming attack',
      completedBy: [],
      reaction: 'dodge',
    };

    useGameStore.getState().setActiveMasterRequest(req);
    expect(listener).toHaveBeenCalledTimes(1);

    // Structurally identical clone must NOT trigger set
    useGameStore.getState().setActiveMasterRequest({
      ...req,
      targetPlayerIds: ['plr_1'],
      completedBy: [],
    });
    expect(listener).toHaveBeenCalledTimes(1);

    // Mutated completedBy MUST trigger set
    useGameStore.getState().setActiveMasterRequest({
      ...req,
      targetPlayerIds: ['plr_1'],
      completedBy: ['plr_1'],
    });
    expect(listener).toHaveBeenCalledTimes(2);

    // Clearing to null triggers set once, then repeated null is a no-op
    useGameStore.getState().setActiveMasterRequest(null);
    useGameStore.getState().setActiveMasterRequest(null);
    expect(listener).toHaveBeenCalledTimes(3);

    unsub();
  });

  it('memoizes liveBackup in selectPersistedState and avoids localStorage writes on live-room mutations', () => {
    const harness = createMockStorageHarness();
    vi.stubGlobal('window', { localStorage: harness.storage });
    vi.stubGlobal('localStorage', harness.storage);

    useGameStore.getState().updateTrainer({ name: 'LocalHero' });
    useGameStore.getState().enterLiveSession({
      team: [makeTestPokemon('live-bulba', 5)],
      trainerName: 'LivePlayer',
      trainerRank: 'rookie',
    });
    appPersistedStorage.flush();
    harness.setItemSpy.mockClear();

    const persistedBefore = selectPersistedState(useGameStore.getState());
    expect(persistedBefore.trainer.name).toBe('LocalHero');

    // Mutate live-room fields while liveBackup is active (activeTab and uiRole unchanged)
    useGameStore.getState().setWeather('rain');
    useGameStore.getState().updateSceneClock({ day: 3 });
    useGameStore.getState().appendCombatLog('info', 'Live turn resolved');
    useGameStore.getState().updateTrainer({ money: 9999 });

    const persistedAfter = selectPersistedState(useGameStore.getState());

    // Memoized liveBackup references stay strictly identical (no re-normalization)
    expect(persistedAfter.arena).toBe(persistedBefore.arena);
    expect(persistedAfter.sceneClock).toBe(persistedBefore.sceneClock);
    expect(persistedAfter.campaignJournal).toBe(
      persistedBefore.campaignJournal,
    );
    expect(persistedAfter.mapState).toBe(persistedBefore.mapState);
    expect(persistedAfter.trainer.name).toBe('LocalHero');

    vi.advanceTimersByTime(2000);
    expect(harness.setItemSpy).toHaveBeenCalledTimes(0);

    // Changing activeTab while in live session DOES persist (debounced) while keeping local backup intact
    useGameStore.getState().setActiveTab('arena');
    vi.advanceTimersByTime(300);
    expect(harness.setItemSpy).toHaveBeenCalledTimes(1);
    const saved = JSON.parse(
      harness.map.get('pokerole-3-companion-v1') ?? '{}',
    ) as { state?: { activeTab?: string; trainer?: { name?: string } } };
    expect(saved.state?.activeTab).toBe('arena');
    expect(saved.state?.trainer?.name).toBe('LocalHero');
  });

  it('commits resetLocalSession immediately and discards stale pending edits', () => {
    const harness = createMockStorageHarness();
    vi.stubGlobal('window', { localStorage: harness.storage });
    vi.stubGlobal('localStorage', harness.storage);

    useGameStore.getState().updateTrainer({ name: 'UnsavedEdit' });
    expect(appPersistedStorage.hasPending('pokerole-3-companion-v1')).toBe(
      true,
    );

    const res = useGameStore.getState().resetLocalSession();
    expect(res).toEqual({ ok: true });
    expect(appPersistedStorage.hasPending('pokerole-3-companion-v1')).toBe(
      false,
    );
    expect(harness.setItemSpy).toHaveBeenCalledTimes(1);

    const saved = JSON.parse(
      harness.map.get('pokerole-3-companion-v1') ?? '{}',
    ) as { state?: { trainer?: { name?: string }; team?: unknown[] } };
    expect(saved.state?.trainer?.name).toBe('Alex');
    expect(saved.state?.team).toEqual([]);
  });

  it('benchmark: debounced change-guarded adapter sharply reduces setItem count and serialization time vs synchronous unguarded storage', () => {
    // Build a realistic campaign payload (~20 team/box mons + journal entries)
    const team = Array.from({ length: 6 }, (_, i) =>
      makeTestPokemon(`team-${i}`, 5),
    );
    const box = Array.from({ length: 30 }, (_, i) =>
      makeTestPokemon(`box-${i}`, 4),
    );
    const journal = Array.from({ length: 40 }, (_, i) => ({
      id: `entry-${i}`,
      title: `Session ${i}`,
      body: 'Detailed campaign notes '.repeat(12),
    }));

    const basePayload = {
      activeTab: 'arena',
      uiRole: 'player',
      team,
      box,
      journal,
      counter: 0,
    };

    // Use real monotonic clock (only fake setTimeout/clearTimeout) so we measure
    // true CPU serialization time rather than fake-timer advances.
    vi.useRealTimers();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

    // --- Baseline: unguarded synchronous createJSONStorage ---
    const baselineHarness = createMockStorageHarness();
    const baselineStorage = createJSONStorage<typeof basePayload>(
      () => baselineHarness.storage,
    )!;
    // Initial commit
    baselineStorage.setItem('pokerole-3-companion-v1', {
      state: basePayload,
      version: 0,
    });
    baselineHarness.setItemSpy.mockClear();

    const baselineStart = performance.now();
    // 20 unchanged snapshots
    for (let i = 0; i < 20; i += 1) {
      baselineStorage.setItem('pokerole-3-companion-v1', {
        state: { ...basePayload },
        version: 0,
      });
    }
    // 10 rapid offline edits
    for (let i = 1; i <= 10; i += 1) {
      baselineStorage.setItem('pokerole-3-companion-v1', {
        state: { ...basePayload, counter: i },
        version: 0,
      });
    }
    const baselineDurationMs = performance.now() - baselineStart;
    const baselineWrites = baselineHarness.setItemSpy.mock.calls.length;

    // --- Optimized: change-guarded debounced adapter ---
    const optimizedHarness = createMockStorageHarness();
    const optimizedStorage = createDebouncedPersistedStorage<
      typeof basePayload
    >({
      storage: optimizedHarness.storage,
      debounceMs: 300,
      maxWaitMs: 1500,
      registerLifecycleListeners: false,
    });
    // Initial commit
    optimizedStorage.setItem('pokerole-3-companion-v1', {
      state: basePayload,
      version: 0,
    });
    optimizedStorage.flush('pokerole-3-companion-v1');
    optimizedHarness.setItemSpy.mockClear();

    const optimizedStart = performance.now();
    // 20 unchanged snapshots
    for (let i = 0; i < 20; i += 1) {
      optimizedStorage.setItem('pokerole-3-companion-v1', {
        state: { ...basePayload },
        version: 0,
      });
    }
    // 10 rapid offline edits inside one debounce window
    for (let i = 1; i <= 10; i += 1) {
      optimizedStorage.setItem('pokerole-3-companion-v1', {
        state: { ...basePayload, counter: i },
        version: 0,
      });
    }
    vi.advanceTimersByTime(300);
    const optimizedDurationMs = performance.now() - optimizedStart;
    const optimizedWrites = optimizedHarness.setItemSpy.mock.calls.length;

    optimizedStorage.dispose();

    // Baseline writes every single time (20 snapshots + 10 edits = 30 writes)
    expect(baselineWrites).toBe(30);
    // Optimized skips all 20 unchanged snapshots and coalesces 10 edits into 1 write
    expect(optimizedWrites).toBe(1);
    expect(optimizedWrites).toBeLessThan(baselineWrites);
    // Serialization duration should also be significantly lower
    expect(optimizedDurationMs).toBeLessThan(baselineDurationMs);
  });
});
