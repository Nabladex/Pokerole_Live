import { beforeEach, describe, expect, it, vi } from 'vitest';
import itemsData from '../../public/data/items.json';
import pokedexData from '../../public/data/pokedex.json';
import type { ItemData, PokemonSpecies } from '../types';
import {
  assertNoUndefinedDeep,
  makeTestPokemon,
  makeTestRoomDoc,
  resetFirestoreAndAuthMocks,
  setupMissingRoomTransaction,
  setupTransactionDoc,
} from './firestoreTestHarness';

const firestoreMocks = vi.hoisted(() => ({
  runTransaction: vi.fn(),
  updateDoc: vi.fn(),
  onSnapshot: vi.fn(),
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

import {
  addRoomCaughtPokemonTransaction,
  applyBagItemInRoomTransaction,
  applyRoomPokemonCenterHealTransaction,
  applyRoomVitaminTransaction,
  evolveRoomPokemonTransaction,
  giftRoomPokemonToPlayerTransaction,
  grantRoomGroupRewardTransaction,
  runRoomGroupRestTransaction,
  tradeRoomPokemonTransaction,
  transferRoomItemTransaction,
  transferRoomMoneyTransaction,
} from './roomService';

const speciesMap = Object.fromEntries(
  (pokedexData as PokemonSpecies[]).map((s) => [s.id, s]),
) as Record<string, PokemonSpecies>;

const itemsMap = Object.fromEntries(
  (itemsData as ItemData[]).map((i) => [i.id, i]),
) as Record<string, ItemData>;

describe('roomService roster, economy, items, healing, and evolution transactions', () => {
  beforeEach(() => {
    resetFirestoreAndAuthMocks(firestoreMocks);
  });

  describe('grantRoomGroupRewardTransaction', () => {
    it('returns empty result with zero writes when room does not exist', async () => {
      const tx = setupMissingRoomTransaction(firestoreMocks.runTransaction);
      const res = await grantRoomGroupRewardTransaction(
        ' pika-4821 ',
        ['plr_alice'],
        { moneyDelta: 200 },
      );
      expect(res).toEqual({ affectedCount: 0, affectedNames: [] });
      expect(tx.getLastRef()?.id).toBe('PIKA-4821');
      expect(tx.txUpdate).not.toHaveBeenCalled();
    });

    it('grants rewards to target players and writes updatedAt without undefined', async () => {
      const tx = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeTestRoomDoc(),
      );
      const res = await grantRoomGroupRewardTransaction(
        'pika-4821',
        ['plr_alice', 'plr_bob'],
        { moneyDelta: 500, tpDelta: 2 },
      );
      expect(res.affectedCount).toBe(2);
      expect(res.affectedNames).toEqual(['Alice', 'Bob']);
      expect(tx.txUpdate).toHaveBeenCalledTimes(1);
      const payload = tx.getLastUpdatePayload()!;
      expect(payload['players.plr_alice.money']).toBe(2000);
      expect(payload['players.plr_bob.money']).toBe(1500);
      expect(typeof payload.updatedAt).toBe('number');
      assertNoUndefinedDeep(payload);
    });

    it('aborts write when no target player IDs match', async () => {
      const tx = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeTestRoomDoc(),
      );
      const res = await grantRoomGroupRewardTransaction(
        'pika-4821',
        ['plr_ghost'],
        { moneyDelta: 100 },
      );
      expect(res).toEqual({ affectedCount: 0, affectedNames: [] });
      expect(tx.txUpdate).not.toHaveBeenCalled();
    });
  });

  describe('transferRoomMoneyTransaction', () => {
    it('returns missing-room error with zero writes when room does not exist', async () => {
      const tx = setupMissingRoomTransaction(firestoreMocks.runTransaction);
      const res = await transferRoomMoneyTransaction(
        ' pika-4821 ',
        'plr_alice',
        'plr_bob',
        250,
      );
      expect(res).toEqual({
        ok: false,
        errorIt: 'Stanza non trovata.',
        amount: 0,
      });
      expect(tx.getLastRef()?.id).toBe('PIKA-4821');
      expect(tx.txUpdate).not.toHaveBeenCalled();
    });

    it('transfers money between players and writes updatedAt', async () => {
      const tx = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeTestRoomDoc(),
      );
      const res = await transferRoomMoneyTransaction(
        'pika-4821',
        'plr_alice',
        'plr_bob',
        300,
      );
      expect(res).toEqual({ ok: true, amount: 300 });
      expect(tx.txUpdate).toHaveBeenCalledTimes(1);
      const payload = tx.getLastUpdatePayload()!;
      expect(payload['players.plr_alice.money']).toBe(1200);
      expect(payload['players.plr_bob.money']).toBe(1300);
      expect(typeof payload.updatedAt).toBe('number');
      assertNoUndefinedDeep(payload);
    });

    it('aborts write when sender has insufficient funds', async () => {
      const tx = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeTestRoomDoc(),
      );
      const res = await transferRoomMoneyTransaction(
        'pika-4821',
        'plr_alice',
        'plr_bob',
        999999,
      );
      expect(res.ok).toBe(false);
      expect(res.amount).toBe(0);
      expect(tx.txUpdate).not.toHaveBeenCalled();
    });
  });

  describe('transferRoomItemTransaction', () => {
    it('returns missing-room error with zero writes when room does not exist', async () => {
      const tx = setupMissingRoomTransaction(firestoreMocks.runTransaction);
      const res = await transferRoomItemTransaction(
        ' pika-4821 ',
        'plr_alice',
        'plr_bob',
        'pozione',
        1,
      );
      expect(res).toEqual({
        ok: false,
        errorIt: 'Stanza non trovata.',
        qty: 0,
      });
      expect(tx.getLastRef()?.id).toBe('PIKA-4821');
      expect(tx.txUpdate).not.toHaveBeenCalled();
    });

    it('transfers inventory items between players', async () => {
      const doc = makeTestRoomDoc();
      doc.players.plr_alice.inventory = { pozione: 4 };
      const tx = setupTransactionDoc(firestoreMocks.runTransaction, doc);

      const res = await transferRoomItemTransaction(
        'pika-4821',
        'plr_alice',
        'plr_bob',
        'pozione',
        2,
      );
      expect(res).toEqual({ ok: true, qty: 2 });
      expect(tx.txUpdate).toHaveBeenCalledTimes(1);
      const payload = tx.getLastUpdatePayload()!;
      expect(
        (payload['players.plr_alice.inventory'] as Record<string, number>).pozione,
      ).toBe(2);
      expect(
        (payload['players.plr_bob.inventory'] as Record<string, number>).pozione,
      ).toBe(2);
      expect(typeof payload.updatedAt).toBe('number');
      assertNoUndefinedDeep(payload);
    });

    it('aborts write when sender does not hold enough quantity', async () => {
      const tx = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeTestRoomDoc(),
      );
      const res = await transferRoomItemTransaction(
        'pika-4821',
        'plr_alice',
        'plr_bob',
        'pozione',
        50,
      );
      expect(res.ok).toBe(false);
      expect(res.qty).toBe(0);
      expect(tx.txUpdate).not.toHaveBeenCalled();
    });
  });

  describe('tradeRoomPokemonTransaction', () => {
    it('returns missing-room error with zero writes when room does not exist', async () => {
      const tx = setupMissingRoomTransaction(firestoreMocks.runTransaction);
      const res = await tradeRoomPokemonTransaction(
        ' pika-4821 ',
        'plr_alice',
        'alice-pikachu',
        'plr_bob',
        'bob-squirtle',
        speciesMap,
      );
      expect(res).toEqual({ ok: false, errorIt: 'Stanza non trovata.' });
      expect(tx.getLastRef()?.id).toBe('PIKA-4821');
      expect(tx.txUpdate).not.toHaveBeenCalled();
    });

    it('swaps pokemon between two players and writes updatedAt', async () => {
      const tx = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeTestRoomDoc(),
      );
      const res = await tradeRoomPokemonTransaction(
        'pika-4821',
        'plr_alice',
        'alice-pikachu',
        'plr_bob',
        'bob-squirtle',
        speciesMap,
      );
      expect(res.ok).toBe(true);
      expect(tx.txUpdate).toHaveBeenCalledTimes(1);
      const payload = tx.getLastUpdatePayload()!;
      const aliceTeam = payload['players.plr_alice.team'] as Array<{ instanceId: string }>;
      const bobTeam = payload['players.plr_bob.team'] as Array<{ instanceId: string }>;
      expect(aliceTeam.map((p) => p.instanceId)).toContain('bob-squirtle');
      expect(bobTeam.map((p) => p.instanceId)).toContain('alice-pikachu');
      expect(typeof payload.updatedAt).toBe('number');
      assertNoUndefinedDeep(payload);
    });

    it('aborts write when one of the pokemon is missing', async () => {
      const tx = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeTestRoomDoc(),
      );
      const res = await tradeRoomPokemonTransaction(
        'pika-4821',
        'plr_alice',
        'missing-mon',
        'plr_bob',
        'bob-squirtle',
        speciesMap,
      );
      expect(res.ok).toBe(false);
      expect(tx.txUpdate).not.toHaveBeenCalled();
    });
  });

  describe('runRoomGroupRestTransaction', () => {
    it('returns empty result with zero writes when room does not exist', async () => {
      const tx = setupMissingRoomTransaction(firestoreMocks.runTransaction);
      const res = await runRoomGroupRestTransaction(
        ' pika-4821 ',
        ['plr_alice'],
        speciesMap,
        'videogame',
      );
      expect(res).toEqual({
        affectedCount: 0,
        affectedNames: [],
        totalFoodConsumed: 0,
      });
      expect(tx.getLastRef()?.id).toBe('PIKA-4821');
      expect(tx.txUpdate).not.toHaveBeenCalled();
    });

    it('heals target players on group rest and writes updatedAt', async () => {
      const doc = makeTestRoomDoc();
      doc.players.plr_alice.team[0].currentHp = 1;
      const tx = setupTransactionDoc(firestoreMocks.runTransaction, doc);

      const res = await runRoomGroupRestTransaction(
        'pika-4821',
        ['plr_alice'],
        speciesMap,
        'videogame',
        { mode: 'camp', consumeFood: false },
      );
      expect(res.affectedCount).toBe(1);
      expect(res.affectedNames).toEqual(['Alice']);
      expect(tx.txUpdate).toHaveBeenCalledTimes(1);
      const payload = tx.getLastUpdatePayload()!;
      expect(typeof payload.updatedAt).toBe('number');
      assertNoUndefinedDeep(payload);
    });

    it('aborts write when no target player exists in room', async () => {
      const tx = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeTestRoomDoc(),
      );
      const res = await runRoomGroupRestTransaction(
        'pika-4821',
        ['plr_unknown'],
        speciesMap,
        'videogame',
      );
      expect(res.affectedCount).toBe(0);
      expect(tx.txUpdate).not.toHaveBeenCalled();
    });
  });

  describe('applyRoomVitaminTransaction', () => {
    it('returns missing-room error with zero writes when room does not exist', async () => {
      const tx = setupMissingRoomTransaction(firestoreMocks.runTransaction);
      const res = await applyRoomVitaminTransaction(' pika-4821 ', {
        targetPlayerId: 'plr_alice',
        pokemonId: 'starter-bulbasaur',
        item: itemsMap.proteina,
        species: speciesMap.bulbasaur,
        defenseMode: 'videogame',
      });
      expect(res).toEqual({ ok: false, messageIt: 'Stanza non trovata.' });
      expect(tx.getLastRef()?.id).toBe('PIKA-4821');
      expect(tx.txUpdate).not.toHaveBeenCalled();
    });

    it('applies vitamin, consumes from inventory, and writes updatedAt', async () => {
      const doc = makeTestRoomDoc();
      doc.players.plr_alice.inventory = { proteina: 2 };
      const tx = setupTransactionDoc(firestoreMocks.runTransaction, doc);

      const res = await applyRoomVitaminTransaction('pika-4821', {
        targetPlayerId: 'plr_alice',
        pokemonId: 'starter-bulbasaur',
        item: itemsMap.proteina,
        species: speciesMap.bulbasaur,
        defenseMode: 'videogame',
        consumeFromBag: true,
      });
      expect(res.ok).toBe(true);
      expect(res.updatedInventory?.proteina).toBe(1);
      expect(tx.txUpdate).toHaveBeenCalledTimes(1);
      const payload = tx.getLastUpdatePayload()!;
      expect(typeof payload.updatedAt).toBe('number');
      assertNoUndefinedDeep(payload);
    });

    it('aborts write when consumeFromBag is true and item is missing in bag', async () => {
      const doc = makeTestRoomDoc();
      doc.players.plr_alice.inventory = {};
      const tx = setupTransactionDoc(firestoreMocks.runTransaction, doc);

      const res = await applyRoomVitaminTransaction('pika-4821', {
        targetPlayerId: 'plr_alice',
        pokemonId: 'starter-bulbasaur',
        item: itemsMap.proteina,
        species: speciesMap.bulbasaur,
        defenseMode: 'videogame',
        consumeFromBag: true,
      });
      expect(res.ok).toBe(false);
      expect(tx.txUpdate).not.toHaveBeenCalled();
    });
  });

  describe('applyBagItemInRoomTransaction', () => {
    it('returns missing-room error with zero writes when room does not exist', async () => {
      const tx = setupMissingRoomTransaction(firestoreMocks.runTransaction);
      const res = await applyBagItemInRoomTransaction(' pika-4821 ', {
        actorPlayerId: 'plr_alice',
        targetRefId: 'plr_alice:starter-bulbasaur',
        item: itemsMap.pozione,
        targetSpecies: speciesMap.bulbasaur,
        defenseMode: 'videogame',
      });
      expect(res).toEqual({ ok: false, messageIt: 'Stanza non trovata.' });
      expect(tx.getLastRef()?.id).toBe('PIKA-4821');
      expect(tx.txUpdate).not.toHaveBeenCalled();
    });

    it('heals pokemon with bag item, decrements inventory, and writes updatedAt', async () => {
      const doc = makeTestRoomDoc();
      doc.players.plr_alice.inventory = { pozione: 3 };
      doc.players.plr_alice.team[0].currentHp = 2;
      const tx = setupTransactionDoc(firestoreMocks.runTransaction, doc);

      const res = await applyBagItemInRoomTransaction('pika-4821', {
        actorPlayerId: 'plr_alice',
        targetRefId: 'starter-bulbasaur',
        item: itemsMap.pozione,
        targetSpecies: speciesMap.bulbasaur,
        defenseMode: 'videogame',
        consumeFromBag: true,
      });
      expect(res.ok).toBe(true);
      expect(res.updatedPokemon?.currentHp).toBeGreaterThan(2);
      expect(res.updatedInventory?.pozione).toBe(2);
      expect(tx.txUpdate).toHaveBeenCalledTimes(1);
      const payload = tx.getLastUpdatePayload()!;
      expect(typeof payload.updatedAt).toBe('number');
      assertNoUndefinedDeep(payload);
    });

    it('aborts write when target pokemon reference is invalid', async () => {
      const doc = makeTestRoomDoc();
      doc.players.plr_alice.inventory = { pozione: 2 };
      const tx = setupTransactionDoc(firestoreMocks.runTransaction, doc);

      const res = await applyBagItemInRoomTransaction('pika-4821', {
        actorPlayerId: 'plr_alice',
        targetRefId: 'plr_alice:does-not-exist',
        item: itemsMap.pozione,
        targetSpecies: speciesMap.bulbasaur,
        defenseMode: 'videogame',
        consumeFromBag: true,
      });
      expect(res.ok).toBe(false);
      expect(tx.txUpdate).not.toHaveBeenCalled();
    });
  });

  describe('evolveRoomPokemonTransaction', () => {
    it('returns missing-room error with zero writes when room does not exist', async () => {
      const tx = setupMissingRoomTransaction(firestoreMocks.runTransaction);
      const res = await evolveRoomPokemonTransaction(' pika-4821 ', {
        targetPlayerId: 'plr_alice',
        pokemonId: 'starter-bulbasaur',
        oldSpecies: speciesMap.bulbasaur,
        newSpecies: speciesMap.ivysaur,
        defenseMode: 'videogame',
      });
      expect(res).toEqual({ ok: false, messageIt: 'Stanza non trovata.' });
      expect(tx.getLastRef()?.id).toBe('PIKA-4821');
      expect(tx.txUpdate).not.toHaveBeenCalled();
    });

    it('evolves a pokemon into its next species and writes updatedAt', async () => {
      const tx = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeTestRoomDoc(),
      );
      const res = await evolveRoomPokemonTransaction('pika-4821', {
        targetPlayerId: 'plr_alice',
        pokemonId: 'starter-bulbasaur',
        oldSpecies: speciesMap.bulbasaur,
        newSpecies: speciesMap.ivysaur,
        defenseMode: 'videogame',
      });
      expect(res.ok).toBe(true);
      expect(res.updatedPokemon?.speciesId).toBe('ivysaur');
      expect(tx.txUpdate).toHaveBeenCalledTimes(1);
      const payload = tx.getLastUpdatePayload()!;
      expect(typeof payload.updatedAt).toBe('number');
      assertNoUndefinedDeep(payload);
    });

    it('aborts write when target player or pokemon does not exist', async () => {
      const tx = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeTestRoomDoc(),
      );
      const res = await evolveRoomPokemonTransaction('pika-4821', {
        targetPlayerId: 'plr_alice',
        pokemonId: 'missing-mon',
        oldSpecies: speciesMap.bulbasaur,
        newSpecies: speciesMap.ivysaur,
        defenseMode: 'videogame',
      });
      expect(res.ok).toBe(false);
      expect(tx.txUpdate).not.toHaveBeenCalled();
    });
  });

  describe('applyRoomPokemonCenterHealTransaction', () => {
    it('returns null with zero writes when room does not exist', async () => {
      const tx = setupMissingRoomTransaction(firestoreMocks.runTransaction);
      const res = await applyRoomPokemonCenterHealTransaction(
        ' pika-4821 ',
        ['plr_alice'],
        { speciesMap },
      );
      expect(res).toBeNull();
      expect(tx.getLastRef()?.id).toBe('PIKA-4821');
      expect(tx.txUpdate).not.toHaveBeenCalled();
    });

    it('heals team and pcBox pokemon and recharges key stone when requested', async () => {
      const doc = makeTestRoomDoc();
      doc.players.plr_alice.team[0].currentHp = 1;
      doc.players.plr_alice.pcBox![0].currentHp = 1;
      doc.players.plr_alice.megaCharges = 2;
      const tx = setupTransactionDoc(firestoreMocks.runTransaction, doc);

      const res = await applyRoomPokemonCenterHealTransaction(
        'pika-4821',
        ['plr_alice'],
        { speciesMap, includePcBox: true, rechargeKeyStone: true },
      );
      expect(res).not.toBeNull();
      expect(res?.healedPlayerIds).toContain('plr_alice');
      expect(res?.totalHealedCount).toBeGreaterThanOrEqual(2);
      expect(tx.txUpdate).toHaveBeenCalledTimes(1);
      const payload = tx.getLastUpdatePayload()!;
      expect(typeof payload.updatedAt).toBe('number');
      assertNoUndefinedDeep(payload);
    });

    it('aggregates warningsIt and logs them when a player has a healLockedUntilNextDay pokemon', async () => {
      const doc = makeTestRoomDoc();
      doc.players.plr_alice.team[0].currentHp = 1;
      doc.players.plr_alice.team[0].healLockedUntilNextDay = true;
      const tx = setupTransactionDoc(firestoreMocks.runTransaction, doc);

      const res = await applyRoomPokemonCenterHealTransaction(
        'pika-4821',
        ['plr_alice'],
        { speciesMap, includePcBox: false, rechargeKeyStone: true },
      );
      expect(res).not.toBeNull();
      expect(res?.totalHealedCount).toBe(doc.players.plr_alice.team.length - 1);
      expect(res?.warningsIt).toHaveLength(1);
      expect(res?.warningsIt[0]).toContain('Override Master disponibile');
      const payload = tx.getLastUpdatePayload()!;
      const updatedTeam = payload['players.plr_alice.team'] as Array<{
        currentHp: number;
        healLockedUntilNextDay?: boolean;
      }>;
      expect(updatedTeam[0].currentHp).toBe(1);
      expect(updatedTeam[0].healLockedUntilNextDay).toBe(true);
      const updatedArena = payload.arena as { combatLog: Array<{ text: string }> };
      expect(updatedArena.combatLog[0]?.text).toContain('Override Master disponibile');
      assertNoUndefinedDeep(payload);
    });

    it('bypasses healLockedUntilNextDay and clears lock when allowMasterOverride is true', async () => {
      const doc = makeTestRoomDoc();
      doc.players.plr_alice.team[0].currentHp = 1;
      doc.players.plr_alice.team[0].healLockedUntilNextDay = true;
      const tx = setupTransactionDoc(firestoreMocks.runTransaction, doc);

      const res = await applyRoomPokemonCenterHealTransaction(
        'pika-4821',
        ['plr_alice'],
        {
          speciesMap,
          includePcBox: false,
          rechargeKeyStone: true,
          allowMasterOverride: true,
        },
      );
      expect(res).not.toBeNull();
      expect(res?.totalHealedCount).toBe(doc.players.plr_alice.team.length);
      expect(res?.warningsIt).toHaveLength(1);
      expect(res?.warningsIt[0]).toContain('Override Master');
      const payload = tx.getLastUpdatePayload()!;
      const updatedTeam = payload['players.plr_alice.team'] as Array<{
        currentHp: number;
        healLockedUntilNextDay?: boolean;
      }>;
      expect(updatedTeam[0].currentHp).toBeGreaterThan(1);
      expect(updatedTeam[0].healLockedUntilNextDay).toBeUndefined();
      const updatedArena = payload.arena as { combatLog: Array<{ text: string }> };
      expect(updatedArena.combatLog[0]?.text).toContain('Override Master');
      assertNoUndefinedDeep(payload);
    });
  });

  describe('giftRoomPokemonToPlayerTransaction', () => {
    it('returns missing-room error with zero writes when room does not exist', async () => {
      const tx = setupMissingRoomTransaction(firestoreMocks.runTransaction);
      const gift = makeTestPokemon('gift-eevee', 'Eevee', { speciesId: 'eevee' });
      const res = await giftRoomPokemonToPlayerTransaction(
        ' pika-4821 ',
        'plr_alice',
        gift,
      );
      expect(res).toEqual({ ok: false, reason: 'Stanza non trovata.' });
      expect(tx.getLastRef()?.id).toBe('PIKA-4821');
      expect(tx.txUpdate).not.toHaveBeenCalled();
    });

    it('gifts a pokemon to player team or pcBox and writes updatedAt', async () => {
      const tx = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeTestRoomDoc(),
      );
      const gift = makeTestPokemon('gift-eevee', 'Eevee', { speciesId: 'eevee' });
      const res = await giftRoomPokemonToPlayerTransaction(
        'pika-4821',
        'plr_alice',
        gift,
        { sourceLabel: 'Prof. Oak', giftedByLabel: 'Master' },
      );
      expect(res).toEqual({ ok: true, destination: 'added_to_team' });
      expect(tx.txUpdate).toHaveBeenCalledTimes(1);
      const payload = tx.getLastUpdatePayload()!;
      expect(typeof payload.updatedAt).toBe('number');
      assertNoUndefinedDeep(payload);
    });

    it('aborts write when target player is missing', async () => {
      const tx = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeTestRoomDoc(),
      );
      const gift = makeTestPokemon('gift-eevee', 'Eevee', { speciesId: 'eevee' });
      const res = await giftRoomPokemonToPlayerTransaction(
        'pika-4821',
        'plr_missing',
        gift,
      );
      expect(res.ok).toBe(false);
      expect(tx.txUpdate).not.toHaveBeenCalled();
    });
  });

  describe('addRoomCaughtPokemonTransaction', () => {
    it('returns missing-room error with zero writes when room does not exist', async () => {
      const tx = setupMissingRoomTransaction(firestoreMocks.runTransaction);
      const caught = makeTestPokemon('caught-pidgey', 'Pidgey', {
        speciesId: 'pidgey',
      });
      const res = await addRoomCaughtPokemonTransaction(
        ' pika-4821 ',
        'plr_alice',
        caught,
      );
      expect(res).toEqual({ ok: false, reason: 'Stanza non trovata.' });
      expect(tx.getLastRef()?.id).toBe('PIKA-4821');
      expect(tx.txUpdate).not.toHaveBeenCalled();
    });

    it('adds a caught pokemon to team and updates pokedex', async () => {
      const tx = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeTestRoomDoc(),
      );
      const caught = makeTestPokemon('caught-pidgey', 'Pidgey', {
        speciesId: 'pidgey',
      });
      const res = await addRoomCaughtPokemonTransaction(
        'pika-4821',
        'plr_alice',
        caught,
      );
      expect(res).toEqual({ ok: true, destination: 'added_to_team' });
      expect(tx.txUpdate).toHaveBeenCalledTimes(1);
      const payload = tx.getLastUpdatePayload()!;
      expect(typeof payload.updatedAt).toBe('number');
      assertNoUndefinedDeep(payload);
    });

    it('aborts write when target player does not exist', async () => {
      const tx = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeTestRoomDoc(),
      );
      const caught = makeTestPokemon('caught-pidgey', 'Pidgey', {
        speciesId: 'pidgey',
      });
      const res = await addRoomCaughtPokemonTransaction(
        'pika-4821',
        'plr_nonexistent',
        caught,
      );
      expect(res.ok).toBe(false);
      expect(tx.txUpdate).not.toHaveBeenCalled();
    });
  });
});
