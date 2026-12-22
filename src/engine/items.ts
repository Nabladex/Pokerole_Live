import { STATUS_LABELS_IT } from './combat';
import { RANK_CONFIGS, calculateDerivedStats } from './ranks';
import type {
  DefenseRuleMode,
  ItemCategory,
  ItemData,
  PhysicalAttributeKey,
  PokemonInstance,
  PokemonSpecies,
  Trainer,
} from '../types';

export const DEFAULT_TRAINER_INVENTORY: Record<string, number> = {
  'poke-ball': 5,
  pozione: 2,
  antidoto: 1,
  antiparalisi: 1,
  'cibo-pokemon': 2,
};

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
}

export function buyItem(
  trainer: Trainer,
  item: ItemData,
  quantity = 1,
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
  if (item.price === null || !Number.isFinite(item.price) || item.price < 0) {
    return {
      ok: false,
      updatedTrainer: trainer,
      totalPrice: 0,
      messageIt: `${item.nameIt} non è in vendita nei Pokémarket.`,
    };
  }
  const currentMoney = Number.isFinite(trainer.money) ? trainer.money : 0;
  const totalPrice = item.price * qty;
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

export interface UseItemResult {
  ok: boolean;
  updatedTrainer: Trainer;
  updatedPokemon: PokemonInstance;
  messageIt: string;
}

export const MAX_VITAMIN_BOOST_PER_ATTRIBUTE = 1;
export const MAX_VITAMIN_HP_BONUS = 1;
export const MAX_TOTAL_VITAMINS_PER_POKEMON = 5;

const PHYSICAL_ATTR_LABELS_IT: Record<PhysicalAttributeKey, string> = {
  strength: 'Forza',
  dexterity: 'Destrezza',
  vitality: 'Vitalità',
  special: 'Speciale',
  insight: 'Percezione',
};

export function getTotalVitaminsUsed(pokemon: PokemonInstance): number {
  const boosts = pokemon.vitaminBoosts ?? {};
  const attrSum =
    (boosts.strength ?? 0) +
    (boosts.dexterity ?? 0) +
    (boosts.vitality ?? 0) +
    (boosts.special ?? 0) +
    (boosts.insight ?? 0);
  return attrSum + (pokemon.vitaminHpBonus ?? 0);
}

/**
 * Applies a Vitamin (PS-Su, Proteina, Ferro, Calcio, Zinco, Carburante) to a Pokémon
 * outside of combat. Vitamin boosts are tracked separately in `vitaminBoosts` /
 * `vitaminHpBonus` so they do NOT consume Rank attribute points.
 */
export function applyVitaminToPokemon(
  trainer: Trainer,
  pokemon: PokemonInstance,
  species: PokemonSpecies,
  item: ItemData,
  defenseMode: DefenseRuleMode,
  options: { consumeFromBag?: boolean; allowMasterOverride?: boolean } = {},
): UseItemResult {
  const consume = options.consumeFromBag ?? true;
  const allowOverride = Boolean(options.allowMasterOverride);
  const target = item.vitaminAttribute ?? item.heldEffect?.vitaminAttribute;

  if (!target) {
    return {
      ok: false,
      updatedTrainer: trainer,
      updatedPokemon: pokemon,
      messageIt: `${item.nameIt} non è una Vitamina valida.`,
    };
  }
  if (consume && getInventoryCount(trainer, item.id) <= 0) {
    return {
      ok: false,
      updatedTrainer: trainer,
      updatedPokemon: pokemon,
      messageIt: `Nessun ${item.nameIt} disponibile nello Zaino.`,
    };
  }

  const totalUsed = getTotalVitaminsUsed(pokemon);
  if (!allowOverride && totalUsed >= MAX_TOTAL_VITAMINS_PER_POKEMON) {
    return {
      ok: false,
      updatedTrainer: trainer,
      updatedPokemon: pokemon,
      messageIt: `${pokemon.nickname} ha già raggiunto il limite massimo di Vitamine (${totalUsed}/${MAX_TOTAL_VITAMINS_PER_POKEMON}). Il Master può forzare un’eccezione.`,
    };
  }

  if (target === 'hp') {
    if (pokemon.currentHp <= 0) {
      return {
        ok: false,
        updatedTrainer: trainer,
        updatedPokemon: pokemon,
        messageIt: `${pokemon.nickname} è svenuto (0 PS): non può assumere ${item.nameIt} da KO.`,
      };
    }
    const currentBonus = pokemon.vitaminHpBonus ?? 0;
    if (!allowOverride && currentBonus >= MAX_VITAMIN_HP_BONUS) {
      return {
        ok: false,
        updatedTrainer: trainer,
        updatedPokemon: pokemon,
        messageIt: `${pokemon.nickname} ha già assunto il limite di PS-Su (${currentBonus}/${MAX_VITAMIN_HP_BONUS}).`,
      };
    }
    const nextBonus = currentBonus + 1;
    const prevDerived = calculateDerivedStats(pokemon, species, defenseMode);
    const updatedPokemon: PokemonInstance = {
      ...pokemon,
      vitaminHpBonus: nextBonus,
      currentHp: Math.min(prevDerived.maxHp + 1, pokemon.currentHp + 1),
    };
    const nextDerived = calculateDerivedStats(updatedPokemon, species, defenseMode);
    const updatedTrainer = consume ? adjustInventory(trainer, item.id, -1) : trainer;
    return {
      ok: true,
      updatedTrainer,
      updatedPokemon,
      messageIt: `Usato ${item.nameIt} su ${pokemon.nickname}: PS Max +1 (${nextDerived.maxHp}).`,
    };
  }

  const currentBoost = pokemon.vitaminBoosts?.[target] ?? 0;
  if (!allowOverride && currentBoost >= MAX_VITAMIN_BOOST_PER_ATTRIBUTE) {
    return {
      ok: false,
      updatedTrainer: trainer,
      updatedPokemon: pokemon,
      messageIt: `${pokemon.nickname} ha già assunto ${item.nameIt} (${currentBoost}/${MAX_VITAMIN_BOOST_PER_ATTRIBUTE} per ${PHYSICAL_ATTR_LABELS_IT[target]}).`,
    };
  }

  const effectiveMax =
    species.attributes[target].max + RANK_CONFIGS[pokemon.rank].attributeLimitBonus;
  const currentValue = pokemon.attributes[target];
  if (!allowOverride && currentValue >= effectiveMax) {
    return {
      ok: false,
      updatedTrainer: trainer,
      updatedPokemon: pokemon,
      messageIt: `${PHYSICAL_ATTR_LABELS_IT[target]} di ${pokemon.nickname} è già al limite massimo effettivo (${currentValue}/${effectiveMax}).`,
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
  };
  const updatedTrainer = consume ? adjustInventory(trainer, item.id, -1) : trainer;
  return {
    ok: true,
    updatedTrainer,
    updatedPokemon,
    messageIt: `Usato ${item.nameIt} su ${pokemon.nickname}: ${PHYSICAL_ATTR_LABELS_IT[target]} ${currentValue} → ${nextValue} (bonus Vitamina isolato dal Rango).`,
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
  } = {},
): UseItemResult {
  const consume = options.consumeFromBag ?? true;
  if (consume && getInventoryCount(trainer, item.id) <= 0) {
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
  if (item.category === 'vitamin' || item.vitaminAttribute) {
    return applyVitaminToPokemon(trainer, pokemon, species, item, defenseMode, {
      consumeFromBag: consume,
      allowMasterOverride: options.allowMasterOverride,
    });
  }

  const derived = calculateDerivedStats(pokemon, species, defenseMode);
  const isFainted = pokemon.currentHp <= 0;

  if (isFainted && !item.revive) {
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

  let nextHp = pokemon.currentHp;
  let nextStatuses = [...pokemon.statuses];
  let nextHappiness = pokemon.happiness;
  let nextLethalDamage = pokemon.lethalDamage ?? 0;
  let nextCanGigamax = pokemon.canGigamax;
  const effects: string[] = [];

  if (item.grantsGigamax || item.id === 'funghi-dynamax') {
    nextCanGigamax = !pokemon.canGigamax;
    effects.push(
      nextCanGigamax
        ? 'Fattore Gigamax attivato'
        : 'Fattore Gigamax disattivato',
    );
  }

  if (item.healFull) {
    if (nextHp < derived.maxHp) {
      nextHp = derived.maxHp;
      effects.push(`PS al massimo (${derived.maxHp})`);
    } else {
      nextHp = Math.max(nextHp, derived.maxHp);
    }
  } else if (item.healHp && item.healHp > 0) {
    const before = nextHp;
    if (nextHp < derived.maxHp) {
      nextHp = Math.min(derived.maxHp, nextHp + item.healHp);
    }
    const healed = nextHp - before;
    if (healed > 0) {
      effects.push(`+${healed} PS (${nextHp}/${derived.maxHp})`);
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

  if (item.happinessDelta && item.happinessDelta !== 0) {
    const before = nextHappiness;
    nextHappiness = Math.min(5, Math.max(0, nextHappiness + item.happinessDelta));
    if (nextHappiness !== before) {
      effects.push(`Felicità ${before} → ${nextHappiness}`);
    }
  }

  if (effects.length === 0) {
    return {
      ok: false,
      updatedTrainer: trainer,
      updatedPokemon: pokemon,
      messageIt: `${item.nameIt} non avrebbe alcun effetto su ${pokemon.nickname}.`,
    };
  }

  const updatedTrainer = consume ? adjustInventory(trainer, item.id, -1) : trainer;
  const updatedPokemon: PokemonInstance = {
    ...pokemon,
    currentHp: nextHp,
    statuses: nextStatuses,
    happiness: nextHappiness,
    ...(nextCanGigamax !== undefined ? { canGigamax: nextCanGigamax } : {}),
    ...(pokemon.lethalDamage !== undefined || nextLethalDamage > 0
      ? { lethalDamage: nextLethalDamage }
      : {}),
  };

  return {
    ok: true,
    updatedTrainer,
    updatedPokemon,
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
  HELD_ITEM_EFFECTS,
  getHeldItemBattleMetadata,
  getHeldItemEffect,
  getHeldItemWarnings,
  getWeatherRockBonusRounds,
  isAirBalloonActive,
  isEquippableHeldItem,
  tryTriggerHeldBerry,
  tryTriggerMentalHerb,
  tryTriggerWhiteHerb,
  type HeldBerryTriggerResult,
  type HeldItemBattleMetadata,
  type MentalHerbTriggerResult,
  type WhiteHerbTriggerResult,
} from './heldItems';

