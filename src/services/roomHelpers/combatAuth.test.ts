import firestoreRulesText from '../../../firestore.rules?raw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  ActiveTransformation,
  ArenaState,
  BattlefieldState,
  MoveData,
  PokemonInstance,
} from '../../types';
import {
  createEmptyLiveBattle,
  type RoomDocument,
  type RoomPlayerEntry,
} from './shared';
import { isAllowedPlayerBattlefieldPatchInRoomDoc } from './combatValidation';

const firestoreMocks = vi.hoisted(() => ({
  runTransaction: vi.fn(),
  updateDoc: vi.fn(),
  setDoc: vi.fn(),
  deleteDoc: vi.fn(),
  getDoc: vi.fn(),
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
    currentUser: { uid: 'uid-master' } as { uid: string } | null,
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
  limit: firestoreMocks.limit,
  onSnapshot: firestoreMocks.onSnapshot,
  query: firestoreMocks.query,
  runTransaction: firestoreMocks.runTransaction,
  setDoc: firestoreMocks.setDoc,
  updateDoc: firestoreMocks.updateDoc,
  where: firestoreMocks.where,
}));

vi.mock('../firebase', () => ({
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

import { validateAndApplyRoomIntent } from '../roomService';
import {
  applyCombatHitResolutionInRoomDoc,
  applyCombatantSwitchInRoomDoc,
  applyMultiTargetCombatHitInRoomDoc,
  deployMultiKoReplacementsInRoomDoc,
  resolveCombatHitResolutionState,
} from './combat';
import {
  PLAYER_ALLOWED_COMBAT_ARENA_PATCH_KEYS,
  PLAYER_COMBAT_MASTER_ONLY_ERROR,
  PLAYER_COMBAT_OWNERSHIP_ONLY_ERROR,
  sanitizePlayerCombatBattlefield,
  sanitizePlayerCombatHitPayload,
  sanitizePlayerCombatantSwitchPayload,
  sanitizePlayerMultiKoReplacementsPayload,
  sanitizePlayerMultiTargetCombatHitPayload,
} from './combatValidation';

function makePokemon(
  instanceId: string,
  nickname: string,
  speciesId = 'pikachu',
): PokemonInstance {
  return {
    instanceId,
    speciesId,
    nickname,
    rank: 'rookie',
    nature: 'hardy',
    abilityId: 'statico',
    currentHp: 6,
    currentWill: 4,
    trainingPoints: 0,
    happiness: 2,
    loyalty: 2,
    attributes: {
      strength: 2,
      dexterity: 3,
      vitality: 2,
      special: 3,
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
      nature: 0,
      stealth: 0,
      etiquette: 0,
      intimidate: 0,
      perform: 0,
    },
    knownMoveIds: ['tuonoshock'],
    statuses: [],
  };
}

function makePlayer(
  playerId: string,
  authUid: string,
  trainerName: string,
  team: PokemonInstance[],
  role: 'master' | 'player' = 'player',
): RoomPlayerEntry {
  return {
    playerId,
    authUid,
    trainerName,
    trainerRank: role === 'master' ? 'master' : 'rookie',
    role,
    team,
    money: 500,
    joinedAt: 1000,
    updatedAt: 1000,
    lastPatchId: `init-${playerId}`,
  };
}

function buildActiveBattleRoom(): RoomDocument {
  const p1MonA = makePokemon('p1-mon-a', 'Pikachu', 'pikachu');
  const p1MonB = makePokemon('p1-mon-b', 'Bulbasaur', 'bulbasaur');
  const p2MonA = makePokemon('p2-mon-a', 'Staryu', 'staryu');

  const p2Transform: ActiveTransformation = {
    kind: 'mega',
    roundsRemaining: 3,
  };

  const battlefield: BattlefieldState = {
    terrain: 'none',
    attackerHazards: [],
    defenderHazards: [],
    attackerScreens: [],
    defenderScreens: [],
    allySideIds: ['player-1:p1-mon-a'],
    foeSideIds: ['player-2:p2-mon-a'],
    defenderCover: 'half',
    attackerCover: 'none',
    battleFormat: '1v1',
    envChallenge: 'none',
    allowFreeTransformations: false,
    dynamaxSpotActive: false,
    hideMoveEffectiveness: false,
    freePokeballs: false,
    lockManualPokedexAdd: false,
    transformsByRefId: {
      'player-2:p2-mon-a': p2Transform,
    },
    mustRechargeByRefId: {
      'player-2:p2-mon-a': false,
    },
  };

  const arena: ArenaState = {
    battleStatus: 'active',
    round: 1,
    attackerId: 'player-1:p1-mon-a',
    defenderId: 'player-2:p2-mon-a',
    attackerActionNumber: 1,
    defenderActionNumber: 1,
    attackerModifiers: {},
    defenderModifiers: {},
    combatLog: [],
    battlefield,
  };

  return {
    roomCode: 'SEC-BF-1',
    hostId: 'master-host',
    masterUid: 'uid-master',
    defenseMode: 'videogame',
    weather: 'none',
    players: {
      'master-host': makePlayer(
        'master-host',
        'uid-master',
        'Master',
        [],
        'master',
      ),
      'player-1': makePlayer('player-1', 'uid-player-1', 'Ash', [
        p1MonA,
        p1MonB,
      ]),
      'player-2': makePlayer('player-2', 'uid-player-2', 'Misty', [p2MonA]),
    },
    wildRoster: [],
    npcRoster: [],
    arena,
    liveBattle: createEmptyLiveBattle(),
    createdAt: 1000,
    updatedAt: 1000,
  };
}

function setupTransactionHarness(initialRoom: RoomDocument) {
  let currentRoom: RoomDocument = structuredClone(initialRoom);
  const appliedUpdates: Array<{ path: string; data: Record<string, unknown> }> =
    [];

  firestoreMocks.getDocs.mockImplementation(async (ref: { path?: string }) => {
    if (ref?.path === `rooms/${currentRoom.roomCode}/players`) {
      return {
        docs: Object.entries(currentRoom.players).map(([id, data]) => ({
          id,
          data: () => data,
        })),
      };
    }
    return { docs: [] };
  });

  firestoreMocks.runTransaction.mockImplementation(
    async (
      _db: unknown,
      callback: (tx: {
        get: (ref: { path: string }) => Promise<{
          exists: () => boolean;
          data: () => unknown;
        }>;
        update: (ref: { path: string }, data: Record<string, unknown>) => void;
        set: (ref: { path: string }, data: Record<string, unknown>) => void;
      }) => Promise<unknown>,
    ) => {
      const tx = {
        get: async (ref: { path: string }) => {
          if (ref.path === `rooms/${currentRoom.roomCode}`) {
            return { exists: () => true, data: () => currentRoom };
          }
          if (/^rooms\/[^/]+\/intents\/[^/]+$/.test(ref.path)) {
            return {
              exists: () => true,
              data: () => ({ status: 'pending' }),
            };
          }
          const match = /^rooms\/[^/]+\/players\/([^/]+)$/.exec(ref.path);
          if (match) {
            const player = currentRoom.players[match[1]];
            return {
              exists: () => Boolean(player),
              data: () => player,
            };
          }
          return { exists: () => false, data: () => undefined };
        },
        update: (ref: { path: string }, data: Record<string, unknown>) => {
          appliedUpdates.push({ path: ref.path, data });
          if (ref.path === `rooms/${currentRoom.roomCode}`) {
            const next = structuredClone(currentRoom) as unknown as Record<
              string,
              unknown
            >;
            for (const [fieldPath, value] of Object.entries(data)) {
              const parts = fieldPath.split('.');
              let cursor: Record<string, unknown> = next;
              for (let i = 0; i < parts.length - 1; i += 1) {
                const seg = parts[i];
                if (
                  typeof cursor[seg] !== 'object' ||
                  cursor[seg] === null ||
                  Array.isArray(cursor[seg])
                ) {
                  cursor[seg] = {};
                }
                cursor = cursor[seg] as Record<string, unknown>;
              }
              cursor[parts[parts.length - 1]] = value;
            }
            currentRoom = next as unknown as RoomDocument;
          }
        },
        set: (ref: { path: string }, data: Record<string, unknown>) => {
          appliedUpdates.push({ path: ref.path, data });
        },
      };
      return callback(tx);
    },
  );

  return {
    getRoom: () => currentRoom,
    appliedUpdates,
  };
}

describe('Combat battlefield authority validation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    firestoreMocks.updateDoc.mockResolvedValue(undefined);
    firestoreMocks.setDoc.mockResolvedValue(undefined);
    firestoreMocks.getDocs.mockResolvedValue({ docs: [] });
  });

  it('rejects forged battlefield roster, cover, and unowned transforms across all three combat intents with zero room writes', async () => {
    const room = buildActiveBattleRoom();
    const harness = setupTransactionHarness(room);

    // 1. arena_commit_combat_hit with forged battlefield roster, cover, and unowned transform
    const hitOutcome = await validateAndApplyRoomIntent(
      'SEC-BF-1',
      {
        id: 'intent-hit-bf-bypass',
        kind: 'arena_commit_combat_hit',
        playerId: 'player-1',
        authUid: 'uid-player-1',
        status: 'pending',
        createdAt: 2000,
        payload: {
          payload: {
            arenaPatch: {
              battlefield: {
                foeSideIds: [],
                defenderCover: 'full',
                transformsByRefId: {
                  'player-2:p2-mon-a': {
                    kind: 'mega',
                    formName: 'Hacked',
                    hpBonus: 10,
                  },
                },
              },
            },
          },
        },
      },
      room,
    );
    expect(hitOutcome.ok).toBe(false);
    expect(hitOutcome.reason).toBe(PLAYER_COMBAT_MASTER_ONLY_ERROR);

    // 2. arena_switch_combatant with forged battlefieldPatch
    const switchOutcome = await validateAndApplyRoomIntent(
      'SEC-BF-1',
      {
        id: 'intent-switch-bf-bypass',
        kind: 'arena_switch_combatant',
        playerId: 'player-1',
        authUid: 'uid-player-1',
        status: 'pending',
        createdAt: 2001,
        payload: {
          payload: {
            side: 'attacker',
            nextRefId: 'player-1:p1-mon-b',
            battlefieldPatch: {
              foeSideIds: [],
              trickRoomActive: true,
              terrain: 'psychic',
              defenderCover: 'full',
            },
          },
        },
      },
      room,
    );
    expect(switchOutcome.ok).toBe(false);
    expect(switchOutcome.reason).toBe(PLAYER_COMBAT_MASTER_ONLY_ERROR);

    // 3. arena_commit_multi_target_hit with forged battlefieldPatch
    const multiOutcome = await validateAndApplyRoomIntent(
      'SEC-BF-1',
      {
        id: 'intent-multi-bf-bypass',
        kind: 'arena_commit_multi_target_hit',
        playerId: 'player-1',
        authUid: 'uid-player-1',
        status: 'pending',
        createdAt: 2002,
        payload: {
          payload: {
            attackerRefId: 'player-1:p1-mon-a',
            targetResolutions: [
              {
                targetRefId: 'player-2:p2-mon-a',
                damageDealt: 1,
                koTriggered: false,
              },
            ],
            battlefieldPatch: { foeSideIds: [], defenderCover: 'full' },
            logEntries: [],
          },
        },
      },
      room,
    );
    expect(multiOutcome.ok).toBe(false);
    expect(multiOutcome.reason).toBe(PLAYER_COMBAT_MASTER_ONLY_ERROR);

    expect(harness.appliedUpdates).toHaveLength(0);
  });

  it('rejects every disallowed battlefield field change in arena_commit_combat_hit', async () => {
    const room = buildActiveBattleRoom();
    const harness = setupTransactionHarness(room);

    const disallowedPatches: Array<Record<string, unknown>> = [
      { allySideIds: ['player-1:p1-mon-b'] },
      { foeSideIds: [] },
      { extraAttackerIds: ['player-1:p1-mon-b'] },
      { extraDefenderIds: ['player-2:p2-mon-a'] },
      { attackerCover: 'full' },
      { defenderCover: 'full' },
      {
        defenderTransform: {
          kind: 'mega',
          formName: 'Forged',
          hpBonus: 5,
        },
      },
      { defenderMustRecharge: true },
      { defenderChargingMoveId: 'iperraggio' },
      { defenderTailwindRounds: 4 },
      { selectedTargetIds: ['player-2:p2-mon-a'] },
      { ballFetchTriggeredByRefIds: ['player-1:p1-mon-a'] },
      { battleFormat: 'double' },
      { envChallenge: 'freezing' },
      { allowFreeTransformations: true },
      { dynamaxSpotActive: true },
      { hideMoveEffectiveness: true },
      { freePokeballs: true },
      { lockManualPokedexAdd: true },
      { mustRechargeByRefId: { 'player-2:p2-mon-a': true } },
      { unknownMasterField: 'injected' },
    ];

    for (let i = 0; i < disallowedPatches.length; i += 1) {
      const outcome = await validateAndApplyRoomIntent(
        'SEC-BF-1',
        {
          id: `intent-disallowed-${i}`,
          kind: 'arena_commit_combat_hit',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 2100 + i,
          payload: {
            payload: {
              arenaPatch: {
                battlefield: disallowedPatches[i] as Partial<BattlefieldState>,
              },
            },
          },
        },
        room,
      );
      expect(outcome.ok).toBe(false);
      expect(outcome.reason).toBe(PLAYER_COMBAT_MASTER_ONLY_ERROR);
    }

    expect(harness.appliedUpdates).toHaveLength(0);
  });

  it('accepts legitimate arena_commit_combat_hit that spreads currentBf and updates allowed combat-effect fields while preserving existing battlefield state', async () => {
    const room = buildActiveBattleRoom();
    const harness = setupTransactionHarness(room);
    const currentBf = room.arena.battlefield!;

    const ownTransform: ActiveTransformation = {
      kind: 'mega',
      roundsRemaining: 3,
    };

    const outcome = await validateAndApplyRoomIntent(
      'SEC-BF-1',
      {
        id: 'intent-hit-legit-spread',
        kind: 'arena_commit_combat_hit',
        playerId: 'player-1',
        authUid: 'uid-player-1',
        status: 'pending',
        createdAt: 3000,
        payload: {
          patchId: 'patch-legit-1',
          payload: {
            arenaPatch: {
              battlefield: {
                ...currentBf,
                terrain: 'grassy',
                terrainRoundsLeft: 4,
                attackerScreens: ['reflect'],
                defenderHazards: ['stealth_rock'],
                attackerTransform: ownTransform,
                transformsByRefId: {
                  ...(currentBf.transformsByRefId ?? {}),
                  'player-1:p1-mon-a': ownTransform,
                },
                mustRechargeByRefId: {
                  ...(currentBf.mustRechargeByRefId ?? {}),
                  'player-1:p1-mon-a': true,
                },
              },
            },
          },
        },
      },
      room,
    );

    expect(outcome.ok).toBe(true);
    const updatedBf = harness.getRoom().arena.battlefield!;
    expect(updatedBf.terrain).toBe('grassy');
    expect(updatedBf.terrainRoundsLeft).toBe(4);
    expect(updatedBf.attackerScreens).toEqual(['reflect']);
    expect(updatedBf.defenderHazards).toEqual(['stealth_rock']);
    expect(updatedBf.attackerTransform).toEqual(ownTransform);
    expect(updatedBf.transformsByRefId?.['player-1:p1-mon-a']).toEqual(
      ownTransform,
    );
    expect(updatedBf.mustRechargeByRefId?.['player-1:p1-mon-a']).toBe(true);
    // Persisted Master-controlled & other-player fields must NOT be dropped
    expect(updatedBf.allySideIds).toEqual(['player-1:p1-mon-a']);
    expect(updatedBf.foeSideIds).toEqual(['player-2:p2-mon-a']);
    expect(updatedBf.defenderCover).toBe('half');
    expect(updatedBf.transformsByRefId?.['player-2:p2-mon-a']).toEqual(
      currentBf.transformsByRefId?.['player-2:p2-mon-a'],
    );
  });

  it('accepts legitimate self-owned arena_switch_combatant and rejects unowned side slot swaps', async () => {
    const room = buildActiveBattleRoom();
    const harness = setupTransactionHarness(room);

    // Unowned foeSideIds swap must be rejected
    const badSwitch = await validateAndApplyRoomIntent(
      'SEC-BF-1',
      {
        id: 'intent-switch-bad-foe',
        kind: 'arena_switch_combatant',
        playerId: 'player-1',
        authUid: 'uid-player-1',
        status: 'pending',
        createdAt: 3100,
        payload: {
          payload: {
            side: 'attacker',
            nextRefId: 'player-1:p1-mon-b',
            battlefieldPatch: {
              foeSideIds: ['player-1:p1-mon-b'],
            },
          },
        },
      },
      room,
    );
    expect(badSwitch.ok).toBe(false);
    expect(badSwitch.reason).toBe(PLAYER_COMBAT_MASTER_ONLY_ERROR);
    expect(harness.appliedUpdates).toHaveLength(0);

    // Legitimate self-owned allySideIds swap must succeed
    const okSwitch = await validateAndApplyRoomIntent(
      'SEC-BF-1',
      {
        id: 'intent-switch-ok',
        kind: 'arena_switch_combatant',
        playerId: 'player-1',
        authUid: 'uid-player-1',
        status: 'pending',
        createdAt: 3101,
        payload: {
          patchId: 'patch-switch-1',
          payload: {
            side: 'attacker',
            nextRefId: 'player-1:p1-mon-b',
            battlefieldPatch: {
              allySideIds: ['player-1:p1-mon-b'],
            },
          },
        },
      },
      room,
    );
    expect(okSwitch.ok).toBe(true);
    expect(harness.getRoom().arena.battlefield?.allySideIds).toEqual([
      'player-1:p1-mon-b',
    ]);
    expect(harness.getRoom().arena.battlefield?.foeSideIds).toEqual([
      'player-2:p2-mon-a',
    ]);
  });

  it('accepts legitimate arena_commit_multi_target_hit that spreads currentBf and updates allowed combat-effect fields', async () => {
    const room = buildActiveBattleRoom();
    const harness = setupTransactionHarness(room);
    const currentBf = room.arena.battlefield!;

    const outcome = await validateAndApplyRoomIntent(
      'SEC-BF-1',
      {
        id: 'intent-multi-legit',
        kind: 'arena_commit_multi_target_hit',
        playerId: 'player-1',
        authUid: 'uid-player-1',
        status: 'pending',
        createdAt: 3200,
        payload: {
          patchId: 'patch-multi-1',
          payload: {
            attackerRefId: 'player-1:p1-mon-a',
            targetResolutions: [
              {
                targetRefId: 'player-2:p2-mon-a',
                damageDealt: 1,
                koTriggered: false,
              },
            ],
            battlefieldPatch: {
              ...currentBf,
              terrain: 'electric',
              terrainRoundsLeft: 4,
              trickRoomActive: true,
            },
            logEntries: [],
          },
        },
      },
      room,
    );

    expect(outcome.ok).toBe(true);
    const updatedBf = harness.getRoom().arena.battlefield!;
    expect(updatedBf.terrain).toBe('electric');
    expect(updatedBf.terrainRoundsLeft).toBe(4);
    expect(updatedBf.trickRoomActive).toBe(true);
    expect(updatedBf.foeSideIds).toEqual(['player-2:p2-mon-a']);
    expect(updatedBf.defenderCover).toBe('half');
  });

  it('enforces ownership on attackerTransform and preserves Master bypass in sanitizePlayerCombatBattlefield', () => {
    const room = buildActiveBattleRoom();

    // Player-2 does NOT own arena.attackerId ('player-1:p1-mon-a') -> changing attackerTransform must fail
    const p2ForbiddenTransform = sanitizePlayerCombatBattlefield(
      { roomDoc: room, playerId: 'player-2', role: 'player' },
      {
        attackerTransform: {
          kind: 'mega',
          roundsRemaining: 3,
        },
      },
    );
    expect(p2ForbiddenTransform.ok).toBe(false);

    // Master bypass retains full control over all BattlefieldState fields
    const masterRes = sanitizePlayerCombatBattlefield(
      { roomDoc: room, playerId: 'master-host', role: 'master' },
      {
        foeSideIds: [],
        defenderCover: 'full',
        allowFreeTransformations: true,
        battleFormat: '2v2',
      },
    );
    expect(masterRes.ok).toBe(true);
    if (masterRes.ok) {
      expect(masterRes.battlefield.foeSideIds).toEqual([]);
      expect(masterRes.battlefield.defenderCover).toBe('full');
      expect(masterRes.battlefield.allowFreeTransformations).toBe(true);
      expect(masterRes.battlefield.battleFormat).toBe('2v2');
    }

    // Switch sanitizer accepts empty {} battlefieldPatch
    const emptySwitchRes = sanitizePlayerCombatantSwitchPayload(
      { roomDoc: room, playerId: 'player-1', role: 'player' },
      {
        side: 'attacker',
        nextRefId: 'player-1:p1-mon-b',
        battlefieldPatch: {},
      },
    );
    expect(emptySwitchRes.ok).toBe(true);
  });

  it('resolveCombatHitResolutionState merges partial battlefield patches over existing arena.battlefield', () => {
    const room = buildActiveBattleRoom();
    const res = resolveCombatHitResolutionState({
      arena: room.arena,
      weather: room.weather,
      payload: {
        arenaPatch: {
          battlefield: {
            terrain: 'misty',
            terrainRoundsLeft: 4,
          } as BattlefieldState,
        },
      },
    });

    expect(res.nextArena.battlefield?.terrain).toBe('misty');
    expect(res.nextArena.battlefield?.terrainRoundsLeft).toBe(4);
    expect(res.nextArena.battlefield?.allySideIds).toEqual([
      'player-1:p1-mon-a',
    ]);
    expect(res.nextArena.battlefield?.foeSideIds).toEqual([
      'player-2:p2-mon-a',
    ]);
    expect(res.nextArena.battlefield?.defenderCover).toBe('half');
  });
});

describe('Combat sanitizer strict allowlists and tampering regression suite', () => {
  function buildTamperTestRoom(): RoomDocument {
    const mon1 = makePokemon('mon-1', 'Pikachu', 'pikachu');
    const mon2 = makePokemon('mon-2', 'Bulbasaur', 'bulbasaur');
    const boss = {
      ...makePokemon('boss-1', 'Mewtwo', 'mewtwo'),
      heldItem: 'leftovers',
    };

    const room = buildActiveBattleRoom();
    room.players['player-1'].team = [mon1, mon2];
    room.wildRoster = [boss];
    room.arena = {
      ...room.arena,
      battleStatus: 'active',
      round: 1,
      attackerId: 'player-1:mon-1',
      defenderId: 'wild:boss-1',
      attackerActionNumber: 2,
      defenderActionNumber: 1,
      attackerModifiers: { strength: 1 },
      defenderModifiers: { defense: 2 },
      attackerModifierChannels: { strength: { buff: 1, debuff: 0 } },
      defenderModifierChannels: { defense: { buff: 2, debuff: 0 } },
      battlefield: {
        ...room.arena.battlefield!,
        allySideIds: ['player-1:mon-1'],
        foeSideIds: ['wild:boss-1'],
        defenderHazards: ['stealth-rock'],
        defenderScreens: ['reflect'],
        trickRoomActive: false,
      },
      turnTracker: {
        active: true,
        freeplayPaused: false,
        round: 1,
        activeTurnRefId: 'player-1:mon-1',
        entries: [
          {
            refId: 'player-1:mon-1',
            ownerId: 'player-1',
            displayName: 'Pikachu',
            side: 'players',
            baseInitiative: 5,
            initiativeDie: 3,
            initiativeTotal: 8,
            actionsUsed: 0,
            turnCompleted: false,
          },
          {
            refId: 'wild:boss-1',
            displayName: 'Mewtwo',
            side: 'foes',
            baseInitiative: 6,
            initiativeDie: 2,
            initiativeTotal: 8,
            actionsUsed: 0,
            turnCompleted: false,
          },
        ],
      },
      combatLog: [],
    };
    return room;
  }

  it('removes turnTracker and non-owned modifier maps from PLAYER_ALLOWED_COMBAT_ARENA_PATCH_KEYS', () => {
    expect(PLAYER_ALLOWED_COMBAT_ARENA_PATCH_KEYS.has('turnTracker')).toBe(false);
    expect(PLAYER_ALLOWED_COMBAT_ARENA_PATCH_KEYS.has('modifiersByRefId')).toBe(false);
    expect(
      PLAYER_ALLOWED_COMBAT_ARENA_PATCH_KEYS.has('modifierChannelsByRefId'),
    ).toBe(false);
    expect(PLAYER_ALLOWED_COMBAT_ARENA_PATCH_KEYS.has('defenderModifiers')).toBe(false);
    expect(
      PLAYER_ALLOWED_COMBAT_ARENA_PATCH_KEYS.has('defenderModifierChannels'),
    ).toBe(false);
  });

  it('blocks all combat hit tampering vectors (forged turnTracker, postMoveEffects, knockOffDefenderItem, system log, unknown keys)', () => {
    const roomDoc = buildTamperTestRoom();
    const bossBefore = roomDoc.wildRoster[0];
    const ctx = { roomDoc, playerId: 'player-1', role: 'player' as const };

    // Full combined verification vector from security spec
    const combinedRes = sanitizePlayerCombatHitPayload(ctx, {
      defenderPokemon: { ...bossBefore },
      arenaPatch: {
        turnTracker: {
          active: true,
          freeplayPaused: false,
          round: 99,
          activeTurnRefId: 'player-1:mon-1',
          entries: [],
        },
      },
      postMoveEffects: {
        clearAllHazards: true,
        clearAllScreens: true,
        resetAllStatModifiers: true,
        setAttackerTailwindRounds: 99,
      },
      damageResult: { knockOffDefenderItem: true },
      logEntries: [
        {
          id: 'forged-hit-log',
          timestamp: '12:00',
          round: 1,
          type: 'system',
          text: 'Forged Master message',
        } as unknown as ArenaState['combatLog'][number],
      ],
    });
    expect(combinedRes.ok).toBe(false);

    // Individual vectors:
    // 1. Forged turnTracker is stripped and never mutates authoritative round
    const ttRes = sanitizePlayerCombatHitPayload(ctx, {
      arenaPatch: {
        turnTracker: {
          active: true,
          freeplayPaused: false,
          round: 99,
          activeTurnRefId: 'player-1:mon-1',
          entries: [],
        },
      },
    });
    expect(ttRes.ok).toBe(true);
    if (ttRes.ok) {
      expect(ttRes.payload.arenaPatch?.turnTracker).toBeUndefined();
      const applied = applyCombatHitResolutionInRoomDoc(roomDoc, ttRes.payload);
      expect(applied.nextArena.turnTracker?.round).toBe(1);
    }

    // 2. Disallowed modifier maps and out-of-bounds modifiers in arenaPatch are rejected
    expect(
      sanitizePlayerCombatHitPayload(ctx, {
        arenaPatch: { defenderModifiers: { defense: -3 } },
      }).ok,
    ).toBe(false);
    expect(
      sanitizePlayerCombatHitPayload(ctx, {
        arenaPatch: { modifiersByRefId: { 'wild:boss-1': { defense: -3 } } },
      }).ok,
    ).toBe(false);
    expect(
      sanitizePlayerCombatHitPayload(ctx, {
        arenaPatch: { attackerModifiers: { strength: 6 } },
      }).ok,
    ).toBe(false);

    // 3. Privileged postMoveEffects and knockOffDefenderItem rejected without matching move
    for (const badPost of [
      { clearAllHazards: true },
      { clearAllScreens: true },
      { resetAllStatModifiers: true },
      { setAttackerTailwindRounds: 99 },
      { setAttackerTailwindRounds: 4 },
    ]) {
      const res = sanitizePlayerCombatHitPayload(ctx, {
        postMoveEffects: badPost,
      });
      expect(res.ok).toBe(false);
    }
    expect(
      sanitizePlayerCombatHitPayload(ctx, {
        damageResult: { knockOffDefenderItem: true },
      }).ok,
    ).toBe(false);

    // 4. Forged system log rejected
    expect(
      sanitizePlayerCombatHitPayload(ctx, {
        logEntries: [
          {
            id: 'forged-sys',
            timestamp: '12:00',
            round: 99,
            type: 'system',
            text: 'Forged Master message',
          } as unknown as ArenaState['combatLog'][number],
        ],
      }).ok,
    ).toBe(false);

    // 5. Unknown keys are stripped instead of spread through, and valid logs are tagged with playerId
    const unknownKeyRes = sanitizePlayerCombatHitPayload(ctx, {
      ...({ injectedRootKey: 'evil', masterOverride: true } as Record<
        string,
        unknown
      >),
      logEntries: [
        {
          id: 'legit-hit',
          timestamp: '12:01',
          round: 99,
          kind: 'damage',
          text: 'Pikachu colpisce Mewtwo',
        },
      ],
    });
    expect(unknownKeyRes.ok).toBe(true);
    if (unknownKeyRes.ok) {
      expect('injectedRootKey' in unknownKeyRes.payload).toBe(false);
      expect(unknownKeyRes.payload.masterOverride).toBeUndefined();
      expect(unknownKeyRes.payload.logEntries?.[0].round).toBe(1);
      expect(
        (
          unknownKeyRes.payload.logEntries?.[0] as unknown as {
            playerId?: string;
          }
        )?.playerId,
      ).toBe('player-1');
    }

    // 6. Legitimate matching moves ARE allowed (privazione, scacciabruma, nube, ventoincoda)
    const knockOffMove = { id: 'privazione', nameIt: 'Privazione' } as MoveData;
    expect(
      sanitizePlayerCombatHitPayload(ctx, {
        move: knockOffMove,
        damageResult: { knockOffDefenderItem: true },
      }).ok,
    ).toBe(true);

    const defogMove = { id: 'scacciabruma', nameIt: 'Scacciabruma' } as MoveData;
    expect(
      sanitizePlayerCombatHitPayload(ctx, {
        move: defogMove,
        postMoveEffects: { clearAllHazards: true, clearAllScreens: true },
      }).ok,
    ).toBe(true);

    const brecciaMove = { id: 'breccia', nameIt: 'Breccia' } as MoveData;
    expect(
      sanitizePlayerCombatHitPayload(ctx, {
        move: brecciaMove,
        postMoveEffects: { clearAllScreens: true },
      }).ok,
    ).toBe(true);

    const azzardoMove = { id: 'azzardo', nameIt: 'Azzardo' } as MoveData;
    expect(
      sanitizePlayerCombatHitPayload(ctx, {
        move: azzardoMove,
        postMoveEffects: { attackerSelfHpCost: 8 },
      }).ok,
    ).toBe(true);

    const tailwindMove = { id: 'ventoincoda', nameIt: 'Ventoincoda' } as MoveData;
    expect(
      sanitizePlayerCombatHitPayload(ctx, {
        move: tailwindMove,
        postMoveEffects: { setAttackerTailwindRounds: 4 },
      }).ok,
    ).toBe(true);
    // Even with Tailwind, > 4 rounds is rejected
    expect(
      sanitizePlayerCombatHitPayload(ctx, {
        move: tailwindMove,
        postMoveEffects: { setAttackerTailwindRounds: 99 },
      }).ok,
    ).toBe(false);
  });

  it('strips nextTurnTracker, derives savedModifiers/savedActionNumber authoritatively, and drops unknown keys in sanitizePlayerCombatantSwitchPayload', () => {
    const roomDoc = buildTamperTestRoom();
    const ctx = { roomDoc, playerId: 'player-1', role: 'player' as const };

    const switchRes = sanitizePlayerCombatantSwitchPayload(ctx, {
      side: 'attacker',
      outgoingRefId: 'player-1:mon-1',
      nextRefId: 'player-1:mon-2',
      isPivot: true,
      passesStatBoosts: true,
      savedModifiers: { strength: 6, dexterity: 6 },
      savedActionNumber: 99,
      nextTurnTracker: {
        active: true,
        freeplayPaused: false,
        round: 88,
        activeTurnRefId: 'player-1:mon-2',
        entries: [],
      },
      ...({ unknownSwitchKey: 'evil' } as Record<string, unknown>),
    });

    expect(switchRes.ok).toBe(true);
    if (switchRes.ok) {
      expect(switchRes.payload.nextTurnTracker).toBeUndefined();
      expect('unknownSwitchKey' in switchRes.payload).toBe(false);
      // Derived from authoritative roomDoc.arena (strength: 1, actionNumber: 2), NOT client's +6 / 99
      expect(switchRes.payload.savedModifiers).toEqual({ strength: 1 });
      expect(switchRes.payload.savedActionNumber).toBe(2);

      const applied = applyCombatantSwitchInRoomDoc(roomDoc, switchRes.payload);
      expect(applied.nextArena.turnTracker?.round).toBe(1);
      expect(applied.nextArena.attackerModifiers).toEqual({ strength: 1 });
      expect(applied.nextArena.attackerActionNumber).toBe(2);
    }

    // Forged system log entry in switch is rejected
    expect(
      sanitizePlayerCombatantSwitchPayload(ctx, {
        side: 'attacker',
        outgoingRefId: 'player-1:mon-1',
        nextRefId: 'player-1:mon-2',
        logEntries: [
          {
            id: 'forged-sw-log',
            timestamp: '12:00',
            round: 1,
            type: 'system',
            text: 'Forged Master switch',
          } as unknown as ArenaState['combatLog'][number],
        ],
      }).ok,
    ).toBe(false);
  });

  it('clamps attackerPatch vitals, blocks instanceId tamper, rejects unauthorized statModifiers, and drops unknown keys in sanitizePlayerMultiTargetCombatHitPayload', () => {
    const roomDoc = buildTamperTestRoom();
    const ctx = { roomDoc, playerId: 'player-1', role: 'player' as const };

    // 1. Verification vector: unauthorized attackerStatModifiers & target statModifiers with no selectedMoveId -> rejected
    const forgedMultiRes = sanitizePlayerMultiTargetCombatHitPayload(ctx, {
      attackerRefId: 'player-1:mon-1',
      attackerPatch: { currentHp: 999, currentWill: 999 },
      attackerStatModifiers: { strength: 3 },
      targetResolutions: [
        {
          targetRefId: 'wild:boss-1',
          damageDealt: 1,
          koTriggered: false,
          statModifiers: { defense: -3 },
        },
      ],
      logEntries: [],
    });
    expect(forgedMultiRes.ok).toBe(false);

    // 2. attackerPatch vitals are routed through clampPokemonCombatVitals and attackerPatch is omitted
    const clampRes = sanitizePlayerMultiTargetCombatHitPayload(ctx, {
      attackerRefId: 'player-1:mon-1',
      attackerPatch: { currentHp: 999, currentWill: 999 },
      targetResolutions: [
        {
          targetRefId: 'wild:boss-1',
          damageDealt: 1,
          koTriggered: false,
          ...({ forgedTargetField: true } as Record<string, unknown>),
        },
      ],
      logEntries: [],
      ...({ unknownMultiKey: 'evil' } as Record<string, unknown>),
    });
    expect(clampRes.ok).toBe(true);
    if (clampRes.ok) {
      expect(clampRes.payload.attackerPatch).toBeUndefined();
      expect('unknownMultiKey' in clampRes.payload).toBe(false);
      expect('forgedTargetField' in clampRes.payload.targetResolutions[0]).toBe(
        false,
      );
      expect(clampRes.payload.updatedAttacker?.currentHp).toBeLessThan(999);
      expect(clampRes.payload.updatedAttacker?.currentHp).toBeLessThanOrEqual(
        14,
      );
      expect(clampRes.payload.updatedAttacker?.currentWill).toBeLessThan(999);
      expect(clampRes.payload.updatedAttacker?.currentWill).toBeLessThanOrEqual(
        5,
      );

      const applied = applyMultiTargetCombatHitInRoomDoc(
        roomDoc,
        clampRes.payload,
      );
      expect(applied.updatedAttacker?.currentHp).toBeLessThan(999);
      expect(applied.updatedAttacker?.currentHp).toBeLessThanOrEqual(14);
      expect(applied.updatedAttacker?.currentWill).toBeLessThanOrEqual(5);
    }

    // 3. attackerPatch attempting to mutate instanceId is rejected
    const idTamperRes = sanitizePlayerMultiTargetCombatHitPayload(ctx, {
      attackerRefId: 'player-1:mon-1',
      attackerPatch: { instanceId: 'boss-1' },
      targetResolutions: [],
      logEntries: [],
    });
    expect(idTamperRes).toEqual({
      ok: false,
      errorMessage: PLAYER_COMBAT_OWNERSHIP_ONLY_ERROR,
    });

    // 4. With an active selectedMoveId, in-bounds statModifiers succeed while out-of-bounds fail
    const roomWithMove = buildTamperTestRoom();
    roomWithMove.liveBattle.selectedMoveId = 'terremoto';
    const ctxWithMove = {
      roomDoc: roomWithMove,
      playerId: 'player-1',
      role: 'player' as const,
    };
    expect(
      sanitizePlayerMultiTargetCombatHitPayload(ctxWithMove, {
        attackerRefId: 'player-1:mon-1',
        attackerStatModifiers: { strength: 1 },
        targetResolutions: [
          {
            targetRefId: 'wild:boss-1',
            damageDealt: 2,
            koTriggered: false,
            statModifiers: { defense: -1 },
          },
        ],
        logEntries: [],
      }).ok,
    ).toBe(true);
    expect(
      sanitizePlayerMultiTargetCombatHitPayload(ctxWithMove, {
        attackerRefId: 'player-1:mon-1',
        attackerStatModifiers: { strength: 6 },
        targetResolutions: [],
        logEntries: [],
      }).ok,
    ).toBe(false);

    // 5. Forged moxieStacksGained with 0 KOs and system logEntries are rejected
    expect(
      sanitizePlayerMultiTargetCombatHitPayload(ctxWithMove, {
        attackerRefId: 'player-1:mon-1',
        moxieStacksGained: 2,
        targetResolutions: [
          { targetRefId: 'wild:boss-1', damageDealt: 1, koTriggered: false },
        ],
        logEntries: [],
      }).ok,
    ).toBe(false);
    expect(
      sanitizePlayerMultiTargetCombatHitPayload(ctxWithMove, {
        attackerRefId: 'player-1:mon-1',
        targetResolutions: [],
        logEntries: [
          {
            id: 'forged-multi-log',
            timestamp: '12:00',
            round: 1,
            type: 'system',
            text: 'Forged Master multi log',
          } as unknown as ArenaState['combatLog'][number],
        ],
      }).ok,
    ).toBe(false);
  });

  it('enforces explicit allowlists, authoritative trickRoomActive, ownership, and log sanitization in sanitizePlayerMultiKoReplacementsPayload', () => {
    const roomDoc = buildTamperTestRoom();
    const ctx = { roomDoc, playerId: 'player-1', role: 'player' as const };

    const res = sanitizePlayerMultiKoReplacementsPayload(ctx, {
      replacements: [
        {
          side: 'ally',
          replacedRefId: 'player-1:mon-1',
          replacementRefId: 'player-1:mon-2',
          replacementDisplayName: 'Bulbasaur',
          replacementBaseInitiative: 4,
          replacementOwnerId: 'player-2',
          ...({ forgedRepKey: 'evil' } as Record<string, unknown>),
        },
      ],
      trickRoomActive: true,
      logEntries: [
        {
          id: 'ko-rep-1',
          timestamp: '12:05',
          round: 99,
          kind: 'info',
          text: 'Bulbasaur entra in campo',
        },
      ],
      ...({ unknownRootKey: 'evil' } as Record<string, unknown>),
    });

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect('unknownRootKey' in res.payload).toBe(false);
      expect('forgedRepKey' in res.payload.replacements[0]).toBe(false);
      expect(res.payload.replacements[0].replacementOwnerId).toBe('player-1');
      // Derived from authoritative roomDoc.arena.battlefield.trickRoomActive (false)
      expect(res.payload.trickRoomActive).toBe(false);
      expect(res.payload.logEntries?.[0].round).toBe(1);
      expect(
        (res.payload.logEntries?.[0] as unknown as { playerId?: string })
          ?.playerId,
      ).toBe('player-1');

      const deployed = deployMultiKoReplacementsInRoomDoc(roomDoc, res.payload);
      expect(deployed.nextArena.attackerId).toBe('player-1:mon-2');
    }

    // Forged system log entry rejected
    expect(
      sanitizePlayerMultiKoReplacementsPayload(ctx, {
        replacements: [
          {
            side: 'ally',
            replacedRefId: 'player-1:mon-1',
            replacementRefId: 'player-1:mon-2',
            replacementDisplayName: 'Bulbasaur',
            replacementBaseInitiative: 4,
          },
        ],
        logEntries: [
          {
            id: 'forged-ko-log',
            timestamp: '12:05',
            round: 1,
            type: 'system',
            text: 'Forged Master KO log',
          } as unknown as ArenaState['combatLog'][number],
        ],
      }).ok,
    ).toBe(false);
  });

  it('mirrors combat sanitizer allowlists and arenaPatch restrictions in firestore.rules', () => {
    const rulesText = firestoreRulesText;
    const arenaPatchFnMatch = rulesText.match(
      /function validPlayerCombatArenaPatch\(arenaPatch\)[\s\S]*?\n      \}/,
    );
    expect(arenaPatchFnMatch).not.toBeNull();
    const arenaPatchFn = arenaPatchFnMatch![0];
    expect(arenaPatchFn).not.toContain("'turnTracker'");
    expect(arenaPatchFn).not.toContain("'modifiersByRefId'");
    expect(arenaPatchFn).not.toContain("'modifierChannelsByRefId'");
    expect(arenaPatchFn).not.toContain("'defenderModifiers'");
    expect(arenaPatchFn).not.toContain("'defenderModifierChannels'");

    expect(rulesText).toContain('function validPlayerCombatLogEntries(combatPayload)');

    const switchBlockMatch = rulesText.match(
      /kind != 'arena_switch_combatant'[\s\S]*?kind != 'arena_commit_multi_target_hit'/,
    );
    expect(switchBlockMatch).not.toBeNull();
    expect(switchBlockMatch![0]).toContain('payload.payload.keys().hasOnly([');
    expect(switchBlockMatch![0]).not.toContain("'nextTurnTracker'");

    const multiBlockMatch = rulesText.match(
      /kind != 'arena_commit_multi_target_hit'[\s\S]*?kind != 'arena_deploy_multi_ko_replacements'/,
    );
    expect(multiBlockMatch).not.toBeNull();
    expect(multiBlockMatch![0]).toContain('payload.payload.keys().hasOnly([');
    expect(multiBlockMatch![0]).not.toContain("'attackerPatch'");
  });

  it('scopes battle-wide transformation usage maps in sanitizePlayerCombatBattlefield and isAllowedPlayerBattlefieldPatchInRoomDoc to the acting playerId only', () => {
    const roomDoc = buildTamperTestRoom();
    roomDoc.arena.battlefield = {
      ...roomDoc.arena.battlefield!,
      dynamaxUsedByTrainerId: { 'player-2': true },
      teraUsedByTrainerId: { 'player-2': true },
      zMoveUsedByTrainerId: { 'player-2': true },
    };
    const ctx = { roomDoc, playerId: 'player-1', role: 'player' as const };

    // Valid: player-1 sets own key to true while preserving player-2's entry
    const validSanitized = sanitizePlayerCombatBattlefield(ctx, {
      attackerTransform: { kind: 'terastallize', teraType: 'Electric' },
      teraUsedInBattle: true,
      teraUsedByTrainerId: { 'player-2': true, 'player-1': true },
    });
    expect(validSanitized.ok).toBe(true);

    expect(
      isAllowedPlayerBattlefieldPatchInRoomDoc(ctx, {
        attackerTransform: { kind: 'dynamax', roundsRemaining: 3 },
        dynamaxUsedInBattle: true,
        dynamaxUsedByTrainerId: { 'player-2': true, 'player-1': true },
      }),
    ).toBe(true);

    // Invalid: player-1 attempts to mutate or clear player-2's entry
    expect(
      sanitizePlayerCombatBattlefield(ctx, {
        teraUsedByTrainerId: { 'player-1': true },
      }).ok,
    ).toBe(false);

    expect(
      isAllowedPlayerBattlefieldPatchInRoomDoc(ctx, {
        attackerTransform: { kind: 'terastallize', teraType: 'Fire' },
        teraUsedByTrainerId: { 'player-2': false, 'player-1': true },
      }),
    ).toBe(false);

    // Invalid: player-1 attempts to reset battle-wide flag to false
    expect(
      isAllowedPlayerBattlefieldPatchInRoomDoc(ctx, {
        attackerTransform: { kind: 'none' },
        zMoveUsedInBattle: false,
      }),
    ).toBe(false);
  });
});
