import { describe, expect, it } from 'vitest';
import pokedexData from '../../../public/data/pokedex.json';
import { MAX_MANUAL_NEW_DAY_DAYS } from '../../engine/outOfCombat';
import { DEFAULT_MANUAL_NEW_DAY_OPTIONS, type ArenaState, type ItemData, type PokemonSpecies } from '../../types';
import { makeTestPokemon, makeTestRoomDoc } from '../firestoreTestHarness';
import {
  ROOM_NEW_DAY_REPORT_BOUNDS,
  applyAddEggInRoomDoc,
  applyAddEggToPlayersInRoomDoc,
  applyAdjustEggDaysInRoomDoc,
  applyAdvanceExtendedCheckRoundInRoomDoc,
  applyAwardBadgeInRoomDoc,
  applyAwardBadgeToPlayersInRoomDoc,
  applyAwardRibbonInRoomDoc,
  applyAwardRibbonToPlayersInRoomDoc,
  applyCampaignJournalInRoomDoc,
  applyCloseExtendedCheckInRoomDoc,
  applyEvolutionInRoomDoc,
  applyHatchEggInRoomDoc,
  applyManualNewDayTickInRoomDoc,
  applyStartExtendedCheckInRoomDoc,
} from './progression';
import { PLAYER_BOUNDS } from './shared';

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

    it('clamps days > 365, caps Honey Gather money at 999,999,999, and enforces 300-key inventory limit on Pickup', () => {
      const base = makeTestRoomDoc();
      const alice = base.players.plr_alice;
      const fullInventory: Record<string, number> = { pozione: 2 };
      for (let i = 1; i < PLAYER_BOUNDS.inventory; i++) {
        fullInventory[`bag-slot-${i}`] = 1;
      }

      const honeyMon = {
        ...makeTestPokemon('mon-honey', 'Combee'),
        abilityId: 'mielincetta',
      };
      const pickupMon = {
        ...makeTestPokemon('mon-pickup', 'Zigzagoon'),
        abilityId: 'raccolta',
      };

      const maxedDoc = makeTestRoomDoc({
        sceneClock: {
          day: 10,
          timeOfDay: 'day',
          environment: 'open',
          sceneCount: 1,
        },
        players: {
          ...base.players,
          plr_alice: {
            ...alice,
            money: PLAYER_BOUNDS.money,
            inventory: fullInventory,
            team: [honeyMon, pickupMon],
          },
        },
      });

      const itemsMap: Record<string, ItemData> = {
        pozione: {
          id: 'pozione',
          nameIt: 'Pozione',
          category: 'healing',
          price: 100,
          descriptionIt: 'Cura PS',
          effectIt: 'Cura PS',
        },
        'nuovo-loot': {
          id: 'nuovo-loot',
          nameIt: 'Nuovo Loot',
          category: 'care',
          price: 100,
          descriptionIt: 'Oggetto test',
          effectIt: 'Oggetto test',
        },
      };

      // Alternating: odd rolls pick index 0 ('pozione', existing), even rolls pick last ('nuovo-loot', new)
      const seq = [0.1, 0.0, 0.1, 0.99];
      let idx = 0;
      const rng = () => seq[idx++ % seq.length] ?? 0.1;

      const res = applyManualNewDayTickInRoomDoc(
        maxedDoc,
        {
          targetPlayerIds: ['plr_alice'],
          options: {
            ...DEFAULT_MANUAL_NEW_DAY_OPTIONS,
            days: 50_000,
            applyLongRest: false,
            rechargeKeyStone: false,
            advanceDaycare: false,
            healLethalDamage: false,
            consumeRations: false,
            advanceEggs: false,
            triggerHoneyGather: true,
            triggerRegenerator: false,
            triggerPickup: true,
          },
          speciesMap: { bulbasaur },
          itemsMap,
          rng,
        },
        'patch-day-maxed',
        1700000027000,
      );

      expect(res.applied).toBe(true);
      expect(res.report.daysAdvanced).toBe(MAX_MANUAL_NEW_DAY_DAYS);
      expect(res.nextSceneClock.day).toBe(10 + MAX_MANUAL_NEW_DAY_DAYS);
      expect(res.firestoreFields['players.plr_alice.money']).toBe(
        PLAYER_BOUNDS.money,
      );
      const nextInventory = res.firestoreFields[
        'players.plr_alice.inventory'
      ] as Record<string, number>;
      expect(Object.keys(nextInventory)).toHaveLength(PLAYER_BOUNDS.inventory);
      expect(nextInventory.pozione).toBeGreaterThan(2);
      expect(nextInventory['nuovo-loot']).toBeUndefined();
      expect(
        res.report.warningsIt.some((w) => w.includes('Mielincetta limitata')),
      ).toBe(true);
      expect(
        res.report.warningsIt.some(
          (w) => w.includes('zaino pieno') && w.includes('Nuovo Loot'),
        ),
      ).toBe(true);
      // Aggregated Pickup find for existing key only (one entry, summed quantity)
      expect(res.report.pickupFinds).toHaveLength(1);
      expect(res.report.pickupFinds[0]?.itemId).toBe('pozione');
      expect(res.report.pickupFinds[0]?.quantity).toBeGreaterThan(100);
    });

    it('bounds lastNewDayReport arrays, per-player trainerOutcomesByPlayer, and arena.combatLog text on 365-day multi-player ticks', () => {
      const base = makeTestRoomDoc();
      const players: typeof base.players = {};
      const targetPlayerIds: string[] = [];
      const itemsMap: Record<string, ItemData> = {};
      for (let i = 0; i < 45; i++) {
        itemsMap[`loot-${i}`] = {
          id: `loot-${i}`,
          nameIt: `Loot ${i}`,
          category: 'care',
          price: 100,
          descriptionIt: 'Test loot',
          effectIt: 'Test loot',
        };
      }

      for (let pIdx = 0; pIdx < 45; pIdx++) {
        const pid = `plr_extra_${pIdx}`;
        targetPlayerIds.push(pid);
        players[pid] = {
          ...base.players.plr_alice,
          playerId: pid,
          trainerName: `Allenatore Molto Lungo Numero ${pIdx} `.repeat(3).trim(),
          money: PLAYER_BOUNDS.money,
          inventory: {},
          team: [
            {
              ...makeTestPokemon(`mon-p-${pIdx}`, `PickupMon${pIdx}`),
              abilityId: 'raccolta',
            },
            {
              ...makeTestPokemon(`mon-h-${pIdx}`, `HoneyMon${pIdx}`),
              abilityId: 'mielincetta',
            },
          ],
        };
      }

      const bigDoc = makeTestRoomDoc({ players });
      let step = 0;
      const rng = () => {
        // First call of pair (< 0.5 => triggers), second call cycles across 45 items
        const isTrigger = step % 2 === 0;
        const itemRoll = (Math.floor(step / 2) % 45) / 45;
        step += 1;
        return isTrigger ? 0.1 : itemRoll;
      };

      const res = applyManualNewDayTickInRoomDoc(
        bigDoc,
        {
          targetPlayerIds,
          options: {
            ...DEFAULT_MANUAL_NEW_DAY_OPTIONS,
            days: MAX_MANUAL_NEW_DAY_DAYS,
            applyLongRest: false,
            rechargeKeyStone: false,
            advanceDaycare: false,
            healLethalDamage: false,
            consumeRations: false,
            advanceEggs: false,
            triggerHoneyGather: true,
            triggerRegenerator: false,
            triggerPickup: true,
          },
          speciesMap: { bulbasaur },
          itemsMap,
          rng,
        },
        'patch-day-compact',
        1700000028000,
      );

      expect(res.applied).toBe(true);
      expect(res.report.summaryLinesIt.length).toBeLessThanOrEqual(
        ROOM_NEW_DAY_REPORT_BOUNDS.maxSummaryLines,
      );
      expect(
        res.report.summaryLinesIt.every(
          (l) => l.length <= ROOM_NEW_DAY_REPORT_BOUNDS.maxSummaryLineLength,
        ),
      ).toBe(true);
      expect(res.report.warningsIt.length).toBeLessThanOrEqual(
        ROOM_NEW_DAY_REPORT_BOUNDS.maxWarnings,
      );
      expect(res.report.pickupFinds.length).toBeLessThanOrEqual(
        ROOM_NEW_DAY_REPORT_BOUNDS.maxPickupFinds,
      );

      const firstOutcome = res.report.trainerOutcomesByPlayer?.plr_extra_0;
      expect(firstOutcome).toBeDefined();
      expect(firstOutcome?.pickupFinds.length).toBeLessThanOrEqual(
        ROOM_NEW_DAY_REPORT_BOUNDS.maxOutcomePickupFinds,
      );
      expect(firstOutcome?.warningsIt.length).toBeLessThanOrEqual(
        ROOM_NEW_DAY_REPORT_BOUNDS.maxOutcomeWarnings,
      );

      const persistedReport = res.firestoreFields.lastNewDayReport;
      expect(persistedReport).toEqual(res.report);

      const nextArena = res.firestoreFields.arena as ArenaState;
      const latestLog = nextArena.combatLog?.[0];
      expect(latestLog).toBeDefined();
      expect(latestLog?.text.length).toBeLessThanOrEqual(
        ROOM_NEW_DAY_REPORT_BOUNDS.maxCombatLogTextLength,
      );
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

  describe('PLAYER_BOUNDS enforcement in progression helpers', () => {
    it('enforces 100-badge cap in applyAwardBadgeInRoomDoc and applyAwardBadgeToPlayersInRoomDoc', () => {
      const base = makeTestRoomDoc();
      const fullBadgeList = Array.from({ length: PLAYER_BOUNDS.badgeList }, (_, i) => ({
        id: `badge-${i}`,
        name: `Medaglia ${i}`,
      }));
      const doc = makeTestRoomDoc({
        players: {
          ...base.players,
          plr_alice: {
            ...base.players.plr_alice,
            badges: PLAYER_BOUNDS.badges,
            badgeList: fullBadgeList,
          },
          plr_bob: {
            ...base.players.plr_bob,
            badges: 2,
            badgeList: [
              { id: 'badge-0', name: 'Medaglia 0' },
              { id: 'badge-1', name: 'Medaglia 1' },
            ],
          },
        },
      });

      const singleRejected = applyAwardBadgeInRoomDoc(
        doc,
        'plr_alice',
        'Medaglia Extra',
        'patch-b-cap',
        1700000040000,
      );
      expect(singleRejected.ok).toBe(false);
      expect(singleRejected.added).toBe(false);
      expect(singleRejected.totalBadges).toBe(PLAYER_BOUNDS.badges);
      expect(singleRejected.reason).toBeTruthy();
      expect(singleRejected.firestoreFields).toBeUndefined();

      // Batch skips capped Alice and still awards uncapped Bob
      const batch = applyAwardBadgeToPlayersInRoomDoc(
        doc,
        ['plr_alice', 'plr_bob'],
        'Medaglia Extra',
        'patch-b-batch',
        1700000040001,
      );
      expect(batch.ok).toBe(true);
      expect(batch.addedPlayerIds).toEqual(['plr_bob']);
      expect(batch.firestoreFields['players.plr_alice.badges']).toBeUndefined();
      expect(batch.firestoreFields['players.plr_alice.badgeList']).toBeUndefined();
      expect(batch.firestoreFields['players.plr_bob.badges']).toBe(3);

      // Batch targeting only capped Alice produces no Firestore writes
      const allCappedBatch = applyAwardBadgeToPlayersInRoomDoc(
        doc,
        ['plr_alice'],
        'Medaglia Extra',
        'patch-b-allcap',
        1700000040002,
      );
      expect(allCappedBatch.addedPlayerIds).toEqual([]);
      expect(allCappedBatch.firestoreFields).toEqual({});
    });

    it('enforces 100-ribbon cap in applyAwardRibbonInRoomDoc and applyAwardRibbonToPlayersInRoomDoc', () => {
      const base = makeTestRoomDoc();
      const fullRibbons = Array.from(
        { length: PLAYER_BOUNDS.ribbons },
        (_, i) => `Fiocco ${i}`,
      );
      const doc = makeTestRoomDoc({
        players: {
          ...base.players,
          plr_alice: {
            ...base.players.plr_alice,
            ribbons: fullRibbons,
          },
          plr_bob: {
            ...base.players.plr_bob,
            ribbons: ['Fiocco 0'],
          },
        },
      });

      const singleRejected = applyAwardRibbonInRoomDoc(
        doc,
        'plr_alice',
        'Fiocco Extra',
        'patch-r-cap',
        1700000041000,
      );
      expect(singleRejected.ok).toBe(false);
      expect(singleRejected.added).toBe(false);
      expect(singleRejected.totalRibbons).toBe(PLAYER_BOUNDS.ribbons);
      expect(singleRejected.reason).toBeTruthy();
      expect(singleRejected.firestoreFields).toBeUndefined();

      const batch = applyAwardRibbonToPlayersInRoomDoc(
        doc,
        ['plr_alice', 'plr_bob'],
        'Fiocco Extra',
        'patch-r-batch',
        1700000041001,
      );
      expect(batch.ok).toBe(true);
      expect(batch.addedPlayerIds).toEqual(['plr_bob']);
      expect(batch.firestoreFields['players.plr_alice.ribbons']).toBeUndefined();
      expect(batch.firestoreFields['players.plr_bob.ribbons']).toEqual([
        'Fiocco 0',
        'Fiocco Extra',
      ]);
    });

    it('enforces 60-egg cap in applyAddEggInRoomDoc and applyAddEggToPlayersInRoomDoc', () => {
      const base = makeTestRoomDoc();
      const fullEggs = Array.from({ length: PLAYER_BOUNDS.eggs }, (_, i) => ({
        id: `egg-${i}`,
        label: `Uovo ${i}`,
        totalDays: 5,
        daysRemaining: 3,
        createdAt: 1700000000000 + i,
      }));
      const doc = makeTestRoomDoc({
        players: {
          ...base.players,
          plr_alice: {
            ...base.players.plr_alice,
            eggs: fullEggs,
          },
          plr_bob: {
            ...base.players.plr_bob,
            eggs: [],
          },
        },
      });

      const singleRejected = applyAddEggInRoomDoc(
        doc,
        'plr_alice',
        { label: 'Uovo Extra', totalDays: 5 },
        'patch-egg-cap',
        1700000042000,
      );
      expect(singleRejected.ok).toBe(false);
      expect(singleRejected.reason).toContain('60');
      expect(singleRejected.firestoreFields).toBeUndefined();

      // Batch targeting only capped player fails with cap reason and no writes
      const allCapped = applyAddEggToPlayersInRoomDoc(
        doc,
        ['plr_alice'],
        { label: 'Uovo Extra', totalDays: 5 },
        'patch-egg-allcap',
        1700000042001,
      );
      expect(allCapped.ok).toBe(false);
      expect(allCapped.addedPlayerIds).toEqual([]);
      expect(allCapped.cappedPlayerIds).toEqual(['plr_alice']);
      expect(allCapped.reason).toContain('60');
      expect(allCapped.firestoreFields).toEqual({});

      // Batch with one capped and one uncapped player skips capped and adds to uncapped
      const partial = applyAddEggToPlayersInRoomDoc(
        doc,
        ['plr_alice', 'plr_bob'],
        { label: 'Uovo Extra', totalDays: 5 },
        'patch-egg-partial',
        1700000042002,
      );
      expect(partial.ok).toBe(true);
      expect(partial.addedPlayerIds).toEqual(['plr_bob']);
      expect(partial.cappedPlayerIds).toEqual(['plr_alice']);
      expect(partial.firestoreFields['players.plr_alice.eggs']).toBeUndefined();
      expect(
        (partial.firestoreFields['players.plr_bob.eggs'] as unknown[]).length,
      ).toBe(1);
    });

    it('rejects applyHatchEggInRoomDoc when team and PC Box are both full', () => {
      const base = makeTestRoomDoc();
      const fullTeam = Array.from({ length: 6 }, (_, i) =>
        makeTestPokemon(`team-${i}`, `Team${i}`),
      );
      const fullPcBox = Array.from({ length: PLAYER_BOUNDS.pcBox }, (_, i) =>
        makeTestPokemon(`pc-${i}`, `Pc${i}`),
      );
      const doc = makeTestRoomDoc({
        players: {
          ...base.players,
          plr_alice: {
            ...base.players.plr_alice,
            team: fullTeam,
            pcBox: fullPcBox,
            eggs: [
              {
                id: 'egg-ready',
                speciesId: 'bulbasaur',
                label: 'Uovo Pronto',
                totalDays: 5,
                daysRemaining: 0,
                createdAt: 1700000000000,
              },
            ],
          },
        },
      });

      const hatched = applyHatchEggInRoomDoc(
        doc,
        'plr_alice',
        'egg-ready',
        bulbasaur,
        {},
        'patch-hatch-cap',
        1700000043000,
      );
      expect(hatched.ok).toBe(false);
      expect(hatched.reason).toBeTruthy();
      expect(hatched.firestoreFields).toBeUndefined();
    });
  });
});
