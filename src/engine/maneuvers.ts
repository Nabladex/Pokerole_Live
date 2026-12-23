import { checkStatusImmunityByAbility } from './abilities';
import { rollChanceDice, rollDicePool, type DiceRollResult } from './dice';
import { RANK_CONFIGS, calculateDerivedStats } from './ranks';
import { calculateTrainerDerivedStats, normalizeTrainer } from './trainer';
import type {
  CoverLevel,
  DefenseRuleMode,
  EnvChallengeId,
  PhysicalAttributeKey,
  PokemonInstance,
  PokemonSkillKey,
  PokemonSpecies,
  RankId,
  StatusAilmentId,
  Trainer,
  TrainerSkillKey,
} from '../types';

// ---------------------------------------------------------------------------
// Riparo / Cover (Corebook 3.0 ITA p. 76)
// ---------------------------------------------------------------------------

export interface CoverConfig {
  id: CoverLevel;
  labelIt: string;
  defenseBonus: number;
  blocksAll: boolean;
  descriptionIt: string;
}

export const COVER_CONFIGS: Record<CoverLevel, CoverConfig> = {
  none: {
    id: 'none',
    labelIt: 'Nessun Riparo',
    defenseBonus: 0,
    blocksAll: false,
    descriptionIt: 'Esposizione completa senza ostacoli.',
  },
  quarter: {
    id: 'quarter',
    labelIt: 'Riparo 1/4 (+1 Dif)',
    defenseBonus: 1,
    blocksAll: false,
    descriptionIt: 'Piccolo ostacolo: +1 Difesa e Difesa Speciale.',
  },
  half: {
    id: 'half',
    labelIt: 'Riparo 1/2 (+2 Dif)',
    defenseBonus: 2,
    blocksAll: false,
    descriptionIt: 'Copertura media (muretto/roccia): +2 Difesa e Difesa Speciale.',
  },
  threeQuarters: {
    id: 'threeQuarters',
    labelIt: 'Riparo 3/4 (+3 Dif)',
    defenseBonus: 3,
    blocksAll: false,
    descriptionIt: 'Copertura ampia: +3 Difesa e Difesa Speciale.',
  },
  full: {
    id: 'full',
    labelIt: 'Riparo Completo (Blocco)',
    defenseBonus: 0,
    blocksAll: true,
    descriptionIt: 'Blocca tutti i danni ed effetti finché il riparo non viene distrutto o aggirato.',
  },
};

// ---------------------------------------------------------------------------
// Sfide Ambientali (Corebook 3.0 ITA p. 95)
// ---------------------------------------------------------------------------

export interface EnvChallengeConfig {
  id: EnvChallengeId;
  labelIt: string;
  effectIt: string;
  endOfRoundStatus?: StatusAilmentId;
  endOfRoundChanceDice?: number;
}

export const ENV_CHALLENGE_CONFIGS: Record<EnvChallengeId, EnvChallengeConfig> = {
  none: {
    id: 'none',
    labelIt: 'Nessuna Sfida Ambientale',
    effectIt: 'Campo standard senza pericoli ambientali.',
  },
  'enchanted-flowers': {
    id: 'enchanted-flowers',
    labelIt: 'Fiori Incantati',
    effectIt: 'Polline magico: a fine round 2 Dadi Opp. di Sonno (immuni Erba).',
    endOfRoundStatus: 'sleep',
    endOfRoundChanceDice: 2,
  },
  sewer: {
    id: 'sewer',
    labelIt: 'Fogne / Acque Tossiche',
    effectIt: 'Miasmi tossici: a fine round 2 Dadi Opp. di Veleno (immuni Veleno/Acciaio).',
    endOfRoundStatus: 'poison',
    endOfRoundChanceDice: 2,
  },
  'dense-jungle': {
    id: 'dense-jungle',
    labelIt: 'Giungla Fitta',
    effectIt: 'Fogliame fitto: −1 successo alle mosse a distanza (Ranged), +1 dado a Furtività.',
  },
  'elevated-platforms': {
    id: 'elevated-platforms',
    labelIt: 'Piattaforme Elevate',
    effectIt: 'Posizione sopraelevata: +1 dado Danno alle mosse a distanza.',
  },
  sprinklers: {
    id: 'sprinklers',
    labelIt: 'Irrigatori / Pioggia Artificiale',
    effectIt: 'Acqua continua: +1 dado Acqua/Elettro, −1 dado Fuoco.',
  },
};

export function rollEnvChallengeEndOfRound(
  pokemon: PokemonInstance,
  species: PokemonSpecies,
  envChallenge: EnvChallengeId,
  rng: () => number = Math.random,
): {
  triggered: boolean;
  statusToApply: StatusAilmentId | null;
  summaryIt: string | null;
} {
  if (pokemon.currentHp <= 0) {
    return { triggered: false, statusToApply: null, summaryIt: null };
  }
  const cfg = ENV_CHALLENGE_CONFIGS[envChallenge];
  if (!cfg || !cfg.endOfRoundStatus || !cfg.endOfRoundChanceDice) {
    return { triggered: false, statusToApply: null, summaryIt: null };
  }
  const targetStatus = cfg.endOfRoundStatus;
  const existingStatuses = pokemon.statuses ?? [];
  const alreadyHasStatus = existingStatuses.some(
    (s) =>
      s.id === targetStatus ||
      (targetStatus === 'poison' && s.id === 'badlyPoisoned'),
  );
  if (alreadyHasStatus) {
    return { triggered: false, statusToApply: null, summaryIt: null };
  }
  if (
    envChallenge === 'enchanted-flowers' &&
    species.types.includes('Grass')
  ) {
    return { triggered: false, statusToApply: null, summaryIt: null };
  }
  if (
    envChallenge === 'sewer' &&
    (species.types.includes('Poison') || species.types.includes('Steel'))
  ) {
    return { triggered: false, statusToApply: null, summaryIt: null };
  }
  if (checkStatusImmunityByAbility(pokemon, targetStatus).immune) {
    return { triggered: false, statusToApply: null, summaryIt: null };
  }
  const roll = rollChanceDice(cfg.endOfRoundChanceDice, rng);
  if (!roll.triggered) {
    return { triggered: false, statusToApply: null, summaryIt: null };
  }
  return {
    triggered: true,
    statusToApply: targetStatus,
    summaryIt: `🌿 ${cfg.labelIt}: ${pokemon.nickname} subisce ${targetStatus === 'sleep' ? 'Sonno' : 'Veleno'} (Dadi Opp.: ${roll.dice.join(', ')})!`,
  };
}

// ---------------------------------------------------------------------------
// Manovre Neutrali (Corebook 3.0 ITA pp. 76, 544-545)
// ---------------------------------------------------------------------------

export type NeutralManeuverId =
  | 'grapple'
  | 'disarm'
  | 'shove'
  | 'body-shield'
  | 'stabilize'
  | 'help';

export interface NeutralManeuverConfig {
  id: NeutralManeuverId;
  nameIt: string;
  attribute: PhysicalAttributeKey;
  skill: PokemonSkillKey;
  trainerSkill: TrainerSkillKey;
  requiredSuccesses: number;
  effectIt: string;
}

export const NEUTRAL_MANEUVERS: Record<NeutralManeuverId, NeutralManeuverConfig> = {
  grapple: {
    id: 'grapple',
    nameIt: 'Afferrare (Lotta)',
    attribute: 'strength',
    skill: 'brawl',
    trainerSkill: 'brawl',
    requiredSuccesses: 2,
    effectIt: 'Blocca il bersaglio sul posto (non può fuggire né schivare finché non si libera).',
  },
  disarm: {
    id: 'disarm',
    nameIt: 'Disarmare',
    attribute: 'dexterity',
    skill: 'brawl',
    trainerSkill: 'brawl',
    requiredSuccesses: 2,
    effectIt: 'Fa cadere lo Strumento Tenuto o l’arma del bersaglio.',
  },
  shove: {
    id: 'shove',
    nameIt: 'Spingere / Atterrare',
    attribute: 'strength',
    skill: 'athletic',
    trainerSkill: 'athletic',
    requiredSuccesses: 2,
    effectIt: 'Allontana il bersaglio o lo fa cadere prono (−1 dado alla prossima azione).',
  },
  'body-shield': {
    id: 'body-shield',
    nameIt: 'Fai da Scudo',
    attribute: 'vitality',
    skill: 'athletic',
    trainerSkill: 'athletic',
    requiredSuccesses: 1,
    effectIt: 'Ti interponi tra un attacco e un alleato, assorbendo i danni al suo posto.',
  },
  stabilize: {
    id: 'stabilize',
    nameIt: 'Stabilizzare Alleato',
    attribute: 'insight',
    skill: 'nature',
    trainerSkill: 'medicine',
    requiredSuccesses: 2,
    effectIt: 'Ferma danni letali o stabilizza un alleato a 0 PS in pericolo di vita.',
  },
  help: {
    id: 'help',
    nameIt: 'Aiuto / Assistenza',
    attribute: 'insight',
    skill: 'alert',
    trainerSkill: 'alert',
    requiredSuccesses: 1,
    effectIt: 'Concede +2 dadi al prossimo tiro di un alleato in questo Round.',
  },
};

export interface ManeuverRollResult {
  maneuver: NeutralManeuverConfig;
  actorName: string;
  dicePool: number;
  diceRoll: DiceRollResult;
  netSuccesses: number;
  succeeded: boolean;
  summaryText: string;
}

export function rollPokemonManeuver(
  pokemon: PokemonInstance,
  species: PokemonSpecies,
  maneuverId: NeutralManeuverId,
  defenseMode: DefenseRuleMode,
  rng: () => number = Math.random,
): ManeuverRollResult {
  const maneuver = NEUTRAL_MANEUVERS[maneuverId];
  const derived = calculateDerivedStats(pokemon, species, defenseMode);
  const rankCfg = RANK_CONFIGS[pokemon.rank] ?? RANK_CONFIGS.rookie;
  const attrVal =
    maneuver.attribute === 'dexterity'
      ? derived.effectiveDexterity
      : (pokemon.attributes?.[maneuver.attribute] ?? 1);
  const skillVal = pokemon.skills?.[maneuver.skill] ?? 0;
  const dicePool = Math.max(0, attrVal + skillVal + rankCfg.skillRollBonusDice);
  const diceRoll = rollDicePool(dicePool, rng);
  const painPenalty =
    maneuver.attribute === 'vitality' ? 0 : derived.pain.penalty;
  const confusionPenalty = (pokemon.statuses ?? []).some(
    (s) => s.id === 'confusion',
  )
    ? rankCfg.tier <= 3
      ? 1
      : rankCfg.tier <= 6
        ? 2
        : 3
    : 0;
  const netSuccesses = Math.max(
    0,
    diceRoll.successes - painPenalty - confusionPenalty,
  );
  const succeeded = netSuccesses >= maneuver.requiredSuccesses;

  return {
    maneuver,
    actorName: pokemon.nickname,
    dicePool,
    diceRoll,
    netSuccesses,
    succeeded,
    summaryText: `🤸 ${pokemon.nickname} usa ${maneuver.nameIt} (${dicePool} d6 → ${netSuccesses} succ. netti / richiesti ${maneuver.requiredSuccesses}): ${
      succeeded ? `RIUSCITA! ${maneuver.effectIt}` : 'Fallita.'
    }`,
  };
}

export function rollTrainerManeuver(
  trainerInput: Trainer,
  maneuverId: NeutralManeuverId,
  rng: () => number = Math.random,
): ManeuverRollResult {
  const trainer = normalizeTrainer(trainerInput);
  const derived = calculateTrainerDerivedStats(trainer);
  const maneuver = NEUTRAL_MANEUVERS[maneuverId];
  const skillKey = maneuver.trainerSkill;
  const isParalyzed = (trainer.statuses ?? []).some((s) => s.id === 'paralysis');
  const effDex = isParalyzed
    ? Math.max(0, trainer.dexterity - 2)
    : trainer.dexterity;
  const attrMap: Record<PhysicalAttributeKey, number> = {
    strength: trainer.strength,
    dexterity: effDex,
    vitality: trainer.vitality,
    special: trainer.insight,
    insight: trainer.insight,
  };
  const attrVal = attrMap[maneuver.attribute] ?? 2;
  const skillVal = trainer.skills?.[skillKey] ?? 0;
  const rankCfg = RANK_CONFIGS[trainer.rank] ?? RANK_CONFIGS.rookie;
  const dicePool = Math.max(0, attrVal + skillVal + rankCfg.skillRollBonusDice);
  const diceRoll = rollDicePool(dicePool, rng);
  const painPenalty =
    maneuver.attribute === 'vitality' ? 0 : derived.pain.penalty;
  const confusionPenalty = (trainer.statuses ?? []).some(
    (s) => s.id === 'confusion',
  )
    ? rankCfg.tier <= 3
      ? 1
      : rankCfg.tier <= 6
        ? 2
        : 3
    : 0;
  const netSuccesses = Math.max(
    0,
    diceRoll.successes - painPenalty - confusionPenalty,
  );
  const succeeded = netSuccesses >= maneuver.requiredSuccesses;

  return {
    maneuver,
    actorName: trainer.name || 'Allenatore',
    dicePool,
    diceRoll,
    netSuccesses,
    succeeded,
    summaryText: `🧑 ${trainer.name || 'Allenatore'} usa ${maneuver.nameIt} (${dicePool} d6 → ${netSuccesses} succ. / richiesti ${maneuver.requiredSuccesses}): ${
      succeeded ? `RIUSCITA! ${maneuver.effectIt}` : 'Fallita.'
    }`,
  };
}

// ---------------------------------------------------------------------------
// Disobbedienza (Corebook 3.0 ITA pp. 28-29, 109-110)
// ---------------------------------------------------------------------------

export type DisobedienceLevel = 'none' | 'low' | 'high';

export interface DisobedienceStatus {
  required: boolean;
  level: DisobedienceLevel;
  actsIndependently: boolean;
  trainingTpMultiplier: number;
  reasonIt: string;
  difficulty: number;
}

export function getDisobedienceStatus(
  pokemon: PokemonInstance,
  trainerRank: RankId,
): DisobedienceStatus {
  const pokemonTier = (RANK_CONFIGS[pokemon.rank] ?? RANK_CONFIGS.rookie).tier;
  const trainerTier = (RANK_CONFIGS[trainerRank] ?? RANK_CONFIGS.rookie).tier;
  const rankDiff = pokemonTier - trainerTier;

  if (rankDiff <= 0) {
    return {
      required: false,
      level: 'none',
      actsIndependently: false,
      trainingTpMultiplier: 1,
      reasonIt: 'Il Pokémon obbedisce normalmente.',
      difficulty: 0,
    };
  }

  if (rankDiff === 1) {
    return {
      required: true,
      level: 'low',
      actsIndependently: false,
      trainingTpMultiplier: 0.5,
      reasonIt:
        'Bassa Disobbedienza (+1 Rango rispetto all’Allenatore): tira sola Lealtà (Difficoltà 3) in lotta; guadagna metà PA in allenamento.',
      difficulty: 3,
    };
  }

  return {
    required: true,
    level: 'high',
    actsIndependently: true,
    trainingTpMultiplier: 0,
    reasonIt: `Alta Disobbedienza (+${rankDiff} Ranghi rispetto all’Allenatore): agisce di testa propria in lotta e guadagna 0 PA in allenamento.`,
    difficulty: 0,
  };
}

export function rollDisobedienceCheck(
  trainerInput: Trainer,
  pokemon: PokemonInstance,
  rng: () => number = Math.random,
): {
  status: DisobedienceStatus;
  dicePool: number;
  diceRoll: DiceRollResult;
  obeys: boolean;
  summaryText: string;
} {
  const trainer = normalizeTrainer(trainerInput);
  const status = getDisobedienceStatus(pokemon, trainer.rank);

  if (!status.required || status.level === 'none') {
    const emptyRoll: DiceRollResult = { dice: [], successes: 0, diceCount: 0 };
    return {
      status,
      dicePool: 0,
      diceRoll: emptyRoll,
      obeys: true,
      summaryText: `${pokemon.nickname} obbedisce normalmente (nessun tiro richiesto).`,
    };
  }

  if (status.level === 'high' || status.actsIndependently) {
    const emptyRoll: DiceRollResult = { dice: [], successes: 0, diceCount: 0 };
    return {
      status,
      dicePool: 0,
      diceRoll: emptyRoll,
      obeys: false,
      summaryText: `⚠️ Alta Disobbedienza per ${pokemon.nickname}: agisce completamente di testa propria e ignora gli ordini!`,
    };
  }

  const loyaltyPool = Math.max(
    0,
    Number.isFinite(pokemon.loyalty) ? Math.floor(pokemon.loyalty) : 0,
  );
  const diceRoll = rollDicePool(loyaltyPool, rng);
  const obeys = diceRoll.successes >= status.difficulty;

  return {
    status,
    dicePool: loyaltyPool,
    diceRoll,
    obeys,
    summaryText: `⚠️ Bassa Disobbedienza per ${pokemon.nickname} (${loyaltyPool} d6 Lealtà vs diff. ${status.difficulty} → ${diceRoll.successes} succ.): ${
      obeys
        ? 'OBBEDISCE ed esegue il comando!'
        : 'DISOBBEDISCE! Ignora l’ordine, oziando o scegliendo un’altra azione.'
    }`,
  };
}
