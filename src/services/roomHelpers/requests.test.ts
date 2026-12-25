import { describe, expect, it } from 'vitest';
import {
  createMasterActionRequest,
  formatMasterRequestClosedLog,
  formatMasterRequestCompletionLog,
  formatMasterRequestLog,
  isMasterRequestTargeting,
} from './requests';

describe('roomHelpers/requests', () => {
  describe('isMasterRequestTargeting', () => {
    it('returns false when request is null or undefined', () => {
      expect(isMasterRequestTargeting(null, 'p1')).toBe(false);
      expect(isMasterRequestTargeting(undefined, 'p1')).toBe(false);
    });

    it('matches broadcast ("all") and targeted player lists', () => {
      const broadcast = createMasterActionRequest(
        {
          kind: 'skill_check',
          subject: 'trainer',
          targetPlayerIds: 'all',
          reason: 'Percezione nella grotta',
        },
        1700000000000,
      );
      expect(isMasterRequestTargeting(broadcast, 'p1')).toBe(true);
      expect(isMasterRequestTargeting(broadcast, 'p99')).toBe(true);

      const targeted = createMasterActionRequest(
        {
          kind: 'switch_pokemon',
          action: 'switch',
          subject: 'pokemon',
          targetPlayerIds: ['p1', 'p2'],
          reason: 'Sostituisci il Pokémon KO',
        },
        1700000000000,
      );
      expect(isMasterRequestTargeting(targeted, 'p1')).toBe(true);
      expect(isMasterRequestTargeting(targeted, 'p3')).toBe(false);
    });
  });

  describe('formatMasterRequestLog / CompletionLog / ClosedLog', () => {
    it('formats request, completion, and closure log strings cleanly', () => {
      const reqAll = createMasterActionRequest(
        {
          kind: 'skill_check',
          subject: 'trainer',
          targetPlayerIds: 'all',
          reason: '  Attraversare il ponte  ',
        },
        1700000000000,
      );
      expect(formatMasterRequestLog(reqAll)).toContain('Prova abilità');
      expect(formatMasterRequestLog(reqAll)).toContain('Allenatore, tutti');
      expect(formatMasterRequestLog(reqAll)).toContain(': Attraversare il ponte');

      const reqSubset = createMasterActionRequest(
        {
          kind: 'arena_reaction',
          reaction: 'dodge',
          subject: 'pokemon',
          targetPlayerIds: ['p1'],
          reason: '   ',
        },
        1700000000000,
      );
      expect(formatMasterRequestLog(reqSubset)).toContain('Pokémon, 1 giocatore/i');
      expect(formatMasterRequestLog(reqSubset).endsWith(')')).toBe(true);

      expect(formatMasterRequestCompletionLog(reqAll, 'Ash', ' 3 successi ')).toContain(
        'Ash ha completato "Prova abilità": 3 successi',
      );
      expect(formatMasterRequestCompletionLog(reqAll, 'Misty')).toBe(
        '✅ Misty ha completato "Prova abilità"',
      );

      expect(formatMasterRequestClosedLog(reqSubset)).toBe(
        '🚫 Il Master ha chiuso la richiesta "Reazione in Arena"',
      );
    });
  });
});
