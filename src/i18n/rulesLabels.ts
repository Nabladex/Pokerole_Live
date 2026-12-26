import type {
  AttributeOrTraitKey,
  ContestCategory,
  ItemCategory,
  MoveCategory,
  PokemonType,
  RankId,
  SkillKey,
  StatusAilmentId,
  TerrainId,
  WeatherId,
} from '../types';
import { getLanguage, type AppLanguage } from './store';

export interface BilingualLabel {
  it: string;
  en: string;
}

export const TYPE_LABELS: Record<PokemonType, BilingualLabel> = {
  Normal: { it: 'Normale', en: 'Normal' },
  Bug: { it: 'Coleottero', en: 'Bug' },
  Dark: { it: 'Buio', en: 'Dark' },
  Dragon: { it: 'Drago', en: 'Dragon' },
  Electric: { it: 'Elettro', en: 'Electric' },
  Fairy: { it: 'Folletto', en: 'Fairy' },
  Fight: { it: 'Lotta', en: 'Fighting' },
  Fire: { it: 'Fuoco', en: 'Fire' },
  Flying: { it: 'Volante', en: 'Flying' },
  Ghost: { it: 'Spettro', en: 'Ghost' },
  Grass: { it: 'Erba', en: 'Grass' },
  Ground: { it: 'Terra', en: 'Ground' },
  Ice: { it: 'Ghiaccio', en: 'Ice' },
  Poison: { it: 'Veleno', en: 'Poison' },
  Psychic: { it: 'Psico', en: 'Psychic' },
  Rock: { it: 'Roccia', en: 'Rock' },
  Steel: { it: 'Acciaio', en: 'Steel' },
  Water: { it: 'Acqua', en: 'Water' },
};

export const RANK_LABELS: Record<RankId, BilingualLabel> = {
  starter: { it: 'Iniziale', en: 'Starter' },
  rookie: { it: 'Principiante', en: 'Rookie' },
  standard: { it: 'Standard', en: 'Standard' },
  advanced: { it: 'Avanzato', en: 'Advanced' },
  expert: { it: 'Esperto', en: 'Expert' },
  ace: { it: 'Asso', en: 'Ace' },
  master: { it: 'Maestro', en: 'Master' },
  champion: { it: 'Campione', en: 'Champion' },
};

export const ATTRIBUTE_LABELS: Record<AttributeOrTraitKey, BilingualLabel> = {
  strength: { it: 'Forza', en: 'Strength' },
  dexterity: { it: 'Destrezza', en: 'Dexterity' },
  vitality: { it: 'Vitalità', en: 'Vitality' },
  special: { it: 'Speciale', en: 'Special' },
  insight: { it: 'Percezione', en: 'Insight' },
  tough: { it: 'Grinta', en: 'Tough' },
  cool: { it: 'Classe', en: 'Cool' },
  beauty: { it: 'Bellezza', en: 'Beauty' },
  cute: { it: 'Grazia', en: 'Cute' },
  clever: { it: 'Acume', en: 'Clever' },
  will: { it: 'Volontà', en: 'Will' },
};

export const SKILL_LABELS: Record<SkillKey, BilingualLabel> = {
  brawl: { it: 'Rissa', en: 'Brawl' },
  channel: { it: 'Incanalare', en: 'Channel' },
  clash: { it: 'Contrasto', en: 'Clash' },
  evasion: { it: 'Evasione', en: 'Evasion' },
  alert: { it: 'Allerta', en: 'Alert' },
  athletic: { it: 'Atletica', en: 'Athletic' },
  nature: { it: 'Natura', en: 'Nature' },
  stealth: { it: 'Furtività', en: 'Stealth' },
  charm: { it: 'Fascino', en: 'Allure' },
  etiquette: { it: 'Etichetta', en: 'Etiquette' },
  intimidate: { it: 'Intimidire', en: 'Intimidate' },
  perform: { it: 'Esibire', en: 'Perform' },
  throw: { it: 'Lancio', en: 'Throw' },
  weapons: { it: 'Armi', en: 'Weapons' },
  medicine: { it: 'Medicina', en: 'Medicine' },
  science: { it: 'Scienza', en: 'Science' },
  lore: { it: 'Storia', en: 'Lore' },
  crafts: { it: 'Artigianato', en: 'Crafts' },
  empathy: { it: 'Empatia', en: 'Empathy' },
};

export const STATUS_LABELS: Record<StatusAilmentId, BilingualLabel> = {
  burn1: { it: 'Bruciatura 1°', en: 'Burn 1' },
  burn2: { it: 'Bruciatura 2°', en: 'Burn 2' },
  burn3: { it: 'Bruciatura 3°', en: 'Burn 3' },
  paralysis: { it: 'Paralisi', en: 'Paralysis' },
  poison: { it: 'Avvelenamento', en: 'Poison' },
  badlyPoisoned: { it: 'Intossicazione', en: 'Badly Poisoned' },
  sleep: { it: 'Sonno', en: 'Sleep' },
  confusion: { it: 'Confusione', en: 'Confusion' },
  frozen: { it: 'Congelamento', en: 'Frozen' },
  infatuation: { it: 'Infatuazione', en: 'Infatuation' },
  disabled: { it: 'Inibizione', en: 'Disabled' },
};

export const MOVE_CATEGORY_LABELS: Record<MoveCategory, BilingualLabel> = {
  Physical: { it: 'Fisica', en: 'Physical' },
  Special: { it: 'Speciale', en: 'Special' },
  Support: { it: 'Supporto', en: 'Support' },
};

export const CONTEST_CATEGORY_LABELS: Record<ContestCategory, BilingualLabel> = {
  cool: { it: 'Classe', en: 'Cool' },
  beauty: { it: 'Bellezza', en: 'Beauty' },
  cute: { it: 'Grazia', en: 'Cute' },
  clever: { it: 'Acume', en: 'Clever' },
  tough: { it: 'Grinta', en: 'Tough' },
};

export const CONTEST_CATEGORY_DESCRIPTIONS: Record<
  ContestCategory,
  BilingualLabel
> = {
  cool: {
    it: 'Mosse scenografiche, carismatiche e decise che conquistano il pubblico con stile.',
    en: 'Bold, charismatic, and show-stopping moves that win over the crowd with style.',
  },
  beauty: {
    it: 'Mosse eleganti, luminose ed eteree capaci di incantare la giuria.',
    en: 'Graceful, radiant, and ethereal moves capable of enchanting the judges.',
  },
  cute: {
    it: 'Mosse tenere, gioiose e vivaci che strappano un sorriso agli spettatori.',
    en: 'Endearing, lively, and charming moves that bring a smile to the audience.',
  },
  clever: {
    it: 'Mosse astuta, tecniche e tattiche che sorprendono rivali e giudici.',
    en: 'Shrewd, technical, and tactical moves that surprise rivals and judges alike.',
  },
  tough: {
    it: 'Mosse potenti, coraggiose e resilienti che mostrano forza d’animo.',
    en: 'Powerful, fearless, and resilient moves that display sheer willpower.',
  },
};

export const WEATHER_LABELS: Record<WeatherId, BilingualLabel> = {
  none: { it: 'Nessun Meteo', en: 'Clear' },
  sunny: { it: 'Sole Cocente', en: 'Sunny' },
  rain: { it: 'Pioggia', en: 'Rain' },
  sandstorm: { it: 'Tempesta di Sabbia', en: 'Sandstorm' },
  hail: { it: 'Bufera', en: 'Hail' },
  snow: { it: 'Neve', en: 'Snow' },
  'harsh-sunlight': { it: 'Desertico', en: 'Harsh Sunlight' },
  'heavy-rain': { it: 'Temporale', en: 'Heavy Rain' },
  'strong-winds': { it: 'Vento Misterioso', en: 'Strong Winds' },
};

export const TERRAIN_LABELS: Record<TerrainId, BilingualLabel> = {
  none: { it: 'Nessun Campo', en: 'No Terrain' },
  grassy: { it: 'Campo Erboso', en: 'Grassy Terrain' },
  electric: { it: 'Campo Elettrico', en: 'Electric Terrain' },
  psychic: { it: 'Campo Psichico', en: 'Psychic Terrain' },
  misty: { it: 'Campo Nebbioso', en: 'Misty Terrain' },
};

export const ITEM_CATEGORY_LABELS: Record<ItemCategory, BilingualLabel> = {
  pokeball: { it: 'Poké Ball', en: 'Poké Balls' },
  healing: { it: 'Cure PS', en: 'HP Recovery' },
  status: { it: 'Cure Stato', en: 'Status Heals' },
  berry: { it: 'Bacche', en: 'Berries' },
  drink: { it: 'Bevande', en: 'Drinks' },
  care: { it: 'Cura & Cibo', en: 'Care & Food' },
  evolution: { it: 'Evolutivi', en: 'Evolution' },
  held: { it: 'Strumenti Tenuti', en: 'Held Items' },
  vitamin: { it: 'Vitamine', en: 'Vitamins' },
  tm: { it: 'MT / DT', en: 'TMs / TRs' },
  key: { it: 'Oggetti Chiave', en: 'Key Items' },
};

function resolveLabel(
  map: Record<string, BilingualLabel>,
  key: string | null | undefined,
  lang: AppLanguage,
): string {
  if (typeof key !== 'string' || key.length === 0) {
    return '';
  }
  const entry = Object.prototype.hasOwnProperty.call(map, key)
    ? map[key]
    : undefined;
  if (!entry) {
    return key;
  }
  return entry[lang] ?? entry.it ?? key;
}

export function getLocalizedTypeLabel(
  type: PokemonType | string,
  lang: AppLanguage = getLanguage(),
): string {
  return resolveLabel(TYPE_LABELS, type, lang);
}

export function getLocalizedRankLabel(
  rank: RankId | string,
  lang: AppLanguage = getLanguage(),
): string {
  return resolveLabel(RANK_LABELS, rank, lang);
}

export function getLocalizedAttributeLabel(
  attr: AttributeOrTraitKey | string,
  lang: AppLanguage = getLanguage(),
): string {
  return resolveLabel(ATTRIBUTE_LABELS, attr, lang);
}

export function getLocalizedSkillLabel(
  skill: SkillKey | string,
  lang: AppLanguage = getLanguage(),
): string {
  return resolveLabel(SKILL_LABELS, skill, lang);
}

export function getLocalizedStatusLabel(
  statusId: StatusAilmentId | string,
  lang: AppLanguage = getLanguage(),
): string {
  return resolveLabel(STATUS_LABELS, statusId, lang);
}

export function getLocalizedMoveCategoryLabel(
  category: MoveCategory | string,
  lang: AppLanguage = getLanguage(),
): string {
  return resolveLabel(MOVE_CATEGORY_LABELS, category, lang);
}

export function getLocalizedContestCategoryLabel(
  category: ContestCategory | string,
  lang: AppLanguage = getLanguage(),
): string {
  return resolveLabel(CONTEST_CATEGORY_LABELS, category, lang);
}

export function getLocalizedContestCategoryDescription(
  category: ContestCategory | string,
  lang: AppLanguage = getLanguage(),
): string {
  return resolveLabel(CONTEST_CATEGORY_DESCRIPTIONS, category, lang);
}

export function getLocalizedWeatherLabel(
  weather: WeatherId | string,
  lang: AppLanguage = getLanguage(),
): string {
  return resolveLabel(WEATHER_LABELS, weather, lang);
}

export function getLocalizedTerrainLabel(
  terrain: TerrainId | string,
  lang: AppLanguage = getLanguage(),
): string {
  return resolveLabel(TERRAIN_LABELS, terrain, lang);
}

export function getLocalizedItemCategoryLabel(
  category: ItemCategory | string,
  lang: AppLanguage = getLanguage(),
): string {
  return resolveLabel(ITEM_CATEGORY_LABELS, category, lang);
}
