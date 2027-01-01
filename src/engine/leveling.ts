import { getOwnRecordValue } from '../utils/recordGuards';
import { calculateBaseStats } from './baseStats';
import {
  POKEROLE_NATURES_IT,
  RANK_ORDER,
  findRankConfig,
  getNextRank,
  getRankConfig,
  getRankIndex,
} from './rankConfigs';
import type {
  DefenseRuleMode,
  ItemData,
  MoveData,
  PhysicalAttributeKey,
  PokemonInstance,
  PokemonSkillKey,
  PokemonSpecies,
  RankId,
  SocialAttributeKey,
  Trainer,
  WildArchetype,
} from '../types';

export interface RankBudget {
  attributePoints: number;
  socialPoints: number;
  skillPoints: number;
  skillLimit: number;
  maxTargets: number;
}

export function getRankBudget(rank: RankId): RankBudget {
  const cfg = getRankConfig(rank);
  return {
    attributePoints: cfg.attributePoints,
    socialPoints: cfg.socialPoints,
    skillPoints: cfg.skillPoints,
    skillLimit: cfg.skillLimit,
    maxTargets: cfg.maxTargets,
  };
}

export type RareCandyTargetAttribute =
  | PhysicalAttributeKey
  | SocialAttributeKey;

export function getEffectiveAttributeMax(
  species: PokemonSpecies,
  rank: RankId,
  attr: PhysicalAttributeKey,
  pokemon?: PokemonInstance,
): number {
  const cfg = getRankConfig(rank);
  const attributeLimitBonus = cfg.attributeLimitBonus;
  return (
    species.attributes[attr].max +
    attributeLimitBonus +
    getSanitizedRareCandyBoost(pokemon, attr)
  );
}

export function getEffectiveSocialAttributeMin(
  pokemon: PokemonInstance | undefined,
  attr: SocialAttributeKey,
): number {
  return 1 + getSanitizedRareCandyBoost(pokemon, attr);
}

export function getEffectiveSocialAttributeMax(
  rank: RankId,
  attr: SocialAttributeKey,
  pokemon?: PokemonInstance,
): number {
  const cfg = getRankConfig(rank);
  return 5 + cfg.attributeLimitBonus + getSanitizedRareCandyBoost(pokemon, attr);
}

export interface PointSpendingSummary {
  attributePointsSpent: number;
  attributePointsBudget: number;
  attributePointsRemaining: number;
  socialPointsSpent: number;
  socialPointsBudget: number;
  socialPointsRemaining: number;
  skillPointsSpent: number;
  skillPointsBudget: number;
  skillPointsRemaining: number;
  skillLimit: number;
}

const PHYSICAL_KEYS: readonly PhysicalAttributeKey[] = [
  'strength',
  'dexterity',
  'vitality',
  'special',
  'insight',
];

const SOCIAL_KEYS: readonly SocialAttributeKey[] = [
  'tough',
  'cool',
  'beauty',
  'cute',
  'clever',
];

const POKEMON_SKILLS: readonly PokemonSkillKey[] = [
  'brawl',
  'channel',
  'clash',
  'evasion',
  'alert',
  'athletic',
  'nature',
  'stealth',
  'charm',
  'etiquette',
  'intimidate',
  'perform',
];

export function getEffectiveAttributeMin(
  pokemon: PokemonInstance,
  species: PokemonSpecies,
  attr: PhysicalAttributeKey,
): number {
  return (
    species.attributes[attr].min +
    (pokemon.vitaminBoosts?.[attr] ?? 0) +
    (pokemon.rareCandyBoosts?.[attr] ?? 0)
  );
}

export function getSpentPoints(
  pokemon: PokemonInstance,
  species: PokemonSpecies,
): PointSpendingSummary {
  const budget = getRankBudget(pokemon.rank);

  const attributePointsSpent = PHYSICAL_KEYS.reduce(
    (sum, key) =>
      sum +
      Math.max(
        0,
        pokemon.attributes[key] -
          species.attributes[key].min -
          (pokemon.vitaminBoosts?.[key] ?? 0) -
          (pokemon.rareCandyBoosts?.[key] ?? 0),
      ),
    0,
  );
  const socialPointsSpent = SOCIAL_KEYS.reduce(
    (sum, key) =>
      sum +
      Math.max(
        0,
        pokemon.socialAttributes[key] -
          1 -
          getSanitizedRareCandyBoost(pokemon, key),
      ),
    0,
  );
  const skillPointsSpent = POKEMON_SKILLS.reduce(
    (sum, key) => sum + (pokemon.skills[key] ?? 0),
    0,
  );

  return {
    attributePointsSpent,
    attributePointsBudget: budget.attributePoints,
    attributePointsRemaining: budget.attributePoints - attributePointsSpent,
    socialPointsSpent,
    socialPointsBudget: budget.socialPoints,
    socialPointsRemaining: budget.socialPoints - socialPointsSpent,
    skillPointsSpent,
    skillPointsBudget: budget.skillPoints,
    skillPointsRemaining: budget.skillPoints - skillPointsSpent,
    skillLimit: budget.skillLimit,
  };
}

export function getLearnableMovesForRank(
  species: PokemonSpecies,
  rank: RankId,
): string[] {
  const currentIndex = getRankIndex(rank);
  return species.learnset
    .filter((entry) => getRankIndex(entry.rank) <= currentIndex)
    .map((entry) => entry.moveId);
}

function getNewlyUnlockedMoves(
  species: PokemonSpecies,
  newRank: RankId,
): string[] {
  return species.learnset
    .filter((entry) => entry.rank === newRank)
    .map((entry) => entry.moveId);
}

export interface RankUpResult {
  ok?: boolean;
  errorIt?: string;
  updatedPokemon: PokemonInstance;
  previousRank: RankId;
  newRank: RankId;
  gainedAttributePoints: number;
  gainedSocialPoints: number;
  gainedSkillPoints: number;
  newSkillLimit: number;
  newMaxHp: number;
  newMaxWill: number;
  newlyUnlockedMoveIds: string[];
  tpSpent: number;
}

export function rankUpPokemon(
  pokemon: PokemonInstance,
  species: PokemonSpecies,
  defenseMode: DefenseRuleMode,
  options: {
    spendTp?: boolean;
    trainerRank?: RankId;
    allowMasterOverride?: boolean;
  } = {},
): RankUpResult {
  const previousRank = pokemon.rank;
  const nextRank = getNextRank(previousRank);
  if (!nextRank) {
    throw new Error('Cannot rank up past Champion rank.');
  }

  const prevCfg = getRankConfig(previousRank);
  const nextCfg = getRankConfig(nextRank);

  const oldStats = calculateBaseStats(pokemon, species, defenseMode);
  const availableTp = Number.isFinite(pokemon.trainingPoints)
    ? Math.max(0, pokemon.trainingPoints)
    : 0;
  const tpSpent = options.spendTp ? nextCfg.rankUpTpCost : 0;

  if (
    options.trainerRank &&
    !options.allowMasterOverride &&
    getRankIndex(nextRank) > getRankIndex(options.trainerRank)
  ) {
    const trainerCfg = getRankConfig(options.trainerRank, 'starter');
    return {
      ok: false,
      errorIt: `Non puoi allenare ${pokemon.nickname} oltre il Rango del suo Allenatore (${trainerCfg.nameIt}): promozione a ${nextCfg.nameIt} bloccata (Corebook pag. 31 / 111; usa Override Master per forzare).`,
      updatedPokemon: pokemon,
      previousRank,
      newRank: previousRank,
      gainedAttributePoints: 0,
      gainedSocialPoints: 0,
      gainedSkillPoints: 0,
      newSkillLimit: prevCfg.skillLimit,
      newMaxHp: oldStats.maxHp,
      newMaxWill: oldStats.maxWill,
      newlyUnlockedMoveIds: [],
      tpSpent: 0,
    };
  }

  if (options.spendTp && availableTp < tpSpent) {
    return {
      ok: false,
      errorIt: `Punti Allenamento insufficienti per salire a ${nextCfg.nameIt} (richiesti: ${tpSpent} PA, disponibili: ${availableTp} PA).`,
      updatedPokemon: pokemon,
      previousRank,
      newRank: previousRank,
      gainedAttributePoints: 0,
      gainedSocialPoints: 0,
      gainedSkillPoints: 0,
      newSkillLimit: prevCfg.skillLimit,
      newMaxHp: oldStats.maxHp,
      newMaxWill: oldStats.maxWill,
      newlyUnlockedMoveIds: [],
      tpSpent: 0,
    };
  }

  const updatedPokemon: PokemonInstance = {
    ...pokemon,
    rank: nextRank,
    trainingPoints: availableTp - tpSpent,
  };

  const newStats = calculateBaseStats(updatedPokemon, species, defenseMode);
  const hpDelta = Math.max(0, newStats.maxHp - oldStats.maxHp);
  const willDelta = Math.max(0, newStats.maxWill - oldStats.maxWill);

  updatedPokemon.currentHp = Math.min(
    newStats.maxHp,
    pokemon.currentHp + hpDelta,
  );
  updatedPokemon.currentWill = Math.min(
    newStats.maxWill,
    pokemon.currentWill + willDelta,
  );

  return {
    ok: true,
    updatedPokemon,
    previousRank,
    newRank: nextRank,
    gainedAttributePoints: nextCfg.attributePoints - prevCfg.attributePoints,
    gainedSocialPoints: nextCfg.socialPoints - prevCfg.socialPoints,
    gainedSkillPoints: nextCfg.skillPoints - prevCfg.skillPoints,
    newSkillLimit: nextCfg.skillLimit,
    newMaxHp: newStats.maxHp,
    newMaxWill: newStats.maxWill,
    newlyUnlockedMoveIds: getNewlyUnlockedMoves(species, nextRank),
    tpSpent,
  };
}

export interface CreatePokemonOptions {
  instanceId?: string;
  nickname?: string;
  abilityId?: string;
  nature?: string;
  isAlpha?: boolean;
  isWild?: boolean;
  defenseMode?: DefenseRuleMode;
  happiness?: number;
  loyalty?: number;
}

export function createPokemonFromSpecies(
  species: PokemonSpecies,
  rank: RankId,
  movesMap: Record<string, MoveData>,
  options: CreatePokemonOptions = {},
): PokemonInstance {
  const defenseMode = options.defenseMode ?? 'videogame';
  const learnableIds = getLearnableMovesForRank(species, rank).filter(
    (id) => Boolean(movesMap[id]),
  );

  const initialInsight = species.attributes.insight.min;
  const maxMoves = initialInsight + 3;
  const knownMoveIds = learnableIds.slice(0, maxMoves);

  const instance: PokemonInstance = {
    instanceId:
      options.instanceId ??
      `pkmn-${species.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    speciesId: species.id,
    nickname: options.nickname?.trim() || species.name,
    rank,
    abilityId: options.abilityId ?? species.abilities[0] ?? 'overgrow',
    nature: options.nature ?? 'Audace',
    isAlpha: options.isAlpha ?? false,
    isWild: options.isWild ?? false,
    attributes: {
      strength: species.attributes.strength.min,
      dexterity: species.attributes.dexterity.min,
      vitality: species.attributes.vitality.min,
      special: species.attributes.special.min,
      insight: species.attributes.insight.min,
    },
    socialAttributes: {
      tough: 1,
      cool: 1,
      beauty: 1,
      cute: 1,
      clever: 1,
    },
    skills: {},
    currentHp: 0,
    currentWill: 0,
    trainingPoints: 0,
    happiness: options.happiness ?? (options.isWild ? 2 : 2),
    loyalty: options.loyalty ?? (options.isWild ? 2 : 2),
    knownMoveIds,
    statuses: [],
  };

  const derived = calculateBaseStats(instance, species, defenseMode);
  instance.currentHp = derived.maxHp;
  instance.currentWill = derived.maxWill;

  return instance;
}

const ARCHETYPE_WEIGHTS: Record<WildArchetype, PhysicalAttributeKey[]> = {
  balanced: ['vitality', 'dexterity', 'strength', 'special', 'insight'],
  physical: ['strength', 'dexterity', 'vitality', 'insight', 'special'],
  special: ['special', 'dexterity', 'vitality', 'insight', 'strength'],
  fast: ['dexterity', 'strength', 'special', 'insight', 'vitality'],
  tank: ['vitality', 'insight', 'strength', 'special', 'dexterity'],
};

export interface GenerateWildOptions extends CreatePokemonOptions {
  archetype?: WildArchetype;
}

export function generateWildPokemon(
  species: PokemonSpecies,
  rank: RankId,
  movesMap: Record<string, MoveData>,
  options: GenerateWildOptions = {},
  rng: () => number = Math.random,
): PokemonInstance {
  const defenseMode = options.defenseMode ?? 'videogame';
  const archetype = options.archetype ?? 'balanced';
  const budget = getRankBudget(rank);

  const pickSafeIndex = (length: number): number => {
    if (length <= 1) return 0;
    const raw = rng();
    const safe = Number.isFinite(raw)
      ? Math.max(0, Math.min(0.999999999999, raw))
      : 0;
    return Math.max(0, Math.min(length - 1, Math.floor(safe * length)));
  };

  const chosenAbility =
    options.abilityId ??
    species.abilities[pickSafeIndex(species.abilities.length)] ??
    'overgrow';
  const chosenNature =
    options.nature ??
    POKEROLE_NATURES_IT[pickSafeIndex(POKEROLE_NATURES_IT.length)] ??
    'Audace';

  const attributes: Record<PhysicalAttributeKey, number> = {
    strength: species.attributes.strength.min,
    dexterity: species.attributes.dexterity.min,
    vitality: species.attributes.vitality.min,
    special: species.attributes.special.min,
    insight: species.attributes.insight.min,
  };

  // Distribute Attribute Points respecting species limits (+ Champion +2 bonus)
  let attrRemaining = budget.attributePoints;
  const priorityAttrs = ARCHETYPE_WEIGHTS[archetype];
  let safety = 0;
  while (attrRemaining > 0 && safety < 100) {
    safety++;
    let spentInPass = false;
    for (const attr of priorityAttrs) {
      if (attrRemaining <= 0) break;
      const cap = getEffectiveAttributeMax(species, rank, attr);
      if (attributes[attr] < cap) {
        attributes[attr] += 1;
        attrRemaining -= 1;
        spentInPass = true;
      }
    }
    if (!spentInPass) break;
  }

  // Distribute Social Points respecting rank attribute limit (5, or 7 at Champion)
  const socialAttributes: Record<SocialAttributeKey, number> = {
    tough: 1,
    cool: 1,
    beauty: 1,
    cute: 1,
    clever: 1,
  };
  let socialRemaining = budget.socialPoints;
  let socialIdx = pickSafeIndex(SOCIAL_KEYS.length);
  let socialSafety = 0;
  while (socialRemaining > 0 && socialSafety < 100) {
    socialSafety++;
    const key = SOCIAL_KEYS[socialIdx % SOCIAL_KEYS.length];
    if (key && socialAttributes[key] < getEffectiveSocialAttributeMax(rank, key)) {
      socialAttributes[key] += 1;
      socialRemaining -= 1;
    }
    socialIdx++;
  }

  // Pick coherent moves up to (Insight + 3) prioritizing higher rank & STAB attacks
  const rankIdx = getRankIndex(rank);
  const availableEntries = species.learnset
    .filter(
      (entry) =>
        getRankIndex(entry.rank) <= rankIdx && Boolean(movesMap[entry.moveId]),
    )
    .sort((a, b) => {
      const moveA = movesMap[a.moveId];
      const moveB = movesMap[b.moveId];
      const scoreA =
        getRankIndex(a.rank) * 4 +
        (moveA && moveA.power > 0 ? 3 : 0) +
        (moveA && species.types.includes(moveA.type) ? 2 : 0);
      const scoreB =
        getRankIndex(b.rank) * 4 +
        (moveB && moveB.power > 0 ? 3 : 0) +
        (moveB && species.types.includes(moveB.type) ? 2 : 0);
      return scoreB - scoreA;
    });

  const maxMoves = attributes.insight + 3;
  const selectedMoveIds = availableEntries
    .slice(0, maxMoves)
    .map((entry) => entry.moveId);

  // Distribute Skill Points prioritizing skills used by selected moves + core combat skills
  const prioritySkills: PokemonSkillKey[] = [];
  for (const moveId of selectedMoveIds) {
    const move = movesMap[moveId];
    if (!move) continue;
    for (const sk of move.accuracySkills) {
      if (
        POKEMON_SKILLS.includes(sk as PokemonSkillKey) &&
        !prioritySkills.includes(sk as PokemonSkillKey)
      ) {
        prioritySkills.push(sk as PokemonSkillKey);
      }
    }
  }
  const fallbackSkills: PokemonSkillKey[] = [
    'evasion',
    'clash',
    'alert',
    'brawl',
    'channel',
    'athletic',
    'nature',
    'stealth',
    'intimidate',
    'charm',
    'perform',
    'etiquette',
  ];
  for (const sk of fallbackSkills) {
    if (!prioritySkills.includes(sk)) {
      prioritySkills.push(sk);
    }
  }

  const skills: Partial<Record<PokemonSkillKey, number>> = {};
  let skillRemaining = budget.skillPoints;
  let skillSafety = 0;
  while (skillRemaining > 0 && skillSafety < 100) {
    skillSafety++;
    let spentInPass = false;
    for (const sk of prioritySkills) {
      if (skillRemaining <= 0) break;
      const cur = skills[sk] ?? 0;
      if (cur < budget.skillLimit) {
        skills[sk] = cur + 1;
        skillRemaining -= 1;
        spentInPass = true;
      }
    }
    if (!spentInPass) break;
  }

  const resolvedHappiness =
    options.happiness !== undefined && Number.isFinite(options.happiness)
      ? Math.max(0, Math.min(5, Math.floor(options.happiness)))
      : 2;
  const resolvedLoyalty =
    options.loyalty !== undefined && Number.isFinite(options.loyalty)
      ? Math.max(0, Math.min(5, Math.floor(options.loyalty)))
      : 2;

  const wildPokemon: PokemonInstance = {
    instanceId:
      options.instanceId ??
      `wild-${species.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    speciesId: species.id,
    nickname: options.nickname?.trim() || species.name,
    rank,
    abilityId: chosenAbility,
    nature: chosenNature,
    isAlpha: options.isAlpha ?? false,
    isWild: options.isWild ?? true,
    attributes,
    socialAttributes,
    skills,
    currentHp: 0,
    currentWill: 0,
    trainingPoints: 0,
    happiness: resolvedHappiness,
    loyalty: resolvedLoyalty,
    knownMoveIds: selectedMoveIds,
    statuses: [],
  };

  const derived = calculateBaseStats(wildPokemon, species, defenseMode);
  wildPokemon.currentHp = derived.maxHp;
  wildPokemon.currentWill = derived.maxWill;

  return wildPokemon;
}

/**
 * Generates a randomized rank-valid moveset from the species learnset without
 * altering any other field on the wild Pokémon instance.
 */
export function rerollWildMoves(
  pokemon: PokemonInstance,
  species: PokemonSpecies,
  movesMap: Record<string, MoveData>,
  rng: () => number = Math.random,
): string[] {
  const rankIdx = getRankIndex(pokemon.rank);
  const pool: string[] = [];
  const seen = new Set<string>();
  for (const entry of species.learnset ?? []) {
    if (getRankIndex(entry.rank) > rankIdx) continue;
    if (!movesMap[entry.moveId]) continue;
    if (seen.has(entry.moveId)) continue;
    seen.add(entry.moveId);
    pool.push(entry.moveId);
  }

  const currentIds = pokemon.knownMoveIds ?? [];
  if (pool.length === 0) {
    return [...currentIds];
  }

  const insight =
    pokemon.attributes?.insight ?? species.attributes?.insight?.min ?? 1;
  const maxMoves = Math.max(1, insight + 3);
  const targetCount = Math.min(maxMoves, pool.length);

  const safeRand = (): number => {
    const raw = rng();
    return Number.isFinite(raw)
      ? Math.max(0, Math.min(0.999999999999, raw))
      : 0;
  };

  const shuffle = (items: readonly string[]): string[] => {
    const arr = [...items];
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(safeRand() * (i + 1));
      const tmp = arr[i]!;
      arr[i] = arr[j]!;
      arr[j] = tmp;
    }
    return arr;
  };

  const currentSet = new Set(currentIds);
  const isSameMoveSet = (candidate: readonly string[]): boolean => {
    if (candidate.length !== currentSet.size) return false;
    return candidate.every((id) => currentSet.has(id));
  };

  let picked = shuffle(pool).slice(0, targetCount);

  // Guarantee a different valid learnset moveset whenever extra valid moves exist.
  if (pool.length > targetCount && isSameMoveSet(picked)) {
    for (let attempt = 0; attempt < 5; attempt++) {
      const next = shuffle(pool).slice(0, targetCount);
      if (!isSameMoveSet(next)) {
        picked = next;
        break;
      }
    }
    if (isSameMoveSet(picked)) {
      const pickedSet = new Set(picked);
      const unused = pool.filter((id) => !pickedSet.has(id));
      if (unused.length > 0 && picked.length > 0) {
        const replaceIdx = Math.floor(safeRand() * picked.length);
        const unusedIdx = Math.floor(safeRand() * unused.length);
        picked = [...picked];
        picked[replaceIdx] = unused[unusedIdx]!;
      }
    }
  }

  return picked;
}

// ---------------------------------------------------------------------------
// Evoluzione Pokémon (Corebook 3.0 ITA pp. 112-113, 129)
// ---------------------------------------------------------------------------

export type EvolutionSpeed = 'fast' | 'medium' | 'slow';

const EVOLUTION_TP_COSTS: Record<EvolutionSpeed, number> = {
  fast: 10,
  medium: 30,
  slow: 50,
};

const RETRAINING_TP_COSTS: Record<RankId, number> = {
  starter: 1,
  rookie: 10,
  standard: 20,
  advanced: 25,
  expert: 30,
  ace: 35,
  master: 40,
  champion: 45,
};

export interface ParsedEvolutionInfo {
  speed: EvolutionSpeed | null;
  suggestedTpCost: number;
  requiresHappiness: boolean;
  requiresLoyalty: boolean;
  requiresItem: boolean;
  requiresTrade: boolean;
}

export function parseEvolutionInfo(species: PokemonSpecies): ParsedEvolutionInfo {
  const txt = (species.evolutionInfoIt ?? '').toLowerCase();
  let speed: EvolutionSpeed | null = null;
  if (txt.includes('rapido') || txt.includes('veloce')) {
    speed = 'fast';
  } else if (txt.includes('lento')) {
    speed = 'slow';
  } else if (txt.includes('medio')) {
    speed = 'medium';
  }
  const requiresHappiness = txt.includes('felicit');
  const requiresLoyalty = txt.includes('lealt');
  const requiresItem =
    txt.includes('pietra') ||
    txt.includes('strumento') ||
    txt.includes('oggetto');
  const requiresTrade = txt.includes('scambio');

  const suggestedTpCost =
    speed !== null
      ? EVOLUTION_TP_COSTS[speed]
      : species.evolutiveStage === 'Final' || species.evolutiveStage === 'Unknown'
        ? 0
        : 30;

  return {
    speed,
    suggestedTpCost,
    requiresHappiness,
    requiresLoyalty,
    requiresItem,
    requiresTrade,
  };
}

function isMegaFormSpecies(species: PokemonSpecies): boolean {
  return species.id.startsWith('mega-');
}

interface IndexedNameEntry {
  species: PokemonSpecies;
  nameLower: string;
  order: number;
}

interface PokedexEvolutionIndex {
  length: number;
  byId: Map<string, PokemonSpecies>;
  nonMegaByDex: Map<number, PokemonSpecies[]>;
  nameEntriesByPrefix3: Map<string, IndexedNameEntry[]>;
  candidatesBySpecies: WeakMap<PokemonSpecies, PokemonSpecies[]>;
  targetsBySpecies: WeakMap<PokemonSpecies, PokemonSpecies[]>;
  directPreEvolutionsByTargetId: Map<string, PokemonSpecies[]> | null;
}

const pokedexEvolutionIndexCache = new WeakMap<
  PokemonSpecies[],
  PokedexEvolutionIndex
>();

function getPokedexEvolutionIndex(
  pokedex: PokemonSpecies[],
): PokedexEvolutionIndex {
  const cached = pokedexEvolutionIndexCache.get(pokedex);
  if (cached && cached.length === pokedex.length) {
    return cached;
  }

  const byId = new Map<string, PokemonSpecies>();
  const nonMegaByDex = new Map<number, PokemonSpecies[]>();
  const nameEntriesByPrefix3 = new Map<string, IndexedNameEntry[]>();
  let nameOrder = 0;

  for (const sp of pokedex) {
    if (!byId.has(sp.id)) {
      byId.set(sp.id, sp);
    }
    if (isMegaFormSpecies(sp)) continue;

    const dexGroup = nonMegaByDex.get(sp.dexNumber);
    if (dexGroup) {
      dexGroup.push(sp);
    } else {
      nonMegaByDex.set(sp.dexNumber, [sp]);
    }

    if (sp.name.length >= 3) {
      const nameLower = sp.name.toLowerCase();
      const prefix3 = nameLower.slice(0, 3);
      const entry: IndexedNameEntry = {
        species: sp,
        nameLower,
        order: nameOrder++,
      };
      const bucket = nameEntriesByPrefix3.get(prefix3);
      if (bucket) {
        bucket.push(entry);
      } else {
        nameEntriesByPrefix3.set(prefix3, [entry]);
      }
    }
  }

  const index: PokedexEvolutionIndex = {
    length: pokedex.length,
    byId,
    nonMegaByDex,
    nameEntriesByPrefix3,
    candidatesBySpecies: new WeakMap(),
    targetsBySpecies: new WeakMap(),
    directPreEvolutionsByTargetId: null,
  };
  pokedexEvolutionIndexCache.set(pokedex, index);
  return index;
}

export function findEvolutionCandidates(
  species: PokemonSpecies,
  pokedex: PokemonSpecies[],
): PokemonSpecies[] {
  if (
    species.evolutiveStage === 'Final' ||
    species.evolutiveStage === 'Unknown'
  ) {
    return [];
  }

  const index = getPokedexEvolutionIndex(pokedex);
  const cached = index.candidatesBySpecies.get(species);
  if (cached) {
    return cached.slice();
  }

  const candidates: PokemonSpecies[] = [];
  const seen = new Set<string>([species.id]);

  // 0. Explicit canonical evolvesTo targets on species data
  if (Array.isArray(species.evolvesTo)) {
    for (const targetId of species.evolvesTo) {
      if (seen.has(targetId)) continue;
      const target = index.byId.get(targetId);
      if (!target || isMegaFormSpecies(target)) continue;
      candidates.push(target);
      seen.add(target.id);
    }
    index.candidatesBySpecies.set(species, candidates);
    return candidates.slice();
  }

  const infoLower = (species.evolutionInfoIt ?? '').toLowerCase();

  // 1. Fallback for synthetic species without evolvesTo: direct name match inside evolutionInfoIt
  if (infoLower.length >= 3) {
    const matched: IndexedNameEntry[] = [];
    const matchedOrders = new Set<number>();
    const maxStart = infoLower.length - 3;
    for (let i = 0; i <= maxStart; i++) {
      const bucket = index.nameEntriesByPrefix3.get(infoLower.slice(i, i + 3));
      if (!bucket) continue;
      for (const entry of bucket) {
        if (seen.has(entry.species.id) || matchedOrders.has(entry.order)) continue;
        if (infoLower.startsWith(entry.nameLower, i)) {
          matched.push(entry);
          matchedOrders.add(entry.order);
        }
      }
    }
    if (matched.length > 1) {
      matched.sort((a, b) => a.order - b.order);
    }
    for (const entry of matched) {
      if (seen.has(entry.species.id)) continue;
      candidates.push(entry.species);
      seen.add(entry.species.id);
    }
  }

  // 2. Fallback for synthetic species without evolvesTo: contiguous nearby dex numbers
  //    with regional-form filtering and evolutionary-line boundary checks
  if (candidates.length === 0) {
    const nextStage = species.evolutiveStage === 'First' ? 'Second' : 'Final';
    const speciesRegion = getRegionalFormSuffix(species.id);
    const sameDexSiblings = index.nonMegaByDex.get(species.dexNumber) ?? [];
    const hasRegionalCounterpart =
      speciesRegion === null &&
      sameDexSiblings.some((sp) => getRegionalFormSuffix(sp.id) !== null);

    for (let dex = species.dexNumber + 1; dex <= species.dexNumber + 3; dex++) {
      const rawGroup = index.nonMegaByDex.get(dex);
      if (!rawGroup || rawGroup.length === 0) break;

      const group = rawGroup.filter((sp) => !seen.has(sp.id));
      if (group.length === 0) break;

      // Stop if a new evolutionary line starts here (e.g. Fletchling between Bunnelby and Fletchinder)
      const startsNewLine = group.some((sp) => sp.evolutiveStage === 'First');
      if (startsNewLine) break;

      // Enforce regional consistency before stage selection
      const regionGroup = group.filter((sp) => {
        const targetRegion = getRegionalFormSuffix(sp.id);
        if (speciesRegion !== null) {
          return targetRegion === speciesRegion;
        }
        if (hasRegionalCounterpart) {
          return targetRegion === null;
        }
        return true;
      });
      if (regionGroup.length === 0) break;

      const stageMatches = regionGroup.filter(
        (sp) => sp.evolutiveStage === nextStage || sp.evolutiveStage === 'Final',
      );
      if (stageMatches.length === 0) break;

      // Prefer immediate next stage when present in the same dex number and region
      const hasImmediate = stageMatches.some((sp) => sp.evolutiveStage === nextStage);
      const selected = hasImmediate
        ? stageMatches.filter((sp) => sp.evolutiveStage === nextStage)
        : stageMatches;

      for (const sp of selected) {
        candidates.push(sp);
        seen.add(sp.id);
      }

      // Once we match the next evolutionary step (Second or Final), do not bleed into subsequent lines
      // unless the synthetic fixture explicitly declares multi-branch evolution ("metodi differenti")
      if (!infoLower.includes('metodi differenti')) {
        break;
      }
    }
  }

  const result = candidates.slice(0, 8);
  index.candidatesBySpecies.set(species, result);
  return result.slice();
}

function getSanitizedVitaminBoost(
  pokemon: PokemonInstance,
  key: PhysicalAttributeKey,
): number {
  const raw = pokemon.vitaminBoosts?.[key];
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return 0;
  return Math.max(0, Math.floor(raw));
}

export function getSanitizedRareCandyBoost(
  pokemon: PokemonInstance | undefined,
  key: PhysicalAttributeKey | SocialAttributeKey,
): number {
  const raw = pokemon?.rareCandyBoosts?.[key];
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return 0;
  return Math.max(0, Math.floor(raw));
}

function buildPreservedVitaminFields(
  pokemon: PokemonInstance,
): Partial<
  Pick<
    PokemonInstance,
    | 'vitaminBoosts'
    | 'vitaminHpBonus'
    | 'vitaminDefenseBonus'
    | 'vitaminSpDefenseBonus'
    | 'vitaminWillBonus'
    | 'activeVitamins'
    | 'rareCandyUsedCount'
    | 'rareCandyBoosts'
  >
> {
  const out: Partial<
    Pick<
      PokemonInstance,
      | 'vitaminBoosts'
      | 'vitaminHpBonus'
      | 'vitaminDefenseBonus'
      | 'vitaminSpDefenseBonus'
      | 'vitaminWillBonus'
      | 'activeVitamins'
      | 'rareCandyUsedCount'
      | 'rareCandyBoosts'
    >
  > = {};
  if (pokemon.vitaminBoosts) {
    const cleanBoosts: Partial<Record<PhysicalAttributeKey, number>> = {};
    let hasAny = false;
    for (const key of PHYSICAL_KEYS) {
      const v = getSanitizedVitaminBoost(pokemon, key);
      if (v > 0) {
        cleanBoosts[key] = v;
        hasAny = true;
      }
    }
    if (hasAny) {
      out.vitaminBoosts = cleanBoosts;
    }
  }
  if (
    typeof pokemon.vitaminHpBonus === 'number' &&
    Number.isFinite(pokemon.vitaminHpBonus) &&
    pokemon.vitaminHpBonus > 0
  ) {
    out.vitaminHpBonus = Math.floor(pokemon.vitaminHpBonus);
  }
  if (
    typeof pokemon.vitaminDefenseBonus === 'number' &&
    Number.isFinite(pokemon.vitaminDefenseBonus) &&
    pokemon.vitaminDefenseBonus > 0
  ) {
    out.vitaminDefenseBonus = Math.floor(pokemon.vitaminDefenseBonus);
  }
  if (
    typeof pokemon.vitaminSpDefenseBonus === 'number' &&
    Number.isFinite(pokemon.vitaminSpDefenseBonus) &&
    pokemon.vitaminSpDefenseBonus > 0
  ) {
    out.vitaminSpDefenseBonus = Math.floor(pokemon.vitaminSpDefenseBonus);
  }
  if (
    typeof pokemon.vitaminWillBonus === 'number' &&
    Number.isFinite(pokemon.vitaminWillBonus) &&
    pokemon.vitaminWillBonus > 0
  ) {
    out.vitaminWillBonus = Math.floor(pokemon.vitaminWillBonus);
  }
  if (Array.isArray(pokemon.activeVitamins) && pokemon.activeVitamins.length > 0) {
    out.activeVitamins = pokemon.activeVitamins.map((v) => ({ ...v }));
  }
  if (
    typeof pokemon.rareCandyUsedCount === 'number' &&
    Number.isFinite(pokemon.rareCandyUsedCount) &&
    pokemon.rareCandyUsedCount > 0
  ) {
    out.rareCandyUsedCount = Math.floor(pokemon.rareCandyUsedCount);
  }
  if (pokemon.rareCandyBoosts) {
    const cleanRare: Partial<
      Record<PhysicalAttributeKey | SocialAttributeKey, number>
    > = {};
    let hasRare = false;
    for (const key of [...PHYSICAL_KEYS, ...SOCIAL_KEYS]) {
      const v = getSanitizedRareCandyBoost(pokemon, key);
      if (v > 0) {
        cleanRare[key] = v;
        hasRare = true;
      }
    }
    if (hasRare) {
      out.rareCandyBoosts = cleanRare;
    }
  }
  return out;
}

export interface EvolvePokemonResult {
  ok?: boolean;
  errorIt?: string;
  updatedPokemon: PokemonInstance;
  tpSpent: number;
  oldMaxHp: number;
  newMaxHp: number;
  newMaxWill: number;
  retrained: boolean;
}

export function evolvePokemon(
  pokemon: PokemonInstance,
  oldSpecies: PokemonSpecies,
  newSpecies: PokemonSpecies,
  defenseMode: DefenseRuleMode,
  options: {
    tpCost?: number;
    freeRetrain?: boolean;
    keepNickname?: boolean;
  } = {},
): EvolvePokemonResult {
  const oldDerived = calculateBaseStats(pokemon, oldSpecies, defenseMode);
  const rawTpCost = options.tpCost ?? 0;
  if (!Number.isFinite(rawTpCost) || rawTpCost < 0) {
    return {
      ok: false,
      errorIt: 'Costo in Punti Allenamento non valido.',
      updatedPokemon: pokemon,
      tpSpent: 0,
      oldMaxHp: oldDerived.maxHp,
      newMaxHp: oldDerived.maxHp,
      newMaxWill: oldDerived.maxWill,
      retrained: false,
    };
  }
  const tpSpent = Math.floor(rawTpCost);
  const availableTp = Number.isFinite(pokemon.trainingPoints)
    ? Math.max(0, pokemon.trainingPoints)
    : 0;
  if (tpSpent > availableTp) {
    return {
      ok: false,
      errorIt: `Punti Allenamento insufficienti per evolvere (richiesti: ${tpSpent} PA, disponibili: ${availableTp} PA).`,
      updatedPokemon: pokemon,
      tpSpent: 0,
      oldMaxHp: oldDerived.maxHp,
      newMaxHp: oldDerived.maxHp,
      newMaxWill: oldDerived.maxWill,
      retrained: false,
    };
  }

  const nextAttributes = {} as Record<PhysicalAttributeKey, number>;
  for (const key of PHYSICAL_KEYS) {
    const newCap = getEffectiveAttributeMax(
      newSpecies,
      pokemon.rank,
      key,
      pokemon,
    );
    const vitBoost = getSanitizedVitaminBoost(pokemon, key);
    const rareCandyBoost = getSanitizedRareCandyBoost(pokemon, key);
    if (options.freeRetrain) {
      nextAttributes[key] = Math.min(
        newCap,
        newSpecies.attributes[key].min + vitBoost + rareCandyBoost,
      );
    } else {
      const trainedAboveOldBase = Math.max(
        0,
        pokemon.attributes[key] -
          (oldSpecies.attributes[key].min + vitBoost + rareCandyBoost),
      );
      nextAttributes[key] = Math.min(
        newCap,
        newSpecies.attributes[key].min +
          vitBoost +
          rareCandyBoost +
          trainedAboveOldBase,
      );
    }
  }

  const nextSocialAttributes: Record<SocialAttributeKey, number> =
    options.freeRetrain
      ? {
          tough: 1 + getSanitizedRareCandyBoost(pokemon, 'tough'),
          cool: 1 + getSanitizedRareCandyBoost(pokemon, 'cool'),
          beauty: 1 + getSanitizedRareCandyBoost(pokemon, 'beauty'),
          cute: 1 + getSanitizedRareCandyBoost(pokemon, 'cute'),
          clever: 1 + getSanitizedRareCandyBoost(pokemon, 'clever'),
        }
      : { ...pokemon.socialAttributes };

  const nextSkills: Partial<Record<PokemonSkillKey, number>> =
    options.freeRetrain ? {} : { ...pokemon.skills };

  const nextAbilityId = newSpecies.abilities.includes(pokemon.abilityId)
    ? pokemon.abilityId
    : (newSpecies.abilities[0] ?? pokemon.abilityId);

  const shouldUpdateName =
    !options.keepNickname &&
    pokemon.nickname.trim().toLowerCase() === oldSpecies.name.trim().toLowerCase();

  const preservedVitamins = buildPreservedVitaminFields(pokemon);
  const updatedPokemon: PokemonInstance = {
    ...pokemon,
    speciesId: newSpecies.id,
    nickname: shouldUpdateName ? newSpecies.name : pokemon.nickname,
    abilityId: nextAbilityId,
    attributes: nextAttributes,
    socialAttributes: nextSocialAttributes,
    skills: nextSkills,
    trainingPoints: availableTp - tpSpent,
  };
  if (preservedVitamins.vitaminBoosts) {
    updatedPokemon.vitaminBoosts = preservedVitamins.vitaminBoosts;
  } else {
    delete updatedPokemon.vitaminBoosts;
  }
  if (preservedVitamins.vitaminHpBonus !== undefined) {
    updatedPokemon.vitaminHpBonus = preservedVitamins.vitaminHpBonus;
  } else {
    delete updatedPokemon.vitaminHpBonus;
  }
  if (preservedVitamins.rareCandyBoosts) {
    updatedPokemon.rareCandyBoosts = preservedVitamins.rareCandyBoosts;
  } else {
    delete updatedPokemon.rareCandyBoosts;
  }
  if (preservedVitamins.rareCandyUsedCount !== undefined) {
    updatedPokemon.rareCandyUsedCount = preservedVitamins.rareCandyUsedCount;
  } else {
    delete updatedPokemon.rareCandyUsedCount;
  }

  const newDerived = calculateBaseStats(
    updatedPokemon,
    newSpecies,
    defenseMode,
  );
  const hpDelta = Math.max(0, newDerived.maxHp - oldDerived.maxHp);
  const willDelta = Math.max(0, newDerived.maxWill - oldDerived.maxWill);

  updatedPokemon.currentHp = Math.min(
    newDerived.maxHp,
    pokemon.currentHp + hpDelta,
  );
  updatedPokemon.currentWill = Math.min(
    newDerived.maxWill,
    pokemon.currentWill + willDelta,
  );

  return {
    ok: true,
    updatedPokemon,
    tpSpent,
    oldMaxHp: oldDerived.maxHp,
    newMaxHp: newDerived.maxHp,
    newMaxWill: newDerived.maxWill,
    retrained: Boolean(options.freeRetrain),
  };
}

// ---------------------------------------------------------------------------
// Superare i Limiti (Corebook 3.0 ITA p. 115)
// ---------------------------------------------------------------------------

function getOvercomeLimitsTpCost(
  species: PokemonSpecies,
  pokemonRank: RankId,
  moveRank: RankId,
): number {
  const rankGap = getRankIndex(moveRank) - getRankIndex(pokemonRank);
  if (rankGap <= 0) return 0;
  const perRank =
    species.evolutiveStage === 'First'
      ? 5
      : species.evolutiveStage === 'Second'
        ? 15
        : 20;
  return rankGap * perRank;
}

export interface OvercomeLimitsCheck {
  allowed: boolean;
  tpCost: number;
  bondTotal: number;
  hasEnoughBond: boolean;
  hasEnoughTp: boolean;
  reasonIt?: string;
}

export function canOvercomeLimits(
  pokemon: PokemonInstance,
  species: PokemonSpecies,
  moveRank: RankId,
  spendTp = true,
): OvercomeLimitsCheck {
  const tpCost = getOvercomeLimitsTpCost(species, pokemon.rank, moveRank);
  const bondTotal = pokemon.happiness + pokemon.loyalty;
  const hasEnoughBond = bondTotal >= 7;
  const hasEnoughTp = !spendTp || pokemon.trainingPoints >= tpCost;

  if (tpCost <= 0) {
    return {
      allowed: true,
      tpCost: 0,
      bondTotal,
      hasEnoughBond,
      hasEnoughTp: true,
    };
  }
  if (!hasEnoughBond) {
    return {
      allowed: false,
      tpCost,
      bondTotal,
      hasEnoughBond: false,
      hasEnoughTp,
      reasonIt: `Serve Felicità + Lealtà ≥ 7 per Superare i Limiti (attuale: ${bondTotal}).`,
    };
  }
  if (!hasEnoughTp) {
    return {
      allowed: false,
      tpCost,
      bondTotal,
      hasEnoughBond: true,
      hasEnoughTp: false,
      reasonIt: `Servono ${tpCost} PA per Superare i Limiti (attuali: ${pokemon.trainingPoints}).`,
    };
  }
  return {
    allowed: true,
    tpCost,
    bondTotal,
    hasEnoughBond: true,
    hasEnoughTp: true,
  };
}

export function learnMoveOvercomeLimits(
  pokemon: PokemonInstance,
  species: PokemonSpecies,
  moveId: string,
  moveRank: RankId,
  options: {
    spendTp?: boolean;
    replaceMoveId?: string;
    masterOverride?: boolean;
  } = {},
):
  | {
      ok: true;
      updatedPokemon: PokemonInstance;
      tpSpent: number;
      warningsIt?: string[];
    }
  | { ok: false; reasonIt: string } {
  if (pokemon.knownMoveIds.includes(moveId)) {
    return {
      ok: false,
      reasonIt: 'Il Pokémon conosce già questa mossa.',
    };
  }

  const spendTp = options.spendTp ?? true;
  const masterOverride = options.masterOverride === true;
  const warningsIt: string[] = [];
  const check = canOvercomeLimits(pokemon, species, moveRank, spendTp);
  if (!Number.isFinite(check.tpCost) || check.tpCost <= 0) {
    return {
      ok: false,
      reasonIt:
        'Questa mossa è già accessibile al Rango attuale del Pokémon (non richiede Supera i Limiti).',
    };
  }
  if (!check.hasEnoughBond) {
    if (masterOverride) {
      warningsIt.push(
        `Override Master: legame insufficiente per Superare i Limiti (Felicità + Lealtà = ${check.bondTotal}/7), mossa appresa comunque.`,
      );
    } else {
      return {
        ok: false,
        reasonIt:
          check.reasonIt ??
          `Serve Felicità + Lealtà ≥ 7 per Superare i Limiti (attuale: ${check.bondTotal}).`,
      };
    }
  }

  const availableTp = Number.isFinite(pokemon.trainingPoints)
    ? Math.max(0, pokemon.trainingPoints)
    : 0;
  let tpSpent = spendTp ? check.tpCost : 0;
  if (spendTp && availableTp < tpSpent) {
    if (masterOverride) {
      tpSpent = Math.min(availableTp, check.tpCost);
      warningsIt.push(
        `Override Master: PA insufficienti per Superare i Limiti (${availableTp}/${check.tpCost} PA), mossa appresa comunque.`,
      );
    } else {
      return {
        ok: false,
        reasonIt: `Servono ${tpSpent} PA per Superare i Limiti (attuali: ${availableTp}).`,
      };
    }
  }

  const maxMoves = pokemon.attributes.insight + 3;
  let nextKnown = [...pokemon.knownMoveIds];

  // Corebook p. 115: Solo una Mossa può Superare i Limiti; la precedente viene dimenticata se ancora sopra il Rango
  if (pokemon.overcomeLimitMoveId && pokemon.overcomeLimitMoveId !== moveId) {
    const prevEntry = species.learnset.find(
      (e) => e.moveId === pokemon.overcomeLimitMoveId,
    );
    const stillAboveRank =
      prevEntry && getRankIndex(prevEntry.rank) > getRankIndex(pokemon.rank);
    if (stillAboveRank) {
      nextKnown = nextKnown.filter((id) => id !== pokemon.overcomeLimitMoveId);
    }
  }

  if (options.replaceMoveId) {
    nextKnown = nextKnown.filter((id) => id !== options.replaceMoveId);
  }

  if (!nextKnown.includes(moveId)) {
    if (nextKnown.length >= maxMoves) {
      if (masterOverride) {
        warningsIt.push(
          `Override Master: superato il limite di ${maxMoves} mosse conosciute.`,
        );
      } else {
        return {
          ok: false,
          reasonIt: `Limite di ${maxMoves} mosse raggiunto: dimentica prima una mossa.`,
        };
      }
    }
    nextKnown.push(moveId);
  }

  return {
    ok: true,
    tpSpent,
    ...(warningsIt.length > 0 ? { warningsIt } : {}),
    updatedPokemon: {
      ...pokemon,
      knownMoveIds: nextKnown,
      overcomeLimitMoveId: moveId,
      trainingPoints: availableTp - tpSpent,
    },
  };
}

// ---------------------------------------------------------------------------
// Riallenamento (Corebook 3.0 ITA p. 116)
// ---------------------------------------------------------------------------

export function getRetrainTpCost(rank: RankId): number {
  return RETRAINING_TP_COSTS[rank];
}

export interface RetrainResult {
  ok?: boolean;
  errorIt?: string;
  updatedPokemon: PokemonInstance;
  tpSpent: number;
  newMaxMoves: number;
  excessMovesCount: number;
}

export function retrainPokemon(
  pokemon: PokemonInstance,
  species: PokemonSpecies,
  defenseMode: DefenseRuleMode,
  options: { spendTp?: boolean } = {},
): RetrainResult {
  const spendTp = options.spendTp ?? true;
  const tpSpent = spendTp ? getRetrainTpCost(pokemon.rank) : 0;
  const availableTp = Number.isFinite(pokemon.trainingPoints)
    ? Math.max(0, pokemon.trainingPoints)
    : 0;

  if (spendTp && availableTp < tpSpent) {
    const oldDerived = calculateBaseStats(pokemon, species, defenseMode);
    return {
      ok: false,
      errorIt: `Punti Allenamento insufficienti per il riallenamento (richiesti: ${tpSpent} PA, disponibili: ${availableTp} PA).`,
      updatedPokemon: pokemon,
      tpSpent: 0,
      newMaxMoves: oldDerived.maxKnownMoves,
      excessMovesCount: Math.max(
        0,
        pokemon.knownMoveIds.length - oldDerived.maxKnownMoves,
      ),
    };
  }

  const nextAttributes = {} as Record<PhysicalAttributeKey, number>;
  for (const key of PHYSICAL_KEYS) {
    const cap = getEffectiveAttributeMax(species, pokemon.rank, key, pokemon);
    const vitBoost = getSanitizedVitaminBoost(pokemon, key);
    const rareCandyBoost = getSanitizedRareCandyBoost(pokemon, key);
    nextAttributes[key] = Math.min(
      cap,
      species.attributes[key].min + vitBoost + rareCandyBoost,
    );
  }

  const preservedVitamins = buildPreservedVitaminFields(pokemon);
  const updatedPokemon: PokemonInstance = {
    ...pokemon,
    attributes: nextAttributes,
    socialAttributes: {
      tough: 1 + getSanitizedRareCandyBoost(pokemon, 'tough'),
      cool: 1 + getSanitizedRareCandyBoost(pokemon, 'cool'),
      beauty: 1 + getSanitizedRareCandyBoost(pokemon, 'beauty'),
      cute: 1 + getSanitizedRareCandyBoost(pokemon, 'cute'),
      clever: 1 + getSanitizedRareCandyBoost(pokemon, 'clever'),
    },
    skills: {},
    trainingPoints: availableTp - tpSpent,
  };
  if (preservedVitamins.vitaminBoosts) {
    updatedPokemon.vitaminBoosts = preservedVitamins.vitaminBoosts;
  } else {
    delete updatedPokemon.vitaminBoosts;
  }
  if (preservedVitamins.vitaminHpBonus !== undefined) {
    updatedPokemon.vitaminHpBonus = preservedVitamins.vitaminHpBonus;
  } else {
    delete updatedPokemon.vitaminHpBonus;
  }
  if (preservedVitamins.rareCandyBoosts) {
    updatedPokemon.rareCandyBoosts = preservedVitamins.rareCandyBoosts;
  } else {
    delete updatedPokemon.rareCandyBoosts;
  }
  if (preservedVitamins.rareCandyUsedCount !== undefined) {
    updatedPokemon.rareCandyUsedCount = preservedVitamins.rareCandyUsedCount;
  } else {
    delete updatedPokemon.rareCandyUsedCount;
  }

  const derived = calculateBaseStats(updatedPokemon, species, defenseMode);
  updatedPokemon.currentHp = Math.min(pokemon.currentHp, derived.maxHp);
  updatedPokemon.currentWill = Math.min(pokemon.currentWill, derived.maxWill);

  return {
    ok: true,
    updatedPokemon,
    tpSpent,
    newMaxMoves: derived.maxKnownMoves,
    excessMovesCount: Math.max(
      0,
      updatedPokemon.knownMoveIds.length - derived.maxKnownMoves,
    ),
  };
}

// ---------------------------------------------------------------------------
// Readiness Evoluzione & Pietre Evolutive (Blocco 2.0-B)
// ---------------------------------------------------------------------------

export type EvolutionTriggerKind =
  | 'rank-or-tp'
  | 'happiness'
  | 'loyalty'
  | 'stone'
  | 'trade'
  | 'special';

export interface EvolutionReadinessOption {
  targetSpecies: PokemonSpecies;
  triggerKind: EvolutionTriggerKind;
  isReady: boolean;
  requiredStoneItemId: string | null;
  reasonIt: string;
}

export interface EvolutionReadinessResult {
  isReady: boolean;
  canEvolveAtAll: boolean;
  triggerKind: EvolutionTriggerKind | null;
  readyOptions: EvolutionReadinessOption[];
  allOptions: EvolutionReadinessOption[];
  requiredStoneItemId: string | null;
  acceptedStoneItemIds: string[];
  requiredTp: number;
  requiredRank: RankId | null;
  requiredHappiness: number | null;
  requiredLoyalty: number | null;
  summaryIt: string;
  warningsIt?: string[];
}

const EVOLUTION_STONE_PATTERNS: Array<{
  itemId: string;
  labelIt: string;
  patterns: string[];
}> = [
  {
    itemId: 'pietrafocaia',
    labelIt: 'Pietrafocaia',
    patterns: ['pietrafocaia', 'fire stone'],
  },
  {
    itemId: 'pietraidrica',
    labelIt: 'Pietraidrica',
    patterns: ['pietraidrica', 'water stone'],
  },
  {
    itemId: 'pietratuono',
    labelIt: 'Pietratuono',
    patterns: ['pietratuono', 'thunder stone'],
  },
  {
    itemId: 'pietrafoglia',
    labelIt: 'Pietrafoglia',
    patterns: ['pietrafoglia', 'leaf stone', 'leaf/sun stone'],
  },
  {
    itemId: 'pietralunare',
    labelIt: 'Pietralunare',
    patterns: ['pietralunare', 'moon stone'],
  },
  {
    itemId: 'pietragelo',
    labelIt: 'Pietragelo',
    patterns: ['pietragelo', 'ice stone'],
  },
  {
    itemId: 'pietrasolare',
    labelIt: 'Pietrasolare',
    patterns: ['pietrasolare', 'sun stone'],
  },
  {
    itemId: 'pietrabrillo',
    labelIt: 'Pietrabrillo',
    patterns: ['pietrabrillo', 'shiny stone'],
  },
  {
    itemId: 'pietralbore',
    labelIt: 'Pietralbore',
    patterns: ['pietralbore', 'dawn stone'],
  },
  {
    itemId: 'neropietra',
    labelIt: 'Neropietra',
    patterns: ['neropietra', 'dusk stone'],
  },
  {
    itemId: 'pietraovale',
    labelIt: 'Pietraovale',
    patterns: ['pietraovale', 'oval stone', 'oval-stone'],
  },
];

const STONE_LABEL_BY_ID: Record<string, string> = Object.fromEntries(
  EVOLUTION_STONE_PATTERNS.map((p) => [p.itemId, p.labelIt]),
);

const EEVEE_STONE_TARGETS: Record<string, string> = {
  vaporeon: 'pietraidrica',
  jolteon: 'pietratuono',
  flareon: 'pietrafocaia',
  leafeon: 'pietrafoglia',
  glaceon: 'pietragelo',
};

function detectAcceptedStones(species: PokemonSpecies): string[] {
  const txt = (species.evolutionInfoIt ?? '').toLowerCase();
  const speciesIdLower = species.id.toLowerCase();
  if (speciesIdLower === 'eevee' || txt.includes('metodi differenti')) {
    return [
      'pietrafocaia',
      'pietraidrica',
      'pietratuono',
      'pietrafoglia',
      'pietragelo',
    ];
  }
  if (speciesIdLower === 'happiny') {
    return ['pietraovale'];
  }
  const found: string[] = [];
  for (const spec of EVOLUTION_STONE_PATTERNS) {
    if (spec.patterns.some((pat) => txt.includes(pat))) {
      found.push(spec.itemId);
    }
  }
  return found;
}

function getEvolutionTargetCandidates(
  species: PokemonSpecies,
  pokedex: PokemonSpecies[],
): PokemonSpecies[] {
  const index = getPokedexEvolutionIndex(pokedex);
  const cached = index.targetsBySpecies.get(species);
  if (cached) {
    return cached.slice();
  }

  const resolved = findEvolutionCandidates(species, pokedex);
  index.targetsBySpecies.set(species, resolved);
  return resolved.slice();
}

const STAGE_ORDER: Record<PokemonSpecies['evolutiveStage'], number> = {
  First: 0,
  Second: 1,
  Final: 2,
  Unknown: 2,
};

const REGIONAL_FORM_SUFFIXES = [
  '-alola',
  '-galar',
  '-hisui',
  '-paldea',
] as const;

function getRegionalFormSuffix(speciesId: string): string | null {
  for (const suffix of REGIONAL_FORM_SUFFIXES) {
    if (speciesId.endsWith(suffix)) return suffix;
  }
  return null;
}

function getDirectPreEvolutionsIndex(
  pokedex: PokemonSpecies[],
  index: PokedexEvolutionIndex,
): Map<string, PokemonSpecies[]> {
  if (index.directPreEvolutionsByTargetId) {
    return index.directPreEvolutionsByTargetId;
  }

  const reverseIndex = new Map<string, PokemonSpecies[]>();
  const seenSpIds = new Set<string>();

  for (const sp of pokedex) {
    if (seenSpIds.has(sp.id) || isMegaFormSpecies(sp)) continue;
    seenSpIds.add(sp.id);

    if (sp.evolutiveStage === 'Final' || sp.evolutiveStage === 'Unknown') {
      continue;
    }

    const spStageIdx = STAGE_ORDER[sp.evolutiveStage] ?? 0;
    const spRegion = getRegionalFormSuffix(sp.id);
    const hasExplicitTargets = Array.isArray(sp.evolvesTo);
    const targets = getEvolutionTargetCandidates(sp, pokedex);

    for (const target of targets) {
      if (
        target.id === sp.id ||
        isMegaFormSpecies(target) ||
        target.evolutiveStage === 'First' ||
        target.evolutiveStage === 'Unknown'
      ) {
        continue;
      }

      const targetStageIdx = STAGE_ORDER[target.evolutiveStage] ?? 0;
      if (spStageIdx >= targetStageIdx) continue;

      // For synthetic fallback species without explicit evolvesTo, guard against
      // cross-region leakage (canonical evolvesTo edges already encode regional-exclusive targets).
      if (!hasExplicitTargets) {
        const targetRegion = getRegionalFormSuffix(target.id);
        if (targetRegion === null && spRegion !== null) continue;
        if (
          targetRegion !== null &&
          spRegion !== null &&
          spRegion !== targetRegion
        ) {
          continue;
        }
      }

      const bucket = reverseIndex.get(target.id);
      if (!bucket) {
        reverseIndex.set(target.id, [sp]);
      } else if (bucket[bucket.length - 1]?.id !== sp.id) {
        bucket.push(sp);
      }
    }
  }

  for (const [targetId, bucket] of reverseIndex) {
    const targetRegion = getRegionalFormSuffix(targetId);
    if (targetRegion !== null) {
      const sameRegion = bucket.filter(
        (sp) => getRegionalFormSuffix(sp.id) === targetRegion,
      );
      if (sameRegion.length > 0) {
        reverseIndex.set(targetId, sameRegion);
      }
    }
  }

  index.directPreEvolutionsByTargetId = reverseIndex;
  return reverseIndex;
}

function findDirectPreEvolutions(
  target: PokemonSpecies,
  pokedex: PokemonSpecies[],
): PokemonSpecies[] {
  if (
    target.evolutiveStage === 'First' ||
    target.evolutiveStage === 'Unknown' ||
    isMegaFormSpecies(target)
  ) {
    return [];
  }

  const index = getPokedexEvolutionIndex(pokedex);
  const reverseIndex = getDirectPreEvolutionsIndex(pokedex, index);
  const direct = reverseIndex.get(target.id);
  return direct ? direct.slice() : [];
}

/**
 * Pure helper resolving 1-stage and 2-stage pre-evolutions for a species
 * from `pokedex` using existing `evolutionInfoIt`, cross-gen mappings, and
 * stage rules. Ordered closest ancestor first (1-stage before 2-stage).
 */
export function findPreEvolutionSpecies(
  species: PokemonSpecies,
  pokedex: PokemonSpecies[],
): PokemonSpecies[] {
  if (
    species.evolutiveStage === 'First' ||
    species.evolutiveStage === 'Unknown' ||
    isMegaFormSpecies(species)
  ) {
    return [];
  }

  const result: PokemonSpecies[] = [];
  const seen = new Set<string>([species.id]);

  const directPre = findDirectPreEvolutions(species, pokedex);
  for (const pre of directPre) {
    if (!seen.has(pre.id)) {
      seen.add(pre.id);
      result.push(pre);
    }
  }

  for (const pre of directPre) {
    if (pre.evolutiveStage === 'First') continue;
    const grandPre = findDirectPreEvolutions(pre, pokedex);
    for (const gp of grandPre) {
      if (!seen.has(gp.id)) {
        seen.add(gp.id);
        result.push(gp);
      }
    }
  }

  return result;
}

/**
 * Pure helper evaluating whether a Pokémon satisfies the evolution criteria
 * of its Pokédex entry (Rank/TP/Victories, Happiness/Loyalty, or compatible
 * Evolution Stone available in the Trainer's bag).
 */
export function getEvolutionReadiness(
  pokemon: PokemonInstance,
  species: PokemonSpecies,
  pokedex: PokemonSpecies[],
  trainer?: Pick<Trainer, 'inventory'>,
  options?: {
    victories?: number;
    itemsMap?: Record<string, ItemData>;
    allowLegacyTriggers?: boolean;
    masterOverride?: boolean;
  },
): EvolutionReadinessResult {
  if (
    species.evolutiveStage === 'Final' ||
    species.evolutiveStage === 'Unknown'
  ) {
    return {
      isReady: false,
      canEvolveAtAll: false,
      triggerKind: null,
      readyOptions: [],
      allOptions: [],
      requiredStoneItemId: null,
      acceptedStoneItemIds: [],
      requiredTp: 0,
      requiredRank: null,
      requiredHappiness: null,
      requiredLoyalty: null,
      summaryIt:
        species.evolutiveStage === 'Unknown'
          ? `${species.name} ha stadio evolutivo sconosciuto e non si evolve.`
          : `${species.name} è già allo stadio evolutivo finale.`,
    };
  }

  const infoLower = (species.evolutionInfoIt ?? '').toLowerCase();
  const speciesIdLower = species.id.toLowerCase();
  const parsed = parseEvolutionInfo(species);
  const evoReq = parseEvolutionRequirement(species, options?.itemsMap);
  const candidates = getEvolutionTargetCandidates(species, pokedex);
  const acceptedStoneItemIds = detectAcceptedStones(species);
  const isEeveeLike =
    speciesIdLower === 'eevee' || infoLower.includes('metodi differenti');

  const normalizeEvoItemId = (raw?: string | null): string =>
    (raw ?? '').trim().toLowerCase().replace(/\s+/g, '-');
  const getItemAliases = (itemId: string): string[] =>
    itemId === 'pietraovale' ? ['pietraovale', 'oval-stone'] : [itemId];
  const isItemHeldByPokemon = (itemId: string): boolean => {
    const heldNorm = normalizeEvoItemId(pokemon.heldItem);
    return Boolean(heldNorm && getItemAliases(itemId).includes(heldNorm));
  };
  const hasItemInBag = (itemId: string): boolean => {
    if (!trainer?.inventory) return false;
    const aliases = getItemAliases(itemId);
    for (const [invKey, qty] of Object.entries(trainer.inventory)) {
      if (qty > 0 && aliases.includes(normalizeEvoItemId(invKey))) {
        return true;
      }
    }
    return false;
  };
  const hasEvolutionItem = (itemId: string): boolean =>
    isItemHeldByPokemon(itemId) || hasItemInBag(itemId);
  const getStoneLabel = (itemId: string): string =>
    getOwnRecordValue(options?.itemsMap, itemId)?.nameIt ??
    getOwnRecordValue(STONE_LABEL_BY_ID, itemId) ??
    itemId;

  const availableStoneId =
    acceptedStoneItemIds.find((id) => hasEvolutionItem(id)) ?? null;

  // Happiness / Loyalty thresholds
  const happyMatch = infoLower.match(/felicit[àa]\s*(\d+)/);
  const requiredHappiness =
    parsed.requiresHappiness || isEeveeLike
      ? Number(happyMatch?.[1] ?? 4)
      : null;
  const loyaltyMatch = infoLower.match(/lealt[àa]\s*(\d+)/);
  const requiredLoyalty = parsed.requiresLoyalty
    ? Number(loyaltyMatch?.[1] ?? 4)
    : null;

  // Special Corebook 3.0 evolution (P2-D01): Feebas -> Milotic (Bellezza >= 5)
  const isBeautyEvolution =
    speciesIdLower === 'feebas' ||
    infoLower.includes('bellezza 5') ||
    infoLower.includes('beauty 5');
  if (isBeautyEvolution) {
    const requiredBeauty = 5;
    const currentBeauty = Number.isFinite(pokemon.socialAttributes?.beauty)
      ? pokemon.socialAttributes.beauty
      : 1;
    const meetsBeauty = currentBeauty >= requiredBeauty;
    const reasonIt = meetsBeauty
      ? `Bellezza sufficiente (${currentBeauty}/${requiredBeauty}).`
      : `Serve Bellezza ≥ ${requiredBeauty} (attuale: ${currentBeauty}).`;

    const allOptions: EvolutionReadinessOption[] = candidates.map((target) => ({
      targetSpecies: target,
      triggerKind: 'special',
      isReady: meetsBeauty,
      requiredStoneItemId: null,
      reasonIt,
    }));
    const readyOptions = allOptions.filter((o) => o.isReady);

    return {
      isReady: meetsBeauty,
      canEvolveAtAll: true,
      triggerKind: 'special',
      readyOptions,
      allOptions,
      requiredStoneItemId: null,
      acceptedStoneItemIds: [],
      requiredTp: 0,
      requiredRank: null,
      requiredHappiness: null,
      requiredLoyalty: null,
      summaryIt: meetsBeauty
        ? `${pokemon.nickname} è pronto ad evolversi per Bellezza (${currentBeauty}/${requiredBeauty})!`
        : reasonIt,
    };
  }

  // Special multi-branch case: Eevee
  if (isEeveeLike) {
    const allOptions: EvolutionReadinessOption[] = candidates.map((target) => {
      const stoneId = getOwnRecordValue(EEVEE_STONE_TARGETS, target.id);
      if (stoneId) {
        const hasStone = hasEvolutionItem(stoneId);
        return {
          targetSpecies: target,
          triggerKind: 'stone',
          isReady: hasStone,
          requiredStoneItemId: hasStone ? stoneId : null,
          reasonIt: hasStone
            ? `${getStoneLabel(stoneId)} disponibile nello Zaino.`
            : `Serve ${getStoneLabel(stoneId)} nello Zaino.`,
        };
      }
      const threshold = requiredHappiness ?? 4;
      const meetsHappy = pokemon.happiness >= threshold;
      return {
        targetSpecies: target,
        triggerKind: 'happiness',
        isReady: meetsHappy,
        requiredStoneItemId: null,
        reasonIt: meetsHappy
          ? `Felicità sufficiente (${pokemon.happiness}/${threshold}).`
          : `Serve Felicità ${threshold} (attuale: ${pokemon.happiness}).`,
      };
    });

    const readyOptions = allOptions.filter((o) => o.isReady);
    const isReady =
      readyOptions.length > 0 ||
      (allOptions.length === 0 &&
        (availableStoneId !== null ||
          (requiredHappiness !== null &&
            pokemon.happiness >= requiredHappiness)));
    const firstReadyStone =
      readyOptions.find((o) => o.requiredStoneItemId)?.requiredStoneItemId ??
      availableStoneId;

    return {
      isReady,
      canEvolveAtAll: true,
      triggerKind: firstReadyStone ? 'stone' : 'happiness',
      readyOptions,
      allOptions,
      requiredStoneItemId: firstReadyStone,
      acceptedStoneItemIds,
      requiredTp: 0,
      requiredRank: null,
      requiredHappiness,
      requiredLoyalty: null,
      summaryIt: isReady
        ? `${pokemon.nickname} è pronto ad evolversi (${readyOptions
            .map((o) => o.targetSpecies.name)
            .join(', ') || 'requisiti soddisfatti'})!`
        : `${pokemon.nickname} richiede una Pietra Evolutiva nello Zaino o Felicità ≥ ${requiredHappiness ?? 4}.`,
    };
  }

  // Stone / Plot Device evolution (including Happiny -> Chansey con Pietraovale)
  if (acceptedStoneItemIds.length > 0) {
    const stoneReady = availableStoneId !== null;
    const neededLabels = acceptedStoneItemIds.map(getStoneLabel).join(' / ');
    const heldMatch =
      availableStoneId !== null && isItemHeldByPokemon(availableStoneId);
    const reasonIt = stoneReady
      ? heldMatch
        ? `${getStoneLabel(availableStoneId)} tenuta dal Pokémon.`
        : `${getStoneLabel(availableStoneId)} disponibile nello Zaino.`
      : `Serve ${neededLabels} (tenuta dal Pokémon o nello Zaino).`;

    const allOptions: EvolutionReadinessOption[] = candidates.map((target) => ({
      targetSpecies: target,
      triggerKind: 'stone',
      isReady: stoneReady,
      requiredStoneItemId: availableStoneId,
      reasonIt,
    }));
    const readyOptions = allOptions.filter((o) => o.isReady);

    return {
      isReady: stoneReady,
      canEvolveAtAll: true,
      triggerKind: 'stone',
      readyOptions,
      allOptions,
      requiredStoneItemId: availableStoneId,
      acceptedStoneItemIds,
      requiredTp: 0,
      requiredRank: null,
      requiredHappiness: null,
      requiredLoyalty: null,
      summaryIt: stoneReady
        ? `${pokemon.nickname} può evolversi usando ${getStoneLabel(availableStoneId)}!`
        : `${pokemon.nickname} richiede ${neededLabels} (tenuta dal Pokémon o nello Zaino).`,
    };
  }

  // Happiness evolution
  if (requiredHappiness !== null) {
    const meetsHappiness = pokemon.happiness >= requiredHappiness;
    const reasonIt = meetsHappiness
      ? `Felicità sufficiente (${pokemon.happiness}/${requiredHappiness}).`
      : `Serve Felicità ${requiredHappiness} (attuale: ${pokemon.happiness}).`;

    const allOptions: EvolutionReadinessOption[] = candidates.map((target) => ({
      targetSpecies: target,
      triggerKind: 'happiness',
      isReady: meetsHappiness,
      requiredStoneItemId: null,
      reasonIt,
    }));
    const readyOptions = allOptions.filter((o) => o.isReady);

    return {
      isReady: meetsHappiness,
      canEvolveAtAll: true,
      triggerKind: 'happiness',
      readyOptions,
      allOptions,
      requiredStoneItemId: null,
      acceptedStoneItemIds: [],
      requiredTp: 0,
      requiredRank: null,
      requiredHappiness,
      requiredLoyalty: null,
      summaryIt: meetsHappiness
        ? `${pokemon.nickname} è pronto ad evolversi per Felicità (${pokemon.happiness}/${requiredHappiness})!`
        : reasonIt,
    };
  }

  // Loyalty evolution
  if (requiredLoyalty !== null) {
    const meetsLoyalty = pokemon.loyalty >= requiredLoyalty;
    const reasonIt = meetsLoyalty
      ? `Lealtà sufficiente (${pokemon.loyalty}/${requiredLoyalty}).`
      : `Serve Lealtà ${requiredLoyalty} (attuale: ${pokemon.loyalty}).`;

    const allOptions: EvolutionReadinessOption[] = candidates.map((target) => ({
      targetSpecies: target,
      triggerKind: 'loyalty',
      isReady: meetsLoyalty,
      requiredStoneItemId: null,
      reasonIt,
    }));
    const readyOptions = allOptions.filter((o) => o.isReady);

    return {
      isReady: meetsLoyalty,
      canEvolveAtAll: true,
      triggerKind: 'loyalty',
      readyOptions,
      allOptions,
      requiredStoneItemId: null,
      acceptedStoneItemIds: [],
      requiredTp: 0,
      requiredRank: null,
      requiredHappiness: null,
      requiredLoyalty,
      summaryIt: meetsLoyalty
        ? `${pokemon.nickname} è pronto ad evolversi per Lealtà (${pokemon.loyalty}/${requiredLoyalty})!`
        : reasonIt,
    };
  }

  // Trade-only evolution (P2-M02: fonte canonica parseEvolutionRequirement)
  if (evoReq.isTradeEvolution && parsed.speed === null) {
    const reasonIt = 'Richiede uno Scambio (o approvazione del Master).';
    const allOptions: EvolutionReadinessOption[] = candidates.map((target) => ({
      targetSpecies: target,
      triggerKind: 'trade',
      isReady: false,
      requiredStoneItemId: null,
      reasonIt,
    }));
    return {
      isReady: false,
      canEvolveAtAll: true,
      triggerKind: 'trade',
      readyOptions: [],
      allOptions,
      requiredStoneItemId: null,
      acceptedStoneItemIds: [],
      requiredTp: 0,
      requiredRank: null,
      requiredHappiness: null,
      requiredLoyalty: null,
      summaryIt: reasonIt,
    };
  }

  // Standard Tempo di Evoluzione (Corebook 3.0 ITA pp. 112-113): 10 Rapido, 30 Medio, 50 Lento PA
  const speed: EvolutionSpeed = parsed.speed ?? 'medium';
  const requiredTp = EVOLUTION_TP_COSTS[speed];
  const requiredVictories = speed === 'fast' ? 1 : speed === 'medium' ? 3 : 5;
  const rankStep = speed === 'slow' ? 2 : 1;
  const suggestedRankIdx = getRankIndex(species.suggestedRank);
  const baseRankIdx = suggestedRankIdx >= 0 ? suggestedRankIdx : 0;
  const requiredRankIdx = Math.min(
    RANK_ORDER.length - 1,
    baseRankIdx + rankStep,
  );
  const legacyRequiredRank: RankId = RANK_ORDER[requiredRankIdx] ?? 'starter';

  const pokemonRankIdx = getRankIndex(pokemon.rank);
  const meetsTp = pokemon.trainingPoints >= requiredTp;
  const meetsRank = pokemonRankIdx >= 0 && pokemonRankIdx >= requiredRankIdx;
  const meetsVictories =
    options?.victories !== undefined && options.victories >= requiredVictories;

  const allowLegacyTriggers = options?.allowLegacyTriggers === true;
  const masterOverride = options?.masterOverride === true;
  const warningsIt: string[] = [];

  const isReady = masterOverride
    ? true
    : allowLegacyTriggers
      ? meetsTp || meetsRank || meetsVictories
      : meetsTp;

  if (masterOverride && !meetsTp) {
    warningsIt.push(
      `Override Master: evoluzione consentita per ${pokemon.nickname} senza i ${requiredTp} PA richiesti (attuali: ${pokemon.trainingPoints} PA).`,
    );
  } else if (allowLegacyTriggers && !meetsTp && (meetsRank || meetsVictories)) {
    warningsIt.push(
      `Regola opzionale Pokérole 2.0 attiva: ${pokemon.nickname} soddisfa i requisiti tramite ${
        meetsRank ? 'Rango' : 'Vittorie'
      } anziché ${requiredTp} PA (Corebook 3.0).`,
    );
  }

  const pokemonRankLabel =
    findRankConfig(pokemon.rank)?.nameIt ?? String(pokemon.rank);
  const legacyRequiredRankLabel =
    findRankConfig(legacyRequiredRank)?.nameIt ?? String(legacyRequiredRank);

  const reasonIt = meetsTp
    ? `PA sufficienti (${pokemon.trainingPoints}/${requiredTp} PA).`
    : masterOverride
      ? `Override Master attivo (${pokemon.trainingPoints}/${requiredTp} PA).`
      : allowLegacyTriggers && meetsRank
        ? `Rango raggiunto (${pokemonRankLabel} ≥ ${legacyRequiredRankLabel}).`
        : allowLegacyTriggers && meetsVictories
          ? `Vittorie sufficienti (${options?.victories}/${requiredVictories}).`
          : allowLegacyTriggers
            ? `Servono ${requiredTp} PA, Rango ${legacyRequiredRankLabel} o ${requiredVictories} vittorie.`
            : `Servono ${requiredTp} PA (attuali: ${pokemon.trainingPoints}/${requiredTp} PA).`;

  const allOptions: EvolutionReadinessOption[] = candidates.map((target) => ({
    targetSpecies: target,
    triggerKind: 'rank-or-tp',
    isReady,
    requiredStoneItemId: null,
    reasonIt,
  }));
  const readyOptions = allOptions.filter((o) => o.isReady);

  return {
    isReady,
    canEvolveAtAll: true,
    triggerKind: 'rank-or-tp',
    readyOptions,
    allOptions,
    requiredStoneItemId: null,
    acceptedStoneItemIds: [],
    requiredTp,
    requiredRank: allowLegacyTriggers ? legacyRequiredRank : null,
    requiredHappiness: null,
    requiredLoyalty: null,
    summaryIt: isReady
      ? `${pokemon.nickname} è pronto ad evolversi (${reasonIt})`
      : `${pokemon.nickname}: ${reasonIt}`,
    ...(warningsIt.length > 0 ? { warningsIt } : {}),
  };
}

// ---------------------------------------------------------------------------
// Blocco 2.3-C: Evoluzioni da Scambio & Consumo Strumento Evolutivo
// ---------------------------------------------------------------------------

interface TradeEvolutionSpec {
  isTradeEvolution: boolean;
  itemIds: string[];
}

const TRADE_EVOLUTION_ITEM_LABELS_IT: Record<string, string> = {
  metalcoperta: 'Metalcoperta',
  'roccia-di-re': 'Roccia di Re',
  elettrorizzatore: 'Elettrorizzatore',
  magmatore: 'Magmatore',
  copertura: 'Copertura',
  dubbiodisco: 'Dubbiodisco',
  'squama-drago': 'Squama Drago',
  upgrade: 'Upgrade',
  'dente-abissi': 'Dente Abissi',
  'squama-abissi': 'Squama Abissi',
  'squama-bella': 'Squama Bella',
  'bustina-aromi': 'Bustina Aromi',
  dolcespuma: 'Dolcespuma',
  terrorpanno: 'Terrorpanno',
};

/**
 * Canonical fallback table because several PDF-parsed `evolutionInfoIt` entries
 * in pokedex.json truncate the held item name after "Scambio tenendo...".
 */
const TRADE_EVOLUTION_SPECS: Record<string, TradeEvolutionSpec> = {
  onix: { isTradeEvolution: true, itemIds: ['metalcoperta'] },
  scyther: { isTradeEvolution: true, itemIds: ['metalcoperta'] },
  poliwhirl: { isTradeEvolution: true, itemIds: ['roccia-di-re', 'pietraidrica'] },
  slowpoke: { isTradeEvolution: true, itemIds: ['roccia-di-re'] },
  seadra: { isTradeEvolution: true, itemIds: ['squama-drago'] },
  porygon: { isTradeEvolution: true, itemIds: ['upgrade'] },
  'porygon-2': { isTradeEvolution: true, itemIds: ['dubbiodisco'] },
  porygon2: { isTradeEvolution: true, itemIds: ['dubbiodisco'] },
  rhydon: { isTradeEvolution: true, itemIds: ['copertura'] },
  electabuzz: { isTradeEvolution: true, itemIds: ['elettrorizzatore'] },
  magmar: { isTradeEvolution: true, itemIds: ['magmatore'] },
  dusclops: { isTradeEvolution: true, itemIds: ['terrorpanno'] },
  clamperl: { isTradeEvolution: true, itemIds: ['dente-abissi', 'squama-abissi'] },
  spritzee: { isTradeEvolution: true, itemIds: ['bustina-aromi'] },
  swirlix: { isTradeEvolution: true, itemIds: ['dolcespuma'] },
  boldore: { isTradeEvolution: true, itemIds: [] },
  gurdurr: { isTradeEvolution: true, itemIds: [] },
  phantump: { isTradeEvolution: true, itemIds: [] },
  pumpkaboo: { isTradeEvolution: true, itemIds: [] },
  kadabra: { isTradeEvolution: true, itemIds: [] },
  machoke: { isTradeEvolution: true, itemIds: [] },
  graveler: { isTradeEvolution: true, itemIds: [] },
  haunter: { isTradeEvolution: true, itemIds: [] },
};

export interface EvolutionRequirement {
  isTradeEvolution: boolean;
  requiredItemId?: string;
  requiredItemNameIt?: string;
  acceptedItemIds: string[];
}

export function parseEvolutionRequirement(
  species: PokemonSpecies,
  itemsMap?: Record<string, ItemData>,
): EvolutionRequirement {
  const txt = (species.evolutionInfoIt ?? '').toLowerCase();
  const speciesIdLower = species.id.toLowerCase();
  const isFeebas = speciesIdLower === 'feebas';
  const canonical = getOwnRecordValue(TRADE_EVOLUTION_SPECS, speciesIdLower);
  const isTradeEvolution = isFeebas
    ? false
    : Boolean(canonical?.isTradeEvolution || txt.includes('scambio'));

  const acceptedSet = new Set<string>();
  if (!isFeebas) {
    if (canonical) {
      for (const id of canonical.itemIds) {
        acceptedSet.add(id);
      }
    }
    for (const [itemId, labelIt] of Object.entries(TRADE_EVOLUTION_ITEM_LABELS_IT)) {
      if (txt.includes(labelIt.toLowerCase()) || txt.includes(itemId)) {
        acceptedSet.add(itemId);
      }
    }
    for (const stoneId of detectAcceptedStones(species)) {
      acceptedSet.add(stoneId);
    }
  }

  const acceptedItemIds = [...acceptedSet];
  const requiredItemId = acceptedItemIds[0];
  const requiredItemNameIt = requiredItemId
    ? (getOwnRecordValue(itemsMap, requiredItemId)?.nameIt ??
      getOwnRecordValue(TRADE_EVOLUTION_ITEM_LABELS_IT, requiredItemId) ??
      getOwnRecordValue(STONE_LABEL_BY_ID, requiredItemId) ??
      requiredItemId)
    : undefined;

  return {
    isTradeEvolution,
    ...(requiredItemId ? { requiredItemId } : {}),
    ...(requiredItemNameIt ? { requiredItemNameIt } : {}),
    acceptedItemIds,
  };
}

export interface EvolutionItemConsumptionResult {
  canProceed: boolean;
  requirement: EvolutionRequirement;
  consumeHeldItem: boolean;
  consumeInventoryItemId: string | null;
  matchedItemId: string | null;
  matchedItemNameIt: string | null;
  warning: string | null;
}

/**
 * Checks whether the Pokémon holds the required evolution item (`consumeHeldItem`)
 * or the Trainer has it in their inventory (`consumeInventoryItemId`).
 * If missing in both, returns a soft non-blocking `warning` so narrative/Master
 * evolutions remain possible.
 */
export function resolveEvolutionItemConsumption(
  pokemon: PokemonInstance,
  species: PokemonSpecies,
  inventory: Record<string, number> | undefined,
  itemsMap?: Record<string, ItemData>,
): EvolutionItemConsumptionResult {
  const requirement = parseEvolutionRequirement(species, itemsMap);
  if (requirement.acceptedItemIds.length === 0) {
    return {
      canProceed: true,
      requirement,
      consumeHeldItem: false,
      consumeInventoryItemId: null,
      matchedItemId: null,
      matchedItemNameIt: null,
      warning: null,
    };
  }

  const getLabel = (itemId: string): string =>
    getOwnRecordValue(itemsMap, itemId)?.nameIt ??
    getOwnRecordValue(TRADE_EVOLUTION_ITEM_LABELS_IT, itemId) ??
    getOwnRecordValue(STONE_LABEL_BY_ID, itemId) ??
    itemId;

  const normalizeItemKey = (raw?: string | null): string => {
    const norm = (raw ?? '').trim().toLowerCase().replace(/\s+/g, '-');
    return norm === 'oval-stone' ? 'pietraovale' : norm;
  };

  // 1. Prefer held item on the Pokémon
  const heldCanonical = normalizeItemKey(pokemon.heldItem);
  if (heldCanonical && requirement.acceptedItemIds.includes(heldCanonical)) {
    return {
      canProceed: true,
      requirement,
      consumeHeldItem: true,
      consumeInventoryItemId: null,
      matchedItemId: heldCanonical,
      matchedItemNameIt: getLabel(heldCanonical),
      warning: null,
    };
  }

  // 2. Fallback to Trainer's inventory bag
  if (inventory) {
    for (const [invKey, qty] of Object.entries(inventory)) {
      const invCanonical = normalizeItemKey(invKey);
      if (qty > 0 && requirement.acceptedItemIds.includes(invCanonical)) {
        return {
          canProceed: true,
          requirement,
          consumeHeldItem: false,
          consumeInventoryItemId: invKey,
          matchedItemId: invCanonical,
          matchedItemNameIt: getLabel(invCanonical),
          warning: null,
        };
      }
    }
  }

  // 3. Soft non-blocking warning (Master / narrative override)
  const expectedNames = requirement.acceptedItemIds.map(getLabel).join(' / ');
  return {
    canProceed: true,
    requirement,
    consumeHeldItem: false,
    consumeInventoryItemId: null,
    matchedItemId: null,
    matchedItemNameIt: null,
    warning: `${expectedNames} non trovato su ${pokemon.nickname} né nello Zaino: evoluzione comunque consentita come scelta narrativa / del Master.`,
  };
}
