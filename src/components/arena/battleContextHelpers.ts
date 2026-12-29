import type {
  ActiveTransformation,
  ItemData,
  MoveData,
  PokemonInstance,
  PokemonSpecies,
  PokemonType,
  StatusAilmentId,
  TerrainId,
  TimeOfDayId,
  WeatherId,
} from '../../types';
import type { AbilityFieldContext } from '../../engine/abilities';
import {
  resolveBattleHealWithCap,
  resolveMoveHealAmount,
  type BattleHealCapResult,
} from '../../engine/arenaActionRules';
import { getEffectiveMoveType } from '../../engine/moveFormulas';
import {
  inflictStatus,
  type InflictStatusOptions,
  type InflictStatusResult,
} from '../../engine/statuses';
import {
  getLocalizedMoveName,
  translate,
  type AppLanguage,
} from '../../i18n';

export interface BattleResolutionContext {
  terrain: TerrainId;
  weather: WeatherId;
  activeTransform?: ActiveTransformation | null;
  attackerAbility?:
    | string
    | Pick<PokemonInstance, 'abilityId' | 'volatileAbilityId'>;
  masterOverride?: boolean;
  timeOfDay?: TimeOfDayId;
  itemsMap?: Record<string, ItemData>;
  sourcePokemon?: Pick<PokemonInstance, 'nickname'>;
  disabledMoveId?: string;
  isSelfInflicted?: boolean;
  fieldContext?: AbilityFieldContext;
}

export interface BuildBattleContextInput {
  terrain?: TerrainId | null;
  weather?: WeatherId | null;
  activeTransform?: ActiveTransformation | null;
  attackerAbility?:
    | string
    | Pick<PokemonInstance, 'abilityId' | 'volatileAbilityId'>;
  masterOverride?: boolean;
  timeOfDay?: TimeOfDayId;
  itemsMap?: Record<string, ItemData>;
  sourcePokemon?: Pick<PokemonInstance, 'nickname'>;
  disabledMoveId?: string;
  isSelfInflicted?: boolean;
  fieldContext?: AbilityFieldContext;
}

/**
 * Builds a normalized BattleResolutionContext requiring explicit terrain and
 * weather defaults so Arena and Live Room callers never omit battlefield state.
 */
export function buildBattleContext(
  input: BuildBattleContextInput,
): BattleResolutionContext {
  const terrain: TerrainId = input.terrain ?? 'none';
  const weather: WeatherId = input.weather ?? input.fieldContext?.weather ?? 'none';
  return {
    terrain,
    weather,
    ...(input.activeTransform !== undefined
      ? { activeTransform: input.activeTransform }
      : {}),
    ...(input.attackerAbility !== undefined
      ? { attackerAbility: input.attackerAbility }
      : {}),
    ...(input.masterOverride !== undefined
      ? { masterOverride: input.masterOverride }
      : {}),
    ...(input.timeOfDay !== undefined ? { timeOfDay: input.timeOfDay } : {}),
    ...(input.itemsMap !== undefined ? { itemsMap: input.itemsMap } : {}),
    ...(input.sourcePokemon !== undefined
      ? { sourcePokemon: input.sourcePokemon }
      : {}),
    ...(input.disabledMoveId !== undefined
      ? { disabledMoveId: input.disabledMoveId }
      : {}),
    ...(input.isSelfInflicted !== undefined
      ? { isSelfInflicted: input.isSelfInflicted }
      : {}),
    ...(input.fieldContext !== undefined
      ? { fieldContext: input.fieldContext }
      : {}),
  };
}

/**
 * Routes status infliction through `inflictStatus` with a required
 * `BattleResolutionContext` so Campo Nebbioso, Campo Elettrico,
 * Teracristallizzazione, weather abilities, Rompiforma, and Master Override
 * are consistently enforced.
 */
export function applyStatusEffect(
  pokemon: PokemonInstance,
  species: PokemonSpecies,
  statusId: StatusAilmentId,
  context: BattleResolutionContext,
): InflictStatusResult {
  const options: InflictStatusOptions = {
    terrain: context.terrain,
    weather: context.weather,
    ...(context.activeTransform ? { activeTransform: context.activeTransform } : {}),
    ...(context.attackerAbility !== undefined
      ? { attackerAbility: context.attackerAbility }
      : {}),
    ...(context.masterOverride !== undefined
      ? { masterOverride: context.masterOverride }
      : {}),
    ...(context.itemsMap !== undefined ? { itemsMap: context.itemsMap } : {}),
    ...(context.sourcePokemon !== undefined
      ? { sourcePokemon: context.sourcePokemon }
      : {}),
    ...(context.disabledMoveId !== undefined
      ? { disabledMoveId: context.disabledMoveId }
      : {}),
    ...(context.isSelfInflicted !== undefined
      ? { isSelfInflicted: context.isSelfInflicted }
      : {}),
    ...(context.fieldContext !== undefined
      ? { fieldContext: context.fieldContext }
      : {}),
  };
  return inflictStatus(pokemon, species, statusId, options);
}

/**
 * Resolves a move's effective type using active weather, terrain, and
 * Terastallization transform (Corebook v3.0: Palla Clima, Campopulsar [p. 504],
 * Terascoppio & Teracluster [p. 520, 624]).
 */
export function resolveEffectiveMoveTypeWithContext(
  move: Pick<MoveData, 'id' | 'type'>,
  context: Pick<
    BattleResolutionContext,
    'weather' | 'terrain' | 'activeTransform'
  >,
): PokemonType {
  return getEffectiveMoveType(
    move,
    context.weather,
    context.terrain,
    context.activeTransform,
  );
}

export interface ApplyMoveHealingParams {
  pokemon: PokemonInstance;
  maxHp: number;
  move: Pick<MoveData, 'id' | 'name' | 'nameIt' | 'healHp'>;
  context: Pick<BattleResolutionContext, 'weather' | 'timeOfDay' | 'masterOverride'>;
  sourceLabelIt?: string;
  isOfficialException?: boolean;
  lang?: AppLanguage;
}

/**
 * Corebook v3.0 ITA [pp. 77, 82, 484, 487, 512, 528]:
 * Resolves a healing move's HP amount (including Sintesi, Mattindoro,
 * Lucelunare weather/night scaling) and applies the 3 HP/Round battle cap,
 * automatically marking Cura Completa heals (>= 5 HP, e.g. Riposo or boosted
 * Sintesi/Mattindoro/Lucelunare) as an official exception.
 */
export function applyMoveHealing(
  params: ApplyMoveHealingParams,
): BattleHealCapResult {
  const { pokemon, maxHp, move, context, sourceLabelIt, lang } = params;
  const requestedHealHp = resolveMoveHealAmount(move, context.weather, {
    ...(context.timeOfDay ? { timeOfDay: context.timeOfDay } : {}),
  });
  const isOfficialException =
    params.isOfficialException !== undefined
      ? params.isOfficialException
      : requestedHealHp >= 5;

  return resolveBattleHealWithCap({
    pokemon,
    maxHp,
    requestedHealHp,
    sourceLabelIt: sourceLabelIt ?? getLocalizedMoveName(move, lang),
    isOfficialException,
    masterOverride: Boolean(context.masterOverride),
  });
}

export interface ApplyPostMoveHealingParams {
  pokemon: PokemonInstance;
  maxHp: number;
  requestedHealHp: number;
  context: Pick<BattleResolutionContext, 'masterOverride'>;
  sourceLabelIt?: string;
  lang?: AppLanguage;
}

/**
 * Corebook v3.0 ITA [p. 77]:
 * Applies post-move heals (Drain, Conchinella, Malcomune) through the
 * 3 HP/Round battle cap with soft warnings and Master override support.
 */
export function applyPostMoveHealing(
  params: ApplyPostMoveHealingParams,
): BattleHealCapResult {
  return resolveBattleHealWithCap({
    pokemon: params.pokemon,
    maxHp: params.maxHp,
    requestedHealHp: params.requestedHealHp,
    sourceLabelIt:
      params.sourceLabelIt ??
      translate('arena.ctx.drain', undefined, params.lang),
    isOfficialException: false,
    masterOverride: Boolean(params.context.masterOverride),
  });
}

export interface ApplyPainSplitNeutralDamageResult {
  updatedDefender: PokemonInstance;
  appliedDamage: number;
  noteIt?: string;
}

/**
 * Corebook v3.0 ITA [p. 511] — Malcomune:
 * Applies neutral damage to the target, clamped so target HP never drops below 1 PS.
 */
export function applyPainSplitNeutralDamage(
  defender: PokemonInstance,
  neutralDamage: number | undefined,
  lang?: AppLanguage,
): ApplyPainSplitNeutralDamageResult {
  const safeDamage = Math.max(0, Math.floor(neutralDamage ?? 0));
  if (safeDamage <= 0 || defender.currentHp <= 1) {
    return {
      updatedDefender: defender,
      appliedDamage: 0,
    };
  }
  const nextHp = Math.max(1, defender.currentHp - safeDamage);
  const appliedDamage = Math.max(0, defender.currentHp - nextHp);
  if (appliedDamage <= 0) {
    return {
      updatedDefender: defender,
      appliedDamage: 0,
    };
  }
  return {
    updatedDefender: {
      ...defender,
      currentHp: nextHp,
    },
    appliedDamage,
    noteIt: translate(
      appliedDamage === 1 ? 'arena.ctx.painSplit1' : 'arena.ctx.painSplitN',
      {
        name: defender.nickname,
        damage: appliedDamage,
        hp: nextHp,
      },
      lang,
    ),
  };
}
