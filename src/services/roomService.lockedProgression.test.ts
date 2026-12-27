import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  ItemData,
  MoveData,
  PokemonEgg,
  PokemonInstance,
  PokemonSpecies,
} from '../types';
import type { RoomDocument, RoomPlayerEntry } from './roomHelpers/shared';
import { applyEvolutionInRoomDoc } from './roomHelpers/progression';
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

const CATERPIE_SPECIES: PokemonSpecies = {
  id: 'caterpie',
  dexNumber: 10,
  name: 'Caterpie',
  types: ['Bug'],
  baseHp: 3,
  suggestedRank: 'starter',
  evolutiveStage: 'First',
  evolutionInfoIt: 'Rapido (10 PA). Si evolve in Metapod.',
  heightM: 0.3,
  weightKg: 2.9,
  attributes: {
    strength: { min: 1, max: 3 },
    dexterity: { min: 1, max: 3 },
    vitality: { min: 1, max: 3 },
    special: { min: 1, max: 2 },
    insight: { min: 1, max: 2 },
  },
  abilities: ['shield-dust'],
  descriptionIt: 'Bruco verde.',
  learnset: [{ moveId: 'thunder-shock', rank: 'starter' }],
};

const METAPOD_SPECIES: PokemonSpecies = {
  id: 'metapod',
  dexNumber: 11,
  name: 'Metapod',
  types: ['Bug'],
  baseHp: 4,
  suggestedRank: 'rookie',
  evolutiveStage: 'Second',
  evolutionInfoIt: 'Rapido (10 PA). Si evolve in Butterfree.',
  heightM: 0.7,
  weightKg: 9.9,
  attributes: {
    strength: { min: 1, max: 3 },
    dexterity: { min: 1, max: 3 },
    vitality: { min: 2, max: 4 },
    special: { min: 1, max: 3 },
    insight: { min: 1, max: 3 },
  },
  abilities: ['shed-skin'],
  descriptionIt: 'Bozzolo corazzato.',
  learnset: [{ moveId: 'thunder-shock', rank: 'starter' }],
};

const ARCEUS_SPECIES: PokemonSpecies = {
  id: 'arceus',
  dexNumber: 493,
  name: 'Arceus',
  types: ['Normal'],
  baseHp: 8,
  suggestedRank: 'master',
  evolutiveStage: 'Unknown',
  evolutionInfoIt: 'Nessuna evoluzione.',
  heightM: 3.2,
  weightKg: 320.0,
  attributes: {
    strength: { min: 4, max: 9 },
    dexterity: { min: 4, max: 9 },
    vitality: { min: 4, max: 9 },
    special: { min: 4, max: 9 },
    insight: { min: 4, max: 9 },
  },
  abilities: ['multitype'],
  descriptionIt: 'Pokémon Primevo.',
  learnset: [{ moveId: 'thunder-shock', rank: 'starter' }],
};

const EEVEE_SPECIES: PokemonSpecies = {
  id: 'eevee',
  dexNumber: 133,
  name: 'Eevee',
  types: ['Normal'],
  baseHp: 4,
  suggestedRank: 'starter',
  evolutiveStage: 'First',
  evolutionInfoIt: 'Si evolve con metodi differenti (Pietre Evolutive o Felicità 4).',
  heightM: 0.3,
  weightKg: 6.5,
  attributes: {
    strength: { min: 2, max: 4 },
    dexterity: { min: 2, max: 4 },
    vitality: { min: 2, max: 4 },
    special: { min: 2, max: 4 },
    insight: { min: 2, max: 4 },
  },
  abilities: ['run-away'],
  descriptionIt: 'Pokémon Evoluzione.',
  learnset: [{ moveId: 'thunder-shock', rank: 'starter' }],
};

const JOLTEON_SPECIES: PokemonSpecies = {
  id: 'jolteon',
  dexNumber: 135,
  name: 'Jolteon',
  types: ['Electric'],
  baseHp: 5,
  suggestedRank: 'standard',
  evolutiveStage: 'Final',
  evolutionInfoIt: 'Stadio finale.',
  heightM: 0.8,
  weightKg: 24.5,
  attributes: {
    strength: { min: 2, max: 5 },
    dexterity: { min: 3, max: 7 },
    vitality: { min: 2, max: 4 },
    special: { min: 3, max: 6 },
    insight: { min: 2, max: 5 },
  },
  abilities: ['volt-absorb'],
  descriptionIt: 'Evoluzione elettrica di Eevee.',
  learnset: [{ moveId: 'thunder-shock', rank: 'starter' }],
};

const VAPOREON_SPECIES: PokemonSpecies = {
  id: 'vaporeon',
  dexNumber: 134,
  name: 'Vaporeon',
  types: ['Water'],
  baseHp: 6,
  suggestedRank: 'standard',
  evolutiveStage: 'Final',
  evolutionInfoIt: 'Stadio finale.',
  heightM: 1.0,
  weightKg: 29.0,
  attributes: {
    strength: { min: 2, max: 4 },
    dexterity: { min: 2, max: 4 },
    vitality: { min: 2, max: 5 },
    special: { min: 3, max: 6 },
    insight: { min: 2, max: 5 },
  },
  abilities: ['water-absorb'],
  descriptionIt: 'Evoluzione acqua di Eevee.',
  learnset: [{ moveId: 'thunder-shock', rank: 'starter' }],
};

const HAPPINY_SPECIES: PokemonSpecies = {
  id: 'happiny',
  dexNumber: 440,
  name: 'Happiny',
  types: ['Normal'],
  baseHp: 4,
  suggestedRank: 'starter',
  evolutiveStage: 'First',
  evolutionInfoIt: 'Si evolve in Chansey con Pietraovale.',
  heightM: 0.6,
  weightKg: 24.4,
  attributes: {
    strength: { min: 1, max: 2 },
    dexterity: { min: 1, max: 3 },
    vitality: { min: 1, max: 3 },
    special: { min: 1, max: 3 },
    insight: { min: 2, max: 4 },
  },
  abilities: ['natural-cure'],
  descriptionIt: 'Pokémon Ovetto.',
  learnset: [{ moveId: 'thunder-shock', rank: 'starter' }],
};

const CHANSEY_SPECIES: PokemonSpecies = {
  id: 'chansey',
  dexNumber: 113,
  name: 'Chansey',
  types: ['Normal'],
  baseHp: 8,
  suggestedRank: 'standard',
  evolutiveStage: 'Second',
  evolutionInfoIt: 'Si evolve in Blissey con Felicità 4.',
  heightM: 1.1,
  weightKg: 34.6,
  attributes: {
    strength: { min: 1, max: 2 },
    dexterity: { min: 2, max: 4 },
    vitality: { min: 1, max: 3 },
    special: { min: 1, max: 3 },
    insight: { min: 3, max: 6 },
  },
  abilities: ['natural-cure'],
  descriptionIt: 'Pokémon Uovo.',
  learnset: [{ moveId: 'thunder-shock', rank: 'starter' }],
};

const SPECIES_MAP: Record<string, PokemonSpecies> = {
  caterpie: CATERPIE_SPECIES,
  metapod: METAPOD_SPECIES,
  arceus: ARCEUS_SPECIES,
  pichu: PICHU_SPECIES,
  pikachu: PIKACHU_SPECIES,
  raichu: RAICHU_SPECIES,
  eevee: EEVEE_SPECIES,
  jolteon: JOLTEON_SPECIES,
  vaporeon: VAPOREON_SPECIES,
  happiny: HAPPINY_SPECIES,
  chansey: CHANSEY_SPECIES,
};

const ITEMS_MAP: Record<string, ItemData> = {
  pietratuono: {
    id: 'pietratuono',
    nameIt: 'Pietratuono',
    category: 'evolution',
    descriptionIt: 'Pietra evolutiva elettrica.',
    price: 1500,
  } as unknown as ItemData,
  pietraidrica: {
    id: 'pietraidrica',
    nameIt: 'Pietraidrica',
    category: 'evolution',
    descriptionIt: 'Pietra evolutiva acqua.',
    price: 1500,
  } as unknown as ItemData,
  pietraovale: {
    id: 'pietraovale',
    nameIt: 'Pietraovale',
    category: 'evolution',
    descriptionIt: 'Pietra ovale evolutiva.',
    price: 1500,
  } as unknown as ItemData,
};

const MOVES_MAP: Record<string, MoveData> = {
  'thunder-shock': THUNDER_SHOCK,
};

function makePokemon(
  instanceId: string,
  nickname: string,
  overrides: Partial<PokemonInstance> = {},
): PokemonInstance {
  return {
    instanceId,
    speciesId: 'pikachu',
    nickname,
    rank: 'rookie',
    gender: 'male',
    nature: 'Jolly',
    abilityId: 'static',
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
    ...overrides,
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
    inventory: { pietratuono: 1, potion: 2 },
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
        tpCost: 0,
        freeRetrain: false,
        consumeInventoryItemId: 'pietratuono',
      },
      createdAt: 2000,
    };

    const res = await validateAndApplyRoomIntent('LOCK-1001', intent, room, {
      speciesMap: SPECIES_MAP,
      itemsMap: ITEMS_MAP,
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
    // Authoritative stone evolution costs 0 TP
    expect(updatedTeam[0].trainingPoints).toBe(6);
    expect(
      (playerPatch.pokedex as { caughtSpeciesIds: string[] }).caughtSpeciesIds,
    ).toContain('raichu');
    expect(
      (playerPatch.inventory as Record<string, number>).pietratuono,
    ).toBeUndefined();
  });

  it('rejects non-evolution target (caterpie -> arceus) with tpCost: 0 and freeRetrain: true under lockManualPokedexAdd', async () => {
    const room = makeLockedRoom();
    room.players['player-1'].team = [
      makePokemon('mon-caterpie-1', 'Caterpie', {
        speciesId: 'caterpie',
        rank: 'starter',
        trainingPoints: 0,
      }),
    ];
    room.players['player-1'].inventory = {};
    room.players['player-1'].pokedex = {
      seenSpeciesIds: ['caterpie'],
      caughtSpeciesIds: ['caterpie'],
    };

    const intent: RoomIntentDocument = {
      id: 'int-evo-arbitrary',
      kind: 'evolve_pokemon',
      playerId: 'player-1',
      authUid: 'uid-player-1',
      status: 'pending',
      payload: {
        pokemonId: 'mon-caterpie-1',
        newSpeciesId: 'arceus',
        tpCost: 0,
        freeRetrain: true,
        consumeHeldItem: false,
        consumeInventoryItemId: null,
      },
      createdAt: 2000,
    };

    const res = await validateAndApplyRoomIntent('LOCK-1001', intent, room, {
      speciesMap: SPECIES_MAP,
      itemsMap: ITEMS_MAP,
    });

    expect(res.ok).toBe(false);
    expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();
    expect(firestoreMocks.deleteDoc).toHaveBeenCalledTimes(1);
  });

  it('rejects non-evolution target (caterpie -> arceus) in-transaction without mutating team or pokedex', async () => {
    const room = makeLockedRoom();
    room.players['player-1'].team = [
      makePokemon('mon-caterpie-1', 'Caterpie', {
        speciesId: 'caterpie',
        rank: 'starter',
        trainingPoints: 50,
      }),
    ];
    room.players['player-1'].inventory = {};
    room.players['player-1'].pokedex = {
      seenSpeciesIds: ['caterpie'],
      caughtSpeciesIds: ['caterpie'],
    };
    const { txUpdate } = mockMasterRoomTransaction(room, 'int-evo-non-lineage');

    const intent: RoomIntentDocument = {
      id: 'int-evo-non-lineage',
      kind: 'evolve_pokemon',
      playerId: 'player-1',
      authUid: 'uid-player-1',
      status: 'pending',
      payload: {
        pokemonId: 'mon-caterpie-1',
        newSpeciesId: 'arceus',
      },
      createdAt: 2000,
    };

    const res = await validateAndApplyRoomIntent('LOCK-1001', intent, room, {
      speciesMap: SPECIES_MAP,
      itemsMap: ITEMS_MAP,
    });

    expect(res.ok).toBe(false);
    expect(txUpdate).not.toHaveBeenCalled();
  });

  it('rejects evolve_pokemon intent when TP is insufficient for standard evolution', async () => {
    const room = makeLockedRoom();
    room.players['player-1'].team = [
      makePokemon('mon-caterpie-1', 'Caterpie', {
        speciesId: 'caterpie',
        rank: 'starter',
        trainingPoints: 4,
      }),
    ];
    room.players['player-1'].inventory = {};
    const { txUpdate } = mockMasterRoomTransaction(room, 'int-evo-low-tp');

    const intent: RoomIntentDocument = {
      id: 'int-evo-low-tp',
      kind: 'evolve_pokemon',
      playerId: 'player-1',
      authUid: 'uid-player-1',
      status: 'pending',
      payload: {
        pokemonId: 'mon-caterpie-1',
        newSpeciesId: 'metapod',
      },
      createdAt: 2000,
    };

    const res = await validateAndApplyRoomIntent('LOCK-1001', intent, room, {
      speciesMap: SPECIES_MAP,
      itemsMap: ITEMS_MAP,
    });

    expect(res.ok).toBe(false);
    expect(txUpdate).not.toHaveBeenCalled();
  });

  it('rejects evolve_pokemon intent when required evolution stone is missing', async () => {
    const room = makeLockedRoom();
    room.players['player-1'].inventory = { potion: 2 };
    const { txUpdate } = mockMasterRoomTransaction(room, 'int-evo-no-stone');

    const intent: RoomIntentDocument = {
      id: 'int-evo-no-stone',
      kind: 'evolve_pokemon',
      playerId: 'player-1',
      authUid: 'uid-player-1',
      status: 'pending',
      payload: {
        pokemonId: 'p1-pika',
        newSpeciesId: 'raichu',
        consumeHeldItem: false,
        consumeInventoryItemId: null,
      },
      createdAt: 2000,
    };

    const res = await validateAndApplyRoomIntent('LOCK-1001', intent, room, {
      speciesMap: SPECIES_MAP,
      itemsMap: ITEMS_MAP,
    });

    expect(res.ok).toBe(false);
    expect(txUpdate).not.toHaveBeenCalled();
  });

  it('rejects tpCost: 0 tampering for a ready TP-based evolution under lockManualPokedexAdd', async () => {
    const room = makeLockedRoom();
    room.players['player-1'].team = [
      makePokemon('mon-caterpie-1', 'Caterpie', {
        speciesId: 'caterpie',
        rank: 'starter',
        trainingPoints: 10,
      }),
    ];
    room.players['player-1'].inventory = {};
    const { txUpdate } = mockMasterRoomTransaction(room, 'int-evo-tp-tamper');

    const intent: RoomIntentDocument = {
      id: 'int-evo-tp-tamper',
      kind: 'evolve_pokemon',
      playerId: 'player-1',
      authUid: 'uid-player-1',
      status: 'pending',
      payload: {
        pokemonId: 'mon-caterpie-1',
        newSpeciesId: 'metapod',
        tpCost: 0,
      },
      createdAt: 2000,
    };

    const res = await validateAndApplyRoomIntent('LOCK-1001', intent, room, {
      speciesMap: SPECIES_MAP,
      itemsMap: ITEMS_MAP,
    });

    expect(res.ok).toBe(false);
    expect(txUpdate).not.toHaveBeenCalled();
  });

  it('deducts authoritative TP cost for a ready TP-based evolution even when client omits tpCost', async () => {
    const room = makeLockedRoom();
    room.players['player-1'].team = [
      makePokemon('mon-caterpie-1', 'Caterpie', {
        speciesId: 'caterpie',
        rank: 'starter',
        trainingPoints: 12,
      }),
    ];
    room.players['player-1'].inventory = {};
    const { txUpdate, txDelete } = mockMasterRoomTransaction(room, 'int-evo-tp-ok');

    const intent: RoomIntentDocument = {
      id: 'int-evo-tp-ok',
      kind: 'evolve_pokemon',
      playerId: 'player-1',
      authUid: 'uid-player-1',
      status: 'pending',
      payload: {
        pokemonId: 'mon-caterpie-1',
        newSpeciesId: 'metapod',
      },
      createdAt: 2000,
    };

    const res = await validateAndApplyRoomIntent('LOCK-1001', intent, room, {
      speciesMap: SPECIES_MAP,
      itemsMap: ITEMS_MAP,
    });

    expect(res).toEqual({ ok: true });
    expect(txDelete).toHaveBeenCalledTimes(1);
    const playerUpdateCall = txUpdate.mock.calls.find(
      (c) => (c[0] as { path: string }).path === 'rooms/LOCK-1001/players/player-1',
    );
    expect(playerUpdateCall).toBeDefined();
    const playerPatch = playerUpdateCall?.[1] as Record<string, unknown>;
    const updatedTeam = playerPatch.team as PokemonInstance[];
    expect(updatedTeam[0].speciesId).toBe('metapod');
    expect(updatedTeam[0].trainingPoints).toBe(2);
  });

  it('consumes held evolution stone authoritatively even when client sends consumeHeldItem: false', async () => {
    const room = makeLockedRoom();
    room.players['player-1'].team = [
      makePokemon('p1-pika', 'Pikachu', { heldItem: 'pietratuono' }),
    ];
    room.players['player-1'].inventory = { potion: 2 };
    const { txUpdate } = mockMasterRoomTransaction(room, 'int-evo-held-stone');

    const intent: RoomIntentDocument = {
      id: 'int-evo-held-stone',
      kind: 'evolve_pokemon',
      playerId: 'player-1',
      authUid: 'uid-player-1',
      status: 'pending',
      payload: {
        pokemonId: 'p1-pika',
        newSpeciesId: 'raichu',
        consumeHeldItem: false,
        consumeInventoryItemId: null,
      },
      createdAt: 2000,
    };

    const res = await validateAndApplyRoomIntent('LOCK-1001', intent, room, {
      speciesMap: SPECIES_MAP,
      itemsMap: ITEMS_MAP,
    });

    expect(res).toEqual({ ok: true });
    const playerUpdateCall = txUpdate.mock.calls.find(
      (c) => (c[0] as { path: string }).path === 'rooms/LOCK-1001/players/player-1',
    );
    expect(playerUpdateCall).toBeDefined();
    const playerPatch = playerUpdateCall?.[1] as Record<string, unknown>;
    const updatedTeam = playerPatch.team as PokemonInstance[];
    expect(updatedTeam[0].speciesId).toBe('raichu');
    expect(updatedTeam[0].heldItem).toBeUndefined();
  });

  it('supports branching evolutions (eevee -> jolteon with pietratuono) and rejects wrong branch stone (vaporeon)', async () => {
    const roomOk = makeLockedRoom();
    roomOk.players['player-1'].team = [
      makePokemon('p1-eevee', 'Eevee', { speciesId: 'eevee', happiness: 2 }),
    ];
    roomOk.players['player-1'].inventory = { pietratuono: 1 };
    const { txUpdate: txUpdateOk } = mockMasterRoomTransaction(roomOk, 'int-evo-eevee-ok');

    const okRes = await validateAndApplyRoomIntent(
      'LOCK-1001',
      {
        id: 'int-evo-eevee-ok',
        kind: 'evolve_pokemon',
        playerId: 'player-1',
        authUid: 'uid-player-1',
        status: 'pending',
        payload: { pokemonId: 'p1-eevee', newSpeciesId: 'jolteon' },
        createdAt: 2000,
      },
      roomOk,
      { speciesMap: SPECIES_MAP, itemsMap: ITEMS_MAP },
    );

    expect(okRes).toEqual({ ok: true });
    const patchOk = txUpdateOk.mock.calls.find(
      (c) => (c[0] as { path: string }).path === 'rooms/LOCK-1001/players/player-1',
    )?.[1] as Record<string, unknown>;
    expect((patchOk.team as PokemonInstance[])[0].speciesId).toBe('jolteon');
    expect((patchOk.inventory as Record<string, number>).pietratuono).toBeUndefined();

    const roomBad = makeLockedRoom();
    roomBad.players['player-1'].team = [
      makePokemon('p1-eevee', 'Eevee', { speciesId: 'eevee', happiness: 2 }),
    ];
    roomBad.players['player-1'].inventory = { pietratuono: 1 };
    const { txUpdate: txUpdateBad } = mockMasterRoomTransaction(roomBad, 'int-evo-eevee-bad');

    const badRes = await validateAndApplyRoomIntent(
      'LOCK-1001',
      {
        id: 'int-evo-eevee-bad',
        kind: 'evolve_pokemon',
        playerId: 'player-1',
        authUid: 'uid-player-1',
        status: 'pending',
        payload: { pokemonId: 'p1-eevee', newSpeciesId: 'vaporeon' },
        createdAt: 2001,
      },
      roomBad,
      { speciesMap: SPECIES_MAP, itemsMap: ITEMS_MAP },
    );

    expect(badRes.ok).toBe(false);
    expect(txUpdateBad).not.toHaveBeenCalled();
  });

  it('supports item aliases such as oval-stone for happiny -> chansey', async () => {
    const room = makeLockedRoom();
    room.players['player-1'].team = [
      makePokemon('p1-happiny', 'Happiny', { speciesId: 'happiny' }),
    ];
    room.players['player-1'].inventory = { 'oval-stone': 1 };
    const { txUpdate } = mockMasterRoomTransaction(room, 'int-evo-alias');

    const res = await validateAndApplyRoomIntent(
      'LOCK-1001',
      {
        id: 'int-evo-alias',
        kind: 'evolve_pokemon',
        playerId: 'player-1',
        authUid: 'uid-player-1',
        status: 'pending',
        payload: { pokemonId: 'p1-happiny', newSpeciesId: 'chansey' },
        createdAt: 2000,
      },
      room,
      { speciesMap: SPECIES_MAP, itemsMap: ITEMS_MAP },
    );

    expect(res).toEqual({ ok: true });
    const patch = txUpdate.mock.calls.find(
      (c) => (c[0] as { path: string }).path === 'rooms/LOCK-1001/players/player-1',
    )?.[1] as Record<string, unknown>;
    expect((patch.team as PokemonInstance[])[0].speciesId).toBe('chansey');
    expect((patch.inventory as Record<string, number>)['oval-stone']).toBeUndefined();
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

describe('applyEvolutionInRoomDoc defensive lineage guards', () => {
  it('rejects same-species, Final/Unknown stage, and non-candidate evolutions unless masterOverride is true', () => {
    const room = makeLockedRoom();
    const pokedex = Object.values(SPECIES_MAP);

    const sameSpeciesRes = applyEvolutionInRoomDoc(room, {
      targetPlayerId: 'player-1',
      pokemonId: 'p1-pika',
      oldSpecies: PIKACHU_SPECIES,
      newSpecies: PIKACHU_SPECIES,
      defenseMode: 'videogame',
      pokedex,
    });
    expect(sameSpeciesRes.ok).toBe(false);

    const finalStageRes = applyEvolutionInRoomDoc(room, {
      targetPlayerId: 'player-1',
      pokemonId: 'p1-pika',
      oldSpecies: RAICHU_SPECIES,
      newSpecies: PIKACHU_SPECIES,
      defenseMode: 'videogame',
      pokedex,
    });
    expect(finalStageRes.ok).toBe(false);

    const unknownStageRes = applyEvolutionInRoomDoc(room, {
      targetPlayerId: 'player-1',
      pokemonId: 'p1-pika',
      oldSpecies: ARCEUS_SPECIES,
      newSpecies: PIKACHU_SPECIES,
      defenseMode: 'videogame',
      pokedex,
    });
    expect(unknownStageRes.ok).toBe(false);

    const invalidLineageRes = applyEvolutionInRoomDoc(room, {
      targetPlayerId: 'player-1',
      pokemonId: 'p1-pika',
      oldSpecies: PIKACHU_SPECIES,
      newSpecies: ARCEUS_SPECIES,
      defenseMode: 'videogame',
      pokedex,
    });
    expect(invalidLineageRes.ok).toBe(false);

    const masterOverrideRes = applyEvolutionInRoomDoc(room, {
      targetPlayerId: 'player-1',
      pokemonId: 'p1-pika',
      oldSpecies: PIKACHU_SPECIES,
      newSpecies: ARCEUS_SPECIES,
      defenseMode: 'videogame',
      pokedex,
      masterOverride: true,
    });
    expect(masterOverrideRes.ok).toBe(true);
    expect(masterOverrideRes.updatedPokemon?.speciesId).toBe('arceus');
  });
});

describe('firestore.rules locked progression intent guardrails', () => {
  it('allowlists evolve_pokemon, remove_egg, and hatch_egg while preserving direct pokedex/eggs lock and forbidding freeRetrain: true', () => {
    expect(firestoreRulesText).toContain("'evolve_pokemon'");
    expect(firestoreRulesText).toContain("'remove_egg'");
    expect(firestoreRulesText).toContain("'hatch_egg'");
    expect(firestoreRulesText).toContain('payload.freeRetrain == false');
    expect(firestoreRulesText).toContain(
      "!request.resource.data.diff(resource.data).affectedKeys().hasAny([\n                'pokedex',\n                'eggs'\n              ])",
    );
  });
});
