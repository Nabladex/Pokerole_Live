import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RoomMapAssetDocument, RoomMapScene } from '../types';
import type { LiveRoomCampaignSnapshot } from './roomHelpers/snapshot';
import type { RoomDocument } from './roomHelpers/shared';

const firestoreMocks = vi.hoisted(() => ({
  runTransaction: vi.fn(),
  setDoc: vi.fn(),
  deleteDoc: vi.fn(),
  getDoc: vi.fn(),
  getDocs: vi.fn(),
  writeBatch: vi.fn(),
  doc: vi.fn((...args: unknown[]) => ({
    type: 'document',
    path: args.filter((a) => typeof a === 'string').join('/'),
  })),
  collection: vi.fn((...args: unknown[]) => ({
    type: 'collection',
    path: args.filter((a) => typeof a === 'string').join('/'),
  })),
}));

vi.mock('firebase/firestore', () => ({
  collection: firestoreMocks.collection,
  deleteDoc: firestoreMocks.deleteDoc,
  doc: firestoreMocks.doc,
  getDoc: firestoreMocks.getDoc,
  getDocs: firestoreMocks.getDocs,
  limit: vi.fn(),
  onSnapshot: vi.fn(),
  query: vi.fn((ref: unknown) => ref),
  runTransaction: firestoreMocks.runTransaction,
  setDoc: firestoreMocks.setDoc,
  updateDoc: vi.fn(),
  where: vi.fn(),
  writeBatch: firestoreMocks.writeBatch,
}));

vi.mock('./firebase', () => ({
  getFirebaseDb: vi.fn(() => ({ __mockDb: true })),
  getFirebaseAuth: vi.fn(() => ({ currentUser: { uid: 'host-uid-1' } })),
  getCurrentAuthUid: vi.fn(() => 'host-uid-1'),
  ensureFirebaseAuth: vi.fn(async () => 'host-uid-1'),
  getRoomDocRef: vi.fn((code: string) => ({
    type: 'document',
    path: `rooms/${code}`,
  })),
  isFirebaseConfigured: vi.fn(() => true),
}));

import {
  buildFreshRoomDocument,
  restoreRoomFromSnapshotTransaction,
} from './roomService';

function getDocPath(ref: unknown): string {
  return (ref as { path?: string })?.path ?? '';
}

function makeImageScene(
  id: string,
  name: string,
  imageUrl?: string,
  imageAssetId?: string,
): RoomMapScene {
  return {
    id,
    name,
    mode: 'exploration',
    backgroundKind: 'image',
    ...(imageUrl !== undefined ? { imageUrl } : {}),
    ...(imageAssetId !== undefined ? { imageAssetId } : {}),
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
    updatedAt: 2000,
  };
}

function makeSnapshot(
  baseDoc: RoomDocument,
  maps: RoomMapScene[],
): LiveRoomCampaignSnapshot {
  return {
    format: 'pokerole-live-room-snapshot',
    version: '3.0',
    exportedAt: 2500,
    sourceRoomCode: baseDoc.roomCode,
    roomData: {
      players: baseDoc.players,
      wildRoster: [],
      campaignJournal: {
        pinnedSummary: '',
        objectives: [],
        entries: [],
        updatedAt: 2500,
      },
      extendedCheck: null,
      activeContest: null,
      combatLog: [],
      mapState: {
        activeMapId: maps[0]?.id ?? 'scene-1',
        round: 1,
        updatedAt: 2500,
        maps,
      },
    },
  };
}

describe('restoreRoomFromSnapshotTransaction — map asset offloading & cleanup', () => {
  const roomCode = 'SNAP-2001';
  let baseDoc: RoomDocument;
  let storedMapAssets: Map<string, RoomMapAssetDocument>;
  let writtenRootDoc: Record<string, unknown> | null;

  beforeEach(() => {
    vi.clearAllMocks();
    baseDoc = buildFreshRoomDocument({
      roomCode,
      hostId: 'host-1',
      masterUid: 'host-uid-1',
      trainerName: 'Master',
      trainerRank: 'starter',
      defenseMode: 'videogame',
      patchId: 'snap-p1',
      now: 1000,
    });
    storedMapAssets = new Map();
    writtenRootDoc = null;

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

    firestoreMocks.getDocs.mockImplementation(async (ref: unknown) => {
      const path = getDocPath(ref);
      if (path === `rooms/${roomCode}/mapAssets`) {
        return {
          docs: Array.from(storedMapAssets.entries()).map(([id, data]) => ({
            id,
            data: () => structuredClone(data),
          })),
        };
      }
      return { docs: [] };
    });

    firestoreMocks.writeBatch.mockImplementation(() => {
      const queuedDeletes: string[] = [];
      return {
        delete: vi.fn((ref: unknown) => {
          queuedDeletes.push(getDocPath(ref));
        }),
        commit: vi.fn(async () => {
          for (const path of queuedDeletes) {
            const match = path.match(/^rooms\/[^/]+\/mapAssets\/([^/]+)$/);
            if (match?.[1]) {
              storedMapAssets.delete(match[1]);
            }
          }
        }),
      };
    });

    firestoreMocks.runTransaction.mockImplementation(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async (ref: unknown) => {
            if (getDocPath(ref) === `rooms/${roomCode}`) {
              return {
                exists: () => true,
                data: () => structuredClone(baseDoc),
              };
            }
            return { exists: () => false, data: () => undefined };
          },
          set: (ref: unknown, data: Record<string, unknown>) => {
            if (getDocPath(ref) === `rooms/${roomCode}`) {
              writtenRootDoc = structuredClone(data);
            }
          },
          delete: vi.fn(),
        }),
    );
  });

  it('offloads multi-map inline data URLs exceeding MAX_ROOM_IMAGES_BYTES to /mapAssets and writes zero data:image/ strings to root mapState', async () => {
    const imgA = `data:image/webp;base64,${'A'.repeat(300_000)}`;
    const imgB = `data:image/webp;base64,${'B'.repeat(300_000)}`;
    const snapshot = makeSnapshot(baseDoc, [
      makeImageScene('scene-1', 'Bosco', imgA),
      makeImageScene('scene-2', 'Grotta', imgB),
    ]);

    const uploadedCallback = vi.fn();
    const res = await restoreRoomFromSnapshotTransaction(roomCode, snapshot, {
      onAssetsUploaded: uploadedCallback,
    });

    expect(res.ok).toBe(true);
    expect(res.playersRestoredCount).toBe(1);
    expect(storedMapAssets.size).toBe(2);
    expect(uploadedCallback).toHaveBeenCalledTimes(1);
    const uploadedAssets = uploadedCallback.mock
      .calls[0][0] as RoomMapAssetDocument[];
    expect(uploadedAssets).toHaveLength(2);
    expect(uploadedAssets[0].dataUrl).toBe(imgA);
    expect(uploadedAssets[1].dataUrl).toBe(imgB);

    expect(writtenRootDoc).not.toBeNull();
    if (!writtenRootDoc) return;
    const mapStateJson = JSON.stringify(writtenRootDoc.mapState);
    expect(mapStateJson).not.toContain('data:image/');

    const writtenMaps = (
      writtenRootDoc.mapState as { maps: RoomMapScene[] }
    ).maps;
    expect(writtenMaps[0].imageAssetId).toBe(uploadedAssets[0].assetId);
    expect(writtenMaps[0].imageUrl).toBeUndefined();
    expect(writtenMaps[1].imageAssetId).toBe(uploadedAssets[1].assetId);
    expect(writtenMaps[1].imageUrl).toBeUndefined();

    // Original caller snapshot object must not be mutated
    expect(snapshot.roomData.mapState?.maps[0].imageUrl).toBe(imgA);
    expect(snapshot.roomData.mapState?.maps[0].imageAssetId).toBeUndefined();
  });

  it('deletes unreferenced pre-restore /mapAssets after commit while preserving any still-referenced asset ID', async () => {
    storedMapAssets.set('asset-orphan-1', {
      assetId: 'asset-orphan-1',
      sceneId: 'old-scene',
      dataUrl: 'data:image/png;base64,AAAA',
      contentType: 'image/png',
      byteSize: 28,
      updatedAt: 500,
    });
    storedMapAssets.set('asset-kept-1', {
      assetId: 'asset-kept-1',
      sceneId: 'scene-kept',
      dataUrl: 'data:image/png;base64,BBBB',
      contentType: 'image/png',
      byteSize: 28,
      updatedAt: 500,
    });

    const snapshot = makeSnapshot(baseDoc, [
      makeImageScene('scene-new', 'Nuova', 'data:image/png;base64,CCCC'),
      makeImageScene('scene-kept', 'Mantenuta', undefined, 'asset-kept-1'),
    ]);

    const deletedCallback = vi.fn();
    const res = await restoreRoomFromSnapshotTransaction(roomCode, snapshot, {
      onAssetsDeleted: deletedCallback,
    });

    expect(res.ok).toBe(true);
    expect(storedMapAssets.has('asset-orphan-1')).toBe(false);
    expect(storedMapAssets.has('asset-kept-1')).toBe(true);
    expect(storedMapAssets.size).toBe(2); // asset-kept-1 + newly uploaded scene-new
    expect(deletedCallback).toHaveBeenCalledWith(['asset-orphan-1']);
  });

  it('deletes all pre-restore /mapAssets and resets mapState to defaults when restoring a legacy v3.0 snapshot without mapState', async () => {
    baseDoc = {
      ...baseDoc,
      mapState: {
        activeMapId: 'scene-pre-1',
        round: 3,
        updatedAt: 1500,
        maps: [
          makeImageScene('scene-pre-1', 'Vecchio Bosco', undefined, 'asset-legacy-orphan-1'),
          makeImageScene('scene-pre-2', 'Vecchia Grotta', undefined, 'asset-legacy-orphan-2'),
        ],
      },
    };
    storedMapAssets.set('asset-legacy-orphan-1', {
      assetId: 'asset-legacy-orphan-1',
      sceneId: 'scene-pre-1',
      dataUrl: 'data:image/png;base64,AAAA',
      contentType: 'image/png',
      byteSize: 28,
      updatedAt: 500,
    });
    storedMapAssets.set('asset-legacy-orphan-2', {
      assetId: 'asset-legacy-orphan-2',
      sceneId: 'scene-pre-2',
      dataUrl: 'data:image/png;base64,BBBB',
      contentType: 'image/png',
      byteSize: 28,
      updatedAt: 500,
    });

    const legacySnapshot = makeSnapshot(baseDoc, []);
    delete legacySnapshot.roomData.mapState;

    const deletedCallback = vi.fn();
    const res = await restoreRoomFromSnapshotTransaction(
      roomCode,
      legacySnapshot,
      {
        onAssetsDeleted: deletedCallback,
      },
    );

    expect(res.ok).toBe(true);
    expect(storedMapAssets.size).toBe(0);
    expect(deletedCallback).toHaveBeenCalledWith([
      'asset-legacy-orphan-1',
      'asset-legacy-orphan-2',
    ]);

    expect(writtenRootDoc).not.toBeNull();
    if (!writtenRootDoc) return;
    const writtenMaps = (
      writtenRootDoc.mapState as { maps: RoomMapScene[] }
    ).maps;
    expect(writtenMaps.length).toBeGreaterThan(0);
    expect(writtenMaps.some((m) => m.id === 'scene-pre-1' || m.id === 'scene-pre-2')).toBe(false);
    expect(writtenMaps.every((m) => m.imageAssetId === undefined)).toBe(true);
  });

  it('rolls back all newly uploaded /mapAssets and preserves pre-existing assets when transaction returns { ok: false }', async () => {
    storedMapAssets.set('asset-preexisting-1', {
      assetId: 'asset-preexisting-1',
      sceneId: 'existing',
      dataUrl: 'data:image/png;base64,AAAA',
      contentType: 'image/png',
      byteSize: 28,
      updatedAt: 500,
    });

    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({ exists: () => false, data: () => undefined }),
          set: vi.fn(),
          delete: vi.fn(),
        }),
    );

    const snapshot = makeSnapshot(baseDoc, [
      makeImageScene('scene-1', 'A', 'data:image/png;base64,CCCC'),
      makeImageScene('scene-2', 'B', 'data:image/png;base64,DDDD'),
    ]);

    const res = await restoreRoomFromSnapshotTransaction(roomCode, snapshot);
    expect(res.ok).toBe(false);
    expect(res.error).toContain('Stanza non trovata');
    // Both newly uploaded assets rolled back; pre-existing asset untouched
    expect(Array.from(storedMapAssets.keys())).toEqual(['asset-preexisting-1']);
  });

  it('rolls back all newly uploaded /mapAssets and preserves pre-existing assets when transaction throws', async () => {
    storedMapAssets.set('asset-preexisting-2', {
      assetId: 'asset-preexisting-2',
      sceneId: 'existing',
      dataUrl: 'data:image/png;base64,AAAA',
      contentType: 'image/png',
      byteSize: 28,
      updatedAt: 500,
    });

    firestoreMocks.runTransaction.mockRejectedValueOnce(
      new Error('Firestore unavailable'),
    );

    const snapshot = makeSnapshot(baseDoc, [
      makeImageScene('scene-1', 'A', 'data:image/png;base64,CCCC'),
    ]);

    await expect(
      restoreRoomFromSnapshotTransaction(roomCode, snapshot),
    ).rejects.toThrow('Firestore unavailable');

    expect(Array.from(storedMapAssets.keys())).toEqual(['asset-preexisting-2']);
  });

  it('rolls back earlier uploaded assets and skips transaction when a later scene image exceeds MAX_MAP_ASSET_DATA_URL_BYTES', async () => {
    const validImg = `data:image/webp;base64,${'A'.repeat(1000)}`;
    const oversizedImg = `data:image/webp;base64,${'Z'.repeat(600_000)}`;
    const snapshot = makeSnapshot(baseDoc, [
      makeImageScene('scene-ok', 'Valida', validImg),
      makeImageScene('scene-huge', 'Enorme', oversizedImg),
    ]);

    await expect(
      restoreRoomFromSnapshotTransaction(roomCode, snapshot),
    ).rejects.toThrow(/Spazio immagini stanza insufficiente/);

    expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();
    expect(storedMapAssets.size).toBe(0);
  });

  it('fetches mapAssets before uploads, defers players and pending intents until after map asset uploads complete, and returns commit metadata with deleted intent IDs', async () => {
    const pendingIntents = new Map<string, Record<string, unknown>>([
      [
        'int-before-upload',
        {
          id: 'int-before-upload',
          kind: 'map_ping',
          playerId: 'player-1',
          authUid: 'uid-p1',
          status: 'pending',
          createdAt: 1000,
        },
      ],
    ]);
    const timeline: string[] = [];
    const deletedPaths: string[] = [];
    const startedPostUploadReads = new Set<string>();
    let releasePostUploadReads: (() => void) | null = null;
    const allPostUploadReadsStarted = new Promise<void>((resolve) => {
      releasePostUploadReads = resolve;
    });

    firestoreMocks.setDoc.mockImplementation(
      async (ref: unknown, data: RoomMapAssetDocument) => {
        const path = getDocPath(ref);
        const match = path.match(/^rooms\/[^/]+\/mapAssets\/([^/]+)$/);
        if (match?.[1]) {
          timeline.push(`upload:${data.sceneId}`);
          storedMapAssets.set(match[1], structuredClone(data));
        }
      },
    );

    let preTxPlayersFetchDone = false;
    firestoreMocks.getDocs.mockImplementation(async (ref: unknown) => {
      const path = getDocPath(ref);
      if (path === `rooms/${roomCode}/mapAssets`) {
        timeline.push('fetch-start:mapAssets');
        return {
          docs: Array.from(storedMapAssets.entries()).map(([id, data]) => ({
            id,
            data: () => structuredClone(data),
          })),
        };
      }
      if (path === `rooms/${roomCode}/players` && !preTxPlayersFetchDone) {
        preTxPlayersFetchDone = true;
        timeline.push('fetch-start:players');
        startedPostUploadReads.add('players');
        if (startedPostUploadReads.size === 2) {
          releasePostUploadReads?.();
        }
        // Only resolves once both post-upload reads (players & intents) start concurrently
        await allPostUploadReadsStarted;
        return { docs: [] };
      }
      if (path === `rooms/${roomCode}/intents`) {
        timeline.push('fetch-start:intents');
        startedPostUploadReads.add('intents');
        if (startedPostUploadReads.size === 2) {
          releasePostUploadReads?.();
        }
        await allPostUploadReadsStarted;
        return {
          docs: Array.from(pendingIntents.entries()).map(([id, data]) => ({
            id,
            data: () => structuredClone(data),
          })),
        };
      }
      return { docs: [] };
    });

    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) => {
        timeline.push('runTransaction');
        return cb({
          get: async (ref: unknown) => {
            if (getDocPath(ref) === `rooms/${roomCode}`) {
              return {
                exists: () => true,
                data: () => structuredClone(baseDoc),
              };
            }
            return { exists: () => false, data: () => undefined };
          },
          set: (ref: unknown, data: Record<string, unknown>) => {
            if (getDocPath(ref) === `rooms/${roomCode}`) {
              writtenRootDoc = structuredClone(data);
            }
          },
          delete: (ref: unknown) => {
            deletedPaths.push(getDocPath(ref));
          },
        });
      },
    );

    const snapshot = makeSnapshot(baseDoc, [
      makeImageScene('scene-upload', 'Bosco', 'data:image/png;base64,AAAA'),
    ]);
    const onTransactionCommitted = vi.fn();
    const res = await restoreRoomFromSnapshotTransaction(roomCode, snapshot, {
      onTransactionCommitted,
    });

    expect(res.ok).toBe(true);
    expect(res.committed).toBe(true);
    expect(res.deletedIntentIds).toEqual(['int-before-upload']);
    expect(onTransactionCommitted).toHaveBeenCalledWith(['int-before-upload']);
    expect(deletedPaths).toContain(`rooms/${roomCode}/intents/int-before-upload`);
    expect(startedPostUploadReads.size).toBe(2);
    const uploadIdx = timeline.indexOf('upload:scene-upload');
    const txIdx = timeline.indexOf('runTransaction');
    expect(timeline.indexOf('fetch-start:mapAssets')).toBeLessThan(uploadIdx);
    expect(uploadIdx).toBeLessThan(timeline.indexOf('fetch-start:players'));
    expect(uploadIdx).toBeLessThan(timeline.indexOf('fetch-start:intents'));
    expect(timeline.indexOf('fetch-start:players')).toBeLessThan(txIdx);
    expect(timeline.indexOf('fetch-start:intents')).toBeLessThan(txIdx);
  });

  it('deletes a player added to /players during map asset uploads so they are absent from the restored room', async () => {
    const subPlayers = new Map<string, Record<string, unknown>>([
      ['host-1', structuredClone(baseDoc.players['host-1'] as unknown as Record<string, unknown>)],
    ]);

    firestoreMocks.setDoc.mockImplementation(
      async (ref: unknown, data: RoomMapAssetDocument) => {
        const path = getDocPath(ref);
        const match = path.match(/^rooms\/[^/]+\/mapAssets\/([^/]+)$/);
        if (match?.[1]) {
          storedMapAssets.set(match[1], structuredClone(data));
          // Simulate a new player joining /players while map images are uploading
          subPlayers.set('player-joined-during-upload', {
            ...structuredClone(baseDoc.players['host-1'] as unknown as Record<string, unknown>),
            playerId: 'player-joined-during-upload',
            authUid: 'uid-late-joiner',
            trainerName: 'Intruso',
            role: 'player',
            joinedAt: Date.now() - 10,
          });
        }
      },
    );

    firestoreMocks.getDocs.mockImplementation(async (ref: unknown) => {
      const path = getDocPath(ref);
      if (path === `rooms/${roomCode}/mapAssets`) {
        return {
          docs: Array.from(storedMapAssets.entries()).map(([id, data]) => ({
            id,
            data: () => structuredClone(data),
          })),
        };
      }
      if (path === `rooms/${roomCode}/players`) {
        return {
          docs: Array.from(subPlayers.entries()).map(([id, data]) => ({
            id,
            data: () => structuredClone(data),
          })),
        };
      }
      return { docs: [] };
    });

    const txDeletedPaths: string[] = [];
    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async (ref: unknown) => {
            const path = getDocPath(ref);
            if (path === `rooms/${roomCode}`) {
              return {
                exists: () => true,
                data: () => structuredClone(baseDoc),
              };
            }
            const playerMatch = path.match(/^rooms\/[^/]+\/players\/([^/]+)$/);
            if (playerMatch?.[1] && subPlayers.has(playerMatch[1])) {
              return {
                exists: () => true,
                data: () => structuredClone(subPlayers.get(playerMatch[1])),
              };
            }
            return { exists: () => false, data: () => undefined };
          },
          set: (ref: unknown, data: Record<string, unknown>) => {
            const path = getDocPath(ref);
            if (path === `rooms/${roomCode}`) {
              writtenRootDoc = structuredClone(data);
            }
            const playerMatch = path.match(/^rooms\/[^/]+\/players\/([^/]+)$/);
            if (playerMatch?.[1]) {
              subPlayers.set(playerMatch[1], structuredClone(data));
            }
          },
          delete: (ref: unknown) => {
            const path = getDocPath(ref);
            txDeletedPaths.push(path);
            const playerMatch = path.match(/^rooms\/[^/]+\/players\/([^/]+)$/);
            if (playerMatch?.[1]) {
              subPlayers.delete(playerMatch[1]);
            }
          },
        }),
    );

    const snapshot = makeSnapshot(baseDoc, [
      makeImageScene('scene-upload', 'Bosco', 'data:image/png;base64,AAAA'),
    ]);
    const res = await restoreRoomFromSnapshotTransaction(roomCode, snapshot);

    expect(res.ok).toBe(true);
    expect(txDeletedPaths).toContain(
      `rooms/${roomCode}/players/player-joined-during-upload`,
    );
    expect(subPlayers.has('player-joined-during-upload')).toBe(false);
    expect(writtenRootDoc).not.toBeNull();
    const writtenPlayers = (writtenRootDoc?.players ?? {}) as Record<string, unknown>;
    expect('player-joined-during-upload' in writtenPlayers).toBe(false);
  });

  it('sweeps stale pre-commit /players docs added after pre-tx fetch while preserving legitimate post-commit joiners', async () => {
    const subPlayers = new Map<string, Record<string, unknown>>([
      ['host-1', structuredClone(baseDoc.players['host-1'] as unknown as Record<string, unknown>)],
    ]);
    const batchDeletedPaths: string[] = [];

    firestoreMocks.writeBatch.mockImplementation(() => {
      const queuedDeletes: string[] = [];
      return {
        delete: vi.fn((ref: unknown) => {
          queuedDeletes.push(getDocPath(ref));
        }),
        commit: vi.fn(async () => {
          for (const path of queuedDeletes) {
            batchDeletedPaths.push(path);
            const playerMatch = path.match(/^rooms\/[^/]+\/players\/([^/]+)$/);
            if (playerMatch?.[1]) {
              subPlayers.delete(playerMatch[1]);
            }
          }
        }),
      };
    });

    firestoreMocks.getDocs.mockImplementation(async (ref: unknown) => {
      const path = getDocPath(ref);
      if (path === `rooms/${roomCode}/players`) {
        return {
          docs: Array.from(subPlayers.entries()).map(([id, data]) => ({
            id,
            data: () => structuredClone(data),
          })),
        };
      }
      return { docs: [] };
    });

    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) => {
        const result = await cb({
          get: async (ref: unknown) => {
            const path = getDocPath(ref);
            if (path === `rooms/${roomCode}`) {
              return {
                exists: () => true,
                data: () => structuredClone(baseDoc),
              };
            }
            const playerMatch = path.match(/^rooms\/[^/]+\/players\/([^/]+)$/);
            if (playerMatch?.[1] && subPlayers.has(playerMatch[1])) {
              return {
                exists: () => true,
                data: () => structuredClone(subPlayers.get(playerMatch[1])),
              };
            }
            return { exists: () => false, data: () => undefined };
          },
          set: (ref: unknown, data: Record<string, unknown>) => {
            const path = getDocPath(ref);
            if (path === `rooms/${roomCode}`) {
              writtenRootDoc = structuredClone(data);
            }
          },
          delete: vi.fn(),
        });
        // Simulate two players not visible in pre-tx fetch:
        // 1) raced during transaction (joinedAt <= commitTimestamp) -> must be swept
        // 2) joined legitimately after commit (joinedAt > commitTimestamp) -> must be kept
        const now = Date.now();
        subPlayers.set('player-raced-pre-commit', {
          playerId: 'player-raced-pre-commit',
          authUid: 'uid-raced',
          trainerName: 'Raced',
          role: 'player',
          joinedAt: now - 5_000,
        });
        subPlayers.set('player-joined-post-commit', {
          playerId: 'player-joined-post-commit',
          authUid: 'uid-post',
          trainerName: 'PostCommit',
          role: 'player',
          joinedAt: now + 60_000,
        });
        return result;
      },
    );

    const snapshot = makeSnapshot(baseDoc, []);
    const res = await restoreRoomFromSnapshotTransaction(roomCode, snapshot);

    expect(res.ok).toBe(true);
    expect(batchDeletedPaths).toEqual([
      `rooms/${roomCode}/players/player-raced-pre-commit`,
    ]);
    expect(subPlayers.has('player-raced-pre-commit')).toBe(false);
    expect(subPlayers.has('player-joined-post-commit')).toBe(true);
    expect(subPlayers.has('host-1')).toBe(true);
  });

  it('caps runTransaction at 500 writes under >500 pending intents and deletes overflow intents in 500-operation write batches', async () => {
    const totalIntents = 1050;
    const allIntentIds = Array.from(
      { length: totalIntents },
      (_, idx) => `int-backlog-${idx}`,
    );
    const pendingIntents = new Map<string, Record<string, unknown>>(
      allIntentIds.map((id, idx) => [
        id,
        {
          id,
          kind: 'map_ping',
          playerId: 'player-1',
          authUid: 'uid-p1',
          status: 'pending',
          createdAt: 1000 + idx,
        },
      ]),
    );
    const subPlayers = new Map<string, Record<string, unknown>>([
      ['host-1', structuredClone(baseDoc.players['host-1'] as unknown as Record<string, unknown>)],
      [
        'player-stale-1',
        {
          ...structuredClone(baseDoc.players['host-1'] as unknown as Record<string, unknown>),
          playerId: 'player-stale-1',
          authUid: 'uid-stale-1',
          trainerName: 'Stale',
          role: 'player',
          joinedAt: 900,
        },
      ],
    ]);

    const committedBatchSizes: number[] = [];
    const batchDeletedPaths: string[] = [];
    firestoreMocks.writeBatch.mockImplementation(() => {
      const queuedDeletes: string[] = [];
      return {
        delete: vi.fn((ref: unknown) => {
          queuedDeletes.push(getDocPath(ref));
        }),
        commit: vi.fn(async () => {
          committedBatchSizes.push(queuedDeletes.length);
          for (const path of queuedDeletes) {
            batchDeletedPaths.push(path);
            const intentMatch = path.match(/^rooms\/[^/]+\/intents\/([^/]+)$/);
            if (intentMatch?.[1]) {
              pendingIntents.delete(intentMatch[1]);
            }
          }
        }),
      };
    });

    firestoreMocks.getDocs.mockImplementation(async (ref: unknown) => {
      const path = getDocPath(ref);
      if (path === `rooms/${roomCode}/players`) {
        return {
          docs: Array.from(subPlayers.entries()).map(([id, data]) => ({
            id,
            data: () => structuredClone(data),
          })),
        };
      }
      if (path === `rooms/${roomCode}/intents`) {
        return {
          docs: Array.from(pendingIntents.entries()).map(([id, data]) => ({
            id,
            data: () => structuredClone(data),
          })),
        };
      }
      return { docs: [] };
    });

    let txSetCount = 0;
    let txDeleteCount = 0;
    const txDeletedIntentPaths: string[] = [];
    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async (ref: unknown) => {
            const path = getDocPath(ref);
            if (path === `rooms/${roomCode}`) {
              return {
                exists: () => true,
                data: () => structuredClone(baseDoc),
              };
            }
            const playerMatch = path.match(/^rooms\/[^/]+\/players\/([^/]+)$/);
            if (playerMatch?.[1] && subPlayers.has(playerMatch[1])) {
              return {
                exists: () => true,
                data: () => structuredClone(subPlayers.get(playerMatch[1])),
              };
            }
            return { exists: () => false, data: () => undefined };
          },
          set: (ref: unknown, data: Record<string, unknown>) => {
            txSetCount += 1;
            const path = getDocPath(ref);
            if (path === `rooms/${roomCode}`) {
              writtenRootDoc = structuredClone(data);
            }
          },
          delete: (ref: unknown) => {
            txDeleteCount += 1;
            const path = getDocPath(ref);
            const playerMatch = path.match(/^rooms\/[^/]+\/players\/([^/]+)$/);
            if (playerMatch?.[1]) {
              subPlayers.delete(playerMatch[1]);
            }
            const intentMatch = path.match(/^rooms\/[^/]+\/intents\/([^/]+)$/);
            if (intentMatch?.[1]) {
              txDeletedIntentPaths.push(path);
              pendingIntents.delete(intentMatch[1]);
            }
          },
        }),
    );

    const onTransactionCommitted = vi.fn();
    const snapshot = makeSnapshot(baseDoc, []);
    const res = await restoreRoomFromSnapshotTransaction(roomCode, snapshot, {
      onTransactionCommitted,
    });

    expect(res.ok).toBe(true);
    expect(res.committed).toBe(true);

    // Non-intent writes: root (1) + mapSecrets (1) + host-1 (1) + stale player delete (1) = 4
    // In-transaction intent deletes: 500 - 4 = 496; total tx writes = 500
    expect(txSetCount + txDeleteCount).toBe(500);
    expect(txDeletedIntentPaths).toHaveLength(496);

    // Overflow intents: 1050 - 496 = 554 -> 2 writeBatch commits (500 + 54)
    expect(committedBatchSizes).toEqual([500, 54]);
    expect(batchDeletedPaths).toHaveLength(554);
    expect(pendingIntents.size).toBe(0);

    // Both onTransactionCommitted and returned deletedIntentIds include all 1050 pre-restore intents
    expect(onTransactionCommitted).toHaveBeenCalledTimes(1);
    expect(onTransactionCommitted.mock.calls[0]?.[0]).toHaveLength(totalIntents);
    expect(new Set(onTransactionCommitted.mock.calls[0]?.[0] as string[])).toEqual(
      new Set(allIntentIds),
    );
    expect(res.deletedIntentIds).toHaveLength(totalIntents);
  });

  it('uploads multiple inline map images concurrently up to limit 4 while preserving deterministic scene and asset order', async () => {
    const sceneCount = 10;
    const dataUrls = Array.from(
      { length: sceneCount },
      (_, idx) => `data:image/png;base64,${String.fromCharCode(65 + idx).repeat(16)}`,
    );
    const scenes: RoomMapScene[] = [];
    for (let idx = 0; idx < sceneCount; idx += 1) {
      scenes.push(makeImageScene(`scene-${idx}`, `Scena ${idx}`, dataUrls[idx]));
      if (idx === 4) {
        // Interleave a non-inline scene to verify index alignment
        scenes.push(makeImageScene('scene-existing-ref', 'Existing', undefined, 'asset-keep-ref'));
      }
    }

    let inFlight = 0;
    let maxInFlight = 0;
    let waves = 0;
    const pendingWaveResolvers: Array<{ sceneIdx: number; resolve: () => void }> = [];

    const flushWaveWhenReady = (expectedBatchSize: number) => {
      if (pendingWaveResolvers.length < expectedBatchSize) return;
      waves += 1;
      const batch = pendingWaveResolvers.splice(0, expectedBatchSize);
      // Resolve in reverse order to prove deterministic output ordering does not depend on completion order
      for (const item of batch.reverse()) {
        item.resolve();
      }
    };

    let startedUploads = 0;
    firestoreMocks.setDoc.mockImplementation(
      async (ref: unknown, data: RoomMapAssetDocument) => {
        const path = getDocPath(ref);
        const match = path.match(/^rooms\/[^/]+\/mapAssets\/([^/]+)$/);
        if (!match) return;
        const sceneIdx = Number(data.sceneId.replace('scene-', ''));
        inFlight += 1;
        maxInFlight = Math.max(maxInFlight, inFlight);
        startedUploads += 1;
        const remainingBeforeWave = sceneCount - (startedUploads - pendingWaveResolvers.length - 1);
        const expectedWaveSize = Math.min(4, remainingBeforeWave);

        await new Promise<void>((resolve) => {
          pendingWaveResolvers.push({ sceneIdx, resolve });
          flushWaveWhenReady(expectedWaveSize);
        });

        storedMapAssets.set(match[1], structuredClone(data));
        inFlight -= 1;
      },
    );

    const onAssetsUploaded = vi.fn();
    const snapshot = makeSnapshot(baseDoc, scenes);
    const res = await restoreRoomFromSnapshotTransaction(roomCode, snapshot, {
      onAssetsUploaded,
    });

    expect(res.ok).toBe(true);
    expect(maxInFlight).toBe(4);
    expect(waves).toBe(3); // ceil(10 / 4) = 3 waves instead of 10 serial round-trips
    expect(onAssetsUploaded).toHaveBeenCalledTimes(1);

    const uploadedAssets = onAssetsUploaded.mock.calls[0][0] as RoomMapAssetDocument[];
    expect(uploadedAssets).toHaveLength(sceneCount);
    expect(uploadedAssets.map((a) => a.sceneId)).toEqual(
      Array.from({ length: sceneCount }, (_, idx) => `scene-${idx}`),
    );
    expect(uploadedAssets.map((a) => a.dataUrl)).toEqual(dataUrls);

    expect(writtenRootDoc).not.toBeNull();
    if (!writtenRootDoc) return;
    const writtenMaps = (writtenRootDoc.mapState as { maps: RoomMapScene[] }).maps;
    expect(writtenMaps.map((m) => m.id)).toEqual(scenes.map((s) => s.id));
    expect(writtenMaps[5].id).toBe('scene-existing-ref');
    expect(writtenMaps[5].imageAssetId).toBe('asset-keep-ref');
    for (let idx = 0; idx < sceneCount; idx += 1) {
      const targetMapIdx = idx <= 4 ? idx : idx + 1;
      expect(writtenMaps[targetMapIdx].imageAssetId).toBe(uploadedAssets[idx].assetId);
      expect(writtenMaps[targetMapIdx].imageUrl).toBeUndefined();
    }
  });

  it('waits for in-flight sibling uploads and rolls back all completed uploads when one concurrent upload fails', async () => {
    const scenes = Array.from({ length: 6 }, (_, idx) =>
      makeImageScene(
        `scene-fail-${idx}`,
        `Scena ${idx}`,
        `data:image/png;base64,${String.fromCharCode(65 + idx).repeat(16)}`,
      ),
    );

    const startedSceneIds: string[] = [];
    const pendingSuccessResolvers: Array<() => void> = [];

    firestoreMocks.setDoc.mockImplementation(
      async (ref: unknown, data: RoomMapAssetDocument) => {
        const path = getDocPath(ref);
        const match = path.match(/^rooms\/[^/]+\/mapAssets\/([^/]+)$/);
        if (!match) return;
        startedSceneIds.push(data.sceneId);
        if (data.sceneId === 'scene-fail-1') {
          // Reject immediately while sibling uploads 0, 2, 3 are still in flight
          queueMicrotask(() => {
            while (pendingSuccessResolvers.length > 0) {
              pendingSuccessResolvers.shift()?.();
            }
          });
          throw new Error('Concurrent asset upload failed');
        }
        await new Promise<void>((resolve) => {
          pendingSuccessResolvers.push(resolve);
          if (startedSceneIds.includes('scene-fail-1')) {
            queueMicrotask(() => {
              while (pendingSuccessResolvers.length > 0) {
                pendingSuccessResolvers.shift()?.();
              }
            });
          }
        });
        storedMapAssets.set(match[1], structuredClone(data));
      },
    );

    const snapshot = makeSnapshot(baseDoc, scenes);
    await expect(
      restoreRoomFromSnapshotTransaction(roomCode, snapshot),
    ).rejects.toThrow('Concurrent asset upload failed');

    expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();
    // All 3 sibling uploads that completed in the first wave must have been rolled back
    expect(storedMapAssets.size).toBe(0);
    expect(firestoreMocks.deleteDoc).toHaveBeenCalledTimes(3);
    // Remaining queued scenes beyond the first wave should not start after failure
    expect(startedSceneIds.length).toBeLessThanOrEqual(4);
  });

  it('returns committed: false and empty deletedIntentIds when transaction aborts', async () => {
    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({ exists: () => false, data: () => undefined }),
          set: vi.fn(),
          delete: vi.fn(),
        }),
    );

    const onTransactionCommitted = vi.fn();
    const snapshot = makeSnapshot(baseDoc, []);
    const res = await restoreRoomFromSnapshotTransaction(roomCode, snapshot, {
      onTransactionCommitted,
    });

    expect(res.ok).toBe(false);
    expect(res.committed).toBe(false);
    expect(res.deletedIntentIds).toEqual([]);
    expect(onTransactionCommitted).not.toHaveBeenCalled();
  });
});
