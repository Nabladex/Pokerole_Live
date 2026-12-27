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

  it('defers fetchRoomPendingIntentIds until after map asset uploads finish and returns commit metadata with deleted intent IDs', async () => {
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

    firestoreMocks.setDoc.mockImplementation(
      async (ref: unknown, data: RoomMapAssetDocument) => {
        const path = getDocPath(ref);
        const match = path.match(/^rooms\/[^/]+\/mapAssets\/([^/]+)$/);
        if (match) {
          timeline.push(`upload:${data.sceneId}`);
          storedMapAssets.set(match[1], structuredClone(data));
          // Simulate a player submitting a new intent while map assets are uploading
          pendingIntents.set('int-during-upload', {
            id: 'int-during-upload',
            kind: 'map_ping',
            playerId: 'player-1',
            authUid: 'uid-p1',
            status: 'pending',
            createdAt: 2000,
          });
        }
      },
    );

    firestoreMocks.getDocs.mockImplementation(async (ref: unknown) => {
      const path = getDocPath(ref);
      if (path === `rooms/${roomCode}/mapAssets`) {
        timeline.push('fetch:mapAssets');
        return {
          docs: Array.from(storedMapAssets.entries()).map(([id, data]) => ({
            id,
            data: () => structuredClone(data),
          })),
        };
      }
      if (path === `rooms/${roomCode}/intents`) {
        timeline.push('fetch:intents');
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
    expect(res.deletedIntentIds).toEqual([
      'int-before-upload',
      'int-during-upload',
    ]);
    expect(onTransactionCommitted).toHaveBeenCalledWith([
      'int-before-upload',
      'int-during-upload',
    ]);
    expect(deletedPaths).toContain(`rooms/${roomCode}/intents/int-before-upload`);
    expect(deletedPaths).toContain(`rooms/${roomCode}/intents/int-during-upload`);
    expect(timeline.indexOf('upload:scene-upload')).toBeLessThan(
      timeline.indexOf('fetch:intents'),
    );
    expect(timeline.indexOf('fetch:intents')).toBeLessThan(
      timeline.indexOf('runTransaction'),
    );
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
