import { describe, expect, it } from 'vitest';
import pokedexData from '../../../public/data/pokedex.json';
import { DEFAULT_MANUAL_NEW_DAY_OPTIONS, type PokemonSpecies } from '../../types';
import { makeTestPokemon, makeTestRoomDoc } from '../firestoreTestHarness';
import {
  applyAddEggInRoomDoc,
  applyAddEggToPlayersInRoomDoc,
  applyAdjustEggDaysInRoomDoc,
  applyAdvanceExtendedCheckRoundInRoomDoc,
  applyCampaignJournalInRoomDoc,
  applyCloseExtendedCheckInRoomDoc,
  applyEvolutionInRoomDoc,
  applyManualNewDayTickInRoomDoc,
  applyStartExtendedCheckInRoomDoc,
} from './progression';

const allSpecies = pokedexData as unknown as PokemonSpecies[];
const bulbasaur = allSpecies.find((s) => s.id === 'bulbasaur')!;
const ivysaur = allSpecies.find((s) => s.id === 'ivysaur')!;

describe('roomHelpers/progression', () => {
  describe('applyAdvanceExtendedCheckRoundInRoomDoc', () => {
    it('returns ok:false when no extendedCheck is active', () => {
      const doc = makeTestRoomDoc({ extendedCheck: null });
      const res = applyAdvanceExtendedCheckRoundInRoomDoc(doc, 1700000000000);
      expect(res.ok).toBe(false);
      expect(res.extendedCheck).toBeNull();
    });

    it('advances round and marks failed when exceeding maxRounds', () => {
      const base = makeTestRoomDoc();
      const started = applyStartExtendedCheckInRoomDoc(
        base,
        { title: 'Scalata', targetSuccesses: 5, maxRounds: 2 },
        1700000000000,
      );
      const docWithCheck = makeTestRoomDoc({ extendedCheck: started.extendedCheck });

      const r2 = applyAdvanceExtendedCheckRoundInRoomDoc(docWithCheck, 1700000001000);
      expect(r2.ok).toBe(true);
      expect(r2.extendedCheck?.currentRound).toBe(2);
      expect(r2.extendedCheck?.status).toBe('active');

      const docRound2 = makeTestRoomDoc({ extendedCheck: r2.extendedCheck });
      const r3 = applyAdvanceExtendedCheckRoundInRoomDoc(docRound2, 1700000002000);
      expect(r3.ok).toBe(true);
      expect(r3.extendedCheck?.status).toBe('failed');
      expect(r3.firestoreFields?.extendedCheck).toEqual(r3.extendedCheck);
    });
  });

  describe('applyCloseExtendedCheckInRoomDoc', () => {
    it('returns ok:false when no extendedCheck exists and closes active check otherwise', () => {
      const empty = makeTestRoomDoc({ extendedCheck: null });
      expect(applyCloseExtendedCheckInRoomDoc(empty, 'succeeded', 1700000000000)).toEqual({
        ok: false,
        extendedCheck: null,
      });

      const started = applyStartExtendedCheckInRoomDoc(
        empty,
        { title: 'Disinnesco', targetSuccesses: 4 },
        1700000000000,
      );
      const docWithCheck = makeTestRoomDoc({ extendedCheck: started.extendedCheck });
      const closed = applyCloseExtendedCheckInRoomDoc(
        docWithCheck,
        'succeeded',
        1700000005000,
      );
      expect(closed.ok).toBe(true);
      expect(closed.extendedCheck?.status).toBe('succeeded');
      expect(closed.extendedCheck?.closedAt).toBe(1700000005000);
      expect(closed.firestoreFields?.updatedAt).toBe(1700000005000);
    });
  });

  describe('applyCampaignJournalInRoomDoc', () => {
    it('normalizes journal fields and stamps updatedAt', () => {
      const doc = makeTestRoomDoc();
      const res = applyCampaignJournalInRoomDoc(
        doc,
        {
          pinnedSummary: 'Verso Celestopoli',
          objectives: [{ id: 'obj-1', text: 'Sfida Misty', completed: false }],
          entries: [
            {
              id: 'ent-1',
              title: 'Sessione 1',
              body: 'Arrivo in città',
              category: 'recap',
              updatedAt: 1700000000000,
            },
          ],
          updatedAt: 0,
        },
        1700000009000,
      );

      expect(res.campaignJournal.pinnedSummary).toBe('Verso Celestopoli');
      expect(res.campaignJournal.objectives).toHaveLength(1);
      expect(res.campaignJournal.entries).toHaveLength(1);
      expect(res.campaignJournal.updatedAt).toBe(1700000009000);
      expect(res.firestoreFields.campaignJournal).toEqual(res.campaignJournal);
      expect(res.firestoreFields.updatedAt).toBe(1700000009000);
    });
  });

  describe('applyEvolutionInRoomDoc', () => {
    function makeEvoRoom(overrides: {
      trainingPoints?: number;
      heldItem?: string;
      inventory?: Record<string, number>;
    } = {}) {
      const base = makeTestRoomDoc();
      const alice = base.players.plr_alice;
      return makeTestRoomDoc({
        players: {
          ...base.players,
          plr_alice: {
            ...alice,
            team: [
              makeTestPokemon('starter-bulbasaur', 'Bulba Alice', {
                speciesId: bulbasaur.id,
                trainingPoints: overrides.trainingPoints ?? 1,
                heldItem: overrides.heldItem,
              }),
            ],
            inventory: overrides.inventory ?? { 'leaf-stone': 2 },
            pokedex: {
              seenSpeciesIds: [bulbasaur.id],
              caughtSpeciesIds: [bulbasaur.id],
            },
          },
        },
      });
    }

    it('rejects insufficient TP without mutating inventory, heldItem, pokedex, team, combatLog, or producing firestoreFields', () => {
      const doc = makeEvoRoom({
        trainingPoints: 1,
        heldItem: 'everstone',
        inventory: { 'leaf-stone': 2 },
      });
      const snapshot = structuredClone(doc);

      const res = applyEvolutionInRoomDoc(
        doc,
        {
          targetPlayerId: 'plr_alice',
          pokemonId: 'starter-bulbasaur',
          oldSpecies: bulbasaur,
          newSpecies: ivysaur,
          defenseMode: 'videogame',
          tpCost: 5,
          consumeHeldItem: true,
          consumeInventoryItemId: 'leaf-stone',
        },
        'patch-evo-fail-tp',
        1700000010000,
      );

      expect(res.ok).toBe(false);
      expect(res.messageIt).toContain('Punti Allenamento insufficienti');
      expect(res.updatedPokemon).toBeUndefined();
      expect(res.updatedInventory).toBeUndefined();
      expect(res.firestoreFields).toBeUndefined();
      expect(doc).toEqual(snapshot);
    });

    it('rejects negative and NaN tpCost with zero Firestore writes and no item consumption', () => {
      for (const badTpCost of [-1, Number.NaN]) {
        const doc = makeEvoRoom({
          trainingPoints: 10,
          heldItem: 'metalcoperta',
          inventory: { 'leaf-stone': 1 },
        });
        const snapshot = structuredClone(doc);

        const res = applyEvolutionInRoomDoc(
          doc,
          {
            targetPlayerId: 'plr_alice',
            pokemonId: 'starter-bulbasaur',
            oldSpecies: bulbasaur,
            newSpecies: ivysaur,
            defenseMode: 'videogame',
            tpCost: badTpCost,
            consumeHeldItem: true,
            consumeInventoryItemId: 'leaf-stone',
          },
          'patch-evo-fail-invalid',
          1700000011000,
        );

        expect(res.ok).toBe(false);
        expect(res.messageIt).toContain('Costo in Punti Allenamento non valido');
        expect(res.updatedPokemon).toBeUndefined();
        expect(res.updatedInventory).toBeUndefined();
        expect(res.firestoreFields).toBeUndefined();
        expect(doc).toEqual(snapshot);
      }
    });

    it('preserves the missing-stone error when required stone is absent from inventory', () => {
      const doc = makeEvoRoom({
        trainingPoints: 10,
        inventory: { potion: 2 },
      });

      const res = applyEvolutionInRoomDoc(
        doc,
        {
          targetPlayerId: 'plr_alice',
          pokemonId: 'starter-bulbasaur',
          oldSpecies: bulbasaur,
          newSpecies: ivysaur,
          defenseMode: 'videogame',
          tpCost: 2,
          consumeInventoryItemId: 'leaf-stone',
        },
        'patch-evo-missing-stone',
        1700000012000,
      );

      expect(res.ok).toBe(false);
      expect(res.messageIt).toContain('Strumento evolutivo mancante nello Zaino');
      expect(res.firestoreFields).toBeUndefined();
    });

    it('succeeds with sufficient TP, consuming configured stone, updating pokedex, and logging evolution', () => {
      const doc = makeEvoRoom({
        trainingPoints: 5,
        inventory: { 'leaf-stone': 2 },
      });

      const res = applyEvolutionInRoomDoc(
        doc,
        {
          targetPlayerId: 'plr_alice',
          pokemonId: 'starter-bulbasaur',
          oldSpecies: bulbasaur,
          newSpecies: ivysaur,
          defenseMode: 'videogame',
          tpCost: 3,
          consumeInventoryItemId: 'leaf-stone',
        },
        'patch-evo-ok',
        1700000013000,
      );

      expect(res.ok).toBe(true);
      expect(res.updatedPokemon?.speciesId).toBe(ivysaur.id);
      expect(res.updatedPokemon?.trainingPoints).toBe(2);
      expect(res.updatedInventory?.['leaf-stone']).toBe(1);
      expect(res.firestoreFields?.['players.plr_alice.inventory']).toEqual({
        'leaf-stone': 1,
      });
      const pokedexField = res.firestoreFields?.['players.plr_alice.pokedex'] as {
        caughtSpeciesIds: string[];
      };
      expect(pokedexField.caughtSpeciesIds).toContain(ivysaur.id);
      const arenaField = res.firestoreFields?.arena as {
        combatLog: Array<{ text: string }>;
      };
      expect(arenaField.combatLog).toHaveLength(1);
      expect(arenaField.combatLog[0].text).toContain(ivysaur.name);
    });

    it('preserves Master tpCost: 0 override with 0 TP, consuming heldItem and logging success', () => {
      const doc = makeEvoRoom({
        trainingPoints: 0,
        heldItem: 'metalcoperta',
      });

      const res = applyEvolutionInRoomDoc(
        doc,
        {
          targetPlayerId: 'plr_alice',
          pokemonId: 'starter-bulbasaur',
          oldSpecies: bulbasaur,
          newSpecies: ivysaur,
          defenseMode: 'videogame',
          tpCost: 0,
          consumeHeldItem: true,
        },
        'patch-evo-master-zero',
        1700000014000,
      );

      expect(res.ok).toBe(true);
      expect(res.updatedPokemon?.speciesId).toBe(ivysaur.id);
      expect(res.updatedPokemon?.heldItem).toBeUndefined();
      expect(res.firestoreFields).toBeDefined();
      const arenaField = res.firestoreFields?.arena as {
        combatLog: Array<{ text: string }>;
      };
      expect(arenaField.combatLog).toHaveLength(1);
      expect(arenaField.combatLog[0].text).toContain('strumento tenuto consumato');
    });
  });

  describe('applyManualNewDayTickInRoomDoc', () => {
    it('normalizes corrupted roomDoc.sceneClock before advancing days', () => {
      const docWithNaNClock = makeTestRoomDoc({
        sceneClock: {
          day: Number.NaN,
          timeOfDay: 'night',
          environment: 'cave',
          sceneCount: -2,
        },
      });

      const res = applyManualNewDayTickInRoomDoc(
        docWithNaNClock,
        {
          targetPlayerIds: [],
          options: {
            ...DEFAULT_MANUAL_NEW_DAY_OPTIONS,
            days: 2,
          },
          speciesMap: {},
        },
        'patch-day-nan',
        1700000020000,
      );

      expect(res.applied).toBe(true);
      expect(res.nextSceneClock).toEqual({
        day: 3,
        timeOfDay: 'night',
        environment: 'cave',
        sceneCount: 1,
      });
      expect(res.firestoreFields.sceneClock).toEqual(res.nextSceneClock);
    });

    it('guards non-finite and negative days and still returns normalized sceneClock', () => {
      const docWithNegativeClock = makeTestRoomDoc({
        sceneClock: {
          day: -10,
          timeOfDay: 'invalid' as never,
          environment: 'invalid' as never,
          sceneCount: Number.POSITIVE_INFINITY,
        },
      });

      for (const badDays of [Number.POSITIVE_INFINITY, Number.NaN, -3]) {
        const res = applyManualNewDayTickInRoomDoc(
          docWithNegativeClock,
          {
            targetPlayerIds: [],
            options: {
              ...DEFAULT_MANUAL_NEW_DAY_OPTIONS,
              days: badDays,
            },
            speciesMap: {},
          },
          'patch-day-bad',
          1700000021000,
        );

        expect(res.applied).toBe(false);
        expect(res.nextSceneClock).toEqual({
          day: 1,
          timeOfDay: 'day',
          environment: 'open',
          sceneCount: 1,
        });
      }
    });

    it('sanitizes corrupted eggs during manual new day tick without stalling hatching', () => {
      const base = makeTestRoomDoc();
      const alice = base.players.plr_alice;
      const docWithBadEggs = makeTestRoomDoc({
        players: {
          ...base.players,
          plr_alice: {
            ...alice,
            eggs: [
              {
                id: 'egg-corrupted',
                label: 'Uovo Rotto',
                totalDays: Number.NaN,
                daysRemaining: Number.NaN,
                createdAt: Number.NaN,
              },
              {
                id: 'egg-already-ready',
                label: 'Uovo Pronto',
                totalDays: 5,
                daysRemaining: 0,
                createdAt: 1700000000000,
              },
            ],
          },
        },
      });

      const res = applyManualNewDayTickInRoomDoc(
        docWithBadEggs,
        {
          targetPlayerIds: ['plr_alice'],
          options: {
            ...DEFAULT_MANUAL_NEW_DAY_OPTIONS,
            days: 2,
            advanceEggs: true,
          },
          speciesMap: {},
        },
        'patch-day-eggs',
        1700000022000,
      );

      expect(res.applied).toBe(true);
      expect(res.firestoreFields['players.plr_alice.eggs']).toEqual([
        {
          id: 'egg-corrupted',
          label: 'Uovo Rotto',
          totalDays: 5,
          daysRemaining: 3,
          createdAt: 0,
        },
        {
          id: 'egg-already-ready',
          label: 'Uovo Pronto',
          totalDays: 5,
          daysRemaining: 0,
          createdAt: 1700000000000,
        },
      ]);
    });

    it('persists players.${pid}.trainerSheet HP, Willpower, and status recovery on manual new-day tick', () => {
      const base = makeTestRoomDoc();
      const alice = base.players.plr_alice;
      const docWithSheet = makeTestRoomDoc({
        players: {
          ...base.players,
          plr_alice: {
            ...alice,
            trainerSheet: {
              vitality: 2,
              insight: 2,
              currentHp: 1,
              currentWill: 1,
              statuses: [{ id: 'poison', roundsElapsed: 2, treatmentSuccesses: 0 }],
            },
          },
        },
      });

      const res = applyManualNewDayTickInRoomDoc(
        docWithSheet,
        {
          targetPlayerIds: ['plr_alice'],
          options: {
            ...DEFAULT_MANUAL_NEW_DAY_OPTIONS,
            days: 2,
            applyLongRest: true,
          },
          speciesMap: {},
        },
        'patch-day-trainer-sheet',
        1700000025000,
      );

      expect(res.applied).toBe(true);
      const persistedSheet = res.firestoreFields['players.plr_alice.trainerSheet'] as
        | { currentHp?: number; currentWill?: number; statuses?: unknown[] }
        | undefined;
      expect(persistedSheet).toBeDefined();
      expect(persistedSheet?.currentHp).toBeGreaterThan(1);
      expect(persistedSheet?.currentWill).toBeGreaterThan(1);
      expect(persistedSheet?.statuses).toEqual([
        { id: 'poison', roundsElapsed: 2, treatmentSuccesses: 0 },
      ]);
      expect(Object.values(persistedSheet ?? {}).every((v) => v !== undefined)).toBe(true);

      const fullRes = applyManualNewDayTickInRoomDoc(
        docWithSheet,
        {
          targetPlayerIds: ['plr_alice'],
          options: {
            ...DEFAULT_MANUAL_NEW_DAY_OPTIONS,
            days: 1,
            applyLongRest: true,
            masterFullRecovery: true,
          },
          speciesMap: {},
        },
        'patch-day-trainer-sheet-full',
        1700000026000,
      );
      expect(fullRes.applied).toBe(true);
      const fullSheet = fullRes.firestoreFields['players.plr_alice.trainerSheet'] as
        | { currentHp?: number; currentWill?: number; statuses?: unknown[] }
        | undefined;
      expect(fullSheet?.statuses).toEqual([]);
    });
  });

  describe('egg creation and adjustment bounds in roomDocs', () => {
    it('applyAddEggInRoomDoc and applyAddEggToPlayersInRoomDoc sanitize malformed totalDays inputs', () => {
      const doc = makeTestRoomDoc();

      const single = applyAddEggInRoomDoc(
        doc,
        'plr_alice',
        { label: 'Uovo NaN', totalDays: Number.NaN },
        'patch-egg-1',
        1700000030000,
      );
      expect(single.ok).toBe(true);
      expect(single.egg?.totalDays).toBe(5);
      expect(single.egg?.daysRemaining).toBe(5);

      const multi = applyAddEggToPlayersInRoomDoc(
        doc,
        ['plr_alice'],
        { label: 'Uovo Cap', totalDays: 500 },
        'patch-egg-2',
        1700000031000,
      );
      expect(multi.ok).toBe(true);
      expect(multi.addedEggsByPlayerId.plr_alice.totalDays).toBe(99);
      expect(multi.addedEggsByPlayerId.plr_alice.daysRemaining).toBe(99);
    });

    it('applyAdjustEggDaysInRoomDoc sanitizes existing NaN counters and caps at 99 days', () => {
      const base = makeTestRoomDoc();
      const alice = base.players.plr_alice;
      const doc = makeTestRoomDoc({
        players: {
          ...base.players,
          plr_alice: {
            ...alice,
            eggs: [
              {
                id: 'egg-nan',
                label: 'Uovo NaN',
                totalDays: Number.NaN,
                daysRemaining: Number.NaN,
                createdAt: Number.NaN,
              },
              {
                id: 'egg-high',
                label: 'Uovo Lungo',
                totalDays: 80,
                daysRemaining: 80,
                createdAt: 1700000000000,
              },
            ],
          },
        },
      });

      const healed = applyAdjustEggDaysInRoomDoc(
        doc,
        'plr_alice',
        'egg-nan',
        -2,
        'patch-adj-1',
        1700000032000,
      );
      expect(healed.ok).toBe(true);
      expect(healed.egg).toEqual({
        id: 'egg-nan',
        label: 'Uovo NaN',
        totalDays: 5,
        daysRemaining: 3,
        createdAt: 0,
      });

      const capped = applyAdjustEggDaysInRoomDoc(
        doc,
        'plr_alice',
        'egg-high',
        50,
        'patch-adj-2',
        1700000033000,
      );
      expect(capped.ok).toBe(true);
      expect(capped.egg?.daysRemaining).toBe(99);
      expect(capped.egg?.totalDays).toBe(99);
    });
  });
});
