import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  return {
    ...actual,
    useSyncExternalStore: <T,>(
      subscribe: (onStoreChange: () => void) => () => void,
      getSnapshot: () => T,
    ) => actual.useSyncExternalStore(subscribe, getSnapshot, getSnapshot),
  };
});

import { getTypeEffectiveness } from '../../engine/combat';
import type { GameData } from '../../hooks/useGameData';
import {
  resetEnMessagesForTests,
  resetLanguageStoreForTests,
  setEnMessagesForTests,
  setLanguage,
  translate,
} from '../../i18n';
import { enMessages } from '../../i18n/en';
import type {
  AbilityData,
  MoveData,
  PokemonSpecies,
  TypeChart,
} from '../../types';
import { PokedexDialog, PokedexLearnsetCard } from '../PokedexDialog';
import { AbilityDexTab } from './AbilityDexTab';
import { MoveDexTab } from './MoveDexTab';
import { POKEMON_TYPES } from './constants';
import {
  calculateAdditiveTypeEffectiveness,
  computeDefensiveMatchups,
  computeOffensiveMatchups,
  formatAccuracyPool,
  formatDamagePool,
  getMoveSpecialTags,
} from './moveFormat';
import { SpeciesDetailCard } from './SpeciesDetailCard';
import { TypeChartTab } from './TypeChartTab';

const MOCK_TYPE_CHART = {
  Normal: {
    nameIt: 'Normale',
    color: '#9E9D76',
    weaknesses: ['Fight'],
    resistances: [],
    immunities: ['Ghost'],
  },
  Fire: {
    nameIt: 'Fuoco',
    color: '#C93E18',
    weaknesses: ['Water', 'Ground', 'Rock'],
    resistances: ['Fire', 'Grass', 'Ice', 'Bug', 'Steel', 'Fairy'],
    immunities: [],
  },
  Water: {
    nameIt: 'Acqua',
    color: '#316EB0',
    weaknesses: ['Electric', 'Grass'],
    resistances: ['Fire', 'Water', 'Ice', 'Steel'],
    immunities: [],
  },
  Electric: {
    nameIt: 'Elettro',
    color: '#D99E12',
    weaknesses: ['Ground'],
    resistances: ['Electric', 'Flying', 'Steel'],
    immunities: [],
  },
  Grass: {
    nameIt: 'Erba',
    color: '#649E36',
    weaknesses: ['Fire', 'Ice', 'Poison', 'Flying', 'Bug'],
    resistances: ['Water', 'Electric', 'Grass', 'Ground'],
    immunities: [],
  },
  Ice: {
    nameIt: 'Ghiaccio',
    color: '#389FA3',
    weaknesses: ['Fire', 'Fight', 'Rock', 'Steel'],
    resistances: ['Ice'],
    immunities: [],
  },
  Fight: {
    nameIt: 'Lotta',
    color: '#8C3A2B',
    weaknesses: ['Flying', 'Psychic', 'Fairy'],
    resistances: ['Bug', 'Rock', 'Dark'],
    immunities: [],
  },
  Poison: {
    nameIt: 'Veleno',
    color: '#944494',
    weaknesses: ['Ground', 'Psychic'],
    resistances: ['Grass', 'Fight', 'Poison', 'Bug', 'Fairy'],
    immunities: [],
  },
  Ground: {
    nameIt: 'Terra',
    color: '#A8893D',
    weaknesses: ['Water', 'Grass', 'Ice'],
    resistances: ['Poison', 'Rock'],
    immunities: ['Electric'],
  },
  Flying: {
    nameIt: 'Volante',
    color: '#6880B8',
    weaknesses: ['Electric', 'Ice', 'Rock'],
    resistances: ['Grass', 'Fight', 'Bug'],
    immunities: ['Ground'],
  },
  Psychic: {
    nameIt: 'Psico',
    color: '#C94473',
    weaknesses: ['Bug', 'Ghost', 'Dark'],
    resistances: ['Fight', 'Psychic'],
    immunities: [],
  },
  Bug: {
    nameIt: 'Coleottero',
    color: '#749B1E',
    weaknesses: ['Fire', 'Flying', 'Rock'],
    resistances: ['Grass', 'Fight', 'Ground'],
    immunities: [],
  },
  Rock: {
    nameIt: 'Roccia',
    color: '#A88D4E',
    weaknesses: ['Water', 'Grass', 'Fight', 'Ground', 'Steel'],
    resistances: ['Normal', 'Fire', 'Poison', 'Flying'],
    immunities: [],
  },
  Ghost: {
    nameIt: 'Spettro',
    color: '#4E5698',
    weaknesses: ['Ghost', 'Dark'],
    resistances: ['Poison', 'Bug'],
    immunities: ['Normal', 'Fight'],
  },
  Dragon: {
    nameIt: 'Drago',
    color: '#6B3FA0',
    weaknesses: ['Ice', 'Dragon', 'Fairy'],
    resistances: ['Fire', 'Water', 'Electric', 'Grass'],
    immunities: [],
  },
  Dark: {
    nameIt: 'Buio',
    color: '#5A4A3F',
    weaknesses: ['Fight', 'Bug', 'Fairy'],
    resistances: ['Ghost', 'Dark'],
    immunities: ['Psychic'],
  },
  Steel: {
    nameIt: 'Acciaio',
    color: '#7D8591',
    weaknesses: ['Fire', 'Fight', 'Ground'],
    resistances: [
      'Normal',
      'Grass',
      'Ice',
      'Flying',
      'Psychic',
      'Bug',
      'Rock',
      'Dragon',
      'Steel',
      'Fairy',
    ],
    immunities: ['Poison'],
  },
  Fairy: {
    nameIt: 'Folletto',
    color: '#BD7398',
    weaknesses: ['Poison', 'Steel'],
    resistances: ['Fight', 'Bug', 'Dark'],
    immunities: ['Dragon'],
  },
} as TypeChart;

const VINE_WHIP: MoveData = {
  id: 'vine-whip',
  name: 'Vine Whip',
  nameIt: 'Frustata',
  type: 'Grass',
  category: 'Physical',
  power: 2,
  accuracyAttributes: ['dexterity'],
  accuracySkills: ['brawl'],
  damageAttributes: ['strength'],
  target: 'single',
  isRanged: true,
  effectIt: 'Colpisce con fruste di liane. Mossa a distanza.',
  flavorIt: 'Le liane frustano il bersaglio con precisione.',
};

const QUICK_ATTACK: MoveData = {
  id: 'quick-attack',
  name: 'Quick Attack',
  nameIt: 'Attacco Rapido',
  type: 'Normal',
  category: 'Physical',
  power: 2,
  accuracyAttributes: ['dexterity'],
  accuracySkills: ['brawl'],
  damageAttributes: ['strength'],
  target: 'single',
  reaction: 1,
  highCritical: true,
  effectIt: 'Colpisce per primo con uno scatto fulmineo.',
};

const GROWL: MoveData = {
  id: 'growl',
  name: 'Growl',
  nameIt: 'Ruggito',
  type: 'Normal',
  category: 'Support',
  power: 0,
  accuracyAttributes: ['tough', 'cute'],
  accuracySkills: ['perform'],
  target: 'allFoes',
  isSound: true,
  effectIt: 'Riduce la Forza del bersaglio di 1.',
};

const OVERGROW: AbilityData = {
  id: 'overgrow',
  name: 'Overgrow',
  nameIt: 'Erbaiuto',
  effectIt:
    'Quando i PS scendono a metà o meno, aggiungi +1 dado al Danno delle mosse di tipo Erba.',
  descriptionIt: 'L’energia vegetale aumenta nei momenti critici.',
};

const CHLOROPHYLL: AbilityData = {
  id: 'chlorophyll',
  name: 'Chlorophyll',
  nameIt: 'Clorofilla',
  effectIt: 'Sotto Sole Cocente, aggiungi +2 a Destrezza.',
  descriptionIt: '',
};

const BULBASAUR: PokemonSpecies = {
  id: 'bulbasaur',
  dexNumber: 1,
  name: 'Bulbasaur',
  types: ['Grass', 'Poison'],
  baseHp: 4,
  suggestedRank: 'starter',
  evolutiveStage: 'First',
  evolutionInfoIt: 'Al Rango Principiante si evolve in Ivysaur.',
  heightM: 0.7,
  weightKg: 6.9,
  attributes: {
    strength: { min: 2, max: 4 },
    dexterity: { min: 2, max: 4 },
    vitality: { min: 2, max: 4 },
    special: { min: 2, max: 5 },
    insight: { min: 2, max: 5 },
  },
  abilities: ['overgrow', 'chlorophyll'],
  descriptionIt: 'Un seme gli è stato piantato sulla schiena alla nascita.',
  learnset: [
    { rank: 'starter', moveId: 'vine-whip' },
    { rank: 'starter', moveId: 'growl' },
  ],
};

const MOCK_GAME_DATA = {
  pokedex: [BULBASAUR],
  speciesMap: { bulbasaur: BULBASAUR },
  moves: [VINE_WHIP, QUICK_ATTACK, GROWL],
  movesMap: {
    'vine-whip': VINE_WHIP,
    'quick-attack': QUICK_ATTACK,
    growl: GROWL,
  },
  abilities: [OVERGROW, CHLOROPHYLL],
  abilitiesMap: {
    overgrow: OVERGROW,
    chlorophyll: CHLOROPHYLL,
  },
  items: [],
  itemsMap: {},
  typeChart: MOCK_TYPE_CHART,
} as unknown as GameData;

describe('Pokédex Corebook Reference Hub', () => {
  beforeEach(() => {
    setEnMessagesForTests(enMessages);
    setLanguage('it');
  });

  afterEach(() => {
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
  });

  describe('moveFormat helpers & additive Pokérole v3.0 type math', () => {
    it('formats accuracy pool, damage pool, and special tags in IT and EN', () => {
      expect(formatAccuracyPool(VINE_WHIP, 'it', translate)).toBe(
        'Destrezza + Rissa',
      );
      expect(formatDamagePool(VINE_WHIP, 'it', translate)).toBe(
        'Forza + 2 (Pot. 2)',
      );
      expect(formatDamagePool(GROWL, 'it', translate)).toBe('—');
      expect(getMoveSpecialTags(QUICK_ATTACK, translate)).toEqual([
        'Brutto Colpo Alto',
        'Reazione +1',
      ]);

      setLanguage('en');
      expect(formatAccuracyPool(VINE_WHIP, 'en', translate)).toBe(
        'Dexterity + Brawl',
      );
      expect(formatDamagePool(VINE_WHIP, 'en', translate)).toBe(
        'Strength + 2 (Pow. 2)',
      );
      expect(getMoveSpecialTags(VINE_WHIP, translate)).toContain('Ranged');
    });

    it('computes Pokérole v3.0 additive dual-type matchups accurately', () => {
      // Water + Ground: Grass is +2, Electric is Immune, Fire is -1, Poison is -1
      const waterGround = computeDefensiveMatchups(
        ['Water', 'Ground'],
        MOCK_TYPE_CHART,
      );
      expect(waterGround.doubleWeak).toEqual(['Grass']);
      expect(waterGround.immune).toEqual(['Electric']);
      expect(waterGround.resist).toContain('Fire');
      expect(waterGround.weak).toEqual([]);

      // Grass + Poison (Bulbasaur): Fire, Ice, Flying, Psychic are +1; Grass is -2
      const bulbasaurDefense = computeDefensiveMatchups(
        ['Grass', 'Poison'],
        MOCK_TYPE_CHART,
      );
      expect(bulbasaurDefense.weak).toEqual(
        expect.arrayContaining(['Fire', 'Ice', 'Flying', 'Psychic']),
      );
      expect(bulbasaurDefense.doubleResist).toEqual(['Grass']);

      const grassOffense = computeOffensiveMatchups('Grass', MOCK_TYPE_CHART);
      expect(grassOffense.superEffective).toEqual(
        expect.arrayContaining(['Water', 'Ground', 'Rock']),
      );
      expect(grassOffense.notVeryEffective).toContain('Fire');

      // Exhaustive parity check against engine/combat.ts getTypeEffectiveness
      for (const atk of POKEMON_TYPES) {
        for (const def1 of POKEMON_TYPES) {
          const singleEngine = getTypeEffectiveness(atk, [def1], MOCK_TYPE_CHART);
          const singleLocal = calculateAdditiveTypeEffectiveness(
            atk,
            [def1],
            MOCK_TYPE_CHART,
          );
          expect(singleLocal).toEqual({
            modifier: singleEngine.modifier,
            immune: singleEngine.immune,
          });
        }
        const dualEngine = getTypeEffectiveness(
          atk,
          ['Water', 'Ground'],
          MOCK_TYPE_CHART,
        );
        const dualLocal = calculateAdditiveTypeEffectiveness(
          atk,
          ['Water', 'Ground'],
          MOCK_TYPE_CHART,
        );
        expect(dualLocal).toEqual({
          modifier: dualEngine.modifier,
          immune: dualEngine.immune,
        });
      }
    });
  });

  describe('PokedexLearnsetCard expandable move details', () => {
    it('renders accessible toggle buttons and expanded dice pools, target, tags, and effect', () => {
      const html = renderToStaticMarkup(
        createElement(PokedexLearnsetCard, {
          learnset: BULBASAUR.learnset,
          movesMap: MOCK_GAME_DATA.movesMap,
          typeChart: MOCK_TYPE_CHART,
          primaryTypeColor: '#649E36',
          headerInk: '#111111',
          detailsLoading: false,
          detailsError: null,
          onRetryDetails: vi.fn(),
          defaultExpandedRowKey: 'vine-whip-0',
        }),
      );

      expect(html).toContain('aria-expanded="true"');
      expect(html).toContain('aria-expanded="false"');
      expect(html).toContain('Destrezza + Rissa');
      expect(html).toContain('Forza + 2 (Pot. 2)');
      expect(html).toContain('A Distanza');
      expect(html).toContain('Colpisce con fruste di liane. Mossa a distanza.');
    });
  });

  describe('SpeciesDetailCard evolution notes, expandable abilities, and matchup strip', () => {
    it('renders evolution note, expanded ability effect box, and defensive matchup summary', () => {
      const html = renderToStaticMarkup(
        createElement(SpeciesDetailCard, {
          species: BULBASAUR,
          data: MOCK_GAME_DATA,
          detailsLoading: false,
          learnsetSlot: createElement(PokedexLearnsetCard, {
            learnset: BULBASAUR.learnset,
            movesMap: MOCK_GAME_DATA.movesMap,
            typeChart: MOCK_TYPE_CHART,
            primaryTypeColor: '#649E36',
            headerInk: '#111111',
            detailsLoading: false,
            detailsError: null,
            onRetryDetails: vi.fn(),
          }),
          onClose: vi.fn(),
          onOpenAbilityInDex: vi.fn(),
          onOpenTypeChart: vi.fn(),
          defaultExpandedAbilityId: 'overgrow',
        }),
      );

      expect(html).toContain('Evoluzione');
      expect(html).toContain('Al Rango Principiante si evolve in Ivysaur.');
      expect(html).toContain('Erbaiuto');
      expect(html).toContain('Clorofilla');
      expect(html).toContain('aggiungi +1 dado al Danno delle mosse di tipo Erba');
      expect(html).toContain('Apri in Abilità');
      expect(html).toContain('Debolezze');
      expect(html).toContain('Fuoco (+1)');
      expect(html).toContain('Apri Tabella Tipi');
    });
  });

  describe('Standalone MoveDexTab, AbilityDexTab, and TypeChartTab', () => {
    it('renders MoveDexTab with search, filters, and expanded move dice pools', () => {
      const html = renderToStaticMarkup(
        createElement(MoveDexTab, {
          data: MOCK_GAME_DATA,
          defaultExpandedMoveId: 'vine-whip',
        }),
      );

      expect(html).toContain('Cerca nel catalogo mosse');
      expect(html).toContain('Frustata');
      expect(html).toContain('Attacco Rapido');
      expect(html).toContain('Destrezza + Rissa');
      expect(html).toContain('Forza + 2 (Pot. 2)');
      expect(html).toContain('Le liane frustano il bersaglio con precisione.');
    });

    it('renders AbilityDexTab with expanded effect and clickable species chips', () => {
      const html = renderToStaticMarkup(
        createElement(AbilityDexTab, {
          data: MOCK_GAME_DATA,
          onSelectSpecies: vi.fn(),
          initialExpandedAbilityId: 'overgrow',
        }),
      );

      expect(html).toContain('Cerca nel catalogo abilità');
      expect(html).toContain('Erbaiuto');
      expect(html).toContain('Specie con questa abilità (1)');
      expect(html).toContain('#001');
      expect(html).toContain('Bulbasaur');
    });

    it('renders TypeChartTab with Grass vs Water/Ground (+2) additive result and English localization', () => {
      const htmlIt = renderToStaticMarkup(
        createElement(TypeChartTab, {
          data: MOCK_GAME_DATA,
        }),
      );

      expect(htmlIt).toContain('Regola Corebook v3.0');
      expect(htmlIt).toContain('+2');
      expect(htmlIt).toContain('Estremamente Efficace (+2 dadi danno)');
      expect(htmlIt).toContain('Profilo Difensivo: Acqua / Terra');

      setLanguage('en');
      const htmlEn = renderToStaticMarkup(
        createElement(TypeChartTab, {
          data: MOCK_GAME_DATA,
          initialDefenders: ['Ground'],
        }),
      );

      expect(htmlEn).toContain('Matchup Calculator (Attack vs Defense)');
      expect(htmlEn).toContain('Super Effective (+1 damage die)');
      expect(htmlEn).toContain('Defensive Profile: Ground');
    });
  });

  describe('PokedexDialog four-tab navigation strip', () => {
    it('renders all four tabs with role="tablist" and paired tabpanels in IT and EN', () => {
      const htmlIt = renderToStaticMarkup(
        createElement(PokedexDialog, {
          open: false,
          onClose: vi.fn(),
          data: MOCK_GAME_DATA,
        }),
      );

      expect(htmlIt).toContain('role="tablist"');
      expect(htmlIt).toContain('Specie');
      expect(htmlIt).toContain('Mosse');
      expect(htmlIt).toContain('Abilità');
      expect(htmlIt).toContain('Tabella Tipi');
      expect(htmlIt).toContain('role="tabpanel"');

      setLanguage('en');
      const htmlEn = renderToStaticMarkup(
        createElement(PokedexDialog, {
          open: false,
          onClose: vi.fn(),
          data: MOCK_GAME_DATA,
        }),
      );

      expect(htmlEn).toContain('Species');
      expect(htmlEn).toContain('Moves');
      expect(htmlEn).toContain('Abilities');
      expect(htmlEn).toContain('Type Chart');
    });
  });
});
