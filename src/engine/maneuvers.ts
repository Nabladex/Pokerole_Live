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
  attribute: PhysicalAttributeKey | 'will';
  skill: PokemonSkillKey | null;
  trainerSkill: TrainerSkillKey | null;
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
    requiredSuccesses: 1,
    effectIt:
      'Tiro Contrapposto (Forza + Atletica o Rissa; il bersaglio resiste con Forza o Destrezza). Blocca il bersaglio sul posto (non può fuggire né schivare finché non si libera).',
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
    nameIt: 'Difendi un Alleato',
    attribute: 'will',
    skill: null,
    trainerSkill: null,
    requiredSuccesses: 1,
    effectIt:
      'Tira Volontà (senza Abilità; per i Pokémon richiede normalmente Lealtà > 2). Ti interponi tra un attacco e un alleato, assorbendo i danni al suo posto.',
  },
  stabilize: {
    id: 'stabilize',
    nameIt: 'Stabilizzare un Alleato',
    attribute: 'insight',
    skill: null,
    trainerSkill: 'medicine',
    requiredSuccesses: 1,
    effectIt:
      'Acume + Medicina (−1 successo per ogni Danno Letale del bersaglio). Ferma danni letali o stabilizza un alleato a 0 PS in pericolo di vita.',
  },
  help: {
    id: 'help',
    nameIt: 'Aiutare un Altro',
    attribute: 'insight',
    skill: 'alert',
    trainerSkill: 'alert',
    requiredSuccesses: 1,
    effectIt:
      'Tira Dadi Opportunità pari alla riserva dell’azione dell’alleato: ogni 6 ottenuto concede +1 dado bonus all’alleato (fino a +6 dadi).',
  },
};

export interface ManeuverRollOptions {
  actionNumber?: number;
  grappleSkill?: 'athletic' | 'brawl';
  targetLethalDamage?: number;
  helpDicePool?: number;
}

export interface ManeuverRollResult {
  maneuver: NeutralManeuverConfig;
  actorName: string;
  dicePool: number;
  diceRoll: DiceRollResult;
  netSuccesses: number;
  requiredSuccesses: number;
  actionNumber: number;
  succeeded: boolean;
  bonusDiceGranted?: number;
  isChanceRoll?: boolean;
  warningIt?: string;
  summaryText: string;
}

export function rollPokemonManeuver(
  pokemon: PokemonInstance,
  species: PokemonSpecies,
  maneuverId: NeutralManeuverId,
  defenseMode: DefenseRuleMode,
  rng: () => number = Math.random,
  options?: ManeuverRollOptions,
): ManeuverRollResult {
  const maneuver = NEUTRAL_MANEUVERS[maneuverId];
  const derived = calculateDerivedStats(pokemon, species, defenseMode);
  const rankCfg = RANK_CONFIGS[pokemon.rank] ?? RANK_CONFIGS.rookie;
  const safeActionNumber = Math.max(1, Math.floor(options?.actionNumber ?? 1));
  const effectiveRequiredSuccesses = Math.min(
    5,
    maneuver.requiredSuccesses + Math.max(0, safeActionNumber - 1),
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

  if (maneuverId === 'help') {
    const fallbackPool = Math.max(
      1,
      (pokemon.attributes?.insight ?? 1) +
        (pokemon.skills?.alert ?? 0) +
        rankCfg.skillRollBonusDice,
    );
    const dicePool =
      options?.helpDicePool !== undefined
        ? Math.max(0, Math.floor(options.helpDicePool))
        : fallbackPool;
    const chanceRoll = rollChanceDice(dicePool, rng);
    const sixes = chanceRoll.dice.filter((d) => d === 6).length;
    const diceRoll: DiceRollResult = {
      dice: chanceRoll.dice,
      successes: sixes,
      diceCount: dicePool,
    };
    const netSuccesses = sixes;
    const succeeded = netSuccesses >= effectiveRequiredSuccesses;
    const bonusDiceGranted = succeeded ? Math.min(6, sixes) : 0;

    return {
      maneuver,
      actorName: pokemon.nickname,
      dicePool,
      diceRoll,
      netSuccesses,
      requiredSuccesses: effectiveRequiredSuccesses,
      actionNumber: safeActionNumber,
      succeeded,
      bonusDiceGranted,
      isChanceRoll: true,
      summaryText: `🤸 ${pokemon.nickname} usa ${maneuver.nameIt} (${dicePool} Dadi Opp. → ${sixes} × "6" / richiesti ${effectiveRequiredSuccesses}): ${
        succeeded
          ? `RIUSCITA! Concede +${bonusDiceGranted} ${bonusDiceGranted === 1 ? 'dado' : 'dadi'} bonus all’alleato (max +6).`
          : 'Fallita.'
      }`,
    };
  }

  let dicePool: number;
  let warningIt: string | undefined;

  if (maneuverId === 'body-shield') {
    dicePool = Math.max(0, derived.maxWill);
    if ((pokemon.loyalty ?? 0) <= 2) {
      warningIt = `⚠️ Avviso Lealtà (${pokemon.loyalty ?? 0}/5): Difendi un Alleato richiede normalmente Lealtà > 2 (override Master consentito).`;
    }
  } else if (maneuverId === 'grapple') {
    const attrVal = pokemon.attributes?.strength ?? 1;
    const athleticVal = pokemon.skills?.athletic ?? 0;
    const brawlVal = pokemon.skills?.brawl ?? 0;
    const skillVal =
      options?.grappleSkill === 'athletic'
        ? athleticVal
        : options?.grappleSkill === 'brawl'
          ? brawlVal
          : Math.max(athleticVal, brawlVal);
    dicePool = Math.max(0, attrVal + skillVal + rankCfg.skillRollBonusDice);
  } else if (maneuverId === 'stabilize') {
    const attrVal = pokemon.attributes?.insight ?? 1;
    // Pokémon non possiedono l'Abilità Medicina (nessun fallback su Natura)
    dicePool = Math.max(0, attrVal + rankCfg.skillRollBonusDice);
  } else {
    const attrVal =
      maneuver.attribute === 'dexterity'
        ? derived.effectiveDexterity
        : maneuver.attribute === 'will'
          ? derived.maxWill
          : (pokemon.attributes?.[maneuver.attribute] ?? 1);
    const skillVal = maneuver.skill ? (pokemon.skills?.[maneuver.skill] ?? 0) : 0;
    dicePool = Math.max(0, attrVal + skillVal + rankCfg.skillRollBonusDice);
  }

  const diceRoll = rollDicePool(dicePool, rng);
  const painPenalty =
    maneuver.attribute === 'vitality' || maneuver.attribute === 'will'
      ? 0
      : derived.pain.penalty;
  const lethalPenalty =
    maneuverId === 'stabilize'
      ? Math.max(0, Math.floor(options?.targetLethalDamage ?? 0))
      : 0;
  const netSuccesses = Math.max(
    0,
    diceRoll.successes - painPenalty - confusionPenalty - lethalPenalty,
  );
  const succeeded = netSuccesses >= effectiveRequiredSuccesses;

  return {
    maneuver,
    actorName: pokemon.nickname,
    dicePool,
    diceRoll,
    netSuccesses,
    requiredSuccesses: effectiveRequiredSuccesses,
    actionNumber: safeActionNumber,
    succeeded,
    ...(warningIt ? { warningIt } : {}),
    summaryText: `🤸 ${pokemon.nickname} usa ${maneuver.nameIt} (${dicePool} d6 → ${netSuccesses} succ. netti / richiesti ${effectiveRequiredSuccesses}): ${
      succeeded ? `RIUSCITA! ${maneuver.effectIt}` : 'Fallita.'
    }${warningIt ? ` ${warningIt}` : ''}`,
  };
}

export function rollTrainerManeuver(
  trainerInput: Trainer,
  maneuverId: NeutralManeuverId,
  rng: () => number = Math.random,
  options?: ManeuverRollOptions,
): ManeuverRollResult {
  const trainer = normalizeTrainer(trainerInput);
  const derived = calculateTrainerDerivedStats(trainer);
  const maneuver = NEUTRAL_MANEUVERS[maneuverId];
  const rankCfg = RANK_CONFIGS[trainer.rank] ?? RANK_CONFIGS.rookie;
  const safeActionNumber = Math.max(1, Math.floor(options?.actionNumber ?? 1));
  const effectiveRequiredSuccesses = Math.min(
    5,
    maneuver.requiredSuccesses + Math.max(0, safeActionNumber - 1),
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

  if (maneuverId === 'help') {
    const fallbackPool = Math.max(
      1,
      trainer.insight + (trainer.skills?.alert ?? 0) + rankCfg.skillRollBonusDice,
    );
    const dicePool =
      options?.helpDicePool !== undefined
        ? Math.max(0, Math.floor(options.helpDicePool))
        : fallbackPool;
    const chanceRoll = rollChanceDice(dicePool, rng);
    const sixes = chanceRoll.dice.filter((d) => d === 6).length;
    const diceRoll: DiceRollResult = {
      dice: chanceRoll.dice,
      successes: sixes,
      diceCount: dicePool,
    };
    const netSuccesses = sixes;
    const succeeded = netSuccesses >= effectiveRequiredSuccesses;
    const bonusDiceGranted = succeeded ? Math.min(6, sixes) : 0;

    return {
      maneuver,
      actorName: trainer.name || 'Allenatore',
      dicePool,
      diceRoll,
      netSuccesses,
      requiredSuccesses: effectiveRequiredSuccesses,
      actionNumber: safeActionNumber,
      succeeded,
      bonusDiceGranted,
      isChanceRoll: true,
      summaryText: `🧑 ${trainer.name || 'Allenatore'} usa ${maneuver.nameIt} (${dicePool} Dadi Opp. → ${sixes} × "6" / richiesti ${effectiveRequiredSuccesses}): ${
        succeeded
          ? `RIUSCITA! Concede +${bonusDiceGranted} ${bonusDiceGranted === 1 ? 'dado' : 'dadi'} bonus all’alleato (max +6).`
          : 'Fallita.'
      }`,
    };
  }

  const isParalyzed = (trainer.statuses ?? []).some((s) => s.id === 'paralysis');
  const effDex = isParalyzed
    ? Math.max(0, trainer.dexterity - 2)
    : trainer.dexterity;
  const attrMap: Record<PhysicalAttributeKey | 'will', number> = {
    strength: trainer.strength,
    dexterity: effDex,
    vitality: trainer.vitality,
    special: trainer.insight,
    insight: trainer.insight,
    will: derived.maxWill,
  };

  let dicePool: number;
  if (maneuverId === 'body-shield') {
    dicePool = Math.max(0, derived.maxWill);
  } else if (maneuverId === 'grapple') {
    const athleticVal = trainer.skills?.athletic ?? 0;
    const brawlVal = trainer.skills?.brawl ?? 0;
    const skillVal =
      options?.grappleSkill === 'athletic'
        ? athleticVal
        : options?.grappleSkill === 'brawl'
          ? brawlVal
          : Math.max(athleticVal, brawlVal);
    dicePool = Math.max(0, trainer.strength + skillVal + rankCfg.skillRollBonusDice);
  } else {
    const attrVal = attrMap[maneuver.attribute] ?? 2;
    const skillVal = maneuver.trainerSkill
      ? (trainer.skills?.[maneuver.trainerSkill] ?? 0)
      : 0;
    dicePool = Math.max(0, attrVal + skillVal + rankCfg.skillRollBonusDice);
  }

  const diceRoll = rollDicePool(dicePool, rng);
  const painPenalty =
    maneuver.attribute === 'vitality' || maneuver.attribute === 'will'
      ? 0
      : derived.pain.penalty;
  const lethalPenalty =
    maneuverId === 'stabilize'
      ? Math.max(0, Math.floor(options?.targetLethalDamage ?? 0))
      : 0;
  const netSuccesses = Math.max(
    0,
    diceRoll.successes - painPenalty - confusionPenalty - lethalPenalty,
  );
  const succeeded = netSuccesses >= effectiveRequiredSuccesses;

  return {
    maneuver,
    actorName: trainer.name || 'Allenatore',
    dicePool,
    diceRoll,
    netSuccesses,
    requiredSuccesses: effectiveRequiredSuccesses,
    actionNumber: safeActionNumber,
    succeeded,
    summaryText: `🧑 ${trainer.name || 'Allenatore'} usa ${maneuver.nameIt} (${dicePool} d6 → ${netSuccesses} succ. / richiesti ${effectiveRequiredSuccesses}): ${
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
