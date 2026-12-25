import { rollDicePool, type DiceRollResult } from './dice';
import {
  MAX_AVATAR_DATA_URL_BYTES,
  sanitizeImageUrl,
} from '../utils/mapImage';
import {
  RANK_CONFIGS,
  calculateDerivedStats,
  getNextRank,
  getPainPenalization,
  type PainPenalizationInfo,
} from './ranks';
import type {
  AttributeOrTraitKey,
  DefenseRuleMode,
  PokedexTracker,
  PokemonInstance,
  PokemonSkillKey,
  PokemonSpecies,
  RankId,
  SocialAttributeKey,
  Trainer,
  TrainerAgeGroup,
  TrainerMilestone,
  TrainerSkillKey,
} from '../types';

export interface TrainerAgeConfig {
  id: TrainerAgeGroup;
  labelIt: string;
  attributeBonus: number;
  socialBonus: number;
}

export const TRAINER_AGE_CONFIGS: Record<TrainerAgeGroup, TrainerAgeConfig> = {
  child: {
    id: 'child',
    labelIt: 'Bambino (+0 Attr / +0 Soc)',
    attributeBonus: 0,
    socialBonus: 0,
  },
  teen: {
    id: 'teen',
    labelIt: 'Adolescente (+2 Attr / +2 Soc)',
    attributeBonus: 2,
    socialBonus: 2,
  },
  adult: {
    id: 'adult',
    labelIt: 'Adulto (+4 Attr / +4 Soc)',
    attributeBonus: 4,
    socialBonus: 4,
  },
  senior: {
    id: 'senior',
    labelIt: 'Anziano (+3 Attr / +6 Soc)',
    attributeBonus: 3,
    socialBonus: 6,
  },
};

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

export const TRAINER_SKILL_LABELS_IT: Record<TrainerSkillKey, string> = {
  brawl: 'Rissa',
  throw: 'Lancio',
  weapons: 'Armi',
  evasion: 'Evasione',
  alert: 'Allerta',
  athletic: 'Atletica',
  nature: 'Natura',
  stealth: 'Furtività',
  empathy: 'Empatia',
  etiquette: 'Etichetta',
  intimidate: 'Intimidire',
  perform: 'Esibire',
  crafts: 'Artigianato',
  lore: 'Storia',
  medicine: 'Medicina',
  science: 'Scienza',
};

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

export const DEFAULT_TRAINER_MILESTONES: TrainerMilestone[] = [
  { id: 'ms-friend', label: 'Stringi amicizia con un Pokémon', completed: true },
  { id: 'ms-first-catch', label: 'Cattura il tuo primo Pokémon selvatico', completed: false },
  { id: 'ms-first-badge', label: 'Vinci la tua prima Medaglia in Palestra', completed: false },
  { id: 'ms-dex-15', label: 'Registra 15 specie diverse sul Pokédex', completed: false },
];

const SOCIAL_KEYS: readonly SocialAttributeKey[] = [
  'tough',
  'cool',
  'beauty',
  'cute',
  'clever',
];

export function normalizeTrainer(raw: Partial<Trainer>): Trainer {
  const rawRank = raw.rank;
  const rank: RankId =
    typeof rawRank === 'string' && rawRank in RANK_CONFIGS
      ? (rawRank as RankId)
      : 'rookie';
  const rankCfg = RANK_CONFIGS[rank];
  const rawAge = raw.ageGroup;
  const ageGroup: TrainerAgeGroup =
    typeof rawAge === 'string' && rawAge in TRAINER_AGE_CONFIGS
      ? (rawAge as TrainerAgeGroup)
      : 'teen';
  const attrCap = 5 + rankCfg.attributeLimitBonus;
  const clampAttr = (val: unknown, fallback: number): number => {
    const num = typeof val === 'number' && Number.isFinite(val) ? val : fallback;
    return Math.min(attrCap, Math.max(1, num));
  };

  const vitality = clampAttr(raw.vitality, 2);
  const insight = clampAttr(raw.insight, 2);
  const maxHp = 4 + vitality + rankCfg.flatStatBonus;
  const maxWill = 3 + insight + rankCfg.flatStatBonus;

  const existingSkills = raw.skills ?? {};
  const throwVal =
    typeof existingSkills.throw === 'number' && Number.isFinite(existingSkills.throw)
      ? existingSkills.throw
      : (raw.throwSkill ?? 2);

  const socialAttributes: Record<SocialAttributeKey, number> = {
    tough: clampAttr(raw.socialAttributes?.tough, 1),
    cool: clampAttr(raw.socialAttributes?.cool, 1),
    beauty: clampAttr(raw.socialAttributes?.beauty, 1),
    cute: clampAttr(raw.socialAttributes?.cute, 1),
    clever: clampAttr(raw.socialAttributes?.clever, 1),
  };

  const skills: Partial<Record<TrainerSkillKey, number>> = {
    ...existingSkills,
    throw: Math.min(5, Math.max(0, throwVal)),
  };

  const badgeList = raw.badgeList ?? [];
  const badges = Math.max(raw.badges ?? 0, badgeList.length);

  return {
    name: raw.name ?? 'Alex',
    ageGroup,
    rank,
    nature: raw.nature ?? 'Audace',
    concept: raw.concept ?? 'Allenatore Esploratore',
    strength: clampAttr(raw.strength, 2),
    dexterity: clampAttr(raw.dexterity, 2),
    vitality,
    insight,
    throwSkill: skills.throw ?? 0,
    money: Math.max(0, raw.money ?? 2000),
    badges,
    socialAttributes,
    skills,
    extraSkills: raw.extraSkills ?? [],
    currentHp:
      typeof raw.currentHp === 'number'
        ? Math.min(maxHp, Math.max(0, raw.currentHp))
        : maxHp,
    currentWill:
      typeof raw.currentWill === 'number'
        ? Math.min(maxWill, Math.max(0, raw.currentWill))
        : maxWill,
    statuses: raw.statuses ?? [],
    milestones: raw.milestones ?? DEFAULT_TRAINER_MILESTONES.map((m) => ({ ...m })),
    badgeList,
    inventory:
      raw.inventory !== undefined
        ? { ...raw.inventory }
        : {
            'poke-ball': 5,
            pozione: 2,
            antidoto: 1,
            antiparalisi: 1,
            'cibo-pokemon': 2,
          },
    megaCharges:
      typeof raw.megaCharges === 'number'
        ? Math.min(10, Math.max(0, raw.megaCharges))
        : 10,
    ...(raw.pcBox !== undefined ? { pcBox: raw.pcBox } : {}),
    ...(raw.pokedex !== undefined ? { pokedex: normalizePokedexTracker(raw.pokedex) } : {}),
    ...(raw.eggs !== undefined ? { eggs: [...raw.eggs] } : {}),
    ...(raw.ribbons !== undefined ? { ribbons: [...raw.ribbons] } : {}),
    ...(() => {
      const sanitizedAvatarUrl = sanitizeImageUrl(raw.avatarUrl, {
        allowExternalHttps: false,
        maxDataUrlBytes: MAX_AVATAR_DATA_URL_BYTES,
      });
      return sanitizedAvatarUrl ? { avatarUrl: sanitizedAvatarUrl } : {};
    })(),
  };
}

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
  const rankCfg = RANK_CONFIGS[trainer.rank];
  const ageCfg = TRAINER_AGE_CONFIGS[trainer.ageGroup];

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

  const evasionPool =
    effDex + (trainer.skills?.evasion ?? 0) + rankCfg.skillRollBonusDice;
  const baseInitiative =
    effDex + (trainer.skills?.alert ?? 0) + rankCfg.flatStatBonus;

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
    (sum, v) => sum + (v ?? 0),
    0,
  );
  const extraSkillSpent = (trainer.extraSkills ?? []).reduce(
    (sum, s) => sum + Math.max(0, s.value),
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
  const rankCfg = RANK_CONFIGS[trainer.rank];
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
      skillValue = found.value;
    }
  } else if (input.skill && input.skill !== 'none') {
    skillLabel = TRAINER_SKILL_LABELS_IT[input.skill];
    skillValue = trainer.skills?.[input.skill] ?? 0;
  }

  const extraDice = input.extraDice ?? 0;
  const dicePool = Math.max(
    0,
    attrValue + skillValue + rankCfg.skillRollBonusDice + extraDice,
  );
  const requiredSuccesses = Math.max(1, Math.min(10, input.requiredSuccesses ?? 1));
  const painPenalty =
    input.attribute === 'vitality' ||
    input.attribute === 'will' ||
    input.ignorePainWithWill === true
      ? 0
      : Math.max(
          0,
          derived.pain.penalty -
            Math.max(
              0,
              Math.min(
                3,
                Math.floor(
                  Number.isFinite(input.ignoredPainSuccesses)
                    ? (input.ignoredPainSuccesses as number)
                    : 0,
                ),
              ),
            ),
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
  const rankCfg = RANK_CONFIGS[pokemon.rank] ?? RANK_CONFIGS.rookie;
  const derived = calculateDerivedStats(pokemon, species, defenseMode);

  let attrValue = 1;
  if (input.attribute === 'will') {
    attrValue = derived.maxWill;
  } else if (input.attribute === 'dexterity') {
    attrValue = derived.effectiveDexterity;
  } else if (
    input.attribute === 'strength' ||
    input.attribute === 'vitality' ||
    input.attribute === 'special' ||
    input.attribute === 'insight'
  ) {
    attrValue = pokemon.attributes?.[input.attribute] ?? 1;
  } else {
    attrValue = pokemon.socialAttributes?.[input.attribute] ?? 1;
  }

  const skillLabel =
    input.skill && input.skill !== 'none'
      ? POKEMON_SKILL_LABELS_IT[input.skill]
      : 'Nessuna';
  const skillValue =
    input.skill && input.skill !== 'none' ? (pokemon.skills?.[input.skill] ?? 0) : 0;

  const extraDice = input.extraDice ?? 0;
  const dicePool = Math.max(
    0,
    attrValue + skillValue + rankCfg.skillRollBonusDice + extraDice,
  );
  const requiredSuccesses = Math.max(1, Math.min(10, input.requiredSuccesses ?? 1));
  const painPenalty =
    input.attribute === 'vitality' ||
    input.attribute === 'will' ||
    input.ignorePainWithWill === true
      ? 0
      : Math.max(
          0,
          derived.pain.penalty -
            Math.max(
              0,
              Math.min(
                3,
                Math.floor(
                  Number.isFinite(input.ignoredPainSuccesses)
                    ? (input.ignoredPainSuccesses as number)
                    : 0,
                ),
              ),
            ),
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

export function compareSkillCheckResults(
  sideA: SkillCheckResult,
  sideB: SkillCheckResult,
  contextLabel?: string,
): OpposedSkillCheckResult {
  const toContender = (r: SkillCheckResult): OpposedContenderRoll => ({
    name: r.actorName,
    labelIt:
      r.skillLabel !== 'Nessuna'
        ? `${r.attributeLabel} + ${r.skillLabel}`
        : r.attributeLabel,
    dicePool: r.dicePool,
    diceRoll: r.diceRoll,
    bonusSuccesses: r.bonusWillSuccess,
    penaltySuccesses: r.painPenalty + r.confusionPenalty,
    netSuccesses: r.netSuccesses,
  });

  return buildOpposedSummary(
    toContender(sideA),
    toContender(sideB),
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
    const safePool = Math.max(0, Math.min(30, Math.floor(side.dicePool)));
    const bonus = Math.max(0, Math.floor(side.bonusSuccesses ?? 0));
    const penalty = Math.max(0, Math.floor(side.penaltySuccesses ?? 0));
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

function dedupeSpeciesIds(ids: readonly string[] | undefined): string[] {
  if (!ids || ids.length === 0) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of ids) {
    const clean = raw?.trim();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
  }
  return out;
}

export function normalizePokedexTracker(
  tracker?: Partial<PokedexTracker> | null,
): PokedexTracker {
  const caughtSpeciesIds = dedupeSpeciesIds(tracker?.caughtSpeciesIds);
  const seenSpeciesIds = dedupeSpeciesIds([
    ...(tracker?.seenSpeciesIds ?? []),
    ...caughtSpeciesIds,
  ]);
  return {
    seenSpeciesIds,
    caughtSpeciesIds,
  };
}

export function markSpeciesSeen(
  tracker: Partial<PokedexTracker> | null | undefined,
  speciesIds: string | readonly string[],
): PokedexTracker {
  const current = normalizePokedexTracker(tracker);
  const list = Array.isArray(speciesIds) ? speciesIds : [speciesIds];
  return {
    seenSpeciesIds: dedupeSpeciesIds([...current.seenSpeciesIds, ...list]),
    caughtSpeciesIds: [...current.caughtSpeciesIds],
  };
}

export function markSpeciesCaught(
  tracker: Partial<PokedexTracker> | null | undefined,
  speciesIds: string | readonly string[],
): PokedexTracker {
  const current = normalizePokedexTracker(tracker);
  const list = Array.isArray(speciesIds) ? speciesIds : [speciesIds];
  const caughtSpeciesIds = dedupeSpeciesIds([...current.caughtSpeciesIds, ...list]);
  const seenSpeciesIds = dedupeSpeciesIds([
    ...current.seenSpeciesIds,
    ...caughtSpeciesIds,
  ]);
  return {
    seenSpeciesIds,
    caughtSpeciesIds,
  };
}

export function syncPokedexFromRoster(
  tracker: Partial<PokedexTracker> | null | undefined,
  team: readonly PokemonInstance[],
  pcBox: readonly PokemonInstance[] = [],
): PokedexTracker {
  const speciesIds = [...team, ...pcBox].map((p) => p.speciesId).filter(Boolean);
  return markSpeciesCaught(tracker, speciesIds);
}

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

export function awardTrainerBadge(
  trainerInput: Trainer,
  badgeName: string,
): { trainer: Trainer; added: boolean; totalBadges: number } {
  const clean = badgeName.trim();
  const existingList = trainerInput.badgeList ?? [];
  const exists = existingList.some(
    (b) => b.name.trim().toLowerCase() === clean.toLowerCase(),
  );
  if (!clean || exists) {
    const totalBadges = Math.max(trainerInput.badges ?? 0, existingList.length);
    return {
      trainer: trainerInput,
      added: false,
      totalBadges,
    };
  }
  const nextList = [
    ...existingList,
    {
      id: `badge-${clean.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      name: clean,
    },
  ];
  const totalBadges = Math.max((trainerInput.badges ?? 0) + 1, nextList.length);
  return {
    trainer: {
      ...trainerInput,
      badgeList: nextList,
      badges: totalBadges,
    },
    added: true,
    totalBadges,
  };
}

export function awardTrainerRibbon(
  trainerInput: Trainer,
  ribbonName: string,
): { trainer: Trainer; added: boolean; totalRibbons: number } {
  const clean = ribbonName.trim();
  const existing = trainerInput.ribbons ?? [];
  const exists = existing.some(
    (r) => r.trim().toLowerCase() === clean.toLowerCase(),
  );
  if (!clean || exists) {
    return {
      trainer: trainerInput,
      added: false,
      totalRibbons: existing.length,
    };
  }
  const nextRibbons = [...existing, clean];
  return {
    trainer: {
      ...trainerInput,
      ribbons: nextRibbons,
    },
    added: true,
    totalRibbons: nextRibbons.length,
  };
}

export interface TrainerRankPromotionEvaluation {
  canPromote: boolean;
  currentRank: RankId;
  nextRank: RankId | null;
  badgeCount: number;
  ribbonCount: number;
  caughtCount: number;
  reasonIt: string;
  metCriteria?: string[];
  masterDiscretionAllowed?: boolean;
}

const RANK_PROMOTION_THRESHOLDS: Partial<
  Record<RankId, { minBadges: number; minCaught: number; minRibbons?: number }>
> = {
  rookie: { minBadges: 0, minCaught: 3 },
  standard: { minBadges: 1, minCaught: 6 },
  advanced: { minBadges: 3, minCaught: 10 },
  expert: { minBadges: 5, minCaught: 15 },
  ace: { minBadges: 7, minCaught: 20 },
  master: { minBadges: 8, minCaught: 30 },
  champion: { minBadges: 8, minCaught: 45, minRibbons: 1 },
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

  if (!nextRank) {
    return {
      canPromote: false,
      currentRank,
      nextRank: null,
      badgeCount,
      ribbonCount,
      caughtCount,
      reasonIt: 'Hai già raggiunto il Rango massimo (Campione).',
      metCriteria: [],
      masterDiscretionAllowed: false,
    };
  }

  const req = RANK_PROMOTION_THRESHOLDS[nextRank] ?? { minBadges: 0, minCaught: 0 };
  const metCriteria: string[] = [];
  const suggestions: string[] = [];

  if (req.minBadges > 0) {
    if (badgeCount >= req.minBadges) {
      metCriteria.push(`${badgeCount}/${req.minBadges} Medaglie`);
    } else {
      suggestions.push(`${req.minBadges} Medaglie (hai ${badgeCount})`);
    }
  }
  if (req.minCaught > 0) {
    if (caughtCount >= req.minCaught) {
      metCriteria.push(`${caughtCount}/${req.minCaught} catture Pokédex`);
    } else {
      suggestions.push(`${req.minCaught} catture Pokédex (hai ${caughtCount})`);
    }
  }
  if ((req.minRibbons ?? 0) > 0) {
    const minRibbons = req.minRibbons ?? 0;
    if (ribbonCount >= minRibbons) {
      metCriteria.push(`${ribbonCount}/${minRibbons} Fiocchi`);
    } else {
      suggestions.push(`${minRibbons} Fiocchi (hai ${ribbonCount})`);
    }
  }

  const hasApplicableCriteria =
    req.minBadges > 0 || req.minCaught > 0 || (req.minRibbons ?? 0) > 0;
  const milestoneMet = !hasApplicableCriteria || metCriteria.length > 0;
  const masterOverride = Boolean(options?.masterOverride);
  const nextLabel = RANK_CONFIGS[nextRank]?.nameIt ?? nextRank;
  const canPromote = milestoneMet || masterOverride;
  const reasonIt = milestoneMet
    ? `Traguardo suggerito raggiunto per promuovere l'Allenatore a ${nextLabel} (${metCriteria.join(' · ') || 'requisiti soddisfatti'}).`
    : masterOverride
      ? `Promozione a ${nextLabel} autorizzata a discrezione del Master (${badgeCount} Medaglie, ${caughtCount} catture, ${ribbonCount} Fiocchi).`
      : `Per salire a ${nextLabel} raggiungi almeno uno dei traguardi suggeriti: ${suggestions.join(' oppure ')} (o approvazione del Master).`;

  return {
    canPromote,
    currentRank,
    nextRank,
    badgeCount,
    ribbonCount,
    caughtCount,
    reasonIt,
    metCriteria,
    masterDiscretionAllowed: true,
  };
}


