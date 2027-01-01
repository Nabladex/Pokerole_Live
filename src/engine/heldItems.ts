import { getOwnRecordValue } from '../utils/recordGuards';
import type { ChanceRollResult } from './dice';
import {
  getRawEffectiveAbilityId,
  isFullEffectBypassAbility,
  WEATHER_ROCK_BONUS_ROUNDS,
  type AbilityFieldContext,
  type AbilitySource,
} from './abilityWeatherCore';
import { calculateBaseStats } from './baseStats';
import {
  MAX_BATTLE_HEAL_PER_ROUND,
  resolveBattleHealWithCap,
} from './battleHealCap';
import { adjustInventory, getInventoryCount } from './inventory';
import type {
  BerryAutoTriggerCondition,
  DefenseRuleMode,
  EnvChallengeId,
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

export const HELD_ITEM_LEGACY_ALIASES: ReadonlySet<string> = new Set([
  'occhialiscelta',
  'grandelente',
  'visierafiltrante',
  'porro',
  'gambo-porro',
  'utility-umbrella',
  'protective-pads',
  'sticky-barb',
]);

export type PokemonWithMetronomeState = PokemonInstance & {
  metronomeMoveId?: string;
  metronomeStreak?: number;
};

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

  // Corebook v3.0 [p. 131-133] — 21 official held items
  abilcintura: { expertBelt: true, superEffectiveFlatBonusDamage: 1 },
  affilartiglio: { razorClaw: true, highCritical: true, tradeEvolutionItem: true },
  affilodente: { razorFang: true, flinchChanceDice: 1, tradeEvolutionItem: true },
  cartelrosso: { redCard: true },
  ciondolochiaro: { clearAmulet: true },
  'dado-truccato': { loadedDice: true, bonusChanceDice: 2 },
  destincomune: { destinyKnot: true },
  elettropalla: {
    lightBall: true,
    speciesRestrictedTo: ['pikachu'],
    bonusStrength: 1,
    bonusSpecial: 1,
  },
  fortunpugno: {
    luckyPunch: true,
    speciesRestrictedTo: ['chansey'],
    bonusStrength: 2,
    highCritical: true,
    highCriticalPhysicalOnly: true,
  },
  gambo: {
    leek: true,
    speciesRestrictedTo: ['farfetchd', 'farfetchd-galar', 'sirfetchd'],
    highCritical: true,
  },
  porro: {
    leek: true,
    speciesRestrictedTo: ['farfetchd', 'farfetchd-galar', 'sirfetchd'],
    highCritical: true,
  },
  'gambo-porro': {
    leek: true,
    speciesRestrictedTo: ['farfetchd', 'farfetchd-galar', 'sirfetchd'],
    highCritical: true,
  },
  luminpolvere: { brightPowder: true, foeAccuracyPenalty: 1 },
  metronomo: { metronome: true, successiveActionBonusDamageDice: 1 },
  ombrello: { utilityUmbrella: true },
  'utility-umbrella': { utilityUmbrella: true },
  ossospesso: {
    thickClub: true,
    speciesRestrictedTo: ['cubone', 'marowak', 'marowak-alola'],
    bonusStrength: 2,
  },
  'pesi-da-allenamento': {
    trainingWeights: true,
    bonusDexterity: -1,
    trainingWeightsBonusAmount: 2,
  },
  pulsantefuga: { ejectButton: true },
  rapidartiglio: { quickClaw: true, bonusInitiative: 2 },
  smorzaurti: { protectivePads: true },
  'protective-pads': { protectivePads: true },
  'spray-gola': { throatSpray: true, singleUse: true },
  vischiopunta: { stickyBarb: true },
  'sticky-barb': { stickyBarb: true },
  zoomlente: { zoomLens: true, lowAccuracyReduction: 2 },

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
  teracristallo: { isTeraCrystal: true },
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

const KLUTZ_EXEMPT_ID_RE =
  /megapietra|mega-stone|-z$|dynamax|giga(?:nta)?max|teracristallo|tera-crystal|lastra|plate|^rom-|-rom$|memory|^modulo|-drive$/;

export function isHeldItemActive(
  pokemon?:
    | (Pick<PokemonInstance, 'heldItem' | 'itemKnockedOff'> &
        Partial<Pick<PokemonInstance, 'abilityId' | 'volatileAbilityId'>>)
    | null,
  itemsMap?: Record<string, ItemData>,
): boolean {
  if (!pokemon?.heldItem || pokemon.itemKnockedOff) {
    return false;
  }
  const ab = (pokemon.volatileAbilityId || pokemon.abilityId || '')
    .trim()
    .toLowerCase();
  if (ab !== 'impaccio' && ab !== 'klutz') {
    return true;
  }
  const trimmed = pokemon.heldItem.trim();
  const id = trimmed.toLowerCase();
  const item =
    getOwnRecordValue(itemsMap, trimmed) ?? getOwnRecordValue(itemsMap, id);
  const effect = getOwnRecordValue(HELD_ITEM_EFFECTS, id) ?? item?.heldEffect;
  return Boolean(
    item?.isMegaStone ||
      effect?.isMegaStone ||
      item?.zCrystalType ||
      effect?.zCrystalType ||
      item?.isTeraCrystal ||
      (item?.unlocksTransformation && item.unlocksTransformation !== 'none') ||
      KLUTZ_EXEMPT_ID_RE.test(id),
  );
}

/**
 * Corebook v3.0 ITA [p. 133, 568]:
 * Checks whether a Pokémon physically occupies its held-item slot in battle
 * regardless of ability suppression such as Impaccio (Klutz).
 */
export function hasPhysicalHeldItem(
  pokemon?:
    | Pick<
        PokemonInstance,
        'heldItem' | 'itemKnockedOff' | 'itemConsumedInBattle'
      >
    | null,
): boolean {
  return Boolean(
    pokemon?.heldItem?.trim() &&
      !pokemon.itemKnockedOff &&
      !pokemon.itemConsumedInBattle,
  );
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
  const labelOf = (id: string) => getOwnRecordValue(itemsMap, id)?.nameIt ?? id;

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
  const normalizedId = heldItemId.trim().toLowerCase();
  return (
    getOwnRecordValue(itemsMap, heldItemId)?.heldEffect ??
    getOwnRecordValue(HELD_ITEM_EFFECTS, heldItemId) ??
    getOwnRecordValue(HELD_ITEM_EFFECTS, normalizedId)
  );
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
    curesStatuses: ['poison'],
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

export type UnnerveOpponentPokemon = Pick<
  PokemonInstance,
  'abilityId' | 'volatileAbilityId'
> &
  Partial<Pick<PokemonInstance, 'nickname' | 'currentHp'>>;

export interface HeldBerryTriggerOptions {
  opposingPokemon?: readonly (UnnerveOpponentPokemon | null | undefined)[];
  envChallenge?: EnvChallengeId;
  masterOverride?: boolean;
}

export interface HeldBerryTriggerResult {
  triggered: boolean;
  consumedItemId: string | null;
  updatedPokemon: PokemonInstance;
  logText: string | null;
  suppressedByAbility?: string;
  blockedByHealRule?: 'next_day_heal_lock' | 'battle_heal_round_cap';
}

function isUnnerveAbility(pokemon?: UnnerveOpponentPokemon | null): boolean {
  if (!pokemon) return false;
  if (pokemon.currentHp !== undefined && pokemon.currentHp <= 0) return false;
  const raw = (pokemon.volatileAbilityId ?? pokemon.abilityId ?? '')
    .trim()
    .toLowerCase();
  return raw === 'agitazione' || raw === 'unnerve';
}

/**
 * Corebook v3.0 ITA [p. 553]:
 * Agitazione (Unnerve): «Gli avversari non possono consumare le Bacche tenute
 * o riciclate nel mentre questo Pokémon è in campo.»
 */
export function isBerrySuppressedByUnnerve(
  opposingPokemon?: readonly (UnnerveOpponentPokemon | null | undefined)[],
  options?: { masterOverride?: boolean },
): { suppressed: boolean; sourceName?: string; reasonIt?: string } {
  if (options?.masterOverride || !opposingPokemon || opposingPokemon.length === 0) {
    return { suppressed: false };
  }
  const source = opposingPokemon.find((opp) => isUnnerveAbility(opp));
  if (!source) {
    return { suppressed: false };
  }
  const sourceName = source.nickname ?? 'avversario';
  return {
    suppressed: true,
    sourceName,
    reasonIt: `Agitazione (${sourceName}): impedisce di consumare Bacche tenute o riciclate mentre è in campo (usa Override Master per aggirare).`,
  };
}

export function tryTriggerHeldBerry(
  pokemon: PokemonInstance,
  species: PokemonSpecies,
  defenseMode: DefenseRuleMode,
  itemsMap?: Record<string, ItemData>,
  options?: HeldBerryTriggerOptions,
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

  const item = getOwnRecordValue(itemsMap, heldId);
  const fallback = getOwnRecordValue(BERRY_FALLBACK_SPECS, heldId);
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

  if (
    options?.envChallenge === 'final-destination' &&
    !options?.masterOverride
  ) {
    return {
      triggered: false,
      consumedItemId: null,
      updatedPokemon: pokemon,
      logText:
        "Destinazione Finale: l'uso di Strumenti non è consentito in questo ambiente (usa Override Master per aggirare).",
    };
  }

  const unnerveCheck = isBerrySuppressedByUnnerve(options?.opposingPokemon, {
    masterOverride: options?.masterOverride,
  });
  if (unnerveCheck.suppressed) {
    return {
      triggered: false,
      consumedItemId: null,
      updatedPokemon: pokemon,
      suppressedByAbility: 'Agitazione',
      logText: `Agitazione (${unnerveCheck.sourceName}): impedisce a ${pokemon.nickname} di consumare ${itemName} (usa Override Master per aggirare).`,
    };
  }

  if (trigger === 'hp_below_50') {
    const derived = calculateBaseStats(pokemon, species, defenseMode);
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

    const healRes = resolveBattleHealWithCap({
      pokemon,
      maxHp: derived.maxHp,
      requestedHealHp: healAmount,
      sourceLabelIt: itemName,
      masterOverride: options?.masterOverride,
    });

    if (healRes.blockedByNextDayHealLock) {
      return {
        triggered: false,
        consumedItemId: null,
        updatedPokemon: pokemon,
        blockedByHealRule: 'next_day_heal_lock',
        logText: `⚠️ ${itemName} non consumata: ${pokemon.nickname} ha già usato Pozione Max o Ricarica Totale oggi e non può ricevere altre cure fino al giorno successivo (Override Master disponibile).`,
      };
    }

    if (healRes.blockedByRoundCap) {
      return {
        triggered: false,
        consumedItemId: null,
        updatedPokemon: pokemon,
        blockedByHealRule: 'battle_heal_round_cap',
        logText: `⚠️ ${itemName} non consumata: ${pokemon.nickname} ha già raggiunto il limite di cura in lotta (${MAX_BATTLE_HEAL_PER_ROUND} PS/Round; Override Master disponibile).`,
      };
    }

    const nextHp = healRes.updatedPokemon.currentHp;
    const actualHeal = healRes.appliedHealHp;
    const prevLethal = pokemon.lethalDamage ?? 0;
    const nextLethal = Math.max(0, prevLethal - curesLethal);
    const curedLethal = prevLethal - nextLethal;

    const parts: string[] = [];
    if (actualHeal > 0) parts.push(`+${actualHeal} PS (${nextHp}/${derived.maxHp})`);
    if (curedLethal > 0) parts.push(`−${curedLethal} Danno Letale`);

    const updatedPokemon: PokemonInstance = {
      ...healRes.updatedPokemon,
      currentHp: nextHp,
      itemConsumedInBattle: true,
      ...(pokemon.lethalDamage !== undefined || nextLethal > 0
        ? { lethalDamage: nextLethal }
        : {}),
    };
    delete updatedPokemon.heldItem;

    const baseLog = `${pokemon.nickname} consuma automaticamente ${itemName}${parts.length > 0 ? `: ${parts.join(', ')}` : ''}.`;
    return {
      triggered: true,
      consumedItemId: heldId,
      updatedPokemon,
      logText: healRes.softWarningIt
        ? `${baseLog} ${healRes.softWarningIt}`
        : baseLog,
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

  const itemName = getOwnRecordValue(itemsMap, heldId)?.nameIt ?? 'Erbachiara';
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
  const itemName = getOwnRecordValue(itemsMap, heldId)?.nameIt ?? 'Mentalerba';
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
  'stolascelta',
]);

/**
 * Legacy Choice item slugs preserved for backward compatibility with older
 * saved rooms and unit tests. Canonical dataset IDs live in `CHOICE_ITEM_IDS`.
 */
export const CHOICE_ITEM_LEGACY_ALIASES = new Set(['occhialiscelta']);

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
  // Corebook v3.0 [p. 131-133] additional held item flags
  expertBelt: boolean;
  clearAmulet: boolean;
  loadedDice: boolean;
  destinyKnot: boolean;
  brightPowder: boolean;
  metronome: boolean;
  utilityUmbrella: boolean;
  protectivePads: boolean;
  stickyBarb: boolean;
  throatSpray: boolean;
  quickClaw: boolean;
  redCard: boolean;
  ejectButton: boolean;
  zoomLens: boolean;
  highCritical: boolean;
  flinchChanceDice: number;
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
      expertBelt: false,
      clearAmulet: false,
      loadedDice: false,
      destinyKnot: false,
      brightPowder: false,
      metronome: false,
      utilityUmbrella: false,
      protectivePads: false,
      stickyBarb: false,
      throatSpray: false,
      quickClaw: false,
      redCard: false,
      ejectButton: false,
      zoomLens: false,
      highCritical: false,
      flinchChanceDice: 0,
    };
  }
  const item = getOwnRecordValue(itemsMap, heldItemId);
  const effect = getHeldItemEffect(heldItemId, itemsMap);
  const weatherRock = item?.weatherRock ?? effect?.weatherRock ?? null;
  const weatherBonusRounds = weatherRock
    ? (item?.weatherRockBonusRounds ??
      effect?.weatherBonusRounds ??
      WEATHER_ROCK_BONUS_ROUNDS)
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
    isChoiceItem:
      CHOICE_ITEM_IDS.has(heldItemId) ||
      CHOICE_ITEM_LEGACY_ALIASES.has(heldItemId) ||
      Boolean(effect?.choiceItemKind),
    isAssaultVest: heldItemId === 'corpetto-assalto',
    expertBelt: Boolean(effect?.expertBelt),
    clearAmulet: Boolean(effect?.clearAmulet),
    loadedDice: Boolean(effect?.loadedDice),
    destinyKnot: Boolean(effect?.destinyKnot),
    brightPowder: Boolean(effect?.brightPowder),
    metronome: Boolean(effect?.metronome),
    utilityUmbrella: Boolean(effect?.utilityUmbrella),
    protectivePads: Boolean(effect?.protectivePads),
    stickyBarb: Boolean(effect?.stickyBarb),
    throatSpray: Boolean(effect?.throatSpray),
    quickClaw: Boolean(effect?.quickClaw),
    redCard: Boolean(effect?.redCard),
    ejectButton: Boolean(effect?.ejectButton),
    zoomLens: Boolean(effect?.zoomLens),
    highCritical: Boolean(effect?.highCritical),
    flinchChanceDice: effect?.flinchChanceDice ?? 0,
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
  const itemName = getOwnRecordValue(itemsMap, heldId)?.nameIt ?? heldId;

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

  const effect = getHeldItemEffect(heldId, itemsMap);
  if (effect?.speciesRestrictedTo && effect.speciesRestrictedTo.length > 0) {
    const normSpecies = pokemon.speciesId.trim().toLowerCase();
    const matchesSpecies = effect.speciesRestrictedTo.some(
      (sp) => normSpecies === sp || normSpecies.startsWith(`${sp}-`),
    );
    if (!matchesSpecies) {
      warnings.push(
        `${itemName}: effetto riservato a ${effect.speciesRestrictedTo.join(', ')} (nessun bonus attivo su ${pokemon.nickname}).`,
      );
    }
  }

  if (effect?.trainingWeights) {
    warnings.push(
      pokemon.trainingWeightsBonusStat &&
        pokemon.trainingWeightsBonusStat !== 'dexterity'
        ? `${itemName}: −1 Destrezza e +2 a ${pokemon.trainingWeightsBonusStat}.`
        : `${itemName}: −1 Destrezza e +2 a un altro Tratto o Attributo a scelta.`,
    );
  }

  if (effect?.stickyBarb) {
    warnings.push(
      `${itemName}: infligge 1 danno a fine Round al portatore e si trasferisce su contatto fisico da mischia.`,
    );
  }

  return warnings;
}

// ---------------------------------------------------------------------------
// Corebook v3.0 [p. 131-133] — Hook dedicati per i 21 Strumenti Tenuti
// ---------------------------------------------------------------------------

/**
 * Corebook v3.0 ITA [p. 132]:
 * Ciondolochiaro (Clear Amulet): «Tratti e Attributi del portatore non possono
 * essere diminuiti da altri Pokémon.»
 */
export function checkClearAmuletStatDropBlock(
  defender: Pick<
    PokemonInstance,
    'nickname' | 'heldItem' | 'itemKnockedOff' | 'itemConsumedInBattle'
  > &
    Partial<Pick<PokemonInstance, 'abilityId' | 'volatileAbilityId'>>,
  options?: {
    isSelfInflicted?: boolean;
    itemsMap?: Record<string, ItemData>;
    masterOverride?: boolean;
    attacker?: AbilitySource | null;
    fieldContext?: AbilityFieldContext;
  },
): { blocked: boolean; blockedReason?: string } {
  if (options?.masterOverride || options?.isSelfInflicted) {
    return { blocked: false };
  }
  if (options?.attacker) {
    const rawDefAb = getRawEffectiveAbilityId(
      defender.volatileAbilityId || defender.abilityId,
    );
    const attackerFieldCtx: AbilityFieldContext | undefined =
      rawDefAb === 'gas-reagente'
        ? { opponents: [rawDefAb] }
        : options.fieldContext?.opponents?.some(
              (opp) =>
                opp !== options.attacker &&
                getRawEffectiveAbilityId(opp) === 'gas-reagente',
            )
          ? {
              opponents: options.fieldContext.opponents.filter(
                (opp) => opp !== options.attacker,
              ),
            }
          : undefined;
    if (isFullEffectBypassAbility(options.attacker, attackerFieldCtx)) {
      return { blocked: false };
    }
  }
  if (!isHeldItemActive(defender) || defender.itemConsumedInBattle) {
    return { blocked: false };
  }
  const effect = getHeldItemEffect(defender.heldItem, options?.itemsMap);
  if (!effect?.clearAmulet) {
    return { blocked: false };
  }
  return {
    blocked: true,
    blockedReason: `Ciondolochiaro (${defender.nickname}): impedisce la riduzione di Tratti e Attributi da parte di altri Pokémon (usa Override Master per aggirare).`,
  };
}

/**
 * Corebook v3.0 ITA [p. 131-133]:
 * Bonus di strumenti vincolati a specie specifiche:
 * - Elettropalla (Pikachu): +1 Forza, +1 Speciale
 * - Ossospesso (Cubone / Marowak): +2 Forza
 * - Fortunpugno (Chansey): +2 Forza e Critico Elevato alle Mosse Fisiche
 * - Gambo / Porro (Farfetch'd / Sirfetch'd): Critico Elevato
 */
export function getSpeciesSpecificHeldItemBonuses(
  pokemon: Pick<
    PokemonInstance,
    'speciesId' | 'heldItem' | 'itemKnockedOff' | 'itemConsumedInBattle'
  >,
  itemsMap?: Record<string, ItemData>,
  moveCategory?: MoveData['category'],
): {
  applies: boolean;
  bonusStrength: number;
  bonusSpecial: number;
  highCritical: boolean;
} {
  if (!isHeldItemActive(pokemon) || pokemon.itemConsumedInBattle) {
    return { applies: false, bonusStrength: 0, bonusSpecial: 0, highCritical: false };
  }
  const effect = getHeldItemEffect(pokemon.heldItem, itemsMap);
  if (!effect?.speciesRestrictedTo || effect.speciesRestrictedTo.length === 0) {
    return { applies: false, bonusStrength: 0, bonusSpecial: 0, highCritical: false };
  }
  const normSpecies = pokemon.speciesId.trim().toLowerCase();
  const matches = effect.speciesRestrictedTo.some(
    (sp) => normSpecies === sp || normSpecies.startsWith(`${sp}-`),
  );
  if (!matches) {
    return { applies: false, bonusStrength: 0, bonusSpecial: 0, highCritical: false };
  }
  const highCritical = Boolean(
    effect.highCritical &&
      (!effect.highCriticalPhysicalOnly ||
        moveCategory === undefined ||
        moveCategory === 'Physical'),
  );
  return {
    applies: true,
    bonusStrength: effect.bonusStrength ?? 0,
    bonusSpecial: effect.bonusSpecial ?? 0,
    highCritical,
  };
}

/**
 * Corebook v3.0 ITA [p. 133]:
 * Pesi da Allenamento: riducono la Destrezza di 1 ma aumentano un altro
 * Tratto o Attributo a scelta di 2.
 */
export function getTrainingWeightsStatBonus(
  pokemon: Pick<
    PokemonInstance,
    | 'heldItem'
    | 'itemKnockedOff'
    | 'itemConsumedInBattle'
    | 'trainingWeightsBonusStat'
  >,
  statKey: string,
  itemsMap?: Record<string, ItemData>,
): number {
  if (
    statKey === 'dexterity' ||
    !pokemon.trainingWeightsBonusStat ||
    pokemon.trainingWeightsBonusStat !== statKey ||
    !isHeldItemActive(pokemon) ||
    pokemon.itemConsumedInBattle
  ) {
    return 0;
  }
  const effect = getHeldItemEffect(pokemon.heldItem, itemsMap);
  if (!effect?.trainingWeights) {
    return 0;
  }
  return effect.trainingWeightsBonusAmount ?? 2;
}

export type MultiHitMoveSpec = Pick<MoveData, 'effectIt'>;

/**
 * Detects Corebook v3.0 ITA [p. 86] multi-hit move max hits:
 * Azione Doppia (2), Azione Tripla (3), or Azioni Successive (5).
 */
export function getMultiHitMoveMaxHits(
  move?: MultiHitMoveSpec | null,
): 1 | 2 | 3 | 5 {
  const txt = (move?.effectIt ?? '').toLowerCase();
  if (txt.includes('azioni successive') || txt.includes('fino a 5 volte')) {
    return 5;
  }
  if (txt.includes('azione tripla') || txt.includes('fino a 3 volte')) {
    return 3;
  }
  if (txt.includes('azione doppia') || txt.includes('fino a 2 volte')) {
    return 2;
  }
  return 1;
}

/**
 * Corebook v3.0 ITA [p. 86]: Returns true for Azione Doppia, Azione Tripla,
 * and Azioni Successive moves.
 */
export function isMultiHitMove(move?: MultiHitMoveSpec | null): boolean {
  return getMultiHitMoveMaxHits(move) > 1;
}

/**
 * Corebook v3.0 ITA [p. 133]:
 * Metronomo: «Aggiungi 1 Dado Extra alla Riserva di Danno delle Azioni Doppie,
 * Triple e Successive.»
 */
export function getMetronomeBonusDamageDice(
  pokemon: Pick<
    PokemonInstance,
    'heldItem' | 'itemKnockedOff' | 'itemConsumedInBattle'
  >,
  move?: MultiHitMoveSpec | null,
  itemsMap?: Record<string, ItemData>,
): number {
  if (
    !isMultiHitMove(move) ||
    !isHeldItemActive(pokemon) ||
    pokemon.itemConsumedInBattle
  ) {
    return 0;
  }
  const effect = getHeldItemEffect(pokemon.heldItem, itemsMap);
  if (!effect?.metronome) {
    return 0;
  }
  return effect.successiveActionBonusDamageDice ?? 1;
}

/**
 * Corebook v3.0 ITA [p. 86, 133]:
 * Metronomo: «Aggiungi 1 Dado Extra alla Riserva di Danno delle Azioni Doppie,
 * Triple e Successive.» (+1 dado danno su ogni colpo, incluso il 1°, solo per
 * mosse multi-colpo; 0 per mosse a colpo singolo).
 */
export function advanceMetronomeStreak(
  pokemon: PokemonWithMetronomeState,
  moveOrId: string | Pick<MoveData, 'id' | 'effectIt'>,
  itemsMap?: Record<string, ItemData>,
  actionNumber = 1,
  move?: MultiHitMoveSpec | null,
): {
  updatedPokemon: PokemonWithMetronomeState;
  bonusDamageDice: number;
  streak: number;
  logText: string | null;
} {
  if (!isHeldItemActive(pokemon) || pokemon.itemConsumedInBattle) {
    return { updatedPokemon: pokemon, bonusDamageDice: 0, streak: 0, logText: null };
  }
  const effect = getHeldItemEffect(pokemon.heldItem, itemsMap);
  if (!effect?.metronome) {
    return { updatedPokemon: pokemon, bonusDamageDice: 0, streak: 0, logText: null };
  }
  const moveId = typeof moveOrId === 'string' ? moveOrId : moveOrId.id;
  const resolvedMove: MultiHitMoveSpec | null | undefined =
    move ?? (typeof moveOrId === 'string' ? undefined : moveOrId);
  const normalizedAction = Math.max(1, Math.floor(actionNumber));
  const bonusDamageDice = isMultiHitMove(resolvedMove)
    ? (effect.successiveActionBonusDamageDice ?? 1)
    : 0;
  const updatedPokemon: PokemonWithMetronomeState = {
    ...pokemon,
    metronomeMoveId: moveId,
    metronomeStreak: normalizedAction,
  };
  return {
    updatedPokemon,
    bonusDamageDice,
    streak: normalizedAction,
    logText:
      bonusDamageDice > 0
        ? `Metronomo (${pokemon.nickname}): +${bonusDamageDice} Dado Extra ai danni (Mossa multi-colpo, Colpo #${normalizedAction}).`
        : null,
  };
}

/**
 * Corebook v3.0 ITA [p. 133]:
 * Spray Gola (Throat Spray): monouso, dopo aver usato una Mossa Sonora aumenta
 * di +1 lo Speciale del portatore e si consuma.
 */
export function tryTriggerThroatSpray(
  pokemon: PokemonInstance,
  move: Pick<MoveData, 'isSound' | 'nameIt'>,
  modifiers: StatModifiers,
  itemsMap?: Record<string, ItemData>,
): {
  triggered: boolean;
  consumedItemId: string | null;
  updatedPokemon: PokemonInstance;
  updatedModifiers: StatModifiers;
  logText: string | null;
} {
  const heldId =
    isHeldItemActive(pokemon) && !pokemon.itemConsumedInBattle
      ? pokemon.heldItem
      : undefined;
  const effect = getHeldItemEffect(heldId, itemsMap);
  if (!heldId || !effect?.throatSpray || !move.isSound || pokemon.currentHp <= 0) {
    return {
      triggered: false,
      consumedItemId: null,
      updatedPokemon: pokemon,
      updatedModifiers: modifiers,
      logText: null,
    };
  }
  const updatedPokemon: PokemonInstance = {
    ...pokemon,
    itemConsumedInBattle: true,
  };
  delete updatedPokemon.heldItem;
  const updatedModifiers: StatModifiers = {
    ...modifiers,
    special: (modifiers.special ?? 0) + 1,
  };
  const itemName = getOwnRecordValue(itemsMap, heldId)?.nameIt ?? 'Spray Gola';
  return {
    triggered: true,
    consumedItemId: heldId,
    updatedPokemon,
    updatedModifiers,
    logText: `${pokemon.nickname} consuma ${itemName} dopo ${move.nameIt} e ottiene +1 Speciale!`,
  };
}

/**
 * @deprecated Corebook v3.0 ITA [p. 133]: Rapidartiglio (Quick Claw) aumenta
 * passivamente l'Iniziativa del portatore di +2 (`bonusInitiative: 2` in
 * `HELD_ITEM_EFFECTS.rapidartiglio`), non tira dadi per agire con Priorità.
 */
export function rollQuickClawPriority(
  _pokemon: Pick<
    PokemonInstance,
    'nickname' | 'currentHp' | 'heldItem' | 'itemKnockedOff' | 'itemConsumedInBattle'
  >,
  _rng: () => number = Math.random,
  _itemsMap?: Record<string, ItemData>,
): { triggered: boolean; roll?: ChanceRollResult; logText: string | null } {
  return { triggered: false, logText: null };
}

/**
 * Corebook v3.0 ITA [p. 132]:
 * Destincomune (Destiny Knot): se il portatore viene Infatuato, riflette
 * l'Infatuazione sull'avversario.
 */
export function checkDestinyKnotReflection(
  defender: Pick<
    PokemonInstance,
    'nickname' | 'heldItem' | 'itemKnockedOff' | 'itemConsumedInBattle'
  >,
  attacker: Pick<PokemonInstance, 'nickname'>,
  itemsMap?: Record<string, ItemData>,
): { reflected: boolean; logText: string | null } {
  if (!isHeldItemActive(defender) || defender.itemConsumedInBattle) {
    return { reflected: false, logText: null };
  }
  const effect = getHeldItemEffect(defender.heldItem, itemsMap);
  if (!effect?.destinyKnot) {
    return { reflected: false, logText: null };
  }
  return {
    reflected: true,
    logText: `Destincomune (${defender.nickname}): riflette l'Infatuazione su ${attacker.nickname}!`,
  };
}

/**
 * Corebook v3.0 ITA [p. 132-133]:
 * - Cartelrosso (Red Card): dopo che il portatore subisce danno, l'avversario viene Sostituito.
 *   L'effetto si attiva solo una volta per Round (non si consuma).
 * - Pulsantefuga (Eject Button): dopo che ha subito danno, il portatore viene Sostituito.
 *   L'effetto si attiva solo una volta per Round (non si consuma).
 * Rispetta sempre avvisi morbidi e Override Master.
 */
export function tryTriggerReactiveSwitchItem(
  defender: PokemonInstance,
  damageTaken: number,
  options?: {
    itemsMap?: Record<string, ItemData>;
    masterOverride?: boolean;
    round?: number;
    alreadyTriggeredThisRound?: boolean;
  },
): {
  triggered: boolean;
  kind: 'red-card' | 'eject-button' | null;
  consumedItemId: string | null;
  updatedDefender: PokemonInstance;
  switchTarget: 'attacker' | 'defender' | null;
  logText: string | null;
} {
  const currentRound = options?.round;
  const usedThisRound =
    Boolean(options?.alreadyTriggeredThisRound) ||
    (currentRound !== undefined &&
      defender.reactiveSwitchItemUsedRound === currentRound);

  if (
    options?.masterOverride ||
    usedThisRound ||
    damageTaken <= 0 ||
    defender.currentHp <= 0 ||
    !isHeldItemActive(defender) ||
    defender.itemConsumedInBattle
  ) {
    return {
      triggered: false,
      kind: null,
      consumedItemId: null,
      updatedDefender: defender,
      switchTarget: null,
      logText: null,
    };
  }
  const heldId = defender.heldItem;
  const effect = getHeldItemEffect(heldId, options?.itemsMap);
  if (!heldId || (!effect?.redCard && !effect?.ejectButton)) {
    return {
      triggered: false,
      kind: null,
      consumedItemId: null,
      updatedDefender: defender,
      switchTarget: null,
      logText: null,
    };
  }
  const updatedDefender: PokemonInstance = {
    ...defender,
    reactiveSwitchItemUsedRound: currentRound ?? 1,
  };

  if (effect.redCard) {
    return {
      triggered: true,
      kind: 'red-card',
      consumedItemId: null,
      updatedDefender,
      switchTarget: 'attacker',
      logText: `Cartelrosso (${defender.nickname}): attivato (1 volta per Round)! L'attaccante viene costretto alla sostituzione (Override Master disponibile).`,
    };
  }
  return {
    triggered: true,
    kind: 'eject-button',
    consumedItemId: null,
    updatedDefender,
    switchTarget: 'defender',
    logText: `Pulsantefuga (${defender.nickname}): attivato (1 volta per Round)! ${defender.nickname} viene sostituito immediatamente (Override Master disponibile).`,
  };
}

/**
 * Corebook v3.0 ITA [p. 131-133]:
 * Calcola il modificatore di precisione da:
 * - Zoomlente (attaccante): riduce la Bassa Precisione della mossa di massimo 2 punti (minimo 0).
 * - Luminpolvere (difensore): −1 successo di precisione agli attacchi avversari.
 */
export function getHeldItemAccuracyModifier(options: {
  attacker?: Pick<
    PokemonInstance,
    'heldItem' | 'itemKnockedOff' | 'itemConsumedInBattle'
  > | null;
  defender?: Pick<
    PokemonInstance,
    'heldItem' | 'itemKnockedOff' | 'itemConsumedInBattle'
  > | null;
  lowAccuracy?: number;
  actedAfterTarget?: boolean;
  itemsMap?: Record<string, ItemData>;
}): {
  lowAccuracyReduction: number;
  foeAccuracyPenalty: number;
  bonusAccuracyDice: number;
} {
  let lowAccuracyReduction = 0;
  let foeAccuracyPenalty = 0;
  if (
    options.defender &&
    isHeldItemActive(options.defender, options.itemsMap) &&
    !options.defender.itemConsumedInBattle
  ) {
    const defEff = getHeldItemEffect(options.defender.heldItem, options.itemsMap);
    if (defEff?.brightPowder) {
      foeAccuracyPenalty += defEff.foeAccuracyPenalty ?? 1;
    }
  }
  if (
    options.attacker &&
    isHeldItemActive(options.attacker, options.itemsMap) &&
    !options.attacker.itemConsumedInBattle
  ) {
    const atkEff = getHeldItemEffect(options.attacker.heldItem, options.itemsMap);
    if (atkEff?.zoomLens) {
      const maxReduction = atkEff.lowAccuracyReduction ?? 2;
      const effectiveLowAccuracyPool =
        options.lowAccuracy !== undefined
          ? Math.max(0, options.lowAccuracy) + foeAccuracyPenalty
          : undefined;
      lowAccuracyReduction =
        effectiveLowAccuracyPool !== undefined
          ? Math.min(effectiveLowAccuracyPool, maxReduction)
          : maxReduction;
    }
  }
  return { lowAccuracyReduction, foeAccuracyPenalty, bonusAccuracyDice: 0 };
}
