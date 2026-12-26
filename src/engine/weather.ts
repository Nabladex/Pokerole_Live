import {
  getEffectiveAbilityId,
  isImmuneToIndirectDamage,
} from './abilities';
import { rollDicePool, type DiceRollResult } from './dice';
import { getHeldItemEffect, isHeldItemActive } from './heldItems';
import type {
  CoverLevel,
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

export function isExtremeWeather(weather?: WeatherId): boolean {
  return (
    weather === 'harsh-sunlight' ||
    weather === 'heavy-rain' ||
    weather === 'strong-winds'
  );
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
 * - Sole Cocente: +1 dado Danno alle mosse Fuoco.
 * - Pioggia: +1 dado Danno alle mosse Acqua.
 * - Neve: +1 dado Danno alle mosse Ghiaccio (Bufera / 'hail' NON conferisce bonus ai danni Ghiaccio).
 * - Desertico ('harsh-sunlight'): +2 dadi Danno alle mosse Fuoco.
 * - Temporale ('heavy-rain'): +2 dadi Danno alle mosse Acqua.
 * - Vento Misterioso ('strong-winds'): +2 dadi Danno alle mosse Volante.
 */
export function getWeatherDamagePoolBonus(
  weather: WeatherId | undefined,
  moveType: PokemonType,
): number {
  if (weather === 'harsh-sunlight' && moveType === 'Fire') return 2;
  if (weather === 'heavy-rain' && moveType === 'Water') return 2;
  if (weather === 'strong-winds' && moveType === 'Flying') return 2;
  if (weather === 'sunny' && moveType === 'Fire') return 1;
  if (weather === 'rain' && moveType === 'Water') return 1;
  if (weather === 'snow' && moveType === 'Ice') return 1;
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
 * Corebook v3.0 ITA [p. 93-94]:
 * - Desertico (harsh-sunlight): le mosse di Tipo Acqua falliscono automaticamente (tutte le categorie, incl. Supporto).
 * - Temporale (heavy-rain): le mosse di Tipo Fuoco falliscono automaticamente (tutte le categorie, incl. Supporto).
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
        'Meteo Desertico: le mosse di Tipo Acqua evaporano e falliscono automaticamente (usa Override Master per aggirare).',
    };
  }
  if (weather === 'heavy-rain' && moveType === 'Fire') {
    return {
      blocked: true,
      blockedReason:
        'Meteo Temporale: le mosse di Tipo Fuoco si spengono e falliscono automaticamente (usa Override Master per aggirare).',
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
 * - Pioggia: impedisce Bruciatura di 2° e 3° grado.
 * - Temporale (heavy-rain): impedisce tutti i gradi di Bruciatura (1°, 2° e 3°).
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
    weather === 'heavy-rain' &&
    (statusId === 'burn1' || statusId === 'burn2' || statusId === 'burn3')
  ) {
    return {
      blocked: true,
      blockedReason: `${WEATHER_LABELS_IT[weather]}: impedisce ogni grado di Bruciatura (usa Override Master per aggirare).`,
    };
  }
  if (
    weather === 'rain' &&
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
 * Corebook v3.0 ITA [p. 93-94]:
 * Gerarchia di sovrascrittura dei Meteo Estremi:
 * - Desertico ('harsh-sunlight') può essere sostituito solo da Temporale ('heavy-rain') o Vento Misterioso ('strong-winds').
 * - Temporale ('heavy-rain') può essere sostituito solo da Desertico ('harsh-sunlight') o Vento Misterioso ('strong-winds').
 * - Vento Misterioso ('strong-winds') non può essere sostituito da nessun altro meteo.
 * - Rimozione ('none') o Override Master sono sempre consentiti.
 */
export function canOverwriteWeather(
  current: WeatherId | undefined,
  next: WeatherId,
  options?: { masterOverride?: boolean },
): { allowed: boolean; reasonIt?: string } {
  if (options?.masterOverride) {
    return { allowed: true };
  }
  if (!current || current === 'none' || next === 'none' || current === next) {
    return { allowed: true };
  }
  if (current === 'strong-winds') {
    return {
      allowed: false,
      reasonIt: `${WEATHER_LABELS_IT['strong-winds']} non può essere sostituito da ${WEATHER_LABELS_IT[next]} (usa Override Master per aggirare).`,
    };
  }
  if (current === 'harsh-sunlight') {
    if (next === 'heavy-rain' || next === 'strong-winds') {
      return { allowed: true };
    }
    return {
      allowed: false,
      reasonIt: `${WEATHER_LABELS_IT['harsh-sunlight']} può essere sostituito solo da Temporale o Vento Misterioso, non da ${WEATHER_LABELS_IT[next]} (usa Override Master per aggirare).`,
    };
  }
  if (current === 'heavy-rain') {
    if (next === 'harsh-sunlight' || next === 'strong-winds') {
      return { allowed: true };
    }
    return {
      allowed: false,
      reasonIt: `${WEATHER_LABELS_IT['heavy-rain']} può essere sostituito solo da Desertico o Vento Misterioso, non da ${WEATHER_LABELS_IT[next]} (usa Override Master per aggirare).`,
    };
  }
  return { allowed: true };
}

export interface ExtremeWeatherStartOfRoundHazardResult {
  triggered: boolean;
  checked: boolean;
  damage: number;
  damageType?: 'Fire' | 'Water' | 'Neutral';
  statChecked?: 'vitality' | 'dexterity';
  statValue?: number;
  diceRoll?: DiceRollResult;
  summaryIt?: string;
}

/**
 * Corebook v3.0 ITA [p. 93-94]:
 * Pericoli di inizio round dei Meteo Estremi:
 * - Desertico ('harsh-sunlight'): Pokémon non Fuoco con Vitalità <= 4 tirano Vitalità; < 2 successi → 2 danni Fuoco.
 * - Temporale ('heavy-rain'): Pokémon non Acqua con Vitalità <= 4 tirano Vitalità; < 2 successi → 2 danni Acqua.
 * - Vento Misterioso ('strong-winds'): Pokémon non Volante senza Levitazione con Destrezza <= 4 tirano Destrezza; < 2 successi → 2 danni Neutrali.
 * Salta i combattenti immuni ai danni indiretti (Magicscudo) o quando masterOverride è attivo.
 */
export function rollExtremeWeatherStartOfRoundHazard(
  weather: WeatherId | undefined,
  pokemon: Pick<
    PokemonInstance,
    'nickname' | 'currentHp' | 'attributes' | 'abilityId' | 'volatileAbilityId'
  >,
  effectiveTypes: readonly PokemonType[],
  rng: () => number = Math.random,
  options?: {
    masterOverride?: boolean;
    vitalityOverride?: number;
    dexterityOverride?: number;
  },
): ExtremeWeatherStartOfRoundHazardResult {
  if (
    !weather ||
    !isExtremeWeather(weather) ||
    options?.masterOverride ||
    pokemon.currentHp <= 0 ||
    isImmuneToIndirectDamage(pokemon)
  ) {
    return { triggered: false, checked: false, damage: 0 };
  }

  if (weather === 'harsh-sunlight') {
    if (effectiveTypes.includes('Fire')) {
      return { triggered: false, checked: false, damage: 0 };
    }
    const statValue = options?.vitalityOverride ?? pokemon.attributes.vitality;
    if (!Number.isFinite(statValue) || statValue > 4) {
      return { triggered: false, checked: false, damage: 0 };
    }
    const diceRoll = rollDicePool(statValue, rng);
    const triggered = diceRoll.successes < 2;
    const damage = triggered ? 2 : 0;
    const summaryIt = triggered
      ? `☀️ ${WEATHER_LABELS_IT[weather]} (${pokemon.nickname}): prova Vitalità (${statValue} d6) → ${diceRoll.successes} succ. (< 2) → subisce 2 danni Fuoco!`
      : `☀️ ${WEATHER_LABELS_IT[weather]} (${pokemon.nickname}): prova Vitalità (${statValue} d6) → ${diceRoll.successes} succ. → resiste al calore.`;
    return {
      triggered,
      checked: true,
      damage,
      damageType: 'Fire',
      statChecked: 'vitality',
      statValue,
      diceRoll,
      summaryIt,
    };
  }

  if (weather === 'heavy-rain') {
    if (effectiveTypes.includes('Water')) {
      return { triggered: false, checked: false, damage: 0 };
    }
    const statValue = options?.vitalityOverride ?? pokemon.attributes.vitality;
    if (!Number.isFinite(statValue) || statValue > 4) {
      return { triggered: false, checked: false, damage: 0 };
    }
    const diceRoll = rollDicePool(statValue, rng);
    const triggered = diceRoll.successes < 2;
    const damage = triggered ? 2 : 0;
    const summaryIt = triggered
      ? `⛈️ ${WEATHER_LABELS_IT[weather]} (${pokemon.nickname}): prova Vitalità (${statValue} d6) → ${diceRoll.successes} succ. (< 2) → subisce 2 danni Acqua!`
      : `⛈️ ${WEATHER_LABELS_IT[weather]} (${pokemon.nickname}): prova Vitalità (${statValue} d6) → ${diceRoll.successes} succ. → resiste alla pioggia torrenziale.`;
    return {
      triggered,
      checked: true,
      damage,
      damageType: 'Water',
      statChecked: 'vitality',
      statValue,
      diceRoll,
      summaryIt,
    };
  }

  // strong-winds (Vento Misterioso)
  const effectiveAb = getEffectiveAbilityId(pokemon);
  const rawAb = (pokemon.volatileAbilityId ?? pokemon.abilityId ?? '')
    .trim()
    .toLowerCase();
  const hasLevitate =
    effectiveAb === 'levitate' ||
    effectiveAb === 'levitazione' ||
    rawAb === 'levitate' ||
    rawAb === 'levitazione';
  if (effectiveTypes.includes('Flying') || hasLevitate) {
    return { triggered: false, checked: false, damage: 0 };
  }
  const statValue = options?.dexterityOverride ?? pokemon.attributes.dexterity;
  if (!Number.isFinite(statValue) || statValue > 4) {
    return { triggered: false, checked: false, damage: 0 };
  }
  const diceRoll = rollDicePool(statValue, rng);
  const triggered = diceRoll.successes < 2;
  const damage = triggered ? 2 : 0;
  const summaryIt = triggered
    ? `🌪️ ${WEATHER_LABELS_IT[weather]} (${pokemon.nickname}): prova Destrezza (${statValue} d6) → ${diceRoll.successes} succ. (< 2) → subisce 2 danni Neutrali!`
    : `🌪️ ${WEATHER_LABELS_IT[weather]} (${pokemon.nickname}): prova Destrezza (${statValue} d6) → ${diceRoll.successes} succ. → resiste alle raffiche.`;
  return {
    triggered,
    checked: true,
    damage,
    damageType: 'Neutral',
    statChecked: 'dexterity',
    statValue,
    diceRoll,
    summaryIt,
  };
}

/**
 * Corebook v3.0 ITA [p. 93]:
 * - Tempesta di Sabbia: 1 danno neutrale a fine round ai Pokémon non Roccia/Terra/Acciaio.
 * - Bufera ('hail'): 1 danno neutrale a fine round ai Pokémon non Ghiaccio.
 * - Neve ('snow'): nessun danno a fine round.
 * - Riparo Completo ('full'): previene i danni a fine round da Tempesta di Sabbia e Bufera.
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
  options?: {
    hasSpecies?: boolean;
    itemsMap?: Record<string, ItemData>;
    cover?: CoverLevel;
  },
): { damage: number; eventIt?: string } {
  if (
    !options?.hasSpecies ||
    !weather ||
    weather === 'none' ||
    options.cover === 'full'
  ) {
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
    const hasSandRush = effectiveAb === 'sand-rush';
    const hasSandVeil = effectiveAb === 'sabbiavelo';
    const hasSafetyGoggles =
      isHeldItemActive(pokemon) &&
      !pokemon.itemConsumedInBattle &&
      Boolean(getHeldItemEffect(pokemon.heldItem, options?.itemsMap)?.safetyGoggles);
    if (
      !hasSandForce &&
      !hasSandRush &&
      !hasSandVeil &&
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
    const hasSlushRush = effectiveAb === 'slush-rush';
    const hasSnowCloak = effectiveAb === 'mantelneve';
    const hasSnowWarning = effectiveAb === 'scendineve';
    if (
      !hasIceBody &&
      !hasSlushRush &&
      !hasSnowCloak &&
      !hasSnowWarning &&
      !effectiveTypes.includes('Ice')
    ) {
      return {
        damage: 1,
        eventIt: `${pokemon.nickname} subisce 1 danno dalla Bufera.`,
      };
    }
  }

  return { damage: 0 };
}
