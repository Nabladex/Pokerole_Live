import { describe, expect, it } from 'vitest';
import {
  calculateCaptureParameters,
  getBallFetchPostBattleBall,
} from './capture';
import {
  calculateDamagePool,
  resolveMoveRecoilDamage,
  resolveReaction,
  rollFleeAttempt,
} from './combat';
import { probabilityAtLeastSuccesses, rollDie } from './dice';
import { rollEnvChallengeEndOfRound } from './environment';
import { getRankBudget, getSpentPoints } from './leveling';
import {
  RANK_CONFIGS,
  RANK_ORDER,
  getRankConfig as getRankConfigFromConfigs,
} from './rankConfigs';
import { calculateDerivedStats, getRankConfig } from './ranks';
import {
  getConfusionRemovedSuccesses,
  rollStatusRecovery,
} from './statuses';
import { awardTrainerBadge, normalizeTrainer } from './trainerNormalize';
import type {
  MoveData,
  PokemonInstance,
  PokemonSpecies,
  PokemonType,
  RankId,
  Trainer,
  TypeChart,
  TypeChartEntry,
} from '../types';

const FIXED_RNG_LOW = () => 0.1;
const FIXED_RNG_HIGH = () => 0.9;

const EMPTY_TYPE_ENTRY: TypeChartEntry = {
  nameIt: 'Normale',
  color: '#a8a878',
  resistances: [],
  weaknesses: [],
  immunities: [],
};

const ALL_TYPES: readonly PokemonType[] = [
  'Normal',
  'Fire',
  'Water',
  'Electric',
  'Grass',
  'Ice',
  'Fight',
  'Poison',
  'Ground',
  'Flying',
  'Psychic',
  'Bug',
  'Rock',
  'Ghost',
  'Dragon',
  'Dark',
  'Steel',
  'Fairy',
];

const EMPTY_TYPE_CHART: TypeChart = Object.fromEntries(
  ALL_TYPES.map((t) => [t, EMPTY_TYPE_ENTRY]),
) as TypeChart;

function makeSpecies(overrides: Partial<PokemonSpecies> = {}): PokemonSpecies {
  return {
    id: 'eevee',
    dexNumber: 133,
    name: 'Eevee',
    types: ['Normal'],
    baseHp: 4,
    suggestedRank: 'starter',
    evolutiveStage: 'First',
    evolutionInfoIt: '',
    heightM: 0.3,
    weightKg: 6.5,
    attributes: {
      strength: { min: 1, max: 5 },
      dexterity: { min: 1, max: 5 },
      vitality: { min: 1, max: 5 },
      special: { min: 1, max: 5 },
      insight: { min: 1, max: 5 },
    },
    abilities: ['adattabilita'],
    descriptionIt: '',
    learnset: [],
    ...overrides,
  };
}

function makePokemon(
  overrides: Partial<PokemonInstance> = {},
): PokemonInstance {
  return {
    instanceId: 'poke-1',
    speciesId: 'eevee',
    nickname: 'Eevee',
    rank: 'rookie',
    abilityId: 'adattabilita',
    nature: 'Ardita',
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
    skills: {
      brawl: 1,
      evasion: 1,
      clash: 1,
      athletic: 1,
    },
    currentHp: 6,
    currentWill: 5,
    trainingPoints: 0,
    happiness: 2,
    loyalty: 2,
    knownMoveIds: ['tackle'],
    statuses: [],
    ...overrides,
  };
}

function makeMove(overrides: Partial<MoveData> = {}): MoveData {
  return {
    id: 'tackle',
    name: 'Tackle',
    nameIt: 'Azione',
    type: 'Normal',
    category: 'Physical',
    power: 2,
    damageAttributes: ['strength'],
    accuracyAttributes: ['dexterity'],
    accuracySkills: ['brawl'],
    target: 'single',
    effectIt: '',
    ...overrides,
  };
}

describe('getRankConfig helper', () => {
  it('re-exports the same helper from rankConfigs.ts and ranks.ts', () => {
    expect(getRankConfig).toBe(getRankConfigFromConfigs);
  });

  it('returns the exact config for every valid RankId', () => {
    for (const rankId of RANK_ORDER) {
      expect(getRankConfig(rankId)).toBe(RANK_CONFIGS[rankId]);
    }
  });

  it('falls back to RANK_CONFIGS.rookie for missing, non-string, unknown, and prototype keys', () => {
    const invalidInputs: unknown[] = [
      undefined,
      null,
      '',
      'legendary',
      'invalid-rank',
      42,
      {},
      [],
      'toString',
      'constructor',
      '__proto__',
      'valueOf',
      'hasOwnProperty',
    ];
    for (const input of invalidInputs) {
      expect(getRankConfig(input)).toBe(RANK_CONFIGS.rookie);
    }
  });
});

describe('trainerNormalize finite guards', () => {
  it('replaces NaN, Infinity, and -Infinity across all six numeric fields in normalizeTrainer', () => {
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      const normalized = normalizeTrainer({
        rank: 'toString' as unknown as RankId,
        throwSkill: bad,
        skills: { throw: bad },
        badges: bad,
        money: bad,
        currentHp: bad,
        currentWill: bad,
        megaCharges: bad,
        strength: bad,
        dexterity: bad,
        vitality: bad,
        insight: bad,
        socialAttributes: {
          tough: bad,
          cool: bad,
          beauty: bad,
          cute: bad,
          clever: bad,
        },
      });

      expect(normalized.rank).toBe('rookie');
      expect(Number.isFinite(normalized.throwSkill)).toBe(true);
      expect(normalized.throwSkill).toBe(2);
      expect(Number.isFinite(normalized.skills?.throw)).toBe(true);
      expect(normalized.skills?.throw).toBe(2);
      expect(Number.isFinite(normalized.badges)).toBe(true);
      expect(normalized.badges).toBe(0);
      expect(Number.isFinite(normalized.money)).toBe(true);
      expect(normalized.money).toBe(2000);
      expect(Number.isFinite(normalized.currentHp)).toBe(true);
      expect(normalized.currentHp).toBe(6);
      expect(Number.isFinite(normalized.currentWill)).toBe(true);
      expect(normalized.currentWill).toBe(5);
      expect(Number.isFinite(normalized.megaCharges)).toBe(true);
      expect(normalized.megaCharges).toBe(10);
    }
  });

  it('preserves valid finite numeric fields in normalizeTrainer', () => {
    const normalized = normalizeTrainer({
      rank: 'master',
      throwSkill: 4,
      badges: 3,
      money: 500,
      currentHp: 5,
      currentWill: 4,
      megaCharges: 7,
    });
    expect(normalized.rank).toBe('master');
    expect(normalized.throwSkill).toBe(4);
    expect(normalized.badges).toBe(3);
    expect(normalized.money).toBe(500);
    expect(normalized.currentHp).toBe(5);
    expect(normalized.currentWill).toBe(4);
    expect(normalized.megaCharges).toBe(7);
  });

  it('never propagates NaN or Infinity in awardTrainerBadge for new, duplicate, or empty badges', () => {
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      const baseTrainer: Trainer = normalizeTrainer({
        badgeList: [{ id: 'badge-sasso', name: 'Sasso' }],
      });
      const corrupted: Trainer = { ...baseTrainer, badges: bad };

      const emptyRes = awardTrainerBadge(corrupted, '   ');
      expect(emptyRes.added).toBe(false);
      expect(Number.isFinite(emptyRes.totalBadges)).toBe(true);
      expect(emptyRes.totalBadges).toBe(1);
      expect(Number.isFinite(emptyRes.trainer.badges)).toBe(true);
      expect(emptyRes.trainer.badges).toBe(1);

      const dupRes = awardTrainerBadge(corrupted, 'Sasso');
      expect(dupRes.added).toBe(false);
      expect(Number.isFinite(dupRes.totalBadges)).toBe(true);
      expect(dupRes.totalBadges).toBe(1);
      expect(Number.isFinite(dupRes.trainer.badges)).toBe(true);

      const addedRes = awardTrainerBadge(corrupted, 'Cascata');
      expect(addedRes.added).toBe(true);
      expect(Number.isFinite(addedRes.totalBadges)).toBe(true);
      expect(addedRes.totalBadges).toBe(2);
      expect(Number.isFinite(addedRes.trainer.badges)).toBe(true);
      expect(addedRes.trainer.badges).toBe(2);
    }
  });
});

describe('dice finite guards and log-space probability', () => {
  it('rollDie returns an integer in [1, 6] when rng returns NaN, Infinity, or -Infinity', () => {
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      const face = rollDie(() => bad);
      expect(Number.isInteger(face)).toBe(true);
      expect(face).toBeGreaterThanOrEqual(1);
      expect(face).toBeLessThanOrEqual(6);
    }
    expect(rollDie(() => 0)).toBe(1);
    expect(rollDie(() => 0.999)).toBe(6);
  });

  it('probabilityAtLeastSuccesses handles NaN and Infinity inputs consistently without returning NaN', () => {
    expect(probabilityAtLeastSuccesses(Number.NaN, 2)).toBe(0);
    expect(probabilityAtLeastSuccesses(5, Number.NaN)).toBe(0);
    expect(probabilityAtLeastSuccesses(Number.NaN, Number.NaN)).toBe(0);
    expect(probabilityAtLeastSuccesses(Number.NaN, 0)).toBe(0);
    expect(probabilityAtLeastSuccesses(5, Number.POSITIVE_INFINITY)).toBe(0);
    expect(probabilityAtLeastSuccesses(5, Number.NEGATIVE_INFINITY)).toBe(1);
    expect(probabilityAtLeastSuccesses(Number.NEGATIVE_INFINITY, 1)).toBe(0);
    expect(probabilityAtLeastSuccesses(Number.POSITIVE_INFINITY, 5)).toBe(1);
  });

  it('probabilityAtLeastSuccesses computes accurate finite probabilities in log space for diceCount >= 1024', () => {
    const p1024 = probabilityAtLeastSuccesses(1024, 512);
    expect(Number.isFinite(p1024)).toBe(true);
    expect(p1024).toBeGreaterThan(0.5);
    expect(p1024).toBeLessThan(0.52);

    const p2000 = probabilityAtLeastSuccesses(2000, 1000);
    expect(Number.isFinite(p2000)).toBe(true);
    expect(p2000).toBeGreaterThan(0.5);
    expect(p2000).toBeLessThan(0.52);

    expect(probabilityAtLeastSuccesses(4, 2)).toBeCloseTo(11 / 16, 10);
    expect(probabilityAtLeastSuccesses(4, 0)).toBe(1);
    expect(probabilityAtLeastSuccesses(4, 5)).toBe(0);
    expect(probabilityAtLeastSuccesses(1, 1)).toBeCloseTo(0.5, 10);
  });
});

describe('resolveMoveRecoilDamage finite guard', () => {
  it('returns triggered: false and diceCount: 0 when rolledSuccesses is NaN or non-finite', () => {
    const recoilMove = makeMove({
      id: 'double-edge',
      name: 'Double-Edge',
      nameIt: 'Sdoppiatore',
      effectIt: 'Contraccolpo.',
    });
    const normalAttacker = makePokemon();
    const magicGuardAttacker = makePokemon({ abilityId: 'magic-guard' });

    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      for (const attacker of [normalAttacker, magicGuardAttacker]) {
        const res = resolveMoveRecoilDamage({
          move: recoilMove,
          attacker,
          damageResult: {
            rolledSuccesses: bad,
            breakdown: {
              isSupport: false,
              immune: false,
            } as unknown as Parameters<
              typeof resolveMoveRecoilDamage
            >[0]['damageResult']['breakdown'],
          },
          rng: FIXED_RNG_HIGH,
        });

        expect(res.triggered).toBe(false);
        expect(res.blockedByMagicGuard).toBe(false);
        expect(res.diceCount).toBe(0);
        expect(res.roll).toBeNull();
        expect(res.recoilDamage).toBe(0);
      }
    }
  });
});

describe('unknown rank string fallback across all six affected engine modules', () => {
  const unknownRanks = ['unknown-legacy-rank', 'toString', 'constructor'] as unknown as RankId[];

  it('completes without throwing for calculateDerivedStats, resolveReaction, calculateDamagePool, and rollFleeAttempt', () => {
    const species = makeSpecies();
    const move = makeMove();

    for (const badRank of unknownRanks) {
      const unknownMon = makePokemon({ rank: badRank });
      const rookieMon = makePokemon({ rank: 'rookie' });

      const derivedUnknown = calculateDerivedStats(unknownMon, species, 'videogame');
      const derivedRookie = calculateDerivedStats(rookieMon, species, 'videogame');
      expect(derivedUnknown).toEqual(derivedRookie);

      const evadeRes = resolveReaction(
        'evasion',
        unknownMon,
        species,
        species,
        1,
        move,
        'videogame',
        EMPTY_TYPE_CHART,
        undefined,
        FIXED_RNG_HIGH,
      );
      expect(evadeRes.allowed).toBe(true);
      expect(Number.isFinite(evadeRes.dicePool)).toBe(true);

      const clashRes = resolveReaction(
        'clash',
        unknownMon,
        species,
        species,
        1,
        move,
        'videogame',
        EMPTY_TYPE_CHART,
        { clashMove: move },
        FIXED_RNG_HIGH,
      );
      expect(clashRes.allowed).toBe(true);
      expect(Number.isFinite(clashRes.dicePool)).toBe(true);

      const damageBreakdown = calculateDamagePool(
        {
          attacker: unknownMon,
          attackerSpecies: species,
          defender: unknownMon,
          defenderSpecies: species,
          move,
          defenseMode: 'videogame',
        },
        EMPTY_TYPE_CHART,
      );
      expect(Number.isFinite(damageBreakdown.finalDicePool)).toBe(true);

      const fleeRes = rollFleeAttempt(unknownMon, unknownMon, FIXED_RNG_HIGH);
      expect(Number.isFinite(fleeRes.runnerRoll.diceCount)).toBe(true);
      expect(Number.isFinite(fleeRes.opponentRoll.diceCount)).toBe(true);
    }
  });

  it('completes without throwing for getRankBudget and getSpentPoints in leveling.ts', () => {
    const species = makeSpecies();
    for (const badRank of unknownRanks) {
      const budget = getRankBudget(badRank);
      expect(budget).toEqual(getRankBudget('rookie'));

      const spent = getSpentPoints(makePokemon({ rank: badRank }), species);
      expect(spent.attributePointsBudget).toBe(RANK_CONFIGS.rookie.attributePoints);
    }
  });

  it('completes without throwing for getConfusionRemovedSuccesses and rollStatusRecovery in statuses.ts', () => {
    for (const badRank of unknownRanks) {
      expect(getConfusionRemovedSuccesses(badRank)).toBe(
        getConfusionRemovedSuccesses('rookie'),
      );

      const confusedMon = makePokemon({
        rank: badRank,
        statuses: [
          { id: 'infatuation', roundsElapsed: 0, treatmentSuccesses: 0 },
        ],
      });
      const recRes = rollStatusRecovery(confusedMon, 'infatuation', FIXED_RNG_HIGH);
      expect(Number.isFinite(recRes.roll.diceCount)).toBe(true);
    }
  });

  it('completes without throwing for calculateCaptureParameters and getBallFetchPostBattleBall in capture.ts', () => {
    const species = makeSpecies();
    for (const badRank of unknownRanks) {
      const wildMon = makePokemon({ rank: badRank });
      const params = calculateCaptureParameters(wildMon, species, 'poke-ball');
      expect(params.requiredSuccesses).toBe(RANK_CONFIGS.rookie.catchRequired);
      expect(Number.isFinite(params.probability)).toBe(true);

      const ballFetch = getBallFetchPostBattleBall(badRank);
      expect(ballFetch.ballId).toBe('poke-ball');
      expect(ballFetch.noteIt).toContain(RANK_CONFIGS.rookie.nameIt);
    }
  });

  it('completes without throwing for rollEnvChallengeEndOfRound in environment.ts', () => {
    const species = makeSpecies({ types: ['Normal'] });
    for (const badRank of unknownRanks) {
      const mon = makePokemon({ rank: badRank });
      const envRes = rollEnvChallengeEndOfRound(
        mon,
        species,
        'elevated-platforms',
        FIXED_RNG_LOW,
      );
      expect(envRes.triggered).toBe(true);
      expect(envRes.damageToApply).toBe(2);
    }
  });

  it('calculateDerivedStats returns all-finite stats even when Pokemon attributes, skills, or vitamin bonuses are non-finite', () => {
    const species = makeSpecies({ baseHp: Number.NaN });
    const corruptedMon = makePokemon({
      attributes: {
        strength: Number.NaN,
        dexterity: Number.POSITIVE_INFINITY,
        vitality: Number.NEGATIVE_INFINITY,
        special: Number.NaN,
        insight: Number.POSITIVE_INFINITY,
      },
      skills: {
        brawl: Number.NaN,
        evasion: Number.POSITIVE_INFINITY,
        clash: Number.NEGATIVE_INFINITY,
        alert: Number.NaN,
      },
      vitaminHpBonus: Number.NaN,
      vitaminDefenseBonus: Number.POSITIVE_INFINITY,
      vitaminSpDefenseBonus: Number.NEGATIVE_INFINITY,
      vitaminWillBonus: Number.NaN,
      currentHp: Number.NaN,
    });

    const stats = calculateDerivedStats(corruptedMon, species, 'videogame');
    expect(Number.isFinite(stats.maxHp)).toBe(true);
    expect(Number.isFinite(stats.maxWill)).toBe(true);
    expect(Number.isFinite(stats.baseInitiative)).toBe(true);
    expect(Number.isFinite(stats.effectiveDefense)).toBe(true);
    expect(Number.isFinite(stats.effectiveSpDefense)).toBe(true);
    expect(Number.isFinite(stats.evasionPool)).toBe(true);
    expect(Number.isFinite(stats.clashPhysicalPool)).toBe(true);
    expect(Number.isFinite(stats.clashSpecialPool)).toBe(true);
    expect(Number.isFinite(stats.maxKnownMoves)).toBe(true);
    expect(Number.isFinite(stats.pain.penalty)).toBe(true);
    expect(stats.maxHp).toBeGreaterThanOrEqual(1);
    expect(stats.maxWill).toBeGreaterThanOrEqual(1);
  });
});
