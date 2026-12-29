import { describe, expect, it } from 'vitest';
import itemsData from '../../public/data/items.json';
import movesData from '../../public/data/moves.json';
import pokedexData from '../../public/data/pokedex.json';
import typeChartData from '../../public/data/typeChart.json';
import {
  applyItemToPokemon,
  applyPokemonCenterHeal,
  calculateDerivedStats,
  checkOutOfRangeIntangibility,
  compareSkillCheckResults,
  createPokemonFromSpecies,
  executeManualNewDayTick,
  getInventoryCount,
  getSkillCheckPenaltySuccesses,
  normalizeTrainer,
  resolveMultiHitAttack,
  rollDamage,
  rollPokemonSkillCheck,
  runPokemonCenterRest,
  runTrainingSession,
  skillCheckResultToOpposedContender,
} from './index';
import {
  checkVulnerabilityReactionGuard,
  resolveShieldReaction,
} from './arenaActionRules';
import { resolveTargetSecondaryEffects } from './combatEffects';
import { evaluateMultiTargetBatchPlan } from './multiBattle';
import type {
  ActiveTransformation,
  ItemData,
  MoveData,
  PokemonInstance,
  PokemonSpecies,
  TypeChart,
} from '../types';

const speciesMap = Object.fromEntries(
  (pokedexData as PokemonSpecies[]).map((s) => [s.id, s]),
);
const movesMap = Object.fromEntries(
  (movesData as MoveData[]).map((m) => [m.id, m]),
);
const itemsMap = Object.fromEntries(
  (itemsData as ItemData[]).map((i) => [i.id, i]),
);

// Always rolls 6 (success) on d6
const alwaysSuccessRng = () => 0.99;

describe('Corebook v3.0 fixes: skill checks, tiered food, center lock, and potion rationing', () => {
  it('includes cursedPenalty in penaltySuccesses for compareSkillCheckResults and skillCheckResultToOpposedContender', () => {
    const sp = speciesMap.pikachu ?? Object.values(speciesMap)[0];
    const baseMon = createPokemonFromSpecies(sp, 'standard', movesMap);
    const derived = calculateDerivedStats(baseMon, sp, 'videogame');

    // Half HP (-1 pain), confused (-1 for tier <= 3), and cursed (-1)
    const cursedMon: PokemonInstance = {
      ...baseMon,
      nickname: 'PikaCursed',
      currentHp: Math.floor(derived.maxHp / 2),
      statuses: [{ id: 'confusion', roundsElapsed: 0, treatmentSuccesses: 0 }],
      isCursed: true,
    };
    const cleanMon: PokemonInstance = {
      ...baseMon,
      nickname: 'PikaClean',
      currentHp: derived.maxHp,
      statuses: [],
    };

    const resA = rollPokemonSkillCheck(
      {
        pokemon: cursedMon,
        species: sp,
        defenseMode: 'videogame',
        attribute: 'dexterity',
        skill: 'evasion',
      },
      alwaysSuccessRng,
    );
    const resB = rollPokemonSkillCheck(
      {
        pokemon: cleanMon,
        species: sp,
        defenseMode: 'videogame',
        attribute: 'dexterity',
        skill: 'evasion',
      },
      alwaysSuccessRng,
    );

    expect(resA.painPenalty).toBe(1);
    expect(resA.confusionPenalty).toBe(1);
    expect(resA.cursedPenalty).toBe(1);
    expect(getSkillCheckPenaltySuccesses(resA)).toBe(3);

    const compared = compareSkillCheckResults(resA, resB, 'Prova Contrapposta');
    expect(compared.contenderA.penaltySuccesses).toBe(3);
    expect(compared.contenderA.netSuccesses).toBe(
      Math.max(
        0,
        compared.contenderA.diceRoll.successes +
          compared.contenderA.bonusSuccesses -
          compared.contenderA.penaltySuccesses,
      ),
    );
    expect(compared.contenderB.penaltySuccesses).toBe(0);

    // Shared UI helper matches engine contender mapping identically
    const uiContender = skillCheckResultToOpposedContender(resA, cursedMon.nickname);
    expect(uiContender.penaltySuccesses).toBe(compared.contenderA.penaltySuccesses);
    expect(uiContender.netSuccesses).toBe(compared.contenderA.netSuccesses);
  });

  it('resolves effective strength, special, vitality, and insight in rollPokemonSkillCheck with stat stages, vitamins, and active abilities', () => {
    const sp = speciesMap.pikachu ?? Object.values(speciesMap)[0];
    const baseMon: PokemonInstance = {
      ...createPokemonFromSpecies(sp, 'standard', movesMap),
      attributes: {
        strength: 2,
        dexterity: 3,
        vitality: 2,
        special: 3,
        insight: 4,
      },
      skills: { brawl: 1, channel: 1, alert: 1 },
    };

    // 1. Strength: stat stages (+2) + Guts ability (+2 with permanent status) + Proteina vitamin (+1)
    const trainerWithVitamins = normalizeTrainer({
      inventory: { proteina: 1, calcio: 1 },
    });
    const vitStr = applyItemToPokemon(
      trainerWithVitamins,
      baseMon,
      sp,
      itemsMap.proteina,
      'videogame',
    );
    expect(vitStr.ok).toBe(true);
    const gutsBurned: PokemonInstance = {
      ...vitStr.updatedPokemon,
      abilityId: 'guts',
      statuses: [{ id: 'burn1', roundsElapsed: 0, treatmentSuccesses: 0 }],
    };
    const strCheck = rollPokemonSkillCheck(
      {
        pokemon: gutsBurned,
        species: sp,
        defenseMode: 'videogame',
        attribute: 'strength',
        skill: 'brawl',
        modifiers: { strength: 2 },
      },
      alwaysSuccessRng,
    );
    // base 2 + Proteina 1 = 3; + Guts 2 + stage 2 = 7
    expect(strCheck.attributeValue).toBe(7);

    // 2. Special: Calcio vitamin (+1) + Hadron Engine (+2 in Electric Terrain) + stat stage (+1)
    const vitSp = applyItemToPokemon(
      trainerWithVitamins,
      baseMon,
      sp,
      itemsMap.calcio,
      'videogame',
    );
    expect(vitSp.ok).toBe(true);
    const hadronMon: PokemonInstance = {
      ...vitSp.updatedPokemon,
      abilityId: 'hadron-engine',
    };
    const spCheck = rollPokemonSkillCheck(
      {
        pokemon: hadronMon,
        species: sp,
        defenseMode: 'videogame',
        attribute: 'special',
        skill: 'channel',
        modifiers: { special: 1 },
        terrain: 'electric',
      },
      alwaysSuccessRng,
    );
    // base 3 + Calcio 1 = 4; + Hadron Engine 2 + stage 1 = 7
    expect(spCheck.attributeValue).toBe(7);

    // 3. Vitality & Insight: Stance Change (Accendilotta) in Blade Forme swaps vitality<->strength and insight<->special
    const aegislashLike: PokemonInstance = {
      ...baseMon,
      abilityId: 'accendilotta',
      bladeFormeActive: true,
      attributes: {
        strength: 5,
        dexterity: 3,
        vitality: 2,
        special: 6,
        insight: 1,
      },
    };
    const vitCheck = rollPokemonSkillCheck(
      {
        pokemon: aegislashLike,
        species: sp,
        defenseMode: 'videogame',
        attribute: 'vitality',
      },
      alwaysSuccessRng,
    );
    const insCheck = rollPokemonSkillCheck(
      {
        pokemon: aegislashLike,
        species: sp,
        defenseMode: 'videogame',
        attribute: 'insight',
      },
      alwaysSuccessRng,
    );
    expect(vitCheck.attributeValue).toBe(5);
    expect(insCheck.attributeValue).toBe(6);
  });

  it('implements Corebook v3.0 tiered food items: Cibo Essiccato (10), High-Performance (200, +2 training dice), and Cibo Gourmet (1500, regular feeding)', () => {
    const sp = speciesMap.pikachu ?? Object.values(speciesMap)[0];
    const mon: PokemonInstance = {
      ...createPokemonFromSpecies(sp, 'standard', movesMap),
      happiness: 2,
      attributes: {
        strength: 2,
        dexterity: 2,
        vitality: 2,
        special: 2,
        insight: 2,
      },
      skills: { brawl: 1 },
    };

    // Catalog prices & metadata
    expect(itemsMap['cibo-pokemon'].nameIt).toBe('Cibo Essiccato');
    expect(itemsMap['cibo-pokemon'].price).toBe(10);
    expect(itemsMap['cibo-pokemon'].happinessDelta).toBeUndefined();
    expect(itemsMap['cibo-high-performance'].price).toBe(200);
    expect(itemsMap['cibo-gourmet'].price).toBe(1500);

    const trainer = normalizeTrainer({
      inventory: {
        'cibo-pokemon': 2,
        'cibo-high-performance': 2,
        'cibo-gourmet': 4,
      },
    });

    // 1. Cibo Essiccato sustains with 0 instant Happiness
    const dryRes = applyItemToPokemon(
      trainer,
      mon,
      sp,
      itemsMap['cibo-pokemon'],
      'videogame',
    );
    expect(dryRes.ok).toBe(true);
    expect(dryRes.updatedPokemon.happiness).toBe(2);
    expect(getInventoryCount(dryRes.updatedTrainer, 'cibo-pokemon')).toBe(1);

    // 2. Cibo High-Performance queues +2 dice for the next training roll and consumes it on training
    const hpFoodRes = applyItemToPokemon(
      dryRes.updatedTrainer,
      dryRes.updatedPokemon,
      sp,
      itemsMap['cibo-high-performance'],
      'videogame',
    );
    expect(hpFoodRes.ok).toBe(true);
    expect(hpFoodRes.updatedPokemon.trainingFoodBonusDice).toBe(2);

    // Duplicate high-performance food before training emits soft warning
    const dupHpFood = applyItemToPokemon(
      hpFoodRes.updatedTrainer,
      hpFoodRes.updatedPokemon,
      sp,
      itemsMap['cibo-high-performance'],
      'videogame',
    );
    expect(dupHpFood.ok).toBe(false);
    expect(dupHpFood.warningCode).toBe('training_food_already_active');

    const baseTraining = runTrainingSession(
      dryRes.updatedPokemon,
      'strength',
      'brawl',
      2,
      alwaysSuccessRng,
    );
    const boostedTraining = runTrainingSession(
      hpFoodRes.updatedPokemon,
      'strength',
      'brawl',
      2,
      alwaysSuccessRng,
    );
    expect(boostedTraining.dicePool).toBe(baseTraining.dicePool + 2);
    expect(boostedTraining.updatedPokemon.trainingFoodBonusDice).toBeUndefined();
    expect(boostedTraining.summaryText).toContain('Cibo High-Performance');

    // 3. Cibo Gourmet tracks regular feeding without instant same-day Happiness spam
    const g1 = applyItemToPokemon(
      hpFoodRes.updatedTrainer,
      mon,
      sp,
      itemsMap['cibo-gourmet'],
      'videogame',
    );
    expect(g1.ok).toBe(true);
    expect(g1.updatedPokemon.happiness).toBe(2);
    expect(g1.updatedPokemon.gourmetMealsStreak).toBe(1);
    expect(g1.updatedPokemon.gourmetFedToday).toBe(true);

    // Same-day spam is soft-blocked
    const gSpam = applyItemToPokemon(
      g1.updatedTrainer,
      g1.updatedPokemon,
      sp,
      itemsMap['cibo-gourmet'],
      'videogame',
    );
    expect(gSpam.ok).toBe(false);
    expect(gSpam.warningCode).toBe('gourmet_already_fed_today');

    // Day 2 tick clears gourmetFedToday while keeping streak
    const day2 = executeManualNewDayTick({
      trainer: g1.updatedTrainer,
      team: [g1.updatedPokemon],
      speciesMap,
      options: {
        days: 1,
        consumeRations: false,
        applyLongRest: false,
        healLethalDamage: false,
        advanceDaycare: false,
        advanceEggs: false,
        rechargeKeyStone: false,
        triggerHoneyGather: false,
        triggerRegenerator: false,
        triggerPickup: false,
      },
    });
    expect(day2.team[0].gourmetFedToday).toBeUndefined();
    expect(day2.team[0].gourmetMealsStreak).toBe(1);

    const g2 = applyItemToPokemon(
      day2.trainer,
      day2.team[0],
      sp,
      itemsMap['cibo-gourmet'],
      'videogame',
    );
    expect(g2.ok).toBe(true);
    expect(g2.updatedPokemon.happiness).toBe(2);
    expect(g2.updatedPokemon.gourmetMealsStreak).toBe(2);

    // Day 3 tick -> 3rd regular Gourmet meal grants +1 Happiness and resets streak
    const day3 = executeManualNewDayTick({
      trainer: g2.updatedTrainer,
      team: [g2.updatedPokemon],
      speciesMap,
      options: {
        days: 1,
        consumeRations: false,
        applyLongRest: false,
        healLethalDamage: false,
        advanceDaycare: false,
        advanceEggs: false,
        rechargeKeyStone: false,
        triggerHoneyGather: false,
        triggerRegenerator: false,
        triggerPickup: false,
      },
    });
    const g3 = applyItemToPokemon(
      day3.trainer,
      day3.team[0],
      sp,
      itemsMap['cibo-gourmet'],
      'videogame',
    );
    expect(g3.ok).toBe(true);
    expect(g3.updatedPokemon.happiness).toBe(3);
    expect(g3.updatedPokemon.gourmetMealsStreak).toBeUndefined();
  });

  it('enforces and clears healLockedUntilNextDay in runPokemonCenterRest and applyPokemonCenterHeal', () => {
    const sp = speciesMap.snorlax ?? speciesMap.pikachu ?? Object.values(speciesMap)[0];
    const baseMon = createPokemonFromSpecies(sp, 'standard', movesMap);
    const derived = calculateDerivedStats(baseMon, sp, 'videogame');
    const trainer = normalizeTrainer({});

    const lockedMon: PokemonInstance = {
      ...baseMon,
      nickname: 'LockedMon',
      currentHp: 1,
      healLockedUntilNextDay: true,
    };
    const lockedBoxMon: PokemonInstance = {
      ...baseMon,
      instanceId: 'box-locked-1',
      nickname: 'LockedBoxMon',
      currentHp: 2,
      healLockedUntilNextDay: true,
    };

    // 1. Same-day runPokemonCenterRest skips HP recovery with soft warning and keeps lock
    const sameDayRest = runPokemonCenterRest(
      trainer,
      [lockedMon],
      speciesMap,
      'videogame',
    );
    expect(sameDayRest.updatedTeam[0].currentHp).toBe(1);
    expect(sameDayRest.updatedTeam[0].healLockedUntilNextDay).toBe(true);
    expect(sameDayRest.warningsIt?.length).toBeGreaterThan(0);

    // 2. Master override restores full HP and deletes healLockedUntilNextDay
    const overrideRest = runPokemonCenterRest(
      trainer,
      [lockedMon],
      speciesMap,
      'videogame',
      { allowMasterOverride: true },
    );
    expect(overrideRest.updatedTeam[0].currentHp).toBe(derived.maxHp);
    expect(overrideRest.updatedTeam[0].healLockedUntilNextDay).toBeUndefined();
    expect('healLockedUntilNextDay' in overrideRest.updatedTeam[0]).toBe(false);
    expect(overrideRest.warningsIt?.some((w) => w.includes('Override Master'))).toBe(
      true,
    );

    // 3. Next-day rest restores full HP and deletes healLockedUntilNextDay with no lock warning
    const nextDayRest = runPokemonCenterRest(
      trainer,
      [lockedMon],
      speciesMap,
      'videogame',
      { nextDay: true },
    );
    expect(nextDayRest.updatedTeam[0].currentHp).toBe(derived.maxHp);
    expect(nextDayRest.updatedTeam[0].healLockedUntilNextDay).toBeUndefined();
    expect(nextDayRest.warningsIt).toBeUndefined();

    // 4. applyPokemonCenterHeal respects lock for both team and PC Box on same day
    const sameDayCenter = applyPokemonCenterHeal({
      trainer,
      team: [lockedMon],
      pcBox: [lockedBoxMon],
      speciesMap,
      includePcBox: true,
    });
    expect(sameDayCenter.team[0].currentHp).toBe(1);
    expect(sameDayCenter.team[0].healLockedUntilNextDay).toBe(true);
    expect(sameDayCenter.pcBox[0].currentHp).toBe(2);
    expect(sameDayCenter.pcBox[0].healLockedUntilNextDay).toBe(true);
    expect(sameDayCenter.healedCount).toBe(0);
    expect(sameDayCenter.warningsIt?.length).toBe(2);

    // 5. applyPokemonCenterHeal heals and clears lock under Master override or nextDay
    const nextDayCenter = applyPokemonCenterHeal({
      trainer,
      team: [lockedMon],
      pcBox: [lockedBoxMon],
      speciesMap,
      includePcBox: true,
      nextDay: true,
    });
    expect(nextDayCenter.team[0].currentHp).toBe(derived.maxHp);
    expect(nextDayCenter.team[0].healLockedUntilNextDay).toBeUndefined();
    expect(nextDayCenter.pcBox[0].currentHp).toBe(derived.maxHp);
    expect(nextDayCenter.pcBox[0].healLockedUntilNextDay).toBeUndefined();
    expect(nextDayCenter.healedCount).toBe(2);
    expect(nextDayCenter.warningsIt).toBeUndefined();
  });

  it('rations multi-dose Superpozione (4u) and Iperpozione (14u) via Trainer.openPotionUnits and deletes the key at 0', () => {
    const sp = speciesMap.snorlax ?? speciesMap.pikachu ?? Object.values(speciesMap)[0];
    const baseMon = createPokemonFromSpecies(sp, 'ace', movesMap);
    const derived = calculateDerivedStats(baseMon, sp, 'videogame');
    expect(derived.maxHp).toBeGreaterThanOrEqual(8);

    const startTrainer = normalizeTrainer({
      inventory: {
        superpozione: 2,
        iperpozione: 1,
      },
    });

    // --- Superpozione (4 units): battle round 1 clamps to 3 HP, leaves 1 open unit ---
    const r1 = applyItemToPokemon(
      startTrainer,
      { ...baseMon, currentHp: 1 },
      sp,
      itemsMap.superpozione,
      'videogame',
      { inBattle: true },
    );
    expect(r1.ok).toBe(true);
    expect(r1.updatedPokemon.currentHp).toBe(4);
    expect(getInventoryCount(r1.updatedTrainer, 'superpozione')).toBe(1);
    expect(r1.updatedTrainer.openPotionUnits?.superpozione).toBe(1);

    // Round 2: uses remaining 1 unit from open bottle without consuming 2nd closed bottle, deletes key
    const r2 = applyItemToPokemon(
      r1.updatedTrainer,
      { ...r1.updatedPokemon, battleHpHealedThisRound: 0 },
      sp,
      itemsMap.superpozione,
      'videogame',
      { inBattle: true },
    );
    expect(r2.ok).toBe(true);
    expect(r2.updatedPokemon.currentHp).toBe(5);
    expect(getInventoryCount(r2.updatedTrainer, 'superpozione')).toBe(1);
    expect(r2.updatedTrainer.openPotionUnits?.superpozione).toBeUndefined();
    expect(r2.updatedTrainer.openPotionUnits).toBeUndefined();

    // Round 3: open bottle is exhausted, so now opens 2nd closed bottle
    const r3 = applyItemToPokemon(
      r2.updatedTrainer,
      { ...baseMon, currentHp: 1 },
      sp,
      itemsMap.superpozione,
      'videogame',
      { inBattle: true },
    );
    expect(r3.ok).toBe(true);
    expect(r3.updatedPokemon.currentHp).toBe(4);
    expect(getInventoryCount(r3.updatedTrainer, 'superpozione')).toBe(0);
    expect(r3.updatedTrainer.openPotionUnits?.superpozione).toBe(1);

    // --- Iperpozione (14 units): battle round 1 clamps to 3 HP, leaves 11 open units ---
    const h1 = applyItemToPokemon(
      startTrainer,
      { ...baseMon, currentHp: 1 },
      sp,
      itemsMap.iperpozione,
      'videogame',
      { inBattle: true },
    );
    expect(h1.ok).toBe(true);
    expect(h1.updatedPokemon.currentHp).toBe(4);
    expect(getInventoryCount(h1.updatedTrainer, 'iperpozione')).toBe(0);
    expect(h1.updatedTrainer.openPotionUnits?.iperpozione).toBe(11);

    // Even with 0 closed bottles in inventory, open units remain usable across teammates/rounds
    const h2 = applyItemToPokemon(
      h1.updatedTrainer,
      { ...baseMon, instanceId: 'ally-2', currentHp: 1 },
      sp,
      itemsMap.iperpozione,
      'videogame',
      { inBattle: true },
    );
    expect(h2.ok).toBe(true);
    expect(h2.updatedPokemon.currentHp).toBe(4);
    expect(getInventoryCount(h2.updatedTrainer, 'iperpozione')).toBe(0);
    expect(h2.updatedTrainer.openPotionUnits?.iperpozione).toBe(8);
  });
});

describe('Corebook v3.0 multi-hit, multi-target, and stat resolution fixes', () => {
  const realTypeChart = typeChartData as unknown as TypeChart;

  it('evaluateMultiTargetBatchPlan charges Will Point ONLY when move.costsWillPoint is true', () => {
    const attacker = {
      instanceId: 'atk-1',
      nickname: 'Pikachu',
      abilityId: 'statico',
    };
    const targetEntries = [
      { targetRefId: 'def-1', targetName: 'Bulbasaur' },
      { targetRefId: 'def-2', targetName: 'Charmander' },
    ];

    const planUndefined = evaluateMultiTargetBatchPlan({
      move: {
        id: 'surf',
        name: 'Surf',
        nameIt: 'Surf',
        type: 'Water',
        target: 'allFoes',
      },
      attacker,
      targetEntries,
    });
    expect(planUndefined.items.every((it) => !it.chargeWillPointOnce)).toBe(true);

    const planFalse = evaluateMultiTargetBatchPlan({
      move: {
        id: 'surf',
        name: 'Surf',
        nameIt: 'Surf',
        type: 'Water',
        target: 'allFoes',
        costsWillPoint: false,
      },
      attacker,
      targetEntries,
    });
    expect(planFalse.items.every((it) => !it.chargeWillPointOnce)).toBe(true);

    const planTrue = evaluateMultiTargetBatchPlan({
      move: {
        id: 'earthquake',
        name: 'Earthquake',
        nameIt: 'Terremoto',
        type: 'Ground',
        target: 'allFoes',
        costsWillPoint: true,
      },
      attacker,
      targetEntries,
    });
    expect(planTrue.items[0]?.chargeWillPointOnce).toBe(true);
    expect(planTrue.items[1]?.chargeWillPointOnce).toBe(false);
  });

  it('resolveTargetSecondaryEffects enforces Corpochiaro, Inversione, Baton Pass lock, Rompiforma vs Forza Interiore, and Dynamax flinch immunity', () => {
    const sp = speciesMap.pikachu ?? Object.values(speciesMap)[0];
    const baseMon = createPokemonFromSpecies(sp, 'standard', movesMap);
    const statDropMove: MoveData = {
      id: 'growl-aoe',
      name: 'Growl',
      nameIt: 'Ruggito',
      type: 'Normal',
      category: 'Support',
      power: 0,
      accuracyAttributes: ['dexterity'],
      accuracySkills: ['perform'],
      damageAttributes: [],
      target: 'allFoes',
      effectIt: 'Riduce Forza avversaria.',
      statChanges: [{ target: 'foe', stat: 'strength', delta: -1 }],
    };

    // 1. Corpochiaro blocks opponent stat drop
    const clearBodyRes = resolveTargetSecondaryEffects({
      move: statDropMove,
      attacker: { ...baseMon, instanceId: 'atk', abilityId: 'statico' },
      target: { ...baseMon, instanceId: 'def', abilityId: 'corpochiaro' },
      targetSpecies: sp,
      attackerModifiers: {},
      targetModifiers: {},
    });
    expect(clearBodyRes.targetModifiersChanged).toBe(false);
    expect(clearBodyRes.targetModifiers.strength ?? 0).toBe(0);
    expect(clearBodyRes.targetStatDeltas.strength).toBeUndefined();

    // 2. Inversione inverts opponent -1 into +1
    const contraryRes = resolveTargetSecondaryEffects({
      move: statDropMove,
      attacker: { ...baseMon, instanceId: 'atk', abilityId: 'statico' },
      target: { ...baseMon, instanceId: 'def', abilityId: 'inversione' },
      targetSpecies: sp,
      attackerModifiers: {},
      targetModifiers: {},
    });
    expect(contraryRes.targetModifiersChanged).toBe(true);
    expect(contraryRes.targetModifiers.strength).toBe(1);
    expect(contraryRes.targetStatDeltas.strength).toBe(1);

    // 3. Baton Pass self-boost lock blocks self stat boost
    const selfBoostMove: MoveData = {
      ...statDropMove,
      id: 'swords-dance',
      name: 'Swords Dance',
      nameIt: 'Danzaspada',
      target: 'self',
      statChanges: [{ target: 'self', stat: 'strength', delta: 2 }],
    };
    const bpLockedRes = resolveTargetSecondaryEffects({
      move: selfBoostMove,
      attacker: {
        ...baseMon,
        instanceId: 'atk',
        batonPassBoostLockRecipientId: 'ally-recipient',
      },
      target: { ...baseMon, instanceId: 'def' },
      targetSpecies: sp,
      attackerModifiers: {},
      targetModifiers: {},
    });
    expect(bpLockedRes.attackerModifiersChanged).toBe(false);
    expect(bpLockedRes.attackerModifiers.strength ?? 0).toBe(0);

    // 4. Forza Interiore blocks flinch, but Teravolt/Piroturbina (attackerAbility) overrides Forza Interiore
    const flinchChance: NonNullable<
      Parameters<typeof resolveTargetSecondaryEffects>[0]['chanceResults']
    > = [
      {
        descriptionIt: 'Tentennamento',
        status: 'flinch',
        roll: { dice: [6, 6, 6], triggered: true },
      },
    ];
    const innerFocusBlocked = resolveTargetSecondaryEffects({
      move: statDropMove,
      attacker: { ...baseMon, instanceId: 'atk', abilityId: 'statico' },
      target: { ...baseMon, instanceId: 'def', abilityId: 'forza-interiore' },
      targetSpecies: sp,
      attackerModifiers: {},
      targetModifiers: {},
      chanceResults: flinchChance,
    });
    expect(innerFocusBlocked.updatedTarget.flinched).toBeFalsy();

    const teravoltOverride = resolveTargetSecondaryEffects({
      move: statDropMove,
      attacker: { ...baseMon, instanceId: 'atk', abilityId: 'teravolt' },
      target: { ...baseMon, instanceId: 'def', abilityId: 'forza-interiore' },
      targetSpecies: sp,
      attackerModifiers: {},
      targetModifiers: {},
      chanceResults: flinchChance,
    });
    expect(teravoltOverride.updatedTarget.flinched).toBe(true);

    // 5. Dynamax target is immune to flinch (chance + postMoveFlinch)
    const dynamaxTransform: ActiveTransformation = {
      kind: 'dynamax',
      roundsRemaining: 3,
      zMoveUsed: false,
      teraFirstMoveUsed: false,
    };
    const dynamaxBlocked = resolveTargetSecondaryEffects({
      move: statDropMove,
      attacker: { ...baseMon, instanceId: 'atk', abilityId: 'rompiforma' },
      target: { ...baseMon, instanceId: 'def', abilityId: 'statico' },
      targetSpecies: sp,
      attackerModifiers: {},
      targetModifiers: {},
      chanceResults: flinchChance,
      postMoveFlinch: true,
      targetTransform: dynamaxTransform,
    });
    expect(dynamaxBlocked.updatedTarget.flinched).toBeFalsy();
  });

  it('resolveTargetSecondaryEffects centralizes Clear Amulet pre-checks and attacker reactive boosts on Mirror Armor reflection', () => {
    const bisharpSp =
      speciesMap.bisharp ?? speciesMap.pikachu ?? Object.values(speciesMap)[0];
    const corviknightSp =
      speciesMap.corviknight ??
      speciesMap.pikachu ??
      Object.values(speciesMap)[0];
    const bisharpBase = createPokemonFromSpecies(
      bisharpSp,
      'standard',
      movesMap,
    );
    const corviknightBase = createPokemonFromSpecies(
      corviknightSp,
      'standard',
      movesMap,
    );

    const tailWhipMove: MoveData = movesMap.colpocoda ?? {
      id: 'colpocoda',
      name: 'Tail Whip',
      nameIt: 'Colpocoda',
      type: 'Normal',
      category: 'Support',
      power: 0,
      accuracyAttributes: ['dexterity'],
      accuracySkills: ['perform'],
      damageAttributes: [],
      target: 'allFoes',
      effectIt: 'Riduce la Difesa avversaria.',
      statChanges: [{ target: 'foe', stat: 'defense', delta: -1 }],
    };

    const corviknightMirrorArmor: PokemonInstance = {
      ...corviknightBase,
      instanceId: 'corviknight-1',
      nickname: 'Corviknight',
      abilityId: 'blindospecchio',
    };

    // 1. Bisharp with Agonismo + Ciondolochiaro vs Blindospecchio:
    //    reflected drop is blocked by Clear Amulet BEFORE Defiant triggers.
    const bisharpWithAmulet: PokemonInstance = {
      ...bisharpBase,
      instanceId: 'bisharp-amulet',
      nickname: 'Bisharp',
      abilityId: 'agonismo',
      heldItem: 'ciondolochiaro',
    };
    const initialAtkMods = {};
    const amuletReflectedRes = resolveTargetSecondaryEffects({
      move: tailWhipMove,
      attacker: bisharpWithAmulet,
      target: corviknightMirrorArmor,
      targetSpecies: corviknightSp,
      attackerModifiers: initialAtkMods,
      targetModifiers: {},
      itemsMap,
    });
    expect(amuletReflectedRes.attackerModifiersChanged).toBe(false);
    expect(amuletReflectedRes.attackerModifiers.defense ?? 0).toBe(0);
    expect(amuletReflectedRes.attackerModifiers.strength ?? 0).toBe(0);
    expect(amuletReflectedRes.attackerStatDeltas.defense).toBeUndefined();
    expect(amuletReflectedRes.attackerStatDeltas.strength).toBeUndefined();
    expect(amuletReflectedRes.updatedAttacker.defiantTriggered).toBeFalsy();
    expect(
      amuletReflectedRes.notes.some((n) => n.includes('Ciondolochiaro')),
    ).toBe(true);
    expect(amuletReflectedRes.notes.some((n) => n.includes('Agonismo'))).toBe(
      false,
    );
    expect(initialAtkMods).toEqual({});
    expect(bisharpWithAmulet.defiantTriggered).toBeFalsy();

    // 2. Bisharp with Agonismo (no Clear Amulet) vs Blindospecchio:
    //    reflected Defense -1 applies, Defiant grants +2 Strength, defiantTriggered set immutably.
    const bisharpDefiant: PokemonInstance = {
      ...bisharpBase,
      instanceId: 'bisharp-defiant',
      nickname: 'Bisharp',
      abilityId: 'agonismo',
      heldItem: undefined,
    };
    const defiantRes = resolveTargetSecondaryEffects({
      move: tailWhipMove,
      attacker: bisharpDefiant,
      target: corviknightMirrorArmor,
      targetSpecies: corviknightSp,
      attackerModifiers: {},
      targetModifiers: {},
      itemsMap,
    });
    expect(defiantRes.attackerModifiersChanged).toBe(true);
    expect(defiantRes.attackerModifiers.defense).toBe(-1);
    expect(defiantRes.attackerModifiers.strength).toBe(2);
    expect(defiantRes.attackerStatDeltas.defense).toBe(-1);
    expect(defiantRes.attackerStatDeltas.strength).toBe(2);
    expect(defiantRes.updatedAttacker.defiantTriggered).toBe(true);
    expect(bisharpDefiant.defiantTriggered).toBeFalsy();

    // 3. Second reflected stat drop in the same battle does NOT re-trigger Defiant
    const spDefDropMove: MoveData = {
      ...tailWhipMove,
      id: 'fake-tears-test',
      name: 'Fake Tears',
      nameIt: 'Falselacrime',
      statChanges: [{ target: 'foe', stat: 'spDefense', delta: -1 }],
    };
    const defiantSecondRes = resolveTargetSecondaryEffects({
      move: spDefDropMove,
      attacker: defiantRes.updatedAttacker,
      target: corviknightMirrorArmor,
      targetSpecies: corviknightSp,
      attackerModifiers: {},
      targetModifiers: {},
      itemsMap,
    });
    expect(defiantSecondRes.attackerModifiers.spDefense).toBe(-1);
    expect(defiantSecondRes.attackerModifiers.strength ?? 0).toBe(0);
    expect(defiantSecondRes.attackerStatDeltas.strength).toBeUndefined();
    expect(defiantSecondRes.notes.some((n) => n.includes('Agonismo'))).toBe(
      false,
    );

    // 4. Multi-stat reflected drop in a single move threads nextAttacker so Defiant fires only once
    const dualDropMove: MoveData = {
      ...tailWhipMove,
      id: 'dual-drop-test',
      name: 'Dual Drop',
      nameIt: 'Doppio Calo',
      statChanges: [
        { target: 'foe', stat: 'defense', delta: -1 },
        { target: 'foe', stat: 'spDefense', delta: -1 },
      ],
    };
    const dualDefiantRes = resolveTargetSecondaryEffects({
      move: dualDropMove,
      attacker: bisharpDefiant,
      target: corviknightMirrorArmor,
      targetSpecies: corviknightSp,
      attackerModifiers: {},
      targetModifiers: {},
      itemsMap,
    });
    expect(dualDefiantRes.attackerModifiers.defense).toBe(-1);
    expect(dualDefiantRes.attackerModifiers.spDefense).toBe(-1);
    expect(dualDefiantRes.attackerModifiers.strength).toBe(2);
    expect(dualDefiantRes.updatedAttacker.defiantTriggered).toBe(true);

    // 5. Attacker with Tenacia (Competitive, no Clear Amulet) vs Blindospecchio:
    //    applies defense: -1, special: +2, and sets competitiveTriggered once per battle.
    const competitiveAttacker: PokemonInstance = {
      ...bisharpBase,
      instanceId: 'milotic-comp',
      nickname: 'Milotic',
      abilityId: 'tenacia',
      heldItem: undefined,
    };
    const compRes = resolveTargetSecondaryEffects({
      move: tailWhipMove,
      attacker: competitiveAttacker,
      target: corviknightMirrorArmor,
      targetSpecies: corviknightSp,
      attackerModifiers: {},
      targetModifiers: {},
      itemsMap,
    });
    expect(compRes.attackerModifiers.defense).toBe(-1);
    expect(compRes.attackerModifiers.special).toBe(2);
    expect(compRes.attackerStatDeltas.special).toBe(2);
    expect(compRes.updatedAttacker.competitiveTriggered).toBe(true);
    expect(competitiveAttacker.competitiveTriggered).toBeFalsy();

    const compSecondRes = resolveTargetSecondaryEffects({
      move: spDefDropMove,
      attacker: compRes.updatedAttacker,
      target: corviknightMirrorArmor,
      targetSpecies: corviknightSp,
      attackerModifiers: {},
      targetModifiers: {},
      itemsMap,
    });
    expect(compSecondRes.attackerModifiers.spDefense).toBe(-1);
    expect(compSecondRes.attackerModifiers.special ?? 0).toBe(0);
    expect(compSecondRes.notes.some((n) => n.includes('Tenacia'))).toBe(false);

    // 6. Direct opponent stat drop vs defender with Clear Amulet + Defiant:
    //    blocked before Defiant triggers (no drop and no bogus +2 Strength boost).
    const defenderWithAmuletAndDefiant: PokemonInstance = {
      ...bisharpBase,
      instanceId: 'def-amulet-defiant',
      nickname: 'BisharpDifensore',
      abilityId: 'agonismo',
      heldItem: 'ciondolochiaro',
    };
    const directAmuletRes = resolveTargetSecondaryEffects({
      move: tailWhipMove,
      attacker: { ...corviknightBase, instanceId: 'atk-plain', abilityId: 'pressione' },
      target: defenderWithAmuletAndDefiant,
      targetSpecies: bisharpSp,
      attackerModifiers: {},
      targetModifiers: {},
      itemsMap,
    });
    expect(directAmuletRes.targetModifiersChanged).toBe(false);
    expect(directAmuletRes.targetModifiers.defense ?? 0).toBe(0);
    expect(directAmuletRes.targetModifiers.strength ?? 0).toBe(0);
    expect(directAmuletRes.updatedTarget.defiantTriggered).toBeFalsy();
    expect(
      directAmuletRes.notes.some((n) => n.includes('Ciondolochiaro')),
    ).toBe(true);
    expect(directAmuletRes.notes.some((n) => n.includes('Agonismo'))).toBe(
      false,
    );

    // 7. masterOverride bypasses Clear Amulet on both direct and reflected drops
    const masterOverrideDirectRes = resolveTargetSecondaryEffects({
      move: tailWhipMove,
      attacker: { ...corviknightBase, instanceId: 'atk-plain', abilityId: 'pressione' },
      target: defenderWithAmuletAndDefiant,
      targetSpecies: bisharpSp,
      attackerModifiers: {},
      targetModifiers: {},
      itemsMap,
      masterOverride: true,
    });
    expect(masterOverrideDirectRes.targetModifiers.defense).toBe(-1);
    expect(masterOverrideDirectRes.targetModifiers.strength).toBe(2);
    expect(masterOverrideDirectRes.updatedTarget.defiantTriggered).toBe(true);

    const masterOverrideReflectedRes = resolveTargetSecondaryEffects({
      move: tailWhipMove,
      attacker: bisharpWithAmulet,
      target: corviknightMirrorArmor,
      targetSpecies: corviknightSp,
      attackerModifiers: {},
      targetModifiers: {},
      itemsMap,
      masterOverride: true,
    });
    expect(masterOverrideReflectedRes.attackerModifiers.defense).toBe(-1);
    expect(masterOverrideReflectedRes.attackerModifiers.strength).toBe(2);
    expect(masterOverrideReflectedRes.updatedAttacker.defiantTriggered).toBe(
      true,
    );

    // 8. Self-inflicted stat drops remain exempt from Clear Amulet protection
    const selfDropMove: MoveData = {
      ...tailWhipMove,
      id: 'close-combat-drop-test',
      name: 'Close Combat',
      nameIt: 'Zuffa',
      target: 'single',
      statChanges: [{ target: 'self', stat: 'defense', delta: -1 }],
    };
    const selfDropAmuletRes = resolveTargetSecondaryEffects({
      move: selfDropMove,
      attacker: {
        ...bisharpBase,
        instanceId: 'atk-self-drop',
        nickname: 'Lucario',
        abilityId: 'forza-interiore',
        heldItem: 'ciondolochiaro',
      },
      target: { ...corviknightBase, instanceId: 'def-plain', abilityId: 'pressione' },
      targetSpecies: corviknightSp,
      attackerModifiers: {},
      targetModifiers: {},
      itemsMap,
    });
    expect(selfDropAmuletRes.attackerModifiersChanged).toBe(true);
    expect(selfDropAmuletRes.attackerModifiers.defense).toBe(-1);
    expect(
      selfDropAmuletRes.notes.some((n) => n.includes('Ciondolochiaro')),
    ).toBe(false);
  });

  it('rollDamage tracks non-stacking defenderStatBoosts while preserving stacking for Giustizia', () => {
    const sp = speciesMap.pikachu ?? Object.values(speciesMap)[0];
    const baseMon = createPokemonFromSpecies(sp, 'standard', movesMap);

    const groundMove: MoveData = {
      id: 'mud-shot',
      name: 'Mud Shot',
      nameIt: 'Colpodifango',
      type: 'Ground',
      category: 'Special',
      power: 1,
      accuracyAttributes: ['dexterity'],
      accuracySkills: ['channel'],
      damageAttributes: ['special'],
      target: 'single',
      effectIt: 'Attacco Terra.',
    };

    // Furore (+2 Special at <=50% HP) + Vulneropolizza (+1 Strength, +1 Special on SE hit)
    // Non-stacking rule: Special must be max(2, 1) = 2 (NOT 3), Strength = 1
    const furoreDefBase: PokemonInstance = {
      ...baseMon,
      instanceId: 'def-furore',
      abilityId: 'furore',
      heldItem: 'vulneropolizza',
      attributes: { ...baseMon.attributes, vitality: 4, insight: 4 },
    };
    const furoreDerived = calculateDerivedStats(furoreDefBase, sp, 'videogame');
    const furoreDef: PokemonInstance = {
      ...furoreDefBase,
      currentHp: Math.floor(furoreDerived.maxHp / 2) + 1,
    };
    const atk: PokemonInstance = {
      ...baseMon,
      instanceId: 'atk-1',
      attributes: { ...baseMon.attributes, special: 2 },
    };
    const resFurore = rollDamage(
      {
        attacker: atk,
        attackerSpecies: sp,
        defender: furoreDef,
        defenderSpecies: sp,
        move: groundMove,
        defenseMode: 'videogame',
        itemsMap,
      },
      realTypeChart,
      alwaysSuccessRng,
    );
    expect(resFurore.consumeDefenderWeaknessPolicy).toBe(true);
    expect(resFurore.defenderStatBoosts?.special).toBe(2);
    expect(resFurore.defenderStatBoosts?.strength).toBe(1);
    expect(resFurore.defenderStatBoostsStacking).toBeUndefined();

    // Giustizia (+1 Strength on Dark hit) preserves defenderStatBoostsStacking: true
    const darkMove: MoveData = {
      ...groundMove,
      id: 'bite',
      name: 'Bite',
      nameIt: 'Morso',
      type: 'Dark',
      category: 'Physical',
      power: 2,
      damageAttributes: ['strength'],
    };
    const derived = calculateDerivedStats(baseMon, sp, 'videogame');
    const justifiedDef: PokemonInstance = {
      ...baseMon,
      instanceId: 'def-just',
      abilityId: 'giustizia',
      currentHp: derived.maxHp,
    };
    const resJust = rollDamage(
      {
        attacker: atk,
        attackerSpecies: sp,
        defender: justifiedDef,
        defenderSpecies: sp,
        move: darkMove,
        defenseMode: 'videogame',
        itemsMap,
      },
      realTypeChart,
      alwaysSuccessRng,
    );
    expect(resJust.defenderStatBoosts?.strength).toBe(1);
    expect(resJust.defenderStatBoostsStacking).toBe(true);
  });

  it('resolveMultiHitAttack resolves per-hit chance rolls, Life Orb recoil, Contraccolpo, contact recoil, and contact status on updatedAttacker', () => {
    const defSp = speciesMap.pikachu ?? Object.values(speciesMap)[0];
    const atkSp =
      speciesMap.bulbasaur ??
      Object.values(speciesMap).find((s) => !s.types.includes('Electric')) ??
      defSp;
    const baseAtk = createPokemonFromSpecies(atkSp, 'standard', movesMap);
    const baseDef = createPokemonFromSpecies(defSp, 'standard', movesMap);

    const doubleHitMove: MoveData = {
      id: 'pugni-corazzati-test',
      name: 'Double Iron Bash',
      nameIt: 'Pugni Corazzati',
      type: 'Steel',
      category: 'Physical',
      power: 2,
      accuracyAttributes: ['dexterity'],
      accuracySkills: ['brawl'],
      damageAttributes: ['strength'],
      target: 'single',
      effectIt:
        'Azione Doppia. Contraccolpo. Tira 3 Dadi Opportunità per far Tentennare il Bersaglio dopo ogni colpo.',
      chanceEffects: [{ dice: 3, status: 'flinch', descriptionIt: 'Tentenna' }],
    };

    const attacker: PokemonInstance = {
      ...baseAtk,
      instanceId: 'atk-mh',
      nickname: 'Melmetal',
      currentHp: 20,
      heldItem: 'assorbisfera',
      attributes: { ...baseAtk.attributes, strength: 3, dexterity: 4 },
      skills: { ...baseAtk.skills, brawl: 3 },
      statuses: [],
    };
    const defender: PokemonInstance = {
      ...baseDef,
      instanceId: 'def-mh',
      nickname: 'PikachuDef',
      currentHp: 30,
      abilityId: 'statico',
      heldItem: 'bitorzolelmo',
      attributes: { ...baseDef.attributes, vitality: 1, insight: 1 },
      statuses: [],
    };

    const summary = resolveMultiHitAttack(
      {
        attacker,
        attackerSpecies: atkSp,
        defender,
        move: doubleHitMove,
        actionNumber: 1,
        defenseMode: 'videogame',
      },
      {
        attacker,
        attackerSpecies: atkSp,
        defender,
        defenderSpecies: defSp,
        move: doubleHitMove,
        defenseMode: 'videogame',
        itemsMap,
      },
      2,
      realTypeChart,
      alwaysSuccessRng,
    );

    expect(summary.hitsLanded).toBe(2);
    expect(summary.chanceResults?.length).toBe(2);
    expect(summary.chanceResults?.every((c) => c.status === 'flinch' && c.roll.triggered)).toBe(
      true,
    );
    expect(summary.totalLifeOrbRecoil).toBeGreaterThan(0);
    expect(summary.totalMoveRecoil).toBeGreaterThan(0);
    expect(summary.totalContactRecoil).toBeGreaterThan(0);
    expect(summary.updatedAttacker).toBeDefined();
    expect(summary.updatedAttacker!.currentHp).toBeLessThan(attacker.currentHp);
    expect(
      summary.updatedAttacker!.statuses.some((s) => s.id === 'paralysis'),
    ).toBe(true);
    expect((summary.contactStatusLogs ?? []).length).toBeGreaterThan(0);
  });

  it('ignores shieldReduction on Vulnerable hits in rollDamage and blocks shield/non-shield reactions unless masterOverride is active [p. 87]', () => {
    const atkSp = speciesMap.charizard ?? Object.values(speciesMap)[0];
    const defSp = speciesMap.blastoise ?? Object.values(speciesMap)[1] ?? atkSp;
    const earthquake: MoveData = movesMap['terremoto'] ?? {
      id: 'terremoto',
      name: 'Earthquake',
      nameIt: 'Terremoto',
      type: 'Ground',
      category: 'Physical',
      power: 4,
      accuracyAttributes: ['dexterity'],
      accuracySkills: ['brawl'],
      damageAttributes: ['strength'],
      target: 'allFoes',
      effectIt: '',
      flavorIt: '',
    };
    const protect: MoveData = movesMap['protezione'] ?? {
      id: 'protezione',
      name: 'Protect',
      nameIt: 'Protezione',
      type: 'Normal',
      category: 'Support',
      power: 0,
      accuracyAttributes: ['vitality'],
      accuracySkills: ['evasion'],
      target: 'self',
      isShield: true,
      shieldReduction: 3,
      effectIt: '',
      flavorIt: '',
    };

    const baseAtk = createPokemonFromSpecies(atkSp, 'standard', movesMap);
    const baseDef = createPokemonFromSpecies(defSp, 'standard', movesMap);
    const attacker: PokemonInstance = {
      ...baseAtk,
      instanceId: 'atk-vuln',
      attributes: { ...baseAtk.attributes, strength: 4, dexterity: 4 },
    };
    const undergroundDefender: PokemonInstance = {
      ...baseDef,
      instanceId: 'def-vuln',
      attributes: { ...baseDef.attributes, vitality: 2, insight: 2 },
      outOfRange: {
        zone: 'underground',
        moveId: 'fossa',
        moveNameIt: 'Fossa',
        startedRound: 1,
      },
    };

    const alwaysSuccessRng = () => 0.99;
    const vulnDmg = rollDamage(
      {
        attacker,
        attackerSpecies: atkSp,
        defender: undergroundDefender,
        defenderSpecies: defSp,
        move: earthquake,
        defenseMode: 'videogame',
        shieldReduction: 3,
      },
      realTypeChart,
      alwaysSuccessRng,
    );
    const overrideDmg = rollDamage(
      {
        attacker,
        attackerSpecies: atkSp,
        defender: undergroundDefender,
        defenderSpecies: defSp,
        move: earthquake,
        defenseMode: 'videogame',
        shieldReduction: 3,
        masterOverride: true,
      },
      realTypeChart,
      alwaysSuccessRng,
    );
    // Without masterOverride: +2 Vulnerability extra damage and 0 shieldReduction;
    // with masterOverride: no +2 extra damage and -3 shieldReduction => 5 damage difference.
    expect(vulnDmg.finalDamage).toBe(overrideDmg.finalDamage + 5);

    const blockedShield = resolveShieldReaction({
      defender: undergroundDefender,
      defenderSpecies: defSp,
      shieldMove: protect,
      incomingMove: earthquake,
      attacker,
      actionNumber: 1,
      defenseMode: 'videogame',
      rng: alwaysSuccessRng,
    });
    expect(blockedShield.allowed).toBe(false);
    expect(blockedShield.softWarningIt).toContain('[p. 87]');

    const overriddenShield = resolveShieldReaction({
      defender: undergroundDefender,
      defenderSpecies: defSp,
      shieldMove: protect,
      incomingMove: earthquake,
      attacker,
      actionNumber: 1,
      defenseMode: 'videogame',
      masterOverride: true,
      rng: alwaysSuccessRng,
    });
    expect(overriddenShield.allowed).toBe(true);
    expect(overriddenShield.softWarningIt).toContain('Override Master');

    const blockedNonShield = checkVulnerabilityReactionGuard({
      defender: undergroundDefender,
      incomingMove: earthquake,
      attacker,
      reactionLabelIt: 'Attacco Rapido',
    });
    expect(blockedNonShield.allowed).toBe(false);
    expect(blockedNonShield.isVulnerableHit).toBe(true);
    expect(blockedNonShield.softWarningIt).toContain('[p. 87]');

    const allowedNonShieldOverride = checkVulnerabilityReactionGuard({
      defender: undergroundDefender,
      incomingMove: earthquake,
      attacker,
      reactionLabelIt: 'Attacco Rapido',
      masterOverride: true,
    });
    expect(allowedNonShieldOverride.allowed).toBe(true);
    expect(allowedNonShieldOverride.softWarningIt).toContain('Override Master');
  });

  it('enforces Fuori Tiro before rolling and deducts Will Point only when hitsLanded > 0 in resolveMultiHitAttack [p. 82, 84]', () => {
    const atkSp = speciesMap.charizard ?? Object.values(speciesMap)[0];
    const defSp = speciesMap.blastoise ?? Object.values(speciesMap)[1] ?? atkSp;
    const multiWillMove: MoveData = {
      id: 'test-multi-will',
      name: 'Multi Will',
      nameIt: 'Multi Volontà',
      type: 'Normal',
      category: 'Physical',
      power: 2,
      accuracyAttributes: ['dexterity'],
      accuracySkills: ['brawl'],
      damageAttributes: ['strength'],
      target: 'single',
      costsWillPoint: true,
      lowAccuracy: 0,
      effectIt: 'Azione Multipla.',
      flavorIt: '',
    };
    const baseAtk = createPokemonFromSpecies(atkSp, 'standard', movesMap);
    const baseDef = createPokemonFromSpecies(defSp, 'standard', movesMap);
    const attacker: PokemonInstance = {
      ...baseAtk,
      instanceId: 'atk-multi',
      currentWill: 3,
      attributes: { ...baseAtk.attributes, strength: 4, dexterity: 4 },
      skills: { ...baseAtk.skills, brawl: 2 },
    };
    const skyDefender: PokemonInstance = {
      ...baseDef,
      instanceId: 'def-sky',
      outOfRange: { zone: 'sky', moveId: 'volo', moveNameIt: 'Volo', startedRound: 1 },
    };
    const normalDefender: PokemonInstance = {
      ...baseDef,
      instanceId: 'def-ground',
    };

    const blocked = resolveMultiHitAttack(
      {
        attacker,
        attackerSpecies: atkSp,
        defender: skyDefender,
        move: multiWillMove,
        actionNumber: 1,
        defenseMode: 'videogame',
      },
      {
        attacker,
        attackerSpecies: atkSp,
        defender: skyDefender,
        defenderSpecies: defSp,
        move: multiWillMove,
        defenseMode: 'videogame',
      },
      3,
      realTypeChart,
      () => 0.99,
    );
    expect(blocked.blockedByOutOfRange).toBe(true);
    expect(blocked.hitsLanded).toBe(0);
    expect(blocked.willSpent).toBe(false);
    expect(blocked.updatedAttacker?.currentWill).toBe(3);

    const allMiss = resolveMultiHitAttack(
      {
        attacker,
        attackerSpecies: atkSp,
        defender: normalDefender,
        move: multiWillMove,
        actionNumber: 1,
        defenseMode: 'videogame',
      },
      {
        attacker,
        attackerSpecies: atkSp,
        defender: normalDefender,
        defenderSpecies: defSp,
        move: multiWillMove,
        defenseMode: 'videogame',
      },
      3,
      realTypeChart,
      () => 0.01,
    );
    expect(allMiss.hitsLanded).toBe(0);
    expect(allMiss.willSpent).toBe(false);
    expect(allMiss.updatedAttacker?.currentWill).toBe(3);

    const landed = resolveMultiHitAttack(
      {
        attacker,
        attackerSpecies: atkSp,
        defender: normalDefender,
        move: multiWillMove,
        actionNumber: 1,
        defenseMode: 'videogame',
      },
      {
        attacker,
        attackerSpecies: atkSp,
        defender: normalDefender,
        defenderSpecies: defSp,
        move: multiWillMove,
        defenseMode: 'videogame',
      },
      3,
      realTypeChart,
      () => 0.99,
    );
    expect(landed.hitsLanded).toBeGreaterThan(0);
    expect(landed.willSpent).toBe(true);
    expect(landed.updatedAttacker?.currentWill).toBe(2);
  });

  it('allows primopulsar [p. 463] and spade-telluriche [p. 537] to hit Fuori Tiro targets without Vulnerability', () => {
    const defSp = speciesMap.blastoise ?? Object.values(speciesMap)[0];
    const baseDef = createPokemonFromSpecies(defSp, 'standard', movesMap);
    const skyDefender: PokemonInstance = {
      ...baseDef,
      instanceId: 'def-oor',
      outOfRange: { zone: 'sky', moveId: 'volo', moveNameIt: 'Volo', startedRound: 1 },
    };

    for (const move of [
      movesMap['primopulsar'],
      movesMap['spade-telluriche'],
      { id: 'origin-pulse', nameIt: 'Primopulsar' },
      { id: 'precipice-blades', nameIt: 'Spade Telluriche' },
    ]) {
      const check = checkOutOfRangeIntangibility(skyDefender, move);
      expect(check.canHit, `${move.id} canHit`).toBe(true);
      expect(check.isVulnerableHit, `${move.id} isVulnerableHit`).toBe(false);
    }
  });
});

