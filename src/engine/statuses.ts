import {
  advanceIceFaceEndOfRound,
  checkStatusImmunityByAbility,
  createBattleResolutionContext,
  getDefenderEffectiveAbilityForAttack,
  getEffectiveAbilityId,
  hasAbility,
  isComatoseAbilityActive,
  isFullEffectBypassAbility,
  isImmuneToIndirectDamage,
  type AbilityFieldContext,
  type BattleResolutionContext,
} from './abilities';
import { resolveBattleHealWithCap } from './battleHealCap';
import { rollChanceDice, rollDicePool, type DiceRollResult } from './dice';
import {
  checkDestinyKnotReflection,
  getHeldItemEffect,
  hasPhysicalHeldItem,
  isHeldItemActive,
} from './heldItems';
import {
  calculateDerivedStats,
  getEffectivePhysicalAttribute,
  getRankConfig,
} from './ranks';
import { checkTerrainStatusImmunity } from './terrain';
import { checkMaxImmunity } from './transformations';
import {
  FREEZE_ICE_BLOCK_DEFENSE,
  FREEZE_ICE_BLOCK_MAX_HP,
  SNOW_FREEZE_ICE_BLOCK_DEFENSE,
  SNOW_FREEZE_ICE_BLOCK_MAX_HP,
  checkWeatherStatusImmunity,
  getEffectiveWeatherForPokemon,
  getFreezeIceBlockStats,
  getWeatherEndOfRoundDamage,
  isRainWeather,
  isSnowOrHailWeather,
  isSunnyWeather,
  type WeatherContextPokemon,
  type WeatherFieldContext,
} from './weather';
import type {
  ActiveStatus,
  ActiveTransformation,
  CoverLevel,
  DefenseRuleMode,
  ItemData,
  MoveData,
  PokemonInstance,
  PokemonSpecies,
  PokemonType,
  StatusAilmentId,
  TerrainId,
  WeatherId,
} from '../types';

export {
  FREEZE_ICE_BLOCK_DEFENSE,
  FREEZE_ICE_BLOCK_MAX_HP,
  SNOW_FREEZE_ICE_BLOCK_DEFENSE,
  SNOW_FREEZE_ICE_BLOCK_MAX_HP,
};

export const STATUS_LABELS_IT: Record<StatusAilmentId, string> = {
  burn1: 'Bruciatura 1°',
  burn2: 'Bruciatura 2°',
  burn3: 'Bruciatura 3°',
  paralysis: 'Paralisi',
  poison: 'Avvelenamento',
  badlyPoisoned: 'Intossicazione',
  sleep: 'Sonno',
  confusion: 'Confusione',
  frozen: 'Congelamento',
  infatuation: 'Infatuazione',
  disabled: 'Inibizione',
};

export function getConfusionRemovedSuccesses(
  rank: PokemonInstance['rank'],
): number {
  const tier = getRankConfig(rank).tier;
  if (tier <= 3) return 1;
  if (tier <= 6) return 2;
  return 3;
}

export function getConfusionPenaltyIfActive(pokemon: PokemonInstance): number {
  const confused = (pokemon.statuses ?? []).some((s) => s.id === 'confusion');
  return confused ? getConfusionRemovedSuccesses(pokemon.rank) : 0;
}

export const TEMPORARY_STATUS_IDS: ReadonlySet<StatusAilmentId> =
  new Set<StatusAilmentId>(['confusion', 'disabled', 'infatuation']);

export function isTemporaryStatus(statusId: StatusAilmentId): boolean {
  return TEMPORARY_STATUS_IDS.has(statusId);
}

export function hasPermanentStatusProblem(
  statuses: readonly ActiveStatus[] | undefined,
): boolean {
  return (statuses ?? []).some((s) => !isTemporaryStatus(s.id));
}

/**
 * Corebook v3.0 [p. 588]: Sonno Assoluto (comatose) treats the holder as always
 * afflicted by Sleep without suffering Sleep action penalties.
 */
export function hasEffectiveSleepStatus(
  pokemon: Pick<PokemonInstance, 'statuses' | 'abilityId' | 'volatileAbilityId'>,
  fieldContext?: AbilityFieldContext,
): boolean {
  if (isComatoseAbilityActive(pokemon, fieldContext)) return true;
  return (pokemon.statuses ?? []).some((s) => s.id === 'sleep');
}

export function hasSleepActionPenalty(
  pokemon: Pick<PokemonInstance, 'statuses' | 'abilityId' | 'volatileAbilityId'>,
  fieldContext?: AbilityFieldContext,
): boolean {
  if (isComatoseAbilityActive(pokemon, fieldContext)) return false;
  return (pokemon.statuses ?? []).some((s) => s.id === 'sleep');
}

export function getEffectiveStatusTypes(
  species: PokemonSpecies,
  activeTransform?: ActiveTransformation,
): PokemonType[] {
  if (
    activeTransform?.kind === 'terastallize' &&
    activeTransform.teraType
  ) {
    return [activeTransform.teraType];
  }
  return species.types;
}

export function isImmuneToStatus(
  species: PokemonSpecies,
  statusId: StatusAilmentId,
  activeTransform?: ActiveTransformation,
): boolean {
  return isTargetImmuneToStatusByType(
    getEffectiveStatusTypes(species, activeTransform),
    statusId,
  );
}

function getInflictionDamage(statusId: StatusAilmentId): number {
  switch (statusId) {
    case 'burn1':
      return 1;
    case 'burn2':
      return 2;
    case 'burn3':
      return 3;
    case 'poison':
    case 'badlyPoisoned':
      return 2;
    default:
      return 0;
  }
}

export interface InflictStatusOptions {
  attackerAbility?:
    | string
    | Pick<PokemonInstance, 'abilityId' | 'volatileAbilityId'>;
  sourcePokemon?: Pick<PokemonInstance, 'nickname'>;
  itemsMap?: Record<string, ItemData>;
  weather?: WeatherId;
  terrain?: TerrainId;
  activeTransform?: ActiveTransformation;
  masterOverride?: boolean;
  disabledMoveId?: string;
  fromRest?: boolean;
  isSelfInflicted?: boolean;
  fieldContext?: AbilityFieldContext;
  activePokemon?: readonly (PokemonInstance | null | undefined)[];
  battleContext?: BattleResolutionContext;
}

export interface InflictStatusResult {
  applied: boolean;
  updatedPokemon: PokemonInstance;
  appliedId: StatusAilmentId | null;
  immediateDamage: number;
  blockedReason?: string;
  warningIt?: string;
  reflectedInfatuation?: boolean;
  reflectedInfatuationLogIt?: string;
}

export function inflictStatus(
  pokemon: PokemonInstance,
  species: PokemonSpecies,
  statusId: StatusAilmentId,
  options?: InflictStatusOptions,
): InflictStatusResult {
  const battleCtx =
    options?.battleContext ??
    createBattleResolutionContext({
      activePokemon: options?.activePokemon,
      fieldContext: options?.fieldContext,
      itemsMap: options?.itemsMap,
      weather: options?.weather,
      terrain: options?.terrain,
      activeTransform: options?.activeTransform,
      masterOverride: options?.masterOverride,
    });
  const effectiveMasterOverride =
    options?.masterOverride ?? battleCtx.masterOverride;
  const effectiveItemsMap = options?.itemsMap ?? battleCtx.itemsMap;
  const effectiveTerrain = options?.terrain ?? battleCtx.terrain;
  const effectiveActiveTransform =
    options?.activeTransform ?? battleCtx.activeTransform ?? undefined;

  let masterOverrideWarningIt: string | undefined;
  if (pokemon.currentHp <= 0) {
    if (!effectiveMasterOverride) {
      return {
        applied: false,
        updatedPokemon: pokemon,
        appliedId: null,
        immediateDamage: 0,
        blockedReason: `${pokemon.nickname} è già K.O. e non può subire ${STATUS_LABELS_IT[statusId]}.`,
      };
    }
    masterOverrideWarningIt = `Override Master: ${STATUS_LABELS_IT[statusId]} applicato nonostante K.O.`;
  }
  const attackerFieldCtx =
    options?.attackerAbility && typeof options.attackerAbility === 'object'
      ? battleCtx.forSubject(options.attackerAbility)
      : battleCtx.activePokemon.length > 0
        ? { opponents: battleCtx.activePokemon }
        : options?.fieldContext;
  const bypassTypeStatusImmunity =
    Boolean(effectiveMasterOverride) ||
    isFullEffectBypassAbility(options?.attackerAbility, attackerFieldCtx);
  if (
    !bypassTypeStatusImmunity &&
    isImmuneToStatus(species, statusId, effectiveActiveTransform)
  ) {
    return {
      applied: false,
      updatedPokemon: pokemon,
      appliedId: null,
      immediateDamage: 0,
      blockedReason: `${pokemon.nickname} è immune a ${STATUS_LABELS_IT[statusId]} per il proprio Tipo.`,
    };
  }
  if (
    effectiveMasterOverride &&
    isImmuneToStatus(species, statusId, effectiveActiveTransform)
  ) {
    masterOverrideWarningIt = `Override Master: immunità di Tipo a ${STATUS_LABELS_IT[statusId]} ignorata.`;
  }
  const resolvedSubject = battleCtx.resolveSubject(
    pokemon,
    options?.fieldContext ?? battleCtx.baseFieldContext,
  );
  const resolvedFieldCtx = resolvedSubject.fieldContext;
  const effectiveWeather = resolvedSubject.effectiveWeather;
  const weatherCtx = resolvedSubject.weatherContext;
  const abImmunity = checkStatusImmunityByAbility(pokemon, statusId, {
    attackerAbility: options?.attackerAbility,
    weather: effectiveWeather,
    isSelfInflicted: options?.isSelfInflicted,
    fieldContext: resolvedFieldCtx,
  });
  if (abImmunity.immune) {
    if (!effectiveMasterOverride) {
      return {
        applied: false,
        updatedPokemon: pokemon,
        appliedId: null,
        immediateDamage: 0,
        blockedReason:
          abImmunity.reasonIt ??
          `${pokemon.nickname} è immune a ${STATUS_LABELS_IT[statusId]} per la propria Abilità.`,
      };
    }
    masterOverrideWarningIt = `Override Master: immunità da Abilità a ${STATUS_LABELS_IT[statusId]} ignorata.`;
  }

  const terrainImm = checkTerrainStatusImmunity(
    effectiveTerrain,
    pokemon,
    species,
    statusId,
    {
      activeTransform: effectiveActiveTransform,
      itemsMap: effectiveItemsMap,
      fieldContext: resolvedFieldCtx,
      masterOverride: effectiveMasterOverride,
    },
  );
  if (terrainImm.blocked) {
    return {
      applied: false,
      updatedPokemon: pokemon,
      appliedId: null,
      immediateDamage: 0,
      blockedReason: terrainImm.blockedReason,
    };
  }

  let maxWarningIt: string | undefined;
  if (statusId === 'infatuation') {
    const maxInfat = checkMaxImmunity(options?.activeTransform, 'infatuation', {
      masterOverride: options?.masterOverride,
      targetName: pokemon.nickname,
    });
    if (maxInfat.blocked) {
      return {
        applied: false,
        updatedPokemon: pokemon,
        appliedId: null,
        immediateDamage: 0,
        blockedReason: maxInfat.reasonIt,
      };
    }
    if (maxInfat.overriddenByMaster && maxInfat.warningIt) {
      maxWarningIt = maxInfat.warningIt;
    }
  }

  let nextStatuses: ActiveStatus[] = [...pokemon.statuses];
  let targetId = statusId;

  const hasBurn1 = nextStatuses.some((s) => s.id === 'burn1');
  const hasBurn2 = nextStatuses.some((s) => s.id === 'burn2');
  const hasBurn3 = nextStatuses.some((s) => s.id === 'burn3');

  if (statusId === 'burn1' || statusId === 'burn2' || statusId === 'burn3') {
    if (hasBurn3) {
      return {
        applied: false,
        updatedPokemon: pokemon,
        appliedId: null,
        immediateDamage: 0,
        blockedReason: `${pokemon.nickname} ha già ${STATUS_LABELS_IT.burn3} al grado massimo.`,
      };
    }
    if (hasBurn2) {
      targetId = 'burn3';
    } else if (hasBurn1 && statusId === 'burn1') {
      targetId = 'burn2';
    } else if (hasBurn1 && statusId === 'burn2') {
      targetId = 'burn3';
    }

    const weatherImm = checkWeatherStatusImmunity(
      options?.weather,
      targetId,
      weatherCtx,
    );
    if (weatherImm.blocked) {
      return {
        applied: false,
        updatedPokemon: pokemon,
        appliedId: null,
        immediateDamage: 0,
        blockedReason: weatherImm.blockedReason,
      };
    }

    nextStatuses = nextStatuses.filter(
      (s) => s.id !== 'burn1' && s.id !== 'burn2' && s.id !== 'burn3',
    );
    nextStatuses.push({ id: targetId, roundsElapsed: 0, treatmentSuccesses: 0 });
  } else if (statusId === 'poison' || statusId === 'badlyPoisoned') {
    const hasPoison = nextStatuses.some((s) => s.id === 'poison');
    const hasBadly = nextStatuses.some((s) => s.id === 'badlyPoisoned');
    if (hasBadly) {
      return {
        applied: false,
        updatedPokemon: pokemon,
        appliedId: null,
        immediateDamage: 0,
        blockedReason: `${pokemon.nickname} ha già ${STATUS_LABELS_IT.badlyPoisoned} al grado massimo.`,
      };
    }
    if (hasPoison) {
      targetId = 'badlyPoisoned';
    }
    nextStatuses = nextStatuses.filter(
      (s) => s.id !== 'poison' && s.id !== 'badlyPoisoned',
    );
    nextStatuses.push({ id: targetId, roundsElapsed: 0, treatmentSuccesses: 0 });
  } else {
    const weatherImm = checkWeatherStatusImmunity(
      options?.weather,
      statusId,
      weatherCtx,
    );
    if (weatherImm.blocked) {
      return {
        applied: false,
        updatedPokemon: pokemon,
        appliedId: null,
        immediateDamage: 0,
        blockedReason: weatherImm.blockedReason,
      };
    }

    if (statusId === 'disabled') {
      const existingDisabled = nextStatuses.find((s) => s.id === 'disabled');
      if (existingDisabled) {
        if (
          !options?.disabledMoveId ||
          existingDisabled.disabledMoveId === options.disabledMoveId
        ) {
          return {
            applied: false,
            updatedPokemon: pokemon,
            appliedId: null,
            immediateDamage: 0,
            blockedReason: `${pokemon.nickname} è già affetto da ${STATUS_LABELS_IT[statusId]}.`,
          };
        }
        nextStatuses = nextStatuses.filter((s) => s.id !== 'disabled');
      }
      nextStatuses.push({
        id: 'disabled',
        roundsElapsed: 0,
        treatmentSuccesses: 0,
        ...(options?.disabledMoveId
          ? { disabledMoveId: options.disabledMoveId }
          : {}),
      });
    } else {
      if (nextStatuses.some((s) => s.id === statusId)) {
        return {
          applied: false,
          updatedPokemon: pokemon,
          appliedId: null,
          immediateDamage: 0,
          blockedReason: `${pokemon.nickname} è già affetto da ${STATUS_LABELS_IT[statusId]}.`,
        };
      }
      if (statusId === 'frozen') {
        const iceStats = getFreezeIceBlockStats(options?.weather, weatherCtx);
        nextStatuses.push({
          id: 'frozen',
          roundsElapsed: 0,
          treatmentSuccesses: 0,
          iceBlockHp: iceStats.maxHp,
        });
      } else if (statusId === 'sleep' && options?.fromRest) {
        nextStatuses.push({
          id: 'sleep',
          roundsElapsed: 0,
          treatmentSuccesses: 0,
          fromRest: true,
        });
      } else {
        nextStatuses.push({ id: statusId, roundsElapsed: 0, treatmentSuccesses: 0 });
      }
    }
  }

  const effectiveAb = getEffectiveAbilityId(pokemon, resolvedFieldCtx);
  const defenderBurnAb = options?.attackerAbility
    ? getDefenderEffectiveAbilityForAttack(
        options.attackerAbility,
        pokemon,
        'full-effect',
        resolvedFieldCtx,
      )
    : effectiveAb;
  const magicGuard = isImmuneToIndirectDamage(pokemon, resolvedFieldCtx);
  const poisonHealImmune =
    effectiveAb === 'velencura' &&
    (targetId === 'poison' || targetId === 'badlyPoisoned');
  const hasHeatproof = effectiveAb === 'antifuoco';
  const hasWaterBubble = defenderBurnAb === 'bolladacqua';

  let immediateDamage = 0;
  if (!magicGuard && !poisonHealImmune) {
    if (
      (hasHeatproof || hasWaterBubble) &&
      (targetId === 'burn1' || targetId === 'burn2')
    ) {
      immediateDamage = 0;
    } else if (hasHeatproof && targetId === 'burn3') {
      immediateDamage = 3;
    } else {
      immediateDamage = getInflictionDamage(targetId);
    }
  }
  const nextHp = Math.max(0, pokemon.currentHp - immediateDamage);

  const warningIt = [masterOverrideWarningIt, maxWarningIt]
    .filter(Boolean)
    .join(' ');

  const destinyKnotRes =
    targetId === 'infatuation' &&
    options?.sourcePokemon &&
    !options?.isSelfInflicted
      ? checkDestinyKnotReflection(
          pokemon,
          options.sourcePokemon,
          options.itemsMap,
        )
      : undefined;

  return {
    applied: true,
    updatedPokemon: {
      ...pokemon,
      currentHp: nextHp,
      statuses: nextStatuses,
    },
    appliedId: targetId,
    immediateDamage,
    ...(warningIt ? { warningIt } : {}),
    ...(destinyKnotRes?.reflected
      ? {
          reflectedInfatuation: true,
          ...(destinyKnotRes.logText
            ? { reflectedInfatuationLogIt: destinyKnotRes.logText }
            : {}),
        }
      : {}),
  };
}

export function processEndOfRoundStatuses(
  pokemon: PokemonInstance,
  species?: PokemonSpecies,
  defenseMode: DefenseRuleMode = 'videogame',
  options?: {
    weather?: WeatherId;
    terrain?: TerrainId;
    grassyTerrainAppliesToSide?: boolean;
    rng?: () => number;
    activeTransform?: ActiveTransformation;
    itemsMap?: Record<string, ItemData>;
    cover?: CoverLevel;
    activePokemon?: readonly (PokemonInstance | null | undefined)[];
    opposingPokemon?: readonly (PokemonInstance | null | undefined)[];
    masterOverride?: boolean;
  },
): {
  updatedPokemon: PokemonInstance;
  totalDamage: number;
  leechSeedHealForOpponent?: number;
  speedBoostTriggered?: boolean;
  perishSongFainted?: boolean;
  shedSkinCuredStatus?: StatusAilmentId;
  events: string[];
} {
  if (pokemon.currentHp <= 0) {
    return {
      updatedPokemon: pokemon,
      totalDamage: 0,
      events: [],
    };
  }

  let totalDamage = 0;
  let poisonHealTicks = 0;
  let leechSeedHealForOpponent = 0;
  let speedBoostTriggered = false;
  let perishSongFainted = false;
  let shedSkinCuredStatus: StatusAilmentId | undefined;
  const events: string[] = [];
  const rng = options?.rng ?? Math.random;
  const effectiveWeather = getEffectiveWeatherForPokemon(options?.weather, {
    subject: pokemon,
    activePokemon: options?.activePokemon,
    itemsMap: options?.itemsMap,
  });
  const eorOpponents = (options?.opposingPokemon ?? []).filter(
    (m): m is PokemonInstance =>
      m != null && m.currentHp > 0 && m.instanceId !== pokemon.instanceId,
  );
  const eorOpponentIds = new Set(eorOpponents.map((m) => m.instanceId));
  const eorAllies = (options?.activePokemon ?? []).filter(
    (m): m is PokemonInstance =>
      m != null &&
      m.currentHp > 0 &&
      m.instanceId !== pokemon.instanceId &&
      !eorOpponentIds.has(m.instanceId),
  );
  const eorFieldContext: AbilityFieldContext | undefined =
    eorAllies.length > 0 || eorOpponents.length > 0
      ? { allies: eorAllies, opponents: eorOpponents, weather: effectiveWeather }
      : undefined;
  const magicGuard = isImmuneToIndirectDamage(pokemon, eorFieldContext);
  const effectiveAb = getEffectiveAbilityId(pokemon, eorFieldContext);
  const hasHeatproof = effectiveAb === 'antifuoco';
  const hasWaterBubble = effectiveAb === 'bolladacqua';
  const hasPoisonHeal = effectiveAb === 'velencura';
  const hasIceBody = effectiveAb === 'corpogelo';
  const hasDrySkin = effectiveAb === 'dry-skin';
  const hasRainDish = effectiveAb === 'rain-dish';
  const hasSolarPower = effectiveAb === 'solar-power';

  const effectiveTypes: PokemonType[] = species
    ? getEffectiveStatusTypes(species, options?.activeTransform)
    : [];

  const updatedStatuses: ActiveStatus[] = [];
  for (const status of pokemon.statuses) {
    const nextRounds = status.roundsElapsed + 1;
    let tickDamage = 0;
    switch (status.id) {
      case 'burn1':
        tickDamage = hasHeatproof || hasWaterBubble ? 0 : 1;
        break;
      case 'burn2':
        tickDamage = hasHeatproof || hasWaterBubble ? 0 : 2;
        break;
      case 'burn3':
        tickDamage = 3 + status.roundsElapsed;
        break;
      case 'poison':
        tickDamage = hasPoisonHeal ? 0 : 2;
        break;
      case 'badlyPoisoned':
        tickDamage = hasPoisonHeal ? 0 : 2 + status.roundsElapsed;
        break;
      default:
        tickDamage = 0;
    }

    if (
      hasPoisonHeal &&
      (status.id === 'poison' || status.id === 'badlyPoisoned')
    ) {
      poisonHealTicks += 1;
      if (nextRounds >= 3) {
        events.push(
          `${pokemon.nickname} assorbe e guarisce completamente da ${STATUS_LABELS_IT[status.id]} grazie a Velencura (3 Round)!`,
        );
        continue;
      }
    } else if (tickDamage > 0 && !magicGuard) {
      totalDamage += tickDamage;
      events.push(
        `${pokemon.nickname} subisce ${tickDamage} ${
          tickDamage === 1 ? 'danno' : 'danni'
        } da ${STATUS_LABELS_IT[status.id]}.`,
      );
    }

    updatedStatuses.push({
      ...status,
      roundsElapsed: nextRounds,
    });
  }

  // Sandstorm & Hail (Bufera) end-of-round damage (Corebook p. 93)
  const weatherDot = getWeatherEndOfRoundDamage(
    options?.weather,
    pokemon,
    effectiveTypes,
    {
      hasSpecies: Boolean(species),
      itemsMap: options?.itemsMap,
      cover: options?.cover,
      activePokemon: options?.activePokemon,
    },
  );
  if (weatherDot.damage > 0) {
    totalDamage += weatherDot.damage;
    if (weatherDot.eventIt) {
      events.push(weatherDot.eventIt);
    }
  }

  // Dry Skin / Pellearsa under Sunny / Harsh Sunlight
  if (isSunnyWeather(effectiveWeather) && hasDrySkin && !magicGuard) {
    totalDamage += 1;
    events.push(`${pokemon.nickname} subisce 1 danno (Pellearsa sotto Sole Cocente).`);
  }

  // Solar Power / Solarpotere under Sunny / Harsh Sunlight
  if (isSunnyWeather(effectiveWeather) && hasSolarPower && !magicGuard) {
    totalDamage += 1;
    events.push(`${pokemon.nickname} subisce 1 danno (Solarpotere sotto Sole Cocente).`);
  }

  // Parassiseme (Corebook 3.0 ITA [p. 483, 571]: 2 dadi danno neutrale a fine Round, cura l'avversario; colpisce anche Magicscudo)
  if (pokemon.isSeeded) {
    const seedRoll = rollDicePool(2, rng);
    const seedDmg = seedRoll.successes;
    if (seedDmg > 0) {
      totalDamage += seedDmg;
      leechSeedHealForOpponent = seedDmg;
      events.push(
        `${pokemon.nickname} subisce ${seedDmg} ${
          seedDmg === 1 ? 'danno' : 'danni'
        } da Parassiseme (l'avversario recupera ${seedDmg} PS).`,
      );
    } else {
      events.push(`${pokemon.nickname} resiste a Parassiseme questo Round (0 successi su 2 d6).`);
    }
  }

  let nextHp = Math.max(0, pokemon.currentHp - totalDamage);
  let nextStatuses = updatedStatuses;

  // Idratazione (Hydration): cures all statuses at end of Round under Rain / Heavy Rain
  if (
    isRainWeather(effectiveWeather) &&
    effectiveAb === 'idratazione' &&
    nextStatuses.length > 0 &&
    nextHp > 0
  ) {
    nextStatuses = [];
    events.push(`${pokemon.nickname} cura tutti gli stati (Idratazione sotto Pioggia).`);
  }

  // Muta (Shed Skin) — Corebook v3.0 ITA [p. 575]:
  // Alla Fine del Round, se questo Pokémon ha un Problema/Condizione di Stato,
  // tira 3 Dadi Opportunità per curarlo (uno a caso se affetto da più stati).
  if (
    hasAbility(effectiveAb, 'muta', 'shed-skin') &&
    nextStatuses.length > 0 &&
    nextHp > 0
  ) {
    const shedRoll = rollChanceDice(3, rng);
    if (shedRoll.triggered) {
      let cureIndex = 0;
      if (nextStatuses.length > 1) {
        const rawRoll = rng();
        const safeRoll = Number.isFinite(rawRoll)
          ? Math.max(0, Math.min(0.999999999999, rawRoll))
          : 0;
        cureIndex = Math.max(
          0,
          Math.min(
            nextStatuses.length - 1,
            Math.floor(safeRoll * nextStatuses.length),
          ),
        );
      }
      const cured = nextStatuses[cureIndex];
      if (cured) {
        nextStatuses = nextStatuses.filter((_, i) => i !== cureIndex);
        shedSkinCuredStatus = cured.id;
        events.push(
          `${pokemon.nickname} guarisce da ${STATUS_LABELS_IT[cured.id]} grazie a Muta!`,
        );
      }
    }
  }

  let nextPokemon: PokemonInstance = {
    ...pokemon,
    currentHp: nextHp,
    statuses: nextStatuses,
  };

  // Sogniamari (Bad Dreams) — Corebook v3.0 ITA [p. 587]:
  // Alla fine del Round, infligge 1 Danno Neutrale a chiunque sia afflitto da Sonno.
  if (nextHp > 0 && hasEffectiveSleepStatus(nextPokemon, eorFieldContext)) {
    const badDreamsCandidates: Array<PokemonInstance | null | undefined> = [
      ...(options?.opposingPokemon ?? []),
      ...(options?.activePokemon ?? []),
    ];
    const badDreamsSource = badDreamsCandidates.find((other) => {
      if (
        !other ||
        other.currentHp <= 0 ||
        other.instanceId === pokemon.instanceId
      ) {
        return false;
      }
      const otherFieldCtx: AbilityFieldContext = {
        opponents: [pokemon, ...eorAllies],
        allies: eorOpponents.filter((m) => m.instanceId !== other.instanceId),
        weather: effectiveWeather,
      };
      return hasAbility(
        getEffectiveAbilityId(other, otherFieldCtx),
        'sogniamari',
        'bad-dreams',
      );
    });
    if (badDreamsSource) {
      if (magicGuard) {
        events.push(
          `${pokemon.nickname} ignora il danno di Sogniamari (Magicscudo).`,
        );
      } else {
        const dmg = Math.min(nextHp, 1);
        nextHp = Math.max(0, nextHp - dmg);
        totalDamage += dmg;
        nextPokemon = { ...nextPokemon, currentHp: nextHp };
        events.push(
          `${pokemon.nickname} subisce ${dmg} danno da Sogniamari (${badDreamsSource.nickname}) mentre dorme!`,
        );
      }
    }
  }

  const maxHp = species
    ? calculateDerivedStats(nextPokemon, species, defenseMode).maxHp
    : Math.max(pokemon.currentHp, nextHp + poisonHealTicks);

  const applyEndOfRoundHeal = (
    requestedHealHp: number,
    sourceLabelIt: string,
    formatSuccessEvent: (appliedHealHp: number) => string,
  ): number => {
    const healRes = resolveBattleHealWithCap({
      pokemon: nextPokemon,
      maxHp,
      requestedHealHp,
      sourceLabelIt,
      masterOverride: Boolean(options?.masterOverride),
    });
    nextPokemon = healRes.updatedPokemon;
    nextHp = nextPokemon.currentHp;
    if (healRes.appliedHealHp > 0) {
      events.push(formatSuccessEvent(healRes.appliedHealHp));
    }
    if (healRes.softWarningIt) {
      events.push(healRes.softWarningIt);
    }
    return healRes.appliedHealHp;
  };

  // Velencura (Poison Heal): logga la cura solo quando recupera effettivamente PS
  if (poisonHealTicks > 0 && nextHp > 0 && nextHp < maxHp) {
    applyEndOfRoundHeal(
      poisonHealTicks,
      'Velencura',
      (healed) => `${pokemon.nickname} recupera ${healed} PS grazie a Velencura.`,
    );
  }

  // Copripioggia (Rain Dish): heals 1 HP under Rain / Heavy Rain
  if (isRainWeather(effectiveWeather) && hasRainDish && nextHp > 0 && nextHp < maxHp) {
    applyEndOfRoundHeal(
      1,
      'Copripioggia',
      (healed) => `${pokemon.nickname} recupera ${healed} PS (Copripioggia sotto Pioggia).`,
    );
  }

  // Corpogelo (Ice Body): heals 1 HP under Hail / Snow
  if (isSnowOrHailWeather(effectiveWeather) && hasIceBody && nextHp > 0 && nextHp < maxHp) {
    applyEndOfRoundHeal(
      1,
      'Corpogelo',
      (healed) => `${pokemon.nickname} recupera ${healed} PS (Corpogelo sotto Neve/Bufera).`,
    );
  }

  // Grassy Terrain end-of-round healing (Corebook 3.0 — P1-D08: cura tutti sul lato attivo)
  if (
    options?.terrain === 'grassy' &&
    (options.grassyTerrainAppliesToSide ?? true) &&
    nextHp > 0 &&
    species &&
    nextHp < maxHp
  ) {
    applyEndOfRoundHeal(
      1,
      'Campo Erboso',
      (healed) => `${pokemon.nickname} recupera ${healed} PS (Campo Erboso).`,
    );
  }

  // Acceleratore (Speed Boost) — Corebook v3.0 p. 552: +1 Dexterity at end of Round (stacking up to +3)
  if (effectiveAb === 'acceleratore' && nextHp > 0) {
    speedBoostTriggered = true;
    events.push(`${pokemon.nickname} ottiene +1 Destrezza (Acceleratore)!`);
  }

  const held =
    isHeldItemActive(pokemon) && !pokemon.itemConsumedInBattle
      ? getHeldItemEffect(pokemon.heldItem, options?.itemsMap)
      : undefined;
  if (held?.leftovers && nextHp > 0 && species && nextHp < maxHp) {
    const healRes = resolveBattleHealWithCap({
      pokemon: nextPokemon,
      maxHp,
      requestedHealHp: 1,
      sourceLabelIt: 'Avanzi',
      masterOverride: Boolean(options?.masterOverride),
    });
    nextPokemon = healRes.updatedPokemon;
    nextHp = nextPokemon.currentHp;
    if (healRes.appliedHealHp > 0) {
      const nextHealedTotal =
        (nextPokemon.leftoversHealedTotal ?? 0) + healRes.appliedHealHp;
      if (nextHealedTotal >= 3) {
        const consumed: PokemonInstance = {
          ...nextPokemon,
          itemConsumedInBattle: true,
        };
        delete consumed.heldItem;
        delete consumed.leftoversHealedTotal;
        nextPokemon = consumed;
        events.push(
          `${pokemon.nickname} recupera ${healRes.appliedHealHp} PS (Avanzi: 3/3 PS curati, strumento consumato!).`,
        );
      } else {
        nextPokemon = {
          ...nextPokemon,
          leftoversHealedTotal: nextHealedTotal,
        };
        events.push(
          `${pokemon.nickname} recupera ${healRes.appliedHealHp} PS (Avanzi: ${nextHealedTotal}/3 PS).`,
        );
      }
    }
    if (healRes.softWarningIt) {
      events.push(healRes.softWarningIt);
    }
  }
  if (held?.blackSludge && nextHp > 0 && species) {
    if (effectiveTypes.includes('Poison')) {
      if (nextHp < maxHp) {
        applyEndOfRoundHeal(
          1,
          'Fangopece',
          (healed) => `${pokemon.nickname} recupera ${healed} PS (Fangopece).`,
        );
      }
    } else if (magicGuard) {
      events.push(
        `${pokemon.nickname} ignora il danno di Fangopece (Magicscudo).`,
      );
    } else {
      const dmg = Math.min(nextHp, 1);
      nextHp = Math.max(0, nextHp - dmg);
      totalDamage += dmg;
      nextPokemon = { ...nextPokemon, currentHp: nextHp };
      events.push(`${pokemon.nickname} subisce ${dmg} danno da Fangopece.`);
    }
  }
  if (held?.stickyBarb && nextHp > 0) {
    if (magicGuard) {
      events.push(
        `${pokemon.nickname} ignora il danno di Vischiopunta (Magicscudo).`,
      );
    } else {
      const dmg = Math.min(nextHp, 1);
      nextHp = Math.max(0, nextHp - dmg);
      totalDamage += dmg;
      nextPokemon = { ...nextPokemon, currentHp: nextHp };
      events.push(`${pokemon.nickname} subisce ${dmg} danno da Vischiopunta.`);
    }
  }
  if (held?.flameOrb && nextHp > 0 && species) {
    const alreadyBurned = nextPokemon.statuses.some(
      (s) => s.id === 'burn1' || s.id === 'burn2' || s.id === 'burn3',
    );
    if (!alreadyBurned) {
      const res = inflictStatus(nextPokemon, species, 'burn1', {
        weather: effectiveWeather,
        terrain: options?.terrain,
        activeTransform: options?.activeTransform,
        itemsMap: options?.itemsMap,
        activePokemon: options?.activePokemon,
        fieldContext: eorFieldContext,
      });
      if (res.appliedId) {
        nextPokemon = res.updatedPokemon;
        nextHp = res.updatedPokemon.currentHp;
        totalDamage += res.immediateDamage;
        events.push(`${pokemon.nickname} si scotta (Fiammosfera).`);
      }
    }
  }
  if (held?.toxicOrb && nextHp > 0 && species) {
    const alreadyPoisoned = nextPokemon.statuses.some(
      (s) => s.id === 'poison' || s.id === 'badlyPoisoned',
    );
    if (!alreadyPoisoned) {
      const res = inflictStatus(nextPokemon, species, 'poison', {
        weather: effectiveWeather,
        terrain: options?.terrain,
        activeTransform: options?.activeTransform,
        itemsMap: options?.itemsMap,
        activePokemon: options?.activePokemon,
        fieldContext: eorFieldContext,
      });
      if (res.appliedId) {
        nextPokemon = res.updatedPokemon;
        nextHp = res.updatedPokemon.currentHp;
        totalDamage += res.immediateDamage;
        events.push(`${pokemon.nickname} si avvelena (Tossicsfera).`);
      }
    }
  }

  // Ultimocanto (Perish Song): countdown 3 -> 2 -> 1 -> 0 (KO)
  if ((nextPokemon.perishSongRounds ?? 0) > 0 && nextPokemon.currentHp > 0) {
    const nextRounds = (nextPokemon.perishSongRounds ?? 0) - 1;
    if (nextRounds > 0) {
      nextPokemon = { ...nextPokemon, perishSongRounds: nextRounds };
      events.push(
        `⏳ Ultimocanto: mancano ${nextRounds} round per ${pokemon.nickname} (cambia Pokémon per azzerare)!`,
      );
    } else {
      totalDamage += nextPokemon.currentHp;
      const faintedCopy: PokemonInstance = {
        ...nextPokemon,
        currentHp: 0,
      };
      delete faintedCopy.perishSongRounds;
      nextPokemon = faintedCopy;
      perishSongFainted = true;
      events.push(
        `💀 Ultimocanto si compie: ${pokemon.nickname} cade KO!`,
      );
    }
  }

  // Gelofaccia (Ice Face) — Corebook v3.0 [p. 566]: restores only at end of round
  // after staying one full round under Hail ('hail') or Snow ('snow') when broken.
  if (nextPokemon.currentHp > 0) {
    const iceFaceRes = advanceIceFaceEndOfRound(nextPokemon, effectiveWeather);
    nextPokemon = iceFaceRes.updatedPokemon;
    if (iceFaceRes.eventIt) {
      events.push(iceFaceRes.eventIt);
    }
  }

  // Rimuovi pulitamente perishSongRounds se il Pokémon scende a 0 PS durante il fine round
  if (nextPokemon.currentHp <= 0 && 'perishSongRounds' in nextPokemon) {
    const cleanedKo: PokemonInstance = { ...nextPokemon };
    delete cleanedKo.perishSongRounds;
    nextPokemon = cleanedKo;
  }

  return {
    updatedPokemon: nextPokemon,
    totalDamage,
    ...(leechSeedHealForOpponent > 0 ? { leechSeedHealForOpponent } : {}),
    ...(speedBoostTriggered ? { speedBoostTriggered: true } : {}),
    ...(perishSongFainted ? { perishSongFainted: true } : {}),
    ...(shedSkinCuredStatus ? { shedSkinCuredStatus } : {}),
    events,
  };
}

const ICE_SHATTER_TYPES: ReadonlySet<PokemonType> = new Set([
  'Fire',
  'Fight',
  'Rock',
  'Steel',
]);

export interface FreezeIceBlockDamageInput {
  /** Danno grezzo inflitto al blocco di ghiaccio prima della sua Difesa (2 standard, 3 sotto Neve). */
  incomingDamage?: number;
  /** Tipo della mossa in arrivo (Fuoco, Lotta, Roccia, Acciaio frantumano subito). */
  moveType?: PokemonType;
  /** Flag esplicito per mosse che scongelano / rompono il ghiaccio all'istante. */
  breaksIce?: boolean;
  /** Meteo attivo: sotto 'snow' (Neve) il blocco ha 7 PS e Difesa 3 (salvo Riparo/Antimeteo). */
  weather?: WeatherId;
  /** Contesto meteo/campo opzionale (es. Riparo / Antimeteo) per la valutazione di Neve. */
  weatherContext?: WeatherFieldContext;
  /** Pokémon attivi in campo per rilevare Riparo / Antimeteo se weatherContext non è fornito. */
  activePokemon?: readonly (PokemonInstance | null | undefined)[];
}

export interface FreezeIceBlockDamageResult {
  updatedPokemon: PokemonInstance;
  wasFrozen: boolean;
  shattered: boolean;
  damageToIceBlock: number;
  remainingIceBlockHp: number;
  messageIt: string;
}

/**
 * Corebook 3.0 p. 88, 93:
 * Un Pokémon Congelato è intrappolato in un blocco di ghiaccio da 5 PS e Difesa 2
 * (7 PS e Difesa 3 sotto Meteo Neve).
 * Qualsiasi mossa superefficace sul Tipo Ghiaccio (Fuoco, Lotta, Roccia, Acciaio)
 * o che rompe il ghiaccio lo frantuma istantaneamente; altrimenti il blocco subisce
 * `max(1, incomingDamage - defense)` danni (se colpito) e si frantuma a <= 0 PS.
 */
export function resolveFreezeIceBlockDamage(
  pokemon: PokemonInstance,
  input: FreezeIceBlockDamageInput,
): FreezeIceBlockDamageResult {
  const frozenStatus = pokemon.statuses.find((s) => s.id === 'frozen');
  if (!frozenStatus) {
    return {
      updatedPokemon: pokemon,
      wasFrozen: false,
      shattered: false,
      damageToIceBlock: 0,
      remainingIceBlockHp: 0,
      messageIt: `${pokemon.nickname} non è congelato.`,
    };
  }

  const weatherCtx: WeatherFieldContext = {
    ...input.weatherContext,
    subject: input.weatherContext?.subject ?? pokemon,
    ...(input.activePokemon && !input.weatherContext?.activePokemon
      ? { activePokemon: input.activePokemon }
      : {}),
  };
  const iceStats = getFreezeIceBlockStats(input.weather, weatherCtx);
  const currentIceHp = Math.max(
    1,
    frozenStatus.iceBlockHp ?? iceStats.maxHp,
  );
  const instantShatter =
    Boolean(input.breaksIce) ||
    Boolean(input.moveType && ICE_SHATTER_TYPES.has(input.moveType));

  if (instantShatter) {
    return {
      updatedPokemon: {
        ...pokemon,
        statuses: pokemon.statuses.filter((s) => s.id !== 'frozen'),
      },
      wasFrozen: true,
      shattered: true,
      damageToIceBlock: currentIceHp,
      remainingIceBlockHp: 0,
      messageIt: `Il blocco di ghiaccio attorno a ${pokemon.nickname} si frantuma all'istante (${input.moveType ?? 'mossa sciogli-ghiaccio'}): ${pokemon.nickname} è libero dal Congelamento!`,
    };
  }

  const raw = Math.max(0, Math.floor(input.incomingDamage ?? 0));
  if (raw <= 0) {
    return {
      updatedPokemon: pokemon,
      wasFrozen: true,
      shattered: false,
      damageToIceBlock: 0,
      remainingIceBlockHp: currentIceHp,
      messageIt: `Il blocco di ghiaccio attorno a ${pokemon.nickname} resta intatto (${currentIceHp}/${iceStats.maxHp} PS).`,
    };
  }

  const damageToIceBlock = Math.max(1, raw - iceStats.defense);
  const nextIceHp = Math.max(0, currentIceHp - damageToIceBlock);
  const shattered = nextIceHp <= 0;
  const nextStatuses = shattered
    ? pokemon.statuses.filter((s) => s.id !== 'frozen')
    : pokemon.statuses.map((s) =>
        s.id === 'frozen' ? { ...s, iceBlockHp: nextIceHp } : s,
      );

  return {
    updatedPokemon: {
      ...pokemon,
      statuses: nextStatuses,
    },
    wasFrozen: true,
    shattered,
    damageToIceBlock,
    remainingIceBlockHp: nextIceHp,
    messageIt: shattered
      ? `Il blocco di ghiaccio attorno a ${pokemon.nickname} subisce ${damageToIceBlock} ${damageToIceBlock === 1 ? 'danno' : 'danni'} e si frantuma: ${pokemon.nickname} è scongelato!`
      : `Il blocco di ghiaccio attorno a ${pokemon.nickname} subisce ${damageToIceBlock} ${damageToIceBlock === 1 ? 'danno' : 'danni'} (Difesa ${iceStats.defense} applicata, ${nextIceHp}/${iceStats.maxHp} PS rimasti).`,
  };
}

export function rollStatusRecovery(
  pokemon: PokemonInstance,
  statusId: StatusAilmentId,
  rng: () => number = Math.random,
): {
  updatedPokemon: PokemonInstance;
  roll: DiceRollResult;
  cured: boolean;
  actsNormallyThisRound?: boolean;
  messageIt: string;
} {
  const rankCfg = getRankConfig(pokemon.rank);
  const existing = pokemon.statuses.find((s) => s.id === statusId);
  const confusionPenalty = pokemon.statuses.some((s) => s.id === 'confusion')
    ? getConfusionRemovedSuccesses(pokemon.rank)
    : 0;
  const cursedPenalty = pokemon.isCursed ? 1 : 0;
  if (statusId === 'infatuation') {
    if (!existing && !pokemon.isInfatuated) {
      return {
        updatedPokemon: pokemon,
        roll: { dice: [], successes: 0, diceCount: 0 },
        cured: false,
        messageIt: 'Stato non presente.',
      };
    }
    const loyalty = pokemon.loyalty ?? 0;
    const insight = pokemon.attributes.insight;
    const statLabel = loyalty >= insight ? 'Lealtà' : 'Percezione';
    const pool = Math.max(loyalty, insight) + rankCfg.skillRollBonusDice;
    const roll = rollDicePool(pool, rng);
    const net = Math.max(0, roll.successes - confusionPenalty - cursedPenalty);
    const actsNormally = net >= 3;

    return {
      updatedPokemon: pokemon,
      roll,
      cured: false,
      actsNormallyThisRound: actsNormally,
      messageIt: actsNormally
        ? `${pokemon.nickname} supera l'Infatuazione per questo Round (Tiro ${statLabel} ${pool} d6: ${net} netti ≥ 3, agisce normalmente senza rimuovere lo stato)!`
        : `${pokemon.nickname} resta infatuato questo Round (Tiro ${statLabel} ${pool} d6: ${net} netti < 3 — Trattenersi attivo contro l'amato).`,
    };
  }

  if (statusId === 'sleep' && isComatoseAbilityActive(pokemon)) {
    return {
      updatedPokemon: pokemon,
      roll: { dice: [], successes: 0, diceCount: 0 },
      cured: false,
      actsNormallyThisRound: true,
      messageIt: `${pokemon.nickname} (Sonno Assoluto): è sempre addormentato ma immune agli effetti del Sonno (agisce normalmente).`,
    };
  }

  if (!existing) {
    return {
      updatedPokemon: pokemon,
      roll: { dice: [], successes: 0, diceCount: 0 },
      cured: false,
      messageIt: 'Stato non presente.',
    };
  }

  if (statusId === 'burn1' || statusId === 'burn2' || statusId === 'burn3') {
    const required = statusId === 'burn1' ? 4 : statusId === 'burn2' ? 6 : 8;
    const dex = getEffectivePhysicalAttribute(pokemon, 'dexterity');
    const pool = dex + (pokemon.skills.athletic ?? 0) + rankCfg.skillRollBonusDice;
    const roll = rollDicePool(pool, rng);
    const netSuccesses = Math.max(
      0,
      roll.successes - confusionPenalty - cursedPenalty,
    );
    const totalSuccesses = existing.treatmentSuccesses + netSuccesses;
    const cured = totalSuccesses >= required;
    const updatedStatuses = cured
      ? pokemon.statuses.filter((s) => s.id !== statusId)
      : pokemon.statuses.map((s) =>
          s.id === statusId ? { ...s, treatmentSuccesses: totalSuccesses } : s,
        );

    return {
      updatedPokemon: { ...pokemon, statuses: updatedStatuses },
      roll,
      cured,
      messageIt: cured
        ? `${pokemon.nickname} ha spento ${STATUS_LABELS_IT[statusId]} (${totalSuccesses}/${required})!`
        : `Tiro Destrezza + Atletica (${pool} d6): +${netSuccesses} succ. (totale ${totalSuccesses}/${required}).`,
    };
  }

  if (statusId === 'sleep') {
    const isEarlyBird = hasAbility(pokemon, 'sveglialampo', 'early-bird');
    const required = isEarlyBird && !existing.fromRest ? 2 : 5;
    const pool = pokemon.attributes.insight + rankCfg.skillRollBonusDice;
    const roll = rollDicePool(pool, rng);
    const netSuccesses = Math.max(
      0,
      roll.successes - confusionPenalty - cursedPenalty,
    );
    const totalSuccesses = existing.treatmentSuccesses + netSuccesses;
    const cured = totalSuccesses >= required;
    const updatedStatuses = cured
      ? pokemon.statuses.filter((s) => s.id !== 'sleep')
      : pokemon.statuses.map((s) =>
          s.id === 'sleep' ? { ...s, treatmentSuccesses: totalSuccesses } : s,
        );

    return {
      updatedPokemon: { ...pokemon, statuses: updatedStatuses },
      roll,
      cured,
      messageIt: cured
        ? `${pokemon.nickname} si è svegliato (${totalSuccesses}/${required})!`
        : `Tiro Percezione (${pool} d6): +${netSuccesses} succ. per svegliarsi (${totalSuccesses}/${required}).`,
    };
  }

  if (statusId === 'confusion') {
    const pool = pokemon.attributes.insight + rankCfg.skillRollBonusDice;
    const roll = rollDicePool(pool, rng);
    const net = Math.max(0, roll.successes - confusionPenalty - cursedPenalty);
    const actsNormally = net >= 2;

    return {
      updatedPokemon: pokemon,
      roll,
      cured: false,
      actsNormallyThisRound: actsNormally,
      messageIt: actsNormally
        ? `${pokemon.nickname} supera la Confusione per questo Round (${net} netti ≥ 2, agisce normalmente senza rimuovere lo stato)!`
        : `${pokemon.nickname} resta confuso questo Round (${net} netti < 2).`,
    };
  }

  if (statusId === 'frozen') {
    const iceHp = existing.iceBlockHp ?? FREEZE_ICE_BLOCK_MAX_HP;
    return {
      updatedPokemon: pokemon,
      roll: { dice: [], successes: 0, diceCount: 0 },
      cured: false,
      actsNormallyThisRound: false,
      messageIt: `${pokemon.nickname} è congelato nel blocco di ghiaccio (${iceHp}/${FREEZE_ICE_BLOCK_MAX_HP} PS, Difesa ${FREEZE_ICE_BLOCK_DEFENSE}): frantuma il blocco o usa una mossa superefficace contro il Tipo Ghiaccio.`,
    };
  }

  return {
    updatedPokemon: pokemon,
    roll: { dice: [], successes: 0, diceCount: 0 },
    cured: false,
    messageIt: `${STATUS_LABELS_IT[statusId]} richiede cure o oggetti dedicati.`,
  };
}

function isTargetImmuneToStatusByType(
  types: readonly PokemonType[] | undefined,
  statusId: StatusAilmentId,
): boolean {
  if (!types || types.length === 0) return false;
  if (
    (statusId === 'burn1' || statusId === 'burn2' || statusId === 'burn3') &&
    types.includes('Fire')
  ) {
    return true;
  }
  if (statusId === 'paralysis' && types.includes('Electric')) {
    return true;
  }
  if (
    (statusId === 'poison' || statusId === 'badlyPoisoned') &&
    (types.includes('Poison') || types.includes('Steel'))
  ) {
    return true;
  }
  if (statusId === 'frozen' && types.includes('Ice')) {
    return true;
  }
  return false;
}

export interface ResolveContactStatusAbilitiesInput {
  attacker: PokemonInstance;
  defender: PokemonInstance;
  attackerTypes?: readonly PokemonType[];
  defenderTypes?: readonly PokemonType[];
  move: Pick<MoveData, 'category' | 'isRanged'>;
  isContact?: boolean;
  rng?: () => number;
  itemsMap?: Record<string, ItemData>;
  fieldContext?: AbilityFieldContext;
  activePokemon?: readonly (WeatherContextPokemon | null | undefined)[];
  weather?: WeatherId;
  masterOverride?: boolean;
  battleContext?: BattleResolutionContext;
}

export interface ResolveContactStatusAbilitiesResult {
  isContact: boolean;
  attackerStatus: StatusAilmentId | null;
  defenderStatus: StatusAilmentId | null;
  attackerAbilityTriggered?: string;
  defenderAbilityTriggered?: string;
  contactSuppressedByProtectivePads?: boolean;
  stickyBarbTransferred?: boolean;
  stickyBarbItemId?: string;
  updatedAttacker?: PokemonInstance;
  updatedDefender?: PokemonInstance;
  logs: string[];
}

/**
 * Corebook v3.0 ITA [p. 88, 133, 568]:
 * Resolves real Chance Dice rolls for contact status abilities and contact items:
 * - Smorzaurti (Protective Pads): bypasses defender contact triggers for the holder.
 * - Defender → Attacker: Corpodifuoco (burn2), Velenopunto (poison), Statico (paralysis),
 *   Spargispora (random paralysis/poison/sleep, ignored by Grass or Copricapo),
 *   Incantevole (infatuation, 3 chance dice), Vischiopunta (transfers to empty-handed melee attacker).
 * - Attacker → Defender: Velentocco (poison, 2 chance dice).
 * Respects type and ability immunities while allowing status stacking and Burn/Poison escalation.
 */
export function resolveContactStatusAbilities(
  input: ResolveContactStatusAbilitiesInput,
): ResolveContactStatusAbilitiesResult {
  const isContact =
    input.isContact ?? (input.move.category === 'Physical' && !input.move.isRanged);
  if (!isContact) {
    return {
      isContact: false,
      attackerStatus: null,
      defenderStatus: null,
      logs: [],
    };
  }

  const rng = input.rng ?? Math.random;
  const battleCtx =
    input.battleContext ??
    createBattleResolutionContext({
      activePokemon: input.activePokemon,
      fallbackActivePokemon: [input.attacker, input.defender],
      fieldContext: input.fieldContext,
      itemsMap: input.itemsMap,
      weather: input.weather,
      masterOverride: input.masterOverride,
    });
  const effectiveItemsMap = input.itemsMap ?? battleCtx.itemsMap;
  const baseContactFieldCtx = input.fieldContext ?? battleCtx.baseFieldContext;
  const attackerFieldCtx = battleCtx.forSubject(
    input.attacker,
    baseContactFieldCtx,
  );
  const defenderFieldCtx = battleCtx.forSubject(
    input.defender,
    baseContactFieldCtx,
  );
  const attackerAb = getEffectiveAbilityId(input.attacker, attackerFieldCtx);
  const defenderAb = getEffectiveAbilityId(input.defender, defenderFieldCtx);
  const logs: string[] = [];

  let attackerStatus: StatusAilmentId | null = null;
  let defenderStatus: StatusAilmentId | null = null;
  let defenderAbilityTriggered: string | undefined;
  let attackerAbilityTriggered: string | undefined;
  let contactSuppressedByProtectivePads: boolean | undefined;
  let stickyBarbTransferred: boolean | undefined;
  let stickyBarbItemId: string | undefined;
  let updatedAttacker: PokemonInstance | undefined;
  let updatedDefender: PokemonInstance | undefined;

  const attackerHasProtectivePads =
    isHeldItemActive(input.attacker) &&
    !input.attacker.itemConsumedInBattle &&
    Boolean(
      getHeldItemEffect(input.attacker.heldItem, effectiveItemsMap)?.protectivePads,
    );

  const defenderHasStickyBarb =
    isHeldItemActive(input.defender) &&
    !input.defender.itemConsumedInBattle &&
    Boolean(
      getHeldItemEffect(input.defender.heldItem, effectiveItemsMap)?.stickyBarb,
    );

  if (attackerHasProtectivePads) {
    contactSuppressedByProtectivePads = true;
    const defenderHasContactTrigger =
      defenderAb === 'flame-body' ||
      defenderAb === 'poison-point' ||
      defenderAb === 'static' ||
      defenderAb === 'effect-spore' ||
      hasAbility(defenderAb, 'incantevole', 'cute-charm') ||
      defenderHasStickyBarb;
    if (defenderHasContactTrigger) {
      logs.push(
        `Smorzaurti (${input.attacker.nickname}): annulla gli effetti da contatto di ${input.defender.nickname}.`,
      );
    }
  } else {
    // Defender contact ability affecting Attacker (stacks statuses & escalates Burn/Poison)
    if (defenderAb === 'flame-body') {
      const roll = rollChanceDice(3, rng);
      if (roll.triggered) {
        const abImm = checkStatusImmunityByAbility(input.attacker, 'burn2', {
          fieldContext: attackerFieldCtx,
        });
        if (!isTargetImmuneToStatusByType(input.attackerTypes, 'burn2') && !abImm.immune) {
          attackerStatus = 'burn2';
          defenderAbilityTriggered = 'Corpodifuoco';
          logs.push(
            `Corpodifuoco (${input.defender.nickname}): ${input.attacker.nickname} subisce Bruciatura di 2° Grado!`,
          );
        } else {
          logs.push(
            `Corpodifuoco (${input.defender.nickname}): ${input.attacker.nickname} è immune alla Bruciatura.`,
          );
        }
      }
    } else if (defenderAb === 'poison-point') {
      const roll = rollChanceDice(3, rng);
      if (roll.triggered) {
        const abImm = checkStatusImmunityByAbility(input.attacker, 'poison', {
          fieldContext: attackerFieldCtx,
        });
        if (!isTargetImmuneToStatusByType(input.attackerTypes, 'poison') && !abImm.immune) {
          attackerStatus = 'poison';
          defenderAbilityTriggered = 'Velenopunto';
          logs.push(
            `Velenopunto (${input.defender.nickname}): ${input.attacker.nickname} è Avvelenato!`,
          );
        } else {
          logs.push(
            `Velenopunto (${input.defender.nickname}): ${input.attacker.nickname} è immune al Veleno.`,
          );
        }
      }
    } else if (defenderAb === 'static') {
      const roll = rollChanceDice(3, rng);
      if (roll.triggered) {
        const abImm = checkStatusImmunityByAbility(input.attacker, 'paralysis', {
          fieldContext: attackerFieldCtx,
        });
        if (!isTargetImmuneToStatusByType(input.attackerTypes, 'paralysis') && !abImm.immune) {
          attackerStatus = 'paralysis';
          defenderAbilityTriggered = 'Statico';
          logs.push(
            `Statico (${input.defender.nickname}): ${input.attacker.nickname} è Paralizzato!`,
          );
        } else {
          logs.push(
            `Statico (${input.defender.nickname}): ${input.attacker.nickname} è immune alla Paralisi.`,
          );
        }
      }
    } else if (defenderAb === 'effect-spore') {
      const ignoredByGrass = Boolean(input.attackerTypes?.includes('Grass'));
      const ignoredByOvercoat = hasAbility(attackerAb, 'copricapo', 'overcoat');
      if (!ignoredByGrass && !ignoredByOvercoat) {
        const roll = rollChanceDice(3, rng);
        if (roll.triggered) {
          const choices = ['paralysis', 'poison', 'sleep'] as const;
          const rawRoll = rng();
          const safeRoll = Number.isFinite(rawRoll)
            ? Math.max(0, Math.min(0.999999999999, rawRoll))
            : 0;
          const idx = Math.max(
            0,
            Math.min(choices.length - 1, Math.floor(safeRoll * choices.length)),
          );
          const picked: StatusAilmentId = choices[idx] ?? 'paralysis';
          const abImm = checkStatusImmunityByAbility(input.attacker, picked, {
            fieldContext: attackerFieldCtx,
          });
          if (!isTargetImmuneToStatusByType(input.attackerTypes, picked) && !abImm.immune) {
            attackerStatus = picked;
            defenderAbilityTriggered = 'Spargispora';
            logs.push(
              `Spargispora (${input.defender.nickname}): ${input.attacker.nickname} subisce ${STATUS_LABELS_IT[picked]}!`,
            );
          } else {
            logs.push(
              `Spargispora (${input.defender.nickname}): ${input.attacker.nickname} è immune a ${STATUS_LABELS_IT[picked]}.`,
            );
          }
        }
      }
    } else if (hasAbility(defenderAb, 'incantevole', 'cute-charm')) {
      const roll = rollChanceDice(3, rng);
      if (roll.triggered) {
        const abImm = checkStatusImmunityByAbility(input.attacker, 'infatuation', {
          fieldContext: attackerFieldCtx,
        });
        if (!abImm.immune) {
          attackerStatus = 'infatuation';
          defenderAbilityTriggered = 'Incantevole';
          logs.push(
            `Incantevole (${input.defender.nickname}): ${input.attacker.nickname} è Infatuato!`,
          );
          const dkRes = checkDestinyKnotReflection(
            input.attacker,
            input.defender,
            effectiveItemsMap,
          );
          if (dkRes.reflected) {
            const defImm = checkStatusImmunityByAbility(
              input.defender,
              'infatuation',
              { fieldContext: defenderFieldCtx },
            );
            if (!defImm.immune) {
              defenderStatus = 'infatuation';
              if (dkRes.logText) {
                logs.push(dkRes.logText);
              }
            } else {
              logs.push(
                `Destincomune (${input.attacker.nickname}): ${input.defender.nickname} è immune all'Infatuazione.`,
              );
            }
          }
        } else {
          logs.push(
            `Incantevole (${input.defender.nickname}): ${input.attacker.nickname} è immune all'Infatuazione.`,
          );
        }
      }
    }

    // Vischiopunta (Sticky Barb) — Corebook v3.0 ITA [p. 133, 568]:
    // Se colpito da una Mossa Fisica da Mischia, si trasferisce all'attaccante (se non tiene già fisicamente uno strumento).
    if (defenderHasStickyBarb && !hasPhysicalHeldItem(input.attacker)) {
      const barbId = input.defender.heldItem!;
      const nextAttacker: PokemonInstance = {
        ...input.attacker,
        heldItem: barbId,
        itemKnockedOff: false,
        itemConsumedInBattle: false,
      };
      const nextDefender: PokemonInstance = { ...input.defender };
      delete nextDefender.heldItem;
      stickyBarbTransferred = true;
      stickyBarbItemId = barbId;
      updatedAttacker = nextAttacker;
      updatedDefender = nextDefender;
      logs.push(
        `Vischiopunta si trasferisce da ${input.defender.nickname} a ${input.attacker.nickname}!`,
      );
    }
  }

  // Attacker contact ability affecting Defender (Velentocco = 2 chance dice)
  if (hasAbility(attackerAb, 'velentocco', 'poison-touch')) {
    const roll = rollChanceDice(2, rng);
    if (roll.triggered) {
      const abImm = checkStatusImmunityByAbility(input.defender, 'poison', {
        attackerAbility: input.attacker,
        fieldContext: defenderFieldCtx,
      });
      if (!isTargetImmuneToStatusByType(input.defenderTypes, 'poison') && !abImm.immune) {
        defenderStatus = 'poison';
        attackerAbilityTriggered = 'Velentocco';
        logs.push(
          `Velentocco (${input.attacker.nickname}): ${input.defender.nickname} è Avvelenato!`,
        );
      } else {
        logs.push(
          `Velentocco (${input.attacker.nickname}): ${input.defender.nickname} è immune al Veleno.`,
        );
      }
    }
  }

  return {
    isContact: true,
    attackerStatus,
    defenderStatus,
    attackerAbilityTriggered,
    defenderAbilityTriggered,
    ...(contactSuppressedByProtectivePads
      ? { contactSuppressedByProtectivePads: true }
      : {}),
    ...(stickyBarbTransferred
      ? {
          stickyBarbTransferred: true,
          stickyBarbItemId,
          updatedAttacker,
          updatedDefender,
        }
      : {}),
    logs,
  };
}
