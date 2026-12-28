import { rollDicePool, type DiceRollResult } from './dice';
import {
  clampFinite,
  clampFiniteInt,
  clampTrainerSkill,
  finiteOr,
} from './numericGuards';
import {
  TRAINER_AGE_CONFIGS,
  TRAINER_SKILL_LABELS_IT,
  awardTrainerBadge,
  awardTrainerRibbon,
  getTrainerAgeConfig,
  getTrainerSkillLabelIt,
  isTrainerAgeGroup,
  isTrainerSkillKey,
  markSpeciesCaught,
  markSpeciesSeen,
  normalizePokedexTracker,
  normalizeTrainer,
  syncPokedexFromRoster,
  type TrainerAgeConfig,
} from './trainerNormalize';
export {
  TRAINER_AGE_CONFIGS,
  TRAINER_SKILL_LABELS_IT,
  awardTrainerBadge,
  awardTrainerRibbon,
  getTrainerAgeConfig,
  getTrainerSkillLabelIt,
  isTrainerAgeGroup,
  isTrainerSkillKey,
  markSpeciesCaught,
  markSpeciesSeen,
  normalizePokedexTracker,
  normalizeTrainer,
  syncPokedexFromRoster,
  type TrainerAgeConfig,
};
import { findRankConfig } from './rankConfigs';
import {
  calculateDerivedStats,
  getEffectivePhysicalAttribute,
  getNextRank,
  getPainPenalization,
  getRankConfig,
  type PainPenalizationInfo,
} from './ranks';
import type {
  ActiveTransformation,
  AttributeOrTraitKey,
  DefenseRuleMode,
  PokedexTracker,
  PokemonInstance,
  PokemonSkillKey,
  PokemonSpecies,
  RankId,
  SocialAttributeKey,
  StatModifiers,
  TerrainId,
  Trainer,
  TrainerSkillKey,
  WeatherId,
} from '../types';

export const TRAINER_SKILL_GROUPS: Array<{
  title: string;
  items: Array<{ key: TrainerSkillKey; label: string }>;
}> = [
  {
    title: 'Combattimento',
    items: [
      { key: 'brawl', label: 'Rissa' },
      { key: 'throw', label: 'Lancio' },
      { key: 'weapons', label: 'Armi' },
      { key: 'evasion', label: 'Evasione' },
    ],
  },
  {
    title: 'Sopravvivenza',
    items: [
      { key: 'alert', label: 'Allerta' },
      { key: 'athletic', label: 'Atletica' },
      { key: 'nature', label: 'Natura' },
      { key: 'stealth', label: 'Furtività' },
    ],
  },
  {
    title: 'Sociali',
    items: [
      { key: 'empathy', label: 'Empatia' },
      { key: 'etiquette', label: 'Etichetta' },
      { key: 'intimidate', label: 'Intimidire' },
      { key: 'perform', label: 'Esibire' },
    ],
  },
  {
    title: 'Competenza',
    items: [
      { key: 'crafts', label: 'Artigianato' },
      { key: 'lore', label: 'Storia' },
      { key: 'medicine', label: 'Medicina' },
      { key: 'science', label: 'Scienza' },
    ],
  },
];

export const TRAINER_ATTR_LABELS_IT: Record<
  'strength' | 'dexterity' | 'vitality' | 'insight' | SocialAttributeKey | 'will',
  string
> = {
  strength: 'Forza',
  dexterity: 'Destrezza',
  vitality: 'Vitalità',
  insight: 'Percezione',
  tough: 'Grinta',
  cool: 'Classe',
  beauty: 'Bellezza',
  cute: 'Grazia',
  clever: 'Acume',
  will: 'Volontà',
};

const SOCIAL_KEYS: readonly SocialAttributeKey[] = [
  'tough',
  'cool',
  'beauty',
  'cute',
  'clever',
];

export interface TrainerDerivedStats {
  maxHp: number;
  maxWill: number;
  defense: number;
  spDefense: number;
  evasionPool: number;
  baseInitiative: number;
  pain: PainPenalizationInfo;
  attributeBudget: number;
  attributeSpent: number;
  socialBudget: number;
  socialSpent: number;
  skillBudget: number;
  skillSpent: number;
  skillLimit: number;
}

export function calculateTrainerDerivedStats(
  rawTrainer: Trainer,
  defenseMode: DefenseRuleMode = 'videogame',
): TrainerDerivedStats {
  const trainer = normalizeTrainer(rawTrainer);
  const rankCfg = getRankConfig(trainer.rank);
  const ageCfg = getTrainerAgeConfig(trainer.ageGroup);

  const maxHp = 4 + trainer.vitality + rankCfg.flatStatBonus;
  const maxWill = 3 + trainer.insight + rankCfg.flatStatBonus;
  const defense = trainer.vitality + rankCfg.flatStatBonus;
  const spDefense =
    (defenseMode === 'videogame' ? trainer.insight : trainer.vitality) +
    rankCfg.flatStatBonus;

  const isParalyzed = (trainer.statuses ?? []).some((s) => s.id === 'paralysis');
  const effDex = isParalyzed
    ? Math.max(0, trainer.dexterity - 2)
    : trainer.dexterity;

  const evasionPool = Math.max(
    0,
    effDex + clampTrainerSkill(trainer.skills?.evasion, 0) + rankCfg.skillRollBonusDice,
  );
  const baseInitiative = Math.max(
    0,
    effDex + clampTrainerSkill(trainer.skills?.alert, 0) + rankCfg.flatStatBonus,
  );

  const attributeBudget = ageCfg.attributeBonus + rankCfg.attributePoints;
  const attributeSpent =
    trainer.strength -
    1 +
    (trainer.dexterity - 1) +
    (trainer.vitality - 1) +
    (trainer.insight - 1);

  const socialBudget = ageCfg.socialBonus + rankCfg.socialPoints;
  const socialSpent = SOCIAL_KEYS.reduce(
    (sum, k) => sum + ((trainer.socialAttributes?.[k] ?? 1) - 1),
    0,
  );

  const standardSkillSpent = Object.values(trainer.skills ?? {}).reduce(
    (sum, v) => sum + clampTrainerSkill(v, 0),
    0,
  );
  const extraSkillSpent = (trainer.extraSkills ?? []).reduce(
    (sum, s) => sum + clampTrainerSkill(s?.value, 0),
    0,
  );

  return {
    maxHp,
    maxWill,
    defense,
    spDefense,
    evasionPool,
    baseInitiative,
    pain: getPainPenalization(trainer.currentHp ?? maxHp, maxHp),
    attributeBudget,
    attributeSpent,
    socialBudget,
    socialSpent,
    skillBudget: rankCfg.skillPoints,
    skillSpent: standardSkillSpent + extraSkillSpent,
    skillLimit: rankCfg.skillLimit,
  };
}

export interface SkillCheckResult {
  actorName: string;
  actorKind: 'trainer' | 'pokemon';
  attributeLabel: string;
  attributeValue: number;
  skillLabel: string;
  skillValue: number;
  rankBonusDice: number;
  extraDice: number;
  dicePool: number;
  requiredSuccesses: number;
  painPenalty: number;
  confusionPenalty: number;
  cursedPenalty?: number;
  bonusWillSuccess: number;
  diceRoll: DiceRollResult;
  netSuccesses: number;
  succeeded: boolean;
  isCriticalSuccess: boolean;
  isCriticalFailure: boolean;
  formulaText: string;
  summaryText: string;
}

export interface TrainerSkillCheckInput {
  trainer: Trainer;
  attribute:
    | 'strength'
    | 'dexterity'
    | 'vitality'
    | 'insight'
    | SocialAttributeKey
    | 'will';
  skill?: TrainerSkillKey | 'none';
  extraSkillId?: string;
  extraDice?: number;
  requiredSuccesses?: number;
  spendWillForSuccess?: boolean;
  ignorePainWithWill?: boolean;
  ignoredPainSuccesses?: number;
  contextLabel?: string;
}

export function rollTrainerSkillCheck(
  input: TrainerSkillCheckInput,
  rng: () => number = Math.random,
): SkillCheckResult {
  const trainer = normalizeTrainer(input.trainer);
  const rankCfg = getRankConfig(trainer.rank);
  const derived = calculateTrainerDerivedStats(trainer);

  const isParalyzed = (trainer.statuses ?? []).some((s) => s.id === 'paralysis');
  const effDex = isParalyzed
    ? Math.max(0, trainer.dexterity - 2)
    : trainer.dexterity;

  let attrValue = 1;
  if (input.attribute === 'will') {
    attrValue = derived.maxWill;
  } else if (input.attribute === 'dexterity') {
    attrValue = effDex;
  } else if (
    input.attribute === 'strength' ||
    input.attribute === 'vitality' ||
    input.attribute === 'insight'
  ) {
    attrValue = trainer[input.attribute];
  } else {
    attrValue = trainer.socialAttributes?.[input.attribute] ?? 1;
  }

  let skillLabel = 'Nessuna';
  let skillValue = 0;
  if (input.extraSkillId) {
    const found = (trainer.extraSkills ?? []).find(
      (s) => s.id === input.extraSkillId,
    );
    if (found) {
      skillLabel = found.name;
      skillValue = clampTrainerSkill(found.value, 0);
    }
  } else if (input.skill && input.skill !== 'none') {
    const resolvedSkillLabel = getTrainerSkillLabelIt(input.skill);
    skillLabel = resolvedSkillLabel ?? 'Nessuna';
    skillValue =
      resolvedSkillLabel !== undefined
        ? clampTrainerSkill(trainer.skills?.[input.skill], 0)
        : 0;
  }

  const extraDice = finiteOr(input.extraDice, 0);
  const dicePool = Math.max(
    0,
    attrValue + skillValue + rankCfg.skillRollBonusDice + extraDice,
  );
  const requiredSuccesses = clampFinite(input.requiredSuccesses, 1, 10, 1);
  const painPenalty =
    input.attribute === 'vitality' ||
    input.attribute === 'will' ||
    input.ignorePainWithWill === true
      ? 0
      : Math.max(
          0,
          derived.pain.penalty -
            clampFiniteInt(input.ignoredPainSuccesses, 0, 3, 0),
        );
  const confusionPenalty = (trainer.statuses ?? []).some(
    (s) => s.id === 'confusion',
  )
    ? rankCfg.tier <= 3
      ? 1
      : rankCfg.tier <= 6
        ? 2
        : 3
    : 0;

  const diceRoll = rollDicePool(dicePool, rng);
  const bonusWillSuccess = input.spendWillForSuccess ? 1 : 0;
  const rolledNetSuccesses = Math.max(
    0,
    diceRoll.successes - painPenalty - confusionPenalty,
  );
  const netSuccesses = rolledNetSuccesses + bonusWillSuccess;
  const succeeded = netSuccesses >= requiredSuccesses;
  const isCriticalSuccess = succeeded && netSuccesses >= requiredSuccesses + 3;
  const isCriticalFailure =
    !succeeded && netSuccesses <= requiredSuccesses - 3;

  const attrLabel = TRAINER_ATTR_LABELS_IT[input.attribute];
  const parts = [`${attrValue} ${attrLabel}`];
  if (skillLabel !== 'Nessuna') parts.push(`${skillValue} ${skillLabel}`);
  if (rankCfg.skillRollBonusDice > 0) parts.push(`+${rankCfg.skillRollBonusDice} Rango`);
  if (extraDice !== 0) parts.push(`${extraDice > 0 ? '+' : ''}${extraDice} Mod`);

  const formulaText = `${parts.join(' + ')} = ${dicePool} d6 (Difficoltà: ${requiredSuccesses})`;
  const outcomeTag = isCriticalSuccess
    ? 'Successo Critico!'
    : succeeded
      ? 'Riuscito!'
      : isCriticalFailure
        ? 'Fallimento Critico!'
        : 'Fallito';
  const prefix = input.contextLabel ? `[${input.contextLabel}] ` : '';
  const summaryText = `${prefix}${trainer.name} — ${formulaText} → ${netSuccesses} succ. → ${outcomeTag}`;

  return {
    actorName: trainer.name,
    actorKind: 'trainer',
    attributeLabel: attrLabel,
    attributeValue: attrValue,
    skillLabel,
    skillValue,
    rankBonusDice: rankCfg.skillRollBonusDice,
    extraDice,
    dicePool,
    requiredSuccesses,
    painPenalty,
    confusionPenalty,
    bonusWillSuccess,
    diceRoll,
    netSuccesses,
    succeeded,
    isCriticalSuccess,
    isCriticalFailure,
    formulaText,
    summaryText,
  };
}

export interface PokemonSkillCheckInput {
  pokemon: PokemonInstance;
  species: PokemonSpecies;
  defenseMode: DefenseRuleMode;
  attribute: AttributeOrTraitKey;
  skill?: PokemonSkillKey | 'none';
  extraDice?: number;
  requiredSuccesses?: number;
  spendWillForSuccess?: boolean;
  ignorePainWithWill?: boolean;
  ignoredPainSuccesses?: number;
  contextLabel?: string;
  modifiers?: StatModifiers;
  weather?: WeatherId;
  terrain?: TerrainId;
  tailwindActive?: boolean;
  activeTransform?: ActiveTransformation;
}

const POKEMON_ATTR_LABELS_IT: Record<AttributeOrTraitKey, string> = {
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

const POKEMON_SKILL_LABELS_IT: Record<PokemonSkillKey, string> = {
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
};

export function rollPokemonSkillCheck(
  input: PokemonSkillCheckInput,
  rng: () => number = Math.random,
): SkillCheckResult {
  const { pokemon, species, defenseMode } = input;
  const rankCfg = getRankConfig(pokemon.rank);
  const derivedOptions = {
    weather: input.weather,
    terrain: input.terrain,
    tailwindActive: input.tailwindActive,
    activeTransform: input.activeTransform,
  };
  const derived = calculateDerivedStats(
    pokemon,
    species,
    defenseMode,
    input.modifiers,
    derivedOptions,
  );

  let attrValue = 1;
  if (input.attribute === 'will') {
    attrValue = derived.maxWill;
  } else if (
    input.attribute === 'dexterity' ||
    input.attribute === 'strength' ||
    input.attribute === 'vitality' ||
    input.attribute === 'special' ||
    input.attribute === 'insight'
  ) {
    attrValue = getEffectivePhysicalAttribute(
      pokemon,
      input.attribute,
      input.modifiers,
      {
        ...derivedOptions,
        speciesId: species.id,
      },
    );
  } else {
    attrValue = Math.max(0, finiteOr(pokemon.socialAttributes?.[input.attribute], 1));
  }

  const skillLabel =
    input.skill && input.skill !== 'none'
      ? POKEMON_SKILL_LABELS_IT[input.skill]
      : 'Nessuna';
  const skillValue =
    input.skill && input.skill !== 'none'
      ? Math.max(0, finiteOr(pokemon.skills?.[input.skill], 0))
      : 0;

  const extraDice = finiteOr(input.extraDice, 0);
  const dicePool = Math.max(
    0,
    attrValue + skillValue + rankCfg.skillRollBonusDice + extraDice,
  );
  const requiredSuccesses = clampFinite(input.requiredSuccesses, 1, 10, 1);
  const painPenalty =
    input.attribute === 'vitality' ||
    input.attribute === 'will' ||
    input.ignorePainWithWill === true
      ? 0
      : Math.max(
          0,
          derived.pain.penalty -
            clampFiniteInt(input.ignoredPainSuccesses, 0, 3, 0),
        );
  const confusionPenalty = (pokemon.statuses ?? []).some(
    (s) => s.id === 'confusion',
  )
    ? rankCfg.tier <= 3
      ? 1
      : rankCfg.tier <= 6
        ? 2
        : 3
    : 0;
  const cursedPenalty = pokemon.isCursed ? 1 : 0;

  const diceRoll = rollDicePool(dicePool, rng);
  const bonusWillSuccess = input.spendWillForSuccess ? 1 : 0;
  const rolledNetSuccesses = Math.max(
    0,
    diceRoll.successes - painPenalty - confusionPenalty - cursedPenalty,
  );
  const netSuccesses = rolledNetSuccesses + bonusWillSuccess;
  const succeeded = netSuccesses >= requiredSuccesses;
  const isCriticalSuccess = succeeded && netSuccesses >= requiredSuccesses + 3;
  const isCriticalFailure =
    !succeeded && netSuccesses <= requiredSuccesses - 3;

  const attrLabel = POKEMON_ATTR_LABELS_IT[input.attribute];
  const parts = [`${attrValue} ${attrLabel}`];
  if (skillLabel !== 'Nessuna') parts.push(`${skillValue} ${skillLabel}`);
  if (rankCfg.skillRollBonusDice > 0) parts.push(`+${rankCfg.skillRollBonusDice} Rango`);
  if (extraDice !== 0) parts.push(`${extraDice > 0 ? '+' : ''}${extraDice} Mod`);

  const formulaText = `${parts.join(' + ')} = ${dicePool} d6 (Difficoltà: ${requiredSuccesses})`;
  const outcomeTag = isCriticalSuccess
    ? 'Successo Critico!'
    : succeeded
      ? 'Riuscito!'
      : isCriticalFailure
        ? 'Fallimento Critico!'
        : 'Fallito';
  const prefix = input.contextLabel ? `[${input.contextLabel}] ` : '';
  const cursedNote = cursedPenalty > 0 ? ' [Maledizione -1 succ.]' : '';
  const summaryText = `${prefix}${pokemon.nickname} — ${formulaText}${cursedNote} → ${netSuccesses} succ. → ${outcomeTag}`;

  return {
    actorName: pokemon.nickname,
    actorKind: 'pokemon',
    attributeLabel: attrLabel,
    attributeValue: attrValue,
    skillLabel,
    skillValue,
    rankBonusDice: rankCfg.skillRollBonusDice,
    extraDice,
    dicePool,
    requiredSuccesses,
    painPenalty,
    confusionPenalty,
    cursedPenalty,
    bonusWillSuccess,
    diceRoll,
    netSuccesses,
    succeeded,
    isCriticalSuccess,
    isCriticalFailure,
    formulaText,
    summaryText,
  };
}

// ---------------------------------------------------------------------------
// Blocco 4 (alpha-1.1.S): Tiro Contrapposto (Sfidante A vs Sfidante B)
// ---------------------------------------------------------------------------

export interface OpposedContenderRoll {
  name: string;
  labelIt: string;
  dicePool: number;
  diceRoll: DiceRollResult;
  bonusSuccesses: number;
  penaltySuccesses: number;
  netSuccesses: number;
}

export interface OpposedSkillCheckResult {
  contenderA: OpposedContenderRoll;
  contenderB: OpposedContenderRoll;
  winner: 'A' | 'B' | 'tie';
  winnerName: string | null;
  netMargin: number;
  contextLabel?: string;
  summaryText: string;
}

function buildOpposedSummary(
  contenderA: OpposedContenderRoll,
  contenderB: OpposedContenderRoll,
  contextLabel?: string,
): OpposedSkillCheckResult {
  const diff = contenderA.netSuccesses - contenderB.netSuccesses;
  const winner: 'A' | 'B' | 'tie' = diff > 0 ? 'A' : diff < 0 ? 'B' : 'tie';
  const winnerName =
    winner === 'A'
      ? contenderA.name
      : winner === 'B'
        ? contenderB.name
        : null;
  const netMargin = Math.abs(diff);
  const prefix = contextLabel?.trim() ? `[${contextLabel.trim()}] ` : '';
  const descA = `${contenderA.name} (${contenderA.dicePool} d6 → ${contenderA.netSuccesses} succ.)`;
  const descB = `${contenderB.name} (${contenderB.dicePool} d6 → ${contenderB.netSuccesses} succ.)`;
  const outcomeIt =
    winner === 'tie'
      ? `Pareggio (${contenderA.netSuccesses} a ${contenderB.netSuccesses}, margine 0)`
      : `Vince ${winnerName} (+${netMargin} ${netMargin === 1 ? 'successo netto' : 'successi netti'})!`;

  return {
    contenderA,
    contenderB,
    winner,
    winnerName,
    netMargin,
    ...(contextLabel?.trim() ? { contextLabel: contextLabel.trim() } : {}),
    summaryText: `⚔️ ${prefix}Tiro Contrapposto: ${descA} vs ${descB} → ${outcomeIt}`,
  };
}

export function getSkillCheckPenaltySuccesses(
  result: Pick<
    SkillCheckResult,
    'painPenalty' | 'confusionPenalty' | 'cursedPenalty'
  >,
): number {
  return (
    result.painPenalty +
    result.confusionPenalty +
    (result.cursedPenalty ?? 0)
  );
}

export function skillCheckResultToOpposedContender(
  r: SkillCheckResult,
  nameOverride?: string,
): OpposedContenderRoll {
  return {
    name: nameOverride ?? r.actorName,
    labelIt:
      r.skillLabel !== 'Nessuna'
        ? `${r.attributeLabel} + ${r.skillLabel}`
        : r.attributeLabel,
    dicePool: r.dicePool,
    diceRoll: r.diceRoll,
    bonusSuccesses: r.bonusWillSuccess,
    penaltySuccesses: getSkillCheckPenaltySuccesses(r),
    netSuccesses: r.netSuccesses,
  };
}

export function compareSkillCheckResults(
  sideA: SkillCheckResult,
  sideB: SkillCheckResult,
  contextLabel?: string,
): OpposedSkillCheckResult {
  return buildOpposedSummary(
    skillCheckResultToOpposedContender(sideA),
    skillCheckResultToOpposedContender(sideB),
    contextLabel,
  );
}

export interface OpposedContenderInput {
  name: string;
  labelIt?: string;
  dicePool: number;
  bonusSuccesses?: number;
  penaltySuccesses?: number;
}

export function resolveOpposedSkillCheck(
  input: {
    sideA: OpposedContenderInput;
    sideB: OpposedContenderInput;
    contextLabel?: string;
  },
  rng: () => number = Math.random,
): OpposedSkillCheckResult {
  const rollSide = (side: OpposedContenderInput): OpposedContenderRoll => {
    const safePool = clampFiniteInt(side.dicePool, 0, 30, 0);
    const bonus = Math.max(0, Math.floor(finiteOr(side.bonusSuccesses, 0)));
    const penalty = Math.max(0, Math.floor(finiteOr(side.penaltySuccesses, 0)));
    const diceRoll = rollDicePool(safePool, rng);
    const netSuccesses = Math.max(0, diceRoll.successes + bonus - penalty);
    return {
      name: side.name.trim() || 'Sfidante',
      labelIt: side.labelIt?.trim() || `${safePool} d6`,
      dicePool: safePool,
      diceRoll,
      bonusSuccesses: bonus,
      penaltySuccesses: penalty,
      netSuccesses,
    };
  };

  const contenderA = rollSide(input.sideA);
  const contenderB = rollSide(input.sideB);
  return buildOpposedSummary(contenderA, contenderB, input.contextLabel);
}

// ---------------------------------------------------------------------------
// v3.0.0 Blocco 3.0-B: Pokédex, Medaglie/Fiocchi & Promozione Rango
// ---------------------------------------------------------------------------

export interface PokedexCompletionStats {
  seenCount: number;
  caughtCount: number;
  totalCount: number;
  seenPercent: number;
  caughtPercent: number;
}

export function getPokedexCompletionStats(
  tracker: Partial<PokedexTracker> | null | undefined,
  totalPokedexCount: number,
): PokedexCompletionStats {
  const norm = normalizePokedexTracker(tracker);
  const totalCount = Math.max(0, Math.floor(totalPokedexCount));
  const seenCount = norm.seenSpeciesIds.length;
  const caughtCount = norm.caughtSpeciesIds.length;
  const seenPercent =
    totalCount > 0 ? Math.min(100, Math.round((seenCount / totalCount) * 100)) : 0;
  const caughtPercent =
    totalCount > 0 ? Math.min(100, Math.round((caughtCount / totalCount) * 100)) : 0;
  return {
    seenCount,
    caughtCount,
    totalCount,
    seenPercent,
    caughtPercent,
  };
}

export interface TrainerRankPromotionEvaluation {
  canPromote: boolean;
  currentRank: RankId;
  nextRank: RankId | null;
  badgeCount: number;
  ribbonCount: number;
  caughtCount: number;
  seenCount?: number;
  reasonIt: string;
  metCriteria?: string[];
  masterDiscretionAllowed?: boolean;
}

interface RankPromotionThreshold {
  minBadges: number;
  minSeen: number;
  altMinCaught?: number;
}

const RANK_PROMOTION_THRESHOLDS: Partial<
  Record<RankId, RankPromotionThreshold>
> = {
  rookie: { minBadges: 0, minSeen: 0 },
  standard: { minBadges: 1, minSeen: 0, altMinCaught: 6 },
  advanced: { minBadges: 4, minSeen: 30 },
  expert: { minBadges: 8, minSeen: 50 },
  ace: { minBadges: 0, minSeen: 80 },
  master: { minBadges: 0, minSeen: 150 },
  champion: { minBadges: 0, minSeen: 0 },
};

export function evaluateTrainerRankPromotion(
  trainer: Trainer,
  team: readonly PokemonInstance[],
  pcBox: readonly PokemonInstance[] = [],
  options?: { masterOverride?: boolean },
): TrainerRankPromotionEvaluation {
  const safeTrainer = normalizeTrainer(trainer);
  const currentRank = safeTrainer.rank;
  const nextRank = getNextRank(currentRank);
  const badgeCount = Math.max(
    safeTrainer.badges ?? 0,
    safeTrainer.badgeList?.length ?? 0,
  );
  const ribbonCount = safeTrainer.ribbons?.length ?? 0;
  const syncedDex = syncPokedexFromRoster(safeTrainer.pokedex, team, pcBox);
  const caughtCount = syncedDex.caughtSpeciesIds.length;
  const seenCount = syncedDex.seenSpeciesIds.length;

  if (!nextRank) {
    return {
      canPromote: false,
      currentRank,
      nextRank: null,
      badgeCount,
      ribbonCount,
      caughtCount,
      seenCount,
      reasonIt: 'Hai già raggiunto il Rango massimo (Campione).',
      metCriteria: [],
      masterDiscretionAllowed: false,
    };
  }

  const req = RANK_PROMOTION_THRESHOLDS[nextRank] ?? {
    minBadges: 0,
    minSeen: 0,
  };
  const metCriteria: string[] = [];
  const missingCriteria: string[] = [];

  if (req.minBadges > 0) {
    if (badgeCount >= req.minBadges) {
      metCriteria.push(`${badgeCount}/${req.minBadges} Medaglie`);
    } else if ((req.altMinCaught ?? 0) > 0 && caughtCount >= (req.altMinCaught ?? 0)) {
      metCriteria.push(`${caughtCount}/${req.altMinCaught} catture Pokédex`);
    } else {
      missingCriteria.push(`${req.minBadges} Medaglie (hai ${badgeCount})`);
    }
  }
  if (req.minSeen > 0) {
    if (seenCount >= req.minSeen) {
      metCriteria.push(`${seenCount}/${req.minSeen} specie viste nel Pokédex`);
    } else {
      missingCriteria.push(
        `${req.minSeen} specie viste nel Pokédex (hai ${seenCount})`,
      );
    }
  }

  const hasApplicableCriteria = req.minBadges > 0 || req.minSeen > 0;
  const milestoneMet = !hasApplicableCriteria || missingCriteria.length === 0;
  const masterOverride = Boolean(options?.masterOverride);
  const nextLabel = findRankConfig(nextRank)?.nameIt ?? nextRank;
  const canPromote = milestoneMet || masterOverride;
  const reasonIt = milestoneMet
    ? `Traguardi suggeriti raggiunti per promuovere l'Allenatore a ${nextLabel} (${metCriteria.join(' · ') || 'requisiti soddisfatti'}).`
    : masterOverride
      ? `Promozione a ${nextLabel} autorizzata a discrezione del Master (${badgeCount} Medaglie, ${seenCount} viste, ${caughtCount} catture, ${ribbonCount} Fiocchi).`
      : `Per salire a ${nextLabel} completa tutti i traguardi suggeriti: ${missingCriteria.join(' e ')} (o approvazione del Master).`;

  return {
    canPromote,
    currentRank,
    nextRank,
    badgeCount,
    ribbonCount,
    caughtCount,
    seenCount,
    reasonIt,
    metCriteria,
    masterDiscretionAllowed: true,
  };
}


