import type { MoveCategory, PhysicalAttributeKey, PokemonType } from '../../types';

export type PokedexTabId = 'species' | 'moves' | 'abilities' | 'typeChart';

export const PAGE_SIZE = 60;

export const PHYSICAL_ATTR_KEYS: readonly PhysicalAttributeKey[] = [
  'strength',
  'dexterity',
  'vitality',
  'special',
  'insight',
];

export const POKEMON_TYPES: readonly PokemonType[] = [
  'Normal',
  'Fire',
  'Water',
  'Electric',
  'Grass',
  'Ice',
  'Fight',
  'Poison',
  'Ground',
  'Flying',
  'Psychic',
  'Bug',
  'Rock',
  'Ghost',
  'Dragon',
  'Dark',
  'Steel',
  'Fairy',
];

export const MOVE_CATEGORIES: readonly MoveCategory[] = [
  'Physical',
  'Special',
  'Support',
];
