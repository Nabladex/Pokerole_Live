import { describe, expect, it } from 'vitest';
import { makeTestPokemon, makeTestRoomDoc } from '../firestoreTestHarness';
import {
  applyContestStateInRoomDoc,
  applyMasterUpdatePlayerTrainerInRoomDoc,
  NPC_ROSTER_BOUNDS,
  normalizeArenaState,
  normalizeCampaignJournalState,
  normalizeContestState,
  normalizeExtendedCheckState,
  normalizeLiveBattleState,
  normalizeManualNewDayReport,
  normalizePcBox,
  normalizePendingEntryAbility,
  normalizeRoomDocument,
  syncPokemonsAcrossRoomDoc,
  type RoomDocument,
} from './index';
import type { ContestState } from '../../types';
import {
  MAX_NPC_NOTES_LENGTH,
  normalizeNpcRoster,
  normalizeNpcTrainer,
  normalizePokemonInstance,
  normalizeRoomManualNewDayReport,
  normalizeStringIdArray,
  normalizeTurnEntry,
  normalizeTurnTracker,
  resolvePokemonMaxWillBound,
  sanitizeStatuses,
} from './normalize';
import {
  MAX_COMBAT_ACTIONS,
  MAX_COMBAT_ROUND,
  MAX_CONTEST_APPEAL_DICE_POOL,
  MAX_CONTEST_CROWD_BONUS,
  MAX_CONTEST_CROWD_HYPE,
  MAX_CONTEST_JAM_APPLIED,
  MAX_CONTEST_PERFORM_SKILL,
  MAX_CONTEST_ROUNDS,
  MAX_CONTEST_SCORE,
  MAX_CONTEST_SOCIAL_STAT,
  MAX_INITIATIVE_VALUE,
  MIN_INITIATIVE_VALUE,
} from './numericGuards';
import { normalizeRoomDocument as normalizeRoomDocumentDirect } from './normalizeRoomDocument';
import normalizeSource from './normalize.ts?raw';
import appSource from '../../App.tsx?raw';
import navbarSource from '../../components/Navbar.tsx?raw';
import welcomeSource from '../../components/WelcomeRoleScreen.tsx?raw';
import useGameStoreSource from '../../store/useGameStore.ts?raw';
import useRoomStoreSource from '../../store/useRoomStore.ts?raw';

describe('roomHelpers state normalizers', () => {
  describe('normalizeExtendedCheckState', () => {
    it('returns null for null, undefined, or non-object inputs', () => {
      expect(normalizeExtendedCheckState(null)).toBeNull();
      expect(normalizeExtendedCheckState(undefined)).toBeNull();
      expect(normalizeExtendedCheckState('invalid')).toBeNull();
      expect(normalizeExtendedCheckState(123)).toBeNull();
      expect(normalizeExtendedCheckState([])).toBeNull();
    });

    it('defaults missing or invalid contributions and fields safely', () => {
      const normalized = normalizeExtendedCheckState({
        id: 'ec-1',
        title: 'Scalata Monte Corona',
        targetSuccesses: 0,
        currentSuccesses: -3,
        currentRound: NaN,
        status: 'unknown',
        contributions: null,
      });

      expect(normalized).not.toBeNull();
      expect(normalized?.id).toBe('ec-1');
      expect(normalized?.title).toBe('Scalata Monte Corona');
      expect(normalized?.targetSuccesses).toBe(1);
      expect(normalized?.currentSuccesses).toBe(0);
      expect(normalized?.currentRound).toBe(1);
      expect(normalized?.status).toBe('active');
      expect(normalized?.contributions).toEqual([]);
    });

    it('preserves valid extended check state and filters malformed contribution entries', () => {
      const normalized = normalizeExtendedCheckState({
        id: 'ec-2',
        title: 'Ricerca nella foresta',
        description: 'Trova il passaggio segreto',
        suggestedAttribute: 'insight',
        suggestedSkill: 'alert',
        targetSuccesses: 6,
        currentSuccesses: 3,
        maxRounds: 4,
        currentRound: 2,
        status: 'active',
        createdAt: 1700000000000,
        contributions: [
          null,
          'bad',
          {
            id: 'c-1',
            playerId: 'p-1',
            playerName: 'Ash',
            actorName: 'Pikachu',
            successes: 3,
            diceRolled: 5,
            round: 1,
            note: 'Ottimo tiro',
            timestamp: 1700000001000,
          },
        ],
      });

      expect(normalized).toEqual({
        id: 'ec-2',
        title: 'Ricerca nella foresta',
        description: 'Trova il passaggio segreto',
        suggestedAttribute: 'insight',
        suggestedSkill: 'alert',
        targetSuccesses: 6,
        currentSuccesses: 3,
        maxRounds: 4,
        currentRound: 2,
        status: 'active',
        createdAt: 1700000000000,
        contributions: [
          {
            id: 'c-1',
            playerId: 'p-1',
            playerName: 'Ash',
            actorName: 'Pikachu',
            successes: 3,
            diceRolled: 5,
            round: 1,
            note: 'Ottimo tiro',
            timestamp: 1700000001000,
          },
        ],
      });
    });
  });

  describe('normalizeContestState', () => {
    it('returns null for non-plain objects', () => {
      expect(normalizeContestState(null)).toBeNull();
      expect(normalizeContestState(undefined)).toBeNull();
      expect(normalizeContestState('bad')).toBeNull();
    });

    it('normalizes missing participants and appeals arrays and invalid category/phase', () => {
      const normalized = normalizeContestState({
        id: 'contest-1',
        title: 'Gara di Bellezza',
        category: 'invalid-cat',
        phase: 'invalid-phase',
        participants: undefined,
        appeals: 'not-an-array',
      });

      expect(normalized).not.toBeNull();
      expect(normalized?.category).toBe('cool');
      expect(normalized?.phase).toBe('setup');
      expect(normalized?.participants).toEqual([]);
      expect(normalized?.appeals).toEqual([]);
    });

    it('normalizes participant socialStats and filters invalid entries', () => {
      const normalized = normalizeContestState({
        id: 'contest-2',
        title: 'Super Gara',
        category: 'beauty',
        rank: 'ace',
        phase: 'appeal',
        currentRound: 2,
        maxRounds: 3,
        crowdHype: 2,
        activeTurnIndex: 0,
        updatedAt: 1700000005000,
        participants: [
          null,
          {
            id: 'part-1',
            refId: 'p-1:poke-1',
            name: 'Milotic',
            speciesId: 'milotic',
            ownerName: 'Lucinda',
            socialStats: { beauty: 5 },
            performSkill: 3,
            introScore: 4,
            appealScore: 6,
            totalScore: 10,
          },
        ],
        appeals: [
          42,
          {
            id: 'app-1',
            round: 1,
            participantId: 'part-1',
            moveId: 'ice-beam',
            moveName: 'Geloraggio',
            moveCategory: 'beauty',
            dicePool: 8,
            successes: 4,
            jamApplied: 0,
            hypeBefore: 1,
            hypeAfter: 2,
            crowdBonus: 1,
            repeatPenalty: false,
            totalPoints: 5,
            noteIt: 'Esibizione brillante',
          },
        ],
      });

      expect(normalized?.participants).toHaveLength(1);
      expect(normalized?.participants[0].socialStats).toEqual({
        tough: 1,
        cool: 1,
        beauty: 5,
        cute: 1,
        clever: 1,
      });
      expect(normalized?.appeals).toHaveLength(1);
      expect(normalized?.appeals[0].moveName).toBe('Geloraggio');
    });
  });

  describe('normalizeManualNewDayReport', () => {
    it('returns null for non-plain objects', () => {
      expect(normalizeManualNewDayReport(null)).toBeNull();
      expect(normalizeManualNewDayReport(undefined)).toBeNull();
      expect(normalizeManualNewDayReport('invalid')).toBeNull();
    });

    it('normalizes missing arrays, maps, and trainerOutcome safely', () => {
      const normalized = normalizeManualNewDayReport({
        daysAdvanced: 2,
        summaryLinesIt: ['Riposo completato', 999],
        readyToHatchEggIds: null,
        pickupFinds: [null, { pokemonId: 'p1', pokemonName: 'Meowth', itemId: 'potion', quantity: 2 }],
        daycarePaByPokemonId: { p1: 1, bad: 'nope' },
        warningsIt: undefined,
        trainerOutcome: null,
      });

      expect(normalized).not.toBeNull();
      expect(normalized?.daysAdvanced).toBe(2);
      expect(normalized?.summaryLinesIt).toEqual(['Riposo completato']);
      expect(normalized?.readyToHatchEggIds).toEqual([]);
      expect(normalized?.pickupFinds).toEqual([
        { pokemonId: 'p1', pokemonName: 'Meowth', itemId: 'potion', quantity: 2 },
      ]);
      expect(normalized?.daycarePaByPokemonId).toEqual({ p1: 1 });
      expect(normalized?.warningsIt).toEqual([]);
      expect(normalized?.trainerOutcome.trainerName).toBe('');
      expect(normalized?.trainerOutcome.warningsIt).toEqual([]);
      expect(normalized?.trainerOutcome.pickupFinds).toEqual([]);
    });

    it('preserves trainerOutcomesByPlayer in normalizeRoomDocument', () => {
      const normalizedDoc = normalizeRoomDocument({
        roomCode: 'ABC123',
        hostId: 'host-1',
        createdAt: 1000,
        updatedAt: 2000,
        defenseMode: 'videogame',
        weather: 'none',
        players: {},
        wildRoster: [],
        lastNewDayReport: {
          daysAdvanced: 1,
          summaryLinesIt: ['Nuovo giorno'],
          trainerOutcomesByPlayer: {
            'p-1': {
              trainerName: 'Ash',
              restApplied: true,
              warningsIt: null,
            },
          },
        },
      } as unknown as RoomDocument);

      expect(normalizedDoc.lastNewDayReport).not.toBeNull();
      expect(
        normalizedDoc.lastNewDayReport?.trainerOutcomesByPlayer?.['p-1']
          ?.trainerName,
      ).toBe('Ash');
      expect(
        normalizedDoc.lastNewDayReport?.trainerOutcomesByPlayer?.['p-1']
          ?.warningsIt,
      ).toEqual([]);
    });
  });

  describe('normalizeRoomManualNewDayReport', () => {
    it('returns null for null, undefined, or non-plain-object inputs', () => {
      expect(normalizeRoomManualNewDayReport(null)).toBeNull();
      expect(normalizeRoomManualNewDayReport(undefined)).toBeNull();
      expect(normalizeRoomManualNewDayReport('bad')).toBeNull();
      expect(normalizeRoomManualNewDayReport(42)).toBeNull();
      expect(normalizeRoomManualNewDayReport([])).toBeNull();
    });

    it('omits trainerOutcomesByPlayer when missing or not a plain object', () => {
      const missing = normalizeRoomManualNewDayReport({
        daysAdvanced: 1,
        summaryLinesIt: ['Nuovo giorno'],
      });
      expect(missing).not.toBeNull();
      expect('trainerOutcomesByPlayer' in (missing ?? {})).toBe(false);

      const wrongType = normalizeRoomManualNewDayReport({
        daysAdvanced: 1,
        trainerOutcomesByPlayer: ['not-a-map'],
      });
      expect(wrongType).not.toBeNull();
      expect('trainerOutcomesByPlayer' in (wrongType ?? {})).toBe(false);
    });

    it('clamps malformed counters, sanitizes arrays, strips extra keys, and drops invalid or dangerous trainerOutcomesByPlayer entries', () => {
      const raw = JSON.parse(`{
        "daysAdvanced": -3,
        "summaryLinesIt": ["Giorno 2", 123, null],
        "readyToHatchEggIds": "not-an-array",
        "pickupFinds": [
          null,
          "bad",
          {
            "pokemonId": "pk-1",
            "pokemonName": "Meowth",
            "itemId": "potion",
            "quantity": -5,
            "injected": true
          }
        ],
        "honeyGatherPokedollars": "not-a-number",
        "daycarePaByPokemonId": {
          "pk-1": 2,
          "bad": "nope",
          "__proto__": 99,
          "constructor": 77
        },
        "rationsConsumed": 3.9,
        "healLocksClearedCount": -2,
        "warningsIt": ["Avviso", false],
        "extraKey": "should-be-dropped",
        "trainerOutcome": {
          "trainerName": "Ash",
          "restApplied": 1,
          "rationsConsumed": -4,
          "lethalHealedCount": 2.8,
          "honeyGatherPokedollars": "bad",
          "pickupFinds": "not-an-array",
          "warningsIt": ["OK", 42],
          "extraOutcomeKey": "dropped"
        },
        "trainerOutcomesByPlayer": {
          "p-1": {
            "trainerName": "Misty",
            "restApplied": true,
            "keyStoneRecharged": false,
            "rationsConsumed": -1,
            "lethalHealedCount": 1.7,
            "honeyGatherPokedollars": 50.9,
            "pickupFinds": [
              {
                "pokemonId": "pk-2",
                "pokemonName": "Psyduck",
                "itemId": "oran-berry",
                "quantity": 2.4
              }
            ],
            "daycarePaByPokemonId": { "pk-2": 1, "prototype": 5 },
            "readyToHatchEggIds": ["egg-1", 99],
            "regeneratorHealedByPokemonId": { "pk-2": 3, "__proto__": 8 },
            "healLocksClearedCount": 2.2,
            "warningsIt": ["Attenzione", null],
            "unexpectedField": "strip-me"
          },
          "p-bad-null": null,
          "p-bad-array": [],
          "p-bad-primitive": "invalid",
          "   ": { "trainerName": "BlankKey" },
          "__proto__": { "trainerName": "PollutedProto" },
          "constructor": { "trainerName": "PollutedCtor" },
          "prototype": { "trainerName": "PollutedPrototype" }
        }
      }`);

      const normalized = normalizeRoomManualNewDayReport(raw);
      expect(normalized).not.toBeNull();
      expect(normalized).toEqual({
        daysAdvanced: 0,
        summaryLinesIt: ['Giorno 2'],
        readyToHatchEggIds: [],
        pickupFinds: [
          {
            pokemonId: 'pk-1',
            pokemonName: 'Meowth',
            itemId: 'potion',
            quantity: 0,
          },
        ],
        honeyGatherPokedollars: 0,
        daycarePaByPokemonId: { 'pk-1': 2 },
        rationsConsumed: 3,
        healLocksClearedCount: 0,
        warningsIt: ['Avviso'],
        trainerOutcome: {
          trainerName: 'Ash',
          restApplied: true,
          keyStoneRecharged: false,
          rationsConsumed: 0,
          lethalHealedCount: 2,
          honeyGatherPokedollars: 0,
          pickupFinds: [],
          daycarePaByPokemonId: {},
          readyToHatchEggIds: [],
          regeneratorHealedByPokemonId: {},
          warningsIt: ['OK'],
        },
        trainerOutcomesByPlayer: {
          'p-1': {
            trainerName: 'Misty',
            restApplied: true,
            keyStoneRecharged: false,
            rationsConsumed: 0,
            lethalHealedCount: 1,
            honeyGatherPokedollars: 50,
            pickupFinds: [
              {
                pokemonId: 'pk-2',
                pokemonName: 'Psyduck',
                itemId: 'oran-berry',
                quantity: 2,
              },
            ],
            daycarePaByPokemonId: { 'pk-2': 1 },
            readyToHatchEggIds: ['egg-1'],
            regeneratorHealedByPokemonId: { 'pk-2': 3 },
            healLocksClearedCount: 2,
            warningsIt: ['Attenzione'],
          },
        },
      });
      expect(
        Object.prototype.hasOwnProperty.call(
          normalized?.trainerOutcomesByPlayer ?? {},
          '__proto__',
        ),
      ).toBe(false);
      expect(
        Object.prototype.hasOwnProperty.call(
          normalized?.trainerOutcomesByPlayer ?? {},
          'constructor',
        ),
      ).toBe(false);
      expect(
        Object.prototype.hasOwnProperty.call(
          normalized?.trainerOutcomesByPlayer ?? {},
          'prototype',
        ),
      ).toBe(false);
      expect('extraKey' in (normalized ?? {})).toBe(false);
    });
  });

  describe('normalizeArenaState finite-integer guards', () => {
    it('clamps NaN, Infinity, -Infinity, zero, and negative round/action numbers to 1', () => {
      for (const bad of [NaN, Infinity, -Infinity, 0, -3]) {
        const arena = normalizeArenaState({
          round: bad,
          attackerActionNumber: bad,
          defenderActionNumber: bad,
        });
        expect(arena.round).toBe(1);
        expect(arena.attackerActionNumber).toBe(1);
        expect(arena.defenderActionNumber).toBe(1);
      }

      const floored = normalizeArenaState({
        round: 4.9,
        attackerActionNumber: 2.7,
        defenderActionNumber: 3.1,
      });
      expect(floored.round).toBe(4);
      expect(floored.attackerActionNumber).toBe(2);
      expect(floored.defenderActionNumber).toBe(3);
    });
  });

  describe('normalizeLiveBattleState', () => {
    it('replaces malformed nested fields with safe defaults instead of spreading unchecked properties', () => {
      const normalized = normalizeLiveBattleState({
        selectedMoveId: 123 as unknown as string,
        ballId: '   ' as unknown as 'poke-ball',
        holdBackHalf: 'yes' as unknown as boolean,
        useSheerForce: 'nope' as unknown as boolean,
        shieldActive: 1 as unknown as boolean,
        extraDice: NaN,
        sceneIgnoredPain: 'bad' as unknown as Record<string, number>,
        attackerInit: 'not-an-object' as unknown as null,
        defenderInit: [] as unknown as null,
        accuracyResult: 42 as unknown as null,
        reactionResult: true as unknown as null,
        damageResult: 'bad' as unknown as null,
        throwRollResult: [] as unknown as null,
        captureResult: 'bad' as unknown as null,
        manualTargetIds: ['p1:a', 42, null] as unknown as string[],
        useZMoveNext: 'nope' as unknown as boolean,
        lastActorName: 999 as unknown as string,
        updatedAt: Infinity,
      });

      expect(normalized.selectedMoveId).toBe('');
      expect(normalized.ballId).toBe('poke-ball');
      expect(normalized.holdBackHalf).toBe(false);
      expect(normalized.useSheerForce).toBe(true);
      expect(normalized.shieldActive).toBe(false);
      expect(normalized.extraDice).toBe(0);
      expect(normalized.sceneIgnoredPain).toEqual({});
      expect(normalized.attackerInit).toBeNull();
      expect(normalized.defenderInit).toBeNull();
      expect(normalized.accuracyResult).toBeNull();
      expect(normalized.reactionResult).toBeNull();
      expect(normalized.damageResult).toBeNull();
      expect(normalized.throwRollResult).toBeNull();
      expect(normalized.captureResult).toBeNull();
      expect(normalized.manualTargetIds).toEqual(['p1:a']);
      expect('useZMoveNext' in normalized).toBe(false);
      expect(normalized.lastActorName).toBeNull();
      expect(normalized.updatedAt).toBe(0);
    });

    it('preserves valid nested fields and filters non-finite sceneIgnoredPain entries', () => {
      const normalized = normalizeLiveBattleState({
        selectedMoveId: 'tackle',
        ballId: 'ultra-ball',
        holdBackHalf: true,
        useSheerForce: false,
        shieldActive: true,
        extraDice: 2.9,
        sceneIgnoredPain: { 'p1:a': 1, bad: NaN },
        damageApplied: true,
        effectsApplied: true,
        useZMoveNext: true,
        lastActorName: 'Ash',
        updatedAt: 1700000000000,
      });

      expect(normalized.selectedMoveId).toBe('tackle');
      expect(normalized.ballId).toBe('ultra-ball');
      expect(normalized.holdBackHalf).toBe(true);
      expect(normalized.useSheerForce).toBe(false);
      expect(normalized.shieldActive).toBe(true);
      expect(normalized.extraDice).toBe(2);
      expect(normalized.sceneIgnoredPain).toEqual({ 'p1:a': 1 });
      expect(normalized.hitResolved).toBe(true);
      expect(normalized.useZMoveNext).toBe(true);
      expect(normalized.lastActorName).toBe('Ash');
      expect(normalized.updatedAt).toBe(1700000000000);
    });
  });

  describe('additional normalize.ts exported helpers', () => {
    it('normalizePendingEntryAbility validates required fields and sanitizes optional values', () => {
      expect(normalizePendingEntryAbility(null)).toBeNull();
      expect(normalizePendingEntryAbility({ id: 'a' })).toBeNull();

      const valid = normalizePendingEntryAbility({
        id: 'ea-1',
        combatantRefId: 'p1:pika',
        pokemonId: 'pika',
        pokemonName: 'Pikachu',
        side: 'attacker',
        abilityId: 'drizzle',
        abilityNameIt: 'Piovischio',
        effectKind: 'weather',
        summaryIt: 'Pioggia',
        weather: 'rain',
        weatherRounds: 4.7,
        targetRefIds: [' wild:w1 ', '', 'wild:w1'],
      });
      expect(valid?.weather).toBe('rain');
      expect(valid?.weatherRounds).toBe(4);
      expect(valid?.targetRefIds).toEqual(['wild:w1']);
    });

    it('normalizeTurnEntry validates refId and sanitizes non-finite numbers', () => {
      expect(normalizeTurnEntry(null)).toBeNull();
      expect(normalizeTurnEntry({ refId: '   ' })).toBeNull();

      const entry = normalizeTurnEntry({
        refId: 'p1:pika',
        side: 'foes',
        baseInitiative: NaN,
        initiativeDie: Infinity,
        initiativeTotal: -Infinity,
        actionsUsed: -3,
        switchesUsedThisRound: NaN,
        entityKind: 'trainer',
        trainerId: 'p1',
      });
      expect(entry).toEqual({
        refId: 'p1:pika',
        displayName: 'p1:pika',
        side: 'foes',
        baseInitiative: 0,
        initiativeDie: 1,
        initiativeTotal: 1,
        actionsUsed: 0,
        switchesUsedThisRound: 0,
        turnCompleted: false,
        delayed: false,
        entityKind: 'trainer',
        trainerId: 'p1',
      });
    });

    it('normalizeStringIdArray trims, deduplicates, and filters non-strings', () => {
      expect(normalizeStringIdArray(null)).toEqual([]);
      expect(normalizeStringIdArray([' a ', 'b', 'a', '', 123, null])).toEqual(['a', 'b']);
    });

    it('normalizePcBox filters invalid entries and normalizes valid Pokemon', () => {
      expect(normalizePcBox('invalid')).toEqual([]);
      const pika = makeTestPokemon('box-1', 'Pikachu');
      const res = normalizePcBox([null, 'bad', pika]);
      expect(res).toHaveLength(1);
      expect(res[0].instanceId).toBe('box-1');
    });

    it('normalizeCampaignJournalState defaults malformed inputs and filters bad entries', () => {
      expect(normalizeCampaignJournalState(null).pinnedSummary).toBe('');
      const res = normalizeCampaignJournalState({
        pinnedSummary: 'Note',
        objectives: [null as never, { id: 'o1', text: 'Trova palestra', completed: false }],
        entries: [
          'bad' as never,
          { id: 'e1', title: 'Giorno 1', body: 'Inizio', category: 'recap', updatedAt: 100 },
        ],
        updatedAt: NaN,
      });
      expect(res.pinnedSummary).toBe('Note');
      expect(res.objectives).toHaveLength(1);
      expect(res.entries).toHaveLength(1);
      expect(res.updatedAt).toBe(0);
    });

    it('syncPokemonsAcrossRoomDoc syncs updated Pokemon across player teams, wildRoster, and npcRoster', () => {
      const playerPkmn = makeTestPokemon('p1-a', 'Pikachu', { currentHp: 6 });
      const wildPkmn = makeTestPokemon('w-1', 'Zubat', { currentHp: 4 });
      const doc = makeTestRoomDoc({
        players: {
          p1: {
            playerId: 'p1',
            trainerName: 'Ash',
            trainerRank: 'starter',
            role: 'player',
            team: [playerPkmn],
            joinedAt: 1000,
            updatedAt: 1000,
            lastPatchId: 'init',
          },
        },
        wildRoster: [wildPkmn],
        npcRoster: [
          {
            id: 'npc-1',
            name: 'Rocket',
            title: 'Recluta',
            rank: 'starter',
            team: [{ ...wildPkmn }],
          },
        ],
      });

      const emptySync = syncPokemonsAcrossRoomDoc(doc, [], 'patch-0', 2000);
      expect(emptySync.dirtyPlayerIds).toEqual([]);
      expect(emptySync.wildDirty).toBe(false);
      expect(emptySync.npcDirty).toBe(false);

      const synced = syncPokemonsAcrossRoomDoc(
        doc,
        [
          {
            ownerKind: 'player',
            playerId: 'p1',
            pokemon: { ...playerPkmn, currentHp: 2 },
          },
          {
            ownerKind: 'wild_or_npc',
            pokemon: { ...wildPkmn, currentHp: 1 },
          },
        ],
        'patch-1',
        2000,
      );
      expect(synced.dirtyPlayerIds).toEqual(['p1']);
      expect(synced.wildDirty).toBe(true);
      expect(synced.npcDirty).toBe(true);
      expect(synced.players.p1.team[0].currentHp).toBe(2);
      expect(synced.wildRoster[0].currentHp).toBe(1);
      expect(synced.npcRoster[0].team[0].currentHp).toBe(1);
      expect(synced.firestoreFields['players.p1.lastPatchId']).toBe('patch-1');
    });

    it('syncPokemonsAcrossRoomDoc isolates colliding instanceIds across players, wildRoster, and npcRoster', () => {
      const attackerMon = makeTestPokemon('shared-mon-1', 'AttackerMon', {
        currentHp: 8,
      });
      const victimMon = makeTestPokemon('shared-mon-1', 'VictimPikachu', {
        currentHp: 10,
      });
      const wildMon = makeTestPokemon('shared-mon-1', 'WildBoss', {
        currentHp: 12,
        isWild: true,
      });
      const npcMon = makeTestPokemon('shared-mon-1', 'NpcAce', {
        currentHp: 14,
        isWild: true,
      });
      const doc = makeTestRoomDoc({
        players: {
          plr_attacker: {
            playerId: 'plr_attacker',
            trainerName: 'Attacker',
            trainerRank: 'starter',
            role: 'player',
            team: [attackerMon],
            joinedAt: 1000,
            updatedAt: 1000,
            lastPatchId: 'init',
          },
          plr_victim: {
            playerId: 'plr_victim',
            trainerName: 'Victim',
            trainerRank: 'starter',
            role: 'player',
            team: [victimMon],
            joinedAt: 1000,
            updatedAt: 1000,
            lastPatchId: 'init',
          },
        },
        wildRoster: [wildMon],
        npcRoster: [
          {
            id: 'npc-1',
            name: 'Rocket',
            title: 'Capo',
            rank: 'starter',
            team: [npcMon],
          },
        ],
      });

      // Player-scoped update touches ONLY plr_attacker
      const playerSynced = syncPokemonsAcrossRoomDoc(
        doc,
        [
          {
            ownerKind: 'player',
            playerId: 'plr_attacker',
            pokemon: { ...attackerMon, nickname: 'AttackerUpdated', currentHp: 3 },
          },
        ],
        'patch-player',
        2000,
      );
      expect(playerSynced.dirtyPlayerIds).toEqual(['plr_attacker']);
      expect(playerSynced.wildDirty).toBe(false);
      expect(playerSynced.npcDirty).toBe(false);
      expect(playerSynced.players.plr_attacker.team[0].nickname).toBe(
        'AttackerUpdated',
      );
      expect(playerSynced.players.plr_attacker.team[0].currentHp).toBe(3);
      expect(playerSynced.players.plr_victim.team[0].nickname).toBe(
        'VictimPikachu',
      );
      expect(playerSynced.players.plr_victim.team[0].currentHp).toBe(10);
      expect(playerSynced.wildRoster[0].nickname).toBe('WildBoss');
      expect(playerSynced.wildRoster[0].currentHp).toBe(12);
      expect(playerSynced.npcRoster[0].team[0].nickname).toBe('NpcAce');
      expect(playerSynced.npcRoster[0].team[0].currentHp).toBe(14);
      expect(playerSynced.firestoreFields['players.plr_victim.team']).toBeUndefined();
      expect(playerSynced.firestoreFields.wildRoster).toBeUndefined();
      expect(playerSynced.firestoreFields.npcRoster).toBeUndefined();

      // Wild/NPC-scoped update touches ONLY wildRoster and npcRoster
      const wildSynced = syncPokemonsAcrossRoomDoc(
        doc,
        [
          {
            ownerKind: 'wild_or_npc',
            pokemon: { ...wildMon, nickname: 'WildUpdated', currentHp: 5 },
          },
        ],
        'patch-wild',
        3000,
      );
      expect(wildSynced.dirtyPlayerIds).toEqual([]);
      expect(wildSynced.wildDirty).toBe(true);
      expect(wildSynced.npcDirty).toBe(true);
      expect(wildSynced.players.plr_attacker.team[0].nickname).toBe('AttackerMon');
      expect(wildSynced.players.plr_attacker.team[0].currentHp).toBe(8);
      expect(wildSynced.players.plr_victim.team[0].nickname).toBe('VictimPikachu');
      expect(wildSynced.players.plr_victim.team[0].currentHp).toBe(10);
      expect(wildSynced.wildRoster[0].nickname).toBe('WildUpdated');
      expect(wildSynced.wildRoster[0].currentHp).toBe(5);
      expect(wildSynced.npcRoster[0].team[0].nickname).toBe('WildUpdated');
      expect(wildSynced.npcRoster[0].team[0].currentHp).toBe(5);
    });

    it('normalizeRoomDocument normalizes malformed sceneClock and preserves undefined on legacy docs', () => {
      const legacyDoc = makeTestRoomDoc();
      delete legacyDoc.sceneClock;
      const normalizedLegacy = normalizeRoomDocument(legacyDoc);
      expect(normalizedLegacy.sceneClock).toBeUndefined();

      const corruptedDoc = makeTestRoomDoc({
        sceneClock: {
          day: Number.NaN,
          timeOfDay: 'midnight' as never,
          environment: 'space' as never,
          sceneCount: Number.POSITIVE_INFINITY,
        },
      });
      const normalizedCorrupted = normalizeRoomDocument(corruptedDoc);
      expect(normalizedCorrupted.sceneClock).toEqual({
        day: 1,
        timeOfDay: 'day',
        environment: 'open',
        sceneCount: 1,
      });

      const negativeDoc = makeTestRoomDoc({
        sceneClock: {
          day: -5,
          timeOfDay: 'night',
          environment: 'cave',
          sceneCount: 0,
        },
      });
      const normalizedNegative = normalizeRoomDocument(negativeDoc);
      expect(normalizedNegative.sceneClock).toEqual({
        day: 1,
        timeOfDay: 'night',
        environment: 'cave',
        sceneCount: 1,
      });
    });

    it('applyContestStateInRoomDoc normalizes invalid numeric fields, rejects non-object participants, and allows null', () => {
      const roomDoc = makeTestRoomDoc();
      const now = 1700000123000;

      const cleared = applyContestStateInRoomDoc(roomDoc, null, now);
      expect(cleared.ok).toBe(true);
      expect(cleared.activeContest).toBeNull();
      expect(cleared.firestoreFields?.activeContest).toBeNull();
      expect(cleared.firestoreFields?.updatedAt).toBe(now);

      const strippedParticipants = applyContestStateInRoomDoc(
        roomDoc,
        {
          id: 'c-bad',
          title: 'Gara',
          category: 'cool',
          rank: 'starter',
          phase: 'setup',
          currentRound: 1,
          maxRounds: 3,
          crowdHype: 0,
          participants: [null, 'bad', 42] as unknown as ContestState['participants'],
          activeTurnIndex: 0,
          appeals: [],
          updatedAt: 0,
        },
        now,
      );
      expect(strippedParticipants.ok).toBe(false);
      expect(strippedParticipants.activeContest).toBeNull();

      const invalidPhase = applyContestStateInRoomDoc(
        roomDoc,
        {
          id: 'c-phase',
          title: 'Gara',
          category: 'cool',
          rank: 'starter',
          phase: 'invalid' as ContestState['phase'],
          currentRound: 1,
          maxRounds: 3,
          crowdHype: 0,
          participants: [
            {
              id: 'p1',
              refId: 'ref-1',
              name: 'Pikachu',
              speciesId: 'pikachu',
              ownerName: 'Ash',
              socialStats: { cool: 3, beauty: 2, cute: 2, clever: 2, tough: 2 },
              performSkill: 2,
              introScore: 0,
              introCompleted: false,
              appealScore: 0,
              totalScore: 0,
            },
          ],
          activeTurnIndex: 0,
          appeals: [],
          updatedAt: 0,
        },
        now,
      );
      expect(invalidPhase.ok).toBe(false);

      const malformed = applyContestStateInRoomDoc(
        roomDoc,
        {
          id: 'c-1',
          title: 'Gara Classe',
          category: 'cool',
          rank: 'starter',
          phase: 'appeal',
          currentRound: Number.NaN,
          maxRounds: -3,
          crowdHype: Number.POSITIVE_INFINITY,
          participants: [
            null as never,
            {
              id: 'p1',
              refId: 'ref-1',
              name: 'Pikachu',
              speciesId: 'pikachu',
              ownerName: 'Ash',
              socialStats: {
                cool: Number.NaN,
                beauty: -2,
                cute: Number.POSITIVE_INFINITY,
                clever: 2,
                tough: 3,
              },
              performSkill: Number.NEGATIVE_INFINITY,
              introScore: Number.NaN,
              introCompleted: true,
              appealScore: Number.POSITIVE_INFINITY,
              totalScore: Number.NaN,
            },
          ],
          activeTurnIndex: 99,
          appeals: [
            {
              id: 'a1',
              round: -1,
              participantId: 'p1',
              moveId: 'tuonoshock',
              moveName: 'Tuonoshock',
              moveCategory: 'cool',
              dicePool: Number.NaN,
              successes: Number.POSITIVE_INFINITY,
              jamApplied: -2,
              hypeBefore: Number.NaN,
              hypeAfter: Number.POSITIVE_INFINITY,
              crowdBonus: Number.NaN,
              repeatPenalty: false,
              totalPoints: Number.POSITIVE_INFINITY,
              noteIt: 'Appello',
            },
          ],
          updatedAt: Number.NaN,
        },
        now,
      );

      expect(malformed.ok).toBe(true);
      expect(malformed.activeContest).not.toBeNull();
      expect(malformed.activeContest?.currentRound).toBe(1);
      expect(malformed.activeContest?.maxRounds).toBe(1);
      expect(malformed.activeContest?.crowdHype).toBe(0);
      expect(malformed.activeContest?.activeTurnIndex).toBe(0);
      expect(malformed.activeContest?.updatedAt).toBe(now);
      expect(malformed.activeContest?.participants).toHaveLength(1);
      expect(malformed.activeContest?.participants[0].introScore).toBe(0);
      expect(malformed.activeContest?.participants[0].appealScore).toBe(0);
      expect(malformed.activeContest?.participants[0].totalScore).toBe(0);
      expect(malformed.activeContest?.appeals[0].round).toBe(1);
      expect(malformed.activeContest?.appeals[0].totalPoints).toBe(0);
      expect(malformed.firestoreFields?.activeContest).toEqual(
        malformed.activeContest,
      );
    });
  });

  describe('startup bundle boundary isolation', () => {
    it('exports normalizeRoomDocument from its dedicated module and keeps normalize.ts decoupled from map.ts and mapImage.ts', () => {
      expect(normalizeRoomDocumentDirect).toBe(normalizeRoomDocument);
      expect(normalizeSource).not.toMatch(/from\s+['"]\.\/map['"]/);
      expect(normalizeSource).not.toMatch(/from\s+['"]\.\.\/\.\.\/utils\/mapImage['"]/);
    });

    it('keeps startup shell and stores decoupled from icon barrel, map helpers, and snapshot export', () => {
      expect(appSource).not.toMatch(/from\s+['"]\.\/components\/icons['"]/);
      expect(navbarSource).not.toMatch(/from\s+['"]\.\/icons['"]/);
      expect(welcomeSource).not.toMatch(/from\s+['"]\.\/icons['"]/);
      expect(useGameStoreSource).not.toMatch(/from\s+['"]\.\.\/services\/roomHelpers\/map['"]/);
      expect(useRoomStoreSource).not.toMatch(/from\s+['"]\.\.\/services\/roomHelpers\/snapshot['"]/);
    });
  });

  describe('egg normalization in room players and master trainer patches', () => {
    it('normalizeRoomDocument sanitizes malformed eggs and drops entries without valid id', () => {
      const base = makeTestRoomDoc();
      const alice = base.players.plr_alice;
      const roomWithBadEggs = makeTestRoomDoc({
        players: {
          ...base.players,
          plr_alice: {
            ...alice,
            eggs: [
              null as never,
              { id: '   ', label: 'Invalid', totalDays: 5, daysRemaining: 2, createdAt: 0 },
              {
                id: 'egg-bad-num',
                label: ' ',
                totalDays: Number.NaN,
                daysRemaining: Number.POSITIVE_INFINITY,
                createdAt: Number.NaN,
              },
              {
                id: 'egg-oversized',
                label: 'Uovo Gigante',
                totalDays: 500,
                daysRemaining: 120,
                createdAt: 1700000000000,
              },
              {
                id: 'egg-ready',
                label: 'Pronto',
                totalDays: 4,
                daysRemaining: 0,
                createdAt: 1700000000001,
              },
            ],
          },
        },
      });

      const normalized = normalizeRoomDocument(roomWithBadEggs);
      expect(normalized.players.plr_alice.eggs).toEqual([
        {
          id: 'egg-bad-num',
          label: 'Uovo Pokémon',
          totalDays: 5,
          daysRemaining: 5,
          createdAt: 0,
        },
        {
          id: 'egg-oversized',
          label: 'Uovo Gigante',
          totalDays: 99,
          daysRemaining: 99,
          createdAt: 1700000000000,
        },
        {
          id: 'egg-ready',
          label: 'Pronto',
          totalDays: 4,
          daysRemaining: 0,
          createdAt: 1700000000001,
        },
      ]);
    });

    it('applyMasterUpdatePlayerTrainerInRoomDoc sanitizes trainerPatch.eggs before writing to Firestore', () => {
      const base = makeTestRoomDoc();
      const res = applyMasterUpdatePlayerTrainerInRoomDoc(
        base,
        'plr_alice',
        {
          eggs: [
            null as never,
            { id: '', label: 'Dropped', totalDays: 3, daysRemaining: 1, createdAt: 0 },
            {
              id: 'egg-master',
              label: 'Uovo Master',
              totalDays: Number.POSITIVE_INFINITY,
              daysRemaining: -5,
              createdAt: Number.NaN,
            },
            {
              id: 'egg-cap',
              label: 'Uovo Cap',
              totalDays: 150.7,
              daysRemaining: 10.9,
              createdAt: 1700000005000,
            },
          ],
        },
        'patch-master-eggs',
        1700000006000,
      );

      expect(res.ok).toBe(true);
      expect(res.firestoreFields?.['players.plr_alice.eggs']).toEqual([
        {
          id: 'egg-master',
          label: 'Uovo Master',
          totalDays: 5,
          daysRemaining: 0,
          createdAt: 0,
        },
        {
          id: 'egg-cap',
          label: 'Uovo Cap',
          totalDays: 99,
          daysRemaining: 10,
          createdAt: 1700000005000,
        },
      ]);
    });
  });

  describe('player and Pokemon bounds normalization & master trainer edit caps', () => {
    it('normalizeRoomDocument clamps player scalars, collection caps, and Pokemon bond/stat finiteness', () => {
      const base = makeTestRoomDoc();
      const corruptedMon = makeTestPokemon('mon-corrupt', 'Corrupted', {
        happiness: 99,
        loyalty: -4,
        attributes: {
          strength: Number.NaN,
          dexterity: Number.POSITIVE_INFINITY,
          vitality: -3,
          special: 4.8,
          insight: 2,
        },
        socialAttributes: {
          tough: Number.NaN,
          cool: Number.NEGATIVE_INFINITY,
          beauty: 3,
          cute: 0,
          clever: 2,
        },
        skills: {
          brawl: Number.NaN,
          evasion: Number.POSITIVE_INFINITY,
          clash: -2,
          alert: 3.9,
        },
        vitaminHpBonus: Number.NaN,
        vitaminDefenseBonus: Number.POSITIVE_INFINITY,
        vitaminSpDefenseBonus: -5,
        vitaminWillBonus: 2.7,
      });

      const oversizedTeam = [
        corruptedMon,
        ...Array.from({ length: 15 }, (_, i) =>
          makeTestPokemon(`mon-extra-${i}`, `Mon ${i}`),
        ),
      ];
      const oversizedPcBox = Array.from({ length: 310 }, (_, i) =>
        makeTestPokemon(`pc-${i}`, `PC ${i}`),
      );
      const oversizedInventory = Object.fromEntries(
        Array.from({ length: 315 }, (_, i) => [`item-${i}`, i === 0 ? Number.NaN : 2]),
      );
      const oversizedEggs = Array.from({ length: 65 }, (_, i) => ({
        id: `egg-${i}`,
        label: `Uovo ${i}`,
        totalDays: 5,
        daysRemaining: 2,
        createdAt: 1000 + i,
      }));
      const oversizedRibbons = Array.from({ length: 105 }, (_, i) => `Fiocco ${i}`);
      const oversizedBadgeList = Array.from({ length: 105 }, (_, i) => ({
        id: `b-${i}`,
        name: `Medaglia ${i}`,
      }));

      const roomDoc = makeTestRoomDoc({
        players: {
          ...base.players,
          plr_alice: {
            ...base.players.plr_alice,
            money: 9_999_999_999,
            megaCharges: 42,
            badges: 250,
            team: oversizedTeam,
            pcBox: oversizedPcBox,
            inventory: oversizedInventory,
            eggs: oversizedEggs,
            ribbons: oversizedRibbons,
            badgeList: oversizedBadgeList,
          },
        },
      });

      const normalized = normalizeRoomDocument(roomDoc);
      const alice = normalized.players.plr_alice;

      expect(alice.money).toBe(999_999_999);
      expect(alice.megaCharges).toBe(10);
      expect(alice.badges).toBe(100);
      expect(alice.team).toHaveLength(12);
      expect(alice.pcBox).toHaveLength(300);
      expect(Object.keys(alice.inventory ?? {})).toHaveLength(300);
      expect(alice.eggs).toHaveLength(60);
      expect(alice.ribbons).toHaveLength(100);
      expect(alice.badgeList).toHaveLength(100);

      const mon = alice.team[0];
      expect(mon.happiness).toBe(5);
      expect(mon.loyalty).toBe(0);
      expect(mon.attributes).toEqual({
        strength: 1,
        dexterity: 1,
        vitality: 0,
        special: 4,
        insight: 2,
      });
      expect(mon.socialAttributes).toEqual({
        tough: 1,
        cool: 1,
        beauty: 3,
        cute: 0,
        clever: 2,
      });
      expect(mon.skills).toEqual({
        brawl: 0,
        evasion: 0,
        clash: 0,
        alert: 3,
      });
      expect(mon.vitaminHpBonus).toBe(0);
      expect(mon.vitaminDefenseBonus).toBe(0);
      expect(mon.vitaminSpDefenseBonus).toBe(0);
      expect(mon.vitaminWillBonus).toBe(2);
    });

    it('applyMasterUpdatePlayerTrainerInRoomDoc enforces upper bounds for badges, badgeList, ribbons, eggs, inventory, money, and megaCharges', () => {
      const base = makeTestRoomDoc();
      const oversizedBadgeList = Array.from({ length: 105 }, (_, i) => ({
        id: `badge-${i}`,
        name: `Medaglia ${i}`,
      }));
      const oversizedRibbons = Array.from({ length: 105 }, (_, i) => `Fiocco ${i}`);
      const oversizedEggs = Array.from({ length: 65 }, (_, i) => ({
        id: `egg-${i}`,
        label: `Uovo ${i}`,
        totalDays: 5,
        daysRemaining: 3,
        createdAt: 1000 + i,
      }));
      const oversizedInventory = Object.fromEntries(
        Array.from({ length: 310 }, (_, i) => [`item-${i}`, 2]),
      );

      const res = applyMasterUpdatePlayerTrainerInRoomDoc(
        base,
        'plr_alice',
        {
          money: 9_999_999_999,
          megaCharges: 99,
          badges: 250,
          badgeList: oversizedBadgeList,
          ribbons: oversizedRibbons,
          eggs: oversizedEggs,
          inventory: oversizedInventory,
        },
        'patch-master-bounds',
        1700000010000,
      );

      expect(res.ok).toBe(true);
      expect(res.updatedEntry?.money).toBe(999_999_999);
      expect(res.updatedEntry?.megaCharges).toBe(10);
      expect(res.updatedEntry?.badges).toBe(100);
      expect(res.updatedEntry?.badgeList).toHaveLength(100);
      expect(res.updatedEntry?.ribbons).toHaveLength(100);
      expect(res.updatedEntry?.eggs).toHaveLength(60);
      expect(Object.keys(res.updatedEntry?.inventory ?? {})).toHaveLength(300);

      // Adding a badge or ribbon at the 100 cap does not exceed 100
      const atCapDoc = makeTestRoomDoc({
        players: {
          ...base.players,
          plr_alice: res.updatedEntry!,
        },
      });
      const addAtCapRes = applyMasterUpdatePlayerTrainerInRoomDoc(
        atCapDoc,
        'plr_alice',
        {
          addBadge: { id: 'badge-overflow', name: 'Overflow' },
          addRibbon: 'Fiocco Overflow',
        },
        'patch-master-at-cap',
        1700000011000,
      );
      expect(addAtCapRes.ok).toBe(true);
      expect(addAtCapRes.updatedEntry?.badgeList).toHaveLength(100);
      expect(addAtCapRes.updatedEntry?.badges).toBe(100);
      expect(addAtCapRes.updatedEntry?.ribbons).toHaveLength(100);
    });

    it('applyMasterUpdatePlayerTrainerInRoomDoc bounds trainerName (80), ignores invalid trainerRank, and caps pokedex (1500)', () => {
      const base = makeTestRoomDoc();
      const longName = `  ${'X'.repeat(100)}  `;
      const oversizedPokedex = {
        seenSpeciesIds: Array.from({ length: 1600 }, (_, i) => `seen-${i}`),
        caughtSpeciesIds: Array.from({ length: 1550 }, (_, i) => `caught-${i}`),
      };

      const res = applyMasterUpdatePlayerTrainerInRoomDoc(
        base,
        'plr_alice',
        {
          trainerName: longName,
          trainerRank: 'god-tier' as unknown as 'master',
          pokedex: oversizedPokedex,
        },
        'p'.repeat(200),
        -50,
      );

      expect(res.ok).toBe(true);
      expect(res.updatedEntry?.trainerName).toBe('X'.repeat(80));
      expect(res.updatedEntry?.trainerRank).toBe(base.players.plr_alice.trainerRank);
      expect(res.updatedEntry?.pokedex?.caughtSpeciesIds).toHaveLength(1500);
      expect(res.updatedEntry?.pokedex?.seenSpeciesIds).toHaveLength(1500);
      expect(res.updatedEntry?.updatedAt).toBe(0);
      expect(res.updatedEntry?.lastPatchId).toHaveLength(128);
      expect(res.firestoreFields?.['players.plr_alice.trainerRank']).toBeUndefined();

      const invalidRankOnly = applyMasterUpdatePlayerTrainerInRoomDoc(
        base,
        'plr_alice',
        { trainerRank: 'not-a-rank' as unknown as 'master' },
        'patch-invalid-rank',
        1700000012000,
      );
      expect(invalidRankOnly.ok).toBe(false);
    });

    it('normalizeRoomDocument bounds player trainerName, trainerRank, timestamps, lastPatchId, pokedex, and openPotionUnits', () => {
      const rawDoc = makeTestRoomDoc({
        players: {
          plr_bad: {
            playerId: 'plr_bad',
            trainerName: '   ',
            trainerRank: 'legendary' as unknown as 'starter',
            role: 'player',
            team: [],
            pcBox: [],
            pokedex: {
              seenSpeciesIds: Array.from({ length: 1600 }, (_, i) => `s-${i}`),
              caughtSpeciesIds: Array.from({ length: 1520 }, (_, i) => `c-${i}`),
            },
            openPotionUnits: Object.fromEntries(
              Array.from({ length: 40 }, (_, i) => [`  pot-${i}  `, 2]),
            ),
            joinedAt: -100,
            updatedAt: Number.NaN,
            lastPatchId: 'z'.repeat(200),
          },
        },
      });

      const normalized = normalizeRoomDocument(rawDoc);
      const player = normalized.players.plr_bad;
      expect(player.trainerName).toBe('Allenatore');
      expect(player.trainerRank).toBe('starter');
      expect(player.joinedAt).toBe(0);
      expect(player.updatedAt).toBe(0);
      expect(player.lastPatchId).toHaveLength(128);
      expect(player.pokedex?.caughtSpeciesIds).toHaveLength(1500);
      expect(player.pokedex?.seenSpeciesIds).toHaveLength(1500);
      expect(Object.keys(player.openPotionUnits ?? {})).toHaveLength(32);
      expect(Object.keys(player.openPotionUnits ?? {})[0]).toBe('pot-0');
    });
  });

  describe('normalizeNpcRoster notes handling', () => {
    it('trims, caps at MAX_NPC_NOTES_LENGTH, omits empty/invalid notes, and preserves legacy NPCs without notes', () => {
      const longNote = `  ${'A'.repeat(MAX_NPC_NOTES_LENGTH + 40)}  `;
      const result = normalizeNpcRoster([
        {
          id: 'npc-legacy',
          name: 'Brock',
          title: 'Capopalestra',
          rank: 'standard',
          team: [],
        },
        {
          id: 'npc-trimmed',
          name: 'Misty',
          title: 'Capopalestra',
          rank: 'standard',
          notes: '  Ama i Pokémon di tipo Acqua  ',
          team: [],
        },
        {
          id: 'npc-capped',
          name: 'Surge',
          title: 'Capopalestra',
          rank: 'advanced',
          notes: longNote,
          team: [],
        },
        {
          id: 'npc-blank',
          name: 'Erika',
          title: 'Capopalestra',
          rank: 'standard',
          notes: '   ',
          team: [],
        },
        {
          id: 'npc-invalid-notes',
          name: 'Koga',
          title: 'Capopalestra',
          rank: 'advanced',
          notes: 12345 as unknown as string,
          team: [],
        },
      ]);

      expect(result).toHaveLength(5);
      expect('notes' in result[0]).toBe(false);
      expect(result[1].notes).toBe('Ama i Pokémon di tipo Acqua');
      expect(result[2].notes).toBe('A'.repeat(MAX_NPC_NOTES_LENGTH));
      expect(result[2].notes).toHaveLength(MAX_NPC_NOTES_LENGTH);
      expect('notes' in result[3]).toBe(false);
      expect('notes' in result[4]).toBe(false);
    });
  });

  describe('normalizeNpcTrainer and normalizeNpcRoster hardening', () => {
    it('returns null for non-plain objects or blank/non-string ids', () => {
      expect(normalizeNpcTrainer(null)).toBeNull();
      expect(normalizeNpcTrainer(undefined)).toBeNull();
      expect(normalizeNpcTrainer('npc-1')).toBeNull();
      expect(normalizeNpcTrainer(42)).toBeNull();
      expect(normalizeNpcTrainer([])).toBeNull();
      expect(normalizeNpcTrainer({ id: '' })).toBeNull();
      expect(normalizeNpcTrainer({ id: '   ' })).toBeNull();
      expect(normalizeNpcTrainer({ id: 123 })).toBeNull();
    });

    it('trims metadata, applies safe fallbacks, validates rank, sanitizes avatarUrl, and strips extra/non-finite fields', () => {
      const validAvatar = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';
      const oversizedAvatar = `data:image/webp;base64,${'A'.repeat(20_000)}`;

      const normalized = normalizeNpcTrainer({
        id: '  npc-gym-1  ',
        name: '   ',
        title: '   ',
        rank: 'invalid-rank',
        avatarUrl: 'https://example.com/brock.png',
        notes: '  Leader di Plumbeopoli  ',
        team: [],
        extraInjected: 'malicious',
        nonFiniteValue: Number.POSITIVE_INFINITY,
      });

      expect(normalized).not.toBeNull();
      expect(normalized?.id).toBe('npc-gym-1');
      expect(normalized?.name).toBe('PNG');
      expect(normalized?.title).toBe('Allenatore');
      expect(normalized?.rank).toBe('standard');
      expect(normalized?.notes).toBe('Leader di Plumbeopoli');
      expect('avatarUrl' in (normalized ?? {})).toBe(false);
      expect('extraInjected' in (normalized ?? {})).toBe(false);
      expect('nonFiniteValue' in (normalized ?? {})).toBe(false);

      const protoRankNpc = normalizeNpcTrainer({
        id: 'npc-proto-rank',
        name: '  Sabrina  ',
        title: '  Capopalestra  ',
        rank: 'constructor',
        avatarUrl: oversizedAvatar,
        team: [],
      });
      expect(protoRankNpc?.name).toBe('Sabrina');
      expect(protoRankNpc?.title).toBe('Capopalestra');
      expect(protoRankNpc?.rank).toBe('standard');
      expect('avatarUrl' in (protoRankNpc ?? {})).toBe(false);

      const validNpc = normalizeNpcTrainer({
        id: 'npc-valid',
        name: '  Lance  ',
        title: '  Campione  ',
        rank: 'champion',
        avatarUrl: `  ${validAvatar}  `,
        team: [],
      });
      expect(validNpc?.rank).toBe('champion');
      expect(validNpc?.avatarUrl).toBe(validAvatar);
    });

    it('normalizes and clamps team combat vitals against existingNpc and caps team size', () => {
      const existingMember = {
        ...makeTestPokemon('npc-mon-1', 'Onix'),
        rank: 'starter' as const,
        attributes: {
          strength: 3,
          dexterity: 2,
          vitality: 3,
          special: 1,
          insight: 2,
        },
        currentHp: 5,
        currentWill: 3,
      };
      const existingNpc = {
        id: 'npc-brock',
        name: 'Brock',
        title: 'Capopalestra',
        rank: 'standard' as const,
        team: [existingMember],
      };

      const oversizedTeam = Array.from(
        { length: NPC_ROSTER_BOUNDS.team + 5 },
        (_, idx) => ({
          ...makeTestPokemon(`npc-mon-${idx + 1}`, `Mon ${idx + 1}`),
          rank: 'starter' as const,
          attributes: {
            strength: 2,
            dexterity: 2,
            vitality: 3,
            special: 2,
            insight: 2,
          },
          currentHp: idx === 0 ? 999 : -10,
          currentWill: idx === 0 ? Number.NaN : 999,
        }),
      );

      const normalized = normalizeNpcTrainer(
        {
          id: 'npc-brock',
          name: 'Brock',
          title: 'Capopalestra',
          rank: 'standard',
          team: [null, ...oversizedTeam],
        },
        existingNpc,
      );

      expect(normalized).not.toBeNull();
      expect(normalized?.team).toHaveLength(NPC_ROSTER_BOUNDS.team);
      // MAX_SPECIES_BASE_HP (12) + vitality (3) = 15 max HP bound; existingMember will = 3 on NaN
      expect(normalized?.team[0].currentHp).toBe(15);
      expect(normalized?.team[0].currentWill).toBe(3);
      // Second member had negative HP and excessive Will
      expect(normalized?.team[1].currentHp).toBe(0);
      expect(normalized?.team[1].currentWill).toBe(5);
    });

    it('normalizeNpcRoster filters invalid/blank-id entries and caps roster length', () => {
      const entries = [
        null,
        { id: '   ', name: 'Blank' },
        ...Array.from({ length: NPC_ROSTER_BOUNDS.roster + 10 }, (_, idx) => ({
          id: `npc-${idx}`,
          name: `Trainer ${idx}`,
          title: 'Allenatore',
          rank: 'rookie',
          team: [],
        })),
      ];

      const roster = normalizeNpcRoster(entries);
      expect(roster).toHaveLength(NPC_ROSTER_BOUNDS.roster);
      expect(roster[0].id).toBe('npc-0');
      expect(roster[NPC_ROSTER_BOUNDS.roster - 1].id).toBe(
        `npc-${NPC_ROSTER_BOUNDS.roster - 1}`,
      );
    });
  });

  describe('hardened normalizer bounds regressions', () => {
    it('normalizePokemonInstance sanitizes statuses and guarantees an array for null/undefined inputs', () => {
      const base = makeTestPokemon('pika-1', 'Pikachu');

      const fromNull = normalizePokemonInstance({
        ...base,
        statuses: null as unknown as typeof base.statuses,
      });
      expect(fromNull.statuses).toEqual([]);

      const fromUndefined = normalizePokemonInstance({
        ...base,
        statuses: undefined as unknown as typeof base.statuses,
      });
      expect(fromUndefined.statuses).toEqual([]);

      const fromMalformed = normalizePokemonInstance({
        ...base,
        statuses: [
          null,
          'burn',
          { id: '   ', roundsElapsed: 1, treatmentSuccesses: 0 },
          {
            id: 'burn',
            roundsElapsed: -5,
            treatmentSuccesses: NaN,
            iceBlockHp: -3,
            fromRest: true,
          },
          {
            id: 'frozen',
            roundsElapsed: Infinity,
            treatmentSuccesses: 2.9,
            iceBlockHp: 4.7,
            disabledMoveId: 'azione',
          },
          {
            id: 'poison',
            roundsElapsed: 3.8,
            treatmentSuccesses: -2,
            iceBlockHp: Infinity,
            disabledMoveId: '',
            fromRest: false,
          },
        ] as unknown as typeof base.statuses,
      });

      expect(fromMalformed.statuses).toEqual([
        {
          id: 'burn',
          roundsElapsed: 0,
          treatmentSuccesses: 0,
          iceBlockHp: 0,
          fromRest: true,
        },
        {
          id: 'frozen',
          roundsElapsed: 0,
          treatmentSuccesses: 2,
          iceBlockHp: 4,
          disabledMoveId: 'azione',
        },
        {
          id: 'poison',
          roundsElapsed: 3,
          treatmentSuccesses: 0,
        },
      ]);

      expect(sanitizeStatuses('invalid')).toEqual([]);
    });

    it('normalizeArenaState sanitizes modifiersByRefId and modifierChannelsByRefId and drops forbidden keys', () => {
      const rawMods = JSON.parse(
        '{"__proto__":{"strength":6},"p1:a":{"strength":99,"defense":-99,"bogus":3}}',
      ) as Record<string, Record<string, number>>;
      const rawChannels = JSON.parse(
        '{"constructor":{"strength":{"buff":3,"debuff":0}},"p1:a":{"strength":{"buff":9,"debuff":-2}}}',
      ) as Record<string, Record<string, { buff: number; debuff: number }>>;

      const normalized = normalizeArenaState({
        modifiersByRefId: rawMods,
        modifierChannelsByRefId: rawChannels,
      });

      expect(normalized.modifiersByRefId).toEqual({
        'p1:a': { strength: 6, defense: -6 },
      });
      expect(normalized.modifierChannelsByRefId).toEqual({
        'p1:a': { strength: { buff: 3, debuff: 0 } },
      });
      expect(
        Object.prototype.hasOwnProperty.call(
          normalized.modifiersByRefId ?? {},
          '__proto__',
        ),
      ).toBe(false);
      expect(
        Object.prototype.hasOwnProperty.call(
          normalized.modifierChannelsByRefId ?? {},
          'constructor',
        ),
      ).toBe(false);
    });

    it('normalizeContestState upper-bounds activeTurnIndex to participants.length - 1 or 0 when empty', () => {
      const emptyContest = normalizeContestState({
        id: 'c-empty',
        title: 'Gara Vuota',
        category: 'cool',
        phase: 'appeal',
        participants: [],
        activeTurnIndex: 5,
      });
      expect(emptyContest?.activeTurnIndex).toBe(0);

      const activeContest = normalizeContestState({
        id: 'c-active',
        title: 'Gara Attiva',
        category: 'beauty',
        phase: 'appeal',
        participants: [
          { id: 'part-1', name: 'Pikachu' },
          { id: 'part-2', name: 'Eevee' },
        ] as unknown as ContestState['participants'],
        activeTurnIndex: 99,
      });
      expect(activeContest?.participants).toHaveLength(2);
      expect(activeContest?.activeTurnIndex).toBe(1);

      const negativeContest = normalizeContestState({
        id: 'c-neg',
        title: 'Gara Neg',
        category: 'cute',
        phase: 'appeal',
        participants: [
          { id: 'part-1', name: 'Pikachu' },
        ] as unknown as ContestState['participants'],
        activeTurnIndex: -4,
      });
      expect(negativeContest?.activeTurnIndex).toBe(0);
    });

    it('normalizeLiveBattleState sanitizes captureResult rolls, normalizes caughtPokemon, and preserves validated IDs', () => {
      const rawCaught = {
        ...makeTestPokemon('wild-1', 'Eevee'),
        currentHp: -10,
        statuses: null,
      };
      const rawCapture = JSON.parse(
        '{"__proto__":{"polluted":true},"outcome":"caught","totalSuccesses":99999,"ballDestroyed":false,"summaryText":"Preso!","capturedWildInstanceId":"wild-1","capturedWildRefId":"wild:wild-1","roll":{"dice":[6,0,99],"successes":5000,"diceCount":-2}}',
      ) as Record<string, unknown>;
      rawCapture.totalSuccesses = Infinity;
      rawCapture.caughtPokemon = rawCaught;

      const normalized = normalizeLiveBattleState({
        captureResult: rawCapture as unknown as NonNullable<
          RoomDocument['liveBattle']['captureResult']
        >,
      });

      expect(normalized.captureResult).not.toBeNull();
      expect(normalized.captureResult?.totalSuccesses).toBe(0);
      expect(normalized.captureResult?.roll.dice).toEqual([6, 1, 6]);
      expect(normalized.captureResult?.roll.successes).toBe(999);
      expect(normalized.captureResult?.roll.diceCount).toBe(0);
      expect(normalized.captureResult?.capturedWildInstanceId).toBe('wild-1');
      expect(normalized.captureResult?.capturedWildRefId).toBe('wild:wild-1');
      expect(normalized.captureResult?.caughtPokemon?.currentHp).toBe(0);
      expect(normalized.captureResult?.caughtPokemon?.statuses).toEqual([]);
      expect(
        Object.prototype.hasOwnProperty.call(
          normalized.captureResult ?? {},
          '__proto__',
        ),
      ).toBe(false);

      const withBlankIds = normalizeLiveBattleState({
        captureResult: {
          outcome: 'escaped',
          totalSuccesses: 1,
          ballDestroyed: false,
          caughtPokemon: 'invalid',
          capturedWildInstanceId: '   ',
          capturedWildRefId: '',
        } as unknown as NonNullable<RoomDocument['liveBattle']['captureResult']>,
      });
      expect(withBlankIds.captureResult?.caughtPokemon).toBeNull();
      expect('capturedWildInstanceId' in (withBlankIds.captureResult ?? {})).toBe(false);
      expect('capturedWildRefId' in (withBlankIds.captureResult ?? {})).toBe(false);
    });

    it('resolvePokemonMaxWillBound grants the +1 Inner Focus bonus for forzainteriore and legacy aliases via normalizeAbilityId', () => {
      const baseMon = makeTestPokemon('p1', 'Lucario');
      const baseline = resolvePokemonMaxWillBound(baseMon, {
        ...baseMon,
        abilityId: 'statico',
      });

      for (const abilityId of [
        'forzainteriore',
        'forza-interiore',
        'inner-focus',
        'fuocodentro',
      ]) {
        expect(
          resolvePokemonMaxWillBound(baseMon, {
            ...baseMon,
            abilityId,
          }),
          `abilityId=${abilityId}`,
        ).toBe(baseline + 1);
      }

      expect(
        resolvePokemonMaxWillBound(baseMon, {
          ...baseMon,
          abilityId: 'statico',
          volatileAbilityId: 'forzainteriore',
        }),
      ).toBe(baseline + 1);
    });

    it('clamps extreme positive, negative, and fractional turn entry, turn tracker, and arena numeric fields', () => {
      const highEntry = normalizeTurnEntry({
        refId: 'p1:charizard',
        side: 'players',
        baseInitiative: 5000.8,
        initiativeDie: 2000.9,
        initiativeTotal: 99999.4,
        initiativeTieBreaker: 12345.7,
        actionsUsed: 500.9,
        switchesUsedThisRound: 250.4,
      });
      expect(highEntry).toMatchObject({
        baseInitiative: MAX_INITIATIVE_VALUE,
        initiativeDie: MAX_INITIATIVE_VALUE,
        initiativeTotal: MAX_INITIATIVE_VALUE,
        initiativeTieBreaker: MAX_INITIATIVE_VALUE,
        actionsUsed: MAX_COMBAT_ACTIONS,
        switchesUsedThisRound: MAX_COMBAT_ACTIONS,
      });

      const lowEntry = normalizeTurnEntry({
        refId: 'p1:snorlax',
        side: 'players',
        baseInitiative: -500.9,
        initiativeDie: -10.5,
        initiativeTotal: -999.9,
        initiativeTieBreaker: -300.7,
        actionsUsed: -5,
        switchesUsedThisRound: -2,
      });
      expect(lowEntry).toMatchObject({
        baseInitiative: MIN_INITIATIVE_VALUE,
        initiativeDie: 0,
        initiativeTotal: MIN_INITIATIVE_VALUE,
        initiativeTieBreaker: MIN_INITIATIVE_VALUE,
        actionsUsed: 0,
        switchesUsedThisRound: 0,
      });

      const fractionalValidEntry = normalizeTurnEntry({
        refId: 'p1:gengar',
        side: 'foes',
        baseInitiative: 14.9,
        initiativeDie: 4.8,
        initiativeTotal: 18.2,
        initiativeTieBreaker: 2.7,
        actionsUsed: 3.9,
        switchesUsedThisRound: 1.6,
      });
      expect(fractionalValidEntry).toMatchObject({
        baseInitiative: 14,
        initiativeDie: 4,
        initiativeTotal: 18,
        initiativeTieBreaker: 2,
        actionsUsed: 3,
        switchesUsedThisRound: 1,
      });

      const cappedTracker = normalizeTurnTracker(
        {
          active: true,
          round: 50000.9,
          entries: [],
        },
        99999,
      );
      expect(cappedTracker.round).toBe(MAX_COMBAT_ROUND);

      const fallbackCappedTracker = normalizeTurnTracker(null, 50000);
      expect(fallbackCappedTracker.round).toBe(MAX_COMBAT_ROUND);

      const cappedArena = normalizeArenaState({
        round: 99999.8,
        attackerActionNumber: 500.7,
        defenderActionNumber: 999.2,
      });
      expect(cappedArena.round).toBe(MAX_COMBAT_ROUND);
      expect(cappedArena.attackerActionNumber).toBe(MAX_COMBAT_ACTIONS);
      expect(cappedArena.defenderActionNumber).toBe(MAX_COMBAT_ACTIONS);
      expect(cappedArena.turnTracker?.round).toBe(MAX_COMBAT_ROUND);
    });

    it('clamps extreme contest state fields to engine limits and preserves currentRound <= maxRounds', () => {
      const clampedHigh = normalizeContestState({
        id: 'c-clamped-high',
        title: 'Gara Estrema',
        category: 'beauty',
        phase: 'appeal',
        maxRounds: 99,
        currentRound: 50,
        crowdHype: 42.9,
        participants: [
          {
            id: 'part-1',
            refId: 'p1:milotic',
            name: 'Milotic',
            speciesId: 'milotic',
            ownerName: 'Lucinda',
            socialStats: {
              tough: 99,
              cool: -5,
              beauty: 4.9,
              cute: 0,
              clever: 500,
            },
            performSkill: 99.8,
            introScore: 50000.9,
            appealScore: 80000.4,
            totalScore: 130000.7,
          },
        ],
        appeals: [
          {
            id: 'app-1',
            round: 25,
            participantId: 'part-1',
            moveId: 'ice-beam',
            moveName: 'Geloraggio',
            moveCategory: 'beauty',
            dicePool: 500,
            successes: 400,
            jamApplied: 99,
            hypeBefore: 20,
            hypeAfter: -5,
            crowdBonus: 100.8,
            repeatPenalty: false,
            totalPoints: 5000.9,
            noteIt: 'Test',
          },
        ],
      });

      expect(clampedHigh?.maxRounds).toBe(MAX_CONTEST_ROUNDS);
      expect(clampedHigh?.currentRound).toBe(MAX_CONTEST_ROUNDS);
      expect(clampedHigh?.crowdHype).toBe(MAX_CONTEST_CROWD_HYPE);
      expect(clampedHigh?.participants[0]?.socialStats).toEqual({
        tough: MAX_CONTEST_SOCIAL_STAT,
        cool: 1,
        beauty: 4,
        cute: 1,
        clever: MAX_CONTEST_SOCIAL_STAT,
      });
      expect(clampedHigh?.participants[0]?.performSkill).toBe(
        MAX_CONTEST_PERFORM_SKILL,
      );
      expect(clampedHigh?.participants[0]?.introScore).toBe(MAX_CONTEST_SCORE);
      expect(clampedHigh?.participants[0]?.appealScore).toBe(MAX_CONTEST_SCORE);
      expect(clampedHigh?.participants[0]?.totalScore).toBe(MAX_CONTEST_SCORE);
      expect(clampedHigh?.appeals[0]).toMatchObject({
        round: MAX_CONTEST_ROUNDS,
        dicePool: MAX_CONTEST_APPEAL_DICE_POOL,
        successes: MAX_CONTEST_APPEAL_DICE_POOL,
        jamApplied: MAX_CONTEST_JAM_APPLIED,
        hypeBefore: MAX_CONTEST_CROWD_HYPE,
        hypeAfter: 0,
        crowdBonus: MAX_CONTEST_CROWD_BONUS,
        totalPoints: MAX_CONTEST_SCORE,
      });

      // currentRound clamps against maxRounds when maxRounds < MAX_CONTEST_ROUNDS
      const roundBoundedByMax = normalizeContestState({
        id: 'c-round-bound',
        title: 'Gara Breve',
        category: 'cool',
        phase: 'appeal',
        maxRounds: 3,
        currentRound: 8,
        crowdHype: -4,
        participants: [
          {
            id: 'part-neg',
            refId: 'p1:pika',
            name: 'Pikachu',
            speciesId: 'pikachu',
            ownerName: 'Ash',
            socialStats: { tough: 2, cool: 3, beauty: 4, cute: 5, clever: 1 },
            performSkill: -3,
            introScore: -10,
            appealScore: -20,
            totalScore: -30,
          },
        ],
        appeals: [
          {
            id: 'app-neg',
            round: 7,
            participantId: 'part-neg',
            moveId: 'quick-attack',
            moveName: 'Attacco Rapido',
            moveCategory: 'cool',
            dicePool: -5,
            successes: -2,
            jamApplied: -1,
            hypeBefore: -3,
            hypeAfter: -1,
            crowdBonus: -4,
            repeatPenalty: true,
            totalPoints: -15,
            noteIt: '',
          },
        ],
      });
      expect(roundBoundedByMax?.maxRounds).toBe(3);
      expect(roundBoundedByMax?.currentRound).toBe(3);
      expect(roundBoundedByMax?.crowdHype).toBe(0);
      expect(roundBoundedByMax?.participants[0]).toMatchObject({
        performSkill: 0,
        introScore: 0,
        appealScore: 0,
        totalScore: 0,
      });
      expect(roundBoundedByMax?.appeals[0]).toMatchObject({
        round: 3,
        dicePool: 0,
        successes: 0,
        jamApplied: 0,
        hypeBefore: 0,
        hypeAfter: 0,
        crowdBonus: 0,
        totalPoints: 0,
      });
    });
  });
});
