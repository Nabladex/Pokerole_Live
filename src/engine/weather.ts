import {
  getEffectiveAbilityId,
  isImmuneToIndirectDamage,
} from './abilities';
import { getHeldItemEffect, isHeldItemActive } from './heldItems';
import type {
  ItemData,
  MoveData,
  PokemonInstance,
  PokemonType,
  StatusAilmentId,
  WeatherId,
} from '../types';

export const WEATHER_LABELS_IT: Record<WeatherId, string> = {
  none: 'Nessun Meteo',
  sunny: 'Sole Cocente',
  rain: 'Pioggia',
  sandstorm: 'Tempesta di Sabbia',
  hail: 'Bufera',
  snow: 'Neve',
  'harsh-sunlight': 'Desertico',
  'heavy-rain': 'Temporale',
  'strong-winds': 'Vento Misterioso',
};

export const BASE_WEATHER_ROUNDS = 4;

export const FREEZE_ICE_BLOCK_MAX_HP = 5;
export const FREEZE_ICE_BLOCK_DEFENSE = 2;
export const SNOW_FREEZE_ICE_BLOCK_MAX_HP = 7;
export const SNOW_FREEZE_ICE_BLOCK_DEFENSE = 3;

export const WEATHER_MOVE_MAP: Record<string, WeatherId> = {
  pioggiadanza: 'rain',
  'rain-dance': 'rain',
  giornodisole: 'sunny',
  'sunny-day': 'sunny',
  terrempesta: 'sandstorm',
  sandstorm: 'sandstorm',
  grandine: 'hail',
  hail: 'hail',
  nevicata: 'snow',
  snowscape: 'snow',
  freddura: 'snow',
  'chilly-reception': 'snow',
};

export function isSunnyWeather(weather?: WeatherId): boolean {
  return weather === 'sunny' || weather === 'harsh-sunlight';
}

export function isRainWeather(weather?: WeatherId): boolean {
  return weather === 'rain' || weather === 'heavy-rain';
}

export function isSnowOrHailWeather(weather?: WeatherId): boolean {
  return weather === 'snow' || weather === 'hail';
}

export function detectWeatherFromMove(move: MoveData): WeatherId | null {
  const id = move.id.trim().toLowerCase();
  if (WEATHER_MOVE_MAP[id]) return WEATHER_MOVE_MAP[id];
  const txt = (move.effectIt ?? '').toLowerCase();
  if (txt.includes('attiva il meteo pioggia')) return 'rain';
  if (txt.includes('attiva il meteo sole')) return 'sunny';
  if (txt.includes('attiva il meteo tempesta di sabbia')) return 'sandstorm';
  if (txt.includes('attiva il meteo neve')) return 'snow';
  if (txt.includes('attiva il meteo bufera')) return 'hail';
  return null;
}

/**
 * Corebook v3.0 ITA [p. 92-94]:
 * - Sole Cocente / Desertico: +1 dado Danno alle mosse Fuoco (nessuna penalità di dadi all'Acqua).
 * - Pioggia / Temporale: +1 dado Danno alle mosse Acqua (nessuna penalità di dadi al Fuoco).
 * - Neve / Bufera: +1 dado Danno alle mosse Ghiaccio.
 */
export function getWeatherDamagePoolBonus(
  weather: WeatherId | undefined,
  moveType: PokemonType,
): number {
  if (isSunnyWeather(weather) && moveType === 'Fire') return 1;
  if (isRainWeather(weather) && moveType === 'Water') return 1;
  if (isSnowOrHailWeather(weather) && moveType === 'Ice') return 1;
  return 0;
}

/**
 * Corebook v3.0 ITA [p. 92]:
 * - Sole Cocente: il Danno totale delle Mosse di Tipo Acqua è ridotto di 1.
 * - Pioggia: il Danno totale delle Mosse di Tipo Fuoco è ridotto di 1.
 */
export function getWeatherFinalDamageReduction(
  weather: WeatherId | undefined,
  moveType: PokemonType,
): number {
  if (weather === 'sunny' && moveType === 'Water') return 1;
  if (weather === 'rain' && moveType === 'Fire') return 1;
  return 0;
}

/**
 * Corebook v3.0 ITA [p. 94]:
 * - Desertico (harsh-sunlight): blocca i danni delle mosse di Tipo Acqua.
 * - Temporale (heavy-rain): blocca i danni delle mosse di Tipo Fuoco.
 */
export function checkExtremeWeatherMoveBlock(
  weather: WeatherId | undefined,
  moveType: PokemonType,
  options?: { masterOverride?: boolean },
): { blocked: boolean; blockedReason?: string } {
  if (options?.masterOverride) {
    return { blocked: false };
  }
  if (weather === 'harsh-sunlight' && moveType === 'Water') {
    return {
      blocked: true,
      blockedReason:
        'Meteo Desertico: le mosse di Tipo Acqua evaporano e non infliggono danni (usa Override Master per aggirare).',
    };
  }
  if (weather === 'heavy-rain' && moveType === 'Fire') {
    return {
      blocked: true,
      blockedReason:
        'Meteo Temporale: le mosse di Tipo Fuoco si spengono e non infliggono danni (usa Override Master per aggirare).',
    };
  }
  return { blocked: false };
}

/**
 * Corebook v3.0 ITA [p. 94]:
 * Vento Misterioso (strong-winds) rimuove le debolezze del Tipo Volante.
 */
export function doesWeatherRemoveFlyingWeaknesses(weather?: WeatherId): boolean {
  return weather === 'strong-winds';
}

/**
 * Corebook v3.0 ITA [p. 93]:
 * Neve e Bufera conferiscono +1 Dado Opportunità ai tiri per Congelare.
 */
export function getWeatherFreezeChanceBonus(weather?: WeatherId): number {
  return weather === 'snow' || weather === 'hail' ? 1 : 0;
}

/**
 * Corebook v3.0 ITA [p. 88, 93]:
 * Blocco di ghiaccio standard: 5 PS, Difesa 2.
 * Sotto Neve: 7 PS, Difesa 3.
 */
export function getFreezeIceBlockStats(weather?: WeatherId): {
  maxHp: number;
  defense: number;
} {
  if (weather === 'snow') {
    return {
      maxHp: SNOW_FREEZE_ICE_BLOCK_MAX_HP,
      defense: SNOW_FREEZE_ICE_BLOCK_DEFENSE,
    };
  }
  return {
    maxHp: FREEZE_ICE_BLOCK_MAX_HP,
    defense: FREEZE_ICE_BLOCK_DEFENSE,
  };
}

/**
 * Corebook v3.0 ITA [p. 92, 94]:
 * - Sole Cocente / Desertico: impedisce Congelamento.
 * - Pioggia / Temporale: impedisce Bruciatura di 2° e 3° grado.
 */
export function checkWeatherStatusImmunity(
  weather: WeatherId | undefined,
  statusId: StatusAilmentId,
  options?: { masterOverride?: boolean },
): { blocked: boolean; blockedReason?: string } {
  if (!weather || weather === 'none' || options?.masterOverride) {
    return { blocked: false };
  }
  if (isSunnyWeather(weather) && statusId === 'frozen') {
    return {
      blocked: true,
      blockedReason: `${WEATHER_LABELS_IT[weather]}: impedisce il Congelamento (usa Override Master per aggirare).`,
    };
  }
  if (
    isRainWeather(weather) &&
    (statusId === 'burn2' || statusId === 'burn3')
  ) {
    return {
      blocked: true,
      blockedReason: `${WEATHER_LABELS_IT[weather]}: impedisce Bruciatura di 2° e 3° grado (usa Override Master per aggirare).`,
    };
  }
  return { blocked: false };
}

/**
 * Corebook v3.0 ITA [p. 93]:
 * - Tempesta di Sabbia: 1 danno neutrale a fine round ai Pokémon non Roccia/Terra/Acciaio.
 * - Bufera ('hail'): 1 danno neutrale a fine round ai Pokémon non Ghiaccio.
 * - Neve ('snow'): nessun danno a fine round.
 */
export function getWeatherEndOfRoundDamage(
  weather: WeatherId | undefined,
  pokemon: Pick<PokemonInstance, 'nickname' | 'abilityId' | 'volatileAbilityId'> &
    Partial<
      Pick<
        PokemonInstance,
        'heldItem' | 'itemKnockedOff' | 'itemConsumedInBattle'
      >
    >,
  effectiveTypes: readonly PokemonType[],
  options?: { hasSpecies?: boolean; itemsMap?: Record<string, ItemData> },
): { damage: number; eventIt?: string } {
  if (!options?.hasSpecies || !weather || weather === 'none') {
    return { damage: 0 };
  }
  const magicGuard = isImmuneToIndirectDamage(pokemon);
  const effectiveAb = getEffectiveAbilityId(pokemon);
  const hasOvercoat = effectiveAb === 'copricapo';
  if (magicGuard || hasOvercoat) {
    return { damage: 0 };
  }

  if (weather === 'sandstorm') {
    const hasSandForce = effectiveAb === 'silicoforza';
    const hasSafetyGoggles =
      isHeldItemActive(pokemon) &&
      !pokemon.itemConsumedInBattle &&
      Boolean(getHeldItemEffect(pokemon.heldItem, options?.itemsMap)?.safetyGoggles);
    if (
      !hasSandForce &&
      !hasSafetyGoggles &&
      !effectiveTypes.includes('Rock') &&
      !effectiveTypes.includes('Ground') &&
      !effectiveTypes.includes('Steel')
    ) {
      return {
        damage: 1,
        eventIt: `${pokemon.nickname} subisce 1 danno dalla Tempesta di Sabbia.`,
      };
    }
  }

  if (weather === 'hail') {
    const hasIceBody = effectiveAb === 'corpogelo';
    if (!hasIceBody && !effectiveTypes.includes('Ice')) {
      return {
        damage: 1,
        eventIt: `${pokemon.nickname} subisce 1 danno dalla Bufera.`,
      };
    }
  }

  return { damage: 0 };
}
