import { checkStatusImmunityByAbility } from './abilities';
import { rollChanceDice, rollDicePool } from './dice';
import { RANK_CONFIGS, getEffectivePhysicalAttribute } from './ranks';
import type {
  ActiveTransformation,
  EnvChallengeId,
  PokemonInstance,
  PokemonSpecies,
  PokemonType,
  SkillKey,
  StatusAilmentId,
} from '../types';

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
    labelIt: 'Fiori Incantevoli',
    effectIt:
      'Petali protettivi: blocca la Schivata (override Master) e riduce di 2 i danni subiti.',
  },
  sewer: {
    id: 'sewer',
    labelIt: 'Fogna / Discarica',
    effectIt:
      'Miasmi tossici: a fine round 3 Dadi Opp. di Veleno (immuni Veleno/Acciaio).',
    endOfRoundStatus: 'poison',
    endOfRoundChanceDice: 3,
  },
  'dense-jungle': {
    id: 'dense-jungle',
    labelIt: 'Giungla Fitta',
    effectIt:
      'Fogliame fitto: +2 dadi alle prove di Furtività e Natura (nessuna penalità alle mosse a distanza).',
  },
  'elevated-platforms': {
    id: 'elevated-platforms',
    labelIt: 'Piattaforme Elevate',
    effectIt:
      'Equilibrio precario: a fine round i Pokémon non Volante fanno una prova Destrezza + Atletica (1 succ.) o subiscono 2 Danni Neutrali.',
  },
  sprinklers: {
    id: 'sprinklers',
    labelIt: 'Irrigatori',
    effectIt:
      'Acqua continua: tutti i Pokémon in campo sono considerati di Tipo Acqua per la Scena.',
  },
};

/**
 * Corebook v3.0 ITA [p. 95]:
 * Giungla Fitta conferisce +2 dadi alle prove di Furtività e Natura.
 */
export function getEnvChallengeSkillBonus(
  envChallenge: EnvChallengeId | undefined,
  skill: SkillKey,
): number {
  if (
    envChallenge === 'dense-jungle' &&
    (skill === 'stealth' || skill === 'nature')
  ) {
    return 2;
  }
  return 0;
}

/**
 * Corebook v3.0 ITA [p. 95]:
 * Fiori Incantevoli riduce di 2 i danni in arrivo (salvo Override Master).
 */
export function getEnvChallengeDamageReduction(
  envChallenge: EnvChallengeId | undefined,
  options?: { masterOverride?: boolean },
): number {
  if (options?.masterOverride) return 0;
  return envChallenge === 'enchanted-flowers' ? 2 : 0;
}

/**
 * Corebook v3.0 ITA [p. 95]:
 * Fiori Incantevoli blocca le reazioni di Schivata (salvo Override Master).
 */
export function checkEnvChallengeReactionBlock(
  envChallenge: EnvChallengeId | undefined,
  reactionType: 'evasion' | 'clash',
  options?: { masterOverride?: boolean },
): { blocked: boolean; blockedReason?: string } {
  if (options?.masterOverride) {
    return { blocked: false };
  }
  if (envChallenge === 'enchanted-flowers' && reactionType === 'evasion') {
    return {
      blocked: true,
      blockedReason:
        'Fiori Incantevoli: la Schivata non è consentita in questo ambiente (usa Override Master per aggirare).',
    };
  }
  return { blocked: false };
}

/**
 * Corebook v3.0 ITA [p. 95]:
 * Irrigatori tratta tutti i Pokémon sul campo come di Tipo Acqua per la Scena.
 */
export function getEffectiveTypesWithEnvironment(
  baseTypes: readonly PokemonType[],
  envChallenge: EnvChallengeId | undefined,
): PokemonType[] {
  if (envChallenge === 'sprinklers') {
    return ['Water'];
  }
  return [...baseTypes];
}

export interface EnvChallengeEndOfRoundResult {
  triggered: boolean;
  statusToApply: StatusAilmentId | null;
  damageToApply?: number;
  summaryIt: string | null;
}

export function rollEnvChallengeEndOfRound(
  pokemon: PokemonInstance,
  species: PokemonSpecies,
  envChallenge: EnvChallengeId,
  rng: () => number = Math.random,
  options?: { activeTransform?: ActiveTransformation },
): EnvChallengeEndOfRoundResult {
  if (pokemon.currentHp <= 0) {
    return { triggered: false, statusToApply: null, summaryIt: null };
  }

  // Corebook v3.0 ITA [p. 95]: Piattaforme Elevate — prova Destrezza + Atletica a fine round (solo Pokémon non Volante)
  if (envChallenge === 'elevated-platforms') {
    const effectiveTypes: readonly PokemonType[] =
      options?.activeTransform?.kind === 'terastallize' &&
      options.activeTransform.teraType
        ? [options.activeTransform.teraType]
        : species.types;
    if (effectiveTypes.includes('Flying')) {
      return {
        triggered: false,
        statusToApply: null,
        damageToApply: 0,
        summaryIt: null,
      };
    }
    const rankCfg = RANK_CONFIGS[pokemon.rank];
    const dex = getEffectivePhysicalAttribute(pokemon, 'dexterity');
    const athletic = pokemon.skills.athletic ?? 0;
    const pool = Math.max(0, dex + athletic + rankCfg.skillRollBonusDice);
    const roll = rollDicePool(pool, rng);
    if (roll.successes >= 1) {
      return {
        triggered: false,
        statusToApply: null,
        damageToApply: 0,
        summaryIt: null,
      };
    }
    return {
      triggered: true,
      statusToApply: null,
      damageToApply: 2,
      summaryIt: `🪨 Piattaforme Elevate: ${pokemon.nickname} fallisce la prova di equilibrio Destrezza + Atletica (${pool} d6 → ${roll.successes} succ.) e subisce 2 Danni Neutrali!`,
    };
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
