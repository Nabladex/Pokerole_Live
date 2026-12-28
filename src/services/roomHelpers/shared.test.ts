import { describe, expect, it } from 'vitest';
import { normalizeTrainer } from '../../engine';
import type { BattlefieldState, PokemonInstance } from '../../types';
import {
  buildRoomInviteUrl,
  buildUniquePokemonInstanceId,
  collectActiveArenaCombatants,
  createClearedBattlefield,
  extractRoomInviteCode,
  extractTrainerSheetFromTrainer,
  isPlainObject,
  makeLocalLogEntry,
  sanitizeFiniteInt,
  sanitizePositiveInt,
  type RoomCombatant,
} from './shared';

describe('roomHelpers/shared', () => {
  describe('isPlainObject', () => {
    it('returns true for plain objects and false for primitives, null, and arrays', () => {
      expect(isPlainObject({})).toBe(true);
      expect(isPlainObject({ a: 1 })).toBe(true);
      expect(isPlainObject(null)).toBe(false);
      expect(isPlainObject(undefined)).toBe(false);
      expect(isPlainObject([])).toBe(false);
      expect(isPlainObject('str')).toBe(false);
      expect(isPlainObject(42)).toBe(false);
      expect(isPlainObject(true)).toBe(false);
    });
  });

  describe('sanitizeFiniteInt', () => {
    it('truncates finite numbers and defaults non-finite or non-numeric inputs to 0', () => {
      expect(sanitizeFiniteInt(7)).toBe(7);
      expect(sanitizeFiniteInt(3.9)).toBe(3);
      expect(sanitizeFiniteInt(-4.8)).toBe(-4);
      expect(sanitizeFiniteInt(0)).toBe(0);
      expect(sanitizeFiniteInt(NaN)).toBe(0);
      expect(sanitizeFiniteInt(Infinity)).toBe(0);
      expect(sanitizeFiniteInt(-Infinity)).toBe(0);
      expect(sanitizeFiniteInt('5')).toBe(0);
      expect(sanitizeFiniteInt(null)).toBe(0);
      expect(sanitizeFiniteInt(undefined)).toBe(0);
    });
  });

  describe('sanitizePositiveInt', () => {
    it('floors finite numbers clamped to >= 1 and falls back safely for non-finite inputs', () => {
      expect(sanitizePositiveInt(5)).toBe(5);
      expect(sanitizePositiveInt(2.9)).toBe(2);
      expect(sanitizePositiveInt(0)).toBe(1);
      expect(sanitizePositiveInt(-10)).toBe(1);
      expect(sanitizePositiveInt(NaN)).toBe(1);
      expect(sanitizePositiveInt(Infinity)).toBe(1);
      expect(sanitizePositiveInt(-Infinity)).toBe(1);
      expect(sanitizePositiveInt('abc', 3)).toBe(3);
      expect(sanitizePositiveInt(NaN, 4.9)).toBe(4);
      expect(sanitizePositiveInt(NaN, NaN)).toBe(1);
      expect(sanitizePositiveInt(NaN, -5)).toBe(1);
    });
  });

  describe('buildUniquePokemonInstanceId', () => {
    it('returns preferredId when non-empty and not in existingIds', () => {
      const existing = new Set(['pkmn-1']);
      expect(buildUniquePokemonInstanceId('pkmn-2', existing, 1000)).toBe('pkmn-2');
      expect(buildUniquePokemonInstanceId('  pkmn-3  ', existing, 1000)).toBe('pkmn-3');
    });

    it('generates a unique fallback id when preferredId collides or is blank', () => {
      const existing = new Set(['pkmn-1']);
      const collided = buildUniquePokemonInstanceId('pkmn-1', existing, 1700000000000);
      expect(collided).not.toBe('pkmn-1');
      expect(collided.startsWith('pkmn-1_')).toBe(true);
      expect(existing.has(collided)).toBe(false);

      const blank = buildUniquePokemonInstanceId('   ', existing, 1700000000000);
      expect(blank.startsWith('pkmn_')).toBe(true);
      expect(existing.has(blank)).toBe(false);
    });
  });

  describe('makeLocalLogEntry', () => {
    it('creates a log entry with sanitized positive integer round', () => {
      const normal = makeLocalLogEntry(3.8, 'info', 'Azione completata', 1700000000000);
      expect(normal.round).toBe(3);
      expect(normal.kind).toBe('info');
      expect(normal.text).toBe('Azione completata');
      expect(normal.id.startsWith('log-1700000000000-')).toBe(true);
      expect(normal.timestamp.length).toBeGreaterThan(0);

      expect(makeLocalLogEntry(NaN, 'damage', 'NaN guard', 1700000000000).round).toBe(1);
      expect(makeLocalLogEntry(Infinity, 'damage', 'Inf guard', 1700000000000).round).toBe(1);
      expect(makeLocalLogEntry(-Infinity, 'damage', '-Inf guard', 1700000000000).round).toBe(1);
      expect(makeLocalLogEntry(-4, 'damage', 'Neg guard', 1700000000000).round).toBe(1);
      expect(makeLocalLogEntry(0, 'damage', 'Zero guard', 1700000000000).round).toBe(1);
    });
  });

  describe('extractTrainerSheetFromTrainer', () => {
    it('extracts sheet-specific trainer fields without leaking room metadata', () => {
      const trainer = normalizeTrainer({
        name: 'Brock',
        concept: 'Capopalestra di Plumbeopoli',
        ageGroup: 'adult',
        nature: 'hardy',
        strength: 4,
        dexterity: 2,
        vitality: 4,
        insight: 3,
        currentHp: 6,
        currentWill: 5,
        throwSkill: 2,
        avatarUrl: 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=',
      });

      const sheet = extractTrainerSheetFromTrainer(trainer);
      expect(sheet.concept).toBe('Capopalestra di Plumbeopoli');
      expect(sheet.ageGroup).toBe('adult');
      expect(sheet.nature).toBe('hardy');
      expect(sheet.strength).toBe(4);
      expect(sheet.vitality).toBe(4);
      expect(sheet.currentHp).toBe(6);
      expect(sheet.currentWill).toBe(5);
      expect(sheet.avatarUrl).toBe(
        'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=',
      );
      expect(sheet.socialAttributes).toEqual(trainer.socialAttributes);
      expect(sheet.skills).toEqual(trainer.skills);
      expect('name' in sheet).toBe(false);
    });
  });

  describe('createClearedBattlefield', () => {
    it('deletes transformsByRefId, mustRechargeByRefId, and weatherRoundsLeft along with primary transient fields', () => {
      const prev: BattlefieldState = {
        terrain: 'electric',
        attackerHazards: ['stealth-rock'],
        defenderHazards: ['spikes'],
        attackerScreens: ['reflect'],
        defenderScreens: ['light-screen'],
        attackerTransform: { kind: 'dynamax', roundsRemaining: 2 },
        defenderTransform: { kind: 'terastallize', teraType: 'Water' },
        transformsByRefId: {
          'atk-1': { kind: 'dynamax', roundsRemaining: 2 },
          'def-1': { kind: 'terastallize', teraType: 'Water' },
        },
        mustRechargeByRefId: {
          'atk-1': true,
        },
        dynamaxUsedInBattle: true,
        dynamaxUsedByTrainerId: { 'player-1': true },
        teraUsedInBattle: true,
        teraUsedByTrainerId: { 'player-1': true },
        zMoveUsedInBattle: true,
        zMoveUsedByTrainerId: { 'player-1': true },
        weatherRoundsLeft: 3,
        extremeWeatherOwnerId: 'p1:groudon-1',
        terrainRoundsLeft: 4,
        screenRoundsLeft: { attacker: { reflect: 2 } },
        attackerTailwindRounds: 2,
        defenderTailwindRounds: 1,
        trickRoomActive: true,
      };

      const cleared = createClearedBattlefield(prev);
      expect('attackerTransform' in cleared).toBe(false);
      expect('defenderTransform' in cleared).toBe(false);
      expect('transformsByRefId' in cleared).toBe(false);
      expect('mustRechargeByRefId' in cleared).toBe(false);
      expect('dynamaxUsedInBattle' in cleared).toBe(false);
      expect('dynamaxUsedByTrainerId' in cleared).toBe(false);
      expect('teraUsedInBattle' in cleared).toBe(false);
      expect('teraUsedByTrainerId' in cleared).toBe(false);
      expect('zMoveUsedInBattle' in cleared).toBe(false);
      expect('zMoveUsedByTrainerId' in cleared).toBe(false);
      expect('weatherRoundsLeft' in cleared).toBe(false);
      expect('extremeWeatherOwnerId' in cleared).toBe(false);
      expect('terrainRoundsLeft' in cleared).toBe(false);
      expect('screenRoundsLeft' in cleared).toBe(false);
      expect('trickRoomActive' in cleared).toBe(false);
      expect(cleared.terrain).toBe('none');
      expect(cleared.attackerMustRecharge).toBe(false);
      expect(cleared.defenderMustRecharge).toBe(false);
    });
  });

  describe('collectActiveArenaCombatants', () => {
    const makeMon = (instanceId: string, currentHp = 5): PokemonInstance =>
      ({
        instanceId,
        speciesId: 'pikachu',
        nickname: instanceId,
        currentHp,
      }) as PokemonInstance;

    const makeCombatant = (
      ownerId: string,
      mon: PokemonInstance,
    ): RoomCombatant => ({
      refId: `${ownerId}:${mon.instanceId}`,
      ownerId,
      ownerName: ownerId,
      isLocalOwner: false,
      pokemon: mon,
    });

    it('collects only active arena slots across primary, side, and extra arrays while excluding bench and inactive wild entries', () => {
      const atk = makeMon('atk-1', 5);
      const def = makeMon('def-1', 5);
      const ally2 = makeMon('ally-2', 5);
      const foe2 = makeMon('foe-2', 0);
      const extraAtk = makeMon('extra-atk', 4);
      const extraDef = makeMon('extra-def', 3);
      const benched = makeMon('bench-1', 6);
      const inactiveWild = makeMon('wild-inactive', 6);

      const combatants: RoomCombatant[] = [
        makeCombatant('p1', atk),
        makeCombatant('p1', ally2),
        makeCombatant('p1', extraAtk),
        makeCombatant('p1', benched),
        makeCombatant('wild', def),
        makeCombatant('wild', foe2),
        makeCombatant('wild', extraDef),
        makeCombatant('wild', inactiveWild),
      ];

      const arena = {
        attackerId: 'p1:atk-1',
        defenderId: 'wild:def-1',
        battlefield: {
          terrain: 'none' as const,
          attackerHazards: [],
          defenderHazards: [],
          attackerScreens: [],
          defenderScreens: [],
          allySideIds: ['p1:atk-1', 'p1:ally-2'],
          foeSideIds: ['wild:def-1', 'wild:foe-2'],
          extraAttackerIds: ['p1:extra-atk'],
          extraDefenderIds: ['wild:extra-def'],
        },
      };

      const allActive = collectActiveArenaCombatants(arena, combatants);
      expect(allActive.map((c) => c.refId)).toEqual([
        'p1:atk-1',
        'wild:def-1',
        'p1:ally-2',
        'wild:foe-2',
        'p1:extra-atk',
        'wild:extra-def',
      ]);

      const livingWithOverrides = collectActiveArenaCombatants(arena, combatants, {
        updatedPokemons: [
          { ...atk, currentHp: 0 },
          { ...foe2, currentHp: 2 },
        ],
        excludeRefIds: new Set(['p1:extra-atk']),
        livingOnly: true,
      });
      expect(livingWithOverrides.map((c) => c.refId)).toEqual([
        'wild:def-1',
        'p1:ally-2',
        'wild:foe-2',
        'wild:extra-def',
      ]);
      expect(
        livingWithOverrides.find((c) => c.refId === 'wild:foe-2')?.pokemon.currentHp,
      ).toBe(2);
    });
  });

  describe('buildRoomInviteUrl', () => {
    it('builds an invite URL from origin, pathname, and normalized room code', () => {
      expect(
        buildRoomInviteUrl('pika-7k9m-2x4q-8n3v', {
          origin: 'https://pokerole.example.com',
          pathname: '/Pokerole_Live/',
        }),
      ).toBe('https://pokerole.example.com/Pokerole_Live/?room=PIKA-7K9M-2X4Q-8N3V');

      expect(
        buildRoomInviteUrl('  AB12-CD34  ', {
          origin: 'https://pokerole.example.com',
          pathname: '',
        }),
      ).toBe('https://pokerole.example.com/?room=AB12-CD34');
    });

    it('falls back to relative query string when location origin is unavailable', () => {
      expect(
        buildRoomInviteUrl('PIKA-7K9M-2X4Q-8N3V', {
          origin: 'null',
          pathname: '/',
        }),
      ).toBe('?room=PIKA-7K9M-2X4Q-8N3V');
    });
  });

  describe('extractRoomInviteCode', () => {
    it('extracts and normalizes valid room codes from query strings', () => {
      expect(extractRoomInviteCode('?room=PIKA-7K9M-2X4Q-8N3V')).toBe(
        'PIKA-7K9M-2X4Q-8N3V',
      );
      expect(extractRoomInviteCode('?foo=1&room=pika-7k9m-2x4q-8n3v&bar=2')).toBe(
        'PIKA-7K9M-2X4Q-8N3V',
      );
      expect(extractRoomInviteCode('room=AB12CD')).toBe('AB12CD');
    });

    it('returns null for missing, too short, too long, or malformed room params', () => {
      expect(extractRoomInviteCode('')).toBeNull();
      expect(extractRoomInviteCode('?foo=bar')).toBeNull();
      expect(extractRoomInviteCode('?room=')).toBeNull();
      expect(extractRoomInviteCode('?room=AB')).toBeNull();
      expect(extractRoomInviteCode('?room=---')).toBeNull();
      expect(extractRoomInviteCode('?room=PIKA--7K9M')).toBeNull();
      expect(
        extractRoomInviteCode('?room=ABCDEFGHIJKLMNOPQRSTUVWXYZ123'),
      ).toBeNull();
      expect(
        extractRoomInviteCode('?room=%3Cscript%3Ealert(1)%3C%2Fscript%3E'),
      ).toBeNull();
    });
  });
});
