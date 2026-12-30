import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EvolutionReadinessResult } from '../../engine';
import { calculateDerivedStats, normalizeTrainer } from '../../engine';
import type { GameData } from '../../hooks/useGameData';
import type {
  ItemData,
  MoveData,
  PokemonInstance,
  PokemonSpecies,
  TypeChart,
} from '../../types';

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

import { enMessages } from '../../i18n/en';
import {
  resetEnDataOverlayForTests,
  resetEnMessagesForTests,
  resetLanguageStoreForTests,
  setEnDataOverlayForTests,
  setEnMessagesForTests,
  setLanguage,
} from '../../i18n';
import { EvolutionModal } from './EvolutionModal';
import { ManageMovesModal } from './ManageMovesModal';
import { buildMoveSearchIndex } from './moveFilterHelpers';
import type { TeamTabCtx } from './useTeamTabController';

const TYPE_CHART: TypeChart = {
  Normal: { nameIt: 'Normale', weak: ['Fight'], resist: [], immune: ['Ghost'] },
  Fire: {
    nameIt: 'Fuoco',
    weak: ['Water', 'Ground', 'Rock'],
    resist: ['Fire', 'Grass'],
    immune: [],
  },
  Electric: {
    nameIt: 'Elettro',
    weak: ['Ground'],
    resist: ['Electric', 'Flying', 'Steel'],
    immune: [],
  },
} as unknown as TypeChart;

const THUNDERBOLT: MoveData = {
  id: 'thunderbolt',
  name: 'Thunderbolt',
  nameIt: 'Fulmine',
  type: 'Electric',
  category: 'Special',
  power: 3,
  accuracyAttributes: ['dexterity'],
  accuracySkills: ['channel'],
  damageAttributes: ['special'],
  target: 'single',
  effectIt: 'Tira 1 Dado Opportunità per paralizzare il bersaglio.',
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
  effectIt: 'Mossa prioritaria.',
};

const FLAMETHROWER: MoveData = {
  id: 'flamethrower',
  name: 'Flamethrower',
  nameIt: 'Lanciafiamme',
  type: 'Fire',
  category: 'Special',
  power: 3,
  accuracyAttributes: ['dexterity'],
  accuracySkills: ['channel'],
  damageAttributes: ['special'],
  target: 'single',
  effectIt: 'Può infliggere Ustione 1.',
};

const THUNDER_STONE: ItemData = {
  id: 'pietratuono',
  nameIt: 'Pietratuono',
  category: 'evolution',
  price: 2100,
  effectIt: 'Fa evolvere alcuni Pokémon Elettro.',
};

const METAL_COAT: ItemData = {
  id: 'metalcoperta',
  nameIt: 'Metalcoperta',
  category: 'held',
  price: 2000,
  effectIt: 'Potenzia le mosse Acciaio.',
};

const PIKACHU: PokemonSpecies = {
  id: 'pikachu',
  dexNumber: 25,
  name: 'Pikachu',
  types: ['Electric'],
  baseHp: 4,
  suggestedRank: 'rookie',
  evolutiveStage: 'Second',
  evolutionInfoIt: 'Evolve in Raichu con Pietratuono.',
  heightM: 0.4,
  weightKg: 6.0,
  attributes: {
    strength: { min: 1, max: 4 },
    dexterity: { min: 2, max: 5 },
    vitality: { min: 1, max: 4 },
    special: { min: 2, max: 5 },
    insight: { min: 1, max: 4 },
  },
  abilities: ['static'],
  descriptionIt: 'Accumula elettricità nelle guance.',
  learnset: [
    { rank: 'starter', moveId: 'quick-attack' },
    { rank: 'rookie', moveId: 'thunderbolt' },
    { rank: 'standard', moveId: 'flamethrower' },
  ],
};

const RAICHU: PokemonSpecies = {
  ...PIKACHU,
  id: 'raichu',
  dexNumber: 26,
  name: 'Raichu',
  evolutiveStage: 'Final',
  evolutionInfoIt: 'Stadio finale.',
};

const SAMPLE_POKEMON: PokemonInstance = {
  instanceId: 'pk-pika-1',
  speciesId: 'pikachu',
  nickname: 'Sparky',
  rank: 'rookie',
  currentHp: 6,
  currentWill: 5,
  trainingPoints: 20,
  happiness: 4,
  loyalty: 4,
  attributes: {
    strength: 2,
    dexterity: 3,
    vitality: 2,
    special: 3,
    insight: 2,
  },
  socialAttributes: {
    tough: 1,
    cool: 2,
    beauty: 5,
    cute: 3,
    clever: 2,
  },
  skills: {
    brawl: 1,
    channel: 2,
    clash: 1,
    evasion: 2,
    alert: 1,
    athletic: 1,
    nature: 0,
    stealth: 1,
    charm: 1,
    etiquette: 0,
    intimidate: 0,
    perform: 1,
  },
  knownMoveIds: ['quick-attack'],
  statuses: [],
  abilityId: 'static',
} as unknown as PokemonInstance;

const SAMPLE_DATA: GameData = {
  pokedex: [PIKACHU, RAICHU],
  speciesMap: { pikachu: PIKACHU, raichu: RAICHU },
  moves: [QUICK_ATTACK, THUNDERBOLT, FLAMETHROWER],
  movesMap: {
    'quick-attack': QUICK_ATTACK,
    thunderbolt: THUNDERBOLT,
    flamethrower: FLAMETHROWER,
  },
  typeChart: TYPE_CHART,
  abilities: [],
  abilitiesMap: {},
  items: [THUNDER_STONE, METAL_COAT],
  itemsMap: {
    pietratuono: THUNDER_STONE,
    metalcoperta: METAL_COAT,
  },
};

function makeMovesCtx(overrides: Partial<TeamTabCtx> = {}): TeamTabCtx {
  const searchIndex = buildMoveSearchIndex(SAMPLE_DATA.moves);
  const derived = calculateDerivedStats(SAMPLE_POKEMON, PIKACHU, 'videogame');
  return {
    derived,
    effectiveMasterMoveOverride: false,
    filteredMoves: [
      {
        move: THUNDERBOLT,
        rank: 'rookie',
        unlocked: true,
        isCurrentRank: true,
        preEvolutionName: 'Pichu',
        search: searchIndex.get('thunderbolt')!,
      },
      {
        move: FLAMETHROWER,
        rank: 'standard',
        unlocked: false,
        isCurrentRank: false,
        search: searchIndex.get('flamethrower')!,
      },
    ],
    handleCloseMovesModal: vi.fn(),
    handleLearnOvercomeLimits: vi.fn().mockResolvedValue(true),
    handleToggleMove: vi.fn(),
    isMasterControl: true,
    isMovesDialogOpen: true,
    masterMoveOverride: false,
    moveCategoryFilter: '',
    moveCategoryId: 'move-category',
    moveMode: 'species',
    moveQuery: '',
    moveRankFilter: '',
    moveRankId: 'move-rank',
    moveSearchId: 'move-search',
    moveTypeFilter: '',
    moveTypeId: 'move-type',
    moveTypeOptions: ['Electric', 'Fire', 'Normal'],
    moveVisibleCount: 60,
    moveWarnings: [],
    movesModalOpen: true,
    movesTitleId: 'moves-title',
    overcomeError: null,
    preEvolutionSpecies: [],
    selectedPokemon: SAMPLE_POKEMON,
    selectedSpecies: PIKACHU,
    setMasterMoveOverride: vi.fn(),
    setMoveCategoryFilter: vi.fn(),
    setMoveMode: vi.fn(),
    setMoveQuery: vi.fn(),
    setMoveRankFilter: vi.fn(),
    setMoveTypeFilter: vi.fn(),
    setMoveVisibleCount: vi.fn(),
    setMoveWarnings: vi.fn(),
    setMovesModalOpen: vi.fn(),
    setOvercomeError: vi.fn(),
    speciesMoveCount: 3,
    updatePokemon: vi.fn(),
    ...overrides,
  } as unknown as TeamTabCtx;
}

function makeEvolutionCtx(overrides: Partial<TeamTabCtx> = {}): TeamTabCtx {
  const readiness: EvolutionReadinessResult = {
    isReady: true,
    triggerKind: 'stone',
    requiredStoneItemId: 'pietratuono',
    requiredTp: 0,
    requiredRank: null,
    requiredHappiness: null,
    requiredLoyalty: null,
    summaryIt: 'Sparky può evolversi usando Pietratuono!',
    readyOptions: [
      {
        targetSpecies: RAICHU,
        triggerKind: 'stone',
        requiredStoneItemId: 'pietratuono',
        requiredTp: 0,
        requiredRank: null,
        requiredHappiness: null,
        requiredLoyalty: null,
      },
    ],
  } as unknown as EvolutionReadinessResult;

  return {
    evolutionCandidates: [RAICHU],
    evolutionItemStatus: {
      canProceed: true,
      requirement: {
        isTradeEvolution: true,
        requiredItemId: 'metalcoperta',
        requiredItemNameIt: 'Metalcoperta',
        acceptedItemIds: ['metalcoperta'],
      },
      consumeHeldItem: false,
      consumeInventoryItemId: null,
      matchedItemId: null,
      matchedItemNameIt: null,
      warning: 'Metalcoperta non trovato.',
    },
    evolveBusy: false,
    evolveConsumeItem: true,
    evolveError: null,
    evolveFreeRetrain: false,
    evolveTargetId: 'raichu',
    evolveTitleId: 'evolve-title',
    evolveTpCost: 10,
    evolveTpCostDraft: '10',
    handleCloseEvolveModal: vi.fn(),
    handleConfirmEvolve: vi.fn(),
    handleOneClickStoneEvolve: vi.fn(),
    handleSelectEvolveTarget: vi.fn(),
    isEvolveDialogOpen: true,
    normalizedTrainer: normalizeTrainer({
      inventory: { pietratuono: 2 },
    }),
    selectedEvolutionReadiness: readiness,
    selectedPokemon: SAMPLE_POKEMON,
    selectedSpecies: PIKACHU,
    setEvolveConsumeItem: vi.fn(),
    setEvolveError: vi.fn(),
    setEvolveFreeRetrain: vi.fn(),
    setEvolveTpCost: vi.fn(),
    setEvolveTpCostDraft: vi.fn(),
    ...overrides,
  } as unknown as TeamTabCtx;
}

describe('Team modals i18n (ManageMovesModal & EvolutionModal)', () => {
  beforeEach(() => {
    setEnMessagesForTests(enMessages);
    setEnDataOverlayForTests({
      species: {
        pikachu: {
          name: 'Pikachu',
          evolutionInfo: 'Evolves into Raichu with a Thunder Stone.',
        },
        raichu: {
          name: 'Raichu',
          evolutionInfo: 'Final stage.',
        },
      },
      moves: {
        thunderbolt: {
          name: 'Thunderbolt',
          effect: 'Roll 1 Chance Die to paralyze the target.',
        },
        flamethrower: {
          name: 'Flamethrower',
          effect: 'Roll 1 Chance Die to inflict Burn 1.',
        },
      },
      items: {
        pietratuono: { name: 'Thunder Stone' },
        metalcoperta: { name: 'Metal Coat' },
      },
    });
  });

  afterEach(() => {
    resetEnDataOverlayForTests();
    resetEnMessagesForTests();
    resetLanguageStoreForTests();
  });

  it('renders ManageMovesModal in English with overlay move names, effects, filters, ranks, and actions', () => {
    setLanguage('en');
    const html = renderToStaticMarkup(
      createElement(ManageMovesModal, {
        ctx: makeMovesCtx(),
        data: SAMPLE_DATA,
      }),
    );

    expect(html).toContain('Learnable Moves — Sparky');
    expect(html).toContain('Selected: 1 / 5 (Rookie Rank) · 20 TP');
    expect(html).toContain('aria-label="Close move manager"');
    expect(html).toContain('Species Learnset (3)');
    expect(html).toContain('All Moves / TMs (3)');
    expect(html).toContain('2 moves');
    expect(html).toContain(
      'Master Override (ignores TP, learnset, and max move limits with a soft warning)',
    );
    expect(html).toContain('placeholder="Search move by name or effect..."');
    expect(html).toContain('All Types');
    expect(html).toContain('Electric');
    expect(html).toContain('All Categories');
    expect(html).toContain('Physical');
    expect(html).toContain('Special');
    expect(html).toContain('Support');
    expect(html).toContain('All Ranks');
    expect(html).toContain('Rookie');
    expect(html).toContain('Thunderbolt');
    expect(html).toContain('Roll 1 Chance Die to paralyze the target.');
    expect(html).toContain('Pwr. 3');
    expect(html).toContain('Unlocked at this Rank');
    expect(html).toContain('Pre-evo: Pichu');
    expect(html).toContain('Remember (');
    expect(html).toContain('Learn');
    expect(html).toContain('Overcome Limits (');
    expect(html).toContain('Done');

    // No Italian UI leaks
    expect(html).not.toContain('Mosse Apprendibili');
    expect(html).not.toContain('Lista Specie');
    expect(html).not.toContain('Tutte le Categorie');
    expect(html).not.toContain('Fulmine');
    expect(html).not.toContain('Tira 1 Dado Opportunità');
    expect(html).not.toContain('Sbloccata a questo Rango');
  });

  it('preserves Italian copy in ManageMovesModal when lang is "it"', () => {
    setLanguage('it');
    const html = renderToStaticMarkup(
      createElement(ManageMovesModal, {
        ctx: makeMovesCtx(),
        data: SAMPLE_DATA,
      }),
    );

    expect(html).toContain('Mosse Apprendibili — Sparky');
    expect(html).toContain('Selezionate: 1 / 5 (Rango Principiante) · 20 PA');
    expect(html).toContain('Lista Specie (3)');
    expect(html).toContain('Tutte le Mosse / MT (3)');
    expect(html).toContain('Fulmine');
    expect(html).toContain(
      'Tira 1 Dado Opportunità per paralizzare il bersaglio.',
    );
    expect(html).toContain('Sbloccata a questo Rango');
    expect(html).toContain('Fatto');
  });

  it('renders EvolutionModal in English with overlay evolution info, localized item notices, readiness summary, and stone button', () => {
    setLanguage('en');
    const html = renderToStaticMarkup(
      createElement(EvolutionModal, {
        ctx: makeEvolutionCtx(),
        data: SAMPLE_DATA,
      }),
    );

    expect(html).toContain('Evolve Sparky');
    expect(html).toContain('aria-label="Close evolution dialog"');
    expect(html).toContain('Pokédex Info:');
    expect(html).toContain('Evolves into Raichu with a Thunder Stone.');
    expect(html).toContain('Current TP:');
    expect(html).toContain('Rookie');
    expect(html).toContain('Trade Evolution');
    expect(html).toContain(
      'Metal Coat not found on Pokémon or in Bag — you can still evolve by narrative choice / Master trade',
    );
    expect(html).toContain('Ready to evolve');
    expect(html).toContain('Sparky can evolve using Thunder Stone!');
    expect(html).toContain('Use Thunder Stone → Evolve into Raichu (×2)');
    expect(html).toContain('Suggested evolutions:');
    expect(html).toContain('Evolved species (search Pokédex)');
    expect(html).toContain(
      'TP Cost (Fast 10 / Medium 30 / Slow 50 / Narrative 0)',
    );
    expect(html).toContain('Free retraining on evolution (p. 116)');
    expect(html).toContain('Cancel');
    expect(html).toContain('Confirm Evolution');

    // No Italian UI leaks
    expect(html).not.toContain('Evolvi Sparky');
    expect(html).not.toContain('Info Pokédex:');
    expect(html).not.toContain('PA attuali:');
    expect(html).not.toContain('Evoluzione da Scambio');
    expect(html).not.toContain('Metalcoperta');
    expect(html).not.toContain('Pietratuono');
    expect(html).not.toContain('Conferma Evoluzione');
  });

  it('preserves Italian copy and summaryIt in EvolutionModal when lang is "it"', () => {
    setLanguage('it');
    const html = renderToStaticMarkup(
      createElement(EvolutionModal, {
        ctx: makeEvolutionCtx(),
        data: SAMPLE_DATA,
      }),
    );

    expect(html).toContain('Evolvi Sparky');
    expect(html).toContain('Info Pokédex:');
    expect(html).toContain('Evolve in Raichu con Pietratuono.');
    expect(html).toContain('Principiante');
    expect(html).toContain('Evoluzione da Scambio');
    expect(html).toContain('Sparky può evolversi usando Pietratuono!');
    expect(html).toContain('Usa Pietratuono → Evolvi in Raichu (×2)');
    expect(html).toContain('Conferma Evoluzione');
  });
});
