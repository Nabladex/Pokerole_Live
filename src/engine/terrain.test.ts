import { describe, expect, it } from 'vitest';
import {
  checkPsychicTerrainReactionBlock,
  checkTerrainStatusImmunity,
  getTerrainDamagePoolBonus,
  getTerrainEffectiveMovePower,
} from './terrain';
import type { PokemonInstance, PokemonSpecies, TerrainId } from '../types';

type TerrainPokemonFixture = Pick<
  PokemonInstance,
  | 'nickname'
  | 'abilityId'
  | 'volatileAbilityId'
  | 'heldItem'
  | 'itemKnockedOff'
  | 'itemConsumedInBattle'
>;

function makePokemon(
  overrides: Partial<TerrainPokemonFixture> = {},
): TerrainPokemonFixture {
  return {
    nickname: 'Pikachu',
    abilityId: 'statico',
    ...overrides,
  };
}

function makeSpecies(
  types: PokemonSpecies['types'],
): Pick<PokemonSpecies, 'types'> {
  return { types };
}

describe('terrain.ts helpers', () => {
  describe('getTerrainDamagePoolBonus', () => {
    it('grants +1 damage die for matching terrain and move type', () => {
      expect(getTerrainDamagePoolBonus('grassy', 'Grass')).toBe(1);
      expect(getTerrainDamagePoolBonus('electric', 'Electric')).toBe(1);
      expect(getTerrainDamagePoolBonus('psychic', 'Psychic')).toBe(1);
    });

    it('returns 0 for misty terrain, non-matching types, none, or undefined', () => {
      expect(getTerrainDamagePoolBonus('misty', 'Fairy')).toBe(0);
      expect(getTerrainDamagePoolBonus('misty', 'Dragon')).toBe(0);
      expect(getTerrainDamagePoolBonus('grassy', 'Fire')).toBe(0);
      expect(getTerrainDamagePoolBonus('electric', 'Water')).toBe(0);
      expect(getTerrainDamagePoolBonus('psychic', 'Dark')).toBe(0);
      expect(getTerrainDamagePoolBonus('none', 'Grass')).toBe(0);
      expect(getTerrainDamagePoolBonus(undefined, 'Electric')).toBe(0);
    });
  });

  describe('getTerrainEffectiveMovePower', () => {
    it('sets Physical and Special Dragon move power to 0 under Misty Terrain', () => {
      expect(
        getTerrainEffectiveMovePower(
          'misty',
          { category: 'Physical', power: 4 },
          'Dragon',
        ),
      ).toBe(0);
      expect(
        getTerrainEffectiveMovePower(
          'misty',
          { category: 'Special', power: 5 },
          'Dragon',
        ),
      ).toBe(0);
    });

    it('leaves Support Dragon moves unchanged under Misty Terrain', () => {
      expect(
        getTerrainEffectiveMovePower(
          'misty',
          { category: 'Support', power: 0 },
          'Dragon',
        ),
      ).toBe(0);
      expect(
        getTerrainEffectiveMovePower(
          'misty',
          { category: 'Support', power: 3 },
          'Dragon',
        ),
      ).toBe(3);
    });

    it('leaves non-Dragon moves and other terrains unchanged', () => {
      expect(
        getTerrainEffectiveMovePower(
          'misty',
          { category: 'Special', power: 4 },
          'Fairy',
        ),
      ).toBe(4);
      const otherTerrains: Array<TerrainId | undefined> = [
        'none',
        'grassy',
        'electric',
        'psychic',
        undefined,
      ];
      for (const terrain of otherTerrains) {
        expect(
          getTerrainEffectiveMovePower(
            terrain,
            { category: 'Physical', power: 4 },
            'Dragon',
          ),
        ).toBe(4);
      }
    });
  });

  describe('checkTerrainStatusImmunity', () => {
    it('blocks all statuses under Misty Terrain for both grounded and airborne Pokémon', () => {
      const grounded = checkTerrainStatusImmunity(
        'misty',
        makePokemon({ nickname: 'Bulbasaur' }),
        makeSpecies(['Grass', 'Poison']),
        'burn1',
      );
      expect(grounded.blocked).toBe(true);
      expect(grounded.blockedReason).toContain('Campo Nebbioso');

      const flying = checkTerrainStatusImmunity(
        'misty',
        makePokemon({ nickname: 'Pidgeot' }),
        makeSpecies(['Normal', 'Flying']),
        'paralysis',
      );
      expect(flying.blocked).toBe(true);
      expect(flying.blockedReason).toContain('Pidgeot');

      const levitating = checkTerrainStatusImmunity(
        'misty',
        makePokemon({ nickname: 'Gengar', abilityId: 'levitate' }),
        makeSpecies(['Ghost', 'Poison']),
        'sleep',
      );
      expect(levitating.blocked).toBe(true);
    });

    it('blocks sleep under Electric Terrain for grounded Pokémon only', () => {
      const groundedSleep = checkTerrainStatusImmunity(
        'electric',
        makePokemon({ nickname: 'Raichu' }),
        makeSpecies(['Electric']),
        'sleep',
      );
      expect(groundedSleep.blocked).toBe(true);
      expect(groundedSleep.blockedReason).toContain('Campo Elettrico');

      // Non-sleep status is not blocked by Electric Terrain
      expect(
        checkTerrainStatusImmunity(
          'electric',
          makePokemon({ nickname: 'Raichu' }),
          makeSpecies(['Electric']),
          'burn1',
        ),
      ).toEqual({ blocked: false });

      // Airborne Pokémon (Flying, Levitate, Air Balloon) are NOT immune to sleep
      expect(
        checkTerrainStatusImmunity(
          'electric',
          makePokemon({ nickname: 'Pidgeot' }),
          makeSpecies(['Normal', 'Flying']),
          'sleep',
        ),
      ).toEqual({ blocked: false });

      expect(
        checkTerrainStatusImmunity(
          'electric',
          makePokemon({ nickname: 'Rotom', abilityId: 'levitate' }),
          makeSpecies(['Electric', 'Ghost']),
          'sleep',
        ),
      ).toEqual({ blocked: false });

      expect(
        checkTerrainStatusImmunity(
          'electric',
          makePokemon({ nickname: 'Heatran', heldItem: 'palloncino' }),
          makeSpecies(['Fire', 'Steel']),
          'sleep',
        ),
      ).toEqual({ blocked: false });
    });

    it('respects Terastallize grounding changes under Electric Terrain', () => {
      // Flying Pokémon Terastallized to Electric becomes grounded -> immune to sleep
      const teraGrounded = checkTerrainStatusImmunity(
        'electric',
        makePokemon({ nickname: 'Zapdos' }),
        makeSpecies(['Electric', 'Flying']),
        'sleep',
        { activeTransform: { kind: 'terastallize', teraType: 'Electric' } },
      );
      expect(teraGrounded.blocked).toBe(true);

      // Grounded Pokémon Terastallized to Flying becomes airborne -> not immune to sleep
      const teraAirborne = checkTerrainStatusImmunity(
        'electric',
        makePokemon({ nickname: 'Pikachu' }),
        makeSpecies(['Electric']),
        'sleep',
        { activeTransform: { kind: 'terastallize', teraType: 'Flying' } },
      );
      expect(teraAirborne).toEqual({ blocked: false });
    });

    it('allows status infliction when terrain is none/undefined/other or masterOverride is true', () => {
      expect(
        checkTerrainStatusImmunity(
          'none',
          makePokemon(),
          makeSpecies(['Normal']),
          'sleep',
        ),
      ).toEqual({ blocked: false });
      expect(
        checkTerrainStatusImmunity(
          undefined,
          makePokemon(),
          makeSpecies(['Normal']),
          'sleep',
        ),
      ).toEqual({ blocked: false });
      expect(
        checkTerrainStatusImmunity(
          'grassy',
          makePokemon(),
          makeSpecies(['Normal']),
          'sleep',
        ),
      ).toEqual({ blocked: false });
      expect(
        checkTerrainStatusImmunity(
          'misty',
          makePokemon(),
          makeSpecies(['Normal']),
          'burn1',
          { masterOverride: true },
        ),
      ).toEqual({ blocked: false });
      expect(
        checkTerrainStatusImmunity(
          'electric',
          makePokemon(),
          makeSpecies(['Normal']),
          'sleep',
          { masterOverride: true },
        ),
      ).toEqual({ blocked: false });
    });
  });

  describe('checkPsychicTerrainReactionBlock', () => {
    it('blocks grounded defender using a clashMove with reaction or lateReaction', () => {
      const reactionClash = checkPsychicTerrainReactionBlock(
        'psychic',
        makePokemon({ nickname: 'Alakazam' }),
        makeSpecies(['Psychic']),
        undefined,
        { clashMove: { reaction: 1 } },
      );
      expect(reactionClash.blocked).toBe(true);
      expect(reactionClash.blockedReason).toContain('Campo Psichico');

      const lateReactionClash = checkPsychicTerrainReactionBlock(
        'psychic',
        makePokemon({ nickname: 'Alakazam' }),
        makeSpecies(['Psychic']),
        undefined,
        { clashMove: { lateReaction: 1 } },
      );
      expect(lateReactionClash.blocked).toBe(true);
    });

    it('blocks grounded defender when isReactionMove or isDelayedReactionMove flags are set', () => {
      expect(
        checkPsychicTerrainReactionBlock(
          'psychic',
          makePokemon({ nickname: 'Lucario' }),
          makeSpecies(['Fight', 'Steel']),
          undefined,
          { isReactionMove: true },
        ).blocked,
      ).toBe(true);

      expect(
        checkPsychicTerrainReactionBlock(
          'psychic',
          makePokemon({ nickname: 'Lucario' }),
          makeSpecies(['Fight', 'Steel']),
          undefined,
          { isDelayedReactionMove: true },
        ).blocked,
      ).toBe(true);
    });

    it('does not block standard evasion or non-reaction clash moves even if incomingMove has reaction', () => {
      expect(
        checkPsychicTerrainReactionBlock(
          'psychic',
          makePokemon({ nickname: 'Lucario' }),
          makeSpecies(['Fight', 'Steel']),
          { reaction: 2 },
        ),
      ).toEqual({ blocked: false });

      expect(
        checkPsychicTerrainReactionBlock(
          'psychic',
          makePokemon({ nickname: 'Lucario' }),
          makeSpecies(['Fight', 'Steel']),
          { reaction: 1 },
          { clashMove: { reaction: 0, lateReaction: 0 } },
        ),
      ).toEqual({ blocked: false });
    });

    it('exempts airborne defenders and respects defenderTransform Terastallize', () => {
      expect(
        checkPsychicTerrainReactionBlock(
          'psychic',
          makePokemon({ nickname: 'Staraptor' }),
          makeSpecies(['Normal', 'Flying']),
          undefined,
          { clashMove: { reaction: 1 } },
        ),
      ).toEqual({ blocked: false });

      expect(
        checkPsychicTerrainReactionBlock(
          'psychic',
          makePokemon({ nickname: 'Flygon', abilityId: 'levitate' }),
          makeSpecies(['Ground', 'Dragon']),
          undefined,
          { isReactionMove: true },
        ),
      ).toEqual({ blocked: false });

      // Grounded defender Terastallized to Flying is exempt
      expect(
        checkPsychicTerrainReactionBlock(
          'psychic',
          makePokemon({ nickname: 'Lucario' }),
          makeSpecies(['Fight', 'Steel']),
          undefined,
          {
            isReactionMove: true,
            defenderTransform: { kind: 'terastallize', teraType: 'Flying' },
          },
        ),
      ).toEqual({ blocked: false });

      // Flying defender Terastallized to Fighting becomes grounded -> blocked
      expect(
        checkPsychicTerrainReactionBlock(
          'psychic',
          makePokemon({ nickname: 'Staraptor' }),
          makeSpecies(['Normal', 'Flying']),
          undefined,
          {
            isReactionMove: true,
            defenderTransform: { kind: 'terastallize', teraType: 'Fight' },
          },
        ).blocked,
      ).toBe(true);
    });

    it('bypasses block with masterOverride and does not block on non-psychic terrains', () => {
      expect(
        checkPsychicTerrainReactionBlock(
          'psychic',
          makePokemon(),
          makeSpecies(['Normal']),
          undefined,
          { clashMove: { reaction: 1 }, masterOverride: true },
        ),
      ).toEqual({ blocked: false });

      const otherTerrains: Array<TerrainId | undefined> = [
        'none',
        'grassy',
        'electric',
        'misty',
        undefined,
      ];
      for (const terrain of otherTerrains) {
        expect(
          checkPsychicTerrainReactionBlock(
            terrain,
            makePokemon(),
            makeSpecies(['Normal']),
            undefined,
            { clashMove: { reaction: 1 }, isReactionMove: true },
          ),
        ).toEqual({ blocked: false });
      }
    });
  });
});
