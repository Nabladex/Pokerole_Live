import { describe, expect, it } from 'vitest';
import {
  advanceIceFaceEndOfRound,
  shouldRestoreIceFace,
} from './abilities';
import { getReactionBaseDamagePool } from './moveFormulas';

describe('Engine finite numeric guards (Ice Face & Reaction Damage Pool)', () => {
  it('advanceIceFaceEndOfRound and shouldRestoreIceFace handle NaN, Infinity, -Infinity, and negative iceFaceHailRounds safely', () => {
    for (const badRounds of [
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
      -3,
    ]) {
      const eiscue = {
        instanceId: 'eiscue-1',
        speciesId: 'eiscue',
        nickname: 'Eiscue',
        rank: 'standard' as const,
        nature: 'Allegra',
        abilityId: 'gelofaccia',
        attributes: {
          strength: 2,
          dexterity: 2,
          vitality: 2,
          special: 2,
          insight: 2,
        },
        socialAttributes: {
          tough: 1,
          cool: 1,
          beauty: 1,
          cute: 1,
          clever: 1,
        },
        skills: {},
        currentHp: 6,
        currentWill: 4,
        trainingPoints: 0,
        happiness: 2,
        loyalty: 2,
        knownMoveIds: [],
        statuses: [],
        iceFaceBroken: true,
        iceFaceHp: 0,
        iceFaceHailRounds: badRounds,
      };

      expect(shouldRestoreIceFace(eiscue, 'hail')).toBe(false);

      const step1 = advanceIceFaceEndOfRound(eiscue, 'hail');
      expect(step1.restored).toBe(false);
      expect(step1.updatedPokemon.iceFaceHailRounds).toBe(1);

      const step2 = advanceIceFaceEndOfRound(step1.updatedPokemon, 'hail');
      expect(step2.restored).toBe(true);
      expect(step2.updatedPokemon.iceFaceBroken).toBe(false);
      expect(step2.updatedPokemon.iceFaceHp).toBe(2);
      expect(step2.updatedPokemon.iceFaceHailRounds).toBeUndefined();
    }
  });

  it('getReactionBaseDamagePool handles NaN, Infinity, -Infinity, and negative amount/damagePoolRolled safely', () => {
    expect(
      getReactionBaseDamagePool({
        amount: Number.NaN,
        category: 'physical',
      }),
    ).toBe(0);
    expect(
      getReactionBaseDamagePool({
        amount: Number.POSITIVE_INFINITY,
        category: 'physical',
      }),
    ).toBe(0);
    expect(
      getReactionBaseDamagePool({
        amount: Number.NEGATIVE_INFINITY,
        category: 'special',
      }),
    ).toBe(0);
    expect(
      getReactionBaseDamagePool({
        amount: -5,
        damagePoolRolled: Number.POSITIVE_INFINITY,
        category: 'special',
      }),
    ).toBe(0);
    expect(
      getReactionBaseDamagePool({
        amount: 7.9,
        damagePoolRolled: Number.NaN,
        category: 'physical',
      }),
    ).toBe(7);
    expect(
      getReactionBaseDamagePool({
        amount: 4,
        damagePoolRolled: 9.8,
        category: 'special',
      }),
    ).toBe(9);
  });
});
