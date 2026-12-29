import { describe, expect, it } from 'vitest';
import firestoreRulesSource from '../../../firestore.rules?raw';
import { normalizeTrainer } from '../../engine';
import type { BattlefieldState, PokemonInstance } from '../../types';
import {
  DEFAULT_ROOM_PLAYER_NAME,
  DEFAULT_ROOM_PLAYER_RANK,
  PLAYER_BOUNDS,
  buildRoomInviteUrl,
  buildUniquePokemonInstanceId,
  clampNonNegativeBoundedInt,
  collectActiveArenaCombatants,
  createClearedBattlefield,
  extractRoomInviteCode,
  extractTrainerSheetFromTrainer,
  isPlainObject,
  isValidPlayerTrainerRank,
  makeLocalLogEntry,
  sanitizeBoundedInventory,
  sanitizeFiniteInt,
  sanitizePlayerLastPatchId,
  sanitizePlayerTimestamp,
  sanitizePlayerTrainerName,
  sanitizePlayerTrainerRank,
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

    it('clamps values and fallbacks when an optional finite max is provided while preserving unbounded default behavior', () => {
      expect(sanitizePositiveInt(5000)).toBe(5000);
      expect(sanitizePositiveInt(5000, 1, 999)).toBe(999);
      expect(sanitizePositiveInt(999, 1, 999)).toBe(999);
      expect(sanitizePositiveInt(42.9, 1, 99)).toBe(42);
      expect(sanitizePositiveInt(-10, 1, 99)).toBe(1);
      expect(sanitizePositiveInt(NaN, 500, 99)).toBe(99);
      expect(sanitizePositiveInt(NaN, 50, 99.8)).toBe(50);
      expect(sanitizePositiveInt(10, 1, 0)).toBe(1);
      expect(sanitizePositiveInt(10, 1, -5)).toBe(1);
      expect(sanitizePositiveInt(5000, 1, NaN)).toBe(5000);
      expect(sanitizePositiveInt(5000, 1, Infinity)).toBe(5000);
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

  describe('clampNonNegativeBoundedInt', () => {
    it('floors finite values clamped to [0, max] and handles default max = Infinity', () => {
      expect(clampNonNegativeBoundedInt(42)).toBe(42);
      expect(clampNonNegativeBoundedInt(7.9)).toBe(7);
      expect(clampNonNegativeBoundedInt(0)).toBe(0);
      expect(clampNonNegativeBoundedInt(1_000_000_000)).toBe(1_000_000_000);
      expect(clampNonNegativeBoundedInt(150, 100)).toBe(100);
      expect(clampNonNegativeBoundedInt(-15, 100)).toBe(0);
      expect(clampNonNegativeBoundedInt(-0.1)).toBe(0);
    });

    it('returns fallback for NaN, Infinity, -Infinity, and non-numeric inputs', () => {
      expect(clampNonNegativeBoundedInt(Number.NaN, 100)).toBe(0);
      expect(clampNonNegativeBoundedInt(Number.POSITIVE_INFINITY, 100)).toBe(0);
      expect(clampNonNegativeBoundedInt(Number.NEGATIVE_INFINITY, 100)).toBe(0);
      expect(clampNonNegativeBoundedInt('25', 100)).toBe(0);
      expect(clampNonNegativeBoundedInt(null, 100)).toBe(0);
      expect(clampNonNegativeBoundedInt(undefined, 100)).toBe(0);
      expect(clampNonNegativeBoundedInt({}, 100)).toBe(0);
      expect(clampNonNegativeBoundedInt(Number.NaN, 100, 7)).toBe(7);
      expect(clampNonNegativeBoundedInt('bad', 100, 12)).toBe(12);
    });
  });

  describe('sanitizeBoundedInventory', () => {
    it('trims whitespace keys, rejects forbidden/prototype keys after trimming, and preserves deterministic order', () => {
      const raw: Record<string, unknown> = {
        '  poke-ball  ': 5.8,
        '   ': 3,
        ' __proto__ ': 2,
        ' constructor ': 4,
        ' prototype ': 1,
        ' toString ': 9,
        '  pozione  ': 2,
        antidoto: 0,
        badNan: Number.NaN,
        badInf: Number.POSITIVE_INFINITY,
        badNeg: -3,
        badStr: '4',
      };

      const droppedZero = sanitizeBoundedInventory(raw);
      expect(droppedZero).toEqual({
        'poke-ball': 5,
        pozione: 2,
      });
      expect(Object.keys(droppedZero)).toEqual(['poke-ball', 'pozione']);

      const keptZero = sanitizeBoundedInventory(raw, true);
      expect(keptZero).toEqual({
        'poke-ball': 5,
        pozione: 2,
        antidoto: 0,
        badNeg: 0,
      });
      expect(Object.keys(keptZero)).toEqual([
        'poke-ball',
        'pozione',
        'antidoto',
        'badNeg',
      ]);
      expect(Object.prototype.hasOwnProperty.call(keptZero, '__proto__')).toBe(false);
      expect(Object.prototype.hasOwnProperty.call(keptZero, 'constructor')).toBe(false);
      expect(Object.prototype.hasOwnProperty.call(keptZero, 'prototype')).toBe(false);
      expect(Object.prototype.hasOwnProperty.call(keptZero, 'toString')).toBe(false);
    });

    it('caps inventory entries at PLAYER_BOUNDS.inventory (300) and handles non-objects', () => {
      expect(sanitizeBoundedInventory(null)).toEqual({});
      expect(sanitizeBoundedInventory([])).toEqual({});
      expect(sanitizeBoundedInventory('invalid')).toEqual({});

      const oversized = Object.fromEntries(
        Array.from({ length: PLAYER_BOUNDS.inventory + 25 }, (_, i) => [
          `  item-${i}  `,
          i + 1,
        ]),
      );
      const sanitized = sanitizeBoundedInventory(oversized);
      const keys = Object.keys(sanitized);
      expect(keys).toHaveLength(PLAYER_BOUNDS.inventory);
      expect(keys[0]).toBe('item-0');
      expect(keys[keys.length - 1]).toBe(`item-${PLAYER_BOUNDS.inventory - 1}`);
    });
  });

  describe('player metadata sanitizers', () => {
    it('bounds trainerName, validates trainerRank, clamps timestamps, and truncates lastPatchId', () => {
      expect(sanitizePlayerTrainerName('  Ash  ')).toBe('Ash');
      expect(sanitizePlayerTrainerName('   ')).toBe(DEFAULT_ROOM_PLAYER_NAME);
      expect(sanitizePlayerTrainerName(null)).toBe(DEFAULT_ROOM_PLAYER_NAME);
      expect(sanitizePlayerTrainerName('A'.repeat(120))).toHaveLength(
        PLAYER_BOUNDS.trainerNameMax,
      );

      expect(isValidPlayerTrainerRank('master')).toBe(true);
      expect(isValidPlayerTrainerRank('legendary')).toBe(false);
      expect(sanitizePlayerTrainerRank('champion')).toBe('champion');
      expect(sanitizePlayerTrainerRank('invalid-rank')).toBe(DEFAULT_ROOM_PLAYER_RANK);

      expect(sanitizePlayerTimestamp(1700000000000)).toBe(1700000000000);
      expect(sanitizePlayerTimestamp(-500)).toBe(0);
      expect(sanitizePlayerTimestamp(Number.NaN)).toBe(0);
      expect(sanitizePlayerTimestamp(Number.POSITIVE_INFINITY)).toBe(0);

      expect(sanitizePlayerLastPatchId('patch-1')).toBe('patch-1');
      expect(sanitizePlayerLastPatchId('p'.repeat(200))).toHaveLength(
        PLAYER_BOUNDS.lastPatchId,
      );
      expect(sanitizePlayerLastPatchId(123)).toBe('');
    });
  });

  describe('firestore.rules PLAYER_BOUNDS parity', () => {
    it('matches every numeric limit and trainerRank enum in validPlayerSchemaBounds and validPlayerPokedex', () => {
      const rulesText = firestoreRulesSource;

      const pokedexMatch = rulesText.match(
        /function validPlayerPokedex\(pokedex\)\s*\{([\s\S]*?)\n\s*\}/,
      );
      const boundsMatch = rulesText.match(
        /function validPlayerSchemaBounds\(data\)\s*\{([\s\S]*?)\n\s*\}/,
      );
      expect(pokedexMatch).not.toBeNull();
      expect(boundsMatch).not.toBeNull();

      const pokedexBody = pokedexMatch![1];
      const boundsBody = boundsMatch![1];

      const extractNum = (body: string, pattern: RegExp, label: string): number => {
        const match = body.match(pattern);
        expect(match, `Missing ${label} bound in firestore.rules`).not.toBeNull();
        return Number(match![1]);
      };

      expect(PLAYER_BOUNDS.pokedexSpecies).toBe(
        extractNum(
          pokedexBody,
          /pokedex\.seenSpeciesIds\.size\(\)\s*<=\s*(\d+)/,
          'pokedex.seenSpeciesIds',
        ),
      );
      expect(PLAYER_BOUNDS.pokedexSpecies).toBe(
        extractNum(
          pokedexBody,
          /pokedex\.caughtSpeciesIds\.size\(\)\s*<=\s*(\d+)/,
          'pokedex.caughtSpeciesIds',
        ),
      );

      expect(PLAYER_BOUNDS.trainerNameMin).toBe(
        extractNum(boundsBody, /data\.trainerName\.size\(\)\s*>=\s*(\d+)/, 'trainerNameMin'),
      );
      expect(PLAYER_BOUNDS.trainerNameMax).toBe(
        extractNum(boundsBody, /data\.trainerName\.size\(\)\s*<=\s*(\d+)/, 'trainerNameMax'),
      );
      expect(PLAYER_BOUNDS.team).toBe(
        extractNum(boundsBody, /data\.team\.size\(\)\s*<=\s*(\d+)/, 'team'),
      );
      expect(PLAYER_BOUNDS.pcBox).toBe(
        extractNum(boundsBody, /data\.pcBox\.size\(\)\s*<=\s*(\d+)/, 'pcBox'),
      );
      expect(PLAYER_BOUNDS.money).toBe(
        extractNum(boundsBody, /data\.money\s*<=\s*(\d+)/, 'money'),
      );
      expect(PLAYER_BOUNDS.inventory).toBe(
        extractNum(boundsBody, /data\.inventory\.size\(\)\s*<=\s*(\d+)/, 'inventory'),
      );
      expect(PLAYER_BOUNDS.openPotionUnits).toBe(
        extractNum(
          boundsBody,
          /data\.openPotionUnits\.size\(\)\s*<=\s*(\d+)/,
          'openPotionUnits',
        ),
      );
      expect(PLAYER_BOUNDS.megaCharges).toBe(
        extractNum(boundsBody, /data\.megaCharges\s*<=\s*(\d+)/, 'megaCharges'),
      );
      expect(PLAYER_BOUNDS.eggs).toBe(
        extractNum(boundsBody, /data\.eggs\.size\(\)\s*<=\s*(\d+)/, 'eggs'),
      );
      expect(PLAYER_BOUNDS.ribbons).toBe(
        extractNum(boundsBody, /data\.ribbons\.size\(\)\s*<=\s*(\d+)/, 'ribbons'),
      );
      expect(PLAYER_BOUNDS.badges).toBe(
        extractNum(boundsBody, /data\.badges\s*<=\s*(\d+)/, 'badges'),
      );
      expect(PLAYER_BOUNDS.badgeList).toBe(
        extractNum(boundsBody, /data\.badgeList\.size\(\)\s*<=\s*(\d+)/, 'badgeList'),
      );
      expect(PLAYER_BOUNDS.trainerSheet).toBe(
        extractNum(boundsBody, /data\.trainerSheet\.size\(\)\s*<=\s*(\d+)/, 'trainerSheet'),
      );
      expect(PLAYER_BOUNDS.lastPatchId).toBe(
        extractNum(boundsBody, /data\.lastPatchId\.size\(\)\s*<=\s*(\d+)/, 'lastPatchId'),
      );

      const rankListMatch = boundsBody.match(/data\.trainerRank\s+in\s+\[([\s\S]*?)\]/);
      expect(rankListMatch).not.toBeNull();
      const ruleRanks = Array.from(
        rankListMatch![1].matchAll(/'([^']+)'/g),
        (m: RegExpExecArray) => m[1],
      );
      expect(PLAYER_BOUNDS.trainerRanks).toEqual(ruleRanks);
    });
  });
});
