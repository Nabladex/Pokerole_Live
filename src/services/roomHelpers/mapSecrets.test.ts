import { beforeEach, describe, expect, it, vi } from 'vitest';

const firestoreMocks = vi.hoisted(() => ({
  runTransaction: vi.fn(),
  updateDoc: vi.fn(),
  deleteDoc: vi.fn(),
  onSnapshot: vi.fn(),
}));

const authMocks = vi.hoisted(() => ({
  authInstance: {
    currentUser: { uid: 'master-uid-1' } as { uid: string } | null,
  },
  signInAnonymously: vi.fn(async () => ({
    user: { uid: 'master-uid-1' },
  })),
}));

vi.mock('firebase/firestore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('firebase/firestore')>();
  return {
    ...actual,
    runTransaction: firestoreMocks.runTransaction,
    updateDoc: firestoreMocks.updateDoc,
    deleteDoc: firestoreMocks.deleteDoc,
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

import {
  RoomDocumentSizeLimitError,
  assertRoomDocumentWithinLimit,
  buildFreshRoomDocument,
  executeRoomMapActionTransaction,
  extractSubcollectionPlayerEntry,
  isSafeSubcollectionPlayerId,
  mutateRoomMapStateTransaction,
  restoreRoomFromSnapshotTransaction,
  subscribeToRoom,
  validateAndApplyRoomIntent,
} from '../roomService';
import {
  applySetFogCells,
  applyUpsertMapHotspot,
  applyUpsertMapToken,
  createDefaultRoomMapState,
  exportLiveRoomSnapshotJson,
  mergeMapStateWithSecrets,
  normalizeRoomDocument,
  normalizeRoomMapSecrets,
  parseLiveRoomSnapshotJson,
  splitMapStateForPersistence,
  stripUndefined,
  type RoomDocument,
} from './index';
import {
  estimateSerializedDocumentBytes,
  validateMapTokenAvatarRoomBudget,
  validateTrainerAvatarRoomBudget,
} from '../../utils/mapImage';
import { useRoomStore } from '../../store/useRoomStore';
import type { MapHotspot, MapToken, RoomMapSecretsDocument } from '../../types';

const GM_NOTE_MARKER = 'GM_SECRET_NOTE_MARKER_7F3A';
const HIDDEN_HOTSPOT_MARKER = 'GM_HIDDEN_TRAP_MARKER_9B2C';
const HIDDEN_TOKEN_MARKER = 'GM_HIDDEN_BOSS_MARKER_4D1E';
const FOG_TOKEN_MARKER = 'GM_FOG_AMBUSH_MARKER_8C5F';

function getDocPath(ref: unknown): string {
  if (ref && typeof ref === 'object' && 'path' in ref) {
    return String((ref as { path: unknown }).path);
  }
  return '';
}

function makeRoomDoc(roomCode: string, now = 1000): RoomDocument {
  return buildFreshRoomDocument({
    roomCode,
    hostId: 'master-1',
    masterUid: 'master-uid-1',
    trainerName: 'Master',
    trainerRank: 'starter',
    defenseMode: 'videogame',
    patchId: 'patch-init',
    now,
  });
}

describe('Master-only map secrets isolation', () => {
  beforeEach(async () => {
    firestoreMocks.runTransaction.mockReset();
    firestoreMocks.updateDoc.mockReset();
    firestoreMocks.updateDoc.mockResolvedValue(undefined);
    firestoreMocks.deleteDoc.mockReset();
    firestoreMocks.deleteDoc.mockResolvedValue(undefined);
    firestoreMocks.onSnapshot.mockReset();
    authMocks.authInstance.currentUser = { uid: 'master-uid-1' };

    await useRoomStore.getState().leaveRoom();
    useRoomStore.setState({
      playerId: 'master-1',
      roomCode: null,
      role: null,
      status: 'disconnected',
      roomDoc: null,
      errorMessage: null,
    });
  });

  describe('splitMapStateForPersistence and mergeMapStateWithSecrets', () => {
    it('splits gmNotes, hiddenFromPlayers entities, and fog-covered entities into secrets and merges them back cleanly', () => {
      const now = 2000;
      const base = createDefaultRoomMapState(now);
      const mapId = base.activeMapId;

      let full = applyUpsertMapHotspot(
        base,
        mapId,
        {
          id: 'hs-public-note',
          label: 'Public Shrine',
          kind: 'info',
          x: 60,
          y: 60,
          description: 'Visible to everyone',
          gmNotes: GM_NOTE_MARKER,
        },
        now + 1,
      );
      full = applyUpsertMapHotspot(
        full,
        mapId,
        {
          id: 'hs-hidden',
          label: HIDDEN_HOTSPOT_MARKER,
          kind: 'info',
          x: 42,
          y: 55,
          gmNotes: 'Hidden trap details',
          hiddenFromPlayers: true,
        },
        now + 2,
      );
      full = applyUpsertMapToken(
        full,
        mapId,
        {
          id: 'tok-hidden',
          kind: 'pokemon',
          name: HIDDEN_TOKEN_MARKER,
          affiliation: 'enemy',
          x: 50,
          y: 50,
          size: 1,
          currentHp: 10,
          maxHp: 10,
          movementCells: 4,
          initiative: 12,
          statuses: [],
          hiddenFromPlayers: true,
        },
        now + 3,
      );
      full = applyUpsertMapToken(
        full,
        mapId,
        {
          id: 'tok-fog',
          kind: 'pokemon',
          name: FOG_TOKEN_MARKER,
          affiliation: 'wild',
          x: 5,
          y: 5,
          size: 1,
          currentHp: 8,
          maxHp: 8,
          movementCells: 4,
          initiative: 9,
          statuses: [],
        },
        now + 4,
      );
      full = applySetFogCells(full, mapId, ['0_0'], true, now + 5);

      const { publicMapState, secrets, hasSecrets } = splitMapStateForPersistence(
        full,
        now + 5,
      );

      expect(hasSecrets).toBe(true);
      const serializedPublic = JSON.stringify(publicMapState);
      expect(serializedPublic).not.toContain(GM_NOTE_MARKER);
      expect(serializedPublic).not.toContain(HIDDEN_HOTSPOT_MARKER);
      expect(serializedPublic).not.toContain(HIDDEN_TOKEN_MARKER);
      expect(serializedPublic).not.toContain(FOG_TOKEN_MARKER);
      expect(serializedPublic).not.toContain('gmNotes');
      expect(serializedPublic).not.toContain('hiddenFromPlayers');

      const publicScene = publicMapState.maps.find((m) => m.id === mapId)!;
      expect(publicScene.hotspots.some((h) => h.id === 'hs-public-note')).toBe(true);
      expect(publicScene.hotspots.some((h) => h.id === 'hs-hidden')).toBe(false);
      expect(publicScene.tokens).toHaveLength(0);

      expect(secrets.scenes[mapId]?.hotspotGmNotes?.['hs-public-note']).toBe(
        GM_NOTE_MARKER,
      );
      expect(secrets.scenes[mapId]?.hiddenHotspots?.['hs-hidden']?.label).toBe(
        HIDDEN_HOTSPOT_MARKER,
      );
      expect(secrets.scenes[mapId]?.hiddenTokens?.['tok-hidden']?.name).toBe(
        HIDDEN_TOKEN_MARKER,
      );
      expect(secrets.scenes[mapId]?.hiddenTokens?.['tok-fog']?.name).toBe(
        FOG_TOKEN_MARKER,
      );

      // Merging restores full Master view
      const merged = mergeMapStateWithSecrets(publicMapState, secrets);
      const mergedScene = merged.maps.find((m) => m.id === mapId)!;
      expect(
        mergedScene.hotspots.find((h) => h.id === 'hs-public-note')?.gmNotes,
      ).toBe(GM_NOTE_MARKER);
      expect(
        mergedScene.hotspots.find((h) => h.id === 'hs-hidden')?.hiddenFromPlayers,
      ).toBe(true);
      expect(mergedScene.tokens.map((t) => t.id).sort()).toEqual([
        'tok-fog',
        'tok-hidden',
      ]);

      // Legacy room without secrets preserves publicState as-is
      expect(mergeMapStateWithSecrets(publicMapState, null)).toEqual(publicMapState);
      expect(normalizeRoomMapSecrets(makeRoomDoc('LEG-1'))).toBeNull();
    });

    it('keeps alreadyNormalized: true identical to default normalization, including activeTurnTokenId omission', () => {
      const now = 3000;
      const base = createDefaultRoomMapState(now);
      const mapId = base.activeMapId;
      let full = applyUpsertMapHotspot(
        base,
        mapId,
        {
          id: 'hs-pub',
          label: 'Shrine',
          kind: 'info',
          x: 65,
          y: 65,
          gmNotes: GM_NOTE_MARKER,
        },
        now + 1,
      );
      full = applyUpsertMapToken(
        full,
        mapId,
        {
          id: 'tok-hid',
          kind: 'pokemon',
          name: HIDDEN_TOKEN_MARKER,
          affiliation: 'enemy',
          x: 40,
          y: 40,
          size: 1,
          currentHp: 10,
          maxHp: 10,
          movementCells: 4,
          initiative: 12,
          statuses: [],
          hiddenFromPlayers: true,
        },
        now + 2,
      );
      full = applySetFogCells(full, mapId, ['0_0'], true, now + 3);

      const defaultSplit = splitMapStateForPersistence(full, now + 3);
      const fastSplit = splitMapStateForPersistence(full, now + 3, {
        alreadyNormalized: true,
      });
      expect(fastSplit).toEqual(defaultSplit);

      const defaultMerged = mergeMapStateWithSecrets(
        defaultSplit.publicMapState,
        defaultSplit.secrets,
      );
      const fastMerged = mergeMapStateWithSecrets(
        fastSplit.publicMapState,
        fastSplit.secrets,
        { alreadyNormalized: true },
      );
      expect(fastMerged).toEqual(defaultMerged);
      expect(
        mergeMapStateWithSecrets(defaultSplit.publicMapState, null, {
          alreadyNormalized: true,
        }),
      ).toEqual(defaultSplit.publicMapState);

      // Verify identical omission when activeTurnTokenId is absent on the input
      const fullWithoutActiveTurn = { ...full };
      delete fullWithoutActiveTurn.activeTurnTokenId;
      const splitDefaultNoTurn = splitMapStateForPersistence(
        fullWithoutActiveTurn,
        now + 4,
      );
      const splitFastNoTurn = splitMapStateForPersistence(
        fullWithoutActiveTurn,
        now + 4,
        { alreadyNormalized: true },
      );
      expect('activeTurnTokenId' in splitDefaultNoTurn.publicMapState).toBe(false);
      expect('activeTurnTokenId' in splitFastNoTurn.publicMapState).toBe(false);
      expect(splitFastNoTurn).toEqual(splitDefaultNoTurn);

      const mergedDefaultNoTurn = mergeMapStateWithSecrets(
        splitDefaultNoTurn.publicMapState,
        splitDefaultNoTurn.secrets,
      );
      const mergedFastNoTurn = mergeMapStateWithSecrets(
        splitFastNoTurn.publicMapState,
        splitFastNoTurn.secrets,
        { alreadyNormalized: true },
      );
      expect('activeTurnTokenId' in mergedDefaultNoTurn).toBe(false);
      expect('activeTurnTokenId' in mergedFastNoTurn).toBe(false);
      expect(mergedFastNoTurn).toEqual(mergedDefaultNoTurn);
    });

    it('preserves input scene references for unchanged scenes and returns publicState when no overrides apply under alreadyNormalized: true', () => {
      const base = createDefaultRoomMapState(1000);
      const scene0 = { ...structuredClone(base.maps[0]!), id: 'scene_0', name: 'Scena 0' };
      const scene1 = { ...structuredClone(base.maps[0]!), id: 'scene_1', name: 'Scena 1' };
      const scene2 = { ...structuredClone(base.maps[0]!), id: 'scene_2', name: 'Scena 2' };
      const publicState = {
        ...base,
        activeMapId: 'scene_0',
        maps: [scene0, scene1, scene2],
      };

      const secretsWithOverride: RoomMapSecretsDocument = {
        version: 1,
        updatedAt: 1001,
        scenes: {
          scene_1: {
            hiddenTokens: {
              'tok-hidden': {
                id: 'tok-hidden',
                name: 'Hidden',
                kind: 'npc',
                affiliation: 'enemy',
                x: 20,
                y: 20,
                size: 1,
                currentHp: 10,
                maxHp: 10,
                movementCells: 4,
                initiative: 8,
                statuses: [],
                hiddenFromPlayers: true,
              },
            },
          },
          scene_2: {
            // Empty scene secret entry produces no overrides
            hiddenTokens: {},
          },
        },
      };

      const merged = mergeMapStateWithSecrets(publicState, secretsWithOverride, {
        alreadyNormalized: true,
      });
      expect(merged).not.toBe(publicState);
      expect(merged.maps[0]).toBe(scene0);
      expect(merged.maps[1]).not.toBe(scene1);
      expect(merged.maps[2]).toBe(scene2);

      // When secrets have no effective overrides for any scene, return exact publicState
      const noOpSecrets: RoomMapSecretsDocument = {
        version: 1,
        updatedAt: 1002,
        scenes: {
          scene_2: { hiddenTokens: {} },
        },
      };
      expect(
        mergeMapStateWithSecrets(publicState, noOpSecrets, {
          alreadyNormalized: true,
        }),
      ).toBe(publicState);
    });

    it('matches stripped byte counts and RoomDocumentSizeLimitError when arrays contain undefined', () => {
      const docWithUndefineds = {
        id: 'room-size-parity',
        optionalMissing: undefined,
        items: ['alpha', undefined, 'beta', [1, undefined, 2]],
        nested: {
          keep: 'ok',
          drop: undefined,
          list: [undefined, { a: 1, b: undefined }, undefined],
        },
      };

      const strippedBytes = estimateSerializedDocumentBytes(
        stripUndefined(docWithUndefineds),
      );
      const directBytes = estimateSerializedDocumentBytes(docWithUndefineds);
      expect(directBytes).toBe(strippedBytes);
      expect(assertRoomDocumentWithinLimit(docWithUndefineds, strippedBytes)).toBe(
        strippedBytes,
      );

      let caught: unknown = null;
      try {
        assertRoomDocumentWithinLimit(docWithUndefineds, strippedBytes - 1);
      } catch (err) {
        caught = err;
      }
      expect(caught).toBeInstanceOf(RoomDocumentSizeLimitError);
      expect((caught as RoomDocumentSizeLimitError).projectedBytes).toBe(
        strippedBytes,
      );
    });
  });

  describe('mutateRoomMapStateTransaction + subscribeToRoom security boundary', () => {
    it('strips gmNotes, hiddenFromPlayers entities, and fog-covered tokens from /rooms/{roomCode} and projects public fields on reveal/unfog', async () => {
      const roomCode = 'SEC-1001';
      const now = 5000;
      const store = new Map<string, Record<string, unknown>>();
      const initialDoc = makeRoomDoc(roomCode, now);
      store.set(`rooms/${roomCode}`, structuredClone(initialDoc) as unknown as Record<string, unknown>);

      firestoreMocks.runTransaction.mockImplementation(
        async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
          cb({
            get: async (ref: unknown) => {
              const p = getDocPath(ref);
              const val = store.get(p);
              return {
                exists: () => val !== undefined,
                data: () => structuredClone(val),
              };
            },
            update: (ref: unknown, fields: Record<string, unknown>) => {
              const p = getDocPath(ref);
              const prev = store.get(p) ?? {};
              store.set(p, { ...prev, ...structuredClone(fields) });
            },
            set: (ref: unknown, data: Record<string, unknown>) => {
              store.set(getDocPath(ref), structuredClone(data));
            },
          }),
      );

      const activeMapId = initialDoc.mapState!.activeMapId;

      // Master saves hidden hotspot with gmNotes, hidden token, and fog-covered token
      const masterResult = await mutateRoomMapStateTransaction(roomCode, (prev) => {
        let next = applyUpsertMapHotspot(
          prev,
          activeMapId,
          {
            id: 'hs-secret-1',
            label: HIDDEN_HOTSPOT_MARKER,
            kind: 'info',
            x: 42,
            y: 55,
            description: 'Trap description',
            gmNotes: GM_NOTE_MARKER,
            hiddenFromPlayers: true,
          },
          now + 1,
        );
        next = applyUpsertMapToken(
          next,
          activeMapId,
          {
            id: 'tok-hidden-1',
            kind: 'pokemon',
            name: HIDDEN_TOKEN_MARKER,
            affiliation: 'enemy',
            x: 20,
            y: 30,
            size: 1,
            currentHp: 10,
            maxHp: 10,
            movementCells: 4,
            initiative: 12,
            statuses: [],
            hiddenFromPlayers: true,
          },
          now + 2,
        );
        next = applyUpsertMapToken(
          next,
          activeMapId,
          {
            id: 'tok-fog-1',
            kind: 'pokemon',
            name: FOG_TOKEN_MARKER,
            affiliation: 'wild',
            x: 5,
            y: 5,
            size: 1,
            currentHp: 8,
            maxHp: 8,
            movementCells: 4,
            initiative: 9,
            statuses: [],
          },
          now + 3,
        );
        return applySetFogCells(next, activeMapId, ['0_0'], true, now + 4);
      });

      expect(masterResult).not.toBeNull();
      // Master receives full state back
      const masterScene = masterResult!.maps.find((m) => m.id === activeMapId)!;
      expect(masterScene.hotspots.find((h) => h.id === 'hs-secret-1')?.gmNotes).toBe(
        GM_NOTE_MARKER,
      );
      expect(masterScene.tokens.map((t) => t.id).sort()).toEqual([
        'tok-fog-1',
        'tok-hidden-1',
      ]);

      // Player subscribes to /rooms/{roomCode} and must not receive any secret marker
      firestoreMocks.onSnapshot.mockImplementationOnce(
        (ref: unknown, _opts: unknown, onNext: (snap: unknown) => void) => {
          const data = store.get(getDocPath(ref));
          onNext({
            exists: () => data !== undefined,
            data: () => structuredClone(data),
            metadata: { fromCache: false, hasPendingWrites: false },
          });
          return vi.fn();
        },
      );

      let deliveredToPlayer: RoomDocument | null = null;
      subscribeToRoom(
        roomCode,
        (ev) => {
          deliveredToPlayer = ev.data;
        },
        vi.fn(),
      );

      expect(deliveredToPlayer).not.toBeNull();
      const playerJson = JSON.stringify(deliveredToPlayer);
      expect(playerJson).not.toContain(GM_NOTE_MARKER);
      expect(playerJson).not.toContain(HIDDEN_HOTSPOT_MARKER);
      expect(playerJson).not.toContain(HIDDEN_TOKEN_MARKER);
      expect(playerJson).not.toContain(FOG_TOKEN_MARKER);

      // Secrets document holds the private entities
      const secretsDoc = store.get(
        `rooms/${roomCode}/masterPrivate/mapSecrets`,
      ) as unknown as RoomMapSecretsDocument;
      expect(secretsDoc).toBeDefined();
      expect(secretsDoc.scenes[activeMapId]?.hiddenHotspots?.['hs-secret-1']?.gmNotes).toBe(
        GM_NOTE_MARKER,
      );
      expect(secretsDoc.scenes[activeMapId]?.hiddenTokens?.['tok-hidden-1']?.name).toBe(
        HIDDEN_TOKEN_MARKER,
      );
      expect(secretsDoc.scenes[activeMapId]?.hiddenTokens?.['tok-fog-1']?.name).toBe(
        FOG_TOKEN_MARKER,
      );

      // Master clears hiddenFromPlayers and removes covering fog cell '0_0'
      const revealedResult = await mutateRoomMapStateTransaction(roomCode, (prev) => {
        const scene = prev.maps.find((m) => m.id === activeMapId)!;
        const hs = scene.hotspots.find((h) => h.id === 'hs-secret-1')!;
        const tok = scene.tokens.find((t) => t.id === 'tok-hidden-1')!;
        let next = applyUpsertMapHotspot(
          prev,
          activeMapId,
          { ...hs, hiddenFromPlayers: false },
          now + 10,
        );
        next = applyUpsertMapToken(
          next,
          activeMapId,
          { ...tok, hiddenFromPlayers: false },
          now + 11,
        );
        return applySetFogCells(next, activeMapId, [], true, now + 12);
      });

      // Master still sees gmNotes on the now-revealed hotspot
      expect(
        revealedResult!.maps
          .find((m) => m.id === activeMapId)!
          .hotspots.find((h) => h.id === 'hs-secret-1')?.gmNotes,
      ).toBe(GM_NOTE_MARKER);

      // Public /rooms/{roomCode}.mapState now projects the revealed entities, WITHOUT gmNotes
      const publicRoomAfterReveal = store.get(`rooms/${roomCode}`) as unknown as RoomDocument;
      const publicJsonAfterReveal = JSON.stringify(publicRoomAfterReveal);
      expect(publicJsonAfterReveal).toContain(HIDDEN_HOTSPOT_MARKER);
      expect(publicJsonAfterReveal).toContain(HIDDEN_TOKEN_MARKER);
      expect(publicJsonAfterReveal).toContain(FOG_TOKEN_MARKER);
      expect(publicJsonAfterReveal).not.toContain(GM_NOTE_MARKER);
      expect(publicJsonAfterReveal).not.toContain('gmNotes');

      // Secrets document now retains only hotspotGmNotes for hs-secret-1 (no hiddenTokens / hiddenHotspots)
      const secretsAfterReveal = store.get(
        `rooms/${roomCode}/masterPrivate/mapSecrets`,
      ) as unknown as RoomMapSecretsDocument;
      expect(secretsAfterReveal.scenes[activeMapId]?.hiddenTokens).toBeUndefined();
      expect(secretsAfterReveal.scenes[activeMapId]?.hiddenHotspots).toBeUndefined();
      expect(
        secretsAfterReveal.scenes[activeMapId]?.hotspotGmNotes?.['hs-secret-1'],
      ).toBe(GM_NOTE_MARKER);
    });
  });

  describe('player-initiated map updates without Master-private access', () => {
    it('moves owned token and sends pings without reading or overwriting masterPrivate/mapSecrets', async () => {
      const roomCode = 'SEC-2002';
      const now = 6000;
      const baseDoc = makeRoomDoc(roomCode, now);
      const activeMapId = baseDoc.mapState!.activeMapId;
      const playerToken: MapToken = {
        id: 'tok-player-1',
        kind: 'pokemon',
        name: 'Pikachu',
        affiliation: 'ally',
        ownerPlayerId: 'player-1',
        x: 30,
        y: 30,
        size: 1,
        currentHp: 6,
        maxHp: 6,
        movementCells: 4,
        initiative: 10,
        statuses: [],
      };
      baseDoc.players['player-1'] = {
        playerId: 'player-1',
        authUid: 'uid-player-1',
        trainerName: 'Ash',
        trainerRank: 'starter',
        role: 'player',
        team: [],
        joinedAt: now,
        updatedAt: now,
        lastPatchId: 'p1-init',
      };
      baseDoc.mapState = applyUpsertMapToken(
        baseDoc.mapState!,
        activeMapId,
        playerToken,
        now,
      );

      const initialSecrets: RoomMapSecretsDocument = {
        version: 1,
        scenes: {
          [activeMapId]: {
            hotspotGmNotes: { 'hs-1': GM_NOTE_MARKER },
            hiddenTokens: {
              'tok-hidden': {
                id: 'tok-hidden',
                kind: 'pokemon',
                name: HIDDEN_TOKEN_MARKER,
                affiliation: 'enemy',
                x: 50,
                y: 50,
                size: 1,
                currentHp: 10,
                maxHp: 10,
                movementCells: 4,
                initiative: 12,
                statuses: [],
                hiddenFromPlayers: true,
              },
            },
          },
        },
        updatedAt: now,
      };

      let storedRoom = structuredClone(baseDoc);
      const storedSecrets = structuredClone(initialSecrets);
      const secretsTouched = vi.fn();

      firestoreMocks.runTransaction.mockImplementation(
        async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
          cb({
            get: async (ref: unknown) => {
              const p = getDocPath(ref);
              if (p.includes('masterPrivate')) {
                secretsTouched('get');
                throw Object.assign(new Error('permission-denied'), {
                  code: 'permission-denied',
                });
              }
              if (p.includes('/intents/')) {
                return {
                  exists: () => true,
                  data: () => ({ status: 'pending' }),
                };
              }
              return {
                exists: () => true,
                data: () => structuredClone(storedRoom),
              };
            },
            update: (_ref: unknown, fields: Record<string, unknown>) => {
              storedRoom = { ...storedRoom, ...structuredClone(fields) } as RoomDocument;
            },
            set: (ref: unknown) => {
              if (getDocPath(ref).includes('masterPrivate')) {
                secretsTouched('set');
                throw Object.assign(new Error('permission-denied'), {
                  code: 'permission-denied',
                });
              }
            },
          }),
      );

      // 1) Direct player executeRoomMapActionTransaction for move_token
      const moved = await executeRoomMapActionTransaction(
        roomCode,
        {
          kind: 'move_token',
          mapId: activeMapId,
          tokenId: 'tok-player-1',
          x: 70,
          y: 80,
        },
        { role: 'player', playerId: 'player-1' },
      );
      expect(moved).not.toBeNull();
      expect(
        moved!.maps
          .find((m) => m.id === activeMapId)!
          .tokens.find((t) => t.id === 'tok-player-1'),
      ).toMatchObject({ x: 70, y: 80 });
      expect(secretsTouched).not.toHaveBeenCalled();

      // 2) Mediated map_ping intent via validateAndApplyRoomIntent
      const pingRes = await validateAndApplyRoomIntent(
        roomCode,
        {
          id: 'intent-ping-1',
          kind: 'map_ping',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: now + 2,
          payload: {
            ping: {
              id: 'ping-1',
              mapId: activeMapId,
              x: 40,
              y: 45,
              senderName: 'Ash',
              color: '#D99B26',
              createdAt: now + 2,
            },
          },
        },
        storedRoom,
      );
      expect(pingRes.ok).toBe(true);
      expect(storedRoom.mapState?.ping?.senderName).toBe('Ash');
      expect(secretsTouched).not.toHaveBeenCalled();
      expect(storedSecrets).toEqual(initialSecrets);
    });
  });

  describe('Master-mediated player map intents with fog and mapSecrets', () => {
    it('routes fogged player upsert, patch, and remove intents through masterPrivate/mapSecrets without leaking to public mapState', async () => {
      const roomCode = 'SEC-2003';
      const now = 6500;
      const baseDoc = makeRoomDoc(roomCode, now);
      const activeMapId = baseDoc.mapState!.activeMapId;
      baseDoc.players['player-1'] = {
        playerId: 'player-1',
        authUid: 'uid-player-1',
        trainerName: 'Ash',
        trainerRank: 'starter',
        role: 'player',
        team: [],
        joinedAt: now,
        updatedAt: now,
        lastPatchId: 'p1-init',
      };
      baseDoc.players['player-2'] = {
        playerId: 'player-2',
        authUid: 'uid-player-2',
        trainerName: 'Misty',
        trainerRank: 'starter',
        role: 'player',
        team: [],
        joinedAt: now,
        updatedAt: now,
        lastPatchId: 'p2-init',
      };

      // Enable active fog on cell 0_0 (covers x: 5, y: 5) and place an existing visible token at (50, 50)
      const visibleToken: MapToken = {
        id: 'tok-p1-visible',
        kind: 'pokemon',
        name: 'Pikachu',
        affiliation: 'ally',
        ownerPlayerId: 'player-1',
        x: 50,
        y: 50,
        size: 1,
        currentHp: 6,
        maxHp: 6,
        movementCells: 4,
        initiative: 10,
        statuses: [],
      };
      let fullInitial = applySetFogCells(
        baseDoc.mapState!,
        activeMapId,
        ['0_0'],
        true,
        now,
      );
      fullInitial = applyUpsertMapToken(fullInitial, activeMapId, visibleToken, now);
      fullInitial = applyUpsertMapToken(
        fullInitial,
        activeMapId,
        {
          id: 'tok-gm-secret',
          kind: 'pokemon',
          name: HIDDEN_TOKEN_MARKER,
          affiliation: 'enemy',
          x: 60,
          y: 60,
          size: 1,
          currentHp: 12,
          maxHp: 12,
          movementCells: 4,
          initiative: 14,
          statuses: [],
          hiddenFromPlayers: true,
        },
        now,
      );

      const initialSplit = splitMapStateForPersistence(fullInitial, now);
      const store = new Map<string, Record<string, unknown>>();
      store.set(
        `rooms/${roomCode}`,
        structuredClone({
          ...baseDoc,
          mapState: initialSplit.publicMapState,
        }) as unknown as Record<string, unknown>,
      );
      store.set(
        `rooms/${roomCode}/masterPrivate/mapSecrets`,
        structuredClone(initialSplit.secrets) as unknown as Record<string, unknown>,
      );

      const deletedIntentPaths: string[] = [];
      firestoreMocks.runTransaction.mockImplementation(
        async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
          cb({
            get: async (ref: unknown) => {
              const p = getDocPath(ref);
              if (p.includes('/intents/')) {
                const val = store.get(p);
                return {
                  exists: () => true,
                  data: () => (val ? structuredClone(val) : { status: 'pending' }),
                };
              }
              const val = store.get(p);
              return {
                exists: () => val !== undefined,
                data: () => (val ? structuredClone(val) : undefined),
              };
            },
            update: (ref: unknown, fields: Record<string, unknown>) => {
              const p = getDocPath(ref);
              const cur = store.get(p) ?? {};
              store.set(p, { ...cur, ...structuredClone(fields) });
            },
            set: (ref: unknown, data: Record<string, unknown>) => {
              store.set(getDocPath(ref), structuredClone(data));
            },
            delete: (ref: unknown) => {
              deletedIntentPaths.push(getDocPath(ref));
            },
          }),
      );

      const getMasterMergedRoomDoc = (): RoomDocument => {
        const pub = structuredClone(
          store.get(`rooms/${roomCode}`),
        ) as unknown as RoomDocument;
        const sec = normalizeRoomMapSecrets(
          store.get(`rooms/${roomCode}/masterPrivate/mapSecrets`),
        );
        return {
          ...pub,
          mapState: mergeMapStateWithSecrets(pub.mapState!, sec),
        };
      };

      // 1) map_token_upsert placing an owned token directly inside active fog (x: 5, y: 5)
      const upsertRes = await validateAndApplyRoomIntent(
        roomCode,
        {
          id: 'intent-upsert-fog',
          kind: 'map_token_upsert',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: now + 1,
          payload: {
            mapId: activeMapId,
            token: {
              id: 'tok-p1-fog-upserted',
              kind: 'pokemon',
              name: 'Bulbasaur',
              affiliation: 'ally',
              ownerPlayerId: 'player-1',
              x: 5,
              y: 5,
              size: 1,
              currentHp: 7,
              maxHp: 7,
              movementCells: 4,
              initiative: 8,
              statuses: [],
            },
          },
        },
        getMasterMergedRoomDoc(),
      );
      expect(upsertRes.ok).toBe(true);

      let publicRoom = store.get(`rooms/${roomCode}`) as unknown as RoomDocument;
      let secretsDoc = store.get(
        `rooms/${roomCode}/masterPrivate/mapSecrets`,
      ) as unknown as RoomMapSecretsDocument;
      expect(
        publicRoom.mapState!.maps
          .find((m) => m.id === activeMapId)!
          .tokens.some((t) => t.id === 'tok-p1-fog-upserted'),
      ).toBe(false);
      expect(
        secretsDoc.scenes[activeMapId]?.hiddenTokens?.['tok-p1-fog-upserted'],
      ).toMatchObject({ id: 'tok-p1-fog-upserted', name: 'Bulbasaur', x: 5, y: 5 });
      expect(
        secretsDoc.scenes[activeMapId]?.hiddenTokens?.['tok-gm-secret']?.name,
      ).toBe(HIDDEN_TOKEN_MARKER);

      // 2) map_token_patch moving an owned visible token into active fog (x: 5, y: 5)
      const moveIntoFogRes = await validateAndApplyRoomIntent(
        roomCode,
        {
          id: 'intent-patch-into-fog',
          kind: 'map_token_patch',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: now + 2,
          payload: {
            mapId: activeMapId,
            tokenId: 'tok-p1-visible',
            tokenPatch: { x: 5, y: 5 },
          },
        },
        getMasterMergedRoomDoc(),
      );
      expect(moveIntoFogRes.ok).toBe(true);

      publicRoom = store.get(`rooms/${roomCode}`) as unknown as RoomDocument;
      secretsDoc = store.get(
        `rooms/${roomCode}/masterPrivate/mapSecrets`,
      ) as unknown as RoomMapSecretsDocument;
      expect(
        publicRoom.mapState!.maps
          .find((m) => m.id === activeMapId)!
          .tokens.some((t) => t.id === 'tok-p1-visible'),
      ).toBe(false);
      expect(
        secretsDoc.scenes[activeMapId]?.hiddenTokens?.['tok-p1-visible'],
      ).toMatchObject({ id: 'tok-p1-visible', x: 5, y: 5, currentHp: 6 });

      // 3) map_token_patch updating an owned token stored in masterPrivate/mapSecrets
      const patchFoggedRes = await validateAndApplyRoomIntent(
        roomCode,
        {
          id: 'intent-patch-in-fog',
          kind: 'map_token_patch',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: now + 3,
          payload: {
            mapId: activeMapId,
            tokenId: 'tok-p1-visible',
            tokenPatch: { currentHp: 4 },
          },
        },
        getMasterMergedRoomDoc(),
      );
      expect(patchFoggedRes.ok).toBe(true);

      publicRoom = store.get(`rooms/${roomCode}`) as unknown as RoomDocument;
      secretsDoc = store.get(
        `rooms/${roomCode}/masterPrivate/mapSecrets`,
      ) as unknown as RoomMapSecretsDocument;
      expect(
        publicRoom.mapState!.maps
          .find((m) => m.id === activeMapId)!
          .tokens.some((t) => t.id === 'tok-p1-visible'),
      ).toBe(false);
      expect(
        secretsDoc.scenes[activeMapId]?.hiddenTokens?.['tok-p1-visible'],
      ).toMatchObject({ id: 'tok-p1-visible', x: 5, y: 5, currentHp: 4 });

      // 4) Ownership guard: player-2 cannot remove player-1's fogged token
      const forgedRemoveRes = await validateAndApplyRoomIntent(
        roomCode,
        {
          id: 'intent-remove-forged',
          kind: 'map_token_remove',
          playerId: 'player-2',
          authUid: 'uid-player-2',
          status: 'pending',
          createdAt: now + 4,
          payload: {
            mapId: activeMapId,
            tokenId: 'tok-p1-visible',
          },
        },
        getMasterMergedRoomDoc(),
      );
      expect(forgedRemoveRes.ok).toBe(false);

      // 5) map_token_remove deleting an owned token stored in masterPrivate/mapSecrets
      const removeFoggedRes = await validateAndApplyRoomIntent(
        roomCode,
        {
          id: 'intent-remove-fogged',
          kind: 'map_token_remove',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: now + 5,
          payload: {
            mapId: activeMapId,
            tokenId: 'tok-p1-visible',
          },
        },
        getMasterMergedRoomDoc(),
      );
      expect(removeFoggedRes.ok).toBe(true);

      secretsDoc = store.get(
        `rooms/${roomCode}/masterPrivate/mapSecrets`,
      ) as unknown as RoomMapSecretsDocument;
      expect(
        secretsDoc.scenes[activeMapId]?.hiddenTokens?.['tok-p1-visible'],
      ).toBeUndefined();
      expect(
        secretsDoc.scenes[activeMapId]?.hiddenTokens?.['tok-p1-fog-upserted'],
      ).toBeDefined();
      expect(
        secretsDoc.scenes[activeMapId]?.hiddenTokens?.['tok-gm-secret'],
      ).toBeDefined();
      expect(deletedIntentPaths).toEqual([
        `rooms/${roomCode}/intents/intent-upsert-fog`,
        `rooms/${roomCode}/intents/intent-patch-into-fog`,
        `rooms/${roomCode}/intents/intent-patch-in-fog`,
        `rooms/${roomCode}/intents/intent-remove-fogged`,
      ]);
    });
  });

  describe('liveRoomRuntime Master vs Player subscriptions', () => {
    it('subscribes Master to both room and masterPrivate/mapSecrets while player subscribes only to room', async () => {
      const roomCode = 'SUB-3003';
      const now = 7000;
      const roomDoc = makeRoomDoc(roomCode, now);
      roomDoc.players['player-1'] = {
        playerId: 'player-1',
        authUid: 'uid-player-1',
        trainerName: 'Ash',
        trainerRank: 'starter',
        role: 'player',
        team: [],
        joinedAt: now,
        updatedAt: now,
        lastPatchId: 'p1-init',
      };
      const activeMapId = roomDoc.mapState!.activeMapId;
      const publicHotspot: MapHotspot = {
        id: 'hs-pub-1',
        label: 'Village Gate',
        kind: 'info',
        x: 50,
        y: 50,
      };
      roomDoc.mapState = applyUpsertMapHotspot(
        roomDoc.mapState!,
        activeMapId,
        publicHotspot,
        now,
      );

      const mapSecrets: RoomMapSecretsDocument = {
        version: 1,
        scenes: {
          [activeMapId]: {
            hotspotGmNotes: { 'hs-pub-1': GM_NOTE_MARKER },
            hiddenTokens: {
              'tok-hidden-sub': {
                id: 'tok-hidden-sub',
                kind: 'pokemon',
                name: HIDDEN_TOKEN_MARKER,
                affiliation: 'enemy',
                x: 20,
                y: 20,
                size: 1,
                currentHp: 10,
                maxHp: 10,
                movementCells: 4,
                initiative: 12,
                statuses: [],
                hiddenFromPlayers: true,
              },
            },
          },
        },
        updatedAt: now,
      };

      const subscribedPaths: string[] = [];
      const listenersByPath = new Map<string, (snap: unknown) => void>();

      firestoreMocks.runTransaction.mockImplementation(
        async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
          cb({
            get: async (ref: unknown) => {
              const p = getDocPath(ref);
              if (p === `rooms/${roomCode}`) {
                return { exists: () => true, data: () => structuredClone(roomDoc) };
              }
              if (p.startsWith(`rooms/${roomCode}/players/`)) {
                const pid = p.split('/').pop()!;
                const entry = roomDoc.players[pid];
                return {
                  exists: () => Boolean(entry),
                  data: () => structuredClone(entry),
                };
              }
              return { exists: () => false, data: () => undefined };
            },
            update: vi.fn(),
            set: vi.fn(),
          }),
      );

      firestoreMocks.onSnapshot.mockImplementation(
        (ref: unknown, _opts: unknown, onNext: (snap: unknown) => void) => {
          const p = getDocPath(ref);
          subscribedPaths.push(p);
          listenersByPath.set(p, onNext);
          return vi.fn();
        },
      );

      // 1) Master connects
      useRoomStore.setState({
        playerId: 'master-1',
        savedRoomCode: roomCode,
        savedRole: 'master',
        status: 'disconnected',
        isOnline: true,
      });
      await useRoomStore.getState().reconnectSavedRoom();

      // Deliver root room doc to Master
      listenersByPath.get(`rooms/${roomCode}`)?.({
        exists: () => true,
        data: () => structuredClone(roomDoc),
        metadata: { fromCache: false, hasPendingWrites: false },
      });

      // Master must subscribe to masterPrivate/mapSecrets
      expect(subscribedPaths).toContain(`rooms/${roomCode}/masterPrivate/mapSecrets`);

      // Deliver mapSecrets snapshot to Master
      listenersByPath.get(`rooms/${roomCode}/masterPrivate/mapSecrets`)?.({
        exists: () => true,
        data: () => structuredClone(mapSecrets),
        metadata: { fromCache: false, hasPendingWrites: false },
      });

      const masterMapScene = useRoomStore
        .getState()
        .roomDoc?.mapState?.maps.find((m) => m.id === activeMapId);
      expect(
        masterMapScene?.hotspots.find((h) => h.id === 'hs-pub-1')?.gmNotes,
      ).toBe(GM_NOTE_MARKER);
      expect(
        masterMapScene?.tokens.find((t) => t.id === 'tok-hidden-sub')?.name,
      ).toBe(HIDDEN_TOKEN_MARKER);

      // 2) Player connects
      await useRoomStore.getState().leaveRoom();
      subscribedPaths.length = 0;
      listenersByPath.clear();
      authMocks.authInstance.currentUser = { uid: 'uid-player-1' };

      useRoomStore.setState({
        playerId: 'player-1',
        savedRoomCode: roomCode,
        savedRole: 'player',
        status: 'disconnected',
        isOnline: true,
      });
      await useRoomStore.getState().reconnectSavedRoom();

      listenersByPath.get(`rooms/${roomCode}`)?.({
        exists: () => true,
        data: () => structuredClone(roomDoc),
        metadata: { fromCache: false, hasPendingWrites: false },
      });

      // Player must NEVER subscribe to masterPrivate/mapSecrets
      expect(subscribedPaths).not.toContain(
        `rooms/${roomCode}/masterPrivate/mapSecrets`,
      );
      const playerRoomJson = JSON.stringify(useRoomStore.getState().roomDoc);
      expect(playerRoomJson).not.toContain(GM_NOTE_MARKER);
      expect(playerRoomJson).not.toContain(HIDDEN_TOKEN_MARKER);
    });
  });

  describe('snapshot export and restore with Master-only map secrets', () => {
    it('exports full Master map secrets and restores them into masterPrivate/mapSecrets without leaking to /rooms/{roomCode}', async () => {
      const roomCode = 'SNAP-4004';
      const now = 8000;
      const roomDoc = makeRoomDoc(roomCode, now);
      const activeMapId = roomDoc.mapState!.activeMapId;

      let fullMapState = applyUpsertMapHotspot(
        roomDoc.mapState!,
        activeMapId,
        {
          id: 'hs-snap-secret',
          label: HIDDEN_HOTSPOT_MARKER,
          kind: 'info',
          x: 40,
          y: 40,
          gmNotes: GM_NOTE_MARKER,
          hiddenFromPlayers: true,
        },
        now + 1,
      );
      fullMapState = applyUpsertMapToken(
        fullMapState,
        activeMapId,
        {
          id: 'tok-snap-hidden',
          kind: 'pokemon',
          name: HIDDEN_TOKEN_MARKER,
          affiliation: 'enemy',
          x: 60,
          y: 60,
          size: 1,
          currentHp: 10,
          maxHp: 10,
          movementCells: 4,
          initiative: 12,
          statuses: [],
          hiddenFromPlayers: true,
        },
        now + 2,
      );
      fullMapState = applyUpsertMapToken(
        fullMapState,
        activeMapId,
        {
          id: 'tok-snap-fog',
          kind: 'pokemon',
          name: FOG_TOKEN_MARKER,
          affiliation: 'wild',
          x: 5,
          y: 5,
          size: 1,
          currentHp: 8,
          maxHp: 8,
          movementCells: 4,
          initiative: 9,
          statuses: [],
        },
        now + 3,
      );
      fullMapState = applySetFogCells(fullMapState, activeMapId, ['0_0'], true, now + 4);

      const { publicMapState, secrets } = splitMapStateForPersistence(fullMapState, now + 4);
      const publicRoomDoc: RoomDocument = { ...roomDoc, mapState: publicMapState };

      // Export from public roomDoc + mapSecrets includes all Master secrets
      const exportedJson = exportLiveRoomSnapshotJson(publicRoomDoc, secrets);
      expect(exportedJson).toContain(GM_NOTE_MARKER);
      expect(exportedJson).toContain(HIDDEN_HOTSPOT_MARKER);
      expect(exportedJson).toContain(HIDDEN_TOKEN_MARKER);
      expect(exportedJson).toContain(FOG_TOKEN_MARKER);

      const parsed = parseLiveRoomSnapshotJson(exportedJson);
      expect(parsed.ok).toBe(true);
      if (!parsed.ok) return;

      const writtenDocs = new Map<string, Record<string, unknown>>();
      firestoreMocks.runTransaction.mockImplementationOnce(
        async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
          cb({
            get: async () => ({
              exists: () => true,
              data: () => structuredClone(publicRoomDoc),
            }),
            set: (ref: unknown, data: Record<string, unknown>) => {
              writtenDocs.set(getDocPath(ref), structuredClone(data));
            },
          }),
      );

      const restoreRes = await restoreRoomFromSnapshotTransaction(
        roomCode,
        parsed.snapshot,
      );
      expect(restoreRes.ok).toBe(true);

      const writtenPublicRoom = writtenDocs.get(`rooms/${roomCode}`);
      const writtenSecrets = writtenDocs.get(
        `rooms/${roomCode}/masterPrivate/mapSecrets`,
      ) as unknown as RoomMapSecretsDocument;

      expect(writtenPublicRoom).toBeDefined();
      expect(writtenSecrets).toBeDefined();

      // Public room doc must NOT contain any secret markers after restore
      const publicRestoredJson = JSON.stringify(writtenPublicRoom);
      expect(publicRestoredJson).not.toContain(GM_NOTE_MARKER);
      expect(publicRestoredJson).not.toContain(HIDDEN_HOTSPOT_MARKER);
      expect(publicRestoredJson).not.toContain(HIDDEN_TOKEN_MARKER);
      expect(publicRestoredJson).not.toContain(FOG_TOKEN_MARKER);

      // Private mapSecrets doc must contain all restored secrets
      expect(
        writtenSecrets.scenes[activeMapId]?.hiddenHotspots?.['hs-snap-secret']?.gmNotes,
      ).toBe(GM_NOTE_MARKER);
      expect(
        writtenSecrets.scenes[activeMapId]?.hiddenTokens?.['tok-snap-hidden']?.name,
      ).toBe(HIDDEN_TOKEN_MARKER);
      expect(
        writtenSecrets.scenes[activeMapId]?.hiddenTokens?.['tok-snap-fog']?.name,
      ).toBe(FOG_TOKEN_MARKER);
    });

    it('overwrites /masterPrivate/mapSecrets with empty scenes and resets public mapState to defaults when restoring a legacy v3.0 snapshot without mapState', async () => {
      const now = 6200;
      const roomCode = 'SNAP-LEGACY-SECRETS';
      const roomDoc = makeRoomDoc(roomCode, now);
      let fullMapState = createDefaultRoomMapState(now);
      const activeMapId = fullMapState.activeMapId;

      fullMapState = applyUpsertMapHotspot(
        fullMapState,
        activeMapId,
        {
          id: 'hs-pre-restore-secret',
          label: HIDDEN_HOTSPOT_MARKER,
          kind: 'info',
          x: 20,
          y: 25,
          gmNotes: GM_NOTE_MARKER,
          hiddenFromPlayers: true,
        },
        now + 1,
      );
      fullMapState = applyUpsertMapToken(
        fullMapState,
        activeMapId,
        {
          id: 'tok-pre-restore-hidden',
          kind: 'pokemon',
          name: HIDDEN_TOKEN_MARKER,
          affiliation: 'enemy',
          x: 35,
          y: 40,
          size: 1,
          currentHp: 12,
          maxHp: 12,
          movementCells: 5,
          initiative: 7,
          statuses: [],
          hiddenFromPlayers: true,
        },
        now + 2,
      );

      const { publicMapState, secrets: preRestoreSecrets } =
        splitMapStateForPersistence(fullMapState, now + 2);
      const publicRoomDoc: RoomDocument = { ...roomDoc, mapState: publicMapState };

      // Build a valid legacy v3.0 snapshot with roomData.mapState omitted
      const rawExported = JSON.parse(
        exportLiveRoomSnapshotJson(publicRoomDoc),
      ) as { roomData: Record<string, unknown> };
      delete rawExported.roomData.mapState;
      const parsedLegacy = parseLiveRoomSnapshotJson(JSON.stringify(rawExported));
      expect(parsedLegacy.ok).toBe(true);
      if (!parsedLegacy.ok) return;
      expect(parsedLegacy.snapshot.roomData.mapState).toBeUndefined();

      const writtenDocs = new Map<string, Record<string, unknown>>([
        [
          `rooms/${roomCode}/masterPrivate/mapSecrets`,
          structuredClone(preRestoreSecrets) as unknown as Record<string, unknown>,
        ],
      ]);

      firestoreMocks.runTransaction.mockImplementationOnce(
        async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
          cb({
            get: async () => ({
              exists: () => true,
              data: () => structuredClone(publicRoomDoc),
            }),
            set: (ref: unknown, data: Record<string, unknown>) => {
              writtenDocs.set(getDocPath(ref), structuredClone(data));
            },
          }),
      );

      const restoreRes = await restoreRoomFromSnapshotTransaction(
        roomCode,
        parsedLegacy.snapshot,
      );
      expect(restoreRes.ok).toBe(true);

      const writtenPublicRoom = writtenDocs.get(`rooms/${roomCode}`) as
        | (RoomDocument & { updatedAt: number })
        | undefined;
      const writtenSecrets = writtenDocs.get(
        `rooms/${roomCode}/masterPrivate/mapSecrets`,
      ) as unknown as RoomMapSecretsDocument | undefined;

      expect(writtenPublicRoom).toBeDefined();
      expect(writtenSecrets).toBeDefined();
      if (!writtenPublicRoom || !writtenSecrets) return;

      // /masterPrivate/mapSecrets must be overwritten with empty scenes
      expect(writtenSecrets).toEqual({
        version: 1,
        scenes: {},
        updatedAt: expect.any(Number),
      });
      const secretsJson = JSON.stringify(writtenSecrets);
      expect(secretsJson).not.toContain(GM_NOTE_MARKER);
      expect(secretsJson).not.toContain(HIDDEN_HOTSPOT_MARKER);
      expect(secretsJson).not.toContain(HIDDEN_TOKEN_MARKER);

      // Public room mapState must be reset to default preset maps with zero tokens/hotspots
      expect(writtenPublicRoom.mapState).toEqual(
        createDefaultRoomMapState(writtenPublicRoom.updatedAt),
      );
    });
  });

  describe('prototype-key isolation across map secrets, room normalization, subcollection players, and avatar budgets', () => {
    const PROTOTYPE_KEYS = ['__proto__', 'constructor', 'prototype', 'toString'] as const;

    it('rejects prototype keys in normalizeRoomMapSecrets, splitMapStateForPersistence, and never leaks Object.prototype functions in mergeMapStateWithSecrets', () => {
      const now = 9000;
      const base = createDefaultRoomMapState(now);
      const validSceneId = base.activeMapId;

      for (const bad of PROTOTYPE_KEYS) {
        // 1. normalizeRoomMapSecrets rejects prototype keys both as map keys and as inner entity IDs
        const rawSecrets = JSON.parse(
          JSON.stringify({
            version: 1,
            updatedAt: now,
            scenes: {
              [validSceneId]: {
                hiddenTokens: {
                  'safe-tok-key': {
                    id: bad,
                    kind: 'pokemon',
                    name: 'Bad Token',
                    affiliation: 'enemy',
                    x: 10,
                    y: 10,
                    size: 1,
                    currentHp: 5,
                    maxHp: 5,
                    movementCells: 4,
                    initiative: 5,
                    statuses: [],
                    hiddenFromPlayers: true,
                  },
                },
                hiddenHotspots: {
                  'safe-hs-key': {
                    id: bad,
                    label: 'Bad Hotspot',
                    kind: 'info',
                    x: 20,
                    y: 20,
                    hiddenFromPlayers: true,
                  },
                },
                hotspotGmNotes: {
                  [bad]: 'should-be-dropped',
                },
              },
            },
          }),
        );
        const normalized = normalizeRoomMapSecrets(rawSecrets);
        expect(normalized).not.toBeNull();
        expect(Object.hasOwn(normalized!.scenes, validSceneId)).toBe(false);

        // 2. splitMapStateForPersistence drops prototype scene/token/hotspot secret keys
        const badScene = {
          ...structuredClone(base.maps[0]!),
          id: bad,
          tokens: [
            {
              id: bad,
              kind: 'pokemon' as const,
              name: 'Secret Token',
              affiliation: 'enemy' as const,
              x: 25,
              y: 25,
              size: 1,
              currentHp: 6,
              maxHp: 6,
              movementCells: 4,
              initiative: 8,
              statuses: [],
              hiddenFromPlayers: true,
            },
          ],
          hotspots: [
            {
              id: bad,
              label: 'Public Hotspot With Bad ID',
              kind: 'info' as const,
              x: 30,
              y: 30,
              gmNotes: GM_NOTE_MARKER,
            },
          ],
        };
        const splitRes = splitMapStateForPersistence(
          {
            ...base,
            activeMapId: validSceneId,
            maps: [
              {
                ...structuredClone(base.maps[0]!),
                hotspots: [
                  {
                    id: bad,
                    label: 'Hotspot In Valid Scene',
                    kind: 'info',
                    x: 35,
                    y: 35,
                    gmNotes: GM_NOTE_MARKER,
                  },
                ],
              },
              badScene,
            ],
          },
          now + 1,
          { alreadyNormalized: true },
        );
        expect(Object.hasOwn(splitRes.secrets.scenes, bad)).toBe(false);
        expect(Object.hasOwn(splitRes.secrets.scenes, validSceneId)).toBe(false);
        expect(splitRes.hasSecrets).toBe(false);

        // 3. mergeMapStateWithSecrets never leaks Object.prototype.toString/constructor into hotspot.gmNotes
        const publicWithBadHotspot = {
          ...base,
          maps: [
            {
              ...structuredClone(base.maps[0]!),
              hotspots: [
                {
                  id: bad,
                  label: 'Crafted Hotspot',
                  kind: 'info' as const,
                  x: 40,
                  y: 40,
                },
              ],
            },
            {
              ...structuredClone(base.maps[0]!),
              id: bad,
              hotspots: [
                {
                  id: 'hs-normal',
                  label: 'Normal Hotspot',
                  kind: 'info' as const,
                  x: 45,
                  y: 45,
                },
              ],
            },
          ],
        };
        const validSecrets: RoomMapSecretsDocument = {
          version: 1,
          updatedAt: now + 2,
          scenes: {
            [validSceneId]: {
              hotspotGmNotes: { 'hs-other': 'safe note' },
            },
          },
        };
        const merged = mergeMapStateWithSecrets(publicWithBadHotspot, validSecrets, {
          alreadyNormalized: true,
        });
        const mergedHotspot = merged.maps[0]!.hotspots[0]!;
        expect(mergedHotspot.gmNotes).toBeUndefined();
        expect(typeof mergedHotspot.gmNotes).not.toBe('function');
        expect(merged.maps[1]!.hotspots[0]!.gmNotes).toBeUndefined();
      }
    });

    it('drops prototype player keys in normalizeRoomDocument and rejects them in extractSubcollectionPlayerEntry and avatar budget checks', () => {
      const now = 9500;
      const roomDoc = makeRoomDoc('PROTO-1', now);
      const craftedPlayers = JSON.parse(
        JSON.stringify({
          __proto__: { playerId: '__proto__', trainerName: 'BadProto', role: 'player', team: [] },
          constructor: { playerId: 'constructor', trainerName: 'BadCtor', role: 'player', team: [] },
          prototype: { playerId: 'prototype', trainerName: 'BadPrototype', role: 'player', team: [] },
          toString: { playerId: 'toString', trainerName: 'BadToString', role: 'player', team: [] },
          'player-ok': { playerId: 'player-ok', trainerName: 'Ash', role: 'player', team: [] },
        }),
      );

      const normalizedRoom = normalizeRoomDocument({
        ...roomDoc,
        players: craftedPlayers,
      });

      expect(Object.hasOwn(normalizedRoom.players, 'player-ok')).toBe(true);
      for (const bad of PROTOTYPE_KEYS) {
        expect(Object.hasOwn(normalizedRoom.players, bad)).toBe(false);
        expect(isSafeSubcollectionPlayerId(bad)).toBe(false);
        expect(
          extractSubcollectionPlayerEntry(
            {
              playerId: bad,
              trainerName: 'Crafted',
              trainerRank: 'starter',
              role: 'player',
              team: [],
              joinedAt: now,
              updatedAt: now,
              lastPatchId: 'p1',
            },
            bad,
          ),
        ).toBeNull();

        expect(
          validateTrainerAvatarRoomBudget(
            normalizedRoom,
            bad,
            'data:image/png;base64,iVBORw0KGgo=',
          ),
        ).toBeNull();

        expect(
          validateMapTokenAvatarRoomBudget(normalizedRoom, {
            sceneId: normalizedRoom.mapState!.activeMapId,
            tokenId: 'tok-1',
            nextDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
            linkedPlayerId: bad,
          }),
        ).toBeNull();
      }
    });
  });
});
