import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ItemData, PokemonInstance, PokemonSpecies } from '../../types';
import { makeTestPokemon, makeTestRoomDoc } from '../firestoreTestHarness';

const firestoreMocks = vi.hoisted(() => ({
  runTransaction: vi.fn(),
  updateDoc: vi.fn(async () => undefined),
  setDoc: vi.fn(async () => undefined),
  deleteDoc: vi.fn(async () => undefined),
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
    currentUser: { uid: 'uid-actor' } as { uid: string } | null,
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

vi.mock('../firebase', () => ({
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

import { useRoomStore } from '../../store/useRoomStore';
import { applyBagItemInRoomDoc } from './progression';
import type { RoomDocument } from './shared';

const CHARIZARD: PokemonSpecies = {
  id: 'charizard',
  dexNumber: 6,
  name: 'Charizard',
  types: ['Fire', 'Flying'],
  baseHp: 6,
  attributes: {
    strength: { min: 2, max: 5 },
    dexterity: { min: 2, max: 5 },
    vitality: { min: 2, max: 5 },
    special: { min: 2, max: 5 },
    insight: { min: 2, max: 5 },
  },
  abilities: ['blaze'],
  suggestedRank: 'standard',
  evolutiveStage: 'Final',
  descriptionIt: 'Pokémon Fiamma.',
  heightM: 1.7,
  weightKg: 90.5,
  evolutionInfoIt: 'Stadio finale.',
  learnset: [],
};

const SUPERPOZIONE: ItemData = {
  id: 'superpozione',
  nameIt: 'Superpozione',
  category: 'healing',
  price: 700,
  effectIt: 'Cura fino a 4 PS.',
  healHp: 4,
  inBattleUsable: true,
};

const ACQUA_FRESCA: ItemData = {
  id: 'acqua-fresca',
  nameIt: 'Acqua Fresca',
  category: 'drink',
  price: 200,
  effectIt: 'Bevanda energetica, +1 PS.',
  healHp: 1,
  inBattleUsable: true,
};

const CIBO_HIGH_PERF: ItemData = {
  id: 'cibo-high-performance',
  nameIt: 'Cibo High-Performance',
  category: 'care',
  price: 400,
  effectIt: '+2 dadi al prossimo Allenamento.',
  inBattleUsable: false,
};

const CIBO_GOURMET: ItemData = {
  id: 'cibo-gourmet',
  nameIt: 'Cibo Gourmet',
  category: 'care',
  price: 500,
  effectIt: 'Pasto regolare per Felicità.',
  inBattleUsable: false,
};

function makeRoomWithPokemon(
  pokemonOverrides: Partial<PokemonInstance>,
  inventory: Record<string, number>,
): RoomDocument {
  const base = makeTestRoomDoc();
  const alice = base.players.plr_alice;
  const pkmn = makeTestPokemon('pk_charizard', 'Charizard', {
    speciesId: 'charizard',
    currentHp: 2,
    attributes: {
      strength: 3,
      dexterity: 3,
      vitality: 4,
      special: 3,
      insight: 3,
    },
    ...pokemonOverrides,
  });
  return makeTestRoomDoc({
    players: {
      ...base.players,
      plr_alice: {
        ...alice,
        authUid: 'uid-actor',
        team: [pkmn],
        inventory,
      },
    },
  });
}

describe('progression override helpers', () => {
  it('honors allowMasterOverride for next_day_heal_lock and logs warningIt', () => {
    const doc = makeRoomWithPokemon(
      { currentHp: 3, healLockedUntilNextDay: true },
      { superpozione: 2 },
    );

    const blocked = applyBagItemInRoomDoc(doc, {
      actorPlayerId: 'plr_alice',
      targetRefId: 'pk_charizard',
      item: SUPERPOZIONE,
      targetSpecies: CHARIZARD,
      defenseMode: 'videogame',
      inBattle: false,
      allowMasterOverride: false,
    });
    expect(blocked.ok).toBe(false);
    expect(blocked.messageIt).toContain('Override Master disponibile');

    const overridden = applyBagItemInRoomDoc(doc, {
      actorPlayerId: 'plr_alice',
      targetRefId: 'pk_charizard',
      item: SUPERPOZIONE,
      targetSpecies: CHARIZARD,
      defenseMode: 'videogame',
      inBattle: false,
      allowMasterOverride: true,
    });
    expect(overridden.ok).toBe(true);
    expect(overridden.updatedPokemon?.currentHp).toBeGreaterThan(3);
    expect(overridden.warningIt).toContain('Override Master');
    const combatLog = overridden.firestoreFields?.['arena.combatLog'] as Array<{
      text: string;
    }>;
    expect(combatLog[0]?.text).toContain('Override Master');
  });

  it('honors allowMasterOverride for drink_cannot_cure_lethal on a fainted Pokemon', () => {
    const doc = makeRoomWithPokemon({ currentHp: 0 }, { 'acqua-fresca': 1 });

    const blocked = applyBagItemInRoomDoc(doc, {
      actorPlayerId: 'plr_alice',
      targetRefId: 'pk_charizard',
      item: ACQUA_FRESCA,
      targetSpecies: CHARIZARD,
      defenseMode: 'videogame',
      inBattle: false,
    });
    expect(blocked.ok).toBe(false);
    expect(blocked.messageIt).toContain('Override Master disponibile');

    const overridden = applyBagItemInRoomDoc(doc, {
      actorPlayerId: 'plr_alice',
      targetRefId: 'pk_charizard',
      item: ACQUA_FRESCA,
      targetSpecies: CHARIZARD,
      defenseMode: 'videogame',
      inBattle: false,
      allowMasterOverride: true,
    });
    expect(overridden.ok).toBe(true);
    expect(overridden.warningIt).toContain('Override Master');
    expect(overridden.updatedInventory?.['acqua-fresca']).toBeUndefined();
  });

  it('bypasses both battle_heal_round_cap full block and partial 3 PS/Round cap when allowMasterOverride is true', () => {
    const partialCapDoc = makeRoomWithPokemon(
      { currentHp: 2, battleHpHealedThisRound: 2 },
      { superpozione: 2 },
    );
    const capped = applyBagItemInRoomDoc(partialCapDoc, {
      actorPlayerId: 'plr_alice',
      targetRefId: 'pk_charizard',
      item: SUPERPOZIONE,
      targetSpecies: CHARIZARD,
      defenseMode: 'videogame',
      inBattle: true,
      allowMasterOverride: false,
    });
    expect(capped.ok).toBe(true);
    expect(capped.updatedPokemon?.currentHp).toBe(3);

    const uncapped = applyBagItemInRoomDoc(partialCapDoc, {
      actorPlayerId: 'plr_alice',
      targetRefId: 'pk_charizard',
      item: SUPERPOZIONE,
      targetSpecies: CHARIZARD,
      defenseMode: 'videogame',
      inBattle: true,
      allowMasterOverride: true,
    });
    expect(uncapped.ok).toBe(true);
    expect(uncapped.updatedPokemon?.currentHp).toBe(6);
    expect(uncapped.warningIt).toContain('Override Master');

    const fullBlockDoc = makeRoomWithPokemon(
      { currentHp: 2, battleHpHealedThisRound: 3 },
      { superpozione: 2 },
    );
    const blocked = applyBagItemInRoomDoc(fullBlockDoc, {
      actorPlayerId: 'plr_alice',
      targetRefId: 'pk_charizard',
      item: SUPERPOZIONE,
      targetSpecies: CHARIZARD,
      defenseMode: 'videogame',
      inBattle: true,
      allowMasterOverride: false,
    });
    expect(blocked.ok).toBe(false);

    const forced = applyBagItemInRoomDoc(fullBlockDoc, {
      actorPlayerId: 'plr_alice',
      targetRefId: 'pk_charizard',
      item: SUPERPOZIONE,
      targetSpecies: CHARIZARD,
      defenseMode: 'videogame',
      inBattle: true,
      allowMasterOverride: true,
    });
    expect(forced.ok).toBe(true);
    expect(forced.updatedPokemon?.currentHp).toBe(6);
  });

  it('honors allowMasterOverride for training_food_already_active and gourmet_already_fed_today', () => {
    const foodDoc = makeRoomWithPokemon(
      { trainingFoodBonusDice: 2, gourmetFedToday: true },
      { 'cibo-high-performance': 1, 'cibo-gourmet': 1 },
    );

    expect(
      applyBagItemInRoomDoc(foodDoc, {
        actorPlayerId: 'plr_alice',
        targetRefId: 'pk_charizard',
        item: CIBO_HIGH_PERF,
        targetSpecies: CHARIZARD,
        defenseMode: 'videogame',
        inBattle: false,
      }).ok,
    ).toBe(false);

    const hpOverride = applyBagItemInRoomDoc(foodDoc, {
      actorPlayerId: 'plr_alice',
      targetRefId: 'pk_charizard',
      item: CIBO_HIGH_PERF,
      targetSpecies: CHARIZARD,
      defenseMode: 'videogame',
      inBattle: false,
      allowMasterOverride: true,
    });
    expect(hpOverride.ok).toBe(true);
    expect(hpOverride.warningIt).toContain('Override Master');

    expect(
      applyBagItemInRoomDoc(foodDoc, {
        actorPlayerId: 'plr_alice',
        targetRefId: 'pk_charizard',
        item: CIBO_GOURMET,
        targetSpecies: CHARIZARD,
        defenseMode: 'videogame',
        inBattle: false,
      }).ok,
    ).toBe(false);

    const gourmetOverride = applyBagItemInRoomDoc(foodDoc, {
      actorPlayerId: 'plr_alice',
      targetRefId: 'pk_charizard',
      item: CIBO_GOURMET,
      targetSpecies: CHARIZARD,
      defenseMode: 'videogame',
      inBattle: false,
      allowMasterOverride: true,
    });
    expect(gourmetOverride.ok).toBe(true);
    expect(gourmetOverride.warningIt).toContain('Override Master');
  });
});

describe('applyRoomBagItem role gating', () => {
  beforeEach(() => {
    firestoreMocks.runTransaction.mockReset();
    firestoreMocks.updateDoc.mockReset();
    firestoreMocks.setDoc.mockReset();
    authMocks.authInstance.currentUser = { uid: 'uid-actor' };
  });

  it('strips allowMasterOverride for non-Master callers even when payload passes true', async () => {
    const doc = makeRoomWithPokemon(
      { currentHp: 3, healLockedUntilNextDay: true },
      { superpozione: 2 },
    );
    const aliceEntry = doc.players.plr_alice;

    firestoreMocks.runTransaction.mockImplementation(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) => {
        const tx = {
          get: vi.fn(async (ref: { path?: string }) => {
            if (ref.path?.includes('/players/')) {
              return {
                exists: () => true,
                data: () => structuredClone(aliceEntry),
              };
            }
            return {
              exists: () => true,
              data: () => structuredClone(doc),
            };
          }),
          set: vi.fn(),
          update: vi.fn(),
        };
        return cb(tx);
      },
    );

    useRoomStore.setState({
      status: 'connected',
      roomCode: 'ROOM1',
      role: 'player',
      playerId: 'plr_alice',
      roomDoc: doc,
      errorMessage: null,
    });

    const res = await useRoomStore.getState().applyRoomBagItem({
      actorPlayerId: 'plr_alice',
      targetRefId: 'pk_charizard',
      item: SUPERPOZIONE,
      targetSpecies: CHARIZARD,
      defenseMode: 'videogame',
      inBattle: false,
      allowMasterOverride: true,
    });

    expect(res.ok).toBe(false);
    expect(res.messageIt).toContain('Override Master disponibile');
  });

  it('forwards allowMasterOverride: true for Master callers', async () => {
    const doc = makeRoomWithPokemon(
      { currentHp: 3, healLockedUntilNextDay: true },
      { superpozione: 2 },
    );

    firestoreMocks.runTransaction.mockImplementation(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) => {
        const tx = {
          get: vi.fn(async () => ({
            exists: () => true,
            data: () => structuredClone(doc),
          })),
          set: vi.fn(),
          update: vi.fn(),
        };
        return cb(tx);
      },
    );

    useRoomStore.setState({
      status: 'connected',
      roomCode: 'ROOM1',
      role: 'master',
      playerId: 'plr_alice',
      roomDoc: doc,
      errorMessage: null,
    });

    const res = await useRoomStore.getState().applyRoomBagItem({
      actorPlayerId: 'plr_alice',
      targetRefId: 'pk_charizard',
      item: SUPERPOZIONE,
      targetSpecies: CHARIZARD,
      defenseMode: 'videogame',
      inBattle: false,
      allowMasterOverride: true,
    });

    expect(res.ok).toBe(true);
    expect(res.updatedPokemon?.currentHp).toBeGreaterThan(3);
  });
});
