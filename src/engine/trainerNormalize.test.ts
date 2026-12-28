import { describe, expect, it } from 'vitest';
import {
  MAX_TRAINER_BADGES,
  MAX_TRAINER_BADGE_LIST,
  MAX_TRAINER_RIBBONS,
  awardTrainerBadge,
  awardTrainerRibbon,
  normalizeTrainer,
} from './trainerNormalize';

describe('trainerNormalize badge and ribbon bounds', () => {
  it('enforces MAX_TRAINER_BADGE_LIST (100) and MAX_TRAINER_BADGES (100) in awardTrainerBadge', () => {
    const fullList = Array.from({ length: MAX_TRAINER_BADGE_LIST }, (_, i) => ({
      id: `badge-${i}`,
      name: `Medaglia ${i}`,
    }));
    const trainerAtListCap = normalizeTrainer({
      badges: MAX_TRAINER_BADGES,
      badgeList: fullList,
    });

    const cappedListRes = awardTrainerBadge(trainerAtListCap, 'Medaglia 100');
    expect(cappedListRes.added).toBe(false);
    expect(cappedListRes.capped).toBe(true);
    expect(cappedListRes.totalBadges).toBe(MAX_TRAINER_BADGES);
    expect(cappedListRes.trainer.badgeList).toHaveLength(MAX_TRAINER_BADGE_LIST);

    // Duplicate of an existing badge at cap is reported as duplicate (not capped)
    const dupAtCapRes = awardTrainerBadge(trainerAtListCap, 'medaglia 0');
    expect(dupAtCapRes.added).toBe(false);
    expect(dupAtCapRes.capped).toBeUndefined();
    expect(dupAtCapRes.totalBadges).toBe(MAX_TRAINER_BADGES);

    // Count already at 100 even when badgeList has fewer entries
    const trainerAtCountCap = normalizeTrainer({
      badges: MAX_TRAINER_BADGES,
      badgeList: [{ id: 'badge-0', name: 'Medaglia 0' }],
    });
    const cappedCountRes = awardTrainerBadge(trainerAtCountCap, 'Medaglia Nuova');
    expect(cappedCountRes.added).toBe(false);
    expect(cappedCountRes.capped).toBe(true);
    expect(cappedCountRes.totalBadges).toBe(MAX_TRAINER_BADGES);
    expect(cappedCountRes.trainer.badgeList).toHaveLength(1);

    // Adding the 100th badge succeeds
    const trainerAt99 = normalizeTrainer({
      badges: 99,
      badgeList: fullList.slice(0, 99),
    });
    const hundredth = awardTrainerBadge(trainerAt99, 'Medaglia Finale');
    expect(hundredth.added).toBe(true);
    expect(hundredth.capped).toBeUndefined();
    expect(hundredth.totalBadges).toBe(MAX_TRAINER_BADGES);
    expect(hundredth.trainer.badgeList).toHaveLength(MAX_TRAINER_BADGE_LIST);
  });

  it('enforces MAX_TRAINER_RIBBONS (100) in awardTrainerRibbon', () => {
    const fullRibbons = Array.from(
      { length: MAX_TRAINER_RIBBONS },
      (_, i) => `Fiocco ${i}`,
    );
    const trainerAtCap = normalizeTrainer({ ribbons: fullRibbons });

    const cappedRes = awardTrainerRibbon(trainerAtCap, 'Fiocco 100');
    expect(cappedRes.added).toBe(false);
    expect(cappedRes.capped).toBe(true);
    expect(cappedRes.totalRibbons).toBe(MAX_TRAINER_RIBBONS);
    expect(cappedRes.trainer.ribbons).toHaveLength(MAX_TRAINER_RIBBONS);

    // Adding the 100th ribbon succeeds
    const trainerAt99 = normalizeTrainer({ ribbons: fullRibbons.slice(0, 99) });
    const hundredth = awardTrainerRibbon(trainerAt99, 'Fiocco Finale');
    expect(hundredth.added).toBe(true);
    expect(hundredth.capped).toBeUndefined();
    expect(hundredth.totalRibbons).toBe(MAX_TRAINER_RIBBONS);
    expect(hundredth.trainer.ribbons).toHaveLength(MAX_TRAINER_RIBBONS);
  });
});
