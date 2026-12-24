import type {
  ItemData,
  PokemonInstance,
  PokemonSpecies,
  PhysicalAttributeKey,
  PokemonSkillKey,
  SocialAttributeKey,
  StatusAilmentId,
} from '../../types';
import { resolveEvolutionItemConsumption } from '../../engine';

export const PHYSICAL_ATTRS: Array<{ key: PhysicalAttributeKey; label: string }> = [
  { key: 'strength', label: 'Forza' },
  { key: 'dexterity', label: 'Destrezza' },
  { key: 'vitality', label: 'Vitalità' },
  { key: 'special', label: 'Speciale' },
  { key: 'insight', label: 'Percezione' },
];

export const SOCIAL_ATTRS: Array<{ key: SocialAttributeKey; label: string }> = [
  { key: 'tough', label: 'Grinta' },
  { key: 'cool', label: 'Classe' },
  { key: 'beauty', label: 'Bellezza' },
  { key: 'cute', label: 'Grazia' },
  { key: 'clever', label: 'Acume' },
];

export const SKILL_GROUPS: Array<{
  title: string;
  items: Array<{ key: PokemonSkillKey; label: string }>;
}> = [
  {
    title: 'Combattimento',
    items: [
      { key: 'brawl', label: 'Rissa' },
      { key: 'channel', label: 'Incanalare' },
      { key: 'clash', label: 'Contrasto' },
      { key: 'evasion', label: 'Evasione' },
    ],
  },
  {
    title: 'Sopravvivenza',
    items: [
      { key: 'alert', label: 'Allerta' },
      { key: 'athletic', label: 'Atletica' },
      { key: 'nature', label: 'Natura' },
      { key: 'stealth', label: 'Furtività' },
    ],
  },
  {
    title: 'Sociali',
    items: [
      { key: 'charm', label: 'Fascino' },
      { key: 'etiquette', label: 'Etichetta' },
      { key: 'intimidate', label: 'Intimidire' },
      { key: 'perform', label: 'Esibire' },
    ],
  },
];

export const ATTR_SHORT_IT: Record<string, string> = {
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

export const SKILL_SHORT_IT: Record<string, string> = {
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

export const BRANCH_TARGET_EVO_ITEMS: Record<string, string[]> = {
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

  const getLabel = (itemId: string): string =>
    itemsMap[itemId]?.nameIt ?? itemId;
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
    warning: `${expectedNames} non trovato su ${pokemon.nickname} né nello Zaino: evoluzione comunque consentita come scelta narrativa / del Master.`,
  };
}
