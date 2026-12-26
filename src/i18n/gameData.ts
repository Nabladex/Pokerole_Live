import type {
  AbilityData,
  ItemData,
  MoveData,
  PokemonSpecies,
} from '../types';
import {
  getEnDataOverlay,
  type GameDataEnOverlay,
} from './dataOverlay';
import { getLanguage, type AppLanguage } from './store';

export type LocalizableSpeciesRef = Pick<PokemonSpecies, 'id' | 'name'> & {
  nameIt?: string | null;
  descriptionIt?: string | null;
  evolutionInfoIt?: string | null;
};

export type LocalizableMoveRef = Pick<MoveData, 'id' | 'name' | 'nameIt'> & {
  effectIt?: string | null;
  flavorIt?: string | null;
};

export type LocalizableAbilityRef = Pick<
  AbilityData,
  'id' | 'name' | 'nameIt'
> & {
  effectIt?: string | null;
  descriptionIt?: string | null;
};

export type LocalizableItemRef = Pick<ItemData, 'id' | 'nameIt'> & {
  name?: string | null;
  effectIt?: string | null;
  descriptionIt?: string | null;
};

function pickNonEmpty(...values: Array<string | null | undefined>): string {
  for (const value of values) {
    if (typeof value === 'string' && value.trim().length > 0) {
      return value;
    }
  }
  return '';
}

export function getLocalizedSpeciesName(
  species: LocalizableSpeciesRef | null | undefined,
  lang: AppLanguage = getLanguage(),
  overlay: GameDataEnOverlay = getEnDataOverlay(),
): string {
  if (!species) return '';
  if (lang === 'en') {
    const enEntry = overlay.species[species.id];
    return pickNonEmpty(enEntry?.name, species.name, species.nameIt, species.id);
  }
  return pickNonEmpty(species.nameIt, species.name, species.id);
}

export function getLocalizedSpeciesDescription(
  species: LocalizableSpeciesRef | null | undefined,
  lang: AppLanguage = getLanguage(),
  overlay: GameDataEnOverlay = getEnDataOverlay(),
): string {
  if (!species) return '';
  if (lang === 'en') {
    const enEntry = overlay.species[species.id];
    return pickNonEmpty(enEntry?.dexEntry, species.descriptionIt);
  }
  return pickNonEmpty(species.descriptionIt);
}

export function getLocalizedSpeciesEvolutionInfo(
  species: LocalizableSpeciesRef | null | undefined,
  lang: AppLanguage = getLanguage(),
  overlay: GameDataEnOverlay = getEnDataOverlay(),
): string {
  if (!species) return '';
  if (lang === 'en') {
    const enEntry = overlay.species[species.id];
    return pickNonEmpty(enEntry?.evolutionInfo, species.evolutionInfoIt);
  }
  return pickNonEmpty(species.evolutionInfoIt);
}

export function getLocalizedMoveName(
  move: LocalizableMoveRef | null | undefined,
  lang: AppLanguage = getLanguage(),
  overlay: GameDataEnOverlay = getEnDataOverlay(),
): string {
  if (!move) return '';
  if (lang === 'en') {
    const enEntry = overlay.moves[move.id];
    return pickNonEmpty(enEntry?.name, move.name, move.nameIt, move.id);
  }
  return pickNonEmpty(move.nameIt, move.name, move.id);
}

export function getLocalizedMoveEffect(
  move: LocalizableMoveRef | null | undefined,
  lang: AppLanguage = getLanguage(),
  overlay: GameDataEnOverlay = getEnDataOverlay(),
): string {
  if (!move) return '';
  if (lang === 'en') {
    const enEntry = overlay.moves[move.id];
    return pickNonEmpty(
      enEntry?.effect,
      enEntry?.description,
      move.effectIt,
      move.flavorIt,
    );
  }
  return pickNonEmpty(move.effectIt, move.flavorIt);
}

export function getLocalizedAbilityName(
  ability: LocalizableAbilityRef | null | undefined,
  lang: AppLanguage = getLanguage(),
  overlay: GameDataEnOverlay = getEnDataOverlay(),
): string {
  if (!ability) return '';
  if (lang === 'en') {
    const enEntry = overlay.abilities[ability.id];
    return pickNonEmpty(enEntry?.name, ability.name, ability.nameIt, ability.id);
  }
  return pickNonEmpty(ability.nameIt, ability.name, ability.id);
}

export function getLocalizedAbilityEffect(
  ability: LocalizableAbilityRef | null | undefined,
  lang: AppLanguage = getLanguage(),
  overlay: GameDataEnOverlay = getEnDataOverlay(),
): string {
  if (!ability) return '';
  if (lang === 'en') {
    const enEntry = overlay.abilities[ability.id];
    return pickNonEmpty(
      enEntry?.effect,
      enEntry?.description,
      ability.effectIt,
      ability.descriptionIt,
    );
  }
  return pickNonEmpty(ability.effectIt, ability.descriptionIt);
}

export function getLocalizedItemName(
  item: LocalizableItemRef | null | undefined,
  lang: AppLanguage = getLanguage(),
  overlay: GameDataEnOverlay = getEnDataOverlay(),
): string {
  if (!item) return '';
  if (lang === 'en') {
    const enEntry = overlay.items[item.id];
    return pickNonEmpty(enEntry?.name, item.name, item.nameIt, item.id);
  }
  return pickNonEmpty(item.nameIt, item.name, item.id);
}

export function getLocalizedItemEffect(
  item: LocalizableItemRef | null | undefined,
  lang: AppLanguage = getLanguage(),
  overlay: GameDataEnOverlay = getEnDataOverlay(),
): string {
  if (!item) return '';
  if (lang === 'en') {
    const enEntry = overlay.items[item.id];
    return pickNonEmpty(
      enEntry?.effect,
      enEntry?.description,
      item.effectIt,
      item.descriptionIt,
    );
  }
  return pickNonEmpty(item.effectIt, item.descriptionIt);
}

export function getLocalizedItemDescription(
  item: LocalizableItemRef | null | undefined,
  lang: AppLanguage = getLanguage(),
  overlay: GameDataEnOverlay = getEnDataOverlay(),
): string {
  if (!item) return '';
  if (lang === 'en') {
    const enEntry = overlay.items[item.id];
    return pickNonEmpty(enEntry?.description, item.descriptionIt);
  }
  return pickNonEmpty(item.descriptionIt);
}

export function getLocalizedPokemonDisplayName(
  pokemon: { nickname?: string | null; speciesId: string },
  species?: LocalizableSpeciesRef | null,
  lang: AppLanguage = getLanguage(),
  overlay: GameDataEnOverlay = getEnDataOverlay(),
): string {
  const nickname =
    typeof pokemon.nickname === 'string' ? pokemon.nickname.trim() : '';
  if (nickname.length > 0) {
    return nickname;
  }
  if (species) {
    return getLocalizedSpeciesName(species, lang, overlay);
  }
  const enEntry = lang === 'en' ? overlay.species[pokemon.speciesId] : undefined;
  return pickNonEmpty(enEntry?.name, pokemon.speciesId);
}
