import { describe, expect, it } from 'vitest';
import type { MoveData, PokemonInstance } from '../types';
import {
  clearSwitchResetVolatiles,
  doesMoveBypassScreens,
  doesMoveBypassShields,
  getMoveImmunityBypass,
  getMoveTypeEffectivenessOverrides,
  resolveMoveWeatherAccuracy,
  resolveSpecialPostMoveEffects,
} from './moveFormulas';

const fsSpecifier: string = 'node:fs';
const fsModule = (await import(/* @vite-ignore */ fsSpecifier)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};

const allMoves = JSON.parse(
  fsModule.readFileSync(
    new URL('../../public/data/moves.json', import.meta.url),
    'utf8',
  ),
) as MoveData[];
const movesById = new Map<string, MoveData>(allMoves.map((m) => [m.id, m]));

function getMove(id: string): MoveData {
  const m = movesById.get(id);
  if (!m) throw new Error(`Missing move in public/data/moves.json: ${id}`);
  return m;
}

function makePokemon(overrides?: Partial<PokemonInstance>): PokemonInstance {
  return {
    instanceId: 'mon-1',
    speciesId: 'pidgeot',
    nickname: 'Pidgeot',
    rank: 'starter',
    abilityId: 'keen-eye',
    nature: 'Docile',
    attributes: {
      strength: 2,
      dexterity: 3,
      vitality: 2,
      special: 2,
      insight: 2,
    },
    socialAttributes: { tough: 1, cool: 1, beauty: 1, cute: 1, clever: 1 },
    skills: { brawl: 2, channel: 2, evasion: 2, clash: 2 },
    currentHp: 10,
    currentWill: 4,
    trainingPoints: 0,
    happiness: 2,
    loyalty: 2,
    knownMoveIds: [],
    statuses: [],
    ...overrides,
  };
}

describe('moveFormulas weather accuracy & immunity/type override registry', () => {
  it('resolves weather accuracy rules for tuono, tifone, and bora [p. 479, 493, 543]', () => {
    const tuono = getMove('tuono');
    const tifone = getMove('tifone');
    const bora = getMove('bora');

    for (const move of [tuono, tifone]) {
      expect(resolveMoveWeatherAccuracy(move, 'none')).toEqual({
        lowAccuracy: 2,
        neverMiss: false,
        neverMissFromWeather: false,
      });
      expect(resolveMoveWeatherAccuracy(move, 'rain')).toEqual({
        lowAccuracy: 0,
        neverMiss: false,
        neverMissFromWeather: false,
      });
      expect(resolveMoveWeatherAccuracy(move, 'heavy-rain')).toEqual({
        lowAccuracy: 0,
        neverMiss: false,
        neverMissFromWeather: false,
      });
      expect(resolveMoveWeatherAccuracy(move, 'sunny')).toEqual({
        lowAccuracy: 4,
        neverMiss: false,
        neverMissFromWeather: false,
      });
      expect(resolveMoveWeatherAccuracy(move, 'harsh-sunlight')).toEqual({
        lowAccuracy: 4,
        neverMiss: false,
        neverMissFromWeather: false,
      });
      expect(resolveMoveWeatherAccuracy(move, 'hail')).toEqual({
        lowAccuracy: 2,
        neverMiss: false,
        neverMissFromWeather: false,
      });
    }

    expect(resolveMoveWeatherAccuracy(bora, 'none')).toEqual({
      lowAccuracy: 2,
      neverMiss: false,
      neverMissFromWeather: false,
    });
    expect(resolveMoveWeatherAccuracy(bora, 'sunny')).toEqual({
      lowAccuracy: 4,
      neverMiss: false,
      neverMissFromWeather: false,
    });
    expect(resolveMoveWeatherAccuracy(bora, 'harsh-sunlight')).toEqual({
      lowAccuracy: 4,
      neverMiss: false,
      neverMissFromWeather: false,
    });
    expect(resolveMoveWeatherAccuracy(bora, 'hail')).toEqual({
      lowAccuracy: 0,
      neverMiss: true,
      neverMissFromWeather: true,
    });
    expect(resolveMoveWeatherAccuracy(bora, 'snow')).toEqual({
      lowAccuracy: 0,
      neverMiss: true,
      neverMissFromWeather: true,
    });
    expect(resolveMoveWeatherAccuracy(bora, 'rain')).toEqual({
      lowAccuracy: 2,
      neverMiss: false,
      neverMissFromWeather: false,
    });
  });

  it('registers type effectiveness overrides and immunity bypass specs for all 6 moves', () => {
    expect(getMoveTypeEffectivenessOverrides(getMove('liofilizzazione'))).toEqual({
      Water: 'weakness',
    });

    expect(getMoveImmunityBypass(getMove('primopulsar'))).toEqual({
      ignoreWaterImmunities: true,
    });
    expect(getMoveImmunityBypass(getMove('spade-telluriche'))).toEqual({
      ignoreGroundImmunities: true,
    });
    expect(getMoveImmunityBypass(getMove('mille-frecce'))).toEqual({
      ignoreGroundImmunities: true,
      removesDefenderGroundImmunity: true,
    });

    for (const id of ['astrocarica', 'raggio-dombra'] as const) {
      const move = getMove(id);
      expect(doesMoveBypassScreens(move)).toBe(true);
      expect(doesMoveBypassShields(move)).toBe(true);
      expect(getMoveImmunityBypass(move)).toEqual({
        ignoreTypeImmunities: true,
        ignoreDefensiveAbilities: true,
        ignoreWeatherBlocks: true,
      });
    }
  });

  it('sets removeDefenderGroundImmunity on mille-frecce post-move and clears groundImmunityRemoved on battle/switch reset', () => {
    const attacker = makePokemon({ instanceId: 'atk', nickname: 'Zygarde' });
    const defender = makePokemon({ instanceId: 'def', nickname: 'Pidgeot' });
    const post = resolveSpecialPostMoveEffects({
      move: getMove('mille-frecce'),
      attacker,
      defender,
    });
    expect(post.removeDefenderGroundImmunity).toBe(true);
    expect(post.eventsIt.some((e) => e.includes('Mille Frecce'))).toBe(true);

    const marked = { ...defender, groundImmunityRemoved: true };
    const cleaned = clearSwitchResetVolatiles(marked);
    expect('groundImmunityRemoved' in cleaned).toBe(false);
    expect(cleaned.groundImmunityRemoved).toBeUndefined();

    // Legacy save without groundImmunityRemoved loads and resets cleanly
    const legacyJson = JSON.stringify(defender);
    const legacyPokemon = JSON.parse(legacyJson) as PokemonInstance;
    expect(legacyPokemon.groundImmunityRemoved).toBeUndefined();
    const cleanedLegacy = clearSwitchResetVolatiles(legacyPokemon);
    expect('groundImmunityRemoved' in cleanedLegacy).toBe(false);
  });
});
