import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../store/useGameStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../store/useGameStore')>();
  const bound = Object.assign(
    <T,>(
      selector?: (state: ReturnType<typeof actual.useGameStore.getState>) => T,
    ) => {
      const state = actual.useGameStore.getState();
      return selector ? selector(state) : state;
    },
    actual.useGameStore,
  );
  return { ...actual, useGameStore: bound };
});

import {
  STATUS_LABELS_IT,
  calculateDerivedStats,
  normalizeTrainer,
} from '../engine';
import type { GameData } from '../hooks/useGameData';
import { useGameStore } from '../store/useGameStore';
import { useRoomStore } from '../store/useRoomStore';
import type { ItemData, PokemonInstance, PokemonSpecies } from '../types';
import { ShopBagDialog } from './ShopBagDialog';
import { EditorIdentitySection } from './team/EditorIdentitySection';
import type { TeamTabCtx } from './team/useTeamTabController';

function createDefaultTrainer() {
  return normalizeTrainer({});
}

function getSelectedOptionValue(html: string, selectId: string): string | null {
  const selectRe = new RegExp(
    `<select[^>]*id="${selectId}"[^>]*>([\\s\\S]*?)<\\/select>`,
  );
  const selectMatch = html.match(selectRe);
  if (!selectMatch) return null;
  const optionMatch = selectMatch[1].match(
    /<option[^>]*value="([^"]+)"[^>]*selected(?:="")?[^>]*>/,
  );
  return optionMatch ? optionMatch[1] : null;
}

const SPECIES_PIKACHU: PokemonSpecies = {
  id: 'pikachu',
  dexNumber: 25,
  name: 'Pikachu',
  types: ['Electric'],
  baseHp: 4,
  attributes: {
    strength: { min: 1, max: 4 },
    dexterity: { min: 2, max: 5 },
    vitality: { min: 1, max: 4 },
    special: { min: 2, max: 5 },
    insight: { min: 1, max: 4 },
  },
  abilities: ['static'],
  suggestedRank: 'starter',
  evolutiveStage: 'Second',
  descriptionIt: 'Pokémon Topo Elettrico.',
  heightM: 0.4,
  weightKg: 6,
  evolutionInfoIt: 'Evolve con Pietratuono',
  learnset: [],
};

const ITEMS: ItemData[] = [
  {
    id: 'pozione',
    nameIt: 'Pozione',
    category: 'healing',
    price: 300,
    effectIt: 'Cura 2 PS a un Pokémon.',
    healHp: 2,
  },
  {
    id: 'avanzi',
    nameIt: 'Avanzi',
    category: 'held',
    price: 4000,
    effectIt: 'Recupera 1 PS a fine round.',
    isHeldUsable: true,
  },
  {
    id: 'calamita',
    nameIt: 'Calamita',
    category: 'held',
    price: 2000,
    effectIt: '+1 dado danno Elettro.',
    isHeldUsable: true,
  },
];

const MOCK_DATA = {
  pokedex: [SPECIES_PIKACHU],
  speciesMap: { pikachu: SPECIES_PIKACHU },
  moves: [],
  movesMap: {},
  abilities: [{ id: 'static', nameIt: 'Statico', effectIt: 'Può paralizzare.' }],
  abilitiesMap: {
    static: { id: 'static', nameIt: 'Statico', effectIt: 'Può paralizzare.' },
  },
  items: ITEMS,
  itemsMap: Object.fromEntries(ITEMS.map((i) => [i.id, i])),
  natures: [],
  naturesMap: {},
} as unknown as GameData;

function makePokemon(
  instanceId: string,
  nickname: string,
  overrides?: Partial<PokemonInstance>,
): PokemonInstance {
  return {
    instanceId,
    speciesId: 'pikachu',
    nickname,
    rank: 'starter',
    currentHp: 3,
    currentWill: 3,
    lethalDamage: 0,
    statuses: [],
    happiness: 2,
    loyalty: 2,
    trainingPoints: 0,
    attributes: {
      strength: 2,
      dexterity: 3,
      vitality: 2,
      special: 3,
      insight: 2,
    },
    socialAttributes: {
      tough: 1,
      cool: 1,
      beauty: 1,
      cute: 1,
      clever: 1,
    },
    skills: {
      brawl: 1,
      channel: 1,
      clash: 1,
      evasion: 1,
      alert: 1,
      athletic: 1,
      nature: 0,
      stealth: 1,
      etiquette: 0,
      intimidate: 0,
      perform: 0,
    },
    abilityId: 'static',
    nature: 'hardy',
    knownMoveIds: [],
    ...overrides,
  };
}

const initialGameState = useGameStore.getState();

describe('ShopBagDialog streamlined UX and sticky target bar', () => {
  beforeEach(() => {
    useGameStore.setState(initialGameState, true);
    useRoomStore.setState({
      status: 'disconnected',
      roomCode: null,
      role: null,
      playerId: 'player-1',
      roomDoc: null,
      isOnline: true,
      hasHydratedRemoteSelf: false,
      errorMessage: null,
    });
  });

  it('initializes target from selectedTeamId, shows maxHp/statuses/heldItem + Rimuovi, and keeps Spesa Libera collapsed by default', () => {
    const p1 = makePokemon('pkmn-1', 'Alpha', { currentHp: 5 });
    const p2 = makePokemon('pkmn-2', 'Sparky', {
      currentHp: 3,
      statuses: [{ id: 'paralysis', roundsElapsed: 0, treatmentSuccesses: 0 }],
      heldItem: 'avanzi',
    });
    const maxHp2 = calculateDerivedStats(
      p2,
      SPECIES_PIKACHU,
      'videogame',
      MOCK_DATA.itemsMap,
    ).maxHp;

    useGameStore.setState({
      team: [p1, p2],
      selectedTeamId: 'pkmn-2',
      trainer: {
        ...createDefaultTrainer(),
        money: 2500,
        inventory: { pozione: 2, calamita: 1 },
      },
    });

    const html = renderToStaticMarkup(
      createElement(ShopBagDialog, {
        open: true,
        onClose: () => {},
        data: MOCK_DATA,
        initialTab: 'bag',
        openToken: 1,
      }),
    );

    // Preselects selectedTeamId instead of team[0]
    expect(getSelectedOptionValue(html, 'bag-target-pkmn')).toBe('pkmn-2');
    // Shows currentHp/maxHp, active status chip, held item, and Rimuovi button
    expect(html).toContain(`3/${maxHp2}`);
    expect(html).toContain(STATUS_LABELS_IT.paralysis);
    expect(html).toContain('Avanzi');
    expect(html).toContain('>Rimuovi<');
    // Collapsible Spesa Libera closed by default (form input not rendered)
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain('aria-label="Causale spesa libera"');
    // Search input and horizontal scrollable category strip
    expect(html).toContain('aria-label="Cerca oggetti per nome o effetto"');
    expect(html).toContain('flex-nowrap gap-1.5 overflow-x-auto');
  });

  it('safely renders legacy/non-catalog heldItem IDs in ShopBagDialog', () => {
    const p1 = makePokemon('pkmn-1', 'LegacyMon', {
      heldItem: 'old-amulet-v1',
    });
    useGameStore.setState({
      team: [p1],
      selectedTeamId: 'pkmn-1',
      trainer: createDefaultTrainer(),
    });

    const html = renderToStaticMarkup(
      createElement(ShopBagDialog, {
        open: true,
        onClose: () => {},
        data: MOCK_DATA,
        initialTab: 'bag',
        openToken: 1,
      }),
    );

    expect(html).toContain('old-amulet-v1');
    expect(html).toContain('>Rimuovi<');
  });
});

describe('EditorIdentitySection searchable inventory-aware held-item picker', () => {
  it('shows owned equippable items with quantities, hides Override Master for players, and preserves legacy heldItem', () => {
    const pokemon = makePokemon('pkmn-1', 'Sparky', {
      heldItem: 'legacy-charm',
    });
    const trainer = {
      ...createDefaultTrainer(),
      inventory: { avanzi: 2 },
    };
    const derived = calculateDerivedStats(
      pokemon,
      SPECIES_PIKACHU,
      'videogame',
      MOCK_DATA.itemsMap,
    );

    const ctx = {
      editAccordions: {
        identity: true,
        stats: false,
        moves: false,
        progression: false,
      },
      handleInflictStatus: () => {},
      isMasterControl: false,
      normalizedTrainer: trainer,
      setStatusToAdd: () => {},
      statusFeedback: null,
      statusToAdd: 'paralysis',
      toggleEditAccordion: () => {},
      updatePokemon: () => {},
      updateTrainer: () => {},
    } as unknown as TeamTabCtx;

    const html = renderToStaticMarkup(
      createElement(EditorIdentitySection, {
        ctx,
        data: MOCK_DATA,
        selectedPokemon: pokemon,
        selectedSpecies: SPECIES_PIKACHU,
        derived,
      }),
    );

    // Searchable input replaces raw select
    expect(html).toContain('id="pkmn-held-item"');
    expect(html).toContain('type="search"');
    // Shows owned item with qty and hides unowned catalog item by default
    expect(html).toContain('Avanzi');
    expect(html).toContain('×2');
    expect(html).not.toContain('Calamita');
    // Preserves legacy held item and exposes Rimuovi action
    expect(html).toContain('legacy-charm');
    expect(html).toContain('Legacy');
    expect(html).toContain('>Rimuovi<');
    // Override Master hidden for non-Master
    expect(html).not.toContain('Override Master');
  });

  it('shows Override Master toggle when isMasterControl is true', () => {
    const pokemon = makePokemon('pkmn-1', 'Sparky');
    const trainer = {
      ...createDefaultTrainer(),
      inventory: { avanzi: 1 },
    };
    const derived = calculateDerivedStats(
      pokemon,
      SPECIES_PIKACHU,
      'videogame',
      MOCK_DATA.itemsMap,
    );

    const ctx = {
      editAccordions: {
        identity: true,
        stats: false,
        moves: false,
        progression: false,
      },
      handleInflictStatus: () => {},
      isMasterControl: true,
      normalizedTrainer: trainer,
      setStatusToAdd: () => {},
      statusFeedback: null,
      statusToAdd: 'paralysis',
      toggleEditAccordion: () => {},
      updatePokemon: () => {},
      updateTrainer: () => {},
    } as unknown as TeamTabCtx;

    const html = renderToStaticMarkup(
      createElement(EditorIdentitySection, {
        ctx,
        data: MOCK_DATA,
        selectedPokemon: pokemon,
        selectedSpecies: SPECIES_PIKACHU,
        derived,
      }),
    );

    expect(html).toContain('Override Master');
  });
});
