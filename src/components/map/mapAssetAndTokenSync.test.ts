import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  MapToken,
  NpcTrainer,
  PokemonInstance,
  RoomMapAssetDocument,
  RoomMapScene,
} from '../../types';
import type { RoomDocument } from '../../services/roomHelpers/shared';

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
    currentUser: { uid: 'uid-player-1' } as { uid: string } | null,
  },
  ensureAuthenticated: vi.fn(
    async () => authMocks.authInstance.currentUser?.uid ?? null,
  ),
}));

interface CapturedSidebarProps {
  onAdjustTokenHp: (token: MapToken, delta: number) => void;
  onAdjustTokenWill: (token: MapToken, delta: number) => void;
  onToggleTokenStatus: (token: MapToken, statusCode: string) => void;
  onClearTokenStatuses: (token: MapToken) => void;
  onDuplicateToken: (token: MapToken) => void;
  onUploadTokenAvatar: (token: MapToken, dataUrl: string) => Promise<string | null>;
}

const sidebarCapture = vi.hoisted(() => ({
  latestProps: null as CapturedSidebarProps | null,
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

vi.mock('../../services/firebase', () => ({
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

vi.mock('../../store/useRoomStore', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../../store/useRoomStore')>();
  const wrapped = (<T,>(
    selector?: (state: ReturnType<typeof actual.useRoomStore.getState>) => T,
  ) => {
    const state = actual.useRoomStore.getState();
    return selector ? selector(state) : state;
  }) as typeof actual.useRoomStore;
  Object.assign(wrapped, actual.useRoomStore);
  return {
    ...actual,
    useRoomStore: wrapped,
  };
});

vi.mock('../../store/useGameStore', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../../store/useGameStore')>();
  const wrapped = (<T,>(
    selector?: (state: ReturnType<typeof actual.useGameStore.getState>) => T,
  ) => {
    const state = actual.useGameStore.getState();
    return selector ? selector(state) : state;
  }) as typeof actual.useGameStore;
  Object.assign(wrapped, actual.useGameStore);
  return {
    ...actual,
    useGameStore: wrapped,
  };
});

vi.mock('./MapSidebar', () => ({
  MapSidebar: (props: CapturedSidebarProps) => {
    sidebarCapture.latestProps = props;
    return null;
  },
}));

import { setLanguage, resetLanguageStoreForTests } from '../../i18n/store';
import { buildFreshRoomDocument } from '../../services/roomService';
import { useGameStore } from '../../store/useGameStore';
import { useRoomStore } from '../../store/useRoomStore';
import { MAX_ROOM_IMAGES_BYTES } from '../../utils/mapImage';
import type { GameData } from '../../hooks/useGameData';
import { MapTab } from '../MapTab';
import { MapCanvas } from './MapCanvas';
import { MapEditorModal } from './MapEditorModal';

function getDocPath(ref: unknown): string {
  return (ref as { path?: string })?.path ?? '';
}

function makeScene(overrides: Partial<RoomMapScene> = {}): RoomMapScene {
  return {
    id: 'map_test_1',
    name: 'Foresta Smeraldo',
    mode: 'tactical',
    backgroundKind: 'image',
    presetId: 'emerald-clearing',
    imageAssetId: 'asset-map-1',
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
    updatedAt: 1000,
    ...overrides,
  };
}

function makeToken(overrides: Partial<MapToken> = {}): MapToken {
  return {
    id: 'tok_1',
    kind: 'pokemon',
    name: 'Pikachu',
    affiliation: 'ally',
    ownerPlayerId: 'player-1',
    x: 20,
    y: 30,
    size: 1,
    currentHp: 5,
    maxHp: 6,
    currentWill: 3,
    maxWill: 4,
    movementCells: 4,
    initiative: 6,
    statuses: ['BRN'],
    ...overrides,
  };
}

function makePokemon(overrides: Partial<PokemonInstance> = {}): PokemonInstance {
  return {
    instanceId: 'poke-1',
    speciesId: 'pikachu',
    nickname: 'Sparky',
    rank: 'starter',
    nature: 'Hardy',
    currentHp: 5,
    currentWill: 3,
    statuses: [{ id: 'burn', kind: 'burn' }],
    attributes: {
      strength: 2,
      dexterity: 3,
      vitality: 2,
      special: 3,
      insight: 2,
    },
    skills: {},
    knownMoveIds: [],
    heldItem: undefined,
    loyalty: 2,
    happiness: 2,
    battles: 0,
    victories: 0,
    xp: 0,
    ...overrides,
  } as unknown as PokemonInstance;
}

const emptyGameData = {
  pokedex: [],
  moves: [],
  abilities: [],
  items: [],
  natures: [],
  loading: false,
  error: null,
} as unknown as GameData;

async function flushMicrotasks(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
}

describe('Map asset load status, budget display, and token sync fixes', () => {
  const roomCode = 'MAP-SYNC-1';
  let baseDoc: RoomDocument;
  let storedMapAssets: Map<string, RoomMapAssetDocument>;
  const origRoomStoreState = useRoomStore.getState();
  const origGameStoreState = useGameStore.getState();

  beforeEach(() => {
    vi.clearAllMocks();
    setLanguage('it');
    vi.stubGlobal('window', {
      setTimeout: globalThis.setTimeout.bind(globalThis),
      clearTimeout: globalThis.clearTimeout.bind(globalThis),
    });
    sidebarCapture.latestProps = null;
    storedMapAssets = new Map();
    baseDoc = buildFreshRoomDocument({
      roomCode,
      hostId: 'master-1',
      masterUid: 'uid-master-1',
      trainerName: 'Master',
      trainerRank: 'starter',
      defenseMode: 'videogame',
      patchId: 'init-1',
      now: 1000,
    });

    firestoreMocks.getDoc.mockImplementation(async (ref: unknown) => {
      const path = getDocPath(ref);
      const match = path.match(/^rooms\/[^/]+\/mapAssets\/([^/]+)$/);
      if (match) {
        const asset = storedMapAssets.get(match[1]);
        if (asset) {
          return {
            exists: () => true,
            id: match[1],
            data: () => asset,
          };
        }
        return { exists: () => false, id: match[1], data: () => undefined };
      }
      return { exists: () => false, id: '', data: () => undefined };
    });

    useRoomStore.setState({
      ...origRoomStoreState,
      status: 'connected',
      roomCode,
      role: 'player',
      playerId: 'player-1',
      roomDoc: baseDoc,
      mapAssetUrlsById: {},
      mapAssetStatusById: {},
      errorMessage: null,
    });
    useGameStore.setState(origGameStoreState);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    resetLanguageStoreForTests();
  });

  describe('useRoomStore / liveRoomRuntime mapAssetStatusById', () => {
    it('tracks loading -> error on rejection, then loading -> loaded on retry, and clears on leaveRoom', async () => {
      let rejectFirst: ((err: Error) => void) | null = null;
      let notifyStarted: (() => void) | null = null;
      const getDocStarted = new Promise<void>((resolve) => {
        notifyStarted = resolve;
      });
      firestoreMocks.getDoc.mockImplementationOnce(
        () =>
          new Promise((_, reject) => {
            rejectFirst = reject;
            notifyStarted?.();
          }),
      );

      const pending = useRoomStore
        .getState()
        .ensureRoomMapAssetLoaded('asset-retry-1');
      await getDocStarted;
      expect(useRoomStore.getState().mapAssetStatusById['asset-retry-1']).toBe(
        'loading',
      );

      rejectFirst!(new Error('network down'));
      const firstResult = await pending;
      expect(firstResult).toBeNull();
      expect(useRoomStore.getState().mapAssetStatusById['asset-retry-1']).toBe(
        'error',
      );
      expect(
        useRoomStore.getState().mapAssetUrlsById['asset-retry-1'],
      ).toBeUndefined();

      // Now seed the asset and retry
      storedMapAssets.set('asset-retry-1', {
        assetId: 'asset-retry-1',
        sceneId: 'map_test_1',
        dataUrl: 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4',
        contentType: 'image/webp',
        byteSize: 40,
        updatedAt: 2000,
      });
      const retryResult = await useRoomStore
        .getState()
        .ensureRoomMapAssetLoaded('asset-retry-1');
      expect(retryResult).toBe('data:image/webp;base64,UklGRh4AAABXRUJQVlA4');
      expect(useRoomStore.getState().mapAssetStatusById['asset-retry-1']).toBe(
        'loaded',
      );
      expect(useRoomStore.getState().mapAssetUrlsById['asset-retry-1']).toBe(
        'data:image/webp;base64,UklGRh4AAABXRUJQVlA4',
      );

      // Clearing room resets both url cache and status map
      await useRoomStore.getState().leaveRoom();
      expect(useRoomStore.getState().mapAssetUrlsById).toEqual({});
      expect(useRoomStore.getState().mapAssetStatusById).toEqual({});
    });

    it('records error status when fetchRoomMapAsset returns no dataUrl', async () => {
      const result = await useRoomStore
        .getState()
        .ensureRoomMapAssetLoaded('asset-missing-1');
      expect(result).toBeNull();
      expect(
        useRoomStore.getState().mapAssetStatusById['asset-missing-1'],
      ).toBe('error');
    });
  });

  describe('MapCanvas loading and error overlays', () => {
    const baseCanvasProps = {
      scene: makeScene(),
      isMaster: false,
      isRoomLive: true,
      currentPlayerId: 'player-1',
      activeTool: 'select' as const,
      activeTerrainBrush: null,
      fogBrushMode: 'cover' as const,
      selectedTokenId: null,
      onSelectToken: vi.fn(),
      onMoveToken: vi.fn(),
      onClickHotspot: vi.fn(),
      onCreateHotspotAt: vi.fn(),
      onToggleTerrainCell: vi.fn(),
      onToggleFogCell: vi.fn(),
      onSendPing: vi.fn(),
      onToggleGrid: vi.fn(),
    };

    it('renders loading overlay instead of MapPresetSvg when asset is loading', () => {
      const html = renderToStaticMarkup(
        createElement(MapCanvas, {
          ...baseCanvasProps,
          resolvedImageUrl: undefined,
          resolvedImageStatus: 'loading',
        }),
      );
      expect(html).toContain('Caricamento immagine mappa in corso');
      expect(html).not.toContain('<svg viewBox="0 0 900 600"');
    });

    it('renders error alert and retry button instead of MapPresetSvg when asset fails to load', () => {
      const onRetry = vi.fn();
      const html = renderToStaticMarkup(
        createElement(MapCanvas, {
          ...baseCanvasProps,
          resolvedImageUrl: undefined,
          resolvedImageStatus: 'error',
          onRetryImageLoad: onRetry,
        }),
      );
      expect(html).toContain('role="alert"');
      expect(html).toContain('Impossibile caricare l&#x27;immagine della mappa.');
      expect(html).toContain('Riprova');
      expect(html).not.toContain('<svg viewBox="0 0 900 600"');
    });

    it('renders the map image when resolvedImageUrl is present', () => {
      const html = renderToStaticMarkup(
        createElement(MapCanvas, {
          ...baseCanvasProps,
          resolvedImageUrl: 'data:image/webp;base64,AAAA',
          resolvedImageStatus: 'loaded',
        }),
      );
      expect(html).toContain('src="data:image/webp;base64,AAAA"');
      expect(html).not.toContain('Caricamento immagine mappa in corso');
      expect(html).not.toContain('Riprova');
    });
  });

  describe('MapEditorModal Live Room budget calculation', () => {
    it('excludes offloaded map background bytes from the root room budget in Live Room mode', () => {
      const bigDataUrl = `data:image/webp;base64,${'A'.repeat(160_000)}`; // ~120 KB
      const editingMap = makeScene({
        imageUrl: bigDataUrl,
        imageAssetId: undefined,
      });
      const expectedMaxKb = Math.round(MAX_ROOM_IMAGES_BYTES / 1024);
      const expectedRemainingKb = Math.floor(MAX_ROOM_IMAGES_BYTES / 1024);

      const liveHtml = renderToStaticMarkup(
        createElement(MapEditorModal, {
          open: true,
          editingMap,
          allMaps: [],
          isRoomLive: true,
          onClose: vi.fn(),
          onSave: vi.fn(async () => true),
        }),
      );
      // baseImagesBytes is 0; offloaded currentImgBytes (~120 KB) must NOT be added
      expect(liveHtml).toContain(
        `Budget stanza: 0 / ${expectedMaxKb} KB (rimanenti: ${expectedRemainingKb} KB)`,
      );

      const localHtml = renderToStaticMarkup(
        createElement(MapEditorModal, {
          open: true,
          editingMap,
          allMaps: [],
          isRoomLive: false,
          onClose: vi.fn(),
          onSave: vi.fn(async () => true),
        }),
      );
      // Local mode still counts currentImgBytes
      expect(localHtml).not.toContain('Immagini locali: 0 KB');
      expect(localHtml).toMatch(/Immagini locali: 1\d\d KB/);
    });
  });

  describe('MapTab fallback token sync short-circuiting & NPC duplicate unlinking', () => {
    function renderMapTabAndCaptureSidebar(opts: {
      role: 'player' | 'master';
      scene: RoomMapScene;
      team?: PokemonInstance[];
      npcRoster?: NpcTrainer[];
    }) {
      const playerId = opts.role === 'master' ? 'master-1' : 'player-1';
      const roomDoc: RoomDocument = {
        ...baseDoc,
        hostId: 'master-1',
        players: {
          ...baseDoc.players,
          'player-1': {
            playerId: 'player-1',
            trainerName: 'Ash',
            trainerRank: 'starter',
            team: opts.team ?? [],
            pcBox: [],
            money: 0,
            inventory: {},
            megaCharges: 0,
            pokedex: { seenSpeciesIds: [], caughtSpeciesIds: [] },
            eggs: [],
            ribbons: [],
            badges: 0,
            badgeList: [],
            trainerSheet: {
              name: 'Ash',
              rank: 'starter',
              currentHp: 4,
              currentWill: 3,
              statuses: [{ id: 'burn', kind: 'burn' }],
            } as unknown as RoomDocument['players'][string]['trainerSheet'],
            joinedAt: 1000,
            updatedAt: 1000,
          } as unknown as RoomDocument['players'][string],
        },
        npcRoster: opts.npcRoster ?? [],
        mapState: {
          activeMapId: opts.scene.id,
          maps: [opts.scene],
          round: 1,
          activeTurnTokenId: null,
          updatedAt: 1000,
        },
      };

      const patchRoomMapToken = vi.fn(async () => false);
      const upsertRoomMapToken = vi.fn(async () => true);
      const updateRoomPokemon = vi.fn(async () => false);
      const saveRoomNpcTrainer = vi.fn(async () => true);
      const masterUpdateRoomPlayerTrainer = vi.fn(async () => ({
        ok: false,
        reason: 'write rejected',
      }));

      useRoomStore.setState({
        ...origRoomStoreState,
        status: 'connected',
        roomCode,
        role: opts.role,
        playerId,
        roomDoc,
        mapAssetUrlsById: {},
        mapAssetStatusById: {},
        patchRoomMapToken,
        upsertRoomMapToken,
        updateRoomPokemon,
        saveRoomNpcTrainer,
        masterUpdateRoomPlayerTrainer,
      });

      const updateLocalTrainer = vi.fn();
      const saveNpcTrainer = vi.fn();
      useGameStore.setState({
        ...origGameStoreState,
        team: opts.team ?? [],
        updateTrainer: updateLocalTrainer,
        saveNpcTrainer,
      });

      renderToStaticMarkup(createElement(MapTab, { data: emptyGameData }));
      expect(sidebarCapture.latestProps).not.toBeNull();

      return {
        sidebar: sidebarCapture.latestProps!,
        patchRoomMapToken,
        upsertRoomMapToken,
        updateRoomPokemon,
        saveRoomNpcTrainer,
        masterUpdateRoomPlayerTrainer,
        updateLocalTrainer,
        saveNpcTrainer,
      };
    }

    it('handleAdjustTokenHp and handleAdjustTokenWill short-circuit when patchTokenAction returns false', async () => {
      const poke = makePokemon();
      const pokeToken = makeToken({
        id: 'tok_poke',
        kind: 'pokemon',
        linkedPokemonRefId: 'player-1:poke-1',
      });
      const trainerToken = makeToken({
        id: 'tok_trainer',
        kind: 'trainer',
        linkedTrainerPlayerId: 'player-1',
      });
      const scene = makeScene({
        backgroundKind: 'preset',
        tokens: [pokeToken, trainerToken],
      });

      const ctx = renderMapTabAndCaptureSidebar({
        role: 'player',
        scene,
        team: [poke],
      });

      await ctx.sidebar.onAdjustTokenHp(pokeToken, -1);
      await flushMicrotasks();
      expect(ctx.patchRoomMapToken).toHaveBeenCalledTimes(1);
      expect(ctx.updateRoomPokemon).not.toHaveBeenCalled();

      await ctx.sidebar.onAdjustTokenHp(trainerToken, -1);
      await flushMicrotasks();
      expect(ctx.patchRoomMapToken).toHaveBeenCalledTimes(2);
      expect(ctx.updateLocalTrainer).not.toHaveBeenCalled();

      await ctx.sidebar.onAdjustTokenWill(pokeToken, -1);
      await flushMicrotasks();
      expect(ctx.patchRoomMapToken).toHaveBeenCalledTimes(3);
      expect(ctx.updateRoomPokemon).not.toHaveBeenCalled();

      await ctx.sidebar.onAdjustTokenWill(trainerToken, -1);
      await flushMicrotasks();
      expect(ctx.patchRoomMapToken).toHaveBeenCalledTimes(4);
      expect(ctx.updateLocalTrainer).not.toHaveBeenCalled();
    });

    it('handleToggleTokenStatus and handleClearTokenStatuses short-circuit when sheet update returns false', async () => {
      const poke = makePokemon();
      const pokeToken = makeToken({
        id: 'tok_poke_status',
        kind: 'pokemon',
        linkedPokemonRefId: 'player-1:poke-1',
      });
      const scene = makeScene({
        backgroundKind: 'preset',
        tokens: [pokeToken],
      });

      const ctx = renderMapTabAndCaptureSidebar({
        role: 'player',
        scene,
        team: [poke],
      });

      await ctx.sidebar.onToggleTokenStatus(pokeToken, 'PAR');
      await flushMicrotasks();
      expect(ctx.updateRoomPokemon).toHaveBeenCalledTimes(1);
      expect(ctx.patchRoomMapToken).not.toHaveBeenCalled();

      await ctx.sidebar.onClearTokenStatuses(pokeToken);
      await flushMicrotasks();
      expect(ctx.updateRoomPokemon).toHaveBeenCalledTimes(2);
      expect(ctx.patchRoomMapToken).not.toHaveBeenCalled();
    });

    it('handleDuplicateToken clears linkedNpcId, linkedPokemonRefId, and linkedTrainerPlayerId and avatar upload on copy does not overwrite NPC', async () => {
      const npc: NpcTrainer = {
        id: 'npc-1',
        name: 'Team Rocket Grunt',
        role: 'Antagonista',
        notes: '',
        team: [],
        avatarUrl: 'data:image/webp;base64,ORIG',
      } as unknown as NpcTrainer;

      const npcToken = makeToken({
        id: 'tok_npc_orig',
        kind: 'npc',
        name: 'Team Rocket Grunt',
        affiliation: 'npc',
        linkedNpcId: 'npc-1',
        linkedPokemonRefId: 'npc:npc-1:p1',
        linkedTrainerPlayerId: 'player-1',
      });

      const scene = makeScene({
        backgroundKind: 'preset',
        tokens: [npcToken],
      });

      const ctx = renderMapTabAndCaptureSidebar({
        role: 'master',
        scene,
        npcRoster: [npc],
      });

      await ctx.sidebar.onDuplicateToken(npcToken);
      await flushMicrotasks();

      expect(ctx.upsertRoomMapToken).toHaveBeenCalledTimes(1);
      const duplicatedToken = (
        ctx.upsertRoomMapToken.mock.calls[0] as unknown as [string, MapToken]
      )[1];
      expect(duplicatedToken.id).not.toBe(npcToken.id);
      expect(duplicatedToken.linkedNpcId).toBeUndefined();
      expect(duplicatedToken.linkedPokemonRefId).toBeUndefined();
      expect(duplicatedToken.linkedTrainerPlayerId).toBeUndefined();

      // Re-render MapTab with the duplicated token on the scene and upload an avatar to it
      const sceneWithCopy = makeScene({
        backgroundKind: 'preset',
        tokens: [npcToken, duplicatedToken],
      });
      const ctx2 = renderMapTabAndCaptureSidebar({
        role: 'master',
        scene: sceneWithCopy,
        npcRoster: [npc],
      });
      ctx2.patchRoomMapToken.mockResolvedValueOnce(true);

      const err = await ctx2.sidebar.onUploadTokenAvatar(
        duplicatedToken,
        'data:image/webp;base64,NEWCOPY',
      );
      expect(err).toBeNull();
      expect(ctx2.saveRoomNpcTrainer).not.toHaveBeenCalled();
      expect(ctx2.saveNpcTrainer).not.toHaveBeenCalled();
      expect(ctx2.patchRoomMapToken).toHaveBeenCalledWith(
        sceneWithCopy.id,
        duplicatedToken.id,
        { customImageUrl: 'data:image/webp;base64,NEWCOPY' },
      );
    });
  });
});
