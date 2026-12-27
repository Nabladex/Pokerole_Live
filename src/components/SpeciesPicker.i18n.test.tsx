import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const pickerHookState = {
  forcedQuery: null as string | null,
  useStateCallIndex: 0,
};

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  return {
    ...actual,
    useSyncExternalStore: <T,>(
      subscribe: (onStoreChange: () => void) => () => void,
      getSnapshot: () => T,
    ) => actual.useSyncExternalStore(subscribe, getSnapshot, getSnapshot),
    useState: <T,>(initialState: T | (() => T)) => {
      const idx = pickerHookState.useStateCallIndex++;
      if (idx === 0 && pickerHookState.forcedQuery !== null) {
        return actual.useState(pickerHookState.forcedQuery as unknown as T);
      }
      return actual.useState(initialState);
    },
  };
});

import type { GameData } from '../hooks/useGameData';
import {
  resetEnDataOverlayForTests,
  resetEnMessagesForTests,
  resetLanguageStoreForTests,
  setEnDataOverlayForTests,
  setEnMessagesForTests,
  setLanguage,
  type GameDataEnOverlay,
} from '../i18n';
import { enMessages } from '../i18n/en';
import { itMessages, type TranslationKey } from '../i18n/it';
import type {
  AbilityData,
  PokemonSpecies,
  TypeChart,
  TypeChartEntry,
} from '../types';
import { SpeciesPicker } from './SpeciesPicker';
import speciesPickerSource from './SpeciesPicker.tsx?raw';
import { AddPokemonModal } from './team/AddPokemonModal';
import addPokemonModalSource from './team/AddPokemonModal.tsx?raw';
import type { TeamTabCtx } from './team/useTeamTabController';

function createTypeChart(): TypeChart {
  const entry = (nameIt: string, color = '#777777'): TypeChartEntry => ({
    nameIt,
    color,
    resistances: [],
    weaknesses: [],
    immunities: [],
  });

  return {
    Normal: entry('Normale'),
    Bug: entry('Coleottero', '#91a119'),
    Dark: entry('Buio'),
    Dragon: entry('Drago'),
    Electric: entry('Elettro'),
    Fairy: entry('Folletto'),
    Fight: entry('Lotta', '#ff8000'),
    Fire: entry('Fuoco', '#e62829'),
    Flying: entry('Volante'),
    Ghost: entry('Spettro'),
    Grass: entry('Erba'),
    Ground: entry('Terra'),
    Ice: entry('Ghiaccio'),
    Poison: entry('Veleno'),
    Psychic: entry('Psico'),
    Rock: entry('Roccia'),
    Steel: entry('Acciaio'),
    Water: entry('Acqua', '#2980ef'),
  };
}

function makeSpecies(
  overrides: Partial<PokemonSpecies> & Pick<PokemonSpecies, 'id' | 'dexNumber' | 'name' | 'types'>,
): PokemonSpecies {
  return {
    baseHp: 4,
    suggestedRank: 'starter',
    evolutiveStage: 'First',
    evolutionInfoIt: '',
    heightM: 0.7,
    weightKg: 10,
    attributes: {
      strength: { min: 1, max: 4 },
      dexterity: { min: 1, max: 4 },
      vitality: { min: 1, max: 4 },
      special: { min: 1, max: 4 },
      insight: { min: 1, max: 4 },
    },
    abilities: ['guts'],
    descriptionIt: 'Test species.',
    learnset: [],
    ...overrides,
  };
}

const TEST_TYPE_CHART = createTypeChart();

const TEST_POKEDEX: PokemonSpecies[] = [
  makeSpecies({
    id: 'machop',
    dexNumber: 66,
    name: 'Machop',
    types: ['Fight'],
    baseHp: 4,
    suggestedRank: 'starter',
    abilities: ['guts'],
  }),
  makeSpecies({
    id: 'squirtle',
    dexNumber: 7,
    name: 'Squirtle',
    types: ['Water'],
    baseHp: 3,
    suggestedRank: 'rookie',
    abilities: ['torrent'],
  }),
  makeSpecies({
    id: 'vulpix-alola',
    dexNumber: 37,
    name: 'Vulpix di Alola',
    types: ['Ice'],
    baseHp: 3,
    suggestedRank: 'ace',
    abilities: ['snow-cloak'],
  }),
];

const TEST_ABILITIES: AbilityData[] = [
  {
    id: 'guts',
    name: 'Guts',
    nameIt: 'Dentistretti',
    effectIt: 'Aumenta Forza di 2 quando affetto da stato alterato.',
    descriptionIt: 'Dentistretti desc',
  },
  {
    id: 'torrent',
    name: 'Torrent',
    nameIt: 'Acquaiuto',
    effectIt: 'Potenzia le mosse Acqua con PS bassi.',
    descriptionIt: 'Acquaiuto desc',
  },
];

const TEST_EN_OVERLAY: GameDataEnOverlay = {
  species: {
    'vulpix-alola': { name: 'Alolan Vulpix' },
  },
  moves: {},
  abilities: {
    guts: {
      name: 'Guts',
      effect: 'Increases Strength by 2 when afflicted with a status ailment.',
    },
    torrent: {
      name: 'Torrent',
      effect: 'Powers up Water-type moves in a pinch.',
    },
  },
  items: {},
};

function renderPicker(options: {
  pokedex?: PokemonSpecies[];
  selectedSpeciesId?: string;
  query?: string | null;
  label?: string;
} = {}): string {
  pickerHookState.useStateCallIndex = 0;
  pickerHookState.forcedQuery = options.query ?? null;
  try {
    return renderToStaticMarkup(
      createElement(SpeciesPicker, {
        pokedex: options.pokedex ?? TEST_POKEDEX,
        typeChart: TEST_TYPE_CHART,
        selectedSpeciesId: options.selectedSpeciesId ?? 'machop',
        onSelect: vi.fn(),
        idPrefix: 'i18n-picker',
        label: options.label,
      }),
    );
  } finally {
    pickerHookState.forcedQuery = null;
    pickerHookState.useStateCallIndex = 0;
  }
}

function getTypeOptionLabels(html: string): string[] {
  const selectMatch = html.match(
    /<select[^>]*id="i18n-picker-type"[^>]*>([\s\S]*?)<\/select>/,
  );
  if (!selectMatch) return [];
  return [...selectMatch[1].matchAll(/<option value="([^"]+)">([^<]+)<\/option>/g)]
    .filter((m) => m[1].length > 0)
    .map((m) => m[2]);
}

function getResultRowTexts(html: string): string[] {
  return [
    ...html.matchAll(
      /<button\b[^>]*aria-pressed="(?:true|false)"[^>]*>([\s\S]*?)<\/button>/g,
    ),
  ].map((m) => m[1]);
}

describe('SpeciesPicker and AddPokemonModal i18n (IT + EN)', () => {
  beforeEach(() => {
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
    resetEnDataOverlayForTests();
    setEnMessagesForTests(enMessages);
    setEnDataOverlayForTests(TEST_EN_OVERLAY);
  });

  afterEach(() => {
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
    resetEnDataOverlayForTests();
  });

  it('maintains 1:1 key parity and non-empty values for speciesPicker.* and team.addModal.* keys', () => {
    const prefixes = ['speciesPicker.', 'team.addModal.'] as const;
    for (const prefix of prefixes) {
      const itKeys = (Object.keys(itMessages) as TranslationKey[])
        .filter((k) => k.startsWith(prefix))
        .sort();
      const enKeys = (Object.keys(enMessages) as TranslationKey[])
        .filter((k) => k.startsWith(prefix))
        .sort();

      expect(itKeys.length).toBeGreaterThan(0);
      expect(enKeys).toEqual(itKeys);
      for (const key of itKeys) {
        expect(itMessages[key].trim().length, `itMessages[${key}]`).toBeGreaterThan(0);
        expect(enMessages[key].trim().length, `enMessages[${key}]`).toBeGreaterThan(0);
      }
    }
  });

  it('uses i18n helpers and removes hardcoded Italian collation and RANK_CONFIGS.nameIt', () => {
    expect(speciesPickerSource).toContain('useI18n');
    expect(speciesPickerSource).toContain('compareLocalizedText');
    expect(speciesPickerSource).toContain('getLocalizedSpeciesName');
    expect(speciesPickerSource).toContain('getLocalizedTypeLabel');
    expect(speciesPickerSource).toContain('getLocalizedRankLabel');
    expect(speciesPickerSource).not.toMatch(/\.localeCompare\([^)]*['"]it/);
    expect(speciesPickerSource).not.toContain('RANK_CONFIGS');

    expect(addPokemonModalSource).toContain('useI18n');
    expect(addPokemonModalSource).toContain('getLocalizedSpeciesName');
    expect(addPokemonModalSource).toContain('getLocalizedRankLabel');
    expect(addPokemonModalSource).toContain('getLocalizedAbilityName');
    expect(addPokemonModalSource).toContain('getLocalizedAbilityEffect');
    expect(addPokemonModalSource).not.toContain('RANK_CONFIGS');
    expect(addPokemonModalSource).not.toContain('.nameIt');
    expect(addPokemonModalSource).not.toContain('.effectIt');
  });

  it('renders SpeciesPicker labels, badges, and collation in Italian and English', () => {
    setLanguage('it');
    const itHtml = renderPicker({ selectedSpeciesId: 'vulpix-alola' });
    expect(itHtml).toContain('Specie Pokémon');
    expect(itHtml).toContain('Cerca nome, #numero o tipo...');
    expect(itHtml).toContain('Tutti i Tipi');
    expect(itHtml).toContain('Tutti i Ranghi');
    expect(itHtml).toContain('Filtra per Tipo');
    expect(itHtml).toContain('Filtra per Rango suggerito');
    expect(itHtml).toContain('Risultati specie Pokédex');
    expect(itHtml).toContain('PS 3');
    expect(itHtml).toContain('Vulpix di Alola');
    expect(itHtml).toContain('>Iniziale</option>');
    expect(itHtml).toContain('>Principiante</option>');
    expect(itHtml).toContain('>Asso</option>');

    const itTypes = getTypeOptionLabels(itHtml);
    // In Italian: Acciaio < Acqua < Buio < Coleottero < ... < Fuoco < ... < Lotta
    expect(itTypes.indexOf('Acqua')).toBeLessThan(itTypes.indexOf('Coleottero'));
    expect(itTypes.indexOf('Coleottero')).toBeLessThan(itTypes.indexOf('Lotta'));

    setLanguage('en');
    const enHtml = renderPicker({ selectedSpeciesId: 'vulpix-alola' });
    expect(enHtml).toContain('Pokémon Species');
    expect(enHtml).toContain('Search name, #number, or type...');
    expect(enHtml).toContain('All Types');
    expect(enHtml).toContain('All Ranks');
    expect(enHtml).toContain('Filter by Type');
    expect(enHtml).toContain('Filter by Suggested Rank');
    expect(enHtml).toContain('Pokédex species results');
    expect(enHtml).toContain('HP 3');
    expect(enHtml).toContain('Alolan Vulpix');
    expect(enHtml).toContain('>Starter</option>');
    expect(enHtml).toContain('>Rookie</option>');
    expect(enHtml).toContain('>Ace</option>');
    expect(enHtml).not.toContain('Tutti i Tipi');
    expect(enHtml).not.toContain('Tutti i Ranghi');
    expect(enHtml).not.toContain('PS 3');

    const enTypes = getTypeOptionLabels(enHtml);
    // In English: Bug < Fighting < Fire < Water
    expect(enTypes.indexOf('Bug')).toBeLessThan(enTypes.indexOf('Fighting'));
    expect(enTypes.indexOf('Fighting')).toBeLessThan(enTypes.indexOf('Fire'));
    expect(enTypes.indexOf('Fire')).toBeLessThan(enTypes.indexOf('Water'));
  });

  it('filters SpeciesPicker by localized English type, canonical type, Italian type, localized species name, and Dex number', () => {
    setLanguage('en');

    // Localized English type label ("Fighting" -> canonical "Fight")
    const fightingHtml = renderPicker({ query: 'Fighting' });
    const fightingRows = getResultRowTexts(fightingHtml);
    expect(fightingRows).toHaveLength(1);
    expect(fightingRows[0]).toContain('Machop');

    // Canonical type key ("Fight")
    const fightCanonicalHtml = renderPicker({ query: 'Fight' });
    expect(getResultRowTexts(fightCanonicalHtml)).toHaveLength(1);

    // Italian type label ("Lotta") still matches in English mode
    const lottaHtml = renderPicker({ query: 'Lotta' });
    expect(getResultRowTexts(lottaHtml)).toHaveLength(1);
    expect(getResultRowTexts(lottaHtml)[0]).toContain('Machop');

    // Localized species name from EN overlay ("Alolan Vulpix")
    const alolanHtml = renderPicker({ query: 'Alolan' });
    const alolanRows = getResultRowTexts(alolanHtml);
    expect(alolanRows).toHaveLength(1);
    expect(alolanRows[0]).toContain('Alolan Vulpix');

    // Canonical species name ("di Alola") still matches
    const canonicalNameHtml = renderPicker({ query: 'di Alola' });
    expect(getResultRowTexts(canonicalNameHtml)).toHaveLength(1);

    // Dex number with leading #
    const dexHtml = renderPicker({ query: '#007' });
    const dexRows = getResultRowTexts(dexHtml);
    expect(dexRows).toHaveLength(1);
    expect(dexRows[0]).toContain('Squirtle');

    // Empty state and reset filters button in English
    const emptyHtml = renderPicker({ query: 'zzzz-no-match' });
    expect(emptyHtml).toContain('No Pokémon match the selected filters.');
    expect(emptyHtml).toContain('aria-label="Reset species filters"');
    expect(emptyHtml).toContain('title="Reset filters"');
  });

  it('renders localized pagination button when results exceed PAGE_SIZE', () => {
    const largePokedex: PokemonSpecies[] = Array.from({ length: 65 }, (_, i) =>
      makeSpecies({
        id: `sp-${i + 1}`,
        dexNumber: i + 1,
        name: `Species ${i + 1}`,
        types: ['Normal'],
      }),
    );

    setLanguage('it');
    const itHtml = renderPicker({
      pokedex: largePokedex,
      selectedSpeciesId: 'sp-1',
    });
    expect(itHtml).toContain('Mostra altri (+5, rimangono 5)');

    setLanguage('en');
    const enHtml = renderPicker({
      pokedex: largePokedex,
      selectedSpeciesId: 'sp-1',
    });
    expect(enHtml).toContain('Show more (+5, 5 remaining)');
  });

  it('renders AddPokemonModal in Italian and English with localized species, ranks, and abilities', () => {
    const data: GameData = {
      pokedex: TEST_POKEDEX,
      speciesMap: Object.fromEntries(TEST_POKEDEX.map((sp) => [sp.id, sp])),
      moves: [],
      movesMap: {},
      abilities: TEST_ABILITIES,
      abilitiesMap: Object.fromEntries(TEST_ABILITIES.map((ab) => [ab.id, ab])),
      items: [],
      itemsMap: {},
      typeChart: TEST_TYPE_CHART,
    };

    const ctx = {
      addDialogRef: { current: null },
      addTitleId: 'add-modal-title',
      handleCreatePokemon: vi.fn(),
      newAbilityId: 'guts',
      newNickname: '',
      newRank: 'starter',
      newSpeciesId: 'machop',
      setAddModalOpen: vi.fn(),
      setNewAbilityId: vi.fn(),
      setNewNickname: vi.fn(),
      setNewRank: vi.fn(),
      setNewSpeciesId: vi.fn(),
    } as unknown as TeamTabCtx;

    setLanguage('it');
    pickerHookState.useStateCallIndex = 0;
    const itHtml = renderToStaticMarkup(
      createElement(AddPokemonModal, { ctx, data }),
    );
    expect(itHtml).toContain('Aggiungi Pokémon dal Pokédex');
    expect(itHtml).toContain('aria-label="Chiudi finestra"');
    expect(itHtml).toContain('Soprannome (opzionale)');
    expect(itHtml).toContain('Rango Iniziale');
    expect(itHtml).toContain('Abilità');
    expect(itHtml).toContain('Dentistretti');
    expect(itHtml).toContain('Aumenta Forza di 2 quando affetto da stato alterato.');
    expect(itHtml).toContain('Annulla');
    expect(itHtml).toContain('Aggiungi in Squadra');

    setLanguage('en');
    pickerHookState.useStateCallIndex = 0;
    const enHtml = renderToStaticMarkup(
      createElement(AddPokemonModal, {
        ctx: {
          ...ctx,
          newSpeciesId: 'vulpix-alola',
        } as unknown as TeamTabCtx,
        data,
      }),
    );
    expect(enHtml).toContain('Add Pokémon from Pokédex');
    expect(enHtml).toContain('aria-label="Close dialog"');
    expect(enHtml).toContain('Species');
    expect(enHtml).toContain('Nickname (optional)');
    expect(enHtml).toContain('placeholder="Alolan Vulpix"');
    expect(enHtml).toContain('Starting Rank');
    expect(enHtml).toContain('>Starter</option>');
    expect(enHtml).toContain('>Champion</option>');
    expect(enHtml).toContain('Ability');
    expect(enHtml).toContain(
      'Increases Strength by 2 when afflicted with a status ailment.',
    );
    expect(enHtml).toContain('Cancel');
    expect(enHtml).toContain('Add to Team');
    expect(enHtml).not.toContain('Aggiungi Pokémon dal Pokédex');
    expect(enHtml).not.toContain('Soprannome (opzionale)');
    expect(enHtml).not.toContain('Rango Iniziale');
    expect(enHtml).not.toContain('Aggiungi in Squadra');
  });
});
