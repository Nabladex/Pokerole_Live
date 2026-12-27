import { describe, expect, it } from 'vitest';
import {
  getBallFetchPostBattleBall,
  resolveBallFetchEndOfBattle,
  resolveBallFetchRecovery,
} from '../capture';
import {
  MULTI_DOSE_POTION_UNITS,
  applyItemToPokemon,
  getInventoryCount,
  getOpenPotionUnits,
} from '../items';
import {
  DEFAULT_EGG_TOTAL_DAYS,
  MAX_EGG_INCUBATION_DAYS,
  MIN_EGG_TOTAL_DAYS,
  PICKUP_VALUE_TIERS,
  advanceEggsByDays,
  applyPokemonCenterHeal,
  createPokemonEgg,
  evaluateMedicineCheck,
  getPickupPoolForRank,
  getPickupValueTierForRank,
  normalizePokemonEgg,
  normalizePokemonEggs,
  resolveOutOfCombatDailyAbilities,
  resolvePickupEndOfScene,
  runPokemonCenterRest,
  runTrainingSession,
} from '../outOfCombat';
import { calculateDerivedStats } from '../ranks';
import { normalizeTrainer } from '../trainer';
import type {
  ItemData,
  PokemonInstance,
  PokemonSpecies,
  RankId,
} from '../../types';

function seqRng(faces: number[]): () => number {
  let idx = 0;
  return () => {
    const face = faces[idx % faces.length] ?? 6;
    idx += 1;
    // rollDie maps Math.floor(rng() * 6) + 1 -> face
    return (Math.max(1, Math.min(6, face)) - 0.5) / 6;
  };
}

function makeSpecies(overrides: Partial<PokemonSpecies> = {}): PokemonSpecies {
  return {
    id: 'pikachu',
    dexNumber: 25,
    name: 'Pikachu',
    types: ['Electric'],
    baseHp: 4,
    suggestedRank: 'rookie',
    evolutiveStage: 'Second',
    evolutionInfoIt: 'Evolve da Pichu.',
    heightM: 0.4,
    weightKg: 6.0,
    attributes: {
      strength: { min: 1, max: 4 },
      dexterity: { min: 2, max: 5 },
      vitality: { min: 1, max: 4 },
      special: { min: 2, max: 5 },
      insight: { min: 2, max: 4 },
    },
    abilities: ['statico'],
    descriptionIt: 'Pokémon Topo.',
    learnset: [],
    ...overrides,
  };
}

function makePokemon(overrides: Partial<PokemonInstance> = {}): PokemonInstance {
  return {
    instanceId: 'mon-1',
    speciesId: 'pikachu',
    nickname: 'Sparky',
    rank: 'rookie',
    nature: 'Hardy',
    attributes: {
      strength: 2,
      dexterity: 3,
      vitality: 2,
      special: 2,
      insight: 2,
    },
    socialAttributes: {
      tough: 2,
      cool: 2,
      beauty: 2,
      cute: 4,
      clever: 3,
    },
    skills: {
      brawl: 1,
      channel: 1,
      clash: 1,
      evasion: 1,
      alert: 1,
      athletic: 1,
      nature: 1,
      stealth: 1,
      etiquette: 2,
      intimidate: 1,
      perform: 2,
    },
    currentHp: 6,
    currentWill: 3,
    happiness: 2,
    loyalty: 2,
    trainingPoints: 0,
    abilityId: 'statico',
    knownMoveIds: [],
    statuses: [],
    isWild: false,
    ...overrides,
  };
}

const POZIONE_ITEM: ItemData = {
  id: 'pozione',
  nameIt: 'Pozione',
  category: 'healing',
  price: 400,
  effectIt: 'Recupera 2 PS.',
  healHp: 2,
  inBattleUsable: true,
};

const REVITALIZZANTE_ITEM: ItemData = {
  id: 'revitalizzante',
  nameIt: 'Revitalizzante',
  category: 'healing',
  price: 1500,
  effectIt: 'Riprende coscienza con 1 PS.',
  healHp: 1,
  revive: true,
  inBattleUsable: true,
};

const REVITALIZZANTE_MAX_ITEM: ItemData = {
  id: 'revitalizzante-max',
  nameIt: 'Revitalizzante Max',
  category: 'healing',
  price: null,
  effectIt: 'Riprende coscienza con tutti i PS.',
  healFull: true,
  revive: true,
  inBattleUsable: true,
};

const SAMPLE_ITEMS_MAP: Record<string, ItemData> = {
  'cibo-pokemon': {
    id: 'cibo-pokemon',
    nameIt: 'Cibo Pokémon',
    category: 'care',
    price: 10,
    effectIt: 'Sfama il Pokémon.',
  },
  antidoto: {
    id: 'antidoto',
    nameIt: 'Antidoto',
    category: 'status',
    price: 100,
    effectIt: 'Cura Avvelenamento.',
    curesStatuses: ['poison', 'badlyPoisoned'],
  },
  'poke-ball': {
    id: 'poke-ball',
    nameIt: 'Poké Ball',
    category: 'pokeball',
    price: 200,
    effectIt: 'Sigillo 4 dadi.',
  },
  pozione: POZIONE_ITEM,
  'great-ball': {
    id: 'great-ball',
    nameIt: 'Mega Ball',
    category: 'pokeball',
    price: 600,
    effectIt: 'Sigillo 6 dadi.',
  },
  superpozione: {
    id: 'superpozione',
    nameIt: 'Superpozione',
    category: 'healing',
    price: 700,
    effectIt: 'Recupera 4 PS.',
    healHp: 4,
  },
  'cura-totale': {
    id: 'cura-totale',
    nameIt: 'Cura Totale',
    category: 'status',
    price: 600,
    effectIt: 'Cura tutti gli stati.',
    curesStatuses: 'all',
  },
};

describe('Corebook v3.0 out-of-combat engine rules alignment', () => {
  describe('Requirements 1 & 2: runTrainingSession Social Attributes and roleplay-only bond', () => {
    it('accepts Social Attributes (clever, cute, etc.), applies Pain Penalty to non-Vitality rolls, and defaults bond deltas to 0', () => {
      const species = makeSpecies();
      // Cute = 4, Perform = 2 -> 6 dice pool at rookie rank (skillRollBonusDice = 0)
      const mon = makePokemon({
        currentHp: 6,
        currentWill: 1,
        happiness: 2,
        loyalty: 2,
      });

      const res = runTrainingSession(
        mon,
        'cute',
        'perform',
        2,
        seqRng([6, 6, 6, 6, 6, 6]),
        { species },
      );

      expect(res.dicePool).toBe(6);
      expect(res.succeeded).toBe(true);
      expect(res.painPenalty).toBe(0);
      expect(res.tpGained).toBeGreaterThanOrEqual(2);
      expect(res.pokemonWillRecovered).toBe(2);
      expect(res.happinessDelta).toBe(0);
      expect(res.loyaltyDelta).toBe(0);
      expect(res.updatedPokemon.happiness).toBe(2);
      expect(res.updatedPokemon.loyalty).toBe(2);

      // Injured Pokémon (1/6 HP -> Pain Penalty -3) training with Clever + Etiquette
      const injured = makePokemon({
        currentHp: 1,
        socialAttributes: { tough: 1, cool: 1, beauty: 1, cute: 1, clever: 3 },
      });
      const injuredRes = runTrainingSession(
        injured,
        'clever',
        'etiquette',
        2,
        // 5 dice (3 clever + 2 etiquette): 4 successes - 3 pain = 1 net (< 2 diff), retry same -> fails
        seqRng([6, 6, 6, 6, 1, 6, 6, 6, 6, 1]),
        { species },
      );
      expect(injuredRes.dicePool).toBe(5);
      expect(injuredRes.painPenalty).toBe(3);
      expect(injuredRes.netSuccesses).toBe(1);
      expect(injuredRes.succeeded).toBe(false);

      // Vitality rolls remain exempt from Pain Penalty
      const vitRes = runTrainingSession(
        injured,
        'vitality',
        'athletic',
        2,
        seqRng([6, 6, 1]),
        { species },
      );
      expect(vitRes.painPenalty).toBe(0);
      expect(vitRes.succeeded).toBe(true);
    });

    it('supports optional Master roleplay overrides for Happiness and Loyalty deltas', () => {
      const mon = makePokemon({ happiness: 2, loyalty: 3 });
      const res = runTrainingSession(
        mon,
        'clever',
        'etiquette',
        2,
        seqRng([6, 6, 6, 1, 1]),
        {
          roleplayHappinessDelta: 1,
          roleplayLoyaltyDelta: 1,
        },
      );
      expect(res.succeeded).toBe(true);
      expect(res.happinessDelta).toBe(1);
      expect(res.loyaltyDelta).toBe(1);
      expect(res.updatedPokemon.happiness).toBe(3);
      expect(res.updatedPokemon.loyalty).toBe(4);
    });
  });

  describe('Requirement 3: evaluateMedicineCheck Trainer Pain & Confusion penalties', () => {
    it('subtracts Trainer Pain Penalty and Confusion Penalty from netSuccesses', () => {
      // Starter trainer with vitality=2 -> maxHp = 4 + 2 = 6; currentHp = 1 -> painPenalty = 3
      // Confusion at Starter (tier 1 <= 3) -> confusionPenalty = 1
      const hurtConfusedTrainer = normalizeTrainer({
        name: 'Brock',
        rank: 'starter',
        vitality: 2,
        currentHp: 1,
        socialAttributes: { tough: 1, cool: 1, beauty: 1, cute: 1, clever: 3 },
        skills: { medicine: 3 },
        statuses: [{ id: 'confusion', roundsElapsed: 1, treatmentSuccesses: 0 }],
      });

      // 6 dice: 5 successes - 3 pain - 1 confusion = 1 netSuccess (< diff 2 -> fails)
      const penalized = evaluateMedicineCheck({
        trainer: hurtConfusedTrainer,
        difficulty: 2,
        rng: seqRng([6, 6, 6, 6, 6, 1]),
      });

      expect(penalized.dicePool).toBe(6);
      expect(penalized.roll.successes).toBe(5);
      expect(penalized.painPenalty).toBe(3);
      expect(penalized.confusionPenalty).toBe(1);
      expect(penalized.netSuccesses).toBe(1);
      expect(penalized.successes).toBe(1);
      expect(penalized.succeeded).toBe(false);
      expect(penalized.summaryIt).toContain('Dolore -3');
      expect(penalized.summaryIt).toContain('Confusione -1');

      // Master override ignores Pain & Confusion penalties with a soft warning
      const overridden = evaluateMedicineCheck({
        trainer: hurtConfusedTrainer,
        difficulty: 2,
        allowMasterOverride: true,
        rng: seqRng([6, 6, 6, 6, 6, 1]),
      });

      expect(overridden.painPenalty).toBe(0);
      expect(overridden.confusionPenalty).toBe(0);
      expect(overridden.netSuccesses).toBe(5);
      expect(overridden.successes).toBe(5);
      expect(overridden.succeeded).toBe(true);
      expect(overridden.warningsIt?.some((w) => w.includes('Override Master'))).toBe(true);
    });
  });

  describe('Requirement 4: healLockedUntilNextDay blocks revives and preserves lethalDamage at Pokémon Center', () => {
    it('blocks Revitalizzante and Revitalizzante Max under healLockedUntilNextDay unless allowMasterOverride is true', () => {
      const species = makeSpecies();
      const faintedLocked = makePokemon({
        currentHp: 0,
        healLockedUntilNextDay: true,
      });
      const trainer = normalizeTrainer({
        inventory: {
          revitalizzante: 2,
          'revitalizzante-max': 1,
        },
      });

      const blockedRevive = applyItemToPokemon(
        trainer,
        faintedLocked,
        species,
        REVITALIZZANTE_ITEM,
        'videogame',
      );
      expect(blockedRevive.ok).toBe(false);
      expect(blockedRevive.warningCode).toBe('next_day_heal_lock');
      expect(blockedRevive.updatedPokemon.currentHp).toBe(0);
      expect(getInventoryCount(blockedRevive.updatedTrainer, 'revitalizzante')).toBe(2);

      const blockedMaxRevive = applyItemToPokemon(
        trainer,
        faintedLocked,
        species,
        REVITALIZZANTE_MAX_ITEM,
        'videogame',
      );
      expect(blockedMaxRevive.ok).toBe(false);
      expect(blockedMaxRevive.warningCode).toBe('next_day_heal_lock');
      expect(blockedMaxRevive.updatedPokemon.currentHp).toBe(0);
      expect(getInventoryCount(blockedMaxRevive.updatedTrainer, 'revitalizzante-max')).toBe(1);

      const overriddenRevive = applyItemToPokemon(
        trainer,
        faintedLocked,
        species,
        REVITALIZZANTE_ITEM,
        'videogame',
        { allowMasterOverride: true },
      );
      expect(overriddenRevive.ok).toBe(true);
      expect(overriddenRevive.warningCode).toBe('next_day_heal_lock');
      expect(overriddenRevive.updatedPokemon.currentHp).toBe(1);
      expect(getInventoryCount(overriddenRevive.updatedTrainer, 'revitalizzante')).toBe(1);
    });

    it('preserves lethalDamage in runPokemonCenterRest and applyPokemonCenterHeal when isHealLocked is true', () => {
      const species = makeSpecies();
      const speciesMap = { pikachu: species };
      const trainer = normalizeTrainer({});
      const lockedTeamMon = makePokemon({
        currentHp: 2,
        lethalDamage: 3,
        lethalDamageStabilized: true,
        healLockedUntilNextDay: true,
      });
      const lockedBoxMon = makePokemon({
        instanceId: 'box-1',
        nickname: 'Boxy',
        currentHp: 1,
        lethalDamage: 2,
        lethalDamageStabilized: true,
        healLockedUntilNextDay: true,
      });

      const sameDayRest = runPokemonCenterRest(
        trainer,
        [lockedTeamMon],
        speciesMap,
        'videogame',
      );
      expect(sameDayRest.updatedTeam[0].currentHp).toBe(2);
      expect(sameDayRest.updatedTeam[0].lethalDamage).toBe(3);
      expect(sameDayRest.updatedTeam[0].lethalDamageStabilized).toBe(true);
      expect(sameDayRest.updatedTeam[0].healLockedUntilNextDay).toBe(true);

      const sameDayCenter = applyPokemonCenterHeal({
        trainer,
        team: [lockedTeamMon],
        pcBox: [lockedBoxMon],
        speciesMap,
        includePcBox: true,
      });
      expect(sameDayCenter.team[0].lethalDamage).toBe(3);
      expect(sameDayCenter.pcBox[0].lethalDamage).toBe(2);
      expect(sameDayCenter.pcBox[0].lethalDamageStabilized).toBe(true);

      // Master override clears lethalDamage and removes lock
      const overrideRest = runPokemonCenterRest(
        trainer,
        [lockedTeamMon],
        speciesMap,
        'videogame',
        { allowMasterOverride: true },
      );
      const maxHp = calculateDerivedStats(lockedTeamMon, species, 'videogame').maxHp;
      expect(overrideRest.updatedTeam[0].currentHp).toBe(maxHp);
      expect(overrideRest.updatedTeam[0].lethalDamage).toBe(0);
      expect(overrideRest.updatedTeam[0].lethalDamageStabilized).toBe(false);
      expect(overrideRest.updatedTeam[0].healLockedUntilNextDay).toBeUndefined();
    });
  });

  describe('Requirement 5: standard Pozione (2 units) tracked in MULTI_DOSE_POTION_UNITS', () => {
    it('tracks 1 remaining open unit when healing 1 HP with pozione and clears key on second 1 HP heal', () => {
      expect(MULTI_DOSE_POTION_UNITS.pozione).toBe(2);

      const species = makeSpecies();
      const baseMon = makePokemon();
      const maxHp = calculateDerivedStats(baseMon, species, 'videogame').maxHp;
      const monMissing1 = { ...baseMon, currentHp: maxHp - 1 };

      const trainer = normalizeTrainer({ inventory: { pozione: 1 } });

      const firstUse = applyItemToPokemon(
        trainer,
        monMissing1,
        species,
        POZIONE_ITEM,
        'videogame',
      );
      expect(firstUse.ok).toBe(true);
      expect(firstUse.updatedPokemon.currentHp).toBe(maxHp);
      expect(getInventoryCount(firstUse.updatedTrainer, 'pozione')).toBe(0);
      expect(getOpenPotionUnits(firstUse.updatedTrainer, 'pozione')).toBe(1);
      expect(firstUse.updatedTrainer.openPotionUnits?.pozione).toBe(1);

      const secondUse = applyItemToPokemon(
        firstUse.updatedTrainer,
        monMissing1,
        species,
        POZIONE_ITEM,
        'videogame',
      );
      expect(secondUse.ok).toBe(true);
      expect(secondUse.updatedPokemon.currentHp).toBe(maxHp);
      expect(getOpenPotionUnits(secondUse.updatedTrainer, 'pozione')).toBe(0);
      expect(secondUse.updatedTrainer.openPotionUnits).toBeUndefined();
    });
  });

  describe('Requirement 6: Raccattapalle decoupled end-of-battle helper', () => {
    it('awards Rank-scaled Poké Balls (capped at Ace) after any battle without requiring a broken-ball capture failure', () => {
      const yamperStarter = makePokemon({
        instanceId: 'y-1',
        nickname: 'Yamper',
        rank: 'rookie',
        abilityId: 'raccattapalle',
        currentHp: 5,
      });
      const boltundStandard = makePokemon({
        instanceId: 'y-2',
        nickname: 'Boltund',
        rank: 'standard',
        abilityId: 'ball-fetch',
        currentHp: 6,
      });
      const champBoltund = makePokemon({
        instanceId: 'y-3',
        nickname: 'Champ',
        rank: 'champion',
        abilityId: 'raccattapalle',
        currentHp: 8,
      });
      const faintedYamper = makePokemon({
        instanceId: 'y-4',
        nickname: 'KO',
        rank: 'advanced',
        abilityId: 'raccattapalle',
        currentHp: 0,
      });

      const res = resolveBallFetchEndOfBattle({
        team: [
          { pokemon: yamperStarter },
          { pokemon: boltundStandard },
          { pokemon: champBoltund },
          { pokemon: faintedYamper },
        ],
      });

      expect(res.triggered).toBe(true);
      expect(res.finds).toHaveLength(3);
      expect(res.finds[0].ballId).toBe('poke-ball');
      expect(res.finds[1].ballId).toBe('great-ball');
      expect(res.finds[2].ballId).toBe('ultra-ball');
      expect(res.finds[2].effectiveRank).toBe('ace');
      expect(getBallFetchPostBattleBall('champion').effectiveRank).toBe('ace');

      // Master override can include fainted Pokémon if desired
      const overrideRes = resolveBallFetchEndOfBattle({
        team: [{ pokemon: faintedYamper }],
        allowMasterOverride: true,
      });
      expect(overrideRes.triggered).toBe(true);
      expect(overrideRes.finds[0].ballId).toBe('great-ball');

      // Legacy broken-ball recovery remains backward-compatible
      expect(
        resolveBallFetchRecovery({
          captureSucceeded: true,
          thrownBallId: 'poke-ball',
          activeAllies: [{ refId: 'y-1', pokemon: yamperStarter }],
        }).triggered,
      ).toBe(false);
    });
  });

  describe('Requirement 7: Raccolta Rank-tiered value pools and per-scene helper', () => {
    it('maps Ranks to Corebook v3.0 value tiers (10-100, 100-500, 500-1000) and resolves per-scene finds', () => {
      expect(PICKUP_VALUE_TIERS.starter_rookie.minValue).toBe(10);
      expect(PICKUP_VALUE_TIERS.starter_rookie.maxValue).toBe(100);
      expect(PICKUP_VALUE_TIERS.standard_advanced.minValue).toBe(100);
      expect(PICKUP_VALUE_TIERS.standard_advanced.maxValue).toBe(500);
      expect(PICKUP_VALUE_TIERS.expert_plus.minValue).toBe(500);
      expect(PICKUP_VALUE_TIERS.expert_plus.maxValue).toBe(1000);

      const rankChecks: Array<[RankId, string]> = [
        ['starter', 'starter_rookie'],
        ['rookie', 'starter_rookie'],
        ['standard', 'standard_advanced'],
        ['advanced', 'standard_advanced'],
        ['expert', 'expert_plus'],
        ['ace', 'expert_plus'],
        ['master', 'expert_plus'],
        ['champion', 'expert_plus'],
      ];
      for (const [rank, expectedTierId] of rankChecks) {
        expect(getPickupValueTierForRank(rank).id).toBe(expectedTierId);
      }

      const rookiePool = getPickupPoolForRank('rookie', SAMPLE_ITEMS_MAP);
      const standardPool = getPickupPoolForRank('standard', SAMPLE_ITEMS_MAP);
      const expertPool = getPickupPoolForRank('expert', SAMPLE_ITEMS_MAP);

      expect(rookiePool).toEqual(['antidoto', 'cibo-pokemon']);
      expect(standardPool).toEqual(['antidoto', 'poke-ball', 'pozione']);
      expect(expertPool).toEqual(['cura-totale', 'great-ball', 'superpozione']);

      const zigRookie = makePokemon({
        instanceId: 'zig-1',
        nickname: 'Zigzagoon',
        rank: 'rookie',
        abilityId: 'raccolta',
      });
      const linooneExpert = makePokemon({
        instanceId: 'lin-1',
        nickname: 'Linoone',
        rank: 'expert',
        abilityId: 'pickup',
      });

      const sceneRes = resolvePickupEndOfScene({
        team: [zigRookie, linooneExpert],
        outOfBallPokemonIds: ['lin-1'],
        itemsMap: SAMPLE_ITEMS_MAP,
        findChance: 1,
        rng: () => 0.1,
      });

      expect(sceneRes.finds).toHaveLength(1);
      expect(sceneRes.finds[0].pokemonId).toBe('lin-1');
      expect(sceneRes.finds[0].tier.id).toBe('expert_plus');
      expect(expertPool).toContain(sceneRes.finds[0].itemId);
    });
  });

  describe('Requirement 8: Rigenergia explicit HP vs Lethal Damage selection', () => {
    it('heals up to 2 Lethal Damage when regeneratorMode is lethal even if regular HP is missing', () => {
      const species = makeSpecies();
      const speciesMap = { pikachu: species };
      const slowbro = makePokemon({
        instanceId: 'regen-1',
        nickname: 'Slowbro',
        abilityId: 'rigenergia',
        currentHp: 2,
        lethalDamage: 3,
      });

      const lethalChoice = resolveOutOfCombatDailyAbilities({
        team: [slowbro],
        speciesMap,
        days: 1,
        triggerHoneyGather: false,
        triggerRegenerator: true,
        triggerPickup: false,
        regeneratorMode: 'lethal',
      });

      expect(lethalChoice.updatedTeam[0].currentHp).toBe(2);
      expect(lethalChoice.updatedTeam[0].lethalDamage).toBe(1);
      expect(lethalChoice.regeneratorHealedByPokemonId['regen-1']).toBe(2);
      expect(lethalChoice.regeneratorLethalHealedByPokemonId?.['regen-1']).toBe(2);

      // Per-Pokémon map allows one Pokémon to heal Lethal and another to heal HP
      const tangrowth = makePokemon({
        instanceId: 'regen-2',
        nickname: 'Tangrowth',
        abilityId: 'regenerator',
        currentHp: 2,
        lethalDamage: 2,
      });
      const mixed = resolveOutOfCombatDailyAbilities({
        team: [slowbro, tangrowth],
        speciesMap,
        days: 1,
        triggerHoneyGather: false,
        triggerRegenerator: true,
        triggerPickup: false,
        regeneratorMode: {
          'regen-1': 'lethal',
          'regen-2': 'hp',
        },
      });

      expect(mixed.updatedTeam[0].currentHp).toBe(2);
      expect(mixed.updatedTeam[0].lethalDamage).toBe(1);
      expect(mixed.updatedTeam[1].currentHp).toBe(6);
      expect(mixed.updatedTeam[1].lethalDamage).toBe(2);
    });
  });

  describe('Shared numeric validation and normalization for Pokémon eggs', () => {
    it('createPokemonEgg guards non-finite totalDays/now and clamps totalDays to [1, MAX_EGG_INCUBATION_DAYS]', () => {
      const nanEgg = createPokemonEgg({
        id: ' egg-nan ',
        label: '  ',
        totalDays: Number.NaN,
        now: Number.NaN,
      });
      expect(nanEgg.id).toBe('egg-nan');
      expect(nanEgg.label).toBe('Uovo Pokémon');
      expect(nanEgg.totalDays).toBe(DEFAULT_EGG_TOTAL_DAYS);
      expect(nanEgg.daysRemaining).toBe(DEFAULT_EGG_TOTAL_DAYS);
      expect(Number.isFinite(nanEgg.createdAt)).toBe(true);

      const infEgg = createPokemonEgg({
        label: 'Uovo Infinito',
        totalDays: Number.POSITIVE_INFINITY,
        now: Number.POSITIVE_INFINITY,
      });
      expect(infEgg.totalDays).toBe(DEFAULT_EGG_TOTAL_DAYS);
      expect(infEgg.daysRemaining).toBe(DEFAULT_EGG_TOTAL_DAYS);
      expect(Number.isFinite(infEgg.createdAt)).toBe(true);

      const negEgg = createPokemonEgg({
        label: 'Uovo Negativo',
        totalDays: -12,
        now: 1700000000000,
      });
      expect(negEgg.totalDays).toBe(MIN_EGG_TOTAL_DAYS);
      expect(negEgg.daysRemaining).toBe(MIN_EGG_TOTAL_DAYS);
      expect(negEgg.createdAt).toBe(1700000000000);

      const fracEgg = createPokemonEgg({
        label: 'Uovo Frazionario',
        totalDays: 7.9,
        now: 1700000000001,
      });
      expect(fracEgg.totalDays).toBe(7);
      expect(fracEgg.daysRemaining).toBe(7);

      const hugeEgg = createPokemonEgg({
        label: 'Uovo Enorme',
        totalDays: 9999,
        now: 1700000000002,
      });
      expect(hugeEgg.totalDays).toBe(MAX_EGG_INCUBATION_DAYS);
      expect(hugeEgg.daysRemaining).toBe(MAX_EGG_INCUBATION_DAYS);
    });

    it('normalizePokemonEgg and normalizePokemonEggs drop malformed entries and sanitize bounds', () => {
      expect(normalizePokemonEgg(null)).toBeNull();
      expect(normalizePokemonEgg('bad')).toBeNull();
      expect(normalizePokemonEgg([])).toBeNull();
      expect(normalizePokemonEgg({ id: '   ', label: 'No ID' })).toBeNull();

      const sanitized = normalizePokemonEggs([
        null,
        { id: '' },
        {
          id: ' egg-1 ',
          speciesId: ' pichu ',
          label: '   ',
          totalDays: Number.NaN,
          daysRemaining: Number.POSITIVE_INFINITY,
          notes: '  caldo  ',
          createdAt: Number.NaN,
        },
        {
          id: 'egg-ready',
          label: 'Pronto',
          totalDays: 250,
          daysRemaining: 0,
          createdAt: 1700000001000,
        },
        {
          id: 'egg-clamped',
          label: 'Clamped',
          totalDays: 4.8,
          daysRemaining: 12.9,
          createdAt: Number.NEGATIVE_INFINITY,
        },
      ]);

      expect(sanitized).toEqual([
        {
          id: 'egg-1',
          speciesId: 'pichu',
          label: 'Uovo Pokémon',
          totalDays: DEFAULT_EGG_TOTAL_DAYS,
          daysRemaining: DEFAULT_EGG_TOTAL_DAYS,
          notes: 'caldo',
          createdAt: 0,
        },
        {
          id: 'egg-ready',
          label: 'Pronto',
          totalDays: MAX_EGG_INCUBATION_DAYS,
          daysRemaining: 0,
          createdAt: 1700000001000,
        },
        {
          id: 'egg-clamped',
          label: 'Clamped',
          totalDays: 4,
          daysRemaining: 4,
          createdAt: 0,
        },
      ]);
    });

    it('advanceEggsByDays guards non-finite/negative days, sanitizes corrupted eggs, and preserves already-ready eggs', () => {
      const corruptedEggs = [
        null as never,
        { id: '', label: 'Bad', totalDays: 5, daysRemaining: 3, createdAt: 0 },
        {
          id: 'egg-nan',
          label: 'Corrotto',
          totalDays: Number.NaN,
          daysRemaining: Number.NaN,
          createdAt: Number.NaN,
        },
        {
          id: 'egg-ready',
          label: 'Già pronto',
          totalDays: 5,
          daysRemaining: 0,
          createdAt: 100,
        },
        {
          id: 'egg-soon',
          label: 'Quasi pronto',
          totalDays: 5,
          daysRemaining: 2,
          createdAt: 200,
        },
      ];

      const nonFiniteTick = advanceEggsByDays(corruptedEggs, Number.NaN);
      expect(nonFiniteTick.updatedEggs.map((e) => [e.id, e.daysRemaining, e.totalDays])).toEqual([
        ['egg-nan', DEFAULT_EGG_TOTAL_DAYS, DEFAULT_EGG_TOTAL_DAYS],
        ['egg-ready', 0, 5],
        ['egg-soon', 2, 5],
      ]);
      expect(nonFiniteTick.newlyReadyEggIds).toEqual([]);
      expect(nonFiniteTick.readyEggIds).toEqual(['egg-ready']);

      const infTick = advanceEggsByDays(corruptedEggs, Number.POSITIVE_INFINITY);
      expect(infTick.newlyReadyEggIds).toEqual([]);
      expect(infTick.updatedEggs.find((e) => e.id === 'egg-soon')?.daysRemaining).toBe(2);

      const normalTick = advanceEggsByDays(corruptedEggs, 2.9);
      expect(normalTick.updatedEggs.find((e) => e.id === 'egg-nan')?.daysRemaining).toBe(3);
      expect(normalTick.updatedEggs.find((e) => e.id === 'egg-ready')?.daysRemaining).toBe(0);
      expect(normalTick.updatedEggs.find((e) => e.id === 'egg-soon')?.daysRemaining).toBe(0);
      expect(normalTick.newlyReadyEggIds).toEqual(['egg-soon']);
      expect(normalTick.readyEggIds).toEqual(['egg-ready', 'egg-soon']);
    });

    it('normalizeTrainer sanitizes raw.eggs instead of copying malformed entries', () => {
      const normalized = normalizeTrainer({
        name: 'Ash',
        eggs: [
          null as never,
          { id: ' ', label: 'NoId', daysRemaining: 1, totalDays: 5, createdAt: 0 },
          {
            id: 'egg-trainer',
            label: 'Uovo Misterioso',
            totalDays: 500,
            daysRemaining: Number.NaN,
            createdAt: Number.POSITIVE_INFINITY,
          },
        ],
      });

      expect(normalized.eggs).toEqual([
        {
          id: 'egg-trainer',
          label: 'Uovo Misterioso',
          totalDays: MAX_EGG_INCUBATION_DAYS,
          daysRemaining: MAX_EGG_INCUBATION_DAYS,
          createdAt: 0,
        },
      ]);
    });
  });
});
