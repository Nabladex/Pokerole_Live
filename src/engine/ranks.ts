import { hasAbility } from './abilities';
import { getHeldItemEffect, isHeldItemActive } from './heldItems';
import { hasPermanentStatusProblem } from './statuses';
import {
  resolveCombatStatCap,
  resolveTransformationCombatModifiers,
} from './transformations';
import type {
  ActiveTransformation,
  DefenseRuleMode,
  PhysicalAttributeKey,
  PokemonInstance,
  PokemonSpecies,
  RankId,
  StatModifiers,
  TerrainId,
  WeatherId,
} from '../types';

export interface RankConfig {
  id: RankId;
  nameIt: string;
  nameEn: string;
  tier: number;
  attributePoints: number;
  socialPoints: number;
  skillPoints: number;
  skillLimit: number;
  maxTargets: number;
  rankUpTpCost: number;
  catchRequired: number;
  beyondStandardCatchTable: boolean;
  skillRollBonusDice: number;
  flatStatBonus: number;
  attributeLimitBonus: number;
  color: string;
}

export const RANK_ORDER: readonly RankId[] = [
  'starter',
  'rookie',
  'standard',
  'advanced',
  'expert',
  'ace',
  'master',
  'champion',
] as const;

export const RANK_CONFIGS: Record<RankId, RankConfig> = {
  starter: {
    id: 'starter',
    nameIt: 'Iniziale',
    nameEn: 'Starter',
    tier: 1,
    attributePoints: 0,
    socialPoints: 0,
    skillPoints: 5,
    skillLimit: 1,
    maxTargets: 1,
    rankUpTpCost: 0,
    catchRequired: 3,
    beyondStandardCatchTable: false,
    skillRollBonusDice: 0,
    flatStatBonus: 0,
    attributeLimitBonus: 0,
    color: '#cbd5e1',
  },
  rookie: {
    id: 'rookie',
    nameIt: 'Principiante',
    nameEn: 'Rookie',
    tier: 2,
    attributePoints: 2,
    socialPoints: 2,
    skillPoints: 10,
    skillLimit: 2,
    maxTargets: 2,
    rankUpTpCost: 5,
    catchRequired: 4,
    beyondStandardCatchTable: false,
    skillRollBonusDice: 0,
    flatStatBonus: 0,
    attributeLimitBonus: 0,
    color: '#ef4444',
  },
  standard: {
    id: 'standard',
    nameIt: 'Standard',
    nameEn: 'Standard',
    tier: 3,
    attributePoints: 4,
    socialPoints: 4,
    skillPoints: 14,
    skillLimit: 3,
    maxTargets: 3,
    rankUpTpCost: 15,
    catchRequired: 6,
    beyondStandardCatchTable: false,
    skillRollBonusDice: 0,
    flatStatBonus: 0,
    attributeLimitBonus: 0,
    color: '#3b82f6',
  },
  advanced: {
    id: 'advanced',
    nameIt: 'Avanzato',
    nameEn: 'Advanced',
    tier: 4,
    attributePoints: 6,
    socialPoints: 6,
    skillPoints: 17,
    skillLimit: 4,
    maxTargets: 4,
    rankUpTpCost: 25,
    catchRequired: 8,
    beyondStandardCatchTable: false,
    skillRollBonusDice: 0,
    flatStatBonus: 0,
    attributeLimitBonus: 0,
    color: '#eab308',
  },
  expert: {
    id: 'expert',
    nameIt: 'Esperto',
    nameEn: 'Expert',
    tier: 5,
    attributePoints: 8,
    socialPoints: 8,
    skillPoints: 19,
    skillLimit: 5,
    maxTargets: 5,
    rankUpTpCost: 30,
    catchRequired: 9,
    beyondStandardCatchTable: false,
    skillRollBonusDice: 0,
    flatStatBonus: 0,
    attributeLimitBonus: 0,
    color: '#22c55e',
  },
  ace: {
    id: 'ace',
    nameIt: 'Asso',
    nameEn: 'Ace',
    tier: 6,
    attributePoints: 10,
    socialPoints: 10,
    skillPoints: 20,
    skillLimit: 5,
    maxTargets: 6,
    rankUpTpCost: 35,
    catchRequired: 10,
    beyondStandardCatchTable: false,
    skillRollBonusDice: 0,
    flatStatBonus: 0,
    attributeLimitBonus: 0,
    color: '#f97316',
  },
  master: {
    id: 'master',
    nameIt: 'Maestro',
    nameEn: 'Master',
    tier: 7,
    attributePoints: 10,
    socialPoints: 10,
    skillPoints: 22,
    skillLimit: 5,
    maxTargets: 8,
    rankUpTpCost: 40,
    catchRequired: 12,
    beyondStandardCatchTable: true,
    skillRollBonusDice: 2,
    flatStatBonus: 3,
    attributeLimitBonus: 0,
    color: '#c084fc',
  },
  champion: {
    id: 'champion',
    nameIt: 'Campione',
    nameEn: 'Champion',
    tier: 8,
    attributePoints: 14,
    socialPoints: 14,
    skillPoints: 25,
    skillLimit: 5,
    maxTargets: 10,
    rankUpTpCost: 50,
    catchRequired: 14,
    beyondStandardCatchTable: true,
    skillRollBonusDice: 2,
    flatStatBonus: 3,
    attributeLimitBonus: 2,
    color: '#f59e0b',
  },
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
  return RANK_ORDER[idx + 1];
}

export const MAX_COMBAT_STAT = 10;
export const MAX_DEFENSE_STAT = 12;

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
  evasionPool: number;
  clashPhysicalPool: number;
  clashSpecialPool: number;
  maxKnownMoves: number;
  pain: PainPenalizationInfo;
}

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
  },
): number {
  const isBladeStance =
    hasAbility(pokemon, 'accendilotta', 'stance-change') &&
    Boolean(pokemon.bladeFormeActive);
  let effectiveAttr: PhysicalAttributeKey = attr;
  if (isBladeStance) {
    if (attr === 'strength') effectiveAttr = 'vitality';
    else if (attr === 'vitality') effectiveAttr = 'strength';
    else if (attr === 'special') effectiveAttr = 'insight';
    else if (attr === 'insight') effectiveAttr = 'special';
  }
  const base = pokemon.attributes[effectiveAttr];
  const held = isHeldItemActive(pokemon)
    ? getHeldItemEffect(pokemon.heldItem)
    : undefined;
  const weatherKey = (options?.weather as string | undefined)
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
    // Non-stacking between moves, Tailwind, & items (Corebook p. 78-79, 130, 543)
    const combinedMod =
      (moveMod > 0 || itemMod > 0 || tailwindBonus > 0
        ? Math.max(0, moveMod, itemMod, tailwindBonus)
        : 0) +
      (moveMod < 0 || itemMod < 0 ? Math.min(0, moveMod, itemMod) : 0);
    let abilityDexBonus = 0;
    if (
      hasAbility(pokemon, 'agiltecnica', 'unburden') &&
      (pokemon.itemKnockedOff || pokemon.itemConsumedInBattle)
    ) {
      abilityDexBonus += 2;
    }
    if (
      options?.terrain === 'electric' &&
      hasAbility(pokemon, 'codasurf', 'surge-surfer')
    ) {
      abilityDexBonus += 2;
    }
    if (
      (weatherKey === 'sunny' ||
        weatherKey === 'sun' ||
        weatherKey === 'harsh-sun' ||
        weatherKey === 'harsh-sunlight') &&
      hasAbility(pokemon, 'clorofilla', 'chlorophyll')
    ) {
      abilityDexBonus += 2;
    }
    if (
      (weatherKey === 'rain' || weatherKey === 'heavy-rain') &&
      hasAbility(pokemon, 'nuotovelox', 'swift-swim')
    ) {
      abilityDexBonus += 2;
    }
    if (
      weatherKey === 'sandstorm' &&
      hasAbility(pokemon, 'remasabbia', 'sand-rush')
    ) {
      abilityDexBonus += 1;
    }
    if (
      (weatherKey === 'hail' || weatherKey === 'snow') &&
      hasAbility(pokemon, 'spalaneve', 'slush-rush')
    ) {
      abilityDexBonus += 2;
    }
    const transformDexBonus = transformMods?.attackerDexterityBonus ?? 0;
    // ITA Corebook p. 79: positive Dex bonuses (weather/terrain/Tailwind) apply
    // BEFORE Paralysis (−2) so a paralyzed Pokémon does not lose its speed bonuses.
    let val = clampCombatStat(
      base + abilityDexBonus + transformDexBonus + combinedMod,
      statCap,
    );
    // ITA Corebook p. 90: Paralysis stacks with other reductions and can lower Dexterity down to 0.
    if ((pokemon.statuses ?? []).some((s) => s.id === 'paralysis')) {
      val = Math.max(0, val - 2);
    }
    return val;
  }

  let abilityBonus = 0;
  let moveMod = 0;
  let itemMod = 0;
  if (attr === 'strength') {
    const hasStatusAilment = hasPermanentStatusProblem(pokemon.statuses);
    if (hasAbility(pokemon, 'guts') && hasStatusAilment) {
      abilityBonus += 2;
    }
    if (
      (weatherKey === 'sunny' ||
        weatherKey === 'sun' ||
        weatherKey === 'harsh-sun' ||
        weatherKey === 'harsh-sunlight') &&
      hasAbility(pokemon, 'ritmo-doricalco', 'orichalcum-pulse')
    ) {
      abilityBonus += 2;
    }
    moveMod = modifiers?.strength ?? 0;
    itemMod = held?.bonusStrength ?? 0;
  } else if (attr === 'special') {
    if (
      options?.terrain === 'electric' &&
      hasAbility(pokemon, 'motore-adronico', 'hadron-engine')
    ) {
      abilityBonus += 2;
    }
    moveMod = modifiers?.special ?? 0;
    itemMod = held?.bonusSpecial ?? 0;
  }

  const combinedMoveItem =
    (moveMod > 0 || itemMod > 0 ? Math.max(0, moveMod, itemMod) : 0) +
    (moveMod < 0 || itemMod < 0 ? Math.min(0, moveMod, itemMod) : 0);
  const transformAttrBonus =
    attr === 'strength'
      ? (transformMods?.attackerStrengthBonus ?? 0)
      : attr === 'special'
        ? (transformMods?.attackerSpecialBonus ?? 0)
        : 0;

  return clampCombatStat(
    base + abilityBonus + transformAttrBonus + combinedMoveItem,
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
  },
): DerivedPokemonStats {
  const rankCfg = RANK_CONFIGS[pokemon.rank];
  const alphaHpBonus = pokemon.isAlpha ? 2 : 0;
  const vitaminHpBonus = pokemon.vitaminHpBonus ?? 0;
  const vitaminDefenseBonus = pokemon.vitaminDefenseBonus ?? 0;
  const vitaminSpDefenseBonus = pokemon.vitaminSpDefenseBonus ?? 0;
  const vitaminWillBonus = pokemon.vitaminWillBonus ?? 0;
  const held = isHeldItemActive(pokemon)
    ? getHeldItemEffect(pokemon.heldItem)
    : undefined;
  const evioliteBonus =
    held?.eviolite && species.evolutiveStage !== 'Final' ? 1 : 0;

  const isBladeStance =
    hasAbility(pokemon, 'accendilotta', 'stance-change') &&
    Boolean(pokemon.bladeFormeActive);
  const effectiveVitalityForDef = isBladeStance
    ? pokemon.attributes.strength
    : pokemon.attributes.vitality;
  const effectiveInsightForDef = isBladeStance
    ? pokemon.attributes.special
    : pokemon.attributes.insight;

  const maxHpVitality =
    pokemon.transformedState?.originalAttributes.vitality ??
    pokemon.attributes.vitality;
  const maxHp =
    species.baseHp +
    maxHpVitality +
    alphaHpBonus +
    vitaminHpBonus +
    rankCfg.flatStatBonus;

  const innerFocusWillBonus = hasAbility(
    pokemon,
    'forza-interiore',
    'inner-focus',
  )
    ? 1
    : 0;
  const maxWill =
    pokemon.attributes.insight +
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

  const defMove = modifiers?.defense ?? 0;
  const defItem = (held?.bonusDefense ?? 0) + evioliteBonus;
  const defAbility =
    !options?.ignoreDefenderAbility &&
    options?.terrain === 'grassy' &&
    hasAbility(pokemon, 'peloderba', 'grass-pelt')
      ? 2
      : 0;
  const defMod =
    (defMove > 0 || defItem > 0 ? Math.max(0, defMove, defItem) : 0) +
    (defMove < 0 || defItem < 0 ? Math.min(0, defMove, defItem) : 0);

  const spDefMove = modifiers?.spDefense ?? 0;
  const spDefItem = (held?.bonusSpDefense ?? 0) + evioliteBonus;
  const spDefMod =
    (spDefMove > 0 || spDefItem > 0 ? Math.max(0, spDefMove, spDefItem) : 0) +
    (spDefMove < 0 || spDefItem < 0 ? Math.min(0, spDefMove, spDefItem) : 0);

  const defenderTransformMods = options?.activeTransform
    ? resolveTransformationCombatModifiers({
        defender: pokemon,
        defenderSpecies: species,
        defenderTransform: options.activeTransform,
      })
    : undefined;

  const defenseCap = resolveCombatStatCap({
    rank: pokemon.rank,
    transform: options?.activeTransform,
    speciesId: species.id,
  });

  const effectiveDefense = clampDefenseStat(
    baseDefense +
      defAbility +
      defMod +
      (defenderTransformMods?.defenderDefenseBonus ?? 0),
    Math.max(baseDefense, defenseCap),
  );
  const effectiveSpDefense = clampDefenseStat(
    baseSpDefense +
      spDefMod +
      (defenderTransformMods?.defenderSpDefenseBonus ?? 0),
    Math.max(baseSpDefense, defenseCap),
  );

  const attrOpts = {
    weather: options?.weather,
    terrain: options?.terrain,
    tailwindActive: options?.tailwindActive,
    activeTransform: options?.activeTransform,
    speciesId: species.id,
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

  const baseInitiative =
    effectiveDexterity +
    (pokemon.skills.alert ?? 0) +
    rankCfg.flatStatBonus +
    (held?.bonusInitiative ?? 0);

  const evasionPool =
    effectiveDexterity +
    (pokemon.skills.evasion ?? 0) +
    rankCfg.skillRollBonusDice;

  const clashPhysicalPool =
    effectiveStrength +
    (pokemon.skills.clash ?? 0) +
    rankCfg.skillRollBonusDice;

  const clashSpecialPool =
    effectiveSpecial +
    (pokemon.skills.clash ?? 0) +
    rankCfg.skillRollBonusDice;

  const maxKnownMoves = pokemon.attributes.insight + 3;
  const pain = getPainPenalization(pokemon.currentHp, maxHp);

  return {
    maxHp,
    maxWill,
    baseDefense,
    baseSpDefense,
    effectiveDefense,
    effectiveSpDefense,
    baseInitiative,
    effectiveDexterity,
    evasionPool,
    clashPhysicalPool,
    clashSpecialPool,
    maxKnownMoves,
    pain,
  };
}
