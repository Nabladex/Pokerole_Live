import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  BattlefieldState,
  MapToken,
  PokemonInstance,
  RoomMapState,
} from '../types';
import type { RoomDocument } from './roomHelpers/shared';

const firestoreMocks = vi.hoisted(() => ({
  runTransaction: vi.fn(),
  updateDoc: vi.fn(),
  setDoc: vi.fn(),
  deleteDoc: vi.fn(),
  getDocs: vi.fn(),
  onSnapshot: vi.fn(),
  query: vi.fn((target: unknown, ...constraints: unknown[]) => ({
    type: 'query',
    target,
    constraints,
  })),
  where: vi.fn((field: string, op: string, value: unknown) => ({
    type: 'where',
    field,
    op,
    value,
  })),
  limit: vi.fn((count: number) => ({
    type: 'limit',
    count,
  })),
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

vi.mock('firebase/firestore', () => ({
  collection: firestoreMocks.collection,
  deleteDoc: firestoreMocks.deleteDoc,
  doc: firestoreMocks.doc,
  getDocs: firestoreMocks.getDocs,
  limit: firestoreMocks.limit,
  onSnapshot: firestoreMocks.onSnapshot,
  query: firestoreMocks.query,
  runTransaction: firestoreMocks.runTransaction,
  setDoc: firestoreMocks.setDoc,
  updateDoc: firestoreMocks.updateDoc,
  where: firestoreMocks.where,
}));

vi.mock('./firebase', () => ({
  getFirebaseDb: vi.fn(() => ({ __mockDb: true })),
  getFirebaseAuth: vi.fn(() => authMocks.authInstance),
  getCurrentAuthUid: vi.fn(() => authMocks.authInstance.currentUser?.uid ?? null),
  ensureFirebaseAuth: authMocks.ensureAuthenticated,
  getRoomDocRef: vi.fn((code: string) => ({
    type: 'document',
    path: `rooms/${code}`,
  })),
  isFirebaseConfigured: vi.fn(() => true),
}));

import {
  CLEARABLE_BATTLEFIELD_KEYS,
  CLEARABLE_MAP_TOKEN_KEYS,
  applyIntentPatchWithNullClears,
  applyPokemonPatchInRoomDoc,
  createDefaultRoomMapState,
  encodeIntentPatchClears,
  isAllowedPlayerBattlefieldPatchInRoomDoc,
  normalizeBattlefieldState,
  normalizePokemonInstance,
} from './roomHelpers';
import { clampPokemonCombatVitals } from './roomHelpers/normalize';
import {
  buildFreshRoomDocument,
  validateAndApplyRoomIntent,
  type RoomIntentDocument,
} from './roomService';
import { useRoomStore } from '../store/useRoomStore';

function makePokemon(
  instanceId: string,
  nickname: string,
  extra?: Partial<PokemonInstance>,
): PokemonInstance {
  return {
    instanceId,
    speciesId: 'pikachu',
    nickname,
    rank: 'rookie',
    nature: 'Jolly',
    abilityId: 'static',
    heldItem: 'oran-berry',
    currentHp: 10,
    currentWill: 4,
    attributes: {
      strength: 2,
      dexterity: 3,
      vitality: 2,
      special: 2,
      insight: 2,
    },
    socialAttributes: {
      tough: 1,
      cool: 1,
      beauty: 1,
      cute: 1,
      clever: 1,
    },
    skills: {
      brawl: 1,
      channel: 1,
      clash: 1,
      evasion: 1,
      alert: 1,
      athletic: 1,
      nature: 1,
      stealth: 1,
      etiquette: 1,
      intimidate: 1,
      perform: 1,
    },
    knownMoveIds: ['thunder-shock'],
    statuses: [],
    trainingPoints: 0,
    happiness: 2,
    loyalty: 2,
    ...extra,
  };
}

function makeOwnedToken(extra?: Partial<MapToken>): MapToken {
  return {
    id: 'tok-p1',
    kind: 'pokemon',
    name: 'Pikachu',
    affiliation: 'ally',
    ownerPlayerId: 'player-1',
    ownerName: 'Ash',
    linkedPokemonRefId: 'player-1:p1-mon-a',
    x: 40,
    y: 50,
    size: 1,
    currentHp: 10,
    maxHp: 10,
    movementCells: 4,
    initiative: 7,
    statuses: ['burn1'],
    auraRadiusCells: 2,
    auraColor: '#3b82f6',
    notes: 'Scout',
    ...extra,
  };
}

function makeActiveRoom(): RoomDocument {
  const room = buildFreshRoomDocument({
    roomCode: 'CLEAR-01',
    hostId: 'master-1',
    masterUid: 'uid-master-1',
    trainerName: 'Master',
    trainerRank: 'starter',
    defenseMode: 'videogame',
    patchId: 'patch-init',
    now: 1000,
  });
  const baseMapState = createDefaultRoomMapState();
  const activeMap = baseMapState.maps[0]!;
  activeMap.id = 'map-1';
  activeMap.tokens = [makeOwnedToken()];
  baseMapState.activeMapId = 'map-1';
  room.mapState = baseMapState;

  room.players['player-1'] = {
    ...room.players['master-1'],
    playerId: 'player-1',
    authUid: 'uid-player-1',
    trainerName: 'Ash',
    role: 'player',
    team: [
      makePokemon('p1-mon-a', 'Pikachu'),
      makePokemon('p1-mon-b', 'Bulbasaur'),
      makePokemon('p1-mon-c', 'Charmander'),
    ],
    lastPatchId: 'p1-init',
  };
  room.players['player-2'] = {
    ...room.players['master-1'],
    playerId: 'player-2',
    authUid: 'uid-player-2',
    trainerName: 'Misty',
    role: 'player',
    team: [
      makePokemon('p2-mon-a', 'Staryu', { substituteHp: 4, flinched: true }),
      makePokemon('p2-mon-b', 'Psyduck'),
    ],
    lastPatchId: 'p2-init',
  };
  room.arena = {
    ...room.arena,
    battleStatus: 'active',
    attackerId: 'player-1:p1-mon-a',
    defenderId: 'player-2:p2-mon-a',
    battlefield: {
      terrain: 'none',
      attackerHazards: [],
      defenderHazards: [],
      attackerScreens: [],
      defenderScreens: [],
      battleFormat: '2v2',
      allySideIds: ['player-1:p1-mon-a', 'player-1:p1-mon-b'],
      foeSideIds: ['player-2:p2-mon-a', 'player-2:p2-mon-b'],
      attackerTransform: { kind: 'mega' },
      transformsByRefId: {
        'player-1:p1-mon-a': { kind: 'mega' },
        'player-2:p2-mon-a': { kind: 'dynamax', roundsRemaining: 2 },
      },
    },
  };
  return room;
}

function setupTxCapture(room: RoomDocument) {
  const updates: Array<Record<string, unknown>> = [];

  firestoreMocks.runTransaction.mockImplementation(
    async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
      cb({
        get: async (ref: { path?: string }) => {
          const path = ref?.path ?? '';
          if (path === `rooms/${room.roomCode}`) {
            return { exists: () => true, data: () => structuredClone(room) };
          }
          const playerMatch = path.match(/^rooms\/[^/]+\/players\/([^/]+)$/);
          if (playerMatch) {
            const pid = playerMatch[1];
            const entry = room.players[pid];
            return {
              exists: () => Boolean(entry),
              data: () => (entry ? structuredClone(entry) : undefined),
            };
          }
          if (/^rooms\/[^/]+\/intents\/[^/]+$/.test(path)) {
            return { exists: () => true, data: () => ({ status: 'pending' }) };
          }
          return { exists: () => false, data: () => undefined };
        },
        update: (_ref: unknown, data: Record<string, unknown>) => {
          updates.push(structuredClone(data));
        },
        set: (_ref: unknown, data: Record<string, unknown>) => {
          updates.push(structuredClone(data));
        },
        delete: vi.fn(),
      }),
  );

  return { updates };
}

describe('Room intent null-sentinel field clearing', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authMocks.authInstance.currentUser = { uid: 'uid-player-1' };
    firestoreMocks.setDoc.mockResolvedValue(undefined);
    firestoreMocks.deleteDoc.mockResolvedValue(undefined);
    firestoreMocks.updateDoc.mockResolvedValue(undefined);
  });

  afterEach(async () => {
    await useRoomStore.getState().leaveRoom();
  });

  describe('Shared clear-encoding, merge, and normalization helpers', () => {
    it('encodes top-level undefined clearable keys as null while leaving nested null maps intact', () => {
      const encoded = encodeIntentPatchClears<BattlefieldState>(
        {
          attackerTransform: undefined,
          transformsByRefId: {
            'player-1:p1-mon-a': null,
            'player-2:p2-mon-a': { kind: 'dynamax', roundsRemaining: 2 },
          },
          terrain: undefined,
        },
        CLEARABLE_BATTLEFIELD_KEYS,
      );
      expect(encoded).toEqual({
        attackerTransform: null,
        transformsByRefId: {
          'player-1:p1-mon-a': null,
          'player-2:p2-mon-a': { kind: 'dynamax', roundsRemaining: 2 },
        },
      });
      expect('terrain' in encoded).toBe(false);
    });

    it('deletes null/undefined only for clearable keys and never clears protected keys', () => {
      const token = makeOwnedToken({ hiddenFromPlayers: true });
      const merged = applyIntentPatchWithNullClears(
        token,
        {
          auraRadiusCells: null,
          auraColor: null,
          name: null,
          ownerPlayerId: null,
          hiddenFromPlayers: null,
          currentHp: null,
          statuses: null,
        },
        CLEARABLE_MAP_TOKEN_KEYS,
      );
      expect('auraRadiusCells' in merged).toBe(false);
      expect('auraColor' in merged).toBe(false);
      expect(merged.name).toBe('Pikachu');
      expect(merged.ownerPlayerId).toBe('player-1');
      expect(merged.hiddenFromPlayers).toBe(true);
      expect(merged.currentHp).toBe(10);
      expect(merged.statuses).toEqual(['burn1']);
    });

    it('strips top-level null sentinels in normalizeBattlefieldState and normalizePokemonInstance without altering valid nested/nullable fields', () => {
      const bf = normalizeBattlefieldState({
        terrain: 'none',
        attackerHazards: [],
        defenderHazards: [],
        attackerScreens: [],
        defenderScreens: [],
        attackerTransform: null as unknown as BattlefieldState['attackerTransform'],
        defenderTransform: null as unknown as BattlefieldState['defenderTransform'],
        attackerChargingMoveId: null,
        transformsByRefId: {
          'player-1:p1-mon-a': null,
        },
      });
      expect(bf).toBeDefined();
      expect('attackerTransform' in bf!).toBe(false);
      expect('defenderTransform' in bf!).toBe(false);
      expect(bf!.attackerChargingMoveId).toBeNull();
      expect(bf!.transformsByRefId).toEqual({ 'player-1:p1-mon-a': null });

      const mon = normalizePokemonInstance(
        makePokemon('p2-mon-a', 'Staryu', {
          substituteHp: null as unknown as number,
          flinched: null as unknown as boolean,
          choiceLockedMoveId: null,
        }),
      );
      expect('substituteHp' in mon).toBe(false);
      expect('flinched' in mon).toBe(false);
      expect(mon.choiceLockedMoveId).toBeNull();
    });
  });

  describe('map_token_patch aura clearing and protected field guardrails', () => {
    it('clears auraRadiusCells and auraColor from owned token end-to-end while preserving protected fields and leaking no null sentinels', async () => {
      const room = makeActiveRoom();
      const capture = setupTxCapture(room);

      let writtenIntent: RoomIntentDocument | null = null;
      firestoreMocks.setDoc.mockImplementation(
        async (_ref: unknown, data: unknown) => {
          writtenIntent = structuredClone(data) as RoomIntentDocument;
        },
      );

      useRoomStore.setState({
        status: 'connected',
        roomCode: room.roomCode,
        role: 'player',
        playerId: 'player-1',
        roomDoc: structuredClone(room),
      });

      const ok = await useRoomStore
        .getState()
        .patchRoomMapToken('map-1', 'tok-p1', {
          auraRadiusCells: undefined,
          auraColor: undefined,
        });
      expect(ok).toBe(true);
      expect(writtenIntent).not.toBeNull();
      expect(writtenIntent!.kind).toBe('map_token_patch');
      const submittedTokenPatch = writtenIntent!.payload.tokenPatch as Record<
        string,
        unknown
      >;
      expect(submittedTokenPatch.auraRadiusCells).toBeNull();
      expect(submittedTokenPatch.auraColor).toBeNull();

      const applyRes = await validateAndApplyRoomIntent(
        room.roomCode,
        writtenIntent!,
        structuredClone(room),
      );
      expect(applyRes.ok).toBe(true);

      const mapUpdate = capture.updates.find((u) => 'mapState' in u);
      expect(mapUpdate).toBeDefined();
      const updatedMapState = mapUpdate!.mapState as RoomMapState;
      const updatedToken = updatedMapState.maps
        .find((m) => m.id === 'map-1')!
        .tokens.find((t) => t.id === 'tok-p1')!;

      expect('auraRadiusCells' in updatedToken).toBe(false);
      expect('auraColor' in updatedToken).toBe(false);
      // Protected fields preserved
      expect(updatedToken.id).toBe('tok-p1');
      expect(updatedToken.ownerPlayerId).toBe('player-1');
      expect(updatedToken.name).toBe('Pikachu');
      expect(updatedToken.kind).toBe('pokemon');
      expect(updatedToken.affiliation).toBe('ally');
      expect(updatedToken.currentHp).toBe(10);
      expect(updatedToken.maxHp).toBe(10);
      expect(updatedToken.movementCells).toBe(4);
      expect(updatedToken.initiative).toBe(7);
      expect(updatedToken.statuses).toEqual(['burn1']);
      // No null sentinel persists on the stored token
      for (const value of Object.values(updatedToken)) {
        expect(value).not.toBeNull();
      }
    });

    it('never allows null sentinels on protected MapToken keys to clear them on the Master', async () => {
      const room = makeActiveRoom();
      const capture = setupTxCapture(room);

      const res = await validateAndApplyRoomIntent(
        room.roomCode,
        {
          id: 'tok-protected-nulls',
          kind: 'map_token_patch',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 2001,
          payload: {
            mapId: 'map-1',
            tokenId: 'tok-p1',
            tokenPatch: {
              auraRadiusCells: null,
              ownerPlayerId: null,
              name: null,
              kind: null,
              affiliation: null,
              currentHp: null,
              maxHp: null,
              statuses: null,
            },
          },
        },
        structuredClone(room),
      );
      expect(res.ok).toBe(true);

      const mapUpdate = capture.updates.find((u) => 'mapState' in u);
      expect(mapUpdate).toBeDefined();
      const updatedToken = (mapUpdate!.mapState as RoomMapState).maps[0]!
        .tokens[0]!;
      expect('auraRadiusCells' in updatedToken).toBe(false);
      expect(updatedToken.ownerPlayerId).toBe('player-1');
      expect(updatedToken.name).toBe('Pikachu');
      expect(updatedToken.kind).toBe('pokemon');
      expect(updatedToken.affiliation).toBe('ally');
      expect(updatedToken.currentHp).toBe(10);
      expect(updatedToken.maxHp).toBe(10);
      expect(updatedToken.statuses).toEqual(['burn1']);

      // A hidden token cannot be unhidden or modified via `hiddenFromPlayers: null`
      const hiddenRoom = makeActiveRoom();
      hiddenRoom.mapState!.maps[0]!.tokens[0]!.hiddenFromPlayers = true;
      const hiddenCapture = setupTxCapture(hiddenRoom);
      const hiddenRes = await validateAndApplyRoomIntent(
        hiddenRoom.roomCode,
        {
          id: 'tok-hidden-null',
          kind: 'map_token_patch',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 2002,
          payload: {
            mapId: 'map-1',
            tokenId: 'tok-p1',
            tokenPatch: {
              hiddenFromPlayers: null,
              auraRadiusCells: null,
            },
          },
        },
        structuredClone(hiddenRoom),
      );
      expect(hiddenRes.ok).toBe(false);
      expect(hiddenCapture.updates).toHaveLength(0);
    });

    it('rejects empty or whitespace-only token names on map_token_patch without deleting visible or hidden tokens', async () => {
      for (const blankName of ['', '   ', '\t\n']) {
        const visibleRoom = makeActiveRoom();
        const visibleCapture = setupTxCapture(visibleRoom);
        const visibleRes = await validateAndApplyRoomIntent(
          visibleRoom.roomCode,
          {
            id: `tok-blank-visible-${blankName.length}`,
            kind: 'map_token_patch',
            playerId: 'player-1',
            authUid: 'uid-player-1',
            status: 'pending',
            createdAt: 2010,
            payload: {
              mapId: 'map-1',
              tokenId: 'tok-p1',
              tokenPatch: { name: blankName },
            },
          },
          structuredClone(visibleRoom),
        );
        expect(visibleRes.ok).toBe(false);
        expect(visibleCapture.updates).toHaveLength(0);
        expect(visibleRoom.mapState!.maps[0]!.tokens).toHaveLength(1);

        const hiddenRoom = makeActiveRoom();
        hiddenRoom.mapState!.maps[0]!.tokens[0]!.hiddenFromPlayers = true;
        const hiddenCapture = setupTxCapture(hiddenRoom);
        const hiddenRes = await validateAndApplyRoomIntent(
          hiddenRoom.roomCode,
          {
            id: `tok-blank-hidden-${blankName.length}`,
            kind: 'map_token_patch',
            playerId: 'player-1',
            authUid: 'uid-player-1',
            status: 'pending',
            createdAt: 2011,
            payload: {
              mapId: 'map-1',
              tokenId: 'tok-p1',
              tokenPatch: { name: blankName },
            },
          },
          structuredClone(hiddenRoom),
        );
        expect(hiddenRes.ok).toBe(false);
        expect(hiddenCapture.updates).toHaveLength(0);
        expect(hiddenRoom.mapState!.maps[0]!.tokens).toHaveLength(1);
      }
    });
  });

  describe('arena_update_battlefield transform clearing and policy guardrails', () => {
    it('clears attackerTransform via standalone undefined clear end-to-end when player owns attacker', async () => {
      const room = makeActiveRoom();
      const capture = setupTxCapture(room);

      let writtenIntent: RoomIntentDocument | null = null;
      firestoreMocks.setDoc.mockImplementation(
        async (_ref: unknown, data: unknown) => {
          writtenIntent = structuredClone(data) as RoomIntentDocument;
        },
      );

      useRoomStore.setState({
        status: 'connected',
        roomCode: room.roomCode,
        role: 'player',
        playerId: 'player-1',
        roomDoc: structuredClone(room),
      });

      await useRoomStore.getState().updateRoomBattlefield({
        attackerTransform: undefined,
      });

      expect(writtenIntent).not.toBeNull();
      expect(writtenIntent!.kind).toBe('arena_update_battlefield');
      expect(
        (writtenIntent!.payload.patch as Record<string, unknown>)
          .attackerTransform,
      ).toBeNull();

      const applyRes = await validateAndApplyRoomIntent(
        room.roomCode,
        writtenIntent!,
        structuredClone(room),
      );
      expect(applyRes.ok).toBe(true);

      const bfUpdate = capture.updates.find((u) => 'arena.battlefield' in u);
      expect(bfUpdate).toBeDefined();
      const updatedBf = bfUpdate!['arena.battlefield'] as BattlefieldState;
      expect('attackerTransform' in updatedBf).toBe(false);
      expect(updatedBf.attackerTransform).toBeUndefined();
      // Nested transformsByRefId remains intact
      expect(updatedBf.transformsByRefId?.['player-2:p2-mon-a']).toEqual({
        kind: 'dynamax',
        roundsRemaining: 2,
      });
    });

    it('clears attackerTransform in a combined side-switch + transform clear while preserving nested transformsByRefId null entries', async () => {
      const room = makeActiveRoom();
      const capture = setupTxCapture(room);

      let writtenIntent: RoomIntentDocument | null = null;
      firestoreMocks.setDoc.mockImplementation(
        async (_ref: unknown, data: unknown) => {
          writtenIntent = structuredClone(data) as RoomIntentDocument;
        },
      );

      useRoomStore.setState({
        status: 'connected',
        roomCode: room.roomCode,
        role: 'player',
        playerId: 'player-1',
        roomDoc: structuredClone(room),
      });

      await useRoomStore.getState().updateRoomBattlefield({
        allySideIds: ['player-1:p1-mon-c', 'player-1:p1-mon-b'],
        attackerTransform: undefined,
        transformsByRefId: {
          'player-1:p1-mon-a': null,
          'player-2:p2-mon-a': { kind: 'dynamax', roundsRemaining: 2 },
        },
      });

      expect(writtenIntent).not.toBeNull();
      const applyRes = await validateAndApplyRoomIntent(
        room.roomCode,
        writtenIntent!,
        structuredClone(room),
      );
      expect(applyRes.ok).toBe(true);

      const bfUpdate = capture.updates.find((u) => 'arena.battlefield' in u);
      expect(bfUpdate).toBeDefined();
      const updatedBf = bfUpdate!['arena.battlefield'] as BattlefieldState;
      expect(updatedBf.allySideIds).toEqual([
        'player-1:p1-mon-c',
        'player-1:p1-mon-b',
      ]);
      expect('attackerTransform' in updatedBf).toBe(false);
      expect(updatedBf.transformsByRefId).toEqual({
        'player-1:p1-mon-a': null,
        'player-2:p2-mon-a': { kind: 'dynamax', roundsRemaining: 2 },
      });
    });

    it('rejects attackerTransform null clears for unowned attackers and rejects Master-only keys even with null values', async () => {
      const room = makeActiveRoom();
      const capture = setupTxCapture(room);

      // player-2 does NOT own attackerId (player-1:p1-mon-a)
      expect(
        isAllowedPlayerBattlefieldPatchInRoomDoc(
          { roomDoc: room, playerId: 'player-2', role: 'player' },
          {
            attackerTransform:
              null as unknown as BattlefieldState['attackerTransform'],
          },
        ),
      ).toBe(false);

      const unownedRes = await validateAndApplyRoomIntent(
        room.roomCode,
        {
          id: 'bf-unowned-clear',
          kind: 'arena_update_battlefield',
          playerId: 'player-2',
          authUid: 'uid-player-2',
          status: 'pending',
          createdAt: 3001,
          payload: {
            patch: { attackerTransform: null },
          },
        },
        structuredClone(room),
      );
      expect(unownedRes.ok).toBe(false);

      // Master-only keys with null values must be rejected even for attacker owner
      const masterOnlyNullPatches: Array<Record<string, unknown>> = [
        { terrain: null },
        { defenderTransform: null },
        { allowFreeTransformations: null },
        { dynamaxSpotActive: null },
        { hideMoveEffectiveness: null },
        { attackerTransform: null, allowFreeTransformations: null },
        { attackerTransform: null, terrain: null },
      ];

      for (let i = 0; i < masterOnlyNullPatches.length; i += 1) {
        const patch = masterOnlyNullPatches[i] as Partial<BattlefieldState>;
        expect(
          isAllowedPlayerBattlefieldPatchInRoomDoc(
            { roomDoc: room, playerId: 'player-1', role: 'player' },
            patch,
          ),
        ).toBe(false);

        const res = await validateAndApplyRoomIntent(
          room.roomCode,
          {
            id: `bf-master-null-${i}`,
            kind: 'arena_update_battlefield',
            playerId: 'player-1',
            authUid: 'uid-player-1',
            status: 'pending',
            createdAt: 3100 + i,
            payload: { patch },
          },
          structuredClone(room),
        );
        expect(res.ok).toBe(false);
      }

      expect(capture.updates).toHaveLength(0);
    });
  });

  describe('arena_patch_pokemon optional field clearing and safety guardrails', () => {
    it('deletes substituteHp via plain object patch with undefined on active non-owned combatant', async () => {
      const room = makeActiveRoom();
      const capture = setupTxCapture(room);

      let writtenIntent: RoomIntentDocument | null = null;
      firestoreMocks.setDoc.mockImplementation(
        async (_ref: unknown, data: unknown) => {
          writtenIntent = structuredClone(data) as RoomIntentDocument;
        },
      );

      useRoomStore.setState({
        status: 'connected',
        roomCode: room.roomCode,
        role: 'player',
        playerId: 'player-1',
        roomDoc: structuredClone(room),
      });

      const ok = await useRoomStore
        .getState()
        .updateRoomPokemon('player-2:p2-mon-a', {
          substituteHp: undefined,
          flinched: undefined,
        });
      expect(ok).toBe(true);
      expect(writtenIntent).not.toBeNull();
      expect(writtenIntent!.kind).toBe('arena_patch_pokemon');
      const submittedPatch = writtenIntent!.payload.patch as Record<
        string,
        unknown
      >;
      expect(submittedPatch.substituteHp).toBeNull();
      expect(submittedPatch.flinched).toBeNull();

      const applyRes = await validateAndApplyRoomIntent(
        room.roomCode,
        writtenIntent!,
        structuredClone(room),
      );
      expect(applyRes.ok).toBe(true);

      const teamUpdate = capture.updates.find(
        (u) => 'players.player-2.team' in u || 'team' in u,
      );
      expect(teamUpdate).toBeDefined();
      const updatedTeam = (teamUpdate!['players.player-2.team'] ??
        teamUpdate!.team) as PokemonInstance[];
      const target = updatedTeam.find((m) => m.instanceId === 'p2-mon-a')!;
      expect('substituteHp' in target).toBe(false);
      expect('flinched' in target).toBe(false);
      expect(target.substituteHp).toBeUndefined();
      expect(target.currentHp).toBe(10);
    });

    it('deletes substituteHp via updater function (both undefined assignment and delete) on active non-owned combatant', async () => {
      const updaters: Array<(p: PokemonInstance) => PokemonInstance> = [
        (p) => ({ ...p, substituteHp: undefined }),
        (p) => {
          const next = { ...p };
          delete next.substituteHp;
          return next;
        },
      ];

      for (const updater of updaters) {
        const room = makeActiveRoom();
        const capture = setupTxCapture(room);

        let writtenIntent: RoomIntentDocument | null = null;
        firestoreMocks.setDoc.mockImplementation(
          async (_ref: unknown, data: unknown) => {
            writtenIntent = structuredClone(data) as RoomIntentDocument;
          },
        );

        useRoomStore.setState({
          status: 'connected',
          roomCode: room.roomCode,
          role: 'player',
          playerId: 'player-1',
          roomDoc: structuredClone(room),
        });

        const ok = await useRoomStore
          .getState()
          .updateRoomPokemon('player-2:p2-mon-a', updater);
        expect(ok).toBe(true);
        expect(writtenIntent).not.toBeNull();
        expect(
          (writtenIntent!.payload.patch as Record<string, unknown>)
            .substituteHp,
        ).toBeNull();

        const applyRes = await validateAndApplyRoomIntent(
          room.roomCode,
          writtenIntent!,
          structuredClone(room),
        );
        expect(applyRes.ok).toBe(true);

        const teamUpdate = capture.updates.find(
          (u) => 'players.player-2.team' in u || 'team' in u,
        );
        expect(teamUpdate).toBeDefined();
        const updatedTeam = (teamUpdate!['players.player-2.team'] ??
          teamUpdate!.team) as PokemonInstance[];
        const target = updatedTeam.find((m) => m.instanceId === 'p2-mon-a')!;
        expect('substituteHp' in target).toBe(false);
        expect(target.substituteHp).toBeUndefined();
        expect(target.nickname).toBe('Staryu');
      }
    });

    it('rejects null clears of non-safe keys on unowned Pokémon and preserves required combat-safe fields against null', async () => {
      const room = makeActiveRoom();
      const capture = setupTxCapture(room);

      const badRes = await validateAndApplyRoomIntent(
        room.roomCode,
        {
          id: 'pkmn-unsafe-null',
          kind: 'arena_patch_pokemon',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 4001,
          payload: {
            refId: 'player-2:p2-mon-a',
            patch: {
              nickname: null,
              heldItem: null,
              speciesId: null,
            },
          },
        },
        structuredClone(room),
      );
      expect(badRes.ok).toBe(false);
      expect(capture.updates).toHaveLength(0);

      // Required combat-safe keys (currentHp, currentWill, statuses) must not be cleared by null
      const mixedRes = await validateAndApplyRoomIntent(
        room.roomCode,
        {
          id: 'pkmn-mixed-null',
          kind: 'arena_patch_pokemon',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 4002,
          payload: {
            refId: 'player-2:p2-mon-a',
            patch: {
              substituteHp: null,
              currentHp: null,
              currentWill: null,
              statuses: null,
              nickname: null,
            },
          },
        },
        structuredClone(room),
      );
      expect(mixedRes.ok).toBe(true);

      const teamUpdate = capture.updates.find(
        (u) => 'players.player-2.team' in u || 'team' in u,
      );
      expect(teamUpdate).toBeDefined();
      const updatedTeam = (teamUpdate!['players.player-2.team'] ??
        teamUpdate!.team) as PokemonInstance[];
      const target = updatedTeam.find((m) => m.instanceId === 'p2-mon-a')!;
      expect('substituteHp' in target).toBe(false);
      expect(target.currentHp).toBe(10);
      expect(target.currentWill).toBe(4);
      expect(target.statuses).toEqual([]);
      expect(target.nickname).toBe('Staryu');
    });

    it('rejects arena_patch_pokemon with spoofed instanceId on an owned Pokémon with zero writes to other players, wilds, or NPCs', async () => {
      const room = makeActiveRoom();
      room.wildRoster = [makePokemon('wild-zubat', 'Zubat')];
      room.npcRoster = [
        {
          id: 'npc-1',
          name: 'Giovanni',
          title: 'Boss',
          rank: 'master',
          team: [makePokemon('npc-persian', 'Persian')],
        },
      ];
      const capture = setupTxCapture(room);

      for (const [idx, spoofedId] of [
        'p2-mon-a',
        'wild-zubat',
        'npc-persian',
        '',
        null,
      ].entries()) {
        const res = await validateAndApplyRoomIntent(
          room.roomCode,
          {
            id: `pkmn-spoof-${idx}`,
            kind: 'arena_patch_pokemon',
            playerId: 'player-1',
            authUid: 'uid-player-1',
            status: 'pending',
            createdAt: 4100 + idx,
            payload: {
              refId: 'player-1:p1-mon-a',
              patch: {
                instanceId: spoofedId,
                nickname: 'Hacked',
                currentHp: 0,
              },
            },
          },
          structuredClone(room),
        );
        expect(res.ok).toBe(false);
      }

      expect(capture.updates).toHaveLength(0);
    });

    it('accepts arena_patch_pokemon on an owned Pokémon when instanceId is omitted or unchanged, preserving instanceId and null clears', async () => {
      const room = makeActiveRoom();
      const capture = setupTxCapture(room);

      const res = await validateAndApplyRoomIntent(
        room.roomCode,
        {
          id: 'pkmn-owned-unchanged-id',
          kind: 'arena_patch_pokemon',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 4200,
          payload: {
            refId: 'player-1:p1-mon-a',
            patch: {
              instanceId: 'p1-mon-a',
              nickname: 'Sparky',
              heldItem: null,
            },
          },
        },
        structuredClone(room),
      );
      expect(res.ok).toBe(true);

      const p1Update = capture.updates.find(
        (u) => 'players.player-1.team' in u || 'team' in u,
      );
      expect(p1Update).toBeDefined();
      const updatedTeam = (p1Update!['players.player-1.team'] ??
        p1Update!.team) as PokemonInstance[];
      const patched = updatedTeam.find((m) => m.instanceId === 'p1-mon-a')!;
      expect(patched).toBeDefined();
      expect(patched.instanceId).toBe('p1-mon-a');
      expect(patched.nickname).toBe('Sparky');
      expect('heldItem' in patched).toBe(false);
      // Other player's team was never touched
      expect(
        capture.updates.some((u) => 'players.player-2.team' in u),
      ).toBe(false);
    });

    it('omits instanceId from computedPatch when updateRoomPokemon uses a function updater on a non-owned active target', async () => {
      const room = makeActiveRoom();

      let writtenIntent: RoomIntentDocument | null = null;
      firestoreMocks.setDoc.mockImplementation(
        async (_ref: unknown, data: unknown) => {
          writtenIntent = structuredClone(data) as RoomIntentDocument;
        },
      );

      useRoomStore.setState({
        status: 'connected',
        roomCode: room.roomCode,
        role: 'player',
        playerId: 'player-1',
        roomDoc: structuredClone(room),
      });

      const ok = await useRoomStore
        .getState()
        .updateRoomPokemon('player-2:p2-mon-a', (p) => ({
          ...p,
          currentHp: 6,
          substituteHp: undefined,
        }));
      expect(ok).toBe(true);
      expect(writtenIntent).not.toBeNull();
      const submittedPatch = writtenIntent!.payload.patch as Record<
        string,
        unknown
      >;
      expect('instanceId' in submittedPatch).toBe(false);
      expect(submittedPatch.currentHp).toBe(6);
      expect(submittedPatch.substituteHp).toBeNull();
    });

    it('pins prev.instanceId in applyPokemonPatchInRoomDoc across player, wild, NPC, and bare-ID branches, and in clampPokemonCombatVitals', () => {
      const room = makeActiveRoom();
      room.wildRoster = [makePokemon('wild-zubat', 'Zubat')];
      room.npcRoster = [
        {
          id: 'npc-1',
          name: 'Giovanni',
          title: 'Boss',
          rank: 'master',
          team: [makePokemon('npc-persian', 'Persian')],
        },
      ];

      const maliciousUpdater = (p: PokemonInstance): PokemonInstance => ({
        ...p,
        instanceId: 'p2-mon-a',
        currentHp: 3,
      });

      // 1. Player team branch (owner:id)
      const playerRes = applyPokemonPatchInRoomDoc(
        room,
        'player-1:p1-mon-a',
        maliciousUpdater,
        'patch-pin-1',
        5000,
      );
      expect(playerRes?.updatedPokemon.instanceId).toBe('p1-mon-a');
      expect(playerRes?.updatedPokemon.currentHp).toBe(3);

      // 2. Wild roster branch (wild:id)
      const wildRes = applyPokemonPatchInRoomDoc(
        room,
        'wild:wild-zubat',
        maliciousUpdater,
        'patch-pin-2',
        5001,
      );
      expect(wildRes?.updatedPokemon.instanceId).toBe('wild-zubat');
      expect(wildRes?.updatedPokemon.currentHp).toBe(3);

      // 3. NPC roster branch under wild:id
      const npcViaWildRes = applyPokemonPatchInRoomDoc(
        room,
        'wild:npc-persian',
        maliciousUpdater,
        'patch-pin-3',
        5002,
      );
      expect(npcViaWildRes?.updatedPokemon.instanceId).toBe('npc-persian');
      expect(npcViaWildRes?.updatedPokemon.currentHp).toBe(3);

      // 4. Bare ID fallback: player team
      const barePlayerRes = applyPokemonPatchInRoomDoc(
        room,
        'p1-mon-b',
        maliciousUpdater,
        'patch-pin-4',
        5003,
      );
      expect(barePlayerRes?.updatedPokemon.instanceId).toBe('p1-mon-b');

      // 5. Bare ID fallback: wild roster
      const bareWildRes = applyPokemonPatchInRoomDoc(
        room,
        'wild-zubat',
        maliciousUpdater,
        'patch-pin-5',
        5004,
      );
      expect(bareWildRes?.updatedPokemon.instanceId).toBe('wild-zubat');

      // 6. Bare ID fallback: legacy NPC roster
      const bareNpcRes = applyPokemonPatchInRoomDoc(
        room,
        'npc-persian',
        maliciousUpdater,
        'patch-pin-6',
        5005,
      );
      expect(bareNpcRes?.updatedPokemon.instanceId).toBe('npc-persian');

      // 7. clampPokemonCombatVitals pins prev.instanceId
      const prev = makePokemon('p1-mon-a', 'Pikachu');
      const clamped = clampPokemonCombatVitals(prev, {
        ...prev,
        instanceId: 'p2-mon-a',
        currentHp: 5,
      });
      expect(clamped.instanceId).toBe('p1-mon-a');
      expect(clamped.currentHp).toBe(5);
    });
  });
});
