import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MoveData, PokemonEgg, PokemonInstance, PokemonSpecies } from '../types';
import type { RoomDocument } from '../services/roomHelpers/shared';

const firestoreMocks = vi.hoisted(() => ({
  runTransaction: vi.fn(),
  updateDoc: vi.fn(),
  setDoc: vi.fn(async (..._args: unknown[]) => undefined),
  deleteDoc: vi.fn(async (..._args: unknown[]) => undefined),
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

vi.mock('../services/firebase', () => ({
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

import { buildFreshRoomDocument } from '../services/roomService';
import { useRoomStore } from './useRoomStore';

const PIKACHU: PokemonSpecies = {
  id: 'pikachu',
  dexNumber: 25,
  name: 'Pikachu',
  types: ['Electric'],
  baseHp: 4,
  suggestedRank: 'starter',
  evolutiveStage: 'Second',
  evolutionInfoIt: 'Si evolve in Raichu.',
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

const RAICHU: PokemonSpecies = {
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
  descriptionIt: 'Forma evoluta.',
  learnset: [{ moveId: 'thunder-shock', rank: 'starter' }],
};

const PICHU: PokemonSpecies = {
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

const MOVES_MAP: Record<string, MoveData> = {
  'thunder-shock': {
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
  } as unknown as MoveData,
};

function makePokemon(): PokemonInstance {
  return {
    instanceId: 'p1-pika',
    speciesId: 'pikachu',
    nickname: 'Sparky',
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
  } as unknown as PokemonInstance;
}

function makeRoom(lockManualPokedexAdd: boolean): RoomDocument {
  const room = buildFreshRoomDocument({
    roomCode: 'PROG-1001',
    hostId: 'master-host',
    masterUid: 'uid-master',
    trainerName: 'Prof. Oak',
    trainerRank: 'master',
    defenseMode: 'videogame',
    patchId: 'init-prog',
    now: 1000,
  });
  room.arena.lockManualPokedexAdd = lockManualPokedexAdd;
  const readyEgg: PokemonEgg = {
    id: 'egg-1',
    label: 'Uovo Pichu',
    speciesId: 'pichu',
    totalDays: 3,
    daysRemaining: 0,
    createdAt: 1000,
  };
  room.players['player-1'] = {
    playerId: 'player-1',
    authUid: 'uid-player-1',
    trainerName: 'Ash',
    trainerRank: 'rookie',
    role: 'player',
    team: [makePokemon()],
    pcBox: [],
    inventory: { 'thunder-stone': 1 },
    money: 500,
    eggs: [readyEgg],
    pokedex: { seenSpeciesIds: ['pikachu'], caughtSpeciesIds: ['pikachu'] },
    joinedAt: 1001,
    updatedAt: 1001,
    lastPatchId: 'p1-init',
  };
  return room;
}

describe('liveRoomRuntime locked progression intent routing', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    authMocks.authInstance.currentUser = { uid: 'uid-player-1' };
    firestoreMocks.setDoc.mockResolvedValue(undefined);
    await useRoomStore.getState().leaveRoom();
  });

  function seedNonMasterRoom(lockManualPokedexAdd: boolean): RoomDocument {
    const room = makeRoom(lockManualPokedexAdd);
    useRoomStore.setState({
      roomCode: 'PROG-1001',
      playerId: 'player-1',
      role: 'player',
      status: 'connected',
      roomDoc: room,
      errorMessage: null,
    });
    return room;
  }

  it('submits evolve_pokemon intent when lockManualPokedexAdd is enabled', async () => {
    seedNonMasterRoom(true);

    const res = await useRoomStore.getState().evolveRoomPokemon({
      targetPlayerId: 'player-1',
      pokemonId: 'p1-pika',
      oldSpecies: PIKACHU,
      newSpecies: RAICHU,
      defenseMode: 'videogame',
      tpCost: 1,
      freeRetrain: false,
      consumeInventoryItemId: 'thunder-stone',
    });

    expect(res.ok).toBe(true);
    expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();
    expect(firestoreMocks.setDoc).toHaveBeenCalledTimes(1);
    const intentDoc = firestoreMocks.setDoc.mock.calls[0][1] as Record<
      string,
      unknown
    >;
    expect(intentDoc.kind).toBe('evolve_pokemon');
    expect(intentDoc.playerId).toBe('player-1');
    expect(intentDoc.payload).toEqual({
      pokemonId: 'p1-pika',
      newSpeciesId: 'raichu',
      tpCost: 1,
      freeRetrain: false,
      consumeInventoryItemId: 'thunder-stone',
    });
  });

  it('submits remove_egg intent when lockManualPokedexAdd is enabled', async () => {
    seedNonMasterRoom(true);

    const ok = await useRoomStore.getState().removeRoomEgg('player-1', 'egg-1');

    expect(ok).toBe(true);
    expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();
    expect(firestoreMocks.setDoc).toHaveBeenCalledTimes(1);
    const intentDoc = firestoreMocks.setDoc.mock.calls[0][1] as Record<
      string,
      unknown
    >;
    expect(intentDoc.kind).toBe('remove_egg');
    expect(intentDoc.playerId).toBe('player-1');
    expect(intentDoc.payload).toEqual({ eggId: 'egg-1' });
  });

  it('submits hatch_egg intent when lockManualPokedexAdd is enabled for a ready assigned egg', async () => {
    seedNonMasterRoom(true);

    const res = await useRoomStore
      .getState()
      .hatchRoomEgg('player-1', 'egg-1', PICHU, MOVES_MAP);

    expect(res.ok).toBe(true);
    expect(res.destination).toBe('added_to_team');
    expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();
    expect(firestoreMocks.setDoc).toHaveBeenCalledTimes(1);
    const intentDoc = firestoreMocks.setDoc.mock.calls[0][1] as Record<
      string,
      unknown
    >;
    expect(intentDoc.kind).toBe('hatch_egg');
    expect(intentDoc.playerId).toBe('player-1');
    expect(intentDoc.payload).toEqual({ eggId: 'egg-1', speciesId: 'pichu' });
  });

  it('falls back to Master intents when local snapshot is stale and server roomDoc has lockManualPokedexAdd enabled', async () => {
    // Local snapshot says unlocked, but server roomDoc in transaction says locked
    seedNonMasterRoom(false);
    const serverLockedRoom = makeRoom(true);

    const txUpdate = vi.fn();
    firestoreMocks.runTransaction.mockImplementation(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) => {
        const tx = {
          get: vi.fn(async (ref: { path: string }) => {
            if (ref.path === 'rooms/PROG-1001') {
              return { exists: () => true, data: () => serverLockedRoom };
            }
            if (ref.path === 'rooms/PROG-1001/players/player-1') {
              return {
                exists: () => true,
                data: () => serverLockedRoom.players['player-1'],
              };
            }
            return { exists: () => false, data: () => undefined };
          }),
          update: txUpdate,
          set: vi.fn(),
        };
        return cb(tx);
      },
    );

    const evoRes = await useRoomStore.getState().evolveRoomPokemon({
      targetPlayerId: 'player-1',
      pokemonId: 'p1-pika',
      oldSpecies: PIKACHU,
      newSpecies: RAICHU,
      defenseMode: 'videogame',
      tpCost: 0,
    });
    const remRes = await useRoomStore
      .getState()
      .removeRoomEgg('player-1', 'egg-1');
    const hatchRes = await useRoomStore
      .getState()
      .hatchRoomEgg('player-1', 'egg-1', PICHU, MOVES_MAP);

    expect(evoRes.ok).toBe(true);
    expect(remRes).toBe(true);
    expect(hatchRes.ok).toBe(true);
    expect(txUpdate).not.toHaveBeenCalled();
    expect(firestoreMocks.setDoc).toHaveBeenCalledTimes(3);
    expect(
      firestoreMocks.setDoc.mock.calls.map(
        (c) => (c[1] as Record<string, unknown>).kind,
      ),
    ).toEqual(['evolve_pokemon', 'remove_egg', 'hatch_egg']);
  });

  it('keeps direct player subcollection write when lockManualPokedexAdd is false', async () => {
    const unlockedRoom = seedNonMasterRoom(false);
    const txUpdate = vi.fn();
    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) => {
        const tx = {
          get: vi.fn(async (ref: { path: string }) => {
            if (ref.path === 'rooms/PROG-1001') {
              return { exists: () => true, data: () => unlockedRoom };
            }
            if (ref.path === 'rooms/PROG-1001/players/player-1') {
              return {
                exists: () => true,
                data: () => unlockedRoom.players['player-1'],
              };
            }
            return { exists: () => false, data: () => undefined };
          }),
          update: txUpdate,
          set: vi.fn(),
        };
        return cb(tx);
      },
    );

    const ok = await useRoomStore.getState().removeRoomEgg('player-1', 'egg-1');

    expect(ok).toBe(true);
    expect(txUpdate).toHaveBeenCalledTimes(1);
    expect(firestoreMocks.setDoc).not.toHaveBeenCalled();
  });
});
