import { beforeEach, describe, expect, it, vi } from 'vitest';
import firestoreRulesSource from '../../../firestore.rules?raw';
import type { MapToken } from '../../types/map';
import {
  MAX_AVATAR_DATA_URL_BYTES,
  MAX_ROOM_DOCUMENT_BYTES,
  estimateSerializedDocumentBytes,
} from '../../utils/mapImage';
import {
  MAX_MAP_PING_COLOR_LENGTH,
  MAX_MAP_PING_ID_LENGTH,
  MAX_MAP_PING_MAP_ID_LENGTH,
  MAX_MAP_PING_SENDER_NAME_LENGTH,
  MAX_MAP_TOKENS_PER_SCENE,
  MAX_MAP_TOKEN_AVATAR_TEXT_LENGTH,
  MAX_MAP_TOKEN_COLOR_LENGTH,
  MAX_MAP_TOKEN_ID_LENGTH,
  MAX_MAP_TOKEN_LINK_ID_LENGTH,
  MAX_MAP_TOKEN_NAME_LENGTH,
  MAX_MAP_TOKEN_NOTES_LENGTH,
  MAX_MAP_TOKEN_OWNER_ID_LENGTH,
  MAX_MAP_TOKEN_OWNER_NAME_LENGTH,
  MAX_MAP_TOKEN_STATUSES,
  MAX_MAP_TOKEN_STATUS_LENGTH,
  MAX_MAP_TOKEN_TYPE_LENGTH,
  MAX_PLAYER_MAP_TOKENS_PER_SCENE,
  MapAuthorizationError,
  applyMapPing,
  applyUpsertMapToken,
  applyUpsertMapTokensBatch,
  createDefaultRoomMapState,
  normalizeRoomMapState,
  normalizeToken,
  validateAndApplyPlayerTokenMutation,
} from './map';
import { createEmptyArenaState } from './normalize';
import {
  createEmptyLiveBattle,
  type RoomDocument,
} from './shared';

const mocks = vi.hoisted(() => ({
  docs: new Map<string, Record<string, unknown>>(),
  rootWrites: 0,
}));

function makeDocPath(args: unknown[]): string {
  return args.filter((a): a is string => typeof a === 'string').join('/');
}

vi.mock('firebase/firestore', () => ({
  collection: vi.fn((...args: unknown[]) => ({ path: makeDocPath(args) })),
  deleteDoc: vi.fn(async (ref: { path: string }) => {
    mocks.docs.delete(ref.path);
  }),
  doc: vi.fn((...args: unknown[]) => ({ path: makeDocPath(args) })),
  getDoc: vi.fn(async (ref: { path: string }) => {
    const data = mocks.docs.get(ref.path);
    return {
      exists: () => data !== undefined,
      data: () => (data ? structuredClone(data) : undefined),
    };
  }),
  getDocs: vi.fn(async () => ({ docs: [] })),
  limit: vi.fn(),
  onSnapshot: vi.fn(),
  query: vi.fn((ref: unknown) => ref),
  runTransaction: vi.fn(
    async (
      _db: unknown,
      updateFn: (tx: {
        get: (ref: { path: string }) => Promise<{
          exists: () => boolean;
          data: () => Record<string, unknown> | undefined;
        }>;
        set: (ref: { path: string }, data: Record<string, unknown>) => void;
        update: (ref: { path: string }, data: Record<string, unknown>) => void;
        delete: (ref: { path: string }) => void;
      }) => Promise<unknown>,
    ) => {
      const tx = {
        get: async (ref: { path: string }) => {
          const data = mocks.docs.get(ref.path);
          return {
            exists: () => data !== undefined,
            data: () => (data ? structuredClone(data) : undefined),
          };
        },
        set: (ref: { path: string }, data: Record<string, unknown>) => {
          if (/^rooms\/[^/]+$/.test(ref.path)) {
            mocks.rootWrites += 1;
          }
          mocks.docs.set(ref.path, structuredClone(data));
        },
        update: (ref: { path: string }, patch: Record<string, unknown>) => {
          if (/^rooms\/[^/]+$/.test(ref.path)) {
            mocks.rootWrites += 1;
          }
          const prev = mocks.docs.get(ref.path) ?? {};
          mocks.docs.set(ref.path, structuredClone({ ...prev, ...patch }));
        },
        delete: (ref: { path: string }) => {
          mocks.docs.delete(ref.path);
        },
      };
      return updateFn(tx);
    },
  ),
  setDoc: vi.fn(async (ref: { path: string }, data: Record<string, unknown>) => {
    mocks.docs.set(ref.path, structuredClone(data));
  }),
  updateDoc: vi.fn(async (ref: { path: string }, patch: Record<string, unknown>) => {
    const prev = mocks.docs.get(ref.path) ?? {};
    mocks.docs.set(ref.path, structuredClone({ ...prev, ...patch }));
  }),
  where: vi.fn(),
  writeBatch: vi.fn(),
}));

vi.mock('../firebase', () => ({
  getFirebaseDb: vi.fn(() => ({ __mockDb: true })),
  getFirebaseAuth: vi.fn(() => ({ currentUser: { uid: 'uid-master' } })),
  getCurrentAuthUid: vi.fn(() => 'uid-master'),
  ensureFirebaseAuth: vi.fn(async () => 'uid-master'),
  getRoomDocRef: vi.fn((code: string) => ({ path: `rooms/${code}` })),
  isFirebaseConfigured: vi.fn(() => true),
}));

import {
  executeRoomMapActionTransaction,
  validateAndApplyRoomIntent,
} from '../roomMasterService';

function makePlayerToken(id: string, ownerPlayerId = 'plr_attacker'): MapToken {
  return {
    id,
    kind: 'trainer',
    name: `Token ${id}`,
    affiliation: 'ally',
    ownerPlayerId,
    x: 20,
    y: 30,
    size: 1,
    currentHp: 6,
    maxHp: 6,
    movementCells: 4,
    initiative: 10,
    statuses: [],
  };
}

describe('map token & ping bounds enforcement', () => {
  beforeEach(() => {
    mocks.docs.clear();
    mocks.rootWrites = 0;
  });

  it('bounds all string fields and statuses array in normalizeToken', () => {
    const oversizedAvatar = `data:image/png;base64,${'A'.repeat(MAX_AVATAR_DATA_URL_BYTES + 1000)}`;
    const normalized = normalizeToken({
      id: 'i'.repeat(300),
      kind: 'trainer',
      name: 'n'.repeat(300),
      affiliation: 'ally',
      ownerPlayerId: 'p'.repeat(300),
      ownerName: 'o'.repeat(300),
      linkedPokemonRefId: 'k'.repeat(300),
      linkedTrainerPlayerId: 't'.repeat(300),
      linkedNpcId: 'c'.repeat(300),
      speciesId: 's'.repeat(300),
      typePrimary: 'y'.repeat(100),
      avatarText: 'v'.repeat(100),
      color: '#'.repeat(100),
      auraColor: 'r'.repeat(100),
      customImageUrl: oversizedAvatar,
      notes: 'A'.repeat(100_000),
      statuses: Array.from({ length: 500 }, (_, i) => `status_${i}_${'x'.repeat(80)}`),
    });

    expect(normalized).not.toBeNull();
    expect(normalized!.id.length).toBe(MAX_MAP_TOKEN_ID_LENGTH);
    expect(normalized!.name.length).toBe(MAX_MAP_TOKEN_NAME_LENGTH);
    expect(normalized!.ownerPlayerId?.length).toBe(MAX_MAP_TOKEN_OWNER_ID_LENGTH);
    expect(normalized!.ownerName?.length).toBe(MAX_MAP_TOKEN_OWNER_NAME_LENGTH);
    expect(normalized!.linkedPokemonRefId?.length).toBe(MAX_MAP_TOKEN_LINK_ID_LENGTH);
    expect(normalized!.linkedTrainerPlayerId?.length).toBe(MAX_MAP_TOKEN_LINK_ID_LENGTH);
    expect(normalized!.linkedNpcId?.length).toBe(MAX_MAP_TOKEN_LINK_ID_LENGTH);
    expect(normalized!.speciesId?.length).toBe(MAX_MAP_TOKEN_LINK_ID_LENGTH);
    expect(normalized!.typePrimary?.length).toBe(MAX_MAP_TOKEN_TYPE_LENGTH);
    expect(normalized!.avatarText?.length).toBe(MAX_MAP_TOKEN_AVATAR_TEXT_LENGTH);
    expect(normalized!.color?.length).toBe(MAX_MAP_TOKEN_COLOR_LENGTH);
    expect(normalized!.auraColor?.length).toBe(MAX_MAP_TOKEN_COLOR_LENGTH);
    expect(normalized!.notes?.length).toBe(MAX_MAP_TOKEN_NOTES_LENGTH);
    expect(normalized!.customImageUrl).toBeUndefined();
    expect(normalized!.statuses).toHaveLength(MAX_MAP_TOKEN_STATUSES);
    for (const status of normalized!.statuses) {
      expect(status.length).toBeLessThanOrEqual(MAX_MAP_TOKEN_STATUS_LENGTH);
    }
  });

  it('bounds senderName, color, id, and mapId in applyMapPing and normalizeRoomMapState', () => {
    const base = createDefaultRoomMapState(1000);
    const pinged = applyMapPing(
      base,
      'm'.repeat(300),
      50,
      60,
      'S'.repeat(300),
      'C'.repeat(200),
      2000,
    );
    expect(pinged.ping?.mapId.length).toBe(MAX_MAP_PING_MAP_ID_LENGTH);
    expect(pinged.ping?.senderName.length).toBe(MAX_MAP_PING_SENDER_NAME_LENGTH);
    expect(pinged.ping?.color.length).toBe(MAX_MAP_PING_COLOR_LENGTH);

    const renormalized = normalizeRoomMapState({
      ...base,
      ping: {
        id: 'p'.repeat(300),
        mapId: 'm'.repeat(300),
        x: 50,
        y: 60,
        senderName: 'N'.repeat(300),
        color: 'R'.repeat(200),
        createdAt: 2000,
      },
    });
    expect(renormalized.ping?.id.length).toBe(MAX_MAP_PING_ID_LENGTH);
    expect(renormalized.ping?.mapId.length).toBe(MAX_MAP_PING_MAP_ID_LENGTH);
    expect(renormalized.ping?.senderName.length).toBe(MAX_MAP_PING_SENDER_NAME_LENGTH);
    expect(renormalized.ping?.color.length).toBe(MAX_MAP_PING_COLOR_LENGTH);
  });

  it('enforces per-player and per-scene caps in applyUpsertMapToken while allowing updates to existing legacy tokens', () => {
    let state = createDefaultRoomMapState(1000);
    const mapId = state.activeMapId;
    const playerActor = { role: 'player' as const, playerId: 'plr_1' };

    for (let i = 0; i < MAX_PLAYER_MAP_TOKENS_PER_SCENE; i += 1) {
      state = applyUpsertMapToken(
        state,
        mapId,
        makePlayerToken(`tok_p1_${i}`, 'plr_1'),
        1000 + i,
        playerActor,
      );
    }

    // 13th new token for plr_1 is rejected
    expect(() =>
      applyUpsertMapToken(
        state,
        mapId,
        makePlayerToken('tok_p1_overflow', 'plr_1'),
        2000,
        playerActor,
      ),
    ).toThrow(MapAuthorizationError);

    // Updating an existing owned token still succeeds even if legacy room exceeds per-player cap
    const legacyOverCapState = {
      ...state,
      maps: state.maps.map((m) =>
        m.id === mapId
          ? {
              ...m,
              tokens: [
                ...m.tokens,
                makePlayerToken('tok_p1_legacy_13', 'plr_1'),
                makePlayerToken('tok_p1_legacy_14', 'plr_1'),
              ],
            }
          : m,
      ),
    };
    const updatedLegacy = applyUpsertMapToken(
      legacyOverCapState,
      mapId,
      { ...makePlayerToken('tok_p1_legacy_14', 'plr_1'), name: 'Aggiornato' },
      3000,
      playerActor,
    );
    expect(
      updatedLegacy.maps
        .find((m) => m.id === mapId)
        ?.tokens.find((t) => t.id === 'tok_p1_legacy_14')?.name,
    ).toBe('Aggiornato');

    // Per-scene cap blocks 81st token for Master and batch upserts, while existing token updates succeed
    let fullScene = createDefaultRoomMapState(1000);
    const masterActor = { role: 'master' as const, playerId: 'host_1' };
    const batchTokens = Array.from({ length: MAX_MAP_TOKENS_PER_SCENE + 5 }, (_, i) => ({
      ...makePlayerToken(`tok_npc_${i}`, 'host_1'),
      kind: 'npc' as const,
      affiliation: 'npc' as const,
    }));
    fullScene = applyUpsertMapTokensBatch(
      fullScene,
      mapId,
      batchTokens,
      4000,
      masterActor,
    );
    expect(fullScene.maps.find((m) => m.id === mapId)?.tokens).toHaveLength(
      MAX_MAP_TOKENS_PER_SCENE,
    );
    expect(() =>
      applyUpsertMapToken(
        fullScene,
        mapId,
        { ...makePlayerToken('tok_npc_81', 'host_1'), kind: 'npc', affiliation: 'npc' },
        5000,
        masterActor,
      ),
    ).toThrow(MapAuthorizationError);
  });

  it('enforces per-player token cap in validateAndApplyPlayerTokenMutation while allowing updates', () => {
    const base = createDefaultRoomMapState(1000);
    const mapId = base.activeMapId;
    const existingOwned = Array.from({ length: MAX_PLAYER_MAP_TOKENS_PER_SCENE }, (_, i) =>
      makePlayerToken(`tok_${i}`, 'plr_1'),
    );
    const prev = {
      ...base,
      maps: base.maps.map((m) =>
        m.id === mapId ? { ...m, tokens: existingOwned } : m,
      ),
    };

    const candidateNew = {
      ...prev,
      maps: prev.maps.map((m) =>
        m.id === mapId
          ? { ...m, tokens: [...m.tokens, makePlayerToken('tok_extra', 'plr_1')] }
          : m,
      ),
    };
    const rejected = validateAndApplyPlayerTokenMutation(
      prev,
      candidateNew,
      mapId,
      'tok_extra',
      'plr_1',
    );
    expect(rejected.ok).toBe(false);

    const candidateUpdate = {
      ...prev,
      maps: prev.maps.map((m) =>
        m.id === mapId
          ? {
              ...m,
              tokens: m.tokens.map((t) =>
                t.id === 'tok_0' ? { ...t, notes: 'Z'.repeat(2000) } : t,
              ),
            }
          : m,
      ),
    };
    const updated = validateAndApplyPlayerTokenMutation(
      prev,
      candidateUpdate,
      mapId,
      'tok_0',
      'plr_1',
    );
    expect(updated.ok).toBe(true);
    if (updated.ok) {
      const tok0 = updated.nextState.maps
        .find((m) => m.id === mapId)
        ?.tokens.find((t) => t.id === 'tok_0');
      expect(tok0?.notes?.length).toBe(MAX_MAP_TOKEN_NOTES_LENGTH);
    }
  });

  it('blocks DoS via validateAndApplyRoomIntent (100k notes, 500 statuses, 64 tokens) and keeps room writable for Master', async () => {
    const roomCode = 'ROOM99';
    const now = 1_700_000_000_000;
    const defaultMapState = createDefaultRoomMapState(now);
    const activeMapId = defaultMapState.activeMapId;

    const liveRoomDoc: RoomDocument = {
      roomCode,
      hostId: 'host_master',
      masterUid: 'uid-master',
      createdAt: now,
      updatedAt: now,
      defenseMode: 'tabletop',
      weather: 'none',
      arena: createEmptyArenaState(),
      wildRoster: [],
      liveBattle: createEmptyLiveBattle(),
      mapState: defaultMapState,
      players: {
        host_master: {
          playerId: 'host_master',
          authUid: 'uid-master',
          role: 'master',
          trainerName: 'Master',
          trainerRank: 'master',
          joinedAt: now,
          lastPatchId: 'init-master',
          team: [],
          updatedAt: now,
        },
        plr_attacker: {
          playerId: 'plr_attacker',
          authUid: 'uid-attacker',
          role: 'player',
          trainerName: 'Attacker',
          trainerRank: 'starter',
          joinedAt: now,
          lastPatchId: 'init-attacker',
          team: [],
          updatedAt: now,
        },
      },
    };

    mocks.docs.set(`rooms/${roomCode}`, structuredClone(liveRoomDoc) as unknown as Record<string, unknown>);
    mocks.docs.set(`rooms/${roomCode}/players/plr_attacker`, structuredClone(liveRoomDoc.players.plr_attacker) as unknown as Record<string, unknown>);

    let appliedCount = 0;
    let rejectedCount = 0;

    for (let i = 0; i < 64; i += 1) {
      const intentId = `intent-dos-${i}`;
      const intent: Parameters<typeof validateAndApplyRoomIntent>[1] = {
        id: intentId,
        kind: 'map_token_upsert',
        playerId: 'plr_attacker',
        authUid: 'uid-attacker',
        status: 'pending',
        createdAt: now + i + 1,
        payload: {
          mapId: activeMapId,
          token: {
            id: `tok_attacker_${i}`,
            kind: 'trainer',
            name: `AttackerToken_${i}`,
            affiliation: 'ally',
            ownerPlayerId: 'plr_attacker',
            notes: 'A'.repeat(100_000),
            statuses: Array.from({ length: 500 }, (_, idx) => `status_${idx}`),
          },
        },
      };
      mocks.docs.set(
        `rooms/${roomCode}/intents/${intentId}`,
        structuredClone(intent) as unknown as Record<string, unknown>,
      );

      const writesBefore = mocks.rootWrites;
      const currentRoom = mocks.docs.get(`rooms/${roomCode}`) as unknown as RoomDocument;
      const res = await validateAndApplyRoomIntent(roomCode, intent, currentRoom);
      if (res.ok) {
        appliedCount += 1;
      } else {
        rejectedCount += 1;
        expect(mocks.rootWrites).toBe(writesBefore);
        expect(res.reason).toContain(String(MAX_PLAYER_MAP_TOKENS_PER_SCENE));
      }
    }

    expect(appliedCount).toBe(MAX_PLAYER_MAP_TOKENS_PER_SCENE);
    expect(rejectedCount).toBe(64 - MAX_PLAYER_MAP_TOKENS_PER_SCENE);

    const finalRoom = mocks.docs.get(`rooms/${roomCode}`) as unknown as RoomDocument;
    const activeScene = finalRoom.mapState?.maps.find((m) => m.id === activeMapId);
    expect(activeScene?.tokens).toHaveLength(MAX_PLAYER_MAP_TOKENS_PER_SCENE);
    for (const tok of activeScene?.tokens ?? []) {
      expect(tok.notes?.length).toBeLessThanOrEqual(MAX_MAP_TOKEN_NOTES_LENGTH);
      expect(tok.statuses.length).toBeLessThanOrEqual(MAX_MAP_TOKEN_STATUSES);
    }

    const rootDocBytes = estimateSerializedDocumentBytes(finalRoom);
    expect(rootDocBytes).toBeLessThan(MAX_ROOM_DOCUMENT_BYTES / 10);

    // Patching an existing token still succeeds at cap and bounds oversized notes/statuses
    const patchIntent: Parameters<typeof validateAndApplyRoomIntent>[1] = {
      id: 'intent-patch-oversized',
      kind: 'map_token_patch',
      playerId: 'plr_attacker',
      authUid: 'uid-attacker',
      status: 'pending',
      createdAt: now + 100,
      payload: {
        mapId: activeMapId,
        tokenId: 'tok_attacker_0',
        tokenPatch: {
          notes: 'B'.repeat(100_000),
          statuses: Array.from({ length: 500 }, (_, idx) => `p_status_${idx}_${'y'.repeat(50)}`),
        },
      },
    };
    mocks.docs.set(
      `rooms/${roomCode}/intents/intent-patch-oversized`,
      structuredClone(patchIntent) as unknown as Record<string, unknown>,
    );
    const patchRes = await validateAndApplyRoomIntent(
      roomCode,
      patchIntent,
      mocks.docs.get(`rooms/${roomCode}`) as unknown as RoomDocument,
    );
    expect(patchRes.ok).toBe(true);
    const patchedRoom = mocks.docs.get(`rooms/${roomCode}`) as unknown as RoomDocument;
    const patchedTok = patchedRoom.mapState?.maps
      .find((m) => m.id === activeMapId)
      ?.tokens.find((t) => t.id === 'tok_attacker_0');
    expect(patchedTok?.notes?.length).toBe(MAX_MAP_TOKEN_NOTES_LENGTH);
    expect(patchedTok?.statuses).toHaveLength(MAX_MAP_TOKEN_STATUSES);
    for (const s of patchedTok?.statuses ?? []) {
      expect(s.length).toBeLessThanOrEqual(MAX_MAP_TOKEN_STATUS_LENGTH);
    }

    // map_ping with oversized color and id bounds fields cleanly
    const pingIntent: Parameters<typeof validateAndApplyRoomIntent>[1] = {
      id: 'intent-ping-oversized',
      kind: 'map_ping',
      playerId: 'plr_attacker',
      authUid: 'uid-attacker',
      status: 'pending',
      createdAt: now + 101,
      payload: {
        ping: {
          id: 'p'.repeat(300),
          mapId: activeMapId,
          x: 50,
          y: 50,
          color: '#'.repeat(200),
          createdAt: now + 101,
        },
      },
    };
    mocks.docs.set(
      `rooms/${roomCode}/intents/intent-ping-oversized`,
      structuredClone(pingIntent) as unknown as Record<string, unknown>,
    );
    const pingRes = await validateAndApplyRoomIntent(
      roomCode,
      pingIntent,
      mocks.docs.get(`rooms/${roomCode}`) as unknown as RoomDocument,
    );
    expect(pingRes.ok).toBe(true);
    const pingedRoom = mocks.docs.get(`rooms/${roomCode}`) as unknown as RoomDocument;
    expect(pingedRoom.mapState?.ping?.id.length).toBe(MAX_MAP_PING_ID_LENGTH);
    expect(pingedRoom.mapState?.ping?.color.length).toBe(MAX_MAP_PING_COLOR_LENGTH);

    // Subsequent Master write succeeds without RoomDocumentSizeLimitError
    const masterResult = await executeRoomMapActionTransaction(
      roomCode,
      {
        kind: 'upsert_token',
        mapId: activeMapId,
        token: {
          ...makePlayerToken('tok_master_npc', 'host_master'),
          kind: 'npc',
          affiliation: 'npc',
          name: 'Capopalestra',
        },
      },
      { role: 'master', playerId: 'host_master' },
    );
    expect(masterResult).not.toBeNull();
    expect(
      masterResult?.maps
        .find((m) => m.id === activeMapId)
        ?.tokens.some((t) => t.id === 'tok_master_npc'),
    ).toBe(true);
  });

  it('keeps firestore.rules validPlayerMapIntent bounds in parity with map.ts constants', () => {
    expect(firestoreRulesSource).toContain('function validPlayerMapIntent()');
    expect(firestoreRulesSource).toContain('&& validPlayerMapIntent()');
    expect(firestoreRulesSource).toContain(
      `validOptionalMapTokenString(tok, 'notes', ${MAX_MAP_TOKEN_NOTES_LENGTH}, isPatch)`,
    );
    expect(firestoreRulesSource).toContain(
      `validOptionalMapTokenString(tok, 'ownerName', ${MAX_MAP_TOKEN_OWNER_NAME_LENGTH}, isPatch)`,
    );
    expect(firestoreRulesSource).toContain(
      `validOptionalMapTokenString(tok, 'avatarText', ${MAX_MAP_TOKEN_AVATAR_TEXT_LENGTH}, isPatch)`,
    );
    expect(firestoreRulesSource).toContain(
      `validOptionalMapTokenString(tok, 'color', ${MAX_MAP_TOKEN_COLOR_LENGTH}, isPatch)`,
    );
    expect(firestoreRulesSource).toContain(
      `validOptionalMapTokenString(tok, 'auraColor', ${MAX_MAP_TOKEN_COLOR_LENGTH}, isPatch)`,
    );
    expect(firestoreRulesSource).toContain(
      `validOptionalMapTokenString(tok, 'customImageUrl', ${MAX_AVATAR_DATA_URL_BYTES}, isPatch)`,
    );
    expect(firestoreRulesSource).toContain(`statuses.size() <= ${MAX_MAP_TOKEN_STATUSES}`);
    expect(firestoreRulesSource).toContain(`statuses[idx].size() <= ${MAX_MAP_TOKEN_STATUS_LENGTH}`);
    expect(firestoreRulesSource).toContain(
      `payload.ping.senderName.size() <= ${MAX_MAP_PING_SENDER_NAME_LENGTH}`,
    );
    expect(firestoreRulesSource).toContain(
      `payload.ping.color.size() <= ${MAX_MAP_PING_COLOR_LENGTH}`,
    );
  });
});
