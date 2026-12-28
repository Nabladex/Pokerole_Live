import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  COVER_CONFIGS,
  ENV_CHALLENGE_CONFIGS,
  HAZARD_LABELS_IT,
  POKEROLE_NATURES_IT,
  SCENE_ENVIRONMENT_LABELS_IT,
  SCREEN_LABELS_IT,
  TIME_OF_DAY_LABELS_IT,
  TRANSFORMATION_LABELS_IT,
} from '../engine';
import { MODIFIER_LABELS_IT } from '../components/arena/helpers';
import {
  COVER_LABELS,
  ENV_CHALLENGE_EFFECTS,
  ENV_CHALLENGE_LABELS,
  HAZARD_LABELS,
  MOVE_CATEGORY_LABELS,
  MOVE_TARGET_LABELS,
  NATURE_LABELS,
  RANK_LABELS,
  SCENE_ENVIRONMENT_LABELS,
  SCREEN_LABELS,
  STAT_MODIFIER_LABELS,
  STATUS_LABELS,
  TERRAIN_LABELS,
  TIME_OF_DAY_LABELS,
  TRADE_EVOLUTION_ITEM_LABELS,
  TRANSFORMATION_LABELS,
  VITAMIN_TARGET_LABELS,
  WEATHER_LABELS,
  getLocalizedCoverLabel,
  getLocalizedEnvChallengeEffect,
  getLocalizedEnvChallengeLabel,
  getLocalizedHazardLabel,
  getLocalizedMoveCategoryLabel,
  getLocalizedMoveTargetLabel,
  getLocalizedNatureLabel,
  getLocalizedRankLabel,
  getLocalizedSceneEnvironmentLabel,
  getLocalizedScreenLabel,
  getLocalizedStatModifierLabel,
  getLocalizedStatusLabel,
  getLocalizedTerrainLabel,
  getLocalizedTimeOfDayLabel,
  getLocalizedTradeEvolutionItemLabel,
  getLocalizedTransformationLabel,
  getLocalizedVitaminTargetLabel,
  getLocalizedWeatherLabel,
  resetLanguageStoreForTests,
  setLanguage,
} from './index';

describe('rulesLabels bilingual rule domains', () => {
  beforeEach(() => {
    resetLanguageStoreForTests();
  });

  afterEach(() => {
    resetLanguageStoreForTests();
  });

  it('covers TIME_OF_DAY_LABELS in Italian and English', () => {
    for (const [key, itLabel] of Object.entries(TIME_OF_DAY_LABELS_IT)) {
      expect(getLocalizedTimeOfDayLabel(key, 'it')).toBe(itLabel);
      expect(TIME_OF_DAY_LABELS[key as keyof typeof TIME_OF_DAY_LABELS].en).toBeTruthy();
    }
    expect(getLocalizedTimeOfDayLabel('day', 'en')).toBe('Day');
    expect(getLocalizedTimeOfDayLabel('night', 'en')).toBe('Night');
  });

  it('covers SCENE_ENVIRONMENT_LABELS in Italian and English', () => {
    for (const [key, itLabel] of Object.entries(SCENE_ENVIRONMENT_LABELS_IT)) {
      expect(getLocalizedSceneEnvironmentLabel(key, 'it')).toBe(itLabel);
      expect(
        SCENE_ENVIRONMENT_LABELS[key as keyof typeof SCENE_ENVIRONMENT_LABELS].en,
      ).toBeTruthy();
    }
    expect(getLocalizedSceneEnvironmentLabel('open', 'en')).toBe('Open');
    expect(getLocalizedSceneEnvironmentLabel('cave', 'en')).toBe('Cave');
    expect(getLocalizedSceneEnvironmentLabel('water', 'en')).toBe('Water');
  });

  it('covers HAZARD_LABELS in Italian and English', () => {
    for (const [key, itLabel] of Object.entries(HAZARD_LABELS_IT)) {
      expect(getLocalizedHazardLabel(key, 'it')).toBe(itLabel);
      expect(HAZARD_LABELS[key as keyof typeof HAZARD_LABELS].en).toBeTruthy();
    }
    expect(getLocalizedHazardLabel('stealth-rock', 'en')).toBe('Stealth Rock');
    expect(getLocalizedHazardLabel('spikes', 'en')).toBe('Spikes');
    expect(getLocalizedHazardLabel('toxic-spikes', 'en')).toBe('Toxic Spikes');
    expect(getLocalizedHazardLabel('sticky-web', 'en')).toBe('Sticky Web');
  });

  it('covers SCREEN_LABELS in Italian and English', () => {
    for (const [key, itLabel] of Object.entries(SCREEN_LABELS_IT)) {
      expect(getLocalizedScreenLabel(key, 'it')).toBe(itLabel);
      expect(SCREEN_LABELS[key as keyof typeof SCREEN_LABELS].en).toBeTruthy();
    }
    expect(getLocalizedScreenLabel('reflect', 'en')).toBe('Reflect (−1 Phys.)');
    expect(getLocalizedScreenLabel('light-screen', 'en')).toBe(
      'Light Screen (−1 Spec.)',
    );
    expect(getLocalizedScreenLabel('aurora-veil', 'en')).toBe(
      'Aurora Veil (−1 All)',
    );
  });

  it('covers COVER_LABELS in Italian and English with exact COVER_CONFIGS parity', () => {
    const coverKeys = Object.keys(COVER_CONFIGS) as Array<
      keyof typeof COVER_CONFIGS
    >;
    expect(Object.keys(COVER_LABELS)).toHaveLength(coverKeys.length);
    for (const key of coverKeys) {
      expect(getLocalizedCoverLabel(key, 'it')).toBe(COVER_CONFIGS[key].labelIt);
      expect(COVER_LABELS[key].en.trim().length).toBeGreaterThan(0);
    }
    expect(getLocalizedCoverLabel('none', 'en')).toBe('No Cover');
    expect(getLocalizedCoverLabel('quarter', 'en')).toBe('1/4 Cover (+1 Def)');
    expect(getLocalizedCoverLabel('half', 'en')).toBe('1/2 Cover (+2 Def)');
    expect(getLocalizedCoverLabel('threeQuarters', 'en')).toBe(
      '3/4 Cover (+3 Def)',
    );
    expect(getLocalizedCoverLabel('full', 'en')).toBe('Full Cover (Block)');
  });

  it('covers ENV_CHALLENGE_LABELS and ENV_CHALLENGE_EFFECTS in Italian and English with exact ENV_CHALLENGE_CONFIGS parity', () => {
    const envKeys = Object.keys(ENV_CHALLENGE_CONFIGS) as Array<
      keyof typeof ENV_CHALLENGE_CONFIGS
    >;
    expect(Object.keys(ENV_CHALLENGE_LABELS)).toHaveLength(envKeys.length);
    expect(Object.keys(ENV_CHALLENGE_EFFECTS)).toHaveLength(envKeys.length);
    for (const key of envKeys) {
      expect(getLocalizedEnvChallengeLabel(key, 'it')).toBe(
        ENV_CHALLENGE_CONFIGS[key].labelIt,
      );
      expect(getLocalizedEnvChallengeEffect(key, 'it')).toBe(
        ENV_CHALLENGE_CONFIGS[key].effectIt,
      );
      expect(ENV_CHALLENGE_LABELS[key].en.trim().length).toBeGreaterThan(0);
      expect(ENV_CHALLENGE_EFFECTS[key].en.trim().length).toBeGreaterThan(0);
    }
    expect(getLocalizedEnvChallengeLabel('none', 'en')).toBe(
      'No Environmental Challenge',
    );
    expect(getLocalizedEnvChallengeLabel('fog-darkness', 'en')).toBe(
      'Fog / Darkness',
    );
    expect(getLocalizedEnvChallengeEffect('fog-darkness', 'en')).toBe(
      'Reduced visibility: all Moves have Low Accuracy 1 (GM override available).',
    );
    expect(getLocalizedEnvChallengeLabel('pokemon-graveyard', 'en')).toBe(
      'Pokémon Graveyard',
    );
    expect(getLocalizedEnvChallengeEffect('minefield', 'en')).toBe(
      'Explosive traps: a Pokémon entering the Field takes 1 Neutral Damage (GM override available).',
    );
  });

  it('covers TRANSFORMATION_LABELS in Italian and English', () => {
    for (const [key, itLabel] of Object.entries(TRANSFORMATION_LABELS_IT)) {
      expect(getLocalizedTransformationLabel(key, 'it')).toBe(itLabel);
      expect(
        TRANSFORMATION_LABELS[key as keyof typeof TRANSFORMATION_LABELS].en,
      ).toBeTruthy();
    }
    expect(getLocalizedTransformationLabel('none', 'en')).toBe(
      'No Transformation',
    );
    expect(getLocalizedTransformationLabel('mega', 'en')).toBe('Mega Evolution');
    expect(getLocalizedTransformationLabel('dynamax', 'en')).toBe('Dynamax');
    expect(getLocalizedTransformationLabel('gigamax', 'en')).toBe('Gigantamax');
    expect(getLocalizedTransformationLabel('terastallize', 'en')).toBe(
      'Terastallization',
    );
  });

  it('covers all 25 Pokérole natures with canonical Italian keys and unique English names', () => {
    expect(Object.keys(NATURE_LABELS)).toHaveLength(25);
    const englishNames = new Set<string>();
    for (const natureKey of POKEROLE_NATURES_IT) {
      expect(getLocalizedNatureLabel(natureKey, 'it')).toBe(natureKey);
      const en = getLocalizedNatureLabel(natureKey, 'en');
      expect(en).toBeTruthy();
      englishNames.add(en);
    }
    expect(englishNames.size).toBe(25);
    expect(getLocalizedNatureLabel('Audace', 'en')).toBe('Brave');
    expect(getLocalizedNatureLabel('Allegra', 'en')).toBe('Jolly');
    expect(getLocalizedNatureLabel('Decisa', 'en')).toBe('Adamant');
    expect(getLocalizedNatureLabel('Modesta', 'en')).toBe('Modest');
    expect(getLocalizedNatureLabel('Timida', 'en')).toBe('Timid');
    expect(getLocalizedNatureLabel('Vivace', 'en')).toBe('Sassy');
  });

  it('covers VITAMIN_TARGET_LABELS in Italian and English', () => {
    const expected: Record<keyof typeof VITAMIN_TARGET_LABELS, [string, string]> = {
      hp: ['PS Base', 'Base HP'],
      strength: ['Forza', 'Strength'],
      dexterity: ['Destrezza', 'Dexterity'],
      vitality: ['Vitalità', 'Vitality'],
      special: ['Speciale', 'Special'],
      insight: ['Percezione', 'Insight'],
      defense: ['Difesa', 'Defense'],
      spDefense: ['Difesa Speciale', 'Special Defense'],
      will: ['Volontà (PV Max)', 'Will (Max Will)'],
    };
    for (const [key, [itLabel, enLabel]] of Object.entries(expected)) {
      expect(getLocalizedVitaminTargetLabel(key, 'it')).toBe(itLabel);
      expect(getLocalizedVitaminTargetLabel(key, 'en')).toBe(enLabel);
    }
  });

  it('covers MOVE_TARGET_LABELS in Italian and English', () => {
    const expected: Record<keyof typeof MOVE_TARGET_LABELS, [string, string]> = {
      single: ['Singolo', 'Single'],
      allFoes: ['Tutti i nemici', 'All Foes'],
      self: ['Sé stesso', 'Self'],
      ally: ['Alleato', 'Ally'],
      allies: ['Alleati', 'Allies'],
      area: ['Area', 'Area'],
      battlefield: ['Campo', 'Battlefield'],
    };
    for (const [key, [itLabel, enLabel]] of Object.entries(expected)) {
      expect(getLocalizedMoveTargetLabel(key, 'it')).toBe(itLabel);
      expect(getLocalizedMoveTargetLabel(key, 'en')).toBe(enLabel);
    }
  });

  it('covers STAT_MODIFIER_LABELS in Italian and English', () => {
    for (const [key, itLabel] of Object.entries(MODIFIER_LABELS_IT)) {
      expect(getLocalizedStatModifierLabel(key, 'it')).toBe(itLabel);
      expect(
        STAT_MODIFIER_LABELS[key as keyof typeof STAT_MODIFIER_LABELS].en,
      ).toBeTruthy();
    }
    expect(getLocalizedStatModifierLabel('strength', 'en')).toBe('Strength');
    expect(getLocalizedStatModifierLabel('special', 'en')).toBe('Special');
    expect(getLocalizedStatModifierLabel('dexterity', 'en')).toBe('Dexterity');
    expect(getLocalizedStatModifierLabel('defense', 'en')).toBe('Defense');
    expect(getLocalizedStatModifierLabel('spDefense', 'en')).toBe('Sp. Def.');
    expect(getLocalizedStatModifierLabel('accuracy', 'en')).toBe('Accuracy');
  });

  it('covers TRADE_EVOLUTION_ITEM_LABELS in Italian and English', () => {
    expect(Object.keys(TRADE_EVOLUTION_ITEM_LABELS)).toHaveLength(14);
    expect(getLocalizedTradeEvolutionItemLabel('metalcoperta', 'it')).toBe(
      'Metalcoperta',
    );
    expect(getLocalizedTradeEvolutionItemLabel('metalcoperta', 'en')).toBe(
      'Metal Coat',
    );
    expect(getLocalizedTradeEvolutionItemLabel('roccia-di-re', 'en')).toBe(
      "King's Rock",
    );
    expect(getLocalizedTradeEvolutionItemLabel('elettrorizzatore', 'en')).toBe(
      'Electirizer',
    );
    expect(getLocalizedTradeEvolutionItemLabel('magmatore', 'en')).toBe(
      'Magmarizer',
    );
    expect(getLocalizedTradeEvolutionItemLabel('copertura', 'en')).toBe(
      'Protector',
    );
    expect(getLocalizedTradeEvolutionItemLabel('dubbiodisco', 'en')).toBe(
      'Dubious Disc',
    );
    expect(getLocalizedTradeEvolutionItemLabel('squama-drago', 'en')).toBe(
      'Dragon Scale',
    );
    expect(getLocalizedTradeEvolutionItemLabel('upgrade', 'en')).toBe('Upgrade');
    expect(getLocalizedTradeEvolutionItemLabel('dente-abissi', 'en')).toBe(
      'Deep Sea Tooth',
    );
    expect(getLocalizedTradeEvolutionItemLabel('squama-abissi', 'en')).toBe(
      'Deep Sea Scale',
    );
    expect(getLocalizedTradeEvolutionItemLabel('squama-bella', 'en')).toBe(
      'Prism Scale',
    );
    expect(getLocalizedTradeEvolutionItemLabel('bustina-aromi', 'en')).toBe(
      'Sachet',
    );
    expect(getLocalizedTradeEvolutionItemLabel('dolcespuma', 'en')).toBe(
      'Whipped Dream',
    );
    expect(getLocalizedTradeEvolutionItemLabel('terrorpanno', 'en')).toBe(
      'Reaper Cloth',
    );
  });

  it('defaults lang to active getLanguage() store value', () => {
    setLanguage('it');
    expect(getLocalizedTimeOfDayLabel('night')).toBe('Notte');
    expect(getLocalizedNatureLabel('Audace')).toBe('Audace');
    expect(getLocalizedHazardLabel('stealth-rock')).toBe('Levitoroccia');
    expect(getLocalizedCoverLabel('half')).toBe('Riparo 1/2 (+2 Dif)');
    expect(getLocalizedEnvChallengeLabel('minefield')).toBe('Campo Minato');
    expect(getLocalizedEnvChallengeEffect('minefield')).toBe(
      ENV_CHALLENGE_CONFIGS.minefield.effectIt,
    );

    setLanguage('en');
    expect(getLocalizedTimeOfDayLabel('night')).toBe('Night');
    expect(getLocalizedNatureLabel('Audace')).toBe('Brave');
    expect(getLocalizedHazardLabel('stealth-rock')).toBe('Stealth Rock');
    expect(getLocalizedCoverLabel('half')).toBe('1/2 Cover (+2 Def)');
    expect(getLocalizedEnvChallengeLabel('minefield')).toBe('Minefield');
    expect(getLocalizedEnvChallengeEffect('minefield')).toBe(
      'Explosive traps: a Pokémon entering the Field takes 1 Neutral Damage (GM override available).',
    );
  });

  it('falls back safely to raw key or empty string for unknown or empty inputs', () => {
    expect(getLocalizedTimeOfDayLabel('twilight', 'en')).toBe('twilight');
    expect(getLocalizedSceneEnvironmentLabel('volcano', 'en')).toBe('volcano');
    expect(getLocalizedHazardLabel('unknown-hazard', 'en')).toBe(
      'unknown-hazard',
    );
    expect(getLocalizedScreenLabel('unknown-screen', 'en')).toBe(
      'unknown-screen',
    );
    expect(getLocalizedCoverLabel('unknown-cover', 'en')).toBe('unknown-cover');
    expect(getLocalizedEnvChallengeLabel('unknown-env', 'en')).toBe(
      'unknown-env',
    );
    expect(getLocalizedEnvChallengeEffect('unknown-env', 'en')).toBe(
      'unknown-env',
    );
    expect(getLocalizedCoverLabel('', 'en')).toBe('');
    expect(getLocalizedEnvChallengeLabel('', 'en')).toBe('');
    expect(getLocalizedEnvChallengeEffect('', 'en')).toBe('');
    expect(getLocalizedTransformationLabel('ultra-burst', 'en')).toBe(
      'ultra-burst',
    );
    expect(getLocalizedNatureLabel('CustomNature', 'en')).toBe('CustomNature');
    expect(getLocalizedVitaminTargetLabel('customStat', 'en')).toBe(
      'customStat',
    );
    expect(getLocalizedMoveTargetLabel('customTarget', 'en')).toBe(
      'customTarget',
    );
    expect(getLocalizedStatModifierLabel('customMod', 'en')).toBe('customMod');
    expect(getLocalizedTradeEvolutionItemLabel('custom-item', 'en')).toBe(
      'custom-item',
    );
    expect(getLocalizedNatureLabel('', 'en')).toBe('');
  });

  it('covers shared battle enum getters (status, terrain, weather, move category, rank) in IT and EN', () => {
    for (const [key, entry] of Object.entries(STATUS_LABELS)) {
      expect(getLocalizedStatusLabel(key, 'it')).toBe(entry.it);
      expect(getLocalizedStatusLabel(key, 'en')).toBe(entry.en);
    }
    for (const [key, entry] of Object.entries(TERRAIN_LABELS)) {
      expect(getLocalizedTerrainLabel(key, 'it')).toBe(entry.it);
      expect(getLocalizedTerrainLabel(key, 'en')).toBe(entry.en);
    }
    for (const [key, entry] of Object.entries(WEATHER_LABELS)) {
      expect(getLocalizedWeatherLabel(key, 'it')).toBe(entry.it);
      expect(getLocalizedWeatherLabel(key, 'en')).toBe(entry.en);
    }
    for (const [key, entry] of Object.entries(MOVE_CATEGORY_LABELS)) {
      expect(getLocalizedMoveCategoryLabel(key, 'it')).toBe(entry.it);
      expect(getLocalizedMoveCategoryLabel(key, 'en')).toBe(entry.en);
    }
    for (const [key, entry] of Object.entries(RANK_LABELS)) {
      expect(getLocalizedRankLabel(key, 'it')).toBe(entry.it);
      expect(getLocalizedRankLabel(key, 'en')).toBe(entry.en);
    }
  });
});
