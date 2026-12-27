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
  rollExtremeWeatherStartOfRoundHazard,
  type WeatherContextPokemon,
} from './weather';
import type { MoveData, PokemonInstance, WeatherId } from '../types';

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
});
