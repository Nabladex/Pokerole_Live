import type { CraftingRecipe, FreeExpensePreset, TradeResult } from '../engine';
import type { EvolutionReadinessResult } from '../engine/leveling';
import type { SyncHeldItemResult } from '../engine/heldItems';
import {
  formatLocalizedNumber,
  getEnDataOverlay,
  getLocalizedItemEffect,
  getLocalizedItemName,
  getLocalizedSkillLabel,
  type AppLanguage,
  type GameDataEnOverlay,
  type TranslationKey,
  type TranslationParams,
} from '../i18n';
import type { ItemData, PokemonInstance, PokemonSpecies } from '../types';

export type CraftingTrainerSkillKey = 'crafts' | 'medicine' | 'nature';

export type ShopBagTranslateFn = (
  key: TranslationKey,
  params?: TranslationParams,
) => string;

const CRAFTING_RECIPE_SKILL_MAP: Record<string, CraftingTrainerSkillKey> = {
  'craft-poke-ball': 'crafts',
  'craft-pozione': 'medicine',
  'craft-cibo-pokemon': 'nature',
};

const EXPENSE_PRESET_KEY_MAP: Record<string, TranslationKey> = {
  inn: 'shopBag.expense.preset.inn',
  ferry: 'shopBag.expense.preset.ferry',
  care: 'shopBag.expense.preset.care',
  supplies: 'shopBag.expense.preset.supplies',
};

const CRAFTING_RECIPE_COPY_KEYS: Record<
  string,
  { nameKey: TranslationKey; descKey: TranslationKey }
> = {
  'craft-poke-ball': {
    nameKey: 'shopBag.craft.recipe.craft-poke-ball.name',
    descKey: 'shopBag.craft.recipe.craft-poke-ball.desc',
  },
  'craft-pozione': {
    nameKey: 'shopBag.craft.recipe.craft-pozione.name',
    descKey: 'shopBag.craft.recipe.craft-pozione.desc',
  },
  'craft-cibo-pokemon': {
    nameKey: 'shopBag.craft.recipe.craft-cibo-pokemon.name',
    descKey: 'shopBag.craft.recipe.craft-cibo-pokemon.desc',
  },
};

/**
 * Resolves the canonical TrainerSkillKey used when rolling a crafting check
 * from a canonical crafting recipe ID instead of parsing Italian skill labels.
 */
export function resolveCraftingSkillKey(
  recipeId: string,
): CraftingTrainerSkillKey {
  return CRAFTING_RECIPE_SKILL_MAP[recipeId] ?? 'crafts';
}

/**
 * Matches a search query against localized item name and effect as well as
 * canonical Italian fields and canonical item ID so both EN and IT queries work.
 */
export function matchesShopBagSearch(
  item: ItemData,
  normalizedQuery: string,
  lang: AppLanguage,
  overlay: GameDataEnOverlay = getEnDataOverlay(),
): boolean {
  if (!normalizedQuery) return true;
  const localizedName = getLocalizedItemName(item, lang, overlay).toLowerCase();
  const localizedEffect = getLocalizedItemEffect(
    item,
    lang,
    overlay,
  ).toLowerCase();
  return (
    localizedName.includes(normalizedQuery) ||
    localizedEffect.includes(normalizedQuery) ||
    item.nameIt.toLowerCase().includes(normalizedQuery) ||
    item.effectIt.toLowerCase().includes(normalizedQuery) ||
    item.id.toLowerCase().includes(normalizedQuery)
  );
}

/**
 * Resolves the localized label of a canonical FreeExpensePreset.
 */
export function getLocalizedExpensePresetLabel(
  preset: FreeExpensePreset,
  t: ShopBagTranslateFn,
): string {
  const key = EXPENSE_PRESET_KEY_MAP[preset.id];
  return key ? t(key) : preset.labelIt;
}

/**
 * Resolves localized name, description, and skill label for a canonical
 * CraftingRecipe using `resolveCraftingSkillKey` and `getLocalizedSkillLabel`.
 */
export function getLocalizedCraftingRecipeCopy(
  recipe: CraftingRecipe,
  lang: AppLanguage,
  t: ShopBagTranslateFn,
): { name: string; description: string; skillLabel: string } {
  const keys = CRAFTING_RECIPE_COPY_KEYS[recipe.id];
  const skillKey = resolveCraftingSkillKey(recipe.id);
  return {
    name: keys ? t(keys.nameKey) : recipe.nameIt,
    description: keys ? t(keys.descKey) : recipe.descriptionIt,
    skillLabel: getLocalizedSkillLabel(skillKey, lang),
  };
}

export function formatBuyOutcomeMessage(
  res: TradeResult,
  item: ItemData,
  qty: number,
  currentMoney: number,
  lang: AppLanguage,
  t: ShopBagTranslateFn,
  overlay: GameDataEnOverlay = getEnDataOverlay(),
): string {
  if (lang === 'it') return res.messageIt;
  const itemName = getLocalizedItemName(item, lang, overlay);
  const safeQty = Number.isFinite(qty) ? Math.floor(qty) : 0;
  if (res.ok) {
    return t('shopBag.outcome.buySuccess', {
      qty: safeQty,
      item: itemName,
      total: formatLocalizedNumber(res.totalPrice, undefined, lang),
    });
  }
  if (!Number.isFinite(qty) || qty < 1) {
    return t('shopBag.outcome.buyInvalidQty');
  }
  if (item.price === null || !Number.isFinite(item.price) || item.price < 0) {
    return t('shopBag.outcome.buyNotForSale', { item: itemName });
  }
  return t('shopBag.outcome.buyInsufficientFunds', {
    total: formatLocalizedNumber(res.totalPrice, undefined, lang),
    current: formatLocalizedNumber(
      Number.isFinite(currentMoney) ? currentMoney : 0,
      undefined,
      lang,
    ),
  });
}

export function formatSellOutcomeMessage(
  res: TradeResult,
  item: ItemData,
  qty: number,
  ownedQty: number,
  unitSellPrice: number,
  lang: AppLanguage,
  t: ShopBagTranslateFn,
  overlay: GameDataEnOverlay = getEnDataOverlay(),
): string {
  if (lang === 'it') return res.messageIt;
  const itemName = getLocalizedItemName(item, lang, overlay);
  const safeQty = Number.isFinite(qty) ? Math.floor(qty) : 0;
  if (res.ok) {
    return t('shopBag.outcome.sellSuccess', {
      qty: safeQty,
      item: itemName,
      total: formatLocalizedNumber(res.totalPrice, undefined, lang),
    });
  }
  if (!Number.isFinite(qty) || qty < 1) {
    return t('shopBag.outcome.sellInvalidQty');
  }
  if (ownedQty < safeQty) {
    return t('shopBag.outcome.sellInsufficientStock', { item: itemName });
  }
  if (unitSellPrice <= 0) {
    return t('shopBag.outcome.sellSpecialItem', { item: itemName });
  }
  return res.messageIt;
}

export function formatFreeExpenseOutcomeMessage(
  res: TradeResult,
  amount: number,
  reason: string,
  currentMoney: number,
  lang: AppLanguage,
  t: ShopBagTranslateFn,
): string {
  if (lang === 'it') return res.messageIt;
  const cost = Number.isFinite(amount) ? Math.floor(amount) : NaN;
  if (res.ok) {
    const cleanReason = reason.trim() || t('shopBag.expense.defaultReason');
    return t('shopBag.outcome.expenseSuccess', {
      amount: formatLocalizedNumber(res.totalPrice, undefined, lang),
      reason: cleanReason,
    });
  }
  if (!Number.isFinite(cost) || cost <= 0) {
    return t('shopBag.outcome.expenseInvalidAmount');
  }
  return t('shopBag.outcome.buyInsufficientFunds', {
    total: formatLocalizedNumber(cost, undefined, lang),
    current: formatLocalizedNumber(
      Number.isFinite(currentMoney) ? currentMoney : 0,
      undefined,
      lang,
    ),
  });
}

export function formatHeldItemOutcomeMessage(
  res: SyncHeldItemResult,
  pokemonName: string,
  itemsMap: Record<string, ItemData> | undefined,
  lang: AppLanguage,
  t: ShopBagTranslateFn,
  overlay: GameDataEnOverlay = getEnDataOverlay(),
): string {
  if (lang === 'it') return res.messageIt;
  const labelOf = (id: string) => {
    const item = itemsMap?.[id];
    return item ? getLocalizedItemName(item, lang, overlay) : id;
  };
  const prevId = res.previousHeldItem;
  const nextId = res.nextHeldItem;

  if (!res.ok) {
    return t('shopBag.outcome.heldNotInBag', {
      item: nextId ? labelOf(nextId) : '',
    });
  }
  if (prevId === nextId) {
    return nextId
      ? t('shopBag.outcome.heldAlreadyEquipped', {
          pokemon: pokemonName,
          item: labelOf(nextId),
        })
      : t('shopBag.outcome.heldNone', { pokemon: pokemonName });
  }
  if (!nextId) {
    return prevId
      ? t('shopBag.outcome.heldUnequipped', {
          item: labelOf(prevId),
          pokemon: pokemonName,
        })
      : t('shopBag.outcome.heldNone', { pokemon: pokemonName });
  }
  if (prevId) {
    return t('shopBag.outcome.heldSwapped', {
      item: labelOf(nextId),
      pokemon: pokemonName,
      previous: labelOf(prevId),
    });
  }
  return t('shopBag.outcome.heldEquipped', {
    item: labelOf(nextId),
    pokemon: pokemonName,
  });
}

export function formatTmOutcomeMessage(
  res: {
    ok: boolean;
    tpSpent?: number;
    itemConsumed?: boolean;
    summaryIt?: string;
    errorIt?: string;
  },
  pokemonName: string,
  item: ItemData,
  pokemonAlreadyKnowsMove: boolean,
  atMoveLimit: boolean,
  hasEnoughTp: boolean,
  lang: AppLanguage,
  t: ShopBagTranslateFn,
  overlay: GameDataEnOverlay = getEnDataOverlay(),
): string {
  const itemName = getLocalizedItemName(item, lang, overlay);
  if (lang === 'it') {
    if (res.ok) {
      return (
        res.summaryIt ??
        t('shopBag.outcome.tmSuccess', {
          pokemon: pokemonName,
          item: itemName,
          tpSuffix: '',
          useSuffix: '',
        })
      );
    }
    return res.errorIt ?? t('shopBag.outcome.tmFailed');
  }
  if (res.ok) {
    const tpSuffix =
      res.tpSpent && res.tpSpent > 0
        ? t('shopBag.outcome.tmTpSuffix', { tp: res.tpSpent })
        : '';
    const useSuffix = res.itemConsumed
      ? t('shopBag.outcome.tmConsumedSuffix')
      : t('shopBag.outcome.tmReusableSuffix');
    return t('shopBag.outcome.tmSuccess', {
      pokemon: pokemonName,
      item: itemName,
      tpSuffix,
      useSuffix,
    });
  }
  if (pokemonAlreadyKnowsMove) {
    return t('shopBag.outcome.tmAlreadyKnown', { pokemon: pokemonName });
  }
  if (atMoveLimit) {
    return t('shopBag.outcome.tmMoveLimit');
  }
  if (!hasEnoughTp) {
    return t('shopBag.outcome.tmInsufficientTp', { item: itemName });
  }
  return t('shopBag.outcome.tmFailed');
}

export function formatCraftingOutcomeMessage(
  res: { ok: boolean; recipe?: CraftingRecipe; summaryIt: string },
  check: { ok: boolean; recipe?: CraftingRecipe },
  trainerMoney: number,
  trainerInventory: Record<string, number> | undefined,
  successes: number | undefined,
  allowOverride: boolean,
  itemsMap: Record<string, ItemData> | undefined,
  lang: AppLanguage,
  t: ShopBagTranslateFn,
  overlay: GameDataEnOverlay = getEnDataOverlay(),
): string {
  if (lang === 'it') return res.summaryIt;
  const recipe = res.recipe ?? check.recipe;
  if (!recipe) {
    return t('shopBag.outcome.craftInvalidRecipe');
  }
  const copy = getLocalizedCraftingRecipeCopy(recipe, lang, t);
  if (res.ok) {
    const overrideSuffix =
      allowOverride && !check.ok ? t('shopBag.outcome.craftOverrideSuffix') : '';
    return t('shopBag.outcome.craftSuccess', {
      qty: recipe.outputQuantity,
      recipe: copy.name,
      overrideSuffix,
    });
  }
  if (!check.ok && !allowOverride) {
    const missingParts: string[] = [];
    const safeMoney = Number.isFinite(trainerMoney)
      ? Math.max(0, trainerMoney)
      : 0;
    if (safeMoney < recipe.pokedollarCost) {
      missingParts.push(
        `₽${formatLocalizedNumber(recipe.pokedollarCost - safeMoney, undefined, lang)}`,
      );
    }
    for (const ing of recipe.ingredients) {
      const rawHave = trainerInventory?.[ing.itemId] ?? 0;
      const have = Number.isFinite(rawHave) ? Math.max(0, rawHave) : 0;
      if (have < ing.quantity) {
        const ingItem = itemsMap?.[ing.itemId];
        const ingName = ingItem
          ? getLocalizedItemName(ingItem, lang, overlay)
          : ing.itemId;
        missingParts.push(`${ing.quantity - have}× ${ingName}`);
      }
    }
    return t('shopBag.outcome.craftMissingResources', {
      recipe: copy.name,
      missing: missingParts.join(', '),
    });
  }
  const shownSuccesses =
    typeof successes === 'number' && Number.isFinite(successes) ? successes : 0;
  return t('shopBag.outcome.craftCheckFailed', {
    skill: copy.skillLabel,
    successes: shownSuccesses,
    difficulty: recipe.difficulty,
  });
}

export function formatVitaminOutcomeMessage(
  res: { ok: boolean; messageIt: string },
  pokemonName: string,
  item: ItemData,
  lang: AppLanguage,
  t: ShopBagTranslateFn,
  overlay: GameDataEnOverlay = getEnDataOverlay(),
): string {
  if (lang === 'it') return res.messageIt;
  const itemName = getLocalizedItemName(item, lang, overlay);
  return res.ok
    ? t('shopBag.outcome.vitaminSuccess', {
        item: itemName,
        pokemon: pokemonName,
      })
    : t('shopBag.outcome.vitaminFailed', {
        item: itemName,
        pokemon: pokemonName,
      });
}

export function formatConsumableOutcomeMessage(
  res: { ok: boolean; messageIt: string; warningIt?: string },
  pokemonName: string,
  item: ItemData,
  lang: AppLanguage,
  t: ShopBagTranslateFn,
  overlay: GameDataEnOverlay = getEnDataOverlay(),
): string {
  if (lang === 'it') {
    return res.ok && res.warningIt && !res.messageIt.includes(res.warningIt)
      ? `${res.messageIt} • ${res.warningIt}`
      : res.messageIt;
  }
  const itemName = getLocalizedItemName(item, lang, overlay);
  return res.ok
    ? t('shopBag.outcome.itemUsedSuccess', {
        item: itemName,
        pokemon: pokemonName,
      })
    : t('shopBag.outcome.itemUsedFailed', {
        item: itemName,
        pokemon: pokemonName,
      });
}

export function normalizeEvolutionItemKey(raw?: string | null): string {
  const norm = (raw ?? '').trim().toLowerCase().replace(/\s+/g, '-');
  return norm === 'oval-stone' ? 'pietraovale' : norm;
}

export interface BagStoneEvolutionMatches {
  selectedTargets: PokemonSpecies[];
  otherEligible: Array<{
    pokemon: PokemonInstance;
    targetSpecies: PokemonSpecies;
  }>;
}

/**
 * Resolves which target evolutions are available for a given Evolution Stone
 * across the trainer's party using precomputed `getEvolutionReadiness` results.
 */
export function resolveBagStoneEvolutionOptions(
  stoneItemId: string,
  team: readonly PokemonInstance[],
  selectedPokemonId: string | null | undefined,
  readinessByPokemonId: Record<string, EvolutionReadinessResult>,
): BagStoneEvolutionMatches {
  const normStoneId = normalizeEvolutionItemKey(stoneItemId);
  if (!normStoneId) {
    return { selectedTargets: [], otherEligible: [] };
  }

  const selectedTargets: PokemonSpecies[] = [];
  const otherEligible: Array<{
    pokemon: PokemonInstance;
    targetSpecies: PokemonSpecies;
  }> = [];

  for (const pkmn of team) {
    const readiness = readinessByPokemonId[pkmn.instanceId];
    if (!readiness || !readiness.isReady) continue;

    let matchingTargets = readiness.readyOptions
      .filter(
        (opt) =>
          Boolean(opt.requiredStoneItemId) &&
          normalizeEvolutionItemKey(opt.requiredStoneItemId) === normStoneId,
      )
      .map((opt) => opt.targetSpecies);

    // Handle species that accept multiple owned stones where `getEvolutionReadiness`
    // tagged `readyOptions` with only the first owned stone ID.
    if (
      matchingTargets.length === 0 &&
      readiness.triggerKind === 'stone' &&
      readiness.acceptedStoneItemIds.some(
        (id) => normalizeEvolutionItemKey(id) === normStoneId,
      )
    ) {
      matchingTargets = readiness.readyOptions.map((opt) => opt.targetSpecies);
    }

    if (matchingTargets.length === 0) continue;

    const dedupedTargets: PokemonSpecies[] = [];
    const seenTargetIds = new Set<string>();
    for (const target of matchingTargets) {
      if (seenTargetIds.has(target.id)) continue;
      seenTargetIds.add(target.id);
      dedupedTargets.push(target);
    }

    if (pkmn.instanceId === selectedPokemonId) {
      selectedTargets.push(...dedupedTargets);
    } else if (dedupedTargets[0]) {
      otherEligible.push({
        pokemon: pkmn,
        targetSpecies: dedupedTargets[0],
      });
    }
  }

  return { selectedTargets, otherEligible };
}

export function formatUndoSaleMessage(
  itemName: string,
  qty: number,
  payout: number,
  lang: AppLanguage,
  t: ShopBagTranslateFn,
): string {
  return t('shopBag.outcome.sellUndone', {
    qty: Number.isFinite(qty) ? Math.floor(qty) : 0,
    item: itemName,
    total: formatLocalizedNumber(
      Number.isFinite(payout) ? payout : 0,
      undefined,
      lang,
    ),
  });
}

export function formatStoneEvolveOutcomeMessage(
  res: { ok: boolean; messageIt: string },
  pokemonName: string,
  targetSpeciesName: string,
  stoneName: string,
  lang: AppLanguage,
  t: ShopBagTranslateFn,
): string {
  if (lang === 'it') return res.messageIt;
  return res.ok
    ? t('shopBag.outcome.stoneEvolveSuccess', {
        pokemon: pokemonName,
        species: targetSpeciesName,
        stone: stoneName,
      })
    : t('shopBag.outcome.stoneEvolveFailed', {
        pokemon: pokemonName,
        stone: stoneName,
      });
}
