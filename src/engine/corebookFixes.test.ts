import { describe, expect, it } from 'vitest';
import itemsData from '../../public/data/items.json';
import movesData from '../../public/data/moves.json';
import pokedexData from '../../public/data/pokedex.json';
import {
  applyItemToPokemon,
  applyPokemonCenterHeal,
  calculateDerivedStats,
  compareSkillCheckResults,
  createPokemonFromSpecies,
  executeManualNewDayTick,
  getInventoryCount,
  getSkillCheckPenaltySuccesses,
  normalizeTrainer,
  rollPokemonSkillCheck,
  runPokemonCenterRest,
  runTrainingSession,
  skillCheckResultToOpposedContender,
} from './index';
import type {
  ItemData,
  MoveData,
  PokemonInstance,
  PokemonSpecies,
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
