import { adjustInventory, getInventoryCount } from './items';
import { calculateDerivedStats } from './ranks';
import type {
  BerryAutoTriggerCondition,
  DefenseRuleMode,
  HeldItemEffect,
  ItemData,
  MoveData,
  PokemonInstance,
  PokemonSpecies,
  StatModifiers,
  StatusAilmentId,
  Trainer,
  WeatherId,
} from '../types';

export const HELD_ITEM_EFFECTS: Record<string, HeldItemEffect> = {
  // Potenziatori di Tipo (tutti i 18 Tipi)
  'acqua-magica': { boostType: 'Water', bonusDamageDice: 1 },
  carbonella: { boostType: 'Fire', bonusDamageDice: 1 },
  miracolseme: { boostType: 'Grass', bonusDamageDice: 1 },
  calamita: { boostType: 'Electric', bonusDamageDice: 1 },
  cinturanera: { boostType: 'Fight', bonusDamageDice: 1 },
  'cucchiaio-torto': { boostType: 'Psychic', bonusDamageDice: 1 },
  beccaffilato: { boostType: 'Flying', bonusDamageDice: 1 },
  'dente-di-drago': { boostType: 'Dragon', bonusDamageDice: 1 },
  'sciarpa-seta': { boostType: 'Normal', bonusDamageDice: 1 },
  argenpolvere: { boostType: 'Bug', bonusDamageDice: 1 },
  occhialineri: { boostType: 'Dark', bonusDamageDice: 1 },
  'piuma-fatata': { boostType: 'Fairy', bonusDamageDice: 1 },
  spettrotarga: { boostType: 'Ghost', bonusDamageDice: 1 },
  'sabbia-soffice': { boostType: 'Ground', bonusDamageDice: 1 },
  gelomai: { boostType: 'Ice', bonusDamageDice: 1 },
  velenaculeo: { boostType: 'Poison', bonusDamageDice: 1 },
  pietradura: { boostType: 'Rock', bonusDamageDice: 1 },
  metalcoperta: { boostType: 'Steel', bonusDamageDice: 1, tradeEvolutionItem: true },

  // Strumenti competitivi & utility
  eviolite: { eviolite: true },
  avanzi: { leftovers: true },
  focalnastro: { focusSash: true },
  assorbisfera: { lifeOrb: true, bonusDamageDice: 2 },
  bendascelta: { choiceItemKind: 'band' },
  lentiscelta: { choiceItemKind: 'specs' },
  occhialiscelta: { choiceItemKind: 'specs' },
  stolascelta: { choiceItemKind: 'scarf', bonusInitiative: 3 },
  'corpetto-assalto': { bonusSpDefense: 2 },
  bitorzolelmo: { rockyHelmet: true },
  'scarponi-robust': { heavyDutyBoots: true },
  fiammosfera: { flameOrb: true },
  tossicsfera: { toxicOrb: true },
  ferropalla: { bonusDexterity: -1, removeGroundImmunity: true },
  facilsaglio: { removeImmunities: true },
  conchinella: { shellBell: true },
  'palla-fumo': { smokeBall: true },
  erbachiara: { whiteHerb: true },
  mentalerba: { mentalHerb: true },
  vigorerba: { powerHerb: true },
  palloncino: { airBalloon: true },
  vulneropolizza: { weaknessPolicy: true },
  'creta-luce': { lightClay: true },
  fangopece: { blackSludge: true },
  bandana: { focusBand: true },
  grandilente: { wideLens: true },
  grandelente: { wideLens: true },
  visierantisabbia: { safetyGoggles: true },
  visierafiltrante: { safetyGoggles: true },

  // Strumenti Evolutivi da Scambio
  'roccia-di-re': { tradeEvolutionItem: true, kingsRock: true },
  elettrorizzatore: { tradeEvolutionItem: true },
  magmatore: { tradeEvolutionItem: true },
  copertura: { tradeEvolutionItem: true },
  dubbiodisco: { tradeEvolutionItem: true },
  'squama-drago': { tradeEvolutionItem: true },
  upgrade: { tradeEvolutionItem: true },
  'dente-abissi': { tradeEvolutionItem: true },
  'squama-abissi': { tradeEvolutionItem: true },
  'squama-bella': { tradeEvolutionItem: true },
  'bustina-aromi': { tradeEvolutionItem: true },
  dolcespuma: { tradeEvolutionItem: true },
  terrorpanno: { tradeEvolutionItem: true },

  // Rocce Meteo (+3 Round)
  rocciaumida: { weatherRock: 'rain', weatherBonusRounds: 3 },
  rocciacalda: { weatherRock: 'sunny', weatherBonusRounds: 3 },
  roccialiscia: { weatherRock: 'sandstorm', weatherBonusRounds: 3 },
  rocciafredda: { weatherRock: 'hail', weatherBonusRounds: 3 },

  // Trasformazioni
  megapietra: { isMegaStone: true },
  'normium-z': { zCrystalType: 'Normal' },
  'pirium-z': { zCrystalType: 'Fire' },
  'idrium-z': { zCrystalType: 'Water' },
  'herbium-z': { zCrystalType: 'Grass' },
  'electrium-z': { zCrystalType: 'Electric' },
  'glacium-z': { zCrystalType: 'Ice' },
  'luctium-z': { zCrystalType: 'Fight' },
  'venenium-z': { zCrystalType: 'Poison' },
  'terrium-z': { zCrystalType: 'Ground' },
  'volantium-z': { zCrystalType: 'Flying' },
  'psichium-z': { zCrystalType: 'Psychic' },
  'insectium-z': { zCrystalType: 'Bug' },
  'petrium-z': { zCrystalType: 'Rock' },
  'spectrium-z': { zCrystalType: 'Ghost' },
  'draconium-z': { zCrystalType: 'Dragon' },
  'obscurium-z': { zCrystalType: 'Dark' },
  'metallium-z': { zCrystalType: 'Steel' },
  'folium-z': { zCrystalType: 'Fairy' },

  // Bacche auto-attivabili
  baccarancia: { autoBerryTrigger: 'hp_below_50' },
  baccacedro: { autoBerryTrigger: 'hp_below_50' },
  baccaprugna: { autoBerryTrigger: 'status_ailment' },
  baccaliegia: { autoBerryTrigger: 'status_ailment' },
  baccastagna: { autoBerryTrigger: 'status_ailment' },
  baccapesca: { autoBerryTrigger: 'status_ailment' },
  baccafrago: { autoBerryTrigger: 'status_ailment' },
  baccaperina: { autoBerryTrigger: 'status_ailment' },
  baccaki: { autoBerryTrigger: 'status_ailment' },
};

export function isHeldItemActive(
  pokemon?: Pick<PokemonInstance, 'heldItem' | 'itemKnockedOff'> | null,
): boolean {
  return Boolean(pokemon?.heldItem && !pokemon?.itemKnockedOff);
}

export function isEquippableHeldItem(item: ItemData): boolean {
  return Boolean(
    item.category === 'held' ||
      item.isHeldUsable ||
      item.tradeEvolutionItem ||
      item.heldEffect,
  );
}

export interface SyncHeldItemOptions {
  /** When true (Master override), updates heldItem without reading or modifying trainer.inventory. */
  allowMasterOverride?: boolean;
  /** Optional catalog map used to format Italian item names in feedback messages. */
  itemsMap?: Record<string, ItemData>;
}

export interface SyncHeldItemResult {
  ok: boolean;
  updatedTrainer: Trainer;
  updatedPokemon: PokemonInstance;
  previousHeldItem: string | undefined;
  nextHeldItem: string | undefined;
  inventoryChanged: boolean;
  messageIt: string;
}

/**
 * Pure helper that equips, swaps, or unequips a Pokémon's `heldItem` while
 * keeping `trainer.inventory` synchronized via `adjustInventory`, unless
 * `allowMasterOverride` is enabled.
 */
export function syncPokemonHeldItem(
  trainer: Trainer,
  pokemon: PokemonInstance,
  nextHeldItemId: string | undefined,
  options?: SyncHeldItemOptions,
): SyncHeldItemResult {
  const prevId = pokemon.heldItem?.trim() || undefined;
  const nextId = nextHeldItemId?.trim() || undefined;
  const itemsMap = options?.itemsMap;
  const labelOf = (id: string) => itemsMap?.[id]?.nameIt ?? id;

  if (prevId === nextId) {
    return {
      ok: true,
      updatedTrainer: trainer,
      updatedPokemon: pokemon,
      previousHeldItem: prevId,
      nextHeldItem: nextId,
      inventoryChanged: false,
      messageIt: nextId
        ? `${pokemon.nickname} tiene già ${labelOf(nextId)}.`
        : `${pokemon.nickname} non tiene alcuno strumento.`,
    };
  }

  const buildUpdatedPokemon = (heldId: string | undefined): PokemonInstance => {
    const nextPokemon: PokemonInstance = { ...pokemon };
    if (heldId) {
      nextPokemon.heldItem = heldId;
    } else {
      delete nextPokemon.heldItem;
    }
    return nextPokemon;
  };

  if (options?.allowMasterOverride) {
    const updatedPokemon = buildUpdatedPokemon(nextId);
    const messageIt = nextId
      ? `${labelOf(nextId)} assegnato a ${pokemon.nickname} (Override Master).`
      : `${prevId ? labelOf(prevId) : 'Strumento'} rimosso da ${pokemon.nickname} (Override Master).`;
    return {
      ok: true,
      updatedTrainer: trainer,
      updatedPokemon,
      previousHeldItem: prevId,
      nextHeldItem: nextId,
      inventoryChanged: false,
      messageIt,
    };
  }

  // Unequip only: return previous held item to Bag (even if legacy/non-catalog)
  if (!nextId) {
    const updatedTrainer = prevId
      ? adjustInventory(trainer, prevId, 1)
      : trainer;
    const updatedPokemon = buildUpdatedPokemon(undefined);
    return {
      ok: true,
      updatedTrainer,
      updatedPokemon,
      previousHeldItem: prevId,
      nextHeldItem: undefined,
      inventoryChanged: Boolean(prevId),
      messageIt: prevId
        ? `${labelOf(prevId)} rimosso da ${pokemon.nickname} e riposto nello Zaino.`
        : `${pokemon.nickname} non tiene alcuno strumento.`,
    };
  }

  // Equip or swap: require at least 1 copy of nextId in Bag
  const owned = getInventoryCount(trainer, nextId);
  if (owned <= 0) {
    return {
      ok: false,
      updatedTrainer: trainer,
      updatedPokemon: pokemon,
      previousHeldItem: prevId,
      nextHeldItem: prevId,
      inventoryChanged: false,
      messageIt: `${labelOf(nextId)} non è disponibile nello Zaino.`,
    };
  }

  let updatedTrainer = adjustInventory(trainer, nextId, -1);
  if (prevId) {
    updatedTrainer = adjustInventory(updatedTrainer, prevId, 1);
  }
  const updatedPokemon = buildUpdatedPokemon(nextId);
  const messageIt = prevId
    ? `${labelOf(nextId)} equipaggiato su ${pokemon.nickname} (${labelOf(prevId)} riposto nello Zaino).`
    : `${labelOf(nextId)} equipaggiato su ${pokemon.nickname}.`;

  return {
    ok: true,
    updatedTrainer,
    updatedPokemon,
    previousHeldItem: prevId,
    nextHeldItem: nextId,
    inventoryChanged: true,
    messageIt,
  };
}

export function getHeldItemEffect(
  heldItemId?: string,
  itemsMap?: Record<string, ItemData>,
): HeldItemEffect | undefined {
  if (!heldItemId) return undefined;
  return itemsMap?.[heldItemId]?.heldEffect ?? HELD_ITEM_EFFECTS[heldItemId];
}

export function isAirBalloonActive(
  pokemon?: Pick<PokemonInstance, 'heldItem' | 'itemKnockedOff'> | null,
  itemsMap?: Record<string, ItemData>,
): boolean {
  if (!isHeldItemActive(pokemon)) return false;
  return Boolean(getHeldItemEffect(pokemon?.heldItem, itemsMap)?.airBalloon);
}

// ---------------------------------------------------------------------------
// Auto-trigger Bacche Tenute
// ---------------------------------------------------------------------------

interface BerryFallbackSpec {
  nameIt: string;
  trigger: BerryAutoTriggerCondition;
  healHp?: number;
  curesLethal?: number;
  curesStatuses?: StatusAilmentId[] | 'all';
}

const BERRY_STATUS_LABELS_IT: Partial<Record<StatusAilmentId, string>> = {
  paralysis: 'Paralisi',
  sleep: 'Sonno',
  poison: 'Avvelenamento',
  badlyPoisoned: 'Intossicazione',
  burn1: 'Bruciatura (1°)',
  burn2: 'Bruciatura (2°)',
  burn3: 'Bruciatura (3°)',
  frozen: 'Congelamento',
  confusion: 'Confusione',
  infatuation: 'Infatuazione',
};

const BERRY_FALLBACK_SPECS: Record<string, BerryFallbackSpec> = {
  baccarancia: {
    nameIt: 'Baccarancia',
    trigger: 'hp_below_50',
    healHp: 1,
  },
  baccacedro: {
    nameIt: 'Baccacedro',
    trigger: 'hp_below_50',
    healHp: 3,
    curesLethal: 1,
  },
  baccaprugna: {
    nameIt: 'Baccaprugna',
    trigger: 'status_ailment',
    curesStatuses: 'all',
  },
  baccaliegia: {
    nameIt: 'Baccaliegia',
    trigger: 'status_ailment',
    curesStatuses: ['paralysis'],
  },
  baccastagna: {
    nameIt: 'Baccastagna',
    trigger: 'status_ailment',
    curesStatuses: ['sleep'],
  },
  baccapesca: {
    nameIt: 'Baccapesca',
    trigger: 'status_ailment',
    curesStatuses: ['poison', 'badlyPoisoned'],
  },
  baccafrago: {
    nameIt: 'Baccafrago',
    trigger: 'status_ailment',
    curesStatuses: ['burn1', 'burn2'],
  },
  baccaperina: {
    nameIt: 'Baccaperina',
    trigger: 'status_ailment',
    curesStatuses: ['frozen'],
  },
  baccaki: {
    nameIt: 'Baccaki',
    trigger: 'status_ailment',
    curesStatuses: ['confusion'],
  },
};

export interface HeldBerryTriggerResult {
  triggered: boolean;
  consumedItemId: string | null;
  updatedPokemon: PokemonInstance;
  logText: string | null;
}

export function tryTriggerHeldBerry(
  pokemon: PokemonInstance,
  species: PokemonSpecies,
  defenseMode: DefenseRuleMode,
  itemsMap?: Record<string, ItemData>,
): HeldBerryTriggerResult {
  const heldId = isHeldItemActive(pokemon) ? pokemon.heldItem : undefined;
  if (!heldId || pokemon.currentHp <= 0) {
    return {
      triggered: false,
      consumedItemId: null,
      updatedPokemon: pokemon,
      logText: null,
    };
  }

  const item = itemsMap?.[heldId];
  const fallback = BERRY_FALLBACK_SPECS[heldId];
  const trigger: BerryAutoTriggerCondition | undefined =
    item?.autoTriggerCondition ??
    item?.heldEffect?.autoBerryTrigger ??
    fallback?.trigger;

  if (!trigger) {
    return {
      triggered: false,
      consumedItemId: null,
      updatedPokemon: pokemon,
      logText: null,
    };
  }

  const itemName = item?.nameIt ?? fallback?.nameIt ?? heldId;

  if (trigger === 'hp_below_50') {
    const derived = calculateDerivedStats(pokemon, species, defenseMode);
    const threshold = Math.floor(derived.maxHp / 2);
    if (pokemon.currentHp > threshold) {
      return {
        triggered: false,
        consumedItemId: null,
        updatedPokemon: pokemon,
        logText: null,
      };
    }

    const healAmount = item?.healHp ?? fallback?.healHp ?? 0;
    const curesLethal = item?.curesLethal ?? fallback?.curesLethal ?? 0;
    const nextHp = Math.min(derived.maxHp, pokemon.currentHp + healAmount);
    const actualHeal = nextHp - pokemon.currentHp;
    const prevLethal = pokemon.lethalDamage ?? 0;
    const nextLethal = Math.max(0, prevLethal - curesLethal);
    const curedLethal = prevLethal - nextLethal;

    const parts: string[] = [];
    if (actualHeal > 0) parts.push(`+${actualHeal} PS (${nextHp}/${derived.maxHp})`);
    if (curedLethal > 0) parts.push(`−${curedLethal} Danno Letale`);

    const updatedPokemon: PokemonInstance = {
      ...pokemon,
      currentHp: nextHp,
      itemConsumedInBattle: true,
      ...(pokemon.lethalDamage !== undefined || nextLethal > 0
        ? { lethalDamage: nextLethal }
        : {}),
    };
    delete updatedPokemon.heldItem;

    return {
      triggered: true,
      consumedItemId: heldId,
      updatedPokemon,
      logText: `${pokemon.nickname} consuma automaticamente ${itemName}${parts.length > 0 ? `: ${parts.join(', ')}` : ''}.`,
    };
  }

  if (trigger === 'status_ailment') {
    const currentStatuses = Array.isArray(pokemon.statuses) ? pokemon.statuses : [];
    if (currentStatuses.length === 0) {
      return {
        triggered: false,
        consumedItemId: null,
        updatedPokemon: pokemon,
        logText: null,
      };
    }

    const curesSpec: StatusAilmentId[] | 'all' =
      item?.curesStatuses ?? fallback?.curesStatuses ?? 'all';

    if (curesSpec === 'all') {
      const updatedPokemon: PokemonInstance = {
        ...pokemon,
        statuses: [],
        itemConsumedInBattle: true,
      };
      delete updatedPokemon.heldItem;

      return {
        triggered: true,
        consumedItemId: heldId,
        updatedPokemon,
        logText: `${pokemon.nickname} consuma automaticamente ${itemName} e cura ogni Alterazione di Stato!`,
      };
    }

    const curedLabels: string[] = [];
    const remainingStatuses = currentStatuses.filter((st) => {
      if (curesSpec.includes(st.id)) {
        curedLabels.push(BERRY_STATUS_LABELS_IT[st.id] ?? st.id);
        return false;
      }
      return true;
    });

    if (curedLabels.length === 0) {
      return {
        triggered: false,
        consumedItemId: null,
        updatedPokemon: pokemon,
        logText: null,
      };
    }

    const updatedPokemon: PokemonInstance = {
      ...pokemon,
      statuses: remainingStatuses,
      itemConsumedInBattle: true,
    };
    delete updatedPokemon.heldItem;

    return {
      triggered: true,
      consumedItemId: heldId,
      updatedPokemon,
      logText: `${pokemon.nickname} consuma automaticamente ${itemName} e cura ${curedLabels.join(', ')}!`,
    };
  }

  return {
    triggered: false,
    consumedItemId: null,
    updatedPokemon: pokemon,
    logText: null,
  };
}

// ---------------------------------------------------------------------------
// Auto-trigger Erbachiara (White Herb) & Mentalerba (Mental Herb)
// ---------------------------------------------------------------------------

const STAT_MODIFIER_LABELS_IT: Record<keyof StatModifiers, string> = {
  strength: 'Forza',
  special: 'Speciale',
  defense: 'Difesa',
  spDefense: 'Dif. Sp.',
  dexterity: 'Destrezza',
  accuracy: 'Precisione',
};

export interface WhiteHerbTriggerResult {
  triggered: boolean;
  consumedItemId: string | null;
  updatedPokemon: PokemonInstance;
  updatedModifiers: StatModifiers;
  clearedChannels: Array<keyof StatModifiers>;
  logText: string | null;
}

/**
 * Corebook 3.0 ITA: White Herb (Erbachiara) resets all negative stat modifier
 * channels (< 0) back to 0 (including self-inflicted debuffs such as Shell Smash),
 * consumes the held item, and sets itemConsumedInBattle = true (for Unburden).
 */
export function tryTriggerWhiteHerb(
  pokemon: PokemonInstance,
  modifiers: StatModifiers,
  itemsMap?: Record<string, ItemData>,
): WhiteHerbTriggerResult {
  const heldId = isHeldItemActive(pokemon) ? pokemon.heldItem : undefined;
  const effect = getHeldItemEffect(heldId, itemsMap);
  if (!heldId || !effect?.whiteHerb || pokemon.currentHp <= 0) {
    return {
      triggered: false,
      consumedItemId: null,
      updatedPokemon: pokemon,
      updatedModifiers: modifiers,
      clearedChannels: [],
      logText: null,
    };
  }

  const keys = Object.keys(modifiers) as Array<keyof StatModifiers>;
  const clearedChannels: Array<keyof StatModifiers> = [];
  const nextModifiers: StatModifiers = { ...modifiers };
  for (const key of keys) {
    const val = modifiers[key];
    if (typeof val === 'number' && val < 0) {
      nextModifiers[key] = 0;
      clearedChannels.push(key);
    }
  }

  if (clearedChannels.length === 0) {
    return {
      triggered: false,
      consumedItemId: null,
      updatedPokemon: pokemon,
      updatedModifiers: modifiers,
      clearedChannels: [],
      logText: null,
    };
  }

  const itemName = itemsMap?.[heldId]?.nameIt ?? 'Erbachiara';
  const labels = clearedChannels.map((k) => STAT_MODIFIER_LABELS_IT[k] ?? k);
  const updatedPokemon: PokemonInstance = {
    ...pokemon,
    itemConsumedInBattle: true,
  };
  delete updatedPokemon.heldItem;
  return {
    triggered: true,
    consumedItemId: heldId,
    updatedPokemon,
    updatedModifiers: nextModifiers,
    clearedChannels,
    logText: `${pokemon.nickname} consuma automaticamente ${itemName} e ripristina: ${labels.join(', ')}!`,
  };
}

export interface MentalHerbTriggerResult {
  triggered: boolean;
  consumedItemId: string | null;
  updatedPokemon: PokemonInstance;
  clearedEffects: Array<'infatuation' | 'taunt' | 'encore'>;
  logText: string | null;
}

/**
 * Corebook 3.0 ITA: Mental Herb (Mentalerba) cures infatuation, taunt, and encore
 * automatically once, consumes the held item, and sets itemConsumedInBattle = true.
 */
export function tryTriggerMentalHerb(
  pokemon: PokemonInstance,
  itemsMap?: Record<string, ItemData>,
): MentalHerbTriggerResult {
  const heldId = isHeldItemActive(pokemon) ? pokemon.heldItem : undefined;
  const effect = getHeldItemEffect(heldId, itemsMap);
  if (!heldId || !effect?.mentalHerb || pokemon.currentHp <= 0) {
    return {
      triggered: false,
      consumedItemId: null,
      updatedPokemon: pokemon,
      clearedEffects: [],
      logText: null,
    };
  }

  const clearedEffects: Array<'infatuation' | 'taunt' | 'encore'> = [];
  const clearedLabels: string[] = [];
  let updatedPokemon: PokemonInstance = { ...pokemon };

  const hasInfatuationStatus = (pokemon.statuses ?? []).some(
    (s) => s.id === 'infatuation',
  );
  if (pokemon.isInfatuated || hasInfatuationStatus) {
    updatedPokemon.isInfatuated = false;
    if (hasInfatuationStatus) {
      updatedPokemon.statuses = pokemon.statuses.filter(
        (s) => s.id !== 'infatuation',
      );
    }
    clearedEffects.push('infatuation');
    clearedLabels.push('Infatuazione');
  }
  if ((pokemon.tauntedRounds ?? 0) > 0) {
    updatedPokemon.tauntedRounds = 0;
    clearedEffects.push('taunt');
    clearedLabels.push('Provocazione');
  }
  if ((pokemon.encoreRounds ?? 0) > 0) {
    updatedPokemon.encoreRounds = 0;
    clearedEffects.push('encore');
    clearedLabels.push('Ripeti');
  }

  if (clearedEffects.length === 0) {
    return {
      triggered: false,
      consumedItemId: null,
      updatedPokemon: pokemon,
      clearedEffects: [],
      logText: null,
    };
  }

  updatedPokemon = {
    ...updatedPokemon,
    itemConsumedInBattle: true,
  };
  delete updatedPokemon.heldItem;
  const itemName = itemsMap?.[heldId]?.nameIt ?? 'Mentalerba';
  return {
    triggered: true,
    consumedItemId: heldId,
    updatedPokemon,
    clearedEffects,
    logText: `${pokemon.nickname} consuma automaticamente ${itemName} e cura ${clearedLabels.join(', ')}!`,
  };
}

// ---------------------------------------------------------------------------
// Metadati Lotta, Rocce Meteo & Avvisi Non Bloccanti
// ---------------------------------------------------------------------------

export const CHOICE_ITEM_IDS = new Set([
  'bendascelta',
  'lentiscelta',
  'occhialiscelta',
  'stolascelta',
]);

export interface HeldItemBattleMetadata {
  heldItemId: string | null;
  focusSash: boolean;
  focusBand: boolean;
  wideLens: boolean;
  airBalloon: boolean;
  weaknessPolicy: boolean;
  lightClay: boolean;
  blackSludge: boolean;
  whiteHerb: boolean;
  mentalHerb: boolean;
  shellBellHealHp: number;
  smokeBallGuaranteedEscape: boolean;
  weatherRock: WeatherId | null;
  weatherBonusRounds: number;
  isChoiceItem: boolean;
  isAssaultVest: boolean;
}

export function getHeldItemBattleMetadata(
  heldItemId?: string,
  itemsMap?: Record<string, ItemData>,
): HeldItemBattleMetadata {
  if (!heldItemId) {
    return {
      heldItemId: null,
      focusSash: false,
      focusBand: false,
      wideLens: false,
      airBalloon: false,
      weaknessPolicy: false,
      lightClay: false,
      blackSludge: false,
      whiteHerb: false,
      mentalHerb: false,
      shellBellHealHp: 0,
      smokeBallGuaranteedEscape: false,
      weatherRock: null,
      weatherBonusRounds: 0,
      isChoiceItem: false,
      isAssaultVest: false,
    };
  }
  const item = itemsMap?.[heldItemId];
  const effect = getHeldItemEffect(heldItemId, itemsMap);
  const weatherRock = item?.weatherRock ?? effect?.weatherRock ?? null;
  const weatherBonusRounds = weatherRock
    ? (item?.weatherRockBonusRounds ?? effect?.weatherBonusRounds ?? 3)
    : 0;

  return {
    heldItemId,
    focusSash: Boolean(effect?.focusSash),
    focusBand: Boolean(effect?.focusBand),
    wideLens: Boolean(effect?.wideLens),
    airBalloon: Boolean(effect?.airBalloon),
    weaknessPolicy: Boolean(effect?.weaknessPolicy),
    lightClay: Boolean(effect?.lightClay),
    blackSludge: Boolean(effect?.blackSludge),
    whiteHerb: Boolean(effect?.whiteHerb),
    mentalHerb: Boolean(effect?.mentalHerb),
    shellBellHealHp: effect?.shellBell ? 1 : 0,
    smokeBallGuaranteedEscape: Boolean(effect?.smokeBall),
    weatherRock,
    weatherBonusRounds,
    isChoiceItem: CHOICE_ITEM_IDS.has(heldItemId) || Boolean(effect?.choiceItemKind),
    isAssaultVest: heldItemId === 'corpetto-assalto',
  };
}

export function getWeatherRockBonusRounds(
  heldItemId: string | undefined,
  weather: WeatherId,
  itemsMap?: Record<string, ItemData>,
): number {
  if (!heldItemId || weather === 'none') return 0;
  const meta = getHeldItemBattleMetadata(heldItemId, itemsMap);
  return meta.weatherRock === weather ? meta.weatherBonusRounds : 0;
}

export function getHeldItemWarnings(
  pokemon: PokemonInstance,
  move?: MoveData,
  itemsMap?: Record<string, ItemData>,
): string[] {
  const heldId = isHeldItemActive(pokemon) ? pokemon.heldItem : undefined;
  if (!heldId) return [];

  const warnings: string[] = [];
  const meta = getHeldItemBattleMetadata(heldId, itemsMap);
  const itemName = itemsMap?.[heldId]?.nameIt ?? heldId;

  if (meta.isChoiceItem) {
    const effect = getHeldItemEffect(heldId, itemsMap);
    const kind = effect?.choiceItemKind;
    const chosenEffectLabel =
      kind === 'band'
        ? '+3 Potenza alla mossa Fisica scelta'
        : kind === 'specs'
          ? '+3 Potenza alla mossa Speciale scelta'
          : kind === 'scarf'
            ? 'Reazione 5 alla mossa scelta'
            : '+3 Potenza alla mossa scelta';
    if (
      pokemon.choiceLockedMoveId &&
      move &&
      move.id !== pokemon.choiceLockedMoveId
    ) {
      warnings.push(
        `${itemName}: ${pokemon.nickname} ha scelto "${pokemon.choiceLockedMoveId}" (${chosenEffectLabel}); le altre mosse d'attacco subiscono −3 Potenza finché non viene sostituito.`,
      );
    } else if (!pokemon.choiceLockedMoveId && move) {
      warnings.push(
        `${itemName}: scegliere ${move.nameIt} assegnerà ${chosenEffectLabel} e −3 Potenza alle altre mosse d'attacco fino alla sostituzione.`,
      );
    }
  }

  if (meta.isAssaultVest && move && move.category === 'Support') {
    warnings.push(
      `Corpetto Assalto: impedisce normalmente l'uso di mosse di Supporto (${move.nameIt}).`,
    );
  }

  return warnings;
}
