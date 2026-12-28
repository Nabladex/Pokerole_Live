import type {
  AttributeOrTraitKey,
  ItemData,
  PokemonInstance,
  PokemonSpecies,
  PhysicalAttributeKey,
  PokemonSkillKey,
  SocialAttributeKey,
  StatusAilmentId,
} from '../../types';
import { resolveEvolutionItemConsumption } from '../../engine';
import {
  getLanguage,
  getLocalizedAttributeLabel,
  getLocalizedItemName,
  getLocalizedSkillLabel,
  translate,
  type AppLanguage,
  type TranslationKey,
} from '../../i18n';

export const PHYSICAL_ATTR_KEYS: readonly PhysicalAttributeKey[] = [
  'strength',
  'dexterity',
  'vitality',
  'special',
  'insight',
];

export const SOCIAL_ATTR_KEYS: readonly SocialAttributeKey[] = [
  'tough',
  'cool',
  'beauty',
  'cute',
  'clever',
];

export const POKEMON_SKILL_GROUP_DEFS: ReadonlyArray<{
  titleKey: TranslationKey;
  keys: readonly PokemonSkillKey[];
}> = [
  {
    titleKey: 'team.skills.group.combat',
    keys: ['brawl', 'channel', 'clash', 'evasion'],
  },
  {
    titleKey: 'team.skills.group.survival',
    keys: ['alert', 'athletic', 'nature', 'stealth'],
  },
  {
    titleKey: 'team.skills.group.social',
    keys: ['charm', 'etiquette', 'intimidate', 'perform'],
  },
];

const TEAM_ATTRIBUTE_KEYS: readonly AttributeOrTraitKey[] = [
  ...PHYSICAL_ATTR_KEYS,
  ...SOCIAL_ATTR_KEYS,
  'will',
];

const POKEMON_SKILL_KEYS: readonly PokemonSkillKey[] =
  POKEMON_SKILL_GROUP_DEFS.flatMap((group) => group.keys);

export function getLocalizedPhysicalAttrs(
  lang: AppLanguage = getLanguage(),
): Array<{ key: PhysicalAttributeKey; label: string }> {
  return PHYSICAL_ATTR_KEYS.map((key) => ({
    key,
    label: getLocalizedAttributeLabel(key, lang),
  }));
}

export function getLocalizedSocialAttrs(
  lang: AppLanguage = getLanguage(),
): Array<{ key: SocialAttributeKey; label: string }> {
  return SOCIAL_ATTR_KEYS.map((key) => ({
    key,
    label: getLocalizedAttributeLabel(key, lang),
  }));
}

export function getLocalizedSkillGroups(
  lang: AppLanguage = getLanguage(),
): Array<{
  title: string;
  items: Array<{ key: PokemonSkillKey; label: string }>;
}> {
  return POKEMON_SKILL_GROUP_DEFS.map((group) => ({
    title: translate(group.titleKey, undefined, lang),
    items: group.keys.map((key) => ({
      key,
      label: getLocalizedSkillLabel(key, lang),
    })),
  }));
}

export function getLocalizedTeamAttributeLabel(
  attr: AttributeOrTraitKey | string,
  lang: AppLanguage = getLanguage(),
): string {
  return getLocalizedAttributeLabel(attr, lang);
}

export function getLocalizedTeamAttributeLabels(
  lang: AppLanguage = getLanguage(),
): Record<string, string> {
  return Object.fromEntries(
    TEAM_ATTRIBUTE_KEYS.map((key) => [
      key,
      getLocalizedAttributeLabel(key, lang),
    ]),
  );
}

export function getLocalizedTeamSkillLabel(
  skill: PokemonSkillKey | string,
  lang: AppLanguage = getLanguage(),
): string {
  return getLocalizedSkillLabel(skill, lang);
}

export function getLocalizedTeamSkillLabels(
  lang: AppLanguage = getLanguage(),
): Record<string, string> {
  return Object.fromEntries(
    POKEMON_SKILL_KEYS.map((key) => [key, getLocalizedSkillLabel(key, lang)]),
  );
}

// Backward-compatible Italian exports for unmigrated Team sub-tabs and editor sections.
// Later PRs should switch directly to the language-aware getters above.
export const PHYSICAL_ATTRS: Array<{
  key: PhysicalAttributeKey;
  label: string;
}> = getLocalizedPhysicalAttrs('it');

export const SOCIAL_ATTRS: Array<{ key: SocialAttributeKey; label: string }> =
  getLocalizedSocialAttrs('it');

export const SKILL_GROUPS: Array<{
  title: string;
  items: Array<{ key: PokemonSkillKey; label: string }>;
}> = getLocalizedSkillGroups('it');

/** @deprecated Use getLocalizedAttributeLabel / getLocalizedTeamAttributeLabel instead. */
export const ATTR_SHORT_IT: Record<string, string> =
  getLocalizedTeamAttributeLabels('it');

/** @deprecated Use getLocalizedSkillLabel / getLocalizedTeamSkillLabel instead. */
export const SKILL_SHORT_IT: Record<string, string> =
  getLocalizedTeamSkillLabels('it');

export const STATUS_LIST: StatusAilmentId[] = [
  'burn1',
  'burn2',
  'burn3',
  'paralysis',
  'poison',
  'badlyPoisoned',
  'sleep',
  'confusion',
  'frozen',
];

export function hpFillColor(pct: number): string {
  if (pct > 50) return 'var(--pr-hp-high)';
  if (pct > 20) return 'var(--pr-hp-mid)';
  return 'var(--pr-hp-low)';
}

export function clampInt(
  raw: string,
  min: number,
  max: number,
  fallback: number,
): number {
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(parsed)));
}

const BRANCH_TARGET_EVO_ITEMS: Record<string, string[]> = {
  vaporeon: ['pietraidrica'],
  jolteon: ['pietratuono'],
  flareon: ['pietrafocaia'],
  leafeon: ['pietrafoglia'],
  glaceon: ['pietragelo'],
  espeon: [],
  umbreon: [],
  sylveon: [],
  vileplume: ['pietrafoglia'],
  bellossom: ['pietrasolare'],
  poliwrath: ['pietraidrica'],
  politoed: ['roccia-di-re'],
  slowbro: [],
  slowking: ['roccia-di-re'],
  huntail: ['dente-abissi'],
  gorebyss: ['squama-abissi'],
  gardevoir: [],
  gallade: ['pietralbore'],
  glalie: [],
  froslass: ['pietralbore'],
};

export function normalizeEvolutionItemKey(raw?: string | null): string {
  const norm = (raw ?? '').trim().toLowerCase().replace(/\s+/g, '-');
  return norm === 'oval-stone' ? 'pietraovale' : norm;
}

export function resolveTargetEvolutionItemStatus(
  pokemon: PokemonInstance,
  species: PokemonSpecies,
  targetSpeciesId: string,
  inventory: Record<string, number> | undefined,
  itemsMap: Record<string, ItemData>,
  lang: AppLanguage = getLanguage(),
) {
  const base = resolveEvolutionItemConsumption(
    pokemon,
    species,
    inventory,
    itemsMap,
  );
  const targetKey = targetSpeciesId.trim().toLowerCase();
  const branchItems = targetKey ? BRANCH_TARGET_EVO_ITEMS[targetKey] : undefined;
  if (branchItems === undefined) {
    return base;
  }
  const filteredAccepted =
    branchItems.length === 0
      ? []
      : base.requirement.acceptedItemIds.filter((id) =>
          branchItems.includes(id),
        );
  const effectiveAccepted =
    filteredAccepted.length > 0 ? filteredAccepted : branchItems;

  const getLabel = (itemId: string): string => {
    const item = itemsMap[itemId];
    return item ? getLocalizedItemName(item, lang) : itemId;
  };
  const requiredItemId = effectiveAccepted[0];
  const requiredItemNameIt = requiredItemId
    ? getLabel(requiredItemId)
    : undefined;
  const nextRequirement = {
    isTradeEvolution:
      base.requirement.isTradeEvolution &&
      (effectiveAccepted.length > 0 ||
        base.requirement.acceptedItemIds.length === 0),
    ...(requiredItemId ? { requiredItemId } : {}),
    ...(requiredItemNameIt ? { requiredItemNameIt } : {}),
    acceptedItemIds: effectiveAccepted,
  };

  if (effectiveAccepted.length === 0) {
    return {
      canProceed: true,
      requirement: nextRequirement,
      consumeHeldItem: false,
      consumeInventoryItemId: null,
      matchedItemId: null,
      matchedItemNameIt: null,
      warning: null,
    };
  }

  const heldCanonical = normalizeEvolutionItemKey(pokemon.heldItem);
  if (heldCanonical && effectiveAccepted.includes(heldCanonical)) {
    return {
      canProceed: true,
      requirement: nextRequirement,
      consumeHeldItem: true,
      consumeInventoryItemId: null,
      matchedItemId: heldCanonical,
      matchedItemNameIt: getLabel(heldCanonical),
      warning: null,
    };
  }

  if (inventory) {
    for (const [invKey, qty] of Object.entries(inventory)) {
      const invCanonical = normalizeEvolutionItemKey(invKey);
      if (qty > 0 && effectiveAccepted.includes(invCanonical)) {
        return {
          canProceed: true,
          requirement: nextRequirement,
          consumeHeldItem: false,
          consumeInventoryItemId: invKey,
          matchedItemId: invCanonical,
          matchedItemNameIt: getLabel(invCanonical),
          warning: null,
        };
      }
    }
  }

  const expectedNames = effectiveAccepted.map(getLabel).join(' / ');
  return {
    canProceed: true,
    requirement: nextRequirement,
    consumeHeldItem: false,
    consumeInventoryItemId: null,
    matchedItemId: null,
    matchedItemNameIt: null,
    warning: translate(
      'team.helpers.evolutionItemMissingWarning',
      { items: expectedNames, pokemon: pokemon.nickname },
      lang,
    ),
  };
}
