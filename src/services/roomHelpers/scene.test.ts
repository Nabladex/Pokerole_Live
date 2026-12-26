import { describe, expect, it } from 'vitest';
import { makeTestRoomDoc } from '../firestoreTestHarness';
import { createEmptyArenaState } from './normalize';
import {
  applyBattleFormationInArena,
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
});
