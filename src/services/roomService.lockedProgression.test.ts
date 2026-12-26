import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MoveData, PokemonEgg, PokemonInstance, PokemonSpecies } from '../types';
import type { RoomDocument, RoomPlayerEntry } from './roomHelpers/shared';
import firestoreRulesText from '../../firestore.rules?raw';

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
  authInstance: { currentUser: { uid: 'uid-player-1' } as { uid: string } | null },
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
  buildFreshRoomDocument,
  updateOwnPlayerEntryTransaction,
  validateAndApplyRoomIntent,
  type RoomIntentDocument,
} from './roomService';

const PIKACHU_SPECIES: PokemonSpecies = {
  id: 'pikachu',
  dexNumber: 25,
  name: 'Pikachu',
  types: ['Electric'],
  baseHp: 4,
  suggestedRank: 'starter',
  evolutiveStage: 'Second',
  evolutionInfoIt: 'Si evolve in Raichu con Pietratuono.',
  heightM: 0.4,
  weightKg: 6.0,
  attributes: {
    strength: { min: 2, max: 4 },
    dexterity: { min: 2, max: 5 },
    vitality: { min: 1, max: 3 },
    special: { min: 2, max: 4 },
    insight: { min: 2, max: 4 },
  },
  abilities: ['static'],
  descriptionIt: 'Topolino elettrico.',
  learnset: [{ moveId: 'thunder-shock', rank: 'starter' }],
};

const RAICHU_SPECIES: PokemonSpecies = {
  id: 'raichu',
  dexNumber: 26,
  name: 'Raichu',
  types: ['Electric'],
  baseHp: 5,
  suggestedRank: 'standard',
  evolutiveStage: 'Final',
  evolutionInfoIt: 'Stadio finale.',
  heightM: 0.8,
  weightKg: 30.0,
  attributes: {
    strength: { min: 2, max: 5 },
    dexterity: { min: 3, max: 6 },
    vitality: { min: 2, max: 4 },
    special: { min: 2, max: 5 },
    insight: { min: 2, max: 5 },
  },
  abilities: ['static'],
  descriptionIt: 'Forma evoluta di Pikachu.',
  learnset: [{ moveId: 'thunder-shock', rank: 'starter' }],
};

const PICHU_SPECIES: PokemonSpecies = {
  id: 'pichu',
  dexNumber: 172,
  name: 'Pichu',
  types: ['Electric'],
  baseHp: 3,
  suggestedRank: 'starter',
  evolutiveStage: 'First',
  evolutionInfoIt: 'Si evolve in Pikachu.',
  heightM: 0.3,
  weightKg: 2.0,
  attributes: {
    strength: { min: 1, max: 3 },
    dexterity: { min: 2, max: 4 },
    vitality: { min: 1, max: 3 },
    special: { min: 1, max: 3 },
    insight: { min: 1, max: 3 },
  },
  abilities: ['static'],
  descriptionIt: 'Piccolo topo elettrico.',
  learnset: [{ moveId: 'thunder-shock', rank: 'starter' }],
};

const THUNDER_SHOCK: MoveData = {
  id: 'thunder-shock',
  nameIt: 'Tuonoshock',
  nameEn: 'Thunder Shock',
  type: 'Electric',
  category: 'Special',
  power: 2,
  accuracy1: 'dexterity',
  accuracy2: 'channel',
  damage1: 'special',
  target: 'Foe',
  effectIt: '',
  flavorIt: '',
} as unknown as MoveData;

const SPECIES_MAP: Record<string, PokemonSpecies> = {
  pichu: PICHU_SPECIES,
  pikachu: PIKACHU_SPECIES,
  raichu: RAICHU_SPECIES,
};

const MOVES_MAP: Record<string, MoveData> = {
  'thunder-shock': THUNDER_SHOCK,
};

function makePokemon(instanceId: string, nickname: string): PokemonInstance {
  return {
    instanceId,
    speciesId: 'pikachu',
    nickname,
    rank: 'rookie',
    gender: 'male',
    nature: 'Jolly',
    abilityId: 'static',
    heldItem: 'thunder-stone',
    currentHp: 6,
    maxHp: 6,
    currentWill: 4,
    maxWill: 4,
    trainingPoints: 6,
    statuses: [],
    attributes: {
      strength: 2,
      dexterity: 3,
      vitality: 2,
      special: 2,
      insight: 2,
    },
    social: { tough: 1, cool: 1, beauty: 1, cute: 1, clever: 1 },
    skills: {
      brawl: 1,
      channel: 1,
      clash: 1,
      evasion: 1,
      alert: 1,
      athletic: 1,
      nature: 1,
      stealth: 1,
      charm: 1,
      etiquette: 1,
      intimidate: 1,
      perform: 1,
    },
    knownMoveIds: ['thunder-shock'],
    happiness: 2,
    loyalty: 2,
    battles: 0,
    victories: 0,
    customNotes: '',
    isFainted: false,
  } as unknown as PokemonInstance;
}

function makeEgg(overrides: Partial<PokemonEgg> = {}): PokemonEgg {
  return {
    id: 'egg-1',
    label: 'Uovo Elettrico',
    speciesId: 'pichu',
    totalDays: 5,
    daysRemaining: 0,
    createdAt: 1000,
    ...overrides,
  };
}

function makeLockedRoom(eggs: PokemonEgg[] = [makeEgg()]): RoomDocument {
  const room = buildFreshRoomDocument({
    roomCode: 'LOCK-1001',
    hostId: 'master-host',
    masterUid: 'uid-master',
    trainerName: 'Prof. Oak',
    trainerRank: 'master',
    defenseMode: 'videogame',
    patchId: 'init-lock',
    now: 1000,
  });
  room.arena.lockManualPokedexAdd = true;
  room.players['player-1'] = {
    playerId: 'player-1',
    authUid: 'uid-player-1',
    trainerName: 'Ash',
    trainerRank: 'rookie',
    role: 'player',
    team: [makePokemon('p1-pika', 'Pikachu')],
    pcBox: [],
    inventory: { 'thunder-stone': 1, potion: 2 },
    money: 500,
    eggs,
    pokedex: { seenSpeciesIds: ['pikachu'], caughtSpeciesIds: ['pikachu'] },
    joinedAt: 1001,
    updatedAt: 1001,
    lastPatchId: 'p1-init',
  };
  return room;
}

describe('updateOwnPlayerEntryTransaction diffing and legacy authUid binding', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authMocks.authInstance.currentUser = { uid: 'uid-player-1' };
  });

  it('diffs against existing subcollection snapshot and omits unchanged pokedex/eggs keys', async () => {
    const room = makeLockedRoom([]);
    // Simulate an older subcollection doc that lacks pokedex and eggs keys
    const olderSubDoc: Record<string, unknown> = {
      playerId: 'player-1',
      authUid: 'uid-player-1',
      trainerName: 'Ash',
      trainerRank: 'rookie',
      role: 'player',
      team: room.players['player-1'].team,
      pcBox: [],
      inventory: { potion: 2 },
      money: 500,
      joinedAt: 1001,
      updatedAt: 1001,
      lastPatchId: 'p1-init',
    };

    const txUpdate = vi.fn();
    const txSet = vi.fn();
    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) => {
        const tx = {
          get: vi.fn(async (ref: { path: string }) => {
            if (ref.path === 'rooms/LOCK-1001') {
              return { exists: () => true, data: () => room };
            }
            if (ref.path === 'rooms/LOCK-1001/players/player-1') {
              return { exists: () => true, data: () => olderSubDoc };
            }
            return { exists: () => false, data: () => undefined };
          }),
          update: txUpdate,
          set: txSet,
        };
        return cb(tx);
      },
    );

    const res = await updateOwnPlayerEntryTransaction(
      'LOCK-1001',
      'player-1',
      (player) => ({
        nextPlayer: {
          ...player,
          money: 650,
          updatedAt: 2000,
          lastPatchId: 'p1-money-update',
        },
        result: { ok: true },
      }),
    );

    expect(res).toEqual({ ok: true });
    expect(txSet).not.toHaveBeenCalled();
    expect(txUpdate).toHaveBeenCalledTimes(1);
    const updatePayload = txUpdate.mock.calls[0][1] as Record<string, unknown>;
    expect(updatePayload.money).toBe(650);
    expect(updatePayload.lastPatchId).toBe('p1-money-update');
    expect(updatePayload).not.toHaveProperty('pokedex');
    expect(updatePayload).not.toHaveProperty('eggs');
  });

  it('skips tx.update when mutator produces no changed sync fields', async () => {
    const room = makeLockedRoom([]);
    const existingSubDoc = room.players['player-1'];
    const txUpdate = vi.fn();

    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) => {
        const tx = {
          get: vi.fn(async (ref: { path: string }) => {
            if (ref.path === 'rooms/LOCK-1001') {
              return { exists: () => true, data: () => room };
            }
            if (ref.path === 'rooms/LOCK-1001/players/player-1') {
              return { exists: () => true, data: () => existingSubDoc };
            }
            return { exists: () => false, data: () => undefined };
          }),
          update: txUpdate,
          set: vi.fn(),
        };
        return cb(tx);
      },
    );

    const res = await updateOwnPlayerEntryTransaction(
      'LOCK-1001',
      'player-1',
      (player) => ({
        nextPlayer: { ...player },
        result: { unchanged: true },
      }),
    );

    expect(res).toEqual({ unchanged: true });
    expect(txUpdate).not.toHaveBeenCalled();
  });

  it('binds current Firebase authUid on legacy fallback tx.set when missing', async () => {
    const room = makeLockedRoom([]);
    const legacyPlayerWithoutUid: RoomPlayerEntry = {
      ...room.players['player-1'],
      authUid: undefined,
    };
    room.players['player-1'] = legacyPlayerWithoutUid;

    const txSet = vi.fn();
    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) => {
        const tx = {
          get: vi.fn(async (ref: { path: string }) => {
            if (ref.path === 'rooms/LOCK-1001') {
              return { exists: () => true, data: () => room };
            }
            // Subcollection doc does not exist yet (legacy root-only player)
            return { exists: () => false, data: () => undefined };
          }),
          update: vi.fn(),
          set: txSet,
        };
        return cb(tx);
      },
    );

    await updateOwnPlayerEntryTransaction('LOCK-1001', 'player-1', (player) => ({
      nextPlayer: {
        ...player,
        money: 700,
        updatedAt: 2000,
        lastPatchId: 'p1-migrate',
      },
      result: true,
    }));

    expect(txSet).toHaveBeenCalledTimes(1);
    const createdDoc = txSet.mock.calls[0][1] as Record<string, unknown>;
    expect(createdDoc.authUid).toBe('uid-player-1');
    expect(createdDoc.money).toBe(700);
  });
});

describe('validateAndApplyRoomIntent for locked progression intents', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    firestoreMocks.deleteDoc.mockResolvedValue(undefined);
  });

  function mockMasterRoomTransaction(room: RoomDocument, intentId: string) {
    const txUpdate = vi.fn();
    const txSet = vi.fn();
    const txDelete = vi.fn();
    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) => {
        const tx = {
          get: vi.fn(async (ref: { path: string }) => {
            if (ref.path === `rooms/${room.roomCode}`) {
              return { exists: () => true, data: () => room };
            }
            if (ref.path === `rooms/${room.roomCode}/players/player-1`) {
              return {
                exists: () => true,
                data: () => room.players['player-1'],
              };
            }
            if (ref.path === `rooms/${room.roomCode}/intents/${intentId}`) {
              return { exists: () => true, data: () => ({ status: 'pending' }) };
            }
            return { exists: () => false, data: () => undefined };
          }),
          update: txUpdate,
          set: txSet,
          delete: txDelete,
        };
        return cb(tx);
      },
    );
    return { txUpdate, txSet, txDelete };
  }

  it('applies valid evolve_pokemon intent, updates team/pokedex/inventory, and deletes intent atomically', async () => {
    const room = makeLockedRoom();
    const { txUpdate, txDelete } = mockMasterRoomTransaction(room, 'int-evo-1');

    const intent: RoomIntentDocument = {
      id: 'int-evo-1',
      kind: 'evolve_pokemon',
      playerId: 'player-1',
      authUid: 'uid-player-1',
      status: 'pending',
      payload: {
        pokemonId: 'p1-pika',
        newSpeciesId: 'raichu',
        tpCost: 2,
        freeRetrain: false,
        consumeInventoryItemId: 'thunder-stone',
      },
      createdAt: 2000,
    };

    const res = await validateAndApplyRoomIntent('LOCK-1001', intent, room, {
      speciesMap: SPECIES_MAP,
    });

    expect(res).toEqual({ ok: true });
    expect(txDelete).toHaveBeenCalledTimes(1);
    const playerUpdateCall = txUpdate.mock.calls.find(
      (c) => (c[0] as { path: string }).path === 'rooms/LOCK-1001/players/player-1',
    );
    expect(playerUpdateCall).toBeDefined();
    const playerPatch = playerUpdateCall?.[1] as Record<string, unknown>;
    const updatedTeam = playerPatch.team as PokemonInstance[];
    expect(updatedTeam[0].speciesId).toBe('raichu');
    expect(updatedTeam[0].trainingPoints).toBe(4);
    expect(
      (playerPatch.pokedex as { caughtSpeciesIds: string[] }).caughtSpeciesIds,
    ).toContain('raichu');
    expect(
      (playerPatch.inventory as Record<string, number>)['thunder-stone'],
    ).toBeUndefined();
  });

  it('rejects evolve_pokemon intent for unknown species without running transaction', async () => {
    const room = makeLockedRoom();
    const intent: RoomIntentDocument = {
      id: 'int-evo-bad',
      kind: 'evolve_pokemon',
      playerId: 'player-1',
      authUid: 'uid-player-1',
      status: 'pending',
      payload: {
        pokemonId: 'p1-pika',
        newSpeciesId: 'missingno',
      },
      createdAt: 2001,
    };

    const res = await validateAndApplyRoomIntent('LOCK-1001', intent, room, {
      speciesMap: SPECIES_MAP,
    });

    expect(res.ok).toBe(false);
    expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();
    expect(firestoreMocks.deleteDoc).toHaveBeenCalledTimes(1);
  });

  it('applies valid remove_egg intent and deletes intent atomically', async () => {
    const room = makeLockedRoom([makeEgg({ id: 'egg-1' })]);
    const { txUpdate, txDelete } = mockMasterRoomTransaction(room, 'int-rem-1');

    const intent: RoomIntentDocument = {
      id: 'int-rem-1',
      kind: 'remove_egg',
      playerId: 'player-1',
      authUid: 'uid-player-1',
      status: 'pending',
      payload: { eggId: 'egg-1' },
      createdAt: 2002,
    };

    const res = await validateAndApplyRoomIntent('LOCK-1001', intent, room);

    expect(res).toEqual({ ok: true });
    expect(txDelete).toHaveBeenCalledTimes(1);
    const playerUpdateCall = txUpdate.mock.calls.find(
      (c) => (c[0] as { path: string }).path === 'rooms/LOCK-1001/players/player-1',
    );
    expect(playerUpdateCall).toBeDefined();
    const playerPatch = (playerUpdateCall?.[1] ?? {}) as Record<string, unknown>;
    expect(playerPatch.eggs).toEqual([]);
  });

  it('applies valid ready assigned-species hatch_egg intent with actorRole player', async () => {
    const room = makeLockedRoom([
      makeEgg({ id: 'egg-ready', speciesId: 'pichu', daysRemaining: 0 }),
    ]);
    const { txUpdate, txDelete } = mockMasterRoomTransaction(room, 'int-hatch-1');

    const intent: RoomIntentDocument = {
      id: 'int-hatch-1',
      kind: 'hatch_egg',
      playerId: 'player-1',
      authUid: 'uid-player-1',
      status: 'pending',
      payload: { eggId: 'egg-ready', speciesId: 'pichu' },
      createdAt: 2003,
    };

    const res = await validateAndApplyRoomIntent('LOCK-1001', intent, room, {
      speciesMap: SPECIES_MAP,
      movesMap: MOVES_MAP,
    });

    expect(res).toEqual({ ok: true });
    expect(txDelete).toHaveBeenCalledTimes(1);
    const playerUpdateCall = txUpdate.mock.calls.find(
      (c) => (c[0] as { path: string }).path === 'rooms/LOCK-1001/players/player-1',
    );
    expect(playerUpdateCall).toBeDefined();
    const playerPatch = playerUpdateCall?.[1] as Record<string, unknown>;
    expect(playerPatch.eggs).toEqual([]);
    const team = playerPatch.team as PokemonInstance[];
    expect(team.some((p) => p.speciesId === 'pichu')).toBe(true);
    expect(
      (playerPatch.pokedex as { caughtSpeciesIds: string[] }).caughtSpeciesIds,
    ).toContain('pichu');
  });

  it('rejects hatch_egg intent when egg is unready, unassigned under lock, or mismatched species', async () => {
    const scenarios: Array<{ label: string; egg: PokemonEgg; speciesId: string }> = [
      {
        label: 'unready egg',
        egg: makeEgg({ id: 'egg-unready', speciesId: 'pichu', daysRemaining: 2 }),
        speciesId: 'pichu',
      },
      {
        label: 'unassigned egg under lockManualPokedexAdd',
        egg: makeEgg({ id: 'egg-unassigned', speciesId: undefined, daysRemaining: 0 }),
        speciesId: 'pichu',
      },
      {
        label: 'mismatched speciesId',
        egg: makeEgg({ id: 'egg-mismatch', speciesId: 'pichu', daysRemaining: 0 }),
        speciesId: 'pikachu',
      },
    ];

    for (const scenario of scenarios) {
      const room = makeLockedRoom([scenario.egg]);
      const { txUpdate } = mockMasterRoomTransaction(room, `int-${scenario.egg.id}`);

      const intent: RoomIntentDocument = {
        id: `int-${scenario.egg.id}`,
        kind: 'hatch_egg',
        playerId: 'player-1',
        authUid: 'uid-player-1',
        status: 'pending',
        payload: { eggId: scenario.egg.id, speciesId: scenario.speciesId },
        createdAt: 2004,
      };

      const res = await validateAndApplyRoomIntent('LOCK-1001', intent, room, {
        speciesMap: SPECIES_MAP,
        movesMap: MOVES_MAP,
      });

      expect(res.ok, scenario.label).toBe(false);
      expect(txUpdate, scenario.label).not.toHaveBeenCalled();
    }
  });
});

describe('firestore.rules locked progression intent guardrails', () => {
  it('allowlists evolve_pokemon, remove_egg, and hatch_egg while preserving direct pokedex/eggs lock', () => {
    expect(firestoreRulesText).toContain("'evolve_pokemon'");
    expect(firestoreRulesText).toContain("'remove_egg'");
    expect(firestoreRulesText).toContain("'hatch_egg'");
    expect(firestoreRulesText).toContain(
      "!request.resource.data.diff(resource.data).affectedKeys().hasAny([\n                'pokedex',\n                'eggs'\n              ])",
    );
  });
});
