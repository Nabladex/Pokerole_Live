import {
  checkStatusImmunityByAbility,
  createBattleResolutionContext,
  isImmuneToIndirectDamage,
  type AbilityFieldContext,
  type BattleResolutionContext,
} from './abilities';
import { rollChanceDice, rollDicePool } from './dice';
import {
  calculateDerivedStats,
  getEffectivePhysicalAttribute,
  getRankConfig,
} from './ranks';
import { isPokemonGrounded } from './terrain';
import type {
  ActiveTransformation,
  DefenseRuleMode,
  EnvChallengeId,
  ItemData,
  MoveData,
  PokemonInstance,
  PokemonSpecies,
  PokemonType,
  SkillKey,
  StatusAilmentId,
  WeatherId,
} from '../types';

// ---------------------------------------------------------------------------
// Sfide Ambientali (Corebook 3.0 ITA p. 94-95)
// ---------------------------------------------------------------------------

export type ExtendedEnvChallengeId = EnvChallengeId;

export type PokemonWithUnderwaterState = PokemonInstance;

export interface EnvChallengeConfig {
  id: ExtendedEnvChallengeId;
  labelIt: string;
  effectIt: string;
  endOfRoundStatus?: StatusAilmentId;
  endOfRoundChanceDice?: number;
}

export const ENV_CHALLENGE_CONFIGS: Record<
  ExtendedEnvChallengeId,
  EnvChallengeConfig
> = {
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
  'fog-darkness': {
    id: 'fog-darkness',
    labelIt: 'Nebbia / Oscurità',
    effectIt:
      'Visibilità ridotta: tutte le Mosse hanno Bassa Precisione 1 (override Master disponibile).',
  },
  mud: {
    id: 'mud',
    labelIt: 'Fango',
    effectIt:
      'Terreno paludoso: −1 Destrezza e bloccati sul posto per tutti i Pokémon che toccano terra (override Master disponibile).',
  },
  underwater: {
    id: 'underwater',
    labelIt: "Sott'acqua",
    effectIt:
      "Immersione: a fine round i Pokémon che non respirano sott'acqua tirano Vitalità (difficoltà +2 ogni round); chi fallisce Sviene immediatamente.",
  },
  'on-fire': {
    id: 'on-fire',
    labelIt: 'Al Fuoco!',
    effectIt:
      'Fiamme divampanti: a fine round 3 Dadi Opp. di Bruciatura di 2° grado a ogni Pokémon (immuni Fuoco).',
    endOfRoundStatus: 'burn2',
    endOfRoundChanceDice: 3,
  },
  'electric-discharges': {
    id: 'electric-discharges',
    labelIt: 'Scariche Elettriche',
    effectIt:
      'Aria elettrizzata: le Mosse di Tipo Elettro ottengono +1 Dado aggiuntivo ai danni.',
  },
  'pokemon-graveyard': {
    id: 'pokemon-graveyard',
    labelIt: 'Cimitero Pokémon',
    effectIt:
      'Atmosfera spettrale: +2 Dadi ai tiri di Intimidire; i Pokémon non Spettro ottengono Fugafacile.',
  },
  minefield: {
    id: 'minefield',
    labelIt: 'Campo Minato',
    effectIt:
      'Trappole esplosive: un Pokémon appena entrato in Campo subisce 1 Danno Neutrale (override Master disponibile).',
  },
  'healing-zones': {
    id: 'healing-zones',
    labelIt: 'Zone di Cura',
    effectIt:
      "Punti rigenerativi: un Pokémon può spendere un'Azione per recuperare 2 PS o curare un Problema di Stato.",
  },
  'shattered-world': {
    id: 'shattered-world',
    labelIt: 'Mondo Infranto',
    effectIt:
      'Distorsione spaziale: il bersaglio di ogni Mossa viene scelto casualmente tra tutti i Pokémon in campo (override Master disponibile).',
  },
  'final-destination': {
    id: 'final-destination',
    labelIt: 'Destinazione Finale',
    effectIt:
      'Duello puro: non si possono usare Strumenti né le Manovre di Schivata o Scontro (override Master disponibile).',
  },
};

export function isPokemonGroundedForEnv(
  effectiveTypes: readonly PokemonType[],
  pokemon?: Pick<
    PokemonInstance,
    'abilityId' | 'volatileAbilityId' | 'heldItem' | 'itemKnockedOff' | 'itemConsumedInBattle'
  >,
  itemsMap?: Record<string, ItemData>,
  fieldContext?: AbilityFieldContext,
): boolean {
  if (pokemon) {
    return isPokemonGrounded(pokemon, effectiveTypes, {
      itemsMap,
      fieldContext,
    });
  }
  return !effectiveTypes.includes('Flying');
}

/**
 * Corebook v3.0 ITA [p. 95]:
 * - Giungla Fitta conferisce +2 dadi alle prove di Furtività e Natura.
 * - Cimitero Pokémon conferisce +2 dadi alle prove di Intimidire.
 */
export function getEnvChallengeSkillBonus(
  envChallenge: ExtendedEnvChallengeId | undefined,
  skill: SkillKey,
): number {
  if (
    envChallenge === 'dense-jungle' &&
    (skill === 'stealth' || skill === 'nature')
  ) {
    return 2;
  }
  if (envChallenge === 'pokemon-graveyard' && skill === 'intimidate') {
    return 2;
  }
  return 0;
}

const FOG_DARKNESS_AFFECTED_TARGETS: ReadonlySet<MoveData['target']> = new Set([
  'single',
  'allFoes',
  'area',
]);

/**
 * Corebook v3.0 ITA [p. 94]:
 * Nebbia / Oscurità applica Bassa Precisione 1 solo alle Mosse dirette contro
 * gli avversari ('single', 'allFoes', 'area'), esentando 'self', 'ally', 'allies'
 * e 'battlefield' (salvo Override Master).
 */
export function getEnvChallengeLowAccuracyPenalty(
  envChallenge: ExtendedEnvChallengeId | undefined,
  options?: { masterOverride?: boolean; moveTarget?: MoveData['target'] },
): number {
  if (options?.masterOverride || envChallenge !== 'fog-darkness') return 0;
  if (
    options?.moveTarget !== undefined &&
    !FOG_DARKNESS_AFFECTED_TARGETS.has(options.moveTarget)
  ) {
    return 0;
  }
  return 1;
}

/**
 * Corebook v3.0 ITA [p. 94]:
 * Scariche Elettriche conferisce +1 Dado aggiuntivo ai danni delle Mosse Elettro.
 */
export function getEnvChallengeDamagePoolBonus(
  envChallenge: ExtendedEnvChallengeId | undefined,
  moveType: PokemonType,
  options?: { masterOverride?: boolean },
): number {
  if (options?.masterOverride) return 0;
  return envChallenge === 'electric-discharges' && moveType === 'Electric'
    ? 1
    : 0;
}

/**
 * Corebook v3.0 ITA [p. 94]:
 * Fango riduce la Destrezza di 1 a tutti i Pokémon che toccano terra.
 */
export function getEnvChallengeDexterityPenalty(
  envChallenge: ExtendedEnvChallengeId | undefined,
  effectiveTypes: readonly PokemonType[],
  options?: {
    isGrounded?: boolean;
    pokemon?: Pick<
      PokemonInstance,
      'abilityId' | 'volatileAbilityId' | 'heldItem' | 'itemKnockedOff' | 'itemConsumedInBattle'
    >;
    itemsMap?: Record<string, ItemData>;
    fieldContext?: AbilityFieldContext;
    masterOverride?: boolean;
  },
): number {
  if (options?.masterOverride || envChallenge !== 'mud') return 0;
  const grounded =
    options?.isGrounded ??
    isPokemonGroundedForEnv(
      effectiveTypes,
      options?.pokemon,
      options?.itemsMap,
      options?.fieldContext,
    );
  return grounded ? 1 : 0;
}

/**
 * Corebook v3.0 ITA [p. 94]:
 * Fango blocca sul posto i Pokémon che toccano terra (avviso morbido + Override Master).
 */
export function checkEnvChallengeSwitchBlock(
  envChallenge: ExtendedEnvChallengeId | undefined,
  effectiveTypes: readonly PokemonType[],
  options?: {
    isGrounded?: boolean;
    pokemon?: Pick<
      PokemonInstance,
      'abilityId' | 'volatileAbilityId' | 'heldItem' | 'itemKnockedOff' | 'itemConsumedInBattle'
    >;
    itemsMap?: Record<string, ItemData>;
    fieldContext?: AbilityFieldContext;
    masterOverride?: boolean;
  },
): { blocked: boolean; blockedReason?: string } {
  if (options?.masterOverride || envChallenge !== 'mud') {
    return { blocked: false };
  }
  const grounded =
    options?.isGrounded ??
    isPokemonGroundedForEnv(
      effectiveTypes,
      options?.pokemon,
      options?.itemsMap,
      options?.fieldContext,
    );
  if (!grounded) {
    return { blocked: false };
  }
  return {
    blocked: true,
    blockedReason:
      'Fango: i Pokémon che toccano terra sono bloccati sul posto e non possono allontanarsi normalmente (usa Override Master per aggirare).',
  };
}

/**
 * Corebook v3.0 ITA [p. 95]:
 * Cimitero Pokémon: i Pokémon che non sono di Tipo Spettro ottengono l'Abilità Fugafacile.
 */
export function doesEnvChallengeGrantRunAway(
  envChallenge: ExtendedEnvChallengeId | undefined,
  effectiveTypes: readonly PokemonType[],
): boolean {
  return (
    envChallenge === 'pokemon-graveyard' && !effectiveTypes.includes('Ghost')
  );
}

/**
 * Corebook v3.0 ITA [p. 95]:
 * Fiori Incantevoli riduce di 2 i danni in arrivo (salvo Override Master).
 */
export function getEnvChallengeDamageReduction(
  envChallenge: ExtendedEnvChallengeId | undefined,
  options?: { masterOverride?: boolean },
): number {
  if (options?.masterOverride) return 0;
  return envChallenge === 'enchanted-flowers' ? 2 : 0;
}

/**
 * Corebook v3.0 ITA [p. 95]:
 * - Fiori Incantevoli blocca le reazioni di Schivata (salvo Override Master).
 * - Destinazione Finale blocca sia Schivata che Scontro (salvo Override Master).
 */
export function checkEnvChallengeReactionBlock(
  envChallenge: ExtendedEnvChallengeId | undefined,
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
  if (
    envChallenge === 'final-destination' &&
    (reactionType === 'evasion' || reactionType === 'clash')
  ) {
    return {
      blocked: true,
      blockedReason:
        'Destinazione Finale: le Manovre di Schivata e Scontro non sono consentite in questo ambiente (usa Override Master per aggirare).',
    };
  }
  return { blocked: false };
}

/**
 * Corebook v3.0 ITA [p. 95]:
 * Destinazione Finale: non è possibile usare Strumenti (avviso morbido + Override Master).
 */
export function checkEnvChallengeItemUseBlock(
  envChallenge: ExtendedEnvChallengeId | undefined,
  options?: { masterOverride?: boolean },
): { blocked: boolean; blockedReason?: string } {
  if (options?.masterOverride) {
    return { blocked: false };
  }
  if (envChallenge === 'final-destination') {
    return {
      blocked: true,
      blockedReason:
        "Destinazione Finale: l'uso di Strumenti non è consentito in questo ambiente (usa Override Master per aggirare).",
    };
  }
  return { blocked: false };
}

/**
 * Corebook v3.0 ITA [p. 95]:
 * Campo Minato: un Pokémon appena entrato in Campo subisce 1 Danno Neutrale.
 */
export function getEnvChallengeEntryDamage(
  envChallenge: ExtendedEnvChallengeId | undefined,
  pokemon: Pick<
    PokemonInstance,
    'nickname' | 'currentHp' | 'abilityId' | 'volatileAbilityId' | 'heldItem' | 'itemKnockedOff' | 'itemConsumedInBattle'
  >,
  effectiveTypes: readonly PokemonType[],
  options?: {
    isGrounded?: boolean;
    itemsMap?: Record<string, ItemData>;
    fieldContext?: AbilityFieldContext;
    masterOverride?: boolean;
    battleContext?: BattleResolutionContext;
  },
): { damage: number; eventIt?: string } {
  const battleCtx =
    options?.battleContext ??
    createBattleResolutionContext({
      envChallenge,
      itemsMap: options?.itemsMap,
      fieldContext: options?.fieldContext,
      masterOverride: options?.masterOverride,
    });
  const resolvedFieldContext = battleCtx.forSubject(
    pokemon,
    options?.fieldContext ?? battleCtx.baseFieldContext,
  );
  const effectiveMasterOverride =
    options?.masterOverride ?? battleCtx.masterOverride;
  if (
    effectiveMasterOverride ||
    envChallenge !== 'minefield' ||
    pokemon.currentHp <= 0 ||
    isImmuneToIndirectDamage(pokemon, resolvedFieldContext)
  ) {
    return { damage: 0 };
  }
  const grounded =
    options?.isGrounded ??
    isPokemonGroundedForEnv(
      effectiveTypes,
      pokemon,
      options?.itemsMap ?? battleCtx.itemsMap,
      resolvedFieldContext,
    );
  if (!grounded) {
    return { damage: 0 };
  }
  return {
    damage: 1,
    eventIt: `💥 Campo Minato: ${pokemon.nickname} attiva una mina entrando in campo e subisce 1 Danno Neutrale!`,
  };
}

/**
 * Corebook v3.0 ITA [p. 95]:
 * Zone di Cura: un Pokémon può spendere un'Azione per spostarsi in una zona di
 * cura e recuperare 2 PS oppure curare un Problema di Stato.
 */
export function resolveHealingZoneAction(
  envChallenge: ExtendedEnvChallengeId | undefined,
  pokemon: PokemonInstance,
  species: PokemonSpecies,
  mode: 'heal_hp' | 'cure_status',
  options?: {
    defenseMode?: DefenseRuleMode;
    statusIdToCure?: StatusAilmentId;
    masterOverride?: boolean;
  },
): {
  ok: boolean;
  updatedPokemon: PokemonInstance;
  healedHp: number;
  curedStatusId: StatusAilmentId | null;
  messageIt: string;
} {
  if (envChallenge !== 'healing-zones' && !options?.masterOverride) {
    return {
      ok: false,
      updatedPokemon: pokemon,
      healedHp: 0,
      curedStatusId: null,
      messageIt: 'Nessuna Zona di Cura attiva sul campo.',
    };
  }
  if (pokemon.currentHp <= 0) {
    return {
      ok: false,
      updatedPokemon: pokemon,
      healedHp: 0,
      curedStatusId: null,
      messageIt: `${pokemon.nickname} è KO e non può raggiungere una Zona di Cura.`,
    };
  }

  if (mode === 'heal_hp') {
    const derived = calculateDerivedStats(
      pokemon,
      species,
      options?.defenseMode ?? 'videogame',
    );
    const nextHp = Math.min(derived.maxHp, pokemon.currentHp + 2);
    const healedHp = Math.max(0, nextHp - pokemon.currentHp);
    const updatedPokemon: PokemonInstance = {
      ...pokemon,
      currentHp: nextHp,
    };
    return {
      ok: true,
      updatedPokemon,
      healedHp,
      curedStatusId: null,
      messageIt: `💚 Zone di Cura: ${pokemon.nickname} recupera ${healedHp} PS (${nextHp}/${derived.maxHp}).`,
    };
  }

  const statuses = pokemon.statuses ?? [];
  if (statuses.length === 0) {
    return {
      ok: false,
      updatedPokemon: pokemon,
      healedHp: 0,
      curedStatusId: null,
      messageIt: `${pokemon.nickname} non ha Problemi di Stato da curare nella Zona di Cura.`,
    };
  }
  const targetStatus =
    (options?.statusIdToCure
      ? statuses.find((s) => s.id === options.statusIdToCure)
      : statuses[0]) ?? statuses[0];
  if (!targetStatus) {
    return {
      ok: false,
      updatedPokemon: pokemon,
      healedHp: 0,
      curedStatusId: null,
      messageIt: `${pokemon.nickname} non ha Problemi di Stato da curare nella Zona di Cura.`,
    };
  }
  const remaining = statuses.filter((s) => s !== targetStatus);
  return {
    ok: true,
    updatedPokemon: {
      ...pokemon,
      statuses: remaining,
    },
    healedHp: 0,
    curedStatusId: targetStatus.id,
    messageIt: `💚 Zone di Cura: ${pokemon.nickname} cura ${targetStatus.id}.`,
  };
}

/**
 * Corebook v3.0 ITA [p. 95]:
 * Mondo Infranto: quando un Pokémon usa una Mossa, il bersaglio viene scelto
 * casualmente tra tutti i Pokémon in campo (con Override Master disponibile).
 */
export function resolveShatteredWorldRandomTarget<T>(
  envChallenge: ExtendedEnvChallengeId | undefined,
  candidates: readonly T[],
  rng: () => number = Math.random,
  options?: { masterOverride?: boolean; manualTarget?: T },
): {
  randomized: boolean;
  target: T | null;
  warningIt?: string;
} {
  if (envChallenge !== 'shattered-world' || candidates.length === 0) {
    return {
      randomized: false,
      target: options?.manualTarget ?? candidates[0] ?? null,
    };
  }
  if (options?.masterOverride && options.manualTarget !== undefined) {
    return {
      randomized: false,
      target: options.manualTarget,
      warningIt:
        'Mondo Infranto: bersaglio scelto manualmente tramite Override Master.',
    };
  }
  const rawRoll = rng();
  const safeRoll = Number.isFinite(rawRoll)
    ? Math.max(0, Math.min(0.999999999999, rawRoll))
    : 0;
  const idx = Math.max(
    0,
    Math.min(candidates.length - 1, Math.floor(safeRoll * candidates.length)),
  );
  return {
    randomized: true,
    target: candidates[idx] ?? null,
    warningIt:
      'Mondo Infranto: il bersaglio è stato scelto casualmente tra i Pokémon in campo (usa Override Master per scegliere manualmente).',
  };
}

/**
 * Corebook v3.0 ITA [p. 95]:
 * Irrigatori tratta tutti i Pokémon sul campo come di Tipo Acqua per la Scena.
 */
export function getEffectiveTypesWithEnvironment(
  baseTypes: readonly PokemonType[],
  envChallenge: ExtendedEnvChallengeId | undefined,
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
  faintImmediately?: boolean;
  nextUnderwaterRounds?: number;
  summaryIt: string | null;
}

export function rollEnvChallengeEndOfRound(
  pokemon: PokemonWithUnderwaterState,
  species: PokemonSpecies,
  envChallenge: ExtendedEnvChallengeId,
  rng: () => number = Math.random,
  options?: {
    activeTransform?: ActiveTransformation;
    canBreatheUnderwater?: boolean;
    weather?: WeatherId;
    fieldContext?: AbilityFieldContext;
    masterOverride?: boolean;
  },
): EnvChallengeEndOfRoundResult {
  if (pokemon.currentHp <= 0 || options?.masterOverride) {
    return { triggered: false, statusToApply: null, summaryIt: null };
  }

  const effectiveTypes: readonly PokemonType[] =
    options?.activeTransform?.kind === 'terastallize' &&
    options.activeTransform.teraType
      ? [options.activeTransform.teraType]
      : species.types;

  // Corebook v3.0 ITA [p. 95]: Piattaforme Elevate — prova Destrezza + Atletica a fine round (solo Pokémon non Volante)
  if (envChallenge === 'elevated-platforms') {
    if (effectiveTypes.includes('Flying')) {
      return {
        triggered: false,
        statusToApply: null,
        damageToApply: 0,
        summaryIt: null,
      };
    }
    const rankCfg = getRankConfig(pokemon.rank);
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

  // Corebook v3.0 ITA [p. 94]: Sott'acqua — prova Vitalità a fine round per chi non può respirare sott'acqua
  if (envChallenge === 'underwater') {
    if (effectiveTypes.includes('Water') || options?.canBreatheUnderwater) {
      return {
        triggered: false,
        statusToApply: null,
        damageToApply: 0,
        summaryIt: null,
      };
    }
    const prevRounds = Math.max(0, pokemon.underwaterRounds ?? 0);
    const nextUnderwaterRounds = prevRounds + 1;
    // Corebook v3.0 ITA [p. 94]: "La Difficoltà aumenta di 2 dopo ogni Round. Chi fallisce Sviene immediatamente."
    const requiredSuccesses = nextUnderwaterRounds * 2;
    const vit = getEffectivePhysicalAttribute(pokemon, 'vitality');
    const pool = Math.max(0, vit);
    const roll = rollDicePool(pool, rng);
    if (roll.successes >= requiredSuccesses) {
      return {
        triggered: false,
        statusToApply: null,
        damageToApply: 0,
        faintImmediately: false,
        nextUnderwaterRounds,
        summaryIt: `🌊 Sott'acqua: ${pokemon.nickname} trattiene il respiro (Vitalità ${pool} d6 → ${roll.successes}/${requiredSuccesses} succ., round ${nextUnderwaterRounds}).`,
      };
    }
    return {
      triggered: true,
      statusToApply: null,
      faintImmediately: true,
      damageToApply: 2,
      nextUnderwaterRounds,
      summaryIt: `🌊 Sott'acqua: ${pokemon.nickname} fallisce la prova di Vitalità (${pool} d6 → ${roll.successes}/${requiredSuccesses} succ., round ${nextUnderwaterRounds}) e Sviene immediatamente!`,
    };
  }

  const cfg = ENV_CHALLENGE_CONFIGS[envChallenge];
  if (!cfg || !cfg.endOfRoundStatus || !cfg.endOfRoundChanceDice) {
    return { triggered: false, statusToApply: null, summaryIt: null };
  }
  const targetStatus = cfg.endOfRoundStatus;
  const existingStatuses = pokemon.statuses ?? [];
  const alreadyAtMaxTier =
    (targetStatus === 'poison' &&
      existingStatuses.some((s) => s.id === 'badlyPoisoned')) ||
    (targetStatus === 'burn2' &&
      existingStatuses.some((s) => s.id === 'burn3')) ||
    (targetStatus !== 'poison' &&
      targetStatus !== 'burn2' &&
      existingStatuses.some((s) => s.id === targetStatus));
  if (alreadyAtMaxTier) {
    return { triggered: false, statusToApply: null, summaryIt: null };
  }
  const effectiveStatusToApply: StatusAilmentId =
    targetStatus === 'poison' &&
    existingStatuses.some((s) => s.id === 'poison')
      ? 'badlyPoisoned'
      : targetStatus === 'burn2' &&
          existingStatuses.some((s) => s.id === 'burn2')
        ? 'burn3'
        : targetStatus;
  if (
    envChallenge === 'sewer' &&
    (effectiveTypes.includes('Poison') || effectiveTypes.includes('Steel'))
  ) {
    return { triggered: false, statusToApply: null, summaryIt: null };
  }
  if (envChallenge === 'on-fire' && effectiveTypes.includes('Fire')) {
    return { triggered: false, statusToApply: null, summaryIt: null };
  }
  if (
    checkStatusImmunityByAbility(pokemon, effectiveStatusToApply, {
      weather: options?.weather,
      fieldContext: options?.fieldContext,
    }).immune
  ) {
    return { triggered: false, statusToApply: null, summaryIt: null };
  }
  const roll = rollChanceDice(cfg.endOfRoundChanceDice, rng);
  if (!roll.triggered) {
    return { triggered: false, statusToApply: null, summaryIt: null };
  }
  if (envChallenge === 'on-fire') {
    const label =
      effectiveStatusToApply === 'burn3'
        ? 'Bruciatura di 3° Grado (aggravata)'
        : 'Bruciatura di 2° Grado';
    return {
      triggered: true,
      statusToApply: effectiveStatusToApply,
      summaryIt: `🔥 ${cfg.labelIt}: ${pokemon.nickname} subisce ${label} (Dadi Opp.: ${roll.dice.join(', ')})!`,
    };
  }
  const poisonLabel =
    effectiveStatusToApply === 'badlyPoisoned'
      ? 'Veleno Grave (aggravato)'
      : 'Veleno';
  return {
    triggered: true,
    statusToApply: effectiveStatusToApply,
    summaryIt: `🌿 ${cfg.labelIt}: ${pokemon.nickname} subisce ${poisonLabel} (Dadi Opp.: ${roll.dice.join(', ')})!`,
  };
}
