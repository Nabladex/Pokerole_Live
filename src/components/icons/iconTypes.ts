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

export type CorebookMoveTargetId =
  | 'single'
  | 'allFoes'
  | 'self'
  | 'ally'
  | 'allAllies'
  | 'area'
  | 'field';

export type CorebookMoveEffectId =
  | 'ranged'
  | 'neverMiss'
  | 'chance'
  | 'statDown'
  | 'statUp';

export function normalizeMoveTargetId(rawTarget?: string): CorebookMoveTargetId {
  const key = (rawTarget ?? '').toLowerCase();
  if (
    key.includes('self') ||
    key.includes('sé') ||
    (key.includes('utilizzatore') && !key.includes('alleat'))
  ) {
    return 'self';
  }
  if (
    key.includes('all allies') ||
    key.includes('tutti gli alleati') ||
    key.includes('alleati')
  ) {
    return 'allAllies';
  }
  if (key.includes('ally') || key.includes('alleat')) {
    return 'ally';
  }
  if (key.includes('area') || key.includes('all in range')) {
    return 'area';
  }
  if (
    key.includes('field') ||
    key.includes('campo') ||
    key.includes('weather') ||
    key.includes('meteo')
  ) {
    return 'field';
  }
  if (key.includes('allfoe') || key.includes('all foe') || key.includes('tutti')) {
    return 'allFoes';
  }
  return 'single';
}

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
  infatuation: 'infatuated',
  love: 'infatuated',
  infatuazione: 'infatuated',
  trapped: 'trapped',
  disabled: 'trapped',
  inibizione: 'trapped',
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

/** Palette dei 18 Tipi calibrata su Corebook 3.0 + Stitch (pag. 52) */
export const COREBOOK_TYPE_COLORS: Record<PokemonType, string> = {
  Normal: '#9E9D76',
  Steel: '#7D8591',
  Water: '#316EB0',
  Dark: '#5A4A3F',
  Bug: '#749B1E',
  Dragon: '#6B3FA0',
  Electric: '#D99E12',
  Grass: '#649E36',
  Fairy: '#BD7398',
  Fire: '#C93E18',
  Ice: '#389FA3',
  Fight: '#8C3A2B',
  Psychic: '#C94473',
  Rock: '#A88D4E',
  Ghost: '#4E5698',
  Ground: '#A8893D',
  Poison: '#944494',
  Flying: '#6880B8',
};

const WCAG_DARK_INK = '#111110' as const;
const WCAG_LIGHT_INK = '#FFFFFF' as const;
const WCAG_DARK_INK_LUMINANCE = 0.005605391620229894;
const WCAG_LIGHT_INK_LUMINANCE = 1;

/** Calcola l'inchiostro ad alto contrasto (WCAG 2.2 relative contrast) su un colore esadecimale */
export function getContrastTextForHex(hex: string): '#FFFFFF' | '#111110' {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((ch) => ch + ch)
          .join('')
      : clean;
  if (full.length !== 6) return WCAG_LIGHT_INK;
  const r = Number.parseInt(full.slice(0, 2), 16) / 255;
  const g = Number.parseInt(full.slice(2, 4), 16) / 255;
  const b = Number.parseInt(full.slice(4, 6), 16) / 255;
  if ([r, g, b].some((v) => Number.isNaN(v))) return WCAG_LIGHT_INK;
  const linear = (c: number) =>
    c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  const luminance =
    0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
  const contrastWithWhite =
    (WCAG_LIGHT_INK_LUMINANCE + 0.05) / (luminance + 0.05);
  const contrastWithDark =
    (luminance + 0.05) / (WCAG_DARK_INK_LUMINANCE + 0.05);
  return contrastWithWhite >= contrastWithDark ? WCAG_LIGHT_INK : WCAG_DARK_INK;
}

/** Palette delle 5 Categorie Sociali / Gare calibrata su Corebook 3.0 pag. 24 */
export const COREBOOK_CONTEST_COLORS: Record<ContestCategory, string> = {
  tough: '#d8b428',
  cool: '#e07b3c',
  beauty: '#5b82ba',
  cute: '#dc85ab',
  clever: '#56aa56',
};
