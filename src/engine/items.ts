import { STATUS_LABELS_IT } from './statuses';
import { getEffectiveAttributeMax } from './leveling';
import { calculateDerivedStats } from './ranks';
export { sanitizeOpenPotionUnits } from './trainerNormalize';
import type {
  DefenseRuleMode,
  FoodTier,
  ItemCategory,
  ItemData,
  PhysicalAttributeKey,
  PokemonInstance,
  PokemonSpecies,
  SocialAttributeKey,
  Trainer,
} from '../types';

export const ITEM_CATEGORY_LABELS_IT: Record<ItemCategory, string> = {
  pokeball: 'Poké Ball',
  healing: 'Cure PS',
  status: 'Cure Stato',
  berry: 'Bacche',
  drink: 'Bevande',
  care: 'Cura & Cibo',
  evolution: 'Evolutivi',
  held: 'Strumenti Tenuti',
  vitamin: 'Vitamine',
  tm: 'MT / DT',
  key: 'Oggetti Chiave',
};

/** Corebook 3.0 ITA p. 125: Pokémarket pays 50% of base price (or 500 ₽ for rare unsellable items if Master allows). */
export function getSellPrice(item: ItemData): number {
  if (item.price === null || !Number.isFinite(item.price) || item.price <= 0) return 0;
  return Math.floor(item.price / 2);
}

export function getInventoryCount(
  trainer: Trainer,
  itemId: string,
): number {
  const raw = trainer.inventory?.[itemId];
  return typeof raw === 'number' && Number.isFinite(raw) ? Math.max(0, raw) : 0;
}

export function getOpenPotionUnits(
  trainer: Trainer,
  itemId: string,
): number {
  const bottleCapacity = MULTI_DOSE_POTION_UNITS[itemId] ?? 0;
  if (bottleCapacity <= 0) return 0;
  const raw = trainer.openPotionUnits?.[itemId];
  return typeof raw === 'number' && Number.isFinite(raw) && raw > 0
    ? Math.floor(raw)
    : 0;
}

export function hasUsableItemStock(
  trainer: Trainer,
  itemId: string,
): boolean {
  return getInventoryCount(trainer, itemId) > 0 || getOpenPotionUnits(trainer, itemId) > 0;
}

export function formatItemStockLabel(
  trainer: Trainer,
  itemId: string,
): string {
  const closed = getInventoryCount(trainer, itemId);
  const open = getOpenPotionUnits(trainer, itemId);
  const capacity = MULTI_DOSE_POTION_UNITS[itemId] ?? 0;
  if (open > 0 && capacity > 0) {
    if (closed > 0) {
      return `×${closed} • ${open}/${capacity}u`;
    }
    return `${open}/${capacity}u aperta`;
  }
  return `×${closed}`;
}

export function adjustInventory(
  trainer: Trainer,
  itemId: string,
  delta: number,
): Trainer {
  if (!Number.isFinite(delta)) return trainer;
  const prev = trainer.inventory ?? {};
  const currentRaw = prev[itemId];
  const currentQty =
    typeof currentRaw === 'number' && Number.isFinite(currentRaw) ? currentRaw : 0;
  const nextQty = Math.max(0, currentQty + Math.trunc(delta));
  const nextInv: Record<string, number> = { ...prev };
  if (nextQty <= 0) {
    delete nextInv[itemId];
  } else {
    nextInv[itemId] = nextQty;
  }
  return {
    ...trainer,
    inventory: nextInv,
  };
}

export interface TradeResult {
  ok: boolean;
  updatedTrainer: Trainer;
  totalPrice: number;
  messageIt: string;
  warningIt?: string;
}

export function buyItem(
  trainer: Trainer,
  item: ItemData,
  quantity = 1,
  options?: {
    masterOverridePrice?: number;
  },
): TradeResult {
  if (!Number.isFinite(quantity) || quantity < 1) {
    return {
      ok: false,
      updatedTrainer: trainer,
      totalPrice: 0,
      messageIt: 'Quantità non valida per l’acquisto.',
    };
  }
  const qty = Math.floor(quantity);
  const hasOverridePrice = options?.masterOverridePrice !== undefined;
  let unitPrice: number;
  let warningIt: string | undefined;

  if (hasOverridePrice) {
    const rawOverride = options.masterOverridePrice;
    if (
      typeof rawOverride !== 'number' ||
      !Number.isFinite(rawOverride) ||
      rawOverride < 0
    ) {
      return {
        ok: false,
        updatedTrainer: trainer,
        totalPrice: 0,
        messageIt: 'Prezzo override Master non valido.',
      };
    }
    unitPrice = Math.floor(rawOverride);
    warningIt =
      item.price === null || !Number.isFinite(item.price) || item.price < 0
        ? `Override Master: ${item.nameIt} normalmente non è in vendita nei Pokémarket (prezzo personalizzato ₽${unitPrice}).`
        : `Override Master: applicato prezzo personalizzato ₽${unitPrice} per ${item.nameIt}.`;
  } else {
    if (item.price === null || !Number.isFinite(item.price) || item.price < 0) {
      return {
        ok: false,
        updatedTrainer: trainer,
        totalPrice: 0,
        messageIt: `${item.nameIt} non è in vendita nei Pokémarket.`,
      };
    }
    unitPrice = item.price;
  }

  const currentMoney = Number.isFinite(trainer.money) ? trainer.money : 0;
  const totalPrice = unitPrice * qty;
  if (!Number.isFinite(totalPrice)) {
    return {
      ok: false,
      updatedTrainer: trainer,
      totalPrice: 0,
      messageIt: 'Importo totale non valido.',
    };
  }
  if (currentMoney < totalPrice) {
    return {
      ok: false,
      updatedTrainer: trainer,
      totalPrice,
      messageIt: `Pokédollari insufficienti: servono ₽${totalPrice} (hai ₽${currentMoney}).`,
    };
  }
  const withItem = adjustInventory(trainer, item.id, qty);
  return {
    ok: true,
    updatedTrainer: {
      ...withItem,
      money: currentMoney - totalPrice,
    },
    totalPrice,
    ...(warningIt ? { warningIt } : {}),
    messageIt: `Acquistato ${qty}× ${item.nameIt} per ₽${totalPrice}.`,
  };
}

export function sellItem(
  trainer: Trainer,
  item: ItemData,
  quantity = 1,
): TradeResult {
  if (!Number.isFinite(quantity) || quantity < 1) {
    return {
      ok: false,
      updatedTrainer: trainer,
      totalPrice: 0,
      messageIt: 'Quantità non valida per la vendita.',
    };
  }
  const qty = Math.floor(quantity);
  const owned = getInventoryCount(trainer, item.id);
  if (owned < qty) {
    return {
      ok: false,
      updatedTrainer: trainer,
      totalPrice: 0,
      messageIt: `Non hai abbastanza ${item.nameIt} nello Zaino.`,
    };
  }
  const unitSell = getSellPrice(item);
  if (unitSell <= 0) {
    return {
      ok: false,
      updatedTrainer: trainer,
      totalPrice: 0,
      messageIt: `${item.nameIt} è un oggetto speciale: vendilo tramite il Master.`,
    };
  }
  const totalPrice = unitSell * qty;
  if (!Number.isFinite(totalPrice)) {
    return {
      ok: false,
      updatedTrainer: trainer,
      totalPrice: 0,
      messageIt: 'Importo totale non valido.',
    };
  }
  const currentMoney = Number.isFinite(trainer.money) ? trainer.money : 0;
  const withoutItem = adjustInventory(trainer, item.id, -qty);
  return {
    ok: true,
    updatedTrainer: {
      ...withoutItem,
      money: currentMoney + totalPrice,
    },
    totalPrice,
    messageIt: `Venduto ${qty}× ${item.nameIt} per ₽${totalPrice} (50%).`,
  };
}

export type ItemRuleWarningCode =
  | 'vitamin_same_type_stack'
  | 'vitamin_attribute_cap'
  | 'rare_candy_limit'
  | 'battle_heal_round_cap'
  | 'next_day_heal_lock'
  | 'drink_cannot_cure_lethal'
  | 'training_food_already_active'
  | 'gourmet_already_fed_today';

export interface UseItemResult {
  ok: boolean;
  updatedTrainer: Trainer;
  updatedPokemon: PokemonInstance;
  messageIt: string;
  warningCode?: ItemRuleWarningCode;
  warningIt?: string;
}

const VITAMIN_DURATION_DAYS = 30;
const VITAMIN_HP_BONUS_AMOUNT = 2;
const VITAMIN_WILL_BONUS_AMOUNT = 2;
export const MAX_VITAMIN_BOOST_PER_ATTRIBUTE = 1;
const MAX_DISTINCT_VITAMINS_PER_POKEMON = 7;
export const MAX_TOTAL_VITAMINS_PER_POKEMON = MAX_DISTINCT_VITAMINS_PER_POKEMON;
export const MAX_RARE_CANDY_PER_POKEMON = 1;
const MAX_BATTLE_HEAL_PER_ROUND = 3;
const POTION_UNITS_PER_LETHAL_DAMAGE = 2;
const HIGH_PERFORMANCE_TRAINING_BONUS_DICE = 2;
const GOURMET_MEALS_FOR_HAPPINESS = 3;

const TIERED_FOOD_BY_ID: Readonly<Record<string, FoodTier>> = {
  'cibo-pokemon': 'dry',
  'cibo-high-performance': 'high-performance',
  'cibo-gourmet': 'gourmet',
};

export function getFoodTier(item: Pick<ItemData, 'id'>): FoodTier | undefined {
  return TIERED_FOOD_BY_ID[item.id];
}

export function isTieredFoodItem(item: ItemData): boolean {
  return getFoodTier(item) !== undefined;
}

export function isConsumableItem(item: ItemData): boolean {
  const isVitaminOrRareCandy =
    item.category === 'vitamin' ||
    Boolean(item.isRareCandy || item.id === 'caramella-rara') ||
    Boolean(item.vitaminAttribute ?? item.heldEffect?.vitaminAttribute);

  return Boolean(
    item.healHp ||
      item.healFull ||
      item.revive ||
      item.curesStatuses ||
      item.curesLethal ||
      item.happinessDelta ||
      item.grantsGigamax ||
      item.id === 'funghi-dynamax' ||
      isTieredFoodItem(item) ||
      isVitaminOrRareCandy ||
      item.category === 'tm',
  );
}

export const MULTI_DOSE_POTION_UNITS: Readonly<Record<string, number>> = {
  pozione: 2,
  superpozione: 4,
  iperpozione: 14,
};

export const BATTLE_HEAL_CAP_EXEMPT_IDS = new Set([
  'cura-totale',
  'pozione-max',
  'ricarica-totale',
]);

/**
 * Legacy heal-cap-exempt item slugs preserved for backward compatibility with
 * older saved rooms and unit tests. Canonical dataset IDs live in
 * `BATTLE_HEAL_CAP_EXEMPT_IDS`.
 */
export const BATTLE_HEAL_CAP_EXEMPT_LEGACY_ALIASES = new Set([
  'cura-completa',
]);

export const NEXT_DAY_HEAL_LOCK_IDS = new Set([
  'pozione-max',
  'ricarica-totale',
]);

const PHYSICAL_ATTR_LABELS_IT: Record<PhysicalAttributeKey, string> = {
  strength: 'Forza',
  dexterity: 'Destrezza',
  vitality: 'Vitalità',
  special: 'Speciale',
  insight: 'Percezione',
};

const SOCIAL_ATTR_LABELS_IT: Record<SocialAttributeKey, string> = {
  tough: 'Grinta',
  cool: 'Classe',
  beauty: 'Bellezza',
  cute: 'Grazia',
  clever: 'Acume',
};

const PHYSICAL_ATTR_KEY_SET = new Set<string>([
  'strength',
  'dexterity',
  'vitality',
  'special',
  'insight',
]);

const SOCIAL_ATTR_KEY_SET = new Set<string>([
  'tough',
  'cool',
  'beauty',
  'cute',
  'clever',
]);

function isPhysicalAttributeKey(key: string): key is PhysicalAttributeKey {
  return PHYSICAL_ATTR_KEY_SET.has(key);
}

function isSocialAttributeKey(key: string): key is SocialAttributeKey {
  return SOCIAL_ATTR_KEY_SET.has(key);
}

function hasActiveVitaminTarget(
  pokemon: PokemonInstance,
  target: import('../types').VitaminTarget,
): boolean {
  return Boolean(pokemon.activeVitamins?.some((v) => v.target === target));
}

export function getTotalVitaminsUsed(pokemon: PokemonInstance): number {
  const boosts = pokemon.vitaminBoosts ?? {};
  const attrSum =
    (boosts.strength ?? 0) +
    (boosts.dexterity ?? 0) +
    (boosts.vitality ?? 0) +
    (boosts.special ?? 0) +
    (boosts.insight ?? 0);
  const activeHpDoses =
    pokemon.activeVitamins?.filter((v) => v.target === 'hp').length ?? 0;
  const hpCount =
    activeHpDoses > 0
      ? activeHpDoses
      : Math.ceil(
          Math.max(
            0,
            typeof pokemon.vitaminHpBonus === 'number' &&
              Number.isFinite(pokemon.vitaminHpBonus)
              ? pokemon.vitaminHpBonus
              : 0,
          ) / VITAMIN_HP_BONUS_AMOUNT,
        );
  const defCount = pokemon.vitaminDefenseBonus ?? 0;
  const spDefCount = pokemon.vitaminSpDefenseBonus ?? 0;
  const activeWillDoses =
    pokemon.activeVitamins?.filter((v) => v.target === 'will').length ?? 0;
  const willCount =
    activeWillDoses > 0
      ? activeWillDoses
      : Math.ceil((pokemon.vitaminWillBonus ?? 0) / VITAMIN_WILL_BONUS_AMOUNT);
  return attrSum + hpCount + defCount + spDefCount + willCount;
}

/**
 * Applies a Vitamin (PS-Su, Proteina, Ferro, Calcio, Zinco, Carburante, PP-su)
 * or Caramella Rara to a Pokémon outside of combat per Corebook v3.0 [p. 128].
 * Vitamins last 30 days, allow all 7 distinct types (blocking only same-type stacking),
 * and do NOT consume Rank attribute points. Caramella Rara grants a permanent +1 to a
 * chosen physical attribute, breaks species/rank limits, and is limited to 1 per Pokémon.
 */
export function applyVitaminToPokemon(
  trainer: Trainer,
  pokemon: PokemonInstance,
  species: PokemonSpecies,
  item: ItemData,
  defenseMode: DefenseRuleMode,
  options: {
    consumeFromBag?: boolean;
    allowMasterOverride?: boolean;
    targetAttribute?: PhysicalAttributeKey | SocialAttributeKey;
  } = {},
): UseItemResult {
  const consume = options.consumeFromBag ?? true;
  const allowOverride = Boolean(options.allowMasterOverride);

  if (consume && getInventoryCount(trainer, item.id) <= 0) {
    return {
      ok: false,
      updatedTrainer: trainer,
      updatedPokemon: pokemon,
      messageIt: `Nessun ${item.nameIt} disponibile nello Zaino.`,
    };
  }

  // Corebook v3.0 p. 128: Caramella Rara — permanent +1 to any Physical or Social Attribute,
  // breaks limits; consuming another replaces the prior boost unless Master override stacks it.
  if (item.isRareCandy || item.id === 'caramella-rara') {
    const targetAttr = options.targetAttribute;
    if (
      !targetAttr ||
      (!isPhysicalAttributeKey(targetAttr) && !isSocialAttributeKey(targetAttr))
    ) {
      return {
        ok: false,
        updatedTrainer: trainer,
        updatedPokemon: pokemon,
        messageIt:
          'Seleziona l’Attributo o Tratto da potenziare con la Caramella Rara.',
      };
    }

    const usedCount = pokemon.rareCandyUsedCount ?? 0;
    const prevBoosts = pokemon.rareCandyBoosts ?? {};
    const hasPriorBoost =
      usedCount >= MAX_RARE_CANDY_PER_POKEMON ||
      Object.values(prevBoosts).some(
        (v) => typeof v === 'number' && Number.isFinite(v) && v > 0,
      );

    const prevDerived = calculateDerivedStats(pokemon, species, defenseMode);
    const nextAttributes: Record<PhysicalAttributeKey, number> = {
      ...pokemon.attributes,
    };
    const nextSocialAttributes: Record<SocialAttributeKey, number> = {
      ...pokemon.socialAttributes,
    };

    const isReplacing = !allowOverride && hasPriorBoost;
    let nextRareCandyBoosts: Partial<
      Record<PhysicalAttributeKey | SocialAttributeKey, number>
    >;
    let nextUsedCount: number;

    if (isReplacing) {
      for (const [k, rawAmt] of Object.entries(prevBoosts)) {
        const amt =
          typeof rawAmt === 'number' && Number.isFinite(rawAmt)
            ? Math.max(0, Math.floor(rawAmt))
            : 0;
        if (amt <= 0) continue;
        if (isPhysicalAttributeKey(k)) {
          nextAttributes[k] = Math.max(
            species.attributes[k].min,
            nextAttributes[k] - amt,
          );
        } else if (isSocialAttributeKey(k)) {
          nextSocialAttributes[k] = Math.max(1, nextSocialAttributes[k] - amt);
        }
      }
      nextRareCandyBoosts = { [targetAttr]: 1 };
      nextUsedCount = MAX_RARE_CANDY_PER_POKEMON;
    } else {
      nextRareCandyBoosts = {
        ...prevBoosts,
        [targetAttr]: (prevBoosts[targetAttr] ?? 0) + 1,
      };
      nextUsedCount = usedCount + 1;
    }

    let currentValue: number;
    let nextValue: number;
    let attrLabel: string;
    if (isPhysicalAttributeKey(targetAttr)) {
      currentValue = nextAttributes[targetAttr];
      nextValue = currentValue + 1;
      nextAttributes[targetAttr] = nextValue;
      attrLabel = PHYSICAL_ATTR_LABELS_IT[targetAttr];
    } else {
      currentValue = nextSocialAttributes[targetAttr];
      nextValue = currentValue + 1;
      nextSocialAttributes[targetAttr] = nextValue;
      attrLabel = SOCIAL_ATTR_LABELS_IT[targetAttr];
    }

    const updatedPokemon: PokemonInstance = {
      ...pokemon,
      attributes: nextAttributes,
      socialAttributes: nextSocialAttributes,
      rareCandyUsedCount: nextUsedCount,
      rareCandyBoosts: nextRareCandyBoosts,
    };
    const nextDerived = calculateDerivedStats(updatedPokemon, species, defenseMode);
    if (nextDerived.maxHp !== prevDerived.maxHp) {
      if (nextDerived.maxHp > prevDerived.maxHp && pokemon.currentHp > 0) {
        const hpDelta = nextDerived.maxHp - prevDerived.maxHp;
        updatedPokemon.currentHp = Math.min(
          nextDerived.maxHp,
          pokemon.currentHp + hpDelta,
        );
      } else if (nextDerived.maxHp < prevDerived.maxHp) {
        updatedPokemon.currentHp = Math.min(
          nextDerived.maxHp,
          pokemon.currentHp,
        );
      }
    }
    if (nextDerived.maxWill !== prevDerived.maxWill) {
      if (nextDerived.maxWill > prevDerived.maxWill) {
        const willDelta = nextDerived.maxWill - prevDerived.maxWill;
        updatedPokemon.currentWill = Math.min(
          nextDerived.maxWill,
          pokemon.currentWill + willDelta,
        );
      } else {
        updatedPokemon.currentWill = Math.max(
          0,
          Math.min(nextDerived.maxWill, pokemon.currentWill),
        );
      }
    }

    const updatedTrainer = consume ? adjustInventory(trainer, item.id, -1) : trainer;
    const overrideWarning =
      allowOverride && hasPriorBoost
        ? `Override Master: ${pokemon.nickname} ha superato il limite di ${MAX_RARE_CANDY_PER_POKEMON} Caramella Rara.`
        : undefined;
    const replaceNote = isReplacing
      ? ' (sostituito il bonus della Caramella Rara precedente)'
      : '';
    return {
      ok: true,
      updatedTrainer,
      updatedPokemon,
      ...(overrideWarning
        ? { warningCode: 'rare_candy_limit' as const, warningIt: overrideWarning }
        : {}),
      messageIt: `Usata ${item.nameIt} su ${pokemon.nickname}: ${attrLabel} ${currentValue} → ${nextValue} (permanente, supera i limiti di specie/Rango)${replaceNote}.`,
    };
  }

  const target = item.vitaminAttribute ?? item.heldEffect?.vitaminAttribute;
  if (!target) {
    return {
      ok: false,
      updatedTrainer: trainer,
      updatedPokemon: pokemon,
      messageIt: `${item.nameIt} non è una Vitamina valida.`,
    };
  }

  const appendTimer = (
    amount: number,
  ): NonNullable<PokemonInstance['activeVitamins']> => [
    ...(pokemon.activeVitamins ?? []),
    {
      itemId: item.id,
      target,
      amount,
      daysRemaining: VITAMIN_DURATION_DAYS,
    },
  ];

  // PS-Su: +2 Base HP for 30 days
  if (target === 'hp') {
    if (pokemon.currentHp <= 0) {
      return {
        ok: false,
        updatedTrainer: trainer,
        updatedPokemon: pokemon,
        messageIt: `${pokemon.nickname} è svenuto (0 PS): non può assumere ${item.nameIt} da KO.`,
      };
    }
    const alreadyActive =
      hasActiveVitaminTarget(pokemon, 'hp') || (pokemon.vitaminHpBonus ?? 0) > 0;
    if (!allowOverride && alreadyActive) {
      const warningIt = `${pokemon.nickname} ha già un effetto attivo di ${item.nameIt} (non cumulabile con la stessa Vitamina; Override Master disponibile).`;
      return {
        ok: false,
        updatedTrainer: trainer,
        updatedPokemon: pokemon,
        warningCode: 'vitamin_same_type_stack',
        warningIt,
        messageIt: warningIt,
      };
    }
    const prevDerived = calculateDerivedStats(pokemon, species, defenseMode);
    const nextBonus = (pokemon.vitaminHpBonus ?? 0) + VITAMIN_HP_BONUS_AMOUNT;
    const updatedPokemon: PokemonInstance = {
      ...pokemon,
      vitaminHpBonus: nextBonus,
      activeVitamins: appendTimer(VITAMIN_HP_BONUS_AMOUNT),
      currentHp: Math.min(
        prevDerived.maxHp + VITAMIN_HP_BONUS_AMOUNT,
        pokemon.currentHp + VITAMIN_HP_BONUS_AMOUNT,
      ),
    };
    const nextDerived = calculateDerivedStats(updatedPokemon, species, defenseMode);
    const updatedTrainer = consume ? adjustInventory(trainer, item.id, -1) : trainer;
    const overrideWarning = alreadyActive
      ? `Override Master: accumulato un secondo ${item.nameIt} su ${pokemon.nickname}.`
      : undefined;
    return {
      ok: true,
      updatedTrainer,
      updatedPokemon,
      ...(overrideWarning
        ? { warningCode: 'vitamin_same_type_stack' as const, warningIt: overrideWarning }
        : {}),
      messageIt: `Usato ${item.nameIt} su ${pokemon.nickname}: PS Base +${VITAMIN_HP_BONUS_AMOUNT} (PS Max ${nextDerived.maxHp}, durata ${VITAMIN_DURATION_DAYS} giorni).`,
    };
  }

  // Ferro: +1 Defense for 30 days (does NOT mutate Vitality)
  if (target === 'defense') {
    const alreadyActive =
      hasActiveVitaminTarget(pokemon, 'defense') ||
      (pokemon.vitaminDefenseBonus ?? 0) > 0;
    if (!allowOverride && alreadyActive) {
      const warningIt = `${pokemon.nickname} ha già un effetto attivo di ${item.nameIt} (Difesa +1 non cumulabile; Override Master disponibile).`;
      return {
        ok: false,
        updatedTrainer: trainer,
        updatedPokemon: pokemon,
        warningCode: 'vitamin_same_type_stack',
        warningIt,
        messageIt: warningIt,
      };
    }
    const updatedPokemon: PokemonInstance = {
      ...pokemon,
      vitaminDefenseBonus: (pokemon.vitaminDefenseBonus ?? 0) + 1,
      activeVitamins: appendTimer(1),
    };
    const nextDerived = calculateDerivedStats(updatedPokemon, species, defenseMode);
    const updatedTrainer = consume ? adjustInventory(trainer, item.id, -1) : trainer;
    const overrideWarning = alreadyActive
      ? `Override Master: accumulato un secondo ${item.nameIt} su ${pokemon.nickname}.`
      : undefined;
    return {
      ok: true,
      updatedTrainer,
      updatedPokemon,
      ...(overrideWarning
        ? { warningCode: 'vitamin_same_type_stack' as const, warningIt: overrideWarning }
        : {}),
      messageIt: `Usato ${item.nameIt} su ${pokemon.nickname}: Difesa +1 (${nextDerived.baseDefense}, durata ${VITAMIN_DURATION_DAYS} giorni).`,
    };
  }

  // Zinco: +1 Sp. Defense for 30 days (does NOT mutate Insight)
  if (target === 'spDefense') {
    const alreadyActive =
      hasActiveVitaminTarget(pokemon, 'spDefense') ||
      (pokemon.vitaminSpDefenseBonus ?? 0) > 0;
    if (!allowOverride && alreadyActive) {
      const warningIt = `${pokemon.nickname} ha già un effetto attivo di ${item.nameIt} (Difesa Speciale +1 non cumulabile; Override Master disponibile).`;
      return {
        ok: false,
        updatedTrainer: trainer,
        updatedPokemon: pokemon,
        warningCode: 'vitamin_same_type_stack',
        warningIt,
        messageIt: warningIt,
      };
    }
    const updatedPokemon: PokemonInstance = {
      ...pokemon,
      vitaminSpDefenseBonus: (pokemon.vitaminSpDefenseBonus ?? 0) + 1,
      activeVitamins: appendTimer(1),
    };
    const nextDerived = calculateDerivedStats(updatedPokemon, species, defenseMode);
    const updatedTrainer = consume ? adjustInventory(trainer, item.id, -1) : trainer;
    const overrideWarning = alreadyActive
      ? `Override Master: accumulato un secondo ${item.nameIt} su ${pokemon.nickname}.`
      : undefined;
    return {
      ok: true,
      updatedTrainer,
      updatedPokemon,
      ...(overrideWarning
        ? { warningCode: 'vitamin_same_type_stack' as const, warningIt: overrideWarning }
        : {}),
      messageIt: `Usato ${item.nameIt} su ${pokemon.nickname}: Difesa Speciale +1 (${nextDerived.baseSpDefense}, durata ${VITAMIN_DURATION_DAYS} giorni).`,
    };
  }

  // PP-su: +2 Will for 30 days (does NOT mutate Insight)
  if (target === 'will') {
    const alreadyActive =
      hasActiveVitaminTarget(pokemon, 'will') ||
      (pokemon.vitaminWillBonus ?? 0) > 0;
    if (!allowOverride && alreadyActive) {
      const warningIt = `${pokemon.nickname} ha già un effetto attivo di ${item.nameIt} (Volontà +2 non cumulabile; Override Master disponibile).`;
      return {
        ok: false,
        updatedTrainer: trainer,
        updatedPokemon: pokemon,
        warningCode: 'vitamin_same_type_stack',
        warningIt,
        messageIt: warningIt,
      };
    }
    const prevDerived = calculateDerivedStats(pokemon, species, defenseMode);
    const updatedPokemon: PokemonInstance = {
      ...pokemon,
      vitaminWillBonus: (pokemon.vitaminWillBonus ?? 0) + VITAMIN_WILL_BONUS_AMOUNT,
      activeVitamins: appendTimer(VITAMIN_WILL_BONUS_AMOUNT),
      currentWill: Math.min(
        prevDerived.maxWill + VITAMIN_WILL_BONUS_AMOUNT,
        pokemon.currentWill + VITAMIN_WILL_BONUS_AMOUNT,
      ),
    };
    const nextDerived = calculateDerivedStats(updatedPokemon, species, defenseMode);
    const updatedTrainer = consume ? adjustInventory(trainer, item.id, -1) : trainer;
    const overrideWarning = alreadyActive
      ? `Override Master: accumulato un secondo ${item.nameIt} su ${pokemon.nickname}.`
      : undefined;
    return {
      ok: true,
      updatedTrainer,
      updatedPokemon,
      ...(overrideWarning
        ? { warningCode: 'vitamin_same_type_stack' as const, warningIt: overrideWarning }
        : {}),
      messageIt: `Usato ${item.nameIt} su ${pokemon.nickname}: Volontà +${VITAMIN_WILL_BONUS_AMOUNT} (PV Max ${nextDerived.maxWill}, durata ${VITAMIN_DURATION_DAYS} giorni).`,
    };
  }

  // Physical Attribute Vitamins (Proteina, Calcio, Carburante, or legacy vitality/insight)
  const currentBoost = pokemon.vitaminBoosts?.[target] ?? 0;
  const alreadyActive =
    hasActiveVitaminTarget(pokemon, target) ||
    currentBoost >= MAX_VITAMIN_BOOST_PER_ATTRIBUTE;
  if (!allowOverride && alreadyActive) {
    const warningIt = `${pokemon.nickname} ha già assunto ${item.nameIt} (${currentBoost}/${MAX_VITAMIN_BOOST_PER_ATTRIBUTE} per ${PHYSICAL_ATTR_LABELS_IT[target]}; Override Master disponibile).`;
    return {
      ok: false,
      updatedTrainer: trainer,
      updatedPokemon: pokemon,
      warningCode: 'vitamin_same_type_stack',
      warningIt,
      messageIt: warningIt,
    };
  }

  const effectiveMax = getEffectiveAttributeMax(
    species,
    pokemon.rank,
    target,
    pokemon,
  );
  const currentValue = pokemon.attributes[target];
  const atCap = currentValue >= effectiveMax;
  if (!allowOverride && atCap) {
    const warningIt = `${PHYSICAL_ATTR_LABELS_IT[target]} di ${pokemon.nickname} è già al limite massimo effettivo (${currentValue}/${effectiveMax}; Override Master disponibile).`;
    return {
      ok: false,
      updatedTrainer: trainer,
      updatedPokemon: pokemon,
      warningCode: 'vitamin_attribute_cap',
      warningIt,
      messageIt: warningIt,
    };
  }

  const nextValue = currentValue + 1;
  const nextBoosts = {
    ...(pokemon.vitaminBoosts ?? {}),
    [target]: currentBoost + 1,
  };
  const updatedPokemon: PokemonInstance = {
    ...pokemon,
    attributes: {
      ...pokemon.attributes,
      [target]: nextValue,
    },
    vitaminBoosts: nextBoosts,
    activeVitamins: appendTimer(1),
  };
  const updatedTrainer = consume ? adjustInventory(trainer, item.id, -1) : trainer;
  const overrideCode: ItemRuleWarningCode | undefined = alreadyActive
    ? 'vitamin_same_type_stack'
    : atCap
      ? 'vitamin_attribute_cap'
      : undefined;
  const overrideWarning = alreadyActive
    ? `Override Master: accumulato un secondo ${item.nameIt} su ${pokemon.nickname}.`
    : atCap
      ? `Override Master: ${PHYSICAL_ATTR_LABELS_IT[target]} portato oltre il limite effettivo (${effectiveMax}).`
      : undefined;
  return {
    ok: true,
    updatedTrainer,
    updatedPokemon,
    ...(overrideCode && overrideWarning
      ? { warningCode: overrideCode, warningIt: overrideWarning }
      : {}),
    messageIt: `Usato ${item.nameIt} su ${pokemon.nickname}: ${PHYSICAL_ATTR_LABELS_IT[target]} ${currentValue} → ${nextValue} (durata ${VITAMIN_DURATION_DAYS} giorni, isolato dal Rango).`,
  };
}

export function applyItemToPokemon(
  trainer: Trainer,
  pokemon: PokemonInstance,
  species: PokemonSpecies,
  item: ItemData,
  defenseMode: DefenseRuleMode,
  options: {
    inBattle?: boolean;
    consumeFromBag?: boolean;
    allowMasterOverride?: boolean;
    targetAttribute?: PhysicalAttributeKey | SocialAttributeKey;
    hpHealedThisRound?: number;
  } = {},
): UseItemResult {
  const consume = options.consumeFromBag ?? true;
  const allowOverride = Boolean(options.allowMasterOverride);
  const bottleCapacity = MULTI_DOSE_POTION_UNITS[item.id] ?? 0;
  const isMultiDosePotion = bottleCapacity > 0;
  const openUnits = getOpenPotionUnits(trainer, item.id);
  if (consume && !hasUsableItemStock(trainer, item.id)) {
    return {
      ok: false,
      updatedTrainer: trainer,
      updatedPokemon: pokemon,
      messageIt: `Nessun ${item.nameIt} disponibile nello Zaino.`,
    };
  }
  if (options.inBattle && item.inBattleUsable === false) {
    return {
      ok: false,
      updatedTrainer: trainer,
      updatedPokemon: pokemon,
      messageIt: `${item.nameIt} non ha effetto immediato durante la lotta.`,
    };
  }
  if (
    item.category === 'vitamin' ||
    item.vitaminAttribute ||
    item.isRareCandy ||
    item.id === 'caramella-rara'
  ) {
    return applyVitaminToPokemon(trainer, pokemon, species, item, defenseMode, {
      consumeFromBag: consume,
      allowMasterOverride: allowOverride,
      targetAttribute: options.targetAttribute,
    });
  }

  const derived = calculateDerivedStats(pokemon, species, defenseMode);
  const isFainted = pokemon.currentHp <= 0;
  const isDrinkItem = item.category === 'drink';
  const isHealingItem = Boolean(
    item.healFull ||
      (item.healHp && item.healHp > 0) ||
      (item.curesLethal && item.curesLethal > 0),
  );
  const isHealLockItem = NEXT_DAY_HEAL_LOCK_IDS.has(item.id);
  const isBattleCapExempt =
    BATTLE_HEAL_CAP_EXEMPT_IDS.has(item.id) ||
    BATTLE_HEAL_CAP_EXEMPT_LEGACY_ALIASES.has(item.id) ||
    Boolean(item.revive);

  let warningCode: ItemRuleWarningCode | undefined;
  let warningIt: string | undefined;

  // Corebook v3.0 p. 122: Next-day heal lock after Pozione Max / Ricarica Totale (includes Revitalizzante / Revitalizzante Max)
  if (pokemon.healLockedUntilNextDay && (isHealingItem || item.revive)) {
    const lockMsg = `${pokemon.nickname} ha già usato Pozione Max o Ricarica Totale oggi e non può ricevere altre cure fino al giorno successivo (Override Master disponibile).`;
    if (!allowOverride) {
      return {
        ok: false,
        updatedTrainer: trainer,
        updatedPokemon: pokemon,
        warningCode: 'next_day_heal_lock',
        warningIt: lockMsg,
        messageIt: lockMsg,
      };
    }
    warningCode = 'next_day_heal_lock';
    warningIt = `Override Master: ignorato il blocco cure fino al giorno successivo su ${pokemon.nickname}.`;
  }

  if (isFainted && !item.revive && isDrinkItem) {
    const drinkFaintedMsg = `${item.nameIt} è una bevanda energetica e non può stabilizzare un Pokémon svenuto (0 PS; Corebook 3.0 p. 125 — Override Master disponibile).`;
    if (!allowOverride) {
      return {
        ok: false,
        updatedTrainer: trainer,
        updatedPokemon: pokemon,
        warningCode: 'drink_cannot_cure_lethal',
        warningIt: drinkFaintedMsg,
        messageIt: drinkFaintedMsg,
      };
    }
    warningCode = 'drink_cannot_cure_lethal';
    warningIt = `Override Master: ${item.nameIt} usata per stabilizzare ${pokemon.nickname} svenuto senza curare Danni Letali.`;
  }
  if (isFainted && !item.revive && !isHealingItem) {
    return {
      ok: false,
      updatedTrainer: trainer,
      updatedPokemon: pokemon,
      messageIt: `${pokemon.nickname} è svenuto (0 PS): serve un Revitalizzante.`,
    };
  }
  if (!isFainted && item.revive) {
    return {
      ok: false,
      updatedTrainer: trainer,
      updatedPokemon: pokemon,
      messageIt: `${pokemon.nickname} non è svenuto.`,
    };
  }

  // Corebook v3.0 p. 67, 122: 3 PS/Round battle healing cap for standard items
  const alreadyHealedThisRound = Math.max(
    0,
    options.hpHealedThisRound ?? pokemon.battleHpHealedThisRound ?? 0,
  );
  let effectiveHealUnits =
    isMultiDosePotion && openUnits > 0
      ? openUnits
      : (item.healHp ?? 0);
  let nextBattleHpHealedThisRound = pokemon.battleHpHealedThisRound;

  if (
    options.inBattle &&
    !isBattleCapExempt &&
    !item.healFull &&
    effectiveHealUnits > 0
  ) {
    const remainingRoundCap = Math.max(
      0,
      MAX_BATTLE_HEAL_PER_ROUND - alreadyHealedThisRound,
    );
    if (remainingRoundCap <= 0) {
      const capMsg = `${pokemon.nickname} ha già raggiunto il limite di cura in lotta (${MAX_BATTLE_HEAL_PER_ROUND} PS/Round; Override Master disponibile).`;
      if (!allowOverride) {
        return {
          ok: false,
          updatedTrainer: trainer,
          updatedPokemon: pokemon,
          warningCode: 'battle_heal_round_cap',
          warningIt: capMsg,
          messageIt: capMsg,
        };
      }
      warningCode = 'battle_heal_round_cap';
      warningIt = `Override Master: superato il limite di ${MAX_BATTLE_HEAL_PER_ROUND} PS/Round in lotta su ${pokemon.nickname}.`;
    } else if (effectiveHealUnits > remainingRoundCap) {
      if (!allowOverride) {
        effectiveHealUnits = remainingRoundCap;
        warningCode = 'battle_heal_round_cap';
        warningIt = `Limite cura in lotta (${MAX_BATTLE_HEAL_PER_ROUND} PS/Round): ${item.nameIt} ridotta a ${remainingRoundCap} unità in questo Round (Override Master disponibile).`;
      } else {
        warningCode = 'battle_heal_round_cap';
        warningIt = `Override Master: ${item.nameIt} applicata senza il limite di ${MAX_BATTLE_HEAL_PER_ROUND} PS/Round.`;
      }
    }
  }

  let nextHp = pokemon.currentHp;
  let nextStatuses = [...pokemon.statuses];
  let nextHappiness = pokemon.happiness;
  let nextLethalDamage = pokemon.lethalDamage ?? 0;
  let nextLethalDamageStabilized = pokemon.lethalDamageStabilized;
  let nextCanGigamax = pokemon.canGigamax;
  let nextTrainingFoodBonusDice = pokemon.trainingFoodBonusDice;
  let nextGourmetMealsStreak = pokemon.gourmetMealsStreak;
  let nextGourmetFedToday = pokemon.gourmetFedToday;
  let unitsSpentThisUse = 0;
  const effects: string[] = [];

  if (item.grantsGigamax || item.id === 'funghi-dynamax') {
    nextCanGigamax = !pokemon.canGigamax;
    effects.push(
      nextCanGigamax
        ? 'Fattore Gigamax attivato'
        : 'Fattore Gigamax disattivato',
    );
  }

  // Corebook v3.0 p. 67, 77, 122: Fainted stabilization (non-revive potion at 0 PS)
  if (isFainted && !item.revive) {
    nextHp = 0;
    if (item.curesLethal && item.curesLethal > 0 && nextLethalDamage > 0) {
      const beforeLethal = nextLethalDamage;
      nextLethalDamage = Math.max(0, nextLethalDamage - item.curesLethal);
      const curedLethal = beforeLethal - nextLethalDamage;
      if (curedLethal > 0) {
        effects.push(
          `−${curedLethal} ${curedLethal === 1 ? 'Danno Letale' : 'Danni Letali'}`,
        );
      }
    } else if (item.healFull && nextLethalDamage > 0) {
      const curedLethal = nextLethalDamage;
      nextLethalDamage = 0;
      effects.push(
        `−${curedLethal} ${curedLethal === 1 ? 'Danno Letale' : 'Danni Letali'}`,
      );
    } else if (!isDrinkItem && effectiveHealUnits > 0 && nextLethalDamage > 0) {
      const maxCured = Math.floor(effectiveHealUnits / POTION_UNITS_PER_LETHAL_DAMAGE);
      const curedLethal = Math.min(nextLethalDamage, maxCured);
      if (curedLethal > 0) {
        nextLethalDamage -= curedLethal;
        unitsSpentThisUse += curedLethal * POTION_UNITS_PER_LETHAL_DAMAGE;
        effects.push(
          `−${curedLethal} ${curedLethal === 1 ? 'Danno Letale' : 'Danni Letali'}`,
        );
      }
    }
    nextLethalDamageStabilized = nextLethalDamage > 0;
    effects.push('ferite stabilizzate (resta svenuto a 0 PS)');
  } else {
    if (item.healFull) {
      if (nextHp < derived.maxHp) {
        nextHp = derived.maxHp;
        effects.push(`PS al massimo (${derived.maxHp})`);
      } else {
        nextHp = Math.max(nextHp, derived.maxHp);
      }
      if (nextLethalDamage > 0 && !item.curesLethal) {
        const curedLethal = nextLethalDamage;
        nextLethalDamage = 0;
        effects.push(
          `−${curedLethal} ${curedLethal === 1 ? 'Danno Letale' : 'Danni Letali'}`,
        );
      }
    } else if (effectiveHealUnits > 0) {
      let remainingUnits = effectiveHealUnits;

      // Corebook v3.0 p. 77, 122, 125: 2 potion units cure 1 Lethal Damage (drinks excluded)
      if (
        !isDrinkItem &&
        !item.curesLethal &&
        nextLethalDamage > 0 &&
        remainingUnits >= POTION_UNITS_PER_LETHAL_DAMAGE
      ) {
        const maxCured = Math.floor(remainingUnits / POTION_UNITS_PER_LETHAL_DAMAGE);
        const curedLethal = Math.min(nextLethalDamage, maxCured);
        if (curedLethal > 0) {
          nextLethalDamage -= curedLethal;
          const lethalUnits = curedLethal * POTION_UNITS_PER_LETHAL_DAMAGE;
          remainingUnits -= lethalUnits;
          unitsSpentThisUse += lethalUnits;
          effects.push(
            `−${curedLethal} ${curedLethal === 1 ? 'Danno Letale' : 'Danni Letali'}`,
          );
        }
      }

      if (remainingUnits > 0 && nextHp < derived.maxHp) {
        const before = nextHp;
        nextHp = Math.min(derived.maxHp, nextHp + remainingUnits);
        const healed = nextHp - before;
        if (healed > 0) {
          unitsSpentThisUse += healed;
          effects.push(`+${healed} PS (${nextHp}/${derived.maxHp})`);
        }
      }
    }

    if (item.curesLethal && item.curesLethal > 0 && nextLethalDamage > 0) {
      const beforeLethal = nextLethalDamage;
      nextLethalDamage = Math.max(0, nextLethalDamage - item.curesLethal);
      const curedLethal = beforeLethal - nextLethalDamage;
      if (curedLethal > 0) {
        effects.push(
          `−${curedLethal} ${curedLethal === 1 ? 'Danno Letale' : 'Danni Letali'}`,
        );
      }
    }

    if (item.revive) {
      nextLethalDamageStabilized = nextLethalDamage > 0;
      if (nextLethalDamage > 0) {
        effects.push('ferite stabilizzate');
      }
    } else if (nextLethalDamage === 0 && nextLethalDamageStabilized) {
      nextLethalDamageStabilized = false;
    }
  }

  if (item.curesStatuses === 'all' && nextStatuses.length > 0) {
    nextStatuses = [];
    effects.push('tutti gli stati curati');
  } else if (Array.isArray(item.curesStatuses)) {
    const cured: string[] = [];
    nextStatuses = nextStatuses.filter((st) => {
      if (item.curesStatuses && Array.isArray(item.curesStatuses) && item.curesStatuses.includes(st.id)) {
        cured.push(STATUS_LABELS_IT[st.id]);
        return false;
      }
      return true;
    });
    if (cured.length > 0) {
      effects.push(`curato ${cured.join(', ')}`);
    }
  }

  // Corebook v3.0 p. 127: Tiered Pokémon food items
  const foodTier = getFoodTier(item);
  if (foodTier === 'dry') {
    effects.push('sfamato (Cibo Essiccato, 0 Felicità istantanea)');
  } else if (foodTier === 'high-performance') {
    const currentBonus = pokemon.trainingFoodBonusDice ?? 0;
    if (currentBonus >= HIGH_PERFORMANCE_TRAINING_BONUS_DICE && !allowOverride) {
      const msg = `${pokemon.nickname} ha già un bonus Cibo High-Performance (+${currentBonus} dadi) pronto per il prossimo Allenamento (Override Master disponibile).`;
      return {
        ok: false,
        updatedTrainer: trainer,
        updatedPokemon: pokemon,
        warningCode: 'training_food_already_active',
        warningIt: msg,
        messageIt: msg,
      };
    }
    if (currentBonus >= HIGH_PERFORMANCE_TRAINING_BONUS_DICE && allowOverride) {
      warningCode = 'training_food_already_active';
      warningIt = `Override Master: somministrato un altro ${item.nameIt} a ${pokemon.nickname}.`;
    }
    nextTrainingFoodBonusDice = Math.max(
      currentBonus,
      HIGH_PERFORMANCE_TRAINING_BONUS_DICE,
    );
    effects.push(
      `+${HIGH_PERFORMANCE_TRAINING_BONUS_DICE} dadi al prossimo Allenamento (Cibo High-Performance)`,
    );
  } else if (foodTier === 'gourmet') {
    if (pokemon.gourmetFedToday && !allowOverride) {
      const msg = `${pokemon.nickname} ha già mangiato Cibo Gourmet oggi: serve alimentazione regolare nei giorni successivi per aumentare la Felicità (Corebook 3.0 p. 127 — Override Master disponibile).`;
      return {
        ok: false,
        updatedTrainer: trainer,
        updatedPokemon: pokemon,
        warningCode: 'gourmet_already_fed_today',
        warningIt: msg,
        messageIt: msg,
      };
    }
    if (pokemon.gourmetFedToday && allowOverride) {
      warningCode = 'gourmet_already_fed_today';
      warningIt = `Override Master: somministrato un secondo ${item.nameIt} nello stesso giorno a ${pokemon.nickname}.`;
    }
    nextGourmetFedToday = true;
    const incrementedStreak = (pokemon.gourmetMealsStreak ?? 0) + 1;
    if (incrementedStreak >= GOURMET_MEALS_FOR_HAPPINESS) {
      nextGourmetMealsStreak = undefined;
      const before = nextHappiness;
      nextHappiness = Math.min(5, Math.max(0, nextHappiness + 1));
      if (nextHappiness !== before) {
        effects.push(
          `pasto Gourmet regolare (${GOURMET_MEALS_FOR_HAPPINESS}/${GOURMET_MEALS_FOR_HAPPINESS}) → Felicità ${before} → ${nextHappiness}`,
        );
      } else {
        effects.push(
          `pasto Gourmet regolare (${GOURMET_MEALS_FOR_HAPPINESS}/${GOURMET_MEALS_FOR_HAPPINESS}, Felicità già al massimo)`,
        );
      }
    } else {
      nextGourmetMealsStreak = incrementedStreak;
      effects.push(
        `pasto Gourmet gustato (${incrementedStreak}/${GOURMET_MEALS_FOR_HAPPINESS} pasti regolari per +1 Felicità)`,
      );
    }
  }

  if (item.happinessDelta && item.happinessDelta !== 0) {
    const before = nextHappiness;
    nextHappiness = Math.min(5, Math.max(0, nextHappiness + item.happinessDelta));
    if (nextHappiness !== before) {
      effects.push(`Felicità ${before} → ${nextHappiness}`);
    }
  }

  if (effects.length === 0) {
    if (isDrinkItem && nextLethalDamage > 0) {
      const drinkLethalMsg = `${item.nameIt} è una bevanda energetica e non cura i Danni Letali (Corebook 3.0 p. 125).`;
      return {
        ok: false,
        updatedTrainer: trainer,
        updatedPokemon: pokemon,
        warningCode: 'drink_cannot_cure_lethal',
        warningIt: drinkLethalMsg,
        messageIt: drinkLethalMsg,
      };
    }
    return {
      ok: false,
      updatedTrainer: trainer,
      updatedPokemon: pokemon,
      messageIt: `${item.nameIt} non avrebbe alcun effetto su ${pokemon.nickname}.`,
    };
  }

  if (options.inBattle && !isBattleCapExempt && unitsSpentThisUse > 0) {
    nextBattleHpHealedThisRound = alreadyHealedThisRound + unitsSpentThisUse;
  }

  const nextHealLockedUntilNextDay = isHealLockItem
    ? true
    : pokemon.healLockedUntilNextDay;

  if (isHealLockItem) {
    effects.push('nessuna altra cura fino al giorno successivo');
  }

  let updatedTrainer = trainer;
  if (consume) {
    if (isMultiDosePotion) {
      const spentUnits = Math.max(1, unitsSpentThisUse);
      const openingNewBottle = openUnits <= 0;
      const startingUnits = openingNewBottle ? bottleCapacity : openUnits;
      const remainingUnitsAfterUse = Math.max(0, startingUnits - spentUnits);
      const baseTrainer = openingNewBottle
        ? adjustInventory(trainer, item.id, -1)
        : trainer;
      const nextOpenMap: Record<string, number> = {
        ...(baseTrainer.openPotionUnits ?? {}),
      };
      if (remainingUnitsAfterUse > 0) {
        nextOpenMap[item.id] = remainingUnitsAfterUse;
        effects.push(
          `rimangono ${remainingUnitsAfterUse}/${bottleCapacity} unità nella boccetta aperta`,
        );
      } else {
        delete nextOpenMap[item.id];
      }
      updatedTrainer = { ...baseTrainer };
      if (Object.keys(nextOpenMap).length > 0) {
        updatedTrainer.openPotionUnits = nextOpenMap;
      } else {
        delete updatedTrainer.openPotionUnits;
      }
    } else {
      updatedTrainer = adjustInventory(trainer, item.id, -1);
    }
  }
  const updatedPokemon: PokemonInstance = {
    ...pokemon,
    currentHp: nextHp,
    statuses: nextStatuses,
    happiness: nextHappiness,
    ...(nextCanGigamax !== undefined ? { canGigamax: nextCanGigamax } : {}),
    ...(pokemon.lethalDamage !== undefined || nextLethalDamage > 0
      ? { lethalDamage: nextLethalDamage }
      : {}),
    ...(nextLethalDamageStabilized !== undefined
      ? { lethalDamageStabilized: nextLethalDamageStabilized }
      : {}),
    ...(nextHealLockedUntilNextDay !== undefined
      ? { healLockedUntilNextDay: nextHealLockedUntilNextDay }
      : {}),
    ...(nextBattleHpHealedThisRound !== undefined
      ? { battleHpHealedThisRound: nextBattleHpHealedThisRound }
      : {}),
    ...(nextTrainingFoodBonusDice !== undefined
      ? { trainingFoodBonusDice: nextTrainingFoodBonusDice }
      : {}),
    ...(nextGourmetFedToday !== undefined
      ? { gourmetFedToday: nextGourmetFedToday }
      : {}),
  };
  if (nextGourmetMealsStreak !== undefined) {
    updatedPokemon.gourmetMealsStreak = nextGourmetMealsStreak;
  } else {
    delete updatedPokemon.gourmetMealsStreak;
  }

  return {
    ok: true,
    updatedTrainer,
    updatedPokemon,
    ...(warningCode && warningIt ? { warningCode, warningIt } : {}),
    messageIt: `Usato ${item.nameIt} su ${pokemon.nickname}: ${effects.join(' • ')}.`,
  };
}

export interface FreeExpensePreset {
  id: string;
  labelIt: string;
  defaultCost: number;
}

export const FREE_EXPENSE_PRESETS: readonly FreeExpensePreset[] = [
  { id: 'inn', labelIt: 'Locanda / Alloggio', defaultCost: 300 },
  { id: 'ferry', labelIt: 'Traghetto / Biglietto', defaultCost: 200 },
  { id: 'care', labelIt: 'Cura / Servizi', defaultCost: 150 },
  { id: 'supplies', labelIt: 'Rifornimenti / Pasto', defaultCost: 100 },
];

/**
 * Deducts a free-form Pokédollar expense (inn, ferry, supplies, service) from a Trainer.
 */
export function spendFreeMoney(
  trainer: Trainer,
  amount: number,
  reasonIt?: string,
): TradeResult {
  const cost = Number.isFinite(amount) ? Math.floor(amount) : NaN;
  if (!Number.isFinite(cost) || cost <= 0) {
    return {
      ok: false,
      updatedTrainer: trainer,
      totalPrice: 0,
      messageIt: 'Inserisci un importo valido maggiore di ₽0.',
    };
  }
  const currentMoney = Number.isFinite(trainer.money) ? trainer.money : 0;
  if (currentMoney < cost) {
    return {
      ok: false,
      updatedTrainer: trainer,
      totalPrice: cost,
      messageIt: `Pokédollari insufficienti: servono ₽${cost} (hai ₽${currentMoney}).`,
    };
  }
  const cleanReason = reasonIt?.trim() || 'Spesa / Servizio';
  return {
    ok: true,
    updatedTrainer: {
      ...trainer,
      money: currentMoney - cost,
    },
    totalPrice: cost,
    messageIt: `Pagato ₽${cost} per ${cleanReason}.`,
  };
}

export interface GroupRewardPayload {
  /** Positive for reward (+₽), negative for group expense/fee (−₽). */
  moneyDelta?: number;
  /** Training Points (+PA) granted to each active Pokémon in team. */
  tpDelta?: number;
  /** Item ID from items.json to grant/adjust. */
  itemId?: string;
  /** Quantity N of itemId to grant (or negative to deduct). */
  itemQty?: number;
}

/**
 * Pure helper applying a batch reward/expense (₽, +PA to active team, N× item)
 * to a Trainer and their active Pokémon team.
 */
export function applyRewardToTrainerAndTeam(
  trainerInput: Trainer,
  team: PokemonInstance[],
  reward: GroupRewardPayload,
): {
  updatedTrainer: Trainer;
  updatedTeam: PokemonInstance[];
  actualMoneyDelta: number;
  tpDeltaApplied: number;
  itemQtyApplied: number;
} {
  let updatedTrainer: Trainer = { ...trainerInput };
  const rawMoneyDelta =
    typeof reward.moneyDelta === 'number' && Number.isFinite(reward.moneyDelta)
      ? Math.trunc(reward.moneyDelta)
      : 0;
  const beforeMoney =
    typeof updatedTrainer.money === 'number' && Number.isFinite(updatedTrainer.money)
      ? Math.max(0, updatedTrainer.money)
      : 0;
  const nextMoney = Math.max(0, beforeMoney + rawMoneyDelta);
  updatedTrainer = { ...updatedTrainer, money: nextMoney };

  let itemQtyApplied = 0;
  const rawItemQty =
    typeof reward.itemQty === 'number' && Number.isFinite(reward.itemQty)
      ? Math.trunc(reward.itemQty)
      : 0;
  if (reward.itemId && rawItemQty !== 0) {
    const beforeQty = getInventoryCount(updatedTrainer, reward.itemId);
    updatedTrainer = adjustInventory(updatedTrainer, reward.itemId, rawItemQty);
    const afterQty = getInventoryCount(updatedTrainer, reward.itemId);
    itemQtyApplied = afterQty - beforeQty;
  }

  const tpDeltaApplied =
    typeof reward.tpDelta === 'number' && Number.isFinite(reward.tpDelta)
      ? Math.trunc(reward.tpDelta)
      : 0;
  const updatedTeam =
    tpDeltaApplied !== 0
      ? team.map((p) => {
          const currentTp = Number.isFinite(p.trainingPoints) ? p.trainingPoints : 0;
          return {
            ...p,
            trainingPoints: Math.max(0, currentTp + tpDeltaApplied),
          };
        })
      : team;

  return {
    updatedTrainer,
    updatedTeam,
    actualMoneyDelta: nextMoney - beforeMoney,
    tpDeltaApplied,
    itemQtyApplied,
  };
}

export {
  CHOICE_ITEM_IDS,
  CHOICE_ITEM_LEGACY_ALIASES,
  HELD_ITEM_EFFECTS,
  getHeldItemBattleMetadata,
  getHeldItemEffect,
  getHeldItemWarnings,
  getWeatherRockBonusRounds,
  isAirBalloonActive,
  isEquippableHeldItem,
  syncPokemonHeldItem,
  tryTriggerHeldBerry,
  tryTriggerMentalHerb,
  tryTriggerWhiteHerb,
  type HeldBerryTriggerResult,
  type HeldItemBattleMetadata,
  type MentalHerbTriggerResult,
  type SyncHeldItemOptions,
  type SyncHeldItemResult,
  type WhiteHerbTriggerResult,
} from './heldItems';

