import { beforeEach, describe, expect, it, vi } from 'vitest';

const firestoreMocks = vi.hoisted(() => ({
  runTransaction: vi.fn(),
  updateDoc: vi.fn(),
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

import {
  buildFreshRoomDocument,
  executeRoomMapActionTransaction,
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
  normalizeRoomMapSecrets,
  parseLiveRoomSnapshotJson,
  splitMapStateForPersistence,
  type RoomDocument,
} from './index';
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

      // 2) Mediated map_token_patch and map_ping intents via validateAndApplyRoomIntent
      const patchRes = await validateAndApplyRoomIntent(
        roomCode,
        {
          id: 'intent-patch-1',
          kind: 'map_token_patch',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: now + 1,
          payload: {
            mapId: activeMapId,
            tokenId: 'tok-player-1',
            tokenPatch: { x: 75, y: 85 },
          },
        },
        storedRoom,
      );
      expect(patchRes.ok).toBe(true);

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
  });
});
