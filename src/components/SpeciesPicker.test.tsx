import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { PokemonSpecies, PokemonType, TypeChart, TypeChartEntry } from '../types';
import { SpeciesPicker } from './SpeciesPicker';

const ALL_TYPES: PokemonType[] = [
  'Normal',
  'Bug',
  'Dark',
  'Dragon',
  'Electric',
  'Fairy',
  'Fight',
  'Fire',
  'Flying',
  'Ghost',
  'Grass',
  'Ground',
  'Ice',
  'Poison',
  'Psychic',
  'Rock',
  'Steel',
  'Water',
];

function createTypeChart(): TypeChart {
  const defaultEntry = (nameIt: string, color = '#777777'): TypeChartEntry => ({
    nameIt,
    color,
    resistances: [],
    weaknesses: [],
    immunities: [],
  });

  const overrides: Partial<Record<PokemonType, TypeChartEntry>> = {
    Bug: defaultEntry('Coleottero', '#91a119'),
    Poison: defaultEntry('Veleno', '#9141cb'),
    Flying: defaultEntry('Volante', '#81b9ef'),
  };

  return Object.fromEntries(
    ALL_TYPES.map((type) => [type, overrides[type] ?? defaultEntry(type)]),
  ) as TypeChart;
}

const TEST_TYPE_CHART = createTypeChart();

const TEST_POKEDEX: PokemonSpecies[] = [
  {
    id: 'weedle',
    dexNumber: 13,
    name: 'Weedle',
    types: ['Bug', 'Poison'],
    baseHp: 3,
    suggestedRank: 'starter',
    evolutiveStage: 'First',
    evolutionInfoIt: 'Evolve in Kakuna',
    heightM: 0.3,
    weightKg: 3.2,
    attributes: {
      strength: { min: 1, max: 3 },
      dexterity: { min: 1, max: 3 },
      vitality: { min: 1, max: 3 },
      special: { min: 1, max: 2 },
      insight: { min: 1, max: 2 },
    },
    abilities: ['Shield Dust'],
    descriptionIt: 'Pokémon Millepiedi.',
    learnset: [],
  },
  {
    id: 'butterfree',
    dexNumber: 12,
    name: 'Butterfree',
    types: ['Bug', 'Flying'],
    baseHp: 4,
    suggestedRank: 'standard',
    evolutiveStage: 'Final',
    evolutionInfoIt: 'Stadio finale',
    heightM: 1.1,
    weightKg: 32,
    attributes: {
      strength: { min: 1, max: 3 },
      dexterity: { min: 2, max: 4 },
      vitality: { min: 1, max: 3 },
      special: { min: 2, max: 5 },
      insight: { min: 2, max: 4 },
    },
    abilities: ['Compound Eyes'],
    descriptionIt: 'Pokémon Farfalla.',
    learnset: [],
  },
];

describe('SpeciesPicker mobile badge wrapping', () => {
  it('applies min-w-0, max-w-full, and flex-wrap without unconditional shrink-0 on result row badge containers', () => {
    const html = renderToStaticMarkup(
      <SpeciesPicker
        pokedex={TEST_POKEDEX}
        typeChart={TEST_TYPE_CHART}
        selectedSpeciesId="weedle"
        onSelect={vi.fn()}
        idPrefix="test-picker"
      />,
    );

    const rowButtons = [
      ...html.matchAll(/<button\b[^>]*aria-pressed="(?:true|false)"[^>]*>([\s\S]*?)<\/button>/g),
    ];
    expect(rowButtons).toHaveLength(TEST_POKEDEX.length);

    for (const [, buttonInnerHtml] of rowButtons) {
      const badgeContainerMatch = buttonInnerHtml.match(
        /<div class="([^"]*)">(?:(?!<div\b)[\s\S])*?(?:Coleottero|Veleno|Volante)(?:(?!<div\b)[\s\S])*?<\/div>$/,
      );
      expect(badgeContainerMatch).not.toBeNull();

      const tokens = badgeContainerMatch![1].split(/\s+/);
      expect(tokens).toContain('min-w-0');
      expect(tokens).toContain('max-w-full');
      expect(tokens).toContain('flex-wrap');
      expect(tokens).toContain('sm:shrink-0');
      expect(tokens).not.toContain('shrink-0');
    }
  });

  it('bounds the selected preview badge container with min-w-0, max-w-full, and flex-wrap', () => {
    const html = renderToStaticMarkup(
      <SpeciesPicker
        pokedex={TEST_POKEDEX}
        typeChart={TEST_TYPE_CHART}
        selectedSpeciesId="weedle"
        onSelect={vi.fn()}
        idPrefix="test-picker"
      />,
    );

    const previewBadgeContainerMatch = html.match(
      /<div class="([^"]*)">(?:(?!<div\b)[\s\S])*?PS 3<\/span><\/div>/,
    );
    expect(previewBadgeContainerMatch).not.toBeNull();

    const tokens = previewBadgeContainerMatch![1].split(/\s+/);
    expect(tokens).toContain('min-w-0');
    expect(tokens).toContain('max-w-full');
    expect(tokens).toContain('flex-wrap');
    expect(tokens).not.toContain('shrink-0');
  });
});
