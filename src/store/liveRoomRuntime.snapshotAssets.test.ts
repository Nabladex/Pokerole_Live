import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RoomMapAssetDocument, RoomMapScene } from '../types';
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
  query: vi.fn(),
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
import { parseLiveRoomSnapshotJson } from '../services/roomHelpers/scene';
import { useRoomStore } from './useRoomStore';

function getDocPath(ref: unknown): string {
  return (ref as { path?: string })?.path ?? '';
}

function makeScene(
  id: string,
  name: string,
  opts: { imageAssetId?: string; imageUrl?: string },
): RoomMapScene {
  return {
    id,
    name,
    mode: 'exploration',
    backgroundKind: 'image',
    ...(opts.imageAssetId ? { imageAssetId: opts.imageAssetId } : {}),
    ...(opts.imageUrl ? { imageUrl: opts.imageUrl } : {}),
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

describe('liveRoomRuntime — async snapshot export & restore mapAssetCache reset', () => {
  const roomCode = 'EXP-3001';
  let baseDoc: RoomDocument;
  let storedMapAssets: Map<string, RoomMapAssetDocument>;

  beforeEach(() => {
    vi.clearAllMocks();
    storedMapAssets = new Map();
    baseDoc = buildFreshRoomDocument({
      roomCode,
      hostId: 'master-1',
      masterUid: 'uid-master-1',
      trainerName: 'Prof. Oak',
      trainerRank: 'starter',
      defenseMode: 'videogame',
      patchId: 'exp-p1',
      now: 1000,
    });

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

    useRoomStore.setState({
      status: 'connected',
      roomCode,
      role: 'master',
      playerId: 'master-1',
      roomDoc: structuredClone(baseDoc),
      mapAssetUrlsById: {},
      errorMessage: null,
    });
  });

  it('pre-fetches uncached /mapAssets in parallel on exportRoomSnapshot and inlines all data URLs without dangling imageAssetId', async () => {
    const urlA = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    const urlB = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';

    storedMapAssets.set('asset-scene-a', {
      assetId: 'asset-scene-a',
      sceneId: 'scene-a',
      dataUrl: urlA,
      contentType: 'image/png',
      byteSize: urlA.length,
      updatedAt: 1500,
    });
    storedMapAssets.set('asset-scene-b', {
      assetId: 'asset-scene-b',
      sceneId: 'scene-b',
      dataUrl: urlB,
      contentType: 'image/webp',
      byteSize: urlB.length,
      updatedAt: 1500,
    });

    const docWithExternalMaps: RoomDocument = {
      ...baseDoc,
      mapState: {
        activeMapId: 'scene-a',
        round: 1,
        updatedAt: 2000,
        maps: [
          makeScene('scene-a', 'Foresta', { imageAssetId: 'asset-scene-a' }),
          makeScene('scene-b', 'Caverna', { imageAssetId: 'asset-scene-b' }),
        ],
      },
    };

    useRoomStore.setState({
      roomDoc: docWithExternalMaps,
      mapAssetUrlsById: {},
    });

    const exported = await useRoomStore.getState().exportRoomSnapshot();
    expect(exported).not.toBeNull();
    expect(exported?.missingAssetIds).toEqual([]);

    const parsed = parseLiveRoomSnapshotJson(exported!.json);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const maps = parsed.snapshot.roomData.mapState?.maps ?? [];
    expect(maps).toHaveLength(2);
    expect(maps[0].imageUrl).toBe(urlA);
    expect(maps[0].imageAssetId).toBeUndefined();
    expect(maps[1].imageUrl).toBe(urlB);
    expect(maps[1].imageAssetId).toBeUndefined();
  });

  it('completes exportRoomSnapshot and reports missingAssetIds when an asset cannot be loaded', async () => {
    const urlA = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    storedMapAssets.set('asset-ok-1', {
      assetId: 'asset-ok-1',
      sceneId: 'scene-ok',
      dataUrl: urlA,
      contentType: 'image/png',
      byteSize: urlA.length,
      updatedAt: 1500,
    });

    const docWithMissingAsset: RoomDocument = {
      ...baseDoc,
      mapState: {
        activeMapId: 'scene-ok',
        round: 1,
        updatedAt: 2000,
        maps: [
          makeScene('scene-ok', 'Valida', { imageAssetId: 'asset-ok-1' }),
          makeScene('scene-missing', 'Mancante', {
            imageAssetId: 'asset-missing-99',
          }),
        ],
      },
    };

    useRoomStore.setState({
      roomDoc: docWithMissingAsset,
      mapAssetUrlsById: {},
    });

    const exported = await useRoomStore.getState().exportRoomSnapshot();
    expect(exported).not.toBeNull();
    expect(exported?.missingAssetIds).toEqual(['asset-missing-99']);

    const parsed = parseLiveRoomSnapshotJson(exported!.json);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const maps = parsed.snapshot.roomData.mapState?.maps ?? [];
    expect(maps[0].imageUrl).toBe(urlA);
    expect(maps[0].imageAssetId).toBeUndefined();
    expect(maps[1].imageUrl).toBeUndefined();
    expect(maps[1].imageAssetId).toBe('asset-missing-99');
  });

  it('rejects exportRoomSnapshot for non-master role', async () => {
    useRoomStore.setState({
      role: 'player',
      errorMessage: null,
    });

    const exported = await useRoomStore.getState().exportRoomSnapshot();
    expect(exported).toBeNull();
    expect(useRoomStore.getState().errorMessage).toContain('Master');
  });

  it('clears stale mapAssetUrlsById and seeds newly uploaded assets after restoreRoomFromSnapshot succeeds', async () => {
    // Seed a stale cached asset in both runtime cache and store state
    storedMapAssets.set('asset-stale-old', {
      assetId: 'asset-stale-old',
      sceneId: 'old-scene',
      dataUrl: 'data:image/png;base64,AAAA',
      contentType: 'image/png',
      byteSize: 28,
      updatedAt: 1000,
    });
    await useRoomStore.getState().ensureRoomMapAssetLoaded('asset-stale-old');
    expect(useRoomStore.getState().mapAssetUrlsById['asset-stale-old']).toBe(
      'data:image/png;base64,AAAA',
    );

    const newImg = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    const rawSnapshotJson = JSON.stringify({
      format: 'pokerole-live-room-snapshot',
      version: '3.0',
      exportedAt: 3000,
      sourceRoomCode: roomCode,
      roomData: {
        players: baseDoc.players,
        wildRoster: [],
        campaignJournal: {
          pinnedSummary: '',
          objectives: [],
          entries: [],
          updatedAt: 3000,
        },
        extendedCheck: null,
        activeContest: null,
        combatLog: [],
        mapState: {
          activeMapId: 'restored-scene-1',
          round: 1,
          updatedAt: 3000,
          maps: [makeScene('restored-scene-1', 'Ripristinata', { imageUrl: newImg })],
        },
      },
    });

    firestoreMocks.runTransaction.mockImplementationOnce(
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
          set: vi.fn(),
          delete: vi.fn(),
        }),
    );

    const res = await useRoomStore
      .getState()
      .restoreRoomFromSnapshot(rawSnapshotJson);
    expect(res.ok).toBe(true);

    // Stale asset must be evicted from both Firestore and store cache
    expect(storedMapAssets.has('asset-stale-old')).toBe(false);
    const cacheUrls = useRoomStore.getState().mapAssetUrlsById;
    expect(cacheUrls['asset-stale-old']).toBeUndefined();

    // Newly offloaded asset must be seeded in store cache
    const seededEntries = Object.entries(cacheUrls);
    expect(seededEntries).toHaveLength(1);
    expect(seededEntries[0][1]).toBe(newImg);
  });
});
