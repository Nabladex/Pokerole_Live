import { getOwnRecordValue } from '../utils/recordGuards';
import {
  getEffectiveAbilityId,
  isImmuneToIndirectDamage,
  type AbilityFieldContext,
} from './abilityWeatherCore';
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

export const WEATHER_CANONICAL_MOVE_MAP: Record<string, WeatherId> = {
  pioggiadanza: 'rain',
  giornodisole: 'sunny',
  terrempesta: 'sandstorm',
  grandine: 'hail',
  'vista-innevata': 'snow',
  freddura: 'snow',
};

/**
 * Legacy and English aliases for weather-setting moves preserved for backward
 * compatibility with older saved rooms and unit tests. Canonical dataset IDs
 * live in `WEATHER_CANONICAL_MOVE_MAP`.
 */
export const WEATHER_MOVE_LEGACY_ALIASES: Record<string, WeatherId> = {
  'rain-dance': 'rain',
  'sunny-day': 'sunny',
  sandstorm: 'sandstorm',
  hail: 'hail',
  nevicata: 'snow',
  snowscape: 'snow',
  'chilly-reception': 'snow',
};

export const WEATHER_MOVE_MAP: Record<string, WeatherId> = {
  ...WEATHER_CANONICAL_MOVE_MAP,
  ...WEATHER_MOVE_LEGACY_ALIASES,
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

export type WeatherContextPokemon = Pick<
  PokemonInstance,
  'abilityId' | 'volatileAbilityId'
> &
  Partial<
    Pick<
      PokemonInstance,
      | 'instanceId'
      | 'nickname'
      | 'currentHp'
      | 'heldItem'
      | 'itemKnockedOff'
      | 'itemConsumedInBattle'
    >
  >;

export interface WeatherFieldContext {
  subject?: WeatherContextPokemon | null;
  activePokemon?: readonly (WeatherContextPokemon | null | undefined)[];
  itemsMap?: Record<string, ItemData>;
  masterOverride?: boolean;
}

export interface ResolvePokemonFieldContextInput {
  subject?: WeatherContextPokemon | null;
  activePokemon?: readonly (WeatherContextPokemon | null | undefined)[];
  weather?: WeatherId;
  itemsMap?: Record<string, ItemData>;
  masterOverride?: boolean;
  fieldContext?: AbilityFieldContext;
}

export interface ResolvedPokemonFieldContext {
  fieldContext: AbilityFieldContext | undefined;
  effectiveWeather: WeatherId;
  weatherContext: WeatherFieldContext;
}

function isAliveForWeatherAbility(
  pokemon?: WeatherContextPokemon | null,
): pokemon is WeatherContextPokemon {
  if (!pokemon) return false;
  return pokemon.currentHp === undefined || pokemon.currentHp > 0;
}

function isSameWeatherPokemon(
  a: WeatherContextPokemon,
  b: WeatherContextPokemon,
): boolean {
  if (a === b) return true;
  return Boolean(a.instanceId && b.instanceId && a.instanceId === b.instanceId);
}

function buildWeatherAbilityFieldContext(
  subject: WeatherContextPokemon,
  activePokemon?: readonly (WeatherContextPokemon | null | undefined)[],
): AbilityFieldContext | undefined {
  if (!activePokemon || activePokemon.length === 0) return undefined;
  const opponents = activePokemon.filter(
    (mon): mon is WeatherContextPokemon =>
      isAliveForWeatherAbility(mon) && !isSameWeatherPokemon(mon, subject),
  );
  if (opponents.length === 0) return undefined;
  return { opponents };
}

/**
 * Shared field-context resolver for engine and Arena callers.
 * Returns both the subject's `AbilityFieldContext` (merging alive opposing active
 * Pokémon with any explicit `fieldContext`) and subject-specific effective `WeatherId`
 * via `getEffectiveWeatherForPokemon` (honoring Riparo, Antimeteo, Ombrello, and masterOverride).
 */
export function resolvePokemonFieldContext(
  input: ResolvePokemonFieldContextInput,
): ResolvedPokemonFieldContext {
  const rawWeather = input.weather ?? input.fieldContext?.weather;
  const masterOverride =
    input.masterOverride ?? input.fieldContext?.masterOverride;
  const weatherContext: WeatherFieldContext = {
    subject: input.subject,
    activePokemon: input.activePokemon,
    itemsMap: input.itemsMap,
    masterOverride,
  };
  const effectiveWeather = getEffectiveWeatherForPokemon(
    rawWeather,
    weatherContext,
  );
  const derivedOpponents = input.subject
    ? buildWeatherAbilityFieldContext(input.subject, input.activePokemon)
        ?.opponents
    : undefined;
  const baseContext = input.fieldContext;
  const mergedOpponents =
    derivedOpponents && baseContext?.opponents
      ? [
          ...baseContext.opponents,
          ...derivedOpponents.filter(
            (opp) =>
              !baseContext.opponents!.some(
                (existing) =>
                  existing === opp ||
                  (typeof existing === 'object' &&
                    existing !== null &&
                    typeof opp === 'object' &&
                    opp !== null &&
                    'instanceId' in existing &&
                    'instanceId' in opp &&
                    Boolean((opp as { instanceId?: string }).instanceId) &&
                    (existing as { instanceId?: string }).instanceId ===
                      (opp as { instanceId?: string }).instanceId),
              ),
          ),
        ]
      : (derivedOpponents ?? baseContext?.opponents);

  const hasAnyFieldContext =
    Boolean(baseContext) ||
    Boolean(mergedOpponents && mergedOpponents.length > 0) ||
    rawWeather !== undefined ||
    masterOverride !== undefined;

  const fieldContext: AbilityFieldContext | undefined = hasAnyFieldContext
    ? {
        ...(baseContext ?? {}),
        ...(mergedOpponents ? { opponents: mergedOpponents } : {}),
        ...(rawWeather !== undefined ? { weather: effectiveWeather } : {}),
        ...(masterOverride !== undefined ? { masterOverride } : {}),
      }
    : undefined;

  return {
    fieldContext,
    effectiveWeather,
    weatherContext,
  };
}

function isActivePokemonList(
  value:
    | readonly (WeatherContextPokemon | null | undefined)[]
    | AbilityFieldContext
    | undefined,
): value is readonly (WeatherContextPokemon | null | undefined)[] {
  return Array.isArray(value);
}

function normalizedAbilityId(
  pokemon: WeatherContextPokemon,
  fieldContext?: AbilityFieldContext,
): string {
  return getEffectiveAbilityId(pokemon, fieldContext);
}

/**
 * Corebook v3.0 ITA [p. 584]:
 * Riparo (Air Lock): «Nega tutti gli effetti del Meteo in campo. Se non è attivo
 * alcun Meteo, non può essere attivato da Mosse o Abilità.»
 */
export function hasAirLockOnField(
  activePokemon?: readonly (WeatherContextPokemon | null | undefined)[],
  subject?: WeatherContextPokemon | null,
): boolean {
  const candidates: Array<WeatherContextPokemon | null | undefined> = [];
  if (subject) candidates.push(subject);
  if (activePokemon) candidates.push(...activePokemon);
  return candidates.some((mon) => {
    if (!isAliveForWeatherAbility(mon)) return false;
    const fieldContext = buildWeatherAbilityFieldContext(mon, candidates);
    const ab = normalizedAbilityId(mon, fieldContext);
    return ab === 'riparo' || ab === 'air-lock' || ab === 'airlock';
  });
}

/**
 * Corebook v3.0 ITA [p. 555]:
 * Antimeteo (Cloud Nine): «Nega gli effetti delle Condizioni Meteo su questo Pokémon.»
 */
export function hasCloudNine(
  pokemon?: WeatherContextPokemon | null,
  activePokemonOrContext?:
    | readonly (WeatherContextPokemon | null | undefined)[]
    | AbilityFieldContext,
): boolean {
  if (!isAliveForWeatherAbility(pokemon)) return false;
  const fieldContext = isActivePokemonList(activePokemonOrContext)
    ? buildWeatherAbilityFieldContext(pokemon, activePokemonOrContext)
    : activePokemonOrContext;
  const ab = normalizedAbilityId(pokemon, fieldContext);
  return ab === 'antimeteo' || ab === 'cloud-nine' || ab === 'cloudnine';
}

/**
 * Corebook v3.0 ITA [p. 133]:
 * Ombrello (Utility Umbrella): «Il portatore ignora gli effetti del Meteo
 * “Sole”, ‘Pioggia’ e “Grandine”.»
 */
export function hasUtilityUmbrella(
  pokemon?: WeatherContextPokemon | null,
  itemsMap?: Record<string, ItemData>,
): boolean {
  if (!isAliveForWeatherAbility(pokemon)) return false;
  if (!isHeldItemActive(pokemon) || pokemon.itemConsumedInBattle) return false;
  return Boolean(getHeldItemEffect(pokemon.heldItem, itemsMap)?.utilityUmbrella);
}

/**
 * Resolves the effective WeatherId for a given subject and active field context,
 * applying Riparo (field-wide), Antimeteo (subject-only), and Ombrello
 * (subject-only for Sunny, Rain, and Hail).
 */
export function getEffectiveWeatherForPokemon(
  weather: WeatherId | undefined,
  context?: WeatherFieldContext,
): WeatherId {
  if (!weather || weather === 'none') return 'none';
  if (context?.masterOverride) return weather;
  if (hasAirLockOnField(context?.activePokemon, context?.subject)) {
    return 'none';
  }
  if (hasCloudNine(context?.subject, context?.activePokemon)) {
    return 'none';
  }
  if (
    hasUtilityUmbrella(context?.subject, context?.itemsMap) &&
    (isSunnyWeather(weather) || isRainWeather(weather) || weather === 'hail')
  ) {
    return 'none';
  }
  return weather;
}

export function detectWeatherFromMove(move: MoveData): WeatherId | null {
  const id = move.id.trim().toLowerCase();
  const mappedWeather = getOwnRecordValue(WEATHER_MOVE_MAP, id);
  if (mappedWeather) return mappedWeather;
  const txt = (move.effectIt ?? '').toLowerCase();
  if (txt.includes('attiva il meteo pioggia')) return 'rain';
  if (txt.includes('attiva il meteo sole')) return 'sunny';
  if (txt.includes('attiva il meteo tempesta di sabbia')) return 'sandstorm';
  if (txt.includes('attiva il meteo neve') || txt.includes('attiva meteo neve')) return 'snow';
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
  context?: WeatherFieldContext,
): number {
  const effectiveWeather = getEffectiveWeatherForPokemon(weather, context);
  if (effectiveWeather === 'harsh-sunlight' && moveType === 'Fire') return 2;
  if (effectiveWeather === 'heavy-rain' && moveType === 'Water') return 2;
  if (effectiveWeather === 'strong-winds' && moveType === 'Flying') return 2;
  if (effectiveWeather === 'sunny' && moveType === 'Fire') return 1;
  if (effectiveWeather === 'rain' && moveType === 'Water') return 1;
  if (effectiveWeather === 'snow' && moveType === 'Ice') return 1;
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
  context?: WeatherFieldContext,
): number {
  const effectiveWeather = getEffectiveWeatherForPokemon(weather, context);
  if (effectiveWeather === 'sunny' && moveType === 'Water') return 1;
  if (effectiveWeather === 'rain' && moveType === 'Fire') return 1;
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
  options?: WeatherFieldContext,
): { blocked: boolean; blockedReason?: string } {
  if (options?.masterOverride) {
    return { blocked: false };
  }
  const effectiveWeather = getEffectiveWeatherForPokemon(weather, options);
  if (effectiveWeather === 'harsh-sunlight' && moveType === 'Water') {
    return {
      blocked: true,
      blockedReason:
        'Meteo Desertico: le mosse di Tipo Acqua evaporano e falliscono automaticamente (usa Override Master per aggirare).',
    };
  }
  if (effectiveWeather === 'heavy-rain' && moveType === 'Fire') {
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
export function doesWeatherRemoveFlyingWeaknesses(
  weather?: WeatherId,
  context?: WeatherFieldContext,
): boolean {
  return getEffectiveWeatherForPokemon(weather, context) === 'strong-winds';
}

/**
 * Corebook v3.0 ITA [p. 93]:
 * Neve e Bufera conferiscono +1 Dado Opportunità ai tiri per Congelare.
 */
export function getWeatherFreezeChanceBonus(
  weather?: WeatherId,
  context?: WeatherFieldContext,
): number {
  const effectiveWeather = getEffectiveWeatherForPokemon(weather, context);
  return effectiveWeather === 'snow' || effectiveWeather === 'hail' ? 1 : 0;
}

/**
 * Corebook v3.0 ITA [p. 88, 93]:
 * Blocco di ghiaccio standard: 5 PS, Difesa 2.
 * Sotto Neve: 7 PS, Difesa 3.
 */
export function getFreezeIceBlockStats(
  weather?: WeatherId,
  context?: WeatherFieldContext,
): {
  maxHp: number;
  defense: number;
} {
  if (getEffectiveWeatherForPokemon(weather, context) === 'snow') {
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
  options?: WeatherFieldContext,
): { blocked: boolean; blockedReason?: string } {
  if (!weather || weather === 'none' || options?.masterOverride) {
    return { blocked: false };
  }
  const effectiveWeather = getEffectiveWeatherForPokemon(weather, options);
  if (effectiveWeather === 'none') {
    return { blocked: false };
  }
  if (isSunnyWeather(effectiveWeather) && statusId === 'frozen') {
    return {
      blocked: true,
      blockedReason: `${WEATHER_LABELS_IT[effectiveWeather]}: impedisce il Congelamento (usa Override Master per aggirare).`,
    };
  }
  if (
    effectiveWeather === 'heavy-rain' &&
    (statusId === 'burn1' || statusId === 'burn2' || statusId === 'burn3')
  ) {
    return {
      blocked: true,
      blockedReason: `${WEATHER_LABELS_IT[effectiveWeather]}: impedisce ogni grado di Bruciatura (usa Override Master per aggirare).`,
    };
  }
  if (
    effectiveWeather === 'rain' &&
    (statusId === 'burn2' || statusId === 'burn3')
  ) {
    return {
      blocked: true,
      blockedReason: `${WEATHER_LABELS_IT[effectiveWeather]}: impedisce Bruciatura di 2° e 3° grado (usa Override Master per aggirare).`,
    };
  }
  return { blocked: false };
}

/**
 * Corebook v3.0 ITA [p. 93-94, 584]:
 * Gerarchia di sovrascrittura dei Meteo Estremi & Riparo (Air Lock):
 * - Riparo: se non è attivo alcun Meteo, impedisce l'attivazione di nuovi Meteo da Mosse o Abilità.
 * - Desertico ('harsh-sunlight') può essere sostituito solo da Temporale ('heavy-rain') o Vento Misterioso ('strong-winds').
 * - Temporale ('heavy-rain') può essere sostituito solo da Desertico ('harsh-sunlight') o Vento Misterioso ('strong-winds').
 * - Vento Misterioso ('strong-winds') non può essere sostituito da nessun altro meteo.
 * - Rimozione ('none') o Override Master sono sempre consentiti.
 */
export function canOverwriteWeather(
  current: WeatherId | undefined,
  next: WeatherId,
  options?: {
    masterOverride?: boolean;
    activePokemon?: readonly (WeatherContextPokemon | null | undefined)[];
  },
): { allowed: boolean; reasonIt?: string } {
  if (
    typeof next !== 'string' ||
    !Object.prototype.hasOwnProperty.call(WEATHER_LABELS_IT, next)
  ) {
    return {
      allowed: false,
      reasonIt: 'Condizione Meteo non valida.',
    };
  }
  if (options?.masterOverride) {
    return { allowed: true };
  }
  if (
    (!current || current === 'none') &&
    next !== 'none' &&
    hasAirLockOnField(options?.activePokemon)
  ) {
    return {
      allowed: false,
      reasonIt: `Riparo: nessun Meteo (${WEATHER_LABELS_IT[next]}) può essere attivato da Mosse o Abilità finché Riparo è in campo (usa Override Master per aggirare).`,
    };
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
  > &
    Partial<
      Pick<
        PokemonInstance,
        'heldItem' | 'itemKnockedOff' | 'itemConsumedInBattle'
      >
    >,
  effectiveTypes: readonly PokemonType[],
  rng: () => number = Math.random,
  options?: {
    masterOverride?: boolean;
    vitalityOverride?: number;
    dexterityOverride?: number;
    activePokemon?: readonly (WeatherContextPokemon | null | undefined)[];
    itemsMap?: Record<string, ItemData>;
  },
): ExtremeWeatherStartOfRoundHazardResult {
  const fieldContext = buildWeatherAbilityFieldContext(
    pokemon,
    options?.activePokemon,
  );
  if (
    options?.masterOverride ||
    pokemon.currentHp <= 0 ||
    isImmuneToIndirectDamage(pokemon, fieldContext)
  ) {
    return { triggered: false, checked: false, damage: 0 };
  }

  const effectiveWeather = getEffectiveWeatherForPokemon(weather, {
    subject: pokemon,
    activePokemon: options?.activePokemon,
    itemsMap: options?.itemsMap,
  });

  if (!isExtremeWeather(effectiveWeather)) {
    return { triggered: false, checked: false, damage: 0 };
  }

  if (effectiveWeather === 'harsh-sunlight') {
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
      ? `☀️ ${WEATHER_LABELS_IT[effectiveWeather]} (${pokemon.nickname}): prova Vitalità (${statValue} d6) → ${diceRoll.successes} succ. (< 2) → subisce 2 danni Fuoco!`
      : `☀️ ${WEATHER_LABELS_IT[effectiveWeather]} (${pokemon.nickname}): prova Vitalità (${statValue} d6) → ${diceRoll.successes} succ. → resiste al calore.`;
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

  if (effectiveWeather === 'heavy-rain') {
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
      ? `⛈️ ${WEATHER_LABELS_IT[effectiveWeather]} (${pokemon.nickname}): prova Vitalità (${statValue} d6) → ${diceRoll.successes} succ. (< 2) → subisce 2 danni Acqua!`
      : `⛈️ ${WEATHER_LABELS_IT[effectiveWeather]} (${pokemon.nickname}): prova Vitalità (${statValue} d6) → ${diceRoll.successes} succ. → resiste alla pioggia torrenziale.`;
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
  const effectiveAb = normalizedAbilityId(pokemon, fieldContext);
  const hasLevitate =
    effectiveAb === 'levitate' || effectiveAb === 'levitazione';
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
    ? `🌪️ ${WEATHER_LABELS_IT[effectiveWeather]} (${pokemon.nickname}): prova Destrezza (${statValue} d6) → ${diceRoll.successes} succ. (< 2) → subisce 2 danni Neutrali!`
    : `🌪️ ${WEATHER_LABELS_IT[effectiveWeather]} (${pokemon.nickname}): prova Destrezza (${statValue} d6) → ${diceRoll.successes} succ. → resiste alle raffiche.`;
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
        'currentHp' | 'heldItem' | 'itemKnockedOff' | 'itemConsumedInBattle'
      >
    >,
  effectiveTypes: readonly PokemonType[],
  options?: {
    hasSpecies?: boolean;
    itemsMap?: Record<string, ItemData>;
    cover?: CoverLevel;
    activePokemon?: readonly (WeatherContextPokemon | null | undefined)[];
  },
): { damage: number; eventIt?: string } {
  const effectiveWeather = getEffectiveWeatherForPokemon(weather, {
    subject: pokemon,
    activePokemon: options?.activePokemon,
    itemsMap: options?.itemsMap,
  });
  if (
    !options?.hasSpecies ||
    effectiveWeather === 'none' ||
    options.cover === 'full'
  ) {
    return { damage: 0 };
  }
  const fieldContext = buildWeatherAbilityFieldContext(
    pokemon,
    options?.activePokemon,
  );
  const magicGuard = isImmuneToIndirectDamage(pokemon, fieldContext);
  const effectiveAb = getEffectiveAbilityId(pokemon, fieldContext);
  const hasOvercoat = effectiveAb === 'copricapo';
  if (magicGuard || hasOvercoat) {
    return { damage: 0 };
  }

  if (effectiveWeather === 'sandstorm') {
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

  if (effectiveWeather === 'hail') {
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
