import type { ContestCategory, MoveCategory, PokemonType, RankId, StatusAilmentId } from '../../types';

export interface IconBaseProps {
  size?: number | string;
  className?: string;
  title?: string;
}

export type CanonicalStatusIconId =
  | StatusAilmentId
  | 'flinch'
  | 'infatuated'
  | 'trapped'
  | 'unknown';

const TYPE_ALIAS_MAP: Record<string, PokemonType> = {
  normal: 'Normal',
  normale: 'Normal',
  fire: 'Fire',
  fuoco: 'Fire',
  water: 'Water',
  acqua: 'Water',
  grass: 'Grass',
  erba: 'Grass',
  electric: 'Electric',
  elettro: 'Electric',
  ice: 'Ice',
  ghiaccio: 'Ice',
  fight: 'Fight',
  fighting: 'Fight',
  lotta: 'Fight',
  poison: 'Poison',
  veleno: 'Poison',
  ground: 'Ground',
  terra: 'Ground',
  flying: 'Flying',
  volante: 'Flying',
  psychic: 'Psychic',
  psico: 'Psychic',
  bug: 'Bug',
  coleottero: 'Bug',
  rock: 'Rock',
  roccia: 'Rock',
  ghost: 'Ghost',
  spettro: 'Ghost',
  dragon: 'Dragon',
  drago: 'Dragon',
  dark: 'Dark',
  buio: 'Dark',
  steel: 'Steel',
  acciaio: 'Steel',
  fairy: 'Fairy',
  folletto: 'Fairy',
};

const MOVE_CATEGORY_ALIAS_MAP: Record<string, MoveCategory> = {
  physical: 'Physical',
  fisica: 'Physical',
  fisico: 'Physical',
  special: 'Special',
  speciale: 'Special',
  support: 'Support',
  status: 'Support',
  supporto: 'Support',
  stato: 'Support',
};

const CONTEST_CATEGORY_ALIAS_MAP: Record<string, ContestCategory> = {
  cool: 'cool',
  classe: 'cool',
  beauty: 'beauty',
  bellezza: 'beauty',
  cute: 'cute',
  grazia: 'cute',
  clever: 'clever',
  acume: 'clever',
  tough: 'tough',
  grinta: 'tough',
  tenacia: 'tough',
};

const STATUS_ALIAS_MAP: Record<string, CanonicalStatusIconId> = {
  burn: 'burn1',
  burn1: 'burn1',
  bruciatura1: 'burn1',
  scottatura1: 'burn1',
  burn2: 'burn2',
  bruciatura2: 'burn2',
  scottatura2: 'burn2',
  burn3: 'burn3',
  bruciatura3: 'burn3',
  scottatura3: 'burn3',
  paralysis: 'paralysis',
  paralizzato: 'paralysis',
  paralisi: 'paralysis',
  poison: 'poison',
  veleno: 'poison',
  avvelenamento: 'poison',
  badlypoisoned: 'badlyPoisoned',
  badly_poisoned: 'badlyPoisoned',
  toxic: 'badlyPoisoned',
  intossicazione: 'badlyPoisoned',
  iperveleno: 'badlyPoisoned',
  sleep: 'sleep',
  sonno: 'sleep',
  addormentato: 'sleep',
  frozen: 'frozen',
  freeze: 'frozen',
  congelamento: 'frozen',
  congelato: 'frozen',
  confusion: 'confusion',
  confused: 'confusion',
  confusione: 'confusion',
  flinch: 'flinch',
  flinched: 'flinch',
  tentennamento: 'flinch',
  infatuated: 'infatuated',
  love: 'infatuated',
  infatuazione: 'infatuated',
  trapped: 'trapped',
  disabled: 'trapped',
  bloccato: 'trapped',
  intrappolato: 'trapped',
};

const RANK_ALIAS_MAP: Record<string, RankId> = {
  starter: 'starter',
  iniziale: 'starter',
  rookie: 'rookie',
  principiante: 'rookie',
  standard: 'standard',
  advanced: 'advanced',
  avanzato: 'advanced',
  expert: 'expert',
  esperto: 'expert',
  ace: 'ace',
  asso: 'ace',
  master: 'master',
  maestro: 'master',
  champion: 'champion',
  campione: 'champion',
};

function cleanKey(value: string): string {
  return value.trim().toLowerCase().replaceAll(/\s+/g, '');
}

export function normalizePokemonType(value: string): PokemonType {
  return TYPE_ALIAS_MAP[cleanKey(value)] ?? 'Normal';
}

export function normalizeMoveCategory(value: string): MoveCategory {
  return MOVE_CATEGORY_ALIAS_MAP[cleanKey(value)] ?? 'Support';
}

export function normalizeContestCategory(value: string): ContestCategory {
  return CONTEST_CATEGORY_ALIAS_MAP[cleanKey(value)] ?? 'cool';
}

export function normalizeStatusId(value: string): CanonicalStatusIconId {
  return STATUS_ALIAS_MAP[cleanKey(value)] ?? 'unknown';
}

export function normalizeRankId(value: string): RankId {
  return RANK_ALIAS_MAP[cleanKey(value)] ?? 'starter';
}

/** Palette dei 18 Tipi calibrata su Corebook 3.0 pag. 52 */
export const COREBOOK_TYPE_COLORS: Record<PokemonType, string> = {
  Normal: '#9ca39f',
  Steel: '#8b99a8',
  Water: '#3c90c9',
  Bug: '#82b53b',
  Dark: '#5b5668',
  Dragon: '#6a55b8',
  Electric: '#e8b32a',
  Fairy: '#e08ab0',
  Fight: '#b84f3c',
  Fire: '#e0573a',
  Flying: '#7da5d9',
  Ghost: '#62639f',
  Grass: '#52ad59',
  Ground: '#c9933c',
  Ice: '#5ac0cc',
  Poison: '#9c59a8',
  Psychic: '#d95d8c',
  Rock: '#9c8a5e',
};

/** Palette delle 5 Categorie Sociali / Gare calibrata su Corebook 3.0 pag. 24 */
export const COREBOOK_CONTEST_COLORS: Record<ContestCategory, string> = {
  tough: '#d8b428',
  cool: '#e07b3c',
  beauty: '#5b82ba',
  cute: '#dc85ab',
  clever: '#56aa56',
};
