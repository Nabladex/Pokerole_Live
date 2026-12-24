import {
  checkEmergencyExitTrigger,
  checkStatusImmunityByAbility,
  getDefenderEffectiveAbilityForAttack,
  getEffectiveAbilityId,
  hasAbility,
  isImmuneToIndirectDamage,
  isMoldBreakerAbility,
  normalizeAbilityId,
  resolveStatChangeWithAbilities,
} from './abilities';
import {
  rollChanceDice,
  rollDicePool,
  type ChanceRollResult,
  type DiceRollResult,
} from './dice';
import {
  getHeldItemBattleMetadata,
  getHeldItemEffect,
  getWeatherRockBonusRounds,
  isAirBalloonActive,
  isHeldItemActive,
  tryTriggerHeldBerry,
} from './heldItems';
import {
  absorbDamageWithSubstitute,
  doesMoveBypassSubstitute,
  getEffectiveMoveFlags,
  getEffectiveMoveType,
  isBatonPassMove,
  isPerishSongMove,
  isSubstituteMove,
  isTransformMove,
  resolveDynamicMoveBonus,
  resolveSpecialDamageFormula,
  resolveSpecialPostMoveEffects,
  type LastDamageTakenRecord,
} from './moveFormulas';
import {
  RANK_CONFIGS,
  calculateDerivedStats,
  clampCombatStat,
  clampDefenseStat,
  getEffectivePhysicalAttribute,
  getPainPenalization,
  getRankIndex,
} from './ranks';
import { COVER_CONFIGS } from './maneuvers';
import type {
  ActiveStatus,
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
 */
export function applyNonStackingStatChange(
  current: DetailedStatModifiers | undefined,
  stat: keyof StatModifiers,
  delta: number,
  fallbackNet = 0,
): NonStackingStatChangeResult {
  const existing = current?.[stat];
  const buff = existing ? existing.buff : Math.max(0, fallbackNet);
  const debuff = existing ? existing.debuff : Math.max(0, -fallbackNet);

  let nextBuff = buff;
  let nextDebuff = debuff;

  if (delta > 0) {
    nextBuff = Math.max(buff, Math.min(3, delta));
  } else if (delta < 0) {
    nextDebuff = Math.max(debuff, Math.min(3, -delta));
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

export interface TypeEffectivenessResult {
  modifier: -2 | -1 | 0 | 1 | 2;
  immune: boolean;
  labelIt: string;
}

export function getTypeEffectiveness(
  moveType: PokemonType,
  defenderTypes: PokemonType[],
  typeChart: TypeChart,
  defenderAbilityId?: string,
  defenderHeldItem?: string,
): TypeEffectivenessResult {
  const held = getHeldItemEffect(defenderHeldItem);
  const bypassImmunity =
    Boolean(held?.removeImmunities) ||
    (Boolean(held?.removeGroundImmunity) && moveType === 'Ground');

  if (!bypassImmunity && defenderAbilityId) {
    const ab = normalizeAbilityId(defenderAbilityId);
    if (
      (ab === 'lightning-rod' || ab === 'volt-absorb' || ab === 'motor-drive') &&
      moveType === 'Electric'
    ) {
      return { modifier: 0, immune: true, labelIt: 'Immune (Abilità Elettro)' };
    }
    if (ab === 'levitate' && moveType === 'Ground') {
      return { modifier: 0, immune: true, labelIt: 'Immune (Levitazione)' };
    }
    if (ab === 'flash-fire' && moveType === 'Fire') {
      return { modifier: 0, immune: true, labelIt: 'Immune (Fuocardore)' };
    }
    if (
      (ab === 'water-absorb' || ab === 'storm-drain' || ab === 'dry-skin') &&
      moveType === 'Water'
    ) {
      return { modifier: 0, immune: true, labelIt: 'Immune (Abilità Acqua)' };
    }
    if (ab === 'sap-sipper' && moveType === 'Grass') {
      return { modifier: 0, immune: true, labelIt: 'Immune (Mangiaerba)' };
    }
  }

  if (!bypassImmunity && held?.airBalloon && moveType === 'Ground') {
    return { modifier: 0, immune: true, labelIt: 'Immune (Palloncino)' };
  }

  let total = 0;
  for (const defType of defenderTypes) {
    const entry = typeChart[defType];
    if (!entry) continue;
    if (!bypassImmunity && entry.immunities.includes(moveType)) {
      return {
        modifier: 0,
        immune: true,
        labelIt: 'Immune (0 danni)',
      };
    }
    if (entry.weaknesses.includes(moveType)) {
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

function getConfusionRemovedSuccesses(rank: PokemonInstance['rank']): number {
  const tier = RANK_CONFIGS[rank].tier;
  if (tier <= 3) return 1;
  if (tier <= 6) return 2;
  return 3;
}

function getConfusionPenaltyIfActive(pokemon: PokemonInstance): number {
  const confused = pokemon.statuses.some((s) => s.id === 'confusion');
  return confused ? getConfusionRemovedSuccesses(pokemon.rank) : 0;
}

function isPinchAbilityActive(
  pokemon: PokemonInstance,
  species: PokemonSpecies,
  moveType: PokemonType,
): boolean {
  const maxHp = calculateDerivedStats(pokemon, species, 'videogame').maxHp;

  if (pokemon.currentHp > Math.floor(maxHp / 2)) return false;

  const ab = getEffectiveAbilityId(pokemon);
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
): boolean {
  const ab = getEffectiveAbilityId(pokemon);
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
): number {
  if (attr === 'will') {
    return calculateDerivedStats(pokemon, species, defenseMode, modifiers, {
      weather,
      terrain,
    }).maxWill;
  }
  if (PHYSICAL_KEYS.includes(attr)) {
    let val = getEffectivePhysicalAttribute(
      pokemon,
      attr as PhysicalAttributeKey,
      modifiers,
      { weather, terrain },
    );
    const ab = getEffectiveAbilityId(pokemon);
    if (weather === 'sunny' && attr === 'special' && ab === 'solar-power') {
      val = clampCombatStat(val + 2);
    }
    return val;
  }
  return pokemon.socialAttributes[attr as SocialAttributeKey];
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
  preferredAttribute?: AttributeOrTraitKey;
  preferredSkill?: SkillKey;
  weather?: WeatherId;
  terrain?: TerrainId;
  envChallenge?: EnvChallengeId;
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
  tangledFeetPenalty: number;
  painPenalty: number;
  confusionPenalty: number;
  cursedPenalty?: number;
  accuracyDebuffPenalty: number;
  critThreshold: number;
  blockedByGoodAsGold?: boolean;
  blockedReasonIt?: string;
  formulaText: string;
}

export interface AccuracyRollResult {
  breakdown: AccuracyBreakdown;
  diceRoll: DiceRollResult;
  netSuccesses: number;
  hit: boolean;
  isCriticalHit: boolean;
  isCriticalFailure: boolean;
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
  } = input;

  const attrCandidates = move.accuracyAttributes;
  let chosenAttr = attrCandidates[0];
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
        weather,
        terrain,
      );
      if (score > bestScore) {
        bestScore = score;
        chosenAttr = candidate;
      }
    }
  }

  const attributeValue = getAttributeScore(
    attacker,
    attackerSpecies,
    chosenAttr,
    defenseMode,
    attackerModifiers,
    weather,
    terrain,
  );

  const skillCandidates = move.accuracySkills;
  let chosenSkill = skillCandidates[0];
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

  const skillValue =
    attacker.skills[chosenSkill as keyof typeof attacker.skills] ?? 0;

  const rankCfg = RANK_CONFIGS[attacker.rank];
  const masterSkillBonus = rankCfg.skillRollBonusDice;
  const accuracyPositiveBuff =
    (attackerModifiers?.accuracy ?? 0) > 0 ? attackerModifiers!.accuracy! : 0;
  const attackerAb = getEffectiveAbilityId(attacker);
  const defenderAb = getDefenderEffectiveAbilityForAttack(attacker, defender);
  const effectiveMoveType = getEffectiveMoveType(move, weather);
  const compoundEyesBonus = attackerAb === 'compound-eyes' ? 2 : 0;
  const wideLensBonus =
    isHeldItemActive(attacker) &&
    getHeldItemEffect(attacker.heldItem)?.wideLens
      ? 1
      : 0;
  const totalExtra =
    extraDice + accuracyPositiveBuff + compoundEyesBonus + wideLensBonus;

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
    { weather, terrain },
  );

  const lowAccuracyPenalty = move.lowAccuracy ?? 0;
  const hustlePenalty =
    attackerAb === 'hustle' && move.category === 'Physical' ? 1 : 0;
  const denseJunglePenalty =
    envChallenge === 'dense-jungle' && move.isRanged ? 1 : 0;
  const tangledFeetPenalty =
    defender &&
    defenderAb === 'tangled-feet' &&
    defender.statuses.some((s) => s.id === 'confusion')
      ? 2
      : 0;

  const painIgnored =
    Boolean(ignorePainWithWill) ||
    chosenAttr === 'vitality' ||
    chosenAttr === 'will' ||
    isTypeImmuneToPainByAbility(attacker, effectiveMoveType);

  const painPenalty = painIgnored
    ? 0
    : Math.max(0, derived.pain.penalty - Math.max(0, ignoredPainSuccesses));
  const confusionPenalty = getConfusionPenaltyIfActive(attacker);
  const cursedPenalty = attacker.isCursed ? 1 : 0;
  const accuracyDebuffPenalty =
    attackerAb === 'keen-eye'
      ? 0
      : Math.max(0, -(attackerModifiers?.accuracy ?? 0));

  const removedSuccesses =
    lowAccuracyPenalty +
    hustlePenalty +
    denseJunglePenalty +
    tangledFeetPenalty +
    painPenalty +
    confusionPenalty +
    cursedPenalty +
    accuracyDebuffPenalty;

  const blockedByGoodAsGold = Boolean(
    defender &&
      move.category === 'Support' &&
      move.target !== 'self' &&
      move.target !== 'battlefield' &&
      defenderAb === 'corpo-aureo',
  );
  const blockedReasonIt = blockedByGoodAsGold
    ? `Corpo Aureo (${defender!.nickname}): blocca la mossa di Supporto ${move.nameIt}!`
    : undefined;

  const superLuckReduction = attackerAb === 'super-luck' ? 1 : 0;
  const critThreshold = Math.max(
    requiredSuccesses + 1,
    requiredSuccesses + (move.highCritical ? 2 : 3) - superLuckReduction,
  );

  const parts: string[] = [
    `${attributeValue} ${ATTRIBUTE_LABELS_IT[chosenAttr]}`,
    `${skillValue} ${SKILL_LABELS_IT[chosenSkill]}`,
  ];
  if (masterSkillBonus > 0) parts.push(`+${masterSkillBonus} Rango`);
  if (totalExtra !== 0) {
    parts.push(`${totalExtra > 0 ? '+' : ''}${totalExtra} Mod`);
  }

  let formulaText = `${parts.join(' + ')} = ${dicePool} d6 (Richiesti: ${requiredSuccesses})`;
  if (removedSuccesses > 0) {
    formulaText += ` [−${removedSuccesses} succ. penalità${
      cursedPenalty > 0 ? ', incl. −1 Maledizione' : ''
    }]`;
  }
  if (blockedByGoodAsGold) {
    formulaText += ' [Bloccata da Corpo Aureo]';
  }

  return {
    attributeKey: chosenAttr,
    attributeValue,
    skillKey: chosenSkill,
    skillValue,
    masterSkillBonus,
    extraDice: totalExtra,
    dicePool,
    requiredSuccesses,
    removedSuccesses,
    lowAccuracyPenalty,
    tangledFeetPenalty,
    painPenalty,
    confusionPenalty,
    cursedPenalty,
    accuracyDebuffPenalty,
    critThreshold,
    ...(blockedByGoodAsGold
      ? { blockedByGoodAsGold: true, blockedReasonIt }
      : {}),
    formulaText,
  };
}

export function rollAccuracy(
  input: AccuracyInput,
  rng: () => number = Math.random,
): AccuracyRollResult {
  const breakdown = calculateAccuracyPool(input);
  if (breakdown.blockedByGoodAsGold) {
    return {
      breakdown,
      diceRoll: { dice: [], successes: 0, diceCount: 0 },
      netSuccesses: 0,
      hit: false,
      isCriticalHit: false,
      isCriticalFailure: false,
      summaryText:
        breakdown.blockedReasonIt ??
        'Mossa di Supporto bloccata da Corpo Aureo!',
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
  } → ${outcomeTag}`;

  return {
    breakdown,
    diceRoll,
    netSuccesses,
    hit,
    isCriticalHit,
    isCriticalFailure,
    summaryText,
  };
}

export interface ReactionResult {
  allowed: boolean;
  blockedReason?: string;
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
    tailwindActive?: boolean;
    defenderTailwindActive?: boolean;
    attackerTransform?: ActiveTransformation;
    defenderTransform?: ActiveTransformation;
    itemsMap?: Record<string, ItemData>;
  },
  rng: () => number = Math.random,
): ReactionResult {
  const usesSocial = SOCIAL_KEYS.includes(incomingMove.accuracyAttributes[0]);

  if (reactionType === 'evasion') {
    if (incomingMove.neverMiss) {
      return {
        allowed: false,
        blockedReason:
          'Questa mossa è Inevitabile (Non Sbaglia Mai): non può essere Schivata.',
        reactionType,
        dicePool: 0,
        diceRoll: { dice: [], successes: 0, diceCount: 0 },
        removedSuccesses: 0,
        netSuccesses: 0,
        neededSuccesses: attackerNetSuccesses,
        succeeded: false,
        clashDamageToDefender: 0,
        clashDamageToAttacker: 0,
        summaryText: 'Schivata non consentita (Mossa Inevitabile).',
      };
    }
    if (incomingMove.target === 'battlefield' || usesSocial) {
      return {
        allowed: false,
        blockedReason: 'Le mosse Sociali o di Campo non possono essere Schivate.',
        reactionType,
        dicePool: 0,
        diceRoll: { dice: [], successes: 0, diceCount: 0 },
        removedSuccesses: 0,
        netSuccesses: 0,
        neededSuccesses: attackerNetSuccesses,
        succeeded: false,
        clashDamageToDefender: 0,
        clashDamageToAttacker: 0,
        summaryText: 'Schivata non consentita.',
      };
    }
  } else {
    if (
      incomingMove.category === 'Support' ||
      incomingMove.target === 'battlefield' ||
      usesSocial
    ) {
      return {
        allowed: false,
        blockedReason:
          'Mosse di Supporto, Sociali o di Campo non possono essere Contrastate.',
        reactionType,
        dicePool: 0,
        diceRoll: { dice: [], successes: 0, diceCount: 0 },
        removedSuccesses: 0,
        netSuccesses: 0,
        neededSuccesses: attackerNetSuccesses,
        succeeded: false,
        clashDamageToDefender: 0,
        clashDamageToAttacker: 0,
        summaryText: 'Contrasto non consentito.',
      };
    }
  }

  const statContext = {
    weather: options?.weather,
    terrain: options?.terrain,
    tailwindActive: options?.defenderTailwindActive ?? options?.tailwindActive,
  };
  const derived = calculateDerivedStats(
    defender,
    defenderSpecies,
    defenseMode,
    options?.defenderModifiers,
    statContext,
  );
  const rankCfg = RANK_CONFIGS[defender.rank];
  const clashMove = options?.clashMove;

  let dicePool = derived.evasionPool;
  let label = `${derived.effectiveDexterity} Destrezza + ${defender.skills.evasion ?? 0} Evasione`;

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
      options?.weather === 'sunny' &&
      getEffectiveAbilityId(defender) === 'solar-power'
    ) {
      attrVal = clampCombatStat(attrVal + 2);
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
    const effectiveDefenderTypes: PokemonType[] =
      options?.defenderTransform?.kind === 'terastallize' &&
      options.defenderTransform.teraType
        ? [options.defenderTransform.teraType]
        : defenderSpecies.types;
    const effectiveAttackerTypes: PokemonType[] =
      options?.attackerTransform?.kind === 'terastallize' &&
      options.attackerTransform.teraType
        ? [options.attackerTransform.teraType]
        : attackerSpecies.types;
    const incomingEffectiveType = getEffectiveMoveType(
      incomingMove,
      options?.weather,
    );
    const effectiveDefenderAbility = getDefenderEffectiveAbilityForAttack(
      options?.attacker,
      defender,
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
    );
    clashDamageToDefender = incomingEff.immune
      ? 0
      : Math.max(0, 1 + incomingEff.modifier);

    if (clashMove) {
      const clashEffectiveType = getEffectiveMoveType(
        clashMove,
        options?.weather,
      );
      const effectiveAttackerAbility = options?.attacker
        ? getDefenderEffectiveAbilityForAttack(defender, options.attacker)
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

  return {
    allowed: true,
    reactionType,
    dicePool,
    diceRoll,
    removedSuccesses,
    netSuccesses,
    neededSuccesses: attackerNetSuccesses,
    succeeded,
    clashDamageToDefender,
    clashDamageToAttacker,
    summaryText,
  };
}

export interface DamageInput {
  attacker: PokemonInstance;
  attackerSpecies: PokemonSpecies;
  defender: PokemonInstance;
  defenderSpecies: PokemonSpecies;
  move: MoveData;
  defenseMode: DefenseRuleMode;
  isCriticalHit?: boolean;
  attackerModifiers?: StatModifiers;
  defenderModifiers?: StatModifiers;
  ignorePainWithWill?: boolean;
  ignoredPainSuccesses?: number;
  holdBackHalf?: boolean;
  holdBackCritical?: boolean;
  forfeitAddedEffects?: boolean;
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
  defenderMaxHp?: number;
  alreadyHitByRuination?: boolean;
  ignoreRuinationLimit?: boolean;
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
  typeEffectiveness: TypeEffectivenessResult;
  formulaText: string;
  fixedDamage?: number;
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
  knockOffDefenderItem?: boolean;
  setDisguiseBroken?: boolean;
  setIceFaceBroken?: boolean;
  triggerDefenderPivot?: boolean;
  defenderStatBoosts?: Partial<StatModifiers>;
  popDefenderAirBalloon?: boolean;
  consumeDefenderWeaknessPolicy?: boolean;
  formulaSummaryText: string;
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

  const attackerAb = getEffectiveAbilityId(attacker);
  const effectiveDefenderAbility = getDefenderEffectiveAbilityForAttack(
    attacker,
    defender,
  );
  const isInfiltrator = attackerAb === 'infiltrator';
  const isAttackerUnaware = attackerAb === 'unaware';
  const isDefenderUnaware = effectiveDefenderAbility === 'unaware';

  const effectiveDefenderTypes: PokemonType[] =
    input.defenderTransform?.kind === 'terastallize' &&
    input.defenderTransform.teraType
      ? [input.defenderTransform.teraType]
      : defenderSpecies.types;

  const effectiveMoveType = getEffectiveMoveType(move, weather);
  const moveFlags = getEffectiveMoveFlags(move);
  const specialFormula = resolveSpecialDamageFormula({
    move,
    attacker,
    defender,
    defenderMaxHp: input.defenderMaxHp,
    defenderSpecies,
    defenseMode,
    alreadyHitByRuination: input.alreadyHitByRuination,
    ignoreRuinationLimit: input.ignoreRuinationLimit,
    lastDamageTaken: input.lastDamageTaken,
  });
  const ignoreAllImmunities = Boolean(specialFormula?.ignoreAllImmunities);

  const typeEffectiveness = ignoreAllImmunities
    ? { modifier: 0 as const, immune: false, labelIt: 'Neutro (ignora immunità)' }
    : getTypeEffectiveness(
        effectiveMoveType,
        effectiveDefenderTypes,
        typeChart,
        effectiveDefenderAbility,
        isHeldItemActive(defender) ? defender.heldItem : undefined,
      );

  if (move.category === 'Support') {
    const blockedByGoodAsGold =
      move.target !== 'self' &&
      move.target !== 'battlefield' &&
      effectiveDefenderAbility === 'corpo-aureo';
    if (blockedByGoodAsGold) {
      return {
        isSupport: true,
        immune: true,
        blockedByGoodAsGold: true,
        attackStatLabel: '-',
        attackStatValue: 0,
        movePower: 0,
        stab: 0,
        criticalBonus: 0,
        abilityBonus: 0,
        extraDice: 0,
        targetDefenseLabel: 'Corpo Aureo',
        targetDefenseValue: 0,
        rawPool: 0,
        finalDicePool: 0,
        damagePainPenalty: 0,
        typeEffectiveness: {
          modifier: 0,
          immune: true,
          labelIt: 'Immune (Corpo Aureo)',
        },
        formulaText: 'Corpo Aureo → Mossa di Supporto bloccata',
      };
    }
    return {
      isSupport: true,
      immune: false,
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
      typeEffectiveness,
      formulaText: 'Mossa di Supporto (nessun tiro Danni)',
    };
  }

  // Magidifesa (Wonder Guard): blocks all non-Super-Effective direct damaging moves (skipped if ignoreAllImmunities)
  if (
    !ignoreAllImmunities &&
    effectiveDefenderAbility === 'magidifesa' &&
    !typeEffectiveness.immune &&
    typeEffectiveness.modifier <= 0
  ) {
    return {
      isSupport: false,
      immune: true,
      attackStatLabel: move.category === 'Special' ? 'Speciale' : 'Forza',
      attackStatValue: 0,
      movePower: move.power,
      stab: 0,
      criticalBonus: 0,
      abilityBonus: 0,
      extraDice: 0,
      targetDefenseLabel: 'Magidifesa',
      targetDefenseValue: 0,
      rawPool: 0,
      finalDicePool: 0,
      damagePainPenalty: 0,
      typeEffectiveness: {
        modifier: typeEffectiveness.modifier,
        immune: true,
        labelIt: 'Bloccato da Magidifesa (non Super Efficace)',
      },
      formulaText: 'Magidifesa → 0 Danni (richiede mossa Super Efficace)',
    };
  }

  // Vento Propizio (Wind Rider): immune to opponent Wind moves (skipped if ignoreAllImmunities)
  if (
    !ignoreAllImmunities &&
    effectiveDefenderAbility === 'vento-propizio' &&
    moveFlags.isWind
  ) {
    return {
      isSupport: false,
      immune: true,
      blockedByWindRider: true,
      attackStatLabel: move.category === 'Special' ? 'Speciale' : 'Forza',
      attackStatValue: 0,
      movePower: move.power,
      stab: 0,
      criticalBonus: 0,
      abilityBonus: 0,
      extraDice: 0,
      targetDefenseLabel: 'Vento Propizio',
      targetDefenseValue: 0,
      rawPool: 0,
      finalDicePool: 0,
      damagePainPenalty: 0,
      typeEffectiveness: {
        modifier: 0,
        immune: true,
        labelIt: 'Immune (Vento Propizio)',
      },
      formulaText: 'Vento Propizio → 0 Danni (+1 Forza)',
    };
  }

  // Cover Completo (Corebook p. 76) blocks all damage unless Infiltrator or ignoreAllImmunities
  const coverCfg = COVER_CONFIGS[defenderCover] ?? COVER_CONFIGS.none;
  if (!ignoreAllImmunities && coverCfg.blocksAll && !isInfiltrator) {
    return {
      isSupport: false,
      immune: true,
      attackStatLabel: move.category === 'Special' ? 'Speciale' : 'Forza',
      attackStatValue: 0,
      movePower: move.power,
      stab: 0,
      criticalBonus: 0,
      abilityBonus: 0,
      extraDice: 0,
      targetDefenseLabel: 'Riparo Completo',
      targetDefenseValue: 0,
      rawPool: 0,
      finalDicePool: 0,
      damagePainPenalty: 0,
      typeEffectiveness: {
        modifier: 0,
        immune: true,
        labelIt: 'Bloccato da Riparo Completo',
      },
      formulaText: 'Riparo Completo → 0 Danni (ostacolo assorbe il colpo)',
    };
  }

  const defenderDerived = calculateDerivedStats(
    defender,
    defenderSpecies,
    defenseMode,
    isAttackerUnaware ? undefined : defenderModifiers,
    {
      weather,
      terrain: input.terrain,
      ignoreDefenderAbility: isMoldBreakerAbility(attacker),
    },
  );

  const isSoundImmune =
    moveFlags.isSound && effectiveDefenderAbility === 'soundproof';

  const isSpecial = move.category === 'Special';
  const targetDefenseLabel = isSpecial ? 'Dif. Sp.' : 'Difesa';
  let targetDefenseValue = isSpecial
    ? defenderDerived.effectiveSpDefense
    : defenderDerived.effectiveDefense;

  // Corebook p. 93: Sandstorm +1 Sp.Def for Rock; Hail/Snow +1 Def for Ice (cap 12 via clampDefenseStat)
  if (weather === 'sandstorm' && isSpecial && effectiveDefenderTypes.includes('Rock')) {
    targetDefenseValue = clampDefenseStat(targetDefenseValue + 1);
  }
  if (weather === 'hail' && !isSpecial && effectiveDefenderTypes.includes('Ice')) {
    targetDefenseValue = clampDefenseStat(targetDefenseValue + 1);
  }
  if (input.defenderTransform?.kind === 'mega') {
    targetDefenseValue = clampDefenseStat(targetDefenseValue + 1);
  }
  if (!isInfiltrator && coverCfg.defenseBonus > 0) {
    targetDefenseValue = clampDefenseStat(
      targetDefenseValue + coverCfg.defenseBonus,
    );
  }
  // Defensive Abilities (Blocco 2)
  if (!isSpecial && effectiveDefenderAbility === 'fur-coat') {
    targetDefenseValue = clampDefenseStat(targetDefenseValue + 2);
  }
  if (isSpecial && effectiveDefenderAbility === 'ice-scales') {
    targetDefenseValue = clampDefenseStat(targetDefenseValue + 2);
  }
  if (
    !isSpecial &&
    effectiveDefenderAbility === 'marvel-scale' &&
    defender.statuses.some((s) => s.id !== 'confusion')
  ) {
    targetDefenseValue = clampDefenseStat(targetDefenseValue + 2);
  }
  if (!isSpecial && !move.isRanged && effectiveDefenderAbility === 'fluffy') {
    targetDefenseValue = clampDefenseStat(targetDefenseValue + 2);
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
    return {
      isSupport: false,
      immune: true,
      attackStatLabel: isSpecial ? 'Speciale' : 'Forza',
      attackStatValue: 0,
      movePower: move.power,
      stab: 0,
      criticalBonus: 0,
      abilityBonus: 0,
      extraDice: 0,
      targetDefenseLabel,
      targetDefenseValue,
      rawPool: 0,
      finalDicePool: 0,
      damagePainPenalty: 0,
      typeEffectiveness: effResult,
      formulaText: `${effResult.labelIt} → 0 Danni`,
    };
  }

  if (specialFormula?.fixedDamage !== undefined) {
    return {
      isSupport: false,
      immune: false,
      attackStatLabel: isSpecial ? 'Speciale' : 'Forza',
      attackStatValue: 0,
      movePower: 0,
      stab: 0,
      criticalBonus: 0,
      abilityBonus: 0,
      extraDice: 0,
      targetDefenseLabel: 'Ignorata',
      targetDefenseValue: 0,
      rawPool: specialFormula.fixedDamage,
      finalDicePool: 0,
      damagePainPenalty: 0,
      typeEffectiveness,
      formulaText: specialFormula.labelIt,
      fixedDamage: specialFormula.fixedDamage,
      ...(ignoreAllImmunities ? { ignoreAllImmunities: true } : {}),
      ...(specialFormula.kind === 'ohko' ? { isOhko: true } : {}),
      ...(specialFormula.applyLethalDamage
        ? { applyLethalDamage: specialFormula.applyLethalDamage }
        : {}),
    };
  }

  let attackStatLabel = isSpecial ? 'Speciale' : 'Forza';
  let attackStatValue = getEffectivePhysicalAttribute(
    attacker,
    isSpecial ? 'special' : 'strength',
    isDefenderUnaware ? undefined : attackerModifiers,
    { weather, terrain: input.terrain },
  );

  if (!isSpecial && (attackerAb === 'huge-power' || attackerAb === 'pure-power')) {
    attackStatValue = clampCombatStat(attackStatValue + 2);
  }

  if (!isSpecial && move.damageAttributes?.includes('dexterity')) {
    const dexVal = getEffectivePhysicalAttribute(
      attacker,
      'dexterity',
      isDefenderUnaware ? undefined : attackerModifiers,
      { weather, terrain: input.terrain },
    );
    if (dexVal > attackStatValue) {
      attackStatValue = dexVal;
      attackStatLabel = 'Destrezza';
    }
  }

  if (
    isSpecial &&
    weather === 'sunny' &&
    attackerAb === 'solar-power'
  ) {
    attackStatValue = clampCombatStat(attackStatValue + 2);
  }

  if (input.attackerTransform?.kind === 'mega') {
    attackStatValue = clampCombatStat(attackStatValue + 2);
  }

  const hasBaseStab = attackerSpecies.types.includes(effectiveMoveType);
  const isTeraMatch =
    input.attackerTransform?.kind === 'terastallize' &&
    input.attackerTransform.teraType === effectiveMoveType;
  let stab = hasBaseStab ? (attackerAb === 'adaptability' ? 2 : 1) : 0;
  if (isTeraMatch) {
    stab = hasBaseStab ? Math.max(stab, 2) : Math.max(stab, 1);
  }

  const transformDamageBonus =
    (input.attackerTransform?.kind === 'dynamax' ||
    input.attackerTransform?.kind === 'gigamax'
      ? 2
      : 0) + (input.useZMove ? 3 : 0);
  const criticalBonus =
    isCriticalHit && !holdBackCritical
      ? attackerAb === 'sniper'
        ? 3
        : 2
      : 0;
  const pinchActive = isPinchAbilityActive(
    attacker,
    attackerSpecies,
    effectiveMoveType,
  );
  let abilityBonus = pinchActive ? 2 : 0;
  if (attackerAb === 'technician' && move.power > 0 && move.power <= 2) {
    abilityBonus += 2;
  }
  if (attackerAb === 'strong-jaw' && move.isBite) {
    abilityBonus += 2;
  }
  if (attackerAb === 'sharpness' && move.isCutter) {
    abilityBonus += 2;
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
    move.chanceEffects &&
    move.chanceEffects.length > 0
  ) {
    abilityBonus += 2;
  }
  if (
    effectiveDefenderAbility === 'thick-fat' &&
    (effectiveMoveType === 'Fire' || effectiveMoveType === 'Ice')
  ) {
    abilityBonus -= 1;
  }
  if (
    effectiveDefenderAbility === 'fluffy' &&
    effectiveMoveType === 'Fire'
  ) {
    abilityBonus += 1;
  }
  if (
    effectiveDefenderAbility === 'multiscale' &&
    defender.currentHp >= defenderDerived.maxHp
  ) {
    abilityBonus -= 2;
  }
  if (
    attackerAb === 'silicoforza' &&
    weather === 'sandstorm' &&
    (effectiveMoveType === 'Ground' ||
      effectiveMoveType === 'Rock' ||
      effectiveMoveType === 'Steel')
  ) {
    abilityBonus += 1;
  }
  if (effectiveDefenderAbility === 'antiproiettile' && moveFlags.isBullet) {
    abilityBonus -= 1;
  }
  if (effectiveDefenderAbility === 'antifuoco' && effectiveMoveType === 'Fire') {
    abilityBonus -= 2;
  }
  if (effectiveDefenderAbility === 'dry-skin' && effectiveMoveType === 'Fire') {
    abilityBonus += 1;
  }
  if (
    effectiveDefenderAbility === 'sale-purificante' &&
    effectiveMoveType === 'Ghost'
  ) {
    abilityBonus -= 3;
  }

  // Weather, Terrain & Environmental Challenge damage dice modifiers (Corebook pp. 82, 92-95)
  let fieldBonus = 0;
  if (weather === 'sunny') {
    if (effectiveMoveType === 'Fire') fieldBonus += 1;
    if (effectiveMoveType === 'Water') fieldBonus -= 1;
  } else if (weather === 'rain') {
    if (effectiveMoveType === 'Water') fieldBonus += 1;
    if (effectiveMoveType === 'Fire') fieldBonus -= 1;
  } else if (weather === 'hail' && effectiveMoveType === 'Ice') {
    fieldBonus += 1;
  }

  const terrain = input.terrain ?? 'none';
  if (terrain === 'grassy' && effectiveMoveType === 'Grass') fieldBonus += 1;
  if (terrain === 'electric' && effectiveMoveType === 'Electric') fieldBonus += 1;
  if (terrain === 'psychic' && effectiveMoveType === 'Psychic') fieldBonus += 1;
  if (terrain === 'misty' && effectiveMoveType === 'Dragon') fieldBonus -= 1;

  if (envChallenge === 'elevated-platforms' && move.isRanged) {
    fieldBonus += 1;
  }
  if (envChallenge === 'sprinklers') {
    if (effectiveMoveType === 'Water' || effectiveMoveType === 'Electric') fieldBonus += 1;
    if (effectiveMoveType === 'Fire') fieldBonus -= 1;
  }

  const attackerHeld = isHeldItemActive(attacker)
    ? getHeldItemEffect(attacker.heldItem, input.itemsMap)
    : undefined;
  let heldItemBonus = 0;
  if (attackerHeld?.bonusDamageDice) {
    if (!attackerHeld.boostType || attackerHeld.boostType === effectiveMoveType) {
      heldItemBonus += attackerHeld.bonusDamageDice;
    }
  }

  const attackerDex = getEffectivePhysicalAttribute(
    attacker,
    'dexterity',
    attackerModifiers,
    { weather, terrain: input.terrain },
  );
  const dynamicBonus = resolveDynamicMoveBonus({
    move,
    attacker,
    defender,
    attackerSpecies,
    defenderSpecies,
    attackerDexterity: attackerDex,
    defenderDexterity: defenderDerived.effectiveDexterity,
    attackerModifiers,
    defenderModifiers: isAttackerUnaware ? undefined : defenderModifiers,
    weather,
    itemsMap: input.itemsMap,
  });

  const isSpecialOverridePool = specialFormula?.dicePoolOverride !== undefined;
  const rawPool = isSpecialOverridePool
    ? specialFormula.dicePoolOverride!
    : attackStatValue +
      move.power +
      dynamicBonus.bonusDice +
      stab +
      criticalBonus +
      abilityBonus +
      fieldBonus +
      heldItemBonus +
      transformDamageBonus +
      extraDice -
      targetDefenseValue;

  const finalDicePool = Math.max(1, rawPool);

  const attackerRankCfg = RANK_CONFIGS[attacker.rank];
  const attackerMaxHp =
    attackerSpecies.baseHp +
    attacker.attributes.vitality +
    (attacker.isAlpha ? 2 : 0) +
    (attacker.vitaminHpBonus ?? 0) +
    attackerRankCfg.flatStatBonus;

  const attackerPain = getPainPenalization(
    attacker.currentHp,
    attackerMaxHp,
  ).penalty;

  const damagePainIgnored =
    ignorePainWithWill || isTypeImmuneToPainByAbility(attacker, effectiveMoveType);

  const damagePainPenalty = damagePainIgnored
    ? 0
    : Math.max(0, attackerPain - Math.max(0, ignoredPainSuccesses));

  const terms: string[] = [
    `${attackStatValue} ${attackStatLabel}`,
    `${move.power} Mossa`,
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
  if (heldItemBonus > 0) terms.push(`${heldItemBonus} Strumento`);
  if (transformDamageBonus > 0) {
    terms.push(`+${transformDamageBonus} Max/Z`);
  }
  if (extraDice !== 0) {
    terms.push(`${extraDice > 0 ? '+' : ''}${extraDice} Mod`);
  }

  const coverTag =
    !isInfiltrator && coverCfg.defenseBonus > 0
      ? ` (incl. +${coverCfg.defenseBonus} Riparo)`
      : '';
  const formulaText = isSpecialOverridePool
    ? specialFormula.labelIt
    : `${terms.join(' + ')} - ${targetDefenseValue} ${targetDefenseLabel}${coverTag} = ${finalDicePool} d6`;

  return {
    isSupport: false,
    immune: false,
    attackStatLabel,
    attackStatValue,
    movePower: move.power + dynamicBonus.bonusDice,
    stab,
    criticalBonus,
    abilityBonus,
    extraDice,
    targetDefenseLabel: isSpecialOverridePool ? 'Ignorata' : targetDefenseLabel,
    targetDefenseValue: isSpecialOverridePool ? 0 : targetDefenseValue,
    rawPool,
    finalDicePool,
    damagePainPenalty,
    typeEffectiveness,
    formulaText,
    ...(specialFormula?.maxDamageCap !== undefined
      ? { maxDamageCap: specialFormula.maxDamageCap }
      : {}),
    ...(specialFormula?.warningIt ? { warningIt: specialFormula.warningIt } : {}),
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
  const breakdown = calculateDamagePool(input, typeChart);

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
  const attackerAb = getEffectiveAbilityId(input.attacker);
  const defenderAb = getEffectiveAbilityId(input.defender);
  const defAb = getDefenderEffectiveAbilityForAttack(
    input.attacker,
    input.defender,
  );
  const pureTypeModifier = breakdown.typeEffectiveness.modifier;

  let diceRoll: DiceRollResult;
  let rolledSuccesses: number;
  let baseDamage: number;
  let typeMod: number = pureTypeModifier;
  let typeModifierApplied = 0;
  let dmg: number;
  let screenReduction = 0;
  let prismArmorApplied = false;
  let cappedByMaxDamage = false;

  if (isFixedDamage) {
    diceRoll = { dice: [], successes: 0, diceCount: 0 };
    rolledSuccesses = breakdown.fixedDamage!;
    baseDamage = breakdown.fixedDamage!;
    dmg = Math.max(0, breakdown.fixedDamage!);
  } else {
    diceRoll = rollDicePool(breakdown.finalDicePool, rng);
    rolledSuccesses = Math.max(
      0,
      diceRoll.successes - breakdown.damagePainPenalty,
    );

    // Pokérole 3.0 Corebook p. 65:
    // If 0 successes are rolled, 1 base damage is still dealt.
    // Super-Effective bonus (+1 / +2) requires at least 1 rolled success!
    // Resistances (-1 / -2) always apply and can reduce damage down to 0.
    baseDamage = Math.max(1, rolledSuccesses);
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
    if (input.holdBackHalf) {
      dmg = Math.floor(dmg / 2);
    }
    const screens = input.defenderScreens ?? [];
    const isInfiltrator = attackerAb === 'infiltrator';
    screenReduction =
      !isInfiltrator &&
      (screens.includes('aurora-veil') ||
        (input.move.category === 'Physical' && screens.includes('reflect')) ||
        (input.move.category === 'Special' && screens.includes('light-screen')))
        ? 1
        : 0;
    if (screenReduction > 0) {
      dmg = Math.max(0, dmg - screenReduction);
    }
    if (input.shieldReduction && input.shieldReduction > 0) {
      dmg = Math.max(0, dmg - input.shieldReduction);
    }

    // Corebook 3.0 (P1-D05): Scudoprisma (Prism Armor) reduces total final damage
    // from Super-Effective / Extremely Effective moves by 2 (min 1 if > 0 before reduction).
    if (defAb === 'prism-armor' && pureTypeModifier > 0 && dmg > 0) {
      dmg = Math.max(1, dmg - 2);
      prismArmorApplied = true;
    }

    if (
      breakdown.maxDamageCap !== undefined &&
      dmg > breakdown.maxDamageCap
    ) {
      dmg = Math.max(0, breakdown.maxDamageCap);
      cappedByMaxDamage = true;
    }
  }

  const chanceResults: ChanceEffectRoll[] = [];
  const suppressSecondary =
    isFixedDamage ||
    Boolean(input.forfeitAddedEffects) ||
    attackerAb === 'sheer-force';
  const sereneGraceBonus = attackerAb === 'serene-grace' ? 2 : 0;
  if (!suppressSecondary && input.move.chanceEffects) {
    for (const effect of input.move.chanceEffects) {
      chanceResults.push({
        descriptionIt: effect.descriptionIt,
        status: effect.status,
        statChange: effect.statChange,
        roll: rollChanceDice(effect.dice + sereneGraceBonus, rng),
      });
    }
  }

  const defenderHasActiveSubstitute =
    (input.defender.substituteHp ?? 0) > 0 &&
    !doesMoveBypassSubstitute(input.move, input.attacker);

  const isContact = input.move.category === 'Physical' && !input.move.isRanged;
  const contactNotes: string[] = [];
  let contactRecoilToAttacker = 0;
  if (isContact && !defenderHasActiveSubstitute && !(isFixedDamage && dmg === 0)) {
    if (defenderAb === 'rough-skin' || defenderAb === 'iron-barbs') {
      contactRecoilToAttacker += 1;
      contactNotes.push('Cartavetro/Spineferrate: attaccante subisce 1 danno da contatto!');
    }

    const defenderHeld = isHeldItemActive(input.defender)
      ? getHeldItemEffect(input.defender.heldItem, input.itemsMap)
      : undefined;
    if (defenderHeld?.rockyHelmet) {
      contactRecoilToAttacker += 1;
      contactNotes.push('Bitorzolelmo: attaccante subisce 1 danno da contatto!');
    }
  }

  const attackerHeld = isHeldItemActive(input.attacker)
    ? getHeldItemEffect(input.attacker.heldItem, input.itemsMap)
    : undefined;
  const attackerMagicGuard = isImmuneToIndirectDamage(input.attacker);
  if (attackerMagicGuard) {
    contactRecoilToAttacker = 0;
  }
  const lifeOrbApplies =
    Boolean(attackerHeld?.lifeOrb) && !(isFixedDamage && dmg === 0);
  const lifeOrbRecoilToAttacker =
    lifeOrbApplies && !attackerMagicGuard ? 1 : undefined;
  const lifeOrbNote = lifeOrbApplies
    ? attackerMagicGuard
      ? 'Assorbisfera: danno bloccato da Magicscudo!'
      : 'Assorbisfera: attaccante subisce 1 danno!'
    : undefined;

  // B.4: Fantasmanto (Disguise) & Gelofaccia (Ice Face)
  let setDisguiseBroken: boolean | undefined;
  let setIceFaceBroken: boolean | undefined;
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
      !input.defender.iceFaceBroken &&
      input.move.category === 'Physical'
    ) {
      dmg = 0;
      setIceFaceBroken = true;
      contactNotes.push(
        `Gelofaccia (${input.defender.nickname}): assorbe il colpo fisico (0 danni, passa a Forma Scioglifaccia)!`,
      );
    }
  }

  // B.2 & B.4: Threshold abilities & reactive held items evaluated AFTER survival and skipped on Substitute
  const defenderMaxHp = calculateDerivedStats(
    input.defender,
    input.defenderSpecies,
    input.defenseMode,
  ).maxHp;
  const survivalPreview =
    !defenderHasActiveSubstitute && dmg > 0
      ? resolveOneHpSurvival(
          input.defender,
          input.defenderSpecies,
          dmg,
          input.defenseMode,
          {
            attacker: input.attacker,
            itemsMap: input.itemsMap,
            rng,
            isOhko: breakdown.isOhko,
          },
        )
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
      );
  if (emergencyExit.triggerDefenderPivot && emergencyExit.logText) {
    contactNotes.push(emergencyExit.logText);
  }

  const defenderStatBoosts: Partial<StatModifiers> = {};
  let popDefenderAirBalloon: boolean | undefined;
  let consumeDefenderWeaknessPolicy: boolean | undefined;

  if (!defenderHasActiveSubstitute) {
    const effectiveMoveType = getEffectiveMoveType(input.move, input.weather);
    if (dmg > 0 && effectiveMoveType === 'Dark' && defAb === 'giustizia') {
      defenderStatBoosts.strength = (defenderStatBoosts.strength ?? 0) + 1;
      contactNotes.push(`Giustizia (${input.defender.nickname}): +1 Forza!`);
    }
    const threshold = Math.floor(defenderMaxHp / 2);
    const crossedHalf =
      input.defender.currentHp > threshold && hpAfter > 0 && hpAfter <= threshold;
    if (crossedHalf && defAb === 'iraguscio') {
      defenderStatBoosts.strength = 1;
      defenderStatBoosts.special = 1;
      defenderStatBoosts.dexterity = 1;
      defenderStatBoosts.defense = -1;
      defenderStatBoosts.spDefense = -1;
      contactNotes.push(
        `Iraguscio (${input.defender.nickname}): +1 For/Spe/Des, −1 Dif/Dif.Sp.!`,
      );
    } else if (crossedHalf && defAb === 'furore') {
      defenderStatBoosts.special = (defenderStatBoosts.special ?? 0) + 2;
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
        delta: 2,
        isSelfInflicted: true,
      });
      const spcRes = resolveStatChangeWithAbilities({
        target: input.defender,
        source: input.defender,
        stat: 'special',
        delta: 2,
        isSelfInflicted: true,
      });
      if (strRes.effectiveDelta !== 0) {
        defenderStatBoosts.strength =
          (defenderStatBoosts.strength ?? 0) + strRes.effectiveDelta;
      }
      if (spcRes.effectiveDelta !== 0) {
        defenderStatBoosts.special =
          (defenderStatBoosts.special ?? 0) + spcRes.effectiveDelta;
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

  let formulaSummaryText: string;
  if (isFixedDamage) {
    const fixedParts: string[] = [breakdown.formulaText];
    if (setDisguiseBroken) fixedParts.push('(Fantasmanto rotto)');
    if (setIceFaceBroken) fixedParts.push('(Gelofaccia rotto)');
    if (popDefenderAirBalloon) fixedParts.push('(Palloncino scoppiato)');
    if (consumeDefenderWeaknessPolicy) fixedParts.push('(Vulneropolizza attivata)');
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
    if (breakdown.damagePainPenalty > 0) {
      parts.push(`(−${breakdown.damagePainPenalty} Dolore = ${rolledSuccesses})`);
    }
    if (rolledSuccesses === 0) {
      parts.push('(min 1 danno base)');
    }
    if (typeMod > 0 && rolledSuccesses === 0) {
      parts.push('(Super Efficace non applicato con 0 successi)');
    } else if (typeModifierApplied !== 0) {
      parts.push(
        `(${typeModifierApplied > 0 ? '+' : ''}${typeModifierApplied} ${
          breakdown.typeEffectiveness.labelIt
        })`,
      );
    }
    if (input.holdBackHalf) parts.push('(Trattenuto ½)');
    if (screenReduction > 0) parts.push('(−1 Schermo)');
    if (input.shieldReduction) parts.push(`(−${input.shieldReduction} Scudo)`);
    if (prismArmorApplied) parts.push('(−2 Scudoprisma)');
    if (cappedByMaxDamage) parts.push(`(cap ${breakdown.maxDamageCap} PS)`);
    if (setDisguiseBroken) parts.push('(Fantasmanto rotto)');
    if (setIceFaceBroken) parts.push('(Gelofaccia rotto)');
    if (popDefenderAirBalloon) parts.push('(Palloncino scoppiato)');
    if (consumeDefenderWeaknessPolicy) parts.push('(Vulneropolizza attivata)');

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
    ...(breakdown.knockOffDefenderItem ? { knockOffDefenderItem: true } : {}),
    ...(setDisguiseBroken ? { setDisguiseBroken: true } : {}),
    ...(setIceFaceBroken ? { setIceFaceBroken: true } : {}),
    ...(emergencyExit.triggerDefenderPivot
      ? { triggerDefenderPivot: true }
      : {}),
    ...(Object.keys(defenderStatBoosts).length > 0
      ? { defenderStatBoosts }
      : {}),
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

/**
 * Corebook 3.0 ITA (pp. 131, Abilità Vigore):
 * - Vigore (Sturdy): once per Scene (`!sturdyUsedThisScene`), if lethal damage
 *   (or OHKO) would reduce a Pokémon with currentHp >= 1 to 0 HP, it survives
 *   with 1 HP (ignored by Mold Breaker / Teravolt / Turboblaze).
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
  },
): OneHpSurvivalResult {
  const safeDamage = Math.max(0, Math.floor(incomingDamage));
  const rawNextHp = Math.max(0, defender.currentHp - safeDamage);
  const isLethalHit =
    defender.currentHp >= 1 && (rawNextHp === 0 || Boolean(options?.isOhko));
  const activeHeldItem = isHeldItemActive(defender)
    ? defender.heldItem
    : undefined;
  const heldMeta = getHeldItemBattleMetadata(activeHeldItem, options?.itemsMap);

  if (isLethalHit) {
    const effectiveDefenderAb = getDefenderEffectiveAbilityForAttack(
      options?.attacker,
      defender,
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
    resultingHp: rawNextHp,
    triggeredBy: null,
    sturdyTriggered: false,
    focusSashTriggered: false,
    consumeFocusSash: false,
  };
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
} {
  if ((pokemon.substituteHp ?? 0) > 0 && !options?.bypassSubstitute) {
    const subRes = absorbDamageWithSubstitute(pokemon, damage, {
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

  const survival = resolveOneHpSurvival(
    pokemon,
    species,
    damage,
    defenseMode,
    {
      attacker: options?.attacker,
      itemsMap: options?.itemsMap,
      rng: options?.rng,
      isOhko: options?.isOhko,
    },
  );
  const nextHp = survival.resultingHp;

  const actualDamage = Math.max(0, pokemon.currentHp - nextHp);
  const nextLethal = options?.isLethal
    ? (pokemon.lethalDamage ?? 0) + actualDamage
    : pokemon.lethalDamage;

  const updatedPokemon: PokemonInstance = {
    ...pokemon,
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
  };
}

export const STATUS_LABELS_IT: Record<StatusAilmentId, string> = {
  burn1: 'Bruciatura 1°',
  burn2: 'Bruciatura 2°',
  burn3: 'Bruciatura 3°',
  paralysis: 'Paralisi',
  poison: 'Avvelenamento',
  badlyPoisoned: 'Intossicazione',
  sleep: 'Sonno',
  confusion: 'Confusione',
  frozen: 'Congelamento',
};

export function isImmuneToStatus(
  species: PokemonSpecies,
  statusId: StatusAilmentId,
): boolean {
  if (
    (statusId === 'burn1' || statusId === 'burn2' || statusId === 'burn3') &&
    species.types.includes('Fire')
  ) {
    return true;
  }
  if (statusId === 'paralysis' && species.types.includes('Electric')) {
    return true;
  }
  if (
    (statusId === 'poison' || statusId === 'badlyPoisoned') &&
    (species.types.includes('Poison') || species.types.includes('Steel'))
  ) {
    return true;
  }
  if (statusId === 'frozen' && species.types.includes('Ice')) {
    return true;
  }
  return false;
}

function getInflictionDamage(statusId: StatusAilmentId): number {
  switch (statusId) {
    case 'burn1':
      return 1;
    case 'burn2':
      return 2;
    case 'burn3':
      return 3;
    case 'poison':
    case 'badlyPoisoned':
      return 2;
    default:
      return 0;
  }
}

export interface InflictStatusResult {
  applied: boolean;
  updatedPokemon: PokemonInstance;
  appliedId: StatusAilmentId | null;
  immediateDamage: number;
  blockedReason?: string;
}

export function inflictStatus(
  pokemon: PokemonInstance,
  species: PokemonSpecies,
  statusId: StatusAilmentId,
  options?: {
    attackerAbility?:
      | string
      | Pick<PokemonInstance, 'abilityId' | 'volatileAbilityId'>;
  },
): InflictStatusResult {
  if (pokemon.currentHp <= 0) {
    return {
      applied: false,
      updatedPokemon: pokemon,
      appliedId: null,
      immediateDamage: 0,
      blockedReason: `${pokemon.nickname} è già K.O. e non può subire ${STATUS_LABELS_IT[statusId]}.`,
    };
  }
  if (isImmuneToStatus(species, statusId)) {
    return {
      applied: false,
      updatedPokemon: pokemon,
      appliedId: null,
      immediateDamage: 0,
      blockedReason: `${pokemon.nickname} è immune a ${STATUS_LABELS_IT[statusId]} per il proprio Tipo.`,
    };
  }
  const abImmunity = checkStatusImmunityByAbility(pokemon, statusId, options);
  if (abImmunity.immune) {
    return {
      applied: false,
      updatedPokemon: pokemon,
      appliedId: null,
      immediateDamage: 0,
      blockedReason:
        abImmunity.reasonIt ??
        `${pokemon.nickname} è immune a ${STATUS_LABELS_IT[statusId]} per la propria Abilità.`,
    };
  }

  let nextStatuses: ActiveStatus[] = [...pokemon.statuses];
  let targetId = statusId;

  const hasBurn1 = nextStatuses.some((s) => s.id === 'burn1');
  const hasBurn2 = nextStatuses.some((s) => s.id === 'burn2');
  const hasBurn3 = nextStatuses.some((s) => s.id === 'burn3');

  if (statusId === 'burn1' || statusId === 'burn2' || statusId === 'burn3') {
    if (hasBurn3) {
      return {
        applied: false,
        updatedPokemon: pokemon,
        appliedId: null,
        immediateDamage: 0,
        blockedReason: `${pokemon.nickname} ha già ${STATUS_LABELS_IT.burn3} al grado massimo.`,
      };
    }
    if (hasBurn2) {
      targetId = 'burn3';
    } else if (hasBurn1 && statusId === 'burn1') {
      targetId = 'burn2';
    } else if (hasBurn1 && statusId === 'burn2') {
      targetId = 'burn3';
    }
    nextStatuses = nextStatuses.filter(
      (s) => s.id !== 'burn1' && s.id !== 'burn2' && s.id !== 'burn3',
    );
    nextStatuses.push({ id: targetId, roundsElapsed: 0, treatmentSuccesses: 0 });
  } else if (statusId === 'poison' || statusId === 'badlyPoisoned') {
    const hasPoison = nextStatuses.some((s) => s.id === 'poison');
    const hasBadly = nextStatuses.some((s) => s.id === 'badlyPoisoned');
    if (hasBadly) {
      return {
        applied: false,
        updatedPokemon: pokemon,
        appliedId: null,
        immediateDamage: 0,
        blockedReason: `${pokemon.nickname} ha già ${STATUS_LABELS_IT.badlyPoisoned} al grado massimo.`,
      };
    }
    if (hasPoison) {
      targetId = 'badlyPoisoned';
    }
    nextStatuses = nextStatuses.filter(
      (s) => s.id !== 'poison' && s.id !== 'badlyPoisoned',
    );
    nextStatuses.push({ id: targetId, roundsElapsed: 0, treatmentSuccesses: 0 });
  } else {
    if (nextStatuses.some((s) => s.id === statusId)) {
      return {
        applied: false,
        updatedPokemon: pokemon,
        appliedId: null,
        immediateDamage: 0,
        blockedReason: `${pokemon.nickname} è già affetto da ${STATUS_LABELS_IT[statusId]}.`,
      };
    }
    if (statusId === 'frozen') {
      nextStatuses.push({
        id: 'frozen',
        roundsElapsed: 0,
        treatmentSuccesses: 0,
        iceBlockHp: FREEZE_ICE_BLOCK_MAX_HP,
      });
    } else {
      nextStatuses.push({ id: statusId, roundsElapsed: 0, treatmentSuccesses: 0 });
    }
  }

  const effectiveAb = getEffectiveAbilityId(pokemon);
  const magicGuard = isImmuneToIndirectDamage(pokemon);
  const poisonHealImmune =
    effectiveAb === 'velencura' &&
    (targetId === 'poison' || targetId === 'badlyPoisoned');
  const hasHeatproof = effectiveAb === 'antifuoco';

  let immediateDamage = 0;
  if (!magicGuard && !poisonHealImmune) {
    if (hasHeatproof && (targetId === 'burn1' || targetId === 'burn2')) {
      immediateDamage = 0;
    } else if (hasHeatproof && targetId === 'burn3') {
      immediateDamage = 3;
    } else {
      immediateDamage = getInflictionDamage(targetId);
    }
  }
  const nextHp = Math.max(0, pokemon.currentHp - immediateDamage);

  return {
    applied: true,
    updatedPokemon: {
      ...pokemon,
      currentHp: nextHp,
      statuses: nextStatuses,
    },
    appliedId: targetId,
    immediateDamage,
  };
}

export function processEndOfRoundStatuses(
  pokemon: PokemonInstance,
  species?: PokemonSpecies,
  defenseMode: DefenseRuleMode = 'videogame',
  options?: {
    weather?: WeatherId;
    terrain?: TerrainId;
    grassyTerrainAppliesToSide?: boolean;
    rng?: () => number;
    activeTransform?: ActiveTransformation;
    itemsMap?: Record<string, ItemData>;
  },
): {
  updatedPokemon: PokemonInstance;
  totalDamage: number;
  leechSeedHealForOpponent?: number;
  speedBoostTriggered?: boolean;
  perishSongFainted?: boolean;
  events: string[];
} {
  if (pokemon.currentHp <= 0) {
    return {
      updatedPokemon: pokemon,
      totalDamage: 0,
      events: [],
    };
  }

  let totalDamage = 0;
  let poisonHealTicks = 0;
  let leechSeedHealForOpponent = 0;
  let speedBoostTriggered = false;
  let perishSongFainted = false;
  const events: string[] = [];
  const magicGuard = isImmuneToIndirectDamage(pokemon);
  const effectiveAb = getEffectiveAbilityId(pokemon);
  const hasHeatproof = effectiveAb === 'antifuoco';
  const hasPoisonHeal = effectiveAb === 'velencura';
  const hasOvercoat = effectiveAb === 'copricapo';
  const hasSandForce = effectiveAb === 'silicoforza';
  const hasIceBody = effectiveAb === 'corpogelo';
  const hasDrySkin = effectiveAb === 'dry-skin';
  const hasRainDish = effectiveAb === 'rain-dish';
  const hasSolarPower = effectiveAb === 'solar-power';

  const effectiveTypes: PokemonType[] = species
    ? options?.activeTransform?.kind === 'terastallize' &&
      options.activeTransform.teraType
      ? [options.activeTransform.teraType]
      : species.types
    : [];

  const updatedStatuses: ActiveStatus[] = [];
  for (const status of pokemon.statuses) {
    const nextRounds = status.roundsElapsed + 1;
    let tickDamage = 0;
    switch (status.id) {
      case 'burn1':
        tickDamage = hasHeatproof ? 0 : 1;
        break;
      case 'burn2':
        tickDamage = hasHeatproof ? 0 : 2;
        break;
      case 'burn3':
        tickDamage = 3 + status.roundsElapsed;
        break;
      case 'poison':
        tickDamage = hasPoisonHeal ? 0 : 2;
        break;
      case 'badlyPoisoned':
        tickDamage = hasPoisonHeal ? 0 : 2 + status.roundsElapsed;
        break;
      default:
        tickDamage = 0;
    }

    if (
      hasPoisonHeal &&
      (status.id === 'poison' || status.id === 'badlyPoisoned')
    ) {
      poisonHealTicks += 1;
      if (nextRounds >= 3) {
        events.push(
          `${pokemon.nickname} assorbe e guarisce completamente da ${STATUS_LABELS_IT[status.id]} grazie a Velencura (3 Round)!`,
        );
        continue;
      }
    } else if (tickDamage > 0 && !magicGuard) {
      totalDamage += tickDamage;
      events.push(
        `${pokemon.nickname} subisce ${tickDamage} ${
          tickDamage === 1 ? 'danno' : 'danni'
        } da ${STATUS_LABELS_IT[status.id]}.`,
      );
    }

    updatedStatuses.push({
      ...status,
      roundsElapsed: nextRounds,
    });
  }

  // Sandstorm end-of-round damage (Corebook p. 93) — respects active Terastallize types
  if (
    options?.weather === 'sandstorm' &&
    species &&
    !magicGuard &&
    !hasOvercoat &&
    !hasSandForce &&
    !effectiveTypes.includes('Rock') &&
    !effectiveTypes.includes('Ground') &&
    !effectiveTypes.includes('Steel')
  ) {
    totalDamage += 1;
    events.push(`${pokemon.nickname} subisce 1 danno dalla Tempesta di Sabbia.`);
  }

  // Dry Skin / Pellearsa under Sunny weather
  if (options?.weather === 'sunny' && hasDrySkin && !magicGuard) {
    totalDamage += 1;
    events.push(`${pokemon.nickname} subisce 1 danno (Pellearsa sotto Sole Cocente).`);
  }

  // Solar Power / Solarpotere under Sunny weather
  if (options?.weather === 'sunny' && hasSolarPower && !magicGuard) {
    totalDamage += 1;
    events.push(`${pokemon.nickname} subisce 1 danno (Solarpotere sotto Sole Cocente).`);
  }

  // Parassiseme (Corebook 3.0 ITA: 2 dadi danno neutrale a fine Round, cura l'avversario)
  if (pokemon.isSeeded && !magicGuard) {
    const seedRoll = rollDicePool(2, options?.rng ?? Math.random);
    const seedDmg = seedRoll.successes;
    if (seedDmg > 0) {
      totalDamage += seedDmg;
      leechSeedHealForOpponent = seedDmg;
      events.push(
        `${pokemon.nickname} subisce ${seedDmg} ${
          seedDmg === 1 ? 'danno' : 'danni'
        } da Parassiseme (l'avversario recupera ${seedDmg} PS).`,
      );
    } else {
      events.push(`${pokemon.nickname} resiste a Parassiseme questo Round (0 successi su 2 d6).`);
    }
  }

  let nextHp = Math.max(0, pokemon.currentHp - totalDamage);
  let nextStatuses = updatedStatuses;

  // Idratazione (Hydration): cures all statuses at end of Round under Rain
  if (
    options?.weather === 'rain' &&
    effectiveAb === 'idratazione' &&
    nextStatuses.length > 0 &&
    nextHp > 0
  ) {
    nextStatuses = [];
    events.push(`${pokemon.nickname} cura tutti gli stati (Idratazione sotto Pioggia).`);
  }

  let nextPokemon: PokemonInstance = {
    ...pokemon,
    currentHp: nextHp,
    statuses: nextStatuses,
  };

  const maxHp = species
    ? calculateDerivedStats(nextPokemon, species, defenseMode).maxHp
    : Math.max(pokemon.currentHp, nextHp + poisonHealTicks);

  // Velencura (Poison Heal): logga la cura solo quando recupera effettivamente PS
  if (poisonHealTicks > 0 && nextHp > 0 && nextHp < maxHp) {
    const healed = Math.min(maxHp - nextHp, poisonHealTicks);
    nextHp += healed;
    nextPokemon = { ...nextPokemon, currentHp: nextHp };
    events.push(
      `${pokemon.nickname} recupera ${healed} PS grazie a Velencura.`,
    );
  }

  // Copripioggia (Rain Dish): heals 1 HP under Rain
  if (options?.weather === 'rain' && hasRainDish && nextHp > 0 && nextHp < maxHp) {
    nextHp = Math.min(maxHp, nextHp + 1);
    nextPokemon = { ...nextPokemon, currentHp: nextHp };
    events.push(`${pokemon.nickname} recupera 1 PS (Copripioggia sotto Pioggia).`);
  }

  // Corpogelo (Ice Body): heals 1 HP under Hail/Snow
  if (options?.weather === 'hail' && hasIceBody && nextHp > 0 && nextHp < maxHp) {
    nextHp = Math.min(maxHp, nextHp + 1);
    nextPokemon = { ...nextPokemon, currentHp: nextHp };
    events.push(`${pokemon.nickname} recupera 1 PS (Corpogelo sotto Neve/Grandine).`);
  }

  // Grassy Terrain end-of-round healing (Corebook 3.0 — P1-D08: cura tutti sul lato attivo)
  if (
    options?.terrain === 'grassy' &&
    (options.grassyTerrainAppliesToSide ?? true) &&
    nextHp > 0 &&
    species &&
    nextHp < maxHp
  ) {
    nextHp = Math.min(maxHp, nextHp + 1);
    nextPokemon = { ...nextPokemon, currentHp: nextHp };
    events.push(`${pokemon.nickname} recupera 1 PS (Campo Erboso).`);
  }

  // Acceleratore (Speed Boost): +1 Dexterity at end of Round
  if (effectiveAb === 'acceleratore' && nextHp > 0) {
    speedBoostTriggered = true;
    events.push(`${pokemon.nickname} ottiene +1 Destrezza (Acceleratore)!`);
  }

  const held =
    isHeldItemActive(pokemon) && !pokemon.itemConsumedInBattle
      ? getHeldItemEffect(pokemon.heldItem, options?.itemsMap)
      : undefined;
  if (held?.leftovers && nextHp > 0 && species && nextHp < maxHp) {
    nextHp = Math.min(maxHp, nextHp + 1);
    nextPokemon = { ...nextPokemon, currentHp: nextHp };
    events.push(`${pokemon.nickname} recupera 1 PS (Avanzi).`);
  }
  if (held?.blackSludge && nextHp > 0 && species) {
    if (effectiveTypes.includes('Poison')) {
      if (nextHp < maxHp) {
        nextHp = Math.min(maxHp, nextHp + 1);
        nextPokemon = { ...nextPokemon, currentHp: nextHp };
        events.push(`${pokemon.nickname} recupera 1 PS (Fangopece).`);
      }
    } else if (magicGuard) {
      events.push(
        `${pokemon.nickname} ignora il danno di Fangopece (Magicscudo).`,
      );
    } else {
      const dmg = Math.min(nextHp, 1);
      nextHp = Math.max(0, nextHp - dmg);
      totalDamage += dmg;
      nextPokemon = { ...nextPokemon, currentHp: nextHp };
      events.push(`${pokemon.nickname} subisce ${dmg} danno da Fangopece.`);
    }
  }
  if (held?.flameOrb && nextHp > 0 && species) {
    const alreadyBurned = nextPokemon.statuses.some(
      (s) => s.id === 'burn1' || s.id === 'burn2' || s.id === 'burn3',
    );
    if (!alreadyBurned) {
      const res = inflictStatus(nextPokemon, species, 'burn1');
      if (res.appliedId) {
        nextPokemon = res.updatedPokemon;
        nextHp = res.updatedPokemon.currentHp;
        totalDamage += res.immediateDamage;
        events.push(`${pokemon.nickname} si scotta (Fiammosfera).`);
      }
    }
  }
  if (held?.toxicOrb && nextHp > 0 && species) {
    const alreadyPoisoned = nextPokemon.statuses.some(
      (s) => s.id === 'poison' || s.id === 'badlyPoisoned',
    );
    if (!alreadyPoisoned) {
      const res = inflictStatus(nextPokemon, species, 'poison');
      if (res.appliedId) {
        nextPokemon = res.updatedPokemon;
        nextHp = res.updatedPokemon.currentHp;
        totalDamage += res.immediateDamage;
        events.push(`${pokemon.nickname} si avvelena (Tossicsfera).`);
      }
    }
  }

  // Ultimocanto (Perish Song): countdown 3 -> 2 -> 1 -> 0 (KO)
  if ((nextPokemon.perishSongRounds ?? 0) > 0 && nextPokemon.currentHp > 0) {
    const nextRounds = (nextPokemon.perishSongRounds ?? 0) - 1;
    if (nextRounds > 0) {
      nextPokemon = { ...nextPokemon, perishSongRounds: nextRounds };
      events.push(
        `⏳ Ultimocanto: mancano ${nextRounds} round per ${pokemon.nickname} (cambia Pokémon per azzerare)!`,
      );
    } else {
      totalDamage += nextPokemon.currentHp;
      const faintedCopy: PokemonInstance = {
        ...nextPokemon,
        currentHp: 0,
      };
      delete faintedCopy.perishSongRounds;
      nextPokemon = faintedCopy;
      perishSongFainted = true;
      events.push(
        `💀 Ultimocanto si compie: ${pokemon.nickname} cade KO!`,
      );
    }
  }

  // Rimuovi pulitamente perishSongRounds se il Pokémon scende a 0 PS durante il fine round
  if (nextPokemon.currentHp <= 0 && 'perishSongRounds' in nextPokemon) {
    const cleanedKo: PokemonInstance = { ...nextPokemon };
    delete cleanedKo.perishSongRounds;
    nextPokemon = cleanedKo;
  }

  return {
    updatedPokemon: nextPokemon,
    totalDamage,
    ...(leechSeedHealForOpponent > 0 ? { leechSeedHealForOpponent } : {}),
    ...(speedBoostTriggered ? { speedBoostTriggered: true } : {}),
    ...(perishSongFainted ? { perishSongFainted: true } : {}),
    events,
  };
}

export const FREEZE_ICE_BLOCK_MAX_HP = 5;
export const FREEZE_ICE_BLOCK_DEFENSE = 2;

const ICE_SHATTER_TYPES: ReadonlySet<PokemonType> = new Set([
  'Fire',
  'Fight',
  'Rock',
  'Steel',
]);

export interface FreezeIceBlockDamageInput {
  /** Danno grezzo inflitto al blocco di ghiaccio prima della sua Difesa 2. */
  incomingDamage?: number;
  /** Tipo della mossa in arrivo (Fuoco, Lotta, Roccia, Acciaio frantumano subito). */
  moveType?: PokemonType;
  /** Flag esplicito per mosse che scongelano / rompono il ghiaccio all'istante. */
  breaksIce?: boolean;
}

export interface FreezeIceBlockDamageResult {
  updatedPokemon: PokemonInstance;
  wasFrozen: boolean;
  shattered: boolean;
  damageToIceBlock: number;
  remainingIceBlockHp: number;
  messageIt: string;
}

/**
 * Corebook 3.0 p. 88 (P1-D10):
 * Un Pokémon Congelato è intrappolato in un blocco di ghiaccio da 5 PS e Difesa 2.
 * Qualsiasi mossa superefficace sul Tipo Ghiaccio (Fuoco, Lotta, Roccia, Acciaio)
 * o che rompe il ghiaccio lo frantuma istantaneamente; altrimenti il blocco subisce
 * `max(1, incomingDamage - 2)` danni (se colpito) e si frantuma a <= 0 PS.
 */
export function resolveFreezeIceBlockDamage(
  pokemon: PokemonInstance,
  input: FreezeIceBlockDamageInput,
): FreezeIceBlockDamageResult {
  const frozenStatus = pokemon.statuses.find((s) => s.id === 'frozen');
  if (!frozenStatus) {
    return {
      updatedPokemon: pokemon,
      wasFrozen: false,
      shattered: false,
      damageToIceBlock: 0,
      remainingIceBlockHp: 0,
      messageIt: `${pokemon.nickname} non è congelato.`,
    };
  }

  const currentIceHp = Math.max(
    1,
    frozenStatus.iceBlockHp ?? FREEZE_ICE_BLOCK_MAX_HP,
  );
  const instantShatter =
    Boolean(input.breaksIce) ||
    Boolean(input.moveType && ICE_SHATTER_TYPES.has(input.moveType));

  if (instantShatter) {
    return {
      updatedPokemon: {
        ...pokemon,
        statuses: pokemon.statuses.filter((s) => s.id !== 'frozen'),
      },
      wasFrozen: true,
      shattered: true,
      damageToIceBlock: currentIceHp,
      remainingIceBlockHp: 0,
      messageIt: `Il blocco di ghiaccio attorno a ${pokemon.nickname} si frantuma all'istante (${input.moveType ?? 'mossa sciogli-ghiaccio'}): ${pokemon.nickname} è libero dal Congelamento!`,
    };
  }

  const raw = Math.max(0, Math.floor(input.incomingDamage ?? 0));
  if (raw <= 0) {
    return {
      updatedPokemon: pokemon,
      wasFrozen: true,
      shattered: false,
      damageToIceBlock: 0,
      remainingIceBlockHp: currentIceHp,
      messageIt: `Il blocco di ghiaccio attorno a ${pokemon.nickname} resta intatto (${currentIceHp}/${FREEZE_ICE_BLOCK_MAX_HP} PS).`,
    };
  }

  const damageToIceBlock = Math.max(1, raw - FREEZE_ICE_BLOCK_DEFENSE);
  const nextIceHp = Math.max(0, currentIceHp - damageToIceBlock);
  const shattered = nextIceHp <= 0;
  const nextStatuses = shattered
    ? pokemon.statuses.filter((s) => s.id !== 'frozen')
    : pokemon.statuses.map((s) =>
        s.id === 'frozen' ? { ...s, iceBlockHp: nextIceHp } : s,
      );

  return {
    updatedPokemon: {
      ...pokemon,
      statuses: nextStatuses,
    },
    wasFrozen: true,
    shattered,
    damageToIceBlock,
    remainingIceBlockHp: nextIceHp,
    messageIt: shattered
      ? `Il blocco di ghiaccio attorno a ${pokemon.nickname} subisce ${damageToIceBlock} ${damageToIceBlock === 1 ? 'danno' : 'danni'} e si frantuma: ${pokemon.nickname} è scongelato!`
      : `Il blocco di ghiaccio attorno a ${pokemon.nickname} subisce ${damageToIceBlock} ${damageToIceBlock === 1 ? 'danno' : 'danni'} (Difesa 2 applicata, ${nextIceHp}/${FREEZE_ICE_BLOCK_MAX_HP} PS rimasti).`,
  };
}

export function rollStatusRecovery(
  pokemon: PokemonInstance,
  statusId: StatusAilmentId,
  rng: () => number = Math.random,
): {
  updatedPokemon: PokemonInstance;
  roll: DiceRollResult;
  cured: boolean;
  actsNormallyThisRound?: boolean;
  messageIt: string;
} {
  const rankCfg = RANK_CONFIGS[pokemon.rank];
  const existing = pokemon.statuses.find((s) => s.id === statusId);
  if (!existing) {
    return {
      updatedPokemon: pokemon,
      roll: { dice: [], successes: 0, diceCount: 0 },
      cured: false,
      messageIt: 'Stato non presente.',
    };
  }

  if (statusId === 'burn1' || statusId === 'burn2' || statusId === 'burn3') {
    const required = statusId === 'burn1' ? 4 : statusId === 'burn2' ? 6 : 8;
    const dex = getEffectivePhysicalAttribute(pokemon, 'dexterity');
    const pool = dex + (pokemon.skills.athletic ?? 0) + rankCfg.skillRollBonusDice;
    const roll = rollDicePool(pool, rng);
    const totalSuccesses = existing.treatmentSuccesses + roll.successes;
    const cured = totalSuccesses >= required;
    const updatedStatuses = cured
      ? pokemon.statuses.filter((s) => s.id !== statusId)
      : pokemon.statuses.map((s) =>
          s.id === statusId ? { ...s, treatmentSuccesses: totalSuccesses } : s,
        );

    return {
      updatedPokemon: { ...pokemon, statuses: updatedStatuses },
      roll,
      cured,
      messageIt: cured
        ? `${pokemon.nickname} ha spento ${STATUS_LABELS_IT[statusId]} (${totalSuccesses}/${required})!`
        : `Tiro Destrezza + Atletica (${pool} d6): +${roll.successes} succ. (totale ${totalSuccesses}/${required}).`,
    };
  }

  if (statusId === 'sleep') {
    const pool = pokemon.attributes.insight + rankCfg.skillRollBonusDice;
    const roll = rollDicePool(pool, rng);
    const totalSuccesses = existing.treatmentSuccesses + roll.successes;
    const cured = totalSuccesses >= 5;
    const updatedStatuses = cured
      ? pokemon.statuses.filter((s) => s.id !== 'sleep')
      : pokemon.statuses.map((s) =>
          s.id === 'sleep' ? { ...s, treatmentSuccesses: totalSuccesses } : s,
        );

    return {
      updatedPokemon: { ...pokemon, statuses: updatedStatuses },
      roll,
      cured,
      messageIt: cured
        ? `${pokemon.nickname} si è svegliato (${totalSuccesses}/5)!`
        : `Tiro Percezione (${pool} d6): +${roll.successes} succ. per svegliarsi (${totalSuccesses}/5).`,
    };
  }

  if (statusId === 'confusion') {
    const pool = pokemon.attributes.insight + rankCfg.skillRollBonusDice;
    const roll = rollDicePool(pool, rng);
    const penalty = getConfusionRemovedSuccesses(pokemon.rank);
    const net = Math.max(0, roll.successes - penalty);
    const actsNormally = net >= 2;

    return {
      updatedPokemon: pokemon,
      roll,
      cured: false,
      actsNormallyThisRound: actsNormally,
      messageIt: actsNormally
        ? `${pokemon.nickname} supera la Confusione per questo Round (${net} netti ≥ 2, agisce normalmente senza rimuovere lo stato)!`
        : `${pokemon.nickname} resta confuso questo Round (${net} netti < 2).`,
    };
  }

  if (statusId === 'frozen') {
    const iceHp = existing.iceBlockHp ?? FREEZE_ICE_BLOCK_MAX_HP;
    return {
      updatedPokemon: pokemon,
      roll: { dice: [], successes: 0, diceCount: 0 },
      cured: false,
      actsNormallyThisRound: false,
      messageIt: `${pokemon.nickname} è congelato nel blocco di ghiaccio (${iceHp}/${FREEZE_ICE_BLOCK_MAX_HP} PS, Difesa ${FREEZE_ICE_BLOCK_DEFENSE}): frantuma il blocco o usa una mossa superefficace contro il Tipo Ghiaccio.`,
    };
  }

  return {
    updatedPokemon: pokemon,
    roll: { dice: [], successes: 0, diceCount: 0 },
    cured: false,
    messageIt: `${STATUS_LABELS_IT[statusId]} richiede cure o oggetti dedicati.`,
  };
}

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

export const TERRAIN_LABELS_IT: Record<TerrainId, string> = {
  none: 'Nessun Campo',
  grassy: 'Campo Erboso',
  electric: 'Campo Elettrico',
  psychic: 'Campo Psichico',
  misty: 'Campo Nebbioso',
};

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
  const txt = (move.effectIt ?? '').toLowerCase();
  if (txt.includes('azioni successive') || txt.includes('fino a 5 volte')) {
    return 5;
  }
  if (txt.includes('azione tripla') || txt.includes('fino a 3 volte')) {
    return 3;
  }
  if (txt.includes('azione doppia') || txt.includes('fino a 2 volte')) {
    return 2;
  }
  return 1;
}

/** Detects Corebook pp. 80, 84 two-turn Charge / Out-of-Range / Recharge moves. */
export function detectMoveTwoTurn(
  move: MoveData,
): 'charge' | 'outOfRange' | 'recharge' | null {
  const txt = (move.effectIt ?? '').toLowerCase();
  if (txt.includes('fuori tiro')) return 'outOfRange';
  if (txt.includes('ricarica') || txt.includes('salta il turno')) {
    return 'recharge';
  }
  if (txt.includes('mossa caricata') || /\bcarica\b/.test(txt)) {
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

export interface MultiHitSummary {
  hitsAttempted: number;
  hitsLanded: number;
  totalDamage: number;
  perHitLogs: string[];
  updatedDefender?: PokemonInstance;
  defenderFainted?: boolean;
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
  const perHitLogs: string[] = [];
  let currentDefender: PokemonInstance = { ...baseDmgInput.defender };
  const bypassSubstitute = doesMoveBypassSubstitute(
    baseDmgInput.move,
    baseDmgInput.attacker,
  );

  for (let i = 0; i < maxHits; i++) {
    if (currentDefender.currentHp <= 0) {
      break;
    }
    hitsAttempted += 1;
    const actionNumber = Math.min(5, baseAccInput.actionNumber + i);
    const acc = rollAccuracy(
      { ...baseAccInput, defender: currentDefender, actionNumber },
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
        defender: currentDefender,
        isCriticalHit: acc.isCriticalHit,
      },
      typeChart,
      rng,
    );

    if (dmg.setDisguiseBroken) {
      currentDefender = { ...currentDefender, disguiseBroken: true };
    }
    if (dmg.setIceFaceBroken) {
      currentDefender = { ...currentDefender, iceFaceBroken: true };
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

    const applied = applyDamageToPokemon(
      currentDefender,
      baseDmgInput.defenderSpecies,
      dmg.finalDamage,
      baseDmgInput.defenseMode,
      {
        attacker: baseDmgInput.attacker,
        itemsMap: baseDmgInput.itemsMap,
        rng,
        bypassSubstitute,
        isOhko: dmg.breakdown.isOhko,
      },
    );
    currentDefender = applied.updatedPokemon;
    totalDamage += applied.actualDamage;

    const notes: string[] = [];
    if (dmg.setDisguiseBroken) notes.push('Fantasmanto rotto');
    if (dmg.setIceFaceBroken) notes.push('Gelofaccia rotto');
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

    if (!applied.absorbedBySubstitute && currentDefender.currentHp > 0) {
      const berry = tryTriggerHeldBerry(
        currentDefender,
        baseDmgInput.defenderSpecies,
        baseDmgInput.defenseMode,
        baseDmgInput.itemsMap,
      );
      if (berry.triggered) {
        currentDefender = berry.updatedPokemon;
        if (berry.logText) notes.push(berry.logText);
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
  }

  return {
    hitsAttempted,
    hitsLanded,
    totalDamage,
    perHitLogs,
    updatedDefender: currentDefender,
    defenderFainted: currentDefender.currentHp <= 0,
  };
}

export interface EntryHazardSwitchResult {
  updatedPokemon: PokemonInstance;
  totalDamage: number;
  dexModifierDelta: number;
  clearedToxicSpikes?: boolean;
  events: string[];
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
  },
): EntryHazardSwitchResult {
  if (hazards.length === 0 || pokemon.currentHp <= 0) {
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
    ? getHeldItemEffect(activeHeldItem, options?.itemsMap)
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

  const effectiveTypes: PokemonType[] =
    options?.activeTransform?.kind === 'terastallize' &&
    options.activeTransform.teraType
      ? [options.activeTransform.teraType]
      : species.types;
  const effectiveSpecies: PokemonSpecies =
    effectiveTypes === species.types
      ? species
      : { ...species, types: effectiveTypes as PokemonSpecies['types'] };

  const isAirborne =
    effectiveTypes.includes('Flying') ||
    hasAbility(pokemon, 'levitate') ||
    (itemActive && isAirBalloonActive(pokemon));
  const immuneToHazardDamage =
    isImmuneToIndirectDamage(pokemon) || hasAbility(pokemon, 'magidifesa');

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
            isImmuneToIndirectDamage(pokemon) ? 'Magicscudo' : 'Magidifesa'
          }).`,
        );
        continue;
      }
      const rockEff = getTypeEffectiveness(
        'Rock',
        effectiveTypes,
        typeChart,
        getEffectiveAbilityId(current),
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
            isImmuneToIndirectDamage(pokemon) ? 'Magicscudo' : 'Magidifesa'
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
      const chance = rollChanceDice(1, options?.rng ?? Math.random);
      const targetStatus: StatusAilmentId = chance.triggered
        ? 'badlyPoisoned'
        : 'poison';
      const st = inflictStatus(current, effectiveSpecies, targetStatus);
      if (st.appliedId) {
        current = st.updatedPokemon;
        totalDamage += st.immediateDamage;
        events.push(
          st.appliedId === 'badlyPoisoned'
            ? `${pokemon.nickname} subisce Intossicazione da Fielepunte (Dado Opportunità riuscito)!`
            : `${pokemon.nickname} viene avvelenato da Fielepunte.`,
        );
        if (current.currentHp <= 0) break;
      }
    } else if (hz === 'sticky-web' && !isAirborne) {
      const webRes = resolveStatChangeWithAbilities({
        target: current,
        stat: 'dexterity',
        delta: -1,
        isSelfInflicted: false,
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

  return {
    updatedPokemon: current,
    totalDamage,
    dexModifierDelta,
    clearedToxicSpikes: false,
    events,
  };
}

export interface FleeAttemptResult {
  runnerRoll: DiceRollResult;
  opponentRoll: DiceRollResult;
  escaped: boolean;
  summaryText: string;
}

/** Corebook 3.0 Flee check: Dex + max(Athletic, Stealth) vs Opponent Dex + Alert (Run Away auto-succeeds). */
export function rollFleeAttempt(
  runner: PokemonInstance,
  opponent: PokemonInstance,
  rng: () => number = Math.random,
): FleeAttemptResult {
  if (hasAbility(runner, 'run-away', 'fugafacile')) {
    return {
      runnerRoll: { dice: [], successes: 0, diceCount: 0 },
      opponentRoll: { dice: [], successes: 0, diceCount: 0 },
      escaped: true,
      summaryText: `${runner.nickname} fugge automaticamente grazie a Fugafacile!`,
    };
  }

  const runnerSkill = Math.max(
    runner.skills.athletic ?? 0,
    runner.skills.stealth ?? 0,
  );
  const runnerPool =
    getEffectivePhysicalAttribute(runner, 'dexterity') +
    runnerSkill +
    RANK_CONFIGS[runner.rank].skillRollBonusDice;

  const oppPool =
    getEffectivePhysicalAttribute(opponent, 'dexterity') +
    (opponent.skills.alert ?? 0) +
    RANK_CONFIGS[opponent.rank].skillRollBonusDice;

  const runnerRoll = rollDicePool(runnerPool, rng);
  const opponentRoll = rollDicePool(oppPool, rng);
  const escaped = runnerRoll.successes >= opponentRoll.successes;

  return {
    runnerRoll,
    opponentRoll,
    escaped,
    summaryText: `Fuga: ${runner.nickname} (${runnerPool}d6 → ${runnerRoll.successes} succ.) vs ${opponent.nickname} (${oppPool}d6 → ${opponentRoll.successes} succ.) → ${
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

const WEATHER_LABELS_IT: Record<WeatherId, string> = {
  none: 'Nessun Meteo',
  sunny: 'Sole Cocente',
  rain: 'Pioggia',
  sandstorm: 'Tempesta di Sabbia',
  hail: 'Grandine / Neve',
};

const BASE_WEATHER_ROUNDS = 4;
const BASE_TERRAIN_ROUNDS = 4;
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
  'ali-del-fato',
  'oblivion-wing',
]);

const WEATHER_MOVE_MAP: Record<string, WeatherId> = {
  pioggiadanza: 'rain',
  'rain-dance': 'rain',
  giornodisole: 'sunny',
  'sunny-day': 'sunny',
  terrempesta: 'sandstorm',
  sandstorm: 'sandstorm',
  grandine: 'hail',
  hail: 'hail',
  nevicata: 'hail',
  snowscape: 'hail',
  freddura: 'hail',
  'chilly-reception': 'hail',
};

const TERRAIN_MOVE_MAP: Record<string, TerrainId> = {
  'campo-erboso': 'grassy',
  'grassy-terrain': 'grassy',
  'campo-elettrico': 'electric',
  'electric-terrain': 'electric',
  'campo-psichico': 'psychic',
  'psychic-terrain': 'psychic',
  'campo-nebbioso': 'misty',
  'misty-terrain': 'misty',
};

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

const TRAPPING_4_ROUND_MOVE_IDS = new Set([
  'turbofuoco',
  'fire-spin',
  'mulinello',
  'whirlpool',
  'avvolgibotta',
  'wrap',
  'legatutto',
  'bind',
  'sabbiotomba',
  'sand-tomb',
  'magmaclisma',
  'magma-storm',
  'tenaglia',
  'clamp',
  'infestazione',
  'infestation',
]);

const TRAPPING_SCENE_MOVE_IDS = new Set([
  'malosguardo',
  'mean-look',
  'blocco',
  'block',
  'ragnatela',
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
  triggersPerishSong?: boolean;
  triggersTransform?: boolean;
  applyFlinchToDefender: boolean;
  applyTrappedRoundsToDefender: number;
  clearAttackerHazards?: boolean;
  clearAllHazards?: boolean;
  clearAllScreens?: boolean;
  clearTerrain?: boolean;
  clearAttackerTrapped?: boolean;
  clearAttackerLeechSeed?: boolean;
  resetAllStatModifiers?: boolean;
  resetDefenderStatModifiers?: boolean;
  setAttackerTailwindRounds?: number;
  applyLeechSeedToDefender?: boolean;
  applyCurseToDefender?: boolean;
  markDefenderHitByCatastrofe?: boolean;
  attackerSelfHpCost?: number;
  attackerStatChanges?: Partial<StatModifiers>;
  defenderStatBoosts?: Partial<StatModifiers>;
  eventsIt: string[];
}

function detectWeatherFromMove(move: MoveData): WeatherId | null {
  const id = move.id.trim().toLowerCase();
  if (WEATHER_MOVE_MAP[id]) return WEATHER_MOVE_MAP[id];
  const txt = (move.effectIt ?? '').toLowerCase();
  if (txt.includes('attiva il meteo pioggia')) return 'rain';
  if (txt.includes('attiva il meteo sole')) return 'sunny';
  if (txt.includes('attiva il meteo tempesta di sabbia')) return 'sandstorm';
  if (txt.includes('attiva il meteo bufera') || txt.includes('attiva il meteo neve')) {
    return 'hail';
  }
  return null;
}

function detectTrappedRoundsFromMove(move: MoveData): number {
  const id = move.id.trim().toLowerCase();
  if (TRAPPING_4_ROUND_MOVE_IDS.has(id)) return 4;
  if (TRAPPING_SCENE_MOVE_IDS.has(id)) return 99;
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

  // 1. Drain / Assorbimento PS
  const isDrainMove =
    DRAIN_MOVE_IDS.has(moveId) ||
    /met[àa]\s+del\s+danno\s+inflitto/i.test(effectText);
  const drainHealHp =
    isDrainMove && safeDamage > 0 ? Math.floor(safeDamage / 2) : 0;
  if (drainHealHp > 0) {
    eventsIt.push(
      `${attacker.nickname} assorbe ${drainHealHp} PS con ${move.nameIt}!`,
    );
  }

  // 2. Conchinella (Shell Bell)
  const activeAttackerItem = isHeldItemActive(attacker)
    ? attacker.heldItem
    : undefined;
  const attackerHeldMeta = getHeldItemBattleMetadata(
    activeAttackerItem,
    itemsMap,
  );
  const shellBellHealHp =
    safeDamage > 0 ? attackerHeldMeta.shellBellHealHp : 0;
  if (shellBellHealHp > 0) {
    eventsIt.push(
      `${attacker.nickname} recupera ${shellBellHealHp} PS grazie a Conchinella!`,
    );
  }
  const attackerHealHp = drainHealHp + shellBellHealHp;

  // 3. Meteo (+ Roccia Meteo)
  const nextWeather = detectWeatherFromMove(move);
  let weatherRockBonusRounds = 0;
  let weatherRounds = 0;
  if (nextWeather) {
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

  // 4. Campi (Terrain)
  const nextTerrain = TERRAIN_MOVE_MAP[moveId] ?? null;
  const terrainRounds = nextTerrain ? BASE_TERRAIN_ROUNDS : 0;
  if (nextTerrain) {
    eventsIt.push(
      `${move.nameIt} attiva ${TERRAIN_LABELS_IT[nextTerrain]} (${terrainRounds} Round).`,
    );
  }

  // 5. Schermi (Screens) + Creta Luce (+3 Round)
  const rawScreen = SCREEN_MOVE_MAP[moveId] ?? null;
  const lightClayBonusRounds = attackerHeldMeta.lightClay ? 3 : 0;
  let addAttackerScreen: ScreenId | null = null;
  let screenRounds = 0;
  if (rawScreen === 'aurora-veil') {
    const activeWeather = nextWeather ?? weather;
    if (activeWeather === 'hail') {
      addAttackerScreen = 'aurora-veil';
      screenRounds = BASE_SCREEN_ROUNDS + lightClayBonusRounds;
      eventsIt.push(
        `${move.nameIt} attiva ${SCREEN_LABELS_IT['aurora-veil']} sul lato di ${attacker.nickname} (${screenRounds} Round${
          lightClayBonusRounds > 0 ? `, +${lightClayBonusRounds} da Creta Luce` : ''
        }).`,
      );
    } else {
      eventsIt.push(
        `Velaurora fallisce: richiede Meteo Grandine / Neve attivo.`,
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
  const addDefenderHazard = HAZARD_MOVE_MAP[moveId] ?? null;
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
    attackerTransform: input.attackerTransform,
    defenderTransform: input.defenderTransform,
    rng: input.rng,
  });

  // 10. Abilità reattive del difensore su colpo subito (Spargisemi, Sputasabbia, Vento Propizio)
  let reactiveWeather = nextWeather;
  let reactiveWeatherRounds = weatherRounds;
  let reactiveTerrain = nextTerrain;
  let reactiveTerrainRounds = terrainRounds;
  const defenderStatBoosts: Partial<StatModifiers> = {};

  if (defender && safeDamage > 0 && move.category !== 'Support') {
    if (
      !reactiveTerrain &&
      hasAbility(defender, 'spargisemi', 'seed-sower')
    ) {
      reactiveTerrain = 'grassy';
      reactiveTerrainRounds = BASE_TERRAIN_ROUNDS;
      eventsIt.push(
        `Spargispora/Spargisemi (${defender.nickname}): attiva Campo Erboso (${BASE_TERRAIN_ROUNDS} Round)!`,
      );
    }
    if (
      !reactiveWeather &&
      move.category === 'Physical' &&
      !move.isRanged &&
      hasAbility(defender, 'sputasabbia', 'sand-spit')
    ) {
      reactiveWeather = 'sandstorm';
      reactiveWeatherRounds = BASE_WEATHER_ROUNDS;
      eventsIt.push(
        `Sputasabbia (${defender.nickname}): attiva Tempesta di Sabbia (${BASE_WEATHER_ROUNDS} Round)!`,
      );
    }
  }
  if (
    defender &&
    getEffectiveMoveFlags(move).isWind &&
    getDefenderEffectiveAbilityForAttack(attacker, defender) === 'vento-propizio'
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
      getDefenderEffectiveAbilityForAttack(attacker, defender) === 'corpo-aureo',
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
  if (triggersTransform && !blockedByGoodAsGold) {
    eventsIt.push(
      `${move.nameIt}: ${attacker.nickname} copia il bersaglio scelto!`,
    );
  }

  const bypassesSub = doesMoveBypassSubstitute(move, attacker);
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
  const effectiveFlinch =
    !blockedTargetEffect && applyFlinchToDefender && !flinchImmunity.immune;
  const effectiveTrappedRounds = blockedTargetEffect
    ? 0
    : applyTrappedRoundsToDefender;
  const effectiveLeechSeed =
    !blockedTargetEffect && Boolean(specialPost.applyLeechSeedToDefender);
  const effectiveCurse =
    !blockedTargetEffect && Boolean(specialPost.applyCurseToDefender);
  const effectiveTransform = !blockedByGoodAsGold && triggersTransform;
  const effectiveResetDefenderStatModifiers =
    !blockedByGoodAsGold && Boolean(specialPost.resetDefenderStatModifiers);

  const ghostCurseBlocked =
    Boolean(specialPost.applyCurseToDefender) && !effectiveCurse;
  const effectiveAttackerSelfHpCost = ghostCurseBlocked
    ? 0
    : specialPost.attackerSelfHpCost;

  // Log descrittivi accodati solo dopo i filtri Sostituto / Corpo Aureo / immunità (P1-M04)
  if (effectiveFlinch) {
    eventsIt.push(`${defender?.nickname ?? 'Il bersaglio'} Tentenna!`);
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

  return {
    drainHealHp,
    shellBellHealHp,
    attackerHealHp,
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
    ...(triggersPerishSong ? { triggersPerishSong: true } : {}),
    ...(effectiveTransform ? { triggersTransform: true } : {}),
    applyFlinchToDefender: effectiveFlinch,
    applyTrappedRoundsToDefender: effectiveTrappedRounds,
    ...(specialPost.clearAttackerHazards ? { clearAttackerHazards: true } : {}),
    ...(specialPost.clearAllHazards ? { clearAllHazards: true } : {}),
    ...(specialPost.clearAllScreens ? { clearAllScreens: true } : {}),
    ...(specialPost.clearTerrain ? { clearTerrain: true } : {}),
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
    ...(effectiveAttackerSelfHpCost > 0
      ? { attackerSelfHpCost: effectiveAttackerSelfHpCost }
      : {}),
    ...(Object.keys(specialPost.attackerStatChanges).length > 0
      ? { attackerStatChanges: specialPost.attackerStatChanges }
      : {}),
    ...(Object.keys(defenderStatBoosts).length > 0
      ? { defenderStatBoosts }
      : {}),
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
  },
): PokemonInstance {
  let next = pokemon;
  if (
    badges.flinched &&
    !checkStatusImmunityByAbility(pokemon, 'flinched', options).immune
  ) {
    next = { ...next, flinched: true };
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

/** Clears Tentennamento (flinched) at the end of a Pokémon's action/turn. */
export function clearFlinchAfterAction(
  pokemon: PokemonInstance,
): PokemonInstance {
  if (!pokemon.flinched) return pokemon;
  return { ...pokemon, flinched: false };
}

/**
 * Cleans up volatile badges at end of round:
 * - Clears flinched
 * - Decrements trappedRounds (if < 99) and frees the Pokémon at 0
 */
export function tickVolatileBadgesEndOfRound(pokemon: PokemonInstance): {
  updatedPokemon: PokemonInstance;
  events: string[];
} {
  const events: string[] = [];
  let updated: PokemonInstance = pokemon;

  if (updated.flinched) {
    updated = { ...updated, flinched: false };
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
    defenderTransform?: ActiveTransformation;
    attackerAbilityId?: string;
    weather?: WeatherId;
  },
): MoveEffectivenessPreview {
  const effectiveDefenderTypes: PokemonType[] =
    options?.defenderTransform?.kind === 'terastallize' &&
    options.defenderTransform.teraType
      ? [options.defenderTransform.teraType]
      : [...defenderSpecies.types];

  const effectiveDefenderAbility = getDefenderEffectiveAbilityForAttack(
    options?.attackerAbilityId,
    defender,
  );

  if (move.category === 'Support') {
    const targetsSelfOrField =
      move.target === 'self' || move.target === 'battlefield';
    if (!targetsSelfOrField && effectiveDefenderAbility === 'corpo-aureo') {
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
    if (
      !targetsSelfOrField &&
      hasAbility(options?.attackerAbilityId, 'burla', 'prankster') &&
      effectiveDefenderTypes.includes('Dark')
    ) {
      return {
        tag: 'immune',
        modifier: 0,
        multiplier: 0,
        immune: true,
        labelIt: 'Immune (Tipo Buio vs Burla)',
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
    hasAbility(effectiveDefenderAbility, 'soundproof')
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
    hasAbility(effectiveDefenderAbility, 'vento-propizio', 'wind-rider')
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
    ? getEffectiveMoveType({ id: move.id, type: move.type }, options?.weather)
    : move.type;

  const eff = getTypeEffectiveness(
    effectiveMoveType,
    effectiveDefenderTypes,
    typeChart,
    effectiveDefenderAbility,
    isHeldItemActive(defender) ? defender.heldItem : undefined,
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

  if (effectiveDefenderAbility === 'magidifesa' && eff.modifier <= 0) {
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

const PRIMARY_STATUS_IDS = new Set<StatusAilmentId>([
  'burn1',
  'burn2',
  'burn3',
  'paralysis',
  'poison',
  'badlyPoisoned',
  'sleep',
  'frozen',
]);

function hasPrimaryStatus(pokemon: Pick<PokemonInstance, 'statuses'>): boolean {
  return pokemon.statuses.some((s) => PRIMARY_STATUS_IDS.has(s.id));
}

function isTargetImmuneToStatusByType(
  types: readonly PokemonType[] | undefined,
  statusId: StatusAilmentId,
): boolean {
  if (!types || types.length === 0) return false;
  if (
    (statusId === 'burn1' || statusId === 'burn2' || statusId === 'burn3') &&
    types.includes('Fire')
  ) {
    return true;
  }
  if (statusId === 'paralysis' && types.includes('Electric')) {
    return true;
  }
  if (
    (statusId === 'poison' || statusId === 'badlyPoisoned') &&
    (types.includes('Poison') || types.includes('Steel'))
  ) {
    return true;
  }
  if (statusId === 'frozen' && types.includes('Ice')) {
    return true;
  }
  return false;
}

export interface ResolveContactStatusAbilitiesInput {
  attacker: PokemonInstance;
  defender: PokemonInstance;
  attackerTypes?: readonly PokemonType[];
  defenderTypes?: readonly PokemonType[];
  move: Pick<MoveData, 'category' | 'isRanged'>;
  isContact?: boolean;
  rng?: () => number;
}

export interface ResolveContactStatusAbilitiesResult {
  isContact: boolean;
  attackerStatus: StatusAilmentId | null;
  defenderStatus: StatusAilmentId | null;
  attackerAbilityTriggered?: string;
  defenderAbilityTriggered?: string;
  logs: string[];
}

/**
 * alpha-2.2.S: Resolves real Chance Dice rolls for contact status abilities:
 * - Defender → Attacker: Corpodifuoco (burn1), Velenopunto (poison), Statico (paralysis),
 *   Spargispora (random paralysis/poison/sleep, ignored by Grass or Copricapo).
 * - Attacker → Defender: Velentocco (poison, 2 chance dice).
 * Always respects type immunities and already-active primary statuses.
 */
export function resolveContactStatusAbilities(
  input: ResolveContactStatusAbilitiesInput,
): ResolveContactStatusAbilitiesResult {
  const isContact =
    input.isContact ?? (input.move.category === 'Physical' && !input.move.isRanged);
  if (!isContact) {
    return {
      isContact: false,
      attackerStatus: null,
      defenderStatus: null,
      logs: [],
    };
  }

  const rng = input.rng ?? Math.random;
  const attackerAb = getEffectiveAbilityId(input.attacker);
  const defenderAb = getEffectiveAbilityId(input.defender);
  const logs: string[] = [];

  let attackerStatus: StatusAilmentId | null = null;
  let defenderStatus: StatusAilmentId | null = null;
  let defenderAbilityTriggered: string | undefined;
  let attackerAbilityTriggered: string | undefined;

  // Defender contact ability affecting Attacker
  if (!hasPrimaryStatus(input.attacker)) {
    if (defenderAb === 'flame-body') {
      const roll = rollChanceDice(3, rng);
      if (roll.triggered) {
        const abImm = checkStatusImmunityByAbility(input.attacker, 'burn1');
        if (!isTargetImmuneToStatusByType(input.attackerTypes, 'burn1') && !abImm.immune) {
          attackerStatus = 'burn1';
          defenderAbilityTriggered = 'Corpodifuoco';
          logs.push(
            `Corpodifuoco (${input.defender.nickname}): ${input.attacker.nickname} subisce Bruciatura 1!`,
          );
        } else {
          logs.push(
            `Corpodifuoco (${input.defender.nickname}): ${input.attacker.nickname} è immune alla Bruciatura.`,
          );
        }
      }
    } else if (defenderAb === 'poison-point') {
      const roll = rollChanceDice(3, rng);
      if (roll.triggered) {
        const abImm = checkStatusImmunityByAbility(input.attacker, 'poison');
        if (!isTargetImmuneToStatusByType(input.attackerTypes, 'poison') && !abImm.immune) {
          attackerStatus = 'poison';
          defenderAbilityTriggered = 'Velenopunto';
          logs.push(
            `Velenopunto (${input.defender.nickname}): ${input.attacker.nickname} è Avvelenato!`,
          );
        } else {
          logs.push(
            `Velenopunto (${input.defender.nickname}): ${input.attacker.nickname} è immune al Veleno.`,
          );
        }
      }
    } else if (defenderAb === 'static') {
      const roll = rollChanceDice(3, rng);
      if (roll.triggered) {
        const abImm = checkStatusImmunityByAbility(input.attacker, 'paralysis');
        if (!isTargetImmuneToStatusByType(input.attackerTypes, 'paralysis') && !abImm.immune) {
          attackerStatus = 'paralysis';
          defenderAbilityTriggered = 'Statico';
          logs.push(
            `Statico (${input.defender.nickname}): ${input.attacker.nickname} è Paralizzato!`,
          );
        } else {
          logs.push(
            `Statico (${input.defender.nickname}): ${input.attacker.nickname} è immune alla Paralisi.`,
          );
        }
      }
    } else if (defenderAb === 'effect-spore') {
      const ignoredByGrass = Boolean(input.attackerTypes?.includes('Grass'));
      const ignoredByOvercoat = hasAbility(attackerAb, 'copricapo', 'overcoat');
      if (!ignoredByGrass && !ignoredByOvercoat) {
        const roll = rollChanceDice(3, rng);
        if (roll.triggered) {
          const choices: StatusAilmentId[] = ['paralysis', 'poison', 'sleep'];
          const picked =
            choices[Math.min(choices.length - 1, Math.floor(rng() * choices.length))];
          const abImm = checkStatusImmunityByAbility(input.attacker, picked);
          if (!isTargetImmuneToStatusByType(input.attackerTypes, picked) && !abImm.immune) {
            attackerStatus = picked;
            defenderAbilityTriggered = 'Spargispora';
            logs.push(
              `Spargispora (${input.defender.nickname}): ${input.attacker.nickname} subisce ${STATUS_LABELS_IT[picked]}!`,
            );
          } else {
            logs.push(
              `Spargispora (${input.defender.nickname}): ${input.attacker.nickname} è immune a ${STATUS_LABELS_IT[picked]}.`,
            );
          }
        }
      }
    }
  }

  // Attacker contact ability affecting Defender (Velentocco = 2 chance dice)
  if (!hasPrimaryStatus(input.defender) && hasAbility(attackerAb, 'velentocco', 'poison-touch')) {
    const roll = rollChanceDice(2, rng);
    if (roll.triggered) {
      const abImm = checkStatusImmunityByAbility(input.defender, 'poison', {
        attackerAbility: input.attacker,
      });
      if (!isTargetImmuneToStatusByType(input.defenderTypes, 'poison') && !abImm.immune) {
        defenderStatus = 'poison';
        attackerAbilityTriggered = 'Velentocco';
        logs.push(
          `Velentocco (${input.attacker.nickname}): ${input.defender.nickname} è Avvelenato!`,
        );
      } else {
        logs.push(
          `Velentocco (${input.attacker.nickname}): ${input.defender.nickname} è immune al Veleno.`,
        );
      }
    }
  }

  return {
    isContact: true,
    attackerStatus,
    defenderStatus,
    attackerAbilityTriggered,
    defenderAbilityTriggered,
    logs,
  };
}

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
 * alpha-2.2.S: Arroganza (Moxie) — if the defender drops to 0 HP, applies a
 * non-stacking +1 Forza modifier to the attacker.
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

  const statChange = applyNonStackingStatChange(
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
      : `Arroganza (${input.attacker.nickname}): K.O. inflitto (buff Forza già attivo).`,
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

const CHARGE_MOVE_IDS = new Set<string>([
  'solarraggio',
  'solar-beam',
  'solarbeam',
  'lama-solare',
  'solarlama',
  'solar-blade',
  'raggiometeora',
  'meteor-beam',
  'aeroattacco',
  'sky-attack',
  'capocciata',
  'skull-bash',
  'geomanzia',
  'geomancy',
  'geocontrollo',
  'elettroraggio',
  'electro-shot',
  'elettrogelo',
  'freeze-shock',
  'vampagelida',
  'ice-burn',
  'ventagliente',
  'razor-wind',
  'cannonbecco',
  'beak-blast',
  'centripugno',
  'focus-punch',
]);

const SOLAR_MOVE_IDS = new Set<string>([
  'solarraggio',
  'solar-beam',
  'solarbeam',
  'lama-solare',
  'solarlama',
  'solar-blade',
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

  const zone = OUT_OF_RANGE_BY_ID[idKey] ?? OUT_OF_RANGE_BY_ID[nameKey];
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

  const isSolarMove = SOLAR_MOVE_IDS.has(idKey) || SOLAR_MOVE_IDS.has(nameKey);
  if (isSolarMove && input.weather === 'sunny') {
    return {
      classification,
      isTwoTurn: true,
      skipCharge: true,
      skipReasonIt: 'Giornodisole attivo: carica saltata!',
      consumeHeldItem: false,
      turn1SelfBuffs,
    };
  }

  if (isElectroShot && input.weather === 'rain') {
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
  ]),
  sky: new Set([
    'tuono',
    'thunder',
    'tifone',
    'hurricane',
    'turbine',
    'whirlwind',
    'raffica',
    'gust',
    'stramontante',
    'sky-uppercut',
    'abbattimento',
    'smack-down',
    'tornado',
    'twister',
  ]),
  underwater: new Set(['surf', 'mulinello', 'whirlpool']),
  shadow: new Set(),
};

const ZONE_LABELS_IT: Record<OutOfRangeZone, string> = {
  sky: 'in volo',
  underground: 'sottoterra',
  underwater: 'sott’acqua',
  shadow: 'nelle ombre',
};

/**
 * alpha-2.2.S: Checks whether an incoming move can hit a defender currently in
 * `defender.outOfRange`. Allows neverMiss, Nullodifesa, and canonical zone exceptions.
 */
export function checkOutOfRangeIntangibility(
  defender: Pick<PokemonInstance, 'nickname' | 'outOfRange'> &
    Partial<Pick<PokemonInstance, 'abilityId' | 'volatileAbilityId'>>,
  move: Pick<MoveData, 'id' | 'nameIt' | 'neverMiss'>,
  options?: {
    attackerAbilityId?: string;
    attacker?: Pick<PokemonInstance, 'abilityId' | 'volatileAbilityId'>;
  },
): { canHit: boolean; reasonIt?: string } {
  const oor = defender.outOfRange;
  if (!oor) return { canHit: true };

  if (move.neverMiss) return { canHit: true };
  const attackerHasNoGuard = hasAbility(
    options?.attacker ?? options?.attackerAbilityId,
    'nullodifesa',
    'no-guard',
  );
  const defenderHasNoGuard = hasAbility(
    {
      abilityId: defender.abilityId ?? '',
      volatileAbilityId: defender.volatileAbilityId,
    },
    'nullodifesa',
    'no-guard',
  );
  if (attackerHasNoGuard || defenderHasNoGuard) {
    return { canHit: true };
  }

  const idKey = normalizeMoveKey(move);
  const nameKey = normalizeMoveNameKey(move);
  const exceptions = ZONE_HIT_EXCEPTIONS[oor.zone];
  if (exceptions.has(idKey) || exceptions.has(nameKey)) {
    return { canHit: true };
  }

  return {
    canHit: false,
    reasonIt: `${defender.nickname} è Fuori Tiro (${ZONE_LABELS_IT[oor.zone]} con ${oor.moveNameIt}): ${move.nameIt} manca il bersaglio.`,
  };
}

export interface EvaluateWildEscapeOptions {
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

  const fleeRoll = rollFleeAttempt(runner, opponent, options?.rng);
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
 * alpha-2.2.S: Corebook 3.0 ITA Disobedience evaluation based on rank gap
 * (Pokemon rank > Trainer rank, matching TeamTab.tsx) or low loyalty (<= 1).
 */
export function getCombatDisobedienceInfo(
  pokemon: Pick<PokemonInstance, 'rank' | 'loyalty'>,
  trainer: Pick<Trainer, 'rank' | 'insight' | 'socialAttributes'>,
): CombatDisobedienceInfo {
  const rankGap = Math.max(0, getRankIndex(pokemon.rank) - getRankIndex(trainer.rank));
  const lowLoyalty = pokemon.loyalty <= 1;
  const requiresCheck = rankGap > 0 || lowLoyalty;

  if (!requiresCheck) {
    return {
      requiresCheck: false,
      rankGap: 0,
      lowLoyalty: false,
      difficulty: 0,
      dicePool: 0,
    };
  }

  const difficulty = Math.max(1, rankGap + (lowLoyalty ? 1 : 0));
  const socialLead = Math.max(
    trainer.socialAttributes?.tough ?? 0,
    trainer.socialAttributes?.cool ?? 0,
    trainer.socialAttributes?.cute ?? 0,
    trainer.socialAttributes?.clever ?? 0,
    trainer.socialAttributes?.beauty ?? 0,
  );
  const dicePool = Math.max(1, (trainer.insight ?? 1) + Math.max(pokemon.loyalty, 0) + (socialLead > 0 ? 1 : 0));

  const reasons: string[] = [];
  if (rankGap > 0) {
    reasons.push(`Rango Pokémon superiore di ${rankGap} al Rango Allenatore`);
  }
  if (lowLoyalty) {
    reasons.push(`Lealtà bassa (${pokemon.loyalty}/5)`);
  }

  return {
    requiresCheck: true,
    reasonIt: reasons.join(' e '),
    rankGap,
    lowLoyalty,
    difficulty,
    dicePool,
  };
}

/**
 * alpha-2.2.S: Rolls the obedience check when required by rank gap or low loyalty.
 * Named `rollCombatDisobedienceCheck` to avoid colliding with `maneuvers.ts`'s `rollDisobedienceCheck`.
 */
export function rollCombatDisobedienceCheck(
  pokemon: Pick<PokemonInstance, 'nickname' | 'rank' | 'loyalty'>,
  trainer: Pick<Trainer, 'rank' | 'insight' | 'socialAttributes'>,
  rng: () => number = Math.random,
): DisobedienceCheckResult {
  const info = getCombatDisobedienceInfo(pokemon, trainer);
  if (!info.requiresCheck) {
    return {
      ...info,
      obeys: true,
      summaryIt: `${pokemon.nickname} obbedisce senza problemi.`,
    };
  }

  const roll = rollDicePool(info.dicePool, rng);
  const obeys = roll.successes >= info.difficulty;
  return {
    ...info,
    roll,
    obeys,
    summaryIt: obeys
      ? `Obbedienza (${info.dicePool}d6 → ${roll.successes}/${info.difficulty}): ${pokemon.nickname} esegue l’ordine!`
      : `Disobbedienza (${info.dicePool}d6 → ${roll.successes}/${info.difficulty}): ${pokemon.nickname} ignora l’ordine!`,
  };
}

