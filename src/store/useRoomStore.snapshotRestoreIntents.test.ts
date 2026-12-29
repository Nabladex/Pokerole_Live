import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const firestoreMocks = vi.hoisted(() => ({
  runTransaction: vi.fn(),
  updateDoc: vi.fn(),
  setDoc: vi.fn(async (..._args: unknown[]) => undefined),
  deleteDoc: vi.fn(async (..._args: unknown[]) => undefined),
  getDocs: vi.fn(async (..._args: unknown[]) => ({ docs: [] as unknown[] })),
  onSnapshot: vi.fn(),
  writeBatch: vi.fn(),
}));

const authMocks = vi.hoisted(() => ({
  authInstance: {
    currentUser: { uid: 'host-uid' } as { uid: string } | null,
  },
  signInAnonymously: vi.fn(async () => {
    authMocks.authInstance.currentUser = { uid: 'host-uid' };
    return { user: { uid: 'host-uid' } };
  }),
}));

vi.mock('firebase/firestore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('firebase/firestore')>();
  return {
    ...actual,
    runTransaction: firestoreMocks.runTransaction,
    updateDoc: firestoreMocks.updateDoc,
    setDoc: firestoreMocks.setDoc,
    deleteDoc: firestoreMocks.deleteDoc,
    getDocs: firestoreMocks.getDocs,
    onSnapshot: firestoreMocks.onSnapshot,
    writeBatch: firestoreMocks.writeBatch,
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
import type { RoomDocument } from '../services/roomHelpers/shared';
import { buildFreshRoomDocument } from '../services/roomService';
import { useRoomStore } from './useRoomStore';

function getRefPath(ref: unknown): string {
  if (!ref || typeof ref !== 'object') return '';
  const direct = (ref as { path?: unknown }).path;
  if (typeof direct === 'string') return direct;
  const queryPath = (
    ref as { _query?: { path?: { segments?: string[] } } }
  )._query?.path?.segments;
  if (Array.isArray(queryPath)) return queryPath.join('/');
  return '';
}

function makeRoomDoc(roomCode: string): RoomDocument {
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
  doc.players['player-1'] = {
    ...doc.players['host-1'],
    playerId: 'player-1',
    authUid: 'uid-player-1',
    trainerName: 'Ash',
    role: 'player',
    money: 100,
    lastPatchId: 'patch-player-init',
  };
  doc.mapState = createDefaultRoomMapState(1000);
  doc.mapState.activeMapId = doc.mapState.maps[0].id;
  return doc;
}

function makePingIntentDoc(
  id: string,
  mapId: string,
  createdAt: number,
  x = 1,
) {
  return {
    id,
    data: () => ({
      id,
      kind: 'map_ping',
      playerId: 'player-1',
      authUid: 'uid-player-1',
      status: 'pending',
      createdAt,
      payload: {
        ping: {
          id: `ping-${id}`,
          mapId,
          x,
          y: 1,
          senderName: 'Ash',
          color: '#fff',
          createdAt,
        },
      },
    }),
  };
}

function makeSnapshotJson(roomCode: string, roomDoc: RoomDocument): string {
  return JSON.stringify({
    format: 'pokerole-live-room-snapshot',
    version: '3.0',
    exportedAt: 5000,
    sourceRoomCode: roomCode,
    roomData: {
      defenseMode: 'videogame',
      weather: 'none',
      wildRoster: [],
      campaignJournal: {
        pinnedSummary: '',
        objectives: [],
        entries: [],
        updatedAt: 5000,
      },
      extendedCheck: null,
      activeContest: null,
      combatLog: [],
      mapState: roomDoc.mapState,
      players: {
        'host-1': { ...roomDoc.players['host-1'], trainerName: 'Master Restored' },
        'player-1': {
          ...roomDoc.players['player-1'],
          trainerName: 'Ash Restored',
          money: 50,
        },
      },
    },
  });
}

async function flushMicrotasks(ticks = 6): Promise<void> {
  for (let i = 0; i < ticks; i += 1) {
    await Promise.resolve();
  }
}

describe('useRoomStore.restoreRoomFromSnapshot — intent cutoff and queue re-sync', () => {
  let batchDeletedPaths: string[];
  let committedBatchSizes: number[];

  beforeEach(async () => {
    vi.clearAllMocks();
    batchDeletedPaths = [];
    committedBatchSizes = [];
    authMocks.authInstance.currentUser = { uid: 'host-uid' };
    firestoreMocks.getDocs.mockResolvedValue({ docs: [] });
    firestoreMocks.deleteDoc.mockResolvedValue(undefined);
    firestoreMocks.setDoc.mockResolvedValue(undefined);
    firestoreMocks.updateDoc.mockResolvedValue(undefined);
    firestoreMocks.writeBatch.mockImplementation(() => {
      const queuedPaths: string[] = [];
      return {
        delete: vi.fn((ref: unknown) => {
          queuedPaths.push(getRefPath(ref));
        }),
        commit: vi.fn(async () => {
          committedBatchSizes.push(queuedPaths.length);
          batchDeletedPaths.push(...queuedPaths);
        }),
      };
    });
    await useRoomStore.getState().leaveRoom();
  });

  afterEach(async () => {
    await useRoomStore.getState().leaveRoom();
  });

  async function joinMasterWithListeners(roomCode: string, roomDoc: RoomDocument) {
    let rootOnNext: ((snap: unknown) => void) | null = null;
    let playersOnNext: ((snap: unknown) => void) | null = null;
    let intentsOnNext: ((snap: unknown) => void) | null = null;

    firestoreMocks.onSnapshot.mockImplementation((...args: unknown[]) => {
      const target = args[0] as { type?: string; path?: string };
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

    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({
            exists: () => true,
            data: () => structuredClone(roomDoc),
          }),
          update: vi.fn(),
          set: vi.fn(),
        }),
    );

    useRoomStore.setState({ playerId: 'host-1', isOnline: true });
    const joined = await useRoomStore.getState().joinRoom(roomCode, 'Master');
    expect(joined).toBe(true);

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
    return { intentsOnNext: intentsOnNext! };
  }

  it('discards and deletes surviving pre-restore intents observed before commit (even with future-skewed timestamps) so they never replay on restored state', async () => {
    const roomCode = 'SYNC-8001';
    const roomDoc = makeRoomDoc(roomCode);
    const mapId = roomDoc.mapState!.maps[0].id;
    const { intentsOnNext } = await joinMasterWithListeners(roomCode, roomDoc);

    // Hold an initial intent in-flight so restore waits for it
    let releaseFirstIntent!: () => void;
    const firstIntentStarted = new Promise<void>((resolve) => {
      firestoreMocks.runTransaction.mockImplementationOnce(
        async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) => {
          resolve();
          await new Promise<void>((r) => {
            releaseFirstIntent = r;
          });
          return cb({
            get: async () => ({
              exists: () => true,
              data: () => structuredClone(roomDoc),
            }),
            update: vi.fn(),
            set: vi.fn(),
            delete: vi.fn(),
          });
        },
      );
    });

    intentsOnNext({
      docs: [makePingIntentDoc('int-pre-1', mapId, 2000, 1)],
    });
    await firstIntentStarted;

    // During restore, fetchRoomPendingIntentIds only sees int-pre-1 (simulating
    // int-pre-skewed arriving in Firestore after fetchRoomPendingIntentIds ran)
    firestoreMocks.getDocs.mockImplementation(async (ref: unknown) => {
      if (getRefPath(ref) === `rooms/${roomCode}/intents`) {
        return { docs: [makePingIntentDoc('int-pre-1', mapId, 2000, 1)] };
      }
      return { docs: [] };
    });

    const txDeletedPaths: string[] = [];
    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({
            exists: () => true,
            data: () => structuredClone(roomDoc),
          }),
          set: vi.fn(),
          update: vi.fn(),
          delete: (ref: unknown) => {
            txDeletedPaths.push(getRefPath(ref));
          },
        }),
    );

    const restorePromise = useRoomStore
      .getState()
      .restoreRoomFromSnapshot(makeSnapshotJson(roomCode, roomDoc));
    await flushMicrotasks();

    // Deliver a pre-restore intent with a client clock skewed +1 hour into the future
    const futureSkewedTs = Date.now() + 3_600_000;
    intentsOnNext({
      docs: [
        makePingIntentDoc('int-pre-1', mapId, 2000, 1),
        makePingIntentDoc('int-pre-skewed', mapId, futureSkewedTs, 2),
      ],
    });

    releaseFirstIntent();
    const res = await restorePromise;
    expect(res.ok).toBe(true);
    await flushMicrotasks();

    // int-pre-1 was deleted atomically inside runTransaction
    expect(txDeletedPaths).toContain(`rooms/${roomCode}/intents/int-pre-1`);

    // int-pre-skewed survived the transaction, so runtime must delete it via batched writes
    expect(batchDeletedPaths).toContain(`rooms/${roomCode}/intents/int-pre-skewed`);
    // int-pre-1 was already deleted by tx, so no redundant batch delete needed
    expect(batchDeletedPaths).not.toContain(`rooms/${roomCode}/intents/int-pre-1`);
    expect(firestoreMocks.deleteDoc).not.toHaveBeenCalled();

    // Neither pre-restore intent replayed on restored state (only join + int-pre-1 + restore = 3)
    expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(3);

    // Even if Firestore briefly re-emits int-pre-skewed before deleteDoc settles, it is ignored
    intentsOnNext({
      docs: [makePingIntentDoc('int-pre-skewed', mapId, futureSkewedTs, 2)],
    });
    await flushMicrotasks();
    expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(3);
  });

  it('preserves and drains post-restore intents arriving after commit (including during post-commit asset cleanup)', async () => {
    const roomCode = 'SYNC-8002';
    const roomDoc = makeRoomDoc(roomCode);
    const mapId = roomDoc.mapState!.maps[0].id;
    const { intentsOnNext } = await joinMasterWithListeners(roomCode, roomDoc);

    // Existing orphaned map asset so restoreRoomFromSnapshotTransaction awaits deleteRoomMapAsset post-commit
    firestoreMocks.getDocs.mockImplementation(async (ref: unknown) => {
      if (getRefPath(ref) === `rooms/${roomCode}/mapAssets`) {
        return {
          docs: [{ id: 'asset-orphan-old', data: () => ({ assetId: 'asset-orphan-old' }) }],
        };
      }
      return { docs: [] };
    });

    let releaseOrphanAssetDelete!: () => void;
    const orphanAssetDeleteStarted = new Promise<void>((resolve) => {
      firestoreMocks.deleteDoc.mockImplementation(async (ref: unknown) => {
        if (getRefPath(ref) === `rooms/${roomCode}/mapAssets/asset-orphan-old`) {
          resolve();
          await new Promise<void>((r) => {
            releaseOrphanAssetDelete = r;
          });
        }
      });
    });

    // Restore transaction commits
    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({
            exists: () => true,
            data: () => structuredClone(roomDoc),
          }),
          set: vi.fn(),
          update: vi.fn(),
          delete: vi.fn(),
        }),
    );

    const restorePromise = useRoomStore
      .getState()
      .restoreRoomFromSnapshot(makeSnapshotJson(roomCode, roomDoc));

    // Wait until transaction has committed and post-commit orphaned asset cleanup is paused
    await orphanAssetDeleteStarted;

    // A post-restore intent arrives while restore is still finishing post-commit cleanup
    // (even with a past-skewed client timestamp createdAt: 1, it must NOT be discarded)
    const appliedIntentIds: string[] = [];
    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) => {
        return cb({
          get: async (ref: unknown) => {
            const path = getRefPath(ref);
            if (path.endsWith('/intents/int-post-after-commit')) {
              return {
                exists: () => true,
                data: () => ({ status: 'pending' }),
              };
            }
            if (path.endsWith('/players/player-1')) {
              return {
                exists: () => true,
                data: () => structuredClone(roomDoc.players['player-1']),
              };
            }
            return { exists: () => true, data: () => structuredClone(roomDoc) };
          },
          update: vi.fn(),
          set: vi.fn(),
          delete: (ref: unknown) => {
            const path = getRefPath(ref);
            const match = path.match(/\/intents\/([^/]+)$/);
            if (match) appliedIntentIds.push(match[1]);
          },
        });
      },
    );

    intentsOnNext({
      docs: [makePingIntentDoc('int-post-after-commit', mapId, 1, 5)],
    });
    await flushMicrotasks();

    // Must NOT drain while restore is still active
    expect(appliedIntentIds).toEqual([]);

    // Finish post-commit cleanup so restore completes and reconciles buffered post-restore intent
    releaseOrphanAssetDelete();
    const res = await restorePromise;
    expect(res.ok).toBe(true);

    // Post-restore intent must have drained automatically without a new Firestore event
    await vi.waitFor(() => {
      expect(appliedIntentIds).toEqual(['int-post-after-commit']);
    });
  });

  it('recovers and drains buffered pending intents after an aborted restore transaction', async () => {
    const roomCode = 'SYNC-8003';
    const roomDoc = makeRoomDoc(roomCode);
    const mapId = roomDoc.mapState!.maps[0].id;
    const { intentsOnNext } = await joinMasterWithListeners(roomCode, roomDoc);

    // Restore transaction aborts (room not found / size limit)
    let releaseAbortTx!: () => void;
    const abortTxStarted = new Promise<void>((resolve) => {
      firestoreMocks.runTransaction.mockImplementationOnce(
        async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) => {
          resolve();
          await new Promise<void>((r) => {
            releaseAbortTx = r;
          });
          return cb({
            get: async () => ({ exists: () => false, data: () => undefined }),
            set: vi.fn(),
            update: vi.fn(),
            delete: vi.fn(),
          });
        },
      );
    });

    const restorePromise = useRoomStore
      .getState()
      .restoreRoomFromSnapshot(makeSnapshotJson(roomCode, roomDoc));
    await abortTxStarted;

    // Two pending intents arrive while the doomed restore is running
    intentsOnNext({
      docs: [
        makePingIntentDoc('int-recover-1', mapId, 3001, 1),
        makePingIntentDoc('int-recover-2', mapId, 3002, 2),
      ],
    });
    await flushMicrotasks();

    const drainedIntentIds: string[] = [];
    const mockApplyIntentTx = async (
      _db: unknown,
      cb: (tx: unknown) => Promise<unknown>,
    ) =>
      cb({
        get: async (ref: unknown) => {
          const path = getRefPath(ref);
          if (path.includes('/intents/')) {
            return { exists: () => true, data: () => ({ status: 'pending' }) };
          }
          if (path.endsWith('/players/player-1')) {
            return {
              exists: () => true,
              data: () => structuredClone(roomDoc.players['player-1']),
            };
          }
          return { exists: () => true, data: () => structuredClone(roomDoc) };
        },
        update: vi.fn(),
        set: vi.fn(),
        delete: (ref: unknown) => {
          const match = getRefPath(ref).match(/\/intents\/([^/]+)$/);
          if (match) drainedIntentIds.push(match[1]);
        },
      });
    firestoreMocks.runTransaction
      .mockImplementationOnce(mockApplyIntentTx)
      .mockImplementationOnce(mockApplyIntentTx);

    releaseAbortTx();
    const res = await restorePromise;
    expect(res.ok).toBe(false);

    // Neither intent was deleted as stale; both were recovered and drained automatically
    expect(firestoreMocks.deleteDoc).not.toHaveBeenCalled();
    expect(batchDeletedPaths).toEqual([]);
    await vi.waitFor(() => {
      expect(drainedIntentIds).toEqual(['int-recover-1', 'int-recover-2']);
    });
  });

  it('recovers and drains pending intents via one-shot fetch fallback when restore throws and no snapshot arrived during restore', async () => {
    const roomCode = 'SYNC-8004';
    const roomDoc = makeRoomDoc(roomCode);
    const mapId = roomDoc.mapState!.maps[0].id;
    const { intentsOnNext } = await joinMasterWithListeners(roomCode, roomDoc);

    // Queue an intent before restore, hold its tx in flight, plus a second queued intent
    let releaseFirstIntent!: () => void;
    const firstIntentStarted = new Promise<void>((resolve) => {
      firestoreMocks.runTransaction.mockImplementationOnce(
        async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) => {
          resolve();
          await new Promise<void>((r) => {
            releaseFirstIntent = r;
          });
          return cb({
            get: async () => ({
              exists: () => true,
              data: () => structuredClone(roomDoc),
            }),
            update: vi.fn(),
            set: vi.fn(),
            delete: vi.fn(),
          });
        },
      );
    });

    intentsOnNext({
      docs: [
        makePingIntentDoc('int-inflight-1', mapId, 4001, 1),
        makePingIntentDoc('int-stranded-2', mapId, 4002, 2),
      ],
    });
    await firstIntentStarted;

    // Firestore still has int-stranded-2 pending; restore transaction throws a network error
    firestoreMocks.getDocs.mockImplementation(async (ref: unknown) => {
      if (getRefPath(ref) === `rooms/${roomCode}/intents`) {
        return {
          docs: [makePingIntentDoc('int-stranded-2', mapId, 4002, 2)],
        };
      }
      return { docs: [] };
    });

    const drainedIntentIds: string[] = [];
    firestoreMocks.runTransaction
      .mockRejectedValueOnce(new Error('Network unavailable'))
      .mockImplementationOnce(
        async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
          cb({
            get: async (ref: unknown) => {
              const path = getRefPath(ref);
              if (path.includes('/intents/')) {
                return { exists: () => true, data: () => ({ status: 'pending' }) };
              }
              if (path.endsWith('/players/player-1')) {
                return {
                  exists: () => true,
                  data: () => structuredClone(roomDoc.players['player-1']),
                };
              }
              return { exists: () => true, data: () => structuredClone(roomDoc) };
            },
            update: vi.fn(),
            set: vi.fn(),
            delete: (ref: unknown) => {
              const match = getRefPath(ref).match(/\/intents\/([^/]+)$/);
              if (match) drainedIntentIds.push(match[1]);
            },
          }),
      );

    const restorePromise = useRoomStore
      .getState()
      .restoreRoomFromSnapshot(makeSnapshotJson(roomCode, roomDoc));

    // Release in-flight intent so restore runs and fails; do NOT emit any intentsOnNext during restore
    releaseFirstIntent();
    const res = await restorePromise;
    expect(res.ok).toBe(false);

    // One-shot fetch fallback must have recovered and drained int-stranded-2 automatically
    await vi.waitFor(() => {
      expect(drainedIntentIds).toEqual(['int-stranded-2']);
    });
  });

  it('skips stale post-cleanup reconciliation when a newer /intents snapshot arrives during deleteRoomIntentDoc cleanup so post-restore intents drain without stalling', async () => {
    const roomCode = 'SYNC-8005';
    const roomDoc = makeRoomDoc(roomCode);
    const mapId = roomDoc.mapState!.maps[0].id;
    const { intentsOnNext } = await joinMasterWithListeners(roomCode, roomDoc);

    // Hold an initial pre-restore intent in-flight so restore waits for it
    let releaseFirstIntent!: () => void;
    const firstIntentStarted = new Promise<void>((resolve) => {
      firestoreMocks.runTransaction.mockImplementationOnce(
        async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) => {
          resolve();
          await new Promise<void>((r) => {
            releaseFirstIntent = r;
          });
          return cb({
            get: async () => ({
              exists: () => true,
              data: () => structuredClone(roomDoc),
            }),
            update: vi.fn(),
            set: vi.fn(),
            delete: vi.fn(),
          });
        },
      );
    });

    intentsOnNext({
      docs: [makePingIntentDoc('int-pre-1', mapId, 2000, 1)],
    });
    await firstIntentStarted;

    // Only int-pre-1 is visible to fetchRoomPendingIntentIds, so int-pre-skewed survives tx
    firestoreMocks.getDocs.mockImplementation(async (ref: unknown) => {
      if (getRefPath(ref) === `rooms/${roomCode}/intents`) {
        return { docs: [makePingIntentDoc('int-pre-1', mapId, 2000, 1)] };
      }
      return { docs: [] };
    });

    // Pause batched stale intent cleanup for the surviving pre-restore intent
    let releaseStaleDelete!: () => void;
    const staleDeleteStarted = new Promise<void>((resolve) => {
      firestoreMocks.writeBatch.mockImplementation(() => {
        const queuedPaths: string[] = [];
        return {
          delete: vi.fn((ref: unknown) => {
            queuedPaths.push(getRefPath(ref));
          }),
          commit: vi.fn(async () => {
            if (queuedPaths.includes(`rooms/${roomCode}/intents/int-pre-skewed`)) {
              resolve();
              await new Promise<void>((r) => {
                releaseStaleDelete = r;
              });
            }
            committedBatchSizes.push(queuedPaths.length);
            batchDeletedPaths.push(...queuedPaths);
          }),
        };
      });
    });

    // Restore transaction commits
    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({
            exists: () => true,
            data: () => structuredClone(roomDoc),
          }),
          set: vi.fn(),
          update: vi.fn(),
          delete: vi.fn(),
        }),
    );

    const restorePromise = useRoomStore
      .getState()
      .restoreRoomFromSnapshot(makeSnapshotJson(roomCode, roomDoc));
    await flushMicrotasks();

    const futureSkewedTs = Date.now() + 3_600_000;
    intentsOnNext({
      docs: [
        makePingIntentDoc('int-pre-1', mapId, 2000, 1),
        makePingIntentDoc('int-pre-skewed', mapId, futureSkewedTs, 2),
      ],
    });

    releaseFirstIntent();
    await staleDeleteStarted;

    // While deleteRoomIntentDoc is paused, emit a newer /intents snapshot containing
    // the still-deleting stale intent plus two fresh post-restore intents.
    // Hold the first post-restore intent in-flight so the second stays queued when cleanup finishes.
    const appliedIntentIds: string[] = [];
    let releasePost1!: () => void;
    const post1Started = new Promise<void>((resolve) => {
      firestoreMocks.runTransaction.mockImplementationOnce(
        async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) => {
          resolve();
          await new Promise<void>((r) => {
            releasePost1 = r;
          });
          return cb({
            get: async (ref: unknown) => {
              const path = getRefPath(ref);
              if (path.includes('/intents/')) {
                return { exists: () => true, data: () => ({ status: 'pending' }) };
              }
              if (path.endsWith('/players/player-1')) {
                return {
                  exists: () => true,
                  data: () => structuredClone(roomDoc.players['player-1']),
                };
              }
              return { exists: () => true, data: () => structuredClone(roomDoc) };
            },
            update: vi.fn(),
            set: vi.fn(),
            delete: (ref: unknown) => {
              const match = getRefPath(ref).match(/\/intents\/([^/]+)$/);
              if (match) appliedIntentIds.push(match[1]);
            },
          });
        },
      );
    });

    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async (ref: unknown) => {
            const path = getRefPath(ref);
            if (path.includes('/intents/')) {
              return { exists: () => true, data: () => ({ status: 'pending' }) };
            }
            if (path.endsWith('/players/player-1')) {
              return {
                exists: () => true,
                data: () => structuredClone(roomDoc.players['player-1']),
              };
            }
            return { exists: () => true, data: () => structuredClone(roomDoc) };
          },
          update: vi.fn(),
          set: vi.fn(),
          delete: (ref: unknown) => {
            const match = getRefPath(ref).match(/\/intents\/([^/]+)$/);
            if (match) appliedIntentIds.push(match[1]);
          },
        }),
    );

    intentsOnNext({
      docs: [
        makePingIntentDoc('int-pre-skewed', mapId, futureSkewedTs, 2),
        makePingIntentDoc('int-post-1', mapId, 6001, 3),
        makePingIntentDoc('int-post-2', mapId, 6002, 4),
      ],
    });
    await post1Started;

    // Finish stale deletion cleanup; stale post-cleanup reconciliation must be skipped
    releaseStaleDelete();
    const res = await restorePromise;
    expect(res.ok).toBe(true);

    // Release int-post-1; int-post-2 must remain queued and drain automatically without another snapshot
    releasePost1();
    await vi.waitFor(() => {
      expect(appliedIntentIds).toEqual(['int-post-1', 'int-post-2']);
    });

    // Surviving pre-restore intent was deleted in a batch and never applied
    expect(batchDeletedPaths).toContain(`rooms/${roomCode}/intents/int-pre-skewed`);
    expect(appliedIntentIds).not.toContain('int-pre-skewed');
  });

  it('preserves retry timer for a retrying post-restore intent when stale pre-restore intent deletion finishes', async () => {
    vi.useFakeTimers();
    try {
      const roomCode = 'SYNC-8006';
      const roomDoc = makeRoomDoc(roomCode);
      const mapId = roomDoc.mapState!.maps[0].id;
      const { intentsOnNext } = await joinMasterWithListeners(roomCode, roomDoc);

      // Hold an initial pre-restore intent in-flight so restore waits for it
      let releaseFirstIntent!: () => void;
      const firstIntentStarted = new Promise<void>((resolve) => {
        firestoreMocks.runTransaction.mockImplementationOnce(
          async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) => {
            resolve();
            await new Promise<void>((r) => {
              releaseFirstIntent = r;
            });
            return cb({
              get: async () => ({
                exists: () => true,
                data: () => structuredClone(roomDoc),
              }),
              update: vi.fn(),
              set: vi.fn(),
              delete: vi.fn(),
            });
          },
        );
      });

      intentsOnNext({
        docs: [makePingIntentDoc('int-pre-1', mapId, 2000, 1)],
      });
      await firstIntentStarted;

      firestoreMocks.getDocs.mockImplementation(async (ref: unknown) => {
        if (getRefPath(ref) === `rooms/${roomCode}/intents`) {
          return { docs: [makePingIntentDoc('int-pre-1', mapId, 2000, 1)] };
        }
        return { docs: [] };
      });

      let releaseStaleDelete!: () => void;
      const staleDeleteStarted = new Promise<void>((resolve) => {
        firestoreMocks.writeBatch.mockImplementation(() => {
          const queuedPaths: string[] = [];
          return {
            delete: vi.fn((ref: unknown) => {
              queuedPaths.push(getRefPath(ref));
            }),
            commit: vi.fn(async () => {
              if (queuedPaths.includes(`rooms/${roomCode}/intents/int-pre-skewed`)) {
                resolve();
                await new Promise<void>((r) => {
                  releaseStaleDelete = r;
                });
              }
              committedBatchSizes.push(queuedPaths.length);
              batchDeletedPaths.push(...queuedPaths);
            }),
          };
        });
      });

      // Restore transaction commits
      firestoreMocks.runTransaction.mockImplementationOnce(
        async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
          cb({
            get: async () => ({
              exists: () => true,
              data: () => structuredClone(roomDoc),
            }),
            set: vi.fn(),
            update: vi.fn(),
            delete: vi.fn(),
          }),
      );

      const restorePromise = useRoomStore
        .getState()
        .restoreRoomFromSnapshot(makeSnapshotJson(roomCode, roomDoc));
      await flushMicrotasks();

      const futureSkewedTs = Date.now() + 3_600_000;
      intentsOnNext({
        docs: [
          makePingIntentDoc('int-pre-1', mapId, 2000, 1),
          makePingIntentDoc('int-pre-skewed', mapId, futureSkewedTs, 2),
        ],
      });

      releaseFirstIntent();
      await staleDeleteStarted;

      // Fresh post-restore intent fails once with a transient error (scheduling a 500ms retry timer),
      // then succeeds on retry.
      const appliedIntentIds: string[] = [];
      let firstAttemptFailed!: () => void;
      const retryScheduled = new Promise<void>((resolve) => {
        firstAttemptFailed = resolve;
      });
      firestoreMocks.runTransaction
        .mockImplementationOnce(async () => {
          firstAttemptFailed();
          throw Object.assign(new Error('Service unavailable'), {
            code: 'unavailable',
          });
        })
        .mockImplementationOnce(
          async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
            cb({
              get: async (ref: unknown) => {
                const path = getRefPath(ref);
                if (path.includes('/intents/')) {
                  return { exists: () => true, data: () => ({ status: 'pending' }) };
                }
                if (path.endsWith('/players/player-1')) {
                  return {
                    exists: () => true,
                    data: () => structuredClone(roomDoc.players['player-1']),
                  };
                }
                return { exists: () => true, data: () => structuredClone(roomDoc) };
              },
              update: vi.fn(),
              set: vi.fn(),
              delete: (ref: unknown) => {
                const match = getRefPath(ref).match(/\/intents\/([^/]+)$/);
                if (match) appliedIntentIds.push(match[1]);
              },
            }),
        );

      intentsOnNext({
        docs: [makePingIntentDoc('int-post-retry', mapId, 7001, 5)],
      });
      await retryScheduled;
      await flushMicrotasks(12);
      expect(appliedIntentIds).toEqual([]);

      // Finish stale deletion cleanup; retry timer must NOT be cleared
      releaseStaleDelete();
      const res = await restorePromise;
      expect(res.ok).toBe(true);

      // Advance fake clock to fire the 500ms retry timer
      await vi.advanceTimersByTimeAsync(500);
      await flushMicrotasks(12);

      expect(appliedIntentIds).toEqual(['int-post-retry']);
    } finally {
      vi.useRealTimers();
    }
  });

  it('marks overflow pre-restore intents (>500) in discardedPreRestoreIntentIds so they never replay on the restored room state', async () => {
    const roomCode = 'SYNC-8007';
    const roomDoc = makeRoomDoc(roomCode);
    const mapId = roomDoc.mapState!.maps[0].id;
    const { intentsOnNext } = await joinMasterWithListeners(roomCode, roomDoc);

    const totalIntents = 540;
    const backlogDocs = Array.from({ length: totalIntents }, (_, idx) =>
      makePingIntentDoc(`int-overflow-${idx}`, mapId, 2000 + idx, 1),
    );
    const overflowIntentId = 'int-overflow-539';

    firestoreMocks.getDocs.mockImplementation(async (ref: unknown) => {
      if (getRefPath(ref) === `rooms/${roomCode}/intents`) {
        return { docs: backlogDocs };
      }
      return { docs: [] };
    });

    const txDeletedPaths: string[] = [];
    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({
            exists: () => true,
            data: () => structuredClone(roomDoc),
          }),
          set: vi.fn(),
          update: vi.fn(),
          delete: (ref: unknown) => {
            txDeletedPaths.push(getRefPath(ref));
          },
        }),
    );

    // Pause overflow batch deletion so an intents snapshot containing an overflow intent arrives while cleanup is still running
    let releaseOverflowBatch!: () => void;
    const overflowBatchStarted = new Promise<void>((resolve) => {
      firestoreMocks.writeBatch.mockImplementation(() => {
        const queuedPaths: string[] = [];
        return {
          delete: vi.fn((ref: unknown) => {
            queuedPaths.push(getRefPath(ref));
          }),
          commit: vi.fn(async () => {
            if (queuedPaths.includes(`rooms/${roomCode}/intents/${overflowIntentId}`)) {
              resolve();
              await new Promise<void>((r) => {
                releaseOverflowBatch = r;
              });
            }
            committedBatchSizes.push(queuedPaths.length);
            batchDeletedPaths.push(...queuedPaths);
          }),
        };
      });
    });

    const restorePromise = useRoomStore
      .getState()
      .restoreRoomFromSnapshot(makeSnapshotJson(roomCode, roomDoc));
    await overflowBatchStarted;

    // Emit a snapshot with an overflow pre-restore intent while overflow batch delete is still in flight
    intentsOnNext({
      docs: [makePingIntentDoc(overflowIntentId, mapId, 2539, 1)],
    });
    await flushMicrotasks();

    releaseOverflowBatch();
    const res = await restorePromise;
    expect(res.ok).toBe(true);
    await flushMicrotasks();

    // Overflow intent was NOT deleted inside runTransaction (capped at 500 writes), but WAS deleted via writeBatch
    expect(txDeletedPaths).not.toContain(
      `rooms/${roomCode}/intents/${overflowIntentId}`,
    );
    expect(batchDeletedPaths).toContain(
      `rooms/${roomCode}/intents/${overflowIntentId}`,
    );

    // Only join (1) + restore (1) = 2 transactions; overflow intent never replayed
    expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(2);

    // Even if Firestore re-emits the overflow intent after restore completes, discardedPreRestoreIntentIds blocks replay
    intentsOnNext({
      docs: [makePingIntentDoc(overflowIntentId, mapId, 2539, 1)],
    });
    await flushMicrotasks();
    expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(2);
  });

  it('batches post-restore cleanup of >500 survivingStaleIds into 500-operation write batches instead of single-doc deleteDoc calls', async () => {
    const roomCode = 'SYNC-8008';
    const roomDoc = makeRoomDoc(roomCode);
    const mapId = roomDoc.mapState!.maps[0].id;
    const { intentsOnNext } = await joinMasterWithListeners(roomCode, roomDoc);

    // Hold an initial intent in-flight so restore waits for it
    let releaseFirstIntent!: () => void;
    const firstIntentStarted = new Promise<void>((resolve) => {
      firestoreMocks.runTransaction.mockImplementationOnce(
        async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) => {
          resolve();
          await new Promise<void>((r) => {
            releaseFirstIntent = r;
          });
          return cb({
            get: async () => ({
              exists: () => true,
              data: () => structuredClone(roomDoc),
            }),
            update: vi.fn(),
            set: vi.fn(),
            delete: vi.fn(),
          });
        },
      );
    });

    intentsOnNext({
      docs: [makePingIntentDoc('int-inflight-0', mapId, 1999, 1)],
    });
    await firstIntentStarted;

    // Restore transaction commits (getDocs returns empty so all 520 observed intents survive tx)
    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({
            exists: () => true,
            data: () => structuredClone(roomDoc),
          }),
          set: vi.fn(),
          update: vi.fn(),
          delete: vi.fn(),
        }),
    );

    const restorePromise = useRoomStore
      .getState()
      .restoreRoomFromSnapshot(makeSnapshotJson(roomCode, roomDoc));
    await flushMicrotasks();

    // Deliver 520 surviving pre-restore intents before restore commits
    const survivingDocs = Array.from({ length: 520 }, (_, idx) =>
      makePingIntentDoc(`int-surviving-${idx}`, mapId, 3000 + idx, 2),
    );
    intentsOnNext({ docs: survivingDocs });

    releaseFirstIntent();
    const res = await restorePromise;
    expect(res.ok).toBe(true);
    await flushMicrotasks();

    // Cleaned up in 2 writeBatch commits (500 + 20) and zero single-doc deleteDoc calls
    expect(firestoreMocks.deleteDoc).not.toHaveBeenCalled();
    expect(committedBatchSizes).toEqual([500, 20]);
    expect(batchDeletedPaths).toHaveLength(520);
    // None of the 520 surviving pre-restore intents replayed (only join + int-inflight-0 + restore = 3)
    expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(3);
  });
});
