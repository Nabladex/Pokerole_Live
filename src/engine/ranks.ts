import { getEffectiveAbilityId, type AbilityFieldContext } from './abilities';
import {
  getHeldItemEffect,
  getSpeciesSpecificHeldItemBonuses,
  getTrainingWeightsStatBonus,
  isHeldItemActive,
} from './heldItems';
import { hasPermanentStatusProblem } from './statuses';
import {
  resolveCombatStatCap,
  resolveTransformationCombatModifiers,
} from './transformations';
import {
  resolvePokemonFieldContext,
  type WeatherContextPokemon,
} from './weather';
import type {
  ActiveTransformation,
  DefenseRuleMode,
  ItemData,
  PhysicalAttributeKey,
  PokemonInstance,
  PokemonSpecies,
  RankId,
  StatModifiers,
  TerrainId,
  WeatherId,
} from '../types';

import {
  RANK_CONFIGS,
  RANK_ORDER,
  getRankConfig,
  getTrainerAttributeCap,
  type RankConfig,
} from './rankConfigs';
export {
  RANK_CONFIGS,
  RANK_ORDER,
  getRankConfig,
  getTrainerAttributeCap,
  type RankConfig,
};

export const POKEROLE_NATURES_IT: readonly string[] = [
  'Allegra',
  'Ardente',
  'Ardita',
  'Audace',
  'Birbona',
  'Calma',
  'Cauta',
  'Decisa',
  'Docile',
  'Fiacca',
  'Furba',
  'Gentile',
  'Ingenua',
  'Lesta',
  'Mite',
  'Modesta',
  'Placida',
  'Quieta',
  'Ritrosa',
  'Scaltra',
  'Schiva',
  'Seria',
  'Sicura',
  'Timida',
  'Vivace',
] as const;

export function getRankIndex(rank: RankId): number {
  return RANK_ORDER.indexOf(rank);
}

export function getNextRank(rank: RankId): RankId | null {
  const idx = getRankIndex(rank);
  if (idx < 0 || idx >= RANK_ORDER.length - 1) return null;
  return RANK_ORDER[idx + 1] ?? null;
}

export const MAX_COMBAT_STAT = 10;

export function clampCombatStat(
  value: number,
  maxCap: number = MAX_COMBAT_STAT,
): number {
  return Math.min(maxCap, Math.max(1, value));
}

export function clampDefenseStat(
  value: number,
  maxCap: number = MAX_COMBAT_STAT,
): number {
  return Math.min(maxCap, Math.max(1, value));
}

export interface PainPenalizationInfo {
  penalty: 0 | 1 | 3;
  fainted: boolean;
  labelIt: string;
}

export function getPainPenalization(
  currentHp: number,
  maxHp: number,
): PainPenalizationInfo {
  if (currentHp <= 0) {
    return {
      penalty: 0,
      fainted: true,
      labelIt: 'KO (Svenuto)',
    };
  }
  if (currentHp < maxHp && currentHp === 1) {
    return {
      penalty: 3,
      fainted: false,
      labelIt: '1 PS rimasto (-3 successi)',
    };
  }
  if (currentHp <= Math.floor(maxHp / 2)) {
    return {
      penalty: 1,
      fainted: false,
      labelIt: 'Metà PS (-1 successo)',
    };
  }
  return {
    penalty: 0,
    fainted: false,
    labelIt: 'Nessuna penalità',
  };
}

export interface DerivedPokemonStats {
  maxHp: number;
  maxWill: number;
  baseDefense: number;
  baseSpDefense: number;
  effectiveDefense: number;
  effectiveSpDefense: number;
  baseInitiative: number;
  effectiveDexterity: number;
  effectiveStrength: number;
  effectiveSpecial: number;
  effectiveVitality: number;
  effectiveInsight: number;
  evasionPool: number;
  clashPhysicalPool: number;
  clashSpecialPool: number;
  maxKnownMoves: number;
  pain: PainPenalizationInfo;
}

const finiteOr = (v: unknown, fb = 0): number =>
  typeof v === 'number' && Number.isFinite(v) ? v : fb;

export function getEffectivePhysicalAttribute(
  pokemon: PokemonInstance,
  attr: PhysicalAttributeKey,
  modifiers?: StatModifiers,
  options?: {
    weather?: WeatherId;
    terrain?: TerrainId;
    tailwindActive?: boolean;
    activeTransform?: ActiveTransformation;
    speciesId?: string;
    maxCap?: number;
    fieldContext?: AbilityFieldContext;
    activePokemon?: readonly (WeatherContextPokemon | null | undefined)[];
    itemsMap?: Record<string, ItemData>;
    masterOverride?: boolean;
  },
): number {
  const { fieldContext, effectiveWeather } = resolvePokemonFieldContext({
    subject: pokemon,
    activePokemon: options?.activePokemon,
    weather: options?.weather,
    itemsMap: options?.itemsMap,
    masterOverride: options?.masterOverride,
    fieldContext: options?.fieldContext,
  });
  const effectiveAbility = getEffectiveAbilityId(pokemon, fieldContext);
  const isBladeStance =
    effectiveAbility === 'accendilotta' && Boolean(pokemon.bladeFormeActive);
  let effectiveAttr: PhysicalAttributeKey = attr;
  if (isBladeStance) {
    if (attr === 'strength') effectiveAttr = 'vitality';
    else if (attr === 'vitality') effectiveAttr = 'strength';
    else if (attr === 'special') effectiveAttr = 'insight';
    else if (attr === 'insight') effectiveAttr = 'special';
  }
  const base = finiteOr(pokemon.attributes?.[effectiveAttr], 1);
  const held = isHeldItemActive(pokemon)
    ? getHeldItemEffect(pokemon.heldItem, options?.itemsMap)
    : undefined;
  const weatherKey = (effectiveWeather as string | undefined)
    ?.trim()
    .toLowerCase();
  const statCap =
    options?.maxCap ??
    resolveCombatStatCap({
      rank: pokemon.rank,
      transform: options?.activeTransform,
      speciesId: options?.speciesId ?? pokemon.speciesId,
    });
  const transformMods = options?.activeTransform
    ? resolveTransformationCombatModifiers({
        attacker: pokemon,
        attackerTransform: options.activeTransform,
      })
    : undefined;

  if (attr === 'dexterity') {
    const moveMod = modifiers?.dexterity ?? 0;
    const itemMod = held?.bonusDexterity ?? 0;
    const tailwindBonus = options?.tailwindActive ? 2 : 0;
    const transformDexBonus = transformMods?.attackerDexterityBonus ?? 0;
    // Non-stacking between moves, Tailwind, items, & Gigamax (Corebook p. 78-79, 130, 543, 616)
    const combinedMod =
      (moveMod > 0 || itemMod > 0 || tailwindBonus > 0 || transformDexBonus > 0
        ? Math.max(0, moveMod, itemMod, tailwindBonus, transformDexBonus)
        : 0) +
      (moveMod < 0 || itemMod < 0 ? Math.min(0, moveMod, itemMod) : 0);
    let abilityDexBonus = 0;
    if (
      effectiveAbility === 'agiltecnica' &&
      (pokemon.itemKnockedOff || pokemon.itemConsumedInBattle)
    ) {
      abilityDexBonus += 2;
    }
    if (options?.terrain === 'electric' && effectiveAbility === 'codasurf') {
      abilityDexBonus += 2;
    }
    if (
      (weatherKey === 'sunny' ||
        weatherKey === 'sun' ||
        weatherKey === 'harsh-sun' ||
        weatherKey === 'harsh-sunlight') &&
      effectiveAbility === 'chlorophyll'
    ) {
      abilityDexBonus += 2;
    }
    if (
      (weatherKey === 'rain' || weatherKey === 'heavy-rain') &&
      effectiveAbility === 'swift-swim'
    ) {
      abilityDexBonus += 2;
    }
    if (weatherKey === 'sandstorm' && effectiveAbility === 'sand-rush') {
      abilityDexBonus += 1;
    }
    if (
      (weatherKey === 'hail' || weatherKey === 'snow') &&
      effectiveAbility === 'slush-rush'
    ) {
      abilityDexBonus += 2;
    }
    // ITA Corebook p. 579: Piedisvelti (Quick Feet) grants +2 Dexterity under any permanent
    // status problem and prevents the effects of Paralysis.
    const hasQuickFeetStatus =
      effectiveAbility === 'piedisvelti' &&
      hasPermanentStatusProblem(pokemon.statuses);
    if (hasQuickFeetStatus) {
      abilityDexBonus += 2;
    }
    // ITA Corebook p. 79: positive Dex bonuses (weather/terrain/Tailwind/Gigamax) apply
    // BEFORE Paralysis (−2) so a paralyzed Pokémon does not lose its speed bonuses.
    let val = clampCombatStat(
      base + abilityDexBonus + combinedMod,
      statCap,
    );
    // ITA Corebook p. 90: Paralysis stacks with other reductions and can lower Dexterity down to 0.
    if (
      !hasQuickFeetStatus &&
      (pokemon.statuses ?? []).some((s) => s.id === 'paralysis')
    ) {
      val = Math.max(0, val - 2);
    }
    return val;
  }

  let abilityBonus = 0;
  let moveMod = 0;
  let itemMod = 0;
  const pokemonForSpeciesCheck = options?.speciesId
    ? { ...pokemon, speciesId: options.speciesId }
    : pokemon;
  const speciesBonuses = held?.speciesRestrictedTo?.length
    ? getSpeciesSpecificHeldItemBonuses(pokemonForSpeciesCheck)
    : undefined;
  const trainingWeightsBonus = getTrainingWeightsStatBonus(pokemon, attr);

  if (attr === 'strength') {
    const hasStatusAilment = hasPermanentStatusProblem(pokemon.statuses);
    if (effectiveAbility === 'guts' && hasStatusAilment) {
      abilityBonus += 2;
    }
    if (
      (weatherKey === 'sunny' ||
        weatherKey === 'sun' ||
        weatherKey === 'harsh-sun' ||
        weatherKey === 'harsh-sunlight') &&
      effectiveAbility === 'ritmo-doricalco'
    ) {
      abilityBonus += 2;
    }
    moveMod = modifiers?.strength ?? 0;
    const heldStrength = speciesBonuses
      ? speciesBonuses.bonusStrength
      : (held?.bonusStrength ?? 0);
    itemMod = heldStrength + trainingWeightsBonus;
  } else if (attr === 'special') {
    if (
      options?.terrain === 'electric' &&
      effectiveAbility === 'motore-adronico'
    ) {
      abilityBonus += 2;
    }
    moveMod = modifiers?.special ?? 0;
    const heldSpecial = speciesBonuses
      ? speciesBonuses.bonusSpecial
      : (held?.bonusSpecial ?? 0);
    itemMod = heldSpecial + trainingWeightsBonus;
  } else if (trainingWeightsBonus !== 0) {
    itemMod = trainingWeightsBonus;
  }

  const transformAttrBonus =
    attr === 'strength'
      ? (transformMods?.attackerStrengthBonus ?? 0)
      : attr === 'special'
        ? (transformMods?.attackerSpecialBonus ?? 0)
        : 0;
  // Non-stacking between moves, items, & Gigamax (Corebook p. 78-79, 616)
  const combinedMoveItem =
    (moveMod > 0 || itemMod > 0 || transformAttrBonus > 0
      ? Math.max(0, moveMod, itemMod, transformAttrBonus)
      : 0) +
    (moveMod < 0 || itemMod < 0 ? Math.min(0, moveMod, itemMod) : 0);

  return clampCombatStat(
    base + abilityBonus + combinedMoveItem,
    statCap,
  );
}

export function calculateDerivedStats(
  pokemon: PokemonInstance,
  species: PokemonSpecies,
  defenseMode: DefenseRuleMode,
  modifiers?: StatModifiers,
  options?: {
    tailwindActive?: boolean;
    weather?: WeatherId;
    terrain?: TerrainId;
    ignoreDefenderAbility?: boolean;
    activeTransform?: ActiveTransformation;
    fieldContext?: AbilityFieldContext;
    activePokemon?: readonly (WeatherContextPokemon | null | undefined)[];
    itemsMap?: Record<string, ItemData>;
    masterOverride?: boolean;
  },
): DerivedPokemonStats {
  const { fieldContext, effectiveWeather } = resolvePokemonFieldContext({
    subject: pokemon,
    activePokemon: options?.activePokemon,
    weather: options?.weather,
    itemsMap: options?.itemsMap,
    masterOverride: options?.masterOverride,
    fieldContext: options?.fieldContext,
  });
  const effectiveAbility = getEffectiveAbilityId(pokemon, fieldContext);
  const rankCfg = getRankConfig(pokemon.rank);
  const alphaHpBonus = pokemon.isAlpha ? 2 : 0;
  const vitaminHpBonus = finiteOr(pokemon.vitaminHpBonus);
  const vitaminDefenseBonus = finiteOr(pokemon.vitaminDefenseBonus);
  const vitaminSpDefenseBonus = finiteOr(pokemon.vitaminSpDefenseBonus);
  const vitaminWillBonus = finiteOr(pokemon.vitaminWillBonus);
  const held = isHeldItemActive(pokemon)
    ? getHeldItemEffect(pokemon.heldItem, options?.itemsMap)
    : undefined;
  const evioliteBonus =
    held?.eviolite &&
    (species.evolutiveStage === 'First' || species.evolutiveStage === 'Second')
      ? 1
      : 0;

  const isBladeStance =
    effectiveAbility === 'accendilotta' && Boolean(pokemon.bladeFormeActive);
  const effectiveVitalityForDef = finiteOr(
    isBladeStance ? pokemon.attributes?.strength : pokemon.attributes?.vitality,
    1,
  );
  const effectiveInsightForDef = finiteOr(
    isBladeStance ? pokemon.attributes?.special : pokemon.attributes?.insight,
    1,
  );

  const useInsightForMaxHp =
    defenseMode === 'videogame' &&
    pokemon.option2HpAttribute === 'insight' &&
    species.attributes.insight.max > species.attributes.vitality.max;
  const maxHpAttributeValue = finiteOr(
    useInsightForMaxHp
      ? (pokemon.transformedState?.originalAttributes?.insight ??
        pokemon.attributes?.insight)
      : (pokemon.transformedState?.originalAttributes?.vitality ??
        pokemon.attributes?.vitality),
    1,
  );
  const maxHp =
    finiteOr(species.baseHp, 1) +
    maxHpAttributeValue +
    alphaHpBonus +
    vitaminHpBonus +
    rankCfg.flatStatBonus;

  const innerFocusWillBonus = effectiveAbility === 'forza-interiore' ? 1 : 0;
  const insightAttr = finiteOr(pokemon.attributes?.insight, 1);
  const maxWill =
    insightAttr +
    3 +
    rankCfg.flatStatBonus +
    vitaminWillBonus +
    innerFocusWillBonus;

  const baseDefense =
    effectiveVitalityForDef + rankCfg.flatStatBonus + vitaminDefenseBonus;
  const baseSpDefense =
    (defenseMode === 'videogame'
      ? effectiveInsightForDef
      : effectiveVitalityForDef) +
    rankCfg.flatStatBonus +
    vitaminSpDefenseBonus;

  const defenderTransformMods = options?.activeTransform
    ? resolveTransformationCombatModifiers({
        defender: pokemon,
        defenderSpecies: species,
        defenderTransform: options.activeTransform,
      })
    : undefined;

  const defMove = modifiers?.defense ?? 0;
  const defItem = (held?.bonusDefense ?? 0) + evioliteBonus;
  const defTransform = defenderTransformMods?.defenderDefenseBonus ?? 0;
  const defAbility =
    !options?.ignoreDefenderAbility &&
    options?.terrain === 'grassy' &&
    effectiveAbility === 'peloderba'
      ? 2
      : 0;
  // Non-stacking between moves, items, & Gigamax (Corebook p. 78-79, 616)
  const defMod =
    (defMove > 0 || defItem > 0 || defTransform > 0
      ? Math.max(0, defMove, defItem, defTransform)
      : 0) +
    (defMove < 0 || defItem < 0 ? Math.min(0, defMove, defItem) : 0);

  const spDefMove = modifiers?.spDefense ?? 0;
  const spDefItem = (held?.bonusSpDefense ?? 0) + evioliteBonus;
  const spDefTransform = defenderTransformMods?.defenderSpDefenseBonus ?? 0;
  const spDefMod =
    (spDefMove > 0 || spDefItem > 0 || spDefTransform > 0
      ? Math.max(0, spDefMove, spDefItem, spDefTransform)
      : 0) +
    (spDefMove < 0 || spDefItem < 0 ? Math.min(0, spDefMove, spDefItem) : 0);

  const defenseCap = resolveCombatStatCap({
    rank: pokemon.rank,
    transform: options?.activeTransform,
    speciesId: species.id,
  });

  const effectiveDefense = clampDefenseStat(
    baseDefense + defAbility + defMod,
    Math.max(baseDefense, defenseCap),
  );
  const effectiveSpDefense = clampDefenseStat(
    baseSpDefense + spDefMod,
    Math.max(baseSpDefense, defenseCap),
  );

  const attrOpts = {
    weather: effectiveWeather,
    terrain: options?.terrain,
    tailwindActive: options?.tailwindActive,
    activeTransform: options?.activeTransform,
    speciesId: species.id,
    fieldContext,
    activePokemon: options?.activePokemon,
    itemsMap: options?.itemsMap,
    masterOverride: options?.masterOverride,
  };
  const effectiveDexterity = getEffectivePhysicalAttribute(
    pokemon,
    'dexterity',
    modifiers,
    attrOpts,
  );
  const effectiveStrength = getEffectivePhysicalAttribute(
    pokemon,
    'strength',
    modifiers,
    attrOpts,
  );
  const effectiveSpecial = getEffectivePhysicalAttribute(
    pokemon,
    'special',
    modifiers,
    attrOpts,
  );
  const effectiveVitality = getEffectivePhysicalAttribute(
    pokemon,
    'vitality',
    modifiers,
    attrOpts,
  );
  const effectiveInsight = getEffectivePhysicalAttribute(
    pokemon,
    'insight',
    modifiers,
    attrOpts,
  );

  const baseInitiative =
    effectiveDexterity +
    finiteOr(pokemon.skills?.alert) +
    rankCfg.flatStatBonus +
    (held?.bonusInitiative ?? 0);

  const evasionPool =
    effectiveDexterity +
    finiteOr(pokemon.skills?.evasion) +
    rankCfg.skillRollBonusDice;

  const clashSkill = finiteOr(pokemon.skills?.clash);
  const clashPhysicalPool =
    effectiveStrength +
    clashSkill +
    rankCfg.skillRollBonusDice;

  const clashSpecialPool =
    effectiveSpecial +
    clashSkill +
    rankCfg.skillRollBonusDice;

  const maxKnownMoves = insightAttr + 3;
  const pain = getPainPenalization(finiteOr(pokemon.currentHp), maxHp);

  return {
    maxHp,
    maxWill,
    baseDefense,
    baseSpDefense,
    effectiveDefense,
    effectiveSpDefense,
    baseInitiative,
    effectiveDexterity,
    effectiveStrength,
    effectiveSpecial,
    effectiveVitality,
    effectiveInsight,
    evasionPool,
    clashPhysicalPool,
    clashSpecialPool,
    maxKnownMoves,
    pain,
  };
}
