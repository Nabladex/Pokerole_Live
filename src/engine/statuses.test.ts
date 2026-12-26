import { describe, expect, it } from 'vitest';
import { RANK_CONFIGS, RANK_ORDER } from './rankConfigs';
import { getConfusionRemovedSuccesses } from './statuses';
import type { RankId } from '../types';

describe('statuses.ts helpers', () => {
  describe('getConfusionRemovedSuccesses', () => {
    it('maps all 8 ranks in RANK_CONFIGS to the Corebook confusion penalty breakpoints', () => {
      const expectedByRank: Record<RankId, number> = {
        starter: 1,
        rookie: 1,
        standard: 1,
        advanced: 2,
        expert: 2,
        ace: 2,
        master: 3,
        champion: 3,
      };

      expect(Object.keys(RANK_CONFIGS)).toHaveLength(8);
      expect(RANK_ORDER).toHaveLength(8);

      for (const rank of RANK_ORDER) {
        expect(getConfusionRemovedSuccesses(rank)).toBe(expectedByRank[rank]);
      }
    });

    it('returns 1 for tier <= 3, 2 for tier 4..6, and 3 for tier > 6', () => {
      expect(getConfusionRemovedSuccesses('starter')).toBe(1);
      expect(getConfusionRemovedSuccesses('rookie')).toBe(1);
      expect(getConfusionRemovedSuccesses('standard')).toBe(1);

      expect(getConfusionRemovedSuccesses('advanced')).toBe(2);
      expect(getConfusionRemovedSuccesses('expert')).toBe(2);
      expect(getConfusionRemovedSuccesses('ace')).toBe(2);

      expect(getConfusionRemovedSuccesses('master')).toBe(3);
      expect(getConfusionRemovedSuccesses('champion')).toBe(3);
    });
  });
});
