import { describe, expect, it } from 'vitest';
import {
  MAX_BATTLE_HEAL_PER_ROUND,
  evaluateBattleHealRoundCap,
  evaluateNextDayHealLock,
  resolveBattleHealWithCap,
} from '../battleHealCap';
import type { PokemonInstance } from '../../types/entities';

function makePokemon(overrides: Partial<PokemonInstance> = {}): PokemonInstance {
  return {
    instanceId: 'mon-1',
    speciesId: 'bulbasaur',
    nickname: 'Bulba',
    rank: 'starter',
    currentHp: 5,
    currentWill: 3,
    attributes: {
      strength: 2,
      dexterity: 2,
      vitality: 2,
      special: 2,
      insight: 2,
    },
    skills: {
      brawl: 1,
      channel: 1,
      clash: 1,
      evasion: 1,
      alert: 1,
      athletic: 1,
      nature: 1,
      stealth: 0,
      allure: 0,
      etiquette: 0,
      intimidate: 0,
      perform: 0,
      crafts: 0,
      lore: 0,
      medicine: 0,
      science: 0,
    },
    social: {
      tough: 1,
      cool: 1,
      beauty: 1,
      cute: 1,
      clever: 1,
    },
    knownMoveIds: ['tackle'],
    statuses: [],
    heldItem: null,
    ...overrides,
  } as unknown as PokemonInstance;
}

describe('evaluateNextDayHealLock', () => {
  it('allows healing when healLockedUntilNextDay is not set', () => {
    const res = evaluateNextDayHealLock({
      nickname: 'Bulba',
      healLockedUntilNextDay: false,
    });
    expect(res).toEqual({
      locked: false,
      blocked: false,
      overridden: false,
    });
  });

  it('blocks healing when healLockedUntilNextDay is active without Master override', () => {
    const res = evaluateNextDayHealLock({
      nickname: 'Bulba',
      healLockedUntilNextDay: true,
    });
    expect(res.locked).toBe(true);
    expect(res.blocked).toBe(true);
    expect(res.overridden).toBe(false);
    expect(res.warningIt).toContain('Pozione Max o Ricarica Totale');
    expect(res.warningIt).toContain('Override Master');
  });

  it('overrides the next-day lock when masterOverride is true', () => {
    const res = evaluateNextDayHealLock(
      {
        nickname: 'Bulba',
        healLockedUntilNextDay: true,
      },
      { masterOverride: true },
    );
    expect(res.locked).toBe(true);
    expect(res.blocked).toBe(false);
    expect(res.overridden).toBe(true);
    expect(res.warningIt).toContain('Override Master');
    expect(res.warningIt).toContain('Bulba');
  });
});

describe('evaluateBattleHealRoundCap', () => {
  it('allows healing within remaining budget and caps/blocks above MAX_BATTLE_HEAL_PER_ROUND', () => {
    const within = evaluateBattleHealRoundCap({
      pokemonNickname: 'Bulba',
      alreadyHealedThisRound: 1,
      requestedHeal: 2,
    });
    expect(within).toEqual({
      alreadyHealed: 1,
      remainingBudget: 2,
      allowedHeal: 2,
      blocked: false,
      wasCapped: false,
      overridden: false,
    });

    const capped = evaluateBattleHealRoundCap({
      pokemonNickname: 'Bulba',
      alreadyHealedThisRound: 1,
      requestedHeal: 4,
    });
    expect(capped.allowedHeal).toBe(2);
    expect(capped.blocked).toBe(false);
    expect(capped.wasCapped).toBe(true);
    expect(capped.warningIt).toContain('ridotta da 4 a 2 PS');

    const blocked = evaluateBattleHealRoundCap({
      pokemonNickname: 'Bulba',
      alreadyHealedThisRound: MAX_BATTLE_HEAL_PER_ROUND,
      requestedHeal: 2,
    });
    expect(blocked.allowedHeal).toBe(0);
    expect(blocked.remainingBudget).toBe(0);
    expect(blocked.blocked).toBe(true);
    expect(blocked.wasCapped).toBe(true);
    expect(blocked.warningIt).toContain('ridotta da 2 a 0 PS');
  });

  it('supports official exceptions, Master overrides, and unità warnings', () => {
    const exception = evaluateBattleHealRoundCap({
      pokemonNickname: 'Bulba',
      alreadyHealedThisRound: 3,
      requestedHeal: 6,
      isOfficialException: true,
    });
    expect(exception.allowedHeal).toBe(6);
    expect(exception.blocked).toBe(false);
    expect(exception.wasCapped).toBe(false);
    expect(exception.warningIt).toBeUndefined();

    const masterUnit = evaluateBattleHealRoundCap({
      pokemonNickname: 'Bulba',
      alreadyHealedThisRound: 1,
      requestedHeal: 4,
      sourceLabelIt: 'Pozione',
      unitLabelIt: 'unità',
      masterOverride: true,
    });
    expect(masterUnit.allowedHeal).toBe(4);
    expect(masterUnit.overridden).toBe(true);
    expect(masterUnit.warningIt).toContain('Override Master: Pozione');

    const cappedUnit = evaluateBattleHealRoundCap({
      pokemonNickname: 'Bulba',
      alreadyHealedThisRound: 1,
      requestedHeal: 4,
      sourceLabelIt: 'Pozione',
      unitLabelIt: 'unità',
    });
    expect(cappedUnit.allowedHeal).toBe(2);
    expect(cappedUnit.wasCapped).toBe(true);
    expect(cappedUnit.warningIt).toContain('ridotta a 2 unità');
  });

  it('sanitizes NaN, Infinity, -Infinity, and negative inputs to finite non-negative integers', () => {
    for (const badValue of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -5]) {
      const res = evaluateBattleHealRoundCap({
        pokemonNickname: 'Bulba',
        alreadyHealedThisRound: badValue,
        requestedHeal: badValue,
      });
      expect(Number.isFinite(res.alreadyHealed)).toBe(true);
      expect(Number.isFinite(res.remainingBudget)).toBe(true);
      expect(Number.isFinite(res.allowedHeal)).toBe(true);
      expect(res.alreadyHealed).toBe(0);
      expect(res.remainingBudget).toBe(MAX_BATTLE_HEAL_PER_ROUND);
      expect(res.allowedHeal).toBe(0);
      expect(res.blocked).toBe(false);
      expect(res.wasCapped).toBe(false);
      expect(res.warningIt).toBeUndefined();
    }

    const nanPriorWithValidRequest = evaluateBattleHealRoundCap({
      pokemonNickname: 'Bulba',
      alreadyHealedThisRound: Number.NaN,
      requestedHeal: 2.9,
    });
    expect(nanPriorWithValidRequest.alreadyHealed).toBe(0);
    expect(nanPriorWithValidRequest.remainingBudget).toBe(MAX_BATTLE_HEAL_PER_ROUND);
    expect(nanPriorWithValidRequest.allowedHeal).toBe(2);
  });
});

describe('resolveBattleHealWithCap — finite guards', () => {
  it('rejects requestedHealHp NaN, Infinity, and -Infinity with 0 HP healed and no NaN warning', () => {
    const mon = makePokemon({ currentHp: 4, battleHpHealedThisRound: 0 });
    for (const badHeal of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -3]) {
      const res = resolveBattleHealWithCap({
        pokemon: mon,
        maxHp: 12,
        requestedHealHp: badHeal,
        sourceLabelIt: 'Ripresa',
      });
      expect(res.appliedHealHp).toBe(0);
      expect(res.requestedHealHp).toBe(0);
      expect(res.previousHealedThisRound).toBe(0);
      expect(res.nextHealedThisRound).toBe(0);
      expect(res.wasCapped).toBe(false);
      expect(res.updatedPokemon).toBe(mon);
      expect(res.updatedPokemon.currentHp).toBe(4);
      expect(res.softWarningIt).toBeUndefined();
      expect(res.noteIt).toBeUndefined();
    }
  });

  it('treats battleHpHealedThisRound: NaN or Infinity as 0 and produces finite totals', () => {
    for (const badPrior of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -2]) {
      const mon = makePokemon({
        currentHp: 4,
        battleHpHealedThisRound: badPrior,
      });
      const res = resolveBattleHealWithCap({
        pokemon: mon,
        maxHp: 12,
        requestedHealHp: 2,
        sourceLabelIt: 'Sintesi',
      });
      expect(res.previousHealedThisRound).toBe(0);
      expect(res.appliedHealHp).toBe(2);
      expect(res.nextHealedThisRound).toBe(2);
      expect(res.updatedPokemon.currentHp).toBe(6);
      expect(res.updatedPokemon.battleHpHealedThisRound).toBe(2);
      expect(res.noteIt).not.toContain('NaN');
    }
  });

  it('guards non-finite maxHp and currentHp without corrupting HP or emitting NaN', () => {
    const nanHpMon = makePokemon({ currentHp: Number.NaN });
    const nanHpRes = resolveBattleHealWithCap({
      pokemon: nanHpMon,
      maxHp: 12,
      requestedHealHp: 2,
      sourceLabelIt: 'Ripresa',
    });
    expect(nanHpRes.appliedHealHp).toBe(0);
    expect(nanHpRes.updatedPokemon).toBe(nanHpMon);
    expect(nanHpRes.softWarningIt).toBeUndefined();

    const validMon = makePokemon({ currentHp: 5 });
    for (const badMaxHp of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      const res = resolveBattleHealWithCap({
        pokemon: validMon,
        maxHp: badMaxHp,
        requestedHealHp: 2,
        sourceLabelIt: 'Ripresa',
      });
      expect(res.appliedHealHp).toBe(0);
      expect(res.updatedPokemon.currentHp).toBe(5);
      expect(res.nextHealedThisRound).toBe(0);
      expect(res.softWarningIt).toBeUndefined();
    }
  });
});
