import { hasAbility } from './abilities';
import { getHeldItemEffect, isAirBalloonActive, isHeldItemActive } from './heldItems';
import type {
  ActiveTransformation,
  ItemData,
  MoveData,
  PokemonInstance,
  PokemonSpecies,
  PokemonType,
  StatusAilmentId,
  TerrainId,
} from '../types';

export const TERRAIN_LABELS_IT: Record<TerrainId, string> = {
  none: 'Nessun Campo',
  grassy: 'Campo Erboso',
  electric: 'Campo Elettrico',
  psychic: 'Campo Psichico',
  misty: 'Campo Nebbioso',
};

export const BASE_TERRAIN_ROUNDS = 4;

export const TERRAIN_MOVE_MAP: Record<string, TerrainId> = {
  'campo-erboso': 'grassy',
  'grassy-terrain': 'grassy',
  'campo-elettrico': 'electric',
  'electric-terrain': 'electric',
  'campo-psichico': 'psychic',
  'psychic-terrain': 'psychic',
  'campo-nebbioso': 'misty',
  'misty-terrain': 'misty',
};

/**
 * Determines whether a Pokémon is grounded (on the ground).
 * Airborne Pokémon (Flying type, Levitate, or active Air Balloon / Palloncino)
 * are exempt from ground-based Terrain and Hazard effects.
 */
export function isPokemonGrounded(
  pokemon: Pick<
    PokemonInstance,
    'abilityId' | 'volatileAbilityId' | 'heldItem' | 'itemKnockedOff' | 'itemConsumedInBattle'
  >,
  speciesOrTypes: Pick<PokemonSpecies, 'types'> | readonly PokemonType[],
  options?: {
    activeTransform?: ActiveTransformation;
    itemsMap?: Record<string, ItemData>;
  },
): boolean {
  const effectiveTypes: readonly PokemonType[] =
    options?.activeTransform?.kind === 'terastallize' &&
    options.activeTransform.teraType
      ? [options.activeTransform.teraType]
      : Array.isArray(speciesOrTypes)
        ? speciesOrTypes
        : (speciesOrTypes as Pick<PokemonSpecies, 'types'>).types;

  const itemActive =
    isHeldItemActive(pokemon) && !pokemon.itemConsumedInBattle;
  const heldEffect = itemActive
    ? getHeldItemEffect(pokemon.heldItem, options?.itemsMap)
    : undefined;
  if (heldEffect?.removeGroundImmunity || heldEffect?.removeImmunities) {
    return true;
  }

  const isAirborne =
    effectiveTypes.includes('Flying') ||
    hasAbility(pokemon, 'levitate') ||
    (itemActive && isAirBalloonActive(pokemon, options?.itemsMap));

  return !isAirborne;
}

/**
 * Corebook v3.0 ITA [p. 475, 486, 523]:
 * - Campo Erboso: +1 dado Danno mosse Erba.
 * - Campo Elettrico: +1 dado Danno mosse Elettro.
 * - Campo Psichico: +1 dado Danno mosse Psico.
 * - Campo Nebbioso: nessun malus dadi (imposta invece Potenza 0 alle mosse Drago).
 */
export function getTerrainDamagePoolBonus(
  terrain: TerrainId | undefined,
  moveType: PokemonType,
): number {
  if (terrain === 'grassy' && moveType === 'Grass') return 1;
  if (terrain === 'electric' && moveType === 'Electric') return 1;
  if (terrain === 'psychic' && moveType === 'Psychic') return 1;
  return 0;
}

/**
 * Corebook v3.0 ITA [p. 486]:
 * Campo Nebbioso: le Mosse di Tipo Drago Fisiche e Speciali hanno Potenza 0.
 */
export function getTerrainEffectiveMovePower(
  terrain: TerrainId | undefined,
  move: Pick<MoveData, 'category' | 'power'>,
  effectiveMoveType: PokemonType,
): number {
  if (
    terrain === 'misty' &&
    effectiveMoveType === 'Dragon' &&
    (move.category === 'Physical' || move.category === 'Special')
  ) {
    return 0;
  }
  return move.power;
}

/**
 * Corebook v3.0 ITA [p. 475, 486]:
 * - Campo Nebbioso: tutti i Pokémon sono immuni a tutti i problemi di stato (anche in volo / Levitazione).
 * - Campo Elettrico: i Pokémon a terra sono immuni al Sonno.
 */
export function checkTerrainStatusImmunity(
  terrain: TerrainId | undefined,
  pokemon: Pick<
    PokemonInstance,
    'nickname' | 'abilityId' | 'volatileAbilityId' | 'heldItem' | 'itemKnockedOff' | 'itemConsumedInBattle'
  >,
  species: Pick<PokemonSpecies, 'types'>,
  statusId: StatusAilmentId,
  options?: {
    activeTransform?: ActiveTransformation;
    masterOverride?: boolean;
  },
): { blocked: boolean; blockedReason?: string } {
  if (!terrain || terrain === 'none' || options?.masterOverride) {
    return { blocked: false };
  }
  if (terrain === 'misty') {
    return {
      blocked: true,
      blockedReason: `Campo Nebbioso: ${pokemon.nickname} è immune ai problemi di stato (usa Override Master per aggirare).`,
    };
  }
  if (!isPokemonGrounded(pokemon, species, options)) {
    return { blocked: false };
  }
  if (terrain === 'electric' && statusId === 'sleep') {
    return {
      blocked: true,
      blockedReason: `Campo Elettrico: ${pokemon.nickname} è a terra ed è immune al Sonno (usa Override Master per aggirare).`,
    };
  }
  return { blocked: false };
}

export interface TerrainActivationResult {
  updatedPokemon: PokemonInstance;
  curedStatuses: StatusAilmentId[];
  summaryIt: string | null;
}

/**
 * Corebook v3.0 ITA [p. 475, 486]:
 * All'attivazione del Campo:
 * - Campo Nebbioso: cura tutti gli stati attivi su tutti i Pokémon (anche in volo / Levitazione).
 * - Campo Elettrico: cura Sonno sui Pokémon a terra.
 */
export function applyTerrainActivationEffects(
  terrain: TerrainId,
  pokemon: PokemonInstance,
  species: Pick<PokemonSpecies, 'types'>,
  options?: { activeTransform?: ActiveTransformation },
): TerrainActivationResult {
  if (pokemon.statuses.length === 0) {
    return {
      updatedPokemon: pokemon,
      curedStatuses: [],
      summaryIt: null,
    };
  }

  if (terrain === 'misty') {
    const curedStatuses = pokemon.statuses.map((s) => s.id);
    return {
      updatedPokemon: {
        ...pokemon,
        statuses: [],
      },
      curedStatuses,
      summaryIt: `Campo Nebbioso: ${pokemon.nickname} guarisce da tutti i problemi di stato!`,
    };
  }

  if (!isPokemonGrounded(pokemon, species, options)) {
    return {
      updatedPokemon: pokemon,
      curedStatuses: [],
      summaryIt: null,
    };
  }

  if (terrain === 'electric') {
    const hasSleep = pokemon.statuses.some((s) => s.id === 'sleep');
    if (!hasSleep) {
      return {
        updatedPokemon: pokemon,
        curedStatuses: [],
        summaryIt: null,
      };
    }
    return {
      updatedPokemon: {
        ...pokemon,
        statuses: pokemon.statuses.filter((s) => s.id !== 'sleep'),
      },
      curedStatuses: ['sleep'],
      summaryIt: `Campo Elettrico: ${pokemon.nickname} si sveglia immediatamente dal Sonno!`,
    };
  }

  return {
    updatedPokemon: pokemon,
    curedStatuses: [],
    summaryIt: null,
  };
}

/**
 * Corebook v3.0 ITA [p. 523]:
 * Campo Psichico: impedisce ai Pokémon a terra di usare Mosse di Reazione e Reazione Ritardata,
 * salvo Override Master.
 */
export function checkPsychicTerrainMoveBlock(
  terrain: TerrainId | undefined,
  actor: Pick<
    PokemonInstance,
    'nickname' | 'abilityId' | 'volatileAbilityId' | 'heldItem' | 'itemKnockedOff' | 'itemConsumedInBattle'
  >,
  actorSpecies: Pick<PokemonSpecies, 'types'>,
  move?: Pick<MoveData, 'reaction' | 'lateReaction'>,
  options?: {
    activeTransform?: ActiveTransformation;
    isReactionMove?: boolean;
    isDelayedReactionMove?: boolean;
    masterOverride?: boolean;
  },
): { blocked: boolean; blockedReason?: string } {
  if (terrain !== 'psychic' || options?.masterOverride) {
    return { blocked: false };
  }
  if (
    !isPokemonGrounded(actor, actorSpecies, {
      activeTransform: options?.activeTransform,
    })
  ) {
    return { blocked: false };
  }

  const isReactionOrDelayed =
    (move?.reaction ?? 0) > 0 ||
    (move?.lateReaction ?? 0) > 0 ||
    Boolean(options?.isReactionMove) ||
    Boolean(options?.isDelayedReactionMove);

  if (isReactionOrDelayed) {
    return {
      blocked: true,
      blockedReason: `Campo Psichico: ${actor.nickname} è a terra e non può usare Mosse di Reazione o Reazione Ritardata (usa Override Master per aggirare).`,
    };
  }

  return { blocked: false };
}

/**
 * Corebook v3.0 ITA [p. 523]:
 * Campo Psichico: blocca l'uso di Mosse di Reazione e Reazione Ritardata da parte del difensore a terra
 * (es. Scontro con una Mossa di Reazione), senza impedire la Schivata standard contro mosse in arrivo.
 */
export function checkPsychicTerrainReactionBlock(
  terrain: TerrainId | undefined,
  defender: Pick<
    PokemonInstance,
    'nickname' | 'abilityId' | 'volatileAbilityId' | 'heldItem' | 'itemKnockedOff' | 'itemConsumedInBattle'
  >,
  defenderSpecies: Pick<PokemonSpecies, 'types'>,
  _incomingMove?: Pick<MoveData, 'reaction' | 'lateReaction'>,
  options?: {
    clashMove?: Pick<MoveData, 'reaction' | 'lateReaction'>;
    defenderTransform?: ActiveTransformation;
    isReactionMove?: boolean;
    isDelayedReactionMove?: boolean;
    masterOverride?: boolean;
  },
): { blocked: boolean; blockedReason?: string } {
  return checkPsychicTerrainMoveBlock(
    terrain,
    defender,
    defenderSpecies,
    options?.clashMove,
    {
      activeTransform: options?.defenderTransform,
      isReactionMove: options?.isReactionMove,
      isDelayedReactionMove: options?.isDelayedReactionMove,
      masterOverride: options?.masterOverride,
    },
  );
}
