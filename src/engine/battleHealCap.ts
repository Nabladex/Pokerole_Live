import type { PokemonInstance } from '../types/entities';

/**
 * Pokérole Corebook v3.0 ITA [p. 77, 122]:
 * - Battle healing cap: max 3 PS per Round from items and healing moves
 *   (exceptions: Pozione Max, Ricarica Totale, official move exceptions).
 * - Next-day heal lock: after Pozione Max or Ricarica Totale, a Pokémon cannot
 *   receive other heals until the next day unless Master override is enabled.
 */
export const MAX_BATTLE_HEAL_PER_ROUND = 3;

function clampFiniteInt(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
}

export interface NextDayHealLockEvaluation {
  locked: boolean;
  blocked: boolean;
  overridden: boolean;
  warningIt?: string;
}

export function evaluateNextDayHealLock(
  pokemon: Pick<PokemonInstance, 'nickname' | 'healLockedUntilNextDay'>,
  options?: { masterOverride?: boolean },
): NextDayHealLockEvaluation {
  if (!pokemon.healLockedUntilNextDay) {
    return { locked: false, blocked: false, overridden: false };
  }
  if (options?.masterOverride) {
    return {
      locked: true,
      blocked: false,
      overridden: true,
      warningIt: `Override Master: ignorato il blocco cure fino al giorno successivo su ${pokemon.nickname}.`,
    };
  }
  return {
    locked: true,
    blocked: true,
    overridden: false,
    warningIt: `${pokemon.nickname} ha già usato Pozione Max o Ricarica Totale oggi e non può ricevere altre cure fino al giorno successivo (Override Master disponibile).`,
  };
}

export interface BattleHealRoundCapInput {
  pokemonNickname: string;
  alreadyHealedThisRound: number;
  requestedHeal: number;
  sourceLabelIt?: string;
  unitLabelIt?: 'PS' | 'unità';
  isOfficialException?: boolean;
  masterOverride?: boolean;
}

export interface BattleHealRoundCapEvaluation {
  alreadyHealed: number;
  remainingBudget: number;
  allowedHeal: number;
  blocked: boolean;
  wasCapped: boolean;
  overridden: boolean;
  warningIt?: string;
}

export function evaluateBattleHealRoundCap(
  input: BattleHealRoundCapInput,
): BattleHealRoundCapEvaluation {
  const alreadyHealed = clampFiniteInt(input.alreadyHealedThisRound);
  const safeRequested = clampFiniteInt(input.requestedHeal);
  const remainingBudget = Math.max(0, MAX_BATTLE_HEAL_PER_ROUND - alreadyHealed);

  if (input.isOfficialException || safeRequested <= remainingBudget) {
    return {
      alreadyHealed,
      remainingBudget,
      allowedHeal: safeRequested,
      blocked: false,
      wasCapped: false,
      overridden: false,
    };
  }

  if (input.masterOverride) {
    const warningIt =
      input.unitLabelIt === 'unità' && input.sourceLabelIt && remainingBudget > 0
        ? `Override Master: ${input.sourceLabelIt} applicata senza il limite di ${MAX_BATTLE_HEAL_PER_ROUND} PS/Round.`
        : input.unitLabelIt === 'unità'
          ? `Override Master: superato il limite di ${MAX_BATTLE_HEAL_PER_ROUND} PS/Round in lotta su ${input.pokemonNickname}.`
          : `⚠️ Override Master: ${input.pokemonNickname} supera il limite di cura in lotta (${MAX_BATTLE_HEAL_PER_ROUND} PS/Round; già curati ${alreadyHealed} PS, applicati +${safeRequested} PS).`;
    return {
      alreadyHealed,
      remainingBudget,
      allowedHeal: safeRequested,
      blocked: false,
      wasCapped: false,
      overridden: true,
      warningIt,
    };
  }

  if (remainingBudget <= 0) {
    const warningIt =
      input.unitLabelIt === 'unità'
        ? `${input.pokemonNickname} ha già raggiunto il limite di cura in lotta (${MAX_BATTLE_HEAL_PER_ROUND} PS/Round; Override Master disponibile).`
        : `⚠️ Limite cura in lotta (${MAX_BATTLE_HEAL_PER_ROUND} PS/Round): ${input.pokemonNickname} ha già raggiunto il massimo in questo Round (cura ridotta da ${safeRequested} a 0 PS; Override Master disponibile).`;
    return {
      alreadyHealed,
      remainingBudget: 0,
      allowedHeal: 0,
      blocked: true,
      wasCapped: true,
      overridden: false,
      warningIt,
    };
  }

  const warningIt =
    input.unitLabelIt === 'unità' && input.sourceLabelIt
      ? `Limite cura in lotta (${MAX_BATTLE_HEAL_PER_ROUND} PS/Round): ${input.sourceLabelIt} ridotta a ${remainingBudget} unità in questo Round (Override Master disponibile).`
      : `⚠️ Limite cura in lotta (${MAX_BATTLE_HEAL_PER_ROUND} PS/Round): cura di ${input.pokemonNickname} ridotta da ${safeRequested} a ${remainingBudget} PS in questo Round (Override Master disponibile).`;

  return {
    alreadyHealed,
    remainingBudget,
    allowedHeal: remainingBudget,
    blocked: false,
    wasCapped: true,
    overridden: false,
    warningIt,
  };
}

export interface BattleHealCapInput {
  pokemon: PokemonInstance;
  maxHp: number;
  requestedHealHp: number;
  sourceLabelIt?: string;
  isOfficialException?: boolean;
  masterOverride?: boolean;
}

export interface BattleHealCapResult {
  updatedPokemon: PokemonInstance;
  requestedHealHp: number;
  appliedHealHp: number;
  previousHealedThisRound: number;
  nextHealedThisRound: number;
  wasCapped: boolean;
  blockedByNextDayHealLock?: boolean;
  blockedByRoundCap?: boolean;
  overriddenByMaster?: boolean;
  softWarningIt?: string;
  noteIt?: string;
}

export function resolveBattleHealWithCap(
  input: BattleHealCapInput,
): BattleHealCapResult {
  const {
    pokemon,
    maxHp,
    requestedHealHp,
    sourceLabelIt,
    isOfficialException = false,
    masterOverride = false,
  } = input;

  const safeRequested = clampFiniteInt(requestedHealHp);
  const alreadyHealed = clampFiniteInt(pokemon.battleHpHealedThisRound ?? 0);
  const safeMaxHp = clampFiniteInt(maxHp);
  const safeCurrentHp = clampFiniteInt(pokemon.currentHp);

  if (safeRequested <= 0 || safeCurrentHp <= 0) {
    return {
      updatedPokemon: pokemon,
      requestedHealHp: safeRequested,
      appliedHealHp: 0,
      previousHealedThisRound: alreadyHealed,
      nextHealedThisRound: alreadyHealed,
      wasCapped: false,
    };
  }

  const warnings: string[] = [];
  let overriddenByMaster = false;

  if (!isOfficialException) {
    const lockEval = evaluateNextDayHealLock(pokemon, { masterOverride });
    if (lockEval.blocked) {
      const warning = `⚠️ ${lockEval.warningIt}`;
      return {
        updatedPokemon: pokemon,
        requestedHealHp: safeRequested,
        appliedHealHp: 0,
        previousHealedThisRound: alreadyHealed,
        nextHealedThisRound: alreadyHealed,
        wasCapped: true,
        blockedByNextDayHealLock: true,
        softWarningIt: warning,
        noteIt: warning,
      };
    }
    if (lockEval.overridden && lockEval.warningIt) {
      overriddenByMaster = true;
      warnings.push(`⚠️ ${lockEval.warningIt}`);
    }
  }

  const capEval = evaluateBattleHealRoundCap({
    pokemonNickname: pokemon.nickname,
    alreadyHealedThisRound: alreadyHealed,
    requestedHeal: safeRequested,
    sourceLabelIt,
    unitLabelIt: 'PS',
    isOfficialException,
    masterOverride,
  });

  if (capEval.overridden) {
    overriddenByMaster = true;
  }
  if (capEval.warningIt) {
    warnings.push(capEval.warningIt);
  }

  const nextHp = Math.max(
    safeCurrentHp,
    Math.min(safeMaxHp, safeCurrentHp + capEval.allowedHeal),
  );
  const actualApplied = Math.max(0, nextHp - safeCurrentHp);
  const nextHealedThisRound = alreadyHealed + actualApplied;

  const updatedPokemon: PokemonInstance =
    actualApplied > 0 ||
    (nextHealedThisRound > 0 &&
      nextHealedThisRound !== pokemon.battleHpHealedThisRound)
      ? {
          ...pokemon,
          currentHp: nextHp,
          battleHpHealedThisRound: nextHealedThisRound,
        }
      : pokemon;

  const softWarningIt =
    warnings.length > 0 ? warnings.join(' • ') : undefined;
  const labelSuffix = sourceLabelIt ? ` (${sourceLabelIt})` : '';
  const healNote =
    actualApplied > 0
      ? `${pokemon.nickname} cura ${actualApplied} PS${labelSuffix} [${nextHealedThisRound}/${MAX_BATTLE_HEAL_PER_ROUND} PS nel Round]`
      : undefined;

  const noteParts = [healNote, softWarningIt].filter(Boolean);

  return {
    updatedPokemon,
    requestedHealHp: safeRequested,
    appliedHealHp: actualApplied,
    previousHealedThisRound: alreadyHealed,
    nextHealedThisRound,
    wasCapped: capEval.wasCapped,
    ...(capEval.blocked ? { blockedByRoundCap: true } : {}),
    ...(overriddenByMaster ? { overriddenByMaster: true } : {}),
    ...(softWarningIt ? { softWarningIt } : {}),
    ...(noteParts.length > 0 ? { noteIt: noteParts.join(' • ') } : {}),
  };
}
