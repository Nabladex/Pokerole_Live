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
import { calculateDerivedStats, normalizeTrainer } from '../../engine';
import type { GameData } from '../../hooks/useGameData';
import {
  resetEnDataOverlayForTests,
  resetEnMessagesForTests,
  resetLanguageStoreForTests,
  setEnDataOverlayForTests,
  setEnMessagesForTests,
  setLanguage,
} from '../../i18n';
import { enMessages } from '../../i18n/en';
import type {
  AbilityData,
  ItemData,
  MoveData,
  PokemonInstance,
  PokemonSpecies,
  TypeChart,
} from '../../types';
import { PlayerSummarySheet } from '../PlayerSummarySheet';
import {
  getLocalizedPhysicalAttrs,
  getLocalizedSkillGroups,
  getLocalizedSocialAttrs,
} from './helpers';
import {
  filterAndSortPcBox,
  getPcBoxTypeOptions,
} from './pcBoxFilterHelpers';
import { PcBoxSubTab } from './PcBoxSubTab';
import type { TeamTabCtx } from './useTeamTabController';

const SPECIES_LAPRAS: PokemonSpecies = {
  id: 'lapras',
  dexNumber: 131,
  name: 'Lapras',
  types: ['Water', 'Ice'],
  baseHp: 6,
  attributes: {
    strength: { min: 2, max: 5 },
    dexterity: { min: 2, max: 4 },
    vitality: { min: 3, max: 6 },
    special: { min: 2, max: 5 },
    insight: { min: 2, max: 5 },
  },
  abilities: ['water-absorb'],
  suggestedRank: 'standard',
  evolutiveStage: 'First',
  descriptionIt: 'Pokémon Trasporto.',
  evolutionInfoIt: '',
  heightM: 2.5,
  weightKg: 220,
  learnset: [],
};

const SPECIES_VAPOREON: PokemonSpecies = {
  id: 'vaporeon',
  dexNumber: 134,
  name: 'Vaporeon',
  types: ['Water'],
  baseHp: 6,
  attributes: {
    strength: { min: 2, max: 4 },
    dexterity: { min: 2, max: 4 },
    vitality: { min: 2, max: 5 },
    special: { min: 3, max: 6 },
    insight: { min: 2, max: 5 },
  },
  abilities: ['water-absorb'],
  suggestedRank: 'ace',
  evolutiveStage: 'Second',
  descriptionIt: 'Pokémon Bollajet.',
  evolutionInfoIt: '',
  heightM: 1.0,
  weightKg: 29,
  learnset: [],
};

const SPECIES_CHARMANDER: PokemonSpecies = {
  id: 'charmander',
  dexNumber: 4,
  name: 'Charmander',
  types: ['Fire'],
  baseHp: 3,
  attributes: {
    strength: { min: 2, max: 4 },
    dexterity: { min: 2, max: 4 },
    vitality: { min: 1, max: 3 },
    special: { min: 2, max: 4 },
    insight: { min: 1, max: 3 },
  },
  abilities: ['blaze'],
  suggestedRank: 'rookie',
  evolutiveStage: 'First',
  descriptionIt: 'Pokémon Lucertola.',
  evolutionInfoIt: '',
  heightM: 0.6,
  weightKg: 8.5,
  learnset: [],
};

const MOVES_MAP: Record<string, MoveData> = {
  surf: {
    id: 'surf',
    name: 'Surf',
    nameIt: 'Surf',
    type: 'Water',
    category: 'Special',
    power: 3,
    accuracyAttributes: ['dexterity'],
    accuracySkills: ['channel'],
    damageAttributes: ['special'],
    target: 'All Foes',
    effectIt: 'Colpisce tutti i nemici con un’onda.',
    isRanged: true,
  } as unknown as MoveData,
  'ice-beam': {
    id: 'ice-beam',
    name: 'Ice Beam',
    nameIt: 'Geloraggio',
    type: 'Ice',
    category: 'Special',
    power: 3,
    accuracyAttributes: ['dexterity'],
    accuracySkills: ['channel'],
    damageAttributes: ['special'],
    target: 'Foe',
    effectIt: 'Può congelare il bersaglio.',
    isRanged: true,
  } as unknown as MoveData,
  ember: {
    id: 'ember',
    name: 'Ember',
    nameIt: 'Braciere',
    type: 'Fire',
    category: 'Special',
    power: 2,
    accuracyAttributes: ['dexterity'],
    accuracySkills: ['channel'],
    damageAttributes: ['special'],
    target: 'Foe',
    effectIt: 'Può scottare il bersaglio.',
    isRanged: true,
  } as unknown as MoveData,
};

const ABILITIES_MAP: Record<string, AbilityData> = {
  'water-absorb': {
    id: 'water-absorb',
    name: 'Water Absorb',
    nameIt: 'Assorbacqua',
    descriptionIt: 'Assorbe l’acqua.',
    effectIt: 'Recupera PS quando colpito da mosse Acqua.',
  },
  blaze: {
    id: 'blaze',
    name: 'Blaze',
    nameIt: 'Aiutofuoco',
    descriptionIt: 'Fiamma intensa.',
    effectIt: '+1 dado danno alle mosse Fuoco a PS bassi.',
  },
};

const ITEMS_MAP: Record<string, ItemData> = {
  'mystic-water': {
    id: 'mystic-water',
    nameIt: 'Acqua Magica',
    category: 'Held Item',
    effectIt: 'Potenzia le mosse di tipo Acqua.',
  } as unknown as ItemData,
  charcoal: {
    id: 'charcoal',
    nameIt: 'Carbonella',
    category: 'Held Item',
    effectIt: 'Potenzia le mosse di tipo Fuoco.',
  } as unknown as ItemData,
};

const TYPE_CHART = {
  Water: {
    nameIt: 'Acqua',
    weaknesses: ['Electric', 'Grass'],
    resistances: ['Fire', 'Water', 'Ice'],
    immunities: [],
  },
  Ice: {
    nameIt: 'Ghiaccio',
    weaknesses: ['Fire', 'Fighting', 'Rock', 'Steel'],
    resistances: ['Ice'],
    immunities: [],
  },
  Fire: {
    nameIt: 'Fuoco',
    weaknesses: ['Water', 'Ground', 'Rock'],
    resistances: ['Fire', 'Grass', 'Ice'],
    immunities: [],
  },
} as unknown as TypeChart;

const MOCK_DATA: GameData = {
  pokedex: [SPECIES_LAPRAS, SPECIES_VAPOREON, SPECIES_CHARMANDER],
  speciesMap: {
    lapras: SPECIES_LAPRAS,
    vaporeon: SPECIES_VAPOREON,
    charmander: SPECIES_CHARMANDER,
  },
  moves: Object.values(MOVES_MAP),
  movesMap: MOVES_MAP,
  abilities: Object.values(ABILITIES_MAP),
  abilitiesMap: ABILITIES_MAP,
  items: Object.values(ITEMS_MAP),
  itemsMap: ITEMS_MAP,
  typeChart: TYPE_CHART,
};

function makePokemon(overrides: Partial<PokemonInstance> = {}): PokemonInstance {
  return {
    instanceId: 'box-lapras',
    speciesId: 'lapras',
    nickname: 'Lapras',
    rank: 'standard',
    abilityId: 'water-absorb',
    nature: 'Calma',
    heldItem: 'mystic-water',
    attributes: {
      strength: 3,
      dexterity: 2,
      vitality: 4,
      special: 4,
      insight: 3,
    },
    socialAttributes: {
      tough: 2,
      cool: 2,
      beauty: 3,
      cute: 2,
      clever: 3,
    },
    skills: {
      brawl: 1,
      channel: 2,
      clash: 1,
      evasion: 1,
      alert: 1,
      athletic: 1,
      nature: 1,
      stealth: 0,
      charm: 1,
      etiquette: 1,
      intimidate: 0,
      perform: 1,
    },
    currentHp: 7,
    currentWill: 5,
    knownMoveIds: ['surf', 'ice-beam'],
    statuses: [],
    happiness: 3,
    loyalty: 3,
    trainingPoints: 4,
    ...overrides,
  };
}

function makeCtx(overrides: Record<string, unknown> = {}): TeamTabCtx {
  const teamMember = makePokemon({
    instanceId: 'team-1',
    speciesId: 'charmander',
    nickname: 'Pyro',
    rank: 'rookie',
    abilityId: 'blaze',
    heldItem: undefined,
    knownMoveIds: ['ember'],
    currentHp: 5,
  });
  return {
    activeArenaInstanceIds: new Set<string>(),
    activeDefenseMode: 'videogame',
    box: [],
    confirmReleaseBoxId: null,
    effectiveSubTab: 'box',
    handleReleaseFromBox: vi.fn(),
    handleSwapWithBox: vi.fn(),
    handleWithdrawFromBox: vi.fn(),
    inspectedBoxId: null,
    normalizedTrainer: normalizeTrainer({
      name: 'Red',
      rank: 'ace',
      badges: 4,
      inventory: {},
    }),
    pcBoxBusy: false,
    setActiveSubTab: vi.fn(),
    setConfirmReleaseBoxId: vi.fn(),
    setInspectedBoxId: vi.fn(),
    setSwapTargetBoxId: vi.fn(),
    swapTargetBoxId: null,
    team: [teamMember],
    ...overrides,
  } as unknown as TeamTabCtx;
}

describe('PC Box filter, sort, and read-only inspect modal', () => {
  beforeEach(() => {
    resetLanguageStoreForTests();
    resetEnDataOverlayForTests();
    setEnMessagesForTests(enMessages);
    setEnDataOverlayForTests({
      abilities: {
        'water-absorb': {
          name: 'Water Absorb',
          effect: 'Heals HP when hit by Water moves.',
        },
        blaze: {
          name: 'Blaze',
          effect: 'Powers up Fire moves at low HP.',
        },
      },
      items: {
        'mystic-water': {
          name: 'Mystic Water',
          effect: 'Boosts Water-type moves.',
        },
        charcoal: {
          name: 'Charcoal',
          effect: 'Boosts Fire-type moves.',
        },
      },
      moves: {
        surf: { name: 'Surf', effect: 'Hits all foes with a wave.' },
        'ice-beam': { name: 'Ice Beam', effect: 'May freeze the target.' },
        ember: { name: 'Ember', effect: 'May burn the target.' },
      },
    });
  });

  afterEach(() => {
    resetLanguageStoreForTests();
    resetEnDataOverlayForTests();
    resetEnMessagesForTests();
  });

  describe('pcBoxFilterHelpers', () => {
    const lapras = makePokemon({
      instanceId: 'b-lapras',
      speciesId: 'lapras',
      nickname: 'Nessie',
      rank: 'standard',
      abilityId: 'water-absorb',
      heldItem: 'mystic-water',
      knownMoveIds: ['surf', 'ice-beam'],
      currentHp: 5, // 5 / 10 = 0.5
    });
    const vaporeon = makePokemon({
      instanceId: 'b-vaporeon',
      speciesId: 'vaporeon',
      nickname: 'Aqua',
      rank: 'ace',
      abilityId: 'water-absorb',
      heldItem: undefined,
      knownMoveIds: ['surf'],
      currentHp: 10, // 10 / 10 = 1.0
    });
    const charmander = makePokemon({
      instanceId: 'b-charmander',
      speciesId: 'charmander',
      nickname: 'BlazeJr',
      rank: 'rookie',
      abilityId: 'blaze',
      heldItem: 'charcoal',
      knownMoveIds: ['ember'],
      currentHp: 2, // 2 / 7 ≈ 0.285
    });
    const box = [lapras, vaporeon, charmander];

    it('matches search queries by nickname, species, move, ability, and held item in IT and EN', () => {
      // Nickname
      expect(
        filterAndSortPcBox(box, MOCK_DATA, {
          query: 'nessie',
          typeFilter: '',
          rankFilter: '',
          sortBy: 'default',
          lang: 'en',
          defenseMode: 'videogame',
        }).map((p) => p.instanceId),
      ).toEqual(['b-lapras']);

      // Species name
      expect(
        filterAndSortPcBox(box, MOCK_DATA, {
          query: 'vaporeon',
          typeFilter: '',
          rankFilter: '',
          sortBy: 'default',
          lang: 'en',
          defenseMode: 'videogame',
        }).map((p) => p.instanceId),
      ).toEqual(['b-vaporeon']);

      // Move name (EN & IT)
      expect(
        filterAndSortPcBox(box, MOCK_DATA, {
          query: 'ice beam',
          typeFilter: '',
          rankFilter: '',
          sortBy: 'default',
          lang: 'en',
          defenseMode: 'videogame',
        }).map((p) => p.instanceId),
      ).toEqual(['b-lapras']);

      expect(
        filterAndSortPcBox(box, MOCK_DATA, {
          query: 'geloraggio',
          typeFilter: '',
          rankFilter: '',
          sortBy: 'default',
          lang: 'it',
          defenseMode: 'videogame',
        }).map((p) => p.instanceId),
      ).toEqual(['b-lapras']);

      // Ability name (EN & IT)
      expect(
        filterAndSortPcBox(box, MOCK_DATA, {
          query: 'water absorb',
          typeFilter: '',
          rankFilter: '',
          sortBy: 'default',
          lang: 'en',
          defenseMode: 'videogame',
        }).map((p) => p.instanceId),
      ).toEqual(['b-lapras', 'b-vaporeon']);

      expect(
        filterAndSortPcBox(box, MOCK_DATA, {
          query: 'aiutofuoco',
          typeFilter: '',
          rankFilter: '',
          sortBy: 'default',
          lang: 'it',
          defenseMode: 'videogame',
        }).map((p) => p.instanceId),
      ).toEqual(['b-charmander']);

      // Held item name (EN & IT)
      expect(
        filterAndSortPcBox(box, MOCK_DATA, {
          query: 'mystic water',
          typeFilter: '',
          rankFilter: '',
          sortBy: 'default',
          lang: 'en',
          defenseMode: 'videogame',
        }).map((p) => p.instanceId),
      ).toEqual(['b-lapras']);

      expect(
        filterAndSortPcBox(box, MOCK_DATA, {
          query: 'carbonella',
          typeFilter: '',
          rankFilter: '',
          sortBy: 'default',
          lang: 'it',
          defenseMode: 'videogame',
        }).map((p) => p.instanceId),
      ).toEqual(['b-charmander']);
    });

    it('filters by Type and Rank and sorts by default, name, rank, and HP ratio', () => {
      // Type filter
      expect(
        filterAndSortPcBox(box, MOCK_DATA, {
          query: '',
          typeFilter: 'Water',
          rankFilter: '',
          sortBy: 'default',
          lang: 'en',
          defenseMode: 'videogame',
        }).map((p) => p.instanceId),
      ).toEqual(['b-lapras', 'b-vaporeon']);

      // Type + Rank combined
      expect(
        filterAndSortPcBox(box, MOCK_DATA, {
          query: '',
          typeFilter: 'Water',
          rankFilter: 'ace',
          sortBy: 'default',
          lang: 'en',
          defenseMode: 'videogame',
        }).map((p) => p.instanceId),
      ).toEqual(['b-vaporeon']);

      // Sort by name
      expect(
        filterAndSortPcBox(box, MOCK_DATA, {
          query: '',
          typeFilter: '',
          rankFilter: '',
          sortBy: 'name',
          lang: 'en',
          defenseMode: 'videogame',
        }).map((p) => p.nickname),
      ).toEqual(['Aqua', 'BlazeJr', 'Nessie']);

      // Sort by rank (highest first: ace -> standard -> rookie)
      expect(
        filterAndSortPcBox(box, MOCK_DATA, {
          query: '',
          typeFilter: '',
          rankFilter: '',
          sortBy: 'rank',
          lang: 'en',
          defenseMode: 'videogame',
        }).map((p) => p.instanceId),
      ).toEqual(['b-vaporeon', 'b-lapras', 'b-charmander']);

      // Sort by HP ratio (highest first: 1.0 -> 0.5 -> ~0.29)
      expect(
        filterAndSortPcBox(box, MOCK_DATA, {
          query: '',
          typeFilter: '',
          rankFilter: '',
          sortBy: 'hp',
          lang: 'en',
          defenseMode: 'videogame',
        }).map((p) => p.instanceId),
      ).toEqual(['b-vaporeon', 'b-lapras', 'b-charmander']);

      // Type options sorted by active locale
      expect(getPcBoxTypeOptions(box, MOCK_DATA, 'en')).toEqual([
        'Fire',
        'Ice',
        'Water',
      ]);
      expect(getPcBoxTypeOptions(box, MOCK_DATA, 'it')).toEqual([
        'Water', // Acqua
        'Fire', // Fuoco
        'Ice', // Ghiaccio
      ]);
    });
  });

  describe('PlayerSummarySheet readOnlyBox mode', () => {
    it('renders full sheet details while hiding all active-party mutation controls', () => {
      setLanguage('en');
      const lapras = makePokemon();
      const derived = calculateDerivedStats(lapras, SPECIES_LAPRAS, 'videogame');

      const html = renderToStaticMarkup(
        createElement(PlayerSummarySheet, {
          data: MOCK_DATA,
          pokemon: lapras,
          species: SPECIES_LAPRAS,
          derived,
          skillLimit: 3,
          physicalAttrs: getLocalizedPhysicalAttrs('en'),
          socialAttrs: getLocalizedSocialAttrs('en'),
          skillGroups: getLocalizedSkillGroups('en'),
          readOnlyBox: true,
          // Even if callbacks are accidentally passed, readOnlyBox suppresses them
          onSendToArena: vi.fn(),
          onEdit: vi.fn(),
          onAdjustHp: vi.fn(),
          onAdjustWill: vi.fn(),
          onApplyStatus: vi.fn(),
          onRemoveStatus: vi.fn(),
          onSelectHeldItem: vi.fn(),
          onDepositToBox: vi.fn(),
          onOpenMoves: vi.fn(),
        }),
      );

      // Core sheet data is visible
      expect(html).toContain('Lapras');
      expect(html).toContain('Water Absorb');
      expect(html).toContain('Mystic Water');
      expect(html).toContain('Surf');
      expect(html).toContain('Ice Beam');

      // Active-party mutation buttons are hidden
      expect(html).not.toContain('Send to Arena');
      expect(html).not.toContain('>Bag<');
      expect(html).not.toContain('>Edit<');
      expect(html).not.toContain('>Deposit<');
      expect(html).not.toContain('>Manage<');
      expect(html).not.toContain('aria-label="Decrease HP"');
      expect(html).not.toContain('aria-label="Increase HP"');
      expect(html).not.toContain('aria-label="Decrease Will"');
      expect(html).not.toContain('aria-label="Increase Will"');
      expect(html).not.toContain('aria-expanded=');
    });

    it('renders read-only empty moves hint without referencing Edit', () => {
      setLanguage('en');
      const noMovesLapras = makePokemon({ knownMoveIds: [] });
      const derived = calculateDerivedStats(
        noMovesLapras,
        SPECIES_LAPRAS,
        'videogame',
      );

      const html = renderToStaticMarkup(
        createElement(PlayerSummarySheet, {
          data: MOCK_DATA,
          pokemon: noMovesLapras,
          species: SPECIES_LAPRAS,
          derived,
          skillLimit: 3,
          physicalAttrs: getLocalizedPhysicalAttrs('en'),
          socialAttrs: getLocalizedSocialAttrs('en'),
          skillGroups: getLocalizedSkillGroups('en'),
          readOnlyBox: true,
        }),
      );

      expect(html).toContain('No moves assigned.');
      expect(html).not.toContain('Click &quot;Edit&quot;');
    });
  });

  describe('PcBoxSubTab toolbar, card metadata, and inspection modal', () => {
    it('renders search/filter/sort controls, match counter, ability/held item line, and Inspect button in IT and EN', () => {
      const lapras = makePokemon();
      const ctx = makeCtx({ box: [lapras] });

      setLanguage('it');
      const itHtml = renderToStaticMarkup(
        createElement(PcBoxSubTab, { ctx, data: MOCK_DATA }),
      );
      expect(itHtml).toContain('Cerca nel Box PC');
      expect(itHtml).toContain('Tutti i Tipi');
      expect(itHtml).toContain('Tutti i Ranghi');
      expect(itHtml).toContain('1 / 1 mostrati');
      expect(itHtml).toContain('Assorbacqua');
      expect(itHtml).toContain('Acqua Magica');
      expect(itHtml).toContain('Ispeziona scheda di Lapras');
      expect(itHtml).toContain('>Scheda<');

      setLanguage('en');
      const enHtml = renderToStaticMarkup(
        createElement(PcBoxSubTab, { ctx, data: MOCK_DATA }),
      );
      expect(enHtml).toContain('Search PC Box');
      expect(enHtml).toContain('All Types');
      expect(enHtml).toContain('All Ranks');
      expect(enHtml).toContain('1 / 1 shown');
      expect(enHtml).toContain('Water Absorb');
      expect(enHtml).toContain('Mystic Water');
      expect(enHtml).toContain('Inspect sheet for Lapras');
      expect(enHtml).toContain('>Inspect<');
    });

    it('renders read-only inspection modal with Withdraw when team has space, Swap when full, and Arena notice when all 6 are in Arena', () => {
      setLanguage('en');
      const lapras = makePokemon({ instanceId: 'box-lapras', nickname: 'Lapras' });

      // 1. Space available in team (< 6) -> Withdraw button in modal footer
      const openWithdrawCtx = makeCtx({
        box: [lapras],
        inspectedBoxId: 'box-lapras',
      });
      const withdrawHtml = renderToStaticMarkup(
        createElement(PcBoxSubTab, { ctx: openWithdrawCtx, data: MOCK_DATA }),
      );
      expect(withdrawHtml).toContain('Lapras — PC Box Sheet (Read-Only)');
      expect(withdrawHtml).toContain('Water Absorb');
      expect(withdrawHtml).toContain('Mystic Water');
      expect(withdrawHtml).toContain('Surf');
      expect(withdrawHtml).toContain('Withdraw to Team');
      expect(withdrawHtml).toContain('Close');
      expect(withdrawHtml).not.toContain('Send to Arena');

      // 2. Full team (6/6) with swappable members -> Swap button in modal footer
      const fullTeam = Array.from({ length: 6 }, (_, i) =>
        makePokemon({
          instanceId: `team-${i}`,
          speciesId: 'charmander',
          nickname: `Member${i}`,
        }),
      );
      const openSwapCtx = makeCtx({
        box: [lapras],
        team: fullTeam,
        activeArenaInstanceIds: new Set(['team-0']),
        inspectedBoxId: 'box-lapras',
      });
      const swapHtml = renderToStaticMarkup(
        createElement(PcBoxSubTab, { ctx: openSwapCtx, data: MOCK_DATA }),
      );
      expect(swapHtml).toContain('Lapras — PC Box Sheet (Read-Only)');
      expect(swapHtml).toContain('Swap with...');
      expect(swapHtml).not.toContain(
        'All 6 party members are in the Arena — swap unavailable',
      );

      // 3. Full team (6/6) all deployed in Arena -> Sheet still opens + informative Arena notice
      const allArenaIds = new Set(fullTeam.map((m) => m.instanceId));
      const allArenaCtx = makeCtx({
        box: [lapras],
        team: fullTeam,
        activeArenaInstanceIds: allArenaIds,
        inspectedBoxId: 'box-lapras',
      });
      const allArenaHtml = renderToStaticMarkup(
        createElement(PcBoxSubTab, { ctx: allArenaCtx, data: MOCK_DATA }),
      );
      expect(allArenaHtml).toContain('Lapras — PC Box Sheet (Read-Only)');
      expect(allArenaHtml).toContain('Water Absorb');
      expect(allArenaHtml).toContain('Surf');
      expect(allArenaHtml).toContain(
        'All 6 party members are in the Arena — swap unavailable',
      );
      expect(allArenaHtml).toContain('Close');

      // Italian Arena notice check
      setLanguage('it');
      const allArenaItHtml = renderToStaticMarkup(
        createElement(PcBoxSubTab, { ctx: allArenaCtx, data: MOCK_DATA }),
      );
      expect(allArenaItHtml).toContain('Lapras — Scheda Box PC (Sola Lettura)');
      expect(allArenaItHtml).toContain(
        'Tutti i 6 membri della squadra sono in Arena — scambio non disponibile',
      );
    });
  });
});
