import { describe, expect, it } from 'vitest';
import {
  checkEnvChallengeReactionBlock,
  getEnvChallengeDamageReduction,
  rollEnvChallengeEndOfRound,
} from './environment';
import type {
  EnvChallengeId,
  PokemonInstance,
  PokemonSpecies,
} from '../types';

function makePokemon(
  overrides: Partial<PokemonInstance> = {},
): PokemonInstance {
  return {
    instanceId: 'poke-1',
    speciesId: 'eevee',
    nickname: 'Eevee',
    rank: 'standard',
    abilityId: 'adattabilita',
    nature: 'Ardita',
    attributes: {
      strength: 2,
      dexterity: 2,
      vitality: 2,
      special: 2,
      insight: 2,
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
    currentWill: 4,
    trainingPoints: 0,
    happiness: 2,
    loyalty: 2,
    knownMoveIds: [],
    statuses: [],
    ...overrides,
  };
}

function makeSpecies(
  types: PokemonSpecies['types'] = ['Normal'],
): PokemonSpecies {
  return {
    id: 'eevee',
    dexNumber: 133,
    name: 'Eevee',
    types,
    baseHp: 4,
    suggestedRank: 'starter',
    evolutiveStage: 'First',
    evolutionInfoIt: '',
    heightM: 0.3,
    weightKg: 6.5,
    attributes: {
      strength: { min: 1, max: 5 },
      dexterity: { min: 1, max: 5 },
      vitality: { min: 1, max: 5 },
      special: { min: 1, max: 5 },
      insight: { min: 1, max: 5 },
    },
    abilities: ['adattabilita'],
    descriptionIt: '',
    learnset: [],
  };
}

const OTHER_ENVIRONMENTS: readonly (EnvChallengeId | undefined)[] = [
  'none',
  'sewer',
  'dense-jungle',
  'elevated-platforms',
  'sprinklers',
  undefined,
];

describe('environment.ts helpers', () => {
  describe('getEnvChallengeDamageReduction', () => {
    it('returns 2 for enchanted-flowers', () => {
      expect(getEnvChallengeDamageReduction('enchanted-flowers')).toBe(2);
    });

    it('returns 0 for enchanted-flowers when masterOverride is enabled', () => {
      expect(
        getEnvChallengeDamageReduction('enchanted-flowers', {
          masterOverride: true,
        }),
      ).toBe(0);
    });

    it('returns 0 for all other environment values and undefined', () => {
      for (const env of OTHER_ENVIRONMENTS) {
        expect(getEnvChallengeDamageReduction(env)).toBe(0);
      }
    });
  });

  describe('checkEnvChallengeReactionBlock', () => {
    it('blocks evasion in enchanted-flowers', () => {
      const res = checkEnvChallengeReactionBlock(
        'enchanted-flowers',
        'evasion',
      );
      expect(res.blocked).toBe(true);
      expect(res.blockedReason).toContain('Fiori Incantevoli');
    });

    it('allows clash passthrough in enchanted-flowers', () => {
      expect(
        checkEnvChallengeReactionBlock('enchanted-flowers', 'clash'),
      ).toEqual({ blocked: false });
    });

    it('bypasses evasion block in enchanted-flowers when masterOverride is enabled', () => {
      expect(
        checkEnvChallengeReactionBlock('enchanted-flowers', 'evasion', {
          masterOverride: true,
        }),
      ).toEqual({ blocked: false });
    });

    it('does not block evasion or clash in other environments or undefined', () => {
      for (const env of OTHER_ENVIRONMENTS) {
        expect(checkEnvChallengeReactionBlock(env, 'evasion')).toEqual({
          blocked: false,
        });
        expect(checkEnvChallengeReactionBlock(env, 'clash')).toEqual({
          blocked: false,
        });
      }
    });
  });

  describe('rollEnvChallengeEndOfRound (sewer poison)', () => {
    it('formats the sewer poison summary directly when chance dice trigger', () => {
      const seq = [0.99, 0.1, 0.5];
      let idx = 0;
      const rng = () => seq[idx++] ?? 0.1;

      const res = rollEnvChallengeEndOfRound(
        makePokemon({ nickname: 'Rattata' }),
        makeSpecies(['Normal']),
        'sewer',
        rng,
      );

      expect(res).toEqual({
        triggered: true,
        statusToApply: 'poison',
        summaryIt:
          '🌿 Fogna / Discarica: Rattata subisce Veleno (Dadi Opp.: 6, 1, 4)!',
      });
    });

    it('does not trigger when no chance die rolls a 6', () => {
      const res = rollEnvChallengeEndOfRound(
        makePokemon(),
        makeSpecies(['Normal']),
        'sewer',
        () => 0.1,
      );

      expect(res).toEqual({
        triggered: false,
        statusToApply: null,
        summaryIt: null,
      });
    });

    it('skips KO, Poison/Steel types, already poisoned/badlyPoisoned, and Immunity ability Pokémon', () => {
      const alwaysSix = () => 0.99;

      expect(
        rollEnvChallengeEndOfRound(
          makePokemon({ currentHp: 0 }),
          makeSpecies(['Normal']),
          'sewer',
          alwaysSix,
        ).triggered,
      ).toBe(false);

      expect(
        rollEnvChallengeEndOfRound(
          makePokemon(),
          makeSpecies(['Poison']),
          'sewer',
          alwaysSix,
        ).triggered,
      ).toBe(false);

      expect(
        rollEnvChallengeEndOfRound(
          makePokemon(),
          makeSpecies(['Steel']),
          'sewer',
          alwaysSix,
        ).triggered,
      ).toBe(false);

      const escalated = rollEnvChallengeEndOfRound(
        makePokemon({
          statuses: [
            { id: 'poison', roundsElapsed: 0, treatmentSuccesses: 0 },
          ],
        }),
        makeSpecies(['Normal']),
        'sewer',
        alwaysSix,
      );
      expect(escalated.triggered).toBe(true);
      expect(escalated.statusToApply).toBe('badlyPoisoned');

      expect(
        rollEnvChallengeEndOfRound(
          makePokemon({
            statuses: [
              { id: 'badlyPoisoned', roundsElapsed: 0, treatmentSuccesses: 0 },
            ],
          }),
          makeSpecies(['Normal']),
          'sewer',
          alwaysSix,
        ).triggered,
      ).toBe(false);

      expect(
        rollEnvChallengeEndOfRound(
          makePokemon({ abilityId: 'immunity' }),
          makeSpecies(['Normal']),
          'sewer',
          alwaysSix,
        ).triggered,
      ).toBe(false);
    });
  });
});
