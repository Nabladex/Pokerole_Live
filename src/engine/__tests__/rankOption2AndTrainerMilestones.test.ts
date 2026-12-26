import { describe, expect, it } from 'vitest';
import type { PokemonInstance, PokemonSpecies } from '../../types';
import { rankUpPokemon } from '../leveling';
import { calculateDerivedStats } from '../ranks';
import { evaluateTrainerRankPromotion } from '../trainer';
import { normalizeTrainer } from '../trainerNormalize';

function makeSpecies(
  id: string,
  overrides: Partial<PokemonSpecies> = {},
): PokemonSpecies {
  return {
    id,
    dexNumber: 1,
    name: id,
    types: ['Psychic'],
    baseHp: 4,
    attributes: {
      strength: { min: 1, max: 3 },
      dexterity: { min: 1, max: 4 },
      vitality: { min: 1, max: 3 },
      special: { min: 2, max: 5 },
      insight: { min: 2, max: 6 },
    },
    abilities: ['synchronize'],
    suggestedRank: 'starter',
    evolutiveStage: 'First',
    evolutionInfoIt: '',
    heightM: 0.9,
    weightKg: 19.5,
    descriptionIt: '',
    learnset: [],
    ...overrides,
  };
}

function makePokemon(
  overrides: Partial<PokemonInstance> = {},
): PokemonInstance {
  return {
    instanceId: 'pkmn-test-1',
    speciesId: 'abra-test',
    nickname: 'Abra',
    rank: 'rookie',
    abilityId: 'synchronize',
    nature: 'Audace',
    attributes: {
      strength: 1,
      dexterity: 2,
      vitality: 2,
      special: 3,
      insight: 5,
    },
    socialAttributes: {
      tough: 1,
      cool: 1,
      beauty: 1,
      cute: 1,
      clever: 1,
    },
    skills: {},
    currentHp: 6,
    currentWill: 8,
    trainingPoints: 10,
    happiness: 2,
    loyalty: 2,
    knownMoveIds: [],
    statuses: [],
    ...overrides,
  };
}

function makeSpeciesList(count: number, prefix = 'sp'): string[] {
  return Array.from({ length: count }, (_, idx) => `${prefix}-${idx + 1}`);
}

describe('rankUpPokemon Trainer rank ceiling & Master override (Corebook pp. 31, 111)', () => {
  const species = makeSpecies('abra-test');

  it('blocks promotion above trainerRank without allowMasterOverride and preserves TP', () => {
    const mon = makePokemon({ rank: 'rookie', trainingPoints: 5 });
    const res = rankUpPokemon(mon, species, 'videogame', {
      spendTp: true,
      trainerRank: 'rookie',
    });

    expect(res.ok).toBe(false);
    expect(res.errorIt).toContain('oltre il Rango del suo Allenatore');
    expect(res.newRank).toBe('rookie');
    expect(res.updatedPokemon.rank).toBe('rookie');
    expect(res.updatedPokemon.trainingPoints).toBe(5);
    expect(res.tpSpent).toBe(0);
  });

  it('allows promotion when nextRank is within trainerRank', () => {
    const mon = makePokemon({ rank: 'rookie', trainingPoints: 20 });
    const res = rankUpPokemon(mon, species, 'videogame', {
      spendTp: true,
      trainerRank: 'standard',
    });

    expect(res.ok).toBe(true);
    expect(res.newRank).toBe('standard');
    expect(res.updatedPokemon.rank).toBe('standard');
  });

  it('allows promotion above trainerRank when allowMasterOverride is true', () => {
    const mon = makePokemon({ rank: 'rookie', trainingPoints: 5 });
    const res = rankUpPokemon(mon, species, 'videogame', {
      spendTp: false,
      trainerRank: 'rookie',
      allowMasterOverride: true,
    });

    expect(res.ok).toBe(true);
    expect(res.newRank).toBe('standard');
    expect(res.updatedPokemon.rank).toBe('standard');
  });

  it('preserves backward compatibility when trainerRank is omitted', () => {
    const mon = makePokemon({ rank: 'rookie', trainingPoints: 5 });
    const res = rankUpPokemon(mon, species, 'videogame');

    expect(res.ok).toBe(true);
    expect(res.newRank).toBe('standard');
  });
});

describe('calculateDerivedStats Option 2 Insight Max HP (Corebook p. 27)', () => {
  const highInsightSpecies = makeSpecies('alakazam-test', {
    baseHp: 4,
    attributes: {
      strength: { min: 1, max: 3 },
      dexterity: { min: 2, max: 5 },
      vitality: { min: 1, max: 3 },
      special: { min: 2, max: 6 },
      insight: { min: 2, max: 6 },
    },
  });

  const highVitalitySpecies = makeSpecies('snorlax-test', {
    baseHp: 6,
    attributes: {
      strength: { min: 2, max: 5 },
      dexterity: { min: 1, max: 2 },
      vitality: { min: 3, max: 6 },
      special: { min: 1, max: 3 },
      insight: { min: 1, max: 4 },
    },
  });

  it('uses Insight for Max HP in videogame mode when option2HpAttribute is insight and insight.max > vitality.max', () => {
    const mon = makePokemon({
      rank: 'standard',
      option2HpAttribute: 'insight',
      attributes: {
        strength: 1,
        dexterity: 2,
        vitality: 2,
        special: 4,
        insight: 5,
      },
    });

    const stats = calculateDerivedStats(mon, highInsightSpecies, 'videogame');
    expect(stats.maxHp).toBe(4 + 5);
  });

  it('defaults to Vitality when option2HpAttribute is omitted or vitality', () => {
    const monDefault = makePokemon({
      rank: 'standard',
      attributes: {
        strength: 1,
        dexterity: 2,
        vitality: 2,
        special: 4,
        insight: 5,
      },
    });
    const monVitality = makePokemon({
      ...monDefault,
      option2HpAttribute: 'vitality',
    });

    expect(
      calculateDerivedStats(monDefault, highInsightSpecies, 'videogame').maxHp,
    ).toBe(4 + 2);
    expect(
      calculateDerivedStats(monVitality, highInsightSpecies, 'videogame').maxHp,
    ).toBe(4 + 2);
  });

  it('falls back safely to Vitality when insight.max is not higher than vitality.max', () => {
    const mon = makePokemon({
      rank: 'standard',
      option2HpAttribute: 'insight',
      attributes: {
        strength: 2,
        dexterity: 1,
        vitality: 3,
        special: 1,
        insight: 4,
      },
    });

    const stats = calculateDerivedStats(mon, highVitalitySpecies, 'videogame');
    expect(stats.maxHp).toBe(6 + 3);
  });

  it('uses Vitality in tabletop defense mode even when option2HpAttribute is insight', () => {
    const mon = makePokemon({
      rank: 'standard',
      option2HpAttribute: 'insight',
      attributes: {
        strength: 1,
        dexterity: 2,
        vitality: 2,
        special: 4,
        insight: 5,
      },
    });

    const stats = calculateDerivedStats(mon, highInsightSpecies, 'tabletop');
    expect(stats.maxHp).toBe(4 + 2);
  });

  it('uses transformedState.originalAttributes.insight for transformed Pokémon with Option 2 Insight HP', () => {
    const mon = makePokemon({
      rank: 'standard',
      option2HpAttribute: 'insight',
      attributes: {
        strength: 5,
        dexterity: 5,
        vitality: 1,
        special: 1,
        insight: 1,
      },
      transformedState: {
        copiedSpeciesId: 'machamp',
        copiedName: 'Machamp',
        copiedTypes: ['Normal'],
        originalSpeciesId: highInsightSpecies.id,
        originalAbilityId: 'synchronize',
        originalMoves: [],
        originalAttributes: {
          strength: 1,
          dexterity: 2,
          vitality: 2,
          special: 4,
          insight: 6,
        },
      },
    });

    const stats = calculateDerivedStats(mon, highInsightSpecies, 'videogame');
    expect(stats.maxHp).toBe(4 + 6);
  });
});

describe('evaluateTrainerRankPromotion Corebook v3.0 milestones (pp. 30-31)', () => {
  it('enforces AND logic for Advanced rank (4 badges AND 30 seen species)', () => {
    const badgesOnly = evaluateTrainerRankPromotion(
      normalizeTrainer({
        name: 'Red',
        rank: 'standard',
        badges: 4,
        pokedex: { seenSpeciesIds: makeSpeciesList(29), caughtSpeciesIds: [] },
      }),
      [],
    );
    expect(badgesOnly.canPromote).toBe(false);
    expect(badgesOnly.seenCount).toBe(29);

    const seenOnly = evaluateTrainerRankPromotion(
      normalizeTrainer({
        name: 'Red',
        rank: 'standard',
        badges: 3,
        pokedex: { seenSpeciesIds: makeSpeciesList(30), caughtSpeciesIds: [] },
      }),
      [],
    );
    expect(seenOnly.canPromote).toBe(false);

    const bothMet = evaluateTrainerRankPromotion(
      normalizeTrainer({
        name: 'Red',
        rank: 'standard',
        badges: 4,
        pokedex: { seenSpeciesIds: makeSpeciesList(30), caughtSpeciesIds: [] },
      }),
      [],
    );
    expect(bothMet.canPromote).toBe(true);
    expect(bothMet.nextRank).toBe('advanced');

    const withOverride = evaluateTrainerRankPromotion(
      normalizeTrainer({
        name: 'Red',
        rank: 'standard',
        badges: 1,
      }),
      [],
      [],
      { masterOverride: true },
    );
    expect(withOverride.canPromote).toBe(true);
  });

  it('enforces AND logic for Expert rank (8 badges AND 50 seen species)', () => {
    const missingSeen = evaluateTrainerRankPromotion(
      normalizeTrainer({
        name: 'Blue',
        rank: 'advanced',
        badges: 8,
        pokedex: { seenSpeciesIds: makeSpeciesList(49), caughtSpeciesIds: [] },
      }),
      [],
    );
    expect(missingSeen.canPromote).toBe(false);

    const bothMet = evaluateTrainerRankPromotion(
      normalizeTrainer({
        name: 'Blue',
        rank: 'advanced',
        badges: 8,
        pokedex: { seenSpeciesIds: makeSpeciesList(48), caughtSpeciesIds: [] },
      }),
      [makePokemon({ speciesId: 'roster-1' })],
      [makePokemon({ instanceId: 'box-1', speciesId: 'roster-2' })],
    );
    expect(bothMet.seenCount).toBe(50);
    expect(bothMet.canPromote).toBe(true);
    expect(bothMet.nextRank).toBe('expert');
  });

  it('checks seen-species thresholds for Ace (80) and Master (150) and removes Champion ribbon requirement', () => {
    const aceBlocked = evaluateTrainerRankPromotion(
      normalizeTrainer({
        name: 'Cynthia',
        rank: 'expert',
        badges: 8,
        pokedex: { seenSpeciesIds: makeSpeciesList(79), caughtSpeciesIds: [] },
      }),
      [],
    );
    expect(aceBlocked.canPromote).toBe(false);

    const aceReady = evaluateTrainerRankPromotion(
      normalizeTrainer({
        name: 'Cynthia',
        rank: 'expert',
        badges: 8,
        pokedex: { seenSpeciesIds: makeSpeciesList(80), caughtSpeciesIds: [] },
      }),
      [],
    );
    expect(aceReady.canPromote).toBe(true);
    expect(aceReady.nextRank).toBe('ace');

    const masterBlocked = evaluateTrainerRankPromotion(
      normalizeTrainer({
        name: 'Cynthia',
        rank: 'ace',
        badges: 8,
        pokedex: { seenSpeciesIds: makeSpeciesList(149), caughtSpeciesIds: [] },
      }),
      [],
    );
    expect(masterBlocked.canPromote).toBe(false);

    const masterReady = evaluateTrainerRankPromotion(
      normalizeTrainer({
        name: 'Cynthia',
        rank: 'ace',
        badges: 8,
        pokedex: { seenSpeciesIds: makeSpeciesList(150), caughtSpeciesIds: [] },
      }),
      [],
    );
    expect(masterReady.canPromote).toBe(true);
    expect(masterReady.nextRank).toBe('master');

    const championNoRibbons = evaluateTrainerRankPromotion(
      normalizeTrainer({
        name: 'Cynthia',
        rank: 'master',
        badges: 8,
        ribbons: [],
        pokedex: { seenSpeciesIds: makeSpeciesList(150), caughtSpeciesIds: [] },
      }),
      [],
    );
    expect(championNoRibbons.canPromote).toBe(true);
    expect(championNoRibbons.nextRank).toBe('champion');
    expect(championNoRibbons.ribbonCount).toBe(0);
  });
});
