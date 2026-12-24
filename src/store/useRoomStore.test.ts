import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const firestoreMocks = vi.hoisted(() => ({
  runTransaction: vi.fn(),
  updateDoc: vi.fn(),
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
    onSnapshot: firestoreMocks.onSnapshot,
  };
});

vi.mock('firebase/auth', async (importOriginal) => {
  const actual = await importOriginal<typeof import('firebase/auth')>();
  return {
    ...actual,
    getAuth: () => authMocks.authInstance,
    signInAnonymously: (...args: unknown[]) =>
      authMocks.signInAnonymously(...(args as [])),
  };
});

import { buildFreshRoomDocument } from '../services/roomService';
import { selectPersistedState, useGameStore } from './useGameStore';
import { useRoomStore } from './useRoomStore';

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
        _ref: unknown,
        _opts: unknown,
        onNext: (snap: unknown) => void,
        onError: (err: unknown) => void,
      ) => {
        const unsubscribe = vi.fn();
        snapshotHandlers.push({ onNext, onError, unsubscribe });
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
    expect(writtenFields['players.player-1.money']).toBe(777);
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
        _ref: unknown,
        _opts: unknown,
        onNext: (snap: unknown) => void,
        onError: (err: unknown) => void,
      ) => {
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
    expect(writtenFields['players.player-1.trainerName']).toBe('Red');
    expect(writtenFields['players.player-1.money']).toBe(1234);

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
