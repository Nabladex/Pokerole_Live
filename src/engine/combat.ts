import { getOwnRecordValue } from '../utils/recordGuards';
import {
  checkEmergencyExitTrigger,
  checkStatusImmunityByAbility,
  createBattleResolutionContext,
  getDefenderEffectiveAbilityForAttack,
  getEffectiveAbilityId,
  getPowerAbilityStrengthBonus,
  hasAbility,
  isDamageImmunityBypassAbility,
  isFullEffectBypassAbility,
  isImmuneToIndirectDamage,
  isImmuneToRecoilDamage,
  normalizeAbilityId,
  resolveIceFaceShieldDamage,
  resolvePostRollAbilityDamageModifiers,
  resolveStatChangeWithAbilities,
  type AbilityFieldContext,
  type BattleResolutionContext,
  type BattleResolutionContextInput,
} from './abilities';
import {
  rollChanceDice,
  rollDicePool,
  type ChanceRollResult,
  type DiceRollResult,
} from './dice';
import {
  getHeldItemAccuracyModifier,
  getHeldItemBattleMetadata,
  getHeldItemEffect,
  getMetronomeBonusDamageDice,
  getMultiHitMoveMaxHits,
  getSpeciesSpecificHeldItemBonuses,
  getTrainingWeightsStatBonus,
  getWeatherRockBonusRounds,
  isHeldItemActive,
  tryTriggerHeldBerry,
} from './heldItems';
import {
  absorbDamageWithSubstitute,
  checkBatonPassSelfBoostLock,
  doesMoveBypassCover,
  doesMoveBypassScreens,
  doesMoveBypassShields,
  doesMoveBypassSubstitute,
  getEffectiveMoveFlags,
  getEffectiveMoveType,
  getMoveDefenseTargetOverride,
  getMoveImmunityBypass,
  getMoveSecondaryDamageType,
  getMoveTypeEffectivenessOverrides,
  isBatonPassMove,
  isPerishSongMove,
  isSubstituteMove,
  isTransformMove,
  resolveDynamicMoveBonus,
  resolveMoveWeatherAccuracy,
  resolveSpecialDamageFormula,
  resolveSpecialPostMoveEffects,
  usesDefenderAttackStat,
  type LastDamageTakenRecord,
} from './moveFormulas';
import {
  calculateDerivedStats,
  clampCombatStat,
  clampDefenseStat,
  getEffectivePhysicalAttribute,
  getPainPenalization,
  getRankConfig,
  getRankIndex,
} from './ranks';
import {
  COVER_CONFIGS,
  getDisobedienceStatus,
  rollDisobedienceCheck,
} from './maneuvers';
import {
  BASE_WEATHER_ROUNDS,
  WEATHER_LABELS_IT,
  canOverwriteWeather,
  checkExtremeWeatherMoveBlock,
  detectWeatherFromMove,
  doesWeatherRemoveFlyingWeaknesses,
  getEffectiveWeatherForPokemon,
  getWeatherDamagePoolBonus,
  getWeatherFinalDamageReduction,
  getWeatherFreezeChanceBonus,
  isRainWeather,
  isSnowOrHailWeather,
  isSunnyWeather,
  resolvePokemonFieldContext,
  type WeatherFieldContext,
} from './weather';
import {
  BASE_TERRAIN_ROUNDS,
  TERRAIN_LABELS_IT,
  TERRAIN_MOVE_MAP,
  checkPsychicTerrainReactionBlock,
  getTerrainDamagePoolBonus,
  getTerrainEffectiveMovePower,
  isPokemonGrounded,
} from './terrain';
import {
  checkEnvChallengeReactionBlock,
  checkEnvChallengeSwitchBlock,
  doesEnvChallengeGrantRunAway,
  getEffectiveTypesWithEnvironment,
  getEnvChallengeDamagePoolBonus,
  getEnvChallengeDamageReduction,
  getEnvChallengeDexterityPenalty,
  getEnvChallengeEntryDamage,
  getEnvChallengeLowAccuracyPenalty,
  getEnvChallengeSkillBonus,
  resolveHealingZoneAction,
  resolveShatteredWorldRandomTarget,
} from './environment';

export { resolveHealingZoneAction, resolveShatteredWorldRandomTarget };
import {
  getConfusionPenaltyIfActive,
  hasPermanentStatusProblem,
  inflictStatus,
  resolveContactStatusAbilities,
} from './statuses';
import {
  checkMaxImmunity,
  isMaxTransformation,
  mapMoveToDynamaxMove,
  resolveCombatStatCap,
  resolveTransformationCombatModifiers,
  type MaxImmunityAction,
} from './transformations';
import type {
  ActiveTransformation,
  AttributeOrTraitKey,
  BattlefieldState,
  CoverLevel,
  DefenseRuleMode,
  DetailedStatModifiers,
  EntryHazardId,
  EnvChallengeId,
  ItemData,
  MoveData,
  MoveStatChange,
  OutOfRangeZone,
  PhysicalAttributeKey,
  PokemonInstance,
  PokemonSpecies,
  PokemonType,
  ScreenId,
  SkillKey,
  SocialAttributeKey,
  StatModifiers,
  StatusAilmentId,
  TerrainId,
  Trainer,
  TypeChart,
  WeatherId,
} from '../types';

export {
  BASE_WEATHER_ROUNDS,
  FREEZE_ICE_BLOCK_DEFENSE,
  FREEZE_ICE_BLOCK_MAX_HP,
  SNOW_FREEZE_ICE_BLOCK_DEFENSE,
  SNOW_FREEZE_ICE_BLOCK_MAX_HP,
  WEATHER_LABELS_IT,
  WEATHER_MOVE_MAP,
  checkExtremeWeatherMoveBlock,
  checkWeatherStatusImmunity,
  detectWeatherFromMove,
  doesWeatherRemoveFlyingWeaknesses,
  getFreezeIceBlockStats,
  getWeatherDamagePoolBonus,
  getWeatherEndOfRoundDamage,
  getWeatherFinalDamageReduction,
  getWeatherFreezeChanceBonus,
  isRainWeather,
  isSnowOrHailWeather,
  isSunnyWeather,
} from './weather';

export {
  BASE_TERRAIN_ROUNDS,
  TERRAIN_LABELS_IT,
  TERRAIN_MOVE_MAP,
  applyTerrainActivationEffects,
  checkPsychicTerrainMoveBlock,
  checkPsychicTerrainReactionBlock,
  checkTerrainStatusImmunity,
  getTerrainDamagePoolBonus,
  getTerrainEffectiveMovePower,
  isPokemonGrounded,
  type TerrainActivationResult,
} from './terrain';

export {
  ENV_CHALLENGE_CONFIGS,
  checkEnvChallengeReactionBlock,
  getEffectiveTypesWithEnvironment,
  getEnvChallengeDamageReduction,
  getEnvChallengeSkillBonus,
  rollEnvChallengeEndOfRound,
  type EnvChallengeConfig,
  type EnvChallengeEndOfRoundResult,
} from './environment';

export {
  createBattleResolutionContext,
  type BattleResolutionContext,
  type BattleResolutionContextInput,
};

export {
  STATUS_LABELS_IT,
  getConfusionPenaltyIfActive,
  getConfusionRemovedSuccesses,
  inflictStatus,
  isImmuneToStatus,
  processEndOfRoundStatuses,
  resolveContactStatusAbilities,
  resolveFreezeIceBlockDamage,
  rollStatusRecovery,
  type FreezeIceBlockDamageInput,
  type FreezeIceBlockDamageResult,
  type InflictStatusOptions,
  type InflictStatusResult,
  type ResolveContactStatusAbilitiesInput,
  type ResolveContactStatusAbilitiesResult,
} from './statuses';

export interface NonStackingStatChangeResult {
  next: DetailedStatModifiers;
  buff: number;
  debuff: number;
  netValue: number;
  changed: boolean;
}

/**
 * Corebook 3.0 ITA pp. 78-79:
 * Buffs and debuffs from Moves/Items do NOT stack with themselves — only the highest
 * positive modifier (up to +3) and highest negative modifier (up to -3) are tracked,
 * and simultaneous buff + debuff partially cancel each other out.
 *
 * When `options.stacking` is true (Corebook 3.0 ITA pp. 552, 556, 566: Acceleratore,
 * Arroganza, Giustizia), repeated increments accumulate on the existing channel up to
 * the +3 / -3 ceiling.
 */
export function applyNonStackingStatChange(
  current: DetailedStatModifiers | undefined,
  stat: keyof StatModifiers,
  delta: number,
  fallbackNet = 0,
  options?: { stacking?: boolean },
): NonStackingStatChangeResult {
  const safeFallbackNet = Number.isFinite(fallbackNet)
    ? Math.max(-6, Math.min(6, Math.trunc(fallbackNet)))
    : 0;
  const safeDelta = Number.isFinite(delta) ? Math.trunc(delta) : 0;
  const existing = current?.[stat];
  const buff =
    existing && Number.isFinite(existing.buff)
      ? Math.max(0, Math.min(3, Math.trunc(existing.buff)))
      : Math.min(3, Math.max(0, safeFallbackNet));
  const debuff =
    existing && Number.isFinite(existing.debuff)
      ? Math.max(0, Math.min(3, Math.trunc(existing.debuff)))
      : Math.min(3, Math.max(0, -safeFallbackNet));

  let nextBuff = buff;
  let nextDebuff = debuff;

  if (safeDelta > 0) {
    nextBuff = options?.stacking
      ? Math.min(3, buff + safeDelta)
      : Math.max(buff, Math.min(3, safeDelta));
  } else if (safeDelta < 0) {
    nextDebuff = options?.stacking
      ? Math.min(3, debuff + -safeDelta)
      : Math.max(debuff, Math.min(3, -safeDelta));
  }

  const netValue = nextBuff - nextDebuff;
  const changed = nextBuff !== buff || nextDebuff !== debuff;

  return {
    next: {
      ...(current ?? {}),
      [stat]: { buff: nextBuff, debuff: nextDebuff },
    },
    buff: nextBuff,
    debuff: nextDebuff,
    netValue,
    changed,
  };
}

/**
 * Corebook 3.0 ITA pp. 552, 556, 566:
 * Applies a cumulative (stacking) stat increment capped at +3 / -3 on the
 * existing `DetailedStatModifiers` channels (used by Acceleratore, Arroganza,
 * and Giustizia).
 */
export function applyStackingStatChange(
  current: DetailedStatModifiers | undefined,
  stat: keyof StatModifiers,
  delta: number,
  fallbackNet = 0,
): NonStackingStatChangeResult {
  return applyNonStackingStatChange(current, stat, delta, fallbackNet, {
    stacking: true,
  });
}

export interface TypeEffectivenessResult {
  modifier: -2 | -1 | 0 | 1 | 2;
  immune: boolean;
  labelIt: string;
}

export interface TypeEffectivenessMoveContext {
  move?: Pick<MoveData, 'id'>;
  defenderGroundImmunityRemoved?: boolean;
}

export function getTypeEffectiveness(
  moveType: PokemonType,
  defenderTypes: PokemonType[],
  typeChart: TypeChart,
  defenderAbilityId?: string,
  defenderHeldItem?: string,
  weather?: WeatherId,
  ignoreTypeImmunities?: boolean,
  weatherContext?: WeatherFieldContext,
  moveContext?: TypeEffectivenessMoveContext,
): TypeEffectivenessResult {
  const held = getHeldItemEffect(defenderHeldItem);
  const moveBypass = moveContext?.move
    ? getMoveImmunityBypass(moveContext.move)
    : undefined;
  const moveTypeOverrides = moveContext?.move
    ? getMoveTypeEffectivenessOverrides(moveContext.move)
    : undefined;
  const bypassAllImmunities =
    Boolean(ignoreTypeImmunities) ||
    Boolean(held?.removeImmunities) ||
    Boolean(moveBypass?.ignoreTypeImmunities);
  const bypassGroundImmunity =
    bypassAllImmunities ||
    (moveType === 'Ground' &&
      (Boolean(held?.removeGroundImmunity) ||
        Boolean(moveBypass?.ignoreGroundImmunities) ||
        Boolean(moveContext?.defenderGroundImmunityRemoved)));
  const bypassWaterImmunity =
    bypassAllImmunities ||
    (moveType === 'Water' && Boolean(moveBypass?.ignoreWaterImmunities));
  const bypassDefensiveAbility = Boolean(moveBypass?.ignoreDefensiveAbilities);

  if (!bypassAllImmunities && !bypassDefensiveAbility && defenderAbilityId) {
    const ab = normalizeAbilityId(defenderAbilityId);
    if (
      (ab === 'lightning-rod' || ab === 'volt-absorb' || ab === 'motor-drive') &&
      moveType === 'Electric'
    ) {
      return { modifier: 0, immune: true, labelIt: 'Immune (Abilità Elettro)' };
    }
    if (!bypassGroundImmunity && ab === 'levitate' && moveType === 'Ground') {
      return { modifier: 0, immune: true, labelIt: 'Immune (Levitazione)' };
    }
    if (ab === 'flash-fire' && moveType === 'Fire') {
      return { modifier: 0, immune: true, labelIt: 'Immune (Fuocardore)' };
    }
    if (
      !bypassWaterImmunity &&
      (ab === 'water-absorb' || ab === 'storm-drain' || ab === 'dry-skin') &&
      moveType === 'Water'
    ) {
      return { modifier: 0, immune: true, labelIt: 'Immune (Abilità Acqua)' };
    }
    if (ab === 'sap-sipper' && moveType === 'Grass') {
      return { modifier: 0, immune: true, labelIt: 'Immune (Mangiaerba)' };
    }
  }

  if (!bypassGroundImmunity && held?.airBalloon && moveType === 'Ground') {
    return { modifier: 0, immune: true, labelIt: 'Immune (Palloncino)' };
  }

  const bypassTypeImmunityForMove =
    bypassAllImmunities ||
    (moveType === 'Ground' && bypassGroundImmunity) ||
    (moveType === 'Water' && bypassWaterImmunity);

  let total = 0;
  for (const defType of defenderTypes) {
    const entry = typeChart[defType];
    if (!entry) continue;
    if (!bypassTypeImmunityForMove && entry.immunities.includes(moveType)) {
      return {
        modifier: 0,
        immune: true,
        labelIt: 'Immune (0 danni)',
      };
    }
    const override = moveTypeOverrides?.[defType];
    if (override === 'weakness') {
      if (
        !(
          defType === 'Flying' &&
          doesWeatherRemoveFlyingWeaknesses(weather, weatherContext)
        )
      ) {
        total += 1;
      }
      continue;
    }
    if (override === 'resistance') {
      total -= 1;
      continue;
    }
    if (override === 'neutral') {
      continue;
    }
    if (
      entry.weaknesses.includes(moveType) &&
      !(
        defType === 'Flying' &&
        doesWeatherRemoveFlyingWeaknesses(weather, weatherContext)
      )
    ) {
      total += 1;
    }
    if (entry.resistances.includes(moveType)) {
      total -= 1;
    }
  }

  const clamped = Math.max(-2, Math.min(2, total)) as -2 | -1 | 0 | 1 | 2;
  const labelMap: Record<-2 | -1 | 0 | 1 | 2, string> = {
    2: 'Estremamente Efficace (+2)',
    1: 'Super Efficace (+1)',
    0: 'Neutrale',
    [-1]: 'Non Molto Efficace (-1)',
    [-2]: 'Quasi Inefficace (-2)',
  };

  return {
    modifier: clamped,
    immune: false,
    labelIt: labelMap[clamped],
  };
}

const ATTRIBUTE_LABELS_IT: Record<AttributeOrTraitKey, string> = {
  strength: 'Forza',
  dexterity: 'Destrezza',
  vitality: 'Vitalità',
  special: 'Speciale',
  insight: 'Percezione',
  tough: 'Grinta',
  cool: 'Classe',
  beauty: 'Bellezza',
  cute: 'Grazia',
  clever: 'Acume',
  will: 'Volontà',
};

const SKILL_LABELS_IT: Record<SkillKey, string> = {
  brawl: 'Rissa',
  channel: 'Incanalare',
  clash: 'Contrasto',
  evasion: 'Evasione',
  alert: 'Allerta',
  athletic: 'Atletica',
  nature: 'Natura',
  stealth: 'Furtività',
  charm: 'Fascino',
  etiquette: 'Etichetta',
  intimidate: 'Intimidire',
  perform: 'Esibire',
  throw: 'Lancio',
  weapons: 'Armi',
  medicine: 'Medicina',
  science: 'Scienza',
  lore: 'Storia',
  crafts: 'Artigianato',
  empathy: 'Empatia',
};

const PHYSICAL_KEYS: readonly string[] = [
  'strength',
  'dexterity',
  'vitality',
  'special',
  'insight',
];

const SOCIAL_KEYS: readonly string[] = [
  'tough',
  'cool',
  'beauty',
  'cute',
  'clever',
];

function isPinchAbilityActive(
  pokemon: PokemonInstance,
  species: PokemonSpecies,
  moveType: PokemonType,
  fieldContext?: AbilityFieldContext,
): boolean {
  const maxHp = calculateDerivedStats(pokemon, species, 'videogame').maxHp;

  if (pokemon.currentHp > Math.floor(maxHp / 2)) return false;

  const ab = getEffectiveAbilityId(pokemon, fieldContext);
  return (
    (ab === 'overgrow' && moveType === 'Grass') ||
    (ab === 'blaze' && moveType === 'Fire') ||
    (ab === 'torrent' && moveType === 'Water') ||
    ((ab === 'swarm' || ab === 'aiutinsetto') && moveType === 'Bug')
  );
}

function isTypeImmuneToPainByAbility(
  pokemon: PokemonInstance,
  moveType: PokemonType,
  fieldContext?: AbilityFieldContext,
): boolean {
  const ab = getEffectiveAbilityId(pokemon, fieldContext);
  return (
    (ab === 'overgrow' && moveType === 'Grass') ||
    (ab === 'blaze' && moveType === 'Fire') ||
    (ab === 'torrent' && moveType === 'Water') ||
    ((ab === 'swarm' || ab === 'aiutinsetto') && moveType === 'Bug')
  );
}

function getAttributeScore(
  pokemon: PokemonInstance,
  species: PokemonSpecies,
  attr: AttributeOrTraitKey,
  defenseMode: DefenseRuleMode,
  modifiers?: StatModifiers,
  weather?: WeatherId,
  terrain?: TerrainId,
  activeTransform?: ActiveTransformation,
  extra?: {
    envChallenge?: EnvChallengeId;
    itemsMap?: Record<string, ItemData>;
    masterOverride?: boolean;
    fieldContext?: AbilityFieldContext;
    activePokemon?: readonly (PokemonInstance | null | undefined)[];
  },
): number {
  const resolved = resolvePokemonFieldContext({
    subject: pokemon,
    activePokemon: extra?.activePokemon,
    weather,
    itemsMap: extra?.itemsMap,
    masterOverride: extra?.masterOverride,
    fieldContext: extra?.fieldContext,
  });
  const effectiveWeather = resolved.effectiveWeather;
  if (attr === 'will') {
    return calculateDerivedStats(pokemon, species, defenseMode, modifiers, {
      weather: effectiveWeather,
      terrain,
      activeTransform,
      fieldContext: resolved.fieldContext,
      activePokemon: extra?.activePokemon,
      itemsMap: extra?.itemsMap,
      masterOverride: extra?.masterOverride,
    }).maxWill;
  }
  if (PHYSICAL_KEYS.includes(attr)) {
    let val = getEffectivePhysicalAttribute(
      pokemon,
      attr as PhysicalAttributeKey,
      modifiers,
      {
        weather: effectiveWeather,
        terrain,
        activeTransform,
        speciesId: species.id,
        fieldContext: resolved.fieldContext,
        activePokemon: extra?.activePokemon,
        itemsMap: extra?.itemsMap,
        masterOverride: extra?.masterOverride,
      },
    );
    const ab = getEffectiveAbilityId(pokemon, resolved.fieldContext);
    if (
      isSunnyWeather(effectiveWeather) &&
      attr === 'special' &&
      ab === 'solar-power'
    ) {
      const statCap = resolveCombatStatCap({
        rank: pokemon.rank,
        transform: activeTransform,
        speciesId: species.id,
      });
      val = clampCombatStat(val + 2, statCap);
    }
    if (attr === 'dexterity' && extra?.envChallenge === 'mud') {
      const baseTypes: PokemonType[] =
        activeTransform?.kind === 'terastallize' && activeTransform.teraType
          ? [activeTransform.teraType]
          : species.types;
      const mudPenalty = getEnvChallengeDexterityPenalty(
        extra.envChallenge,
        baseTypes,
        {
          pokemon,
          itemsMap: extra.itemsMap,
          masterOverride: extra.masterOverride,
        },
      );
      if (mudPenalty > 0) {
        val = Math.max(0, val - mudPenalty);
      }
    }
    return val;
  }
  const baseSocial = pokemon.socialAttributes[attr as SocialAttributeKey] ?? 0;
  return baseSocial + getTrainingWeightsStatBonus(pokemon, attr);
}

export interface AccuracyInput {
  attacker: PokemonInstance;
  attackerSpecies: PokemonSpecies;
  move: MoveData;
  defender?: PokemonInstance;
  actionNumber: number;
  defenseMode: DefenseRuleMode;
  attackerModifiers?: StatModifiers;
  ignorePainWithWill?: boolean;
  ignoredPainSuccesses?: number;
  extraDice?: number;
  hitIndex?: number;
  preferredAttribute?: AttributeOrTraitKey;
  preferredSkill?: SkillKey;
  weather?: WeatherId;
  terrain?: TerrainId;
  envChallenge?: EnvChallengeId;
  attackerTransform?: ActiveTransformation;
  defenderTransform?: ActiveTransformation;
  itemsMap?: Record<string, ItemData>;
  masterOverride?: boolean;
  activePokemon?: readonly (PokemonInstance | null | undefined)[];
  fieldContext?: AbilityFieldContext;
}

export interface AccuracyBreakdown {
  attributeKey: AttributeOrTraitKey;
  attributeValue: number;
  skillKey: SkillKey;
  skillValue: number;
  masterSkillBonus: number;
  extraDice: number;
  dicePool: number;
  requiredSuccesses: number;
  removedSuccesses: number;
  lowAccuracyPenalty: number;
  zoomLensReduction?: number;
  brightPowderPenalty?: number;
  tangledFeetPenalty: number;
  painPenalty: number;
  confusionPenalty: number;
  cursedPenalty?: number;
  accuracyDebuffPenalty: number;
  critThreshold: number;
  blockedByGoodAsGold?: boolean;
  blockedByExtremeWeather?: boolean;
  blockedReasonIt?: string;
  notes?: string[];
  formulaText: string;
}

export interface AccuracyRollResult {
  breakdown: AccuracyBreakdown;
  diceRoll: DiceRollResult;
  netSuccesses: number;
  hit: boolean;
  isCriticalHit: boolean;
  isCriticalFailure: boolean;
  confusionSelfDamage: number;
  summaryText: string;
}

export function calculateAccuracyPool(input: AccuracyInput): AccuracyBreakdown {
  const {
    attacker,
    attackerSpecies,
    move,
    defender,
    actionNumber,
    defenseMode,
    attackerModifiers,
    ignorePainWithWill,
    ignoredPainSuccesses = 0,
    extraDice = 0,
    preferredAttribute,
    preferredSkill,
    weather,
    terrain,
    envChallenge = 'none',
    attackerTransform,
    defenderTransform,
  } = input;

  const allActive =
    input.activePokemon ?? [attacker, ...(defender ? [defender] : [])];
  const attackerResolved = resolvePokemonFieldContext({
    subject: attacker,
    activePokemon: allActive,
    weather,
    itemsMap: input.itemsMap,
    masterOverride: input.masterOverride,
    fieldContext: input.fieldContext,
  });
  const defenderResolved = defender
    ? resolvePokemonFieldContext({
        subject: defender,
        activePokemon: allActive,
        weather,
        itemsMap: input.itemsMap,
        masterOverride: input.masterOverride,
      })
    : undefined;
  const attackerFieldCtx = attackerResolved.fieldContext;
  const weatherCtxForAttacker: WeatherFieldContext =
    attackerResolved.weatherContext;
  const effectiveWeatherForAttacker = attackerResolved.effectiveWeather;
  const attrExtra = {
    envChallenge,
    itemsMap: input.itemsMap,
    masterOverride: input.masterOverride,
    fieldContext: attackerFieldCtx,
    activePokemon: allActive,
  };

  const attrCandidates = move.accuracyAttributes ?? [];
  let chosenAttr: AttributeOrTraitKey | undefined = attrCandidates[0];
  if (preferredAttribute && attrCandidates.includes(preferredAttribute)) {
    chosenAttr = preferredAttribute;
  } else {
    let bestScore = -1;
    for (const candidate of attrCandidates) {
      const score = getAttributeScore(
        attacker,
        attackerSpecies,
        candidate,
        defenseMode,
        attackerModifiers,
        effectiveWeatherForAttacker,
        terrain,
        attackerTransform,
        attrExtra,
      );
      if (score > bestScore) {
        bestScore = score;
        chosenAttr = candidate;
      }
    }
  }

  const rawAttributeValue = chosenAttr
    ? (getAttributeScore(
        attacker,
        attackerSpecies,
        chosenAttr,
        defenseMode,
        attackerModifiers,
        effectiveWeatherForAttacker,
        terrain,
        attackerTransform,
        attrExtra,
      ) ?? 0)
    : 0;
  const isMissingSocialMode = move.accuracyMode === 'missing_social';
  const MISSING_SOCIAL_CEILING = 5;
  const attributeValue =
    isMissingSocialMode && chosenAttr
      ? Math.max(0, MISSING_SOCIAL_CEILING - rawAttributeValue)
      : rawAttributeValue;
  const accuracyNotes: string[] = [];
  if (isMissingSocialMode && chosenAttr) {
    const attrLabel = ATTRIBUTE_LABELS_IT[chosenAttr] ?? chosenAttr;
    accuracyNotes.push(
      `Punti ${attrLabel} mancanti calcolati su tetto standard ${MISSING_SOCIAL_CEILING} (${MISSING_SOCIAL_CEILING} − ${rawAttributeValue} = ${attributeValue}; usa Mod o Override Master se il tavolo adotta un tetto diverso).`,
    );
  }

  const skillCandidates = move.accuracySkills ?? [];
  let chosenSkill: SkillKey | undefined = skillCandidates[0];
  if (preferredSkill && skillCandidates.includes(preferredSkill)) {
    chosenSkill = preferredSkill;
  } else {
    let bestSkillScore = -1;
    for (const candidate of skillCandidates) {
      const score =
        attacker.skills[candidate as keyof typeof attacker.skills] ?? 0;
      if (score > bestSkillScore) {
        bestSkillScore = score;
        chosenSkill = candidate;
      }
    }
  }

  const skillValue = chosenSkill
    ? (attacker.skills[chosenSkill as keyof typeof attacker.skills] ?? 0)
    : 0;

  const rankCfg = getRankConfig(attacker.rank);
  const masterSkillBonus = rankCfg.skillRollBonusDice;
  const accuracyPositiveBuff =
    (attackerModifiers?.accuracy ?? 0) > 0 ? attackerModifiers!.accuracy! : 0;
  const attackerAb = getEffectiveAbilityId(attacker, attackerFieldCtx);
  const defenderAb = getDefenderEffectiveAbilityForAttack(
    attacker,
    defender,
    'full-effect',
    defenderResolved?.fieldContext,
  );
  const effectiveMoveType = getEffectiveMoveType(
    move,
    effectiveWeatherForAttacker,
    terrain,
    attackerTransform,
  );
  const transformMods = resolveTransformationCombatModifiers({
    attacker,
    attackerSpecies,
    defender,
    move,
    effectiveMoveType,
    attackerTransform,
    defenderTransform,
  });
  const effectiveMoveAccuracy = resolveMoveWeatherAccuracy(
    move,
    effectiveWeatherForAttacker,
  );
  // Corebook v3.0 ITA [p. 496]: Triplo Axel — 1° colpo senza Bassa Precisione,
  // 2° colpo Bassa Precisione 1, 3° colpo Bassa Precisione 2.
  const effectiveMoveLowAccuracy =
    move.id.trim().toLowerCase() === 'triplo-axel' &&
    input.hitIndex !== undefined
      ? input.hitIndex <= 1
        ? 0
        : input.hitIndex === 2
          ? 1
          : 2
      : effectiveMoveAccuracy.lowAccuracy;
  const compoundEyesBonus =
    attackerAb === 'compound-eyes' && effectiveMoveLowAccuracy > 0
      ? 2
      : 0;
  const wideLensBonus =
    isHeldItemActive(attacker) &&
    getHeldItemEffect(attacker.heldItem)?.wideLens
      ? 2
      : 0;
  const envSkillBonus = chosenSkill
    ? getEnvChallengeSkillBonus(envChallenge, chosenSkill)
    : 0;
  const totalExtra =
    extraDice +
    accuracyPositiveBuff +
    compoundEyesBonus +
    wideLensBonus +
    envSkillBonus +
    transformMods.accuracyBonusDice;

  const dicePool = Math.max(
    0,
    attributeValue + skillValue + masterSkillBonus + totalExtra,
  );
  const requiredSuccesses = Math.min(5, Math.max(1, actionNumber));

  const derived = calculateDerivedStats(
    attacker,
    attackerSpecies,
    defenseMode,
    attackerModifiers,
    {
      weather: effectiveWeatherForAttacker,
      terrain,
      activeTransform: attackerTransform,
      fieldContext: attackerFieldCtx,
      activePokemon: allActive,
      itemsMap: input.itemsMap,
      masterOverride: input.masterOverride,
    },
  );

  const isKeenEye = attackerAb === 'keen-eye';
  const rawLowAccuracyPenalty = isKeenEye ? 0 : effectiveMoveLowAccuracy;
  const envLowAccuracyPenalty = getEnvChallengeLowAccuracyPenalty(
    envChallenge,
    { masterOverride: input.masterOverride, moveTarget: move.target },
  );
  const heldAccMod = getHeldItemAccuracyModifier({
    attacker,
    defender,
    lowAccuracy: rawLowAccuracyPenalty,
    itemsMap: input.itemsMap,
  });
  const zoomLensReduction = heldAccMod.lowAccuracyReduction;
  const lowAccuracyPenalty =
    Math.max(0, rawLowAccuracyPenalty - zoomLensReduction) +
    envLowAccuracyPenalty;
  const brightPowderPenalty = isKeenEye ? 0 : heldAccMod.foeAccuracyPenalty;
  const hustlePenalty =
    !isKeenEye && attackerAb === 'hustle' && move.category === 'Physical'
      ? 1
      : 0;
  const tangledFeetPenalty =
    !isKeenEye &&
    defender &&
    defenderAb === 'tangled-feet' &&
    defender.statuses.some((s) => s.id === 'confusion')
      ? 2
      : 0;

  const painIgnored =
    Boolean(ignorePainWithWill) ||
    chosenAttr === 'vitality' ||
    chosenAttr === 'will' ||
    isTypeImmuneToPainByAbility(attacker, effectiveMoveType, attackerFieldCtx);

  const painPenalty = painIgnored
    ? 0
    : Math.max(0, derived.pain.penalty - Math.max(0, ignoredPainSuccesses));
  const confusionPenalty = getConfusionPenaltyIfActive(attacker);
  const cursedPenalty = attacker.isCursed ? 1 : 0;
  const accuracyDebuffPenalty = isKeenEye
    ? 0
    : Math.max(0, -(attackerModifiers?.accuracy ?? 0));

  const removedSuccesses =
    lowAccuracyPenalty +
    brightPowderPenalty +
    hustlePenalty +
    tangledFeetPenalty +
    painPenalty +
    confusionPenalty +
    cursedPenalty +
    accuracyDebuffPenalty;

  const moveImmunityBypassForAccuracy = getMoveImmunityBypass(move);
  const extremeWeatherBlock = checkExtremeWeatherMoveBlock(
    weather,
    effectiveMoveType,
    weatherCtxForAttacker,
  );
  const blockedByExtremeWeather =
    !moveImmunityBypassForAccuracy?.ignoreWeatherBlocks &&
    extremeWeatherBlock.blocked;

  const blockedByGoodAsGold = Boolean(
    defender &&
      move.category === 'Support' &&
      move.target !== 'self' &&
      move.target !== 'battlefield' &&
      defenderAb === 'corpo-aureo',
  );
  const blockedReasonIt = blockedByExtremeWeather
    ? extremeWeatherBlock.blockedReason
    : blockedByGoodAsGold
      ? `Corpo Aureo (${defender!.nickname}): blocca la mossa di Supporto ${move.nameIt}!`
      : undefined;

  const attackerHeldForCrit =
    isHeldItemActive(attacker) && !attacker.itemConsumedInBattle
      ? getHeldItemEffect(attacker.heldItem, input.itemsMap)
      : undefined;
  const speciesCritBonus = getSpeciesSpecificHeldItemBonuses(
    attacker,
    input.itemsMap,
    move.category,
  ).highCritical;
  const genericHeldHighCrit = Boolean(
    attackerHeldForCrit?.highCritical &&
      !attackerHeldForCrit.speciesRestrictedTo?.length,
  );
  const hasHighCritical = Boolean(
    move.highCritical || speciesCritBonus || genericHeldHighCrit,
  );
  const superLuckReduction = attackerAb === 'super-luck' ? 1 : 0;
  const critThreshold = Math.max(
    requiredSuccesses + 1,
    requiredSuccesses + (hasHighCritical ? 2 : 3) - superLuckReduction,
  );

  const parts: string[] = [
    chosenAttr
      ? `${attributeValue} ${ATTRIBUTE_LABELS_IT[chosenAttr] ?? chosenAttr}${isMissingSocialMode ? ' mancanti' : ''}`
      : '0 Nessun Attributo',
    chosenSkill
      ? `${skillValue} ${SKILL_LABELS_IT[chosenSkill] ?? chosenSkill}`
      : '0 Nessuna Abilità',
  ];
  if (masterSkillBonus > 0) parts.push(`+${masterSkillBonus} Rango`);
  if (totalExtra !== 0) {
    parts.push(`${totalExtra > 0 ? '+' : ''}${totalExtra} Mod`);
  }

  let formulaText = `${parts.join(' + ')} = ${dicePool} d6 (Richiesti: ${requiredSuccesses})`;
  if (accuracyNotes.length > 0) {
    formulaText += ` [Nota: ${accuracyNotes.join(' ')}]`;
  }
  if (removedSuccesses > 0) {
    const extraTags: string[] = [];
    if (cursedPenalty > 0) extraTags.push('−1 Maledizione');
    if (brightPowderPenalty > 0) extraTags.push(`−${brightPowderPenalty} Luminpolvere`);
    if (envLowAccuracyPenalty > 0) extraTags.push(`−${envLowAccuracyPenalty} Nebbia/Oscurità`);
    formulaText += ` [−${removedSuccesses} succ. penalità${
      extraTags.length > 0 ? `, incl. ${extraTags.join(', ')}` : ''
    }]`;
  }
  if (zoomLensReduction > 0) {
    formulaText += ` [Zoomlente: −${zoomLensReduction} Bassa Prec.]`;
  }
  if (blockedByExtremeWeather) {
    formulaText += ` [Bloccata da ${WEATHER_LABELS_IT[weather ?? 'none']}]`;
  } else if (blockedByGoodAsGold) {
    formulaText += ' [Bloccata da Corpo Aureo]';
  }

  return {
    attributeKey: chosenAttr ?? 'dexterity',
    attributeValue,
    skillKey: chosenSkill ?? 'brawl',
    skillValue,
    masterSkillBonus,
    extraDice: totalExtra,
    dicePool,
    requiredSuccesses,
    removedSuccesses,
    lowAccuracyPenalty,
    ...(zoomLensReduction > 0 ? { zoomLensReduction } : {}),
    ...(brightPowderPenalty > 0 ? { brightPowderPenalty } : {}),
    tangledFeetPenalty,
    painPenalty,
    confusionPenalty,
    cursedPenalty,
    accuracyDebuffPenalty,
    critThreshold,
    ...(blockedByExtremeWeather
      ? { blockedByExtremeWeather: true, blockedReasonIt }
      : {}),
    ...(blockedByGoodAsGold
      ? { blockedByGoodAsGold: true, blockedReasonIt }
      : {}),
    ...(accuracyNotes.length > 0 ? { notes: accuracyNotes } : {}),
    formulaText,
  };
}

export function rollAccuracy(
  input: AccuracyInput,
  rng: () => number = Math.random,
): AccuracyRollResult {
  const breakdown = calculateAccuracyPool(input);
  if (breakdown.blockedByExtremeWeather || breakdown.blockedByGoodAsGold) {
    return {
      breakdown,
      diceRoll: { dice: [], successes: 0, diceCount: 0 },
      netSuccesses: 0,
      hit: false,
      isCriticalHit: false,
      isCriticalFailure: false,
      confusionSelfDamage: 0,
      summaryText:
        breakdown.blockedReasonIt ??
        (breakdown.blockedByExtremeWeather
          ? 'Mossa bloccata dal Meteo Estremo!'
          : 'Mossa di Supporto bloccata da Corpo Aureo!'),
    };
  }
  const diceRoll = rollDicePool(breakdown.dicePool, rng);
  const netSuccesses = Math.max(
    0,
    diceRoll.successes - breakdown.removedSuccesses,
  );
  const hit = netSuccesses >= breakdown.requiredSuccesses;
  const isCriticalHit = hit && netSuccesses >= breakdown.critThreshold;
  const isCriticalFailure =
    netSuccesses <= breakdown.requiredSuccesses - 3;
  // Corebook v3.0 ITA [p. 88, 91]: Se un'azione confusa fallisce, il bersaglio subisce 1 Danno.
  const confusionSelfDamage =
    breakdown.confusionPenalty > 0 && !hit ? 1 : 0;

  const outcomeTag = isCriticalHit
    ? 'CRITICO!'
    : hit
      ? 'Colpisce!'
      : isCriticalFailure
        ? 'Fallimento Critico!'
        : 'Mancato';

  const summaryText = `${breakdown.formulaText} → ${diceRoll.successes} succ.${
    breakdown.removedSuccesses > 0
      ? ` − ${breakdown.removedSuccesses} = ${netSuccesses} netti`
      : ''
  } → ${outcomeTag}${
    confusionSelfDamage > 0 ? ' (Confusione: subisce 1 Danno!)' : ''
  }`;

  return {
    breakdown,
    diceRoll,
    netSuccesses,
    hit,
    isCriticalHit,
    isCriticalFailure,
    confusionSelfDamage,
    summaryText,
  };
}

export interface ReactionResult {
  allowed: boolean;
  blockedReason?: string;
  warningIt?: string;
  reactionType: 'evasion' | 'clash';
  dicePool: number;
  diceRoll: DiceRollResult;
  removedSuccesses: number;
  netSuccesses: number;
  neededSuccesses: number;
  succeeded: boolean;
  clashDamageToDefender: number;
  clashDamageToAttacker: number;
  summaryText: string;
}

export function resolveReaction(
  reactionType: 'evasion' | 'clash',
  defender: PokemonInstance,
  defenderSpecies: PokemonSpecies,
  attackerSpecies: PokemonSpecies,
  attackerNetSuccesses: number,
  incomingMove: MoveData,
  defenseMode: DefenseRuleMode,
  typeChart: TypeChart,
  options?: {
    clashMove?: MoveData;
    defenderModifiers?: StatModifiers;
    ignorePainWithWill?: boolean;
    ignoredPainSuccesses?: number;
    attacker?: PokemonInstance;
    weather?: WeatherId;
    terrain?: TerrainId;
    envChallenge?: EnvChallengeId;
    tailwindActive?: boolean;
    defenderTailwindActive?: boolean;
    attackerTransform?: ActiveTransformation;
    defenderTransform?: ActiveTransformation;
    itemsMap?: Record<string, ItemData>;
    isReactionMove?: boolean;
    isDelayedReactionMove?: boolean;
    isZMove?: boolean;
    clashUsesZMove?: boolean;
    masterOverride?: boolean;
    activePokemon?: readonly (PokemonInstance | null | undefined)[];
    fieldContext?: AbilityFieldContext;
    battleContext?: BattleResolutionContext;
  },
  rng: () => number = Math.random,
): ReactionResult {
  const primaryAccAttr = incomingMove.accuracyAttributes[0];
  const usesSocial =
    primaryAccAttr !== undefined && SOCIAL_KEYS.includes(primaryAccAttr);

  // Corebook v3.0 ITA [p. 616]: I Pokémon Dynamax/Gigamax non possono usare Schivata o Contrasto (salvo Override Master)
  const maxReactionImmunity = checkMaxImmunity(
    options?.defenderTransform,
    reactionType,
    {
      masterOverride: options?.masterOverride,
      targetName: defender.nickname,
    },
  );
  const blockedReaction = (
    blockedReason: string | undefined,
    summaryText: string = blockedReason ?? '',
  ): ReactionResult => ({
    allowed: false,
    blockedReason,
    reactionType,
    dicePool: 0,
    diceRoll: { dice: [], successes: 0, diceCount: 0 },
    removedSuccesses: 0,
    netSuccesses: 0,
    neededSuccesses: attackerNetSuccesses,
    succeeded: false,
    clashDamageToDefender: 0,
    clashDamageToAttacker: 0,
    summaryText,
  });

  if (maxReactionImmunity.blocked) {
    const blockedReason =
      maxReactionImmunity.reasonIt ??
      `${defender.nickname} in forma Max non può usare ${reactionType === 'evasion' ? 'Schivata' : 'Contrasto'}.`;
    return blockedReaction(blockedReason);
  }
  const maxReactionWarningIt = maxReactionImmunity.overriddenByMaster
    ? maxReactionImmunity.warningIt
    : undefined;

  // Corebook v3.0 ITA [p. 617]: Le Mosse Max (Dynamax/Gigamax) non possono essere Contrastate (salvo Override Master)
  let incomingMaxClashWarningIt: string | undefined;
  if (
    reactionType === 'clash' &&
    isMaxTransformation(options?.attackerTransform)
  ) {
    const maxMoveName = mapMoveToDynamaxMove(
      incomingMove,
      options?.attackerTransform?.kind === 'gigamax',
    ).dynamaxNameIt;
    if (!options?.masterOverride) {
      return blockedReaction(
        `Una Mossa Max (${maxMoveName}) non può essere Contrastata [p. 617] (Override Master disponibile).`,
        'Contrasto non consentito (Mossa Max).',
      );
    }
    incomingMaxClashWarningIt = `⚠️ Override Master: Contrasto contro la Mossa Max ${maxMoveName} consentito a discrezione del Narratore [p. 617].`;
  }

  // Corebook v3.0 ITA [p. 626]: Una Mossa Z non può essere Schivata né Contrastata, e non può essere usata per Contrastare (salvo Override Master)
  const zMoveWarnings: string[] = [];
  if (options?.isZMove) {
    if (!options.masterOverride) {
      return blockedReaction(
        'Una Mossa Z non può essere Schivata né Contrastata [p. 626].',
        reactionType === 'evasion'
          ? 'Schivata non consentita (Mossa Z).'
          : 'Contrasto non consentito (Mossa Z).',
      );
    }
    zMoveWarnings.push(
      `⚠️ Override Master: ${reactionType === 'evasion' ? 'Schivata' : 'Contrasto'} contro una Mossa Z consentita a discrezione del Narratore [p. 626].`,
    );
  }
  if (reactionType === 'clash' && options?.clashUsesZMove) {
    if (!options.masterOverride) {
      return blockedReaction(
        'Non puoi usare una Mossa Z per Contrastare [p. 626].',
        'Contrasto non consentito (Mossa Z).',
      );
    }
    zMoveWarnings.push(
      '⚠️ Override Master: Contrasto con Mossa Z consentito a discrezione del Narratore [p. 626].',
    );
  }
  // Corebook v3.0 ITA [p. 89, p. 91]: Un Pokémon che sta Tentennando non può usare Reazioni (Schivata / Contrasto), salvo Override Master
  let flinchReactionWarningIt: string | undefined;
  if (defender.flinched) {
    const actionLabel = reactionType === 'evasion' ? 'Schivata' : 'Contrasto';
    if (!options?.masterOverride) {
      return blockedReaction(
        `${defender.nickname} sta tentennando e non può usare ${actionLabel} finché il Tentennamento è attivo [p. 89, p. 91] (Override Master disponibile).`,
      );
    }
    flinchReactionWarningIt = `⚠️ Override Master: ${defender.nickname} usa ${actionLabel} nonostante Tentennamento [p. 89, p. 91].`;
  }

  const combinedReactionWarningIt = [
    ...(maxReactionWarningIt ? [maxReactionWarningIt] : []),
    ...(incomingMaxClashWarningIt ? [incomingMaxClashWarningIt] : []),
    ...zMoveWarnings,
    ...(flinchReactionWarningIt ? [flinchReactionWarningIt] : []),
  ].join(' ');

  // Corebook v3.0 ITA [p. 87]: Vulnerabilità impedisce al bersaglio di usare Reazioni (Schivata / Contrasto), salvo Override Master
  if (!options?.masterOverride && defender.outOfRange) {
    const oorCheck = checkOutOfRangeIntangibility(defender, incomingMove, {
      attacker: options?.attacker,
    });
    if (oorCheck.isVulnerableHit) {
      const actionLabel = reactionType === 'evasion' ? 'Schivata' : 'Contrasto';
      return blockedReaction(
        `${defender.nickname} è Vulnerabile (${incomingMove.nameIt} contro ${defender.outOfRange.moveNameIt}): ${actionLabel} bloccata da Vulnerabilità.`,
      );
    }
  }

  const reactionBattleCtx =
    options?.battleContext ??
    createBattleResolutionContext({
      activePokemon: options?.activePokemon,
      fallbackActivePokemon: [
        defender,
        ...(options?.attacker ? [options.attacker] : []),
      ],
      fieldContext: options?.fieldContext,
      itemsMap: options?.itemsMap,
      weather: options?.weather,
      terrain: options?.terrain,
      envChallenge: options?.envChallenge,
      attackerTransform: options?.attackerTransform,
      defenderTransform: options?.defenderTransform,
      masterOverride: options?.masterOverride,
    });
  const defenderReactionResolved = reactionBattleCtx.resolveSubject(
    defender,
    options?.fieldContext ?? reactionBattleCtx.baseFieldContext,
  );
  const attackerReactionResolved = options?.attacker
    ? reactionBattleCtx.resolveSubject(options.attacker)
    : undefined;

  // Corebook v3.0 ITA [p. 523]: Campo Psichico impedisce ai Pokémon a terra di usare Mosse di Reazione / Reazione Ritardata
  const psychicBlock = checkPsychicTerrainReactionBlock(
    options?.terrain ?? reactionBattleCtx.terrain,
    defender,
    defenderSpecies,
    incomingMove,
    {
      clashMove: reactionType === 'clash' ? options?.clashMove : undefined,
      defenderTransform:
        options?.defenderTransform ??
        reactionBattleCtx.defenderTransform ??
        undefined,
      itemsMap: reactionBattleCtx.itemsMap,
      fieldContext: defenderReactionResolved.fieldContext,
      isReactionMove: options?.isReactionMove,
      isDelayedReactionMove: options?.isDelayedReactionMove,
      masterOverride: reactionBattleCtx.masterOverride,
    },
  );
  if (psychicBlock.blocked) {
    return blockedReaction(
      psychicBlock.blockedReason,
      psychicBlock.blockedReason ?? 'Reazione bloccata da Campo Psichico.',
    );
  }

  // Corebook v3.0 ITA [p. 95]: Fiori Incantevoli blocca la Schivata (salvo Override Master)
  const envBlock = checkEnvChallengeReactionBlock(
    options?.envChallenge,
    reactionType,
    { masterOverride: options?.masterOverride },
  );
  if (envBlock.blocked) {
    return blockedReaction(
      envBlock.blockedReason,
      envBlock.blockedReason ?? 'Reazione bloccata dalla Sfida Ambientale.',
    );
  }

  let weatherNeverMissWarningIt: string | undefined;
  const incomingWeatherForAccuracy =
    attackerReactionResolved?.effectiveWeather ??
    defenderReactionResolved.effectiveWeather;
  const incomingMoveAccuracy = resolveMoveWeatherAccuracy(
    incomingMove,
    incomingWeatherForAccuracy,
  );

  if (reactionType === 'evasion') {
    if (incomingMoveAccuracy.neverMiss) {
      if (incomingMoveAccuracy.neverMissFromWeather && options?.masterOverride) {
        weatherNeverMissWarningIt = `⚠️ Override Master: ${defender.nickname} usa Schivata nonostante ${incomingMove.nameIt} sia Inevitabile con questo Meteo [p. 493].`;
      } else if (incomingMoveAccuracy.neverMissFromWeather) {
        return blockedReaction(
          `${incomingMove.nameIt} è Inevitabile con questo Meteo (Non Sbaglia Mai): non può essere Schivata.`,
          'Schivata non consentita (Mossa Inevitabile per Meteo).',
        );
      } else {
        return blockedReaction(
          'Questa mossa è Inevitabile (Non Sbaglia Mai): non può essere Schivata.',
          'Schivata non consentita (Mossa Inevitabile).',
        );
      }
    }
    if (incomingMove.target === 'battlefield' || usesSocial) {
      return blockedReaction(
        'Le mosse Sociali o di Campo non possono essere Schivate.',
        'Schivata non consentita.',
      );
    }
  } else {
    if (
      incomingMove.category === 'Support' ||
      incomingMove.target === 'battlefield' ||
      usesSocial
    ) {
      return blockedReaction(
        'Mosse di Supporto, Sociali o di Campo non possono essere Contrastate.',
        'Contrasto non consentito.',
      );
    }

    if (!options?.masterOverride) {
      // Corebook v3.0 ITA [p. 74]: le mosse a danno fisso o che ignorano le Difese non possono essere Contrastate
      const specialIncomingFormula = resolveSpecialDamageFormula({
        move: incomingMove,
        attacker: options?.attacker ?? defender,
        defender,
        defenderSpecies,
        defenseMode,
      });
      if (
        specialIncomingFormula &&
        (specialIncomingFormula.fixedDamage !== undefined ||
          specialIncomingFormula.ignoreDefenses)
      ) {
        return blockedReaction(
          'Le mosse a danno fisso o che ignorano le Difese non possono essere Contrastate.',
          'Contrasto non consentito (mossa a danno fisso o che ignora le Difese).',
        );
      }

      // Corebook v3.0 ITA [p. 74]: per Contrastare serve una mossa Fisica o Speciale, non di Supporto
      if (options?.clashMove?.category === 'Support') {
        return blockedReaction(
          'Non puoi Contrastare usando una mossa di Supporto: scegli una mossa Fisica o Speciale.',
          'Contrasto non consentito (mossa di Supporto).',
        );
      }

      // Corebook v3.0 ITA [p. 74]: una mossa ad Area può essere Contrastata solo con una mossa ad Area
      if (
        incomingMove.target === 'area' &&
        options?.clashMove?.target !== 'area'
      ) {
        return blockedReaction(
          'Una mossa ad Area può essere Contrastata solo con un’altra mossa ad Area.',
          'Contrasto non consentito (richiesta una mossa ad Area).',
        );
      }
    }
  }

  const effectiveReactionWeather = defenderReactionResolved.effectiveWeather;
  const statContext = {
    weather: effectiveReactionWeather,
    terrain: options?.terrain ?? reactionBattleCtx.terrain,
    tailwindActive: options?.defenderTailwindActive ?? options?.tailwindActive,
    activeTransform:
      options?.defenderTransform ??
      reactionBattleCtx.defenderTransform ??
      undefined,
    speciesId: defenderSpecies.id,
    fieldContext: defenderReactionResolved.fieldContext,
    activePokemon: reactionBattleCtx.activePokemon,
    itemsMap: reactionBattleCtx.itemsMap,
    masterOverride: reactionBattleCtx.masterOverride,
  };
  const derived = calculateDerivedStats(
    defender,
    defenderSpecies,
    defenseMode,
    options?.defenderModifiers,
    statContext,
  );
  const rankCfg = getRankConfig(defender.rank);
  const clashMove = options?.clashMove;

  const reactionBaseTypes: PokemonType[] =
    options?.defenderTransform?.kind === 'terastallize' &&
    options.defenderTransform.teraType
      ? [options.defenderTransform.teraType]
      : defenderSpecies.types;
  const mudDexPenalty = getEnvChallengeDexterityPenalty(
    options?.envChallenge,
    reactionBaseTypes,
    {
      pokemon: defender,
      itemsMap: options?.itemsMap,
      masterOverride: options?.masterOverride,
    },
  );
  const effectiveEvasionDex = Math.max(
    0,
    derived.effectiveDexterity - mudDexPenalty,
  );
  let dicePool = Math.max(0, derived.evasionPool - mudDexPenalty);
  let label = `${effectiveEvasionDex} Destrezza + ${defender.skills.evasion ?? 0} Evasione${
    mudDexPenalty > 0 ? ' (−1 Fango)' : ''
  }`;

  if (reactionType === 'clash') {
    const isSpecial = clashMove?.category === 'Special';
    const clashAttrKey: PhysicalAttributeKey = isSpecial
      ? 'special'
      : 'strength';
    let attrVal = getEffectivePhysicalAttribute(
      defender,
      clashAttrKey,
      options?.defenderModifiers,
      statContext,
    );
    if (
      isSpecial &&
      isSunnyWeather(effectiveReactionWeather) &&
      getEffectiveAbilityId(defender, defenderReactionResolved.fieldContext) ===
        'solar-power'
    ) {
      const defenderStatCap = resolveCombatStatCap({
        rank: defender.rank,
        transform: options?.defenderTransform,
        speciesId: defenderSpecies.id,
      });
      attrVal = clampCombatStat(attrVal + 2, defenderStatCap);
    }
    const skillVal = defender.skills.clash ?? 0;
    dicePool = attrVal + skillVal + rankCfg.skillRollBonusDice;
    label = `${attrVal} ${isSpecial ? 'Speciale' : 'Forza'} + ${skillVal} Contrasto`;
  }

  if (rankCfg.skillRollBonusDice > 0) {
    label += ` +${rankCfg.skillRollBonusDice} Rango`;
  }

  const painPenalty = options?.ignorePainWithWill
    ? 0
    : Math.max(
        0,
        derived.pain.penalty - Math.max(0, options?.ignoredPainSuccesses ?? 0),
      );
  const confusionPenalty = getConfusionPenaltyIfActive(defender);
  const cursedPenalty = defender.isCursed ? 1 : 0;
  const removedSuccesses = painPenalty + confusionPenalty + cursedPenalty;

  const diceRoll = rollDicePool(dicePool, rng);
  const netSuccesses = Math.max(0, diceRoll.successes - removedSuccesses);
  const succeeded = netSuccesses >= attackerNetSuccesses;

  let clashDamageToDefender = 0;
  let clashDamageToAttacker = 0;

  if (reactionType === 'clash' && succeeded) {
    const baseDefenderTypes: PokemonType[] =
      options?.defenderTransform?.kind === 'terastallize' &&
      options.defenderTransform.teraType
        ? [options.defenderTransform.teraType]
        : defenderSpecies.types;
    const effectiveDefenderTypes = getEffectiveTypesWithEnvironment(
      baseDefenderTypes,
      options?.envChallenge,
    );
    const baseAttackerTypes: PokemonType[] =
      options?.attackerTransform?.kind === 'terastallize' &&
      options.attackerTransform.teraType
        ? [options.attackerTransform.teraType]
        : attackerSpecies.types;
    const effectiveAttackerTypes = getEffectiveTypesWithEnvironment(
      baseAttackerTypes,
      options?.envChallenge,
    );
    const incomingEffectiveWeather =
      attackerReactionResolved?.effectiveWeather ?? effectiveReactionWeather;
    const incomingEffectiveType = getEffectiveMoveType(
      incomingMove,
      incomingEffectiveWeather,
      options?.terrain,
      options?.attackerTransform,
    );
    const effectiveDefenderAbility = getDefenderEffectiveAbilityForAttack(
      options?.attacker,
      defender,
      'damage-immunity',
      defenderReactionResolved.fieldContext,
    );
    const defenderHeldItem = isHeldItemActive(defender)
      ? defender.heldItem
      : undefined;
    const incomingEff = getTypeEffectiveness(
      incomingEffectiveType,
      effectiveDefenderTypes,
      typeChart,
      effectiveDefenderAbility || undefined,
      defenderHeldItem,
      effectiveReactionWeather,
      isDamageImmunityBypassAbility(
        options?.attacker,
        attackerReactionResolved?.fieldContext,
      ),
      defenderReactionResolved.weatherContext,
      {
        move: incomingMove,
        defenderGroundImmunityRemoved: Boolean(defender.groundImmunityRemoved),
      },
    );
    clashDamageToDefender = incomingEff.immune
      ? 0
      : Math.max(0, 1 + incomingEff.modifier);

    if (clashMove) {
      const clashEffectiveType = getEffectiveMoveType(
        clashMove,
        effectiveReactionWeather,
        options?.terrain,
        options?.defenderTransform,
      );
      const effectiveAttackerAbility = options?.attacker
        ? getDefenderEffectiveAbilityForAttack(
            defender,
            options.attacker,
            'damage-immunity',
            attackerReactionResolved?.fieldContext,
            defenderReactionResolved.fieldContext,
          )
        : '';
      const attackerHeldItem =
        options?.attacker && isHeldItemActive(options.attacker)
          ? options.attacker.heldItem
          : undefined;
      const outgoingEff = getTypeEffectiveness(
        clashEffectiveType,
        effectiveAttackerTypes,
        typeChart,
        effectiveAttackerAbility || undefined,
        attackerHeldItem,
        incomingEffectiveWeather,
        isDamageImmunityBypassAbility(
          defender,
          defenderReactionResolved.fieldContext,
        ),
        attackerReactionResolved?.weatherContext ??
          defenderReactionResolved.weatherContext,
        {
          move: clashMove,
          defenderGroundImmunityRemoved: Boolean(
            options?.attacker?.groundImmunityRemoved,
          ),
        },
      );
      clashDamageToAttacker = outgoingEff.immune
        ? 0
        : Math.max(0, 1 + outgoingEff.modifier);
    } else {
      clashDamageToAttacker = 1;
    }
  }

  const summaryText =
    reactionType === 'evasion'
      ? `Schivata (${label} = ${dicePool} d6) → ${netSuccesses} netti vs ${attackerNetSuccesses} → ${
          succeeded ? 'Schivato! (0 danni)' : 'Schivata fallita!'
        }`
      : `Contrasto (${label} = ${dicePool} d6) → ${netSuccesses} netti vs ${attackerNetSuccesses} → ${
          succeeded
            ? `Riuscito! (Difensore ${clashDamageToDefender} danni, Attaccante ${clashDamageToAttacker} danni)`
            : 'Contrasto fallito!'
        }`;

  const finalReactionWarningIt = [
    ...(combinedReactionWarningIt ? [combinedReactionWarningIt] : []),
    ...(weatherNeverMissWarningIt ? [weatherNeverMissWarningIt] : []),
  ].join(' ');

  return {
    allowed: true,
    ...(finalReactionWarningIt ? { warningIt: finalReactionWarningIt } : {}),
    reactionType,
    dicePool,
    diceRoll,
    removedSuccesses,
    netSuccesses,
    neededSuccesses: attackerNetSuccesses,
    succeeded,
    clashDamageToDefender,
    clashDamageToAttacker,
    summaryText: finalReactionWarningIt
      ? `${summaryText} (${finalReactionWarningIt})`
      : summaryText,
  };
}

/**
 * Resolves the Shield damage reduction for a defender by finding the first move
 * in `defender.knownMoveIds` with `isShield: true`, falling back to 3.
 */
export function getDefenderShieldReduction(
  defender: Pick<PokemonInstance, 'knownMoveIds'> | null | undefined,
  movesMap: Record<string, MoveData>,
): number {
  if (!defender) return 3;
  const shieldMove = defender.knownMoveIds
    .map((id) => movesMap[id])
    .find((m): m is MoveData => Boolean(m?.isShield));
  return shieldMove?.shieldReduction ?? 3;
}

export interface DamageInput {
  attacker: PokemonInstance;
  attackerSpecies: PokemonSpecies;
  defender: PokemonInstance;
  defenderSpecies: PokemonSpecies;
  move: MoveData;
  defenseMode: DefenseRuleMode;
  actionNumber?: number;
  isCriticalHit?: boolean;
  attackerModifiers?: StatModifiers;
  defenderModifiers?: StatModifiers;
  ignorePainWithWill?: boolean;
  ignoredPainSuccesses?: number;
  holdBackHalf?: boolean;
  holdBackCritical?: boolean;
  forfeitAddedEffects?: boolean;
  useSheerForce?: boolean;
  bypassInfatuationHoldBack?: boolean;
  shieldReduction?: number;
  extraDice?: number;
  weather?: WeatherId;
  terrain?: TerrainId;
  defenderScreens?: ScreenId[];
  attackerTransform?: ActiveTransformation;
  defenderTransform?: ActiveTransformation;
  useZMove?: boolean;
  defenderCover?: CoverLevel;
  envChallenge?: EnvChallengeId;
  itemsMap?: Record<string, ItemData>;
  lastDamageTaken?: LastDamageTakenRecord;
  masterOverride?: boolean;
  defenderMaxHp?: number;
  alreadyHitByRuination?: boolean;
  ignoreRuinationLimit?: boolean;
  statLoweredThisRound?: boolean;
  allyFaintedRecently?: boolean;
  defenderDamagedByAttackerThisRound?: boolean;
  assistingAlliesCount?: number;
  faintedAlliesCount?: number;
  hitIndex?: number;
  rng?: () => number;
  activePokemon?: readonly (PokemonInstance | null | undefined)[];
  fieldContext?: AbilityFieldContext;
}

export interface DamageBreakdown {
  isSupport: boolean;
  immune: boolean;
  attackStatLabel: string;
  attackStatValue: number;
  movePower: number;
  stab: number;
  criticalBonus: number;
  abilityBonus: number;
  extraDice: number;
  targetDefenseLabel: string;
  targetDefenseValue: number;
  rawPool: number;
  finalDicePool: number;
  damagePainPenalty: number;
  damageConfusionPenalty?: number;
  damageCursedPenalty?: number;
  infatuationHoldBackApplied?: boolean;
  typeEffectiveness: TypeEffectivenessResult;
  formulaText: string;
  fixedDamage?: number;
  healAttackerHp?: number;
  maxDamageCap?: number;
  warningIt?: string;
  ignoreAllImmunities?: boolean;
  isOhko?: boolean;
  blockedByWindRider?: boolean;
  blockedByGoodAsGold?: boolean;
  applyLethalDamage?: number;
  knockOffDefenderItem?: boolean;
  dynamicBonusDice?: number;
  dynamicBonusNotes?: string[];
}

export interface ChanceEffectRoll {
  descriptionIt: string;
  status?: StatusAilmentId | 'flinch';
  statChange?: MoveStatChange;
  statChanges?: MoveStatChange[];
  roll: ChanceRollResult;
}

export interface DamageRollResult {
  breakdown: DamageBreakdown;
  diceRoll: DiceRollResult;
  rolledSuccesses: number;
  baseDamage: number;
  typeModifierApplied: number;
  finalDamage: number;
  damagePoolRolled?: number;
  chanceResults: ChanceEffectRoll[];
  staticAbilityRoll?: ChanceRollResult;
  contactAbilityNote?: string;
  contactRecoilToAttacker?: number;
  lifeOrbRecoilToAttacker?: number;
  lifeOrbNote?: string;
  shellBellHealToAttacker?: number;
  shellBellNote?: string;
  applyLethalDamage?: number;
  isZMove?: boolean;
  knockOffDefenderItem?: boolean;
  setDisguiseBroken?: boolean;
  setIceFaceBroken?: boolean;
  nextIceFaceHp?: number;
  setThermalExchangeTriggered?: boolean;
  triggerDefenderPivot?: boolean;
  defenderStatBoosts?: Partial<StatModifiers>;
  defenderStatBoostsStacking?: boolean;
  popDefenderAirBalloon?: boolean;
  consumeDefenderWeaknessPolicy?: boolean;
  formulaSummaryText: string;
}

function isPokemonInfatuated(pokemon: PokemonInstance): boolean {
  return (
    Boolean(pokemon.isInfatuated) ||
    (pokemon.statuses ?? []).some((s) => s.id === 'infatuation')
  );
}

const SHEER_FORCE_EXCLUDED_CLAUSE =
  /^(bersagli[oa]|un nemico|tutti i nemici|tutti gli avversari|su s[ée] stesso|bassa precisione|a distanza|tipo\s+\w+|nessun effetto|nessuno|-)/i;

function hasSheerForceEligibleAddedEffect(
  move: MoveData,
  attacker: PokemonInstance,
  itemsMap?: Record<string, ItemData>,
): boolean {
  if (move.category !== 'Physical' && move.category !== 'Special') return false;
  if (
    move.chanceEffects?.length ||
    move.guaranteedStatus ||
    move.statChanges?.length ||
    move.highCritical ||
    move.alwaysCritical ||
    move.neverMiss ||
    move.isLethal ||
    (move.healHp ?? 0) > 0
  ) {
    return true;
  }
  const held =
    isHeldItemActive(attacker, itemsMap) && !attacker.itemConsumedInBattle
      ? getHeldItemEffect(attacker.heldItem, itemsMap)
      : undefined;
  if (
    (held?.kingsRock && move.category === 'Special') ||
    (held?.razorFang && move.category === 'Physical')
  ) {
    return true;
  }
  const raw = (move.effectIt ?? '').trim();
  return raw
    ? raw
        .split(/[.;]+/)
        .some((c) => {
          const t = c.trim();
          return Boolean(t) && !SHEER_FORCE_EXCLUDED_CLAUSE.test(t);
        })
    : false;
}

export function calculateDamagePool(
  input: DamageInput,
  typeChart: TypeChart,
): DamageBreakdown {
  const {
    attacker,
    attackerSpecies,
    defender,
    defenderSpecies,
    move,
    defenseMode,
    isCriticalHit = false,
    attackerModifiers,
    defenderModifiers,
    ignorePainWithWill = false,
    ignoredPainSuccesses = 0,
    holdBackCritical = false,
    extraDice = 0,
    weather,
    defenderCover = 'none',
    envChallenge = 'none',
  } = input;

  const battleCtx = createBattleResolutionContext({
    activePokemon: input.activePokemon,
    fallbackActivePokemon: [attacker, defender],
    fieldContext: input.fieldContext,
    itemsMap: input.itemsMap,
    weather,
    terrain: input.terrain,
    envChallenge,
    attackerTransform: input.attackerTransform,
    defenderTransform: input.defenderTransform,
    masterOverride: input.masterOverride,
  });
  const allActive = battleCtx.activePokemon;
  const attackerResolved = battleCtx.resolveSubject(
    attacker,
    input.fieldContext,
  );
  const defenderResolved = battleCtx.resolveSubject(defender);
  const attackerFieldCtx = attackerResolved.fieldContext;
  const defenderFieldCtx = defenderResolved.fieldContext;
  const weatherCtxAttacker: WeatherFieldContext =
    attackerResolved.weatherContext;
  const weatherCtxDefender: WeatherFieldContext =
    defenderResolved.weatherContext;
  const effectiveWeatherAttacker = attackerResolved.effectiveWeather;
  const effectiveWeatherDefender = defenderResolved.effectiveWeather;

  const moveImmunityBypass = getMoveImmunityBypass(move);
  const ignoreDefenderAbilitiesByMove = Boolean(
    moveImmunityBypass?.ignoreDefensiveAbilities,
  );
  const ignoreWeatherBlocksByMove = Boolean(
    moveImmunityBypass?.ignoreWeatherBlocks,
  );
  const attackerAb = getEffectiveAbilityId(attacker, attackerFieldCtx);
  const damageImmunityDefenderAbility = ignoreDefenderAbilitiesByMove
    ? ''
    : getDefenderEffectiveAbilityForAttack(
        attacker,
        defender,
        'damage-immunity',
        defenderFieldCtx,
        attackerFieldCtx,
      );
  const fullEffectDefenderAbility = ignoreDefenderAbilitiesByMove
    ? ''
    : getDefenderEffectiveAbilityForAttack(
        attacker,
        defender,
        'full-effect',
        defenderFieldCtx,
        attackerFieldCtx,
      );
  const isInfiltrator = attackerAb === 'infiltrator';
  const isAttackerUnaware = attackerAb === 'unaware';
  const isDefenderUnaware = fullEffectDefenderAbility === 'unaware';

  const baseDefenderTypes: PokemonType[] =
    input.defenderTransform?.kind === 'terastallize' &&
    input.defenderTransform.teraType
      ? [input.defenderTransform.teraType]
      : defenderSpecies.types;
  const effectiveDefenderTypes = getEffectiveTypesWithEnvironment(
    baseDefenderTypes,
    envChallenge,
  );
  const effectiveAttackerTypes = getEffectiveTypesWithEnvironment(
    attackerSpecies.types,
    envChallenge,
  );
  const activeAttackerTeraType =
    input.attackerTransform?.kind === 'terastallize'
      ? input.attackerTransform.teraType
      : undefined;

  const attackerDerived = calculateDerivedStats(
    attacker,
    attackerSpecies,
    defenseMode,
    isDefenderUnaware ? undefined : attackerModifiers,
    {
      weather: effectiveWeatherAttacker,
      terrain: input.terrain,
      activeTransform: input.attackerTransform,
      fieldContext: attackerFieldCtx,
      activePokemon: allActive,
      itemsMap: input.itemsMap,
      masterOverride: input.masterOverride,
    },
  );

  const effectiveMoveType = getEffectiveMoveType(
    move,
    effectiveWeatherAttacker,
    input.terrain,
    input.attackerTransform,
  );
  const secondaryDamageType = getMoveSecondaryDamageType(move);
  const moveFlags = getEffectiveMoveFlags(move);
  const transformMods = resolveTransformationCombatModifiers({
    attacker,
    attackerSpecies,
    defender,
    defenderSpecies,
    move,
    effectiveMoveType,
    attackerTransform: input.attackerTransform,
    defenderTransform: input.defenderTransform,
    useZMove: input.useZMove,
    effectiveAttackerTypes,
  });
  const specialFormula = resolveSpecialDamageFormula({
    move,
    attacker,
    defender,
    attackerMaxHp: attackerDerived.maxHp,
    attackerSpecies,
    defenderMaxHp: input.defenderMaxHp,
    defenderSpecies,
    defenseMode,
    alreadyHitByRuination: input.alreadyHitByRuination,
    ignoreRuinationLimit: input.ignoreRuinationLimit,
    lastDamageTaken: input.lastDamageTaken,
    defenderTransform: input.defenderTransform,
    masterOverride: input.masterOverride,
  });
  const ignoreAllImmunities = Boolean(specialFormula?.ignoreAllImmunities);

  const typeEffMoveContext: TypeEffectivenessMoveContext = {
    move,
    defenderGroundImmunityRemoved: Boolean(defender.groundImmunityRemoved),
  };

  const primaryTypeEffectiveness = ignoreAllImmunities
    ? { modifier: 0 as const, immune: false, labelIt: 'Neutro (ignora immunità)' }
    : getTypeEffectiveness(
        effectiveMoveType,
        effectiveDefenderTypes,
        typeChart,
        damageImmunityDefenderAbility,
        isHeldItemActive(defender) ? defender.heldItem : undefined,
        effectiveWeatherDefender,
        isDamageImmunityBypassAbility(attacker, attackerFieldCtx),
        weatherCtxDefender,
        typeEffMoveContext,
      );

  let rawTypeEffectiveness: TypeEffectivenessResult = primaryTypeEffectiveness;
  if (!ignoreAllImmunities && secondaryDamageType) {
    const secondaryEff = getTypeEffectiveness(
      secondaryDamageType,
      effectiveDefenderTypes,
      typeChart,
      damageImmunityDefenderAbility,
      isHeldItemActive(defender) ? defender.heldItem : undefined,
      effectiveWeatherDefender,
      isDamageImmunityBypassAbility(attacker, attackerFieldCtx),
      weatherCtxDefender,
      typeEffMoveContext,
    );
    if (primaryTypeEffectiveness.immune || secondaryEff.immune) {
      rawTypeEffectiveness = primaryTypeEffectiveness.immune
        ? primaryTypeEffectiveness
        : secondaryEff;
    } else {
      const combinedMod = Math.max(
        -2,
        Math.min(2, primaryTypeEffectiveness.modifier + secondaryEff.modifier),
      ) as -2 | -1 | 0 | 1 | 2;
      const dualLabelMap: Record<-2 | -1 | 0 | 1 | 2, string> = {
        2: 'Estremamente Efficace (+2)',
        1: 'Super Efficace (+1)',
        0: 'Neutrale',
        [-1]: 'Non Molto Efficace (-1)',
        [-2]: 'Quasi Inefficace (-2)',
      };
      rawTypeEffectiveness = {
        modifier: combinedMod,
        immune: false,
        labelIt: dualLabelMap[combinedMod],
      };
    }
  }

  const typeEffectiveness: TypeEffectivenessResult =
    !ignoreAllImmunities &&
    transformMods.teraVsTeraSuperEffective &&
    !rawTypeEffectiveness.immune
      ? {
          modifier: 1,
          immune: false,
          labelIt: 'Super Efficace (+1, Tera vs Tera)',
        }
      : rawTypeEffectiveness;

  // Corebook v3.0 ITA [p. 93-94]: Extreme Weathers (Desertico blocca Acqua, Temporale blocca Fuoco — tutte le categorie incl. Supporto)
  const extremeWeatherBlock = checkExtremeWeatherMoveBlock(
    weather,
    effectiveMoveType,
    weatherCtxAttacker,
  );
  const emptyDamageBreakdown = (
    overrides: Partial<DamageBreakdown> &
      Pick<DamageBreakdown, 'typeEffectiveness' | 'formulaText'>,
  ): DamageBreakdown => ({
    isSupport: false,
    immune: true,
    attackStatLabel: '-',
    attackStatValue: 0,
    movePower: 0,
    stab: 0,
    criticalBonus: 0,
    abilityBonus: 0,
    extraDice: 0,
    targetDefenseLabel: '-',
    targetDefenseValue: 0,
    rawPool: 0,
    finalDicePool: 0,
    damagePainPenalty: 0,
    ...overrides,
  });

  if (
    !ignoreAllImmunities &&
    !ignoreWeatherBlocksByMove &&
    extremeWeatherBlock.blocked
  ) {
    return emptyDamageBreakdown({
      isSupport: move.category === 'Support',
      attackStatLabel:
        move.category === 'Support'
          ? '-'
          : move.category === 'Special'
            ? 'Speciale'
            : 'Forza',
      movePower: move.category === 'Support' ? 0 : move.power,
      targetDefenseLabel: WEATHER_LABELS_IT[weather ?? 'none'],
      typeEffectiveness: {
        modifier: 0,
        immune: true,
        labelIt: extremeWeatherBlock.blockedReason ?? 'Bloccato da Meteo Estremo',
      },
      formulaText: `${extremeWeatherBlock.blockedReason ?? 'Meteo Estremo'} → ${
        move.category === 'Support' ? 'Mossa di Supporto bloccata' : '0 Danni'
      }`,
    });
  }

  if (move.category === 'Support') {
    const blockedByGoodAsGold =
      move.target !== 'self' &&
      move.target !== 'battlefield' &&
      fullEffectDefenderAbility === 'corpo-aureo';
    if (blockedByGoodAsGold) {
      return emptyDamageBreakdown({
        isSupport: true,
        blockedByGoodAsGold: true,
        targetDefenseLabel: 'Corpo Aureo',
        typeEffectiveness: {
          modifier: 0,
          immune: true,
          labelIt: 'Immune (Corpo Aureo)',
        },
        formulaText: 'Corpo Aureo → Mossa di Supporto bloccata',
      });
    }
    if (specialFormula?.fixedDamage !== undefined) {
      return emptyDamageBreakdown({
        immune: false,
        targetDefenseLabel: 'Ignorata',
        rawPool: specialFormula.fixedDamage,
        typeEffectiveness,
        formulaText: specialFormula.labelIt,
        fixedDamage: specialFormula.fixedDamage,
        ...(specialFormula.healAttackerHp !== undefined
          ? { healAttackerHp: specialFormula.healAttackerHp }
          : {}),
        ...(specialFormula.warningIt ? { warningIt: specialFormula.warningIt } : {}),
        ...(ignoreAllImmunities ? { ignoreAllImmunities: true } : {}),
      });
    }
    return emptyDamageBreakdown({
      isSupport: true,
      immune: false,
      typeEffectiveness,
      formulaText: 'Mossa di Supporto (nessun tiro Danni)',
    });
  }

  // Magidifesa (Wonder Guard): blocks all non-Super-Effective direct damaging moves (skipped if ignoreAllImmunities)
  if (
    !ignoreAllImmunities &&
    damageImmunityDefenderAbility === 'magidifesa' &&
    !typeEffectiveness.immune &&
    typeEffectiveness.modifier <= 0
  ) {
    return emptyDamageBreakdown({
      attackStatLabel: move.category === 'Special' ? 'Speciale' : 'Forza',
      movePower: move.power,
      targetDefenseLabel: 'Magidifesa',
      typeEffectiveness: {
        modifier: typeEffectiveness.modifier,
        immune: true,
        labelIt: 'Bloccato da Magidifesa (non Super Efficace)',
      },
      formulaText: 'Magidifesa → 0 Danni (richiede mossa Super Efficace)',
    });
  }

  // Vento Propizio (Wind Rider): immune to opponent Wind moves (skipped if ignoreAllImmunities)
  if (
    !ignoreAllImmunities &&
    damageImmunityDefenderAbility === 'vento-propizio' &&
    moveFlags.isWind
  ) {
    return emptyDamageBreakdown({
      blockedByWindRider: true,
      attackStatLabel: move.category === 'Special' ? 'Speciale' : 'Forza',
      movePower: move.power,
      targetDefenseLabel: 'Vento Propizio',
      typeEffectiveness: {
        modifier: 0,
        immune: true,
        labelIt: 'Immune (Vento Propizio)',
      },
      formulaText: 'Vento Propizio → 0 Danni (+1 Forza)',
    });
  }

  // Cover Completo (Corebook p. 76, p. 86) blocks all damage unless Infiltrator, Sound move, Vulnerabilità, or ignoreAllImmunities
  const coverCfg = COVER_CONFIGS[defenderCover] ?? COVER_CONFIGS.none;
  const isVulnerableHit =
    !input.masterOverride &&
    Boolean(defender.outOfRange) &&
    checkOutOfRangeIntangibility(defender, move, { attacker }).isVulnerableHit;
  const bypassesCover =
    isInfiltrator ||
    moveFlags.isSound ||
    isVulnerableHit ||
    doesMoveBypassCover(move);
  if (!ignoreAllImmunities && coverCfg.blocksAll && !bypassesCover) {
    return emptyDamageBreakdown({
      attackStatLabel: move.category === 'Special' ? 'Speciale' : 'Forza',
      movePower: move.power,
      targetDefenseLabel: 'Riparo Completo',
      typeEffectiveness: {
        modifier: 0,
        immune: true,
        labelIt: 'Bloccato da Riparo Completo',
      },
      formulaText: 'Riparo Completo → 0 Danni (ostacolo assorbe il colpo)',
    });
  }

  const defenderDerived = calculateDerivedStats(
    defender,
    defenderSpecies,
    defenseMode,
    isAttackerUnaware ? undefined : defenderModifiers,
    {
      weather: effectiveWeatherDefender,
      terrain: input.terrain,
      ignoreDefenderAbility:
        isFullEffectBypassAbility(attacker, attackerFieldCtx) ||
        ignoreDefenderAbilitiesByMove,
      activeTransform: input.defenderTransform,
      fieldContext: defenderFieldCtx,
      activePokemon: allActive,
      itemsMap: input.itemsMap,
      masterOverride: input.masterOverride,
    },
  );

  const isSoundImmune =
    moveFlags.isSound && damageImmunityDefenderAbility === 'soundproof';

  const isSpecial = move.category === 'Special';
  const targetsPhysicalDefense =
    !isSpecial || getMoveDefenseTargetOverride(move) === 'physical';
  const usesSpDefense = !targetsPhysicalDefense;
  const targetDefenseLabel = usesSpDefense ? 'Dif. Sp.' : 'Difesa';
  const baseTargetDefense = usesSpDefense
    ? defenderDerived.baseSpDefense
    : defenderDerived.baseDefense;
  const defenseCap = Math.max(
    baseTargetDefense,
    resolveCombatStatCap({
      rank: defender.rank,
      transform: input.defenderTransform,
      speciesId: defenderSpecies.id,
    }),
  );
  let targetDefenseValue = usesSpDefense
    ? defenderDerived.effectiveSpDefense
    : defenderDerived.effectiveDefense;

  // Corebook p. 93: Sandstorm +1 Sp.Def for Rock; Snow +1 Def for Ice (cap via resolveCombatStatCap; Bufera/hail grants no Def bonus)
  if (
    effectiveWeatherDefender === 'sandstorm' &&
    usesSpDefense &&
    effectiveDefenderTypes.includes('Rock')
  ) {
    targetDefenseValue = clampDefenseStat(targetDefenseValue + 1, defenseCap);
  }
  if (
    effectiveWeatherDefender === 'snow' &&
    !usesSpDefense &&
    effectiveDefenderTypes.includes('Ice')
  ) {
    targetDefenseValue = clampDefenseStat(targetDefenseValue + 1, defenseCap);
  }
  if (!bypassesCover && coverCfg.defenseBonus > 0) {
    targetDefenseValue = clampDefenseStat(
      targetDefenseValue + coverCfg.defenseBonus,
      defenseCap,
    );
  }
  // Defensive Abilities (Blocco 2): flat final-damage abilities (fur-coat, ice-scales,
  // fluffy) are applied post-roll via resolvePostRollAbilityDamageModifiers.
  if (
    !usesSpDefense &&
    fullEffectDefenderAbility === 'marvel-scale' &&
    hasPermanentStatusProblem(defender.statuses)
  ) {
    targetDefenseValue = clampDefenseStat(targetDefenseValue + 2, defenseCap);
  }

  const isPurogeloIceImmune =
    move.id.trim().toLowerCase() === 'purogelo' &&
    effectiveDefenderTypes.includes('Ice');

  if (
    typeEffectiveness.immune ||
    (!ignoreAllImmunities && isPurogeloIceImmune) ||
    (!ignoreAllImmunities && isSoundImmune)
  ) {
    const effResult = isPurogeloIceImmune
      ? { modifier: 0 as const, immune: true, labelIt: 'Immune (Tipo Ghiaccio)' }
      : isSoundImmune
        ? { modifier: 0 as const, immune: true, labelIt: 'Immune (Antisuono)' }
        : typeEffectiveness;
    return emptyDamageBreakdown({
      attackStatLabel: isSpecial ? 'Speciale' : 'Forza',
      movePower: move.power,
      targetDefenseLabel,
      targetDefenseValue,
      typeEffectiveness: effResult,
      formulaText: `${effResult.labelIt} → 0 Danni`,
    });
  }

  if (specialFormula?.blockedByMaxImmunity) {
    return emptyDamageBreakdown({
      attackStatLabel: isSpecial ? 'Speciale' : 'Forza',
      targetDefenseLabel: 'Ignorata',
      typeEffectiveness: {
        modifier: 0,
        immune: true,
        labelIt: 'Immune (Dynamax/Gigamax)',
      },
      formulaText: specialFormula.labelIt,
      fixedDamage: 0,
    });
  }

  if (specialFormula?.fixedDamage !== undefined) {
    return emptyDamageBreakdown({
      immune: false,
      attackStatLabel: isSpecial ? 'Speciale' : 'Forza',
      targetDefenseLabel: 'Ignorata',
      rawPool: specialFormula.fixedDamage,
      typeEffectiveness,
      formulaText: specialFormula.labelIt,
      fixedDamage: specialFormula.fixedDamage,
      ...(specialFormula.warningIt ? { warningIt: specialFormula.warningIt } : {}),
      ...(ignoreAllImmunities ? { ignoreAllImmunities: true } : {}),
      ...(specialFormula.kind === 'ohko' ? { isOhko: true } : {}),
      ...(specialFormula.applyLethalDamage
        ? { applyLethalDamage: specialFormula.applyLethalDamage }
        : {}),
    });
  }

  const candidateDamageAttrs: PhysicalAttributeKey[] =
    move.damageAttributes && move.damageAttributes.length > 0
      ? move.damageAttributes
      : [isSpecial ? 'special' : 'strength'];

  let attackStatLabel = isSpecial ? 'Speciale' : 'Forza';
  let attackStatValue = -1;

  if (usesDefenderAttackStat(move)) {
    const defenderAttrs: PhysicalAttributeKey[] =
      move.damageAttributes && move.damageAttributes.length > 0
        ? move.damageAttributes
        : ['strength', 'special'];
    for (const attr of defenderAttrs) {
      const val = getEffectivePhysicalAttribute(
        defender,
        attr,
        isAttackerUnaware ? undefined : defenderModifiers,
        {
          weather: effectiveWeatherDefender,
          terrain: input.terrain,
          activeTransform: input.defenderTransform,
          speciesId: defenderSpecies.id,
          fieldContext: defenderFieldCtx,
          activePokemon: allActive,
          itemsMap: input.itemsMap,
          masterOverride: input.masterOverride,
        },
      );
      if (val > attackStatValue) {
        attackStatValue = val;
        attackStatLabel = `${ATTRIBUTE_LABELS_IT[attr] ?? attr} (Avv.)`;
      }
    }
  } else {
    for (const attr of candidateDamageAttrs) {
      let val = getEffectivePhysicalAttribute(
        attacker,
        attr,
        isDefenderUnaware ? undefined : attackerModifiers,
        {
          weather: effectiveWeatherAttacker,
          terrain: input.terrain,
          activeTransform: input.attackerTransform,
          speciesId: attackerSpecies.id,
          fieldContext: attackerFieldCtx,
          activePokemon: allActive,
          itemsMap: input.itemsMap,
          masterOverride: input.masterOverride,
        },
      );
      if (
        attr === 'strength' &&
        !isSpecial &&
        (attackerAb === 'huge-power' || attackerAb === 'pure-power')
      ) {
        val = clampCombatStat(
          val + getPowerAbilityStrengthBonus(attacker.rank),
          transformMods.attackerStatCap,
        );
      }
      if (
        attr === 'special' &&
        isSpecial &&
        isSunnyWeather(effectiveWeatherAttacker) &&
        attackerAb === 'solar-power'
      ) {
        val = clampCombatStat(val + 2, transformMods.attackerStatCap);
      }
      if (val > attackStatValue) {
        attackStatValue = val;
        attackStatLabel = ATTRIBUTE_LABELS_IT[attr] ?? attr;
      }
    }
  }
  if (attackStatValue < 0) {
    attackStatValue = 0;
  }

  const hasBaseStab =
    effectiveAttackerTypes.includes(effectiveMoveType) ||
    activeAttackerTeraType === effectiveMoveType;
  const stab = hasBaseStab ? (attackerAb === 'adaptability' ? 2 : 1) : 0;

  const infatuatedHoldBackActive =
    isPokemonInfatuated(attacker) &&
    !input.masterOverride &&
    !input.bypassInfatuationHoldBack;
  const effectiveHoldBackCritical =
    holdBackCritical || infatuatedHoldBackActive;

  const transformDamageBonus = transformMods.totalDamageBonusDice;
  const criticalBonus =
    isCriticalHit && !effectiveHoldBackCritical
      ? attackerAb === 'sniper'
        ? 3
        : 2
      : 0;
  const pinchActive = isPinchAbilityActive(
    attacker,
    attackerSpecies,
    effectiveMoveType,
    attackerFieldCtx,
  );
  let abilityBonus = pinchActive ? 2 : 0;
  if (attackerAb === 'technician' && move.power > 0 && move.power <= 2) {
    abilityBonus += 1;
  }
  if (attackerAb === 'strong-jaw' && move.isBite) {
    abilityBonus += 1;
  }
  if (attackerAb === 'sharpness' && move.isCutter) {
    abilityBonus += 1;
  }
  if (attackerAb === 'tough-claws' && !isSpecial && !move.isRanged) {
    abilityBonus += 1;
  }
  if (attackerAb === 'iron-fist' && moveFlags.isPunch) {
    abilityBonus += 1;
  }
  if (attackerAb === 'hustle' && !isSpecial) {
    abilityBonus += 2;
  }
  if (
    attackerAb === 'sheer-force' &&
    input.useSheerForce !== false &&
    hasSheerForceEligibleAddedEffect(move, attacker, input.itemsMap)
  ) {
    abilityBonus += 2;
  }
  if (
    attackerAb === 'silicoforza' &&
    effectiveWeatherAttacker === 'sandstorm' &&
    (effectiveMoveType === 'Ground' ||
      effectiveMoveType === 'Rock' ||
      effectiveMoveType === 'Steel')
  ) {
    abilityBonus += 1;
  }
  if (attackerAb === 'bolladacqua' && effectiveMoveType === 'Water') {
    abilityBonus += 2;
  }
  // Corebook v3.0 ambiguity: [p. 84] states Antiproiettile (Bulletproof) stops projectile
  // moves entirely, whereas [p. 555] reduces damage by 1. Preserved as -1 die here so
  // Masters can apply their preferred table ruling via manual override.
  if (fullEffectDefenderAbility === 'antiproiettile' && moveFlags.isBullet) {
    abilityBonus -= 1;
  }

  // Weather & Terrain damage dice modifiers (Corebook pp. 82, 92-94, 475, 486, 523)
  const terrain = input.terrain ?? 'none';
  const effectiveMovePower = getTerrainEffectiveMovePower(
    terrain,
    move,
    effectiveMoveType,
  );
  const fieldBonus =
    getWeatherDamagePoolBonus(weather, effectiveMoveType, weatherCtxAttacker) +
    getTerrainDamagePoolBonus(terrain, effectiveMoveType) +
    getEnvChallengeDamagePoolBonus(envChallenge, effectiveMoveType, {
      masterOverride: input.masterOverride,
    });

  const attackerHeld = isHeldItemActive(attacker)
    ? getHeldItemEffect(attacker.heldItem, input.itemsMap)
    : undefined;
  let heldItemBonus = 0;
  if (attackerHeld?.bonusDamageDice) {
    if (!attackerHeld.boostType || attackerHeld.boostType === effectiveMoveType) {
      heldItemBonus += attackerHeld.bonusDamageDice;
    }
  }
  if (attackerHeld?.choiceItemKind && attacker.choiceLockedMoveId) {
    if (move.id === attacker.choiceLockedMoveId) {
      if (
        (attackerHeld.choiceItemKind === 'band' && !isSpecial) ||
        (attackerHeld.choiceItemKind === 'specs' && isSpecial)
      ) {
        heldItemBonus += 3;
      }
    } else {
      heldItemBonus -= 3;
    }
  }
  const metronomeBonus = getMetronomeBonusDamageDice(
    attacker,
    move,
    input.itemsMap,
  );
  if (metronomeBonus > 0) {
    heldItemBonus += metronomeBonus;
  }

  const attackerMudDexPenalty = getEnvChallengeDexterityPenalty(
    envChallenge,
    effectiveAttackerTypes,
    {
      pokemon: attacker,
      itemsMap: input.itemsMap,
      masterOverride: input.masterOverride,
    },
  );
  const defenderMudDexPenalty = getEnvChallengeDexterityPenalty(
    envChallenge,
    effectiveDefenderTypes,
    {
      pokemon: defender,
      itemsMap: input.itemsMap,
      masterOverride: input.masterOverride,
    },
  );
  const effectiveAttackerModifiersForDynamic = isDefenderUnaware
    ? undefined
    : attackerModifiers;
  const attackerDex = Math.max(
    0,
    getEffectivePhysicalAttribute(
      attacker,
      'dexterity',
      effectiveAttackerModifiersForDynamic,
      {
        weather: effectiveWeatherAttacker,
        terrain: input.terrain,
        activeTransform: input.attackerTransform,
        speciesId: attackerSpecies.id,
        fieldContext: attackerFieldCtx,
        activePokemon: allActive,
        itemsMap: input.itemsMap,
        masterOverride: input.masterOverride,
      },
    ) - attackerMudDexPenalty,
  );
  const dynamicBonus = resolveDynamicMoveBonus({
    move,
    attacker,
    defender,
    attackerSpecies,
    defenderSpecies,
    attackerMaxHp: attackerDerived.maxHp,
    defenderMaxHp: input.defenderMaxHp ?? defenderDerived.maxHp,
    attackerMaxWill: attackerDerived.maxWill,
    defenseMode,
    attackerDexterity: attackerDex,
    defenderDexterity: Math.max(
      0,
      defenderDerived.effectiveDexterity - defenderMudDexPenalty,
    ),
    attackerModifiers: effectiveAttackerModifiersForDynamic,
    defenderModifiers: isAttackerUnaware ? undefined : defenderModifiers,
    weather: effectiveWeatherAttacker,
    terrain: input.terrain,
    itemsMap: input.itemsMap,
    lastDamageTaken: input.lastDamageTaken,
    defenderTransform: input.defenderTransform,
    statLoweredThisRound: input.statLoweredThisRound,
    allyFaintedRecently: input.allyFaintedRecently,
    defenderDamagedByAttackerThisRound: input.defenderDamagedByAttackerThisRound,
    assistingAlliesCount: input.assistingAlliesCount,
    actionNumber: input.actionNumber,
    defenderScreens: input.defenderScreens,
    typeEffectivenessModifier: typeEffectiveness.modifier,
    faintedAlliesCount: input.faintedAlliesCount,
    hitIndex: input.hitIndex,
    rng: input.rng,
    masterOverride: input.masterOverride,
  });

  if (dynamicBonus.moveFailed) {
    return emptyDamageBreakdown({
      immune: false,
      attackStatLabel,
      targetDefenseLabel,
      targetDefenseValue,
      typeEffectiveness,
      formulaText: `${move.nameIt} — Fallisce${dynamicBonus.warningIt ? ` (${dynamicBonus.warningIt})` : ''}`,
      fixedDamage: 0,
      ...(dynamicBonus.warningIt ? { warningIt: dynamicBonus.warningIt } : {}),
      ...(dynamicBonus.notes.length > 0 ? { dynamicBonusNotes: dynamicBonus.notes } : {}),
    });
  }

  if (dynamicBonus.blockedByMaxImmunity) {
    const blockedText =
      dynamicBonus.blockedReasonIt ??
      `${defender.nickname} in forma Max è immune alle mosse basate sul peso (${move.nameIt}).`;
    return emptyDamageBreakdown({
      attackStatLabel,
      movePower: effectiveMovePower,
      targetDefenseLabel,
      targetDefenseValue,
      typeEffectiveness: {
        modifier: 0,
        immune: true,
        labelIt: 'Immune (Dynamax/Gigamax)',
      },
      formulaText: `${blockedText} → 0 Danni`,
      dynamicBonusNotes: dynamicBonus.notes,
    });
  }

  const isSpecialOverridePool = specialFormula?.dicePoolOverride !== undefined;
  const ignoresTargetDefense = Boolean(specialFormula?.ignoreDefenses);
  const effectiveTargetDefenseValue =
    isSpecialOverridePool || ignoresTargetDefense ? 0 : targetDefenseValue;
  const effectiveTargetDefenseLabel =
    isSpecialOverridePool || ignoresTargetDefense
      ? 'Ignorata'
      : targetDefenseLabel;
  const rawPool = isSpecialOverridePool
    ? specialFormula.dicePoolOverride!
    : attackStatValue +
      effectiveMovePower +
      dynamicBonus.bonusDice +
      stab +
      criticalBonus +
      abilityBonus +
      fieldBonus +
      heldItemBonus +
      transformDamageBonus +
      extraDice -
      effectiveTargetDefenseValue;

  const finalDicePool = Math.max(1, rawPool);

  const attackerPain = getPainPenalization(
    attacker.currentHp,
    attackerDerived.maxHp,
  ).penalty;

  const damagePainIgnored =
    ignorePainWithWill ||
    isTypeImmuneToPainByAbility(attacker, effectiveMoveType, attackerFieldCtx);

  const damagePainPenalty = damagePainIgnored
    ? 0
    : Math.max(0, attackerPain - Math.max(0, ignoredPainSuccesses));
  const damageConfusionPenalty = getConfusionPenaltyIfActive(attacker);
  const damageCursedPenalty = attacker.isCursed ? 1 : 0;
  const infatuationWarningIt = infatuatedHoldBackActive
    ? "⚠️ Infatuazione: Trattenersi applicato automaticamente (danni dimezzati, nessun dado critico bonus e nessun effetto secondario; disattivabile con Override Master se il tiro Lealtà/Percezione ha avuto successo o il bersaglio non è l'amato)."
    : undefined;
  const combinedWarningIt = [
    specialFormula?.warningIt,
    dynamicBonus.warningIt,
    infatuationWarningIt,
  ]
    .filter(Boolean)
    .join(' ');

  const terms: string[] = [
    `${attackStatValue} ${attackStatLabel}`,
    `${effectiveMovePower} Mossa`,
  ];
  if (dynamicBonus.bonusDice !== 0) {
    terms.push(
      `${dynamicBonus.bonusDice > 0 ? '+' : ''}${dynamicBonus.bonusDice} Dinamico`,
    );
  }
  if (stab > 0) terms.push(`${stab} STAB`);
  if (criticalBonus > 0) terms.push(`${criticalBonus} Critico`);
  if (abilityBonus !== 0) {
    terms.push(`${abilityBonus > 0 ? '+' : ''}${abilityBonus} Abilità`);
  }
  if (fieldBonus !== 0) {
    terms.push(`${fieldBonus > 0 ? '+' : ''}${fieldBonus} Campo/Meteo`);
  }
  if (heldItemBonus !== 0) {
    terms.push(`${heldItemBonus} Strumento`);
  }
  if (transformDamageBonus > 0) {
    terms.push(`+${transformDamageBonus} Max/Z`);
  }
  if (extraDice !== 0) {
    terms.push(`${extraDice > 0 ? '+' : ''}${extraDice} Mod`);
  }

  const coverTag =
    !ignoresTargetDefense && !bypassesCover && coverCfg.defenseBonus > 0
      ? ` (incl. +${coverCfg.defenseBonus} Riparo)`
      : '';
  const formulaText = isSpecialOverridePool
    ? specialFormula.labelIt
    : `${terms.join(' + ')} - ${effectiveTargetDefenseValue} ${effectiveTargetDefenseLabel}${coverTag} = ${finalDicePool} d6`;

  return {
    isSupport: false,
    immune: false,
    attackStatLabel,
    attackStatValue,
    movePower: effectiveMovePower + dynamicBonus.bonusDice,
    stab,
    criticalBonus,
    abilityBonus,
    extraDice,
    targetDefenseLabel: effectiveTargetDefenseLabel,
    targetDefenseValue: effectiveTargetDefenseValue,
    rawPool,
    finalDicePool,
    damagePainPenalty,
    damageConfusionPenalty,
    damageCursedPenalty,
    ...(infatuatedHoldBackActive ? { infatuationHoldBackApplied: true } : {}),
    typeEffectiveness,
    formulaText,
    ...(specialFormula?.maxDamageCap !== undefined
      ? { maxDamageCap: specialFormula.maxDamageCap }
      : {}),
    ...(combinedWarningIt ? { warningIt: combinedWarningIt } : {}),
    ...(dynamicBonus.applyLethalDamage
      ? { applyLethalDamage: dynamicBonus.applyLethalDamage }
      : {}),
    ...(dynamicBonus.knockOffDefenderItem ? { knockOffDefenderItem: true } : {}),
    ...(dynamicBonus.bonusDice !== 0 ? { dynamicBonusDice: dynamicBonus.bonusDice } : {}),
    ...(dynamicBonus.notes.length > 0 ? { dynamicBonusNotes: dynamicBonus.notes } : {}),
  };
}

export function rollDamage(
  input: DamageInput,
  typeChart: TypeChart,
  rng: () => number = Math.random,
): DamageRollResult {
  const breakdown = calculateDamagePool(
    { ...input, rng: input.rng ?? rng },
    typeChart,
  );
  return resolveDamageRollWithDice(input, typeChart, breakdown, undefined, rng);
}

/**
 * Resolves a DamageRollResult from a precomputed `DamagePoolBreakdown` and an
 * optional pre-rolled `DiceRollResult` (used by progressive multi-target damage
 * pools per Corebook ITA v3.0 p. 73). When `preRolledDice` is omitted, rolls
 * `breakdown.finalDicePool` using `rng`.
 */
export function resolveDamageRollWithDice(
  input: DamageInput,
  _typeChart: TypeChart,
  breakdown: DamageBreakdown,
  preRolledDice?: DiceRollResult,
  rng: () => number = Math.random,
): DamageRollResult {
  if (breakdown.isSupport || breakdown.immune) {
    const windRiderExtras = breakdown.blockedByWindRider
      ? {
          defenderStatBoosts: { strength: 1 } as Partial<StatModifiers>,
          contactAbilityNote: `Vento Propizio (${input.defender.nickname}): immune alla mossa di Vento (+1 Forza)!`,
        }
      : {};
    return {
      breakdown,
      diceRoll: { dice: [], successes: 0, diceCount: 0 },
      rolledSuccesses: 0,
      baseDamage: 0,
      typeModifierApplied: 0,
      finalDamage: 0,
      damagePoolRolled: 0,
      chanceResults: [],
      ...windRiderExtras,
      formulaSummaryText: breakdown.formulaText,
    };
  }

  const isFixedDamage = breakdown.fixedDamage !== undefined;
  const infatuatedHoldBackActive =
    isPokemonInfatuated(input.attacker) &&
    !input.masterOverride &&
    !input.bypassInfatuationHoldBack;
  const effectiveHoldBackHalf =
    Boolean(input.holdBackHalf) || infatuatedHoldBackActive;
  const effectiveForfeitAddedEffects =
    Boolean(input.forfeitAddedEffects) || infatuatedHoldBackActive;
  const damageConfusionPenalty = breakdown.damageConfusionPenalty ?? 0;
  const damageCursedPenalty = breakdown.damageCursedPenalty ?? 0;
  const rollBattleCtx = createBattleResolutionContext({
    activePokemon: input.activePokemon,
    fallbackActivePokemon: [input.attacker, input.defender],
    fieldContext: input.fieldContext,
    itemsMap: input.itemsMap,
    weather: input.weather,
    terrain: input.terrain,
    envChallenge: input.envChallenge,
    attackerTransform: input.attackerTransform,
    defenderTransform: input.defenderTransform,
    masterOverride: input.masterOverride,
  });
  const rollAllActive = rollBattleCtx.activePokemon;
  const rollAttackerResolved = rollBattleCtx.resolveSubject(
    input.attacker,
    input.fieldContext,
  );
  const rollDefenderResolved = rollBattleCtx.resolveSubject(input.defender);
  const rollWeatherCtx: WeatherFieldContext =
    rollAttackerResolved.weatherContext;
  const effectiveWeatherForRoll = rollAttackerResolved.effectiveWeather;
  const attackerAb = getEffectiveAbilityId(
    input.attacker,
    rollAttackerResolved.fieldContext,
  );
  const defenderAb = getEffectiveAbilityId(
    input.defender,
    rollDefenderResolved.fieldContext,
  );
  const moveImmunityBypassForRoll = getMoveImmunityBypass(input.move);
  const ignoreDefenderAbilitiesForRoll = Boolean(
    moveImmunityBypassForRoll?.ignoreDefensiveAbilities,
  );
  const ignoreWeatherBlocksForRoll = Boolean(
    moveImmunityBypassForRoll?.ignoreWeatherBlocks,
  );
  const defAb = ignoreDefenderAbilitiesForRoll
    ? ''
    : getDefenderEffectiveAbilityForAttack(
        input.attacker,
        input.defender,
        'full-effect',
        rollDefenderResolved.fieldContext,
        rollAttackerResolved.fieldContext,
      );
  const pureTypeModifier = breakdown.typeEffectiveness.modifier;
  const defenderMaxHp = calculateDerivedStats(
    input.defender,
    input.defenderSpecies,
    input.defenseMode,
    undefined,
    {
      weather: rollDefenderResolved.effectiveWeather,
      fieldContext: rollDefenderResolved.fieldContext,
      activePokemon: rollAllActive,
      itemsMap: input.itemsMap,
      masterOverride: input.masterOverride,
    },
  ).maxHp;

  let diceRoll: DiceRollResult;
  let rolledSuccesses: number;
  let baseDamage: number;
  let typeMod: number = pureTypeModifier;
  let typeModifierApplied = 0;
  let dmg: number;
  let holdBackApplied = false;
  let screenReduction = 0;
  let vulnerabilityExtraDamage = 0;
  let shieldReductionApplied = 0;
  let prismArmorApplied = false;
  let weatherFinalReduction = 0;
  let envFinalReduction = 0;
  let postRollAbilityTags: string[] = [];
  let cappedByMaxDamage = false;

  const bypassPostRollModifiers =
    isFixedDamage &&
    (Boolean(breakdown.ignoreAllImmunities) ||
      Boolean(breakdown.isOhko) ||
      breakdown.fixedDamage === 0);

  if (isFixedDamage) {
    diceRoll = { dice: [], successes: 0, diceCount: 0 };
    rolledSuccesses = breakdown.fixedDamage!;
    baseDamage = breakdown.fixedDamage!;
  } else {
    diceRoll = preRolledDice ?? rollDicePool(breakdown.finalDicePool, rng);
    rolledSuccesses = Math.max(
      0,
      diceRoll.successes -
        breakdown.damagePainPenalty -
        damageConfusionPenalty -
        damageCursedPenalty,
    );

    // Pokérole 3.0 Corebook p. 65:
    // If 0 successes are rolled, 1 base damage is still dealt.
    // Super-Effective bonus (+1 / +2) requires at least 1 rolled success!
    // Resistances (-1 / -2) always apply and can reduce damage down to 0.
    baseDamage = Math.max(1, rolledSuccesses);
  }

  if (bypassPostRollModifiers) {
    dmg = Math.max(0, breakdown.fixedDamage!);
  } else {
    if (typeMod > 0 && (defAb === 'filter' || defAb === 'solid-rock')) {
      typeMod = Math.max(0, typeMod - 1);
    }
    if (typeMod < 0 && attackerAb === 'tinted-lens') {
      typeMod = Math.min(0, typeMod + 1);
    }

    if (typeMod > 0) {
      typeModifierApplied = rolledSuccesses >= 1 ? typeMod : 0;
    } else if (typeMod < 0) {
      typeModifierApplied = typeMod;
    }

    dmg = Math.max(0, baseDamage + typeModifierApplied);
    const effectiveMoveTypeForRoll = getEffectiveMoveType(
      input.move,
      effectiveWeatherForRoll,
      input.terrain,
      input.attackerTransform,
    );
    const postRollAbilityMods = ignoreDefenderAbilitiesForRoll
      ? { delta: 0, tags: [] as string[] }
      : resolvePostRollAbilityDamageModifiers({
          attacker: input.attacker,
          defender: input.defender,
          moveCategory: input.move.category,
          effectiveMoveType: effectiveMoveTypeForRoll,
          defenderCurrentHp: input.defender.currentHp,
          defenderMaxHp,
          fieldContext: rollDefenderResolved.fieldContext,
        });
    if (postRollAbilityMods.tags.length > 0) {
      postRollAbilityTags = postRollAbilityMods.tags;
    }
    if (postRollAbilityMods.delta !== 0) {
      dmg = Math.max(0, dmg + postRollAbilityMods.delta);
    }
    if (effectiveHoldBackHalf) {
      dmg = Math.floor(dmg / 2);
      holdBackApplied = true;
    }
    const screens = input.defenderScreens ?? [];
    const isInfiltrator = attackerAb === 'infiltrator';
    const isSoundMove = getEffectiveMoveFlags(input.move).isSound;
    const isVulnerableHit =
      !input.masterOverride &&
      Boolean(input.defender.outOfRange) &&
      checkOutOfRangeIntangibility(input.defender, input.move, {
        attacker: input.attacker,
      }).isVulnerableHit;
    const moveBypassesScreens = doesMoveBypassScreens(input.move);
    const moveBypassesShields = doesMoveBypassShields(input.move);
    screenReduction =
      !isInfiltrator &&
      !isSoundMove &&
      !isVulnerableHit &&
      !moveBypassesScreens &&
      (screens.includes('aurora-veil') ||
        (input.move.category === 'Physical' && screens.includes('reflect')) ||
        (input.move.category === 'Special' && screens.includes('light-screen')))
        ? 1
        : 0;
    if (screenReduction > 0) {
      dmg = Math.max(0, dmg - screenReduction);
    }
    if (isVulnerableHit) {
      vulnerabilityExtraDamage = 2;
      dmg += vulnerabilityExtraDamage;
    }
    if (
      !isVulnerableHit &&
      !moveBypassesShields &&
      input.shieldReduction &&
      input.shieldReduction > 0
    ) {
      shieldReductionApplied = input.shieldReduction;
      dmg = Math.max(0, dmg - shieldReductionApplied);
    }

    // Corebook 3.0 (P1-D05): Scudoprisma (Prism Armor) reduces total final damage
    // from Super-Effective / Extremely Effective moves by 2 (min 1 if > 0 before reduction).
    if (defAb === 'prism-armor' && pureTypeModifier > 0 && dmg > 0) {
      dmg = Math.max(1, dmg - 2);
      prismArmorApplied = true;
    }

    // Corebook v3.0 ITA [p. 92]: Sole Cocente riduce di 1 il Danno totale Acqua; Pioggia riduce di 1 il Danno totale Fuoco.
    weatherFinalReduction = ignoreWeatherBlocksForRoll
      ? 0
      : getWeatherFinalDamageReduction(
          input.weather,
          effectiveMoveTypeForRoll,
          rollWeatherCtx,
        );
    if (weatherFinalReduction > 0) {
      dmg = Math.max(0, dmg - weatherFinalReduction);
    }

    // Corebook v3.0 ITA [p. 95]: Fiori Incantevoli riduce di 2 i danni in arrivo (salvo Override Master).
    envFinalReduction = getEnvChallengeDamageReduction(
      input.envChallenge,
      { masterOverride: input.masterOverride },
    );
    if (envFinalReduction > 0) {
      dmg = Math.max(0, dmg - envFinalReduction);
    }

    // Corebook v3.0 ITA [p. 131]: Abilcintura (Expert Belt) infligge 1 danno extra fisso sulle mosse Superefficaci.
    const attackerHeldForExpertBelt =
      isHeldItemActive(input.attacker) && !input.attacker.itemConsumedInBattle
        ? getHeldItemEffect(input.attacker.heldItem, input.itemsMap)
        : undefined;
    if (attackerHeldForExpertBelt?.expertBelt && pureTypeModifier > 0 && dmg > 0) {
      dmg += attackerHeldForExpertBelt.superEffectiveFlatBonusDamage ?? 1;
    }

    if (
      breakdown.maxDamageCap !== undefined &&
      dmg > breakdown.maxDamageCap
    ) {
      dmg = Math.max(0, breakdown.maxDamageCap);
      cappedByMaxDamage = true;
    }
  }

  const attackerHeld = isHeldItemActive(input.attacker, input.itemsMap)
    ? getHeldItemEffect(input.attacker.heldItem, input.itemsMap)
    : undefined;
  const chanceResults: ChanceEffectRoll[] = [];
  const sheerForceActive =
    attackerAb === 'sheer-force' &&
    input.useSheerForce !== false &&
    hasSheerForceEligibleAddedEffect(input.move, input.attacker, input.itemsMap);
  const suppressSecondary =
    isFixedDamage || effectiveForfeitAddedEffects || sheerForceActive;
  const sereneGraceBonus = attackerAb === 'serene-grace' ? 2 : 0;
  const loadedDiceBonus =
    attackerHeld?.loadedDice && !input.attacker.itemConsumedInBattle
      ? (attackerHeld.bonusChanceDice ?? 2)
      : 0;
  const freezeWeatherBonus = getWeatherFreezeChanceBonus(input.weather, {
    subject: input.attacker,
    activePokemon: input.activePokemon ?? [input.attacker, input.defender],
    itemsMap: input.itemsMap,
    masterOverride: input.masterOverride,
  });
  const kingsRockFlinchBonus =
    Boolean(attackerHeld?.kingsRock) && input.move.category === 'Special'
      ? 1
      : 0;
  const razorFangFlinchBonus =
    Boolean(attackerHeld?.razorFang) &&
    !input.attacker.itemConsumedInBattle &&
    input.move.category === 'Physical'
      ? (attackerHeld?.flinchChanceDice ?? 1)
      : 0;
  let kingsRockMergedIntoExistingFlinch = false;
  let razorFangMergedIntoExistingFlinch = false;
  if (!suppressSecondary && input.move.chanceEffects) {
    for (const effect of input.move.chanceEffects) {
      const weatherChanceExtra =
        effect.status === 'frozen' ? freezeWeatherBonus : 0;
      const kingsRockExtra =
        !kingsRockMergedIntoExistingFlinch &&
        kingsRockFlinchBonus > 0 &&
        effect.status === 'flinch'
          ? kingsRockFlinchBonus
          : 0;
      if (kingsRockExtra > 0) {
        kingsRockMergedIntoExistingFlinch = true;
      }
      const razorFangExtra =
        !razorFangMergedIntoExistingFlinch &&
        razorFangFlinchBonus > 0 &&
        effect.status === 'flinch'
          ? razorFangFlinchBonus
          : 0;
      if (razorFangExtra > 0) {
        razorFangMergedIntoExistingFlinch = true;
      }
      chanceResults.push({
        descriptionIt: effect.descriptionIt,
        status: effect.status,
        statChange: effect.statChange,
        ...(effect.statChanges ? { statChanges: effect.statChanges } : {}),
        roll: rollChanceDice(
          effect.dice +
            sereneGraceBonus +
            loadedDiceBonus +
            weatherChanceExtra +
            kingsRockExtra +
            razorFangExtra,
          rng,
        ),
      });
    }
  }
  if (
    !suppressSecondary &&
    kingsRockFlinchBonus > 0 &&
    !kingsRockMergedIntoExistingFlinch
  ) {
    chanceResults.push({
      descriptionIt: 'Roccia di Re: Tentennamento',
      status: 'flinch',
      roll: rollChanceDice(
        kingsRockFlinchBonus + sereneGraceBonus + loadedDiceBonus,
        rng,
      ),
    });
  }
  if (
    !suppressSecondary &&
    razorFangFlinchBonus > 0 &&
    !razorFangMergedIntoExistingFlinch
  ) {
    chanceResults.push({
      descriptionIt: 'Affilodente: Tentennamento',
      status: 'flinch',
      roll: rollChanceDice(
        razorFangFlinchBonus + sereneGraceBonus + loadedDiceBonus,
        rng,
      ),
    });
  }

  const defenderHasActiveSubstitute =
    (input.defender.substituteHp ?? 0) > 0 &&
    !doesMoveBypassSubstitute(
      input.move,
      input.attacker,
      undefined,
      rollAttackerResolved.fieldContext,
    );

  const isContact = input.move.category === 'Physical' && !input.move.isRanged;
  const contactNotes: string[] = [];
  let contactRecoilToAttacker = 0;
  const attackerHasProtectivePads = Boolean(
    attackerHeld?.protectivePads && !input.attacker.itemConsumedInBattle,
  );
  if (isContact && !defenderHasActiveSubstitute && !(isFixedDamage && dmg === 0)) {
    const defenderHeld = isHeldItemActive(input.defender)
      ? getHeldItemEffect(input.defender.heldItem, input.itemsMap)
      : undefined;
    const hasContactRecoilSource =
      defenderAb === 'rough-skin' ||
      defenderAb === 'iron-barbs' ||
      Boolean(defenderHeld?.rockyHelmet);

    if (attackerHasProtectivePads) {
      if (hasContactRecoilSource) {
        contactNotes.push(
          `Smorzaurti (${input.attacker.nickname}): annulla il danno da contatto!`,
        );
      }
    } else {
      if (defenderAb === 'rough-skin' || defenderAb === 'iron-barbs') {
        contactRecoilToAttacker += 1;
        contactNotes.push('Cartavetro/Spineferrate: attaccante subisce 1 danno da contatto!');
      }

      if (defenderHeld?.rockyHelmet) {
        contactRecoilToAttacker += 1;
        contactNotes.push('Bitorzolelmo: attaccante subisce 1 danno da contatto!');
      }
    }
  }

  const attackerMagicGuard = isImmuneToIndirectDamage(
    input.attacker,
    rollAttackerResolved.fieldContext,
  );
  if (attackerMagicGuard) {
    contactRecoilToAttacker = 0;
  }
  const attackerRecoilImmune =
    !input.masterOverride &&
    isImmuneToRecoilDamage(input.attacker, rollAttackerResolved.fieldContext);
  const lifeOrbApplies =
    Boolean(attackerHeld?.lifeOrb) && !(isFixedDamage && dmg === 0);
  let lifeOrbRecoilToAttacker: number | undefined;
  let lifeOrbNote: string | undefined;
  if (lifeOrbApplies) {
    if (attackerRecoilImmune) {
      const recoilBlockLabel = attackerMagicGuard ? 'Magicscudo' : 'Testadura';
      lifeOrbNote = `Assorbisfera: danno da Contraccolpo bloccato da ${recoilBlockLabel}!`;
    } else if (rolledSuccesses > 0) {
      const recoil = rollRecoilDamage(rolledSuccesses, rng);
      lifeOrbRecoilToAttacker = recoil.recoilDamage;
      lifeOrbNote =
        recoil.recoilDamage > 0
          ? `Assorbisfera (Contraccolpo ${rolledSuccesses} d6): attaccante subisce ${recoil.recoilDamage} ${recoil.recoilDamage === 1 ? 'danno' : 'danni'}!`
          : `Assorbisfera (Contraccolpo ${rolledSuccesses} d6): 0 danni all'attaccante.`;
    } else {
      lifeOrbRecoilToAttacker = 0;
      lifeOrbNote =
        'Assorbisfera (Contraccolpo): 0 successi danno → 0 danni di contraccolpo.';
    }
  }

  // B.4: Fantasmanto (Disguise) & Gelofaccia (Ice Face)
  let setDisguiseBroken: boolean | undefined;
  let setIceFaceBroken: boolean | undefined;
  let nextIceFaceHp: number | undefined;
  if (!defenderHasActiveSubstitute && !breakdown.ignoreAllImmunities) {
    if (dmg > 0 && defAb === 'fantasmanto' && !input.defender.disguiseBroken) {
      dmg = 0;
      setDisguiseBroken = true;
      contactNotes.push(
        `Fantasmanto (${input.defender.nickname}): assorbe il colpo diretto (0 danni)!`,
      );
    } else if (
      dmg > 0 &&
      defAb === 'gelofaccia' &&
      (input.move.category === 'Physical' || input.move.category === 'Special')
    ) {
      const iceFaceRes = resolveIceFaceShieldDamage(
        input.defender,
        dmg,
        input.move.category,
        input.attacker,
        rollDefenderResolved.fieldContext,
      );
      if (iceFaceRes.triggered) {
        dmg = iceFaceRes.overflowDamage;
        nextIceFaceHp = iceFaceRes.remainingShieldHp;
        if (iceFaceRes.broken) {
          setIceFaceBroken = true;
        }
        if (iceFaceRes.logText) {
          contactNotes.push(iceFaceRes.logText);
        }
      }
    }
  }

  // Corebook v3.0 ITA [p. 508]: Falsofinale non può ridurre i PS del bersaglio sotto 1 PS
  // (valutato dopo Fantasmanto/Gelofaccia e prima di Vigore/Focalnastro/Bandana).
  const isFalsofinale = input.move.id.trim().toLowerCase() === 'falsofinale';
  let falsofinaleClamped = false;
  if (
    isFalsofinale &&
    !defenderHasActiveSubstitute &&
    !input.masterOverride &&
    input.defender.currentHp >= 1
  ) {
    const maxNonLethalDmg = Math.max(0, input.defender.currentHp - 1);
    if (dmg > maxNonLethalDmg) {
      dmg = maxNonLethalDmg;
      falsofinaleClamped = true;
    }
  }

  // B.2 & B.4: Threshold abilities & reactive held items evaluated AFTER survival and skipped on Substitute
  const survivalPreview =
    !defenderHasActiveSubstitute && dmg > 0
      ? resolveOneHpSurvivalWithContext(input.defender, dmg, rollBattleCtx, {
          attacker: input.attacker,
          rng,
          isOhko: breakdown.isOhko,
          defenderFieldContext: rollDefenderResolved.fieldContext,
          attackerFieldContext: rollAttackerResolved.fieldContext,
        })
      : null;
  const hpAfter = defenderHasActiveSubstitute
    ? input.defender.currentHp
    : (survivalPreview?.resultingHp ?? Math.max(0, input.defender.currentHp - dmg));

  const emergencyExit = defenderHasActiveSubstitute
    ? { triggerDefenderPivot: false as const, logText: undefined }
    : checkEmergencyExitTrigger(
        input.defender,
        input.defender.currentHp,
        hpAfter,
        defenderMaxHp,
        rollDefenderResolved.fieldContext,
      );
  if (emergencyExit.triggerDefenderPivot && emergencyExit.logText) {
    contactNotes.push(emergencyExit.logText);
  }

  const defenderStatBoosts: Partial<StatModifiers> = {};
  const defenderBoostChannels: DetailedStatModifiers = {};
  let defenderStatBoostsStacking = false;
  let setThermalExchangeTriggered: boolean | undefined;
  let popDefenderAirBalloon: boolean | undefined;
  let consumeDefenderWeaknessPolicy: boolean | undefined;

  const recordDefenderStatBoost = (
    stat: keyof StatModifiers,
    delta: number,
    stacking = false,
  ) => {
    if (!delta) return;
    const res = applyNonStackingStatChange(
      defenderBoostChannels,
      stat,
      delta,
      0,
      stacking ? { stacking: true } : undefined,
    );
    defenderBoostChannels[stat] = res.next[stat];
    if (res.netValue !== 0) {
      defenderStatBoosts[stat] = res.netValue;
    } else {
      delete defenderStatBoosts[stat];
    }
    if (stacking) {
      defenderStatBoostsStacking = true;
    }
  };

  if (!defenderHasActiveSubstitute) {
    const effectiveMoveType = getEffectiveMoveType(
      input.move,
      effectiveWeatherForRoll,
      input.terrain,
      input.attackerTransform,
    );
    if (dmg > 0 && effectiveMoveType === 'Dark' && defAb === 'giustizia') {
      recordDefenderStatBoost('strength', 1, true);
      contactNotes.push(`Giustizia (${input.defender.nickname}): +1 Forza!`);
    }
    if (
      effectiveMoveType === 'Fire' &&
      defAb === 'termoscambio' &&
      !input.defender.thermalExchangeTriggered
    ) {
      recordDefenderStatBoost('strength', 1);
      setThermalExchangeTriggered = true;
      contactNotes.push(
        `Termoscambio (${input.defender.nickname}): +1 Forza al primo colpo Fuoco!`,
      );
    }
    const threshold = Math.floor(defenderMaxHp / 2);
    const crossedHalf =
      input.defender.currentHp > threshold && hpAfter > 0 && hpAfter <= threshold;
    if (crossedHalf && defAb === 'iraguscio') {
      recordDefenderStatBoost('strength', 1);
      recordDefenderStatBoost('special', 1);
      recordDefenderStatBoost('dexterity', 1);
      recordDefenderStatBoost('defense', -1);
      recordDefenderStatBoost('spDefense', -1);
      contactNotes.push(
        `Iraguscio (${input.defender.nickname}): +1 For/Spe/Des, −1 Dif/Dif.Sp.!`,
      );
    } else if (crossedHalf && defAb === 'furore') {
      recordDefenderStatBoost('special', 2);
      contactNotes.push(`Furore (${input.defender.nickname}): +2 Speciale!`);
    }

    // Blocco 2.3-C: Strumenti Tenuti reattivi al danno diretto (Palloncino, Vulneropolizza)
    const defenderHeldAny = isHeldItemActive(input.defender)
      ? getHeldItemEffect(input.defender.heldItem, input.itemsMap)
      : undefined;
    if (dmg > 0 && defenderHeldAny?.airBalloon) {
      popDefenderAirBalloon = true;
      contactNotes.push(
        `Palloncino (${input.defender.nickname}): scoppia al primo danno diretto subito!`,
      );
    }
    if (
      dmg > 0 &&
      pureTypeModifier > 0 &&
      hpAfter > 0 &&
      defenderHeldAny?.weaknessPolicy
    ) {
      consumeDefenderWeaknessPolicy = true;
      const strRes = resolveStatChangeWithAbilities({
        target: input.defender,
        source: input.defender,
        stat: 'strength',
        delta: 1,
        isSelfInflicted: true,
      });
      const spcRes = resolveStatChangeWithAbilities({
        target: input.defender,
        source: input.defender,
        stat: 'special',
        delta: 1,
        isSelfInflicted: true,
      });
      if (strRes.effectiveDelta !== 0) {
        recordDefenderStatBoost('strength', strRes.effectiveDelta);
      }
      if (spcRes.effectiveDelta !== 0) {
        recordDefenderStatBoost('special', spcRes.effectiveDelta);
      }
      const fmt = (n: number) => (n > 0 ? `+${n}` : `${n}`);
      const invertedTag = strRes.inverted || spcRes.inverted ? ' (Inversione!)' : '';
      contactNotes.push(
        `Vulneropolizza (${input.defender.nickname}): consumata, ${fmt(strRes.effectiveDelta)} Forza / ${fmt(spcRes.effectiveDelta)} Speciale${invertedTag}!`,
      );
    }
  }

  const contactAbilityNote =
    contactNotes.length > 0 ? contactNotes.join(' • ') : undefined;

  const appendSharedPostRollSummaryTags = (target: string[]) => {
    if (typeModifierApplied !== 0) {
      target.push(
        `(${typeModifierApplied > 0 ? '+' : ''}${typeModifierApplied} ${
          breakdown.typeEffectiveness.labelIt
        })`,
      );
    }
    for (const tag of postRollAbilityTags) {
      target.push(tag);
    }
    if (holdBackApplied) {
      if (infatuatedHoldBackActive) {
        target.push('(Infatuazione: Trattenuto ½, no critico/effetti)');
      } else if (input.holdBackHalf) {
        target.push('(Trattenuto ½)');
      }
    }
    if (screenReduction > 0) target.push('(−1 Schermo)');
    if (vulnerabilityExtraDamage > 0) {
      target.push(`(+${vulnerabilityExtraDamage} Vulnerabilità)`);
    }
    if (shieldReductionApplied > 0) {
      target.push(`(−${shieldReductionApplied} Scudo)`);
    }
    if (prismArmorApplied) target.push('(−2 Scudoprisma)');
    if (weatherFinalReduction > 0) {
      target.push(`(−${weatherFinalReduction} Meteo)`);
    }
    if (envFinalReduction > 0) {
      target.push(`(−${envFinalReduction} Ambiente)`);
    }
    if (cappedByMaxDamage) target.push(`(cap ${breakdown.maxDamageCap} PS)`);
    if (setDisguiseBroken) target.push('(Fantasmanto rotto)');
    if (setIceFaceBroken) {
      target.push('(Gelofaccia rotto)');
    } else if (nextIceFaceHp !== undefined) {
      target.push(`(Gelofaccia: ${nextIceFaceHp} PS rimasti)`);
    }
    if (falsofinaleClamped) {
      target.push('(Falsofinale: lascia almeno 1 PS)');
    }
    if (popDefenderAirBalloon) target.push('(Palloncino scoppiato)');
    if (consumeDefenderWeaknessPolicy) target.push('(Vulneropolizza attivata)');
  };

  let formulaSummaryText: string;
  if (isFixedDamage) {
    const fixedParts: string[] = [breakdown.formulaText];
    appendSharedPostRollSummaryTags(fixedParts);
    formulaSummaryText =
      fixedParts.length > 1
        ? `${fixedParts.join(' ')} = ${dmg} ${dmg === 1 ? 'Danno' : 'Danni'}`
        : breakdown.formulaText;
  } else {
    const parts: string[] = [
      `${breakdown.formulaText} → ${diceRoll.successes} ${
        diceRoll.successes === 1 ? 'successo' : 'successi'
      }`,
    ];
    const penaltyParts: string[] = [];
    if (breakdown.damagePainPenalty > 0) {
      penaltyParts.push(`−${breakdown.damagePainPenalty} Dolore`);
    }
    if (damageConfusionPenalty > 0) {
      penaltyParts.push(`−${damageConfusionPenalty} Confusione`);
    }
    if (damageCursedPenalty > 0) {
      penaltyParts.push(`−${damageCursedPenalty} Maledizione`);
    }
    if (penaltyParts.length > 0) {
      parts.push(`(${penaltyParts.join(', ')} = ${rolledSuccesses})`);
    }
    if (rolledSuccesses === 0) {
      parts.push('(min 1 danno base)');
    }
    if (typeMod > 0 && rolledSuccesses === 0) {
      parts.push('(Super Efficace non applicato con 0 successi)');
    }
    appendSharedPostRollSummaryTags(parts);

    formulaSummaryText = `${parts.join(' ')} = ${dmg} ${
      dmg === 1 ? 'Danno' : 'Danni'
    }`;
  }

  return {
    breakdown,
    diceRoll,
    rolledSuccesses,
    baseDamage,
    typeModifierApplied,
    finalDamage: dmg,
    damagePoolRolled: breakdown.finalDicePool,
    chanceResults,
    ...(contactAbilityNote ? { contactAbilityNote } : {}),
    ...(contactRecoilToAttacker > 0 ? { contactRecoilToAttacker } : {}),
    ...(lifeOrbRecoilToAttacker !== undefined ? { lifeOrbRecoilToAttacker } : {}),
    ...(lifeOrbNote ? { lifeOrbNote } : {}),
    ...(breakdown.applyLethalDamage
      ? { applyLethalDamage: breakdown.applyLethalDamage }
      : {}),
    ...(input.useZMove ? { isZMove: true } : {}),
    ...(breakdown.knockOffDefenderItem ? { knockOffDefenderItem: true } : {}),
    ...(setDisguiseBroken ? { setDisguiseBroken: true } : {}),
    ...(setIceFaceBroken ? { setIceFaceBroken: true } : {}),
    ...(nextIceFaceHp !== undefined ? { nextIceFaceHp } : {}),
    ...(setThermalExchangeTriggered ? { setThermalExchangeTriggered: true } : {}),
    ...(emergencyExit.triggerDefenderPivot
      ? { triggerDefenderPivot: true }
      : {}),
    ...(Object.keys(defenderStatBoosts).length > 0
      ? { defenderStatBoosts }
      : {}),
    ...(defenderStatBoostsStacking ? { defenderStatBoostsStacking: true } : {}),
    ...(popDefenderAirBalloon ? { popDefenderAirBalloon: true } : {}),
    ...(consumeDefenderWeaknessPolicy
      ? { consumeDefenderWeaknessPolicy: true }
      : {}),
    formulaSummaryText,
  };
}

export interface OneHpSurvivalResult {
  survivedAtOneHp: boolean;
  resultingHp: number;
  triggeredBy: 'sturdy' | 'focus-sash' | 'focus-band' | null;
  sturdyTriggered: boolean;
  sturdyUsedThisScene?: boolean;
  focusSashTriggered: boolean;
  focusBandTriggered?: boolean;
  consumeFocusSash: boolean;
  logNoteIt?: string;
}

function resolveOneHpSurvivalWithContext(
  defender: PokemonInstance,
  incomingDamage: number,
  battleCtx: BattleResolutionContext,
  options?: {
    attacker?: PokemonInstance | string;
    rng?: () => number;
    isOhko?: boolean;
    defenderFieldContext?: AbilityFieldContext;
    attackerFieldContext?: AbilityFieldContext;
  },
): OneHpSurvivalResult {
  const safeDamage = Number.isFinite(incomingDamage)
    ? Math.max(0, Math.floor(incomingDamage))
    : 0;
  const rawNextHp = Math.max(0, defender.currentHp - safeDamage);
  const isLethalHit =
    defender.currentHp >= 1 && (rawNextHp === 0 || Boolean(options?.isOhko));
  const activeHeldItem = isHeldItemActive(defender)
    ? defender.heldItem
    : undefined;
  const heldMeta = getHeldItemBattleMetadata(
    activeHeldItem,
    battleCtx.itemsMap,
  );

  if (isLethalHit) {
    const defenderFieldCtx =
      options?.defenderFieldContext ??
      battleCtx.forSubject(defender, battleCtx.baseFieldContext);
    const attackerFieldCtx =
      options?.attackerFieldContext ??
      (options?.attacker && typeof options.attacker === 'object'
        ? battleCtx.forSubject(options.attacker)
        : undefined);
    const effectiveDefenderAb = getDefenderEffectiveAbilityForAttack(
      options?.attacker,
      defender,
      'damage-immunity',
      defenderFieldCtx,
      attackerFieldCtx,
    );
    if (effectiveDefenderAb === 'sturdy' && !defender.sturdyUsedThisScene) {
      return {
        survivedAtOneHp: true,
        resultingHp: 1,
        triggeredBy: 'sturdy',
        sturdyTriggered: true,
        sturdyUsedThisScene: true,
        focusSashTriggered: false,
        consumeFocusSash: false,
        logNoteIt: `${defender.nickname} resiste con 1 PS grazie a Vigore (1/Scena)!`,
      };
    }
    if (heldMeta.focusSash) {
      return {
        survivedAtOneHp: true,
        resultingHp: 1,
        triggeredBy: 'focus-sash',
        sturdyTriggered: false,
        focusSashTriggered: true,
        consumeFocusSash: true,
        logNoteIt: `${defender.nickname} resiste con 1 PS grazie a Focalnastro (consumato)!`,
      };
    }
    if (heldMeta.focusBand) {
      const bandRoll = rollDicePool(1, options?.rng);
      if (bandRoll.successes >= 1) {
        return {
          survivedAtOneHp: true,
          resultingHp: 1,
          triggeredBy: 'focus-band',
          sturdyTriggered: false,
          focusSashTriggered: false,
          focusBandTriggered: true,
          consumeFocusSash: false,
          logNoteIt: `${defender.nickname} resiste con 1 PS grazie a Bandana (${bandRoll.dice[0]} su 1d6)!`,
        };
      }
    }
  }

  return {
    survivedAtOneHp: false,
    resultingHp: options?.isOhko ? 0 : rawNextHp,
    triggeredBy: null,
    sturdyTriggered: false,
    focusSashTriggered: false,
    consumeFocusSash: false,
  };
}

/**
 * Corebook 3.0 ITA (pp. 131, Abilità Vigore):
 * - Vigore (Sturdy): once per Scene (`!sturdyUsedThisScene`), if lethal damage
 *   (or OHKO) would reduce a Pokémon with currentHp >= 1 to 0 HP, it survives
 *   with 1 HP (ignored by Mold Breaker / Teravolt / Turboblaze and Gas Reagente [p. 566]).
 * - Focalnastro (Focus Sash): single-use from any currentHp >= 1; survives lethal
 *   damage (or OHKO) with 1 HP and is consumed.
 * - Bandana (Focus Band): from any currentHp >= 1, roll 1 d6 on lethal damage;
 *   on success (4-6) the Pokémon survives with 1 HP (not consumed).
 */
export function resolveOneHpSurvival(
  defender: PokemonInstance,
  _defenderSpecies: PokemonSpecies,
  incomingDamage: number,
  _defenseMode: DefenseRuleMode,
  options?: {
    attacker?: PokemonInstance | string;
    itemsMap?: Record<string, ItemData>;
    rng?: () => number;
    isOhko?: boolean;
    fieldContext?: AbilityFieldContext;
    activePokemon?: readonly (PokemonInstance | null | undefined)[];
    battleContext?: BattleResolutionContext;
  },
): OneHpSurvivalResult {
  const battleCtx =
    options?.battleContext ??
    createBattleResolutionContext({
      activePokemon: options?.activePokemon,
      fallbackActivePokemon: [
        defender,
        ...(options?.attacker && typeof options.attacker === 'object'
          ? [options.attacker]
          : []),
      ],
      fieldContext: options?.fieldContext,
      itemsMap: options?.itemsMap,
    });
  return resolveOneHpSurvivalWithContext(defender, incomingDamage, battleCtx, {
    attacker: options?.attacker,
    rng: options?.rng,
    isOhko: options?.isOhko,
    defenderFieldContext: options?.fieldContext
      ? battleCtx.forSubject(defender, options.fieldContext)
      : undefined,
  });
}

export function applyDamageToPokemon(
  pokemon: PokemonInstance,
  species: PokemonSpecies,
  damage: number,
  defenseMode: DefenseRuleMode,
  options?: {
    attacker?: PokemonInstance | string;
    isLethal?: boolean;
    isOhko?: boolean;
    itemsMap?: Record<string, ItemData>;
    rng?: () => number;
    bypassSubstitute?: boolean;
    fieldContext?: AbilityFieldContext;
    activePokemon?: readonly (PokemonInstance | null | undefined)[];
    battleContext?: BattleResolutionContext;
  },
): {
  updatedPokemon: PokemonInstance;
  actualDamage: number;
  fainted: boolean;
  focusSashTriggered?: boolean;
  focusBandTriggered?: boolean;
  sturdyTriggered?: boolean;
  sturdyUsedThisScene?: boolean;
  consumeFocusSash?: boolean;
  survivalNoteIt?: string;
  absorbedBySubstitute?: boolean;
  substituteBroken?: boolean;
  remainingSubstituteHp?: number;
  absorbedByDynamaxExtraHp?: number;
  remainingDynamaxExtraHp?: number;
} {
  const safeDamage = Number.isFinite(damage)
    ? Math.max(0, Math.floor(damage))
    : 0;

  if ((pokemon.substituteHp ?? 0) > 0 && !options?.bypassSubstitute) {
    const subRes = absorbDamageWithSubstitute(pokemon, safeDamage, {
      bypassSubstitute: false,
    });
    if (subRes.absorbedBySubstitute) {
      const derived = calculateDerivedStats(
        subRes.updatedDefender,
        species,
        defenseMode,
      );
      return {
        updatedPokemon: subRes.updatedDefender,
        actualDamage: 0,
        fainted: derived.pain.fainted,
        absorbedBySubstitute: true,
        substituteBroken: subRes.substituteBroken,
        remainingSubstituteHp: subRes.remainingSubstituteHp,
        ...(subRes.noteIt ? { survivalNoteIt: subRes.noteIt } : {}),
      };
    }
  }

  // Corebook v3.0 ITA [p. 616]: i PS extra Dynamax/Gigamax fungono da riserva scudo
  // assorbita dopo il Sostituto e prima dei PS normali; azzerata -> rimossa (mai undefined).
  const currentExtraHp =
    typeof pokemon.dynamaxExtraHp === 'number' &&
    Number.isFinite(pokemon.dynamaxExtraHp)
      ? Math.max(0, Math.floor(pokemon.dynamaxExtraHp))
      : 0;
  let workingPokemon = pokemon;
  let remainingDamage = safeDamage;
  let absorbedByDynamaxExtraHp = 0;
  let remainingDynamaxExtraHp: number | undefined;

  if (currentExtraHp > 0 && remainingDamage > 0) {
    absorbedByDynamaxExtraHp = Math.min(currentExtraHp, remainingDamage);
    const nextExtraHp = currentExtraHp - absorbedByDynamaxExtraHp;
    remainingDamage -= absorbedByDynamaxExtraHp;
    workingPokemon = { ...pokemon };
    if (nextExtraHp > 0) {
      workingPokemon.dynamaxExtraHp = nextExtraHp;
      remainingDynamaxExtraHp = nextExtraHp;
    } else {
      delete workingPokemon.dynamaxExtraHp;
      remainingDynamaxExtraHp = 0;
    }

    if (remainingDamage === 0) {
      const derived = calculateDerivedStats(workingPokemon, species, defenseMode);
      return {
        updatedPokemon: workingPokemon,
        actualDamage: 0,
        fainted: derived.pain.fainted,
        absorbedByDynamaxExtraHp,
        remainingDynamaxExtraHp,
      };
    }
  }

  const applyBattleCtx =
    options?.battleContext ??
    createBattleResolutionContext({
      activePokemon: options?.activePokemon,
      fallbackActivePokemon: [
        workingPokemon,
        ...(options?.attacker && typeof options.attacker === 'object'
          ? [options.attacker]
          : []),
      ],
      fieldContext: options?.fieldContext,
      itemsMap: options?.itemsMap,
    });

  const survival = resolveOneHpSurvivalWithContext(
    workingPokemon,
    remainingDamage,
    applyBattleCtx,
    {
      attacker: options?.attacker,
      rng: options?.rng,
      isOhko: options?.isOhko,
      defenderFieldContext: options?.fieldContext
        ? applyBattleCtx.forSubject(workingPokemon, options.fieldContext)
        : undefined,
    },
  );
  const nextHp = survival.resultingHp;

  const actualDamage = Math.max(0, workingPokemon.currentHp - nextHp);
  const survivedAtOneHp = Boolean(
    survival.survivedAtOneHp ||
      survival.sturdyTriggered ||
      survival.focusSashTriggered ||
      survival.focusBandTriggered,
  );
  // Corebook v3.0 ITA [p. 67]: i danni inflitti a un Pokémon esausto diventano Danni Letali;
  // le mosse Letali infliggono tutti i Danni Letali in entrata (salvo effetti di sopravvivenza a 1 PS).
  let nextLethal = workingPokemon.lethalDamage;
  if (workingPokemon.currentHp <= 0 && remainingDamage > 0) {
    nextLethal = (workingPokemon.lethalDamage ?? 0) + remainingDamage;
  } else if (options?.isLethal) {
    const lethalAdded = survivedAtOneHp ? actualDamage : remainingDamage;
    nextLethal = (workingPokemon.lethalDamage ?? 0) + lethalAdded;
  }

  const updatedPokemon: PokemonInstance = {
    ...workingPokemon,
    currentHp: nextHp,
    ...(survival.sturdyUsedThisScene ? { sturdyUsedThisScene: true } : {}),
    ...(survival.consumeFocusSash ? { itemConsumedInBattle: true } : {}),
    ...(nextLethal !== undefined ? { lethalDamage: nextLethal } : {}),
  };
  if (survival.consumeFocusSash) {
    delete updatedPokemon.heldItem;
  }

  const derived = calculateDerivedStats(updatedPokemon, species, defenseMode);
  return {
    updatedPokemon,
    actualDamage,
    fainted: derived.pain.fainted,
    focusSashTriggered: survival.focusSashTriggered,
    ...(survival.focusBandTriggered ? { focusBandTriggered: true } : {}),
    sturdyTriggered: survival.sturdyTriggered,
    ...(survival.sturdyUsedThisScene ? { sturdyUsedThisScene: true } : {}),
    consumeFocusSash: survival.consumeFocusSash,
    ...(survival.logNoteIt ? { survivalNoteIt: survival.logNoteIt } : {}),
    ...(absorbedByDynamaxExtraHp > 0
      ? {
          absorbedByDynamaxExtraHp,
          remainingDynamaxExtraHp: remainingDynamaxExtraHp ?? 0,
        }
      : {}),
  };
}

// Status labels, infliction, end-of-round processing, Freeze Ice Block, and
// recovery are extracted into ./statuses.ts and re-exported above.

// ---------------------------------------------------------------------------
// Combattimento Avanzato (Corebook 3.0 ITA pp. 67-95)
// ---------------------------------------------------------------------------

export function createEmptyBattlefield(): BattlefieldState {
  return {
    terrain: 'none',
    attackerHazards: [],
    defenderHazards: [],
    attackerScreens: [],
    defenderScreens: [],
    attackerChargingMoveId: null,
    defenderChargingMoveId: null,
    attackerMustRecharge: false,
    defenderMustRecharge: false,
  };
}

export const HAZARD_LABELS_IT: Record<EntryHazardId, string> = {
  'stealth-rock': 'Levitoroccia',
  spikes: 'Punte',
  'toxic-spikes': 'Fielepunte',
  'sticky-web': 'Rete Vischiosa',
};

export const SCREEN_LABELS_IT: Record<ScreenId, string> = {
  reflect: 'Riflesso (−1 Fis.)',
  'light-screen': 'Schermoluce (−1 Spe.)',
  'aurora-veil': 'Velaurora (−1 Tutti)',
};

/** Detects Corebook p. 86 Azione Doppia (2), Tripla (3), or Azioni Successive (5). */
export function detectMoveMultiHit(move: MoveData): 1 | 2 | 3 | 5 {
  return getMultiHitMoveMaxHits(move);
}

const CANONICAL_OUT_OF_RANGE_TWO_TURN_IDS: ReadonlySet<string> = new Set([
  'volo',
  'fossa',
  'sub',
  'rimbalzo',
  'cadutalibera',
  'spettrotuffo',
  'oscurotuffo',
]);

/** Detects Corebook pp. 80, 84 two-turn Charge / Out-of-Range / Recharge moves. */
export function detectMoveTwoTurn(
  move: MoveData,
): 'charge' | 'outOfRange' | 'recharge' | null {
  const moveId = (move.id ?? '').trim().toLowerCase();
  const txt = (move.effectIt ?? '').toLowerCase();
  if (
    CANONICAL_OUT_OF_RANGE_TWO_TURN_IDS.has(moveId) ||
    txt.includes('fuori tiro durante la carica') ||
    /\b(?:va|diventa|rimane)\s+fuori\s+tiro\b/.test(txt)
  ) {
    return 'outOfRange';
  }
  if (txt.includes('ricarica') || txt.includes('salta il turno')) {
    return 'recharge';
  }
  if (txt.includes('mossa caricata') || /\bcarica\s+energia\b/.test(txt)) {
    return 'charge';
  }
  return null;
}

/** Detects Corebook p. 85 Contraccolpo (recoil). */
export function detectMoveRecoil(move: MoveData): boolean {
  return (move.effectIt ?? '').toLowerCase().includes('contraccolpo');
}

/** Corebook p. 85: Contraccolpo ritira ogni successo inflitto come d6 verso l'utilizzatore ignorando le difese. */
export function rollRecoilDamage(
  damageDealt: number,
  rng: () => number = Math.random,
): { roll: DiceRollResult; recoilDamage: number } {
  const roll = rollDicePool(Math.max(0, Math.floor(damageDealt)), rng);
  return { roll, recoilDamage: roll.successes };
}

export interface MoveRecoilInput {
  move: MoveData;
  damageResult: Pick<DamageRollResult, 'rolledSuccesses' | 'breakdown'>;
  attacker: PokemonInstance;
  rng?: () => number;
  fieldContext?: AbilityFieldContext;
  activePokemon?: readonly (PokemonInstance | null | undefined)[];
  battleContext?: BattleResolutionContext;
  masterOverride?: boolean;
}

export interface MoveRecoilResult {
  triggered: boolean;
  blockedByMagicGuard: boolean;
  blockedByAbilityId?: 'magic-guard' | 'testadura';
  diceCount: number;
  roll: DiceRollResult | null;
  recoilDamage: number;
  notes: string[];
}

/**
 * Corebook v3.0 ITA [p. 85]: Centralizes Contraccolpo recoil resolution across all Arena paths.
 * Rolls recoil dice from raw `DamageRollResult.rolledSuccesses` (matching Life Orb parity),
 * independent of type resistances, screens, shields, or defender HP clamping.
 */
export function resolveMoveRecoilDamage(
  input: MoveRecoilInput,
): MoveRecoilResult {
  const { move, damageResult, attacker, rng = Math.random } = input;
  if (
    !detectMoveRecoil(move) ||
    damageResult.breakdown.isSupport ||
    damageResult.breakdown.immune
  ) {
    return {
      triggered: false,
      blockedByMagicGuard: false,
      diceCount: 0,
      roll: null,
      recoilDamage: 0,
      notes: [],
    };
  }

  const diceCount = Number.isFinite(damageResult.rolledSuccesses)
    ? Math.max(0, Math.floor(damageResult.rolledSuccesses))
    : 0;
  if (diceCount <= 0) {
    return {
      triggered: false,
      blockedByMagicGuard: false,
      diceCount: 0,
      roll: null,
      recoilDamage: 0,
      notes: [],
    };
  }

  const recoilBattleCtx =
    input.battleContext ??
    createBattleResolutionContext({
      activePokemon: input.activePokemon,
      fieldContext: input.fieldContext,
      masterOverride: input.masterOverride,
    });
  const attackerFieldCtx = recoilBattleCtx.forSubject(
    attacker,
    input.fieldContext ?? recoilBattleCtx.baseFieldContext,
  );
  const effectiveMasterOverride = Boolean(
    input.masterOverride ??
      input.fieldContext?.masterOverride ??
      recoilBattleCtx.masterOverride,
  );
  if (
    !effectiveMasterOverride &&
    isImmuneToRecoilDamage(attacker, attackerFieldCtx)
  ) {
    const blockedAb =
      getEffectiveAbilityId(attacker, attackerFieldCtx) === 'testadura'
        ? 'testadura'
        : 'magic-guard';
    const abilityLabel =
      blockedAb === 'testadura' ? 'Testadura' : 'Magicscudo';
    return {
      triggered: true,
      blockedByMagicGuard: blockedAb === 'magic-guard',
      blockedByAbilityId: blockedAb,
      diceCount,
      roll: null,
      recoilDamage: 0,
      notes: [
        `${attacker.nickname}: danno da Contraccolpo bloccato da ${abilityLabel}!`,
      ],
    };
  }

  const { roll, recoilDamage } = rollRecoilDamage(diceCount, rng);
  const notes =
    recoilDamage > 0
      ? [`${attacker.nickname} −${recoilDamage} PS (Contraccolpo ${diceCount} d6)`]
      : [];

  return {
    triggered: true,
    blockedByMagicGuard: false,
    diceCount,
    roll,
    recoilDamage,
    notes,
  };
}

export interface MultiHitSummary {
  hitsAttempted: number;
  hitsLanded: number;
  totalDamage: number;
  perHitLogs: string[];
  updatedDefender?: PokemonInstance;
  updatedAttacker?: PokemonInstance;
  defenderFainted?: boolean;
  attackerFainted?: boolean;
  defenderStatBoosts?: Partial<StatModifiers>;
  defenderStatBoostsStacking?: boolean;
  chanceResults?: DamageRollResult['chanceResults'];
  totalLifeOrbRecoil?: number;
  totalMoveRecoil?: number;
  totalContactRecoil?: number;
  contactStatusLogs?: string[];
  blockedByOutOfRange?: boolean;
  outOfRangeReasonIt?: string;
  isVulnerableHit?: boolean;
  willSpent?: boolean;
  willNoteIt?: string;
  willWarningIt?: string;
}

export function resolveMultiHitAttack(
  baseAccInput: AccuracyInput,
  baseDmgInput: DamageInput,
  repeatCount: number,
  typeChart: TypeChart,
  rng: () => number = Math.random,
): MultiHitSummary {
  const maxHits = Math.min(5, Math.max(1, Math.floor(repeatCount)));
  let hitsAttempted = 0;
  let hitsLanded = 0;
  let totalDamage = 0;
  let totalLifeOrbRecoil = 0;
  let totalMoveRecoil = 0;
  let totalContactRecoil = 0;
  const perHitLogs: string[] = [];
  const allChanceResults: DamageRollResult['chanceResults'] = [];
  const contactStatusLogs: string[] = [];
  let currentAttacker: PokemonInstance = { ...baseDmgInput.attacker };
  let currentDefender: PokemonInstance = { ...baseDmgInput.defender };
  const masterOverride = Boolean(
    baseAccInput.masterOverride || baseDmgInput.masterOverride,
  );
  let isVulnerableHit = false;

  // Corebook v3.0 ITA [p. 84, 87]: verifica Fuori Tiro prima di tirare i colpi Multi-Colpo
  if (currentDefender.outOfRange) {
    const oorCheck = checkOutOfRangeIntangibility(
      currentDefender,
      baseDmgInput.move,
      { attacker: currentAttacker },
    );
    if (!oorCheck.canHit && !masterOverride) {
      const reasonIt =
        oorCheck.reasonIt ??
        `${currentDefender.nickname} è Fuori Tiro (${currentDefender.outOfRange.moveNameIt}): ${baseDmgInput.move.nameIt} manca il bersaglio [p. 84].`;
      return {
        hitsAttempted: 1,
        hitsLanded: 0,
        totalDamage: 0,
        perHitLogs: [reasonIt],
        updatedDefender: currentDefender,
        updatedAttacker: currentAttacker,
        defenderFainted: currentDefender.currentHp <= 0,
        attackerFainted: currentAttacker.currentHp <= 0,
        blockedByOutOfRange: true,
        outOfRangeReasonIt: reasonIt,
        willSpent: false,
        ...(baseDmgInput.move.costsWillPoint
          ? {
              willNoteIt: `${currentAttacker.nickname} non spende Punti Volontà per ${baseDmgInput.move.nameIt} (bersaglio Fuori Tiro [p. 82, 84]).`,
            }
          : {}),
      };
    }
    if (oorCheck.isVulnerableHit && !masterOverride) {
      isVulnerableHit = true;
    }
  }
  let currentDefenderModifiers: StatModifiers = {
    ...(baseDmgInput.defenderModifiers ?? {}),
  };
  let currentDefenderModifierChannels: DetailedStatModifiers = {};
  const accumulatedDefenderStatBoosts: Partial<StatModifiers> = {};
  const accumulatedDefenderBoostChannels: DetailedStatModifiers = {};
  let anyDefenderStatBoostStacking = false;
  const multiHitBattleCtx = createBattleResolutionContext({
    activePokemon: baseDmgInput.activePokemon,
    fallbackActivePokemon: [baseDmgInput.attacker, baseDmgInput.defender],
    fieldContext: baseDmgInput.fieldContext,
    itemsMap: baseDmgInput.itemsMap,
    weather: baseDmgInput.weather,
    terrain: baseDmgInput.terrain,
    envChallenge: baseDmgInput.envChallenge,
    attackerTransform: baseDmgInput.attackerTransform,
    defenderTransform: baseDmgInput.defenderTransform,
    masterOverride: baseDmgInput.masterOverride,
  });
  const multiHitAttackerFieldCtx = multiHitBattleCtx.forSubject(
    baseDmgInput.attacker,
    baseDmgInput.fieldContext,
  );
  const bypassSubstitute = doesMoveBypassSubstitute(
    baseDmgInput.move,
    baseDmgInput.attacker,
    undefined,
    multiHitAttackerFieldCtx,
  );

  for (let i = 0; i < maxHits; i++) {
    if (currentDefender.currentHp <= 0 || currentAttacker.currentHp <= 0) {
      break;
    }
    hitsAttempted += 1;
    const hitIndex = i + 1;
    const actionNumber = Math.min(5, baseAccInput.actionNumber + i);
    const acc = rollAccuracy(
      {
        ...baseAccInput,
        attacker: currentAttacker,
        defender: currentDefender,
        actionNumber,
        hitIndex,
      },
      rng,
    );
    if (!acc.hit) {
      perHitLogs.push(
        `Colpo ${i + 1} (Az.${actionNumber}): Mancato (${acc.netSuccesses}/${acc.breakdown.requiredSuccesses}).`,
      );
      continue;
    }
    hitsLanded += 1;
    const dmg = rollDamage(
      {
        ...baseDmgInput,
        attacker: currentAttacker,
        defender: currentDefender,
        defenderModifiers: currentDefenderModifiers,
        isCriticalHit: acc.isCriticalHit,
        hitIndex,
      },
      typeChart,
      rng,
    );

    if (dmg.setDisguiseBroken) {
      currentDefender = { ...currentDefender, disguiseBroken: true };
    }
    if (dmg.nextIceFaceHp !== undefined || dmg.setIceFaceBroken) {
      currentDefender = {
        ...currentDefender,
        ...(dmg.nextIceFaceHp !== undefined ? { iceFaceHp: dmg.nextIceFaceHp } : {}),
        ...(dmg.setIceFaceBroken
          ? { iceFaceBroken: true, iceFaceHp: 0, iceFaceHailRounds: 0 }
          : {}),
      };
    }
    if (dmg.setThermalExchangeTriggered) {
      currentDefender = { ...currentDefender, thermalExchangeTriggered: true };
    }
    if (dmg.popDefenderAirBalloon) {
      const popped: PokemonInstance = {
        ...currentDefender,
        itemConsumedInBattle: true,
      };
      delete popped.heldItem;
      currentDefender = popped;
    }
    if (dmg.consumeDefenderWeaknessPolicy) {
      const consumed: PokemonInstance = {
        ...currentDefender,
        itemConsumedInBattle: true,
      };
      delete consumed.heldItem;
      currentDefender = consumed;
    }
    if (dmg.defenderStatBoosts) {
      const isStacking = Boolean(dmg.defenderStatBoostsStacking);
      if (isStacking) {
        anyDefenderStatBoostStacking = true;
      }
      for (const [statKey, delta] of Object.entries(
        dmg.defenderStatBoosts,
      ) as Array<[keyof StatModifiers, number | undefined]>) {
        if (typeof delta !== 'number' || delta === 0) continue;
        const accBoostRes = applyNonStackingStatChange(
          accumulatedDefenderBoostChannels,
          statKey,
          delta,
          0,
          isStacking ? { stacking: true } : undefined,
        );
        accumulatedDefenderBoostChannels[statKey] = accBoostRes.next[statKey];
        if (accBoostRes.netValue !== 0) {
          accumulatedDefenderStatBoosts[statKey] = accBoostRes.netValue;
        } else {
          delete accumulatedDefenderStatBoosts[statKey];
        }
        const statRes = applyNonStackingStatChange(
          currentDefenderModifierChannels,
          statKey,
          delta,
          currentDefenderModifiers[statKey] ?? 0,
          isStacking ? { stacking: true } : undefined,
        );
        currentDefenderModifierChannels = statRes.next;
        if (statRes.changed) {
          currentDefenderModifiers = {
            ...currentDefenderModifiers,
            [statKey]: statRes.netValue,
          };
        }
      }
    }

    const applied = applyDamageToPokemon(
      currentDefender,
      baseDmgInput.defenderSpecies,
      dmg.finalDamage,
      baseDmgInput.defenseMode,
      {
        attacker: currentAttacker,
        itemsMap: baseDmgInput.itemsMap,
        rng,
        bypassSubstitute,
        isLethal:
          baseDmgInput.useZMove && !baseDmgInput.masterOverride
            ? false
            : baseDmgInput.move.isLethal || Boolean(dmg.applyLethalDamage),
        isOhko: dmg.breakdown.isOhko,
        battleContext: multiHitBattleCtx,
      },
    );
    currentDefender = applied.updatedPokemon;
    totalDamage += applied.actualDamage;

    const notes: string[] = [];
    if (dmg.setDisguiseBroken) notes.push('Fantasmanto rotto');
    if (dmg.setIceFaceBroken) {
      notes.push('Gelofaccia rotto');
    } else if (dmg.nextIceFaceHp !== undefined) {
      notes.push(`Gelofaccia (${dmg.nextIceFaceHp} PS rimasti)`);
    }
    if (dmg.consumeDefenderWeaknessPolicy) {
      const fmt = (n: number) => (n > 0 ? `+${n}` : `${n}`);
      const wpParts: string[] = [];
      if (
        typeof dmg.defenderStatBoosts?.strength === 'number' &&
        dmg.defenderStatBoosts.strength !== 0
      ) {
        wpParts.push(`${fmt(dmg.defenderStatBoosts.strength)} Forza`);
      }
      if (
        typeof dmg.defenderStatBoosts?.special === 'number' &&
        dmg.defenderStatBoosts.special !== 0
      ) {
        wpParts.push(`${fmt(dmg.defenderStatBoosts.special)} Speciale`);
      }
      notes.push(
        wpParts.length > 0
          ? `Vulneropolizza attivata (${wpParts.join(', ')})`
          : 'Vulneropolizza attivata',
      );
    }
    if (applied.absorbedBySubstitute) {
      notes.push(
        applied.substituteBroken
          ? 'Sostituto distrutto'
          : 'Assorbito da Sostituto',
      );
    }
    if (applied.survivalNoteIt && !applied.absorbedBySubstitute) {
      notes.push(applied.survivalNoteIt);
    }

    // Corebook v3.0 [p. 86, 458]: Collect per-hit chance dice outcomes
    if (dmg.chanceResults && dmg.chanceResults.length > 0) {
      for (const ch of dmg.chanceResults) {
        allChanceResults.push(ch);
        if (ch.roll.triggered) {
          notes.push(`Opportunità: ${ch.descriptionIt}`);
        }
      }
    }

    // Life Orb recoil per hit
    const lifeOrbRecoil = dmg.lifeOrbRecoilToAttacker ?? 0;
    if (lifeOrbRecoil > 0) {
      currentAttacker = {
        ...currentAttacker,
        currentHp: Math.max(0, currentAttacker.currentHp - lifeOrbRecoil),
      };
      totalLifeOrbRecoil += lifeOrbRecoil;
      notes.push(
        `${currentAttacker.nickname} −${lifeOrbRecoil} PS (Assorbisfera)`,
      );
    }

    // Corebook v3.0 [p. 85]: Contraccolpo (move recoil) per hit
    const moveRecoil = resolveMoveRecoilDamage({
      move: baseDmgInput.move,
      damageResult: dmg,
      attacker: currentAttacker,
      rng,
      battleContext: multiHitBattleCtx,
      fieldContext: multiHitBattleCtx.forSubject(
        currentAttacker,
        baseDmgInput.fieldContext,
      ),
      masterOverride: baseDmgInput.masterOverride,
    });
    if (moveRecoil.recoilDamage > 0) {
      currentAttacker = {
        ...currentAttacker,
        currentHp: Math.max(
          0,
          currentAttacker.currentHp - moveRecoil.recoilDamage,
        ),
      };
      totalMoveRecoil += moveRecoil.recoilDamage;
    }
    if (moveRecoil.notes.length > 0) {
      notes.push(...moveRecoil.notes);
    }

    // Contact recoil (Rocky Helmet / Rough Skin / Iron Barbs) per hit
    const contactRecoil = dmg.contactRecoilToAttacker ?? 0;
    if (contactRecoil > 0) {
      currentAttacker = {
        ...currentAttacker,
        currentHp: Math.max(0, currentAttacker.currentHp - contactRecoil),
      };
      totalContactRecoil += contactRecoil;
      notes.push(
        `${currentAttacker.nickname} −${contactRecoil} PS (Contatto)`,
      );
    }

    // Contact status abilities (Statico, Corpodifuoco, Velenopunto, Spargispora, etc.) per hit
    if (!applied.absorbedBySubstitute) {
      const contactStatusRes = resolveContactStatusAbilities({
        attacker: currentAttacker,
        defender: currentDefender,
        attackerTypes: baseDmgInput.attackerSpecies.types,
        defenderTypes: baseDmgInput.defenderSpecies.types,
        move: baseDmgInput.move,
        itemsMap: baseDmgInput.itemsMap,
        activePokemon: baseDmgInput.activePokemon,
        weather: baseDmgInput.weather,
        masterOverride: baseDmgInput.masterOverride,
        rng,
      });
      if (contactStatusRes.updatedAttacker) {
        currentAttacker = contactStatusRes.updatedAttacker;
      }
      if (contactStatusRes.updatedDefender) {
        currentDefender = contactStatusRes.updatedDefender;
      }
      if (contactStatusRes.attackerStatus) {
        const stRes = inflictStatus(
          currentAttacker,
          baseDmgInput.attackerSpecies,
          contactStatusRes.attackerStatus,
          {
            sourcePokemon: currentDefender,
            attackerAbility: currentDefender,
            itemsMap: baseDmgInput.itemsMap,
            terrain: baseDmgInput.terrain,
            weather: baseDmgInput.weather,
            activeTransform: baseDmgInput.attackerTransform,
            masterOverride: baseDmgInput.masterOverride,
            fieldContext: multiHitBattleCtx.forSubject(
              currentAttacker,
              baseDmgInput.fieldContext,
            ),
            battleContext: multiHitBattleCtx,
          },
        );
        if (!stRes.blockedReason) {
          currentAttacker = stRes.updatedPokemon;
        }
      }
      if (contactStatusRes.defenderStatus) {
        const stRes = inflictStatus(
          currentDefender,
          baseDmgInput.defenderSpecies,
          contactStatusRes.defenderStatus,
          {
            sourcePokemon: currentAttacker,
            attackerAbility: currentAttacker,
            itemsMap: baseDmgInput.itemsMap,
            terrain: baseDmgInput.terrain,
            weather: baseDmgInput.weather,
            activeTransform: baseDmgInput.defenderTransform,
            masterOverride: baseDmgInput.masterOverride,
            fieldContext: multiHitBattleCtx.forSubject(currentDefender),
            battleContext: multiHitBattleCtx,
          },
        );
        if (!stRes.blockedReason) {
          currentDefender = stRes.updatedPokemon;
        }
      }
      if (contactStatusRes.logs.length > 0) {
        contactStatusLogs.push(...contactStatusRes.logs);
        notes.push(...contactStatusRes.logs);
      }
    }

    if (!applied.absorbedBySubstitute && currentDefender.currentHp > 0) {
      const berry = tryTriggerHeldBerry(
        currentDefender,
        baseDmgInput.defenderSpecies,
        baseDmgInput.defenseMode,
        baseDmgInput.itemsMap,
        {
          opposingPokemon: [currentAttacker],
          envChallenge: baseDmgInput.envChallenge,
          masterOverride: baseDmgInput.masterOverride,
        },
      );
      if (berry.triggered) {
        currentDefender = berry.updatedPokemon;
        if (berry.logText) notes.push(berry.logText);
      } else if (berry.logText) {
        notes.push(berry.logText);
      }
    }

    const noteSuffix = notes.length > 0 ? ` [${notes.join('; ')}]` : '';
    perHitLogs.push(
      `Colpo ${i + 1} (Az.${actionNumber}): Colpisce${
        acc.isCriticalHit ? ' (CRIT!)' : ''
      } → ${applied.actualDamage} danni${noteSuffix}.`,
    );

    if (currentDefender.currentHp <= 0) {
      perHitLogs.push(
        `${currentDefender.nickname} cade K.O. al colpo ${i + 1}: sequenza interrotta.`,
      );
      break;
    }
    if (currentAttacker.currentHp <= 0) {
      perHitLogs.push(
        `${currentAttacker.nickname} cade K.O. per contraccolpo al colpo ${i + 1}: sequenza interrotta.`,
      );
      break;
    }
  }

  // Corebook v3.0 ITA [p. 82]: spesa Punto Volontà su Mossa Multi-Colpo solo se almeno un colpo va a segno
  let willSpent = false;
  let willNoteIt: string | undefined;
  let willWarningIt: string | undefined;
  if (baseDmgInput.move.costsWillPoint) {
    if (hitsLanded <= 0) {
      willNoteIt = `${currentAttacker.nickname} non spende Punti Volontà per ${baseDmgInput.move.nameIt} (nessun colpo andato a segno [p. 82]).`;
    } else if (currentAttacker.currentWill > 0) {
      const spendRes = spendMoveWillPoint(currentAttacker, baseDmgInput.move);
      currentAttacker = spendRes.updatedPokemon;
      willSpent = spendRes.spent;
      willNoteIt = spendRes.noteIt;
    } else if (masterOverride) {
      willWarningIt = `⚠️ Override Master: ${currentAttacker.nickname} attiva ${baseDmgInput.move.nameIt} con 0 PV (Costo Punto Volontà ignorato [p. 82]).`;
    } else {
      willWarningIt = `⚠️ ${currentAttacker.nickname} ha 0 Punti Volontà per ${baseDmgInput.move.nameIt} (Override Master disponibile [p. 82]).`;
    }
  }

  return {
    hitsAttempted,
    hitsLanded,
    totalDamage,
    perHitLogs,
    updatedDefender: currentDefender,
    updatedAttacker: currentAttacker,
    defenderFainted: currentDefender.currentHp <= 0,
    attackerFainted: currentAttacker.currentHp <= 0,
    ...(isVulnerableHit ? { isVulnerableHit: true } : {}),
    ...(baseDmgInput.move.costsWillPoint ? { willSpent } : {}),
    ...(willNoteIt ? { willNoteIt } : {}),
    ...(willWarningIt ? { willWarningIt } : {}),
    ...(Object.keys(accumulatedDefenderStatBoosts).length > 0
      ? { defenderStatBoosts: accumulatedDefenderStatBoosts }
      : {}),
    ...(anyDefenderStatBoostStacking
      ? { defenderStatBoostsStacking: true }
      : {}),
    ...(allChanceResults.length > 0 ? { chanceResults: allChanceResults } : {}),
    ...(totalLifeOrbRecoil > 0 ? { totalLifeOrbRecoil } : {}),
    ...(totalMoveRecoil > 0 ? { totalMoveRecoil } : {}),
    ...(totalContactRecoil > 0 ? { totalContactRecoil } : {}),
    ...(contactStatusLogs.length > 0 ? { contactStatusLogs } : {}),
  };
}

export interface EntryHazardSwitchResult {
  updatedPokemon: PokemonInstance;
  totalDamage: number;
  dexModifierDelta: number;
  clearedToxicSpikes?: boolean;
  events: string[];
}

function resolveEntryHazardsWithContext(
  pokemon: PokemonInstance,
  species: PokemonSpecies,
  hazards: EntryHazardId[],
  typeChart: TypeChart,
  battleCtx: BattleResolutionContext,
  rng?: () => number,
): EntryHazardSwitchResult {
  if (
    (hazards.length === 0 && battleCtx.envChallenge !== 'minefield') ||
    pokemon.currentHp <= 0
  ) {
    return {
      updatedPokemon: pokemon,
      totalDamage: 0,
      dexModifierDelta: 0,
      clearedToxicSpikes: false,
      events: [],
    };
  }

  const itemActive = isHeldItemActive(pokemon) && !pokemon.itemConsumedInBattle;
  const activeHeldItem = itemActive ? pokemon.heldItem : undefined;
  const held = activeHeldItem
    ? getHeldItemEffect(activeHeldItem, battleCtx.itemsMap)
    : undefined;
  if (held?.heavyDutyBoots) {
    return {
      updatedPokemon: pokemon,
      totalDamage: 0,
      dexModifierDelta: 0,
      clearedToxicSpikes: false,
      events: [
        `${pokemon.nickname} ignora le trappole grazie agli Scarponi Robusti.`,
      ],
    };
  }

  const activeTransform = battleCtx.activeTransform ?? undefined;
  const effectiveTypes: PokemonType[] =
    activeTransform?.kind === 'terastallize' && activeTransform.teraType
      ? [activeTransform.teraType]
      : species.types;
  const effectiveSpecies: PokemonSpecies =
    effectiveTypes === species.types
      ? species
      : { ...species, types: effectiveTypes as PokemonSpecies['types'] };

  const resolvedFieldCtx = battleCtx.forSubject(
    pokemon,
    battleCtx.baseFieldContext,
  );
  const isAirborne = !isPokemonGrounded(pokemon, effectiveTypes, {
    activeTransform,
    itemsMap: battleCtx.itemsMap,
    fieldContext: resolvedFieldCtx,
  });
  const isMagicGuard = isImmuneToIndirectDamage(pokemon, resolvedFieldCtx);
  const isWonderGuard =
    getEffectiveAbilityId(pokemon, resolvedFieldCtx) === 'magidifesa';
  const immuneToHazardDamage = isMagicGuard || isWonderGuard;

  let current: PokemonInstance = { ...pokemon };
  let totalDamage = 0;
  let dexModifierDelta = 0;
  let processedToxicSpikes = false;
  const events: string[] = [];

  for (const hz of hazards) {
    if (current.currentHp <= 0) break;

    if (hz === 'stealth-rock') {
      if (immuneToHazardDamage) {
        events.push(
          `${pokemon.nickname} ignora il danno di Levitoroccia (${
            isMagicGuard ? 'Magicscudo' : 'Magidifesa'
          }).`,
        );
        continue;
      }
      const rockEff = getTypeEffectiveness(
        'Rock',
        effectiveTypes,
        typeChart,
        getEffectiveAbilityId(current, resolvedFieldCtx),
        activeHeldItem,
      );
      // Corebook 3.0 (P1-D09): Levitoroccia può essere ridotta a 0 danni in caso di resistenza alla Roccia
      const rawDmg = rockEff.immune ? 0 : Math.max(0, 1 + rockEff.modifier);
      if (rawDmg <= 0) {
        events.push(`${pokemon.nickname} resiste a Levitoroccia (0 danni).`);
        continue;
      }
      const actualDmg = Math.min(current.currentHp, rawDmg);
      current = {
        ...current,
        currentHp: Math.max(0, current.currentHp - actualDmg),
      };
      totalDamage += actualDmg;
      events.push(
        `${pokemon.nickname} subisce ${actualDmg} ${
          actualDmg === 1 ? 'danno' : 'danni'
        } da Levitoroccia.`,
      );
      if (current.currentHp <= 0) break;
    } else if (hz === 'spikes' && !isAirborne) {
      if (immuneToHazardDamage) {
        events.push(
          `${pokemon.nickname} ignora il danno di Punte (${
            isMagicGuard ? 'Magicscudo' : 'Magidifesa'
          }).`,
        );
        continue;
      }
      const actualDmg = Math.min(current.currentHp, 1);
      current = {
        ...current,
        currentHp: Math.max(0, current.currentHp - actualDmg),
      };
      totalDamage += actualDmg;
      events.push(`${pokemon.nickname} subisce ${actualDmg} danno da Punte.`);
      if (current.currentHp <= 0) break;
    } else if (hz === 'toxic-spikes' && !isAirborne && !processedToxicSpikes) {
      // Corebook 3.0 (P1-D09): nessuno strato cumulabile e nessuna rimozione da parte dei tipo Veleno.
      // Chi entra subisce Avvelenamento (poison) + 1 Dado Opportunità: se esce 6, subisce Intossicazione (badlyPoisoned).
      processedToxicSpikes = true;
      const chance = rollChanceDice(1, rng ?? Math.random);
      const targetStatus: StatusAilmentId = chance.triggered
        ? 'badlyPoisoned'
        : 'poison';
      const st = inflictStatus(current, effectiveSpecies, targetStatus, {
        activeTransform,
        terrain: battleCtx.terrain,
        weather: battleCtx.weather,
        itemsMap: battleCtx.itemsMap,
        fieldContext: resolvedFieldCtx,
        masterOverride: battleCtx.masterOverride,
        battleContext: battleCtx,
      });
      if (st.appliedId) {
        current = st.updatedPokemon;
        totalDamage += st.immediateDamage;
        events.push(
          st.appliedId === 'badlyPoisoned'
            ? `${pokemon.nickname} subisce Intossicazione da Fielepunte (Dado Opportunità riuscito)!`
            : `${pokemon.nickname} viene avvelenato da Fielepunte.`,
        );
        if (current.currentHp <= 0) break;
      } else if (st.blockedReason && battleCtx.terrain === 'misty') {
        events.push(st.blockedReason);
      }
    } else if (hz === 'sticky-web' && !isAirborne) {
      const webRes = resolveStatChangeWithAbilities({
        target: current,
        stat: 'dexterity',
        delta: -1,
        isSelfInflicted: false,
        fieldContext: resolvedFieldCtx,
      });
      if (webRes.blocked) {
        events.push(
          `${pokemon.nickname} ignora Rete Vischiosa (${webRes.reasonIt ?? 'Abilità'}).`,
        );
      } else {
        dexModifierDelta = webRes.effectiveDelta;
        events.push(
          webRes.inverted
            ? `${pokemon.nickname} ottiene +1 Destrezza da Rete Vischiosa (Inversione)!`
            : `${pokemon.nickname} subisce −1 Destrezza da Rete Vischiosa.`,
        );
      }
    }
  }

  if (battleCtx.envChallenge === 'minefield' && current.currentHp > 0) {
    const mineRes = getEnvChallengeEntryDamage(
      battleCtx.envChallenge,
      current,
      effectiveTypes,
      {
        itemsMap: battleCtx.itemsMap,
        fieldContext: resolvedFieldCtx,
        masterOverride: battleCtx.masterOverride,
        battleContext: battleCtx,
      },
    );
    if (mineRes.damage > 0) {
      const actualDmg = Math.min(current.currentHp, mineRes.damage);
      current = {
        ...current,
        currentHp: Math.max(0, current.currentHp - actualDmg),
      };
      totalDamage += actualDmg;
      if (mineRes.eventIt) {
        events.push(mineRes.eventIt);
      }
    }
  }

  return {
    updatedPokemon: current,
    totalDamage,
    dexModifierDelta,
    clearedToxicSpikes: false,
    events,
  };
}

/** Resolves Entry Hazards on switch-in (Corebook 3.0), respecting Heavy-Duty Boots & Levitate/Flying. */
export function resolveEntryHazardsOnSwitch(
  pokemon: PokemonInstance,
  species: PokemonSpecies,
  hazards: EntryHazardId[],
  typeChart: TypeChart,
  _defenseMode: DefenseRuleMode = 'videogame',
  options?: {
    rng?: () => number;
    itemsMap?: Record<string, ItemData>;
    activeTransform?: ActiveTransformation;
    terrain?: TerrainId;
    weather?: WeatherId;
    envChallenge?: EnvChallengeId;
    fieldContext?: AbilityFieldContext;
    activePokemon?: readonly (PokemonInstance | null | undefined)[];
    masterOverride?: boolean;
    battleContext?: BattleResolutionContext;
  },
): EntryHazardSwitchResult {
  const battleCtx =
    options?.battleContext ??
    createBattleResolutionContext({
      activePokemon: options?.activePokemon,
      fieldContext: options?.fieldContext,
      itemsMap: options?.itemsMap,
      weather: options?.weather,
      terrain: options?.terrain,
      envChallenge: options?.envChallenge,
      activeTransform: options?.activeTransform,
      masterOverride: options?.masterOverride,
    });
  return resolveEntryHazardsWithContext(
    pokemon,
    species,
    hazards,
    typeChart,
    battleCtx,
    options?.rng,
  );
}

/**
 * Shared Arena switch-in hazard helper used across all Arena switch-in paths.
 * Runs whenever `sideHazards.length > 0 || envChallenge === 'minefield'` and
 * passes `terrain`, `envChallenge`, `itemsMap`, `activeTransform`, `fieldContext`,
 * and `masterOverride` to `resolveEntryHazardsOnSwitch`.
 */
export function resolveArenaSwitchInHazards(input: {
  pokemon: PokemonInstance;
  species: PokemonSpecies | undefined;
  sideHazards: EntryHazardId[];
  typeChart: TypeChart;
  defenseMode: DefenseRuleMode;
  terrain?: TerrainId;
  envChallenge?: EnvChallengeId;
  itemsMap?: Record<string, ItemData>;
  activeTransform?: ActiveTransformation;
  fieldContext?: AbilityFieldContext;
  masterOverride?: boolean;
  rng?: () => number;
}): { triggered: boolean; result: EntryHazardSwitchResult } {
  const shouldRun =
    Boolean(input.species) &&
    (input.sideHazards.length > 0 || input.envChallenge === 'minefield');
  if (!shouldRun || !input.species) {
    return {
      triggered: false,
      result: {
        updatedPokemon: input.pokemon,
        totalDamage: 0,
        dexModifierDelta: 0,
        clearedToxicSpikes: false,
        events: [],
      },
    };
  }
  const result = resolveEntryHazardsOnSwitch(
    input.pokemon,
    input.species,
    input.sideHazards,
    input.typeChart,
    input.defenseMode,
    {
      rng: input.rng,
      itemsMap: input.itemsMap,
      activeTransform: input.activeTransform,
      terrain: input.terrain,
      envChallenge: input.envChallenge,
      fieldContext: input.fieldContext,
      masterOverride: input.masterOverride,
    },
  );
  return { triggered: true, result };
}

export interface FleeAttemptOptions {
  runnerModifiers?: StatModifiers;
  opponentModifiers?: StatModifiers;
  weather?: WeatherId;
  terrain?: TerrainId;
  runnerTailwindActive?: boolean;
  opponentTailwindActive?: boolean;
  runnerTransform?: ActiveTransformation;
  opponentTransform?: ActiveTransformation;
  runnerSpecies?: PokemonSpecies;
  opponentSpecies?: PokemonSpecies;
  runnerMaxHp?: number;
  opponentMaxHp?: number;
  defenseMode?: DefenseRuleMode;
  envChallenge?: EnvChallengeId;
  itemsMap?: Record<string, ItemData>;
  masterOverride?: boolean;
  activePokemon?: readonly (PokemonInstance | null | undefined)[];
}

export interface FleeAttemptResult {
  runnerRoll: DiceRollResult;
  opponentRoll: DiceRollResult;
  runnerNetSuccesses?: number;
  opponentNetSuccesses?: number;
  runnerPenalty?: number;
  opponentPenalty?: number;
  escaped: boolean;
  blockedReason?: string;
  summaryText: string;
}

/** Corebook 3.0 ITA [p. 66, 70, 544] Flee check: Dex + Athletic vs Opponent Dex + Athletic; ties block escape (Run Away auto-succeeds). */
export function rollFleeAttempt(
  runner: PokemonInstance,
  opponent: PokemonInstance,
  rng: () => number = Math.random,
  options?: FleeAttemptOptions,
): FleeAttemptResult {
  const runnerBaseTypes: PokemonType[] = options?.runnerSpecies
    ? options.runnerTransform?.kind === 'terastallize' &&
      options.runnerTransform.teraType
      ? [options.runnerTransform.teraType]
      : options.runnerSpecies.types
    : [];
  const opponentBaseTypes: PokemonType[] = options?.opponentSpecies
    ? options.opponentTransform?.kind === 'terastallize' &&
      options.opponentTransform.teraType
      ? [options.opponentTransform.teraType]
      : options.opponentSpecies.types
    : [];
  const grantedRunAway =
    options?.runnerSpecies !== undefined &&
    doesEnvChallengeGrantRunAway(options?.envChallenge, runnerBaseTypes);

  if (hasAbility(runner, 'run-away', 'fugafacile') || grantedRunAway) {
    return {
      runnerRoll: { dice: [], successes: 0, diceCount: 0 },
      opponentRoll: { dice: [], successes: 0, diceCount: 0 },
      runnerNetSuccesses: 0,
      opponentNetSuccesses: 0,
      runnerPenalty: 0,
      opponentPenalty: 0,
      escaped: true,
      summaryText: grantedRunAway
        ? `${runner.nickname} fugge automaticamente grazie a Fugafacile (Cimitero Pokémon)!`
        : `${runner.nickname} fugge automaticamente grazie a Fugafacile!`,
    };
  }

  const mudBlock = checkEnvChallengeSwitchBlock(
    options?.envChallenge,
    runnerBaseTypes,
    {
      pokemon: runner,
      itemsMap: options?.itemsMap,
      masterOverride: options?.masterOverride,
    },
  );
  if (mudBlock.blocked) {
    return {
      runnerRoll: { dice: [], successes: 0, diceCount: 0 },
      opponentRoll: { dice: [], successes: 0, diceCount: 0 },
      runnerNetSuccesses: 0,
      opponentNetSuccesses: 0,
      runnerPenalty: 0,
      opponentPenalty: 0,
      escaped: false,
      blockedReason: mudBlock.blockedReason,
      summaryText:
        mudBlock.blockedReason ??
        `Fuga bloccata: ${runner.nickname} è impantanato nel Fango!`,
    };
  }

  const fleeActive = options?.activePokemon ?? [runner, opponent];
  const effectiveRunnerWeather = getEffectiveWeatherForPokemon(options?.weather, {
    subject: runner,
    activePokemon: fleeActive,
    itemsMap: options?.itemsMap,
    masterOverride: options?.masterOverride,
  });
  const effectiveOpponentWeather = getEffectiveWeatherForPokemon(
    options?.weather,
    {
      subject: opponent,
      activePokemon: fleeActive,
      itemsMap: options?.itemsMap,
      masterOverride: options?.masterOverride,
    },
  );

  const defenseMode: DefenseRuleMode = options?.defenseMode ?? 'videogame';
  const runnerFieldOpts = {
    weather: effectiveRunnerWeather,
    terrain: options?.terrain,
    tailwindActive: options?.runnerTailwindActive,
    activeTransform: options?.runnerTransform,
    speciesId: options?.runnerSpecies?.id ?? runner.speciesId,
  };
  const opponentFieldOpts = {
    weather: effectiveOpponentWeather,
    terrain: options?.terrain,
    tailwindActive: options?.opponentTailwindActive,
    activeTransform: options?.opponentTransform,
    speciesId: options?.opponentSpecies?.id ?? opponent.speciesId,
  };

  const runnerMudPenalty = getEnvChallengeDexterityPenalty(
    options?.envChallenge,
    runnerBaseTypes,
    {
      pokemon: runner,
      itemsMap: options?.itemsMap,
      masterOverride: options?.masterOverride,
    },
  );
  const opponentMudPenalty = getEnvChallengeDexterityPenalty(
    options?.envChallenge,
    opponentBaseTypes,
    {
      pokemon: opponent,
      itemsMap: options?.itemsMap,
      masterOverride: options?.masterOverride,
    },
  );

  const runnerPool = Math.max(
    0,
    Math.max(
      0,
      getEffectivePhysicalAttribute(
        runner,
        'dexterity',
        options?.runnerModifiers,
        runnerFieldOpts,
      ) - runnerMudPenalty,
    ) +
      (runner.skills.athletic ?? 0) +
      getRankConfig(runner.rank).skillRollBonusDice,
  );

  const oppPool = Math.max(
    0,
    Math.max(
      0,
      getEffectivePhysicalAttribute(
        opponent,
        'dexterity',
        options?.opponentModifiers,
        opponentFieldOpts,
      ) - opponentMudPenalty,
    ) +
      (opponent.skills.athletic ?? 0) +
      getRankConfig(opponent.rank).skillRollBonusDice,
  );

  const runnerRoll = rollDicePool(runnerPool, rng);
  const opponentRoll = rollDicePool(oppPool, rng);

  const runnerMaxHp =
    options?.runnerMaxHp ??
    (options?.runnerSpecies
      ? calculateDerivedStats(
          runner,
          options.runnerSpecies,
          defenseMode,
          options.runnerModifiers,
          runnerFieldOpts,
        ).maxHp
      : undefined);
  const opponentMaxHp =
    options?.opponentMaxHp ??
    (options?.opponentSpecies
      ? calculateDerivedStats(
          opponent,
          options.opponentSpecies,
          defenseMode,
          options.opponentModifiers,
          opponentFieldOpts,
        ).maxHp
      : undefined);

  const runnerPainPenalty =
    runnerMaxHp !== undefined
      ? getPainPenalization(runner.currentHp, runnerMaxHp).penalty
      : 0;
  const opponentPainPenalty =
    opponentMaxHp !== undefined
      ? getPainPenalization(opponent.currentHp, opponentMaxHp).penalty
      : 0;

  const runnerConfusionPenalty = getConfusionPenaltyIfActive(runner);
  const opponentConfusionPenalty = getConfusionPenaltyIfActive(opponent);
  const runnerCursedPenalty = runner.isCursed ? 1 : 0;
  const opponentCursedPenalty = opponent.isCursed ? 1 : 0;

  const runnerPenalty =
    runnerPainPenalty + runnerConfusionPenalty + runnerCursedPenalty;
  const opponentPenalty =
    opponentPainPenalty + opponentConfusionPenalty + opponentCursedPenalty;

  const runnerNetSuccesses = Math.max(0, runnerRoll.successes - runnerPenalty);
  const opponentNetSuccesses = Math.max(
    0,
    opponentRoll.successes - opponentPenalty,
  );
  const escaped = runnerNetSuccesses > opponentNetSuccesses;

  const runnerDetail =
    runnerPenalty > 0
      ? `${runnerPool}d6 → ${runnerNetSuccesses} succ. netti [−${runnerPenalty} pen.]`
      : `${runnerPool}d6 → ${runnerRoll.successes} succ.`;
  const opponentDetail =
    opponentPenalty > 0
      ? `${oppPool}d6 → ${opponentNetSuccesses} succ. netti [−${opponentPenalty} pen.]`
      : `${oppPool}d6 → ${opponentRoll.successes} succ.`;

  return {
    runnerRoll,
    opponentRoll,
    runnerNetSuccesses,
    opponentNetSuccesses,
    runnerPenalty,
    opponentPenalty,
    escaped,
    summaryText: `Fuga: ${runner.nickname} (${runnerDetail}) vs ${opponent.nickname} (${opponentDetail}) → ${
      escaped ? 'Fuga riuscita!' : 'Fuga bloccata!'
    }`,
  };
}

export interface SpendMoveWillResult {
  ok: boolean;
  spent: boolean;
  updatedPokemon: PokemonInstance;
  noteIt?: string;
}

/**
 * Deducts 1 Will Point for any move flagged with `costsWillPoint: true`.
 */
export function spendMoveWillPoint(
  pokemon: PokemonInstance,
  move: Pick<MoveData, 'nameIt' | 'costsWillPoint'>,
): SpendMoveWillResult {
  if (!move.costsWillPoint) {
    return { ok: true, spent: false, updatedPokemon: pokemon };
  }
  if (pokemon.currentWill <= 0) {
    return {
      ok: false,
      spent: false,
      updatedPokemon: pokemon,
      noteIt: `${pokemon.nickname} non ha PV sufficienti per ${move.nameIt} (0 PV)!`,
    };
  }
  const nextWill = Math.max(0, pokemon.currentWill - 1);
  return {
    ok: true,
    spent: true,
    updatedPokemon: {
      ...pokemon,
      currentWill: nextWill,
    },
    noteIt: `${pokemon.nickname} spende 1 PV per ${move.nameIt} (${nextWill} PV rimasti)`,
  };
}

// ---------------------------------------------------------------------------
// Risoluzione Automatica Effetti Post-Mossa & Badge Volatili (Blocco 2.0-B)
// ---------------------------------------------------------------------------

const BASE_SCREEN_ROUNDS = 4;

const DRAIN_MOVE_IDS = new Set([
  'assorbimento',
  'absorb',
  'megassorbimento',
  'mega-drain',
  'gigassorbimento',
  'giga-drain',
  'assorbipugno',
  'drain-punch',
  'assorbibacio',
  'draining-kiss',
  'sanguisuga',
  'leech-life',
  'legnicorno',
  'horn-leech',
  'mangiasogni',
  'dream-eater',
  'caricaparabola',
  'parabolic-charge',
  'bollaslurp',
  'bouncy-bubble',
  'lama-del-rimorso',
  'bitter-blade',
  'spruzzate',
  'matcha-gotcha',
]);

const SCREEN_MOVE_MAP: Record<string, ScreenId> = {
  riflesso: 'reflect',
  reflect: 'reflect',
  schermoluce: 'light-screen',
  'light-screen': 'light-screen',
  velaurora: 'aurora-veil',
  'aurora-veil': 'aurora-veil',
};

const HAZARD_MOVE_MAP: Record<string, EntryHazardId> = {
  levitoroccia: 'stealth-rock',
  'stealth-rock': 'stealth-rock',
  punte: 'spikes',
  spikes: 'spikes',
  fielepunte: 'toxic-spikes',
  'toxic-spikes': 'toxic-spikes',
  'rete-vischiosa': 'sticky-web',
  'sticky-web': 'sticky-web',
};

const PIVOT_MOVE_IDS = new Set([
  'retromarcia',
  'u-turn',
  'invertivolt',
  'volt-switch',
  'virata',
  'flip-turn',
  'staffetta',
  'baton-pass',
  'monito',
  'parting-shot',
  'teletrasporto',
  'teleport',
  'freddura',
  'chilly-reception',
  'tagliacoda',
  'shed-tail',
  'cambiaposto',
  'ally-switch',
]);

const GUARANTEED_FLINCH_MOVE_IDS = new Set(['bruciapelo', 'fake-out']);

export const TRAPPING_4_ROUND_CANONICAL_MOVE_IDS = new Set([
  'turbofuoco',
  'mulinello',
  'avvolgibotta',
  'legatutto',
  'sabbiotomba',
  'magmaclisma',
  'tenaglia',
  'assillo',
  'elettrogabbia',
]);

/**
 * Legacy and English aliases for 4-round trapping moves preserved for backward
 * compatibility with older saved rooms and unit tests. Canonical dataset IDs
 * live in `TRAPPING_4_ROUND_CANONICAL_MOVE_IDS`.
 */
export const TRAPPING_4_ROUND_LEGACY_ALIASES = new Set([
  'fire-spin',
  'whirlpool',
  'wrap',
  'bind',
  'sand-tomb',
  'magma-storm',
  'clamp',
  'infestation',
  'thunder-cage',
]);

export const TRAPPING_SCENE_CANONICAL_MOVE_IDS = new Set([
  'malosguardo',
  'blocco',
  'ragnatela',
]);

/**
 * Legacy and English aliases for scene-duration trapping moves preserved for
 * backward compatibility with older saved rooms and unit tests. Canonical
 * dataset IDs live in `TRAPPING_SCENE_CANONICAL_MOVE_IDS`.
 */
export const TRAPPING_SCENE_LEGACY_ALIASES = new Set([
  'mean-look',
  'block',
  'spider-web',
]);

export interface PostMoveEffectsInput {
  move: MoveData;
  damageDealt: number;
  attacker: PokemonInstance;
  defender?: PokemonInstance;
  attackerTypes?: PokemonType[];
  defenderTypes?: PokemonType[];
  attackerMaxHp?: number;
  attackerTransform?: ActiveTransformation;
  defenderTransform?: ActiveTransformation;
  weather?: WeatherId;
  terrain?: TerrainId;
  chanceResults?: ChanceEffectRoll[];
  itemsMap?: Record<string, ItemData>;
  rng?: () => number;
  masterOverride?: boolean;
  activePokemon?: readonly (PokemonInstance | null | undefined)[];
}

export interface PostMoveEffectsResult {
  drainHealHp: number;
  shellBellHealHp: number;
  attackerHealHp: number;
  nextWeather: WeatherId | null;
  weatherRounds: number;
  weatherRockBonusRounds: number;
  nextTerrain: TerrainId | null;
  terrainRounds: number;
  addAttackerScreen: ScreenId | null;
  screenRounds: number;
  addDefenderHazard: EntryHazardId | null;
  triggersPivotSwitch: boolean;
  passesStatBoosts: boolean;
  preservesInitiativeAndActions: boolean;
  isBatonPass?: boolean;
  createsSubstitute?: boolean;
  blockedBySubstitute?: boolean;
  blockedByGoodAsGold?: boolean;
  blockedByMaxImmunity?: boolean;
  maxImmunityBlockedAction?: MaxImmunityAction;
  triggersPerishSong?: boolean;
  triggersTransform?: boolean;
  applyFlinchToDefender: boolean;
  applyTrappedRoundsToDefender: number;
  clearAttackerHazards?: boolean;
  clearAllHazards?: boolean;
  clearAllScreens?: boolean;
  clearDefenderScreens?: boolean;
  clearTerrain?: boolean;
  clearAllSubstitutes?: boolean;
  clearDefenderShield?: boolean;
  clearAttackerTrapped?: boolean;
  clearAttackerLeechSeed?: boolean;
  resetAllStatModifiers?: boolean;
  resetDefenderStatModifiers?: boolean;
  setAttackerTailwindRounds?: number;
  applyLeechSeedToDefender?: boolean;
  applyCurseToDefender?: boolean;
  markDefenderHitByCatastrofe?: boolean;
  removeDefenderGroundImmunity?: boolean;
  attackerSelfHpCost?: number;
  attackerStatChanges?: Partial<StatModifiers>;
  defenderStatBoosts?: Partial<StatModifiers>;
  cureDefenderStatuses?: StatusAilmentId[];
  defenderNeutralDamage?: number;
  isMaxMove?: boolean;
  maxMoveNameIt?: string;
  isDynabarriera?: boolean;
  dynabarrieraReactionPriority?: number;
  maxMoveRequiresMasterRuling?: boolean;
  maxMoveMasterRulingPromptIt?: string;
  warningIt?: string;
  eventsIt: string[];
}

export function detectTrappedRoundsFromMove(move: MoveData): number {
  const id = move.id.trim().toLowerCase();
  if (
    TRAPPING_4_ROUND_CANONICAL_MOVE_IDS.has(id) ||
    TRAPPING_4_ROUND_LEGACY_ALIASES.has(id)
  ) {
    return 4;
  }
  if (
    TRAPPING_SCENE_CANONICAL_MOVE_IDS.has(id) ||
    TRAPPING_SCENE_LEGACY_ALIASES.has(id)
  ) {
    return 99;
  }
  const txt = (move.effectIt ?? '').toLowerCase();
  if (/\bblocca\b/.test(txt)) {
    const match = txt.match(/durata\s+(\d+)\s+round/);
    if (match) return Math.max(1, Number(match[1]));
    if (txt.includes('intera durata della scena') || txt.includes('intera scena')) {
      return 99;
    }
    return 4;
  }
  return 0;
}

/**
 * Pure, deterministic resolver for post-move effects (Corebook 3.0 ITA):
 * - Drain moves (half damage dealt, rounded down) + Shell Bell (Conchinella)
 * - Weather (+ Weather Rock bonus rounds), Terrains, Screens, Entry Hazards
 * - Pivot / Switch moves (retaining Initiative & Actions)
 * - Volatile badges (Flinched & Trapped rounds)
 */
export function resolvePostMoveEffects(
  input: PostMoveEffectsInput,
): PostMoveEffectsResult {
  const {
    move,
    attacker,
    defender,
    weather = 'none',
    chanceResults,
    itemsMap,
  } = input;
  const moveId = move.id.trim().toLowerCase();
  const effectText = move.effectIt ?? '';
  const safeDamage = Math.max(0, Math.floor(input.damageDealt));
  const eventsIt: string[] = [];

  const activeAttackerItem = isHeldItemActive(attacker)
    ? attacker.heldItem
    : undefined;
  const attackerHeldMeta = getHeldItemBattleMetadata(
    activeAttackerItem,
    itemsMap,
  );
  const postMoveActivePokemon =
    input.activePokemon ?? [attacker, ...(defender ? [defender] : [])];

  // Corebook v3.0 ITA [p. 616-619]: Dynamax/Gigamax Max Moves suppress base move
  // secondary effects and execute the registered Max Move effect (or Dynabarriera
  // Shield / Reaction 5 for Support moves), while preserving held-item triggers.
  if (isMaxTransformation(input.attackerTransform)) {
    const maxMapping = mapMoveToDynamaxMove(
      move,
      input.attackerTransform?.kind === 'gigamax',
    );
    const maxEffect = maxMapping.effect;
    const MAX_BATTLE_HEAL_PER_ROUND = 3;
    const rawShellBellHealHp =
      !maxMapping.isBarrier && safeDamage > 0
        ? attackerHeldMeta.shellBellHealHp
        : 0;
    const alreadyHealedThisRound = Math.max(
      0,
      Math.floor(attacker.battleHpHealedThisRound ?? 0),
    );
    const remainingRoundBudget = Math.max(
      0,
      MAX_BATTLE_HEAL_PER_ROUND - alreadyHealedThisRound,
    );
    let shellBellHealHp = rawShellBellHealHp;
    if (rawShellBellHealHp > remainingRoundBudget) {
      if (input.masterOverride) {
        eventsIt.push(
          `⚠️ Override Master: ${attacker.nickname} supera il limite di cura in lotta (${MAX_BATTLE_HEAL_PER_ROUND} PS/Round; già curati ${alreadyHealedThisRound} PS, cura applicata +${rawShellBellHealHp} PS).`,
        );
      } else {
        shellBellHealHp = Math.min(rawShellBellHealHp, remainingRoundBudget);
        eventsIt.push(
          remainingRoundBudget === 0
            ? `⚠️ Limite cura in lotta (${MAX_BATTLE_HEAL_PER_ROUND} PS/Round): ${attacker.nickname} ha già raggiunto il massimo in questo Round (cura ridotta da ${rawShellBellHealHp} a 0 PS; Override Master disponibile).`
            : `⚠️ Limite cura in lotta (${MAX_BATTLE_HEAL_PER_ROUND} PS/Round): cura di ${attacker.nickname} ridotta da ${rawShellBellHealHp} a ${shellBellHealHp} PS in questo Round (Override Master disponibile).`,
        );
      }
    }
    if (shellBellHealHp > 0) {
      eventsIt.push(
        `${attacker.nickname} recupera ${shellBellHealHp} PS grazie a Conchinella!`,
      );
    }

    let nextWeather: WeatherId | null = null;
    let weatherRockBonusRounds = 0;
    let weatherRounds = 0;
    let nextTerrain: TerrainId | null = null;
    let terrainRounds = 0;
    const rawAttackerStatChanges: Partial<StatModifiers> = {};
    const defenderStatBoosts: Partial<StatModifiers> = {};
    let maxWarningIt: string | undefined;

    if (maxMapping.isBarrier) {
      eventsIt.push(
        `🛡️ ${maxMapping.dynamaxNameIt} (${attacker.nickname}): Scudo, Reazione ${maxMapping.reactionPriority ?? 5} [p. 616] — protegge l'utilizzatore dagli attacchi (anche da altre Mosse Max).`,
      );
    } else if (maxEffect.weather) {
      const overwriteCheck = canOverwriteWeather(weather, maxEffect.weather, {
        masterOverride: input.masterOverride,
        activePokemon: postMoveActivePokemon,
      });
      if (!overwriteCheck.allowed) {
        eventsIt.push(
          `⚠️ ${maxMapping.dynamaxNameIt} non può cambiare il meteo: ${overwriteCheck.reasonIt}`,
        );
      } else {
        nextWeather = maxEffect.weather;
        weatherRockBonusRounds = getWeatherRockBonusRounds(
          activeAttackerItem,
          nextWeather,
          itemsMap,
        );
        weatherRounds = BASE_WEATHER_ROUNDS + weatherRockBonusRounds;
        eventsIt.push(
          `${maxMapping.dynamaxNameIt} attiva il Meteo ${WEATHER_LABELS_IT[nextWeather]} per ${weatherRounds} Round${
            weatherRockBonusRounds > 0
              ? ` (+${weatherRockBonusRounds} da Roccia Meteo)`
              : ''
          }.`,
        );
      }
    } else if (maxEffect.terrain) {
      nextTerrain = maxEffect.terrain;
      terrainRounds = BASE_TERRAIN_ROUNDS;
      eventsIt.push(
        `${maxMapping.dynamaxNameIt} attiva ${TERRAIN_LABELS_IT[nextTerrain]} (${terrainRounds} Round).`,
      );
    } else if (maxEffect.allyStatChanges) {
      Object.assign(rawAttackerStatChanges, maxEffect.allyStatChanges);
      eventsIt.push(`${maxMapping.dynamaxNameIt}: ${maxEffect.summaryIt}`);
    } else if (maxEffect.targetStatChanges) {
      Object.assign(defenderStatBoosts, maxEffect.targetStatChanges);
      eventsIt.push(`${maxMapping.dynamaxNameIt}: ${maxEffect.summaryIt}`);
    } else if (maxEffect.requiresMasterRuling) {
      maxWarningIt =
        maxEffect.masterRulingPromptIt ??
        `⚠️ ${maxMapping.dynamaxNameIt} [p. 619]: richiede ruling manuale del Master.`;
      eventsIt.push(maxWarningIt);
    }

    // Preserve defender reactive abilities on damaging Max Moves
    let reactiveWeather = nextWeather;
    let reactiveWeatherRounds = weatherRounds;
    let reactiveTerrain = nextTerrain;
    let reactiveTerrainRounds = terrainRounds;
    const postMoveDefenderResolved = defender
      ? resolvePokemonFieldContext({
          subject: defender,
          activePokemon: postMoveActivePokemon,
          weather,
          itemsMap,
          masterOverride: input.masterOverride,
        })
      : undefined;
    const postMoveDefenderAb = defender
      ? getEffectiveAbilityId(defender, postMoveDefenderResolved?.fieldContext)
      : '';
    if (defender && safeDamage > 0 && !maxMapping.isBarrier) {
      if (!reactiveTerrain && postMoveDefenderAb === 'spargisemi') {
        reactiveTerrain = 'grassy';
        reactiveTerrainRounds = BASE_TERRAIN_ROUNDS;
        eventsIt.push(
          `Spargispora/Spargisemi (${defender.nickname}): attiva Campo Erboso (${BASE_TERRAIN_ROUNDS} Round)!`,
        );
      }
      if (
        !reactiveWeather &&
        weather !== 'sandstorm' &&
        move.category === 'Physical' &&
        !move.isRanged &&
        postMoveDefenderAb === 'sputasabbia'
      ) {
        const overwriteCheck = canOverwriteWeather(weather, 'sandstorm', {
          masterOverride: input.masterOverride,
          activePokemon: postMoveActivePokemon,
        });
        if (!overwriteCheck.allowed) {
          eventsIt.push(
            `⚠️ Sputasabbia (${defender.nickname}): ${overwriteCheck.reasonIt}`,
          );
        } else {
          reactiveWeather = 'sandstorm';
          reactiveWeatherRounds = BASE_WEATHER_ROUNDS;
          eventsIt.push(
            `Sputasabbia (${defender.nickname}): attiva Tempesta di Sabbia (${BASE_WEATHER_ROUNDS} Round)!`,
          );
        }
      }
    }

    const batonPassLockCheck = checkBatonPassSelfBoostLock(attacker, {
      isSelfInflicted: true,
      changes: rawAttackerStatChanges,
      masterOverride: input.masterOverride,
    });
    let effectiveAttackerStatChanges: Partial<StatModifiers> =
      rawAttackerStatChanges;
    if (batonPassLockCheck.warningIt) {
      eventsIt.push(batonPassLockCheck.warningIt);
    }
    if (batonPassLockCheck.blocked) {
      effectiveAttackerStatChanges = {};
    }

    const combinedMaxWarningIt = [maxWarningIt, batonPassLockCheck.warningIt]
      .filter(Boolean)
      .join(' ');

    return {
      drainHealHp: 0,
      shellBellHealHp,
      attackerHealHp: shellBellHealHp,
      nextWeather: reactiveWeather,
      weatherRounds: reactiveWeatherRounds,
      weatherRockBonusRounds,
      nextTerrain: reactiveTerrain,
      terrainRounds: reactiveTerrainRounds,
      addAttackerScreen: null,
      screenRounds: 0,
      addDefenderHazard: null,
      triggersPivotSwitch: false,
      passesStatBoosts: false,
      preservesInitiativeAndActions: false,
      applyFlinchToDefender: false,
      applyTrappedRoundsToDefender: 0,
      ...(Object.keys(effectiveAttackerStatChanges).length > 0
        ? { attackerStatChanges: effectiveAttackerStatChanges }
        : {}),
      ...(Object.keys(defenderStatBoosts).length > 0
        ? { defenderStatBoosts }
        : {}),
      isMaxMove: true,
      maxMoveNameIt: maxMapping.dynamaxNameIt,
      ...(maxMapping.isBarrier
        ? {
            isDynabarriera: true,
            dynabarrieraReactionPriority: maxMapping.reactionPriority ?? 5,
          }
        : {}),
      ...(maxEffect.requiresMasterRuling
        ? {
            maxMoveRequiresMasterRuling: true,
            maxMoveMasterRulingPromptIt: maxWarningIt,
          }
        : {}),
      ...(combinedMaxWarningIt ? { warningIt: combinedMaxWarningIt } : {}),
      eventsIt,
    };
  }

  // 1. Drain / Assorbimento PS & 2. Conchinella (Shell Bell)
  // Corebook v3.0 ITA [p. 77, 82]: in-battle recovery is capped at 3 HP/Round unless Master override is enabled.
  const MAX_BATTLE_HEAL_PER_ROUND = 3;
  const isDrainMove =
    DRAIN_MOVE_IDS.has(moveId) ||
    /met[àa]\s+del\s+danno\s+inflitto/i.test(effectText);
  const rawDrainHealHp =
    isDrainMove && safeDamage > 0 ? Math.floor(safeDamage / 2) : 0;

  const rawShellBellHealHp =
    safeDamage > 0 ? attackerHeldMeta.shellBellHealHp : 0;

  const alreadyHealedThisRound = Math.max(
    0,
    Math.floor(attacker.battleHpHealedThisRound ?? 0),
  );
  const remainingRoundBudget = Math.max(
    0,
    MAX_BATTLE_HEAL_PER_ROUND - alreadyHealedThisRound,
  );
  const rawCombinedHealHp = rawDrainHealHp + rawShellBellHealHp;

  let drainHealHp = rawDrainHealHp;
  let shellBellHealHp = rawShellBellHealHp;

  if (rawCombinedHealHp > remainingRoundBudget) {
    if (input.masterOverride) {
      eventsIt.push(
        `⚠️ Override Master: ${attacker.nickname} supera il limite di cura in lotta (${MAX_BATTLE_HEAL_PER_ROUND} PS/Round; già curati ${alreadyHealedThisRound} PS, cura applicata +${rawCombinedHealHp} PS).`,
      );
    } else {
      drainHealHp = Math.min(rawDrainHealHp, remainingRoundBudget);
      shellBellHealHp = Math.min(
        rawShellBellHealHp,
        Math.max(0, remainingRoundBudget - drainHealHp),
      );
      const cappedCombinedHealHp = drainHealHp + shellBellHealHp;
      if (remainingRoundBudget === 0) {
        eventsIt.push(
          `⚠️ Limite cura in lotta (${MAX_BATTLE_HEAL_PER_ROUND} PS/Round): ${attacker.nickname} ha già raggiunto il massimo in questo Round (cura ridotta da ${rawCombinedHealHp} a 0 PS; Override Master disponibile).`,
        );
      } else {
        eventsIt.push(
          `⚠️ Limite cura in lotta (${MAX_BATTLE_HEAL_PER_ROUND} PS/Round): cura di ${attacker.nickname} ridotta da ${rawCombinedHealHp} a ${cappedCombinedHealHp} PS in questo Round (Override Master disponibile).`,
        );
      }
    }
  }

  if (drainHealHp > 0) {
    eventsIt.push(
      `${attacker.nickname} assorbe ${drainHealHp} PS con ${move.nameIt}!`,
    );
  }
  if (shellBellHealHp > 0) {
    eventsIt.push(
      `${attacker.nickname} recupera ${shellBellHealHp} PS grazie a Conchinella!`,
    );
  }
  const attackerHealHp = drainHealHp + shellBellHealHp;

  // 3. Meteo (+ Roccia Meteo & gerarchia Meteo Estremi [p. 93-94])
  const detectedWeather = detectWeatherFromMove(move);
  let nextWeather: WeatherId | null = null;
  let weatherRockBonusRounds = 0;
  let weatherRounds = 0;
  if (detectedWeather) {
    const overwriteCheck = canOverwriteWeather(weather, detectedWeather, {
      masterOverride: input.masterOverride,
      activePokemon: postMoveActivePokemon,
    });
    if (!overwriteCheck.allowed) {
      eventsIt.push(
        `⚠️ ${move.nameIt} non può cambiare il meteo: ${overwriteCheck.reasonIt}`,
      );
    } else {
      nextWeather = detectedWeather;
      weatherRockBonusRounds = getWeatherRockBonusRounds(
        activeAttackerItem,
        nextWeather,
        itemsMap,
      );
      weatherRounds = BASE_WEATHER_ROUNDS + weatherRockBonusRounds;
      eventsIt.push(
        `${move.nameIt} attiva il Meteo ${WEATHER_LABELS_IT[nextWeather]} per ${weatherRounds} Round${
          weatherRockBonusRounds > 0
            ? ` (+${weatherRockBonusRounds} da Roccia Meteo)`
            : ''
        }.`,
      );
    }
  }

  // 4. Campi (Terrain)
  const nextTerrain = getOwnRecordValue(TERRAIN_MOVE_MAP, moveId) ?? null;
  const terrainRounds = nextTerrain ? BASE_TERRAIN_ROUNDS : 0;
  if (nextTerrain) {
    eventsIt.push(
      `${move.nameIt} attiva ${TERRAIN_LABELS_IT[nextTerrain]} (${terrainRounds} Round).`,
    );
  }

  // 5. Schermi (Screens) + Creta Luce (+3 Round)
  const rawScreen = getOwnRecordValue(SCREEN_MOVE_MAP, moveId) ?? null;
  const lightClayBonusRounds = attackerHeldMeta.lightClay ? 3 : 0;
  let addAttackerScreen: ScreenId | null = null;
  let screenRounds = 0;
  if (rawScreen === 'aurora-veil') {
    const activeWeather = nextWeather ?? weather;
    if (isSnowOrHailWeather(activeWeather)) {
      addAttackerScreen = 'aurora-veil';
      screenRounds = BASE_SCREEN_ROUNDS + lightClayBonusRounds;
      eventsIt.push(
        `${move.nameIt} attiva ${SCREEN_LABELS_IT['aurora-veil']} sul lato di ${attacker.nickname} (${screenRounds} Round${
          lightClayBonusRounds > 0 ? `, +${lightClayBonusRounds} da Creta Luce` : ''
        }).`,
      );
    } else {
      eventsIt.push(
        `Velaurora fallisce: richiede Meteo Neve o Bufera attivo.`,
      );
    }
  } else if (rawScreen) {
    addAttackerScreen = rawScreen;
    screenRounds = BASE_SCREEN_ROUNDS + lightClayBonusRounds;
    eventsIt.push(
      `${move.nameIt} attiva ${SCREEN_LABELS_IT[rawScreen]} sul lato di ${attacker.nickname} (${screenRounds} Round${
        lightClayBonusRounds > 0 ? `, +${lightClayBonusRounds} da Creta Luce` : ''
      }).`,
    );
  }

  // 6. Trappole d'ingresso (Entry Hazards)
  const addDefenderHazard = getOwnRecordValue(HAZARD_MOVE_MAP, moveId) ?? null;
  if (addDefenderHazard) {
    eventsIt.push(
      `${move.nameIt} posiziona ${HAZARD_LABELS_IT[addDefenderHazard]} sul lato avversario!`,
    );
  }

  // 7. Mosse Pivot / Sostituzione
  const isBatonPass = isBatonPassMove(move);
  const triggersPivotSwitch =
    isBatonPass ||
    PIVOT_MOVE_IDS.has(moveId) ||
    /sostituzione dell['’]utilizzatore/i.test(effectText);
  const passesStatBoosts = isBatonPass;
  const preservesInitiativeAndActions = triggersPivotSwitch;
  if (triggersPivotSwitch) {
    eventsIt.push(
      `${move.nameIt}: ${attacker.nickname} può effettuare una Sostituzione mantenendo Iniziativa e Azioni${
        passesStatBoosts ? ' (trasferisce gli aumenti di Statistica)' : ''
      }.`,
    );
  }

  // 8. Badge Volatili (Tentennamento & Intrappolamento)
  const flinchFromChance = Boolean(
    chanceResults?.some((r) => r.status === 'flinch' && r.roll.triggered),
  );
  const applyFlinchToDefender =
    flinchFromChance || GUARANTEED_FLINCH_MOVE_IDS.has(moveId);
  const applyTrappedRoundsToDefender = detectTrappedRoundsFromMove(move);

  // 9. Pulizia Campo, Effetti Persistenti & Setup Speciali (alpha-2.3.S)
  const specialPost = resolveSpecialPostMoveEffects({
    move,
    attacker,
    defender,
    attackerTypes: input.attackerTypes,
    defenderTypes: input.defenderTypes,
    attackerMaxHp: input.attackerMaxHp,
    terrain: input.terrain,
    attackerTransform: input.attackerTransform,
    defenderTransform: input.defenderTransform,
    rng: input.rng,
    masterOverride: input.masterOverride,
  });

  // 10. Abilità reattive del difensore su colpo subito (Spargisemi, Sputasabbia, Vento Propizio)
  let reactiveWeather = nextWeather;
  let reactiveWeatherRounds = weatherRounds;
  let reactiveTerrain = nextTerrain;
  let reactiveTerrainRounds = terrainRounds;
  const defenderStatBoosts: Partial<StatModifiers> = {};

  const postMoveDefenderResolved = defender
    ? resolvePokemonFieldContext({
        subject: defender,
        activePokemon: postMoveActivePokemon,
        weather,
        itemsMap,
        masterOverride: input.masterOverride,
      })
    : undefined;
  const postMoveDefenderAb = defender
    ? getEffectiveAbilityId(defender, postMoveDefenderResolved?.fieldContext)
    : '';

  if (defender && safeDamage > 0 && move.category !== 'Support') {
    if (!reactiveTerrain && postMoveDefenderAb === 'spargisemi') {
      reactiveTerrain = 'grassy';
      reactiveTerrainRounds = BASE_TERRAIN_ROUNDS;
      eventsIt.push(
        `Spargispora/Spargisemi (${defender.nickname}): attiva Campo Erboso (${BASE_TERRAIN_ROUNDS} Round)!`,
      );
    }
    if (
      !reactiveWeather &&
      weather !== 'sandstorm' &&
      move.category === 'Physical' &&
      !move.isRanged &&
      postMoveDefenderAb === 'sputasabbia'
    ) {
      const overwriteCheck = canOverwriteWeather(weather, 'sandstorm', {
        masterOverride: input.masterOverride,
        activePokemon: postMoveActivePokemon,
      });
      if (!overwriteCheck.allowed) {
        eventsIt.push(
          `⚠️ Sputasabbia (${defender.nickname}): ${overwriteCheck.reasonIt}`,
        );
      } else {
        reactiveWeather = 'sandstorm';
        reactiveWeatherRounds = BASE_WEATHER_ROUNDS;
        eventsIt.push(
          `Sputasabbia (${defender.nickname}): attiva Tempesta di Sabbia (${BASE_WEATHER_ROUNDS} Round)!`,
        );
      }
    }
  }
  if (
    defender &&
    getEffectiveMoveFlags(move).isWind &&
    getDefenderEffectiveAbilityForAttack(
      attacker,
      defender,
      'damage-immunity',
      postMoveDefenderResolved?.fieldContext,
    ) === 'vento-propizio'
  ) {
    defenderStatBoosts.strength = (defenderStatBoosts.strength ?? 0) + 1;
    eventsIt.push(
      `Vento Propizio (${defender.nickname}): +1 Forza dalla mossa di Vento!`,
    );
  }

  // 11. v3.0.0 Blocco 3.0-A: Sostituto, Ultimocanto, Trasformazione
  const createsSubstitute = isSubstituteMove(move);
  const triggersPerishSong = isPerishSongMove(move);
  const triggersTransform = isTransformMove(move);

  const blockedByGoodAsGold = Boolean(
    defender &&
      move.category === 'Support' &&
      move.target !== 'self' &&
      move.target !== 'battlefield' &&
      !triggersPerishSong &&
      getDefenderEffectiveAbilityForAttack(
        attacker,
        defender,
        'full-effect',
        postMoveDefenderResolved?.fieldContext,
      ) === 'corpo-aureo',
  );
  if (blockedByGoodAsGold) {
    eventsIt.push(
      `Corpo Aureo (${defender!.nickname}) blocca la mossa di Supporto ${move.nameIt}!`,
    );
  }

  if (createsSubstitute) {
    eventsIt.push(
      `${move.nameIt}: ${attacker.nickname} crea un Sostituto (costo 2 PS, bambola da 2 PS).`,
    );
  }
  if (triggersPerishSong) {
    eventsIt.push(
      `${move.nameIt}: avvia il countdown di 3 Round per tutti i Pokémon in campo (salvo Antisuono)!`,
    );
  }
  const maxTransformImmunity = checkMaxImmunity(
    input.defenderTransform,
    'transform',
    {
      masterOverride: input.masterOverride,
      targetName: defender?.nickname,
      moveName: move.nameIt,
    },
  );
  if (triggersTransform && !blockedByGoodAsGold) {
    if (maxTransformImmunity.blocked) {
      eventsIt.push(
        maxTransformImmunity.reasonIt ??
          `${defender?.nickname ?? 'Il bersaglio'} in forma Max è immune a ${move.nameIt}.`,
      );
    } else {
      if (maxTransformImmunity.overriddenByMaster && maxTransformImmunity.warningIt) {
        eventsIt.push(maxTransformImmunity.warningIt);
      }
      eventsIt.push(
        `${move.nameIt}: ${attacker.nickname} copia il bersaglio scelto!`,
      );
    }
  }

  // 11b. Corebook v3.0 ITA [p. 616]: Immunità Max a Destinobbligato, Mosse di Scambio e Cambio/Rimozione Abilità
  let blockedByMaxImmunity = false;
  let maxImmunityBlockedAction: MaxImmunityAction | undefined;
  const maxBlockedMoveAction: MaxImmunityAction | null =
    moveId === 'destinobbligato' || moveId === 'destiny-bond'
      ? 'destiny_bond'
      : moveId === 'boato' ||
          moveId === 'roar' ||
          moveId === 'turbine' ||
          moveId === 'whirlwind' ||
          moveId === 'codadrago' ||
          moveId === 'dragon-tail' ||
          moveId === 'ribaltiro' ||
          moveId === 'circle-throw'
        ? 'forced_switch'
        : moveId === 'gastroacido' ||
            moveId === 'gastro-acid' ||
            moveId === 'affannoseme' ||
            moveId === 'worry-seed' ||
            moveId === 'baratto' ||
            moveId === 'skill-swap' ||
            moveId === 'ondisinvolta' ||
            moveId === 'simple-beam' ||
            moveId === 'saltamicizia' ||
            moveId === 'entrainment'
          ? 'ability_change'
          : null;

  if (maxBlockedMoveAction && !blockedByGoodAsGold) {
    const maxMoveImmunity = checkMaxImmunity(
      input.defenderTransform,
      maxBlockedMoveAction,
      {
        masterOverride: input.masterOverride,
        targetName: defender?.nickname,
        moveName: move.nameIt,
      },
    );
    if (maxMoveImmunity.blocked) {
      blockedByMaxImmunity = true;
      maxImmunityBlockedAction = maxBlockedMoveAction;
      eventsIt.push(
        maxMoveImmunity.reasonIt ??
          `${defender?.nickname ?? 'Il bersaglio'} in forma Max è immune a ${move.nameIt} (immunità Max [p. 616]).`,
      );
    } else if (
      maxMoveImmunity.overriddenByMaster &&
      maxMoveImmunity.warningIt
    ) {
      eventsIt.push(maxMoveImmunity.warningIt);
    }
  }

  const postMoveAttackerFieldCtx = resolvePokemonFieldContext({
    subject: attacker,
    activePokemon: postMoveActivePokemon,
    weather,
    itemsMap,
    masterOverride: input.masterOverride,
  }).fieldContext;
  const bypassesSub = doesMoveBypassSubstitute(
    move,
    attacker,
    undefined,
    postMoveAttackerFieldCtx,
  );
  const defenderHasSub = Boolean(defender && (defender.substituteHp ?? 0) > 0);
  const targetsDefenderDirectly =
    applyFlinchToDefender ||
    applyTrappedRoundsToDefender > 0 ||
    Boolean(specialPost.applyLeechSeedToDefender) ||
    Boolean(specialPost.applyCurseToDefender) ||
    (move.category === 'Support' &&
      move.target !== 'self' &&
      move.target !== 'battlefield' &&
      !triggersPerishSong &&
      !triggersTransform);

  const blockedBySubstitute =
    !blockedByGoodAsGold &&
    defenderHasSub &&
    !bypassesSub &&
    targetsDefenderDirectly;
  if (blockedBySubstitute) {
    eventsIt.push(
      `Il Sostituto di ${defender?.nickname ?? 'il bersaglio'} blocca gli effetti diretti di ${move.nameIt}!`,
    );
  }

  const blockedTargetEffect = blockedBySubstitute || blockedByGoodAsGold;
  const flinchImmunity = defender
    ? checkStatusImmunityByAbility(defender, 'flinched', {
        attackerAbility: attacker,
      })
    : { immune: false };
  const maxFlinchImmunity = checkMaxImmunity(
    input.defenderTransform,
    'flinch',
    {
      masterOverride: input.masterOverride,
      targetName: defender?.nickname,
    },
  );
  const effectiveFlinch =
    !blockedTargetEffect &&
    applyFlinchToDefender &&
    !flinchImmunity.immune &&
    !maxFlinchImmunity.blocked;
  const effectiveTrappedRounds = blockedTargetEffect
    ? 0
    : applyTrappedRoundsToDefender;
  const effectiveLeechSeed =
    !blockedTargetEffect && Boolean(specialPost.applyLeechSeedToDefender);
  const effectiveCurse =
    !blockedTargetEffect && Boolean(specialPost.applyCurseToDefender);
  const effectiveTransform =
    !blockedByGoodAsGold && triggersTransform && !maxTransformImmunity.blocked;
  const effectiveResetDefenderStatModifiers =
    !blockedByGoodAsGold && Boolean(specialPost.resetDefenderStatModifiers);

  const ghostCurseBlocked =
    Boolean(specialPost.applyCurseToDefender) && !effectiveCurse;
  const effectiveAttackerSelfHpCost = ghostCurseBlocked
    ? 0
    : specialPost.attackerSelfHpCost;

  // Log descrittivi accodati solo dopo i filtri Sostituto / Corpo Aureo / immunità (P1-M04)
  if (effectiveFlinch) {
    if (maxFlinchImmunity.overriddenByMaster && maxFlinchImmunity.warningIt) {
      eventsIt.push(maxFlinchImmunity.warningIt);
    }
    eventsIt.push(`${defender?.nickname ?? 'Il bersaglio'} Tentenna!`);
  } else if (applyFlinchToDefender && !blockedTargetEffect && maxFlinchImmunity.blocked) {
    eventsIt.push(
      maxFlinchImmunity.reasonIt ??
        `${defender?.nickname ?? 'Il bersaglio'} non Tentenna (immunità Max [p. 616]).`,
    );
  } else if (applyFlinchToDefender && !blockedTargetEffect && flinchImmunity.immune) {
    eventsIt.push(
      `${defender?.nickname ?? 'Il bersaglio'} non Tentenna (${flinchImmunity.reasonIt ?? 'Abilità'}).`,
    );
  }

  if (effectiveTrappedRounds > 0) {
    eventsIt.push(
      `${defender?.nickname ?? 'Il bersaglio'} è Intrappolato (${
        effectiveTrappedRounds >= 99
          ? 'intera scena'
          : `${effectiveTrappedRounds} Round`
      })!`,
    );
  }

  const specialPostTargetBlocked =
    (Boolean(specialPost.applyLeechSeedToDefender) && !effectiveLeechSeed) ||
    ghostCurseBlocked ||
    (Boolean(specialPost.resetDefenderStatModifiers) &&
      !effectiveResetDefenderStatModifiers);
  if (!specialPostTargetBlocked && specialPost.eventsIt.length > 0) {
    eventsIt.push(...specialPost.eventsIt);
  }

  const batonPassLockCheck = checkBatonPassSelfBoostLock(attacker, {
    isSelfInflicted: true,
    changes: specialPost.attackerStatChanges,
    masterOverride: input.masterOverride,
  });
  let effectiveAttackerStatChanges: Partial<StatModifiers> =
    specialPost.attackerStatChanges;
  if (batonPassLockCheck.warningIt) {
    eventsIt.push(batonPassLockCheck.warningIt);
  }
  if (batonPassLockCheck.blocked) {
    const filtered: Partial<StatModifiers> = {};
    for (const [k, v] of Object.entries(specialPost.attackerStatChanges) as Array<
      [keyof StatModifiers, number | undefined]
    >) {
      if (typeof v === 'number' && v < 0) {
        filtered[k] = v;
      }
    }
    effectiveAttackerStatChanges = filtered;
  }

  const effectiveAttackerHealHp =
    attackerHealHp + (specialPost.attackerHealHp ?? 0);
  const combinedPostWarningIt = [
    specialPost.warningIt,
    batonPassLockCheck.warningIt,
  ]
    .filter(Boolean)
    .join(' ');

  return {
    drainHealHp,
    shellBellHealHp,
    attackerHealHp: effectiveAttackerHealHp,
    nextWeather: reactiveWeather,
    weatherRounds: reactiveWeatherRounds,
    weatherRockBonusRounds,
    nextTerrain: reactiveTerrain,
    terrainRounds: reactiveTerrainRounds,
    addAttackerScreen,
    screenRounds,
    addDefenderHazard,
    triggersPivotSwitch,
    passesStatBoosts,
    preservesInitiativeAndActions,
    ...(isBatonPass ? { isBatonPass: true } : {}),
    ...(createsSubstitute ? { createsSubstitute: true } : {}),
    ...(blockedBySubstitute ? { blockedBySubstitute: true } : {}),
    ...(blockedByGoodAsGold ? { blockedByGoodAsGold: true } : {}),
    ...(blockedByMaxImmunity
      ? { blockedByMaxImmunity: true, maxImmunityBlockedAction }
      : {}),
    ...(triggersPerishSong ? { triggersPerishSong: true } : {}),
    ...(effectiveTransform ? { triggersTransform: true } : {}),
    applyFlinchToDefender: effectiveFlinch,
    applyTrappedRoundsToDefender: effectiveTrappedRounds,
    ...(specialPost.clearAttackerHazards ? { clearAttackerHazards: true } : {}),
    ...(specialPost.clearAllHazards ? { clearAllHazards: true } : {}),
    ...(specialPost.clearAllScreens ? { clearAllScreens: true } : {}),
    ...(specialPost.clearDefenderScreens ? { clearDefenderScreens: true } : {}),
    ...(specialPost.clearTerrain ? { clearTerrain: true } : {}),
    ...(specialPost.clearAllSubstitutes ? { clearAllSubstitutes: true } : {}),
    ...(specialPost.clearDefenderShield ? { clearDefenderShield: true } : {}),
    ...(specialPost.clearAttackerTrapped ? { clearAttackerTrapped: true } : {}),
    ...(specialPost.clearAttackerLeechSeed ? { clearAttackerLeechSeed: true } : {}),
    ...(specialPost.resetAllStatModifiers ? { resetAllStatModifiers: true } : {}),
    ...(effectiveResetDefenderStatModifiers
      ? { resetDefenderStatModifiers: true }
      : {}),
    ...(specialPost.setAttackerTailwindRounds > 0
      ? { setAttackerTailwindRounds: specialPost.setAttackerTailwindRounds }
      : {}),
    ...(effectiveLeechSeed ? { applyLeechSeedToDefender: true } : {}),
    ...(effectiveCurse ? { applyCurseToDefender: true } : {}),
    ...(specialPost.markDefenderHitByCatastrofe
      ? { markDefenderHitByCatastrofe: true }
      : {}),
    ...(specialPost.removeDefenderGroundImmunity
      ? { removeDefenderGroundImmunity: true }
      : {}),
    ...(effectiveAttackerSelfHpCost > 0
      ? { attackerSelfHpCost: effectiveAttackerSelfHpCost }
      : {}),
    ...(Object.keys(effectiveAttackerStatChanges).length > 0
      ? { attackerStatChanges: effectiveAttackerStatChanges }
      : {}),
    ...(Object.keys(defenderStatBoosts).length > 0
      ? { defenderStatBoosts }
      : {}),
    ...(specialPost.cureDefenderStatuses &&
    specialPost.cureDefenderStatuses.length > 0
      ? { cureDefenderStatuses: specialPost.cureDefenderStatuses }
      : {}),
    ...(specialPost.defenderNeutralDamage !== undefined
      ? { defenderNeutralDamage: specialPost.defenderNeutralDamage }
      : {}),
    ...(combinedPostWarningIt ? { warningIt: combinedPostWarningIt } : {}),
    eventsIt,
  };
}

/** Applies volatile badges (flinched / trappedRounds) immutably to a Pokémon. */
export function applyVolatileBadges(
  pokemon: PokemonInstance,
  badges: { flinched?: boolean; trappedRounds?: number },
  options?: {
    attackerAbility?:
      | string
      | Pick<PokemonInstance, 'abilityId' | 'volatileAbilityId'>;
    masterOverride?: boolean;
  },
): PokemonInstance {
  let next = pokemon;
  // Corebook v3.0 ITA [p. 89, p. 91]: un Pokémon può Tentennare al massimo 1 volta per Round (salvo Override Master)
  if (
    badges.flinched &&
    (!pokemon.flinchedThisRound || options?.masterOverride) &&
    !checkStatusImmunityByAbility(pokemon, 'flinched', options).immune
  ) {
    next = { ...next, flinched: true, flinchedThisRound: true };
  }
  if (badges.trappedRounds && badges.trappedRounds > 0) {
    const nextTrapped = Math.max(
      next.trappedRounds ?? 0,
      Math.floor(badges.trappedRounds),
    );
    next = { ...next, trappedRounds: nextTrapped };
  }
  return next;
}

/** Clears Tentennamento (flinched) at the end of a Pokémon's action/turn (preserves flinchedThisRound). */
export function clearFlinchAfterAction(
  pokemon: PokemonInstance,
): PokemonInstance {
  if (!pokemon.flinched) return pokemon;
  return { ...pokemon, flinched: false };
}

/**
 * Cleans up volatile badges at end of round:
 * - Clears flinched and flinchedThisRound
 * - Decrements trappedRounds (if < 99) and frees the Pokémon at 0
 */
export function tickVolatileBadgesEndOfRound(pokemon: PokemonInstance): {
  updatedPokemon: PokemonInstance;
  events: string[];
} {
  const events: string[] = [];
  let updated: PokemonInstance = pokemon;

  if (updated.flinched || updated.flinchedThisRound) {
    updated = { ...updated, flinched: false, flinchedThisRound: false };
  }

  if (updated.trappedRounds && updated.trappedRounds > 0) {
    if (updated.trappedRounds < 99) {
      const nextRounds = Math.max(0, updated.trappedRounds - 1);
      updated = { ...updated, trappedRounds: nextRounds };
      if (nextRounds === 0) {
        events.push(`${pokemon.nickname} si libera dall'Intrappolamento!`);
      }
    }
  }

  return { updatedPokemon: updated, events };
}

// ---------------------------------------------------------------------------
// Preview Efficacia Tipo per la UI Arena (Blocco 2.0-B)
// ---------------------------------------------------------------------------

export type MoveEffectivenessTag =
  | 'super'
  | 'not_very'
  | 'immune'
  | 'neutral'
  | 'none';

export interface MoveEffectivenessPreview {
  tag: MoveEffectivenessTag;
  modifier: -2 | -1 | 0 | 1 | 2;
  multiplier: number;
  immune: boolean;
  labelIt: string;
  shortLabelIt: string;
  effectiveDefenderTypes: PokemonType[];
}

/**
 * Computes a concise type-effectiveness preview of a move against the active defender,
 * accounting for Support moves ('none'), active defender Tera Type, and known ability/item immunities.
 */
export function getMoveEffectivenessPreview(
  move: Pick<MoveData, 'type' | 'category'> &
    Partial<Pick<MoveData, 'id' | 'isSound' | 'isWind' | 'target'>>,
  defender: Pick<PokemonInstance, 'abilityId' | 'volatileAbilityId' | 'heldItem' | 'itemKnockedOff'>,
  defenderSpecies: Pick<PokemonSpecies, 'types'>,
  typeChart: TypeChart,
  options?: {
    attackerTransform?: ActiveTransformation | null;
    defenderTransform?: ActiveTransformation;
    attackerAbilityId?: string;
    weather?: WeatherId;
    terrain?: TerrainId;
  },
): MoveEffectivenessPreview {
  const effectiveDefenderTypes: PokemonType[] =
    options?.defenderTransform?.kind === 'terastallize' &&
    options.defenderTransform.teraType
      ? [options.defenderTransform.teraType]
      : [...defenderSpecies.types];

  const damageImmunityDefenderAbility = getDefenderEffectiveAbilityForAttack(
    options?.attackerAbilityId,
    defender,
    'damage-immunity',
  );
  const fullEffectDefenderAbility = getDefenderEffectiveAbilityForAttack(
    options?.attackerAbilityId,
    defender,
    'full-effect',
  );

  if (move.category === 'Support') {
    const targetsSelfOrField =
      move.target === 'self' || move.target === 'battlefield';
    if (!targetsSelfOrField && fullEffectDefenderAbility === 'corpo-aureo') {
      return {
        tag: 'immune',
        modifier: 0,
        multiplier: 0,
        immune: true,
        labelIt: 'Immune (Corpo Aureo)',
        shortLabelIt: 'Immune',
        effectiveDefenderTypes,
      };
    }
    return {
      tag: 'none',
      modifier: 0,
      multiplier: 1,
      immune: false,
      labelIt: 'Supporto',
      shortLabelIt: '—',
      effectiveDefenderTypes,
    };
  }

  const effectiveMoveFlags = getEffectiveMoveFlags({
    id: move.id ?? '',
    isSound: move.isSound,
    isWind: move.isWind,
  });

  if (
    effectiveMoveFlags.isSound &&
    hasAbility(damageImmunityDefenderAbility, 'soundproof')
  ) {
    return {
      tag: 'immune',
      modifier: 0,
      multiplier: 0,
      immune: true,
      labelIt: 'Immune (Antisuono)',
      shortLabelIt: 'Immune',
      effectiveDefenderTypes,
    };
  }

  if (
    effectiveMoveFlags.isWind &&
    hasAbility(damageImmunityDefenderAbility, 'vento-propizio', 'wind-rider')
  ) {
    return {
      tag: 'immune',
      modifier: 0,
      multiplier: 0,
      immune: true,
      labelIt: 'Immune (Vento Propizio)',
      shortLabelIt: 'Immune',
      effectiveDefenderTypes,
    };
  }

  const effectiveMoveType = move.id
    ? getEffectiveMoveType(
        { id: move.id, type: move.type },
        options?.weather,
        options?.terrain,
        options?.attackerTransform,
      )
    : move.type;

  const eff = getTypeEffectiveness(
    effectiveMoveType,
    effectiveDefenderTypes,
    typeChart,
    damageImmunityDefenderAbility,
    isHeldItemActive(defender) ? defender.heldItem : undefined,
    options?.weather,
    isDamageImmunityBypassAbility(options?.attackerAbilityId),
  );

  if (eff.immune) {
    return {
      tag: 'immune',
      modifier: 0,
      multiplier: 0,
      immune: true,
      labelIt: eff.labelIt,
      shortLabelIt: 'Immune',
      effectiveDefenderTypes,
    };
  }

  if (damageImmunityDefenderAbility === 'magidifesa' && eff.modifier <= 0) {
    return {
      tag: 'immune',
      modifier: eff.modifier,
      multiplier: 0,
      immune: true,
      labelIt: 'Immune (Magidifesa)',
      shortLabelIt: 'Immune',
      effectiveDefenderTypes,
    };
  }

  if (eff.modifier === 2) {
    return {
      tag: 'super',
      modifier: 2,
      multiplier: 4,
      immune: false,
      labelIt: eff.labelIt,
      shortLabelIt: 'Super (+2)',
      effectiveDefenderTypes,
    };
  }
  if (eff.modifier === 1) {
    return {
      tag: 'super',
      modifier: 1,
      multiplier: 2,
      immune: false,
      labelIt: eff.labelIt,
      shortLabelIt: 'Super (+1)',
      effectiveDefenderTypes,
    };
  }
  if (eff.modifier === -1) {
    return {
      tag: 'not_very',
      modifier: -1,
      multiplier: 0.5,
      immune: false,
      labelIt: eff.labelIt,
      shortLabelIt: 'Poco (−1)',
      effectiveDefenderTypes,
    };
  }
  if (eff.modifier === -2) {
    return {
      tag: 'not_very',
      modifier: -2,
      multiplier: 0.25,
      immune: false,
      labelIt: eff.labelIt,
      shortLabelIt: 'Quasi 0 (−2)',
      effectiveDefenderTypes,
    };
  }

  return {
    tag: 'neutral',
    modifier: 0,
    multiplier: 1,
    immune: false,
    labelIt: eff.labelIt,
    shortLabelIt: 'Neutro',
    effectiveDefenderTypes,
  };
}

// =============================================================================
// alpha-2.2.S — Flusso Lotta Zero Clic
// =============================================================================

// Contact status abilities (resolveContactStatusAbilities) are extracted into
// ./statuses.ts and re-exported above.

export interface ResolveMoxieOnKoInput {
  attacker: Pick<PokemonInstance, 'nickname' | 'abilityId'> &
    Partial<Pick<PokemonInstance, 'volatileAbilityId'>>;
  defenderHpAfter: number;
  currentChannels?: DetailedStatModifiers;
  fallbackStrengthNet?: number;
}

export interface ResolveMoxieOnKoResult {
  triggered: boolean;
  nextChannels?: DetailedStatModifiers;
  netStrength: number;
  changed: boolean;
  logIt?: string;
}

/**
 * Corebook 3.0 ITA p. 556: Arroganza (Moxie) — if the defender drops to 0 HP,
 * applies a stacking +1 Forza modifier to the attacker, capped at +3.
 */
export function resolveMoxieOnKo(
  input: ResolveMoxieOnKoInput,
): ResolveMoxieOnKoResult {
  if (
    input.defenderHpAfter > 0 ||
    !hasAbility(input.attacker, 'arroganza', 'moxie')
  ) {
    return {
      triggered: false,
      nextChannels: input.currentChannels,
      netStrength: input.fallbackStrengthNet ?? 0,
      changed: false,
    };
  }

  const statChange = applyStackingStatChange(
    input.currentChannels,
    'strength',
    1,
    input.fallbackStrengthNet ?? 0,
  );
  return {
    triggered: true,
    nextChannels: statChange.next,
    netStrength: statChange.netValue,
    changed: statChange.changed,
    logIt: statChange.changed
      ? `Arroganza (${input.attacker.nickname}): K.O. inflitto → +1 Forza (netto ${statChange.netValue >= 0 ? `+${statChange.netValue}` : statChange.netValue}).`
      : `Arroganza (${input.attacker.nickname}): K.O. inflitto (limite massimo +3 Forza già raggiunto).`,
  };
}

export type TwoTurnMoveClassification =
  | { kind: 'charge' }
  | { kind: 'out_of_range'; zone: OutOfRangeZone };

const OUT_OF_RANGE_BY_ID: Record<string, OutOfRangeZone> = {
  volo: 'sky',
  fly: 'sky',
  rimbalzo: 'sky',
  bounce: 'sky',
  cadutalibera: 'sky',
  'sky-drop': 'sky',
  fossa: 'underground',
  dig: 'underground',
  sub: 'underwater',
  dive: 'underwater',
  spettrotuffo: 'shadow',
  'phantom-force': 'shadow',
  oscurotuffo: 'shadow',
  'shadow-force': 'shadow',
};

export const CHARGE_CANONICAL_MOVE_IDS = new Set<string>([
  'solarraggio',
  'lama-solare',
  'raggiometeora',
  'aeroattacco',
  'capocciata',
  'geocontrollo',
  'elettroraggio',
  'elettrogelo',
  'vampagelida',
  'ventagliente',
  'cannonbecco',
  'centripugno',
]);

/**
 * Legacy and English aliases for 2-turn charge moves preserved for backward
 * compatibility with older saved rooms and unit tests. Canonical dataset IDs
 * live in `CHARGE_CANONICAL_MOVE_IDS`.
 */
export const CHARGE_LEGACY_ALIASES = new Set<string>([
  'solar-beam',
  'solarbeam',
  'solarlama',
  'solar-blade',
  'meteor-beam',
  'sky-attack',
  'skull-bash',
  'geomanzia',
  'geomancy',
  'electro-shot',
  'freeze-shock',
  'ice-burn',
  'razor-wind',
  'beak-blast',
  'focus-punch',
]);

const CHARGE_MOVE_IDS = new Set<string>([
  ...CHARGE_CANONICAL_MOVE_IDS,
  ...CHARGE_LEGACY_ALIASES,
]);

export const SOLAR_CANONICAL_MOVE_IDS = new Set<string>([
  'solarraggio',
  'lama-solare',
]);

/**
 * Legacy and English aliases for solar charge moves preserved for backward
 * compatibility with older saved rooms and unit tests. Canonical dataset IDs
 * live in `SOLAR_CANONICAL_MOVE_IDS`.
 */
export const SOLAR_LEGACY_ALIASES = new Set<string>([
  'solar-beam',
  'solarbeam',
  'solarlama',
  'solar-blade',
]);

const SOLAR_MOVE_IDS = new Set<string>([
  ...SOLAR_CANONICAL_MOVE_IDS,
  ...SOLAR_LEGACY_ALIASES,
]);

function normalizeMoveKey(move: Pick<MoveData, 'id' | 'nameIt'>): string {
  return (move.id || move.nameIt || '').trim().toLowerCase();
}

function normalizeMoveNameKey(move: Pick<MoveData, 'id' | 'nameIt'>): string {
  return (move.nameIt || move.id || '').trim().toLowerCase();
}

/**
 * alpha-2.2.S: Classifies a move into a 2-turn 'charge' move or 'out_of_range'
 * move with its tactical zone ('sky' | 'underground' | 'underwater' | 'shadow').
 */
export function detectTwoTurnMove(
  move: Pick<MoveData, 'id' | 'nameIt' | 'effectIt'>,
): TwoTurnMoveClassification | null {
  const idKey = normalizeMoveKey(move);
  const nameKey = normalizeMoveNameKey(move);

  const zone =
    getOwnRecordValue(OUT_OF_RANGE_BY_ID, idKey) ??
    getOwnRecordValue(OUT_OF_RANGE_BY_ID, nameKey);
  if (zone) {
    return { kind: 'out_of_range', zone };
  }

  if (CHARGE_MOVE_IDS.has(idKey) || CHARGE_MOVE_IDS.has(nameKey)) {
    return { kind: 'charge' };
  }

  const txt = (move.effectIt ?? '').toLowerCase();
  if (txt.includes('fuori tiro') && txt.includes('mossa caricata')) {
    if (txt.includes('terremoto') || txt.includes('magnitudo') || txt.includes('abisso')) {
      return { kind: 'out_of_range', zone: 'underground' };
    }
    if (txt.includes('surf') || txt.includes('mulinello')) {
      return { kind: 'out_of_range', zone: 'underwater' };
    }
    if (txt.includes('tuono') || txt.includes('raffica') || txt.includes('tornado')) {
      return { kind: 'out_of_range', zone: 'sky' };
    }
    return { kind: 'out_of_range', zone: 'shadow' };
  }

  if (txt.includes('mossa caricata')) {
    return { kind: 'charge' };
  }

  return null;
}

export interface EvaluateTwoTurnMoveStartInput {
  move: Pick<MoveData, 'id' | 'nameIt' | 'effectIt'>;
  weather?: WeatherId;
  heldItemId?: string;
  forceImmediateRelease?: boolean;
  subject?: PokemonInstance;
  activePokemon?: readonly (PokemonInstance | null | undefined)[];
  itemsMap?: Record<string, ItemData>;
  masterOverride?: boolean;
}

export interface EvaluateTwoTurnMoveStartResult {
  classification: TwoTurnMoveClassification | null;
  isTwoTurn: boolean;
  skipCharge: boolean;
  skipReasonIt?: string;
  consumeHeldItem: boolean;
  turn1SelfBuffs: MoveStatChange[];
}

function isPowerHerbHeld(heldItemId?: string): boolean {
  if (!heldItemId) return false;
  const cleaned = heldItemId.trim().toLowerCase();
  return cleaned === 'vigorerba' || cleaned === 'power-herb';
}

/**
 * alpha-2.2.S: Evaluates Turn 1 of a 2-turn move (solar skip under Sunny,
 * Vigorerba consumption, Master override, and Turn 1 self-buffs like Capocciata / Raggiometeora).
 */
export function evaluateTwoTurnMoveStart(
  input: EvaluateTwoTurnMoveStartInput,
): EvaluateTwoTurnMoveStartResult {
  const classification = detectTwoTurnMove(input.move);
  if (!classification) {
    return {
      classification: null,
      isTwoTurn: false,
      skipCharge: true,
      consumeHeldItem: false,
      turn1SelfBuffs: [],
    };
  }

  const idKey = normalizeMoveKey(input.move);
  const nameKey = normalizeMoveNameKey(input.move);

  const turn1SelfBuffs: MoveStatChange[] = [];
  const isElectroShot =
    idKey === 'elettroraggio' ||
    idKey === 'electro-shot' ||
    nameKey === 'elettroraggio';
  if (idKey === 'capocciata' || idKey === 'skull-bash' || nameKey === 'capocciata') {
    turn1SelfBuffs.push({ target: 'self', stat: 'defense', delta: 1 });
  } else if (
    idKey === 'raggiometeora' ||
    idKey === 'meteor-beam' ||
    nameKey === 'raggiometeora' ||
    isElectroShot
  ) {
    turn1SelfBuffs.push({ target: 'self', stat: 'special', delta: 1 });
  }

  if (input.forceImmediateRelease) {
    return {
      classification,
      isTwoTurn: true,
      skipCharge: true,
      skipReasonIt: 'Rilascio immediato autorizzato dal Master.',
      consumeHeldItem: false,
      turn1SelfBuffs,
    };
  }

  const effectiveTwoTurnWeather = getEffectiveWeatherForPokemon(input.weather, {
    subject: input.subject,
    activePokemon: input.activePokemon,
    itemsMap: input.itemsMap,
    masterOverride: input.masterOverride,
  });
  const isSolarMove = SOLAR_MOVE_IDS.has(idKey) || SOLAR_MOVE_IDS.has(nameKey);
  if (isSolarMove && isSunnyWeather(effectiveTwoTurnWeather)) {
    return {
      classification,
      isTwoTurn: true,
      skipCharge: true,
      skipReasonIt: 'Giornodisole attivo: carica saltata!',
      consumeHeldItem: false,
      turn1SelfBuffs,
    };
  }

  if (isElectroShot && isRainWeather(effectiveTwoTurnWeather)) {
    return {
      classification,
      isTwoTurn: true,
      skipCharge: true,
      skipReasonIt: 'Pioggia attiva: carica di Elettroraggio saltata!',
      consumeHeldItem: false,
      turn1SelfBuffs,
    };
  }

  if (isPowerHerbHeld(input.heldItemId)) {
    return {
      classification,
      isTwoTurn: true,
      skipCharge: true,
      skipReasonIt: 'Vigorerba consumata: carica saltata!',
      consumeHeldItem: true,
      turn1SelfBuffs,
    };
  }

  return {
    classification,
    isTwoTurn: true,
    skipCharge: false,
    consumeHeldItem: false,
    turn1SelfBuffs,
  };
}

const ZONE_HIT_EXCEPTIONS: Record<OutOfRangeZone, ReadonlySet<string>> = {
  underground: new Set([
    'terremoto',
    'earthquake',
    'magnitudo',
    'magnitude',
    'abisso',
    'fissure',
    'geoforza',
    'earth-power',
    'battipiedi',
    'stomping-tantrum',
  ]),
  sky: new Set([
    'tuono',
    'thunder',
    'tifone',
    'hurricane',
    'raffica',
    'gust',
    'stramontante',
    'sky-uppercut',
    'abbattimento',
    'smack-down',
    'tornado',
    'twister',
  ]),
  underwater: new Set([
    'surf',
    'mulinello',
    'whirlpool',
    'idrovampata',
    'scald',
    'liofilizzazione',
    'freeze-dry',
    'purogelo',
    'sheer-cold',
  ]),
  shadow: new Set(),
};

const OUT_OF_RANGE_BYPASS_NO_VULNERABILITY: ReadonlySet<string> = new Set([
  'sonicboom',
  'sonic-boom',
  'sonic boom',
  // Corebook v3.0 ITA [p. 463]: Primopulsar colpisce bersagli Fuori Tiro senza Vulnerabilità
  'primopulsar',
  'origin-pulse',
  'origin pulse',
  // Corebook v3.0 ITA [p. 537]: Spade Telluriche colpisce bersagli Fuori Tiro senza Vulnerabilità
  'spade-telluriche',
  'spade telluriche',
  'spadetelluriche',
  'precipice-blades',
  'precipice blades',
]);

const ZONE_LABELS_IT: Record<OutOfRangeZone, string> = {
  sky: 'in volo',
  underground: 'sottoterra',
  underwater: 'sott’acqua',
  shadow: 'nelle ombre',
};

/**
 * Corebook v3.0 ITA [p. 84, 87, 463, 518, 535, 542-544, 576]:
 * Checks whether an incoming move can hit a defender currently in
 * `defender.outOfRange`. Allows Sonicboom (without triggering Vulnerabilità)
 * and canonical zone counter-moves (triggering `isVulnerableHit: true`).
 * Does NOT allow generic `neverMiss` moves or `Nullodifesa` to pierce Fuori Tiro.
 */
export function checkOutOfRangeIntangibility(
  defender: Pick<PokemonInstance, 'nickname' | 'outOfRange'> &
    Partial<Pick<PokemonInstance, 'abilityId' | 'volatileAbilityId'>>,
  move: Pick<MoveData, 'id' | 'nameIt' | 'neverMiss'>,
  _options?: {
    attackerAbilityId?: string;
    attacker?: Pick<PokemonInstance, 'abilityId' | 'volatileAbilityId'>;
  },
): { canHit: boolean; isVulnerableHit: boolean; reasonIt?: string } {
  void _options;
  const oor = defender.outOfRange;
  if (!oor) return { canHit: true, isVulnerableHit: false };

  const idKey = normalizeMoveKey(move);
  const nameKey = normalizeMoveNameKey(move);

  if (
    OUT_OF_RANGE_BYPASS_NO_VULNERABILITY.has(idKey) ||
    OUT_OF_RANGE_BYPASS_NO_VULNERABILITY.has(nameKey)
  ) {
    return { canHit: true, isVulnerableHit: false };
  }

  const exceptions = ZONE_HIT_EXCEPTIONS[oor.zone];
  if (exceptions.has(idKey) || exceptions.has(nameKey)) {
    return { canHit: true, isVulnerableHit: true };
  }

  return {
    canHit: false,
    isVulnerableHit: false,
    reasonIt: `${defender.nickname} è Fuori Tiro (${ZONE_LABELS_IT[oor.zone]} con ${oor.moveNameIt}): ${move.nameIt} manca il bersaglio.`,
  };
}

export interface EvaluateWildEscapeOptions extends FleeAttemptOptions {
  masterOverride?: boolean;
  rng?: () => number;
}

export interface EvaluateWildEscapeResult {
  canAttempt: boolean;
  escaped: boolean;
  autoEscapeSource?: 'run-away' | 'smoke-ball' | 'master-override';
  blockedByTrap?: boolean;
  fleeRoll?: FleeAttemptResult;
  summaryText: string;
}

/**
 * alpha-2.2.S: Extended wild escape evaluator supporting Fugafacile (bypasses trap),
 * Palla Fumo (auto escape), trappedRounds blocking (with Master override), and standard roll.
 */
export function evaluateWildEscape(
  runner: PokemonInstance,
  opponent: PokemonInstance,
  options?: EvaluateWildEscapeOptions,
): EvaluateWildEscapeResult {
  const trapped = (runner.trappedRounds ?? 0) > 0;
  const hasRunAway = hasAbility(runner, 'run-away', 'fugafacile');
  const heldMeta = getHeldItemBattleMetadata(
    isHeldItemActive(runner) ? runner.heldItem : undefined,
  );

  if (hasRunAway) {
    return {
      canAttempt: true,
      escaped: true,
      autoEscapeSource: 'run-away',
      summaryText: `${runner.nickname} fugge automaticamente grazie a Fugafacile${trapped ? ' (ignora Intrappolamento)' : ''}!`,
    };
  }

  if (options?.masterOverride) {
    return {
      canAttempt: true,
      escaped: true,
      autoEscapeSource: 'master-override',
      summaryText: `${runner.nickname} fugge per autorizzazione del Master.`,
    };
  }

  if (trapped) {
    return {
      canAttempt: false,
      escaped: false,
      blockedByTrap: true,
      summaryText: `${runner.nickname} è intrappolato (${runner.trappedRounds} round rimanenti) e non può fuggire senza Fugafacile o override del Master.`,
    };
  }

  if (heldMeta.smokeBallGuaranteedEscape) {
    return {
      canAttempt: true,
      escaped: true,
      autoEscapeSource: 'smoke-ball',
      summaryText: `${runner.nickname} fugge automaticamente grazie a Palla Fumo!`,
    };
  }

  const fleeRoll = rollFleeAttempt(runner, opponent, options?.rng, options);
  return {
    canAttempt: true,
    escaped: fleeRoll.escaped,
    fleeRoll,
    summaryText: fleeRoll.summaryText,
  };
}

export interface CombatDisobedienceInfo {
  requiresCheck: boolean;
  reasonIt?: string;
  rankGap: number;
  lowLoyalty: boolean;
  difficulty: number;
  dicePool: number;
}

export interface DisobedienceCheckResult extends CombatDisobedienceInfo {
  roll?: DiceRollResult;
  obeys: boolean;
  summaryIt: string;
}

/**
 * Corebook 3.0 ITA [p. 29, 110] Disobedience evaluation delegated to
 * `getDisobedienceStatus` in `maneuvers.ts` (rank gap only: +1 rolls Loyalty vs 3,
 * +2 or more enforces automatic Extreme Disobedience).
 */
export function getCombatDisobedienceInfo(
  pokemon: Pick<PokemonInstance, 'rank' | 'loyalty'>,
  trainer: Pick<Trainer, 'rank' | 'insight' | 'socialAttributes'>,
): CombatDisobedienceInfo {
  const status = getDisobedienceStatus(
    pokemon as PokemonInstance,
    trainer.rank,
  );
  const rankGap = Math.max(
    0,
    getRankIndex(pokemon.rank) - getRankIndex(trainer.rank),
  );
  const lowLoyalty = pokemon.loyalty <= 1;

  if (!status.required || status.level === 'none') {
    return {
      requiresCheck: false,
      rankGap: 0,
      lowLoyalty,
      difficulty: 0,
      dicePool: 0,
    };
  }

  if (status.level === 'high' || status.actsIndependently) {
    return {
      requiresCheck: true,
      reasonIt: status.reasonIt,
      rankGap,
      lowLoyalty,
      difficulty: 0,
      dicePool: 0,
    };
  }

  const loyaltyPool = Math.max(
    0,
    Number.isFinite(pokemon.loyalty) ? Math.floor(pokemon.loyalty) : 0,
  );

  return {
    requiresCheck: true,
    reasonIt: status.reasonIt,
    rankGap,
    lowLoyalty,
    difficulty: status.difficulty,
    dicePool: loyaltyPool,
  };
}

/**
 * Corebook 3.0 ITA [p. 29, 110] Combat disobedience check delegated to
 * `rollDisobedienceCheck` in `maneuvers.ts`.
 */
export function rollCombatDisobedienceCheck(
  pokemon: Pick<PokemonInstance, 'nickname' | 'rank' | 'loyalty'>,
  trainer: Pick<Trainer, 'rank' | 'insight' | 'socialAttributes'>,
  rng: () => number = Math.random,
): DisobedienceCheckResult {
  const info = getCombatDisobedienceInfo(pokemon, trainer);
  const res = rollDisobedienceCheck(
    trainer as Trainer,
    pokemon as PokemonInstance,
    rng,
  );

  if (!info.requiresCheck) {
    return {
      ...info,
      obeys: true,
      summaryIt: res.summaryText,
    };
  }

  if (res.status.level === 'high' || res.status.actsIndependently) {
    return {
      ...info,
      obeys: false,
      summaryIt: res.summaryText,
    };
  }

  return {
    ...info,
    roll: res.diceRoll,
    obeys: res.obeys,
    summaryIt: res.summaryText,
  };
}

