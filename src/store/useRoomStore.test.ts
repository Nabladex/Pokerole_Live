import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  commitLocalEndRound,
  setArenaAttacker,
} from './actions/arenaActions';

const firestoreMocks = vi.hoisted(() => ({
  runTransaction: vi.fn(),
  updateDoc: vi.fn(),
  setDoc: vi.fn(async (..._args: unknown[]) => undefined),
  onSnapshot: vi.fn(),
}));

const authMocks = vi.hoisted(() => ({
  authInstance: {
    currentUser: { uid: 'test-anon-uid' } as { uid: string } | null,
  },
  signInAnonymously: vi.fn(async () => {
    authMocks.authInstance.currentUser = { uid: 'test-anon-uid' };
    return { user: { uid: 'test-anon-uid' } };
  }),
}));

vi.mock('firebase/firestore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('firebase/firestore')>();
  return {
    ...actual,
    runTransaction: firestoreMocks.runTransaction,
    updateDoc: firestoreMocks.updateDoc,
    setDoc: firestoreMocks.setDoc,
    onSnapshot: firestoreMocks.onSnapshot,
  };
});

vi.mock('firebase/auth', async (importOriginal) => {
  const actual = await importOriginal<typeof import('firebase/auth')>();
  return {
    ...actual,
    initializeAuth: () => authMocks.authInstance,
    signInAnonymously: (...args: unknown[]) =>
      authMocks.signInAnonymously(...(args as [])),
  };
});

import { createDefaultRoomMapState } from '../services/roomHelpers';
import { buildFreshRoomDocument } from '../services/roomService';
import pokedexData from '../../public/data/pokedex.json';
import type {
  ItemData,
  PendingEntryAbilityPrompt,
  PendingReactionPrompt,
  PokemonInstance,
  PokemonSpecies,
} from '../types';
import firestoreRulesSource from '../../firestore.rules?raw';
import { selectPersistedState, useGameStore } from './useGameStore';
import { reconcileRoomDocument, useRoomStore } from './useRoomStore';

type SnapshotHandlers = {
  onNext: (snap: unknown) => void;
  onError: (err: unknown) => void;
  unsubscribe: ReturnType<typeof vi.fn>;
};

function makeRoomDoc(roomCode: string, playerId: string, trainerName = 'Ash') {
  const doc = buildFreshRoomDocument({
    roomCode,
    hostId: 'host-1',
    masterUid: 'host-uid',
    trainerName: 'Master',
    trainerRank: 'starter',
    defenseMode: 'videogame',
    patchId: 'patch-init',
    now: 1000,
  });
  doc.players[playerId] = {
    ...doc.players['host-1'],
    playerId,
    authUid: 'test-anon-uid',
    trainerName,
    role: 'player',
    money: 100,
    lastPatchId: 'patch-player-init',
  };
  return doc;
}

describe('useRoomStore reconnect timer, auth gate, cleanup, and unload flush', () => {
  let snapshotHandlers: SnapshotHandlers[];

  beforeEach(async () => {
    vi.useFakeTimers();
    snapshotHandlers = [];
    firestoreMocks.runTransaction.mockReset();
    firestoreMocks.updateDoc.mockReset();
    firestoreMocks.updateDoc.mockResolvedValue(undefined);
    firestoreMocks.onSnapshot.mockReset();
    firestoreMocks.onSnapshot.mockImplementation(
      (
        ref: unknown,
        _opts: unknown,
        onNext: (snap: unknown) => void,
        onError: (err: unknown) => void,
      ) => {
        const unsubscribe = vi.fn();
        if ((ref as { type?: string } | null)?.type !== 'collection') {
          snapshotHandlers.push({ onNext, onError, unsubscribe });
        }
        return unsubscribe;
      },
    );

    authMocks.authInstance.currentUser = { uid: 'test-anon-uid' };
    authMocks.signInAnonymously.mockReset();
    authMocks.signInAnonymously.mockImplementation(async () => {
      authMocks.authInstance.currentUser = { uid: 'test-anon-uid' };
      return { user: { uid: 'test-anon-uid' } };
    });

    await useRoomStore.getState().leaveRoom();
    useGameStore.getState().resetLocalSession();
    useRoomStore.setState({
      playerId: 'player-1',
      savedRoomCode: null,
      savedRole: null,
      status: 'disconnected',
      roomCode: null,
      role: null,
      roomDoc: null,
      isFromCache: false,
      isOnline: true,
      hostAuthMismatch: false,
      errorMessage: null,
      pendingNameConflict: null,
    });
  });

  afterEach(async () => {
    await useRoomStore.getState().leaveRoom();
    vi.useRealTimers();
  });

  async function joinTestRoom(roomCode: string, playerId = 'player-1') {
    const doc = makeRoomDoc(roomCode, playerId);
    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({ exists: () => true, data: () => doc }),
          update: vi.fn(),
          set: vi.fn(),
        }),
    );
    useRoomStore.setState({ playerId, isOnline: true });
    const ok = await useRoomStore.getState().joinRoom(roomCode, 'Ash');
    expect(ok).toBe(true);
    return doc;
  }

  it('retries transient onSnapshot errors with bounded backoff while online, preserves edits during reconnecting, and returns to connected', async () => {
    const doc = await joinTestRoom('RETRY-1001');
    expect(useRoomStore.getState().status).toBe('connected');
    expect(snapshotHandlers).toHaveLength(1);

    // Simulate transient Firestore listener error while online
    snapshotHandlers[0].onError({
      code: 'unavailable',
      message: 'Transient network blip',
    });

    expect(useRoomStore.getState().status).toBe('reconnecting');
    expect(useRoomStore.getState().errorMessage).toBeTruthy();
    expect(snapshotHandlers[0].unsubscribe).toHaveBeenCalledTimes(1);

    // Edit trainer money while in reconnecting state
    useGameStore.setState((state) => ({
      trainer: { ...state.trainer, money: 777 },
    }));

    // No write should fire while listener is detached during reconnecting
    await vi.advanceTimersByTimeAsync(300);
    expect(firestoreMocks.updateDoc).not.toHaveBeenCalled();

    // Advance past first backoff window (1s + jitter <= 1.25s)
    await vi.advanceTimersByTimeAsync(1500);
    expect(snapshotHandlers).toHaveLength(2);

    // Deliver a live server snapshot with a newer remote patch from another client
    const updatedRemoteDoc = {
      ...doc,
      players: {
        ...doc.players,
        'player-1': {
          ...doc.players['player-1'],
          money: 100,
          trainerName: 'Ash Remote',
          lastPatchId: 'patch-from-server',
        },
      },
    };
    snapshotHandlers[1].onNext({
      exists: () => true,
      data: () => updatedRemoteDoc,
      metadata: { fromCache: false, hasPendingWrites: false },
    });

    // Wait for microtask flush
    await Promise.resolve();

    expect(useRoomStore.getState().status).toBe('connected');
    expect(useRoomStore.getState().errorMessage).toBeNull();
    // Remote trainerName merged while local dirty money (777) was preserved and flushed
    expect(useGameStore.getState().trainer.name).toBe('Ash Remote');
    expect(useGameStore.getState().trainer.money).toBe(777);
    expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(1);
    const writtenFields = firestoreMocks.updateDoc.mock.calls[0][1] as Record<
      string,
      unknown
    >;
    expect(writtenFields['money']).toBe(777);
  });

  it('tears down unauthenticated offline-boot listener and runs ensureFirebaseAuth before re-attaching subscribeToRoom on setOnlineStatus(true)', async () => {
    const callOrder: string[] = [];
    let resolveSignIn: ((value: { user: { uid: string } }) => void) | null =
      null;

    authMocks.authInstance.currentUser = null;
    authMocks.signInAnonymously.mockImplementationOnce(() => {
      callOrder.push('ensureFirebaseAuth:start');
      return new Promise<{ user: { uid: string } }>((resolve) => {
        resolveSignIn = (value) => {
          authMocks.authInstance.currentUser = value.user;
          callOrder.push('ensureFirebaseAuth:resolved');
          resolve(value);
        };
      });
    });

    firestoreMocks.onSnapshot.mockImplementation(
      (
        ref: unknown,
        _opts: unknown,
        onNext: (snap: unknown) => void,
        onError: (err: unknown) => void,
      ) => {
        if ((ref as { type?: string } | null)?.type === 'collection') {
          return vi.fn();
        }
        callOrder.push(`subscribeToRoom:${snapshotHandlers.length + 1}`);
        const unsubscribe = vi.fn(() => {
          callOrder.push(`unsubscribe:${snapshotHandlers.length}`);
        });
        snapshotHandlers.push({ onNext, onError, unsubscribe });
        return unsubscribe;
      },
    );

    useRoomStore.setState({
      isOnline: false,
      savedRoomCode: 'OFFL-2002',
      savedRole: 'player',
      status: 'disconnected',
      roomCode: null,
    });

    // Boot offline with saved room
    await useRoomStore.getState().reconnectSavedRoom();
    expect(useRoomStore.getState().status).toBe('reconnecting');
    expect(useRoomStore.getState().roomCode).toBe('OFFL-2002');
    expect(useGameStore.getState().liveBackup).not.toBeNull();
    expect(snapshotHandlers).toHaveLength(1);
    expect(authMocks.signInAnonymously).not.toHaveBeenCalled();

    // Connectivity returns
    useRoomStore.getState().setOnlineStatus(true);

    // Unauthenticated listener must be torn down immediately and auth started before re-attaching
    expect(snapshotHandlers[0].unsubscribe).toHaveBeenCalledTimes(1);
    expect(authMocks.signInAnonymously).toHaveBeenCalledTimes(1);
    expect(snapshotHandlers).toHaveLength(1);

    // Resolve anonymous sign-in
    expect(resolveSignIn).not.toBeNull();
    resolveSignIn!({ user: { uid: 'recovered-anon-uid' } });
    await vi.advanceTimersByTimeAsync(0);

    // subscribeToRoom re-attaches only AFTER ensureFirebaseAuth resolves
    expect(snapshotHandlers).toHaveLength(2);
    expect(callOrder).toEqual([
      'subscribeToRoom:1',
      'unsubscribe:1',
      'ensureFirebaseAuth:start',
      'ensureFirebaseAuth:resolved',
      'subscribeToRoom:2',
    ]);

    const doc = makeRoomDoc('OFFL-2002', 'player-1');
    snapshotHandlers[1].onNext({
      exists: () => true,
      data: () => doc,
      metadata: { fromCache: false, hasPendingWrites: false },
    });
    expect(useRoomStore.getState().status).toBe('connected');
  });

  it('cleans up liveBackup and room state on permission-denied listener error so subsequent offline edits persist via selectPersistedState', async () => {
    // Establish distinct offline local state before joining room
    useGameStore.setState((state) => ({
      trainer: {
        ...state.trainer,
        name: 'Offline Trainer',
        money: 450,
      },
    }));

    await joinTestRoom('PERM-3003');
    expect(useGameStore.getState().liveBackup).not.toBeNull();
    expect(useRoomStore.getState().roomCode).toBe('PERM-3003');

    // Trigger unrecoverable permission-denied error
    snapshotHandlers[0].onError({
      code: 'permission-denied',
      message: 'Missing or insufficient permissions.',
    });

    const roomState = useRoomStore.getState();
    expect(roomState.status).toBe('error');
    expect(roomState.roomCode).toBeNull();
    expect(roomState.role).toBeNull();
    expect(roomState.roomDoc).toBeNull();
    expect(roomState.isFromCache).toBe(false);
    expect(roomState.pendingNameConflict).toBeNull();
    expect(roomState.errorMessage).toBeTruthy();

    // liveBackup must be restored and cleared
    expect(useGameStore.getState().liveBackup).toBeNull();
    expect(useGameStore.getState().trainer.name).toBe('Offline Trainer');
    expect(useGameStore.getState().trainer.money).toBe(450);

    // Subsequent offline edits persist via selectPersistedState
    useGameStore.setState((state) => ({
      trainer: { ...state.trainer, name: 'Offline Edited', money: 999 },
    }));
    const persisted = selectPersistedState(useGameStore.getState());
    expect(persisted.trainer.name).toBe('Offline Edited');
    expect(persisted.trainer.money).toBe(999);

    // No retry timer should fire for unrecoverable errors
    await vi.advanceTimersByTimeAsync(20000);
    expect(snapshotHandlers).toHaveLength(1);
  });

  it('flushes pending debounced edits immediately on flushPendingSync without duplicating writes after 250ms', async () => {
    await joinTestRoom('FLSH-4004');
    expect(firestoreMocks.updateDoc).not.toHaveBeenCalled();

    // Make a local edit that starts the 250ms debounce timer
    useGameStore.setState((state) => ({
      trainer: { ...state.trainer, name: 'Red', money: 1234 },
    }));
    expect(firestoreMocks.updateDoc).not.toHaveBeenCalled();

    // Trigger immediate flush (as invoked on visibilitychange hidden / pagehide)
    const result = await useRoomStore.getState().flushPendingSync();
    expect(result.ok).toBe(true);
    expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(1);
    const writtenFields = firestoreMocks.updateDoc.mock.calls[0][1] as Record<
      string,
      unknown
    >;
    expect(writtenFields['trainerName']).toBe('Red');
    expect(writtenFields['money']).toBe(1234);

    // Advancing past the original 250ms debounce window must not send a duplicate write
    await vi.advanceTimersByTimeAsync(500);
    expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(1);
  });

  it('cancels pending reconnect retry timers when leaveRoom is called', async () => {
    await joinTestRoom('CNCL-5005');
    snapshotHandlers[0].onError({
      code: 'unavailable',
      message: 'Temporary outage',
    });
    expect(useRoomStore.getState().status).toBe('reconnecting');

    await useRoomStore.getState().leaveRoom();
    expect(useRoomStore.getState().status).toBe('disconnected');

    await vi.advanceTimersByTimeAsync(20000);
    expect(snapshotHandlers).toHaveLength(1);
  });
});

describe('useRoomStore flush failure gates and in-flight sync races', () => {
  let snapshotHandlers: SnapshotHandlers[];

  beforeEach(async () => {
    vi.useFakeTimers();
    snapshotHandlers = [];
    firestoreMocks.runTransaction.mockReset();
    firestoreMocks.updateDoc.mockReset();
    firestoreMocks.updateDoc.mockResolvedValue(undefined);
    firestoreMocks.onSnapshot.mockReset();
    firestoreMocks.onSnapshot.mockImplementation(
      (
        ref: unknown,
        _opts: unknown,
        onNext: (snap: unknown) => void,
        onError: (err: unknown) => void,
      ) => {
        const unsubscribe = vi.fn();
        if ((ref as { type?: string } | null)?.type !== 'collection') {
          snapshotHandlers.push({ onNext, onError, unsubscribe });
        }
        return unsubscribe;
      },
    );

    authMocks.authInstance.currentUser = { uid: 'test-anon-uid' };
    authMocks.signInAnonymously.mockReset();
    authMocks.signInAnonymously.mockImplementation(async () => {
      authMocks.authInstance.currentUser = { uid: 'test-anon-uid' };
      return { user: { uid: 'test-anon-uid' } };
    });

    await useRoomStore.getState().leaveRoom();
    useGameStore.getState().resetLocalSession();
    useRoomStore.setState({
      playerId: 'player-1',
      savedRoomCode: null,
      savedRole: null,
      status: 'disconnected',
      roomCode: null,
      role: null,
      roomDoc: null,
      isFromCache: false,
      isOnline: true,
      hostAuthMismatch: false,
      errorMessage: null,
      pendingNameConflict: null,
    });
  });

  afterEach(async () => {
    await useRoomStore.getState().leaveRoom();
    vi.useRealTimers();
  });

  async function joinRoomAs(
    roomCode: string,
    playerId = 'player-1',
    asMaster = false,
  ) {
    const doc = makeRoomDoc(roomCode, playerId);
    if (asMaster) {
      doc.hostId = playerId;
      doc.masterUid = 'test-anon-uid';
      doc.players[playerId] = {
        ...doc.players[playerId],
        role: 'master',
      };
    }
    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({ exists: () => true, data: () => doc }),
          update: vi.fn(),
          set: vi.fn(),
        }),
    );
    useRoomStore.setState({ playerId, isOnline: true });
    const ok = await useRoomStore.getState().joinRoom(roomCode, 'Ash');
    expect(ok).toBe(true);
    firestoreMocks.runTransaction.mockReset();
    return doc;
  }

  it('aborts transactional mutations without calling runTransaction when flushPendingLocalSync fails, preserving errorMessage and dirty fields', async () => {
    await joinRoomAs('GATE-1001', 'player-1', true);

    // Dirty local state
    useGameStore.setState((state) => ({
      trainer: { ...state.trainer, money: 555 },
    }));

    firestoreMocks.updateDoc.mockRejectedValue({
      code: 'unavailable',
      message: 'Network down',
    });

    // 1. boolean failure return (updateRoomPokemon)
    const updateRes = await useRoomStore
      .getState()
      .updateRoomPokemon('player-1:poke-1', { currentHp: 3 });
    expect(updateRes).toBe(false);
    expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();
    expect(useRoomStore.getState().errorMessage).toBeTruthy();

    // 2. null failure return (commitRoomCombatHitResolution)
    const hitRes = await useRoomStore
      .getState()
      .commitRoomCombatHitResolution({} as never);
    expect(hitRes).toBeNull();
    expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();
    expect(useRoomStore.getState().errorMessage).toBeTruthy();

    // 3. { ok: false, reason } failure return (addRoomCaughtPokemon)
    const catchRes = await useRoomStore
      .getState()
      .addRoomCaughtPokemon({ instanceId: 'p-new' } as never, 'player-1');
    expect(catchRes.ok).toBe(false);
    expect(catchRes.reason).toBeTruthy();
    expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();

    // 4. { ok: false, errorIt } failure return (tradeRoomMoney)
    const tradeRes = await useRoomStore
      .getState()
      .tradeRoomMoney('player-1', 'host-1', 50);
    expect(tradeRes.ok).toBe(false);
    expect(tradeRes.errorIt).toBeTruthy();
    expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();

    // 5. { ok: false, messageIt } failure return (applyRoomBagItem)
    const bagRes = await useRoomStore
      .getState()
      .applyRoomBagItem({ actorPlayerId: 'player-1' } as never);
    expect(bagRes.ok).toBe(false);
    expect(bagRes.messageIt).toBeTruthy();
    expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();

    // 6. { ok: false, summaryIt } failure return (applyRoomMedicineTreatment)
    const medRes = await useRoomStore.getState().applyRoomMedicineTreatment({
      actorPlayerId: 'player-1',
      targetPlayerId: 'player-1',
    } as never);
    expect(medRes.ok).toBe(false);
    expect(medRes.summaryIt).toBeTruthy();
    expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();

    // 7. { affectedCount: 0, affectedNames: [] } failure return (grantRoomGroupReward)
    const rewardRes = await useRoomStore
      .getState()
      .grantRoomGroupReward(['player-1'], { money: 100 } as never);
    expect(rewardRes).toEqual({ affectedCount: 0, affectedNames: [] });
    expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();

    // 8. { affectedCount: 0, affectedNames: [], totalFoodConsumed: 0 } (runRoomGroupRest)
    const restRes = await useRoomStore
      .getState()
      .runRoomGroupRest(['player-1'], {}, { mode: 'overnight' } as never);
    expect(restRes).toEqual({
      affectedCount: 0,
      affectedNames: [],
      totalFoodConsumed: 0,
    });
    expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();

    // 9. badge/ribbon/master edit failure returns
    const badgeRes = await useRoomStore
      .getState()
      .awardRoomPlayerBadge('player-1', 'Boulder Badge');
    expect(badgeRes).toEqual({ ok: false, added: false, totalBadges: 0 });
    const ribbonRes = await useRoomStore
      .getState()
      .awardRoomPlayerRibbon('player-1', 'Cool Ribbon');
    expect(ribbonRes).toEqual({ ok: false, added: false, totalRibbons: 0 });
    const masterEditRes = await useRoomStore
      .getState()
      .masterUpdateRoomPlayerTrainer('player-1', { money: 999 });
    expect(masterEditRes.ok).toBe(false);
    expect(masterEditRes.reason).toBeTruthy();
    expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();

    // Dirty local edit (money: 555) must still be preserved and flush when network recovers
    firestoreMocks.updateDoc.mockReset();
    firestoreMocks.updateDoc.mockResolvedValue(undefined);
    const retryRes = await useRoomStore.getState().flushPendingSync();
    expect(retryRes.ok).toBe(true);
    expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(1);
    const written = firestoreMocks.updateDoc.mock.calls[0][1] as Record<
      string,
      unknown
    >;
    expect(written['money']).toBe(555);
  });

  it('aborts joinRoom and createRoom when pre-transition flush fails, keeping current room active and retaining dirty edits', async () => {
    const originalDoc = await joinRoomAs('STAY-2001');
    expect(snapshotHandlers).toHaveLength(1);

    // Make unsynced local edit
    useGameStore.setState((state) => ({
      trainer: { ...state.trainer, money: 888 },
    }));

    firestoreMocks.updateDoc.mockRejectedValueOnce({
      code: 'unavailable',
      message: 'Offline during room switch',
    });

    // Attempt to switch rooms -> must abort
    const joined = await useRoomStore.getState().joinRoom('NEXT-2002', 'Ash');
    expect(joined).toBe(false);
    expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();
    expect(useRoomStore.getState().roomCode).toBe('STAY-2001');
    expect(useRoomStore.getState().errorMessage).toBeTruthy();
    // Listener must have been restored on STAY-2001
    expect(snapshotHandlers).toHaveLength(2);

    // Attempt to create a new room while flush still fails -> must also abort
    firestoreMocks.updateDoc.mockRejectedValueOnce({
      code: 'unavailable',
      message: 'Offline during room create',
    });
    const created = await useRoomStore.getState().createRoom('Ash');
    expect(created).toBe(false);
    expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();
    expect(useRoomStore.getState().roomCode).toBe('STAY-2001');
    expect(useRoomStore.getState().errorMessage).toBeTruthy();
    expect(snapshotHandlers).toHaveLength(3);

    // When connectivity returns and the restored listener receives a snapshot, preserved dirty edit flushes
    firestoreMocks.updateDoc.mockReset();
    firestoreMocks.updateDoc.mockResolvedValue(undefined);
    snapshotHandlers[2].onNext({
      exists: () => true,
      data: () => originalDoc,
      metadata: { fromCache: false, hasPendingWrites: false },
    });
    await Promise.resolve();

    expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(1);
    const written = firestoreMocks.updateDoc.mock.calls[0][1] as Record<
      string,
      unknown
    >;
    expect(written['money']).toBe(888);
  });

  it('still allows leaveRoom to exit when final flush fails while reporting the flush error', async () => {
    await joinRoomAs('EXIT-3001');
    useGameStore.setState((state) => ({
      trainer: { ...state.trainer, money: 321 },
    }));

    firestoreMocks.updateDoc.mockRejectedValueOnce({
      code: 'unavailable',
      message: 'Cannot flush before leave',
    });

    await useRoomStore.getState().leaveRoom();
    expect(useRoomStore.getState().status).toBe('disconnected');
    expect(useRoomStore.getState().roomCode).toBeNull();
    expect(useRoomStore.getState().errorMessage).toBeTruthy();
  });

  it('serializes concurrent flushPendingSync callers so both wait for Flush 1 and Flush 2 to settle', async () => {
    await joinRoomAs('SERL-4001');

    let resolveFlush1!: () => void;
    let resolveFlush2!: () => void;
    firestoreMocks.updateDoc
      .mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            resolveFlush1 = resolve;
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            resolveFlush2 = resolve;
          }),
      );

    // Trigger Flush 1
    useGameStore.setState((state) => ({
      trainer: { ...state.trainer, money: 200 },
    }));
    const flush1Promise = useRoomStore.getState().flushPendingSync();
    expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(1);

    // Make a second edit while Flush 1 is in flight
    useGameStore.setState((state) => ({
      trainer: { ...state.trainer, money: 300 },
    }));

    // Two concurrent callers await flushPendingSync while Flush 1 is in flight
    let callerAResolved = false;
    let callerBResolved = false;
    const callerA = useRoomStore
      .getState()
      .flushPendingSync()
      .then((res) => {
        callerAResolved = true;
        return res;
      });
    const callerB = useRoomStore
      .getState()
      .flushPendingSync()
      .then((res) => {
        callerBResolved = true;
        return res;
      });

    // Resolve Flush 1 -> Flush 2 starts, neither Caller A nor Caller B should resolve yet
    resolveFlush1();
    await flush1Promise;
    await Promise.resolve();
    await Promise.resolve();

    expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(2);
    expect(callerAResolved).toBe(false);
    expect(callerBResolved).toBe(false);

    // Resolve Flush 2 -> both Caller A and Caller B settle with { ok: true }
    resolveFlush2();
    const [resA, resB] = await Promise.all([callerA, callerB]);
    expect(resA.ok).toBe(true);
    expect(resB.ok).toBe(true);
    expect(callerAResolved).toBe(true);
    expect(callerBResolved).toBe(true);
  });

  it('does not delete Flush 2 in-flight patchId from pendingPatchIds when Flush 1 server snapshot arrives', async () => {
    const doc = await joinRoomAs('ECHO-5001');

    let resolveFlush2!: () => void;
    firestoreMocks.updateDoc
      .mockResolvedValueOnce(undefined)
      .mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            resolveFlush2 = resolve;
          }),
      );

    // Flush 1: money -> 200 (resolves immediately)
    useGameStore.setState((state) => ({
      trainer: { ...state.trainer, money: 200 },
    }));
    const flush1Res = await useRoomStore.getState().flushPendingSync();
    expect(flush1Res.ok).toBe(true);
    const patchId1 = (
      firestoreMocks.updateDoc.mock.calls[0][1] as Record<string, unknown>
    )['lastPatchId'] as string;
    expect(patchId1).toBeTruthy();

    // Flush 2: money -> 300 (remains in flight)
    useGameStore.setState((state) => ({
      trainer: { ...state.trainer, money: 300 },
    }));
    const flush2Promise = useRoomStore.getState().flushPendingSync();
    expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(2);
    const patchId2 = (
      firestoreMocks.updateDoc.mock.calls[1][1] as Record<string, unknown>
    )['lastPatchId'] as string;
    expect(patchId2).toBeTruthy();
    expect(patchId2).not.toBe(patchId1);

    // Flush 1 server-confirmed snapshot arrives while Flush 2 is still in flight,
    // carrying a concurrent remote update to untouched badges.
    snapshotHandlers[0].onNext({
      exists: () => true,
      data: () => ({
        ...doc,
        players: {
          ...doc.players,
          'player-1': {
            ...doc.players['player-1'],
            money: 200,
            badges: 2,
            lastPatchId: patchId1,
          },
        },
      }),
      metadata: { fromCache: false, hasPendingWrites: false },
    });

    // Local money stays 300 (protected by Flush 2) while untouched remote badges hydrate
    expect(useGameStore.getState().trainer.money).toBe(300);
    expect(useGameStore.getState().trainer.badges).toBe(2);

    // Resolve Flush 2
    resolveFlush2();
    const flush2Res = await flush2Promise;
    expect(flush2Res.ok).toBe(true);

    // Flush 2 optimistic echo (hasPendingWrites: true) arrives with stale money and a remote trainerName:
    // if patchId2 had been mistakenly cleared by Flush 1's snapshot, stale money (200) would overwrite 300.
    snapshotHandlers[0].onNext({
      exists: () => true,
      data: () => ({
        ...doc,
        players: {
          ...doc.players,
          'player-1': {
            ...doc.players['player-1'],
            money: 200,
            badges: 2,
            trainerName: 'Ash Master Rename',
            lastPatchId: patchId2,
          },
        },
      }),
      metadata: { fromCache: false, hasPendingWrites: true },
    });

    expect(useGameStore.getState().trainer.money).toBe(300);
    expect(useGameStore.getState().trainer.name).toBe('Ash Master Rename');

    // Flush 2 server-confirmed echo finalizes confirmation
    snapshotHandlers[0].onNext({
      exists: () => true,
      data: () => ({
        ...doc,
        players: {
          ...doc.players,
          'player-1': {
            ...doc.players['player-1'],
            money: 300,
            badges: 2,
            trainerName: 'Ash Master Rename',
            lastPatchId: patchId2,
          },
        },
      }),
      metadata: { fromCache: false, hasPendingWrites: false },
    });

    expect(useGameStore.getState().trainer.name).toBe('Ash Master Rename');
    expect(useGameStore.getState().trainer.money).toBe(300);
  });

  it('detects rapid A -> B -> A revert before roomDoc updates and writes A to Firestore', async () => {
    const doc = await joinRoomAs('RVRT-6001');
    // Initial state A: money === 100
    expect(useGameStore.getState().trainer.money).toBe(100);

    // Edit A -> B (100 -> 250) and flush without delivering onSnapshot (roomDoc still has 100)
    useGameStore.setState((state) => ({
      trainer: { ...state.trainer, money: 250 },
    }));
    const flush1Res = await useRoomStore.getState().flushPendingSync();
    expect(flush1Res.ok).toBe(true);
    expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(1);
    expect(
      (firestoreMocks.updateDoc.mock.calls[0][1] as Record<string, unknown>)[
        'money'
      ],
    ).toBe(250);
    expect(useRoomStore.getState().roomDoc?.players['player-1'].money).toBe(
      100,
    );

    // Revert B -> A (250 -> 100) before roomDoc updates
    useGameStore.setState((state) => ({
      trainer: { ...state.trainer, money: 100 },
    }));
    const flush2Res = await useRoomStore.getState().flushPendingSync();
    expect(flush2Res.ok).toBe(true);
    expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(2);
    const writtenRevert = firestoreMocks.updateDoc.mock.calls[1][1] as Record<
      string,
      unknown
    >;
    expect(writtenRevert['money']).toBe(100);
    const patchId2 = writtenRevert['lastPatchId'] as string;

    // Confirm Flush 2 via server snapshot, then receive a remote update to 500, then revert back to 100
    snapshotHandlers[0].onNext({
      exists: () => true,
      data: () => ({
        ...doc,
        players: {
          ...doc.players,
          'player-1': {
            ...doc.players['player-1'],
            money: 100,
            lastPatchId: patchId2,
          },
        },
      }),
      metadata: { fromCache: false, hasPendingWrites: false },
    });

    snapshotHandlers[0].onNext({
      exists: () => true,
      data: () => ({
        ...doc,
        players: {
          ...doc.players,
          'player-1': {
            ...doc.players['player-1'],
            money: 500,
            lastPatchId: 'remote-master-grant',
          },
        },
      }),
      metadata: { fromCache: false, hasPendingWrites: false },
    });
    expect(useGameStore.getState().trainer.money).toBe(500);

    // Editing 500 -> 100 after server confirmation must still emit a write (lastSentSelfSnapshot was cleared)
    useGameStore.setState((state) => ({
      trainer: { ...state.trainer, money: 100 },
    }));
    const flush3Res = await useRoomStore.getState().flushPendingSync();
    expect(flush3Res.ok).toBe(true);
    expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(3);
    expect(
      (firestoreMocks.updateDoc.mock.calls[2][1] as Record<string, unknown>)[
        'money'
      ],
    ).toBe(100);
  });

  it('writes only changed rest fields on flushPendingSync, cancels debounce timer, and suppresses Firestore echo', async () => {
    const doc = await joinRoomAs('REST-7001');
    const initialTrainer = useGameStore.getState().trainer;
    const initialTeam = useGameStore.getState().team;

    // Simulate handleApplyRest targeted merge (foodConsumed === 0, megaCharges 7 -> 10, team updated)
    useGameStore.setState((state) => ({
      trainer: {
        ...state.trainer,
        currentHp: 5,
        currentWill: 5,
        statuses: [],
        megaCharges: 7,
      },
    }));
    // Flush initial megaCharges=7 baseline and confirm via snapshot
    const setupFlush = await useRoomStore.getState().flushPendingSync();
    expect(setupFlush.ok).toBe(true);
    expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(1);
    const setupPayload = firestoreMocks.updateDoc.mock.calls[0][1] as Record<
      string,
      unknown
    >;
    const setupPatchId = setupPayload['lastPatchId'] as string;
    const syncedDoc = {
      ...doc,
      players: {
        ...doc.players,
        'player-1': {
          ...doc.players['player-1'],
          megaCharges: 7,
          lastPatchId: setupPatchId,
        },
      },
    };
    snapshotHandlers[0].onNext({
      exists: () => true,
      data: () => syncedDoc,
      metadata: { fromCache: false, hasPendingWrites: false },
    });
    firestoreMocks.updateDoc.mockClear();

    const restedTeam = [
      ...initialTeam,
      {
        instanceId: 'pk-rest-1',
        speciesId: 'pikachu',
        nickname: 'Pika',
        currentHp: 6,
        statuses: [],
      } as never,
    ];

    // Targeted rest merge preserves untouched references (pokedex, eggs, ribbons, badgeList, inventory, etc.)
    const beforeRestTrainer = useGameStore.getState().trainer;
    useGameStore.setState((state) => ({
      trainer: {
        ...state.trainer,
        currentHp: 6,
        currentWill: 6,
        statuses: [],
        megaCharges: 10,
      },
      team: restedTeam,
    }));

    const afterRestTrainer = useGameStore.getState().trainer;
    expect(afterRestTrainer.pokedex).toBe(beforeRestTrainer.pokedex);
    expect(afterRestTrainer.eggs).toBe(beforeRestTrainer.eggs);
    expect(afterRestTrainer.ribbons).toBe(beforeRestTrainer.ribbons);
    expect(afterRestTrainer.badgeList).toBe(beforeRestTrainer.badgeList);
    expect(afterRestTrainer.inventory).toBe(beforeRestTrainer.inventory);
    expect(afterRestTrainer.name).toBe(initialTrainer.name);

    const flushRes = await useRoomStore.getState().flushPendingSync();
    expect(flushRes.ok).toBe(true);
    expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(1);

    const writtenFields = firestoreMocks.updateDoc.mock.calls[0][1] as Record<
      string,
      unknown
    >;
    expect(writtenFields['team']).toEqual(restedTeam);
    expect(writtenFields['megaCharges']).toBe(10);
    expect(writtenFields['lastPatchId']).toBeTruthy();

    // Untouched PLAYER_SYNC_DATA_FIELDS must not be included in the Firestore write
    expect(writtenFields).not.toHaveProperty('trainerName');
    expect(writtenFields).not.toHaveProperty('trainerRank');
    expect(writtenFields).not.toHaveProperty('pcBox');
    expect(writtenFields).not.toHaveProperty('money');
    expect(writtenFields).not.toHaveProperty('inventory');
    expect(writtenFields).not.toHaveProperty('pokedex');
    expect(writtenFields).not.toHaveProperty('eggs');
    expect(writtenFields).not.toHaveProperty('ribbons');
    expect(writtenFields).not.toHaveProperty('badges');
    expect(writtenFields).not.toHaveProperty('badgeList');

    // Debounce timer was canceled: advancing past 250ms must not issue a second write
    await vi.advanceTimersByTimeAsync(500);
    expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(1);

    // Field-level echo suppression: optimistic echo protects flushed fields (megaCharges/team)
    // while hydrating concurrent remote updates to untouched fields (trainerName).
    const flushedPatchId = writtenFields['lastPatchId'] as string;
    snapshotHandlers[0].onNext({
      exists: () => true,
      data: () => ({
        ...syncedDoc,
        players: {
          ...syncedDoc.players,
          'player-1': {
            ...syncedDoc.players['player-1'],
            trainerName: 'Remote Master Rename',
            megaCharges: 7,
            team: initialTeam,
            lastPatchId: flushedPatchId,
          },
        },
      }),
      metadata: { fromCache: false, hasPendingWrites: true },
    });
    expect(useGameStore.getState().trainer.megaCharges).toBe(10);
    expect(useGameStore.getState().team).toEqual(restedTeam);
    expect(useGameStore.getState().trainer.name).toBe('Remote Master Rename');

    // Server-confirmed echo keeps rested values and does not trigger another Firestore write
    snapshotHandlers[0].onNext({
      exists: () => true,
      data: () => ({
        ...syncedDoc,
        players: {
          ...syncedDoc.players,
          'player-1': {
            ...syncedDoc.players['player-1'],
            trainerName: 'Remote Master Rename',
            megaCharges: 10,
            team: restedTeam,
            lastPatchId: flushedPatchId,
          },
        },
      }),
      metadata: { fromCache: false, hasPendingWrites: false },
    });
    expect(useGameStore.getState().trainer.megaCharges).toBe(10);
    expect(useGameStore.getState().team).toMatchObject(restedTeam);
    expect(useGameStore.getState().trainer.name).toBe('Remote Master Rename');
    await vi.advanceTimersByTimeAsync(500);
    expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(1);
  });

  it('hydrates concurrent remote updates to untouched fields on matched echo and avoids stale partial baselines on subsequent edits', async () => {
    const doc = await joinRoomAs('ECHO-7010');
    firestoreMocks.updateDoc.mockClear();

    // Flush 1: player edits money (100 -> 250)
    useGameStore.setState((state) => ({
      trainer: { ...state.trainer, money: 250 },
    }));
    const flush1Res = await useRoomStore.getState().flushPendingSync();
    expect(flush1Res.ok).toBe(true);
    const patchId1 = (
      firestoreMocks.updateDoc.mock.calls[0][1] as Record<string, unknown>
    )['lastPatchId'] as string;

    // Flush 2: player edits money again (250 -> 300) so patchId2 stays pending when patchId1 confirms
    useGameStore.setState((state) => ({
      trainer: { ...state.trainer, money: 300 },
    }));
    const flush2Res = await useRoomStore.getState().flushPendingSync();
    expect(flush2Res.ok).toBe(true);
    const patchId2 = (
      firestoreMocks.updateDoc.mock.calls[1][1] as Record<string, unknown>
    )['lastPatchId'] as string;

    const giftedTeam = [
      {
        instanceId: 'pk-gift-1',
        speciesId: 'eevee',
        nickname: 'Eevee Regalo',
        currentHp: 5,
      } as never,
    ];

    // Matched echo for patchId1 arrives with concurrent Master updates merged into untouched fields
    snapshotHandlers[0].onNext({
      exists: () => true,
      data: () => ({
        ...doc,
        players: {
          ...doc.players,
          'player-1': {
            ...doc.players['player-1'],
            money: 250,
            team: giftedTeam,
            badges: 3,
            inventory: { pozione: 5 },
            trainerName: 'Ash Campione',
            lastPatchId: patchId1,
          },
        },
      }),
      metadata: { fromCache: false, hasPendingWrites: false },
    });

    // All untouched remote fields hydrate immediately while money stays at Flush 2's value (300)
    expect(useGameStore.getState().team).toMatchObject(giftedTeam);
    expect(useGameStore.getState().trainer.badges).toBe(3);
    expect(useGameStore.getState().trainer.inventory).toEqual({ pozione: 5 });
    expect(useGameStore.getState().trainer.name).toBe('Ash Campione');
    expect(useGameStore.getState().trainer.money).toBe(300);

    // While patchId2 is still unconfirmed (so partial lastSentSelfSnapshot is still active),
    // editing badges back to the pre-remote value (0) must diff against the hydrated remote badges (3),
    // not a stale pre-remote baseline (0), and write badges: 0 to Firestore.
    useGameStore.setState((state) => ({
      trainer: { ...state.trainer, badges: 0 },
    }));
    const flush3Res = await useRoomStore.getState().flushPendingSync();
    expect(flush3Res.ok).toBe(true);
    expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(3);
    const flush3Payload = firestoreMocks.updateDoc.mock.calls[2][1] as Record<
      string,
      unknown
    >;
    expect(flush3Payload['badges']).toBe(0);
    expect(flush3Payload).not.toHaveProperty('team');
    expect(flush3Payload).not.toHaveProperty('inventory');
    expect(flush3Payload).not.toHaveProperty('trainerName');
    expect(patchId2).toBeTruthy();
  });

  it('protects Flush 2 value when Flush 1 confirms after Flush 2 updateDoc already resolved', async () => {
    const doc = await joinRoomAs('ECHO-7011');
    firestoreMocks.updateDoc.mockClear();

    // Flush 1: money -> 200 (resolves immediately)
    useGameStore.setState((state) => ({
      trainer: { ...state.trainer, money: 200 },
    }));
    expect((await useRoomStore.getState().flushPendingSync()).ok).toBe(true);
    const patchId1 = (
      firestoreMocks.updateDoc.mock.calls[0][1] as Record<string, unknown>
    )['lastPatchId'] as string;

    // Flush 2: money -> 300 (also resolves immediately before Flush 1 snapshot arrives)
    useGameStore.setState((state) => ({
      trainer: { ...state.trainer, money: 300 },
    }));
    expect((await useRoomStore.getState().flushPendingSync()).ok).toBe(true);
    const patchId2 = (
      firestoreMocks.updateDoc.mock.calls[1][1] as Record<string, unknown>
    )['lastPatchId'] as string;

    // Flush 1 server snapshot arrives first with money: 200 and concurrent remote badges: 4
    snapshotHandlers[0].onNext({
      exists: () => true,
      data: () => ({
        ...doc,
        players: {
          ...doc.players,
          'player-1': {
            ...doc.players['player-1'],
            money: 200,
            badges: 4,
            lastPatchId: patchId1,
          },
        },
      }),
      metadata: { fromCache: false, hasPendingWrites: false },
    });

    // Money must remain 300 because patchId2 is still unconfirmed, while badges hydrates to 4
    expect(useGameStore.getState().trainer.money).toBe(300);
    expect(useGameStore.getState().trainer.badges).toBe(4);

    // Flush 2 server snapshot confirms patchId2
    snapshotHandlers[0].onNext({
      exists: () => true,
      data: () => ({
        ...doc,
        players: {
          ...doc.players,
          'player-1': {
            ...doc.players['player-1'],
            money: 300,
            badges: 4,
            lastPatchId: patchId2,
          },
        },
      }),
      metadata: { fromCache: false, hasPendingWrites: false },
    });
    expect(useGameStore.getState().trainer.money).toBe(300);

    // Subsequent remote Master update to money hydrates normally after patchId2 confirmed
    snapshotHandlers[0].onNext({
      exists: () => true,
      data: () => ({
        ...doc,
        players: {
          ...doc.players,
          'player-1': {
            ...doc.players['player-1'],
            money: 550,
            badges: 4,
            lastPatchId: 'master-money-reward',
          },
        },
      }),
      metadata: { fromCache: false, hasPendingWrites: false },
    });
    expect(useGameStore.getState().trainer.money).toBe(550);
  });

  it('protects a recently flushed field when a non-matching remote snapshot arrives between syncPlayerEntry resolution and onSnapshot confirmation', async () => {
    const doc = await joinRoomAs('ECHO-7012');
    firestoreMocks.updateDoc.mockClear();

    // Player edits money and flushes; updateDoc resolves immediately before any onSnapshot arrives
    useGameStore.setState((state) => ({
      trainer: { ...state.trainer, money: 250 },
    }));
    expect((await useRoomStore.getState().flushPendingSync()).ok).toBe(true);
    expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(1);

    // A non-matching remote snapshot arrives with stale money (100) and updated remote badges/inventory
    snapshotHandlers[0].onNext({
      exists: () => true,
      data: () => ({
        ...doc,
        players: {
          ...doc.players,
          'player-1': {
            ...doc.players['player-1'],
            money: 100,
            badges: 2,
            inventory: { superpozione: 3 },
            lastPatchId: 'master-interleaved-patch',
          },
        },
      }),
      metadata: { fromCache: false, hasPendingWrites: false },
    });

    // Recently flushed money stays protected at 250 while untouched remote fields hydrate
    expect(useGameStore.getState().trainer.money).toBe(250);
    expect(useGameStore.getState().trainer.badges).toBe(2);
    expect(useGameStore.getState().trainer.inventory).toEqual({
      superpozione: 3,
    });
  });

  it('applies subsequent Master edits after a no-op 3-way merge on a server-priority field (trainerRank)', async () => {
    const doc = await joinRoomAs('ECHO-7013');
    // Disable legacy updateDoc mock so syncPlayerEntry executes the transactional path
    firestoreMocks.updateDoc.mockReset();

    const remoteAfterMasterFirstEdit = {
      ...doc.players['player-1'],
      trainerRank: 'ace' as const,
      lastPatchId: 'master-rank-1',
    };
    const txUpdate = vi.fn();
    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({
            exists: () => true,
            data: () => structuredClone(remoteAfterMasterFirstEdit),
          }),
          update: txUpdate,
          set: vi.fn(),
        }),
    );

    // Player locally edits server-priority trainerRank while Master concurrently sets it to 'ace'
    useGameStore.setState((state) => ({
      trainer: { ...state.trainer, rank: 'rookie' },
    }));
    expect((await useRoomStore.getState().flushPendingSync()).ok).toBe(true);
    expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(1);
    expect(txUpdate).not.toHaveBeenCalled();
    expect(useGameStore.getState().trainer.rank).toBe('ace');

    // Master makes a second edit to trainerRank; unwritten patchId must not block it
    snapshotHandlers[0].onNext({
      exists: () => true,
      data: () => ({
        ...doc,
        players: {
          ...doc.players,
          'player-1': {
            ...remoteAfterMasterFirstEdit,
            trainerRank: 'master',
            lastPatchId: 'master-rank-2',
          },
        },
      }),
      metadata: { fromCache: false, hasPendingWrites: false },
    });

    expect(useGameStore.getState().trainer.rank).toBe('master');
  });

  it('retains pendingPatchFieldsById protection after a transactional syncPlayerEntry write until snapshot confirmation', async () => {
    const doc = await joinRoomAs('ECHO-7014');
    firestoreMocks.updateDoc.mockReset();

    const txUpdate = vi.fn();
    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({
            exists: () => true,
            data: () => structuredClone(doc.players['player-1']),
          }),
          update: txUpdate,
          set: vi.fn(),
        }),
    );

    useGameStore.setState((state) => ({
      trainer: { ...state.trainer, money: 320 },
    }));
    expect((await useRoomStore.getState().flushPendingSync()).ok).toBe(true);
    expect(txUpdate).toHaveBeenCalledTimes(1);

    // Interleaved non-matching remote snapshot with stale money must not overwrite the written local edit
    snapshotHandlers[0].onNext({
      exists: () => true,
      data: () => ({
        ...doc,
        players: {
          ...doc.players,
          'player-1': {
            ...doc.players['player-1'],
            money: 100,
            badges: 3,
            lastPatchId: 'master-interleaved-tx',
          },
        },
      }),
      metadata: { fromCache: false, hasPendingWrites: false },
    });

    expect(useGameStore.getState().trainer.money).toBe(320);
    expect(useGameStore.getState().trainer.badges).toBe(3);
  });

  it('removes pending patchId when active roomCode changes before syncPlayerEntry resolves', async () => {
    const doc = await joinRoomAs('ECHO-7015');
    firestoreMocks.updateDoc.mockReset();

    let releaseTx!: () => void;
    const txGate = new Promise<void>((resolve) => {
      releaseTx = resolve;
    });
    const txUpdate = vi.fn();
    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) => {
        await txGate;
        return cb({
          get: async () => ({
            exists: () => true,
            data: () => structuredClone(doc.players['player-1']),
          }),
          update: txUpdate,
          set: vi.fn(),
        });
      },
    );

    useGameStore.setState((state) => ({
      trainer: { ...state.trainer, money: 450 },
    }));
    const flushPromise = useRoomStore.getState().flushPendingSync();
    await Promise.resolve();

    // Active roomCode changes before syncPlayerEntry resolves
    useRoomStore.setState({ roomCode: 'OTHER-ROOM' });
    releaseTx();
    expect((await flushPromise).ok).toBe(true);

    // Restore roomCode and deliver a remote Master update: orphaned patchId must have been removed
    useRoomStore.setState({ roomCode: 'ECHO-7015' });
    snapshotHandlers[0].onNext({
      exists: () => true,
      data: () => ({
        ...doc,
        players: {
          ...doc.players,
          'player-1': {
            ...doc.players['player-1'],
            money: 777,
            lastPatchId: 'master-money-after-room-change',
          },
        },
      }),
      metadata: { fromCache: false, hasPendingWrites: false },
    });

    expect(useGameStore.getState().trainer.money).toBe(777);
  });

  it('hydrates remote Master edits to recently flushed money and team on a coalesced server snapshot without rolling them back on the next local edit', async () => {
    const doc = await joinRoomAs('ECHO-7016');
    firestoreMocks.updateDoc.mockReset();

    const localTeam = [
      {
        instanceId: 'pk-coalesced-1',
        speciesId: 'pikachu',
        nickname: 'LocalPika',
        currentHp: 3,
        currentWill: 2,
        happiness: 2,
        loyalty: 2,
        trainingPoints: 0,
        statuses: [],
        chargingMove: null,
        outOfRange: null,
      } as never,
    ];
    const masterTeam = [
      {
        instanceId: 'pk-coalesced-1',
        speciesId: 'pikachu',
        nickname: 'MasterPika',
        currentHp: 6,
        currentWill: 3,
        happiness: 3,
        loyalty: 3,
        trainingPoints: 0,
        statuses: [],
        chargingMove: null,
        outOfRange: null,
      } as never,
    ];

    const firstTxUpdate = vi.fn();
    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({
            exists: () => true,
            data: () => structuredClone(doc.players['player-1']),
          }),
          update: firstTxUpdate,
          set: vi.fn(),
        }),
    );

    // Player edits money and team and flushes; transaction resolves before onSnapshot echoes
    useGameStore.setState((state) => ({
      trainer: { ...state.trainer, money: 250 },
      team: localTeam,
    }));
    expect((await useRoomStore.getState().flushPendingSync()).ok).toBe(true);
    expect(firstTxUpdate).toHaveBeenCalledTimes(1);

    // Coalesced server snapshot arrives with Master's newer edits to money and team
    const masterCoalescedPlayer = {
      ...doc.players['player-1'],
      money: 500,
      team: masterTeam,
      lastPatchId: 'master-coalesced-patch',
    };
    snapshotHandlers[0].onNext({
      exists: () => true,
      data: () => ({
        ...doc,
        players: {
          ...doc.players,
          'player-1': masterCoalescedPlayer,
        },
      }),
      metadata: { fromCache: false, hasPendingWrites: false },
    });

    // Master edits must hydrate into useGameStore rather than being dropped by stale pending-patch protection
    expect(useGameStore.getState().trainer.money).toBe(500);
    expect(useGameStore.getState().team).toEqual(masterTeam);

    // Subsequent local edit to another field must not roll back the Master's money/team edits on Firestore
    const secondTxUpdate = vi.fn();
    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({
            exists: () => true,
            data: () => structuredClone(masterCoalescedPlayer),
          }),
          update: secondTxUpdate,
          set: vi.fn(),
        }),
    );

    useGameStore.setState((state) => ({
      trainer: { ...state.trainer, badges: 5 },
    }));
    expect((await useRoomStore.getState().flushPendingSync()).ok).toBe(true);
    expect(secondTxUpdate).toHaveBeenCalledTimes(1);
    const secondWrittenFields = secondTxUpdate.mock.calls[0][1] as Record<
      string,
      unknown
    >;
    expect(secondWrittenFields['badges']).toBe(5);
    expect(secondWrittenFields).not.toHaveProperty('money');
    expect(secondWrittenFields).not.toHaveProperty('team');
    expect(useGameStore.getState().trainer.money).toBe(500);
    expect(useGameStore.getState().team).toEqual(masterTeam);
  });

  it('keeps a dirty local edit protected on a recently flushed field when a coalesced server snapshot arrives', async () => {
    const doc = await joinRoomAs('ECHO-7017');
    firestoreMocks.updateDoc.mockClear();

    // Flush an initial local edit to money
    useGameStore.setState((state) => ({
      trainer: { ...state.trainer, money: 250 },
    }));
    expect((await useRoomStore.getState().flushPendingSync()).ok).toBe(true);
    expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(1);

    // Make a new dirty local edit to money before the server snapshot arrives
    useGameStore.setState((state) => ({
      trainer: { ...state.trainer, money: 375 },
    }));

    // Coalesced server snapshot arrives with a different remote money value and updated badges
    snapshotHandlers[0].onNext({
      exists: () => true,
      data: () => ({
        ...doc,
        players: {
          ...doc.players,
          'player-1': {
            ...doc.players['player-1'],
            money: 500,
            badges: 3,
            lastPatchId: 'master-coalesced-dirty',
          },
        },
      }),
      metadata: { fromCache: false, hasPendingWrites: false },
    });

    // Dirty local money stays protected while untouched remote badges hydrate
    expect(useGameStore.getState().trainer.money).toBe(375);
    expect(useGameStore.getState().trainer.badges).toBe(3);
  });

  it('keeps an in-flight local edit protected when a server snapshot arrives before the flush resolves', async () => {
    const doc = await joinRoomAs('ECHO-7018');
    firestoreMocks.updateDoc.mockReset();

    let releaseTx!: () => void;
    const txGate = new Promise<void>((resolve) => {
      releaseTx = resolve;
    });
    const txUpdate = vi.fn();
    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) => {
        await txGate;
        return cb({
          get: async () => ({
            exists: () => true,
            data: () => structuredClone(doc.players['player-1']),
          }),
          update: txUpdate,
          set: vi.fn(),
        });
      },
    );

    useGameStore.setState((state) => ({
      trainer: { ...state.trainer, money: 250 },
    }));
    const flushPromise = useRoomStore.getState().flushPendingSync();
    await Promise.resolve();

    // Server snapshot arrives while activeLocalSyncFlushPromise is still in flight
    snapshotHandlers[0].onNext({
      exists: () => true,
      data: () => ({
        ...doc,
        players: {
          ...doc.players,
          'player-1': {
            ...doc.players['player-1'],
            money: 500,
            badges: 4,
            lastPatchId: 'master-while-inflight',
          },
        },
      }),
      metadata: { fromCache: false, hasPendingWrites: false },
    });

    expect(useGameStore.getState().trainer.money).toBe(250);
    expect(useGameStore.getState().trainer.badges).toBe(4);

    releaseTx();
    expect((await flushPromise).ok).toBe(true);
  });

  it('returns { ok: true } without calling updateDoc on no-op diff, and { ok: false } when previousRemote is missing', async () => {
    const doc = await joinRoomAs('EDGE-7002');
    firestoreMocks.updateDoc.mockClear();

    // Create a new inventory reference with identical contents to remote -> no-op diff
    useGameStore.setState((state) => ({
      trainer: {
        ...state.trainer,
        inventory: { ...state.trainer.inventory },
      },
    }));
    const noopRes = await useRoomStore.getState().flushPendingSync();
    expect(noopRes).toEqual({ ok: true });
    expect(firestoreMocks.updateDoc).not.toHaveBeenCalled();

    // Missing previousRemote player entry -> returns { ok: false, errorMessage } and retains dirty fields
    useGameStore.setState((state) => ({
      trainer: { ...state.trainer, money: 999 },
    }));
    useRoomStore.setState({
      roomDoc: {
        ...doc,
        players: {
          'host-1': doc.players['host-1'],
        },
      },
    });
    const missingRes = await useRoomStore.getState().flushPendingSync();
    expect(missingRes.ok).toBe(false);
    expect(missingRes.errorMessage).toBeTruthy();
    expect(firestoreMocks.updateDoc).not.toHaveBeenCalled();

    // Restoring roomDoc.players['player-1'] allows retrying the retained dirty edit
    useRoomStore.setState({ roomDoc: doc });
    const retryRes = await useRoomStore.getState().flushPendingSync();
    expect(retryRes.ok).toBe(true);
    expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(1);
    expect(
      (firestoreMocks.updateDoc.mock.calls[0][1] as Record<string, unknown>)[
        'money'
      ],
    ).toBe(999);
  });

  it('syncs all 15 trainerSheet fields to Firestore and restores them on rejoin and reconnect without mutating liveBackup', async () => {
    // Establish distinct local trainer data before entering Live Room
    useGameStore.getState().updateTrainer({
      name: 'LocalHero',
      concept: 'Local Concept',
      ageGroup: 'adult',
      nature: 'Calma',
      strength: 4,
    });
    const localTrainerBeforeJoin = useGameStore.getState().trainer;

    const initialDoc = await joinRoomAs('SHET-8001');
    firestoreMocks.updateDoc.mockClear();

    const editedStatuses = [
      { id: 'burn1' as const, roundsElapsed: 1, treatmentSuccesses: 0 },
    ];
    const editedSocial = {
      tough: 3,
      cool: 4,
      beauty: 2,
      cute: 1,
      clever: 3,
    };
    const editedSkills = {
      brawl: 2,
      throw: 4,
      alert: 3,
      athletic: 1,
      nature: 2,
      empathy: 3,
      science: 2,
    };
    const editedExtraSkills = [
      { id: 'extra-1', name: 'Navigazione', value: 3 },
    ];
    const editedMilestones = [
      { id: 'ms-custom', label: 'Esplora la Grotta', completed: true },
    ];

    useGameStore.getState().updateTrainer({
      concept: 'Ricercatore sul Campo',
      ageGroup: 'senior',
      nature: 'Sicura',
      strength: 3,
      dexterity: 4,
      vitality: 3,
      insight: 4,
      currentHp: 5,
      currentWill: 6,
      statuses: editedStatuses,
      socialAttributes: editedSocial,
      skills: editedSkills,
      throwSkill: 4,
      extraSkills: editedExtraSkills,
      milestones: editedMilestones,
    });

    await vi.advanceTimersByTimeAsync(300);
    expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(1);

    const writtenFields = firestoreMocks.updateDoc.mock.calls[0][1] as Record<
      string,
      unknown
    >;
    expect(writtenFields['trainerSheet']).toEqual({
      concept: 'Ricercatore sul Campo',
      ageGroup: 'senior',
      nature: 'Sicura',
      currentHp: 5,
      currentWill: 6,
      statuses: editedStatuses,
      strength: 3,
      dexterity: 4,
      vitality: 3,
      insight: 4,
      socialAttributes: editedSocial,
      skills: editedSkills,
      throwSkill: 4,
      extraSkills: editedExtraSkills,
      milestones: editedMilestones,
    });
    expect(writtenFields).not.toHaveProperty('money');

    // liveBackup must remain untouched
    expect(useGameStore.getState().liveBackup?.trainer).toEqual(
      localTrainerBeforeJoin,
    );

    const persistedRemoteDoc = {
      ...initialDoc,
      players: {
        ...initialDoc.players,
        'player-1': {
          ...initialDoc.players['player-1'],
          trainerSheet: writtenFields['trainerSheet'],
        },
      },
    };

    // Leave and rejoin: local trainer is restored on leave, then all 15 fields come back on rejoin
    await useRoomStore.getState().leaveRoom();
    expect(useGameStore.getState().trainer).toEqual(localTrainerBeforeJoin);

    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({ exists: () => true, data: () => persistedRemoteDoc }),
          update: vi.fn(),
          set: vi.fn(),
        }),
    );
    const rejoined = await useRoomStore.getState().joinRoom('SHET-8001', 'Ash');
    expect(rejoined).toBe(true);

    const rehydrated = useGameStore.getState().trainer;
    expect(rehydrated.concept).toBe('Ricercatore sul Campo');
    expect(rehydrated.ageGroup).toBe('senior');
    expect(rehydrated.nature).toBe('Sicura');
    expect(rehydrated.currentHp).toBe(5);
    expect(rehydrated.currentWill).toBe(6);
    expect(rehydrated.statuses).toEqual(editedStatuses);
    expect(rehydrated.strength).toBe(3);
    expect(rehydrated.dexterity).toBe(4);
    expect(rehydrated.vitality).toBe(3);
    expect(rehydrated.insight).toBe(4);
    expect(rehydrated.socialAttributes).toEqual(editedSocial);
    expect(rehydrated.skills).toEqual(editedSkills);
    expect(rehydrated.throwSkill).toBe(4);
    expect(rehydrated.extraSkills).toEqual(editedExtraSkills);
    expect(rehydrated.milestones).toEqual(editedMilestones);
    expect(useGameStore.getState().liveBackup?.trainer).toEqual(
      localTrainerBeforeJoin,
    );

    // Simulate page refresh + reconnectSavedRoom
    await useRoomStore.getState().leaveRoom();
    useRoomStore.setState({
      savedRoomCode: 'SHET-8001',
      savedRole: 'player',
      status: 'disconnected',
      roomCode: null,
      roomDoc: null,
    });
    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({ exists: () => true, data: () => persistedRemoteDoc }),
          update: vi.fn(),
          set: vi.fn(),
        }),
    );
    await useRoomStore.getState().reconnectSavedRoom();
    expect(useRoomStore.getState().status).toBe('connected');
    expect(useGameStore.getState().trainer.concept).toBe('Ricercatore sul Campo');
    expect(useGameStore.getState().trainer.milestones).toEqual(editedMilestones);
    expect(useGameStore.getState().liveBackup?.trainer).toEqual(
      localTrainerBeforeJoin,
    );
  });

  it('guards resetLocalSession while liveBackup !== null and ignores live-to-local resetToDefaults transitions in Firestore sync', async () => {
    await joinRoomAs('GURD-8002');
    firestoreMocks.updateDoc.mockClear();

    const beforeResetState = useGameStore.getState();
    expect(beforeResetState.liveBackup).not.toBeNull();

    // resetLocalSession must refuse to run while connected to a Live Room
    const blockedRes = useGameStore.getState().resetLocalSession();
    expect(blockedRes.ok).toBe(false);
    if (!blockedRes.ok) {
      expect(blockedRes.error).toContain('Stanza Live');
    }
    expect(useGameStore.getState().liveBackup).toEqual(
      beforeResetState.liveBackup,
    );
    expect(useGameStore.getState().trainer).toEqual(beforeResetState.trainer);
    expect(useGameStore.getState().team).toEqual(beforeResetState.team);
    await vi.advanceTimersByTimeAsync(500);
    expect(firestoreMocks.updateDoc).not.toHaveBeenCalled();

    // resetToDefaults clears liveBackup (for teardown/P4-C07) without writing empty data to Firestore
    useGameStore.getState().resetToDefaults();
    expect(useGameStore.getState().liveBackup).toBeNull();
    await vi.advanceTimersByTimeAsync(500);
    expect(firestoreMocks.updateDoc).not.toHaveBeenCalled();
  });
});

describe('useRoomStore hydration gate on offline reload', () => {
  let snapshotHandlers: SnapshotHandlers[];
  let playersSnapshotHandlers: SnapshotHandlers[];

  function makePlayersQuerySnapshot(
    players: Record<string, unknown>,
    metadata: { fromCache: boolean; hasPendingWrites: boolean },
  ) {
    return {
      docs: Object.entries(players).map(([id, data]) => ({
        id,
        data: () => data,
      })),
      metadata,
    };
  }

  beforeEach(async () => {
    vi.useFakeTimers();
    snapshotHandlers = [];
    playersSnapshotHandlers = [];
    firestoreMocks.runTransaction.mockReset();
    firestoreMocks.updateDoc.mockReset();
    firestoreMocks.updateDoc.mockResolvedValue(undefined);
    firestoreMocks.setDoc.mockReset();
    firestoreMocks.setDoc.mockResolvedValue(undefined);
    firestoreMocks.onSnapshot.mockReset();
    firestoreMocks.onSnapshot.mockImplementation(
      (
        ref: unknown,
        _opts: unknown,
        onNext: (snap: unknown) => void,
        onError: (err: unknown) => void,
      ) => {
        const unsubscribe = vi.fn();
        const typedRef = ref as { type?: string; path?: string } | null;
        if (typedRef?.type === 'collection') {
          if (typedRef.path?.endsWith('/players')) {
            playersSnapshotHandlers.push({ onNext, onError, unsubscribe });
          }
        } else {
          snapshotHandlers.push({ onNext, onError, unsubscribe });
        }
        return unsubscribe;
      },
    );

    authMocks.authInstance.currentUser = { uid: 'test-anon-uid' };
    authMocks.signInAnonymously.mockReset();
    authMocks.signInAnonymously.mockImplementation(async () => {
      authMocks.authInstance.currentUser = { uid: 'test-anon-uid' };
      return { user: { uid: 'test-anon-uid' } };
    });

    await useRoomStore.getState().leaveRoom();
    useGameStore.getState().resetLocalSession();
    useRoomStore.setState({
      playerId: 'player-1',
      savedRoomCode: null,
      savedRole: null,
      status: 'disconnected',
      roomCode: null,
      role: null,
      roomDoc: null,
      isFromCache: false,
      isOnline: true,
      hasHydratedRemoteSelf: false,
      hostAuthMismatch: false,
      errorMessage: null,
      pendingNameConflict: null,
    });
  });

  afterEach(async () => {
    await useRoomStore.getState().leaveRoom();
    vi.useRealTimers();
  });

  it('ignores local edits during offline reconnectSavedRoom before first server snapshot, hydrates all fields completely, and never writes placeholder data on reconnect', async () => {
    authMocks.authInstance.currentUser = null;
    useRoomStore.setState({
      isOnline: false,
      savedRoomCode: 'HYDR-9001',
      savedRole: 'player',
      status: 'disconnected',
      roomCode: null,
      roomDoc: null,
      hasHydratedRemoteSelf: false,
    });

    // Cold offline reload enters live session with empty placeholders
    await useRoomStore.getState().reconnectSavedRoom();
    expect(useRoomStore.getState().status).toBe('reconnecting');
    expect(useRoomStore.getState().roomCode).toBe('HYDR-9001');
    expect(useRoomStore.getState().roomDoc).toBeNull();
    expect(useRoomStore.getState().hasHydratedRemoteSelf).toBe(false);
    expect(snapshotHandlers).toHaveLength(1);

    // Attempt local edits against unhydrated placeholders
    useGameStore.setState((state) => ({
      trainer: {
        ...state.trainer,
        name: 'Placeholder Edit',
        money: 9999,
        inventory: { 'poke-ball': 42 },
        badges: 7,
      },
    }));

    await vi.advanceTimersByTimeAsync(500);
    expect(firestoreMocks.updateDoc).not.toHaveBeenCalled();

    // Connectivity returns and listener recovers with auth
    useRoomStore.getState().setOnlineStatus(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(snapshotHandlers).toHaveLength(2);
    expect(useRoomStore.getState().hasHydratedRemoteSelf).toBe(false);

    // First authoritative server snapshot arrives with real saved Firestore player data
    const remoteDoc = makeRoomDoc('HYDR-9001', 'player-1', 'Misty Saved');
    const savedPokemon = {
      instanceId: 'poke-starmie-1',
      speciesId: 'starmie',
      nickname: 'Starmie',
    } as never;
    remoteDoc.players['player-1'] = {
      ...remoteDoc.players['player-1'],
      trainerName: 'Misty Saved',
      money: 3450,
      inventory: { 'super-potion': 5, 'great-ball': 3 },
      badges: 3,
      team: [savedPokemon],
      lastPatchId: 'patch-saved-remote',
    };

    snapshotHandlers[1].onNext({
      exists: () => true,
      data: () => remoteDoc,
      metadata: { fromCache: false, hasPendingWrites: false },
    });

    await vi.advanceTimersByTimeAsync(500);

    // All remote fields hydrated completely (nothing skipped by pre-hydration edits)
    expect(useRoomStore.getState().status).toBe('connected');
    expect(useRoomStore.getState().hasHydratedRemoteSelf).toBe(true);
    expect(useGameStore.getState().trainer.name).toBe('Misty Saved');
    expect(useGameStore.getState().trainer.money).toBe(3450);
    expect(useGameStore.getState().trainer.inventory).toEqual({
      'super-potion': 5,
      'great-ball': 3,
    });
    expect(useGameStore.getState().trainer.badges).toBe(3);
    expect(useGameStore.getState().team).toEqual([
      expect.objectContaining({
        instanceId: 'poke-starmie-1',
        speciesId: 'starmie',
        nickname: 'Starmie',
      }),
    ]);

    // Placeholder data was NEVER written to Firestore
    expect(firestoreMocks.updateDoc).not.toHaveBeenCalled();
  });

  it('does not write placeholder fields on flushPendingSync or leaveRoom while unhydrated and cleanly restores liveBackup', async () => {
    // Establish distinct local offline save before offline room reconnect
    useGameStore.setState((state) => ({
      trainer: {
        ...state.trainer,
        name: 'Local Brock',
        money: 1250,
        inventory: { potion: 4 },
      },
    }));

    useRoomStore.setState({
      isOnline: false,
      savedRoomCode: 'HYDR-9002',
      savedRole: 'player',
      status: 'disconnected',
      roomCode: null,
      roomDoc: null,
      hasHydratedRemoteSelf: false,
    });

    await useRoomStore.getState().reconnectSavedRoom();
    expect(useRoomStore.getState().hasHydratedRemoteSelf).toBe(false);
    expect(useGameStore.getState().liveBackup).not.toBeNull();

    // Edit placeholder state while unhydrated
    useGameStore.setState((state) => ({
      trainer: {
        ...state.trainer,
        name: 'Corrupted Placeholder',
        money: 1,
      },
    }));

    // Explicit flushPendingSync while unhydrated succeeds as a no-op without calling updateDoc
    const flushRes = await useRoomStore.getState().flushPendingSync();
    expect(flushRes.ok).toBe(true);
    expect(firestoreMocks.updateDoc).not.toHaveBeenCalled();

    // Leaving room while unhydrated does not write placeholders and cleanly restores liveBackup
    await useRoomStore.getState().leaveRoom();
    expect(firestoreMocks.updateDoc).not.toHaveBeenCalled();
    expect(useRoomStore.getState().status).toBe('disconnected');
    expect(useRoomStore.getState().roomCode).toBeNull();
    expect(useRoomStore.getState().hasHydratedRemoteSelf).toBe(false);
    expect(useRoomStore.getState().errorMessage).toBeNull();
    expect(useGameStore.getState().liveBackup).toBeNull();
    expect(useGameStore.getState().trainer.name).toBe('Local Brock');
    expect(useGameStore.getState().trainer.money).toBe(1250);
    expect(useGameStore.getState().trainer.inventory).toEqual({ potion: 4 });
  });

  it('still queues offline edits made after hasHydratedRemoteSelf becomes true and flushes them on setOnlineStatus(true)', async () => {
    const doc = makeRoomDoc('HYDR-9003', 'player-1', 'Ash');
    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({ exists: () => true, data: () => doc }),
          update: vi.fn(),
          set: vi.fn(),
        }),
    );

    const joined = await useRoomStore.getState().joinRoom('HYDR-9003', 'Ash');
    expect(joined).toBe(true);
    expect(useRoomStore.getState().hasHydratedRemoteSelf).toBe(true);
    expect(useRoomStore.getState().roomDoc).not.toBeNull();

    // Go offline mid-session after hydration
    useRoomStore.getState().setOnlineStatus(false);
    expect(useRoomStore.getState().status).toBe('reconnecting');
    expect(useRoomStore.getState().hasHydratedRemoteSelf).toBe(true);

    // Edit trainer money and inventory while offline
    useGameStore.setState((state) => ({
      trainer: {
        ...state.trainer,
        money: 888,
        inventory: { 'hyper-potion': 2 },
      },
    }));

    // No Firestore write while offline
    await vi.advanceTimersByTimeAsync(500);
    expect(firestoreMocks.updateDoc).not.toHaveBeenCalled();

    // Connectivity returns -> queued edits flush to Firestore
    useRoomStore.getState().setOnlineStatus(true);
    await Promise.resolve();

    expect(useRoomStore.getState().status).toBe('connected');
    expect(useRoomStore.getState().hasHydratedRemoteSelf).toBe(true);
    expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(1);
    const writtenFields = firestoreMocks.updateDoc.mock.calls[0][1] as Record<
      string,
      unknown
    >;
    expect(writtenFields['money']).toBe(888);
    expect(writtenFields['inventory']).toEqual({
      'hyper-potion': 2,
    });
  });

  it('cancels armed syncDebounceTimer on setOnlineStatus(false), defers offline flushPendingSync without Firestore writes or errorMessage, and flushes queued edits on reconnect', async () => {
    const doc = makeRoomDoc('HYDR-9004', 'player-1', 'Ash');
    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({ exists: () => true, data: () => doc }),
          update: vi.fn(),
          set: vi.fn(),
        }),
    );

    const joined = await useRoomStore.getState().joinRoom('HYDR-9004', 'Ash');
    expect(joined).toBe(true);
    expect(useRoomStore.getState().status).toBe('connected');
    expect(useRoomStore.getState().errorMessage).toBeNull();

    // Edit trainer state while online -> arms 250ms syncDebounceTimer
    useGameStore.setState((state) => ({
      trainer: {
        ...state.trainer,
        money: 777,
        inventory: { 'ultra-ball': 5 },
      },
    }));

    // Go offline before the 250ms debounce fires
    useRoomStore.getState().setOnlineStatus(false);
    expect(useRoomStore.getState().isOnline).toBe(false);
    expect(useRoomStore.getState().status).toBe('reconnecting');
    expect(useRoomStore.getState().errorMessage).toBeNull();

    // Advancing timers past 250ms must not write to Firestore or set errorMessage
    await vi.advanceTimersByTimeAsync(500);
    expect(firestoreMocks.updateDoc).not.toHaveBeenCalled();
    expect(useRoomStore.getState().errorMessage).toBeNull();

    // Explicit flushPendingSync while offline (e.g., visibilitychange/pagehide) defers cleanly
    const offlineFlush = await useRoomStore.getState().flushPendingSync();
    expect(offlineFlush).toEqual({ ok: true });
    expect(firestoreMocks.updateDoc).not.toHaveBeenCalled();
    expect(useRoomStore.getState().errorMessage).toBeNull();

    // Connectivity returns -> queued edits flush cleanly to Firestore
    useRoomStore.getState().setOnlineStatus(true);
    await Promise.resolve();
    await Promise.resolve();

    expect(useRoomStore.getState().isOnline).toBe(true);
    expect(useRoomStore.getState().status).toBe('connected');
    expect(useRoomStore.getState().errorMessage).toBeNull();
    expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(1);
    const writtenFields = firestoreMocks.updateDoc.mock.calls[0][1] as Record<
      string,
      unknown
    >;
    expect(writtenFields['money']).toBe(777);
    expect(writtenFields['inventory']).toEqual({ 'ultra-ball': 5 });
  });

  it('cancels an armed localSyncRetryTimer on setOnlineStatus(false) and flushes queued edits cleanly on setOnlineStatus(true)', async () => {
    const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0);
    try {
      const doc = makeRoomDoc('HYDR-9005', 'player-1', 'Ash');
      firestoreMocks.runTransaction.mockImplementationOnce(
        async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
          cb({
            get: async () => ({ exists: () => true, data: () => doc }),
            update: vi.fn(),
            set: vi.fn(),
          }),
      );

      const joined = await useRoomStore.getState().joinRoom('HYDR-9005', 'Ash');
      expect(joined).toBe(true);

      firestoreMocks.updateDoc.mockReset();
      firestoreMocks.updateDoc
        .mockRejectedValueOnce(
          Object.assign(new Error('Transient unavailable'), {
            code: 'unavailable',
          }),
        )
        .mockResolvedValueOnce(undefined);

      // Edit trainer state and let the 250ms debounce attempt fail, arming localSyncRetryTimer (1000ms)
      useGameStore.setState((state) => ({
        trainer: {
          ...state.trainer,
          money: 654,
        },
      }));
      await vi.advanceTimersByTimeAsync(300);

      expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(1);
      expect(useRoomStore.getState().status).toBe('reconnecting');
      expect(useRoomStore.getState().errorMessage).toBeTruthy();

      // Going offline cancels the armed localSyncRetryTimer
      useRoomStore.getState().setOnlineStatus(false);
      expect(useRoomStore.getState().isOnline).toBe(false);

      // Advancing well past the retry backoff must not trigger another Firestore write
      await vi.advanceTimersByTimeAsync(5000);
      expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(1);

      // Reconnecting flushes the retained dirty edit and clears errorMessage
      useRoomStore.getState().setOnlineStatus(true);
      await Promise.resolve();
      await Promise.resolve();

      expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(2);
      expect(useRoomStore.getState().status).toBe('connected');
      expect(useRoomStore.getState().errorMessage).toBeNull();
      const retryFields = firestoreMocks.updateDoc.mock.calls[1][1] as Record<
        string,
        unknown
      >;
      expect(retryFields['money']).toBe(654);
    } finally {
      randomSpy.mockRestore();
    }
  });

  it('does not overwrite offline state when setOnlineStatus(false) runs during lazy runtime loading for setOnlineStatus(true)', async () => {
    let resolveRuntimeLoad!: () => void;
    const runtimeLoadGate = new Promise<void>((resolve) => {
      resolveRuntimeLoad = resolve;
    });
    const mockSetOnlineStatus = vi.fn();
    const mockCancelReconnectRetryTimer = vi.fn();

    try {
      vi.resetModules();
      vi.doMock('./liveRoomRuntime', async () => {
        await runtimeLoadGate;
        return {
          cancelReconnectRetryTimer: mockCancelReconnectRetryTimer,
          createLiveRoomRuntimeActions: () => ({
            setOnlineStatus: mockSetOnlineStatus,
          }),
        };
      });

      const { useRoomStore: freshRoomStore } = await import('./useRoomStore');
      freshRoomStore.setState({
        savedRoomCode: 'LAZY-9006',
        roomCode: null,
        status: 'disconnected',
        isOnline: false,
        errorMessage: null,
      });

      // Rapid online -> offline toggle while liveRoomRuntime chunk is still loading
      freshRoomStore.getState().setOnlineStatus(true);
      expect(freshRoomStore.getState().isOnline).toBe(true);
      freshRoomStore.getState().setOnlineStatus(false);
      expect(freshRoomStore.getState().isOnline).toBe(false);

      resolveRuntimeLoad();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();

      expect(freshRoomStore.getState().isOnline).toBe(false);
      expect(mockSetOnlineStatus).not.toHaveBeenCalled();
    } finally {
      vi.doUnmock('./liveRoomRuntime');
    }
  });

  it('persists, updates via onSnapshot, uses savedRoomTrainerName on reconnectSavedRoom, and clears it on room deletion', async () => {
    const doc = makeRoomDoc('NAME-4201', 'player-1', 'Misty');
    doc.players['host-1'].trainerName = 'Alex'; // matches offline default

    firestoreMocks.runTransaction.mockImplementation(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({ exists: () => true, data: () => doc }),
          update: vi.fn(),
          set: vi.fn(),
        }),
    );

    useGameStore.getState().updateTrainer({ name: 'Alex' });

    // Simulate reload with savedRoomTrainerName persisted
    useRoomStore.setState({
      playerId: 'player-1',
      savedRoomCode: 'NAME-4201',
      savedRole: 'player',
      savedRoomTrainerName: 'Misty',
      status: 'disconnected',
      roomCode: null,
      role: null,
      roomDoc: null,
      isOnline: true,
    });

    await useRoomStore.getState().reconnectSavedRoom();
    expect(useRoomStore.getState().status).toBe('connected');
    expect(useRoomStore.getState().role).toBe('player');
    expect(useRoomStore.getState().savedRoomTrainerName).toBe('Misty');
    expect(useGameStore.getState().trainer.name).toBe('Misty');
    expect(selectPersistedState(useGameStore.getState()).trainer.name).toBe(
      'Alex',
    );

    // Snapshot updates savedRoomTrainerName when participant renames in room
    const renamedDoc = {
      ...doc,
      players: {
        ...doc.players,
        'player-1': {
          ...doc.players['player-1'],
          trainerName: 'Misty Waterflower',
          lastPatchId: 'patch-rename-1',
        },
      },
    };
    snapshotHandlers[snapshotHandlers.length - 1]?.onNext({
      exists: () => true,
      data: () => renamedDoc,
      metadata: { fromCache: false, hasPendingWrites: false },
    });
    expect(useRoomStore.getState().savedRoomTrainerName).toBe(
      'Misty Waterflower',
    );

    // Room deletion clears savedRoomTrainerName
    snapshotHandlers[snapshotHandlers.length - 1]?.onNext({
      exists: () => false,
      data: () => undefined,
      metadata: { fromCache: false, hasPendingWrites: false },
    });
    expect(useRoomStore.getState().savedRoomCode).toBeNull();
    expect(useRoomStore.getState().savedRole).toBeNull();
    expect(useRoomStore.getState().savedRoomTrainerName).toBeNull();
  });

  it('keeps legacy persisted sessions without savedRoomTrainerName backwards-compatible on reconnect', async () => {
    const doc = makeRoomDoc('NAME-4202', 'player-1', 'Brock');
    doc.players['host-1'].trainerName = 'Alex'; // matches offline default

    firestoreMocks.runTransaction.mockImplementation(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({ exists: () => true, data: () => doc }),
          update: vi.fn(),
          set: vi.fn(),
        }),
    );

    useGameStore.getState().updateTrainer({ name: 'Alex' });
    useRoomStore.setState({
      playerId: 'player-1',
      savedRoomCode: 'NAME-4202',
      savedRole: 'player',
      savedRoomTrainerName: null, // legacy storage without savedRoomTrainerName
      status: 'disconnected',
      roomCode: null,
      role: null,
      roomDoc: null,
      isOnline: true,
    });

    await useRoomStore.getState().reconnectSavedRoom();
    expect(useRoomStore.getState().status).toBe('connected');
    expect(useRoomStore.getState().role).toBe('player');
    expect(useRoomStore.getState().savedRoomTrainerName).toBe('Brock');
    expect(useGameStore.getState().trainer.name).toBe('Brock');
  });

  it('guards explicit map actions by role and token ownership, blocks fog clear & unowned token edits (0 Firestore writes), and flushes pending local sync for allowed player actions', async () => {
    const doc = makeRoomDoc('MAPG-5100', 'player-bob', 'Bob');
    doc.players['player-alice'] = {
      playerId: 'player-alice',
      trainerName: 'Alice',
      trainerRank: 'starter',
      role: 'player',
      team: [],
      joinedAt: 1000,
      updatedAt: 1000,
      lastPatchId: 'init-alice',
    };
    doc.mapState = createDefaultRoomMapState(1000);
    const mapId = 'map_bosco_smeraldo';
    const baseScene = doc.mapState.maps.find((m) => m.id === mapId)!;
    baseScene.fogEnabled = true;
    baseScene.fogCells = ['0,0', '0,1', '1,0'];
    baseScene.tokens = [
      {
        id: 'tok-alice',
        kind: 'pokemon',
        name: 'Eevee',
        affiliation: 'ally',
        ownerPlayerId: 'player-alice',
        x: 20,
        y: 20,
        size: 1,
        currentHp: 6,
        maxHp: 6,
        movementCells: 4,
        initiative: 10,
        statuses: [],
      },
      {
        id: 'tok-bob',
        kind: 'pokemon',
        name: 'Pikachu',
        affiliation: 'ally',
        ownerPlayerId: 'player-bob',
        x: 30,
        y: 30,
        size: 1,
        currentHp: 6,
        maxHp: 6,
        movementCells: 4,
        initiative: 12,
        statuses: [],
      },
      {
        id: 'tok_enemy',
        kind: 'pokemon',
        name: 'Gengar',
        affiliation: 'enemy',
        x: 50,
        y: 50,
        size: 1,
        currentHp: 8,
        maxHp: 8,
        movementCells: 4,
        initiative: 14,
        statuses: [],
      },
    ];
    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({ exists: () => true, data: () => doc }),
          update: vi.fn(),
          set: vi.fn(),
        }),
    );
    useRoomStore.setState({ playerId: 'player-bob', isOnline: true });
    const joined = await useRoomStore.getState().joinRoom('MAPG-5100', 'Bob');
    expect(joined).toBe(true);
    useRoomStore.setState({ roomDoc: doc });
    firestoreMocks.runTransaction.mockReset();

    // 1) Non-Master player-bob cannot clear Fog of War or perform Master-only map mutations
    const clearFogRes = await useRoomStore
      .getState()
      .setRoomMapFogCells(mapId, [], false);
    expect(clearFogRes).toBe(false);
    expect(useRoomStore.getState().errorMessage).toBeTruthy();
    const disableFogRes = await useRoomStore
      .getState()
      .setRoomMapFogEnabled(mapId, false);
    expect(disableFogRes).toBe(false);
    const toggleFogRes = await useRoomStore
      .getState()
      .toggleRoomMapFogCell(mapId, 0, 0, 'reveal');
    expect(toggleFogRes).toBe(false);
    const advanceTurnRes = await useRoomStore.getState().advanceRoomMapTurn();
    expect(advanceTurnRes).toBe(false);
    const terrainRes = await useRoomStore
      .getState()
      .toggleRoomMapTerrainCell(mapId, 1, 1, 'water');
    expect(terrainRes).toBe(false);
    expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();
    expect(baseScene.fogEnabled).toBe(true);
    expect(baseScene.fogCells).toHaveLength(3);

    // 2) Non-Master player-bob cannot move, patch, or delete tok-alice or NPC/enemy tokens
    const deleteAliceRes = await useRoomStore
      .getState()
      .removeRoomMapToken(mapId, 'tok-alice');
    expect(deleteAliceRes).toBe(false);
    expect(useRoomStore.getState().errorMessage).toBeTruthy();
    const moveAliceRes = await useRoomStore
      .getState()
      .moveRoomMapToken(mapId, 'tok-alice', 90, 90);
    expect(moveAliceRes).toBe(false);
    const patchEnemyRes = await useRoomStore
      .getState()
      .patchRoomMapToken(mapId, 'tok_enemy', { currentHp: 0 });
    expect(patchEnemyRes).toBe(false);
    expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();
    expect(baseScene.tokens.some((t) => t.id === 'tok-alice')).toBe(true);

    // 3) Non-Master cannot toggle hiddenFromPlayers on own token
    const toggleHiddenRes = await useRoomStore
      .getState()
      .patchRoomMapToken(mapId, 'tok-bob', { hiddenFromPlayers: true });
    expect(toggleHiddenRes).toBe(false);
    expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();

    // 4) Valid player token move flushes pending local sync before submitting intent
    const callOrder: string[] = [];
    firestoreMocks.updateDoc.mockImplementation(async () => {
      callOrder.push('flush');
    });
    const txUpdate = vi.fn();
    const txSet = vi.fn();
    firestoreMocks.setDoc.mockImplementation(
      async (ref: unknown, data: unknown) => {
        callOrder.push('mapTransaction');
        txSet(ref, data);
      },
    );
    firestoreMocks.runTransaction.mockImplementation(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) => {
        callOrder.push('mapTransaction');
        return cb({
          get: async () => ({ exists: () => true, data: () => doc }),
          update: txUpdate,
          set: txSet,
        });
      },
    );

    // Dirty local trainer state so flushPendingLocalSync has work to flush
    useGameStore.getState().updateTrainer({ money: 999 });
    const moveRes = await useRoomStore
      .getState()
      .moveRoomMapToken(mapId, 'tok-bob', 40, 40, { snapOverride: false });
    expect(moveRes).toBe(true);
    expect(callOrder).toEqual(['flush', 'mapTransaction']);
    // Non-master submits a scoped map_token_patch intent instead of updating root room doc directly
    expect(txUpdate).not.toHaveBeenCalled();
    expect(txSet).toHaveBeenCalledTimes(1);
    const writtenIntent = txSet.mock.calls[0][1] as {
      kind: string;
      playerId: string;
      status: string;
      payload: { mapId: string; tokenId: string; tokenPatch: { x: number; y: number } };
    };
    expect(writtenIntent.kind).toBe('map_token_patch');
    expect(writtenIntent.playerId).toBe('player-bob');
    expect(writtenIntent.status).toBe('pending');
    expect(writtenIntent.payload.mapId).toBe(mapId);
    expect(writtenIntent.payload.tokenId).toBe('tok-bob');
    expect(writtenIntent.payload.tokenPatch.x).toBe(40);
    expect(writtenIntent.payload.tokenPatch.y).toBe(40);

    // 5) Non-Master player-bob can send a map ping via scoped map_ping intent
    const pingRes = await useRoomStore
      .getState()
      .sendRoomMapPing(mapId, 55, 65, 'Bob', '#D99B26');
    expect(pingRes).toBe(true);
    expect(txUpdate).not.toHaveBeenCalled();
    const pingIntent = txSet.mock.calls[1][1] as {
      kind: string;
      playerId: string;
      status: string;
      payload: { ping: { mapId: string; x: number; y: number; senderName: string } };
    };
    expect(pingIntent.kind).toBe('map_ping');
    expect(pingIntent.playerId).toBe('player-bob');
    expect(pingIntent.status).toBe('pending');
    expect(pingIntent.payload.ping.senderName).toBe('Bob');
  });

  it('clears local trainer.avatarUrl when a remote snapshot omits it and does not re-upload it on later local sheet edits', async () => {
    const doc = makeRoomDoc('AVAT-2001', 'player-1');
    doc.players['player-1'] = {
      ...doc.players['player-1'],
      trainerSheet: {
        concept: 'Esploratore',
        avatarUrl: 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=',
      },
    };
    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({ exists: () => true, data: () => doc }),
          update: vi.fn(),
          set: vi.fn(),
        }),
    );
    useRoomStore.setState({ playerId: 'player-1', isOnline: true });
    const ok = await useRoomStore.getState().joinRoom('AVAT-2001', 'Ash');
    expect(ok).toBe(true);
    expect(snapshotHandlers).toHaveLength(1);

    // Hydrate initial snapshot with avatarUrl
    snapshotHandlers[0].onNext({
      exists: () => true,
      data: () => doc,
      metadata: { fromCache: false, hasPendingWrites: false },
    });
    expect(useGameStore.getState().trainer.avatarUrl).toBe(
      'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=',
    );

    // Master removes avatar -> remote snapshot omits trainerSheet.avatarUrl
    const masterClearedDoc = {
      ...doc,
      players: {
        ...doc.players,
        'player-1': {
          ...doc.players['player-1'],
          trainerSheet: {
            concept: 'Esploratore',
          },
          lastPatchId: 'patch-master-clear-avatar',
        },
      },
    };
    snapshotHandlers[0].onNext({
      exists: () => true,
      data: () => masterClearedDoc,
      metadata: { fromCache: false, hasPendingWrites: false },
    });

    const clearedTrainer = useGameStore.getState().trainer;
    expect(clearedTrainer.avatarUrl).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(clearedTrainer, 'avatarUrl')).toBe(
      false,
    );

    // Subsequent local trainerSheet edit must not re-upload the cleared avatarUrl
    firestoreMocks.updateDoc.mockClear();
    useGameStore.getState().updateTrainer({ concept: 'Esploratore Veterano' });
    await vi.advanceTimersByTimeAsync(1000);
    await Promise.resolve();

    expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(1);
    const writtenFields = firestoreMocks.updateDoc.mock.calls[0][1] as Record<
      string,
      unknown
    >;
    const writtenSheet = writtenFields['trainerSheet'] as
      | Record<string, unknown>
      | undefined;
    expect(writtenSheet).toBeDefined();
    expect(writtenSheet?.concept).toBe('Esploratore Veterano');
    expect(writtenSheet?.avatarUrl).toBeUndefined();
    expect(
      Object.prototype.hasOwnProperty.call(writtenSheet ?? {}, 'avatarUrl'),
    ).toBe(false);
  });

  it('preserves a dirty local avatarUrl when a remote snapshot omits avatarUrl while trainerSheet is skipped', async () => {
    const doc = makeRoomDoc('AVAT-2002', 'player-1');
    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({ exists: () => true, data: () => doc }),
          update: vi.fn(),
          set: vi.fn(),
        }),
    );
    useRoomStore.setState({ playerId: 'player-1', isOnline: true });
    const ok = await useRoomStore.getState().joinRoom('AVAT-2002', 'Ash');
    expect(ok).toBe(true);
    expect(snapshotHandlers).toHaveLength(1);

    // Hydrate initial snapshot without avatarUrl
    snapshotHandlers[0].onNext({
      exists: () => true,
      data: () => doc,
      metadata: { fromCache: false, hasPendingWrites: false },
    });

    // Simulate local trainerSheet avatar edit before debounce flush (marks trainerSheet dirty)
    useGameStore.getState().updateTrainer({
      avatarUrl: 'data:image/webp;base64,UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA',
    });

    // Remote snapshot arrives from Master omitting avatarUrl while trainerSheet is dirty locally
    const remoteDocWithoutAvatar = {
      ...doc,
      players: {
        ...doc.players,
        'player-1': {
          ...doc.players['player-1'],
          trainerName: 'Ash Aggiornato',
          trainerSheet: {
            concept: 'Remote Concept',
          },
          lastPatchId: 'patch-remote-no-avatar',
        },
      },
    };
    snapshotHandlers[0].onNext({
      exists: () => true,
      data: () => remoteDocWithoutAvatar,
      metadata: { fromCache: false, hasPendingWrites: false },
    });

    // trainerName applied, but dirty local avatarUrl preserved
    expect(useGameStore.getState().trainer.name).toBe('Ash Aggiornato');
    expect(useGameStore.getState().trainer.avatarUrl).toBe(
      'data:image/webp;base64,UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA',
    );
  });

  it('protects in-flight and newly dirty local fields during an unresolved updateDoc and keeps state consistent on echo', async () => {
    const doc = makeRoomDoc('INFL-9001', 'player-1');
    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({ exists: () => true, data: () => doc }),
          update: vi.fn(),
          set: vi.fn(),
        }),
    );
    useRoomStore.setState({ playerId: 'player-1', isOnline: true });
    expect(await useRoomStore.getState().joinRoom('INFL-9001', 'Ash')).toBe(
      true,
    );
    expect(snapshotHandlers).toHaveLength(1);

    let resolveWrite!: () => void;
    firestoreMocks.updateDoc.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          resolveWrite = resolve;
        }),
    );

    // Edit money locally and start flushing; updateDoc remains unresolved
    useGameStore.setState((state) => ({
      trainer: { ...state.trainer, money: 250 },
    }));
    const flushPromise = useRoomStore.getState().flushPendingSync();
    expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(1);
    const writtenFields = firestoreMocks.updateDoc.mock.calls[0][1] as Record<
      string,
      unknown
    >;
    const inFlightPatchId = writtenFields[
      'lastPatchId'
    ] as string;
    expect(writtenFields['money']).toBe(250);

    // Edit badges while money flush is still in flight (union of dirtyLocalFields + inFlightLocalFields)
    useGameStore.setState((state) => ({
      trainer: { ...state.trainer, badges: 3 },
    }));

    // Concurrent remote Master update arrives with a new lastPatchId and stale money/badges
    snapshotHandlers[0].onNext({
      exists: () => true,
      data: () => ({
        ...doc,
        players: {
          ...doc.players,
          'player-1': {
            ...doc.players['player-1'],
            trainerName: 'Ash Campione',
            inventory: { pozione: 4 },
            money: 100,
            badges: 0,
            lastPatchId: 'master-reward-patch',
          },
        },
      }),
      metadata: { fromCache: false, hasPendingWrites: false },
    });

    // Untouched remote fields merge, while both in-flight money and dirty badges stay intact
    expect(useGameStore.getState().trainer.name).toBe('Ash Campione');
    expect(useGameStore.getState().trainer.inventory).toEqual({ pozione: 4 });
    expect(useGameStore.getState().trainer.money).toBe(250);
    expect(useGameStore.getState().trainer.badges).toBe(3);

    // Resolve the in-flight write and emit its Firestore echo
    resolveWrite();
    expect(await flushPromise).toEqual({ ok: true });

    snapshotHandlers[0].onNext({
      exists: () => true,
      data: () => ({
        ...doc,
        players: {
          ...doc.players,
          'player-1': {
            ...doc.players['player-1'],
            trainerName: 'Ash Campione',
            inventory: { pozione: 4 },
            money: 250,
            badges: 0,
            lastPatchId: inFlightPatchId,
          },
        },
      }),
      metadata: { fromCache: false, hasPendingWrites: false },
    });

    // Anti-echo keeps both the Master's merged fields and the player's local edits
    expect(useGameStore.getState().trainer.name).toBe('Ash Campione');
    expect(useGameStore.getState().trainer.inventory).toEqual({ pozione: 4 });
    expect(useGameStore.getState().trainer.money).toBe(250);
    expect(useGameStore.getState().trainer.badges).toBe(3);
  });

  it('retries a failed in-flight write with the preserved local edit after a concurrent remote snapshot', async () => {
    const doc = makeRoomDoc('INFL-9002', 'player-1');
    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({ exists: () => true, data: () => doc }),
          update: vi.fn(),
          set: vi.fn(),
        }),
    );
    useRoomStore.setState({ playerId: 'player-1', isOnline: true });
    expect(await useRoomStore.getState().joinRoom('INFL-9002', 'Ash')).toBe(
      true,
    );

    let rejectWrite!: (err: unknown) => void;
    firestoreMocks.updateDoc.mockImplementationOnce(
      () =>
        new Promise<void>((_resolve, reject) => {
          rejectWrite = reject;
        }),
    );

    useGameStore.setState((state) => ({
      trainer: { ...state.trainer, money: 450 },
    }));
    const failedFlushPromise = useRoomStore.getState().flushPendingSync();
    expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(1);

    // Concurrent remote snapshot arrives before the in-flight write fails
    snapshotHandlers[0].onNext({
      exists: () => true,
      data: () => ({
        ...doc,
        players: {
          ...doc.players,
          'player-1': {
            ...doc.players['player-1'],
            trainerName: 'Ash Master Edit',
            money: 100,
            lastPatchId: 'master-concurrent-patch',
          },
        },
      }),
      metadata: { fromCache: false, hasPendingWrites: false },
    });

    expect(useGameStore.getState().trainer.name).toBe('Ash Master Edit');
    expect(useGameStore.getState().trainer.money).toBe(450);

    // Now reject the in-flight write
    rejectWrite({ code: 'unavailable', message: 'Temporary network drop' });
    const failedRes = await failedFlushPromise;
    expect(failedRes.ok).toBe(false);
    expect(useGameStore.getState().trainer.money).toBe(450);

    // Retry must read preserved local money (450) from useGameStore and write it to Firestore
    firestoreMocks.updateDoc.mockResolvedValueOnce(undefined);
    const retryRes = await useRoomStore.getState().flushPendingSync();
    expect(retryRes).toEqual({ ok: true });
    expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(2);
    const retryPayload = firestoreMocks.updateDoc.mock.calls[1][1] as Record<
      string,
      unknown
    >;
    expect(retryPayload['money']).toBe(450);
  });

  it('awaits an active in-flight flush before disconnecting in leaveRoom, joinRoom, and createRoom', async () => {
    // Helper to join a room and start an unresolved flush with no remaining dirtyLocalFields
    const startInFlightFlushInRoom = async (roomCode: string, money: number) => {
      const doc = makeRoomDoc(roomCode, 'player-1');
      firestoreMocks.runTransaction.mockImplementationOnce(
        async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
          cb({
            get: async () => ({ exists: () => true, data: () => doc }),
            update: vi.fn(),
            set: vi.fn(),
          }),
      );
      useRoomStore.setState({ playerId: 'player-1', isOnline: true });
      expect(await useRoomStore.getState().joinRoom(roomCode, 'Ash')).toBe(
        true,
      );
      firestoreMocks.runTransaction.mockClear();
      firestoreMocks.updateDoc.mockClear();

      let resolveWrite!: () => void;
      firestoreMocks.updateDoc.mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            resolveWrite = resolve;
          }),
      );
      useGameStore.setState((state) => ({
        trainer: { ...state.trainer, money },
      }));
      const flushPromise = useRoomStore.getState().flushPendingSync();
      expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(1);
      return { flushPromise, resolveWrite };
    };

    // 1. Mid-flush leaveRoom must await activeLocalSyncFlushPromise before exiting live session
    useGameStore.getState().updateTrainer({ name: 'LocalBackupHero' });
    const leaveSetup = await startInFlightFlushInRoom('FLSH-9101', 600);
    const leavePromise = useRoomStore.getState().leaveRoom();
    await Promise.resolve();
    await Promise.resolve();

    expect(useRoomStore.getState().status).not.toBe('disconnected');
    expect(useGameStore.getState().liveBackup).not.toBeNull();

    leaveSetup.resolveWrite();
    await Promise.all([leaveSetup.flushPromise, leavePromise]);

    expect(useRoomStore.getState().status).toBe('disconnected');
    expect(useGameStore.getState().liveBackup).toBeNull();
    expect(useGameStore.getState().trainer.name).toBe('LocalBackupHero');

    // 2. Mid-flush joinRoom must await activeLocalSyncFlushPromise before calling joinLiveRoom
    const joinSetup = await startInFlightFlushInRoom('FLSH-9102', 700);
    const nextDoc = makeRoomDoc('NEXT-9103', 'player-1');
    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({ exists: () => true, data: () => nextDoc }),
          update: vi.fn(),
          set: vi.fn(),
        }),
    );

    const joinPromise = useRoomStore.getState().joinRoom('NEXT-9103', 'Ash');
    await Promise.resolve();
    await Promise.resolve();

    expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();
    expect(useRoomStore.getState().roomCode).toBe('FLSH-9102');

    joinSetup.resolveWrite();
    const [joinFlushRes, joined] = await Promise.all([
      joinSetup.flushPromise,
      joinPromise,
    ]);
    expect(joinFlushRes).toEqual({ ok: true });
    expect(joined).toBe(true);
    expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(1);
    expect(useRoomStore.getState().roomCode).toBe('NEXT-9103');

    // 3. Mid-flush createRoom must await activeLocalSyncFlushPromise before calling createLiveRoom
    const createSetup = await startInFlightFlushInRoom('FLSH-9104', 800);
    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({ exists: () => false, data: () => undefined }),
          update: vi.fn(),
          set: vi.fn(),
        }),
    );

    const createPromise = useRoomStore.getState().createRoom('Ash');
    await Promise.resolve();
    await Promise.resolve();

    expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();
    expect(useRoomStore.getState().roomCode).toBe('FLSH-9104');

    createSetup.resolveWrite();
    const [createFlushRes, created] = await Promise.all([
      createSetup.flushPromise,
      createPromise,
    ]);
    expect(createFlushRes).toEqual({ ok: true });
    expect(created).toBe(true);
    expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(1);
    expect(useRoomStore.getState().role).toBe('master');
    expect(useRoomStore.getState().roomCode).not.toBe('FLSH-9104');
  });

  it('disconnects a non-host player cleanly and restores local save when omitted from a non-cached server snapshot', async () => {
    useGameStore.getState().updateTrainer({ name: 'LocalSafeTrainer', money: 321 });
    const doc = makeRoomDoc('SNAP-9201', 'player-1');
    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({ exists: () => true, data: () => doc }),
          update: vi.fn(),
          set: vi.fn(),
        }),
    );
    useRoomStore.setState({ playerId: 'player-1', isOnline: true });
    expect(await useRoomStore.getState().joinRoom('SNAP-9201', 'Ash')).toBe(
      true,
    );
    expect(useRoomStore.getState().status).toBe('connected');
    expect(useRoomStore.getState().roomCode).toBe('SNAP-9201');
    expect(useRoomStore.getState().savedRoomCode).toBe('SNAP-9201');
    expect(useRoomStore.getState().savedRole).toBe('player');
    expect(useGameStore.getState().liveBackup).not.toBeNull();
    expect(snapshotHandlers).toHaveLength(1);

    // Queue a pending local edit to verify pending sync is cancelled on disconnect
    useGameStore.setState((state) => ({
      trainer: { ...state.trainer, money: 999 },
    }));

    // Deliver a non-cached server snapshot where player-1 is absent (e.g. snapshot restore)
    const { ['player-1']: _removed, ...remainingPlayers } = doc.players;
    void _removed;
    const restoredDocWithoutPlayer = {
      ...doc,
      players: remainingPlayers,
    };

    snapshotHandlers[0].onNext({
      exists: () => true,
      data: () => restoredDocWithoutPlayer,
      metadata: { fromCache: false, hasPendingWrites: false },
    });

    // Before /players server confirmation, player is not yet ejected
    expect(snapshotHandlers[0].unsubscribe).not.toHaveBeenCalled();

    // Deliver server-confirmed /players snapshot also omitting player-1
    expect(playersSnapshotHandlers).toHaveLength(1);
    playersSnapshotHandlers[0].onNext(
      makePlayersQuerySnapshot(remainingPlayers, {
        fromCache: false,
        hasPendingWrites: false,
      }),
    );

    // Advance timers to verify no delayed local sync write fires after disconnect
    await vi.advanceTimersByTimeAsync(500);
    expect(firestoreMocks.updateDoc).not.toHaveBeenCalled();

    // Room listener was torn down
    expect(snapshotHandlers[0].unsubscribe).toHaveBeenCalledTimes(1);
    expect(playersSnapshotHandlers[0].unsubscribe).toHaveBeenCalledTimes(1);

    // Room store fields were cleared and status set to error with Italian message
    const roomState = useRoomStore.getState();
    expect(roomState.status).toBe('error');
    expect(roomState.roomCode).toBeNull();
    expect(roomState.role).toBeNull();
    expect(roomState.savedRoomCode).toBeNull();
    expect(roomState.savedRole).toBeNull();
    expect(roomState.savedRoomTrainerName).toBeNull();
    expect(roomState.roomDoc).toBeNull();
    expect(roomState.pendingNameConflict).toBeNull();
    expect(roomState.hasHydratedRemoteSelf).toBe(false);
    expect(roomState.errorMessage).toBeTruthy();

    // Local save was restored via exitLiveSession()
    expect(useGameStore.getState().liveBackup).toBeNull();
    expect(useGameStore.getState().trainer.name).toBe('LocalSafeTrainer');
    expect(useGameStore.getState().trainer.money).toBe(321);
  });

  it('does not disconnect a non-host player when remoteSelf is missing in a cached or offline snapshot', async () => {
    useGameStore.getState().updateTrainer({ name: 'LocalCacheTrainer', money: 222 });
    const doc = makeRoomDoc('SNAP-9202', 'player-1');
    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({ exists: () => true, data: () => doc }),
          update: vi.fn(),
          set: vi.fn(),
        }),
    );
    useRoomStore.setState({ playerId: 'player-1', isOnline: true });
    expect(await useRoomStore.getState().joinRoom('SNAP-9202', 'Ash')).toBe(
      true,
    );
    expect(useRoomStore.getState().status).toBe('connected');
    expect(snapshotHandlers).toHaveLength(1);

    const { ['player-1']: _removed, ...remainingPlayers } = doc.players;
    void _removed;
    const docWithoutPlayer = {
      ...doc,
      players: remainingPlayers,
    };

    // 1. Cached snapshot (fromCache: true) must NOT disconnect
    snapshotHandlers[0].onNext({
      exists: () => true,
      data: () => docWithoutPlayer,
      metadata: { fromCache: true, hasPendingWrites: false },
    });

    expect(snapshotHandlers[0].unsubscribe).not.toHaveBeenCalled();
    expect(useRoomStore.getState().status).toBe('reconnecting');
    expect(useRoomStore.getState().roomCode).toBe('SNAP-9202');
    expect(useRoomStore.getState().isFromCache).toBe(true);
    expect(useGameStore.getState().liveBackup).not.toBeNull();

    // 2. Offline state (isOnline: false) even with fromCache: false must NOT disconnect
    useRoomStore.setState({ isOnline: false });
    snapshotHandlers[0].onNext({
      exists: () => true,
      data: () => docWithoutPlayer,
      metadata: { fromCache: false, hasPendingWrites: false },
    });

    expect(snapshotHandlers[0].unsubscribe).not.toHaveBeenCalled();
    expect(useRoomStore.getState().status).toBe('reconnecting');
    expect(useRoomStore.getState().roomCode).toBe('SNAP-9202');
    expect(useGameStore.getState().liveBackup).not.toBeNull();
  });

  it('keeps a subcollection-only non-Master player connected and preserves pending local sync when root server snapshot arrives before /players', async () => {
    const baseDoc = makeRoomDoc('SUBC-9301', 'player-1', 'Ash');
    const player1Entry = baseDoc.players['player-1'];
    const rootOnlyDoc = {
      ...baseDoc,
      players: { 'host-1': baseDoc.players['host-1'] },
    };

    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({ exists: () => true, data: () => rootOnlyDoc }),
          update: vi.fn(),
          set: vi.fn(),
        }),
    );

    useRoomStore.setState({ playerId: 'player-1', isOnline: true });
    expect(await useRoomStore.getState().joinRoom('SUBC-9301', 'Ash')).toBe(true);
    const joinedPlayerId = useRoomStore.getState().playerId;
    expect(useRoomStore.getState().status).toBe('connected');
    expect(useRoomStore.getState().hasHydratedRemoteSelf).toBe(true);
    expect(snapshotHandlers).toHaveLength(1);
    expect(playersSnapshotHandlers).toHaveLength(1);

    // Trigger transient listener error, edit locally while reconnecting, then recover
    snapshotHandlers[0].onError({ code: 'unavailable', message: 'blip' });
    useGameStore.setState((state) => ({
      trainer: { ...state.trainer, money: 888 },
    }));
    await vi.advanceTimersByTimeAsync(1500);
    expect(snapshotHandlers).toHaveLength(2);
    expect(playersSnapshotHandlers).toHaveLength(2);

    // Root server snapshot arrives FIRST without player-1 (subcollection-only)
    snapshotHandlers[1].onNext({
      exists: () => true,
      data: () => rootOnlyDoc,
      metadata: { fromCache: false, hasPendingWrites: false },
    });
    await Promise.resolve();

    // Must NOT eject, must preserve hasHydratedRemoteSelf, and must NOT fail flush yet
    expect(useRoomStore.getState().status).toBe('connected');
    expect(useRoomStore.getState().roomCode).toBe('SUBC-9301');
    expect(useRoomStore.getState().hasHydratedRemoteSelf).toBe(true);
    expect(useRoomStore.getState().errorMessage).toBeNull();
    expect(firestoreMocks.updateDoc).not.toHaveBeenCalled();

    // Now /players server snapshot delivers joinedPlayerId
    playersSnapshotHandlers[1].onNext(
      makePlayersQuerySnapshot(
        {
          [joinedPlayerId]: {
            ...player1Entry,
            playerId: joinedPlayerId,
            money: 100,
            trainerName: 'Ash Updated',
            lastPatchId: 'patch-sub-sync',
            updatedAt: 2000,
          },
        },
        { fromCache: false, hasPendingWrites: false },
      ),
    );
    await Promise.resolve();

    expect(useRoomStore.getState().status).toBe('connected');
    expect(useRoomStore.getState().hasHydratedRemoteSelf).toBe(true);
    expect(useGameStore.getState().trainer.name).toBe('Ash Updated');
    expect(useGameStore.getState().trainer.money).toBe(888);
    expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(1);
  });

  it('does not eject a non-Master player when an empty cached /players snapshot arrives before the root server snapshot', async () => {
    const baseDoc = makeRoomDoc('CACH-9302', 'player-1', 'Ash');
    const player1Entry = baseDoc.players['player-1'];
    const rootOnlyDoc = {
      ...baseDoc,
      players: { 'host-1': baseDoc.players['host-1'] },
    };

    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({ exists: () => true, data: () => rootOnlyDoc }),
          update: vi.fn(),
          set: vi.fn(),
        }),
    );

    useRoomStore.setState({ playerId: 'player-1', isOnline: true });
    expect(await useRoomStore.getState().joinRoom('CACH-9302', 'Ash')).toBe(true);
    const joinedPlayerId = useRoomStore.getState().playerId;

    // Empty cached /players snapshot arrives before root server snapshot
    playersSnapshotHandlers[0].onNext(
      makePlayersQuerySnapshot({}, { fromCache: true, hasPendingWrites: false }),
    );
    snapshotHandlers[0].onNext({
      exists: () => true,
      data: () => rootOnlyDoc,
      metadata: { fromCache: false, hasPendingWrites: false },
    });

    expect(snapshotHandlers[0].unsubscribe).not.toHaveBeenCalled();
    expect(useRoomStore.getState().status).toBe('connected');
    expect(useRoomStore.getState().roomCode).toBe('CACH-9302');
    expect(useRoomStore.getState().hasHydratedRemoteSelf).toBe(true);

    // Server-confirmed /players arrives with joinedPlayerId -> stays connected
    playersSnapshotHandlers[0].onNext(
      makePlayersQuerySnapshot(
        {
          [joinedPlayerId]: {
            ...player1Entry,
            playerId: joinedPlayerId,
            updatedAt: 2000,
          },
        },
        { fromCache: false, hasPendingWrites: false },
      ),
    );
    expect(useRoomStore.getState().status).toBe('connected');
    expect(useRoomStore.getState().roomDoc?.players[joinedPlayerId]?.trainerName).toBe('Ash');
  });

  it('hydrates useGameStore, sets hasHydratedRemoteSelf, updates savedRoomTrainerName, and enables auto-sync when /players delivers remoteSelf after offline reload', async () => {
    authMocks.authInstance.currentUser = null;
    useRoomStore.setState({
      isOnline: false,
      savedRoomCode: 'OFFR-9303',
      savedRole: 'player',
      savedRoomTrainerName: 'Old Name',
      status: 'disconnected',
      roomCode: null,
      roomDoc: null,
      hasHydratedRemoteSelf: false,
    });

    await useRoomStore.getState().reconnectSavedRoom();
    expect(useRoomStore.getState().hasHydratedRemoteSelf).toBe(false);

    // Return online and recover authenticated listeners
    useRoomStore.getState().setOnlineStatus(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(snapshotHandlers).toHaveLength(2);
    expect(playersSnapshotHandlers).toHaveLength(2);

    const baseDoc = makeRoomDoc('OFFR-9303', 'player-1', 'Misty Subcollection');
    const subPlayer1 = {
      ...baseDoc.players['player-1'],
      trainerName: 'Misty Subcollection',
      money: 4200,
      badges: 4,
      lastPatchId: 'patch-sub-hydrate',
      updatedAt: 2000,
    };
    const rootOnlyDoc = {
      ...baseDoc,
      players: { 'host-1': baseDoc.players['host-1'] },
    };

    // Root arrives first without player-1 -> remains unhydrated (waiting for /players)
    snapshotHandlers[1].onNext({
      exists: () => true,
      data: () => rootOnlyDoc,
      metadata: { fromCache: false, hasPendingWrites: false },
    });
    expect(useRoomStore.getState().hasHydratedRemoteSelf).toBe(false);
    expect(useRoomStore.getState().status).toBe('connected');

    // /players delivers player-1 -> immediately hydrates game store and clears hydration gate
    playersSnapshotHandlers[1].onNext(
      makePlayersQuerySnapshot(
        { 'player-1': subPlayer1 },
        { fromCache: false, hasPendingWrites: false },
      ),
    );
    await Promise.resolve();

    expect(useRoomStore.getState().hasHydratedRemoteSelf).toBe(true);
    expect(useRoomStore.getState().savedRoomTrainerName).toBe('Misty Subcollection');
    expect(useGameStore.getState().trainer.name).toBe('Misty Subcollection');
    expect(useGameStore.getState().trainer.money).toBe(4200);
    expect(useGameStore.getState().trainer.badges).toBe(4);

    // Local auto-sync is now enabled
    useGameStore.getState().updateTrainer({ money: 4300 });
    await vi.advanceTimersByTimeAsync(300);
    expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(1);
    expect(
      (firestoreMocks.updateDoc.mock.calls[0][1] as Record<string, unknown>)['money'],
    ).toBe(4300);
  });

  it('immediately removes deleted /players entries without a root update and runs Master legacy migration from raw root players after server /players readiness', async () => {
    const baseDoc = makeRoomDoc('DELP-9304', 'legacy-1', 'Legacy Player');
    const subPlayer2 = {
      ...baseDoc.players['legacy-1'],
      playerId: 'player-2',
      trainerName: 'Sub Player 2',
      updatedAt: 2000,
    };
    const hostDoc = {
      ...baseDoc,
      players: {
        'host-1': baseDoc.players['host-1'],
        'legacy-1': baseDoc.players['legacy-1'],
      },
    };

    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({ exists: () => true, data: () => hostDoc }),
          update: vi.fn(),
          set: vi.fn(),
        }),
    );

    useRoomStore.setState({ playerId: 'host-1', isOnline: true });
    authMocks.authInstance.currentUser = { uid: 'host-uid' };
    expect(await useRoomStore.getState().joinRoom('DELP-9304', 'Master')).toBe(true);

    const migrationTxSet = vi.fn();
    firestoreMocks.runTransaction.mockReset();
    firestoreMocks.runTransaction.mockImplementation(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({ exists: () => false, data: () => undefined }),
          set: migrationTxSet,
          update: vi.fn(),
        }),
    );

    // Root server snapshot arrives first; cached /players arrives -> no migration yet
    snapshotHandlers[0].onNext({
      exists: () => true,
      data: () => hostDoc,
      metadata: { fromCache: false, hasPendingWrites: false },
    });
    playersSnapshotHandlers[0].onNext(
      makePlayersQuerySnapshot(
        { 'host-1': hostDoc.players['host-1'], 'player-2': subPlayer2 },
        { fromCache: true, hasPendingWrites: false },
      ),
    );
    await Promise.resolve();
    expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();
    expect(useRoomStore.getState().roomDoc?.players['player-2']?.trainerName).toBe(
      'Sub Player 2',
    );

    // Server-confirmed /players arrives -> migrates ONLY raw root legacy-1 (not sub-only player-2)
    playersSnapshotHandlers[0].onNext(
      makePlayersQuerySnapshot(
        { 'host-1': hostDoc.players['host-1'], 'player-2': subPlayer2 },
        { fromCache: false, hasPendingWrites: false },
      ),
    );
    await vi.advanceTimersByTimeAsync(0);
    expect(migrationTxSet).toHaveBeenCalledTimes(1);
    expect(
      (migrationTxSet.mock.calls[0][1] as Record<string, unknown>)['playerId'],
    ).toBe('legacy-1');

    // Deleting player-2 from /players removes it immediately from roomDoc.players without any root snapshot
    playersSnapshotHandlers[0].onNext(
      makePlayersQuerySnapshot(
        { 'host-1': hostDoc.players['host-1'] },
        { fromCache: false, hasPendingWrites: false },
      ),
    );
    expect(useRoomStore.getState().roomDoc?.players['player-2']).toBeUndefined();
    expect(useRoomStore.getState().roomDoc?.players['legacy-1']?.trainerName).toBe(
      'Legacy Player',
    );
  });

  it('blocks non-Master hitResolved unlock patches in updateRoomLiveBattle while allowing Master unlocks and normal new-turn resets', async () => {
    const doc = makeRoomDoc('BATTLE-GUARD', 'player-1');
    doc.liveBattle = {
      ...doc.liveBattle,
      selectedMoveId: 'tackle',
      accuracyResult: {
        hit: true,
        netSuccesses: 2,
        isCriticalHit: false,
        isCriticalFailure: false,
        confusionSelfDamage: 0,
        summaryText: 'Colpo a segno',
      } as unknown as NonNullable<typeof doc.liveBattle.accuracyResult>,
      damageApplied: true,
      effectsApplied: true,
      hitResolved: true,
    };

    useRoomStore.setState({
      status: 'connected',
      roomCode: 'BATTLE-GUARD',
      role: 'player',
      playerId: 'player-1',
      roomDoc: doc,
      errorMessage: null,
    });

    // 1. Non-Master attempting to unlock an already resolved hit is blocked
    await useRoomStore.getState().updateRoomLiveBattle({
      hitResolved: false,
      damageApplied: false,
      effectsApplied: false,
    });
    expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();
    expect(useRoomStore.getState().errorMessage).toBe(
      'Azione consentita solo al Master della stanza.',
    );

    // 2. Non-Master normal new-turn reset (accuracyResult: null) is allowed via mediated intent
    const txSetTurn = vi.fn();
    firestoreMocks.setDoc.mockImplementationOnce(
      async (ref: unknown, data: unknown) => {
        txSetTurn(ref, data);
      },
    );
    await useRoomStore.getState().updateRoomLiveBattle({
      accuracyResult: null,
      reactionResult: null,
      damageResult: null,
      damageApplied: false,
      effectsApplied: false,
      hitResolved: false,
    });
    expect(txSetTurn).toHaveBeenCalledTimes(1);
    expect(txSetTurn.mock.calls[0][1]).toMatchObject({
      kind: 'live_battle_patch',
      playerId: 'player-1',
      status: 'pending',
    });

    // 3. Master attempting to unlock an already resolved hit is allowed
    useRoomStore.setState({
      role: 'master',
      playerId: 'host-1',
      errorMessage: null,
    });
    const txUpdateMaster = vi.fn();
    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({ exists: () => true, data: () => doc }),
          update: txUpdateMaster,
        }),
    );
    await useRoomStore.getState().updateRoomLiveBattle({
      hitResolved: false,
      damageApplied: false,
      effectsApplied: false,
    });
    expect(txUpdateMaster).toHaveBeenCalledTimes(1);
    expect(useRoomStore.getState().errorMessage).toBeNull();
  });

  it('enforces Live Room role guards on addRoomEgg, adjustRoomEggDays, and hatchRoomEgg in useRoomStore', async () => {
    const doc = makeRoomDoc('EGG-STORE', 'player-1');
    doc.arena.lockManualPokedexAdd = true;
    doc.players['player-1'].eggs = [
      {
        id: 'egg-unready',
        label: 'Uovo di Bulbasaur',
        speciesId: 'bulbasaur',
        totalDays: 5,
        daysRemaining: 2,
        createdAt: 1000,
      },
      {
        id: 'egg-ready',
        label: 'Uovo Pronto',
        speciesId: 'bulbasaur',
        totalDays: 5,
        daysRemaining: 0,
        createdAt: 1000,
      },
    ];

    const bulbasaur = {
      id: 'bulbasaur',
      dexNumber: 1,
      name: 'Bulbasaur',
      types: ['Grass', 'Poison'] as ['Grass', 'Poison'],
      baseHp: 4,
      suggestedRank: 'starter' as const,
      evolutiveStage: 'First' as const,
      evolutionInfoIt: 'Evolve in Ivysaur',
      heightM: 0.7,
      weightKg: 6.9,
      attributes: {
        strength: { min: 2, max: 4 },
        dexterity: { min: 2, max: 4 },
        vitality: { min: 2, max: 4 },
        special: { min: 2, max: 5 },
        insight: { min: 2, max: 5 },
      },
      abilities: ['Overgrow'],
      descriptionIt: 'Pokémon Seme',
      learnset: [],
    };

    useRoomStore.setState({
      status: 'connected',
      roomCode: 'EGG-STORE',
      role: 'player',
      playerId: 'player-1',
      roomDoc: doc,
      errorMessage: null,
    });

    // Non-Master blocked from adding egg when lockManualPokedexAdd is true
    const blockedAdd = await useRoomStore
      .getState()
      .addRoomEgg('player-1', { label: 'Uovo Illegale', totalDays: 3 });
    expect(blockedAdd).toBeNull();
    expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();

    // Non-Master blocked from adjusting egg days
    const blockedAdjust = await useRoomStore
      .getState()
      .adjustRoomEggDays('player-1', 'egg-unready', -1);
    expect(blockedAdjust.ok).toBe(false);
    expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();

    // Non-Master blocked from force-hatching unready egg
    const blockedHatch = await useRoomStore
      .getState()
      .hatchRoomEgg('player-1', 'egg-unready', bulbasaur);
    expect(blockedHatch.ok).toBe(false);
    expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();

    // Non-Master allowed to hatch ready egg with assigned species (via Master-mediated intent when locked)
    const txSetReady = vi.fn();
    firestoreMocks.setDoc.mockImplementationOnce(
      async (ref: unknown, data: unknown) => {
        txSetReady(ref, data);
      },
    );
    const allowedHatch = await useRoomStore
      .getState()
      .hatchRoomEgg('player-1', 'egg-ready', bulbasaur);
    expect(allowedHatch.ok).toBe(true);
    expect(txSetReady).toHaveBeenCalledTimes(1);
    expect(txSetReady.mock.calls[0][1]).toMatchObject({
      kind: 'hatch_egg',
      playerId: 'player-1',
      status: 'pending',
      payload: {
        eggId: 'egg-ready',
        speciesId: 'bulbasaur',
      },
    });
    expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();

    // Master allowed to adjust egg days
    useRoomStore.setState({
      role: 'master',
      playerId: 'host-1',
      errorMessage: null,
    });
    const txUpdateMasterAdj = vi.fn();
    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({ exists: () => true, data: () => doc }),
          update: txUpdateMasterAdj,
        }),
    );
    const masterAdjust = await useRoomStore
      .getState()
      .adjustRoomEggDays('player-1', 'egg-unready', -1);
    expect(masterAdjust.ok).toBe(true);
    expect(txUpdateMasterAdj).toHaveBeenCalledTimes(1);
  });

  it('guards all 11 shared combat actions for non-Master callers while allowing active-battle player flows and Master overrides', async () => {
    const makeMon = (
      instanceId: string,
      nickname: string,
      speciesId = 'pikachu',
    ): PokemonInstance => ({
      instanceId,
      speciesId,
      nickname,
      rank: 'starter',
      nature: 'Hardy',
      abilityId: 'static',
      currentHp: 5,
      currentWill: 3,
      attributes: {
        strength: 2,
        dexterity: 3,
        vitality: 2,
        special: 2,
        insight: 2,
      },
      skills: {
        brawl: 1,
        channel: 1,
        clash: 1,
        evasion: 1,
        alert: 1,
        athletic: 1,
        nature: 0,
        stealth: 0,
        etiquette: 0,
        intimidate: 0,
        perform: 0,
      },
      socialAttributes: {
        tough: 1,
        cool: 1,
        beauty: 1,
        cute: 1,
        clever: 1,
      },
      knownMoveIds: ['tackle'],
      statuses: [],
      trainingPoints: 0,
      happiness: 2,
      loyalty: 2,
    });

    const p1MonA = makeMon('p1-mon-a', 'Pikachu');
    const p1MonB = makeMon('p1-mon-b', 'Eevee', 'eevee');
    const p2MonA = makeMon('p2-mon-a', 'Staryu', 'staryu');
    const p2Bench = makeMon('p2-bench', 'Psyduck', 'psyduck');
    const wildMon = makeMon('wild-zubat', 'Zubat', 'zubat');

    const buildActiveBattleDoc = (battleStatus: 'idle' | 'active' = 'active') => {
      const doc = makeRoomDoc('COMBAT-GUARD', 'player-1');
      doc.players['player-1'].team = [p1MonA, p1MonB];
      doc.players['player-2'] = {
        ...doc.players['player-1'],
        playerId: 'player-2',
        authUid: 'player-2-uid',
        trainerName: 'Misty',
        team: [p2MonA, p2Bench],
      };
      doc.wildRoster = [wildMon];
      doc.arena = {
        ...doc.arena,
        battleStatus,
        attackerId: 'player-1:p1-mon-a',
        defenderId: 'wild:wild-zubat',
        lockManualPokedexAdd: true,
        freePokeballs: false,
        battlefield: {
          ...(doc.arena.battlefield ?? {
            terrain: 'none',
            attackerHazards: [],
            defenderHazards: [],
            attackerScreens: [],
            defenderScreens: [],
          }),
          allySideIds: ['player-1:p1-mon-a'],
          foeSideIds: ['wild:wild-zubat', 'player-2:p2-mon-a'],
          selectedTargetIds: ['wild:wild-zubat', 'player-2:p2-mon-a'],
        },
      };
      return doc;
    };

    const mockIntentTx = (_doc: ReturnType<typeof makeRoomDoc>) => {
      const txSet = vi.fn();
      firestoreMocks.setDoc.mockImplementationOnce(
        async (ref: unknown, data: unknown) => {
          txSet(ref, data);
        },
      );
      return txSet;
    };

    const mockMasterTx = (doc: ReturnType<typeof makeRoomDoc>) => {
      const txUpdate = vi.fn();
      firestoreMocks.runTransaction.mockImplementationOnce(
        async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
          cb({
            get: async () => ({ exists: () => true, data: () => doc }),
            update: txUpdate,
            set: vi.fn(),
          }),
      );
      return txUpdate;
    };

    const validReaction: PendingReactionPrompt = {
      id: 'react-1',
      attackerRefId: 'player-1:p1-mon-a',
      attackerName: 'Pikachu',
      defenderRefId: 'wild:wild-zubat',
      defenderName: 'Zubat',
      moveId: 'tackle',
      moveName: 'Azione',
      accuracySuccesses: 2,
      status: 'pending',
      createdAt: 1000,
    };

    const foreignReaction: PendingReactionPrompt = {
      ...validReaction,
      id: 'react-foreign',
      attackerRefId: 'player-2:p2-mon-a',
      defenderRefId: 'wild:wild-zubat',
    };

    const validEntryPrompt: PendingEntryAbilityPrompt = {
      id: 'entry-1',
      combatantRefId: 'player-1:p1-mon-a',
      pokemonId: 'p1-mon-a',
      pokemonName: 'Pikachu',
      side: 'attacker',
      abilityId: 'intimidate',
      abilityNameIt: 'Prepotenza',
      effectKind: 'intimidate',
      summaryIt: 'Riduce Forza avversaria',
      targetRefId: 'wild:wild-zubat',
    };

    // --- A. Out-of-battle (battleStatus === 'idle') blocks non-Master combat actions ---
    const idleDoc = buildActiveBattleDoc('idle');
    useRoomStore.setState({
      status: 'connected',
      roomCode: 'COMBAT-GUARD',
      role: 'player',
      playerId: 'player-1',
      roomDoc: idleDoc,
      hasHydratedRemoteSelf: true,
      errorMessage: null,
    });

    await useRoomStore.getState().setRoomPendingReaction(validReaction);
    expect(await useRoomStore.getState().setRoomPendingReactions([validReaction])).toBeNull();
    expect(
      await useRoomStore.getState().commitRoomCombatHitResolution({
        attackerPokemon: p1MonA,
        defenderPokemon: { ...wildMon, currentHp: 3 },
      }),
    ).toBeNull();
    expect(
      await useRoomStore.getState().commitRoomMultiTargetCombatHit({
        attackerRefId: 'player-1:p1-mon-a',
        targetResolutions: [
          { targetRefId: 'wild:wild-zubat', damageDealt: 2, koTriggered: false },
        ],
        logEntries: [],
      }),
    ).toBeNull();
    expect(
      await useRoomStore.getState().deployRoomMultiKoReplacements({
        replacements: [
          {
            side: 'ally',
            replacedRefId: 'player-1:p1-mon-a',
            replacementRefId: 'player-1:p1-mon-b',
            replacementDisplayName: 'Eevee',
            replacementBaseInitiative: 3,
          },
        ],
      }),
    ).toBeNull();
    expect(
      await useRoomStore.getState().enqueueRoomEntryAbilityPrompts(validEntryPrompt),
    ).toEqual([]);
    await useRoomStore.getState().setRoomActionNumber('attacker', 2);
    expect(
      (await useRoomStore.getState().applyRoomMoveStatChange('attacker', 'strength', 1))
        .changed,
    ).toBe(false);
    expect(
      await useRoomStore.getState().applyRoomBatonPassSwitch({
        side: 'attacker',
        outgoingPokemonId: 'p1-mon-a',
        incomingPokemonId: 'p1-mon-b',
        incomingRefId: 'player-1:p1-mon-b',
      }),
    ).toBe(false);
    expect(
      await useRoomStore.getState().recordRoomBallFetch('player-1:p1-mon-a'),
    ).toBe(false);
    expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();

    // --- B. Active battle: blocked unauthorized non-Master calls ---
    const activeDoc = buildActiveBattleDoc('active');
    activeDoc.masterRequest = {
      id: 'req-p2-only',
      kind: 'skill_check',
      createdAt: 1000,
      targetPlayerIds: ['player-2'],
      subject: 'trainer',
      reason: 'Solo Misty',
      completedBy: [],
    };
    useRoomStore.setState({
      role: 'player',
      playerId: 'player-1',
      roomDoc: activeDoc,
      errorMessage: null,
    });

    // 1 & 2. Cannot clear pending reactions or enqueue for foreign combatants
    await useRoomStore.getState().setRoomPendingReaction(null);
    expect(useRoomStore.getState().errorMessage).toBe(
      'Azione consentita solo al Master della stanza.',
    );
    expect(await useRoomStore.getState().setRoomPendingReactions([])).toBeNull();
    await useRoomStore.getState().setRoomPendingReaction(foreignReaction);
    expect(useRoomStore.getState().errorMessage).toBe(
      'Puoi modificare solo il tuo allenatore e la tua squadra.',
    );
    expect(
      await useRoomStore.getState().setRoomPendingReactions([foreignReaction]),
    ).toBeNull();

    // 3. commitRoomCombatHitResolution rejects disallowed arenaPatch keys (Master options, battleStatus) & uninvolved Pokemon
    expect(
      await useRoomStore.getState().commitRoomCombatHitResolution({
        attackerPokemon: p1MonA,
        arenaPatch: { lockManualPokedexAdd: false },
      }),
    ).toBeNull();
    expect(useRoomStore.getState().errorMessage).toBe(
      'Azione consentita solo al Master della stanza.',
    );
    expect(
      await useRoomStore.getState().commitRoomCombatHitResolution({
        attackerPokemon: p1MonA,
        arenaPatch: { battleStatus: 'idle' },
      }),
    ).toBeNull();
    expect(
      await useRoomStore.getState().commitRoomCombatHitResolution({
        attackerPokemon: p1MonA,
        extraUpdatedPokemons: [{ ...p2Bench, currentHp: 0 }],
      }),
    ).toBeNull();
    expect(useRoomStore.getState().errorMessage).toBe(
      'Puoi modificare solo il tuo allenatore e la tua squadra.',
    );

    // 4. commitRoomMultiTargetCombatHit rejects unowned attacker or uninvolved target
    expect(
      await useRoomStore.getState().commitRoomMultiTargetCombatHit({
        attackerRefId: 'player-2:p2-mon-a',
        targetResolutions: [
          { targetRefId: 'wild:wild-zubat', damageDealt: 2, koTriggered: false },
        ],
        logEntries: [],
      }),
    ).toBeNull();
    expect(
      await useRoomStore.getState().commitRoomMultiTargetCombatHit({
        attackerRefId: 'player-1:p1-mon-a',
        targetResolutions: [
          { targetRefId: 'player-2:p2-bench', damageDealt: 2, koTriggered: false },
        ],
        logEntries: [],
      }),
    ).toBeNull();

    // 5. deployRoomMultiKoReplacements rejects replacing unowned Pokemon
    expect(
      await useRoomStore.getState().deployRoomMultiKoReplacements({
        replacements: [
          {
            side: 'foe',
            replacedRefId: 'player-2:p2-mon-a',
            replacementRefId: 'player-2:p2-bench',
            replacementDisplayName: 'Psyduck',
            replacementBaseInitiative: 2,
          },
        ],
      }),
    ).toBeNull();

    // 6. enqueueRoomEntryAbilityPrompts rejects unowned combatant
    expect(
      await useRoomStore.getState().enqueueRoomEntryAbilityPrompts({
        ...validEntryPrompt,
        combatantRefId: 'player-2:p2-mon-a',
      }),
    ).toEqual([]);

    // 7. setRoomActionNumber rejects defender side not owned by player-1
    await useRoomStore.getState().setRoomActionNumber('defender', 3);

    // 8. applyRoomMoveStatChange rejects when player does not own either active combatant
    const foreignBattleDoc = buildActiveBattleDoc('active');
    foreignBattleDoc.arena.attackerId = 'player-2:p2-mon-a';
    foreignBattleDoc.arena.defenderId = 'wild:wild-zubat';
    useRoomStore.setState({ roomDoc: foreignBattleDoc });
    expect(
      (await useRoomStore.getState().applyRoomMoveStatChange('attacker', 'strength', 1))
        .changed,
    ).toBe(false);
    useRoomStore.setState({ roomDoc: activeDoc });

    // 9. applyRoomBatonPassSwitch rejects unowned side or incoming Pokemon
    expect(
      await useRoomStore.getState().applyRoomBatonPassSwitch({
        side: 'defender',
        outgoingPokemonId: 'wild-zubat',
        incomingPokemonId: 'p1-mon-b',
        incomingRefId: 'player-1:p1-mon-b',
      }),
    ).toBe(false);

    // 10. recordRoomBallFetch rejects unowned or benched (non-active) Pokemon
    expect(
      await useRoomStore.getState().recordRoomBallFetch('player-2:p2-mon-a'),
    ).toBe(false);
    expect(
      await useRoomStore.getState().recordRoomBallFetch('player-1:p1-mon-b'),
    ).toBe(false);

    // 11. completeRoomMasterRequest rejects untargeted player
    await useRoomStore.getState().completeRoomMasterRequest('Fatto');
    expect(useRoomStore.getState().errorMessage).toBe(
      'Puoi modificare solo il tuo allenatore e la tua squadra.',
    );
    expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();

    // --- C. Active battle: legitimate non-Master player flows succeed with payload sanitization ---
    // 1 & 2. Pending reactions enqueue
    const txReact1 = mockIntentTx(activeDoc);
    await useRoomStore.getState().setRoomPendingReaction(validReaction);
    expect(txReact1).toHaveBeenCalledTimes(1);

    const txReactList = mockIntentTx(activeDoc);
    expect(
      await useRoomStore.getState().setRoomPendingReactions([validReaction]),
    ).not.toBeNull();
    expect(txReactList).toHaveBeenCalledTimes(1);

    // 3. commitRoomCombatHitResolution strips masterOverride and clamps non-owned defender fields
    const txHit = mockIntentTx(activeDoc);
    const hitRes = await useRoomStore.getState().commitRoomCombatHitResolution({
      attackerPokemon: { ...p1MonA, currentWill: 2 },
      defenderPokemon: {
        ...wildMon,
        currentHp: 2,
        nickname: 'HACKED-NAME',
        happiness: 99,
      },
      arenaPatch: { attackerActionNumber: 2 },
      weather: 'rain',
      masterOverride: true,
    });
    expect(hitRes).not.toBeNull();
    expect(txHit).toHaveBeenCalledTimes(1);
    const submittedHitPayload = txHit.mock.calls[0][1].payload.payload;
    expect(submittedHitPayload.masterOverride).toBeUndefined();
    expect(submittedHitPayload.defenderPokemon.currentHp).toBe(2);
    expect(submittedHitPayload.defenderPokemon.nickname).toBe('Zubat');
    expect(submittedHitPayload.defenderPokemon.happiness).toBe(2);

    // 4. commitRoomMultiTargetCombatHit clamps non-owned targets to battle-safe fields
    const txMulti = mockIntentTx(activeDoc);
    const multiRes = await useRoomStore.getState().commitRoomMultiTargetCombatHit({
      attackerRefId: 'player-1:p1-mon-a',
      targetResolutions: [
        {
          targetRefId: 'wild:wild-zubat',
          updatedPokemon: { ...wildMon, currentHp: 1, nickname: 'TAMPERED' },
          damageDealt: 4,
          koTriggered: false,
        },
      ],
      logEntries: [],
    });
    expect(multiRes).not.toBeNull();
    expect(
      txMulti.mock.calls[0][1].payload.payload.targetResolutions[0].updatedPokemon
        .currentHp,
    ).toBe(1);
    expect(
      txMulti.mock.calls[0][1].payload.payload.targetResolutions[0].updatedPokemon
        .nickname,
    ).toBe('Zubat');

    // 5. deployRoomMultiKoReplacements for owned Pokemon
    const txKo = mockIntentTx(activeDoc);
    expect(
      await useRoomStore.getState().deployRoomMultiKoReplacements({
        replacements: [
          {
            side: 'ally',
            replacedRefId: 'player-1:p1-mon-a',
            replacementRefId: 'player-1:p1-mon-b',
            replacementDisplayName: 'Eevee',
            replacementBaseInitiative: 3,
          },
        ],
      }),
    ).not.toBeNull();
    expect(txKo).toHaveBeenCalledTimes(1);

    // 6. enqueueRoomEntryAbilityPrompts for owned Pokemon
    const txEntry = mockIntentTx(activeDoc);
    expect(
      await useRoomStore.getState().enqueueRoomEntryAbilityPrompts(validEntryPrompt),
    ).toHaveLength(1);
    expect(txEntry).toHaveBeenCalledTimes(1);

    // 7. setRoomActionNumber for owned attacker side
    const txActionNum = mockIntentTx(activeDoc);
    await useRoomStore.getState().setRoomActionNumber('attacker', 2);
    expect(txActionNum).toHaveBeenCalledTimes(1);

    // 8. applyRoomMoveStatChange on own side or opponent side during active battle
    const txStat = mockIntentTx(activeDoc);
    expect(
      (await useRoomStore.getState().applyRoomMoveStatChange('defender', 'strength', -1))
        .changed,
    ).toBe(true);
    expect(txStat).toHaveBeenCalledTimes(1);

    // 9. applyRoomBatonPassSwitch for owned attacker side
    const txBaton = mockIntentTx(activeDoc);
    expect(
      await useRoomStore.getState().applyRoomBatonPassSwitch({
        side: 'attacker',
        outgoingPokemonId: 'p1-mon-a',
        incomingPokemonId: 'p1-mon-b',
        incomingRefId: 'player-1:p1-mon-b',
      }),
    ).toBe(true);
    expect(txBaton).toHaveBeenCalledTimes(1);

    // 10. recordRoomBallFetch for owned active combatant
    const txBall = mockIntentTx(activeDoc);
    expect(
      await useRoomStore.getState().recordRoomBallFetch('player-1:p1-mon-a'),
    ).toBe(true);
    expect(txBall).toHaveBeenCalledTimes(1);

    // 11. completeRoomMasterRequest succeeds when targeted ('all' or own playerId)
    activeDoc.masterRequest = {
      ...activeDoc.masterRequest,
      targetPlayerIds: ['player-1'],
    };
    const txReqSelf = mockIntentTx(activeDoc);
    await useRoomStore.getState().completeRoomMasterRequest('Ok');
    expect(txReqSelf).toHaveBeenCalledTimes(1);

    activeDoc.masterRequest = {
      ...activeDoc.masterRequest,
      targetPlayerIds: 'all',
    };
    const txReqAll = mockIntentTx(activeDoc);
    await useRoomStore.getState().completeRoomMasterRequest('Ok all');
    expect(txReqAll).toHaveBeenCalledTimes(1);

    // --- D. Master retains unrestricted overrides (including clearing reactions & masterOverride) ---
    useRoomStore.setState({
      role: 'master',
      playerId: 'host-1',
      roomDoc: idleDoc,
      errorMessage: null,
    });
    const txMasterClear = mockMasterTx(idleDoc);
    await useRoomStore.getState().setRoomPendingReaction(null);
    expect(txMasterClear).toHaveBeenCalledTimes(1);

    const txMasterHit = mockMasterTx(idleDoc);
    await useRoomStore.getState().commitRoomCombatHitResolution({
      defenderPokemon: { ...wildMon, currentHp: 1, nickname: 'Boss Zubat' },
      arenaPatch: { lockManualPokedexAdd: false },
      masterOverride: true,
    });
    expect(txMasterHit).toHaveBeenCalledTimes(1);

    // --- E. firestore.rules protects all 5 Master battle option lock keys ---
    for (const optionKey of [
      'allowFreeTransformations',
      'dynamaxSpotActive',
      'hideMoveEffectiveness',
      'freePokeballs',
      'lockManualPokedexAdd',
    ]) {
      expect(firestoreRulesSource).toContain(optionKey);
    }
    expect(firestoreRulesSource).toContain('validPlayerArenaIntent()');
  });
});

describe('useRoomStore tradeRoomPokemon Master gate and applyRoomBagItem target ownership checks', () => {
  const baseSpecies = pokedexData[0] as unknown as PokemonSpecies;
  const speciesMap: Record<string, PokemonSpecies> = {
    [baseSpecies.id]: baseSpecies,
  };
  const potionItem: ItemData = {
    id: 'pozione',
    nameIt: 'Pozione',
    category: 'healing',
    price: 200,
    effectIt: 'Cura 2 PS',
    healHp: 2,
  };

  function makePokemon(instanceId: string, nickname: string): PokemonInstance {
    return {
      instanceId,
      speciesId: baseSpecies.id,
      nickname,
      rank: 'starter',
      abilityId: baseSpecies.abilities?.[0] ?? 'static',
      nature: 'Hardy',
      attributes: {
        strength: 2,
        dexterity: 2,
        vitality: 2,
        special: 2,
        insight: 2,
      },
      socialAttributes: { tough: 1, cool: 1, beauty: 1, cute: 1, clever: 1 },
      skills: {},
      currentHp: 1,
      currentWill: 3,
      trainingPoints: 0,
      happiness: 2,
      loyalty: 2,
      knownMoveIds: [],
      statuses: [],
    };
  }

  function makeTradeAndBagRoomDoc() {
    const doc = buildFreshRoomDocument({
      roomCode: 'TEST-1234',
      hostId: 'host-1',
      masterUid: 'host-uid',
      trainerName: 'Master',
      trainerRank: 'starter',
      defenseMode: 'videogame',
      patchId: 'patch-init',
      now: 1000,
    });
    doc.players['host-1'].inventory = { pozione: 5 };
    doc.players['plr_a'] = {
      ...doc.players['host-1'],
      playerId: 'plr_a',
      authUid: 'uid-a',
      trainerName: 'Alice',
      role: 'player',
      team: [makePokemon('pkmn_a1', 'AliceMon')],
      inventory: { pozione: 3 },
      lastPatchId: 'patch-a-init',
    };
    doc.players['plr_b'] = {
      ...doc.players['host-1'],
      playerId: 'plr_b',
      authUid: 'uid-b',
      trainerName: 'Bob',
      role: 'player',
      team: [makePokemon('pkmn_b1', 'BobMon')],
      inventory: { pozione: 2 },
      lastPatchId: 'patch-b-init',
    };
    doc.wildRoster = [makePokemon('wild_1', 'WildMon')];
    doc.npcRoster = [
      {
        id: 'npc_1',
        name: 'Rival',
        title: 'Rivale',
        rank: 'starter',
        team: [makePokemon('npc_pkmn_1', 'NpcMon')],
      },
    ];
    return doc;
  }

  function mockRoomTx(serverDoc: ReturnType<typeof makeTradeAndBagRoomDoc>) {
    const txUpdate = vi.fn();
    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({ exists: () => true, data: () => serverDoc }),
          update: txUpdate,
          set: vi.fn(),
        }),
    );
    return txUpdate;
  }

  beforeEach(async () => {
    firestoreMocks.runTransaction.mockReset();
    firestoreMocks.updateDoc.mockReset();
    firestoreMocks.updateDoc.mockResolvedValue(undefined);
    authMocks.authInstance.currentUser = { uid: 'uid-a' };
    await useRoomStore.getState().leaveRoom();
    useGameStore.getState().resetLocalSession();
  });

  afterEach(async () => {
    await useRoomStore.getState().leaveRoom();
  });

  it('blocks non-Master tradeRoomPokemon and foreign-target applyRoomBagItem without touching Firestore', async () => {
    const roomDoc = makeTradeAndBagRoomDoc();
    useRoomStore.setState({
      status: 'connected',
      roomCode: 'TEST-1234',
      role: 'player',
      playerId: 'plr_a',
      roomDoc,
      errorMessage: null,
    });

    const tradeRes = await useRoomStore
      .getState()
      .tradeRoomPokemon('plr_a', 'pkmn_a1', 'plr_b', 'pkmn_b1', speciesMap);
    expect(tradeRes.ok).toBe(false);
    expect(tradeRes.errorIt).toBeTruthy();

    const bagVictimRes = await useRoomStore.getState().applyRoomBagItem({
      actorPlayerId: 'plr_a',
      targetRefId: 'pkmn_b1',
      item: potionItem,
      targetSpecies: baseSpecies,
      defenseMode: 'videogame',
    });
    expect(bagVictimRes.ok).toBe(false);
    expect(bagVictimRes.messageIt).toBeTruthy();

    const bagWildRes = await useRoomStore.getState().applyRoomBagItem({
      actorPlayerId: 'plr_a',
      targetRefId: 'wild_1',
      item: potionItem,
      targetSpecies: baseSpecies,
      defenseMode: 'videogame',
    });
    expect(bagWildRes.ok).toBe(false);
    expect(bagWildRes.messageIt).toBeTruthy();

    const bagNpcRes = await useRoomStore.getState().applyRoomBagItem({
      actorPlayerId: 'plr_a',
      targetRefId: 'npc_pkmn_1',
      item: potionItem,
      targetSpecies: baseSpecies,
      defenseMode: 'videogame',
    });
    expect(bagNpcRes.ok).toBe(false);
    expect(bagNpcRes.messageIt).toBeTruthy();

    expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();
    expect(roomDoc.players['plr_b'].team[0].instanceId).toBe('pkmn_b1');
    expect(roomDoc.players['plr_b'].team[0].currentHp).toBe(1);
    expect(roomDoc.wildRoster[0].currentHp).toBe(1);
    expect(roomDoc.npcRoster?.[0].team[0].currentHp).toBe(1);
  });

  it('rejects stale local roomDoc bag item targeting inside the transaction via restrictToActorTeam', async () => {
    const localStaleDoc = makeTradeAndBagRoomDoc();
    const serverFreshDoc = makeTradeAndBagRoomDoc();
    // Simulate pkmn_a1 having already been moved to plr_b on the server
    const movedMon = serverFreshDoc.players['plr_a'].team.pop()!;
    serverFreshDoc.players['plr_b'].team.push(movedMon);

    useRoomStore.setState({
      status: 'connected',
      roomCode: 'TEST-1234',
      role: 'player',
      playerId: 'plr_a',
      roomDoc: localStaleDoc,
      errorMessage: null,
    });

    const txUpdate = mockRoomTx(serverFreshDoc);
    const res = await useRoomStore.getState().applyRoomBagItem({
      actorPlayerId: 'plr_a',
      targetRefId: 'pkmn_a1',
      item: potionItem,
      targetSpecies: baseSpecies,
      defenseMode: 'videogame',
      // Attempt to spoof unrestricted flag as non-Master; store must override to true
      restrictToActorTeam: false,
    });

    expect(res.ok).toBe(false);
    expect(res.messageIt).toBeTruthy();
    expect(txUpdate).not.toHaveBeenCalled();
    expect(serverFreshDoc.players['plr_b'].team.find((p) => p.instanceId === 'pkmn_a1')?.currentHp).toBe(1);
  });

  it('allows players to use bag items on their own team and preserves full Master trade and bag access', async () => {
    const roomDoc = makeTradeAndBagRoomDoc();
    useRoomStore.setState({
      status: 'connected',
      roomCode: 'TEST-1234',
      role: 'player',
      playerId: 'plr_a',
      roomDoc,
      errorMessage: null,
    });

    // Player uses Potion on own Pokemon
    const txOwnBag = mockRoomTx(roomDoc);
    const ownBagRes = await useRoomStore.getState().applyRoomBagItem({
      actorPlayerId: 'plr_a',
      targetRefId: 'pkmn_a1',
      item: potionItem,
      targetSpecies: baseSpecies,
      defenseMode: 'videogame',
    });
    expect(ownBagRes.ok).toBe(true);
    expect(ownBagRes.updatedPokemon?.currentHp).toBe(3);
    expect(ownBagRes.updatedInventory?.pozione).toBe(2);
    expect(txOwnBag).toHaveBeenCalledTimes(1);

    // Master retains full trade and bag item access across all rosters
    authMocks.authInstance.currentUser = { uid: 'host-uid' };
    useRoomStore.setState({
      status: 'connected',
      roomCode: 'TEST-1234',
      role: 'master',
      playerId: 'host-1',
      roomDoc,
      errorMessage: null,
    });

    const txMasterTrade = mockRoomTx(roomDoc);
    const masterTradeRes = await useRoomStore
      .getState()
      .tradeRoomPokemon('plr_a', 'pkmn_a1', 'plr_b', 'pkmn_b1', speciesMap);
    expect(masterTradeRes.ok).toBe(true);
    expect(txMasterTrade).toHaveBeenCalledTimes(1);

    for (const targetRefId of ['pkmn_b1', 'wild_1', 'npc_pkmn_1']) {
      const txMasterBag = mockRoomTx(roomDoc);
      const masterBagRes = await useRoomStore.getState().applyRoomBagItem({
        actorPlayerId: 'host-1',
        targetRefId,
        item: potionItem,
        targetSpecies: baseSpecies,
        defenseMode: 'videogame',
      });
      expect(masterBagRes.ok).toBe(true);
      expect(masterBagRes.updatedPokemon?.currentHp).toBe(3);
      expect(txMasterBag).toHaveBeenCalledTimes(1);
    }
  });
});

describe('reconcileRoomDocument structural sharing and metadata-only snapshot stability', () => {
  let snapshotHandlers: SnapshotHandlers[];

  beforeEach(async () => {
    vi.useFakeTimers();
    snapshotHandlers = [];
    firestoreMocks.runTransaction.mockReset();
    firestoreMocks.updateDoc.mockReset();
    firestoreMocks.updateDoc.mockResolvedValue(undefined);
    firestoreMocks.onSnapshot.mockReset();
    firestoreMocks.onSnapshot.mockImplementation(
      (
        ref: unknown,
        _opts: unknown,
        onNext: (snap: unknown) => void,
        onError: (err: unknown) => void,
      ) => {
        const unsubscribe = vi.fn();
        if ((ref as { type?: string } | null)?.type !== 'collection') {
          snapshotHandlers.push({ onNext, onError, unsubscribe });
        }
        return unsubscribe;
      },
    );

    authMocks.authInstance.currentUser = { uid: 'test-anon-uid' };
    authMocks.signInAnonymously.mockReset();
    authMocks.signInAnonymously.mockImplementation(async () => {
      authMocks.authInstance.currentUser = { uid: 'test-anon-uid' };
      return { user: { uid: 'test-anon-uid' } };
    });

    await useRoomStore.getState().leaveRoom();
    useGameStore.getState().resetLocalSession();
    useRoomStore.setState({
      playerId: 'player-1',
      savedRoomCode: null,
      savedRole: null,
      status: 'disconnected',
      roomCode: null,
      role: null,
      roomDoc: null,
      isOnline: true,
      hasHydratedRemoteSelf: false,
      errorMessage: null,
    });
  });

  afterEach(async () => {
    await useRoomStore.getState().leaveRoom();
    vi.useRealTimers();
  });

  it('preserves exact references for all unchanged top-level slices and unchanged player entries', () => {
    const prev = makeRoomDoc('ROOM-SHARE1', 'player-1', 'Ash');
    prev.players['player-2'] = {
      ...prev.players['player-1'],
      playerId: 'player-2',
      trainerName: 'Misty',
      pokedex: {
        seenSpeciesIds: ['staryu'],
        caughtSpeciesIds: ['staryu'],
      },
    };
    prev.mapState = createDefaultRoomMapState(1000);
    prev.campaignJournal = {
      pinnedSummary: 'Verso Plumbeopoli',
      objectives: [{ id: 'obj-1', text: 'Sconfiggi Brock', completed: false }],
      entries: [],
      updatedAt: 1000,
    };

    // Deep clone simulating a fresh Firestore snapshot where ONLY arena.round changed
    const nextArenaOnly = structuredClone(prev);
    nextArenaOnly.updatedAt = 2000;
    nextArenaOnly.arena.round = 3;

    const reconciledArena = reconcileRoomDocument(prev, nextArenaOnly)!;
    expect(reconciledArena).not.toBe(prev);
    expect(reconciledArena.arena).not.toBe(prev.arena);
    expect(reconciledArena.arena.round).toBe(3);

    // Every unrelated slice preserves its exact previous reference
    expect(reconciledArena.defenseMode).toBe(prev.defenseMode);
    expect(reconciledArena.weather).toBe(prev.weather);
    expect(reconciledArena.sceneClock).toBe(prev.sceneClock);
    expect(reconciledArena.liveBattle).toBe(prev.liveBattle);
    expect(reconciledArena.activeContest).toBe(prev.activeContest);
    expect(reconciledArena.extendedCheck).toBe(prev.extendedCheck);
    expect(reconciledArena.campaignJournal).toBe(prev.campaignJournal);
    expect(reconciledArena.wildRoster).toBe(prev.wildRoster);
    expect(reconciledArena.npcRoster).toBe(prev.npcRoster);
    expect(reconciledArena.masterRequest).toBe(prev.masterRequest);
    expect(reconciledArena.lastNewDayReport).toBe(prev.lastNewDayReport);
    expect(reconciledArena.mapState).toBe(prev.mapState);
    expect(reconciledArena.players).toBe(prev.players);

    // Updating only player-1's money preserves player-2 and host-1 references
    // AND preserves player-1's unchanged pokedex and team references
    const nextPlayerEdit = structuredClone(reconciledArena);
    nextPlayerEdit.updatedAt = 3000;
    nextPlayerEdit.players['player-1'].money = 250;

    const reconciledPlayer = reconcileRoomDocument(reconciledArena, nextPlayerEdit)!;
    expect(reconciledPlayer.players).not.toBe(reconciledArena.players);
    expect(reconciledPlayer.players['player-1']).not.toBe(reconciledArena.players['player-1']);
    expect(reconciledPlayer.players['player-1'].money).toBe(250);
    expect(reconciledPlayer.players['player-1'].pokedex).toBe(reconciledArena.players['player-1'].pokedex);
    expect(reconciledPlayer.players['player-1'].team).toBe(reconciledArena.players['player-1'].team);
    expect(reconciledPlayer.players['player-2']).toBe(reconciledArena.players['player-2']);
    expect(reconciledPlayer.players['host-1']).toBe(reconciledArena.players['host-1']);
    expect(reconciledPlayer.arena).toBe(reconciledArena.arena);
  });

  it('reconciles modified player entries in a single pass per sub-field and preserves unchanged sub-fields', () => {
    const prev = makeRoomDoc('ROOM-SINGLEPASS', 'player-1', 'Ash');
    prev.players['player-1'].pokedex = {
      seenSpeciesIds: ['pikachu', 'bulbasaur'],
      caughtSpeciesIds: ['pikachu'],
    };

    const nextDoc = structuredClone(prev);
    nextDoc.updatedAt = 2500;
    nextDoc.players['player-1'].money = 777;

    // Instrument next player's pokedex.seenSpeciesIds getter to verify at most 1 traversal pass
    let pokedexReads = 0;
    const clonedPokedex = nextDoc.players['player-1'].pokedex!;
    const seenList = [...clonedPokedex.seenSpeciesIds];
    Object.defineProperty(clonedPokedex, 'seenSpeciesIds', {
      enumerable: true,
      configurable: true,
      get() {
        pokedexReads += 1;
        return seenList;
      },
    });

    const reconciled = reconcileRoomDocument(prev, nextDoc)!;
    expect(reconciled.players['player-1'].money).toBe(777);
    expect(reconciled.players['player-1'].pokedex).toBe(prev.players['player-1'].pokedex);
    // Single-pass equality check reads the sub-field property exactly once (not twice)
    expect(pokedexReads).toBe(1);

    // Identical cloned player entry still returns exact previous entry reference
    const identicalClone = structuredClone(prev);
    const reconciledIdentical = reconcileRoomDocument(prev, identicalClone)!;
    expect(reconciledIdentical).toBe(prev);
    expect(reconciledIdentical.players['player-1']).toBe(prev.players['player-1']);
  });

  it('reconciles mapState.maps per scene so editing one scene in a 10-map room preserves references for all 9 unchanged scenes', () => {
    const prev = makeRoomDoc('ROOM-10MAPS', 'host-1', 'Master');
    const baseMap = createDefaultRoomMapState(1000);
    const templateScene = baseMap.maps[0]!;
    prev.mapState = {
      ...baseMap,
      activeMapId: 'map_scene_0',
      maps: Array.from({ length: 10 }, (_, idx) => ({
        ...structuredClone(templateScene),
        id: `map_scene_${idx}`,
        name: `Mappa ${idx}`,
      })),
    };

    const next = structuredClone(prev);
    next.updatedAt = 2000;
    next.mapState!.updatedAt = 2000;
    next.mapState!.maps[3]!.fogCells = ['0_0', '1_0'];
    next.mapState!.maps[3]!.updatedAt = 2000;

    const reconciled = reconcileRoomDocument(prev, next)!;
    expect(reconciled.mapState).not.toBe(prev.mapState);
    expect(reconciled.mapState?.maps).not.toBe(prev.mapState.maps);
    expect(reconciled.mapState?.maps[3]).not.toBe(prev.mapState.maps[3]);
    expect(reconciled.mapState?.maps[3]?.fogCells).toEqual(['0_0', '1_0']);

    for (let i = 0; i < 10; i += 1) {
      if (i === 3) continue;
      expect(reconciled.mapState?.maps[i]).toBe(prev.mapState.maps[i]);
    }
  });

  it('returns the exact previous RoomDocument reference on metadata-only snapshots and avoids store notifications', async () => {
    const initialDoc = makeRoomDoc('ROOM-META1', 'player-1', 'Ash');
    initialDoc.mapState = createDefaultRoomMapState(1000);

    firestoreMocks.runTransaction.mockImplementation(async (_db, cb) => {
      const tx = {
        get: vi.fn(async () => ({
          exists: () => true,
          data: () => structuredClone(initialDoc),
        })),
        set: vi.fn(),
        update: vi.fn(),
      };
      return cb(tx);
    });

    const joined = await useRoomStore.getState().joinRoom('ROOM-META1', 'Ash');
    expect(joined).toBe(true);
    expect(snapshotHandlers.length).toBeGreaterThan(0);

    const roomSnapHandler = snapshotHandlers[0];

    // 1. Initial live snapshot from Firestore
    roomSnapHandler.onNext({
      exists: () => true,
      data: () => structuredClone(initialDoc),
      metadata: { fromCache: false, hasPendingWrites: false },
    });

    const docAfterFirst = useRoomStore.getState().roomDoc;
    expect(docAfterFirst).not.toBeNull();

    // Subscribe to store changes to verify zero notifications on metadata-only snapshot
    const storeListener = vi.fn();
    const unsub = useRoomStore.subscribe(storeListener);

    // 2. Metadata-only Firestore snapshot (identical values, fresh object graph)
    roomSnapHandler.onNext({
      exists: () => true,
      data: () => structuredClone(initialDoc),
      metadata: { fromCache: false, hasPendingWrites: false },
    });

    expect(useRoomStore.getState().roomDoc).toBe(docAfterFirst);
    expect(storeListener).not.toHaveBeenCalled();

    // 3. Snapshot updating only arena preserves all other slice references
    const updatedArenaDoc = structuredClone(initialDoc);
    updatedArenaDoc.updatedAt = 5000;
    updatedArenaDoc.arena.round = 4;

    roomSnapHandler.onNext({
      exists: () => true,
      data: () => updatedArenaDoc,
      metadata: { fromCache: false, hasPendingWrites: false },
    });

    const docAfterArena = useRoomStore.getState().roomDoc!;
    expect(docAfterArena).not.toBe(docAfterFirst);
    expect(docAfterArena.arena.round).toBe(4);
    expect(docAfterArena.defenseMode).toBe(docAfterFirst!.defenseMode);
    expect(docAfterArena.weather).toBe(docAfterFirst!.weather);
    expect(docAfterArena.sceneClock).toBe(docAfterFirst!.sceneClock);
    expect(docAfterArena.liveBattle).toBe(docAfterFirst!.liveBattle);
    expect(docAfterArena.campaignJournal).toBe(docAfterFirst!.campaignJournal);
    expect(docAfterArena.mapState).toBe(docAfterFirst!.mapState);
    expect(docAfterArena.players).toBe(docAfterFirst!.players);
    expect(storeListener).toHaveBeenCalledTimes(1);

    unsub();
  });

  describe('atomic arena modifier batch and slot switch actions', () => {
    it('setRoomModifiersBatch replaces active modifiers and channels atomically with clamping and channel derivation', async () => {
      const doc = makeRoomDoc('ROOM-MODBATCH', 'player-1', 'Ash');
      doc.arena.attackerModifiers = { dexterity: 2 };
      doc.arena.attackerModifierChannels = { dexterity: { buff: 2, debuff: 0 } };

      const txUpdates: Array<Record<string, unknown>> = [];
      firestoreMocks.runTransaction.mockImplementation(async (_db, cb) => {
        const tx = {
          get: vi.fn(async () => ({
            exists: () => true,
            data: () => structuredClone(doc),
          })),
          set: vi.fn(),
          update: vi.fn((_ref: unknown, data: Record<string, unknown>) => {
            txUpdates.push(data);
          }),
        };
        return cb(tx);
      });

      useRoomStore.setState({
        roomCode: 'ROOM-MODBATCH',
        role: 'master',
        playerId: 'host-1',
        status: 'connected',
        roomDoc: doc,
        errorMessage: null,
      });

      await useRoomStore.getState().setRoomModifiersBatch('attacker', {
        strength: 5,
        defense: -4,
        special: 1,
      });

      expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(1);
      expect(txUpdates).toHaveLength(1);
      expect(txUpdates[0]['arena.attackerModifiers']).toEqual({
        strength: 3,
        defense: -3,
        special: 1,
      });
      expect(txUpdates[0]['arena.attackerModifierChannels']).toEqual({
        strength: { buff: 3, debuff: 0 },
        defense: { buff: 0, debuff: 3 },
        special: { buff: 1, debuff: 0 },
      });

      // Empty batch replaces with {} so outgoing modifiers never leak
      await useRoomStore.getState().setRoomModifiersBatch('defender', {});
      expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(2);
      expect(txUpdates[1]['arena.defenderModifiers']).toEqual({});
      expect(txUpdates[1]['arena.defenderModifierChannels']).toEqual({});
    });

    it('setRoomModifiersBatch preserves explicit channels and enforces master role', async () => {
      const doc = makeRoomDoc('ROOM-MODROLE', 'player-1', 'Ash');

      const txUpdates: Array<Record<string, unknown>> = [];
      firestoreMocks.runTransaction.mockImplementation(async (_db, cb) => {
        const tx = {
          get: vi.fn(async () => ({
            exists: () => true,
            data: () => structuredClone(doc),
          })),
          set: vi.fn(),
          update: vi.fn((_ref: unknown, data: Record<string, unknown>) => {
            txUpdates.push(data);
          }),
        };
        return cb(tx);
      });

      // Non-master is rejected without touching Firestore
      useRoomStore.setState({
        roomCode: 'ROOM-MODROLE',
        role: 'player',
        playerId: 'player-1',
        status: 'connected',
        roomDoc: doc,
        errorMessage: null,
      });

      await useRoomStore.getState().setRoomModifiersBatch('attacker', {
        strength: 2,
      });
      expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();
      expect(useRoomStore.getState().errorMessage).toBeTruthy();

      // Master preserves explicit mixed buff/debuff channel
      useRoomStore.setState({
        role: 'master',
        playerId: 'host-1',
        errorMessage: null,
      });
      await useRoomStore
        .getState()
        .setRoomModifiersBatch(
          'attacker',
          { strength: 0 },
          { strength: { buff: 2, debuff: 2 } },
        );
      expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(1);
      expect(txUpdates[0]['arena.attackerModifiers']).toEqual({ strength: 0 });
      expect(txUpdates[0]['arena.attackerModifierChannels']).toEqual({
        strength: { buff: 2, debuff: 2 },
      });
    });

    it('switchRoomArenaSlots atomically persists slot IDs, modifiersByRefId, modifierChannelsByRefId, turnTracker, and liveBattle resets', async () => {
      const doc = makeRoomDoc('ROOM-SWITCH1', 'player-1', 'Ash');
      doc.arena.battleStatus = 'active';
      doc.arena.attackerId = 'player:player-1:pk-1';
      doc.arena.defenderId = 'wild:w-1';
      doc.arena.attackerModifiers = { strength: 2 };
      doc.arena.attackerModifierChannels = { strength: { buff: 2, debuff: 0 } };

      const txUpdates: Array<Record<string, unknown>> = [];
      firestoreMocks.runTransaction.mockImplementation(async (_db, cb) => {
        const tx = {
          get: vi.fn(async () => ({
            exists: () => true,
            data: () => structuredClone(doc),
          })),
          set: vi.fn(),
          update: vi.fn((_ref: unknown, data: Record<string, unknown>) => {
            txUpdates.push(data);
          }),
        };
        return cb(tx);
      });

      useRoomStore.setState({
        roomCode: 'ROOM-SWITCH1',
        role: 'master',
        playerId: 'host-1',
        status: 'connected',
        roomDoc: doc,
        errorMessage: null,
      });

      const tracker = {
        active: true,
        freeplayPaused: false,
        round: 2,
        activeTurnRefId: 'player-1:pk-2',
        entries: [
          {
            refId: 'player-1:pk-2',
            displayName: 'Pikachu',
            side: 'players' as const,
            baseInitiative: 4,
            initiativeDie: 3,
            initiativeTotal: 7,
            actionsUsed: 0,
            turnCompleted: false,
          },
        ],
      };

      // Incoming attacker has empty modifiers while turnTracker is active -> must write {} so outgoing modifiers never leak
      const ok = await useRoomStore.getState().switchRoomArenaSlots({
        attackerId: 'player:player-1:pk-2',
        defenderId: 'wild:w-2',
        attackerModifiers: {},
        attackerModifierChannels: {},
        defenderModifiers: { defense: -2 },
        defenderModifierChannels: { defense: { buff: 0, debuff: 2 } },
        modifiersByRefId: {
          'player:player-1:pk-1': { strength: 2 },
          'player:player-1:pk-2': {},
          'wild:w-1': {},
          'wild:w-2': { defense: -2 },
        },
        modifierChannelsByRefId: {
          'player:player-1:pk-1': { strength: { buff: 2, debuff: 0 } },
          'player:player-1:pk-2': {},
          'wild:w-1': {},
          'wild:w-2': { defense: { buff: 0, debuff: 2 } },
        },
        turnTracker: tracker,
      });

      expect(ok).toBe(true);
      expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(1);
      expect(txUpdates).toHaveLength(1);
      const patch = txUpdates[0];
      expect(patch['arena.battleStatus']).toBe('active');
      expect(patch['arena.attackerId']).toBe('player:player-1:pk-2');
      expect(patch['arena.attackerModifiers']).toEqual({});
      expect(patch['arena.attackerModifierChannels']).toEqual({});
      expect(patch['arena.defenderId']).toBe('wild:w-2');
      expect(patch['arena.defenderModifiers']).toEqual({ defense: -2 });
      expect(patch['arena.defenderModifierChannels']).toEqual({
        defense: { buff: 0, debuff: 2 },
      });
      expect(patch['arena.modifiersByRefId']).toEqual({
        'player:player-1:pk-1': { strength: 2 },
        'player:player-1:pk-2': {},
        'wild:w-1': {},
        'wild:w-2': { defense: -2 },
      });
      expect(patch['arena.modifierChannelsByRefId']).toEqual({
        'player:player-1:pk-1': { strength: { buff: 2, debuff: 0 } },
        'player:player-1:pk-2': {},
        'wild:w-1': {},
        'wild:w-2': { defense: { buff: 0, debuff: 2 } },
      });
      expect(patch['arena.turnTracker']).toEqual(tracker);
      expect(patch['liveBattle.selectedMoveId']).toBe('');
      expect(patch['liveBattle.hitResolved']).toBe(false);
      expect(patch['liveBattle.captureResult']).toBeNull();
    });

    it('switchRoomArenaSlots sanitizes modifierChannelsByRefId even when modifiersByRefId is undefined', async () => {
      const doc = makeRoomDoc('ROOM-CH-ONLY', 'master-1', 'Master');
      doc.arena.battleStatus = 'active';
      doc.arena.attackerId = 'player:player-1:pk-1';
      doc.arena.defenderId = 'wild:w-1';

      const txUpdates: Array<Record<string, unknown>> = [];
      firestoreMocks.runTransaction.mockImplementationOnce(
        async (
          _db: unknown,
          cb: (tx: {
            get: () => Promise<{ exists: () => boolean; data: () => typeof doc }>;
            update: (_ref: unknown, data: Record<string, unknown>) => void;
          }) => Promise<unknown>,
        ) =>
          cb({
            get: async () => ({
              exists: () => true,
              data: () => structuredClone(doc),
            }),
            update: (_ref, data) => {
              txUpdates.push(data);
            },
          }),
      );

      useRoomStore.setState({
        status: 'connected',
        roomCode: 'ROOM-CH-ONLY',
        role: 'master',
        playerId: 'master-1',
        roomDoc: doc,
      });

      const rawChannels = JSON.parse(
        '{"__proto__":{"strength":{"buff":3,"debuff":0}},"player:player-1:pk-2":{"strength":{"buff":9,"debuff":-2},"bogus":{"buff":2,"debuff":0}}}',
      ) as Record<string, Record<string, { buff: number; debuff: number }>>;

      const ok = await useRoomStore.getState().switchRoomArenaSlots({
        attackerId: 'player:player-1:pk-2',
        attackerModifiers: {},
        attackerModifierChannels: {},
        modifierChannelsByRefId: rawChannels,
      });

      expect(ok).toBe(true);
      expect(txUpdates).toHaveLength(1);
      const channels = txUpdates[0]['arena.modifierChannelsByRefId'] as Record<
        string,
        unknown
      >;
      expect(channels).toEqual({
        'player:player-1:pk-2': { strength: { buff: 3, debuff: 0 } },
      });
      expect(Object.prototype.hasOwnProperty.call(channels, '__proto__')).toBe(false);
    });

    it('switchRoomArenaSlots enforces active-battle and ownership guards for non-master players', async () => {
      const doc = makeRoomDoc('ROOM-SWITCHROLE', 'player-1', 'Ash');
      doc.players['player-1'].team = [
        {
          ...doc.players['player-1'].team[0],
          instanceId: 'pk-1',
          nickname: 'Pikachu',
        },
      ];
      doc.arena.battleStatus = 'idle';
      doc.arena.defenderId = 'wild:w-1';

      const intentWrites: Array<Record<string, unknown>> = [];
      firestoreMocks.setDoc.mockImplementation(
        async (_ref: unknown, data: unknown) => {
          intentWrites.push(data as Record<string, unknown>);
        },
      );
      firestoreMocks.runTransaction.mockImplementation(async (_db, cb) => {
        const tx = {
          get: vi.fn(async () => ({
            exists: () => true,
            data: () => structuredClone(doc),
          })),
          set: vi.fn((_ref: unknown, data: Record<string, unknown>) => {
            intentWrites.push(data);
          }),
          update: vi.fn(),
        };
        return cb(tx);
      });

      useRoomStore.setState({
        roomCode: 'ROOM-SWITCHROLE',
        role: 'player',
        playerId: 'player-1',
        status: 'connected',
        roomDoc: doc,
        errorMessage: null,
      });

      // Idle battle -> rejected
      const idleOk = await useRoomStore.getState().switchRoomArenaSlots({
        attackerId: 'player-1:pk-1',
      });
      expect(idleOk).toBe(false);
      expect(useRoomStore.getState().errorMessage).toBeTruthy();
      expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();

      // Active battle, unowned attacker -> rejected
      doc.arena.battleStatus = 'active';
      useRoomStore.setState({ roomDoc: structuredClone(doc), errorMessage: null });
      const unownedAtkOk = await useRoomStore.getState().switchRoomArenaSlots({
        attackerId: 'other-player:pk-9',
      });
      expect(unownedAtkOk).toBe(false);
      expect(useRoomStore.getState().errorMessage).toBeTruthy();
      expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();

      // Active battle, owned attacker but unowned changed defender -> rejected
      useRoomStore.setState({ errorMessage: null });
      const unownedDefOk = await useRoomStore.getState().switchRoomArenaSlots({
        attackerId: 'player-1:pk-1',
        defenderId: 'wild:w-2',
      });
      expect(unownedDefOk).toBe(false);
      expect(useRoomStore.getState().errorMessage).toBeTruthy();
      expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();

      // Active battle, owned attacker with unchanged defender -> submits intent
      useRoomStore.setState({ errorMessage: null });
      const ownedOk = await useRoomStore.getState().switchRoomArenaSlots({
        attackerId: 'player-1:pk-1',
      });
      expect(ownedOk).toBe(true);
      expect(intentWrites).toHaveLength(1);
      expect(intentWrites[0].kind).toBe('arena_set_attacker');
      expect(intentWrites[0].payload).toEqual({ refId: 'player-1:pk-1' });
    });

    it('commitRoomCombatantSwitch executes 1 transaction as Master and 1 submitRoomIntent as player with active-battle/ownership guards', async () => {
      const doc = makeRoomDoc('ROOM-SW-ATOMIC', 'player-1', 'Ash');
      const p1 = {
        ...doc.players['player-1'].team[0],
        instanceId: 'pk-1',
        nickname: 'Pikachu',
        flinched: true,
      };
      const p2 = {
        ...doc.players['player-1'].team[0],
        instanceId: 'pk-2',
        nickname: 'Charmander',
        currentHp: 8,
      };
      doc.players['player-1'].team = [p1, p2];
      doc.arena.battleStatus = 'active';
      doc.arena.attackerId = 'player-1:pk-1';
      doc.arena.defenderId = 'wild:w-1';

      // Master mode -> 1 runTransaction
      const txUpdates: Array<Record<string, unknown>> = [];
      firestoreMocks.runTransaction.mockImplementation(async (_db, cb) => {
        const tx = {
          get: vi.fn(async () => ({
            exists: () => true,
            data: () => structuredClone(doc),
          })),
          set: vi.fn(),
          update: vi.fn((_ref: unknown, data: Record<string, unknown>) => {
            txUpdates.push(data);
          }),
        };
        return cb(tx);
      });

      useRoomStore.setState({
        roomCode: 'ROOM-SW-ATOMIC',
        role: 'master',
        playerId: 'master-1',
        status: 'connected',
        roomDoc: doc,
        errorMessage: null,
      });

      const masterRes = await useRoomStore.getState().commitRoomCombatantSwitch({
        side: 'attacker',
        nextRefId: 'player-1:pk-2',
        outgoingRefId: 'player-1:pk-1',
        isPivot: true,
        passesStatBoosts: true,
        savedActionNumber: 2,
        savedModifiers: { strength: 2, special: 1, dexterity: 1 },
        incomingDexModifierDelta: -1,
      });

      expect(masterRes).not.toBeNull();
      expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(1);
      expect(txUpdates).toHaveLength(1);
      expect(masterRes?.nextArena.attackerId).toBe('player-1:pk-2');
      expect(masterRes?.nextArena.attackerActionNumber).toBe(2);
      expect(masterRes?.nextArena.attackerModifiers).toEqual({
        strength: 2,
        special: 1,
        dexterity: 0,
      });

      // Player mode -> guards + 1 submitRoomIntent
      firestoreMocks.runTransaction.mockClear();
      firestoreMocks.setDoc.mockClear();
      const intentWrites: Array<Record<string, unknown>> = [];
      firestoreMocks.setDoc.mockImplementation(
        async (_ref: unknown, data: unknown) => {
          if (data && typeof data === 'object') {
            intentWrites.push(data as Record<string, unknown>);
          }
          return undefined;
        },
      );
      firestoreMocks.runTransaction.mockImplementation(async (_db, cb) => {
        const tx = {
          get: vi.fn(async () => ({
            exists: () => true,
            data: () => structuredClone(doc),
          })),
          set: vi.fn((_ref: unknown, data: Record<string, unknown>) => {
            intentWrites.push(data);
          }),
          update: vi.fn(),
        };
        return cb(tx);
      });

      doc.arena.battleStatus = 'idle';
      useRoomStore.setState({
        roomCode: 'ROOM-SW-ATOMIC',
        role: 'player',
        playerId: 'player-1',
        status: 'connected',
        roomDoc: structuredClone(doc),
        errorMessage: null,
      });

      const idleRes = await useRoomStore.getState().commitRoomCombatantSwitch({
        side: 'attacker',
        nextRefId: 'player-1:pk-2',
      });
      expect(idleRes).toBeNull();
      expect(intentWrites).toHaveLength(0);

      doc.arena.battleStatus = 'active';
      useRoomStore.setState({
        roomDoc: structuredClone(doc),
        errorMessage: null,
      });

      const unownedRes = await useRoomStore.getState().commitRoomCombatantSwitch({
        side: 'attacker',
        nextRefId: 'wild:w-1',
      });
      expect(unownedRes).toBeNull();
      expect(intentWrites).toHaveLength(0);

      const playerRes = await useRoomStore.getState().commitRoomCombatantSwitch({
        side: 'attacker',
        nextRefId: 'player-1:pk-2',
        outgoingRefId: 'player-1:pk-1',
        isPivot: true,
        passesStatBoosts: true,
        savedModifiers: { strength: 2 },
      });
      expect(playerRes).not.toBeNull();
      expect(intentWrites).toHaveLength(1);
      expect(intentWrites[0].kind).toBe('arena_switch_combatant');
    });

    it('useGameStore switchArenaActiveSlots persists modifiersByRefId and restores channels offline', () => {
      useGameStore.getState().resetLocalSession();
      setArenaAttacker('pk-1');
      useGameStore.getState().setArenaModifier('attacker', 'strength', 2);

      useGameStore.getState().switchArenaActiveSlots({
        attackerId: 'pk-2',
        defenderId: 'foe-2',
        attackerModifiers: { dexterity: 1 },
        attackerModifierChannels: { dexterity: { buff: 2, debuff: 1 } },
        defenderModifiers: {},
        defenderModifierChannels: {},
        modifiersByRefId: {
          'pk-1': { strength: 2 },
          'pk-2': { dexterity: 1 },
          'foe-2': {},
        },
        modifierChannelsByRefId: {
          'pk-1': { strength: { buff: 2, debuff: 0 } },
          'pk-2': { dexterity: { buff: 2, debuff: 1 } },
          'foe-2': {},
        },
      });

      const arena = useGameStore.getState().arena;
      expect(arena.attackerId).toBe('pk-2');
      expect(arena.defenderId).toBe('foe-2');
      expect(arena.attackerModifiers).toEqual({ dexterity: 1 });
      expect(arena.attackerModifierChannels).toEqual({
        dexterity: { buff: 2, debuff: 1 },
      });
      expect(arena.defenderModifiers).toEqual({});
      expect(arena.defenderModifierChannels).toEqual({});
      expect(arena.modifiersByRefId).toEqual({
        'pk-1': { strength: 2 },
        'pk-2': { dexterity: 1 },
        'foe-2': {},
      });
      expect(arena.modifierChannelsByRefId).toEqual({
        'pk-1': { strength: { buff: 2, debuff: 0 } },
        'pk-2': { dexterity: { buff: 2, debuff: 1 } },
        'foe-2': {},
      });
    });

    it('commitRoomEndRound flushes pending local sync, fills lastActorName, and executes one runTransaction with zero updateDoc calls', async () => {
      const roomDoc = makeRoomDoc('EOR123', 'player-1', 'Ash');
      const p1: PokemonInstance = {
        instanceId: 'pk-host-1',
        speciesId: 'pikachu',
        nickname: 'Pikachu',
        rank: 'starter',
        nature: 'hardy',
        abilityId: 'static',
        attributes: { strength: 2, dexterity: 3, vitality: 2, special: 2, insight: 2 },
        socialAttributes: { tough: 1, cool: 1, beauty: 1, cute: 1, clever: 1 },
        trainingPoints: 0,
        skills: {},
        currentHp: 6,
        currentWill: 3,
        statuses: [],
        knownMoveIds: ['tackle'],
        happiness: 2,
        loyalty: 2,
        notes: '',
      };
      const w1: PokemonInstance = {
        ...p1,
        instanceId: 'wild-1',
        nickname: 'Rattata',
        currentHp: 5,
      };
      roomDoc.players['host-1'].team = [p1];
      roomDoc.wildRoster = [w1];
      roomDoc.weather = 'sunny';

      useGameStore.setState({
        trainer: { ...useGameStore.getState().trainer, name: '  Master Oak  ' },
      });
      useRoomStore.setState({
        roomCode: 'EOR123',
        role: 'master',
        playerId: 'host-1',
        status: 'connected',
        roomDoc,
        errorMessage: 'stale error',
      });

      const txUpdate = vi.fn();
      firestoreMocks.runTransaction.mockReset();
      firestoreMocks.updateDoc.mockReset();
      firestoreMocks.runTransaction.mockImplementation(
        async (_db: unknown, callback: (tx: unknown) => Promise<unknown>) =>
          callback({
            get: async () => ({
              exists: () => true,
              data: () => structuredClone(roomDoc),
            }),
            update: txUpdate,
          }),
      );

      const res = await useRoomStore.getState().commitRoomEndRound({
        updatedPokemons: [
          { ...p1, currentHp: 5 },
          { ...w1, currentHp: 4 },
        ],
        attackerDexterityDelta: 1,
        weather: 'none',
        battlefieldPatch: { terrain: 'none' },
        liveBattlePatch: {
          accuracyResult: null,
          reactionResult: null,
          damageResult: null,
          damageApplied: false,
          effectsApplied: false,
          hitResolved: false,
        },
        nextRound: 2,
        clearPendingReaction: true,
        logEntry: { kind: 'round', text: 'Fine Round 1 → Inizia Round 2.' },
      });

      expect(res).not.toBeNull();
      expect(res?.nextArena.round).toBe(2);
      expect(res?.nextWeather).toBe('none');
      expect(useRoomStore.getState().errorMessage).toBeNull();
      expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(1);
      expect(firestoreMocks.updateDoc).not.toHaveBeenCalled();
      expect(txUpdate).toHaveBeenCalledTimes(1);
      const written = txUpdate.mock.calls[0][1] as Record<string, unknown>;
      expect(written['liveBattle.lastActorName']).toBe('Master Oak');
      expect(written['liveBattle.hitResolved']).toBe(false);
      expect(typeof written['liveBattle.updatedAt']).toBe('number');
      expect(written.weather).toBe('none');

      // Non-master role is rejected without invoking Firestore
      firestoreMocks.runTransaction.mockClear();
      useRoomStore.setState({ role: 'player', playerId: 'player-1', errorMessage: null });
      const rejected = await useRoomStore.getState().commitRoomEndRound({
        nextRound: 3,
      });
      expect(rejected).toBeNull();
      expect(useRoomStore.getState().errorMessage).toBeTruthy();
      expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();
    });

    it('useGameStore commitLocalEndRound applies all end-of-round mutations in one Zustand set call', () => {
      useGameStore.getState().resetLocalSession();
      const monTeam: PokemonInstance = {
        instanceId: 'loc-team-1',
        speciesId: 'pikachu',
        nickname: 'Pikachu',
        rank: 'starter',
        nature: 'hardy',
        abilityId: 'static',
        attributes: { strength: 2, dexterity: 3, vitality: 2, special: 2, insight: 2 },
        socialAttributes: { tough: 1, cool: 1, beauty: 1, cute: 1, clever: 1 },
        trainingPoints: 0,
        skills: {},
        currentHp: 6,
        currentWill: 3,
        statuses: [],
        knownMoveIds: ['tackle'],
        happiness: 2,
        loyalty: 2,
        notes: '',
      };
      const monWild: PokemonInstance = {
        ...monTeam,
        instanceId: 'loc-wild-1',
        nickname: 'Rattata',
        currentHp: 5,
      };
      const monNpc: PokemonInstance = {
        ...monTeam,
        instanceId: 'loc-npc-1',
        nickname: 'Zubat',
        currentHp: 4,
      };
      useGameStore.setState({
        team: [monTeam],
        wildRoster: [monWild],
        npcRoster: [{ id: 'npc-1', name: 'Recluta', title: 'Team Rocket', rank: 'starter', team: [monNpc] }],
        weather: 'rain',
      });

      let notifications = 0;
      const unsub = useGameStore.subscribe(() => {
        notifications += 1;
      });
      try {
        const res = commitLocalEndRound({
          updatedPokemons: [
            { ...monTeam, currentHp: 5 },
            { ...monWild, currentHp: 4 },
            { ...monNpc, currentHp: 3 },
          ],
          attackerDexterityDelta: 1,
          defenderDexterityDelta: -1,
          battlefieldPatch: { terrain: 'none', attackerTailwindRounds: 0 },
          weather: 'none',
          nextRound: 2,
          clearPendingReaction: true,
          logEntry: { kind: 'round', text: 'Fine Round 1 → Inizia Round 2.' },
        });

        expect(notifications).toBe(1);
        expect(res.nextArena.round).toBe(2);
        expect(res.nextWeather).toBe('none');
        const st = useGameStore.getState();
        expect(st.weather).toBe('none');
        expect(st.team[0].currentHp).toBe(5);
        expect(st.wildRoster[0].currentHp).toBe(4);
        expect(st.npcRoster[0].team[0].currentHp).toBe(3);
        expect(st.arena.round).toBe(2);
        expect(st.arena.attackerModifiers.dexterity).toBe(1);
        expect(st.arena.defenderModifiers.dexterity).toBe(-1);
        expect(st.arena.combatLog[0].text).toBe('Fine Round 1 → Inizia Round 2.');
      } finally {
        unsub();
      }
    });
  });

  describe('non-retryable room document/image limit errors in flushPendingLocalSync', () => {
    it('keeps status connected, clears pending sync, prevents snapshot retry loops, and allows subsequent Arena/PC transactions on RoomDocumentSizeLimitError', async () => {
      const roomCode = 'LIMT-1001';
      const playerId = 'player-1';
      const baseRoom = makeRoomDoc(roomCode, playerId, 'Ash');
      baseRoom.players[playerId].team = [
        {
          instanceId: 'mon-pc-1',
          speciesId: 'pikachu',
          nickname: 'Pikachu',
          rank: 'starter',
          abilityId: 'static',
          nature: 'Audace',
          attributes: { strength: 2, dexterity: 3, vitality: 2, special: 2, insight: 2 },
          socialAttributes: { tough: 1, cool: 2, beauty: 1, cute: 2, clever: 1 },
          trainingPoints: 0,
          skills: {},
          currentHp: 6,
          currentWill: 3,
          statuses: [],
          knownMoveIds: ['tackle'],
          happiness: 2,
          loyalty: 2,
          notes: '',
        },
        {
          instanceId: 'mon-pc-2',
          speciesId: 'eevee',
          nickname: 'Eevee',
          rank: 'starter',
          abilityId: 'run-away',
          nature: 'Audace',
          attributes: { strength: 2, dexterity: 2, vitality: 2, special: 2, insight: 2 },
          socialAttributes: { tough: 1, cool: 2, beauty: 1, cute: 2, clever: 1 },
          trainingPoints: 0,
          skills: {},
          currentHp: 6,
          currentWill: 3,
          statuses: [],
          knownMoveIds: ['tackle'],
          happiness: 2,
          loyalty: 2,
          notes: '',
        },
      ];
      // Room near 950 KB with non-image journal data so adding a 15 KB avatar triggers RoomDocumentSizeLimitError
      baseRoom.campaignJournal = {
        pinnedSummary: 'x'.repeat(940_000),
        objectives: [],
        entries: [],
        updatedAt: 1000,
      };

      firestoreMocks.runTransaction.mockImplementationOnce(
        async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
          cb({
            get: async () => ({
              exists: () => true,
              data: () => structuredClone(baseRoom),
            }),
            set: vi.fn(),
            update: vi.fn(),
          }),
      );

      useRoomStore.setState({ playerId });
      await useRoomStore.getState().joinRoom(roomCode);
      expect(snapshotHandlers.length).toBeGreaterThan(0);

      // Deliver initial non-cache snapshot to hydrate remote self
      snapshotHandlers[0].onNext({
        exists: () => true,
        metadata: { fromCache: false, hasPendingWrites: false },
        data: () => structuredClone(baseRoom),
      });
      await Promise.resolve();
      expect(useRoomStore.getState().status).toBe('connected');
      expect(useRoomStore.getState().hasHydratedRemoteSelf).toBe(true);

      firestoreMocks.updateDoc.mockClear();

      // Mutate local trainer ribbons so isolated player subcollection doc exceeds MAX_ROOM_DOCUMENT_BYTES
      useGameStore.getState().updateTrainer({
        ribbons: ['R'.repeat(960_000)],
      });

      // Advance debounce timer to trigger flushPendingLocalSync -> syncPlayerEntry throws RoomDocumentSizeLimitError
      await vi.advanceTimersByTimeAsync(1500);

      const afterFlush = useRoomStore.getState();
      expect(afterFlush.status).toBe('connected');
      expect(afterFlush.errorMessage).toContain('Limite spazio della Stanza Live');
      expect(firestoreMocks.updateDoc).not.toHaveBeenCalled();

      // Subsequent non-cache remote snapshot must NOT re-trigger a retry loop
      const updatedRemote = structuredClone(baseRoom);
      updatedRemote.updatedAt = 2000;
      snapshotHandlers[0].onNext({
        exists: () => true,
        metadata: { fromCache: false, hasPendingWrites: false },
        data: () => structuredClone(updatedRemote),
      });
      await Promise.resolve();
      expect(useRoomStore.getState().status).toBe('connected');
      expect(firestoreMocks.updateDoc).not.toHaveBeenCalled();

      // Subsequent PC transaction (depositRoomPokemonToPcBox) must NOT abort on pending local sync
      const txUpdate = vi.fn();
      firestoreMocks.runTransaction.mockImplementationOnce(
        async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
          cb({
            get: async (ref: { path?: string }) => {
              if (ref?.path?.includes('/players/')) {
                return {
                  exists: () => true,
                  data: () => structuredClone(updatedRemote.players[playerId]),
                };
              }
              return {
                exists: () => true,
                data: () => structuredClone(updatedRemote),
              };
            },
            update: txUpdate,
          }),
      );
      const pcRes = await useRoomStore
        .getState()
        .depositRoomPokemonToPcBox('mon-pc-1');
      expect(pcRes.ok).toBe(true);
      expect(txUpdate).toHaveBeenCalledTimes(1);
    });

    it('keeps status connected and stops retry loops on RoomImageBudgetLimitError', async () => {
      const roomCode = 'LIMT-1002';
      const playerId = 'player-1';
      const baseRoom = makeRoomDoc(roomCode, playerId, 'Ash');
      baseRoom.mapState = {
        activeMapId: 'm1',
        round: 1,
        updatedAt: 1000,
        maps: [
          {
            id: 'm1',
            name: 'Map 1',
            mode: 'exploration',
            backgroundKind: 'image',
            imageUrl: `data:image/webp;base64,${'B'.repeat(545_000)}`,
            aspectRatio: 1.5,
            showGrid: false,
            snapToGrid: false,
            gridCols: 12,
            gridRows: 8,
            metersPerCell: 1.5,
            terrain: {},
            fogEnabled: false,
            fogCells: [],
            tokens: [],
            hotspots: [],
            updatedAt: 1000,
          },
        ],
      };

      firestoreMocks.runTransaction.mockImplementationOnce(
        async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
          cb({
            get: async () => ({
              exists: () => true,
              data: () => structuredClone(baseRoom),
            }),
            set: vi.fn(),
            update: vi.fn(),
          }),
      );

      useRoomStore.setState({ playerId });
      await useRoomStore.getState().joinRoom(roomCode);

      snapshotHandlers[0].onNext({
        exists: () => true,
        metadata: { fromCache: false, hasPendingWrites: false },
        data: () => structuredClone(baseRoom),
      });
      await Promise.resolve();
      expect(useRoomStore.getState().status).toBe('connected');

      firestoreMocks.updateDoc.mockClear();

      useGameStore.setState((s) => ({
        trainer: {
          ...s.trainer,
          avatarUrl: `data:image/webp;base64,${'C'.repeat(560_000)}`,
        },
      }));

      await vi.advanceTimersByTimeAsync(1500);

      const afterFlush = useRoomStore.getState();
      expect(afterFlush.status).toBe('connected');
      expect(afterFlush.errorMessage).toContain('Spazio immagini stanza insufficiente');
      expect(firestoreMocks.updateDoc).not.toHaveBeenCalled();

      // Subsequent remote snapshot does not re-trigger sync
      const updatedRemote = structuredClone(baseRoom);
      updatedRemote.updatedAt = 3000;
      snapshotHandlers[0].onNext({
        exists: () => true,
        metadata: { fromCache: false, hasPendingWrites: false },
        data: () => structuredClone(updatedRemote),
      });
      await Promise.resolve();
      expect(useRoomStore.getState().status).toBe('connected');
      expect(firestoreMocks.updateDoc).not.toHaveBeenCalled();
    });

    async function joinFlushTestRoom(roomCode: string, playerId = 'player-1') {
      const doc = makeRoomDoc(roomCode, playerId, 'Ash');
      firestoreMocks.runTransaction.mockImplementationOnce(
        async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
          cb({
            get: async () => ({
              exists: () => true,
              data: () => structuredClone(doc),
            }),
            update: vi.fn(),
            set: vi.fn(),
          }),
      );
      useRoomStore.setState({ playerId, isOnline: true });
      const ok = await useRoomStore.getState().joinRoom(roomCode, 'Ash');
      expect(ok).toBe(true);
      return doc;
    }

    it.each([
      'permission-denied',
      'not-found',
      'invalid-argument',
      'failed-precondition',
      'unauthenticated',
    ] as const)(
      'stops retry loops and allows joinRoom/createRoom on permanent %s sync error',
      async (code) => {
        const roomCode = 'PERM-1001';
        const playerId = 'player-1';
        const baseRoom = await joinFlushTestRoom(roomCode, playerId);

        snapshotHandlers[0].onNext({
          exists: () => true,
          metadata: { fromCache: false, hasPendingWrites: false },
          data: () => structuredClone(baseRoom),
        });
        await Promise.resolve();
        expect(useRoomStore.getState().status).toBe('connected');

        firestoreMocks.updateDoc.mockReset();
        firestoreMocks.updateDoc.mockRejectedValue(
          Object.assign(new Error(`Permanent ${code}`), { code }),
        );
        firestoreMocks.setDoc.mockReset();
        firestoreMocks.setDoc.mockResolvedValue(undefined);

        useGameStore.getState().updateTrainer({ name: `Ash ${code}` });
        await vi.advanceTimersByTimeAsync(1500);

        const afterFlush = useRoomStore.getState();
        expect(afterFlush.status).toBe('connected');
        expect(afterFlush.errorMessage).toBeTruthy();
        expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(1);
        expect(firestoreMocks.setDoc).not.toHaveBeenCalled();

        // Subsequent non-cache snapshot must NOT re-trigger a retry loop
        const updatedRemote = structuredClone(baseRoom);
        updatedRemote.updatedAt = 2500;
        snapshotHandlers[0].onNext({
          exists: () => true,
          metadata: { fromCache: false, hasPendingWrites: false },
          data: () => structuredClone(updatedRemote),
        });
        await Promise.resolve();
        expect(useRoomStore.getState().status).toBe('connected');
        expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(1);

        // Switching rooms via joinRoom succeeds cleanly without being trapped
        const nextRoomCode = 'NEXT-2001';
        const nextRoomDoc = makeRoomDoc(nextRoomCode, playerId, 'Ash');
        firestoreMocks.runTransaction.mockImplementationOnce(
          async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
            cb({
              get: async () => ({
                exists: () => true,
                data: () => structuredClone(nextRoomDoc),
              }),
              update: vi.fn(),
              set: vi.fn(),
            }),
        );
        const joinedNext = await useRoomStore
          .getState()
          .joinRoom(nextRoomCode, 'Ash');
        expect(joinedNext).toBe(true);
        expect(useRoomStore.getState().roomCode).toBe(nextRoomCode);

        // Hydrate new room, hit the same permanent error again, then createRoom succeeds
        snapshotHandlers[snapshotHandlers.length - 1].onNext({
          exists: () => true,
          metadata: { fromCache: false, hasPendingWrites: false },
          data: () => structuredClone(nextRoomDoc),
        });
        await Promise.resolve();

        useGameStore.getState().updateTrainer({ name: `Ash Create ${code}` });
        await vi.advanceTimersByTimeAsync(1500);
        expect(useRoomStore.getState().status).toBe('connected');
        expect(useRoomStore.getState().errorMessage).toBeTruthy();

        firestoreMocks.runTransaction.mockImplementationOnce(
          async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
            cb({
              get: async () => ({ exists: () => false }),
              update: vi.fn(),
              set: vi.fn(),
            }),
        );
        const created = await useRoomStore.getState().createRoom('Master Ash');
        expect(created).toBe(true);
        expect(useRoomStore.getState().role).toBe('master');
      },
    );

    it('clears dirty fields on pre-transition permanent flush failure so the next joinRoom/createRoom succeeds', async () => {
      const roomCode = 'PERM-2001';
      const playerId = 'player-1';
      const baseRoom = await joinFlushTestRoom(roomCode, playerId);

      snapshotHandlers[0].onNext({
        exists: () => true,
        metadata: { fromCache: false, hasPendingWrites: false },
        data: () => structuredClone(baseRoom),
      });
      await Promise.resolve();

      firestoreMocks.updateDoc.mockReset();
      firestoreMocks.updateDoc.mockRejectedValue(
        Object.assign(new Error('Denied'), { code: 'permission-denied' }),
      );

      // Queue a local edit without letting debounce fire yet
      useGameStore.getState().updateTrainer({ name: 'Ash Pending' });

      // First joinRoom flushes, hits permanent error, clears dirty fields, and surfaces error
      const firstAttempt = await useRoomStore
        .getState()
        .joinRoom('DEST-3001', 'Ash');
      expect(firstAttempt).toBe(false);
      expect(useRoomStore.getState().errorMessage).toContain(
        'Permessi Firestore insufficienti',
      );
      expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(1);

      // Second joinRoom succeeds cleanly because dirty fields were cleared
      const destRoomDoc = makeRoomDoc('DEST-3001', playerId, 'Ash');
      firestoreMocks.runTransaction.mockImplementationOnce(
        async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
          cb({
            get: async () => ({
              exists: () => true,
              data: () => structuredClone(destRoomDoc),
            }),
            update: vi.fn(),
            set: vi.fn(),
          }),
      );
      const secondAttempt = await useRoomStore
        .getState()
        .joinRoom('DEST-3001', 'Ash');
      expect(secondAttempt).toBe(true);
      expect(useRoomStore.getState().roomCode).toBe('DEST-3001');
      expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(1);
    });

    it.each(['unavailable', 'deadline-exceeded'] as const)(
      'respects exponential backoff on transient %s sync errors across unrelated remote snapshots without status flicker',
      async (code) => {
        const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0);
        const observedStatuses: string[] = [];
        const unsubStatus = useRoomStore.subscribe((state, prevState) => {
          if (state.status !== prevState.status) {
            observedStatuses.push(state.status);
          }
        });
        try {
          const roomCode = 'TRAN-1001';
          const playerId = 'player-1';
          const baseRoom = await joinFlushTestRoom(roomCode, playerId);

          snapshotHandlers[0].onNext({
            exists: () => true,
            metadata: { fromCache: false, hasPendingWrites: false },
            data: () => structuredClone(baseRoom),
          });
          await Promise.resolve();
          expect(useRoomStore.getState().status).toBe('connected');

          firestoreMocks.updateDoc.mockReset();
          firestoreMocks.updateDoc
            .mockRejectedValueOnce(
              Object.assign(new Error(`Transient ${code}`), { code }),
            )
            .mockResolvedValueOnce(undefined);

          useGameStore.getState().updateTrainer({ name: `Ash Retry ${code}` });
          // Advance past the 250ms debounce, before the >=1000ms exponential backoff elapses
          await vi.advanceTimersByTimeAsync(300);

          expect(useRoomStore.getState().status).toBe('reconnecting');
          const transientError = useRoomStore.getState().errorMessage;
          expect(transientError).toBeTruthy();
          expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(1);

          observedStatuses.length = 0;

          // Unrelated non-cache remote snapshots during backoff must NOT bypass the retry timer,
          // must NOT flicker status to 'connected', and must preserve errorMessage
          const updatedRemote = structuredClone(baseRoom);
          updatedRemote.updatedAt = 2500;
          snapshotHandlers[0].onNext({
            exists: () => true,
            metadata: { fromCache: false, hasPendingWrites: false },
            data: () => structuredClone(updatedRemote),
          });
          await Promise.resolve();
          await Promise.resolve();

          expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(1);
          expect(useRoomStore.getState().status).toBe('reconnecting');
          expect(useRoomStore.getState().errorMessage).toBe(transientError);
          expect(observedStatuses).toEqual([]);

          // Scheduled 1000ms backoff timer fires (300ms already elapsed since debounce -> 950ms left)
          await vi.advanceTimersByTimeAsync(950);

          expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(2);
          expect(useRoomStore.getState().status).toBe('connected');
          expect(useRoomStore.getState().errorMessage).toBeNull();
          expect(observedStatuses).toEqual(['connected']);

          // Confirm no duplicate write fires after recovery
          await vi.advanceTimersByTimeAsync(3000);
          expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(2);
        } finally {
          unsubStatus();
          randomSpy.mockRestore();
        }
      },
    );

    it('preserves non-retryable local sync error banners across unrelated remote snapshots until cleared or a later sync succeeds', async () => {
      const roomCode = 'NRET-1001';
      const playerId = 'player-1';
      const baseRoom = await joinFlushTestRoom(roomCode, playerId);

      snapshotHandlers[0].onNext({
        exists: () => true,
        metadata: { fromCache: false, hasPendingWrites: false },
        data: () => structuredClone(baseRoom),
      });
      await Promise.resolve();
      expect(useRoomStore.getState().status).toBe('connected');

      firestoreMocks.updateDoc.mockReset();
      firestoreMocks.updateDoc
        .mockRejectedValueOnce(
          Object.assign(new Error('Denied'), { code: 'permission-denied' }),
        )
        .mockResolvedValueOnce(undefined);

      useGameStore.getState().updateTrainer({ name: 'Ash Denied' });
      await vi.advanceTimersByTimeAsync(300);

      expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(1);
      expect(useRoomStore.getState().status).toBe('connected');
      const permError = useRoomStore.getState().errorMessage;
      expect(permError).toContain('Permessi Firestore insufficienti');

      // Unrelated remote snapshot must NOT clear the non-retryable local sync error banner
      const updatedRemote = structuredClone(baseRoom);
      updatedRemote.updatedAt = 3000;
      snapshotHandlers[0].onNext({
        exists: () => true,
        metadata: { fromCache: false, hasPendingWrites: false },
        data: () => structuredClone(updatedRemote),
      });
      await Promise.resolve();
      await Promise.resolve();

      expect(useRoomStore.getState().status).toBe('connected');
      expect(useRoomStore.getState().errorMessage).toBe(permError);
      expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(1);

      // Explicit clearError() dismisses the banner and keeps it cleared across later snapshots
      useRoomStore.getState().clearError();
      expect(useRoomStore.getState().errorMessage).toBeNull();

      // Trigger another non-retryable error, then verify a later successful sync clears it
      firestoreMocks.updateDoc.mockReset();
      firestoreMocks.updateDoc
        .mockRejectedValueOnce(
          Object.assign(new Error('Invalid'), { code: 'invalid-argument' }),
        )
        .mockResolvedValueOnce(undefined);

      useGameStore.getState().updateTrainer({ name: 'Ash Invalid' });
      await vi.advanceTimersByTimeAsync(300);
      expect(useRoomStore.getState().errorMessage).toBeTruthy();

      // Unrelated snapshot still preserves the new non-retryable error
      updatedRemote.updatedAt = 3500;
      snapshotHandlers[0].onNext({
        exists: () => true,
        metadata: { fromCache: false, hasPendingWrites: false },
        data: () => structuredClone(updatedRemote),
      });
      await Promise.resolve();
      expect(useRoomStore.getState().errorMessage).toBeTruthy();

      // Subsequent successful local sync clears the error banner
      useGameStore.getState().updateTrainer({ name: 'Ash Fixed' });
      await vi.advanceTimersByTimeAsync(300);
      expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(2);
      expect(useRoomStore.getState().status).toBe('connected');
      expect(useRoomStore.getState().errorMessage).toBeNull();
    });

    it('restores connected status and clears transient sync error when reverting a failed local edit back to baseline in a quiet room', async () => {
      const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0);
      try {
        const roomCode = 'REVT-1001';
        const playerId = 'player-1';
        const baseRoom = await joinFlushTestRoom(roomCode, playerId);

        snapshotHandlers[0].onNext({
          exists: () => true,
          metadata: { fromCache: false, hasPendingWrites: false },
          data: () => structuredClone(baseRoom),
        });
        await Promise.resolve();
        expect(useRoomStore.getState().status).toBe('connected');

        firestoreMocks.updateDoc.mockReset();
        firestoreMocks.updateDoc.mockRejectedValueOnce(
          Object.assign(new Error('Transient unavailable'), {
            code: 'unavailable',
          }),
        );

        const baselineName = baseRoom.players[playerId]!.trainerName;
        useGameStore.getState().updateTrainer({ name: 'Ash Failed Edit' });
        await vi.advanceTimersByTimeAsync(300);

        expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(1);
        expect(useRoomStore.getState().status).toBe('reconnecting');
        expect(useRoomStore.getState().errorMessage).toBeTruthy();

        // Revert the local edit back to baseline before the retry backoff fires
        useGameStore.getState().updateTrainer({ name: baselineName });
        await vi.advanceTimersByTimeAsync(300);

        // Empty diff cancels retry backoff, restores connected status, clears error, and issues no extra write
        expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(1);
        expect(useRoomStore.getState().status).toBe('connected');
        expect(useRoomStore.getState().errorMessage).toBeNull();

        // Confirm no delayed retry fires later
        await vi.advanceTimersByTimeAsync(3000);
        expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(1);
      } finally {
        randomSpy.mockRestore();
      }
    });

    it.each(['unavailable', 'deadline-exceeded'] as const)(
      'automatically retries transient %s sync errors via backoff timer in a quiet online room and restores connected status',
      async (code) => {
        const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0);
        try {
          const roomCode = 'QUIE-1001';
          const playerId = 'player-1';
          const baseRoom = await joinFlushTestRoom(roomCode, playerId);

          snapshotHandlers[0].onNext({
            exists: () => true,
            metadata: { fromCache: false, hasPendingWrites: false },
            data: () => structuredClone(baseRoom),
          });
          await Promise.resolve();
          expect(useRoomStore.getState().status).toBe('connected');

          firestoreMocks.updateDoc.mockReset();
          firestoreMocks.updateDoc
            .mockRejectedValueOnce(
              Object.assign(new Error(`Transient ${code}`), { code }),
            )
            .mockResolvedValueOnce(undefined);

          useGameStore.getState().updateTrainer({ name: `Ash Quiet ${code}` });
          await vi.advanceTimersByTimeAsync(300);

          expect(useRoomStore.getState().status).toBe('reconnecting');
          expect(useRoomStore.getState().errorMessage).toBeTruthy();
          expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(1);

          // Without any incoming snapshot, new edit, or online event, the 1000ms retry timer recovers
          await vi.advanceTimersByTimeAsync(1000);

          expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(2);
          expect(useRoomStore.getState().status).toBe('connected');
          expect(useRoomStore.getState().errorMessage).toBeNull();
        } finally {
          randomSpy.mockRestore();
        }
      },
    );

    it('uses exponential backoff across repeated transient local sync failures before recovering', async () => {
      const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0);
      try {
        const roomCode = 'BACK-1001';
        const playerId = 'player-1';
        const baseRoom = await joinFlushTestRoom(roomCode, playerId);

        snapshotHandlers[0].onNext({
          exists: () => true,
          metadata: { fromCache: false, hasPendingWrites: false },
          data: () => structuredClone(baseRoom),
        });
        await Promise.resolve();
        expect(useRoomStore.getState().status).toBe('connected');

        firestoreMocks.updateDoc.mockReset();
        firestoreMocks.updateDoc
          .mockRejectedValueOnce(
            Object.assign(new Error('Transient 1'), { code: 'unavailable' }),
          )
          .mockRejectedValueOnce(
            Object.assign(new Error('Transient 2'), {
              code: 'deadline-exceeded',
            }),
          )
          .mockResolvedValueOnce(undefined);

        useGameStore.getState().updateTrainer({ name: 'Ash Backoff' });
        await vi.advanceTimersByTimeAsync(250);
        expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(1);
        expect(useRoomStore.getState().status).toBe('reconnecting');

        // Attempt 0 backoff = 1000ms (with random=0)
        await vi.advanceTimersByTimeAsync(999);
        expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(1);
        await vi.advanceTimersByTimeAsync(1);
        expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(2);
        expect(useRoomStore.getState().status).toBe('reconnecting');

        // Attempt 1 backoff = 2000ms (with random=0)
        await vi.advanceTimersByTimeAsync(1999);
        expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(2);
        await vi.advanceTimersByTimeAsync(1);
        expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(3);
        expect(useRoomStore.getState().status).toBe('connected');
        expect(useRoomStore.getState().errorMessage).toBeNull();
      } finally {
        randomSpy.mockRestore();
      }
    });

    it('cancels the local sync retry timer when going offline', async () => {
      const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0);
      try {
        const roomCode = 'OFFL-1001';
        const playerId = 'player-1';
        const baseRoom = await joinFlushTestRoom(roomCode, playerId);

        snapshotHandlers[0].onNext({
          exists: () => true,
          metadata: { fromCache: false, hasPendingWrites: false },
          data: () => structuredClone(baseRoom),
        });
        await Promise.resolve();

        firestoreMocks.updateDoc.mockReset();
        firestoreMocks.updateDoc
          .mockRejectedValueOnce(
            Object.assign(new Error('Transient'), { code: 'unavailable' }),
          )
          .mockResolvedValueOnce(undefined);

        useGameStore.getState().updateTrainer({ name: 'Ash Offline Cancel' });
        await vi.advanceTimersByTimeAsync(300);
        expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(1);
        expect(useRoomStore.getState().status).toBe('reconnecting');

        useRoomStore.getState().setOnlineStatus(false);
        await vi.advanceTimersByTimeAsync(10_000);
        expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(1);
      } finally {
        randomSpy.mockRestore();
      }
    });

    it('cancels the local sync retry timer on leaveRoom without scheduling further retries', async () => {
      const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0);
      try {
        const roomCode = 'LEAV-1001';
        const playerId = 'player-1';
        const baseRoom = await joinFlushTestRoom(roomCode, playerId);

        snapshotHandlers[0].onNext({
          exists: () => true,
          metadata: { fromCache: false, hasPendingWrites: false },
          data: () => structuredClone(baseRoom),
        });
        await Promise.resolve();

        firestoreMocks.updateDoc.mockReset();
        firestoreMocks.updateDoc.mockRejectedValue(
          Object.assign(new Error('Transient'), { code: 'unavailable' }),
        );

        useGameStore.getState().updateTrainer({ name: 'Ash Leave Cancel' });
        await vi.advanceTimersByTimeAsync(300);
        expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(1);

        // leaveRoom attempts one final flush with allowWhileDisconnecting=true, then disconnects
        await useRoomStore.getState().leaveRoom();
        expect(useRoomStore.getState().status).toBe('disconnected');
        const callsAfterLeave = firestoreMocks.updateDoc.mock.calls.length;

        // No further retries should fire after leaving the room
        await vi.advanceTimersByTimeAsync(10_000);
        expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(callsAfterLeave);
      } finally {
        randomSpy.mockRestore();
      }
    });

    it('cancels retry scheduling when a retry hits a permanent error', async () => {
      const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0);
      try {
        const roomCode = 'PERR-1001';
        const playerId = 'player-1';
        const baseRoom = await joinFlushTestRoom(roomCode, playerId);

        snapshotHandlers[0].onNext({
          exists: () => true,
          metadata: { fromCache: false, hasPendingWrites: false },
          data: () => structuredClone(baseRoom),
        });
        await Promise.resolve();

        firestoreMocks.updateDoc.mockReset();
        firestoreMocks.updateDoc
          .mockRejectedValueOnce(
            Object.assign(new Error('Transient'), { code: 'unavailable' }),
          )
          .mockRejectedValueOnce(
            Object.assign(new Error('Denied'), { code: 'permission-denied' }),
          );

        useGameStore.getState().updateTrainer({ name: 'Ash Permanent Stop' });
        await vi.advanceTimersByTimeAsync(300);
        expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(1);

        // First backoff retry fires and hits permanent permission-denied error
        await vi.advanceTimersByTimeAsync(1000);
        expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(2);
        expect(useRoomStore.getState().errorMessage).toContain(
          'Permessi Firestore insufficienti',
        );

        // No further retries should fire
        await vi.advanceTimersByTimeAsync(15_000);
        expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(2);
      } finally {
        randomSpy.mockRestore();
      }
    });

    it('self-migrates once via setDoc on not-found for legacy root-only rooms and treats fallback failure as non-retryable', async () => {
      const roomCode = 'LEGC-1001';
      const playerId = 'player-1';
      let rootHandler: SnapshotHandlers | null = null;
      let playersHandler: SnapshotHandlers | null = null;

      firestoreMocks.onSnapshot.mockReset();
      firestoreMocks.onSnapshot.mockImplementation(
        (
          ref: unknown,
          _opts: unknown,
          onNext: (snap: unknown) => void,
          onError: (err: unknown) => void,
        ) => {
          const unsubscribe = vi.fn();
          if ((ref as { type?: string } | null)?.type === 'collection') {
            playersHandler = { onNext, onError, unsubscribe };
          } else {
            rootHandler = { onNext, onError, unsubscribe };
          }
          return unsubscribe;
        },
      );

      const baseRoom = await joinFlushTestRoom(roomCode, playerId);
      expect(rootHandler).not.toBeNull();
      expect(playersHandler).not.toBeNull();

      // Deliver legacy root snapshot (contains playerId) + empty server /players snapshot
      rootHandler!.onNext({
        exists: () => true,
        metadata: { fromCache: false, hasPendingWrites: false },
        data: () => structuredClone(baseRoom),
      });
      playersHandler!.onNext({
        docs: [],
        metadata: { fromCache: false, hasPendingWrites: false },
      });
      await Promise.resolve();
      expect(useRoomStore.getState().status).toBe('connected');

      firestoreMocks.updateDoc.mockReset();
      firestoreMocks.updateDoc.mockRejectedValueOnce(
        Object.assign(new Error('No document to update'), {
          code: 'not-found',
        }),
      );
      firestoreMocks.setDoc.mockReset();
      firestoreMocks.setDoc.mockResolvedValueOnce(undefined);

      useGameStore.getState().updateTrainer({ name: 'Ash Legacy' });
      await vi.advanceTimersByTimeAsync(1500);

      expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(1);
      expect(firestoreMocks.setDoc).toHaveBeenCalledTimes(1);
      const writtenPayload = firestoreMocks.setDoc.mock.calls[0]?.[1] as Record<
        string,
        unknown
      >;
      expect(writtenPayload.playerId).toBe(playerId);
      expect(writtenPayload.authUid).toBe('test-anon-uid');
      expect(writtenPayload.role).toBe('player');
      expect(writtenPayload.trainerName).toBe('Ash Legacy');
      expect(useRoomStore.getState().status).toBe('connected');
      expect(useRoomStore.getState().errorMessage).toBeNull();

      // A subsequent not-found must NOT fall back to setDoc a second time
      firestoreMocks.updateDoc.mockRejectedValueOnce(
        Object.assign(new Error('No document to update'), {
          code: 'not-found',
        }),
      );
      useGameStore.getState().updateTrainer({ name: 'Ash Legacy Second' });
      await vi.advanceTimersByTimeAsync(1500);

      expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(2);
      expect(firestoreMocks.setDoc).toHaveBeenCalledTimes(1);
      expect(useRoomStore.getState().status).toBe('connected');
      expect(useRoomStore.getState().errorMessage).toContain(
        'Stanza non trovata',
      );
    });

    it('propagates legacy setDoc fallback failure as non-retryable without looping', async () => {
      const roomCode = 'LEGC-1002';
      const playerId = 'player-1';
      let rootHandler: SnapshotHandlers | null = null;
      let playersHandler: SnapshotHandlers | null = null;

      firestoreMocks.onSnapshot.mockReset();
      firestoreMocks.onSnapshot.mockImplementation(
        (
          ref: unknown,
          _opts: unknown,
          onNext: (snap: unknown) => void,
          onError: (err: unknown) => void,
        ) => {
          const unsubscribe = vi.fn();
          if ((ref as { type?: string } | null)?.type === 'collection') {
            playersHandler = { onNext, onError, unsubscribe };
          } else {
            rootHandler = { onNext, onError, unsubscribe };
          }
          return unsubscribe;
        },
      );

      const baseRoom = await joinFlushTestRoom(roomCode, playerId);
      rootHandler!.onNext({
        exists: () => true,
        metadata: { fromCache: false, hasPendingWrites: false },
        data: () => structuredClone(baseRoom),
      });
      playersHandler!.onNext({
        docs: [],
        metadata: { fromCache: false, hasPendingWrites: false },
      });
      await Promise.resolve();

      firestoreMocks.updateDoc.mockReset();
      firestoreMocks.updateDoc.mockRejectedValueOnce(
        Object.assign(new Error('No document to update'), {
          code: 'not-found',
        }),
      );
      firestoreMocks.setDoc.mockReset();
      firestoreMocks.setDoc.mockRejectedValueOnce(
        Object.assign(new Error('Migration denied'), {
          code: 'permission-denied',
        }),
      );

      useGameStore.getState().updateTrainer({ name: 'Ash Blocked Migration' });
      await vi.advanceTimersByTimeAsync(1500);

      expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(1);
      expect(firestoreMocks.setDoc).toHaveBeenCalledTimes(1);
      expect(useRoomStore.getState().status).toBe('connected');
      expect(useRoomStore.getState().errorMessage).toContain(
        'Permessi Firestore insufficienti',
      );

      // Next snapshot must NOT retry the failed fallback
      const nextRoot = structuredClone(baseRoom);
      nextRoot.updatedAt = 3500;
      rootHandler!.onNext({
        exists: () => true,
        metadata: { fromCache: false, hasPendingWrites: false },
        data: () => structuredClone(nextRoot),
      });
      await Promise.resolve();
      expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(1);
      expect(firestoreMocks.setDoc).toHaveBeenCalledTimes(1);
    });

    it('never recreates a removed player seat via setDoc on not-found', async () => {
      const roomCode = 'RMVD-1001';
      const playerId = 'plr_test-anon-uid';
      let rootHandler: SnapshotHandlers | null = null;
      let playersHandler: SnapshotHandlers | null = null;

      firestoreMocks.onSnapshot.mockReset();
      firestoreMocks.onSnapshot.mockImplementation(
        (
          ref: unknown,
          _opts: unknown,
          onNext: (snap: unknown) => void,
          onError: (err: unknown) => void,
        ) => {
          const unsubscribe = vi.fn();
          if ((ref as { type?: string } | null)?.type === 'collection') {
            playersHandler = { onNext, onError, unsubscribe };
          } else {
            rootHandler = { onNext, onError, unsubscribe };
          }
          return unsubscribe;
        },
      );

      const baseRoom = await joinFlushTestRoom(roomCode, playerId);
      const playerEntry = structuredClone(baseRoom.players[playerId]);
      const rootWithoutPlayer = structuredClone(baseRoom);
      delete rootWithoutPlayer.players[playerId];

      // Hydrate from /players subcollection (not legacy root map)
      rootHandler!.onNext({
        exists: () => true,
        metadata: { fromCache: false, hasPendingWrites: false },
        data: () => structuredClone(rootWithoutPlayer),
      });
      playersHandler!.onNext({
        docs: [
          {
            id: playerId,
            data: () => structuredClone(playerEntry),
          },
        ],
        metadata: { fromCache: false, hasPendingWrites: false },
      });
      await Promise.resolve();
      expect(useRoomStore.getState().status).toBe('connected');

      // Simulate player seat removed on server before listener notifies -> updateDoc throws not-found
      firestoreMocks.updateDoc.mockReset();
      firestoreMocks.updateDoc.mockRejectedValue(
        Object.assign(new Error('No document to update'), {
          code: 'not-found',
        }),
      );
      firestoreMocks.setDoc.mockReset();
      firestoreMocks.setDoc.mockResolvedValue(undefined);

      useGameStore.getState().updateTrainer({ name: 'Ash After Removal' });
      await vi.advanceTimersByTimeAsync(1500);

      expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(1);
      expect(firestoreMocks.setDoc).not.toHaveBeenCalled();
      expect(useRoomStore.getState().status).toBe('connected');
      expect(useRoomStore.getState().errorMessage).toContain(
        'Stanza non trovata',
      );
    });

    it('protects removed player seats and attaches authUid on legacy self-migration in transactional syncPlayerEntry path', async () => {
      const roomCode = 'TXSM-1001';
      const playerId = 'plr_test-anon-uid';
      let rootHandler: SnapshotHandlers | null = null;
      let playersHandler: SnapshotHandlers | null = null;

      firestoreMocks.onSnapshot.mockReset();
      firestoreMocks.onSnapshot.mockImplementation(
        (
          ref: unknown,
          _opts: unknown,
          onNext: (snap: unknown) => void,
          onError: (err: unknown) => void,
        ) => {
          const unsubscribe = vi.fn();
          if ((ref as { type?: string } | null)?.type === 'collection') {
            playersHandler = { onNext, onError, unsubscribe };
          } else {
            rootHandler = { onNext, onError, unsubscribe };
          }
          return unsubscribe;
        },
      );

      const baseRoom = await joinFlushTestRoom(roomCode, playerId);
      const playerEntry = structuredClone(baseRoom.players[playerId]);
      const rootWithoutPlayer = structuredClone(baseRoom);
      delete rootWithoutPlayer.players[playerId];

      // 1) Removed seat (hydrated from /players) -> runTransaction sees missing doc, must NOT call tx.set
      rootHandler!.onNext({
        exists: () => true,
        metadata: { fromCache: false, hasPendingWrites: false },
        data: () => structuredClone(rootWithoutPlayer),
      });
      playersHandler!.onNext({
        docs: [{ id: playerId, data: () => structuredClone(playerEntry) }],
        metadata: { fromCache: false, hasPendingWrites: false },
      });
      await Promise.resolve();

      // Bare updateDoc mock (no implementation) activates production runTransaction path
      firestoreMocks.updateDoc.mockReset();
      const txSetRemoved = vi.fn();
      const txUpdateRemoved = vi.fn();
      firestoreMocks.runTransaction.mockImplementationOnce(
        async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
          cb({
            get: async () => ({ exists: () => false }),
            set: txSetRemoved,
            update: txUpdateRemoved,
          }),
      );

      useGameStore.getState().updateTrainer({ name: 'Ash Tx Removed' });
      await vi.advanceTimersByTimeAsync(1500);

      expect(txSetRemoved).not.toHaveBeenCalled();
      expect(txUpdateRemoved).not.toHaveBeenCalled();
      expect(useRoomStore.getState().status).toBe('connected');
      expect(useRoomStore.getState().errorMessage).toContain(
        'Stanza non trovata',
      );

      // 2) Legacy root-only room -> runTransaction sees missing doc, self-migrates with authUid via tx.set
      rootHandler!.onNext({
        exists: () => true,
        metadata: { fromCache: false, hasPendingWrites: false },
        data: () => structuredClone(baseRoom),
      });
      playersHandler!.onNext({
        docs: [],
        metadata: { fromCache: false, hasPendingWrites: false },
      });
      await Promise.resolve();

      const txSetLegacy = vi.fn();
      firestoreMocks.runTransaction.mockImplementationOnce(
        async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
          cb({
            get: async () => ({ exists: () => false }),
            set: txSetLegacy,
            update: vi.fn(),
          }),
      );

      useGameStore.getState().updateTrainer({ name: 'Ash Tx Legacy' });
      await vi.advanceTimersByTimeAsync(1500);

      expect(txSetLegacy).toHaveBeenCalledTimes(1);
      const txPayload = txSetLegacy.mock.calls[0]?.[1] as Record<
        string,
        unknown
      >;
      expect(txPayload.playerId).toBe(playerId);
      expect(txPayload.authUid).toBe('test-anon-uid');
      expect(txPayload.trainerName).toBe('Ash Tx Legacy');
      expect(useRoomStore.getState().status).toBe('connected');
      expect(useRoomStore.getState().errorMessage).toBeNull();
    });

    it('preserves legacy root self-migration state across pre-flush teardown on leaveRoom and clears sync state after disconnect', async () => {
      const roomCode = 'LEGC-2001';
      const playerId = 'plr_test-anon-uid';
      let rootHandler: SnapshotHandlers | null = null;
      let playersHandler: SnapshotHandlers | null = null;

      firestoreMocks.onSnapshot.mockReset();
      firestoreMocks.onSnapshot.mockImplementation(
        (
          ref: unknown,
          _opts: unknown,
          onNext: (snap: unknown) => void,
          onError: (err: unknown) => void,
        ) => {
          const unsubscribe = vi.fn();
          if ((ref as { type?: string } | null)?.type === 'collection') {
            playersHandler = { onNext, onError, unsubscribe };
          } else {
            rootHandler = { onNext, onError, unsubscribe };
          }
          return unsubscribe;
        },
      );

      const baseRoom = await joinFlushTestRoom(roomCode, playerId);
      rootHandler!.onNext({
        exists: () => true,
        metadata: { fromCache: false, hasPendingWrites: false },
        data: () => structuredClone(baseRoom),
      });
      playersHandler!.onNext({
        docs: [],
        metadata: { fromCache: false, hasPendingWrites: false },
      });
      await Promise.resolve();
      expect(useRoomStore.getState().status).toBe('connected');

      // Bare updateDoc mock activates production runTransaction path
      firestoreMocks.updateDoc.mockReset();
      const txSetLeave = vi.fn();
      const txUpdateLeave = vi.fn();
      firestoreMocks.runTransaction.mockImplementationOnce(
        async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
          cb({
            get: async () => ({ exists: () => false }),
            set: txSetLeave,
            update: txUpdateLeave,
          }),
      );

      // Queue pending local edit without advancing debounce timer
      useGameStore.getState().updateTrainer({ name: 'Ash Leave Legacy' });
      await useRoomStore.getState().leaveRoom();

      expect(txSetLeave).toHaveBeenCalledTimes(1);
      expect(txUpdateLeave).not.toHaveBeenCalled();
      const leavePayload = txSetLeave.mock.calls[0]?.[1] as Record<
        string,
        unknown
      >;
      expect(leavePayload.playerId).toBe(playerId);
      expect(leavePayload.authUid).toBe('test-anon-uid');
      expect(leavePayload.trainerName).toBe('Ash Leave Legacy');
      expect(useRoomStore.getState().status).toBe('disconnected');
      expect(useRoomStore.getState().errorMessage).toBeNull();

      // Verify sync state is cleared after leaveRoom even when the final flush fails
      // (so latestRemoteSelfSource is not flipped to 'players' by a successful migration):
      const baseRoom2 = await joinFlushTestRoom('LEGC-2002', playerId);
      rootHandler!.onNext({
        exists: () => true,
        metadata: { fromCache: false, hasPendingWrites: false },
        data: () => structuredClone(baseRoom2),
      });
      playersHandler!.onNext({
        docs: [],
        metadata: { fromCache: false, hasPendingWrites: false },
      });
      await Promise.resolve();

      firestoreMocks.runTransaction.mockRejectedValueOnce(
        Object.assign(new Error('Transient failure'), { code: 'unavailable' }),
      );
      useGameStore.getState().updateTrainer({ name: 'Ash Failed Leave' });
      await useRoomStore.getState().leaveRoom();
      expect(useRoomStore.getState().status).toBe('disconnected');

      // Re-attach listeners with preservePendingLocalSync: true via setOnlineStatus(true)
      // before any server /players snapshot arrives; if leaveRoom leaked legacy migration
      // flags, flushPendingSync would erroneously self-migrate via tx.set.
      const nextRoom = makeRoomDoc('LEGC-2003', playerId, 'Ash');
      useGameStore.getState().enterLiveSession({
        team: nextRoom.players[playerId].team,
        pcBox: nextRoom.players[playerId].pcBox,
        trainerName: 'Ash',
        trainerRank: nextRoom.players[playerId].trainerRank,
        money: nextRoom.players[playerId].money,
        inventory: nextRoom.players[playerId].inventory,
      });
      useRoomStore.setState({
        status: 'reconnecting',
        roomCode: 'LEGC-2003',
        role: 'player',
        roomDoc: nextRoom,
        hasHydratedRemoteSelf: true,
        isOnline: false,
        errorMessage: null,
      });
      useRoomStore.getState().setOnlineStatus(true);
      await Promise.resolve();
      await Promise.resolve();

      const txSetAfterLeave = vi.fn();
      firestoreMocks.runTransaction.mockImplementationOnce(
        async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
          cb({
            get: async () => ({ exists: () => false }),
            set: txSetAfterLeave,
            update: vi.fn(),
          }),
      );

      useGameStore.getState().updateTrainer({ name: 'Ash Should Not Migrate' });
      const res = await useRoomStore.getState().flushPendingSync();
      expect(res.ok).toBe(false);
      expect(res.errorMessage).toContain('Stanza non trovata');
      expect(txSetAfterLeave).not.toHaveBeenCalled();
    });

    it('preserves legacy root self-migration state across pre-flush teardown on joinRoom', async () => {
      const legacyCode = 'LEGC-2003';
      const targetCode = 'NEXT-2003';
      const playerId = 'plr_test-anon-uid';
      let rootHandler: SnapshotHandlers | null = null;
      let playersHandler: SnapshotHandlers | null = null;

      firestoreMocks.onSnapshot.mockReset();
      firestoreMocks.onSnapshot.mockImplementation(
        (
          ref: unknown,
          _opts: unknown,
          onNext: (snap: unknown) => void,
          onError: (err: unknown) => void,
        ) => {
          const unsubscribe = vi.fn();
          if ((ref as { type?: string } | null)?.type === 'collection') {
            playersHandler = { onNext, onError, unsubscribe };
          } else {
            rootHandler = { onNext, onError, unsubscribe };
          }
          return unsubscribe;
        },
      );

      const baseRoom = await joinFlushTestRoom(legacyCode, playerId);
      rootHandler!.onNext({
        exists: () => true,
        metadata: { fromCache: false, hasPendingWrites: false },
        data: () => structuredClone(baseRoom),
      });
      playersHandler!.onNext({
        docs: [],
        metadata: { fromCache: false, hasPendingWrites: false },
      });
      await Promise.resolve();
      expect(useRoomStore.getState().status).toBe('connected');

      // Bare updateDoc mock activates production runTransaction path
      firestoreMocks.updateDoc.mockReset();
      const txSetFlush = vi.fn();
      const targetRoom = makeRoomDoc(targetCode, playerId, 'Ash Target');
      firestoreMocks.runTransaction
        .mockImplementationOnce(
          async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
            cb({
              get: async () => ({ exists: () => false }),
              set: txSetFlush,
              update: vi.fn(),
            }),
        )
        .mockImplementationOnce(
          async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
            cb({
              get: async () => ({
                exists: () => true,
                data: () => structuredClone(targetRoom),
              }),
              set: vi.fn(),
              update: vi.fn(),
            }),
        );

      useGameStore.getState().updateTrainer({ name: 'Ash Switch Join' });
      const joined = await useRoomStore.getState().joinRoom(targetCode, 'Ash Target');

      expect(joined).toBe(true);
      expect(txSetFlush).toHaveBeenCalledTimes(1);
      const flushPayload = txSetFlush.mock.calls[0]?.[1] as Record<
        string,
        unknown
      >;
      expect(flushPayload.playerId).toBe(playerId);
      expect(flushPayload.authUid).toBe('test-anon-uid');
      expect(flushPayload.trainerName).toBe('Ash Switch Join');
      expect(useRoomStore.getState().roomCode).toBe(targetCode);
      expect(useRoomStore.getState().errorMessage).toBeNull();
    });

    it('preserves legacy root self-migration state across pre-flush teardown on createRoom', async () => {
      const legacyCode = 'LEGC-2004';
      const playerId = 'plr_test-anon-uid';
      let rootHandler: SnapshotHandlers | null = null;
      let playersHandler: SnapshotHandlers | null = null;

      firestoreMocks.onSnapshot.mockReset();
      firestoreMocks.onSnapshot.mockImplementation(
        (
          ref: unknown,
          _opts: unknown,
          onNext: (snap: unknown) => void,
          onError: (err: unknown) => void,
        ) => {
          const unsubscribe = vi.fn();
          if ((ref as { type?: string } | null)?.type === 'collection') {
            playersHandler = { onNext, onError, unsubscribe };
          } else {
            rootHandler = { onNext, onError, unsubscribe };
          }
          return unsubscribe;
        },
      );

      const baseRoom = await joinFlushTestRoom(legacyCode, playerId);
      rootHandler!.onNext({
        exists: () => true,
        metadata: { fromCache: false, hasPendingWrites: false },
        data: () => structuredClone(baseRoom),
      });
      playersHandler!.onNext({
        docs: [],
        metadata: { fromCache: false, hasPendingWrites: false },
      });
      await Promise.resolve();
      expect(useRoomStore.getState().status).toBe('connected');

      // Bare updateDoc mock activates production runTransaction path
      firestoreMocks.updateDoc.mockReset();
      const txSetFlush = vi.fn();
      firestoreMocks.runTransaction
        .mockImplementationOnce(
          async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
            cb({
              get: async () => ({ exists: () => false }),
              set: txSetFlush,
              update: vi.fn(),
            }),
        )
        .mockImplementationOnce(
          async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
            cb({
              get: async () => ({ exists: () => false }),
              set: vi.fn(),
              update: vi.fn(),
            }),
        );

      useGameStore.getState().updateTrainer({ name: 'Ash Switch Create' });
      const created = await useRoomStore.getState().createRoom('Master Ash');

      expect(created).toBe(true);
      expect(txSetFlush).toHaveBeenCalledTimes(1);
      const flushPayload = txSetFlush.mock.calls[0]?.[1] as Record<
        string,
        unknown
      >;
      expect(flushPayload.playerId).toBe(playerId);
      expect(flushPayload.authUid).toBe('test-anon-uid');
      expect(flushPayload.trainerName).toBe('Ash Switch Create');
      expect(useRoomStore.getState().role).toBe('master');
      expect(useRoomStore.getState().roomCode).not.toBe(legacyCode);
      expect(useRoomStore.getState().errorMessage).toBeNull();
    });

    it('preserves lastSentSelfSnapshot across pre-flush teardown so reverting to stale roomDoc value still flushes on leaveRoom', async () => {
      const roomCode = 'SNAP-2005';
      const playerId = 'player-1';
      const baseRoom = await joinFlushTestRoom(roomCode, playerId);

      snapshotHandlers[0].onNext({
        exists: () => true,
        metadata: { fromCache: false, hasPendingWrites: false },
        data: () => structuredClone(baseRoom),
      });
      await Promise.resolve();
      expect(useRoomStore.getState().status).toBe('connected');

      firestoreMocks.updateDoc.mockReset();
      firestoreMocks.updateDoc.mockResolvedValue(undefined);

      // First edit flushes via updateDoc (updates lastSentSelfSnapshot, while roomDoc still has 'Ash')
      useGameStore.getState().updateTrainer({ name: 'Ash Temp' });
      await vi.advanceTimersByTimeAsync(1500);
      expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(1);
      expect(
        (firestoreMocks.updateDoc.mock.calls[0]?.[1] as Record<string, unknown>)
          ?.trainerName,
      ).toBe('Ash Temp');

      // Second edit reverts back to 'Ash' (matches stale roomDoc, differs from lastSentSelfSnapshot)
      useGameStore.getState().updateTrainer({ name: 'Ash' });
      await useRoomStore.getState().leaveRoom();

      // Must flush the revert because lastSentSelfSnapshot was preserved during pre-flush teardown
      expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(2);
      expect(
        (firestoreMocks.updateDoc.mock.calls[1]?.[1] as Record<string, unknown>)
          ?.trainerName,
      ).toBe('Ash');
      expect(useRoomStore.getState().status).toBe('disconnected');
      expect(useRoomStore.getState().errorMessage).toBeNull();
    });
  });
});

describe('non-Master 16 player self-mutation actions routed via /players/{playerId} subcollection', () => {
  const bulbasaur = (pokedexData as PokemonSpecies[]).find(
    (s) => s.id === 'bulbasaur',
  )!;
  const ivysaur = (pokedexData as PokemonSpecies[]).find(
    (s) => s.id === 'ivysaur',
  )!;

  function makeTestPokemon(
    instanceId: string,
    overrides: Partial<PokemonInstance> = {},
  ): PokemonInstance {
    return {
      instanceId,
      speciesId: 'bulbasaur',
      nickname: 'Bulba',
      rank: 'starter',
      gender: 'male',
      nature: 'Hardy',
      abilityId: 'overgrow',
      currentHp: 2,
      maxHp: 5,
      currentWill: 2,
      maxWill: 4,
      statuses: [],
      attributes: {
        strength: 2,
        dexterity: 2,
        vitality: 2,
        special: 2,
        insight: 2,
      },
      social: { tough: 1, cool: 1, beauty: 1, cute: 1, clever: 1 },
      skills: {
        brawl: 1,
        channel: 1,
        clash: 1,
        evasion: 1,
        alert: 1,
        athletic: 1,
        nature: 1,
        stealth: 1,
        charm: 1,
        etiquette: 1,
        intimidate: 1,
        perform: 1,
      },
      knownMoveIds: ['tackle'],
      happiness: 2,
      loyalty: 2,
      battles: 0,
      victories: 0,
      customNotes: '',
      isFainted: false,
      ...overrides,
    } as unknown as PokemonInstance;
  }

  function makeSubcollectionRoomDoc(roomCode = 'SELF-1001') {
    const doc = makeRoomDoc(roomCode, 'player-1', 'Ash');
    doc.players['player-1'] = {
      ...doc.players['player-1'],
      team: [makeTestPokemon('mon-team-1', { nickname: 'Bulba', currentHp: 1 })],
      pcBox: [makeTestPokemon('mon-box-1', { nickname: 'Boxy' })],
      inventory: {
        proteina: 2,
        pozione: 3,
        'leaf-stone': 1,
      },
      eggs: [
        {
          id: 'egg-ready',
          label: 'Uovo Pronto',
          speciesId: 'bulbasaur',
          totalDays: 3,
          daysRemaining: 0,
          createdAt: 1000,
        },
        {
          id: 'egg-free',
          label: 'Uovo Misterioso',
          totalDays: 3,
          daysRemaining: 0,
          createdAt: 1001,
        },
      ],
      pokedex: { seenSpeciesIds: [], caughtSpeciesIds: [] },
      megaCharges: 4,
    };
    doc.players['player-2'] = {
      ...doc.players['player-1'],
      playerId: 'player-2',
      authUid: 'uid-player-2',
      trainerName: 'Misty',
      team: [makeTestPokemon('mon-p2-1', { nickname: 'Staryu' })],
      pcBox: [makeTestPokemon('mon-p2-box', { nickname: 'Psyduck' })],
    };
    return doc;
  }

  function createSubcollectionTxSpy(serverDoc: ReturnType<typeof makeSubcollectionRoomDoc>) {
    const updatedPaths: string[] = [];
    const updatedPayloads: Array<{ path: string; data: Record<string, unknown> }> = [];
    firestoreMocks.runTransaction.mockImplementation(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async (ref: { path?: string }) => {
            const path = ref?.path ?? '';
            const playerMatch = path.match(/\/players\/([^/]+)$/);
            if (playerMatch) {
              const pid = playerMatch[1];
              const entry = serverDoc.players[pid];
              return {
                exists: () => Boolean(entry),
                data: () => (entry ? structuredClone(entry) : undefined),
              };
            }
            return {
              exists: () => true,
              data: () => structuredClone(serverDoc),
            };
          },
          update: (ref: { path?: string }, data: Record<string, unknown>) => {
            const path = ref?.path ?? '';
            updatedPaths.push(path);
            updatedPayloads.push({ path, data });
            const playerMatch = path.match(/\/players\/([^/]+)$/);
            if (playerMatch) {
              const pid = playerMatch[1];
              serverDoc.players[pid] = {
                ...serverDoc.players[pid],
                ...data,
              } as (typeof serverDoc.players)[string];
            }
          },
          set: (ref: { path?: string }, data: Record<string, unknown>) => {
            const path = ref?.path ?? '';
            updatedPaths.push(path);
            updatedPayloads.push({ path, data });
          },
        }),
    );
    return { updatedPaths, updatedPayloads };
  }

  const proteinVitamin: ItemData = {
    id: 'proteina',
    nameEn: 'Protein',
    nameIt: 'Proteina',
    category: 'vitamin',
    effectIt: '+1 Forza',
    price: 500,
    vitaminAttribute: 'strength',
  } as unknown as ItemData;

  const potionItem: ItemData = {
    id: 'pozione',
    nameIt: 'Pozione',
    category: 'healing',
    effectIt: 'Cura 2 PS',
    price: 200,
    healHp: 2,
  } as unknown as ItemData;

  beforeEach(async () => {
    firestoreMocks.runTransaction.mockReset();
    firestoreMocks.updateDoc.mockReset();
    firestoreMocks.updateDoc.mockResolvedValue(undefined);
    firestoreMocks.setDoc.mockReset();
    firestoreMocks.setDoc.mockResolvedValue(undefined);
    authMocks.authInstance.currentUser = { uid: 'test-anon-uid' };
    await useRoomStore.getState().leaveRoom();
    useGameStore.getState().resetLocalSession();
  });

  afterEach(async () => {
    await useRoomStore.getState().leaveRoom();
  });

  it('routes catching, PC Box, Pokedex, and egg self-mutations for non-Master exclusively to /players/{playerId}', async () => {
    const serverDoc = makeSubcollectionRoomDoc('SELF-1001');
    const spy = createSubcollectionTxSpy(serverDoc);
    useRoomStore.setState({
      status: 'connected',
      roomCode: 'SELF-1001',
      role: 'player',
      playerId: 'player-1',
      roomDoc: structuredClone(serverDoc),
      errorMessage: null,
    });

    // 1. addRoomCaughtPokemon
    const caughtRes = await useRoomStore
      .getState()
      .addRoomCaughtPokemon(makeTestPokemon('mon-caught-1', { nickname: 'Caterpie' }));
    expect(caughtRes.ok).toBe(true);
    expect(caughtRes.destination).toBe('added_to_team');

    // 2. depositRoomPokemonToPcBox
    const depositRes = await useRoomStore
      .getState()
      .depositRoomPokemonToPcBox('mon-caught-1');
    expect(depositRes.ok).toBe(true);

    // 3. withdrawRoomPokemonFromPcBox
    const withdrawRes = await useRoomStore
      .getState()
      .withdrawRoomPokemonFromPcBox('mon-caught-1');
    expect(withdrawRes.ok).toBe(true);

    // 4. swapRoomTeamWithPcBox (non-deployed)
    const swapRes = await useRoomStore
      .getState()
      .swapRoomTeamWithPcBox('mon-caught-1', 'mon-box-1');
    expect(swapRes.ok).toBe(true);

    // 5. updateRoomPcBoxPokemon
    const updatePcRes = await useRoomStore
      .getState()
      .updateRoomPcBoxPokemon('mon-caught-1', { nickname: 'Renamed' });
    expect(updatePcRes.ok).toBe(true);

    // 6. removeRoomPcBoxPokemon
    const removePcRes = await useRoomStore
      .getState()
      .removeRoomPcBoxPokemon('mon-caught-1');
    expect(removePcRes.ok).toBe(true);

    // 7. markRoomPokedexSeen & 8. markRoomPokedexCaught
    expect(await useRoomStore.getState().markRoomPokedexSeen(['pikachu'])).toBe(true);
    expect(await useRoomStore.getState().markRoomPokedexCaught(['charmander'])).toBe(true);

    // 9. addRoomEgg & 10. removeRoomEgg
    const addedEgg = await useRoomStore
      .getState()
      .addRoomEgg('player-1', { label: 'Nuovo Uovo', totalDays: 4 });
    expect(addedEgg?.label).toBe('Nuovo Uovo');
    expect(await useRoomStore.getState().removeRoomEgg('player-1', addedEgg!.id)).toBe(true);

    // Every single write targeted ONLY /rooms/SELF-1001/players/player-1 (zero root writes)
    expect(spy.updatedPaths.length).toBeGreaterThanOrEqual(10);
    expect(
      spy.updatedPaths.every((p) => p === 'rooms/SELF-1001/players/player-1'),
    ).toBe(true);
    expect(firestoreMocks.setDoc).not.toHaveBeenCalled();
  });

  it('routes all 6 log-emitting actions to /players/{playerId} and emits best-effort arena_append_log intents without failing if intent delivery fails', async () => {
    const serverDoc = makeSubcollectionRoomDoc('SELF-2002');
    const spy = createSubcollectionTxSpy(serverDoc);
    useRoomStore.setState({
      status: 'connected',
      roomCode: 'SELF-2002',
      role: 'player',
      playerId: 'player-1',
      roomDoc: structuredClone(serverDoc),
      errorMessage: null,
    });

    // 1. applyRoomVitaminOnPokemon
    const vitRes = await useRoomStore.getState().applyRoomVitaminOnPokemon({
      targetPlayerId: 'player-1',
      pokemonId: 'mon-team-1',
      species: bulbasaur,
      item: proteinVitamin,
      defenseMode: 'videogame',
      targetAttribute: 'strength',
    });
    expect(vitRes.ok).toBe(true);
    expect(vitRes.updatedInventory?.proteina).toBe(1);

    // 2. applyRoomMedicineTreatment
    const medRes = await useRoomStore.getState().applyRoomMedicineTreatment({
      actorPlayerId: 'player-1',
      targetPlayerId: 'player-1',
      pokemonId: 'mon-team-1',
      targetMaxHp: 5,
      successes: 1,
      mode: 'hp',
    });
    expect(medRes.ok).toBe(true);
    expect(medRes.updatedPokemon?.currentHp).toBeGreaterThan(1);

    // 3. applyRoomBagItem (with intent delivery failure to prove best-effort resilience)
    firestoreMocks.setDoc.mockRejectedValueOnce(new Error('network-intent-fail'));
    const bagRes = await useRoomStore.getState().applyRoomBagItem({
      actorPlayerId: 'player-1',
      targetRefId: 'mon-team-1',
      item: potionItem,
      targetSpecies: bulbasaur,
      defenseMode: 'videogame',
    });
    expect(bagRes.ok).toBe(true);
    expect(bagRes.updatedInventory?.pozione).toBe(2);

    // 4. evolveRoomPokemon
    const evoRes = await useRoomStore.getState().evolveRoomPokemon({
      targetPlayerId: 'player-1',
      pokemonId: 'mon-team-1',
      oldSpecies: bulbasaur,
      newSpecies: ivysaur,
      defenseMode: 'videogame',
      consumeInventoryItemId: 'leaf-stone',
    });
    expect(evoRes.ok).toBe(true);
    expect(evoRes.updatedPokemon?.speciesId).toBe('ivysaur');

    // 5. applyRoomPokemonCenterHeal
    const healRes = await useRoomStore.getState().applyRoomPokemonCenterHeal(
      ['player-1'],
      { speciesMap: { bulbasaur, ivysaur }, includePcBox: true, rechargeKeyStone: true },
    );
    expect(healRes?.healedPlayerIds).toEqual(['player-1']);

    // 6. hatchRoomEgg (with intent delivery failure to prove best-effort resilience)
    firestoreMocks.setDoc.mockRejectedValueOnce(new Error('offline-master'));
    const hatchRes = await useRoomStore
      .getState()
      .hatchRoomEgg('player-1', 'egg-ready', bulbasaur);
    expect(hatchRes.ok).toBe(true);
    expect(hatchRes.hatchedPokemon?.speciesId).toBe('bulbasaur');

    // All 6 mutations wrote ONLY to /rooms/SELF-2002/players/player-1
    expect(spy.updatedPaths).toHaveLength(6);
    expect(
      spy.updatedPaths.every((p) => p === 'rooms/SELF-2002/players/player-1'),
    ).toBe(true);

    // All 6 attempted an arena_append_log intent
    expect(firestoreMocks.setDoc).toHaveBeenCalledTimes(6);
    for (const call of firestoreMocks.setDoc.mock.calls) {
      const intentDoc = call[1] as { kind?: string; playerId?: string; payload?: { text?: string } };
      expect(intentDoc.kind).toBe('arena_append_log');
      expect(intentDoc.playerId).toBe('player-1');
      expect(intentDoc.payload?.text).toBeTruthy();
    }
  });

  it('enforces ownership checks and server-side lockManualPokedexAdd on non-Master subcollection calls', async () => {
    const serverDoc = makeSubcollectionRoomDoc('SELF-3003');
    serverDoc.arena.lockManualPokedexAdd = true;
    const spy = createSubcollectionTxSpy(serverDoc);

    // Local snapshot is stale (lockManualPokedexAdd: false) while server has true
    const staleLocalDoc = structuredClone(serverDoc);
    staleLocalDoc.arena.lockManualPokedexAdd = false;

    useRoomStore.setState({
      status: 'connected',
      roomCode: 'SELF-3003',
      role: 'player',
      playerId: 'player-1',
      roomDoc: staleLocalDoc,
      errorMessage: null,
    });

    // Foreign-player ownership rejections must not touch Firestore
    expect(
      (await useRoomStore.getState().addRoomCaughtPokemon(makeTestPokemon('x'), 'player-2')).ok,
    ).toBe(false);
    expect(
      (await useRoomStore.getState().depositRoomPokemonToPcBox('mon-p2-1', 'player-2')).ok,
    ).toBe(false);
    expect(
      await useRoomStore.getState().markRoomPokedexSeen(['pikachu'], 'all'),
    ).toBe(false);
    expect(
      await useRoomStore.getState().applyRoomPokemonCenterHeal(['player-1', 'player-2'], {
        speciesMap: { bulbasaur },
      }),
    ).toBeNull();
    expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();

    // Server-side lockManualPokedexAdd blocks addRoomEgg inside subcollection tx
    const blockedEgg = await useRoomStore
      .getState()
      .addRoomEgg('player-1', { label: 'Bloccato', totalDays: 3 });
    expect(blockedEgg).toBeNull();
    expect(useRoomStore.getState().errorMessage).toContain('bloccata dal Master');
    expect(spy.updatedPaths).toHaveLength(0);

    // Server-side lockManualPokedexAdd blocks free-species hatchRoomEgg inside subcollection tx
    const blockedHatch = await useRoomStore
      .getState()
      .hatchRoomEgg('player-1', 'egg-free', bulbasaur);
    expect(blockedHatch.ok).toBe(false);
    expect(blockedHatch.reason).toContain('bloccata dal Master');
    expect(spy.updatedPaths).toHaveLength(0);
  });

  it('strips allowMasterOverride for non-Master Live players and preserves healLockedUntilNextDay with warningsIt', async () => {
    const serverDoc = makeSubcollectionRoomDoc('SELF-3004');
    serverDoc.players['player-1'].team[0].currentHp = 1;
    serverDoc.players['player-1'].team[0].healLockedUntilNextDay = true;
    createSubcollectionTxSpy(serverDoc);

    useRoomStore.setState({
      status: 'connected',
      roomCode: 'SELF-3004',
      role: 'player',
      playerId: 'player-1',
      roomDoc: structuredClone(serverDoc),
      errorMessage: null,
    });

    const healRes = await useRoomStore.getState().applyRoomPokemonCenterHeal(
      ['player-1'],
      {
        speciesMap: { bulbasaur },
        includePcBox: false,
        rechargeKeyStone: true,
        allowMasterOverride: true,
      },
    );

    expect(healRes).not.toBeNull();
    expect(healRes?.totalHealedCount).toBe(0);
    expect(healRes?.warningsIt).toHaveLength(1);
    expect(healRes?.warningsIt[0]).toContain('Override Master disponibile');
    expect(serverDoc.players['player-1'].team[0].currentHp).toBe(1);
    expect(serverDoc.players['player-1'].team[0].healLockedUntilNextDay).toBe(
      true,
    );
  });

  it('routes non-Master swapRoomTeamWithPcBox through swap_team_with_pc_box mediated intent when Pokemon is deployed in active Arena (local or fresh server)', async () => {
    const serverDoc = makeSubcollectionRoomDoc('SELF-4004');
    serverDoc.arena.battleStatus = 'active';
    serverDoc.arena.attackerId = 'player-1:mon-team-1';
    const spy = createSubcollectionTxSpy(serverDoc);

    // Case A: Local roomDoc already shows Pokemon deployed -> submits intent directly without runTransaction
    useRoomStore.setState({
      status: 'connected',
      roomCode: 'SELF-4004',
      role: 'player',
      playerId: 'player-1',
      roomDoc: structuredClone(serverDoc),
      errorMessage: null,
    });

    const localArenaSwap = await useRoomStore
      .getState()
      .swapRoomTeamWithPcBox('mon-team-1', 'mon-box-1');
    expect(localArenaSwap.ok).toBe(true);
    expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();
    expect(firestoreMocks.setDoc).toHaveBeenCalledTimes(1);
    expect(firestoreMocks.setDoc.mock.calls[0][1]).toMatchObject({
      kind: 'swap_team_with_pc_box',
      playerId: 'player-1',
      payload: {
        teamInstanceId: 'mon-team-1',
        pcBoxInstanceId: 'mon-box-1',
      },
    });

    // Case B: Local roomDoc is stale (not deployed), fresh server doc IS deployed -> aborts player write and falls back to intent
    firestoreMocks.setDoc.mockClear();
    const staleLocal = structuredClone(serverDoc);
    staleLocal.arena.attackerId = null;
    useRoomStore.setState({ roomDoc: staleLocal });

    const serverArenaSwap = await useRoomStore
      .getState()
      .swapRoomTeamWithPcBox('mon-team-1', 'mon-box-1');
    expect(serverArenaSwap.ok).toBe(true);
    expect(spy.updatedPaths).toHaveLength(0);
    expect(firestoreMocks.setDoc).toHaveBeenCalledTimes(1);
    expect(firestoreMocks.setDoc.mock.calls[0][1]).toMatchObject({
      kind: 'swap_team_with_pc_box',
      playerId: 'player-1',
      payload: {
        teamInstanceId: 'mon-team-1',
        pcBoxInstanceId: 'mon-box-1',
      },
    });

    // Case C: depositRoomPokemonToPcBox still blocks deployed Pokemon inside subcollection tx
    const blockedDeposit = await useRoomStore
      .getState()
      .depositRoomPokemonToPcBox('mon-team-1');
    expect(blockedDeposit.ok).toBe(false);
    expect(spy.updatedPaths).toHaveLength(0);
  });
});

describe('useRoomStore snapshot restore intent drain pause and removed player ejection', () => {
  beforeEach(async () => {
    firestoreMocks.runTransaction.mockReset();
    firestoreMocks.updateDoc.mockReset();
    firestoreMocks.updateDoc.mockResolvedValue(undefined);
    firestoreMocks.setDoc.mockReset();
    firestoreMocks.setDoc.mockResolvedValue(undefined);
    firestoreMocks.onSnapshot.mockReset();
    authMocks.authInstance.currentUser = { uid: 'host-uid' };
    await useRoomStore.getState().leaveRoom();
    useGameStore.getState().resetLocalSession();
  });

  afterEach(async () => {
    await useRoomStore.getState().leaveRoom();
  });

  it('pauses Master intent draining and clears queuedPendingIntents during restoreRoomFromSnapshot so pre-restore intents do not apply', async () => {
    const roomCode = 'REST-7001';
    const roomDoc = makeRoomDoc(roomCode, 'player-1', 'Ash');
    roomDoc.players['host-1'].authUid = 'host-uid';
    roomDoc.players['player-1'].authUid = 'uid-player-1';
    roomDoc.mapState = createDefaultRoomMapState(1000);
    roomDoc.mapState.activeMapId = roomDoc.mapState.maps[0].id;

    let rootOnNext: ((snap: unknown) => void) | null = null;
    let playersOnNext: ((snap: unknown) => void) | null = null;
    let intentsOnNext: ((snap: unknown) => void) | null = null;

    firestoreMocks.onSnapshot.mockImplementation((...args: unknown[]) => {
      const target = args[0] as {
        type?: string;
        path?: string;
        _query?: { path?: { segments?: string[] } };
      };
      const onNext =
        typeof args[1] === 'function'
          ? (args[1] as (snap: unknown) => void)
          : (args[2] as (snap: unknown) => void);
      if (target?.type === 'query') {
        intentsOnNext = onNext;
      } else if (target?.type === 'collection') {
        playersOnNext = onNext;
      } else if (
        typeof target?.path === 'string' &&
        target.path.includes('masterPrivate')
      ) {
        // masterPrivate listener
      } else {
        rootOnNext = onNext;
      }
      return vi.fn();
    });

    // Join as Master
    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({ exists: () => true, data: () => structuredClone(roomDoc) }),
          update: vi.fn(),
          set: vi.fn(),
        }),
    );
    useRoomStore.setState({ playerId: 'host-1', isOnline: true });
    const joined = await useRoomStore.getState().joinRoom(roomCode, 'Master');
    expect(joined).toBe(true);
    expect(rootOnNext).not.toBeNull();
    expect(playersOnNext).not.toBeNull();

    // Deliver server root & players snapshots so Master attaches subscribeToRoomIntents
    rootOnNext!({
      exists: () => true,
      data: () => structuredClone(roomDoc),
      metadata: { fromCache: false, hasPendingWrites: false },
    });
    playersOnNext!({
      docs: Object.entries(roomDoc.players).map(([id, entry]) => ({
        id,
        data: () => structuredClone(entry),
      })),
      metadata: { fromCache: false, hasPendingWrites: false },
    });
    expect(intentsOnNext).not.toBeNull();

    // Queue 2 pre-restore pending intents; hold the 1st intent's transaction in flight
    let releaseFirstIntentTx!: () => void;
    const firstIntentStarted = new Promise<void>((resolve) => {
      firestoreMocks.runTransaction.mockImplementationOnce(
        async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) => {
          resolve();
          await new Promise<void>((r) => {
            releaseFirstIntentTx = r;
          });
          return cb({
            get: async (ref: { path?: string }) => {
              if (ref?.path?.endsWith('/players/player-1')) {
                return {
                  exists: () => true,
                  data: () => structuredClone(roomDoc.players['player-1']),
                };
              }
              return { exists: () => true, data: () => structuredClone(roomDoc) };
            },
            update: vi.fn(),
            set: vi.fn(),
            delete: vi.fn(),
          });
        },
      );
    });

    const mapId = roomDoc.mapState.maps[0].id;
    intentsOnNext!({
      docs: [
        {
          id: 'int-pre-1',
          data: () => ({
            id: 'int-pre-1',
            kind: 'map_ping',
            playerId: 'player-1',
            authUid: 'uid-player-1',
            status: 'pending',
            createdAt: 2000,
            payload: {
              ping: {
                id: 'ping-1',
                mapId,
                x: 1,
                y: 1,
                senderName: 'Ash',
                color: '#fff',
                createdAt: 2000,
              },
            },
          }),
        },
        {
          id: 'int-pre-2',
          data: () => ({
            id: 'int-pre-2',
            kind: 'map_ping',
            playerId: 'player-1',
            authUid: 'uid-player-1',
            status: 'pending',
            createdAt: 2001,
            payload: {
              ping: {
                id: 'ping-2',
                mapId,
                x: 2,
                y: 2,
                senderName: 'Ash',
                color: '#fff',
                createdAt: 2001,
              },
            },
          }),
        },
      ],
    });

    await firstIntentStarted;
    expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(2); // join + int-pre-1

    // Next runTransaction is the snapshot restore itself
    const restoreTxCalls: string[] = [];
    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) => {
        restoreTxCalls.push('restore');
        return cb({
          get: async () => ({ exists: () => true, data: () => structuredClone(roomDoc) }),
          set: vi.fn(),
          update: vi.fn(),
          delete: vi.fn(),
        });
      },
    );

    const rawSnapshotJson = JSON.stringify({
      format: 'pokerole-live-room-snapshot',
      version: '3.0',
      exportedAt: 5000,
      sourceRoomCode: roomCode,
      roomData: {
        defenseMode: 'videogame',
        weather: 'none',
        wildRoster: [],
        campaignJournal: { pinnedSummary: '', objectives: [], entries: [], updatedAt: 5000 },
        extendedCheck: null,
        activeContest: null,
        combatLog: [],
        players: {
          'host-1': { ...roomDoc.players['host-1'], trainerName: 'Master Restored' },
          'player-1': { ...roomDoc.players['player-1'], trainerName: 'Ash Restored', money: 50 },
        },
      },
    });

    const restorePromise = useRoomStore.getState().restoreRoomFromSnapshot(rawSnapshotJson);

    // Deliver another stale intent snapshot while restore is awaiting the in-flight intent
    intentsOnNext!({
      docs: [
        {
          id: 'int-pre-3',
          data: () => ({
            id: 'int-pre-3',
            kind: 'map_ping',
            playerId: 'player-1',
            authUid: 'uid-player-1',
            status: 'pending',
            createdAt: 2002,
            payload: {
              ping: {
                id: 'ping-3',
                mapId,
                x: 3,
                y: 3,
                senderName: 'Ash',
                color: '#fff',
                createdAt: 2002,
              },
            },
          }),
        },
      ],
    });

    // Release in-flight int-pre-1 so restore runs next
    releaseFirstIntentTx();
    const restoreRes = await restorePromise;
    expect(restoreRes.ok).toBe(true);
    expect(restoreTxCalls).toEqual(['restore']);

    // Flush microtasks: int-pre-2 and int-pre-3 must NEVER trigger extra runTransaction calls
    await Promise.resolve();
    await Promise.resolve();
    expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(3); // join + int-pre-1 + restore only

    // After restore completes, a brand-new post-restore intent CAN drain normally
    let postIntentApplied = false;
    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) => {
        postIntentApplied = true;
        return cb({
          get: async (ref: { path?: string }) => {
            if (ref?.path?.endsWith('/players/player-1')) {
              return {
                exists: () => true,
                data: () => structuredClone(roomDoc.players['player-1']),
              };
            }
            return { exists: () => true, data: () => structuredClone(roomDoc) };
          },
          update: vi.fn(),
          set: vi.fn(),
          delete: vi.fn(),
        });
      },
    );
    intentsOnNext!({
      docs: [
        {
          id: 'int-post-1',
          data: () => ({
            id: 'int-post-1',
            kind: 'map_ping',
            playerId: 'player-1',
            authUid: 'uid-player-1',
            status: 'pending',
            createdAt: 6000,
            payload: {
              ping: {
                id: 'ping-post-1',
                mapId,
                x: 4,
                y: 4,
                senderName: 'Ash Restored',
                color: '#fff',
                createdAt: 6000,
              },
            },
          }),
        },
      ],
    });
    await new Promise((r) => setTimeout(r, 0));
    expect(postIntentApplied).toBe(true);
  });

  it('ejects a removed player cleanly to their local save when post-restore root and /players snapshots omit them', async () => {
    const roomCode = 'EJECT-7002';
    authMocks.authInstance.currentUser = { uid: 'test-anon-uid' };
    useGameStore.setState((state) => ({
      trainer: { ...state.trainer, name: 'Local Save Trainer', money: 999 },
    }));

    const roomDoc = makeRoomDoc(roomCode, 'player-1', 'Live Ash');
    let rootOnNext: ((snap: unknown) => void) | null = null;
    let playersOnNext: ((snap: unknown) => void) | null = null;

    firestoreMocks.onSnapshot.mockImplementation((...args: unknown[]) => {
      const target = args[0] as { type?: string };
      const onNext =
        typeof args[1] === 'function'
          ? (args[1] as (snap: unknown) => void)
          : (args[2] as (snap: unknown) => void);
      if (target?.type === 'collection') {
        playersOnNext = onNext;
      } else {
        rootOnNext = onNext;
      }
      return vi.fn();
    });

    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({ exists: () => true, data: () => structuredClone(roomDoc) }),
          update: vi.fn(),
          set: vi.fn(),
        }),
    );

    useRoomStore.setState({ playerId: 'player-1', isOnline: true });
    const joined = await useRoomStore.getState().joinRoom(roomCode, 'Live Ash');
    expect(joined).toBe(true);

    // Hydrate from server root + /players snapshots
    rootOnNext!({
      exists: () => true,
      data: () => structuredClone(roomDoc),
      metadata: { fromCache: false, hasPendingWrites: false },
    });
    playersOnNext!({
      docs: Object.entries(roomDoc.players).map(([id, entry]) => ({
        id,
        data: () => structuredClone(entry),
      })),
      metadata: { fromCache: false, hasPendingWrites: false },
    });
    expect(useRoomStore.getState().status).toBe('connected');
    expect(useGameStore.getState().trainer.name).toBe('Live Ash');

    // Post-restore server snapshots omit player-1 from both root and /players
    const restoredDoc = structuredClone(roomDoc);
    delete restoredDoc.players['player-1'];
    rootOnNext!({
      exists: () => true,
      data: () => restoredDoc,
      metadata: { fromCache: false, hasPendingWrites: false },
    });
    playersOnNext!({
      docs: [
        {
          id: 'host-1',
          data: () => structuredClone(restoredDoc.players['host-1']),
        },
      ],
      metadata: { fromCache: false, hasPendingWrites: false },
    });

    // Removed player exits cleanly to their preserved local save
    expect(useRoomStore.getState().status).toBe('error');
    expect(useRoomStore.getState().roomCode).toBeNull();
    expect(useRoomStore.getState().roomDoc).toBeNull();
    expect(useGameStore.getState().trainer.name).toBe('Local Save Trainer');
    expect(useGameStore.getState().trainer.money).toBe(999);
  });
});

describe('useRoomStore /players subcollection listener error recovery', () => {
  let rootHandlers: SnapshotHandlers[];
  let playersHandlers: SnapshotHandlers[];
  let intentHandlers: SnapshotHandlers[];
  let masterPrivateHandlers: SnapshotHandlers[];

  function makePlayersQuerySnapshot(
    players: Record<string, unknown>,
    metadata: { fromCache: boolean; hasPendingWrites: boolean },
  ) {
    return {
      docs: Object.entries(players).map(([id, data]) => ({
        id,
        data: () => structuredClone(data),
      })),
      metadata,
    };
  }

  beforeEach(async () => {
    vi.useFakeTimers();
    rootHandlers = [];
    playersHandlers = [];
    intentHandlers = [];
    masterPrivateHandlers = [];
    firestoreMocks.runTransaction.mockReset();
    firestoreMocks.updateDoc.mockReset();
    firestoreMocks.updateDoc.mockResolvedValue(undefined);
    firestoreMocks.setDoc.mockReset();
    firestoreMocks.setDoc.mockResolvedValue(undefined);
    firestoreMocks.onSnapshot.mockReset();
    firestoreMocks.onSnapshot.mockImplementation((...args: unknown[]) => {
      const ref = args[0] as { type?: string; path?: string } | null;
      const onNext =
        typeof args[1] === 'function'
          ? (args[1] as (snap: unknown) => void)
          : (args[2] as (snap: unknown) => void);
      const onError =
        typeof args[1] === 'function'
          ? (args[2] as (err: unknown) => void)
          : (args[3] as (err: unknown) => void);
      const unsubscribe = vi.fn();

      if (ref?.type === 'collection' && ref.path?.endsWith('/players')) {
        playersHandlers.push({ onNext, onError, unsubscribe });
      } else if (ref?.type === 'query') {
        intentHandlers.push({ onNext, onError, unsubscribe });
      } else if (
        ref?.type === 'document' &&
        ref.path?.includes('/masterPrivate/')
      ) {
        masterPrivateHandlers.push({ onNext, onError, unsubscribe });
      } else if (
        ref?.type === 'document' &&
        !ref.path?.includes('/masterPrivate/')
      ) {
        rootHandlers.push({ onNext, onError, unsubscribe });
      }

      return unsubscribe;
    });

    authMocks.authInstance.currentUser = { uid: 'test-anon-uid' };
    authMocks.signInAnonymously.mockReset();
    authMocks.signInAnonymously.mockImplementation(async () => {
      authMocks.authInstance.currentUser = { uid: 'test-anon-uid' };
      return { user: { uid: 'test-anon-uid' } };
    });

    await useRoomStore.getState().leaveRoom();
    useGameStore.getState().resetLocalSession();
    useRoomStore.setState({
      playerId: 'player-1',
      savedRoomCode: null,
      savedRole: null,
      status: 'disconnected',
      roomCode: null,
      role: null,
      roomDoc: null,
      isFromCache: false,
      isOnline: true,
      hasHydratedRemoteSelf: false,
      hostAuthMismatch: false,
      errorMessage: null,
      pendingNameConflict: null,
    });
  });

  afterEach(async () => {
    await useRoomStore.getState().leaveRoom();
    vi.useRealTimers();
  });

  async function joinRoomForPlayersTest(roomCode: string, playerId = 'player-1') {
    const doc = makeRoomDoc(roomCode, playerId);
    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({
            exists: () => true,
            data: () => structuredClone(doc),
          }),
          update: vi.fn(),
          set: vi.fn(),
        }),
    );
    useRoomStore.setState({ playerId, isOnline: true });
    const ok = await useRoomStore.getState().joinRoom(roomCode, 'Ash');
    expect(ok).toBe(true);
    return doc;
  }

  it('recovers from transient /players listener errors while online, preserves local edits, and reconnects', async () => {
    const doc = await joinRoomForPlayersTest('PLRT-8001');
    expect(useRoomStore.getState().status).toBe('connected');
    expect(rootHandlers).toHaveLength(1);
    expect(playersHandlers).toHaveLength(1);

    // Simulate transient /players listener error while root listener stays quiet
    playersHandlers[0].onError({
      code: 'unavailable',
      message: 'Transient players subcollection error',
    });

    expect(useRoomStore.getState().status).toBe('reconnecting');
    expect(useRoomStore.getState().errorMessage).toBeTruthy();
    expect(rootHandlers[0].unsubscribe).toHaveBeenCalledTimes(1);
    expect(playersHandlers[0].unsubscribe).toHaveBeenCalledTimes(1);

    // Local edits made during reconnecting are preserved and not flushed while detached
    useGameStore.setState((state) => ({
      trainer: { ...state.trainer, money: 888 },
    }));
    await vi.advanceTimersByTimeAsync(300);
    expect(firestoreMocks.updateDoc).not.toHaveBeenCalled();

    // Advance past first backoff window (1s + jitter <= 1.25s)
    await vi.advanceTimersByTimeAsync(1500);
    expect(rootHandlers).toHaveLength(2);
    expect(playersHandlers).toHaveLength(2);

    // Deliver fresh server snapshots on both re-attached listeners
    const updatedPlayers = {
      ...doc.players,
      'player-1': {
        ...doc.players['player-1'],
        money: 100,
        trainerName: 'Ash Reconnected',
        lastPatchId: 'patch-players-recovered',
      },
    };
    rootHandlers[1].onNext({
      exists: () => true,
      data: () => ({ ...doc, players: updatedPlayers }),
      metadata: { fromCache: false, hasPendingWrites: false },
    });
    playersHandlers[1].onNext(
      makePlayersQuerySnapshot(updatedPlayers, {
        fromCache: false,
        hasPendingWrites: false,
      }),
    );

    await Promise.resolve();

    expect(useRoomStore.getState().status).toBe('connected');
    expect(useRoomStore.getState().errorMessage).toBeNull();
    expect(useGameStore.getState().trainer.name).toBe('Ash Reconnected');
    expect(useGameStore.getState().trainer.money).toBe(888);
    expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(1);
    const writtenFields = firestoreMocks.updateDoc.mock.calls[0][1] as Record<
      string,
      unknown
    >;
    expect(writtenFields['money']).toBe(888);
  });

  it('exits live session and restores local save on unrecoverable permission-denied /players error', async () => {
    useGameStore.setState((state) => ({
      trainer: {
        ...state.trainer,
        name: 'Offline Local Trainer',
        money: 620,
      },
    }));

    await joinRoomForPlayersTest('PLPM-8002');
    expect(useGameStore.getState().liveBackup).not.toBeNull();
    expect(rootHandlers).toHaveLength(1);
    expect(playersHandlers).toHaveLength(1);

    playersHandlers[0].onError({
      code: 'permission-denied',
      message: 'Missing or insufficient permissions on players subcollection.',
    });

    const roomState = useRoomStore.getState();
    expect(roomState.status).toBe('error');
    expect(roomState.roomCode).toBeNull();
    expect(roomState.role).toBeNull();
    expect(roomState.roomDoc).toBeNull();
    expect(roomState.isFromCache).toBe(false);
    expect(roomState.pendingNameConflict).toBeNull();
    expect(roomState.errorMessage).toBeTruthy();
    expect(rootHandlers[0].unsubscribe).toHaveBeenCalledTimes(1);
    expect(playersHandlers[0].unsubscribe).toHaveBeenCalledTimes(1);

    // Local save is restored and liveBackup cleared
    expect(useGameStore.getState().liveBackup).toBeNull();
    expect(useGameStore.getState().trainer.name).toBe('Offline Local Trainer');
    expect(useGameStore.getState().trainer.money).toBe(620);

    // Subsequent offline edits persist cleanly
    useGameStore.setState((state) => ({
      trainer: { ...state.trainer, name: 'Offline After Error', money: 910 },
    }));
    const persisted = selectPersistedState(useGameStore.getState());
    expect(persisted.trainer.name).toBe('Offline After Error');
    expect(persisted.trainer.money).toBe(910);

    // No retry timer should fire for unrecoverable errors
    await vi.advanceTimersByTimeAsync(20000);
    expect(rootHandlers).toHaveLength(1);
    expect(playersHandlers).toHaveLength(1);
  });

  it('deduplicates simultaneous root and /players errors without double teardown or extra backoff increments', async () => {
    await joinRoomForPlayersTest('PLDP-8003');
    expect(rootHandlers).toHaveLength(1);
    expect(playersHandlers).toHaveLength(1);

    // Both listeners fire errors on the same disconnect
    rootHandlers[0].onError({
      code: 'unavailable',
      message: 'Root listener disconnected',
    });
    playersHandlers[0].onError({
      code: 'unavailable',
      message: 'Players listener disconnected',
    });

    expect(useRoomStore.getState().status).toBe('reconnecting');
    // Teardown ran exactly once for both listeners
    expect(rootHandlers[0].unsubscribe).toHaveBeenCalledTimes(1);
    expect(playersHandlers[0].unsubscribe).toHaveBeenCalledTimes(1);

    // First retry attempt uses attempt=0 backoff (1s + jitter <= 1.25s).
    // A duplicate scheduleReconnectRetry call would bump attempt=1 (>= 2s) and not fire at 1.5s.
    await vi.advanceTimersByTimeAsync(1500);
    expect(rootHandlers).toHaveLength(2);
    expect(playersHandlers).toHaveLength(2);
  });

  it('recovers Master intent listener attachment after an early /players listener error', async () => {
    authMocks.authInstance.currentUser = { uid: 'host-uid' };
    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({ exists: () => false }),
          set: vi.fn(),
          update: vi.fn(),
        }),
    );
    useRoomStore.setState({ playerId: 'host-1', isOnline: true });

    const created = await useRoomStore.getState().createRoom('Master');
    expect(created).toBe(true);
    const activeCode = useRoomStore.getState().roomCode!;
    expect(activeCode).toBeTruthy();
    const masterDoc = useRoomStore.getState().roomDoc!;
    expect(useRoomStore.getState().role).toBe('master');
    expect(rootHandlers).toHaveLength(1);
    expect(playersHandlers).toHaveLength(1);
    expect(intentHandlers).toHaveLength(0);

    // Master receives root server snapshot, but /players errors before delivering its first snapshot
    rootHandlers[0].onNext({
      exists: () => true,
      data: () => structuredClone(masterDoc),
      metadata: { fromCache: false, hasPendingWrites: false },
    });
    expect(intentHandlers).toHaveLength(0);

    playersHandlers[0].onError({
      code: 'unavailable',
      message: 'Early /players listener failure before hydration',
    });
    expect(useRoomStore.getState().status).toBe('reconnecting');
    expect(rootHandlers[0].unsubscribe).toHaveBeenCalledTimes(1);
    expect(playersHandlers[0].unsubscribe).toHaveBeenCalledTimes(1);
    expect(intentHandlers).toHaveLength(0);

    // Advance past reconnect backoff to re-attach both listeners
    await vi.advanceTimersByTimeAsync(1500);
    expect(rootHandlers).toHaveLength(2);
    expect(playersHandlers).toHaveLength(2);
    expect(useRoomStore.getState().roomCode).toBe(activeCode);

    // Deliver server root and /players snapshots on re-attached listeners
    rootHandlers[1].onNext({
      exists: () => true,
      data: () => structuredClone(masterDoc),
      metadata: { fromCache: false, hasPendingWrites: false },
    });
    playersHandlers[1].onNext(
      makePlayersQuerySnapshot(masterDoc.players, {
        fromCache: false,
        hasPendingWrites: false,
      }),
    );

    expect(useRoomStore.getState().status).toBe('connected');
    expect(intentHandlers).toHaveLength(1);
  });

  async function createMasterRoomForListenerTest() {
    authMocks.authInstance.currentUser = { uid: 'host-uid' };
    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({ exists: () => false }),
          set: vi.fn(),
          update: vi.fn(),
        }),
    );
    useRoomStore.setState({ playerId: 'host-1', isOnline: true });
    const created = await useRoomStore.getState().createRoom('Master');
    expect(created).toBe(true);
    const activeCode = useRoomStore.getState().roomCode!;
    const masterDoc = structuredClone(useRoomStore.getState().roomDoc!);
    masterDoc.mapState = createDefaultRoomMapState(1000);
    masterDoc.mapState.activeMapId = masterDoc.mapState.maps[0].id;
    masterDoc.players['player-1'] = {
      ...masterDoc.players['host-1'],
      playerId: 'player-1',
      authUid: 'uid-player-1',
      trainerName: 'Ash',
      role: 'player',
      money: 100,
      lastPatchId: 'patch-player-1',
    };
    return { activeCode, masterDoc };
  }

  it('recovers from transient masterPrivate listener errors, re-attaches after backoff, and resumes map secrets sync', async () => {
    const { activeCode, masterDoc } = await createMasterRoomForListenerTest();
    const mapId = masterDoc.mapState!.maps[0].id;

    rootHandlers[0].onNext({
      exists: () => true,
      data: () => structuredClone(masterDoc),
      metadata: { fromCache: false, hasPendingWrites: false },
    });
    playersHandlers[0].onNext(
      makePlayersQuerySnapshot(masterDoc.players, {
        fromCache: false,
        hasPendingWrites: false,
      }),
    );

    expect(masterPrivateHandlers).toHaveLength(1);
    expect(intentHandlers).toHaveLength(1);

    // Transient error on masterPrivate listener must trigger full listener recovery
    masterPrivateHandlers[0].onError({
      code: 'unavailable',
      message: 'Transient masterPrivate disconnect',
    });

    expect(useRoomStore.getState().status).toBe('reconnecting');
    expect(useRoomStore.getState().roomCode).toBe(activeCode);
    expect(rootHandlers[0].unsubscribe).toHaveBeenCalledTimes(1);
    expect(playersHandlers[0].unsubscribe).toHaveBeenCalledTimes(1);
    expect(masterPrivateHandlers[0].unsubscribe).toHaveBeenCalledTimes(1);
    expect(intentHandlers[0].unsubscribe).toHaveBeenCalledTimes(1);

    // Advance past reconnect backoff
    await vi.advanceTimersByTimeAsync(1500);
    expect(rootHandlers).toHaveLength(2);
    expect(playersHandlers).toHaveLength(2);

    // Deliver fresh server snapshots on re-attached listeners
    rootHandlers[1].onNext({
      exists: () => true,
      data: () => structuredClone(masterDoc),
      metadata: { fromCache: false, hasPendingWrites: false },
    });
    playersHandlers[1].onNext(
      makePlayersQuerySnapshot(masterDoc.players, {
        fromCache: false,
        hasPendingWrites: false,
      }),
    );

    expect(useRoomStore.getState().status).toBe('connected');
    expect(masterPrivateHandlers).toHaveLength(2);
    expect(intentHandlers).toHaveLength(2);

    // Deliver map secrets on the re-attached masterPrivate listener and verify merge
    masterPrivateHandlers[1].onNext({
      exists: () => true,
      data: () => ({
        scenes: {
          [mapId]: {
            hiddenTokens: {
              'tok-secret-1': {
                id: 'tok-secret-1',
                name: 'Hidden Gengar',
                kind: 'wild',
                x: 3,
                y: 4,
                size: 1,
                hiddenFromPlayers: true,
              },
            },
          },
        },
        updatedAt: 2500,
      }),
      metadata: { fromCache: false, hasPendingWrites: false },
    });

    const activeMap = useRoomStore
      .getState()
      .roomDoc?.mapState?.maps.find((m) => m.id === mapId);
    expect(activeMap?.tokens.some((t) => t.id === 'tok-secret-1')).toBe(true);
  });

  it('recovers from transient Master intent listener errors, clears pending intent state, and resumes draining after reconnect', async () => {
    const { activeCode, masterDoc } = await createMasterRoomForListenerTest();
    const mapId = masterDoc.mapState!.maps[0].id;

    rootHandlers[0].onNext({
      exists: () => true,
      data: () => structuredClone(masterDoc),
      metadata: { fromCache: false, hasPendingWrites: false },
    });
    playersHandlers[0].onNext(
      makePlayersQuerySnapshot(masterDoc.players, {
        fromCache: false,
        hasPendingWrites: false,
      }),
    );

    expect(masterPrivateHandlers).toHaveLength(1);
    expect(intentHandlers).toHaveLength(1);

    // Transient error on intents listener triggers reconnect
    intentHandlers[0].onError({
      code: 'unavailable',
      message: 'Transient intents listener disconnect',
    });

    expect(useRoomStore.getState().status).toBe('reconnecting');
    expect(useRoomStore.getState().roomCode).toBe(activeCode);
    expect(rootHandlers[0].unsubscribe).toHaveBeenCalledTimes(1);
    expect(playersHandlers[0].unsubscribe).toHaveBeenCalledTimes(1);
    expect(masterPrivateHandlers[0].unsubscribe).toHaveBeenCalledTimes(1);
    expect(intentHandlers[0].unsubscribe).toHaveBeenCalledTimes(1);

    // Advance past reconnect backoff
    await vi.advanceTimersByTimeAsync(1500);
    expect(rootHandlers).toHaveLength(2);
    expect(playersHandlers).toHaveLength(2);

    // Re-hydrate root + players snapshots
    rootHandlers[1].onNext({
      exists: () => true,
      data: () => structuredClone(masterDoc),
      metadata: { fromCache: false, hasPendingWrites: false },
    });
    playersHandlers[1].onNext(
      makePlayersQuerySnapshot(masterDoc.players, {
        fromCache: false,
        hasPendingWrites: false,
      }),
    );

    expect(useRoomStore.getState().status).toBe('connected');
    expect(intentHandlers).toHaveLength(2);

    // Deliver a new intent on the re-attached listener and confirm it drains
    let intentApplied = false;
    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) => {
        intentApplied = true;
        return cb({
          get: async (ref: { path?: string }) => {
            if (ref?.path?.endsWith('/players/player-1')) {
              return {
                exists: () => true,
                data: () => structuredClone(masterDoc.players['player-1']),
              };
            }
            return { exists: () => true, data: () => structuredClone(masterDoc) };
          },
          update: vi.fn(),
          set: vi.fn(),
          delete: vi.fn(),
        });
      },
    );

    intentHandlers[1].onNext({
      docs: [
        {
          id: 'int-recovered-1',
          data: () => ({
            id: 'int-recovered-1',
            kind: 'map_ping',
            playerId: 'player-1',
            authUid: 'uid-player-1',
            status: 'pending',
            createdAt: 3000,
            payload: {
              ping: {
                id: 'ping-recovered-1',
                mapId,
                x: 5,
                y: 6,
                senderName: 'Ash',
                color: '#fff',
                createdAt: 3000,
              },
            },
          }),
        },
      ],
    });

    await Promise.resolve();
    await Promise.resolve();
    expect(intentApplied).toBe(true);
  });

  it('deduplicates simultaneous errors across root, /players, masterPrivate, and /intents listeners', async () => {
    const { masterDoc } = await createMasterRoomForListenerTest();

    rootHandlers[0].onNext({
      exists: () => true,
      data: () => structuredClone(masterDoc),
      metadata: { fromCache: false, hasPendingWrites: false },
    });
    playersHandlers[0].onNext(
      makePlayersQuerySnapshot(masterDoc.players, {
        fromCache: false,
        hasPendingWrites: false,
      }),
    );

    expect(masterPrivateHandlers).toHaveLength(1);
    expect(intentHandlers).toHaveLength(1);

    // All 4 listeners fail simultaneously
    masterPrivateHandlers[0].onError({ code: 'unavailable', message: 'masterPrivate down' });
    intentHandlers[0].onError({ code: 'unavailable', message: 'intents down' });
    rootHandlers[0].onError({ code: 'unavailable', message: 'root down' });
    playersHandlers[0].onError({ code: 'unavailable', message: 'players down' });

    expect(useRoomStore.getState().status).toBe('reconnecting');
    expect(rootHandlers[0].unsubscribe).toHaveBeenCalledTimes(1);
    expect(playersHandlers[0].unsubscribe).toHaveBeenCalledTimes(1);
    expect(masterPrivateHandlers[0].unsubscribe).toHaveBeenCalledTimes(1);
    expect(intentHandlers[0].unsubscribe).toHaveBeenCalledTimes(1);

    // Only a single retry was scheduled at attempt=0 backoff (<= 1.25s)
    await vi.advanceTimersByTimeAsync(1500);
    expect(rootHandlers).toHaveLength(2);
    expect(playersHandlers).toHaveLength(2);
  });

  it('exits live session and restores local save on non-mismatch permission-denied from Master listeners', async () => {
    useGameStore.setState((state) => ({
      trainer: {
        ...state.trainer,
        name: 'Offline Master Save',
        money: 777,
      },
    }));

    const { masterDoc } = await createMasterRoomForListenerTest();
    expect(useGameStore.getState().liveBackup).not.toBeNull();

    rootHandlers[0].onNext({
      exists: () => true,
      data: () => structuredClone(masterDoc),
      metadata: { fromCache: false, hasPendingWrites: false },
    });
    playersHandlers[0].onNext(
      makePlayersQuerySnapshot(masterDoc.players, {
        fromCache: false,
        hasPendingWrites: false,
      }),
    );

    expect(useRoomStore.getState().hostAuthMismatch).toBe(false);
    expect(masterPrivateHandlers).toHaveLength(1);
    expect(intentHandlers).toHaveLength(1);

    intentHandlers[0].onError({
      code: 'permission-denied',
      message: 'Insufficient permissions on intents.',
    });

    const roomState = useRoomStore.getState();
    expect(roomState.status).toBe('error');
    expect(roomState.roomCode).toBeNull();
    expect(roomState.role).toBeNull();
    expect(roomState.roomDoc).toBeNull();
    expect(roomState.errorMessage).toBeTruthy();
    expect(rootHandlers[0].unsubscribe).toHaveBeenCalledTimes(1);
    expect(playersHandlers[0].unsubscribe).toHaveBeenCalledTimes(1);
    expect(masterPrivateHandlers[0].unsubscribe).toHaveBeenCalledTimes(1);
    expect(intentHandlers[0].unsubscribe).toHaveBeenCalledTimes(1);

    expect(useGameStore.getState().liveBackup).toBeNull();
    expect(useGameStore.getState().trainer.name).toBe('Offline Master Save');
    expect(useGameStore.getState().trainer.money).toBe(777);

    // No retry should fire on unrecoverable error
    await vi.advanceTimersByTimeAsync(20000);
    expect(rootHandlers).toHaveLength(1);
    expect(playersHandlers).toHaveLength(1);
  });

  it('skips Master listeners when hostAuthMismatch is true and preserves session on permission-denied for backup export', async () => {
    // Case A: Reconnecting as Master with a mismatched auth UID skips Master-only listeners
    const mismatchedDoc = makeRoomDoc('MISM-9001', 'player-1', 'Ash');
    mismatchedDoc.masterUid = 'original-host-uid';
    authMocks.authInstance.currentUser = { uid: 'new-browser-uid' };

    useRoomStore.setState({
      playerId: 'host-1',
      savedRoomCode: 'MISM-9001',
      savedRole: 'master',
      isOnline: false,
    });
    await useRoomStore.getState().reconnectSavedRoom();
    useRoomStore.setState({ isOnline: true });
    expect(rootHandlers).toHaveLength(1);
    expect(playersHandlers).toHaveLength(1);

    rootHandlers[0].onNext({
      exists: () => true,
      data: () => structuredClone(mismatchedDoc),
      metadata: { fromCache: false, hasPendingWrites: false },
    });
    playersHandlers[0].onNext(
      makePlayersQuerySnapshot(mismatchedDoc.players, {
        fromCache: false,
        hasPendingWrites: false,
      }),
    );

    expect(useRoomStore.getState().status).toBe('connected');
    expect(useRoomStore.getState().role).toBe('master');
    expect(useRoomStore.getState().hostAuthMismatch).toBe(true);
    expect(masterPrivateHandlers).toHaveLength(0);
    expect(intentHandlers).toHaveLength(0);

    // Case B: If Master listeners were already attached and hostAuthMismatch occurs,
    // permission-denied clears only the Master listeners and keeps the room open for backup export
    await useRoomStore.getState().leaveRoom();
    rootHandlers = [];
    playersHandlers = [];
    intentHandlers = [];
    masterPrivateHandlers = [];

    const { activeCode, masterDoc } = await createMasterRoomForListenerTest();
    rootHandlers[0].onNext({
      exists: () => true,
      data: () => structuredClone(masterDoc),
      metadata: { fromCache: false, hasPendingWrites: false },
    });
    playersHandlers[0].onNext(
      makePlayersQuerySnapshot(masterDoc.players, {
        fromCache: false,
        hasPendingWrites: false,
      }),
    );
    expect(masterPrivateHandlers).toHaveLength(1);
    expect(intentHandlers).toHaveLength(1);

    // Simulate auth UID mismatch after attachment
    authMocks.authInstance.currentUser = { uid: 'rotated-browser-uid' };
    masterPrivateHandlers[0].onError({
      code: 'permission-denied',
      message: 'Missing permissions on masterPrivate',
    });
    intentHandlers[0].onError({
      code: 'permission-denied',
      message: 'Missing permissions on intents',
    });

    const preservedState = useRoomStore.getState();
    expect(preservedState.status).toBe('connected');
    expect(preservedState.roomCode).toBe(activeCode);
    expect(preservedState.roomDoc).not.toBeNull();
    expect(preservedState.hostAuthMismatch).toBe(true);
    expect(masterPrivateHandlers[0].unsubscribe).toHaveBeenCalledTimes(1);
    expect(intentHandlers[0].unsubscribe).toHaveBeenCalledTimes(1);
    expect(rootHandlers[0].unsubscribe).not.toHaveBeenCalled();
    expect(playersHandlers[0].unsubscribe).not.toHaveBeenCalled();
  });

  it('unsubscribes Master intents and mapSecrets listeners and clears pending intent state on role loss', async () => {
    const { masterDoc } = await createMasterRoomForListenerTest();
    const mapId = masterDoc.mapState!.maps[0].id;

    rootHandlers[0].onNext({
      exists: () => true,
      data: () => structuredClone(masterDoc),
      metadata: { fromCache: false, hasPendingWrites: false },
    });
    playersHandlers[0].onNext(
      makePlayersQuerySnapshot(masterDoc.players, {
        fromCache: false,
        hasPendingWrites: false,
      }),
    );

    expect(useRoomStore.getState().role).toBe('master');
    expect(masterPrivateHandlers).toHaveLength(1);
    expect(intentHandlers).toHaveLength(1);

    // Role loss: another player becomes host and host-1 becomes a regular player
    const demotedDoc = structuredClone(masterDoc);
    demotedDoc.hostId = 'player-1';
    demotedDoc.masterUid = 'uid-player-1';
    demotedDoc.players['host-1'].role = 'player';
    demotedDoc.players['player-1'].role = 'master';

    rootHandlers[0].onNext({
      exists: () => true,
      data: () => demotedDoc,
      metadata: { fromCache: false, hasPendingWrites: false },
    });
    playersHandlers[0].onNext(
      makePlayersQuerySnapshot(demotedDoc.players, {
        fromCache: false,
        hasPendingWrites: false,
      }),
    );

    expect(useRoomStore.getState().role).toBe('player');
    expect(masterPrivateHandlers[0].unsubscribe).toHaveBeenCalledTimes(1);
    expect(intentHandlers[0].unsubscribe).toHaveBeenCalledTimes(1);
    expect(masterPrivateHandlers).toHaveLength(1);
    expect(intentHandlers).toHaveLength(1);

    // Stale intent delivery after role loss must not execute transactions
    const txCallsBefore = firestoreMocks.runTransaction.mock.calls.length;
    intentHandlers[0].onNext({
      docs: [
        {
          id: 'int-after-demotion',
          data: () => ({
            id: 'int-after-demotion',
            kind: 'map_ping',
            playerId: 'player-1',
            authUid: 'uid-player-1',
            status: 'pending',
            createdAt: 4000,
            payload: {
              ping: {
                id: 'ping-after-demotion',
                mapId,
                x: 1,
                y: 1,
                senderName: 'Ash',
                color: '#fff',
                createdAt: 4000,
              },
            },
          }),
        },
      ],
    });
    await Promise.resolve();
    await Promise.resolve();
    expect(firestoreMocks.runTransaction.mock.calls.length).toBe(txCallsBefore);
  });
});



