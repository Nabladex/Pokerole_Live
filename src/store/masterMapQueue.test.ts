import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MapToken, RoomMapAssetDocument, RoomMapScene } from '../types';
import type { RoomDocument } from '../services/roomHelpers/shared';

const firestoreMocks = vi.hoisted(() => ({
  runTransaction: vi.fn(),
  updateDoc: vi.fn(),
  setDoc: vi.fn(),
  deleteDoc: vi.fn(),
  getDoc: vi.fn(),
  getDocs: vi.fn(),
  onSnapshot: vi.fn(),
  doc: vi.fn((...args: unknown[]) => ({
    type: 'document',
    path: args.filter((a) => typeof a === 'string').join('/'),
  })),
  collection: vi.fn((...args: unknown[]) => ({
    type: 'collection',
    path: args.filter((a) => typeof a === 'string').join('/'),
  })),
  query: vi.fn((...args: unknown[]) => ({
    type: 'query',
    args,
  })),
}));

const authMocks = vi.hoisted(() => ({
  authInstance: {
    currentUser: { uid: 'uid-master-1' } as { uid: string } | null,
  },
  ensureAuthenticated: vi.fn(
    async () => authMocks.authInstance.currentUser?.uid ?? null,
  ),
}));

vi.mock('firebase/firestore', () => ({
  collection: firestoreMocks.collection,
  deleteDoc: firestoreMocks.deleteDoc,
  doc: firestoreMocks.doc,
  getDoc: firestoreMocks.getDoc,
  getDocs: firestoreMocks.getDocs,
  limit: vi.fn(),
  onSnapshot: firestoreMocks.onSnapshot,
  query: firestoreMocks.query,
  runTransaction: firestoreMocks.runTransaction,
  setDoc: firestoreMocks.setDoc,
  updateDoc: firestoreMocks.updateDoc,
  where: vi.fn(),
}));

vi.mock('../services/firebase', () => ({
  getFirebaseDb: vi.fn(() => ({ __mockDb: true })),
  getFirebaseAuth: vi.fn(() => authMocks.authInstance),
  getCurrentAuthUid: vi.fn(
    () => authMocks.authInstance.currentUser?.uid ?? null,
  ),
  ensureFirebaseAuth: authMocks.ensureAuthenticated,
  getRoomDocRef: vi.fn((code: string) => ({
    type: 'document',
    path: `rooms/${code}`,
  })),
  isFirebaseConfigured: vi.fn(() => true),
}));

import { buildFreshRoomDocument } from '../services/roomService';
import { createDefaultRoomMapState } from '../services/roomHelpers';
import { exportLiveRoomSnapshotJson } from '../services/roomHelpers/scene';
import { patchRoomMapFogCells } from './liveRoomRuntime';
import { useRoomStore } from './useRoomStore';

interface DocRefLike {
  path?: string;
}

interface Deferred<T = void> {
  promise: Promise<T>;
  resolve: (value: T | PromiseLike<T>) => void;
  reject: (reason?: unknown) => void;
}

function createDeferred<T = void>(): Deferred<T> {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function getDocPath(ref: unknown): string {
  return (ref as DocRefLike | undefined)?.path ?? '';
}

function applyDotPathUpdates(
  target: Record<string, unknown>,
  updates: Record<string, unknown>,
): void {
  for (const [key, value] of Object.entries(updates)) {
    if (!key.includes('.')) {
      target[key] = structuredClone(value);
      continue;
    }
    const parts = key.split('.');
    let cursor: Record<string, unknown> = target;
    for (let i = 0; i < parts.length - 1; i += 1) {
      const part = parts[i];
      const existing = cursor[part];
      if (!existing || typeof existing !== 'object') {
        cursor[part] = {};
      }
      cursor = cursor[part] as Record<string, unknown>;
    }
    cursor[parts[parts.length - 1]] = structuredClone(value);
  }
}

function makeMasterRoomDoc(roomCode: string): RoomDocument {
  const doc = buildFreshRoomDocument({
    roomCode,
    hostId: 'master-1',
    masterUid: 'uid-master-1',
    trainerName: 'Prof. Oak',
    trainerRank: 'starter',
    defenseMode: 'videogame',
    patchId: 'init-p1',
    now: 1000,
  });
  doc.mapState = createDefaultRoomMapState(1000);
  doc.mapState.activeMapId = doc.mapState.maps[0].id;
  doc.players['player-1'] = {
    ...structuredClone(doc.players['master-1']),
    authUid: 'uid-player-1',
    role: 'player',
    trainerName: 'Ash',
    lastPatchId: 'p1',
  };
  return doc;
}

function makeScene(id: string, name: string, imageUrl?: string): RoomMapScene {
  return {
    id,
    name,
    mode: 'exploration',
    backgroundKind: imageUrl ? 'image' : 'preset',
    ...(imageUrl ? { imageUrl } : {}),
    aspectRatio: 1.5,
    showGrid: true,
    snapToGrid: true,
    gridCols: 12,
    gridRows: 8,
    metersPerCell: 1.5,
    terrain: {},
    fogEnabled: false,
    fogCells: [],
    tokens: [],
    hotspots: [],
    updatedAt: 2000,
  };
}

function makeLinkedTrainerToken(tokenId: string, playerId: string): MapToken {
  return {
    id: tokenId,
    kind: 'trainer',
    name: 'Ash',
    affiliation: 'ally',
    ownerPlayerId: playerId,
    ownerName: 'Ash',
    linkedTrainerPlayerId: playerId,
    x: 25,
    y: 25,
    size: 1,
    currentHp: 5,
    maxHp: 5,
    currentWill: 3,
    maxWill: 3,
    movementCells: 6,
    initiative: 3,
    statuses: [],
  };
}

interface OptimisticSimulator {
  getStats: () => {
    attempts: number;
    retries: number;
    txGetReads: number;
    maxConcurrent: number;
  };
  getRoomDoc: () => RoomDocument;
  setPendingIntent: (intentId: string, intentData: Record<string, unknown>) => void;
  hasPendingIntent: (intentId: string) => boolean;
}

function installOptimisticFirestoreSimulator(
  roomCode: string,
  initialDoc: RoomDocument,
  options?: {
    txDelayMs?: number;
    onTxStart?: (attemptIndex: number) => void | Promise<void>;
  },
): OptimisticSimulator {
  const docs = new Map<string, { version: number; data: Record<string, unknown> }>();
  docs.set(`rooms/${roomCode}`, {
    version: 1,
    data: structuredClone(initialDoc) as unknown as Record<string, unknown>,
  });

  let attempts = 0;
  let retries = 0;
  let txGetReads = 0;
  let activeCount = 0;
  let maxConcurrent = 0;
  const maxAttempts = 5;

  firestoreMocks.runTransaction.mockImplementation(
    async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) => {
      for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
        attempts += 1;
        if (attempt > 1) {
          retries += 1;
        }
        activeCount += 1;
        if (activeCount > maxConcurrent) {
          maxConcurrent = activeCount;
        }

        const readVersions = new Map<string, number>();
        const stagedWrites: Array<
          | { kind: 'set'; path: string; data: Record<string, unknown>; merge?: boolean }
          | { kind: 'update'; path: string; data: Record<string, unknown> }
          | { kind: 'delete'; path: string }
        > = [];

        try {
          if (options?.onTxStart) {
            await options.onTxStart(attempts);
          }

          const tx = {
            get: async (ref: unknown) => {
              txGetReads += 1;
              const path = getDocPath(ref);
              const existing = docs.get(path);
              readVersions.set(path, existing ? existing.version : 0);
              if (options?.txDelayMs && options.txDelayMs > 0) {
                await new Promise((r) => setTimeout(r, options.txDelayMs));
              } else {
                await Promise.resolve();
              }
              return {
                exists: () => existing !== undefined,
                data: () => (existing ? structuredClone(existing.data) : undefined),
              };
            },
            set: (
              ref: unknown,
              data: Record<string, unknown>,
              opts?: { merge?: boolean },
            ) => {
              stagedWrites.push({
                kind: 'set',
                path: getDocPath(ref),
                data: structuredClone(data),
                merge: opts?.merge,
              });
            },
            update: (ref: unknown, data: Record<string, unknown>) => {
              stagedWrites.push({
                kind: 'update',
                path: getDocPath(ref),
                data: structuredClone(data),
              });
            },
            delete: (ref: unknown) => {
              stagedWrites.push({
                kind: 'delete',
                path: getDocPath(ref),
              });
            },
          };

          const result = await cb(tx);

          // Optimistic concurrency check on commit
          let conflicted = false;
          for (const [path, seenVersion] of readVersions.entries()) {
            const currentVersion = docs.get(path)?.version ?? 0;
            if (currentVersion !== seenVersion) {
              conflicted = true;
              break;
            }
          }

          if (conflicted) {
            if (attempt === maxAttempts) {
              throw Object.assign(
                new Error('Transaction failed: too much contention on room document'),
                { code: 'aborted' },
              );
            }
            continue;
          }

          // Commit staged writes
          for (const write of stagedWrites) {
            const existing = docs.get(write.path);
            const nextVersion = (existing?.version ?? 0) + 1;
            if (write.kind === 'delete') {
              docs.delete(write.path);
            } else if (write.kind === 'set') {
              const nextData =
                write.merge && existing
                  ? { ...structuredClone(existing.data), ...structuredClone(write.data) }
                  : structuredClone(write.data);
              docs.set(write.path, { version: nextVersion, data: nextData });
            } else if (write.kind === 'update') {
              const base = existing ? structuredClone(existing.data) : {};
              applyDotPathUpdates(base, write.data);
              docs.set(write.path, { version: nextVersion, data: base });
            }
          }

          return result;
        } finally {
          activeCount -= 1;
        }
      }
      throw new Error('Unreachable transaction loop exit');
    },
  );

  return {
    getStats: () => ({ attempts, retries, txGetReads, maxConcurrent }),
    getRoomDoc: () =>
      structuredClone(docs.get(`rooms/${roomCode}`)!.data) as unknown as RoomDocument,
    setPendingIntent: (intentId, intentData) => {
      docs.set(`rooms/${roomCode}/intents/${intentId}`, {
        version: 1,
        data: structuredClone(intentData),
      });
    },
    hasPendingIntent: (intentId) =>
      docs.has(`rooms/${roomCode}/intents/${intentId}`),
  };
}

describe('liveRoomRuntime — Master map FIFO write queue', () => {
  const roomCode = 'MAPQ-1001';
  let baseDoc: RoomDocument;
  let storedMapAssets: Map<string, RoomMapAssetDocument>;

  beforeEach(() => {
    vi.clearAllMocks();
    storedMapAssets = new Map();
    authMocks.authInstance.currentUser = { uid: 'uid-master-1' };
    baseDoc = makeMasterRoomDoc(roomCode);

    firestoreMocks.getDoc.mockImplementation(async (ref: unknown) => {
      const path = getDocPath(ref);
      const match = path.match(/^rooms\/[^/]+\/mapAssets\/([^/]+)$/);
      if (match) {
        const asset = storedMapAssets.get(match[1]);
        if (asset) {
          return { exists: () => true, data: () => structuredClone(asset) };
        }
      }
      return { exists: () => false, data: () => undefined };
    });

    firestoreMocks.setDoc.mockImplementation(
      async (ref: unknown, data: RoomMapAssetDocument) => {
        const path = getDocPath(ref);
        const match = path.match(/^rooms\/[^/]+\/mapAssets\/([^/]+)$/);
        if (match) {
          storedMapAssets.set(match[1], structuredClone(data));
        }
      },
    );

    firestoreMocks.deleteDoc.mockImplementation(async (ref: unknown) => {
      const path = getDocPath(ref);
      const match = path.match(/^rooms\/[^/]+\/mapAssets\/([^/]+)$/);
      if (match) {
        storedMapAssets.delete(match[1]);
      }
    });

    firestoreMocks.getDocs.mockImplementation(async () => ({ docs: [] }));
    firestoreMocks.updateDoc.mockResolvedValue(undefined);

    useRoomStore.setState({
      status: 'connected',
      roomCode,
      role: 'master',
      playerId: 'master-1',
      isOnline: true,
      roomDoc: structuredClone(baseDoc),
      hasHydratedRemoteSelf: true,
      errorMessage: null,
      mapAssetUrlsById: {},
      mapAssetStatusById: {},
    });
  });

  afterEach(async () => {
    await useRoomStore.getState().leaveRoom();
  });

  it('serializes 10 overlapping toggleRoomMapTerrainCell calls in strict FIFO order with 0 retries and 10 persisted cells', async () => {
    const mapId = baseDoc.mapState!.maps[0].id;
    const executionOrder: number[] = [];

    const sim = installOptimisticFirestoreSimulator(roomCode, baseDoc, {
      txDelayMs: 5,
      onTxStart: (attemptIndex) => {
        executionOrder.push(attemptIndex);
      },
    });

    const store = useRoomStore.getState();
    const calls = Array.from({ length: 10 }, (_, idx) =>
      store.toggleRoomMapTerrainCell(mapId, idx, 0, 'rock'),
    );

    const results = await Promise.all(calls);
    expect(results).toEqual(Array(10).fill(true));
    expect(executionOrder).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);

    const stats = sim.getStats();
    expect(stats.maxConcurrent).toBe(1);
    expect(stats.attempts).toBe(10);
    expect(stats.retries).toBe(0);
    expect(stats.txGetReads).toBe(20);

    const finalDoc = sim.getRoomDoc();
    const finalScene = finalDoc.mapState!.maps.find((m) => m.id === mapId)!;
    for (let col = 0; col < 10; col += 1) {
      expect(finalScene.terrain[`${col}_0`]).toBe('rock');
    }
    expect(Object.keys(finalScene.terrain)).toHaveLength(10);
  });

  it('serializes heterogeneous Master map actions (including patchRoomMapFogCells) in FIFO order and preserves return values and asset upload callbacks', async () => {
    const mapId = baseDoc.mapState!.maps[0].id;
    const startOrder: string[] = [];
    let activeCount = 0;
    let maxConcurrent = 0;

    const sim = installOptimisticFirestoreSimulator(roomCode, baseDoc, {
      txDelayMs: 5,
    });

    const origRunTx = firestoreMocks.runTransaction.getMockImplementation()!;
    const labels = [
      'upsert_scene',
      'set_active_map',
      'patch_fog_cells',
      'toggle_terrain_cell',
      'advance_turn',
      'ping',
    ];
    let txCounter = 0;
    firestoreMocks.runTransaction.mockImplementation(
      async (db: unknown, cb: (tx: unknown) => Promise<unknown>) => {
        const label = labels[txCounter++] ?? `extra-${txCounter}`;
        activeCount += 1;
        if (activeCount > maxConcurrent) maxConcurrent = activeCount;
        startOrder.push(label);
        try {
          return await origRunTx(db, cb);
        } finally {
          activeCount -= 1;
        }
      },
    );

    const store = useRoomStore.getState();
    const dataUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const newScene = makeScene('scene-2', 'Palestra', dataUrl);

    const results = await Promise.all([
      store.upsertRoomMapScene(newScene),
      store.setRoomActiveMap('scene-2'),
      patchRoomMapFogCells(mapId, ['1_1', '2_2'], [], true),
      store.toggleRoomMapTerrainCell(mapId, 3, 2, 'water'),
      store.advanceRoomMapTurn(),
      store.sendRoomMapPing(mapId, 4, 4, 'Prof. Oak', '#D99B26'),
    ]);

    expect(results).toEqual([true, true, true, true, true, true]);
    expect(maxConcurrent).toBe(1);
    expect(startOrder).toHaveLength(6);
    expect(sim.getStats().retries).toBe(0);

    // Asset upload callback cached the uploaded scene image
    const cachedAssets = useRoomStore.getState().mapAssetUrlsById;
    expect(Object.values(cachedAssets)).toContain(dataUrl);

    const finalDoc = sim.getRoomDoc();
    expect(finalDoc.mapState?.activeMapId).toBe('scene-2');
    expect(finalDoc.mapState?.maps.find((m) => m.id === mapId)?.fogEnabled).toBe(true);
    expect(finalDoc.mapState?.maps.find((m) => m.id === mapId)?.fogCells).toEqual(
      expect.arrayContaining(['1_1', '2_2']),
    );
    expect(finalDoc.mapState?.maps.find((m) => m.id === mapId)?.terrain['3_2']).toBe('water');
  });

  it('coordinates Master map actions with startIntentDrainIfIdle so Master edits and player map_ping intents never overlap', async () => {
    const mapId = baseDoc.mapState!.maps[0].id;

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

    // Join as Master so real room/players/intents listeners attach
    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({
            exists: () => true,
            data: () => structuredClone(baseDoc),
          }),
          update: vi.fn(),
          set: vi.fn(),
        }),
    );

    useRoomStore.setState({
      status: 'disconnected',
      roomCode: null,
      role: null,
      roomDoc: null,
      playerId: 'master-1',
      isOnline: true,
    });
    const joined = await useRoomStore.getState().joinRoom(roomCode, 'Prof. Oak');
    expect(joined).toBe(true);

    rootOnNext!({
      exists: () => true,
      data: () => structuredClone(baseDoc),
      metadata: { fromCache: false, hasPendingWrites: false },
    });
    playersOnNext!({
      docs: Object.entries(baseDoc.players).map(([id, entry]) => ({
        id,
        data: () => structuredClone(entry),
      })),
      metadata: { fromCache: false, hasPendingWrites: false },
    });
    expect(intentsOnNext).not.toBeNull();

    // Hold the Master terrain edit in flight while delivering a player map_ping intent
    const firstTxStarted = createDeferred<void>();
    const releaseFirstTx = createDeferred<void>();
    const sim = installOptimisticFirestoreSimulator(roomCode, baseDoc, {
      txDelayMs: 5,
      onTxStart: async (attemptIndex) => {
        if (attemptIndex === 1) {
          firstTxStarted.resolve();
          await releaseFirstTx.promise;
        }
      },
    });

    const pingIntent = {
      id: 'intent-ping-1',
      kind: 'map_ping',
      playerId: 'player-1',
      authUid: 'uid-player-1',
      status: 'pending',
      createdAt: 2000,
      payload: {
        ping: {
          id: 'ping-1',
          mapId,
          x: 5,
          y: 6,
          senderName: 'Ash',
          color: '#2563EB',
          createdAt: 2000,
        },
      },
    };
    sim.setPendingIntent(pingIntent.id, pingIntent);

    // 1. Master starts a terrain edit
    const masterEditPromise = useRoomStore
      .getState()
      .toggleRoomMapTerrainCell(mapId, 2, 3, 'rock');

    await firstTxStarted.promise;

    // 2. Player map_ping intent arrives while Master terrain edit is still in flight
    intentsOnNext!({
      docs: [
        {
          id: pingIntent.id,
          data: () => structuredClone(pingIntent),
        },
      ],
      metadata: { fromCache: false, hasPendingWrites: false },
    });

    // Give microtasks a chance to run — intent must NOT start concurrently
    await Promise.resolve();
    await Promise.resolve();
    expect(sim.getStats().attempts).toBe(1);
    expect(sim.getStats().maxConcurrent).toBe(1);

    // 3. Release Master edit; intent should then run sequentially
    releaseFirstTx.resolve();
    const editOk = await masterEditPromise;
    expect(editOk).toBe(true);

    // Wait for the queued intent to finish applying
    await vi.waitFor(() => {
      expect(sim.hasPendingIntent(pingIntent.id)).toBe(false);
    });

    const stats = sim.getStats();
    expect(stats.maxConcurrent).toBe(1);
    expect(stats.retries).toBe(0);
    expect(stats.attempts).toBe(2);

    const finalDoc = sim.getRoomDoc();
    const finalScene = finalDoc.mapState!.maps.find((m) => m.id === mapId)!;
    expect(finalScene.terrain['2_3']).toBe('rock');
    expect(finalDoc.mapState?.ping?.senderName).toBe('Ash');
  });

  it('isolates failed writes without stalling or deadlocking subsequent queued writes', async () => {
    const mapId = baseDoc.mapState!.maps[0].id;
    const sim = installOptimisticFirestoreSimulator(roomCode, baseDoc, {
      txDelayMs: 3,
    });
    const origRunTx = firestoreMocks.runTransaction.getMockImplementation()!;
    let callNum = 0;

    firestoreMocks.runTransaction.mockImplementation(
      async (db: unknown, cb: (tx: unknown) => Promise<unknown>) => {
        callNum += 1;
        if (callNum === 2) {
          throw Object.assign(new Error('Simulated transient failure'), {
            code: 'unavailable',
          });
        }
        return origRunTx(db, cb);
      },
    );

    const store = useRoomStore.getState();
    const [r1, r2, r3, r4] = await Promise.all([
      store.toggleRoomMapTerrainCell(mapId, 0, 0, 'rock'),
      store.toggleRoomMapTerrainCell(mapId, 1, 0, 'rock'),
      store.toggleRoomMapTerrainCell(mapId, 2, 0, 'rock'),
      store.toggleRoomMapTerrainCell(mapId, 3, 0, 'rock'),
    ]);

    expect([r1, r2, r3, r4]).toEqual([true, false, true, true]);
    expect(sim.getStats().maxConcurrent).toBe(1);
    expect(sim.getStats().retries).toBe(0);
    // Subsequent successful write clears errorMessage set by r2
    expect(useRoomStore.getState().errorMessage).toBeNull();

    const finalScene = sim.getRoomDoc().mapState!.maps.find((m) => m.id === mapId)!;
    expect(finalScene.terrain['0_0']).toBe('rock');
    expect(finalScene.terrain['1_0']).toBeUndefined();
    expect(finalScene.terrain['2_0']).toBe('rock');
    expect(finalScene.terrain['3_0']).toBe('rock');
  });

  it('blocks new map actions, cancels queued map actions, and waits for in-flight map writes before restoreRoomFromSnapshotTransaction runs', async () => {
    const mapId = baseDoc.mapState!.maps[0].id;
    const events: string[] = [];
    const firstTxStarted = createDeferred<void>();
    const releaseFirstTx = createDeferred<void>();

    let txCount = 0;
    firestoreMocks.runTransaction.mockImplementation(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) => {
        txCount += 1;
        const currentTx = txCount;
        if (currentTx === 1) {
          events.push('map_tx_1:start');
          firstTxStarted.resolve();
          await releaseFirstTx.promise;
          const result = await cb({
            get: async (ref: unknown) => {
              const path = getDocPath(ref);
              if (path === `rooms/${roomCode}`) {
                return { exists: () => true, data: () => structuredClone(baseDoc) };
              }
              return { exists: () => false, data: () => undefined };
            },
            update: vi.fn(),
            set: vi.fn(),
            delete: vi.fn(),
          });
          events.push('map_tx_1:end');
          return result;
        }

        // Restore transaction
        events.push('restore_tx:start');
        const result = await cb({
          get: async (ref: unknown) => {
            const path = getDocPath(ref);
            if (path === `rooms/${roomCode}`) {
              return { exists: () => true, data: () => structuredClone(baseDoc) };
            }
            return { exists: () => false, data: () => undefined };
          },
          update: vi.fn(),
          set: vi.fn(),
          delete: vi.fn(),
        });
        events.push('restore_tx:end');
        return result;
      },
    );

    const store = useRoomStore.getState();
    const inFlightPromise = store.toggleRoomMapTerrainCell(mapId, 0, 0, 'rock');
    const queuedPromise1 = store.toggleRoomMapTerrainCell(mapId, 1, 0, 'rock');
    const queuedPromise2 = store.toggleRoomMapTerrainCell(mapId, 2, 0, 'rock');

    await firstTxStarted.promise;

    const snapshotJson = exportLiveRoomSnapshotJson(baseDoc);
    const restorePromise = store.restoreRoomFromSnapshot(snapshotJson);

    // Queued actions must be canceled immediately as false
    expect(await queuedPromise1).toBe(false);
    expect(await queuedPromise2).toBe(false);

    // New map actions during restore must be rejected immediately as false
    const duringRestoreOk = await store.toggleRoomMapTerrainCell(
      mapId,
      3,
      0,
      'rock',
    );
    expect(duringRestoreOk).toBe(false);

    // Restore transaction must NOT have started while map_tx_1 is still in flight
    await Promise.resolve();
    await Promise.resolve();
    expect(events).toEqual(['map_tx_1:start']);

    // Release the in-flight map transaction; restore should then proceed
    releaseFirstTx.resolve();
    const [inFlightOk, restoreRes] = await Promise.all([
      inFlightPromise,
      restorePromise,
    ]);

    expect(inFlightOk).toBe(false);
    expect(restoreRes.ok).toBe(true);
    expect(events).toEqual([
      'map_tx_1:start',
      'map_tx_1:end',
      'restore_tx:start',
      'restore_tx:end',
    ]);
    expect(txCount).toBe(2);
    expect(useRoomStore.getState().errorMessage).toBeNull();
  });

  it('clears queued map actions on room disconnect and prevents stale in-flight errors from mutating the next session', async () => {
    const mapId = baseDoc.mapState!.maps[0].id;
    const firstTxStarted = createDeferred<void>();
    const releaseFirstTx = createDeferred<void>();
    let txCalls = 0;

    firestoreMocks.runTransaction.mockImplementation(async () => {
      txCalls += 1;
      firstTxStarted.resolve();
      await releaseFirstTx.promise;
      throw Object.assign(new Error('Stale room permission denied'), {
        code: 'permission-denied',
      });
    });

    const store = useRoomStore.getState();
    const inFlightPromise = store.toggleRoomMapTerrainCell(mapId, 0, 0, 'rock');
    const queued1 = store.toggleRoomMapTerrainCell(mapId, 1, 0, 'rock');
    const queued2 = store.toggleRoomMapTerrainCell(mapId, 2, 0, 'rock');
    const queued3 = store.toggleRoomMapTerrainCell(mapId, 3, 0, 'rock');

    await firstTxStarted.promise;

    // Disconnect from the room while tx 1 is in flight and 3 actions are queued
    await store.leaveRoom();

    // Queued actions immediately resolve false without ever starting transactions
    expect(await Promise.all([queued1, queued2, queued3])).toEqual([
      false,
      false,
      false,
    ]);
    expect(txCalls).toBe(1);

    // Set up next room session before stale in-flight transaction rejects
    const nextRoomCode = 'MAPQ-2002';
    const nextDoc = makeMasterRoomDoc(nextRoomCode);
    useRoomStore.setState({
      status: 'connected',
      roomCode: nextRoomCode,
      role: 'master',
      playerId: 'master-1',
      isOnline: true,
      roomDoc: structuredClone(nextDoc),
      hasHydratedRemoteSelf: true,
      errorMessage: null,
    });

    // Reject stale in-flight transaction — must resolve false and NOT pollute errorMessage
    releaseFirstTx.resolve();
    expect(await inFlightPromise).toBe(false);
    expect(useRoomStore.getState().errorMessage).toBeNull();

    // Next session's queue works normally
    const nextSim = installOptimisticFirestoreSimulator(nextRoomCode, nextDoc);
    const nextMapId = nextDoc.mapState!.maps[0].id;
    const nextOk = await useRoomStore
      .getState()
      .toggleRoomMapTerrainCell(nextMapId, 4, 4, 'water');
    expect(nextOk).toBe(true);
    expect(
      nextSim.getRoomDoc().mapState!.maps.find((m) => m.id === nextMapId)!.terrain['4_4'],
    ).toBe('water');
  });

  it('serializes overlapping patchRoomMapTokenWithSheet calls in strict FIFO order with 0 retries and persists token and linked sheet state', async () => {
    const mapId = baseDoc.mapState!.maps[0].id;
    const tokenId = 'tok-ash-1';
    baseDoc.mapState!.maps[0].tokens.push(
      makeLinkedTrainerToken(tokenId, 'player-1'),
    );
    useRoomStore.setState({ roomDoc: structuredClone(baseDoc) });

    const executionOrder: number[] = [];
    const sim = installOptimisticFirestoreSimulator(roomCode, baseDoc, {
      txDelayMs: 5,
      onTxStart: (attemptIndex) => {
        executionOrder.push(attemptIndex);
      },
    });

    const store = useRoomStore.getState();
    const hpSequence = [4, 3, 2, 1];
    const results = await Promise.all(
      hpSequence.map((hp) =>
        store.patchRoomMapTokenWithSheet(
          mapId,
          tokenId,
          { currentHp: hp, maxHp: 5 },
          {
            kind: 'player_trainer',
            targetPlayerId: 'player-1',
            trainerPatch: { trainerSheetPatch: { currentHp: hp } },
          },
        ),
      ),
    );

    expect(results).toEqual([
      { ok: true },
      { ok: true },
      { ok: true },
      { ok: true },
    ]);
    expect(executionOrder).toEqual([1, 2, 3, 4]);

    const stats = sim.getStats();
    expect(stats.maxConcurrent).toBe(1);
    expect(stats.attempts).toBe(4);
    expect(stats.retries).toBe(0);

    const finalDoc = sim.getRoomDoc();
    const finalToken = finalDoc
      .mapState!.maps.find((m) => m.id === mapId)!
      .tokens.find((t) => t.id === tokenId)!;
    expect(finalToken.currentHp).toBe(1);
    expect(finalDoc.players['player-1'].trainerSheet?.currentHp).toBe(1);
    expect(useRoomStore.getState().errorMessage).toBeNull();
  });

  it('serializes patchRoomMapTokenWithSheet interleaved with other Master map actions in FIFO order with 0 retries', async () => {
    const mapId = baseDoc.mapState!.maps[0].id;
    const tokenId = 'tok-ash-interleave';
    baseDoc.mapState!.maps[0].tokens.push(
      makeLinkedTrainerToken(tokenId, 'player-1'),
    );
    useRoomStore.setState({ roomDoc: structuredClone(baseDoc) });

    const startOrder: string[] = [];
    const sim = installOptimisticFirestoreSimulator(roomCode, baseDoc, {
      txDelayMs: 5,
    });
    const origRunTx = firestoreMocks.runTransaction.getMockImplementation()!;
    const labels = [
      'toggle_terrain_1',
      'linked_token_patch_1',
      'patch_fog_cells',
      'linked_token_patch_2',
      'toggle_terrain_2',
    ];
    let txCounter = 0;
    firestoreMocks.runTransaction.mockImplementation(
      async (db: unknown, cb: (tx: unknown) => Promise<unknown>) => {
        startOrder.push(labels[txCounter++] ?? `extra-${txCounter}`);
        return origRunTx(db, cb);
      },
    );

    const store = useRoomStore.getState();
    const [t1, p1, f1, p2, t2] = await Promise.all([
      store.toggleRoomMapTerrainCell(mapId, 1, 1, 'rock'),
      store.patchRoomMapTokenWithSheet(
        mapId,
        tokenId,
        { currentHp: 3, maxHp: 5 },
        {
          kind: 'player_trainer',
          targetPlayerId: 'player-1',
          trainerPatch: { trainerSheetPatch: { currentHp: 3 } },
        },
      ),
      patchRoomMapFogCells(mapId, ['0_0'], [], true),
      store.patchRoomMapTokenWithSheet(
        mapId,
        tokenId,
        { currentHp: 2, maxHp: 5, statuses: ['burn'] },
        {
          kind: 'player_trainer',
          targetPlayerId: 'player-1',
          trainerPatch: { trainerSheetPatch: { currentHp: 2 } },
        },
      ),
      store.toggleRoomMapTerrainCell(mapId, 2, 1, 'water'),
    ]);

    expect(t1).toBe(true);
    expect(p1).toEqual({ ok: true });
    expect(f1).toBe(true);
    expect(p2).toEqual({ ok: true });
    expect(t2).toBe(true);
    expect(startOrder).toEqual(labels);

    const stats = sim.getStats();
    expect(stats.maxConcurrent).toBe(1);
    expect(stats.attempts).toBe(5);
    expect(stats.retries).toBe(0);

    const finalDoc = sim.getRoomDoc();
    const finalScene = finalDoc.mapState!.maps.find((m) => m.id === mapId)!;
    const finalToken = finalScene.tokens.find((t) => t.id === tokenId)!;
    expect(finalScene.terrain['1_1']).toBe('rock');
    expect(finalScene.terrain['2_1']).toBe('water');
    expect(finalScene.fogEnabled).toBe(true);
    expect(finalScene.fogCells).toContain('0_0');
    expect(finalToken.currentHp).toBe(2);
    expect(finalToken.statuses).toEqual(['burn']);
    expect(finalDoc.players['player-1'].trainerSheet?.currentHp).toBe(2);
  });

  it('blocks new patchRoomMapTokenWithSheet calls, cancels queued calls, and waits for in-flight linked token writes before restoreRoomFromSnapshotTransaction runs', async () => {
    const mapId = baseDoc.mapState!.maps[0].id;
    const tokenId = 'tok-ash-restore';
    baseDoc.mapState!.maps[0].tokens.push(
      makeLinkedTrainerToken(tokenId, 'player-1'),
    );
    useRoomStore.setState({ roomDoc: structuredClone(baseDoc) });

    const events: string[] = [];
    const firstTxStarted = createDeferred<void>();
    const releaseFirstTx = createDeferred<void>();

    let txCount = 0;
    firestoreMocks.runTransaction.mockImplementation(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) => {
        txCount += 1;
        const currentTx = txCount;
        if (currentTx === 1) {
          events.push('linked_tx_1:start');
          firstTxStarted.resolve();
          await releaseFirstTx.promise;
          const result = await cb({
            get: async (ref: unknown) => {
              const path = getDocPath(ref);
              if (path === `rooms/${roomCode}`) {
                return { exists: () => true, data: () => structuredClone(baseDoc) };
              }
              return { exists: () => false, data: () => undefined };
            },
            update: vi.fn(),
            set: vi.fn(),
            delete: vi.fn(),
          });
          events.push('linked_tx_1:end');
          return result;
        }

        events.push('restore_tx:start');
        const result = await cb({
          get: async (ref: unknown) => {
            const path = getDocPath(ref);
            if (path === `rooms/${roomCode}`) {
              return { exists: () => true, data: () => structuredClone(baseDoc) };
            }
            return { exists: () => false, data: () => undefined };
          },
          update: vi.fn(),
          set: vi.fn(),
          delete: vi.fn(),
        });
        events.push('restore_tx:end');
        return result;
      },
    );

    const store = useRoomStore.getState();
    const makeMutation = (hp: number) =>
      store.patchRoomMapTokenWithSheet(
        mapId,
        tokenId,
        { currentHp: hp, maxHp: 5 },
        {
          kind: 'player_trainer',
          targetPlayerId: 'player-1',
          trainerPatch: { trainerSheetPatch: { currentHp: hp } },
        },
      );

    const inFlightPromise = makeMutation(4);
    const queuedPromise1 = makeMutation(3);
    const queuedPromise2 = makeMutation(2);

    await firstTxStarted.promise;

    const snapshotJson = exportLiveRoomSnapshotJson(baseDoc);
    const restorePromise = store.restoreRoomFromSnapshot(snapshotJson);

    // Queued linked token writes must be canceled immediately without errorMessage
    expect(await queuedPromise1).toEqual({ ok: false });
    expect(await queuedPromise2).toEqual({ ok: false });

    // New linked token writes during restore must be rejected immediately
    const duringRestoreRes = await makeMutation(1);
    expect(duringRestoreRes).toEqual({ ok: false });

    // Restore transaction must NOT start while linked_tx_1 is still in flight
    await Promise.resolve();
    await Promise.resolve();
    expect(events).toEqual(['linked_tx_1:start']);

    // Release in-flight linked token write; restore then runs
    releaseFirstTx.resolve();
    const [inFlightRes, restoreRes] = await Promise.all([
      inFlightPromise,
      restorePromise,
    ]);

    expect(inFlightRes).toEqual({ ok: false });
    expect(restoreRes.ok).toBe(true);
    expect(events).toEqual([
      'linked_tx_1:start',
      'linked_tx_1:end',
      'restore_tx:start',
      'restore_tx:end',
    ]);
    expect(txCount).toBe(2);
    expect(useRoomStore.getState().errorMessage).toBeNull();
  });

  it('clears queued patchRoomMapTokenWithSheet calls on room disconnect and prevents stale in-flight errors from mutating the next session', async () => {
    const mapId = baseDoc.mapState!.maps[0].id;
    const tokenId = 'tok-ash-disconnect';
    baseDoc.mapState!.maps[0].tokens.push(
      makeLinkedTrainerToken(tokenId, 'player-1'),
    );
    useRoomStore.setState({ roomDoc: structuredClone(baseDoc) });

    const firstTxStarted = createDeferred<void>();
    const releaseFirstTx = createDeferred<void>();
    let txCalls = 0;

    firestoreMocks.runTransaction.mockImplementation(async () => {
      txCalls += 1;
      firstTxStarted.resolve();
      await releaseFirstTx.promise;
      throw Object.assign(new Error('Stale linked token permission denied'), {
        code: 'permission-denied',
      });
    });

    const store = useRoomStore.getState();
    const makeMutation = (hp: number) =>
      store.patchRoomMapTokenWithSheet(
        mapId,
        tokenId,
        { currentHp: hp, maxHp: 5 },
        {
          kind: 'player_trainer',
          targetPlayerId: 'player-1',
          trainerPatch: { trainerSheetPatch: { currentHp: hp } },
        },
      );

    const inFlightPromise = makeMutation(4);
    const queued1 = makeMutation(3);
    const queued2 = makeMutation(2);

    await firstTxStarted.promise;

    await store.leaveRoom();

    expect(await Promise.all([queued1, queued2])).toEqual([
      { ok: false },
      { ok: false },
    ]);
    expect(txCalls).toBe(1);

    // Connect to next room session before stale in-flight transaction rejects
    const nextRoomCode = 'MAPQ-3003';
    const nextDoc = makeMasterRoomDoc(nextRoomCode);
    const nextMapId = nextDoc.mapState!.maps[0].id;
    nextDoc.mapState!.maps[0].tokens.push(
      makeLinkedTrainerToken(tokenId, 'player-1'),
    );
    useRoomStore.setState({
      status: 'connected',
      roomCode: nextRoomCode,
      role: 'master',
      playerId: 'master-1',
      isOnline: true,
      roomDoc: structuredClone(nextDoc),
      hasHydratedRemoteSelf: true,
      errorMessage: null,
    });

    // Reject stale in-flight transaction — must resolve { ok: false } and NOT pollute errorMessage
    releaseFirstTx.resolve();
    expect(await inFlightPromise).toEqual({ ok: false });
    expect(useRoomStore.getState().errorMessage).toBeNull();

    // Next session's linked token write works normally
    const nextSim = installOptimisticFirestoreSimulator(nextRoomCode, nextDoc);
    const nextRes = await useRoomStore
      .getState()
      .patchRoomMapTokenWithSheet(
        nextMapId,
        tokenId,
        { currentHp: 3, maxHp: 5 },
        {
          kind: 'player_trainer',
          targetPlayerId: 'player-1',
          trainerPatch: { trainerSheetPatch: { currentHp: 3 } },
        },
      );
    expect(nextRes).toEqual({ ok: true });
    expect(
      nextSim
        .getRoomDoc()
        .mapState!.maps.find((m) => m.id === nextMapId)!
        .tokens.find((t) => t.id === tokenId)!.currentHp,
    ).toBe(3);
    expect(
      nextSim.getRoomDoc().players['player-1'].trainerSheet?.currentHp,
    ).toBe(3);
  });

  it('executes batch token deploy, clear-all, and reversible turn controls atomically in single transactions', async () => {
    const roomCode = 'MAPQ-3004';
    const doc = makeMasterRoomDoc(roomCode);
    const mapId = doc.mapState!.maps[0].id;
    const sim = installOptimisticFirestoreSimulator(roomCode, doc);

    useRoomStore.setState({
      status: 'connected',
      roomCode,
      role: 'master',
      playerId: 'master-1',
      isOnline: true,
      roomDoc: structuredClone(doc),
      hasHydratedRemoteSelf: true,
      errorMessage: null,
    });

    const batchTokens: MapToken[] = [
      {
        id: 'tok_batch_1',
        kind: 'pokemon',
        name: 'Pikachu',
        affiliation: 'ally',
        x: 25,
        y: 50,
        size: 1,
        currentHp: 6,
        maxHp: 6,
        movementCells: 4,
        initiative: 12,
        statuses: [],
      },
      {
        id: 'tok_batch_2',
        kind: 'pokemon',
        name: 'Pidgey',
        affiliation: 'wild',
        x: 75,
        y: 50,
        size: 1,
        currentHp: 5,
        maxHp: 5,
        movementCells: 4,
        initiative: 10,
        statuses: [],
      },
    ];

    firestoreMocks.runTransaction.mockClear();
    expect(
      await useRoomStore
        .getState()
        .upsertRoomMapTokensBatch(mapId, batchTokens),
    ).toBe(true);
    expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(1);
    expect(
      sim
        .getRoomDoc()
        .mapState!.maps.find((m) => m.id === mapId)!
        .tokens.map((t) => t.id),
    ).toEqual(['tok_batch_1', 'tok_batch_2']);

    expect(
      await useRoomStore.getState().setRoomActiveMapTurn('tok_batch_2'),
    ).toBe(true);
    expect(sim.getRoomDoc().mapState!.activeTurnTokenId).toBe('tok_batch_2');

    expect(await useRoomStore.getState().stepRoomMapTurnBackward()).toBe(true);
    expect(sim.getRoomDoc().mapState!.activeTurnTokenId).toBe('tok_batch_1');

    expect(await useRoomStore.getState().resetRoomMapTurns()).toBe(true);
    expect(sim.getRoomDoc().mapState!.activeTurnTokenId).toBeNull();
    expect(sim.getRoomDoc().mapState!.round).toBe(1);

    firestoreMocks.runTransaction.mockClear();
    expect(await useRoomStore.getState().clearRoomMapTokens(mapId)).toBe(true);
    expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(1);
    expect(
      sim.getRoomDoc().mapState!.maps.find((m) => m.id === mapId)!.tokens,
    ).toEqual([]);
    expect(sim.getRoomDoc().mapState!.activeTurnTokenId).toBeNull();
  });
});
