import type {
  ArenaReactionKind,
  AttributeOrTraitKey,
  MasterItemOrRestKind,
  MasterRequestSubject,
  MasterSwitchKind,
  PhysicalAttributeKey,
  PokemonSkillKey,
  SkillKey,
  WildArchetype,
} from '../../types';

export const ARCHETYPE_OPTIONS: Array<{ id: WildArchetype; label: string }> = [
  { id: 'balanced', label: 'Bilanciato (Equilibrato)' },
  { id: 'physical', label: 'Fisico (Forza + Destrezza)' },
  { id: 'special', label: 'Speciale (Speciale + Destrezza)' },
  { id: 'fast', label: 'Veloce (Destrezza prioritaria)' },
  { id: 'tank', label: 'Difensivo (Vitalità + Percezione)' },
];

export const PHYSICAL_ATTRS: Array<{ key: PhysicalAttributeKey; label: string }> = [
  { key: 'strength', label: 'Forza' },
  { key: 'dexterity', label: 'Destrezza' },
  { key: 'vitality', label: 'Vitalità' },
  { key: 'special', label: 'Speciale' },
  { key: 'insight', label: 'Percezione' },
];

export const SKILL_LABELS: Record<PokemonSkillKey, string> = {
  brawl: 'Rissa',
  channel: 'Incanalare',
  clash: 'Contrasto',
  evasion: 'Evasione',
  alert: 'Allerta',
  athletic: 'Atletica',
  nature: 'Natura',
  stealth: 'Furtività',
  charm: 'Fascino',
  etiquette: 'Etichetta',
  intimidate: 'Intimidire',
  perform: 'Esibire',
};

export const ALL_SKILL_LABELS: Record<SkillKey, string> = {
  ...SKILL_LABELS,
  throw: 'Lancio',
  weapons: 'Armi',
  empathy: 'Empatia',
  crafts: 'Artigianato',
  lore: 'Sapienza',
  medicine: 'Medicina',
  science: 'Scienza',
};

export const ATTRIBUTE_OR_TRAIT_OPTIONS: Array<{
  key: AttributeOrTraitKey;
  label: string;
}> = [
  { key: 'strength', label: 'Forza' },
  { key: 'dexterity', label: 'Destrezza' },
  { key: 'vitality', label: 'Vitalità' },
  { key: 'special', label: 'Speciale' },
  { key: 'insight', label: 'Percezione' },
  { key: 'tough', label: 'Grinta' },
  { key: 'cool', label: 'Classe' },
  { key: 'beauty', label: 'Bellezza' },
  { key: 'cute', label: 'Grazia' },
  { key: 'clever', label: 'Acume' },
  { key: 'will', label: 'Volontà' },
];

export const POKEMON_SKILL_OPTIONS: SkillKey[] = [
  'alert',
  'athletic',
  'brawl',
  'channel',
  'clash',
  'evasion',
  'nature',
  'stealth',
  'charm',
  'etiquette',
  'intimidate',
  'perform',
];

export const TRAINER_SKILL_OPTIONS: SkillKey[] = [
  'alert',
  'athletic',
  'brawl',
  'throw',
  'weapons',
  'evasion',
  'nature',
  'stealth',
  'empathy',
  'etiquette',
  'intimidate',
  'perform',
  'crafts',
  'lore',
  'medicine',
  'science',
];

export const SKILL_CHECK_PRESETS: Array<{
  id: string;
  label: string;
  subject: MasterRequestSubject;
  attribute: AttributeOrTraitKey;
  skill?: SkillKey;
  defaultReason: string;
}> = [
  {
    id: 'alert',
    label: 'Allerta (Perc. + Allerta)',
    subject: 'pokemon',
    attribute: 'insight',
    skill: 'alert',
    defaultReason: 'Prova di Allerta',
  },
  {
    id: 'athletic',
    label: 'Atletica (Forza + Atletica)',
    subject: 'pokemon',
    attribute: 'strength',
    skill: 'athletic',
    defaultReason: 'Prova di Atletica',
  },
  {
    id: 'stealth',
    label: 'Furtività (Destr. + Furtività)',
    subject: 'pokemon',
    attribute: 'dexterity',
    skill: 'stealth',
    defaultReason: 'Prova di Furtività',
  },
  {
    id: 'nature',
    label: 'Natura (Perc. + Natura)',
    subject: 'pokemon',
    attribute: 'insight',
    skill: 'nature',
    defaultReason: 'Prova di Natura',
  },
  {
    id: 'will',
    label: 'Volontà',
    subject: 'pokemon',
    attribute: 'will',
    defaultReason: 'Tiro di Volontà',
  },
  {
    id: 'throw',
    label: 'Lancio (All.: Destr. + Lancio)',
    subject: 'trainer',
    attribute: 'dexterity',
    skill: 'throw',
    defaultReason: 'Prova di Lancio',
  },
  {
    id: 'medicine',
    label: 'Medicina (All.: Perc. + Medicina)',
    subject: 'trainer',
    attribute: 'insight',
    skill: 'medicine',
    defaultReason: 'Prova di Medicina',
  },
  {
    id: 'empathy',
    label: 'Empatia (All.: Perc. + Empatia)',
    subject: 'trainer',
    attribute: 'insight',
    skill: 'empathy',
    defaultReason: 'Prova di Empatia',
  },
];

export const ARENA_REACTION_LABELS: Record<ArenaReactionKind, string> = {
  dodge: 'Schivata',
  clash: 'Contrasto',
  reaction: 'Reazione',
  arena_action: 'Azione in Arena',
};

export const ITEM_OR_REST_LABELS: Record<MasterItemOrRestKind, string> = {
  item: 'Usa Oggetto',
  heal: 'Cura',
  rest: 'Riposo',
};

export const SWITCH_POKEMON_LABELS: Record<MasterSwitchKind, string> = {
  switch: 'Cambia Pokémon',
  deploy: 'Schiera Pokémon',
};

