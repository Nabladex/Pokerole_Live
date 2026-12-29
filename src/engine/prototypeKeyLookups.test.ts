import { describe, expect, it } from 'vitest';
import type {
  ItemData,
  MoveData,
  PokeBallId,
  PokemonInstance,
  PokemonSpecies,
  RankId,
  Trainer,
  TrainerAgeGroup,
  TrainerSkillKey,
} from '../types';
import { getOwnRecordValue, isSafeRecordKey } from '../utils/recordGuards';
import {
  canStealItemWithFrisk,
  detectEntryAbilityPrompt,
  normalizeAbilityId,
} from './abilities';
import {
  POKEBALL_CONFIGS,
  calculateCaptureParameters,
  getBallFetchPostBattleBall,
  getPokeBallConfig,
  isPokeBallId,
} from './capture';
import { detectTwoTurnMove, resolvePostMoveEffects } from './combat';
import {
  getHeldItemBattleMetadata,
  getHeldItemEffect,
  isHeldItemActive,
  tryTriggerHeldBerry,
} from './heldItems';
import {
  findPreEvolutionSpecies,
  getEvolutionReadiness,
  parseEvolutionRequirement,
  rankUpPokemon,
  resolveEvolutionItemConsumption,
} from './leveling';
import {
  getDisobedienceStatus,
  rollPokemonManeuver,
  rollTrainerManeuver,
} from './maneuvers';
import { runTrainingSession } from './outOfCombat';
import {
  RANK_CONFIGS,
  findRankConfig,
  getRankConfig,
  isRankId,
} from './rankConfigs';
import { getNarrativeAbilityReminders } from './sceneClock';
import {
  calculateTrainerDerivedStats,
  getTrainerAgeConfig,
  getTrainerSkillLabelIt,
  isTrainerAgeGroup,
  isTrainerSkillKey,
  normalizeTrainer,
  rollPokemonSkillCheck,
  rollTrainerSkillCheck,
} from './trainer';
import {
  getMorphosynchroInfo,
  getTrainerFallbackWill,
  getZCrystalType,
  resolveCombatStatCap,
} from './transformations';
import { detectWeatherFromMove } from './weather';

const PROTOTYPE_KEYS = ['__proto__', 'constructor', 'prototype', 'toString'] as const;
const INVALID_KEYS = [...PROTOTYPE_KEYS, 'unknown-key', ''] as const;

const TEST_SPECIES: PokemonSpecies = {
  id: 'pikachu',
  dexNumber: 25,
  name: 'Pikachu',
  types: ['Electric'],
  baseHp: 3,
  attributes: {
    strength: { min: 1, max: 5 },
    dexterity: { min: 1, max: 6 },
    vitality: { min: 1, max: 5 },
    special: { min: 1, max: 5 },
    insight: { min: 1, max: 5 },
  },
  abilities: ['Static'],
  learnset: [],
  suggestedRank: 'rookie',
  evolutiveStage: 'Second',
  evolutionInfoIt: '',
  heightM: 0.4,
  weightKg: 6,
  descriptionIt: 'Test species',
};

function makePokemon(overrides: Partial<PokemonInstance> = {}): PokemonInstance {
  return {
    instanceId: 'pk-test-1',
    speciesId: 'pikachu',
    nickname: 'Pika',
    rank: 'rookie',
    nature: 'Audace',
    abilityId: 'static',
    attributes: {
      strength: 2,
      dexterity: 3,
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
      channel: 1,
      clash: 1,
      evasion: 1,
      alert: 1,
      athletic: 1,
      nature: 0,
      stealth: 0,
      charm: 0,
      etiquette: 0,
      intimidate: 0,
      perform: 0,
    },
    knownMoveIds: [],
    currentHp: 5,
    currentWill: 5,
    statuses: [],
    happiness: 3,
    loyalty: 3,
    trainingPoints: 0,
    ...overrides,
  };
}

function makeTrainer(overrides: Partial<Trainer> = {}): Trainer {
  return normalizeTrainer({
    name: 'Ash',
    rank: 'rookie',
    ageGroup: 'teen',
    ...overrides,
  });
}

describe('own-property lookup helpers', () => {
  it('validates RANK_CONFIGS keys and falls back cleanly on prototype/unknown keys', () => {
    expect(isRankId('master')).toBe(true);
    expect(findRankConfig('master')).toBe(RANK_CONFIGS.master);
    expect(getRankConfig('master')).toBe(RANK_CONFIGS.master);

    for (const bad of INVALID_KEYS) {
      expect(isRankId(bad)).toBe(false);
      expect(findRankConfig(bad)).toBeUndefined();
      expect(getRankConfig(bad)).toBe(RANK_CONFIGS.rookie);
      expect(getRankConfig(bad, 'starter')).toBe(RANK_CONFIGS.starter);
    }
  });

  it('validates TRAINER_AGE_CONFIGS and TRAINER_SKILL_LABELS_IT keys safely', () => {
    expect(isTrainerAgeGroup('adult')).toBe(true);
    expect(getTrainerAgeConfig('adult').id).toBe('adult');
    expect(isTrainerSkillKey('brawl')).toBe(true);
    expect(getTrainerSkillLabelIt('brawl')).toBe('Rissa');

    for (const bad of INVALID_KEYS) {
      expect(isTrainerAgeGroup(bad)).toBe(false);
      expect(getTrainerAgeConfig(bad).id).toBe('teen');
      expect(isTrainerSkillKey(bad)).toBe(false);
      expect(getTrainerSkillLabelIt(bad)).toBeUndefined();
    }
  });

  it('validates POKEBALL_CONFIGS keys and falls back to poke-ball safely', () => {
    expect(isPokeBallId('ultra-ball')).toBe(true);
    expect(getPokeBallConfig('ultra-ball')).toBe(POKEBALL_CONFIGS['ultra-ball']);

    for (const bad of INVALID_KEYS) {
      expect(isPokeBallId(bad)).toBe(false);
      expect(getPokeBallConfig(bad)).toBe(POKEBALL_CONFIGS['poke-ball']);
    }
  });
});

describe('trainer normalization, derived stats, and skill checks', () => {
  it('drops prototype/unknown ageGroup and skills and yields finite budgets', () => {
    for (const bad of INVALID_KEYS) {
      const maliciousSkills = JSON.parse(
        '{"__proto__":4,"constructor":3,"prototype":2,"toString":2,"brawl":3}',
      ) as Partial<Record<TrainerSkillKey, number>>;

      const normalized = normalizeTrainer({
        name: 'Misty',
        ageGroup: bad as unknown as TrainerAgeGroup,
        rank: bad as unknown as RankId,
        skills: maliciousSkills,
      });

      expect(normalized.ageGroup).toBe('teen');
      expect(normalized.rank).toBe('rookie');
      expect(Object.prototype.hasOwnProperty.call(normalized.skills ?? {}, '__proto__')).toBe(false);
      expect(Object.prototype.hasOwnProperty.call(normalized.skills ?? {}, 'constructor')).toBe(false);
      expect(Object.prototype.hasOwnProperty.call(normalized.skills ?? {}, 'prototype')).toBe(false);
      expect(Object.prototype.hasOwnProperty.call(normalized.skills ?? {}, 'toString')).toBe(false);
      expect(normalized.skills?.brawl).toBe(3);

      const derived = calculateTrainerDerivedStats({
        ...normalized,
        ageGroup: bad as unknown as TrainerAgeGroup,
        rank: bad as unknown as RankId,
      });
      expect(Number.isFinite(derived.attributeBudget)).toBe(true);
      expect(Number.isFinite(derived.socialBudget)).toBe(true);
      expect(derived.attributeBudget).toBe(4);
      expect(derived.socialBudget).toBe(4);
    }
  });

  it('handles prototype skill keys in rollTrainerSkillCheck and prototype rank in rollPokemonSkillCheck', () => {
    const fixedRng = () => 0.9;
    const trainer = makeTrainer();

    for (const bad of INVALID_KEYS) {
      const trainerCheck = rollTrainerSkillCheck(
        {
          trainer: { ...trainer, rank: bad as unknown as RankId },
          attribute: 'strength',
          skill: bad as unknown as TrainerSkillKey,
        },
        fixedRng,
      );
      expect(Number.isFinite(trainerCheck.dicePool)).toBe(true);
      expect(trainerCheck.skillLabel).toBe('Nessuna');
      expect(trainerCheck.skillValue).toBe(0);

      const pokemonCheck = rollPokemonSkillCheck(
        {
          pokemon: makePokemon({ rank: bad as unknown as RankId }),
          species: TEST_SPECIES,
          defenseMode: 'videogame',
          attribute: 'strength',
          skill: 'brawl',
        },
        fixedRng,
      );
      expect(Number.isFinite(pokemonCheck.dicePool)).toBe(true);
      expect(pokemonCheck.rankBonusDice).toBe(0);
    }
  });
});

describe('engine config consumers under prototype and unknown keys', () => {
  it('prevents TypeError and undefined sealDice in calculateCaptureParameters', () => {
    const wild = makePokemon({ rank: 'toString' as unknown as RankId });
    for (const bad of INVALID_KEYS) {
      const params = calculateCaptureParameters(
        wild,
        TEST_SPECIES,
        bad as unknown as PokeBallId,
      );
      expect(params.ball).toBe(POKEBALL_CONFIGS['poke-ball']);
      expect(typeof params.sealDice).toBe('number');
      expect(Number.isFinite(params.sealDice)).toBe(true);
      expect(params.sealDice).toBe(4);
      expect(Number.isFinite(params.probability)).toBe(true);
    }

    const postBattle = getBallFetchPostBattleBall('toString' as unknown as RankId);
    expect(postBattle.ballId).toBe('poke-ball');
    expect(postBattle.noteIt).toContain('Poké Ball');
  });

  it('prevents TypeError in getMorphosynchroInfo and transformation rank helpers', () => {
    for (const bad of [...PROTOTYPE_KEYS, 'unknown-key']) {
      const infoBadPokemon = getMorphosynchroInfo(
        makePokemon({ rank: bad as unknown as RankId }),
        { trainerRank: 'starter' },
      );
      expect(infoBadPokemon.blockedByDisobedience).toBe(true);
      expect(infoBadPokemon.reasonIt).toContain('Principiante');

      const infoBadTrainer = getMorphosynchroInfo(
        makePokemon({ rank: 'standard' }),
        { trainerRank: bad as unknown as RankId },
      );
      expect(infoBadTrainer.blockedByDisobedience).toBe(true);
      expect(infoBadTrainer.reasonIt).toContain('Principiante');

      const infoOverride = getMorphosynchroInfo(
        makePokemon({ rank: 'standard' }),
        { trainerRank: bad as unknown as RankId, allowMasterOverride: true },
      );
      expect(infoOverride.warningIt).toContain('Principiante');

      expect(
        Number.isFinite(
          getTrainerFallbackWill(
            makeTrainer({ rank: bad as unknown as RankId }),
          ),
        ),
      ).toBe(true);
      expect(
        resolveCombatStatCap({ rank: bad as unknown as RankId }),
      ).toBe(10);
    }

    const infoEmptyTrainerRank = getMorphosynchroInfo(
      makePokemon({ rank: 'standard' }),
      { trainerRank: '' as unknown as RankId },
    );
    expect(infoEmptyTrainerRank.blockedByDisobedience).toBeUndefined();
  });

  it('falls back cleanly in maneuvers, disobedience, training, and leveling', () => {
    const fixedRng = () => 0.9;
    for (const bad of INVALID_KEYS) {
      const pokemon = makePokemon({ rank: bad as unknown as RankId });

      const pokeManeuver = rollPokemonManeuver(
        pokemon,
        TEST_SPECIES,
        'help',
        'videogame',
        fixedRng,
      );
      expect(Number.isFinite(pokeManeuver.dicePool)).toBe(true);

      const trainerManeuver = rollTrainerManeuver(
        makeTrainer({ rank: bad as unknown as RankId }),
        'help',
        fixedRng,
      );
      expect(Number.isFinite(trainerManeuver.dicePool)).toBe(true);

      const disobedience = getDisobedienceStatus(
        pokemon,
        bad as unknown as RankId,
      );
      expect(disobedience.level).toBe('none');
      expect(disobedience.required).toBe(false);

      const training = runTrainingSession(
        pokemon,
        'strength',
        'brawl',
        2,
        fixedRng,
      );
      expect(Number.isFinite(training.dicePool)).toBe(true);
    }

    // Preserve exact 'starter' fallback in rankUpPokemon when trainerRank is invalid
    const promoted = rankUpPokemon(
      makePokemon({ rank: 'starter' }),
      TEST_SPECIES,
      'videogame',
      { trainerRank: 'toString' as unknown as RankId },
    );
    expect(promoted.ok).toBe(false);
    expect(promoted.errorIt).toContain('Iniziale');
  });
});

describe('shared recordGuards and seven guarded engine modules', () => {
  it('getOwnRecordValue and isSafeRecordKey reject prototype keys and preserve own values', () => {
    const table: Record<string, string> = { valid: 'ok' };
    expect(getOwnRecordValue(table, 'valid')).toBe('ok');
    expect(getOwnRecordValue(null, 'valid')).toBeUndefined();
    expect(getOwnRecordValue(undefined, 'valid')).toBeUndefined();
    expect(getOwnRecordValue(table, null)).toBeUndefined();
    expect(getOwnRecordValue(table, undefined)).toBeUndefined();
    expect(isSafeRecordKey('valid')).toBe(true);
    expect(isSafeRecordKey('   ')).toBe(false);

    for (const bad of PROTOTYPE_KEYS) {
      expect(getOwnRecordValue(table, bad)).toBeUndefined();
      expect(isSafeRecordKey(bad)).toBe(false);
    }
  });

  it('guards abilities.ts lookups (ABILITY_ID_ALIASES, ENTRY_ABILITY_PROMPTS, itemsMap)', () => {
    const emptyItemsMap: Record<string, ItemData> = {};
    for (const bad of PROTOTYPE_KEYS) {
      const normalized = normalizeAbilityId(bad);
      expect(typeof normalized).toBe('string');
      expect(normalized).toBe(bad.toLowerCase());

      expect(
        detectEntryAbilityPrompt({
          combatantRefId: 'c1',
          pokemonId: 'pk-1',
          pokemonName: 'Pika',
          side: 'player',
          abilityId: bad,
        }),
      ).toBeNull();

      const stealCheck = canStealItemWithFrisk(bad, bad, emptyItemsMap);
      expect(stealCheck.canSteal).toBe(true);
    }
  });

  it('guards combat.ts and weather.ts move map lookups (terrain, screen, hazard, out-of-range, weather)', () => {
    const attacker = makePokemon();
    const defender = makePokemon({ instanceId: 'pk-def' });

    for (const bad of PROTOTYPE_KEYS) {
      const craftedMove: MoveData = {
        id: bad,
        name: bad,
        nameIt: bad,
        type: 'Normal',
        category: 'Support',
        power: 0,
        accuracyAttributes: ['dexterity'],
        accuracySkills: ['brawl'],
        target: 'single',
        effectIt: '',
      };

      expect(detectWeatherFromMove(craftedMove)).toBeNull();
      expect(detectTwoTurnMove(craftedMove)).toBeNull();

      const postMove = resolvePostMoveEffects({
        move: craftedMove,
        attacker,
        defender,
        damageDealt: 0,
      });
      expect(postMove.nextWeather).toBeNull();
      expect(postMove.nextTerrain).toBeNull();
      expect(postMove.addAttackerScreen).toBeNull();
      expect(postMove.addDefenderHazard).toBeNull();
    }
  });

  it('guards heldItems.ts lookups (HELD_ITEM_EFFECTS, BERRY_FALLBACK_SPECS, itemsMap)', () => {
    const emptyItemsMap: Record<string, ItemData> = {};
    for (const bad of PROTOTYPE_KEYS) {
      expect(getHeldItemEffect(bad, emptyItemsMap)).toBeUndefined();
      expect(getHeldItemEffect(bad)).toBeUndefined();

      const klutzMon = makePokemon({ abilityId: 'klutz', heldItem: bad });
      expect(isHeldItemActive(klutzMon, emptyItemsMap)).toBe(false);

      const berryMon = makePokemon({ heldItem: bad, currentHp: 2 });
      const berryRes = tryTriggerHeldBerry(
        berryMon,
        TEST_SPECIES,
        'videogame',
        emptyItemsMap,
      );
      expect(berryRes.triggered).toBe(false);
      expect(berryRes.consumedItemId).toBeNull();

      const meta = getHeldItemBattleMetadata(bad, emptyItemsMap);
      expect(meta.weatherRock).toBeNull();
      expect(meta.isChoiceItem).toBe(false);
    }
  });

  it('guards leveling.ts evolution tables and itemsMap lookups', () => {
    const emptyItemsMap: Record<string, ItemData> = {};
    for (const bad of PROTOTYPE_KEYS) {
      const craftedSpecies: PokemonSpecies = {
        ...TEST_SPECIES,
        id: bad,
        name: bad,
        evolutiveStage: 'First',
        evolutionInfoIt: '',
      };
      const craftedTarget: PokemonSpecies = {
        ...TEST_SPECIES,
        id: bad,
        name: bad,
        dexNumber: 134,
        evolutiveStage: 'Second',
        evolutionInfoIt: '',
      };
      const eeveeSpecies: PokemonSpecies = {
        ...TEST_SPECIES,
        id: 'eevee',
        dexNumber: 133,
        name: 'Eevee',
        evolutiveStage: 'First',
        evolutionInfoIt: '',
      };

      const req = parseEvolutionRequirement(craftedSpecies, emptyItemsMap);
      expect(req.isTradeEvolution).toBe(false);
      expect(req.acceptedItemIds).toEqual([]);
      expect(req.requiredItemNameIt).toBeUndefined();

      const cons = resolveEvolutionItemConsumption(
        makePokemon({ speciesId: bad, heldItem: bad }),
        craftedSpecies,
        { [bad]: 1 },
        emptyItemsMap,
      );
      expect(cons.canProceed).toBe(true);
      expect(cons.matchedItemId).toBeNull();

      const readiness = getEvolutionReadiness(
        makePokemon({ speciesId: 'eevee', happiness: 2 }),
        eeveeSpecies,
        [eeveeSpecies, craftedTarget],
        makeTrainer(),
        { itemsMap: emptyItemsMap },
      );
      expect(readiness.allOptions.every((opt) => typeof opt.reasonIt === 'string')).toBe(
        true,
      );

      const preEvo = findPreEvolutionSpecies(craftedTarget, [
        craftedSpecies,
        craftedTarget,
      ]);
      expect(preEvo).toEqual([]);
    }
  });

  it('guards sceneClock.ts NARRATIVE_ABILITY_REMINDERS and transformations.ts Z_CRYSTAL_TYPE_MAP', () => {
    const emptyItemsMap: Record<string, ItemData> = {};
    for (const bad of PROTOTYPE_KEYS) {
      const reminders = getNarrativeAbilityReminders(
        [{ ownerName: 'Ash', pokemon: makePokemon({ abilityId: bad }) }],
        'all',
      );
      expect(reminders).toEqual([]);

      expect(getZCrystalType(bad, emptyItemsMap)).toBeNull();
      expect(getZCrystalType(bad)).toBeNull();
    }
  });
});
