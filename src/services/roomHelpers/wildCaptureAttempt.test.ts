import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  attemptCapture,
  createDefaultTurnTracker,
  type CaptureAttemptResult,
} from '../../engine';
import type {
  CombatantTurnSide,
  PokeBallId,
  PokemonInstance,
  PokemonSpecies,
  TurnTrackerState,
} from '../../types';
import {
  applyAttemptWildCaptureInRoomDoc,
  createClearedBattlefield,
  createEmptyArenaState,
  createEmptyLiveBattle,
  makeCombatantRef,
  type RoomDocument,
  type RoomPlayerEntry,
} from './index';

const firestoreMocks = vi.hoisted(() => ({
  runTransaction: vi.fn(),
  getDocs: vi.fn(async () => ({ docs: [] })),
  updateDoc: vi.fn(),
  setDoc: vi.fn(async (..._args: unknown[]) => undefined),
  onSnapshot: vi.fn(),
}));

const authMocks = vi.hoisted(() => ({
  authInstance: {
    currentUser: { uid: 'player-auth-uid' } as { uid: string } | null,
  },
  signInAnonymously: vi.fn(async () => ({ user: { uid: 'player-auth-uid' } })),
}));

vi.mock('firebase/firestore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('firebase/firestore')>();
  return {
    ...actual,
    runTransaction: firestoreMocks.runTransaction,
    getDocs: firestoreMocks.getDocs,
    updateDoc: firestoreMocks.updateDoc,
    setDoc: firestoreMocks.setDoc,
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

import { attemptRoomWildCaptureTransaction } from '../roomService';

function makeSpecies(overrides: Partial<PokemonSpecies> = {}): PokemonSpecies {
  return {
    id: 'pikachu',
    dexNumber: 25,
    name: 'Pikachu',
    nameIt: 'Pikachu',
    types: ['Electric'],
    baseHp: 3,
    attributes: {
      strength: { min: 1, max: 5 },
      dexterity: { min: 2, max: 6 },
      vitality: { min: 1, max: 5 },
      special: { min: 2, max: 6 },
      insight: { min: 1, max: 5 },
    },
    abilities: ['static'],
    recommendedRank: 'starter',
    weightKg: 6,
    heightM: 0.4,
    evolutions: [],
    learnset: [],
    ...overrides,
  } as unknown as PokemonSpecies;
}

function makePokemon(
  overrides: Partial<PokemonInstance> = {},
): PokemonInstance {
  return {
    instanceId: 'mon-1',
    speciesId: 'pikachu',
    nickname: 'Pikachu',
    rank: 'starter',
    isWild: false,
    currentHp: 5,
    currentWill: 3,
    attributes: {
      strength: 2,
      dexterity: 3,
      vitality: 2,
      special: 2,
      insight: 2,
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
      allure: 0,
      etiquette: 0,
      intimidate: 0,
      perform: 0,
    },
    happiness: 2,
    loyalty: 2,
    battles: 0,
    victories: 0,
    statuses: [],
    knownMoveIds: [],
    abilityId: 'static',
    heldItemId: null,
    ...overrides,
  } as unknown as PokemonInstance;
}

function makePlayerEntry(
  overrides: Partial<RoomPlayerEntry> = {},
): RoomPlayerEntry {
  return {
    playerId: 'player-1',
    authUid: 'player-auth-uid',
    trainerName: 'Ash',
    trainerRank: 'starter',
    role: 'player',
    money: 1500,
    inventory: { 'poke-ball': 3, 'master-ball': 1 },
    team: [makePokemon({ instanceId: 'p1-mon-1', nickname: 'Charmander' })],
    pcBox: [],
    joinedAt: 1000,
    updatedAt: 1000,
    lastPatchId: 'init',
    ...overrides,
  };
}

function makeTurnEntry(
  refId: string,
  displayName: string,
  side: CombatantTurnSide,
  initiativeTotal: number,
  extra: Partial<TurnTrackerState['entries'][number]> = {},
): TurnTrackerState['entries'][number] {
  const [ownerId] = refId.includes(':') ? refId.split(':') : ['wild'];
  return {
    refId,
    ownerId,
    displayName,
    side,
    baseInitiative: initiativeTotal - 2,
    initiativeDie: 2,
    initiativeTotal,
    actionsUsed: 0,
    turnCompleted: false,
    ...extra,
  };
}

function makeRoomDoc(overrides: Partial<RoomDocument> = {}): RoomDocument {
  const wild1 = makePokemon({
    instanceId: 'wild-1',
    speciesId: 'pikachu',
    nickname: 'Wild Pikachu',
    isWild: true,
    currentHp: 2,
  });
  const p1Mon = makePokemon({
    instanceId: 'p1-mon-1',
    speciesId: 'pikachu',
    nickname: 'Yamper',
    abilityId: 'static',
  });
  const p2Mon = makePokemon({
    instanceId: 'p2-mon-1',
    speciesId: 'pikachu',
    nickname: 'Staryu',
    abilityId: 'static',
  });
  const p1Ref = makeCombatantRef('player-1', 'p1-mon-1');
  const p2Ref = makeCombatantRef('player-2', 'p2-mon-1');
  const wildRef = makeCombatantRef('wild', 'wild-1');

  const arena = createEmptyArenaState();
  arena.battleStatus = 'active';
  arena.round = 1;
  arena.attackerId = p1Ref;
  arena.defenderId = wildRef;
  arena.attackerActionNumber = 1;
  arena.defenderActionNumber = 1;
  arena.battlefield = {
    ...createClearedBattlefield(),
    allySideIds: [p1Ref, p2Ref],
    foeSideIds: [wildRef],
    ballFetchTriggeredByRefIds: [],
  };
  arena.turnTracker = {
    ...createDefaultTurnTracker(),
    active: true,
    round: 1,
    freeplayPaused: false,
    activeTurnRefId: p1Ref,
    entries: [
      makeTurnEntry(p1Ref, 'Yamper', 'players', 10, { ownerId: 'player-1' }),
      makeTurnEntry(p2Ref, 'Staryu', 'players', 9, { ownerId: 'player-2' }),
      makeTurnEntry(wildRef, 'Wild Pikachu', 'foes', 7, { ownerId: 'wild' }),
    ],
  };

  return {
    roomCode: 'CAP-1001',
    hostId: 'master-1',
    masterUid: 'master-auth-uid',
    defenseMode: 'tabletop',
    weather: 'none',
    createdAt: 1000,
    updatedAt: 1000,
    players: {
      'player-1': makePlayerEntry({
        playerId: 'player-1',
        authUid: 'player-auth-uid',
        trainerName: 'Ash',
        team: [p1Mon],
        inventory: { 'poke-ball': 3, 'master-ball': 1 },
      }),
      'player-2': makePlayerEntry({
        playerId: 'player-2',
        authUid: 'player-2-auth-uid',
        trainerName: 'Misty',
        team: [p2Mon],
        inventory: { 'poke-ball': 2, 'master-ball': 1 },
      }),
    },
    wildRoster: [wild1],
    arena,
    liveBattle: createEmptyLiveBattle(1000),
    ...overrides,
  };
}

function applyDotPathUpdates(
  doc: RoomDocument,
  fields: Record<string, unknown>,
): RoomDocument {
  const clone = structuredClone(doc) as unknown as Record<string, unknown>;
  for (const [key, value] of Object.entries(fields)) {
    const parts = key.split('.');
    let cursor = clone;
    for (let i = 0; i < parts.length - 1; i += 1) {
      const part = parts[i];
      if (!cursor[part] || typeof cursor[part] !== 'object') {
        cursor[part] = {};
      }
      cursor = cursor[part] as Record<string, unknown>;
    }
    cursor[parts[parts.length - 1]] = structuredClone(value);
  }
  return clone as unknown as RoomDocument;
}

const SPECIES_MAP: Record<string, PokemonSpecies> = {
  pikachu: makeSpecies(),
};

describe('applyAttemptWildCaptureInRoomDoc', () => {
  it('rejects when an unclaimed caughtPokemon already exists in liveBattle.captureResult', () => {
    const room = makeRoomDoc();
    const existingCatch = attemptCapture(
      room.wildRoster[0],
      SPECIES_MAP.pikachu,
      'master-ball',
    );
    room.liveBattle.captureResult = existingCatch;
    const before = structuredClone(room);

    const res = applyAttemptWildCaptureInRoomDoc(
      room,
      'player-1',
      { ballId: 'poke-ball', defenderRefId: 'wild:wild-1' },
      SPECIES_MAP,
      'patch-pending',
      2000,
    );

    expect(res.ok).toBe(false);
    expect(res.reason).toContain('riscattato');
    expect(res.firestoreFields).toBeUndefined();
    expect(room.players['player-1'].inventory).toEqual(
      before.players['player-1'].inventory,
    );
    expect(room.liveBattle.captureResult).toEqual(existingCatch);
    expect(room.arena.turnTracker).toEqual(before.arena.turnTracker);
  });

  it('rejects when liveBattle.captureResult.outcome is caught even if caughtPokemon is null', () => {
    const room = makeRoomDoc();
    room.liveBattle.captureResult = {
      ...attemptCapture(room.wildRoster[0], SPECIES_MAP.pikachu, 'master-ball'),
      outcome: 'caught',
      caughtPokemon: null,
    } as CaptureAttemptResult;

    const res = applyAttemptWildCaptureInRoomDoc(
      room,
      'player-1',
      { ballId: 'poke-ball', defenderRefId: 'wild:wild-1' },
      SPECIES_MAP,
      'patch-pending-outcome',
      2000,
    );

    expect(res.ok).toBe(false);
    expect(res.firestoreFields).toBeUndefined();
  });

  it('allows a new capture attempt when previous liveBattle.captureResult was a failed capture', () => {
    const room = makeRoomDoc();
    room.liveBattle.captureResult = attemptCapture(
      makePokemon({ ...room.wildRoster[0], currentHp: 5 }),
      SPECIES_MAP.pikachu,
      'poke-ball',
      {},
      () => 0.01,
    );
    expect(room.liveBattle.captureResult.caughtPokemon).toBeNull();

    const res = applyAttemptWildCaptureInRoomDoc(
      room,
      'player-1',
      { ballId: 'master-ball', defenderRefId: 'wild:wild-1' },
      SPECIES_MAP,
      'patch-retry',
      2000,
    );

    expect(res.ok).toBe(true);
    expect(res.captureResult?.outcome).toBe('caught');
    expect(res.captureResult?.caughtPokemon).not.toBeNull();
  });

  it('rejects off-turn throws when a wild Pokémon holds the active turn', () => {
    const room = makeRoomDoc();
    room.arena.turnTracker!.activeTurnRefId = 'wild:wild-1';
    const before = structuredClone(room);

    const res = applyAttemptWildCaptureInRoomDoc(
      room,
      'player-1',
      { ballId: 'poke-ball', defenderRefId: 'wild:wild-1' },
      SPECIES_MAP,
      'patch-wild-turn',
      2000,
    );

    expect(res.ok).toBe(false);
    expect(res.reason).toContain('turno');
    expect(res.firestoreFields).toBeUndefined();
    expect(room.players['player-1'].inventory?.['poke-ball']).toBe(3);
    expect(room.liveBattle.captureResult).toBeNull();
    expect(room.arena.turnTracker).toEqual(before.arena.turnTracker);
  });

  it('rejects off-turn throws when a teammate holds the active turn without touching teammate actions', () => {
    const room = makeRoomDoc();
    room.arena.turnTracker!.activeTurnRefId = 'player-2:p2-mon-1';

    const res = applyAttemptWildCaptureInRoomDoc(
      room,
      'player-1',
      { ballId: 'poke-ball', defenderRefId: 'wild:wild-1' },
      SPECIES_MAP,
      'patch-teammate-turn',
      2000,
    );

    expect(res.ok).toBe(false);
    expect(res.reason).toContain('turno');
    expect(res.firestoreFields).toBeUndefined();
    expect(
      room.arena.turnTracker!.entries.every((e) => e.actionsUsed === 0),
    ).toBe(true);
  });

  it('rejects off-turn throws when activeTurnRefId is null and attackerId belongs to another player', () => {
    const room = makeRoomDoc();
    room.arena.turnTracker!.activeTurnRefId = null;
    room.arena.attackerId = 'player-2:p2-mon-1';

    const res = applyAttemptWildCaptureInRoomDoc(
      room,
      'player-1',
      { ballId: 'poke-ball', defenderRefId: 'wild:wild-1' },
      SPECIES_MAP,
      'patch-attacker-other',
      2000,
    );

    expect(res.ok).toBe(false);
    expect(res.firestoreFields).toBeUndefined();
  });

  it('records one action only on the throwing player combatant and updates attackerActionNumber on own active turn', () => {
    const room = makeRoomDoc();

    const res = applyAttemptWildCaptureInRoomDoc(
      room,
      'player-1',
      { ballId: 'master-ball', defenderRefId: 'wild:wild-1' },
      SPECIES_MAP,
      'patch-own-turn',
      2000,
    );

    expect(res.ok).toBe(true);
    expect(res.captureResult?.outcome).toBe('caught');
    expect(res.captureResult?.capturedWildInstanceId).toBe('wild-1');
    expect(res.captureResult?.capturedWildRefId).toBe('wild:wild-1');
    expect(res.inventoryChanged).toBe(true);
    expect(res.updatedInventory?.['master-ball'] ?? 0).toBe(0);

    const nextTracker = res.firestoreFields?.[
      'arena.turnTracker'
    ] as TurnTrackerState;
    expect(nextTracker).toBeDefined();
    const p1Entry = nextTracker.entries.find(
      (e) => e.refId === 'player-1:p1-mon-1',
    );
    const p2Entry = nextTracker.entries.find(
      (e) => e.refId === 'player-2:p2-mon-1',
    );
    const wildEntry = nextTracker.entries.find(
      (e) => e.refId === 'wild:wild-1',
    );
    expect(p1Entry?.actionsUsed).toBe(1);
    expect(p2Entry?.actionsUsed).toBe(0);
    expect(wildEntry?.actionsUsed).toBe(0);
    expect(res.firestoreFields?.['arena.attackerActionNumber']).toBe(2);
    expect(res.firestoreFields?.['arena.defenderActionNumber']).toBeUndefined();
  });

  it('updates defenderActionNumber when the player active combatant is in the defender slot', () => {
    const room = makeRoomDoc();
    room.arena.attackerId = 'wild:wild-1';
    room.arena.defenderId = 'player-1:p1-mon-1';
    room.arena.turnTracker!.activeTurnRefId = 'player-1:p1-mon-1';

    const res = applyAttemptWildCaptureInRoomDoc(
      room,
      'player-1',
      { ballId: 'master-ball', defenderRefId: 'wild:wild-1' },
      SPECIES_MAP,
      'patch-defender-slot',
      2000,
    );

    expect(res.ok).toBe(true);
    expect(res.firestoreFields?.['arena.defenderActionNumber']).toBe(2);
    expect(res.firestoreFields?.['arena.attackerActionNumber']).toBeUndefined();
  });

  it('allows capture on the player own trainer turn entry', () => {
    const room = makeRoomDoc();
    room.arena.turnTracker!.entries.unshift(
      makeTurnEntry('trainer:player-1', 'Ash', 'players', 12, {
        ownerId: 'player-1',
        entityKind: 'trainer',
        trainerId: 'player-1',
      }),
    );
    room.arena.turnTracker!.activeTurnRefId = 'trainer:player-1';

    const res = applyAttemptWildCaptureInRoomDoc(
      room,
      'player-1',
      { ballId: 'master-ball', defenderRefId: 'wild:wild-1' },
      SPECIES_MAP,
      'patch-trainer-turn',
      2000,
    );

    expect(res.ok).toBe(true);
    const nextTracker = res.firestoreFields?.[
      'arena.turnTracker'
    ] as TurnTrackerState;
    expect(
      nextTracker.entries.find((e) => e.refId === 'trainer:player-1')
        ?.actionsUsed,
    ).toBe(1);
  });

  it('allows active battle participants to throw during freeplayPaused without modifying turnTracker', () => {
    const room = makeRoomDoc();
    room.arena.turnTracker!.freeplayPaused = true;
    room.arena.turnTracker!.activeTurnRefId = 'wild:wild-1';

    const res = applyAttemptWildCaptureInRoomDoc(
      room,
      'player-1',
      { ballId: 'master-ball', defenderRefId: 'wild:wild-1' },
      SPECIES_MAP,
      'patch-freeplay',
      2000,
    );

    expect(res.ok).toBe(true);
    expect(res.firestoreFields?.['arena.turnTracker']).toBeUndefined();
    expect(res.firestoreFields?.['arena.attackerActionNumber']).toBeUndefined();
  });

  it('allows active battle participants to throw when turnTracker is inactive without modifying turnTracker', () => {
    const room = makeRoomDoc();
    room.arena.turnTracker!.active = false;
    room.arena.turnTracker!.activeTurnRefId = 'wild:wild-1';

    const res = applyAttemptWildCaptureInRoomDoc(
      room,
      'player-1',
      { ballId: 'master-ball', defenderRefId: 'wild:wild-1' },
      SPECIES_MAP,
      'patch-inactive-tracker',
      2000,
    );

    expect(res.ok).toBe(true);
    expect(res.firestoreFields?.['arena.turnTracker']).toBeUndefined();
  });

  it('rejects capture attempts during an NPC trainer battle', () => {
    const room = makeRoomDoc();
    room.arena.activeNpcTrainerId = 'npc-brock';

    const res = applyAttemptWildCaptureInRoomDoc(
      room,
      'player-1',
      { ballId: 'poke-ball', defenderRefId: 'wild:wild-1' },
      SPECIES_MAP,
      'patch-npc',
      2000,
    );

    expect(res.ok).toBe(false);
    expect(res.reason).toContain('selvatici');
    expect(res.firestoreFields).toBeUndefined();
  });

  it('rejects invalid ball IDs and invalid or inactive target IDs', () => {
    const room = makeRoomDoc();

    const badBall = applyAttemptWildCaptureInRoomDoc(
      room,
      'player-1',
      {
        ballId: 'invalid-ball' as PokeBallId,
        defenderRefId: 'wild:wild-1',
      },
      SPECIES_MAP,
    );
    expect(badBall.ok).toBe(false);

    const emptyTarget = applyAttemptWildCaptureInRoomDoc(
      room,
      'player-1',
      { ballId: 'poke-ball', defenderRefId: '   ' },
      SPECIES_MAP,
    );
    expect(emptyTarget.ok).toBe(false);

    const playerTarget = applyAttemptWildCaptureInRoomDoc(
      room,
      'player-1',
      { ballId: 'poke-ball', defenderRefId: 'player-2:p2-mon-1' },
      SPECIES_MAP,
    );
    expect(playerTarget.ok).toBe(false);

    const missingWild = applyAttemptWildCaptureInRoomDoc(
      room,
      'player-1',
      { ballId: 'poke-ball', defenderRefId: 'wild:does-not-exist' },
      SPECIES_MAP,
    );
    expect(missingWild.ok).toBe(false);

    const inactiveWildRoom = makeRoomDoc();
    inactiveWildRoom.wildRoster.push(
      makePokemon({
        instanceId: 'wild-bench',
        speciesId: 'pikachu',
        nickname: 'Benched Wild',
        isWild: true,
      }),
    );
    const inactiveWild = applyAttemptWildCaptureInRoomDoc(
      inactiveWildRoom,
      'player-1',
      { ballId: 'poke-ball', defenderRefId: 'wild:wild-bench' },
      SPECIES_MAP,
    );
    expect(inactiveWild.ok).toBe(false);
  });

  it('allows throws at 0 inventory stock when arena.freePokeballs is true without mutating inventory', () => {
    const room = makeRoomDoc();
    room.arena.freePokeballs = true;
    room.players['player-1'].inventory = {};

    const res = applyAttemptWildCaptureInRoomDoc(
      room,
      'player-1',
      { ballId: 'master-ball', defenderRefId: 'wild:wild-1' },
      SPECIES_MAP,
      'patch-free-balls',
      2000,
    );

    expect(res.ok).toBe(true);
    expect(res.inventoryChanged).toBe(false);
    expect(res.firestoreFields?.['players.player-1.inventory']).toBeUndefined();
    expect(res.captureResult?.outcome).toBe('caught');
  });

  it('triggers Ball Fetch on a failed capture, refunds the ball, and deduplicates ballFetchTriggeredByRefIds', () => {
    const room = makeRoomDoc();
    room.players['player-1'].team[0].abilityId = 'ball-fetch';
    room.players['player-1'].inventory = { 'poke-ball': 2 };
    room.wildRoster[0].currentHp = 5;

    const first = applyAttemptWildCaptureInRoomDoc(
      room,
      'player-1',
      { ballId: 'poke-ball', defenderRefId: 'wild:wild-1' },
      SPECIES_MAP,
      'patch-bf-1',
      2000,
      () => 0.01,
    );

    expect(first.ok).toBe(true);
    expect(first.captureResult?.caughtPokemon).toBeNull();
    expect(first.ballFetchTriggeredRefId).toBe('player-1:p1-mon-1');
    expect(first.ballFetchNote).toBeTruthy();
    expect(first.updatedInventory?.['poke-ball']).toBe(2);
    const updatedBf = first.firestoreFields?.['arena.battlefield'] as {
      ballFetchTriggeredByRefIds?: string[];
    };
    expect(updatedBf?.ballFetchTriggeredByRefIds).toEqual([
      'player-1:p1-mon-1',
    ]);

    // Apply updates and try a second failed throw: ballFetchTriggeredByRefIds stays deduplicated
    const nextRoom = applyDotPathUpdates(room, first.firestoreFields!);
    const second = applyAttemptWildCaptureInRoomDoc(
      nextRoom,
      'player-1',
      { ballId: 'poke-ball', defenderRefId: 'wild:wild-1' },
      SPECIES_MAP,
      'patch-bf-2',
      3000,
      () => 0.01,
    );

    expect(second.ok).toBe(true);
    expect(second.captureResult?.caughtPokemon).toBeNull();
    expect(second.ballFetchTriggeredRefId).toBe('player-1:p1-mon-1');
    const secondBf = second.firestoreFields?.['arena.battlefield'] as {
      ballFetchTriggeredByRefIds?: string[];
    };
    expect(secondBf?.ballFetchTriggeredByRefIds).toEqual([
      'player-1:p1-mon-1',
    ]);

    // Without an active Ball Fetch ally (e.g. ally is KO), Ball Fetch does not trigger and ball is consumed
    const koRoom = makeRoomDoc();
    koRoom.players['player-1'].team[0].abilityId = 'ball-fetch';
    koRoom.players['player-1'].team[0].currentHp = 0;
    koRoom.players['player-1'].inventory = { 'poke-ball': 2 };
    koRoom.wildRoster[0].currentHp = 5;

    const noFetch = applyAttemptWildCaptureInRoomDoc(
      koRoom,
      'player-1',
      { ballId: 'poke-ball', defenderRefId: 'wild:wild-1' },
      SPECIES_MAP,
      'patch-bf-ko',
      4000,
      () => 0.01,
    );
    expect(noFetch.ok).toBe(true);
    expect(noFetch.ballFetchTriggeredRefId).toBeNull();
    expect(noFetch.ballFetchNote).toBeNull();
    expect(noFetch.inventoryChanged).toBe(true);
    expect(noFetch.updatedInventory?.['poke-ball']).toBe(1);
  });
});

describe('attemptRoomWildCaptureTransaction', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authMocks.authInstance.currentUser = { uid: 'player-auth-uid' };
  });

  function mockRoomTransaction(initialRoom: RoomDocument) {
    let currentRoom = structuredClone(initialRoom);
    const updateSpy = vi.fn((_ref: unknown, fields: Record<string, unknown>) => {
      currentRoom = applyDotPathUpdates(currentRoom, fields);
    });

    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) => {
        const tx = {
          get: async () => ({
            exists: () => true,
            data: () => structuredClone(currentRoom),
          }),
          update: updateSpy,
          set: vi.fn(),
        };
        return cb(tx);
      },
    );

    return {
      getRoom: () => currentRoom,
      updateSpy,
    };
  }

  it('commits a valid on-turn wild capture and updates inventory, liveBattle, and turnTracker', async () => {
    const room = makeRoomDoc();
    const { getRoom, updateSpy } = mockRoomTransaction(room);

    const res = await attemptRoomWildCaptureTransaction(
      'CAP-1001',
      'player-1',
      { ballId: 'master-ball', defenderRefId: 'wild:wild-1' },
      { speciesMap: SPECIES_MAP },
    );

    expect(res.ok).toBe(true);
    expect(res.captureResult?.outcome).toBe('caught');
    expect(updateSpy).toHaveBeenCalledTimes(1);

    const updated = getRoom();
    expect(updated.players['player-1'].inventory?.['master-ball'] ?? 0).toBe(0);
    expect(updated.liveBattle.captureResult?.caughtPokemon).not.toBeNull();
    expect(
      updated.arena.turnTracker?.entries.find(
        (e) => e.refId === 'player-1:p1-mon-1',
      )?.actionsUsed,
    ).toBe(1);
    expect(
      updated.arena.turnTracker?.entries.find(
        (e) => e.refId === 'player-2:p2-mon-1',
      )?.actionsUsed,
    ).toBe(0);
  });

  it('rejects an off-turn capture transaction without writing to Firestore', async () => {
    const room = makeRoomDoc();
    room.arena.turnTracker!.activeTurnRefId = 'wild:wild-1';
    const { getRoom, updateSpy } = mockRoomTransaction(room);

    const res = await attemptRoomWildCaptureTransaction(
      'CAP-1001',
      'player-1',
      { ballId: 'poke-ball', defenderRefId: 'wild:wild-1' },
      { speciesMap: SPECIES_MAP },
    );

    expect(res.ok).toBe(false);
    expect(res.reason).toContain('turno');
    expect(updateSpy).not.toHaveBeenCalled();
    expect(getRoom().players['player-1'].inventory?.['poke-ball']).toBe(3);
    expect(getRoom().liveBattle.captureResult).toBeNull();
    expect(
      getRoom().arena.turnTracker?.entries.every((e) => e.actionsUsed === 0),
    ).toBe(true);
  });

  it('rejects a repeat capture transaction while an unclaimed catch is pending without writing to Firestore', async () => {
    const room = makeRoomDoc();
    const pendingCatch = attemptCapture(
      room.wildRoster[0],
      SPECIES_MAP.pikachu,
      'master-ball',
    );
    room.liveBattle.captureResult = pendingCatch;
    const { getRoom, updateSpy } = mockRoomTransaction(room);

    const res = await attemptRoomWildCaptureTransaction(
      'CAP-1001',
      'player-1',
      { ballId: 'poke-ball', defenderRefId: 'wild:wild-1' },
      { speciesMap: SPECIES_MAP },
    );

    expect(res.ok).toBe(false);
    expect(res.reason).toContain('riscattato');
    expect(updateSpy).not.toHaveBeenCalled();
    expect(getRoom().liveBattle.captureResult).toEqual(pendingCatch);
    expect(getRoom().players['player-1'].inventory?.['poke-ball']).toBe(3);
  });
});
