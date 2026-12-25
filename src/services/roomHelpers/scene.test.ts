import { describe, expect, it } from 'vitest';
import { createEmptyArenaState } from './normalize';
import { applyBattleFormationInArena } from './scene';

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
});
