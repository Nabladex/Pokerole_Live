import {
  MAX_AVATAR_DATA_URL_BYTES,
  sanitizeImageUrl,
} from '../utils/imageUrlSanitize';
import { getRankConfig, getTrainerAttributeCap } from './rankConfigs';
import type {
  PokedexTracker,
  PokemonEgg,
  PokemonInstance,
  RankId,
  SocialAttributeKey,
  Trainer,
  TrainerAgeGroup,
  TrainerExtraSkill,
  TrainerMilestone,
  TrainerSkillKey,
} from '../types';

export const MIN_TRAINER_SKILL = 0;
export const MAX_TRAINER_SKILL = 5;
export const MAX_TRAINER_BADGES = 100;
export const MAX_TRAINER_BADGE_LIST = 100;
export const MAX_TRAINER_RIBBONS = 100;
export const MAX_POKEDEX_SPECIES = 1500;
export const MAX_OPEN_POTION_UNITS = 32;

export function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export function finiteOr(value: unknown, fallback = 0): number {
  return isFiniteNumber(value) ? value : fallback;
}

export function clampFinite(
  value: unknown,
  min: number,
  max: number,
  fallback: number,
): number {
  return Math.min(max, Math.max(min, finiteOr(value, fallback)));
}

export function clampFiniteInt(
  value: unknown,
  min: number,
  max: number,
  fallback: number,
  rounding: 'floor' | 'trunc' = 'floor',
): number {
  if (!isFiniteNumber(value)) return fallback;
  const intValue = rounding === 'trunc' ? Math.trunc(value) : Math.floor(value);
  return Math.min(max, Math.max(min, intValue));
}

export function clampTrainerSkill(value: unknown, fallback = 0): number {
  return clampFiniteInt(value, MIN_TRAINER_SKILL, MAX_TRAINER_SKILL, fallback);
}

export function sanitizeTrainerSkills(
  rawSkills: unknown,
  rawThrowSkill?: unknown,
): Partial<Record<TrainerSkillKey, number>> {
  const result: Partial<Record<TrainerSkillKey, number>> = {};
  const record =
    typeof rawSkills === 'object' && rawSkills !== null && !Array.isArray(rawSkills)
      ? (rawSkills as Record<string, unknown>)
      : null;

  if (record) {
    for (const [key, value] of Object.entries(record)) {
      if (
        key === 'throw' ||
        value === undefined ||
        !isTrainerSkillKey(key)
      ) {
        continue;
      }
      result[key as TrainerSkillKey] = clampTrainerSkill(value, 0);
    }
  }

  const rawThrow = record?.throw;
  const throwVal = isFiniteNumber(rawThrow)
    ? rawThrow
    : isFiniteNumber(rawThrowSkill)
      ? rawThrowSkill
      : 2;
  result.throw = clampTrainerSkill(throwVal, 2);

  return result;
}

export function sanitizeTrainerExtraSkills(
  rawExtraSkills: unknown,
): TrainerExtraSkill[] {
  if (!Array.isArray(rawExtraSkills)) return [];
  const result: TrainerExtraSkill[] = [];
  for (const item of rawExtraSkills) {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) {
      continue;
    }
    const rec = item as Record<string, unknown>;
    if (typeof rec.id !== 'string' || typeof rec.name !== 'string') {
      continue;
    }
    result.push({
      id: rec.id,
      name: rec.name,
      value: clampTrainerSkill(rec.value, 0),
    });
  }
  return result;
}

export const MIN_EGG_TOTAL_DAYS = 1;
export const DEFAULT_EGG_TOTAL_DAYS = 5;
export const MAX_EGG_INCUBATION_DAYS = 99;

export function normalizePokemonEgg(raw: unknown): PokemonEgg | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return null;
  }
  const record = raw as Record<string, unknown>;
  const id = typeof record.id === 'string' ? record.id.trim() : '';
  if (!id) return null;

  const totalDays = clampFiniteInt(
    record.totalDays,
    MIN_EGG_TOTAL_DAYS,
    MAX_EGG_INCUBATION_DAYS,
    DEFAULT_EGG_TOTAL_DAYS,
  );

  const daysRemaining = clampFiniteInt(
    record.daysRemaining,
    0,
    totalDays,
    totalDays,
  );

  const label =
    typeof record.label === 'string' && record.label.trim().length > 0
      ? record.label.trim()
      : 'Uovo Pokémon';

  const speciesId =
    typeof record.speciesId === 'string' && record.speciesId.trim().length > 0
      ? record.speciesId.trim()
      : undefined;

  const notes =
    typeof record.notes === 'string' && record.notes.trim().length > 0
      ? record.notes.trim()
      : undefined;

  const createdAt = finiteOr(record.createdAt, 0);

  return {
    id,
    ...(speciesId ? { speciesId } : {}),
    label,
    daysRemaining,
    totalDays,
    ...(notes ? { notes } : {}),
    createdAt,
  };
}

export function normalizePokemonEggs(raw: unknown): PokemonEgg[] {
  if (!Array.isArray(raw)) return [];
  const result: PokemonEgg[] = [];
  for (const item of raw) {
    const normalized = normalizePokemonEgg(item);
    if (normalized) {
      result.push(normalized);
    }
  }
  return result;
}

export interface TrainerAgeConfig {
  id: TrainerAgeGroup;
  labelIt: string;
  attributeBonus: number;
  socialBonus: number;
}

export const TRAINER_AGE_CONFIGS: Record<TrainerAgeGroup, TrainerAgeConfig> = {
  child: {
    id: 'child',
    labelIt: 'Bambino (+0 Attr / +0 Soc)',
    attributeBonus: 0,
    socialBonus: 0,
  },
  teen: {
    id: 'teen',
    labelIt: 'Adolescente (+2 Attr / +2 Soc)',
    attributeBonus: 2,
    socialBonus: 2,
  },
  adult: {
    id: 'adult',
    labelIt: 'Adulto (+4 Attr / +4 Soc)',
    attributeBonus: 4,
    socialBonus: 4,
  },
  senior: {
    id: 'senior',
    labelIt: 'Anziano (+3 Attr / +6 Soc)',
    attributeBonus: 3,
    socialBonus: 6,
  },
};

export const TRAINER_SKILL_LABELS_IT: Record<TrainerSkillKey, string> = {
  brawl: 'Rissa',
  throw: 'Lancio',
  weapons: 'Armi',
  evasion: 'Evasione',
  alert: 'Allerta',
  athletic: 'Atletica',
  nature: 'Natura',
  stealth: 'Furtività',
  empathy: 'Empatia',
  etiquette: 'Etichetta',
  intimidate: 'Intimidire',
  perform: 'Esibire',
  crafts: 'Artigianato',
  lore: 'Storia',
  medicine: 'Medicina',
  science: 'Scienza',
};

const DEFAULT_TRAINER_MILESTONES: TrainerMilestone[] = [
  { id: 'ms-friend', label: 'Stringi amicizia con un Pokémon', completed: true },
  { id: 'ms-first-catch', label: 'Cattura il tuo primo Pokémon selvatico', completed: false },
  { id: 'ms-first-badge', label: 'Vinci la tua prima Medaglia in Palestra', completed: false },
  { id: 'ms-dex-15', label: 'Registra 15 specie diverse sul Pokédex', completed: false },
];

function dedupeSpeciesIds(ids: readonly string[] | undefined): string[] {
  if (!ids || ids.length === 0) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of ids) {
    if (typeof raw !== 'string') continue;
    const clean = raw.trim();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
  }
  return out;
}

export function normalizePokedexTracker(
  tracker?: Partial<PokedexTracker> | null,
  maxSpecies = MAX_POKEDEX_SPECIES,
): PokedexTracker {
  const cap =
    typeof maxSpecies === 'number' && Number.isFinite(maxSpecies)
      ? Math.max(0, Math.floor(maxSpecies))
      : MAX_POKEDEX_SPECIES;
  const caughtSpeciesIds = dedupeSpeciesIds(tracker?.caughtSpeciesIds).slice(0, cap);
  const caughtSet = new Set<string>(caughtSpeciesIds);
  const rawSeen = dedupeSpeciesIds(tracker?.seenSpeciesIds);
  const nonCaughtSlots = Math.max(0, cap - caughtSpeciesIds.length);
  let nonCaughtUsed = 0;
  const seenSet = new Set<string>();
  const seenSpeciesIds: string[] = [];

  for (const id of rawSeen) {
    if (caughtSet.has(id)) {
      seenSet.add(id);
      seenSpeciesIds.push(id);
    } else if (nonCaughtUsed < nonCaughtSlots) {
      seenSet.add(id);
      seenSpeciesIds.push(id);
      nonCaughtUsed += 1;
    }
  }
  for (const id of caughtSpeciesIds) {
    if (!seenSet.has(id)) {
      seenSet.add(id);
      seenSpeciesIds.push(id);
    }
  }

  return {
    seenSpeciesIds,
    caughtSpeciesIds,
  };
}

export function markSpeciesSeen(
  tracker: Partial<PokedexTracker> | null | undefined,
  speciesIds: string | readonly string[],
  maxSpecies = MAX_POKEDEX_SPECIES,
): PokedexTracker {
  const current = normalizePokedexTracker(tracker, maxSpecies);
  const list = Array.isArray(speciesIds) ? speciesIds : [speciesIds];
  return normalizePokedexTracker(
    {
      seenSpeciesIds: [...current.seenSpeciesIds, ...list],
      caughtSpeciesIds: current.caughtSpeciesIds,
    },
    maxSpecies,
  );
}

export function markSpeciesCaught(
  tracker: Partial<PokedexTracker> | null | undefined,
  speciesIds: string | readonly string[],
  maxSpecies = MAX_POKEDEX_SPECIES,
): PokedexTracker {
  const current = normalizePokedexTracker(tracker, maxSpecies);
  const list = Array.isArray(speciesIds) ? speciesIds : [speciesIds];
  return normalizePokedexTracker(
    {
      seenSpeciesIds: current.seenSpeciesIds,
      caughtSpeciesIds: [...current.caughtSpeciesIds, ...list],
    },
    maxSpecies,
  );
}

export function syncPokedexFromRoster(
  tracker: Partial<PokedexTracker> | null | undefined,
  team: readonly PokemonInstance[],
  pcBox: readonly PokemonInstance[] = [],
): PokedexTracker {
  const speciesIds = [...team, ...pcBox].map((p) => p.speciesId).filter(Boolean);
  return markSpeciesCaught(tracker, speciesIds);
}

export function awardTrainerBadge(
  trainerInput: Trainer,
  badgeName: string,
  maxBadges = MAX_TRAINER_BADGES,
  maxBadgeList = MAX_TRAINER_BADGE_LIST,
): { trainer: Trainer; added: boolean; totalBadges: number; capped?: boolean } {
  const clean = badgeName.trim();
  const existingList = trainerInput.badgeList ?? [];
  const exists = existingList.some(
    (b) => b.name.trim().toLowerCase() === clean.toLowerCase(),
  );
  const hasValidBadges = isFiniteNumber(trainerInput.badges);
  const currentBadges = hasValidBadges ? Math.max(0, Math.floor(trainerInput.badges)) : 0;
  if (!clean || exists) {
    const totalBadges = Math.min(maxBadges, Math.max(currentBadges, existingList.length));
    return {
      trainer:
        hasValidBadges && trainerInput.badges === totalBadges
          ? trainerInput
          : { ...trainerInput, badges: totalBadges },
      added: false,
      totalBadges,
    };
  }
  if (existingList.length >= maxBadgeList || currentBadges >= maxBadges) {
    const totalBadges = Math.min(maxBadges, Math.max(currentBadges, existingList.length));
    return {
      trainer:
        hasValidBadges && trainerInput.badges === totalBadges
          ? trainerInput
          : { ...trainerInput, badges: totalBadges },
      added: false,
      totalBadges,
      capped: true,
    };
  }
  const nextList = [
    ...existingList,
    {
      id: `badge-${clean.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      name: clean,
    },
  ];
  const totalBadges = Math.min(maxBadges, Math.max(currentBadges + 1, nextList.length));
  return {
    trainer: {
      ...trainerInput,
      badgeList: nextList,
      badges: totalBadges,
    },
    added: true,
    totalBadges,
  };
}

export function awardTrainerRibbon(
  trainerInput: Trainer,
  ribbonName: string,
  maxRibbons = MAX_TRAINER_RIBBONS,
): { trainer: Trainer; added: boolean; totalRibbons: number; capped?: boolean } {
  const clean = ribbonName.trim();
  const existing = trainerInput.ribbons ?? [];
  const exists = existing.some(
    (r) => r.trim().toLowerCase() === clean.toLowerCase(),
  );
  if (!clean || exists) {
    return {
      trainer: trainerInput,
      added: false,
      totalRibbons: existing.length,
    };
  }
  if (existing.length >= maxRibbons) {
    return {
      trainer: trainerInput,
      added: false,
      totalRibbons: existing.length,
      capped: true,
    };
  }
  const nextRibbons = [...existing, clean];
  return {
    trainer: {
      ...trainerInput,
      ribbons: nextRibbons,
    },
    added: true,
    totalRibbons: nextRibbons.length,
  };
}

const DANGEROUS_OPEN_POTION_KEYS = new Set([
  '__proto__',
  'constructor',
  'prototype',
]);

export function sanitizeOpenPotionUnits(
  raw: unknown,
  maxEntries = MAX_OPEN_POTION_UNITS,
): Record<string, number> | undefined {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return undefined;
  }
  const cap =
    typeof maxEntries === 'number' && Number.isFinite(maxEntries)
      ? Math.max(0, Math.floor(maxEntries))
      : MAX_OPEN_POTION_UNITS;
  const result: Record<string, number> = {};
  let count = 0;
  for (const [itemId, value] of Object.entries(raw as Record<string, unknown>)) {
    const cleanKey = itemId.trim();
    if (
      cleanKey.length === 0 ||
      DANGEROUS_OPEN_POTION_KEYS.has(cleanKey) ||
      cleanKey in Object.prototype
    ) {
      continue;
    }
    if (isFiniteNumber(value) && Number.isInteger(value) && value > 0) {
      const hasOwn = Object.prototype.hasOwnProperty.call(result, cleanKey);
      if (!hasOwn) {
        if (count >= cap) break;
        count += 1;
      }
      result[cleanKey] = value;
    }
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

export function isTrainerAgeGroup(
  ageGroup: unknown,
): ageGroup is TrainerAgeGroup {
  return (
    typeof ageGroup === 'string' &&
    Object.prototype.hasOwnProperty.call(TRAINER_AGE_CONFIGS, ageGroup)
  );
}

export function getTrainerAgeConfig(
  ageGroup: unknown,
  fallback: TrainerAgeGroup = 'teen',
): TrainerAgeConfig {
  return isTrainerAgeGroup(ageGroup)
    ? TRAINER_AGE_CONFIGS[ageGroup]
    : TRAINER_AGE_CONFIGS[fallback];
}

export function isTrainerSkillKey(skill: unknown): skill is TrainerSkillKey {
  return (
    typeof skill === 'string' &&
    Object.prototype.hasOwnProperty.call(TRAINER_SKILL_LABELS_IT, skill)
  );
}

export function getTrainerSkillLabelIt(skill: unknown): string | undefined {
  return isTrainerSkillKey(skill) ? TRAINER_SKILL_LABELS_IT[skill] : undefined;
}

export function normalizeTrainer(raw: Partial<Trainer>): Trainer {
  const rankCfg = getRankConfig(raw.rank);
  const rank: RankId = rankCfg.id;
  const rawAge = raw.ageGroup;
  const ageGroup: TrainerAgeGroup = isTrainerAgeGroup(rawAge) ? rawAge : 'teen';
  const attrCap = getTrainerAttributeCap(rank);
  const clampAttr = (val: unknown, fallback: number): number =>
    clampFinite(val, 1, attrCap, fallback);

  const vitality = clampAttr(raw.vitality, 2);
  const insight = clampAttr(raw.insight, 2);
  const maxHp = 4 + vitality + rankCfg.flatStatBonus;
  const maxWill = 3 + insight + rankCfg.flatStatBonus;

  const socialAttributes: Record<SocialAttributeKey, number> = {
    tough: clampAttr(raw.socialAttributes?.tough, 1),
    cool: clampAttr(raw.socialAttributes?.cool, 1),
    beauty: clampAttr(raw.socialAttributes?.beauty, 1),
    cute: clampAttr(raw.socialAttributes?.cute, 1),
    clever: clampAttr(raw.socialAttributes?.clever, 1),
  };

  const skills = sanitizeTrainerSkills(raw.skills, raw.throwSkill);

  const badgeList = raw.badgeList ?? [];
  const rawBadges = finiteOr(raw.badges, 0);
  const badges = Math.max(rawBadges, badgeList.length);
  const openPotionUnits = sanitizeOpenPotionUnits(raw.openPotionUnits);

  return {
    name: raw.name ?? 'Alex',
    ageGroup,
    rank,
    nature: raw.nature ?? 'Audace',
    concept: raw.concept ?? 'Allenatore Esploratore',
    strength: clampAttr(raw.strength, 2),
    dexterity: clampAttr(raw.dexterity, 2),
    vitality,
    insight,
    throwSkill: skills.throw ?? 0,
    money: Math.max(0, finiteOr(raw.money, 2000)),
    badges,
    socialAttributes,
    skills,
    extraSkills: sanitizeTrainerExtraSkills(raw.extraSkills),
    currentHp: clampFinite(raw.currentHp, 0, maxHp, maxHp),
    currentWill: clampFinite(raw.currentWill, 0, maxWill, maxWill),
    statuses: raw.statuses ?? [],
    milestones: raw.milestones ?? DEFAULT_TRAINER_MILESTONES.map((m) => ({ ...m })),
    badgeList,
    inventory:
      raw.inventory !== undefined
        ? { ...raw.inventory }
        : {
            'poke-ball': 5,
            pozione: 2,
            antidoto: 1,
            antiparalisi: 1,
            'cibo-pokemon': 2,
          },
    megaCharges: clampFinite(raw.megaCharges, 0, 10, 10),
    ...(openPotionUnits !== undefined ? { openPotionUnits } : {}),
    ...(raw.pcBox !== undefined ? { pcBox: raw.pcBox } : {}),
    ...(raw.pokedex !== undefined ? { pokedex: normalizePokedexTracker(raw.pokedex) } : {}),
    ...(raw.eggs !== undefined ? { eggs: normalizePokemonEggs(raw.eggs) } : {}),
    ...(raw.ribbons !== undefined ? { ribbons: [...raw.ribbons] } : {}),
    ...(() => {
      const sanitizedAvatarUrl = sanitizeImageUrl(raw.avatarUrl, {
        allowExternalHttps: false,
        maxDataUrlBytes: MAX_AVATAR_DATA_URL_BYTES,
      });
      return sanitizedAvatarUrl ? { avatarUrl: sanitizedAvatarUrl } : {};
    })(),
  };
}
