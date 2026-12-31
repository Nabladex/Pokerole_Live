import {
  getEffectiveAbilityId,
  getPowerAbilityStrengthBonus,
  type AbilityFieldContext,
} from './abilities';
import { calculateBaseStats } from './baseStats';
import { rollDicePool, type DiceRollResult } from './dice';
import {
  getHeldItemEffect,
  getSpeciesSpecificHeldItemBonuses,
  getTrainingWeightsStatBonus,
  isHeldItemActive,
} from './heldItems';
import { clampFinite, clampFiniteInt } from './numericGuards';
import {
  resolveCombatStatCap,
  resolveTransformationCombatModifiers,
} from './transformations';
import {
  resolvePokemonFieldContext,
  type WeatherContextPokemon,
} from './weather';
import type {
  ActiveStatus,
  ActiveTransformation,
  AttributeOrTraitKey,
  DefenseRuleMode,
  ItemData,
  PhysicalAttributeKey,
  PokemonInstance,
  PokemonSkillKey,
  PokemonSpecies,
  StatModifiers,
  TerrainId,
  WeatherId,
} from '../types';

import {
  MAX_COMBAT_STAT,
  POKEROLE_NATURES_IT,
  RANK_CONFIGS,
  RANK_ORDER,
  clampCombatStat,
  clampDefenseStat,
  getNextRank,
  getPainPenalization,
  getRankConfig,
  getRankIndex,
  getTrainerAttributeCap,
  type PainPenalizationInfo,
  type RankConfig,
} from './rankConfigs';
export {
  MAX_COMBAT_STAT,
  POKEROLE_NATURES_IT,
  RANK_CONFIGS,
  RANK_ORDER,
  clampCombatStat,
  clampDefenseStat,
  getNextRank,
  getPainPenalization,
  getRankConfig,
  getRankIndex,
  getTrainerAttributeCap,
  type PainPenalizationInfo,
  type RankConfig,
};

function hasPermanentStatusProblem(
  statuses: readonly ActiveStatus[] | undefined,
): boolean {
  if (!statuses || statuses.length === 0) return false;
  return statuses.some(
    (s) =>
      s.id !== 'confusion' && s.id !== 'disabled' && s.id !== 'infatuation',
  );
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
  const trainingWeightsBonus = getTrainingWeightsStatBonus(
    pokemon,
    attr,
    options?.itemsMap,
  );

  if (attr === 'strength') {
    const hasStatusAilment = hasPermanentStatusProblem(pokemon.statuses);
    if (effectiveAbility === 'guts' && hasStatusAilment) {
      abilityBonus += 2;
    }
    if (effectiveAbility === 'huge-power' || effectiveAbility === 'pure-power') {
      abilityBonus += getPowerAbilityStrengthBonus(pokemon.rank);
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
    if (
      (weatherKey === 'sunny' ||
        weatherKey === 'sun' ||
        weatherKey === 'harsh-sun' ||
        weatherKey === 'harsh-sunlight') &&
      effectiveAbility === 'solar-power'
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
  const {
    maxHp,
    maxWill,
    baseDefense,
    baseSpDefense,
    maxKnownMoves,
    pain,
  } = calculateBaseStats(pokemon, species, defenseMode, {
    effectiveAbilityId: effectiveAbility,
  });
  const held = isHeldItemActive(pokemon)
    ? getHeldItemEffect(pokemon.heldItem, options?.itemsMap)
    : undefined;
  const evioliteBonus =
    held?.eviolite &&
    (species.evolutiveStage === 'First' || species.evolutiveStage === 'Second')
      ? 1
      : 0;

  const defenderTransformMods = options?.activeTransform
    ? resolveTransformationCombatModifiers({
        defender: pokemon,
        defenderSpecies: species,
        defenderTransform: options.activeTransform,
      })
    : undefined;

  const trainingWeightsDefBonus = getTrainingWeightsStatBonus(
    pokemon,
    'defense',
    options?.itemsMap,
  );
  const trainingWeightsSpDefBonus = getTrainingWeightsStatBonus(
    pokemon,
    'spDefense',
    options?.itemsMap,
  );
  const trainingWeightsWillBonus = getTrainingWeightsStatBonus(
    pokemon,
    'will',
    options?.itemsMap,
  );
  const trainingWeightsInitBonus = getTrainingWeightsStatBonus(
    pokemon,
    'initiative',
    options?.itemsMap,
  );
  const trainingWeightsEvasionBonus = getTrainingWeightsStatBonus(
    pokemon,
    'evasion',
    options?.itemsMap,
  );

  const defMove = modifiers?.defense ?? 0;
  const defItem =
    (held?.bonusDefense ?? 0) + evioliteBonus + trainingWeightsDefBonus;
  const defTransform = defenderTransformMods?.defenderDefenseBonus ?? 0;
  let defAbility = 0;
  if (!options?.ignoreDefenderAbility) {
    if (options?.terrain === 'grassy' && effectiveAbility === 'peloderba') {
      defAbility += 2;
    }
    if (
      effectiveAbility === 'marvel-scale' &&
      hasPermanentStatusProblem(pokemon.statuses)
    ) {
      defAbility += 2;
    }
  }
  // Non-stacking between moves, items, & Gigamax (Corebook p. 78-79, 616)
  const defMod =
    (defMove > 0 || defItem > 0 || defTransform > 0
      ? Math.max(0, defMove, defItem, defTransform)
      : 0) +
    (defMove < 0 || defItem < 0 ? Math.min(0, defMove, defItem) : 0);

  const spDefMove = modifiers?.spDefense ?? 0;
  const spDefItem =
    (held?.bonusSpDefense ?? 0) + evioliteBonus + trainingWeightsSpDefBonus;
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
    (held?.bonusInitiative ?? 0) +
    trainingWeightsInitBonus;

  const evasionPool =
    effectiveDexterity +
    finiteOr(pokemon.skills?.evasion) +
    rankCfg.skillRollBonusDice +
    trainingWeightsEvasionBonus;

  const clashSkill = finiteOr(pokemon.skills?.clash);
  const clashPhysicalPool =
    effectiveStrength +
    clashSkill +
    rankCfg.skillRollBonusDice;

  const clashSpecialPool =
    effectiveSpecial +
    clashSkill +
    rankCfg.skillRollBonusDice;

  return {
    maxHp,
    maxWill: maxWill + trainingWeightsWillBonus,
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

export interface SkillCheckResult {
  actorName: string;
  actorKind: 'trainer' | 'pokemon';
  attributeLabel: string;
  attributeValue: number;
  skillLabel: string;
  skillValue: number;
  rankBonusDice: number;
  extraDice: number;
  dicePool: number;
  requiredSuccesses: number;
  painPenalty: number;
  confusionPenalty: number;
  cursedPenalty?: number;
  bonusWillSuccess: number;
  diceRoll: DiceRollResult;
  netSuccesses: number;
  succeeded: boolean;
  isCriticalSuccess: boolean;
  isCriticalFailure: boolean;
  formulaText: string;
  summaryText: string;
}

export interface PokemonSkillCheckInput {
  pokemon: PokemonInstance;
  species: PokemonSpecies;
  defenseMode: DefenseRuleMode;
  attribute: AttributeOrTraitKey;
  skill?: PokemonSkillKey | 'none';
  extraDice?: number;
  requiredSuccesses?: number;
  spendWillForSuccess?: boolean;
  ignorePainWithWill?: boolean;
  ignoredPainSuccesses?: number;
  contextLabel?: string;
  modifiers?: StatModifiers;
  weather?: WeatherId;
  terrain?: TerrainId;
  tailwindActive?: boolean;
  activeTransform?: ActiveTransformation;
}

const POKEMON_ATTR_LABELS_IT: Record<AttributeOrTraitKey, string> = {
  strength: 'Forza',
  dexterity: 'Destrezza',
  vitality: 'Vitalità',
  special: 'Speciale',
  insight: 'Percezione',
  tough: 'Grinta',
  cool: 'Classe',
  beauty: 'Bellezza',
  cute: 'Grazia',
  clever: 'Acume',
  will: 'Volontà',
};

const POKEMON_SKILL_LABELS_IT: Record<PokemonSkillKey, string> = {
  brawl: 'Rissa',
  channel: 'Incanalare',
  clash: 'Contrasto',
  evasion: 'Evasione',
  alert: 'Allerta',
  athletic: 'Atletica',
  nature: 'Natura',
  stealth: 'Furtività',
  charm: 'Fascino',
  etiquette: 'Etichetta',
  intimidate: 'Intimidire',
  perform: 'Esibire',
};

export function rollPokemonSkillCheck(
  input: PokemonSkillCheckInput,
  rng: () => number = Math.random,
): SkillCheckResult {
  const { pokemon, species, defenseMode } = input;
  const rankCfg = getRankConfig(pokemon.rank);
  const derivedOptions = {
    weather: input.weather,
    terrain: input.terrain,
    tailwindActive: input.tailwindActive,
    activeTransform: input.activeTransform,
  };
  const derived = calculateDerivedStats(
    pokemon,
    species,
    defenseMode,
    input.modifiers,
    derivedOptions,
  );

  let attrValue = 1;
  if (input.attribute === 'will') {
    attrValue = derived.maxWill;
  } else if (
    input.attribute === 'dexterity' ||
    input.attribute === 'strength' ||
    input.attribute === 'vitality' ||
    input.attribute === 'special' ||
    input.attribute === 'insight'
  ) {
    attrValue = getEffectivePhysicalAttribute(
      pokemon,
      input.attribute,
      input.modifiers,
      {
        ...derivedOptions,
        speciesId: species.id,
      },
    );
  } else {
    attrValue = Math.max(0, finiteOr(pokemon.socialAttributes?.[input.attribute], 1));
  }

  const skillLabel =
    input.skill && input.skill !== 'none'
      ? POKEMON_SKILL_LABELS_IT[input.skill]
      : 'Nessuna';
  const skillValue =
    input.skill && input.skill !== 'none'
      ? Math.max(0, finiteOr(pokemon.skills?.[input.skill], 0))
      : 0;

  const extraDice = finiteOr(input.extraDice, 0);
  const dicePool = Math.max(
    0,
    attrValue + skillValue + rankCfg.skillRollBonusDice + extraDice,
  );
  const requiredSuccesses = clampFinite(input.requiredSuccesses, 1, 10, 1);
  const painPenalty =
    input.attribute === 'vitality' ||
    input.attribute === 'will' ||
    input.ignorePainWithWill === true
      ? 0
      : Math.max(
          0,
          derived.pain.penalty -
            clampFiniteInt(input.ignoredPainSuccesses, 0, 3, 0),
        );
  const confusionPenalty = (pokemon.statuses ?? []).some(
    (s) => s.id === 'confusion',
  )
    ? rankCfg.tier <= 3
      ? 1
      : rankCfg.tier <= 6
        ? 2
        : 3
    : 0;
  const cursedPenalty = pokemon.isCursed ? 1 : 0;

  const diceRoll = rollDicePool(dicePool, rng);
  const bonusWillSuccess = input.spendWillForSuccess ? 1 : 0;
  const rolledNetSuccesses = Math.max(
    0,
    diceRoll.successes - painPenalty - confusionPenalty - cursedPenalty,
  );
  const netSuccesses = rolledNetSuccesses + bonusWillSuccess;
  const succeeded = netSuccesses >= requiredSuccesses;
  const isCriticalSuccess = succeeded && netSuccesses >= requiredSuccesses + 3;
  const isCriticalFailure =
    !succeeded && netSuccesses <= requiredSuccesses - 3;

  const attrLabel = POKEMON_ATTR_LABELS_IT[input.attribute];
  const parts = [`${attrValue} ${attrLabel}`];
  if (skillLabel !== 'Nessuna') parts.push(`${skillValue} ${skillLabel}`);
  if (rankCfg.skillRollBonusDice > 0) parts.push(`+${rankCfg.skillRollBonusDice} Rango`);
  if (extraDice !== 0) parts.push(`${extraDice > 0 ? '+' : ''}${extraDice} Mod`);

  const formulaText = `${parts.join(' + ')} = ${dicePool} d6 (Difficoltà: ${requiredSuccesses})`;
  const outcomeTag = isCriticalSuccess
    ? 'Successo Critico!'
    : succeeded
      ? 'Riuscito!'
      : isCriticalFailure
        ? 'Fallimento Critico!'
        : 'Fallito';
  const prefix = input.contextLabel ? `[${input.contextLabel}] ` : '';
  const cursedNote = cursedPenalty > 0 ? ' [Maledizione -1 succ.]' : '';
  const summaryText = `${prefix}${pokemon.nickname} — ${formulaText}${cursedNote} → ${netSuccesses} succ. → ${outcomeTag}`;

  return {
    actorName: pokemon.nickname,
    actorKind: 'pokemon',
    attributeLabel: attrLabel,
    attributeValue: attrValue,
    skillLabel,
    skillValue,
    rankBonusDice: rankCfg.skillRollBonusDice,
    extraDice,
    dicePool,
    requiredSuccesses,
    painPenalty,
    confusionPenalty,
    cursedPenalty,
    bonusWillSuccess,
    diceRoll,
    netSuccesses,
    succeeded,
    isCriticalSuccess,
    isCriticalFailure,
    formulaText,
    summaryText,
  };
}
