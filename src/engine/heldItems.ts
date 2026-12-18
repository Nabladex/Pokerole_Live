import { calculateDerivedStats } from './ranks';
import type {
  BerryAutoTriggerCondition,
  DefenseRuleMode,
  HeldItemEffect,
  ItemData,
  MoveData,
  PokemonInstance,
  PokemonSpecies,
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
  metalcoperta: { boostType: 'Steel', bonusDamageDice: 1 },

  // Strumenti competitivi & utility
  eviolite: { eviolite: true },
  avanzi: { leftovers: true },
  focalnastro: { focusSash: true },
  assorbisfera: { lifeOrb: true, bonusDamageDice: 2 },
  bendascelta: { bonusStrength: 2 },
  occhialiscelta: { bonusSpecial: 2 },
  stolascelta: { bonusInitiative: 3 },
  'corpetto-assalto': { bonusSpDefense: 2 },
  bitorzolelmo: { rockyHelmet: true },
  'scarponi-robust': { heavyDutyBoots: true },
  fiammosfera: { flameOrb: true },
  tossicsfera: { toxicOrb: true },
  ferropalla: { bonusDexterity: -1, removeGroundImmunity: true },
  facilsaglio: { removeImmunities: true },
  conchinella: { shellBell: true },
  'palla-fumo': { smokeBall: true },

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
};

export function isHeldItemActive(
  pokemon?: Pick<PokemonInstance, 'heldItem' | 'itemKnockedOff'> | null,
): boolean {
  return Boolean(pokemon?.heldItem && !pokemon?.itemKnockedOff);
}

export function getHeldItemEffect(
  heldItemId?: string,
  itemsMap?: Record<string, ItemData>,
): HeldItemEffect | undefined {
  if (!heldItemId) return undefined;
  return itemsMap?.[heldItemId]?.heldEffect ?? HELD_ITEM_EFFECTS[heldItemId];
}

// ---------------------------------------------------------------------------
// Auto-trigger Bacche Tenute
// ---------------------------------------------------------------------------

interface BerryFallbackSpec {
  nameIt: string;
  trigger: BerryAutoTriggerCondition;
  healHp?: number;
  curesLethal?: number;
  curesAllStatuses?: boolean;
}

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
    curesAllStatuses: true,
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
      heldItem: undefined,
      ...(pokemon.lethalDamage !== undefined || nextLethal > 0
        ? { lethalDamage: nextLethal }
        : {}),
    };

    return {
      triggered: true,
      consumedItemId: heldId,
      updatedPokemon,
      logText: `${pokemon.nickname} consuma automaticamente ${itemName}${parts.length > 0 ? `: ${parts.join(', ')}` : ''}.`,
    };
  }

  if (trigger === 'status_ailment') {
    if (pokemon.statuses.length === 0) {
      return {
        triggered: false,
        consumedItemId: null,
        updatedPokemon: pokemon,
        logText: null,
      };
    }

    const updatedPokemon: PokemonInstance = {
      ...pokemon,
      statuses: [],
      heldItem: undefined,
    };

    return {
      triggered: true,
      consumedItemId: heldId,
      updatedPokemon,
      logText: `${pokemon.nickname} consuma automaticamente ${itemName} e cura ogni Alterazione di Stato!`,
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
// Metadati Lotta, Rocce Meteo & Avvisi Non Bloccanti
// ---------------------------------------------------------------------------

export const CHOICE_ITEM_IDS = new Set([
  'bendascelta',
  'occhialiscelta',
  'stolascelta',
]);

export interface HeldItemBattleMetadata {
  heldItemId: string | null;
  focusSash: boolean;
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
    shellBellHealHp: effect?.shellBell ? 1 : 0,
    smokeBallGuaranteedEscape: Boolean(effect?.smokeBall),
    weatherRock,
    weatherBonusRounds,
    isChoiceItem: CHOICE_ITEM_IDS.has(heldItemId),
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
    if (
      pokemon.choiceLockedMoveId &&
      move &&
      move.id !== pokemon.choiceLockedMoveId
    ) {
      warnings.push(
        `${itemName}: ${pokemon.nickname} è vincolato alla mossa "${pokemon.choiceLockedMoveId}" finché non viene sostituito.`,
      );
    } else if (!pokemon.choiceLockedMoveId && move) {
      warnings.push(
        `${itemName}: usare ${move.nameIt} vincolerà ${pokemon.nickname} a questa mossa fino alla sostituzione.`,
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
