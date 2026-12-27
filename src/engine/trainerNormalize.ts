import {
  MAX_AVATAR_DATA_URL_BYTES,
  sanitizeImageUrl,
} from '../utils/imageUrlSanitize';
import { getRankConfig } from './rankConfigs';
import { getTrainerAttributeCap } from './ranks';
import type {
  PokedexTracker,
  PokemonEgg,
  PokemonInstance,
  RankId,
  SocialAttributeKey,
  Trainer,
  TrainerAgeGroup,
  TrainerMilestone,
  TrainerSkillKey,
} from '../types';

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

  const totalDays =
    typeof record.totalDays === 'number' && Number.isFinite(record.totalDays)
      ? Math.min(
          MAX_EGG_INCUBATION_DAYS,
          Math.max(MIN_EGG_TOTAL_DAYS, Math.floor(record.totalDays)),
        )
      : DEFAULT_EGG_TOTAL_DAYS;

  const daysRemaining =
    typeof record.daysRemaining === 'number' &&
    Number.isFinite(record.daysRemaining)
      ? Math.min(totalDays, Math.max(0, Math.floor(record.daysRemaining)))
      : totalDays;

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

  const createdAt =
    typeof record.createdAt === 'number' && Number.isFinite(record.createdAt)
      ? record.createdAt
      : 0;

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
    const clean = raw?.trim();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
  }
  return out;
}

export function normalizePokedexTracker(
  tracker?: Partial<PokedexTracker> | null,
): PokedexTracker {
  const caughtSpeciesIds = dedupeSpeciesIds(tracker?.caughtSpeciesIds);
  const seenSpeciesIds = dedupeSpeciesIds([
    ...(tracker?.seenSpeciesIds ?? []),
    ...caughtSpeciesIds,
  ]);
  return {
    seenSpeciesIds,
    caughtSpeciesIds,
  };
}

export function markSpeciesSeen(
  tracker: Partial<PokedexTracker> | null | undefined,
  speciesIds: string | readonly string[],
): PokedexTracker {
  const current = normalizePokedexTracker(tracker);
  const list = Array.isArray(speciesIds) ? speciesIds : [speciesIds];
  return {
    seenSpeciesIds: dedupeSpeciesIds([...current.seenSpeciesIds, ...list]),
    caughtSpeciesIds: [...current.caughtSpeciesIds],
  };
}

export function markSpeciesCaught(
  tracker: Partial<PokedexTracker> | null | undefined,
  speciesIds: string | readonly string[],
): PokedexTracker {
  const current = normalizePokedexTracker(tracker);
  const list = Array.isArray(speciesIds) ? speciesIds : [speciesIds];
  const caughtSpeciesIds = dedupeSpeciesIds([...current.caughtSpeciesIds, ...list]);
  const seenSpeciesIds = dedupeSpeciesIds([
    ...current.seenSpeciesIds,
    ...caughtSpeciesIds,
  ]);
  return {
    seenSpeciesIds,
    caughtSpeciesIds,
  };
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
): { trainer: Trainer; added: boolean; totalBadges: number } {
  const clean = badgeName.trim();
  const existingList = trainerInput.badgeList ?? [];
  const exists = existingList.some(
    (b) => b.name.trim().toLowerCase() === clean.toLowerCase(),
  );
  const hasValidBadges =
    typeof trainerInput.badges === 'number' && Number.isFinite(trainerInput.badges);
  const currentBadges = hasValidBadges ? trainerInput.badges : 0;
  if (!clean || exists) {
    const totalBadges = Math.max(currentBadges, existingList.length);
    return {
      trainer: hasValidBadges
        ? trainerInput
        : { ...trainerInput, badges: totalBadges },
      added: false,
      totalBadges,
    };
  }
  const nextList = [
    ...existingList,
    {
      id: `badge-${clean.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      name: clean,
    },
  ];
  const totalBadges = Math.max(currentBadges + 1, nextList.length);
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
): { trainer: Trainer; added: boolean; totalRibbons: number } {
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
): Record<string, number> | undefined {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return undefined;
  }
  const result: Record<string, number> = {};
  for (const [itemId, value] of Object.entries(raw as Record<string, unknown>)) {
    if (DANGEROUS_OPEN_POTION_KEYS.has(itemId) || itemId.trim().length === 0) {
      continue;
    }
    if (
      typeof value === 'number' &&
      Number.isFinite(value) &&
      Number.isInteger(value) &&
      value > 0
    ) {
      result[itemId] = value;
    }
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

export function normalizeTrainer(raw: Partial<Trainer>): Trainer {
  const rankCfg = getRankConfig(raw.rank);
  const rank: RankId = rankCfg.id;
  const rawAge = raw.ageGroup;
  const ageGroup: TrainerAgeGroup =
    typeof rawAge === 'string' && rawAge in TRAINER_AGE_CONFIGS
      ? (rawAge as TrainerAgeGroup)
      : 'teen';
  const attrCap = getTrainerAttributeCap(rank);
  const clampAttr = (val: unknown, fallback: number): number => {
    const num = typeof val === 'number' && Number.isFinite(val) ? val : fallback;
    return Math.min(attrCap, Math.max(1, num));
  };

  const vitality = clampAttr(raw.vitality, 2);
  const insight = clampAttr(raw.insight, 2);
  const maxHp = 4 + vitality + rankCfg.flatStatBonus;
  const maxWill = 3 + insight + rankCfg.flatStatBonus;

  const existingSkills = raw.skills ?? {};
  const throwVal =
    typeof existingSkills.throw === 'number' && Number.isFinite(existingSkills.throw)
      ? existingSkills.throw
      : typeof raw.throwSkill === 'number' && Number.isFinite(raw.throwSkill)
        ? raw.throwSkill
        : 2;

  const socialAttributes: Record<SocialAttributeKey, number> = {
    tough: clampAttr(raw.socialAttributes?.tough, 1),
    cool: clampAttr(raw.socialAttributes?.cool, 1),
    beauty: clampAttr(raw.socialAttributes?.beauty, 1),
    cute: clampAttr(raw.socialAttributes?.cute, 1),
    clever: clampAttr(raw.socialAttributes?.clever, 1),
  };

  const skills: Partial<Record<TrainerSkillKey, number>> = {
    ...existingSkills,
    throw: Math.min(5, Math.max(0, throwVal)),
  };

  const badgeList = raw.badgeList ?? [];
  const rawBadges =
    typeof raw.badges === 'number' && Number.isFinite(raw.badges) ? raw.badges : 0;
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
    money:
      typeof raw.money === 'number' && Number.isFinite(raw.money)
        ? Math.max(0, raw.money)
        : 2000,
    badges,
    socialAttributes,
    skills,
    extraSkills: raw.extraSkills ?? [],
    currentHp:
      typeof raw.currentHp === 'number' && Number.isFinite(raw.currentHp)
        ? Math.min(maxHp, Math.max(0, raw.currentHp))
        : maxHp,
    currentWill:
      typeof raw.currentWill === 'number' && Number.isFinite(raw.currentWill)
        ? Math.min(maxWill, Math.max(0, raw.currentWill))
        : maxWill,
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
    megaCharges:
      typeof raw.megaCharges === 'number' && Number.isFinite(raw.megaCharges)
        ? Math.min(10, Math.max(0, raw.megaCharges))
        : 10,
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
