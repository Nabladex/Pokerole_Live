import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RoomMapAssetDocument, RoomMapScene } from '../types';
import type { RoomDocument } from './roomHelpers/shared';

const firestoreMocks = vi.hoisted(() => ({
  runTransaction: vi.fn(),
  setDoc: vi.fn(),
  updateDoc: vi.fn(),
  deleteDoc: vi.fn(),
  getDoc: vi.fn(),
  getDocs: vi.fn(),
  onSnapshot: vi.fn(),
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
  onSnapshot: firestoreMocks.onSnapshot,
  query: vi.fn((ref: unknown) => ref),
  runTransaction: firestoreMocks.runTransaction,
  setDoc: firestoreMocks.setDoc,
  updateDoc: firestoreMocks.updateDoc,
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
  RoomDocumentSizeLimitError,
  RoomImageBudgetLimitError,
  buildFreshRoomDocument,
  deleteAllRoomMapAssets,
  deleteRoomIntentDoc,
  deleteRoomMapAsset,
  executeRoomMapActionTransaction,
  isRoomSizeOrImageLimitError,
  subscribeToRoomMapSecrets,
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

describe('roomService — map asset, secrets, error, and intent helpers', () => {
  const roomCode = 'MAPS-4001';
  let baseDoc: RoomDocument;
  let storedMapAssets: Map<string, RoomMapAssetDocument>;
  let storedRoomDoc: RoomDocument;
  let txSetSpy: ReturnType<typeof vi.fn<(ref: unknown, data: Record<string, unknown>) => void>>;
  let txDeleteSpy: ReturnType<typeof vi.fn<(ref: unknown) => void>>;

  beforeEach(() => {
    vi.clearAllMocks();
    baseDoc = buildFreshRoomDocument({
      roomCode,
      hostId: 'host-1',
      masterUid: 'host-uid-1',
      trainerName: 'Master',
      trainerRank: 'starter',
      defenseMode: 'videogame',
      patchId: 'map-p1',
      now: 1000,
    });
    storedRoomDoc = structuredClone(baseDoc);
    storedMapAssets = new Map();
    txSetSpy = vi.fn<(ref: unknown, data: Record<string, unknown>) => void>();
    txDeleteSpy = vi.fn<(ref: unknown) => void>();

    firestoreMocks.setDoc.mockImplementation(
      async (ref: unknown, data: RoomMapAssetDocument) => {
        const path = getDocPath(ref);
        const match = path.match(/^rooms\/[^/]+\/mapAssets\/([^/]+)$/);
        if (match && match[1]) {
          storedMapAssets.set(match[1], structuredClone(data));
        }
      },
    );

    firestoreMocks.deleteDoc.mockImplementation(async (ref: unknown) => {
      const path = getDocPath(ref);
      const match = path.match(/^rooms\/[^/]+\/mapAssets\/([^/]+)$/);
      if (match && match[1]) {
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
            const path = getDocPath(ref);
            if (path === `rooms/${roomCode}`) {
              return {
                exists: () => true,
                data: () => structuredClone(storedRoomDoc),
              };
            }
            return { exists: () => false, data: () => undefined };
          },
          set: (ref: unknown, data: Record<string, unknown>) => {
            txSetSpy(ref, data);
            const path = getDocPath(ref);
            if (path === `rooms/${roomCode}`) {
              storedRoomDoc = structuredClone(data) as unknown as RoomDocument;
              return;
            }
            const assetMatch = path.match(/^rooms\/[^/]+\/mapAssets\/([^/]+)$/);
            if (assetMatch && assetMatch[1]) {
              storedMapAssets.set(
                assetMatch[1],
                structuredClone(data) as unknown as RoomMapAssetDocument,
              );
            }
          },
          update: (ref: unknown, patch: Record<string, unknown>) => {
            if (getDocPath(ref) === `rooms/${roomCode}`) {
              storedRoomDoc = {
                ...storedRoomDoc,
                ...structuredClone(patch),
              } as RoomDocument;
            }
          },
          delete: (ref: unknown) => {
            txDeleteSpy(ref);
            const path = getDocPath(ref);
            const assetMatch = path.match(/^rooms\/[^/]+\/mapAssets\/([^/]+)$/);
            if (assetMatch && assetMatch[1]) {
              storedMapAssets.delete(assetMatch[1]);
            }
          },
        }),
    );
  });

  describe('deleteRoomMapAsset', () => {
    it('deletes the normalized mapAsset document path for a valid assetId', async () => {
      await deleteRoomMapAsset('  maps-4001 ', 'asset_scene1_abc');

      expect(firestoreMocks.deleteDoc).toHaveBeenCalledTimes(1);
      expect(getDocPath(firestoreMocks.deleteDoc.mock.calls[0][0])).toBe(
        'rooms/MAPS-4001/mapAssets/asset_scene1_abc',
      );
    });

    it('ignores invalid or dangerous assetIds without calling deleteDoc', async () => {
      for (const invalidId of ['', '   ', '../bad', 'a/b', '__proto__', 'constructor']) {
        await deleteRoomMapAsset(roomCode, invalidId);
      }

      expect(firestoreMocks.deleteDoc).not.toHaveBeenCalled();
    });
  });

  describe('deleteAllRoomMapAssets', () => {
    it('returns 0 without creating a writeBatch when no map assets exist', async () => {
      const deletedCount = await deleteAllRoomMapAssets(roomCode);

      expect(deletedCount).toBe(0);
      expect(firestoreMocks.writeBatch).not.toHaveBeenCalled();
    });

    it('batch-deletes valid map asset docs and skips invalid document IDs', async () => {
      const deletedPaths: string[] = [];
      const commit = vi.fn(async () => undefined);
      firestoreMocks.writeBatch.mockImplementation(() => ({
        delete: (ref: unknown) => {
          deletedPaths.push(getDocPath(ref));
        },
        commit,
      }));
      firestoreMocks.getDocs.mockResolvedValueOnce({
        docs: [
          { id: 'asset_valid_1' },
          { id: '__proto__' },
          { id: 'bad/id' },
          { id: 'asset_valid_2' },
        ],
      });

      const deletedCount = await deleteAllRoomMapAssets(' maps-4001 ');

      expect(deletedCount).toBe(2);
      expect(firestoreMocks.writeBatch).toHaveBeenCalledTimes(1);
      expect(commit).toHaveBeenCalledTimes(1);
      expect(deletedPaths).toEqual([
        'rooms/MAPS-4001/mapAssets/asset_valid_1',
        'rooms/MAPS-4001/mapAssets/asset_valid_2',
      ]);
    });

    it('chunks deletions across multiple writeBatches when exceeding 500 documents', async () => {
      const batchSizes: number[] = [];
      firestoreMocks.writeBatch.mockImplementation(() => {
        let count = 0;
        return {
          delete: () => {
            count += 1;
          },
          commit: async () => {
            batchSizes.push(count);
          },
        };
      });
      firestoreMocks.getDocs.mockResolvedValueOnce({
        docs: Array.from({ length: 502 }, (_, idx) => ({
          id: `asset_bulk_${idx}`,
        })),
      });

      const deletedCount = await deleteAllRoomMapAssets(roomCode);

      expect(deletedCount).toBe(502);
      expect(firestoreMocks.writeBatch).toHaveBeenCalledTimes(2);
      expect(batchSizes).toEqual([500, 2]);
    });
  });

  describe('subscribeToRoomMapSecrets', () => {
    it('subscribes to masterPrivate/mapSecrets and emits normalized data, missing docs, and errors', () => {
      const unsub = vi.fn();
      let nextCb: ((snap: unknown) => void) | undefined;
      let errCb: ((err: unknown) => void) | undefined;

      firestoreMocks.onSnapshot.mockImplementationOnce(
        (
          _ref: unknown,
          _options: unknown,
          onNext: (snap: unknown) => void,
          onErr: (err: unknown) => void,
        ) => {
          nextCb = onNext;
          errCb = onErr;
          return unsub;
        },
      );

      const onData = vi.fn();
      const onError = vi.fn();
      const returnedUnsub = subscribeToRoomMapSecrets(
        ' maps-4001 ',
        onData,
        onError,
      );

      expect(returnedUnsub).toBe(unsub);
      expect(firestoreMocks.onSnapshot).toHaveBeenCalledTimes(1);
      expect(getDocPath(firestoreMocks.onSnapshot.mock.calls[0][0])).toBe(
        'rooms/MAPS-4001/masterPrivate/mapSecrets',
      );
      expect(firestoreMocks.onSnapshot.mock.calls[0][1]).toEqual({
        includeMetadataChanges: true,
      });

      // Snapshot exists with valid map secrets
      nextCb?.({
        exists: () => true,
        data: () => ({
          updatedAt: 5555,
          scenes: {
            map_borgo_estivo: {
              hotspotGmNotes: { hs_1: 'Nota segreta del Master' },
            },
          },
        }),
        metadata: { fromCache: false, hasPendingWrites: true },
      });

      expect(onData).toHaveBeenCalledWith({
        exists: true,
        data: {
          version: 1,
          updatedAt: 5555,
          scenes: {
            map_borgo_estivo: {
              hotspotGmNotes: { hs_1: 'Nota segreta del Master' },
            },
          },
        },
        fromCache: false,
        hasPendingWrites: true,
      });

      // Missing document snapshot
      nextCb?.({
        exists: () => false,
        data: () => undefined,
        metadata: { fromCache: true, hasPendingWrites: false },
      });

      expect(onData).toHaveBeenLastCalledWith({
        exists: false,
        data: null,
        fromCache: true,
        hasPendingWrites: false,
      });

      // Error forwarding
      const err = new Error('permission-denied');
      errCb?.(err);
      expect(onError).toHaveBeenCalledWith(err);
    });
  });

  describe('isRoomSizeOrImageLimitError', () => {
    it('returns true for size/image limit error classes and matching code objects', () => {
      expect(
        isRoomSizeOrImageLimitError(new RoomDocumentSizeLimitError(950_000, 900_000)),
      ).toBe(true);
      expect(
        isRoomSizeOrImageLimitError(new RoomImageBudgetLimitError(500_000, 400_000)),
      ).toBe(true);
      expect(
        isRoomSizeOrImageLimitError({ code: 'room-document-too-large' }),
      ).toBe(true);
      expect(
        isRoomSizeOrImageLimitError({ code: 'room-images-budget-exceeded' }),
      ).toBe(true);
    });

    it('returns false for unrelated errors, objects, and primitives', () => {
      expect(isRoomSizeOrImageLimitError(new Error('generic'))).toBe(false);
      expect(isRoomSizeOrImageLimitError({ code: 'permission-denied' })).toBe(
        false,
      );
      expect(isRoomSizeOrImageLimitError(null)).toBe(false);
      expect(isRoomSizeOrImageLimitError(undefined)).toBe(false);
      expect(isRoomSizeOrImageLimitError('room-document-too-large')).toBe(false);
      expect(isRoomSizeOrImageLimitError(42)).toBe(false);
    });
  });

  describe('deleteRoomIntentDoc', () => {
    it('deletes the trimmed intent document path for valid intent IDs', async () => {
      await deleteRoomIntentDoc(' maps-4001 ', '  int_abc_123  ');

      expect(firestoreMocks.deleteDoc).toHaveBeenCalledTimes(1);
      expect(getDocPath(firestoreMocks.deleteDoc.mock.calls[0][0])).toBe(
        'rooms/MAPS-4001/intents/int_abc_123',
      );
    });

    it('ignores invalid intent IDs without calling deleteDoc', async () => {
      for (const invalidId of ['', '   ', '.', '..', 'nested/intent']) {
        await deleteRoomIntentDoc(roomCode, invalidId);
      }

      expect(firestoreMocks.deleteDoc).not.toHaveBeenCalled();
    });

    it('swallows deleteDoc errors gracefully', async () => {
      firestoreMocks.deleteDoc.mockRejectedValueOnce(new Error('already deleted'));

      await expect(
        deleteRoomIntentDoc(roomCode, 'int_already_gone'),
      ).resolves.toBeUndefined();
    });
  });

  describe('executeRoomMapActionTransaction — asset cleanup regressions', () => {
    const masterActor = { role: 'master' as const, playerId: 'host-1' };
    const sampleDataUrl = 'data:image/png;base64,AAAA';

    it('writes zero /mapAssets docs and skips callbacks on no-op patch_scene (missing target scene)', async () => {
      const onAssetUploaded = vi.fn();
      const onAssetsDeleted = vi.fn();

      const result = await executeRoomMapActionTransaction(
        roomCode,
        {
          kind: 'patch_scene',
          mapId: 'scene_does_not_exist',
          patch: {
            backgroundKind: 'image',
            imageUrl: sampleDataUrl,
          },
        },
        masterActor,
        {
          onAssetUploaded,
          onAssetsDeleted,
        },
      );

      expect(result).not.toBeNull();
      expect(firestoreMocks.setDoc).not.toHaveBeenCalled();
      expect(firestoreMocks.deleteDoc).not.toHaveBeenCalled();
      expect(
        txSetSpy.mock.calls.filter(([ref]) => getDocPath(ref).includes('/mapAssets/')),
      ).toHaveLength(0);
      expect(txDeleteSpy).not.toHaveBeenCalled();
      expect(storedMapAssets.size).toBe(0);
      expect(onAssetUploaded).not.toHaveBeenCalled();
      expect(onAssetsDeleted).not.toHaveBeenCalled();
    });

    it('writes zero /mapAssets docs and skips callbacks on no-op upsert_scene (rejected by normalizeScene)', async () => {
      const onAssetUploaded = vi.fn();
      const onAssetsDeleted = vi.fn();

      const result = await executeRoomMapActionTransaction(
        roomCode,
        {
          kind: 'upsert_scene',
          scene: makeImageScene('scene_invalid', '   ', sampleDataUrl),
        },
        masterActor,
        {
          onAssetUploaded,
          onAssetsDeleted,
        },
      );

      expect(result).not.toBeNull();
      expect(firestoreMocks.setDoc).not.toHaveBeenCalled();
      expect(firestoreMocks.deleteDoc).not.toHaveBeenCalled();
      expect(
        txSetSpy.mock.calls.filter(([ref]) => getDocPath(ref).includes('/mapAssets/')),
      ).toHaveLength(0);
      expect(txDeleteSpy).not.toHaveBeenCalled();
      expect(storedMapAssets.size).toBe(0);
      expect(onAssetUploaded).not.toHaveBeenCalled();
      expect(onAssetsDeleted).not.toHaveBeenCalled();
    });

    it('writes zero /mapAssets docs and skips callbacks when runTransaction fails', async () => {
      firestoreMocks.runTransaction.mockRejectedValueOnce(
        new Error('Firestore transaction aborted'),
      );
      const onAssetUploaded = vi.fn();
      const onAssetsDeleted = vi.fn();

      await expect(
        executeRoomMapActionTransaction(
          roomCode,
          {
            kind: 'upsert_scene',
            scene: makeImageScene('scene_tx_fail', 'Monte Luna', sampleDataUrl),
          },
          masterActor,
          {
            onAssetUploaded,
            onAssetsDeleted,
          },
        ),
      ).rejects.toThrow('Firestore transaction aborted');

      expect(firestoreMocks.setDoc).not.toHaveBeenCalled();
      expect(firestoreMocks.deleteDoc).not.toHaveBeenCalled();
      expect(storedMapAssets.size).toBe(0);
      expect(onAssetUploaded).not.toHaveBeenCalled();
      expect(onAssetsDeleted).not.toHaveBeenCalled();
    });

    it('rejects oversized or invalid map data URLs before opening runTransaction', async () => {
      const oversizedDataUrl = `data:image/png;base64,${'A'.repeat(560_000)}`;

      await expect(
        executeRoomMapActionTransaction(
          roomCode,
          {
            kind: 'upsert_scene',
            scene: makeImageScene('scene_oversized', 'Troppo Grande', oversizedDataUrl),
          },
          masterActor,
        ),
      ).rejects.toBeInstanceOf(RoomImageBudgetLimitError);

      await expect(
        executeRoomMapActionTransaction(
          roomCode,
          {
            kind: 'upsert_scene',
            scene: makeImageScene(
              'scene_bad_mime',
              'SVG Non Valido',
              'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
            ),
          },
          masterActor,
        ),
      ).rejects.toThrow('Immagine mappa non valida');

      expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();
      expect(firestoreMocks.setDoc).not.toHaveBeenCalled();
      expect(storedMapAssets.size).toBe(0);
    });

    it('recomputes orphaned assets on transaction retry when an asset is re-referenced by another scene', async () => {
      const mapState = storedRoomDoc.mapState;
      expect(mapState).toBeDefined();
      if (!mapState) return;
      const firstScene = mapState.maps[0];
      expect(firstScene).toBeDefined();
      if (!firstScene) return;

      const sharedAssetId = 'asset_shared_retry_1';
      mapState.maps[0] = {
        ...firstScene,
        backgroundKind: 'image',
        imageAssetId: sharedAssetId,
      };
      storedMapAssets.set(sharedAssetId, {
        assetId: sharedAssetId,
        sceneId: firstScene.id,
        dataUrl: 'data:image/png;base64,BBBB',
        contentType: 'image/png',
        byteSize: 3,
        updatedAt: 500,
      });

      const attemptDeletes: string[][] = [];
      let attempt = 0;

      firestoreMocks.runTransaction.mockImplementationOnce(
        async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) => {
          let lastResult: unknown;
          for (let i = 0; i < 2; i += 1) {
            attempt += 1;
            const deletesThisAttempt: string[] = [];
            const stagedAssets = new Map(storedMapAssets);
            const docForAttempt = structuredClone(storedRoomDoc);
            if (attempt === 2 && docForAttempt.mapState) {
              // Concurrent update added a second scene referencing sharedAssetId before retry
              docForAttempt.mapState.maps.push(
                makeImageScene('scene_concurrent', 'Concorrente', undefined, sharedAssetId),
              );
            }
            let updatedRoomDoc = docForAttempt;
            lastResult = await cb({
              get: async (ref: unknown) => {
                if (getDocPath(ref) === `rooms/${roomCode}`) {
                  return {
                    exists: () => true,
                    data: () => structuredClone(docForAttempt),
                  };
                }
                return { exists: () => false, data: () => undefined };
              },
              set: (ref: unknown, data: Record<string, unknown>) => {
                const path = getDocPath(ref);
                const assetMatch = path.match(/^rooms\/[^/]+\/mapAssets\/([^/]+)$/);
                if (assetMatch && assetMatch[1]) {
                  stagedAssets.set(
                    assetMatch[1],
                    structuredClone(data) as unknown as RoomMapAssetDocument,
                  );
                }
              },
              update: (ref: unknown, patch: Record<string, unknown>) => {
                if (getDocPath(ref) === `rooms/${roomCode}`) {
                  updatedRoomDoc = {
                    ...updatedRoomDoc,
                    ...structuredClone(patch),
                  } as RoomDocument;
                }
              },
              delete: (ref: unknown) => {
                const path = getDocPath(ref);
                deletesThisAttempt.push(path);
                const assetMatch = path.match(/^rooms\/[^/]+\/mapAssets\/([^/]+)$/);
                if (assetMatch && assetMatch[1]) {
                  stagedAssets.delete(assetMatch[1]);
                }
              },
            });
            attemptDeletes.push(deletesThisAttempt);
            if (attempt === 2) {
              storedRoomDoc = updatedRoomDoc;
              storedMapAssets = stagedAssets;
            }
          }
          return lastResult;
        },
      );

      const onAssetUploaded = vi.fn();
      const onAssetsDeleted = vi.fn();

      const result = await executeRoomMapActionTransaction(
        roomCode,
        {
          kind: 'patch_scene',
          mapId: firstScene.id,
          patch: {
            backgroundKind: 'image',
            imageUrl: sampleDataUrl,
          },
        },
        masterActor,
        {
          onAssetUploaded,
          onAssetsDeleted,
        },
      );

      expect(result).not.toBeNull();
      expect(attempt).toBe(2);
      // Attempt 1 staged a delete for sharedAssetId, but attempt 2 saw the concurrent reference and kept it
      expect(attemptDeletes[0]).toEqual([`rooms/${roomCode}/mapAssets/${sharedAssetId}`]);
      expect(attemptDeletes[1]).toEqual([]);
      expect(storedMapAssets.has(sharedAssetId)).toBe(true);
      expect(onAssetUploaded).toHaveBeenCalledTimes(1);
      expect(onAssetsDeleted).not.toHaveBeenCalled();
    });

    it('commits new asset and deletes replaced asset inside runTransaction, firing callbacks only post-commit', async () => {
      const mapState = storedRoomDoc.mapState;
      expect(mapState).toBeDefined();
      if (!mapState) return;
      const firstScene = mapState.maps[0];
      expect(firstScene).toBeDefined();
      if (!firstScene) return;
      const targetSceneId = firstScene.id;
      const previousAssetId = 'asset_old_bg_1';
      mapState.maps[0] = {
        ...firstScene,
        backgroundKind: 'image',
        imageAssetId: previousAssetId,
      };
      storedMapAssets.set(previousAssetId, {
        assetId: previousAssetId,
        sceneId: targetSceneId,
        dataUrl: 'data:image/png;base64,BBBB',
        contentType: 'image/png',
        byteSize: 3,
        updatedAt: 500,
      });

      const events: string[] = [];
      const onCommit = vi.fn(() => {
        events.push('tx:onCommit');
      });
      const onAssetUploaded = vi.fn((_asset: RoomMapAssetDocument) => {
        events.push('post:onAssetUploaded');
      });
      const onAssetsDeleted = vi.fn((_assetIds: string[]) => {
        events.push('post:onAssetsDeleted');
      });

      const result = await executeRoomMapActionTransaction(
        roomCode,
        {
          kind: 'patch_scene',
          mapId: targetSceneId,
          patch: {
            backgroundKind: 'image',
            imageUrl: sampleDataUrl,
          },
        },
        masterActor,
        {
          onCommit,
          onAssetUploaded,
          onAssetsDeleted,
        },
      );

      expect(result).not.toBeNull();
      expect(firestoreMocks.setDoc).not.toHaveBeenCalled();
      expect(firestoreMocks.deleteDoc).not.toHaveBeenCalled();
      expect(onCommit).toHaveBeenCalledTimes(1);
      expect(onAssetUploaded).toHaveBeenCalledTimes(1);
      const uploaded = onAssetUploaded.mock.calls[0]?.[0] as RoomMapAssetDocument;
      expect(uploaded.dataUrl).toBe(sampleDataUrl);
      expect(result?.maps[0]?.imageAssetId).toBe(uploaded.assetId);
      expect(
        txSetSpy.mock.calls.some(
          ([ref]) => getDocPath(ref) === `rooms/${roomCode}/mapAssets/${uploaded.assetId}`,
        ),
      ).toBe(true);
      expect(
        txDeleteSpy.mock.calls.some(
          ([ref]) => getDocPath(ref) === `rooms/${roomCode}/mapAssets/${previousAssetId}`,
        ),
      ).toBe(true);
      expect(storedMapAssets.has(uploaded.assetId)).toBe(true);
      expect(storedMapAssets.has(previousAssetId)).toBe(false);
      expect(onAssetsDeleted).toHaveBeenCalledWith([previousAssetId]);
      expect(events).toEqual(['tx:onCommit', 'post:onAssetUploaded', 'post:onAssetsDeleted']);
    });

    it('commits uploaded asset inside runTransaction and fires onAssetUploaded on valid upsert_scene with data URL', async () => {
      const onAssetUploaded = vi.fn();
      const onAssetsDeleted = vi.fn();

      const result = await executeRoomMapActionTransaction(
        roomCode,
        {
          kind: 'upsert_scene',
          scene: makeImageScene('scene_valid_new', 'Grotta Antica', sampleDataUrl),
          setActive: true,
        },
        masterActor,
        {
          onAssetUploaded,
          onAssetsDeleted,
        },
      );

      expect(result).not.toBeNull();
      expect(firestoreMocks.setDoc).not.toHaveBeenCalled();
      expect(firestoreMocks.deleteDoc).not.toHaveBeenCalled();
      expect(onAssetUploaded).toHaveBeenCalledTimes(1);
      const uploaded = onAssetUploaded.mock.calls[0]?.[0] as RoomMapAssetDocument;
      const inserted = result?.maps.find((m) => m.id === 'scene_valid_new');
      expect(inserted?.imageAssetId).toBe(uploaded.assetId);
      expect(inserted?.imageUrl).toBeUndefined();
      expect(
        txSetSpy.mock.calls.some(
          ([ref]) => getDocPath(ref) === `rooms/${roomCode}/mapAssets/${uploaded.assetId}`,
        ),
      ).toBe(true);
      expect(txDeleteSpy).not.toHaveBeenCalled();
      expect(storedMapAssets.has(uploaded.assetId)).toBe(true);
      expect(onAssetsDeleted).not.toHaveBeenCalled();
    });
  });
});
