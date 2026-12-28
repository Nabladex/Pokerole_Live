import { describe, expect, it } from 'vitest';
import {
  FREEZE_ICE_BLOCK_DEFENSE,
  FREEZE_ICE_BLOCK_MAX_HP,
  SNOW_FREEZE_ICE_BLOCK_DEFENSE,
  SNOW_FREEZE_ICE_BLOCK_MAX_HP,
  canOverwriteWeather,
  checkExtremeWeatherMoveBlock,
  detectWeatherFromMove,
  doesWeatherRemoveFlyingWeaknesses,
  getEffectiveWeatherForPokemon,
  getFreezeIceBlockStats,
  getWeatherEndOfRoundDamage,
  getWeatherFinalDamageReduction,
  getWeatherFreezeChanceBonus,
  hasAirLockOnField,
  hasCloudNine,
  hasUtilityUmbrella,
  isRainWeather,
  isSnowOrHailWeather,
  isSunnyWeather,
  resolvePokemonFieldContext,
  rollExtremeWeatherStartOfRoundHazard,
  type WeatherContextPokemon,
} from './weather';
import { calculateDamagePool, resolveReaction } from './combat';
import { calculateDerivedStats } from './ranks';
import type {
  MoveData,
  PokemonInstance,
  PokemonSpecies,
  WeatherId,
} from '../types';

function makeMove(overrides: Partial<MoveData> = {}): MoveData {
  return {
    id: 'test-move',
    name: 'Test Move',
    nameIt: 'Mossa Test',
    type: 'Normal',
    category: 'Support',
    power: 0,
    accuracyAttributes: ['dexterity'],
    accuracySkills: ['channel'],
    target: 'battlefield',
    effectIt: '',
    ...overrides,
  };
}

const ALL_WEATHERS: readonly WeatherId[] = [
  'none',
  'sunny',
  'rain',
  'sandstorm',
  'hail',
  'snow',
  'harsh-sunlight',
  'heavy-rain',
  'strong-winds',
];

describe('weather.ts helpers', () => {
  describe('isSunnyWeather', () => {
    it('returns true only for sunny and harsh-sunlight', () => {
      expect(isSunnyWeather('sunny')).toBe(true);
      expect(isSunnyWeather('harsh-sunlight')).toBe(true);
      for (const w of ALL_WEATHERS) {
        if (w !== 'sunny' && w !== 'harsh-sunlight') {
          expect(isSunnyWeather(w)).toBe(false);
        }
      }
      expect(isSunnyWeather(undefined)).toBe(false);
    });
  });

  describe('isRainWeather', () => {
    it('returns true only for rain and heavy-rain', () => {
      expect(isRainWeather('rain')).toBe(true);
      expect(isRainWeather('heavy-rain')).toBe(true);
      for (const w of ALL_WEATHERS) {
        if (w !== 'rain' && w !== 'heavy-rain') {
          expect(isRainWeather(w)).toBe(false);
        }
      }
      expect(isRainWeather(undefined)).toBe(false);
    });
  });

  describe('isSnowOrHailWeather', () => {
    it('returns true only for snow and hail', () => {
      expect(isSnowOrHailWeather('snow')).toBe(true);
      expect(isSnowOrHailWeather('hail')).toBe(true);
      for (const w of ALL_WEATHERS) {
        if (w !== 'snow' && w !== 'hail') {
          expect(isSnowOrHailWeather(w)).toBe(false);
        }
      }
      expect(isSnowOrHailWeather(undefined)).toBe(false);
    });
  });

  describe('detectWeatherFromMove', () => {
    it('detects snow weather from all mapped snow move IDs (case and whitespace insensitive)', () => {
      expect(detectWeatherFromMove(makeMove({ id: 'vista-innevata' }))).toBe(
        'snow',
      );
      expect(detectWeatherFromMove(makeMove({ id: 'nevicata' }))).toBe('snow');
      expect(detectWeatherFromMove(makeMove({ id: 'snowscape' }))).toBe('snow');
      expect(detectWeatherFromMove(makeMove({ id: 'freddura' }))).toBe('snow');
      expect(detectWeatherFromMove(makeMove({ id: 'chilly-reception' }))).toBe(
        'snow',
      );
      expect(detectWeatherFromMove(makeMove({ id: '  SNOWSCAPE  ' }))).toBe(
        'snow',
      );
    });

    it('detects rain, sunny, sandstorm, and hail from mapped move IDs', () => {
      expect(detectWeatherFromMove(makeMove({ id: 'pioggiadanza' }))).toBe(
        'rain',
      );
      expect(detectWeatherFromMove(makeMove({ id: 'rain-dance' }))).toBe(
        'rain',
      );
      expect(detectWeatherFromMove(makeMove({ id: 'giornodisole' }))).toBe(
        'sunny',
      );
      expect(detectWeatherFromMove(makeMove({ id: 'sunny-day' }))).toBe(
        'sunny',
      );
      expect(detectWeatherFromMove(makeMove({ id: 'terrempesta' }))).toBe(
        'sandstorm',
      );
      expect(detectWeatherFromMove(makeMove({ id: 'sandstorm' }))).toBe(
        'sandstorm',
      );
      expect(detectWeatherFromMove(makeMove({ id: 'grandine' }))).toBe('hail');
      expect(detectWeatherFromMove(makeMove({ id: 'hail' }))).toBe('hail');
    });

    it('falls back to Italian effectIt text when move ID is not in WEATHER_MOVE_MAP', () => {
      expect(
        detectWeatherFromMove(
          makeMove({
            id: 'custom-rain',
            effectIt: 'Attiva il Meteo Pioggia per 4 Round.',
          }),
        ),
      ).toBe('rain');
      expect(
        detectWeatherFromMove(
          makeMove({
            id: 'custom-sun',
            effectIt: 'Attiva il Meteo Sole Cocente sul campo.',
          }),
        ),
      ).toBe('sunny');
      expect(
        detectWeatherFromMove(
          makeMove({
            id: 'custom-sand',
            effectIt: 'Attiva il Meteo Tempesta di Sabbia.',
          }),
        ),
      ).toBe('sandstorm');
      expect(
        detectWeatherFromMove(
          makeMove({
            id: 'custom-snow',
            effectIt: 'Attiva il Meteo Neve per 4 Round.',
          }),
        ),
      ).toBe('snow');
      expect(
        detectWeatherFromMove(
          makeMove({
            id: 'custom-snow-no-article',
            effectIt: 'Bersaglia il Campo di Lotta. Attiva Meteo Neve. Durata 4 Round.',
          }),
        ),
      ).toBe('snow');
      expect(
        detectWeatherFromMove(
          makeMove({
            id: 'custom-hail',
            effectIt: 'Attiva il Meteo Bufera sul campo.',
          }),
        ),
      ).toBe('hail');
    });

    it('returns null for non-weather moves', () => {
      expect(
        detectWeatherFromMove(
          makeMove({ id: 'azione', effectIt: 'Infligge danno fisico.' }),
        ),
      ).toBeNull();
      expect(
        detectWeatherFromMove(makeMove({ id: 'empty-effect', effectIt: '' })),
      ).toBeNull();
    });
  });

  describe('getWeatherFinalDamageReduction', () => {
    it('reduces Water damage by 1 under sunny and Fire damage by 1 under rain', () => {
      expect(getWeatherFinalDamageReduction('sunny', 'Water')).toBe(1);
      expect(getWeatherFinalDamageReduction('rain', 'Fire')).toBe(1);
    });

    it('returns 0 for non-matching types, extreme weather, none, or undefined', () => {
      expect(getWeatherFinalDamageReduction('sunny', 'Fire')).toBe(0);
      expect(getWeatherFinalDamageReduction('rain', 'Water')).toBe(0);
      expect(getWeatherFinalDamageReduction('harsh-sunlight', 'Water')).toBe(0);
      expect(getWeatherFinalDamageReduction('heavy-rain', 'Fire')).toBe(0);
      expect(getWeatherFinalDamageReduction('snow', 'Water')).toBe(0);
      expect(getWeatherFinalDamageReduction('none', 'Water')).toBe(0);
      expect(getWeatherFinalDamageReduction(undefined, 'Fire')).toBe(0);
    });
  });

  describe('checkExtremeWeatherMoveBlock', () => {
    it('blocks Water moves under harsh-sunlight and Fire moves under heavy-rain', () => {
      const harshWater = checkExtremeWeatherMoveBlock('harsh-sunlight', 'Water');
      expect(harshWater.blocked).toBe(true);
      expect(harshWater.blockedReason).toContain('Meteo Desertico');

      const heavyFire = checkExtremeWeatherMoveBlock('heavy-rain', 'Fire');
      expect(heavyFire.blocked).toBe(true);
      expect(heavyFire.blockedReason).toContain('Meteo Temporale');
    });

    it('allows blocked moves when masterOverride is enabled', () => {
      expect(
        checkExtremeWeatherMoveBlock('harsh-sunlight', 'Water', {
          masterOverride: true,
        }),
      ).toEqual({ blocked: false });
      expect(
        checkExtremeWeatherMoveBlock('heavy-rain', 'Fire', {
          masterOverride: true,
        }),
      ).toEqual({ blocked: false });
    });

    it('does not block other move types or non-blocking weathers', () => {
      expect(checkExtremeWeatherMoveBlock('harsh-sunlight', 'Fire')).toEqual({
        blocked: false,
      });
      expect(checkExtremeWeatherMoveBlock('heavy-rain', 'Water')).toEqual({
        blocked: false,
      });
      expect(checkExtremeWeatherMoveBlock('sunny', 'Water')).toEqual({
        blocked: false,
      });
      expect(checkExtremeWeatherMoveBlock('rain', 'Fire')).toEqual({
        blocked: false,
      });
      expect(checkExtremeWeatherMoveBlock('strong-winds', 'Water')).toEqual({
        blocked: false,
      });
      expect(checkExtremeWeatherMoveBlock('none', 'Water')).toEqual({
        blocked: false,
      });
      expect(checkExtremeWeatherMoveBlock(undefined, 'Fire')).toEqual({
        blocked: false,
      });
    });
  });

  describe('doesWeatherRemoveFlyingWeaknesses', () => {
    it('returns true only for strong-winds', () => {
      expect(doesWeatherRemoveFlyingWeaknesses('strong-winds')).toBe(true);
      for (const w of ALL_WEATHERS) {
        if (w !== 'strong-winds') {
          expect(doesWeatherRemoveFlyingWeaknesses(w)).toBe(false);
        }
      }
      expect(doesWeatherRemoveFlyingWeaknesses(undefined)).toBe(false);
    });
  });

  describe('getWeatherFreezeChanceBonus', () => {
    it('returns 1 for snow and hail, and 0 for all other weathers', () => {
      expect(getWeatherFreezeChanceBonus('snow')).toBe(1);
      expect(getWeatherFreezeChanceBonus('hail')).toBe(1);
      for (const w of ALL_WEATHERS) {
        if (w !== 'snow' && w !== 'hail') {
          expect(getWeatherFreezeChanceBonus(w)).toBe(0);
        }
      }
      expect(getWeatherFreezeChanceBonus(undefined)).toBe(0);
    });
  });

  describe('getFreezeIceBlockStats', () => {
    it('returns enhanced ice block stats under snow', () => {
      expect(getFreezeIceBlockStats('snow')).toEqual({
        maxHp: SNOW_FREEZE_ICE_BLOCK_MAX_HP,
        defense: SNOW_FREEZE_ICE_BLOCK_DEFENSE,
      });
      expect(getFreezeIceBlockStats('snow')).toEqual({
        maxHp: 7,
        defense: 3,
      });
    });

    it('returns standard ice block stats for hail, other weathers, and undefined', () => {
      const standard = {
        maxHp: FREEZE_ICE_BLOCK_MAX_HP,
        defense: FREEZE_ICE_BLOCK_DEFENSE,
      };
      expect(standard).toEqual({ maxHp: 5, defense: 2 });
      for (const w of ALL_WEATHERS) {
        if (w !== 'snow') {
          expect(getFreezeIceBlockStats(w)).toEqual(standard);
        }
      }
      expect(getFreezeIceBlockStats(undefined)).toEqual(standard);
    });
  });

  describe('hasAirLockOnField', () => {
    const weezing: WeatherContextPokemon = {
      nickname: 'Weezing',
      abilityId: 'gas-reagente',
      currentHp: 8,
    };
    const faintedWeezing: WeatherContextPokemon = {
      nickname: 'Weezing',
      abilityId: 'gas-reagente',
      currentHp: 0,
    };

    it('detects Italian and English Air Lock aliases and volatileAbilityId', () => {
      expect(hasAirLockOnField([{ abilityId: 'riparo', currentHp: 8 }])).toBe(
        true,
      );
      expect(
        hasAirLockOnField([{ abilityId: '  AIR-LOCK  ', currentHp: 8 }]),
      ).toBe(true);
      expect(
        hasAirLockOnField(undefined, { abilityId: 'airlock', currentHp: 8 }),
      ).toBe(true);
      expect(
        hasAirLockOnField([
          { abilityId: 'statico', volatileAbilityId: 'riparo', currentHp: 8 },
        ]),
      ).toBe(true);
      expect(hasAirLockOnField([{ abilityId: 'statico', currentHp: 8 }])).toBe(
        false,
      );
      expect(hasAirLockOnField(undefined, null)).toBe(false);
    });

    it('ignores fainted Air Lock Pokémon', () => {
      expect(hasAirLockOnField([{ abilityId: 'riparo', currentHp: 0 }])).toBe(
        false,
      );
      expect(
        hasAirLockOnField(undefined, { abilityId: 'air-lock', currentHp: 0 }),
      ).toBe(false);
    });

    it('is suppressed by active opposing Neutralizing Gas but not by fainted Neutralizing Gas', () => {
      const rayquaza: WeatherContextPokemon = {
        nickname: 'Rayquaza',
        abilityId: 'riparo',
        currentHp: 10,
      };
      const enGas: WeatherContextPokemon = {
        nickname: 'WeezingEN',
        abilityId: 'neutralizing-gas',
        currentHp: 6,
      };

      expect(hasAirLockOnField([rayquaza, weezing])).toBe(false);
      expect(hasAirLockOnField([rayquaza, enGas])).toBe(false);
      expect(hasAirLockOnField([weezing], rayquaza)).toBe(false);
      expect(hasAirLockOnField([rayquaza], weezing)).toBe(false);
      expect(hasAirLockOnField([rayquaza, faintedWeezing])).toBe(true);

      expect(
        canOverwriteWeather('none', 'rain', {
          activePokemon: [rayquaza, weezing],
        }).allowed,
      ).toBe(true);
      expect(
        canOverwriteWeather('none', 'rain', {
          activePokemon: [rayquaza, faintedWeezing],
        }).allowed,
      ).toBe(false);
    });
  });

  describe('hasCloudNine', () => {
    const golduck: WeatherContextPokemon = {
      nickname: 'Golduck',
      abilityId: 'antimeteo',
      currentHp: 8,
    };
    const weezing: WeatherContextPokemon = {
      nickname: 'Weezing',
      abilityId: 'gas-reagente',
      currentHp: 8,
    };
    const faintedWeezing: WeatherContextPokemon = {
      nickname: 'Weezing',
      abilityId: 'gas-reagente',
      currentHp: 0,
    };

    it('detects Italian and English Cloud Nine aliases and volatileAbilityId', () => {
      expect(hasCloudNine(golduck)).toBe(true);
      expect(hasCloudNine({ abilityId: 'cloud-nine', currentHp: 8 })).toBe(
        true,
      );
      expect(hasCloudNine({ abilityId: '  CloudNine ', currentHp: 8 })).toBe(
        true,
      );
      expect(
        hasCloudNine({
          abilityId: 'statico',
          volatileAbilityId: 'antimeteo',
          currentHp: 8,
        }),
      ).toBe(true);
      expect(hasCloudNine({ abilityId: 'statico', currentHp: 8 })).toBe(false);
      expect(hasCloudNine(null)).toBe(false);
      expect(hasCloudNine(undefined)).toBe(false);
    });

    it('returns false for fainted Pokémon', () => {
      expect(hasCloudNine({ ...golduck, currentHp: 0 })).toBe(false);
    });

    it('is suppressed by active opposing Neutralizing Gas via activePokemon or fieldContext', () => {
      expect(hasCloudNine(golduck, [golduck, weezing])).toBe(false);
      expect(
        hasCloudNine(golduck, [
          golduck,
          { abilityId: 'neutralizing-gas', currentHp: 8 },
        ]),
      ).toBe(false);
      expect(hasCloudNine(golduck, { opponents: [weezing] })).toBe(false);
      expect(hasCloudNine(golduck, [golduck, faintedWeezing])).toBe(true);

      // getEffectiveWeatherForPokemon threads activePokemon to hasCloudNine and preserves masterOverride
      expect(
        getEffectiveWeatherForPokemon('sunny', {
          subject: golduck,
          activePokemon: [golduck, weezing],
        }),
      ).toBe('sunny');
      expect(
        getEffectiveWeatherForPokemon('sunny', {
          subject: golduck,
          activePokemon: [golduck, faintedWeezing],
        }),
      ).toBe('none');
      expect(
        getEffectiveWeatherForPokemon('sunny', {
          subject: golduck,
          activePokemon: [golduck],
          masterOverride: true,
        }),
      ).toBe('sunny');
    });
  });

  describe('hasUtilityUmbrella', () => {
    it('returns true only when living holder has an active, unconsumed, unknocked-off umbrella', () => {
      expect(
        hasUtilityUmbrella({
          abilityId: 'statico',
          heldItem: 'ombrello',
          currentHp: 8,
        }),
      ).toBe(true);
      expect(
        hasUtilityUmbrella({
          abilityId: 'statico',
          heldItem: 'utility-umbrella',
          currentHp: 8,
        }),
      ).toBe(true);
      expect(
        hasUtilityUmbrella({
          abilityId: 'statico',
          heldItem: 'ombrello',
          currentHp: 0,
        }),
      ).toBe(false);
      expect(
        hasUtilityUmbrella({
          abilityId: 'statico',
          heldItem: 'ombrello',
          itemKnockedOff: true,
          currentHp: 8,
        }),
      ).toBe(false);
      expect(
        hasUtilityUmbrella({
          abilityId: 'statico',
          heldItem: 'ombrello',
          itemConsumedInBattle: true,
          currentHp: 8,
        }),
      ).toBe(false);
      expect(
        hasUtilityUmbrella({
          abilityId: 'statico',
          heldItem: 'avanzi',
          currentHp: 8,
        }),
      ).toBe(false);
      expect(hasUtilityUmbrella(null)).toBe(false);
    });

    it('is never suppressed by Neutralizing Gas in getEffectiveWeatherForPokemon', () => {
      const umbrellaMon: WeatherContextPokemon = {
        nickname: 'Blissey',
        abilityId: 'statico',
        heldItem: 'ombrello',
        currentHp: 10,
      };
      const weezing: WeatherContextPokemon = {
        nickname: 'Weezing',
        abilityId: 'gas-reagente',
        currentHp: 8,
      };
      expect(
        getEffectiveWeatherForPokemon('sunny', {
          subject: umbrellaMon,
          activePokemon: [umbrellaMon, weezing],
        }),
      ).toBe('none');
      expect(
        getEffectiveWeatherForPokemon('rain', {
          subject: umbrellaMon,
          activePokemon: [umbrellaMon, weezing],
        }),
      ).toBe('none');
      expect(
        getEffectiveWeatherForPokemon('hail', {
          subject: umbrellaMon,
          activePokemon: [umbrellaMon, weezing],
        }),
      ).toBe('none');
    });
  });

  describe('Neutralizing Gas regression tests for weather hazards and end-of-round damage', () => {
    const alwaysFailRng = () => 0.01;
    const weezing: WeatherContextPokemon = {
      nickname: 'Weezing',
      abilityId: 'gas-reagente',
      currentHp: 8,
    };
    const faintedWeezing: WeatherContextPokemon = {
      nickname: 'Weezing',
      abilityId: 'gas-reagente',
      currentHp: 0,
    };

    function makeHazardMon(
      overrides: Partial<
        Pick<
          PokemonInstance,
          | 'nickname'
          | 'currentHp'
          | 'attributes'
          | 'abilityId'
          | 'volatileAbilityId'
          | 'heldItem'
          | 'itemKnockedOff'
          | 'itemConsumedInBattle'
        >
      > = {},
    ) {
      return {
        nickname: 'TestMon',
        currentHp: 8,
        abilityId: 'statico',
        attributes: {
          strength: 3,
          dexterity: 2,
          vitality: 2,
          special: 3,
          insight: 3,
        },
        ...overrides,
      };
    }

    it('rollExtremeWeatherStartOfRoundHazard suppresses Levitate under strong-winds when Gas Reagente is active', () => {
      const gengarIt = makeHazardMon({
        nickname: 'Gengar',
        abilityId: 'levitazione',
      });
      const gengarEn = makeHazardMon({
        nickname: 'GengarEN',
        abilityId: 'levitate',
      });

      // Without Neutralizing Gas, Levitate avoids strong-winds hazard
      expect(
        rollExtremeWeatherStartOfRoundHazard(
          'strong-winds',
          gengarIt,
          ['Ghost'],
          alwaysFailRng,
        ).checked,
      ).toBe(false);

      // With active Neutralizing Gas, Levitate is suppressed and hazard triggers
      const suppressedIt = rollExtremeWeatherStartOfRoundHazard(
        'strong-winds',
        gengarIt,
        ['Ghost'],
        alwaysFailRng,
        { activePokemon: [gengarIt, weezing] },
      );
      expect(suppressedIt.checked).toBe(true);
      expect(suppressedIt.triggered).toBe(true);
      expect(suppressedIt.damage).toBe(2);

      const suppressedEn = rollExtremeWeatherStartOfRoundHazard(
        'strong-winds',
        gengarEn,
        ['Ghost'],
        alwaysFailRng,
        { activePokemon: [gengarEn, weezing] },
      );
      expect(suppressedEn.checked).toBe(true);
      expect(suppressedEn.triggered).toBe(true);

      // Fainted Neutralizing Gas does NOT suppress Levitate
      expect(
        rollExtremeWeatherStartOfRoundHazard(
          'strong-winds',
          gengarIt,
          ['Ghost'],
          alwaysFailRng,
          { activePokemon: [gengarIt, faintedWeezing] },
        ).checked,
      ).toBe(false);

      // masterOverride still skips the hazard even with Neutralizing Gas
      expect(
        rollExtremeWeatherStartOfRoundHazard(
          'strong-winds',
          gengarIt,
          ['Ghost'],
          alwaysFailRng,
          { activePokemon: [gengarIt, weezing], masterOverride: true },
        ).checked,
      ).toBe(false);
    });

    it('rollExtremeWeatherStartOfRoundHazard suppresses Magic Guard when Gas Reagente is active', () => {
      const clefable = makeHazardMon({
        nickname: 'Clefable',
        abilityId: 'magicscudo',
      });

      expect(
        rollExtremeWeatherStartOfRoundHazard(
          'harsh-sunlight',
          clefable,
          ['Fairy'],
          alwaysFailRng,
        ).checked,
      ).toBe(false);

      const suppressedSun = rollExtremeWeatherStartOfRoundHazard(
        'harsh-sunlight',
        clefable,
        ['Fairy'],
        alwaysFailRng,
        { activePokemon: [clefable, weezing] },
      );
      expect(suppressedSun.checked).toBe(true);
      expect(suppressedSun.triggered).toBe(true);
      expect(suppressedSun.damage).toBe(2);

      const suppressedRain = rollExtremeWeatherStartOfRoundHazard(
        'heavy-rain',
        clefable,
        ['Fairy'],
        alwaysFailRng,
        { activePokemon: [clefable, weezing] },
      );
      expect(suppressedRain.checked).toBe(true);
      expect(suppressedRain.triggered).toBe(true);

      expect(
        rollExtremeWeatherStartOfRoundHazard(
          'harsh-sunlight',
          clefable,
          ['Fairy'],
          alwaysFailRng,
          { activePokemon: [clefable, faintedWeezing] },
        ).checked,
      ).toBe(false);
    });

    it('getWeatherEndOfRoundDamage suppresses Magic Guard, Overcoat, and weather-immunity abilities under Gas Reagente', () => {
      const sandAbilities = [
        'magicscudo',
        'copricapo',
        'overcoat',
        'silicoforza',
        'remasabbia',
        'sabbiavelo',
      ];
      for (const ab of sandAbilities) {
        const mon = makeHazardMon({ abilityId: ab });
        expect(
          getWeatherEndOfRoundDamage('sandstorm', mon, ['Normal'], {
            hasSpecies: true,
          }).damage,
        ).toBe(0);
        expect(
          getWeatherEndOfRoundDamage('sandstorm', mon, ['Normal'], {
            hasSpecies: true,
            activePokemon: [mon, weezing],
          }).damage,
        ).toBe(1);
        expect(
          getWeatherEndOfRoundDamage('sandstorm', mon, ['Normal'], {
            hasSpecies: true,
            activePokemon: [mon, faintedWeezing],
          }).damage,
        ).toBe(0);
      }

      const hailAbilities = [
        'magicscudo',
        'copricapo',
        'corpogelo',
        'spalaneve',
        'mantelneve',
        'scendineve',
      ];
      for (const ab of hailAbilities) {
        const mon = makeHazardMon({ abilityId: ab });
        expect(
          getWeatherEndOfRoundDamage('hail', mon, ['Normal'], {
            hasSpecies: true,
          }).damage,
        ).toBe(0);
        expect(
          getWeatherEndOfRoundDamage('hail', mon, ['Normal'], {
            hasSpecies: true,
            activePokemon: [mon, weezing],
          }).damage,
        ).toBe(1);
        expect(
          getWeatherEndOfRoundDamage('hail', mon, ['Normal'], {
            hasSpecies: true,
            activePokemon: [mon, faintedWeezing],
          }).damage,
        ).toBe(0);
      }

      // Safety Goggles (item) and natural type immunities remain unaffected by Neutralizing Gas
      const gogglesMon = makeHazardMon({ heldItem: 'visierantisabbia' });
      expect(
        getWeatherEndOfRoundDamage('sandstorm', gogglesMon, ['Normal'], {
          hasSpecies: true,
          activePokemon: [gogglesMon, weezing],
        }).damage,
      ).toBe(0);
      expect(
        getWeatherEndOfRoundDamage('sandstorm', makeHazardMon(), ['Rock'], {
          hasSpecies: true,
          activePokemon: [weezing],
        }).damage,
      ).toBe(0);
      expect(
        getWeatherEndOfRoundDamage('hail', makeHazardMon(), ['Ice'], {
          hasSpecies: true,
          activePokemon: [weezing],
        }).damage,
      ).toBe(0);
    });
  });

  describe('resolvePokemonFieldContext & centralized weather negation in combat/ranks', () => {
    const mkCombatMon = (
      overrides: Partial<PokemonInstance> = {},
    ): PokemonInstance => ({
      instanceId: 'mon-a',
      speciesId: 'test',
      nickname: 'TestMon',
      rank: 'standard',
      abilityId: 'nessuna',
      nature: 'Seria',
      attributes: {
        strength: 3,
        dexterity: 3,
        vitality: 3,
        special: 4,
        insight: 3,
      },
      socialAttributes: { tough: 1, cool: 1, beauty: 1, cute: 1, clever: 1 },
      skills: { brawl: 2, channel: 2, clash: 2, evasion: 1, alert: 1 },
      currentHp: 8,
      currentWill: 4,
      trainingPoints: 0,
      happiness: 3,
      loyalty: 3,
      knownMoveIds: [],
      statuses: [],
      ...overrides,
    });

    const mkSpecies = (
      types: PokemonSpecies['types'] = ['Normal'],
    ): PokemonSpecies => ({
      id: 'test-species',
      dexNumber: 1,
      name: 'TestSpecies',
      types,
      baseHp: 5,
      attributes: {
        strength: { min: 1, max: 5 },
        dexterity: { min: 1, max: 5 },
        vitality: { min: 1, max: 5 },
        special: { min: 1, max: 5 },
        insight: { min: 1, max: 5 },
      },
      abilities: ['nessuna'],
      learnset: [],
    }) as unknown as PokemonSpecies;

    it('resolves effectiveWeather and excludes cloned subject by instanceId in resolvePokemonFieldContext', () => {
      const weezing = mkCombatMon({
        instanceId: 'weezing-1',
        abilityId: 'gas-reagente',
        currentHp: 6,
      });
      const clonedWeezing = { ...weezing };
      const rayquaza = mkCombatMon({
        instanceId: 'ray-1',
        abilityId: 'riparo',
        currentHp: 10,
      });

      // Cloned subject must not be treated as its own opponent
      const selfResolved = resolvePokemonFieldContext({
        subject: clonedWeezing,
        weather: 'sunny',
        activePokemon: [weezing],
      });
      expect(selfResolved.fieldContext?.opponents).toBeUndefined();

      // 3rd-slot Riparo negates weather unless masterOverride is enabled
      const subject = mkCombatMon({ instanceId: 'sub-1' });
      const negated = resolvePokemonFieldContext({
        subject,
        weather: 'harsh-sunlight',
        activePokemon: [subject, rayquaza],
      });
      expect(negated.effectiveWeather).toBe('none');

      const overridden = resolvePokemonFieldContext({
        subject,
        weather: 'harsh-sunlight',
        activePokemon: [subject, rayquaza],
        masterOverride: true,
      });
      expect(overridden.effectiveWeather).toBe('harsh-sunlight');
    });

    it('suppresses extreme weather move blocks, Solarpotere, Clash Weather Ball / Strong Winds, and derived speed boosts under Riparo, Antimeteo, and Ombrello', () => {
      const attacker = mkCombatMon({
        instanceId: 'atk-w',
        nickname: 'Charizard',
        abilityId: 'solarpotere',
        attributes: {
          strength: 3,
          dexterity: 3,
          vitality: 3,
          special: 4,
          insight: 3,
        },
      });
      const defender = mkCombatMon({
        instanceId: 'def-w',
        nickname: 'Pidgeot',
        abilityId: 'nessuna',
      });
      const rayquaza = mkCombatMon({
        instanceId: 'ray-3rd',
        nickname: 'Rayquaza',
        abilityId: 'riparo',
        currentHp: 10,
      });
      const golduck = mkCombatMon({
        instanceId: 'duck-w',
        nickname: 'Golduck',
        abilityId: 'antimeteo',
        currentHp: 8,
      });
      const umbrellaCharizard = mkCombatMon({
        ...attacker,
        instanceId: 'zard-umb',
        heldItem: 'ombrello',
      });
      const waterMove = makeMove({
        id: 'surf',
        name: 'Surf',
        nameIt: 'Surf',
        type: 'Water',
        category: 'Special',
        power: 3,
      });
      const fireMove = makeMove({
        id: 'lanciafiamme',
        name: 'Flamethrower',
        nameIt: 'Lanciafiamme',
        type: 'Fire',
        category: 'Special',
        target: 'single',
        power: 3,
      });
      const weatherBall = makeMove({
        id: 'palla-clima',
        name: 'Weather Ball',
        nameIt: 'Palla Clima',
        type: 'Normal',
        category: 'Special',
        target: 'single',
        power: 2,
      });
      const thunderbolt = makeMove({
        id: 'fulmine',
        name: 'Thunderbolt',
        nameIt: 'Fulmine',
        type: 'Electric',
        category: 'Special',
        target: 'single',
        power: 3,
      });
      const fireSpecies = mkSpecies(['Fire']);
      const flyingSpecies = mkSpecies(['Flying']);
      const normalSpecies = mkSpecies(['Normal']);
      const typeChart = {
        Flying: {
          nameIt: 'Volante',
          color: '#a890f0',
          resistances: [],
          weaknesses: ['Electric'],
          immunities: [],
        },
        Grass: {
          nameIt: 'Erba',
          color: '#78c850',
          resistances: [],
          weaknesses: ['Fire'],
          immunities: [],
        },
      } as unknown as import('../types').TypeChart;

      // 1. Extreme weather move block bypassed by 3rd-slot Riparo and Antimeteo
      const blockedInHarshSun = calculateDamagePool(
        {
          attacker,
          attackerSpecies: fireSpecies,
          defender,
          defenderSpecies: normalSpecies,
          move: waterMove,
          defenseMode: 'tabletop',
          weather: 'harsh-sunlight',
          activePokemon: [attacker, defender],
        },
        typeChart,
      );
      expect(blockedInHarshSun.immune).toBe(true);

      const unblockedByRiparo = calculateDamagePool(
        {
          attacker,
          attackerSpecies: fireSpecies,
          defender,
          defenderSpecies: normalSpecies,
          move: waterMove,
          defenseMode: 'tabletop',
          weather: 'harsh-sunlight',
          activePokemon: [attacker, defender, rayquaza],
        },
        typeChart,
      );
      expect(unblockedByRiparo.immune).toBe(false);

      const unblockedByAntimeteo = calculateDamagePool(
        {
          attacker: golduck,
          attackerSpecies: mkSpecies(['Water']),
          defender,
          defenderSpecies: normalSpecies,
          move: waterMove,
          defenseMode: 'tabletop',
          weather: 'harsh-sunlight',
          activePokemon: [golduck, defender],
        },
        typeChart,
      );
      expect(unblockedByAntimeteo.immune).toBe(false);

      // 2. Solarpotere suppressed by Riparo and Ombrello in calculateDamagePool
      const solarActive = calculateDamagePool(
        {
          attacker,
          attackerSpecies: fireSpecies,
          defender,
          defenderSpecies: normalSpecies,
          move: fireMove,
          defenseMode: 'tabletop',
          weather: 'sunny',
          activePokemon: [attacker, defender],
        },
        typeChart,
      );
      const solarUnderRiparo = calculateDamagePool(
        {
          attacker,
          attackerSpecies: fireSpecies,
          defender,
          defenderSpecies: normalSpecies,
          move: fireMove,
          defenseMode: 'tabletop',
          weather: 'sunny',
          activePokemon: [attacker, defender, rayquaza],
        },
        typeChart,
      );
      const solarWithUmbrella = calculateDamagePool(
        {
          attacker: umbrellaCharizard,
          attackerSpecies: fireSpecies,
          defender,
          defenderSpecies: normalSpecies,
          move: fireMove,
          defenseMode: 'tabletop',
          weather: 'sunny',
          activePokemon: [umbrellaCharizard, defender],
        },
        typeChart,
      );
      expect(solarActive.finalDicePool).toBeGreaterThan(
        solarUnderRiparo.finalDicePool,
      );
      expect(solarActive.finalDicePool).toBeGreaterThan(
        solarWithUmbrella.finalDicePool,
      );

      // 3. Clash reaction respects Riparo for Solarpotere, Weather Ball, and Strong Winds
      const clashWithSun = resolveReaction(
        'clash',
        attacker,
        fireSpecies,
        mkSpecies(['Grass']),
        1,
        fireMove,
        'tabletop',
        typeChart,
        {
          clashMove: weatherBall,
          attacker: defender,
          weather: 'sunny',
          terrain: 'none',
          activePokemon: [attacker, defender],
        },
        () => 0.99,
      );
      const clashUnderRiparo = resolveReaction(
        'clash',
        attacker,
        fireSpecies,
        mkSpecies(['Grass']),
        1,
        fireMove,
        'tabletop',
        typeChart,
        {
          clashMove: weatherBall,
          attacker: defender,
          weather: 'sunny',
          terrain: 'none',
          activePokemon: [attacker, defender, rayquaza],
        },
        () => 0.99,
      );
      expect(clashWithSun.dicePool).toBeGreaterThan(clashUnderRiparo.dicePool);
      expect(clashWithSun.clashDamageToAttacker).toBeGreaterThan(
        clashUnderRiparo.clashDamageToAttacker,
      );

      // Strong Winds removes Electric weakness on Flying defender, but Riparo restores it in Clash
      const clashStrongWinds = resolveReaction(
        'clash',
        attacker,
        fireSpecies,
        flyingSpecies,
        1,
        fireMove,
        'tabletop',
        typeChart,
        {
          clashMove: thunderbolt,
          attacker: defender,
          weather: 'strong-winds',
          terrain: 'none',
          activePokemon: [attacker, defender],
        },
        () => 0.99,
      );
      const clashStrongWindsRiparo = resolveReaction(
        'clash',
        attacker,
        fireSpecies,
        flyingSpecies,
        1,
        fireMove,
        'tabletop',
        typeChart,
        {
          clashMove: thunderbolt,
          attacker: defender,
          weather: 'strong-winds',
          terrain: 'none',
          activePokemon: [attacker, defender, rayquaza],
        },
        () => 0.99,
      );
      expect(clashStrongWindsRiparo.clashDamageToAttacker).toBe(
        clashStrongWinds.clashDamageToAttacker + 1,
      );

      // 4. calculateDerivedStats suppresses weather speed boosts under Riparo & Ombrello
      const swiftSwimmer = mkCombatMon({
        instanceId: 'swim-1',
        abilityId: 'nuotovelox',
      });
      const swiftSwimmerUmbrella = mkCombatMon({
        instanceId: 'swim-umb',
        abilityId: 'nuotovelox',
        heldItem: 'ombrello',
      });
      const rainDerived = calculateDerivedStats(
        swiftSwimmer,
        normalSpecies,
        'tabletop',
        undefined,
        { weather: 'rain', activePokemon: [swiftSwimmer, defender] },
      );
      const rainRiparoDerived = calculateDerivedStats(
        swiftSwimmer,
        normalSpecies,
        'tabletop',
        undefined,
        { weather: 'rain', activePokemon: [swiftSwimmer, defender, rayquaza] },
      );
      const rainUmbrellaDerived = calculateDerivedStats(
        swiftSwimmerUmbrella,
        normalSpecies,
        'tabletop',
        undefined,
        { weather: 'rain', activePokemon: [swiftSwimmerUmbrella, defender] },
      );
      expect(rainDerived.baseInitiative).toBe(
        rainRiparoDerived.baseInitiative + 2,
      );
      expect(rainDerived.baseInitiative).toBe(
        rainUmbrellaDerived.baseInitiative + 2,
      );
    });
  });
});
