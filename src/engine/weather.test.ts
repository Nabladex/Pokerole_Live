import { describe, expect, it } from 'vitest';
import {
  FREEZE_ICE_BLOCK_DEFENSE,
  FREEZE_ICE_BLOCK_MAX_HP,
  SNOW_FREEZE_ICE_BLOCK_DEFENSE,
  SNOW_FREEZE_ICE_BLOCK_MAX_HP,
  checkExtremeWeatherMoveBlock,
  detectWeatherFromMove,
  doesWeatherRemoveFlyingWeaknesses,
  getFreezeIceBlockStats,
  getWeatherFinalDamageReduction,
  getWeatherFreezeChanceBonus,
  isRainWeather,
  isSnowOrHailWeather,
  isSunnyWeather,
} from './weather';
import type { MoveData, WeatherId } from '../types';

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
});
