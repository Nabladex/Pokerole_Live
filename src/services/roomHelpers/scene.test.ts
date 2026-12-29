import { describe, expect, it } from 'vitest';
import { makeTestRoomDoc } from '../firestoreTestHarness';
import { createEmptyArenaState } from './normalize';
import {
  applyBattleFormationInArena,
  exportLiveRoomSnapshotJson,
  mergeSnapshotIntoRoomDoc,
  parseLiveRoomSnapshotJson,
} from './scene';

describe('roomHelpers/scene', () => {
  describe('applyBattleFormationInArena', () => {
    it('configures 2v2 battle formation, primary slots, redirections, and log entry', () => {
      const baseArena = { ...createEmptyArenaState(), round: 2 };
      const next = applyBattleFormationInArena(
        baseArena,
        {
          allySideIds: ['p1:pika', 'p2:bulba'],
          foeSideIds: ['wild:z1', 'wild:z2'],
          battleFormat: '2v2',
          selectedTargetIds: ['wild:z1', 'wild:z2'],
          activeNpcTrainerId: 'npc-1',
          logEntry: { kind: 'info', text: 'Formazione 2v2 schierata' },
        },
        1700000000000,
      );

      expect(next.battleStatus).toBe('active');
      expect(next.attackerId).toBe('p1:pika');
      expect(next.defenderId).toBe('wild:z1');
      expect(next.activeNpcTrainerId).toBe('npc-1');
      expect(next.battlefield?.battleFormat).toBe('2v2');
      expect(next.battlefield?.allySideIds).toEqual(['p1:pika', 'p2:bulba']);
      expect(next.battlefield?.foeSideIds).toEqual(['wild:z1', 'wild:z2']);
      expect(next.battlefield?.selectedTargetIds).toEqual(['wild:z1', 'wild:z2']);
      expect(next.combatLog[0].text).toBe('Formazione 2v2 schierata');
      expect(next.combatLog[0].round).toBe(2);
    });

    it('respects explicit attackerId / defenderId overrides and empty sides', () => {
      const next = applyBattleFormationInArena(createEmptyArenaState(), {
        allySideIds: ['p1:pika', 'p2:bulba'],
        foeSideIds: [],
        attackerId: 'p2:bulba',
        defenderId: null,
      });

      expect(next.attackerId).toBe('p2:bulba');
      expect(next.defenderId).toBeNull();
    });
  });

  describe('sceneClock snapshot parsing and restore normalization', () => {
    it('parseLiveRoomSnapshotJson normalizes malformed sceneClock values', () => {
      const parsed = parseLiveRoomSnapshotJson(
        JSON.stringify({
          format: 'pokerole-live-room-snapshot',
          version: '3.0',
          exportedAt: 1700000000000,
          sourceRoomCode: 'ABC123',
          roomData: {
            players: {},
            wildRoster: [],
            sceneClock: {
              day: -4,
              timeOfDay: 'dusk',
              environment: 'volcano',
              sceneCount: 0,
            },
          },
        }),
      );

      expect(parsed.ok).toBe(true);
      if (parsed.ok) {
        expect(parsed.snapshot.roomData.sceneClock).toEqual({
          day: 1,
          timeOfDay: 'day',
          environment: 'open',
          sceneCount: 1,
        });
      }

      const parsedNonFinite = parseLiveRoomSnapshotJson(
        JSON.stringify({
          format: 'pokerole-live-room-snapshot',
          version: '3.0',
          roomData: {
            players: {},
            wildRoster: [],
            sceneClock: {
              day: null,
              timeOfDay: 'night',
              environment: 'water',
              sceneCount: 'not-a-number',
            },
          },
        }),
      );

      expect(parsedNonFinite.ok).toBe(true);
      if (parsedNonFinite.ok) {
        expect(parsedNonFinite.snapshot.roomData.sceneClock).toEqual({
          day: 1,
          timeOfDay: 'night',
          environment: 'water',
          sceneCount: 1,
        });
      }
    });

    it('mergeSnapshotIntoRoomDoc normalizes malformed or missing sceneClock', () => {
      const current = makeTestRoomDoc();
      const restored = mergeSnapshotIntoRoomDoc(
        current,
        {
          format: 'pokerole-live-room-snapshot',
          version: '3.0',
          exportedAt: 1700000000000,
          sourceRoomCode: 'OLD999',
          roomData: {
            players: {},
            wildRoster: [],
            sceneClock: {
              day: Number.POSITIVE_INFINITY,
              timeOfDay: 'invalid' as never,
              environment: 'cave',
              sceneCount: Number.NaN,
            },
            campaignJournal: {
              pinnedSummary: '',
              objectives: [],
              entries: [],
              updatedAt: 0,
            },
            extendedCheck: null,
            activeContest: null,
            combatLog: [],
          },
        },
        1700000005000,
      );

      expect(restored.sceneClock).toEqual({
        day: 1,
        timeOfDay: 'day',
        environment: 'cave',
        sceneCount: 1,
      });
    });
  });

  describe('lastNewDayReport snapshot parsing and restore normalization', () => {
    it('parseLiveRoomSnapshotJson sanitizes malformed lastNewDayReport, strips extra keys, and blocks prototype keys', () => {
      const rawJson = `{
        "format": "pokerole-live-room-snapshot",
        "version": "3.0",
        "exportedAt": 1700000000000,
        "sourceRoomCode": "ABC123",
        "roomData": {
          "players": {},
          "wildRoster": [],
          "lastNewDayReport": {
            "daysAdvanced": -2,
            "summaryLinesIt": ["Nuovo giorno", 42],
            "readyToHatchEggIds": "not-an-array",
            "pickupFinds": [null, { "pokemonId": "p1", "pokemonName": "Meowth", "itemId": "potion", "quantity": -3, "extra": 1 }],
            "honeyGatherPokedollars": -10,
            "daycarePaByPokemonId": { "p1": 2, "bad": "x", "__proto__": 9 },
            "rationsConsumed": 1.9,
            "warningsIt": null,
            "arbitraryExtra": "evil",
            "trainerOutcome": {
              "trainerName": "Ash",
              "restApplied": true,
              "rationsConsumed": -1,
              "extraField": "drop"
            },
            "trainerOutcomesByPlayer": {
              "p-1": {
                "trainerName": "Brock",
                "restApplied": true,
                "lethalHealedCount": 2.9,
                "warningsIt": ["ok", 99],
                "bogus": true
              },
              "invalid-entry": "not-an-object",
              "__proto__": { "trainerName": "Polluted" },
              "constructor": { "trainerName": "PollutedCtor" },
              "prototype": { "trainerName": "PollutedProto" }
            }
          }
        }
      }`;

      const parsed = parseLiveRoomSnapshotJson(rawJson);
      expect(parsed.ok).toBe(true);
      if (parsed.ok) {
        const report = parsed.snapshot.roomData.lastNewDayReport;
        expect(report).toEqual({
          daysAdvanced: 0,
          summaryLinesIt: ['Nuovo giorno'],
          readyToHatchEggIds: [],
          pickupFinds: [
            {
              pokemonId: 'p1',
              pokemonName: 'Meowth',
              itemId: 'potion',
              quantity: 0,
            },
          ],
          honeyGatherPokedollars: 0,
          daycarePaByPokemonId: { p1: 2 },
          rationsConsumed: 1,
          warningsIt: [],
          trainerOutcome: {
            trainerName: 'Ash',
            restApplied: true,
            keyStoneRecharged: false,
            rationsConsumed: 0,
            lethalHealedCount: 0,
            honeyGatherPokedollars: 0,
            pickupFinds: [],
            daycarePaByPokemonId: {},
            readyToHatchEggIds: [],
            regeneratorHealedByPokemonId: {},
            warningsIt: [],
          },
          trainerOutcomesByPlayer: {
            'p-1': {
              trainerName: 'Brock',
              restApplied: true,
              keyStoneRecharged: false,
              rationsConsumed: 0,
              lethalHealedCount: 2,
              honeyGatherPokedollars: 0,
              pickupFinds: [],
              daycarePaByPokemonId: {},
              readyToHatchEggIds: [],
              regeneratorHealedByPokemonId: {},
              warningsIt: ['ok'],
            },
          },
        });
        expect('arbitraryExtra' in (report ?? {})).toBe(false);
        expect(
          Object.prototype.hasOwnProperty.call(
            report?.trainerOutcomesByPlayer ?? {},
            '__proto__',
          ),
        ).toBe(false);
      }
    });

    it('parseLiveRoomSnapshotJson preserves explicit null and omits missing or non-object lastNewDayReport', () => {
      const withNull = parseLiveRoomSnapshotJson(
        JSON.stringify({
          format: 'pokerole-live-room-snapshot',
          version: '3.0',
          roomData: {
            players: {},
            wildRoster: [],
            lastNewDayReport: null,
          },
        }),
      );
      expect(withNull.ok).toBe(true);
      if (withNull.ok) {
        expect('lastNewDayReport' in withNull.snapshot.roomData).toBe(true);
        expect(withNull.snapshot.roomData.lastNewDayReport).toBeNull();
      }

      const omitted = parseLiveRoomSnapshotJson(
        JSON.stringify({
          format: 'pokerole-live-room-snapshot',
          version: '3.0',
          roomData: {
            players: {},
            wildRoster: [],
          },
        }),
      );
      expect(omitted.ok).toBe(true);
      if (omitted.ok) {
        expect('lastNewDayReport' in omitted.snapshot.roomData).toBe(false);
      }

      const wrongType = parseLiveRoomSnapshotJson(
        JSON.stringify({
          format: 'pokerole-live-room-snapshot',
          version: '3.0',
          roomData: {
            players: {},
            wildRoster: [],
            lastNewDayReport: 'not-an-object',
          },
        }),
      );
      expect(wrongType.ok).toBe(true);
      if (wrongType.ok) {
        expect('lastNewDayReport' in wrongType.snapshot.roomData).toBe(false);
      }
    });

    it('mergeSnapshotIntoRoomDoc sanitizes malformed lastNewDayReport passed directly and handles null/omitted', () => {
      const current = makeTestRoomDoc();
      const malformedReport = JSON.parse(
        `{
          "daysAdvanced": 2.9,
          "summaryLinesIt": ["Riposo", 123],
          "readyToHatchEggIds": null,
          "pickupFinds": "bad",
          "honeyGatherPokedollars": -5,
          "daycarePaByPokemonId": { "pk-1": 4, "bad": "nope" },
          "rationsConsumed": -1,
          "warningsIt": ["W1", false],
          "extraRootKey": "strip",
          "trainerOutcome": null,
          "trainerOutcomesByPlayer": {
            "p-1": { "trainerName": "Dawn", "restApplied": true, "extra": 1 },
            "bad": 123,
            "__proto__": { "trainerName": "Evil" },
            "constructor": { "trainerName": "EvilCtor" }
          }
        }`,
      );

      const restored = mergeSnapshotIntoRoomDoc(
        current,
        {
          format: 'pokerole-live-room-snapshot',
          version: '3.0',
          exportedAt: 1700000000000,
          sourceRoomCode: 'OLD999',
          roomData: {
            players: {},
            wildRoster: [],
            campaignJournal: {
              pinnedSummary: '',
              objectives: [],
              entries: [],
              updatedAt: 0,
            },
            extendedCheck: null,
            activeContest: null,
            combatLog: [],
            lastNewDayReport: malformedReport,
          },
        },
        1700000005000,
      );

      expect(restored.lastNewDayReport).toEqual({
        daysAdvanced: 2,
        summaryLinesIt: ['Riposo'],
        readyToHatchEggIds: [],
        pickupFinds: [],
        honeyGatherPokedollars: 0,
        daycarePaByPokemonId: { 'pk-1': 4 },
        rationsConsumed: 0,
        warningsIt: ['W1'],
        trainerOutcome: {
          trainerName: '',
          restApplied: false,
          keyStoneRecharged: false,
          rationsConsumed: 0,
          lethalHealedCount: 0,
          honeyGatherPokedollars: 0,
          pickupFinds: [],
          daycarePaByPokemonId: {},
          readyToHatchEggIds: [],
          regeneratorHealedByPokemonId: {},
          warningsIt: [],
        },
        trainerOutcomesByPlayer: {
          'p-1': {
            trainerName: 'Dawn',
            restApplied: true,
            keyStoneRecharged: false,
            rationsConsumed: 0,
            lethalHealedCount: 0,
            honeyGatherPokedollars: 0,
            pickupFinds: [],
            daycarePaByPokemonId: {},
            readyToHatchEggIds: [],
            regeneratorHealedByPokemonId: {},
            warningsIt: [],
          },
        },
      });
      expect('extraRootKey' in (restored.lastNewDayReport ?? {})).toBe(false);
      expect(
        Object.prototype.hasOwnProperty.call(
          restored.lastNewDayReport?.trainerOutcomesByPlayer ?? {},
          '__proto__',
        ),
      ).toBe(false);

      const restoredNull = mergeSnapshotIntoRoomDoc(
        current,
        {
          format: 'pokerole-live-room-snapshot',
          version: '3.0',
          exportedAt: 1700000000000,
          sourceRoomCode: 'OLD999',
          roomData: {
            players: {},
            wildRoster: [],
            campaignJournal: {
              pinnedSummary: '',
              objectives: [],
              entries: [],
              updatedAt: 0,
            },
            extendedCheck: null,
            activeContest: null,
            combatLog: [],
            lastNewDayReport: null,
          },
        },
        1700000006000,
      );
      expect(restoredNull.lastNewDayReport).toBeNull();
    });

    it('round-trips a valid lastNewDayReport through exportLiveRoomSnapshotJson, parseLiveRoomSnapshotJson, and mergeSnapshotIntoRoomDoc', () => {
      const validReport = {
        daysAdvanced: 1,
        summaryLinesIt: ['Giorno 2 completato'],
        readyToHatchEggIds: ['egg-1'],
        pickupFinds: [
          {
            pokemonId: 'pk-1',
            pokemonName: 'Meowth',
            itemId: 'super-potion',
            quantity: 1,
          },
        ],
        honeyGatherPokedollars: 100,
        daycarePaByPokemonId: { 'pk-2': 1 },
        rationsConsumed: 2,
        healLocksClearedCount: 1,
        warningsIt: ['Controlla le razioni'],
        trainerOutcome: {
          trainerName: 'Ash',
          restApplied: true,
          keyStoneRecharged: true,
          rationsConsumed: 2,
          lethalHealedCount: 1,
          honeyGatherPokedollars: 100,
          pickupFinds: [
            {
              pokemonId: 'pk-1',
              pokemonName: 'Meowth',
              itemId: 'super-potion',
              quantity: 1,
            },
          ],
          daycarePaByPokemonId: { 'pk-2': 1 },
          readyToHatchEggIds: ['egg-1'],
          regeneratorHealedByPokemonId: { 'pk-3': 2 },
          healLocksClearedCount: 1,
          warningsIt: ['Controlla le razioni'],
        },
        trainerOutcomesByPlayer: {
          'p-1': {
            trainerName: 'Ash',
            restApplied: true,
            keyStoneRecharged: true,
            rationsConsumed: 2,
            lethalHealedCount: 1,
            honeyGatherPokedollars: 100,
            pickupFinds: [
              {
                pokemonId: 'pk-1',
                pokemonName: 'Meowth',
                itemId: 'super-potion',
                quantity: 1,
              },
            ],
            daycarePaByPokemonId: { 'pk-2': 1 },
            readyToHatchEggIds: ['egg-1'],
            regeneratorHealedByPokemonId: { 'pk-3': 2 },
            healLocksClearedCount: 1,
            warningsIt: ['Controlla le razioni'],
          },
        },
      };

      const sourceRoom = makeTestRoomDoc({ lastNewDayReport: validReport });
      const exportedJson = exportLiveRoomSnapshotJson(sourceRoom);
      const parsed = parseLiveRoomSnapshotJson(exportedJson);
      expect(parsed.ok).toBe(true);
      if (parsed.ok) {
        expect(parsed.snapshot.roomData.lastNewDayReport).toEqual(validReport);
        const merged = mergeSnapshotIntoRoomDoc(
          makeTestRoomDoc(),
          parsed.snapshot,
          1700000010000,
        );
        expect(merged.lastNewDayReport).toEqual(validReport);
      }
    });
  });

  describe('combatLog snapshot parsing and restore normalization', () => {
    it('drops malformed combatLog entries, strips extra keys, and caps at 40 entries', () => {
      const validEntries = Array.from({ length: 45 }, (_, idx) => ({
        id: ` log-${idx + 1} `,
        timestamp: ` 12:${String(idx).padStart(2, '0')} `,
        round: idx + 1.9,
        kind: idx % 2 === 0 ? 'attack' : 'info',
        text: ` Azione ${idx + 1} `,
        extraField: 'drop-me',
      }));
      const rawJson = JSON.stringify({
        format: 'pokerole-live-room-snapshot',
        version: '3.0',
        exportedAt: 1700000000000,
        sourceRoomCode: 'ABC123',
        roomData: {
          players: {},
          wildRoster: [],
          combatLog: [
            null,
            'not-an-object',
            { id: '', timestamp: '12:00', round: 1, kind: 'info', text: 'missing id' },
            { id: 'bad-ts', timestamp: '   ', round: 1, kind: 'info', text: 'blank ts' },
            { id: 'bad-round', timestamp: '12:00', round: '1', kind: 'info', text: 'str round' },
            { id: 'bad-kind', timestamp: '12:00', round: 1, kind: 'unknown', text: 'bad kind' },
            { id: 'bad-text', timestamp: '12:00', round: 1, kind: 'info', text: '   ' },
            ...validEntries,
          ],
        },
      });

      const parsed = parseLiveRoomSnapshotJson(rawJson);
      expect(parsed.ok).toBe(true);
      if (parsed.ok) {
        expect(parsed.snapshot.roomData.combatLog).toHaveLength(40);
        expect(parsed.snapshot.roomData.combatLog[0]).toEqual({
          id: 'log-1',
          timestamp: '12:00',
          round: 1,
          kind: 'attack',
          text: 'Azione 1',
        });
        expect('extraField' in parsed.snapshot.roomData.combatLog[0]!).toBe(false);
        expect(parsed.snapshot.roomData.combatLog[39]?.id).toBe('log-40');
      }
    });

    it('normalizes and caps programmatic combatLog entries in mergeSnapshotIntoRoomDoc', () => {
      const current = makeTestRoomDoc();
      const restored = mergeSnapshotIntoRoomDoc(
        current,
        {
          format: 'pokerole-live-room-snapshot',
          version: '3.0',
          exportedAt: 1700000000000,
          sourceRoomCode: 'OLD999',
          roomData: {
            players: {},
            wildRoster: [],
            campaignJournal: {
              pinnedSummary: '',
              objectives: [],
              entries: [],
              updatedAt: 0,
            },
            extendedCheck: null,
            activeContest: null,
            combatLog: [
              { id: 'bad', timestamp: '12:00', round: Number.NaN, kind: 'info', text: 'bad' },
              {
                id: 'good-1',
                timestamp: '12:01',
                round: -3,
                kind: 'damage',
                text: 'Colpo riuscito',
              },
            ],
          },
        },
        1700000005000,
      );

      expect(restored.arena.combatLog).toEqual([
        {
          id: 'good-1',
          timestamp: '12:01',
          round: 0,
          kind: 'damage',
          text: 'Colpo riuscito',
        },
      ]);
    });
  });
});
