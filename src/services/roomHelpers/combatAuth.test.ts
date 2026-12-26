import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  ActiveTransformation,
  ArenaState,
  BattlefieldState,
  PokemonInstance,
} from '../../types';
import {
  createEmptyLiveBattle,
  type RoomDocument,
  type RoomPlayerEntry,
} from './shared';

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
import { resolveCombatHitResolutionState } from './combat';
import {
  PLAYER_COMBAT_MASTER_ONLY_ERROR,
  sanitizePlayerCombatBattlefield,
  sanitizePlayerCombatantSwitchPayload,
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

    expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();
    expect(harness.appliedUpdates).toHaveLength(0);
  });

  it('rejects every disallowed battlefield field change in arena_commit_combat_hit', async () => {
    const room = buildActiveBattleRoom();
    setupTransactionHarness(room);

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

    expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();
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
    expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();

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
