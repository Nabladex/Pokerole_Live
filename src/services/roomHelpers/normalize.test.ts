import { describe, expect, it } from 'vitest';
import {
  normalizeContestState,
  normalizeExtendedCheckState,
  normalizeManualNewDayReport,
  normalizeRoomDocument,
  type RoomDocument,
} from './index';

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
});
