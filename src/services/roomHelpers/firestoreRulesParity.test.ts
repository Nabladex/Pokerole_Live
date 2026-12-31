import { beforeEach, describe, expect, it, vi } from 'vitest';
import firestoreRulesSource from '../../../firestore.rules?raw';
import {
  MAX_PLAYER_ARENA_LOG_TEXT_BYTES,
  PLAYER_ACTIVE_BATTLE_ARENA_LOG_KINDS,
  PLAYER_ALLOWED_ARENA_APPEND_LOG_KINDS,
  PLAYER_ALLOWED_COMBAT_HIT_BATTLEFIELD_KEYS,
  PLAYER_ALLOWED_COMBAT_HIT_DAMAGE_RESULT_KEYS,
  PLAYER_IDLE_SAFE_ARENA_LOG_KINDS,
  sanitizeAndClampPlayerArenaLogText,
  sanitizePlayerCombatHitPayload,
} from './combatValidation';
import {
  MAX_ROOM_PLAYER_ID_LENGTH,
  MAX_ROOM_PLAYER_IDS,
  PLAYER_BOUNDS,
  createEmptyLiveBattle,
} from './shared';
import {
  MAX_POKEMON_ATTRIBUTE,
  MAX_POKEMON_DYNAMAX_EXTRA_HP,
  MAX_POKEMON_HP,
  MAX_POKEMON_VITAMIN_BONUS,
  MAX_POKEMON_WILL,
} from './numericGuards';
import {
  estimateDataUrlBytes,
  sanitizeImageUrl,
} from '../../utils/imageUrlSanitize';
import type { RoomMapAssetDocument } from '../../types';

const firestoreMocks = vi.hoisted(() => ({
  setDoc: vi.fn(),
  doc: vi.fn((...args: unknown[]) => ({
    type: 'document',
    path: args.filter((a) => typeof a === 'string').join('/'),
  })),
}));

vi.mock('firebase/firestore', () => ({
  collection: vi.fn(),
  deleteDoc: vi.fn(),
  doc: firestoreMocks.doc,
  getDoc: vi.fn(),
  getDocs: vi.fn(),
  limit: vi.fn(),
  onSnapshot: vi.fn(),
  query: vi.fn((ref: unknown) => ref),
  runTransaction: vi.fn(),
  setDoc: firestoreMocks.setDoc,
  updateDoc: vi.fn(),
  where: vi.fn(),
  writeBatch: vi.fn(),
}));

vi.mock('../firebase', () => ({
  getFirebaseDb: vi.fn(() => ({ __mockDb: true })),
  getFirebaseAuth: vi.fn(() => ({ currentUser: { uid: 'master-uid-1' } })),
  getCurrentAuthUid: vi.fn(() => 'master-uid-1'),
  ensureFirebaseAuth: vi.fn(async () => 'master-uid-1'),
  getRoomDocRef: vi.fn((code: string) => ({
    type: 'document',
    path: `rooms/${code}`,
  })),
  isFirebaseConfigured: vi.fn(() => true),
}));

import { saveRoomMapAsset } from '../roomService';

function extractSingleQuotedList(block: string): string[] {
  return [...block.matchAll(/'([^']+)'/g)].map((m) => m[1]);
}

function extractFunctionBody(source: string, fnSignature: string): string {
  const start = source.indexOf(fnSignature);
  if (start === -1) {
    throw new Error(`Function signature not found in firestore.rules: ${fnSignature}`);
  }
  const openBrace = source.indexOf('{', start);
  if (openBrace === -1) {
    throw new Error(`Opening brace not found for ${fnSignature}`);
  }
  let depth = 0;
  for (let i = openBrace; i < source.length; i += 1) {
    if (source[i] === '{') depth += 1;
    else if (source[i] === '}') {
      depth -= 1;
      if (depth === 0) {
        return source.slice(openBrace + 1, i);
      }
    }
  }
  throw new Error(`Unclosed function body for ${fnSignature}`);
}

describe('firestore.rules <-> client combat & map asset parity', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    firestoreMocks.setDoc.mockResolvedValue(undefined);
  });

  it('validPlayerCombatHitBattlefield matches PLAYER_ALLOWED_COMBAT_HIT_BATTLEFIELD_KEYS exactly', () => {
    const fnBody = extractFunctionBody(
      firestoreRulesSource,
      'function validPlayerCombatHitBattlefield(bf)',
    );
    const hasOnlyMatch = fnBody.match(/bf\.keys\(\)\.hasOnly\(\[([\s\S]*?)\]\)/);
    expect(hasOnlyMatch).not.toBeNull();
    const rulesKeys = extractSingleQuotedList(hasOnlyMatch?.[1] ?? '');
    const clientKeys = [...PLAYER_ALLOWED_COMBAT_HIT_BATTLEFIELD_KEYS];

    expect(new Set(rulesKeys).size).toBe(rulesKeys.length);
    expect(rulesKeys.slice().sort()).toEqual(clientKeys.slice().sort());
    expect(rulesKeys).toHaveLength(23);
  });

  it('arena_commit_combat_hit damageResult allowlist matches PLAYER_ALLOWED_COMBAT_HIT_DAMAGE_RESULT_KEYS exactly', () => {
    const damageResultMatch = firestoreRulesSource.match(
      /payload\.payload\.damageResult\.keys\(\)\.hasOnly\(\[([\s\S]*?)\]\)/,
    );
    expect(damageResultMatch).not.toBeNull();
    const rulesKeys = extractSingleQuotedList(damageResultMatch?.[1] ?? '');
    const clientKeys = [...PLAYER_ALLOWED_COMBAT_HIT_DAMAGE_RESULT_KEYS];

    expect(new Set(rulesKeys).size).toBe(rulesKeys.length);
    expect(rulesKeys.slice().sort()).toEqual(clientKeys.slice().sort());
    expect(rulesKeys).toHaveLength(11);
    expect(rulesKeys).toContain('setThermalExchangeTriggered');
  });

  it('validPlayerArenaIntent arena_append_log matches PLAYER_ALLOWED_ARENA_APPEND_LOG_KINDS and 600-byte limit exactly', () => {
    const fnBody = extractFunctionBody(
      firestoreRulesSource,
      'function validPlayerArenaIntent()',
    );
    const appendLogStart = fnBody.indexOf("kind != 'arena_append_log'");
    expect(appendLogStart).toBeGreaterThan(-1);
    const appendLogSection = fnBody.slice(appendLogStart);

    expect(appendLogSection).toContain(
      `payload.text.size() <= ${MAX_PLAYER_ARENA_LOG_TEXT_BYTES}`,
    );

    const kindsMatch = appendLogSection.match(/payload\.kind in \[([\s\S]*?)\]/);
    expect(kindsMatch).not.toBeNull();
    const rulesKinds = extractSingleQuotedList(kindsMatch?.[1] ?? '');
    const clientKinds = [...PLAYER_ALLOWED_ARENA_APPEND_LOG_KINDS];

    expect(new Set(rulesKinds).size).toBe(rulesKinds.length);
    expect(rulesKinds.slice().sort()).toEqual(clientKinds.slice().sort());
    expect(rulesKinds).toEqual([
      ...PLAYER_IDLE_SAFE_ARENA_LOG_KINDS,
      ...PLAYER_ACTIVE_BATTLE_ARENA_LOG_KINDS,
    ]);
    expect(rulesKinds).not.toContain('round');
    expect(rulesKinds).not.toContain('ko');
  });

  it('sanitizeAndClampPlayerArenaLogText strips controls, preserves >240-byte Italian text, and clamps UTF-8 on code point boundaries without splitting surrogate pairs', () => {
    const encoder = new TextEncoder();

    // Control-only / whitespace-only inputs collapse to empty string
    expect(sanitizeAndClampPlayerArenaLogText('\n\t\r\u0000\u007f   ')).toBe('');
    expect(sanitizeAndClampPlayerArenaLogText(null)).toBe('');

    // Multi-byte Italian combat message (>240 UTF-8 bytes, <=600 UTF-8 bytes) is preserved intact
    const italianMid =
      'Charizard usa Lanciafiamme • Colpo critico! Efficacia: Super efficace → 5 danni inflitti (bruciatura applicata: più precisione, così l’avversario è già in difficoltà, perché la velocità cala).';
    const italianMidLong = `${italianMid} ${italianMid}`;
    const italianMidBytes = encoder.encode(italianMidLong).length;
    expect(italianMidBytes).toBeGreaterThan(240);
    expect(italianMidBytes).toBeLessThanOrEqual(MAX_PLAYER_ARENA_LOG_TEXT_BYTES);
    expect(sanitizeAndClampPlayerArenaLogText(italianMidLong)).toBe(italianMidLong);

    // Oversized multi-byte Italian message with bullets, accents, and emoji clamps strictly <= 600 UTF-8 bytes
    const oversizedItalian = `${italianMid} 🔥⚡🎯 `.repeat(6);
    expect(encoder.encode(oversizedItalian).length).toBeGreaterThan(
      MAX_PLAYER_ARENA_LOG_TEXT_BYTES,
    );
    const clamped = sanitizeAndClampPlayerArenaLogText(oversizedItalian);
    expect(clamped.length).toBeGreaterThan(0);
    expect(encoder.encode(clamped).length).toBeLessThanOrEqual(
      MAX_PLAYER_ARENA_LOG_TEXT_BYTES,
    );
    // No lone UTF-16 surrogate code units
    expect(clamped).not.toMatch(
      /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/,
    );

    // Boundary test: 598 ASCII bytes + 4-byte emoji '🔥' must not split the surrogate pair
    const boundaryInput = `${'A'.repeat(598)}🔥`;
    expect(encoder.encode(boundaryInput).length).toBe(602);
    const boundaryClamped = sanitizeAndClampPlayerArenaLogText(boundaryInput);
    expect(boundaryClamped).toBe('A'.repeat(598));
    expect(encoder.encode(boundaryClamped).length).toBe(598);

    // Boundary test: 596 ASCII bytes + 4-byte emoji '🔥' fits exactly at 600 bytes
    const exactBoundaryInput = `${'A'.repeat(596)}🔥`;
    expect(encoder.encode(exactBoundaryInput).length).toBe(600);
    expect(sanitizeAndClampPlayerArenaLogText(exactBoundaryInput)).toBe(
      exactBoundaryInput,
    );
  });

  it('sanitizePlayerCombatHitPayload accepts setThermalExchangeTriggered and rejects unknown damageResult keys', () => {
    const roomDoc = {
      roomCode: 'PARI-1001',
      hostId: 'master-1',
      masterUid: 'master-uid',
      defenseMode: 'videogame' as const,
      weather: 'none' as const,
      players: {
        'player-1': {
          playerId: 'player-1',
          authUid: 'p1-uid',
          trainerName: 'Ash',
          trainerRank: 'rookie' as const,
          role: 'player' as const,
          team: [
            {
              instanceId: 'p1-mon',
              speciesId: 'charmander',
              nickname: 'Charmander',
              rank: 'starter' as const,
              abilityId: 'aiutofuoco',
              nature: 'hardy',
              currentHp: 5,
              currentWill: 3,
              statuses: [],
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
              knownMoveIds: ['braciere'],
              loyalty: 2,
              happiness: 2,
              battlesWon: 0,
              trainingPoints: 0,
            },
          ],
          joinedAt: 1,
          updatedAt: 1,
          lastPatchId: 'p1',
        },
        'player-2': {
          playerId: 'player-2',
          authUid: 'p2-uid',
          trainerName: 'Misty',
          trainerRank: 'rookie' as const,
          role: 'player' as const,
          team: [
            {
              instanceId: 'p2-mon',
              speciesId: 'baxcalibur',
              nickname: 'Baxcalibur',
              rank: 'starter' as const,
              abilityId: 'termoscambio',
              nature: 'hardy',
              currentHp: 6,
              currentWill: 3,
              statuses: [],
              attributes: {
                strength: 3,
                dexterity: 2,
                vitality: 3,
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
              knownMoveIds: ['azione'],
              loyalty: 2,
              happiness: 2,
              battlesWon: 0,
              trainingPoints: 0,
            },
          ],
          joinedAt: 1,
          updatedAt: 1,
          lastPatchId: 'p2',
        },
      },
      wildRoster: [],
      npcRoster: [],
      arena: {
        battleStatus: 'active' as const,
        round: 1,
        attackerId: 'player-1:p1-mon',
        defenderId: 'player-2:p2-mon',
        attackerActionNumber: 1,
        defenderActionNumber: 1,
        attackerModifiers: {},
        defenderModifiers: {},
        combatLog: [],
      },
      liveBattle: createEmptyLiveBattle(),
      createdAt: 1,
      updatedAt: 1,
    };

    const ctx = {
      roomDoc,
      playerId: 'player-1',
    };

    const allowed = sanitizePlayerCombatHitPayload(ctx, {
      damageResult: {
        setThermalExchangeTriggered: true,
        damagePoolRolled: 4,
      },
    });
    expect(allowed.ok).toBe(true);
    if (allowed.ok) {
      expect(allowed.payload.damageResult).toEqual({
        setThermalExchangeTriggered: true,
        damagePoolRolled: 4,
      });
    }

    const rejected = sanitizePlayerCombatHitPayload(ctx, {
      damageResult: {
        setThermalExchangeTriggered: true,
        forgedUnknownKey: true,
      } as unknown as NonNullable<Parameters<typeof sanitizePlayerCombatHitPayload>[1]['damageResult']>,
    });
    expect(rejected.ok).toBe(false);
  });

  it('keeps arenaMapHasNoMasterBattleOptions and validMapAssetDocument restrictions intact', () => {
    const masterOptsBody = extractFunctionBody(
      firestoreRulesSource,
      'function arenaMapHasNoMasterBattleOptions(arenaMap)',
    );
    const blockedFlags = extractSingleQuotedList(masterOptsBody);
    expect(blockedFlags).toEqual([
      'allowFreeTransformations',
      'dynamaxSpotActive',
      'hideMoveEffectiveness',
      'freePokeballs',
      'lockManualPokedexAdd',
    ]);

    const mapAssetBody = extractFunctionBody(
      firestoreRulesSource,
      'function validMapAssetDocument(data)',
    );
    const contentTypeMatch = mapAssetBody.match(
      /data\.contentType in \[([\s\S]*?)\]/,
    );
    expect(contentTypeMatch).not.toBeNull();
    expect(extractSingleQuotedList(contentTypeMatch?.[1] ?? '')).toEqual([
      'image/webp',
      'image/jpeg',
      'image/png',
      'image/gif',
    ]);
    expect(mapAssetBody).toContain("data.dataUrl.split(';base64,')[0] == ('data:' + data.contentType)");
    expect(mapAssetBody).toContain('data.dataUrl.size() <= 550000');
    expect(mapAssetBody).toContain('data.byteSize <= 550000');
  });

  it('sanitizeImageUrl and saveRoomMapAsset produce canonicalized raster data URLs that satisfy validMapAssetDocument', async () => {
    const cases: Array<{ raw: string; expectedDataUrl: string; expectedMime: string }> = [
      {
        raw: 'DATA:IMAGE/PNG;BASE64,iVBORw0KGgo=',
        expectedDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
        expectedMime: 'image/png',
      },
      {
        raw: '  DaTa:Image/WebP;Base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=  ',
        expectedDataUrl:
          'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=',
        expectedMime: 'image/webp',
      },
      {
        raw: 'DATA:Image/JPEG;BASE64,/9j/4AAQSkZJRg==',
        expectedDataUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
        expectedMime: 'image/jpeg',
      },
      {
        raw: 'data:IMAGE/GIF;BASE64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7',
        expectedDataUrl:
          'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7',
        expectedMime: 'image/gif',
      },
    ];

    for (const testCase of cases) {
      const sanitized = sanitizeImageUrl(testCase.raw, {
        allowExternalHttps: false,
        maxDataUrlBytes: 550_000,
      });
      expect(sanitized).toBe(testCase.expectedDataUrl);

      firestoreMocks.setDoc.mockClear();
      const saved = await saveRoomMapAsset('PARI-1001', {
        sceneId: 'scene-parity',
        dataUrl: testCase.raw,
        assetId: 'asset_parity_1',
        now: 12345,
      });

      expect(firestoreMocks.setDoc).toHaveBeenCalledTimes(1);
      const written = firestoreMocks.setDoc.mock.calls[0][1] as RoomMapAssetDocument;

      // Matches Firestore validMapAssetDocument contract
      expect(saved.dataUrl).toBe(testCase.expectedDataUrl);
      expect(written.dataUrl).toBe(testCase.expectedDataUrl);
      expect(written.contentType).toBe(testCase.expectedMime);
      expect(written.dataUrl.split(';base64,')[0]).toBe(`data:${written.contentType}`);
      expect(written.byteSize).toBe(estimateDataUrlBytes(testCase.expectedDataUrl));
      expect(written.byteSize).toBeGreaterThan(0);
      expect(written.byteSize).toBeLessThanOrEqual(550_000);
      expect(written.dataUrl.length).toBeGreaterThanOrEqual(24);
      expect(written.dataUrl.length).toBeLessThanOrEqual(550_000);
    }
  });

  it('keeps root playerIds cap and non-Master self-registration rules aligned with shared constants', () => {
    const validListBody = extractFunctionBody(
      firestoreRulesSource,
      'function validPlayerIdsList(ids)',
    );
    expect(validListBody).toContain(`ids.size() <= ${MAX_ROOM_PLAYER_IDS}`);

    const selfRegisterBody = extractFunctionBody(
      firestoreRulesSource,
      'function isPlayerSelfRegisteringPlayerId()',
    );
    expect(selfRegisterBody).toContain(
      "affectedKeys().hasOnly(['playerIds', 'updatedAt'])",
    );
    expect(selfRegisterBody).toContain('nextIds.size() == prevSize + 1');
    expect(selfRegisterBody).toContain('nextIds[0:prevSize] == prevIds');
    expect(selfRegisterBody).toContain(`addedId.size() <= ${MAX_ROOM_PLAYER_ID_LENGTH}`);
    expect(selfRegisterBody).toContain('!(addedId in prevIds)');
    expect(selfRegisterBody).toContain('playerAfterOwnedByCaller(addedId)');

    const afterOwnedBody = extractFunctionBody(
      firestoreRulesSource,
      'function playerAfterOwnedByCaller(pid)',
    );
    expect(afterOwnedBody).toContain('existsAfter(');
    expect(afterOwnedBody).toContain('getAfter(');
    expect(afterOwnedBody).toContain("get('role', null) == 'player'");
    expect(afterOwnedBody).toContain("get('authUid', null) == request.auth.uid");
  });

  it('keeps validPlayerSchemaBounds active team vitals/attribute bounds and maxHp/maxWill rejection aligned with numericGuards', () => {
    const schemaBoundsBody = extractFunctionBody(
      firestoreRulesSource,
      'function validPlayerSchemaBounds(data)',
    );
    expect(schemaBoundsBody).toContain(`data.team.size() <= ${PLAYER_BOUNDS.team}`);
    expect(schemaBoundsBody).toContain('validPlayerTeamEntries(data.team)');

    const teamEntriesBody = extractFunctionBody(
      firestoreRulesSource,
      'function validPlayerTeamEntries(team)',
    );
    for (let i = 0; i < PLAYER_BOUNDS.team; i += 1) {
      expect(teamEntriesBody).toContain(`validTeamPokemon(team[${i}])`);
    }

    const teamMonBody = extractFunctionBody(
      firestoreRulesSource,
      'function validTeamPokemonMap(mon)',
    );
    expect(teamMonBody).toContain("!mon.keys().hasAny(['maxHp', 'maxWill'])");
    expect(teamMonBody).toContain(`hp <= ${MAX_POKEMON_HP}`);
    expect(teamMonBody).toContain(`will <= ${MAX_POKEMON_WILL}`);
    expect(teamMonBody).toContain(`vHp <= ${MAX_POKEMON_VITAMIN_BONUS}`);
    expect(teamMonBody).toContain(`vWill <= ${MAX_POKEMON_VITAMIN_BONUS}`);
    expect(teamMonBody).toContain(`dMax <= ${MAX_POKEMON_DYNAMAX_EXTRA_HP}`);

    const attrsBody = extractFunctionBody(
      firestoreRulesSource,
      'function validPokemonAttributesMap(attrs)',
    );
    for (const key of ['strength', 'dexterity', 'vitality', 'special', 'insight']) {
      expect(attrsBody).toContain(`'${key}'`);
    }
    expect(attrsBody).toContain(`<= ${MAX_POKEMON_ATTRIBUTE}`);
  });
});
