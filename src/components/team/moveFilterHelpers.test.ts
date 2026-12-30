import { afterEach, describe, expect, it } from 'vitest';
import { getLearnsetMoveTpCost } from '../../engine';
import {
  resetEnDataOverlayForTests,
  setEnDataOverlayForTests,
} from '../../i18n';
import type { MoveData, PokemonSpecies, RankId } from '../../types';
import {
  buildMoveBaseEntries,
  buildMoveSearchIndex,
  filterMoveBaseEntries,
} from './moveFilterHelpers';

function makeMove(overrides: Partial<MoveData> & { id: string }): MoveData {
  return {
    name: overrides.id,
    nameIt: overrides.id,
    type: 'Normal',
    category: 'Physical',
    power: 2,
    accuracyAttributes: ['dexterity'],
    accuracySkills: ['brawl'],
    damageAttributes: ['strength'],
    target: 'single',
    effectIt: '',
    ...overrides,
  };
}

function makeSpecies(
  overrides: Partial<PokemonSpecies> & { id: string; name: string },
): PokemonSpecies {
  return {
    dexNumber: 1,
    types: ['Grass'],
    baseHp: 4,
    suggestedRank: 'starter',
    evolutiveStage: 'Final',
    evolutionInfoIt: '',
    heightM: 1.0,
    weightKg: 10.0,
    attributes: {
      strength: { min: 1, max: 3 },
      dexterity: { min: 1, max: 3 },
      vitality: { min: 1, max: 3 },
      special: { min: 1, max: 3 },
      insight: { min: 1, max: 3 },
    },
    abilities: ['Overgrow'],
    descriptionIt: '',
    learnset: [],
    ...overrides,
  };
}

describe('moveFilterHelpers', () => {
  afterEach(() => {
    resetEnDataOverlayForTests();
  });

  const tackle = makeMove({
    id: 'tackle',
    name: 'Tackle',
    nameIt: 'Azione',
    type: 'Normal',
    category: 'Physical',
    effectIt: 'Un attacco fisico diretto.',
  });
  const vineWhip = makeMove({
    id: 'vine-whip',
    name: 'Vine Whip',
    nameIt: 'Frustata',
    type: 'Grass',
    category: 'Physical',
    effectIt: 'Colpisce il nemico con liane.',
  });
  const leechSeed = makeMove({
    id: 'leech-seed',
    name: 'Leech Seed',
    nameIt: 'Parassiseme',
    type: 'Grass',
    category: 'Support',
    effectIt: 'Assorbe PS ad ogni turno.',
  });
  const razorLeaf = makeMove({
    id: 'razor-leaf',
    name: 'Razor Leaf',
    nameIt: 'Foglielama',
    type: 'Grass',
    category: 'Physical',
    effectIt: 'Foglie affilate ad alto colpo critico.',
  });
  const solarBeam = makeMove({
    id: 'solar-beam',
    name: 'Solar Beam',
    nameIt: 'Solarraggio',
    type: 'Grass',
    category: 'Special',
    effectIt: 'Carica luce solare e rilascia un raggio potente.',
  });
  const flamethrower = makeMove({
    id: 'flamethrower',
    name: 'Flamethrower',
    nameIt: 'Lanciafiamme',
    type: 'Fire',
    category: 'Special',
    effectIt: 'Può infliggere Ustione 1.',
  });

  const allMoves: MoveData[] = [
    tackle,
    vineWhip,
    leechSeed,
    razorLeaf,
    solarBeam,
    flamethrower,
  ];
  const movesMap: Record<string, MoveData> = Object.fromEntries(
    allMoves.map((m) => [m.id, m]),
  );

  const bulbasaur = makeSpecies({
    id: 'bulbasaur',
    name: 'Bulbasaur',
    evolutiveStage: 'First',
    learnset: [
      { rank: 'starter', moveId: 'tackle' },
      { rank: 'rookie', moveId: 'leech-seed' },
      { rank: 'ace', moveId: 'solar-beam' },
    ],
  });

  const ivysaur = makeSpecies({
    id: 'ivysaur',
    name: 'Ivysaur',
    evolutiveStage: 'Second',
    learnset: [
      { rank: 'rookie', moveId: 'vine-whip' },
      { rank: 'standard', moveId: 'razor-leaf' },
    ],
  });

  const venusaur = makeSpecies({
    id: 'venusaur',
    name: 'Venusaur',
    evolutiveStage: 'Final',
    learnset: [
      { rank: 'starter', moveId: 'tackle' },
      { rank: 'standard', moveId: 'vine-whip' },
      { rank: 'advanced', moveId: 'razor-leaf' },
      { rank: 'master', moveId: 'solar-beam' },
    ],
  });

  const speciesLearnsetRankMap: Record<string, RankId> = Object.fromEntries(
    venusaur.learnset.map((entry) => [entry.moveId, entry.rank]),
  );

  it('returns empty base entries when modal is closed or rank/species is missing', () => {
    const searchIndex = buildMoveSearchIndex(allMoves);

    expect(
      buildMoveBaseEntries({
        movesModalOpen: false,
        selectedPokemonRank: 'standard',
        selectedSpecies: venusaur,
        moveMode: 'species',
        preEvolutionSpecies: [ivysaur, bulbasaur],
        moves: allMoves,
        movesMap,
        speciesLearnsetRankMap,
        searchIndex,
      }),
    ).toEqual([]);

    expect(
      buildMoveBaseEntries({
        movesModalOpen: true,
        selectedPokemonRank: null,
        selectedSpecies: venusaur,
        moveMode: 'all',
        preEvolutionSpecies: [ivysaur, bulbasaur],
        moves: allMoves,
        movesMap,
        speciesLearnsetRankMap,
        searchIndex,
      }),
    ).toEqual([]);

    expect(
      buildMoveBaseEntries({
        movesModalOpen: true,
        selectedPokemonRank: 'standard',
        selectedSpecies: undefined,
        moveMode: 'all',
        preEvolutionSpecies: [],
        moves: allMoves,
        movesMap,
        speciesLearnsetRankMap,
        searchIndex,
      }),
    ).toEqual([]);
  });

  it('resolves species learnset, locked moves, and preEvolutionStagesBack (1 and 2)', () => {
    const searchIndex = buildMoveSearchIndex(allMoves);
    const entries = buildMoveBaseEntries({
      movesModalOpen: true,
      selectedPokemonRank: 'standard',
      selectedSpecies: venusaur,
      moveMode: 'species',
      preEvolutionSpecies: [ivysaur, bulbasaur],
      moves: allMoves,
      movesMap,
      speciesLearnsetRankMap,
      searchIndex,
    });

    // razor-leaf is 'advanced' on Venusaur (locked at standard), but 'standard' on Ivysaur
    // -> skipped in Venusaur loop and emitted as pre-evolution-1 move.
    // leech-seed is only on Bulbasaur ('rookie') -> emitted as pre-evolution-2 move.
    // solar-beam is 'master' on Venusaur and 'ace' on Bulbasaur (both > standard) -> locked on Venusaur.
    expect(
      entries.map((e) => ({
        id: e.move.id,
        rank: e.rank,
        unlocked: e.unlocked,
        isCurrentRank: e.isCurrentRank,
        preEvolutionName: e.preEvolutionName,
        preEvolutionStagesBack: e.preEvolutionStagesBack,
      })),
    ).toEqual([
      {
        id: 'tackle',
        rank: 'starter',
        unlocked: true,
        isCurrentRank: false,
        preEvolutionName: undefined,
        preEvolutionStagesBack: undefined,
      },
      {
        id: 'vine-whip',
        rank: 'standard',
        unlocked: true,
        isCurrentRank: true,
        preEvolutionName: undefined,
        preEvolutionStagesBack: undefined,
      },
      {
        id: 'solar-beam',
        rank: 'master',
        unlocked: false,
        isCurrentRank: false,
        preEvolutionName: undefined,
        preEvolutionStagesBack: undefined,
      },
      {
        id: 'razor-leaf',
        rank: 'standard',
        unlocked: true,
        isCurrentRank: false,
        preEvolutionName: 'Ivysaur',
        preEvolutionStagesBack: 1,
      },
      {
        id: 'leech-seed',
        rank: 'rookie',
        unlocked: true,
        isCurrentRank: false,
        preEvolutionName: 'Bulbasaur',
        preEvolutionStagesBack: 2,
      },
    ]);
  });

  it('supports Pick<PokemonInstance, "rank"> directly in getLearnsetMoveTpCost', () => {
    const costStage1 = getLearnsetMoveTpCost(
      { rank: 'standard' },
      venusaur,
      'razor-leaf',
      { preEvolutionSpecies: [ivysaur, bulbasaur] },
    );
    const costStage2 = getLearnsetMoveTpCost(
      { rank: 'standard' },
      venusaur,
      'leech-seed',
      { preEvolutionSpecies: [ivysaur, bulbasaur] },
    );

    expect(costStage1.source).toBe('pre-evolution-1');
    expect(costStage1.tpCost).toBe(10);
    expect(costStage2.source).toBe('pre-evolution-2');
    expect(costStage2.tpCost).toBe(10);
  });

  it('returns baseEntries directly when no query or filter is active', () => {
    const searchIndex = buildMoveSearchIndex(allMoves);
    const baseEntries = buildMoveBaseEntries({
      movesModalOpen: true,
      selectedPokemonRank: 'standard',
      selectedSpecies: venusaur,
      moveMode: 'all',
      preEvolutionSpecies: [ivysaur, bulbasaur],
      moves: allMoves,
      movesMap,
      speciesLearnsetRankMap,
      searchIndex,
    });

    const unchanged = filterMoveBaseEntries(baseEntries, {
      query: '   ',
      moveTypeFilter: '',
      moveCategoryFilter: '',
      moveMode: 'all',
      moveRankFilter: 'advanced', // ignored in 'all' mode
    });

    expect(unchanged).toBe(baseEntries);
    expect(unchanged).toHaveLength(allMoves.length);
  });

  it('matches nameIt, name, and effectIt case-insensitively without crossing field boundaries', () => {
    const searchIndex = buildMoveSearchIndex(allMoves);
    const baseEntries = buildMoveBaseEntries({
      movesModalOpen: true,
      selectedPokemonRank: 'standard',
      selectedSpecies: venusaur,
      moveMode: 'all',
      preEvolutionSpecies: [],
      moves: allMoves,
      movesMap,
      speciesLearnsetRankMap,
      searchIndex,
    });

    // Matches Italian name
    expect(
      filterMoveBaseEntries(baseEntries, {
        query: '  LANCIA ',
        moveTypeFilter: '',
        moveCategoryFilter: '',
        moveMode: 'all',
        moveRankFilter: '',
      }).map((e) => e.move.id),
    ).toEqual(['flamethrower']);

    // Matches English name
    expect(
      filterMoveBaseEntries(baseEntries, {
        query: 'vine whip',
        moveTypeFilter: '',
        moveCategoryFilter: '',
        moveMode: 'all',
        moveRankFilter: '',
      }).map((e) => e.move.id),
    ).toEqual(['vine-whip']);

    // Matches Italian effect
    expect(
      filterMoveBaseEntries(baseEntries, {
        query: 'ustione 1',
        moveTypeFilter: '',
        moveCategoryFilter: '',
        moveMode: 'all',
        moveRankFilter: '',
      }).map((e) => e.move.id),
    ).toEqual(['flamethrower']);

    // Exact substring boundaries: must NOT match across nameIt + name concatenation
    expect(
      filterMoveBaseEntries(baseEntries, {
        query: 'azionetackle',
        moveTypeFilter: '',
        moveCategoryFilter: '',
        moveMode: 'all',
        moveRankFilter: '',
      }),
    ).toEqual([]);
  });

  it('applies type, category, and species-mode rank filters accurately', () => {
    const searchIndex = buildMoveSearchIndex(allMoves);
    const speciesEntries = buildMoveBaseEntries({
      movesModalOpen: true,
      selectedPokemonRank: 'standard',
      selectedSpecies: venusaur,
      moveMode: 'species',
      preEvolutionSpecies: [ivysaur, bulbasaur],
      moves: allMoves,
      movesMap,
      speciesLearnsetRankMap,
      searchIndex,
    });

    const filtered = filterMoveBaseEntries(speciesEntries, {
      query: '',
      moveTypeFilter: 'Grass',
      moveCategoryFilter: 'Physical',
      moveMode: 'species',
      moveRankFilter: 'standard',
    });

    expect(filtered.map((e) => e.move.id)).toEqual(['vine-whip', 'razor-leaf']);
  });

  it('guards against missing search strings and refreshes when data.moves is replaced (ensureMoveDetails)', () => {
    const unhydratedMove = {
      ...flamethrower,
      nameIt: undefined as unknown as string,
      name: undefined as unknown as string,
      effectIt: undefined as unknown as string,
    };
    const initialMoves = [unhydratedMove];
    const initialIndex = buildMoveSearchIndex(initialMoves);
    const initialBase = buildMoveBaseEntries({
      movesModalOpen: true,
      selectedPokemonRank: 'standard',
      selectedSpecies: venusaur,
      moveMode: 'all',
      preEvolutionSpecies: [],
      moves: initialMoves,
      movesMap: { [unhydratedMove.id]: unhydratedMove },
      speciesLearnsetRankMap,
      searchIndex: initialIndex,
    });

    expect(
      filterMoveBaseEntries(initialBase, {
        query: 'ustione',
        moveTypeFilter: '',
        moveCategoryFilter: '',
        moveMode: 'all',
        moveRankFilter: '',
      }),
    ).toEqual([]);

    // Simulate ensureMoveDetails replacing data.moves with hydrated effectIt
    const hydratedMoves = [flamethrower];
    const refreshedIndex = buildMoveSearchIndex(hydratedMoves);
    const refreshedBase = buildMoveBaseEntries({
      movesModalOpen: true,
      selectedPokemonRank: 'standard',
      selectedSpecies: venusaur,
      moveMode: 'all',
      preEvolutionSpecies: [],
      moves: hydratedMoves,
      movesMap: { [flamethrower.id]: flamethrower },
      speciesLearnsetRankMap,
      searchIndex: refreshedIndex,
    });

    expect(
      filterMoveBaseEntries(refreshedBase, {
        query: 'ustione',
        moveTypeFilter: '',
        moveCategoryFilter: '',
        moveMode: 'all',
        moveRankFilter: '',
      }).map((e) => e.move.id),
    ).toEqual(['flamethrower']);
  });

  it('indexes and matches English overlay move names and effects alongside Italian fields without crossing boundaries', () => {
    setEnDataOverlayForTests({
      moves: {
        flamethrower: {
          name: 'Flamethrower',
          effect: 'Roll 1 Chance Die to inflict Burn 1 on the target.',
        },
        'solar-beam': {
          name: 'Solar Beam',
          description: 'Absorbs sunlight on the first turn, then fires a beam.',
        },
        tackle: {
          name: 'Body Tackle',
          effect: 'A straightforward physical strike.',
        },
      },
    });

    const searchIndex = buildMoveSearchIndex(allMoves);
    const baseEntries = buildMoveBaseEntries({
      movesModalOpen: true,
      selectedPokemonRank: 'standard',
      selectedSpecies: venusaur,
      moveMode: 'all',
      preEvolutionSpecies: [],
      moves: allMoves,
      movesMap,
      speciesLearnsetRankMap,
      searchIndex,
    });

    // Matches English overlay effect
    expect(
      filterMoveBaseEntries(baseEntries, {
        query: '  INFLICT BURN 1 ',
        moveTypeFilter: '',
        moveCategoryFilter: '',
        moveMode: 'all',
        moveRankFilter: '',
      }).map((e) => e.move.id),
    ).toEqual(['flamethrower']);

    // Matches English overlay description fallback when effect is absent
    expect(
      filterMoveBaseEntries(baseEntries, {
        query: 'absorbs sunlight',
        moveTypeFilter: '',
        moveCategoryFilter: '',
        moveMode: 'all',
        moveRankFilter: '',
      }).map((e) => e.move.id),
    ).toEqual(['solar-beam']);

    // Matches English overlay name override
    expect(
      filterMoveBaseEntries(baseEntries, {
        query: 'body tackle',
        moveTypeFilter: '',
        moveCategoryFilter: '',
        moveMode: 'all',
        moveRankFilter: '',
      }).map((e) => e.move.id),
    ).toEqual(['tackle']);

    // Still matches Italian name and Italian effect in the same index
    expect(
      filterMoveBaseEntries(baseEntries, {
        query: 'ustione 1',
        moveTypeFilter: '',
        moveCategoryFilter: '',
        moveMode: 'all',
        moveRankFilter: '',
      }).map((e) => e.move.id),
    ).toEqual(['flamethrower']);

    // Does NOT cross boundaries between EN name and EN effect or IT effect and EN effect
    expect(
      filterMoveBaseEntries(baseEntries, {
        query: 'body tacklestraightforward',
        moveTypeFilter: '',
        moveCategoryFilter: '',
        moveMode: 'all',
        moveRankFilter: '',
      }),
    ).toEqual([]);
    expect(
      filterMoveBaseEntries(baseEntries, {
        query: 'ustione 1.roll 1',
        moveTypeFilter: '',
        moveCategoryFilter: '',
        moveMode: 'all',
        moveRankFilter: '',
      }),
    ).toEqual([]);
  });
});
