import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { POKEROLE_NATURES_IT } from '../engine';
import {
  NATURE_LABELS,
  getLocalizedNatureLabel,
  resetLanguageStoreForTests,
  setLanguage,
} from './index';

const EXPECTED_NATURE_EN: Record<string, string> = {
  Allegra: 'Jolly',
  Ardente: 'Rash',
  Ardita: 'Hardy',
  Audace: 'Brave',
  Birbona: 'Naughty',
  Calma: 'Calm',
  Cauta: 'Careful',
  Decisa: 'Adamant',
  Docile: 'Docile',
  Fiacca: 'Lax',
  Furba: 'Quirky',
  Gentile: 'Gentle',
  Ingenua: 'Naive',
  Lesta: 'Hasty',
  Mite: 'Mild',
  Modesta: 'Modest',
  Placida: 'Relaxed',
  Quieta: 'Quiet',
  Ritrosa: 'Bashful',
  Scaltra: 'Impish',
  Schiva: 'Lonely',
  Seria: 'Serious',
  Sicura: 'Bold',
  Timida: 'Timid',
  Vivace: 'Sassy',
};

describe('NATURE_LABELS and getLocalizedNatureLabel', () => {
  beforeEach(() => {
    resetLanguageStoreForTests();
  });

  afterEach(() => {
    resetLanguageStoreForTests();
  });

  it('maps every canonical Italian key in POKEROLE_NATURES_IT to official IT and EN labels', () => {
    expect(Object.keys(NATURE_LABELS).sort()).toEqual(
      [...POKEROLE_NATURES_IT].sort(),
    );

    const englishLabels = new Set<string>();
    for (const key of POKEROLE_NATURES_IT) {
      expect(getLocalizedNatureLabel(key, 'it')).toBe(key);
      const enLabel = getLocalizedNatureLabel(key, 'en');
      expect(enLabel).toBe(EXPECTED_NATURE_EN[key]);
      englishLabels.add(enLabel);
    }

    expect(englishLabels.size).toBe(25);
  });

  it('defaults to the active language in the i18n store when lang is omitted', () => {
    setLanguage('it');
    expect(getLocalizedNatureLabel('Decisa')).toBe('Decisa');
    expect(getLocalizedNatureLabel('Schiva')).toBe('Schiva');

    setLanguage('en');
    expect(getLocalizedNatureLabel('Decisa')).toBe('Adamant');
    expect(getLocalizedNatureLabel('Schiva')).toBe('Lonely');
  });

  it('handles unknown keys, empty strings, and prototype property names safely', () => {
    expect(getLocalizedNatureLabel('', 'en')).toBe('');
    expect(getLocalizedNatureLabel('', 'it')).toBe('');
    expect(getLocalizedNatureLabel('UnknownNature', 'en')).toBe('UnknownNature');
    expect(getLocalizedNatureLabel('constructor', 'en')).toBe('constructor');
    expect(getLocalizedNatureLabel('toString', 'en')).toBe('toString');
  });
});
