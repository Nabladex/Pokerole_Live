import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BattlefieldState, PokemonInstance } from '../types';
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
  PLAYER_COMBAT_MASTER_ONLY_ERROR,
  PLAYER_NON_OWNED_COMBAT_SAFE_KEYS,
  filterBattleSafePokemonPatch,
  isAllowedPlayerBattlefieldPatchInRoomDoc,
  isOwnedPokemonInRoomDoc,
  isPokemonOwnedByPlayerInRoomDoc,
  isTransientRoomIntentError,
  sanitizePlayerCombatantSwitchPayload,
  validatePlayerLiveBattlePatchIntent,
} from './roomHelpers';
import {
  buildFreshRoomDocument,
  validateAndApplyRoomIntent,
  type RoomIntentDocument,
} from './roomService';
import { useRoomStore } from '../store/useRoomStore';

function makePokemon(instanceId: string, nickname: string): PokemonInstance {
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
  };
}

function makeActiveBattleRoom(): RoomDocument {
  const room = buildFreshRoomDocument({
    roomCode: 'ARENA-01',
    hostId: 'master-1',
    masterUid: 'uid-master-1',
    trainerName: 'Master Oak',
    trainerRank: 'master',
    defenseMode: 'videogame',
    patchId: 'init-1',
    now: 1000,
  });

  room.players['player-1'] = {
    ...room.players['master-1'],
    playerId: 'player-1',
    authUid: 'uid-player-1',
    trainerName: 'Ash',
    role: 'player',
    team: [
      makePokemon('p1-mon-a', 'Pikachu'),
      makePokemon('p1-mon-b', 'Bulbasaur'),
      makePokemon('p1-mon-c', 'Charizard'),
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
      makePokemon('p2-mon-a', 'Staryu'),
      makePokemon('p2-mon-b', 'Psyduck'),
    ],
    lastPatchId: 'p2-init',
  };

  room.arena.battleStatus = 'active';
  room.arena.attackerId = 'player-1:p1-mon-a';
  room.arena.defenderId = 'player-2:p2-mon-a';
  room.arena.battlefield = {
    terrain: 'none',
    battleFormat: '2v2',
    attackerHazards: [],
    defenderHazards: [],
    attackerScreens: [],
    defenderScreens: [],
    allySideIds: ['player-1:p1-mon-a', 'player-1:p1-mon-b'],
    foeSideIds: ['player-2:p2-mon-a', 'player-2:p2-mon-b'],
    transformsByRefId: {
      'player-2:p2-mon-a': { kind: 'dynamax', roundsRemaining: 2 },
    },
  };
  return room;
}

function setupTxCapture(room: RoomDocument) {
  const updates: Array<Record<string, unknown>> = [];
  const deletedPaths: string[] = [];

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
        delete: (ref: { path?: string }) => {
          if (ref?.path) deletedPaths.push(ref.path);
        },
      }),
  );

  return { updates, deletedPaths };
}

describe('Shared arena intent validation policy & Master retry queue', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authMocks.authInstance.currentUser = { uid: 'uid-player-1' };
    firestoreMocks.setDoc.mockResolvedValue(undefined);
    firestoreMocks.deleteDoc.mockResolvedValue(undefined);
    firestoreMocks.updateDoc.mockResolvedValue(undefined);
  });

  afterEach(async () => {
    vi.useRealTimers();
    await useRoomStore.getState().leaveRoom();
  });

  describe('arena_update_battlefield shared ownership-scoped policy', () => {
    it('accepts valid self-owned allySideIds/foeSideIds switches and attackerTransform/transformsByRefId patches', async () => {
      const room = makeActiveBattleRoom();
      const capture = setupTxCapture(room);

      // 1. Self-owned allySideIds switch (2v2 / Horde)
      const allySwitchRes = await validateAndApplyRoomIntent(
        'ARENA-01',
        {
          id: 'bf-ally-switch',
          kind: 'arena_update_battlefield',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 1001,
          payload: {
            patch: {
              allySideIds: ['player-1:p1-mon-c', 'player-1:p1-mon-b'],
            },
          },
        },
        room,
      );
      expect(allySwitchRes.ok).toBe(true);

      // 2. Self-owned foeSideIds switch by player-2
      const foeSwitchRes = await validateAndApplyRoomIntent(
        'ARENA-01',
        {
          id: 'bf-foe-switch',
          kind: 'arena_update_battlefield',
          playerId: 'player-2',
          authUid: 'uid-player-2',
          status: 'pending',
          createdAt: 1002,
          payload: {
            patch: {
              foeSideIds: ['player-2:p2-mon-b', 'player-2:p2-mon-a'],
            },
          },
        },
        room,
      );
      expect(foeSwitchRes.ok).toBe(true);

      // 3. Self-owned attackerTransform + matching transformsByRefId (Mega / Dynamax / Tera)
      const transformRes = await validateAndApplyRoomIntent(
        'ARENA-01',
        {
          id: 'bf-transform',
          kind: 'arena_update_battlefield',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 1003,
          payload: {
            patch: {
              attackerTransform: {
                kind: 'mega',
              },
              transformsByRefId: {
                'player-2:p2-mon-a': { kind: 'dynamax', roundsRemaining: 2 },
                'player-1:p1-mon-a': {
                  kind: 'mega',
                },
              },
            },
          },
        },
        room,
      );
      expect(transformRes.ok).toBe(true);
      expect(capture.updates).toHaveLength(3);
    });

    it('rejects non-owned side switches, cross-combatant transformsByRefId edits, terrain, and MasterBattleOptions', async () => {
      const room = makeActiveBattleRoom();
      const capture = setupTxCapture(room);

      const invalidPatches: Array<Partial<BattlefieldState>> = [
        // Replacing opponent slot in foeSideIds
        { foeSideIds: ['player-1:p1-mon-c', 'player-2:p2-mon-b'] },
        // Changing array length
        { allySideIds: ['player-1:p1-mon-a'] },
        // Mutating another player's transformsByRefId entry
        {
          attackerTransform: { kind: 'terastallize', teraType: 'Electric' },
          transformsByRefId: {
            'player-2:p2-mon-a': null,
            'player-1:p1-mon-a': { kind: 'terastallize', teraType: 'Electric' },
          },
        },
        // Master-only terrain
        { terrain: 'electric' },
        // MasterBattleOptions flags
        { allowFreeTransformations: true },
        { dynamaxSpotActive: true },
        { hideMoveEffectiveness: true },
      ];

      for (let i = 0; i < invalidPatches.length; i += 1) {
        const patch = invalidPatches[i];
        expect(
          isAllowedPlayerBattlefieldPatchInRoomDoc(
            { roomDoc: room, playerId: 'player-1', role: 'player' },
            patch,
          ),
        ).toBe(false);

        const res = await validateAndApplyRoomIntent(
          'ARENA-01',
          {
            id: `bf-invalid-${i}`,
            kind: 'arena_update_battlefield',
            playerId: 'player-1',
            authUid: 'uid-player-1',
            status: 'pending',
            createdAt: 1100 + i,
            payload: { patch },
          },
          room,
        );
        expect(res.ok).toBe(false);
        expect(res.retryable).toBeUndefined();
      }
      expect(capture.updates).toHaveLength(0);
    });
  });

  describe('arena_patch_pokemon preserves all 33 PLAYER_NON_OWNED_COMBAT_SAFE_KEYS', () => {
    it('preserves all 33 combat-safe fields on an active non-owned target while stripping non-combat fields', async () => {
      const room = makeActiveBattleRoom();
      const capture = setupTxCapture(room);

      const fullCombatPatch: Partial<PokemonInstance> = {
        currentHp: 6,
        currentWill: 2,
        lethalDamage: 1,
        lethalDamageStabilized: true,
        statuses: [{ id: 'burn1', roundsElapsed: 0, treatmentSuccesses: 0 }],
        flinched: true,
        trappedRounds: 3,
        choiceLockedMoveId: 'surf',
        chargingMove: {
          moveId: 'solar-beam',
          moveNameIt: 'Solarraggio',
          startedRound: 1,
        },
        outOfRange: {
          moveId: 'fly',
          moveNameIt: 'Volo',
          zone: 'sky',
          startedRound: 1,
        },
        itemKnockedOff: true,
        itemConsumedInBattle: true,
        leftoversHealedTotal: 2,
        isSeeded: true,
        isCursed: true,
        isInfatuated: true,
        tauntedRounds: 2,
        encoreRounds: 2,
        substituteHp: 4,
        perishSongRounds: 3,
        transformedState: {
          copiedSpeciesId: 'pikachu',
          copiedName: 'Pikachu',
          copiedTypes: ['Electric'],
          originalSpeciesId: 'staryu',
          originalAbilityId: 'static',
          originalMoves: ['thunder-shock'],
          originalAttributes: {
            strength: 2,
            dexterity: 3,
            vitality: 2,
            special: 2,
            insight: 2,
          },
        },
        volatileAbilityId: 'intimidate',
        disguiseBroken: true,
        iceFaceBroken: true,
        iceFaceHp: 3,
        iceFaceHailRounds: 1,
        thermalExchangeTriggered: true,
        bladeFormeActive: true,
        emergencyExitTriggered: true,
        sturdyUsedThisScene: true,
        hitByCatastrofeThisBattle: true,
        lastDamageTakenThisRound: { amount: 4, category: 'physical' },
        batonPassBoostLockRecipientId: 'player-2:p2-mon-b',
        healLockedUntilNextDay: true,
        battleHpHealedThisRound: 2,
        flinchedThisRound: true,
        // Disallowed non-combat fields that MUST be stripped:
        nickname: 'HackedName',
        speciesId: 'mewtwo',
        heldItem: 'master-ball',
        loyalty: 5,
      };

      // Verify our test covers all 36 keys in PLAYER_NON_OWNED_COMBAT_SAFE_KEYS
      expect(PLAYER_NON_OWNED_COMBAT_SAFE_KEYS).toHaveLength(36);
      const filtered = filterBattleSafePokemonPatch(fullCombatPatch);
      for (const key of PLAYER_NON_OWNED_COMBAT_SAFE_KEYS) {
        expect(key in filtered).toBe(true);
      }
      expect('nickname' in filtered).toBe(false);
      expect('speciesId' in filtered).toBe(false);
      expect('heldItem' in filtered).toBe(false);
      expect('loyalty' in filtered).toBe(false);

      const res = await validateAndApplyRoomIntent(
        'ARENA-01',
        {
          id: 'patch-all-33',
          kind: 'arena_patch_pokemon',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 1200,
          payload: {
            refId: 'player-2:p2-mon-a',
            patch: fullCombatPatch,
          },
        },
        room,
      );
      expect(res.ok).toBe(true);

      const teamUpdate = capture.updates.find(
        (u) => 'players.player-2.team' in u || 'team' in u,
      );
      expect(teamUpdate).toBeDefined();
      const updatedTeam = (teamUpdate!['players.player-2.team'] ??
        teamUpdate!.team) as PokemonInstance[];
      const target = updatedTeam.find((m) => m.instanceId === 'p2-mon-a')!;
      expect(target.currentHp).toBe(6);
      expect(target.lethalDamage).toBe(1);
      expect(target.flinched).toBe(true);
      expect(target.trappedRounds).toBe(3);
      expect(target.substituteHp).toBe(4);
      expect(target.disguiseBroken).toBe(true);
      expect(target.battleHpHealedThisRound).toBe(2);
      // Stripped fields must remain intact
      expect(target.nickname).toBe('Staryu');
      expect(target.speciesId).toBe('pikachu');
      expect(target.heldItem).toBe('oran-berry');
      expect(target.loyalty).toBe(2);
    });
  });

  describe('setRoomAttacker / setRoomDefender battlefieldPatch forwarding and atomic Master apply', () => {
    it('forwards valid battlefieldPatch from player setRoomAttacker and setRoomDefender and rejects invalid ones', async () => {
      const room = makeActiveBattleRoom();

      useRoomStore.setState({
        roomCode: 'ARENA-01',
        playerId: 'player-1',
        role: 'player',
        status: 'connected',
        roomDoc: room,
        errorMessage: null,
      });

      const validAllyPatch: Partial<BattlefieldState> = {
        allySideIds: ['player-1:p1-mon-c', 'player-1:p1-mon-b'],
      };
      const atkOk = await useRoomStore
        .getState()
        .setRoomAttacker('player-1:p1-mon-c', validAllyPatch);
      expect(atkOk).toBe(true);
      expect(firestoreMocks.setDoc).toHaveBeenCalledTimes(1);
      const atkIntent = firestoreMocks.setDoc.mock.calls[0][1] as RoomIntentDocument;
      expect(atkIntent.kind).toBe('arena_set_attacker');
      expect(atkIntent.payload).toEqual({
        refId: 'player-1:p1-mon-c',
        battlefieldPatch: validAllyPatch,
      });

      // Invalid Master-only battlefieldPatch rejected client-side without setDoc
      firestoreMocks.setDoc.mockClear();
      const badAtkOk = await useRoomStore
        .getState()
        .setRoomAttacker('player-1:p1-mon-c', { terrain: 'grassy' });
      expect(badAtkOk).toBe(false);
      expect(firestoreMocks.setDoc).not.toHaveBeenCalled();

      // Player-2 setRoomDefender forwards valid foeSideIds patch
      authMocks.authInstance.currentUser = { uid: 'uid-player-2' };
      useRoomStore.setState({
        roomCode: 'ARENA-01',
        playerId: 'player-2',
        role: 'player',
        status: 'connected',
        roomDoc: room,
        errorMessage: null,
      });
      const validFoePatch: Partial<BattlefieldState> = {
        foeSideIds: ['player-2:p2-mon-b', 'player-2:p2-mon-a'],
      };
      const defOk = await useRoomStore
        .getState()
        .setRoomDefender('player-2:p2-mon-b', validFoePatch);
      expect(defOk).toBe(true);
      expect(firestoreMocks.setDoc).toHaveBeenCalledTimes(1);
      const defIntent = firestoreMocks.setDoc.mock.calls[0][1] as RoomIntentDocument;
      expect(defIntent.kind).toBe('arena_set_defender');
      expect(defIntent.payload).toEqual({
        refId: 'player-2:p2-mon-b',
        battlefieldPatch: validFoePatch,
      });
    });

    it('applies valid battlefieldPatch atomically in validateAndApplyRoomIntent and rejects disallowed battlefieldPatch', async () => {
      const room = makeActiveBattleRoom();
      const capture = setupTxCapture(room);

      const atkRes = await validateAndApplyRoomIntent(
        'ARENA-01',
        {
          id: 'switch-atk-1',
          kind: 'arena_set_attacker',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 1300,
          payload: {
            refId: 'player-1:p1-mon-c',
            battlefieldPatch: {
              allySideIds: ['player-1:p1-mon-c', 'player-1:p1-mon-b'],
            },
          },
        },
        room,
      );
      expect(atkRes.ok).toBe(true);
      expect(capture.updates).toHaveLength(1);
      expect(capture.updates[0]['arena.attackerId']).toBe('player-1:p1-mon-c');
      expect(
        (capture.updates[0]['arena.battlefield'] as BattlefieldState).allySideIds,
      ).toEqual(['player-1:p1-mon-c', 'player-1:p1-mon-b']);

      const defRes = await validateAndApplyRoomIntent(
        'ARENA-01',
        {
          id: 'switch-def-1',
          kind: 'arena_set_defender',
          playerId: 'player-2',
          authUid: 'uid-player-2',
          status: 'pending',
          createdAt: 1301,
          payload: {
            refId: 'player-2:p2-mon-b',
            battlefieldPatch: {
              foeSideIds: ['player-2:p2-mon-b', 'player-2:p2-mon-a'],
            },
          },
        },
        room,
      );
      expect(defRes.ok).toBe(true);
      expect(capture.updates).toHaveLength(2);
      expect(capture.updates[1]['arena.defenderId']).toBe('player-2:p2-mon-b');
      expect(
        (capture.updates[1]['arena.battlefield'] as BattlefieldState).foeSideIds,
      ).toEqual(['player-2:p2-mon-b', 'player-2:p2-mon-a']);

      // Disallowed MasterBattleOptions inside battlefieldPatch is rejected
      const badRes = await validateAndApplyRoomIntent(
        'ARENA-01',
        {
          id: 'switch-atk-bad',
          kind: 'arena_set_attacker',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 1302,
          payload: {
            refId: 'player-1:p1-mon-c',
            battlefieldPatch: { allowFreeTransformations: true },
          },
        },
        room,
      );
      expect(badRes.ok).toBe(false);
      expect(capture.updates).toHaveLength(2);
    });
  });

  describe('Transient error classification, /players hydration gate, and bounded Master retry queue', () => {
    it('classifies transient vs permanent errors and leaves transient intents pending in Firestore', async () => {
      const room = makeActiveBattleRoom();

      expect(isTransientRoomIntentError({ code: 'aborted' })).toBe(true);
      expect(isTransientRoomIntentError({ code: 'unavailable' })).toBe(true);
      expect(isTransientRoomIntentError({ code: 'deadline-exceeded' })).toBe(true);
      expect(isTransientRoomIntentError({ code: 'resource-exhausted' })).toBe(true);
      expect(isTransientRoomIntentError(new TypeError('Failed to fetch'))).toBe(true);
      expect(isTransientRoomIntentError({ code: 'permission-denied' })).toBe(false);
      expect(isTransientRoomIntentError({ code: 'invalid-argument' })).toBe(false);
      expect(isTransientRoomIntentError(new Error('Validation failed'))).toBe(false);

      // Transient error does NOT delete the intent document
      firestoreMocks.runTransaction.mockRejectedValueOnce(
        Object.assign(new Error('Transaction aborted'), { code: 'aborted' }),
      );
      const transientRes = await validateAndApplyRoomIntent(
        'ARENA-01',
        {
          id: 'intent-transient',
          kind: 'arena_append_log',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 1400,
          payload: { kind: 'info', text: 'Pikachu usa Fulmine!' },
        },
        room,
      );
      expect(transientRes.ok).toBe(false);
      expect(transientRes.retryable).toBe(true);
      expect(firestoreMocks.deleteDoc).not.toHaveBeenCalled();

      // Permanent error DOES delete the intent document
      firestoreMocks.runTransaction.mockRejectedValueOnce(
        Object.assign(new Error('Permission denied'), { code: 'permission-denied' }),
      );
      const permanentRes = await validateAndApplyRoomIntent(
        'ARENA-01',
        {
          id: 'intent-permanent',
          kind: 'arena_append_log',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 1401,
          payload: { kind: 'info', text: 'Pikachu usa Fulmine!' },
        },
        room,
      );
      expect(permanentRes.ok).toBe(false);
      expect(permanentRes.retryable).toBeUndefined();
      expect(firestoreMocks.deleteDoc).toHaveBeenCalledTimes(1);
    });

    it('waits for /players hydration before subscribing to /intents and retries transient errors with bounded backoff', async () => {
      vi.useFakeTimers();
      authMocks.authInstance.currentUser = { uid: 'uid-master-1' };

      const fullRoom = makeActiveBattleRoom();
      // Root doc only contains master-1; player-1 lives in /players subcollection
      const rootOnlyDoc: RoomDocument = {
        ...structuredClone(fullRoom),
        players: {
          'master-1': structuredClone(fullRoom.players['master-1']),
        },
      };

      type RootSnapCb = (snap: {
        exists: () => boolean;
        data: () => RoomDocument;
        metadata: { fromCache: boolean; hasPendingWrites: boolean };
      }) => void;
      type CollectionSnapCb = (snap: {
        docs: Array<{ id: string; data: () => unknown }>;
        metadata?: { fromCache: boolean; hasPendingWrites: boolean };
      }) => void;

      let onRootSnap: RootSnapCb | null = null;
      let onPlayersSnap: CollectionSnapCb | null = null;
      let onIntentsSnap: CollectionSnapCb | null = null;
      let intentsSubscribeCount = 0;

      firestoreMocks.onSnapshot.mockImplementation(
        (target: unknown, arg2: unknown, arg3?: unknown) => {
          const onNext = (
            typeof arg2 === 'function' ? arg2 : arg3
          ) as (snap: unknown) => void;
          const targetObj = target as {
            type?: string;
            path?: string;
            target?: { path?: string };
          };
          const path = targetObj?.path ?? targetObj?.target?.path ?? '';
          if (path === 'rooms/ARENA-01') {
            onRootSnap = onNext as RootSnapCb;
          } else if (path === 'rooms/ARENA-01/players') {
            onPlayersSnap = onNext as CollectionSnapCb;
          } else if (path === 'rooms/ARENA-01/intents') {
            intentsSubscribeCount += 1;
            onIntentsSnap = onNext as CollectionSnapCb;
          }
          return vi.fn();
        },
      );

      // Connect as Master by resuming room
      useRoomStore.setState({
        roomCode: 'ARENA-01',
        playerId: 'master-1',
        role: 'master',
        savedRoomCode: 'ARENA-01',
        savedRole: 'master',
        status: 'reconnecting',
        roomDoc: null,
        errorMessage: null,
      });

      await useRoomStore.getState().reconnectSavedRoom();
      expect(onRootSnap).not.toBeNull();
      expect(onPlayersSnap).not.toBeNull();

      // 1. Emit root server snapshot BEFORE /players hydrates -> intents MUST NOT subscribe yet
      onRootSnap!({
        exists: () => true,
        data: () => structuredClone(rootOnlyDoc),
        metadata: { fromCache: false, hasPendingWrites: false },
      });
      expect(intentsSubscribeCount).toBe(0);
      expect(onIntentsSnap).toBeNull();

      // 2. Emit /players server snapshot -> intents subscribes immediately
      onPlayersSnap!({
        docs: [
          { id: 'master-1', data: () => structuredClone(fullRoom.players['master-1']) },
          { id: 'player-1', data: () => structuredClone(fullRoom.players['player-1']) },
          { id: 'player-2', data: () => structuredClone(fullRoom.players['player-2']) },
        ],
        metadata: { fromCache: false, hasPendingWrites: false },
      });
      expect(intentsSubscribeCount).toBe(1);
      expect(onIntentsSnap).not.toBeNull();

      // 3. Emit a queued intent whose first attempt hits a transient 'aborted' error
      //    and whose retry succeeds
      const capture = setupTxCapture(fullRoom);
      firestoreMocks.runTransaction.mockRejectedValueOnce(
        Object.assign(new Error('Contention'), { code: 'aborted' }),
      );

      const pendingIntent: RoomIntentDocument = {
        id: 'queued-retry-1',
        kind: 'arena_append_log',
        playerId: 'player-1',
        authUid: 'uid-player-1',
        status: 'pending',
        createdAt: 1500,
        payload: { kind: 'info', text: 'Ritento dopo contesa!' },
      };

      onIntentsSnap!({
        docs: [{ id: pendingIntent.id, data: () => pendingIntent }],
      });

      // Flush microtasks for initial attempt (transient failure -> NOT deleted)
      await Promise.resolve();
      await Promise.resolve();
      expect(firestoreMocks.deleteDoc).not.toHaveBeenCalled();
      expect(capture.updates).toHaveLength(0);

      // Advance past first backoff delay (500ms) -> retry succeeds!
      await vi.advanceTimersByTimeAsync(500);
      expect(capture.updates).toHaveLength(1);
      expect(firestoreMocks.deleteDoc).not.toHaveBeenCalled();

      // 4. Exhausted retries delete the intent document after MAX_INTENT_RETRY_ATTEMPTS (3 retries)
      firestoreMocks.runTransaction.mockRejectedValue(
        Object.assign(new Error('Still unavailable'), { code: 'unavailable' }),
      );
      const doomedIntent: RoomIntentDocument = {
        id: 'queued-doomed-1',
        kind: 'arena_append_log',
        playerId: 'player-1',
        authUid: 'uid-player-1',
        status: 'pending',
        createdAt: 1600,
        payload: { kind: 'info', text: 'Errore persistente' },
      };
      onIntentsSnap!({
        docs: [{ id: doomedIntent.id, data: () => doomedIntent }],
      });

      // Initial attempt (1) -> schedules 500ms retry
      await Promise.resolve();
      await Promise.resolve();
      expect(firestoreMocks.deleteDoc).not.toHaveBeenCalled();

      // Retry 1 (500ms) -> schedules 1000ms retry
      await vi.advanceTimersByTimeAsync(500);
      expect(firestoreMocks.deleteDoc).not.toHaveBeenCalled();

      // Retry 2 (1000ms) -> schedules 2000ms retry
      await vi.advanceTimersByTimeAsync(1000);
      expect(firestoreMocks.deleteDoc).not.toHaveBeenCalled();

      // Retry 3 (2000ms) -> exhausted (> 3) -> deletes intent doc!
      await vi.advanceTimersByTimeAsync(2000);
      expect(firestoreMocks.deleteDoc).toHaveBeenCalledTimes(1);

      // 5. Teardown clears pending retry timers cleanly
      firestoreMocks.deleteDoc.mockClear();
      const canceledIntent: RoomIntentDocument = {
        id: 'queued-canceled-1',
        kind: 'arena_append_log',
        playerId: 'player-1',
        authUid: 'uid-player-1',
        status: 'pending',
        createdAt: 1700,
        payload: { kind: 'info', text: 'Annullato al disconnect' },
      };
      onIntentsSnap!({
        docs: [{ id: canceledIntent.id, data: () => canceledIntent }],
      });
      await Promise.resolve();
      await Promise.resolve();
      const txCallsBeforeLeave = firestoreMocks.runTransaction.mock.calls.length;

      await useRoomStore.getState().leaveRoom();
      await vi.advanceTimersByTimeAsync(10000);
      expect(firestoreMocks.runTransaction.mock.calls.length).toBe(
        txCallsBeforeLeave,
      );
    });
  });

  describe('Battle participant, slot ownership, and team membership enforcement', () => {
    function makeWildBattleWithBystanderRoom(): RoomDocument {
      const room = buildFreshRoomDocument({
        roomCode: 'ARENA-02',
        hostId: 'master-1',
        masterUid: 'uid-master-1',
        trainerName: 'Master Oak',
        trainerRank: 'master',
        defenseMode: 'videogame',
        patchId: 'init-2',
        now: 2000,
      });

      room.players['plr_alice'] = {
        ...room.players['master-1'],
        playerId: 'plr_alice',
        authUid: 'uid-alice',
        trainerName: 'Alice',
        role: 'player',
        team: [
          makePokemon('mon_alice_1', 'Pikachu'),
          makePokemon('mon_alice_2', 'Eevee'),
        ],
        lastPatchId: 'alice-init',
      };

      room.players['plr_bob'] = {
        ...room.players['master-1'],
        playerId: 'plr_bob',
        authUid: 'uid-bob',
        trainerName: 'Bob',
        role: 'player',
        team: [makePokemon('mon_bob_1', 'Charmander')],
        lastPatchId: 'bob-init',
      };

      const bossWild = makePokemon('boss_1', 'Wild Tyranitar');
      bossWild.isWild = true;
      room.wildRoster = [bossWild];

      room.arena.battleStatus = 'active';
      room.arena.attackerId = 'plr_alice:mon_alice_1';
      room.arena.defenderId = 'wild:boss_1';
      room.arena.battlefield = {
        terrain: 'none',
        battleFormat: '1v1',
        attackerHazards: [],
        defenderHazards: [],
        attackerScreens: [],
        defenderScreens: [],
        allySideIds: ['plr_alice:mon_alice_1'],
        foeSideIds: ['wild:boss_1'],
      };
      return room;
    }

    it('verifies team membership in isPokemonOwnedByPlayerInRoomDoc and isOwnedPokemonInRoomDoc', () => {
      const room = makeWildBattleWithBystanderRoom();

      // Reject phantom prefixed refIds, empty instanceIds, unknown bare IDs, and non-owned refs
      expect(
        isPokemonOwnedByPlayerInRoomDoc(room, 'plr_bob', 'plr_bob:nonexistent_mon'),
      ).toBe(false);
      expect(
        isOwnedPokemonInRoomDoc(room, 'plr_bob', 'plr_bob:nonexistent_mon'),
      ).toBe(false);
      expect(isPokemonOwnedByPlayerInRoomDoc(room, 'plr_bob', 'plr_bob:')).toBe(
        false,
      );
      expect(
        isPokemonOwnedByPlayerInRoomDoc(room, 'plr_bob', 'nonexistent_mon'),
      ).toBe(false);
      expect(
        isPokemonOwnedByPlayerInRoomDoc(room, 'plr_bob', 'plr_alice:mon_alice_1'),
      ).toBe(false);
      expect(
        isPokemonOwnedByPlayerInRoomDoc(room, 'plr_bob', 'wild:boss_1'),
      ).toBe(false);
      expect(isPokemonOwnedByPlayerInRoomDoc(room, 'plr_bob', null)).toBe(false);

      // Accept real team members (both prefixed and bare instanceId), rejecting bare when requirePrefix is set
      expect(
        isPokemonOwnedByPlayerInRoomDoc(room, 'plr_bob', 'plr_bob:mon_bob_1'),
      ).toBe(true);
      expect(isPokemonOwnedByPlayerInRoomDoc(room, 'plr_bob', 'mon_bob_1')).toBe(
        true,
      );
      expect(
        isPokemonOwnedByPlayerInRoomDoc(room, 'plr_bob', 'mon_bob_1', {
          requirePrefix: true,
        }),
      ).toBe(false);
      expect(
        isOwnedPokemonInRoomDoc(room, 'plr_bob', 'plr_bob:mon_bob_1'),
      ).toBe(true);
    });

    it('rejects bystander arena_set_defender, arena_set_attacker, and live_battle_patch with zero room updates', async () => {
      const room = makeWildBattleWithBystanderRoom();
      const capture = setupTxCapture(room);

      // Direct helper check for bystander live_battle_patch
      expect(
        validatePlayerLiveBattlePatchIntent(room, 'plr_bob', {
          selectedMoveId: 'tackle',
        }).ok,
      ).toBe(false);
      expect(
        validatePlayerLiveBattlePatchIntent(room, 'plr_alice', {
          selectedMoveId: 'tackle',
        }).ok,
      ).toBe(true);

      // 1. Bystander arena_set_defender with phantom refId
      const bystanderDefPhantom = await validateAndApplyRoomIntent(
        'ARENA-02',
        {
          id: 'bystander-def-phantom',
          kind: 'arena_set_defender',
          playerId: 'plr_bob',
          authUid: 'uid-bob',
          status: 'pending',
          createdAt: 2001,
          payload: { refId: 'plr_bob:nonexistent_mon' },
        },
        room,
      );
      expect(bystanderDefPhantom.ok).toBe(false);

      // 2. Bystander arena_set_defender with real owned refId
      const bystanderDefReal = await validateAndApplyRoomIntent(
        'ARENA-02',
        {
          id: 'bystander-def-real',
          kind: 'arena_set_defender',
          playerId: 'plr_bob',
          authUid: 'uid-bob',
          status: 'pending',
          createdAt: 2002,
          payload: { refId: 'plr_bob:mon_bob_1' },
        },
        room,
      );
      expect(bystanderDefReal.ok).toBe(false);

      // 3. Bystander arena_set_attacker with real owned refId
      const bystanderAtk = await validateAndApplyRoomIntent(
        'ARENA-02',
        {
          id: 'bystander-atk',
          kind: 'arena_set_attacker',
          playerId: 'plr_bob',
          authUid: 'uid-bob',
          status: 'pending',
          createdAt: 2003,
          payload: { refId: 'plr_bob:mon_bob_1' },
        },
        room,
      );
      expect(bystanderAtk.ok).toBe(false);

      // 4. Bystander live_battle_patch
      const bystanderLivePatch = await validateAndApplyRoomIntent(
        'ARENA-02',
        {
          id: 'bystander-live-patch',
          kind: 'live_battle_patch',
          playerId: 'plr_bob',
          authUid: 'uid-bob',
          status: 'pending',
          createdAt: 2004,
          payload: {
            patch: {
              selectedMoveId: 'tackle',
              damageResult: null,
              extraDice: 99,
            },
          },
        },
        room,
      );
      expect(bystanderLivePatch.ok).toBe(false);

      expect(capture.updates).toHaveLength(0);
      expect(firestoreMocks.deleteDoc).toHaveBeenCalledTimes(4);
    });

    it('rejects opposing-slot overwrites and phantom refIds from active participants, while allowing own-slot and empty-slot switches', async () => {
      const room = makeWildBattleWithBystanderRoom();
      const capture = setupTxCapture(room);

      // Active participant plr_alice cannot overwrite wild defenderId slot
      const overwriteWildDef = await validateAndApplyRoomIntent(
        'ARENA-02',
        {
          id: 'alice-overwrite-wild-def',
          kind: 'arena_set_defender',
          playerId: 'plr_alice',
          authUid: 'uid-alice',
          status: 'pending',
          createdAt: 2101,
          payload: { refId: 'plr_alice:mon_alice_2' },
        },
        room,
      );
      expect(overwriteWildDef.ok).toBe(false);

      // Active participant plr_alice cannot inject phantom refId into own slot
      const phantomOwnSlot = await validateAndApplyRoomIntent(
        'ARENA-02',
        {
          id: 'alice-phantom-atk',
          kind: 'arena_set_attacker',
          playerId: 'plr_alice',
          authUid: 'uid-alice',
          status: 'pending',
          createdAt: 2102,
          payload: { refId: 'plr_alice:nonexistent_mon' },
        },
        room,
      );
      expect(phantomOwnSlot.ok).toBe(false);

      // Active participant in PvP cannot overwrite opponent's attackerId slot
      const pvpRoom = makeActiveBattleRoom();
      const pvpCapture = setupTxCapture(pvpRoom);
      const overwriteOppAtk = await validateAndApplyRoomIntent(
        'ARENA-01',
        {
          id: 'p2-overwrite-p1-atk',
          kind: 'arena_set_attacker',
          playerId: 'player-2',
          authUid: 'uid-player-2',
          status: 'pending',
          createdAt: 2103,
          payload: { refId: 'player-2:p2-mon-b' },
        },
        pvpRoom,
      );
      expect(overwriteOppAtk.ok).toBe(false);
      expect(pvpCapture.updates).toHaveLength(0);

      // Active participant plr_alice CAN switch her own attackerId slot with valid battlefieldPatch
      const legitimateCapture = setupTxCapture(room);
      const ownSwitchRes = await validateAndApplyRoomIntent(
        'ARENA-02',
        {
          id: 'alice-switch-own-atk',
          kind: 'arena_set_attacker',
          playerId: 'plr_alice',
          authUid: 'uid-alice',
          status: 'pending',
          createdAt: 2104,
          payload: {
            refId: 'plr_alice:mon_alice_2',
            battlefieldPatch: {
              allySideIds: ['plr_alice:mon_alice_2'],
            },
          },
        },
        room,
      );
      expect(ownSwitchRes.ok).toBe(true);
      expect(legitimateCapture.updates).toHaveLength(1);
      expect(legitimateCapture.updates[0]['arena.attackerId']).toBe(
        'plr_alice:mon_alice_2',
      );

      // Active participant plr_alice (present in allySideIds) CAN fill an empty (null) attackerId slot
      const emptySlotRoom = makeWildBattleWithBystanderRoom();
      emptySlotRoom.arena.attackerId = null;
      const emptySlotCapture = setupTxCapture(emptySlotRoom);
      const fillEmptyRes = await validateAndApplyRoomIntent(
        'ARENA-02',
        {
          id: 'alice-fill-empty-atk',
          kind: 'arena_set_attacker',
          playerId: 'plr_alice',
          authUid: 'uid-alice',
          status: 'pending',
          createdAt: 2105,
          payload: { refId: 'plr_alice:mon_alice_2' },
        },
        emptySlotRoom,
      );
      expect(fillEmptyRes.ok).toBe(true);
      expect(emptySlotCapture.updates).toHaveLength(1);
      expect(emptySlotCapture.updates[0]['arena.attackerId']).toBe(
        'plr_alice:mon_alice_2',
      );

      expect(capture.updates).toHaveLength(0);
    });
  });

  describe('arena_switch_combatant battlefieldPatch allowlist enforcement', () => {
    it('rejects Master-only battlefieldPatch fields and unowned side edits while accepting self-owned allySideIds and foeSideIds switches', async () => {
      const room = makeActiveBattleRoom();
      const capture = setupTxCapture(room);

      const disallowedPatches: Array<Partial<BattlefieldState>> = [
        { terrain: 'electric' },
        { attackerHazards: ['stealth-rock'] },
        { defenderHazards: ['spikes'] },
        { attackerScreens: ['reflect'] },
        { defenderScreens: ['light-screen'] },
        { trickRoomActive: true },
        { gravity: true } as unknown as Partial<BattlefieldState>,
        { fieldTimers: { weather: 3 } } as unknown as Partial<BattlefieldState>,
        { defenderTransform: { kind: 'mega' } },
        { allowFreeTransformations: true },
        { foeSideIds: ['player-1:p1-mon-c', 'player-2:p2-mon-b'] },
      ];

      for (let i = 0; i < disallowedPatches.length; i += 1) {
        const battlefieldPatch = disallowedPatches[i];
        const directRes = sanitizePlayerCombatantSwitchPayload(
          { roomDoc: room, playerId: 'player-1', role: 'player' },
          {
            side: 'attacker',
            outgoingRefId: 'player-1:p1-mon-a',
            nextRefId: 'player-1:p1-mon-c',
            battlefieldPatch,
          },
        );
        expect(directRes.ok).toBe(false);
        if (!directRes.ok) {
          expect(directRes.errorMessage).toBe(PLAYER_COMBAT_MASTER_ONLY_ERROR);
        }

        const intentRes = await validateAndApplyRoomIntent(
          'ARENA-01',
          {
            id: `switch-bf-bad-${i}`,
            kind: 'arena_switch_combatant',
            playerId: 'player-1',
            authUid: 'uid-player-1',
            status: 'pending',
            createdAt: 2200 + i,
            payload: {
              patchId: `patch-switch-bad-${i}`,
              payload: {
                side: 'attacker',
                outgoingRefId: 'player-1:p1-mon-a',
                nextRefId: 'player-1:p1-mon-c',
                battlefieldPatch,
              },
            },
          },
          room,
        );
        expect(intentRes.ok).toBe(false);
        expect(intentRes.reason).toBe(PLAYER_COMBAT_MASTER_ONLY_ERROR);
      }
      expect(capture.updates).toHaveLength(0);

      // Valid self-owned allySideIds switch by player-1 (attacker)
      const validAllyRes = await validateAndApplyRoomIntent(
        'ARENA-01',
        {
          id: 'switch-bf-ally-ok',
          kind: 'arena_switch_combatant',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 2250,
          payload: {
            patchId: 'patch-switch-ally-ok',
            payload: {
              side: 'attacker',
              outgoingRefId: 'player-1:p1-mon-a',
              nextRefId: 'player-1:p1-mon-c',
              battlefieldPatch: {
                allySideIds: ['player-1:p1-mon-c', 'player-1:p1-mon-b'],
              },
            },
          },
        },
        room,
      );
      expect(validAllyRes.ok).toBe(true);
      expect(capture.updates).toHaveLength(1);
      expect(
        (capture.updates[0].arena as { battlefield?: BattlefieldState })
          .battlefield?.allySideIds,
      ).toEqual(['player-1:p1-mon-c', 'player-1:p1-mon-b']);

      // Valid self-owned foeSideIds switch by player-2 (defender)
      const validFoeRes = await validateAndApplyRoomIntent(
        'ARENA-01',
        {
          id: 'switch-bf-foe-ok',
          kind: 'arena_switch_combatant',
          playerId: 'player-2',
          authUid: 'uid-player-2',
          status: 'pending',
          createdAt: 2251,
          payload: {
            patchId: 'patch-switch-foe-ok',
            payload: {
              side: 'defender',
              outgoingRefId: 'player-2:p2-mon-a',
              nextRefId: 'player-2:p2-mon-b',
              battlefieldPatch: {
                foeSideIds: ['player-2:p2-mon-b', 'player-2:p2-mon-a'],
              },
            },
          },
        },
        room,
      );
      expect(validFoeRes.ok).toBe(true);
      expect(capture.updates).toHaveLength(2);
      expect(
        (capture.updates[1].arena as { battlefield?: BattlefieldState })
          .battlefield?.foeSideIds,
      ).toEqual(['player-2:p2-mon-b', 'player-2:p2-mon-a']);
    });

    it('allows player attackerTransform patches with own Trainer battle-wide usage key and blocks mutating another Trainer key', () => {
      const room = makeActiveBattleRoom();
      room.arena.attackerId = 'player-1:p1-mon-a';
      room.arena.battlefield = {
        ...room.arena.battlefield!,
        teraUsedByTrainerId: { 'player-2': true },
      };

      expect(
        isAllowedPlayerBattlefieldPatchInRoomDoc(
          { roomDoc: room, playerId: 'player-1', role: 'player' },
          {
            attackerTransform: { kind: 'terastallize', teraType: 'Fire' },
            teraUsedInBattle: true,
            teraUsedByTrainerId: { 'player-2': true, 'player-1': true },
          },
        ),
      ).toBe(true);

      expect(
        isAllowedPlayerBattlefieldPatchInRoomDoc(
          { roomDoc: room, playerId: 'player-1', role: 'player' },
          {
            attackerTransform: { kind: 'terastallize', teraType: 'Fire' },
            teraUsedInBattle: true,
            teraUsedByTrainerId: { 'player-2': false, 'player-1': true },
          },
        ),
      ).toBe(false);
    });

    it('rejects live_battle_patch intents with NaN, Infinity, 1e9 extraDice, or negative sceneIgnoredPain and writes sanitized values for valid intents', async () => {
      const room = makeActiveBattleRoom();
      const capture = setupTxCapture(room);

      const badPatches = [
        { extraDice: NaN },
        { extraDice: Infinity },
        { extraDice: 1e9 },
        { sceneIgnoredPain: { 'player-1:p1-mon-a': -5 } },
        { attackerInit: { base: 3, die: 4, total: NaN } },
      ];

      for (let i = 0; i < badPatches.length; i += 1) {
        const res = await validateAndApplyRoomIntent(
          'ARENA-01',
          {
            id: `bad-lb-${i}`,
            kind: 'live_battle_patch',
            playerId: 'player-1',
            authUid: 'uid-player-1',
            status: 'pending',
            createdAt: 3000 + i,
            payload: { patch: badPatches[i] },
          },
          room,
        );
        expect(res.ok).toBe(false);
      }
      expect(capture.updates).toHaveLength(0);

      const okRes = await validateAndApplyRoomIntent(
        'ARENA-01',
        {
          id: 'good-lb-1',
          kind: 'live_battle_patch',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 3010,
          payload: {
            patch: {
              extraDice: 2.9,
              sceneIgnoredPain: { 'player-1:p1-mon-a': 1.7 },
            },
          },
        },
        room,
      );
      expect(okRes.ok).toBe(true);
      expect(capture.updates).toHaveLength(1);
      expect(capture.updates[0]['liveBattle.extraDice']).toBe(2);
      expect(capture.updates[0]['liveBattle.sceneIgnoredPain']).toEqual({
        'player-1:p1-mon-a': 1,
      });
    });
  });
});
