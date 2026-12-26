import {
  getLanguage,
  getLocalizedAttributeLabel,
  getLocalizedSkillLabel,
  translate,
  type AppLanguage,
  type TranslationKey,
} from '../../i18n';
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

export const ARCHETYPE_IDS: readonly WildArchetype[] = [
  'balanced',
  'physical',
  'special',
  'fast',
  'tank',
];

const ARCHETYPE_TRANSLATION_KEYS: Record<WildArchetype, TranslationKey> = {
  balanced: 'master.archetype.balanced',
  physical: 'master.archetype.physical',
  special: 'master.archetype.special',
  fast: 'master.archetype.fast',
  tank: 'master.archetype.tank',
};

export function getLocalizedArchetypeLabel(
  id: WildArchetype,
  lang: AppLanguage = getLanguage(),
): string {
  return translate(ARCHETYPE_TRANSLATION_KEYS[id], undefined, lang);
}

export function getLocalizedArchetypeOptions(
  lang: AppLanguage = getLanguage(),
): Array<{ id: WildArchetype; label: string }> {
  return ARCHETYPE_IDS.map((id) => ({
    id,
    label: getLocalizedArchetypeLabel(id, lang),
  }));
}

export const PHYSICAL_ATTR_KEYS: readonly PhysicalAttributeKey[] = [
  'strength',
  'dexterity',
  'vitality',
  'special',
  'insight',
];

export function getLocalizedPhysicalAttrs(
  lang: AppLanguage = getLanguage(),
): Array<{ key: PhysicalAttributeKey; label: string }> {
  return PHYSICAL_ATTR_KEYS.map((key) => ({
    key,
    label: getLocalizedAttributeLabel(key, lang),
  }));
}

export const POKEMON_SKILL_KEYS: readonly PokemonSkillKey[] = [
  'brawl',
  'channel',
  'clash',
  'evasion',
  'alert',
  'athletic',
  'nature',
  'stealth',
  'charm',
  'etiquette',
  'intimidate',
  'perform',
];

export const ALL_SKILL_KEYS: readonly SkillKey[] = [
  ...POKEMON_SKILL_KEYS,
  'throw',
  'weapons',
  'empathy',
  'crafts',
  'lore',
  'medicine',
  'science',
];

export function getLocalizedPokemonSkillLabel(
  skill: PokemonSkillKey,
  lang: AppLanguage = getLanguage(),
): string {
  return getLocalizedSkillLabel(skill, lang);
}

export function getLocalizedPokemonSkillLabels(
  lang: AppLanguage = getLanguage(),
): Record<PokemonSkillKey, string> {
  return Object.fromEntries(
    POKEMON_SKILL_KEYS.map((skill) => [
      skill,
      getLocalizedSkillLabel(skill, lang),
    ]),
  ) as Record<PokemonSkillKey, string>;
}

export function getLocalizedAllSkillLabels(
  lang: AppLanguage = getLanguage(),
): Record<SkillKey, string> {
  return Object.fromEntries(
    ALL_SKILL_KEYS.map((skill) => [skill, getLocalizedSkillLabel(skill, lang)]),
  ) as Record<SkillKey, string>;
}

export const ATTRIBUTE_OR_TRAIT_KEYS: readonly AttributeOrTraitKey[] = [
  'strength',
  'dexterity',
  'vitality',
  'special',
  'insight',
  'tough',
  'cool',
  'beauty',
  'cute',
  'clever',
  'will',
];

export function getLocalizedAttributeOrTraitOptions(
  lang: AppLanguage = getLanguage(),
): Array<{ key: AttributeOrTraitKey; label: string }> {
  return ATTRIBUTE_OR_TRAIT_KEYS.map((key) => ({
    key,
    label: getLocalizedAttributeLabel(key, lang),
  }));
}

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

export interface SkillCheckPresetDef {
  id: string;
  labelKey: TranslationKey;
  reasonKey: TranslationKey;
  subject: MasterRequestSubject;
  attribute: AttributeOrTraitKey;
  skill?: SkillKey;
}

export interface LocalizedSkillCheckPreset {
  id: string;
  label: string;
  subject: MasterRequestSubject;
  attribute: AttributeOrTraitKey;
  skill?: SkillKey;
  defaultReason: string;
}

export const SKILL_CHECK_PRESET_DEFS: readonly SkillCheckPresetDef[] = [
  {
    id: 'alert',
    labelKey: 'master.preset.alert.label',
    reasonKey: 'master.preset.alert.reason',
    subject: 'pokemon',
    attribute: 'insight',
    skill: 'alert',
  },
  {
    id: 'athletic',
    labelKey: 'master.preset.athletic.label',
    reasonKey: 'master.preset.athletic.reason',
    subject: 'pokemon',
    attribute: 'strength',
    skill: 'athletic',
  },
  {
    id: 'stealth',
    labelKey: 'master.preset.stealth.label',
    reasonKey: 'master.preset.stealth.reason',
    subject: 'pokemon',
    attribute: 'dexterity',
    skill: 'stealth',
  },
  {
    id: 'nature',
    labelKey: 'master.preset.nature.label',
    reasonKey: 'master.preset.nature.reason',
    subject: 'pokemon',
    attribute: 'insight',
    skill: 'nature',
  },
  {
    id: 'will',
    labelKey: 'master.preset.will.label',
    reasonKey: 'master.preset.will.reason',
    subject: 'pokemon',
    attribute: 'will',
  },
  {
    id: 'throw',
    labelKey: 'master.preset.throw.label',
    reasonKey: 'master.preset.throw.reason',
    subject: 'trainer',
    attribute: 'dexterity',
    skill: 'throw',
  },
  {
    id: 'medicine',
    labelKey: 'master.preset.medicine.label',
    reasonKey: 'master.preset.medicine.reason',
    subject: 'trainer',
    attribute: 'clever',
    skill: 'medicine',
  },
  {
    id: 'empathy',
    labelKey: 'master.preset.empathy.label',
    reasonKey: 'master.preset.empathy.reason',
    subject: 'trainer',
    attribute: 'insight',
    skill: 'empathy',
  },
];

export function getLocalizedSkillCheckPresets(
  lang: AppLanguage = getLanguage(),
): LocalizedSkillCheckPreset[] {
  return SKILL_CHECK_PRESET_DEFS.map((preset) => ({
    id: preset.id,
    label: translate(preset.labelKey, undefined, lang),
    subject: preset.subject,
    attribute: preset.attribute,
    ...(preset.skill ? { skill: preset.skill } : {}),
    defaultReason: translate(preset.reasonKey, undefined, lang),
  }));
}

export const ARENA_REACTION_KINDS: readonly ArenaReactionKind[] = [
  'dodge',
  'clash',
  'reaction',
  'arena_action',
];

const ARENA_REACTION_TRANSLATION_KEYS: Record<
  ArenaReactionKind,
  TranslationKey
> = {
  dodge: 'master.reaction.dodge',
  clash: 'master.reaction.clash',
  reaction: 'master.reaction.reaction',
  arena_action: 'master.reaction.arena_action',
};

export function getLocalizedArenaReactionLabel(
  kind: ArenaReactionKind,
  lang: AppLanguage = getLanguage(),
): string {
  return translate(ARENA_REACTION_TRANSLATION_KEYS[kind], undefined, lang);
}

export const ITEM_OR_REST_KINDS: readonly MasterItemOrRestKind[] = [
  'item',
  'heal',
  'rest',
];

const ITEM_OR_REST_TRANSLATION_KEYS: Record<
  MasterItemOrRestKind,
  TranslationKey
> = {
  item: 'master.itemOrRest.item',
  heal: 'master.itemOrRest.heal',
  rest: 'master.itemOrRest.rest',
};

export function getLocalizedItemOrRestLabel(
  kind: MasterItemOrRestKind,
  lang: AppLanguage = getLanguage(),
): string {
  return translate(ITEM_OR_REST_TRANSLATION_KEYS[kind], undefined, lang);
}

export const SWITCH_POKEMON_KINDS: readonly MasterSwitchKind[] = [
  'switch',
  'deploy',
];

const SWITCH_POKEMON_TRANSLATION_KEYS: Record<
  MasterSwitchKind,
  TranslationKey
> = {
  switch: 'master.switchKind.switch',
  deploy: 'master.switchKind.deploy',
};

export function getLocalizedSwitchPokemonLabel(
  kind: MasterSwitchKind,
  lang: AppLanguage = getLanguage(),
): string {
  return translate(SWITCH_POKEMON_TRANSLATION_KEYS[kind], undefined, lang);
}

// Backward-compatible Italian exports for unmigrated Master subpanels.
// Later slices should switch directly to the language-aware helpers above.
export const ARCHETYPE_OPTIONS: Array<{ id: WildArchetype; label: string }> =
  getLocalizedArchetypeOptions('it');

export const PHYSICAL_ATTRS: Array<{
  key: PhysicalAttributeKey;
  label: string;
}> = getLocalizedPhysicalAttrs('it');

export const SKILL_LABELS: Record<PokemonSkillKey, string> =
  getLocalizedPokemonSkillLabels('it');

export const ALL_SKILL_LABELS: Record<SkillKey, string> =
  getLocalizedAllSkillLabels('it');

export const ATTRIBUTE_OR_TRAIT_OPTIONS: Array<{
  key: AttributeOrTraitKey;
  label: string;
}> = getLocalizedAttributeOrTraitOptions('it');

export const SKILL_CHECK_PRESETS: LocalizedSkillCheckPreset[] =
  getLocalizedSkillCheckPresets('it');

export const ARENA_REACTION_LABELS: Record<ArenaReactionKind, string> =
  Object.fromEntries(
    ARENA_REACTION_KINDS.map((kind) => [
      kind,
      getLocalizedArenaReactionLabel(kind, 'it'),
    ]),
  ) as Record<ArenaReactionKind, string>;

export const ITEM_OR_REST_LABELS: Record<MasterItemOrRestKind, string> =
  Object.fromEntries(
    ITEM_OR_REST_KINDS.map((kind) => [
      kind,
      getLocalizedItemOrRestLabel(kind, 'it'),
    ]),
  ) as Record<MasterItemOrRestKind, string>;

export const SWITCH_POKEMON_LABELS: Record<MasterSwitchKind, string> =
  Object.fromEntries(
    SWITCH_POKEMON_KINDS.map((kind) => [
      kind,
      getLocalizedSwitchPokemonLabel(kind, 'it'),
    ]),
  ) as Record<MasterSwitchKind, string>;
