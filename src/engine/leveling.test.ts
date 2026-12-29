import { describe, expect, it } from 'vitest';
import {
  generateWildPokemon,
  rerollWildMoves,
} from './leveling';
import type { MoveData, PokemonSpecies } from '../types';

function makeMove(
  id: string,
  name: string,
  nameIt: string,
  type: MoveData['type'],
  power: number,
): MoveData {
  return {
    id,
    name,
    nameIt,
    type,
    category: power > 0 ? 'Special' : 'Support',
    power,
    accuracyAttributes: ['dexterity'],
    accuracySkills: ['channel'],
    target: 'single',
    effectIt: '',
  };
}

const TEST_MOVES: Record<string, MoveData> = {
  'shadow-ball': makeMove('shadow-ball', 'Shadow Ball', 'Palla Ombra', 'Ghost', 3),
  'sludge-bomb': makeMove('sludge-bomb', 'Sludge Bomb', 'Fangobomba', 'Poison', 3),
  hypnosis: makeMove('hypnosis', 'Hypnosis', 'Ipnosi', 'Psychic', 0),
  'dream-eater': makeMove('dream-eater', 'Dream Eater', 'Mangiasogni', 'Psychic', 4),
  'destiny-bond': makeMove('destiny-bond', 'Destiny Bond', 'Destinobbligato', 'Ghost', 0),
  'night-shade': makeMove('night-shade', 'Night Shade', 'Ombra Notturna', 'Ghost', 2),
  'hex': makeMove('hex', 'Hex', 'Sciagura', 'Ghost', 2),
  'confuse-ray': makeMove('confuse-ray', 'Confuse Ray', 'Stordiraggio', 'Ghost', 0),
  'hyper-beam': makeMove('hyper-beam', 'Hyper Beam', 'Iper Raggio', 'Normal', 5),
};

const GENGAR_SPECIES: PokemonSpecies = {
  id: 'gengar',
  dexNumber: 94,
  name: 'Gengar',
  types: ['Ghost', 'Poison'],
  baseHp: 4,
  attributes: {
    strength: { min: 2, max: 5 },
    dexterity: { min: 3, max: 6 },
    vitality: { min: 2, max: 5 },
    special: { min: 3, max: 7 },
    insight: { min: 2, max: 5 },
  },
  suggestedRank: 'expert',
  evolutiveStage: 'Final',
  evolutionInfoIt: '',
  heightM: 1.5,
  weightKg: 40.5,
  abilities: ['levitate', 'cursed-body'],
  descriptionIt: 'Test Gengar.',
  learnset: [
    { moveId: 'hypnosis', rank: 'starter' },
    { moveId: 'night-shade', rank: 'starter' },
    { moveId: 'confuse-ray', rank: 'rookie' },
    { moveId: 'hex', rank: 'standard' },
    { moveId: 'shadow-ball', rank: 'advanced' },
    { moveId: 'sludge-bomb', rank: 'advanced' },
    { moveId: 'dream-eater', rank: 'expert' },
    { moveId: 'destiny-bond', rank: 'expert' },
    { moveId: 'hyper-beam', rank: 'master' },
  ],
};

describe('rerollWildMoves', () => {
  it('picks up to insight + 3 unique rank-valid moves and excludes higher-rank moves', () => {
    const wild = generateWildPokemon(
      GENGAR_SPECIES,
      'expert',
      TEST_MOVES,
      { archetype: 'special', nickname: 'Gengar Ombra', isAlpha: true },
      () => 0.25,
    );
    const maxMoves = wild.attributes.insight + 3;

    const rerolled = rerollWildMoves(wild, GENGAR_SPECIES, TEST_MOVES, () => 0.7);

    expect(rerolled.length).toBe(maxMoves);
    expect(new Set(rerolled).size).toBe(rerolled.length);
    // master-rank move must not appear for an expert-rank wild
    expect(rerolled).not.toContain('hyper-beam');
    for (const id of rerolled) {
      expect(TEST_MOVES[id]).toBeDefined();
    }
  });

  it('produces a different moveset when extra valid learnset moves exist and does not mutate pokemon', () => {
    const wild = generateWildPokemon(
      GENGAR_SPECIES,
      'expert',
      TEST_MOVES,
      { archetype: 'special', nickname: 'Gengar Ombra', isAlpha: true },
      () => 0.1,
    );
    wild.attributes.insight = 2; // maxMoves = 5, valid expert learnset has 8 moves
    wild.abilityId = 'cursed-body';
    wild.heldItem = 'black-sludge';
    wild.specialWildTag = 'boss';
    const originalKnown = [...wild.knownMoveIds];

    // Even with a constant RNG, rerollWildMoves guarantees a different moveset when extra moves exist
    const rerolled = rerollWildMoves(wild, GENGAR_SPECIES, TEST_MOVES, () => 0.5);

    expect(rerolled).toHaveLength(5);
    expect(new Set(rerolled)).not.toEqual(new Set(originalKnown));
    // Input object is never mutated
    expect(wild.knownMoveIds).toEqual(originalKnown);
    expect(wild.abilityId).toBe('cursed-body');
    expect(wild.heldItem).toBe('black-sludge');
    expect(wild.isAlpha).toBe(true);
    expect(wild.specialWildTag).toBe('boss');
  });

  it('preserves existing moves when learnset is empty', () => {
    const wild = generateWildPokemon(GENGAR_SPECIES, 'expert', TEST_MOVES, {}, () => 0.2);
    const emptyLearnsetSpecies: PokemonSpecies = { ...GENGAR_SPECIES, learnset: [] };

    const rerolled = rerollWildMoves(wild, emptyLearnsetSpecies, TEST_MOVES);

    expect(rerolled).toEqual(wild.knownMoveIds);
    expect(rerolled).not.toBe(wild.knownMoveIds);
  });
});
