import { describe, expect, it } from 'vitest';
import pokedexData from '../../public/data/pokedex.json';
import movesData from '../../public/data/moves.json';
import typeChartData from '../../public/data/typeChart.json';
import abilitiesData from '../../public/data/abilities.json';
import itemsData from '../../public/data/items.json';
import { isHeldItemActive } from './heldItems';
import {
  Z_MOVE_REPEAT_WILL_COST,
  activateZMove,
  checkMaxImmunity,
  isMaxTransformation,
} from './transformations';
import { resolveEffectiveMaxHpForPokemon } from '../components/playerArena/helpers';
import {
  isItemRemovableByKnockOff,
  resolveDynamicMoveBonus,
  resolveSpecialDamageFormula,
  resolveSpecialPostMoveEffects,
} from './moveFormulas';
import {
  clampCombatStat,
  clampDefenseStat,
  getEffectivePhysicalAttribute,
} from './ranks';
import type { CombatantTurnEntry, PokemonInstance, StatusAilmentId } from '../types';
import {
  canUseMoveAsPriorityReaction,
  checkEmergencyExitTrigger,
  checkStatusImmunityByAbility,
  getDefenderEffectiveAbilityForAttack,
  getEffectiveAbilityId,
  getPowerAbilityStrengthBonus,
  getTypeRedirectAbility,
  hasTelepathyAbility,
  isDamageImmunityBypassAbility,
  isFullEffectBypassAbility,
  isImmuneToIndirectDamage,
  isImmuneToIntimidate,
  isImmuneToPowderMove,
  resolveEntryAbilityApplication,
  resolveIceFaceShieldDamage,
  resolvePostRollAbilityDamageModifiers,
  resolveStanceChangeBeforeMove,
  resolveStatChangeWithAbilities,
  shouldRestoreIceFace,
} from './abilities';
import {
  applyEndOfRoundTickInArena,
  resolveCombatHitResolutionState,
} from '../services/roomHelpers/combat';
import { applyStatDeltaMapWithAbilities } from '../services/roomHelpers/combatAbilities';
import { cleanPokemonAfterBattle as cleanEncounterPokemonAfterBattle } from './encounters';
import {
  aggregateMultiTargetOutcome,
  buildMultiKoReplacementQueue,
  computeMultiClashAttackerDamageDelta,
  detectMultiEntryAbilities,
  detectRedirectionMoveEffect,
  evaluateMultiTargetBatchPlan,
  pruneExpiredRedirections,
  resolveBattleSides,
  resolveMoveTargetsForBattle,
  resolveTargetRedirection,
  rollProgressiveMultiTargetDamage,
  syncBattlefieldSides,
} from './multiBattle';
import {
  CONTEST_CATEGORIES_META,
  buildContestRibbonName,
  computeContestStandings,
  createContestState,
  getMoveContestCategory,
  rollContestAppeal,
  rollContestIntroduction,
} from './contests';
import {
  awardTrainerBadge,
  awardTrainerRibbon,
  evaluateTrainerRankPromotion,
  getPokedexCompletionStats,
  markSpeciesCaught,
  markSpeciesSeen,
  syncPokedexFromRoster,
} from './trainer';
import {
  CRAFTING_RECIPES,
  MAX_MANUAL_NEW_DAY_DAYS,
  MAX_TRAINER_INVENTORY_KEYS,
  MAX_TRAINER_MONEY,
  addExtendedCheckContribution,
  advanceEggsByDays,
  advanceExtendedCheckRound,
  applyMedicineTreatment,
  applyPokemonCenterHeal,
  buildHatchedPokemonFromEgg,
  canCraftRecipe,
  closeExtendedCheck,
  createExtendedCheck,
  createPokemonEgg,
  evaluateMedicineCheck,
  executeCraftingRecipe,
  executeManualNewDayTick,
  resolveOutOfCombatDailyAbilities,
} from './outOfCombat';
import { DEFAULT_MANUAL_NEW_DAY_OPTIONS } from '../types';
import { STATUS_SHORT } from '../components/playerArena/helpers';
import { VALID_WEATHER_IDS } from '../services/roomHelpers/shared';
import * as weatherModule from './weather';
import * as terrainModule from './terrain';
import * as environmentModule from './environment';
import * as statusesModule from './statuses';
import * as combatModule from './combat';
import * as maneuversModule from './maneuvers';
import {
  WEATHER_LABELS_IT,
  applyTerrainActivationEffects,
  checkPsychicTerrainMoveBlock,
  getEnvChallengeSkillBonus,
  isPokemonGrounded,
  STATUS_LABELS_IT,
  ENV_CHALLENGE_CONFIGS,
  DEFAULT_SCENE_CLOCK,
  getEffectiveMoveFlags,
  getEffectiveMoveType,
  tickTailwindRounds,
  FREE_EXPENSE_PRESETS,
  HABITAT_CONFIGS,
  MORPHOSYNCHRO_LEVELS,
  DYNAMAX_EXTRA_HP,
  GIGAMAX_EXTRA_HP,
  POKEROLE_NATURES_IT,
  RANK_CONFIGS,
  RANK_ORDER,
  activateDynamax,
  activateMegaEvolution,
  activateTerastallize,
  advanceSceneClock,
  applyDamageToPokemon,
  applyItemToPokemon,
  applyNonStackingStatChange,
  applyStackingStatChange,
  applyRewardToTrainerAndTeam,
  applyTmItemToPokemon,
  applyVolatileBadges,
  attemptCapture,
  buyItem,
  calculateAccuracyPool,
  calculateCaptureParameters,
  calculateDamagePool,
  calculateDerivedStats,
  calculateTrainerDerivedStats,
  canOvercomeLimits,
  clearFlinchAfterAction,
  compareSkillCheckResults,
  createPokemonFromSpecies,
  createSecretMasterRoll,
  deriveCaptureFlagsFromSceneClock,
  detectMoveMultiHit,
  detectMoveRecoil,
  detectMoveTwoTurn,
  evolvePokemon,
  executePokemonSwap,
  spendFreeMoney,
  findEvolutionCandidates,
  findPreEvolutionSpecies,
  generateHabitatEncounter,
  generateHordeEncounter,
  generateQuickLootForRank,
  generateQuickNpcProfile,
  generateTravelComplication,
  generateWildPokemon,
  stripWildNicknameSuffix,
  getAvailableTransformations,
  getBallConsumptionDelta,
  getDefenderShieldReduction,
  getDisobedienceStatus,
  getDynamaxMoveNameIt,
  getEffectiveAttributeMax,
  getSanitizedRareCandyBoost,
  getEvolutionReadiness,
  getInventoryCount,
  getLearnableMovesForRank,
  getLearnsetMoveTpCost,
  getMorphosynchroInfo,
  getMoveEffectivenessPreview,
  getNarrativeAbilityReminders,
  getPainPenalization,
  getRetrainTpCost,
  getSellPrice,
  getSpentPoints,
  getTypeEffectiveness,
  getZCrystalType,
  getZMoveDamageBonusDice,
  getZMoveMaxEffects,
  hasAbility,
  inflictStatus,
  learnMoveOvercomeLimits,
  maintainMegaEvolution,
  mapMoveToDynamaxMove,
  markTeraFirstMoveUsed,
  normalizeAbilityId,
  normalizeSceneClock,
  normalizeTrainer,
  pickSpeciesForHabitat,
  probabilityAtLeastSuccesses,
  processEndOfRoundStatuses,
  rankUpPokemon,
  recruitWildByFriendship,
  rememberMoveWithTp,
  resolveCombatStatCap,
  resolveEntryHazardsOnSwitch,
  resolveFreezeIceBlockDamage,
  resolveMultiHitAttack,
  resolveOneHpSurvival,
  resolveOpposedSkillCheck,
  resolvePostMoveEffects,
  resolveReaction,
  resolveTransformationCombatModifiers,
  retrainPokemon,
  rollAccuracy,
  rollChanceDice,
  rollDamage,
  rollDicePool,
  rollDisobedienceCheck,
  rollEnvChallengeEndOfRound,
  rollExtremeWeatherStartOfRoundHazard,
  rollFleeAttempt,
  canOverwriteWeather,
  checkWeatherStatusImmunity,
  getWeatherDamagePoolBonus,
  rollInitiative,
  spendMoveWillPoint,
  rollMorphosynchroStatusCure,
  rollPokemonManeuver,
  rollPokemonSkillCheck,
  rollRecoilDamage,
  rollStatusRecovery,
  rollTrainerManeuver,
  rollTrainerSkillCheck,
  runCampRest,
  runDaycareStay,
  runPartyRest,
  runPokemonCenterRest,
  runTrainingSession,
  sellItem,
  shouldConsumeTeraFirstMove,
  teachMoveViaTutor,
  tickTransformationEndOfRound,
  tickVolatileBadgesEndOfRound,
  createDefaultTurnTracker,
  resolveInitiativeTies,
  sortTurnEntries,
  rollTurnTrackerInitiatives,
  canUserRespondToPendingReaction,
  resolveArenaTurnBannerState,
  getActionPenaltySummary,
  isMasterControlledActor,
  getNextActionNumberForEntry,
  isOverRoundActionLimit,
  isOverRoundSwitchLimit,
  recordCombatantAction,
  adjustCombatantActions,
  replaceCombatantOnSwitch,
  upsertCombatantInTracker,
  removeCombatantFromTracker,
  delayActiveTurn,
  jumpToCombatantTurn,
  advanceTurn,
  startNextRoundInTracker,
  buildBattleVictorySummary,
  calculateBattleTrainingPoints,
  checkOutOfRangeIntangibility,
  resolveDamageRollWithDice,
  cleanPokemonAfterBattle,
  createTrainerTurnEntry,
  detectEntryAbilityPrompt,
  detectTwoTurnMove,
  evaluateTwoTurnMoveStart,
  evaluateWildEscape,
  findNpcTrainerForPokemon,
  getAliveNpcTeamPokemon,
  getCombatDisobedienceInfo,
  resolveContactStatusAbilities,
  resolveMoxieOnKo,
  rollCombatDisobedienceCheck,
  canUserAdvanceTurn,
  isSubstituteMove,
  doesMoveBypassSubstitute,
  createSubstituteForPokemon,
  absorbDamageWithSubstitute,
  isBatonPassMove,
  extractBatonPassPayload,
  applyBatonPassPayload,
  isPerishSongMove,
  applyPerishSongToCombatant,
  isTransformMove,
  applyTransformToPokemon,
  revertTransformOnPokemon,
  clearSwitchResetVolatiles,
  adjustInventory,
  getBallFetchPostBattleBall,
  PROBLEMA_DI_STATO_IDS,
  resolveBallFetchRecovery,
  resolveCaptureWorkflow,
  rollTrainerCaptureThrow,
  NEUTRAL_MANEUVERS,
  pickFrom,
  createEmptyBattlefield,
  getEffectiveTypesWithEnvironment,
  getTotalVitaminsUsed,
  parseEvolutionInfo,
  getCombatantSide,
  getAlliesOf,
  getFoesOf,
  getRankIndex,
  getNextRank,
  normalizePokedexTracker,
  createEmptyTransformation,
  revertMegaEvolution,
  getMegaFormsForSpecies,
  getGigamaxFormsForSpecies,
  isExtremeWeather,
  getHeldItemEffect,
  TEMPORARY_STATUS_IDS,
  isTemporaryStatus,
  hasPermanentStatusProblem,
  getEffectiveStatusTypes,
  isImmuneToStatus,
} from './index';
import {
  HELD_ITEM_EFFECTS,
  applyVitaminToPokemon,
  getHeldItemBattleMetadata,
  getHeldItemWarnings,
  getWeatherRockBonusRounds,
  isAirBalloonActive,
  isEquippableHeldItem,
  tryTriggerHeldBerry,
  tryTriggerMentalHerb,
  tryTriggerWhiteHerb,
} from './items';
import {
  getEffectiveAttributeMin,
  parseEvolutionRequirement,
  resolveEvolutionItemConsumption,
} from './leveling';
import type {
  AbilityData,
  ItemData,
  MoveData,
  PokemonSpecies,
  PokemonType,
  RankId,
  TypeChart,
} from '../types';

const pokedex = pokedexData as PokemonSpecies[];
const moves = movesData as MoveData[];
const typeChart = typeChartData as TypeChart;
const abilities = abilitiesData as AbilityData[];

const speciesMap = Object.fromEntries(pokedex.map((p) => [p.id, p])) as Record<
  string,
  PokemonSpecies
>;
const movesMap = Object.fromEntries(moves.map((m) => [m.id, m])) as Record<
  string,
  MoveData
>;
const abilitiesMap = Object.fromEntries(
  abilities.map((a) => [a.id, a]),
) as Record<string, AbilityData>;

/** Helper to create deterministic rng from fixed die faces [1..6]. */
function seqRng(faces: number[]): () => number {
  let i = 0;
  return () => {
    const face = faces[i % faces.length];
    i++;
    return (face - 0.5) / 6;
  };
}

describe('JSON Data Integrity (Corebook 3.0)', () => {
  it('contains all 18 Pokémon types in typeChart.json', () => {
    const expectedTypes: PokemonType[] = [
      'Normal',
      'Bug',
      'Dark',
      'Dragon',
      'Electric',
      'Fairy',
      'Fight',
      'Fire',
      'Flying',
      'Ghost',
      'Grass',
      'Ground',
      'Ice',
      'Poison',
      'Psychic',
      'Rock',
      'Steel',
      'Water',
    ];
    expect(Object.keys(typeChart).sort()).toEqual(expectedTypes.sort());
  });

  it('loads full Corebook 3.0 scale datasets with zero duplicate IDs and valid cross-references', () => {
    expect(pokedex.length).toBeGreaterThanOrEqual(1000);
    expect(moves.length).toBeGreaterThanOrEqual(840);
    expect(abilities.length).toBeGreaterThanOrEqual(300);

    expect(new Set(pokedex.map((p) => p.id)).size).toBe(pokedex.length);
    expect(new Set(moves.map((m) => m.id)).size).toBe(moves.length);
    expect(new Set(abilities.map((a) => a.id)).size).toBe(abilities.length);

    const rankSet = new Set<string>(RANK_ORDER);
    const validCategories = new Set(['Physical', 'Special', 'Support']);

    for (const sp of pokedex) {
      expect(sp.name.trim().length).toBeGreaterThan(0);
      expect(sp.name.startsWith('#')).toBe(false);
      expect(sp.types.length).toBeGreaterThanOrEqual(1);
      expect(sp.types.length).toBeLessThanOrEqual(2);
      for (const t of sp.types) {
        expect(typeChart[t]).toBeDefined();
      }
      expect(sp.baseHp).toBeGreaterThanOrEqual(1);
      expect(rankSet.has(sp.suggestedRank)).toBe(true);
      for (const attrRange of Object.values(sp.attributes)) {
        expect(attrRange.min).toBeGreaterThanOrEqual(1);
        expect(attrRange.max).toBeGreaterThanOrEqual(attrRange.min);
        expect(attrRange.max).toBeLessThanOrEqual(12);
      }
      expect(sp.abilities.length).toBeGreaterThanOrEqual(1);
      for (const ab of sp.abilities) {
        expect(abilitiesMap[ab]).toBeDefined();
      }
      expect(sp.learnset.length).toBeGreaterThanOrEqual(1);
      for (const entry of sp.learnset) {
        expect(movesMap[entry.moveId]).toBeDefined();
        expect(rankSet.has(entry.rank)).toBe(true);
      }
    }

    for (const mv of moves) {
      expect(mv.nameIt.trim().length).toBeGreaterThan(0);
      expect(typeChart[mv.type]).toBeDefined();
      expect(validCategories.has(mv.category)).toBe(true);
      expect(mv.power).toBeGreaterThanOrEqual(0);
      expect(mv.accuracyAttributes.length).toBeGreaterThanOrEqual(1);
      if (mv.accuracyMode === 'missing_social' || mv.id === 'preghiera-vitale') {
        expect(mv.accuracySkills).toEqual([]);
      } else {
        expect(mv.accuracySkills.length).toBeGreaterThanOrEqual(1);
      }
      expect(mv.effectIt.trim().length).toBeGreaterThan(0);
    }
  });

  it('preserves canonical starters and verified Corebook 3.0 extraction fixes', () => {
    const starterChecks = [
      {
        id: 'bulbasaur',
        dexNumber: 1,
        types: ['Grass', 'Poison'],
        baseHp: 3,
        abilities: ['overgrow', 'chlorophyll'],
      },
      {
        id: 'charmander',
        dexNumber: 4,
        types: ['Fire'],
        baseHp: 3,
        abilities: ['blaze', 'solar-power'],
      },
      {
        id: 'squirtle',
        dexNumber: 7,
        types: ['Water'],
        baseHp: 3,
        abilities: ['torrent', 'rain-dish'],
      },
      {
        id: 'pidgey',
        dexNumber: 16,
        types: ['Normal', 'Flying'],
        baseHp: 3,
        abilities: ['keen-eye', 'tangled-feet'],
      },
      {
        id: 'rattata',
        dexNumber: 19,
        types: ['Normal'],
        baseHp: 3,
        abilities: ['run-away', 'guts'],
      },
      {
        id: 'pikachu',
        dexNumber: 25,
        types: ['Electric'],
        baseHp: 4,
        abilities: ['static', 'lightning-rod'],
      },
    ];

    for (const check of starterChecks) {
      const sp = speciesMap[check.id];
      expect(sp).toBeDefined();
      expect(sp.dexNumber).toBe(check.dexNumber);
      expect(sp.types).toEqual(check.types);
      expect(sp.baseHp).toBe(check.baseHp);
      expect(sp.abilities).toEqual(check.abilities);
      expect(sp.learnset.length).toBeGreaterThanOrEqual(10);
    }

    // Verified header merge & move fixes
    expect(speciesMap.scyther?.dexNumber).toBe(123);
    expect(speciesMap.scyther?.name).toBe('Scyther');
    expect(speciesMap.spinarak?.dexNumber).toBe(167);
    expect(speciesMap.spinarak?.name).toBe('Spinarak');
    expect(speciesMap.golurk?.dexNumber).toBe(623);
    expect(speciesMap.golurk?.name).toBe('Golurk');

    expect(movesMap.synthesis?.target).toBe('self');
    expect(movesMap.synthesis?.healHp).toBe(3);

    expect(movesMap.raggiometeora?.power).toBe(5);
    expect(movesMap.sottilcorno?.power).toBe(3);
    expect(movesMap.sottilcorno?.neverMiss).toBe(true);

    expect(movesMap['gas-corrosivo']?.category).toBe('Support');
    expect(movesMap['gas-corrosivo']?.power).toBe(0);
    expect(movesMap.velenotela?.category).toBe('Support');
    expect(movesMap.velenotela?.power).toBe(0);
    expect(movesMap.velenotela?.effectIt.startsWith('Bersaglio Singolo.')).toBe(
      true,
    );
    expect(movesMap.vastenergia?.nameIt).toBe('Vastenergia');
    expect(movesMap.vastenergia?.power).toBe(3);
  });
});

describe('Dice Engine (dice.ts)', () => {
  it('counts 4, 5, 6 as 1 success each and 1, 2, 3 as 0', () => {
    const res = rollDicePool(6, seqRng([1, 2, 3, 4, 5, 6]));
    expect(res.dice).toEqual([1, 2, 3, 4, 5, 6]);
    expect(res.successes).toBe(3);
    expect(res.diceCount).toBe(6);
  });

  it('handles 0 or negative dice pool gracefully', () => {
    expect(rollDicePool(0)).toEqual({ dice: [], successes: 0, diceCount: 0 });
    expect(rollDicePool(-3)).toEqual({ dice: [], successes: 0, diceCount: 0 });
  });

  it('triggers Chance Dice only when at least one 6 is rolled', () => {
    expect(rollChanceDice(3, seqRng([4, 5, 5])).triggered).toBe(false);
    expect(rollChanceDice(3, seqRng([1, 6, 2])).triggered).toBe(true);
  });

  it('calculates Initiative as Base Initiative + 1d6', () => {
    const init = rollInitiative(6, seqRng([4]));
    expect(init).toEqual({ base: 6, die: 4, total: 10 });
  });

  it('computes exact binomial probability for d6 success pools (p = 0.5)', () => {
    // 4d6 >= 2 successes: 1 - (C(4,0)+C(4,1))/16 = 11/16 = 0.6875
    expect(probabilityAtLeastSuccesses(4, 2)).toBeCloseTo(11 / 16, 6);
    expect(probabilityAtLeastSuccesses(4, 0)).toBe(1);
    expect(probabilityAtLeastSuccesses(4, 5)).toBe(0);
  });
});

describe('Combat Engine (combat.ts)', () => {
  it('computes single and dual type effectiveness including immunities and Lightning Rod', () => {
    expect(getTypeEffectiveness('Fire', ['Grass'], typeChart).modifier).toBe(1);
    expect(getTypeEffectiveness('Grass', ['Fire'], typeChart).modifier).toBe(-1);
    // Grass vs Bulbasaur (Grass/Poison) -> both resist Grass -> -2
    expect(
      getTypeEffectiveness('Grass', ['Grass', 'Poison'], typeChart).modifier,
    ).toBe(-2);
    // Fire vs Bulbasaur (Grass/Poison) -> Grass weak (+1), Poison neutral (0) -> +1
    expect(
      getTypeEffectiveness('Fire', ['Grass', 'Poison'], typeChart).modifier,
    ).toBe(1);
    // Ground vs Pidgey (Normal/Flying) -> Flying immune to Ground
    expect(
      getTypeEffectiveness('Ground', ['Normal', 'Flying'], typeChart).immune,
    ).toBe(true);
    // Electric vs Pikachu with Lightning Rod -> immune
    expect(
      getTypeEffectiveness('Electric', ['Electric'], typeChart, 'lightning-rod')
        .immune,
    ).toBe(true);
  });

  it('calculates Pain Penalization accurately (ITA p. 66: -3 at 1 HP) and supports Will Point mitigation', () => {
    expect(getPainPenalization(7, 7).penalty).toBe(0);
    expect(getPainPenalization(4, 7).penalty).toBe(0);
    expect(getPainPenalization(3, 7).penalty).toBe(1); // floor(7/2) = 3
    expect(getPainPenalization(1, 7).penalty).toBe(3); // ITA p. 66
    expect(getPainPenalization(0, 7)).toEqual({
      penalty: 0,
      fainted: true,
      labelIt: 'KO (Svenuto)',
    });

    const rattata = createPokemonFromSpecies(
      speciesMap.rattata,
      'rookie',
      movesMap,
    );
    rattata.attributes.vitality = 2; // Max HP 5
    rattata.currentHp = 1; // -3 Pain
    const squirtle = createPokemonFromSpecies(
      speciesMap.squirtle,
      'rookie',
      movesMap,
    );

    const acc1Pv = calculateAccuracyPool({
      attacker: rattata,
      attackerSpecies: speciesMap.rattata,
      move: movesMap.tackle,
      actionNumber: 1,
      defenseMode: 'videogame',
      ignoredPainSuccesses: 1,
    });
    expect(acc1Pv.painPenalty).toBe(2);

    const dmg3Pv = calculateDamagePool(
      {
        attacker: rattata,
        attackerSpecies: speciesMap.rattata,
        defender: squirtle,
        defenderSpecies: speciesMap.squirtle,
        move: movesMap.tackle,
        defenseMode: 'videogame',
        ignoredPainSuccesses: 3,
      },
      typeChart,
    );
    expect(dmg3Pv.damagePainPenalty).toBe(0);
  });

  it('computes Accuracy pool, multiple action requirements, Low Accuracy, Pain, and Crits', () => {
    const pikachu = createPokemonFromSpecies(
      speciesMap.pikachu,
      'rookie',
      movesMap,
    );
    pikachu.attributes.dexterity = 4;
    pikachu.skills.channel = 2; // 6 dice pool for Thunder Shock

    const acc1 = rollAccuracy(
      {
        attacker: pikachu,
        attackerSpecies: speciesMap.pikachu,
        move: movesMap['thunder-shock'],
        actionNumber: 1,
        defenseMode: 'videogame',
      },
      seqRng([6, 5, 4, 4, 1, 2]), // 4 successes vs req 1 => +3 over req => Crit!
    );
    expect(acc1.breakdown.dicePool).toBe(6);
    expect(acc1.breakdown.requiredSuccesses).toBe(1);
    expect(acc1.netSuccesses).toBe(4);
    expect(acc1.hit).toBe(true);
    expect(acc1.isCriticalHit).toBe(true);

    // 3rd action requires 3 successes; Poison Powder has Low Accuracy 3
    const bulbasaur = createPokemonFromSpecies(
      speciesMap.bulbasaur,
      'standard',
      movesMap,
    );
    bulbasaur.socialAttributes.clever = 3;
    bulbasaur.skills.nature = 2; // 5 dice
    const accPoison = rollAccuracy(
      {
        attacker: bulbasaur,
        attackerSpecies: speciesMap.bulbasaur,
        move: movesMap['poison-powder'],
        actionNumber: 1,
        defenseMode: 'videogame',
      },
      seqRng([6, 5, 4, 2, 1]), // 3 raw - 3 lowAccuracy = 0 net < 1 -> miss
    );
    expect(accPoison.breakdown.lowAccuracyPenalty).toBe(3);
    expect(accPoison.netSuccesses).toBe(0);
    expect(accPoison.hit).toBe(false);

    // High Critical move (Razor Leaf) needs only +2 above required
    bulbasaur.attributes.dexterity = 3;
    bulbasaur.skills.channel = 2;
    const accHighCrit = rollAccuracy(
      {
        attacker: bulbasaur,
        attackerSpecies: speciesMap.bulbasaur,
        move: movesMap['razor-leaf'],
        actionNumber: 1,
        defenseMode: 'videogame',
      },
      seqRng([6, 5, 4, 1, 1]), // 3 successes vs req 1 (+2) -> Crit!
    );
    expect(accHighCrit.isCriticalHit).toBe(true);

    // Keen Eye ignores negative accuracy modifiers
    const pidgey = createPokemonFromSpecies(
      speciesMap.pidgey,
      'rookie',
      movesMap,
      { abilityId: 'keen-eye' },
    );
    const keenBreakdown = calculateAccuracyPool({
      attacker: pidgey,
      attackerSpecies: speciesMap.pidgey,
      move: movesMap.tackle,
      actionNumber: 1,
      defenseMode: 'videogame',
      attackerModifiers: { accuracy: -2 },
    });
    expect(keenBreakdown.accuracyDebuffPenalty).toBe(0);
  });

  it('enforces Damage formula: minimum 1 die, STAB, Crit, 0-success Super-Effective rule, and Resistance reduction to 0', () => {
    const charmander = createPokemonFromSpecies(
      speciesMap.charmander,
      'rookie',
      movesMap,
    );
    charmander.attributes.special = 2; // 2 Special + 2 Ember + 1 STAB = 5 base

    const bulbasaur = createPokemonFromSpecies(
      speciesMap.bulbasaur,
      'rookie',
      movesMap,
    );
    bulbasaur.attributes.insight = 2; // Sp. Def = 2 => Pool = 5 - 2 = 3 d6

    const dmgPool = calculateDamagePool(
      {
        attacker: charmander,
        attackerSpecies: speciesMap.charmander,
        defender: bulbasaur,
        defenderSpecies: speciesMap.bulbasaur,
        move: movesMap.ember,
        defenseMode: 'videogame',
      },
      typeChart,
    );
    expect(dmgPool.stab).toBe(1);
    expect(dmgPool.finalDicePool).toBe(3);

    // Rule p. 65: 0 successes deal 1 base damage WITHOUT Super Effective (+1) bonus
    const zeroRoll = rollDamage(
      {
        attacker: charmander,
        attackerSpecies: speciesMap.charmander,
        defender: bulbasaur,
        defenderSpecies: speciesMap.bulbasaur,
        move: movesMap.ember,
        defenseMode: 'videogame',
      },
      typeChart,
      seqRng([1, 2, 3]), // 0 damage successes
    );
    expect(zeroRoll.rolledSuccesses).toBe(0);
    expect(zeroRoll.typeModifierApplied).toBe(0);
    expect(zeroRoll.finalDamage).toBe(1);

    // Rule p. 65: >= 1 success DOES apply Super Effective (+1)
    const hitRoll = rollDamage(
      {
        attacker: charmander,
        attackerSpecies: speciesMap.charmander,
        defender: bulbasaur,
        defenderSpecies: speciesMap.bulbasaur,
        move: movesMap.ember,
        defenseMode: 'videogame',
      },
      typeChart,
      seqRng([5, 6, 1, 2]), // 2 dmg successes (+1 Super Effective = 3 dmg), chance die 2
    );
    expect(hitRoll.rolledSuccesses).toBe(2);
    expect(hitRoll.typeModifierApplied).toBe(1);
    expect(hitRoll.finalDamage).toBe(3);

    // Resistance can reduce 1 base damage down to 0!
    const squirtle = createPokemonFromSpecies(
      speciesMap.squirtle,
      'rookie',
      movesMap,
    );
    const resistedZeroRoll = rollDamage(
      {
        attacker: charmander,
        attackerSpecies: speciesMap.charmander,
        defender: squirtle,
        defenderSpecies: speciesMap.squirtle,
        move: movesMap.ember,
        defenseMode: 'videogame',
      },
      typeChart,
      seqRng([1, 2, 3]),
    );
    expect(resistedZeroRoll.finalDamage).toBe(0);

    // Minimum 1 die even if target defense exceeds base damage pool
    squirtle.attributes.insight = 8;
    const minPool = calculateDamagePool(
      {
        attacker: charmander,
        attackerSpecies: speciesMap.charmander,
        defender: squirtle,
        defenderSpecies: speciesMap.squirtle,
        move: movesMap.ember,
        defenseMode: 'videogame',
      },
      typeChart,
    );
    expect(minPool.finalDicePool).toBe(1);
  });

  it('activates Blaze/Overgrow/Torrent +2 dice and ignores pain at <= half HP', () => {
    const bulbasaur = createPokemonFromSpecies(
      speciesMap.bulbasaur,
      'rookie',
      movesMap,
      { abilityId: 'overgrow' },
    );
    // Base HP 3 + Vit 2 = 5 HP; half floor(5/2) = 2 HP
    bulbasaur.currentHp = 2;

    const squirtle = createPokemonFromSpecies(
      speciesMap.squirtle,
      'rookie',
      movesMap,
    );

    const acc = calculateAccuracyPool({
      attacker: bulbasaur,
      attackerSpecies: speciesMap.bulbasaur,
      move: movesMap['vine-whip'],
      actionNumber: 1,
      defenseMode: 'videogame',
    });
    expect(acc.painPenalty).toBe(0);

    const dmg = calculateDamagePool(
      {
        attacker: bulbasaur,
        attackerSpecies: speciesMap.bulbasaur,
        defender: squirtle,
        defenderSpecies: speciesMap.squirtle,
        move: movesMap['vine-whip'],
        defenseMode: 'videogame',
      },
      typeChart,
    );
    expect(dmg.abilityBonus).toBe(2);
    expect(dmg.damagePainPenalty).toBe(0);
  });

  it('resolves Evasion and Clash reactions accurately', () => {
    const pidgey = createPokemonFromSpecies(
      speciesMap.pidgey,
      'rookie',
      movesMap,
    );
    pidgey.attributes.dexterity = 3;
    pidgey.skills.evasion = 2; // 5 dice

    const squirtle = createPokemonFromSpecies(
      speciesMap.squirtle,
      'rookie',
      movesMap,
    );

    const evade = resolveReaction(
      'evasion',
      pidgey,
      speciesMap.pidgey,
      speciesMap.squirtle,
      3,
      movesMap['water-gun'],
      'videogame',
      typeChart,
      undefined,
      seqRng([6, 5, 4, 1, 2]),
    );
    expect(evade.allowed).toBe(true);
    expect(evade.succeeded).toBe(true);

    // Aerial Ace cannot be Evaded
    const evadeNeverMiss = resolveReaction(
      'evasion',
      pidgey,
      speciesMap.pidgey,
      speciesMap.pidgey,
      2,
      movesMap['aerial-ace'],
      'videogame',
      typeChart,
    );
    expect(evadeNeverMiss.allowed).toBe(false);

    // Clash deals 1 +/- type effectiveness to both
    squirtle.attributes.special = 3;
    squirtle.skills.clash = 2;
    const clash = resolveReaction(
      'clash',
      squirtle,
      speciesMap.squirtle,
      speciesMap.pikachu,
      2,
      movesMap['thunder-shock'],
      'videogame',
      typeChart,
      { clashMove: movesMap['water-gun'] },
      seqRng([6, 4, 1, 2, 1]), // 2 successes >= 2
    );
    expect(clash.succeeded).toBe(true);
    // Water weak to Electric -> defender takes 2; Electric neutral to Water -> attacker takes 1
    expect(clash.clashDamageToDefender).toBe(2);
    expect(clash.clashDamageToAttacker).toBe(1);
  });

  it('handles Status Ailment immunities, upgrades, end-of-round damage, Paralysis, and Guts', () => {
    const charmander = createPokemonFromSpecies(
      speciesMap.charmander,
      'rookie',
      movesMap,
    );
    const burnBlocked = inflictStatus(charmander, speciesMap.charmander, 'burn1');
    expect(burnBlocked.appliedId).toBeNull();

    const rattata = createPokemonFromSpecies(
      speciesMap.rattata,
      'rookie',
      movesMap,
      { abilityId: 'guts' },
    );
    rattata.attributes.vitality = 2;
    rattata.currentHp = 5;

    const b1 = inflictStatus(rattata, speciesMap.rattata, 'burn1');
    expect(b1.appliedId).toBe('burn1');
    expect(b1.immediateDamage).toBe(1);
    expect(b1.updatedPokemon.currentHp).toBe(4);

    // Upgrade Burn1 -> Burn2
    const b2 = inflictStatus(b1.updatedPokemon, speciesMap.rattata, 'burn1');
    expect(b2.appliedId).toBe('burn2');
    expect(b2.immediateDamage).toBe(2);

    // Guts gives +2 Strength while affected by status ailment
    const derived = calculateDerivedStats(
      b2.updatedPokemon,
      speciesMap.rattata,
      'videogame',
    );
    expect(derived.clashPhysicalPool).toBe(rattata.attributes.strength + 2);

    // Paralysis lowers Dexterity by 2 down to 0 (ITA p. 90); normal debuffs stop at 1 (ITA p. 79)
    const para = inflictStatus(rattata, speciesMap.rattata, 'paralysis');
    const paraDerived = calculateDerivedStats(
      para.updatedPokemon,
      speciesMap.rattata,
      'videogame',
    );
    expect(paraDerived.effectiveDexterity).toBe(
      Math.max(0, rattata.attributes.dexterity - 2),
    );
    expect(paraDerived.baseInitiative).toBe(0);

    const normalDebuffDerived = calculateDerivedStats(
      rattata,
      speciesMap.rattata,
      'videogame',
      { dexterity: -3 },
    );
    expect(normalDebuffDerived.effectiveDexterity).toBe(1);

    const fastRattata = {
      ...para.updatedPokemon,
      attributes: { ...para.updatedPokemon.attributes, dexterity: 3 },
    };
    const combinedDebuffPara = calculateDerivedStats(
      fastRattata,
      speciesMap.rattata,
      'videogame',
      { dexterity: -2 },
    );
    expect(combinedDebuffPara.effectiveDexterity).toBe(0);

    // Badly Poisoned escalates by +1 each round
    const healthyRattata = { ...rattata, currentHp: 12 };
    const p1 = inflictStatus(healthyRattata, speciesMap.rattata, 'poison');
    const p2 = inflictStatus(p1.updatedPokemon, speciesMap.rattata, 'poison');
    expect(p2.appliedId).toBe('badlyPoisoned');
    const round1 = processEndOfRoundStatuses(p2.updatedPokemon);
    expect(round1.totalDamage).toBe(2); // 2 + 0
    const round2 = processEndOfRoundStatuses(round1.updatedPokemon);
    expect(round2.totalDamage).toBe(3); // 2 + 1

    // Burn recovery accumulates across rolls (Dex 2 + Athletic 0 = 2 d6 per turn; target 4)
    const rec1 = rollStatusRecovery(
      b1.updatedPokemon,
      'burn1',
      seqRng([6, 6]), // +2 successes (2/4)
    );
    expect(rec1.cured).toBe(false);
    const rec2 = rollStatusRecovery(
      rec1.updatedPokemon,
      'burn1',
      seqRng([6, 6]), // +2 successes (4/4 -> cured!)
    );
    expect(rec2.cured).toBe(true);
    expect(rec2.updatedPokemon.statuses).toHaveLength(0);

    // Apply damage clamps at 0
    const ko = applyDamageToPokemon(rattata, speciesMap.rattata, 99, 'videogame');
    expect(ko.updatedPokemon.currentHp).toBe(0);
    expect(ko.fainted).toBe(true);
  });

  it('enforces non-stacking Move buffs/debuffs (Corebook ITA pp. 78-79 Shellder example)', () => {
    // Shellder uses Ritirata (+1 Defense) twice -> stays +1
    const r1 = applyNonStackingStatChange(undefined, 'defense', 1);
    expect(r1.changed).toBe(true);
    expect(r1.netValue).toBe(1);

    const r2 = applyNonStackingStatChange(r1.next, 'defense', 1);
    expect(r2.changed).toBe(false);
    expect(r2.netValue).toBe(1);

    // Next turn uses Ferroscudo (+2 Defense) -> replaces +1 with +2
    const r3 = applyNonStackingStatChange(r2.next, 'defense', 2);
    expect(r3.changed).toBe(true);
    expect(r3.buff).toBe(2);
    expect(r3.netValue).toBe(2);

    // Opponent uses Fulmisguardo (-1 Defense) -> +2 and -1 combine to net +1
    const r4 = applyNonStackingStatChange(r3.next, 'defense', -1);
    expect(r4.changed).toBe(true);
    expect(r4.buff).toBe(2);
    expect(r4.debuff).toBe(1);
    expect(r4.netValue).toBe(1);

    // Repeating Fulmisguardo (-1 Defense) does not stack
    const r5 = applyNonStackingStatChange(r4.next, 'defense', -1);
    expect(r5.changed).toBe(false);
    expect(r5.netValue).toBe(1);

    // Stronger debuff (-2 Defense) updates debuff channel to 2 -> net 0
    const r6 = applyNonStackingStatChange(r5.next, 'defense', -2);
    expect(r6.changed).toBe(true);
    expect(r6.buff).toBe(2);
    expect(r6.debuff).toBe(2);
    expect(r6.netValue).toBe(0);
  });
});

describe('Capture Engine (capture.ts)', () => {
  it('calculates exact required successes, HP/status bonuses, and fainted penalty', () => {
    const pidgey = createPokemonFromSpecies(
      speciesMap.pidgey,
      'standard',
      movesMap,
      { isWild: true },
    );
    // Pidgey Base 3 + Vit 1 = 4 HP. Half = 2 HP
    pidgey.currentHp = 2;
    pidgey.statuses = [
      { id: 'paralysis', roundsElapsed: 0, treatmentSuccesses: 0 },
    ];

    const params = calculateCaptureParameters(
      pidgey,
      speciesMap.pidgey,
      'poke-ball',
    );
    expect(params.requiredSuccesses).toBe(6);
    expect(params.sealDice).toBe(4);
    expect(params.hpBonus).toBe(1);
    expect(params.statusBonus).toBe(1);
    expect(params.bonusSuccesses).toBe(2);

    // At 1 HP => +2 bonus
    pidgey.currentHp = 1;
    const atOneHp = calculateCaptureParameters(
      pidgey,
      speciesMap.pidgey,
      'great-ball',
    );
    expect(atOneHp.hpBonus).toBe(2);
    expect(atOneHp.bonusSuccesses).toBe(3);
    expect(atOneHp.sealDice).toBe(6);

    // Fainted (0 HP) => loses ALL bonuses and sets Happiness/Loyalty to 0 on catch
    pidgey.currentHp = 0;
    const faintedAttempt = attemptCapture(
      pidgey,
      speciesMap.pidgey,
      'ultra-ball',
      {},
      seqRng([6, 6, 6, 6, 6, 6, 1, 1]),
    );
    expect(faintedAttempt.parameters.bonusSuccesses).toBe(0);
    expect(faintedAttempt.outcome).toBe('caught');
    expect(faintedAttempt.caughtPokemon?.happiness).toBe(0);
    expect(faintedAttempt.caughtPokemon?.loyalty).toBe(0);
  });

  it('handles caught, escaped, and critical_failure outcomes plus special balls', () => {
    const rattata = createPokemonFromSpecies(
      speciesMap.rattata,
      'standard',
      movesMap,
      { isWild: true },
    );
    // Required = 6; roll 1 success -> 1 <= 6 - 3 -> critical_failure (ball destroyed)
    const critFail = attemptCapture(
      rattata,
      speciesMap.rattata,
      'poke-ball',
      {},
      seqRng([6, 1, 1, 1]),
    );
    expect(critFail.outcome).toBe('critical_failure');
    expect(critFail.ballDestroyed).toBe(true);

    // Roll 4 successes -> 4 > 3 -> escaped (ball recoverable)
    const escaped = attemptCapture(
      rattata,
      speciesMap.rattata,
      'poke-ball',
      {},
      seqRng([6, 5, 4, 4]),
    );
    expect(escaped.outcome).toBe('escaped');
    expect(escaped.ballDestroyed).toBe(false);

    // Luxury ball adds +1 initial Happiness on normal catch (2 + 1 = 3)
    const lux = attemptCapture(
      rattata,
      speciesMap.rattata,
      'luxury-ball',
      {},
      seqRng([6, 6, 6, 6]),
    );
    rattata.rank = 'rookie'; // req 4
    const luxCatch = attemptCapture(
      rattata,
      speciesMap.rattata,
      'luxury-ball',
      {},
      seqRng([6, 6, 6, 6]),
    );
    expect(lux.outcome).toBe('escaped');
    expect(luxCatch.outcome).toBe('caught');
    expect(luxCatch.caughtPokemon?.happiness).toBe(3);
    expect(luxCatch.caughtPokemon?.loyalty).toBe(1);

    // Quick ball decays by 2 dice each round
    expect(
      calculateCaptureParameters(rattata, speciesMap.rattata, 'quick-ball', {
        round: 1,
      }).sealDice,
    ).toBe(9);
    expect(
      calculateCaptureParameters(rattata, speciesMap.rattata, 'quick-ball', {
        round: 3,
      }).sealDice,
    ).toBe(5);
  });
});

describe('Leveling & Wild Generator (leveling.ts)', () => {
  it('matches official Pokérole 3.0 cumulative Rank budgets and Master/Champion bonuses', () => {
    expect(RANK_CONFIGS.starter.skillPoints).toBe(5);
    expect(RANK_CONFIGS.rookie.attributePoints).toBe(2);
    expect(RANK_CONFIGS.rookie.skillPoints).toBe(10);
    expect(RANK_CONFIGS.standard.attributePoints).toBe(4);
    expect(RANK_CONFIGS.advanced.skillPoints).toBe(17);
    expect(RANK_CONFIGS.expert.attributePoints).toBe(8);
    expect(RANK_CONFIGS.ace.attributePoints).toBe(10);
    expect(RANK_CONFIGS.master.flatStatBonus).toBe(3);
    expect(RANK_CONFIGS.master.skillRollBonusDice).toBe(2);
    expect(RANK_CONFIGS.champion.attributeLimitBonus).toBe(2);
  });

  it('exposes the exact 25 official Italian Natures from ITA Corebook pp. 46-49', () => {
    expect(POKEROLE_NATURES_IT).toHaveLength(25);
    expect(new Set(POKEROLE_NATURES_IT).size).toBe(25);
    expect(POKEROLE_NATURES_IT).not.toContain('Flebile');
    expect(POKEROLE_NATURES_IT).toContain('Ardente');
    expect(POKEROLE_NATURES_IT).toContain('Seria');
  });

  it('unlocks points, increases HP/Will on Master, and reveals new moves on Rank Up', () => {
    const starterBulba = createPokemonFromSpecies(
      speciesMap.bulbasaur,
      'starter',
      movesMap,
    );
    const toRookie = rankUpPokemon(
      starterBulba,
      speciesMap.bulbasaur,
      'videogame',
    );
    expect(toRookie.newRank).toBe('rookie');
    expect(toRookie.gainedAttributePoints).toBe(2);
    expect(toRookie.gainedSocialPoints).toBe(2);
    expect(toRookie.gainedSkillPoints).toBe(5);
    expect(toRookie.newlyUnlockedMoveIds).toContain('vine-whip');

    // Ace -> Master grants +3 Max HP & +3 Max Will
    const aceBulba = createPokemonFromSpecies(
      speciesMap.bulbasaur,
      'ace',
      movesMap,
    );
    const aceStats = calculateDerivedStats(
      aceBulba,
      speciesMap.bulbasaur,
      'videogame',
    );
    const toMaster = rankUpPokemon(aceBulba, speciesMap.bulbasaur, 'videogame');
    expect(toMaster.newRank).toBe('master');
    expect(toMaster.newMaxHp).toBe(aceStats.maxHp + 3);
    expect(toMaster.newMaxWill).toBe(aceStats.maxWill + 3);
  });

  it('generates valid wild Pokémon for all species and ranks within species & skill caps', () => {
    for (const sp of pokedex) {
      for (const rank of RANK_ORDER) {
        const wild = generateWildPokemon(sp, rank, movesMap, {
          archetype: 'balanced',
        });
        const spent = getSpentPoints(wild, sp);
        expect(spent.attributePointsRemaining).toBeGreaterThanOrEqual(0);
        expect(spent.socialPointsRemaining).toBe(0);
        expect(spent.skillPointsRemaining).toBe(0);
        for (const skVal of Object.values(wild.skills)) {
          expect(skVal ?? 0).toBeLessThanOrEqual(spent.skillLimit);
        }
        expect(wild.knownMoveIds.length).toBeLessThanOrEqual(
          wild.attributes.insight + 3,
        );
        const learnable = getLearnableMovesForRank(sp, rank);
        for (const mId of wild.knownMoveIds) {
          expect(learnable).toContain(mId);
        }
      }
    }
  });
});

describe('Blocco 1: Trainer Sheet, Skill Checks, Evolution, Overcome Limits & Retraining', () => {
  it('normalizes legacy Trainer objects and calculates Corebook 3.0 age+rank budgets', () => {
    const legacy = normalizeTrainer({
      name: 'Ash',
      ageGroup: 'teen',
      rank: 'rookie',
      strength: 2,
      dexterity: 2,
      vitality: 2,
      insight: 2,
      throwSkill: 2,
      money: 2000,
      badges: 1,
    });

    expect(legacy.skills?.throw).toBe(2);
    expect(legacy.socialAttributes?.cool).toBe(1);
    expect(legacy.currentHp).toBe(6);
    expect(legacy.currentWill).toBe(5);

    const derived = calculateTrainerDerivedStats(legacy, 'videogame');
    expect(derived.maxHp).toBe(6);
    expect(derived.maxWill).toBe(5);
    expect(derived.attributeBudget).toBe(4); // teen +2 + rookie +2
    expect(derived.socialBudget).toBe(4);
    expect(derived.skillBudget).toBe(10);
    expect(derived.skillLimit).toBe(2);
  });

  it('resolves out-of-combat Trainer & Pokémon skill checks with extra skills, pain penalty, and Will spend', () => {
    const trainer = normalizeTrainer({
      name: 'Misty',
      rank: 'standard',
      insight: 3,
      vitality: 2,
      currentHp: 3, // half of 6 -> -1 pain penalty
      skills: { alert: 2 },
      extraSkills: [{ id: 'ex-cook', name: 'Cucina', value: 2 }],
    });

    const check = rollTrainerSkillCheck(
      {
        trainer,
        attribute: 'insight',
        extraSkillId: 'ex-cook',
        requiredSuccesses: 3,
        spendWillForSuccess: true,
      },
      seqRng([6, 5, 4, 2, 1]), // 3 successes - 1 pain + 1 will = 3 net
    );
    expect(check.dicePool).toBe(5);
    expect(check.painPenalty).toBe(1);
    expect(check.netSuccesses).toBe(3);
    expect(check.succeeded).toBe(true);

    const bulba = createPokemonFromSpecies(
      speciesMap.bulbasaur,
      'rookie',
      movesMap,
    );
    bulba.skills.athletic = 2;
    const pkmnCheck = rollPokemonSkillCheck(
      {
        pokemon: bulba,
        species: speciesMap.bulbasaur,
        defenseMode: 'videogame',
        attribute: 'vitality',
        skill: 'athletic',
        requiredSuccesses: 2,
      },
      seqRng([5, 5, 1, 1, 1]),
    );
    expect(pkmnCheck.succeeded).toBe(true);
    expect(pkmnCheck.netSuccesses).toBe(2);
  });

  it('evolves Pokémon preserving bonus stats, updating HP/Will, and supporting free retrain', () => {
    const bulba = createPokemonFromSpecies(
      speciesMap.bulbasaur,
      'standard',
      movesMap,
    );
    bulba.trainingPoints = 35;
    bulba.attributes.special += 1;

    const cands = findEvolutionCandidates(speciesMap.bulbasaur, pokedex);
    expect(cands.some((c) => c.id === 'ivysaur')).toBe(true);

    const evo = evolvePokemon(
      bulba,
      speciesMap.bulbasaur,
      speciesMap.ivysaur,
      'videogame',
      { tpCost: 30, freeRetrain: false },
    );
    expect(evo.updatedPokemon.speciesId).toBe('ivysaur');
    expect(evo.updatedPokemon.nickname).toBe('Ivysaur');
    expect(evo.updatedPokemon.trainingPoints).toBe(5);
    expect(evo.updatedPokemon.attributes.special).toBe(
      speciesMap.ivysaur.attributes.special.min + 1,
    );
    expect(evo.newMaxHp).toBeGreaterThanOrEqual(evo.oldMaxHp);
  });

  it('enforces Overcome Limits (p. 115) bond>=7, PA cost by stage, and 1-move cap + Retraining (p. 116)', () => {
    const bulba = createPokemonFromSpecies(
      speciesMap.bulbasaur,
      'rookie',
      movesMap,
    );
    bulba.knownMoveIds = ['tackle'];
    bulba.trainingPoints = 20;
    bulba.happiness = 3;
    bulba.loyalty = 3; // total 6 < 7

    const blocked = canOvercomeLimits(bulba, speciesMap.bulbasaur, 'advanced');
    expect(blocked.allowed).toBe(false);
    expect(blocked.tpCost).toBe(10); // First stage: 5 PA * 2 ranks

    bulba.loyalty = 4; // total 7 >= 7
    const learned = learnMoveOvercomeLimits(
      bulba,
      speciesMap.bulbasaur,
      'razor-leaf',
      'advanced',
      { spendTp: true },
    );
    expect(learned.ok).toBe(true);
    if (learned.ok) {
      expect(learned.updatedPokemon.overcomeLimitMoveId).toBe('razor-leaf');
      expect(learned.updatedPokemon.trainingPoints).toBe(10);
    }

    expect(getRetrainTpCost('standard')).toBe(20);
    bulba.rank = 'rookie';
    bulba.trainingPoints = 15;
    bulba.skills.brawl = 2;
    const retrained = retrainPokemon(bulba, speciesMap.bulbasaur, 'videogame', {
      spendTp: true,
    });
    expect(retrained.tpSpent).toBe(10);
    expect(retrained.updatedPokemon.trainingPoints).toBe(5);
    expect(retrained.updatedPokemon.skills).toEqual({});
  });
});

describe('Blocco 2: Items Catalog, Pokémarket, Bag Usage & Held Items in Combat', () => {
  const items = itemsData as ItemData[];
  const itemsMap = Object.fromEntries(items.map((it) => [it.id, it])) as Record<
    string,
    ItemData
  >;

  it('loads valid Corebook 3.0 items catalog with unique IDs and 50% sell pricing', () => {
    expect(items.length).toBeGreaterThanOrEqual(45);
    expect(new Set(items.map((i) => i.id)).size).toBe(items.length);
    expect(itemsMap['poke-ball'].price).toBe(200);
    expect(getSellPrice(itemsMap['poke-ball'])).toBe(100);
    expect(getSellPrice(itemsMap['master-ball'])).toBe(0);
  });

  it('buys, sells (50%), and uses healing/revive/status items from Trainer inventory', () => {
    let trainer = normalizeTrainer({ money: 1000, inventory: {} });
    const bought = buyItem(trainer, itemsMap.pozione, 2);
    expect(bought.ok).toBe(true);
    expect(bought.updatedTrainer.money).toBe(200);
    expect(getInventoryCount(bought.updatedTrainer, 'pozione')).toBe(2);

    const sold = sellItem(bought.updatedTrainer, itemsMap.pozione, 1);
    expect(sold.ok).toBe(true);
    expect(sold.updatedTrainer.money).toBe(400);
    expect(getInventoryCount(sold.updatedTrainer, 'pozione')).toBe(1);

    trainer = sold.updatedTrainer;
    const bulba = createPokemonFromSpecies(
      speciesMap.bulbasaur,
      'rookie',
      movesMap,
    );
    bulba.currentHp = 2;

    const healed = applyItemToPokemon(
      trainer,
      bulba,
      speciesMap.bulbasaur,
      itemsMap.pozione,
      'videogame',
      { inBattle: true },
    );
    expect(healed.ok).toBe(true);
    expect(healed.updatedPokemon.currentHp).toBe(4);
    expect(getInventoryCount(healed.updatedTrainer, 'pozione')).toBe(0);
  });

  it('applies Held Items in combat: Eviolite, Choice Band, Type Boost, Focus Sash, Leftovers, Ring Target', () => {
    const bulba = createPokemonFromSpecies(
      speciesMap.bulbasaur,
      'rookie',
      movesMap,
    );
    const baseDerived = calculateDerivedStats(
      bulba,
      speciesMap.bulbasaur,
      'videogame',
    );
    bulba.heldItem = 'eviolite';
    const evioDerived = calculateDerivedStats(
      bulba,
      speciesMap.bulbasaur,
      'videogame',
    );
    expect(evioDerived.effectiveDefense).toBe(baseDerived.effectiveDefense + 1);
    expect(evioDerived.effectiveSpDefense).toBe(
      baseDerived.effectiveSpDefense + 1,
    );

    const squirtle = createPokemonFromSpecies(
      speciesMap.squirtle,
      'rookie',
      movesMap,
    );
    const noItemDmg = calculateDamagePool(
      {
        attacker: squirtle,
        attackerSpecies: speciesMap.squirtle,
        defender: bulba,
        defenderSpecies: speciesMap.bulbasaur,
        move: movesMap['water-gun'],
        defenseMode: 'videogame',
      },
      typeChart,
    );
    squirtle.heldItem = 'acqua-magica';
    const boostedDmg = calculateDamagePool(
      {
        attacker: squirtle,
        attackerSpecies: speciesMap.squirtle,
        defender: bulba,
        defenderSpecies: speciesMap.bulbasaur,
        move: movesMap['water-gun'],
        defenseMode: 'videogame',
      },
      typeChart,
    );
    expect(boostedDmg.rawPool).toBe(noItemDmg.rawPool + 1);

    // Focus Sash survival
    const pika = createPokemonFromSpecies(
      speciesMap.pikachu,
      'rookie',
      movesMap,
    );
    pika.heldItem = 'focalnastro';
    const sashHit = applyDamageToPokemon(pika, speciesMap.pikachu, 99, 'videogame');
    expect(sashHit.focusSashTriggered).toBe(true);
    expect(sashHit.updatedPokemon.currentHp).toBe(1);
    expect(sashHit.updatedPokemon.heldItem).toBeUndefined();

    // Leftovers end-of-round heal
    pika.heldItem = 'avanzi';
    pika.currentHp = 2;
    const tick = processEndOfRoundStatuses(pika, speciesMap.pikachu, 'videogame');
    expect(tick.updatedPokemon.currentHp).toBe(3);

    // Ring Target removes type immunity
    const normalVsGhost = getTypeEffectiveness(
      'Normal',
      ['Ghost'],
      typeChart,
      undefined,
      'facilsaglio',
    );
    expect(normalVsGhost.immune).toBe(false);
  });
});

describe('Blocco 3: Extended Poké Balls, Bag Consumption & Heal Ball', () => {
  it('computes Net, Dive, Timer, and Heal Ball mechanics accurately', () => {
    const squirtle = createPokemonFromSpecies(
      speciesMap.squirtle,
      'starter',
      movesMap,
      { isWild: true },
    );
    squirtle.currentHp = 2;
    squirtle.statuses = [
      { id: 'poison', roundsElapsed: 0, treatmentSuccesses: 0 },
    ];

    const net = calculateCaptureParameters(
      squirtle,
      speciesMap.squirtle,
      'net-ball',
    );
    expect(net.sealDice).toBe(8);

    const dive = calculateCaptureParameters(
      squirtle,
      speciesMap.squirtle,
      'dive-ball',
      { inWater: true },
    );
    expect(dive.sealDice).toBe(8);

    const timer = calculateCaptureParameters(
      squirtle,
      speciesMap.squirtle,
      'timer-ball',
      { round: 5 },
    );
    expect(timer.sealDice).toBe(6);

    const healAttempt = attemptCapture(
      squirtle,
      speciesMap.squirtle,
      'heal-ball',
      {},
      seqRng([6, 6, 6, 6]),
    );
    expect(healAttempt.outcome).toBe('caught');
    expect(healAttempt.caughtPokemon?.statuses).toEqual([]);
    expect(healAttempt.caughtPokemon?.currentHp).toBe(
      calculateDerivedStats(squirtle, speciesMap.squirtle, 'videogame').maxHp,
    );

    expect(getBallConsumptionDelta('caught')).toBe(-1);
    expect(getBallConsumptionDelta('critical_failure')).toBe(-1);
    expect(getBallConsumptionDelta('escaped')).toBe(0);
  });
});

describe('Blocco 4: Advanced Combat (Abilities, Weather, Terrain, Screens, Hazards, Multi-Hit, Recoil, Flee)', () => {
  it('applies Levitate, Adaptability, Technician, Sturdy, Weather, Terrain, and Screens', () => {
    // Levitate immune to Ground
    const groundVsLevitate = getTypeEffectiveness(
      'Ground',
      ['Electric'],
      typeChart,
      'levitate',
    );
    expect(groundVsLevitate.immune).toBe(true);

    // Sunny boosts Fire +1, Reflect reduces Physical damage by 1
    const charmander = createPokemonFromSpecies(
      speciesMap.charmander,
      'rookie',
      movesMap,
    );
    const bulba = createPokemonFromSpecies(
      speciesMap.bulbasaur,
      'rookie',
      movesMap,
    );

    const normalEmber = calculateDamagePool(
      {
        attacker: charmander,
        attackerSpecies: speciesMap.charmander,
        defender: bulba,
        defenderSpecies: speciesMap.bulbasaur,
        move: movesMap.ember,
        defenseMode: 'videogame',
      },
      typeChart,
    );
    const sunnyEmber = calculateDamagePool(
      {
        attacker: charmander,
        attackerSpecies: speciesMap.charmander,
        defender: bulba,
        defenderSpecies: speciesMap.bulbasaur,
        move: movesMap.ember,
        defenseMode: 'videogame',
        weather: 'sunny',
      },
      typeChart,
    );
    expect(sunnyEmber.rawPool).toBe(normalEmber.rawPool + 1);

    // Light Screen reduces Special damage by 1
    const dmgNoScreen = rollDamage(
      {
        attacker: charmander,
        attackerSpecies: speciesMap.charmander,
        defender: bulba,
        defenderSpecies: speciesMap.bulbasaur,
        move: movesMap.ember,
        defenseMode: 'videogame',
      },
      typeChart,
      seqRng([6, 6, 6, 6, 6, 6]),
    );
    const dmgWithScreen = rollDamage(
      {
        attacker: charmander,
        attackerSpecies: speciesMap.charmander,
        defender: bulba,
        defenderSpecies: speciesMap.bulbasaur,
        move: movesMap.ember,
        defenseMode: 'videogame',
        defenderScreens: ['light-screen'],
      },
      typeChart,
      seqRng([6, 6, 6, 6, 6, 6]),
    );
    expect(dmgWithScreen.finalDamage).toBe(dmgNoScreen.finalDamage - 1);

    // Sturdy survives lethal blow from full HP + lethal damage counter
    bulba.abilityId = 'sturdy';
    const sturdyHit = applyDamageToPokemon(
      bulba,
      speciesMap.bulbasaur,
      99,
      'videogame',
      { isLethal: true },
    );
    expect(sturdyHit.sturdyTriggered).toBe(true);
    expect(sturdyHit.updatedPokemon.currentHp).toBe(1);
    expect(sturdyHit.updatedPokemon.lethalDamage).toBe(sturdyHit.actualDamage);
  });

  it('resolves Sandstorm chip damage, Grassy Terrain heal, Entry Hazards, Heavy-Duty Boots, Multi-Hit, Recoil, and Flee', () => {
    const pika = createPokemonFromSpecies(
      speciesMap.pikachu,
      'rookie',
      movesMap,
    );
    const sandTick = processEndOfRoundStatuses(
      pika,
      speciesMap.pikachu,
      'videogame',
      { weather: 'sandstorm', terrain: 'none' },
    );
    expect(sandTick.totalDamage).toBe(1);

    const grassyTick = processEndOfRoundStatuses(
      sandTick.updatedPokemon,
      speciesMap.pikachu,
      'videogame',
      { weather: 'none', terrain: 'grassy' },
    );
    expect(grassyTick.updatedPokemon.currentHp).toBe(pika.currentHp);

    // Entry Hazards: Stealth Rock + Spikes + Sticky Web vs Heavy-Duty Boots
    const charizard = createPokemonFromSpecies(
      speciesMap.charizard,
      'standard',
      movesMap,
    );
    const hzRes = resolveEntryHazardsOnSwitch(
      charizard,
      speciesMap.charizard,
      ['stealth-rock', 'spikes', 'sticky-web'],
      typeChart,
      'videogame',
    );
    // Charizard is Fire/Flying: +2 weak to Rock -> 3 dmg from Stealth Rock, immune to Spikes/Sticky Web
    expect(hzRes.totalDamage).toBe(3);
    expect(hzRes.dexModifierDelta).toBe(0);

    charizard.heldItem = 'scarponi-robust';
    const bootsRes = resolveEntryHazardsOnSwitch(
      charizard,
      speciesMap.charizard,
      ['stealth-rock', 'spikes'],
      typeChart,
      'videogame',
    );
    expect(bootsRes.totalDamage).toBe(0);

    // Recoil & Multi-Hit & Flee
    const recoil = rollRecoilDamage(4, seqRng([6, 5, 2, 1]));
    expect(recoil.recoilDamage).toBe(2);

    const multi = resolveMultiHitAttack(
      {
        attacker: pika,
        attackerSpecies: speciesMap.pikachu,
        move: movesMap['quick-attack'],
        defender: charizard,
        actionNumber: 1,
        defenseMode: 'videogame',
      },
      {
        attacker: pika,
        attackerSpecies: speciesMap.pikachu,
        defender: charizard,
        defenderSpecies: speciesMap.charizard,
        move: movesMap['quick-attack'],
        defenseMode: 'videogame',
      },
      2,
      typeChart,
      seqRng([6, 6, 6, 6, 6, 6]),
    );
    expect(multi.hitsAttempted).toBe(2);
    expect(multi.hitsLanded).toBe(2);
    expect(multi.totalDamage).toBeGreaterThan(0);

    expect(detectMoveMultiHit(movesMap.tackle)).toBe(1);
    expect(detectMoveRecoil(movesMap.tackle)).toBe(false);

    const rattata = createPokemonFromSpecies(
      speciesMap.rattata,
      'starter',
      movesMap,
      { abilityId: 'run-away' },
    );
    const flee = rollFleeAttempt(rattata, charizard);
    expect(flee.escaped).toBe(true);
  });
});

describe('alpha-1.0.S Blocco 1: Trasformazioni in Lotta & Morfosintonia', () => {
  it('handles Mega Evolution charges, maintenance, and combat bonuses', () => {
    const trainer = normalizeTrainer({ megaCharges: 10 });
    const megaRes = activateMegaEvolution(trainer);
    expect(megaRes.ok).toBe(true);
    expect(megaRes.updatedTrainer.megaCharges).toBe(9);
    expect(megaRes.transform.kind).toBe('mega');

    const maint = maintainMegaEvolution(megaRes.updatedTrainer, megaRes.transform);
    expect(maint.maintained).toBe(true);
    expect(maint.updatedTrainer.megaCharges).toBe(8);

    const charizard = createPokemonFromSpecies(
      speciesMap.charizard,
      'standard',
      movesMap,
    );
    const bulba = createPokemonFromSpecies(
      speciesMap.bulbasaur,
      'standard',
      movesMap,
    );
    const baseDmg = calculateDamagePool(
      {
        attacker: charizard,
        attackerSpecies: speciesMap.charizard,
        defender: bulba,
        defenderSpecies: speciesMap.bulbasaur,
        move: movesMap.ember,
        defenseMode: 'videogame',
      },
      typeChart,
    );
    const megaDmg = calculateDamagePool(
      {
        attacker: charizard,
        attackerSpecies: speciesMap.charizard,
        defender: bulba,
        defenderSpecies: speciesMap.bulbasaur,
        move: movesMap.ember,
        defenseMode: 'videogame',
        attackerTransform: megaRes.transform,
      },
      typeChart,
    );
    // Corebook v3.0 ITA [p. 622]: Megaevoluzione non aggiunge +2/+1 flat; usa la forma Mega e rimuove il cap a 10
    expect(megaDmg.rawPool).toBe(baseDmg.rawPool);
    expect(megaRes.willSpent).toBe(1);
    expect(megaRes.updatedTrainer.currentWill).toBe((trainer.currentWill ?? 4) - 1);
  });

  it('handles Dynamax/Gigamax 3-round countdown, +6/+12 Extra HP, Max Move names, and +2 damage', () => {
    const pika = createPokemonFromSpecies(
      speciesMap.pikachu,
      'standard',
      movesMap,
    );
    const baseMaxHp = calculateDerivedStats(
      pika,
      speciesMap.pikachu,
      'videogame',
    ).maxHp;
    const dyna = activateDynamax(pika, speciesMap.pikachu, 'videogame', true);
    expect(dyna.transform.kind).toBe('gigamax');
    expect(dyna.transform.roundsRemaining).toBe(3);
    expect(dyna.updatedPokemon.currentHp).toBe(pika.currentHp);
    expect(dyna.updatedPokemon.dynamaxExtraHp).toBe(GIGAMAX_EXTRA_HP);
    expect(dyna.hpBonus).toBe(GIGAMAX_EXTRA_HP);
    expect(
      getDynamaxMoveNameIt(
        movesMap['thunder-shock'].type,
        movesMap['thunder-shock'].category,
      ),
    ).toBe('Dynasaetta');
    expect(
      getDynamaxMoveNameIt(movesMap.growl.type, movesMap.growl.category),
    ).toBe('Dynabarriera');

    const r1 = tickTransformationEndOfRound(
      dyna.updatedPokemon,
      speciesMap.pikachu,
      'videogame',
      dyna.transform,
    );
    expect(r1.transform.kind).toBe('gigamax');
    expect(r1.transform.roundsRemaining).toBe(2);
    const r2 = tickTransformationEndOfRound(
      r1.updatedPokemon,
      speciesMap.pikachu,
      'videogame',
      r1.transform,
    );
    const r3 = tickTransformationEndOfRound(
      r2.updatedPokemon,
      speciesMap.pikachu,
      'videogame',
      r2.transform,
    );
    expect(r3.transform.kind).toBe('none');
    expect(r3.updatedPokemon.currentHp).toBeLessThanOrEqual(baseMaxHp);
  });

  it('handles Terastallize defensive type override, Tera STAB, Z-Moves, and Morphosynchro', () => {
    const charmander = createPokemonFromSpecies(
      speciesMap.charmander,
      'standard',
      movesMap,
    );
    const bulba = createPokemonFromSpecies(
      speciesMap.bulbasaur,
      'standard',
      movesMap,
    );

    // Bulbasaur Terastallizes to Water -> Fire (Ember) is now Resisted (-1) instead of Super Effective (+1)
    const teraWater = activateTerastallize('Water').transform;
    const dmgVsTera = calculateDamagePool(
      {
        attacker: charmander,
        attackerSpecies: speciesMap.charmander,
        defender: bulba,
        defenderSpecies: speciesMap.bulbasaur,
        move: movesMap.ember,
        defenseMode: 'videogame',
        defenderTransform: teraWater,
      },
      typeChart,
    );
    expect(dmgVsTera.typeEffectiveness.modifier).toBe(-1);

    // Charmander Terastallizes to Fire -> Corebook [p. 624]: base STAB remains +1, first matching Tera move adds +5 dice!
    const teraFire = activateTerastallize('Fire').transform;
    const dmgTeraStab = calculateDamagePool(
      {
        attacker: charmander,
        attackerSpecies: speciesMap.charmander,
        defender: bulba,
        defenderSpecies: speciesMap.bulbasaur,
        move: movesMap.ember,
        defenseMode: 'videogame',
        attackerTransform: teraFire,
      },
      typeChart,
    );
    const normalDmg = calculateDamagePool(
      {
        attacker: charmander,
        attackerSpecies: speciesMap.charmander,
        defender: bulba,
        defenderSpecies: speciesMap.bulbasaur,
        move: movesMap.ember,
        defenseMode: 'videogame',
      },
      typeChart,
    );
    expect(dmgTeraStab.stab).toBe(1);
    expect(dmgTeraStab.rawPool).toBe(normalDmg.rawPool + 5);

    // Z-Move effects by rank & Felicità + Lealtà damage dice [p. 626-627]
    expect(getZMoveMaxEffects('starter')).toBe(1);
    expect(getZMoveMaxEffects('ace')).toBe(5);
    expect(getZMoveMaxEffects('champion')).toBe(6);

    const zDmg = calculateDamagePool(
      {
        attacker: charmander,
        attackerSpecies: speciesMap.charmander,
        defender: bulba,
        defenderSpecies: speciesMap.bulbasaur,
        move: movesMap.ember,
        defenseMode: 'videogame',
        useZMove: true,
      },
      typeChart,
    );
    expect(zDmg.rawPool).toBe(
      normalDmg.rawPool + charmander.happiness + charmander.loyalty,
    );

    // Morphosynchro levels & status cure roll
    charmander.happiness = 5;
    charmander.loyalty = 5;
    charmander.statuses = [
      { id: 'poison', roundsElapsed: 0, treatmentSuccesses: 0 },
    ];
    const morpho = getMorphosynchroInfo(charmander);
    expect(morpho.level).toBe(4);
    expect(morpho.bondTotal).toBe(10);
    const cure = rollMorphosynchroStatusCure(
      charmander,
      seqRng([6, 1, 1, 1, 1]),
    );
    expect(cure.cured).toBe(true);
    expect(cure.updatedPokemon.statuses).toHaveLength(0);
  });
});

describe('alpha-1.0.S Blocco 2: Riparo, Manovre Neutrali, Sfide Ambientali, Disobbedienza & Abilità Estese', () => {
  it('applies Cover defense bonuses, Full Cover block, and Infiltrator bypass', () => {
    const charmander = createPokemonFromSpecies(
      speciesMap.charmander,
      'standard',
      movesMap,
    );
    const bulba = createPokemonFromSpecies(
      speciesMap.bulbasaur,
      'standard',
      movesMap,
    );

    const noCover = calculateDamagePool(
      {
        attacker: charmander,
        attackerSpecies: speciesMap.charmander,
        defender: bulba,
        defenderSpecies: speciesMap.bulbasaur,
        move: movesMap.ember,
        defenseMode: 'videogame',
      },
      typeChart,
    );
    const halfCover = calculateDamagePool(
      {
        attacker: charmander,
        attackerSpecies: speciesMap.charmander,
        defender: bulba,
        defenderSpecies: speciesMap.bulbasaur,
        move: movesMap.ember,
        defenseMode: 'videogame',
        defenderCover: 'half',
      },
      typeChart,
    );
    expect(halfCover.targetDefenseValue).toBe(noCover.targetDefenseValue + 2);

    const fullCover = calculateDamagePool(
      {
        attacker: charmander,
        attackerSpecies: speciesMap.charmander,
        defender: bulba,
        defenderSpecies: speciesMap.bulbasaur,
        move: movesMap.ember,
        defenseMode: 'videogame',
        defenderCover: 'full',
      },
      typeChart,
    );
    expect(fullCover.immune).toBe(true);

    // Infiltrator bypasses Full Cover
    charmander.abilityId = 'infiltrator';
    const infiltrated = calculateDamagePool(
      {
        attacker: charmander,
        attackerSpecies: speciesMap.charmander,
        defender: bulba,
        defenderSpecies: speciesMap.bulbasaur,
        move: movesMap.ember,
        defenseMode: 'videogame',
        defenderCover: 'full',
      },
      typeChart,
    );
    expect(infiltrated.immune).toBe(false);
  });

  it('resolves Neutral Maneuvers, Disobedience checks, and Environmental Challenges', () => {
    const pika = createPokemonFromSpecies(
      speciesMap.pikachu,
      'rookie',
      movesMap,
    );
    pika.loyalty = 3;
    const trainer = normalizeTrainer({
      rank: 'starter',
      socialAttributes: { cool: 3, tough: 1, beauty: 1, cute: 1, clever: 1 },
      skills: { empathy: 2 },
    });

    const disob = getDisobedienceStatus(pika, trainer.rank);
    expect(disob.required).toBe(true);
    expect(disob.level).toBe('low');
    expect(disob.difficulty).toBe(3);

    const obeyRoll = rollDisobedienceCheck(
      trainer,
      pika,
      seqRng([6, 6, 6]),
    );
    expect(obeyRoll.dicePool).toBe(3);
    expect(obeyRoll.obeys).toBe(true);

    const pkmnMan = rollPokemonManeuver(
      pika,
      speciesMap.pikachu,
      'help',
      'videogame',
      seqRng([6, 5, 1]),
    );
    expect(pkmnMan.succeeded).toBe(true);

    const trMan = rollTrainerManeuver(
      trainer,
      'stabilize',
      seqRng([6, 5, 4, 1]),
    );
    expect(trMan.succeeded).toBe(true);

    const envRes = rollEnvChallengeEndOfRound(
      pika,
      speciesMap.pikachu,
      'sewer',
      seqRng([6, 1]),
    );
    expect(envRes.triggered).toBe(true);
    expect(envRes.statusToApply).toBe('poison');
  });

  it('applies expanded Abilities: Compound Eyes, Sniper, Filter, Tinted Lens, Mold Breaker, Fur Coat, Rough Skin', () => {
    const charmander = createPokemonFromSpecies(
      speciesMap.charmander,
      'standard',
      movesMap,
      { abilityId: 'compound-eyes' },
    );
    const acc = calculateAccuracyPool({
      attacker: charmander,
      attackerSpecies: speciesMap.charmander,
      move: movesMap.ember,
      actionNumber: 1,
      defenseMode: 'videogame',
    });
    expect(acc.extraDice).toBe(0);

    const lowAcc = calculateAccuracyPool({
      attacker: charmander,
      attackerSpecies: speciesMap.charmander,
      move: { ...movesMap.ember, lowAccuracy: 2 },
      actionNumber: 1,
      defenseMode: 'videogame',
    });
    expect(lowAcc.extraDice).toBe(2);

    const bulba = createPokemonFromSpecies(
      speciesMap.bulbasaur,
      'standard',
      movesMap,
      { abilityId: 'filter' },
    );
    const filteredHit = rollDamage(
      {
        attacker: charmander,
        attackerSpecies: speciesMap.charmander,
        defender: bulba,
        defenderSpecies: speciesMap.bulbasaur,
        move: movesMap.ember,
        defenseMode: 'videogame',
      },
      typeChart,
      seqRng([6, 6, 1, 1, 1]),
    );
    // Fire vs Grass is +1 Super Effective, reduced to 0 by Filter
    expect(filteredHit.typeModifierApplied).toBe(0);

    // Corebook v3.0 [p. 584]: Rompiforma does NOT suppress Filter (non-immunity reducer),
    // while Teravolt / Piroturbina do!
    charmander.abilityId = 'mold-breaker';
    const moldHit = rollDamage(
      {
        attacker: charmander,
        attackerSpecies: speciesMap.charmander,
        defender: bulba,
        defenderSpecies: speciesMap.bulbasaur,
        move: movesMap.ember,
        defenseMode: 'videogame',
      },
      typeChart,
      seqRng([6, 6, 1, 1, 1]),
    );
    expect(moldHit.typeModifierApplied).toBe(0);

    charmander.abilityId = 'teravolt';
    const teravoltHit = rollDamage(
      {
        attacker: charmander,
        attackerSpecies: speciesMap.charmander,
        defender: bulba,
        defenderSpecies: speciesMap.bulbasaur,
        move: movesMap.ember,
        defenseMode: 'videogame',
      },
      typeChart,
      seqRng([6, 6, 1, 1, 1]),
    );
    expect(teravoltHit.typeModifierApplied).toBe(1);

    // Rough Skin deals 1 contact recoil
    bulba.abilityId = 'rough-skin';
    const contactHit = rollDamage(
      {
        attacker: charmander,
        attackerSpecies: speciesMap.charmander,
        defender: bulba,
        defenderSpecies: speciesMap.bulbasaur,
        move: movesMap.tackle,
        defenseMode: 'videogame',
      },
      typeChart,
      seqRng([5, 1, 1, 1]),
    );
    expect(contactHit.contactRecoilToAttacker).toBe(1);
  });
});

describe('alpha-1.0.S Blocco 3: Fuori-Lotta, Mosse Avanzate (Ricorda/Tutor/MT) & Cattura Completa', () => {
  const items = itemsData as ItemData[];
  const itemsMap = Object.fromEntries(items.map((it) => [it.id, it])) as Record<
    string,
    ItemData
  >;

  it('runs Training Session, Camp Rest (with food & Mega recharge), and Daycare 1d6 PA/day', () => {
    const pika = createPokemonFromSpecies(
      speciesMap.pikachu,
      'standard',
      movesMap,
    );
    pika.currentHp = 1;
    pika.trainingPoints = 5;

    const train = runTrainingSession(
      pika,
      'strength',
      'athletic',
      2,
      seqRng([6, 6, 5, 4]),
    );
    expect(train.succeeded).toBe(true);
    expect(train.tpGained).toBeGreaterThanOrEqual(2);
    expect(train.updatedPokemon.trainingPoints).toBe(5 + train.tpGained);

    const trainer = normalizeTrainer({
      megaCharges: 2,
      inventory: { 'cibo-pokemon': 3 },
    });
    const camp = runCampRest(
      trainer,
      [pika],
      speciesMap,
      'videogame',
      true,
    );
    expect(camp.foodConsumed).toBe(1);
    // Corebook 3.0 p. 622: Key Stone recharges once per day (>= 24h), not on an 8h camp rest
    expect(camp.updatedTrainer.megaCharges).toBe(2);
    // Corebook 3.0 natural rest (8h): +1 HP, 0 Happiness bonus from dried cibo-pokemon
    expect(camp.updatedTeam[0].currentHp).toBe(2);
    expect(camp.updatedTeam[0].happiness).toBe(pika.happiness);

    const daycare = runDaycareStay(pika, 5, seqRng([6, 6, 6, 6, 6]));
    expect(daycare.tpGained).toBe(30); // 5 * 6
    expect(daycare.loyaltyDelta).toBe(-1);
  });

  it('handles Move Reminder (PA), Move Tutor, and direct TM usage respecting Insight+3 cap', () => {
    const bulba = createPokemonFromSpecies(
      speciesMap.bulbasaur,
      'standard',
      movesMap,
    );
    bulba.knownMoveIds = ['tackle'];
    bulba.trainingPoints = 10;

    const rem = rememberMoveWithTp(bulba, speciesMap.bulbasaur, 'vine-whip', 1);
    expect(rem.ok).toBe(true);
    expect(rem.updatedPokemon.trainingPoints).toBe(9);
    expect(rem.updatedPokemon.knownMoveIds).toContain('vine-whip');

    const tut = teachMoveViaTutor(rem.updatedPokemon, 'surf', 3);
    expect(tut.ok).toBe(true);
    expect(tut.updatedPokemon.trainingPoints).toBe(6);
    expect(tut.updatedPokemon.knownMoveIds).toContain('surf');

    const trainer = normalizeTrainer({ inventory: { 'mt-protezione': 1 } });
    const tmRes = applyTmItemToPokemon(
      trainer,
      tut.updatedPokemon,
      itemsMap['mt-protezione'],
    );
    expect(tmRes.ok).toBe(true);
    expect(tmRes.updatedPokemon.knownMoveIds).toContain('protect');
    // Corebook 3.0 p. 114: MT charges 5 PA (6 -> 1) and is reusable (remains in bag)
    expect(tmRes.updatedPokemon.trainingPoints).toBe(1);
    expect(getInventoryCount(tmRes.updatedTrainer, 'mt-protezione')).toBe(1);
  });

  it('handles Repeat/Premier/Nest/Safari/Dynamax Balls, specialWildTag, and Friendship Recruitment', () => {
    const pidgey = createPokemonFromSpecies(
      speciesMap.pidgey,
      'starter',
      movesMap,
      { isWild: true },
    );

    expect(
      calculateCaptureParameters(pidgey, speciesMap.pidgey, 'nest-ball').sealDice,
    ).toBe(8);
    expect(
      calculateCaptureParameters(pidgey, speciesMap.pidgey, 'repeat-ball', {
        alreadyOwnedSpecies: true,
      }).sealDice,
    ).toBe(8);
    expect(
      calculateCaptureParameters(pidgey, speciesMap.pidgey, 'dynamax-ball', {
        isTargetDynamax: true,
      }).sealDice,
    ).toBe(8);
    expect(
      calculateCaptureParameters(pidgey, speciesMap.pidgey, 'safari-ball')
        .sealDice,
    ).toBe(6);

    // Boss adds +2 required successes; Uncatchable blocks capture & friendship recruit
    pidgey.specialWildTag = 'boss';
    expect(
      calculateCaptureParameters(pidgey, speciesMap.pidgey, 'poke-ball')
        .requiredSuccesses,
    ).toBe(RANK_CONFIGS.starter.catchRequired + 2);

    pidgey.specialWildTag = 'uncatchable';
    const blocked = attemptCapture(pidgey, speciesMap.pidgey, 'master-ball');
    expect(blocked.caughtPokemon).toBeNull();
    expect(recruitWildByFriendship(pidgey).ok).toBe(false);

    pidgey.specialWildTag = 'none';
    const friend = recruitWildByFriendship(pidgey);
    expect(friend.ok).toBe(true);
    expect(friend.recruited?.happiness).toBeGreaterThanOrEqual(3);
    expect(friend.recruited?.loyalty).toBeGreaterThanOrEqual(2);
  });
});

describe('alpha-1.0.S Blocco 4: 8 Habitat, Orde (2-5), Tiri Segreti Master & Scambi (con Evoluzione da Scambio)', () => {
  it('supports all 8 official Habitats and generates Horde encounters of 2-5 Pokémon', () => {
    expect(Object.keys(HABITAT_CONFIGS)).toHaveLength(8);
    const enc = generateHabitatEncounter(
      'volcano',
      'standard',
      pokedex,
      movesMap,
      'videogame',
      () => 0.1,
    );
    expect(enc.habitat.id).toBe('volcano');
    expect(
      enc.species.types.some((t) => HABITAT_CONFIGS.volcano.types.includes(t)),
    ).toBe(true);

    const horde = generateHordeEncounter(
      speciesMap.pidgey,
      'rookie',
      4,
      movesMap,
      'videogame',
    );
    expect(horde).toHaveLength(4);
    expect(new Set(horde.map((h) => h.instanceId)).size).toBe(4);
  });

  it('creates private Secret Master Rolls and executes Pokémon trades with Trade Evolution trigger', () => {
    const secret = createSecretMasterRoll(
      'Percezione Boss',
      4,
      seqRng([6, 5, 2, 1]),
    );
    expect(secret.revealed).toBe(false);
    expect(secret.successes).toBe(2);

    const poliwhirl = createPokemonFromSpecies(
      speciesMap.poliwhirl,
      'standard',
      movesMap,
    );
    const pika = createPokemonFromSpecies(
      speciesMap.pikachu,
      'standard',
      movesMap,
    );
    const swap = executePokemonSwap(
      [poliwhirl],
      poliwhirl.instanceId,
      [pika],
      pika.instanceId,
      speciesMap,
    );
    expect(swap.ok).toBe(true);
    expect(swap.updatedTeamA[0].speciesId).toBe('pikachu');
    expect(swap.updatedTeamB[0].speciesId).toBe('poliwhirl');
    expect(swap.tradeEvolutionTriggers.length).toBeGreaterThanOrEqual(1);
    expect(swap.tradeEvolutionTriggers[0].speciesName).toBe('Poliwhirl');
  });
});

describe('alpha-1.1.S Blocco 1: Normalizzazione Abilità IT/EN, Strumenti, Mosse Sonore, Volontà & Ingresso', () => {
  const items = itemsData as ItemData[];
  const itemsMap = Object.fromEntries(items.map((it) => [it.id, it])) as Record<
    string,
    ItemData
  >;

  it('normalizes Italian dataset ability slugs to canonical engine IDs (IT <-> EN)', () => {
    expect(normalizeAbilityId('levitazione')).toBe('levitate');
    expect(normalizeAbilityId('levitate')).toBe('levitate');
    expect(normalizeAbilityId('adattabilita')).toBe('adaptability');
    expect(normalizeAbilityId('tecnico')).toBe('technician');
    expect(normalizeAbilityId('vigore')).toBe('sturdy');
    expect(normalizeAbilityId('assorbacqua')).toBe('water-absorb');
    expect(normalizeAbilityId('assorbivolt')).toBe('volt-absorb');
    expect(normalizeAbilityId('antisuono')).toBe('soundproof');
    expect(normalizeAbilityId('velenopunte')).toBe('poison-point');
    expect(hasAbility('dentistretti', 'guts')).toBe(true);
    expect(hasAbility('rompiforma', 'mold-breaker')).toBe(true);

    // Levitazione (Italian slug) grants Ground immunity & Spikes immunity
    const effGround = getTypeEffectiveness(
      'Ground',
      ['Electric'],
      typeChart,
      'levitazione',
    );
    expect(effGround.immune).toBe(true);

    const pika = createPokemonFromSpecies(speciesMap.pikachu, 'standard', movesMap);
    pika.abilityId = 'levitazione';
    const hazardRes = resolveEntryHazardsOnSwitch(
      pika,
      speciesMap.pikachu,
      ['spikes'],
      typeChart,
    );
    expect(hazardRes.totalDamage).toBe(0);

    // Assorbacqua & Assorbivolt (Italian slugs)
    expect(
      getTypeEffectiveness('Water', ['Fire'], typeChart, 'assorbacqua').immune,
    ).toBe(true);
    expect(
      getTypeEffectiveness('Electric', ['Water'], typeChart, 'assorbivolt').immune,
    ).toBe(true);

    // Vigore (Italian slug) prevents OHKO from full HP
    const bulba = createPokemonFromSpecies(speciesMap.bulbasaur, 'standard', movesMap);
    bulba.abilityId = 'vigore';
    const maxHp = calculateDerivedStats(bulba, speciesMap.bulbasaur, 'videogame').maxHp;
    bulba.currentHp = maxHp;
    const hit = applyDamageToPokemon(bulba, speciesMap.bulbasaur, 50, 'videogame');
    expect(hit.sturdyTriggered).toBe(true);
    expect(hit.updatedPokemon.currentHp).toBe(1);

    // Adattabilita (+2 STAB) & Tecnico (+2 bonus on power <= 2)
    const charmander = createPokemonFromSpecies(
      speciesMap.charmander,
      'standard',
      movesMap,
    );
    charmander.abilityId = 'adattabilita';
    const adaptPool = calculateDamagePool(
      {
        attacker: charmander,
        attackerSpecies: speciesMap.charmander,
        defender: bulba,
        defenderSpecies: speciesMap.bulbasaur,
        move: movesMap.ember,
        defenseMode: 'videogame',
      },
      typeChart,
    );
    expect(adaptPool.stab).toBe(2);

    charmander.abilityId = 'tecnico';
    const techPool = calculateDamagePool(
      {
        attacker: charmander,
        attackerSpecies: speciesMap.charmander,
        defender: bulba,
        defenderSpecies: speciesMap.bulbasaur,
        move: movesMap.tackle,
        defenseMode: 'videogame',
      },
      typeChart,
    );
    expect(techPool.abilityBonus).toBe(1);
  });

  it('applies Life Orb (assorbisfera) and Rocky Helmet (bitorzolelmo) recoil in rollDamage', () => {
    const charmander = createPokemonFromSpecies(
      speciesMap.charmander,
      'standard',
      movesMap,
    );
    const bulba = createPokemonFromSpecies(
      speciesMap.bulbasaur,
      'standard',
      movesMap,
    );
    charmander.heldItem = 'assorbisfera';
    bulba.heldItem = 'bitorzolelmo';

    // Contact physical move triggers BOTH Life Orb (Contraccolpo reroll) and Rocky Helmet (1)
    const contactHit = rollDamage(
      {
        attacker: charmander,
        attackerSpecies: speciesMap.charmander,
        defender: bulba,
        defenderSpecies: speciesMap.bulbasaur,
        move: movesMap.tackle,
        defenseMode: 'videogame',
      },
      typeChart,
      // First 5 dice = damage pool (2 successes: 5, 5, 1, 1, 1); next 2 dice = Contraccolpo (5, 1 -> 1 recoil)
      seqRng([5, 5, 1, 1, 1, 5, 1]),
    );
    expect(contactHit.rolledSuccesses).toBe(2);
    expect(contactHit.lifeOrbRecoilToAttacker).toBe(1);
    expect(contactHit.lifeOrbNote).toContain('Assorbisfera');
    expect(contactHit.contactRecoilToAttacker).toBe(1);
    expect(contactHit.contactAbilityNote).toContain('Bitorzolelmo');

    // Stacking Cartavetro (Italian slug) + Bitorzolelmo = 2 contact recoil
    bulba.abilityId = 'cartavetro';
    const stackedContact = rollDamage(
      {
        attacker: charmander,
        attackerSpecies: speciesMap.charmander,
        defender: bulba,
        defenderSpecies: speciesMap.bulbasaur,
        move: movesMap.tackle,
        defenseMode: 'videogame',
      },
      typeChart,
      seqRng([5, 5, 1, 1, 1, 5, 1]),
    );
    expect(stackedContact.contactRecoilToAttacker).toBe(2);

    // Special/ranged move triggers Life Orb (Contraccolpo reroll) but NOT Rocky Helmet
    const specialHit = rollDamage(
      {
        attacker: charmander,
        attackerSpecies: speciesMap.charmander,
        defender: bulba,
        defenderSpecies: speciesMap.bulbasaur,
        move: movesMap.ember,
        defenseMode: 'videogame',
      },
      typeChart,
      seqRng([5, 5, 1, 1, 1, 1, 1, 5, 1]),
    );
    expect(specialHit.lifeOrbRecoilToAttacker).toBe(1);
    expect(specialHit.contactRecoilToAttacker).toBeUndefined();
  });

  it('cures lethalDamage when using Baccacedro (curesLethal)', () => {
    const trainer = normalizeTrainer({ inventory: { baccacedro: 2 } });
    const bulba = createPokemonFromSpecies(
      speciesMap.bulbasaur,
      'standard',
      movesMap,
    );
    const maxHp = calculateDerivedStats(bulba, speciesMap.bulbasaur, 'videogame').maxHp;
    bulba.currentHp = Math.max(1, maxHp - 3);
    bulba.lethalDamage = 2;

    const res = applyItemToPokemon(
      trainer,
      bulba,
      speciesMap.bulbasaur,
      itemsMap.baccacedro,
      'videogame',
    );
    expect(res.ok).toBe(true);
    expect(res.updatedPokemon.currentHp).toBe(maxHp);
    expect(res.updatedPokemon.lethalDamage).toBe(1);
    expect(res.messageIt).toContain('Danno Letale');

    // Even at full HP, Baccacedro still cures remaining lethal damage
    const res2 = applyItemToPokemon(
      res.updatedTrainer,
      res.updatedPokemon,
      speciesMap.bulbasaur,
      itemsMap.baccacedro,
      'videogame',
    );
    expect(res2.ok).toBe(true);
    expect(res2.updatedPokemon.lethalDamage).toBe(0);
  });

  it('tags sound moves with isSound in moves.json and blocks them with Antisuono', () => {
    expect(movesMap.granvoce?.isSound).toBe(true);
    expect(movesMap.ronzio?.isSound).toBe(true);
    expect(movesMap.canto?.isSound).toBe(true);

    const pika = createPokemonFromSpecies(speciesMap.pikachu, 'standard', movesMap);
    const bulba = createPokemonFromSpecies(speciesMap.bulbasaur, 'standard', movesMap);
    bulba.abilityId = 'antisuono';

    const pool = calculateDamagePool(
      {
        attacker: pika,
        attackerSpecies: speciesMap.pikachu,
        defender: bulba,
        defenderSpecies: speciesMap.bulbasaur,
        move: movesMap.granvoce,
        defenseMode: 'videogame',
      },
      typeChart,
    );
    expect(pool.immune).toBe(true);
    expect(pool.typeEffectiveness.labelIt).toContain('Antisuono');
  });

  it('deducts Will Point universally via spendMoveWillPoint for any costsWillPoint move', () => {
    const pika = createPokemonFromSpecies(speciesMap.pikachu, 'standard', movesMap);
    pika.currentWill = 2;

    // Non-healing move with costsWillPoint: true
    const willMove = { nameIt: 'Campo Erboso', costsWillPoint: true };
    const r1 = spendMoveWillPoint(pika, willMove);
    expect(r1.ok).toBe(true);
    expect(r1.spent).toBe(true);
    expect(r1.updatedPokemon.currentWill).toBe(1);

    // Move without costsWillPoint
    const freeRes = spendMoveWillPoint(r1.updatedPokemon, {
      nameIt: 'Azione',
      costsWillPoint: false,
    });
    expect(freeRes.ok).toBe(true);
    expect(freeRes.spent).toBe(false);
    expect(freeRes.updatedPokemon.currentWill).toBe(1);

    // Insufficient Will Points
    const zeroWill = { ...pika, currentWill: 0 };
    const failRes = spendMoveWillPoint(zeroWill, willMove);
    expect(failRes.ok).toBe(false);
    expect(failRes.spent).toBe(false);
    expect(failRes.noteIt).toContain('0 PV');
  });
});

describe('alpha-1.1.S Blocco 2: Economia, Ricompense/Spese di Gruppo & Spesa Libera', () => {
  it('handles Free Expense / Service deductions (spendFreeMoney) and presets', () => {
    expect(FREE_EXPENSE_PRESETS.length).toBeGreaterThanOrEqual(4);
    const trainer = normalizeTrainer({ money: 500 });

    const okSpend = spendFreeMoney(trainer, 300, 'Locanda / Alloggio');
    expect(okSpend.ok).toBe(true);
    expect(okSpend.totalPrice).toBe(300);
    expect(okSpend.updatedTrainer.money).toBe(200);
    expect(okSpend.messageIt).toContain('Locanda / Alloggio');

    const failInsufficient = spendFreeMoney(okSpend.updatedTrainer, 250, 'Traghetto');
    expect(failInsufficient.ok).toBe(false);
    expect(failInsufficient.updatedTrainer.money).toBe(200);

    const failInvalid = spendFreeMoney(trainer, 0, 'Gratis');
    expect(failInvalid.ok).toBe(false);
  });

  it('applies batch rewards and negative expenses (+₽ / -₽, +PA to active team, N× item)', () => {
    const trainer = normalizeTrainer({
      money: 1000,
      inventory: { pozione: 1 },
    });
    const p1 = createPokemonFromSpecies(speciesMap.bulbasaur, 'rookie', movesMap);
    const p2 = createPokemonFromSpecies(speciesMap.pikachu, 'rookie', movesMap);
    p1.trainingPoints = 2;
    p2.trainingPoints = 4;

    const rewardRes = applyRewardToTrainerAndTeam(trainer, [p1, p2], {
      moneyDelta: 750,
      tpDelta: 3,
      itemId: 'pozione',
      itemQty: 4,
    });
    expect(rewardRes.updatedTrainer.money).toBe(1750);
    expect(getInventoryCount(rewardRes.updatedTrainer, 'pozione')).toBe(5);
    expect(rewardRes.updatedTeam[0].trainingPoints).toBe(5);
    expect(rewardRes.updatedTeam[1].trainingPoints).toBe(7);

    // Group expense clamps money at 0
    const expenseRes = applyRewardToTrainerAndTeam(
      rewardRes.updatedTrainer,
      rewardRes.updatedTeam,
      { moneyDelta: -2500 },
    );
    expect(expenseRes.updatedTrainer.money).toBe(0);
    expect(expenseRes.actualMoneyDelta).toBe(-1750);
  });
});

describe('alpha-1.1.S Blocco 3: SceneClock, Cattura Automatica, Promemoria Abilità & Riposo/Centro Pokémon', () => {
  it('normalizes and advances SceneClock across scenes, day/night transitions, and new days', () => {
    expect(normalizeSceneClock(undefined)).toEqual(DEFAULT_SCENE_CLOCK);
    expect(
      normalizeSceneClock({ day: -3, timeOfDay: 'night', environment: 'cave', sceneCount: 0 }),
    ).toEqual({
      day: 1,
      timeOfDay: 'night',
      environment: 'cave',
      sceneCount: 1,
    });

    const s2 = advanceSceneClock(DEFAULT_SCENE_CLOCK, 'next-scene');
    expect(s2.dayChanged).toBe(false);
    expect(s2.sceneChanged).toBe(true);
    expect(s2.nextClock).toEqual({
      day: 1,
      timeOfDay: 'day',
      environment: 'open',
      sceneCount: 2,
    });

    const toNight = advanceSceneClock(s2.nextClock, 'toggle-time');
    expect(toNight.dayChanged).toBe(false);
    expect(toNight.nextClock.timeOfDay).toBe('night');
    expect(toNight.nextClock.day).toBe(1);
    expect(toNight.nextClock.sceneCount).toBe(3);

    const toDawn = advanceSceneClock(toNight.nextClock, 'toggle-time');
    expect(toDawn.dayChanged).toBe(true);
    expect(toDawn.nextClock.day).toBe(2);
    expect(toDawn.nextClock.timeOfDay).toBe('day');
    expect(toDawn.nextClock.sceneCount).toBe(4);

    const nextDay = advanceSceneClock(
      { ...toDawn.nextClock, environment: 'water' },
      'next-day',
    );
    expect(nextDay.dayChanged).toBe(true);
    expect(nextDay.nextClock).toEqual({
      day: 3,
      timeOfDay: 'day',
      environment: 'water',
      sceneCount: 5,
    });
  });

  it('automatically derives Dusk Ball and Dive Ball flags from SceneClock while preserving Arena overrides', () => {
    const zubat = createPokemonFromSpecies(
      speciesMap.zubat ?? speciesMap.pidgey,
      'starter',
      movesMap,
      { isWild: true },
    );
    const sp = speciesMap[zubat.speciesId];

    // Cave during Day -> Dusk Ball gets +4 (8 dice)
    const caveFlags = deriveCaptureFlagsFromSceneClock({
      day: 1,
      timeOfDay: 'day',
      environment: 'cave',
      sceneCount: 1,
    });
    expect(caveFlags).toEqual({
      isNight: false,
      inCave: true,
      inWater: false,
      hasOverride: false,
    });
    expect(
      calculateCaptureParameters(zubat, sp, 'dusk-ball', caveFlags).sealDice,
    ).toBe(8);

    // Night in Open -> Dusk Ball gets +5 (9 dice)
    const nightFlags = deriveCaptureFlagsFromSceneClock({
      day: 1,
      timeOfDay: 'night',
      environment: 'open',
      sceneCount: 2,
    });
    expect(
      calculateCaptureParameters(zubat, sp, 'dusk-ball', nightFlags).sealDice,
    ).toBe(9);

    // Manual Arena override disables Night bonus even when clock is Night
    const overriddenFlags = deriveCaptureFlagsFromSceneClock(
      { day: 1, timeOfDay: 'night', environment: 'open', sceneCount: 2 },
      { isNight: false },
    );
    expect(overriddenFlags.hasOverride).toBe(true);
    expect(overriddenFlags.isNight).toBe(false);
    expect(
      calculateCaptureParameters(zubat, sp, 'dusk-ball', overriddenFlags)
        .sealDice,
    ).toBe(4);

    // Water environment -> Dive Ball gets +4 (8 dice)
    const waterFlags = deriveCaptureFlagsFromSceneClock({
      day: 2,
      timeOfDay: 'day',
      environment: 'water',
      sceneCount: 3,
    });
    expect(waterFlags.inWater).toBe(true);
    expect(
      calculateCaptureParameters(zubat, sp, 'dive-ball', waterFlags).sealDice,
    ).toBe(8);
  });

  it('collects lightweight narrative ability reminders on scene and day transitions (IT & EN slugs)', () => {
    const meowth = createPokemonFromSpecies(
      speciesMap.meowth ?? speciesMap.pikachu,
      'rookie',
      movesMap,
    );
    meowth.nickname = 'Meowth';
    meowth.abilityId = 'raccolta';

    const combee = createPokemonFromSpecies(
      speciesMap.pikachu,
      'rookie',
      movesMap,
    );
    combee.nickname = 'Ape';
    combee.abilityId = 'mielincetta';

    const slowpoke = createPokemonFromSpecies(
      speciesMap.bulbasaur,
      'rookie',
      movesMap,
    );
    slowpoke.nickname = 'Slow';
    slowpoke.abilityId = 'regenerator';

    const roster = [
      { ownerName: 'Alice', pokemon: meowth },
      { ownerName: 'Bob', pokemon: combee },
      { ownerName: 'Bob', pokemon: slowpoke },
    ];

    const sceneOnly = getNarrativeAbilityReminders(roster, 'scene');
    expect(sceneOnly.map((r) => r.abilityNameIt)).toEqual(['Raccolta']);

    const fullDay = getNarrativeAbilityReminders(roster, 'day');
    expect(fullDay.map((r) => r.abilityNameIt)).toEqual([
      'Raccolta',
      'Mielincetta',
      'Rigenergia',
    ]);
  });

  it('executes Pokémon Center full medical heal vs Camp Rest optional ration consumption', () => {
    const trainer = normalizeTrainer({
      name: 'Ash',
      currentHp: 2,
      currentWill: 1,
      megaCharges: 3,
      inventory: { 'cibo-pokemon': 1 },
      statuses: [{ id: 'poison', roundsElapsed: 1, treatmentSuccesses: 0 }],
    });
    const p1 = createPokemonFromSpecies(speciesMap.bulbasaur, 'rookie', movesMap);
    const p2 = createPokemonFromSpecies(speciesMap.pikachu, 'rookie', movesMap);
    p1.currentHp = 1;
    p1.currentWill = 0;
    p1.lethalDamage = 3;
    p1.statuses = [{ id: 'burn1', roundsElapsed: 0, treatmentSuccesses: 0 }];
    p2.currentHp = 2;
    p2.lethalDamage = 4;

    // Camp rest (8h default): +1 HP, unstabilized lethal damage unhealed with soft warning, statuses intact
    const campNoFood = runPartyRest(
      trainer,
      [p1, p2],
      speciesMap,
      'videogame',
      { mode: 'camp', consumeFood: false },
    );
    expect(campNoFood.foodConsumed).toBe(0);
    expect(getInventoryCount(campNoFood.updatedTrainer, 'cibo-pokemon')).toBe(1);
    expect(campNoFood.updatedTeam[0].currentHp).toBe(2);
    expect(campNoFood.updatedTeam[0].lethalDamage).toBe(3);
    expect(campNoFood.updatedTeam[1].lethalDamage).toBe(4);
    expect(campNoFood.warningsIt?.length).toBeGreaterThan(0);
    // Corebook 3.0 p. 622: 8h camp rest preserves Key Stone charges (recharges on >= 24h rest)
    expect(campNoFood.updatedTrainer.megaCharges).toBe(3);

    // Pokémon Center rest heals everything, clears lethalDamage to 0, and consumes 0 food
    const pokeCenter = runPokemonCenterRest(
      trainer,
      [p1, p2],
      speciesMap,
      'videogame',
    );
    expect(pokeCenter.foodConsumed).toBe(0);
    expect(getInventoryCount(pokeCenter.updatedTrainer, 'cibo-pokemon')).toBe(1);
    expect(pokeCenter.updatedTeam[0].lethalDamage).toBe(0);
    expect(pokeCenter.updatedTeam[1].lethalDamage).toBe(0);
    expect(pokeCenter.updatedTeam[0].statuses).toEqual([]);
    expect(pokeCenter.updatedTrainer.statuses).toEqual([]);
    expect(pokeCenter.updatedTrainer.megaCharges).toBe(10);
  });
});

describe('alpha-1.1.S Blocco 4: Tiro Contrapposto, Cheat-Sheet & 3 Micro-Generatori del Master', () => {
  it('resolves opposed skill checks (Challenger A vs Challenger B) with net margin, winner, and ties', () => {
    // Custom pool A wins by +2 net margin
    const winA = resolveOpposedSkillCheck(
      {
        sideA: { name: 'Ash', dicePool: 4, bonusSuccesses: 1 },
        sideB: { name: 'Guardia', dicePool: 3 },
        contextLabel: 'Braccio di ferro',
      },
      seqRng([6, 5, 2, 1, 6, 1, 2]),
    );
    expect(winA.contenderA.netSuccesses).toBe(3); // 2 rolled + 1 bonus
    expect(winA.contenderB.netSuccesses).toBe(1);
    expect(winA.winner).toBe('A');
    expect(winA.winnerName).toBe('Ash');
    expect(winA.netMargin).toBe(2);
    expect(winA.summaryText).toContain('[Braccio di ferro]');
    expect(winA.summaryText).toContain('Vince Ash (+2 successi netti)');

    // Tie case (margin 0)
    const tie = resolveOpposedSkillCheck(
      {
        sideA: { name: 'Pikachu', dicePool: 2 },
        sideB: { name: 'Rattata', dicePool: 2 },
      },
      seqRng([6, 1, 5, 2]),
    );
    expect(tie.winner).toBe('tie');
    expect(tie.winnerName).toBeNull();
    expect(tie.netMargin).toBe(0);
    expect(tie.summaryText).toContain('Pareggio');

    // compareSkillCheckResults between Trainer and Pokémon skill checks
    const tr = normalizeTrainer({
      name: 'Misty',
      insight: 3,
      skills: { alert: 2 },
    });
    const pkmn = createPokemonFromSpecies(
      speciesMap.pikachu,
      'rookie',
      movesMap,
    );
    pkmn.attributes.dexterity = 3;
    pkmn.skills.stealth = 2;
    const checkA = rollTrainerSkillCheck(
      { trainer: tr, attribute: 'insight', skill: 'alert' },
      seqRng([2, 2, 2, 2, 6]),
    );
    const checkB = rollPokemonSkillCheck(
      {
        pokemon: pkmn,
        species: speciesMap.pikachu,
        defenseMode: 'videogame',
        attribute: 'dexterity',
        skill: 'stealth',
      },
      seqRng([6, 5, 4, 2, 1]),
    );
    const compared = compareSkillCheckResults(
      checkA,
      checkB,
      'Furtività vs Allerta',
    );
    expect(compared.winner).toBe('B');
    expect(compared.winnerName).toBe(pkmn.nickname);
    expect(compared.netMargin).toBe(2);
  });

  it('generates NPC profiles, travel complications, and rank-scaled loot', () => {
    const npc = generateQuickNpcProfile('leader', () => 0.35);
    expect(npc.category).toBe('leader');
    expect(npc.fullName.split(' ').length).toBeGreaterThanOrEqual(2);
    expect(npc.roleIt.length).toBeGreaterThan(3);
    expect(npc.summaryIt).toContain(npc.fullName);

    const caveEvent = generateTravelComplication('cave', () => 0.8);
    expect(['cave', 'any']).toContain(caveEvent.environment);
    expect(caveEvent.difficulty).toBeGreaterThanOrEqual(1);
    expect(caveEvent.summaryIt).toContain(caveEvent.titleIt);

    const items = itemsData as ItemData[];
    const starterLoot = generateQuickLootForRank('starter', items, () => 0.5);
    const masterLoot = generateQuickLootForRank('master', items, () => 0.5);
    expect(starterLoot.money).toBeGreaterThanOrEqual(150);
    expect(starterLoot.money).toBeLessThanOrEqual(350);
    expect(masterLoot.money).toBeGreaterThan(starterLoot.money);
    expect(masterLoot.itemQty).toBeGreaterThanOrEqual(1);
    expect(masterLoot.summaryIt).toContain(masterLoot.itemNameIt);
  });
});

describe('alpha-2.0.S Blocco 2.0-A & 2.0-B: Trasformazioni, Bacche, Vigore/Focalnastro, Post-Mossa, Efficacia & Evoluzione', () => {
  const itemsList = itemsData as ItemData[];
  const itemsMap = Object.fromEntries(itemsList.map((i) => [i.id, i])) as Record<
    string,
    ItemData
  >;

  it('detects available transformations (Mega, Mossa Z, Dynamax/Gigamax, Teracristallizzazione) and maps Dynamax moves (2.0-A)', () => {
    const charizard = createPokemonFromSpecies(
      speciesMap.charizard,
      'expert',
      movesMap,
    );
    charizard.knownMoveIds = ['ember', 'tackle', 'riflesso'];
    charizard.heldItem = 'megapietra';
    charizard.canGigamax = true;
    charizard.teraType = 'Water';

    const trainer = normalizeTrainer({
      name: 'Red',
      megaCharges: 4,
      inventory: {
        pietrachiave: 1,
        'cerchio-z': 1,
        'polsino-dynamax': 1,
        terasfera: 1,
      },
    });

    const knownMoves = [movesMap.ember, movesMap.tackle, movesMap.riflesso];

    const resMega = getAvailableTransformations(
      trainer,
      charizard,
      speciesMap.charizard,
      knownMoves,
      {
        allSpecies: pokedex,
        hasMegaForm: true,
        dynamaxSpotActive: true,
        itemsMap,
      },
    );
    expect(resMega.mega.available).toBe(true);
    expect(resMega.mega.chargesRemaining).toBe(4);
    expect(resMega.dynamax.available).toBe(true);
    expect(resMega.dynamax.mode).toBe('gigamax');
    expect(resMega.terastallize.available).toBe(true);
    expect(resMega.terastallize.teraType).toBe('Water');
    expect(resMega.zMove.available).toBe(false); // holding megapietra, not Z-crystal

    // Switch held item to Pirium Z -> Z-Move unlocked for Fire moves
    expect(getZCrystalType('pirium-z', itemsMap)).toBe('Fire');
    const zCharizard = { ...charizard, heldItem: 'pirium-z' };
    const resZ = getAvailableTransformations(
      trainer,
      zCharizard,
      speciesMap.charizard,
      knownMoves,
      { itemsMap, teraUsedInBattle: true },
    );
    expect(resZ.zMove.available).toBe(true);
    expect(resZ.zMove.compatibleZMoveIds).toEqual(['ember']);
    expect(resZ.terastallize.available).toBe(false);
    expect(resZ.dynamax.available).toBe(false); // no dynamax spot

    // Master override unlocks transformations even without items
    const bareTrainer = normalizeTrainer({ name: 'Novizio', inventory: {} });
    const resFree = getAvailableTransformations(
      bareTrainer,
      zCharizard,
      speciesMap.charizard,
      knownMoves,
      { allowFreeTransformations: true, hasMegaForm: true },
    );
    expect(resFree.mega.available).toBe(true);
    expect(resFree.dynamax.available).toBe(true);
    expect(resFree.terastallize.available).toBe(true);

    // Dynamax move mapping
    const singleMap = mapMoveToDynamaxMove(movesMap.ember, false);
    expect(singleMap.dynamaxNameIt).toBe('Dynafiammata');
    expect(singleMap.bonusDamageDice).toBe(2);
    expect(singleMap.isBarrier).toBe(false);

    const barrierMap = mapMoveToDynamaxMove(movesMap.riflesso, true);
    expect(barrierMap.dynamaxNameIt).toBe('Dynabarriera');
    expect(barrierMap.isBarrier).toBe(true);
    expect(barrierMap.bonusDamageDice).toBe(0);
  });

  it('auto-triggers held berries, weather rock bonus rounds, and non-blocking held item warnings (2.0-A)', () => {
    const pikachu = createPokemonFromSpecies(
      speciesMap.pikachu,
      'rookie',
      movesMap,
    );
    const derived = calculateDerivedStats(pikachu, speciesMap.pikachu, 'videogame');

    // Baccacedro does NOT trigger above 50% HP
    pikachu.heldItem = 'baccacedro';
    pikachu.currentHp = derived.maxHp;
    const noTrig = tryTriggerHeldBerry(
      pikachu,
      speciesMap.pikachu,
      'videogame',
      itemsMap,
    );
    expect(noTrig.triggered).toBe(false);
    expect(noTrig.updatedPokemon.heldItem).toBe('baccacedro');

    // Baccacedro triggers at <= 50% HP, heals +3 HP, cures 1 lethal, consumes item
    pikachu.currentHp = Math.floor(derived.maxHp / 2);
    pikachu.lethalDamage = 2;
    const sitrusTrig = tryTriggerHeldBerry(
      pikachu,
      speciesMap.pikachu,
      'videogame',
      itemsMap,
    );
    expect(sitrusTrig.triggered).toBe(true);
    expect(sitrusTrig.consumedItemId).toBe('baccacedro');
    expect(sitrusTrig.updatedPokemon.heldItem).toBeUndefined();
    expect(sitrusTrig.updatedPokemon.currentHp).toBe(
      Math.min(derived.maxHp, pikachu.currentHp + 3),
    );
    expect(sitrusTrig.updatedPokemon.lethalDamage).toBe(1);
    expect(sitrusTrig.logText).toContain('Baccacedro');

    // Baccaprugna cures status ailment automatically
    const burned = inflictStatus(
      { ...pikachu, currentHp: derived.maxHp, heldItem: 'baccaprugna' },
      speciesMap.pikachu,
      'burn1',
    ).updatedPokemon;
    const lumTrig = tryTriggerHeldBerry(
      burned,
      speciesMap.pikachu,
      'videogame',
      itemsMap,
    );
    expect(lumTrig.triggered).toBe(true);
    expect(lumTrig.updatedPokemon.statuses).toHaveLength(0);
    expect(lumTrig.updatedPokemon.heldItem).toBeUndefined();

    // Weather rocks & battle metadata & warnings
    expect(getWeatherRockBonusRounds('rocciaumida', 'rain', itemsMap)).toBe(3);
    expect(getWeatherRockBonusRounds('rocciaumida', 'sunny', itemsMap)).toBe(0);
    expect(getHeldItemBattleMetadata('focalnastro', itemsMap).focusSash).toBe(
      true,
    );
    expect(
      getHeldItemBattleMetadata('conchinella', itemsMap).shellBellHealHp,
    ).toBe(1);

    const vestWarn = getHeldItemWarnings(
      { ...pikachu, heldItem: 'corpetto-assalto' },
      movesMap.riflesso,
      itemsMap,
    );
    expect(vestWarn.length).toBeGreaterThan(0);
  });

  it('resolves 1 HP survival (Vigore 1/Scena / Focalnastro any HP>=1) and centralized Conchinella healing (2.0-B / Corebook 3.0)', () => {
    const geodude = createPokemonFromSpecies(
      speciesMap.geodude,
      'rookie',
      movesMap,
      { abilityId: 'vigore' },
    );
    // Vigore at full HP -> survives at 1 HP once per Scene without consuming item
    const sturdyRes = resolveOneHpSurvival(
      geodude,
      speciesMap.geodude,
      99,
      'videogame',
      { itemsMap },
    );
    expect(sturdyRes.survivedAtOneHp).toBe(true);
    expect(sturdyRes.resultingHp).toBe(1);
    expect(sturdyRes.sturdyTriggered).toBe(true);
    expect(sturdyRes.sturdyUsedThisScene).toBe(true);
    expect(sturdyRes.consumeFocusSash).toBe(false);
    expect(sturdyRes.logNoteIt).toContain('Vigore');

    // Corebook 3.0 (P1-D01): Vigore works from any HP >= 1 once per Scene, then fails when sturdyUsedThisScene is true
    const woundedGeodude = { ...geodude, currentHp: Math.max(1, geodude.currentHp - 1) };
    const sturdyWounded = applyDamageToPokemon(
      woundedGeodude,
      speciesMap.geodude,
      99,
      'videogame',
      { itemsMap },
    );
    expect(sturdyWounded.sturdyTriggered).toBe(true);
    expect(sturdyWounded.updatedPokemon.currentHp).toBe(1);
    expect(sturdyWounded.updatedPokemon.sturdyUsedThisScene).toBe(true);

    const sturdySecondHit = applyDamageToPokemon(
      sturdyWounded.updatedPokemon,
      speciesMap.geodude,
      99,
      'videogame',
      { itemsMap },
    );
    expect(sturdySecondHit.sturdyTriggered).toBe(false);
    expect(sturdySecondHit.fainted).toBe(true);
    expect(sturdySecondHit.updatedPokemon.currentHp).toBe(0);

    // Corebook 3.0 p. 131 (P1-D02): Focalnastro works from any HP >= 1 (single use) and deletes heldItem
    const pika = createPokemonFromSpecies(
      speciesMap.pikachu,
      'rookie',
      movesMap,
    );
    pika.heldItem = 'focalnastro';
    const woundedPika = { ...pika, currentHp: Math.max(1, pika.currentHp - 1) };
    const sashRes = applyDamageToPokemon(
      woundedPika,
      speciesMap.pikachu,
      99,
      'videogame',
      { itemsMap },
    );
    expect(sashRes.focusSashTriggered).toBe(true);
    expect(sashRes.consumeFocusSash).toBe(true);
    expect(sashRes.updatedPokemon.currentHp).toBe(1);
    expect(sashRes.updatedPokemon.heldItem).toBeUndefined();
    expect('heldItem' in sashRes.updatedPokemon).toBe(false);
    expect(sashRes.survivalNoteIt).toContain('Focalnastro');

    // After Focalnastro is consumed, next lethal hit faints normally
    const sashFail = applyDamageToPokemon(
      sashRes.updatedPokemon,
      speciesMap.pikachu,
      99,
      'videogame',
      { itemsMap },
    );
    expect(sashFail.focusSashTriggered).toBe(false);
    expect(sashFail.fainted).toBe(true);
    expect(sashFail.updatedPokemon.currentHp).toBe(0);

    // Corebook 3.0 (P1-M02): Conchinella healing is centralized in resolvePostMoveEffects (not duplicated in rollDamage)
    const charmander = createPokemonFromSpecies(
      speciesMap.charmander,
      'rookie',
      movesMap,
    );
    charmander.heldItem = 'conchinella';
    const bulbasaur = createPokemonFromSpecies(
      speciesMap.bulbasaur,
      'rookie',
      movesMap,
    );
    const dmgWithBell = rollDamage(
      {
        attacker: charmander,
        attackerSpecies: speciesMap.charmander,
        defender: bulbasaur,
        defenderSpecies: speciesMap.bulbasaur,
        move: movesMap.ember,
        defenseMode: 'videogame',
      },
      typeChart,
      seqRng([6, 5, 4, 2]),
    );
    expect(dmgWithBell.finalDamage).toBeGreaterThan(0);
    expect(dmgWithBell.shellBellHealToAttacker).toBeUndefined();
    const postBellHit = resolvePostMoveEffects({
      move: movesMap.ember,
      damageDealt: dmgWithBell.finalDamage,
      attacker: charmander,
      defender: bulbasaur,
      itemsMap,
    });
    expect(postBellHit.shellBellHealHp).toBe(1);

    // Conchinella does NOT heal when damage == 0 (resisted)
    const squirtle = createPokemonFromSpecies(
      speciesMap.squirtle,
      'rookie',
      movesMap,
    );
    const zeroDmgBell = rollDamage(
      {
        attacker: charmander,
        attackerSpecies: speciesMap.charmander,
        defender: squirtle,
        defenderSpecies: speciesMap.squirtle,
        move: movesMap.ember,
        defenseMode: 'videogame',
      },
      typeChart,
      seqRng([1, 2, 3]),
    );
    expect(zeroDmgBell.finalDamage).toBe(0);
    expect(zeroDmgBell.shellBellHealToAttacker).toBeUndefined();
    const postBellZero = resolvePostMoveEffects({
      move: movesMap.ember,
      damageDealt: zeroDmgBell.finalDamage,
      attacker: charmander,
      defender: squirtle,
      itemsMap,
    });
    expect(postBellZero.shellBellHealHp).toBe(0);
  });

  it('resolves post-move effects deterministically: Drain, Shell Bell, Weather+Rock, Terrain, Screens, Hazards, Pivot & Volatile badges (2.0-B)', () => {
    const attacker = createPokemonFromSpecies(
      speciesMap.bulbasaur,
      'standard',
      movesMap,
    );
    const defender = createPokemonFromSpecies(
      speciesMap.squirtle,
      'standard',
      movesMap,
    );

    // 1. Drain move (Gigassorbimento) + Conchinella
    const drainRes = resolvePostMoveEffects({
      move: movesMap.gigassorbimento,
      damageDealt: 5,
      attacker: { ...attacker, heldItem: 'conchinella' },
      defender,
      itemsMap,
    });
    expect(drainRes.drainHealHp).toBe(2); // floor(5 / 2)
    expect(drainRes.shellBellHealHp).toBe(1);
    expect(drainRes.attackerHealHp).toBe(3);

    // 2. Weather move + matching Weather Rock (Pioggiadanza + Rocciaumida = 7 rounds)
    const rainRockRes = resolvePostMoveEffects({
      move: movesMap.pioggiadanza,
      damageDealt: 0,
      attacker: { ...attacker, heldItem: 'rocciaumida' },
      defender,
      itemsMap,
    });
    expect(rainRockRes.nextWeather).toBe('rain');
    expect(rainRockRes.weatherRockBonusRounds).toBe(3);
    expect(rainRockRes.weatherRounds).toBe(7);

    // Weather move without rock = 4 rounds
    const sunRes = resolvePostMoveEffects({
      move: movesMap.giornodisole,
      damageDealt: 0,
      attacker,
      defender,
    });
    expect(sunRes.nextWeather).toBe('sunny');
    expect(sunRes.weatherRounds).toBe(4);

    // 3. Terrain (Campo Erboso)
    const terrainRes = resolvePostMoveEffects({
      move: movesMap['campo-erboso'],
      damageDealt: 0,
      attacker,
      defender,
    });
    expect(terrainRes.nextTerrain).toBe('grassy');
    expect(terrainRes.terrainRounds).toBe(4);

    // 4. Screens (Riflesso, Velaurora requires hail)
    const reflectRes = resolvePostMoveEffects({
      move: movesMap.riflesso,
      damageDealt: 0,
      attacker,
      defender,
    });
    expect(reflectRes.addAttackerScreen).toBe('reflect');
    expect(reflectRes.screenRounds).toBe(4);

    const veilNoHail = resolvePostMoveEffects({
      move: movesMap.velaurora,
      damageDealt: 0,
      attacker,
      defender,
      weather: 'none',
    });
    expect(veilNoHail.addAttackerScreen).toBeNull();

    const veilWithHail = resolvePostMoveEffects({
      move: movesMap.velaurora,
      damageDealt: 0,
      attacker,
      defender,
      weather: 'hail',
    });
    expect(veilWithHail.addAttackerScreen).toBe('aurora-veil');

    // 5. Entry Hazard (Levitoroccia)
    const hazardRes = resolvePostMoveEffects({
      move: movesMap.levitoroccia,
      damageDealt: 0,
      attacker,
      defender,
    });
    expect(hazardRes.addDefenderHazard).toBe('stealth-rock');

    // 6. Pivot moves (Retromarcia & Staffetta)
    const uturnRes = resolvePostMoveEffects({
      move: movesMap.retromarcia,
      damageDealt: 2,
      attacker,
      defender,
    });
    expect(uturnRes.triggersPivotSwitch).toBe(true);
    expect(uturnRes.preservesInitiativeAndActions).toBe(true);
    expect(uturnRes.passesStatBoosts).toBe(false);

    const batonRes = resolvePostMoveEffects({
      move: movesMap.staffetta,
      damageDealt: 0,
      attacker,
      defender,
    });
    expect(batonRes.triggersPivotSwitch).toBe(true);
    expect(batonRes.passesStatBoosts).toBe(true);

    // 7. Volatile badges: Flinch (Bruciapelo) & Trapping (Turbofuoco) + cleanup helpers
    const flinchRes = resolvePostMoveEffects({
      move: movesMap.bruciapelo,
      damageDealt: 1,
      attacker,
      defender,
    });
    expect(flinchRes.applyFlinchToDefender).toBe(true);

    const trapRes = resolvePostMoveEffects({
      move: movesMap.turbofuoco,
      damageDealt: 2,
      attacker,
      defender,
    });
    expect(trapRes.applyTrappedRoundsToDefender).toBe(4);

    let badged = applyVolatileBadges(defender, {
      flinched: true,
      trappedRounds: 2,
    });
    expect(badged.flinched).toBe(true);
    expect(badged.trappedRounds).toBe(2);

    badged = clearFlinchAfterAction(badged);
    expect(badged.flinched).toBe(false);
    expect(badged.trappedRounds).toBe(2);

    const tick1 = tickVolatileBadgesEndOfRound(badged);
    expect(tick1.updatedPokemon.trappedRounds).toBe(1);
    expect(tick1.events).toHaveLength(0);

    const tick2 = tickVolatileBadgesEndOfRound(tick1.updatedPokemon);
    expect(tick2.updatedPokemon.trappedRounds).toBe(0);
    expect(tick2.events).toHaveLength(1);
  });

  it('computes concise move effectiveness previews including Support, Tera Type, and Ability immunities (2.0-B)', () => {
    const bulbasaur = createPokemonFromSpecies(
      speciesMap.bulbasaur,
      'rookie',
      movesMap,
    );
    const charizard = createPokemonFromSpecies(
      speciesMap.charizard,
      'expert',
      movesMap,
    );

    // Support move -> 'none'
    const supportPrev = getMoveEffectivenessPreview(
      movesMap.riflesso,
      bulbasaur,
      speciesMap.bulbasaur,
      typeChart,
    );
    expect(supportPrev.tag).toBe('none');

    // Super effective (+1 -> 2x) and double super effective (+2 -> 4x)
    const fireVsBulba = getMoveEffectivenessPreview(
      movesMap.ember,
      bulbasaur,
      speciesMap.bulbasaur,
      typeChart,
    );
    expect(fireVsBulba.tag).toBe('super');
    expect(fireVsBulba.multiplier).toBe(2);

    const rockVsCharizard = getMoveEffectivenessPreview(
      { type: 'Rock', category: 'Physical' },
      charizard,
      speciesMap.charizard,
      typeChart,
    );
    expect(rockVsCharizard.tag).toBe('super');
    expect(rockVsCharizard.modifier).toBe(2);
    expect(rockVsCharizard.multiplier).toBe(4);

    // Tera Type overrides defender defensive typing (Charizard Tera Water resists Fire!)
    const fireVsTeraWaterCharizard = getMoveEffectivenessPreview(
      movesMap.ember,
      charizard,
      speciesMap.charizard,
      typeChart,
      {
        defenderTransform: { kind: 'terastallize', teraType: 'Water' },
      },
    );
    expect(fireVsTeraWaterCharizard.tag).toBe('not_very');
    expect(fireVsTeraWaterCharizard.multiplier).toBe(0.5);
    expect(fireVsTeraWaterCharizard.effectiveDefenderTypes).toEqual(['Water']);

    // Ability immunities (Levitazione, Assorbacqua, Assorbivolt, Fuocardore, Mangiaerba)
    const groundVsLevitate = getMoveEffectivenessPreview(
      { type: 'Ground', category: 'Physical' },
      { abilityId: 'levitazione' },
      speciesMap.pikachu,
      typeChart,
    );
    expect(groundVsLevitate.tag).toBe('immune');
    expect(groundVsLevitate.multiplier).toBe(0);

    const waterVsAbsorb = getMoveEffectivenessPreview(
      movesMap['water-gun'],
      { abilityId: 'assorbacqua' },
      speciesMap.charmander,
      typeChart,
    );
    expect(waterVsAbsorb.tag).toBe('immune');

    const electricVsVoltAbsorb = getMoveEffectivenessPreview(
      movesMap['thunder-shock'],
      { abilityId: 'assorbivolt' },
      speciesMap.squirtle,
      typeChart,
    );
    expect(electricVsVoltAbsorb.tag).toBe('immune');

    const fireVsFlashFire = getMoveEffectivenessPreview(
      movesMap.ember,
      { abilityId: 'fuocardore' },
      speciesMap.bulbasaur,
      typeChart,
    );
    expect(fireVsFlashFire.tag).toBe('immune');

    const grassVsSapSipper = getMoveEffectivenessPreview(
      movesMap['vine-whip'],
      { abilityId: 'mangiaerba' },
      speciesMap.squirtle,
      typeChart,
    );
    expect(grassVsSapSipper.tag).toBe('immune');

    // Mold Breaker bypasses Levitate
    const groundVsLevitateMoldBreaker = getMoveEffectivenessPreview(
      { type: 'Ground', category: 'Physical' },
      { abilityId: 'levitazione' },
      speciesMap.pikachu,
      typeChart,
      { attackerAbilityId: 'rompiforma' },
    );
    expect(groundVsLevitateMoldBreaker.tag).toBe('super');
  });

  it('evaluates evolution readiness for Rank/TP, Happiness/Loyalty, and Evolution Stones in Trainer bag (2.0-B)', () => {
    // 1. Final stage cannot evolve
    const charizard = createPokemonFromSpecies(
      speciesMap.charizard,
      'expert',
      movesMap,
    );
    const finalRes = getEvolutionReadiness(
      charizard,
      speciesMap.charizard,
      pokedex,
    );
    expect(finalRes.canEvolveAtAll).toBe(false);
    expect(finalRes.isReady).toBe(false);

    // 2. Rank / TP / Victories (Bulbasaur: Medio -> 30 PA or Standard rank)
    const bulba = createPokemonFromSpecies(
      speciesMap.bulbasaur,
      'rookie',
      movesMap,
    );
    const bulbaNotReady = getEvolutionReadiness(
      bulba,
      speciesMap.bulbasaur,
      pokedex,
    );
    expect(bulbaNotReady.isReady).toBe(false);
    expect(bulbaNotReady.requiredTp).toBe(30);

    const bulbaReadyByTp = getEvolutionReadiness(
      { ...bulba, trainingPoints: 30 },
      speciesMap.bulbasaur,
      pokedex,
    );
    expect(bulbaReadyByTp.isReady).toBe(true);
    expect(bulbaReadyByTp.readyOptions.map((o) => o.targetSpecies.id)).toContain(
      'ivysaur',
    );

    // Corebook 3.0 default: rank alone does NOT trigger evolution without PA
    const bulbaReadyByRank = getEvolutionReadiness(
      { ...bulba, rank: 'standard' },
      speciesMap.bulbasaur,
      pokedex,
    );
    expect(bulbaReadyByRank.isReady).toBe(false);

    // Optional Pokérole 2.0 legacy trigger still supported via allowLegacyTriggers
    const bulbaLegacyRank = getEvolutionReadiness(
      { ...bulba, rank: 'standard' },
      speciesMap.bulbasaur,
      pokedex,
      undefined,
      { allowLegacyTriggers: true },
    );
    expect(bulbaLegacyRank.isReady).toBe(true);

    // 3. Stone evolution (Pikachu + Pietratuono in bag)
    const pika = createPokemonFromSpecies(
      speciesMap.pikachu,
      'rookie',
      movesMap,
    );
    const noStoneTrainer = normalizeTrainer({ name: 'Ash', inventory: {} });
    const pikaNoStone = getEvolutionReadiness(
      pika,
      speciesMap.pikachu,
      pokedex,
      noStoneTrainer,
      { itemsMap },
    );
    expect(pikaNoStone.isReady).toBe(false);
    expect(pikaNoStone.requiredStoneItemId).toBeNull();

    const withStoneTrainer = normalizeTrainer({
      name: 'Ash',
      inventory: { pietratuono: 1 },
    });
    const pikaWithStone = getEvolutionReadiness(
      pika,
      speciesMap.pikachu,
      pokedex,
      withStoneTrainer,
      { itemsMap },
    );
    expect(pikaWithStone.isReady).toBe(true);
    expect(pikaWithStone.requiredStoneItemId).toBe('pietratuono');
    expect(pikaWithStone.readyOptions.map((o) => o.targetSpecies.id)).toContain(
      'raichu',
    );

    // 4. Happiness evolution (Pichu: Felicità 4)
    const pichu = createPokemonFromSpecies(
      speciesMap.pichu,
      'starter',
      movesMap,
      { happiness: 3 },
    );
    expect(
      getEvolutionReadiness(pichu, speciesMap.pichu, pokedex).isReady,
    ).toBe(false);
    const happyPichu = getEvolutionReadiness(
      { ...pichu, happiness: 4 },
      speciesMap.pichu,
      pokedex,
    );
    expect(happyPichu.isReady).toBe(true);
    expect(happyPichu.readyOptions.map((o) => o.targetSpecies.id)).toContain(
      'pikachu',
    );

    // 5. Loyalty evolution (Riolu: Lealtà 5)
    const riolu = createPokemonFromSpecies(
      speciesMap.riolu,
      'rookie',
      movesMap,
      { loyalty: 4 },
    );
    expect(
      getEvolutionReadiness(riolu, speciesMap.riolu, pokedex).isReady,
    ).toBe(false);
    const loyalRiolu = getEvolutionReadiness(
      { ...riolu, loyalty: 5 },
      speciesMap.riolu,
      pokedex,
    );
    expect(loyalRiolu.isReady).toBe(true);
    expect(loyalRiolu.readyOptions.map((o) => o.targetSpecies.id)).toContain(
      'lucario',
    );

    // 6. Multi-branch Eevee with Pietrafocaia in bag -> Flareon ready
    const eevee = createPokemonFromSpecies(
      speciesMap.eevee,
      'rookie',
      movesMap,
      { happiness: 2 },
    );
    const eeveeFire = getEvolutionReadiness(
      eevee,
      speciesMap.eevee,
      pokedex,
      normalizeTrainer({ name: 'Red', inventory: { pietrafocaia: 1 } }),
      { itemsMap },
    );
    expect(eeveeFire.isReady).toBe(true);
    expect(eeveeFire.requiredStoneItemId).toBe('pietrafocaia');
    expect(eeveeFire.readyOptions.map((o) => o.targetSpecies.id)).toContain(
      'flareon',
    );
  });
});

describe('turnTracker (Pokérole 3.0)', () => {
  it('sorts initiatives normally and reverses under Trick Room without mutating dice values', () => {
    const tracker = rollTurnTrackerInitiatives(
      [
        {
          refId: 'p1:pika',
          ownerId: 'p1',
          displayName: 'Pikachu',
          side: 'players',
          baseInitiative: 6,
          currentHp: 5,
        },
        {
          refId: 'wild:onix',
          ownerId: 'wild',
          displayName: 'Onix',
          side: 'foes',
          baseInitiative: 2,
          currentHp: 8,
        },
        {
          refId: 'p2:charmander',
          ownerId: 'p2',
          displayName: 'Charmander',
          side: 'players',
          baseInitiative: 4,
          currentHp: 5,
        },
      ],
      { round: 1, rng: () => 0.5 }, // die = 4 for all
    );

    expect(tracker.active).toBe(true);
    expect(tracker.round).toBe(1);
    expect(tracker.entries.map((e) => e.refId)).toEqual([
      'p1:pika',
      'p2:charmander',
      'wild:onix',
    ]);
    expect(tracker.activeTurnRefId).toBe('p1:pika');
    expect(tracker.entries.map((e) => e.initiativeTotal)).toEqual([10, 8, 6]);

    const trickRoomSorted = sortTurnEntries(tracker.entries, {
      trickRoomActive: true,
    });
    expect(trickRoomSorted.map((e) => e.refId)).toEqual([
      'wild:onix',
      'p2:charmander',
      'p1:pika',
    ]);
    // Rolled values remain unchanged
    expect(trickRoomSorted.map((e) => e.initiativeTotal)).toEqual([6, 8, 10]);

    // Tie-breakers: baseInitiative descending, then refId ascending
    const tied = sortTurnEntries([
      {
        refId: 'b',
        displayName: 'B',
        side: 'players',
        baseInitiative: 4,
        initiativeDie: 4,
        initiativeTotal: 8,
        actionsUsed: 0,
        turnCompleted: false,
      },
      {
        refId: 'a',
        displayName: 'A',
        side: 'foes',
        baseInitiative: 5,
        initiativeDie: 3,
        initiativeTotal: 8,
        actionsUsed: 0,
        turnCompleted: false,
      },
    ]);
    expect(tied.map((e) => e.refId)).toEqual(['a', 'b']);
  });

  it('tracks multiple actions, multi-hit counts, defender reactions, and soft >= 5 warning', () => {
    let tracker = rollTurnTrackerInitiatives(
      [
        {
          refId: 'p1:lucario',
          ownerId: 'p1',
          displayName: 'Lucario',
          side: 'players',
          baseInitiative: 5,
          currentHp: 6,
        },
        {
          refId: 'wild:gengar',
          ownerId: 'wild',
          displayName: 'Gengar',
          side: 'foes',
          baseInitiative: 6,
          currentHp: 6,
        },
      ],
      { rng: () => 0.4 },
    );

    const gengarInitial = tracker.entries.find(
      (e) => e.refId === 'wild:gengar',
    )!;
    expect(getNextActionNumberForEntry(gengarInitial)).toBe(1);
    expect(isOverRoundActionLimit(gengarInitial)).toBe(false);

    // Gengar attacks once, Lucario uses Dodge (1 reaction), then Gengar uses a 3-hit move
    tracker = recordCombatantAction(tracker, 'wild:gengar', 1);
    tracker = recordCombatantAction(tracker, 'p1:lucario', 1);
    tracker = recordCombatantAction(tracker, 'wild:gengar', 3);

    const gengarAfter4 = tracker.entries.find(
      (e) => e.refId === 'wild:gengar',
    )!;
    const lucarioAfterReaction = tracker.entries.find(
      (e) => e.refId === 'p1:lucario',
    )!;
    expect(gengarAfter4.actionsUsed).toBe(4);
    expect(getNextActionNumberForEntry(gengarAfter4)).toBe(5);
    expect(isOverRoundActionLimit(gengarAfter4)).toBe(false);
    expect(lucarioAfterReaction.actionsUsed).toBe(1);
    expect(getNextActionNumberForEntry(lucarioAfterReaction)).toBe(2);

    // 5th action triggers soft warning without blocking further actions
    tracker = recordCombatantAction(tracker, 'wild:gengar', 1);
    const gengarAt5 = tracker.entries.find((e) => e.refId === 'wild:gengar')!;
    expect(gengarAt5.actionsUsed).toBe(5);
    expect(isOverRoundActionLimit(gengarAt5)).toBe(true);
    expect(getNextActionNumberForEntry(gengarAt5)).toBe(6);

    // Master manual adjustment clamps at >= 0
    tracker = adjustCombatantActions(tracker, 'p1:lucario', -10);
    expect(
      tracker.entries.find((e) => e.refId === 'p1:lucario')!.actionsUsed,
    ).toBe(0);
  });

  it('distinguishes standard switch (> 2 soft warning) vs pivot switch (preserves slot & actions)', () => {
    let tracker = rollTurnTrackerInitiatives(
      [
        {
          refId: 'p1:scizor',
          ownerId: 'p1',
          displayName: 'Scizor',
          side: 'players',
          baseInitiative: 5,
          currentHp: 6,
        },
        {
          refId: 'wild:snorlax',
          ownerId: 'wild',
          displayName: 'Snorlax',
          side: 'foes',
          baseInitiative: 2,
          currentHp: 10,
        },
      ],
      { rng: () => 0.5 }, // die = 4
    );

    tracker = recordCombatantAction(tracker, 'p1:scizor', 2);
    const scizorBefore = tracker.entries.find((e) => e.refId === 'p1:scizor')!;

    // Pivot switch (e.g. U-turn): preserves initiativeDie, initiativeTotal, actionsUsed, activeTurnRefId
    const pivotRes = replaceCombatantOnSwitch(
      tracker,
      'p1:scizor',
      {
        refId: 'p1:rotom',
        ownerId: 'p1',
        displayName: 'Rotom',
        baseInitiative: 7,
      },
      { isPivot: true },
    );
    expect(pivotRes.overSwitchLimit).toBe(false);
    expect(pivotRes.switchesUsedThisRound).toBe(0);
    expect(pivotRes.tracker.activeTurnRefId).toBe('p1:rotom');
    const rotom = pivotRes.tracker.entries.find((e) => e.refId === 'p1:rotom')!;
    expect(rotom.initiativeDie).toBe(scizorBefore.initiativeDie);
    expect(rotom.initiativeTotal).toBe(scizorBefore.initiativeTotal);
    expect(rotom.actionsUsed).toBe(2);

    // Standard switches: 1st and 2nd are free, 3rd triggers soft warning (> 2)
    let stdTracker = pivotRes.tracker;
    const sw1 = replaceCombatantOnSwitch(
      stdTracker,
      'p1:rotom',
      {
        refId: 'p1:garchomp',
        ownerId: 'p1',
        displayName: 'Garchomp',
        baseInitiative: 6,
      },
      { isPivot: false, rng: () => 0.0 }, // die = 1 -> total 7
    );
    expect(sw1.switchesUsedThisRound).toBe(1);
    expect(sw1.overSwitchLimit).toBe(false);
    expect(
      sw1.tracker.entries.find((e) => e.refId === 'p1:garchomp')!.actionsUsed,
    ).toBe(0);

    const sw2 = replaceCombatantOnSwitch(
      sw1.tracker,
      'p1:garchomp',
      {
        refId: 'p1:alakazam',
        ownerId: 'p1',
        displayName: 'Alakazam',
        baseInitiative: 8,
      },
      { isPivot: false, rng: () => 0.5 },
    );
    expect(sw2.switchesUsedThisRound).toBe(2);
    expect(sw2.overSwitchLimit).toBe(false);

    const sw3 = replaceCombatantOnSwitch(
      sw2.tracker,
      'p1:alakazam',
      {
        refId: 'p1:eevee',
        ownerId: 'p1',
        displayName: 'Eevee',
        baseInitiative: 3,
      },
      { isPivot: false, rng: () => 0.0 },
    );
    expect(sw3.switchesUsedThisRound).toBe(3);
    expect(sw3.overSwitchLimit).toBe(true);
    expect(
      isOverRoundSwitchLimit(
        sw3.tracker.entries.find((e) => e.refId === 'p1:eevee')!,
      ),
    ).toBe(true);
  });

  it('skips KO combatants, auto-suggests 1v1 defender, detects round end, and resets on next round', () => {
    let tracker = createDefaultTurnTracker(1);
    expect(tracker.active).toBe(false);

    tracker = rollTurnTrackerInitiatives(
      [
        {
          refId: 'p1:charizard',
          ownerId: 'p1',
          displayName: 'Charizard',
          side: 'players',
          baseInitiative: 7,
          currentHp: 6,
        },
        {
          refId: 'wild:zubat',
          ownerId: 'wild',
          displayName: 'Zubat',
          side: 'foes',
          baseInitiative: 5,
          currentHp: 0, // already KO
        },
        {
          refId: 'wild:steelix',
          ownerId: 'wild',
          displayName: 'Steelix',
          side: 'foes',
          baseInitiative: 3,
          currentHp: 9,
        },
      ],
      { round: 1, rng: () => 0.5 },
    );

    const hpByRefId: Record<string, number> = {
      'p1:charizard': 6,
      'wild:zubat': 0,
      'wild:steelix': 9,
    };

    expect(tracker.activeTurnRefId).toBe('p1:charizard');

    // Advance from Charizard -> skips KO Zubat -> lands on Steelix, and auto-suggests Charizard (1v1)
    const step1 = advanceTurn(tracker, hpByRefId);
    expect(step1.shouldEndRound).toBe(false);
    expect(step1.nextActiveRefId).toBe('wild:steelix');
    expect(step1.autoSuggestedDefenderRefId).toBe('p1:charizard');

    // Advance from Steelix -> all alive combatants have acted -> shouldEndRound = true
    const step2 = advanceTurn(step1.tracker, hpByRefId);
    expect(step2.shouldEndRound).toBe(true);
    expect(step2.nextActiveRefId).toBeNull();
    expect(step2.autoSuggestedDefenderRefId).toBeNull();

    // Start next round resets counters and picks first alive combatant
    const withActions = recordCombatantAction(step2.tracker, 'p1:charizard', 3);
    const round2 = startNextRoundInTracker(withActions, hpByRefId, {
      nextRound: 2,
    });
    expect(round2.round).toBe(2);
    expect(round2.activeTurnRefId).toBe('p1:charizard');
    expect(round2.entries.every((e) => e.actionsUsed === 0)).toBe(true);
    expect(round2.entries.every((e) => !e.turnCompleted)).toBe(true);
  });

  it('supports delay, jump, upsert, remove, and turn-advance permissions', () => {
    let tracker = rollTurnTrackerInitiatives(
      [
        {
          refId: 'p1:raichu',
          ownerId: 'p1',
          displayName: 'Raichu',
          side: 'players',
          baseInitiative: 6,
          currentHp: 5,
        },
        {
          refId: 'p2:bulba',
          ownerId: 'p2',
          displayName: 'Bulbasaur',
          side: 'players',
          baseInitiative: 3,
          currentHp: 5,
        },
      ],
      { rng: () => 0.5 },
    );

    const hpByRefId: Record<string, number> = {
      'p1:raichu': 5,
      'p2:bulba': 5,
      'wild:persian': 5,
    };

    // Delay Raichu -> Bulbasaur goes first, Raichu shifts after
    tracker = delayActiveTurn(tracker, 'p1:raichu', hpByRefId);
    expect(tracker.activeTurnRefId).toBe('p2:bulba');
    expect(tracker.entries.map((e) => e.refId)).toEqual([
      'p2:bulba',
      'p1:raichu',
    ]);

    // Upsert reinforcement & jump to it
    tracker = upsertCombatantInTracker(tracker, {
      refId: 'wild:persian',
      ownerId: 'wild',
      displayName: 'Persian',
      side: 'foes',
      baseInitiative: 7,
      initiativeDie: 4,
      initiativeTotal: 11,
    });
    tracker = jumpToCombatantTurn(tracker, 'wild:persian');
    expect(tracker.activeTurnRefId).toBe('wild:persian');

    // Remove active reinforcement -> falls back to next available non-completed entry
    tracker = removeCombatantFromTracker(tracker, 'wild:persian', hpByRefId);
    expect(tracker.activeTurnRefId).toBe('p2:bulba');

    const activeEntry = tracker.entries.find(
      (e) => e.refId === tracker.activeTurnRefId,
    )!;

    // Permissions: local -> true, Master -> true, Live active owner -> true, other player -> false
    expect(
      canUserAdvanceTurn({
        isLive: false,
        uiRole: null,
        isRoomMaster: false,
        currentPlayerId: null,
        activeEntry,
      }),
    ).toBe(true);

    expect(
      canUserAdvanceTurn({
        isLive: true,
        uiRole: 'master',
        isRoomMaster: true,
        currentPlayerId: 'master',
        activeEntry,
      }),
    ).toBe(true);

    expect(
      canUserAdvanceTurn({
        isLive: true,
        uiRole: 'player',
        isRoomMaster: false,
        currentPlayerId: 'p2',
        activeEntry,
      }),
    ).toBe(true);

    expect(
      canUserAdvanceTurn({
        isLive: true,
        uiRole: 'player',
        isRoomMaster: false,
        currentPlayerId: 'p1',
        activeEntry,
      }),
    ).toBe(false);
  });
});

describe('alpha-2.2.S - Flusso Lotta Zero Clic', () => {
  const makeMon = (overrides: Partial<ReturnType<typeof createPokemonFromSpecies>> = {}) => ({
    ...createPokemonFromSpecies(
      pokedexData.find((s) => s.id === 'pikachu') as never,
      'standard',
      {},
    ),
    nickname: 'Tester',
    abilityId: 'statico',
    ...overrides,
  });

  it('risolve abilità di contatto reali (Corpodifuoco, Velenopunto, Statico, Spargispora, Velentocco) rispettando immunità', () => {
    const attacker = makeMon({ nickname: 'Att', abilityId: 'velentocco' });
    const fireDef = makeMon({ nickname: 'DefFire', abilityId: 'corpodifuoco' });
    const poisonDef = makeMon({ nickname: 'DefPoison', abilityId: 'velenopunto' });
    const staticDef = makeMon({ nickname: 'DefStatic', abilityId: 'statico' });
    const sporeDef = makeMon({ nickname: 'DefSpore', abilityId: 'spargispora' });
    const alwaysHitRng = () => 0.99; // dice roll -> 6 (success)

    // Corpodifuoco + Velentocco
    const r1 = resolveContactStatusAbilities({
      attacker,
      defender: fireDef,
      attackerTypes: ['Normal'],
      defenderTypes: ['Fire'],
      move: { category: 'Physical', isRanged: false },
      rng: alwaysHitRng,
    });
    expect(r1.isContact).toBe(true);
    expect(r1.attackerStatus).toBe('burn2');
    expect(r1.defenderStatus).toBe('poison');
    expect(r1.logs.length).toBeGreaterThanOrEqual(2);

    // Fire attacker immune to burn1
    const rImmune = resolveContactStatusAbilities({
      attacker: { ...attacker, abilityId: 'none' },
      defender: fireDef,
      attackerTypes: ['Fire'],
      defenderTypes: ['Fire'],
      move: { category: 'Physical', isRanged: false },
      rng: alwaysHitRng,
    });
    expect(rImmune.attackerStatus).toBeNull();

    // Velenopunto
    const r2 = resolveContactStatusAbilities({
      attacker: { ...attacker, abilityId: 'none' },
      defender: poisonDef,
      attackerTypes: ['Normal'],
      defenderTypes: ['Poison'],
      move: { category: 'Physical', isRanged: false },
      rng: alwaysHitRng,
    });
    expect(r2.attackerStatus).toBe('poison');

    // Statico
    const r3 = resolveContactStatusAbilities({
      attacker: { ...attacker, abilityId: 'none' },
      defender: staticDef,
      attackerTypes: ['Normal'],
      defenderTypes: ['Electric'],
      move: { category: 'Physical', isRanged: false },
      rng: alwaysHitRng,
    });
    expect(r3.attackerStatus).toBe('paralysis');

    // Spargispora ignored by Grass / Copricapo
    const rGrass = resolveContactStatusAbilities({
      attacker: { ...attacker, abilityId: 'none' },
      defender: sporeDef,
      attackerTypes: ['Grass'],
      defenderTypes: ['Grass'],
      move: { category: 'Physical', isRanged: false },
      rng: alwaysHitRng,
    });
    expect(rGrass.attackerStatus).toBeNull();

    const rOvercoat = resolveContactStatusAbilities({
      attacker: { ...attacker, abilityId: 'copricapo' },
      defender: sporeDef,
      attackerTypes: ['Normal'],
      defenderTypes: ['Grass'],
      move: { category: 'Physical', isRanged: false },
      rng: alwaysHitRng,
    });
    expect(rOvercoat.attackerStatus).toBeNull();

    // Non-contact move ignores contact abilities
    const rRanged = resolveContactStatusAbilities({
      attacker,
      defender: fireDef,
      move: { category: 'Special', isRanged: true },
      rng: alwaysHitRng,
    });
    expect(rRanged.isContact).toBe(false);
    expect(rRanged.attackerStatus).toBeNull();
    expect(rRanged.defenderStatus).toBeNull();
  });

  it('risolve Arroganza su K.O. con buff +1 Forza cumulabile fino a +3 (Corebook v3.0 p. 556)', () => {
    const moxieAtt = makeMon({ nickname: 'MoxieMon', abilityId: 'arroganza' });
    const noKo = resolveMoxieOnKo({ attacker: moxieAtt, defenderHpAfter: 3 });
    expect(noKo.triggered).toBe(false);

    const ko1 = resolveMoxieOnKo({ attacker: moxieAtt, defenderHpAfter: 0 });
    expect(ko1.triggered).toBe(true);
    expect(ko1.netStrength).toBe(1);
    expect(ko1.changed).toBe(true);

    // Stacking second KO -> +2
    const ko2 = resolveMoxieOnKo({
      attacker: moxieAtt,
      defenderHpAfter: 0,
      currentChannels: ko1.nextChannels,
      fallbackStrengthNet: ko1.netStrength,
    });
    expect(ko2.triggered).toBe(true);
    expect(ko2.netStrength).toBe(2);
    expect(ko2.changed).toBe(true);

    // Stacking third KO -> +3
    const ko3 = resolveMoxieOnKo({
      attacker: moxieAtt,
      defenderHpAfter: 0,
      currentChannels: ko2.nextChannels,
      fallbackStrengthNet: ko2.netStrength,
    });
    expect(ko3.triggered).toBe(true);
    expect(ko3.netStrength).toBe(3);
    expect(ko3.changed).toBe(true);

    // Fourth KO caps at +3 and logs ceiling reached
    const ko4 = resolveMoxieOnKo({
      attacker: moxieAtt,
      defenderHpAfter: 0,
      currentChannels: ko3.nextChannels,
      fallbackStrengthNet: ko3.netStrength,
    });
    expect(ko4.triggered).toBe(true);
    expect(ko4.netStrength).toBe(3);
    expect(ko4.changed).toBe(false);
    expect(ko4.logIt).toContain('+3');
  });

  it('classifica mosse a 2 turni, skip Sole/Vigorerba, self-buff e intangibilità Fuori Tiro', () => {
    expect(detectTwoTurnMove({ id: 'solarraggio', nameIt: 'Solarraggio', effectIt: 'Mossa Caricata.' })).toEqual({ kind: 'charge' });
    expect(detectTwoTurnMove({ id: 'volo', nameIt: 'Volo', effectIt: 'Fuori Tiro.' })).toEqual({ kind: 'out_of_range', zone: 'sky' });
    expect(detectTwoTurnMove({ id: 'fossa', nameIt: 'Fossa', effectIt: 'Fuori Tiro.' })).toEqual({ kind: 'out_of_range', zone: 'underground' });
    expect(detectTwoTurnMove({ id: 'sub', nameIt: 'Sub', effectIt: 'Fuori Tiro.' })).toEqual({ kind: 'out_of_range', zone: 'underwater' });
    expect(detectTwoTurnMove({ id: 'spettrotuffo', nameIt: 'Spettrotuffo', effectIt: 'Fuori Tiro.' })).toEqual({ kind: 'out_of_range', zone: 'shadow' });

    const solarSunny = evaluateTwoTurnMoveStart({
      move: { id: 'solarraggio', nameIt: 'Solarraggio', effectIt: 'Mossa Caricata.' },
      weather: 'sunny',
    });
    expect(solarSunny.skipCharge).toBe(true);
    expect(solarSunny.consumeHeldItem).toBe(false);

    const powerHerb = evaluateTwoTurnMoveStart({
      move: { id: 'capocciata', nameIt: 'Capocciata', effectIt: 'Mossa Caricata.' },
      heldItemId: 'vigorerba',
    });
    expect(powerHerb.skipCharge).toBe(true);
    expect(powerHerb.consumeHeldItem).toBe(true);
    expect(powerHerb.turn1SelfBuffs).toEqual([{ target: 'self', stat: 'defense', delta: 1 }]);

    const meteor = evaluateTwoTurnMoveStart({
      move: { id: 'raggiometeora', nameIt: 'Raggiometeora', effectIt: 'Mossa Caricata.' },
    });
    expect(meteor.skipCharge).toBe(false);
    expect(meteor.turn1SelfBuffs).toEqual([{ target: 'self', stat: 'special', delta: 1 }]);

    // Vigorerba presente in items.json
    expect(itemsData.some((it) => it.id === 'vigorerba')).toBe(true);

    // Intangibilità Fuori Tiro (Corebook v3.0 ITA [p. 84, 87, 463, 518, 535, 542-544, 576])
    const skyDef = makeMon({
      nickname: 'Pidgeot',
      outOfRange: { moveId: 'volo', moveNameIt: 'Volo', zone: 'sky', startedRound: 1 },
    });
    expect(checkOutOfRangeIntangibility(skyDef, { id: 'azione', nameIt: 'Azione' })).toMatchObject({
      canHit: false,
      isVulnerableHit: false,
    });
    expect(checkOutOfRangeIntangibility(skyDef, { id: 'tuono', nameIt: 'Tuono' })).toEqual({
      canHit: true,
      isVulnerableHit: true,
    });
    expect(
      checkOutOfRangeIntangibility(skyDef, { id: 'comete', nameIt: 'Comete', neverMiss: true }),
    ).toMatchObject({
      canHit: false,
      isVulnerableHit: false,
    });
    expect(
      checkOutOfRangeIntangibility(
        skyDef,
        { id: 'azione', nameIt: 'Azione' },
        { attackerAbilityId: 'nullodifesa' },
      ),
    ).toMatchObject({
      canHit: false,
      isVulnerableHit: false,
    });
    expect(checkOutOfRangeIntangibility(skyDef, { id: 'sonicboom', nameIt: 'Sonicboom' })).toEqual({
      canHit: true,
      isVulnerableHit: false,
    });

    const groundDef = makeMon({
      nickname: 'Diglett',
      outOfRange: { moveId: 'fossa', moveNameIt: 'Fossa', zone: 'underground', startedRound: 1 },
    });
    expect(checkOutOfRangeIntangibility(groundDef, { id: 'terremoto', nameIt: 'Terremoto' })).toEqual({
      canHit: true,
      isVulnerableHit: true,
    });
    expect(checkOutOfRangeIntangibility(groundDef, { id: 'battipiedi', nameIt: 'Battipiedi' })).toEqual({
      canHit: true,
      isVulnerableHit: true,
    });
    expect(checkOutOfRangeIntangibility(groundDef, { id: 'azione', nameIt: 'Azione' })).toMatchObject({
      canHit: false,
      isVulnerableHit: false,
    });

    const waterDef = makeMon({
      nickname: 'Seaking',
      outOfRange: { moveId: 'sub', moveNameIt: 'Sub', zone: 'underwater', startedRound: 1 },
    });
    expect(checkOutOfRangeIntangibility(waterDef, { id: 'surf', nameIt: 'Surf' })).toEqual({
      canHit: true,
      isVulnerableHit: true,
    });
    expect(checkOutOfRangeIntangibility(waterDef, { id: 'idrovampata', nameIt: 'Idrovampata' })).toEqual({
      canHit: true,
      isVulnerableHit: true,
    });
    expect(checkOutOfRangeIntangibility(waterDef, { id: 'braciere', nameIt: 'Braciere' })).toMatchObject({
      canHit: false,
      isVulnerableHit: false,
    });
  });

  it('rileva le 9 abilità d’ingresso inclusa Roccia Meteo e Prepotenza', () => {
    const rainPrompt = detectEntryAbilityPrompt({
      combatantRefId: 'p1',
      pokemonId: 'politoed-1',
      pokemonName: 'Politoed',
      side: 'player',
      abilityId: 'piovischio',
      heldItemId: 'rocciaumida',
      currentWeather: 'none',
    });
    expect(rainPrompt).not.toBeNull();
    expect(rainPrompt?.effectKind).toBe('weather');
    expect(rainPrompt?.weather).toBe('rain');
    expect(rainPrompt?.weatherRounds).toBeUndefined(); // Corebook v3.0 p. 580: ends when setter leaves field
    expect(rainPrompt?.summaryIt.toLowerCase()).toContain('lascia il campo');

    const snowPrompt = detectEntryAbilityPrompt({
      combatantRefId: 'p1-snow',
      pokemonId: 'abomasnow-1',
      pokemonName: 'Abomasnow',
      side: 'player',
      abilityId: 'scendineve',
      heldItemId: 'rocciafredda',
      currentWeather: 'none',
    });
    expect(snowPrompt?.weather).toBe('hail');
    expect(snowPrompt?.weatherRounds).toBe(7); // 4 base + 3 Rocciafredda

    // Already active weather -> null
    expect(
      detectEntryAbilityPrompt({
        combatantRefId: 'p1',
        pokemonId: 'politoed-1',
        pokemonName: 'Politoed',
        side: 'player',
        abilityId: 'piovischio',
        currentWeather: 'rain',
      }),
    ).toBeNull();

    const terrainPrompt = detectEntryAbilityPrompt({
      combatantRefId: 'p2',
      pokemonId: 'koko-1',
      pokemonName: 'Tapu Koko',
      side: 'player',
      abilityId: 'elettrogenesi',
      currentTerrain: 'none',
    });
    expect(terrainPrompt?.effectKind).toBe('terrain');
    expect(terrainPrompt?.terrain).toBe('electric');
    expect(terrainPrompt?.terrainRounds).toBe(4);

    const intimPrompt = detectEntryAbilityPrompt({
      combatantRefId: 'p3',
      pokemonId: 'growlithe-1',
      pokemonName: 'Growlithe',
      side: 'player',
      abilityId: 'prepotenza',
      opponentAbilityIds: ['corpochiaro'],
    });
    expect(intimPrompt?.effectKind).toBe('intimidate');
    expect(intimPrompt?.summaryIt).toContain('immuni');
  });

  it('valuta fuga selvatici (Palla Fumo, Fugafacile, Intrappolato) e check Disobbedienza', () => {
    const opp = makeMon({ nickname: 'Wild' });
    const smokeRunner = makeMon({ nickname: 'Runner', heldItem: 'palla-fumo' });
    expect(evaluateWildEscape(smokeRunner, opp).autoEscapeSource).toBe('smoke-ball');

    const trappedRunner = makeMon({ nickname: 'Trapped', trappedRounds: 2, abilityId: 'none' });
    const blocked = evaluateWildEscape(trappedRunner, opp);
    expect(blocked.canAttempt).toBe(false);
    expect(blocked.blockedByTrap).toBe(true);
    expect(evaluateWildEscape(trappedRunner, opp, { masterOverride: true }).escaped).toBe(true);

    const runAwayTrapped = makeMon({ nickname: 'Eevee', trappedRounds: 2, abilityId: 'fugafacile' });
    expect(evaluateWildEscape(runAwayTrapped, opp).autoEscapeSource).toBe('run-away');

    // Disobbedienza (Corebook 3.0 ITA pp. 29, 110)
    const trainer = { name: 'Ash', rank: 'starter' as const, insight: 2 };

    // +1 Rango (Scarsa Obbedienza): tira sola Lealtà contro Difficoltà 3
    const plusOneMon = makeMon({ nickname: 'Charmeleon', rank: 'rookie', loyalty: 3 });
    const plusOneInfo = getCombatDisobedienceInfo(plusOneMon, trainer);
    expect(plusOneInfo.requiresCheck).toBe(true);
    expect(plusOneInfo.rankGap).toBe(1);
    expect(plusOneInfo.dicePool).toBe(3);
    expect(plusOneInfo.difficulty).toBe(3);

    const obeyRoll = rollCombatDisobedienceCheck(plusOneMon, trainer, () => 0.99);
    expect(obeyRoll.obeys).toBe(true);
    expect(obeyRoll.roll?.diceCount).toBe(3);
    const failRoll = rollCombatDisobedienceCheck(plusOneMon, trainer, () => 0.01);
    expect(failRoll.obeys).toBe(false);
    expect(failRoll.roll?.diceCount).toBe(3);

    // +2 o più Ranghi (Disobbedienza Estrema): fallimento automatico senza tiro
    const highRankMon = makeMon({ nickname: 'Charizard', rank: 'advanced', loyalty: 5 });
    const highInfo = getCombatDisobedienceInfo(highRankMon, trainer);
    expect(highInfo.requiresCheck).toBe(true);
    expect(highInfo.rankGap).toBe(3);
    expect(highInfo.dicePool).toBe(0);
    expect(highInfo.difficulty).toBe(0);

    let highRankRngCalled = false;
    const highRoll = rollCombatDisobedienceCheck(highRankMon, trainer, () => {
      highRankRngCalled = true;
      return 0.99;
    });
    expect(highRoll.obeys).toBe(false);
    expect(highRoll.roll).toBeUndefined();
    expect(highRankRngCalled).toBe(false);
  });

  it('gestisce Allenatore nel turnTracker e Fine Lotta/PNG in encounters', () => {
    const trainerEntry = createTrainerTurnEntry(
      { name: 'Rosso', dexterity: 3, skills: { athletic: 2, alert: 1 } },
      { ownerId: 'p1', side: 'players', rng: () => 0.5 },
    );
    expect(trainerEntry.entityKind).toBe('trainer');
    expect(trainerEntry.baseInitiative).toBe(4);
    expect(trainerEntry.initiativeTotal).toBe(4 + trainerEntry.initiativeDie);

    const tracker = upsertCombatantInTracker(
      createDefaultTurnTracker(1),
      {
        refId: trainerEntry.refId,
        ownerId: 'p1',
        displayName: trainerEntry.displayName,
        side: 'players',
        baseInitiative: trainerEntry.baseInitiative,
        initiativeDie: trainerEntry.initiativeDie,
        initiativeTotal: trainerEntry.initiativeTotal,
        entityKind: 'trainer',
        trainerId: trainerEntry.trainerId,
      },
    );
    expect(tracker.entries[0].entityKind).toBe('trainer');

    const npcMonAlive = makeMon({ instanceId: 'npc-p1', currentHp: 5 });
    const npcMonKo = makeMon({ instanceId: 'npc-p2', currentHp: 0 });
    const npc = {
      id: 'npc-1',
      name: 'Brock',
      title: 'Capopalestra',
      rank: 'standard' as const,
      team: [npcMonKo, npcMonAlive],
    };

    expect(findNpcTrainerForPokemon([npc], 'npc-p1', 'npc-1')?.id).toBe('npc-1');
    expect(getAliveNpcTeamPokemon(npc)).toHaveLength(1);

    const npcSummary = buildBattleVictorySummary({
      encounterKind: 'npc',
      npcTrainer: npc,
      participantPokemonIds: ['my-1', 'my-1', 'my-2'],
    });
    expect(npcSummary.suggestedMoney).toBeGreaterThan(0);
    expect(npcSummary.grantVictory).toBe(true);
    expect(npcSummary.participantPokemonIds).toEqual(['my-1', 'my-2']);

    const wildSummary = buildBattleVictorySummary({
      encounterKind: 'wild',
      participantPokemonIds: ['my-1'],
    });
    expect(wildSummary.suggestedMoney).toBe(0);

    const dirty = makeMon({
      currentHp: 3,
      currentWill: 2,
      lethalDamage: 1,
      statuses: [{ id: 'burn1', roundsElapsed: 1, treatmentSuccesses: 0 }],
      chargingMove: { moveId: 'solarraggio', moveNameIt: 'Solarraggio', startedRound: 1 },
      outOfRange: { moveId: 'volo', moveNameIt: 'Volo', zone: 'sky', startedRound: 1 },
      flinched: true,
      trappedRounds: 2,
      choiceLockedMoveId: 'azione',
    });
    const cleaned = cleanPokemonAfterBattle(dirty);
    expect(cleaned.chargingMove).toBeUndefined();
    expect(cleaned.outOfRange).toBeUndefined();
    expect(cleaned.flinched).toBeUndefined();
    expect(cleaned.trappedRounds).toBeUndefined();
    expect(cleaned.choiceLockedMoveId).toBeUndefined();
    // Persistent fields preserved
    expect(cleaned.currentHp).toBe(3);
    expect(cleaned.currentWill).toBe(2);
    expect(cleaned.lethalDamage).toBe(1);
    expect(cleaned.statuses).toHaveLength(1);
  });
});

describe('alpha-2.3.S Blocco A - Formule Mosse Speciali & Campo', () => {
  const chart = typeChartData as unknown as import('../types').TypeChart;

  const mkSpecies = (
    overrides: Partial<import('../types').PokemonSpecies> = {},
  ): import('../types').PokemonSpecies => ({
    id: 'test-species',
    dexNumber: 999,
    name: 'Testmon',
    types: ['Normal'],
    baseHp: 6,
    suggestedRank: 'standard',
    evolutiveStage: 'Final',
    evolutionInfoIt: '',
    heightM: 1,
    weightKg: 20,
    attributes: {
      strength: { min: 1, max: 5 },
      dexterity: { min: 1, max: 5 },
      vitality: { min: 1, max: 5 },
      special: { min: 1, max: 5 },
      insight: { min: 1, max: 5 },
    },
    abilities: [],
    descriptionIt: '',
    learnset: [],
    ...overrides,
  });

  const mkPoke = (
    overrides: Partial<import('../types').PokemonInstance> = {},
  ): import('../types').PokemonInstance => ({
    instanceId: 'p-test',
    speciesId: 'test-species',
    nickname: 'Tester',
    rank: 'standard',
    abilityId: 'none',
    nature: 'Seria',
    attributes: { strength: 3, dexterity: 3, vitality: 3, special: 3, insight: 3 },
    socialAttributes: { tough: 1, cool: 1, beauty: 1, cute: 1, clever: 1 },
    skills: {},
    currentHp: 8,
    currentWill: 5,
    trainingPoints: 0,
    happiness: 3,
    loyalty: 3,
    knownMoveIds: [],
    statuses: [],
    ...overrides,
  });

  const mkMove = (
    overrides: Partial<import('../types').MoveData> = {},
  ): import('../types').MoveData => ({
    id: 'azione',
    name: 'Tackle',
    nameIt: 'Azione',
    type: 'Normal',
    category: 'Physical',
    power: 2,
    accuracyAttributes: ['dexterity'],
    accuracySkills: ['brawl'],
    target: 'single',
    effectIt: '',
    ...overrides,
  });

  it('classifica i flag con getEffectiveMoveFlags e limita Pugnoferro alle mosse di pugno', () => {
    const punchMove = mkMove({ id: 'fuocopugno', nameIt: 'Fuocopugno', type: 'Fire', isPunch: true });
    const nonPunchPhysical = mkMove({ id: 'azione', nameIt: 'Azione', type: 'Normal' });

    expect(getEffectiveMoveFlags(punchMove).isPunch).toBe(true);
    expect(getEffectiveMoveFlags(nonPunchPhysical).isPunch).toBe(false);

    const ironFistAttacker = mkPoke({ abilityId: 'iron-fist' });
    const defender = mkPoke();
    const sp = mkSpecies();

    const withPunch = calculateDamagePool(
      { attacker: ironFistAttacker, attackerSpecies: sp, defender, defenderSpecies: sp, move: punchMove, defenseMode: 'videogame' },
      chart,
    );
    const withoutPunch = calculateDamagePool(
      { attacker: ironFistAttacker, attackerSpecies: sp, defender, defenderSpecies: sp, move: nonPunchPhysical, defenseMode: 'videogame' },
      chart,
    );

    expect(withPunch.abilityBonus).toBe(1);
    expect(withoutPunch.abilityBonus).toBe(0);
  });

  it('risolve danni fissi, frazionari e OHKO rispettando immunità (Ira di Drago, Sonicboom, Superzanna, Rimonta, Purogelo)', () => {
    const spNorm = mkSpecies({ types: ['Normal'] });
    const spGhost = mkSpecies({ types: ['Ghost'] });
    const spIce = mkSpecies({ types: ['Ice'] });
    const atk = mkPoke({ currentHp: 3 });
    const def = mkPoke({ currentHp: 7 });

    const dragonRage = rollDamage(
      { attacker: atk, attackerSpecies: spNorm, defender: def, defenderSpecies: spNorm, move: mkMove({ id: 'ira-di-drago', type: 'Dragon', category: 'Special', power: 0 }), defenseMode: 'videogame' },
      chart,
    );
    expect(dragonRage.finalDamage).toBe(2);

    const sonicboomGhost = rollDamage(
      { attacker: atk, attackerSpecies: spNorm, defender: def, defenderSpecies: spGhost, move: mkMove({ id: 'sonicboom', type: 'Normal', category: 'Special', power: 0 }), defenseMode: 'videogame' },
      chart,
    );
    expect(sonicboomGhost.finalDamage).toBe(1);

    const superFangNorm = rollDamage(
      { attacker: atk, attackerSpecies: spNorm, defender: def, defenderSpecies: spNorm, move: mkMove({ id: 'superzanna', type: 'Normal', category: 'Physical', power: 0 }), defenseMode: 'videogame', ignorePainWithWill: true },
      chart,
      () => 0.99,
    );
    expect(superFangNorm.breakdown.finalDicePool).toBe(3);
    expect(superFangNorm.finalDamage).toBe(3);

    const superFangGhost = rollDamage(
      { attacker: atk, attackerSpecies: spNorm, defender: def, defenderSpecies: spGhost, move: mkMove({ id: 'superzanna', type: 'Normal', category: 'Physical', power: 0 }), defenseMode: 'videogame' },
      chart,
    );
    expect(superFangGhost.breakdown.immune).toBe(true);
    expect(superFangGhost.finalDamage).toBe(0);

    const endeavor = rollDamage(
      { attacker: atk, attackerSpecies: spNorm, defender: def, defenderSpecies: spNorm, move: mkMove({ id: 'rimonta', type: 'Normal', category: 'Physical', power: 0 }), defenseMode: 'videogame', ignorePainWithWill: true },
      chart,
      () => 0.99,
    );
    expect(endeavor.breakdown.maxDamageCap).toBe(4);
    expect(endeavor.finalDamage).toBe(4);

    const sheerColdIce = rollDamage(
      { attacker: atk, attackerSpecies: spNorm, defender: def, defenderSpecies: spIce, move: mkMove({ id: 'purogelo', type: 'Ice', category: 'Special', power: 0, isLethal: true }), defenseMode: 'videogame' },
      chart,
    );
    expect(sheerColdIce.breakdown.immune).toBe(true);

    const sheerColdNorm = rollDamage(
      { attacker: atk, attackerSpecies: spNorm, defender: def, defenderSpecies: spNorm, move: mkMove({ id: 'purogelo', type: 'Ice', category: 'Special', power: 0, isLethal: true }), defenseMode: 'videogame' },
      chart,
    );
    expect(sheerColdNorm.finalDamage).toBe(7);
    expect(sheerColdNorm.applyLethalDamage).toBe(1);
  });

  it('cambia Tipo e bonus di Palla Clima con il Meteo e aggiorna la preview', () => {
    const wb = mkMove({ id: 'palla-clima', nameIt: 'Palla Clima', type: 'Normal', category: 'Special', power: 2 });
    const spGrass = mkSpecies({ types: ['Grass'] });
    const atk = mkPoke();
    const def = mkPoke();

    expect(getEffectiveMoveType(wb, 'sunny')).toBe('Fire');
    expect(getEffectiveMoveType(wb, 'rain')).toBe('Water');
    expect(getEffectiveMoveType(wb, 'sandstorm')).toBe('Rock');
    expect(getEffectiveMoveType(wb, 'hail')).toBe('Ice');

    const preview = getMoveEffectivenessPreview(wb, def, spGrass, chart, { weather: 'sunny' });
    expect(preview.tag).toBe('super');

    const breakdown = calculateDamagePool(
      { attacker: atk, attackerSpecies: spGrass, defender: def, defenderSpecies: spGrass, move: wb, defenseMode: 'videogame', weather: 'sunny' },
      chart,
    );
    expect(breakdown.dynamicBonusDice).toBe(2);
  });

  it('gestisce Acrobazia, Privazione e itemKnockedOff (isHeldItemActive)', () => {
    const sp = mkSpecies();
    const acro = mkMove({ id: 'acrobazia', nameIt: 'Acrobazia', type: 'Flying', category: 'Physical', power: 4 });
    const knockOff = mkMove({ id: 'privazione', nameIt: 'Privazione', type: 'Dark', category: 'Physical', power: 2 });

    const withItem = mkPoke({ heldItem: 'avanzi' });
    const knockedOff = mkPoke({ heldItem: 'avanzi', itemKnockedOff: true });
    const megaMon = mkPoke({ heldItem: 'megapietra' });

    expect(isHeldItemActive(withItem)).toBe(true);
    expect(isHeldItemActive(knockedOff)).toBe(false);

    const acroWithItem = calculateDamagePool(
      { attacker: withItem, attackerSpecies: sp, defender: knockedOff, defenderSpecies: sp, move: acro, defenseMode: 'videogame' },
      chart,
    );
    const acroKnocked = calculateDamagePool(
      { attacker: knockedOff, attackerSpecies: sp, defender: withItem, defenderSpecies: sp, move: acro, defenseMode: 'videogame' },
      chart,
    );
    expect(acroWithItem.dynamicBonusDice).toBe(-2);
    expect(acroKnocked.dynamicBonusDice ?? 0).toBe(0);

    const knockRes = calculateDamagePool(
      { attacker: knockedOff, attackerSpecies: sp, defender: withItem, defenderSpecies: sp, move: knockOff, defenseMode: 'videogame' },
      chart,
    );
    expect(knockRes.dynamicBonusDice).toBe(2);
    expect(knockRes.knockOffDefenderItem).toBe(true);

    const knockMega = calculateDamagePool(
      { attacker: knockedOff, attackerSpecies: sp, defender: megaMon, defenderSpecies: sp, move: knockOff, defenseMode: 'videogame' },
      chart,
    );
    expect(knockMega.knockOffDefenderItem).toBeUndefined();
    expect(knockMega.dynamicBonusDice ?? 0).toBe(0);
  });

  it('scala Laccioerboso, Pesobomba, Veicolaforza, Punizione, Contrattacco e Vendetta', () => {
    const light = mkSpecies({ weightKg: 10 });
    const heavy = mkSpecies({ weightKg: 210 });
    const atk = mkPoke({ lastDamageTakenThisRound: { amount: 3, category: 'physical' } });
    const def = mkPoke();

    const gk = calculateDamagePool(
      { attacker: atk, attackerSpecies: light, defender: def, defenderSpecies: heavy, move: mkMove({ id: 'laccioerboso', type: 'Grass', category: 'Special', power: 1 }), defenseMode: 'videogame' },
      chart,
    );
    expect(gk.dynamicBonusDice).toBe(4);

    const hs = calculateDamagePool(
      { attacker: atk, attackerSpecies: heavy, defender: def, defenderSpecies: light, move: mkMove({ id: 'pesobomba', type: 'Steel', category: 'Physical', power: 1 }), defenseMode: 'videogame' },
      chart,
    );
    expect(hs.dynamicBonusDice).toBe(4);

    const sp = calculateDamagePool(
      { attacker: atk, attackerSpecies: light, defender: def, defenderSpecies: light, move: mkMove({ id: 'veicolaforza', type: 'Psychic', category: 'Special', power: 1 }), defenseMode: 'videogame', attackerModifiers: { strength: 2, defense: 2, spDefense: 1, special: 0, dexterity: 0 } },
      chart,
    );
    expect(sp.dynamicBonusDice).toBe(5);

    const pun = calculateDamagePool(
      { attacker: atk, attackerSpecies: light, defender: def, defenderSpecies: light, move: mkMove({ id: 'punizione', type: 'Dark', category: 'Physical', power: 1 }), defenseMode: 'videogame', defenderModifiers: { strength: 3, defense: 0, spDefense: 0, special: 0, dexterity: 1 } },
      chart,
    );
    expect(pun.dynamicBonusDice).toBe(4);

    const counter = calculateDamagePool(
      { attacker: atk, attackerSpecies: light, defender: def, defenderSpecies: light, move: mkMove({ id: 'contrattacco', type: 'Fight', category: 'Physical', power: 0 }), defenseMode: 'videogame' },
      chart,
    );
    expect(counter.finalDicePool).toBe(5);

    const revenge = calculateDamagePool(
      { attacker: atk, attackerSpecies: light, defender: def, defenderSpecies: light, move: mkMove({ id: 'vendetta', type: 'Fight', category: 'Physical', power: 2 }), defenseMode: 'videogame' },
      chart,
    );
    expect(revenge.dynamicBonusDice).toBe(2);
  });

  it('risolve Rapigiro, Scacciabruma, Ventoincoda, Parassiseme, Panciamburo, Gettaguscio e Maledizione', () => {
    const atk = mkPoke({ currentHp: 8 });
    const def = mkPoke({ currentHp: 8 });

    const rapidSpin = resolvePostMoveEffects({
      move: mkMove({ id: 'rapigiro', nameIt: 'Rapigiro' }),
      damageDealt: 1,
      attacker: atk,
      defender: def,
    });
    expect(rapidSpin.clearAttackerHazards).toBe(true);
    expect(rapidSpin.clearAttackerLeechSeed).toBe(true);
    expect(rapidSpin.attackerStatChanges?.dexterity).toBe(1);

    const defog = resolvePostMoveEffects({
      move: mkMove({ id: 'scacciabruma', nameIt: 'Scacciabruma', category: 'Support' }),
      damageDealt: 0,
      attacker: atk,
      defender: def,
    });
    expect(defog.clearAllHazards).toBe(true);
    expect(defog.clearAllScreens).toBe(true);

    const tailwind = resolvePostMoveEffects({
      move: mkMove({ id: 'ventoincoda', nameIt: 'Ventoincoda', category: 'Support' }),
      damageDealt: 0,
      attacker: atk,
      defender: def,
    });
    expect(tailwind.setAttackerTailwindRounds).toBe(4);
    const ticked = tickTailwindRounds({
      terrain: 'none',
      attackerHazards: [],
      defenderHazards: [],
      attackerScreens: [],
      defenderScreens: [],
      attackerTailwindRounds: 4,
      defenderTailwindRounds: 1,
    });
    expect(ticked.attackerTailwindRounds).toBe(3);
    expect(ticked.defenderTailwindRounds).toBe(0);

    const derivedTw = calculateDerivedStats(atk, mkSpecies(), 'videogame', undefined, { tailwindActive: true });
    expect(derivedTw.effectiveDexterity).toBe(5);

    const seedGrass = resolvePostMoveEffects({
      move: mkMove({ id: 'leech-seed', nameIt: 'Parassiseme', category: 'Support' }),
      damageDealt: 0,
      attacker: atk,
      defender: def,
      defenderTypes: ['Grass'],
    });
    expect(seedGrass.applyLeechSeedToDefender).toBeUndefined();

    const seedNormal = resolvePostMoveEffects({
      move: mkMove({ id: 'leech-seed', nameIt: 'Parassiseme', category: 'Support' }),
      damageDealt: 0,
      attacker: atk,
      defender: def,
      defenderTypes: ['Normal'],
    });
    expect(seedNormal.applyLeechSeedToDefender).toBe(true);

    const seededEor = processEndOfRoundStatuses(
      mkPoke({ isSeeded: true, currentHp: 8 }),
      mkSpecies(),
      'videogame',
      { rng: () => 0.99 },
    );
    expect(seededEor.totalDamage).toBe(2);
    expect(seededEor.leechSeedHealForOpponent).toBe(2);

    const belly = resolvePostMoveEffects({
      move: mkMove({ id: 'panciamburo', nameIt: 'Panciamburo', category: 'Support' }),
      damageDealt: 0,
      attacker: atk,
      attackerMaxHp: 8,
      rng: () => 0.99,
    });
    expect(belly.attackerSelfHpCost).toBe(4);
    expect(belly.attackerStatChanges?.strength).toBe(3);

    const shell = resolvePostMoveEffects({
      move: mkMove({ id: 'gettaguscio', nameIt: 'Gettaguscio', category: 'Support' }),
      damageDealt: 0,
      attacker: atk,
    });
    expect(shell.attackerStatChanges).toEqual({
      strength: 2,
      special: 2,
      dexterity: 2,
      defense: -2,
      spDefense: -2,
    });

    const ghostCurse = resolvePostMoveEffects({
      move: mkMove({ id: 'maledizione', nameIt: 'Maledizione', category: 'Support' }),
      damageDealt: 0,
      attacker: atk,
      defender: def,
      attackerTypes: ['Ghost'],
      attackerMaxHp: 8,
    });
    expect(ghostCurse.applyCurseToDefender).toBe(true);
    expect(ghostCurse.attackerSelfHpCost ?? 0).toBeGreaterThanOrEqual(0);
    expect(ghostCurse.attackerSelfHpCost ?? 0).toBeLessThanOrEqual(4);

    const normalCurse = resolvePostMoveEffects({
      move: mkMove({ id: 'maledizione', nameIt: 'Maledizione', category: 'Support' }),
      damageDealt: 0,
      attacker: atk,
      defender: def,
      attackerTypes: ['Normal'],
    });
    expect(normalCurse.applyCurseToDefender).toBeUndefined();
    expect(normalCurse.attackerStatChanges).toEqual({ strength: 1, defense: 1, dexterity: -1 });
  });

  it('pulisce i nuovi flag volatili in cleanPokemonAfterBattle preservando heldItem e vitamine', () => {
    const dirty = mkPoke({
      heldItem: 'avanzi',
      itemKnockedOff: true,
      isSeeded: true,
      isCursed: true,
      isInfatuated: true,
      tauntedRounds: 2,
      encoreRounds: 2,
      volatileAbilityId: 'intimidate',
      disguiseBroken: true,
      iceFaceBroken: true,
      bladeFormeActive: true,
      emergencyExitTriggered: true,
      lastDamageTakenThisRound: { amount: 3, category: 'physical' },
      vitaminBoosts: { strength: 1 },
      vitaminHpBonus: 2,
    });
    const cleaned = cleanPokemonAfterBattle(dirty);
    expect(cleaned.itemKnockedOff).toBeUndefined();
    expect(cleaned.isSeeded).toBeUndefined();
    // Corebook 3.0 p. 532: Maledizione (Ghost) persiste anche a fine lotta fino a Centro Pokémon o esorcismo
    expect(cleaned.isCursed).toBe(true);
    expect(cleaned.isInfatuated).toBeUndefined();
    expect(cleaned.tauntedRounds).toBeUndefined();
    expect(cleaned.encoreRounds).toBeUndefined();
    expect(cleaned.volatileAbilityId).toBeUndefined();
    expect(cleaned.disguiseBroken).toBeUndefined();
    expect(cleaned.iceFaceBroken).toBeUndefined();
    expect(cleaned.bladeFormeActive).toBeUndefined();
    expect(cleaned.emergencyExitTriggered).toBeUndefined();
    expect(cleaned.lastDamageTakenThisRound).toBeUndefined();
    expect(cleaned.heldItem).toBe('avanzi');
    expect(cleaned.vitaminBoosts).toEqual({ strength: 1 });
    expect(cleaned.vitaminHpBonus).toBe(2);

    const derived = calculateDerivedStats(cleaned, mkSpecies(), 'videogame');
    expect(derived.maxHp).toBe(6 + 3 + 2);
  });
});

describe('alpha-2.3.S Blocco B - Abilità Meccaniche Complete', () => {
  const mkB = (overrides: Partial<PokemonInstance> = {}): PokemonInstance => ({
    instanceId: 'b-1',
    speciesId: 'test',
    nickname: 'Tester',
    rank: 'standard',
    abilityId: '',
    nature: 'Seria',
    attributes: { strength: 3, dexterity: 3, vitality: 3, special: 3, insight: 3 },
    socialAttributes: { tough: 2, cool: 2, beauty: 2, cute: 2, clever: 2 },
    skills: { brawl: 2, channel: 2, clash: 1, evasion: 1, alert: 1 },
    currentHp: 10,
    currentWill: 6,
    trainingPoints: 0,
    happiness: 3,
    loyalty: 3,
    knownMoveIds: ['tackle'],
    statuses: [],
    ...overrides,
  });

  const mkSp = (
    types: [PokemonType] | [PokemonType, PokemonType] = ['Normal'],
    baseHp = 7,
  ): PokemonSpecies => ({
    id: 'test',
    dexNumber: 1,
    name: 'Testmon',
    types,
    baseHp,
    suggestedRank: 'standard',
    evolutiveStage: 'Final',
    evolutionInfoIt: '',
    heightM: 1,
    weightKg: 10,
    attributes: {
      strength: { min: 1, max: 5 },
      dexterity: { min: 1, max: 5 },
      vitality: { min: 1, max: 5 },
      special: { min: 1, max: 5 },
      insight: { min: 1, max: 5 },
    },
    abilities: [],
    descriptionIt: '',
    learnset: [],
  });

  const mkMv = (overrides: Partial<MoveData> = {}): MoveData => ({
    id: 'tackle',
    nameIt: 'Azione',
    name: 'Tackle',
    type: 'Normal',
    category: 'Physical',
    power: 2,
    accuracyAttributes: ['dexterity'],
    accuracySkills: ['brawl'],
    target: 'single',
    isRanged: false,
    isSound: false,
    effectIt: '',
    chanceEffects: [],
    ...overrides,
  });

  const chart = typeChartData as TypeChart;

  it('B.1: Download, Traccia (volatileAbilityId), Indagine (heldItem), Ritmo d’Oricalco, Motore Adronico, Spargisemi e Sputasabbia', () => {
    // Download: Dif < Dif.Sp. -> +1 Forza
    const dlPhys = detectEntryAbilityPrompt({
      combatantRefId: 'p1',
      pokemonId: 'porygon',
      pokemonName: 'Porygon',
      side: 'attacker',
      abilityId: 'download',
      opponentEffectiveDefense: 2,
      opponentEffectiveSpDefense: 4,
    });
    expect(dlPhys?.statBoost).toEqual({ strength: 1 });
    expect(resolveEntryAbilityApplication(dlPhys!).selfStatChanges).toEqual({ strength: 1 });

    // Download: Dif >= Dif.Sp. -> +1 Speciale
    const dlSpec = detectEntryAbilityPrompt({
      combatantRefId: 'p1',
      pokemonId: 'porygon',
      pokemonName: 'Porygon',
      side: 'attacker',
      abilityId: 'download',
      opponentEffectiveDefense: 4,
      opponentEffectiveSpDefense: 4,
    });
    expect(dlSpec?.statBoost).toEqual({ special: 1 });

    // Traccia: copia abilità copiabile e ignora non copiabili
    const tracePrompt = detectEntryAbilityPrompt({
      combatantRefId: 'p1',
      pokemonId: 'ralts',
      pokemonName: 'Ralts',
      side: 'attacker',
      abilityId: 'traccia',
      opponentAbilityIds: ['fantasmanto', 'levitazione'],
    });
    expect(tracePrompt?.copiedAbilityId).toBe('levitate');
    const traced = mkB({ abilityId: 'traccia', volatileAbilityId: tracePrompt?.copiedAbilityId });
    expect(getEffectiveAbilityId(traced)).toBe('levitate');
    expect(hasAbility(traced, 'levitazione')).toBe(true);

    // Indagine: rivela heldItem attivo o segnala rimozione
    const friskActive = detectEntryAbilityPrompt({
      combatantRefId: 'p1',
      pokemonId: 'banette',
      pokemonName: 'Banette',
      side: 'attacker',
      abilityId: 'indagine',
      opponentHeldItem: 'avanzi',
      opponentItemKnockedOff: false,
    });
    expect(friskActive?.revealedItemId).toBe('avanzi');
    const friskKnocked = detectEntryAbilityPrompt({
      combatantRefId: 'p1',
      pokemonId: 'banette',
      pokemonName: 'Banette',
      side: 'attacker',
      abilityId: 'indagine',
      opponentHeldItem: 'avanzi',
      opponentItemKnockedOff: true,
    });
    expect(friskKnocked?.revealedItemId).toBeUndefined();

    // Ritmo d'Oricalco & Motore Adronico: attivano Sole/Campo + bonus passivi
    const korai = detectEntryAbilityPrompt({
      combatantRefId: 'p1',
      pokemonId: 'koraidon',
      pokemonName: 'Koraidon',
      side: 'attacker',
      abilityId: 'ritmo-doricalco',
      currentWeather: 'none',
    });
    expect(korai?.weather).toBe('sunny');
    const koraiStats = calculateDerivedStats(
      mkB({ abilityId: 'ritmo-doricalco' }),
      mkSp(['Fight', 'Dragon']),
      'videogame',
      undefined,
      { weather: 'sunny' },
    );
    expect(koraiStats.clashPhysicalPool).toBe(3 + 2 + 1); // str 3 + 2 (sunny) + clash 1

    const mirai = detectEntryAbilityPrompt({
      combatantRefId: 'p2',
      pokemonId: 'miraidon',
      pokemonName: 'Miraidon',
      side: 'attacker',
      abilityId: 'motore-adronico',
      currentTerrain: 'none',
    });
    expect(mirai?.terrain).toBe('electric');
    const miraiStats = calculateDerivedStats(
      mkB({ abilityId: 'motore-adronico' }),
      mkSp(['Electric', 'Dragon']),
      'videogame',
      undefined,
      { terrain: 'electric' },
    );
    expect(miraiStats.clashSpecialPool).toBe(3 + 2 + 1); // spe 3 + 2 (electric) + clash 1

    // Spargisemi & Sputasabbia
    const seedPost = resolvePostMoveEffects({
      move: mkMv({ category: 'Physical', isRanged: false }),
      damageDealt: 2,
      attacker: mkB(),
      defender: mkB({ abilityId: 'spargisemi' }),
    });
    expect(seedPost.nextTerrain).toBe('grassy');

    const sandPost = resolvePostMoveEffects({
      move: mkMv({ category: 'Physical', isRanged: false }),
      damageDealt: 2,
      attacker: mkB(),
      defender: mkB({ abilityId: 'sputasabbia' }),
    });
    expect(sandPost.nextWeather).toBe('sandstorm');
  });

  it('B.2: Magidifesa (con/senza Rompiforma), Magiscudo, Antiproiettile e Vento Propizio', () => {
    const shedinja = mkB({ abilityId: 'magidifesa', currentHp: 1 });
    const shedSpecies = mkSp(['Bug', 'Ghost'], 1);

    // Non superefficace -> bloccato da Magidifesa
    const blocked = calculateDamagePool(
      {
        attacker: mkB({ abilityId: '' }),
        attackerSpecies: mkSp(['Water']),
        defender: shedinja,
        defenderSpecies: shedSpecies,
        move: mkMv({ type: 'Water', category: 'Special' }),
        defenseMode: 'videogame',
      },
      chart,
    );
    expect(blocked.immune).toBe(true);
    expect(blocked.finalDicePool).toBe(0);

    // Superefficace -> passa
    const superHit = calculateDamagePool(
      {
        attacker: mkB({ abilityId: '' }),
        attackerSpecies: mkSp(['Fire']),
        defender: shedinja,
        defenderSpecies: shedSpecies,
        move: mkMv({ type: 'Fire', category: 'Special' }),
        defenseMode: 'videogame',
      },
      chart,
    );
    expect(superHit.immune).toBe(false);
    expect(superHit.finalDicePool).toBeGreaterThan(0);

    // Rompiforma ignora Magidifesa
    const moldBreak = calculateDamagePool(
      {
        attacker: mkB({ abilityId: 'rompiforma' }),
        attackerSpecies: mkSp(['Water']),
        defender: shedinja,
        defenderSpecies: shedSpecies,
        move: mkMv({ type: 'Water', category: 'Special' }),
        defenseMode: 'videogame',
      },
      chart,
    );
    expect(moldBreak.immune).toBe(false);

    // Magicscudo: immune a danni indiretti (stati, meteo, trappole, Assorbisfera), ma Parassiseme colpisce comunque (Corebook 3.0 p. 483, 571)
    const clef = mkB({
      abilityId: 'magicscudo',
      heldItem: 'assorbisfera',
      statuses: [{ id: 'poison', roundsElapsed: 0, treatmentSuccesses: 0 }],
      isSeeded: true,
      isCursed: true,
    });
    expect(isImmuneToIndirectDamage(clef)).toBe(true);
    const eorMagic = processEndOfRoundStatuses(clef, mkSp(['Fairy']), 'videogame', {
      weather: 'sandstorm',
      rng: () => 0.99,
    });
    expect(eorMagic.totalDamage).toBe(2);
    expect(eorMagic.leechSeedHealForOpponent).toBe(2);
    const eorMagicNoSeed = processEndOfRoundStatuses(
      { ...clef, isSeeded: false },
      mkSp(['Fairy']),
      'videogame',
      {
        weather: 'sandstorm',
        rng: () => 0.99,
      },
    );
    expect(eorMagicNoSeed.totalDamage).toBe(0);
    const hazMagic = resolveEntryHazardsOnSwitch(
      clef,
      mkSp(['Fairy']),
      ['stealth-rock', 'spikes'],
      chart,
    );
    expect(hazMagic.totalDamage).toBe(0);
    const lifeOrbRoll = rollDamage(
      {
        attacker: clef,
        attackerSpecies: mkSp(['Fairy']),
        defender: mkB(),
        defenderSpecies: mkSp(['Normal']),
        move: mkMv({ type: 'Fairy', category: 'Special' }),
        defenseMode: 'videogame',
      },
      chart,
      () => 0.9,
    );
    expect(lifeOrbRoll.lifeOrbRecoilToAttacker).toBeUndefined();

    // Antiproiettile: -1 dado su mossa Proiettile
    const baseBullet = calculateDamagePool(
      {
        attacker: mkB(),
        attackerSpecies: mkSp(['Ghost']),
        defender: mkB({ abilityId: '' }),
        defenderSpecies: mkSp(['Normal']),
        move: mkMv({ id: 'palla-ombra', nameIt: 'Palla Ombra', type: 'Ghost', category: 'Special', power: 3 }),
        defenseMode: 'videogame',
      },
      chart,
    );
    const bulletProof = calculateDamagePool(
      {
        attacker: mkB(),
        attackerSpecies: mkSp(['Ghost']),
        defender: mkB({ abilityId: 'antiproiettile' }),
        defenderSpecies: mkSp(['Normal']),
        move: mkMv({ id: 'palla-ombra', nameIt: 'Palla Ombra', type: 'Ghost', category: 'Special', power: 3 }),
        defenseMode: 'videogame',
      },
      chart,
    );
    expect(bulletProof.finalDicePool).toBe(Math.max(0, baseBullet.finalDicePool - 1));

    // Vento Propizio: immune a mossa Vento + boost +1 Forza
    const windImm = calculateDamagePool(
      {
        attacker: mkB(),
        attackerSpecies: mkSp(['Flying']),
        defender: mkB({ abilityId: 'vento-propizio' }),
        defenderSpecies: mkSp(['Normal']),
        move: mkMv({ id: 'raffica', nameIt: 'Raffica', type: 'Flying', category: 'Special' }),
        defenseMode: 'videogame',
      },
      chart,
    );
    expect(windImm.immune).toBe(true);
    const windPost = resolvePostMoveEffects({
      move: mkMv({ id: 'raffica', nameIt: 'Raffica', type: 'Flying', category: 'Special' }),
      damageDealt: 0,
      attacker: mkB(),
      defender: mkB({ abilityId: 'vento-propizio' }),
    });
    expect(windPost.defenderStatBoosts?.strength).toBe(1);
  });

  it('B.2: Inversione, Metalprotezione (non ignorabile) e riflesso Blindospecchio', () => {
    const contrary = resolveStatChangeWithAbilities({
      target: 'inversione',
      source: '',
      stat: 'strength',
      delta: -2,
      isSelfInflicted: true,
    });
    expect(contrary.effectiveDelta).toBe(2);
    expect(contrary.inverted).toBe(true);

    const metal = resolveStatChangeWithAbilities({
      target: 'metalprotezione',
      source: 'rompiforma',
      stat: 'defense',
      delta: -1,
      isSelfInflicted: false,
    });
    expect(metal.blocked).toBe(true);
    expect(metal.effectiveDelta).toBe(0);

    const mirror = resolveStatChangeWithAbilities({
      target: 'blindospecchio',
      source: '',
      stat: 'defense',
      delta: -1,
      isSelfInflicted: false,
    });
    expect(mirror.blocked).toBe(true);
    expect(mirror.reflectedToSource).toEqual({ stat: 'defense', delta: -1 });
  });

  it('B.2: Velencura, Acceleratore, Idratazione e Corpogelo a fine Round', () => {
    const sp = mkSp(['Normal'], 7); // maxHp = 10
    const gliscor = mkB({
      abilityId: 'velencura',
      currentHp: 6,
      statuses: [{ id: 'poison', roundsElapsed: 0, treatmentSuccesses: 0 }],
    });
    const phRes = processEndOfRoundStatuses(gliscor, sp, 'videogame');
    expect(phRes.totalDamage).toBe(0);
    expect(phRes.updatedPokemon.currentHp).toBe(7);

    const ninjask = mkB({ abilityId: 'acceleratore', currentHp: 8 });
    const sbRes = processEndOfRoundStatuses(ninjask, sp, 'videogame');
    expect(sbRes.speedBoostTriggered).toBe(true);

    const vaporeon = mkB({
      abilityId: 'idratazione',
      currentHp: 8,
      statuses: [{ id: 'paralysis', roundsElapsed: 1, treatmentSuccesses: 0 }],
    });
    const hydRes = processEndOfRoundStatuses(vaporeon, sp, 'videogame', { weather: 'rain' });
    expect(hydRes.updatedPokemon.statuses).toHaveLength(0);

    const glalie = mkB({ abilityId: 'corpogelo', currentHp: 6 });
    const ibRes = processEndOfRoundStatuses(glalie, mkSp(['Ice'], 7), 'videogame', {
      weather: 'hail',
    });
    expect(ibRes.updatedPokemon.currentHp).toBe(7);
  });

  it('B.2: Burla (senza immunità Buio) e Aliraffica (a qualsiasi PS) secondo Corebook v3.0', () => {
    const prankster = mkB({ abilityId: 'burla', currentHp: 10 });
    const supportMove = mkMv({ category: 'Support', type: 'Status' as PokemonType });
    expect(canUseMoveAsPriorityReaction(prankster, supportMove, ['Normal']).canReact).toBe(true);
    const vsDark = canUseMoveAsPriorityReaction(prankster, supportMove, ['Dark']);
    expect(vsDark.canReact).toBe(true);
    expect(vsDark.reactionPriority).toBe(1);
    expect(vsDark.targetImmune).toBeUndefined();

    const darkPreview = getMoveEffectivenessPreview(
      { type: 'Normal', category: 'Support' },
      mkB(),
      mkSp(['Dark']),
      chart,
      { attackerAbilityId: 'burla' },
    );
    expect(darkPreview.immune).toBe(false);
    expect(darkPreview.tag).toBe('none');

    const talon = mkB({ abilityId: 'aliraffica', currentHp: 10 });
    const flyingMove = mkMv({ category: 'Physical', type: 'Flying' });
    expect(canUseMoveAsPriorityReaction({ ...talon, maxHp: 10 }, flyingMove).canReact).toBe(true);
    const lowHpAliraffica = canUseMoveAsPriorityReaction(
      { ...talon, currentHp: 8, maxHp: 10 },
      flyingMove,
    );
    expect(lowHpAliraffica.canReact).toBe(true);
    expect(lowHpAliraffica.reactionPriority).toBe(1);
  });

  it('B.3: Immunità stati (Sale Purificante, Corpo Aureo, Insonnia, Scioltezza, Forza Interiore)', () => {
    const sp = mkSp(['Normal'], 7);
    expect(inflictStatus(mkB({ abilityId: 'sale-purificante' }), sp, 'burn1').appliedId).toBeNull();
    expect(inflictStatus(mkB({ abilityId: 'insonnia' }), sp, 'sleep').appliedId).toBeNull();
    expect(inflictStatus(mkB({ abilityId: 'scioltezza' }), sp, 'paralysis').appliedId).toBeNull();
    expect(checkStatusImmunityByAbility('forza-interiore', 'flinched').immune).toBe(true);
    expect(applyVolatileBadges(mkB({ abilityId: 'forza-interiore' }), { flinched: true }).flinched).toBeUndefined();

    const gholdengoPreview = getMoveEffectivenessPreview(
      { type: 'Normal', category: 'Support' },
      mkB({ abilityId: 'corpo-aureo' }),
      mkSp(['Steel', 'Ghost']),
      chart,
    );
    expect(gholdengoPreview.immune).toBe(true);
  });

  it('B.4: Fantasmanto, Gelofaccia (rottura + ripristino Neve), Accendilotta e Fuggifuggi/Passoindietro', () => {
    // Fantasmanto
    const mimikyu = mkB({ abilityId: 'fantasmanto', disguiseBroken: false, currentHp: 10 });
    const mimRes = rollDamage(
      {
        attacker: mkB(),
        attackerSpecies: mkSp(['Normal']),
        defender: mimikyu,
        defenderSpecies: mkSp(['Ghost', 'Fairy'], 7),
        move: mkMv({ type: 'Dark', category: 'Physical', power: 3 }),
        defenseMode: 'videogame',
      },
      chart,
      () => 0.99,
    );
    expect(mimRes.finalDamage).toBe(0);
    expect(mimRes.setDisguiseBroken).toBe(true);

    // Gelofaccia (2 Extra HP shield on Physical hits -> 4 rolled successes - 2 shield = 2 overflow)
    const eiscue = mkB({ abilityId: 'gelofaccia', iceFaceBroken: false, currentHp: 10 });
    const eisRes = rollDamage(
      {
        attacker: mkB(),
        attackerSpecies: mkSp(['Normal']),
        defender: eiscue,
        defenderSpecies: mkSp(['Ice'], 7),
        move: mkMv({ type: 'Normal', category: 'Physical', power: 3 }),
        defenseMode: 'videogame',
      },
      chart,
      () => 0.99,
    );
    expect(eisRes.finalDamage).toBe(2);
    expect(eisRes.nextIceFaceHp).toBe(0);
    expect(eisRes.setIceFaceBroken).toBe(true);
    expect(shouldRestoreIceFace({ ...eiscue, iceFaceBroken: true }, 'hail')).toBe(false);
    expect(
      shouldRestoreIceFace({ ...eiscue, iceFaceBroken: true }, 'hail', {
        completedFullRoundInWeather: true,
      }),
    ).toBe(true);
    expect(
      shouldRestoreIceFace({ ...eiscue, iceFaceBroken: true }, 'sunny', {
        completedFullRoundInWeather: true,
      }),
    ).toBe(false);

    // Accendilotta (forma bloccata a inizio round: avviso morbido in caso di mismatch)
    const aegislash = mkB({
      abilityId: 'accendilotta',
      bladeFormeActive: false,
      attributes: { strength: 2, dexterity: 2, vitality: 5, special: 2, insight: 5 },
    });
    const toBlade = resolveStanceChangeBeforeMove(
      aegislash,
      mkMv({ id: 'metaltestata', nameIt: 'Metaltestata', category: 'Physical' }),
    );
    expect(toBlade.changed).toBe(false);
    expect(toBlade.allowed).toBe(false);
    expect(toBlade.nextBladeFormeActive).toBe(false);

    const bladeDerived = calculateDerivedStats(
      { ...aegislash, bladeFormeActive: true },
      mkSp(['Steel', 'Ghost'], 5),
      'videogame',
    );
    expect(bladeDerived.baseDefense).toBe(2);
    expect(bladeDerived.clashPhysicalPool).toBe(5 + 1); // vit->str 5 + clash 1

    const toShield = resolveStanceChangeBeforeMove(
      { ...aegislash, bladeFormeActive: true },
      mkMv({ id: 'scudo-reale', nameIt: 'Scudo Reale', category: 'Support' }),
    );
    expect(toShield.changed).toBe(false);
    expect(toShield.allowed).toBe(false);
    expect(toShield.nextBladeFormeActive).toBe(true);

    // Fuggifuggi / Passoindietro (Corebook 3.0 p. 565, 577: riattivabile ogni volta che scende da >50% a <=50% PS)
    const wimpod = mkB({ nickname: 'Wimpod', abilityId: 'fuggifuggi', emergencyExitTriggered: false });
    expect(checkEmergencyExitTrigger(wimpod, 8, 5, 10).triggerDefenderPivot).toBe(true);
    expect(checkEmergencyExitTrigger(wimpod, 5, 3, 10).triggerDefenderPivot).toBe(false);
    expect(checkEmergencyExitTrigger({ ...wimpod, emergencyExitTriggered: true }, 8, 4, 10).triggerDefenderPivot).toBe(true);
  });
});

describe('alpha-2.3.S Blocco C - Strumenti Reattivi, Vitamine & Evoluzioni Scambio', () => {
  const allItems = itemsData as ItemData[];
  const itemsById = Object.fromEntries(allItems.map((i) => [i.id, i])) as Record<string, ItemData>;

  const mkSp = (types: [PokemonType] | [PokemonType, PokemonType], baseHp = 6): PokemonSpecies => ({
    id: 'test-sp',
    dexNumber: 999,
    name: 'TestMon',
    types,
    baseHp,
    suggestedRank: 'standard',
    evolutiveStage: 'First',
    evolutionInfoIt: '',
    heightM: 1,
    weightKg: 10,
    attributes: {
      strength: { min: 1, max: 4 },
      dexterity: { min: 1, max: 4 },
      vitality: { min: 1, max: 4 },
      special: { min: 1, max: 4 },
      insight: { min: 1, max: 4 },
    },
    abilities: ['overgrow'],
    descriptionIt: '',
    learnset: [],
  });

  const mkMon = (overrides: Partial<PokemonInstance> = {}): PokemonInstance => ({
    instanceId: 'c-mon',
    speciesId: 'test-sp',
    nickname: 'TestMon',
    rank: 'standard',
    abilityId: 'overgrow',
    nature: 'Audace',
    isAlpha: false,
    isWild: false,
    attributes: { strength: 2, dexterity: 2, vitality: 2, special: 2, insight: 2 },
    socialAttributes: { tough: 1, cool: 1, beauty: 1, cute: 1, clever: 1 },
    skills: { brawl: 1, clash: 1, evasion: 1, channel: 1 },
    currentHp: 10,
    currentWill: 4,
    trainingPoints: 0,
    happiness: 2,
    loyalty: 2,
    knownMoveIds: [],
    statuses: [],
    ...overrides,
  });

  const mkMove = (overrides: Partial<MoveData> = {}): MoveData => ({
    id: 'test-move',
    name: 'Test Move',
    nameIt: 'Mossa Test',
    type: 'Normal',
    category: 'Physical',
    power: 3,
    accuracyAttributes: ['strength'],
    accuracySkills: ['brawl'],
    effectIt: '',
    target: 'single',
    ...overrides,
  });

  const mkTrainer = (inventory: Record<string, number> = {}) =>
    normalizeTrainer({
      name: 'Ash',
      money: 10000,
      inventory,
    });

  it('include nel catalogo items.json tutti i nuovi strumenti tenuti, 6 vitamine e strumenti evolutivi da scambio senza duplicati', () => {
    const ids = allItems.map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);

    const expectedHeld = [
      'erbachiara',
      'mentalerba',
      'palloncino',
      'vulneropolizza',
      'creta-luce',
      'fangopece',
      'bandana',
      'grandilente',
    ];
    for (const id of expectedHeld) {
      expect(itemsById[id], `missing held item ${id}`).toBeDefined();
      expect(itemsById[id].category).toBe('held');
      expect(isEquippableHeldItem(itemsById[id])).toBe(true);
    }

    const expectedVitamins = ['ps-su', 'proteina', 'ferro', 'calcio', 'zinco', 'carburante'];
    for (const id of expectedVitamins) {
      expect(itemsById[id], `missing vitamin ${id}`).toBeDefined();
      expect(itemsById[id].category).toBe('vitamin');
      expect(itemsById[id].inBattleUsable).toBe(false);
    }

    const expectedTradeEvo = [
      'metalcoperta',
      'roccia-di-re',
      'elettrorizzatore',
      'magmatore',
      'copertura',
      'dubbiodisco',
      'squama-drago',
      'upgrade',
      'dente-abissi',
      'squama-abissi',
      'squama-bella',
      'bustina-aromi',
      'dolcespuma',
      'terrorpanno',
    ];
    for (const id of expectedTradeEvo) {
      expect(itemsById[id], `missing trade evo item ${id}`).toBeDefined();
      expect(itemsById[id].tradeEvolutionItem).toBe(true);
      expect(isEquippableHeldItem(itemsById[id])).toBe(true);
    }
  });

  it('attiva Erbachiara (anche su debuff auto-inflitti come Gettaguscio) e Mentalerba impostando itemConsumedInBattle', () => {
    const mon = mkMon({ heldItem: 'erbachiara', abilityId: 'agiltecnica' });
    const wh = tryTriggerWhiteHerb(
      mon,
      { strength: 2, special: 2, dexterity: 2, defense: -1, spDefense: -1 },
      itemsById,
    );
    expect(wh.triggered).toBe(true);
    expect(wh.consumedItemId).toBe('erbachiara');
    expect(wh.updatedPokemon.heldItem).toBeUndefined();
    expect(wh.updatedPokemon.itemConsumedInBattle).toBe(true);
    expect(wh.updatedModifiers.defense).toBe(0);
    expect(wh.updatedModifiers.spDefense).toBe(0);
    expect(wh.updatedModifiers.strength).toBe(2);

    const mentalMon = mkMon({
      heldItem: 'mentalerba',
      isInfatuated: true,
      tauntedRounds: 2,
      encoreRounds: 1,
    });
    const mh = tryTriggerMentalHerb(mentalMon, itemsById);
    expect(mh.triggered).toBe(true);
    expect(mh.consumedItemId).toBe('mentalerba');
    expect(mh.updatedPokemon.heldItem).toBeUndefined();
    expect(mh.updatedPokemon.itemConsumedInBattle).toBe(true);
    expect(mh.updatedPokemon.isInfatuated).toBe(false);
    expect(mh.updatedPokemon.tauntedRounds).toBe(0);
    expect(mh.updatedPokemon.encoreRounds).toBe(0);

    // Bacca tenuta imposta itemConsumedInBattle per Disinvoltura
    const berryMon = mkMon({ heldItem: 'baccarancia', currentHp: 2 });
    const br = tryTriggerHeldBerry(berryMon, mkSp(['Normal'], 6), 'videogame', itemsById);
    expect(br.triggered).toBe(true);
    expect(br.updatedPokemon.heldItem).toBeUndefined();
    expect(br.updatedPokemon.itemConsumedInBattle).toBe(true);
  });

  it('Palloncino conferisce immunità Terra (danno, preview, trappole) e scoppia al primo danno diretto', () => {
    const defender = mkMon({ heldItem: 'palloncino', currentHp: 10 });
    const electricSp = mkSp(['Electric'], 6);
    const eqMove = mkMove({ id: 'terremoto', nameIt: 'Terremoto', type: 'Ground', power: 4 });

    expect(isAirBalloonActive(defender, itemsById)).toBe(true);
    const pool = calculateDamagePool(
      {
        attacker: mkMon(),
        attackerSpecies: mkSp(['Ground'], 6),
        defender,
        defenderSpecies: electricSp,
        move: eqMove,
        defenseMode: 'videogame',
      },
      typeChart,
    );
    expect(pool.immune).toBe(true);

    const preview = getMoveEffectivenessPreview(eqMove, defender, electricSp, typeChart);
    expect(preview.immune).toBe(true);
    expect(preview.labelIt).toContain('Palloncino');

    const hazards = resolveEntryHazardsOnSwitch(
      defender,
      electricSp,
      ['spikes', 'toxic-spikes', 'sticky-web'],
      typeChart,
      'videogame',
    );
    expect(hazards.totalDamage).toBe(0);
    expect(hazards.dexModifierDelta).toBe(0);
    expect(hazards.updatedPokemon.statuses.length).toBe(0);

    const hit = rollDamage(
      {
        attacker: mkMon(),
        attackerSpecies: mkSp(['Normal'], 6),
        defender,
        defenderSpecies: electricSp,
        move: mkMove({ type: 'Normal', power: 3 }),
        defenseMode: 'videogame',
        itemsMap: itemsById,
      },
      typeChart,
      () => 0.99,
    );
    expect(hit.finalDamage).toBeGreaterThan(0);
    expect(hit.popDefenderAirBalloon).toBe(true);
  });

  it('gestisce Vulneropolizza (con Inversione), Creta Luce, Grandilente, Bandana e Fangopece', () => {
    // Vulneropolizza normale
    const wpMon = mkMon({ heldItem: 'vulneropolizza', currentHp: 20 });
    const fireSp = mkSp(['Fire'], 16);
    const waterMove = mkMove({ type: 'Water', category: 'Special', power: 2 });
    const wpHit = rollDamage(
      {
        attacker: mkMon(),
        attackerSpecies: mkSp(['Water'], 6),
        defender: wpMon,
        defenderSpecies: fireSp,
        move: waterMove,
        defenseMode: 'videogame',
        itemsMap: itemsById,
      },
      typeChart,
      () => 0.6,
    );
    expect(wpHit.consumeDefenderWeaknessPolicy).toBe(true);
    expect(wpHit.defenderStatBoosts?.strength).toBe(1);
    expect(wpHit.defenderStatBoosts?.special).toBe(1);

    // Vulneropolizza con Inversione
    const contraryWp = mkMon({ heldItem: 'vulneropolizza', abilityId: 'inversione', currentHp: 20 });
    const cWpHit = rollDamage(
      {
        attacker: mkMon(),
        attackerSpecies: mkSp(['Water'], 6),
        defender: contraryWp,
        defenderSpecies: fireSp,
        move: waterMove,
        defenseMode: 'videogame',
        itemsMap: itemsById,
      },
      typeChart,
      () => 0.6,
    );
    expect(cWpHit.consumeDefenderWeaknessPolicy).toBe(true);
    expect(cWpHit.defenderStatBoosts?.strength).toBe(-1);
    expect(cWpHit.defenderStatBoosts?.special).toBe(-1);

    // Creta Luce (+3 Round)
    const lightClayRes = resolvePostMoveEffects({
      move: mkMove({ id: 'riflesso', nameIt: 'Riflesso', category: 'Support' }),
      damageDealt: 0,
      attacker: mkMon({ heldItem: 'creta-luce' }),
      itemsMap: itemsById,
    });
    expect(lightClayRes.addAttackerScreen).toBe('reflect');
    expect(lightClayRes.screenRounds).toBe(7);

    // Grandelente (+2 dadi Precisione, Corebook 3.0 p. 132)
    const plainAcc = calculateAccuracyPool({
      attacker: mkMon(),
      attackerSpecies: mkSp(['Normal']),
      move: mkMove(),
      actionNumber: 1,
      defenseMode: 'videogame',
    });
    const lensAcc = calculateAccuracyPool({
      attacker: mkMon({ heldItem: 'grandilente' }),
      attackerSpecies: mkSp(['Normal']),
      move: mkMove(),
      actionNumber: 1,
      defenseMode: 'videogame',
    });
    expect(lensAcc.dicePool).toBe(plainAcc.dicePool + 2);

    // Bandana (sopravvivenza a 1 PS su successo 1d6, senza consumo)
    const bandMon = mkMon({ heldItem: 'bandana', currentHp: 3 });
    const bandHit = resolveOneHpSurvival(bandMon, mkSp(['Normal'], 6), 10, 'videogame', {
      itemsMap: itemsById,
      rng: () => 0.99,
    });
    expect(bandHit.survivedAtOneHp).toBe(true);
    expect(bandHit.triggeredBy).toBe('focus-band');
    expect(bandHit.consumeFocusSash).toBe(false);

    // Fangopece: cura Veleno, danneggia non-Veleno, bloccato da Magicscudo
    const poisonHeal = processEndOfRoundStatuses(
      mkMon({ heldItem: 'fangopece', currentHp: 5 }),
      mkSp(['Poison'], 6),
      'videogame',
      { itemsMap: itemsById },
    );
    expect(poisonHeal.updatedPokemon.currentHp).toBe(6);

    const nonPoisonDmg = processEndOfRoundStatuses(
      mkMon({ heldItem: 'fangopece', currentHp: 5 }),
      mkSp(['Normal'], 6),
      'videogame',
      { itemsMap: itemsById },
    );
    expect(nonPoisonDmg.updatedPokemon.currentHp).toBe(4);
    expect(nonPoisonDmg.totalDamage).toBe(1);

    const magicGuardRes = processEndOfRoundStatuses(
      mkMon({ heldItem: 'fangopece', abilityId: 'magicscudo', currentHp: 5 }),
      mkSp(['Normal'], 6),
      'videogame',
      { itemsMap: itemsById },
    );
    expect(magicGuardRes.updatedPokemon.currentHp).toBe(5);
    expect(magicGuardRes.totalDamage).toBe(0);
  });

  it('applica Vitamine rispettando i limiti (e Master override) senza consumare punti Rango', () => {
    const sp = mkSp(['Normal'], 6);
    const mon = mkMon({
      attributes: { strength: 2, dexterity: 1, vitality: 1, special: 1, insight: 1 },
      currentHp: 7,
    });
    const trainer = mkTrainer({ proteina: 3, 'ps-su': 2 });
    const spentBefore = getSpentPoints(mon, sp).attributePointsSpent;

    const prot1 = applyVitaminToPokemon(trainer, mon, sp, itemsById.proteina, 'videogame');
    expect(prot1.ok).toBe(true);
    expect(prot1.updatedPokemon.attributes.strength).toBe(3);
    expect(prot1.updatedPokemon.vitaminBoosts?.strength).toBe(1);
    expect(getSpentPoints(prot1.updatedPokemon, sp).attributePointsSpent).toBe(spentBefore);
    expect(getEffectiveAttributeMin(prot1.updatedPokemon, sp, 'strength')).toBe(2);

    // 2a Proteina bloccata dal limite normale
    const protBlocked = applyVitaminToPokemon(
      prot1.updatedTrainer,
      prot1.updatedPokemon,
      sp,
      itemsById.proteina,
      'videogame',
    );
    expect(protBlocked.ok).toBe(false);

    // Master override sblocca
    const protOverride = applyVitaminToPokemon(
      prot1.updatedTrainer,
      prot1.updatedPokemon,
      sp,
      itemsById.proteina,
      'videogame',
      { allowMasterOverride: true },
    );
    expect(protOverride.ok).toBe(true);
    expect(protOverride.updatedPokemon.attributes.strength).toBe(4);
    expect(protOverride.updatedPokemon.vitaminBoosts?.strength).toBe(2);

    // PS-Su aumenta PS Base (+2), maxHp e currentHp (Corebook v3.0 p. 128)
    const derivedBefore = calculateDerivedStats(mon, sp, 'videogame').maxHp;
    const hpUp = applyVitaminToPokemon(trainer, mon, sp, itemsById['ps-su'], 'videogame');
    expect(hpUp.ok).toBe(true);
    expect(hpUp.updatedPokemon.vitaminHpBonus).toBe(2);
    expect(calculateDerivedStats(hpUp.updatedPokemon, sp, 'videogame').maxHp).toBe(derivedBefore + 2);
    expect(hpUp.updatedPokemon.currentHp).toBe(mon.currentHp + 2);
  });

  it('rileva Evoluzioni da Scambio (Onix, Porygon, Porygon 2) e risolve consumo da heldItem/Zaino o avviso morbido', () => {
    const onixSp = speciesMap['onix'];
    const porygonSp = speciesMap['porygon'];
    const porygon2Sp = speciesMap['porygon-2'];

    expect(onixSp).toBeDefined();
    expect(porygonSp).toBeDefined();
    expect(porygon2Sp).toBeDefined();

    const onixReq = parseEvolutionRequirement(onixSp, itemsById);
    expect(onixReq.isTradeEvolution).toBe(true);
    expect(onixReq.requiredItemId).toBe('metalcoperta');
    expect(onixReq.requiredItemNameIt).toBe('Metalcoperta');

    const poryReq = parseEvolutionRequirement(porygonSp, itemsById);
    expect(poryReq.isTradeEvolution).toBe(true);
    expect(poryReq.requiredItemId).toBe('upgrade');

    const pory2Req = parseEvolutionRequirement(porygon2Sp, itemsById);
    expect(pory2Req.isTradeEvolution).toBe(true);
    expect(pory2Req.requiredItemId).toBe('dubbiodisco');

    // Priorità heldItem
    const onixHeld = resolveEvolutionItemConsumption(
      mkMon({ speciesId: 'onix', heldItem: 'metalcoperta' }),
      onixSp,
      { metalcoperta: 1 },
      itemsById,
    );
    expect(onixHeld.consumeHeldItem).toBe(true);
    expect(onixHeld.consumeInventoryItemId).toBeNull();
    expect(onixHeld.warning).toBeNull();

    // Fallback Zaino
    const onixBag = resolveEvolutionItemConsumption(
      mkMon({ speciesId: 'onix', heldItem: undefined }),
      onixSp,
      { metalcoperta: 1 },
      itemsById,
    );
    expect(onixBag.consumeHeldItem).toBe(false);
    expect(onixBag.consumeInventoryItemId).toBe('metalcoperta');
    expect(onixBag.warning).toBeNull();

    // Avviso morbido non bloccante se assente
    const onixMissing = resolveEvolutionItemConsumption(
      mkMon({ speciesId: 'onix', heldItem: undefined }),
      onixSp,
      {},
      itemsById,
    );
    expect(onixMissing.canProceed).toBe(true);
    expect(onixMissing.consumeHeldItem).toBe(false);
    expect(onixMissing.consumeInventoryItemId).toBeNull();
    expect(onixMissing.warning).toContain('Metalcoperta');
  });
});

describe('alpha-2.3.S - Integrazione Incrociata Mosse, Abilità & Oggetti', () => {
  const allItems = itemsData as ItemData[];
  const itemsById = Object.fromEntries(allItems.map((i) => [i.id, i])) as Record<string, ItemData>;
  const typeChart = typeChartData as TypeChart;

  const mkSp = (
    types: [PokemonType] | [PokemonType, PokemonType],
    baseHp = 8,
    evolutiveStage: PokemonSpecies['evolutiveStage'] = 'First',
  ): PokemonSpecies => ({
    id: 'int-sp',
    dexNumber: 998,
    name: 'IntMon',
    types,
    baseHp,
    suggestedRank: 'standard',
    evolutiveStage,
    evolutionInfoIt: '',
    heightM: 1,
    weightKg: 10,
    attributes: {
      strength: { min: 1, max: 4 },
      dexterity: { min: 1, max: 4 },
      vitality: { min: 1, max: 4 },
      special: { min: 1, max: 4 },
      insight: { min: 1, max: 4 },
    },
    abilities: ['overgrow'],
    descriptionIt: '',
    learnset: [],
  });

  const mkMon = (overrides: Partial<PokemonInstance> = {}): PokemonInstance => ({
    instanceId: 'int-mon',
    speciesId: 'int-sp',
    nickname: 'IntMon',
    rank: 'standard',
    abilityId: 'overgrow',
    nature: 'Audace',
    isAlpha: false,
    isWild: false,
    attributes: { strength: 2, dexterity: 2, vitality: 2, special: 2, insight: 2 },
    socialAttributes: { tough: 1, cool: 1, beauty: 1, cute: 1, clever: 1 },
    skills: { brawl: 1, clash: 1, evasion: 1, channel: 1, alert: 1 },
    currentHp: 12,
    currentWill: 4,
    trainingPoints: 0,
    happiness: 2,
    loyalty: 2,
    knownMoveIds: [],
    statuses: [],
    ...overrides,
  });

  const mkMove = (overrides: Partial<MoveData> = {}): MoveData => ({
    id: 'int-move',
    name: 'Int Move',
    nameIt: 'Mossa Test',
    type: 'Normal',
    category: 'Special',
    power: 2,
    accuracyAttributes: ['special'],
    accuracySkills: ['channel'],
    effectIt: '',
    target: 'single',
    ...overrides,
  });

  it('Gettaguscio + Erbachiara + Agiltecnica: azzera i debuff difensivi, consuma Erbachiara e attiva bonus Destrezza (mentre Disinvoltura no)', () => {
    expect(getEffectiveAbilityId('unburden')).toBe('agiltecnica');
    expect(getEffectiveAbilityId('simple')).toBe('disinvoltura');

    const mon = mkMon({ heldItem: 'erbachiara', abilityId: 'agiltecnica' });
    const sp = mkSp(['Water']);
    const beforeStats = calculateDerivedStats(mon, sp, 'videogame', {});

    const post = resolvePostMoveEffects({
      move: mkMove({ id: 'gettaguscio', nameIt: 'Gettaguscio', category: 'Support', power: 0 }),
      damageDealt: 0,
      attacker: mon,
    });
    expect(post.attackerStatChanges).toEqual({
      strength: 2,
      special: 2,
      dexterity: 2,
      defense: -2,
      spDefense: -2,
    });

    const wh = tryTriggerWhiteHerb(mon, post.attackerStatChanges ?? {}, itemsById);
    expect(wh.triggered).toBe(true);
    expect(wh.consumedItemId).toBe('erbachiara');
    expect(wh.updatedPokemon.heldItem).toBeUndefined();
    expect(wh.updatedPokemon.itemConsumedInBattle).toBe(true);
    expect(wh.updatedModifiers.defense).toBe(0);
    expect(wh.updatedModifiers.spDefense).toBe(0);
    expect(wh.updatedModifiers.strength).toBe(2);
    expect(wh.updatedModifiers.special).toBe(2);
    expect(wh.updatedModifiers.dexterity).toBe(2);

    const afterWithoutAbility = calculateDerivedStats(
      { ...wh.updatedPokemon, abilityId: 'overgrow' },
      sp,
      'videogame',
      wh.updatedModifiers,
    );
    const afterWithUnburden = calculateDerivedStats(
      wh.updatedPokemon,
      sp,
      'videogame',
      wh.updatedModifiers,
    );
    const afterWithSimple = calculateDerivedStats(
      { ...wh.updatedPokemon, abilityId: 'disinvoltura' },
      sp,
      'videogame',
      wh.updatedModifiers,
    );
    expect(afterWithUnburden.baseInitiative).toBe(afterWithoutAbility.baseInitiative + 2);
    expect(afterWithUnburden.evasionPool).toBe(afterWithoutAbility.evasionPool + 2);
    expect(afterWithUnburden.baseInitiative).toBeGreaterThan(beforeStats.baseInitiative);
    expect(afterWithSimple.baseInitiative).toBe(afterWithoutAbility.baseInitiative);
    expect(afterWithSimple.evasionPool).toBe(afterWithoutAbility.evasionPool);

    // Verifica che Agiltecnica si attivi anche su itemKnockedOff (dove heldItem resta salvato fino a fine lotta)
    const knockedAgiltecnica = mkMon({
      heldItem: 'avanzi',
      itemKnockedOff: true,
      abilityId: 'agiltecnica',
    });
    const knockedDisinvoltura = mkMon({
      heldItem: 'avanzi',
      itemKnockedOff: true,
      abilityId: 'disinvoltura',
    });
    expect(getEffectivePhysicalAttribute(knockedAgiltecnica, 'dexterity')).toBe(
      getEffectivePhysicalAttribute(knockedDisinvoltura, 'dexterity') + 2,
    );
  });

  it('Privazione su Avanzi ed Evolcondensa: disattiva bonus e cura di fine Round preservando heldItem fino a cleanPokemonAfterBattle', () => {
    expect(isItemRemovableByKnockOff('avanzi', itemsById)).toBe(true);
    expect(isItemRemovableByKnockOff('eviolite', itemsById)).toBe(true);

    const sp = mkSp(['Normal'], 10, 'First');

    // Evolcondensa: attiva vs rimossa da Privazione vs ripristinata a fine lotta
    const evoActive = mkMon({ heldItem: 'eviolite' });
    const evoKnocked = mkMon({ heldItem: 'eviolite', itemKnockedOff: true });
    const defActive = calculateDerivedStats(evoActive, sp, 'videogame');
    const defKnocked = calculateDerivedStats(evoKnocked, sp, 'videogame');
    expect(isHeldItemActive(evoActive)).toBe(true);
    expect(isHeldItemActive(evoKnocked)).toBe(false);
    expect(defActive.effectiveDefense).toBe(defKnocked.effectiveDefense + 1);
    expect(defActive.effectiveSpDefense).toBe(defKnocked.effectiveSpDefense + 1);

    const evoCleaned = cleanPokemonAfterBattle(evoKnocked);
    expect(evoCleaned.itemKnockedOff).toBeUndefined();
    expect('itemKnockedOff' in evoCleaned).toBe(false);
    expect(evoCleaned.heldItem).toBe('eviolite');
    expect(calculateDerivedStats(evoCleaned, sp, 'videogame').effectiveDefense).toBe(
      defActive.effectiveDefense,
    );

    // Avanzi: nessuna cura quando itemKnockedOff === true, torna attivo dopo cleanPokemonAfterBattle
    const leftActive = mkMon({ heldItem: 'avanzi', currentHp: 6 });
    const leftKnocked = mkMon({ heldItem: 'avanzi', itemKnockedOff: true, currentHp: 6 });
    const eorKnocked = processEndOfRoundStatuses(leftKnocked, sp, 'videogame', {
      itemsMap: itemsById,
    });
    expect(eorKnocked.updatedPokemon.currentHp).toBe(6);
    expect(eorKnocked.updatedPokemon.heldItem).toBe('avanzi');

    const leftCleaned = cleanPokemonAfterBattle(eorKnocked.updatedPokemon);
    expect(leftCleaned.itemKnockedOff).toBeUndefined();
    expect('itemKnockedOff' in leftCleaned).toBe(false);
    const eorRestored = processEndOfRoundStatuses(leftCleaned, sp, 'videogame', {
      itemsMap: itemsById,
    });
    expect(eorRestored.updatedPokemon.currentHp).toBeGreaterThan(leftCleaned.currentHp);
    expect(leftActive.heldItem).toBe('avanzi');
  });

  it("Palla Clima sotto Sole da Ritmo d'Oricalco contro Vulneropolizza: cambia Tipo in Fire, mostra preview superefficace e attiva Vulneropolizza", () => {
    const sunPrompt = detectEntryAbilityPrompt({
      combatantRefId: 'atk-ref',
      pokemonId: 'int-mon',
      pokemonName: 'Koraidon',
      side: 'player',
      abilityId: 'ritmo-doricalco',
      currentWeather: 'none',
    });
    expect(sunPrompt).not.toBeNull();
    const sunApplied = resolveEntryAbilityApplication(sunPrompt!);
    expect(sunApplied.weather).toBe('sunny');

    const weatherBall = mkMove({
      id: 'palla-clima',
      name: 'Weather Ball',
      nameIt: 'Palla Clima',
      type: 'Normal',
      category: 'Special',
      power: 2,
    });
    expect(getEffectiveMoveType(weatherBall, sunApplied.weather)).toBe('Fire');

    const attacker = mkMon({ abilityId: 'ritmo-doricalco' });
    const attackerSp = mkSp(['Fight', 'Dragon'], 10);
    const defender = mkMon({
      heldItem: 'vulneropolizza',
      abilityId: 'gelofaccia',
      currentHp: 20,
    });
    const defenderSp = mkSp(['Grass', 'Ice'], 18);

    const preview = getMoveEffectivenessPreview(weatherBall, defender, defenderSp, typeChart, {
      weather: sunApplied.weather,
      attackerAbilityId: attacker.abilityId,
    });
    expect(preview.tag).toBe('super');
    expect(preview.modifier).toBeGreaterThan(0);

    const hit = rollDamage(
      {
        attacker,
        attackerSpecies: attackerSp,
        defender,
        defenderSpecies: defenderSp,
        move: weatherBall,
        defenseMode: 'videogame',
        weather: sunApplied.weather,
        itemsMap: itemsById,
      },
      typeChart,
      () => 0.6,
    );
    expect(hit.consumeDefenderWeaknessPolicy).toBe(true);
    expect(hit.defenderStatBoosts?.strength).toBe(1);
    expect(hit.defenderStatBoosts?.special).toBe(1);
  });
});

describe('alpha-2.4.S - Lotte Multiple 2v2 & Orde (multiBattle)', () => {
  const mkMultiMon = (
    instanceId: string,
    overrides: Partial<PokemonInstance> = {},
  ): PokemonInstance => ({
    instanceId,
    speciesId: 'test-species',
    nickname: instanceId.toUpperCase(),
    rank: 'standard',
    abilityId: 'aiutofuoco',
    nature: 'Neutro',
    attributes: {
      strength: 3,
      dexterity: 3,
      vitality: 3,
      special: 3,
      insight: 3,
    },
    socialAttributes: {
      tough: 1,
      cool: 1,
      beauty: 1,
      cute: 1,
      clever: 1,
    },
    skills: { brawl: 2, channel: 2, evasion: 2, alert: 2 },
    currentHp: 12,
    currentWill: 5,
    trainingPoints: 0,
    happiness: 3,
    loyalty: 3,
    knownMoveIds: [],
    statuses: [],
    ...overrides,
  });

  const baseBattlefield = {
    terrain: 'none' as const,
    attackerHazards: [],
    defenderHazards: [],
    attackerScreens: [],
    defenderScreens: [],
  };

  it('risolve schieramenti 1v1, 2v2, Orde (4 nemici) e fallback legacy extra*Ids', () => {
    const legacy1v1 = resolveBattleSides({
      attackerId: 'a1',
      defenderId: 'f1',
      battlefield: baseBattlefield,
    });
    expect(legacy1v1.format).toBe('1v1');
    expect(legacy1v1.allySideIds).toEqual(['a1']);
    expect(legacy1v1.foeSideIds).toEqual(['f1']);

    const legacy2v2 = resolveBattleSides({
      attackerId: 'a1',
      defenderId: 'f1',
      battlefield: {
        ...baseBattlefield,
        extraAttackerIds: ['a2', 'a1'],
        extraDefenderIds: ['f2'],
      },
    });
    expect(legacy2v2.format).toBe('2v2');
    expect(legacy2v2.allySideIds).toEqual(['a1', 'a2']);
    expect(legacy2v2.foeSideIds).toEqual(['f1', 'f2']);

    const hordeBf = syncBattlefieldSides(
      baseBattlefield,
      ['a1', 'a2'],
      ['f1', 'f2', 'f3', 'f4'],
    );
    expect(hordeBf.battleFormat).toBe('horde');
    expect(hordeBf.extraAttackerIds).toEqual(['a2']);
    expect(hordeBf.extraDefenderIds).toEqual(['f2', 'f3', 'f4']);

    const resolvedHorde = resolveBattleSides({
      attackerId: 'a1',
      defenderId: 'f1',
      battlefield: hordeBf,
    });
    expect(resolvedHorde.format).toBe('horde');
    expect(resolvedHorde.allActiveIds).toEqual([
      'a1',
      'a2',
      'f1',
      'f2',
      'f3',
      'f4',
    ]);
  });

  it('risolve bersagli allFoes, area (con Telepatia esclusa), allies e softWarning per maxTargets', () => {
    const sides = resolveBattleSides({
      attackerId: 'a1',
      defenderId: 'f1',
      battlefield: syncBattlefieldSides(
        baseBattlefield,
        ['a1', 'a2', 'a3'],
        ['f1', 'f2', 'f3', 'f4'],
      ),
    });

    const combatantsById: Record<string, PokemonInstance> = {
      a1: mkMultiMon('a1', { rank: 'rookie' }), // maxTargets = 2
      a2: mkMultiMon('a2', { abilityId: 'telepatia' }),
      a3: mkMultiMon('a3', { abilityId: 'aiutofuoco' }),
      f1: mkMultiMon('f1'),
      f2: mkMultiMon('f2'),
      f3: mkMultiMon('f3', { currentHp: 0 }), // KO
      f4: mkMultiMon('f4'),
    };

    expect(hasTelepathyAbility(combatantsById.a2)).toBe(true);
    expect(hasTelepathyAbility(combatantsById.a3)).toBe(false);

    const allFoesRes = resolveMoveTargetsForBattle({
      move: {
        id: 'heat-wave',
        name: 'Heat Wave',
        nameIt: 'Ondacalda',
        type: 'Fire',
        target: 'allFoes',
        category: 'Special',
      },
      attackerRefId: 'a1',
      attackerRank: 'rookie',
      sides,
      combatantsById,
    });
    expect(allFoesRes.targetRefIds).toEqual(['f1', 'f2', 'f4']);
    expect(allFoesRes.exceedsRankLimit).toBe(true);
    expect(allFoesRes.softWarning).toBeTruthy();

    const areaRes = resolveMoveTargetsForBattle({
      move: {
        id: 'earthquake',
        name: 'Earthquake',
        nameIt: 'Terremoto',
        type: 'Ground',
        target: 'area',
        category: 'Physical',
      },
      attackerRefId: 'a1',
      attackerRank: 'standard', // maxTargets = 3 -> 3 living foes fill all slots
      sides,
      combatantsById,
    });
    expect(areaRes.immuneAllyIds).toEqual(['a2']);
    expect(areaRes.targetRefIds).toEqual(['f1', 'f2', 'f4']);
    expect(areaRes.notesIt.some((n) => n.includes('Telepatia'))).toBe(true);

    const areaAdvancedRes = resolveMoveTargetsForBattle({
      move: {
        id: 'earthquake',
        name: 'Earthquake',
        nameIt: 'Terremoto',
        type: 'Ground',
        target: 'area',
        category: 'Physical',
      },
      attackerRefId: 'a1',
      attackerRank: 'advanced', // maxTargets = 4 -> 3 living foes + 1 remaining slot for non-Telepathy ally a3
      sides,
      combatantsById,
    });
    expect(areaAdvancedRes.immuneAllyIds).toEqual(['a2']);
    expect(areaAdvancedRes.targetRefIds).toEqual(['f1', 'f2', 'f4', 'a3']);

    const alliesRes = resolveMoveTargetsForBattle({
      move: {
        id: 'helping-hand',
        name: 'Helping Hand',
        nameIt: 'Altruismo',
        type: 'Normal',
        target: 'allies',
        category: 'Support',
      },
      attackerRefId: 'a1',
      attackerRank: 'standard',
      sides,
      combatantsById,
    });
    expect(alliesRes.targetRefIds).toEqual(['a1', 'a2', 'a3']);
  });

  it('gestisce redirezioni Sonoqui, Polverabbia (immunità Erba/Copricapo/Visiera), Parafulmine, Acquascolo e Fai da Scudo', () => {
    const sides = resolveBattleSides({
      attackerId: 'a1',
      defenderId: 'f1',
      battlefield: syncBattlefieldSides(
        baseBattlefield,
        ['a1', 'a2'],
        ['f1', 'f2'],
      ),
    });

    const grassSpecies = {
      id: 'grassy',
      dexNumber: 1,
      name: 'Grassy',
      nameIt: 'Grassy',
      types: ['Grass'] as ['Grass'],
      baseHp: 6,
      suggestedRank: 'standard' as const,
      evolutiveStage: 'First' as const,
      evolutionInfoIt: '',
      heightM: 1,
      weightKg: 10,
      attributes: {
        strength: { min: 1, max: 5 },
        dexterity: { min: 1, max: 5 },
        vitality: { min: 1, max: 5 },
        special: { min: 1, max: 5 },
        insight: { min: 1, max: 5 },
      },
      abilities: [],
      descriptionIt: '',
      learnset: [],
    };

    const combatantsById: Record<string, PokemonInstance> = {
      a1: mkMultiMon('a1', { speciesId: 'normal-sp' }),
      a2: mkMultiMon('a2', { abilityId: 'copricapo' }),
      f1: mkMultiMon('f1'),
      f2: mkMultiMon('f2'),
    };
    const speciesById = { 'grassy': grassSpecies };

    expect(isImmuneToPowderMove(combatantsById.a2, undefined)).toBe(true);
    expect(
      isImmuneToPowderMove(
        mkMultiMon('g1', { speciesId: 'grassy' }),
        grassSpecies,
      ),
    ).toBe(true);
    expect(
      isImmuneToPowderMove(
        mkMultiMon('sg1', { heldItem: 'visierafiltrante' }),
        undefined,
      ),
    ).toBe(true);

    // Sonoqui
    const followMeEffect = detectRedirectionMoveEffect(
      { id: 'follow-me', name: 'Follow Me', nameIt: 'Sonoqui' },
      'f2',
      'foe',
      2,
    );
    expect(followMeEffect?.kind).toBe('follow_me');
    const followMeRes = resolveTargetRedirection({
      moveType: 'Normal',
      attackerRefId: 'a1',
      originalTargetId: 'f1',
      sides,
      combatantsById,
      speciesById,
      activeRedirections: followMeEffect ? [followMeEffect] : [],
    });
    expect(followMeRes.redirected).toBe(true);
    expect(followMeRes.effectiveTargetId).toBe('f2');
    expect(followMeRes.reason).toBe('follow_me');

    // Polverabbia ignorata da Copricapo
    const ragePowderEffect = detectRedirectionMoveEffect(
      { id: 'rage-powder', name: 'Rage Powder', nameIt: 'Polverabbia' },
      'f2',
      'foe',
      2,
    );
    expect(ragePowderEffect?.kind).toBe('rage_powder');
    const ignoredRage = resolveTargetRedirection({
      moveType: 'Normal',
      attackerRefId: 'a2',
      originalTargetId: 'f1',
      sides,
      combatantsById,
      speciesById,
      activeRedirections: ragePowderEffect ? [ragePowderEffect] : [],
    });
    expect(ignoredRage.redirected).toBe(false);
    expect(ignoredRage.effectiveTargetId).toBe('f1');

    // Pruning fine round
    expect(
      pruneExpiredRedirections(ragePowderEffect ? [ragePowderEffect] : [], 3),
    ).toEqual([]);

    // Fai da Scudo
    const bodyguardEffect = detectRedirectionMoveEffect(
      { id: 'bodyguard', name: 'Bodyguard', nameIt: 'Fai da Scudo' },
      'f2',
      'foe',
      2,
      'f1',
    );
    expect(bodyguardEffect?.kind).toBe('bodyguard');
    const bodyguardRes = resolveTargetRedirection({
      moveType: 'Fire',
      attackerRefId: 'a1',
      originalTargetId: 'f1',
      sides,
      combatantsById,
      activeRedirections: bodyguardEffect ? [bodyguardEffect] : [],
    });
    expect(bodyguardRes.redirected).toBe(true);
    expect(bodyguardRes.effectiveTargetId).toBe('f2');
    expect(bodyguardRes.reason).toBe('bodyguard');

    // Parafulmine (Electric)
    const rodCombatants = {
      ...combatantsById,
      f2: mkMultiMon('f2', { abilityId: 'parafulmine' }),
    };
    expect(getTypeRedirectAbility(rodCombatants.f2, 'Electric')).toBe(
      'lightning-rod',
    );
    const rodRes = resolveTargetRedirection({
      moveType: 'Electric',
      attackerRefId: 'a1',
      originalTargetId: 'f1',
      sides,
      combatantsById: rodCombatants,
    });
    expect(rodRes.redirected).toBe(true);
    expect(rodRes.effectiveTargetId).toBe('f2');
    expect(rodRes.absorbsMoveForSpecialBoost).toBe(true);

    // Acquascolo (Water)
    const drainCombatants = {
      ...combatantsById,
      f2: mkMultiMon('f2', { abilityId: 'acquascolo' }),
    };
    expect(getTypeRedirectAbility(drainCombatants.f2, 'Water')).toBe(
      'storm-drain',
    );
    const drainRes = resolveTargetRedirection({
      moveType: 'Water',
      attackerRefId: 'a1',
      originalTargetId: 'f1',
      sides,
      combatantsById: drainCombatants,
    });
    expect(drainRes.redirected).toBe(true);
    expect(drainRes.effectiveTargetId).toBe('f2');
    expect(drainRes.absorbsMoveForSpecialBoost).toBe(true);
  });

  it('evaluateMultiTargetBatchPlan + aggregateMultiTargetOutcome: 1 schivata, 2 KO -> Arroganza ×2 e Will addebitato una sola volta', () => {
    const attacker = mkMultiMon('a1', {
      nickname: 'Krookodile',
      abilityId: 'arroganza',
      currentHp: 6,
    });

    const plan = evaluateMultiTargetBatchPlan({
      move: {
        id: 'rock-slide',
        name: 'Rock Slide',
        nameIt: 'Frana',
        type: 'Rock',
        target: 'allFoes',
        costsWillPoint: true,
      },
      attacker,
      targetEntries: [
        { targetRefId: 'f1', targetName: 'Foe 1' },
        { targetRefId: 'f2', targetName: 'Foe 2' },
        { targetRefId: 'f3', targetName: 'Foe 3' },
      ],
      pendingReactionsByTargetRefId: {
        f1: {
          id: 'r1',
          attackerRefId: 'a1',
          attackerName: 'Krookodile',
          defenderRefId: 'f1',
          defenderName: 'Foe 1',
          moveId: 'rock-slide',
          moveName: 'Frana',
          accuracySuccesses: 3,
          status: 'resolved',
          createdAt: 1,
          reactionChoice: 'dodge',
          reactionNegatedHit: true,
          reactionSummary: 'Foe 1 ha schivato Frana!',
        },
      },
    });

    expect(plan.negatedTargetIds).toEqual(['f1']);
    expect(plan.activeTargetIds).toEqual(['f2', 'f3']);
    const willCharges = plan.items.filter((i) => i.chargeWillPointOnce);
    expect(willCharges).toHaveLength(1);
    expect(willCharges[0].targetRefId).toBe('f1');

    const aggregated = aggregateMultiTargetOutcome({
      attacker,
      attackerMaxHp: 12,
      perTargetResults: [
        {
          targetRefId: 'f1',
          targetName: 'Foe 1',
          status: 'reaction_negated',
          damageDealt: 0,
          hpAfter: 10,
          noteIt: 'Foe 1 ha schivato Frana!',
        },
        {
          targetRefId: 'f2',
          targetName: 'Foe 2',
          status: 'active',
          damageDealt: 8,
          hpAfter: 0,
          drainHeal: 2,
          recoilDamage: 1,
        },
        {
          targetRefId: 'f3',
          targetName: 'Foe 3',
          status: 'active',
          damageDealt: 7,
          hpAfter: 0,
          drainHeal: 2,
          recoilDamage: 1,
        },
      ],
    });

    expect(aggregated.koTargetRefIds).toEqual(['f2', 'f3']);
    expect(aggregated.moxieStacks).toBe(2);
    expect(aggregated.moxieStrengthGain).toBe(2);
    expect(aggregated.totalDamageDealt).toBe(15);
    expect(aggregated.totalDrainHeal).toBe(3);
    expect(aggregated.totalRecoilDamage).toBe(2);
    expect(aggregated.logLines.some((l) => l.includes('Arroganza') && l.includes('+2 Forza'))).toBe(true);
  });

  it('detectMultiEntryAbilities: Prepotenza 2v2 popola targetRefIds escludendo gli immuni (Corpochiaro)', () => {
    const sides = resolveBattleSides({
      attackerId: 'a1',
      defenderId: 'f1',
      battlefield: syncBattlefieldSides(
        baseBattlefield,
        ['a1', 'a2'],
        ['f1', 'f2'],
      ),
    });

    const combatantsById: Record<string, PokemonInstance> = {
      a1: mkMultiMon('a1', { nickname: 'Arcanine', abilityId: 'prepotenza' }),
      a2: mkMultiMon('a2', { nickname: 'Partner', abilityId: 'aiutofuoco' }),
      f1: mkMultiMon('f1', { nickname: 'Target1', abilityId: 'statico' }),
      f2: mkMultiMon('f2', { nickname: 'Metagross', abilityId: 'corpochiaro' }),
    };

    const prompts = detectMultiEntryAbilities({
      enteringCombatants: [
        { refId: 'a1', pokemon: combatantsById.a1, side: 'ally' as 'attacker' },
      ],
      sides,
      combatantsById,
    });

    expect(prompts).toHaveLength(1);
    expect(prompts[0].effectKind).toBe('intimidate');
    expect(prompts[0].targetRefId).toBe('f1');
    expect(prompts[0].targetRefIds).toEqual(['f1']);
    expect(prompts[0].summaryIt).toContain('1 immune');
  });

  it('buildMultiKoReplacementQueue: individua 2 KO simultanei e deduplica i candidati vivi in panchina', () => {
    const sides = resolveBattleSides({
      attackerId: 'a1',
      defenderId: 'f1',
      battlefield: syncBattlefieldSides(
        baseBattlefield,
        ['a1', 'a2'],
        ['f1', 'f2'],
      ),
    });

    const combatantsById: Record<string, PokemonInstance> = {
      a1: mkMultiMon('a1', { currentHp: 0, nickname: 'AllyKO' }),
      a2: mkMultiMon('a2', { currentHp: 8 }),
      a3: mkMultiMon('a3', { currentHp: 10 }),
      a4: mkMultiMon('a4', { currentHp: 0 }), // KO bench
      f1: mkMultiMon('f1', { currentHp: 0, nickname: 'FoeKO' }),
      f2: mkMultiMon('f2', { currentHp: 5 }),
      f3: mkMultiMon('f3', { currentHp: 9 }),
    };

    const queue = buildMultiKoReplacementQueue({
      sides,
      combatantsById,
      availableBenchBySide: {
        ally: ['a2', 'a3', 'a3', 'a4'],
        foe: ['f2', 'f3', 'f3'],
      },
    });

    expect(queue).toHaveLength(2);
    expect(queue[0]).toEqual({
      side: 'ally',
      koRefId: 'a1',
      koName: 'AllyKO',
      candidateRefIds: ['a3'],
    });
    expect(queue[1]).toEqual({
      side: 'foe',
      koRefId: 'f1',
      koName: 'FoeKO',
      candidateRefIds: ['f3'],
    });
  });
});

describe('v3.0.0 Blocco 3.0-A - Rifinitura Combattimento & Raccattapalle', () => {
  const mkMon = (
    instanceId: string,
    overrides: Partial<PokemonInstance> = {},
  ): PokemonInstance => ({
    instanceId,
    speciesId: 'pikachu',
    nickname: instanceId.toUpperCase(),
    rank: 'standard',
    abilityId: 'statico',
    nature: 'Neutro',
    attributes: {
      strength: 3,
      dexterity: 4,
      vitality: 3,
      special: 3,
      insight: 2,
    },
    socialAttributes: {
      tough: 1,
      cool: 1,
      beauty: 1,
      cute: 1,
      clever: 1,
    },
    skills: { brawl: 2, channel: 2, evasion: 2, alert: 2 },
    currentHp: 10,
    currentWill: 5,
    trainingPoints: 0,
    happiness: 3,
    loyalty: 3,
    knownMoveIds: ['fulmine', 'azione'],
    statuses: [],
    ...overrides,
  });

  const pikachuSp = (pokedexData as PokemonSpecies[]).find((s) => s.id === 'pikachu')!;
  const charizardSp = (pokedexData as PokemonSpecies[]).find((s) => s.id === 'charizard')!;
  const subMove = (movesData as MoveData[]).find((m) => m.id === 'sostituto')!;
  const batonMove = (movesData as MoveData[]).find((m) => m.id === 'staffetta')!;
  const perishMove = (movesData as MoveData[]).find((m) => m.id === 'ultimocanto')!;
  const transformMove = (movesData as MoveData[]).find((m) => m.id === 'trasformazione')!;
  const soundMove = (movesData as MoveData[]).find((m) => m.id === 'granvoce') ?? {
    ...perishMove,
    id: 'granvoce',
    nameIt: 'Granvoce',
    category: 'Special' as const,
    target: 'single' as const,
    isSound: true,
  };
  const leechSeedMove = (movesData as MoveData[]).find((m) => m.id === 'parassiseme') ?? {
    id: 'parassiseme',
    name: 'Parassiseme',
    nameIt: 'Parassiseme',
    type: 'Grass' as const,
    category: 'Support' as const,
    power: 0,
    accuracyAttributes: ['special'],
    accuracySkills: ['nature'],
    target: 'single' as const,
    effectIt: 'Pianta un seme sul bersaglio.',
  };

  it('Sostituto: creazione, blocco doppio/PS bassi, assorbimento senza travaso, rottura, blocco stati e bypass suono/Intrapasso', () => {
    expect(isSubstituteMove(subMove)).toBe(true);
    expect(isSubstituteMove(batonMove)).toBe(false);

    const p = mkMon('subber', { currentHp: 8 });
    const created = createSubstituteForPokemon(p, 8);
    expect(created.ok).toBe(true);
    expect(created.hpSpent).toBe(2);
    expect(created.substituteHp).toBe(2);
    expect(created.updatedPokemon.currentHp).toBe(6);
    expect(created.updatedPokemon.substituteHp).toBe(2);

    // Non si può creare un secondo Sostituto se già attivo
    const duplicate = createSubstituteForPokemon(created.updatedPokemon, 8);
    expect(duplicate.ok).toBe(false);

    // Fallisce se PS <= 2 (non manda mai a 0 PS)
    const lowHp = createSubstituteForPokemon(mkMon('low', { currentHp: 2 }), 8);
    expect(lowHp.ok).toBe(false);
    expect(lowHp.updatedPokemon.currentHp).toBe(2);

    // Assorbimento parziale
    const hit1 = absorbDamageWithSubstitute(created.updatedPokemon, 1);
    expect(hit1.absorbedBySubstitute).toBe(true);
    expect(hit1.substituteBroken).toBe(false);
    expect(hit1.remainingSubstituteHp).toBe(1);
    expect(hit1.damageToRealPokemon).toBe(0);

    // Rottura senza travaso al Pokémon reale (anche via applyDamageToPokemon)
    const lethalSub = applyDamageToPokemon(
      hit1.updatedDefender,
      pikachuSp,
      99,
      'videogame',
    );
    expect(lethalSub.absorbedBySubstitute).toBe(true);
    expect(lethalSub.substituteBroken).toBe(true);
    expect(lethalSub.actualDamage).toBe(0);
    expect(lethalSub.fainted).toBe(false);
    expect(lethalSub.updatedPokemon.currentHp).toBe(6);
    expect(lethalSub.updatedPokemon.substituteHp).toBeUndefined();
    expect(lethalSub.focusSashTriggered).toBeUndefined();

    // Bypass con mossa sonora e Intrapasso
    expect(doesMoveBypassSubstitute(soundMove, mkMon('norm'))).toBe(true);
    expect(
      doesMoveBypassSubstitute(
        leechSeedMove,
        mkMon('ghost', { abilityId: 'intrapasso' }),
      ),
    ).toBe(true);
    expect(doesMoveBypassSubstitute(leechSeedMove, mkMon('norm'))).toBe(false);

    // resolvePostMoveEffects: createsSubstitute e blockedBySubstitute
    const subPost = resolvePostMoveEffects({
      move: subMove,
      damageDealt: 0,
      attacker: p,
    });
    expect(subPost.createsSubstitute).toBe(true);

    const blockedSeed = resolvePostMoveEffects({
      move: leechSeedMove,
      damageDealt: 0,
      attacker: mkMon('bulba'),
      defender: created.updatedPokemon,
      defenderTypes: ['Electric'],
    });
    expect(blockedSeed.blockedBySubstitute).toBe(true);
    expect(blockedSeed.applyLeechSeedToDefender).toBeUndefined();
  });

  it('Staffetta: trasferisce solo incrementi positivi di attributi (senza debuff né volatili) e imposta isBatonPass', () => {
    expect(isBatonPassMove(batonMove)).toBe(true);
    const outgoing = mkMon('eevee', {
      substituteHp: 2,
      isSeeded: true,
      perishSongRounds: 2,
    });
    const payload = extractBatonPassPayload(
      outgoing,
      { strength: 2, dexterity: 1, defense: -2 },
      {
        strength: { buff: 2, debuff: -1 },
        dexterity: { buff: 1, debuff: 0 },
        defense: { buff: 0, debuff: -2 },
      },
    );
    expect(payload.substituteHp).toBeUndefined();
    expect(payload.isSeeded).toBeUndefined();
    expect(payload.perishSongRounds).toBeUndefined();
    expect(payload.statModifiers).toEqual({ strength: 2, dexterity: 1 });
    expect(payload.modifierChannels).toEqual({
      strength: { buff: 2, debuff: 0 },
      dexterity: { buff: 1, debuff: 0 },
    });

    const incoming = mkMon('jolteon');
    const applied = applyBatonPassPayload(incoming, payload);
    expect(applied.updatedPokemon.substituteHp).toBeUndefined();
    expect(applied.updatedPokemon.isSeeded).toBeUndefined();
    expect(applied.updatedPokemon.perishSongRounds).toBeUndefined();
    expect(applied.nextModifiers).toEqual({ strength: 2, dexterity: 1 });
    expect(applied.nextModifierChannels?.strength).toEqual({ buff: 2, debuff: 0 });
    expect(applied.nextModifierChannels?.defense).toBeUndefined();
    expect(applied.logNotesIt.length).toBeGreaterThan(0);

    const batonPost = resolvePostMoveEffects({
      move: batonMove,
      damageDealt: 0,
      attacker: outgoing,
    });
    expect(batonPost.isBatonPass).toBe(true);
    expect(batonPost.triggersPivotSwitch).toBe(true);
    expect(batonPost.passesStatBoosts).toBe(true);
    expect(batonPost.preservesInitiativeAndActions).toBe(true);
  });

  it('Ultimocanto: applica countdown 3, rispetta Antisuono, scala 3 -> 2 -> 1 -> 0 KO e si azzera al cambio', () => {
    expect(isPerishSongMove(perishMove)).toBe(true);

    const perishPost = resolvePostMoveEffects({
      move: perishMove,
      damageDealt: 0,
      attacker: mkMon('lapras'),
    });
    expect(perishPost.triggersPerishSong).toBe(true);

    const immuneMon = mkMon('exploud', { abilityId: 'antisuono' });
    const immuneRes = applyPerishSongToCombatant(immuneMon);
    expect(immuneRes.applied).toBe(false);
    expect(immuneRes.immuneReasonIt).toBe('Antisuono');

    const target = mkMon('singer', { currentHp: 9 });
    const applied = applyPerishSongToCombatant(target);
    expect(applied.applied).toBe(true);
    expect(applied.updatedPokemon.perishSongRounds).toBe(3);

    const r1 = processEndOfRoundStatuses(applied.updatedPokemon, pikachuSp, 'videogame');
    expect(r1.updatedPokemon.perishSongRounds).toBe(2);
    expect(r1.perishSongFainted).toBeUndefined();
    expect(r1.events.some((e) => e.includes('mancano 2 round'))).toBe(true);

    // Cambio normale azzera Ultimocanto
    const switchedOut = clearSwitchResetVolatiles(r1.updatedPokemon);
    expect(switchedOut.perishSongRounds).toBeUndefined();

    const r2 = processEndOfRoundStatuses(r1.updatedPokemon, pikachuSp, 'videogame');
    expect(r2.updatedPokemon.perishSongRounds).toBe(1);
    const r3 = processEndOfRoundStatuses(r2.updatedPokemon, pikachuSp, 'videogame');
    expect(r3.perishSongFainted).toBe(true);
    expect(r3.updatedPokemon.perishSongRounds).toBeUndefined();
    expect(r3.updatedPokemon.currentHp).toBe(0);
  });

  it('Trasformazione & Sosia: copia specie/mosse/tipi preservando PS originali, blocca su Sostituto e ripristina al cambio/fine lotta', () => {
    expect(isTransformMove(transformMove)).toBe(true);

    const post = resolvePostMoveEffects({
      move: transformMove,
      damageDealt: 0,
      attacker: mkMon('ditto', { knownMoveIds: ['trasformazione'] }),
    });
    expect(post.triggersTransform).toBe(true);

    const ditto = mkMon('ditto', {
      speciesId: 'ditto',
      abilityId: 'sosia',
      currentHp: 5,
      knownMoveIds: ['trasformazione'],
      attributes: {
        strength: 2,
        dexterity: 2,
        vitality: 2,
        special: 2,
        insight: 2,
      },
    });
    const charizard = mkMon('zard', {
      speciesId: 'charizard',
      abilityId: 'aiutofuoco',
      knownMoveIds: ['lanciafiamme', 'volo'],
      attributes: {
        strength: 4,
        dexterity: 4,
        vitality: 4,
        special: 5,
        insight: 3,
      },
    });

    // Rifiuta se il bersaglio ha Sostituto
    const blocked = applyTransformToPokemon({
      actor: ditto,
      target: { ...charizard, substituteHp: 2 },
      targetSpecies: charizardSp,
    });
    expect(blocked.ok).toBe(false);

    // Sosia entry ability prompt
    const imposterPrompt = detectEntryAbilityPrompt({
      combatantRefId: 'ditto-1',
      pokemonId: 'ditto',
      pokemonName: 'Ditto',
      side: 'player',
      abilityId: 'sosia',
      opponentRefId: 'zard-1',
    });
    expect(imposterPrompt?.effectKind).toBe('imposter');
    expect(imposterPrompt?.targetRefId).toBe('zard-1');

    expect(
      detectEntryAbilityPrompt({
        combatantRefId: 'ditto-1',
        pokemonId: 'ditto',
        pokemonName: 'Ditto',
        side: 'player',
        abilityId: 'sosia',
        opponentHasSubstitute: true,
      }),
    ).toBeNull();

    // Trasformazione valida
    const okRes = applyTransformToPokemon({
      actor: ditto,
      target: charizard,
      targetSpecies: charizardSp,
      targetModifiers: { special: 2 },
    });
    expect(okRes.ok).toBe(true);
    expect(okRes.updatedActor.speciesId).toBe('ditto');
    expect(okRes.updatedActor.transformedState?.copiedSpeciesId).toBe('charizard');
    expect(okRes.updatedActor.currentHp).toBe(5);
    expect(okRes.updatedActor.attributes.vitality).toBe(4);
    expect(okRes.updatedActor.transformedState?.originalAttributes.vitality).toBe(2);
    expect(okRes.updatedActor.attributes.special).toBe(5);
    expect(okRes.updatedActor.knownMoveIds).toContain('lanciafiamme');
    expect(okRes.updatedActor.knownMoveIds).toContain('trasformazione');
    expect(okRes.updatedActor.transformedState?.copiedTypes).toEqual(charizardSp.types);
    expect(okRes.copiedModifiers).toEqual({ special: 2 });

    // Ripristino esplicito
    const reverted = revertTransformOnPokemon(okRes.updatedActor);
    expect(reverted.speciesId).toBe('ditto');
    expect(reverted.knownMoveIds).toEqual(['trasformazione']);
    expect(reverted.transformedState).toBeUndefined();
    expect(reverted.volatileAbilityId).toBeUndefined();
    expect(reverted.currentHp).toBe(5);

    // Ripristino automatico in cleanPokemonAfterBattle
    const cleaned = cleanPokemonAfterBattle({
      ...okRes.updatedActor,
      substituteHp: 2,
      perishSongRounds: 1,
    });
    expect(cleaned.speciesId).toBe('ditto');
    expect(cleaned.transformedState).toBeUndefined();
    expect(cleaned.substituteHp).toBeUndefined();
    expect(cleaned.perishSongRounds).toBeUndefined();
  });

  it('Raccattapalle (Corebook 3.0): recupera Poké Ball distrutte senza limite 1/lotta né blocco strumento ed espone ball post-lotta per Rango', () => {
    const yamper = mkMon('yamper', {
      abilityId: 'raccattapalle',
      rank: 'standard',
      currentHp: 8,
    });

    // Nessun trigger se la cattura riesce
    expect(
      resolveBallFetchRecovery({
        captureSucceeded: true,
        thrownBallId: 'ultra-ball',
        activeAllies: [{ refId: 'y1', pokemon: yamper }],
      }).triggered,
    ).toBe(false);

    // Nessun trigger se la Ball fallita NON è stata distrutta (ballDestroyed: false)
    expect(
      resolveBallFetchRecovery({
        captureSucceeded: false,
        ballDestroyed: false,
        thrownBallId: 'ultra-ball',
        activeAllies: [{ refId: 'y1', pokemon: yamper }],
      }).triggered,
    ).toBe(false);

    // Primo fallimento critico (ball distrutta) -> recupera ed espone ball post-lotta di Rango Standard
    const first = resolveBallFetchRecovery({
      captureSucceeded: false,
      ballDestroyed: true,
      thrownBallId: 'ultra-ball',
      activeAllies: [{ refId: 'y1', pokemon: yamper }],
    });
    expect(first.triggered).toBe(true);
    expect(first.allyRefId).toBe('y1');
    expect(first.recoveredBallId).toBe('ultra-ball');
    expect(first.nextTriggeredRefIds).toEqual(['y1']);
    expect(first.postBattleBallId).toBe('great-ball');
    expect(first.postBattleBallRank).toBe('standard');

    // Secondo fallimento critico nella stessa lotta -> scatta comunque (nessun limite 1/lotta)
    const second = resolveBallFetchRecovery({
      captureSucceeded: false,
      ballDestroyed: true,
      thrownBallId: 'great-ball',
      activeAllies: [{ refId: 'y1', pokemon: yamper }],
      alreadyTriggeredRefIds: first.nextTriggeredRefIds,
    });
    expect(second.triggered).toBe(true);
    expect(second.recoveredBallId).toBe('great-ball');

    // Scatta anche se il Pokémon tiene già uno strumento attivo
    const holding = mkMon('yamper2', {
      abilityId: 'ball-fetch',
      heldItem: 'avanzi',
      rank: 'ace',
      currentHp: 8,
    });
    const third = resolveBallFetchRecovery({
      captureSucceeded: false,
      ballDestroyed: true,
      thrownBallId: 'poke-ball',
      activeAllies: [{ refId: 'y2', pokemon: holding }],
    });
    expect(third.triggered).toBe(true);
    expect(third.postBattleBallId).toBe('ultra-ball');
  });
});

describe('v3.0.0 Blocco 3.0-B - Campagna Fuori Lotta, Pokédex, Uova & Gare Pokémon', () => {
  const sampleSpecies =
    speciesMap['pikachu'] ??
    Object.values(speciesMap)[0];

  const makeTestMon = (
    id: string,
    overrides: Partial<PokemonInstance> = {},
  ): PokemonInstance => ({
    instanceId: id,
    speciesId: sampleSpecies.id,
    nickname: `Mon-${id}`,
    rank: 'rookie',
    abilityId: sampleSpecies.abilities[0] ?? 'static',
    nature: 'Audace',
    attributes: {
      strength: 2,
      dexterity: 2,
      vitality: 2,
      special: 2,
      insight: 2,
    },
    socialAttributes: {
      tough: 2,
      cool: 3,
      beauty: 2,
      cute: 2,
      clever: 1,
    },
    skills: {
      perform: 2,
    },
    currentHp: 6,
    currentWill: 4,
    lethalDamage: 0,
    trainingPoints: 0,
    happiness: 2,
    loyalty: 2,
    knownMoveIds: ['tackle'],
    statuses: [],
    ...overrides,
  });

  it('gestisce Pokédex (visti/catturati/sync/statistiche), Medaglie/Fiocchi senza duplicati e promozione Rango', () => {
    let dex = markSpeciesSeen(undefined, ['bulbasaur', 'pikachu', 'pikachu']);
    expect(dex.seenSpeciesIds).toEqual(['bulbasaur', 'pikachu']);
    expect(dex.caughtSpeciesIds).toEqual([]);

    dex = markSpeciesCaught(dex, ['pikachu', 'charmander']);
    expect(dex.caughtSpeciesIds).toEqual(['pikachu', 'charmander']);
    expect(dex.seenSpeciesIds).toEqual(['bulbasaur', 'pikachu', 'charmander']);

    const team = [
      makeTestMon('p1', { speciesId: 'squirtle' }),
      makeTestMon('p2', { speciesId: 'pidgey' }),
    ];
    const box = [
      makeTestMon('b1', { speciesId: 'caterpie' }),
      makeTestMon('b2', { speciesId: 'rattata' }),
    ];
    dex = syncPokedexFromRoster(dex, team, box);
    expect(dex.caughtSpeciesIds).toHaveLength(6);

    const stats = getPokedexCompletionStats(dex, 10);
    expect(stats.caughtCount).toBe(6);
    expect(stats.seenCount).toBe(7);
    expect(stats.caughtPercent).toBe(60);
    expect(stats.seenPercent).toBe(70);

    let trainer = normalizeTrainer({
      name: 'Ash',
      rank: 'rookie',
      badges: 0,
      badgeList: [],
      pokedex: dex,
    });
    const badge1 = awardTrainerBadge(trainer, 'Medaglia Sasso');
    expect(badge1.added).toBe(true);
    expect(badge1.totalBadges).toBe(1);
    const badgeDup = awardTrainerBadge(badge1.trainer, 'medaglia sasso');
    expect(badgeDup.added).toBe(false);
    expect(badgeDup.totalBadges).toBe(1);
    trainer = badge1.trainer;

    const rib1 = awardTrainerRibbon(trainer, 'Fiocco Grazia');
    expect(rib1.added).toBe(true);
    expect(rib1.totalRibbons).toBe(1);
    const ribDup = awardTrainerRibbon(rib1.trainer, 'FIOCCO GRAZIA');
    expect(ribDup.added).toBe(false);
    trainer = rib1.trainer;

    const promoOk = evaluateTrainerRankPromotion(trainer, team, box);
    expect(promoOk.canPromote).toBe(true);
    expect(promoOk.nextRank).toBe('standard');
    expect(promoOk.badgeCount).toBe(1);
    expect(promoOk.ribbonCount).toBe(1);
    expect(promoOk.caughtCount).toBe(6);

    const promoBlocked = evaluateTrainerRankPromotion(
      normalizeTrainer({ name: 'Novizio', rank: 'rookie', badges: 0 }),
      [],
    );
    expect(promoBlocked.canPromote).toBe(false);
    expect(promoBlocked.nextRank).toBe('standard');
  });

  it('gestisce Prove Estese di Gruppo (successo al target, fallimento oltre maxRounds, chiusura manuale)', () => {
    let check = createExtendedCheck({
      title: 'Attraversare il canyon',
      targetSuccesses: 5,
      maxRounds: 2,
      now: 1000,
    });
    expect(check.status).toBe('active');

    check = addExtendedCheckContribution(check, {
      playerId: 'u1',
      playerName: 'Marco',
      actorName: 'Eevee',
      successes: 3,
      diceRolled: 5,
    });
    expect(check.currentSuccesses).toBe(3);
    expect(check.status).toBe('active');

    check = addExtendedCheckContribution(check, {
      playerId: 'u2',
      playerName: 'Giulia',
      actorName: 'Squirtle',
      successes: 2,
      diceRolled: 4,
    });
    expect(check.currentSuccesses).toBe(5);
    expect(check.status).toBe('succeeded');
    expect(check.closedAt).toBeDefined();

    let failing = createExtendedCheck({
      title: 'Disinnescare trappola',
      targetSuccesses: 6,
      maxRounds: 1,
      now: 2000,
    });
    failing = advanceExtendedCheckRound(failing, 2500);
    expect(failing.status).toBe('failed');
    expect(failing.closedAt).toBe(2500);

    const manualClose = closeExtendedCheck(
      createExtendedCheck({ title: 'Test', targetSuccesses: 4 }),
      'succeeded',
      3000,
    );
    expect(manualClose.status).toBe('succeeded');
    expect(manualClose.closedAt).toBe(3000);
  });

  it('esegue Tick Nuovo Giorno manuale rispettando spunte disattivate e attivate, uova e abilità giornaliere', () => {
    const egg = createPokemonEgg({
      id: 'egg-1',
      speciesId: sampleSpecies.id,
      label: 'Uovo Misterioso',
      totalDays: 2,
      now: 100,
    });
    const baseTrainer = normalizeTrainer({
      name: 'Brock',
      currentHp: 2,
      currentWill: 1,
      megaCharges: 3,
      money: 500,
      inventory: { 'cibo-pokemon': 2 },
      eggs: [egg],
    });
    const honeyMon = makeTestMon('h1', {
      abilityId: 'mielincetta',
      currentHp: 2,
      lethalDamage: 2,
      lethalDamageStabilized: true,
      trainingPoints: 0,
    });
    const regenMon = makeTestMon('r1', {
      abilityId: 'rigenergia',
      currentHp: 2,
      lethalDamage: 1,
    });
    const pickupMon = makeTestMon('pk1', {
      abilityId: 'raccolta',
      currentHp: 5,
    });

    // Tutte le spunte disattivate -> nessun effetto
    const noOp = executeManualNewDayTick({
      trainer: baseTrainer,
      team: [honeyMon, regenMon, pickupMon],
      daycareIds: [honeyMon.instanceId],
      speciesMap,
      options: {
        days: 2,
        applyLongRest: false,
        rechargeKeyStone: false,
        advanceDaycare: false,
        healLethalDamage: false,
        consumeRations: false,
        advanceEggs: false,
        triggerHoneyGather: false,
        triggerRegenerator: false,
        triggerPickup: false,
      },
      rng: () => 0.1,
    });
    expect(noOp.trainer.currentHp).toBe(2);
    expect(noOp.trainer.megaCharges).toBe(3);
    expect(noOp.trainer.money).toBe(500);
    expect(noOp.trainer.inventory?.['cibo-pokemon']).toBe(2);
    expect(noOp.trainer.eggs?.[0].daysRemaining).toBe(2);
    expect(noOp.team[0].trainingPoints).toBe(0);
    expect(noOp.team[0].lethalDamage).toBe(2);
    expect(noOp.team[1].currentHp).toBe(2);
    expect(noOp.report.pickupFinds).toHaveLength(0);

    // Tutte le spunte attive per 2 giorni
    const tick = executeManualNewDayTick({
      trainer: baseTrainer,
      team: [honeyMon, regenMon, pickupMon],
      daycareIds: [honeyMon.instanceId],
      speciesMap,
      options: { ...DEFAULT_MANUAL_NEW_DAY_OPTIONS, days: 2 },
      rng: () => 0.1,
    });
    expect(tick.trainer.megaCharges).toBe(10);
    expect(tick.trainer.money).toBe(500 + 400); // Mielincetta: +200 * 2
    expect(tick.trainer.inventory?.['cibo-pokemon'] ?? 0).toBe(0);
    expect(tick.report.rationsConsumed).toBe(2);
    expect(tick.report.readyToHatchEggIds).toContain('egg-1');
    expect(tick.report.daycarePaByPokemonId['h1']).toBe(2); // rng=0.1 => 1d6=1 per giorno => 2 PA
    expect(tick.team[0].lethalDamage).toBe(0);
    expect(tick.report.pickupFinds.length).toBeGreaterThan(0);

    // Rigenergia standalone senza riposo lungo
    const abOnly = resolveOutOfCombatDailyAbilities({
      team: [regenMon],
      speciesMap,
      days: 1,
      triggerHoneyGather: false,
      triggerRegenerator: true,
      triggerPickup: false,
    });
    expect(abOnly.updatedTeam[0].currentHp).toBe(6);

    // Avanzamento uova + schiusa
    const eggAdv = advanceEggsByDays([egg], 2);
    expect(eggAdv.newlyReadyEggIds).toEqual(['egg-1']);
    const hatched = buildHatchedPokemonFromEgg(eggAdv.updatedEggs[0], sampleSpecies, {
      nickname: 'Sparky',
    });
    expect(hatched.rank).toBe('starter');
    expect(hatched.nickname).toBe('Sparky');
    expect(hatched.isWild).toBe(false);
  });

  it('gestisce Centro Pokémon 1-clic, prova Medicina e Crafting rapido con override Master', () => {
    const hurtMon = makeTestMon('hurt', {
      currentHp: 1,
      currentWill: 0,
      lethalDamage: 2,
      statuses: [{ id: 'poison', roundsElapsed: 1, treatmentSuccesses: 0 }],
    });
    const trainer = normalizeTrainer({
      name: 'Joy',
      insight: 3,
      skills: { medicine: 2 },
      money: 200,
      megaCharges: 4,
      inventory: { baccarancia: 1 },
    });

    const center = applyPokemonCenterHeal({
      trainer,
      team: [hurtMon],
      speciesMap,
      includePcBox: false,
      rechargeKeyStone: true,
    });
    expect(center.healedCount).toBe(1);
    expect(center.trainer.megaCharges).toBe(10);
    expect(center.team[0].lethalDamage).toBe(0);
    expect(center.team[0].statuses).toEqual([]);

    const medCheck = evaluateMedicineCheck({
      trainer,
      bonusDice: 1,
      difficulty: 2,
      rng: () => 0.9, // sempre 6 => successo
    });
    expect(medCheck.succeeded).toBe(true);

    const medLethal = applyMedicineTreatment({
      targetPokemon: hurtMon,
      targetMaxHp: 10,
      successes: 2,
      mode: 'lethal',
    });
    expect(medLethal.ok).toBe(true);
    expect(medLethal.updatedPokemon.lethalDamage).toBe(0);

    const medStatus = applyMedicineTreatment({
      targetPokemon: hurtMon,
      targetMaxHp: 10,
      successes: 1,
      mode: 'status',
    });
    expect(medStatus.ok).toBe(true);
    expect(medStatus.updatedPokemon.statuses).toEqual([]);

    expect(CRAFTING_RECIPES.length).toBeGreaterThanOrEqual(3);
    expect(canCraftRecipe(trainer.inventory, trainer.money, 'craft-pozione').ok).toBe(true);
    const crafted = executeCraftingRecipe({
      trainer,
      recipeId: 'craft-pozione',
      craftingSuccesses: 1,
    });
    expect(crafted.ok).toBe(true);
    expect(crafted.trainer.money).toBe(50);
    expect(crafted.trainer.inventory?.['pozione']).toBe(1);
    expect(crafted.trainer.inventory?.['baccarancia'] ?? 0).toBe(0);

    // Override Master bypassa risorse mancanti
    const overrideCraft = executeCraftingRecipe({
      trainer: normalizeTrainer({ name: 'Povero', money: 0, inventory: {} }),
      recipeId: 'craft-poke-ball',
      craftingSuccesses: 0,
      allowMasterOverride: true,
    });
    expect(overrideCraft.ok).toBe(true);
    expect(overrideCraft.trainer.inventory?.['poke-ball']).toBe(1);
  });

  it('gestisce Gare Pokémon (Introduzione, Esibizione, repeatPenalty, crowdHype 5->bonus+reset, Jam e Fiocco)', () => {
    expect(Object.keys(CONTEST_CATEGORIES_META)).toEqual([
      'cool',
      'beauty',
      'cute',
      'clever',
      'tough',
    ]);
    expect(getMoveContestCategory({ type: 'Electric', category: 'Special' })).toBe('cool');

    let contest = createContestState({
      id: 'c1',
      title: 'Coppa Smeraldo',
      category: 'cool',
      rank: 'rookie',
      maxRounds: 2,
      participants: [
        {
          id: 'p1',
          refId: 'ref-1',
          name: 'Pikachu',
          speciesId: 'pikachu',
          ownerName: 'Ash',
          socialStats: { tough: 2, cool: 3, beauty: 2, cute: 2, clever: 2 },
          performSkill: 2,
        },
        {
          id: 'p2',
          refId: 'ref-2',
          name: 'Eevee',
          speciesId: 'eevee',
          ownerName: 'Gary',
          socialStats: { tough: 2, cool: 2, beauty: 3, cute: 3, clever: 2 },
          performSkill: 1,
        },
      ],
      now: 100,
    });

    const i1 = rollContestIntroduction(contest, 'p1', {
      advancePhaseWhenAllDone: true,
      rng: () => 0.9,
    });
    contest = i1.contest;
    expect(i1.introScore).toBe(5);
    expect(contest.phase).toBe('introduction');

    const i2 = rollContestIntroduction(contest, 'p2', {
      advancePhaseWhenAllDone: true,
      rng: () => 0.1,
    });
    contest = i2.contest;
    expect(contest.phase).toBe('appeal');

    const coolMove = {
      id: 'thunderbolt',
      name: 'Thunderbolt',
      nameIt: 'Fulmine',
      type: 'Electric' as const,
      category: 'Special' as const,
    };

    // Imposta crowdHype a 4 per verificare bonus applauso al raggiungimento di 5 + reset a 0
    contest = { ...contest, crowdHype: 4 };
    const a1 = rollContestAppeal(contest, {
      participantId: 'p1',
      move: coolMove,
      applyJamToParticipantId: 'p2',
      rng: () => 0.9,
    });
    contest = a1.contest;
    expect(a1.entry.crowdBonus).toBe(2);
    expect(a1.entry.hypeAfter).toBe(0);
    expect(contest.crowdHype).toBe(0);
    expect(contest.participants.find((p) => p.id === 'p2')?.isJammed).toBe(true);

    // Mossa ripetuta su p1 al turno successivo
    const a2 = rollContestAppeal(contest, {
      participantId: 'p2',
      move: { id: 'tackle', name: 'Tackle', nameIt: 'Azione', type: 'Normal', category: 'Physical' },
      rng: () => 0.1,
    });
    contest = a2.contest;
    expect(contest.currentRound).toBe(2);
    expect(contest.participants.find((p) => p.id === 'p2')?.isJammed).toBe(false);

    const a3 = rollContestAppeal(contest, {
      participantId: 'p1',
      move: coolMove,
      rng: () => 0.9,
    });
    contest = a3.contest;
    expect(a3.entry.repeatPenalty).toBe(true);

    const a4 = rollContestAppeal(contest, {
      participantId: 'p2',
      move: coolMove,
      rng: () => 0.1,
    });
    contest = a4.contest;
    expect(a4.finished).toBe(true);
    expect(contest.phase).toBe('results');
    expect(contest.winnerParticipantId).toBe('p1');
    expect(contest.awardedRibbonName).toBe(
      buildContestRibbonName('Coppa Smeraldo', 'cool', 'rookie'),
    );

    const standings = computeContestStandings(contest);
    expect(standings[0].id).toBe('p1');
    expect(standings[0].totalScore).toBeGreaterThan(standings[1].totalScore);
  });
});

describe('Blocco 3.1-A: fix evoluzioni cross-linea e nomi selvatici puliti', () => {
  it('Bunnelby evolve solo in Diggersby (mai Fletchinder) e non include Mega o linee successive', () => {
    const bunnelbyCands = findEvolutionCandidates(speciesMap.bunnelby, pokedex);
    expect(bunnelbyCands.map((c) => c.id)).toEqual(['diggersby']);

    const fletchlingCands = findEvolutionCandidates(speciesMap.fletchling, pokedex);
    expect(fletchlingCands.map((c) => c.id)).toEqual(['fletchinder']);

    const rattataCands = findEvolutionCandidates(speciesMap.rattata, pokedex);
    expect(rattataCands.some((c) => c.id === 'fearow')).toBe(false);
    expect(rattataCands.some((c) => c.id === 'raticate')).toBe(true);

    const ekansCands = findEvolutionCandidates(speciesMap.ekans, pokedex);
    expect(ekansCands.map((c) => c.id)).toEqual(['arbok']);

    const pikaCands = findEvolutionCandidates(speciesMap.pikachu, pokedex);
    expect(pikaCands.some((c) => c.id.startsWith('mega-'))).toBe(false);
    expect(pikaCands.some((c) => c.id === 'sandslash')).toBe(false);

    const rhydonCands = findEvolutionCandidates(speciesMap.rhydon, pokedex);
    expect(rhydonCands.map((c) => c.id)).toEqual(['rhyperior']);
  });

  it('generateWildPokemon usa il nome pulito della specie senza "Selvatico" e stripWildNicknameSuffix pulisce i legacy', () => {
    const wild = generateWildPokemon(speciesMap.pikachu, 'starter', movesMap, {
      defenseMode: 'videogame',
    });
    expect(wild.nickname).toBe('Pikachu');
    expect(wild.nickname.toLowerCase()).not.toContain('selvatico');

    expect(stripWildNicknameSuffix('Pikachu Selvatico')).toBe('Pikachu');
    expect(stripWildNicknameSuffix('Pidgey (Selvatico)')).toBe('Pidgey');
    expect(stripWildNicknameSuffix('Eevee')).toBe('Eevee');
  });

  it('canUserRespondToPendingReaction applica correttamente i permessi in Locale e Live', () => {
    const wildPrompt = {
      id: 'rx-wild',
      attackerRefId: 'player:p1:mon1',
      attackerName: 'Pikachu',
      defenderRefId: 'wild:w1',
      defenderOwnerId: 'wild',
      defenderName: 'Rattata',
      moveId: 'thunderbolt',
      moveName: 'Fulmine',
      accuracySuccesses: 2,
      status: 'pending' as const,
      createdAt: 1,
    };

    // Live: Giocatore attacca Selvatico -> Giocatore NON può rispondere, Master SÌ
    expect(
      canUserRespondToPendingReaction({
        prompt: wildPrompt,
        isLive: true,
        isMaster: false,
        localPlayerId: 'p1',
      }),
    ).toEqual({
      canRespond: false,
      isPrimaryResponder: false,
      isMasterOverride: false,
      waitingForLabel: 'Master',
    });

    expect(
      canUserRespondToPendingReaction({
        prompt: wildPrompt,
        isLive: true,
        isMaster: true,
        localPlayerId: 'master-1',
      }),
    ).toEqual({
      canRespond: true,
      isPrimaryResponder: true,
      isMasterOverride: false,
      waitingForLabel: 'Master',
    });

    // Live: Selvatico attacca Giocatore A -> A primario, B bloccato, Master override
    const playerPrompt = {
      id: 'rx-player',
      attackerRefId: 'wild:w1',
      attackerName: 'Rattata',
      defenderRefId: 'player:pA:monA',
      defenderOwnerId: 'pA',
      defenderName: 'Bulbasaur',
      moveId: 'tackle',
      moveName: 'Azione',
      accuracySuccesses: 1,
      status: 'pending' as const,
      createdAt: 2,
    };

    expect(
      canUserRespondToPendingReaction({
        prompt: playerPrompt,
        isLive: true,
        isMaster: false,
        localPlayerId: 'pA',
        defenderOwnerName: 'Alice',
      }),
    ).toEqual({
      canRespond: true,
      isPrimaryResponder: true,
      isMasterOverride: false,
      waitingForLabel: '',
    });

    expect(
      canUserRespondToPendingReaction({
        prompt: playerPrompt,
        isLive: true,
        isMaster: false,
        localPlayerId: 'pB',
        defenderOwnerName: 'Alice',
      }),
    ).toEqual({
      canRespond: false,
      isPrimaryResponder: false,
      isMasterOverride: false,
      waitingForLabel: 'Alice',
    });

    expect(
      canUserRespondToPendingReaction({
        prompt: playerPrompt,
        isLive: true,
        isMaster: true,
        localPlayerId: 'master-1',
        defenderOwnerName: 'Alice',
      }),
    ).toEqual({
      canRespond: true,
      isPrimaryResponder: false,
      isMasterOverride: true,
      waitingForLabel: 'Alice',
    });

    // Modalità locale -> sempre abilitato
    expect(
      canUserRespondToPendingReaction({
        prompt: wildPrompt,
        isLive: false,
        isMaster: false,
        localPlayerId: null,
      }).canRespond,
    ).toBe(true);

    // Reazione già risolta -> mai abilitato
    expect(
      canUserRespondToPendingReaction({
        prompt: { ...playerPrompt, status: 'resolved' },
        isLive: false,
        isMaster: true,
        localPlayerId: 'pA',
      }).canRespond,
    ).toBe(false);
  });

  it('resolveArenaTurnBannerState risolve correttamente tutte le fasi chiave della Regia Turno', () => {
    const emptyTracker = createDefaultTurnTracker(1);

    // 1. initiative_needed (Master vs Giocatore)
    const initMaster = resolveArenaTurnBannerState({
      combatantCount: 2,
      turnTracker: emptyTracker,
      isLive: true,
      isMaster: true,
    });
    expect(initMaster.phase).toBe('initiative_needed');
    expect(initMaster.actionRequiredByMe).toBe(true);

    const initPlayer = resolveArenaTurnBannerState({
      combatantCount: 2,
      turnTracker: emptyTracker,
      isLive: true,
      isMaster: false,
      localPlayerId: 'pA',
    });
    expect(initPlayer.phase).toBe('initiative_needed');
    expect(initPlayer.actionRequiredByMe).toBe(false);

    // 2. reaction_pending visto da attaccante vs difensore vs Master
    const activeTracker = {
      active: true,
      freeplayPaused: false,
      round: 1,
      activeTurnRefId: 'player:pA:monA',
      entries: [
        {
          refId: 'player:pA:monA',
          ownerId: 'pA',
          displayName: 'Pikachu',
          side: 'players' as const,
          baseInitiative: 5,
          initiativeDie: 4,
          initiativeTotal: 9,
          actionsUsed: 1,
          turnCompleted: false,
          delayed: false,
        },
      ],
    };

    const rxToB = {
      id: 'rx-1',
      attackerRefId: 'player:pA:monA',
      attackerName: 'Pikachu',
      defenderRefId: 'player:pB:monB',
      defenderOwnerId: 'pB',
      defenderName: 'Charmander',
      moveId: 'thunderbolt',
      moveName: 'Fulmine',
      accuracySuccesses: 2,
      status: 'pending' as const,
      createdAt: 1,
    };

    const rxDefender = resolveArenaTurnBannerState({
      combatantCount: 2,
      turnTracker: activeTracker,
      isLive: true,
      isMaster: false,
      localPlayerId: 'pB',
      pendingReaction: rxToB,
      resolveOwnerName: (id) => (id === 'pB' ? 'Bob' : 'Alice'),
    });
    expect(rxDefender.phase).toBe('reaction_pending');
    expect(rxDefender.tone).toBe('reaction_you');
    expect(rxDefender.actionRequiredByMe).toBe(true);

    const rxAttacker = resolveArenaTurnBannerState({
      combatantCount: 2,
      turnTracker: activeTracker,
      isLive: true,
      isMaster: false,
      localPlayerId: 'pA',
      pendingReaction: rxToB,
      resolveOwnerName: (id) => (id === 'pB' ? 'Bob' : 'Alice'),
    });
    expect(rxAttacker.phase).toBe('reaction_pending');
    expect(rxAttacker.tone).toBe('waiting');
    expect(rxAttacker.actionRequiredByMe).toBe(false);
    expect(rxAttacker.headlineIt).toContain('Bob');

    const rxMaster = resolveArenaTurnBannerState({
      combatantCount: 2,
      turnTracker: activeTracker,
      isLive: true,
      isMaster: true,
      localPlayerId: 'master',
      pendingReaction: rxToB,
      resolveOwnerName: (id) => (id === 'pB' ? 'Bob' : 'Alice'),
    });
    expect(rxMaster.phase).toBe('reaction_pending');
    expect(rxMaster.masterCanOverride).toBe(true);
    expect(rxMaster.actionRequiredByMe).toBe(false);

    // 3. resolve_hit
    const hitReady = resolveArenaTurnBannerState({
      combatantCount: 2,
      turnTracker: activeTracker,
      isLive: true,
      isMaster: false,
      localPlayerId: 'pA',
      accuracyHit: true,
      hitResolved: false,
      attackerOwnerId: 'pA',
      attackerRefId: 'player:pA:monA',
    });
    expect(hitReady.phase).toBe('resolve_hit');
    expect(hitReady.actionRequiredByMe).toBe(true);

    // 3b. hitResolved: true chiude resolve_hit anche per il Giocatore (non Master)
    const hitDonePlayer = resolveArenaTurnBannerState({
      combatantCount: 2,
      turnTracker: activeTracker,
      isLive: true,
      isMaster: false,
      localPlayerId: 'pB',
      accuracyHit: true,
      hitResolved: true,
      attackerOwnerId: 'wild',
      attackerRefId: 'wild:w1',
    });
    expect(hitDonePlayer.phase).toBe('active_turn');
    expect(hitDonePlayer.phase).not.toBe('resolve_hit');

    // 4. active_turn con needsAttackerSync
    const activeTurn = resolveArenaTurnBannerState({
      combatantCount: 2,
      turnTracker: activeTracker,
      isLive: true,
      isMaster: false,
      localPlayerId: 'pA',
      currentAttackerRefId: 'player:pA:otherMon',
    });
    expect(activeTurn.phase).toBe('active_turn');
    expect(activeTurn.isMyControlledActor).toBe(true);
    expect(activeTurn.needsAttackerSync).toBe(true);
    expect(activeTurn.actionPenaltyDice).toBe(1);
    expect(activeTurn.nextActionRequiredSuccesses).toBe(2);

    // 5. end_round
    const endRound = resolveArenaTurnBannerState({
      combatantCount: 2,
      turnTracker: activeTracker,
      isLive: true,
      isMaster: true,
      shouldEndRound: true,
    });
    expect(endRound.phase).toBe('end_round');
    expect(endRound.actionRequiredByMe).toBe(true);
  });

  it('Corebook v3.0: resolveArenaTurnBannerState calcola nextActionRequiredSuccesses (1..5) preservando actionPenaltyDice e Schivata/Contrasto usano solo i successi netti attaccante', () => {
    const cases: Array<{
      actionsUsed: number;
      expectedRequired: number;
      expectedLegacyPenalty: number;
    }> = [
      { actionsUsed: 0, expectedRequired: 1, expectedLegacyPenalty: 0 },
      { actionsUsed: 1, expectedRequired: 2, expectedLegacyPenalty: 1 },
      { actionsUsed: 2, expectedRequired: 3, expectedLegacyPenalty: 2 },
      { actionsUsed: 3, expectedRequired: 4, expectedLegacyPenalty: 3 },
      { actionsUsed: 4, expectedRequired: 5, expectedLegacyPenalty: 4 },
      { actionsUsed: 5, expectedRequired: 5, expectedLegacyPenalty: 5 },
      { actionsUsed: 7, expectedRequired: 5, expectedLegacyPenalty: 7 },
    ];

    for (const { actionsUsed, expectedRequired, expectedLegacyPenalty } of cases) {
      const tracker = {
        active: true,
        round: 1,
        activeTurnRefId: 'player:pA:monA',
        freeplayPaused: false,
        entries: [
          {
            refId: 'player:pA:monA',
            displayName: 'Pikachu',
            ownerId: 'pA',
            entityKind: 'pokemon' as const,
            side: 'players' as const,
            baseInitiative: 5,
            initiativeDie: 4,
            initiativeTotal: 9,
            actionsUsed,
            turnCompleted: false,
            delayed: false,
          },
        ],
      };

      const state = resolveArenaTurnBannerState({
        combatantCount: 1,
        turnTracker: tracker,
        isLive: false,
        isMaster: true,
      });

      expect(state.nextActionRequiredSuccesses).toBe(expectedRequired);
      expect(state.actionPenaltyDice).toBe(expectedLegacyPenalty);
    }

    // Corebook v3.0 [p. 58, 74]: Schivata e Contrasto richiedono solo i successi netti dell'attaccante
    const defenderMon = createPokemonFromSpecies(
      speciesMap.pidgey,
      'rookie',
      movesMap,
    );
    defenderMon.attributes.dexterity = 3;
    defenderMon.attributes.strength = 3;
    defenderMon.skills.evasion = 2;
    defenderMon.skills.clash = 2;

    for (const attackerNetSuccesses of [1, 2, 3]) {
      const evasionRes = resolveReaction(
        'evasion',
        defenderMon,
        speciesMap.pidgey,
        speciesMap.squirtle,
        attackerNetSuccesses,
        movesMap['water-gun'],
        'videogame',
        typeChart,
        undefined,
        seqRng([6, 5, 4, 1, 1]),
      );
      expect(evasionRes.allowed).toBe(true);
      expect(evasionRes.neededSuccesses).toBe(attackerNetSuccesses);
      expect(evasionRes.succeeded).toBe(true);

      const clashRes = resolveReaction(
        'clash',
        defenderMon,
        speciesMap.pidgey,
        speciesMap.squirtle,
        attackerNetSuccesses,
        movesMap['water-gun'],
        'videogame',
        typeChart,
        { clashMove: movesMap.tackle },
        seqRng([6, 5, 4, 1, 1]),
      );
      expect(clashRes.allowed).toBe(true);
      expect(clashRes.neededSuccesses).toBe(attackerNetSuccesses);
      expect(clashRes.succeeded).toBe(true);
    }
  });
});

describe('Wave 2 — Blocco 2A: Dati Oggetti, Tipi, Strumenti, Cattura & Trasformazioni', () => {
  const itemsList = itemsData as ItemData[];
  const itemsMap = Object.fromEntries(itemsList.map((it) => [it.id, it])) as Record<
    string,
    ItemData
  >;

  it('P2-C04 / P2-D01: items.json contiene tutte le Pietre Evolutive mancanti + Pietraovale senza ID duplicati', () => {
    expect(new Set(itemsList.map((it) => it.id)).size).toBe(itemsList.length);

    const requiredStoneIds = [
      'pietrasolare',
      'pietragelo',
      'pietrabrillo',
      'pietralbore',
      'neropietra',
      'pietraovale',
    ];
    for (const id of requiredStoneIds) {
      const entry = itemsMap[id];
      expect(entry).toBeDefined();
      expect(entry.category).toBe('evolution');
      expect(entry.isEvolutionStone).toBe(true);
      expect(entry.inBattleUsable).toBe(false);
      expect(entry.nameIt.trim().length).toBeGreaterThan(0);
    }
  });

  it('P2-M14 / P2-M15 / P2-N09: Vigorerba registrata, nessun heldItem: undefined e guardia su statuses non-array', () => {
    expect(HELD_ITEM_EFFECTS.vigorerba?.powerHerb).toBe(true);

    const pika = createPokemonFromSpecies(speciesMap.pikachu, 'rookie', movesMap);
    const derived = calculateDerivedStats(pika, speciesMap.pikachu, 'videogame');

    // Auto-berry HP: chiave heldItem rimossa (Firestore-safe)
    const berryHpRes = tryTriggerHeldBerry(
      { ...pika, currentHp: Math.floor(derived.maxHp / 2), heldItem: 'baccacedro' },
      speciesMap.pikachu,
      'videogame',
      itemsMap,
    );
    expect(berryHpRes.triggered).toBe(true);
    expect('heldItem' in berryHpRes.updatedPokemon).toBe(false);

    // Auto-berry status: guardia su statuses non-array + rimozione chiave heldItem
    const malformedMon = {
      ...pika,
      heldItem: 'baccaprugna',
      statuses: undefined as unknown as PokemonInstance['statuses'],
    };
    const safeNoCrash = tryTriggerHeldBerry(
      malformedMon,
      speciesMap.pikachu,
      'videogame',
      itemsMap,
    );
    expect(safeNoCrash.triggered).toBe(false);

    const berryStatusRes = tryTriggerHeldBerry(
      {
        ...pika,
        heldItem: 'baccaprugna',
        statuses: [{ id: 'burn1', roundsElapsed: 0, treatmentSuccesses: 0 }],
      },
      speciesMap.pikachu,
      'videogame',
      itemsMap,
    );
    expect(berryStatusRes.triggered).toBe(true);
    expect('heldItem' in berryStatusRes.updatedPokemon).toBe(false);

    // White Herb & Mental Herb: rimozione pulita chiave heldItem
    const whiteRes = tryTriggerWhiteHerb(
      { ...pika, heldItem: 'erbachiara' },
      { defense: -2, spDefense: -2 },
      itemsMap,
    );
    expect(whiteRes.triggered).toBe(true);
    expect('heldItem' in whiteRes.updatedPokemon).toBe(false);

    const mentalRes = tryTriggerMentalHerb(
      { ...pika, heldItem: 'mentalerba', isInfatuated: true },
      itemsMap,
    );
    expect(mentalRes.triggered).toBe(true);
    expect('heldItem' in mentalRes.updatedPokemon).toBe(false);
  });

  it('P2-C01 / P2-M01: validazione Number.isFinite su items.ts, blocco PS-Su su KO e preservazione over-HP Dynamax su healFull', () => {
    const trainer = normalizeTrainer({
      money: 1000,
      inventory: { pozione: 2, 'ps-su': 1 },
    });
    const potion = itemsMap.pozione;
    const hpUp = itemsMap['ps-su'];

    // Validazione Number.isFinite
    expect(buyItem(trainer, potion, Number.NaN).ok).toBe(false);
    expect(buyItem(trainer, potion, Number.POSITIVE_INFINITY).ok).toBe(false);
    expect(buyItem(trainer, potion, 0).ok).toBe(false);
    expect(sellItem(trainer, potion, Number.NaN).ok).toBe(false);
    expect(sellItem(trainer, potion, Number.POSITIVE_INFINITY).ok).toBe(false);
    expect(getSellPrice({ ...potion, price: Number.NaN })).toBe(0);

    const invNaN = adjustInventory(trainer, 'pozione', Number.NaN);
    expect(getInventoryCount(invNaN, 'pozione')).toBe(2);
    const invInf = adjustInventory(trainer, 'pozione', Number.POSITIVE_INFINITY);
    expect(getInventoryCount(invInf, 'pozione')).toBe(2);

    const pika = createPokemonFromSpecies(speciesMap.pikachu, 'rookie', movesMap);
    const rewardBad = applyRewardToTrainerAndTeam(trainer, [pika], {
      moneyDelta: Number.NaN,
      tpDelta: Number.POSITIVE_INFINITY,
      itemId: 'pozione',
      itemQty: Number.NaN,
    });
    expect(rewardBad.updatedTrainer.money).toBe(1000);
    expect(rewardBad.actualMoneyDelta).toBe(0);
    expect(rewardBad.tpDeltaApplied).toBe(0);
    expect(rewardBad.itemQtyApplied).toBe(0);
    expect(rewardBad.updatedTeam[0].trainingPoints).toBe(pika.trainingPoints);

    // PS-Su su Pokémon KO non lo rianima né gli aggiunge PS
    const koPika: PokemonInstance = { ...pika, currentHp: 0 };
    const koVitaminRes = applyItemToPokemon(
      trainer,
      koPika,
      speciesMap.pikachu,
      hpUp,
      'videogame',
    );
    expect(koVitaminRes.ok).toBe(false);
    expect(koVitaminRes.updatedPokemon.currentHp).toBe(0);
    expect(getInventoryCount(koVitaminRes.updatedTrainer, 'ps-su')).toBe(1);

    // healFull su Pokémon Dynamax con over-HP: non riduce mai i PS bonus
    const derived = calculateDerivedStats(pika, speciesMap.pikachu, 'videogame');
    const dynaHp = derived.maxHp * 2;
    const fullRestoreItem: ItemData = {
      id: 'ricarica-totale-test',
      nameIt: 'Ricarica Totale',
      category: 'healing',
      price: 3000,
      effectIt: 'Ripristina tutti i PS e cura ogni Problema di Stato.',
      healFull: true,
      curesStatuses: 'all',
    };
    const trainerWithRestore = normalizeTrainer({
      inventory: { 'ricarica-totale-test': 2 },
    });

    const dynaBurned: PokemonInstance = {
      ...pika,
      currentHp: dynaHp,
      statuses: [{ id: 'burn1', roundsElapsed: 0, treatmentSuccesses: 0 }],
    };
    const curedOverHp = applyItemToPokemon(
      trainerWithRestore,
      dynaBurned,
      speciesMap.pikachu,
      fullRestoreItem,
      'videogame',
    );
    expect(curedOverHp.ok).toBe(true);
    expect(curedOverHp.updatedPokemon.currentHp).toBe(dynaHp);
    expect(curedOverHp.updatedPokemon.statuses).toHaveLength(0);

    // Senza stati e già oltre maxHp: non spreca l'oggetto
    const wastedOverHp = applyItemToPokemon(
      curedOverHp.updatedTrainer,
      curedOverHp.updatedPokemon,
      speciesMap.pikachu,
      fullRestoreItem,
      'videogame',
    );
    expect(wastedOverHp.ok).toBe(false);
    expect(wastedOverHp.updatedPokemon.currentHp).toBe(dynaHp);
  });

  it('P1-M26: cattura Shedinja 1/1 PS senza bonus +2 e pulizia completa dei volatili alla cattura', () => {
    const oneHpSpecies: PokemonSpecies = {
      ...speciesMap.pikachu,
      id: 'shedinja-1hp-test',
      name: 'Shedinja',
      baseHp: 0,
    };
    const shedinja = createPokemonFromSpecies(oneHpSpecies, 'starter', movesMap, {
      isWild: true,
    });
    shedinja.attributes.vitality = 1;
    shedinja.currentHp = 1;
    expect(calculateDerivedStats(shedinja, oneHpSpecies, 'videogame').maxHp).toBe(1);

    const shedinjaParams = calculateCaptureParameters(
      shedinja,
      oneHpSpecies,
      'poke-ball',
    );
    expect(shedinjaParams.hpBonus).toBe(0);

    // Un Pokémon con maxHp > 1 a 1 PS riceve invece regolarmente +2
    const wildPika = createPokemonFromSpecies(
      speciesMap.pikachu,
      'starter',
      movesMap,
      { isWild: true },
    );
    wildPika.currentHp = 1;
    expect(
      calculateCaptureParameters(wildPika, speciesMap.pikachu, 'poke-ball').hpBonus,
    ).toBe(2);

    // Pulizia di tutti i volatili di lotta + specialWildTag: 'none' senza chiavi undefined
    const dirtyWild: PokemonInstance = {
      ...wildPika,
      specialWildTag: 'boss',
      flinched: true,
      isSeeded: true,
      isCursed: true,
      isInfatuated: true,
      trappedRounds: 3,
      tauntedRounds: 2,
      encoreRounds: 2,
      substituteHp: 2,
      perishSongRounds: 2,
      volatileAbilityId: 'intimidate',
      itemKnockedOff: true,
      itemConsumedInBattle: true,
      sturdyUsedThisScene: true,
      disguiseBroken: true,
    };
    const caughtMaster = attemptCapture(
      dirtyWild,
      speciesMap.pikachu,
      'master-ball',
    );
    expect(caughtMaster.outcome).toBe('caught');
    const c = caughtMaster.caughtPokemon!;
    expect(c.specialWildTag).toBe('none');
    expect('flinched' in c).toBe(false);
    expect('isSeeded' in c).toBe(false);
    expect('isCursed' in c).toBe(false);
    expect('isInfatuated' in c).toBe(false);
    expect('trappedRounds' in c).toBe(false);
    expect('tauntedRounds' in c).toBe(false);
    expect('encoreRounds' in c).toBe(false);
    expect('substituteHp' in c).toBe(false);
    expect('perishSongRounds' in c).toBe(false);
    expect('volatileAbilityId' in c).toBe(false);
    expect('itemKnockedOff' in c).toBe(false);
    expect('itemConsumedInBattle' in c).toBe(false);
    expect('sturdyUsedThisScene' in c).toBe(false);
    expect('disguiseBroken' in c).toBe(false);
  });

  it('P1-M25 / P1-D03: getBallFetchPostBattleBall scala per Rango fino ad Asso e Raccattapalle rispetta ballDestroyed', () => {
    expect(getBallFetchPostBattleBall('starter').ballId).toBe('poke-ball');
    expect(getBallFetchPostBattleBall('rookie').ballId).toBe('poke-ball');
    expect(getBallFetchPostBattleBall('standard').ballId).toBe('great-ball');
    expect(getBallFetchPostBattleBall('advanced').ballId).toBe('great-ball');
    expect(getBallFetchPostBattleBall('expert').ballId).toBe('ultra-ball');
    expect(getBallFetchPostBattleBall('ace').ballId).toBe('ultra-ball');

    const masterCap = getBallFetchPostBattleBall('master');
    expect(masterCap.ballId).toBe('ultra-ball');
    expect(masterCap.effectiveRank).toBe('ace');
    const championCap = getBallFetchPostBattleBall('champion');
    expect(championCap.ballId).toBe('ultra-ball');
    expect(championCap.effectiveRank).toBe('ace');

    const yamper = createPokemonFromSpecies(speciesMap.pikachu, 'champion', movesMap, {
      abilityId: 'raccattapalle',
    });
    yamper.heldItem = 'avanzi';
    expect(
      resolveBallFetchRecovery({
        captureSucceeded: false,
        ballDestroyed: false,
        thrownBallId: 'ultra-ball',
        activeAllies: [{ refId: 'a1', pokemon: yamper }],
      }).triggered,
    ).toBe(false);

    const rec = resolveBallFetchRecovery({
      captureSucceeded: false,
      ballDestroyed: true,
      thrownBallId: 'ultra-ball',
      activeAllies: [{ refId: 'a1', pokemon: yamper }],
      alreadyTriggeredRefIds: ['a1'],
    });
    expect(rec.triggered).toBe(true);
    expect(rec.postBattleBallId).toBe('ultra-ball');
    expect(rec.postBattleBallRank).toBe('ace');
    expect(rec.postBattleNoteIt).toContain('Ultra Ball');
  });

  it('P2-C02 / P2-M15: Dynamax blocca KO/duplicati, sottrae dynamaxHpBonus a scadenza e non emette undefined', () => {
    const pika = createPokemonFromSpecies(speciesMap.pikachu, 'standard', movesMap);
    const baseMaxHp = calculateDerivedStats(
      pika,
      speciesMap.pikachu,
      'videogame',
    ).maxHp;

    // Blocco su Pokémon KO
    const koRes = activateDynamax(
      { ...pika, currentHp: 0 },
      speciesMap.pikachu,
      'videogame',
    );
    expect(koRes.ok).toBe(false);
    expect(koRes.hpBonus).toBe(0);
    expect(koRes.updatedPokemon.currentHp).toBe(0);

    // Attivazione valida (+6 PS extra Dynamax come scudo separato) e blocco duplicato
    const okDyna = activateDynamax(pika, speciesMap.pikachu, 'videogame');
    expect(okDyna.ok).toBe(true);
    expect(okDyna.hpBonus).toBe(DYNAMAX_EXTRA_HP);
    expect(okDyna.updatedPokemon.currentHp).toBe(baseMaxHp);
    expect(okDyna.updatedPokemon.dynamaxExtraHp).toBe(DYNAMAX_EXTRA_HP);

    const dupDyna = activateDynamax(
      okDyna.updatedPokemon,
      speciesMap.pikachu,
      'videogame',
      false,
      okDyna.transform,
    );
    expect(dupDyna.ok).toBe(false);
    expect(dupDyna.hpBonus).toBe(0);
    expect(dupDyna.updatedPokemon.currentHp).toBe(baseMaxHp);
    expect(dupDyna.updatedPokemon.dynamaxExtraHp).toBe(DYNAMAX_EXTRA_HP);

    // Scadenza dopo aver subito 3 danni sullo scudo Extra HP: i PS normali restano intatti
    const damaged = applyDamageToPokemon(
      okDyna.updatedPokemon,
      speciesMap.pikachu,
      3,
      'videogame',
    );
    expect(damaged.updatedPokemon.currentHp).toBe(baseMaxHp);
    expect(damaged.updatedPokemon.dynamaxExtraHp).toBe(DYNAMAX_EXTRA_HP - 3);
    const expired = tickTransformationEndOfRound(
      damaged.updatedPokemon,
      speciesMap.pikachu,
      'videogame',
      { ...okDyna.transform, roundsRemaining: 1 },
    );
    expect(expired.transform.kind).toBe('none');
    expect(expired.updatedPokemon.currentHp).toBe(baseMaxHp);
    expect('dynamaxExtraHp' in expired.updatedPokemon).toBe(false);
    expect('roundsRemaining' in expired.transform).toBe(false);
    expect('dynamaxHpBonus' in expired.transform).toBe(false);

    // Scadenza con danno pesante (scudo esaurito + danno ai PS normali): conserva i PS normali rimasti
    const heavyWounded = { ...okDyna.updatedPokemon, currentHp: 2 };
    delete heavyWounded.dynamaxExtraHp;
    const heavyExpired = tickTransformationEndOfRound(
      heavyWounded,
      speciesMap.pikachu,
      'videogame',
      { ...okDyna.transform, roundsRemaining: 1 },
    );
    expect(heavyExpired.updatedPokemon.currentHp).toBe(2);

    // Scadenza da KO (0 PS): resta 0 PS
    const koExpired = tickTransformationEndOfRound(
      { ...okDyna.updatedPokemon, currentHp: 0 },
      speciesMap.pikachu,
      'videogame',
      { ...okDyna.transform, roundsRemaining: 1 },
    );
    expect(koExpired.updatedPokemon.currentHp).toBe(0);
    expect('dynamaxExtraHp' in koExpired.updatedPokemon).toBe(false);
  });

  it('P2-M11 / P2-N08 / P2-D07: Mega duplicata/gratuita, Z-Move con knownMoveIds vuoto e Morfosintonia cumulativa 1..N', () => {
    const trainerZero = normalizeTrainer({
      megaCharges: 0,
      inventory: { pietrachiave: 1, 'cerchio-z': 1 },
    });

    // activateMegaEvolution: allowFree a 0 cariche funziona senza consumare cariche e senza roundsRemaining: undefined
    const freeMega = activateMegaEvolution(trainerZero, undefined, { allowFree: true });
    expect(freeMega.ok).toBe(true);
    expect(freeMega.updatedTrainer.megaCharges).toBe(0);
    expect(freeMega.transform.kind).toBe('mega');
    expect('roundsRemaining' in freeMega.transform).toBe(false);

    // Doppia Mega bloccata (sia via current.kind sia via speciesId mega-*)
    const dupMega = activateMegaEvolution(trainerZero, freeMega.transform, {
      allowFree: true,
    });
    expect(dupMega.ok).toBe(false);
    const megaSpeciesBlocked = activateMegaEvolution(trainerZero, undefined, {
      allowFree: true,
      speciesId: 'mega-charizard-x',
    });
    expect(megaSpeciesBlocked.ok).toBe(false);

    // getAvailableTransformations: specie già Mega bloccata & Z-Move con knownMoveIds: [] non fa fallback su moves
    const megaSpeciesFixture: PokemonSpecies = {
      ...speciesMap.charizard,
      id: 'mega-charizard-x',
      name: 'Mega Charizard X',
    };
    const emptyMovesMon = createPokemonFromSpecies(
      megaSpeciesFixture,
      'expert',
      movesMap,
    );
    emptyMovesMon.knownMoveIds = [];
    emptyMovesMon.heldItem = 'pirium-z';

    const avail = getAvailableTransformations(
      trainerZero,
      emptyMovesMon,
      megaSpeciesFixture,
      [movesMap.ember, movesMap.tackle],
      { allowFreeTransformations: true, hasMegaForm: true, itemsMap },
    );
    expect(avail.mega.hasMegaForm).toBe(false);
    expect(avail.mega.available).toBe(false);
    expect(avail.zMove.compatibleZMoveIds).toEqual([]);
    expect(avail.zMove.available).toBe(false);

    // rollMorphosynchroStatusCure senza stati -> messaggio dedicato, mai "nessun 6 ottenuto"
    const cleanMon = createPokemonFromSpecies(speciesMap.pikachu, 'standard', movesMap);
    cleanMon.statuses = [];
    const noStatusCure = rollMorphosynchroStatusCure(cleanMon, seqRng([1, 1, 1, 1, 1]));
    expect(noStatusCure.cured).toBe(false);
    expect(noStatusCure.summaryText).not.toContain('nessun 6 ottenuto');
    expect(noStatusCure.summaryText).toContain('non ha Problemi di Stato');

    // getMorphosynchroInfo espone livelli cumulativi 1..N
    expect(getMorphosynchroInfo({ ...cleanMon, happiness: 1, loyalty: 1 }).unlockedLevels).toEqual([]);
    expect(
      getMorphosynchroInfo({ ...cleanMon, happiness: 2, loyalty: 2 }).unlockedLevels.map(
        (u) => u.level,
      ),
    ).toEqual([1]);
    expect(
      getMorphosynchroInfo({ ...cleanMon, happiness: 3, loyalty: 3 }).unlockedLevels.map(
        (u) => u.level,
      ),
    ).toEqual([1, 2]);
    expect(
      getMorphosynchroInfo({ ...cleanMon, happiness: 4, loyalty: 4 }).unlockedLevels.map(
        (u) => u.level,
      ),
    ).toEqual([1, 2, 3]);
    expect(
      getMorphosynchroInfo({ ...cleanMon, happiness: 5, loyalty: 5 }).unlockedLevels.map(
        (u) => u.level,
      ),
    ).toEqual([1, 2, 3, 4]);
  });
});

describe('Wave 2 — Blocco 2B: Abilità, Formule Mosse & Statistiche Derivate', () => {
  const mkSpecies2B = (
    overrides: Partial<PokemonSpecies> = {},
  ): PokemonSpecies => ({
    id: 'test-sp-2b',
    dexNumber: 999,
    name: 'TestMon2B',
    types: ['Normal'],
    baseHp: 6,
    suggestedRank: 'standard',
    evolutiveStage: 'Final',
    evolutionInfoIt: '',
    heightM: 1,
    weightKg: 30,
    attributes: {
      strength: { min: 1, max: 5 },
      dexterity: { min: 1, max: 5 },
      vitality: { min: 1, max: 5 },
      special: { min: 1, max: 5 },
      insight: { min: 1, max: 5 },
    },
    abilities: ['overgrow'],
    descriptionIt: '',
    learnset: [],
    ...overrides,
  });

  const mkMon2B = (
    overrides: Partial<PokemonInstance> = {},
  ): PokemonInstance => ({
    instanceId: 'mon-2b',
    speciesId: 'test-sp-2b',
    nickname: 'TestMon2B',
    rank: 'standard',
    abilityId: 'overgrow',
    nature: 'Seria',
    isAlpha: false,
    isWild: false,
    attributes: { strength: 2, dexterity: 2, vitality: 2, special: 2, insight: 2 },
    socialAttributes: { tough: 1, cool: 1, beauty: 1, cute: 1, clever: 1 },
    skills: { brawl: 1, clash: 1, evasion: 1, channel: 1, alert: 1 },
    currentHp: 8,
    currentWill: 5,
    trainingPoints: 0,
    happiness: 2,
    loyalty: 2,
    knownMoveIds: ['azione'],
    statuses: [],
    ...overrides,
  });

  const mkMove2B = (overrides: Partial<MoveData> = {}): MoveData => ({
    id: 'test-move-2b',
    name: 'Test Move 2B',
    nameIt: 'Mossa Test 2B',
    type: 'Normal',
    category: 'Physical',
    power: 2,
    accuracyAttributes: ['strength'],
    accuracySkills: ['brawl'],
    effectIt: '',
    target: 'single',
    ...overrides,
  });

  it('P1-C02: Rompiforma/Teravolt/Piroturbina non ignorano Scudoprisma (prism-armor)', () => {
    expect(
      getDefenderEffectiveAbilityForAttack('rompiforma', 'scudoprisma'),
    ).toBe('prism-armor');
    expect(
      getDefenderEffectiveAbilityForAttack('teravolt', 'prism-armor'),
    ).toBe('prism-armor');
    expect(
      getDefenderEffectiveAbilityForAttack('piroturbina', 'scudoprisma'),
    ).toBe('prism-armor');
    // Corebook v3.0 [p. 580, 584, 592]: Rompiforma bypassa solo immunità ai danni, non Filtro;
    // Teravolt e Piroturbina bypassano anche Filtro
    expect(
      getDefenderEffectiveAbilityForAttack('rompiforma', 'filtro', 'full-effect'),
    ).toBe('filter');
    expect(
      getDefenderEffectiveAbilityForAttack('teravolt', 'filtro', 'full-effect'),
    ).toBe('');
    expect(
      getDefenderEffectiveAbilityForAttack('rompiforma', 'levitazione', 'damage-immunity'),
    ).toBe('');
  });

  it('P1-C12 & P1-C13: Sosia e Trasformazione preservano speciesId, vitality e maxHp, popolando transformedState e originalBaseHp', () => {
    const dittoSp = mkSpecies2B({ id: 'ditto', name: 'Ditto', baseHp: 4, types: ['Normal'] });
    const snorlaxSp = mkSpecies2B({ id: 'snorlax', name: 'Snorlax', baseHp: 12, types: ['Normal'] });

    const ditto = mkMon2B({
      instanceId: 'ditto-2b',
      speciesId: 'ditto',
      nickname: 'Ditto',
      abilityId: 'sosia',
      attributes: { strength: 1, dexterity: 2, vitality: 2, special: 1, insight: 2 },
      currentHp: 6,
      knownMoveIds: ['trasformazione'],
    });
    const snorlax = mkMon2B({
      instanceId: 'snorlax-2b',
      speciesId: 'snorlax',
      nickname: 'Snorlax',
      abilityId: 'grassospesso',
      attributes: { strength: 5, dexterity: 1, vitality: 6, special: 2, insight: 4 },
      currentHp: 18,
      knownMoveIds: ['corposcontro', 'riposo'],
    });

    const maxHpBefore = calculateDerivedStats(ditto, dittoSp, 'videogame').maxHp;

    // 1. Sosia via resolveEntryAbilityApplication
    const prompt = detectEntryAbilityPrompt({
      combatantRefId: 'ditto-ref',
      pokemonId: ditto.instanceId,
      pokemonName: ditto.nickname,
      side: 'player',
      abilityId: 'sosia',
      opponentRefId: 'snorlax-ref',
    });
    expect(prompt).not.toBeNull();
    const imposterRes = resolveEntryAbilityApplication(prompt!, {
      actor: ditto,
      actorSpecies: dittoSp,
      opponent: snorlax,
      opponentSpecies: snorlaxSp,
      opponentModifiers: { strength: 1 },
    });
    expect(imposterRes.transformSnapshot?.attributes.vitality).toBe(2);
    expect(imposterRes.transformSnapshot?.attributes.strength).toBe(5);
    expect(imposterRes.transformedState?.originalSpeciesId).toBe('ditto');
    expect(imposterRes.transformedState?.originalBaseHp).toBe(4);
    expect(imposterRes.transformedState?.copiedSpeciesId).toBe('snorlax');
    expect(imposterRes.updatedActor?.speciesId).toBe('ditto');
    expect(imposterRes.updatedActor?.attributes.vitality).toBe(2);
    expect(
      calculateDerivedStats(imposterRes.updatedActor!, dittoSp, 'videogame').maxHp,
    ).toBe(maxHpBefore);
    expect(Object.values(imposterRes.transformSnapshot ?? {})).not.toContain(undefined);

    // 2. Trasformazione via applyTransformToPokemon + revertTransformOnPokemon
    const tr = applyTransformToPokemon({
      actor: ditto,
      target: snorlax,
      targetSpecies: snorlaxSp,
      sourceSpecies: dittoSp,
    });
    expect(tr.ok).toBe(true);
    expect(tr.updatedActor.speciesId).toBe('ditto');
    expect(tr.updatedActor.attributes.vitality).toBe(6);
    expect(tr.updatedActor.transformedState?.originalAttributes.vitality).toBe(2);
    expect(tr.updatedActor.transformedState?.copiedSpeciesId).toBe('snorlax');
    expect(tr.updatedActor.transformedState?.originalBaseHp).toBe(4);
    expect(calculateDerivedStats(tr.updatedActor, dittoSp, 'videogame').maxHp).toBe(maxHpBefore);

    const reverted = revertTransformOnPokemon(tr.updatedActor);
    expect(reverted.speciesId).toBe('ditto');
    expect('transformedState' in reverted).toBe(false);
    expect('volatileAbilityId' in reverted).toBe(false);
  });

  it('P1-C14: Prepotenza non emette opponentStatChanges contro avversari immuni o con Sostituto', () => {
    const prompt = detectEntryAbilityPrompt({
      combatantRefId: 'arcanine-ref',
      pokemonId: 'arcanine-1',
      pokemonName: 'Arcanine',
      side: 'player',
      abilityId: 'prepotenza',
    });
    expect(prompt).not.toBeNull();

    expect(isImmuneToIntimidate('fuocodentro')).toBe(true);

    const immuneAbilities = ['corpochiaro', 'ipertaglio', 'fuocodentro'];
    for (const ab of immuneAbilities) {
      const res = resolveEntryAbilityApplication(prompt!, {
        opponent: mkMon2B({ nickname: 'Difensore', abilityId: ab }),
      });
      expect(res.opponentStatChanges).toBeUndefined();
      expect(res.logText.toLowerCase()).toContain('immune');
    }

    // Mente Locale (Corebook 3.0 p. 573): immune solo a Confusione, NON a Prepotenza
    expect(isImmuneToIntimidate('mente-locale')).toBe(false);
    const ownTempoRes = resolveEntryAbilityApplication(prompt!, {
      opponent: mkMon2B({ nickname: 'Slowbro', abilityId: 'mente-locale' }),
    });
    expect(ownTempoRes.opponentStatChanges).toEqual({ strength: -1 });

    const subRes = resolveEntryAbilityApplication(prompt!, {
      opponent: mkMon2B({ nickname: 'ConSostituto', abilityId: 'overgrow', substituteHp: 2 }),
    });
    expect(subRes.opponentStatChanges).toBeUndefined();
    expect(subRes.logText).toContain('Sostituto');

    const normalRes = resolveEntryAbilityApplication(prompt!, {
      opponent: mkMon2B({ nickname: 'Normale', abilityId: 'overgrow' }),
    });
    expect(normalRes.opponentStatChanges).toEqual({ strength: -1 });
  });

  it('P1-C15: isImmuneToPowderMove ignora teraType latente, riconosce Tera Erba attiva e Rompiforma su Copricapo', () => {
    const normalSp = mkSpecies2B({ types: ['Normal'] });
    const grassSp = mkSpecies2B({ types: ['Grass'] });

    // teraType latente senza Teracristallizzazione attiva NON rende immune
    const latentGrassTera = mkMon2B({ teraType: 'Grass', abilityId: 'overgrow' });
    expect(isImmuneToPowderMove(latentGrassTera, normalSp)).toBe(false);

    // Tera Erba attiva (sia 'terastallize' che alias 'tera') rende immune
    expect(
      isImmuneToPowderMove(latentGrassTera, normalSp, {
        activeTransform: { kind: 'terastallize', teraType: 'Grass' },
      }),
    ).toBe(true);
    expect(
      isImmuneToPowderMove(latentGrassTera, normalSp, {
        activeTransform: { kind: 'tera', teraType: 'Grass' },
      }),
    ).toBe(true);

    // Tera Fuoco attiva su specie Erba sostituisce il tipo difensivo -> non più immune
    expect(
      isImmuneToPowderMove(mkMon2B({ abilityId: 'overgrow' }), grassSp, {
        activeTransform: { kind: 'terastallize', teraType: 'Fire' },
      }),
    ).toBe(false);

    // Copricapo protegge contro Rompiforma (non è immunità a danni), ma è ignorato da Teravolt/Piroturbina
    const overcoatMon = mkMon2B({ abilityId: 'copricapo' });
    expect(isImmuneToPowderMove(overcoatMon, normalSp)).toBe(true);
    expect(
      isImmuneToPowderMove(overcoatMon, normalSp, {
        attacker: mkMon2B({ abilityId: 'rompiforma' }),
      }),
    ).toBe(true);
    expect(
      isImmuneToPowderMove(overcoatMon, normalSp, {
        attacker: mkMon2B({ abilityId: 'teravolt' }),
      }),
    ).toBe(false);

    // Visierafiltrante resta immune anche contro Rompiforma
    expect(
      isImmuneToPowderMove(mkMon2B({ heldItem: 'visierafiltrante' }), normalSp, {
        attacker: mkMon2B({ abilityId: 'rompiforma' }),
      }),
    ).toBe(true);
  });

  it('P1-C05 & P1-M17: energisfera (cap +4), slavina (+2 solo con Neve) e Sciagura (ignora Confusione)', () => {
    const atk = mkMon2B();
    const def = mkMon2B();

    const electroBall = resolveDynamicMoveBonus({
      move: mkMove2B({ id: 'energisfera', nameIt: 'Energisfera', type: 'Electric', category: 'Special' }),
      attacker: atk,
      defender: def,
      attackerDexterity: 8,
      defenderDexterity: 2,
    });
    expect(electroBall.bonusDice).toBe(4);

    const avalancheSnow = resolveDynamicMoveBonus({
      move: mkMove2B({ id: 'slavina', nameIt: 'Slavina', type: 'Ice', category: 'Physical' }),
      attacker: atk,
      defender: def,
      attackerDexterity: 2,
      defenderDexterity: 2,
      weather: 'snow',
    });
    expect(avalancheSnow.bonusDice).toBe(2);

    const avalancheHail = resolveDynamicMoveBonus({
      move: mkMove2B({ id: 'slavina', nameIt: 'Slavina', type: 'Ice', category: 'Physical' }),
      attacker: atk,
      defender: def,
      attackerDexterity: 2,
      defenderDexterity: 2,
      weather: 'hail',
    });
    expect(avalancheHail.bonusDice).toBe(0);

    const avalancheClear = resolveDynamicMoveBonus({
      move: mkMove2B({ id: 'slavina', nameIt: 'Slavina', type: 'Ice', category: 'Physical' }),
      attacker: atk,
      defender: def,
      attackerDexterity: 2,
      defenderDexterity: 2,
      weather: 'none',
    });
    expect(avalancheClear.bonusDice).toBe(0);

    // P1-M17: Sciagura non si attiva con la sola Confusione, ma si attiva con stati reali
    const hexConfused = resolveDynamicMoveBonus({
      move: mkMove2B({ id: 'sciagura', nameIt: 'Sciagura', type: 'Ghost', category: 'Special' }),
      attacker: atk,
      defender: mkMon2B({ statuses: [{ id: 'confusion', roundsElapsed: 0, treatmentSuccesses: 0 }] }),
      attackerDexterity: 2,
      defenderDexterity: 2,
    });
    expect(hexConfused.bonusDice).toBe(0);

    const hexBurned = resolveDynamicMoveBonus({
      move: mkMove2B({ id: 'sciagura', nameIt: 'Sciagura', type: 'Ghost', category: 'Special' }),
      attacker: atk,
      defender: mkMon2B({ statuses: [{ id: 'burn1', roundsElapsed: 0, treatmentSuccesses: 0 }] }),
      attackerDexterity: 2,
      defenderDexterity: 2,
    });
    expect(hexBurned.bonusDice).toBe(2);
  });

  it('P1-C06 & P1-D06: Contrattacco/Specchiovelo/Metalscoppio usano damagePoolRolled + 2 e falliscono a 0 danni senza attacco compatibile', () => {
    const def = mkMon2B();
    const counterMove = mkMove2B({ id: 'contrattacco', nameIt: 'Contrattacco', type: 'Fight', category: 'Physical', power: 0 });
    const mirrorMove = mkMove2B({ id: 'specchiovelo', nameIt: 'Specchiovelo', type: 'Psychic', category: 'Special', power: 0 });
    const metalMove = mkMove2B({ id: 'metalscoppio', nameIt: 'Metalscoppio', type: 'Steel', category: 'Physical', power: 0 });

    // P1-D06: damagePoolRolled + 2, ignoreDefenses: true
    const counterPool = resolveSpecialDamageFormula({
      move: counterMove,
      attacker: mkMon2B(),
      defender: def,
      lastDamageTaken: { amount: 2, category: 'physical', damagePoolRolled: 7 },
    });
    expect(counterPool?.kind).toBe('reaction-pool');
    expect(counterPool?.dicePoolOverride).toBe(9);
    expect(counterPool?.ignoreDefenses).toBe(true);

    // Retrocompatibilità senza damagePoolRolled -> fallback amount + 2
    const mirrorFallback = resolveSpecialDamageFormula({
      move: mirrorMove,
      attacker: mkMon2B({ lastDamageTakenThisRound: { amount: 4, category: 'special' } }),
      defender: def,
    });
    expect(mirrorFallback?.dicePoolOverride).toBe(6);
    expect(mirrorFallback?.ignoreDefenses).toBe(true);

    // P1-C06: nessun attacco compatibile -> fixedDamage: 0 (MAI null!)
    const counterFail = resolveSpecialDamageFormula({
      move: counterMove,
      attacker: mkMon2B({ lastDamageTakenThisRound: { amount: 4, category: 'special' } }),
      defender: def,
    });
    expect(counterFail).not.toBeNull();
    expect(counterFail?.fixedDamage).toBe(0);
    expect(counterFail?.ignoreDefenses).toBe(true);
    expect(counterFail?.labelIt).toContain('Fallisce');

    const metalFail = resolveSpecialDamageFormula({
      move: metalMove,
      attacker: mkMon2B(),
      defender: def,
    });
    expect(metalFail).not.toBeNull();
    expect(metalFail?.fixedDamage).toBe(0);
    expect(metalFail?.ignoreDefenses).toBe(true);
  });

  it('P1-M22 & P1-M23: clearSwitchResetVolatiles pulisce tutti i volatili preservando sturdyUsedThisScene e Staffetta; Ultimocanto ignora KO', () => {
    const dirty = mkMon2B({
      flinched: true,
      trappedRounds: 2,
      choiceLockedMoveId: 'azione',
      chargingMove: { moveId: 'solarraggio', moveNameIt: 'Solarraggio', startedRound: 1 },
      outOfRange: { moveId: 'volo', moveNameIt: 'Volo', zone: 'sky', startedRound: 1 },
      isSeeded: true,
      isCursed: true,
      isInfatuated: true,
      tauntedRounds: 2,
      encoreRounds: 2,
      substituteHp: 2,
      perishSongRounds: 2,
      volatileAbilityId: 'prepotenza',
      bladeFormeActive: true,
      emergencyExitTriggered: true,
      lastDamageTakenThisRound: { amount: 3, category: 'physical' },
      sturdyUsedThisScene: true,
    });

    const cleaned = clearSwitchResetVolatiles(dirty);
    const clearedKeys: Array<keyof PokemonInstance> = [
      'flinched',
      'trappedRounds',
      'choiceLockedMoveId',
      'chargingMove',
      'outOfRange',
      'isSeeded',
      'isInfatuated',
      'tauntedRounds',
      'encoreRounds',
      'substituteHp',
      'perishSongRounds',
      'transformedState',
      'volatileAbilityId',
      'bladeFormeActive',
      'emergencyExitTriggered',
      'lastDamageTakenThisRound',
    ];
    for (const key of clearedKeys) {
      expect(key in cleaned).toBe(false);
    }
    expect(cleaned.isCursed).toBe(true);
    expect(cleaned.sturdyUsedThisScene).toBe(true);

    // preserveBatonPass conserva isSeeded, substituteHp e perishSongRounds; isCursed persiste sempre
    const batonCleaned = clearSwitchResetVolatiles(dirty, { preserveBatonPass: true });
    expect(batonCleaned.isSeeded).toBe(true);
    expect(batonCleaned.substituteHp).toBe(2);
    expect(batonCleaned.perishSongRounds).toBe(2);
    expect(batonCleaned.isCursed).toBe(true);
    expect('flinched' in batonCleaned).toBe(false);
    expect(batonCleaned.sturdyUsedThisScene).toBe(true);

    // P1-M23: guardia KO su Ultimocanto
    const koMon = mkMon2B({ currentHp: 0 });
    const perishKo = applyPerishSongToCombatant(koMon);
    expect(perishKo.applied).toBe(false);
    expect(perishKo.updatedPokemon.perishSongRounds).toBeUndefined();
  });

  it('P1-M24 & P1-D07: Maledizione Spettro tira metà PS dadi neutrali con rng, maledizione-non-spettro e Panciamburo usano attackerMaxHp', () => {
    const ghost = mkMon2B({ nickname: 'Gengar', currentHp: 6 });
    const target = mkMon2B({ nickname: 'Snorlax', currentHp: 12 });

    // Maledizione Spettro: maxHp = 8 -> 4 d6 neutrali; con seqRng([6, 4, 2, 1]) -> 2 successi
    const ghostCurse = resolveSpecialPostMoveEffects({
      move: mkMove2B({ id: 'maledizione', nameIt: 'Maledizione', category: 'Support' }),
      attacker: ghost,
      defender: target,
      attackerTypes: ['Ghost'],
      attackerMaxHp: 8,
      rng: seqRng([6, 4, 2, 1]),
    });
    expect(ghostCurse.applyCurseToDefender).toBe(true);
    expect(ghostCurse.attackerSelfHpCost).toBe(2);
    expect(ghostCurse.eventsIt[0]).toContain('−1 successo a tutti i tiri');

    // Slug esplicito 'maledizione-non-spettro' -> sempre ramo non-Spettro (0 costo PS)
    const nonGhostCurse = resolveSpecialPostMoveEffects({
      move: mkMove2B({ id: 'maledizione-non-spettro', nameIt: 'Maledizione', category: 'Support' }),
      attacker: ghost,
      defender: target,
      attackerTypes: ['Ghost'],
      attackerMaxHp: 8,
    });
    expect(nonGhostCurse.applyCurseToDefender).toBe(false);
    expect(nonGhostCurse.attackerSelfHpCost).toBe(0);
    expect(nonGhostCurse.attackerStatChanges).toEqual({ strength: 1, defense: 1, dexterity: -1 });

    // Panciamburo (Corebook 3.0 p. 513): tira floor(maxHp/2) = 5 d6 di danno neutrale a sé stesso e aumenta Forza di +3
    const lowHpMon = mkMon2B({ nickname: 'Snorlax', currentHp: 4 });
    let bellyIdx = 0;
    const bellyRolls = [0.99, 0.99, 0.1, 0.1, 0.1]; // 2 successi su 5 d6
    const bellyRollRes = resolveSpecialPostMoveEffects({
      move: mkMove2B({ id: 'panciamburo', nameIt: 'Panciamburo', category: 'Support' }),
      attacker: lowHpMon,
      attackerMaxHp: 10,
      rng: () => bellyRolls[bellyIdx++] ?? 0.1,
    });
    expect(bellyRollRes.attackerSelfHpCost).toBe(2);
    expect(bellyRollRes.attackerStatChanges).toEqual({ strength: 3 });
  });

  it('P1-M08, P1-M14 & P1-M15: Meteo velocità + Ventoincoda prima di Paralisi, Peloderba ignorabile e tetto Difese a 12', () => {
    // P1-M08: 4 abilità meteo (+2 Destrezza) anche via volatileAbilityId e applicate prima di Paralisi
    const paralyzedChloro = mkMon2B({
      abilityId: 'overgrow',
      volatileAbilityId: 'clorofilla',
      attributes: { strength: 2, dexterity: 2, vitality: 2, special: 2, insight: 2 },
      statuses: [{ id: 'paralysis', roundsElapsed: 0, treatmentSuccesses: 0 }],
    });
    expect(
      getEffectivePhysicalAttribute(paralyzedChloro, 'dexterity', undefined, { weather: 'sunny' }),
    ).toBe(2); // 2 + 2 (Clorofilla) - 2 (Paralisi) = 2
    expect(
      getEffectivePhysicalAttribute(
        mkMon2B({ abilityId: 'nuotovelox', attributes: { strength: 2, dexterity: 2, vitality: 2, special: 2, insight: 2 } }),
        'dexterity',
        undefined,
        { weather: 'rain' },
      ),
    ).toBe(4);
    const sandRushMon = mkMon2B({
      abilityId: 'remasabbia',
      attributes: { strength: 2, dexterity: 2, vitality: 2, special: 2, insight: 2 },
    });
    expect(
      getEffectivePhysicalAttribute(
        sandRushMon,
        'dexterity',
        undefined,
        { weather: 'sandstorm' },
      ),
    ).toBe(3); // Corebook v3.0 p. 583: Remasabbia concede +1 Destrezza in Tempesta di Sabbia
    expect(
      weatherModule.getWeatherEndOfRoundDamage('sandstorm', sandRushMon, ['Normal'], {
        hasSpecies: true,
      }).damage,
    ).toBe(0);
    expect(
      weatherModule.getWeatherEndOfRoundDamage(
        'sandstorm',
        mkMon2B({ abilityId: 'overgrow' }),
        ['Normal'],
        { hasSpecies: true },
      ).damage,
    ).toBe(1);
    expect(
      getEffectivePhysicalAttribute(
        mkMon2B({ abilityId: 'spalaneve', attributes: { strength: 2, dexterity: 2, vitality: 2, special: 2, insight: 2 } }),
        'dexterity',
        undefined,
        { weather: 'hail' },
      ),
    ).toBe(4);

    // Ventoincoda (+2) applicato PRIMA della Paralisi (-2): dex 1 + 2 - 2 = 1 (non 0 + 2 = 2!)
    const paralyzedSlow = mkMon2B({
      attributes: { strength: 2, dexterity: 1, vitality: 2, special: 2, insight: 2 },
      statuses: [{ id: 'paralysis', roundsElapsed: 0, treatmentSuccesses: 0 }],
    });
    const twStats = calculateDerivedStats(paralyzedSlow, mkSpecies2B(), 'videogame', undefined, {
      tailwindActive: true,
    });
    expect(twStats.effectiveDexterity).toBe(1);

    // P1-M14: Peloderba ignorabile con ignoreDefenderAbility: true
    const grassPeltMon = mkMon2B({ abilityId: 'peloderba' });
    const sp = mkSpecies2B();
    const withPelt = calculateDerivedStats(grassPeltMon, sp, 'videogame', undefined, {
      terrain: 'grassy',
    });
    const ignoredPelt = calculateDerivedStats(grassPeltMon, sp, 'videogame', undefined, {
      terrain: 'grassy',
      ignoreDefenderAbility: true,
    });
    expect(withPelt.effectiveDefense).toBe(ignoredPelt.effectiveDefense + 2);

    // P1-M15: Tetto Difese allineato a resolveCombatStatCap (10 Starter-Master, 12 Campione, illimitato Mega)
    expect(clampCombatStat(15)).toBe(10);
    expect(clampDefenseStat(15)).toBe(10);
    expect(clampDefenseStat(15, 12)).toBe(12);
    expect(clampDefenseStat(15, Number.POSITIVE_INFINITY)).toBe(15);
    const tankMon = mkMon2B({
      rank: 'master', // flatStatBonus +3, attributeLimitBonus 0 -> cap 10
      abilityId: 'peloderba',
      attributes: { strength: 2, dexterity: 2, vitality: 7, special: 2, insight: 7 },
    });
    const tankDerived = calculateDerivedStats(
      tankMon,
      sp,
      'videogame',
      { defense: 3, spDefense: 3 },
      { terrain: 'grassy' },
    );
    expect(tankDerived.effectiveDefense).toBe(10);
    expect(tankDerived.effectiveSpDefense).toBe(10);

    const championTank = mkMon2B({
      rank: 'champion', // flatStatBonus +3, attributeLimitBonus +2 -> cap 12
      abilityId: 'peloderba',
      attributes: { strength: 2, dexterity: 2, vitality: 7, special: 2, insight: 7 },
    });
    const championDerived = calculateDerivedStats(
      championTank,
      sp,
      'videogame',
      { defense: 3, spDefense: 3 },
      { terrain: 'grassy' },
    );
    expect(championDerived.effectiveDefense).toBe(12);
    expect(championDerived.effectiveSpDefense).toBe(12);
  });
});

describe('Wave 2 — Blocco 2C: Combattimento Corebook — Precisione, Danni, Sopravvivenza & Reazioni', () => {
  const itemsMap2C = Object.fromEntries(
    (itemsData as ItemData[]).map((i) => [i.id, i]),
  ) as Record<string, ItemData>;

  function mkMon2C(overrides: Partial<PokemonInstance> = {}): PokemonInstance {
    return {
      instanceId: 'mon-2c',
      speciesId: 'test-2c',
      nickname: 'Tester',
      rank: 'starter',
      abilityId: 'none',
      nature: 'Seria',
      attributes: {
        strength: 3,
        dexterity: 3,
        vitality: 3,
        special: 3,
        insight: 3,
      },
      socialAttributes: { tough: 1, cool: 1, beauty: 1, cute: 1, clever: 1 },
      skills: { brawl: 2, channel: 2, clash: 2, evasion: 2, alert: 2, athletic: 2 },
      currentHp: 7,
      currentWill: 5,
      trainingPoints: 0,
      happiness: 2,
      loyalty: 3,
      knownMoveIds: [],
      statuses: [],
      ...overrides,
    };
  }

  function mkSpecies2C(
    overrides: Partial<PokemonSpecies> = {},
  ): PokemonSpecies {
    return {
      id: 'test-2c',
      dexNumber: 999,
      name: 'Testmon',
      types: ['Normal'],
      baseHp: 4,
      suggestedRank: 'starter',
      evolutiveStage: 'Final',
      evolutionInfoIt: '',
      heightM: 1,
      weightKg: 30,
      attributes: {
        strength: { min: 1, max: 7 },
        dexterity: { min: 1, max: 7 },
        vitality: { min: 1, max: 7 },
        special: { min: 1, max: 7 },
        insight: { min: 1, max: 7 },
      },
      abilities: [],
      descriptionIt: '',
      learnset: [],
      ...overrides,
    };
  }

  function mkMove2C(overrides: Partial<MoveData> = {}): MoveData {
    return {
      id: 'test-move',
      name: 'Test Move',
      nameIt: 'Mossa Test',
      type: 'Normal',
      category: 'Physical',
      power: 2,
      accuracyAttributes: ['dexterity'],
      accuracySkills: ['brawl'],
      target: 'single',
      effectIt: '',
      ...overrides,
    };
  }

  it('P1-C04 / P1-M19 / P1-C07 / P1-D07 / P1-M06: Precisione con terreno, volatileAbility, Rompiforma, Maledizione e Corpo Aureo', () => {
    const sp = mkSpecies2C({ types: ['Fire'] });
    const moveDex = mkMove2C({
      id: 'palla-clima',
      nameIt: 'Palla Clima',
      type: 'Normal',
      category: 'Special',
      accuracyAttributes: ['dexterity'],
      accuracySkills: ['channel'],
    });

    // Terrain Electric + volatileAbilityId surge-surfer -> +2 Dex in accuracy pool
    const surfer = mkMon2C({
      abilityId: 'none',
      volatileAbilityId: 'codasurf',
    });
    const accNoTerrain = calculateAccuracyPool({
      attacker: surfer,
      attackerSpecies: sp,
      move: moveDex,
      actionNumber: 1,
      defenseMode: 'videogame',
      terrain: 'none',
    });
    const accElectric = calculateAccuracyPool({
      attacker: surfer,
      attackerSpecies: sp,
      move: moveDex,
      actionNumber: 1,
      defenseMode: 'videogame',
      terrain: 'electric',
    });
    expect(accElectric.attributeValue).toBe(accNoTerrain.attributeValue + 2);
    expect(accElectric.dicePool).toBe(accNoTerrain.dicePool + 2);

    // P1-M19: Intricopiedi (tangled-feet) resta attivo contro Rompiforma ma è ignorato da Teravolt
    const confusedDefender = mkMon2C({
      abilityId: 'tangled-feet',
      statuses: [{ id: 'confusion', roundsElapsed: 0, treatmentSuccesses: 0 }],
    });
    const normalAtk = calculateAccuracyPool({
      attacker: mkMon2C({ abilityId: 'none' }),
      attackerSpecies: sp,
      defender: confusedDefender,
      move: moveDex,
      actionNumber: 1,
      defenseMode: 'videogame',
    });
    const moldAtk = calculateAccuracyPool({
      attacker: mkMon2C({ abilityId: 'rompiforma' }),
      attackerSpecies: sp,
      defender: confusedDefender,
      move: moveDex,
      actionNumber: 1,
      defenseMode: 'videogame',
    });
    const teravoltAtk = calculateAccuracyPool({
      attacker: mkMon2C({ abilityId: 'teravolt' }),
      attackerSpecies: sp,
      defender: confusedDefender,
      move: moveDex,
      actionNumber: 1,
      defenseMode: 'videogame',
    });
    expect(normalAtk.tangledFeetPenalty).toBe(2);
    expect(moldAtk.tangledFeetPenalty).toBe(2);
    expect(teravoltAtk.tangledFeetPenalty).toBe(0);

    // P1-D07: Maledizione Spettro (-1 successo al tiro di Precisione)
    const cursedMon = mkMon2C({ isCursed: true });
    const cursedAcc = calculateAccuracyPool({
      attacker: cursedMon,
      attackerSpecies: sp,
      move: moveDex,
      actionNumber: 1,
      defenseMode: 'videogame',
    });
    expect(cursedAcc.cursedPenalty).toBe(1);
    expect(cursedAcc.removedSuccesses).toBe(1);
    expect(cursedAcc.formulaText).toContain('Maledizione');

    // P1-C07: Palla Clima sotto Sole (Fire) beneficia dell'immunità al dolore di Aiutofuoco
    const woundedBlaze = mkMon2C({ abilityId: 'blaze', currentHp: 2 });
    const accNoSun = calculateAccuracyPool({
      attacker: woundedBlaze,
      attackerSpecies: sp,
      move: moveDex,
      actionNumber: 1,
      defenseMode: 'videogame',
      weather: 'none',
    });
    const accSun = calculateAccuracyPool({
      attacker: woundedBlaze,
      attackerSpecies: sp,
      move: moveDex,
      actionNumber: 1,
      defenseMode: 'videogame',
      weather: 'sunny',
    });
    expect(accNoSun.painPenalty).toBeGreaterThan(0);
    expect(accSun.painPenalty).toBe(0);

    // P1-M06: Corpo Aureo blocca mosse Support avversarie in rollAccuracy ma NON target: 'self' ed è ignorato da Rompiforma
    const gholdengo = mkMon2C({ nickname: 'Gholdengo', abilityId: 'corpo-aureo' });
    const foeSupport = mkMove2C({
      id: 'tuononda',
      nameIt: 'Tuononda',
      category: 'Support',
      power: 0,
      target: 'single',
    });
    const selfSupport = mkMove2C({
      id: 'danzaspada',
      nameIt: 'Danzaspada',
      category: 'Support',
      power: 0,
      target: 'self',
    });
    const blockedRoll = rollAccuracy(
      {
        attacker: mkMon2C(),
        attackerSpecies: sp,
        defender: gholdengo,
        move: foeSupport,
        actionNumber: 1,
        defenseMode: 'videogame',
      },
      seqRng([6, 6, 6, 6, 6]),
    );
    expect(blockedRoll.breakdown.blockedByGoodAsGold).toBe(true);
    expect(blockedRoll.hit).toBe(false);

    const selfRoll = rollAccuracy(
      {
        attacker: mkMon2C(),
        attackerSpecies: sp,
        defender: gholdengo,
        move: selfSupport,
        actionNumber: 1,
        defenseMode: 'videogame',
      },
      seqRng([6, 6, 6, 6, 6]),
    );
    expect(selfRoll.breakdown.blockedByGoodAsGold).toBeUndefined();
    expect(selfRoll.hit).toBe(true);

    const moldSupportRoll = rollAccuracy(
      {
        attacker: mkMon2C({ abilityId: 'mold-breaker' }),
        attackerSpecies: sp,
        defender: gholdengo,
        move: foeSupport,
        actionNumber: 1,
        defenseMode: 'videogame',
      },
      seqRng([6, 6, 6, 6, 6]),
    );
    expect(moldSupportRoll.breakdown.blockedByGoodAsGold).toBe(true);
    expect(moldSupportRoll.hit).toBe(false);

    const teravoltSupportRoll = rollAccuracy(
      {
        attacker: mkMon2C({ abilityId: 'teravolt' }),
        attackerSpecies: sp,
        defender: gholdengo,
        move: foeSupport,
        actionNumber: 1,
        defenseMode: 'videogame',
      },
      seqRng([6, 6, 6, 6, 6]),
    );
    expect(teravoltSupportRoll.breakdown.blockedByGoodAsGold).toBeUndefined();
    expect(teravoltSupportRoll.hit).toBe(true);
  });

  it('P1-C03 / P1-C07 / P1-M08 / P1-M14 / P1-M15 / P1-M16 / P1-M17: Pool Danni, terreno, tipo effettivo, tetto difese 12, Rompiforma e Pelledura', () => {
    const fireSp = mkSpecies2C({ types: ['Fire'] });
    const normalSp = mkSpecies2C({ types: ['Normal'] });

    // P1-C03: terrain: 'electric' propagato a getEffectivePhysicalAttribute (dexterity con surge-surfer)
    const dexMove = mkMove2C({
      id: 'attacco-rapido',
      category: 'Physical',
      damageAttributes: ['dexterity'],
      power: 2,
    });
    const surfer = mkMon2C({
      abilityId: 'codasurf',
      attributes: { strength: 2, dexterity: 3, vitality: 3, special: 2, insight: 2 },
    });
    const dmgElectric = calculateDamagePool(
      {
        attacker: surfer,
        attackerSpecies: normalSp,
        defender: mkMon2C(),
        defenderSpecies: normalSp,
        move: dexMove,
        defenseMode: 'videogame',
        terrain: 'electric',
      },
      typeChart,
    );
    expect(dmgElectric.attackStatLabel).toBe('Destrezza');
    expect(dmgElectric.attackStatValue).toBe(5);

    // P1-C07: Palla Clima sotto Sole usa Fire per STAB, Tera Fire e Aiutofuoco
    const weatherBall = mkMove2C({
      id: 'palla-clima',
      nameIt: 'Palla Clima',
      type: 'Normal',
      category: 'Special',
      power: 2,
    });
    const blazeMon = mkMon2C({ abilityId: 'blaze', currentHp: 2 });
    const wbSun = calculateDamagePool(
      {
        attacker: blazeMon,
        attackerSpecies: fireSp,
        defender: mkMon2C(),
        defenderSpecies: normalSp,
        move: weatherBall,
        defenseMode: 'videogame',
        weather: 'sunny',
        attackerTransform: { kind: 'terastallize', teraType: 'Fire' },
      },
      typeChart,
    );
    expect(wbSun.stab).toBe(1);
    expect(wbSun.abilityBonus).toBe(2);
    // Corebook [p. 624]: Tera Fire matching base Fire type adds +5 dice on first move
    const wbSunNoTera = calculateDamagePool(
      {
        attacker: blazeMon,
        attackerSpecies: fireSp,
        defender: mkMon2C(),
        defenderSpecies: normalSp,
        move: weatherBall,
        defenseMode: 'videogame',
        weather: 'sunny',
      },
      typeChart,
    );
    expect(wbSun.rawPool).toBe(wbSunNoTera.rawPool + 5);

    // P1-M08: Clorofilla non duplica il +2 in Precisione (delega a ranks.ts, applicato prima di Paralisi -2)
    const chloroParalyzed = mkMon2C({
      abilityId: 'chlorophyll',
      attributes: { strength: 2, dexterity: 2, vitality: 3, special: 2, insight: 2 },
      statuses: [{ id: 'paralysis', roundsElapsed: 0, treatmentSuccesses: 0 }],
    });
    const accChloro = calculateAccuracyPool({
      attacker: chloroParalyzed,
      attackerSpecies: normalSp,
      move: dexMove,
      actionNumber: 1,
      defenseMode: 'videogame',
      weather: 'sunny',
    });
    // dex 2 + 2 (Clorofilla) - 2 (Paralisi) = 2 (NON 4!)
    expect(accChloro.attributeValue).toBe(2);

    // P1-M14: Peloderba resta attivo contro Rompiforma ma è ignorato da Teravolt sotto Campo Erboso
    const grassPeltDef = mkMon2C({ abilityId: 'peloderba' });
    const dmgVsPelt = calculateDamagePool(
      {
        attacker: mkMon2C(),
        attackerSpecies: normalSp,
        defender: grassPeltDef,
        defenderSpecies: normalSp,
        move: mkMove2C(),
        defenseMode: 'videogame',
        terrain: 'grassy',
      },
      typeChart,
    );
    const dmgMoldVsPelt = calculateDamagePool(
      {
        attacker: mkMon2C({ abilityId: 'mold-breaker' }),
        attackerSpecies: normalSp,
        defender: grassPeltDef,
        defenderSpecies: normalSp,
        move: mkMove2C(),
        defenseMode: 'videogame',
        terrain: 'grassy',
      },
      typeChart,
    );
    const dmgTeravoltVsPelt = calculateDamagePool(
      {
        attacker: mkMon2C({ abilityId: 'teravolt' }),
        attackerSpecies: normalSp,
        defender: grassPeltDef,
        defenderSpecies: normalSp,
        move: mkMove2C(),
        defenseMode: 'videogame',
        terrain: 'grassy',
      },
      typeChart,
    );
    expect(dmgMoldVsPelt.targetDefenseValue).toBe(dmgVsPelt.targetDefenseValue);
    expect(dmgVsPelt.targetDefenseValue).toBe(dmgTeravoltVsPelt.targetDefenseValue + 2);

    // P1-M15: Tetto Difese uniforme a 12 (anche con Tempesta di Sabbia su Roccia + Mega)
    const rockSp = mkSpecies2C({ types: ['Rock'] });
    const rockTank = mkMon2C({
      rank: 'master',
      attributes: { strength: 2, dexterity: 2, vitality: 7, special: 2, insight: 7 },
    });
    const specialMove = mkMove2C({ category: 'Special', type: 'Normal', power: 3 });
    const sandMegaDmg = calculateDamagePool(
      {
        attacker: mkMon2C(),
        attackerSpecies: normalSp,
        defender: rockTank,
        defenderSpecies: rockSp,
        move: specialMove,
        defenseMode: 'videogame',
        weather: 'sandstorm',
        defenderModifiers: { spDefense: 1 },
        defenderTransform: { kind: 'mega' },
      },
      typeChart,
    );
    expect(sandMegaDmg.targetDefenseValue).toBe(12);

    // P1-M16: vitaminHpBonus incluso nel calcolo maxHp di isPinchAbilityActive + supporto Aiutinsetto (Swarm)
    // baseHp 4 + vitality 3 = 7 (half = 3); con vitaminHpBonus 3 -> maxHp = 10 (half = 5); currentHp = 4 attiva Aiutinsetto!
    const bugMove = mkMove2C({ type: 'Bug', category: 'Physical', power: 2 });
    const swarmVit = mkMon2C({
      abilityId: 'aiutinsetto',
      vitaminHpBonus: 3,
      currentHp: 4,
    });
    const swarmNoVit = mkMon2C({
      abilityId: 'aiutinsetto',
      currentHp: 4,
    });
    const dmgSwarmVit = calculateDamagePool(
      {
        attacker: swarmVit,
        attackerSpecies: normalSp,
        defender: mkMon2C(),
        defenderSpecies: normalSp,
        move: bugMove,
        defenseMode: 'videogame',
      },
      typeChart,
    );
    const dmgSwarmNoVit = calculateDamagePool(
      {
        attacker: swarmNoVit,
        attackerSpecies: normalSp,
        defender: mkMon2C(),
        defenderSpecies: normalSp,
        move: bugMove,
        defenseMode: 'videogame',
      },
      typeChart,
    );
    expect(dmgSwarmVit.abilityBonus).toBe(2);
    expect(dmgSwarmNoVit.abilityBonus).toBe(0);

    // P1-M17: Pelledura (marvel-scale) NON si attiva con la sola Confusione, SI attiva con Burn1
    const msConfused = mkMon2C({
      abilityId: 'marvel-scale',
      statuses: [{ id: 'confusion', roundsElapsed: 0, treatmentSuccesses: 0 }],
    });
    const msBurned = mkMon2C({
      abilityId: 'marvel-scale',
      statuses: [{ id: 'burn1', roundsElapsed: 0, treatmentSuccesses: 0 }],
    });
    const dmgMsConfused = calculateDamagePool(
      {
        attacker: mkMon2C(),
        attackerSpecies: normalSp,
        defender: msConfused,
        defenderSpecies: normalSp,
        move: mkMove2C(),
        defenseMode: 'videogame',
      },
      typeChart,
    );
    const dmgMsBurned = calculateDamagePool(
      {
        attacker: mkMon2C(),
        attackerSpecies: normalSp,
        defender: msBurned,
        defenderSpecies: normalSp,
        move: mkMove2C(),
        defenseMode: 'videogame',
      },
      typeChart,
    );
    expect(dmgMsBurned.targetDefenseValue).toBe(dmgMsConfused.targetDefenseValue + 2);
  });

  it('P1-M13 / P1-C06 / P1-D06 / P1-D05: ignoreAllImmunities, Antisuono fallback, Contrattacco, damagePoolRolled e Scudoprisma', () => {
    const normalSp = mkSpecies2C({ types: ['Normal'] });
    const grassSp = mkSpecies2C({ types: ['Grass'] });

    // P1-M13: Sonicboom ignora Magidifesa, Vento Propizio e Riparo Completo
    const sonicboom = mkMove2C({
      id: 'sonicboom',
      nameIt: 'Sonicboom',
      type: 'Normal',
      category: 'Special',
      power: 0,
      isWind: true,
    });
    const wonderDef = mkMon2C({ abilityId: 'magidifesa' });
    const sbBreakdown = calculateDamagePool(
      {
        attacker: mkMon2C(),
        attackerSpecies: normalSp,
        defender: wonderDef,
        defenderSpecies: normalSp,
        move: sonicboom,
        defenseMode: 'videogame',
        defenderCover: 'full',
      },
      typeChart,
    );
    expect(sbBreakdown.immune).toBe(false);
    expect(sbBreakdown.fixedDamage).toBe(1);
    expect(sbBreakdown.ignoreAllImmunities).toBe(true);

    // P1-M13: Antisuono usa moveFlags.isSound (anche senza isSound: true sul MoveData)
    const fallbackSound = mkMove2C({
      id: 'granvoce',
      nameIt: 'Granvoce',
      category: 'Special',
      power: 3,
    });
    const soundproofDef = mkMon2C({ abilityId: 'antisuono' });
    const spBreakdown = calculateDamagePool(
      {
        attacker: mkMon2C(),
        attackerSpecies: normalSp,
        defender: soundproofDef,
        defenderSpecies: normalSp,
        move: fallbackSound,
        defenseMode: 'videogame',
      },
      typeChart,
    );
    expect(spBreakdown.immune).toBe(true);
    expect(spBreakdown.typeEffectiveness.labelIt).toContain('Antisuono');

    // P1-C06 / P1-D06: Contrattacco senza attacco compatibile -> fixedDamage: 0 (no fallback); con damagePoolRolled: 6 -> 8 d6
    const counterMove = mkMove2C({
      id: 'contrattacco',
      nameIt: 'Contrattacco',
      type: 'Fight',
      category: 'Physical',
      power: 0,
    });
    const counterFail = rollDamage(
      {
        attacker: mkMon2C(),
        attackerSpecies: normalSp,
        defender: mkMon2C(),
        defenderSpecies: normalSp,
        move: counterMove,
        defenseMode: 'videogame',
      },
      typeChart,
      seqRng([6, 6, 6, 6, 6]),
    );
    expect(counterFail.breakdown.fixedDamage).toBe(0);
    expect(counterFail.finalDamage).toBe(0);
    expect(counterFail.damagePoolRolled).toBe(0);

    const counterOk = rollDamage(
      {
        attacker: mkMon2C(),
        attackerSpecies: normalSp,
        defender: mkMon2C(),
        defenderSpecies: normalSp,
        move: counterMove,
        defenseMode: 'videogame',
        lastDamageTaken: { amount: 2, category: 'physical', damagePoolRolled: 6 },
      },
      typeChart,
      seqRng([6, 6, 6, 6, 6, 6, 6, 6]),
    );
    expect(counterOk.breakdown.finalDicePool).toBe(8);
    expect(counterOk.damagePoolRolled).toBe(8);
    expect(counterOk.finalDamage).toBeGreaterThanOrEqual(8);

    // P1-D05: Scudoprisma riduce di -2 il danno totale finale su mosse Super Efficaci (min 1) e NON è ignorato da Rompiforma
    const fireMove = mkMove2C({
      id: 'braciere',
      type: 'Fire',
      category: 'Special',
      power: 3,
    });
    const prismDef = mkMon2C({ abilityId: 'scudoprisma' });
    const filterDef = mkMon2C({ abilityId: 'filtro' });
    const plainDef = mkMon2C({ abilityId: 'none' });

    const dmgPlain = rollDamage(
      {
        attacker: mkMon2C({ abilityId: 'mold-breaker' }),
        attackerSpecies: normalSp,
        defender: plainDef,
        defenderSpecies: grassSp,
        move: fireMove,
        defenseMode: 'videogame',
      },
      typeChart,
      seqRng([6, 6, 6, 6, 6, 6]),
    );
    const dmgPrismMold = rollDamage(
      {
        attacker: mkMon2C({ abilityId: 'mold-breaker' }),
        attackerSpecies: normalSp,
        defender: prismDef,
        defenderSpecies: grassSp,
        move: fireMove,
        defenseMode: 'videogame',
      },
      typeChart,
      seqRng([6, 6, 6, 6, 6, 6]),
    );
    const dmgFilterMold = rollDamage(
      {
        attacker: mkMon2C({ abilityId: 'mold-breaker' }),
        attackerSpecies: normalSp,
        defender: filterDef,
        defenderSpecies: grassSp,
        move: fireMove,
        defenseMode: 'videogame',
      },
      typeChart,
      seqRng([6, 6, 6, 6, 6, 6]),
    );
    const dmgFilterTeravolt = rollDamage(
      {
        attacker: mkMon2C({ abilityId: 'teravolt' }),
        attackerSpecies: normalSp,
        defender: filterDef,
        defenderSpecies: grassSp,
        move: fireMove,
        defenseMode: 'videogame',
      },
      typeChart,
      seqRng([6, 6, 6, 6, 6, 6]),
    );
    expect(dmgPrismMold.finalDamage).toBe(Math.max(1, dmgPlain.finalDamage - 2));
    expect(dmgPrismMold.formulaSummaryText).toContain('Scudoprisma');
    expect(dmgFilterMold.finalDamage).toBe(dmgPlain.finalDamage - 1);
    expect(dmgFilterTeravolt.finalDamage).toBe(dmgPlain.finalDamage);

    // Minimo 1 danno con Scudoprisma quando il danno prima della riduzione era 2 (1 succ + 1 SE)
    const dmgPrismMin1 = rollDamage(
      {
        attacker: mkMon2C(),
        attackerSpecies: normalSp,
        defender: prismDef,
        defenderSpecies: grassSp,
        move: fireMove,
        defenseMode: 'videogame',
      },
      typeChart,
      seqRng([6, 1, 1, 1, 1, 1]),
    );
    expect(dmgPrismMin1.finalDamage).toBe(1);
  });

  it('P1-C08 / P1-C09 / P1-M01 / P1-M02 / P1-M05 / P1-M18: flusso fixedDamage unificato, Sostituto, hpAfter post-sopravvivenza, Vulneropolizza, contatto e Vento Propizio', () => {
    const normalSp = mkSpecies2C({ types: ['Normal'] });
    const grassSp = mkSpecies2C({ types: ['Grass'] });

    // P1-C08: Ira di Drago (fixedDamage: 2) passa da Fantasmanto -> 0 danni + disguiseBroken; Sonicboom lo bypassa
    const dragonRage = mkMove2C({
      id: 'ira-di-drago',
      nameIt: 'Ira di Drago',
      type: 'Dragon',
      category: 'Special',
      power: 0,
    });
    const mimikyu = mkMon2C({ abilityId: 'fantasmanto', disguiseBroken: false });
    const drVsDisguise = rollDamage(
      {
        attacker: mkMon2C(),
        attackerSpecies: normalSp,
        defender: mimikyu,
        defenderSpecies: normalSp,
        move: dragonRage,
        defenseMode: 'videogame',
      },
      typeChart,
    );
    expect(drVsDisguise.finalDamage).toBe(0);
    expect(drVsDisguise.setDisguiseBroken).toBe(true);

    const sonicboom = mkMove2C({
      id: 'sonicboom',
      nameIt: 'Sonicboom',
      type: 'Normal',
      category: 'Special',
      power: 0,
    });
    const sbVsDisguise = rollDamage(
      {
        attacker: mkMon2C(),
        attackerSpecies: normalSp,
        defender: mimikyu,
        defenderSpecies: normalSp,
        move: sonicboom,
        defenseMode: 'videogame',
      },
      typeChart,
    );
    expect(sbVsDisguise.finalDamage).toBe(1);
    expect(sbVsDisguise.setDisguiseBroken).toBeUndefined();

    // P1-C09: Sostituto attivo sopprime Cartavetro, Palloncino, Vulneropolizza e Fuggifuggi
    const fireContact = mkMove2C({
      id: 'rogodenti',
      type: 'Fire',
      category: 'Physical',
      power: 3,
      isRanged: false,
    });
    const subDefender = mkMon2C({
      abilityId: 'rough-skin',
      heldItem: 'vulneropolizza',
      substituteHp: 2,
      currentHp: 6,
    });
    const dmgVsSub = rollDamage(
      {
        attacker: mkMon2C(),
        attackerSpecies: normalSp,
        defender: subDefender,
        defenderSpecies: grassSp,
        move: fireContact,
        defenseMode: 'videogame',
        itemsMap: itemsMap2C,
      },
      typeChart,
      seqRng([6, 6, 6, 6, 6]),
    );
    expect(dmgVsSub.contactRecoilToAttacker).toBeUndefined();
    expect(dmgVsSub.consumeDefenderWeaknessPolicy).toBeUndefined();

    // P1-C09: hpAfter calcolato DOPO resolveOneHpSurvival (Vigore salva a 1 PS -> Vulneropolizza si attiva; Focalnastro salva a 1 PS -> Fuggifuggi si attiva!)
    const sturdyPolicyDef = mkMon2C({
      abilityId: 'vigore',
      heldItem: 'vulneropolizza',
      currentHp: 2,
    });
    const lethalVsSturdyPolicy = rollDamage(
      {
        attacker: mkMon2C(),
        attackerSpecies: normalSp,
        defender: sturdyPolicyDef,
        defenderSpecies: grassSp,
        move: fireContact,
        defenseMode: 'videogame',
        itemsMap: itemsMap2C,
      },
      typeChart,
      seqRng([6, 6, 6, 6, 6]),
    );
    expect(lethalVsSturdyPolicy.finalDamage).toBeGreaterThanOrEqual(2);
    expect(lethalVsSturdyPolicy.consumeDefenderWeaknessPolicy).toBe(true);

    const sashExitDef = mkMon2C({
      abilityId: 'fuggifuggi',
      heldItem: 'focalnastro',
      currentHp: 5, // maxHp 7 -> threshold 3; 5 > 3 e post-survival hpAfter = 1 <= 3
    });
    const lethalVsSashExit = rollDamage(
      {
        attacker: mkMon2C({ attributes: { strength: 7, dexterity: 3, vitality: 3, special: 3, insight: 3 } }),
        attackerSpecies: normalSp,
        defender: sashExitDef,
        defenderSpecies: grassSp,
        move: fireContact,
        defenseMode: 'videogame',
        itemsMap: itemsMap2C,
      },
      typeChart,
      seqRng([6, 6, 6, 6, 6, 6, 6, 6, 6, 6]),
    );
    expect(lethalVsSashExit.triggerDefenderPivot).toBe(true);

    // P1-M18: Vulneropolizza controlla superefficacia pura anche se Filtro azzera typeMod (+1 -> 0)
    const filterPolicyDef = mkMon2C({
      abilityId: 'filtro',
      heldItem: 'vulneropolizza',
      currentHp: 7,
    });
    const filterPolicyHit = rollDamage(
      {
        attacker: mkMon2C(),
        attackerSpecies: normalSp,
        defender: filterPolicyDef,
        defenderSpecies: grassSp,
        move: fireContact,
        defenseMode: 'videogame',
        itemsMap: itemsMap2C,
      },
      typeChart,
      seqRng([6, 1, 1, 1, 1]),
    );
    expect(filterPolicyHit.typeModifierApplied).toBe(0);
    expect(filterPolicyHit.consumeDefenderWeaknessPolicy).toBe(true);

    // P1-M01: rollDamage non tira più stati da contatto (static/flame-body), lasciando solo Cartavetro/Bitorzolelmo
    const staticDef = mkMon2C({ abilityId: 'static' });
    const hitStatic = rollDamage(
      {
        attacker: mkMon2C(),
        attackerSpecies: normalSp,
        defender: staticDef,
        defenderSpecies: normalSp,
        move: mkMove2C({ category: 'Physical', isRanged: false }),
        defenseMode: 'videogame',
      },
      typeChart,
      seqRng([6, 6, 6, 6, 6]),
    );
    expect(hitStatic.staticAbilityRoll).toBeUndefined();

    // P1-M05: Vento Propizio bloccato da Rompiforma sia in rollDamage che in resolvePostMoveEffects
    const gustMove = mkMove2C({
      id: 'gust',
      nameIt: 'Raffica',
      type: 'Flying',
      category: 'Special',
      power: 2,
    });
    const windRiderDef = mkMon2C({ abilityId: 'vento-propizio' });
    const normalWind = rollDamage(
      {
        attacker: mkMon2C(),
        attackerSpecies: normalSp,
        defender: windRiderDef,
        defenderSpecies: normalSp,
        move: gustMove,
        defenseMode: 'videogame',
      },
      typeChart,
      seqRng([6, 6, 6, 6]),
    );
    expect(normalWind.finalDamage).toBe(0);
    expect(normalWind.defenderStatBoosts?.strength).toBe(1);

    const moldWind = rollDamage(
      {
        attacker: mkMon2C({ abilityId: 'mold-breaker' }),
        attackerSpecies: normalSp,
        defender: windRiderDef,
        defenderSpecies: normalSp,
        move: gustMove,
        defenseMode: 'videogame',
      },
      typeChart,
      seqRng([6, 6, 6, 6]),
    );
    expect(moldWind.finalDamage).toBeGreaterThan(0);
    expect(moldWind.defenderStatBoosts?.strength).toBeUndefined();

    const postWindMold = resolvePostMoveEffects({
      move: gustMove,
      damageDealt: moldWind.finalDamage,
      attacker: mkMon2C({ abilityId: 'mold-breaker' }),
      defender: windRiderDef,
    });
    expect(postWindMold.defenderStatBoosts?.strength).toBeUndefined();
  });

  it('P1-C16 / P1-D01 / P1-D02: Sopravvivenza 1 PS — Vigore (1/Scena + Mold Breaker), Focalnastro (qualsiasi HP>=1) e Bandana (da 1 PS)', () => {
    const sp = mkSpecies2C();

    // Vigore resiste anche da 1 PS contro OHKO e imposta sturdyUsedThisScene: true
    const sturdyMon = mkMon2C({ abilityId: 'vigore', currentHp: 1 });
    const ohkoSaved = applyDamageToPokemon(sturdyMon, sp, 1, 'videogame', {
      isOhko: true,
    });
    expect(ohkoSaved.sturdyTriggered).toBe(true);
    expect(ohkoSaved.updatedPokemon.currentHp).toBe(1);
    expect(ohkoSaved.updatedPokemon.sturdyUsedThisScene).toBe(true);

    // Rompiforma bypassa Vigore
    const moldBypass = applyDamageToPokemon(sturdyMon, sp, 5, 'videogame', {
      attacker: mkMon2C({ abilityId: 'teravolt' }),
    });
    expect(moldBypass.sturdyTriggered).toBe(false);
    expect(moldBypass.fainted).toBe(true);
    expect(moldBypass.updatedPokemon.currentHp).toBe(0);

    // Focalnastro salva da 1 PS (qualsiasi currentHp >= 1), rimuove heldItem con delete
    const sashAtOne = mkMon2C({ heldItem: 'focalnastro', currentHp: 1 });
    const sashSaved = applyDamageToPokemon(sashAtOne, sp, 5, 'videogame', {
      itemsMap: itemsMap2C,
    });
    expect(sashSaved.focusSashTriggered).toBe(true);
    expect(sashSaved.consumeFocusSash).toBe(true);
    expect(sashSaved.updatedPokemon.currentHp).toBe(1);
    expect('heldItem' in sashSaved.updatedPokemon).toBe(false);
    expect(sashSaved.updatedPokemon.itemConsumedInBattle).toBe(true);

    // Bandana funziona anche da currentHp === 1 (4-6 salva senza consumare; 1-3 KO)
    const bandAtOne = mkMon2C({ heldItem: 'bandana', currentHp: 1 });
    const bandSaved = applyDamageToPokemon(bandAtOne, sp, 5, 'videogame', {
      itemsMap: itemsMap2C,
      rng: seqRng([5]),
    });
    expect(bandSaved.focusBandTriggered).toBe(true);
    expect(bandSaved.updatedPokemon.currentHp).toBe(1);
    expect(bandSaved.updatedPokemon.heldItem).toBe('bandana');

    const bandFailed = applyDamageToPokemon(bandAtOne, sp, 5, 'videogame', {
      itemsMap: itemsMap2C,
      rng: seqRng([2]),
    });
    expect(bandFailed.focusBandTriggered).toBeUndefined();
    expect(bandFailed.fainted).toBe(true);
    expect(bandFailed.updatedPokemon.currentHp).toBe(0);
  });

  it('P1-M09 / P1-M11: Multi-colpo stateful (Sostituto, Focalnastro, KO immediato, Baccacedro) e Reazioni contestuali', () => {
    const sp = mkSpecies2C();
    const attacker = mkMon2C({
      attributes: { strength: 5, dexterity: 5, vitality: 3, special: 3, insight: 3 },
      skills: { brawl: 4, channel: 2, clash: 2, evasion: 2, alert: 2, athletic: 2 },
    });
    const multiMove = mkMove2C({
      id: 'doppiasberla',
      nameIt: 'Doppiasberla',
      power: 3,
      effectIt: 'Azione Doppia',
    });

    // Multi-colpo rompe Sostituto al colpo 1 (0 danni ai PS) e colpisce i PS reali al colpo 2
    const subDef = mkMon2C({ substituteHp: 2, currentHp: 7 });
    const subMulti = resolveMultiHitAttack(
      {
        attacker,
        attackerSpecies: sp,
        defender: subDef,
        move: multiMove,
        actionNumber: 1,
        defenseMode: 'videogame',
      },
      {
        attacker,
        attackerSpecies: sp,
        defender: subDef,
        defenderSpecies: sp,
        move: multiMove,
        defenseMode: 'videogame',
        itemsMap: itemsMap2C,
      },
      2,
      typeChart,
      seqRng([6]),
    );
    expect(subMulti.hitsAttempted).toBe(2);
    expect(subMulti.hitsLanded).toBe(2);
    expect(subMulti.updatedDefender?.substituteHp ?? 0).toBe(0);
    expect(subMulti.updatedDefender!.currentHp).toBeLessThan(7);

    // Multi-colpo con Focalnastro: colpo 1 lascia a 1 PS e consuma Focalnastro, colpo 2 manda KO e ferma la sequenza (2/5)
    const sashDef = mkMon2C({ heldItem: 'focalnastro', currentHp: 2 });
    const sashMulti = resolveMultiHitAttack(
      {
        attacker,
        attackerSpecies: sp,
        defender: sashDef,
        move: multiMove,
        actionNumber: 1,
        defenseMode: 'videogame',
      },
      {
        attacker,
        attackerSpecies: sp,
        defender: sashDef,
        defenderSpecies: sp,
        move: multiMove,
        defenseMode: 'videogame',
        itemsMap: itemsMap2C,
      },
      5,
      typeChart,
      seqRng([6]),
    );
    expect(sashMulti.hitsAttempted).toBe(2);
    expect(sashMulti.defenderFainted).toBe(true);
    expect(sashMulti.updatedDefender?.currentHp).toBe(0);
    expect('heldItem' in sashMulti.updatedDefender!).toBe(false);

    // P1-M11: resolveReaction propaga meteo/terreno/tailwind + Tera + getEffectiveMoveType + volatileAbilityId
    const fastDef = mkMon2C({
      abilityId: 'none',
      volatileAbilityId: 'codasurf',
      attributes: { strength: 2, dexterity: 3, vitality: 3, special: 2, insight: 2 },
      skills: { evasion: 2, clash: 2 },
    });
    const evaBase = resolveReaction(
      'evasion',
      fastDef,
      sp,
      sp,
      1,
      multiMove,
      'videogame',
      typeChart,
      {},
      seqRng([6]),
    );
    const evaBoosted = resolveReaction(
      'evasion',
      fastDef,
      sp,
      sp,
      1,
      multiMove,
      'videogame',
      typeChart,
      { terrain: 'electric', defenderTailwindActive: true },
      seqRng([6]),
    );
    // +2 codasurf +2 tailwind = +4 dadi Evasione
    expect(evaBoosted.dicePool).toBe(evaBase.dicePool + 4);

    // Clash: Palla Clima sotto Sole (Fire) vs difensore Tera Grass -> 1 + 1 = 2 danni al difensore
    const weatherBall = mkMove2C({
      id: 'palla-clima',
      type: 'Normal',
      category: 'Special',
      power: 2,
    });
    const groundClash = mkMove2C({
      id: 'terremoto',
      type: 'Ground',
      category: 'Physical',
      power: 3,
    });
    const balloonAttacker = mkMon2C({ heldItem: 'palloncino' });
    const clashRes = resolveReaction(
      'clash',
      fastDef,
      sp,
      sp,
      1,
      weatherBall,
      'videogame',
      typeChart,
      {
        clashMove: groundClash,
        attacker: balloonAttacker,
        weather: 'sunny',
        defenderTransform: { kind: 'terastallize', teraType: 'Grass' },
      },
      seqRng([6]),
    );
    expect(clashRes.succeeded).toBe(true);
    expect(clashRes.clashDamageToDefender).toBe(2);
    expect(clashRes.clashDamageToAttacker).toBe(0);
  });

  it('P1-C01 / P1-M20 / P1-M21: detectMoveTwoTurn, Elettroraggio sotto Pioggia e Nullodifesa su entrambi i lati', () => {
    // P1-C01: "ricarica" non viene più intercettato come sottostringa "carica"
    expect(
      detectMoveTwoTurn(mkMove2C({ effectIt: 'Richiede 1 turno di ricarica.' })),
    ).toBe('recharge');
    expect(
      detectMoveTwoTurn(mkMove2C({ effectIt: 'Mossa caricata: colpisce al turno 2.' })),
    ).toBe('charge');
    expect(
      detectMoveTwoTurn(mkMove2C({ effectIt: 'Il Pokémon carica energia al turno 1.' })),
    ).toBe('charge');
    expect(
      detectMoveTwoTurn(mkMove2C({ effectIt: 'Va Fuori Tiro in volo.' })),
    ).toBe('outOfRange');

    // P1-M20: Elettroraggio (+1 Speciale turno 1, salta carica sotto Pioggia)
    const electroShot = mkMove2C({
      id: 'elettroraggio',
      nameIt: 'Elettroraggio',
      type: 'Electric',
      category: 'Special',
      power: 4,
    });
    const esDry = evaluateTwoTurnMoveStart({ move: electroShot, weather: 'none' });
    expect(esDry.isTwoTurn).toBe(true);
    expect(esDry.skipCharge).toBe(false);
    expect(esDry.turn1SelfBuffs).toEqual([
      { target: 'self', stat: 'special', delta: 1 },
    ]);

    const esRain = evaluateTwoTurnMoveStart({ move: electroShot, weather: 'rain' });
    expect(esRain.isTwoTurn).toBe(true);
    expect(esRain.skipCharge).toBe(true);
    expect(esRain.turn1SelfBuffs).toEqual([
      { target: 'self', stat: 'special', delta: 1 },
    ]);

    // Corebook v3.0 ITA [p. 84, 576]: Nullodifesa (su difensore o attaccante) NON bypassa Fuori Tiro
    const flyingDefender = mkMon2C({
      abilityId: 'nullodifesa',
      outOfRange: { moveId: 'volo', moveNameIt: 'Volo', zone: 'sky', startedRound: 1 },
    });
    const tackle = mkMove2C({ id: 'azione', nameIt: 'Azione', neverMiss: false });
    expect(checkOutOfRangeIntangibility(flyingDefender, tackle)).toMatchObject({
      canHit: false,
      isVulnerableHit: false,
    });

    const normalFlying = mkMon2C({
      abilityId: 'none',
      outOfRange: { moveId: 'volo', moveNameIt: 'Volo', zone: 'sky', startedRound: 1 },
    });
    expect(
      checkOutOfRangeIntangibility(normalFlying, tackle, {
        attacker: mkMon2C({ abilityId: 'none', volatileAbilityId: 'no-guard' }),
      }),
    ).toMatchObject({
      canHit: false,
      isVulnerableHit: false,
    });
    expect(checkOutOfRangeIntangibility(normalFlying, tackle)).toMatchObject({
      canHit: false,
      isVulnerableHit: false,
    });
  });

  it('P1-C17 / P1-M06 / P1-M12: Preview Vento/Suono/Corpo Aureo, PostMove Corpo Aureo, Fuga e Arroganza con volatileAbilityId', () => {
    const sp = mkSpecies2C();

    // P1-C17: gust (EN) e raffica (IT) riconosciute come vento; granvoce riconosciuta come suono anche senza isSound
    const windRider = mkMon2C({ abilityId: 'vento-propizio' });
    expect(
      getMoveEffectivenessPreview(
        { id: 'gust', type: 'Flying', category: 'Special' },
        windRider,
        sp,
        typeChart,
      ).tag,
    ).toBe('immune');

    const soundproof = mkMon2C({ abilityId: 'antisuono' });
    expect(
      getMoveEffectivenessPreview(
        { id: 'granvoce', type: 'Normal', category: 'Special' },
        soundproof,
        sp,
        typeChart,
      ).tag,
    ).toBe('immune');

    // P1-M06: Preview Corpo Aureo blocca target: 'single', non target: 'self'; resolvePostMoveEffects blocca Parassiseme salvo Rompiforma
    const gholdengo = mkMon2C({ abilityId: 'corpo-aureo' });
    expect(
      getMoveEffectivenessPreview(
        { id: 'danzaspada', type: 'Normal', category: 'Support', target: 'self' },
        gholdengo,
        sp,
        typeChart,
      ).tag,
    ).toBe('none');
    expect(
      getMoveEffectivenessPreview(
        { id: 'parassiseme', type: 'Grass', category: 'Support', target: 'single' },
        gholdengo,
        sp,
        typeChart,
      ).tag,
    ).toBe('immune');

    const leechSeed = mkMove2C({
      id: 'parassiseme',
      nameIt: 'Parassiseme',
      type: 'Grass',
      category: 'Support',
      power: 0,
      target: 'single',
    });
    const postBlocked = resolvePostMoveEffects({
      move: leechSeed,
      damageDealt: 0,
      attacker: mkMon2C(),
      defender: gholdengo,
      defenderTypes: ['Steel', 'Ghost'],
    });
    expect(postBlocked.blockedByGoodAsGold).toBe(true);
    expect(postBlocked.applyLeechSeedToDefender).toBeUndefined();

    const postMold = resolvePostMoveEffects({
      move: leechSeed,
      damageDealt: 0,
      attacker: mkMon2C({ abilityId: 'mold-breaker' }),
      defender: gholdengo,
      defenderTypes: ['Steel', 'Ghost'],
    });
    expect(postMold.blockedByGoodAsGold).toBe(true);
    expect(postMold.applyLeechSeedToDefender).toBeUndefined();

    const postTeravolt = resolvePostMoveEffects({
      move: leechSeed,
      damageDealt: 0,
      attacker: mkMon2C({ abilityId: 'teravolt' }),
      defender: gholdengo,
      defenderTypes: ['Steel', 'Ghost'],
    });
    expect(postTeravolt.blockedByGoodAsGold).toBeUndefined();
    expect(postTeravolt.applyLeechSeedToDefender).toBe(true);

    // P1-M12: volatileAbilityId su rollFleeAttempt, evaluateWildEscape (e Palla Fumo itemKnockedOff) e resolveMoxieOnKo
    const volatileRunner = mkMon2C({
      abilityId: 'none',
      volatileAbilityId: 'fugafacile',
      trappedRounds: 3,
    });
    const opp = mkMon2C({ nickname: 'Rivale' });
    expect(rollFleeAttempt(volatileRunner, opp, seqRng([1])).escaped).toBe(true);
    const wildEsc = evaluateWildEscape(volatileRunner, opp, { rng: seqRng([1]) });
    expect(wildEsc.escaped).toBe(true);
    expect(wildEsc.autoEscapeSource).toBe('run-away');

    const knockedSmoke = mkMon2C({
      heldItem: 'palla-fumo',
      itemKnockedOff: true,
    });
    const knockedEsc = evaluateWildEscape(knockedSmoke, opp, { rng: seqRng([1, 1, 1, 1, 1, 6, 6, 6, 6, 6]) });
    expect(knockedEsc.autoEscapeSource).toBeUndefined();

    const volatileMoxie = mkMon2C({
      abilityId: 'none',
      volatileAbilityId: 'arroganza',
    });
    const moxieRes = resolveMoxieOnKo({
      attacker: volatileMoxie,
      defenderHpAfter: 0,
    });
    expect(moxieRes.triggered).toBe(true);
    expect(moxieRes.netStrength).toBe(1);
  });
});

describe('Wave 2 — Blocco 2D: Stati, Fine Round, Trappole Corebook & Multi-Battaglia', () => {
  const mkSpecies2D = (
    overrides: Partial<PokemonSpecies> = {},
  ): PokemonSpecies => ({
    id: 'test-sp-2d',
    dexNumber: 997,
    name: 'TestMon2D',
    types: ['Normal'],
    baseHp: 8,
    suggestedRank: 'standard',
    evolutiveStage: 'Final',
    evolutionInfoIt: '',
    heightM: 1,
    weightKg: 35,
    attributes: {
      strength: { min: 1, max: 5 },
      dexterity: { min: 1, max: 5 },
      vitality: { min: 1, max: 5 },
      special: { min: 1, max: 5 },
      insight: { min: 1, max: 5 },
    },
    abilities: ['overgrow'],
    descriptionIt: '',
    learnset: [],
    ...overrides,
  });

  const mkMon2D = (
    overrides: Partial<PokemonInstance> = {},
  ): PokemonInstance => ({
    instanceId: 'mon-2d',
    speciesId: 'test-sp-2d',
    nickname: 'Tester2D',
    rank: 'standard',
    abilityId: 'overgrow',
    nature: 'Seria',
    isAlpha: false,
    isWild: false,
    attributes: { strength: 3, dexterity: 3, vitality: 2, special: 3, insight: 3 },
    socialAttributes: { tough: 1, cool: 1, beauty: 1, cute: 1, clever: 1 },
    skills: { brawl: 2, clash: 2, evasion: 2, channel: 2, alert: 1 },
    currentHp: 10,
    currentWill: 6,
    trainingPoints: 0,
    happiness: 2,
    loyalty: 2,
    knownMoveIds: ['azione'],
    statuses: [],
    ...overrides,
  });

  const mkMove2D = (overrides: Partial<MoveData> = {}): MoveData => ({
    id: 'test-move-2d',
    name: 'Test Move 2D',
    nameIt: 'Mossa Test 2D',
    type: 'Normal',
    category: 'Physical',
    power: 2,
    accuracyAttributes: ['strength'],
    accuracySkills: ['brawl'],
    effectIt: '',
    target: 'single',
    ...overrides,
  });

  const baseBf2D = {
    terrain: 'none' as const,
    attackerHazards: [],
    defenderHazards: [],
    attackerScreens: [],
    defenderScreens: [],
    attackerChargingMoveId: null,
    defenderChargingMoveId: null,
    attackerMustRecharge: false,
    defenderMustRecharge: false,
  };

  it('P1-C11 & P1-D10 (inflictStatus): guardia KO, blocco riapplicazione senza reset, Velencura/Antifuoco e iceBlockHp=5 su frozen', () => {
    const sp = mkSpecies2D();

    // Guardia KO
    const koRes = inflictStatus(mkMon2D({ currentHp: 0 }), sp, 'burn1');
    expect(koRes.applied).toBe(false);
    expect(koRes.appliedId).toBeNull();
    expect(koRes.immediateDamage).toBe(0);
    expect(koRes.updatedPokemon.statuses).toHaveLength(0);

    // Non-scalabile già presente (paralysis): non resetta roundsElapsed/treatmentSuccesses
    const paralyzed = mkMon2D({
      statuses: [{ id: 'paralysis', roundsElapsed: 3, treatmentSuccesses: 2 }],
    });
    const rePara = inflictStatus(paralyzed, sp, 'paralysis');
    expect(rePara.applied).toBe(false);
    expect(rePara.appliedId).toBeNull();
    expect(rePara.updatedPokemon.statuses[0]).toEqual({
      id: 'paralysis',
      roundsElapsed: 3,
      treatmentSuccesses: 2,
    });

    // burn3 e badlyPoisoned già al grado massimo: non resettano né infliggono nuovo immediateDamage
    const maxBurn = mkMon2D({
      currentHp: 10,
      statuses: [{ id: 'burn3', roundsElapsed: 2, treatmentSuccesses: 4 }],
    });
    const reBurn3 = inflictStatus(maxBurn, sp, 'burn1');
    expect(reBurn3.applied).toBe(false);
    expect(reBurn3.appliedId).toBeNull();
    expect(reBurn3.immediateDamage).toBe(0);
    expect(reBurn3.updatedPokemon.currentHp).toBe(10);
    expect(reBurn3.updatedPokemon.statuses[0].roundsElapsed).toBe(2);
    expect(reBurn3.updatedPokemon.statuses[0].treatmentSuccesses).toBe(4);

    const maxPoison = mkMon2D({
      currentHp: 10,
      statuses: [{ id: 'badlyPoisoned', roundsElapsed: 2, treatmentSuccesses: 1 }],
    });
    const reBadly = inflictStatus(maxPoison, sp, 'poison');
    expect(reBadly.applied).toBe(false);
    expect(reBadly.appliedId).toBeNull();
    expect(reBadly.immediateDamage).toBe(0);
    expect(reBadly.updatedPokemon.statuses[0].roundsElapsed).toBe(2);

    // Velencura esclude danno immediato su Veleno / Intossicazione
    const phMon = mkMon2D({ abilityId: 'poison-heal', currentHp: 10 });
    const phRes = inflictStatus(phMon, sp, 'poison');
    expect(phRes.applied).toBe(true);
    expect(phRes.appliedId).toBe('poison');
    expect(phRes.immediateDamage).toBe(0);
    expect(phRes.updatedPokemon.currentHp).toBe(10);

    // Antifuoco: 0 danni su burn1 e burn2, 3 danni su burn3
    const hpMon = mkMon2D({ abilityId: 'heatproof', currentHp: 10 });
    const hpB1 = inflictStatus(hpMon, sp, 'burn1');
    expect(hpB1.immediateDamage).toBe(0);
    const hpB2 = inflictStatus(hpB1.updatedPokemon, sp, 'burn1');
    expect(hpB2.appliedId).toBe('burn2');
    expect(hpB2.immediateDamage).toBe(0);
    const hpB3 = inflictStatus(hpB2.updatedPokemon, sp, 'burn1');
    expect(hpB3.appliedId).toBe('burn3');
    expect(hpB3.immediateDamage).toBe(3);
    expect(hpB3.updatedPokemon.currentHp).toBe(7);

    // Congelamento inizializza blocco di ghiaccio da 5 PS
    const frzRes = inflictStatus(mkMon2D(), sp, 'frozen');
    expect(frzRes.applied).toBe(true);
    expect(frzRes.appliedId).toBe('frozen');
    expect(frzRes.updatedPokemon.statuses[0]).toEqual({
      id: 'frozen',
      roundsElapsed: 0,
      treatmentSuccesses: 0,
      iceBlockHp: 5,
    });
  });

  it('P1-C10 & P1-D04 (processEndOfRoundStatuses): guardia KO e Velencura con log condizionato + assorbimento totale al 3° Round', () => {
    const sp = mkSpecies2D({ baseHp: 8 }); // maxHp = 8 + 2 = 10

    // Pokémon già KO: 0 danni, 0 eventi (nessun log spurio da meteo/sfere/stati)
    const koMon = mkMon2D({
      currentHp: 0,
      abilityId: 'velencura',
      heldItem: 'fiammosfera',
      statuses: [{ id: 'poison', roundsElapsed: 1, treatmentSuccesses: 0 }],
      perishSongRounds: 1,
    });
    const koTick = processEndOfRoundStatuses(koMon, sp, 'videogame', {
      weather: 'sandstorm',
      terrain: 'grassy',
    });
    expect(koTick.totalDamage).toBe(0);
    expect(koTick.events).toHaveLength(0);
    expect(koTick.updatedPokemon.currentHp).toBe(0);

    // Velencura a PS pieni: nessun log "recupera ... PS" spurio
    const fullPh = mkMon2D({
      abilityId: 'poison-heal',
      currentHp: 10,
      statuses: [{ id: 'poison', roundsElapsed: 0, treatmentSuccesses: 0 }],
    });
    const fullTick = processEndOfRoundStatuses(fullPh, sp, 'videogame');
    expect(fullTick.updatedPokemon.currentHp).toBe(10);
    expect(fullTick.events.some((e) => e.includes('recupera'))).toBe(false);
    expect(fullTick.updatedPokemon.statuses[0].roundsElapsed).toBe(1);

    // Velencura al 3° Round (roundsElapsed 2 -> nextRounds 3): cura +1 PS se ferito e assorbe/rimuove il veleno
    const r3Ph = mkMon2D({
      abilityId: 'velencura',
      currentHp: 7,
      statuses: [{ id: 'badlyPoisoned', roundsElapsed: 2, treatmentSuccesses: 0 }],
    });
    const r3Tick = processEndOfRoundStatuses(r3Ph, sp, 'videogame');
    expect(r3Tick.updatedPokemon.currentHp).toBe(8);
    expect(r3Tick.updatedPokemon.statuses).toHaveLength(0);
    expect(r3Tick.events.some((e) => e.includes('assorbe e guarisce'))).toBe(true);
    expect(r3Tick.events.some((e) => e.includes('recupera 1 PS grazie a Velencura'))).toBe(true);
  });

  it('P1-D07, P1-D08 & P1-M07: Maledizione (-1 Reazione, 0 tick EOR), Sandstorm Tera, Copripioggia/Solarpotere, Sfere, Campo Erboso 4R e delete perishSongRounds su KO', () => {
    const normalSp = mkSpecies2D({ types: ['Normal'], baseHp: 8 }); // maxHp 10
    const flyingSp = mkSpecies2D({ types: ['Flying'], baseHp: 8 });
    const rockSp = mkSpecies2D({ types: ['Rock'], baseHp: 8 });

    // P1-D07: Maledizione Spettro non infligge tick a fine round, ma toglie -1 successo in resolveReaction
    const cursedMon = mkMon2D({ isCursed: true, currentHp: 8 });
    const curseEor = processEndOfRoundStatuses(cursedMon, normalSp, 'videogame');
    expect(curseEor.totalDamage).toBe(0);
    expect(curseEor.updatedPokemon.currentHp).toBe(8);

    const cursedEvade = resolveReaction(
      'evasion',
      cursedMon,
      normalSp,
      normalSp,
      3,
      mkMove2D(),
      'videogame',
      typeChart,
      undefined,
      seqRng([6, 6, 6, 1, 1]), // 3 successi - 1 Maledizione = 2 netti < 3
    );
    expect(cursedEvade.removedSuccesses).toBe(1);
    expect(cursedEvade.netSuccesses).toBe(2);
    expect(cursedEvade.succeeded).toBe(false);

    // P1-M07: Sandstorm rispetta Tera attivo (Normal Tera Rock -> immune; Rock Tera Fire -> 1 danno)
    const teraRockSand = processEndOfRoundStatuses(
      mkMon2D({ currentHp: 10 }),
      normalSp,
      'videogame',
      {
        weather: 'sandstorm',
        activeTransform: { kind: 'terastallize', teraType: 'Rock' },
      },
    );
    expect(teraRockSand.totalDamage).toBe(0);

    const teraFireOnRockSand = processEndOfRoundStatuses(
      mkMon2D({ currentHp: 10 }),
      rockSp,
      'videogame',
      {
        weather: 'sandstorm',
        activeTransform: { kind: 'terastallize', teraType: 'Fire' },
      },
    );
    expect(teraFireOnRockSand.totalDamage).toBe(1);

    // P1-M07: Copripioggia (+1 PS sotto Pioggia) e Solarpotere (-1 PS sotto Sole)
    const rainDishRes = processEndOfRoundStatuses(
      mkMon2D({ abilityId: 'copripioggia', currentHp: 6 }),
      normalSp,
      'videogame',
      { weather: 'rain' },
    );
    expect(rainDishRes.updatedPokemon.currentHp).toBe(7);

    const solarPowerRes = processEndOfRoundStatuses(
      mkMon2D({ abilityId: 'solarpotere', currentHp: 8 }),
      normalSp,
      'videogame',
      { weather: 'sunny' },
    );
    expect(solarPowerRes.totalDamage).toBe(1);
    expect(solarPowerRes.updatedPokemon.currentHp).toBe(7);

    // P1-M07: Fiammosfera / Tossicsfera propagano immediateDamage in totalDamage e nextHp
    const flameOrbRes = processEndOfRoundStatuses(
      mkMon2D({ heldItem: 'fiammosfera', currentHp: 10 }),
      normalSp,
      'videogame',
    );
    expect(flameOrbRes.totalDamage).toBe(1);
    expect(flameOrbRes.updatedPokemon.currentHp).toBe(9);
    expect(flameOrbRes.updatedPokemon.statuses.some((s) => s.id === 'burn1')).toBe(true);

    const toxicOrbRes = processEndOfRoundStatuses(
      mkMon2D({ heldItem: 'tossicsfera', currentHp: 10 }),
      normalSp,
      'videogame',
    );
    expect(toxicOrbRes.totalDamage).toBe(2);
    expect(toxicOrbRes.updatedPokemon.currentHp).toBe(8);
    expect(toxicOrbRes.updatedPokemon.statuses.some((s) => s.id === 'poison')).toBe(true);

    // P1-D08: Campo Erboso dura 4 Round e cura anche Volanti/Levitazione sul lato attivo (rispetta grassyTerrainAppliesToSide)
    const grassyPost = resolvePostMoveEffects({
      move: mkMove2D({ id: 'campo-erboso', nameIt: 'Campo Erboso', category: 'Support' }),
      damageDealt: 0,
      attacker: mkMon2D(),
    });
    expect(grassyPost.terrainRounds).toBe(4);

    const flyingGrassy = processEndOfRoundStatuses(
      mkMon2D({ abilityId: 'levitazione', currentHp: 6 }),
      flyingSp,
      'videogame',
      { terrain: 'grassy', grassyTerrainAppliesToSide: true },
    );
    expect(flyingGrassy.updatedPokemon.currentHp).toBe(7);

    const otherSideGrassy = processEndOfRoundStatuses(
      mkMon2D({ currentHp: 6 }),
      normalSp,
      'videogame',
      { terrain: 'grassy', grassyTerrainAppliesToSide: false },
    );
    expect(otherSideGrassy.updatedPokemon.currentHp).toBe(6);

    // P1-M07: delete perishSongRounds su KO (sia da scadenza Ultimocanto sia da KO per Bruciatura)
    const perishExpire = processEndOfRoundStatuses(
      mkMon2D({ currentHp: 5, perishSongRounds: 1 }),
      normalSp,
      'videogame',
    );
    expect(perishExpire.perishSongFainted).toBe(true);
    expect(perishExpire.updatedPokemon.currentHp).toBe(0);
    expect('perishSongRounds' in perishExpire.updatedPokemon).toBe(false);

    const burnKoPerish = processEndOfRoundStatuses(
      mkMon2D({
        currentHp: 1,
        perishSongRounds: 3,
        statuses: [{ id: 'burn1', roundsElapsed: 0, treatmentSuccesses: 0 }],
      }),
      normalSp,
      'videogame',
    );
    expect(burnKoPerish.updatedPokemon.currentHp).toBe(0);
    expect('perishSongRounds' in burnKoPerish.updatedPokemon).toBe(false);
  });

  it('P1-D10: Confusione mantiene lo stato in lotta (actsNormallyThisRound) e Blocco di Ghiaccio 5 PS / Difesa 2 + shatter immediato', () => {
    // Confusione: superare il tiro abilita l'azione nel Round senza rimuovere 'confusion'
    const confused = mkMon2D({
      rank: 'rookie',
      attributes: { strength: 2, dexterity: 2, vitality: 2, special: 2, insight: 4 },
      statuses: [{ id: 'confusion', roundsElapsed: 1, treatmentSuccesses: 0 }],
    });
    const confPass = rollStatusRecovery(confused, 'confusion', seqRng([6, 6, 6, 1])); // 3 - 1 = 2 >= 2
    expect(confPass.cured).toBe(false);
    expect(confPass.actsNormallyThisRound).toBe(true);
    expect(confPass.updatedPokemon.statuses.some((s) => s.id === 'confusion')).toBe(true);

    const confFail = rollStatusRecovery(confused, 'confusion', seqRng([6, 1, 1, 1])); // 1 - 1 = 0 < 2
    expect(confFail.cured).toBe(false);
    expect(confFail.actsNormallyThisRound).toBe(false);

    // Congelamento: blocco 5 PS / Difesa 2
    const frozen = mkMon2D({
      statuses: [
        { id: 'frozen', roundsElapsed: 0, treatmentSuccesses: 0, iceBlockHp: 5 },
      ],
    });
    const recFrozen = rollStatusRecovery(frozen, 'frozen');
    expect(recFrozen.cured).toBe(false);
    expect(recFrozen.messageIt).toContain('5/5 PS');

    const hit1 = resolveFreezeIceBlockDamage(frozen, {
      incomingDamage: 4,
      moveType: 'Normal',
    }); // max(1, 4 - 2) = 2 -> 3 PS rimasti
    expect(hit1.shattered).toBe(false);
    expect(hit1.damageToIceBlock).toBe(2);
    expect(hit1.remainingIceBlockHp).toBe(3);

    const hit2 = resolveFreezeIceBlockDamage(hit1.updatedPokemon, {
      incomingDamage: 1,
      moveType: 'Water',
    }); // min 1 -> 2 PS rimasti
    expect(hit2.shattered).toBe(false);
    expect(hit2.damageToIceBlock).toBe(1);
    expect(hit2.remainingIceBlockHp).toBe(2);

    const hit3 = resolveFreezeIceBlockDamage(hit2.updatedPokemon, {
      incomingDamage: 4,
      moveType: 'Normal',
    }); // 2 danni -> 0 PS, si frantuma!
    expect(hit3.shattered).toBe(true);
    expect(hit3.remainingIceBlockHp).toBe(0);
    expect(hit3.updatedPokemon.statuses).toHaveLength(0);

    // Mossa superefficace sul Ghiaccio (Fire/Fight/Rock/Steel) frantuma all'istante
    const fireShatter = resolveFreezeIceBlockDamage(frozen, {
      incomingDamage: 1,
      moveType: 'Fire',
    });
    expect(fireShatter.shattered).toBe(true);
    expect(fireShatter.updatedPokemon.statuses).toHaveLength(0);
  });

  it('P1-M03 & P1-M04: Rompiforma bypassa Forza Interiore sul Tentennamento e log/costo PS coerenti su effetti bloccati da Sostituto/Corpo Aureo', () => {
    const innerDef = mkMon2D({ nickname: 'Lucario', abilityId: 'fuocodentro' });
    const moldAtk = mkMon2D({ nickname: 'Haxorus', abilityId: 'rompiforma' });
    const fakeOut = mkMove2D({ id: 'bruciapelo', nameIt: 'Bruciapelo', category: 'Physical' });

    // Senza Rompiforma: Forza Interiore blocca Tentennamento senza log contraddittorio "Tentenna!"
    const normalFlinch = resolvePostMoveEffects({
      move: fakeOut,
      damageDealt: 2,
      attacker: mkMon2D({ abilityId: 'overgrow' }),
      defender: innerDef,
    });
    expect(normalFlinch.applyFlinchToDefender).toBe(false);
    expect(normalFlinch.eventsIt.some((e) => e.includes('Tentenna!'))).toBe(false);

    // Con Rompiforma: Forza Interiore resta attivo; con Teravolt: bypassa Forza Interiore
    const moldFlinch = resolvePostMoveEffects({
      move: fakeOut,
      damageDealt: 2,
      attacker: moldAtk,
      defender: innerDef,
    });
    expect(moldFlinch.applyFlinchToDefender).toBe(false);

    const teravoltAtk = mkMon2D({ nickname: 'Zekrom', abilityId: 'teravolt' });
    const teravoltFlinch = resolvePostMoveEffects({
      move: fakeOut,
      damageDealt: 2,
      attacker: teravoltAtk,
      defender: innerDef,
    });
    expect(teravoltFlinch.applyFlinchToDefender).toBe(true);
    expect(teravoltFlinch.eventsIt.some((e) => e.includes('Tentenna!'))).toBe(true);
    expect(
      applyVolatileBadges(innerDef, { flinched: true }, { attackerAbility: teravoltAtk }).flinched,
    ).toBe(true);

    // Maledizione Spettro bloccata da Sostituto: 0 costo PS sull'attaccante e nessun log contraddittorio
    const subDef = mkMon2D({ nickname: 'Blissey', substituteHp: 2 });
    const blockedCurse = resolvePostMoveEffects({
      move: mkMove2D({ id: 'maledizione', nameIt: 'Maledizione', category: 'Support' }),
      damageDealt: 0,
      attacker: mkMon2D({ nickname: 'Gengar', currentHp: 8 }),
      defender: subDef,
      attackerTypes: ['Ghost'],
      attackerMaxHp: 8,
    });
    expect(blockedCurse.blockedBySubstitute).toBe(true);
    expect(blockedCurse.applyCurseToDefender).toBeUndefined();
    expect(blockedCurse.attackerSelfHpCost).toBeUndefined();
    expect(blockedCurse.eventsIt.some((e) => e.includes('Maledizione (Spettro)'))).toBe(false);

    // Parassiseme bloccato da Corpo Aureo: nessun log "infettato da Parassiseme"
    const gholdengo = mkMon2D({ nickname: 'Gholdengo', abilityId: 'corpo-aureo' });
    const blockedSeed = resolvePostMoveEffects({
      move: mkMove2D({ id: 'parassiseme', nameIt: 'Parassiseme', category: 'Support' }),
      damageDealt: 0,
      attacker: mkMon2D(),
      defender: gholdengo,
      defenderTypes: ['Steel', 'Ghost'],
    });
    expect(blockedSeed.blockedByGoodAsGold).toBe(true);
    expect(blockedSeed.applyLeechSeedToDefender).toBeUndefined();
    expect(blockedSeed.eventsIt.some((e) => e.includes('infettato da Parassiseme'))).toBe(false);
  });

  it('P1-M10 & P1-D09 (resolveEntryHazardsOnSwitch): item attivo, danno diretto + stop su KO, Levitoroccia 0 su resistenza, Fielepunte Corebook e Rete Vischiosa con abilità', () => {
    const steelSp = mkSpecies2D({ types: ['Steel'] });
    const fireFlySp = mkSpecies2D({ types: ['Fire', 'Flying'] });
    const normalSp = mkSpecies2D({ types: ['Normal'] });
    const poisonSp = mkSpecies2D({ types: ['Poison'] });

    // Levitoroccia su resistente Roccia (Steel): 0 danni (P1-D09)
    const steelSr = resolveEntryHazardsOnSwitch(
      mkMon2D({ currentHp: 10 }),
      steelSp,
      ['stealth-rock'],
      typeChart,
    );
    expect(steelSr.totalDamage).toBe(0);
    expect(steelSr.updatedPokemon.currentHp).toBe(10);

    // Scarponi Robusti rimossi (itemKnockedOff) + Sostituto/Vigore/Focalnastro bypassati + stop immediato su KO
    const knockedBootsKo = resolveEntryHazardsOnSwitch(
      mkMon2D({
        currentHp: 2,
        abilityId: 'vigore',
        heldItem: 'scarponi-robust',
        itemKnockedOff: true,
        substituteHp: 2,
      }),
      fireFlySp,
      ['stealth-rock', 'spikes', 'sticky-web'],
      typeChart,
    );
    expect(knockedBootsKo.updatedPokemon.currentHp).toBe(0);
    expect(knockedBootsKo.totalDamage).toBe(2);
    expect(knockedBootsKo.dexModifierDelta).toBe(0);

    // Palloncino consumato in lotta: NON protegge più da Punte/Rete Vischiosa
    const poppedBalloon = resolveEntryHazardsOnSwitch(
      mkMon2D({ currentHp: 10, heldItem: 'palloncino', itemConsumedInBattle: true }),
      normalSp,
      ['spikes', 'sticky-web'],
      typeChart,
    );
    expect(poppedBalloon.totalDamage).toBe(1);
    expect(poppedBalloon.dexModifierDelta).toBe(-1);

    // Fielepunte Corebook 3.0: poison base su fallimento Dado Opportunità (2), badlyPoisoned su 6, non rimossa da tipo Veleno
    const tspPoison = resolveEntryHazardsOnSwitch(
      mkMon2D({ currentHp: 10 }),
      normalSp,
      ['toxic-spikes', 'toxic-spikes'],
      typeChart,
      'videogame',
      { rng: seqRng([2]) },
    );
    expect(tspPoison.updatedPokemon.statuses[0]?.id).toBe('poison');
    expect(tspPoison.clearedToxicSpikes).toBe(false);

    const tspBadly = resolveEntryHazardsOnSwitch(
      mkMon2D({ currentHp: 10 }),
      normalSp,
      ['toxic-spikes'],
      typeChart,
      'videogame',
      { rng: seqRng([6]) },
    );
    expect(tspBadly.updatedPokemon.statuses[0]?.id).toBe('badlyPoisoned');

    const poisonSwitch = resolveEntryHazardsOnSwitch(
      mkMon2D({ currentHp: 10 }),
      poisonSp,
      ['toxic-spikes'],
      typeChart,
      'videogame',
      { rng: seqRng([6]) },
    );
    expect(poisonSwitch.updatedPokemon.statuses).toHaveLength(0);
    expect(poisonSwitch.clearedToxicSpikes).toBe(false);

    // Rete Vischiosa filtrata da Corpochiaro (0) e Inversione (+1)
    const clearWeb = resolveEntryHazardsOnSwitch(
      mkMon2D({ abilityId: 'corpochiaro' }),
      normalSp,
      ['sticky-web'],
      typeChart,
    );
    expect(clearWeb.dexModifierDelta).toBe(0);

    const contraryWeb = resolveEntryHazardsOnSwitch(
      mkMon2D({ abilityId: 'inversione' }),
      normalSp,
      ['sticky-web'],
      typeChart,
    );
    expect(contraryWeb.dexModifierDelta).toBe(1);
  });

  it('P2-M03 & P2-D06 (multiBattle): Wide Guard escluso da BODYGUARD_SLUGS, Polverabbia solo Physical/Special e assorbimento post-redirezione', () => {
    // Wide Guard ("Bodyguard" IT) NON deve essere classificato come Fai da Scudo
    expect(
      detectRedirectionMoveEffect(
        { id: 'bodyguard', name: 'Wide Guard', nameIt: 'Bodyguard' },
        'f2',
        'foe',
        1,
      ),
    ).toBeNull();
    expect(
      detectRedirectionMoveEffect(
        { id: 'fai-da-scudo', name: 'Follow Guard', nameIt: 'Fai da Scudo' },
        'f2',
        'foe',
        1,
      )?.kind,
    ).toBe('bodyguard');

    const sides = resolveBattleSides({
      attackerId: 'a1',
      defenderId: 'f1',
      battlefield: syncBattlefieldSides(baseBf2D, ['a1', 'a2'], ['f1', 'f2']),
    });
    const combatantsById: Record<string, PokemonInstance> = {
      a1: mkMon2D({ instanceId: 'a1', nickname: 'Attacker' }),
      a2: mkMon2D({ instanceId: 'a2', nickname: 'Ally' }),
      f1: mkMon2D({ instanceId: 'f1', nickname: 'Target1' }),
      f2: mkMon2D({ instanceId: 'f2', nickname: 'Raichu', abilityId: 'parafulmine' }),
    };

    // P2-D06: Polverabbia NON redirige mosse di Supporto, ma redirige Physical/Special
    const rageEffect = detectRedirectionMoveEffect(
      { id: 'polverabbia', name: 'Rage Powder', nameIt: 'Polverabbia' },
      'f2',
      'foe',
      1,
    )!;
    const rageSupport = resolveTargetRedirection({
      moveType: 'Normal',
      moveCategory: 'Support',
      attackerRefId: 'a1',
      originalTargetId: 'f1',
      sides,
      combatantsById,
      activeRedirections: [rageEffect],
    });
    expect(rageSupport.redirected).toBe(false);
    expect(rageSupport.effectiveTargetId).toBe('f1');

    const ragePhysical = resolveTargetRedirection({
      moveType: 'Normal',
      moveCategory: 'Physical',
      attackerRefId: 'a1',
      originalTargetId: 'f1',
      sides,
      combatantsById,
      activeRedirections: [rageEffect],
    });
    expect(ragePhysical.redirected).toBe(true);
    expect(ragePhysical.effectiveTargetId).toBe('f2');

    // P2-M03: Fai da Scudo verso un alleato con Parafulmine NON salta il controllo assorbimento!
    const guardEffect = detectRedirectionMoveEffect(
      { id: 'fai-da-scudo', name: 'Follow Guard', nameIt: 'Fai da Scudo' },
      'f2',
      'foe',
      1,
      'f1',
    )!;
    const guardAbsorb = resolveTargetRedirection({
      moveType: 'Electric',
      moveCategory: 'Special',
      attackerRefId: 'a1',
      originalTargetId: 'f1',
      sides,
      combatantsById,
      activeRedirections: [guardEffect],
    });
    expect(guardAbsorb.redirected).toBe(true);
    expect(guardAbsorb.effectiveTargetId).toBe('f2');
    expect(guardAbsorb.absorbsMoveForSpecialBoost).toBe(true);
    expect(guardAbsorb.absorptionAbility).toBe('lightning-rod');
  });

  it('P2-C06 & P2-M04: single esclude attackerRefId, manualTargetIds pulisce redirection obsoleta, PV su indice 0 e aggregateMultiTargetOutcome salta ability_absorbed', () => {
    const sides = resolveBattleSides({
      attackerId: 'a1',
      defenderId: 'f1',
      battlefield: syncBattlefieldSides(baseBf2D, ['a1', 'a2'], ['f1', 'f2']),
    });
    const combatantsById: Record<string, PokemonInstance> = {
      a1: mkMon2D({ instanceId: 'a1', nickname: 'A1' }),
      a2: mkMon2D({ instanceId: 'a2', nickname: 'A2' }),
      f1: mkMon2D({ instanceId: 'f1', nickname: 'F1' }),
      f2: mkMon2D({ instanceId: 'f2', nickname: 'F2', abilityId: 'parafulmine' }),
    };

    // single esclude attackerRefId come primaryTargetId
    const noSelf = resolveMoveTargetsForBattle({
      move: {
        id: 'tackle',
        name: 'Tackle',
        nameIt: 'Azione',
        type: 'Normal',
        target: 'single',
        category: 'Physical',
      },
      attackerRefId: 'a1',
      attackerRank: 'standard',
      primaryTargetId: 'a1',
      sides,
      combatantsById,
    });
    expect(noSelf.targetRefIds).toEqual(['f1']);

    // manualTargetIds diverso dal suggerito pulisce redirection obsoleta
    const manualOverride = resolveMoveTargetsForBattle({
      move: {
        id: 'thunderbolt',
        name: 'Thunderbolt',
        nameIt: 'Fulmine',
        type: 'Electric',
        target: 'single',
        category: 'Special',
      },
      attackerRefId: 'a1',
      attackerRank: 'standard',
      primaryTargetId: 'f1',
      manualTargetIds: ['f1'],
      sides,
      combatantsById,
    });
    expect(manualOverride.suggestedTargetRefIds).toEqual(['f2']);
    expect(manualOverride.targetRefIds).toEqual(['f1']);
    expect(manualOverride.redirection).toBeNull();

    // P2-C06: chargeWillPointOnce è true su indice 0 anche se TUTTI i target sono negati/assorbiti
    const allNegatedPlan = evaluateMultiTargetBatchPlan({
      move: {
        id: 'rock-slide',
        name: 'Rock Slide',
        nameIt: 'Frana',
        type: 'Rock',
        target: 'allFoes',
        costsWillPoint: true,
      },
      attacker: combatantsById.a1,
      targetEntries: [
        { targetRefId: 'f1', targetName: 'F1' },
        { targetRefId: 'f2', targetName: 'F2' },
      ],
      pendingReactionsByTargetRefId: {
        f1: {
          id: 'rx1',
          attackerRefId: 'a1',
          attackerName: 'A1',
          defenderRefId: 'f1',
          defenderName: 'F1',
          moveId: 'rock-slide',
          moveName: 'Frana',
          accuracySuccesses: 2,
          status: 'resolved',
          createdAt: 1,
          reactionChoice: 'dodge',
          reactionNegatedHit: true,
        },
        f2: {
          id: 'rx2',
          attackerRefId: 'a1',
          attackerName: 'A1',
          defenderRefId: 'f2',
          defenderName: 'F2',
          moveId: 'rock-slide',
          moveName: 'Frana',
          accuracySuccesses: 2,
          status: 'resolved',
          createdAt: 2,
          reactionChoice: 'dodge',
          reactionNegatedHit: true,
        },
      },
    });
    expect(allNegatedPlan.items[0].chargeWillPointOnce).toBe(true);
    expect(allNegatedPlan.items[1].chargeWillPointOnce).toBe(false);

    // P2-M04: aggregateMultiTargetOutcome salta sempre status === 'ability_absorbed' anche senza absorptionAbility
    const agg = aggregateMultiTargetOutcome({
      attacker: combatantsById.a1,
      perTargetResults: [
        {
          targetRefId: 'f2',
          targetName: 'F2',
          status: 'ability_absorbed',
          damageDealt: 9,
          hpAfter: 0,
        },
      ],
    });
    expect(agg.totalDamageDealt).toBe(0);
    expect(agg.koTargetRefIds).toEqual([]);
  });

  it('P2-C03 & P2-N07: detectMultiEntryAbilities usa volatileAbilityId/stats reali avversario e buildMultiKoReplacementQueue clona candidateRefIds', () => {
    const sides = resolveBattleSides({
      attackerId: 'a1',
      defenderId: 'f1',
      battlefield: syncBattlefieldSides(baseBf2D, ['a1', 'a2'], ['f1', 'f2']),
    });
    const foeSpecies = mkSpecies2D({ id: 'foe-sp', baseHp: 8 });
    const combatantsById: Record<string, PokemonInstance> = {
      a1: mkMon2D({ instanceId: 'a1', nickname: 'Porygon2', abilityId: 'download' }),
      a2: mkMon2D({ instanceId: 'a2', nickname: 'Gardevoir', abilityId: 'traccia' }),
      f1: mkMon2D({
        instanceId: 'f1',
        speciesId: 'foe-sp',
        nickname: 'Blissey',
        abilityId: 'overgrow',
        volatileAbilityId: 'prepotenza',
        attributes: { strength: 2, dexterity: 2, vitality: 1, special: 2, insight: 5 },
        heldItem: 'avanzi',
        currentWill: 5,
      }),
      f2: mkMon2D({ instanceId: 'f2', speciesId: 'foe-sp', nickname: 'F2' }),
    };

    const prompts = detectMultiEntryAbilities({
      enteringCombatants: [
        { refId: 'a1', side: 'player', pokemon: combatantsById.a1 },
        { refId: 'a2', side: 'player', pokemon: combatantsById.a2 },
      ],
      sides,
      combatantsById,
      speciesById: { 'foe-sp': foeSpecies },
    });
    // Download vede effectiveDefense (1) < effectiveSpDefense (5) -> boost Forza (+1 strength)
    const downloadPrompt = prompts.find((p) => p.effectKind === 'download');
    expect(downloadPrompt?.statBoost).toEqual({ strength: 1 });
    // Traccia legge volatileAbilityId ('prepotenza') dell'avversario!
    const tracePrompt = prompts.find((p) => p.effectKind === 'trace');
    expect(tracePrompt?.copiedAbilityId).toBe('prepotenza');

    // P2-N07: copie difensive indipendenti in buildMultiKoReplacementQueue
    const koCombatants: Record<string, PokemonInstance> = {
      a1: mkMon2D({ instanceId: 'a1', currentHp: 0 }),
      a2: mkMon2D({ instanceId: 'a2', currentHp: 0 }),
      a3: mkMon2D({ instanceId: 'a3', currentHp: 10 }),
      f1: mkMon2D({ instanceId: 'f1', currentHp: 10 }),
      f2: mkMon2D({ instanceId: 'f2', currentHp: 10 }),
    };
    const queue = buildMultiKoReplacementQueue({
      sides,
      combatantsById: koCombatants,
      availableBenchBySide: { ally: ['a3'], foe: [] },
    });
    expect(queue).toHaveLength(2);
    expect(queue[0].candidateRefIds).not.toBe(queue[1].candidateRefIds);
    queue[0].candidateRefIds.push('mutated');
    expect(queue[1].candidateRefIds).toEqual(['a3']);
  });
});

describe('Wave 2 — Blocco 2E: Incontri, Leveling, Evoluzioni Corebook & Gare', () => {
  const mkSpecies2E = (
    overrides: Partial<PokemonSpecies> = {},
  ): PokemonSpecies => ({
    id: 'test-sp-2e',
    dexNumber: 996,
    name: 'TestMon2E',
    types: ['Normal'],
    baseHp: 6,
    suggestedRank: 'starter',
    evolutiveStage: 'First',
    evolutionInfoIt: 'Medio',
    heightM: 1,
    weightKg: 25,
    attributes: {
      strength: { min: 2, max: 4 },
      dexterity: { min: 2, max: 4 },
      vitality: { min: 2, max: 4 },
      special: { min: 2, max: 4 },
      insight: { min: 2, max: 4 },
    },
    abilities: ['overgrow', 'chlorophyll'],
    descriptionIt: '',
    learnset: [
      { moveId: 'azione', rank: 'starter' },
      { moveId: 'lanciafiamme', rank: 'advanced' },
      { moveId: 'iper-raggio', rank: 'master' },
    ],
    ...overrides,
  });

  const mkMon2E = (
    overrides: Partial<PokemonInstance> = {},
  ): PokemonInstance => ({
    instanceId: 'mon-2e',
    speciesId: 'test-sp-2e',
    nickname: 'TestMon2E',
    rank: 'rookie',
    abilityId: 'overgrow',
    nature: 'Audace',
    isAlpha: false,
    isWild: false,
    attributes: { strength: 2, dexterity: 2, vitality: 2, special: 2, insight: 2 },
    socialAttributes: { tough: 1, cool: 1, beauty: 1, cute: 1, clever: 1 },
    skills: { brawl: 2, perform: 2 },
    currentHp: 8,
    currentWill: 5,
    trainingPoints: 0,
    happiness: 4,
    loyalty: 4,
    knownMoveIds: ['azione'],
    statuses: [],
    ...overrides,
  });

  it('P2-N01 / P2-N11 (encounters.ts): habitat gestisce pokedex vuoto e inoltra rng, orde e tiri segreti normalizzano NaN/Infinity', () => {
    // P2-N01: pokedex vuoto gestito senza crash / -1
    expect(pickSpeciesForHabitat('forest', [])).toBeNull();
    const emptyEnc = generateHabitatEncounter(
      'forest',
      'rookie',
      [],
      movesMap,
      'videogame',
      () => 0.5,
    );
    expect(emptyEnc.emptyPokedexFallback).toBe(true);
    expect(emptyEnc.species).toBeDefined();
    expect(emptyEnc.pokemon.speciesId).toBe(emptyEnc.species.id);

    // P2-N01: inoltro rng deterministico in generateHabitatEncounter (anche con rng() === 1)
    const spPool = [
      mkSpecies2E({ id: 'sp-a', name: 'AlphaGrass', types: ['Grass'] }),
      mkSpecies2E({ id: 'sp-b', name: 'BetaGrass', types: ['Grass'] }),
    ];
    const enc1 = generateHabitatEncounter(
      'forest',
      'rookie',
      spPool,
      movesMap,
      'videogame',
      () => 0.99,
    );
    const enc2 = generateHabitatEncounter(
      'forest',
      'rookie',
      spPool,
      movesMap,
      'videogame',
      () => 0.99,
    );
    expect(enc1.species.id).toBe('sp-b');
    expect(enc1.pokemon.nature).toBe(enc2.pokemon.nature);
    expect(enc1.pokemon.abilityId).toBe(enc2.pokemon.abilityId);
    expect(enc1.pokemon.socialAttributes).toEqual(enc2.pokemon.socialAttributes);

    const encEdge = generateHabitatEncounter(
      'forest',
      'rookie',
      spPool,
      movesMap,
      'videogame',
      () => 1,
    );
    expect(encEdge.species.id).toBe('sp-b');
    expect(encEdge.pokemon.nature).toBeDefined();
    expect(encEdge.pokemon.abilityId).toBeDefined();

    // P2-N11: generateHordeEncounter & createSecretMasterRoll normalizzano NaN / Infinity
    const hordeNaN = generateHordeEncounter(
      spPool[0],
      'rookie',
      Number.NaN,
      movesMap,
      'videogame',
      () => 0.25,
    );
    expect(hordeNaN).toHaveLength(2);
    const hordeInf = generateHordeEncounter(
      spPool[0],
      'rookie',
      Number.POSITIVE_INFINITY,
      movesMap,
      'videogame',
      () => 0.25,
    );
    expect(hordeInf).toHaveLength(2);
    expect(hordeNaN[0].nature).toBe(hordeInf[0].nature);

    const secNaN = createSecretMasterRoll('Test NaN', Number.NaN, () => 0.9);
    expect(secNaN.dicePool).toBe(1);
    expect(secNaN.dice).toHaveLength(1);
    const secInf = createSecretMasterRoll('Test Inf', Number.POSITIVE_INFINITY, () => 0.9);
    expect(secInf.dicePool).toBe(1);
    expect(secInf.dice).toHaveLength(1);
  });

  it('P2-D08 (encounters.ts): cleanPokemonAfterBattle Firestore-safe con rimozione Confusione', () => {
    const dirty = mkMon2E({
      currentHp: 4,
      currentWill: 3,
      lethalDamage: 1,
      heldItem: 'avanzi',
      vitaminBoosts: { strength: 1 },
      vitaminHpBonus: 2,
      statuses: [
        { id: 'confusion', roundsElapsed: 0, treatmentSuccesses: 0 },
        { id: 'burn1', roundsElapsed: 0, treatmentSuccesses: 0 },
        { id: 'paralysis', roundsElapsed: 0, treatmentSuccesses: 0 },
      ],
      flinched: true,
      sturdyUsedThisScene: true,
      itemKnockedOff: true,
      itemConsumedInBattle: true,
      trappedRounds: 2,
      choiceLockedMoveId: 'azione',
      chargingMove: { moveId: 'solarraggio', moveNameIt: 'Solarraggio', startedRound: 1 },
      outOfRange: { moveId: 'volo', moveNameIt: 'Volo', zone: 'sky', startedRound: 1 },
      isSeeded: true,
      isCursed: true,
      isInfatuated: true,
      tauntedRounds: 2,
      encoreRounds: 2,
      substituteHp: 2,
      perishSongRounds: 2,
      volatileAbilityId: 'intimidate',
      disguiseBroken: true,
      iceFaceBroken: true,
      bladeFormeActive: true,
      emergencyExitTriggered: true,
      lastDamageTakenThisRound: { amount: 2, category: 'physical' },
    });

    const cleaned = cleanPokemonAfterBattle(dirty);

    // P2-D08: Confusione rimossa, stati persistenti preservati
    expect(cleaned.statuses.map((s) => s.id)).toEqual(['burn1', 'paralysis']);

    // P2-M15: zero chiavi con valore undefined e campi volatili rimossi con delete
    const undefinedEntries = Object.entries(cleaned).filter(
      ([, v]) => v === undefined,
    );
    expect(undefinedEntries).toHaveLength(0);
    expect('flinched' in cleaned).toBe(false);
    expect('sturdyUsedThisScene' in cleaned).toBe(false);
    expect('itemKnockedOff' in cleaned).toBe(false);
    expect('itemConsumedInBattle' in cleaned).toBe(false);
    expect('volatileAbilityId' in cleaned).toBe(false);
    expect('bladeFormeActive' in cleaned).toBe(false);
    expect('lastDamageTakenThisRound' in cleaned).toBe(false);
    expect('chargingMove' in cleaned).toBe(false);
    expect('substituteHp' in cleaned).toBe(false);
    expect('perishSongRounds' in cleaned).toBe(false);
    expect('transformedState' in cleaned).toBe(false);

    // Campi persistenti preservati
    expect(cleaned.currentHp).toBe(4);
    expect(cleaned.currentWill).toBe(3);
    expect(cleaned.lethalDamage).toBe(1);
    expect(cleaned.heldItem).toBe('avanzi');
    expect(cleaned.vitaminBoosts).toEqual({ strength: 1 });
    expect(cleaned.vitaminHpBonus).toBe(2);
  });

  it('P2-M02 (encounters.ts + leveling.ts): executePokemonSwap e getEvolutionReadiness usano parseEvolutionRequirement come fonte unica', () => {
    const kadabraNoText = mkSpecies2E({
      id: 'kadabra',
      name: 'Kadabra',
      evolutiveStage: 'Second',
      evolutionInfoIt: '',
    });
    const alakazamSp = mkSpecies2E({
      id: 'alakazam',
      name: 'Alakazam',
      evolutiveStage: 'Final',
      evolutionInfoIt: '',
    });
    const pikachuSp = mkSpecies2E({
      id: 'pikachu',
      name: 'Pikachu',
      evolutiveStage: 'Second',
      evolutionInfoIt: 'Pietratuono',
    });

    expect(parseEvolutionRequirement(kadabraNoText).isTradeEvolution).toBe(true);

    const kadabraMon = mkMon2E({ instanceId: 'k-1', speciesId: 'kadabra', nickname: 'Kadabra' });
    const pikaMon = mkMon2E({ instanceId: 'p-1', speciesId: 'pikachu', nickname: 'Pikachu' });

    const swapRes = executePokemonSwap(
      [kadabraMon],
      'k-1',
      [pikaMon],
      'p-1',
      { kadabra: kadabraNoText, pikachu: pikachuSp },
    );
    expect(swapRes.ok).toBe(true);
    expect(swapRes.tradeEvolutionTriggers).toHaveLength(1);
    expect(swapRes.tradeEvolutionTriggers[0].speciesName).toBe('Kadabra');

    const readiness = getEvolutionReadiness(
      kadabraMon,
      kadabraNoText,
      [kadabraNoText, alakazamSp],
    );
    expect(readiness.triggerKind).toBe('trade');
    expect(readiness.isReady).toBe(false);
  });

  it('P2-C05 (leveling.ts): evolvePokemon e retrainPokemon preservano vitaminBoosts/vitaminHpBonus clampando gli attributi al cap specie+rango', () => {
    const baseSp = mkSpecies2E({
      id: 'evo-base',
      name: 'EvoBase',
      attributes: {
        strength: { min: 2, max: 4 },
        dexterity: { min: 2, max: 4 },
        vitality: { min: 2, max: 4 },
        special: { min: 2, max: 4 },
        insight: { min: 2, max: 4 },
      },
    });
    const nextSp = mkSpecies2E({
      id: 'evo-next',
      name: 'EvoNext',
      evolutiveStage: 'Second',
      attributes: {
        strength: { min: 3, max: 4 }, // con vitBoost 2 -> 3+2=5 clampato al cap 4
        dexterity: { min: 2, max: 5 }, // con vitBoost 1 -> 2+1=3
        vitality: { min: 2, max: 5 },
        special: { min: 2, max: 5 },
        insight: { min: 2, max: 5 },
      },
    });

    const boostedMon = mkMon2E({
      speciesId: 'evo-base',
      nickname: 'EvoBase',
      rank: 'standard',
      trainingPoints: 40,
      attributes: { strength: 4, dexterity: 4, vitality: 3, special: 2, insight: 2 },
      vitaminBoosts: { strength: 2, dexterity: 1 },
      vitaminHpBonus: 3,
    });

    // evolvePokemon con freeRetrain: true -> min + vitBoost clampato al cap, vitaminBoosts preservato
    const evoRetrain = evolvePokemon(boostedMon, baseSp, nextSp, 'videogame', {
      tpCost: 10,
      freeRetrain: true,
    });
    expect(evoRetrain.ok).toBe(true);
    expect(evoRetrain.updatedPokemon.attributes.strength).toBe(4);
    expect(evoRetrain.updatedPokemon.attributes.dexterity).toBe(3);
    expect(evoRetrain.updatedPokemon.vitaminBoosts).toEqual({ strength: 2, dexterity: 1 });
    expect(evoRetrain.updatedPokemon.vitaminHpBonus).toBe(3);

    // evolvePokemon senza freeRetrain -> preserva vitamine e punti allenati
    const evoKeep = evolvePokemon(boostedMon, baseSp, nextSp, 'videogame', {
      tpCost: 10,
      freeRetrain: false,
    });
    expect(evoKeep.ok).toBe(true);
    expect(evoKeep.updatedPokemon.attributes.strength).toBe(4);
    expect(evoKeep.updatedPokemon.attributes.dexterity).toBe(4);
    expect(evoKeep.updatedPokemon.vitaminBoosts).toEqual({ strength: 2, dexterity: 1 });
    expect(evoKeep.updatedPokemon.vitaminHpBonus).toBe(3);

    // retrainPokemon -> ripristina min + vitBoost (clampato al cap) e preserva vitaminHpBonus (mai NaN)
    const retrained = retrainPokemon(boostedMon, baseSp, 'videogame', {
      spendTp: true,
    });
    expect(retrained.ok).toBe(true);
    expect(retrained.updatedPokemon.attributes.strength).toBe(4);
    expect(retrained.updatedPokemon.attributes.dexterity).toBe(3);
    expect(retrained.updatedPokemon.vitaminBoosts).toEqual({ strength: 2, dexterity: 1 });
    expect(retrained.updatedPokemon.vitaminHpBonus).toBe(3);

    const nanVitMon = mkMon2E({
      speciesId: 'evo-base',
      rank: 'starter',
      trainingPoints: 10,
      vitaminBoosts: { strength: Number.NaN },
      vitaminHpBonus: Number.NaN,
    });
    const cleanRetrain = retrainPokemon(nanVitMon, baseSp, 'videogame', {
      spendTp: false,
    });
    expect(Number.isNaN(cleanRetrain.updatedPokemon.attributes.strength)).toBe(false);
    expect('vitaminHpBonus' in cleanRetrain.updatedPokemon).toBe(false);
  });

  it('P2-D01 (leveling.ts): Feebas evolve solo con Bellezza >= 5 (non via scambio) e Happiny richiede Pietraovale (heldItem o inventario)', () => {
    const feebasSp = mkSpecies2E({
      id: 'feebas',
      name: 'Feebas',
      evolutiveStage: 'First',
      evolutionInfoIt: 'Scambio tenendo Squama Bella',
      evolvesTo: ['milotic'],
    });
    const miloticSp = mkSpecies2E({
      id: 'milotic',
      name: 'Milotic',
      evolutiveStage: 'Final',
      evolutionInfoIt: '',
    });

    // Feebas rimosso dagli scambi
    expect(parseEvolutionRequirement(feebasSp).isTradeEvolution).toBe(false);
    const swapFeebas = executePokemonSwap(
      [mkMon2E({ instanceId: 'f-1', speciesId: 'feebas', nickname: 'Feebas' })],
      'f-1',
      [mkMon2E({ instanceId: 'm-1', speciesId: 'milotic', nickname: 'Milotic' })],
      'm-1',
      { feebas: feebasSp, milotic: miloticSp },
    );
    expect(swapFeebas.tradeEvolutionTriggers).toHaveLength(0);

    const feebas4 = mkMon2E({
      speciesId: 'feebas',
      nickname: 'Feebas',
      socialAttributes: { tough: 1, cool: 1, beauty: 4, cute: 1, clever: 1 },
    });
    const feebas5 = mkMon2E({
      speciesId: 'feebas',
      nickname: 'Feebas',
      socialAttributes: { tough: 1, cool: 1, beauty: 5, cute: 1, clever: 1 },
    });
    const rFeebas4 = getEvolutionReadiness(feebas4, feebasSp, [feebasSp, miloticSp]);
    expect(rFeebas4.isReady).toBe(false);
    expect(rFeebas4.triggerKind).toBe('special');

    const rFeebas5 = getEvolutionReadiness(feebas5, feebasSp, [feebasSp, miloticSp]);
    expect(rFeebas5.isReady).toBe(true);
    expect(rFeebas5.triggerKind).toBe('special');
    expect(rFeebas5.readyOptions[0]?.targetSpecies.id).toBe('milotic');

    // Happiny -> Chansey con Pietraovale / oval-stone
    const happinySp = mkSpecies2E({
      id: 'happiny',
      name: 'Happiny',
      evolutiveStage: 'First',
      evolutionInfoIt: 'Plot Device',
      evolvesTo: ['chansey'],
    });
    const chanseySp = mkSpecies2E({
      id: 'chansey',
      name: 'Chansey',
      evolutiveStage: 'Second',
      evolutionInfoIt: 'Felicità 4',
    });

    const happinyNone = mkMon2E({ speciesId: 'happiny', nickname: 'Happiny' });
    const rHapNone = getEvolutionReadiness(
      happinyNone,
      happinySp,
      [happinySp, chanseySp],
      { inventory: {} },
    );
    expect(rHapNone.isReady).toBe(false);
    expect(rHapNone.acceptedStoneItemIds).toContain('pietraovale');

    const rHapHeld = getEvolutionReadiness(
      { ...happinyNone, heldItem: 'oval-stone' },
      happinySp,
      [happinySp, chanseySp],
      { inventory: {} },
    );
    expect(rHapHeld.isReady).toBe(true);
    expect(rHapHeld.requiredStoneItemId).toBe('pietraovale');

    const rHapBag = getEvolutionReadiness(
      happinyNone,
      happinySp,
      [happinySp, chanseySp],
      { inventory: { pietraovale: 1 } },
    );
    expect(rHapBag.isReady).toBe(true);
    expect(rHapBag.requiredStoneItemId).toBe('pietraovale');
  });

  it('P2-M13 (leveling.ts): guardia PA su rankUpPokemon/evolvePokemon/retrainPokemon e blocco mossa già nota / tpCost invalido su learnMoveOvercomeLimits', () => {
    const sp = mkSpecies2E();
    const evoSp = mkSpecies2E({ id: 'evo-2e', name: 'Evo2E', evolutiveStage: 'Second' });
    const lowTpMon = mkMon2E({
      rank: 'standard',
      trainingPoints: 2,
      happiness: 4,
      loyalty: 4,
      knownMoveIds: ['azione'],
    });

    // rankUpPokemon con PA insufficienti -> ok: false, stato invariato, tpSpent: 0
    const badRank = rankUpPokemon(lowTpMon, sp, 'videogame', { spendTp: true });
    expect(badRank.ok).toBe(false);
    expect(badRank.tpSpent).toBe(0);
    expect(badRank.newRank).toBe('standard');
    expect(badRank.updatedPokemon.rank).toBe('standard');
    expect(badRank.updatedPokemon.trainingPoints).toBe(2);

    // evolvePokemon con PA insufficienti o tpCost NaN -> ok: false, tpSpent: 0
    const badEvo = evolvePokemon(lowTpMon, sp, evoSp, 'videogame', { tpCost: 30 });
    expect(badEvo.ok).toBe(false);
    expect(badEvo.tpSpent).toBe(0);
    expect(badEvo.updatedPokemon.speciesId).toBe(lowTpMon.speciesId);
    expect(badEvo.updatedPokemon.trainingPoints).toBe(2);

    const nanEvo = evolvePokemon(lowTpMon, sp, evoSp, 'videogame', { tpCost: Number.NaN });
    expect(nanEvo.ok).toBe(false);
    expect(nanEvo.tpSpent).toBe(0);

    // retrainPokemon con PA insufficienti -> ok: false, tpSpent: 0, skills/attrs invariati
    const badRetrain = retrainPokemon(lowTpMon, sp, 'videogame', { spendTp: true });
    expect(badRetrain.ok).toBe(false);
    expect(badRetrain.tpSpent).toBe(0);
    expect(badRetrain.updatedPokemon.trainingPoints).toBe(2);
    expect(badRetrain.updatedPokemon.skills).toEqual(lowTpMon.skills);

    // learnMoveOvercomeLimits: blocca mossa già nota senza scalare PA
    const richMon = mkMon2E({
      rank: 'rookie',
      trainingPoints: 30,
      happiness: 4,
      loyalty: 4,
      knownMoveIds: ['azione', 'lanciafiamme'],
    });
    const dupMove = learnMoveOvercomeLimits(richMon, sp, 'lanciafiamme', 'advanced', {
      spendTp: true,
    });
    expect(dupMove.ok).toBe(false);

    // learnMoveOvercomeLimits: blocca mossa di rango <= attuale (tpCost 0) evitando sovrascrittura indebita
    const zeroCostMove = learnMoveOvercomeLimits(
      mkMon2E({ rank: 'advanced', trainingPoints: 30, knownMoveIds: [] }),
      sp,
      'azione',
      'starter',
      { spendTp: true },
    );
    expect(zeroCostMove.ok).toBe(false);

    // learnMoveOvercomeLimits: blocca se PA insufficienti e riesce se validi
    const lowOvercome = learnMoveOvercomeLimits(
      mkMon2E({ rank: 'rookie', trainingPoints: 5, knownMoveIds: ['azione'] }),
      sp,
      'lanciafiamme',
      'advanced',
      { spendTp: true },
    );
    expect(lowOvercome.ok).toBe(false);

    const okOvercome = learnMoveOvercomeLimits(
      mkMon2E({ rank: 'rookie', trainingPoints: 20, knownMoveIds: ['azione'] }),
      sp,
      'lanciafiamme',
      'advanced',
      { spendTp: true },
    );
    expect(okOvercome.ok).toBe(true);
    if (okOvercome.ok) {
      expect(okOvercome.tpSpent).toBe(10);
      expect(okOvercome.updatedPokemon.trainingPoints).toBe(10);
      expect(okOvercome.updatedPokemon.knownMoveIds).toContain('lanciafiamme');
    }
  });

  it('P2-N04 (leveling.ts): generateWildPokemon rispetta happiness/loyalty/isWild e clampa indice Nature/Abilità con rng() === 1', () => {
    const sp = mkSpecies2E();
    const custom = generateWildPokemon(
      sp,
      'rookie',
      movesMap,
      { happiness: 5, loyalty: 4, isWild: false },
      () => 1,
    );
    expect(custom.happiness).toBe(5);
    expect(custom.loyalty).toBe(4);
    expect(custom.isWild).toBe(false);
    expect(custom.nature).toBe(POKEROLE_NATURES_IT[POKEROLE_NATURES_IT.length - 1]);
    expect(custom.abilityId).toBe(sp.abilities[sp.abilities.length - 1]);

    const nanRng = generateWildPokemon(sp, 'rookie', movesMap, {}, () => Number.NaN);
    expect(POKEROLE_NATURES_IT).toContain(nanRng.nature);
    expect(sp.abilities).toContain(nanRng.abilityId);
  });

  it('P2-M12 / P2-N11 (contests.ts): createContestState normalizza NaN/Infinity e rollContestAppeal blocca fuori turno e fase results', () => {
    const contest = createContestState({
      title: 'Gara Bellezza',
      category: 'beauty',
      rank: 'standard',
      maxRounds: Number.NaN,
      now: Number.NaN,
      initialPhase: 'appeal',
      participants: [
        {
          id: 'p1',
          refId: 'r1',
          name: 'Milotic',
          speciesId: 'milotic',
          ownerName: 'Alice',
          socialStats: {
            tough: Number.NaN,
            cool: Number.POSITIVE_INFINITY,
            beauty: 5,
            cute: 2,
            clever: 2,
          },
          performSkill: Number.NaN,
        },
        {
          id: 'p2',
          refId: 'r2',
          name: 'Gardevoir',
          speciesId: 'gardevoir',
          ownerName: 'Bob',
          socialStats: { tough: 1, cool: 2, beauty: 4, cute: 3, clever: 3 },
          performSkill: 2,
        },
      ],
    });

    // P2-N11: nessun NaN/Infinity nello stato iniziale
    expect(contest.maxRounds).toBe(3);
    expect(Number.isFinite(contest.updatedAt)).toBe(true);
    expect(contest.participants[0].socialStats.tough).toBe(1);
    expect(contest.participants[0].socialStats.cool).toBe(1);
    expect(contest.participants[0].performSkill).toBe(0);

    const beautyMove = {
      id: 'geloraggio',
      name: 'Ice Beam',
      nameIt: 'Geloraggio',
      type: 'Ice' as const,
      category: 'Special' as const,
    };

    // P2-M12: blocco chiamata fuori turno (activeTurnIndex = 0 -> tocca a p1, non p2)
    const outOfTurn = rollContestAppeal(contest, {
      participantId: 'p2',
      move: beautyMove,
      rng: () => 0.9,
      now: 1000,
    });
    expect(outOfTurn.ok).toBe(false);
    expect(outOfTurn.errorIt).toBeTruthy();
    expect(outOfTurn.contest.appeals).toHaveLength(0);
    expect(outOfTurn.contest.activeTurnIndex).toBe(0);
    expect(outOfTurn.contest.participants[1].appealScore).toBe(0);

    // P2-M12: blocco partecipante inesistente senza lanciare eccezione
    const unknownP = rollContestAppeal(contest, {
      participantId: 'inesistente',
      move: beautyMove,
      rng: () => 0.9,
      now: 1001,
    });
    expect(unknownP.ok).toBe(false);
    expect(unknownP.contest.appeals).toHaveLength(0);

    // Completa una gara da 1 round fino a phase === 'results'
    const shortContest = createContestState({
      title: 'Gara Lampo',
      category: 'beauty',
      rank: 'starter',
      maxRounds: 1,
      initialPhase: 'appeal',
      participants: contest.participants.map((p) => ({
        id: p.id,
        refId: p.refId,
        name: p.name,
        speciesId: p.speciesId,
        ownerName: p.ownerName,
        socialStats: p.socialStats,
        performSkill: p.performSkill,
      })),
      now: 2000,
    });
    const turn1 = rollContestAppeal(shortContest, {
      participantId: 'p1',
      move: beautyMove,
      rng: () => 0.9,
      now: 2001,
    });
    expect(turn1.ok).toBe(true);
    expect(turn1.contest.activeTurnIndex).toBe(1);

    const turn2 = rollContestAppeal(turn1.contest, {
      participantId: 'p2',
      move: beautyMove,
      rng: () => 0.9,
      now: 2002,
    });
    expect(turn2.ok).toBe(true);
    expect(turn2.finished).toBe(true);
    expect(turn2.contest.phase).toBe('results');
    const appealsBeforePost = turn2.contest.appeals.length;
    const scoreBeforePost = turn2.contest.participants[0].totalScore;

    // P2-M12: blocco chiamata quando phase === 'results'
    const afterFinish = rollContestAppeal(turn2.contest, {
      participantId: 'p1',
      move: beautyMove,
      rng: () => 0.9,
      now: 2003,
    });
    expect(afterFinish.ok).toBe(false);
    expect(afterFinish.finished).toBe(true);
    expect(afterFinish.contest.appeals).toHaveLength(appealsBeforePost);
    expect(afterFinish.contest.participants[0].totalScore).toBe(scoreBeforePost);
  });
});

describe('Wave 2 — Blocco 2F: Allenatore, TurnTracker, Manovre & Fuori Combattimento Corebook', () => {
  const pokedex = pokedexData as PokemonSpecies[];
  const speciesMap = Object.fromEntries(pokedex.map((s) => [s.id, s])) as Record<
    string,
    PokemonSpecies
  >;
  const movesList = movesData as MoveData[];
  const movesMap = Object.fromEntries(movesList.map((m) => [m.id, m])) as Record<
    string,
    MoveData
  >;

  const makeRngSeq = (rolls: number[]): (() => number) => {
    let i = 0;
    return () => {
      const face = rolls[i % rolls.length];
      i += 1;
      return (face - 0.5) / 6;
    };
  };

  it('P2-M09 / P2-N09 / P2-D03: normalizeTrainer sicuro, Campione non troncato, Paralisi Dex min 0, critFail D1-2, Pokémon legacy e promozione OR + Master override', () => {
    const legacyTrainer = normalizeTrainer({
      name: 'Legacy',
      rank: 'unknown-rank' as never,
      ageGroup: 'ancient' as never,
    });
    expect(legacyTrainer.rank).toBe('rookie');
    expect(legacyTrainer.ageGroup).toBe('teen');

    const champion = normalizeTrainer({
      name: 'Camilla',
      rank: 'champion',
      strength: 7,
      dexterity: 6,
      vitality: 6,
      insight: 7,
      socialAttributes: { tough: 7, cool: 6, beauty: 7, cute: 5, clever: 6 },
    });
    expect(champion.strength).toBe(7);
    expect(champion.dexterity).toBe(6);
    expect(champion.socialAttributes?.tough).toBe(7);

    // Paralisi -2 Destrezza con pavimento 0 (Corebook p. 90) + Difficoltà 1-2 sicure (nessun Fallimento Critico, p. 35)
    const paralyzedTrainer = normalizeTrainer({
      name: 'Ash',
      rank: 'rookie',
      dexterity: 2,
      skills: { athletic: 1 },
      statuses: [{ id: 'paralysis', roundsElapsed: 0, treatmentSuccesses: 0 }],
    });
    const trainerDexCheck = rollTrainerSkillCheck(
      {
        trainer: paralyzedTrainer,
        attribute: 'dexterity',
        skill: 'athletic',
        requiredSuccesses: 1,
      },
      makeRngSeq([1]),
    );
    expect(trainerDexCheck.attributeValue).toBe(0);
    expect(trainerDexCheck.dicePool).toBe(1);
    expect(trainerDexCheck.succeeded).toBe(false);
    expect(trainerDexCheck.isCriticalFailure).toBe(false);

    const trainerDiff2NormalFail = rollTrainerSkillCheck(
      {
        trainer: normalizeTrainer({ name: 'Ash', rank: 'rookie', strength: 3 }),
        attribute: 'strength',
        requiredSuccesses: 2,
      },
      makeRngSeq([6, 1, 1]),
    );
    expect(trainerDiff2NormalFail.succeeded).toBe(false);
    expect(trainerDiff2NormalFail.isCriticalFailure).toBe(false);

    // Pokémon Paralizzato (Dex min 0) + Pokémon legacy senza socialAttributes/statuses
    const pika = createPokemonFromSpecies(speciesMap.pikachu, 'rookie', movesMap);
    pika.attributes.dexterity = 2;
    pika.skills.stealth = 0;
    pika.statuses = [{ id: 'paralysis', roundsElapsed: 0, treatmentSuccesses: 0 }];
    const pikaDex = rollPokemonSkillCheck(
      {
        pokemon: pika,
        species: speciesMap.pikachu,
        defenseMode: 'videogame',
        attribute: 'dexterity',
        skill: 'stealth',
        requiredSuccesses: 1,
      },
      makeRngSeq([1]),
    );
    expect(pikaDex.attributeValue).toBe(0);
    expect(pikaDex.dicePool).toBe(0);
    expect(pikaDex.isCriticalFailure).toBe(false);

    const legacyMon = {
      ...createPokemonFromSpecies(speciesMap.pikachu, 'rookie', movesMap),
      socialAttributes: undefined,
      statuses: undefined,
    } as unknown as PokemonInstance;
    const legacyCheck = rollPokemonSkillCheck(
      {
        pokemon: legacyMon,
        species: speciesMap.pikachu,
        defenseMode: 'videogame',
        attribute: 'cool',
        requiredSuccesses: 1,
      },
      makeRngSeq([6]),
    );
    expect(legacyCheck.attributeValue).toBe(1);
    expect(legacyCheck.succeeded).toBe(true);

    // P2-D03: Promozione Rango Allenatore con Traguardi in OR + Master override
    const badgeOnly = evaluateTrainerRankPromotion(
      normalizeTrainer({ name: 'Misty', rank: 'rookie', badges: 1 }),
      [],
    );
    expect(badgeOnly.canPromote).toBe(true);
    expect(badgeOnly.metCriteria?.length).toBeGreaterThan(0);

    const dexOnly = evaluateTrainerRankPromotion(
      normalizeTrainer({
        name: 'Goh',
        rank: 'rookie',
        badges: 0,
        pokedex: {
          seenSpeciesIds: ['pikachu', 'bulbasaur', 'charmander', 'squirtle', 'eevee', 'mew'],
          caughtSpeciesIds: ['pikachu', 'bulbasaur', 'charmander', 'squirtle', 'eevee', 'mew'],
        },
      }),
      [],
    );
    expect(dexOnly.canPromote).toBe(true);

    const noMilestones = evaluateTrainerRankPromotion(
      normalizeTrainer({ name: 'Novizio', rank: 'rookie', badges: 0 }),
      [],
    );
    expect(noMilestones.canPromote).toBe(false);
    expect(noMilestones.masterDiscretionAllowed).toBe(true);

    const withOverride = evaluateTrainerRankPromotion(
      normalizeTrainer({ name: 'Novizio', rank: 'rookie', badges: 0 }),
      [],
      [],
      { masterOverride: true },
    );
    expect(withOverride.canPromote).toBe(true);
  });

  it('P2-M05 / P2-M06: createTrainerTurnEntry usa calculateTrainerDerivedStats e banner usa Diff. azione con cap 5', () => {
    const masterParalyzed = normalizeTrainer({
      name: 'Lance',
      rank: 'master',
      dexterity: 2,
      skills: { athletic: 4, alert: 1 },
      statuses: [{ id: 'paralysis', roundsElapsed: 0, treatmentSuccesses: 0 }],
    });
    const derived = calculateTrainerDerivedStats(masterParalyzed);
    const entry = createTrainerTurnEntry(masterParalyzed, {
      ownerId: 'p1',
      side: 'players',
      rng: () => 0.5,
    });
    expect(derived.baseInitiative).toBe(4); // effDex(0) + alert(1) + flatStatBonus(3)
    expect(entry.baseInitiative).toBe(derived.baseInitiative);
    expect(entry.initiativeTotal).toBe(derived.baseInitiative + entry.initiativeDie);

    expect(getActionPenaltySummary(0)).toBe('');
    expect(getActionPenaltySummary(1)).toBe('Diff. azione 2 successi');
    expect(getActionPenaltySummary(4)).toBe('Diff. azione 5 successi');
    expect(getActionPenaltySummary(7)).toBe('Diff. azione 5 successi');

    let tracker = rollTurnTrackerInitiatives(
      [
        {
          refId: 'p1:pika',
          ownerId: 'p1',
          displayName: 'Pikachu',
          side: 'players',
          baseInitiative: 6,
          currentHp: 6,
        },
      ],
      { rng: () => 0.5 },
    );
    tracker = recordCombatantAction(tracker, 'p1:pika', 2);
    const banner = resolveArenaTurnBannerState({
      combatantCount: 1,
      turnTracker: tracker,
      isLive: false,
      isMaster: true,
    });
    expect(banner.subtextIt).toContain('Diff. azione 3 successi');
    expect(banner.subtextIt).not.toContain('Malus azioni');
  });

  it('P2-M07: upsert ricalcola initiativeTotal, non riapre KO/completati e switch non-pivot riallinea activeTurnRefId', () => {
    let tracker = rollTurnTrackerInitiatives(
      [
        {
          refId: 'p1:fast',
          ownerId: 'p1',
          displayName: 'Jolteon',
          side: 'players',
          baseInitiative: 8,
          currentHp: 6,
        },
        {
          refId: 'foe:mid',
          ownerId: 'wild',
          displayName: 'Machoke',
          side: 'foes',
          baseInitiative: 5,
          currentHp: 6,
        },
      ],
      { rng: () => 0.5 }, // die = 4 => Jolteon 12, Machoke 9
    );

    // Upsert con nuovo baseInitiative ricalcola initiativeTotal
    tracker = upsertCombatantInTracker(tracker, {
      refId: 'foe:mid',
      ownerId: 'wild',
      displayName: 'Machoke',
      side: 'foes',
      baseInitiative: 10,
    });
    const updatedMachoke = tracker.entries.find((e) => e.refId === 'foe:mid')!;
    expect(updatedMachoke.initiativeTotal).toBe(10 + updatedMachoke.initiativeDie);

    // Non riapre turno quando tracker.activeTurnRefId === null se KO o completato
    const roundDoneTracker = {
      ...tracker,
      activeTurnRefId: null,
      entries: tracker.entries.map((e) => ({ ...e, turnCompleted: true })),
    };
    const upsertCompleted = upsertCombatantInTracker(roundDoneTracker, {
      refId: 'p1:fast',
      ownerId: 'p1',
      displayName: 'Jolteon',
      side: 'players',
      baseInitiative: 9,
      currentHp: 6,
    });
    expect(upsertCompleted.activeTurnRefId).toBeNull();

    const upsertKo = upsertCombatantInTracker(roundDoneTracker, {
      refId: 'p1:ko-mon',
      ownerId: 'p1',
      displayName: 'Magikarp',
      side: 'players',
      baseInitiative: 3,
      currentHp: 0,
    });
    expect(upsertKo.activeTurnRefId).toBeNull();

    // Switch non-pivot di attivo veloce verso sostituto lento -> activeTurnRefId si riallinea al combattente più veloce in attesa
    const freshTracker = rollTurnTrackerInitiatives(
      [
        {
          refId: 'p1:fast',
          ownerId: 'p1',
          displayName: 'Jolteon',
          side: 'players',
          baseInitiative: 8,
          currentHp: 6,
        },
        {
          refId: 'foe:mid',
          ownerId: 'wild',
          displayName: 'Machoke',
          side: 'foes',
          baseInitiative: 6,
          currentHp: 6,
        },
      ],
      { rng: () => 0.5 }, // die=4 => Jolteon 12 (attivo), Machoke 10
    );
    const switched = replaceCombatantOnSwitch(
      freshTracker,
      'p1:fast',
      {
        refId: 'p1:slow',
        ownerId: 'p1',
        displayName: 'Snorlax',
        baseInitiative: 1,
        currentHp: 10,
      },
      {
        isPivot: false,
        hpByRefId: { 'p1:slow': 10, 'foe:mid': 6 },
        rng: () => 0.0, // die=1 => Snorlax 2 (< Machoke 10)
      },
    );
    expect(switched.tracker.activeTurnRefId).toBe('foe:mid');
  });

  it('P2-N06 / P2-N11: delayActiveTurn solo sul turno attivo, advanceTurn esclude trainer, npc:/foe: Master-controlled e guardie NaN/Infinity', () => {
    const tracker = rollTurnTrackerInitiatives(
      [
        {
          refId: 'p1:pika',
          ownerId: 'p1',
          displayName: 'Pikachu',
          side: 'players',
          baseInitiative: 7,
          currentHp: 6,
        },
        {
          refId: 'npc:rivale:eevee',
          ownerId: 'npc',
          displayName: 'Eevee',
          side: 'foes',
          baseInitiative: 5,
          currentHp: 6,
          entityKind: 'pokemon',
        },
        {
          refId: 'trainer:rivale',
          ownerId: 'npc',
          displayName: 'Rivale',
          side: 'foes',
          baseInitiative: 4,
          currentHp: 8,
          entityKind: 'trainer',
        },
      ],
      { rng: () => 0.5 },
    );

    const hpMap = {
      'p1:pika': 6,
      'npc:rivale:eevee': 6,
      'trainer:rivale': 8,
    };

    // delayActiveTurn su slot NON attivo è no-op
    const ignoredDelay = delayActiveTurn(tracker, 'npc:rivale:eevee', hpMap);
    expect(ignoredDelay).toBe(tracker);
    expect(
      ignoredDelay.entries.find((e) => e.refId === 'npc:rivale:eevee')?.delayed,
    ).toBe(false);

    // advanceTurn: quando tocca a p1:pika o all'altro lato, esclude trainer dai bersagli suggeriti
    const trWithPlayerMonAndTrainer = rollTurnTrackerInitiatives(
      [
        {
          refId: 'npc:rivale:eevee',
          ownerId: 'npc',
          displayName: 'Eevee',
          side: 'foes',
          baseInitiative: 9,
          currentHp: 6,
          entityKind: 'pokemon',
        },
        {
          refId: 'p1:pika',
          ownerId: 'p1',
          displayName: 'Pikachu',
          side: 'players',
          baseInitiative: 6,
          currentHp: 6,
          entityKind: 'pokemon',
        },
        {
          refId: 'trainer:p1',
          ownerId: 'p1',
          displayName: 'Ash',
          side: 'players',
          baseInitiative: 3,
          currentHp: 8,
          entityKind: 'trainer',
        },
      ],
      { rng: () => 0.5 },
    );
    const advFromFoe = advanceTurn(trWithPlayerMonAndTrainer, {
      'npc:rivale:eevee': 6,
      'p1:pika': 6,
      'trainer:p1': 8,
    });
    expect(advFromFoe.nextActiveRefId).toBe('p1:pika');
    // Ora tocca a p1:pika; se passiamo da un altro combattente a npc:rivale:eevee con trainer:p1 e p1:pika vivi, suggerisce SOLO p1:pika
    const advBack = advanceTurn(
      {
        ...trWithPlayerMonAndTrainer,
        activeTurnRefId: 'trainer:p1',
      },
      {
        'npc:rivale:eevee': 6,
        'p1:pika': 6,
        'trainer:p1': 8,
      },
    );
    expect(advBack.nextActiveRefId).toBe('npc:rivale:eevee');
    expect(advBack.autoSuggestedDefenderRefId).toBe('p1:pika');

    // isMasterControlledActor riconosce prefissi npc: e foe:
    expect(isMasterControlledActor('custom-npc-id', 'npc:rivale:eevee')).toBe(true);
    expect(isMasterControlledActor('custom-foe-id', 'foe:boss:mewtwo')).toBe(true);
    expect(isMasterControlledActor('player-1', 'player:player-1:pika')).toBe(false);

    // P2-N11: NaN e Infinity non corrompono actionsUsed
    const nanRec = recordCombatantAction(tracker, 'p1:pika', Number.NaN);
    expect(nanRec.entries.find((e) => e.refId === 'p1:pika')?.actionsUsed).toBe(0);
    const infAdj = adjustCombatantActions(tracker, 'p1:pika', Number.POSITIVE_INFINITY);
    expect(infAdj.entries.find((e) => e.refId === 'p1:pika')?.actionsUsed).toBe(0);
  });

  it('P2-M08 / P2-N05: manovre con Paralisi (min 0), Dolore (esente Vitalità), Confusione e guardie sfida ambientale (KO, duplicato, immunità abilità)', () => {
    const pika = createPokemonFromSpecies(speciesMap.pikachu, 'rookie', movesMap);
    pika.attributes.dexterity = 2;
    pika.attributes.strength = 3;
    pika.attributes.vitality = 3;
    pika.skills.brawl = 1;
    pika.skills.athletic = 1;
    pika.currentHp = 1; // Dolore -2
    pika.statuses = [
      { id: 'paralysis', roundsElapsed: 0, treatmentSuccesses: 0 },
      { id: 'confusion', roundsElapsed: 0, treatmentSuccesses: 0 },
    ];

    // Disarm usa Destrezza effettiva (2 - 2 = 0) + Rissa(1) = 1 dado
    const disarmRes = rollPokemonManeuver(
      pika,
      speciesMap.pikachu,
      'disarm',
      'videogame',
      makeRngSeq([6]),
    );
    expect(disarmRes.dicePool).toBe(1);
    expect(disarmRes.netSuccesses).toBe(0); // 1 succ - dolore - confusione => 0

    // Body-shield (Difendi un Alleato, Corebook p. 544) usa Volontà (maxWill) senza Abilità:
    // ESENTE da Penalità Dolore, subisce solo Confusione (-1)
    const pikaMaxWill = calculateDerivedStats(
      pika,
      speciesMap.pikachu,
      'videogame',
    ).maxWill;
    const shieldRes = rollPokemonManeuver(
      pika,
      speciesMap.pikachu,
      'body-shield',
      'videogame',
      makeRngSeq(Array(pikaMaxWill).fill(6)),
    );
    expect(shieldRes.dicePool).toBe(pikaMaxWill);
    expect(shieldRes.netSuccesses).toBe(pikaMaxWill - 1); // maxWill - 0 dolore - 1 confusione

    // Allenatore con Dolore e Paralisi: disarm subisce Dolore, body-shield (Volontà) è esente
    const hurtTrainer = normalizeTrainer({
      name: 'Brock',
      rank: 'rookie',
      strength: 3,
      dexterity: 2,
      vitality: 3,
      insight: 2,
      skills: { athletic: 1, brawl: 1 },
      currentHp: 1, // Dolore -2
      statuses: [{ id: 'paralysis', roundsElapsed: 0, treatmentSuccesses: 0 }],
    });
    const trDisarm = rollTrainerManeuver(hurtTrainer, 'disarm', makeRngSeq([6]));
    expect(trDisarm.dicePool).toBe(1); // effDex(0) + brawl(1)
    expect(trDisarm.netSuccesses).toBe(0); // 1 - 2 dolore => 0

    const trMaxWill = calculateTrainerDerivedStats(hurtTrainer).maxWill;
    const trShield = rollTrainerManeuver(
      hurtTrainer,
      'body-shield',
      makeRngSeq(Array(trMaxWill).fill(6)),
    );
    expect(trShield.dicePool).toBe(trMaxWill);
    expect(trShield.netSuccesses).toBe(trMaxWill); // esente da Dolore

    // P2-N05: Sfida ambientale — KO, stato già presente e immunità abilità
    const koMon = createPokemonFromSpecies(speciesMap.pikachu, 'rookie', movesMap);
    koMon.currentHp = 0;
    expect(
      rollEnvChallengeEndOfRound(koMon, speciesMap.pikachu, 'sewer', makeRngSeq([6, 6]))
        .triggered,
    ).toBe(false);

    const poisonedMon = createPokemonFromSpecies(speciesMap.pikachu, 'rookie', movesMap);
    poisonedMon.statuses = [{ id: 'poison', roundsElapsed: 0, treatmentSuccesses: 0 }];
    const sewerEsc = rollEnvChallengeEndOfRound(
      poisonedMon,
      speciesMap.pikachu,
      'sewer',
      makeRngSeq([6, 6]),
    );
    expect(sewerEsc.triggered).toBe(true);
    expect(sewerEsc.statusToApply).toBe('badlyPoisoned');

    poisonedMon.statuses = [{ id: 'badlyPoisoned', roundsElapsed: 0, treatmentSuccesses: 0 }];
    expect(
      rollEnvChallengeEndOfRound(
        poisonedMon,
        speciesMap.pikachu,
        'sewer',
        makeRngSeq([6, 6]),
      ).triggered,
    ).toBe(false);

    const insomniaMon = createPokemonFromSpecies(speciesMap.pikachu, 'rookie', movesMap, {
      abilityId: 'insonnia',
    });
    expect(
      rollEnvChallengeEndOfRound(
        insomniaMon,
        speciesMap.pikachu,
        'enchanted-flowers',
        makeRngSeq([6, 6]),
      ).triggered,
    ).toBe(false);
  });

  it('P2-D02: Disobbedienza Corebook solo per delta Rango (+1 Bassa = sola Lealtà vs Diff 3, +2+ Alta = indipendente)', () => {
    const starterTrainer = normalizeTrainer({
      name: 'Red',
      rank: 'starter',
      socialAttributes: { cool: 5, tough: 5, beauty: 5, cute: 5, clever: 5 },
      skills: { empathy: 5, intimidate: 5 },
    });

    // Pari rango anche con Lealtà 0 => nessuna disobbedienza
    const sameRank = createPokemonFromSpecies(speciesMap.pikachu, 'starter', movesMap);
    sameRank.loyalty = 0;
    const sameStatus = getDisobedienceStatus(sameRank, starterTrainer.rank);
    expect(sameStatus.required).toBe(false);
    expect(sameStatus.level).toBe('none');
    expect(rollDisobedienceCheck(starterTrainer, sameRank, makeRngSeq([1])).obeys).toBe(
      true,
    );

    // +1 Rango => Bassa Disobbedienza: tira SOLO Lealtà (3 d6) vs Difficoltà 3
    const plusOne = createPokemonFromSpecies(speciesMap.pikachu, 'rookie', movesMap);
    plusOne.loyalty = 3;
    const lowStatus = getDisobedienceStatus(plusOne, starterTrainer.rank);
    expect(lowStatus.required).toBe(true);
    expect(lowStatus.level).toBe('low');
    expect(lowStatus.difficulty).toBe(3);
    expect(lowStatus.trainingTpMultiplier).toBe(0.5);

    const lowPass = rollDisobedienceCheck(starterTrainer, plusOne, makeRngSeq([6, 6, 6]));
    expect(lowPass.dicePool).toBe(3);
    expect(lowPass.obeys).toBe(true);

    const lowFail = rollDisobedienceCheck(starterTrainer, plusOne, makeRngSeq([6, 6, 1]));
    expect(lowFail.dicePool).toBe(3);
    expect(lowFail.obeys).toBe(false);

    // +2 Ranghi => Alta Disobbedienza: agisce di testa propria, obeys = false, 0 PA
    const plusTwo = createPokemonFromSpecies(speciesMap.pikachu, 'standard', movesMap);
    plusTwo.loyalty = 5;
    const highStatus = getDisobedienceStatus(plusTwo, starterTrainer.rank);
    expect(highStatus.required).toBe(true);
    expect(highStatus.level).toBe('high');
    expect(highStatus.actsIndependently).toBe(true);
    expect(highStatus.trainingTpMultiplier).toBe(0);

    const highRoll = rollDisobedienceCheck(
      starterTrainer,
      plusTwo,
      makeRngSeq([6, 6, 6, 6, 6]),
    );
    expect(highRoll.dicePool).toBe(0);
    expect(highRoll.obeys).toBe(false);
  });

  it('P2-C07 / P2-D05 / P2-N02: razioni days*team.length, Rigenergia prima di applyLongRest, CampRest 1 Letale senza Felicità gratis, guardie ExtendedCheck e specie mancante', () => {
    const monA = createPokemonFromSpecies(speciesMap.pikachu, 'rookie', movesMap, {
      instanceId: 'm1',
      abilityId: 'rigenergia',
    });
    monA.currentHp = 2;
    monA.lethalDamage = 3;
    monA.happiness = 2;
    const monB = createPokemonFromSpecies(speciesMap.bulbasaur, 'rookie', movesMap, {
      instanceId: 'm2',
    });
    monB.happiness = 2;
    const monC = createPokemonFromSpecies(speciesMap.charmander, 'rookie', movesMap, {
      instanceId: 'm3',
    });

    const trainer = normalizeTrainer({
      name: 'Brock',
      inventory: { 'cibo-pokemon': 10 },
    });

    const tick = executeManualNewDayTick({
      trainer,
      team: [monA, monB, monC],
      speciesMap,
      options: {
        ...DEFAULT_MANUAL_NEW_DAY_OPTIONS,
        days: 2,
        applyLongRest: true,
        consumeRations: true,
        triggerRegenerator: true,
      },
      rng: () => 0.9,
    });
    // 2 giorni * 3 Pokémon = 6 razioni consumate (restano 4)
    expect(tick.report.rationsConsumed).toBe(6);
    expect(tick.trainer.inventory?.['cibo-pokemon']).toBe(4);
    // Rigenergia valutata PRIMA di applyLongRest registra cure reali > 0
    expect(
      tick.report.trainerOutcome?.regeneratorHealedByPokemonId['m1'],
    ).toBeGreaterThan(0);

    // Squadra vuota: skip razioni senza warning
    const emptyTick = executeManualNewDayTick({
      trainer,
      team: [],
      speciesMap,
      options: {
        ...DEFAULT_MANUAL_NEW_DAY_OPTIONS,
        days: 2,
        consumeRations: true,
      },
    });
    expect(emptyTick.report.rationsConsumed).toBe(0);
    expect(emptyTick.report.warningsIt).toHaveLength(0);

    // P2-D05: runCampRest (16h con Danni Letali stabilizzati) guarisce 1 Danno Letale e NON regala +1 Felicità
    const campNoFood = runCampRest(
      trainer,
      [{ ...monA, lethalDamageStabilized: true }, monB],
      speciesMap,
      'videogame',
      false,
      { hours: 16 },
    );
    expect(campNoFood.updatedTeam[0].lethalDamage).toBe(2); // 3 -> 2 (16h stabilized)
    expect(campNoFood.updatedTeam[0].happiness).toBe(2); // invariata senza cibo
    expect(campNoFood.updatedTeam[1].happiness).toBe(2);

    // P2-N02: addExtendedCheckContribution ignora contributi se check non è 'active'
    let ext = createExtendedCheck({
      title: 'Test',
      targetSuccesses: 2,
      now: 1000,
    });
    ext = addExtendedCheckContribution(ext, {
      playerId: 'p1',
      playerName: 'A',
      actorName: 'Pikachu',
      successes: 2,
      diceRolled: 3,
      timestamp: 1001,
    });
    expect(ext.status).toBe('succeeded');
    const afterClosed = addExtendedCheckContribution(ext, {
      playerId: 'p2',
      playerName: 'B',
      actorName: 'Eevee',
      successes: 3,
      diceRolled: 4,
      timestamp: 1002,
    });
    expect(afterClosed.contributions).toHaveLength(1);
    expect(afterClosed.currentSuccesses).toBe(2);

    // P2-N02: resolveOutOfCombatDailyAbilities skippa Rigenergia se specie mancante
    const unknownMon = {
      ...monA,
      speciesId: 'missingno-unknown',
      currentHp: 2,
    };
    const dailyMissing = resolveOutOfCombatDailyAbilities({
      team: [unknownMon],
      speciesMap,
      days: 1,
      triggerHoneyGather: false,
      triggerRegenerator: true,
      triggerPickup: false,
    });
    expect(dailyMissing.updatedTeam[0].currentHp).toBe(2);
    expect(dailyMissing.regeneratorHealedByPokemonId['m1']).toBeUndefined();
  });

  it('P2-C08 / P2-N03 / P2-D04 / P2-N11: medicina non spreca oggetti / blocca KO & Dynamax, allenamento critico D+3 con penalità/disobbedienza/delta reali, pensione rollDie e NaN', () => {
    const healthyMon = createPokemonFromSpecies(speciesMap.pikachu, 'rookie', movesMap);
    healthyMon.currentHp = 8;
    healthyMon.statuses = [];
    healthyMon.lethalDamage = 0;

    // Trattamento fallito (0 successi) o non applicabile (status su sano) NON consuma oggetto
    const failMed = applyMedicineTreatment({
      targetPokemon: { ...healthyMon, currentHp: 4 },
      targetMaxHp: 8,
      successes: 0,
      mode: 'hp',
      consumedItemId: 'pozione',
      trainerInventory: { pozione: 2 },
    });
    expect(failMed.ok).toBe(false);
    expect(failMed.updatedInventory?.pozione).toBe(2);

    const statusOnHealthy = applyMedicineTreatment({
      targetPokemon: healthyMon,
      targetMaxHp: 8,
      successes: 2,
      mode: 'status',
      consumedItemId: 'antidoto',
      trainerInventory: { antidoto: 1 },
    });
    expect(statusOnHealthy.ok).toBe(false);
    expect(statusOnHealthy.updatedInventory?.antidoto).toBe(1);

    // Non rianima KO con pozione normale, ma sì con Revitalizzante
    const koMon = { ...healthyMon, currentHp: 0 };
    const potionOnKo = applyMedicineTreatment({
      targetPokemon: koMon,
      targetMaxHp: 8,
      successes: 2,
      mode: 'hp',
      consumedItemId: 'pozione',
      trainerInventory: { pozione: 1 },
    });
    expect(potionOnKo.ok).toBe(false);
    expect(potionOnKo.updatedPokemon.currentHp).toBe(0);
    expect(potionOnKo.updatedInventory?.pozione).toBe(1);

    const reviveOnKo = applyMedicineTreatment({
      targetPokemon: koMon,
      targetMaxHp: 8,
      successes: 2,
      mode: 'hp',
      consumedItemId: 'revitalizzante',
      trainerInventory: { revitalizzante: 1 },
    });
    expect(reviveOnKo.ok).toBe(true);
    expect(reviveOnKo.updatedPokemon.currentHp).toBe(1);
    expect(reviveOnKo.updatedInventory?.revitalizzante).toBeUndefined();

    const maxReviveOnKo = applyMedicineTreatment({
      targetPokemon: koMon,
      targetMaxHp: 8,
      successes: 1,
      mode: 'hp',
      consumedItemId: 'revitalizzante-max',
      trainerInventory: { 'revitalizzante-max': 1 },
    });
    expect(maxReviveOnKo.ok).toBe(true);
    expect(maxReviveOnKo.updatedPokemon.currentHp).toBe(8);
    expect(maxReviveOnKo.updatedInventory?.['revitalizzante-max']).toBeUndefined();

    // Non taglia i PS di un Pokémon Dynamax (currentHp > targetMaxHp)
    const dynamaxMon = { ...healthyMon, currentHp: 18 };
    const healDynamax = applyMedicineTreatment({
      targetPokemon: dynamaxMon,
      targetMaxHp: 10,
      successes: 2,
      mode: 'hp',
      consumedItemId: 'pozione',
      trainerInventory: { pozione: 1 },
    });
    expect(healDynamax.ok).toBe(false);
    expect(healDynamax.updatedPokemon.currentHp).toBe(18);
    expect(healDynamax.updatedInventory?.pozione).toBe(1);

    // P2-D04 & P2-N03: Allenamento critico a diff + 3, Disobbedienza e delta reali post-clamping
    const trainee = createPokemonFromSpecies(speciesMap.pikachu, 'rookie', movesMap);
    trainee.attributes.strength = 3;
    trainee.skills.brawl = 2; // 5 d6
    trainee.happiness = 5; // già al massimo
    trainee.loyalty = 3;

    // 4 successi a diff 2 => successo normale (NON critico: soglia critico è 2 + 3 = 5)
    const nonCrit = runTrainingSession(
      trainee,
      'strength',
      'brawl',
      2,
      makeRngSeq([6, 6, 6, 6, 1]),
    );
    expect(nonCrit.succeeded).toBe(true);
    expect(nonCrit.tpGained).toBe(2);
    expect(nonCrit.loyaltyDelta).toBe(0);
    expect(nonCrit.happinessDelta).toBe(0); // già a 5 => delta reale 0
    expect(nonCrit.summaryText).not.toContain('Felicità');

    // 5 successi a diff 2 => Critico (+3 PA; Felicità/Lealtà guidate dal roleplay per Corebook 3.0 pp. 29, 109)
    const crit = runTrainingSession(
      trainee,
      'strength',
      'brawl',
      2,
      makeRngSeq([6, 6, 6, 6, 6]),
    );
    expect(crit.tpGained).toBe(3);
    expect(crit.loyaltyDelta).toBe(0);

    // Bassa Disobbedienza (+1 Rango) dimezza i PA (floor(3/2) = 1), Alta Disobbedienza (+2) dà 0 PA
    const lowDisobTrain = runTrainingSession(
      trainee,
      'strength',
      'brawl',
      2,
      makeRngSeq([6, 6, 6, 6, 6]),
      { trainerRank: 'starter' },
    );
    expect(lowDisobTrain.tpGained).toBe(1);

    const highDisobMon = createPokemonFromSpecies(speciesMap.pikachu, 'standard', movesMap);
    const highDisobTrain = runTrainingSession(
      highDisobMon,
      'strength',
      'brawl',
      2,
      makeRngSeq([6, 6, 6, 6, 6]),
      { trainerRank: 'starter' },
    );
    expect(highDisobTrain.tpGained).toBe(0);

    // P2-N03: Pensione — NaN/0 rifiutati senza +1 Felicità, rng() === 1 clampato a 6 via rollDie
    const daycareNaN = runDaycareStay(trainee, Number.NaN);
    expect(daycareNaN.days).toBe(0);
    expect(daycareNaN.tpGained).toBe(0);
    expect(daycareNaN.happinessDelta).toBe(0);

    const daycareMaxRng = runDaycareStay({ ...trainee, happiness: 5 }, 2, () => 1);
    expect(daycareMaxRng.dailyRolls).toEqual([6, 6]);
    expect(daycareMaxRng.tpGained).toBe(12);
    expect(daycareMaxRng.happinessDelta).toBe(0);

    // P2-N11: createExtendedCheck e executeCraftingRecipe con NaN
    const safeExt = createExtendedCheck({
      title: 'Safe',
      targetSuccesses: Number.NaN,
      maxRounds: Number.POSITIVE_INFINITY,
      now: 1234,
    });
    expect(safeExt.targetSuccesses).toBe(1);
    expect(safeExt.maxRounds).toBeUndefined();

    const craftFailNaN = executeCraftingRecipe({
      trainer: normalizeTrainer({ name: 'Artigiano', money: 500 }),
      recipeId: 'craft-poke-ball',
      craftingSuccesses: Number.NaN,
    });
    expect(craftFailNaN.ok).toBe(false);
  });
});

describe('Corebook v3.0 — Weather, Terrain, Environment & Status Modules', () => {
  const mkRng = (rolls: number[]): (() => number) => {
    let i = 0;
    return () => {
      const face = rolls[i % rolls.length] ?? 1;
      i += 1;
      return (face - 0.5) / 6;
    };
  };

  const makeSpecies = (
    id: string,
    types: PokemonSpecies['types'],
  ): PokemonSpecies => ({
    id,
    dexNumber: 999,
    name: id,
    types,
    baseHp: 4,
    suggestedRank: 'standard',
    evolutiveStage: 'Final',
    evolutionInfoIt: '',
    heightM: 1,
    weightKg: 20,
    attributes: {
      strength: { min: 1, max: 5 },
      dexterity: { min: 1, max: 5 },
      vitality: { min: 1, max: 5 },
      special: { min: 1, max: 5 },
      insight: { min: 1, max: 5 },
    },
    abilities: [],
    descriptionIt: '',
    learnset: [],
  });

  const makeMon = (overrides: Partial<PokemonInstance> = {}): PokemonInstance => ({
    instanceId: 'test-mon',
    speciesId: 'normal-mon',
    nickname: 'TestMon',
    rank: 'standard',
    nature: 'Docile',
    abilityId: 'none',
    attributes: {
      strength: 3,
      dexterity: 3,
      vitality: 2,
      special: 3,
      insight: 2,
    },
    socialAttributes: { tough: 1, cool: 1, beauty: 1, cute: 1, clever: 1 },
    skills: {
      brawl: 2,
      channel: 2,
      clash: 2,
      evasion: 2,
      alert: 1,
      athletic: 2,
      nature: 1,
      stealth: 1,
      charm: 1,
      etiquette: 1,
      intimidate: 1,
      perform: 1,
    },
    currentHp: 10,
    currentWill: 5,
    statuses: [],
    knownMoveIds: [],
    happiness: 2,
    loyalty: 2,
    trainingPoints: 0,
    ...overrides,
  });

  const makeMove = (overrides: Partial<MoveData> = {}): MoveData => ({
    id: 'test-move',
    name: 'Test Move',
    nameIt: 'Mossa Test',
    type: 'Normal',
    category: 'Special',
    power: 3,
    accuracyAttributes: ['dexterity'],
    accuracySkills: ['channel'],
    target: 'single',
    effectIt: '',
    ...overrides,
  });

  const normalSp = makeSpecies('normal-mon', ['Normal']);
  const fireSp = makeSpecies('fire-mon', ['Fire']);
  const iceSp = makeSpecies('ice-mon', ['Ice']);
  const flyingSp = makeSpecies('flying-mon', ['Flying']);
  const waterFlyingSp = makeSpecies('water-flying-mon', ['Water', 'Flying']);

  it('exports all extracted weather, terrain, environment, and status modules with legacy re-exports intact', () => {
    expect(combatModule.WEATHER_LABELS_IT).toBe(weatherModule.WEATHER_LABELS_IT);
    expect(combatModule.isPokemonGrounded).toBe(terrainModule.isPokemonGrounded);
    expect(combatModule.ENV_CHALLENGE_CONFIGS).toBe(
      environmentModule.ENV_CHALLENGE_CONFIGS,
    );
    expect(maneuversModule.ENV_CHALLENGE_CONFIGS).toBe(
      environmentModule.ENV_CHALLENGE_CONFIGS,
    );
    expect(maneuversModule.rollEnvChallengeEndOfRound).toBe(
      environmentModule.rollEnvChallengeEndOfRound,
    );
    expect(combatModule.inflictStatus).toBe(statusesModule.inflictStatus);
    expect(combatModule.resolveContactStatusAbilities).toBe(
      statusesModule.resolveContactStatusAbilities,
    );
  });

  it('Sole Cocente [p. 92]: reduces Water total final damage by 1 (not dice pool) and blocks Freeze with Master override', () => {
    const atk = makeMon({ nickname: 'Squirtle' });
    const def = makeMon({ nickname: 'Rattata' });
    const waterMove = makeMove({ id: 'pistolacqua', type: 'Water', power: 3 });

    const poolNone = calculateDamagePool(
      {
        attacker: atk,
        attackerSpecies: normalSp,
        defender: def,
        defenderSpecies: normalSp,
        move: waterMove,
        defenseMode: 'videogame',
        weather: 'none',
      },
      typeChart,
    );
    const poolSunny = calculateDamagePool(
      {
        attacker: atk,
        attackerSpecies: normalSp,
        defender: def,
        defenderSpecies: normalSp,
        move: waterMove,
        defenseMode: 'videogame',
        weather: 'sunny',
      },
      typeChart,
    );
    // Dice pool is unchanged (no -1 die penalty)
    expect(poolSunny.finalDicePool).toBe(poolNone.finalDicePool);

    // Final damage is reduced by 1 under Sole Cocente
    const dmgNone = rollDamage(
      {
        attacker: atk,
        attackerSpecies: normalSp,
        defender: def,
        defenderSpecies: normalSp,
        move: waterMove,
        defenseMode: 'videogame',
        weather: 'none',
      },
      typeChart,
      mkRng([6, 6, 6, 6]),
    );
    const dmgSunny = rollDamage(
      {
        attacker: atk,
        attackerSpecies: normalSp,
        defender: def,
        defenderSpecies: normalSp,
        move: waterMove,
        defenseMode: 'videogame',
        weather: 'sunny',
      },
      typeChart,
      mkRng([6, 6, 6, 6]),
    );
    expect(dmgSunny.finalDamage).toBe(dmgNone.finalDamage - 1);

    // Freeze blocked under Sole Cocente, allowed with masterOverride
    const blockedFreeze = inflictStatus(def, normalSp, 'frozen', {
      weather: 'sunny',
    });
    expect(blockedFreeze.applied).toBe(false);
    expect(blockedFreeze.blockedReason).toContain('Sole Cocente');

    const overriddenFreeze = inflictStatus(def, normalSp, 'frozen', {
      weather: 'sunny',
      masterOverride: true,
    });
    expect(overriddenFreeze.applied).toBe(true);
    expect(overriddenFreeze.appliedId).toBe('frozen');
  });

  it('Pioggia [p. 92]: reduces Fire total final damage by 1 (not dice pool) and blocks Burn 2/3 with Master override', () => {
    const atk = makeMon({ nickname: 'Charmander' });
    const def = makeMon({ nickname: 'Rattata' });
    const fireMove = makeMove({ id: 'braciere', type: 'Fire', power: 3 });

    const poolNone = calculateDamagePool(
      {
        attacker: atk,
        attackerSpecies: normalSp,
        defender: def,
        defenderSpecies: normalSp,
        move: fireMove,
        defenseMode: 'videogame',
        weather: 'none',
      },
      typeChart,
    );
    const poolRain = calculateDamagePool(
      {
        attacker: atk,
        attackerSpecies: normalSp,
        defender: def,
        defenderSpecies: normalSp,
        move: fireMove,
        defenseMode: 'videogame',
        weather: 'rain',
      },
      typeChart,
    );
    expect(poolRain.finalDicePool).toBe(poolNone.finalDicePool);

    const dmgNone = rollDamage(
      {
        attacker: atk,
        attackerSpecies: normalSp,
        defender: def,
        defenderSpecies: normalSp,
        move: fireMove,
        defenseMode: 'videogame',
        weather: 'none',
      },
      typeChart,
      mkRng([6, 6, 6, 6]),
    );
    const dmgRain = rollDamage(
      {
        attacker: atk,
        attackerSpecies: normalSp,
        defender: def,
        defenderSpecies: normalSp,
        move: fireMove,
        defenseMode: 'videogame',
        weather: 'rain',
      },
      typeChart,
      mkRng([6, 6, 6, 6]),
    );
    expect(dmgRain.finalDamage).toBe(dmgNone.finalDamage - 1);

    // Burn 1 is allowed under Rain, but Burn 2, Burn 3, and Burn 1 -> Burn 2 escalation are blocked
    const burn1Ok = inflictStatus(def, normalSp, 'burn1', { weather: 'rain' });
    expect(burn1Ok.applied).toBe(true);

    const burn2Blocked = inflictStatus(def, normalSp, 'burn2', {
      weather: 'rain',
    });
    expect(burn2Blocked.applied).toBe(false);
    expect(burn2Blocked.blockedReason).toContain('Pioggia');

    const burnEscalateBlocked = inflictStatus(
      burn1Ok.updatedPokemon,
      normalSp,
      'burn1',
      { weather: 'rain' },
    );
    expect(burnEscalateBlocked.applied).toBe(false);

    const burn3Override = inflictStatus(def, normalSp, 'burn3', {
      weather: 'rain',
      masterOverride: true,
    });
    expect(burn3Override.applied).toBe(true);
    expect(burn3Override.appliedId).toBe('burn3');
  });

  it('Neve, Bufera, and Extreme Weathers [p. 93-94]: Freeze +1 Chance Die, 7 HP / Def 3 Ice Block, Bufera DoT, Desertico/Temporale/Vento Misterioso', () => {
    const atk = makeMon({ nickname: 'Glaceon' });
    const def = makeMon({ nickname: 'Eevee' });
    const iceBeam = makeMove({
      id: 'geloraggio',
      type: 'Ice',
      power: 3,
      chanceEffects: [
        { dice: 1, status: 'frozen', descriptionIt: '1 Dado Opp. Congelamento' },
      ],
    });

    // +1 Freeze Chance Die under snow and hail (bufera)
    const rollSnow = rollDamage(
      {
        attacker: atk,
        attackerSpecies: iceSp,
        defender: def,
        defenderSpecies: normalSp,
        move: iceBeam,
        defenseMode: 'videogame',
        weather: 'snow',
      },
      typeChart,
      mkRng([6, 6, 6, 6, 6, 6, 1, 6]),
    );
    expect(rollSnow.chanceResults[0]?.roll.dice).toHaveLength(2);

    const rollHail = rollDamage(
      {
        attacker: atk,
        attackerSpecies: iceSp,
        defender: def,
        defenderSpecies: normalSp,
        move: iceBeam,
        defenseMode: 'videogame',
        weather: 'hail',
      },
      typeChart,
      mkRng([6, 6, 6, 6, 6, 6, 1, 6]),
    );
    expect(rollHail.chanceResults[0]?.roll.dice).toHaveLength(2);

    // Snow upgrades Freeze Ice Block to 7 HP & Defense 3
    const frozenInSnow = inflictStatus(def, normalSp, 'frozen', {
      weather: 'snow',
    });
    expect(frozenInSnow.applied).toBe(true);
    expect(frozenInSnow.updatedPokemon.statuses[0]?.iceBlockHp).toBe(7);

    const iceHitSnow = resolveFreezeIceBlockDamage(frozenInSnow.updatedPokemon, {
      incomingDamage: 5,
      moveType: 'Normal',
      weather: 'snow',
    });
    // max(1, 5 - 3) = 2 damage -> 5 HP left
    expect(iceHitSnow.damageToIceBlock).toBe(2);
    expect(iceHitSnow.remainingIceBlockHp).toBe(5);
    expect(iceHitSnow.shattered).toBe(false);

    // Bufera ('hail') deals 1 Neutral end-of-round damage to non-Ice; Ice is immune; Snow deals 0
    const hailDotNonIce = processEndOfRoundStatuses(def, normalSp, 'videogame', {
      weather: 'hail',
    });
    expect(hailDotNonIce.totalDamage).toBe(1);
    expect(hailDotNonIce.updatedPokemon.currentHp).toBe(9);

    const hailDotIce = processEndOfRoundStatuses(atk, iceSp, 'videogame', {
      weather: 'hail',
    });
    expect(hailDotIce.totalDamage).toBe(0);

    const snowDotNonIce = processEndOfRoundStatuses(def, normalSp, 'videogame', {
      weather: 'snow',
    });
    expect(snowDotNonIce.totalDamage).toBe(0);

    // Desertico ('harsh-sunlight') blocks Water damage unless masterOverride
    const waterMove = makeMove({ id: 'idropompa', type: 'Water', power: 4 });
    const blockedWater = rollDamage(
      {
        attacker: atk,
        attackerSpecies: normalSp,
        defender: def,
        defenderSpecies: normalSp,
        move: waterMove,
        defenseMode: 'videogame',
        weather: 'harsh-sunlight',
      },
      typeChart,
      mkRng([6, 6, 6, 6]),
    );
    expect(blockedWater.breakdown.immune).toBe(true);
    expect(blockedWater.finalDamage).toBe(0);

    const overrideWater = rollDamage(
      {
        attacker: atk,
        attackerSpecies: normalSp,
        defender: def,
        defenderSpecies: normalSp,
        move: waterMove,
        defenseMode: 'videogame',
        weather: 'harsh-sunlight',
        masterOverride: true,
      },
      typeChart,
      mkRng([6, 6, 6, 6]),
    );
    expect(overrideWater.breakdown.immune).toBe(false);
    expect(overrideWater.finalDamage).toBeGreaterThan(0);

    // Temporale ('heavy-rain') blocks Fire damage unless masterOverride
    const fireMove = makeMove({ id: 'lanciafiamme', type: 'Fire', power: 4 });
    const blockedFire = rollDamage(
      {
        attacker: atk,
        attackerSpecies: normalSp,
        defender: def,
        defenderSpecies: normalSp,
        move: fireMove,
        defenseMode: 'videogame',
        weather: 'heavy-rain',
      },
      typeChart,
      mkRng([6, 6, 6, 6]),
    );
    expect(blockedFire.breakdown.immune).toBe(true);
    expect(blockedFire.finalDamage).toBe(0);

    // Vento Misterioso ('strong-winds') removes Flying weaknesses
    const electricVsFlyingNormal = getTypeEffectiveness(
      'Electric',
      flyingSp.types,
      typeChart,
    );
    expect(electricVsFlyingNormal.modifier).toBe(1);

    const electricVsFlyingWinds = getTypeEffectiveness(
      'Electric',
      flyingSp.types,
      typeChart,
      undefined,
      undefined,
      'strong-winds',
    );
    expect(electricVsFlyingWinds.modifier).toBe(0);

    // Dual-type Water/Flying: Electric is +2 normally, +1 under strong-winds (Water weakness preserved)
    const electricVsWaterFlyingWinds = getTypeEffectiveness(
      'Electric',
      waterFlyingSp.types,
      typeChart,
      undefined,
      undefined,
      'strong-winds',
    );
    expect(electricVsWaterFlyingWinds.modifier).toBe(1);
  });

  it('Terrains & Groundedness [p. 475, 486, 523]: Misty Dragon Power 0 & status cure/immunity, Electric Sleep cure/immunity, Psychic reaction block, airborne exemptions', () => {
    const groundedMon = makeMon({ nickname: 'Pikachu' });
    const flyingMon = makeMon({ nickname: 'Pidgeot' });
    const levitateMon = makeMon({ nickname: 'Gengar', abilityId: 'levitate' });
    const balloonMon = makeMon({
      nickname: 'Heatran',
      heldItem: 'palloncino',
    });
    const poppedBalloonMon = makeMon({
      nickname: 'HeatranPopped',
      heldItem: 'palloncino',
      itemConsumedInBattle: true,
    });

    expect(isPokemonGrounded(groundedMon, normalSp)).toBe(true);
    expect(isPokemonGrounded(flyingMon, flyingSp)).toBe(false);
    expect(isPokemonGrounded(levitateMon, normalSp)).toBe(false);
    expect(isPokemonGrounded(balloonMon, normalSp)).toBe(false);
    expect(isPokemonGrounded(poppedBalloonMon, normalSp)).toBe(true);

    // Misty Terrain: Dragon Physical & Special move Power = 0
    const dragonClaw = makeMove({
      id: 'dragartigli',
      type: 'Dragon',
      category: 'Physical',
      power: 4,
    });
    const dragonPoolMisty = calculateDamagePool(
      {
        attacker: groundedMon,
        attackerSpecies: normalSp,
        defender: groundedMon,
        defenderSpecies: normalSp,
        move: dragonClaw,
        defenseMode: 'videogame',
        terrain: 'misty',
      },
      typeChart,
    );
    expect(dragonPoolMisty.movePower).toBe(0);

    // Misty Terrain [p. 486]: cures statuses on activation for ALL Pokémon (grounded and airborne)
    const burnedGrounded = makeMon({
      statuses: [{ id: 'burn1', roundsElapsed: 0, treatmentSuccesses: 0 }],
    });
    const mistyCure = applyTerrainActivationEffects(
      'misty',
      burnedGrounded,
      normalSp,
    );
    expect(mistyCure.updatedPokemon.statuses).toHaveLength(0);
    expect(mistyCure.curedStatuses).toEqual(['burn1']);

    const burnedFlying = makeMon({
      statuses: [{ id: 'burn1', roundsElapsed: 0, treatmentSuccesses: 0 }],
    });
    const mistyAirborne = applyTerrainActivationEffects(
      'misty',
      burnedFlying,
      flyingSp,
    );
    expect(mistyAirborne.updatedPokemon.statuses).toHaveLength(0);
    expect(mistyAirborne.curedStatuses).toEqual(['burn1']);

    const burnedLevitate = makeMon({
      abilityId: 'levitate',
      statuses: [{ id: 'poison', roundsElapsed: 0, treatmentSuccesses: 0 }],
    });
    const mistyLevitate = applyTerrainActivationEffects(
      'misty',
      burnedLevitate,
      normalSp,
    );
    expect(mistyLevitate.updatedPokemon.statuses).toHaveLength(0);
    expect(mistyLevitate.curedStatuses).toEqual(['poison']);

    // Misty Terrain [p. 486]: blocks new statuses on BOTH grounded and airborne (override bypasses)
    const mistyGroundedStatus = inflictStatus(groundedMon, normalSp, 'paralysis', {
      terrain: 'misty',
    });
    expect(mistyGroundedStatus.applied).toBe(false);
    expect(mistyGroundedStatus.blockedReason).toContain('Campo Nebbioso');
    expect(mistyGroundedStatus.blockedReason).not.toContain('a terra');

    expect(
      inflictStatus(groundedMon, normalSp, 'paralysis', {
        terrain: 'misty',
        masterOverride: true,
      }).applied,
    ).toBe(true);

    const mistyAirborneStatus = inflictStatus(levitateMon, normalSp, 'paralysis', {
      terrain: 'misty',
    });
    expect(mistyAirborneStatus.applied).toBe(false);
    expect(mistyAirborneStatus.blockedReason).toContain('Campo Nebbioso');
    expect(mistyAirborneStatus.blockedReason).not.toContain('a terra');
    expect(
      inflictStatus(flyingMon, flyingSp, 'burn1', { terrain: 'misty' }).applied,
    ).toBe(false);
    expect(
      inflictStatus(flyingMon, flyingSp, 'burn1', {
        terrain: 'misty',
        masterOverride: true,
      }).applied,
    ).toBe(true);

    // Electric Terrain [p. 475]: cures Sleep on activation & blocks Sleep on grounded ONLY, allows on airborne
    const sleepingGrounded = makeMon({
      statuses: [{ id: 'sleep', roundsElapsed: 0, treatmentSuccesses: 0 }],
    });
    const electricCure = applyTerrainActivationEffects(
      'electric',
      sleepingGrounded,
      normalSp,
    );
    expect(electricCure.updatedPokemon.statuses).toHaveLength(0);
    expect(electricCure.curedStatuses).toEqual(['sleep']);

    const sleepingFlying = makeMon({
      statuses: [{ id: 'sleep', roundsElapsed: 0, treatmentSuccesses: 0 }],
    });
    const electricFlyingNoCure = applyTerrainActivationEffects(
      'electric',
      sleepingFlying,
      flyingSp,
    );
    expect(electricFlyingNoCure.updatedPokemon.statuses).toHaveLength(1);

    expect(
      inflictStatus(groundedMon, normalSp, 'sleep', { terrain: 'electric' })
        .applied,
    ).toBe(false);
    expect(
      inflictStatus(balloonMon, normalSp, 'sleep', { terrain: 'electric' })
        .applied,
    ).toBe(true);

    // Psychic Terrain [p. 523]: grounded defenders CAN Evade incoming Reaction moves;
    // grounded actors CANNOT use Reaction or Late-Reaction moves unless masterOverride is true
    const quickAttack = makeMove({
      id: 'attacco-rapido',
      category: 'Physical',
      reaction: 1,
    });
    const delayedMove = makeMove({
      id: 'mossa-ritardata',
      category: 'Physical',
      lateReaction: 1,
    });
    const tackleMove = makeMove({
      id: 'azione',
      category: 'Physical',
    });

    // Grounded defender Evading an incoming Reaction move is ALLOWED
    const psychicEvasionAllowed = resolveReaction(
      'evasion',
      groundedMon,
      normalSp,
      normalSp,
      2,
      quickAttack,
      'videogame',
      typeChart,
      { terrain: 'psychic' },
      mkRng([6, 6, 6]),
    );
    expect(psychicEvasionAllowed.allowed).toBe(true);

    // Grounded defender Clashing with a Reaction move is BLOCKED
    const psychicClashReactionBlocked = resolveReaction(
      'clash',
      groundedMon,
      normalSp,
      normalSp,
      2,
      tackleMove,
      'videogame',
      typeChart,
      { terrain: 'psychic', clashMove: quickAttack },
      mkRng([6, 6, 6]),
    );
    expect(psychicClashReactionBlocked.allowed).toBe(false);
    expect(psychicClashReactionBlocked.blockedReason).toContain('Campo Psichico');

    // Grounded defender Clashing with a Late-Reaction move is BLOCKED
    const psychicDelayedBlocked = resolveReaction(
      'clash',
      groundedMon,
      normalSp,
      normalSp,
      2,
      tackleMove,
      'videogame',
      typeChart,
      { terrain: 'psychic', clashMove: delayedMove },
      mkRng([6, 6, 6]),
    );
    expect(psychicDelayedBlocked.allowed).toBe(false);
    expect(psychicDelayedBlocked.blockedReason).toContain('Campo Psichico');

    // Master override bypasses Psychic Terrain block
    const psychicOverridden = resolveReaction(
      'clash',
      groundedMon,
      normalSp,
      normalSp,
      2,
      tackleMove,
      'videogame',
      typeChart,
      { terrain: 'psychic', clashMove: quickAttack, masterOverride: true },
      mkRng([6, 6, 6]),
    );
    expect(psychicOverridden.allowed).toBe(true);

    // Airborne Pokémon (Flying / Levitate / Palloncino) exempt from Psychic Terrain block
    const psychicFlyingAllowed = resolveReaction(
      'clash',
      flyingMon,
      flyingSp,
      normalSp,
      2,
      tackleMove,
      'videogame',
      typeChart,
      { terrain: 'psychic', clashMove: quickAttack },
      mkRng([6, 6, 6]),
    );
    expect(psychicFlyingAllowed.allowed).toBe(true);

    // Actor-level helper checkPsychicTerrainMoveBlock
    const actorBlockedReaction = checkPsychicTerrainMoveBlock(
      'psychic',
      groundedMon,
      normalSp,
      quickAttack,
    );
    expect(actorBlockedReaction.blocked).toBe(true);
    expect(actorBlockedReaction.blockedReason).toContain('Campo Psichico');

    const actorBlockedLate = checkPsychicTerrainMoveBlock(
      'psychic',
      groundedMon,
      normalSp,
      delayedMove,
    );
    expect(actorBlockedLate.blocked).toBe(true);

    expect(
      checkPsychicTerrainMoveBlock('psychic', groundedMon, normalSp, tackleMove)
        .blocked,
    ).toBe(false);
    expect(
      checkPsychicTerrainMoveBlock('psychic', groundedMon, normalSp, quickAttack, {
        masterOverride: true,
      }).blocked,
    ).toBe(false);
    expect(
      checkPsychicTerrainMoveBlock('psychic', flyingMon, flyingSp, quickAttack)
        .blocked,
    ).toBe(false);
    expect(
      checkPsychicTerrainMoveBlock('psychic', levitateMon, normalSp, delayedMove)
        .blocked,
    ).toBe(false);
  });

  it('Environmental Challenges [p. 95]: all five challenges match Corebook rules', () => {
    const atk = makeMon({ nickname: 'Bulbasaur' });
    const def = makeMon({ nickname: 'Eevee' });
    const rangedMove = makeMove({
      id: 'fogliame',
      type: 'Grass',
      isRanged: true,
      power: 3,
    });

    // 1. enchanted-flowers: no end-of-round Sleep, blocks Evasion (override bypasses), -2 incoming damage
    expect(
      rollEnvChallengeEndOfRound(def, normalSp, 'enchanted-flowers', mkRng([6, 6, 6]))
        .triggered,
    ).toBe(false);

    const flowerEvasionBlocked = resolveReaction(
      'evasion',
      def,
      normalSp,
      normalSp,
      1,
      rangedMove,
      'videogame',
      typeChart,
      { envChallenge: 'enchanted-flowers' },
      mkRng([6, 6]),
    );
    expect(flowerEvasionBlocked.allowed).toBe(false);
    expect(flowerEvasionBlocked.blockedReason).toContain('Fiori Incantevoli');

    const flowerEvasionOverride = resolveReaction(
      'evasion',
      def,
      normalSp,
      normalSp,
      1,
      rangedMove,
      'videogame',
      typeChart,
      { envChallenge: 'enchanted-flowers', masterOverride: true },
      mkRng([6, 6]),
    );
    expect(flowerEvasionOverride.allowed).toBe(true);

    const dmgNoEnv = rollDamage(
      {
        attacker: atk,
        attackerSpecies: normalSp,
        defender: def,
        defenderSpecies: normalSp,
        move: rangedMove,
        defenseMode: 'videogame',
      },
      typeChart,
      mkRng([6, 6, 6, 6]),
    );
    const dmgFlowers = rollDamage(
      {
        attacker: atk,
        attackerSpecies: normalSp,
        defender: def,
        defenderSpecies: normalSp,
        move: rangedMove,
        defenseMode: 'videogame',
        envChallenge: 'enchanted-flowers',
      },
      typeChart,
      mkRng([6, 6, 6, 6]),
    );
    expect(dmgFlowers.finalDamage).toBe(Math.max(0, dmgNoEnv.finalDamage - 2));

    // 2. sewer: 3 Chance Dice for Poison
    expect(ENV_CHALLENGE_CONFIGS.sewer.endOfRoundChanceDice).toBe(3);
    const sewerHitOn3rd = rollEnvChallengeEndOfRound(
      def,
      normalSp,
      'sewer',
      mkRng([1, 1, 6]),
    );
    expect(sewerHitOn3rd.triggered).toBe(true);
    expect(sewerHitOn3rd.statusToApply).toBe('poison');

    // 3. dense-jungle: no -1 Ranged accuracy penalty, +2 dice to Stealth & Nature
    const accRangedNone = calculateAccuracyPool({
      attacker: atk,
      attackerSpecies: normalSp,
      move: rangedMove,
      actionNumber: 1,
      defenseMode: 'videogame',
      envChallenge: 'none',
    });
    const accRangedJungle = calculateAccuracyPool({
      attacker: atk,
      attackerSpecies: normalSp,
      move: rangedMove,
      actionNumber: 1,
      defenseMode: 'videogame',
      envChallenge: 'dense-jungle',
    });
    expect(accRangedJungle.removedSuccesses).toBe(accRangedNone.removedSuccesses);
    expect(getEnvChallengeSkillBonus('dense-jungle', 'stealth')).toBe(2);
    expect(getEnvChallengeSkillBonus('dense-jungle', 'nature')).toBe(2);
    expect(getEnvChallengeSkillBonus('dense-jungle', 'brawl')).toBe(0);

    // 4. elevated-platforms: no +1 Ranged damage die; end-of-round Dex + Athletic balance check (2 Neutral dmg on fail)
    const poolRangedNone = calculateDamagePool(
      {
        attacker: atk,
        attackerSpecies: normalSp,
        defender: def,
        defenderSpecies: normalSp,
        move: rangedMove,
        defenseMode: 'videogame',
        envChallenge: 'none',
      },
      typeChart,
    );
    const poolRangedElevated = calculateDamagePool(
      {
        attacker: atk,
        attackerSpecies: normalSp,
        defender: def,
        defenderSpecies: normalSp,
        move: rangedMove,
        defenseMode: 'videogame',
        envChallenge: 'elevated-platforms',
      },
      typeChart,
    );
    expect(poolRangedElevated.finalDicePool).toBe(poolRangedNone.finalDicePool);

    const balanceFail = rollEnvChallengeEndOfRound(
      def,
      normalSp,
      'elevated-platforms',
      mkRng([1, 1, 1, 1, 1]),
    );
    expect(balanceFail.triggered).toBe(true);
    expect(balanceFail.damageToApply).toBe(2);

    const balancePass = rollEnvChallengeEndOfRound(
      def,
      normalSp,
      'elevated-platforms',
      mkRng([6, 1, 1, 1, 1]),
    );
    expect(balancePass.triggered).toBe(false);
    expect(balancePass.damageToApply).toBe(0);

    // Flying-type Pokémon skip the elevated-platforms balance check automatically
    expect(ENV_CHALLENGE_CONFIGS['elevated-platforms'].effectIt).toContain(
      'non Volante',
    );
    const flyingExempt = rollEnvChallengeEndOfRound(
      def,
      flyingSp,
      'elevated-platforms',
      mkRng([1, 1, 1, 1, 1]),
    );
    expect(flyingExempt.triggered).toBe(false);
    expect(flyingExempt.damageToApply).toBe(0);
    expect(flyingExempt.summaryIt).toBeNull();

    // Terastallize into Flying exempts a non-Flying Pokémon; Terastallize into non-Flying removes exemption
    const teraFlyingExempt = rollEnvChallengeEndOfRound(
      def,
      normalSp,
      'elevated-platforms',
      mkRng([1, 1, 1, 1, 1]),
      {
        activeTransform: {
          kind: 'terastallize',
          teraType: 'Flying',
        },
      },
    );
    expect(teraFlyingExempt.triggered).toBe(false);
    expect(teraFlyingExempt.damageToApply).toBe(0);

    const teraNonFlyingChecks = rollEnvChallengeEndOfRound(
      def,
      flyingSp,
      'elevated-platforms',
      mkRng([1, 1, 1, 1, 1]),
      {
        activeTransform: {
          kind: 'terastallize',
          teraType: 'Fire',
        },
      },
    );
    expect(teraNonFlyingChecks.triggered).toBe(true);
    expect(teraNonFlyingChecks.damageToApply).toBe(2);

    // 5. sprinklers: no Water/Electric/Fire dice mods, treats all Pokémon on field as Water type
    const electricMove = makeMove({ id: 'tuonoshock', type: 'Electric', power: 2 });
    const sprinklersPool = calculateDamagePool(
      {
        attacker: atk,
        attackerSpecies: fireSp,
        defender: def,
        defenderSpecies: normalSp,
        move: electricMove,
        defenseMode: 'videogame',
        envChallenge: 'sprinklers',
      },
      typeChart,
    );
    // Defender is treated as Water -> Electric is Super Effective (+1)
    expect(sprinklersPool.typeEffectiveness.modifier).toBe(1);
    // No +1 Electric dice bonus: rawPool = special(3) + power(2) - spDef(2) = 3
    expect(sprinklersPool.finalDicePool).toBe(3);

    const waterMove = makeMove({ id: 'pistolacqua', type: 'Water', power: 2 });
    const sprinklersWaterStab = calculateDamagePool(
      {
        attacker: atk,
        attackerSpecies: fireSp,
        defender: def,
        defenderSpecies: fireSp,
        move: waterMove,
        defenseMode: 'videogame',
        envChallenge: 'sprinklers',
      },
      typeChart,
    );
    // Attacker is treated as Water -> gains Water STAB (+1), Defender treated as Water -> resists Water (-1)
    expect(sprinklersWaterStab.stab).toBe(1);
    expect(sprinklersWaterStab.typeEffectiveness.modifier).toBe(-1);
  });

  it('Misty Terrain + Toxic Spikes [p. 486] & Sound moves bypassing Cover and Screens [p. 86]', () => {
    const switcher = makeMon({ nickname: 'Eevee', currentHp: 10 });

    // Toxic Spikes under Misty Terrain blocks Poison and Badly Poisoned and logs blockedReason
    const mistyPoisonBlocked = resolveEntryHazardsOnSwitch(
      switcher,
      normalSp,
      ['toxic-spikes'],
      typeChart,
      'videogame',
      { rng: mkRng([2]), terrain: 'misty' },
    );
    expect(mistyPoisonBlocked.updatedPokemon.statuses).toHaveLength(0);
    expect(
      mistyPoisonBlocked.events.some((e) => e.includes('Campo Nebbioso')),
    ).toBe(true);

    const mistyBadlyBlocked = resolveEntryHazardsOnSwitch(
      switcher,
      normalSp,
      ['toxic-spikes'],
      typeChart,
      'videogame',
      { rng: mkRng([6]), terrain: 'misty' },
    );
    expect(mistyBadlyBlocked.updatedPokemon.statuses).toHaveLength(0);
    expect(
      mistyBadlyBlocked.events.some((e) => e.includes('Campo Nebbioso')),
    ).toBe(true);

    // Master override allows Toxic Spikes to inflict status under Misty Terrain
    const mistyOverrideApplied = resolveEntryHazardsOnSwitch(
      switcher,
      normalSp,
      ['toxic-spikes'],
      typeChart,
      'videogame',
      { rng: mkRng([6]), terrain: 'misty', masterOverride: true },
    );
    expect(mistyOverrideApplied.updatedPokemon.statuses[0]?.id).toBe(
      'badlyPoisoned',
    );

    // Sound moves [p. 86]: bypass Full Cover, Cover defense bonus, Cover formula label, and Screens
    const atk = makeMon({ nickname: 'Exploud' });
    const def = makeMon({ nickname: 'Eevee' });
    const specialSoundMove = makeMove({
      id: 'granvoce',
      type: 'Normal',
      category: 'Special',
      power: 3,
      isSound: true,
    });
    const physicalSoundMove = makeMove({
      id: 'mossa-suono-fisica',
      type: 'Normal',
      category: 'Physical',
      power: 3,
      isSound: true,
    });
    const normalSpecialMove = makeMove({
      id: 'attacco-normale',
      type: 'Normal',
      category: 'Special',
      power: 3,
    });

    // Non-sound move blocked by Full Cover; Sound move bypasses Full Cover
    const nonSoundFullCover = calculateDamagePool(
      {
        attacker: atk,
        attackerSpecies: normalSp,
        defender: def,
        defenderSpecies: normalSp,
        move: normalSpecialMove,
        defenseMode: 'videogame',
        defenderCover: 'full',
      },
      typeChart,
    );
    expect(nonSoundFullCover.immune).toBe(true);

    const soundFullCover = calculateDamagePool(
      {
        attacker: atk,
        attackerSpecies: normalSp,
        defender: def,
        defenderSpecies: normalSp,
        move: specialSoundMove,
        defenseMode: 'videogame',
        defenderCover: 'full',
      },
      typeChart,
    );
    expect(soundFullCover.immune).toBe(false);
    expect(soundFullCover.finalDicePool).toBeGreaterThan(0);

    // Sound move ignores Cover defense bonus and omits Riparo label
    const soundNoCover = calculateDamagePool(
      {
        attacker: atk,
        attackerSpecies: normalSp,
        defender: def,
        defenderSpecies: normalSp,
        move: specialSoundMove,
        defenseMode: 'videogame',
        defenderCover: 'none',
      },
      typeChart,
    );
    const soundThreeQuarterCover = calculateDamagePool(
      {
        attacker: atk,
        attackerSpecies: normalSp,
        defender: def,
        defenderSpecies: normalSp,
        move: specialSoundMove,
        defenseMode: 'videogame',
        defenderCover: 'threeQuarters',
      },
      typeChart,
    );
    const nonSoundThreeQuarterCover = calculateDamagePool(
      {
        attacker: atk,
        attackerSpecies: normalSp,
        defender: def,
        defenderSpecies: normalSp,
        move: normalSpecialMove,
        defenseMode: 'videogame',
        defenderCover: 'threeQuarters',
      },
      typeChart,
    );
    expect(nonSoundThreeQuarterCover.targetDefenseValue).toBeGreaterThan(
      soundNoCover.targetDefenseValue,
    );
    expect(nonSoundThreeQuarterCover.formulaText).toContain('Riparo');
    expect(soundThreeQuarterCover.targetDefenseValue).toBe(
      soundNoCover.targetDefenseValue,
    );
    expect(soundThreeQuarterCover.finalDicePool).toBe(soundNoCover.finalDicePool);
    expect(soundThreeQuarterCover.formulaText).not.toContain('Riparo');

    // Soundproof still blocks Sound moves even behind Full Cover
    const soundproofDef = makeMon({
      nickname: 'Voltorb',
      abilityId: 'soundproof',
    });
    const soundVsSoundproof = calculateDamagePool(
      {
        attacker: atk,
        attackerSpecies: normalSp,
        defender: soundproofDef,
        defenderSpecies: normalSp,
        move: specialSoundMove,
        defenseMode: 'videogame',
        defenderCover: 'full',
      },
      typeChart,
    );
    expect(soundVsSoundproof.immune).toBe(true);

    // Sound moves bypass Light Screen, Reflect, and Aurora Veil
    const dmgNoScreen = rollDamage(
      {
        attacker: atk,
        attackerSpecies: normalSp,
        defender: def,
        defenderSpecies: normalSp,
        move: specialSoundMove,
        defenseMode: 'videogame',
        defenderScreens: [],
      },
      typeChart,
      mkRng([6, 6, 6, 6, 6]),
    );
    const dmgSoundLightScreen = rollDamage(
      {
        attacker: atk,
        attackerSpecies: normalSp,
        defender: def,
        defenderSpecies: normalSp,
        move: specialSoundMove,
        defenseMode: 'videogame',
        defenderScreens: ['light-screen'],
      },
      typeChart,
      mkRng([6, 6, 6, 6, 6]),
    );
    const dmgSoundAuroraVeil = rollDamage(
      {
        attacker: atk,
        attackerSpecies: normalSp,
        defender: def,
        defenderSpecies: normalSp,
        move: specialSoundMove,
        defenseMode: 'videogame',
        defenderScreens: ['aurora-veil'],
      },
      typeChart,
      mkRng([6, 6, 6, 6, 6]),
    );
    expect(dmgSoundLightScreen.finalDamage).toBe(dmgNoScreen.finalDamage);
    expect(dmgSoundAuroraVeil.finalDamage).toBe(dmgNoScreen.finalDamage);

    const dmgPhysSoundNoScreen = rollDamage(
      {
        attacker: atk,
        attackerSpecies: normalSp,
        defender: def,
        defenderSpecies: normalSp,
        move: physicalSoundMove,
        defenseMode: 'videogame',
        defenderScreens: [],
      },
      typeChart,
      mkRng([6, 6, 6, 6, 6]),
    );
    const dmgPhysSoundReflect = rollDamage(
      {
        attacker: atk,
        attackerSpecies: normalSp,
        defender: def,
        defenderSpecies: normalSp,
        move: physicalSoundMove,
        defenseMode: 'videogame',
        defenderScreens: ['reflect'],
      },
      typeChart,
      mkRng([6, 6, 6, 6, 6]),
    );
    expect(dmgPhysSoundReflect.finalDamage).toBe(dmgPhysSoundNoScreen.finalDamage);

    // Control: non-sound Special move is still reduced by 1 by Light Screen
    const dmgNonSoundNoScreen = rollDamage(
      {
        attacker: atk,
        attackerSpecies: normalSp,
        defender: def,
        defenderSpecies: normalSp,
        move: normalSpecialMove,
        defenseMode: 'videogame',
        defenderScreens: [],
      },
      typeChart,
      mkRng([6, 6, 6, 6, 6]),
    );
    const dmgNonSoundLightScreen = rollDamage(
      {
        attacker: atk,
        attackerSpecies: normalSp,
        defender: def,
        defenderSpecies: normalSp,
        move: normalSpecialMove,
        defenseMode: 'videogame',
        defenderScreens: ['light-screen'],
      },
      typeChart,
      mkRng([6, 6, 6, 6, 6]),
    );
    expect(dmgNonSoundLightScreen.finalDamage).toBe(
      dmgNonSoundNoScreen.finalDamage - 1,
    );
  });

  it('Statuses [p. 88-89, 91]: confusion self-damage, contact status stacking/escalation, infatuation & disabled, and backward compatibility', () => {
    const confusedMon = makeMon({
      nickname: 'Psyduck',
      statuses: [{ id: 'confusion', roundsElapsed: 0, treatmentSuccesses: 0 }],
    });
    const move = makeMove({ id: 'azione', category: 'Physical' });

    // Confused + missed -> confusionSelfDamage = 1
    const confusedMiss = rollAccuracy(
      {
        attacker: confusedMon,
        attackerSpecies: normalSp,
        move,
        actionNumber: 1,
        defenseMode: 'videogame',
      },
      mkRng([1, 1, 1, 1, 1]),
    );
    expect(confusedMiss.hit).toBe(false);
    expect(confusedMiss.confusionSelfDamage).toBe(1);

    // Confused + hit -> confusionSelfDamage = 0
    const confusedHit = rollAccuracy(
      {
        attacker: confusedMon,
        attackerSpecies: normalSp,
        move,
        actionNumber: 1,
        defenseMode: 'videogame',
      },
      mkRng([6, 6, 6, 6, 6]),
    );
    expect(confusedHit.hit).toBe(true);
    expect(confusedHit.confusionSelfDamage).toBe(0);

    // Contact abilities stack statuses and allow Burn/Poison escalation
    const paralyzedAttacker = makeMon({
      nickname: 'Attacker',
      abilityId: 'velentocco',
      statuses: [{ id: 'paralysis', roundsElapsed: 0, treatmentSuccesses: 0 }],
    });
    const poisonedFlameDefender = makeMon({
      nickname: 'Magmar',
      abilityId: 'corpodifuoco',
      statuses: [{ id: 'poison', roundsElapsed: 0, treatmentSuccesses: 0 }],
    });
    const contactStacked = resolveContactStatusAbilities({
      attacker: paralyzedAttacker,
      defender: poisonedFlameDefender,
      attackerTypes: ['Normal'],
      defenderTypes: ['Fire'],
      move: { category: 'Physical', isRanged: false },
      rng: () => 0.99,
    });
    expect(contactStacked.attackerStatus).toBe('burn2');
    expect(contactStacked.defenderStatus).toBe('poison');

    // Escalate Burn 1 + Burn 2 (Corpodifuoco) -> Burn 3 and Poison -> Badly Poisoned via inflictStatus
    const burnedAttacker = makeMon({
      statuses: [{ id: 'burn1', roundsElapsed: 0, treatmentSuccesses: 0 }],
    });
    const contactBurnEsc = resolveContactStatusAbilities({
      attacker: burnedAttacker,
      defender: poisonedFlameDefender,
      attackerTypes: ['Normal'],
      defenderTypes: ['Fire'],
      move: { category: 'Physical', isRanged: false },
      rng: () => 0.99,
    });
    expect(contactBurnEsc.attackerStatus).toBe('burn2');
    const escalatedBurn = inflictStatus(
      burnedAttacker,
      normalSp,
      contactBurnEsc.attackerStatus!,
    );
    expect(escalatedBurn.applied).toBe(true);
    expect(escalatedBurn.appliedId).toBe('burn3');

    const escalatedPoison = inflictStatus(
      poisonedFlameDefender,
      fireSp,
      contactStacked.defenderStatus!,
    );
    expect(escalatedPoison.applied).toBe(true);
    expect(escalatedPoison.appliedId).toBe('badlyPoisoned');

    // Infatuation & Disabled infliction, optional disabledMoveId, and labels
    expect(STATUS_LABELS_IT.infatuation).toBe('Infatuazione');
    expect(STATUS_LABELS_IT.disabled).toBe('Inibizione');
    expect(STATUS_SHORT.infatuation).toBe('INF');
    expect(STATUS_SHORT.disabled).toBe('INI');

    const infRes = inflictStatus(makeMon(), normalSp, 'infatuation');
    expect(infRes.applied).toBe(true);
    expect(infRes.updatedPokemon.statuses[0]?.id).toBe('infatuation');

    const disRes = inflictStatus(makeMon(), normalSp, 'disabled', {
      disabledMoveId: 'fulmine',
    });
    expect(disRes.applied).toBe(true);
    expect(disRes.updatedPokemon.statuses[0]?.id).toBe('disabled');
    expect(disRes.updatedPokemon.statuses[0]?.disabledMoveId).toBe('fulmine');

    // Backward compatibility: persisted 'hail' weather & ActiveStatus without disabledMoveId
    expect(VALID_WEATHER_IDS.has('hail')).toBe(true);
    expect(VALID_WEATHER_IDS.has('snow')).toBe(true);
    expect(VALID_WEATHER_IDS.has('harsh-sunlight')).toBe(true);
    expect(VALID_WEATHER_IDS.has('heavy-rain')).toBe(true);
    expect(VALID_WEATHER_IDS.has('strong-winds')).toBe(true);
    expect(WEATHER_LABELS_IT.hail).toBe('Bufera');
    expect(WEATHER_LABELS_IT.snow).toBe('Neve');

    const legacyDisabledMon = makeMon({
      statuses: [{ id: 'disabled', roundsElapsed: 1, treatmentSuccesses: 0 }],
    });
    expect(legacyDisabledMon.statuses[0]?.disabledMoveId).toBeUndefined();
    const legacyEor = processEndOfRoundStatuses(legacyDisabledMon, normalSp);
    expect(legacyEor.updatedPokemon.statuses[0]?.roundsElapsed).toBe(2);
  });
});

describe('Corebook v3.0 — Formule Speciali, Slavina, Pulizia Campi e Manovre Neutrali', () => {
  const makeRngSeq = (faces: number[]) => {
    let i = 0;
    return () => {
      const f = faces[i % faces.length] ?? 1;
      i += 1;
      return (f - 0.5) / 6;
    };
  };

  const baseSpecies = (overrides: Partial<PokemonSpecies> = {}): PokemonSpecies => ({
    ...speciesMap.pikachu,
    id: 'test-mon',
    name: 'Testmon',
    types: ['Normal'],
    baseHp: 6,
    abilities: ['overgrow'],
    ...overrides,
  });

  const baseMon = (overrides: Partial<PokemonInstance> = {}): PokemonInstance => ({
    instanceId: 'mon-1',
    speciesId: 'test-mon',
    nickname: 'Testmon',
    rank: 'rookie',
    abilityId: 'overgrow',
    nature: 'Audace',
    attributes: { strength: 3, dexterity: 3, vitality: 3, special: 3, insight: 3 },
    socialAttributes: { tough: 1, cool: 1, beauty: 1, cute: 1, clever: 1 },
    skills: { brawl: 1, athletic: 1, alert: 1, nature: 3 },
    currentHp: 9,
    currentWill: 6,
    trainingPoints: 0,
    happiness: 3,
    loyalty: 3,
    knownMoveIds: [],
    statuses: [],
    ...overrides,
  });

  const baseMove = (overrides: Partial<MoveData> = {}): MoveData => ({
    id: 'tackle',
    name: 'Tackle',
    nameIt: 'Azione',
    type: 'Normal',
    category: 'Physical',
    power: 0,
    accuracyAttributes: ['dexterity'],
    accuracySkills: ['brawl'],
    damageAttributes: ['strength'],
    target: 'single',
    effectIt: '',
    ...overrides,
  });

  it('Superzanna tira metà PS rimanenti (cap a 10 d6 Normale), ignora Difese e rispetta immunità Spettro', () => {
    const atk = baseMon({ currentHp: 8 });
    const tankDef = baseMon({ currentHp: 26 });
    const spAtk = baseSpecies({ types: ['Normal'] });
    const spNorm = baseSpecies({ types: ['Normal'], baseHp: 24 });
    const spGhost = baseSpecies({ types: ['Ghost'], baseHp: 24 });
    const move = baseMove({ id: 'superzanna', nameIt: 'Superzanna', type: 'Normal', category: 'Physical' });

    const capped = rollDamage(
      {
        attacker: atk,
        attackerSpecies: spAtk,
        defender: tankDef,
        defenderSpecies: spNorm,
        move,
        defenseMode: 'videogame',
      },
      typeChart,
      makeRngSeq([6, 6, 6, 1, 1, 1, 1, 1, 1, 1]),
    );
    expect(capped.breakdown.finalDicePool).toBe(10);
    expect(capped.diceRoll.diceCount).toBe(10);
    expect(capped.finalDamage).toBe(3);

    const ghostImmune = rollDamage(
      {
        attacker: atk,
        attackerSpecies: spNorm,
        defender: tankDef,
        defenderSpecies: spGhost,
        move,
        defenseMode: 'videogame',
      },
      typeChart,
      makeRngSeq([6, 6, 6]),
    );
    expect(ghostImmune.breakdown.immune).toBe(true);
    expect(ghostImmune.finalDamage).toBe(0);
  });

  it('Ira della Natura fallisce a 1 PS e tira metà PS rimanenti per difetto (max 10 d6)', () => {
    const atk = baseMon({ currentHp: 8 });
    const spNorm = baseSpecies({ types: ['Normal'] });
    const move = baseMove({ id: 'ira-della-natura', nameIt: 'Ira della Natura', type: 'Fairy', category: 'Special' });

    const oneHpFail = rollDamage(
      {
        attacker: atk,
        attackerSpecies: spNorm,
        defender: baseMon({ currentHp: 1 }),
        defenderSpecies: spNorm,
        move,
        defenseMode: 'videogame',
      },
      typeChart,
      makeRngSeq([6, 6]),
    );
    expect(oneHpFail.breakdown.fixedDamage).toBe(0);
    expect(oneHpFail.finalDamage).toBe(0);

    const halfRoll = rollDamage(
      {
        attacker: atk,
        attackerSpecies: spNorm,
        defender: baseMon({ currentHp: 9 }),
        defenderSpecies: spNorm,
        move,
        defenseMode: 'videogame',
      },
      typeChart,
      makeRngSeq([6, 6, 1, 1]),
    );
    expect(halfRoll.breakdown.finalDicePool).toBe(4);
    expect(halfRoll.finalDamage).toBe(2);
  });

  it('Catastrofe tira i PS totali del bersaglio, fallisce al secondo colpo in lotta, supporta override Master e si pulisce a fine lotta', () => {
    const atk = baseMon({ currentHp: 8 });
    const def = baseMon({ currentHp: 5, attributes: { strength: 2, dexterity: 2, vitality: 4, special: 2, insight: 2 } });
    const spNorm = baseSpecies({ types: ['Normal'], baseHp: 8 }); // maxHp = 8 + 4 = 12
    const move = baseMove({ id: 'catastrofe', nameIt: 'Catastrofe', type: 'Dark', category: 'Special', isLethal: true });

    const firstHit = rollDamage(
      {
        attacker: atk,
        attackerSpecies: spNorm,
        defender: def,
        defenderSpecies: spNorm,
        move,
        defenseMode: 'videogame',
      },
      typeChart,
      makeRngSeq([6, 6, 6, 6, 1, 1, 1, 1, 1, 1, 1, 1]),
    );
    expect(firstHit.breakdown.finalDicePool).toBe(12);
    expect(firstHit.finalDamage).toBe(4);

    const post = resolvePostMoveEffects({
      move,
      damageDealt: firstHit.finalDamage,
      attacker: atk,
      defender: def,
    });
    expect(post.markDefenderHitByCatastrofe).toBe(true);

    const alreadyHitDef = { ...def, hitByCatastrofeThisBattle: true };
    const secondHit = rollDamage(
      {
        attacker: atk,
        attackerSpecies: spNorm,
        defender: alreadyHitDef,
        defenderSpecies: spNorm,
        move,
        defenseMode: 'videogame',
      },
      typeChart,
      makeRngSeq([6, 6, 6]),
    );
    expect(secondHit.breakdown.fixedDamage).toBe(0);
    expect(secondHit.finalDamage).toBe(0);

    const masterOverride = rollDamage(
      {
        attacker: atk,
        attackerSpecies: spNorm,
        defender: alreadyHitDef,
        defenderSpecies: spNorm,
        move,
        defenseMode: 'videogame',
        ignoreRuinationLimit: true,
      },
      typeChart,
      makeRngSeq([6, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1]),
    );
    expect(masterOverride.breakdown.finalDicePool).toBe(12);
    expect(masterOverride.breakdown.warningIt).toContain('Override Master');
    expect(masterOverride.finalDamage).toBe(1);

    const cleaned = cleanPokemonAfterBattle(alreadyHitDef);
    expect(cleaned.hitByCatastrofeThisBattle).toBeUndefined();
  });

  it('Rimonta tira (PS max bersaglio − PS attaccante, max 10) e non riduce i PS sotto quelli dell’attaccante', () => {
    const atk = baseMon({ currentHp: 4 });
    const def = baseMon({ currentHp: 6, attributes: { strength: 2, dexterity: 2, vitality: 4, special: 2, insight: 2 } });
    const spNorm = baseSpecies({ types: ['Normal'], baseHp: 12 }); // maxHp = 16 -> diff = 12 -> cap 10 d6
    const move = baseMove({ id: 'rimonta', nameIt: 'Rimonta', type: 'Normal', category: 'Physical' });

    const capped = rollDamage(
      {
        attacker: atk,
        attackerSpecies: spNorm,
        defender: def,
        defenderSpecies: spNorm,
        move,
        defenseMode: 'videogame',
        ignorePainWithWill: true,
      },
      typeChart,
      makeRngSeq([6, 6, 6, 6, 6, 6, 6, 6, 6, 6]),
    );
    expect(capped.breakdown.finalDicePool).toBe(10);
    expect(capped.breakdown.maxDamageCap).toBe(2); // 6 - 4 = 2
    expect(capped.finalDamage).toBe(2);

    // Se defender.currentHp <= attacker.currentHp, maxDamageCap = 0 => 0 danni
    const floorZero = rollDamage(
      {
        attacker: baseMon({ currentHp: 7 }),
        attackerSpecies: spNorm,
        defender: baseMon({ currentHp: 5 }),
        defenderSpecies: spNorm,
        move,
        defenseMode: 'videogame',
        ignorePainWithWill: true,
      },
      typeChart,
      makeRngSeq([6, 6, 6, 6, 6]),
    );
    expect(floorZero.breakdown.maxDamageCap).toBe(0);
    expect(floorZero.finalDamage).toBe(0);
  });

  it('Panciamburo tira metà PS massimi come danno neutrale con rng inoltrato da resolvePostMoveEffects', () => {
    const atk = baseMon({ currentHp: 10 });
    const move = baseMove({ id: 'panciamburo', nameIt: 'Panciamburo', type: 'Normal', category: 'Support' });
    const post = resolvePostMoveEffects({
      move,
      damageDealt: 0,
      attacker: atk,
      attackerMaxHp: 12, // 6 d6
      rng: makeRngSeq([6, 5, 4, 1, 2, 3]), // 3 successi
    });
    expect(post.attackerSelfHpCost).toBe(3);
    expect(post.attackerStatChanges?.strength).toBe(3);
  });

  it('Slavina somma +2 da Neve (non Bufera) e +2 da danno subito nel Round (+4 dadi)', () => {
    const atk = baseMon({
      lastDamageTakenThisRound: { amount: 2, category: 'physical' },
    });
    const def = baseMon();
    const slavina = baseMove({ id: 'slavina', nameIt: 'Slavina', type: 'Ice', category: 'Physical', power: 2 });

    const bonusSnow = resolveDynamicMoveBonus({
      move: slavina,
      attacker: atk,
      defender: def,
      attackerDexterity: 3,
      defenderDexterity: 3,
      weather: 'snow',
    });
    expect(bonusSnow.bonusDice).toBe(4);

    const bonusHail = resolveDynamicMoveBonus({
      move: slavina,
      attacker: atk,
      defender: def,
      attackerDexterity: 3,
      defenderDexterity: 3,
      weather: 'hail',
    });
    expect(bonusHail.bonusDice).toBe(2);
  });

  it('Rapigiro e Scacciabruma impostano clearTerrain: true', () => {
    const atk = baseMon();
    const def = baseMon();

    const rapidSpin = resolvePostMoveEffects({
      move: baseMove({ id: 'rapigiro', nameIt: 'Rapigiro', type: 'Normal', category: 'Physical', power: 2 }),
      damageDealt: 1,
      attacker: atk,
      defender: def,
    });
    expect(rapidSpin.clearTerrain).toBe(true);
    expect(rapidSpin.clearAttackerHazards).toBe(true);

    const defog = resolvePostMoveEffects({
      move: baseMove({ id: 'scacciabruma', nameIt: 'Scacciabruma', type: 'Flying', category: 'Support' }),
      damageDealt: 0,
      attacker: atk,
      defender: def,
    });
    expect(defog.clearTerrain).toBe(true);
    expect(defog.clearAllHazards).toBe(true);
    expect(defog.clearAllScreens).toBe(true);
  });

  it('Manovre Neutrali: Afferrare (Atletica/Rissa), Difendi un Alleato (Volontà + avviso Lealtà), Stabilizzare (-Danni Letali, no Natura), Aiutare (Dadi Opp. max +6) e scaling multi-azione', () => {
    const sp = baseSpecies();
    const mon = baseMon({
      attributes: { strength: 3, dexterity: 2, vitality: 2, special: 2, insight: 3 },
      socialAttributes: { tough: 1, cool: 1, beauty: 1, cute: 1, clever: 3 },
      skills: { athletic: 3, brawl: 1, nature: 4, alert: 2 },
      loyalty: 2,
    });
    const trainer = normalizeTrainer({
      name: 'Misty',
      rank: 'rookie',
      strength: 2,
      dexterity: 3,
      vitality: 2,
      insight: 3,
      socialAttributes: { tough: 1, cool: 1, beauty: 1, cute: 1, clever: 3 },
      skills: { athletic: 3, brawl: 1, medicine: 2, alert: 1 },
    });

    // 1. Grapple usa la migliore tra Atletica (3) e Rissa (1) di default, o quella scelta
    const grappleAuto = rollPokemonManeuver(mon, sp, 'grapple', 'videogame', makeRngSeq([6, 1, 1, 1, 1, 1]));
    expect(grappleAuto.dicePool).toBe(6); // 3 str + 3 athletic
    expect(grappleAuto.requiredSuccesses).toBe(1);
    expect(grappleAuto.succeeded).toBe(true);
    expect(grappleAuto.maneuver.effectIt).toContain('Forza o Destrezza');

    const grappleBrawl = rollPokemonManeuver(mon, sp, 'grapple', 'videogame', makeRngSeq([6, 1, 1, 1]), {
      grappleSkill: 'brawl',
    });
    expect(grappleBrawl.dicePool).toBe(4); // 3 str + 1 brawl

    // 2. Body-shield usa maxWill senza abilità ed emette avviso morbido per Lealtà <= 2 senza bloccare
    const expectedMaxWill = calculateDerivedStats(mon, sp, 'videogame').maxWill; // 3 + 3 = 6
    const shieldLowLoyalty = rollPokemonManeuver(
      mon,
      sp,
      'body-shield',
      'videogame',
      makeRngSeq([6, 1, 1, 1, 1, 1]),
    );
    expect(shieldLowLoyalty.dicePool).toBe(expectedMaxWill);
    expect(shieldLowLoyalty.succeeded).toBe(true);
    expect(shieldLowLoyalty.warningIt).toContain('Lealtà');

    // 3. Stabilize: Pokémon usa Acume (socialAttributes.clever = 3) + 0 (ignora Natura = 4) e sottrae targetLethalDamage
    const pkmnStab = rollPokemonManeuver(mon, sp, 'stabilize', 'videogame', makeRngSeq([6, 6, 1]), {
      targetLethalDamage: 2,
    });
    expect(pkmnStab.dicePool).toBe(3); // 3 clever + 0 (no nature fallback)
    expect(pkmnStab.netSuccesses).toBe(0); // 2 succ - 2 lethal = 0
    expect(pkmnStab.succeeded).toBe(false);

    // Allenatore usa Acume (3) + Medicina (2) = 5 d6 e sottrae targetLethalDamage
    const trStab = rollTrainerManeuver(trainer, 'stabilize', makeRngSeq([6, 6, 6, 1, 1]), {
      targetLethalDamage: 2,
    });
    expect(trStab.dicePool).toBe(5);
    expect(trStab.netSuccesses).toBe(1); // 3 - 2 = 1 >= 1
    expect(trStab.succeeded).toBe(true);

    // 4. Help tira Dadi Opportunità sul pool dell'alleato (cap a +6 dadi bonus)
    const helpCap = rollPokemonManeuver(
      mon,
      sp,
      'help',
      'videogame',
      makeRngSeq([6, 6, 6, 6, 6, 6, 6, 6]),
      { helpDicePool: 8 },
    );
    expect(helpCap.isChanceRoll).toBe(true);
    expect(helpCap.dicePool).toBe(8);
    expect(helpCap.bonusDiceGranted).toBe(6);
    expect(helpCap.succeeded).toBe(true);

    const helpMiss = rollTrainerManeuver(
      trainer,
      'help',
      makeRngSeq([5, 5, 4, 3]),
      { helpDicePool: 4 },
    );
    expect(helpMiss.bonusDiceGranted).toBe(0);
    expect(helpMiss.succeeded).toBe(false);

    // 5. Scaling multi-azione (actionNumber - 1, tetto a 5)
    const multiPkmn = rollPokemonManeuver(
      mon,
      sp,
      'grapple',
      'videogame',
      makeRngSeq([6, 6, 1, 1, 1, 1]),
      { actionNumber: 3 },
    );
    expect(multiPkmn.requiredSuccesses).toBe(3); // base 1 + (3 - 1) = 3
    expect(multiPkmn.succeeded).toBe(false);

    const multiCap = rollTrainerManeuver(
      trainer,
      'shove',
      makeRngSeq([6, 6, 6, 6, 6]),
      { actionNumber: 6 },
    );
    expect(multiCap.requiredSuccesses).toBe(5); // cap a 5
    expect(multiCap.succeeded).toBe(true);
  });
});

describe('Corebook ITA v3.0 alignment: turn tracker & multi-battle rules', () => {
  const makeRngFromDice = (dice: number[]) => {
    let idx = 0;
    return () => {
      const d = dice[idx % dice.length];
      idx += 1;
      return (d - 0.5) / 6;
    };
  };

  const makeTestMon = (
    id: string,
    overrides: Partial<PokemonInstance> = {},
  ): PokemonInstance => ({
    instanceId: id,
    speciesId: 'pikachu',
    nickname: id,
    abilityId: 'static',
    nature: 'Hardy',
    rank: 'standard',
    currentHp: 10,
    currentWill: 4,
    trainingPoints: 0,
    happiness: 2,
    loyalty: 2,
    attributes: {
      strength: 4,
      dexterity: 3,
      vitality: 3,
      special: 4,
      insight: 3,
    },
    socialAttributes: {
      tough: 1,
      cool: 1,
      beauty: 1,
      cute: 1,
      clever: 1,
    },
    skills: {
      brawl: 2,
      channel: 2,
      clash: 1,
      evasion: 1,
      alert: 1,
      athletic: 1,
      nature: 0,
      stealth: 0,
      etiquette: 0,
      intimidate: 0,
      perform: 0,
    },
    knownMoveIds: [],
    statuses: [],
    isAlpha: false,
    ...overrides,
  });

  it('Req 1 [p. 69]: mid-round non-pivot switch defers until next round, rolls Initiative on startNextRoundInTracker, and allows Master jump override', () => {
    const tracker = rollTurnTrackerInitiatives(
      [
        {
          refId: 'p1:jolteon',
          ownerId: 'p1',
          displayName: 'Jolteon',
          side: 'players',
          baseInitiative: 8,
          currentHp: 6,
        },
        {
          refId: 'foe:snorlax',
          ownerId: 'wild',
          displayName: 'Snorlax',
          side: 'foes',
          baseInitiative: 3,
          currentHp: 10,
        },
      ],
      { round: 1, rng: makeRngFromDice([4, 4]) }, // Jolteon 12, Snorlax 7
    );
    expect(tracker.activeTurnRefId).toBe('p1:jolteon');

    // Non-pivot switch during round 1: incoming Pokémon waits until round 2
    const sw = replaceCombatantOnSwitch(
      tracker,
      'p1:jolteon',
      {
        refId: 'p1:garchomp',
        ownerId: 'p1',
        displayName: 'Garchomp',
        baseInitiative: 7,
        currentHp: 8,
      },
      {
        isPivot: false,
        hpByRefId: { 'p1:garchomp': 8, 'foe:snorlax': 10 },
      },
    );

    const garchompR1 = sw.tracker.entries.find(
      (e) => e.refId === 'p1:garchomp',
    )!;
    expect(garchompR1.awaitingNextRoundInitiative).toBe(true);
    expect(garchompR1.turnCompleted).toBe(true);
    expect(garchompR1.initiativeDie).toBe(0);
    expect(garchompR1.initiativeTotal).toBe(0);
    expect(sw.switchesUsedThisRound).toBe(1);
    expect(sw.overSwitchLimit).toBe(false);
    // Active turn advances to next eligible combatant (Snorlax), NOT Garchomp
    expect(sw.tracker.activeTurnRefId).toBe('foe:snorlax');

    // Master override via jumpToCombatantTurn clears awaitingNextRoundInitiative
    const jumped = jumpToCombatantTurn(sw.tracker, 'p1:garchomp');
    expect(jumped.activeTurnRefId).toBe('p1:garchomp');
    const jumpedEntry = jumped.entries.find((e) => e.refId === 'p1:garchomp')!;
    expect(jumpedEntry.awaitingNextRoundInitiative).toBe(false);
    expect(jumpedEntry.turnCompleted).toBe(false);

    // Next round rolls Initiative for waiting Pokémon and clears awaitingNextRoundInitiative
    const round2 = startNextRoundInTracker(
      sw.tracker,
      { 'p1:garchomp': 8, 'foe:snorlax': 10 },
      { nextRound: 2, rng: makeRngFromDice([5]) }, // die=5 => 7 + 5 = 12
    );
    const garchompR2 = round2.entries.find((e) => e.refId === 'p1:garchomp')!;
    expect(garchompR2.awaitingNextRoundInitiative).toBe(false);
    expect(garchompR2.turnCompleted).toBe(false);
    expect(garchompR2.initiativeDie).toBe(5);
    expect(garchompR2.initiativeTotal).toBe(12);
    expect(round2.activeTurnRefId).toBe('p1:garchomp');
  });

  it('Req 1b: pivot switch (isPivot: true) still preserves slot, Initiative, actionsUsed, and activeTurnRefId', () => {
    let tracker = rollTurnTrackerInitiatives(
      [
        {
          refId: 'p1:scizor',
          ownerId: 'p1',
          displayName: 'Scizor',
          side: 'players',
          baseInitiative: 6,
          currentHp: 6,
        },
        {
          refId: 'foe:machamp',
          ownerId: 'wild',
          displayName: 'Machamp',
          side: 'foes',
          baseInitiative: 3,
          currentHp: 8,
        },
      ],
      { round: 1, rng: makeRngFromDice([5, 2]) },
    );
    tracker = recordCombatantAction(tracker, 'p1:scizor', 2);

    const pivot = replaceCombatantOnSwitch(
      tracker,
      'p1:scizor',
      {
        refId: 'p1:rotom',
        ownerId: 'p1',
        displayName: 'Rotom',
        baseInitiative: 8,
        currentHp: 6,
      },
      { isPivot: true, hpByRefId: { 'p1:rotom': 6, 'foe:machamp': 8 } },
    );
    const rotom = pivot.tracker.entries.find((e) => e.refId === 'p1:rotom')!;
    expect(pivot.tracker.activeTurnRefId).toBe('p1:rotom');
    expect(rotom.initiativeDie).toBe(5);
    expect(rotom.initiativeTotal).toBe(11);
    expect(rotom.actionsUsed).toBe(2);
    expect(rotom.awaitingNextRoundInitiative).toBeFalsy();
  });

  it('Req 2 [p. 56]: full Initiative tie re-rolls and orders by initiativeTieBreaker instead of refId.localeCompare', () => {
    // Initial rolls: both roll 4 on baseInitiative 5 => total 9 (full tie).
    // Tie-break roll: 'a:alpha' rolls 2, 'z:zeta' rolls 6 => 'z:zeta' wins despite alphabetical order!
    const tracker = rollTurnTrackerInitiatives(
      [
        {
          refId: 'a:alpha',
          ownerId: 'p1',
          displayName: 'Alpha',
          side: 'players',
          baseInitiative: 5,
          currentHp: 6,
        },
        {
          refId: 'z:zeta',
          ownerId: 'wild',
          displayName: 'Zeta',
          side: 'foes',
          baseInitiative: 5,
          currentHp: 6,
        },
      ],
      { round: 1, rng: makeRngFromDice([4, 4, 2, 6]) },
    );

    expect(tracker.entries.map((e) => e.refId)).toEqual(['z:zeta', 'a:alpha']);
    expect(tracker.activeTurnRefId).toBe('z:zeta');
    expect(tracker.entries[0].initiativeTieBreaker).toBeGreaterThan(
      tracker.entries[1].initiativeTieBreaker ?? 0,
    );

    // Pure sortTurnEntries stays deterministic across renders without calling RNG
    const resorted = sortTurnEntries([...tracker.entries].reverse());
    expect(resorted.map((e) => e.refId)).toEqual(['z:zeta', 'a:alpha']);

    // Direct helper test: multi-round tie break retries until broken (bounded by maxRounds)
    const tied = resolveInitiativeTies(
      [
        {
          refId: 'a:first',
          displayName: 'First',
          side: 'players',
          baseInitiative: 4,
          initiativeDie: 3,
          initiativeTotal: 7,
          actionsUsed: 0,
          turnCompleted: false,
        },
        {
          refId: 'z:second',
          displayName: 'Second',
          side: 'foes',
          baseInitiative: 4,
          initiativeDie: 3,
          initiativeTotal: 7,
          actionsUsed: 0,
          turnCompleted: false,
        },
      ],
      { rng: makeRngFromDice([3, 3, 1, 5]) }, // round 1 tied (3 vs 3), round 2 broken (1 vs 5)
    );
    expect(sortTurnEntries(tied).map((e) => e.refId)).toEqual([
      'z:second',
      'a:first',
    ]);
  });

  it('Req 3 [p. 72, 73]: resolveMoveTargetsForBattle includes attacker on allies, caps area allies to maxTargets - livingFoes, and preserves manual overrides & softWarning', () => {
    const sides = resolveBattleSides({
      attackerId: 'a1',
      defenderId: 'f1',
      battlefield: syncBattlefieldSides(
        {
          terrain: 'none',
          attackerHazards: [],
          defenderHazards: [],
          attackerScreens: [],
          defenderScreens: [],
        },
        ['a1', 'a2', 'a3'],
        ['f1', 'f2'],
      ),
    });

    const combatantsById: Record<string, PokemonInstance> = {
      a1: makeTestMon('a1', { rank: 'standard' }), // maxTargets = 3
      a2: makeTestMon('a2'),
      a3: makeTestMon('a3'),
      f1: makeTestMon('f1'),
      f2: makeTestMon('f2'),
    };

    // 'allies' includes living attacker a1 alongside a2, a3
    const alliesRes = resolveMoveTargetsForBattle({
      move: {
        id: 'coaching',
        name: 'Coaching',
        nameIt: 'Coaching',
        type: 'Fight',
        target: 'allies',
        category: 'Support',
      },
      attackerRefId: 'a1',
      attackerRank: 'standard',
      sides,
      combatantsById,
    });
    expect(alliesRes.targetRefIds).toEqual(['a1', 'a2', 'a3']);

    // 'area' with maxTargets=3 and 2 living foes -> 1 remaining slot spills to a2 only (not a3)
    const areaRes = resolveMoveTargetsForBattle({
      move: {
        id: 'surf',
        name: 'Surf',
        nameIt: 'Surf',
        type: 'Water',
        target: 'area',
        category: 'Special',
      },
      attackerRefId: 'a1',
      attackerRank: 'standard',
      sides,
      combatantsById,
    });
    expect(areaRes.targetRefIds).toEqual(['f1', 'f2', 'a2']);
    expect(areaRes.exceedsRankLimit).toBe(false);

    // Manual override exceeding rank limit is never hard-blocked and still emits softWarning
    const manualRes = resolveMoveTargetsForBattle({
      move: {
        id: 'surf',
        name: 'Surf',
        nameIt: 'Surf',
        type: 'Water',
        target: 'area',
        category: 'Special',
      },
      attackerRefId: 'a1',
      attackerRank: 'standard',
      manualTargetIds: ['f1', 'f2', 'a2', 'a3'],
      sides,
      combatantsById,
    });
    expect(manualRes.targetRefIds).toEqual(['f1', 'f2', 'a2', 'a3']);
    expect(manualRes.exceedsRankLimit).toBe(true);
    expect(manualRes.softWarning).toBeTruthy();
  });

  it('Req 4 [p. 73]: evaluateMultiTargetBatchPlan & rollProgressiveMultiTargetDamage sort by highest Defense first and share dice pool progressively', () => {
    const attacker = makeTestMon('atk', {
      nickname: 'Garchomp',
      attributes: { strength: 5, dexterity: 4, vitality: 4, special: 3, insight: 3 },
    });
    const lowDefTarget = makeTestMon('f-low', {
      nickname: 'Alakazam',
      attributes: { strength: 2, dexterity: 4, vitality: 1, special: 5, insight: 2 },
    });
    const highDefTarget = makeTestMon('f-high', {
      nickname: 'Steelix',
      attributes: { strength: 4, dexterity: 2, vitality: 5, special: 2, insight: 2 },
    });

    const plan = evaluateMultiTargetBatchPlan({
      move: {
        id: 'earthquake',
        name: 'Earthquake',
        nameIt: 'Terremoto',
        type: 'Ground',
        target: 'area',
        costsWillPoint: true,
      },
      attacker,
      targetEntries: [
        { targetRefId: 'f-low', targetName: 'Alakazam', effectiveDefense: 2 },
        { targetRefId: 'f-high', targetName: 'Steelix', effectiveDefense: 6 },
      ],
    });
    expect(plan.activeTargetIds).toEqual(['f-high', 'f-low']);
    expect(plan.items[0].targetRefId).toBe('f-high');
    expect(plan.items[0].isFirstActiveTarget).toBe(true);
    expect(plan.items[0].chargeWillPointOnce).toBe(true);

    const normalSpecies = {
      id: 'test-normal',
      dexNumber: 1,
      name: 'TestNormal',
      nameIt: 'TestNormal',
      types: ['Normal'] as ['Normal'],
      baseHp: 6,
      suggestedRank: 'standard' as const,
      evolutiveStage: 'First' as const,
      evolutionInfoIt: '',
      heightM: 1,
      weightKg: 20,
      attributes: {
        strength: { min: 1, max: 6 },
        dexterity: { min: 1, max: 6 },
        vitality: { min: 1, max: 6 },
        special: { min: 1, max: 6 },
        insight: { min: 1, max: 6 },
      },
      abilities: [],
      descriptionIt: '',
      learnset: [],
    };
    const eqMove = {
      id: 'earthquake',
      name: 'Earthquake',
      nameIt: 'Terremoto',
      type: 'Ground' as const,
      category: 'Physical' as const,
      power: 4,
      accuracyAttributes: ['dexterity' as const],
      accuracySkills: ['brawl' as const],
      target: 'area' as const,
      effectIt: '',
      descriptionIt: '',
      addedEffectsIt: '',
    };

    // High defense (vitality 5 -> def 5): pool = 5(str) + 4(pow) - 5(def) = 4 dice
    // Low defense (vitality 1 -> def 1): pool = 5(str) + 4(pow) - 1(def) = 8 dice
    // Shared pool should roll 4 dice for Steelix, then ONLY 4 additional dice for Alakazam (total 8 dice),
    // and Alakazam's dice must start with Steelix's exact 4 dice!
    const rng = makeRngFromDice([6, 2, 5, 1, 6, 6, 2, 4]);
    const prog = rollProgressiveMultiTargetDamage({
      targets: [
        {
          targetRefId: 'f-low',
          damageInput: {
            attacker,
            attackerSpecies: normalSpecies,
            defender: lowDefTarget,
            defenderSpecies: normalSpecies,
            move: eqMove,
            defenseMode: 'tabletop',
            isCriticalHit: false,
            defenderScreens: ['reflect'], // per-target screen modifier (-1)
          },
        },
        {
          targetRefId: 'f-high',
          damageInput: {
            attacker,
            attackerSpecies: normalSpecies,
            defender: highDefTarget,
            defenderSpecies: normalSpecies,
            move: eqMove,
            defenseMode: 'tabletop',
            isCriticalHit: false,
          },
        },
      ],
      typeChart: typeChartData as unknown as import('../types').TypeChart,
      rng,
    });

    // Sorted highest defense first
    expect(prog.results.map((r) => r.targetRefId)).toEqual(['f-high', 'f-low']);
    const highRes = prog.results[0];
    const lowRes = prog.results[1];

    expect(highRes.damagePool).toBe(4);
    expect(highRes.additionalDiceRolled).toBe(4);
    expect(lowRes.damagePool).toBe(8);
    expect(lowRes.additionalDiceRolled).toBe(4);
    expect(prog.sharedDice).toEqual([6, 2, 5, 1, 6, 6, 2, 4]);

    // Shared prefix check: Alakazam's first 4 dice match Steelix's exact 4 dice
    expect(highRes.damageRoll.diceRoll.dice).toEqual([6, 2, 5, 1]);
    expect(lowRes.damageRoll.diceRoll.dice).toEqual([6, 2, 5, 1, 6, 6, 2, 4]);
    expect(highRes.damageRoll.finalDamage).toBe(2); // 2 successes (6, 5)
    expect(lowRes.damageRoll.finalDamage).toBe(4); // 5 successes (6, 5, 6, 6, 4) - 1 Reflect = 4
  });

  it('Req 5 [p. 75]: computeMultiClashAttackerDamageDelta and aggregateMultiTargetOutcome cap multi-Clash attacker damage to single highest value', () => {
    const batchId = 'batch-clash-1';
    const prompt1: import('../types').PendingReactionPrompt = {
      id: 'pr-1',
      batchId,
      attackerRefId: 'a1',
      attackerName: 'Lucario',
      defenderRefId: 'f1',
      defenderName: 'Machamp',
      moveId: 'rock-slide',
      moveName: 'Frana',
      accuracySuccesses: 2,
      status: 'pending',
      createdAt: 1,
    };
    const prompt2: import('../types').PendingReactionPrompt = {
      id: 'pr-2',
      batchId,
      attackerRefId: 'a1',
      attackerName: 'Lucario',
      defenderRefId: 'f2',
      defenderName: 'Golem',
      moveId: 'rock-slide',
      moveName: 'Frana',
      accuracySuccesses: 2,
      status: 'pending',
      createdAt: 2,
    };

    // 1st defender Clashes for 3 damage -> full delta 3 applies
    const d1 = computeMultiClashAttackerDamageDelta({
      incomingClashDamage: 3,
      batchId,
      existingPrompts: [prompt1, prompt2],
      excludePromptId: prompt1.id,
    });
    expect(d1).toEqual({
      delta: 3,
      maxPreviousClashDamage: 0,
      effectiveMaxClashDamage: 3,
    });

    const resolved1: import('../types').PendingReactionPrompt = {
      ...prompt1,
      status: 'resolved',
      reactionChoice: 'clash',
      reactionNegatedHit: true,
      clashDamageToAttacker: 3,
    };

    // 2nd defender Clashes for 2 damage (<= 3) -> delta 0 applies
    const d2Lower = computeMultiClashAttackerDamageDelta({
      incomingClashDamage: 2,
      batchId,
      existingPrompts: [resolved1, prompt2],
      excludePromptId: prompt2.id,
    });
    expect(d2Lower).toEqual({
      delta: 0,
      maxPreviousClashDamage: 3,
      effectiveMaxClashDamage: 3,
    });

    // 2nd defender Clashes for 5 damage (> 3) -> only delta 2 applies (total = 5)
    const d2Higher = computeMultiClashAttackerDamageDelta({
      incomingClashDamage: 5,
      batchId,
      existingPrompts: [resolved1, prompt2],
      excludePromptId: prompt2.id,
    });
    expect(d2Higher).toEqual({
      delta: 2,
      maxPreviousClashDamage: 3,
      effectiveMaxClashDamage: 5,
    });

    const resolved2: import('../types').PendingReactionPrompt = {
      ...prompt2,
      status: 'resolved',
      reactionChoice: 'clash',
      reactionNegatedHit: true,
      clashDamageToAttacker: 5,
    };

    const agg = aggregateMultiTargetOutcome({
      attacker: makeTestMon('a1', { nickname: 'Lucario' }),
      perTargetResults: [
        {
          targetRefId: 'f1',
          targetName: 'Machamp',
          status: 'reaction_negated',
          damageDealt: 0,
          hpAfter: 10,
          clashDamageToAttacker: 3,
        },
        {
          targetRefId: 'f2',
          targetName: 'Golem',
          status: 'reaction_negated',
          damageDealt: 0,
          hpAfter: 10,
          clashDamageToAttacker: 5,
        },
      ],
      batchReactions: [resolved1, resolved2],
    });
    expect(agg.cappedClashDamageToAttacker).toBe(5);
    expect(
      agg.logLines.some((l) => l.includes('Contrasto') && l.includes('5 PS')),
    ).toBe(true);
  });
});

describe('Corebook 3.0 Held Items Alignment (9 items + legacy aliases)', () => {
  const itemsById = Object.fromEntries(
    (itemsData as ItemData[]).map((it) => [it.id, it]),
  ) as Record<string, ItemData>;
  const mkSp = (types: PokemonType[], baseHp = 8): PokemonSpecies => ({
    id: 'test-sp',
    dexNumber: 999,
    name: 'Testmon',
    types: types.length === 2 ? [types[0], types[1]] : [types[0]],
    baseHp,
    suggestedRank: 'standard',
    evolutiveStage: 'Final',
    evolutionInfoIt: '',
    heightM: 1,
    weightKg: 20,
    attributes: {
      strength: { min: 1, max: 5 },
      dexterity: { min: 1, max: 5 },
      vitality: { min: 1, max: 5 },
      special: { min: 1, max: 5 },
      insight: { min: 1, max: 5 },
    },
    abilities: ['nessuna'],
    descriptionIt: '',
    learnset: [],
  });

  const mkMon = (overrides: Partial<PokemonInstance> = {}): PokemonInstance => ({
    instanceId: 'cb-mon',
    speciesId: 'test-sp',
    nickname: 'Testmon',
    rank: 'standard',
    abilityId: 'nessuna',
    nature: 'Ardita',
    attributes: {
      strength: 3,
      dexterity: 3,
      vitality: 3,
      special: 3,
      insight: 3,
    },
    socialAttributes: { tough: 1, cool: 1, beauty: 1, cute: 1, clever: 1 },
    skills: { brawl: 2, channel: 2, clash: 2, evasion: 2, alert: 2 },
    currentHp: 12,
    currentWill: 5,
    trainingPoints: 0,
    happiness: 2,
    loyalty: 2,
    knownMoveIds: ['phys-a', 'phys-b', 'spec-a', 'spec-b'],
    statuses: [],
    ...overrides,
  });

  const physA: MoveData = {
    id: 'phys-a',
    name: 'Phys A',
    nameIt: 'Fisica A',
    type: 'Normal',
    category: 'Physical',
    power: 2,
    accuracyAttributes: ['dexterity'],
    accuracySkills: ['brawl'],
    damageAttributes: ['strength'],
    target: 'single',
    effectIt: '',
  };
  const physB: MoveData = { ...physA, id: 'phys-b', name: 'Phys B', nameIt: 'Fisica B' };
  const specA: MoveData = {
    id: 'spec-a',
    name: 'Spec A',
    nameIt: 'Speciale A',
    type: 'Normal',
    category: 'Special',
    power: 2,
    accuracyAttributes: ['dexterity'],
    accuracySkills: ['channel'],
    damageAttributes: ['special'],
    target: 'single',
    effectIt: '',
  };
  const specB: MoveData = { ...specA, id: 'spec-b', name: 'Spec B', nameIt: 'Speciale B' };
  const specFlinch: MoveData = {
    ...specA,
    id: 'spec-flinch',
    name: 'Air Slash',
    nameIt: 'Eterelama',
    chanceEffects: [{ dice: 3, status: 'flinch', descriptionIt: 'Tentennamento' }],
  };

  it('Choice items (Bendascelta, Lentiscelta / Occhialiscelta, Stolascelta) apply +3/-3 Power, Reazione 5, +3 Initiative, and soft warnings', () => {
    const sp = mkSp(['Fire']);
    const defSp = mkSp(['Normal']);
    const def = mkMon({ instanceId: 'def' });

    // No static Strength/Special buffs from Choice items; Stolascelta keeps +3 Initiative
    const plainStats = calculateDerivedStats(mkMon(), sp, 'videogame');
    const bandStats = calculateDerivedStats(mkMon({ heldItem: 'bendascelta' }), sp, 'videogame');
    const specsStats = calculateDerivedStats(mkMon({ heldItem: 'lentiscelta' }), sp, 'videogame');
    const legacySpecsStats = calculateDerivedStats(mkMon({ heldItem: 'occhialiscelta' }), sp, 'videogame');
    const scarfStats = calculateDerivedStats(mkMon({ heldItem: 'stolascelta' }), sp, 'videogame');
    expect(bandStats.clashPhysicalPool).toBe(plainStats.clashPhysicalPool);
    expect(specsStats.clashSpecialPool).toBe(plainStats.clashSpecialPool);
    expect(legacySpecsStats.clashSpecialPool).toBe(plainStats.clashSpecialPool);
    expect(scarfStats.baseInitiative).toBe(plainStats.baseInitiative + 3);

    const basePhys = calculateDamagePool(
      { attacker: mkMon(), attackerSpecies: sp, defender: def, defenderSpecies: defSp, move: physA, defenseMode: 'videogame', itemsMap: itemsById },
      typeChart,
    );
    const baseSpec = calculateDamagePool(
      { attacker: mkMon(), attackerSpecies: sp, defender: def, defenderSpecies: defSp, move: specA, defenseMode: 'videogame', itemsMap: itemsById },
      typeChart,
    );

    // Before choiceLockedMoveId is set: no -3 penalty
    const bandUnlocked = calculateDamagePool(
      { attacker: mkMon({ heldItem: 'bendascelta' }), attackerSpecies: sp, defender: def, defenderSpecies: defSp, move: physA, defenseMode: 'videogame', itemsMap: itemsById },
      typeChart,
    );
    expect(bandUnlocked.rawPool).toBe(basePhys.rawPool);

    // Bendascelta: +3 on chosen Physical move, -3 on other damaging moves
    const bandChosen = calculateDamagePool(
      { attacker: mkMon({ heldItem: 'bendascelta', choiceLockedMoveId: 'phys-a' }), attackerSpecies: sp, defender: def, defenderSpecies: defSp, move: physA, defenseMode: 'videogame', itemsMap: itemsById },
      typeChart,
    );
    const bandOther = calculateDamagePool(
      { attacker: mkMon({ heldItem: 'bendascelta', choiceLockedMoveId: 'phys-a' }), attackerSpecies: sp, defender: def, defenderSpecies: defSp, move: physB, defenseMode: 'videogame', itemsMap: itemsById },
      typeChart,
    );
    expect(bandChosen.rawPool).toBe(basePhys.rawPool + 3);
    expect(bandOther.rawPool).toBe(basePhys.rawPool - 3);

    // Lentiscelta & legacy Occhialiscelta: +3 on chosen Special move, -3 on other damaging moves
    for (const slug of ['lentiscelta', 'occhialiscelta']) {
      const specsChosen = calculateDamagePool(
        { attacker: mkMon({ heldItem: slug, choiceLockedMoveId: 'spec-a' }), attackerSpecies: sp, defender: def, defenderSpecies: defSp, move: specA, defenseMode: 'videogame', itemsMap: itemsById },
        typeChart,
      );
      const specsOther = calculateDamagePool(
        { attacker: mkMon({ heldItem: slug, choiceLockedMoveId: 'spec-a' }), attackerSpecies: sp, defender: def, defenderSpecies: defSp, move: specB, defenseMode: 'videogame', itemsMap: itemsById },
        typeChart,
      );
      expect(specsChosen.rawPool).toBe(baseSpec.rawPool + 3);
      expect(specsOther.rawPool).toBe(baseSpec.rawPool - 3);
    }

    // Stolascelta: Reazione 5 on chosen move, -3 Power on other damaging moves
    const scarfMon = mkMon({ heldItem: 'stolascelta', choiceLockedMoveId: 'phys-a' });
    const prChosen = canUseMoveAsPriorityReaction(scarfMon, physA);
    const prOther = canUseMoveAsPriorityReaction(scarfMon, physB);
    expect(prChosen.canReact).toBe(true);
    expect(prChosen.itemId).toBe('stolascelta');
    expect(prChosen.reactionPriority).toBe(5);
    expect(prOther.canReact).toBe(false);

    const scarfChosenPool = calculateDamagePool(
      { attacker: scarfMon, attackerSpecies: sp, defender: def, defenderSpecies: defSp, move: physA, defenseMode: 'videogame', itemsMap: itemsById },
      typeChart,
    );
    const scarfOtherPool = calculateDamagePool(
      { attacker: scarfMon, attackerSpecies: sp, defender: def, defenderSpecies: defSp, move: physB, defenseMode: 'videogame', itemsMap: itemsById },
      typeChart,
    );
    expect(scarfChosenPool.rawPool).toBe(basePhys.rawPool);
    expect(scarfOtherPool.rawPool).toBe(basePhys.rawPool - 3);

    // Soft warnings reflect +3/-3 Power & Reazione 5
    const bandWarn = getHeldItemWarnings(mkMon({ heldItem: 'bendascelta', choiceLockedMoveId: 'phys-a' }), physB, itemsById);
    expect(bandWarn.some((w) => w.includes('+3 Potenza') && w.includes('−3 Potenza'))).toBe(true);
    const scarfWarn = getHeldItemWarnings(scarfMon, physB, itemsById);
    expect(scarfWarn.some((w) => w.includes('Reazione 5') && w.includes('−3 Potenza'))).toBe(true);
  });

  it('Grandelente adds +2 accuracy dice (for both grandilente and grandelente aliases)', () => {
    const sp = mkSp(['Normal']);
    const base = calculateAccuracyPool({
      attacker: mkMon(),
      attackerSpecies: sp,
      move: physA,
      actionNumber: 1,
      defenseMode: 'videogame',
    });
    for (const slug of ['grandilente', 'grandelente']) {
      const boosted = calculateAccuracyPool({
        attacker: mkMon({ heldItem: slug }),
        attackerSpecies: sp,
        move: physA,
        actionNumber: 1,
        defenseMode: 'videogame',
      });
      expect(boosted.dicePool).toBe(base.dicePool + 2);
    }
    expect(itemsById.grandilente?.nameIt).toBe('Grandelente');
  });

  it('Assorbisfera rolls Contraccolpo dice equal to rolledSuccesses and respects 0 successes and Magicscudo', () => {
    const sp = mkSp(['Fire']);
    const defSp = mkSp(['Normal']);
    const def = mkMon({ instanceId: 'def' });

    // 3 rolled successes -> rolls 3 Contraccolpo dice (5, 5, 1 -> 2 recoil damage)
    const hitWithRecoil = rollDamage(
      {
        attacker: mkMon({ heldItem: 'assorbisfera' }),
        attackerSpecies: sp,
        defender: def,
        defenderSpecies: defSp,
        move: physA,
        defenseMode: 'videogame',
        itemsMap: itemsById,
      },
      typeChart,
      // Damage pool = 3 Str + 2 Power + 2 Life Orb - 3 Def = 4 dice -> [5, 5, 5, 1] = 3 successes; then 3 recoil dice -> [5, 5, 1] = 2 recoil
      seqRng([5, 5, 5, 1, 5, 5, 1]),
    );
    expect(hitWithRecoil.rolledSuccesses).toBe(3);
    expect(hitWithRecoil.lifeOrbRecoilToAttacker).toBe(2);

    // 0 rolled successes -> 0 recoil damage
    const hitZeroSuccesses = rollDamage(
      {
        attacker: mkMon({ heldItem: 'assorbisfera' }),
        attackerSpecies: sp,
        defender: def,
        defenderSpecies: defSp,
        move: physA,
        defenseMode: 'videogame',
        itemsMap: itemsById,
      },
      typeChart,
      seqRng([1, 1, 1, 1]),
    );
    expect(hitZeroSuccesses.rolledSuccesses).toBe(0);
    expect(hitZeroSuccesses.lifeOrbRecoilToAttacker).toBe(0);

    // Magicscudo blocks Life Orb Contraccolpo completely
    const hitMagicGuard = rollDamage(
      {
        attacker: mkMon({ heldItem: 'assorbisfera', abilityId: 'magicscudo' }),
        attackerSpecies: sp,
        defender: def,
        defenderSpecies: defSp,
        move: physA,
        defenseMode: 'videogame',
        itemsMap: itemsById,
      },
      typeChart,
      seqRng([5, 5, 5, 5]),
    );
    expect(hitMagicGuard.lifeOrbRecoilToAttacker).toBeUndefined();
    expect(hitMagicGuard.lifeOrbNote).toContain('Magicscudo');
  });

  it('Avanzi tracks leftoversHealedTotal, ignores full HP / fainted, and consumes after 3 HP healed', () => {
    const sp = mkSp(['Normal'], 8);
    const maxHp = calculateDerivedStats(mkMon(), sp, 'videogame').maxHp;

    // At full HP: does not heal or increment counter
    const fullMon = mkMon({ heldItem: 'avanzi', currentHp: maxHp });
    const fullTick = processEndOfRoundStatuses(fullMon, sp, 'videogame', { itemsMap: itemsById });
    expect(fullTick.updatedPokemon.leftoversHealedTotal).toBeUndefined();
    expect(fullTick.updatedPokemon.heldItem).toBe('avanzi');

    // Fainted: does not heal or increment counter
    const faintedMon = mkMon({ heldItem: 'avanzi', currentHp: 0 });
    const faintedTick = processEndOfRoundStatuses(faintedMon, sp, 'videogame', { itemsMap: itemsById });
    expect(faintedTick.updatedPokemon.leftoversHealedTotal).toBeUndefined();
    expect(faintedTick.updatedPokemon.heldItem).toBe('avanzi');

    // 3 consecutive heals -> consumed on the 3rd HP healed
    let mon = mkMon({ heldItem: 'avanzi', currentHp: maxHp - 4 });
    const r1 = processEndOfRoundStatuses(mon, sp, 'videogame', { itemsMap: itemsById });
    expect(r1.updatedPokemon.currentHp).toBe(maxHp - 3);
    expect(r1.updatedPokemon.leftoversHealedTotal).toBe(1);
    expect(r1.updatedPokemon.heldItem).toBe('avanzi');

    const r2 = processEndOfRoundStatuses(r1.updatedPokemon, sp, 'videogame', { itemsMap: itemsById });
    expect(r2.updatedPokemon.currentHp).toBe(maxHp - 2);
    expect(r2.updatedPokemon.leftoversHealedTotal).toBe(2);
    expect(r2.updatedPokemon.heldItem).toBe('avanzi');

    const r3 = processEndOfRoundStatuses(r2.updatedPokemon, sp, 'videogame', { itemsMap: itemsById });
    expect(r3.updatedPokemon.currentHp).toBe(maxHp - 1);
    expect(r3.updatedPokemon.itemConsumedInBattle).toBe(true);
    expect('heldItem' in r3.updatedPokemon).toBe(false);
    expect('leftoversHealedTotal' in r3.updatedPokemon).toBe(false);

    // 4th round: no longer heals
    const r4 = processEndOfRoundStatuses(r3.updatedPokemon, sp, 'videogame', { itemsMap: itemsById });
    expect(r4.updatedPokemon.currentHp).toBe(maxHp - 1);
  });

  it('Roccia di Re adds +1 Flinch Chance Die to Special moves, merges existing flinch, stacks Leggiadro, and respects Forzabruta/forfeitAddedEffects', () => {
    const sp = mkSp(['Fire']);
    const defSp = mkSp(['Normal']);
    const def = mkMon({ instanceId: 'def' });

    // Special move without flinch -> adds 1-die flinch chance roll
    const specHit = rollDamage(
      { attacker: mkMon({ heldItem: 'roccia-di-re' }), attackerSpecies: sp, defender: def, defenderSpecies: defSp, move: specA, defenseMode: 'videogame', itemsMap: itemsById },
      typeChart,
      () => 0.99,
    );
    expect(specHit.chanceResults).toHaveLength(1);
    expect(specHit.chanceResults[0].status).toBe('flinch');
    expect(specHit.chanceResults[0].roll.dice.length).toBe(1);
    expect(specHit.chanceResults[0].roll.triggered).toBe(true);

    // Special move with Leggiadro -> 1 + 2 = 3 dice
    const sereneHit = rollDamage(
      { attacker: mkMon({ heldItem: 'roccia-di-re', abilityId: 'leggiadro' }), attackerSpecies: sp, defender: def, defenderSpecies: defSp, move: specA, defenseMode: 'videogame', itemsMap: itemsById },
      typeChart,
      () => 0.99,
    );
    expect(sereneHit.chanceResults).toHaveLength(1);
    expect(sereneHit.chanceResults[0].roll.dice.length).toBe(3);

    // Special move that already has flinch (3 dice) -> merged into single 4-die flinch roll
    const mergedHit = rollDamage(
      { attacker: mkMon({ heldItem: 'roccia-di-re' }), attackerSpecies: sp, defender: def, defenderSpecies: defSp, move: specFlinch, defenseMode: 'videogame', itemsMap: itemsById },
      typeChart,
      () => 0.99,
    );
    expect(mergedHit.chanceResults).toHaveLength(1);
    expect(mergedHit.chanceResults[0].status).toBe('flinch');
    expect(mergedHit.chanceResults[0].roll.dice.length).toBe(4);

    // Physical move -> no Roccia di Re flinch die
    const physHit = rollDamage(
      { attacker: mkMon({ heldItem: 'roccia-di-re' }), attackerSpecies: sp, defender: def, defenderSpecies: defSp, move: physA, defenseMode: 'videogame', itemsMap: itemsById },
      typeChart,
      () => 0.99,
    );
    expect(physHit.chanceResults).toHaveLength(0);

    // Suppressed by Forzabruta or forfeitAddedEffects
    const sheerHit = rollDamage(
      { attacker: mkMon({ heldItem: 'roccia-di-re', abilityId: 'forzabruta' }), attackerSpecies: sp, defender: def, defenderSpecies: defSp, move: specA, defenseMode: 'videogame', itemsMap: itemsById },
      typeChart,
      () => 0.99,
    );
    expect(sheerHit.chanceResults).toHaveLength(0);
    const forfeitHit = rollDamage(
      { attacker: mkMon({ heldItem: 'roccia-di-re' }), attackerSpecies: sp, defender: def, defenderSpecies: defSp, move: specA, defenseMode: 'videogame', forfeitAddedEffects: true, itemsMap: itemsById },
      typeChart,
      () => 0.99,
    );
    expect(forfeitHit.chanceResults).toHaveLength(0);
  });

  it('Visierantisabbia (and legacy visierafiltrante) grants powder and Sandstorm immunity', () => {
    const sp = mkSp(['Normal']);
    for (const slug of ['visierantisabbia', 'visierafiltrante']) {
      const gogglesMon = mkMon({ heldItem: slug, currentHp: 10 });
      expect(
        isImmuneToPowderMove(gogglesMon, sp, {
          attacker: mkMon({ abilityId: 'rompiforma' }),
        }),
      ).toBe(true);

      const sandTick = processEndOfRoundStatuses(gogglesMon, sp, 'videogame', {
        weather: 'sandstorm',
        itemsMap: itemsById,
      });
      expect(sandTick.totalDamage).toBe(0);
      expect(sandTick.updatedPokemon.currentHp).toBe(10);

      // Still takes Hail damage (Visierantisabbia is Sandstorm + powder per Corebook 3.0 p. 133)
      const hailTick = processEndOfRoundStatuses(gogglesMon, sp, 'videogame', {
        weather: 'hail',
        itemsMap: itemsById,
      });
      expect(hailTick.totalDamage).toBe(1);
    }

    // Catalog includes lentiscelta and visierantisabbia
    expect(itemsById.lentiscelta?.heldEffect?.choiceItemKind).toBe('specs');
    expect(itemsById.visierantisabbia?.heldEffect?.safetyGoggles).toBe(true);
    expect(itemsById['roccia-di-re']?.heldEffect?.kingsRock).toBe(true);
  });
});

describe('Corebook v3.0 — Centralized Ability Damage Modifiers & Ice Face HP', () => {
  const chart = typeChartData as unknown as TypeChart;

  const mkSp = (
    types: [PokemonType] | [PokemonType, PokemonType],
    baseHp = 6,
  ): PokemonSpecies => ({
    id: `sp-${types.join('-').toLowerCase()}`,
    dexNumber: 1,
    name: 'TestSp',
    types,
    baseHp,
    attributes: {
      strength: { min: 1, max: 5 },
      dexterity: { min: 1, max: 5 },
      vitality: { min: 1, max: 5 },
      special: { min: 1, max: 5 },
      insight: { min: 1, max: 5 },
    },
    abilities: ['none'],
    evolutiveStage: 'Final',
    suggestedRank: 'standard',
    evolutionInfoIt: '',
    heightM: 1,
    weightKg: 10,
    descriptionIt: '',
    learnset: [],
  });

  const mkMon = (overrides: Partial<PokemonInstance> = {}): PokemonInstance => ({
    instanceId: 'mon-1',
    speciesId: 'sp-normal',
    nickname: 'Tester',
    rank: 'standard',
    abilityId: 'none',
    nature: 'Docile',
    attributes: {
      strength: 3,
      dexterity: 2,
      vitality: 2,
      special: 3,
      insight: 2,
    },
    socialAttributes: { tough: 1, cool: 1, beauty: 1, cute: 1, clever: 1 },
    skills: { brawl: 2, channel: 2, clash: 1, evasion: 1, alert: 1 },
    currentHp: 8,
    currentWill: 5,
    trainingPoints: 0,
    happiness: 2,
    loyalty: 2,
    knownMoveIds: [],
    statuses: [],
    ...overrides,
  });

  const mkMove = (overrides: Partial<MoveData> = {}): MoveData => ({
    id: 'test-move',
    nameIt: 'Mossa Test',
    name: 'Test Move',
    type: 'Normal',
    category: 'Physical',
    power: 3,
    accuracyAttributes: ['dexterity'],
    accuracySkills: ['brawl'],
    damageAttributes: ['strength'],
    target: 'single',
    isRanged: false,
    isLethal: false,
    effectIt: '',
    ...overrides,
  });

  const alwaysSixRng = () => 0.99; // Every die rolls 6 (success)
  const alwaysOneRng = () => 0.01; // Every die rolls 1 (0 successes -> 1 base damage)

  it('applies all 8 flat final-damage abilities post-roll without mutating calculateDamagePool dice pools', () => {
    const attacker = mkMon({ nickname: 'Att' });
    const attSp = mkSp(['Normal']);
    const defSp = mkSp(['Normal'], 6); // maxHp = 6 + 2 = 8

    const cases: Array<{
      name: string;
      abilityId: string;
      move: MoveData;
      defenderOverrides?: Partial<PokemonInstance>;
      expectedDelta: number;
      expectedTag: string;
    }> = [
      {
        name: 'Foltopelo (Physical -2)',
        abilityId: 'foltopelo',
        move: mkMove({ type: 'Normal', category: 'Physical', power: 3 }),
        expectedDelta: -2,
        expectedTag: '(−2 Foltopelo)',
      },
      {
        name: 'Geloscaglie (Special -2)',
        abilityId: 'geloscaglie',
        move: mkMove({ type: 'Normal', category: 'Special', power: 3 }),
        expectedDelta: -2,
        expectedTag: '(−2 Geloscaglie)',
      },
      {
        name: 'Morbidone (ranged Physical -2)',
        abilityId: 'morbidone',
        move: mkMove({ type: 'Normal', category: 'Physical', power: 3, isRanged: true }),
        expectedDelta: -2,
        expectedTag: '(−2 Morbidone)',
      },
      {
        name: 'Morbidone (Special Fire +2)',
        abilityId: 'morbidone',
        move: mkMove({ type: 'Fire', category: 'Special', power: 3, isRanged: true }),
        expectedDelta: 2,
        expectedTag: '(+2 Morbidone Fuoco)',
      },
      {
        name: 'Grassospesso (Fire -1)',
        abilityId: 'grassospesso',
        move: mkMove({ type: 'Fire', category: 'Special', power: 3 }),
        expectedDelta: -1,
        expectedTag: '(−1 Grassospesso)',
      },
      {
        name: 'Grassospesso (Ice -1)',
        abilityId: 'grassospesso',
        move: mkMove({ type: 'Ice', category: 'Special', power: 3 }),
        expectedDelta: -1,
        expectedTag: '(−1 Grassospesso)',
      },
      {
        name: 'Multisquame (full HP -1)',
        abilityId: 'multisquame',
        move: mkMove({ type: 'Normal', category: 'Physical', power: 3 }),
        defenderOverrides: { currentHp: 8 },
        expectedDelta: -1,
        expectedTag: '(−1 Multisquame)',
      },
      {
        name: 'Antifuoco (Fire -2)',
        abilityId: 'antifuoco',
        move: mkMove({ type: 'Fire', category: 'Special', power: 3 }),
        expectedDelta: -2,
        expectedTag: '(−2 Antifuoco)',
      },
      {
        name: 'Pellearsa (Fire +1)',
        abilityId: 'pellearsa',
        move: mkMove({ type: 'Fire', category: 'Special', power: 3 }),
        expectedDelta: 1,
        expectedTag: '(+1 Pellearsa)',
      },
      {
        name: 'Sale Purificante (Ghost -3)',
        abilityId: 'sale-purificante',
        move: mkMove({ type: 'Ghost', category: 'Special', power: 3 }),
        expectedDelta: -3,
        expectedTag: '(−3 Sale Purificante)',
      },
    ];

    for (const tc of cases) {
      // Use Psychic defender for Ghost test so Ghost isn't immune vs Normal
      const targetSp = tc.move.type === 'Ghost' ? mkSp(['Fairy'], 6) : defSp;
      const neutralDef = mkMon({ abilityId: 'none', currentHp: 8, ...tc.defenderOverrides });
      const abilityDef = mkMon({
        abilityId: tc.abilityId,
        currentHp: 8,
        ...tc.defenderOverrides,
      });

      const basePool = calculateDamagePool(
        {
          attacker,
          attackerSpecies: attSp,
          defender: neutralDef,
          defenderSpecies: targetSp,
          move: tc.move,
          defenseMode: 'videogame',
        },
        chart,
      );
      const abPool = calculateDamagePool(
        {
          attacker,
          attackerSpecies: attSp,
          defender: abilityDef,
          defenderSpecies: targetSp,
          move: tc.move,
          defenseMode: 'videogame',
        },
        chart,
      );

      // Dice pool, defense, and abilityBonus must remain completely unchanged
      expect(abPool.finalDicePool, tc.name).toBe(basePool.finalDicePool);
      expect(abPool.targetDefenseValue, tc.name).toBe(basePool.targetDefenseValue);
      expect(abPool.abilityBonus, tc.name).toBe(basePool.abilityBonus);

      const baseRoll = rollDamage(
        {
          attacker,
          attackerSpecies: attSp,
          defender: neutralDef,
          defenderSpecies: targetSp,
          move: tc.move,
          defenseMode: 'videogame',
        },
        chart,
        alwaysSixRng,
      );
      const abRoll = rollDamage(
        {
          attacker,
          attackerSpecies: attSp,
          defender: abilityDef,
          defenderSpecies: targetSp,
          move: tc.move,
          defenseMode: 'videogame',
        },
        chart,
        alwaysSixRng,
      );

      expect(abRoll.finalDamage, tc.name).toBe(
        Math.max(0, baseRoll.finalDamage + tc.expectedDelta),
      );
      expect(abRoll.formulaSummaryText, tc.name).toContain(tc.expectedTag);

      // Corebook v3.0 [p. 584]: Rompiforma does NOT bypass flat damage modifiers
      const mbRoll = rollDamage(
        {
          attacker: mkMon({ abilityId: 'rompiforma' }),
          attackerSpecies: attSp,
          defender: abilityDef,
          defenderSpecies: targetSp,
          move: tc.move,
          defenseMode: 'videogame',
        },
        chart,
        alwaysSixRng,
      );
      expect(mbRoll.finalDamage, `${tc.name} (Rompiforma keeps modifier)`).toBe(
        abRoll.finalDamage,
      );
      expect(mbRoll.formulaSummaryText, `${tc.name} (Rompiforma keeps tag)`).toContain(
        tc.expectedTag,
      );

      // Corebook v3.0 [p. 580, 592]: Teravolt/Piroturbina bypass all 8 flat damage modifiers
      const tvRoll = rollDamage(
        {
          attacker: mkMon({ abilityId: 'teravolt' }),
          attackerSpecies: attSp,
          defender: abilityDef,
          defenderSpecies: targetSp,
          move: tc.move,
          defenseMode: 'videogame',
        },
        chart,
        alwaysSixRng,
      );
      expect(tvRoll.finalDamage, `${tc.name} (Teravolt)`).toBe(baseRoll.finalDamage);
      expect(tvRoll.formulaSummaryText, `${tc.name} (Teravolt)`).not.toContain(
        tc.expectedTag,
      );
    }

    // Clamping at 0 when post-roll reduction exceeds rolled damage
    const clampedRoll = rollDamage(
      {
        attacker,
        attackerSpecies: attSp,
        defender: mkMon({ abilityId: 'foltopelo' }),
        defenderSpecies: defSp,
        move: mkMove({ type: 'Normal', category: 'Physical', power: 3 }),
        defenseMode: 'videogame',
      },
      chart,
      alwaysOneRng, // 1 base damage - 2 Foltopelo -> 0
    );
    expect(clampedRoll.finalDamage).toBe(0);

    // Multisquame does not trigger when below full HP
    const damagedMultiscale = resolvePostRollAbilityDamageModifiers({
      attacker,
      defender: mkMon({ abilityId: 'multisquame', currentHp: 7 }),
      moveCategory: 'Physical',
      effectiveMoveType: 'Normal',
      defenderCurrentHp: 7,
      defenderMaxHp: 8,
    });
    expect(damagedMultiscale.delta).toBe(0);
    expect(damagedMultiscale.tags).toEqual([]);

    // Morbidone on Physical Fire move applies both -2 Physical and +2 Fire (net 0)
    const fluffyPhysFire = resolvePostRollAbilityDamageModifiers({
      attacker,
      defender: mkMon({ abilityId: 'morbidone' }),
      moveCategory: 'Physical',
      effectiveMoveType: 'Fire',
    });
    expect(fluffyPhysFire.delta).toBe(0);
    expect(fluffyPhysFire.tags).toEqual(['(−2 Morbidone)', '(+2 Morbidone Fuoco)']);
  });

  it('scales Macroforza and Forzapura Strength bonus by rank (+1 starter-advanced, +2 expert-champion)', () => {
    expect(getPowerAbilityStrengthBonus('starter')).toBe(1);
    expect(getPowerAbilityStrengthBonus('rookie')).toBe(1);
    expect(getPowerAbilityStrengthBonus('standard')).toBe(1);
    expect(getPowerAbilityStrengthBonus('advanced')).toBe(1);
    expect(getPowerAbilityStrengthBonus('expert')).toBe(2);
    expect(getPowerAbilityStrengthBonus('ace')).toBe(2);
    expect(getPowerAbilityStrengthBonus('master')).toBe(2);
    expect(getPowerAbilityStrengthBonus('champion')).toBe(2);

    const sp = mkSp(['Normal']);
    const defender = mkMon();
    const move = mkMove({ category: 'Physical', power: 2 });

    for (const abilityId of ['macroforza', 'forzapura'] as const) {
      for (const [rank, expectedBonus] of [
        ['starter', 1],
        ['advanced', 1],
        ['expert', 2],
        ['champion', 2],
      ] as const) {
        const attacker = mkMon({
          abilityId,
          rank,
          attributes: { strength: 3, dexterity: 2, vitality: 2, special: 2, insight: 2 },
        });
        const pool = calculateDamagePool(
          {
            attacker,
            attackerSpecies: sp,
            defender,
            defenderSpecies: sp,
            move,
            defenseMode: 'videogame',
          },
          chart,
        );
        expect(pool.attackStatValue, `${abilityId} @ ${rank}`).toBe(3 + expectedBonus);
      }
    }
  });

  it('adds exactly +1 Extra Die for Tecnico, Ferromascella, and Affilama', () => {
    const sp = mkSp(['Water']); // non-STAB for Normal/Dark/Grass
    const defender = mkMon();

    const techPool = calculateDamagePool(
      {
        attacker: mkMon({ abilityId: 'tecnico' }),
        attackerSpecies: sp,
        defender,
        defenderSpecies: sp,
        move: mkMove({ type: 'Normal', power: 2 }),
        defenseMode: 'videogame',
      },
      chart,
    );
    expect(techPool.abilityBonus).toBe(1);

    const jawPool = calculateDamagePool(
      {
        attacker: mkMon({ abilityId: 'ferromascella' }),
        attackerSpecies: sp,
        defender,
        defenderSpecies: sp,
        move: mkMove({ type: 'Dark', power: 3, isBite: true }),
        defenseMode: 'videogame',
      },
      chart,
    );
    expect(jawPool.abilityBonus).toBe(1);

    const sharpPool = calculateDamagePool(
      {
        attacker: mkMon({ abilityId: 'affilama' }),
        attackerSpecies: sp,
        defender,
        defenderSpecies: sp,
        move: mkMove({ type: 'Grass', power: 3, isCutter: true }),
        defenseMode: 'videogame',
      },
      chart,
    );
    expect(sharpPool.abilityBonus).toBe(1);
  });

  it('inflicts burn2 for Corpodifuoco and respects burn2 immunities', () => {
    const defender = mkMon({ nickname: 'Magcargo', abilityId: 'corpodifuoco' });
    const normalAttacker = mkMon({ nickname: 'Bidoof', abilityId: 'none' });
    const waterVeilAttacker = mkMon({ nickname: 'Wailmer', abilityId: 'idrovelo' });

    const res = resolveContactStatusAbilities({
      attacker: normalAttacker,
      defender,
      attackerTypes: ['Normal'],
      defenderTypes: ['Fire'],
      move: { category: 'Physical', isRanged: false },
      rng: alwaysSixRng,
    });
    expect(res.attackerStatus).toBe('burn2');
    expect(res.logs.some((l) => l.includes('Bruciatura di 2° Grado'))).toBe(true);

    // Fire-type immunity to burn2
    const fireImmune = resolveContactStatusAbilities({
      attacker: normalAttacker,
      defender,
      attackerTypes: ['Fire'],
      defenderTypes: ['Fire'],
      move: { category: 'Physical', isRanged: false },
      rng: alwaysSixRng,
    });
    expect(fireImmune.attackerStatus).toBeNull();

    // Idrovelo (Water Veil) immunity to burn2
    const abilityImmune = resolveContactStatusAbilities({
      attacker: waterVeilAttacker,
      defender,
      attackerTypes: ['Water'],
      defenderTypes: ['Fire'],
      move: { category: 'Physical', isRanged: false },
      rng: alwaysSixRng,
    });
    expect(abilityImmune.attackerStatus).toBeNull();
  });

  it('tracks Gelofaccia 2 Extra HP shield across hits, overflow, Hail restore, and post-battle cleanup', () => {
    const attSp = mkSp(['Fight']);
    const defSp = mkSp(['Ice'], 6);
    const eiscue = mkMon({
      nickname: 'Eiscue',
      abilityId: 'gelofaccia',
      currentHp: 8,
    });

    // 1. Direct helper: 1 damage absorbed without breaking -> 1 HP left
    const hit1Direct = resolveIceFaceShieldDamage(eiscue, 1, 'Physical');
    expect(hit1Direct.triggered).toBe(true);
    expect(hit1Direct.absorbedDamage).toBe(1);
    expect(hit1Direct.overflowDamage).toBe(0);
    expect(hit1Direct.remainingShieldHp).toBe(1);
    expect(hit1Direct.broken).toBe(false);

    // 2. rollDamage with 1 incoming damage (alwaysOneRng -> 1 base damage, neutral Normal move)
    const hit1Roll = rollDamage(
      {
        attacker: mkMon({ abilityId: 'none' }),
        attackerSpecies: mkSp(['Normal']),
        defender: eiscue,
        defenderSpecies: defSp,
        move: mkMove({ type: 'Normal', category: 'Physical', power: 2 }),
        defenseMode: 'videogame',
      },
      chart,
      alwaysOneRng,
    );
    expect(hit1Roll.finalDamage).toBe(0);
    expect(hit1Roll.nextIceFaceHp).toBe(1);
    expect(hit1Roll.setIceFaceBroken).toBeUndefined();

    // 3. Second 1-damage hit breaks Gelofaccia with 0 overflow
    const eiscueAfterHit1: PokemonInstance = {
      ...eiscue,
      iceFaceHp: hit1Roll.nextIceFaceHp,
    };
    const hit2Roll = rollDamage(
      {
        attacker: mkMon({ abilityId: 'none' }),
        attackerSpecies: mkSp(['Normal']),
        defender: eiscueAfterHit1,
        defenderSpecies: defSp,
        move: mkMove({ type: 'Normal', category: 'Physical', power: 2 }),
        defenseMode: 'videogame',
      },
      chart,
      alwaysOneRng,
    );
    expect(hit2Roll.finalDamage).toBe(0);
    expect(hit2Roll.nextIceFaceHp).toBe(0);
    expect(hit2Roll.setIceFaceBroken).toBe(true);

    // 4. 3-damage hit on intact 2-HP Ice Face carries over 1 overflow damage and breaks
    // Strength 3 + Power 2 - Defense 2 = 3 dice -> 3 successes with alwaysSixRng (non-STAB Normal)
    const overflowRoll = rollDamage(
      {
        attacker: mkMon({ abilityId: 'none' }),
        attackerSpecies: attSp,
        defender: eiscue,
        defenderSpecies: defSp,
        move: mkMove({ type: 'Normal', category: 'Physical', power: 2 }),
        defenseMode: 'videogame',
      },
      chart,
      alwaysSixRng,
    );
    expect(overflowRoll.rolledSuccesses).toBe(3);
    expect(overflowRoll.finalDamage).toBe(1);
    expect(overflowRoll.nextIceFaceHp).toBe(0);
    expect(overflowRoll.setIceFaceBroken).toBe(true);

    // 5. Hail restores broken Ice Face only after a full round (not on immediate weather activation or 1-HP chip)
    const brokenEiscue: PokemonInstance = {
      ...eiscue,
      iceFaceBroken: true,
      iceFaceHp: 0,
    };
    expect(shouldRestoreIceFace(brokenEiscue, 'hail')).toBe(false);
    expect(
      shouldRestoreIceFace(brokenEiscue, 'hail', { completedFullRoundInWeather: true }),
    ).toBe(true);
    expect(
      shouldRestoreIceFace(eiscueAfterHit1, 'hail', { completedFullRoundInWeather: true }),
    ).toBe(false);
    expect(
      shouldRestoreIceFace({ ...eiscue, iceFaceHp: 2, iceFaceBroken: false }, 'hail', {
        completedFullRoundInWeather: true,
      }),
    ).toBe(false);

    const hailRes = resolveCombatHitResolutionState({
      arena: {
        round: 1,
        attackerModifiers: {},
        defenderModifiers: {},
        combatLog: [],
      } as unknown as import('../types').ArenaState,
      weather: 'none',
      payload: {
        defenderPokemon: brokenEiscue,
        weather: 'hail',
      },
    });
    expect(hailRes.defenderPokemon?.iceFaceBroken).toBe(true);
    expect(hailRes.defenderPokemon?.iceFaceHp).toBe(0);

    // 6. cleanPokemonAfterBattle deletes iceFaceHp (both capture.ts and encounters.ts)
    const cleanedCapture = cleanPokemonAfterBattle({
      ...eiscue,
      iceFaceBroken: true,
      iceFaceHp: 1,
    });
    expect(cleanedCapture.iceFaceBroken).toBeUndefined();
    expect(cleanedCapture.iceFaceHp).toBeUndefined();
    expect('iceFaceHp' in cleanedCapture).toBe(false);

    const cleanedEncounter = cleanEncounterPokemonAfterBattle({
      ...eiscue,
      iceFaceBroken: false,
      iceFaceHp: 1,
    });
    expect(cleanedEncounter.iceFaceBroken).toBeUndefined();
    expect(cleanedEncounter.iceFaceHp).toBeUndefined();
    expect('iceFaceHp' in cleanedEncounter).toBe(false);
  });

  it('keeps existing Antiproiettile behavior intact without regression', () => {
    const attacker = mkMon();
    const attSp = mkSp(['Ghost']);
    const defSp = mkSp(['Normal']);
    const bulletMove = mkMove({
      id: 'palla-ombra',
      nameIt: 'Palla Ombra',
      type: 'Ghost',
      category: 'Special',
      power: 3,
      isRanged: true,
    });

    const basePool = calculateDamagePool(
      {
        attacker,
        attackerSpecies: attSp,
        defender: mkMon({ abilityId: 'none' }),
        defenderSpecies: mkSp(['Fairy']),
        move: bulletMove,
        defenseMode: 'videogame',
      },
      chart,
    );
    const bulletPool = calculateDamagePool(
      {
        attacker,
        attackerSpecies: attSp,
        defender: mkMon({ abilityId: 'antiproiettile' }),
        defenderSpecies: mkSp(['Fairy']),
        move: bulletMove,
        defenseMode: 'videogame',
      },
      chart,
    );
    expect(bulletPool.abilityBonus).toBe(basePool.abilityBonus - 1);
    expect(bulletPool.finalDicePool).toBe(Math.max(0, basePool.finalDicePool - 1));
    expect(defSp.types).toEqual(['Normal']);
  });
});

describe('Corebook v3.0 ITA Unified Transformation Combat Resolver & Dynamic Stat Caps', () => {
  it('models Morfosintonia Levels 1-5 with Scegli uno tra: choices on 1-4 and Level 5 Sempre Insieme Noi without altering dot thresholds', () => {
    expect(MORPHOSYNCHRO_LEVELS).toHaveLength(5);
    expect(MORPHOSYNCHRO_LEVELS.map((l) => l.level)).toEqual([1, 2, 3, 4, 5]);
    for (const lvl of MORPHOSYNCHRO_LEVELS.slice(0, 4)) {
      expect(lvl.choicePromptIt).toBe('Scegli uno tra:');
      expect(lvl.choices?.length).toBeGreaterThanOrEqual(2);
    }
    const lv5 = MORPHOSYNCHRO_LEVELS[4];
    expect(lv5.level).toBe(5);
    expect(lv5.titleIt).toContain('Sempre Insieme Noi');
    expect(lv5.choices).toBeUndefined();

    const pika = createPokemonFromSpecies(speciesMap.pikachu, 'standard', movesMap);
    // Existing dot thresholds remain unchanged
    expect(getMorphosynchroInfo({ ...pika, happiness: 1, loyalty: 5 }).level).toBe(0);
    expect(getMorphosynchroInfo({ ...pika, happiness: 2, loyalty: 2 }).level).toBe(1);
    expect(getMorphosynchroInfo({ ...pika, happiness: 3, loyalty: 3 }).level).toBe(2);
    expect(getMorphosynchroInfo({ ...pika, happiness: 4, loyalty: 4 }).level).toBe(3);
    expect(getMorphosynchroInfo({ ...pika, happiness: 5, loyalty: 5 }).level).toBe(4);

    // Optional Level 5 unlock & selected choices metadata
    const lv5Info = getMorphosynchroInfo(
      { ...pika, happiness: 5, loyalty: 5 },
      {
        unlockLevel5: true,
        synchroChoices: { 1: 'lv1-reroll', 2: 'lv2-full-clash' },
      },
    );
    expect(lv5Info.level).toBe(5);
    expect(lv5Info.titleIt).toContain('Sempre Insieme Noi');
    expect(lv5Info.unlockedLevels.map((l) => l.level)).toEqual([1, 2, 3, 4, 5]);
    expect(lv5Info.benefitsIt[0]).toContain('Ritira tutti i dadi');
    expect(lv5Info.benefitsIt[1]).toContain('Contrasto Potenziato');

    // Legacy ActiveTransformation without synchroChoices defaults cleanly
    const legacyTransform: import('../types').ActiveTransformation = {
      kind: 'none',
    };
    const legacyInfo = getMorphosynchroInfo(
      { ...pika, happiness: 3, loyalty: 3 },
      { synchroChoices: legacyTransform.synchroChoices },
    );
    expect(legacyInfo.level).toBe(2);
    expect(legacyInfo.selectedChoices).toEqual({});

    // Corebook v3.0 ITA [p. 615]: exact Levels 3, 4, and 5 titles, choices, and mechanical text
    const lv3 = MORPHOSYNCHRO_LEVELS[2];
    const lv4 = MORPHOSYNCHRO_LEVELS[3];
    expect(lv3.titleIt).toContain('Io credo in te!');
    expect(lv3.choices?.map((c) => c.id)).toEqual([
      'lv3-will-recovery',
      'lv3-extra-damage',
    ]);
    expect(lv4.titleIt).toContain('Imbattibili noi!');
    expect(lv4.choices?.map((c) => c.id)).toEqual([
      'lv4-first-initiative',
      'lv4-dual-zone',
    ]);
    expect(lv5.effectIt).toContain('PS');
    expect(lv5.effectIt).toContain('Volontà');
    expect(lv5.effectIt).toContain('Stato');
    expect(lv5.effectIt).toContain('0 PS');

    const pickedLv3Lv4 = getMorphosynchroInfo(
      { ...pika, happiness: 5, loyalty: 5 },
      {
        synchroChoices: {
          3: 'lv3-will-recovery',
          4: 'lv4-dual-zone',
        },
      },
    );
    expect(pickedLv3Lv4.benefitsIt[2]).toContain('Volontà');
    expect(pickedLv3Lv4.benefitsIt[3]).toContain('Zona Allenatore');

    // Graceful fallback when legacy saves contain old choice IDs
    const legacyChoiceIdsInfo = getMorphosynchroInfo(
      { ...pika, happiness: 5, loyalty: 5 },
      {
        unlockLevel5: true,
        synchroChoices: {
          3: 'lv3-endure-ko',
          4: 'lv4-will-surge',
        },
      },
    );
    expect(legacyChoiceIdsInfo.level).toBe(5);
    expect(legacyChoiceIdsInfo.benefitsIt[2]).toBe(lv3.effectIt);
    expect(legacyChoiceIdsInfo.benefitsIt[3]).toBe(lv4.effectIt);
    expect(legacyChoiceIdsInfo.benefitsIt[4]).toBe(lv5.effectIt);

    const legacyChoiceIdsInfo2 = getMorphosynchroInfo(
      { ...pika, happiness: 5, loyalty: 5 },
      {
        synchroChoices: {
          3: 'lv3-ignore-pain',
          4: 'lv4-extra-choice',
        },
      },
    );
    expect(legacyChoiceIdsInfo2.benefitsIt[2]).toBe(lv3.effectIt);
    expect(legacyChoiceIdsInfo2.benefitsIt[3]).toBe(lv4.effectIt);
  });

  it('applies Dynamax +6 Extra HP, Gigamax +12 Extra HP & +2 combat stats, official Max Move names, and +2 Max Move Accuracy', () => {
    // Official Corebook Italian Max Move names
    expect(getDynamaxMoveNameIt('Fairy', 'Special')).toBe('Dynafata');
    expect(getDynamaxMoveNameIt('Ghost', 'Special')).toBe('Dynavuoto');
    expect(getDynamaxMoveNameIt('Dark', 'Physical')).toBe('Dynatenebre');
    expect(getDynamaxMoveNameIt('Normal', 'Support')).toBe('Dynabarriera');

    // mapMoveToDynamaxMove exposes +2 Accuracy & +2 Damage for offensive moves, 0 for Dynabarriera
    const maxEmber = mapMoveToDynamaxMove(movesMap.ember, false);
    expect(maxEmber.bonusAccuracyDice).toBe(2);
    expect(maxEmber.bonusDamageDice).toBe(2);
    const maxGuard = mapMoveToDynamaxMove(movesMap.growl, false);
    expect(maxGuard.bonusAccuracyDice).toBe(0);
    expect(maxGuard.bonusDamageDice).toBe(0);

    const pika = createPokemonFromSpecies(speciesMap.pikachu, 'standard', movesMap);
    const dyna = activateDynamax(pika, speciesMap.pikachu, 'videogame', false);
    expect(dyna.ok).toBe(true);
    expect(dyna.hpBonus).toBe(6);
    expect(dyna.updatedPokemon.currentHp).toBe(pika.currentHp);
    expect(dyna.updatedPokemon.dynamaxExtraHp).toBe(6);

    const gmax = activateDynamax(pika, speciesMap.pikachu, 'videogame', true);
    expect(gmax.ok).toBe(true);
    expect(gmax.hpBonus).toBe(12);
    expect(gmax.updatedPokemon.currentHp).toBe(pika.currentHp);
    expect(gmax.updatedPokemon.dynamaxExtraHp).toBe(12);

    // Gigamax +2 to Strength, Special, Dexterity, Defense, Sp.Def via unified resolver
    const baseDerived = calculateDerivedStats(
      pika,
      speciesMap.pikachu,
      'videogame',
    );
    const gmaxDerived = calculateDerivedStats(
      pika,
      speciesMap.pikachu,
      'videogame',
      undefined,
      { activeTransform: gmax.transform },
    );
    expect(gmaxDerived.effectiveDexterity).toBe(baseDerived.effectiveDexterity + 2);
    expect(gmaxDerived.effectiveDefense).toBe(baseDerived.effectiveDefense + 2);
    expect(gmaxDerived.effectiveSpDefense).toBe(baseDerived.effectiveSpDefense + 2);
    expect(
      getEffectivePhysicalAttribute(pika, 'strength', undefined, {
        activeTransform: gmax.transform,
      }),
    ).toBe(getEffectivePhysicalAttribute(pika, 'strength') + 2);
    expect(
      getEffectivePhysicalAttribute(pika, 'special', undefined, {
        activeTransform: gmax.transform,
      }),
    ).toBe(getEffectivePhysicalAttribute(pika, 'special') + 2);

    // Max Move +2 Accuracy bonus in calculateAccuracyPool (Dynamax & Gigamax)
    const baseAcc = calculateAccuracyPool({
      attacker: pika,
      attackerSpecies: speciesMap.pikachu,
      move: movesMap['thunder-shock'],
      actionNumber: 1,
      defenseMode: 'videogame',
    });
    const dynaAcc = calculateAccuracyPool({
      attacker: pika,
      attackerSpecies: speciesMap.pikachu,
      move: movesMap['thunder-shock'],
      actionNumber: 1,
      defenseMode: 'videogame',
      attackerTransform: dyna.transform,
    });
    expect(dynaAcc.dicePool).toBe(baseAcc.dicePool + 2);

    // Gigamax defender gains +2 Defense/Sp.Def in calculateDamagePool
    const charizard = createPokemonFromSpecies(
      speciesMap.charizard,
      'standard',
      movesMap,
    );
    const baseVsPika = calculateDamagePool(
      {
        attacker: charizard,
        attackerSpecies: speciesMap.charizard,
        defender: pika,
        defenderSpecies: speciesMap.pikachu,
        move: movesMap.ember,
        defenseMode: 'videogame',
      },
      typeChart,
    );
    const vsGmaxPika = calculateDamagePool(
      {
        attacker: charizard,
        attackerSpecies: speciesMap.charizard,
        defender: pika,
        defenderSpecies: speciesMap.pikachu,
        move: movesMap.ember,
        defenseMode: 'videogame',
        defenderTransform: gmax.transform,
      },
      typeChart,
    );
    expect(vsGmaxPika.targetDefenseValue).toBe(baseVsPika.targetDefenseValue + 2);
  });

  it('handles Megaevoluzione 1 Will cost, soft warning & Master override at 0 Will, full HP/Will/Status refresh, and zero flat +2/+1 bonuses', () => {
    const trainer = normalizeTrainer({ megaCharges: 5, currentWill: 3 });
    const charizard = createPokemonFromSpecies(
      speciesMap.charizard,
      'standard',
      movesMap,
    );
    const derived = calculateDerivedStats(
      charizard,
      speciesMap.charizard,
      'videogame',
    );
    const woundedCharizard = {
      ...charizard,
      currentHp: 1,
      currentWill: 0,
      statuses: [{ id: 'burn1' as const, roundsElapsed: 1, treatmentSuccesses: 0 }],
    };

    const megaOk = activateMegaEvolution(trainer, undefined, {
      pokemon: woundedCharizard,
      species: speciesMap.charizard,
      defenseMode: 'videogame',
    });
    expect(megaOk.ok).toBe(true);
    expect(megaOk.willSpent).toBe(1);
    expect(megaOk.updatedTrainer.currentWill).toBe(2);
    expect(megaOk.updatedTrainer.megaCharges).toBe(4);
    expect(megaOk.updatedPokemon?.currentHp).toBe(derived.maxHp);
    expect(megaOk.updatedPokemon?.currentWill).toBe(derived.maxWill);
    expect(megaOk.updatedPokemon?.statuses).toEqual([]);

    // 0 Will emits soft warning and allows Master override
    const trainerZeroWill = normalizeTrainer({ megaCharges: 5, currentWill: 0 });
    const blocked = activateMegaEvolution(trainerZeroWill, undefined, {
      pokemon: woundedCharizard,
      species: speciesMap.charizard,
    });
    expect(blocked.ok).toBe(false);
    expect(blocked.willSpent).toBe(0);
    expect(blocked.warningIt).toBeTruthy();

    const overridden = activateMegaEvolution(trainerZeroWill, undefined, {
      allowFree: true,
      pokemon: woundedCharizard,
      species: speciesMap.charizard,
    });
    expect(overridden.ok).toBe(true);
    expect(overridden.willSpent).toBe(0);
    expect(overridden.warningIt).toBeTruthy();
    expect(overridden.updatedPokemon?.currentHp).toBe(derived.maxHp);
    expect(overridden.updatedPokemon?.statuses).toEqual([]);

    // No hardcoded flat +2 Attack or +1 Defense for Mega
    const bulba = createPokemonFromSpecies(speciesMap.bulbasaur, 'standard', movesMap);
    const normalDmg = calculateDamagePool(
      {
        attacker: charizard,
        attackerSpecies: speciesMap.charizard,
        defender: bulba,
        defenderSpecies: speciesMap.bulbasaur,
        move: movesMap.ember,
        defenseMode: 'videogame',
      },
      typeChart,
    );
    const megaAtkDmg = calculateDamagePool(
      {
        attacker: charizard,
        attackerSpecies: speciesMap.charizard,
        defender: bulba,
        defenderSpecies: speciesMap.bulbasaur,
        move: movesMap.ember,
        defenseMode: 'videogame',
        attackerTransform: { kind: 'mega' },
        defenderTransform: { kind: 'mega' },
      },
      typeChart,
    );
    expect(megaAtkDmg.attackStatValue).toBe(normalDmg.attackStatValue);
    expect(megaAtkDmg.targetDefenseValue).toBe(normalDmg.targetDefenseValue);
  });

  it('snapshots base HP/Will/statuses/lethalDamage/volatiles on Mega activation and restores them on manual reversion while isolating Mega lethal damage', () => {
    const trainer = normalizeTrainer({ megaCharges: 4, currentWill: 3 });
    const charizard = createPokemonFromSpecies(
      speciesMap.charizard,
      'standard',
      movesMap,
    );
    const derived = calculateDerivedStats(
      charizard,
      speciesMap.charizard,
      'videogame',
    );
    const woundedBase: PokemonInstance = {
      ...charizard,
      currentHp: 2,
      currentWill: 1,
      lethalDamage: 1,
      lethalDamageStabilized: true,
      statuses: [{ id: 'burn1', roundsElapsed: 2, treatmentSuccesses: 0 }],
      isSeeded: true,
      trappedRounds: 2,
      tauntedRounds: 1,
    };

    const activated = activateMegaEvolution(trainer, undefined, {
      pokemon: woundedBase,
      species: speciesMap.charizard,
      defenseMode: 'videogame',
    });
    expect(activated.ok).toBe(true);
    expect(activated.transform.kind).toBe('mega');
    expect(activated.transform.megaBaseSnapshot).toEqual({
      currentHp: 2,
      currentWill: 1,
      statuses: [{ id: 'burn1', roundsElapsed: 2, treatmentSuccesses: 0 }],
      lethalDamage: 1,
      lethalDamageStabilized: true,
      isSeeded: true,
      trappedRounds: 2,
      tauntedRounds: 1,
    });
    // Ensure no undefined values are present in snapshot (Firestore safety)
    expect(
      Object.values(activated.transform.megaBaseSnapshot ?? {}).every(
        (v) => v !== undefined,
      ),
    ).toBe(true);

    // Mega form starts fully restored and clean
    const megaMon = activated.updatedPokemon!;
    expect(megaMon.currentHp).toBe(derived.maxHp);
    expect(megaMon.currentWill).toBe(derived.maxWill);
    expect(megaMon.statuses).toEqual([]);
    expect(megaMon.lethalDamage).toBe(0);
    expect(megaMon.lethalDamageStabilized).toBe(false);
    expect(megaMon.isSeeded).toBeUndefined();
    expect(megaMon.trappedRounds).toBeUndefined();
    expect(megaMon.tauntedRounds).toBeUndefined();

    // Simulate combat while Mega Evolved (still conscious): takes HP loss, spends Will, gains paralysis, 3 Mega lethal damage, and cursed/flinched volatiles
    const batteredConsciousMega: PokemonInstance = {
      ...megaMon,
      currentHp: 1,
      currentWill: 0,
      lethalDamage: 3,
      lethalDamageStabilized: false,
      statuses: [{ id: 'paralysis', roundsElapsed: 1, treatmentSuccesses: 0 }],
      isCursed: true,
      flinched: true,
      encoreRounds: 2,
    };

    const reverted = revertMegaEvolution(
      batteredConsciousMega,
      activated.transform,
    );
    expect(reverted.reverted).toBe(true);
    expect(reverted.restoredFromSnapshot).toBe(true);
    expect(reverted.transform.kind).toBe('none');
    expect('megaBaseSnapshot' in reverted.transform).toBe(false);

    const restored = reverted.updatedPokemon!;
    expect(restored.currentHp).toBe(2);
    expect(restored.currentWill).toBe(1);
    expect(restored.lethalDamage).toBe(1);
    expect(restored.lethalDamageStabilized).toBe(true);
    expect(restored.statuses).toEqual([
      { id: 'burn1', roundsElapsed: 2, treatmentSuccesses: 0 },
    ]);
    expect(restored.isSeeded).toBe(true);
    expect(restored.trappedRounds).toBe(2);
    expect(restored.tauntedRounds).toBe(1);
    // Mega-only volatiles must be discarded
    expect(restored.isCursed).toBeUndefined();
    expect(restored.flinched).toBeUndefined();
    expect(restored.encoreRounds).toBeUndefined();
  });

  it('keeps fainted Mega-Evolved Pokémon at 0 HP on reversion while restoring non-HP snapshot fields and logging privo di sensi (Corebook v3.0 p. 622)', () => {
    const trainer = normalizeTrainer({ megaCharges: 4, currentWill: 3 });
    const charizard = createPokemonFromSpecies(
      speciesMap.charizard,
      'standard',
      movesMap,
    );
    const woundedBase: PokemonInstance = {
      ...charizard,
      currentHp: 4,
      currentWill: 1,
      lethalDamage: 1,
      lethalDamageStabilized: true,
      statuses: [{ id: 'burn1', roundsElapsed: 2, treatmentSuccesses: 0 }],
      isSeeded: true,
      trappedRounds: 2,
      tauntedRounds: 1,
    };

    const activated = activateMegaEvolution(trainer, undefined, {
      pokemon: woundedBase,
      species: speciesMap.charizard,
      defenseMode: 'videogame',
    });
    expect(activated.ok).toBe(true);
    const megaMon = activated.updatedPokemon!;

    const faintedMega: PokemonInstance = {
      ...megaMon,
      currentHp: 0,
      currentWill: 0,
      lethalDamage: 3,
      lethalDamageStabilized: false,
      statuses: [{ id: 'paralysis', roundsElapsed: 1, treatmentSuccesses: 0 }],
      isCursed: true,
      flinched: true,
      encoreRounds: 2,
    };

    const reverted = revertMegaEvolution(faintedMega, activated.transform);
    expect(reverted.reverted).toBe(true);
    expect(reverted.restoredFromSnapshot).toBe(true);
    expect(reverted.transform.kind).toBe('none');
    expect('megaBaseSnapshot' in reverted.transform).toBe(false);
    expect(reverted.messageIt.toLowerCase()).toContain('privo di sensi');

    const restored = reverted.updatedPokemon!;
    expect(restored.currentHp).toBe(0);
    expect(restored.currentWill).toBe(1);
    expect(restored.lethalDamage).toBe(1);
    expect(restored.lethalDamageStabilized).toBe(true);
    expect(restored.statuses).toEqual([
      { id: 'burn1', roundsElapsed: 2, treatmentSuccesses: 0 },
    ]);
    expect(restored.isSeeded).toBe(true);
    expect(restored.trappedRounds).toBe(2);
    expect(restored.tauntedRounds).toBe(1);
    expect('isCursed' in restored).toBe(false);
    expect('flinched' in restored).toBe(false);
    expect('encoreRounds' in restored).toBe(false);
    expect(Object.values(restored).every((v) => v !== undefined)).toBe(true);

    // Negative currentHp also clamps to 0 HP on fainted reversion
    const overkilledRev = revertMegaEvolution(
      { ...faintedMega, currentHp: -2 },
      activated.transform,
    );
    expect(overkilledRev.updatedPokemon?.currentHp).toBe(0);
    expect(overkilledRev.messageIt.toLowerCase()).toContain('privo di sensi');
  });

  it('deletes battleHpHealedThisRound and dynamaxExtraHp without undefined in cleanPokemonAfterBattle and sanitizeCapturedPokemon', () => {
    const charizard = createPokemonFromSpecies(
      speciesMap.charizard,
      'standard',
      movesMap,
    );
    const dirtyMon: PokemonInstance = {
      ...charizard,
      currentHp: 3,
      battleHpHealedThisRound: 3,
      dynamaxExtraHp: 6,
    };

    const cleaned = cleanEncounterPokemonAfterBattle(dirtyMon);
    expect('battleHpHealedThisRound' in cleaned).toBe(false);
    expect('dynamaxExtraHp' in cleaned).toBe(false);
    expect(Object.values(cleaned).every((v) => v !== undefined)).toBe(true);
    expect(cleaned.currentHp).toBe(3);

    const cleanedReexport = cleanPokemonAfterBattle(dirtyMon);
    expect('battleHpHealedThisRound' in cleanedReexport).toBe(false);
    expect('dynamaxExtraHp' in cleanedReexport).toBe(false);
    expect(Object.values(cleanedReexport).every((v) => v !== undefined)).toBe(
      true,
    );

    const wildDirty: PokemonInstance = {
      ...dirtyMon,
      isWild: true,
    };
    const masterCaught = attemptCapture(
      wildDirty,
      speciesMap.charizard,
      'master-ball',
    );
    expect(masterCaught.outcome).toBe('caught');
    expect(masterCaught.caughtPokemon).not.toBeNull();
    expect('battleHpHealedThisRound' in masterCaught.caughtPokemon!).toBe(
      false,
    );
    expect('dynamaxExtraHp' in masterCaught.caughtPokemon!).toBe(false);
    expect(
      Object.values(masterCaught.caughtPokemon!).every((v) => v !== undefined),
    ).toBe(true);

    const standardCaught = attemptCapture(
      wildDirty,
      speciesMap.charizard,
      'ultra-ball',
      {},
      () => 0.99,
    );
    expect(standardCaught.outcome).toBe('caught');
    expect(standardCaught.caughtPokemon).not.toBeNull();
    expect('battleHpHealedThisRound' in standardCaught.caughtPokemon!).toBe(
      false,
    );
    expect('dynamaxExtraHp' in standardCaught.caughtPokemon!).toBe(false);
    expect(
      Object.values(standardCaught.caughtPokemon!).every(
        (v) => v !== undefined,
      ),
    ).toBe(true);

    const friendly = recruitWildByFriendship(wildDirty);
    expect(friendly.ok).toBe(true);
    expect(friendly.recruited).not.toBeNull();
    expect('battleHpHealedThisRound' in friendly.recruited!).toBe(false);
    expect('dynamaxExtraHp' in friendly.recruited!).toBe(false);
    expect(
      Object.values(friendly.recruited!).every((v) => v !== undefined),
    ).toBe(true);
  });

  it('reverts Mega Evolution automatically when maintainMegaEvolution runs at 0 charges, supports Master allowFree snapshots, and handles legacy saves without megaBaseSnapshot', () => {
    const charizard = createPokemonFromSpecies(
      speciesMap.charizard,
      'standard',
      movesMap,
    );
    const baseMon: PokemonInstance = {
      ...charizard,
      currentHp: 3,
      currentWill: 1,
      lethalDamage: 0,
      lethalDamageStabilized: false,
      statuses: [{ id: 'poison', roundsElapsed: 1, treatmentSuccesses: 0 }],
    };

    // Master allowFree override still captures snapshot and isolates Mega state
    const zeroTrainer = normalizeTrainer({ megaCharges: 0, currentWill: 0 });
    const freeMega = activateMegaEvolution(zeroTrainer, undefined, {
      allowFree: true,
      pokemon: baseMon,
      species: speciesMap.charizard,
      defenseMode: 'videogame',
    });
    expect(freeMega.ok).toBe(true);
    expect(freeMega.willSpent).toBe(0);
    expect(freeMega.transform.megaBaseSnapshot?.currentHp).toBe(3);
    expect(freeMega.updatedPokemon?.statuses).toEqual([]);
    expect(freeMega.updatedPokemon?.lethalDamage).toBe(0);

    // Mega form suffers 2 lethal damage, then maintainMegaEvolution at 0 charges auto-reverts
    const damagedMega: PokemonInstance = {
      ...freeMega.updatedPokemon!,
      currentHp: 1,
      currentWill: 0,
      lethalDamage: 2,
      statuses: [{ id: 'sleep', roundsElapsed: 1, treatmentSuccesses: 0 }],
    };
    const maint = maintainMegaEvolution(
      zeroTrainer,
      freeMega.transform,
      damagedMega,
    );
    expect(maint.maintained).toBe(false);
    expect(maint.transform.kind).toBe('none');
    expect('megaBaseSnapshot' in maint.transform).toBe(false);
    expect(maint.updatedPokemon?.currentHp).toBe(3);
    expect(maint.updatedPokemon?.currentWill).toBe(1);
    expect(maint.updatedPokemon?.lethalDamage).toBe(0);
    expect(maint.updatedPokemon?.statuses).toEqual([
      { id: 'poison', roundsElapsed: 1, treatmentSuccesses: 0 },
    ]);

    // Legacy ActiveTransformation ({ kind: 'mega' } without megaBaseSnapshot) reverts cleanly without modifying pokemon
    const legacyRev = revertMegaEvolution(damagedMega, { kind: 'mega' });
    expect(legacyRev.reverted).toBe(true);
    expect(legacyRev.restoredFromSnapshot).toBe(false);
    expect(legacyRev.transform.kind).toBe('none');
    expect(legacyRev.updatedPokemon).toBe(damagedMega);
    expect(legacyRev.updatedPokemon?.currentHp).toBe(1);
    expect(legacyRev.updatedPokemon?.lethalDamage).toBe(2);
  });

  it('handles Teracristallizzazione 1 Will cost, +5/+3/+2 Tera dice, legacy ActiveTransformation defaults, and Tera-vs-Tera Super Effective (+1)', () => {
    const charmander = createPokemonFromSpecies(
      speciesMap.charmander,
      'standard',
      movesMap,
    );
    const bulba = createPokemonFromSpecies(speciesMap.bulbasaur, 'standard', movesMap);

    // 1 Will cost on activation
    const teraOk = activateTerastallize('Fire', undefined, {
      pokemon: { ...charmander, currentWill: 3 },
    });
    expect(teraOk.ok).toBe(true);
    expect(teraOk.willSpent).toBe(1);
    expect(teraOk.updatedPokemon?.currentWill).toBe(2);
    expect(teraOk.transform.teraFirstMoveUsed).toBe(false);

    // 0 Will -> soft warning, Master override succeeds
    const teraZeroBlocked = activateTerastallize('Fire', undefined, {
      pokemon: { ...charmander, currentWill: 0 },
    });
    expect(teraZeroBlocked.ok).toBe(false);
    expect(teraZeroBlocked.warningIt).toBeTruthy();

    const teraZeroOverride = activateTerastallize('Fire', undefined, {
      pokemon: { ...charmander, currentWill: 0 },
      allowFree: true,
    });
    expect(teraZeroOverride.ok).toBe(true);
    expect(teraZeroOverride.willSpent).toBe(0);
    expect(teraZeroOverride.warningIt).toBeTruthy();

    const baseEmber = calculateDamagePool(
      {
        attacker: charmander,
        attackerSpecies: speciesMap.charmander,
        defender: bulba,
        defenderSpecies: speciesMap.bulbasaur,
        move: movesMap.ember,
        defenseMode: 'videogame',
      },
      typeChart,
    );

    // First matching-type Tera move: +5 dice (and legacy transform without teraFirstMoveUsed defaults to first move!)
    const legacyTeraFire: import('../types').ActiveTransformation = {
      kind: 'terastallize',
      teraType: 'Fire',
    };
    const firstMatch = calculateDamagePool(
      {
        attacker: charmander,
        attackerSpecies: speciesMap.charmander,
        defender: bulba,
        defenderSpecies: speciesMap.bulbasaur,
        move: movesMap.ember,
        defenseMode: 'videogame',
        attackerTransform: legacyTeraFire,
      },
      typeChart,
    );
    expect(firstMatch.rawPool).toBe(baseEmber.rawPool + 5);

    // Subsequent Tera-type move: +2 dice
    const secondMatch = calculateDamagePool(
      {
        attacker: charmander,
        attackerSpecies: speciesMap.charmander,
        defender: bulba,
        defenderSpecies: speciesMap.bulbasaur,
        move: movesMap.ember,
        defenseMode: 'videogame',
        attackerTransform: markTeraFirstMoveUsed(teraOk.transform),
      },
      typeChart,
    );
    expect(secondMatch.rawPool).toBe(baseEmber.rawPool + 2);

    // First non-matching Tera move (Charmander Terastallized to Electric using Thunder Shock): +3 Tera dice +1 Tera STAB, then +2 Tera dice +1 Tera STAB
    const baseShock = calculateDamagePool(
      {
        attacker: charmander,
        attackerSpecies: speciesMap.charmander,
        defender: bulba,
        defenderSpecies: speciesMap.bulbasaur,
        move: movesMap['thunder-shock'],
        defenseMode: 'videogame',
      },
      typeChart,
    );
    const teraElec = activateTerastallize('Electric').transform;
    const firstNonMatch = calculateDamagePool(
      {
        attacker: charmander,
        attackerSpecies: speciesMap.charmander,
        defender: bulba,
        defenderSpecies: speciesMap.bulbasaur,
        move: movesMap['thunder-shock'],
        defenseMode: 'videogame',
        attackerTransform: teraElec,
      },
      typeChart,
    );
    expect(firstNonMatch.stab).toBe(1);
    expect(firstNonMatch.rawPool).toBe(baseShock.rawPool + 3 + 1);
    const secondNonMatch = calculateDamagePool(
      {
        attacker: charmander,
        attackerSpecies: speciesMap.charmander,
        defender: bulba,
        defenderSpecies: speciesMap.bulbasaur,
        move: movesMap['thunder-shock'],
        defenseMode: 'videogame',
        attackerTransform: markTeraFirstMoveUsed(teraElec),
      },
      typeChart,
    );
    expect(secondNonMatch.stab).toBe(1);
    expect(secondNonMatch.rawPool).toBe(baseShock.rawPool + 2 + 1);

    // Non-native Tera retains native STAB and applies +3 first / +2 subsequent to ANY damaging move type
    const firstNonNativeWithNativeMove = calculateDamagePool(
      {
        attacker: charmander,
        attackerSpecies: speciesMap.charmander,
        defender: bulba,
        defenderSpecies: speciesMap.bulbasaur,
        move: movesMap.ember,
        defenseMode: 'videogame',
        attackerTransform: teraElec,
      },
      typeChart,
    );
    expect(firstNonNativeWithNativeMove.stab).toBe(1);
    expect(firstNonNativeWithNativeMove.rawPool).toBe(baseEmber.rawPool + 3);

    const secondNonNativeWithNativeMove = calculateDamagePool(
      {
        attacker: charmander,
        attackerSpecies: speciesMap.charmander,
        defender: bulba,
        defenderSpecies: speciesMap.bulbasaur,
        move: movesMap.ember,
        defenseMode: 'videogame',
        attackerTransform: markTeraFirstMoveUsed(teraElec),
      },
      typeChart,
    );
    expect(secondNonNativeWithNativeMove.stab).toBe(1);
    expect(secondNonNativeWithNativeMove.rawPool).toBe(baseEmber.rawPool + 2);

    // Non-native Tera with Adaptability grants +2 STAB on Tera type and native type, 0 on third type
    const adaptCharmander = { ...charmander, abilityId: 'adaptability' };
    const adaptTeraShock = calculateDamagePool(
      {
        attacker: adaptCharmander,
        attackerSpecies: speciesMap.charmander,
        defender: bulba,
        defenderSpecies: speciesMap.bulbasaur,
        move: movesMap['thunder-shock'],
        defenseMode: 'videogame',
        attackerTransform: teraElec,
      },
      typeChart,
    );
    expect(adaptTeraShock.stab).toBe(2);
    const adaptTeraEmber = calculateDamagePool(
      {
        attacker: adaptCharmander,
        attackerSpecies: speciesMap.charmander,
        defender: bulba,
        defenderSpecies: speciesMap.bulbasaur,
        move: movesMap.ember,
        defenseMode: 'videogame',
        attackerTransform: teraElec,
      },
      typeChart,
    );
    expect(adaptTeraEmber.stab).toBe(2);
    const adaptTeraScratch = calculateDamagePool(
      {
        attacker: adaptCharmander,
        attackerSpecies: speciesMap.charmander,
        defender: bulba,
        defenderSpecies: speciesMap.bulbasaur,
        move: movesMap.scratch,
        defenseMode: 'videogame',
        attackerTransform: teraElec,
      },
      typeChart,
    );
    expect(adaptTeraScratch.stab).toBe(0);

    // Native Tera: non-Tera move before first matching move gets +0 bonus and does NOT consume teraFirstMoveUsed
    const baseScratch = calculateDamagePool(
      {
        attacker: charmander,
        attackerSpecies: speciesMap.charmander,
        defender: bulba,
        defenderSpecies: speciesMap.bulbasaur,
        move: movesMap.scratch,
        defenseMode: 'videogame',
      },
      typeChart,
    );
    const nativeTeraBeforeMatch = calculateDamagePool(
      {
        attacker: charmander,
        attackerSpecies: speciesMap.charmander,
        defender: bulba,
        defenderSpecies: speciesMap.bulbasaur,
        move: movesMap.scratch,
        defenseMode: 'videogame',
        attackerTransform: teraOk.transform,
      },
      typeChart,
    );
    expect(nativeTeraBeforeMatch.rawPool).toBe(baseScratch.rawPool);
    expect(
      shouldConsumeTeraFirstMove({
        attackerTransform: teraOk.transform,
        attackerSpecies: speciesMap.charmander,
        move: movesMap.scratch,
      }),
    ).toBe(false);
    expect(
      shouldConsumeTeraFirstMove({
        attackerTransform: teraOk.transform,
        attackerSpecies: speciesMap.charmander,
        move: movesMap.ember,
      }),
    ).toBe(true);

    // Native Tera: after first matching move is consumed, non-Tera damaging moves ALSO receive +2 bonus dice
    const nativeTeraAfterMatchNonTeraMove = calculateDamagePool(
      {
        attacker: charmander,
        attackerSpecies: speciesMap.charmander,
        defender: bulba,
        defenderSpecies: speciesMap.bulbasaur,
        move: movesMap.scratch,
        defenseMode: 'videogame',
        attackerTransform: markTeraFirstMoveUsed(teraOk.transform),
      },
      typeChart,
    );
    expect(nativeTeraAfterMatchNonTeraMove.rawPool).toBe(baseScratch.rawPool + 2);
    expect(
      shouldConsumeTeraFirstMove({
        attackerTransform: markTeraFirstMoveUsed(teraOk.transform),
        attackerSpecies: speciesMap.charmander,
        move: movesMap.ember,
      }),
    ).toBe(false);

    // Non-native Tera consumes first-move bonus on any non-Support move, never on Support moves
    expect(
      shouldConsumeTeraFirstMove({
        attackerTransform: teraElec,
        attackerSpecies: speciesMap.charmander,
        move: movesMap.scratch,
      }),
    ).toBe(true);
    expect(
      shouldConsumeTeraFirstMove({
        attackerTransform: teraElec,
        attackerSpecies: speciesMap.charmander,
        move: movesMap.growl,
      }),
    ).toBe(false);
    const supportTeraMods = resolveTransformationCombatModifiers({
      attacker: charmander,
      attackerSpecies: speciesMap.charmander,
      move: movesMap.growl,
      attackerTransform: teraElec,
    });
    expect(supportTeraMods.teraDamageBonusDice).toBe(0);

    // Tera-vs-Tera Super Effective (+1) even when type chart would normally resist (Fire vs Water Tera)
    const teraWater = activateTerastallize('Water').transform;
    const teraVsTera = calculateDamagePool(
      {
        attacker: charmander,
        attackerSpecies: speciesMap.charmander,
        defender: bulba,
        defenderSpecies: speciesMap.bulbasaur,
        move: movesMap.ember,
        defenseMode: 'videogame',
        attackerTransform: teraOk.transform,
        defenderTransform: teraWater,
      },
      typeChart,
    );
    expect(teraVsTera.typeEffectiveness.modifier).toBe(1);
    expect(teraVsTera.typeEffectiveness.immune).toBe(false);
  });

  it('computes Z-Move damage bonus as Felicità + Lealtà', () => {
    const charmander = createPokemonFromSpecies(
      speciesMap.charmander,
      'standard',
      movesMap,
    );
    const bulba = createPokemonFromSpecies(speciesMap.bulbasaur, 'standard', movesMap);
    const bonded = { ...charmander, happiness: 5, loyalty: 4 };
    expect(getZMoveDamageBonusDice(bonded)).toBe(9);

    const base = calculateDamagePool(
      {
        attacker: bonded,
        attackerSpecies: speciesMap.charmander,
        defender: bulba,
        defenderSpecies: speciesMap.bulbasaur,
        move: movesMap.ember,
        defenseMode: 'videogame',
      },
      typeChart,
    );
    const zMove = calculateDamagePool(
      {
        attacker: bonded,
        attackerSpecies: speciesMap.charmander,
        defender: bulba,
        defenderSpecies: speciesMap.bulbasaur,
        move: movesMap.ember,
        defenseMode: 'videogame',
        useZMove: true,
      },
      typeChart,
    );
    expect(zMove.rawPool).toBe(base.rawPool + 9);
  });

  it('enforces dynamic combat stat caps: 10 standard, 12 Champion (+2 attributeLimitBonus), uncapped for Mega-Evolved', () => {
    expect(resolveCombatStatCap({ rank: 'standard' })).toBe(10);
    expect(resolveCombatStatCap({ rank: 'master' })).toBe(10);
    expect(resolveCombatStatCap({ rank: 'champion' })).toBe(12);
    expect(resolveCombatStatCap({ rank: 'standard', transform: { kind: 'mega' } })).toBe(
      Number.POSITIVE_INFINITY,
    );
    expect(resolveCombatStatCap({ rank: 'standard', speciesId: 'mega-charizard-x' })).toBe(
      Number.POSITIVE_INFINITY,
    );
    expect(clampCombatStat(14)).toBe(10);
    expect(clampCombatStat(14, 12)).toBe(12);
    expect(clampCombatStat(14, Number.POSITIVE_INFINITY)).toBe(14);

    const standardMon = createPokemonFromSpecies(
      speciesMap.charizard,
      'standard',
      movesMap,
    );
    standardMon.attributes.strength = 10;
    standardMon.attributes.special = 10;
    standardMon.attributes.dexterity = 10;
    standardMon.abilityId = 'huge-power';

    // Standard rank stays capped at 10 even with +2 buff / Huge Power
    expect(
      getEffectivePhysicalAttribute(standardMon, 'strength', { strength: 2 }),
    ).toBe(10);

    // Champion rank allows up to 12 (+2 attributeLimitBonus)
    const championMon = { ...standardMon, rank: 'champion' as const };
    expect(
      getEffectivePhysicalAttribute(championMon, 'strength', { strength: 2 }),
    ).toBe(12);

    const bulba = createPokemonFromSpecies(speciesMap.bulbasaur, 'standard', movesMap);
    const champDmg = calculateDamagePool(
      {
        attacker: championMon,
        attackerSpecies: speciesMap.charizard,
        defender: bulba,
        defenderSpecies: speciesMap.bulbasaur,
        move: movesMap.tackle,
        defenseMode: 'videogame',
      },
      typeChart,
    );
    // 10 base + 2 Huge Power = 12 (within Champion cap 12!)
    expect(champDmg.attackStatValue).toBe(12);

    // Mega-Evolved lifts the 10 cap completely (e.g. 11 base + 2 buff + 1 Huge Power at Standard rank = 14)
    const megaMon = {
      ...standardMon,
      attributes: { ...standardMon.attributes, strength: 11 },
    };
    expect(
      getEffectivePhysicalAttribute(
        megaMon,
        'strength',
        { strength: 2 },
        { activeTransform: { kind: 'mega' } },
      ),
    ).toBe(14);

    const megaDmg = calculateDamagePool(
      {
        attacker: megaMon,
        attackerSpecies: speciesMap.charizard,
        defender: bulba,
        defenderSpecies: speciesMap.bulbasaur,
        move: movesMap.tackle,
        defenseMode: 'videogame',
        attackerModifiers: { strength: 2 },
        attackerTransform: { kind: 'mega' },
      },
      typeChart,
    );
    // 11 base + 2 buff + 1 Huge Power (Standard rank) = 14 (uncapped by Mega!)
    expect(megaDmg.attackStatValue).toBe(14);

    // Unified resolver summary check
    const mods = resolveTransformationCombatModifiers({
      attacker: { ...standardMon, happiness: 4, loyalty: 3 },
      attackerSpecies: speciesMap.charizard,
      move: movesMap.ember,
      attackerTransform: { kind: 'gigamax', roundsRemaining: 3, dynamaxHpBonus: 12 },
      useZMove: true,
    });
    expect(mods.attackerStrengthBonus).toBe(2);
    expect(mods.accuracyBonusDice).toBe(2);
    expect(mods.dynamaxDamageBonusDice).toBe(2);
    expect(mods.zMoveDamageBonusDice).toBe(7);
    expect(mods.totalDamageBonusDice).toBe(9);
  });
});

describe('Corebook ITA v3.0 Combat Alignment (Lethal Damage, Clash, Flee, Disobedience)', () => {
  it('accumulates Lethal Damage on fainted targets, tracks lethal overflow, and preserves 1-HP survival caps [p. 67]', () => {
    // 1. Fainted target (currentHp === 0) accumulates full incoming damage into lethalDamage even without isLethal
    const faintedBulba = createPokemonFromSpecies(
      speciesMap.bulbasaur,
      'rookie',
      movesMap,
    );
    faintedBulba.currentHp = 0;
    faintedBulba.lethalDamage = 1;

    const faintedHit = applyDamageToPokemon(
      faintedBulba,
      speciesMap.bulbasaur,
      4,
      'videogame',
    );
    expect(faintedHit.actualDamage).toBe(0);
    expect(faintedHit.updatedPokemon.currentHp).toBe(0);
    expect(faintedHit.updatedPokemon.lethalDamage).toBe(5);
    expect(faintedHit.fainted).toBe(true);

    // 0 damage on fainted target should not mutate undefined lethalDamage
    const faintedNoDamage = createPokemonFromSpecies(
      speciesMap.bulbasaur,
      'rookie',
      movesMap,
    );
    faintedNoDamage.currentHp = 0;
    const zeroHit = applyDamageToPokemon(
      faintedNoDamage,
      speciesMap.bulbasaur,
      0,
      'videogame',
    );
    expect(zeroHit.updatedPokemon.lethalDamage).toBeUndefined();

    // 2. Conscious target hit by lethal overflow adds full incoming damage to lethalDamage
    const consciousBulba = createPokemonFromSpecies(
      speciesMap.bulbasaur,
      'rookie',
      movesMap,
    );
    consciousBulba.currentHp = 3;
    const overflowHit = applyDamageToPokemon(
      consciousBulba,
      speciesMap.bulbasaur,
      7,
      'videogame',
      { isLethal: true },
    );
    expect(overflowHit.actualDamage).toBe(3);
    expect(overflowHit.updatedPokemon.currentHp).toBe(0);
    expect(overflowHit.updatedPokemon.lethalDamage).toBe(7);

    // 3. Sturdy 1-HP survival with lethal hit still caps lethalDamage to actualDamage
    const sturdyBulba = createPokemonFromSpecies(
      speciesMap.bulbasaur,
      'rookie',
      movesMap,
      { abilityId: 'sturdy' },
    );
    const sturdyHit = applyDamageToPokemon(
      sturdyBulba,
      speciesMap.bulbasaur,
      20,
      'videogame',
      { isLethal: true },
    );
    expect(sturdyHit.sturdyTriggered).toBe(true);
    expect(sturdyHit.updatedPokemon.currentHp).toBe(1);
    expect(sturdyHit.updatedPokemon.lethalDamage).toBe(sturdyHit.actualDamage);
    expect(sturdyHit.updatedPokemon.lethalDamage).toBeLessThan(20);
  });

  it('rejects illegal Clash reactions (fixed-damage/ignoreDefenses, non-Area vs Area, Support clashMove) [p. 74]', () => {
    const squirtle = createPokemonFromSpecies(
      speciesMap.squirtle,
      'rookie',
      movesMap,
    );
    squirtle.attributes.special = 3;
    squirtle.skills.clash = 2;
    const attacker = createPokemonFromSpecies(
      speciesMap.pikachu,
      'rookie',
      movesMap,
    );

    const fixedDamageMove: MoveData = {
      ...movesMap['water-gun'],
      id: 'sonicboom',
      name: 'Sonic Boom',
      nameIt: 'Sonicboom',
      category: 'Special',
      target: 'single',
    };
    const ignoreDefenseMove: MoveData = {
      ...movesMap.tackle,
      id: 'movimento-sismico',
      name: 'Seismic Toss',
      nameIt: 'Movimento Sismico',
      category: 'Physical',
      target: 'single',
    };
    const areaIncomingMove: MoveData = {
      ...movesMap['water-gun'],
      id: 'surf-test',
      nameIt: 'Surf',
      target: 'area',
      category: 'Special',
    };
    const areaClashMove: MoveData = {
      ...movesMap['water-gun'],
      id: 'discharge-test',
      nameIt: 'Scarica',
      target: 'area',
      category: 'Special',
    };
    const singleTargetClashMove: MoveData = {
      ...movesMap['water-gun'],
      target: 'single',
      category: 'Special',
    };
    const supportClashMove: MoveData = {
      ...movesMap['water-gun'],
      id: 'growl-test',
      nameIt: 'Ruggito',
      category: 'Support',
      target: 'single',
    };

    // 1. Fixed-damage incoming move cannot be clashed
    const fixedClash = resolveReaction(
      'clash',
      squirtle,
      speciesMap.squirtle,
      speciesMap.pikachu,
      2,
      fixedDamageMove,
      'videogame',
      typeChart,
      { attacker, clashMove: singleTargetClashMove },
      seqRng([6, 6, 6, 6, 6]),
    );
    expect(fixedClash.allowed).toBe(false);
    expect(fixedClash.blockedReason).toBeTruthy();

    // 2. Defense-ignoring incoming move (rank-scaled) cannot be clashed
    const ignoreDefClash = resolveReaction(
      'clash',
      squirtle,
      speciesMap.squirtle,
      speciesMap.pikachu,
      2,
      ignoreDefenseMove,
      'videogame',
      typeChart,
      { attacker, clashMove: singleTargetClashMove },
      seqRng([6, 6, 6, 6, 6]),
    );
    expect(ignoreDefClash.allowed).toBe(false);
    expect(ignoreDefClash.blockedReason).toBeTruthy();

    // 3. Area incoming move cannot be clashed with a non-Area move (or without a clashMove)
    const nonAreaVsArea = resolveReaction(
      'clash',
      squirtle,
      speciesMap.squirtle,
      speciesMap.pikachu,
      2,
      areaIncomingMove,
      'videogame',
      typeChart,
      { attacker, clashMove: singleTargetClashMove },
      seqRng([6, 6, 6, 6, 6]),
    );
    expect(nonAreaVsArea.allowed).toBe(false);
    expect(nonAreaVsArea.blockedReason).toContain('Area');

    const missingMoveVsArea = resolveReaction(
      'clash',
      squirtle,
      speciesMap.squirtle,
      speciesMap.pikachu,
      2,
      areaIncomingMove,
      'videogame',
      typeChart,
      { attacker },
      seqRng([6, 6, 6, 6, 6]),
    );
    expect(missingMoveVsArea.allowed).toBe(false);

    // Area vs Area is allowed
    const areaVsArea = resolveReaction(
      'clash',
      squirtle,
      speciesMap.squirtle,
      speciesMap.pikachu,
      2,
      areaIncomingMove,
      'videogame',
      typeChart,
      { attacker, clashMove: areaClashMove },
      seqRng([6, 6, 1, 1, 1]),
    );
    expect(areaVsArea.allowed).toBe(true);
    expect(areaVsArea.succeeded).toBe(true);

    // 4. Support clashMove is rejected
    const supportClash = resolveReaction(
      'clash',
      squirtle,
      speciesMap.squirtle,
      speciesMap.pikachu,
      2,
      movesMap['thunder-shock'],
      'videogame',
      typeChart,
      { attacker, clashMove: supportClashMove },
      seqRng([6, 6, 6, 6, 6]),
    );
    expect(supportClash.allowed).toBe(false);
    expect(supportClash.blockedReason).toContain('Supporto');

    // 5. Master override keeps roleplay non-blocking
    const overriddenClash = resolveReaction(
      'clash',
      squirtle,
      speciesMap.squirtle,
      speciesMap.pikachu,
      2,
      fixedDamageMove,
      'videogame',
      typeChart,
      { attacker, clashMove: singleTargetClashMove, masterOverride: true },
      seqRng([6, 6, 1, 1, 1]),
    );
    expect(overriddenClash.allowed).toBe(true);
  });

  it('uses Dexterity + athletic for both sides in rollFleeAttempt and blocks escape on ties [p. 70, 544]', () => {
    const runner = createPokemonFromSpecies(
      speciesMap.pikachu,
      'starter',
      movesMap,
      { abilityId: 'static' },
    );
    runner.attributes.dexterity = 2;
    runner.skills.athletic = 1;
    runner.skills.stealth = 5; // must be ignored

    const opponent = createPokemonFromSpecies(
      speciesMap.squirtle,
      'starter',
      movesMap,
      { abilityId: 'torrent' },
    );
    opponent.attributes.dexterity = 2;
    opponent.skills.athletic = 1;
    opponent.skills.alert = 5; // must be ignored

    // Pool check: both must roll 2 + 1 = 3 dice (NOT 7 dice from stealth/alert)
    // Tie check: runner rolls [6, 6, 1] -> 2 successes, opponent rolls [6, 6, 1] -> 2 successes -> escaped: false
    const tieFlee = rollFleeAttempt(
      runner,
      opponent,
      seqRng([6, 6, 1, 6, 6, 1]),
    );
    expect(tieFlee.runnerRoll.diceCount).toBe(3);
    expect(tieFlee.opponentRoll.diceCount).toBe(3);
    expect(tieFlee.runnerRoll.successes).toBe(2);
    expect(tieFlee.opponentRoll.successes).toBe(2);
    expect(tieFlee.escaped).toBe(false);

    // Strictly more successes -> escaped: true
    const winFlee = rollFleeAttempt(
      runner,
      opponent,
      seqRng([6, 6, 6, 6, 6, 1]),
    );
    expect(winFlee.runnerRoll.successes).toBe(3);
    expect(winFlee.opponentRoll.successes).toBe(2);
    expect(winFlee.escaped).toBe(true);

    // Run Away / Fugafacile still auto-escapes
    const runAwayRunner = createPokemonFromSpecies(
      speciesMap.rattata,
      'starter',
      movesMap,
      { abilityId: 'fugafacile' },
    );
    expect(rollFleeAttempt(runAwayRunner, opponent, seqRng([1])).escaped).toBe(
      true,
    );
  });

  it('delegates combat disobedience to Corebook rank-gap rules (equal rank, +1 Loyalty vs 3, +2 auto-fail) [p. 29, 110]', () => {
    const trainer = {
      rank: 'starter' as const,
      insight: 5,
      socialAttributes: { tough: 5, cool: 5, cute: 5, clever: 5, beauty: 5 },
    };

    // Equal rank with low loyalty (<= 1) does NOT trigger disobedience
    const lowLoyaltyEqual = createPokemonFromSpecies(
      speciesMap.pikachu,
      'starter',
      movesMap,
    );
    lowLoyaltyEqual.loyalty = 1;
    const equalInfo = getCombatDisobedienceInfo(lowLoyaltyEqual, trainer);
    expect(equalInfo.requiresCheck).toBe(false);
    expect(equalInfo.rankGap).toBe(0);
    expect(equalInfo.dicePool).toBe(0);
    expect(equalInfo.difficulty).toBe(0);
    const equalRes = rollCombatDisobedienceCheck(
      lowLoyaltyEqual,
      trainer,
      seqRng([1]),
    );
    expect(equalRes.obeys).toBe(true);
    expect(equalRes.roll).toBeUndefined();

    // +1 Rank rolls only Pokémon Loyalty vs difficulty 3 (ignores trainer insight/social)
    const plusOne = createPokemonFromSpecies(
      speciesMap.pikachu,
      'rookie',
      movesMap,
    );
    plusOne.loyalty = 4;
    const plusOneInfo = getCombatDisobedienceInfo(plusOne, trainer);
    expect(plusOneInfo.requiresCheck).toBe(true);
    expect(plusOneInfo.rankGap).toBe(1);
    expect(plusOneInfo.dicePool).toBe(4);
    expect(plusOneInfo.difficulty).toBe(3);

    const plusOneFail = rollCombatDisobedienceCheck(
      plusOne,
      trainer,
      seqRng([6, 6, 1, 1]), // 2 < 3
    );
    expect(plusOneFail.obeys).toBe(false);
    expect(plusOneFail.roll?.diceCount).toBe(4);
    expect(plusOneFail.roll?.successes).toBe(2);

    const plusOnePass = rollCombatDisobedienceCheck(
      plusOne,
      trainer,
      seqRng([6, 5, 4, 1]), // 3 >= 3
    );
    expect(plusOnePass.obeys).toBe(true);
    expect(plusOnePass.roll?.successes).toBe(3);

    // +2 Ranks fails automatically without rolling
    const plusTwo = createPokemonFromSpecies(
      speciesMap.pikachu,
      'standard',
      movesMap,
    );
    plusTwo.loyalty = 5;
    const plusTwoInfo = getCombatDisobedienceInfo(plusTwo, trainer);
    expect(plusTwoInfo.requiresCheck).toBe(true);
    expect(plusTwoInfo.rankGap).toBe(2);
    expect(plusTwoInfo.dicePool).toBe(0);
    expect(plusTwoInfo.difficulty).toBe(0);

    let rolled = false;
    const plusTwoRes = rollCombatDisobedienceCheck(plusTwo, trainer, () => {
      rolled = true;
      return 0.99;
    });
    expect(plusTwoRes.obeys).toBe(false);
    expect(plusTwoRes.roll).toBeUndefined();
    expect(rolled).toBe(false);
  });
});

describe('Corebook 3.0 ITA fixes: skill checks, trade bond penalty, additive battle PA, and MASTER_CHEAT_SHEET', () => {
  const pokedex = pokedexData as PokemonSpecies[];
  const speciesMap = Object.fromEntries(pokedex.map((s) => [s.id, s])) as Record<
    string,
    PokemonSpecies
  >;
  const movesList = movesData as MoveData[];
  const movesMap = Object.fromEntries(movesList.map((m) => [m.id, m])) as Record<
    string,
    MoveData
  >;

  const makeRngSeq = (rolls: number[]): (() => number) => {
    let i = 0;
    return () => {
      const face = rolls[i % rolls.length];
      i += 1;
      return (face - 0.5) / 6;
    };
  };

  it('keeps Sfidare il Destino automatic Willpower success unremovable under Pain and Confusion penalties (Corebook p. 28)', () => {
    // Trainer at 1 HP (-3 Pain Penalty) + Confusion (-1 at Rookie) rolling 0 successes
    const hurtTrainer = normalizeTrainer({
      name: 'Red',
      rank: 'rookie',
      strength: 2,
      vitality: 2,
      currentHp: 1,
      statuses: [{ id: 'confusion', roundsElapsed: 0, treatmentSuccesses: 0 }],
    });
    const trainerCheck = rollTrainerSkillCheck(
      {
        trainer: hurtTrainer,
        attribute: 'strength',
        requiredSuccesses: 1,
        spendWillForSuccess: true,
      },
      makeRngSeq([1, 2]),
    );
    expect(trainerCheck.painPenalty).toBe(3);
    expect(trainerCheck.confusionPenalty).toBe(1);
    expect(trainerCheck.bonusWillSuccess).toBe(1);
    expect(trainerCheck.diceRoll.successes).toBe(0);
    expect(trainerCheck.netSuccesses).toBe(1);
    expect(trainerCheck.succeeded).toBe(true);

    // Pokémon at 1 HP (-3 Pain Penalty) + Confusion (-1 at Rookie) rolling 0 successes
    const hurtPika = createPokemonFromSpecies(speciesMap.pikachu, 'rookie', movesMap);
    hurtPika.currentHp = 1;
    hurtPika.statuses = [{ id: 'confusion', roundsElapsed: 0, treatmentSuccesses: 0 }];
    const pikaCheck = rollPokemonSkillCheck(
      {
        pokemon: hurtPika,
        species: speciesMap.pikachu,
        defenseMode: 'videogame',
        attribute: 'strength',
        requiredSuccesses: 1,
        spendWillForSuccess: true,
      },
      makeRngSeq([1, 1, 1, 1]),
    );
    expect(pikaCheck.painPenalty).toBe(3);
    expect(pikaCheck.confusionPenalty).toBe(1);
    expect(pikaCheck.bonusWillSuccess).toBe(1);
    expect(pikaCheck.diceRoll.successes).toBe(0);
    expect(pikaCheck.netSuccesses).toBe(1);
    expect(pikaCheck.succeeded).toBe(true);
  });

  it('triggers Critical Failure only when netSuccesses <= requiredSuccesses - 3 (Difficulty 1-2 safe, Corebook p. 35)', () => {
    const trainer = normalizeTrainer({ name: 'Leaf', rank: 'rookie', strength: 4 });
    const pika = createPokemonFromSpecies(speciesMap.pikachu, 'rookie', movesMap);
    pika.attributes.strength = 4;

    // Difficulty 1 & 2 with 0 rolled successes: never Critical Failure
    for (const diff of [1, 2]) {
      const trRes = rollTrainerSkillCheck(
        { trainer, attribute: 'strength', requiredSuccesses: diff },
        makeRngSeq([1, 1, 1, 1]),
      );
      expect(trRes.succeeded).toBe(false);
      expect(trRes.isCriticalFailure).toBe(false);

      const pkRes = rollPokemonSkillCheck(
        {
          pokemon: pika,
          species: speciesMap.pikachu,
          defenseMode: 'videogame',
          attribute: 'strength',
          requiredSuccesses: diff,
        },
        makeRngSeq([1, 1, 1, 1]),
      );
      expect(pkRes.succeeded).toBe(false);
      expect(pkRes.isCriticalFailure).toBe(false);
    }

    // Difficulty 3: 0 net successes => Critical Failure; 1 net success => normal failure
    const trDiff3Crit = rollTrainerSkillCheck(
      { trainer, attribute: 'strength', requiredSuccesses: 3 },
      makeRngSeq([1, 1, 1, 1]),
    );
    expect(trDiff3Crit.isCriticalFailure).toBe(true);

    const trDiff3Normal = rollTrainerSkillCheck(
      { trainer, attribute: 'strength', requiredSuccesses: 3 },
      makeRngSeq([6, 1, 1, 1]),
    );
    expect(trDiff3Normal.succeeded).toBe(false);
    expect(trDiff3Normal.isCriticalFailure).toBe(false);

    const pkDiff3Crit = rollPokemonSkillCheck(
      {
        pokemon: pika,
        species: speciesMap.pikachu,
        defenseMode: 'videogame',
        attribute: 'strength',
        requiredSuccesses: 3,
      },
      makeRngSeq([1, 1, 1, 1]),
    );
    expect(pkDiff3Crit.isCriticalFailure).toBe(true);

    const pkDiff3Normal = rollPokemonSkillCheck(
      {
        pokemon: pika,
        species: speciesMap.pikachu,
        defenseMode: 'videogame',
        attribute: 'strength',
        requiredSuccesses: 3,
      },
      makeRngSeq([6, 1, 1, 1]),
    );
    expect(pkDiff3Normal.succeeded).toBe(false);
    expect(pkDiff3Normal.isCriticalFailure).toBe(false);

    // Difficulty 4: 1 net success => Critical Failure (1 <= 4 - 3); 2 net successes => normal failure
    const trDiff4Crit = rollTrainerSkillCheck(
      { trainer, attribute: 'strength', requiredSuccesses: 4 },
      makeRngSeq([6, 1, 1, 1]),
    );
    expect(trDiff4Crit.isCriticalFailure).toBe(true);

    const trDiff4Normal = rollTrainerSkillCheck(
      { trainer, attribute: 'strength', requiredSuccesses: 4 },
      makeRngSeq([6, 6, 1, 1]),
    );
    expect(trDiff4Normal.succeeded).toBe(false);
    expect(trDiff4Normal.isCriticalFailure).toBe(false);
  });

  it('deducts -1 Happiness and -1 Loyalty on executePokemonSwap (clamped at 0, non-mutating, with skipBondPenalty override)', () => {
    const poliwhirl = createPokemonFromSpecies(speciesMap.poliwhirl, 'standard', movesMap);
    poliwhirl.happiness = 3;
    poliwhirl.loyalty = 2;

    const pika = createPokemonFromSpecies(speciesMap.pikachu, 'standard', movesMap);
    pika.happiness = 0;
    pika.loyalty = 1;

    const swap = executePokemonSwap(
      [poliwhirl],
      poliwhirl.instanceId,
      [pika],
      pika.instanceId,
      speciesMap,
    );
    expect(swap.ok).toBe(true);
    // Cloned and updated
    expect(swap.updatedTeamA[0].speciesId).toBe('pikachu');
    expect(swap.updatedTeamA[0].happiness).toBe(0); // clamped at 0
    expect(swap.updatedTeamA[0].loyalty).toBe(0); // 1 - 1 = 0
    expect(swap.updatedTeamB[0].speciesId).toBe('poliwhirl');
    expect(swap.updatedTeamB[0].happiness).toBe(2); // 3 - 1 = 2
    expect(swap.updatedTeamB[0].loyalty).toBe(1); // 2 - 1 = 1
    // Inputs not mutated
    expect(poliwhirl.happiness).toBe(3);
    expect(poliwhirl.loyalty).toBe(2);
    expect(pika.happiness).toBe(0);
    expect(pika.loyalty).toBe(1);
    // tradeEvolutionTriggers receives the cloned Pokémon with updated bond
    const evoTrigger = swap.tradeEvolutionTriggers.find(
      (t) => t.speciesName === 'Poliwhirl',
    );
    expect(evoTrigger?.pokemon).toBe(swap.updatedTeamB[0]);
    expect(evoTrigger?.pokemon.happiness).toBe(2);
    expect(evoTrigger?.pokemon.loyalty).toBe(1);

    // Master override: skipBondPenalty preserves happiness & loyalty
    const overrideSwap = executePokemonSwap(
      [poliwhirl],
      poliwhirl.instanceId,
      [pika],
      pika.instanceId,
      speciesMap,
      { skipBondPenalty: true },
    );
    expect(overrideSwap.ok).toBe(true);
    expect(overrideSwap.updatedTeamB[0].happiness).toBe(3);
    expect(overrideSwap.updatedTeamB[0].loyalty).toBe(2);
    expect(overrideSwap.updatedTeamA[0].happiness).toBe(0);
    expect(overrideSwap.updatedTeamA[0].loyalty).toBe(1);

    // Legacy missing happiness/loyalty fields default safely to 0
    const legacyMon = {
      ...pika,
      happiness: undefined as unknown as number,
      loyalty: undefined as unknown as number,
    };
    const legacySwap = executePokemonSwap(
      [poliwhirl],
      poliwhirl.instanceId,
      [legacyMon],
      legacyMon.instanceId,
      speciesMap,
    );
    expect(legacySwap.ok).toBe(true);
    expect(legacySwap.updatedTeamA[0].happiness).toBe(0);
    expect(legacySwap.updatedTeamA[0].loyalty).toBe(0);
  });

  it('computes additive battle Training Points (PA) per Corebook 3.0 ITA p. 108', () => {
    // Rank difference vs strongest opponent (single opponent, won = +2)
    expect(
      calculateBattleTrainingPoints({
        participantRank: 'standard',
        strongestOpponentRank: 'rookie', // participant higher => +0
        opponentCount: 1,
        outcome: 'won',
      }),
    ).toBe(2);
    expect(
      calculateBattleTrainingPoints({
        participantRank: 'standard',
        strongestOpponentRank: 'standard', // equal => +1
        opponentCount: 1,
        outcome: 'won',
      }),
    ).toBe(3);
    expect(
      calculateBattleTrainingPoints({
        participantRank: 'standard',
        strongestOpponentRank: 'advanced', // 1 lower => +2
        opponentCount: 1,
        outcome: 'won',
      }),
    ).toBe(4);
    expect(
      calculateBattleTrainingPoints({
        participantRank: 'rookie',
        strongestOpponentRank: 'advanced', // 2 lower => +3
        opponentCount: 1,
        outcome: 'won',
      }),
    ).toBe(5);
    expect(
      calculateBattleTrainingPoints({
        participantRank: 'starter',
        strongestOpponentRank: 'champion', // 2+ lower => +3
        opponentCount: 1,
        outcome: 'won',
      }),
    ).toBe(5);

    // Outcome variations (equal rank = +1, single opponent = +0)
    expect(
      calculateBattleTrainingPoints({
        participantRank: 'standard',
        strongestOpponentRank: 'standard',
        opponentCount: 1,
        outcome: 'lost',
      }),
    ).toBe(2);
    expect(
      calculateBattleTrainingPoints({
        participantRank: 'standard',
        strongestOpponentRank: 'standard',
        opponentCount: 1,
        outcome: 'won_fainted_or_recalled',
      }),
    ).toBe(2);

    // Multiple opponents (+2) stacked with 2+ ranks lower (+3) and won (+2) = 7
    expect(
      calculateBattleTrainingPoints({
        participantRank: 'rookie',
        strongestOpponentRank: 'expert',
        opponentCount: 3,
        outcome: 'won',
      }),
    ).toBe(7);

    // buildBattleVictorySummary uses additive formula and falls back cleanly
    const npcSummary = buildBattleVictorySummary({
      encounterKind: 'npc',
      npcTrainer: { id: 'npc-gym', name: 'Misty', rank: 'advanced' },
      participantPokemonIds: ['p1'],
      participantRank: 'rookie',
      strongestOpponentRank: 'advanced',
      opponentCount: 2,
      outcome: 'won',
    });
    expect(npcSummary.suggestedTrainingPoints).toBe(7); // 3 (2 lower) + 2 (won) + 2 (2 opponents)

    const fallbackWildSummary = buildBattleVictorySummary({
      encounterKind: 'wild',
      participantPokemonIds: ['p1'],
    });
    expect(fallbackWildSummary.suggestedTrainingPoints).toBe(3); // 1 (equal fallback) + 2 (won fallback) + 0

    const fallbackDefeatSummary = buildBattleVictorySummary({
      encounterKind: 'wild',
      participantPokemonIds: ['p1'],
      grantVictory: false,
    });
    expect(fallbackDefeatSummary.suggestedTrainingPoints).toBe(2); // 1 (equal fallback) + 1 (lost) + 0
  });
});

describe('Corebook v3.0 Item Rules, Vitamins, Caramella Rara & Daily Timers', () => {
  const itemsMap = Object.fromEntries(
    (itemsData as ItemData[]).map((i) => [i.id, i]),
  ) as Record<string, ItemData>;

  it('verifies Corebook v3.0 prices, Iperpozione 14-unit heal, custom Poké Balls price: null, and Pregio vs Chic Ball Felicità', () => {
    // Potions & Status Cures [p. 122]
    expect(itemsMap.pozione.price).toBe(400);
    expect(itemsMap.iperpozione.healHp).toBe(14);
    expect(itemsMap['pozione-max'].price).toBe(1700);
    expect(itemsMap['ricarica-totale'].price).toBe(2000);
    expect(itemsMap.antigelo.price).toBe(250);
    expect(itemsMap.antiscottatura.price).toBe(250);
    expect(itemsMap.sveglia.price).toBe(250);
    expect(itemsMap.antiparalisi.price).toBe(200);

    // Evolution Stones [p. 129]
    expect(itemsMap.pietrafocaia.price).toBe(5000);
    expect(itemsMap.pietratuono.price).toBe(5000);
    expect(itemsMap.pietraidrica.price).toBe(5000);
    expect(itemsMap.pietrafoglia.price).toBe(3500);
    expect(itemsMap.pietrasolare.price).toBe(3500);
    expect(itemsMap.pietralunare.price).toBe(3500);
    expect(itemsMap.pietragelo.price).toBe(3500);
    expect(itemsMap.neropietra.price).toBe(10000);
    expect(itemsMap.pietrabrillo.price).toBe(10000);
    expect(itemsMap.pietralbore.price).toBe(10000);

    // Custom Poké Balls not sold in Pokémarkets [p. 102, 126]
    for (const ballId of [
      'repeat-ball',
      'premier-ball',
      'nest-ball',
      'safari-ball',
      'dynamax-ball',
    ]) {
      expect(itemsMap[ballId].price).toBeNull();
      const buyRes = buyItem(normalizeTrainer({ money: 50000 }), itemsMap[ballId], 1);
      expect(buyRes.ok).toBe(false);
    }

    // Vitamins & Caramella Rara [p. 128]
    expect(itemsMap.ferro.vitaminAttribute).toBe('defense');
    expect(itemsMap.zinco.vitaminAttribute).toBe('spDefense');
    expect(itemsMap['pp-su'].price).toBe(9800);
    expect(itemsMap['pp-su'].vitaminAttribute).toBe('will');
    expect(itemsMap['caramella-rara'].price).toBeNull();
    expect(itemsMap['caramella-rara'].isRareCandy).toBe(true);

    // Pregio Ball grants NO extra Felicità while Chic Ball grants +1 Felicità
    const wildPika = createPokemonFromSpecies(speciesMap.pikachu, 'starter', movesMap, {
      isWild: true,
    });
    const alwaysSix = () => 0.99;
    const premierCatch = attemptCapture(
      wildPika,
      speciesMap.pikachu,
      'premier-ball',
      {},
      alwaysSix,
    );
    expect(premierCatch.outcome).toBe('caught');
    expect(premierCatch.caughtPokemon?.happiness).toBe(2);

    const luxuryCatch = attemptCapture(
      wildPika,
      speciesMap.pikachu,
      'luxury-ball',
      {},
      alwaysSix,
    );
    expect(luxuryCatch.outcome).toBe('caught');
    expect(luxuryCatch.caughtPokemon?.happiness).toBe(3);
  });

  it('applies all 7 distinct Vitamins without 5-vitamin cap, maps Ferro/Zinco/PP-su/PS-Su accurately, and enforces same-type stacking with Master override', () => {
    const sp = speciesMap.bulbasaur;
    let mon = createPokemonFromSpecies(sp, 'standard', movesMap);
    const derivedBefore = calculateDerivedStats(mon, sp, 'videogame');
    const vitBefore = mon.attributes.vitality;
    const insBefore = mon.attributes.insight;
    const spentBefore = getSpentPoints(mon, sp).attributePointsSpent;

    let trainer = normalizeTrainer({
      inventory: {
        'ps-su': 2,
        proteina: 2,
        ferro: 2,
        calcio: 2,
        zinco: 2,
        carburante: 2,
        'pp-su': 2,
      },
    });

    // Apply all 7 distinct vitamins in sequence (previously blocked at 5)
    for (const vitId of [
      'ps-su',
      'proteina',
      'ferro',
      'calcio',
      'zinco',
      'carburante',
      'pp-su',
    ]) {
      const res = applyVitaminToPokemon(trainer, mon, sp, itemsMap[vitId], 'videogame');
      expect(res.ok, `Expected ${vitId} to succeed`).toBe(true);
      trainer = res.updatedTrainer;
      mon = res.updatedPokemon;
    }

    // Verify all 7 are tracked with 30-day timers
    expect(mon.activeVitamins).toHaveLength(7);
    expect(mon.activeVitamins?.every((v) => v.daysRemaining === 30)).toBe(true);

    // Ferro & Zinco & PP-su did NOT mutate vitality or insight
    expect(mon.attributes.vitality).toBe(vitBefore);
    expect(mon.attributes.insight).toBe(insBefore);
    expect(getSpentPoints(mon, sp).attributePointsSpent).toBe(spentBefore);

    // Verify derived stat gains: PS-Su +2 HP, Ferro +1 Def, Zinco +1 SpDef, PP-su +2 Will
    const derivedAfter = calculateDerivedStats(mon, sp, 'videogame');
    expect(derivedAfter.maxHp).toBe(derivedBefore.maxHp + 2);
    expect(derivedAfter.baseDefense).toBe(derivedBefore.baseDefense + 1);
    expect(derivedAfter.baseSpDefense).toBe(derivedBefore.baseSpDefense + 1);
    expect(derivedAfter.maxWill).toBe(derivedBefore.maxWill + 2);

    // Same-type stacking blocked with soft warning
    const stackBlocked = applyVitaminToPokemon(
      trainer,
      mon,
      sp,
      itemsMap.ferro,
      'videogame',
    );
    expect(stackBlocked.ok).toBe(false);
    expect(stackBlocked.warningCode).toBe('vitamin_same_type_stack');
    expect(stackBlocked.warningIt).toBeTruthy();

    // Master override bypasses same-type stacking
    const stackOverride = applyVitaminToPokemon(
      trainer,
      mon,
      sp,
      itemsMap.ferro,
      'videogame',
      { allowMasterOverride: true },
    );
    expect(stackOverride.ok).toBe(true);
    expect(stackOverride.warningCode).toBe('vitamin_same_type_stack');
    expect(
      calculateDerivedStats(stackOverride.updatedPokemon, sp, 'videogame').baseDefense,
    ).toBe(derivedBefore.baseDefense + 2);
  });

  it('allows Caramella Rara to break species/rank attribute limits once permanently, with Master override for repeat use', () => {
    const sp = speciesMap.pikachu;
    const mon = createPokemonFromSpecies(sp, 'starter', movesMap);
    const maxStr = getEffectiveAttributeMax(sp, mon.rank, 'strength');
    mon.attributes.strength = maxStr; // Already at species + rank cap
    const spentBefore = getSpentPoints(mon, sp).attributePointsSpent;

    const trainer = normalizeTrainer({
      inventory: { 'caramella-rara': 2 },
    });

    const first = applyItemToPokemon(
      trainer,
      mon,
      sp,
      itemsMap['caramella-rara'],
      'videogame',
      { targetAttribute: 'strength' },
    );
    expect(first.ok).toBe(true);
    expect(first.updatedPokemon.attributes.strength).toBe(maxStr + 1);
    expect(first.updatedPokemon.rareCandyUsedCount).toBe(1);
    expect(first.updatedPokemon.activeVitamins).toBeUndefined();
    expect(getSpentPoints(first.updatedPokemon, sp).attributePointsSpent).toBe(spentBefore);

    // Second Caramella Rara replaces prior boost by default (Corebook v3.0 p. 128)
    const secondReplaced = applyItemToPokemon(
      first.updatedTrainer,
      first.updatedPokemon,
      sp,
      itemsMap['caramella-rara'],
      'videogame',
      { targetAttribute: 'dexterity' },
    );
    expect(secondReplaced.ok).toBe(true);
    expect(secondReplaced.updatedPokemon.attributes.strength).toBe(maxStr);
    expect(secondReplaced.updatedPokemon.attributes.dexterity).toBe(
      mon.attributes.dexterity + 1,
    );
    expect(secondReplaced.updatedPokemon.rareCandyUsedCount).toBe(1);
    expect(secondReplaced.updatedPokemon.rareCandyBoosts).toEqual({
      dexterity: 1,
    });

    // Master override stacks a second Caramella Rara with soft warning
    const secondOverride = applyItemToPokemon(
      first.updatedTrainer,
      first.updatedPokemon,
      sp,
      itemsMap['caramella-rara'],
      'videogame',
      { targetAttribute: 'dexterity', allowMasterOverride: true },
    );
    expect(secondOverride.ok).toBe(true);
    expect(secondOverride.warningCode).toBe('rare_candy_limit');
    expect(secondOverride.updatedPokemon.rareCandyUsedCount).toBe(2);
    expect(secondOverride.updatedPokemon.attributes.strength).toBe(maxStr + 1);
    expect(secondOverride.updatedPokemon.attributes.dexterity).toBe(
      mon.attributes.dexterity + 1,
    );

    // Permanent: survives 30-day tick
    const tick = executeManualNewDayTick({
      trainer: first.updatedTrainer,
      team: [first.updatedPokemon],
      speciesMap,
      itemsMap,
      options: { ...DEFAULT_MANUAL_NEW_DAY_OPTIONS, days: 40, consumeRations: false },
    });
    expect(tick.team[0].attributes.strength).toBe(maxStr + 1);
  });

  it('decrements 30-day vitamin timers, expires boosts cleanly, and clears next-day heal lock in executeManualNewDayTick', () => {
    const sp = speciesMap.bulbasaur;
    let mon = createPokemonFromSpecies(sp, 'standard', movesMap);
    const derivedBase = calculateDerivedStats(mon, sp, 'videogame');
    const baseStr = mon.attributes.strength;

    let trainer = normalizeTrainer({
      inventory: { 'ps-su': 1, proteina: 1, ferro: 1, zinco: 1, 'pp-su': 1, 'pozione-max': 1 },
    });
    for (const id of ['ps-su', 'proteina', 'ferro', 'zinco', 'pp-su']) {
      const r = applyVitaminToPokemon(trainer, mon, sp, itemsMap[id], 'videogame');
      expect(r.ok).toBe(true);
      trainer = r.updatedTrainer;
      mon = r.updatedPokemon;
    }

    // Use Pozione Max to set healLockedUntilNextDay
    mon.currentHp = 2;
    const maxPot = applyItemToPokemon(trainer, mon, sp, itemsMap['pozione-max'], 'videogame');
    expect(maxPot.ok).toBe(true);
    expect(maxPot.updatedPokemon.healLockedUntilNextDay).toBe(true);

    // 0-day tick does NOT clear heal lock or decrement timers
    const tick0 = executeManualNewDayTick({
      trainer: maxPot.updatedTrainer,
      team: [maxPot.updatedPokemon],
      speciesMap,
      itemsMap,
      options: { ...DEFAULT_MANUAL_NEW_DAY_OPTIONS, days: 0, consumeRations: false },
    });
    expect(tick0.team[0].healLockedUntilNextDay).toBe(true);
    expect(tick0.team[0].activeVitamins?.[0].daysRemaining).toBe(30);

    // 10-day tick clears heal lock and reduces vitamin timers to 20 days
    const tick10 = executeManualNewDayTick({
      trainer: tick0.trainer,
      team: tick0.team,
      speciesMap,
      itemsMap,
      options: { ...DEFAULT_MANUAL_NEW_DAY_OPTIONS, days: 10, consumeRations: false },
    });
    expect(tick10.team[0].healLockedUntilNextDay).toBeUndefined();
    expect(tick10.report.healLocksClearedCount).toBe(1);
    expect(tick10.team[0].activeVitamins?.every((v) => v.daysRemaining === 20)).toBe(true);

    // 20-day tick expires all 5 active vitamins cleanly and restores base stats
    const tick30 = executeManualNewDayTick({
      trainer: tick10.trainer,
      team: tick10.team,
      speciesMap,
      itemsMap,
      options: { ...DEFAULT_MANUAL_NEW_DAY_OPTIONS, days: 20, consumeRations: false },
    });
    const afterMon = tick30.team[0];
    expect(afterMon.activeVitamins).toBeUndefined();
    expect(afterMon.vitaminHpBonus).toBeUndefined();
    expect(afterMon.vitaminDefenseBonus).toBeUndefined();
    expect(afterMon.vitaminSpDefenseBonus).toBeUndefined();
    expect(afterMon.vitaminWillBonus).toBeUndefined();
    expect(afterMon.vitaminBoosts).toBeUndefined();
    expect(afterMon.attributes.strength).toBe(baseStr);
    const derivedAfter = calculateDerivedStats(afterMon, sp, 'videogame');
    expect(derivedAfter.maxHp).toBe(derivedBase.maxHp);
    expect(derivedAfter.baseDefense).toBe(derivedBase.baseDefense);
    expect(derivedAfter.baseSpDefense).toBe(derivedBase.baseSpDefense);
    expect(derivedAfter.maxWill).toBe(derivedBase.maxWill);
    expect(tick30.report.expiredVitamins).toHaveLength(5);
    expect(tick30.report.summaryLinesIt.some((l) => l.includes('Vitamine scadute'))).toBe(true);
  });

  it('enforces 3 PS/Round battle cap, Pozione Max / Ricarica Totale / Cura Completa exemptions & lock, 2:1 Lethal healing, and fainted stabilization', () => {
    const sp = speciesMap.snorlax ?? speciesMap.bulbasaur;
    const baseMon = createPokemonFromSpecies(sp, 'ace', movesMap);
    const derived = calculateDerivedStats(baseMon, sp, 'videogame');

    // 1. 3 PS/Round battle cap for standard potions (Iperpozione 14 -> capped to 3 in battle)
    const damaged: PokemonInstance = { ...baseMon, currentHp: 1 };
    const trainer = normalizeTrainer({
      inventory: {
        iperpozione: 3,
        pozione: 4,
        superpozione: 2,
        'pozione-max': 2,
        'ricarica-totale': 2,
      },
    });
    const hyperBattle = applyItemToPokemon(
      trainer,
      damaged,
      sp,
      itemsMap.iperpozione,
      'videogame',
      { inBattle: true },
    );
    expect(hyperBattle.ok).toBe(true);
    expect(hyperBattle.updatedPokemon.currentHp).toBe(4); // 1 + 3
    expect(hyperBattle.updatedPokemon.battleHpHealedThisRound).toBe(3);
    expect(hyperBattle.warningCode).toBe('battle_heal_round_cap');

    // Second potion same round blocked by 3 PS/Round cap
    const blockedSameRound = applyItemToPokemon(
      hyperBattle.updatedTrainer,
      hyperBattle.updatedPokemon,
      sp,
      itemsMap.pozione,
      'videogame',
      { inBattle: true },
    );
    expect(blockedSameRound.ok).toBe(false);
    expect(blockedSameRound.warningCode).toBe('battle_heal_round_cap');

    // Master override bypasses 3 PS/Round cap
    const overrideBattle = applyItemToPokemon(
      trainer,
      damaged,
      sp,
      itemsMap.iperpozione,
      'videogame',
      { inBattle: true, allowMasterOverride: true },
    );
    expect(overrideBattle.ok).toBe(true);
    expect(overrideBattle.updatedPokemon.currentHp).toBe(Math.min(derived.maxHp, 1 + 14));
    expect(overrideBattle.warningCode).toBe('battle_heal_round_cap');

    // 2. Exemptions: cura-completa, pozione-max, ricarica-totale bypass 3 PS/Round cap
    const curaCompletaItem: ItemData = {
      id: 'cura-completa',
      nameIt: 'Cura Completa',
      category: 'healing',
      price: 1500,
      effectIt: 'Cura 6 PS in lotta senza limite.',
      healHp: 6,
      inBattleUsable: true,
    };
    const ccRes = applyItemToPokemon(
      normalizeTrainer({ inventory: { 'cura-completa': 1 } }),
      damaged,
      sp,
      curaCompletaItem,
      'videogame',
      { inBattle: true },
    );
    expect(ccRes.ok).toBe(true);
    expect(ccRes.updatedPokemon.currentHp).toBe(Math.min(derived.maxHp, 1 + 6));
    expect(ccRes.warningCode).toBeUndefined();

    // Pozione Max & Ricarica Totale exempt from 3 PS/Round cap AND set next-day heal lock
    const fullRestoreRes = applyItemToPokemon(
      trainer,
      { ...damaged, statuses: [{ id: 'poison', roundsElapsed: 0, treatmentSuccesses: 0 }] },
      sp,
      itemsMap['ricarica-totale'],
      'videogame',
      { inBattle: true },
    );
    expect(fullRestoreRes.ok).toBe(true);
    expect(fullRestoreRes.updatedPokemon.currentHp).toBe(derived.maxHp);
    expect(fullRestoreRes.updatedPokemon.statuses).toHaveLength(0);
    expect(fullRestoreRes.updatedPokemon.healLockedUntilNextDay).toBe(true);

    // Subsequent heal blocked by next-day heal lock until Master override
    const lockedHeal = applyItemToPokemon(
      fullRestoreRes.updatedTrainer,
      { ...fullRestoreRes.updatedPokemon, currentHp: 2 },
      sp,
      itemsMap.pozione,
      'videogame',
    );
    expect(lockedHeal.ok).toBe(false);
    expect(lockedHeal.warningCode).toBe('next_day_heal_lock');

    const lockOverride = applyItemToPokemon(
      fullRestoreRes.updatedTrainer,
      { ...fullRestoreRes.updatedPokemon, currentHp: 2 },
      sp,
      itemsMap.pozione,
      'videogame',
      { allowMasterOverride: true },
    );
    expect(lockOverride.ok).toBe(true);
    expect(lockOverride.updatedPokemon.currentHp).toBe(4);
    expect(lockOverride.warningCode).toBe('next_day_heal_lock');

    // 3. 2 potion units per 1 Lethal Damage (out of combat: Superpozione 4 units -> 1 Lethal (2u) + 2 HP)
    const lethalMon: PokemonInstance = {
      ...baseMon,
      currentHp: 3,
      lethalDamage: 1,
    };
    const lethalHeal = applyItemToPokemon(
      trainer,
      lethalMon,
      sp,
      itemsMap.superpozione,
      'videogame',
    );
    expect(lethalHeal.ok).toBe(true);
    expect(lethalHeal.updatedPokemon.lethalDamage).toBe(0);
    expect(lethalHeal.updatedPokemon.currentHp).toBe(5); // 2 units for 1 Lethal, 2 units for +2 HP

    // 4. Fainted wound stabilization at 0 PS (cures Lethal Damage without raising currentHp above 0)
    const faintedMon: PokemonInstance = {
      ...baseMon,
      currentHp: 0,
      lethalDamage: 2,
    };
    const faintedStab = applyItemToPokemon(
      trainer,
      faintedMon,
      sp,
      itemsMap.superpozione,
      'videogame',
    );
    expect(faintedStab.ok).toBe(true);
    expect(faintedStab.updatedPokemon.currentHp).toBe(0);
    expect(faintedStab.updatedPokemon.lethalDamage).toBe(0); // 4 units -> 2 Lethal cured
    expect(faintedStab.messageIt).toContain('stabilizzate');

    // Even with 0 Lethal Damage, potion stabilizes a fainted Pokémon without reviving it
    const faintedNoLethal = applyItemToPokemon(
      trainer,
      { ...baseMon, currentHp: 0, lethalDamage: 0 },
      sp,
      itemsMap.pozione,
      'videogame',
    );
    expect(faintedNoLethal.ok).toBe(true);
    expect(faintedNoLethal.updatedPokemon.currentHp).toBe(0);
  });

  it('excludes Energy Drinks from Lethal Damage curing and fainted stabilization without Master override (Corebook 3.0 p. 125)', () => {
    const sp = speciesMap.snorlax ?? speciesMap.bulbasaur;
    const baseMon = createPokemonFromSpecies(sp, 'ace', movesMap);
    const derived = calculateDerivedStats(baseMon, sp, 'videogame');

    const drinkIds = ['acqua-fresca', 'gassosa', 'limonata', 'latte-mumu'] as const;
    for (const drinkId of drinkIds) {
      const drink = itemsMap[drinkId];
      expect(drink.category).toBe('drink');

      // Conscious Pokemon with both normal HP damage and Lethal Damage:
      // restores normal PS only and leaves lethalDamage untouched.
      const hurtBoth: PokemonInstance = {
        ...baseMon,
        currentHp: 1,
        lethalDamage: 2,
      };
      const trainer = normalizeTrainer({ inventory: { [drinkId]: 3 } });
      const res = applyItemToPokemon(trainer, hurtBoth, sp, drink, 'videogame', {
        inBattle: false,
      });
      expect(res.ok).toBe(true);
      expect(res.updatedPokemon.lethalDamage).toBe(2);
      expect(res.updatedPokemon.currentHp).toBe(
        Math.min(derived.maxHp, 1 + (drink.healHp ?? 0)),
      );

      // Conscious Pokemon with ONLY Lethal Damage (full normal PS): soft warning, no consumption
      const lethalOnly: PokemonInstance = {
        ...baseMon,
        currentHp: derived.maxHp,
        lethalDamage: 2,
      };
      const lethalOnlyRes = applyItemToPokemon(
        trainer,
        lethalOnly,
        sp,
        drink,
        'videogame',
        { inBattle: false },
      );
      expect(lethalOnlyRes.ok).toBe(false);
      expect(lethalOnlyRes.warningCode).toBe('drink_cannot_cure_lethal');
      expect(lethalOnlyRes.updatedPokemon.lethalDamage).toBe(2);
      expect(getInventoryCount(lethalOnlyRes.updatedTrainer, drinkId)).toBe(3);

      // Fainted Pokemon with Lethal Damage: blocked without Master override
      const fainted: PokemonInstance = {
        ...baseMon,
        currentHp: 0,
        lethalDamage: 2,
      };
      const faintedBlocked = applyItemToPokemon(
        trainer,
        fainted,
        sp,
        drink,
        'videogame',
        { inBattle: false },
      );
      expect(faintedBlocked.ok).toBe(false);
      expect(faintedBlocked.warningCode).toBe('drink_cannot_cure_lethal');
      expect(faintedBlocked.updatedPokemon.lethalDamage).toBe(2);
      expect(faintedBlocked.updatedPokemon.lethalDamageStabilized).toBeUndefined();

      // Master override stabilizes fainted target but still NEVER cures Lethal Damage
      const faintedOverride = applyItemToPokemon(
        trainer,
        fainted,
        sp,
        drink,
        'videogame',
        { inBattle: false, allowMasterOverride: true },
      );
      expect(faintedOverride.ok).toBe(true);
      expect(faintedOverride.warningCode).toBe('drink_cannot_cure_lethal');
      expect(faintedOverride.updatedPokemon.currentHp).toBe(0);
      expect(faintedOverride.updatedPokemon.lethalDamage).toBe(2);
      expect(faintedOverride.updatedPokemon.lethalDamageStabilized).toBe(true);
    }
  });

  it('sets lethalDamageStabilized on fainted Potion stabilization, Revitalizzante, and Medicine treatment so rest and new-day ticks heal Lethal Damage', () => {
    const sp = speciesMap.snorlax ?? speciesMap.bulbasaur;
    const baseMon = createPokemonFromSpecies(sp, 'ace', movesMap);
    const derived = calculateDerivedStats(baseMon, sp, 'videogame');

    // 1. Fainted Potion stabilization with remaining Lethal Damage -> lethalDamageStabilized: true
    const faintedWith3Lethal: PokemonInstance = {
      ...baseMon,
      currentHp: 0,
      lethalDamage: 3,
    };
    const trainer = normalizeTrainer({
      inventory: { pozione: 3, revitalizzante: 2, 'cibo-pokemon': 4 },
    });
    const stabilizedPotion = applyItemToPokemon(
      trainer,
      faintedWith3Lethal,
      sp,
      itemsMap.pozione,
      'videogame',
      { inBattle: false },
    );
    expect(stabilizedPotion.ok).toBe(true);
    expect(stabilizedPotion.updatedPokemon.currentHp).toBe(0);
    expect(stabilizedPotion.updatedPokemon.lethalDamage).toBe(2); // 2 units -> -1 lethal
    expect(stabilizedPotion.updatedPokemon.lethalDamageStabilized).toBe(true);

    // Subsequent 16h camp rest heals stabilized Lethal Damage naturally (1 per 16h)
    const campRes = runCampRest(
      stabilizedPotion.updatedTrainer,
      [stabilizedPotion.updatedPokemon],
      speciesMap,
      'videogame',
      false,
      { hours: 16 },
    );
    expect(campRes.updatedTeam[0].lethalDamage).toBe(1);
    expect(campRes.updatedTeam[0].lethalDamageStabilized).toBe(true);
    expect(campRes.warningsIt).toBeUndefined();

    // Fainted Potion curing the last Lethal Damage sets lethalDamageStabilized: false
    const faintedWith1Lethal: PokemonInstance = {
      ...baseMon,
      currentHp: 0,
      lethalDamage: 1,
    };
    const clearedPotion = applyItemToPokemon(
      trainer,
      faintedWith1Lethal,
      sp,
      itemsMap.pozione,
      'videogame',
      { inBattle: false },
    );
    expect(clearedPotion.ok).toBe(true);
    expect(clearedPotion.updatedPokemon.lethalDamage).toBe(0);
    expect(clearedPotion.updatedPokemon.lethalDamageStabilized).toBe(false);

    // 2. Revitalizzante on fainted Pokemon with Lethal Damage -> lethalDamageStabilized: true
    const reviveRes = applyItemToPokemon(
      trainer,
      { ...baseMon, currentHp: 0, lethalDamage: 2 },
      sp,
      itemsMap.revitalizzante,
      'videogame',
      { inBattle: false },
    );
    expect(reviveRes.ok).toBe(true);
    expect(reviveRes.updatedPokemon.currentHp).toBe(1);
    expect(reviveRes.updatedPokemon.lethalDamage).toBe(2);
    expect(reviveRes.updatedPokemon.lethalDamageStabilized).toBe(true);

    // Subsequent manual new-day tick (1 day = 24h -> 1 lethal healed) heals stabilized Lethal Damage
    const dayTickRes = executeManualNewDayTick({
      trainer: reviveRes.updatedTrainer,
      team: [reviveRes.updatedPokemon],
      speciesMap,
      defenseMode: 'videogame',
      options: {
        days: 1,
        applyLongRest: false,
        rechargeKeyStone: false,
        advanceDaycare: false,
        advanceEggs: false,
        consumeRations: false,
        healLethalDamage: true,
        triggerPickup: false,
        triggerHoneyGather: false,
        triggerRegenerator: false,
      },
    });
    expect(dayTickRes.team[0].lethalDamage).toBe(1);
    expect(dayTickRes.report.trainerOutcome?.lethalHealedCount).toBe(1);
    expect(dayTickRes.report.warningsIt ?? []).toHaveLength(0);

    // 3. applyMedicineTreatment (mode: 'lethal') sets lethalDamageStabilized true when > 0, false when 0
    const medPartial = applyMedicineTreatment({
      mode: 'lethal',
      targetPokemon: { ...baseMon, currentHp: derived.maxHp, lethalDamage: 3 },
      targetMaxHp: derived.maxHp,
      successes: 1,
    });
    expect(medPartial.ok).toBe(true);
    expect(medPartial.updatedPokemon.lethalDamage).toBe(2);
    expect(medPartial.updatedPokemon.lethalDamageStabilized).toBe(true);

    const medFull = applyMedicineTreatment({
      mode: 'lethal',
      targetPokemon: medPartial.updatedPokemon,
      targetMaxHp: derived.maxHp,
      successes: 2,
    });
    expect(medFull.ok).toBe(true);
    expect(medFull.updatedPokemon.lethalDamage).toBe(0);
    expect(medFull.updatedPokemon.lethalDamageStabilized).toBe(false);
  });

  it('preserves backward compatibility with legacy PokemonInstance saves defining only vitaminBoosts and vitaminHpBonus', () => {
    const sp = speciesMap.pikachu;
    const base = createPokemonFromSpecies(sp, 'standard', movesMap);
    const derivedClean = calculateDerivedStats(base, sp, 'videogame');

    const legacyMon: PokemonInstance = {
      ...base,
      attributes: {
        ...base.attributes,
        strength: base.attributes.strength + 1,
      },
      vitaminBoosts: { strength: 1 },
      vitaminHpBonus: 2,
    };
    // No activeVitamins, no vitaminDefenseBonus/SpDefenseBonus/WillBonus, no healLockedUntilNextDay
    const derivedLegacy = calculateDerivedStats(legacyMon, sp, 'videogame');
    expect(derivedLegacy.maxHp).toBe(derivedClean.maxHp + 2);
    expect(derivedLegacy.baseDefense).toBe(derivedClean.baseDefense);
    expect(derivedLegacy.baseSpDefense).toBe(derivedClean.baseSpDefense);
    expect(derivedLegacy.maxWill).toBe(derivedClean.maxWill);
    expect(getSpentPoints(legacyMon, sp).attributePointsSpent).toBe(
      getSpentPoints(base, sp).attributePointsSpent,
    );

    // Daily tick on legacy Pokémon without activeVitamins leaves legacy boosts intact and does not crash
    const tick = executeManualNewDayTick({
      trainer: normalizeTrainer({}),
      team: [legacyMon],
      speciesMap,
      itemsMap,
      options: { ...DEFAULT_MANUAL_NEW_DAY_OPTIONS, days: 35, consumeRations: false },
    });
    expect(tick.team[0].vitaminBoosts).toEqual({ strength: 1 });
    expect(tick.team[0].vitaminHpBonus).toBe(2);
  });
});

describe('Corebook 3.0 Out-of-Combat & Evolution Alignment', () => {
  const items = itemsData as ItemData[];
  const itemsMap = Object.fromEntries(items.map((it) => [it.id, it])) as Record<
    string,
    ItemData
  >;

  it('runTrainingSession: retries once on first failure, runs Trainer roll with difficulty bonus, and restores +2 WP clamped to maxWill', () => {
    const pika = createPokemonFromSpecies(speciesMap.pikachu, 'rookie', movesMap);
    pika.attributes.strength = 2;
    pika.skills.athletic = 1; // 3 dice for Pokemon
    const pikaMaxWill = calculateDerivedStats(pika, speciesMap.pikachu, 'videogame').maxWill;
    pika.currentWill = pikaMaxWill - 1; // +2 clamped to maxWill (+1 actual)
    pika.trainingPoints = 4;

    const trainer = normalizeTrainer({
      name: 'Ash',
      rank: 'rookie',
      insight: 2, // maxWill = 3 + 2 = 5
      currentWill: 1, // +2 => 3
      socialAttributes: { tough: 1, cool: 1, beauty: 1, cute: 1, clever: 3 },
      skills: { empathy: 2 }, // 3 + 2 = 5 dice for Trainer
    });

    // Attempt 1 (3 dice): [1, 1, 1] -> 0 succ (< diff 2) -> auto retry
    // Attempt 2 (3 dice): [6, 6, 1] -> 2 succ (>= diff 2) -> succeeds!
    // Trainer roll (5 dice): [6, 5, 4, 1, 1] -> 3 succ + diff 2 = 5 PA
    const res = runTrainingSession(
      pika,
      'strength',
      'athletic',
      2,
      seqRng([1, 1, 1, 6, 6, 1, 6, 5, 4, 1, 1]),
      {
        species: speciesMap.pikachu,
        trainer,
        trainerAttribute: 'clever',
        trainerSkill: 'empathy',
      },
    );

    expect(res.retried).toBe(true);
    expect(res.firstRoll?.successes).toBe(0);
    expect(res.retryRoll?.successes).toBe(2);
    expect(res.succeeded).toBe(true);
    expect(res.trainerDicePool).toBe(5);
    expect(res.trainerSuccesses).toBe(3);
    expect(res.tpGained).toBe(5); // 3 trainer successes + 2 difficulty
    expect(res.updatedPokemon.trainingPoints).toBe(9);
    expect(res.updatedPokemon.currentWill).toBe(pikaMaxWill);
    expect(res.pokemonWillRecovered).toBe(1);
    expect(res.updatedTrainer?.currentWill).toBe(3);
    expect(res.trainerWillRecovered).toBe(2);
    expect(res.warningsIt).toBeUndefined();

    // Both attempts fail -> 0 PA, 0 WP recovery for both Pokémon and Trainer (Corebook 3.0 p. 109)
    const failRes = runTrainingSession(
      { ...pika, currentWill: 0 },
      'strength',
      'athletic',
      2,
      seqRng([1, 1, 1, 1, 1, 1]),
      {
        species: speciesMap.pikachu,
        trainer: { ...trainer, currentWill: 4 },
        trainerAttribute: 'clever',
        trainerSkill: 'empathy',
      },
    );
    expect(failRes.retried).toBe(true);
    expect(failRes.succeeded).toBe(false);
    expect(failRes.tpGained).toBe(0);
    expect(failRes.pokemonWillRecovered).toBe(0);
    expect(failRes.trainerWillRecovered).toBe(0);
    expect(failRes.updatedPokemon.currentWill).toBe(0);
    expect(failRes.updatedTrainer?.currentWill).toBe(4);

    // Fallback without trainer emits soft warning and keeps UI compatibility
    const fallbackRes = runTrainingSession(
      { ...pika, currentWill: 1 },
      'strength',
      'athletic',
      2,
      seqRng([6, 6, 1]),
    );
    expect(fallbackRes.succeeded).toBe(true);
    expect(fallbackRes.warningsIt?.length).toBeGreaterThan(0);
    expect(fallbackRes.updatedPokemon.currentWill).toBe(3);
  });

  it('rememberMoveWithTp & getLearnsetMoveTpCost: prices First (2/1), Second (4/2), Final (6/3), pre-evolution (5/10), and supports Master override', () => {
    // First stage (Bulbasaur at rookie): rookie move 'growth' = 2 PA, starter move 'tackle' = 1 PA
    const bulba = createPokemonFromSpecies(speciesMap.bulbasaur, 'rookie', movesMap);
    bulba.knownMoveIds = [];
    bulba.trainingPoints = 20;

    expect(getLearnsetMoveTpCost(bulba, speciesMap.bulbasaur, 'growth').tpCost).toBe(2);
    expect(getLearnsetMoveTpCost(bulba, speciesMap.bulbasaur, 'tackle').tpCost).toBe(1);

    const rFirstCur = rememberMoveWithTp(bulba, speciesMap.bulbasaur, 'growth');
    expect(rFirstCur.ok).toBe(true);
    expect(rFirstCur.tpCost).toBe(2);
    expect(rFirstCur.updatedPokemon.trainingPoints).toBe(18);

    const rFirstPrev = rememberMoveWithTp(rFirstCur.updatedPokemon, speciesMap.bulbasaur, 'tackle');
    expect(rFirstPrev.ok).toBe(true);
    expect(rFirstPrev.tpCost).toBe(1);
    expect(rFirstPrev.updatedPokemon.trainingPoints).toBe(17);

    // Second stage (Ivysaur at rookie): rookie move 'growth' = 4 PA, starter move 'tackle' = 2 PA
    const ivy = createPokemonFromSpecies(speciesMap.ivysaur, 'rookie', movesMap);
    ivy.knownMoveIds = [];
    ivy.trainingPoints = 20;
    expect(getLearnsetMoveTpCost(ivy, speciesMap.ivysaur, 'growth').tpCost).toBe(4);
    expect(getLearnsetMoveTpCost(ivy, speciesMap.ivysaur, 'tackle').tpCost).toBe(2);

    const rSecondCur = rememberMoveWithTp(ivy, speciesMap.ivysaur, 'growth');
    expect(rSecondCur.ok).toBe(true);
    expect(rSecondCur.tpCost).toBe(4);
    expect(rSecondCur.updatedPokemon.trainingPoints).toBe(16);

    const rSecondPrev = rememberMoveWithTp(rSecondCur.updatedPokemon, speciesMap.ivysaur, 'tackle');
    expect(rSecondPrev.ok).toBe(true);
    expect(rSecondPrev.tpCost).toBe(2);
    expect(rSecondPrev.updatedPokemon.trainingPoints).toBe(14);

    // Pre-evolution 1 stage back (Ivysaur learning Bulbasaur's rookie 'leech-seed' = 5 PA)
    const rPreEvo1 = rememberMoveWithTp(rSecondPrev.updatedPokemon, speciesMap.ivysaur, 'leech-seed', {
      preEvolutionSpecies: [speciesMap.bulbasaur],
    });
    expect(rPreEvo1.ok).toBe(true);
    expect(rPreEvo1.tpCost).toBe(5);
    expect(rPreEvo1.updatedPokemon.trainingPoints).toBe(9);

    // Final stage (Venusaur at rookie): rookie move 'growth' = 6 PA, starter move 'tackle' = 3 PA
    const venu = createPokemonFromSpecies(speciesMap.venusaur, 'rookie', movesMap);
    venu.knownMoveIds = [];
    venu.trainingPoints = 25;
    expect(getLearnsetMoveTpCost(venu, speciesMap.venusaur, 'growth').tpCost).toBe(6);
    expect(getLearnsetMoveTpCost(venu, speciesMap.venusaur, 'tackle').tpCost).toBe(3);

    const rFinalCur = rememberMoveWithTp(venu, speciesMap.venusaur, 'growth');
    expect(rFinalCur.ok).toBe(true);
    expect(rFinalCur.tpCost).toBe(6);
    expect(rFinalCur.updatedPokemon.trainingPoints).toBe(19);

    const rFinalPrev = rememberMoveWithTp(rFinalCur.updatedPokemon, speciesMap.venusaur, 'tackle');
    expect(rFinalPrev.ok).toBe(true);
    expect(rFinalPrev.tpCost).toBe(3);
    expect(rFinalPrev.updatedPokemon.trainingPoints).toBe(16);

    // Pre-evolution 2 stages back (Venusaur learning Bulbasaur's rookie 'leech-seed' = 10 PA)
    const rPreEvo2 = rememberMoveWithTp(rFinalPrev.updatedPokemon, speciesMap.venusaur, 'leech-seed', {
      preEvolutionSpecies: [speciesMap.bulbasaur],
    });
    expect(rPreEvo2.ok).toBe(true);
    expect(rPreEvo2.tpCost).toBe(10);
    expect(rPreEvo2.updatedPokemon.trainingPoints).toBe(6);

    // Master override bypasses PA limit with soft warning
    const rOverride = rememberMoveWithTp(
      { ...venu, trainingPoints: 1 },
      speciesMap.venusaur,
      'growth',
      { masterOverride: true },
    );
    expect(rOverride.ok).toBe(true);
    expect(rOverride.updatedPokemon.knownMoveIds).toContain('growth');
    expect(rOverride.warningsIt?.length).toBeGreaterThan(0);
  });

  it('findPreEvolutionSpecies: resolves 1-stage and 2-stage pre-evolutions ordered closest ancestor first and integrates with learnset PA costs', () => {
    const pokedex = pokedexData as PokemonSpecies[];

    // First-stage species have no pre-evolutions
    expect(findPreEvolutionSpecies(speciesMap.bulbasaur, pokedex)).toEqual([]);

    // Second-stage species resolves 1-stage pre-evolution
    const ivyPre = findPreEvolutionSpecies(speciesMap.ivysaur, pokedex);
    expect(ivyPre.map((sp) => sp.id)).toEqual(['bulbasaur']);

    // Final-stage 3-stage line resolves Second-stage before First-stage
    const venuPre = findPreEvolutionSpecies(speciesMap.venusaur, pokedex);
    expect(venuPre.map((sp) => sp.id)).toEqual(['ivysaur', 'bulbasaur']);

    // Final-stage 2-stage line resolves its First-stage pre-evolution
    const raticatePre = findPreEvolutionSpecies(speciesMap.raticate, pokedex);
    expect(raticatePre.map((sp) => sp.id)).toEqual(['rattata']);

    // Cross-gen chains resolve 1-stage and 2-stage pre-evolutions
    const raichuPre = findPreEvolutionSpecies(speciesMap.raichu, pokedex);
    expect(raichuPre.map((sp) => sp.id)).toEqual(['pikachu', 'pichu']);

    const crobatPre = findPreEvolutionSpecies(speciesMap.crobat, pokedex);
    expect(crobatPre.map((sp) => sp.id)).toEqual(['golbat', 'zubat']);

    const vaporeonPre = findPreEvolutionSpecies(speciesMap.vaporeon, pokedex);
    expect(vaporeonPre.map((sp) => sp.id)).toEqual(['eevee']);

    // End-to-end: Ivysaur & Venusaur pricing using findPreEvolutionSpecies output
    const ivy = createPokemonFromSpecies(speciesMap.ivysaur, 'rookie', movesMap);
    ivy.knownMoveIds = [];
    ivy.trainingPoints = 10;
    const ivyCost = getLearnsetMoveTpCost(ivy, speciesMap.ivysaur, 'leech-seed', {
      preEvolutionSpecies: ivyPre,
    });
    expect(ivyCost.source).toBe('pre-evolution-1');
    expect(ivyCost.tpCost).toBe(5);

    const venu = createPokemonFromSpecies(speciesMap.venusaur, 'rookie', movesMap);
    venu.knownMoveIds = [];
    venu.trainingPoints = 15;
    const venuCost = getLearnsetMoveTpCost(venu, speciesMap.venusaur, 'leech-seed', {
      preEvolutionSpecies: venuPre,
    });
    expect(venuCost.source).toBe('pre-evolution-2');
    expect(venuCost.tpCost).toBe(10);

    const remVenu = rememberMoveWithTp(venu, speciesMap.venusaur, 'leech-seed', {
      preEvolutionSpecies: venuPre,
    });
    expect(remVenu.ok).toBe(true);
    expect(remVenu.tpCost).toBe(10);
    expect(remVenu.updatedPokemon.trainingPoints).toBe(5);
    expect(remVenu.updatedPokemon.knownMoveIds).toContain('leech-seed');
  });

  it('getLearnsetMoveTpCost: prices pre-evolution moves by current evolutiveStage (Final=10 PA, Second=5 PA) per Corebook 3.0 p. 114', () => {
    const pokedex = pokedexData as PokemonSpecies[];
    const venuPre = findPreEvolutionSpecies(speciesMap.venusaur, pokedex);
    const ivyPre = findPreEvolutionSpecies(speciesMap.ivysaur, pokedex);

    // Final-stage (Venusaur) learning a move from its immediate Second-stage pre-evolution (Ivysaur: 'fogliamagica' at advanced) -> 10 PA, source 'pre-evolution-1'
    const venu = createPokemonFromSpecies(speciesMap.venusaur, 'advanced', movesMap);
    venu.knownMoveIds = [];
    venu.trainingPoints = 15;
    const venuImmediatePreCost = getLearnsetMoveTpCost(
      venu,
      speciesMap.venusaur,
      'fogliamagica',
      { preEvolutionSpecies: venuPre },
    );
    expect(venuImmediatePreCost.source).toBe('pre-evolution-1');
    expect(venuImmediatePreCost.tpCost).toBe(10);

    const remVenuImmediate = rememberMoveWithTp(
      venu,
      speciesMap.venusaur,
      'fogliamagica',
      { preEvolutionSpecies: venuPre },
    );
    expect(remVenuImmediate.ok).toBe(true);
    expect(remVenuImmediate.tpCost).toBe(10);
    expect(remVenuImmediate.updatedPokemon.trainingPoints).toBe(5);

    // Final-stage (Venusaur) with explicit preEvolutionStagesBack: 1 -> 10 PA, source 'pre-evolution-1'
    const venuExplicit1 = getLearnsetMoveTpCost(
      venu,
      speciesMap.venusaur,
      'fogliamagica',
      { preEvolutionStagesBack: 1 },
    );
    expect(venuExplicit1.source).toBe('pre-evolution-1');
    expect(venuExplicit1.tpCost).toBe(10);

    // Intermediate-stage (Ivysaur) learning a pre-evolution move -> 5 PA, source 'pre-evolution-1'
    const ivy = createPokemonFromSpecies(speciesMap.ivysaur, 'rookie', movesMap);
    ivy.knownMoveIds = [];
    const ivyPreCost = getLearnsetMoveTpCost(ivy, speciesMap.ivysaur, 'leech-seed', {
      preEvolutionSpecies: ivyPre,
    });
    expect(ivyPreCost.source).toBe('pre-evolution-1');
    expect(ivyPreCost.tpCost).toBe(5);

    const ivyExplicit1 = getLearnsetMoveTpCost(ivy, speciesMap.ivysaur, 'leech-seed', {
      preEvolutionStagesBack: 1,
    });
    expect(ivyExplicit1.source).toBe('pre-evolution-1');
    expect(ivyExplicit1.tpCost).toBe(5);
  });

  it('runTrainingSession: refuses training under Extreme Disobedience unless masterOverride is enabled (Corebook 3.0 pp. 109-110)', () => {
    const highMon = createPokemonFromSpecies(speciesMap.pikachu, 'standard', movesMap);
    highMon.attributes.strength = 3;
    highMon.skills.athletic = 2; // 5 d6
    highMon.trainingPoints = 7;
    highMon.happiness = 2;
    highMon.loyalty = 1;
    highMon.currentWill = 1;

    const starterTrainer = normalizeTrainer({
      name: 'Red',
      rank: 'starter', // +2 rank gap vs standard -> Extreme Disobedience ('high')
      insight: 2, // maxWill = 5
      currentWill: 1,
      socialAttributes: { tough: 1, cool: 1, beauty: 1, cute: 1, clever: 3 },
      skills: { empathy: 2 }, // 5 dice
    });

    let rngCalls = 0;
    const countingRng = () => {
      rngCalls += 1;
      return 0.99;
    };

    // Derived Extreme Disobedience -> refuses training without rolling or granting any rewards
    const refusedRes = runTrainingSession(
      highMon,
      'strength',
      'athletic',
      2,
      countingRng,
      {
        species: speciesMap.pikachu,
        trainer: starterTrainer,
        trainerAttribute: 'clever',
        trainerSkill: 'empathy',
      },
    );
    expect(rngCalls).toBe(0);
    expect(refusedRes.disobedienceLevel).toBe('high');
    expect(refusedRes.succeeded).toBe(false);
    expect(refusedRes.retried).toBe(false);
    expect(refusedRes.roll).toEqual({ dice: [], successes: 0, diceCount: 0 });
    expect(refusedRes.netSuccesses).toBe(0);
    expect(refusedRes.tpGained).toBe(0);
    expect(refusedRes.happinessDelta).toBe(0);
    expect(refusedRes.loyaltyDelta).toBe(0);
    expect(refusedRes.pokemonWillRecovered).toBe(0);
    expect(refusedRes.trainerWillRecovered).toBe(0);
    expect(refusedRes.updatedPokemon.trainingPoints).toBe(7);
    expect(refusedRes.updatedPokemon.happiness).toBe(2);
    expect(refusedRes.updatedPokemon.loyalty).toBe(1);
    expect(refusedRes.updatedPokemon.currentWill).toBe(1);
    expect(refusedRes.updatedTrainer?.currentWill).toBe(1);
    expect(refusedRes.warningsIt?.length).toBeGreaterThan(0);
    expect(refusedRes.warningsIt?.[0]).toContain('Disobbedienza Estrema');
    expect(refusedRes.summaryText).toContain('rifiutato');

    // Explicit disobedienceLevel: 'high' without trainer -> still refuses cleanly
    const explicitRefused = runTrainingSession(
      highMon,
      'strength',
      'athletic',
      2,
      countingRng,
      { disobedienceLevel: 'high' },
    );
    expect(rngCalls).toBe(0);
    expect(explicitRefused.succeeded).toBe(false);
    expect(explicitRefused.tpGained).toBe(0);
    expect(explicitRefused.pokemonWillRecovered).toBe(0);
    expect(explicitRefused.trainerWillRecovered).toBeUndefined();
    expect(explicitRefused.updatedTrainer).toBeUndefined();
    expect(explicitRefused.warningsIt?.length).toBeGreaterThan(0);

    // masterOverride: true under Extreme Disobedience -> executes normal training flow and emits soft warning
    const overrideRes = runTrainingSession(
      highMon,
      'strength',
      'athletic',
      2,
      seqRng([6, 6, 6, 1, 1, 6, 5, 4, 1, 1]),
      {
        species: speciesMap.pikachu,
        trainer: starterTrainer,
        trainerAttribute: 'clever',
        trainerSkill: 'empathy',
        masterOverride: true,
      },
    );
    expect(overrideRes.disobedienceLevel).toBe('high');
    expect(overrideRes.succeeded).toBe(true);
    expect(overrideRes.retried).toBe(false);
    expect(overrideRes.trainerSuccesses).toBe(3);
    expect(overrideRes.tpGained).toBe(5); // 3 trainer successes + 2 difficulty
    expect(overrideRes.happinessDelta).toBe(0);
    expect(overrideRes.pokemonWillRecovered).toBe(2);
    expect(overrideRes.trainerWillRecovered).toBe(2);
    expect(overrideRes.updatedPokemon.trainingPoints).toBe(12);
    expect(overrideRes.updatedPokemon.happiness).toBe(2);
    expect(overrideRes.updatedPokemon.currentWill).toBe(3);
    expect(overrideRes.updatedTrainer?.currentWill).toBe(3);
    expect(overrideRes.warningsIt?.some((w) => w.includes('Override Master'))).toBe(true);
  });

  it('applyTmItemToPokemon: charges 5 PA, preserves reusable MTs (mt-protezione), consumes single-use DTs (mt-forbice-x), and supports Master override', () => {
    const scyther = createPokemonFromSpecies(speciesMap.bulbasaur, 'rookie', movesMap);
    scyther.knownMoveIds = ['tackle'];
    scyther.trainingPoints = 4;

    const trainer = normalizeTrainer({
      inventory: { 'mt-protezione': 1, 'mt-forbice-x': 1 },
    });

    // 4 PA < 5 PA -> rejected by default
    const failTp = applyTmItemToPokemon(trainer, scyther, itemsMap['mt-protezione']);
    expect(failTp.ok).toBe(false);
    expect(failTp.errorIt).toContain('5 PA');

    // 10 PA -> reusable MT charges 5 PA and stays in inventory
    const mtRes = applyTmItemToPokemon(
      trainer,
      { ...scyther, trainingPoints: 10 },
      itemsMap['mt-protezione'],
    );
    expect(mtRes.ok).toBe(true);
    expect(mtRes.tpSpent).toBe(5);
    expect(mtRes.itemConsumed).toBe(false);
    expect(mtRes.updatedPokemon.trainingPoints).toBe(5);
    expect(mtRes.updatedPokemon.knownMoveIds).toContain('protect');
    expect(getInventoryCount(mtRes.updatedTrainer, 'mt-protezione')).toBe(1);

    // Single-use DT (mt-forbice-x) charges 5 PA and is consumed from inventory
    const dtRes = applyTmItemToPokemon(
      mtRes.updatedTrainer,
      mtRes.updatedPokemon,
      itemsMap['mt-forbice-x'],
    );
    expect(dtRes.ok).toBe(true);
    expect(dtRes.tpSpent).toBe(5);
    expect(dtRes.itemConsumed).toBe(true);
    expect(dtRes.updatedPokemon.trainingPoints).toBe(0);
    expect(dtRes.updatedPokemon.knownMoveIds).toContain('forbice-x');
    expect(getInventoryCount(dtRes.updatedTrainer, 'mt-forbice-x')).toBe(0);

    // Master override waives 5 PA with soft warning
    const overrideRes = applyTmItemToPokemon(
      trainer,
      { ...scyther, trainingPoints: 0 },
      itemsMap['mt-protezione'],
      { masterOverride: true },
    );
    expect(overrideRes.ok).toBe(true);
    expect(overrideRes.tpSpent).toBe(0);
    expect(overrideRes.warningsIt?.length).toBeGreaterThan(0);
    expect(getInventoryCount(overrideRes.updatedTrainer, 'mt-protezione')).toBe(1);
  });

  it('runDaycareStay: deducts 1 Loyalty per 5 full days (4->0, 5->-1, 10->-2, 15->-3)', () => {
    const mon = createPokemonFromSpecies(speciesMap.pikachu, 'rookie', movesMap);
    mon.loyalty = 4;

    expect(runDaycareStay(mon, 4, () => 0.5).loyaltyDelta).toBe(0);
    expect(runDaycareStay(mon, 5, () => 0.5).loyaltyDelta).toBe(-1);
    expect(runDaycareStay(mon, 10, () => 0.5).loyaltyDelta).toBe(-2);
    expect(runDaycareStay(mon, 15, () => 0.5).loyaltyDelta).toBe(-3);

    // Clamped to 0 when starting Loyalty is low
    const lowLoyal = runDaycareStay({ ...mon, loyalty: 2 }, 15, () => 0.5);
    expect(lowLoyal.updatedPokemon.loyalty).toBe(0);
    expect(lowLoyal.loyaltyDelta).toBe(-2);
  });

  it('runDaycareStay & executeManualNewDayTick: tracks cumulative Daycare stay days, resets on exit/withdraw, and guards invalid days', () => {
    const trainer = normalizeTrainer({ name: 'Misty', inventory: {} });
    const baseMon = createPokemonFromSpecies(speciesMap.pikachu, 'rookie', movesMap, {
      nickname: 'DaycarePika',
    });
    const startMon: PokemonInstance = {
      ...baseMon,
      happiness: 2,
      loyalty: 4,
    };

    // Invalid days (0, negative, NaN) return the input Pokemon unchanged
    for (const badDays of [0, -3, Number.NaN]) {
      const invalidRes = runDaycareStay(startMon, badDays, () => 0.5);
      expect(invalidRes.days).toBe(0);
      expect(invalidRes.updatedPokemon).toBe(startMon);
    }

    const baseTickOptions = {
      days: 1,
      applyLongRest: false,
      healLethalDamage: false,
      advanceEggs: false,
      triggerPickup: false,
      triggerHoneyGather: false,
      advanceDaycare: true,
      consumeRations: false,
      rechargeKeyStone: false,
      triggerRegenerator: false,
    };

    // 5 consecutive 1-day advances: total -1 Loyalty and +1 Happiness
    let currentTeam: PokemonInstance[] = [startMon];
    let currentTrainer = trainer;
    for (let day = 1; day <= 5; day++) {
      const res = executeManualNewDayTick({
        trainer: currentTrainer,
        team: currentTeam,
        pcBox: [],
        speciesMap,
        daycareIds: [startMon.instanceId],
        options: baseTickOptions,
        rng: () => 0.5,
      });
      currentTrainer = res.trainer;
      currentTeam = res.team;
      expect(currentTeam[0].daycareStayDays).toBe(day);
      expect(currentTeam[0].happiness).toBe(3); // +1 once on day 1 only
      expect(currentTeam[0].loyalty).toBe(day < 5 ? 4 : 3);
    }

    // 5 more consecutive 1-day advances (10 cumulative days): total -2 Loyalty, still +1 Happiness
    for (let day = 6; day <= 10; day++) {
      const res = executeManualNewDayTick({
        trainer: currentTrainer,
        team: currentTeam,
        pcBox: [],
        speciesMap,
        daycareIds: [startMon.instanceId],
        options: baseTickOptions,
        rng: () => 0.5,
      });
      currentTrainer = res.trainer;
      currentTeam = res.team;
      expect(currentTeam[0].daycareStayDays).toBe(day);
      expect(currentTeam[0].happiness).toBe(3);
      expect(currentTeam[0].loyalty).toBe(day < 10 ? 3 : 2);
    }

    // advanceDaycare: false preserves daycareStayDays untouched
    const pausedRes = executeManualNewDayTick({
      trainer: currentTrainer,
      team: currentTeam,
      pcBox: [],
      speciesMap,
      daycareIds: [],
      options: { ...baseTickOptions, advanceDaycare: false },
      rng: () => 0.5,
    });
    expect(pausedRes.team[0].daycareStayDays).toBe(10);

    // Daycare exit reset: when outside daycareIds and advanceDaycare is true, daycareStayDays is deleted (never undefined)
    const exitRes = executeManualNewDayTick({
      trainer: currentTrainer,
      team: currentTeam,
      pcBox: [],
      speciesMap,
      daycareIds: [],
      options: baseTickOptions,
      rng: () => 0.5,
    });
    expect('daycareStayDays' in exitRes.team[0]).toBe(false);
    expect(exitRes.team[0].daycareStayDays).toBeUndefined();

    // Withdrawal reset via runDaycareStay({ resetAfterWithdraw: true }) deletes daycareStayDays so next stay starts at 0
    const stayed3 = runDaycareStay(
      { ...startMon, happiness: 2, loyalty: 4 },
      3,
      () => 0.5,
    );
    expect(stayed3.updatedPokemon.daycareStayDays).toBe(3);
    expect(stayed3.happinessDelta).toBe(1);
    expect(stayed3.loyaltyDelta).toBe(0);

    const withdrawn = runDaycareStay(
      stayed3.updatedPokemon,
      2,
      () => 0.5,
      { resetAfterWithdraw: true },
    );
    expect(withdrawn.loyaltyDelta).toBe(-1); // 3 + 2 = 5 cumulative days
    expect(withdrawn.happinessDelta).toBe(0);
    expect('daycareStayDays' in withdrawn.updatedPokemon).toBe(false);

    // Future stay starts fresh at 0 days (+1 Happiness again, 0 Loyalty loss for 1 day)
    const freshStay = runDaycareStay(withdrawn.updatedPokemon, 1, () => 0.5);
    expect(freshStay.updatedPokemon.daycareStayDays).toBe(1);
    expect(freshStay.happinessDelta).toBe(1);
    expect(freshStay.loyaltyDelta).toBe(0);
  });

  it('runCampRest & executeManualNewDayTick: 1 HP/8h, stabilized Lethal 1/16h, unstabilized warning, multi-day WP, 0 Happiness from cibo-pokemon', () => {
    const trainer = normalizeTrainer({
      name: 'Brock',
      currentHp: 1,
      currentWill: 1,
      statuses: [{ id: 'poison', roundsElapsed: 1, treatmentSuccesses: 0 }],
      inventory: { 'cibo-pokemon': 6 },
    });
    const trDerived = calculateTrainerDerivedStats(trainer, 'videogame');

    const stabilizedMon = createPokemonFromSpecies(speciesMap.bulbasaur, 'rookie', movesMap, {
      instanceId: 'stab-1',
    });
    stabilizedMon.currentHp = 1;
    stabilizedMon.currentWill = 1;
    stabilizedMon.lethalDamage = 3;
    stabilizedMon.lethalDamageStabilized = true;
    stabilizedMon.happiness = 2;
    stabilizedMon.statuses = [{ id: 'burn1', roundsElapsed: 1, treatmentSuccesses: 0 }];

    const unstabilizedMon = createPokemonFromSpecies(speciesMap.pikachu, 'rookie', movesMap, {
      instanceId: 'unstab-1',
    });
    unstabilizedMon.currentHp = 1;
    unstabilizedMon.currentWill = 1;
    unstabilizedMon.lethalDamage = 2;
    unstabilizedMon.lethalDamageStabilized = false;
    unstabilizedMon.happiness = 2;

    // 8h camp rest: +1 HP, 0 lethal healed, WP unchanged, statuses intact, 0 Happiness bonus, warning on unstabilized
    const camp8h = runCampRest(
      trainer,
      [stabilizedMon, unstabilizedMon],
      speciesMap,
      'videogame',
      true,
    );
    expect(camp8h.updatedTrainer.currentHp).toBe(2);
    expect(camp8h.updatedTrainer.currentWill).toBe(1);
    expect(camp8h.updatedTrainer.statuses).toHaveLength(1);
    expect(camp8h.updatedTeam[0].currentHp).toBe(2);
    expect(camp8h.updatedTeam[0].currentWill).toBe(1);
    expect(camp8h.updatedTeam[0].lethalDamage).toBe(3); // 8h < 16h
    expect(camp8h.updatedTeam[0].statuses).toHaveLength(1);
    expect(camp8h.updatedTeam[0].happiness).toBe(2); // 0 Happiness from dried cibo-pokemon
    expect(camp8h.updatedTeam[1].lethalDamage).toBe(2);
    expect(camp8h.warningsIt?.some((w) => w.includes('non stabilizzati'))).toBe(true);

    // 16h camp rest: +2 HP, stabilized heals 1 Lethal, unstabilized stays 2
    const camp16h = runCampRest(
      trainer,
      [stabilizedMon, unstabilizedMon],
      speciesMap,
      'videogame',
      false,
      { hours: 16 },
    );
    expect(camp16h.updatedTeam[0].currentHp).toBe(3);
    expect(camp16h.updatedTeam[0].lethalDamage).toBe(2);
    expect(camp16h.updatedTeam[1].lethalDamage).toBe(2);

    // executeManualNewDayTick (1 day = 24h): +3 HP, 1 stabilized lethal healed, WP NOT restored
    const tick1d = executeManualNewDayTick({
      trainer,
      team: [stabilizedMon, unstabilizedMon],
      speciesMap,
      options: {
        ...DEFAULT_MANUAL_NEW_DAY_OPTIONS,
        days: 1,
        triggerHoneyGather: false,
        triggerRegenerator: false,
        triggerPickup: false,
        advanceDaycare: false,
        advanceEggs: false,
      },
    });
    expect(tick1d.trainer.currentHp).toBe(4);
    expect(tick1d.trainer.currentWill).toBe(1); // 1 day is not multi-day rest
    expect(tick1d.team[0].currentHp).toBe(4);
    expect(tick1d.team[0].currentWill).toBe(1);
    expect(tick1d.team[0].lethalDamage).toBe(2); // floor(24/16) = 1
    expect(tick1d.team[1].lethalDamage).toBe(2);
    expect(tick1d.report.warningsIt.some((w) => w.includes('non stabilizzati'))).toBe(true);

    // executeManualNewDayTick (2 days = 48h): multi-day rest restores WP, heals floor(48/16)=3 stabilized lethal
    const tick2d = executeManualNewDayTick({
      trainer,
      team: [stabilizedMon, unstabilizedMon],
      speciesMap,
      options: {
        ...DEFAULT_MANUAL_NEW_DAY_OPTIONS,
        days: 2,
        triggerHoneyGather: false,
        triggerRegenerator: false,
        triggerPickup: false,
        advanceDaycare: false,
        advanceEggs: false,
      },
    });
    const stabMaxWill = calculateDerivedStats(stabilizedMon, speciesMap.bulbasaur, 'videogame').maxWill;
    expect(tick2d.trainer.currentWill).toBe(trDerived.maxWill);
    expect(tick2d.team[0].currentWill).toBe(stabMaxWill);
    expect(tick2d.team[0].lethalDamage).toBe(0);
    expect(tick2d.team[1].lethalDamage).toBe(2);
  });

  it('getEvolutionReadiness: rejects rank-only and victory-only by default and enforces 10/30/50 PA thresholds', () => {
    // Fast (10 PA): Caterpie
    const caterpie = createPokemonFromSpecies(speciesMap.caterpie, 'starter', movesMap);
    expect(
      getEvolutionReadiness({ ...caterpie, rank: 'expert', trainingPoints: 9 }, speciesMap.caterpie, pokedex, undefined, { victories: 10 }).isReady,
    ).toBe(false);
    expect(
      getEvolutionReadiness({ ...caterpie, trainingPoints: 10 }, speciesMap.caterpie, pokedex).isReady,
    ).toBe(true);

    // Medium (30 PA): Bulbasaur
    const bulba = createPokemonFromSpecies(speciesMap.bulbasaur, 'rookie', movesMap);
    expect(
      getEvolutionReadiness({ ...bulba, rank: 'master', trainingPoints: 29 }, speciesMap.bulbasaur, pokedex, undefined, { victories: 10 }).isReady,
    ).toBe(false);
    expect(
      getEvolutionReadiness({ ...bulba, trainingPoints: 30 }, speciesMap.bulbasaur, pokedex).isReady,
    ).toBe(true);

    // Slow (50 PA): Dratini
    const dratini = createPokemonFromSpecies(speciesMap.dratini, 'rookie', movesMap);
    expect(
      getEvolutionReadiness({ ...dratini, rank: 'champion', trainingPoints: 49 }, speciesMap.dratini, pokedex, undefined, { victories: 20 }).isReady,
    ).toBe(false);
    expect(
      getEvolutionReadiness({ ...dratini, trainingPoints: 50 }, speciesMap.dratini, pokedex).isReady,
    ).toBe(true);

    // Master override & allowLegacyTriggers emit soft warnings
    const masterReady = getEvolutionReadiness(
      { ...dratini, trainingPoints: 0 },
      speciesMap.dratini,
      pokedex,
      undefined,
      { masterOverride: true },
    );
    expect(masterReady.isReady).toBe(true);
    expect(masterReady.warningsIt?.length).toBeGreaterThan(0);

    const legacyVictory = getEvolutionReadiness(
      { ...dratini, trainingPoints: 0 },
      speciesMap.dratini,
      pokedex,
      undefined,
      { victories: 5, allowLegacyTriggers: true },
    );
    expect(legacyVictory.isReady).toBe(true);
    expect(legacyVictory.warningsIt?.length).toBeGreaterThan(0);
  });
});

describe('Pure Capture & Throw Orchestrators (Corebook v3.0 ITA)', () => {
  it('PROBLEMA_DI_STATO_IDS excludes volatile conditions and grants +1 only for the 8 Status Ailments', () => {
    const pidgey = createPokemonFromSpecies(
      speciesMap.pidgey,
      'standard',
      movesMap,
      { isWild: true },
    );

    // Volatile-only conditions (confusion, infatuation, disabled) grant 0 statusBonus
    pidgey.statuses = [
      { id: 'confusion', roundsElapsed: 0, treatmentSuccesses: 0 },
      { id: 'infatuation', roundsElapsed: 0, treatmentSuccesses: 0 },
      { id: 'disabled', roundsElapsed: 0, treatmentSuccesses: 0 },
    ];
    const volatileOnly = calculateCaptureParameters(
      pidgey,
      speciesMap.pidgey,
      'poke-ball',
    );
    expect(volatileOnly.statusBonus).toBe(0);
    expect(volatileOnly.bonusSuccesses).toBe(0);

    // Each of the 8 Corebook v3.0 Status Ailments grants +1
    const validAilments = [
      'burn1',
      'burn2',
      'burn3',
      'paralysis',
      'poison',
      'badlyPoisoned',
      'sleep',
      'frozen',
    ] as const;
    expect(PROBLEMA_DI_STATO_IDS.size).toBe(8);
    for (const id of validAilments) {
      expect(PROBLEMA_DI_STATO_IDS.has(id)).toBe(true);
      pidgey.statuses = [{ id, roundsElapsed: 0, treatmentSuccesses: 0 }];
      const res = calculateCaptureParameters(
        pidgey,
        speciesMap.pidgey,
        'poke-ball',
      );
      expect(res.statusBonus).toBe(1);
    }

    // Mixed valid + volatile counts only the valid ailments
    pidgey.statuses = [
      { id: 'paralysis', roundsElapsed: 0, treatmentSuccesses: 0 },
      { id: 'burn2', roundsElapsed: 0, treatmentSuccesses: 0 },
      { id: 'infatuation', roundsElapsed: 0, treatmentSuccesses: 0 },
      { id: 'disabled', roundsElapsed: 0, treatmentSuccesses: 0 },
      { id: 'confusion', roundsElapsed: 0, treatmentSuccesses: 0 },
    ];
    const mixed = calculateCaptureParameters(
      pidgey,
      speciesMap.pidgey,
      'poke-ball',
    );
    expect(mixed.statusBonus).toBe(2);
  });

  it('rollTrainerCaptureThrow applies rank bonus dice, Paralysis -2 Dex (Strength fallback), Pain Penalty, and Confusion via rollTrainerSkillCheck', () => {
    // Master rank (+2 bonus dice) and Champion rank (+2 bonus dice)
    const masterTrainer = normalizeTrainer({
      name: 'Red',
      rank: 'master',
      dexterity: 4,
      strength: 2,
      vitality: 3,
      throwSkill: 3,
      skills: { throw: 3 },
    });
    // Pool = 4 (Dex) + 3 (Lancio) + 2 (Master) = 9 d6
    const masterRes = rollTrainerCaptureThrow(
      masterTrainer,
      seqRng([6, 6, 5, 4, 1, 1, 1, 1, 1]),
    );
    expect(masterRes.attribute).toBe('dexterity');
    expect(masterRes.skillCheck.rankBonusDice).toBe(2);
    expect(masterRes.throwRoll).toEqual({
      pool: 9,
      dice: [6, 6, 5, 4, 1, 1, 1, 1, 1],
      successes: 4,
      throwerName: 'Red',
    });
    expect(masterRes.summaryText).toContain('Red');

    const championTrainer = normalizeTrainer({
      name: 'Cynthia',
      rank: 'champion',
      dexterity: 3,
      strength: 4,
      vitality: 3,
      skills: { throw: 2 },
    });
    // Pool = 4 (Str) + 2 (Lancio) + 2 (Champion) = 8 d6
    const championRes = rollTrainerCaptureThrow(
      championTrainer,
      seqRng([6, 5, 4, 1, 1, 1, 1, 1]),
    );
    expect(championRes.attribute).toBe('strength');
    expect(championRes.skillCheck.rankBonusDice).toBe(2);
    expect(championRes.throwRoll.pool).toBe(8);
    expect(championRes.throwRoll.successes).toBe(3);

    // Paralysis (-2 Dex) causes fallback to Strength when Strength > effDex
    const paralyzedFallback = normalizeTrainer({
      name: 'Brock',
      rank: 'standard',
      dexterity: 4,
      strength: 3,
      vitality: 3,
      skills: { throw: 2 },
      statuses: [{ id: 'paralysis', roundsElapsed: 0, treatmentSuccesses: 0 }],
    });
    // effDex = 4 - 2 = 2 < strength 3 => uses Strength (3) + throw (2) = 5 d6
    const paraFallbackRes = rollTrainerCaptureThrow(
      paralyzedFallback,
      seqRng([6, 6, 1, 1, 1]),
    );
    expect(paraFallbackRes.attribute).toBe('strength');
    expect(paraFallbackRes.throwRoll.pool).toBe(5);
    expect(paraFallbackRes.throwRoll.successes).toBe(2);

    // Paralysis (-2 Dex) stays on Dexterity when effDex >= Strength
    const paralyzedStayDex = normalizeTrainer({
      name: 'Misty',
      rank: 'standard',
      dexterity: 5,
      strength: 2,
      vitality: 3,
      skills: { throw: 2 },
      statuses: [{ id: 'paralysis', roundsElapsed: 0, treatmentSuccesses: 0 }],
    });
    // effDex = 5 - 2 = 3 >= strength 2 => uses Dexterity (3) + throw (2) = 5 d6
    const paraStayRes = rollTrainerCaptureThrow(
      paralyzedStayDex,
      seqRng([6, 5, 4, 1, 1]),
    );
    expect(paraStayRes.attribute).toBe('dexterity');
    expect(paraStayRes.throwRoll.pool).toBe(5);
    expect(paraStayRes.throwRoll.successes).toBe(3);

    // Pain Penalty (1 HP left => -3) + Confusion (standard tier 3 => -1) subtract from net successes
    const injuredConfused = normalizeTrainer({
      name: 'Ash',
      rank: 'standard',
      dexterity: 4,
      strength: 2,
      vitality: 2, // maxHp = 4 + 2 = 6; currentHp = 1 => -3 Pain Penalty
      currentHp: 1,
      skills: { throw: 2 },
      statuses: [{ id: 'confusion', roundsElapsed: 0, treatmentSuccesses: 0 }],
    });
    // Pool = 4 + 2 = 6 d6; roll 5 raw successes - 3 pain - 1 confusion = 1 net success
    const penalizedRes = rollTrainerCaptureThrow(
      injuredConfused,
      seqRng([6, 6, 5, 5, 4, 1]),
    );
    expect(penalizedRes.skillCheck.painPenalty).toBe(3);
    expect(penalizedRes.skillCheck.confusionPenalty).toBe(1);
    expect(penalizedRes.throwRoll.pool).toBe(6);
    expect(penalizedRes.throwRoll.successes).toBe(1);
    expect(penalizedRes.summaryText).toContain('Dolore');
    expect(penalizedRes.summaryText).toContain('Confusione');
  });

  it('resolveCaptureWorkflow enforces Corebook v3.0 ball consumption and Raccattapalle rules across all outcomes', () => {
    const baseTrainer = normalizeTrainer({
      name: 'Ash',
      rank: 'standard',
      inventory: { 'poke-ball': 5, 'ultra-ball': 3, 'master-ball': 1 },
    });
    const yamper = createPokemonFromSpecies(
      speciesMap.pikachu,
      'standard',
      movesMap,
      { abilityId: 'raccattapalle' },
    );
    const activeAllies = [{ refId: 'ally-yamper', pokemon: yamper }];

    // Pidgey at rookie rank requires 4 successes (poke-ball has 4 d6)
    const wildPidgey = createPokemonFromSpecies(
      speciesMap.pidgey,
      'rookie',
      movesMap,
      { isWild: true },
    );

    // 1. Caught (shouldConsumeBall: true) => -1 ball, no Raccattapalle
    const caughtRes = resolveCaptureWorkflow(
      {
        trainer: baseTrainer,
        wildPokemon: wildPidgey,
        species: speciesMap.pidgey,
        ballId: 'poke-ball',
        shouldConsumeBall: true,
        activeAllies,
      },
      seqRng([6, 6, 5, 4]), // 4/4 successes -> caught
    );
    expect(caughtRes.captureResult.outcome).toBe('caught');
    expect(caughtRes.ballConsumptionDelta).toBe(-1);
    expect(caughtRes.netBallDelta).toBe(-1);
    expect(caughtRes.inventoryChanged).toBe(true);
    expect(getInventoryCount(caughtRes.updatedTrainer, 'poke-ball')).toBe(4);
    expect(caughtRes.ballFetch.triggered).toBe(false);

    // 2. Normal miss ('escaped', 2/4 successes, < 3 below required) => 0 ball change, NO Raccattapalle
    const escapedRes = resolveCaptureWorkflow(
      {
        trainer: baseTrainer,
        wildPokemon: wildPidgey,
        species: speciesMap.pidgey,
        ballId: 'poke-ball',
        shouldConsumeBall: true,
        activeAllies,
      },
      seqRng([6, 5, 1, 1]), // 2/4 successes -> escaped
    );
    expect(escapedRes.captureResult.outcome).toBe('escaped');
    expect(escapedRes.captureResult.ballDestroyed).toBe(false);
    expect(escapedRes.ballConsumptionDelta).toBe(0);
    expect(escapedRes.netBallDelta).toBe(0);
    expect(escapedRes.inventoryChanged).toBe(false);
    expect(getInventoryCount(escapedRes.updatedTrainer, 'poke-ball')).toBe(5);
    expect(escapedRes.ballFetch.triggered).toBe(false);
    expect(escapedRes.ballFetchNote).toBeNull();

    // 3. Uncatchable target => 0 ball change, NO Raccattapalle
    const uncatchableWild = {
      ...wildPidgey,
      specialWildTag: 'uncatchable' as const,
    };
    const uncatchableRes = resolveCaptureWorkflow({
      trainer: baseTrainer,
      wildPokemon: uncatchableWild,
      species: speciesMap.pidgey,
      ballId: 'master-ball',
      shouldConsumeBall: true,
      activeAllies,
    });
    expect(uncatchableRes.captureResult.parameters.uncatchable).toBe(true);
    expect(uncatchableRes.captureResult.outcome).toBe('escaped');
    expect(uncatchableRes.ballConsumptionDelta).toBe(0);
    expect(uncatchableRes.netBallDelta).toBe(0);
    expect(uncatchableRes.inventoryChanged).toBe(false);
    expect(getInventoryCount(uncatchableRes.updatedTrainer, 'master-ball')).toBe(1);
    expect(uncatchableRes.ballFetch.triggered).toBe(false);

    // 4. Critical failure (1/4 successes, <= 4 - 3) WITHOUT Raccattapalle => -1 ball
    const critNoFetch = resolveCaptureWorkflow(
      {
        trainer: baseTrainer,
        wildPokemon: wildPidgey,
        species: speciesMap.pidgey,
        ballId: 'poke-ball',
        shouldConsumeBall: true,
        activeAllies: [],
      },
      seqRng([6, 1, 1, 1]), // 1/4 successes -> critical_failure
    );
    expect(critNoFetch.captureResult.outcome).toBe('critical_failure');
    expect(critNoFetch.captureResult.ballDestroyed).toBe(true);
    expect(critNoFetch.ballConsumptionDelta).toBe(-1);
    expect(critNoFetch.netBallDelta).toBe(-1);
    expect(critNoFetch.inventoryChanged).toBe(true);
    expect(getInventoryCount(critNoFetch.updatedTrainer, 'poke-ball')).toBe(4);
    expect(critNoFetch.ballFetch.triggered).toBe(false);

    // 5. Critical failure WITH active conscious Raccattapalle ally => triggers & refunds (+1), net 0
    const critWithFetch = resolveCaptureWorkflow(
      {
        trainer: baseTrainer,
        wildPokemon: wildPidgey,
        species: speciesMap.pidgey,
        ballId: 'poke-ball',
        shouldConsumeBall: true,
        activeAllies,
      },
      seqRng([1, 1, 1, 1]), // 0/4 successes -> critical_failure
    );
    expect(critWithFetch.captureResult.outcome).toBe('critical_failure');
    expect(critWithFetch.captureResult.ballDestroyed).toBe(true);
    expect(critWithFetch.ballConsumptionDelta).toBe(-1);
    expect(critWithFetch.ballFetch.triggered).toBe(true);
    expect(critWithFetch.ballFetch.allyRefId).toBe('ally-yamper');
    expect(critWithFetch.netBallDelta).toBe(0);
    expect(critWithFetch.inventoryChanged).toBe(false);
    expect(getInventoryCount(critWithFetch.updatedTrainer, 'poke-ball')).toBe(5);
    expect(critWithFetch.ballFetchNote).toContain('Raccattapalle');

    // 6. Master freePokeballs override (shouldConsumeBall: false) => 0 ball change on catch/crit
    const freeCatch = resolveCaptureWorkflow(
      {
        trainer: baseTrainer,
        wildPokemon: wildPidgey,
        species: speciesMap.pidgey,
        ballId: 'poke-ball',
        shouldConsumeBall: false,
        activeAllies,
      },
      seqRng([6, 6, 5, 4]),
    );
    expect(freeCatch.captureResult.outcome).toBe('caught');
    expect(freeCatch.netBallDelta).toBe(0);
    expect(freeCatch.inventoryChanged).toBe(false);
    expect(getInventoryCount(freeCatch.updatedTrainer, 'poke-ball')).toBe(5);
  });
});

describe('Corebook v3.0 — Counter pools, Stabilize (Acume), Ali del Fato & Staffetta carryovers', () => {
  const mkPoke = (overrides: Partial<PokemonInstance> = {}): PokemonInstance => ({
    instanceId: 'cb-mon-1',
    speciesId: 'yveltal',
    nickname: 'Yveltal',
    rank: 'starter',
    abilityId: 'dark-aura',
    nature: 'Audace',
    attributes: { strength: 3, dexterity: 3, vitality: 3, special: 4, insight: 5 },
    socialAttributes: { tough: 1, cool: 1, beauty: 1, cute: 1, clever: 2 },
    skills: { brawl: 2, channel: 2, nature: 4 },
    currentHp: 10,
    currentWill: 6,
    trainingPoints: 0,
    happiness: 2,
    loyalty: 2,
    knownMoveIds: ['ali-del-fato'],
    statuses: [],
    ...overrides,
  });

  const mkSpecies = (): PokemonSpecies => ({
    ...speciesMap.pikachu,
    id: 'yveltal',
    dexNumber: 717,
    name: 'Yveltal',
    types: ['Dark', 'Flying'],
    baseHp: 6,
    attributes: {
      strength: { min: 1, max: 5 },
      dexterity: { min: 1, max: 5 },
      vitality: { min: 1, max: 5 },
      special: { min: 1, max: 5 },
      insight: { min: 1, max: 5 },
    },
    abilities: ['dark-aura'],
    learnset: [],
  });

  const mkMove = (overrides: Partial<MoveData>): MoveData => ({
    id: 'test-move',
    name: 'Test Move',
    nameIt: 'Mossa Test',
    type: 'Normal',
    category: 'Physical',
    power: 2,
    accuracyAttributes: ['dexterity'],
    accuracySkills: ['brawl'],
    target: 'single',
    effectIt: '',
    ...overrides,
  });

  it('Stabilizzare un Alleato usa socialAttributes.clever (Acume) invece di insight per Pokémon e Allenatore', () => {
    expect(NEUTRAL_MANEUVERS.stabilize.attribute).toBe('clever');

    const mon = mkPoke({
      rank: 'rookie',
      attributes: { strength: 2, dexterity: 2, vitality: 2, special: 2, insight: 5 },
      socialAttributes: { tough: 1, cool: 1, beauty: 1, cute: 1, clever: 2 },
    });
    const pkmnRoll = rollPokemonManeuver(
      mon,
      mkSpecies(),
      'stabilize',
      'videogame',
      () => 0.9,
    );
    expect(pkmnRoll.dicePool).toBe(2); // clever (2), NOT insight (5)

    const trainer = normalizeTrainer({
      name: 'Brock',
      rank: 'rookie',
      insight: 5,
      socialAttributes: { tough: 1, cool: 1, beauty: 1, cute: 1, clever: 2 },
      skills: { medicine: 3 },
    });
    const trainerRoll = rollTrainerManeuver(trainer, 'stabilize', () => 0.9);
    expect(trainerRoll.dicePool).toBe(5); // clever (2) + medicine (3), NOT insight (5) + 3
  });

  it('Ali del Fato (ali-del-fato / oblivion-wing) non assorbe PS in resolvePostMoveEffects', () => {
    const atk = mkPoke();
    const def = mkPoke({ instanceId: 'cb-def-1', nickname: 'Target' });

    const itaRes = resolvePostMoveEffects({
      move: mkMove({
        id: 'ali-del-fato',
        nameIt: 'Ali del Fato',
        type: 'Flying',
        category: 'Special',
        power: 4,
        effectIt: 'Bersaglio Singolo. Danno Letale. Critico Elevato. Mossa Esclusiva.',
      }),
      damageDealt: 6,
      attacker: atk,
      defender: def,
    });
    expect(itaRes.drainHealHp).toBe(0);

    const engRes = resolvePostMoveEffects({
      move: mkMove({
        id: 'oblivion-wing',
        nameIt: 'Ali del Fato',
        type: 'Flying',
        category: 'Special',
        power: 4,
        effectIt: 'Bersaglio Singolo. Danno Letale. Critico Elevato. Mossa Esclusiva.',
      }),
      damageDealt: 6,
      attacker: atk,
      defender: def,
    });
    expect(engRes.drainHealHp).toBe(0);
  });

  it('Contrattacco/Specchiovelo/Metalscoppio funzionano su colpi a 0 danni con damagePoolRolled > 0, mentre Vendetta/Slavina richiedono amount > 0', () => {
    const zeroDmgPhysicalHit = mkPoke({
      lastDamageTakenThisRound: {
        amount: 0,
        category: 'physical',
        attackerId: 'foe-1',
        damagePoolRolled: 6,
      },
    });
    const def = mkPoke({ instanceId: 'foe-1', nickname: 'Foe' });

    const counterRes = resolveSpecialDamageFormula({
      move: mkMove({ id: 'contrattacco', nameIt: 'Contrattacco', type: 'Fight', category: 'Physical' }),
      attacker: zeroDmgPhysicalHit,
      defender: def,
    });
    expect(counterRes?.kind).toBe('reaction-pool');
    expect(counterRes?.dicePoolOverride).toBe(8);
    expect(counterRes?.ignoreDefenses).toBe(true);

    const metalBurstRes = resolveSpecialDamageFormula({
      move: mkMove({ id: 'metalscoppio', nameIt: 'Metalscoppio', type: 'Steel', category: 'Physical' }),
      attacker: zeroDmgPhysicalHit,
      defender: def,
    });
    expect(metalBurstRes?.kind).toBe('reaction-pool');
    expect(metalBurstRes?.dicePoolOverride).toBe(8);

    // Vendetta e Slavina NON devono attivarsi se amount === 0
    const vendettaZero = resolveDynamicMoveBonus({
      move: mkMove({ id: 'vendetta', nameIt: 'Vendetta', type: 'Fight', category: 'Physical' }),
      attacker: zeroDmgPhysicalHit,
      defender: def,
      attackerDexterity: 3,
      defenderDexterity: 3,
    });
    expect(vendettaZero.bonusDice).toBe(0);

    const slavinaZero = resolveDynamicMoveBonus({
      move: mkMove({ id: 'slavina', nameIt: 'Slavina', type: 'Ice', category: 'Physical' }),
      attacker: zeroDmgPhysicalHit,
      defender: def,
      attackerDexterity: 3,
      defenderDexterity: 3,
    });
    expect(slavinaZero.bonusDice).toBe(0);

    // Legacy fallback senza damagePoolRolled -> amount + 2
    const legacyMon = mkPoke({
      lastDamageTakenThisRound: {
        amount: 4,
        category: 'special',
      },
    });
    const mirrorCoatLegacy = resolveSpecialDamageFormula({
      move: mkMove({ id: 'specchiovelo', nameIt: 'Specchiovelo', type: 'Psychic', category: 'Special' }),
      attacker: legacyMon,
      defender: def,
    });
    expect(mirrorCoatLegacy?.kind).toBe('reaction-pool');
    expect(mirrorCoatLegacy?.dicePoolOverride).toBe(6);
  });

  it('cleanPokemonAfterBattle (capture.ts e encounters.ts) rimuove batonPassBoostLockRecipientId per eliminazione chiave', () => {
    const locked = mkPoke({ batonPassBoostLockRecipientId: 'ally-2' });

    const cleanedCapture = cleanPokemonAfterBattle(locked);
    expect('batonPassBoostLockRecipientId' in cleanedCapture).toBe(false);

    const cleanedEncounter = cleanEncounterPokemonAfterBattle(locked);
    expect('batonPassBoostLockRecipientId' in cleanedEncounter).toBe(false);
  });
});

describe('Corebook v3.0 [p. 92-94] — Weather rules, Support blocks, overwrite hierarchy & start-of-round hazards', () => {
  const typeChart = {
    Normal: { weaknesses: ['Fight'], resistances: [], immunities: ['Ghost'] },
    Fire: {
      weaknesses: ['Water', 'Ground', 'Rock'],
      resistances: ['Fire', 'Grass', 'Ice', 'Bug', 'Steel', 'Fairy'],
      immunities: [],
    },
    Water: {
      weaknesses: ['Electric', 'Grass'],
      resistances: ['Fire', 'Water', 'Ice', 'Steel'],
      immunities: [],
    },
    Ice: {
      weaknesses: ['Fire', 'Fight', 'Rock', 'Steel'],
      resistances: ['Ice'],
      immunities: [],
    },
    Flying: {
      weaknesses: ['Electric', 'Ice', 'Rock'],
      resistances: ['Grass', 'Fight', 'Bug'],
      immunities: ['Ground'],
    },
    Electric: {
      weaknesses: ['Ground'],
      resistances: ['Electric', 'Flying', 'Steel'],
      immunities: [],
    },
  } as unknown as Parameters<typeof calculateDamagePool>[1];

  const mkSp = (
    id: string,
    types: PokemonSpecies['types'],
  ): PokemonSpecies => ({
    id,
    dexNumber: 1,
    name: id,
    types,
    baseHp: 4,
    attributes: {
      strength: { min: 1, max: 5 },
      dexterity: { min: 1, max: 5 },
      vitality: { min: 1, max: 5 },
      special: { min: 1, max: 5 },
      insight: { min: 1, max: 5 },
    },
    abilities: [],
    learnset: [],
    suggestedRank: 'starter',
    evolutiveStage: 1,
    evolutionInfoIt: '',
    heightM: 0.5,
    weightKg: 10,
    descriptionIt: '',
  } as unknown as PokemonSpecies);

  const mkMon = (overrides?: Partial<PokemonInstance>): PokemonInstance => ({
    instanceId: 'mon-1',
    speciesId: 'normal',
    nickname: 'Eevee',
    rank: 'starter',
    nature: 'Docile',
    abilityId: 'fugafacile',
    attributes: {
      strength: 3,
      dexterity: 3,
      vitality: 3,
      special: 3,
      insight: 3,
    },
    socialAttributes: { tough: 1, cool: 1, beauty: 1, cute: 1, clever: 1 },
    skills: {
      brawl: 2,
      channel: 2,
      clash: 2,
      evasion: 2,
      alert: 1,
      athletic: 1,
      nature: 1,
      stealth: 1,
      etiquette: 1,
      intimidate: 1,
      perform: 1,
    },
    currentHp: 10,
    currentWill: 5,
    statuses: [],
    knownMoveIds: [],
    happiness: 2,
    loyalty: 2,
    trainingPoints: 0,
    ...overrides,
  });

  const mkMove = (overrides?: Partial<MoveData>): MoveData => ({
    id: 'azione',
    name: 'Tackle',
    nameIt: 'Azione',
    type: 'Normal',
    category: 'Physical',
    power: 2,
    accuracyAttributes: ['dexterity'],
    accuracySkills: ['brawl'],
    target: 'single',
    effectIt: '',
    ...overrides,
  });

  const mkDeterministicRng = (rolls: number[]) => {
    let idx = 0;
    return () => {
      const face = rolls[idx % rolls.length] ?? 1;
      idx += 1;
      return (face - 0.5) / 6;
    };
  };

  it('getWeatherDamagePoolBonus: +2 Extreme Weathers, +1 standard weathers, 0 for hail Ice', () => {
    expect(getWeatherDamagePoolBonus('harsh-sunlight', 'Fire')).toBe(2);
    expect(getWeatherDamagePoolBonus('heavy-rain', 'Water')).toBe(2);
    expect(getWeatherDamagePoolBonus('strong-winds', 'Flying')).toBe(2);
    expect(getWeatherDamagePoolBonus('sunny', 'Fire')).toBe(1);
    expect(getWeatherDamagePoolBonus('rain', 'Water')).toBe(1);
    expect(getWeatherDamagePoolBonus('snow', 'Ice')).toBe(1);
    expect(getWeatherDamagePoolBonus('hail', 'Ice')).toBe(0);
    expect(getWeatherDamagePoolBonus('strong-winds', 'Fire')).toBe(0);
    expect(getWeatherDamagePoolBonus('none', 'Fire')).toBe(0);
  });

  it('calculateDamagePool: Ice-type defenders get +1 Defense under snow and 0 under hail (Bufera)', () => {
    const atk = mkMon({ nickname: 'Machop' });
    const def = mkMon({ instanceId: 'def-ice', speciesId: 'glaceon', nickname: 'Glaceon' });
    const normalSp = mkSp('normal', ['Normal']);
    const iceSp = mkSp('glaceon', ['Ice']);
    const physMove = mkMove({ id: 'azione', type: 'Normal', category: 'Physical', power: 2 });

    const basePool = calculateDamagePool(
      {
        attacker: atk,
        attackerSpecies: normalSp,
        defender: def,
        defenderSpecies: iceSp,
        move: physMove,
        defenseMode: 'videogame',
        weather: 'none',
      },
      typeChart,
    );
    const snowPool = calculateDamagePool(
      {
        attacker: atk,
        attackerSpecies: normalSp,
        defender: def,
        defenderSpecies: iceSp,
        move: physMove,
        defenseMode: 'videogame',
        weather: 'snow',
      },
      typeChart,
    );
    const hailPool = calculateDamagePool(
      {
        attacker: atk,
        attackerSpecies: normalSp,
        defender: def,
        defenderSpecies: iceSp,
        move: physMove,
        defenseMode: 'videogame',
        weather: 'hail',
      },
      typeChart,
    );

    expect(snowPool.targetDefenseValue).toBe(basePool.targetDefenseValue + 1);
    expect(hailPool.targetDefenseValue).toBe(basePool.targetDefenseValue);
  });

  it('checkWeatherStatusImmunity & inflictStatus: heavy-rain blocks burn1/burn2/burn3, rain allows burn1, masterOverride bypasses', () => {
    expect(checkWeatherStatusImmunity('heavy-rain', 'burn1').blocked).toBe(true);
    expect(checkWeatherStatusImmunity('heavy-rain', 'burn2').blocked).toBe(true);
    expect(checkWeatherStatusImmunity('heavy-rain', 'burn3').blocked).toBe(true);
    expect(checkWeatherStatusImmunity('rain', 'burn1').blocked).toBe(false);
    expect(checkWeatherStatusImmunity('rain', 'burn2').blocked).toBe(true);
    expect(checkWeatherStatusImmunity('rain', 'burn3').blocked).toBe(true);

    expect(
      checkWeatherStatusImmunity('heavy-rain', 'burn1', { masterOverride: true })
        .blocked,
    ).toBe(false);

    const def = mkMon({ nickname: 'Eevee' });
    const normalSp = mkSp('normal', ['Normal']);
    const burn1HeavyRain = inflictStatus(def, normalSp, 'burn1', {
      weather: 'heavy-rain',
    });
    expect(burn1HeavyRain.applied).toBe(false);

    const burn1Rain = inflictStatus(def, normalSp, 'burn1', {
      weather: 'rain',
    });
    expect(burn1Rain.applied).toBe(true);

    const burn1HeavyRainOverride = inflictStatus(def, normalSp, 'burn1', {
      weather: 'heavy-rain',
      masterOverride: true,
    });
    expect(burn1HeavyRainOverride.applied).toBe(true);
  });

  it('rollAccuracy & calculateDamagePool block Water Support under harsh-sunlight and Fire Support under heavy-rain unless masterOverride', () => {
    const atk = mkMon({ nickname: 'Vaporeon' });
    const def = mkMon({ instanceId: 'def-1', nickname: 'Eevee' });
    const normalSp = mkSp('normal', ['Normal']);

    const waterSupport = mkMove({
      id: 'acquanello',
      nameIt: 'Acquanello',
      type: 'Water',
      category: 'Support',
      power: 0,
      target: 'self',
    });
    const fireSupport = mkMove({
      id: 'fuocofatuo',
      nameIt: 'Fuocofatuo',
      type: 'Fire',
      category: 'Support',
      power: 0,
      target: 'single',
    });

    const accWaterBlocked = rollAccuracy(
      {
        attacker: atk,
        attackerSpecies: normalSp,
        defender: def,
        move: waterSupport,
        actionNumber: 1,
        defenseMode: 'videogame',
        weather: 'harsh-sunlight',
      },
      mkDeterministicRng([6, 6, 6, 6, 6]),
    );
    expect(accWaterBlocked.hit).toBe(false);
    expect(accWaterBlocked.breakdown.blockedByExtremeWeather).toBe(true);

    const accWaterOverride = rollAccuracy(
      {
        attacker: atk,
        attackerSpecies: normalSp,
        defender: def,
        move: waterSupport,
        actionNumber: 1,
        defenseMode: 'videogame',
        weather: 'harsh-sunlight',
        masterOverride: true,
      },
      mkDeterministicRng([6, 6, 6, 6, 6]),
    );
    expect(accWaterOverride.hit).toBe(true);
    expect(accWaterOverride.breakdown.blockedByExtremeWeather).toBeUndefined();

    const dmgWaterSupportBlocked = calculateDamagePool(
      {
        attacker: atk,
        attackerSpecies: normalSp,
        defender: def,
        defenderSpecies: normalSp,
        move: waterSupport,
        defenseMode: 'videogame',
        weather: 'harsh-sunlight',
      },
      typeChart,
    );
    expect(dmgWaterSupportBlocked.isSupport).toBe(true);
    expect(dmgWaterSupportBlocked.immune).toBe(true);

    const dmgWaterSupportOverride = calculateDamagePool(
      {
        attacker: atk,
        attackerSpecies: normalSp,
        defender: def,
        defenderSpecies: normalSp,
        move: waterSupport,
        defenseMode: 'videogame',
        weather: 'harsh-sunlight',
        masterOverride: true,
      },
      typeChart,
    );
    expect(dmgWaterSupportOverride.isSupport).toBe(true);
    expect(dmgWaterSupportOverride.immune).toBe(false);

    const accFireBlocked = rollAccuracy(
      {
        attacker: atk,
        attackerSpecies: normalSp,
        defender: def,
        move: fireSupport,
        actionNumber: 1,
        defenseMode: 'videogame',
        weather: 'heavy-rain',
      },
      mkDeterministicRng([6, 6, 6, 6, 6]),
    );
    expect(accFireBlocked.hit).toBe(false);
    expect(accFireBlocked.breakdown.blockedByExtremeWeather).toBe(true);

    const dmgFireSupportBlocked = calculateDamagePool(
      {
        attacker: atk,
        attackerSpecies: normalSp,
        defender: def,
        defenderSpecies: normalSp,
        move: fireSupport,
        defenseMode: 'videogame',
        weather: 'heavy-rain',
      },
      typeChart,
    );
    expect(dmgFireSupportBlocked.isSupport).toBe(true);
    expect(dmgFireSupportBlocked.immune).toBe(true);
  });

  it('canOverwriteWeather, resolvePostMoveEffects & detectEntryAbilityPrompt enforce Corebook overwrite hierarchy', () => {
    // harsh-sunlight -> only heavy-rain, strong-winds, none, or masterOverride
    expect(canOverwriteWeather('harsh-sunlight', 'rain').allowed).toBe(false);
    expect(canOverwriteWeather('harsh-sunlight', 'sunny').allowed).toBe(false);
    expect(canOverwriteWeather('harsh-sunlight', 'sandstorm').allowed).toBe(false);
    expect(canOverwriteWeather('harsh-sunlight', 'heavy-rain').allowed).toBe(true);
    expect(canOverwriteWeather('harsh-sunlight', 'strong-winds').allowed).toBe(true);
    expect(canOverwriteWeather('harsh-sunlight', 'none').allowed).toBe(true);
    expect(
      canOverwriteWeather('harsh-sunlight', 'rain', { masterOverride: true })
        .allowed,
    ).toBe(true);

    // heavy-rain -> only harsh-sunlight, strong-winds, none, or masterOverride
    expect(canOverwriteWeather('heavy-rain', 'sunny').allowed).toBe(false);
    expect(canOverwriteWeather('heavy-rain', 'hail').allowed).toBe(false);
    expect(canOverwriteWeather('heavy-rain', 'harsh-sunlight').allowed).toBe(true);
    expect(canOverwriteWeather('heavy-rain', 'strong-winds').allowed).toBe(true);

    // strong-winds -> cannot be overwritten by any weather without masterOverride
    expect(canOverwriteWeather('strong-winds', 'harsh-sunlight').allowed).toBe(false);
    expect(canOverwriteWeather('strong-winds', 'heavy-rain').allowed).toBe(false);
    expect(canOverwriteWeather('strong-winds', 'rain').allowed).toBe(false);
    expect(canOverwriteWeather('strong-winds', 'none').allowed).toBe(true);
    expect(
      canOverwriteWeather('strong-winds', 'harsh-sunlight', {
        masterOverride: true,
      }).allowed,
    ).toBe(true);

    // resolvePostMoveEffects blocks Rain Dance & Sputasabbia under Extreme Weather with Italian warning
    const atk = mkMon({ nickname: 'Politoed' });
    const sandSpitDef = mkMon({
      instanceId: 'def-sand',
      nickname: 'Sandaconda',
      abilityId: 'sputasabbia',
    });
    const rainDance = mkMove({
      id: 'pioggiadanza',
      nameIt: 'Pioggiadanza',
      type: 'Water',
      category: 'Support',
      power: 0,
    });
    const postBlockedMove = resolvePostMoveEffects({
      move: rainDance,
      attacker: atk,
      damageDealt: 0,
      weather: 'harsh-sunlight',
    });
    expect(postBlockedMove.nextWeather).toBeNull();
    expect(postBlockedMove.eventsIt.some((e) => e.includes('Desertico'))).toBe(
      true,
    );

    const postBlockedSandSpit = resolvePostMoveEffects({
      move: mkMove({ id: 'azione', category: 'Physical', isRanged: false }),
      attacker: atk,
      defender: sandSpitDef,
      damageDealt: 3,
      weather: 'strong-winds',
    });
    expect(postBlockedSandSpit.nextWeather).toBeNull();
    expect(
      postBlockedSandSpit.eventsIt.some((e) => e.includes('Vento Misterioso')),
    ).toBe(true);

    // detectEntryAbilityPrompt skips weather prompt when Extreme Weather blocks it unless masterOverride
    expect(
      detectEntryAbilityPrompt({
        combatantRefId: 'p1',
        pokemonId: 'p1',
        pokemonName: 'Politoed',
        side: 'attacker',
        abilityId: 'piovischio',
        currentWeather: 'harsh-sunlight',
      }),
    ).toBeNull();
    expect(
      detectEntryAbilityPrompt({
        combatantRefId: 'p1',
        pokemonId: 'p1',
        pokemonName: 'Politoed',
        side: 'attacker',
        abilityId: 'piovischio',
        currentWeather: 'harsh-sunlight',
        masterOverride: true,
      }),
    ).not.toBeNull();
  });

  it('rollExtremeWeatherStartOfRoundHazard enforces stat thresholds, type/Levitate/Magic Guard exemptions, masterOverride & 2-damage rolls', () => {
    const lowVitMon = mkMon({
      nickname: 'Eevee',
      attributes: { strength: 2, dexterity: 3, vitality: 4, special: 2, insight: 2 },
    });
    const highVitMon = mkMon({
      nickname: 'Snorlax',
      attributes: { strength: 4, dexterity: 2, vitality: 5, special: 2, insight: 2 },
    });
    const highDexMon = mkMon({
      nickname: 'Jolteon',
      attributes: { strength: 2, dexterity: 5, vitality: 3, special: 4, insight: 2 },
    });
    const levitateMon = mkMon({
      nickname: 'Gengar',
      abilityId: 'levitazione',
      attributes: { strength: 2, dexterity: 4, vitality: 3, special: 4, insight: 2 },
    });
    const magicGuardMon = mkMon({
      nickname: 'Clefable',
      abilityId: 'magicscudo',
      attributes: { strength: 2, dexterity: 3, vitality: 3, special: 4, insight: 3 },
    });

    // Desertico: non-Fire Vit <= 4 fails (< 2 successes) -> 2 Fire damage; passes (>= 2 successes) -> 0
    const sunFail = rollExtremeWeatherStartOfRoundHazard(
      'harsh-sunlight',
      lowVitMon,
      ['Normal'],
      mkDeterministicRng([1, 2, 3, 5]),
    );
    expect(sunFail.checked).toBe(true);
    expect(sunFail.triggered).toBe(true);
    expect(sunFail.damage).toBe(2);
    expect(sunFail.damageType).toBe('Fire');
    expect(sunFail.statChecked).toBe('vitality');

    const sunPass = rollExtremeWeatherStartOfRoundHazard(
      'harsh-sunlight',
      lowVitMon,
      ['Normal'],
      mkDeterministicRng([4, 5, 1, 2]),
    );
    expect(sunPass.checked).toBe(true);
    expect(sunPass.triggered).toBe(false);
    expect(sunPass.damage).toBe(0);

    // Exemptions: Fire type, Vit > 4, Magic Guard, masterOverride
    expect(
      rollExtremeWeatherStartOfRoundHazard('harsh-sunlight', lowVitMon, ['Fire'])
        .checked,
    ).toBe(false);
    expect(
      rollExtremeWeatherStartOfRoundHazard('harsh-sunlight', highVitMon, ['Normal'])
        .checked,
    ).toBe(false);
    expect(
      rollExtremeWeatherStartOfRoundHazard('harsh-sunlight', magicGuardMon, ['Normal'])
        .checked,
    ).toBe(false);
    expect(
      rollExtremeWeatherStartOfRoundHazard(
        'harsh-sunlight',
        lowVitMon,
        ['Normal'],
        mkDeterministicRng([1, 1, 1, 1]),
        { masterOverride: true },
      ).checked,
    ).toBe(false);

    // Temporale: non-Water Vit <= 4 fails -> 2 Water damage; Water exempt
    const rainFail = rollExtremeWeatherStartOfRoundHazard(
      'heavy-rain',
      lowVitMon,
      ['Normal'],
      mkDeterministicRng([1, 1, 2, 3]),
    );
    expect(rainFail.triggered).toBe(true);
    expect(rainFail.damage).toBe(2);
    expect(rainFail.damageType).toBe('Water');
    expect(
      rollExtremeWeatherStartOfRoundHazard('heavy-rain', lowVitMon, ['Water'])
        .checked,
    ).toBe(false);

    // Vento Misterioso: non-Flying without Levitate Dex <= 4 fails -> 2 Neutral damage
    const windFail = rollExtremeWeatherStartOfRoundHazard(
      'strong-winds',
      lowVitMon,
      ['Normal'],
      mkDeterministicRng([1, 2, 4]),
    );
    expect(windFail.triggered).toBe(true);
    expect(windFail.damage).toBe(2);
    expect(windFail.damageType).toBe('Neutral');
    expect(windFail.statChecked).toBe('dexterity');

    // Exemptions: Flying type, Levitate (IT & EN), Dex > 4
    expect(
      rollExtremeWeatherStartOfRoundHazard('strong-winds', lowVitMon, ['Flying'])
        .checked,
    ).toBe(false);
    expect(
      rollExtremeWeatherStartOfRoundHazard('strong-winds', levitateMon, ['Ghost'])
        .checked,
    ).toBe(false);
    expect(
      rollExtremeWeatherStartOfRoundHazard(
        'strong-winds',
        { ...levitateMon, abilityId: 'levitate' },
        ['Ghost'],
      ).checked,
    ).toBe(false);
    expect(
      rollExtremeWeatherStartOfRoundHazard('strong-winds', highDexMon, ['Electric'])
        .checked,
    ).toBe(false);
  });
});

describe('Arena combat context engine integration (Gigamax, Codasurf, Ventoincoda, Rompiforma, multi-hit lethal)', () => {
  const typeChart = typeChartData as TypeChart;
  const baseSp: PokemonSpecies = {
    id: 'ctx-mon',
    dexNumber: 25,
    name: 'CtxMon',
    types: ['Electric'],
    baseHp: 4,
    attributes: {
      strength: { min: 1, max: 5 },
      dexterity: { min: 1, max: 5 },
      vitality: { min: 1, max: 5 },
      special: { min: 1, max: 5 },
      insight: { min: 1, max: 5 },
    },
    abilities: ['surge-surfer'],
    suggestedRank: 'starter',
    evolutiveStage: 'Final',
    evolutionInfoIt: '',
    heightM: 0.8,
    weightKg: 30,
    descriptionIt: '',
    learnset: [],
  };
  const baseMon: PokemonInstance = {
    instanceId: 'ctx-1',
    speciesId: 'ctx-mon',
    nickname: 'Raichu',
    rank: 'starter',
    abilityId: 'surge-surfer',
    nature: 'Audace',
    attributes: {
      strength: 3,
      dexterity: 3,
      vitality: 3,
      special: 3,
      insight: 2,
    },
    socialAttributes: { tough: 1, cool: 1, beauty: 1, cute: 1, clever: 1 },
    skills: {
      brawl: 2,
      channel: 2,
      clash: 2,
      evasion: 2,
      alert: 1,
      athletic: 1,
      nature: 1,
      stealth: 1,
      etiquette: 0,
      intimidate: 0,
      perform: 0,
    },
    currentHp: 7,
    currentWill: 4,
    statuses: [],
    knownMoveIds: ['tackle'],
    loyalty: 2,
    happiness: 2,
    trainingPoints: 0,
  };
  const tackleMove: MoveData = {
    id: 'tackle',
    name: 'Tackle',
    nameIt: 'Azione',
    type: 'Normal',
    category: 'Physical',
    power: 2,
    accuracyAttributes: ['dexterity'],
    accuracySkills: ['brawl'],
    damageAttributes: ['strength'],
    target: 'single',
    effectIt: '',
  };

  it('applies Codasurf on Campo Elettrico and Gigamax stat boost in calculateAccuracyPool', () => {
    const baseAcc = calculateAccuracyPool({
      attacker: baseMon,
      attackerSpecies: baseSp,
      move: tackleMove,
      actionNumber: 1,
      defenseMode: 'videogame',
    });
    const surgeAcc = calculateAccuracyPool({
      attacker: baseMon,
      attackerSpecies: baseSp,
      move: tackleMove,
      actionNumber: 1,
      defenseMode: 'videogame',
      terrain: 'electric',
    });
    expect(surgeAcc.attributeValue).toBe(baseAcc.attributeValue + 2);

    const gmaxAcc = calculateAccuracyPool({
      attacker: { ...baseMon, abilityId: 'static' },
      attackerSpecies: baseSp,
      move: tackleMove,
      actionNumber: 1,
      defenseMode: 'videogame',
      attackerTransform: { kind: 'gigamax', roundsRemaining: 3 },
    });
    expect(gmaxAcc.dicePool).toBeGreaterThan(baseAcc.dicePool);
  });

  it('applies Terastallize clash types and respects masterOverride on Campo Psichico and Fiori Incantevoli', () => {
    const fireMove: MoveData = {
      ...tackleMove,
      id: 'ember',
      nameIt: 'Braciere',
      type: 'Fire',
    };
    const grassSp: PokemonSpecies = { ...baseSp, id: 'grass-mon', types: ['Grass'] };
    const rockTeraClash = resolveReaction(
      'clash',
      baseMon,
      grassSp,
      baseSp,
      1,
      fireMove,
      'videogame',
      typeChart,
      {
        attacker: baseMon,
        clashMove: tackleMove,
        defenderTransform: { kind: 'terastallize', teraType: 'Water' },
      },
      () => 0.99,
    );
    expect(rockTeraClash.allowed).toBe(true);
    expect(rockTeraClash.succeeded).toBe(true);
    // Fire vs Water Tera is resisted (1 + (-1) = 0 clash damage to defender)
    expect(rockTeraClash.clashDamageToDefender).toBe(0);

    const blockedEnv = resolveReaction(
      'evasion',
      baseMon,
      grassSp,
      baseSp,
      1,
      fireMove,
      'videogame',
      typeChart,
      { envChallenge: 'enchanted-flowers' },
      () => 0.99,
    );
    expect(blockedEnv.allowed).toBe(false);

    const allowedEnv = resolveReaction(
      'evasion',
      baseMon,
      grassSp,
      baseSp,
      1,
      fireMove,
      'videogame',
      typeChart,
      { envChallenge: 'enchanted-flowers', masterOverride: true },
      () => 0.99,
    );
    expect(allowedEnv.allowed).toBe(true);
  });

  it('tracks lethal damage per hit in resolveMultiHitAttack and ignores Vigore with Rompiforma', () => {
    const lethalMultiMove: MoveData = {
      ...tackleMove,
      id: 'lethal-multi',
      nameIt: 'Doppio Taglio Letale',
      power: 4,
      isLethal: true,
      effectIt: 'Azione Doppia.',
    };
    const mbAttacker: PokemonInstance = {
      ...baseMon,
      instanceId: 'mb-atk',
      abilityId: 'mold-breaker',
      attributes: { ...baseMon.attributes, strength: 5, dexterity: 5 },
    };
    const sturdyDefender: PokemonInstance = {
      ...baseMon,
      instanceId: 'sturdy-def',
      abilityId: 'sturdy',
      currentHp: 3,
      attributes: { ...baseMon.attributes, vitality: 1 },
    };
    const multiRes = resolveMultiHitAttack(
      {
        attacker: mbAttacker,
        attackerSpecies: baseSp,
        move: lethalMultiMove,
        defender: sturdyDefender,
        actionNumber: 1,
        defenseMode: 'videogame',
      },
      {
        attacker: mbAttacker,
        attackerSpecies: baseSp,
        defender: sturdyDefender,
        defenderSpecies: baseSp,
        move: lethalMultiMove,
        defenseMode: 'videogame',
      },
      2,
      typeChart,
      () => 0.99,
    );
    expect(multiRes.hitsLanded).toBeGreaterThanOrEqual(1);
    expect(multiRes.updatedDefender?.currentHp).toBe(0);
    expect((multiRes.updatedDefender?.lethalDamage ?? 0)).toBeGreaterThan(0);
  });
});

describe('Corebook v3.0 ITA: Fuori Tiro bypasses, counter-moves, and Vulnerabilità rules', () => {
  const typeChart = typeChartData as TypeChart;
  const mkSpecies = (
    id: string,
    types: PokemonSpecies['types'] = ['Normal'],
  ): PokemonSpecies => ({
    id,
    dexNumber: 1,
    name: id,
    types,
    baseHp: 4,
    attributes: {
      strength: { min: 1, max: 6 },
      dexterity: { min: 1, max: 6 },
      vitality: { min: 1, max: 6 },
      special: { min: 1, max: 6 },
      insight: { min: 1, max: 6 },
    },
    abilities: ['none'],
    suggestedRank: 'starter',
    evolutiveStage: 'Final',
    evolutionInfoIt: '',
    heightM: 0.8,
    weightKg: 30,
    descriptionIt: '',
    learnset: [],
  });

  const mkMon = (overrides: Partial<PokemonInstance> = {}): PokemonInstance => ({
    instanceId: 'mon-ft',
    speciesId: 'normal-mon',
    nickname: 'Tester',
    rank: 'starter',
    abilityId: 'none',
    nature: 'Audace',
    attributes: { strength: 3, dexterity: 3, vitality: 3, special: 3, insight: 3 },
    socialAttributes: { tough: 1, cool: 1, beauty: 1, cute: 1, clever: 1 },
    skills: {
      brawl: 2,
      channel: 2,
      clash: 2,
      evasion: 2,
      alert: 1,
      athletic: 1,
      nature: 1,
      stealth: 1,
      etiquette: 1,
      intimidate: 1,
      perform: 1,
    },
    currentHp: 10,
    currentWill: 3,
    knownMoveIds: ['azione'],
    statuses: [],
    loyalty: 2,
    happiness: 2,
    trainingPoints: 0,
    ...overrides,
  });

  const mkMove = (overrides: Partial<MoveData> = {}): MoveData => ({
    id: 'azione',
    name: 'Tackle',
    nameIt: 'Azione',
    type: 'Normal',
    category: 'Physical',
    power: 2,
    accuracyAttributes: ['dexterity'],
    accuracySkills: ['brawl'],
    damageAttributes: ['strength'],
    target: 'single',
    effectIt: '',
    ...overrides,
  });

  it('blocks neverMiss moves and Nullodifesa across all Fuori Tiro zones (sky, underground, underwater, shadow)', () => {
    const zones: Array<{ zone: 'sky' | 'underground' | 'underwater' | 'shadow'; moveId: string; moveNameIt: string }> = [
      { zone: 'sky', moveId: 'volo', moveNameIt: 'Volo' },
      { zone: 'underground', moveId: 'fossa', moveNameIt: 'Fossa' },
      { zone: 'underwater', moveId: 'sub', moveNameIt: 'Sub' },
      { zone: 'shadow', moveId: 'oscurotuffo', moveNameIt: 'Oscurotuffo' },
    ];
    const neverMissMove = mkMove({ id: 'comete', nameIt: 'Comete', neverMiss: true });
    const normalMove = mkMove({ id: 'azione', nameIt: 'Azione', neverMiss: false });

    for (const z of zones) {
      const defNormal = mkMon({
        nickname: `Def-${z.zone}`,
        outOfRange: { moveId: z.moveId, moveNameIt: z.moveNameIt, zone: z.zone, startedRound: 1 },
      });
      const defNoGuard = mkMon({
        nickname: `DefNG-${z.zone}`,
        abilityId: 'nullodifesa',
        outOfRange: { moveId: z.moveId, moveNameIt: z.moveNameIt, zone: z.zone, startedRound: 1 },
      });

      const resNeverMiss = checkOutOfRangeIntangibility(defNormal, neverMissMove);
      expect(resNeverMiss.canHit).toBe(false);
      expect(resNeverMiss.isVulnerableHit).toBe(false);
      expect(resNeverMiss.reasonIt).toContain('Fuori Tiro');

      const resAtkNoGuard = checkOutOfRangeIntangibility(defNormal, normalMove, {
        attackerAbilityId: 'nullodifesa',
        attacker: mkMon({ abilityId: 'nullodifesa' }),
      });
      expect(resAtkNoGuard.canHit).toBe(false);
      expect(resAtkNoGuard.isVulnerableHit).toBe(false);

      const resDefNoGuard = checkOutOfRangeIntangibility(defNoGuard, normalMove);
      expect(resDefNoGuard.canHit).toBe(false);
      expect(resDefNoGuard.isVulnerableHit).toBe(false);
    }
  });

  it('allows Sonicboom against all Fuori Tiro zones with isVulnerableHit: false and exactly 1 fixed Neutral damage', () => {
    const sp = mkSpecies('normal-mon', ['Normal']);
    const attacker = mkMon({ nickname: 'Voltorb' });
    const sonicboom = mkMove({
      id: 'sonicboom',
      nameIt: 'Sonicboom',
      type: 'Normal',
      category: 'Special',
      power: 0,
    });

    for (const zone of ['sky', 'underground', 'underwater', 'shadow'] as const) {
      const defender = mkMon({
        nickname: 'Pidgeot',
        outOfRange: { moveId: 'volo', moveNameIt: 'Volo', zone, startedRound: 1 },
      });
      expect(checkOutOfRangeIntangibility(defender, sonicboom)).toEqual({
        canHit: true,
        isVulnerableHit: false,
      });

      const dmg = rollDamage(
        {
          attacker,
          attackerSpecies: sp,
          defender,
          defenderSpecies: sp,
          move: sonicboom,
          defenseMode: 'videogame',
          defenderCover: 'full',
          defenderScreens: ['light-screen', 'aurora-veil'],
        },
        typeChart,
        () => 0.99,
      );
      expect(dmg.finalDamage).toBe(1);
      expect(dmg.formulaSummaryText).not.toContain('Vulnerabilità');
    }
  });

  it('recognizes all documented sky, underground, and underwater counter-moves with isVulnerableHit: true', () => {
    const skyDef = mkMon({
      outOfRange: { moveId: 'volo', moveNameIt: 'Volo', zone: 'sky', startedRound: 1 },
    });
    for (const id of [
      'tuono',
      'thunder',
      'tornado',
      'twister',
      'stramontante',
      'sky-uppercut',
      'raffica',
      'gust',
      'tifone',
      'hurricane',
      'abbattimento',
      'smack-down',
    ]) {
      expect(checkOutOfRangeIntangibility(skyDef, { id, nameIt: id })).toEqual({
        canHit: true,
        isVulnerableHit: true,
      });
    }

    const groundDef = mkMon({
      outOfRange: { moveId: 'fossa', moveNameIt: 'Fossa', zone: 'underground', startedRound: 1 },
    });
    for (const id of [
      'geoforza',
      'earth-power',
      'terremoto',
      'earthquake',
      'abisso',
      'fissure',
      'magnitudo',
      'magnitude',
      'battipiedi',
      'stomping-tantrum',
    ]) {
      expect(checkOutOfRangeIntangibility(groundDef, { id, nameIt: id })).toEqual({
        canHit: true,
        isVulnerableHit: true,
      });
    }

    const waterDef = mkMon({
      outOfRange: { moveId: 'sub', moveNameIt: 'Sub', zone: 'underwater', startedRound: 1 },
    });
    for (const id of [
      'idrovampata',
      'scald',
      'surf',
      'mulinello',
      'whirlpool',
      'liofilizzazione',
      'freeze-dry',
      'purogelo',
      'sheer-cold',
    ]) {
      expect(checkOutOfRangeIntangibility(waterDef, { id, nameIt: id })).toEqual({
        canHit: true,
        isVulnerableHit: true,
      });
    }
  });

  it('resolveReaction blocks evasion and clash with Italian Vulnerabilità reason on vulnerable hits unless masterOverride is true', () => {
    const sp = mkSpecies('normal-mon', ['Normal']);
    const attacker = mkMon({ nickname: 'Donphan' });
    const defender = mkMon({
      nickname: 'Diglett',
      outOfRange: { moveId: 'fossa', moveNameIt: 'Fossa', zone: 'underground', startedRound: 1 },
    });
    const battipiedi = mkMove({
      id: 'battipiedi',
      nameIt: 'Battipiedi',
      type: 'Ground',
      category: 'Physical',
      power: 3,
    });
    const clashMove = mkMove({ id: 'azione', nameIt: 'Azione', power: 2 });

    const evasionBlocked = resolveReaction(
      'evasion',
      defender,
      sp,
      sp,
      2,
      battipiedi,
      'videogame',
      typeChart,
      { attacker },
      () => 0.99,
    );
    expect(evasionBlocked.allowed).toBe(false);
    expect(evasionBlocked.blockedReason).toContain('Vulnerabil');

    const clashBlocked = resolveReaction(
      'clash',
      defender,
      sp,
      sp,
      2,
      battipiedi,
      'videogame',
      typeChart,
      { attacker, clashMove },
      () => 0.99,
    );
    expect(clashBlocked.allowed).toBe(false);
    expect(clashBlocked.blockedReason).toContain('Vulnerabil');

    const evasionOverride = resolveReaction(
      'evasion',
      defender,
      sp,
      sp,
      2,
      battipiedi,
      'videogame',
      typeChart,
      { attacker, masterOverride: true },
      () => 0.99,
    );
    expect(evasionOverride.allowed).toBe(true);

    const clashOverride = resolveReaction(
      'clash',
      defender,
      sp,
      sp,
      2,
      battipiedi,
      'videogame',
      typeChart,
      { attacker, clashMove, masterOverride: true },
      () => 0.99,
    );
    expect(clashOverride.allowed).toBe(true);
  });

  it('calculateDamagePool ignores Cover and resolveDamageRollWithDice ignores Screens + adds 2 Extra Damage on vulnerable hits (respecting masterOverride)', () => {
    const sp = mkSpecies('normal-mon', ['Normal']);
    const attacker = mkMon({ nickname: 'Vaporeon' });
    const subDefender = mkMon({
      nickname: 'Seaking',
      outOfRange: { moveId: 'sub', moveNameIt: 'Sub', zone: 'underwater', startedRound: 1 },
    });
    const groundedDefender = mkMon({ nickname: 'Seaking' });
    const idrovampata = mkMove({
      id: 'idrovampata',
      nameIt: 'Idrovampata',
      type: 'Water',
      category: 'Special',
      power: 3,
    });

    // Cover (partial & full) is ignored on vulnerable hit
    const poolVulnerableHalf = calculateDamagePool(
      {
        attacker,
        attackerSpecies: sp,
        defender: subDefender,
        defenderSpecies: sp,
        move: idrovampata,
        defenseMode: 'videogame',
        defenderCover: 'half',
      },
      typeChart,
    );
    const poolNoCover = calculateDamagePool(
      {
        attacker,
        attackerSpecies: sp,
        defender: groundedDefender,
        defenderSpecies: sp,
        move: idrovampata,
        defenseMode: 'videogame',
        defenderCover: 'none',
      },
      typeChart,
    );
    expect(poolVulnerableHalf.targetDefenseValue).toBe(poolNoCover.targetDefenseValue);

    const poolVulnerableFull = calculateDamagePool(
      {
        attacker,
        attackerSpecies: sp,
        defender: subDefender,
        defenderSpecies: sp,
        move: idrovampata,
        defenseMode: 'videogame',
        defenderCover: 'full',
      },
      typeChart,
    );
    expect(poolVulnerableFull.immune).toBe(false);
    expect(poolVulnerableFull.targetDefenseValue).toBe(poolNoCover.targetDefenseValue);

    // Master override restores Cover bonus
    const poolMasterOverride = calculateDamagePool(
      {
        attacker,
        attackerSpecies: sp,
        defender: subDefender,
        defenderSpecies: sp,
        move: idrovampata,
        defenseMode: 'videogame',
        defenderCover: 'half',
        masterOverride: true,
      },
      typeChart,
    );
    expect(poolMasterOverride.targetDefenseValue).toBeGreaterThan(poolNoCover.targetDefenseValue);

    // Screens are skipped and +2 Extra Damage is added on vulnerable hit
    const fixedDice = { dice: [6, 6, 1], successes: 2, diceCount: 3 };
    const vulnerableRoll = resolveDamageRollWithDice(
      {
        attacker,
        attackerSpecies: sp,
        defender: subDefender,
        defenderSpecies: sp,
        move: idrovampata,
        defenseMode: 'videogame',
        defenderScreens: ['light-screen'],
      },
      typeChart,
      poolVulnerableHalf,
      fixedDice,
      () => 0.1,
    );
    // 2 successes + 2 Vulnerabilità (light-screen skipped) = 4
    expect(vulnerableRoll.finalDamage).toBe(4);
    expect(vulnerableRoll.formulaSummaryText).toContain('(+2 Vulnerabilità)');
    expect(vulnerableRoll.formulaSummaryText).not.toContain('Schermo');

    // Master override restores Screen (-1) and omits +2 Extra Damage
    const overrideRoll = resolveDamageRollWithDice(
      {
        attacker,
        attackerSpecies: sp,
        defender: subDefender,
        defenderSpecies: sp,
        move: idrovampata,
        defenseMode: 'videogame',
        defenderScreens: ['light-screen'],
        masterOverride: true,
      },
      typeChart,
      poolVulnerableHalf,
      fixedDice,
      () => 0.1,
    );
    // 2 successes - 1 light-screen = 1
    expect(overrideRoll.finalDamage).toBe(1);
    expect(overrideRoll.formulaSummaryText).toContain('(−1 Schermo)');
    expect(overrideRoll.formulaSummaryText).not.toContain('Vulnerabilità');
  });

  it('rollProgressiveMultiTargetDamage automatically propagates Vulnerabilità to out-of-range targets', () => {
    const sp = mkSpecies('normal-mon', ['Normal']);
    const attacker = mkMon({ nickname: 'Rhydon' });
    const digDefender = mkMon({
      instanceId: 'dig-def',
      nickname: 'Diglett',
      outOfRange: { moveId: 'fossa', moveNameIt: 'Fossa', zone: 'underground', startedRound: 1 },
    });
    const groundedDefender = mkMon({
      instanceId: 'ground-def',
      nickname: 'Rattata',
    });
    const terremoto = mkMove({
      id: 'terremoto',
      nameIt: 'Terremoto',
      type: 'Ground',
      category: 'Physical',
      power: 4,
      target: 'area',
    });

    const multi = rollProgressiveMultiTargetDamage({
      targets: [
        {
          targetRefId: 'dig-def',
          damageInput: {
            attacker,
            attackerSpecies: sp,
            defender: digDefender,
            defenderSpecies: sp,
            move: terremoto,
            defenseMode: 'videogame',
            defenderCover: 'half',
            defenderScreens: ['reflect'],
          },
        },
        {
          targetRefId: 'ground-def',
          damageInput: {
            attacker,
            attackerSpecies: sp,
            defender: groundedDefender,
            defenderSpecies: sp,
            move: terremoto,
            defenseMode: 'videogame',
            defenderCover: 'half',
            defenderScreens: ['reflect'],
          },
        },
      ],
      typeChart,
      rng: () => 0.99,
    });

    const digRes = multi.resultsByTargetRefId['dig-def'];
    const groundRes = multi.resultsByTargetRefId['ground-def'];
    expect(digRes.breakdown.targetDefenseValue).toBeLessThan(
      groundRes.breakdown.targetDefenseValue,
    );
    expect(digRes.formulaSummaryText).toContain('(+2 Vulnerabilità)');
    expect(digRes.formulaSummaryText).not.toContain('Schermo');
    expect(groundRes.formulaSummaryText).toContain('(−1 Schermo)');
    expect(digRes.finalDamage).toBeGreaterThan(groundRes.finalDamage);
  });
});

describe('Engine status penalties & soft Infatuation rules (Corebook v3.0 ITA)', () => {
  const typeChart = typeChartData as unknown as import('../types').TypeChart;
  const seqRng = (faces: number[]) => {
    let i = 0;
    return () => {
      const f = faces[i % faces.length] ?? 1;
      i += 1;
      return (f - 0.5) / 6;
    };
  };
  const mkSpecies = (
    id: string,
    types: [import('../types').PokemonType] | [import('../types').PokemonType, import('../types').PokemonType],
  ): import('../types').PokemonSpecies => ({
    id,
    dexNumber: 999,
    name: id,
    types,
    baseHp: 5,
    suggestedRank: 'starter',
    evolutiveStage: 'First',
    evolutionInfoIt: '',
    heightM: 0.5,
    weightKg: 10,
    attributes: {
      strength: { min: 1, max: 5 },
      dexterity: { min: 1, max: 5 },
      vitality: { min: 1, max: 5 },
      special: { min: 1, max: 5 },
      insight: { min: 1, max: 5 },
    },
    abilities: [],
    descriptionIt: '',
    learnset: [],
  });
  const mkMon = (
    overrides: Partial<PokemonInstance> = {},
  ): PokemonInstance => ({
    instanceId: 'test-mon-1',
    speciesId: 'normal-mon',
    nickname: 'Eevee',
    rank: 'starter',
    abilityId: '',
    nature: 'ardita',
    trainingPoints: 0,
    currentHp: 10,
    currentWill: 5,
    loyalty: 2,
    happiness: 2,
    attributes: {
      strength: 3,
      dexterity: 3,
      vitality: 3,
      special: 3,
      insight: 3,
    },
    socialAttributes: { tough: 1, cool: 1, beauty: 1, cute: 1, clever: 1 },
    skills: {
      brawl: 2,
      channel: 2,
      clash: 2,
      evasion: 2,
      alert: 2,
      athletic: 2,
      nature: 1,
      stealth: 1,
      charm: 1,
      etiquette: 1,
      intimidate: 1,
      perform: 1,
    },
    knownMoveIds: ['azione'],
    statuses: [],
    ...overrides,
  });
  const mkMove = (
    overrides: Partial<import('../types').MoveData> = {},
  ): import('../types').MoveData => ({
    id: 'azione',
    name: 'Tackle',
    nameIt: 'Azione',
    type: 'Normal',
    category: 'Physical',
    power: 3,
    accuracyAttributes: ['dexterity'],
    accuracySkills: ['brawl'],
    damageAttributes: ['strength'],
    target: 'single',
    effectIt: 'Attacco fisico base.',
    ...overrides,
  });

  it('subtracts Confusion (rank-based) and Curse (-1) success penalties on damage rolls and preserves min 1 base damage', () => {
    const sp = mkSpecies('normal-mon', ['Normal']);
    const defender = mkMon({
      instanceId: 'def-1',
      nickname: 'Rattata',
      attributes: { strength: 2, dexterity: 2, vitality: 1, special: 2, insight: 2 },
    });
    const move = mkMove({ power: 4 });

    // Starter rank Confusion (-1) + Curse (-1) => -2 total successes
    const confusedCursedStarter = mkMon({
      rank: 'starter',
      isCursed: true,
      statuses: [{ id: 'confusion', roundsElapsed: 0, treatmentSuccesses: 0 }],
    });
    const bdStarter = calculateDamagePool(
      {
        attacker: confusedCursedStarter,
        attackerSpecies: sp,
        defender,
        defenderSpecies: sp,
        move,
        defenseMode: 'videogame',
      },
      typeChart,
    );
    expect(bdStarter.damageConfusionPenalty).toBe(1);
    expect(bdStarter.damageCursedPenalty).toBe(1);

    // Roll 4 successes => 4 - 1 (Confusion) - 1 (Curse) = 2 net successes
    const resStarter = resolveDamageRollWithDice(
      {
        attacker: confusedCursedStarter,
        attackerSpecies: sp,
        defender,
        defenderSpecies: sp,
        move,
        defenseMode: 'videogame',
      },
      typeChart,
      bdStarter,
      { dice: [6, 6, 5, 4, 1, 1], successes: 4, diceCount: 6 },
    );
    expect(resStarter.rolledSuccesses).toBe(2);
    expect(resStarter.finalDamage).toBe(2);
    expect(resStarter.formulaSummaryText).toContain('−1 Confusione');
    expect(resStarter.formulaSummaryText).toContain('−1 Maledizione');

    // Master rank Confusion (-3) reduces 2 rolled successes to 0 net successes, still deals min 1 base damage [p. 65]
    const confusedMaster = mkMon({
      rank: 'master',
      statuses: [{ id: 'confusion', roundsElapsed: 0, treatmentSuccesses: 0 }],
    });
    const resMinOne = rollDamage(
      {
        attacker: confusedMaster,
        attackerSpecies: sp,
        defender,
        defenderSpecies: sp,
        move,
        defenseMode: 'videogame',
      },
      typeChart,
      seqRng([6, 6, 1, 1, 1, 1, 1, 1]),
    );
    expect(resMinOne.breakdown.damageConfusionPenalty).toBe(3);
    expect(resMinOne.rolledSuccesses).toBe(0);
    expect(resMinOne.baseDamage).toBe(1);
    expect(resMinOne.finalDamage).toBe(1);
    expect(resMinOne.formulaSummaryText).toContain('−3 Confusione');
    expect(resMinOne.formulaSummaryText).toContain('(min 1 danno base)');
  });

  it('subtracts -1 Curse success penalty in rollPokemonManeuver and notes it in summaryText', () => {
    const sp = mkSpecies('normal-mon', ['Normal']);
    const normalMon = mkMon({ isCursed: false });
    const cursedMon = mkMon({ isCursed: true });

    // 2 successes rolled: normal passes grapple (req 1 => 2 net), cursed loses 1 (2 - 1 = 1 net)
    const normalRes = rollPokemonManeuver(
      normalMon,
      sp,
      'grapple',
      'videogame',
      seqRng([6, 6, 1, 1, 1, 1]),
    );
    const cursedRes = rollPokemonManeuver(
      cursedMon,
      sp,
      'grapple',
      'videogame',
      seqRng([6, 6, 1, 1, 1, 1]),
    );
    expect(normalRes.netSuccesses).toBe(2);
    expect(cursedRes.netSuccesses).toBe(1);
    expect(cursedRes.summaryText).toContain('−1 Maledizione');
    expect(normalRes.summaryText).not.toContain('Maledizione');

    // 1 success rolled with Curse => 0 net => fails grapple (req 1)
    const cursedFail = rollPokemonManeuver(
      cursedMon,
      sp,
      'grapple',
      'videogame',
      seqRng([6, 1, 1, 1, 1, 1]),
    );
    expect(cursedFail.netSuccesses).toBe(0);
    expect(cursedFail.succeeded).toBe(false);
  });

  it('replaces existing Disabled move when inflictStatus receives a different disabledMoveId', () => {
    const sp = mkSpecies('normal-mon', ['Normal']);
    const first = inflictStatus(mkMon(), sp, 'disabled', {
      disabledMoveId: 'fulmine',
    });
    expect(first.applied).toBe(true);
    expect(first.updatedPokemon.statuses).toHaveLength(1);
    expect(first.updatedPokemon.statuses[0]?.disabledMoveId).toBe('fulmine');

    // Same move blocked
    const sameMove = inflictStatus(first.updatedPokemon, sp, 'disabled', {
      disabledMoveId: 'fulmine',
    });
    expect(sameMove.applied).toBe(false);
    expect(sameMove.updatedPokemon.statuses[0]?.disabledMoveId).toBe('fulmine');

    // Different move replaces prior disabled entry and keeps only 1 disabled status
    const replaced = inflictStatus(first.updatedPokemon, sp, 'disabled', {
      disabledMoveId: 'attacco-rapido',
    });
    expect(replaced.applied).toBe(true);
    const disabledEntries = replaced.updatedPokemon.statuses.filter(
      (s) => s.id === 'disabled',
    );
    expect(disabledEntries).toHaveLength(1);
    expect(disabledEntries[0]?.disabledMoveId).toBe('attacco-rapido');

    // Backward compatibility: omitting disabledMoveId when already disabled still returns applied: false
    const legacyDup = inflictStatus(replaced.updatedPokemon, sp, 'disabled');
    expect(legacyDup.applied).toBe(false);
  });

  it('rolls Infatuation recovery with max(Loyalty, Insight) + rank bonus and actsNormallyThisRound at 3+ without curing', () => {
    // Master rank gives +2 skillRollBonusDice; loyalty 4 > insight 2 => pool = 4 + 2 = 6
    const monLoyalty = mkMon({
      rank: 'master',
      loyalty: 4,
      attributes: { strength: 3, dexterity: 3, vitality: 3, special: 3, insight: 2 },
      statuses: [{ id: 'infatuation', roundsElapsed: 0, treatmentSuccesses: 0 }],
    });
    const passRoll = rollStatusRecovery(
      monLoyalty,
      'infatuation',
      seqRng([6, 6, 5, 1, 1, 1]),
    );
    expect(passRoll.roll.diceCount).toBe(6);
    expect(passRoll.cured).toBe(false);
    expect(passRoll.actsNormallyThisRound).toBe(true);
    expect(passRoll.updatedPokemon.statuses.some((s) => s.id === 'infatuation')).toBe(true);

    const failRoll = rollStatusRecovery(
      monLoyalty,
      'infatuation',
      seqRng([6, 5, 1, 1, 1, 1]),
    );
    expect(failRoll.roll.diceCount).toBe(6);
    expect(failRoll.cured).toBe(false);
    expect(failRoll.actsNormallyThisRound).toBe(false);

    // Insight 4 > Loyalty 1, starter rank (+0) => pool = 4
    const monInsight = mkMon({
      rank: 'starter',
      loyalty: 1,
      attributes: { strength: 3, dexterity: 3, vitality: 3, special: 3, insight: 4 },
      isInfatuated: true,
      statuses: [],
    });
    const legacyPass = rollStatusRecovery(
      monInsight,
      'infatuation',
      seqRng([6, 6, 6, 1]),
    );
    expect(legacyPass.roll.diceCount).toBe(4);
    expect(legacyPass.cured).toBe(false);
    expect(legacyPass.actsNormallyThisRound).toBe(true);
  });

  it('applies automatic Holding Back for Infatuated attackers unless overridden and clears both fields with Mental Herb', () => {
    const sp = mkSpecies('normal-mon', ['Normal']);
    const defender = mkMon({
      instanceId: 'def-2',
      nickname: 'Bidoof',
      attributes: { strength: 2, dexterity: 2, vitality: 1, special: 2, insight: 2 },
    });
    const moveWithChance = mkMove({
      power: 4,
      chanceEffects: [{ dice: 3, status: 'paralysis', descriptionIt: 'Paralisi' }],
    });

    const infatuatedAttacker = mkMon({
      statuses: [{ id: 'infatuation', roundsElapsed: 0, treatmentSuccesses: 0 }],
    });

    // Automatic Holding Back: no crit bonus dice, half damage, no chance effects, soft warning emitted
    const heldBackRes = rollDamage(
      {
        attacker: infatuatedAttacker,
        attackerSpecies: sp,
        defender,
        defenderSpecies: sp,
        move: moveWithChance,
        defenseMode: 'videogame',
        isCriticalHit: true,
      },
      typeChart,
      seqRng([6, 6, 6, 6, 6, 6, 6, 6]),
    );
    expect(heldBackRes.breakdown.criticalBonus).toBe(0);
    expect(heldBackRes.breakdown.infatuationHoldBackApplied).toBe(true);
    expect(heldBackRes.breakdown.warningIt).toContain('Infatuazione');
    expect(heldBackRes.chanceResults).toHaveLength(0);
    expect(heldBackRes.finalDamage).toBe(Math.floor(heldBackRes.baseDamage / 2));
    expect(heldBackRes.formulaSummaryText).toContain('Infatuazione: Trattenuto ½');

    // Legacy isInfatuated boolean also triggers automatic Holding Back
    const legacyInfatuated = mkMon({ isInfatuated: true, statuses: [] });
    const legacyHeldBack = rollDamage(
      {
        attacker: legacyInfatuated,
        attackerSpecies: sp,
        defender,
        defenderSpecies: sp,
        move: moveWithChance,
        defenseMode: 'videogame',
        isCriticalHit: true,
      },
      typeChart,
      seqRng([6, 6, 6, 6, 6, 6, 6, 6]),
    );
    expect(legacyHeldBack.breakdown.criticalBonus).toBe(0);
    expect(legacyHeldBack.chanceResults).toHaveLength(0);

    // Master override bypasses Holding Back (crit bonus restored, full damage, chance effects active)
    const overriddenRes = rollDamage(
      {
        attacker: infatuatedAttacker,
        attackerSpecies: sp,
        defender,
        defenderSpecies: sp,
        move: moveWithChance,
        defenseMode: 'videogame',
        isCriticalHit: true,
        masterOverride: true,
      },
      typeChart,
      seqRng([6, 6, 6, 6, 6, 6, 6, 6, 6, 6]),
    );
    expect(overriddenRes.breakdown.criticalBonus).toBe(2);
    expect(overriddenRes.breakdown.warningIt).toBeUndefined();
    expect(overriddenRes.chanceResults).toHaveLength(1);
    expect(overriddenRes.finalDamage).toBe(overriddenRes.baseDamage);

    // Explicit bypassInfatuationHoldBack flag also bypasses Holding Back
    const bypassedRes = rollDamage(
      {
        attacker: infatuatedAttacker,
        attackerSpecies: sp,
        defender,
        defenderSpecies: sp,
        move: moveWithChance,
        defenseMode: 'videogame',
        isCriticalHit: true,
        bypassInfatuationHoldBack: true,
      },
      typeChart,
      seqRng([6, 6, 6, 6, 6, 6, 6, 6, 6, 6]),
    );
    expect(bypassedRes.breakdown.criticalBonus).toBe(2);
    expect(bypassedRes.chanceResults).toHaveLength(1);

    // Mental Herb clears both statuses ('infatuation') and legacy isInfatuated
    const herbMon = mkMon({
      heldItem: 'mentalerba',
      isInfatuated: true,
      statuses: [
        { id: 'infatuation', roundsElapsed: 0, treatmentSuccesses: 0 },
        { id: 'burn1', roundsElapsed: 0, treatmentSuccesses: 0 },
      ],
    });
    const herbRes = tryTriggerMentalHerb(herbMon);
    expect(herbRes.triggered).toBe(true);
    expect(herbRes.clearedEffects).toContain('infatuation');
    expect(herbRes.updatedPokemon.isInfatuated).toBe(false);
    expect(
      herbRes.updatedPokemon.statuses.some((s) => s.id === 'infatuation'),
    ).toBe(false);
    expect(herbRes.updatedPokemon.statuses.some((s) => s.id === 'burn1')).toBe(
      true,
    );

    // Mental Herb also triggers when only statuses has 'infatuation' (without legacy boolean)
    const statusOnlyHerbMon = mkMon({
      heldItem: 'mentalerba',
      statuses: [{ id: 'infatuation', roundsElapsed: 0, treatmentSuccesses: 0 }],
    });
    const statusOnlyHerbRes = tryTriggerMentalHerb(statusOnlyHerbMon);
    expect(statusOnlyHerbRes.triggered).toBe(true);
    expect(statusOnlyHerbRes.clearedEffects).toContain('infatuation');
    expect(
      statusOnlyHerbRes.updatedPokemon.statuses.some((s) => s.id === 'infatuation'),
    ).toBe(false);
  });
});

describe('Corebook v3.0 ITA alignment: Defense caps, Tailwind non-stacking, and Rare Candy helpers', () => {
  const speciesMap = Object.fromEntries(
    (pokedexData as PokemonSpecies[]).map((s) => [s.id, s]),
  ) as Record<string, PokemonSpecies>;
  const movesMap = Object.fromEntries(
    (movesData as MoveData[]).map((m) => [m.id, m]),
  ) as Record<string, MoveData>;
  const itemsMap = Object.fromEntries(
    (itemsData as ItemData[]).map((i) => [i.id, i]),
  ) as Record<string, ItemData>;
  const typeChart = typeChartData as TypeChart;

  const mkSpecies = (overrides: Partial<PokemonSpecies> = {}): PokemonSpecies => ({
    ...speciesMap.pikachu,
    id: 'test-cap-mon',
    dexNumber: 999,
    name: 'TestCapMon',
    types: ['Normal'],
    baseHp: 4,
    attributes: {
      strength: { min: 2, max: 6 },
      dexterity: { min: 2, max: 6 },
      vitality: { min: 2, max: 6 },
      special: { min: 2, max: 6 },
      insight: { min: 2, max: 6 },
    },
    abilities: ['none'],
    evolutiveStage: 'Final',
    suggestedRank: 'starter',
    learnset: [],
    ...overrides,
  });

  const mkMon = (overrides: Partial<PokemonInstance> = {}): PokemonInstance => ({
    instanceId: 'mon-align-1',
    speciesId: 'test-cap-mon',
    nickname: 'TestCapMon',
    rank: 'starter',
    abilityId: 'none',
    nature: 'Seria',
    attributes: { strength: 3, dexterity: 3, vitality: 3, special: 3, insight: 3 },
    socialAttributes: { tough: 1, cool: 1, beauty: 1, cute: 1, clever: 1 },
    skills: {},
    currentHp: 10,
    currentWill: 6,
    knownMoveIds: [],
    trainingPoints: 10,
    statuses: [],
    happiness: 2,
    loyalty: 2,
    ...overrides,
  });

  const sampleMove = Object.values(movesMap)[0];
  const physMove: MoveData = {
    ...sampleMove,
    id: 'test-phys',
    name: 'Test Physical',
    type: 'Normal',
    category: 'Physical',
    power: 3,
    target: 'single',
    effectIt: '',
  };

  const specMove: MoveData = {
    ...sampleMove,
    id: 'test-spec',
    name: 'Test Special',
    type: 'Normal',
    category: 'Special',
    power: 3,
    target: 'single',
    effectIt: '',
  };

  it('enforces Corebook Defense/Sp.Defense caps across Starter, Champion, Mega, Master overrides, weather, cover, and Marvel Scale', () => {
    const rockSp = mkSpecies({ id: 'test-rock', types: ['Rock'] });
    const iceSp = mkSpecies({ id: 'test-ice', types: ['Ice'] });
    const attacker = mkMon({ instanceId: 'atk-1' });
    const attackerSp = mkSpecies({ id: 'atk-sp' });

    // Starter rank: cap is 10 even with +3 move mod, Grassy Terrain Peloderba, and cover
    const starterDefender = mkMon({
      speciesId: 'test-ice',
      rank: 'starter',
      abilityId: 'peloderba',
      attributes: { strength: 2, dexterity: 2, vitality: 8, special: 2, insight: 8 },
    });
    const starterDerived = calculateDerivedStats(
      starterDefender,
      iceSp,
      'videogame',
      { defense: 3, spDefense: 3 },
      { terrain: 'grassy' },
    );
    expect(starterDerived.effectiveDefense).toBe(10);
    expect(starterDerived.effectiveSpDefense).toBe(10);

    // Combat weather (Snow +1 Def for Ice), cover (+2), and Marvel Scale (+2) stay capped at 10 for Starter/Master
    const starterSnowCover = calculateDamagePool(
      {
        attacker,
        attackerSpecies: attackerSp,
        defender: mkMon({
          speciesId: 'test-ice',
          rank: 'master',
          abilityId: 'pelledura',
          attributes: { strength: 2, dexterity: 2, vitality: 7, special: 2, insight: 7 },
        }),
        defenderSpecies: iceSp,
        move: physMove,
        defenseMode: 'videogame',
        weather: 'snow',
        defenderCover: 'half',
      },
      typeChart,
    );
    expect(starterSnowCover.targetDefenseValue).toBe(10);

    const starterMarvelScale = calculateDamagePool(
      {
        attacker,
        attackerSpecies: attackerSp,
        defender: mkMon({
          speciesId: 'test-ice',
          rank: 'starter',
          abilityId: 'pelledura',
          attributes: { strength: 2, dexterity: 2, vitality: 9, special: 2, insight: 5 },
          statuses: [{ id: 'burn1', roundsElapsed: 0, treatmentSuccesses: 0 }],
        }),
        defenderSpecies: iceSp,
        move: physMove,
        defenseMode: 'videogame',
      },
      typeChart,
    );
    expect(starterMarvelScale.targetDefenseValue).toBe(10);

    const starterSandstormRock = calculateDamagePool(
      {
        attacker,
        attackerSpecies: attackerSp,
        defender: mkMon({
          speciesId: 'test-rock',
          rank: 'master',
          attributes: { strength: 2, dexterity: 2, vitality: 7, special: 2, insight: 7 },
        }),
        defenderSpecies: rockSp,
        move: specMove,
        defenseMode: 'videogame',
        weather: 'sandstorm',
        defenderCover: 'half',
      },
      typeChart,
    );
    expect(starterSandstormRock.targetDefenseValue).toBe(10);

    // Champion rank: cap is 12 in calculateDerivedStats and combat.ts weather/cover/Marvel Scale
    const champSandstormRock = calculateDamagePool(
      {
        attacker,
        attackerSpecies: attackerSp,
        defender: mkMon({
          speciesId: 'test-rock',
          rank: 'champion', // flatStatBonus +3, attributeLimitBonus +2 -> cap 12
          attributes: { strength: 2, dexterity: 2, vitality: 8, special: 2, insight: 8 },
        }),
        defenderSpecies: rockSp,
        move: specMove,
        defenseMode: 'videogame',
        weather: 'sandstorm',
        defenderCover: 'threeQuarters',
      },
      typeChart,
    );
    expect(champSandstormRock.targetDefenseValue).toBe(12);

    const champMarvelScale = calculateDamagePool(
      {
        attacker,
        attackerSpecies: attackerSp,
        defender: mkMon({
          speciesId: 'test-ice',
          rank: 'champion',
          abilityId: 'pelledura',
          attributes: { strength: 2, dexterity: 2, vitality: 8, special: 2, insight: 5 },
          statuses: [{ id: 'poison', roundsElapsed: 0, treatmentSuccesses: 0 }],
        }),
        defenderSpecies: iceSp,
        move: physMove,
        defenseMode: 'videogame',
        weather: 'snow',
      },
      typeChart,
    );
    expect(champMarvelScale.targetDefenseValue).toBe(12);

    // Mega Evolution: uncapped Defense/Sp.Defense in calculateDerivedStats and combat.ts
    const megaDefender = mkMon({
      speciesId: 'test-ice',
      rank: 'master', // flatStatBonus +3
      abilityId: 'pelledura',
      attributes: { strength: 2, dexterity: 2, vitality: 9, special: 2, insight: 9 },
      statuses: [{ id: 'burn1', roundsElapsed: 0, treatmentSuccesses: 0 }],
    });
    const megaTransform = { kind: 'mega' as const, megaTargetSpeciesId: 'test-ice-mega' };
    const megaDerived = calculateDerivedStats(
      megaDefender,
      iceSp,
      'videogame',
      { defense: 2, spDefense: 2 },
      { activeTransform: megaTransform },
    );
    expect(megaDerived.effectiveDefense).toBe(16);
    expect(megaDerived.effectiveSpDefense).toBe(14);

    const megaCombat = calculateDamagePool(
      {
        attacker,
        attackerSpecies: attackerSp,
        defender: megaDefender,
        defenderSpecies: iceSp,
        defenderModifiers: { defense: 2 },
        defenderTransform: megaTransform,
        move: physMove,
        defenseMode: 'videogame',
        weather: 'snow', // +1
        defenderCover: 'half', // +2
      },
      typeChart,
    );
    // base 12 + move 2 = 14, + snow 1 + cover 2 + marvel-scale 2 = 19 (uncapped)
    expect(megaCombat.targetDefenseValue).toBe(19);

    // Master override: higher baseDefense (> 10) is preserved as cap floor on Starter-Master
    const masterOverrideMon = mkMon({
      speciesId: 'test-rock',
      rank: 'starter',
      attributes: { strength: 2, dexterity: 2, vitality: 11, special: 2, insight: 11 },
    });
    const overrideDerived = calculateDerivedStats(
      masterOverrideMon,
      rockSp,
      'videogame',
    );
    expect(overrideDerived.baseDefense).toBe(11);
    expect(overrideDerived.effectiveDefense).toBe(11);
    expect(overrideDerived.effectiveSpDefense).toBe(11);

    const overrideCombat = calculateDamagePool(
      {
        attacker,
        attackerSpecies: attackerSp,
        defender: masterOverrideMon,
        defenderSpecies: rockSp,
        move: specMove,
        defenseMode: 'videogame',
        weather: 'sandstorm',
      },
      typeChart,
    );
    expect(overrideCombat.targetDefenseValue).toBe(11);
  });

  it('prevents Tailwind from stacking with Dexterity moves or held items while still stacking with Abilities and applying before Paralysis', () => {
    const baseMon = mkMon({
      attributes: { strength: 2, dexterity: 4, vitality: 2, special: 2, insight: 2 },
    });

    // Tailwind (+2) alone -> +2
    expect(
      getEffectivePhysicalAttribute(baseMon, 'dexterity', undefined, {
        tailwindActive: true,
      }),
    ).toBe(6);

    // Tailwind (+2) + Agility (+2) -> takes max(+2, +2) = +2 (not +4)
    expect(
      getEffectivePhysicalAttribute(baseMon, 'dexterity', { dexterity: 2 }, {
        tailwindActive: true,
      }),
    ).toBe(6);

    // Tailwind (+2) + higher move boost (+3) -> takes max(+2, +3) = +3
    expect(
      getEffectivePhysicalAttribute(baseMon, 'dexterity', { dexterity: 3 }, {
        tailwindActive: true,
      }),
    ).toBe(7);

    // Tailwind (+2) + +1 Dexterity held item -> takes max(+2, +1) = +2 (not +3)
    const testDexItemId = '__test-dex-plus-1__';
    HELD_ITEM_EFFECTS[testDexItemId] = { bonusDexterity: 1 };
    try {
      const itemMon = mkMon({
        attributes: { strength: 2, dexterity: 4, vitality: 2, special: 2, insight: 2 },
        heldItem: testDexItemId,
      });
      expect(
        getEffectivePhysicalAttribute(itemMon, 'dexterity', undefined, {
          tailwindActive: true,
        }),
      ).toBe(6);
    } finally {
      delete HELD_ITEM_EFFECTS[testDexItemId];
    }

    // Tailwind (+2) + Ferropalla (-1) -> +2 - 1 = +1
    const ironBallMon = mkMon({
      attributes: { strength: 2, dexterity: 4, vitality: 2, special: 2, insight: 2 },
      heldItem: 'ferropalla',
    });
    expect(
      getEffectivePhysicalAttribute(ironBallMon, 'dexterity', undefined, {
        tailwindActive: true,
      }),
    ).toBe(5);

    // Tailwind (+2) + Clorofilla (+2 in Sunny) -> +4 (Abilities stack with Tailwind)
    const chloroMon = mkMon({
      abilityId: 'clorofilla',
      attributes: { strength: 2, dexterity: 4, vitality: 2, special: 2, insight: 2 },
    });
    expect(
      getEffectivePhysicalAttribute(chloroMon, 'dexterity', undefined, {
        weather: 'sunny',
        tailwindActive: true,
      }),
    ).toBe(8);

    // Tailwind (+2) + Paralysis (-2) applies before Paralysis and after clamping to cap 10
    const highDexParalyzed = mkMon({
      rank: 'starter',
      attributes: { strength: 2, dexterity: 9, vitality: 2, special: 2, insight: 2 },
      statuses: [{ id: 'paralysis', roundsElapsed: 0, treatmentSuccesses: 0 }],
    });
    // 9 + 2 = 11 -> clamp to 10 -> Paralysis -2 => 8
    expect(
      getEffectivePhysicalAttribute(highDexParalyzed, 'dexterity', undefined, {
        tailwindActive: true,
      }),
    ).toBe(8);
  });

  it('preserves permanent Rare Candy points across getEffectiveAttributeMax, evolvePokemon, retrainPokemon, and Vitamin cap checks', () => {
    const pikachu = speciesMap.pikachu;
    const raichu = speciesMap.raichu;
    const mon = createPokemonFromSpecies(pikachu, 'ace', movesMap);
    const baseMaxStr = getEffectiveAttributeMax(pikachu, mon.rank, 'strength');
    mon.attributes.strength = baseMaxStr;

    const trainer = normalizeTrainer({
      inventory: { 'caramella-rara': 1, proteina: 1 },
    });
    const candyRes = applyItemToPokemon(
      trainer,
      mon,
      pikachu,
      itemsMap['caramella-rara'],
      'videogame',
      { targetAttribute: 'strength' },
    );
    expect(candyRes.ok).toBe(true);
    const boostedMon = candyRes.updatedPokemon;
    expect(boostedMon.attributes.strength).toBe(baseMaxStr + 1);
    expect(getSanitizedRareCandyBoost(boostedMon, 'strength')).toBe(1);
    expect(getEffectiveAttributeMax(pikachu, boostedMon.rank, 'strength')).toBe(baseMaxStr);
    expect(
      getEffectiveAttributeMax(pikachu, boostedMon.rank, 'strength', boostedMon),
    ).toBe(baseMaxStr + 1);

    // Vitamin cap check respects Rare Candy-raised cap (at baseMaxStr + 1 it is at cap,
    // while below baseMaxStr + 1 a Vitamin can still reach the raised cap)
    const vitAtCap = applyItemToPokemon(
      candyRes.updatedTrainer,
      boostedMon,
      pikachu,
      itemsMap.proteina,
      'videogame',
    );
    expect(vitAtCap.ok).toBe(false);
    expect(vitAtCap.warningCode).toBe('vitamin_attribute_cap');

    const belowRaisedCapMon: PokemonInstance = {
      ...boostedMon,
      attributes: { ...boostedMon.attributes, strength: baseMaxStr },
    };
    const vitBelowRaisedCap = applyItemToPokemon(
      candyRes.updatedTrainer,
      belowRaisedCapMon,
      pikachu,
      itemsMap.proteina,
      'videogame',
    );
    expect(vitBelowRaisedCap.ok).toBe(true);
    expect(vitBelowRaisedCap.updatedPokemon.attributes.strength).toBe(baseMaxStr + 1);

    // Evolution without freeRetrain preserves Rare Candy boost above new species/rank cap
    const evoKeep = evolvePokemon(boostedMon, pikachu, raichu, 'videogame', {
      freeRetrain: false,
    });
    expect(evoKeep.ok).toBe(true);
    const raichuBaseMaxStr = getEffectiveAttributeMax(raichu, boostedMon.rank, 'strength');
    const trainedStr = baseMaxStr - pikachu.attributes.strength.min;
    const expectedEvoKeepStr = Math.min(
      raichuBaseMaxStr + 1,
      raichu.attributes.strength.min + 1 + trainedStr,
    );
    expect(evoKeep.updatedPokemon.attributes.strength).toBe(expectedEvoKeepStr);
    expect(evoKeep.updatedPokemon.attributes.strength).toBeGreaterThanOrEqual(
      getEffectiveAttributeMin(evoKeep.updatedPokemon, raichu, 'strength'),
    );
    expect(evoKeep.updatedPokemon.rareCandyBoosts).toEqual({ strength: 1 });
    expect(evoKeep.updatedPokemon.rareCandyUsedCount).toBe(1);

    // Evolution with freeRetrain keeps Rare Candy point on top of new species min
    const evoRetrain = evolvePokemon(boostedMon, pikachu, raichu, 'videogame', {
      freeRetrain: true,
    });
    expect(evoRetrain.ok).toBe(true);
    expect(evoRetrain.updatedPokemon.attributes.strength).toBe(
      raichu.attributes.strength.min + 1,
    );
    expect(evoRetrain.updatedPokemon.attributes.strength).toBe(
      getEffectiveAttributeMin(evoRetrain.updatedPokemon, raichu, 'strength'),
    );
    expect(getSpentPoints(evoRetrain.updatedPokemon, raichu).attributePointsSpent).toBe(0);
    expect(evoRetrain.updatedPokemon.rareCandyBoosts).toEqual({ strength: 1 });
    expect(evoRetrain.updatedPokemon.rareCandyUsedCount).toBe(1);

    // Retraining preserves permanent Rare Candy point and keeps attribute >= effective min
    const retrainRes = retrainPokemon(boostedMon, pikachu, 'videogame', {
      spendTp: false,
    });
    expect(retrainRes.ok).toBe(true);
    expect(retrainRes.updatedPokemon.attributes.strength).toBe(
      pikachu.attributes.strength.min + 1,
    );
    expect(retrainRes.updatedPokemon.attributes.strength).toBe(
      getEffectiveAttributeMin(retrainRes.updatedPokemon, pikachu, 'strength'),
    );
    expect(getSpentPoints(retrainRes.updatedPokemon, pikachu).attributePointsSpent).toBe(0);
    expect(retrainRes.updatedPokemon.rareCandyBoosts).toEqual({ strength: 1 });
    expect(retrainRes.updatedPokemon.rareCandyUsedCount).toBe(1);
  });
});

describe('Engine Boundary Guards (NaN, Empty Inputs, OHKO, RNG, and Invalid Ranks)', () => {
  it('guards resolveOneHpSurvival and applyDamageToPokemon against NaN/Infinity damage and drops HP to 0 on unblocked OHKO hits', () => {
    const pikachu = speciesMap.pikachu;
    const defender = createPokemonFromSpecies(pikachu, 'starter', movesMap, {
      defenseMode: 'videogame',
      nickname: 'PikaGuard',
    });
    defender.currentHp = 5;

    const nanSurvival = resolveOneHpSurvival(defender, pikachu, Number.NaN, 'videogame');
    expect(Number.isFinite(nanSurvival.resultingHp)).toBe(true);
    expect(nanSurvival.resultingHp).toBe(5);
    expect(nanSurvival.survivedAtOneHp).toBe(false);

    const infDamageRes = applyDamageToPokemon(
      defender,
      pikachu,
      Number.POSITIVE_INFINITY,
      'videogame',
      { isLethal: true },
    );
    expect(infDamageRes.actualDamage).toBe(0);
    expect(infDamageRes.updatedPokemon.currentHp).toBe(5);
    expect(Number.isFinite(infDamageRes.updatedPokemon.lethalDamage ?? 0)).toBe(true);

    const nanDamageRes = applyDamageToPokemon(defender, pikachu, Number.NaN, 'videogame');
    expect(nanDamageRes.actualDamage).toBe(0);
    expect(Number.isFinite(nanDamageRes.updatedPokemon.currentHp)).toBe(true);
    expect(nanDamageRes.updatedPokemon.currentHp).toBe(5);
    expect(nanDamageRes.fainted).toBe(false);

    const withSub: PokemonInstance = { ...defender, substituteHp: 3 };
    const nanSubRes = applyDamageToPokemon(withSub, pikachu, Number.NaN, 'videogame');
    expect(nanSubRes.absorbedBySubstitute).toBe(true);
    expect(nanSubRes.remainingSubstituteHp).toBe(3);
    expect(nanSubRes.actualDamage).toBe(0);

    // Unblocked OHKO with incomingDamage < defender.currentHp must drop resultingHp to 0
    const ohkoSurvival = resolveOneHpSurvival(defender, pikachu, 1, 'videogame', {
      isOhko: true,
    });
    expect(ohkoSurvival.survivedAtOneHp).toBe(false);
    expect(ohkoSurvival.resultingHp).toBe(0);

    const ohkoApplied = applyDamageToPokemon(defender, pikachu, 1, 'videogame', {
      isOhko: true,
    });
    expect(ohkoApplied.updatedPokemon.currentHp).toBe(0);
    expect(ohkoApplied.actualDamage).toBe(5);
    expect(ohkoApplied.fainted).toBe(true);

    // OHKO still allows Sturdy / Focus Sash / Focus Band to trigger survival at 1 HP
    const sturdyDef: PokemonInstance = {
      ...defender,
      abilityId: 'sturdy',
      sturdyUsedThisScene: false,
    };
    const sturdyOhko = resolveOneHpSurvival(sturdyDef, pikachu, 1, 'videogame', {
      isOhko: true,
    });
    expect(sturdyOhko.survivedAtOneHp).toBe(true);
    expect(sturdyOhko.resultingHp).toBe(1);
    expect(sturdyOhko.triggeredBy).toBe('sturdy');

    const sashDef: PokemonInstance = { ...defender, heldItem: 'focalnastro' };
    const sashOhko = resolveOneHpSurvival(sashDef, pikachu, 1, 'videogame', {
      isOhko: true,
    });
    expect(sashOhko.survivedAtOneHp).toBe(true);
    expect(sashOhko.resultingHp).toBe(1);
    expect(sashOhko.triggeredBy).toBe('focus-sash');
  });

  it('guards calculateAccuracyPool when accuracyAttributes or accuracySkills arrays are empty', () => {
    const pikachu = speciesMap.pikachu;
    const attacker = createPokemonFromSpecies(pikachu, 'starter', movesMap, {
      defenseMode: 'videogame',
      nickname: 'Sparky',
    });
    const baseMove = movesMap.azione ?? moves[0];

    const emptyAttrMove: MoveData = { ...baseMove, accuracyAttributes: [] };
    const attrBreakdown = calculateAccuracyPool({
      attacker,
      attackerSpecies: pikachu,
      move: emptyAttrMove,
      actionNumber: 1,
      defenseMode: 'videogame',
    });
    expect(Number.isFinite(attrBreakdown.dicePool)).toBe(true);
    expect(attrBreakdown.attributeValue).toBe(0);
    expect(attrBreakdown.formulaText).not.toContain('NaN');
    expect(attrBreakdown.formulaText).not.toContain('undefined');

    const emptySkillMove: MoveData = { ...baseMove, accuracySkills: [] };
    const skillBreakdown = calculateAccuracyPool({
      attacker,
      attackerSpecies: pikachu,
      move: emptySkillMove,
      actionNumber: 1,
      defenseMode: 'videogame',
    });
    expect(Number.isFinite(skillBreakdown.dicePool)).toBe(true);
    expect(skillBreakdown.skillValue).toBe(0);
    expect(skillBreakdown.formulaText).not.toContain('NaN');
    expect(skillBreakdown.formulaText).not.toContain('undefined');

    const bothEmptyMove: MoveData = {
      ...baseMove,
      accuracyAttributes: [],
      accuracySkills: [],
    };
    const bothBreakdown = calculateAccuracyPool({
      attacker,
      attackerSpecies: pikachu,
      move: bothEmptyMove,
      actionNumber: 1,
      defenseMode: 'videogame',
    });
    expect(Number.isFinite(bothBreakdown.dicePool)).toBe(true);
    expect(bothBreakdown.attributeValue).toBe(0);
    expect(bothBreakdown.skillValue).toBe(0);
    expect(bothBreakdown.formulaText).not.toContain('NaN');
    expect(bothBreakdown.formulaText).not.toContain('undefined');
  });

  it('clamps malformed rng outputs in resolveContactStatusAbilities (effect-spore) without undefined statuses', () => {
    const bulbasaur = speciesMap.bulbasaur;
    const attacker = {
      ...createPokemonFromSpecies(bulbasaur, 'starter', movesMap, {
        defenseMode: 'videogame',
        nickname: 'Attaccante',
      }),
      abilityId: 'blaze',
    };
    const defender = {
      ...createPokemonFromSpecies(bulbasaur, 'starter', movesMap, {
        defenseMode: 'videogame',
        nickname: 'Difensore',
      }),
      abilityId: 'effect-spore',
    };

    for (const badChoiceRoll of [-1, Number.NaN, Number.POSITIVE_INFINITY, 5]) {
      let callCount = 0;
      const res = resolveContactStatusAbilities({
        attacker,
        attackerTypes: ['Normal'],
        defender,
        defenderTypes: ['Grass'],
        move: { category: 'Physical', isRanged: false },
        rng: () => {
          callCount += 1;
          // First 3 rolls are the 3 chance dice (0.99 => die 6 => triggered), 4th roll picks status
          return callCount <= 3 ? 0.99 : badChoiceRoll;
        },
      });
      expect(['paralysis', 'poison', 'sleep']).toContain(res.attackerStatus);
      expect(res.defenderAbilityTriggered).toBe('Spargispora');
      expect(res.logs.join(' ')).not.toContain('undefined');
    }
  });

  it('clamps malformed rng outputs and handles empty arrays in pickFrom and generateQuickLootForRank', () => {
    expect(pickFrom([], () => 0.5)).toBeUndefined();
    expect(pickFrom(['a', 'b', 'c'], () => Number.NaN)).toBe('a');
    expect(pickFrom(['a', 'b', 'c'], () => -10)).toBe('a');
    expect(pickFrom(['a', 'b', 'c'], () => 5)).toBe('c');
    expect(pickFrom(['a', 'b', 'c'], () => Number.POSITIVE_INFINITY)).toBe('a');

    const catalog = [
      { id: 'pozione', nameIt: 'Pozione', price: 200 },
      { id: 'superpozione', nameIt: 'Superpozione', price: 500 },
    ];
    for (const badRng of [
      () => Number.NaN,
      () => -2,
      () => 3,
      () => Number.POSITIVE_INFINITY,
    ]) {
      const loot = generateQuickLootForRank('starter', catalog, badRng);
      expect(Number.isFinite(loot.money)).toBe(true);
      expect(loot.money).toBeGreaterThanOrEqual(150);
      expect(loot.money).toBeLessThanOrEqual(450);
      expect(Number.isFinite(loot.itemQty)).toBe(true);
      expect(loot.itemQty).toBeGreaterThanOrEqual(1);
      expect(loot.itemQty).toBeLessThanOrEqual(2);
      expect(loot.itemId).toBeTruthy();
      expect(loot.summaryIt).not.toContain('NaN');
    }

    const fallbackLoot = generateQuickLootForRank(
      'unknown-rank' as RankId,
      [],
      () => Number.NaN,
    );
    expect(Number.isFinite(fallbackLoot.money)).toBe(true);
    expect(fallbackLoot.itemId).toBe('poke-ball');
  });

  it('guards non-finite rounds and handles empty or all-KO rosters in turnTracker', () => {
    expect(createDefaultTurnTracker(Number.NaN).round).toBe(1);
    expect(createDefaultTurnTracker(Number.POSITIVE_INFINITY).round).toBe(1);
    expect(createDefaultTurnTracker(-5).round).toBe(1);

    const emptyTracker = rollTurnTrackerInitiatives([], { round: Number.NaN });
    expect(emptyTracker.active).toBe(false);
    expect(emptyTracker.round).toBe(1);
    expect(emptyTracker.activeTurnRefId).toBeNull();
    expect(emptyTracker.entries).toEqual([]);

    const allKoTracker = rollTurnTrackerInitiatives(
      [
        {
          refId: 'ko-1',
          displayName: 'KoUno',
          side: 'players',
          baseInitiative: 4,
          currentHp: 0,
        },
        {
          refId: 'ko-2',
          displayName: 'KoDue',
          side: 'foes',
          baseInitiative: 5,
          currentHp: 0,
        },
      ],
      { round: Number.NaN, rng: seqRng([3, 4]) },
    );
    expect(allKoTracker.active).toBe(true);
    expect(allKoTracker.round).toBe(1);
    expect(allKoTracker.activeTurnRefId).toBeNull();

    const nextFromNan = startNextRoundInTracker(
      { ...allKoTracker, round: Number.NaN },
      { 'ko-1': 0, 'ko-2': 0 },
      { nextRound: Number.NaN, rng: seqRng([2, 5]) },
    );
    expect(nextFromNan.round).toBe(1);
    expect(nextFromNan.activeTurnRefId).toBeNull();

    const nextDefaultFromNan = startNextRoundInTracker(
      { ...allKoTracker, round: Number.NaN },
      { 'ko-1': 0, 'ko-2': 0 },
      { rng: seqRng([2, 5]) },
    );
    expect(nextDefaultFromNan.round).toBe(1);
  });

  it('handles empty contest rosters and multi-level tie-breakers in computeContestStandings', () => {
    const emptyContest = createContestState({
      title: 'Gara Vuota',
      category: 'beauty',
      rank: 'starter',
      participants: [],
    });
    expect(emptyContest.participants).toEqual([]);
    expect(computeContestStandings(emptyContest)).toEqual([]);

    expect(() => rollContestIntroduction(emptyContest, 'missing-id')).toThrow(
      /Partecipante non trovato/,
    );
    const appealRes = rollContestAppeal(emptyContest, {
      participantId: 'missing-id',
      move: movesMap.azione ?? moves[0],
    });
    expect(appealRes.ok).toBe(false);
    expect(appealRes.contest.participants).toEqual([]);

    const tieContest = createContestState({
      title: 'Spareggio',
      category: 'cool',
      rank: 'standard',
      participants: [
        {
          id: 'p-zeta',
          refId: 'r1',
          name: 'Zubat',
          speciesId: 'zubat',
          ownerName: 'A',
          socialStats: { tough: 2, cool: 2, beauty: 2, cute: 2, clever: 2 },
          performSkill: 2,
        },
        {
          id: 'p-alfa',
          refId: 'r2',
          name: 'Abra',
          speciesId: 'abra',
          ownerName: 'B',
          socialStats: { tough: 2, cool: 2, beauty: 2, cute: 2, clever: 2 },
          performSkill: 2,
        },
        {
          id: 'p-appeal',
          refId: 'r3',
          name: 'Charmander',
          speciesId: 'charmander',
          ownerName: 'C',
          socialStats: { tough: 2, cool: 2, beauty: 2, cute: 2, clever: 2 },
          performSkill: 2,
        },
        {
          id: 'p-intro',
          refId: 'r4',
          name: 'Bulbasaur',
          speciesId: 'bulbasaur',
          ownerName: 'D',
          socialStats: { tough: 2, cool: 2, beauty: 2, cute: 2, clever: 2 },
          performSkill: 2,
        },
        {
          id: 'p-top',
          refId: 'r5',
          name: 'Eevee',
          speciesId: 'eevee',
          ownerName: 'E',
          socialStats: { tough: 2, cool: 2, beauty: 2, cute: 2, clever: 2 },
          performSkill: 2,
        },
      ],
    });
    // Set scores to exercise all 4 sort levels: totalScore -> appealScore -> introScore -> name (it)
    tieContest.participants = tieContest.participants.map((p) => {
      if (p.id === 'p-top') return { ...p, totalScore: 10, appealScore: 6, introScore: 4 };
      if (p.id === 'p-appeal') return { ...p, totalScore: 8, appealScore: 6, introScore: 2 };
      if (p.id === 'p-intro') return { ...p, totalScore: 8, appealScore: 4, introScore: 4 };
      if (p.id === 'p-zeta') return { ...p, totalScore: 8, appealScore: 4, introScore: 3 };
      return { ...p, totalScore: 8, appealScore: 4, introScore: 3 }; // p-alfa ('Abra' < 'Zubat')
    });

    const standings = computeContestStandings(tieContest);
    expect(standings.map((p) => p.id)).toEqual([
      'p-top',
      'p-appeal',
      'p-intro',
      'p-alfa',
      'p-zeta',
    ]);
  });

  it('safely falls back on unrecognized ranks in getEffectiveAttributeMax and getEvolutionReadiness', () => {
    const charmander = speciesMap.charmander;
    expect(
      getEffectiveAttributeMax(charmander, 'invalid-rank' as RankId, 'strength'),
    ).toBe(charmander.attributes.strength.max);

    const badSuggestedSpecies: PokemonSpecies = {
      ...charmander,
      suggestedRank: 'invalid-rank' as RankId,
    };
    const starterChar = createPokemonFromSpecies(charmander, 'starter', movesMap, {
      defenseMode: 'videogame',
      nickname: 'Char',
    });
    starterChar.trainingPoints = 0;

    // Invalid species.suggestedRank must NOT shift requiredRankIdx to 0 ('starter')
    const readinessBadSuggested = getEvolutionReadiness(
      starterChar,
      badSuggestedSpecies,
      pokedex,
      undefined,
      { allowLegacyTriggers: true },
    );
    expect(readinessBadSuggested.isReady).toBe(false);
    expect(readinessBadSuggested.requiredRank).not.toBe('starter');

    // Invalid pokemon.rank must NOT throw TypeError
    const badPokemonRank: PokemonInstance = {
      ...starterChar,
      rank: 'corrupted-rank' as RankId,
    };
    const readinessBadMon = getEvolutionReadiness(
      badPokemonRank,
      charmander,
      pokedex,
      undefined,
      { allowLegacyTriggers: true },
    );
    expect(readinessBadMon.isReady).toBe(false);
    expect(readinessBadMon.summaryIt).toBeTruthy();
  });
});

describe('Direct Coverage for Externally Called Engine Exports', () => {
  it('covers createEmptyBattlefield and createEmptyTransformation defaults', () => {
    const bf = createEmptyBattlefield();
    expect(bf.terrain).toBe('none');
    expect(bf.attackerHazards).toEqual([]);
    expect(bf.defenderHazards).toEqual([]);
    expect(bf.attackerScreens).toEqual([]);
    expect(bf.defenderScreens).toEqual([]);
    expect(bf.attackerMustRecharge).toBe(false);
    expect(bf.defenderMustRecharge).toBe(false);

    const tx = createEmptyTransformation();
    expect(tx).toEqual({ kind: 'none', zMoveUsed: false, synchroUsed: false });
  });

  it('covers getRankIndex and getNextRank across valid and invalid ranks', () => {
    expect(getRankIndex('starter')).toBe(0);
    expect(getRankIndex('champion')).toBe(RANK_ORDER.length - 1);
    expect(getRankIndex('nonexistent' as RankId)).toBe(-1);

    expect(getNextRank('starter')).toBe('rookie');
    expect(getNextRank('champion')).toBeNull();
    expect(getNextRank('nonexistent' as RankId)).toBeNull();
  });

  it('covers normalizePokedexTracker deduplication and caught-implies-seen invariant', () => {
    expect(normalizePokedexTracker(undefined)).toEqual({
      seenSpeciesIds: [],
      caughtSpeciesIds: [],
    });
    expect(
      normalizePokedexTracker({
        seenSpeciesIds: ['pikachu', 'pikachu', '  bulbasaur  ', ''],
        caughtSpeciesIds: ['charmander', 'charmander'],
      }),
    ).toEqual({
      seenSpeciesIds: ['pikachu', 'bulbasaur', 'charmander'],
      caughtSpeciesIds: ['charmander'],
    });
  });

  it('covers getEffectiveTypesWithEnvironment for sprinklers and normal challenges', () => {
    expect(getEffectiveTypesWithEnvironment(['Fire', 'Flying'], 'sprinklers')).toEqual([
      'Water',
    ]);
    expect(getEffectiveTypesWithEnvironment(['Fire', 'Flying'], 'none')).toEqual([
      'Fire',
      'Flying',
    ]);
    expect(getEffectiveTypesWithEnvironment(['Grass'], undefined)).toEqual(['Grass']);
  });

  it('covers isExtremeWeather for extreme and standard weather values', () => {
    expect(isExtremeWeather('harsh-sunlight')).toBe(true);
    expect(isExtremeWeather('heavy-rain')).toBe(true);
    expect(isExtremeWeather('strong-winds')).toBe(true);
    expect(isExtremeWeather('sunny')).toBe(false);
    expect(isExtremeWeather('rain')).toBe(false);
    expect(isExtremeWeather('none')).toBe(false);
    expect(isExtremeWeather(undefined)).toBe(false);
  });

  it('covers getHeldItemEffect with built-in catalog and custom itemsMap overrides', () => {
    expect(getHeldItemEffect(undefined)).toBeUndefined();
    expect(getHeldItemEffect('unknown-item-id')).toBeUndefined();
    expect(getHeldItemEffect('focalnastro')?.focusSash).toBe(true);
    const customMap: Record<string, ItemData> = {
      'custom-lens': {
        id: 'custom-lens',
        nameIt: 'Lente Custom',
        category: 'held',
        price: 1000,
        effectIt: 'Test',
        heldEffect: { wideLens: true },
      },
    };
    expect(getHeldItemEffect('custom-lens', customMap)?.wideLens).toBe(true);
  });

  it('covers getTotalVitaminsUsed across physical boosts, defenses, hp, and will', () => {
    const pikachu = speciesMap.pikachu;
    const mon = createPokemonFromSpecies(pikachu, 'starter', movesMap, {
      defenseMode: 'videogame',
      nickname: 'VitMon',
    });
    expect(getTotalVitaminsUsed(mon)).toBe(0);

    const boosted: PokemonInstance = {
      ...mon,
      vitaminBoosts: { strength: 2, dexterity: 1 },
      vitaminDefenseBonus: 1,
      vitaminSpDefenseBonus: 1,
      vitaminHpBonus: 2,
      vitaminWillBonus: 1,
    };
    expect(getTotalVitaminsUsed(boosted)).toBe(7);

    // Legacy vitaminHpBonus values divide by VITAMIN_HP_BONUS_AMOUNT (2) with Math.ceil and guard non-finite/negative values
    expect(getTotalVitaminsUsed({ ...mon, vitaminHpBonus: 0 })).toBe(0);
    expect(getTotalVitaminsUsed({ ...mon, vitaminHpBonus: 1 })).toBe(1);
    expect(getTotalVitaminsUsed({ ...mon, vitaminHpBonus: 2 })).toBe(1);
    expect(getTotalVitaminsUsed({ ...mon, vitaminHpBonus: 3 })).toBe(2);
    expect(getTotalVitaminsUsed({ ...mon, vitaminHpBonus: 4 })).toBe(2);
    expect(getTotalVitaminsUsed({ ...mon, vitaminHpBonus: -2 })).toBe(0);
    expect(getTotalVitaminsUsed({ ...mon, vitaminHpBonus: Number.NaN })).toBe(0);

    // activeVitamins takes precedence over legacy vitaminHpBonus
    expect(
      getTotalVitaminsUsed({
        ...mon,
        vitaminHpBonus: 4,
        activeVitamins: [
          { itemId: 'ps-su', target: 'hp', amount: 2, daysRemaining: 15 },
        ],
      }),
    ).toBe(1);
  });

  it('covers parseEvolutionInfo for speed, happiness, item, trade, and final stage', () => {
    const base = speciesMap.charmander;
    const fastStone = parseEvolutionInfo({
      ...base,
      evolutionInfoIt: 'Rapido, richiede Pietra Tuono',
    });
    expect(fastStone.speed).toBe('fast');
    expect(fastStone.suggestedTpCost).toBe(10);
    expect(fastStone.requiresItem).toBe(true);

    const slowHappyTrade = parseEvolutionInfo({
      ...base,
      evolutionInfoIt: 'Lento, Felicità 4 o Scambio',
    });
    expect(slowHappyTrade.speed).toBe('slow');
    expect(slowHappyTrade.suggestedTpCost).toBe(50);
    expect(slowHappyTrade.requiresHappiness).toBe(true);
    expect(slowHappyTrade.requiresTrade).toBe(true);

    const finalStage = parseEvolutionInfo({
      ...base,
      evolutiveStage: 'Final',
      evolutionInfoIt: '',
    });
    expect(finalStage.speed).toBeNull();
    expect(finalStage.suggestedTpCost).toBe(0);
  });

  it('covers getCombatantSide, getAlliesOf, and getFoesOf for multi-battle sides', () => {
    const sides = resolveBattleSides({
      attackerId: 'a1',
      defenderId: 'f1',
      battlefield: {
        ...createEmptyBattlefield(),
        extraAttackerIds: ['a2'],
        extraDefenderIds: ['f2'],
      },
    });
    expect(getCombatantSide('a1', sides)).toBe('ally');
    expect(getCombatantSide('f2', sides)).toBe('foe');
    expect(getCombatantSide('ghost', sides)).toBeNull();

    expect(getAlliesOf('a1', sides)).toEqual(['a2']);
    expect(getAlliesOf('a1', sides, true)).toEqual(['a1', 'a2']);
    expect(getAlliesOf('ghost', sides)).toEqual([]);

    expect(getFoesOf('a1', sides)).toEqual(['f1', 'f2']);
    expect(getFoesOf('f1', sides)).toEqual(['a1', 'a2']);
    expect(getFoesOf('ghost', sides)).toEqual([]);
  });

  it('covers getMegaFormsForSpecies and getGigamaxFormsForSpecies lookups', () => {
    const charizard = speciesMap.charizard;
    expect(getMegaFormsForSpecies(charizard, undefined)).toEqual([]);
    expect(getGigamaxFormsForSpecies(charizard, [])).toEqual([]);

    const syntheticDex: PokemonSpecies[] = [
      charizard,
      { ...charizard, id: 'mega-charizard-x', name: 'Mega Charizard X' },
      { ...charizard, id: 'charizard-gmax', name: 'Charizard Gigamax' },
      speciesMap.pikachu,
    ];
    expect(getMegaFormsForSpecies(charizard, syntheticDex).map((s) => s.id)).toEqual([
      'mega-charizard-x',
    ]);
    expect(
      getGigamaxFormsForSpecies(charizard, syntheticDex).map((s) => s.id),
    ).toEqual(['charizard-gmax']);
  });
});

describe('Corebook v3.0 stacking abilities & Type immunity bypass', () => {
  const makeMon = (overrides: Partial<PokemonInstance> = {}): PokemonInstance => ({
    ...createPokemonFromSpecies(speciesMap.charmander, 'standard', {}),
    nickname: 'Tester',
    abilityId: 'statico',
    ...overrides,
  });

  const makeBaseArena = (): import('../types').ArenaState => ({
    round: 1,
    attackerId: 'atk-1',
    defenderId: 'def-1',
    attackerActionNumber: 1,
    defenderActionNumber: 1,
    attackerModifiers: {},
    defenderModifiers: {},
    attackerModifierChannels: {},
    defenderModifierChannels: {},
    battlefield: createEmptyBattlefield(),
    combatLog: [],
  });

  it('distingue applyStackingStatChange (+3 cumulabile) da applyNonStackingStatChange (non cumulabile)', () => {
    // Normal non-stacking moves/items stay at highest single delta (+1)
    const ns1 = applyNonStackingStatChange(undefined, 'strength', 1);
    const ns2 = applyNonStackingStatChange(ns1.next, 'strength', 1, ns1.netValue);
    expect(ns1.netValue).toBe(1);
    expect(ns2.netValue).toBe(1);
    expect(ns2.changed).toBe(false);

    // Stacking helper accumulates 0 -> +1 -> +2 -> +3 and caps at +3
    const st1 = applyStackingStatChange(undefined, 'strength', 1);
    const st2 = applyStackingStatChange(st1.next, 'strength', 1, st1.netValue);
    const st3 = applyStackingStatChange(st2.next, 'strength', 1, st2.netValue);
    const st4 = applyStackingStatChange(st3.next, 'strength', 1, st3.netValue);
    expect(st1.netValue).toBe(1);
    expect(st2.netValue).toBe(2);
    expect(st3.netValue).toBe(3);
    expect(st4.netValue).toBe(3);
    expect(st4.changed).toBe(false);

    // applyStatDeltaMapWithAbilities without stacking remains non-stacking
    const logs: string[] = [];
    const mon = makeMon({ nickname: 'NormalMon', abilityId: 'erbaiuto' });
    let arena = makeBaseArena();
    arena = applyStatDeltaMapWithAbilities({
      arena,
      targetSide: 'attacker',
      targetPokemon: mon,
      changes: { strength: 1 },
      isSelfInflicted: true,
      logs,
    });
    arena = applyStatDeltaMapWithAbilities({
      arena,
      targetSide: 'attacker',
      targetPokemon: mon,
      changes: { strength: 1 },
      isSelfInflicted: true,
      logs,
    });
    expect(arena.attackerModifiers.strength).toBe(1);
  });

  it('Acceleratore cumula +1 Destrezza a fine Round fino a +3 e si ferma al 4° Round', () => {
    const blaziken = makeMon({
      nickname: 'Blaziken',
      speciesId: 'charmander',
      abilityId: 'acceleratore',
      currentHp: 10,
    });
    const ninjask = makeMon({
      nickname: 'Ninjask',
      speciesId: 'bulbasaur',
      abilityId: 'acceleratore',
      currentHp: 10,
    });
    let arena = makeBaseArena();

    for (const expected of [1, 2, 3, 3]) {
      const tick = applyEndOfRoundTickInArena({
        arena,
        weather: 'none',
        attacker: blaziken,
        defender: ninjask,
        attackerSpecies: speciesMap.charmander,
        defenderSpecies: speciesMap.bulbasaur,
      });
      arena = tick.nextArena;
      expect(arena.attackerModifiers.dexterity).toBe(expected);
      expect(arena.defenderModifiers.dexterity).toBe(expected);
      expect(arena.attackerModifierChannels?.dexterity?.buff).toBe(expected);
      expect(arena.defenderModifierChannels?.dexterity?.buff).toBe(expected);
    }
  });

  it('Giustizia cumula +1 Forza su colpi di tipo Buio fino a +3 e si ferma al 4° colpo', () => {
    const attacker = makeMon({
      nickname: 'Umbreon',
      speciesId: 'charmander',
      abilityId: 'sincronismo',
      currentHp: 10,
    });
    const justifiedDef = makeMon({
      nickname: 'Lucario',
      speciesId: 'bulbasaur',
      abilityId: 'giustizia',
      currentHp: 10,
    });
    const darkMove: MoveData = {
      ...(movesData[0] as unknown as MoveData),
      id: 'morso',
      nameIt: 'Morso',
      type: 'Dark',
      category: 'Physical',
      power: 2,
      accuracyAttributes: ['dexterity'],
      accuracySkills: ['brawl'],
      damageAttributes: ['strength'],
      target: 'single',
      effectIt: '',
      isRanged: false,
      isLethal: false,
    };

    const dmgRoll = rollDamage(
      {
        attacker,
        defender: justifiedDef,
        attackerSpecies: speciesMap.charmander,
        defenderSpecies: speciesMap.bulbasaur,
        move: darkMove,
        defenseMode: 'videogame',
      },
      typeChart,
      () => 0.9,
    );
    expect(dmgRoll.defenderStatBoosts?.strength).toBe(1);
    expect(dmgRoll.defenderStatBoostsStacking).toBe(true);

    let arena = makeBaseArena();
    for (const expected of [1, 2, 3, 3]) {
      const res = resolveCombatHitResolutionState({
        arena,
        weather: 'none',
        payload: {
          attackerPokemon: attacker,
          defenderPokemon: justifiedDef,
          move: darkMove,
          netDamage: Math.max(1, dmgRoll.finalDamage),
          damageResult: {
            defenderStatBoosts: dmgRoll.defenderStatBoosts,
            defenderStatBoostsStacking: dmgRoll.defenderStatBoostsStacking,
          },
          attackerSide: 'attacker',
        },
      });
      arena = res.nextArena;
      expect(arena.defenderModifiers.strength).toBe(expected);
      expect(arena.defenderModifierChannels?.strength?.buff).toBe(expected);
    }
  });

  it('Rompiforma, Piroturbina e Teravolt ignorano le immunità di Tipo in getTypeEffectiveness, danno, Scontro e preview', () => {
    const groundSpecies: PokemonSpecies = {
      ...speciesMap.bulbasaur,
      id: 'test-ground',
      name: 'TestGround',
      types: ['Ground'],
    };
    const ghostSpecies: PokemonSpecies = {
      ...speciesMap.bulbasaur,
      id: 'test-ghost',
      name: 'TestGhost',
      types: ['Ghost'],
    };
    const electricMove: MoveData = {
      ...(movesData[0] as unknown as MoveData),
      id: 'fulmine',
      nameIt: 'Fulmine',
      type: 'Electric',
      category: 'Special',
      power: 3,
      accuracyAttributes: ['dexterity'],
      accuracySkills: ['channel'],
      damageAttributes: ['special'],
      target: 'single',
      effectIt: '',
      isRanged: true,
      isLethal: false,
    };
    const normalMove: MoveData = {
      ...(movesData[0] as unknown as MoveData),
      id: 'azione',
      nameIt: 'Azione',
      type: 'Normal',
      category: 'Physical',
      power: 2,
      accuracyAttributes: ['dexterity'],
      accuracySkills: ['brawl'],
      damageAttributes: ['strength'],
      target: 'single',
      effectIt: '',
      isRanged: false,
      isLethal: false,
    };

    // 1. Direct getTypeEffectiveness check
    expect(getTypeEffectiveness('Electric', ['Ground'], typeChart).immune).toBe(true);
    expect(
      getTypeEffectiveness('Electric', ['Ground'], typeChart, undefined, undefined, undefined, true)
        .immune,
    ).toBe(false);
    expect(getTypeEffectiveness('Normal', ['Ghost'], typeChart).immune).toBe(true);
    expect(
      getTypeEffectiveness('Normal', ['Ghost'], typeChart, undefined, undefined, undefined, true)
        .immune,
    ).toBe(false);

    const groundDef = makeMon({
      nickname: 'GroundDef',
      speciesId: groundSpecies.id,
      abilityId: 'sabbiavelo',
    });
    const ghostDef = makeMon({
      nickname: 'GhostDef',
      speciesId: ghostSpecies.id,
      abilityId: 'levitazione',
    });

    // Baseline non-bypass attacker remains immune
    const normalAtk = makeMon({
      nickname: 'NormalAtk',
      speciesId: 'charmander',
      abilityId: 'aiutofuoco',
    });
    const basePool = calculateDamagePool(
      {
        attacker: normalAtk,
        defender: groundDef,
        attackerSpecies: speciesMap.charmander,
        defenderSpecies: groundSpecies,
        move: electricMove,
        defenseMode: 'videogame',
      },
      typeChart,
    );
    expect(basePool.immune).toBe(true);
    expect(basePool.finalDicePool).toBe(0);
    expect(
      getMoveEffectivenessPreview(electricMove, groundDef, groundSpecies, typeChart, {
        attackerAbilityId: normalAtk.abilityId,
      }).immune,
    ).toBe(true);

    // All three bypass abilities: Rompiforma, Piroturbina, Teravolt
    for (const abilityId of ['rompiforma', 'piroturbina', 'teravolt']) {
      const bypassAtk = makeMon({
        nickname: abilityId,
        speciesId: 'charmander',
        abilityId,
      });

      // Main damage resolution: Electric vs Ground & Normal vs Ghost
      const electricPool = calculateDamagePool(
        {
          attacker: bypassAtk,
          defender: groundDef,
          attackerSpecies: speciesMap.charmander,
          defenderSpecies: groundSpecies,
          move: electricMove,
          defenseMode: 'videogame',
        },
        typeChart,
      );
      expect(electricPool.immune).toBe(false);
      expect(electricPool.finalDicePool).toBeGreaterThan(0);

      const normalPool = calculateDamagePool(
        {
          attacker: bypassAtk,
          defender: ghostDef,
          attackerSpecies: speciesMap.charmander,
          defenderSpecies: ghostSpecies,
          move: normalMove,
          defenseMode: 'videogame',
        },
        typeChart,
      );
      expect(normalPool.immune).toBe(false);
      expect(normalPool.finalDicePool).toBeGreaterThan(0);

      // Preview: Electric vs Ground & Normal vs Ghost
      const electricPreview = getMoveEffectivenessPreview(
        electricMove,
        groundDef,
        groundSpecies,
        typeChart,
        { attackerAbilityId: abilityId },
      );
      expect(electricPreview.immune).toBe(false);

      const normalPreview = getMoveEffectivenessPreview(
        normalMove,
        ghostDef,
        ghostSpecies,
        typeChart,
        { attackerAbilityId: abilityId },
      );
      expect(normalPreview.immune).toBe(false);

      // Clash resolution: attacker with bypass hits Ground defender with Electric move
      const clashRes = resolveReaction(
        'clash',
        groundDef,
        groundSpecies,
        speciesMap.charmander,
        1,
        electricMove,
        'videogame',
        typeChart,
        {
          clashMove: normalMove,
          attacker: bypassAtk,
        },
        () => 0.9,
      );
      expect(clashRes.succeeded).toBe(true);
      expect(clashRes.clashDamageToDefender).toBeGreaterThan(0);

      // Baseline Clash without bypass: Electric move deals 0 clash damage to Ground defender
      const baseClashRes = resolveReaction(
        'clash',
        groundDef,
        groundSpecies,
        speciesMap.charmander,
        1,
        electricMove,
        'videogame',
        typeChart,
        {
          clashMove: normalMove,
          attacker: normalAtk,
        },
        () => 0.9,
      );
      expect(baseClashRes.succeeded).toBe(true);
      expect(baseClashRes.clashDamageToDefender).toBe(0);

      // Unignorable defender abilities remain protected
      expect(
        getDefenderEffectiveAbilityForAttack(bypassAtk, { abilityId: 'prism-armor' }),
      ).toBe('prism-armor');
      expect(
        getDefenderEffectiveAbilityForAttack(bypassAtk, { abilityId: 'fantasmanto' }),
      ).toBe('fantasmanto');
    }
  });
});

describe('Corebook v3.0 [p. 616] Dynamax/Gigamax Extra HP shield pool, individual Gigamax eligibility & Max immunities', () => {
  it('absorbs damage in dynamaxExtraHp after Substitute, overflows cleanly to currentHp, and deletes dynamaxExtraHp without undefined', () => {
    const charizard = createPokemonFromSpecies(
      speciesMap.charizard,
      'expert',
      movesMap,
    );
    const baseMaxHp = calculateDerivedStats(
      charizard,
      speciesMap.charizard,
      'videogame',
    ).maxHp;

    const dyna = activateDynamax(
      charizard,
      speciesMap.charizard,
      'videogame',
      false,
    );
    expect(dyna.ok).toBe(true);
    expect(dyna.updatedPokemon.currentHp).toBe(baseMaxHp);
    expect(dyna.updatedPokemon.dynamaxExtraHp).toBe(6);

    // 1. Substitute absorbs before dynamaxExtraHp
    const withSub: PokemonInstance = { ...dyna.updatedPokemon, substituteHp: 2 };
    const subHit = applyDamageToPokemon(
      withSub,
      speciesMap.charizard,
      3,
      'videogame',
    );
    expect(subHit.absorbedBySubstitute).toBe(true);
    expect(subHit.substituteBroken).toBe(true);
    expect(subHit.updatedPokemon.dynamaxExtraHp).toBe(6);
    expect(subHit.updatedPokemon.currentHp).toBe(baseMaxHp);

    // 2. Partial damage <= dynamaxExtraHp drains only Extra HP
    const partialHit = applyDamageToPokemon(
      dyna.updatedPokemon,
      speciesMap.charizard,
      4,
      'videogame',
    );
    expect(partialHit.actualDamage).toBe(0);
    expect(partialHit.absorbedByDynamaxExtraHp).toBe(4);
    expect(partialHit.remainingDynamaxExtraHp).toBe(2);
    expect(partialHit.updatedPokemon.dynamaxExtraHp).toBe(2);
    expect(partialHit.updatedPokemon.currentHp).toBe(baseMaxHp);

    // 3. Expiration with remaining Extra HP discards remaining shield and preserves regular HP
    const expAfterPartial = tickTransformationEndOfRound(
      partialHit.updatedPokemon,
      speciesMap.charizard,
      'videogame',
      { ...dyna.transform, roundsRemaining: 1 },
    );
    expect(expAfterPartial.transform.kind).toBe('none');
    expect(expAfterPartial.updatedPokemon.currentHp).toBe(baseMaxHp);
    expect('dynamaxExtraHp' in expAfterPartial.updatedPokemon).toBe(false);

    // 4. Overflow damage depletes dynamaxExtraHp (deleted key) and spills only remainder to currentHp
    const overflowHit = applyDamageToPokemon(
      partialHit.updatedPokemon,
      speciesMap.charizard,
      5,
      'videogame',
    );
    expect(overflowHit.absorbedByDynamaxExtraHp).toBe(2);
    expect(overflowHit.remainingDynamaxExtraHp).toBe(0);
    expect(overflowHit.actualDamage).toBe(3);
    expect(overflowHit.updatedPokemon.currentHp).toBe(baseMaxHp - 3);
    expect('dynamaxExtraHp' in overflowHit.updatedPokemon).toBe(false);

    // 5. Expiration after overflow preserves remaining regular HP without extra subtraction
    const expAfterOverflow = tickTransformationEndOfRound(
      overflowHit.updatedPokemon,
      speciesMap.charizard,
      'videogame',
      { ...dyna.transform, roundsRemaining: 1 },
    );
    expect(expAfterOverflow.updatedPokemon.currentHp).toBe(baseMaxHp - 3);
    expect('dynamaxExtraHp' in expAfterOverflow.updatedPokemon).toBe(false);
  });

  it('expires legacy Dynamax saves safely without subtracting bonusToRemove from regular HP', () => {
    const pika = createPokemonFromSpecies(speciesMap.pikachu, 'standard', movesMap);
    const baseMaxHp = calculateDerivedStats(
      pika,
      speciesMap.pikachu,
      'videogame',
    ).maxHp;

    // Legacy save with currentHp > baseMaxHp and no dynamaxExtraHp -> clamps to baseMaxHp
    const legacyOverCap: PokemonInstance = {
      ...pika,
      currentHp: baseMaxHp + 4,
    };
    const expOver = tickTransformationEndOfRound(
      legacyOverCap,
      speciesMap.pikachu,
      'videogame',
      { kind: 'dynamax', roundsRemaining: 1, dynamaxHpBonus: 6 },
    );
    expect(expOver.transform.kind).toBe('none');
    expect(expOver.updatedPokemon.currentHp).toBe(baseMaxHp);
    expect('dynamaxExtraHp' in expOver.updatedPokemon).toBe(false);

    // Legacy save already damaged below baseMaxHp -> preserves regular HP without false KO
    const legacyDamaged: PokemonInstance = {
      ...pika,
      currentHp: Math.max(1, baseMaxHp - 2),
    };
    const expDamaged = tickTransformationEndOfRound(
      legacyDamaged,
      speciesMap.pikachu,
      'videogame',
      { kind: 'dynamax', roundsRemaining: 1, dynamaxHpBonus: 6 },
    );
    expect(expDamaged.updatedPokemon.currentHp).toBe(Math.max(1, baseMaxHp - 2));
  });

  it('gates Gigamax on pokemon.canGigamax and allows Master override with a soft warning', () => {
    const charizard = createPokemonFromSpecies(
      speciesMap.charizard,
      'expert',
      movesMap,
    );
    delete charizard.canGigamax;
    const trainer = normalizeTrainer({
      name: 'Leon',
      inventory: { 'polsino-dynamax': 1, 'dynamax-ball': 1 },
    });

    // Species has a Gigamax form, but specimen lacks canGigamax -> Dynamax mode
    const standardAvail = getAvailableTransformations(
      trainer,
      charizard,
      speciesMap.charizard,
      [movesMap.ember],
      {
        allSpecies: pokedex,
        hasGigamaxForm: true,
        dynamaxSpotActive: true,
      },
    );
    expect(standardAvail.dynamax.available).toBe(true);
    expect(standardAvail.dynamax.isGigamax).toBe(false);
    expect(standardAvail.dynamax.mode).toBe('dynamax');
    expect(standardAvail.dynamax.warningIt).toBeUndefined();

    // Specimen with canGigamax: true -> Gigamax mode without warning
    const gmaxSpecimen: PokemonInstance = { ...charizard, canGigamax: true };
    const gmaxAvail = getAvailableTransformations(
      trainer,
      gmaxSpecimen,
      speciesMap.charizard,
      [movesMap.ember],
      {
        allSpecies: pokedex,
        hasGigamaxForm: true,
        dynamaxSpotActive: true,
      },
    );
    expect(gmaxAvail.dynamax.available).toBe(true);
    expect(gmaxAvail.dynamax.isGigamax).toBe(true);
    expect(gmaxAvail.dynamax.mode).toBe('gigamax');
    expect(gmaxAvail.dynamax.warningIt).toBeUndefined();

    // Master override (allowFreeTransformations) enables Gigamax with a soft warning
    const overrideAvail = getAvailableTransformations(
      trainer,
      charizard,
      speciesMap.charizard,
      [movesMap.ember],
      {
        allSpecies: pokedex,
        hasGigamaxForm: true,
        allowFreeTransformations: true,
      },
    );
    expect(overrideAvail.dynamax.available).toBe(true);
    expect(overrideAvail.dynamax.isGigamax).toBe(true);
    expect(overrideAvail.dynamax.mode).toBe('gigamax');
    expect(overrideAvail.dynamax.warningIt).toContain('Override Master');
  });

  it('enforces all Corebook [p. 616] Max immunities by default and allows masterOverride with warnings', () => {
    const attacker = createPokemonFromSpecies(
      speciesMap.charizard,
      'expert',
      movesMap,
    );
    const defender = createPokemonFromSpecies(
      speciesMap.snorlax ?? speciesMap.pikachu,
      'expert',
      movesMap,
    );
    const defenderSpecies = speciesMap[defender.speciesId];
    const maxTransform = {
      kind: 'dynamax' as const,
      roundsRemaining: 3,
      dynamaxHpBonus: 6,
    };

    expect(isMaxTransformation(maxTransform)).toBe(true);
    expect(isMaxTransformation({ kind: 'mega' })).toBe(false);
    expect(checkMaxImmunity(maxTransform, 'evasion').blocked).toBe(true);
    expect(
      checkMaxImmunity(maxTransform, 'evasion', { masterOverride: true })
        .overriddenByMaster,
    ).toBe(true);

    // 1. resolveReaction blocks Evasion and Clash by default, allows with masterOverride
    const evasionBlocked = resolveReaction(
      'evasion',
      defender,
      defenderSpecies,
      speciesMap.charizard,
      1,
      movesMap.tackle,
      'videogame',
      typeChart,
      { defenderTransform: maxTransform },
      () => 0.9,
    );
    expect(evasionBlocked.allowed).toBe(false);
    expect(evasionBlocked.blockedReason).toContain('Schivata');

    const evasionOverride = resolveReaction(
      'evasion',
      defender,
      defenderSpecies,
      speciesMap.charizard,
      1,
      movesMap.tackle,
      'videogame',
      typeChart,
      { defenderTransform: maxTransform, masterOverride: true },
      () => 0.9,
    );
    expect(evasionOverride.allowed).toBe(true);
    expect(evasionOverride.warningIt).toContain('Override Master');

    const clashBlocked = resolveReaction(
      'clash',
      defender,
      defenderSpecies,
      speciesMap.charizard,
      1,
      movesMap.tackle,
      'videogame',
      typeChart,
      { clashMove: movesMap.tackle, defenderTransform: maxTransform },
      () => 0.9,
    );
    expect(clashBlocked.allowed).toBe(false);
    expect(clashBlocked.blockedReason).toContain('Contrasto');

    const clashOverride = resolveReaction(
      'clash',
      defender,
      defenderSpecies,
      speciesMap.charizard,
      1,
      movesMap.tackle,
      'videogame',
      typeChart,
      {
        clashMove: movesMap.tackle,
        defenderTransform: maxTransform,
        masterOverride: true,
      },
      () => 0.9,
    );
    expect(clashOverride.allowed).toBe(true);
    expect(clashOverride.warningIt).toContain('Override Master');

    // 2. resolvePostMoveEffects blocks Flinch and Trasformazione by default, allows with masterOverride
    const flinchMove = {
      ...movesMap.tackle,
      id: 'bruciapelo',
      nameIt: 'Bruciapelo',
    };
    const flinchBlocked = resolvePostMoveEffects({
      move: flinchMove,
      attacker,
      defender,
      damageDealt: 1,
      weather: 'none',
      defenderTransform: maxTransform,
    });
    expect(flinchBlocked.applyFlinchToDefender).toBe(false);
    expect(flinchBlocked.eventsIt.some((e) => e.includes('Tentennamento'))).toBe(
      true,
    );

    const flinchOverride = resolvePostMoveEffects({
      move: flinchMove,
      attacker,
      defender,
      damageDealt: 1,
      weather: 'none',
      defenderTransform: maxTransform,
      masterOverride: true,
    });
    expect(flinchOverride.applyFlinchToDefender).toBe(true);
    expect(
      flinchOverride.eventsIt.some((e) => e.includes('Override Master')),
    ).toBe(true);

    const transformMove = {
      ...movesMap.growl,
      id: 'trasformazione',
      nameIt: 'Trasformazione',
    };
    const transformBlocked = resolvePostMoveEffects({
      move: transformMove,
      attacker,
      defender,
      damageDealt: 0,
      weather: 'none',
      defenderTransform: maxTransform,
    });
    expect(transformBlocked.triggersTransform).toBeUndefined();
    expect(
      transformBlocked.eventsIt.some((e) => e.includes('Trasformazione')),
    ).toBe(true);

    const transformOverride = resolvePostMoveEffects({
      move: transformMove,
      attacker,
      defender,
      damageDealt: 0,
      weather: 'none',
      defenderTransform: maxTransform,
      masterOverride: true,
    });
    expect(transformOverride.triggersTransform).toBe(true);
    expect(
      transformOverride.eventsIt.some((e) => e.includes('Override Master')),
    ).toBe(true);

    // 3. resolveSpecialDamageFormula & calculateDamagePool block OHKO moves by default, allow with masterOverride
    const guillotineMove = {
      ...movesMap.tackle,
      id: 'ghigliottina',
      nameIt: 'Ghigliottina',
      type: 'Normal' as const,
    };
    const ohkoBlocked = resolveSpecialDamageFormula({
      move: guillotineMove,
      attacker,
      defender,
      defenderSpecies,
      defenseMode: 'videogame',
      defenderTransform: maxTransform,
    });
    expect(ohkoBlocked?.blockedByMaxImmunity).toBe(true);
    expect(ohkoBlocked?.fixedDamage).toBe(0);

    const ohkoPoolBlocked = calculateDamagePool(
      {
        attacker,
        attackerSpecies: speciesMap.charizard,
        defender,
        defenderSpecies,
        move: guillotineMove,
        defenseMode: 'videogame',
        defenderTransform: maxTransform,
      },
      typeChart,
    );
    expect(ohkoPoolBlocked.immune).toBe(true);
    expect(ohkoPoolBlocked.isOhko).toBeUndefined();

    const ohkoPoolOverride = calculateDamagePool(
      {
        attacker,
        attackerSpecies: speciesMap.charizard,
        defender,
        defenderSpecies,
        move: guillotineMove,
        defenseMode: 'videogame',
        defenderTransform: maxTransform,
        masterOverride: true,
      },
      typeChart,
    );
    expect(ohkoPoolOverride.immune).toBe(false);
    expect(ohkoPoolOverride.isOhko).toBe(true);
    expect(ohkoPoolOverride.warningIt).toContain('Override Master');

    // 4. resolveDynamicMoveBonus & calculateDamagePool block weight moves by default, allow with masterOverride
    const grassKnotMove = {
      ...movesMap.ember,
      id: 'laccioerboso',
      nameIt: 'Laccioerboso',
      type: 'Grass' as const,
      power: 2,
    };
    const weightBlocked = resolveDynamicMoveBonus({
      move: grassKnotMove,
      attacker,
      defender,
      attackerSpecies: speciesMap.charizard,
      defenderSpecies: { ...defenderSpecies, weightKg: 250 },
      attackerDexterity: 3,
      defenderDexterity: 2,
      defenderTransform: maxTransform,
    });
    expect(weightBlocked.blockedByMaxImmunity).toBe(true);
    expect(weightBlocked.bonusDice).toBe(0);

    const weightPoolBlocked = calculateDamagePool(
      {
        attacker,
        attackerSpecies: speciesMap.charizard,
        defender,
        defenderSpecies: { ...defenderSpecies, weightKg: 250 },
        move: grassKnotMove,
        defenseMode: 'videogame',
        defenderTransform: maxTransform,
      },
      typeChart,
    );
    expect(weightPoolBlocked.immune).toBe(true);
    expect(weightPoolBlocked.finalDicePool).toBe(0);

    const weightPoolOverride = calculateDamagePool(
      {
        attacker,
        attackerSpecies: speciesMap.charizard,
        defender,
        defenderSpecies: { ...defenderSpecies, weightKg: 250 },
        move: grassKnotMove,
        defenseMode: 'videogame',
        defenderTransform: maxTransform,
        masterOverride: true,
      },
      typeChart,
    );
    expect(weightPoolOverride.immune).toBe(false);
    expect(weightPoolOverride.dynamicBonusDice).toBeGreaterThan(0);
    expect(weightPoolOverride.warningIt).toContain('Override Master');

    // 5. inflictStatus blocks Infatuation by default, allows with masterOverride
    const infatBlocked = inflictStatus(
      defender,
      defenderSpecies,
      'infatuation',
      { activeTransform: maxTransform },
    );
    expect(infatBlocked.applied).toBe(false);
    expect(infatBlocked.blockedReason).toContain('Infatuazione');

    const infatOverride = inflictStatus(
      defender,
      defenderSpecies,
      'infatuation',
      { activeTransform: maxTransform, masterOverride: true },
    );
    expect(infatOverride.applied).toBe(true);
    expect(infatOverride.warningIt).toContain('Override Master');
  });

  it('prevents double-counting in resolveEffectiveMaxHpForPokemon and resolveLeechSeedMaxHp while preserving legacy saves', () => {
    const pika = createPokemonFromSpecies(speciesMap.pikachu, 'standard', movesMap);
    const baseMaxHp = calculateDerivedStats(
      pika,
      speciesMap.pikachu,
      'videogame',
    ).maxHp;
    const dyna = activateDynamax(pika, speciesMap.pikachu, 'videogame', false);

    // New shield model: effective max HP for regular HP bar/caps equals baseMaxHp
    expect(
      resolveEffectiveMaxHpForPokemon(
        dyna.updatedPokemon,
        speciesMap.pikachu,
        baseMaxHp,
        dyna.transform,
      ),
    ).toBe(baseMaxHp);

    // Legacy save (no dynamaxExtraHp, currentHp > baseMaxHp): adds dynamaxHpBonus
    const legacyPika: PokemonInstance = { ...pika, currentHp: baseMaxHp + 6 };
    expect(
      resolveEffectiveMaxHpForPokemon(
        legacyPika,
        speciesMap.pikachu,
        baseMaxHp,
        dyna.transform,
      ),
    ).toBe(baseMaxHp + 6);

    // Leech Seed healing caps regular currentHp at baseMaxHp when dynamaxExtraHp is active
    const seededTarget = {
      ...createPokemonFromSpecies(speciesMap.charmander, 'standard', movesMap),
      isSeeded: true,
    };
    const eor = applyEndOfRoundTickInArena({
      arena: {
        round: 1,
        attackerId: dyna.updatedPokemon.instanceId,
        defenderId: seededTarget.instanceId,
        attackerModifiers: {
          strength: 0,
          dexterity: 0,
          special: 0,
          defense: 0,
          spDefense: 0,
          accuracy: 0,
        },
        defenderModifiers: {
          strength: 0,
          dexterity: 0,
          special: 0,
          defense: 0,
          spDefense: 0,
          accuracy: 0,
        },
        attackerActionNumber: 1,
        defenderActionNumber: 1,
        combatLog: [],
        battlefield: {
          terrain: 'none',
          attackerHazards: [],
          defenderHazards: [],
          attackerScreens: [],
          defenderScreens: [],
          attackerTransform: dyna.transform,
        },
      },
      weather: 'none',
      attacker: dyna.updatedPokemon,
      defender: seededTarget,
      attackerSpecies: speciesMap.pikachu,
      defenderSpecies: speciesMap.charmander,
      attackerTransform: dyna.transform,
      defenseMode: 'videogame',
    });
    expect(eor.updatedAttacker?.currentHp).toBe(baseMaxHp);
  });
});

describe('Corebook v3.0 — Status lifecycle, Ghost-type Curse persistence, and Terastallize status immunities', () => {
  it('classifies temporary conditions vs permanent status problems via shared helpers', () => {
    expect(TEMPORARY_STATUS_IDS.has('confusion')).toBe(true);
    expect(TEMPORARY_STATUS_IDS.has('disabled')).toBe(true);
    expect(TEMPORARY_STATUS_IDS.has('infatuation')).toBe(true);
    expect(TEMPORARY_STATUS_IDS.size).toBe(3);

    expect(isTemporaryStatus('confusion')).toBe(true);
    expect(isTemporaryStatus('disabled')).toBe(true);
    expect(isTemporaryStatus('infatuation')).toBe(true);

    const permanentIds = [
      'burn1',
      'burn2',
      'burn3',
      'paralysis',
      'poison',
      'badlyPoisoned',
      'sleep',
      'frozen',
    ] as const;
    for (const id of permanentIds) {
      expect(isTemporaryStatus(id)).toBe(false);
      expect(
        hasPermanentStatusProblem([
          { id, roundsElapsed: 0, treatmentSuccesses: 0 },
        ]),
      ).toBe(true);
    }

    expect(hasPermanentStatusProblem(undefined)).toBe(false);
    expect(hasPermanentStatusProblem([])).toBe(false);
    expect(
      hasPermanentStatusProblem([
        { id: 'confusion', roundsElapsed: 0, treatmentSuccesses: 0 },
        { id: 'disabled', roundsElapsed: 0, treatmentSuccesses: 0 },
        { id: 'infatuation', roundsElapsed: 0, treatmentSuccesses: 0 },
      ]),
    ).toBe(false);
  });

  it('strips all temporary conditions (confusion, disabled, infatuation) and preserves permanent statuses and isCursed on switch-out and battle end', () => {
    const mon = {
      ...createPokemonFromSpecies(speciesMap.pikachu, 'standard', movesMap),
      isCursed: true,
      statuses: [
        { id: 'confusion' as const, roundsElapsed: 1, treatmentSuccesses: 0 },
        { id: 'disabled' as const, roundsElapsed: 1, treatmentSuccesses: 0 },
        { id: 'infatuation' as const, roundsElapsed: 1, treatmentSuccesses: 0 },
        { id: 'burn1' as const, roundsElapsed: 2, treatmentSuccesses: 0 },
        { id: 'paralysis' as const, roundsElapsed: 1, treatmentSuccesses: 0 },
      ],
    };

    const switched = clearSwitchResetVolatiles(mon);
    expect(switched.statuses.map((s) => s.id)).toEqual(['burn1', 'paralysis']);
    expect(switched.isCursed).toBe(true);

    const afterBattle = cleanPokemonAfterBattle(mon);
    expect(afterBattle.statuses.map((s) => s.id)).toEqual(['burn1', 'paralysis']);
    expect(afterBattle.isCursed).toBe(true);
  });

  it('gates Facciata, Sciagura, Pelledura (marvel-scale), and Guts on permanent status problems only', () => {
    const baseMon = createPokemonFromSpecies(speciesMap.pikachu, 'standard', movesMap);
    const facciataMove = {
      id: 'facciata',
      name: 'Facade',
      nameIt: 'Facciata',
      type: 'Normal' as const,
      category: 'Physical' as const,
      power: 3,
      accuracyAttributes: ['dexterity' as const],
      accuracySkills: ['brawl' as const],
      damageAttr: 'strength' as const,
      target: 'single' as const,
      priority: 0,
      effectIt: '',
    };
    const sciaguraMove = {
      ...facciataMove,
      id: 'sciagura',
      name: 'Hex',
      nameIt: 'Sciagura',
      type: 'Ghost' as const,
      category: 'Special' as const,
      damageAttr: 'special' as const,
    };

    for (const tempId of ['confusion', 'disabled', 'infatuation'] as const) {
      const tempMon: PokemonInstance = {
        ...baseMon,
        abilityId: 'guts',
        statuses: [{ id: tempId, roundsElapsed: 0, treatmentSuccesses: 0 }],
      };
      const facciataTemp = resolveDynamicMoveBonus({
        move: facciataMove,
        attacker: tempMon,
        defender: baseMon,
        attackerDexterity: 3,
        defenderDexterity: 3,
      });
      expect(facciataTemp.bonusDice).toBe(0);
      expect(facciataTemp.ignoreBurnPenalty).toBe(false);

      const sciaguraTemp = resolveDynamicMoveBonus({
        move: sciaguraMove,
        attacker: baseMon,
        defender: tempMon,
        attackerDexterity: 3,
        defenderDexterity: 3,
      });
      expect(sciaguraTemp.bonusDice).toBe(0);

      // Guts should NOT grant +2 Strength on temporary conditions
      const normalStr = getEffectivePhysicalAttribute(
        { ...baseMon, abilityId: 'guts', statuses: [] },
        'strength',
      );
      const tempStr = getEffectivePhysicalAttribute(tempMon, 'strength');
      expect(tempStr).toBe(normalStr);

      // Pelledura (marvel-scale) should NOT grant +2 Defense on temporary conditions
      const marvelBase: PokemonInstance = {
        ...baseMon,
        abilityId: 'marvel-scale',
        statuses: [],
      };
      const marvelTemp: PokemonInstance = {
        ...baseMon,
        abilityId: 'marvel-scale',
        statuses: [{ id: tempId, roundsElapsed: 0, treatmentSuccesses: 0 }],
      };
      const dmgBase = calculateDamagePool(
        {
          attacker: baseMon,
          attackerSpecies: speciesMap.pikachu,
          defender: marvelBase,
          defenderSpecies: speciesMap.pikachu,
          move: facciataMove,
          defenseMode: 'videogame',
        },
        typeChart,
      );
      const dmgTemp = calculateDamagePool(
        {
          attacker: baseMon,
          attackerSpecies: speciesMap.pikachu,
          defender: marvelTemp,
          defenderSpecies: speciesMap.pikachu,
          move: facciataMove,
          defenseMode: 'videogame',
        },
        typeChart,
      );
      expect(dmgTemp.targetDefenseValue).toBe(dmgBase.targetDefenseValue);
    }

    // Permanent status (burn1) MUST trigger Facciata, Sciagura, Guts, and Pelledura
    const burnedMon: PokemonInstance = {
      ...baseMon,
      abilityId: 'guts',
      statuses: [{ id: 'burn1', roundsElapsed: 0, treatmentSuccesses: 0 }],
    };
    const facciataPerm = resolveDynamicMoveBonus({
      move: facciataMove,
      attacker: burnedMon,
      defender: baseMon,
      attackerDexterity: 3,
      defenderDexterity: 3,
    });
    expect(facciataPerm.bonusDice).toBe(3);
    expect(facciataPerm.ignoreBurnPenalty).toBe(true);

    const sciaguraPerm = resolveDynamicMoveBonus({
      move: sciaguraMove,
      attacker: baseMon,
      defender: burnedMon,
      attackerDexterity: 3,
      defenderDexterity: 3,
    });
    expect(sciaguraPerm.bonusDice).toBe(2);

    const baseStr = getEffectivePhysicalAttribute(
      { ...baseMon, abilityId: 'guts', statuses: [] },
      'strength',
    );
    expect(getEffectivePhysicalAttribute(burnedMon, 'strength')).toBe(baseStr + 2);

    const marvelBase: PokemonInstance = {
      ...baseMon,
      abilityId: 'marvel-scale',
      statuses: [],
    };
    const marvelBurned: PokemonInstance = {
      ...baseMon,
      abilityId: 'marvel-scale',
      statuses: [{ id: 'burn1', roundsElapsed: 0, treatmentSuccesses: 0 }],
    };
    const dmgBase = calculateDamagePool(
      {
        attacker: baseMon,
        attackerSpecies: speciesMap.pikachu,
        defender: marvelBase,
        defenderSpecies: speciesMap.pikachu,
        move: facciataMove,
        defenseMode: 'videogame',
      },
      typeChart,
    );
    const dmgBurned = calculateDamagePool(
      {
        attacker: baseMon,
        attackerSpecies: speciesMap.pikachu,
        defender: marvelBurned,
        defenderSpecies: speciesMap.pikachu,
        move: facciataMove,
        defenseMode: 'videogame',
      },
      typeChart,
    );
    expect(dmgBurned.targetDefenseValue).toBe(dmgBase.targetDefenseValue + 2);
  });

  it('clears isCursed via Firestore-safe key deletion in runPokemonCenterRest and applyPokemonCenterHeal for team and PC Box', () => {
    const trainer = normalizeTrainer({ name: 'Red' });
    const teamMon: PokemonInstance = {
      ...createPokemonFromSpecies(speciesMap.pikachu, 'standard', movesMap),
      currentHp: 1,
      isCursed: true,
    };
    const pcMon: PokemonInstance = {
      ...createPokemonFromSpecies(speciesMap.charmander, 'standard', movesMap),
      currentHp: 1,
      isCursed: true,
    };

    const rest = runPokemonCenterRest(trainer, [teamMon], speciesMap, 'videogame');
    expect('isCursed' in rest.updatedTeam[0]).toBe(false);
    expect(rest.updatedTeam[0].isCursed).toBeUndefined();

    const heal = applyPokemonCenterHeal({
      trainer,
      team: [teamMon],
      pcBox: [pcMon],
      speciesMap,
      includePcBox: true,
    });
    expect('isCursed' in heal.team[0]).toBe(false);
    expect('isCursed' in heal.pcBox[0]).toBe(false);
  });

  it('applies -1 Curse penalty (floored at 0) and surfaces Curse notes in rollPokemonSkillCheck and runTrainingSession', () => {
    const alwaysHitRng = () => 0.99; // every d6 rolls 6 (1 success per die)
    const alwaysMissRng = () => 0.01; // every d6 rolls 1 (0 successes)
    const cleanMon = createPokemonFromSpecies(speciesMap.pikachu, 'standard', movesMap);
    const cursedMon: PokemonInstance = { ...cleanMon, isCursed: true };

    const cleanSkill = rollPokemonSkillCheck(
      {
        pokemon: cleanMon,
        species: speciesMap.pikachu,
        defenseMode: 'videogame',
        attribute: 'strength',
        skill: 'brawl',
        requiredSuccesses: 1,
      },
      alwaysHitRng,
    );
    const cursedSkill = rollPokemonSkillCheck(
      {
        pokemon: cursedMon,
        species: speciesMap.pikachu,
        defenseMode: 'videogame',
        attribute: 'strength',
        skill: 'brawl',
        requiredSuccesses: 1,
      },
      alwaysHitRng,
    );
    expect(cursedSkill.cursedPenalty).toBe(1);
    expect(cursedSkill.netSuccesses).toBe(cleanSkill.netSuccesses - 1);
    expect(cursedSkill.summaryText).toContain('Maledizione');

    // Floor at 0 when rolling 0 successes
    const cursedSkillZero = rollPokemonSkillCheck(
      {
        pokemon: cursedMon,
        species: speciesMap.pikachu,
        defenseMode: 'videogame',
        attribute: 'strength',
        skill: 'brawl',
        requiredSuccesses: 1,
      },
      alwaysMissRng,
    );
    expect(cursedSkillZero.netSuccesses).toBe(0);

    const cleanTrain = runTrainingSession(
      cleanMon,
      'strength',
      'brawl',
      1,
      alwaysHitRng,
    );
    const cursedTrain = runTrainingSession(
      cursedMon,
      'strength',
      'brawl',
      1,
      alwaysHitRng,
    );
    expect(cursedTrain.cursedPenalty).toBe(1);
    expect(cursedTrain.netSuccesses).toBe((cleanTrain.netSuccesses ?? 0) - 1);
    expect(cursedTrain.summaryText).toContain('Maledizione');

    // Floor at 0 when training roll gets 0 successes (including retry)
    const cursedTrainZero = runTrainingSession(
      cursedMon,
      'strength',
      'brawl',
      1,
      alwaysMissRng,
    );
    expect(cursedTrainZero.netSuccesses).toBe(0);
    expect(cursedTrainZero.retried).toBe(true);
  });

  it('uses active Terastallize type in getEffectiveStatusTypes, isImmuneToStatus, and inflictStatus', () => {
    const pikaSpecies = speciesMap.pikachu; // Electric
    const charSpecies = speciesMap.charmander; // Fire
    const fireTera = {
      kind: 'terastallize' as const,
      teraType: 'Fire' as const,
      activatedRound: 1,
    };
    const waterTera = {
      kind: 'terastallize' as const,
      teraType: 'Water' as const,
      activatedRound: 1,
    };

    expect(getEffectiveStatusTypes(pikaSpecies)).toEqual(pikaSpecies.types);
    expect(getEffectiveStatusTypes(pikaSpecies, fireTera)).toEqual(['Fire']);

    // Backward compatibility: omitting 3rd param uses base species.types
    expect(isImmuneToStatus(pikaSpecies, 'paralysis')).toBe(true);
    expect(isImmuneToStatus(pikaSpecies, 'burn1')).toBe(false);
    expect(isImmuneToStatus(charSpecies, 'burn1')).toBe(true);

    // Pikachu with Fire Tera: immune to burn1, no longer immune to paralysis
    expect(isImmuneToStatus(pikaSpecies, 'burn1', fireTera)).toBe(true);
    expect(isImmuneToStatus(pikaSpecies, 'paralysis', fireTera)).toBe(false);

    // Charmander with Water Tera: loses Fire immunity and CAN be burned
    expect(isImmuneToStatus(charSpecies, 'burn1', waterTera)).toBe(false);

    const pikaMon = createPokemonFromSpecies(pikaSpecies, 'standard', movesMap);
    const burnFireTera = inflictStatus(pikaMon, pikaSpecies, 'burn1', {
      activeTransform: fireTera,
    });
    expect(burnFireTera.applied).toBe(false);
    expect(burnFireTera.blockedReason).toContain('immune');

    const paraFireTera = inflictStatus(pikaMon, pikaSpecies, 'paralysis', {
      activeTransform: fireTera,
    });
    expect(paraFireTera.applied).toBe(true);

    const charMon = createPokemonFromSpecies(charSpecies, 'standard', movesMap);
    const burnWaterTera = inflictStatus(charMon, charSpecies, 'burn1', {
      activeTransform: waterTera,
    });
    expect(burnWaterTera.applied).toBe(true);
  });
});

describe('Fixed damage modifiers (Ira di Drago / Sonicboom), Falsofinale 1-HP floor, and Psiconda rank scaling', () => {
  const localItemsMap = Object.fromEntries(
    (itemsData as unknown as import('../types').ItemData[]).map((item) => [item.id, item]),
  ) as Record<string, import('../types').ItemData>;

  const mkSpecies = (
    types: import('../types').PokemonSpecies['types'],
    id = `sp-${types.join('-').toLowerCase()}`,
  ): import('../types').PokemonSpecies => ({
    ...speciesMap.pikachu,
    id,
    name: id,
    types,
  });

  const mkMon = (
    species: import('../types').PokemonSpecies,
    overrides: Partial<PokemonInstance> = {},
  ): PokemonInstance => ({
    ...createPokemonFromSpecies(species, 'standard', movesMap),
    currentHp: 6,
    ...overrides,
  });

  const alwaysHitRng = () => 0.99;

  it('routes Ira di Drago through post-roll modifiers (type, screens, shields, abilities, hold-back, env) while ignoring Defenses', () => {
    const iraDiDrago = movesMap['ira-di-drago'];
    expect(iraDiDrago).toBeDefined();

    const spNormal = mkSpecies(['Normal']);
    const spDragon = mkSpecies(['Dragon']);
    const spSteel = mkSpecies(['Steel']);
    const spFairy = mkSpecies(['Fairy']);

    const attacker = mkMon(spNormal);
    const tankyDragon = mkMon(spDragon, {
      attributes: {
        ...mkMon(spDragon).attributes,
        vitality: 5,
        insight: 8,
      },
      currentHp: 8,
    });

    // Super-Effective vs Dragon (+1 => 3 damage), ignores high Sp. Defense
    const vsDragon = rollDamage(
      {
        attacker,
        attackerSpecies: spNormal,
        defender: tankyDragon,
        defenderSpecies: spDragon,
        move: iraDiDrago,
        defenseMode: 'videogame',
      },
      typeChart,
    );
    expect(vsDragon.breakdown.targetDefenseValue).toBe(0);
    expect(vsDragon.finalDamage).toBe(3);
    expect(vsDragon.typeModifierApplied).toBe(1);
    expect(vsDragon.formulaSummaryText).toContain('+1');
    expect(vsDragon.formulaSummaryText).toContain('= 3 Danni');

    // Resisted vs Steel (-1 => 1 damage)
    const vsSteel = rollDamage(
      {
        attacker,
        attackerSpecies: spNormal,
        defender: mkMon(spSteel),
        defenderSpecies: spSteel,
        move: iraDiDrago,
        defenseMode: 'videogame',
      },
      typeChart,
    );
    expect(vsSteel.finalDamage).toBe(1);
    expect(vsSteel.typeModifierApplied).toBe(-1);
    expect(vsSteel.formulaSummaryText).toContain('-1');
    expect(vsSteel.formulaSummaryText).toContain('= 1 Danno');

    // Immune vs Fairy (0 damage)
    const vsFairy = rollDamage(
      {
        attacker,
        attackerSpecies: spNormal,
        defender: mkMon(spFairy),
        defenderSpecies: spFairy,
        move: iraDiDrago,
        defenseMode: 'videogame',
      },
      typeChart,
    );
    expect(vsFairy.breakdown.immune).toBe(true);
    expect(vsFairy.finalDamage).toBe(0);

    // Light Screen (-1 => 1 damage)
    const vsLightScreen = rollDamage(
      {
        attacker,
        attackerSpecies: spNormal,
        defender: mkMon(spNormal),
        defenderSpecies: spNormal,
        move: iraDiDrago,
        defenseMode: 'videogame',
        defenderScreens: ['light-screen'],
      },
      typeChart,
    );
    expect(vsLightScreen.finalDamage).toBe(1);
    expect(vsLightScreen.formulaSummaryText).toContain('(−1 Schermo)');

    // Aurora Veil (-1 => 1 damage)
    const vsAuroraVeil = rollDamage(
      {
        attacker,
        attackerSpecies: spNormal,
        defender: mkMon(spNormal),
        defenderSpecies: spNormal,
        move: iraDiDrago,
        defenseMode: 'videogame',
        defenderScreens: ['aurora-veil'],
      },
      typeChart,
    );
    expect(vsAuroraVeil.finalDamage).toBe(1);
    expect(vsAuroraVeil.formulaSummaryText).toContain('(−1 Schermo)');

    // shieldReduction (-1 => 1 damage)
    const vsShield = rollDamage(
      {
        attacker,
        attackerSpecies: spNormal,
        defender: mkMon(spNormal),
        defenderSpecies: spNormal,
        move: iraDiDrago,
        defenseMode: 'videogame',
        shieldReduction: 1,
      },
      typeChart,
    );
    expect(vsShield.finalDamage).toBe(1);
    expect(vsShield.formulaSummaryText).toContain('(−1 Scudo)');

    // Filter reduces super-effective +1 to 0 => 2 damage
    const vsFilterDragon = rollDamage(
      {
        attacker,
        attackerSpecies: spNormal,
        defender: mkMon(spDragon, { abilityId: 'filter' }),
        defenderSpecies: spDragon,
        move: iraDiDrago,
        defenseMode: 'videogame',
      },
      typeChart,
    );
    expect(vsFilterDragon.finalDamage).toBe(2);

    // Tinted Lens mitigates Steel -1 to 0 => 2 damage
    const tintedVsSteel = rollDamage(
      {
        attacker: mkMon(spNormal, { abilityId: 'tinted-lens' }),
        attackerSpecies: spNormal,
        defender: mkMon(spSteel),
        defenderSpecies: spSteel,
        move: iraDiDrago,
        defenseMode: 'videogame',
      },
      typeChart,
    );
    expect(tintedVsSteel.finalDamage).toBe(2);

    // Prism Armor reduces SE 3 damage by 2 (min 1) => 1 damage
    const vsPrismDragon = rollDamage(
      {
        attacker,
        attackerSpecies: spNormal,
        defender: mkMon(spDragon, { abilityId: 'prism-armor' }),
        defenderSpecies: spDragon,
        move: iraDiDrago,
        defenseMode: 'videogame',
      },
      typeChart,
    );
    expect(vsPrismDragon.finalDamage).toBe(1);
    expect(vsPrismDragon.formulaSummaryText).toContain('(−2 Scudoprisma)');

    // Hold-back half reduces 2 -> 1
    const heldBack = rollDamage(
      {
        attacker,
        attackerSpecies: spNormal,
        defender: mkMon(spNormal),
        defenderSpecies: spNormal,
        move: iraDiDrago,
        defenseMode: 'videogame',
        holdBackHalf: true,
      },
      typeChart,
    );
    expect(heldBack.finalDamage).toBe(1);
    expect(heldBack.formulaSummaryText).toContain('(Trattenuto ½)');

    // Environmental challenge Fiori Incantevoli (-2 => 0 damage)
    const vsFlowers = rollDamage(
      {
        attacker,
        attackerSpecies: spNormal,
        defender: mkMon(spNormal),
        defenderSpecies: spNormal,
        move: iraDiDrago,
        defenseMode: 'videogame',
        envChallenge: 'enchanted-flowers',
      },
      typeChart,
    );
    expect(vsFlowers.finalDamage).toBe(0);
    expect(vsFlowers.formulaSummaryText).toContain('(−2 Ambiente)');
  });

  it('keeps Sonicboom universal bypass (1 neutral damage through Ghost immunity, screens, shields, Fantasmanto, cover, and env)', () => {
    const sonicboom = movesMap.sonicboom;
    expect(sonicboom).toBeDefined();

    const spNormal = mkSpecies(['Normal']);
    const spGhost = mkSpecies(['Ghost']);
    const attacker = mkMon(spNormal);
    const ghostDefender = mkMon(spGhost, {
      abilityId: 'fantasmanto',
      disguiseBroken: false,
      outOfRange: {
        moveId: 'fossa',
        moveNameIt: 'Fossa',
        zone: 'underground',
        startedRound: 1,
      },
    });

    const res = rollDamage(
      {
        attacker,
        attackerSpecies: spNormal,
        defender: ghostDefender,
        defenderSpecies: spGhost,
        move: sonicboom,
        defenseMode: 'videogame',
        defenderCover: 'full',
        defenderScreens: ['light-screen', 'aurora-veil'],
        shieldReduction: 2,
        holdBackHalf: true,
        envChallenge: 'enchanted-flowers',
      },
      typeChart,
    );

    expect(res.breakdown.ignoreAllImmunities).toBe(true);
    expect(res.finalDamage).toBe(1);
    expect(res.setDisguiseBroken).toBeUndefined();
    expect(res.formulaSummaryText).not.toContain('Schermo');
    expect(res.formulaSummaryText).not.toContain('Scudo');
    expect(res.formulaSummaryText).not.toContain('Trattenuto');
  });

  it('keeps failed fixedDamage: 0 moves at 0 even against weak or vulnerable targets', () => {
    const spNormal = mkSpecies(['Normal']);
    const spDragon = mkSpecies(['Dragon']);
    const spSteel = mkSpecies(['Steel']);

    // Contrattacco (Fighting) without lastDamageTaken => fixedDamage: 0; must stay 0 vs weak Steel
    const contrattacco = movesMap.contrattacco;
    expect(contrattacco).toBeDefined();
    const failedCounter = rollDamage(
      {
        attacker: mkMon(spNormal),
        attackerSpecies: spNormal,
        defender: mkMon(spSteel),
        defenderSpecies: spSteel,
        move: contrattacco,
        defenseMode: 'videogame',
      },
      typeChart,
    );
    expect(failedCounter.breakdown.fixedDamage).toBe(0);
    expect(failedCounter.finalDamage).toBe(0);

    // Even when a fixedDamage: 0 breakdown hits a vulnerable out-of-range target (e.g. Terremoto vs underground),
    // it must NOT gain +2 vulnerability extra damage.
    const terremoto = movesMap.terremoto;
    expect(terremoto).toBeDefined();
    const vulnerableZeroFixed = resolveDamageRollWithDice(
      {
        attacker: mkMon(spNormal),
        attackerSpecies: spNormal,
        defender: mkMon(spSteel, {
          outOfRange: {
            moveId: 'fossa',
            moveNameIt: 'Fossa',
            zone: 'underground',
            startedRound: 1,
          },
        }),
        defenderSpecies: spSteel,
        move: terremoto,
        defenseMode: 'videogame',
      },
      typeChart,
      {
        ...failedCounter.breakdown,
        fixedDamage: 0,
      },
    );
    expect(vulnerableZeroFixed.finalDamage).toBe(0);

    // Ira della Natura (Fairy) when defender has 1 HP => fixedDamage: 0; must stay 0 vs weak Dragon
    const iraDellaNatura = movesMap['ira-della-natura'];
    expect(iraDellaNatura).toBeDefined();
    const failedNaturesMadness = rollDamage(
      {
        attacker: mkMon(spNormal),
        attackerSpecies: spNormal,
        defender: mkMon(spDragon, { currentHp: 1 }),
        defenderSpecies: spDragon,
        move: iraDellaNatura,
        defenseMode: 'videogame',
      },
      typeChart,
    );
    expect(failedNaturesMadness.breakdown.fixedDamage).toBe(0);
    expect(failedNaturesMadness.finalDamage).toBe(0);

    // Rimonta (Normal) when attacker HP >= defender HP => fixedDamage: 0
    const rimonta = movesMap.rimonta;
    expect(rimonta).toBeDefined();
    const failedEndeavor = rollDamage(
      {
        attacker: mkMon(spNormal, { currentHp: 6 }),
        attackerSpecies: spNormal,
        defender: mkMon(spNormal, { currentHp: 4 }),
        defenderSpecies: spNormal,
        move: rimonta,
        defenseMode: 'videogame',
      },
      typeChart,
    );
    expect(failedEndeavor.breakdown.fixedDamage).toBe(0);
    expect(failedEndeavor.finalDamage).toBe(0);
  });

  it('enforces Falsofinale 1-HP floor without consuming Vigore/Focalnastro/Bandana, preserves Substitute damage, and respects masterOverride', () => {
    const falsofinale = movesMap.falsofinale;
    expect(falsofinale).toBeDefined();

    const spNormal = mkSpecies(['Normal']);
    const strongAttacker = mkMon(spNormal, {
      attributes: {
        ...mkMon(spNormal).attributes,
        strength: 5,
      },
    });

    // 1. Direct lethal hit on target with 3 HP -> clamped to 2 damage (leaves 1 HP)
    const target3Hp = mkMon(spNormal, { currentHp: 3 });
    const clampedRes = rollDamage(
      {
        attacker: strongAttacker,
        attackerSpecies: spNormal,
        defender: target3Hp,
        defenderSpecies: spNormal,
        move: falsofinale,
        defenseMode: 'videogame',
        ignorePainWithWill: true,
      },
      typeChart,
      alwaysHitRng,
    );
    expect(clampedRes.finalDamage).toBe(2);
    expect(clampedRes.formulaSummaryText).toContain('Falsofinale: lascia almeno 1 PS');

    // 2. Direct hit on target already at 1 HP -> clamped to 0 damage, leaving 1 HP
    const target1Hp = mkMon(spNormal, { currentHp: 1 });
    const atOneHpRes = rollDamage(
      {
        attacker: strongAttacker,
        attackerSpecies: spNormal,
        defender: target1Hp,
        defenderSpecies: spNormal,
        move: falsofinale,
        defenseMode: 'videogame',
        ignorePainWithWill: true,
      },
      typeChart,
      alwaysHitRng,
    );
    expect(atOneHpRes.finalDamage).toBe(0);
    expect(atOneHpRes.formulaSummaryText).toContain('Falsofinale: lascia almeno 1 PS');

    // 3. Does NOT trigger or consume Vigore (Sturdy)
    const sturdyTarget = mkMon(spNormal, {
      currentHp: 2,
      abilityId: 'sturdy',
      sturdyUsedThisScene: false,
    });
    const sturdyRoll = rollDamage(
      {
        attacker: strongAttacker,
        attackerSpecies: spNormal,
        defender: sturdyTarget,
        defenderSpecies: spNormal,
        move: falsofinale,
        defenseMode: 'videogame',
        ignorePainWithWill: true,
      },
      typeChart,
      alwaysHitRng,
    );
    expect(sturdyRoll.finalDamage).toBe(1);
    const sturdyApplied = applyDamageToPokemon(
      sturdyTarget,
      spNormal,
      sturdyRoll.finalDamage,
      'videogame',
      { attacker: strongAttacker, itemsMap: localItemsMap, rng: alwaysHitRng },
    );
    expect(sturdyApplied.updatedPokemon.currentHp).toBe(1);
    expect(sturdyApplied.sturdyTriggered).toBe(false);
    expect(sturdyApplied.updatedPokemon.sturdyUsedThisScene).toBe(false);

    // 4. Does NOT trigger or consume Focalnastro (Focus Sash)
    const sashTarget = mkMon(spNormal, {
      currentHp: 2,
      heldItem: 'focalnastro',
    });
    const sashRoll = rollDamage(
      {
        attacker: strongAttacker,
        attackerSpecies: spNormal,
        defender: sashTarget,
        defenderSpecies: spNormal,
        move: falsofinale,
        defenseMode: 'videogame',
        itemsMap: localItemsMap,
        ignorePainWithWill: true,
      },
      typeChart,
      alwaysHitRng,
    );
    expect(sashRoll.finalDamage).toBe(1);
    const sashApplied = applyDamageToPokemon(
      sashTarget,
      spNormal,
      sashRoll.finalDamage,
      'videogame',
      { attacker: strongAttacker, itemsMap: localItemsMap, rng: alwaysHitRng },
    );
    expect(sashApplied.updatedPokemon.currentHp).toBe(1);
    expect(sashApplied.focusSashTriggered).toBe(false);
    expect(sashApplied.consumeFocusSash).toBe(false);
    expect(sashApplied.updatedPokemon.heldItem).toBe('focalnastro');

    // 5. Does NOT trigger Bandana (Focus Band)
    const bandTarget = mkMon(spNormal, {
      currentHp: 2,
      heldItem: 'bandana',
    });
    const bandRoll = rollDamage(
      {
        attacker: strongAttacker,
        attackerSpecies: spNormal,
        defender: bandTarget,
        defenderSpecies: spNormal,
        move: falsofinale,
        defenseMode: 'videogame',
        itemsMap: localItemsMap,
        ignorePainWithWill: true,
      },
      typeChart,
      alwaysHitRng,
    );
    expect(bandRoll.finalDamage).toBe(1);
    const bandApplied = applyDamageToPokemon(
      bandTarget,
      spNormal,
      bandRoll.finalDamage,
      'videogame',
      { attacker: strongAttacker, itemsMap: localItemsMap, rng: alwaysHitRng },
    );
    expect(bandApplied.updatedPokemon.currentHp).toBe(1);
    expect(bandApplied.focusBandTriggered).toBeUndefined();

    // 6. Active Substitute takes full unclamped damage and breaks cleanly
    const subTarget = mkMon(spNormal, {
      currentHp: 1,
      substituteHp: 2,
    });
    const subRoll = rollDamage(
      {
        attacker: strongAttacker,
        attackerSpecies: spNormal,
        defender: subTarget,
        defenderSpecies: spNormal,
        move: falsofinale,
        defenseMode: 'videogame',
        ignorePainWithWill: true,
      },
      typeChart,
      alwaysHitRng,
    );
    expect(subRoll.finalDamage).toBeGreaterThanOrEqual(2);
    expect(subRoll.formulaSummaryText).not.toContain('Falsofinale: lascia almeno 1 PS');
    const subApplied = applyDamageToPokemon(
      subTarget,
      spNormal,
      subRoll.finalDamage,
      'videogame',
      { attacker: strongAttacker },
    );
    expect(subApplied.absorbedBySubstitute).toBe(true);
    expect(subApplied.substituteBroken).toBe(true);
    expect(subApplied.updatedPokemon.currentHp).toBe(1);

    // 7. Target already at 0 HP is NOT healed
    const faintedTarget = mkMon(spNormal, { currentHp: 0 });
    const faintedRoll = rollDamage(
      {
        attacker: strongAttacker,
        attackerSpecies: spNormal,
        defender: faintedTarget,
        defenderSpecies: spNormal,
        move: falsofinale,
        defenseMode: 'videogame',
        ignorePainWithWill: true,
      },
      typeChart,
      alwaysHitRng,
    );
    expect(faintedRoll.finalDamage).toBeGreaterThan(0);
    const faintedApplied = applyDamageToPokemon(
      faintedTarget,
      spNormal,
      faintedRoll.finalDamage,
      'videogame',
    );
    expect(faintedApplied.updatedPokemon.currentHp).toBe(0);

    // 8. masterOverride bypasses the 1-HP clamp
    const overrideRoll = rollDamage(
      {
        attacker: strongAttacker,
        attackerSpecies: spNormal,
        defender: target1Hp,
        defenderSpecies: spNormal,
        move: falsofinale,
        defenseMode: 'videogame',
        masterOverride: true,
        ignorePainWithWill: true,
      },
      typeChart,
      alwaysHitRng,
    );
    expect(overrideRoll.finalDamage).toBeGreaterThan(0);
    expect(overrideRoll.formulaSummaryText).not.toContain('Falsofinale: lascia almeno 1 PS');
  });

  it('scales Psiconda dice pool by trainer rank (1/2/4/6/8/10), ignores Defenses, and respects Dark immunity', () => {
    const psiconda = movesMap.psiconda;
    expect(psiconda).toBeDefined();

    const spPsychic = mkSpecies(['Psychic']);
    const spNormal = mkSpecies(['Normal']);
    const spDark = mkSpecies(['Dark']);

    const highSpDefDefender = mkMon(spNormal, {
      attributes: {
        ...mkMon(spNormal).attributes,
        vitality: 5,
        insight: 8,
      },
      currentHp: 12,
    });

    const expectedByRank: Array<[import('../types').RankId, number]> = [
      ['starter', 1],
      ['rookie', 2],
      ['standard', 4],
      ['advanced', 6],
      ['expert', 8],
      ['ace', 10],
      ['master', 10],
      ['champion', 10],
    ];

    for (const [rank, expectedDice] of expectedByRank) {
      const attacker = mkMon(spPsychic, { rank });
      const specialFormula = resolveSpecialDamageFormula({
        move: psiconda,
        attacker,
        defender: highSpDefDefender,
      });
      expect(specialFormula?.kind).toBe('rank-pool');
      expect(specialFormula?.dicePoolOverride).toBe(expectedDice);
      expect(specialFormula?.ignoreDefenses).toBe(true);

      const breakdown = calculateDamagePool(
        {
          attacker,
          attackerSpecies: spPsychic,
          defender: highSpDefDefender,
          defenderSpecies: spNormal,
          move: psiconda,
          defenseMode: 'videogame',
        },
        typeChart,
      );
      expect(breakdown.finalDicePool).toBe(expectedDice);
      expect(breakdown.targetDefenseValue).toBe(0);
      expect(breakdown.targetDefenseLabel).toBe('Ignorata');

      const rolled = rollDamage(
        {
          attacker,
          attackerSpecies: spPsychic,
          defender: highSpDefDefender,
          defenderSpecies: spNormal,
          move: psiconda,
          defenseMode: 'videogame',
          ignorePainWithWill: true,
        },
        typeChart,
        alwaysHitRng,
      );
      expect(rolled.diceRoll.diceCount).toBe(expectedDice);
      expect(rolled.finalDamage).toBe(expectedDice);
    }

    // Dark-type defender is immune (0 damage)
    const darkRoll = rollDamage(
      {
        attacker: mkMon(spPsychic, { rank: 'ace' }),
        attackerSpecies: spPsychic,
        defender: mkMon(spDark),
        defenderSpecies: spDark,
        move: psiconda,
        defenseMode: 'videogame',
      },
      typeChart,
      alwaysHitRng,
    );
    expect(darkRoll.breakdown.immune).toBe(true);
    expect(darkRoll.finalDamage).toBe(0);
  });

  it('supports per-success Pain resistance (1..3 PV), clamping, immune checks, and legacy ignorePainWithWill in skill checks', () => {
    const trainerAt1Hp = normalizeTrainer({
      name: 'Ash',
      rank: 'starter',
      vitality: 2, // Max HP 6
      insight: 4,
      currentHp: 1, // -3 Pain Penalty
      skills: { alert: 2 },
    });
    const allSixRng = () => 0.99; // every die rolls 6 (success)

    // Baseline at 1 PS: -3 Pain Penalty
    const trBase = rollTrainerSkillCheck(
      { trainer: trainerAt1Hp, attribute: 'insight', skill: 'alert' },
      allSixRng,
    );
    expect(trBase.painPenalty).toBe(3);
    expect(trBase.netSuccesses).toBe(trBase.dicePool - 3);

    // Partial ignore: 1 PV leaves -2, 2 PV leaves -1
    const trIgnore1 = rollTrainerSkillCheck(
      {
        trainer: trainerAt1Hp,
        attribute: 'insight',
        skill: 'alert',
        ignoredPainSuccesses: 1,
      },
      allSixRng,
    );
    expect(trIgnore1.painPenalty).toBe(2);
    expect(trIgnore1.netSuccesses).toBe(trIgnore1.dicePool - 2);

    const trIgnore2 = rollTrainerSkillCheck(
      {
        trainer: trainerAt1Hp,
        attribute: 'insight',
        skill: 'alert',
        ignoredPainSuccesses: 2,
      },
      allSixRng,
    );
    expect(trIgnore2.painPenalty).toBe(1);
    expect(trIgnore2.netSuccesses).toBe(trIgnore2.dicePool - 1);

    // Full ignore: 3 PV clears all -3 Pain Penalty
    const trIgnore3 = rollTrainerSkillCheck(
      {
        trainer: trainerAt1Hp,
        attribute: 'insight',
        skill: 'alert',
        ignoredPainSuccesses: 3,
      },
      allSixRng,
    );
    expect(trIgnore3.painPenalty).toBe(0);
    expect(trIgnore3.netSuccesses).toBe(trIgnore3.dicePool);

    // Clamping: >3 clamps to 3, <0 clamps to 0, non-integers floor
    const trClampedHigh = rollTrainerSkillCheck(
      {
        trainer: trainerAt1Hp,
        attribute: 'insight',
        skill: 'alert',
        ignoredPainSuccesses: 99,
      },
      allSixRng,
    );
    expect(trClampedHigh.painPenalty).toBe(0);

    const trClampedLow = rollTrainerSkillCheck(
      {
        trainer: trainerAt1Hp,
        attribute: 'insight',
        skill: 'alert',
        ignoredPainSuccesses: -4,
      },
      allSixRng,
    );
    expect(trClampedLow.painPenalty).toBe(3);

    const trFloored = rollTrainerSkillCheck(
      {
        trainer: trainerAt1Hp,
        attribute: 'insight',
        skill: 'alert',
        ignoredPainSuccesses: 1.9,
      },
      allSixRng,
    );
    expect(trFloored.painPenalty).toBe(2);

    // Immune attributes: vitality and will always have 0 painPenalty
    const trVitality = rollTrainerSkillCheck(
      { trainer: trainerAt1Hp, attribute: 'vitality' },
      allSixRng,
    );
    const trWill = rollTrainerSkillCheck(
      { trainer: trainerAt1Hp, attribute: 'will' },
      allSixRng,
    );
    expect(trVitality.painPenalty).toBe(0);
    expect(trWill.painPenalty).toBe(0);

    // Backward compatibility: ignorePainWithWill: true zeros full Pain Penalty
    const trLegacy = rollTrainerSkillCheck(
      {
        trainer: trainerAt1Hp,
        attribute: 'insight',
        skill: 'alert',
        ignorePainWithWill: true,
      },
      allSixRng,
    );
    expect(trLegacy.painPenalty).toBe(0);

    // Pokémon at 1 PS (-3 Pain Penalty)
    const pika = createPokemonFromSpecies(
      speciesMap.pikachu,
      'rookie',
      movesMap,
    );
    pika.attributes.vitality = 2; // Max HP 5
    pika.attributes.dexterity = 4;
    pika.skills.athletic = 2;
    pika.currentHp = 1; // -3 Pain Penalty

    const pkBase = rollPokemonSkillCheck(
      {
        pokemon: pika,
        species: speciesMap.pikachu,
        defenseMode: 'videogame',
        attribute: 'dexterity',
        skill: 'athletic',
      },
      allSixRng,
    );
    expect(pkBase.painPenalty).toBe(3);

    const pkIgnore1 = rollPokemonSkillCheck(
      {
        pokemon: pika,
        species: speciesMap.pikachu,
        defenseMode: 'videogame',
        attribute: 'dexterity',
        skill: 'athletic',
        ignoredPainSuccesses: 1,
      },
      allSixRng,
    );
    expect(pkIgnore1.painPenalty).toBe(2);

    const pkIgnore2 = rollPokemonSkillCheck(
      {
        pokemon: pika,
        species: speciesMap.pikachu,
        defenseMode: 'videogame',
        attribute: 'dexterity',
        skill: 'athletic',
        ignoredPainSuccesses: 2,
      },
      allSixRng,
    );
    expect(pkIgnore2.painPenalty).toBe(1);

    const pkIgnore3 = rollPokemonSkillCheck(
      {
        pokemon: pika,
        species: speciesMap.pikachu,
        defenseMode: 'videogame',
        attribute: 'dexterity',
        skill: 'athletic',
        ignoredPainSuccesses: 3,
      },
      allSixRng,
    );
    expect(pkIgnore3.painPenalty).toBe(0);

    const pkClampedHigh = rollPokemonSkillCheck(
      {
        pokemon: pika,
        species: speciesMap.pikachu,
        defenseMode: 'videogame',
        attribute: 'dexterity',
        skill: 'athletic',
        ignoredPainSuccesses: 5,
      },
      allSixRng,
    );
    expect(pkClampedHigh.painPenalty).toBe(0);

    const pkClampedLow = rollPokemonSkillCheck(
      {
        pokemon: pika,
        species: speciesMap.pikachu,
        defenseMode: 'videogame',
        attribute: 'dexterity',
        skill: 'athletic',
        ignoredPainSuccesses: -2,
      },
      allSixRng,
    );
    expect(pkClampedLow.painPenalty).toBe(3);

    const pkVitality = rollPokemonSkillCheck(
      {
        pokemon: pika,
        species: speciesMap.pikachu,
        defenseMode: 'videogame',
        attribute: 'vitality',
      },
      allSixRng,
    );
    const pkWill = rollPokemonSkillCheck(
      {
        pokemon: pika,
        species: speciesMap.pikachu,
        defenseMode: 'videogame',
        attribute: 'will',
      },
      allSixRng,
    );
    expect(pkVitality.painPenalty).toBe(0);
    expect(pkWill.painPenalty).toBe(0);

    const pkLegacy = rollPokemonSkillCheck(
      {
        pokemon: pika,
        species: speciesMap.pikachu,
        defenseMode: 'videogame',
        attribute: 'dexterity',
        skill: 'athletic',
        ignorePainWithWill: true,
      },
      allSixRng,
    );
    expect(pkLegacy.painPenalty).toBe(0);
  });
});

describe('Pokedex evolution index WeakMap cache (leveling.ts)', () => {
  /** Uncached reference implementation matching the original two-pass scan. */
  function referenceFindEvolutionCandidates(
    species: PokemonSpecies,
    list: PokemonSpecies[],
  ): PokemonSpecies[] {
    if (
      species.evolutiveStage === 'Final' ||
      species.evolutiveStage === 'Unknown'
    ) {
      return [];
    }

    const candidates: PokemonSpecies[] = [];
    const seen = new Set<string>([species.id]);

    if (Array.isArray(species.evolvesTo)) {
      for (const targetId of species.evolvesTo) {
        if (seen.has(targetId)) continue;
        const target = list.find((sp) => sp.id === targetId);
        if (!target || target.id.startsWith('mega-')) continue;
        candidates.push(target);
        seen.add(target.id);
      }
      return candidates;
    }

    const infoLower = (species.evolutionInfoIt ?? '').toLowerCase();

    for (const sp of list) {
      if (seen.has(sp.id) || sp.id.startsWith('mega-')) continue;
      if (sp.name.length >= 3 && infoLower.includes(sp.name.toLowerCase())) {
        candidates.push(sp);
        seen.add(sp.id);
      }
    }

    if (candidates.length === 0) {
      const nextStage = species.evolutiveStage === 'First' ? 'Second' : 'Final';
      const byDex = new Map<number, PokemonSpecies[]>();
      for (const sp of list) {
        if (seen.has(sp.id) || sp.id.startsWith('mega-')) continue;
        if (sp.dexNumber > species.dexNumber && sp.dexNumber <= species.dexNumber + 3) {
          const group = byDex.get(sp.dexNumber) ?? [];
          group.push(sp);
          byDex.set(sp.dexNumber, group);
        }
      }

      for (let dex = species.dexNumber + 1; dex <= species.dexNumber + 3; dex++) {
        const group = byDex.get(dex);
        if (!group || group.length === 0) break;

        const startsNewLine = group.some((sp) => sp.evolutiveStage === 'First');
        if (startsNewLine) break;

        const stageMatches = group.filter(
          (sp) => sp.evolutiveStage === nextStage || sp.evolutiveStage === 'Final',
        );
        if (stageMatches.length === 0) break;

        const hasImmediate = stageMatches.some((sp) => sp.evolutiveStage === nextStage);
        const selected = hasImmediate
          ? stageMatches.filter((sp) => sp.evolutiveStage === nextStage)
          : stageMatches;

        for (const sp of selected) {
          candidates.push(sp);
          seen.add(sp.id);
        }
        break;
      }
    }

    return candidates.slice(0, 8);
  }

  it('produces identical findEvolutionCandidates and getEvolutionReadiness output across all 1,239 species in pokedex.json', () => {
    expect(pokedex.length).toBe(1239);

    const sharedPokedex = [...pokedex];

    for (const sp of sharedPokedex) {
      const expectedIds = referenceFindEvolutionCandidates(sp, sharedPokedex).map(
        (c) => c.id,
      );
      const firstCallIds = findEvolutionCandidates(sp, sharedPokedex).map((c) => c.id);
      const secondCallIds = findEvolutionCandidates(sp, sharedPokedex).map((c) => c.id);
      expect(firstCallIds).toEqual(expectedIds);
      expect(secondCallIds).toEqual(expectedIds);
    }

    // Verify getEvolutionReadiness equivalence across all species (including Eevee and cross-gen lines)
    for (const sp of sharedPokedex) {
      const mon = createPokemonFromSpecies(sp, 'rookie', movesMap);
      const cachedRes = getEvolutionReadiness(mon, sp, sharedPokedex);
      const cachedRepeatRes = getEvolutionReadiness(mon, sp, sharedPokedex);
      const freshPokedexRes = getEvolutionReadiness(mon, sp, [...sharedPokedex]);

      expect(cachedRes.allOptions.map((o) => o.targetSpecies.id)).toEqual(
        freshPokedexRes.allOptions.map((o) => o.targetSpecies.id),
      );
      expect(cachedRes.isReady).toBe(freshPokedexRes.isReady);
      expect(cachedRes.canEvolveAtAll).toBe(freshPokedexRes.canEvolveAtAll);
      expect(cachedRes.triggerKind).toBe(freshPokedexRes.triggerKind);
      expect(cachedRepeatRes.allOptions.map((o) => o.targetSpecies.id)).toEqual(
        cachedRes.allOptions.map((o) => o.targetSpecies.id),
      );
    }

    // Explicit Eevee cross-gen target verification
    const eeveeMon = createPokemonFromSpecies(speciesMap.eevee, 'rookie', movesMap);
    const eeveeReadiness = getEvolutionReadiness(
      eeveeMon,
      speciesMap.eevee,
      sharedPokedex,
    );
    expect(eeveeReadiness.allOptions.map((o) => o.targetSpecies.id)).toEqual([
      'vaporeon',
      'jolteon',
      'flareon',
      'espeon',
      'umbreon',
      'leafeon',
      'glaceon',
      'sylveon',
    ]);
  });

  it('handles synthetic arrays, Mega exclusions, line boundaries, duplicates, shallow copies, cloned species, and in-place mutations', () => {
    const base = speciesMap.bulbasaur;
    const makeSynthetic = (overrides: Partial<PokemonSpecies>): PokemonSpecies => ({
      ...base,
      evolutionInfoIt: '',
      evolvesTo: undefined,
      ...overrides,
    });

    const alphaFirst = makeSynthetic({
      id: 'alpha-1',
      dexNumber: 9001,
      name: 'Alphaone',
      evolutiveStage: 'First',
      evolutionInfoIt: 'ab', // length < 3 skips Pass 1 and falls through to Pass 2
    });
    const alphaSecond = makeSynthetic({
      id: 'alpha-2',
      dexNumber: 9002,
      name: 'Alphatwo',
      evolutiveStage: 'Second',
    });
    const alphaFinalSameDex = makeSynthetic({
      id: 'alpha-final-same',
      dexNumber: 9002,
      name: 'Alphafinal',
      evolutiveStage: 'Final',
    });
    const alphaMega = makeSynthetic({
      id: 'mega-alpha',
      dexNumber: 9002,
      name: 'Mega Alpha',
      evolutiveStage: 'Final',
    });
    const betaFirst = makeSynthetic({
      id: 'beta-1',
      dexNumber: 9003,
      name: 'Betaone',
      evolutiveStage: 'First',
    });
    const betaSecond = makeSynthetic({
      id: 'beta-2',
      dexNumber: 9004,
      name: 'Betatwo',
      evolutiveStage: 'Second',
    });

    const syntheticDex: PokemonSpecies[] = [
      alphaFirst,
      alphaSecond,
      alphaFinalSameDex,
      alphaMega,
      betaFirst,
      betaSecond,
    ];

    // Prefer immediate next stage (Second) over Final at same dex, exclude Mega
    const cands1 = findEvolutionCandidates(alphaFirst, syntheticDex);
    expect(cands1.map((c) => c.id)).toEqual(['alpha-2']);

    // Shallow-copy protection: mutating returned array must not corrupt cache
    cands1.push(betaFirst);
    const cands2 = findEvolutionCandidates(alphaFirst, syntheticDex);
    expect(cands2.map((c) => c.id)).toEqual(['alpha-2']);
    expect(cands2).not.toBe(cands1);

    // Boundary check: alphaSecond should NOT bleed across betaFirst into betaSecond
    expect(findEvolutionCandidates(alphaSecond, syntheticDex)).toEqual([]);

    // Cloned species with modified evolutionInfoIt bypasses stale cache entry
    const clonedAlpha = makeSynthetic({
      ...alphaFirst,
      evolutionInfoIt: 'Evolve in Betatwo o Mega Alpha',
    });
    expect(findEvolutionCandidates(clonedAlpha, syntheticDex).map((c) => c.id)).toEqual([
      'beta-2',
    ]);

    // In-place array mutation (length change) invalidates cached index
    const alphaSecondAlt = makeSynthetic({
      id: 'alpha-2-alt',
      dexNumber: 9002,
      name: 'Alphatwoalt',
      evolutiveStage: 'Second',
    });
    syntheticDex.push(alphaSecondAlt);
    expect(findEvolutionCandidates(alphaFirst, syntheticDex).map((c) => c.id)).toEqual([
      'alpha-2',
      'alpha-2-alt',
    ]);

    // Duplicate IDs: byId keeps the first matching entry (matching pokedex.find)
    const firstVaporeon = makeSynthetic({
      ...speciesMap.vaporeon,
      name: 'Vaporeon-First',
    });
    const dupVaporeon = makeSynthetic({
      ...speciesMap.vaporeon,
      name: 'Vaporeon-Duplicate',
    });
    const dupDex = [speciesMap.eevee, firstVaporeon, dupVaporeon];
    const eeveeMon = createPokemonFromSpecies(speciesMap.eevee, 'rookie', movesMap);
    const dupReadiness = getEvolutionReadiness(eeveeMon, speciesMap.eevee, dupDex);
    expect(dupReadiness.allOptions).toHaveLength(1);
    expect(dupReadiness.allOptions[0].targetSpecies).toBe(firstVaporeon);

    // 8-candidate cap in Pass 1
    const manyTargets = Array.from({ length: 10 }, (_, idx) =>
      makeSynthetic({
        id: `target-${idx}`,
        dexNumber: 9100 + idx,
        name: `TargetMon${idx}`,
        evolutiveStage: 'Final',
      }),
    );
    const multiEvo = makeSynthetic({
      id: 'multi-evo',
      dexNumber: 9099,
      name: 'MultiEvo',
      evolutiveStage: 'First',
      evolutionInfoIt: manyTargets.map((t) => t.name).join(' '),
    });
    const capped = findEvolutionCandidates(multiEvo, [multiEvo, ...manyTargets]);
    expect(capped).toHaveLength(8);
    expect(capped.map((c) => c.id)).toEqual(
      manyTargets.slice(0, 8).map((t) => t.id),
    );
  });

  it('reuses cached index on repeated calls and improves 6-member non-Final team runtime', () => {
    // 1. Deterministic cache reuse proof: count `name` getter accesses on pokedex entries
    let nameReads = 0;
    const trackedPokedex: PokemonSpecies[] = pokedex.slice(0, 50).map((sp) => {
      const clone = { ...sp };
      const rawName = sp.name;
      Object.defineProperty(clone, 'name', {
        enumerable: true,
        get() {
          nameReads++;
          return rawName;
        },
      });
      return clone;
    });

    const targetSpecies = trackedPokedex[0];
    const firstResult = findEvolutionCandidates(targetSpecies, trackedPokedex);
    expect(nameReads).toBeGreaterThan(0);

    const readsAfterFirstCall = nameReads;
    for (let i = 0; i < 20; i++) {
      const repeatResult = findEvolutionCandidates(targetSpecies, trackedPokedex);
      expect(repeatResult).toEqual(firstResult);
    }
    expect(nameReads).toBe(readsAfterFirstCall);

    // 2. Before-and-after runtime measurement on a 6-member non-Final team
    const teamSpecies: PokemonSpecies[] = [
      speciesMap.bulbasaur,
      speciesMap.charmander,
      speciesMap.squirtle,
      speciesMap.pikachu,
      speciesMap.eevee,
      speciesMap.pichu,
    ];
    const teamMons = teamSpecies.map((sp) =>
      createPokemonFromSpecies(sp, 'rookie', movesMap),
    );

    const iterations = 25;
    const cachedPokedex = [...pokedex];

    // Warm up index and per-species entries once
    for (let j = 0; j < teamMons.length; j++) {
      getEvolutionReadiness(teamMons[j], teamSpecies[j], cachedPokedex);
    }

    // Measure uncached (fresh pokedex copy per edit, forcing index rebuild + full scan)
    const uncachedStart = performance.now();
    for (let i = 0; i < iterations; i++) {
      const freshPokedex = [...pokedex];
      for (let j = 0; j < teamMons.length; j++) {
        const res = getEvolutionReadiness(teamMons[j], teamSpecies[j], freshPokedex);
        expect(res.canEvolveAtAll).toBe(true);
      }
    }
    const uncachedMs = performance.now() - uncachedStart;

    // Measure cached (reusing stable pokedex reference across edits)
    const cachedStart = performance.now();
    for (let i = 0; i < iterations; i++) {
      for (let j = 0; j < teamMons.length; j++) {
        const res = getEvolutionReadiness(teamMons[j], teamSpecies[j], cachedPokedex);
        expect(res.canEvolveAtAll).toBe(true);
      }
    }
    const cachedMs = performance.now() - cachedStart;

    expect(cachedMs).toBeLessThan(uncachedMs);
  });
});

describe('getDefenderShieldReduction', () => {
  const customShieldMove: MoveData = {
    ...movesMap.protect,
    id: 'mock-custom-shield',
    name: 'Mock Custom Shield',
    nameIt: 'Scudo Personalizzato Mock',
    isShield: true,
    shieldReduction: 1,
  };
  const movesMapWithCustomShield: Record<string, MoveData> = {
    ...movesMap,
    [customShieldMove.id]: customShieldMove,
  };

  it('returns 3 for protect, scudo-reale, and telatrappola, and custom shieldReduction (1) for a synthetic shield move', () => {
    expect(
      getDefenderShieldReduction({ knownMoveIds: ['azione', 'protect'] }, movesMap),
    ).toBe(3);
    expect(
      getDefenderShieldReduction({ knownMoveIds: ['azione', 'scudo-reale'] }, movesMap),
    ).toBe(3);
    expect(
      getDefenderShieldReduction({ knownMoveIds: ['telatrappola'] }, movesMap),
    ).toBe(3);
    expect(
      getDefenderShieldReduction(
        { knownMoveIds: ['azione', customShieldMove.id] },
        movesMapWithCustomShield,
      ),
    ).toBe(1);
  });

  it('returns 3 for standard Shield moves both with explicit shieldReduction and without flat reduction', () => {
    expect(
      getDefenderShieldReduction({ knownMoveIds: ['azione', 'agodifesa'] }, movesMap),
    ).toBe(3);
    expect(
      getDefenderShieldReduction({ knownMoveIds: ['azione', 'individua'] }, movesMap),
    ).toBe(3);
    expect(
      getDefenderShieldReduction({ knownMoveIds: ['azione', 'resistenza'] }, movesMap),
    ).toBe(3);
    expect(
      getDefenderShieldReduction({ knownMoveIds: ['azione', 'truccodifesa'] }, movesMap),
    ).toBe(3);
  });

  it('falls back to 3 when defender has no Shield move or is null/undefined', () => {
    expect(
      getDefenderShieldReduction({ knownMoveIds: ['azione'] }, movesMap),
    ).toBe(3);
    expect(getDefenderShieldReduction({ knownMoveIds: [] }, movesMap)).toBe(3);
    expect(getDefenderShieldReduction(null, movesMap)).toBe(3);
    expect(getDefenderShieldReduction(undefined, movesMap)).toBe(3);
  });

  it('uses the first Shield move in knownMoveIds when defender knows multiple Shield moves', () => {
    expect(
      getDefenderShieldReduction(
        { knownMoveIds: ['azione', customShieldMove.id, 'scudo-reale'] },
        movesMapWithCustomShield,
      ),
    ).toBe(1);
    expect(
      getDefenderShieldReduction(
        { knownMoveIds: ['scudo-reale', customShieldMove.id] },
        movesMapWithCustomShield,
      ),
    ).toBe(3);
  });
});

describe('Corebook v3.0 out-of-combat recovery alignment (Medicine Acume, heal lock, daily Key Stone recharge)', () => {
  it('evaluateMedicineCheck rolls Acume (socialAttributes.clever) + Medicina instead of insight', () => {
    const trainer = normalizeTrainer({
      rank: 'starter',
      insight: 5,
      socialAttributes: {
        tough: 1,
        cool: 1,
        beauty: 1,
        cute: 1,
        clever: 2,
      },
      skills: {
        medicine: 3,
      },
    });

    // Starter rank has skillRollBonusDice = 0 -> Acume (2) + Medicina (3) + bonus (1) = 6 (NOT insight 5 + 3 + 1 = 9)
    const res = evaluateMedicineCheck({
      trainer,
      bonusDice: 1,
      difficulty: 2,
      rng: seqRng([6, 5, 4, 3, 2, 1]),
    });
    expect(res.dicePool).toBe(6);
    expect(res.successes).toBe(3);
    expect(res.succeeded).toBe(true);
  });

  it('applyMedicineTreatment enforces healLockedUntilNextDay on hp, lethal, and Revive checks with Master override, keeps status allowed, and caps standard Revive to 1 PS', () => {
    const lockedMon = createPokemonFromSpecies(speciesMap.pikachu, 'rookie', movesMap);
    lockedMon.nickname = 'Sparky';
    lockedMon.currentHp = 2;
    lockedMon.healLockedUntilNextDay = true;
    lockedMon.lethalDamage = 2;
    lockedMon.statuses = [{ id: 'poison', roundsElapsed: 1, treatmentSuccesses: 0 }];

    // HP healing blocked without Master override; inventory item must not be consumed
    const blocked = applyMedicineTreatment({
      targetPokemon: lockedMon,
      targetMaxHp: 6,
      successes: 2,
      mode: 'hp',
      consumedItemId: 'pozione',
      trainerInventory: { pozione: 2 },
    });
    expect(blocked.ok).toBe(false);
    expect(blocked.updatedPokemon.currentHp).toBe(2);
    expect(blocked.updatedInventory?.pozione).toBe(2);
    expect(blocked.summaryIt).toContain('Pozione Max');
    expect(blocked.summaryIt).toContain('Override Master');

    // HP healing allowed with Master override; notes override in summaryIt
    const overridden = applyMedicineTreatment({
      targetPokemon: lockedMon,
      targetMaxHp: 6,
      successes: 2,
      mode: 'hp',
      consumedItemId: 'pozione',
      trainerInventory: { pozione: 2 },
      allowMasterOverride: true,
    });
    expect(overridden.ok).toBe(true);
    expect(overridden.updatedPokemon.currentHp).toBe(6);
    expect(overridden.updatedInventory?.pozione).toBe(1);
    expect(overridden.summaryIt).toContain('Override Master');

    // Status treatments remain exempt from the HP heal lock
    const statusRes = applyMedicineTreatment({
      targetPokemon: lockedMon,
      targetMaxHp: 6,
      successes: 1,
      mode: 'status',
    });
    expect(statusRes.ok).toBe(true);
    expect(statusRes.updatedPokemon.statuses).toEqual([]);

    // Lethal treatment blocked without Master override; inventory item must not be consumed
    const lethalBlocked = applyMedicineTreatment({
      targetPokemon: lockedMon,
      targetMaxHp: 6,
      successes: 1,
      mode: 'lethal',
      consumedItemId: 'pozione',
      trainerInventory: { pozione: 2 },
    });
    expect(lethalBlocked.ok).toBe(false);
    expect(lethalBlocked.updatedPokemon.lethalDamage).toBe(2);
    expect(lethalBlocked.updatedInventory?.pozione).toBe(2);
    expect(lethalBlocked.summaryIt).toContain('Override Master');

    // Lethal treatment allowed with Master override; notes override in summaryIt
    const lethalOverride = applyMedicineTreatment({
      targetPokemon: lockedMon,
      targetMaxHp: 6,
      successes: 1,
      mode: 'lethal',
      consumedItemId: 'pozione',
      trainerInventory: { pozione: 2 },
      allowMasterOverride: true,
    });
    expect(lethalOverride.ok).toBe(true);
    expect(lethalOverride.updatedPokemon.lethalDamage).toBe(1);
    expect(lethalOverride.updatedInventory?.pozione).toBe(1);
    expect(lethalOverride.summaryIt).toContain('Override Master');

    // Revive items on a KO locked Pokémon are blocked without Master override
    const koLockedMon = { ...lockedMon, currentHp: 0 };
    const reviveBlocked = applyMedicineTreatment({
      targetPokemon: koLockedMon,
      targetMaxHp: 6,
      successes: 3,
      mode: 'hp',
      consumedItemId: 'revitalizzante',
      trainerInventory: { revitalizzante: 1 },
      isReviveItem: true,
    });
    expect(reviveBlocked.ok).toBe(false);
    expect(reviveBlocked.updatedPokemon.currentHp).toBe(0);
    expect(reviveBlocked.updatedInventory?.revitalizzante).toBe(1);
    expect(reviveBlocked.summaryIt).toContain('Override Master');

    // Standard Revive with Master override succeeds with override note and caps recovery to 1 PS
    const reviveOverride = applyMedicineTreatment({
      targetPokemon: koLockedMon,
      targetMaxHp: 6,
      successes: 3,
      mode: 'hp',
      consumedItemId: 'revitalizzante',
      trainerInventory: { revitalizzante: 1 },
      isReviveItem: true,
      allowMasterOverride: true,
    });
    expect(reviveOverride.ok).toBe(true);
    expect(reviveOverride.updatedPokemon.currentHp).toBe(1);
    expect(reviveOverride.updatedInventory?.revitalizzante).toBeUndefined();
    expect(reviveOverride.summaryIt).toContain('Override Master');

    // Revitalizzante Max restores full HP (with Master override when heal-locked)
    const maxReviveOverride = applyMedicineTreatment({
      targetPokemon: koLockedMon,
      targetMaxHp: 6,
      successes: 1,
      mode: 'hp',
      consumedItemId: 'revitalizzante-max',
      trainerInventory: { 'revitalizzante-max': 1 },
      isReviveItem: true,
      allowMasterOverride: true,
    });
    expect(maxReviveOverride.ok).toBe(true);
    expect(maxReviveOverride.updatedPokemon.currentHp).toBe(6);
    expect(maxReviveOverride.updatedInventory?.['revitalizzante-max']).toBeUndefined();
  });

  it('runCampRest enforces healLockedUntilNextDay on sub-24h rests, clears lock and recharges Mega Key Stone on 24h+ rests, and supports masterFullRecovery', () => {
    const trainer = normalizeTrainer({
      megaCharges: 4,
      inventory: { 'cibo-pokemon': 6 },
    });
    const lockedMon = createPokemonFromSpecies(speciesMap.bulbasaur, 'rookie', movesMap);
    lockedMon.nickname = 'Bulby';
    lockedMon.currentHp = 1;
    lockedMon.healLockedUntilNextDay = true;

    const unlockedMon = createPokemonFromSpecies(speciesMap.pikachu, 'rookie', movesMap);
    unlockedMon.nickname = 'Pika';
    unlockedMon.currentHp = 1;

    // 8-hour camp rest: preserves megaCharges (4), blocks lockedMon HP gain with soft warning, heals unlockedMon (+1)
    const rest8h = runCampRest(
      trainer,
      [lockedMon, unlockedMon],
      speciesMap,
      'videogame',
      true,
      { hours: 8 },
    );
    expect(rest8h.updatedTrainer.megaCharges).toBe(4);
    expect(rest8h.summaryText).not.toContain('Cariche Mega (10/10)');
    expect(rest8h.updatedTeam[0].currentHp).toBe(1);
    expect(rest8h.updatedTeam[0].healLockedUntilNextDay).toBe(true);
    expect(rest8h.updatedTeam[1].currentHp).toBe(2);
    expect(rest8h.warningsIt?.some((w) => w.includes('Bulby') && w.includes('Pozione Max'))).toBe(
      true,
    );

    // 24-hour camp rest: clears healLockedUntilNextDay, applies +3 HP natural recovery, recharges megaCharges to 10
    const rest24h = runCampRest(
      trainer,
      [lockedMon, unlockedMon],
      speciesMap,
      'videogame',
      false,
      { hours: 24 },
    );
    expect(rest24h.updatedTrainer.megaCharges).toBe(10);
    expect(rest24h.summaryText).toContain('Cariche Mega (10/10)');
    expect(rest24h.updatedTeam[0].healLockedUntilNextDay).toBeUndefined();
    expect(rest24h.updatedTeam[0].currentHp).toBe(4);
    expect(rest24h.updatedTeam[1].currentHp).toBe(4);
    expect(rest24h.warningsIt).toBeUndefined();

    // masterFullRecovery: clears healLockedUntilNextDay, restores full HP and megaCharges to 10 even with 8h
    const restMaster = runCampRest(
      trainer,
      [lockedMon, unlockedMon],
      speciesMap,
      'videogame',
      false,
      { hours: 8, masterFullRecovery: true },
    );
    expect(restMaster.updatedTrainer.megaCharges).toBe(10);
    expect(restMaster.updatedTeam[0].healLockedUntilNextDay).toBeUndefined();
    expect(restMaster.updatedTeam[0].currentHp).toBeGreaterThan(1);
    expect(restMaster.summaryText).toContain('Override Master');
  });
});

describe('Transformation form WeakMap index & lookup performance', () => {
  it('preserves Mega form order from pokedex.json and returns empty Gigamax results', () => {
    const allSpecies = pokedexData as PokemonSpecies[];
    const charizard = speciesMap.charizard;

    const expectedMegaIds = allSpecies
      .filter(
        (entry) =>
          entry.dexNumber === charizard.dexNumber &&
          (entry.id.startsWith('mega-') || entry.id.includes('-mega')),
      )
      .map((entry) => entry.id);

    expect(expectedMegaIds.length).toBeGreaterThanOrEqual(2);
    expect(
      getMegaFormsForSpecies(charizard, allSpecies).map((entry) => entry.id),
    ).toEqual(expectedMegaIds);

    // Pokedex currently has 0 Gigamax forms; lookup should return []
    expect(getGigamaxFormsForSpecies(charizard, allSpecies)).toEqual([]);
  });

  it('reuses WeakMap index across repeated calls and returns isolated shallow copies', () => {
    const charizard = speciesMap.charizard;
    const megaX: PokemonSpecies = {
      ...charizard,
      id: 'mega-charizard-x',
      name: 'Mega Charizard X',
    };
    const megaY: PokemonSpecies = {
      ...charizard,
      id: 'charizard-mega-y',
      name: 'Mega Charizard Y',
    };
    const gmax: PokemonSpecies = {
      ...charizard,
      id: 'charizard-gmax',
      name: 'Charizard Gigamax',
    };

    let dexReadCount = 0;
    const trackedDex: PokemonSpecies[] = [
      charizard,
      new Proxy(megaX, {
        get(target, prop, receiver) {
          if (prop === 'dexNumber') dexReadCount += 1;
          return Reflect.get(target, prop, receiver);
        },
      }),
      megaY,
      gmax,
      speciesMap.pikachu,
    ];

    const firstMega = getMegaFormsForSpecies(charizard, trackedDex);
    expect(firstMega.map((s) => s.id)).toEqual([
      'mega-charizard-x',
      'charizard-mega-y',
    ]);
    expect(dexReadCount).toBe(1);

    // Mutating the returned array must not corrupt the cached WeakMap bucket
    firstMega.pop();
    firstMega.push(speciesMap.pikachu);

    const secondMega = getMegaFormsForSpecies(charizard, trackedDex);
    expect(secondMega.map((s) => s.id)).toEqual([
      'mega-charizard-x',
      'charizard-mega-y',
    ]);
    expect(secondMega).not.toBe(firstMega);

    const firstGmax = getGigamaxFormsForSpecies(charizard, trackedDex);
    expect(firstGmax.map((s) => s.id)).toEqual(['charizard-gmax']);
    firstGmax.length = 0;
    expect(
      getGigamaxFormsForSpecies(charizard, trackedDex).map((s) => s.id),
    ).toEqual(['charizard-gmax']);

    // WeakMap hit: building the index only scanned trackedDex once
    expect(dexReadCount).toBe(1);
  });

  it('short-circuits Mega/Gigamax lookups in getAvailableTransformations and filters known moves via Set', () => {
    const charizard = speciesMap.charizard;
    const trainer = normalizeTrainer({
      megaCharges: 10,
      inventory: {
        pietrachiave: 1,
        'cerchio-z': 1,
        'polsino-dynamax': 1,
      },
    });
    const mon = createPokemonFromSpecies(charizard, 'standard', movesMap);
    mon.heldItem = 'pirium-z';
    mon.canGigamax = true;
    const fireMove = (movesData as MoveData[]).find((m) => m.type === 'Fire');
    expect(fireMove).toBeDefined();
    mon.knownMoveIds = fireMove ? [fireMove.id] : [];

    let arrayScanned = false;
    const throwingDex: PokemonSpecies[] = [
      new Proxy(charizard, {
        get(target, prop, receiver) {
          if (prop === 'id' || prop === 'dexNumber') {
            arrayScanned = true;
          }
          return Reflect.get(target, prop, receiver);
        },
      }),
    ];

    const res = getAvailableTransformations(
      trainer,
      mon,
      charizard,
      movesData as MoveData[],
      {
        allSpecies: throwingDex,
        hasMegaForm: true,
        hasGigamaxForm: true,
        dynamaxSpotActive: true,
      },
    );

    expect(arrayScanned).toBe(false);
    expect(res.mega.hasMegaForm).toBe(true);
    expect(res.dynamax.isGigamax).toBe(true);
    expect(res.zMove.available).toBe(true);
    expect(res.zMove.compatibleZMoveIds).toEqual(mon.knownMoveIds);
  });

  it('demonstrates speedup over linear scanning on pokedex.json (10-scan combat render pattern)', () => {
    const allSpecies = pokedexData as PokemonSpecies[];
    const sampleSpecies = [
      speciesMap.charizard,
      speciesMap.venusaur,
      speciesMap.blastoise,
      speciesMap.pikachu,
      speciesMap.gengar,
    ];

    // Warm up the WeakMap index on allSpecies
    getMegaFormsForSpecies(sampleSpecies[0], allSpecies);

    const linearMega = (sp: PokemonSpecies, list: PokemonSpecies[]) =>
      list.filter(
        (entry) =>
          entry.dexNumber === sp.dexNumber &&
          (entry.id.startsWith('mega-') || entry.id.includes('-mega')),
      );
    const linearGmax = (sp: PokemonSpecies, list: PokemonSpecies[]) =>
      list.filter(
        (entry) =>
          entry.dexNumber === sp.dexNumber &&
          (entry.id.includes('gmax') || entry.id.includes('gigamax')),
      );

    // Verify exact parity between indexed and linear results
    for (const sp of sampleSpecies) {
      expect(getMegaFormsForSpecies(sp, allSpecies)).toEqual(
        linearMega(sp, allSpecies),
      );
      expect(getGigamaxFormsForSpecies(sp, allSpecies)).toEqual(
        linearGmax(sp, allSpecies),
      );
    }

    const iterations = 200; // 200 * 10 lookups = 2,000 scans
    let linearCount = 0;
    const tLinearStart = performance.now();
    for (let i = 0; i < iterations; i += 1) {
      for (const sp of sampleSpecies) {
        linearCount += linearMega(sp, allSpecies).length;
        linearCount += linearGmax(sp, allSpecies).length;
      }
    }
    const linearMs = performance.now() - tLinearStart;

    let indexedCount = 0;
    const tIndexedStart = performance.now();
    for (let i = 0; i < iterations; i += 1) {
      for (const sp of sampleSpecies) {
        indexedCount += getMegaFormsForSpecies(sp, allSpecies).length;
        indexedCount += getGigamaxFormsForSpecies(sp, allSpecies).length;
      }
    }
    const indexedMs = performance.now() - tIndexedStart;

    expect(indexedCount).toBe(linearCount);
    expect(indexedMs).toBeLessThan(linearMs);
  });
});

describe('Corebook v3.0 — Weather Full Cover, Clash weather/env, Slavina snow-only, Trasformazione vitality, Multi-hit Vulneropolizza', () => {
  const makeSpecies = (
    id: string,
    types: PokemonSpecies['types'],
    baseHp = 4,
  ): PokemonSpecies => ({
    ...speciesMap.pikachu,
    id,
    name: id,
    types,
    baseHp,
  });

  const makeMon = (overrides: Partial<PokemonInstance> = {}): PokemonInstance => ({
    instanceId: 'mon-1',
    speciesId: 'pidgeot',
    nickname: 'Tester',
    rank: 'standard',
    nature: 'Audace',
    currentHp: 12,
    currentWill: 5,
    trainingPoints: 0,
    happiness: 3,
    loyalty: 3,
    attributes: { strength: 3, dexterity: 3, vitality: 3, special: 3, insight: 3 },
    socialAttributes: { tough: 1, cool: 1, beauty: 1, cute: 1, clever: 1 },
    skills: {
      brawl: 2,
      channel: 2,
      clash: 3,
      evasion: 2,
      alert: 1,
      athletic: 1,
      nature: 1,
      stealth: 1,
      charm: 1,
      etiquette: 1,
      intimidate: 1,
      perform: 1,
    },
    statuses: [],
    abilityId: 'sguardofermo',
    knownMoveIds: ['azione'],
    ...overrides,
  });

  const makeMove = (overrides: Partial<MoveData> = {}): MoveData => ({
    id: 'test-move',
    name: 'Test Move',
    nameIt: 'Mossa Test',
    type: 'Normal',
    category: 'Physical',
    power: 2,
    accuracyAttributes: ['dexterity'],
    accuracySkills: ['brawl'],
    damageAttributes: ['strength'],
    target: 'single',
    effectIt: '',
    ...overrides,
  });

  it('Riparo Completo (cover === "full") previene il danno a fine round di Tempesta di Sabbia e Bufera (Corebook v3.0 p. 93)', () => {
    const normalSp = makeSpecies('eevee', ['Normal'], 4);
    const atk = makeMon({ instanceId: 'atk-1', speciesId: 'eevee', nickname: 'Attaccante', currentHp: 8 });
    const def = makeMon({ instanceId: 'def-1', speciesId: 'eevee', nickname: 'Difensore', currentHp: 8 });

    // Direct helper check: full cover blocks both sandstorm and hail; half/none still take 1 damage
    expect(
      weatherModule.getWeatherEndOfRoundDamage('sandstorm', atk, ['Normal'], {
        hasSpecies: true,
        cover: 'full',
      }).damage,
    ).toBe(0);
    expect(
      weatherModule.getWeatherEndOfRoundDamage('hail', atk, ['Normal'], {
        hasSpecies: true,
        cover: 'full',
      }).damage,
    ).toBe(0);
    expect(
      weatherModule.getWeatherEndOfRoundDamage('sandstorm', atk, ['Normal'], {
        hasSpecies: true,
        cover: 'half',
      }).damage,
    ).toBe(1);
    expect(
      weatherModule.getWeatherEndOfRoundDamage('hail', atk, ['Normal'], {
        hasSpecies: true,
        cover: 'none',
      }).damage,
    ).toBe(1);

    // processEndOfRoundStatuses forwards cover
    const fullCoverProc = processEndOfRoundStatuses(atk, normalSp, 'videogame', {
      weather: 'sandstorm',
      cover: 'full',
    });
    expect(fullCoverProc.totalDamage).toBe(0);
    expect(fullCoverProc.updatedPokemon.currentHp).toBe(8);

    const noCoverProc = processEndOfRoundStatuses(atk, normalSp, 'videogame', {
      weather: 'sandstorm',
      cover: 'none',
    });
    expect(noCoverProc.totalDamage).toBe(1);
    expect(noCoverProc.updatedPokemon.currentHp).toBe(7);

    // applyEndOfRoundTickInArena forwards attackerCover and defenderCover from battlefield
    const arena = {
      attackerId: atk.instanceId,
      defenderId: def.instanceId,
      attackerActionNumber: 1,
      defenderActionNumber: 1,
      attackerModifiers: {},
      defenderModifiers: {},
      round: 1,
      battlefield: {
        terrain: 'none' as const,
        attackerHazards: [],
        defenderHazards: [],
        attackerScreens: [],
        defenderScreens: [],
        attackerCover: 'full' as const,
        defenderCover: 'half' as const,
      },
      combatLog: [],
    };
    const tick = applyEndOfRoundTickInArena({
      arena,
      weather: 'hail',
      attacker: atk,
      defender: def,
      attackerSpecies: normalSp,
      defenderSpecies: normalSp,
      defenseMode: 'videogame',
    });
    expect(tick.updatedAttacker?.currentHp).toBe(8);
    expect(tick.updatedDefender?.currentHp).toBe(7);
  });

  it('resolveReaction (Contrasto) e getMoveEffectivenessPreview applicano Vento Misterioso e getEffectiveTypesWithEnvironment (Corebook v3.0 p. 94)', () => {
    const flyingSp = makeSpecies('pidgeot', ['Flying'], 4);
    const fireSp = makeSpecies('charmeleon', ['Fire'], 4);
    const defender = makeMon({ speciesId: 'pidgeot', nickname: 'Pidgeot' });
    const attacker = makeMon({ speciesId: 'charmeleon', nickname: 'Charmeleon' });
    const electricIncoming = makeMove({
      id: 'fulmine',
      nameIt: 'Fulmine',
      type: 'Electric',
      category: 'Special',
    });
    const waterClash = makeMove({
      id: 'pistolacqua',
      nameIt: 'Pistolacqua',
      type: 'Water',
      category: 'Special',
    });

    // Under Vento Misterioso ('strong-winds'), Flying weakness to Electric is removed in both preview and Clash
    const previewNormal = getMoveEffectivenessPreview(
      electricIncoming,
      defender,
      flyingSp,
      typeChart,
      { weather: 'none' },
    );
    expect(previewNormal.modifier).toBe(1);
    expect(previewNormal.tag).toBe('super');

    const previewWinds = getMoveEffectivenessPreview(
      electricIncoming,
      defender,
      flyingSp,
      typeChart,
      { weather: 'strong-winds' },
    );
    expect(previewWinds.modifier).toBe(0);
    expect(previewWinds.tag).toBe('neutral');

    // Deterministic high roll so Clash always succeeds (>= 1 net success)
    const alwaysSix = () => 0.99;
    const clashNormal = resolveReaction(
      'clash',
      defender,
      flyingSp,
      fireSp,
      1,
      electricIncoming,
      'videogame',
      typeChart,
      {
        attacker,
        clashMove: waterClash,
        weather: 'none',
      },
      alwaysSix,
    );
    expect(clashNormal.succeeded).toBe(true);
    expect(clashNormal.clashDamageToDefender).toBe(2); // 1 + 1 (Super Effective)
    expect(clashNormal.clashDamageToAttacker).toBe(2); // Water vs Fire = +1

    const clashWinds = resolveReaction(
      'clash',
      defender,
      flyingSp,
      fireSp,
      1,
      electricIncoming,
      'videogame',
      typeChart,
      {
        attacker,
        clashMove: waterClash,
        weather: 'strong-winds',
      },
      alwaysSix,
    );
    expect(clashWinds.succeeded).toBe(true);
    expect(clashWinds.clashDamageToDefender).toBe(1); // Vento Misterioso removes Electric weakness on Flying

    // Sprinklers environment challenge turns combatants into Water-type via getEffectiveTypesWithEnvironment
    const clashSprinklers = resolveReaction(
      'clash',
      defender,
      flyingSp,
      fireSp,
      1,
      electricIncoming,
      'videogame',
      typeChart,
      {
        attacker,
        clashMove: makeMove({
          id: 'braciere',
          nameIt: 'Braciere',
          type: 'Fire',
          category: 'Special',
        }),
        envChallenge: 'sprinklers',
      },
      alwaysSix,
    );
    expect(clashSprinklers.succeeded).toBe(true);
    // Fire attacker soaked by sprinklers becomes Water-type, resisting Fire (1 - 1 = 0 clash damage)
    expect(clashSprinklers.clashDamageToAttacker).toBe(0);
    // Electric vs Water-soaked defender is still Super Effective (1 + 1 = 2 clash damage)
    expect(clashSprinklers.clashDamageToDefender).toBe(2);
  });

  it('Slavina concede +2 dadi solo con Neve (non Bufera) con etichetta aggiornata (Corebook v3.0 p. 495)', () => {
    const atk = makeMon();
    const def = makeMon();
    const slavina = makeMove({
      id: 'slavina',
      nameIt: 'Slavina',
      type: 'Ice',
      category: 'Physical',
    });

    const underSnow = resolveDynamicMoveBonus({
      move: slavina,
      attacker: atk,
      defender: def,
      attackerDexterity: 3,
      defenderDexterity: 3,
      weather: 'snow',
    });
    expect(underSnow.bonusDice).toBe(2);
    expect(underSnow.notes.some((n) => n.includes('+2 Neve') && !n.includes('Bufera'))).toBe(true);

    const underHail = resolveDynamicMoveBonus({
      move: slavina,
      attacker: atk,
      defender: def,
      attackerDexterity: 3,
      defenderDexterity: 3,
      weather: 'hail',
    });
    expect(underHail.bonusDice).toBe(0);
  });

  it('Trasformazione copia la Vitalità del bersaglio (aggiornando Difesa) ma preserva i PS massimi originali e ripristina al revert (Corebook v3.0 p. 520)', () => {
    const dittoSp = makeSpecies('ditto', ['Normal'], 4);
    const snorlaxSp = makeSpecies('snorlax', ['Normal'], 10);
    const ditto = makeMon({
      instanceId: 'ditto-tr',
      speciesId: 'ditto',
      nickname: 'Ditto',
      attributes: { strength: 1, dexterity: 2, vitality: 2, special: 1, insight: 2 },
      currentHp: 6,
      knownMoveIds: ['trasformazione'],
    });
    const snorlax = makeMon({
      instanceId: 'snorlax-tr',
      speciesId: 'snorlax',
      nickname: 'Snorlax',
      attributes: { strength: 5, dexterity: 1, vitality: 6, special: 2, insight: 4 },
      currentHp: 16,
      knownMoveIds: ['corposcontro'],
    });

    const derivedBefore = calculateDerivedStats(ditto, dittoSp, 'videogame');
    const tr = applyTransformToPokemon({
      actor: ditto,
      target: snorlax,
      targetSpecies: snorlaxSp,
      sourceSpecies: dittoSp,
    });
    expect(tr.ok).toBe(true);
    expect(tr.updatedActor.attributes.vitality).toBe(6);
    expect(tr.updatedActor.transformedState?.originalAttributes.vitality).toBe(2);

    const derivedDuring = calculateDerivedStats(tr.updatedActor, dittoSp, 'videogame');
    expect(derivedDuring.maxHp).toBe(derivedBefore.maxHp);
    expect(derivedDuring.baseDefense).toBeGreaterThan(derivedBefore.baseDefense);

    const reverted = revertTransformOnPokemon(tr.updatedActor);
    expect(reverted.attributes.vitality).toBe(2);
    const derivedAfter = calculateDerivedStats(reverted, dittoSp, 'videogame');
    expect(derivedAfter.maxHp).toBe(derivedBefore.maxHp);
    expect(derivedAfter.baseDefense).toBe(derivedBefore.baseDefense);
  });

  it('resolveMultiHitAttack accumula defenderStatBoosts da Vulneropolizza una sola volta e rispetta Inversione (Corebook v3.0 p. 133)', () => {
    const atkSp = makeSpecies('scizor', ['Rock'], 4);
    const defSp = makeSpecies('charizard', ['Fire', 'Flying'], 8);
    const atk = makeMon({
      instanceId: 'atk-mh',
      speciesId: 'scizor',
      nickname: 'Attaccante',
      attributes: { strength: 3, dexterity: 4, vitality: 3, special: 2, insight: 2 },
    });
    const def = makeMon({
      instanceId: 'def-mh',
      speciesId: 'charizard',
      nickname: 'Difensore',
      currentHp: 20,
      attributes: { strength: 3, dexterity: 3, vitality: 4, special: 3, insight: 3 },
      heldItem: 'vulneropolizza',
    });
    const rockBlast = makeMove({
      id: 'cadutamassi',
      nameIt: 'Cadutamassi',
      type: 'Rock',
      category: 'Physical',
      power: 2,
    });

    const alwaysHit = () => 0.99;
    const res = resolveMultiHitAttack(
      {
        attacker: atk,
        attackerSpecies: atkSp,
        move: rockBlast,
        defender: def,
        actionNumber: 1,
        defenseMode: 'videogame',
      },
      {
        attacker: atk,
        attackerSpecies: atkSp,
        defender: def,
        defenderSpecies: defSp,
        move: rockBlast,
        defenseMode: 'videogame',
      },
      3,
      typeChart,
      alwaysHit,
    );

    expect(res.hitsLanded).toBeGreaterThanOrEqual(2);
    expect(res.updatedDefender?.heldItem).toBeUndefined();
    expect(res.updatedDefender?.itemConsumedInBattle).toBe(true);
    // Consumed only once across multiple super-effective hits
    expect(res.defenderStatBoosts).toEqual({ strength: 1, special: 1 });
    expect(
      res.perHitLogs.filter((l) => l.includes('Vulneropolizza')).length,
    ).toBe(1);

    // Inversione (Contrary) inverts Vulneropolizza boosts to -1/-1 and still consumes only once
    const contraryDef = makeMon({
      ...def,
      instanceId: 'def-mh-contrary',
      abilityId: 'inversione',
      heldItem: 'vulneropolizza',
    });
    const contraryRes = resolveMultiHitAttack(
      {
        attacker: atk,
        attackerSpecies: atkSp,
        move: rockBlast,
        defender: contraryDef,
        actionNumber: 1,
        defenseMode: 'videogame',
      },
      {
        attacker: atk,
        attackerSpecies: atkSp,
        defender: contraryDef,
        defenderSpecies: defSp,
        move: rockBlast,
        defenseMode: 'videogame',
      },
      3,
      typeChart,
      alwaysHit,
    );
    expect(contraryRes.updatedDefender?.heldItem).toBeUndefined();
    expect(contraryRes.updatedDefender?.itemConsumedInBattle).toBe(true);
    expect(contraryRes.defenderStatBoosts).toEqual({ strength: -1, special: -1 });
    expect(
      contraryRes.perHitLogs.filter((l) => l.includes('Vulneropolizza')).length,
    ).toBe(1);
  });
});

describe('Corebook v3.0 — Forza Interiore, Corpochiaro, Disinvoltura, Timerless Weather, Caramella Rara & Pokémarket', () => {
  const speciesMap = Object.fromEntries(
    (pokedexData as PokemonSpecies[]).map((s) => [s.id, s]),
  );
  const movesMap = Object.fromEntries(
    (movesData as MoveData[]).map((m) => [m.id, m]),
  );
  const itemsMap = Object.fromEntries(
    (itemsData as ItemData[]).map((i) => [i.id, i]),
  );

  it('adds permanent +1 maxWill for Forza Interiore (forza-interiore / inner-focus / fuocodentro) in calculateDerivedStats', () => {
    const pikachu = speciesMap.pikachu;
    const baseMon = createPokemonFromSpecies(pikachu, 'starter', movesMap, {
      defenseMode: 'videogame',
      nickname: 'WillTester',
    });
    baseMon.abilityId = 'statico';
    baseMon.vitaminWillBonus = 2;

    const baseStats = calculateDerivedStats(baseMon, pikachu, 'videogame');
    const expectedBase = baseMon.attributes.insight + 3 + 0 + 2;
    expect(baseStats.maxWill).toBe(expectedBase);

    for (const abilityId of ['forza-interiore', 'inner-focus', 'fuocodentro']) {
      const innerMon: PokemonInstance = { ...baseMon, abilityId };
      const stats = calculateDerivedStats(innerMon, pikachu, 'videogame');
      expect(stats.maxWill).toBe(expectedBase + 1);
    }
  });

  it('resolves Corpochiaro (blocks all opponent stat changes), Fumo Bianco/Metalprotezione (drops only), and Disinvoltura/simple (+/-1 extra)', () => {
    // Corpochiaro blocks both opponent +1 and -1
    const clearBodyOppUp = resolveStatChangeWithAbilities({
      target: 'corpochiaro',
      source: '',
      stat: 'strength',
      delta: 1,
      isSelfInflicted: false,
    });
    expect(clearBodyOppUp.blocked).toBe(true);
    expect(clearBodyOppUp.effectiveDelta).toBe(0);

    const clearBodyOppDown = resolveStatChangeWithAbilities({
      target: 'clear-body',
      source: '',
      stat: 'defense',
      delta: -1,
      isSelfInflicted: false,
    });
    expect(clearBodyOppDown.blocked).toBe(true);
    expect(clearBodyOppDown.effectiveDelta).toBe(0);

    // Corpochiaro allows self-inflicted +1 and -1
    const clearBodySelfUp = resolveStatChangeWithAbilities({
      target: 'corpochiaro',
      source: 'corpochiaro',
      stat: 'strength',
      delta: 1,
      isSelfInflicted: true,
    });
    expect(clearBodySelfUp.blocked).toBe(false);
    expect(clearBodySelfUp.effectiveDelta).toBe(1);

    const clearBodySelfDown = resolveStatChangeWithAbilities({
      target: 'corpochiaro',
      source: 'corpochiaro',
      stat: 'defense',
      delta: -1,
      isSelfInflicted: true,
    });
    expect(clearBodySelfDown.blocked).toBe(false);
    expect(clearBodySelfDown.effectiveDelta).toBe(-1);

    // Fumo Bianco & Metalprotezione still block opponent drops but allow opponent increases
    for (const ab of ['fumo-bianco', 'metalprotezione']) {
      expect(
        resolveStatChangeWithAbilities({
          target: ab,
          source: '',
          stat: 'strength',
          delta: -1,
          isSelfInflicted: false,
        }).blocked,
      ).toBe(true);
      const oppUp = resolveStatChangeWithAbilities({
        target: ab,
        source: '',
        stat: 'strength',
        delta: 1,
        isSelfInflicted: false,
      });
      expect(oppUp.blocked).toBe(false);
      expect(oppUp.effectiveDelta).toBe(1);
    }

    // Disinvoltura (and 'simple' alias) adds +1 to positive deltas and -1 to negative deltas
    for (const ab of ['disinvoltura', 'simple']) {
      const boost = resolveStatChangeWithAbilities({
        target: ab,
        source: ab,
        stat: 'strength',
        delta: 1,
        isSelfInflicted: true,
      });
      expect(boost.blocked).toBe(false);
      expect(boost.effectiveDelta).toBe(2);

      const drop = resolveStatChangeWithAbilities({
        target: ab,
        source: '',
        stat: 'defense',
        delta: -1,
        isSelfInflicted: false,
      });
      expect(drop.blocked).toBe(false);
      expect(drop.effectiveDelta).toBe(-2);
    }
  });

  it('omits weatherRounds for Siccità, Piovischio, and Sabbiafiume with leave-field summary', () => {
    const cases = [
      { abilityId: 'siccita', weather: 'sunny', rock: 'rocciacalda' },
      { abilityId: 'piovischio', weather: 'rain', rock: 'rocciaumida' },
      { abilityId: 'sabbiafiume', weather: 'sandstorm', rock: 'roccialiscia' },
    ] as const;

    for (const c of cases) {
      const prompt = detectEntryAbilityPrompt({
        combatantRefId: `ref-${c.abilityId}`,
        pokemonId: `mon-${c.abilityId}`,
        pokemonName: 'Setter',
        side: 'player',
        abilityId: c.abilityId,
        heldItemId: c.rock,
        currentWeather: 'none',
      });
      expect(prompt).not.toBeNull();
      expect(prompt?.weather).toBe(c.weather);
      expect(prompt?.weatherRounds).toBeUndefined();
      expect(prompt?.summaryIt.toLowerCase()).toContain('lascia il campo');
      const applied = resolveEntryAbilityApplication(prompt!);
      expect(applied.weather).toBe(c.weather);
      expect(applied.weatherRounds).toBeUndefined();
    }
  });

  it('supports Caramella Rara on Social & Physical attributes, replaces prior boost safely, preserves across evolution/retrain, and keeps legacy rareCandyBoosts compatibility', () => {
    const pikachu = speciesMap.pikachu;
    const raichu = speciesMap.raichu;
    const rareCandy = itemsMap['caramella-rara'];
    const baseMon = createPokemonFromSpecies(pikachu, 'starter', movesMap, {
      defenseMode: 'videogame',
      nickname: 'CandyPika',
    });
    const baseDerived = calculateDerivedStats(baseMon, pikachu, 'videogame');
    baseMon.currentHp = baseDerived.maxHp;
    baseMon.currentWill = baseDerived.maxWill;

    const trainer = normalizeTrainer({
      inventory: { 'caramella-rara': 5 },
    });

    // 1. Boost vitality (+1 maxHp & +1 currentHp)
    const vitRes = applyVitaminToPokemon(
      trainer,
      baseMon,
      pikachu,
      rareCandy,
      'videogame',
      { targetAttribute: 'vitality' },
    );
    expect(vitRes.ok).toBe(true);
    expect(vitRes.updatedPokemon.attributes.vitality).toBe(
      baseMon.attributes.vitality + 1,
    );
    expect(vitRes.updatedPokemon.currentHp).toBe(baseDerived.maxHp + 1);
    expect(vitRes.updatedPokemon.rareCandyBoosts).toEqual({ vitality: 1 });
    expect(vitRes.updatedPokemon.rareCandyUsedCount).toBe(1);

    // 2. Replace vitality boost with insight (reverts vitality & clamps currentHp, boosts insight & currentWill)
    const insRes = applyVitaminToPokemon(
      vitRes.updatedTrainer,
      vitRes.updatedPokemon,
      pikachu,
      rareCandy,
      'videogame',
      { targetAttribute: 'insight' },
    );
    expect(insRes.ok).toBe(true);
    expect(insRes.updatedPokemon.attributes.vitality).toBe(
      baseMon.attributes.vitality,
    );
    expect(insRes.updatedPokemon.currentHp).toBe(baseDerived.maxHp);
    expect(insRes.updatedPokemon.attributes.insight).toBe(
      baseMon.attributes.insight + 1,
    );
    expect(insRes.updatedPokemon.currentWill).toBe(baseDerived.maxWill + 1);
    expect(insRes.updatedPokemon.rareCandyBoosts).toEqual({ insight: 1 });
    expect(insRes.updatedPokemon.rareCandyUsedCount).toBe(1);

    // 3. Replace insight boost with Social Attribute 'beauty' (reverts insight & clamps currentWill, boosts beauty without spending social budget)
    const socialRes = applyVitaminToPokemon(
      insRes.updatedTrainer,
      insRes.updatedPokemon,
      pikachu,
      rareCandy,
      'videogame',
      { targetAttribute: 'beauty' },
    );
    expect(socialRes.ok).toBe(true);
    expect(socialRes.updatedPokemon.attributes.insight).toBe(
      baseMon.attributes.insight,
    );
    expect(socialRes.updatedPokemon.currentWill).toBe(baseDerived.maxWill);
    expect(socialRes.updatedPokemon.socialAttributes.beauty).toBe(
      baseMon.socialAttributes.beauty + 1,
    );
    expect(socialRes.updatedPokemon.rareCandyBoosts).toEqual({ beauty: 1 });
    expect(socialRes.updatedPokemon.rareCandyUsedCount).toBe(1);
    expect(
      getSpentPoints(socialRes.updatedPokemon, pikachu).socialPointsSpent,
    ).toBe(0);

    // 4. Social Rare Candy boost survives evolution (keep & freeRetrain) and retrainPokemon
    const evoKeep = evolvePokemon(
      socialRes.updatedPokemon,
      pikachu,
      raichu,
      'videogame',
      { freeRetrain: false },
    );
    expect(evoKeep.ok).toBe(true);
    expect(evoKeep.updatedPokemon.rareCandyBoosts).toEqual({ beauty: 1 });
    expect(evoKeep.updatedPokemon.socialAttributes.beauty).toBe(
      baseMon.socialAttributes.beauty + 1,
    );
    expect(
      getSpentPoints(evoKeep.updatedPokemon, raichu).socialPointsSpent,
    ).toBe(0);

    const evoRetrain = evolvePokemon(
      socialRes.updatedPokemon,
      pikachu,
      raichu,
      'videogame',
      { freeRetrain: true },
    );
    expect(evoRetrain.ok).toBe(true);
    expect(evoRetrain.updatedPokemon.rareCandyBoosts).toEqual({ beauty: 1 });
    expect(evoRetrain.updatedPokemon.socialAttributes.beauty).toBe(2);
    expect(
      getSpentPoints(evoRetrain.updatedPokemon, raichu).socialPointsSpent,
    ).toBe(0);

    const retrainRes = retrainPokemon(
      socialRes.updatedPokemon,
      pikachu,
      'videogame',
      { spendTp: false },
    );
    expect(retrainRes.ok).toBe(true);
    expect(retrainRes.updatedPokemon.rareCandyBoosts).toEqual({ beauty: 1 });
    expect(retrainRes.updatedPokemon.socialAttributes.beauty).toBe(2);
    expect(
      getSpentPoints(retrainRes.updatedPokemon, pikachu).socialPointsSpent,
    ).toBe(0);

    // 5. Master override stacks Social + Physical Rare Candy with soft warning
    const stackedRes = applyVitaminToPokemon(
      socialRes.updatedTrainer,
      socialRes.updatedPokemon,
      pikachu,
      rareCandy,
      'videogame',
      { targetAttribute: 'cool', allowMasterOverride: true },
    );
    expect(stackedRes.ok).toBe(true);
    expect(stackedRes.warningCode).toBe('rare_candy_limit');
    expect(stackedRes.warningIt).toBeTruthy();
    expect(stackedRes.updatedPokemon.rareCandyUsedCount).toBe(2);
    expect(stackedRes.updatedPokemon.rareCandyBoosts).toEqual({
      beauty: 1,
      cool: 1,
    });
    expect(
      getSpentPoints(stackedRes.updatedPokemon, pikachu).socialPointsSpent,
    ).toBe(0);

    // 6. Legacy physical-only rareCandyBoosts save remains fully compatible
    const legacySave: PokemonInstance = {
      ...baseMon,
      attributes: {
        ...baseMon.attributes,
        strength: baseMon.attributes.strength + 1,
      },
      rareCandyUsedCount: 1,
      rareCandyBoosts: { strength: 1 },
    };
    expect(getSpentPoints(legacySave, pikachu).attributePointsSpent).toBe(0);
    const legacyReplaced = applyVitaminToPokemon(
      trainer,
      legacySave,
      pikachu,
      rareCandy,
      'videogame',
      { targetAttribute: 'cute' },
    );
    expect(legacyReplaced.ok).toBe(true);
    expect(legacyReplaced.updatedPokemon.attributes.strength).toBe(
      baseMon.attributes.strength,
    );
    expect(legacyReplaced.updatedPokemon.socialAttributes.cute).toBe(
      baseMon.socialAttributes.cute + 1,
    );
    expect(legacyReplaced.updatedPokemon.rareCandyBoosts).toEqual({ cute: 1 });
    expect(legacyReplaced.updatedPokemon.rareCandyUsedCount).toBe(1);
  });

  it('enforces Corebook v3.0 MT/DT prices, null Held Item prices, and buyItem masterOverridePrice', () => {
    const expectedTmPrices: Record<string, number> = {
      'mt-protezione': 15000,
      'mt-tuononda': 15000,
      'mt-fulmine': 20000,
      'mt-lanciafiamme': 20000,
      'mt-aeroassalto': 20000,
      'mt-surf': 50000,
      'mt-sbadiglio': 5000,
      'mt-forbice-x': 10000,
    };
    for (const [id, expectedPrice] of Object.entries(expectedTmPrices)) {
      expect(itemsMap[id]?.price).toBe(expectedPrice);
    }

    const nullPriceHeldIds = [
      'vigorerba',
      'erbachiara',
      'mentalerba',
      'palloncino',
      'creta-luce',
      'bandana',
      'grandilente',
      'visierantisabbia',
      'roccia-di-re',
      'elettrorizzatore',
      'magmatore',
      'copertura',
      'dubbiodisco',
      'squama-drago',
      'upgrade',
      'dente-abissi',
      'squama-abissi',
      'squama-bella',
      'bustina-aromi',
      'dolcespuma',
      'terrorpanno',
    ];
    for (const id of nullPriceHeldIds) {
      expect(itemsMap[id]).toBeDefined();
      expect(itemsMap[id].price).toBeNull();
    }

    const richTrainer = normalizeTrainer({ money: 10000 });
    const bandana = itemsMap.bandana;

    // Default buyItem rejects price: null items
    const blocked = buyItem(richTrainer, bandana, 1);
    expect(blocked.ok).toBe(false);
    expect(blocked.updatedTrainer.money).toBe(10000);

    // Master override price allows purchase with soft warning
    const overrideRes = buyItem(richTrainer, bandana, 2, {
      masterOverridePrice: 2500,
    });
    expect(overrideRes.ok).toBe(true);
    expect(overrideRes.totalPrice).toBe(5000);
    expect(overrideRes.updatedTrainer.money).toBe(5000);
    expect(overrideRes.updatedTrainer.inventory?.bandana).toBe(2);
    expect(overrideRes.warningIt).toBeTruthy();

    // Invalid override price is rejected safely
    expect(
      buyItem(richTrainer, bandana, 1, { masterOverridePrice: -100 }).ok,
    ).toBe(false);
    expect(
      buyItem(richTrainer, bandana, 1, { masterOverridePrice: Number.NaN }).ok,
    ).toBe(false);
  });
});

describe('Engine defensive guards: Sewer Terastallize, non-finite dice/weather, and nullish statuses', () => {
  const makeSpecies = (
    id: string,
    types: PokemonSpecies['types'],
  ): PokemonSpecies => ({
    id,
    dexNumber: 1,
    name: id,
    types,
    baseHp: 4,
    attributes: {
      strength: { min: 1, max: 5 },
      dexterity: { min: 1, max: 5 },
      vitality: { min: 1, max: 5 },
      special: { min: 1, max: 5 },
      insight: { min: 1, max: 5 },
    },
    abilities: [],
    suggestedRank: 'starter',
    evolutiveStage: 'First',
    evolutionInfoIt: '',
    heightM: 0.7,
    weightKg: 10,
    descriptionIt: '',
    learnset: [],
  });

  const alwaysSixRng = () => 0.99;

  it('rollEnvChallengeEndOfRound resolves active Terastallize types for sewer Poison/Steel immunity and vulnerability', () => {
    const normalSp = makeSpecies('normal-mon', ['Normal']);
    const poisonSp = makeSpecies('poison-mon', ['Poison']);
    const steelSp = makeSpecies('steel-mon', ['Steel']);
    const mon = createPokemonFromSpecies(normalSp, 'starter', {});

    // Non-Poison/Steel Terastallized into Poison or Steel gains Sewer immunity
    const teraPoison = rollEnvChallengeEndOfRound(
      mon,
      normalSp,
      'sewer',
      alwaysSixRng,
      {
        activeTransform: {
          kind: 'terastallize',
          teraType: 'Poison',
        },
      },
    );
    expect(teraPoison).toEqual({
      triggered: false,
      statusToApply: null,
      summaryIt: null,
    });

    const teraSteel = rollEnvChallengeEndOfRound(
      mon,
      normalSp,
      'sewer',
      alwaysSixRng,
      {
        activeTransform: {
          kind: 'terastallize',
          teraType: 'Steel',
        },
      },
    );
    expect(teraSteel).toEqual({
      triggered: false,
      statusToApply: null,
      summaryIt: null,
    });

    // Poison or Steel Terastallized into a non-immune type becomes vulnerable to Sewer poison
    const poisonTeraFire = rollEnvChallengeEndOfRound(
      mon,
      poisonSp,
      'sewer',
      alwaysSixRng,
      {
        activeTransform: {
          kind: 'terastallize',
          teraType: 'Fire',
        },
      },
    );
    expect(poisonTeraFire.triggered).toBe(true);
    expect(poisonTeraFire.statusToApply).toBe('poison');

    const steelTeraWater = rollEnvChallengeEndOfRound(
      mon,
      steelSp,
      'sewer',
      alwaysSixRng,
      {
        activeTransform: {
          kind: 'terastallize',
          teraType: 'Water',
        },
      },
    );
    expect(steelTeraWater.triggered).toBe(true);
    expect(steelTeraWater.statusToApply).toBe('poison');

    // Absent or non-Terastallize activeTransform preserves base species.types immunity
    const basePoisonImmune = rollEnvChallengeEndOfRound(
      mon,
      poisonSp,
      'sewer',
      alwaysSixRng,
      {
        activeTransform: {
          kind: 'mega',
        },
      },
    );
    expect(basePoisonImmune.triggered).toBe(false);
    expect(basePoisonImmune.statusToApply).toBeNull();
  });

  it('rollDicePool and rollChanceDice clamp non-finite diceCount values (NaN, Infinity, -Infinity) to 0', () => {
    const nonFiniteValues = [
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
    ];

    for (const count of nonFiniteValues) {
      let rngCalls = 0;
      const countingRng = () => {
        rngCalls += 1;
        return 0.99;
      };

      expect(rollDicePool(count, countingRng)).toEqual({
        dice: [],
        successes: 0,
        diceCount: 0,
      });
      expect(rollChanceDice(count, countingRng)).toEqual({
        dice: [],
        triggered: false,
      });
      expect(rngCalls).toBe(0);
    }
  });

  it('rollExtremeWeatherStartOfRoundHazard skips non-finite stat values across all extreme weathers', () => {
    const normalSp = makeSpecies('weather-mon', ['Normal']);
    const baseMon = createPokemonFromSpecies(normalSp, 'starter', {});
    const nonFiniteValues = [
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
    ];

    for (const badStat of nonFiniteValues) {
      // Via options overrides
      expect(
        rollExtremeWeatherStartOfRoundHazard(
          'harsh-sunlight',
          baseMon,
          ['Normal'],
          () => 0,
          { vitalityOverride: badStat },
        ),
      ).toEqual({ triggered: false, checked: false, damage: 0 });

      expect(
        rollExtremeWeatherStartOfRoundHazard(
          'heavy-rain',
          baseMon,
          ['Normal'],
          () => 0,
          { vitalityOverride: badStat },
        ),
      ).toEqual({ triggered: false, checked: false, damage: 0 });

      expect(
        rollExtremeWeatherStartOfRoundHazard(
          'strong-winds',
          baseMon,
          ['Normal'],
          () => 0,
          { dexterityOverride: badStat },
        ),
      ).toEqual({ triggered: false, checked: false, damage: 0 });

      // Via corrupted attributes directly on pokemon
      const badAttrMon = {
        ...baseMon,
        attributes: {
          ...baseMon.attributes,
          vitality: badStat,
          dexterity: badStat,
        },
      };
      expect(
        rollExtremeWeatherStartOfRoundHazard(
          'harsh-sunlight',
          badAttrMon,
          ['Normal'],
          () => 0,
        ),
      ).toEqual({ triggered: false, checked: false, damage: 0 });
      expect(
        rollExtremeWeatherStartOfRoundHazard(
          'heavy-rain',
          badAttrMon,
          ['Normal'],
          () => 0,
        ),
      ).toEqual({ triggered: false, checked: false, damage: 0 });
      expect(
        rollExtremeWeatherStartOfRoundHazard(
          'strong-winds',
          badAttrMon,
          ['Normal'],
          () => 0,
        ),
      ).toEqual({ triggered: false, checked: false, damage: 0 });
    }
  });

  it('getConfusionPenaltyIfActive safely handles nullish statuses and returns rank-appropriate penalty when confused', () => {
    const sp = makeSpecies('confuse-mon', ['Normal']);
    const starter = createPokemonFromSpecies(sp, 'starter', {});
    const ace = createPokemonFromSpecies(sp, 'ace', {});
    const champion = createPokemonFromSpecies(sp, 'champion', {});

    const undefinedStatuses = {
      ...starter,
      statuses: undefined,
    } as unknown as PokemonInstance;
    const nullStatuses = {
      ...starter,
      statuses: null,
    } as unknown as PokemonInstance;

    expect(statusesModule.getConfusionPenaltyIfActive(undefinedStatuses)).toBe(
      0,
    );
    expect(statusesModule.getConfusionPenaltyIfActive(nullStatuses)).toBe(0);
    expect(statusesModule.getConfusionPenaltyIfActive(starter)).toBe(0);

    expect(
      statusesModule.getConfusionPenaltyIfActive({
        ...starter,
        statuses: [{ id: 'confusion', roundsElapsed: 0, treatmentSuccesses: 0 }],
      }),
    ).toBe(1);
    expect(
      statusesModule.getConfusionPenaltyIfActive({
        ...ace,
        statuses: [{ id: 'confusion', roundsElapsed: 0, treatmentSuccesses: 0 }],
      }),
    ).toBe(2);
    expect(
      statusesModule.getConfusionPenaltyIfActive({
        ...champion,
        statuses: [{ id: 'confusion', roundsElapsed: 0, treatmentSuccesses: 0 }],
      }),
    ).toBe(3);
  });
});

describe('Corebook v3.0 [p. 552, 566, 580, 584, 592]: Bypass scopes, Gelofaccia Special shield & Accendilotta Support stance', () => {
  const chart = typeChartData as TypeChart;
  const alwaysSixRng = () => 0.99;
  const alwaysOneRng = () => 0.0;

  const mkSp = (
    types: [PokemonType] | [PokemonType, PokemonType],
    baseHp = 6,
  ): PokemonSpecies => ({
    id: `cb3-${types.join('-').toLowerCase()}`,
    dexNumber: 999,
    name: 'TestMon',
    types,
    baseHp,
    suggestedRank: 'standard',
    evolutiveStage: 'First',
    evolutionInfoIt: '',
    descriptionIt: '',
    heightM: 1,
    weightKg: 10,
    attributes: {
      strength: { min: 1, max: 5 },
      dexterity: { min: 1, max: 5 },
      vitality: { min: 1, max: 5 },
      special: { min: 1, max: 5 },
      insight: { min: 1, max: 5 },
    },
    abilities: [],
    learnset: [],
  });

  const mkMon = (overrides: Partial<PokemonInstance> = {}): PokemonInstance => ({
    instanceId: 'cb3-mon',
    speciesId: 'cb3-normal',
    nickname: 'TestMon',
    nature: 'Docile',
    rank: 'standard',
    abilityId: 'none',
    attributes: { strength: 3, dexterity: 2, vitality: 2, special: 3, insight: 2 },
    socialAttributes: { tough: 1, cool: 1, beauty: 1, cute: 1, clever: 1 },
    skills: {
      brawl: 1,
      channel: 1,
      clash: 1,
      evasion: 1,
      alert: 0,
      athletic: 0,
      nature: 0,
      stealth: 0,
      charm: 0,
      etiquette: 0,
      intimidate: 0,
      perform: 0,
    },
    currentHp: 8,
    currentWill: 5,
    trainingPoints: 0,
    happiness: 2,
    loyalty: 2,
    statuses: [],
    knownMoveIds: [],
    ...overrides,
  });

  const mkMove = (overrides: Partial<MoveData> = {}): MoveData => ({
    id: 'cb3-move',
    name: 'Test Move',
    nameIt: 'Mossa Test',
    type: 'Normal',
    category: 'Physical',
    power: 3,
    accuracyAttributes: ['strength'],
    accuracySkills: ['brawl'],
    effectIt: '',
    target: 'single',
    ...overrides,
  });

  it('Accendilotta [p. 552]: switches to Shield Forme on any Support move and to Blade Forme on Physical/Special moves', () => {
    const aegislashBlade = mkMon({
      nickname: 'Aegislash',
      abilityId: 'accendilotta',
      bladeFormeActive: true,
    });
    const aegislashShield = mkMon({
      nickname: 'Aegislash',
      abilityId: 'accendilotta',
      bladeFormeActive: false,
    });

    // Corebook v3.0 [p. 552]: Forme is locked at start of round; mismatched categories warn without mid-round toggling
    const swordsDance = resolveStanceChangeBeforeMove(
      aegislashBlade,
      mkMove({ id: 'danzaspada', nameIt: 'Danzaspada', category: 'Support', power: 0 }),
    );
    expect(swordsDance.changed).toBe(false);
    expect(swordsDance.allowed).toBe(false);
    expect(swordsDance.nextBladeFormeActive).toBe(true);

    const toxic = resolveStanceChangeBeforeMove(
      aegislashBlade,
      mkMove({ id: 'tossina', nameIt: 'Tossina', category: 'Support', power: 0 }),
    );
    expect(toxic.changed).toBe(false);
    expect(toxic.allowed).toBe(false);
    expect(toxic.nextBladeFormeActive).toBe(true);

    // Already in Shield Forme: Support move is allowed without change
    const alreadyShield = resolveStanceChangeBeforeMove(
      aegislashShield,
      mkMove({ id: 'danzaspada', nameIt: 'Danzaspada', category: 'Support', power: 0 }),
    );
    expect(alreadyShield.changed).toBe(false);
    expect(alreadyShield.allowed).toBe(true);
    expect(alreadyShield.nextBladeFormeActive).toBe(false);

    // Shield Forme with Physical/Special moves warns and does not toggle mid-round
    const physToBlade = resolveStanceChangeBeforeMove(
      aegislashShield,
      mkMove({ id: 'spadasolenne', nameIt: 'Spadasolenne', category: 'Physical', power: 3 }),
    );
    expect(physToBlade.changed).toBe(false);
    expect(physToBlade.allowed).toBe(false);
    expect(physToBlade.nextBladeFormeActive).toBe(false);

    const specToBlade = resolveStanceChangeBeforeMove(
      aegislashShield,
      mkMove({ id: 'palla-ombra', nameIt: 'Palla Ombra', category: 'Special', power: 3 }),
    );
    expect(specToBlade.changed).toBe(false);
    expect(specToBlade.allowed).toBe(false);
    expect(specToBlade.nextBladeFormeActive).toBe(false);
  });

  it('Gelofaccia [p. 566]: absorbs up to 2 damage from Special and Physical moves, overflows to HP, and ignores Support moves', () => {
    const eiscue = mkMon({
      nickname: 'Eiscue',
      abilityId: 'gelofaccia',
      currentHp: 8,
    });

    // Direct helper: Special attack of 1 damage -> absorbed, 1 shield HP left
    const specHit1 = resolveIceFaceShieldDamage(eiscue, 1, 'Special');
    expect(specHit1.triggered).toBe(true);
    expect(specHit1.absorbedDamage).toBe(1);
    expect(specHit1.overflowDamage).toBe(0);
    expect(specHit1.remainingShieldHp).toBe(1);
    expect(specHit1.broken).toBe(false);

    // Direct helper: Special attack of 4 damage -> absorbs 2, overflows 2, breaks into Forma Scioglifaccia
    const specHitOverflow = resolveIceFaceShieldDamage(eiscue, 4, 'Special');
    expect(specHitOverflow.triggered).toBe(true);
    expect(specHitOverflow.absorbedDamage).toBe(2);
    expect(specHitOverflow.overflowDamage).toBe(2);
    expect(specHitOverflow.remainingShieldHp).toBe(0);
    expect(specHitOverflow.broken).toBe(true);

    // Direct helper: Support move does not trigger Gelofaccia
    const supportHit = resolveIceFaceShieldDamage(eiscue, 2, 'Support');
    expect(supportHit.triggered).toBe(false);
    expect(supportHit.remainingShieldHp).toBe(2);

    // rollDamage with a Special move consumes iceFaceHp first and passes overflow
    const attSp = mkSp(['Normal']);
    const defSp = mkSp(['Ice'], 6);
    const specialMove = mkMove({
      id: 'iperraggio-test',
      nameIt: 'Onda Speciale',
      type: 'Normal',
      category: 'Special',
      power: 3,
    });

    // 1 damage hit (alwaysOneRng) -> 0 finalDamage, 1 shield HP remaining
    const roll1 = rollDamage(
      {
        attacker: mkMon({ abilityId: 'none' }),
        attackerSpecies: attSp,
        defender: eiscue,
        defenderSpecies: defSp,
        move: specialMove,
        defenseMode: 'videogame',
      },
      chart,
      alwaysOneRng,
    );
    expect(roll1.finalDamage).toBe(0);
    expect(roll1.nextIceFaceHp).toBe(1);
    expect(roll1.setIceFaceBroken).toBeUndefined();

    // Heavy Special hit (alwaysSixRng -> 5 damage on 1 remaining shield HP) -> 4 overflow, broken
    const roll2 = rollDamage(
      {
        attacker: mkMon({ abilityId: 'none' }),
        attackerSpecies: attSp,
        defender: { ...eiscue, iceFaceHp: roll1.nextIceFaceHp },
        defenderSpecies: defSp,
        move: specialMove,
        defenseMode: 'videogame',
      },
      chart,
      alwaysSixRng,
    );
    expect(roll2.nextIceFaceHp).toBe(0);
    expect(roll2.setIceFaceBroken).toBe(true);
    expect(roll2.finalDamage).toBeGreaterThan(0);

    // Gelofaccia remains unignorable by Rompiforma, Teravolt, and Piroturbina
    for (const bypassAb of ['rompiforma', 'teravolt', 'piroturbina']) {
      const vsBypass = resolveIceFaceShieldDamage(eiscue, 2, 'Special', bypassAb);
      expect(vsBypass.triggered, bypassAb).toBe(true);
      expect(vsBypass.absorbedDamage, bypassAb).toBe(2);
      expect(vsBypass.overflowDamage, bypassAb).toBe(0);
      expect(vsBypass.broken, bypassAb).toBe(true);
    }
  });

  it('Rompiforma [p. 584] vs Teravolt/Piroturbina [p. 580, 592]: splits damage-immunity and full-effect bypass scopes', () => {
    expect(isDamageImmunityBypassAbility('rompiforma')).toBe(true);
    expect(isDamageImmunityBypassAbility('teravolt')).toBe(true);
    expect(isDamageImmunityBypassAbility('piroturbina')).toBe(true);
    expect(isFullEffectBypassAbility('rompiforma')).toBe(false);
    expect(isFullEffectBypassAbility('teravolt')).toBe(true);
    expect(isFullEffectBypassAbility('piroturbina')).toBe(true);

    // 1. Rompiforma bypasses damage-blocking immunities (Levitazione, Magidifesa, Parafulmine, damaging Antisuono)
    const normalSp = mkSp(['Normal']);
    const groundMove = mkMove({ type: 'Ground', category: 'Physical', power: 3 });
    const levitateDef = mkMon({ abilityId: 'levitazione' });
    const mbVsLevitate = calculateDamagePool(
      {
        attacker: mkMon({ abilityId: 'rompiforma' }),
        attackerSpecies: normalSp,
        defender: levitateDef,
        defenderSpecies: normalSp,
        move: groundMove,
        defenseMode: 'videogame',
      },
      chart,
    );
    expect(mbVsLevitate.immune).toBe(false);

    const wonderGuardDef = mkMon({ abilityId: 'magidifesa' });
    const mbVsWonder = calculateDamagePool(
      {
        attacker: mkMon({ abilityId: 'rompiforma' }),
        attackerSpecies: normalSp,
        defender: wonderGuardDef,
        defenderSpecies: normalSp,
        move: mkMove({ type: 'Normal', category: 'Physical', power: 3 }),
        defenseMode: 'videogame',
      },
      chart,
    );
    expect(mbVsWonder.immune).toBe(false);

    const lightningRodDef = mkMon({ abilityId: 'parafulmine' });
    const mbVsLightningRod = calculateDamagePool(
      {
        attacker: mkMon({ abilityId: 'rompiforma' }),
        attackerSpecies: normalSp,
        defender: lightningRodDef,
        defenderSpecies: normalSp,
        move: mkMove({ type: 'Electric', category: 'Special', power: 3 }),
        defenseMode: 'videogame',
      },
      chart,
    );
    expect(mbVsLightningRod.immune).toBe(false);

    const soundproofDef = mkMon({ abilityId: 'antisuono' });
    const mbVsDamagingSound = calculateDamagePool(
      {
        attacker: mkMon({ abilityId: 'rompiforma' }),
        attackerSpecies: normalSp,
        defender: soundproofDef,
        defenderSpecies: normalSp,
        move: mkMove({
          id: 'granvoce',
          nameIt: 'Granvoce',
          type: 'Normal',
          category: 'Special',
          power: 3,
          isSound: true,
        }),
        defenseMode: 'videogame',
      },
      chart,
    );
    expect(mbVsDamagingSound.immune).toBe(false);

    // 2. Ultimocanto + Antisuono: Rompiforma does NOT bypass; Teravolt/Piroturbina DO
    expect(
      applyPerishSongToCombatant(soundproofDef, mkMon({ abilityId: 'rompiforma' })).applied,
    ).toBe(false);
    expect(
      applyPerishSongToCombatant(soundproofDef, mkMon({ abilityId: 'teravolt' })).applied,
    ).toBe(true);
    expect(
      applyPerishSongToCombatant(soundproofDef, mkMon({ abilityId: 'piroturbina' })).applied,
    ).toBe(true);

    // 3. Rompiforma leaves Foltopelo, Grassospesso, Multisquame, Corpochiaro, Insonnia intact
    expect(
      resolvePostRollAbilityDamageModifiers({
        attacker: 'rompiforma',
        defender: 'foltopelo',
        moveCategory: 'Physical',
        effectiveMoveType: 'Normal',
      }).delta,
    ).toBe(-2);
    expect(
      resolvePostRollAbilityDamageModifiers({
        attacker: 'rompiforma',
        defender: 'grassospesso',
        moveCategory: 'Special',
        effectiveMoveType: 'Fire',
      }).delta,
    ).toBe(-1);
    expect(
      resolvePostRollAbilityDamageModifiers({
        attacker: 'rompiforma',
        defender: 'multisquame',
        moveCategory: 'Physical',
        effectiveMoveType: 'Normal',
        defenderCurrentHp: 8,
        defenderMaxHp: 8,
      }).delta,
    ).toBe(-1);

    const mbVsClearBody = resolveStatChangeWithAbilities({
      target: 'corpochiaro',
      source: 'rompiforma',
      stat: 'defense',
      delta: -1,
      isSelfInflicted: false,
    });
    expect(mbVsClearBody.blocked).toBe(true);

    const tvVsClearBody = resolveStatChangeWithAbilities({
      target: 'corpochiaro',
      source: 'teravolt',
      stat: 'defense',
      delta: -1,
      isSelfInflicted: false,
    });
    expect(tvVsClearBody.blocked).toBe(false);

    // 4. Ability and Type status immunities in inflictStatus
    const fireSp = mkSp(['Fire']);
    const fireMon = mkMon({ nickname: 'Arcanine', abilityId: 'none' });
    const insomniaMon = mkMon({ nickname: 'Honchkrow', abilityId: 'insonnia' });
    const immunityMon = mkMon({ nickname: 'Snorlax', abilityId: 'immunita' });

    // Rompiforma does NOT bypass Fire-type burn immunity or Insonnia sleep immunity
    expect(
      inflictStatus(fireMon, fireSp, 'burn1', { attackerAbility: 'rompiforma' }).applied,
    ).toBe(false);
    expect(
      inflictStatus(insomniaMon, normalSp, 'sleep', { attackerAbility: 'rompiforma' }).applied,
    ).toBe(false);
    expect(
      checkStatusImmunityByAbility(insomniaMon, 'sleep', { attackerAbility: 'rompiforma' }).immune,
    ).toBe(true);

    // Teravolt and Piroturbina bypass BOTH Type status immunities and Ability status immunities
    for (const fullBypass of ['teravolt', 'piroturbina'] as const) {
      expect(
        inflictStatus(fireMon, fireSp, 'burn1', { attackerAbility: fullBypass }).applied,
        `${fullBypass} burns Fire-type`,
      ).toBe(true);
      expect(
        inflictStatus(immunityMon, normalSp, 'poison', { attackerAbility: fullBypass }).applied,
        `${fullBypass} poisons Immunità`,
      ).toBe(true);
      expect(
        inflictStatus(insomniaMon, normalSp, 'sleep', { attackerAbility: fullBypass }).applied,
        `${fullBypass} sleeps Insonnia`,
      ).toBe(true);

      // UNIGNORABLE_BY_MOLD_BREAKER stays protected even against Teravolt and Piroturbina
      expect(
        resolveStatChangeWithAbilities({
          target: 'metalprotezione',
          source: fullBypass,
          stat: 'defense',
          delta: -1,
          isSelfInflicted: false,
        }).blocked,
        `${fullBypass} respects Metalprotezione`,
      ).toBe(true);
      expect(
        getDefenderEffectiveAbilityForAttack(fullBypass, 'scudoprisma', 'full-effect'),
        `${fullBypass} respects Scudoprisma`,
      ).toBe('prism-armor');
      expect(
        getDefenderEffectiveAbilityForAttack(fullBypass, 'fantasmanto', 'full-effect'),
        `${fullBypass} respects Fantasmanto`,
      ).toBe('fantasmanto');
      expect(
        getDefenderEffectiveAbilityForAttack(fullBypass, 'accendilotta', 'full-effect'),
        `${fullBypass} respects Accendilotta`,
      ).toBe('accendilotta');
    }
  });
});

describe('Unknown evolutionary stage & Eviolite allowlist (Corebook v3.0 pp. 132, 189)', () => {
  it('classifies non-evolving Legendaries/Mythicals as Unknown with zero Eviolite bonus and canEvolveAtAll: false', () => {
    for (const speciesId of ['articuno', 'mewtwo', 'mew'] as const) {
      const sp = speciesMap[speciesId];
      expect(sp, `${speciesId} exists in pokedex`).toBeDefined();
      expect(sp.evolutiveStage).toBe('Unknown');
      expect(sp.evolutionInfoIt.startsWith('Stadio Evolutivo: Sconosciuto')).toBe(true);

      const mon = createPokemonFromSpecies(sp, 'expert', movesMap);
      const baseDerived = calculateDerivedStats(mon, sp, 'videogame');
      mon.heldItem = 'eviolite';
      const evioDerived = calculateDerivedStats(mon, sp, 'videogame');

      expect(evioDerived.effectiveDefense).toBe(baseDerived.effectiveDefense);
      expect(evioDerived.effectiveSpDefense).toBe(baseDerived.effectiveSpDefense);

      const readiness = getEvolutionReadiness(mon, sp, pokedex);
      expect(readiness.canEvolveAtAll).toBe(false);
      expect(readiness.isReady).toBe(false);
      expect(readiness.allOptions).toEqual([]);
      expect(findEvolutionCandidates(sp, pokedex)).toEqual([]);
      expect(findPreEvolutionSpecies(sp, pokedex)).toEqual([]);
      expect(parseEvolutionInfo(sp).suggestedTpCost).toBe(0);

      // Final-stage move TP costs apply to Unknown-stage species (6 current rank / 3 previous rank)
      const currentRankMove = sp.learnset.find((e) => e.rank === 'expert');
      const prevRankMove = sp.learnset.find((e) => e.rank === 'starter');
      if (currentRankMove) {
        expect(getLearnsetMoveTpCost(mon, sp, currentRankMove.moveId).tpCost).toBe(6);
      }
      if (prevRankMove) {
        expect(getLearnsetMoveTpCost(mon, sp, prevRankMove.moveId).tpCost).toBe(3);
      }
    }
  });

  it('preserves First/Second stage and Eviolite bonus for Bulbasaur, Cosmog, Cosmoem, Meltan, and Kubfu', () => {
    const expectedStages: Record<string, 'First' | 'Second'> = {
      bulbasaur: 'First',
      cosmog: 'First',
      cosmoem: 'Second',
      meltan: 'First',
      kubfu: 'First',
    };

    for (const [speciesId, expectedStage] of Object.entries(expectedStages)) {
      const sp = speciesMap[speciesId];
      expect(sp, `${speciesId} exists in pokedex`).toBeDefined();
      expect(sp.evolutiveStage).toBe(expectedStage);

      const mon = createPokemonFromSpecies(sp, 'rookie', movesMap);
      const baseDerived = calculateDerivedStats(mon, sp, 'videogame');
      mon.heldItem = 'eviolite';
      const evioDerived = calculateDerivedStats(mon, sp, 'videogame');

      expect(evioDerived.effectiveDefense).toBe(baseDerived.effectiveDefense + 1);
      expect(evioDerived.effectiveSpDefense).toBe(baseDerived.effectiveSpDefense + 1);
    }
  });
});

describe('Corebook v3.0 Combat Helper Rule Fixes', () => {
  const localItemsMap = Object.fromEntries(
    (itemsData as ItemData[]).map((it) => [it.id, it]),
  ) as Record<string, ItemData>;

  it('caps combined Drain + Conchinella healing in resolvePostMoveEffects at 3 HP/Round with soft warning and Master override [p. 77, 82]', () => {
    const baseAttacker = createPokemonFromSpecies(
      speciesMap.bulbasaur,
      'standard',
      movesMap,
    );
    const defender = createPokemonFromSpecies(
      speciesMap.squirtle,
      'standard',
      movesMap,
    );

    // 1. Raw Drain (floor(10 / 2) = 5) + Conchinella (1) = 6 -> capped to 3 (3 Drain + 0 Shell Bell)
    const cappedFromZero = resolvePostMoveEffects({
      move: movesMap.gigassorbimento,
      damageDealt: 10,
      attacker: {
        ...baseAttacker,
        heldItem: 'conchinella',
        battleHpHealedThisRound: 0,
      },
      defender,
      itemsMap: localItemsMap,
    });
    expect(cappedFromZero.drainHealHp).toBe(3);
    expect(cappedFromZero.shellBellHealHp).toBe(0);
    expect(cappedFromZero.attackerHealHp).toBe(3);
    expect(
      cappedFromZero.eventsIt.some(
        (e) => e.includes('3 PS/Round') && e.includes('Override Master'),
      ),
    ).toBe(true);

    // 2. Partial budget remaining (already healed 2 HP this round -> only 1 HP remaining)
    const partialBudget = resolvePostMoveEffects({
      move: movesMap.gigassorbimento,
      damageDealt: 6,
      attacker: {
        ...baseAttacker,
        heldItem: 'conchinella',
        battleHpHealedThisRound: 2,
      },
      defender,
      itemsMap: localItemsMap,
    });
    expect(partialBudget.drainHealHp).toBe(1);
    expect(partialBudget.shellBellHealHp).toBe(0);
    expect(partialBudget.attackerHealHp).toBe(1);
    expect(
      partialBudget.eventsIt.some((e) => e.includes('ridotta da 4 a 1 PS')),
    ).toBe(true);

    // 3. Budget exhausted (already healed 3 HP this round -> 0 HP healed)
    const exhaustedBudget = resolvePostMoveEffects({
      move: movesMap.ember,
      damageDealt: 4,
      attacker: {
        ...baseAttacker,
        heldItem: 'conchinella',
        battleHpHealedThisRound: 3,
      },
      defender,
      itemsMap: localItemsMap,
    });
    expect(exhaustedBudget.drainHealHp).toBe(0);
    expect(exhaustedBudget.shellBellHealHp).toBe(0);
    expect(exhaustedBudget.attackerHealHp).toBe(0);
    expect(
      exhaustedBudget.eventsIt.some((e) => e.includes('già raggiunto il massimo')),
    ).toBe(true);

    // 4. Master override bypasses the 3 HP/Round cap and logs a soft Italian warning
    const overridden = resolvePostMoveEffects({
      move: movesMap.gigassorbimento,
      damageDealt: 10,
      attacker: {
        ...baseAttacker,
        heldItem: 'conchinella',
        battleHpHealedThisRound: 2,
      },
      defender,
      itemsMap: localItemsMap,
      masterOverride: true,
    });
    expect(overridden.drainHealHp).toBe(5);
    expect(overridden.shellBellHealHp).toBe(1);
    expect(overridden.attackerHealHp).toBe(6);
    expect(
      overridden.eventsIt.some(
        (e) => e.includes('Override Master') && e.includes('3 PS/Round'),
      ),
    ).toBe(true);
  });

  it('clamps multi-target Drain healing in aggregateMultiTargetOutcome to missing HP and 3 HP/Round unless masterOverride is true [p. 77, 82]', () => {
    const baseAttacker = createPokemonFromSpecies(
      speciesMap.bulbasaur,
      'standard',
      movesMap,
    );

    const perTarget = [
      {
        targetRefId: 'f1',
        targetName: 'Foe 1',
        status: 'active' as const,
        damageDealt: 6,
        hpAfter: 2,
        drainHeal: 3,
      },
      {
        targetRefId: 'f2',
        targetName: 'Foe 2',
        status: 'active' as const,
        damageDealt: 6,
        hpAfter: 2,
        drainHeal: 3,
      },
    ];

    // 1. Clamped to missing HP (maxHp 10, currentHp 8 -> missing 2 HP, below 3 HP/round cap)
    const missingHpClamped = aggregateMultiTargetOutcome({
      attacker: { ...baseAttacker, currentHp: 8, battleHpHealedThisRound: 0 },
      attackerMaxHp: 10,
      perTargetResults: perTarget,
    });
    expect(missingHpClamped.totalDrainHeal).toBe(2);

    // 2. Clamped to remaining 3 HP/Round budget (missing 8 HP, already healed 2 -> 1 HP remaining)
    const roundCapClamped = aggregateMultiTargetOutcome({
      attacker: { ...baseAttacker, currentHp: 2, battleHpHealedThisRound: 2 },
      attackerMaxHp: 10,
      perTargetResults: perTarget,
    });
    expect(roundCapClamped.totalDrainHeal).toBe(1);
    expect(
      roundCapClamped.logLines.some(
        (l) => l.includes('3 PS/Round') && l.includes('Override Master'),
      ),
    ).toBe(true);

    // 3. masterOverride bypasses 3 HP/Round cap (still respects missing HP)
    const overrideRes = aggregateMultiTargetOutcome({
      attacker: { ...baseAttacker, currentHp: 2, battleHpHealedThisRound: 2 },
      attackerMaxHp: 10,
      perTargetResults: perTarget,
      masterOverride: true,
    });
    expect(overrideRes.totalDrainHeal).toBe(6);
    expect(
      overrideRes.logLines.some(
        (l) => l.includes('Override Master') && l.includes('3 PS/Round'),
      ),
    ).toBe(true);
  });

  it('applies StatModifiers, field/transform effects, Pain Penalization, Confusion, and Curse in rollFleeAttempt and evaluateWildEscape [p. 66, 544]', () => {
    const runner = createPokemonFromSpecies(
      speciesMap.pikachu,
      'starter',
      movesMap,
      { abilityId: 'swift-swim' },
    );
    runner.attributes.dexterity = 2;
    runner.skills.athletic = 1;

    const opponent = createPokemonFromSpecies(
      speciesMap.squirtle,
      'starter',
      movesMap,
      { abilityId: 'torrent' },
    );
    opponent.attributes.dexterity = 2;
    opponent.skills.athletic = 1;

    // 1. StatModifiers (+2 Dex), Weather (rain + swift-swim => +2 Dex), Tailwind (+2 non-stacking with +2 move mod)
    const buffedFlee = rollFleeAttempt(
      runner,
      opponent,
      seqRng([6, 6, 6, 6, 6, 6, 6, 1, 1, 1]),
      {
        runnerModifiers: { dexterity: 2 },
        weather: 'rain',
        runnerTailwindActive: true,
        runnerSpecies: speciesMap.pikachu,
        opponentSpecies: speciesMap.squirtle,
      },
    );
    // Base Dex 2 + non-stacking max(+2 mod, +2 tailwind) + 2 Swift Swim = 6; + 1 athletic = 7 dice
    expect(buffedFlee.runnerRoll.diceCount).toBe(7);
    expect(buffedFlee.opponentRoll.diceCount).toBe(3);
    expect(buffedFlee.escaped).toBe(true);

    // 2. Pain Penalization (-1 at half HP), Confusion (-1 at starter tier), and Curse (-1) subtract from successes
    const runnerDerived = calculateDerivedStats(
      runner,
      speciesMap.pikachu,
      'videogame',
    );
    const penalizedRunner: PokemonInstance = {
      ...runner,
      currentHp: Math.floor(runnerDerived.maxHp / 2), // -1 Pain
      statuses: [{ id: 'confusion', roundsElapsed: 0, treatmentSuccesses: 0 }], // -1 Confusion
      isCursed: true, // -1 Curse
    };
    // Runner rolls 3 successes (3 - 3 = 0 net), opponent rolls 1 success (1 - 0 = 1 net) -> blocked!
    const penalizedFlee = rollFleeAttempt(
      penalizedRunner,
      opponent,
      seqRng([6, 6, 6, 6, 1, 1]),
      {
        runnerSpecies: speciesMap.pikachu,
        opponentSpecies: speciesMap.squirtle,
      },
    );
    expect(penalizedFlee.runnerRoll.successes).toBe(3);
    expect(penalizedFlee.runnerPenalty).toBe(3);
    expect(penalizedFlee.runnerNetSuccesses).toBe(0);
    expect(penalizedFlee.opponentNetSuccesses).toBe(1);
    expect(penalizedFlee.escaped).toBe(false);

    // 3. evaluateWildEscape forwards optional field, modifier, and species context to rollFleeAttempt
    const wildEsc = evaluateWildEscape(penalizedRunner, opponent, {
      rng: seqRng([6, 6, 6, 6, 1, 1]),
      runnerSpecies: speciesMap.pikachu,
      opponentSpecies: speciesMap.squirtle,
    });
    expect(wildEsc.canAttempt).toBe(true);
    expect(wildEsc.escaped).toBe(false);
    expect(wildEsc.fleeRoll?.runnerPenalty).toBe(3);
    expect(wildEsc.fleeRoll?.runnerNetSuccesses).toBe(0);

    // 4. Backward-compatible 2-arg / 3-arg calls remain valid
    const legacyFlee = rollFleeAttempt(runner, opponent, seqRng([6, 6, 6, 1, 1, 1]));
    expect(legacyFlee.escaped).toBe(true);
  });

  it('grants +1 bonus die per 6 up to 6 on help maneuver regardless of actionNumber and flags homebrew maneuvers [p. 544]', () => {
    const mon = createPokemonFromSpecies(
      speciesMap.pikachu,
      'standard',
      movesMap,
    );
    const trainer = normalizeTrainer({
      name: 'Ash',
      rank: 'standard',
      strength: 2,
      dexterity: 2,
      vitality: 2,
      insight: 2,
      socialAttributes: { tough: 1, cool: 1, beauty: 1, cute: 1, clever: 2 },
      skills: { athletic: 1, brawl: 1, medicine: 1, alert: 1 },
    });

    // Pokemon help on action 2 with a single 6 still succeeds and grants +1 bonus die
    const pkmnHelpAction2 = rollPokemonManeuver(
      mon,
      speciesMap.pikachu,
      'help',
      'videogame',
      seqRng([6, 2, 3, 4]),
      { helpDicePool: 4, actionNumber: 2 },
    );
    expect(pkmnHelpAction2.succeeded).toBe(true);
    expect(pkmnHelpAction2.bonusDiceGranted).toBe(1);
    expect(pkmnHelpAction2.actionNumber).toBe(2);

    // Trainer help on action 3 with two 6s still succeeds and grants +2 bonus dice
    const trainerHelpAction3 = rollTrainerManeuver(
      trainer,
      'help',
      seqRng([6, 6, 1, 2, 3]),
      { helpDicePool: 5, actionNumber: 3 },
    );
    expect(trainerHelpAction3.succeeded).toBe(true);
    expect(trainerHelpAction3.bonusDiceGranted).toBe(2);
    expect(trainerHelpAction3.actionNumber).toBe(3);

    // Still capped at 6 bonus dice
    const trainerHelpCap = rollTrainerManeuver(
      trainer,
      'help',
      seqRng([6, 6, 6, 6, 6, 6, 6]),
      { helpDicePool: 7, actionNumber: 2 },
    );
    expect(trainerHelpCap.bonusDiceGranted).toBe(6);

    // Non-Corebook maneuvers are flagged with isHomebrew: true
    expect(NEUTRAL_MANEUVERS.disarm.isHomebrew).toBe(true);
    expect(NEUTRAL_MANEUVERS.shove.isHomebrew).toBe(true);
    expect(NEUTRAL_MANEUVERS.help.isHomebrew).toBeUndefined();
    expect(NEUTRAL_MANEUVERS.grapple.isHomebrew).toBeUndefined();
  });

  it('excludes turbine/whirlwind from sky out-of-range exceptions while keeping the 6 Corebook moves [p. 543-544]', () => {
    const skyDefender = {
      nickname: 'Pidgeot',
      outOfRange: {
        zone: 'sky' as const,
        moveId: 'volo',
        moveNameIt: 'Volo',
        startedRound: 1,
      },
    };

    // Removed non-Corebook exceptions must miss
    expect(
      checkOutOfRangeIntangibility(skyDefender, {
        id: 'turbine',
        nameIt: 'Turbine',
      }),
    ).toMatchObject({ canHit: false, isVulnerableHit: false });
    expect(
      checkOutOfRangeIntangibility(skyDefender, {
        id: 'whirlwind',
        nameIt: 'Whirlwind',
      }),
    ).toMatchObject({ canHit: false, isVulnerableHit: false });

    // All 6 Corebook sky counter-moves still hit with vulnerability
    const officialSkyMoves = [
      { id: 'tuono', nameIt: 'Tuono' },
      { id: 'thunder', nameIt: 'Thunder' },
      { id: 'tifone', nameIt: 'Tifone' },
      { id: 'hurricane', nameIt: 'Hurricane' },
      { id: 'raffica', nameIt: 'Raffica' },
      { id: 'gust', nameIt: 'Gust' },
      { id: 'stramontante', nameIt: 'Stramontante' },
      { id: 'sky-uppercut', nameIt: 'Sky Uppercut' },
      { id: 'abbattimento', nameIt: 'Abbattimento' },
      { id: 'smack-down', nameIt: 'Smack Down' },
      { id: 'tornado', nameIt: 'Tornado' },
      { id: 'twister', nameIt: 'Twister' },
    ];
    for (const move of officialSkyMoves) {
      expect(
        checkOutOfRangeIntangibility(skyDefender, move),
        `${move.id} hits airborne target`,
      ).toEqual({ canHit: true, isVulnerableHit: true });
    }
  });

  it('sorts awaitingNextRoundInitiative entries after active combatants even when trickRoomActive is true [p. 56]', () => {
    const entries: CombatantTurnEntry[] = [
      {
        refId: 'waiting-switch',
        displayName: 'Snorlax',
        side: 'players',
        baseInitiative: 1,
        initiativeDie: 0,
        initiativeTotal: 0,
        actionsUsed: 0,
        turnCompleted: true,
        awaitingNextRoundInitiative: true,
        delayed: false,
      },
      {
        refId: 'fast-active',
        displayName: 'Jolteon',
        side: 'foes',
        baseInitiative: 6,
        initiativeDie: 5,
        initiativeTotal: 11,
        actionsUsed: 0,
        turnCompleted: false,
      },
      {
        refId: 'slow-active',
        displayName: 'Torkoal',
        side: 'players',
        baseInitiative: 2,
        initiativeDie: 2,
        initiativeTotal: 4,
        actionsUsed: 0,
        turnCompleted: false,
      },
    ];

    const trickRoomSorted = sortTurnEntries(entries, { trickRoomActive: true });
    expect(trickRoomSorted.map((e) => e.refId)).toEqual([
      'slow-active',
      'fast-active',
      'waiting-switch',
    ]);

    const normalSorted = sortTurnEntries(entries, { trickRoomActive: false });
    expect(normalSorted.map((e) => e.refId)).toEqual([
      'fast-active',
      'slow-active',
      'waiting-switch',
    ]);
  });
});

describe('Corebook v3.0 Area 2 — Status, Weather, Ability, Curative Berry & Grounding Fixes', () => {
  const allItems = itemsData as ItemData[];
  const itemsById = Object.fromEntries(allItems.map((i) => [i.id, i])) as Record<string, ItemData>;

  const mkSpecies = (
    types: [PokemonType] | [PokemonType, PokemonType],
    baseHp = 6,
  ): PokemonSpecies => ({
    id: 'test-corebook-sp',
    dexNumber: 999,
    name: 'TestMon',
    types,
    baseHp,
    suggestedRank: 'standard',
    evolutiveStage: 'First',
    evolutionInfoIt: '',
    heightM: 1,
    weightKg: 10,
    attributes: {
      strength: { min: 1, max: 5 },
      dexterity: { min: 1, max: 5 },
      vitality: { min: 1, max: 5 },
      special: { min: 1, max: 5 },
      insight: { min: 1, max: 5 },
    },
    abilities: ['magicscudo'],
    descriptionIt: '',
    learnset: [],
  });

  const mkPokemon = (overrides: Partial<PokemonInstance> = {}): PokemonInstance => ({
    instanceId: 'corebook-mon-1',
    speciesId: 'test-corebook-sp',
    nickname: 'Clefable',
    rank: 'standard',
    nature: 'Docile',
    abilityId: 'magicscudo',
    currentHp: 10,
    currentWill: 4,
    happiness: 2,
    loyalty: 2,
    trainingPoints: 0,
    attributes: { strength: 2, dexterity: 3, vitality: 3, special: 2, insight: 4 },
    socialAttributes: { tough: 1, cool: 1, beauty: 1, cute: 1, clever: 1 },
    skills: {
      athletic: 2,
    },
    knownMoveIds: [],
    statuses: [],
    ...overrides,
  });

  it('1. Parassiseme infligge danno a fine Round anche contro Magicscudo, preservando le altre immunità indirette', () => {
    const clef = mkPokemon({
      abilityId: 'magicscudo',
      currentHp: 10,
      isSeeded: true,
      statuses: [{ id: 'burn1', roundsElapsed: 0, treatmentSuccesses: 0 }],
    });
    const res = processEndOfRoundStatuses(clef, mkSpecies(['Fairy']), 'videogame', {
      weather: 'sandstorm',
      rng: () => 0.99, // 2/2 successi su 2 d6
    });
    expect(res.totalDamage).toBe(2);
    expect(res.leechSeedHealForOpponent).toBe(2);
    expect(res.updatedPokemon.currentHp).toBe(8);
  });

  it('2. rollStatusRecovery applica penalità Confusione (per Rango) e Maledizione (-1 succ.) su Bruciatura, Sonno e Confusione', () => {
    const alwaysHit = () => 0.99; // tutti i dadi sono 6 (100% successi)

    // Expert rank (tier 4): skillRollBonusDice = 0, Confusion penalty = 2
    // Burn1: dex(3) + athletic(2) = 5 d6 -> 5 succ. - 2 (confusione) - 1 (maledizione) = 2 netti (< 4, non guarisce)
    const burnedMon = mkPokemon({
      rank: 'expert',
      isCursed: true,
      statuses: [
        { id: 'burn1', roundsElapsed: 0, treatmentSuccesses: 0 },
        { id: 'confusion', roundsElapsed: 0, treatmentSuccesses: 0 },
      ],
    });
    const burnRes = rollStatusRecovery(burnedMon, 'burn1', alwaysHit);
    expect(burnRes.roll.successes).toBe(5);
    expect(burnRes.cured).toBe(false);
    expect(burnRes.updatedPokemon.statuses.find((s) => s.id === 'burn1')?.treatmentSuccesses).toBe(2);

    // Sleep: insight(5) = 5 d6 -> 5 succ. - 2 (confusione) - 1 (maledizione) = 2 netti (< 5, non si sveglia)
    const sleepingMon = mkPokemon({
      rank: 'expert',
      attributes: { strength: 2, dexterity: 3, vitality: 3, special: 2, insight: 5 },
      isCursed: true,
      statuses: [
        { id: 'sleep', roundsElapsed: 0, treatmentSuccesses: 0 },
        { id: 'confusion', roundsElapsed: 0, treatmentSuccesses: 0 },
      ],
    });
    const sleepRes = rollStatusRecovery(sleepingMon, 'sleep', alwaysHit);
    expect(sleepRes.roll.successes).toBe(5);
    expect(sleepRes.cured).toBe(false);
    expect(sleepRes.updatedPokemon.statuses.find((s) => s.id === 'sleep')?.treatmentSuccesses).toBe(2);

    // Confusion + Curse: insight(4) = 4 d6 -> 4 succ. - 2 (confusione) - 1 (maledizione) = 1 netto (< 2, resta confuso)
    const confusedCursedMon = mkPokemon({
      rank: 'expert',
      attributes: { strength: 2, dexterity: 3, vitality: 3, special: 2, insight: 4 },
      isCursed: true,
      statuses: [{ id: 'confusion', roundsElapsed: 0, treatmentSuccesses: 0 }],
    });
    const confCursedRes = rollStatusRecovery(confusedCursedMon, 'confusion', alwaysHit);
    expect(confCursedRes.roll.successes).toBe(4);
    expect(confCursedRes.actsNormallyThisRound).toBe(false);

    // Senza Maledizione: 4 succ. - 2 (confusione) = 2 netti (>= 2, agisce normalmente)
    const confOnlyRes = rollStatusRecovery(
      { ...confusedCursedMon, isCursed: false },
      'confusion',
      alwaysHit,
    );
    expect(confOnlyRes.actsNormallyThisRound).toBe(true);
  });

  it('3. getWeatherEndOfRoundDamage esenta Sabbiavelo (Sandstorm) e Spalaneve/Mantelneve/Scendineve (Hail) in slug IT ed EN', () => {
    const normalTypes: PokemonType[] = ['Normal'];
    const opts = { hasSpecies: true, itemsMap: itemsById };

    for (const ab of ['sabbiavelo', 'sand-veil']) {
      expect(
        weatherModule.getWeatherEndOfRoundDamage('sandstorm', mkPokemon({ abilityId: ab }), normalTypes, opts).damage,
      ).toBe(0);
    }
    expect(
      weatherModule.getWeatherEndOfRoundDamage('sandstorm', mkPokemon({ abilityId: 'blaze' }), normalTypes, opts).damage,
    ).toBe(1);

    for (const ab of ['spalaneve', 'slush-rush', 'mantelneve', 'snow-cloak', 'scendineve', 'snow-warning']) {
      expect(
        weatherModule.getWeatherEndOfRoundDamage('hail', mkPokemon({ abilityId: ab }), normalTypes, opts).damage,
      ).toBe(0);
    }
    expect(
      weatherModule.getWeatherEndOfRoundDamage('hail', mkPokemon({ abilityId: 'blaze' }), normalTypes, opts).damage,
    ).toBe(1);
  });

  it('4. Mente Locale (own-tempo) non blocca Prepotenza ma mantiene immunità a Confusione', () => {
    for (const ab of ['mente-locale', 'own-tempo']) {
      const mon = mkPokemon({ abilityId: ab });
      expect(isImmuneToIntimidate(mon)).toBe(false);
      expect(checkStatusImmunityByAbility(mon, 'confusion').immune).toBe(true);
    }
  });

  it('5. Fuggifuggi e Passoindietro scattano di nuovo dopo cura sopra il 50% PS e nuovo calo <= 50%', () => {
    for (const ab of ['fuggifuggi', 'wimp-out', 'passoindietro', 'emergency-exit']) {
      const mon = mkPokemon({ abilityId: ab, emergencyExitTriggered: true });
      expect(checkEmergencyExitTrigger(mon, 8, 5, 10).triggerDefenderPivot).toBe(true);
      expect(checkEmergencyExitTrigger(mon, 5, 3, 10).triggerDefenderPivot).toBe(false);
      expect(checkEmergencyExitTrigger(mon, 8, 0, 10).triggerDefenderPivot).toBe(false);
    }
  });

  it('6. Le 6 bacche curative Corebook v3.0 curano solo lo stato corrispondente e non si consumano su stati non corrispondenti', () => {
    const sp = mkSpecies(['Normal']);
    const berryCases: Array<{
      berryId: string;
      matching: StatusAilmentId;
      other: StatusAilmentId;
    }> = [
      { berryId: 'baccaliegia', matching: 'paralysis', other: 'sleep' },
      { berryId: 'baccastagna', matching: 'sleep', other: 'paralysis' },
      { berryId: 'baccapesca', matching: 'poison', other: 'badlyPoisoned' },
      { berryId: 'baccafrago', matching: 'burn1', other: 'paralysis' },
      { berryId: 'baccafrago', matching: 'burn2', other: 'sleep' },
      { berryId: 'baccaperina', matching: 'frozen', other: 'paralysis' },
      { berryId: 'baccaki', matching: 'confusion', other: 'sleep' },
    ];

    for (const { berryId, matching, other } of berryCases) {
      expect(itemsById[berryId]).toBeDefined();

      // Con entrambi gli stati: cura solo `matching` e lascia `other` intatto
      const monBoth = mkPokemon({
        heldItem: berryId,
        statuses: [
          { id: matching, roundsElapsed: 0, treatmentSuccesses: 0 },
          { id: other, roundsElapsed: 0, treatmentSuccesses: 0 },
        ],
      });
      const resMatch = tryTriggerHeldBerry(monBoth, sp, 'videogame', itemsById);
      expect(resMatch.triggered).toBe(true);
      expect(resMatch.consumedItemId).toBe(berryId);
      expect(resMatch.updatedPokemon.heldItem).toBeUndefined();
      expect(resMatch.updatedPokemon.statuses.map((s) => s.id)).toEqual([other]);

      // Con solo `other`: NON scatta e NON si consuma
      const monOther = mkPokemon({
        heldItem: berryId,
        statuses: [{ id: other, roundsElapsed: 0, treatmentSuccesses: 0 }],
      });
      const resNoMatch = tryTriggerHeldBerry(monOther, sp, 'videogame', itemsById);
      expect(resNoMatch.triggered).toBe(false);
      expect(resNoMatch.updatedPokemon.heldItem).toBe(berryId);
      expect(resNoMatch.updatedPokemon.statuses.map((s) => s.id)).toEqual([other]);
    }

    // Baccapesca fallback (senza itemsById) NON cura badlyPoisoned ma cura poison
    const pechaFallbackBadlyPoisoned = mkPokemon({
      heldItem: 'baccapesca',
      statuses: [{ id: 'badlyPoisoned', roundsElapsed: 0, treatmentSuccesses: 0 }],
    });
    const pechaFallbackNoTrigger = tryTriggerHeldBerry(
      pechaFallbackBadlyPoisoned,
      sp,
      'videogame',
    );
    expect(pechaFallbackNoTrigger.triggered).toBe(false);
    expect(pechaFallbackNoTrigger.updatedPokemon.heldItem).toBe('baccapesca');
    expect(pechaFallbackNoTrigger.updatedPokemon.statuses.map((s) => s.id)).toEqual([
      'badlyPoisoned',
    ]);

    const pechaFallbackBoth = mkPokemon({
      heldItem: 'baccapesca',
      statuses: [
        { id: 'poison', roundsElapsed: 0, treatmentSuccesses: 0 },
        { id: 'badlyPoisoned', roundsElapsed: 0, treatmentSuccesses: 0 },
      ],
    });
    const pechaFallbackTrigger = tryTriggerHeldBerry(
      pechaFallbackBoth,
      sp,
      'videogame',
    );
    expect(pechaFallbackTrigger.triggered).toBe(true);
    expect(pechaFallbackTrigger.updatedPokemon.heldItem).toBeUndefined();
    expect(pechaFallbackTrigger.updatedPokemon.statuses.map((s) => s.id)).toEqual([
      'badlyPoisoned',
    ]);

    // Uso dallo Zaino (applyItemToPokemon): Baccapesca cura poison e lascia badlyPoisoned intatto
    const bagTrainer = normalizeTrainer({ inventory: { baccapesca: 2 } });
    const bagMonBoth = mkPokemon({
      statuses: [
        { id: 'poison', roundsElapsed: 0, treatmentSuccesses: 0 },
        { id: 'badlyPoisoned', roundsElapsed: 0, treatmentSuccesses: 0 },
      ],
    });
    const bagPechaRes = applyItemToPokemon(
      bagTrainer,
      bagMonBoth,
      sp,
      itemsById['baccapesca'],
      'videogame',
    );
    expect(bagPechaRes.ok).toBe(true);
    expect(bagPechaRes.updatedPokemon.statuses.map((s) => s.id)).toEqual([
      'badlyPoisoned',
    ]);

    // Baccafrago NON cura burn3 (Corebook v3.0 p. 123: solo 1° e 2° grado)
    const burn3Mon = mkPokemon({
      heldItem: 'baccafrago',
      statuses: [{ id: 'burn3', roundsElapsed: 0, treatmentSuccesses: 0 }],
    });
    const burn3Res = tryTriggerHeldBerry(burn3Mon, sp, 'videogame', itemsById);
    expect(burn3Res.triggered).toBe(false);
    expect(burn3Res.updatedPokemon.heldItem).toBe('baccafrago');

    // Baccaprugna continua a curare tutti gli stati
    const lumMon = mkPokemon({
      heldItem: 'baccaprugna',
      statuses: [
        { id: 'burn3', roundsElapsed: 0, treatmentSuccesses: 0 },
        { id: 'confusion', roundsElapsed: 0, treatmentSuccesses: 0 },
      ],
    });
    const lumRes = tryTriggerHeldBerry(lumMon, sp, 'videogame', itemsById);
    expect(lumRes.triggered).toBe(true);
    expect(lumRes.updatedPokemon.statuses).toEqual([]);
  });

  it('7. Ferropalla e Facilsaglio mettono a terra Pokémon Volante, con Levitazione o con Palloncino', () => {
    const flyingSp = mkSpecies(['Flying']);
    const normalSp = mkSpecies(['Normal']);

    for (const itemId of ['ferropalla', 'facilsaglio']) {
      // Volante -> a terra con strumento attivo, in aria se privato dello strumento
      expect(isPokemonGrounded(mkPokemon({ heldItem: itemId }), flyingSp)).toBe(true);
      expect(
        isPokemonGrounded(mkPokemon({ heldItem: itemId, itemKnockedOff: true }), flyingSp),
      ).toBe(false);

      // Levitazione -> a terra con strumento attivo, in aria se consumato
      expect(
        isPokemonGrounded(mkPokemon({ abilityId: 'levitazione', heldItem: itemId }), normalSp),
      ).toBe(true);
      expect(
        isPokemonGrounded(
          mkPokemon({ abilityId: 'levitazione', heldItem: itemId, itemConsumedInBattle: true }),
          normalSp,
        ),
      ).toBe(false);
    }

    // Oggetto custom con sia airBalloon che removeGroundImmunity / removeImmunities: grounding prevale
    const customItemsMap: Record<string, ItemData> = {
      'custom-grounded-balloon': {
        id: 'custom-grounded-balloon',
        nameIt: 'Palloncino Zavorrato',
        category: 'held',
        price: null,
        effectIt: 'Test',
        heldEffect: { airBalloon: true, removeGroundImmunity: true },
      },
    };
    expect(
      isPokemonGrounded(mkPokemon({ heldItem: 'custom-grounded-balloon' }), normalSp, {
        itemsMap: customItemsMap,
      }),
    ).toBe(true);
  });
});

describe('Corebook v3.0 ITA Transformation Rules Alignment (Area 3)', () => {
  const itemsMap: Record<string, ItemData> = Object.fromEntries(
    (itemsData as ItemData[]).map((item) => [item.id, item]),
  );

  it('supports Z-Move daily repeat cost (3 Will Points each) with activateZMove and preserves 1/battle resonance guard [p. 626]', () => {
    const trainer = normalizeTrainer({
      name: 'Ash',
      insight: 3,
      currentWill: 5,
      inventory: { 'cerchio-z': 1 },
    });
    const pikachu = createPokemonFromSpecies(
      speciesMap.pikachu,
      'standard',
      movesMap,
    );
    const zPikachu: PokemonInstance = {
      ...pikachu,
      heldItem: 'electrium-z',
      currentWill: 4,
      knownMoveIds: ['thunderbolt'],
    };
    const knownMoves = [movesMap.thunderbolt];

    // Verify cerchio-z item copy reflects daily limit & 3 Will Points repeat cost
    const zRing = itemsMap['cerchio-z'];
    expect(zRing).toBeDefined();
    expect(zRing.effectIt).toContain('3 Punti Volontà');
    expect(zRing.effectIt.toLowerCase()).toContain('giorno');

    // First Z-Move of the day: available, 0 repeatWillCost, no warning
    const firstAvail = getAvailableTransformations(
      trainer,
      zPikachu,
      speciesMap.pikachu,
      knownMoves,
      { itemsMap, zMoveUsedToday: false },
    );
    expect(firstAvail.zMove.available).toBe(true);
    expect(firstAvail.zMove.usedToday).toBe(false);
    expect(firstAvail.zMove.repeatWillCost).toBe(0);
    expect(firstAvail.zMove.warningIt).toBeUndefined();

    // Same-day repeat in a new battle: available with 3 Will Points repeat cost & soft warning
    const repeatAvail = getAvailableTransformations(
      trainer,
      zPikachu,
      speciesMap.pikachu,
      knownMoves,
      { itemsMap, zMoveUsedToday: true },
    );
    expect(repeatAvail.zMove.available).toBe(true);
    expect(repeatAvail.zMove.usedToday).toBe(true);
    expect(repeatAvail.zMove.repeatWillCost).toBe(Z_MOVE_REPEAT_WILL_COST);
    expect(repeatAvail.zMove.warningIt).toContain('3 Punti Volontà');

    // Per-battle resonance guard still blocks a second Z-Move in the SAME battle
    const sameBattleBlocked = getAvailableTransformations(
      trainer,
      zPikachu,
      speciesMap.pikachu,
      knownMoves,
      {
        itemsMap,
        zMoveUsedToday: true,
        currentTransform: { kind: 'none', zMoveUsed: true },
      },
    );
    expect(sameBattleBlocked.zMove.available).toBe(false);
    expect(sameBattleBlocked.zMove.alreadyUsed).toBe(true);

    // activateZMove: first use of day spends 0 Will Points
    const firstUse = activateZMove(undefined, {
      trainer,
      pokemon: zPikachu,
      zMoveUsedToday: false,
    });
    expect(firstUse.ok).toBe(true);
    expect(firstUse.transform.zMoveUsed).toBe(true);
    expect(firstUse.trainerWillSpent).toBe(0);
    expect(firstUse.pokemonWillSpent).toBe(0);
    expect(firstUse.updatedTrainer?.currentWill).toBe(5);
    expect(firstUse.updatedPokemon?.currentWill).toBe(4);

    // activateZMove: same-day repeat deducts 3 Will Points from both Trainer and Pokémon
    const repeatUse = activateZMove(undefined, {
      trainer,
      pokemon: zPikachu,
      zMoveUsedToday: true,
    });
    expect(repeatUse.ok).toBe(true);
    expect(repeatUse.isDailyRepeat).toBe(true);
    expect(repeatUse.trainerWillSpent).toBe(3);
    expect(repeatUse.pokemonWillSpent).toBe(3);
    expect(repeatUse.updatedTrainer?.currentWill).toBe(2);
    expect(repeatUse.updatedPokemon?.currentWill).toBe(1);
    expect(repeatUse.warningIt).toContain('3 Punti Volontà');

    // activateZMove: insufficient Will Points blocks with soft warning unless allowFree is enabled
    const lowWillPokemon: PokemonInstance = { ...zPikachu, currentWill: 2 };
    const blockedRepeat = activateZMove(undefined, {
      trainer,
      pokemon: lowWillPokemon,
      zMoveUsedToday: true,
    });
    expect(blockedRepeat.ok).toBe(false);
    expect(blockedRepeat.trainerWillSpent).toBe(0);
    expect(blockedRepeat.pokemonWillSpent).toBe(0);
    expect(blockedRepeat.warningIt).toContain('3 Punti Volontà');

    const masterOverrideRepeat = activateZMove(undefined, {
      trainer,
      pokemon: lowWillPokemon,
      zMoveUsedToday: true,
      allowFree: true,
    });
    expect(masterOverrideRepeat.ok).toBe(true);
    expect(masterOverrideRepeat.trainerWillSpent).toBe(0);
    expect(masterOverrideRepeat.pokemonWillSpent).toBe(0);
    expect(masterOverrideRepeat.warningIt).toContain('Override Master');
  });

  it('blocks destiny_bond, forced_switch, and ability_change on Max targets and wires them into resolvePostMoveEffects [p. 616]', () => {
    const attacker = createPokemonFromSpecies(
      speciesMap.gengar ?? speciesMap.charizard,
      'expert',
      movesMap,
    );
    const defender = createPokemonFromSpecies(
      speciesMap.snorlax ?? speciesMap.pikachu,
      'expert',
      movesMap,
    );
    const dynamaxTransform = {
      kind: 'dynamax' as const,
      roundsRemaining: 3,
      dynamaxHpBonus: 6,
    };
    const gigamaxTransform = {
      kind: 'gigamax' as const,
      roundsRemaining: 3,
      dynamaxHpBonus: 12,
    };

    for (const transform of [dynamaxTransform, gigamaxTransform]) {
      for (const action of [
        'destiny_bond',
        'forced_switch',
        'ability_change',
      ] as const) {
        const blocked = checkMaxImmunity(transform, action, {
          targetName: defender.nickname,
        });
        expect(blocked.isMax).toBe(true);
        expect(blocked.blocked).toBe(true);
        expect(blocked.overriddenByMaster).toBe(false);
        expect(blocked.reasonIt).toContain('[p. 616]');

        const overridden = checkMaxImmunity(transform, action, {
          targetName: defender.nickname,
          masterOverride: true,
        });
        expect(overridden.blocked).toBe(false);
        expect(overridden.overriddenByMaster).toBe(true);
        expect(overridden.warningIt).toContain('Override Master');
      }
    }

    const moveExpectations: Array<{
      id: string;
      nameIt: string;
      expectedAction: 'destiny_bond' | 'forced_switch' | 'ability_change';
    }> = [
      { id: 'destinobbligato', nameIt: 'Destinobbligato', expectedAction: 'destiny_bond' },
      { id: 'boato', nameIt: 'Boato', expectedAction: 'forced_switch' },
      { id: 'turbine', nameIt: 'Turbine', expectedAction: 'forced_switch' },
      { id: 'codadrago', nameIt: 'Codadrago', expectedAction: 'forced_switch' },
      { id: 'ribaltiro', nameIt: 'Ribaltiro', expectedAction: 'forced_switch' },
      { id: 'gastroacido', nameIt: 'Gastroacido', expectedAction: 'ability_change' },
      { id: 'affannoseme', nameIt: 'Affannoseme', expectedAction: 'ability_change' },
      { id: 'baratto', nameIt: 'Baratto', expectedAction: 'ability_change' },
      { id: 'ondisinvolta', nameIt: 'Ondisinvolta', expectedAction: 'ability_change' },
      { id: 'saltamicizia', nameIt: 'Saltamicizia', expectedAction: 'ability_change' },
    ];

    for (const entry of moveExpectations) {
      const move = movesMap[entry.id] ?? {
        ...movesMap.growl,
        id: entry.id,
        nameIt: entry.nameIt,
      };
      const blockedRes = resolvePostMoveEffects({
        move,
        attacker,
        defender,
        damageDealt: 0,
        weather: 'none',
        defenderTransform: dynamaxTransform,
      });
      expect(blockedRes.blockedByMaxImmunity).toBe(true);
      expect(blockedRes.maxImmunityBlockedAction).toBe(entry.expectedAction);
      expect(blockedRes.eventsIt.some((e) => e.includes('[p. 616]'))).toBe(true);

      const overrideRes = resolvePostMoveEffects({
        move,
        attacker,
        defender,
        damageDealt: 0,
        weather: 'none',
        defenderTransform: gigamaxTransform,
        masterOverride: true,
      });
      expect(overrideRes.blockedByMaxImmunity).toBeUndefined();
      expect(
        overrideRes.eventsIt.some((e) => e.includes('Override Master')),
      ).toBe(true);
    }
  });

  it('adds teracristallo with Knock Off protection and emits soft warnings for missing dynamax-ball and teracristallo [p. 616, p. 624]', () => {
    const teraCrystal = itemsMap['teracristallo'];
    expect(teraCrystal).toBeDefined();
    expect(teraCrystal.category).toBe('held');
    expect(teraCrystal.isTeraCrystal).toBe(true);
    expect(teraCrystal.heldEffect?.isTeraCrystal).toBe(true);

    // Protected from Knock Off both with and without itemsMap
    expect(isItemRemovableByKnockOff('teracristallo', itemsMap)).toBe(false);
    expect(isItemRemovableByKnockOff('teracristallo')).toBe(false);

    const charizard = createPokemonFromSpecies(
      speciesMap.charizard,
      'expert',
      movesMap,
    );
    delete charizard.canGigamax;
    const legacyTrainer = normalizeTrainer({
      name: 'Legacy',
      inventory: {
        'polsino-dynamax': 1,
        terasfera: 1,
      },
    });

    // Missing dynamax-ball & teracristallo -> still available for legacy saves, but emits soft warnings
    const missingItemsRes = getAvailableTransformations(
      legacyTrainer,
      charizard,
      speciesMap.charizard,
      [movesMap.ember],
      {
        allSpecies: pokedex,
        dynamaxSpotActive: true,
        itemsMap,
      },
    );
    expect(missingItemsRes.dynamax.available).toBe(true);
    expect(missingItemsRes.dynamax.hasDynamaxBall).toBe(false);
    expect(missingItemsRes.dynamax.warningIt).toContain('[p. 616]');
    expect(missingItemsRes.terastallize.available).toBe(true);
    expect(missingItemsRes.terastallize.hasTeraCrystal).toBe(false);
    expect(missingItemsRes.terastallize.warningIt).toContain('[p. 624]');

    // Equipped teracristallo + bag dynamax-ball -> no missing-item warnings
    const equippedTrainer = normalizeTrainer({
      name: 'Prepared',
      inventory: {
        'polsino-dynamax': 1,
        'dynamax-ball': 1,
        terasfera: 1,
      },
    });
    const equippedPokemon: PokemonInstance = {
      ...charizard,
      heldItem: 'teracristallo',
    };
    const equippedRes = getAvailableTransformations(
      equippedTrainer,
      equippedPokemon,
      speciesMap.charizard,
      [movesMap.ember],
      {
        allSpecies: pokedex,
        dynamaxSpotActive: true,
        itemsMap,
      },
    );
    expect(equippedRes.dynamax.hasDynamaxBall).toBe(true);
    expect(equippedRes.dynamax.warningIt).toBeUndefined();
    expect(equippedRes.terastallize.hasTeraCrystal).toBe(true);
    expect(equippedRes.terastallize.warningIt).toBeUndefined();

    // Master override (allowFreeTransformations) clears missing-item warnings
    const freeRes = getAvailableTransformations(
      legacyTrainer,
      charizard,
      speciesMap.charizard,
      [movesMap.ember],
      {
        allowFreeTransformations: true,
        itemsMap,
      },
    );
    expect(freeRes.dynamax.warningIt).toBeUndefined();
    expect(freeRes.terastallize.warningIt).toBeUndefined();
  });

  it('matches Corebook v3.0 [p. 615] text on MORPHOSYNCHRO_LEVELS Levels 2, 3, and 4', () => {
    const lv2 = MORPHOSYNCHRO_LEVELS[1];
    const lv3 = MORPHOSYNCHRO_LEVELS[2];
    const lv4 = MORPHOSYNCHRO_LEVELS[3];

    expect(lv2.titleIt).toBe('Livello 2 — Tu insegni a me, io insegno a te!');

    const lv3WillChoice = lv3.choices?.find((c) => c.id === 'lv3-will-recovery');
    expect(lv3WillChoice?.effectIt).toContain('spende');
    expect(lv3WillChoice?.effectIt).toContain('successo automatico');
    expect(lv3.effectIt).toContain('spende');
    expect(lv3.effectIt).toContain('successo automatico');

    const lv4DualZoneChoice = lv4.choices?.find((c) => c.id === 'lv4-dual-zone');
    expect(lv4DualZoneChoice?.effectIt).toContain('l’Allenatore');
    expect(lv4DualZoneChoice?.effectIt).toContain('cosciente');
    expect(lv4.effectIt).toContain('l’Allenatore');
    expect(lv4.effectIt).toContain('cosciente');
  });
});

describe('Corebook v3.0 ITA: Flinch, Freeze Ice Block WeatherContext, and Multi-Hit Stat Channels', () => {
  const makePokemon = (
    speciesId: string,
    overrides: Partial<PokemonInstance> = {},
  ): PokemonInstance => ({
    ...createPokemonFromSpecies(speciesMap[speciesId], 'starter', movesMap),
    ...overrides,
  });

  it('blocks Evasion and Clash reactions when defender is flinched [p. 89, p. 91], and allows with masterOverride', () => {
    const flinchedDefender = makePokemon('pikachu', {
      nickname: 'Pika',
      flinched: true,
    });
    const attacker = makePokemon('charmander', { nickname: 'Char' });
    const incomingMove = movesMap.tackle;

    const blockedEvade = resolveReaction(
      'evasion',
      flinchedDefender,
      speciesMap.pikachu,
      speciesMap.charmander,
      2,
      incomingMove,
      'videogame',
      typeChart,
      { attacker },
      () => 0.9,
    );
    expect(blockedEvade.allowed).toBe(false);
    expect(blockedEvade.blockedReason).toContain('[p. 89, p. 91]');

    const blockedClash = resolveReaction(
      'clash',
      flinchedDefender,
      speciesMap.pikachu,
      speciesMap.charmander,
      2,
      incomingMove,
      'videogame',
      typeChart,
      { attacker, clashMove: movesMap.tackle },
      () => 0.9,
    );
    expect(blockedClash.allowed).toBe(false);
    expect(blockedClash.blockedReason).toContain('[p. 89, p. 91]');

    const overriddenEvade = resolveReaction(
      'evasion',
      flinchedDefender,
      speciesMap.pikachu,
      speciesMap.charmander,
      1,
      incomingMove,
      'videogame',
      typeChart,
      { attacker, masterOverride: true },
      () => 0.9,
    );
    expect(overriddenEvade.allowed).toBe(true);
    expect(overriddenEvade.warningIt).toContain('Override Master');
    expect(overriddenEvade.warningIt).toContain('[p. 89, p. 91]');
  });

  it('enforces the once-per-round Flinch cap across clearFlinchAfterAction and resets in tickVolatileBadgesEndOfRound', () => {
    const base = makePokemon('pikachu', { nickname: 'Pika' });

    const firstFlinch = applyVolatileBadges(base, { flinched: true });
    expect(firstFlinch.flinched).toBe(true);
    expect(firstFlinch.flinchedThisRound).toBe(true);

    // After taking action, flinched clears but flinchedThisRound remains true
    const afterAction = clearFlinchAfterAction(firstFlinch);
    expect(afterAction.flinched).toBe(false);
    expect(afterAction.flinchedThisRound).toBe(true);

    // Second flinch in same round is blocked
    const secondAttempt = applyVolatileBadges(afterAction, { flinched: true });
    expect(secondAttempt.flinched).toBe(false);
    expect(secondAttempt.flinchedThisRound).toBe(true);

    // Master override bypasses the per-round cap
    const masterSecond = applyVolatileBadges(
      afterAction,
      { flinched: true },
      { masterOverride: true },
    );
    expect(masterSecond.flinched).toBe(true);
    expect(masterSecond.flinchedThisRound).toBe(true);

    // End of round clears both flinched and flinchedThisRound
    const endOfRound = tickVolatileBadgesEndOfRound(secondAttempt);
    expect(endOfRound.updatedPokemon.flinched).toBe(false);
    expect(endOfRound.updatedPokemon.flinchedThisRound).toBe(false);

    // Next round can flinch again
    const nextRoundFlinch = applyVolatileBadges(endOfRound.updatedPokemon, {
      flinched: true,
    });
    expect(nextRoundFlinch.flinched).toBe(true);
    expect(nextRoundFlinch.flinchedThisRound).toBe(true);
  });

  it('respects WeatherFieldContext in resolveFreezeIceBlockDamage so Riparo and Antimeteo revert Snow Ice Blocks to 5 HP / 2 Def', () => {
    // Legacy frozen entry without iceBlockHp under Snow
    const frozenMon = makePokemon('pikachu', {
      nickname: 'Pika',
      statuses: [{ id: 'frozen', roundsElapsed: 0, treatmentSuccesses: 0 }],
    });

    // Under active Snow without negation: 7 HP / 3 Def -> incomingDamage 5 deals max(1, 5 - 3) = 2 -> 5/7 HP left
    const snowRes = resolveFreezeIceBlockDamage(frozenMon, {
      incomingDamage: 5,
      moveType: 'Normal',
      weather: 'snow',
    });
    expect(snowRes.damageToIceBlock).toBe(2);
    expect(snowRes.remainingIceBlockHp).toBe(5);
    expect(snowRes.shattered).toBe(false);

    // With Riparo (air-lock) active on field: reverts to 5 HP / 2 Def -> incomingDamage 5 deals 5 - 2 = 3 -> 2/5 HP left
    const rayquaza = makePokemon('rayquaza', {
      nickname: 'Ray',
      abilityId: 'riparo',
    });
    const riparoRes = resolveFreezeIceBlockDamage(frozenMon, {
      incomingDamage: 5,
      moveType: 'Normal',
      weather: 'snow',
      activePokemon: [frozenMon, rayquaza],
    });
    expect(riparoRes.damageToIceBlock).toBe(3);
    expect(riparoRes.remainingIceBlockHp).toBe(2);
    expect(riparoRes.shattered).toBe(false);

    // With Antimeteo (cloud-nine) on the frozen Pokémon itself: reverts to 5 HP / 2 Def
    const cloudNineFrozen = makePokemon('psyduck', {
      nickname: 'Psyduck',
      abilityId: 'antimeteo',
      statuses: [{ id: 'frozen', roundsElapsed: 0, treatmentSuccesses: 0 }],
    });
    const cloudNineRes = resolveFreezeIceBlockDamage(cloudNineFrozen, {
      incomingDamage: 5,
      moveType: 'Normal',
      weather: 'snow',
      weatherContext: { subject: cloudNineFrozen },
    });
    expect(cloudNineRes.damageToIceBlock).toBe(3);
    expect(cloudNineRes.remainingIceBlockHp).toBe(2);

    // Super-effective move against Ice shatters immediately
    const shatterRes = resolveFreezeIceBlockDamage(frozenMon, {
      moveType: 'Fire',
      weather: 'snow',
    });
    expect(shatterRes.shattered).toBe(true);
    expect(shatterRes.remainingIceBlockHp).toBe(0);
    expect(shatterRes.updatedPokemon.statuses.some((s) => s.id === 'frozen')).toBe(false);
  });

  it('preserves separate positive and negative defender stat channels across hits in resolveMultiHitAttack [p. 78]', () => {
    const attacker = makePokemon('pikachu', {
      nickname: 'Pika',
      attributes: { strength: 3, dexterity: 5, vitality: 3, special: 3, insight: 3 },
      skills: { brawl: 3, channel: 3 },
    });
    // Defender with Giustizia (justified): each Dark-type hit grants +1 Strength (stacking)
    // Starting with -2 Strength debuff, 3 Dark hits should accumulate +3 Strength in the positive channel
    // while keeping the -2 negative channel intact (net +1, accumulated boost +3).
    const defender = makePokemon('onix', {
      nickname: 'Onix',
      abilityId: 'giustizia',
      currentHp: 30,
      attributes: { strength: 3, dexterity: 2, vitality: 5, special: 1, insight: 2 },
    });
    const darkMultiHitMove: MoveData = {
      ...movesMap.tackle,
      id: 'morso-multiplo-test',
      name: 'Dark Multi Test',
      nameIt: 'Morso Multiplo Test',
      type: 'Dark',
      category: 'Physical',
      power: 1,
      effectIt: 'Azioni Successive (fino a 5 volte).',
    };

    const res = resolveMultiHitAttack(
      {
        attacker,
        attackerSpecies: speciesMap.pikachu,
        move: darkMultiHitMove,
        defender,
        actionNumber: 1,
        defenseMode: 'videogame',
      },
      {
        attacker,
        attackerSpecies: speciesMap.pikachu,
        defender,
        defenderSpecies: speciesMap.onix,
        move: darkMultiHitMove,
        defenseMode: 'videogame',
        defenderModifiers: {
          strength: -2,
          dexterity: 0,
          special: 0,
          defense: 0,
          spDefense: 0,
          accuracy: 0,
        },
      },
      3,
      typeChart,
      () => 0.9,
    );

    expect(res.hitsLanded).toBe(3);
    expect(res.defenderStatBoosts?.strength).toBe(3);
    expect(res.defenderStatBoostsStacking).toBe(true);
  });
});

describe('Canonical vs legacy slug alignment (weather, trapping, abilities)', () => {
  it('infestazione (Population Bomb) does not trap, while assillo and elettrogabbia trap for 4 rounds', () => {
    const populationBomb = movesMap['infestazione'];
    const infestation = movesMap['assillo'];
    const thunderCage = movesMap['elettrogabbia'];
    expect(populationBomb).toBeDefined();
    expect(infestation).toBeDefined();
    expect(thunderCage).toBeDefined();

    expect(combatModule.detectTrappedRoundsFromMove(populationBomb)).toBe(0);
    expect(combatModule.detectTrappedRoundsFromMove(infestation)).toBe(4);
    expect(combatModule.detectTrappedRoundsFromMove(thunderCage)).toBe(4);

    // Legacy English aliases remain supported
    expect(
      combatModule.detectTrappedRoundsFromMove({
        ...infestation,
        id: 'infestation',
        effectIt: '',
      }),
    ).toBe(4);
    expect(
      combatModule.detectTrappedRoundsFromMove({
        ...thunderCage,
        id: 'thunder-cage',
        effectIt: '',
      }),
    ).toBe(4);

    const attacker = createPokemonFromSpecies(
      speciesMap.pikachu,
      'starter',
      movesMap,
    );
    const defender = createPokemonFromSpecies(
      speciesMap.onix,
      'starter',
      movesMap,
    );

    const popBombRes = resolvePostMoveEffects({
      move: populationBomb,
      damageDealt: 2,
      attacker,
      defender,
    });
    expect(popBombRes.applyTrappedRoundsToDefender).toBe(0);

    const assilloRes = resolvePostMoveEffects({
      move: infestation,
      damageDealt: 2,
      attacker,
      defender,
    });
    expect(assilloRes.applyTrappedRoundsToDefender).toBe(4);

    const elettrogabbiaRes = resolvePostMoveEffects({
      move: thunderCage,
      damageDealt: 2,
      attacker,
      defender,
    });
    expect(elettrogabbiaRes.applyTrappedRoundsToDefender).toBe(4);
  });

  it('vista-innevata (Snowscape) activates Snow weather in resolvePostMoveEffects', () => {
    const snowscape = movesMap['vista-innevata'];
    expect(snowscape).toBeDefined();
    expect(weatherModule.detectWeatherFromMove(snowscape)).toBe('snow');

    const attacker = createPokemonFromSpecies(
      speciesMap.pikachu,
      'starter',
      movesMap,
    );
    const res = resolvePostMoveEffects({
      move: snowscape,
      damageDealt: 0,
      attacker,
    });
    expect(res.nextWeather).toBe('snow');
    expect(res.weatherRounds).toBe(4);
  });

  it('clamps days to MAX_MANUAL_NEW_DAY_DAYS and aggregates Pickup finds by (pokemonId, itemId)', () => {
    const pickupMon = createPokemonFromSpecies(
      speciesMap.pikachu,
      'starter',
      movesMap,
    );
    pickupMon.instanceId = 'pickup-1';
    pickupMon.nickname = 'Zigzag';
    pickupMon.abilityId = 'raccolta';

    const honeyMon = createPokemonFromSpecies(
      speciesMap.pikachu,
      'starter',
      movesMap,
    );
    honeyMon.instanceId = 'honey-1';
    honeyMon.nickname = 'Combee';
    honeyMon.abilityId = 'mielincetta';

    // Always triggers Pickup (< 0.5) and picks index 0 of pool
    const daily = resolveOutOfCombatDailyAbilities({
      team: [pickupMon, honeyMon],
      speciesMap,
      days: 1_000_000,
      triggerHoneyGather: true,
      triggerRegenerator: false,
      triggerPickup: true,
      rng: () => 0,
    });

    expect(daily.honeyGatherPokedollars).toBe(200 * MAX_MANUAL_NEW_DAY_DAYS);
    expect(daily.pickupFinds).toHaveLength(1);
    expect(daily.pickupFinds[0]?.pokemonId).toBe('pickup-1');
    expect(daily.pickupFinds[0]?.quantity).toBe(MAX_MANUAL_NEW_DAY_DAYS);
    const pickupNotes = daily.notesIt.filter((n) => n.includes('(Raccolta'));
    expect(pickupNotes).toHaveLength(1);
    expect(pickupNotes[0]).toContain(`${MAX_MANUAL_NEW_DAY_DAYS}x`);

    const trainer = normalizeTrainer({
      name: 'Ash',
      money: 0,
      inventory: {},
    });
    const tick = executeManualNewDayTick({
      trainer,
      team: [pickupMon],
      speciesMap,
      options: {
        ...DEFAULT_MANUAL_NEW_DAY_OPTIONS,
        days: 10_000,
        applyLongRest: false,
        rechargeKeyStone: false,
        advanceDaycare: false,
        healLethalDamage: false,
        consumeRations: false,
        advanceEggs: false,
        triggerHoneyGather: false,
        triggerRegenerator: false,
        triggerPickup: true,
      },
      rng: () => 0,
    });
    expect(tick.report.daysAdvanced).toBe(MAX_MANUAL_NEW_DAY_DAYS);
    expect(tick.report.pickupFinds).toHaveLength(1);
    expect(tick.report.pickupFinds[0]?.quantity).toBe(MAX_MANUAL_NEW_DAY_DAYS);
    const foundItemId = tick.report.pickupFinds[0]?.itemId;
    expect(foundItemId).toBeDefined();
    if (foundItemId) {
      expect(tick.trainer.inventory?.[foundItemId]).toBe(MAX_MANUAL_NEW_DAY_DAYS);
    }
  });

  it('clamps Honey Gather money at MAX_TRAINER_MONEY and enforces 300-key inventory limit on Pickup with warnings', () => {
    const honeyMon = createPokemonFromSpecies(
      speciesMap.pikachu,
      'starter',
      movesMap,
    );
    honeyMon.instanceId = 'honey-cap';
    honeyMon.nickname = 'Vespiquen';
    honeyMon.abilityId = 'mielincetta';

    const pickupMon = createPokemonFromSpecies(
      speciesMap.pikachu,
      'starter',
      movesMap,
    );
    pickupMon.instanceId = 'pickup-cap';
    pickupMon.nickname = 'Linoone';
    pickupMon.abilityId = 'raccolta';

    // Determine the first two pool items by running a 2-day alternating rng check
    const fullInventory: Record<string, number> = {};
    // Pre-populate 300 distinct keys including 'pozione' (existing key)
    fullInventory['pozione'] = 5;
    for (let i = 1; i < MAX_TRAINER_INVENTORY_KEYS; i++) {
      fullInventory[`filler-item-${i}`] = 1;
    }
    expect(Object.keys(fullInventory)).toHaveLength(MAX_TRAINER_INVENTORY_KEYS);

    // Day 1: rng=0.1 (<0.5), itemIdx=0 -> 'pozione' (existing key, should increment)
    // Day 2: rng=0.1 (<0.5), itemIdx=last -> non-existing key (should be skipped with warning)
    const rolls = [0.1, 0.0, 0.1, 0.99];
    let rollIdx = 0;
    const rng = () => rolls[rollIdx++ % rolls.length] ?? 0.9;

    const trainer = normalizeTrainer({
      name: 'Maxed',
      money: MAX_TRAINER_MONEY,
      inventory: fullInventory,
    });

    const tick = executeManualNewDayTick({
      trainer,
      team: [honeyMon, pickupMon],
      speciesMap,
      itemsMap: {
        pozione: {
          id: 'pozione',
          nameIt: 'Pozione',
          category: 'healing',
          price: 100,
          descriptionIt: 'Cura PS',
          effectIt: 'Cura PS',
        },
        'nuovo-oggetto': {
          id: 'nuovo-oggetto',
          nameIt: 'Nuovo Oggetto',
          category: 'care',
          price: 100,
          descriptionIt: 'Oggetto test',
          effectIt: 'Oggetto test',
        },
      },
      options: {
        ...DEFAULT_MANUAL_NEW_DAY_OPTIONS,
        days: 2,
        applyLongRest: false,
        rechargeKeyStone: false,
        advanceDaycare: false,
        healLethalDamage: false,
        consumeRations: false,
        advanceEggs: false,
        triggerHoneyGather: true,
        triggerRegenerator: false,
        triggerPickup: true,
      },
      rng,
    });

    expect(tick.trainer.money).toBe(MAX_TRAINER_MONEY);
    expect(tick.report.honeyGatherPokedollars).toBe(0);
    expect(
      tick.report.warningsIt.some((w) => w.includes('Mielincetta limitata')),
    ).toBe(true);

    expect(Object.keys(tick.trainer.inventory ?? {})).toHaveLength(
      MAX_TRAINER_INVENTORY_KEYS,
    );
    expect(tick.trainer.inventory?.['pozione']).toBe(6);
    expect(tick.trainer.inventory?.['nuovo-oggetto']).toBeUndefined();
    expect(
      tick.report.warningsIt.some(
        (w) => w.includes('zaino pieno') && w.includes('Nuovo Oggetto'),
      ),
    ).toBe(true);
  });
});

describe('Centralized stat-modifying abilities in ranks.ts (huge-power, pure-power, solar-power, marvel-scale)', () => {
  const baseSpecies = speciesMap.charizard;
  const targetSpecies = speciesMap.bulbasaur;
  const makeMon = (overrides: Partial<PokemonInstance> = {}): PokemonInstance => {
    const base = createPokemonFromSpecies(baseSpecies, 'standard', movesMap);
    return {
      ...base,
      attributes: {
        strength: 4,
        dexterity: 3,
        vitality: 4,
        special: 4,
        insight: 3,
      },
      skills: {
        ...base.skills,
        brawl: 2,
        channel: 2,
        clash: 2,
        athletic: 2,
      },
      statuses: [],
      ...overrides,
    };
  };

  const strAccPhysMove = {
    id: 'test-str-phys',
    name: 'Test Physical',
    nameIt: 'Test Fisico',
    type: 'Normal' as const,
    category: 'Physical' as const,
    power: 3,
    accuracyAttributes: ['strength' as const],
    accuracySkills: ['brawl' as const],
    damageAttributes: ['strength' as const],
    target: 'single' as const,
    priority: 0,
    effectIt: '',
  };

  const specAccMove = {
    id: 'test-spec',
    name: 'Test Special',
    nameIt: 'Test Speciale',
    type: 'Normal' as const,
    category: 'Special' as const,
    power: 3,
    accuracyAttributes: ['special' as const],
    accuracySkills: ['channel' as const],
    damageAttributes: ['special' as const],
    target: 'single' as const,
    priority: 0,
    effectIt: '',
  };

  const foulPlayMove = {
    id: 'ripicca',
    name: 'Foul Play',
    nameIt: 'Ripicca',
    type: 'Dark' as const,
    category: 'Physical' as const,
    power: 3,
    accuracyAttributes: ['dexterity' as const],
    accuracySkills: ['brawl' as const],
    damageAttributes: ['strength' as const],
    target: 'single' as const,
    priority: 0,
    effectIt: '',
  };

  const foulPlaySpecMove = {
    ...foulPlayMove,
    damageAttributes: ['strength' as const, 'special' as const],
  };

  it('applies huge-power and pure-power rank-scaled Strength bonus across derived stats, skill checks, accuracy, clashes, Foul Play, and damage without double-counting', () => {
    const fixedRng = () => 0.9; // always 6
    for (const abilityId of ['huge-power', 'pure-power', 'macroforza', 'forzapura'] as const) {
      for (const [rank, expectedBonus] of [
        ['starter', 1],
        ['advanced', 1],
        ['expert', 2],
        ['champion', 2],
      ] as const) {
        const mon = makeMon({ abilityId, rank });
        const expectedStr = 4 + expectedBonus;
        const rankBonusDice = RANK_CONFIGS[rank].skillRollBonusDice;

        expect(
          getEffectivePhysicalAttribute(mon, 'strength'),
          `${abilityId}@${rank} getEffectivePhysicalAttribute`,
        ).toBe(expectedStr);

        const derived = calculateDerivedStats(mon, baseSpecies, 'videogame');
        expect(derived.effectiveStrength).toBe(expectedStr);
        expect(derived.clashPhysicalPool).toBe(expectedStr + 2 + rankBonusDice);

        const skillCheck = rollPokemonSkillCheck(
          {
            pokemon: mon,
            species: baseSpecies,
            defenseMode: 'videogame',
            attribute: 'strength',
            skill: 'athletic',
          },
          fixedRng,
        );
        expect(skillCheck.attributeValue).toBe(expectedStr);
        expect(skillCheck.dicePool).toBe(expectedStr + 2 + rankBonusDice);

        const acc = calculateAccuracyPool({
          attacker: mon,
          attackerSpecies: baseSpecies,
          defender: makeMon(),
          move: strAccPhysMove,
          actionNumber: 1,
          defenseMode: 'videogame',
        });
        expect(acc.attributeValue).toBe(expectedStr);
        expect(acc.dicePool).toBe(expectedStr + 2 + rankBonusDice);

        const clash = resolveReaction(
          'clash',
          mon,
          baseSpecies,
          targetSpecies,
          1,
          strAccPhysMove,
          'videogame',
          typeChart,
          { clashMove: strAccPhysMove },
          fixedRng,
        );
        expect(clash.dicePool).toBe(expectedStr + 2 + rankBonusDice);

        const dmg = calculateDamagePool(
          {
            attacker: mon,
            attackerSpecies: baseSpecies,
            defender: makeMon(),
            defenderSpecies: targetSpecies,
            move: strAccPhysMove,
            defenseMode: 'videogame',
          },
          typeChart,
        );
        // Must apply bonus exactly once (no double-counting)
        expect(dmg.attackStatValue).toBe(expectedStr);

        // Foul Play (usesDefenderAttackStat) must use defender's huge-power/pure-power Strength
        const foulPlayDmg = calculateDamagePool(
          {
            attacker: makeMon({ abilityId: 'blaze' }),
            attackerSpecies: baseSpecies,
            defender: mon,
            defenderSpecies: baseSpecies,
            move: foulPlayMove,
            defenseMode: 'videogame',
          },
          typeChart,
        );
        expect(foulPlayDmg.attackStatValue).toBe(expectedStr);
      }
    }
  });

  it('applies solar-power (+2 Special in sunny weather) across derived stats, skill checks, accuracy, clashes, Foul Play, and damage without double-counting', () => {
    const fixedRng = () => 0.9;
    const solarMon = makeMon({ abilityId: 'solar-power', rank: 'standard' });
    const rankBonusDice = RANK_CONFIGS.standard.skillRollBonusDice;

    // Without sun: no bonus
    expect(getEffectivePhysicalAttribute(solarMon, 'special', undefined, { weather: 'rain' })).toBe(4);
    expect(
      calculateDerivedStats(solarMon, baseSpecies, 'videogame', undefined, { weather: 'none' })
        .effectiveSpecial,
    ).toBe(4);

    // Sunny and harsh-sunlight both grant +2 Special
    for (const weather of ['sunny', 'harsh-sunlight'] as const) {
      expect(getEffectivePhysicalAttribute(solarMon, 'special', undefined, { weather })).toBe(6);

      const derived = calculateDerivedStats(solarMon, baseSpecies, 'videogame', undefined, {
        weather,
      });
      expect(derived.effectiveSpecial).toBe(6);
      expect(derived.clashSpecialPool).toBe(6 + 2 + rankBonusDice);

      const skillCheck = rollPokemonSkillCheck(
        {
          pokemon: solarMon,
          species: baseSpecies,
          defenseMode: 'videogame',
          attribute: 'special',
          skill: 'channel',
          weather,
        },
        fixedRng,
      );
      expect(skillCheck.attributeValue).toBe(6);
      expect(skillCheck.dicePool).toBe(6 + 2 + rankBonusDice);

      const acc = calculateAccuracyPool({
        attacker: solarMon,
        attackerSpecies: baseSpecies,
        defender: makeMon(),
        move: specAccMove,
        actionNumber: 1,
        defenseMode: 'videogame',
        weather,
      });
      expect(acc.attributeValue).toBe(6);
      expect(acc.dicePool).toBe(6 + 2 + rankBonusDice);

      const clash = resolveReaction(
        'clash',
        solarMon,
        baseSpecies,
        targetSpecies,
        1,
        specAccMove,
        'videogame',
        typeChart,
        { clashMove: specAccMove, weather },
        fixedRng,
      );
      expect(clash.dicePool).toBe(6 + 2 + rankBonusDice);

      const dmg = calculateDamagePool(
        {
          attacker: solarMon,
          attackerSpecies: baseSpecies,
          defender: makeMon(),
          defenderSpecies: targetSpecies,
          move: specAccMove,
          defenseMode: 'videogame',
          weather,
        },
        typeChart,
      );
      expect(dmg.attackStatValue).toBe(6);

      const foulPlayDmg = calculateDamagePool(
        {
          attacker: makeMon({ abilityId: 'blaze' }),
          attackerSpecies: baseSpecies,
          defender: solarMon,
          defenderSpecies: baseSpecies,
          move: foulPlaySpecMove,
          defenseMode: 'videogame',
          weather,
        },
        typeChart,
      );
      expect(foulPlayDmg.attackStatValue).toBe(6);
    }
  });

  it('applies marvel-scale (+2 Defense under permanent status only) in derived stats and mitigation without double-counting, and respects ignoreDefenderAbility (Mold Breaker)', () => {
    const cleanMarvel = makeMon({ abilityId: 'marvel-scale', statuses: [] });
    const tempMarvel = makeMon({
      abilityId: 'marvel-scale',
      statuses: [{ id: 'confusion', roundsElapsed: 0, treatmentSuccesses: 0 }],
    });
    const burnedMarvel = makeMon({
      abilityId: 'marvel-scale',
      statuses: [{ id: 'burn1', roundsElapsed: 0, treatmentSuccesses: 0 }],
    });

    const cleanDerived = calculateDerivedStats(cleanMarvel, baseSpecies, 'videogame');
    const tempDerived = calculateDerivedStats(tempMarvel, baseSpecies, 'videogame');
    const burnedDerived = calculateDerivedStats(burnedMarvel, baseSpecies, 'videogame');
    const bypassedDerived = calculateDerivedStats(burnedMarvel, baseSpecies, 'videogame', undefined, {
      ignoreDefenderAbility: true,
    });

    expect(tempDerived.effectiveDefense).toBe(cleanDerived.effectiveDefense);
    expect(burnedDerived.effectiveDefense).toBe(cleanDerived.effectiveDefense + 2);
    expect(burnedDerived.effectiveSpDefense).toBe(cleanDerived.effectiveSpDefense);
    expect(bypassedDerived.effectiveDefense).toBe(cleanDerived.effectiveDefense);

    // Physical mitigation applies marvel-scale exactly once (no double-counting)
    const normalAttacker = makeMon({ abilityId: 'blaze' });
    const physDmg = calculateDamagePool(
      {
        attacker: normalAttacker,
        attackerSpecies: baseSpecies,
        defender: burnedMarvel,
        defenderSpecies: baseSpecies,
        move: strAccPhysMove,
        defenseMode: 'videogame',
      },
      typeChart,
    );
    expect(physDmg.targetDefenseValue).toBe(cleanDerived.effectiveDefense + 2);

    // Special attack uses Sp.Defense (unaffected by marvel-scale)
    const specDmg = calculateDamagePool(
      {
        attacker: normalAttacker,
        attackerSpecies: baseSpecies,
        defender: burnedMarvel,
        defenderSpecies: baseSpecies,
        move: specAccMove,
        defenseMode: 'videogame',
      },
      typeChart,
    );
    expect(specDmg.targetDefenseValue).toBe(cleanDerived.effectiveSpDefense);

    // Full-effect bypass ability (Turboblaze / Piroturbina) suppresses marvel-scale in combat
    const bypassAttacker = makeMon({ abilityId: 'turboblaze' });
    const bypassDmg = calculateDamagePool(
      {
        attacker: bypassAttacker,
        attackerSpecies: baseSpecies,
        defender: burnedMarvel,
        defenderSpecies: baseSpecies,
        move: strAccPhysMove,
        defenseMode: 'videogame',
      },
      typeChart,
    );
    expect(bypassDmg.targetDefenseValue).toBe(cleanDerived.effectiveDefense);
  });

  it('preserves Unaware (ignores move modifiers only) and Neutralizing Gas suppression for all four abilities', () => {
    const unawareMon = makeMon({ abilityId: 'unaware' });
    const gasMon = makeMon({ abilityId: 'gas-reagente' });
    const hugePowerMon = makeMon({ abilityId: 'huge-power', rank: 'expert' }); // +2 Str
    const solarPowerMon = makeMon({ abilityId: 'solar-power', rank: 'standard' }); // +2 SpA in sun
    const burnedMarvelMon = makeMon({
      abilityId: 'marvel-scale',
      statuses: [{ id: 'burn1', roundsElapsed: 0, treatmentSuccesses: 0 }],
    });
    const baseDefense = calculateDerivedStats(
      makeMon({ abilityId: 'blaze' }),
      baseSpecies,
      'videogame',
    ).effectiveDefense;

    // Defender Unaware ignores attacker move boosts (+2 Str/+2 SpA), keeps huge-power/solar-power
    const hugeVsUnaware = calculateDamagePool(
      {
        attacker: hugePowerMon,
        attackerSpecies: baseSpecies,
        attackerModifiers: { strength: 2 },
        defender: unawareMon,
        defenderSpecies: baseSpecies,
        move: strAccPhysMove,
        defenseMode: 'videogame',
      },
      typeChart,
    );
    expect(hugeVsUnaware.attackStatValue).toBe(6); // 4 base + 2 huge-power (move +2 ignored)

    const solarVsUnaware = calculateDamagePool(
      {
        attacker: solarPowerMon,
        attackerSpecies: baseSpecies,
        attackerModifiers: { special: 2 },
        defender: unawareMon,
        defenderSpecies: baseSpecies,
        move: specAccMove,
        defenseMode: 'videogame',
        weather: 'sunny',
      },
      typeChart,
    );
    expect(solarVsUnaware.attackStatValue).toBe(6); // 4 base + 2 solar-power (move +2 ignored)

    // Attacker Unaware ignores defender move defense boosts (+2 Def), keeps marvel-scale (+2 Def)
    const unawareVsMarvel = calculateDamagePool(
      {
        attacker: unawareMon,
        attackerSpecies: baseSpecies,
        defender: burnedMarvelMon,
        defenderSpecies: baseSpecies,
        defenderModifiers: { defense: 2 },
        move: strAccPhysMove,
        defenseMode: 'videogame',
      },
      typeChart,
    );
    expect(unawareVsMarvel.targetDefenseValue).toBe(baseDefense + 2);

    // Neutralizing Gas suppresses all four abilities across ranks.ts and combat.ts
    const gasContext = { opponents: [gasMon] };
    expect(
      getEffectivePhysicalAttribute(hugePowerMon, 'strength', undefined, {
        fieldContext: gasContext,
      }),
    ).toBe(4);
    expect(
      getEffectivePhysicalAttribute(solarPowerMon, 'special', undefined, {
        weather: 'sunny',
        fieldContext: gasContext,
      }),
    ).toBe(4);
    expect(
      calculateDerivedStats(burnedMarvelMon, baseSpecies, 'videogame', undefined, {
        fieldContext: gasContext,
      }).effectiveDefense,
    ).toBe(baseDefense);

    const hugeVsGas = calculateDamagePool(
      {
        attacker: hugePowerMon,
        attackerSpecies: baseSpecies,
        defender: gasMon,
        defenderSpecies: baseSpecies,
        move: strAccPhysMove,
        defenseMode: 'videogame',
      },
      typeChart,
    );
    expect(hugeVsGas.attackStatValue).toBe(4);

    const solarVsGas = calculateDamagePool(
      {
        attacker: solarPowerMon,
        attackerSpecies: baseSpecies,
        defender: gasMon,
        defenderSpecies: baseSpecies,
        move: specAccMove,
        defenseMode: 'videogame',
        weather: 'sunny',
      },
      typeChart,
    );
    expect(solarVsGas.attackStatValue).toBe(4);

    const gasVsMarvel = calculateDamagePool(
      {
        attacker: gasMon,
        attackerSpecies: baseSpecies,
        defender: burnedMarvelMon,
        defenderSpecies: baseSpecies,
        move: strAccPhysMove,
        defenseMode: 'videogame',
      },
      typeChart,
    );
    expect(gasVsMarvel.targetDefenseValue).toBe(baseDefense);
  });
});










