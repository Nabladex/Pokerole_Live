import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { enMessages } from '../../i18n/en';
import {
  resetEnMessagesForTests,
  resetLanguageStoreForTests,
  setEnMessagesForTests,
  setLanguage,
} from '../../i18n';
import {
  ALL_SKILL_KEYS,
  ALL_SKILL_LABELS,
  ARCHETYPE_IDS,
  ARCHETYPE_OPTIONS,
  ARENA_REACTION_KINDS,
  ARENA_REACTION_LABELS,
  ATTRIBUTE_OR_TRAIT_KEYS,
  ATTRIBUTE_OR_TRAIT_OPTIONS,
  ITEM_OR_REST_KINDS,
  ITEM_OR_REST_LABELS,
  PHYSICAL_ATTR_KEYS,
  PHYSICAL_ATTRS,
  POKEMON_SKILL_KEYS,
  SKILL_CHECK_PRESET_DEFS,
  SKILL_CHECK_PRESETS,
  SKILL_LABELS,
  SWITCH_POKEMON_KINDS,
  SWITCH_POKEMON_LABELS,
  getLocalizedAllSkillLabels,
  getLocalizedArchetypeLabel,
  getLocalizedArchetypeOptions,
  getLocalizedArenaReactionLabel,
  getLocalizedAttributeOrTraitOptions,
  getLocalizedItemOrRestLabel,
  getLocalizedPhysicalAttrs,
  getLocalizedPokemonSkillLabel,
  getLocalizedPokemonSkillLabels,
  getLocalizedSkillCheckPresets,
  getLocalizedSwitchPokemonLabel,
} from './constants';

describe('master/constants bilingual helpers and backward-compatible exports', () => {
  beforeEach(() => {
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
    setEnMessagesForTests(enMessages);
  });

  afterEach(() => {
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
  });

  it('localizes wild archetype options in Italian and English', () => {
    const itOpts = getLocalizedArchetypeOptions('it');
    const enOpts = getLocalizedArchetypeOptions('en');

    expect(itOpts.map((o) => o.id)).toEqual([...ARCHETYPE_IDS]);
    expect(enOpts.map((o) => o.id)).toEqual([...ARCHETYPE_IDS]);
    expect(getLocalizedArchetypeLabel('balanced', 'it')).toBe(
      'Bilanciato (Equilibrato)',
    );
    expect(getLocalizedArchetypeLabel('balanced', 'en')).toBe(
      'Balanced (Well-Rounded)',
    );
    expect(getLocalizedArchetypeLabel('tank', 'en')).toBe(
      'Defensive (Vitality + Insight)',
    );
    expect(ARCHETYPE_OPTIONS).toEqual(itOpts);
  });

  it('localizes physical attributes and attribute/trait options via rulesLabels', () => {
    const itPhys = getLocalizedPhysicalAttrs('it');
    const enPhys = getLocalizedPhysicalAttrs('en');
    expect(itPhys.map((a) => a.key)).toEqual([...PHYSICAL_ATTR_KEYS]);
    expect(enPhys.map((a) => a.label)).toEqual([
      'Strength',
      'Dexterity',
      'Vitality',
      'Special',
      'Insight',
    ]);
    expect(PHYSICAL_ATTRS).toEqual(itPhys);

    const itTraits = getLocalizedAttributeOrTraitOptions('it');
    const enTraits = getLocalizedAttributeOrTraitOptions('en');
    expect(itTraits.map((a) => a.key)).toEqual([...ATTRIBUTE_OR_TRAIT_KEYS]);
    expect(enTraits.find((a) => a.key === 'insight')?.label).toBe('Insight');
    expect(enTraits.find((a) => a.key === 'will')?.label).toBe('Will');
    expect(ATTRIBUTE_OR_TRAIT_OPTIONS).toEqual(itTraits);
  });

  it('localizes Pokémon and Trainer skills in Italian and English', () => {
    const itPokemonSkills = getLocalizedPokemonSkillLabels('it');
    const enPokemonSkills = getLocalizedPokemonSkillLabels('en');
    expect(Object.keys(itPokemonSkills)).toEqual([...POKEMON_SKILL_KEYS]);
    expect(getLocalizedPokemonSkillLabel('brawl', 'it')).toBe('Rissa');
    expect(getLocalizedPokemonSkillLabel('brawl', 'en')).toBe('Brawl');
    expect(enPokemonSkills.charm).toBe('Allure');
    expect(SKILL_LABELS).toEqual(itPokemonSkills);

    const itAllSkills = getLocalizedAllSkillLabels('it');
    const enAllSkills = getLocalizedAllSkillLabels('en');
    expect(Object.keys(itAllSkills)).toEqual([...ALL_SKILL_KEYS]);
    expect(itAllSkills.lore).toBe('Storia');
    expect(enAllSkills.lore).toBe('Lore');
    expect(enAllSkills.crafts).toBe('Crafts');
    expect(ALL_SKILL_LABELS).toEqual(itAllSkills);
  });

  it('localizes skill check presets and request action labels in Italian and English', () => {
    const itPresets = getLocalizedSkillCheckPresets('it');
    const enPresets = getLocalizedSkillCheckPresets('en');
    expect(itPresets.map((p) => p.id)).toEqual(
      SKILL_CHECK_PRESET_DEFS.map((p) => p.id),
    );
    expect(itPresets[0].label).toBe('Allerta (Perc. + Allerta)');
    expect(enPresets[0].label).toBe('Alert (Ins. + Alert)');
    expect(enPresets[0].defaultReason).toBe('Alert Check');
    expect(SKILL_CHECK_PRESETS).toEqual(itPresets);

    for (const kind of ARENA_REACTION_KINDS) {
      expect(ARENA_REACTION_LABELS[kind]).toBe(
        getLocalizedArenaReactionLabel(kind, 'it'),
      );
      expect(getLocalizedArenaReactionLabel(kind, 'en')).toBeTruthy();
    }
    expect(getLocalizedArenaReactionLabel('dodge', 'en')).toBe('Dodge');

    for (const kind of ITEM_OR_REST_KINDS) {
      expect(ITEM_OR_REST_LABELS[kind]).toBe(
        getLocalizedItemOrRestLabel(kind, 'it'),
      );
      expect(getLocalizedItemOrRestLabel(kind, 'en')).toBeTruthy();
    }
    expect(getLocalizedItemOrRestLabel('item', 'en')).toBe('Use Item');

    for (const kind of SWITCH_POKEMON_KINDS) {
      expect(SWITCH_POKEMON_LABELS[kind]).toBe(
        getLocalizedSwitchPokemonLabel(kind, 'it'),
      );
      expect(getLocalizedSwitchPokemonLabel(kind, 'en')).toBeTruthy();
    }
    expect(getLocalizedSwitchPokemonLabel('deploy', 'en')).toBe(
      'Deploy Pokémon',
    );
  });

  it('defaults helpers to the active getLanguage() store value', () => {
    setLanguage('it');
    expect(getLocalizedArchetypeLabel('fast')).toBe(
      'Veloce (Destrezza prioritaria)',
    );
    expect(getLocalizedPokemonSkillLabel('stealth')).toBe('Furtività');
    expect(getLocalizedItemOrRestLabel('rest')).toBe('Riposo');

    setLanguage('en');
    expect(getLocalizedArchetypeLabel('fast')).toBe(
      'Fast (Dexterity priority)',
    );
    expect(getLocalizedPokemonSkillLabel('stealth')).toBe('Stealth');
    expect(getLocalizedItemOrRestLabel('rest')).toBe('Rest');
  });
});
