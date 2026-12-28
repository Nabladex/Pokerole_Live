import { describe, expect, it } from 'vitest';
import {
  MAX_OPEN_POTION_UNITS,
  MAX_POKEDEX_SPECIES,
  MAX_TRAINER_BADGES,
  MAX_TRAINER_BADGE_LIST,
  MAX_TRAINER_RIBBONS,
  awardTrainerBadge,
  awardTrainerRibbon,
  markSpeciesCaught,
  markSpeciesSeen,
  normalizePokedexTracker,
  normalizeTrainer,
  sanitizeOpenPotionUnits,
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

  it('caps normalizePokedexTracker at MAX_POKEDEX_SPECIES (1500) while preserving caught-in-seen invariant', () => {
    const oversizedSeen = Array.from({ length: 1600 }, (_, i) => `seen-${i}`);
    const oversizedCaught = Array.from({ length: 1550 }, (_, i) => `caught-${i}`);

    const normalized = normalizePokedexTracker({
      seenSpeciesIds: oversizedSeen,
      caughtSpeciesIds: oversizedCaught,
    });

    expect(normalized.caughtSpeciesIds).toHaveLength(MAX_POKEDEX_SPECIES);
    expect(normalized.seenSpeciesIds).toHaveLength(MAX_POKEDEX_SPECIES);
    const seenSet = new Set(normalized.seenSpeciesIds);
    for (const caughtId of normalized.caughtSpeciesIds) {
      expect(seenSet.has(caughtId)).toBe(true);
    }

    // Partial caught + many non-caught seen keeps all caught and fills remaining slots with seen
    const mixed = normalizePokedexTracker({
      seenSpeciesIds: Array.from({ length: 1600 }, (_, i) => `wild-${i}`),
      caughtSpeciesIds: Array.from({ length: 500 }, (_, i) => `my-caught-${i}`),
    });
    expect(mixed.caughtSpeciesIds).toHaveLength(500);
    expect(mixed.seenSpeciesIds).toHaveLength(MAX_POKEDEX_SPECIES);
    const mixedSeenSet = new Set(mixed.seenSpeciesIds);
    for (const caughtId of mixed.caughtSpeciesIds) {
      expect(mixedSeenSet.has(caughtId)).toBe(true);
    }
    expect(mixedSeenSet.has('wild-0')).toBe(true);
    expect(mixedSeenSet.has('wild-999')).toBe(true);
    expect(mixedSeenSet.has('wild-1000')).toBe(false);

    // markSpeciesSeen and markSpeciesCaught also respect the cap
    const afterSeen = markSpeciesSeen(mixed, 'extra-seen');
    expect(afterSeen.seenSpeciesIds).toHaveLength(MAX_POKEDEX_SPECIES);
    const afterCaught = markSpeciesCaught(mixed, 'extra-caught');
    expect(afterCaught.caughtSpeciesIds).toHaveLength(501);
    expect(afterCaught.seenSpeciesIds).toHaveLength(MAX_POKEDEX_SPECIES);
    expect(afterCaught.seenSpeciesIds).toContain('extra-caught');
  });

  it('trims keys, blocks dangerous/prototype keys, and caps sanitizeOpenPotionUnits at MAX_OPEN_POTION_UNITS (32)', () => {
    const raw: Record<string, unknown> = {
      '  pozione  ': 2,
      ' __proto__ ': 2,
      ' constructor ': 3,
      ' prototype ': 1,
      ' toString ': 4,
      '   ': 2,
      ...Object.fromEntries(
        Array.from({ length: 40 }, (_, i) => [`  potion-${i}  `, i + 1]),
      ),
    };

    const sanitized = sanitizeOpenPotionUnits(raw);
    expect(sanitized).toBeDefined();
    const keys = Object.keys(sanitized ?? {});
    expect(keys).toHaveLength(MAX_OPEN_POTION_UNITS);
    expect(keys[0]).toBe('pozione');
    expect(sanitized?.pozione).toBe(2);
    expect(keys.every((k) => k === k.trim())).toBe(true);
    expect(Object.prototype.hasOwnProperty.call(sanitized, '__proto__')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(sanitized, 'constructor')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(sanitized, 'prototype')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(sanitized, 'toString')).toBe(false);
  });
});
